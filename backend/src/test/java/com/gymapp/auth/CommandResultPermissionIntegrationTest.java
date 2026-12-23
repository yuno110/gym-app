package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * X8 결과 확인과 코치 권한. 코치 한 명이 모든 권한으로 자기 업무를 한 번씩 성공시킨 뒤, 허용되는 권한 조합 441개로 바꿔 가며
 * 권한이 있는 동작은 자기 결과(DONE)를, 없는 동작은 거절을 받는지 실제 HTTP로 본다.
 */
class CommandResultPermissionIntegrationTest extends CenterSuspensionSupport {

	/** 코치에게 열린 동작과 필요한 권한(07의 권한표를 손으로 옮긴 것). */
	private static final Map<String, String> RIGHTS = new LinkedHashMap<>();

	static {
		RIGHTS.put("approve_join", "application_manage");
		RIGHTS.put("reject_join", "application_manage");
		for (String op : List.of("create_class_type", "create_class", "update_class", "cancel_class", "create_class_template",
				"update_class_template", "delete_class_template")) {
			RIGHTS.put(op, "class_manage");
		}
		for (String op : List.of("issue_pass", "revoke_pass", "admin_create_hold")) {
			RIGHTS.put(op, "pass_manage");
		}
		RIGHTS.put("admin_cancel_booking", "booking_manage");
		RIGHTS.put("set_attendance", "attendance_write");
		for (String op : List.of("publish_announcement", "update_announcement", "delete_announcement")) {
			RIGHTS.put(op, "notice_manage");
		}
	}

	private final ExecutorService pool = Executors.newFixedThreadPool(6);

	@AfterEach
	void closePool() {
		pool.shutdownNow();
	}

	private record Done(String op, UUID request, Map<String, Object> input, String result) {
	}

	private static Map<String, Object> input(Map<String, Object> body) {
		body.remove("requestId");
		return body;
	}

	/** 허용되는 조합 전부. DB 함수로 거르되 개수와 규칙은 따로 센다. */
	private static List<List<String>> combinations() throws Exception {
		List<List<String>> out = new ArrayList<>();
		for (int bits = 0; bits < 1 << ALL_PERMISSIONS.size(); bits++) {
			List<String> p = new ArrayList<>();
			for (int i = 0; i < ALL_PERMISSIONS.size(); i++) {
				if ((bits >> i & 1) == 1) {
					p.add(ALL_PERMISSIONS.get(i));
				}
			}
			boolean member = p.contains("member_read");
			boolean pass = p.contains("pass_read");
			boolean schedule = p.contains("schedule_read");
			if ((member || p.stream().noneMatch(List.of("pass_read", "pass_manage", "booking_manage", "application_manage", "history_read")::contains))
					&& (pass || p.stream().noneMatch(List.of("pass_manage", "history_read")::contains))
					&& (schedule || p.stream().noneMatch(List.of("roster_read", "attendance_write", "class_manage")::contains))
					&& (p.contains("roster_read") || !p.contains("attendance_write"))
					&& (p.contains("notice_read") || !p.contains("notice_manage"))) {
				out.add(p);
			}
		}
		assertThat(out).hasSize(441);
		assertThat(count("""
				select count(*) from (select array(select v from unnest(private.staff_permissions()) with ordinality u(v,n) where (b>>(n::int-1))&1=1) p
				from generate_series(0,4095) b) z where private.valid_staff_permissions(p)""")).isEqualTo(441);
		return out;
	}

	private void perform(List<Done> log, Admin worker, UUID c, String op, Map<String, Object> input) throws Exception {
		UUID r = UUID.randomUUID();
		log.add(new Done(op, r, input, data(business(worker, c, op, input, r)).toString()));
	}

	private List<Reply> together(List<Call> calls) throws Exception {
		List<Future<Reply>> sent = new ArrayList<>();
		for (Call call : calls) {
			sent.add(pool.submit(call::run));
		}
		List<Reply> out = new ArrayList<>();
		for (Future<Reply> f : sent) {
			out.add(f.get(60, TimeUnit.SECONDS));
		}
		return out;
	}

	private static UUID made(List<Done> log) {
		return UUID.fromString(log.getLast().result().replaceAll(".*\"([0-9a-f-]{36})\".*", "$1"));
	}

	@Test
	void everyAllowedCombinationSeesExactlyTheResultsItMayProduce() throws Exception {
		Gym gym = newGym("결과 권한");
		UUID c = gym.center();
		Admin worker = coach(c, ALL_PERMISSIONS.toArray(String[]::new));
		List<Done> log = new ArrayList<>();
		UUID ask = join(newMemberToken(), c);
		perform(log, worker, c, "approve_join", map("joinRequestId", ask, "mode", "new", "review",
				data(candidates(worker, c, ask)).path("review").asString(), "centerMemberId", null, "previousSnapshotId", null, "confirmed", true));
		perform(log, worker, c, "reject_join", map("joinRequestId", join(newMemberToken(), c)));
		perform(log, worker, c, "create_class_type", map("name", "요가"));
		Instant soon = clock.base().plusSeconds(5);
		perform(log, worker, c, "create_class", input(lessonBody(gym.classType(), "곧 시작", soon, soon.plusSeconds(3000), 2, 0, true)));
		UUID lesson = made(log);
		Instant next = clock.base().plus(Duration.ofDays(2));
		UUID spare = newClassAt(gym, next, next.plusSeconds(3000), 2, 0, true);
		perform(log, worker, c, "update_class", map("classId", spare, "title", "고친 수업"));
		perform(log, worker, c, "cancel_class", map("classId", spare));
		Member m = registered(gym);
		perform(log, worker, c, "issue_pass", input(passBody(m.centerMemberId(), "count", 5, null, today(), today().plusDays(9),
				List.of(gym.classType()))));
		perform(log, worker, c, "revoke_pass", map("passId", made(log)));
		perform(log, worker, c, "admin_create_hold", map("passId", holdPass(gym, m), "startsOn", today().plusDays(3).toString(), "requestedEnd",
				today().plusDays(4).toString()));
		UUID far = newClassAt(gym, next.plusSeconds(7200), next.plusSeconds(9000), 2, 0, true);
		UUID booking = bookOk(m, far, newPass(gym, m, 5, null));
		perform(log, worker, c, "admin_cancel_booking", cancelInput(c, m.centerMemberId(), booking));
		UUID came = UUID.fromString(data(business(gym.admin(), c, "admin_book", map("centerMemberId", m.centerMemberId(), "classId", lesson,
				"passId", newPass(gym, m, 5, null)), UUID.randomUUID())).path("bookingId").asString());
		perform(log, worker, c, "publish_announcement", map("title", "공지", "body", "본문", "isPinned", false));
		UUID notice = made(log);
		perform(log, worker, c, "update_announcement", map("announcementId", notice, "title", "고친 공지", "body", "본문", "isPinned", true));
		perform(log, worker, c, "delete_announcement", map("announcementId", notice));
		perform(log, worker, c, "create_class_template", template(gym.classType(), "템플릿"));
		UUID form = made(log);
		Map<String, Object> edit = template(gym.classType(), "고친 템플릿");
		edit.put("classTemplateId", form);
		perform(log, worker, c, "update_class_template", edit);
		perform(log, worker, c, "delete_class_template", map("classTemplateId", form));
		clock.advance(Duration.ofSeconds(6));
		perform(log, worker, c, "set_attendance", map("bookingId", came, "attendance", "present"));
		assertThat(log.stream().map(Done::op)).containsExactlyInAnyOrderElementsOf(RIGHTS.keySet());

		// 코치에게 열리지 않은 관리자 동작은 권한을 모두 가져도 거절이다.
		List<Done> never = List.of(new Done("update_center_settings", UUID.randomUUID(), map("openBeforeMin", 9, "bookBeforeMin", 1,
				"cancelBeforeMin", 1, "remindBeforeMin", 1, "waitCapacity", 1), null),
				new Done("admin_disconnect", UUID.randomUUID(), map("centerMemberId", m.centerMemberId()), null),
				new Done("change_capacity", UUID.randomUUID(), map("classId", lesson, "capacity", 3, "waitCapacity", 1), null));

		List<String> wrong = new ArrayList<>();
		var seen = new TreeSet<String>();
		for (List<String> p : combinations()) {
			sql("update private.admin_memberships set permissions=string_to_array(?,',') where account_id=?", String.join(",", p),
					worker.accountId());
			// 조합 하나의 X8은 읽기뿐이라 함께 보낸다. 권한은 모두 답을 받은 뒤에만 바꾼다.
			List<Reply> replies = together(Stream.concat(log.stream(), never.stream())
				.<Call>map(v -> () -> x8(worker.token(), v.op(), v.request(), c, v.input())).toList());
			for (int i = 0; i < log.size(); i++) {
				Done v = log.get(i);
				Reply reply = replies.get(i);
				boolean allowed = p.contains(RIGHTS.get(v.op()));
				boolean right = allowed
						? reply.status() == 200 && reply.data().path("state").asString().equals("DONE")
								&& reply.data().path("result").toString().equals(v.result())
						: reply.status() == 403 && reply.errorCode().equals("ACCESS_DENIED");
				if (!right) {
					wrong.add(v.op() + " " + p + " " + reply.status() + " " + reply.body());
				}
				seen.add(v.op() + allowed);
			}
			for (Reply reply : replies.subList(log.size(), replies.size())) {
				if (reply.status() != 403) {
					wrong.add("닫힌 동작 " + p + " " + reply.status());
				}
			}
		}
		assertThat(wrong).isEmpty();
		assertThat(seen).hasSize(RIGHTS.size() * 2);
	}

}
