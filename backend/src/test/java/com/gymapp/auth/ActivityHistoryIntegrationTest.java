package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * V27 센터 활동 이력 Y9. 변경은 실제 HTTP로 만들고, 목록과 한 건의 응답은 키를 고르지 않고 행 전체를 기대값과 비교한다.
 * 시계는 사건마다 1초씩만 옮긴다.
 */
class ActivityHistoryIntegrationTest extends CenterSuspensionSupport {

	private static final List<String> HISTORY = List.of("history_read", "member_read", "pass_read");

	private static final String STAFF_NOTE = "직원끼리만 보는 메모";

	private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSSSS'Z'")
		.withZone(ZoneOffset.UTC);

	private static final DateTimeFormatter LABEL = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(SEOUL);

	/** 성공한 변경 한 건. row는 최고 관리자와 앱 관리자에게 보여야 하는 목록 행(eventId 제외), change는 상세에만 붙는 세 키다. */
	private record Event(ObjectNode row, ObjectNode change) {
	}

	private final List<Event> log = new ArrayList<>();

	private UUID c;

	// ---------------------------------------------------------------- 도우미

	private String activities(UUID center) {
		return adminBase(center) + "/activities";
	}

	private String span() {
		return "?fromDate=" + today().minusDays(1) + "&untilDate=" + today().plusDays(2);
	}

	private Reply list(String token, UUID center) throws Exception {
		return call("GET", activities(center) + span(), token, null);
	}

	private Reply one(String token, UUID center, Object event) throws Exception {
		return call("GET", activities(center) + "/" + event, token, null);
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static String login(String prefix) {
		return prefix + UUID.randomUUID().toString().substring(0, 18);
	}

	private String loginOf(Admin actor) throws Exception {
		return text("select login_id from private.accounts where id=?", actor.accountId());
	}

	private static Map<String, Object> input(Map<String, Object> body) {
		Map<String, Object> out = new LinkedHashMap<>(body);
		out.remove("requestId");
		return out;
	}

	private Reply send(Admin actor, String op, Map<String, Object> input, UUID r) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>(input);
		body.put("requestId", r);
		return switch (op) {
			case "create_center" -> post(CENTERS, actor.token(), body);
			case "edit_center" -> call("PUT", CENTERS + "/" + c, actor.token(), body);
			case SUSPEND, RESUME -> change(actor.token(), c, op, input, r);
			case "issue_head" -> post(CENTERS + "/" + c + "/head", actor.token(), body);
			case "reset_head" -> post("/api/v1/admin/platform/accounts/" + body.remove("accountId") + "/reset", actor.token(), body);
			default -> business(actor, c, op, input, r);
		};
	}

	/**
	 * 변경 한 번. 같은 요청의 재전송과 X8까지 부른 뒤 기대 행을 적는다. label이 null이면 표시명이 없고 type이 application인
	 * 거절은 ID도 없다. change는 앱 관리자 U50 사건의 {before, after}다.
	 */
	private UUID act(Admin actor, String op, Map<String, Object> input, String type, String label, Map<String, Object> before,
			Map<String, Object> after) throws Exception {
		clock.advance(Duration.ofSeconds(1));
		UUID r = UUID.randomUUID();
		JsonNode done = data(send(actor, op, input, r));
		UUID target = UUID.fromString(done.properties().stream().filter(e -> e.getKey().endsWith("Id")).findFirst().orElseThrow()
			.getValue().asString());
		if (op.equals("create_center")) {
			c = target;
		}
		ok(send(actor, op, input, r));
		boolean central = op.equals("create_center") || op.equals("reset_head");
		assertThat(data(x8(actor.token(), op, r, central ? null : c, input)).path("state").asString()).as(op).isEqualTo("DONE");

		boolean byApp = actor.accountId().equals(app.accountId());
		ObjectNode row = objectMapper.createObjectNode().put("occurredAt", UTC.format(clock.base())).put("operation", op)
			.put("actorRole", byApp ? "app_admin" : "head").put("targetType", type);
		if (!byApp) {
			row.put("actorLoginId", loginOf(actor));
		}
		if (!op.equals("reject_join")) {
			row.put("targetId", target.toString());
		}
		if (label != null) {
			row.put("targetLabel", label);
		}
		if (List.of("pass", "hold", "booking").contains(type)) {
			row.put("memberName", PROFILE_NAME);
		}
		ObjectNode change = null;
		if (before != null) {
			change = objectMapper.createObjectNode().put("reason", WHY);
			change.set("before", objectMapper.valueToTree(before));
			change.set("after", objectMapper.valueToTree(after));
		}
		log.add(new Event(row, change));
		return target;
	}

	private UUID act(Admin actor, String op, Map<String, Object> input, String type, String label) throws Exception {
		return act(actor, op, input, type, label, null, null);
	}

	private Map<String, Object> approval(UUID join) throws Exception {
		JsonNode review = data(candidates(app, c, join));
		return map("joinRequestId", join, "mode", "new", "review", review.path("review").asString(), "centerMemberId", null,
				"previousSnapshotId", null, "confirmed", true);
	}

	/** 36개 동작을 실제 호출로 모두 만든다. U50 동작은 앱 관리자와 최고 관리자가 한 번씩 한다. 돌려주는 값은 최고 관리자다. */
	private Admin everyOperation() throws Exception {
		String name = "활동 이력 지점";
		Map<String, Object> basic = map("name", "처음 이름", "address", "서울", "phone", "0212345678", "openingHours", "", "description", "");
		Map<String, Object> full = new LinkedHashMap<>(basic);
		full.putAll(map("openBeforeMin", 10080, "bookBeforeMin", 60, "cancelBeforeMin", 120, "remindBeforeMin", 60, "waitCapacity", 5));
		act(app, "create_center", full, "center", name);
		basic.put("name", name);
		act(app, "edit_center", basic, "center", name);

		String headLogin = login("head.");
		UUID headId = act(app, "issue_head", map("loginId", headLogin), "account", headLogin);
		act(app, "reset_head", map("accountId", headId, "expectedVersion", 1, "reason", WHY), "account", headLogin,
				map("version", 1, "passwordChangeRequired", true), map("version", 2, "passwordChangeRequired", true));
		Admin head = adminSession(headId, null);

		String coachLogin = login("coach.");
		List<String> none = List.of();
		UUID u = act(head, "issue_coach", map("loginId", coachLogin, "permissions", none), "account", coachLogin);
		act(app, "replace_coach_permissions", map("accountId", u, "expectedVersion", 1, "permissions", HISTORY, "reason", WHY),
				"account", coachLogin, map("version", 1, "permissions", none), map("version", 2, "permissions", HISTORY));
		sql("update private.accounts set password_hash='x',password_changed_at=now(),temporary_hash=null,temporary_until=null where id=?", u);
		act(app, "reset_coach", map("accountId", u, "expectedVersion", 2, "reason", WHY), "account", coachLogin,
				map("version", 2, "passwordChangeRequired", false), map("version", 3, "passwordChangeRequired", true));
		act(app, "deactivate_coach", map("accountId", u, "expectedVersion", 3, "reason", WHY), "account", coachLogin,
				map("version", 3, "active", true), map("version", 4, "active", false));
		act(app, "reactivate_coach", map("accountId", u, "expectedVersion", 4, "permissions", none, "reason", WHY), "account",
				coachLogin, map("version", 4, "permissions", HISTORY), map("version", 5, "permissions", none));
		act(head, "replace_coach_permissions", map("accountId", u, "expectedVersion", 5, "permissions", HISTORY), "account", coachLogin);
		act(head, "reset_coach", map("accountId", u, "expectedVersion", 6), "account", coachLogin);
		act(head, "deactivate_coach", map("accountId", u, "expectedVersion", 7), "account", coachLogin);
		// 앱 관리자라도 권한 집합이 그대로인 재활성화에는 사유와 전후 값이 없다.
		act(app, "reactivate_coach", map("accountId", u, "expectedVersion", 8, "permissions", HISTORY), "account", coachLogin);

		UUID kind = act(head, "create_class_type", map("name", "필라테스"), "classType", "필라테스");
		Instant start = clock.base().plus(Duration.ofDays(2)).truncatedTo(java.time.temporal.ChronoUnit.HOURS);
		String lessonLabel = "아침 요가 · " + LABEL.format(start);
		UUID lesson = act(app, "create_class", input(lessonBody(kind, "아침 요가", start, start.plusSeconds(3000), 1, 3, true)), "class",
				lessonLabel);

		String[] token = { newMemberToken(), newMemberToken() };
		UUID[] join = { join(token[0], c), join(token[1], c) };
		UUID[] refused = { join(newMemberToken(), c), join(newMemberToken(), c) };
		act(app, "approve_join", approval(join[0]), "application", null);
		act(head, "approve_join", approval(join[1]), "application", null);
		act(app, "reject_join", map("joinRequestId", refused[0]), "application", null);
		act(head, "reject_join", map("joinRequestId", refused[1]), "application", null);
		Member[] m = new Member[2];
		UUID[] pass = new UUID[2];
		for (int i = 0; i < 2; i++) {
			m[i] = new Member(token[i], UUID.fromString(data(approvedLink(head, c, join[i])).path("centerMemberId").asString()));
			Map<String, Object> body = input(passBody(m[i].centerMemberId(), "count", 10, null, today(), today().plusDays(60),
					List.of(kind)));
			body.put("holdDaysLimit", 10);
			body.put("holdCountLimit", 2);
			pass[i] = act(i == 0 ? head : app, "issue_pass", body, "pass", "시험 수강권");
		}
		UUID p = pass[0];
		LocalDate end = today();
		act(app, "change_pass_end", map("passId", p, "endsOn", end.plusDays(50).toString(), "reason", WHY), "pass", "시험 수강권",
				map("endsOn", end.plusDays(60).toString()), map("endsOn", end.plusDays(50).toString()));
		act(head, "change_pass_end", map("passId", p, "endsOn", end.plusDays(40).toString()), "pass", "시험 수강권");
		act(app, "adjust_uses", map("passId", p, "delta", 2, "note", WHY), "pass", "시험 수강권",
				map("totalUses", 10, "remainingUses", 10), map("totalUses", 12, "remainingUses", 12));
		act(head, "adjust_uses", map("passId", p, "delta", -1, "note", STAFF_NOTE), "pass", "시험 수강권");
		for (Admin actor : List.of(app, head)) {
			UUID hold = act(actor, "admin_create_hold", map("passId", p, "startsOn", end.plusDays(10).toString(), "requestedEnd",
					end.plusDays(11).toString()), "hold", "시험 수강권");
			act(actor, "admin_cancel_hold", map("holdId", hold), "hold", "시험 수강권");
		}

		Map<String, Object> booking = map("centerMemberId", m[0].centerMemberId(), "classId", lesson, "passId", p);
		UUID b = act(head, "admin_book", booking, "booking", lessonLabel);
		for (Admin actor : List.of(app, head)) {
			act(actor, "admin_cancel_wait", map("bookingId", waitOk(m[1], lesson, pass[1])), "booking", lessonLabel);
		}
		act(app, "admin_cancel_booking", cancelInput(c, m[0].centerMemberId(), b), "booking", lessonLabel,
				map("status", "confirmed", "remainingUses", 10), map("status", "cancelled", "remainingUses", 11));
		b = act(app, "admin_book", booking, "booking", lessonLabel);
		Map<String, Object> byHead = cancelInput(c, m[0].centerMemberId(), b);
		byHead.put("note", STAFF_NOTE);
		act(head, "admin_cancel_booking", byHead, "booking", lessonLabel);

		// 곧 시작하는 수업에 출석을 넣는다. 앱 관리자의 첫 입력에는 사유와 전후 값이 없고 정정에만 있다.
		Instant soon = clock.base().plusSeconds(5);
		String soonLabel = "곧 시작 · " + LABEL.format(soon);
		UUID now = act(app, "create_class", input(lessonBody(kind, "곧 시작", soon, soon.plusSeconds(3000), 1, 0, true)), "class", soonLabel);
		UUID came = act(head, "admin_book", map("centerMemberId", m[1].centerMemberId(), "classId", now, "passId", pass[1]), "booking",
				soonLabel);
		clock.advance(Duration.ofSeconds(3));
		act(app, "set_attendance", map("bookingId", came, "attendance", "present", "expectedAttendance", null), "booking", soonLabel);
		act(app, "set_attendance", map("bookingId", came, "attendance", "absent", "expectedAttendance", "present", "reason", WHY), "booking",
				soonLabel, map("attendance", "present"), map("attendance", "absent"));
		act(head, "set_attendance", map("bookingId", came, "attendance", "present"), "booking", soonLabel);

		// 고치고 정원을 바꾼 뒤 폐강한다. 앱 관리자의 폐강은 확정 예약이 있을 때만 사유와 전후 값이 남는다.
		for (Admin actor : List.of(app, head)) {
			String title = actor == app ? "앱 폐강" : "센터 폐강";
			String closing = title + " · " + LABEL.format(start.plusSeconds(7200));
			UUID shut = act(actor, "create_class", input(lessonBody(kind, title, start.plusSeconds(7200), start.plusSeconds(9000), 1, 0,
					true)), "class", closing);
			act(actor, "update_class", map("classId", shut, "description", "바뀐 설명"), "class", closing);
			act(actor, "change_capacity", map("classId", shut, "capacity", 2, "waitCapacity", 1), "class", closing);
			act(actor, "admin_book", map("centerMemberId", m[1].centerMemberId(), "classId", shut, "passId", pass[1]), "booking", closing);
			if (actor == app) {
				act(actor, "cancel_class", map("classId", shut, "expectedConfirmedCount", 1, "expectedWaitingCount", 0, "reason", WHY),
						"class", closing, map("cancelledAt", null, "confirmedCount", 1, "waitingCount", 0),
						map("cancelledAt", UTC.format(clock.base().plusSeconds(1)), "confirmedCount", 0, "waitingCount", 0));
			}
			else {
				act(actor, "cancel_class", map("classId", shut), "class", closing);
			}
		}
		UUID vacant = act(head, "create_class", input(lessonBody(kind, "빈 수업", start.plusSeconds(7200), start.plusSeconds(9000), 1, 0,
				true)), "class", "빈 수업 · " + LABEL.format(start.plusSeconds(7200)));
		act(app, "cancel_class", map("classId", vacant, "expectedConfirmedCount", 0, "expectedWaitingCount", 0), "class",
				"빈 수업 · " + LABEL.format(start.plusSeconds(7200)));

		for (Admin actor : List.of(app, head)) {
			String title = actor == app ? "앱 공지" : "센터 공지";
			act(actor, "publish_announcement", map("title", title, "body", "이력에 없는 본문", "isPinned", false), "announcement", title);
			UUID kept = act(actor, "publish_announcement", map("title", "고치기 전", "body", "이력에 없는 본문", "isPinned", false), "announcement",
					title + " 고침");
			act(actor, "update_announcement", map("announcementId", kept, "title", title + " 고침", "body", "이력에 없는 새 본문", "isPinned", true),
					"announcement", title + " 고침");
			// 지운 공지는 게시·수정·삭제 기록 모두 제목과 ID가 나오지 않는다. 지운 템플릿과 같다.
			UUID gone = act(actor, "publish_announcement", map("title", "지울 공지", "body", "이력에 없는 본문", "isPinned", false), "announcement", null);
			log.getLast().row().remove("targetId");
			act(actor, "update_announcement", map("announcementId", gone, "title", "지울 공지 고침", "body", "이력에 없는 본문", "isPinned", false),
					"announcement", null);
			log.getLast().row().remove("targetId");
			act(actor, "delete_announcement", map("announcementId", gone), "announcement", null);
			log.getLast().row().remove("targetId");
		}

		// 지운 템플릿은 등록 기록에도 이름과 ID가 나오지 않는다. 남은 템플릿은 지금 이름으로 나온다.
		int minutes = 60;
		for (Admin actor : List.of(app, head)) {
			act(actor, "update_center_settings", map("openBeforeMin", 10080, "bookBeforeMin", minutes++, "cancelBeforeMin", 120,
					"remindBeforeMin", 30, "waitCapacity", 5), "center", name);
			String title = actor == app ? "앱 템플릿" : "센터 템플릿";
			UUID form = act(actor, "create_class_template", template(kind, title), "classTemplate", title);
			Map<String, Object> changed = template(kind, title);
			changed.put("classTemplateId", form);
			changed.put("capacity", 9);
			act(actor, "update_class_template", changed, "classTemplate", title);
			UUID gone = act(actor, "create_class_template", template(kind, "지울 템플릿"), "classTemplate", null);
			log.getLast().row().remove("targetId");
			act(actor, "delete_class_template", map("classTemplateId", gone), "classTemplate", null);
			log.getLast().row().remove("targetId");
		}

		Instant revoked = clock.base().plusSeconds(1);
		act(app, "revoke_pass", map("passId", p, "reason", WHY), "pass", "시험 수강권", map("revokedAt", null, "remainingUses", 11),
				map("revokedAt", UTC.format(revoked), "remainingUses", 11));
		act(head, "revoke_pass", map("passId", pass[1]), "pass", "시험 수강권");
		act(app, "admin_disconnect", map("centerMemberId", m[0].centerMemberId(), "reason", WHY), "member", PROFILE_NAME,
				map("status", "active"), map("status", "disconnected"));
		act(head, "admin_disconnect", map("centerMemberId", m[1].centerMemberId()), "member", PROFILE_NAME);
		act(app, SUSPEND, state(1), "center", name, map("centerStatus", "active", "statusVersion", 1),
				map("centerStatus", "suspended", "statusVersion", 2));
		act(app, RESUME, state(2), "center", name, map("centerStatus", "suspended", "statusVersion", 2),
				map("centerStatus", "active", "statusVersion", 3));
		return head;
	}

	/** eventId를 뺀 목록 전체. */
	private List<JsonNode> rows(Reply reply) {
		List<JsonNode> out = new ArrayList<>();
		for (JsonNode row : data(reply)) {
			ObjectNode copy = ((ObjectNode) row).deepCopy();
			assertThat(copy.remove("eventId").asString()).matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}");
			out.add(copy);
		}
		return out;
	}

	/** 최신순 기대 행. 코치면 계정 대상을 빼고, 신청·수업·공지·템플릿은 해당 권한이 있을 때만 남긴다. */
	private List<JsonNode> expected(List<String> coach) {
		List<JsonNode> out = new ArrayList<>();
		for (Event event : log.reversed()) {
			ObjectNode row = event.row().deepCopy();
			String type = row.path("targetType").asString();
			if (coach != null && (type.equals("account") || (type.equals("application") && !coach.contains("application_manage"))
					|| (type.equals("class") && !coach.contains("schedule_read"))
					|| (type.equals("announcement") && !coach.contains("notice_read"))
					|| (type.equals("classTemplate") && !coach.contains("class_manage")))) {
				row.remove(List.of("targetId", "targetLabel"));
			}
			out.add(row);
		}
		return out;
	}

	private static List<String> plus(String... more) {
		return Stream.concat(HISTORY.stream(), Arrays.stream(more)).toList();
	}

	// ---------------------------------------------------------------- 36개 동작과 노출

	@Test
	void everyOperationAppearsOnceAndEachViewerGetsExactlyTheAllowedKeys() throws Exception {
		Admin head = everyOperation();
		assertThat(log.stream().map(e -> e.row().path("operation").asString()).distinct()).hasSize(36);
		String before = everything();
		// 실패한 변경은 행을 남기지 않는다.
		invalid(business(head, c, "create_class_type", map("name", " "), UUID.randomUUID()));
		closed(suspend(c, 1));
		assertThat(everything()).isEqualTo(before);

		List<String> bodies = new ArrayList<>();
		Reply full = list(app.token(), c);
		assertThat(rows(full)).containsExactlyElementsOf(expected(null));
		assertThat(data(list(head.token(), c))).isEqualTo(data(full));
		bodies.add(full.raw().body());
		assertThat(full.raw().body()).doesNotContain(WHY, "\"reason\"", "\"before\"", "\"after\"");
		for (int i = 0; i < log.size(); i++) {
			JsonNode row = data(full).get(i);
			Event event = log.get(log.size() - 1 - i);
			ObjectNode detail = ((ObjectNode) row).deepCopy();
			if (event.change() != null) {
				detail.setAll(event.change());
			}
			for (Admin viewer : List.of(app, head)) {
				Reply reply = one(viewer.token(), c, row.path("eventId").asString());
				assertThat(data(reply)).as(row.toString()).isEqualTo(detail);
				bodies.add(reply.raw().body());
			}
		}
		// U50 13개 동작은 모두 앱 관리자의 상세에서 확인했다. 재활성화는 권한을 바꾼 건과 그대로 둔 건을 둘 다 본다.
		assertThat(log.stream().filter(e -> e.change() != null).map(e -> e.row().path("operation").asString()))
			.containsExactlyInAnyOrder("reset_head", "replace_coach_permissions", "reset_coach", "deactivate_coach", "reactivate_coach",
					"change_pass_end", "adjust_uses", "admin_cancel_booking", "set_attendance", "cancel_class", "revoke_pass", "admin_disconnect",
					SUSPEND, RESUME);

		// 이력 코치는 추가 권한에 따라 대상만 달라지고 상세에도 목록과 같은 키만 있다.
		for (List<String> rights : List.of(HISTORY, plus("application_manage"), plus("schedule_read"), plus("notice_read"), plus("notice_read", "notice_manage"),
				plus("schedule_read", "class_manage"),
				plus("application_manage", "schedule_read", "roster_read", "class_manage", "booking_manage", "pass_manage"),
				ALL_PERMISSIONS)) {
			Admin worker = coach(c, rights.toArray(String[]::new));
			Reply seen = list(worker.token(), c);
			assertThat(rows(seen)).as(rights.toString()).containsExactlyElementsOf(expected(rights));
			bodies.add(seen.raw().body());
			for (JsonNode row : data(seen)) {
				Reply reply = one(worker.token(), c, row.path("eventId").asString());
				assertThat(data(reply)).as(rights + " " + row).isEqualTo(row);
				bodies.add(reply.raw().body());
			}
			assertThat(bodies.subList(bodies.size() - log.size() - 1, bodies.size()))
				.noneMatch(body -> body.contains(WHY) || body.contains("\"reason\"") || body.contains("\"before\""));
		}
		// 앱 관리자의 식별 값, 직원 메모, 연락처와 생일은 어디에도 없다.
		String qualification = text("select qualification_id from private.app_admins where account_id=?", app.accountId());
		assertThat(bodies).noneMatch(body -> Stream.of(app.accountId().toString(), loginOfApp(), qualification, STAFF_NOTE,
				PROFILE_BIRTH, "actorId", "accountId").anyMatch(body::contains));
		// 네 글자만 찾으면 무작위 UUID에도 걸린다. 저장 형식과 국내 표기의 번호 전체를 찾고, 실제 회원 번호도 하나씩 대조한다.
		Pattern phone = Pattern.compile("(82|0)10[0-9]{8}");
		assertThat(phone.matcher("8210" + "12345678").find()).isTrue();
		assertThat(bodies).noneMatch(body -> phone.matcher(body).find());
		String phones = text("""
				select string_agg(substr(z.phone,3),',') from (select m.phone from app.members m union select s.phone from app.member_snapshots s) z""");
		assertThat(phones.split(",")).isNotEmpty().allSatisfy(number -> assertThat(bodies).noneMatch(body -> body.contains(number)));
	}

	private String loginOfApp() {
		return "app." + app.accountId().toString().substring(0, 20);
	}

	/** 앱 관리자의 활동 기록(V36). 앱 관리자가 한 34개 동작의 성공은 원 사건마다 한 행씩 이어지고, 재전송은 이어지지 않은 한 행씩이다. */
	private void appActivitiesFollowTheSourceEvents(Admin head) throws Exception {
		String source = """
				(select id key,center_id,actor_id,operation,occurred_at from private.center_actions where actor_kind='app_admin' and actor_account_id=?
				 union all select event_id,center_id,actor_id,operation,occurred_at from private.staff_events
				   where actor_kind='app_admin' and actor_account_id=?) s""";
		long events = count("select count(*) from " + source, app.accountId(), app.accountId());
		assertThat(count("select count(distinct operation) from " + source, app.accountId(), app.accountId())).isEqualTo(34);
		assertThat(count("select count(*) from " + source + " " + """
				 join private.app_admin_activities a on coalesce(a.center_action_id,a.staff_event_id)=s.key and a.outcome='success'
				  and (a.center_id,a.qualification_id,a.operation,a.occurred_at)=(s.center_id,s.actor_id,s.operation,s.occurred_at)
				  and a.account_id=?""", app.accountId(), app.accountId(), app.accountId())).isEqualTo(events);
		String changes = "select count(*) from private.app_admin_activities a join private.activity_operations() o using(operation) where account_id=?";
		assertThat(count(changes, app.accountId())).isEqualTo(events * 2);
		assertThat(count(changes + " and outcome='failure'", app.accountId())).isZero();
		assertThat(count(changes, head.accountId())).isZero();
	}

	@Test
	void filtersAcceptExactlyTheOpenedOperations() throws Exception {
		appActivitiesFollowTheSourceEvents(everyOperation());
		String allowed = text("select string_agg(operation,',' order by operation) from private.activity_operations()");
		assertThat(allowed.split(",")).hasSize(36);
		// 이력을 쓸 수 있는 동작은 모두 목록에 있다.
		assertThat(text("""
				select string_agg(m[1],',' order by m[1]) from pg_constraint k,
				  regexp_matches(pg_get_constraintdef(k.oid),'''([a-z_]+)''::text','g') m
				where k.conname in ('center_actions_operation_check','staff_events_operation_check')"""))
			.isEqualTo(allowed);
		JsonNode contract = objectMapper.readTree(Files.readAllBytes(Path.of("..", "contracts", "openapi.json")));
		var documented = new TreeSet<String>();
		contract.path("components").path("schemas").path("ActivityOperation").path("enum").forEach(v -> documented.add(v.asString()));
		assertThat(String.join(",", documented)).isEqualTo(allowed);
		JsonNode all = data(list(app.token(), c));
		for (String op : allowed.split(",")) {
			List<JsonNode> wanted = new ArrayList<>();
			all.forEach(row -> {
				if (row.path("operation").asString().equals(op)) {
					wanted.add(row);
				}
			});
			List<JsonNode> found = new ArrayList<>();
			data(call("GET", activities(c) + span() + "&operation=" + op, app.token(), null)).forEach(found::add);
			assertThat(found).as(op).isNotEmpty().isEqualTo(wanted);
		}
	}

	// ---------------------------------------------------------------- 조건

	@Test
	void malformedConditionsAreRejected() throws Exception {
		Gym gym = newGym("조회 조건");
		String base = activities(gym.center());
		LocalDate d = today();
		String span = "?fromDate=" + d + "&untilDate=" + d.plusDays(1);
		List<String> bad = List.of("", "?fromDate=" + d, "?untilDate=" + d, "?fromDate=&untilDate=", "?fromDate=" + d + "&untilDate=" + d,
				"?fromDate=" + d + "&untilDate=" + d.minusDays(1), "?fromDate=" + d + "&untilDate=" + d.plusDays(94),
				"?fromDate=2026-02-30&untilDate=2026-03-02", "?fromDate=20260101&untilDate=20260102",
				"?fromDate=" + d + "T00:00&untilDate=" + d.plusDays(1), "?fromDate=%2B300000-01-01&untilDate=%2B300000-01-02",
				"?fromDate=0000-01-01&untilDate=0000-01-02", span + "&fromDate=" + d, span + "&operation=", span + "&operation=update_center",
				span + "&operation=mark_read", span + "&operation=CREATE_CLASS", span + "&operation=create_class%20",
				span + "&operation=" + URLEncoder.encode("수업 개설", StandardCharsets.UTF_8),
				span + "&operation=create_class&operation=issue_pass", span + "&operation=create_class,issue_pass",
				span + "&reason=x", span + "&actorLoginId=x", span + "&targetId=" + gym.center());
		for (String query : bad) {
			for (Admin viewer : List.of(app, gym.admin())) {
				Reply reply = call("GET", base + query, viewer.token(), null);
				assertThat(reply.status()).as(query).isEqualTo(400);
				invalid(reply);
			}
		}
		assertThat(data(call("GET", base + "?fromDate=" + d + "&untilDate=" + d.plusDays(93), app.token(), null)).size()).isOne();
		assertThat(data(call("GET", base + span + "&operation=issue_pass", app.token(), null)).size()).isZero();
		assertThat(data(call("GET", base + "?fromDate=9999-12-30&untilDate=9999-12-31", app.token(), null)).size()).isZero();
	}

	/** 이력 표에 직접 한 줄을 넣는다. 시각과 대상을 고르려는 시험에만 쓴다. */
	private UUID insert(UUID center, String op, UUID target, Instant at) throws Exception {
		UUID id = UUID.randomUUID();
		sql("""
				insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
				select ?,?,'app_admin',p.account_id,p.qualification_id,?,?,? from private.app_admins p where p.account_id=?""", id, center, op,
				target, odt(at), app.accountId());
		return id;
	}

	private List<String> ids(String query, UUID center) throws Exception {
		List<String> out = new ArrayList<>();
		data(call("GET", activities(center) + query, app.token(), null)).forEach(row -> out.add(row.path("eventId").asString()));
		return out;
	}

	@Test
	void daysFollowKoreanMidnightAndTiesFollowTheEventId() throws Exception {
		UUID center = provisionCenter("날짜 경계");
		LocalDate day = LocalDate.of(2026, 3, 1);
		Instant midnight = day.atStartOfDay(SEOUL).toInstant();
		Instant next = day.plusDays(1).atStartOfDay(SEOUL).toInstant();
		UUID early = insert(center, "edit_center", center, midnight.minusNanos(1000));
		UUID first = insert(center, "edit_center", center, midnight);
		UUID last = insert(center, "edit_center", center, next.minusNanos(1000));
		UUID late = insert(center, "edit_center", center, next);
		assertThat(ids("?fromDate=2026-03-01&untilDate=2026-03-02", center)).containsExactly(last.toString(), first.toString());
		assertThat(ids("?fromDate=2026-02-28&untilDate=2026-03-03", center))
			.containsExactly(late.toString(), last.toString(), first.toString(), early.toString());
		// 93일의 첫날과 마지막 날은 들어가고 그 밖은 빠진다.
		UUID far = insert(center, "edit_center", center, next.minus(Duration.ofDays(93)));
		insert(center, "edit_center", center, next.minus(Duration.ofDays(93)).minusNanos(1000));
		assertThat(ids("?fromDate=" + day.plusDays(1).minusDays(93) + "&untilDate=" + day.plusDays(1), center))
			.containsExactly(last.toString(), first.toString(), early.toString(), far.toString());

		// 두 원천의 같은 시각은 사건 ID 내림차순이다.
		UUID tied = provisionCenter("같은 시각");
		Admin head = newAdmin(tied);
		List<String> same = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			same.add(insert(tied, "edit_center", tied, midnight).toString());
			sql("""
					insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version)
					select ?,?,p.account_id,'app_admin',p.qualification_id,'issue_head',?,? from private.app_admins p where p.account_id=?""",
					odt(midnight), tied, head.accountId(), i + 1, app.accountId());
			same.add(text("select event_id from private.staff_events where target_id=? and version=?", head.accountId(), i + 1));
		}
		same.sort(java.util.Comparator.reverseOrder());
		assertThat(ids("?fromDate=2026-03-01&untilDate=2026-03-02", tied)).isEqualTo(same);
	}

	// ---------------------------------------------------------------- 대상 표시

	@Test
	void labelsShowTheCurrentValueAndUnreadableTargetsLoseBothKeys() throws Exception {
		Gym gym = newGym("표시 값");
		UUID center = gym.center();
		String leaving = newMemberToken();
		Member gone = registered(gym, leaving);
		Member cut = registered(gym);
		Member back = registered(gym);
		// 세 회원의 수강권·홀딩·예약 행. 이름은 회원 대상 행과 같은 규칙이다.
		Instant start = kst(today().plusDays(3), 12, 0);
		UUID lesson = newClassAt(gym, start, start.plusSeconds(3000), 5, 3, true);
		Map<UUID, UUID> owned = new LinkedHashMap<>();
		for (Member m : List.of(gone, cut, back)) {
			UUID pass = holdPass(gym, m);
			UUID hold = holdOk(m, pass, today().plusDays(10), today().plusDays(11));
			UUID booking = bookOk(m, lesson, pass);
			owned.put(insert(center, "issue_pass", pass, clock.base()), m.centerMemberId());
			owned.put(insert(center, "admin_cancel_hold", hold, clock.base()), m.centerMemberId());
			owned.put(insert(center, "admin_book", booking, clock.base()), m.centerMemberId());
		}
		// 연결 해제 이력이 있는 회원 셋: 탈퇴, 연결 종료, 다시 등록.
		for (Member m : List.of(gone, cut, back)) {
			ok(business(gym.admin(), center, "admin_disconnect", map("centerMemberId", m.centerMemberId()), UUID.randomUUID()));
		}
		UUID again = join(back.token(), center);
		approveOk(gym.admin(), center, again);
		ok(withdrawNow(leaving));
		sql("update app.members set name='새 이름' where id in (select member_id from app.center_members where id in (?,?))",
				cut.centerMemberId(), back.centerMemberId());
		// 거절 뒤 카드까지 지운 신청
		String refused = newMemberToken();
		UUID card = join(refused, center);
		ok(reject(gym.admin(), center, card, UUID.randomUUID()));
		ok(deleteRejected(refused, center, card, UUID.randomUUID()));
		// 읽을 수 없는 대상: 없는 ID와 다른 센터의 수강권
		Gym far = newGym("표시 값 밖");
		UUID theirs = holdPass(far, registered(far));
		List<UUID> unreadable = List.of(insert(center, "issue_pass", UUID.randomUUID(), clock.base()),
				insert(center, "issue_pass", theirs, clock.base()), insert(center, "create_class", UUID.randomUUID(), clock.base()));

		for (Admin viewer : List.of(app, gym.admin(), coach(center, HISTORY.toArray(String[]::new)))) {
			JsonNode all = data(list(viewer.token(), center));
			Map<String, String> names = new LinkedHashMap<>();
			for (JsonNode row : all) {
				String op = row.path("operation").asString();
				if (op.equals("admin_disconnect")) {
					names.put(row.path("targetId").asString(), row.path("targetLabel").asString());
				}
				if (op.equals("reject_join")) {
					assertThat(row.has("targetId") || row.has("targetLabel")).isFalse();
				}
			}
			assertThat(names).containsOnly(Map.entry(gone.centerMemberId().toString(), PROFILE_NAME),
					Map.entry(cut.centerMemberId().toString(), PROFILE_NAME), Map.entry(back.centerMemberId().toString(), "새 이름"));
			for (var row : owned.entrySet()) {
				JsonNode shown = find(all, "eventId", row.getKey());
				assertThat(shown.path("memberName").asString()).as(shown.toString()).isEqualTo(names.get(row.getValue().toString()));
				assertThat(shown.path("targetLabel").asString()).doesNotContain(PROFILE_NAME, "새 이름");
				assertThat(data(one(viewer.token(), center, row.getKey()))).isEqualTo(shown);
			}
			for (JsonNode row : all) {
				assertThat(row.has("memberName")).as(row.toString()).isEqualTo(row.has("targetId")
						&& List.of("pass", "hold", "booking").contains(row.path("targetType").asString()));
			}
			for (UUID event : unreadable) {
				JsonNode row = find(all, "eventId", event);
				assertThat(row.propertyNames()).containsExactlyInAnyOrder("eventId", "occurredAt", "operation", "actorRole", "targetType");
				assertThat(data(one(viewer.token(), center, event))).isEqualTo(row);
			}
			assertThat(all.toString()).doesNotContain(card.toString(), theirs.toString());
		}
	}

	// ---------------------------------------------------------------- 자격

	@Test
	void onlyCurrentViewersOfTheCenterCanReadAndEventsElsewhereAreIndistinguishable() throws Exception {
		Gym gym = newGym("자격");
		Gym far = newGym("다른 센터");
		c = gym.center();
		UUID event = UUID.fromString(data(list(app.token(), c)).get(0).path("eventId").asString());
		UUID elsewhere = UUID.fromString(data(list(app.token(), far.center())).get(0).path("eventId").asString());
		String[] others = ALL_PERMISSIONS.stream().filter(p -> !p.equals("history_read")).toArray(String[]::new);
		for (Admin outsider : List.of(coach(c, others), far.admin(), coach(far.center(), HISTORY.toArray(String[]::new)))) {
			denied(list(outsider.token(), c));
			denied(one(outsider.token(), c, event));
			denied(call("GET", activities(c), outsider.token(), null));
		}
		String member = registered(gym).token();
		denied(list(member, c));
		denied(one(member, c, event));
		assertFailure(list(null, c), 401, "SESSION_INVALID");
		denied(list(app.token(), UUID.randomUUID()));

		// 정지 중에도 세 열람자 모두 읽는다.
		clock.advance(Duration.ofSeconds(1));
		ok(suspend(c, 1));
		Admin worker = coach(c, HISTORY.toArray(String[]::new));
		for (Admin viewer : List.of(app, gym.admin(), worker)) {
			assertThat(data(list(viewer.token(), c)).get(0).path("operation").asString()).isEqualTo(SUSPEND);
			ok(one(viewer.token(), c, event));
			// 다른 센터의 사건과 없는 사건은 본문까지 같다. 형식이 틀린 ID는 사건을 찾기 전에 거절한다.
			Reply hidden = one(viewer.token(), c, elsewhere);
			denied(hidden);
			assertThat(one(viewer.token(), c, UUID.randomUUID()).raw().body()).isEqualTo(hidden.raw().body());
			invalid(one(viewer.token(), c, "not-a-uuid"));
			invalid(one(viewer.token(), c, "1"));
		}

		// 권한·활성·부여·자격을 잃으면 다음 요청부터 막힌다.
		sql("update private.admin_memberships set permissions=array['member_read','pass_read'] where account_id=?", worker.accountId());
		denied(list(worker.token(), c));
		denied(one(worker.token(), c, event));
		sql("update private.admin_memberships set permissions=?::text[],active=false where account_id=?", "{history_read,member_read,pass_read}",
				worker.accountId());
		assertThat(list(worker.token(), c).status()).isIn(401, 403);
		revokeAdmin(c, gym.admin().adminId());
		denied(list(gym.admin().token(), c));
		denied(one(gym.admin().token(), c, event));
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), app.accountId());
		assertThat(list(app.token(), c).status()).isIn(401, 403);
		assertThat(one(app.token(), c, event).status()).isIn(401, 403);
	}

	// ---------------------------------------------------------------- DB 권한

	private static void act(Connection db, Admin user, String role, UUID chosen) throws SQLException {
		exec(db, "reset role");
		exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true),"
				+ "set_config('gym.app_center_id',?,true)", user.accountId().toString(), user.sessionId().toString(),
				chosen == null ? "" : chosen.toString());
		exec(db, "set local role " + role);
	}

	private static String read(Connection db, String query) throws SQLException {
		try (var rs = db.createStatement().executeQuery(query)) {
			rs.next();
			return rs.getString(1);
		}
	}

	private static long rows(Connection db, String query) throws SQLException {
		try (var rs = db.createStatement().executeQuery(query)) {
			rs.next();
			return rs.getLong(1);
		}
	}

	@Test
	void databaseRolesReadOnlyWhatTheirFunctionNeeds() throws Exception {
		assertThat(count("""
				select count(*) from pg_roles where rolname in ('gym_activity_read','gym_activity_detail')
				 and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb)
				 and not has_schema_privilege(rolname,'private','CREATE')""")).isEqualTo(2);
		// 두 이력 표에서 역할이 읽는 열 전부. gym_app과 PUBLIC에는 하나도 없다.
		String columns = """
				select coalesce(string_agg(distinct a.attname,',' order by a.attname),'') from pg_attribute a
				where a.attrelid in ('private.center_actions'::regclass,'private.staff_events'::regclass) and a.attnum>0
				  and has_column_privilege('%s',a.attrelid,a.attnum,'SELECT')""";
		assertThat(text(columns.formatted("gym_activity_read")))
			.isEqualTo("actor_account_id,actor_kind,center_id,event_id,id,occurred_at,operation,target_id");
		assertThat(text(columns.formatted("gym_activity_detail")))
			.isEqualTo("after_value,before_value,center_id,event_id,id,operation,reason");
		assertThat(text(columns.formatted("gym_app"))).isEmpty();
		assertThat(text(columns.formatted("public"))).isEmpty();
		// 계정과 회원 표에서는 표시 값만 읽는다. 쓰기 권한은 어디에도 없다.
		assertThat(text("""
				select string_agg(a.attrelid::regclass||'.'||a.attname,',' order by a.attrelid::regclass::text collate "C",a.attname) from pg_attribute a
				where a.attrelid in ('private.accounts'::regclass,'app.members'::regclass,'app.member_snapshots'::regclass) and a.attnum>0
				  and has_column_privilege('gym_activity_read',a.attrelid,a.attnum,'SELECT')"""))
			.isEqualTo("app.member_snapshots.center_id,app.member_snapshots.center_member_id,app.member_snapshots.name,"
					+ "app.member_snapshots.snapshot_no,app.members.id,app.members.name,private.accounts.id,private.accounts.login_id");
		assertThat(count("""
				select count(*) from pg_class t,unnest(array['gym_activity_read','gym_activity_detail']) r
				where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and has_any_column_privilege(r,t.oid,'INSERT,UPDATE') or t.relkind='r' and has_table_privilege(r,t.oid,'DELETE')"""))
			.isZero();
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||has_function_privilege('gym_app',p.oid,'EXECUTE')
				  ||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname) from pg_proc p
				where p.pronamespace='private'::regnamespace and p.proname in ('list_activities','get_activity','activity_rows','history_viewer',
				  'activity_center','activity_operations','activity_change')"""))
			.isEqualTo("activity_center:gym_auth:true:false:false activity_change:gym_deploy:false:false:false "
					+ "activity_operations:gym_deploy:false:false:false activity_rows:gym_activity_read:true:false:false "
					+ "get_activity:gym_activity_detail:true:true:false history_viewer:gym_auth:true:false:false "
					+ "list_activities:gym_activity_read:true:true:false");
		assertThat(count("select count(*) from pg_class where oid in ('private.center_actions'::regclass,'private.staff_events'::regclass) "
				+ "and relrowsecurity and relforcerowsecurity")).isEqualTo(2);

		Gym gym = newGym("행 정책");
		Gym far = newGym("행 정책 밖");
		Admin worker = coach(gym.center(), HISTORY.toArray(String[]::new));
		ok(suspend(gym.center(), 1));
		ok(suspend(far.center(), 1));
		String mine = "select count(*) from private.center_actions where center_id='" + gym.center() + "'";
		String all = "select count(*) from private.center_actions";
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			for (Admin staff : List.of(gym.admin(), worker)) {
				act(db, staff, "gym_activity_read", null);
				assertThat(rows(db, all)).isEqualTo(rows(db, mine)).isPositive();
				// 다른 센터를 고른 것처럼 꾸며도 직원에게는 자기 센터만 보인다.
				act(db, staff, "gym_activity_read", far.center());
				assertThat(rows(db, all)).isEqualTo(rows(db, mine)).isPositive();
			}
			act(db, app, "gym_activity_read", null);
			assertThat(rows(db, all)).isZero();
			act(db, app, "gym_activity_read", gym.center());
			assertThat(rows(db, all)).isEqualTo(rows(db, mine)).isPositive();
			// 앱 관리자의 아이디는 목록 역할이 읽을 수 없다.
			assertThat(rows(db, "select count(*) from private.accounts where id='" + app.accountId() + "'")).isZero();
			assertThat(rows(db, "select count(*) from private.accounts where id='" + gym.admin().accountId() + "'")).isOne();
			// 사유가 있는 행은 상세 역할에서도 코치에게 닫힌다.
			act(db, worker, "gym_activity_detail", null);
			assertThat(rows(db, "select count(reason) from private.center_actions")).isZero();
			act(db, gym.admin(), "gym_activity_detail", null);
			assertThat(rows(db, "select count(reason) from private.center_actions")).isOne();
			act(db, app, "gym_activity_read", gym.center());
			assertThatThrownBy(() -> rows(db, "select count(reason) from private.center_actions"))
				.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("42501"));
			db.rollback();
		}
		try (Connection db = appConnection()) {
			for (String table : List.of("center_actions", "staff_events")) {
				assertThatThrownBy(() -> rows(db, "select count(*) from private." + table))
					.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("42501"));
			}
		}
	}

	/** 저장 형식이 정한 것과 다르면 일부만 내보내지 않고 서버 오류로 끝난다. */
	@Test
	void unknownStoredKeysAreNeverReturned() throws Exception {
		for (String[] bad : new String[][] { { "revoke_pass", "{\"revoked_at\":null}" }, { "admin_book", "{}" },
				{ "admin_disconnect", "{\"status\":\"active\",\"phone\":\"1\"}" }, { "adjust_uses", null } }) {
			assertThatThrownBy(() -> text("select private.activity_change(?,?::jsonb)", bad[0], bad[1]))
				.hasStackTraceContaining("정하지 않은 전후 값");
		}
		assertThat(text("select private.activity_change('revoke_pass','{\"revoked_at\":null,\"remaining_uses\":3}')"))
			.isEqualTo("{\"revokedAt\": null, \"remainingUses\": 3}");
	}

	// ---------------------------------------------------------------- 규모

	/** 93일에 1만 건(다른 센터의 1만 건도 함께). 표를 읽는 횟수가 행 수를 따라 늘지 않아야 한다. */
	@Test
	void tenThousandEventsAreReadWithoutPerRowQueries() throws Exception {
		Gym gym = newGym("규모");
		Gym far = newGym("규모 밖");
		// 다른 센터의 직원이 많아도 자격 확인이 그만큼 늘지 않아야 한다.
		for (int i = 0; i < 40; i++) {
			newAdmin(provisionCenter("다른 센터 " + i));
		}
		for (Gym g : List.of(gym, far)) {
			sql("""
					with m as (insert into app.center_members(center_id,status,approved_at,withdrawn_at)
					    select ?,'withdrawn',now(),now() from generate_series(1,2000) returning id,center_id),
					s as (insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
					    select m.center_id,m.id,'회원 '||n,'821000000000','2000-01-01','female',now(),'withdrawal',n from m,generate_series(1,2) n
					    returning 1),
					p as (insert into app.passes(id,center_id,center_member_id,name,kind,starts_on,ends_on,cancel_limit,hold_days_limit,
					      hold_days_left,hold_count_limit,holds_left,issued_by)
					    select gen_random_uuid(),m.center_id,m.id,'무제한권','unlimited','2020-01-01','2020-12-31',null,0,0,0,0,? from m
					    returning id),
					t as (select row_number() over () n,id,op from (select id,'admin_disconnect' op from m
					    union all select id,'issue_pass' from p) z)
					insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
					  select gen_random_uuid(),?,'admin',?,?,t.op,t.id,?::timestamptz-(g%93)*interval '1 day' from t
					    join generate_series(1,10000) g on t.n=g%4000+1""", g.center(), g.admin().adminId(), g.center(),
					g.admin().accountId(), g.admin().adminId(), odt(clock.base()));
		}
		sql("analyze private.center_actions");
		sql("analyze app.passes");
		sql("analyze app.center_members");
		sql("analyze app.member_snapshots");
		String span = "?fromDate=" + today().minusDays(92) + "&untilDate=" + today().plusDays(1);
		Admin worker = coach(gym.center(), HISTORY.toArray(String[]::new));
		List<Long> millis = new ArrayList<>();
		for (Admin viewer : List.of(gym.admin(), worker, app, gym.admin(), worker, app)) {
			long from = System.nanoTime();
			Reply reply = call("GET", activities(gym.center()) + span, viewer.token(), null);
			millis.add((System.nanoTime() - from) / 1_000_000);
			assertThat(data(reply).size()).isBetween(9_900, 10_010);
		}
		String scans = """
				select sum(coalesce(seq_scan,0)+coalesce(idx_scan,0)) from pg_stat_xact_user_tables where schemaname in ('app','private')""";
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			act(db, gym.admin(), "gym_app", null);
			long size = rows(db, "select jsonb_array_length(private.list_activities('" + clock.base() + "','" + gym.center() + "','"
					+ today().minusDays(92) + "','" + today().plusDays(1) + "',null))");
			exec(db, "reset role");
			String perTable = read(db, """
					select string_agg(relname||'='||(coalesce(seq_scan,0)+coalesce(idx_scan,0)),' ' order by relname)
					from pg_stat_xact_user_tables where schemaname in ('app','private') and coalesce(seq_scan,0)+coalesce(idx_scan,0)>0""");
			long reads = rows(db, scans);
			System.out.println("Y9 규모 측정: " + size + "건, HTTP ms " + millis + ", 표 읽기 " + reads + "회 " + perTable);
			assertThat(size).isGreaterThan(9_900);
			// 이력과 대상 표는 표마다 몇 번뿐이고, 나머지는 본인 자격 확인이라 이력 행 수나 다른 센터의 직원 수와 무관하다.
			assertThat(perTable.split(" ")).filteredOn(t -> !t.matches("(accounts|admin_memberships|app_admins|auth_sessions|center_admins)=.*"))
				.isNotEmpty().allMatch(t -> Integer.parseInt(t.substring(t.indexOf('=') + 1)) <= 3, perTable);
			assertThat(reads).as(perTable).isLessThan(300);
			db.rollback();
		}
		assertThat(millis).allMatch(ms -> ms < 5_000);
	}

}
