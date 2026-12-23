package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.gymapp.push.PushTestAccess;

import tools.jackson.databind.JsonNode;

/** V38 게시한 공지의 수정과 삭제. */
class AnnouncementEditIntegrationTest extends PushSupport {

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	/** 공지 알림과 발송 대기 전체. 수정과 삭제는 어느 것도 바꾸지 않는다. */
	private static String told(UUID c) throws Exception {
		return text("select (select coalesce(string_agg(to_jsonb(n)::text,',' order by n.id),'') from app.notifications n where n.center_id=?)||'/'||"
				+ "(select coalesce(string_agg(to_jsonb(q)::text,',' order by q.id),'') from app.push_outbox q join app.notifications n "
				+ "on n.id=q.notification_id where n.center_id=?)", c, c);
	}

	private static String stored(UUID g) throws Exception {
		return text("select coalesce(title,'-')||'|'||coalesce(body,'-')||'|'||is_pinned||'|'||(deleted_at is not null) from app.announcements where id=?", g);
	}

	private static long history(UUID g, String op) throws Exception {
		return count("select count(*) from private.center_actions where target_id=? and operation=? "
				+ "and num_nonnulls(reason,before_value,after_value)=0", g, op);
	}

	// ---------------------------------------------------------------- 수정

	@Test
	void editingReplacesAllThreeValuesAndOnlyThePinMovesTheRow() throws Exception {
		Gym gym = newGym("공지 수정");
		UUID c = gym.center();
		Phone p = phone(registered(gym));
		Member m = p.member();
		UUID first = publishOk(gym.admin(), c, "하나", false);
		clock.advance(Duration.ofSeconds(1));
		UUID second = publishOk(app, c, "둘", false);
		clock.advance(Duration.ofSeconds(1));
		UUID third = publishOk(gym.admin(), c, "셋", false);
		assertThat(ids(data(notices(m.token(), c)), "announcementId")).containsExactly(third.toString(), second.toString(), first.toString());
		String published = data(notice(m.token(), c, first)).path("publishedAt").asString();
		String told = told(c);

		JsonNode done = data(edit(gym.admin(), c, first, " 고친 제목 ", "고친 본문\n<b>둘째</b> 줄", true));
		assertThat(done).isEqualTo(objectMapper.valueToTree(map("announcementId", first)));
		for (JsonNode row : List.of(data(notice(m.token(), c, first)), data(adminNotice(app, c, first)))) {
			assertThat(row).isEqualTo(objectMapper.valueToTree(map("announcementId", first, "title", " 고친 제목 ", "body", "고친 본문\n<b>둘째</b> 줄",
					"isPinned", true, "publishedAt", published)));
		}
		JsonNode rows = data(notices(m.token(), c));
		assertThat(ids(rows, "announcementId")).containsExactly(first.toString(), third.toString(), second.toString());
		assertThat(rows.get(0).path("title").asString()).isEqualTo(" 고친 제목 ");
		assertThat(data(adminNotices(gym.admin(), c))).isEqualTo(rows);
		// 고정을 풀면 게시 시각 순서의 제자리로 돌아간다. 앱 관리자가 올린 것도 센터가 고친다.
		ok(edit(app, c, first, "하나", "하나 본문", false));
		ok(edit(gym.admin(), c, second, "둘", "둘 본문", true));
		assertThat(ids(data(notices(m.token(), c)), "announcementId")).containsExactly(second.toString(), third.toString(), first.toString());
		// 같은 값도 성공하고 이력만 한 건 남는다.
		String same = stored(second);
		ok(edit(gym.admin(), c, second, "둘", "둘 본문", true));
		assertThat(stored(second)).isEqualTo(same);
		assertThat(history(second, UPDATE)).isEqualTo(2);
		// 처리자는 처음 올린 사람 그대로이고, 알림과 발송 대기는 늘지도 바뀌지도 않는다.
		assertThat(text("select (admin_id is null)::text||(app_action_id is not null) from app.announcements where id=?", second)).isEqualTo("truetrue");
		assertThat(told(c)).isEqualTo(told);
		// 상한까지는 받는다.
		ok(edit(gym.admin(), c, third, "🏋".repeat(100), "🧘".repeat(5000), false));
		assertThat(data(notice(m.token(), c, third)).path("body").asString()).isEqualTo("🧘".repeat(5000));
	}

	@Test
	void badValuesChangeNothing() throws Exception {
		Gym gym = newGym("공지 수정 입력");
		UUID c = gym.center();
		registered(gym);
		UUID g = publishOk(gym.admin(), c, "처음", false);
		String before = everything();
		List<Map<String, Object>> shaped = new ArrayList<>();
		for (Object bad : new Object[] { null, "", " \t\n", "\u3000\u00a0", 3, List.of("가"), "가\u0000나" }) {
			shaped.add(edited(g, bad, "본문", false));
			shaped.add(edited(g, "제목", bad, false));
		}
		for (Object bad : new Object[] { null, "true", 1 }) {
			shaped.add(edited(g, "제목", "본문", bad));
		}
		for (String key : List.of("title", "body", "isPinned")) {
			Map<String, Object> missing = edited(g, "제목", "본문", false);
			missing.remove(key);
			shaped.add(missing);
		}
		for (String extra : List.of("reason", "expectedVersion", "publishedAt")) {
			Map<String, Object> more = edited(g, "제목", "본문", false);
			more.put(extra, WHY);
			shaped.add(more);
		}
		String path = adminBase(c) + "/announcements/";
		for (Admin actor : List.of(gym.admin(), app)) {
			for (Map<String, Object> input : shaped) {
				invalid(business(actor, c, UPDATE, input, UUID.randomUUID()));
				invalid(x8(actor.token(), UPDATE, UUID.randomUUID(), c, input));
			}
			for (Map<String, Object> input : List.of(edited(g, "가".repeat(101), "본문", false), edited(g, "제목", "나".repeat(5001), false))) {
				invalid(business(actor, c, UPDATE, input, UUID.randomUUID()));
				assertThat(data(x8(actor.token(), UPDATE, UUID.randomUUID(), c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			}
			invalid(call("PUT", path + g, actor.token(), notice("제목", "본문", false)));
			invalid(call("PUT", path + "x", actor.token(), map("title", "가", "body", "나", "isPinned", false, "requestId", UUID.randomUUID())));
			invalid(post(path + g + "/delete", actor.token(), Map.of()));
			invalid(post(path + g + "/delete", actor.token(), map("requestId", "x")));
			invalid(post(path + g + "/delete", actor.token(), map("requestId", UUID.randomUUID(), "reason", WHY)));
			invalid(post(path + "x/delete", actor.token(), map("requestId", UUID.randomUUID())));
			invalid(x8(actor.token(), DELETE, UUID.randomUUID(), c, Map.of()));
			invalid(x8(actor.token(), DELETE, UUID.randomUUID(), c, map("announcementId", g, "reason", WHY)));
		}
		assertThat(everything()).isEqualTo(before);
	}

	@Test
	void theSameKeyKeepsItsFirstResultEvenAfterLaterChanges() throws Exception {
		Gym gym = newGym("공지 수정 재전송");
		UUID c = gym.center();
		registered(gym);
		for (Admin actor : List.of(gym.admin(), app)) {
			UUID g = publishOk(actor, c, "처음", false);
			UUID r = UUID.randomUUID();
			Map<String, Object> input = edited(g, "고침", "본문", true);
			assertThat(data(x8(actor.token(), UPDATE, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			JsonNode done = data(business(actor, c, UPDATE, input, r));
			ok(edit(actor, c, g, "나중", "나중 본문", false));
			UUID d = UUID.randomUUID();
			String saved = stored(g);
			// 재전송은 나중 저장을 되돌리지 않는다.
			assertThat(data(business(actor, c, UPDATE, input, r))).isEqualTo(done);
			assertThat(stored(g)).isEqualTo(saved);
			for (Map<String, Object> different : List.of(edited(g, "고침 ", "본문", true), edited(g, "고침", "본문", false),
					edited(UUID.randomUUID(), "고침", "본문", true))) {
				assertFailure(business(actor, c, UPDATE, different, r), 409, "REQUEST_CONFLICT");
				assertFailure(x8(actor.token(), UPDATE, r, c, different), 409, "REQUEST_CONFLICT");
			}
			assertThat(data(business(actor, c, DELETE, map("announcementId", g), d))).isEqualTo(done);
			String before = everything();
			// 지운 뒤에도 두 요청의 재전송과 X8은 첫 결과다.
			for (String op : List.of(UPDATE, DELETE)) {
				Map<String, Object> sent = op.equals(UPDATE) ? input : map("announcementId", g);
				UUID key = op.equals(UPDATE) ? r : d;
				assertThat(data(business(actor, c, op, sent, key))).isEqualTo(done);
				assertThat(data(x8(actor.token(), op, key, c, sent))).isEqualTo(objectMapper.valueToTree(map("state", "DONE", "result", done)));
			}
			assertFailure(business(actor, c, DELETE, map("announcementId", UUID.randomUUID()), d), 409, "REQUEST_CONFLICT");
			assertThat(everything()).isEqualTo(before);
			assertThat(history(g, UPDATE)).isEqualTo(2);
			assertThat(history(g, DELETE)).isOne();
		}
	}

	// ---------------------------------------------------------------- 삭제

	@Test
	void deletingHidesTheNoticeButKeepsTheInboxAndSaysItWasDeleted() throws Exception {
		Gym gym = newGym("공지 삭제");
		Gym other = newGym("공지 삭제 밖");
		UUID c = gym.center();
		Phone p = phone(registered(gym));
		Member m = p.member();
		Member second = registered(gym);
		Member outside = registered(other);
		UUID keep = publishOk(gym.admin(), c, "남는 공지", false);
		UUID g = publishOk(gym.admin(), c, "지울 공지", true);
		UUID f = noticeOf(g, idOf(m));
		ok(readAll(second.token(), c, UUID.randomUUID()));
		JsonNode inbox = inbox(m.token(), c);
		JsonNode centers = data(myCenters(m.token()));
		JsonNode readInbox = inbox(second.token(), c);
		String told = told(c);

		assertThat(data(erase(gym.admin(), c, g))).isEqualTo(objectMapper.valueToTree(map("announcementId", g)));
		assertThat(stored(g)).isEqualTo("-|-|true|true");
		for (Reply reply : List.of(notices(m.token(), c), adminNotices(gym.admin(), c), adminNotices(app, c))) {
			assertThat(ids(data(reply), "announcementId")).containsExactly(keep.toString());
		}
		// 알림의 제목·읽음·미읽음 표시는 그대로이고 그 알림을 읽을 수 있다.
		assertThat(told(c)).isEqualTo(told);
		assertThat(inbox(m.token(), c)).isEqualTo(inbox);
		assertThat(inbox(second.token(), c)).isEqualTo(readInbox);
		assertThat(data(myCenters(m.token()))).isEqualTo(centers);
		assertBadgesMatchInbox(m.token());
		ok(read(m.token(), c, f, UUID.randomUUID()));
		assertThat(readAt(f)).isNotEqualTo("-");
		assertBadgesMatchInbox(m.token());

		// 지금 등록된 회원과 조회 권한자에게만 지워졌다고 말한다.
		gone(notice(m.token(), c, g));
		gone(adminNotice(gym.admin(), c, g));
		gone(adminNotice(app, c, g));
		gone(adminNotice(coach(c, "notice_read"), c, g));
		String unknown = notice(m.token(), c, UUID.randomUUID()).raw().body();
		denied(notice(m.token(), c, UUID.randomUUID()));
		assertThat(notice(outside.token(), c, g).raw().body()).isEqualTo(unknown);
		assertThat(notice(outside.token(), other.center(), g).raw().body()).isEqualTo(unknown);
		denied(adminNotice(coach(c, "schedule_read"), c, g));
		denied(adminNotice(other.admin(), c, g));
		denied(adminNotice(other.admin(), other.center(), g));
		denied(adminNotice(app, other.center(), g));

		// 다시 지우거나 고치면 STATE_CHANGED이고 아무것도 바뀌지 않는다.
		String before = everything();
		for (Admin actor : List.of(gym.admin(), app)) {
			closed(erase(actor, c, g));
			closed(edit(actor, c, g, "되살리기", "본문", false));
		}
		assertThat(everything()).isEqualTo(before);

		// 정지한 센터의 회원에게는 있든 지워졌든 없든 같고, 관리자는 그대로 안다.
		ok(suspend(c, 1));
		for (UUID id : List.of(g, keep, UUID.randomUUID())) {
			closed(notice(m.token(), c, id));
		}
		gone(adminNotice(gym.admin(), c, g));
		ok(resume(c, 2));
		gone(notice(m.token(), c, g));
		ok(leave(m.token(), c, UUID.randomUUID()));
		denied(notice(m.token(), c, g));
	}

	// ---------------------------------------------------------------- 권한

	@Test
	void theSameStaffWhoPublishMayEditAndDelete() throws Exception {
		Gym gym = newGym("공지 수정 권한");
		Gym other = newGym("공지 수정 권한 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		String[] rest = ALL_PERMISSIONS.stream().filter(p -> !p.equals("notice_manage")).toArray(String[]::new);
		Admin manager = coach(c, "notice_read", "notice_manage");
		record Case(Admin who, boolean write) {
		}
		for (Case v : List.of(new Case(gym.admin(), true), new Case(app, true), new Case(manager, true), new Case(coach(c, "notice_read"), false),
				new Case(coach(c, rest), false), new Case(coach(c), false), new Case(other.admin(), false),
				new Case(coach(other.center(), ALL_PERMISSIONS.toArray(String[]::new)), false))) {
			UUID g = publishOk(gym.admin(), c, "권한 확인", false);
			String before = stored(g);
			for (String op : List.of(UPDATE, DELETE)) {
				Map<String, Object> input = op.equals(UPDATE) ? edited(g, "고침", "본문", false) : map("announcementId", g);
				UUID r = UUID.randomUUID();
				Reply sent = business(v.who(), c, op, input, r);
				if (v.write()) {
					ok(sent);
					assertThat(data(x8(v.who().token(), op, r, c, input)).path("state").asString()).isEqualTo("DONE");
				}
				else {
					denied(sent);
					denied(x8(v.who().token(), op, r, c, input));
					assertThat(stored(g)).isEqualTo(before);
				}
			}
		}
		// 다른 센터의 공지(지운 것 포함)와 없는 공지는 똑같이 거절한다.
		UUID theirs = publishOk(other.admin(), other.center(), "남의 공지", false);
		UUID erased = publishOk(other.admin(), other.center(), "남의 지운 공지", false);
		ok(erase(other.admin(), other.center(), erased));
		String before = everything();
		for (Admin actor : List.of(gym.admin(), manager, app)) {
			String none = edit(actor, c, UUID.randomUUID(), "고침", "본문", false).raw().body();
			for (UUID id : List.of(theirs, erased, UUID.randomUUID())) {
				denied(edit(actor, c, id, "고침", "본문", false));
				denied(erase(actor, c, id));
				assertThat(edit(actor, c, id, "고침", "본문", false).raw().body()).isEqualTo(none);
				assertThat(erase(actor, c, id).raw().body()).isEqualTo(none);
			}
		}
		denied(edit(app, UUID.randomUUID(), theirs, "고침", "본문", false));
		String path = adminBase(other.center()) + "/announcements/" + theirs;
		for (String token : new String[] { m.token(), null }) {
			assertThat(call("PUT", path, token, map("title", "가", "body", "나", "isPinned", false, "requestId", UUID.randomUUID())).status())
				.isEqualTo(token == null ? 401 : 403);
			assertThat(post(path + "/delete", token, map("requestId", UUID.randomUUID())).status()).isEqualTo(token == null ? 401 : 403);
		}
		assertThat(everything()).isEqualTo(before);

		// 정지한 센터에서 직원은 닫히고 앱 관리자는 된다.
		UUID a = publishOk(gym.admin(), c, "정지 중 수정", false);
		ok(suspend(c, 1));
		for (Admin staff : List.of(gym.admin(), manager)) {
			closed(edit(staff, c, a, "고침", "본문", false));
			closed(erase(staff, c, a));
		}
		denied(erase(coach(c, "notice_read"), c, a));
		ok(edit(app, c, a, "앱이 고침", "본문", true));
		ok(erase(app, c, a));
		ok(resume(c, 2));

		// 권한을 잃으면 첫 결과도 다시 볼 수 없다.
		UUID b = publishOk(gym.admin(), c, "회수", false);
		UUID r = UUID.randomUUID();
		Map<String, Object> input = edited(b, "회수 전", "본문", false);
		ok(business(manager, c, UPDATE, input, r));
		sql("update private.admin_memberships set permissions='{notice_read}' where account_id=?", manager.accountId());
		denied(business(manager, c, UPDATE, input, r));
		denied(x8(manager.token(), UPDATE, r, c, input));
		denied(erase(manager, c, b));
	}

	// ---------------------------------------------------------------- 푸시

	@Test
	void waitingPushesAreDroppedAndSentSignalsOpenNothing() throws Exception {
		Gym gym = newGym("공지 삭제 푸시");
		UUID c = gym.center();
		Phone p = phone(registered(gym));
		UUID waiting = announce(gym, p, "보내기 전");
		UUID g = UUID.fromString(text("select n.announcement_id::text from app.push_outbox q join app.notifications n on n.id=q.notification_id where q.id=?",
				waiting));
		ok(erase(gym.admin(), c, g));
		assertThat(state(waiting)).isEqualTo("pending:0:-");
		tick();
		assertThat(state(waiting)).isEqualTo("skipped:1:not_receivable");
		assertThat(EXPO.messages()).isEmpty();
		assertThat(pending(p).isEmpty()).isTrue();

		// 승인하거나 보낸 뒤 지우면 신호의 참조로도 복귀 조회로도 내용이 나오지 않는다. 다른 공지는 그대로다.
		UUID other = announce(gym, p, "남는 공지");
		String kept = PushTestAccess.approve(this.context, other);
		UUID later = announce(gym, p, "승인 뒤");
		UUID h = UUID.fromString(text("select n.announcement_id::text from app.push_outbox q join app.notifications n on n.id=q.notification_id where q.id=?",
				later));
		String ref = PushTestAccess.approve(this.context, later);
		// 수정은 이미 정해진 푸시 내용을 바꾸지 않는다. 처음 제목으로 나간다.
		ok(edit(gym.admin(), c, h, "고친 제목", "본문", false));
		assertThat(delivery(p, ref).get(0).path("body").asString()).isEqualTo("승인 뒤");
		assertThat(ids(pending(p), "body")).containsExactly("승인 뒤", "남는 공지");
		ok(erase(gym.admin(), c, h));
		assertThat(delivery(p, ref).isEmpty()).isTrue();
		assertThat(ids(pending(p), "body")).containsExactly("남는 공지");
		assertThat(delivery(p, kept).size()).isOne();
		assertThat(ids(inbox(p.member().token(), c), "body")).contains("보내기 전", "승인 뒤", "남는 공지");

		// 수정한 공지의 대기 푸시는 평소처럼 나가고, 수정이 새 푸시를 만들지 않는다.
		UUID edited = announce(gym, p, "고치기 전");
		UUID k = UUID.fromString(text("select n.announcement_id::text from app.push_outbox q join app.notifications n on n.id=q.notification_id where q.id=?",
				edited));
		long made = count("select count(*) from app.push_outbox");
		ok(edit(gym.admin(), c, k, "고친 뒤", "본문", true));
		assertThat(count("select count(*) from app.push_outbox")).isEqualTo(made);
		tick();
		assertThat(state(edited)).startsWith("sent:1");
		assertThat(delivery(p, reference(p)).get(0).path("body").asString()).isEqualTo("고치기 전");
	}

	// ---------------------------------------------------------------- 이력

	/** 센터를 준비하며 생긴 다른 이력을 뺀 공지 이력. */
	private static List<JsonNode> notices(Reply reply) {
		List<JsonNode> out = new ArrayList<>();
		data(reply).forEach(row -> {
			if (row.path("targetType").asString().equals("announcement")) {
				out.add(row);
			}
		});
		return out;
	}

	@Test
	void eachChangeLeavesOneHistoryAndOneActivityWithoutTheText() throws Exception {
		Gym gym = newGym("공지 수정 이력");
		UUID c = gym.center();
		UUID g = publishOk(app, c, "첫 제목", false);
		clock.advance(Duration.ofSeconds(1));
		UUID r = UUID.randomUUID();
		Map<String, Object> input = edited(g, "새 제목", "비밀 본문", true);
		ok(business(app, c, UPDATE, input, r));
		ok(business(app, c, UPDATE, input, r));
		UUID d = UUID.randomUUID();
		String path = adminBase(c) + "/activities?fromDate=" + today() + "&untilDate=" + today().plusDays(1);
		List<JsonNode> open = notices(call("GET", path, gym.admin().token(), null));
		assertThat(open).hasSize(2);
		for (JsonNode row : open) {
			assertThat(row.path("targetLabel").asString()).isEqualTo("새 제목");
			assertThat(row.path("targetId").asString()).isEqualTo(g.toString());
		}
		clock.advance(Duration.ofSeconds(1));
		ok(business(app, c, DELETE, map("announcementId", g), d));
		ok(business(app, c, DELETE, map("announcementId", g), d));
		closed(erase(app, c, g));
		invalid(edit(app, c, g, " ", "본문", false));
		denied(erase(app, c, UUID.randomUUID()));
		// 앱 관리자의 활동은 재전송 한 건씩, 거절은 실패 한 건씩이다. 원 이력에는 성공한 첫 요청만 이어진다.
		String trail = text("select string_agg(operation||':'||outcome||':'||(center_action_id is not null),',' order by xmin::text::bigint) "
				+ "from private.app_admin_activities where account_id=? and operation in ('update_announcement','delete_announcement')", app.accountId());
		assertThat(trail).isEqualTo("update_announcement:success:true,update_announcement:success:false,delete_announcement:success:true,"
				+ "delete_announcement:success:false,delete_announcement:failure:false,update_announcement:failure:false,"
				+ "delete_announcement:failure:false");
		Reply list = call("GET", path, app.token(), null);
		assertThat(notices(list)).extracting(row -> row.path("operation").asString()).containsExactly(DELETE, UPDATE, PUBLISH);
		// 지운 공지의 세 기록은 ID와 제목 없이 남는다.
		for (JsonNode row : notices(list)) {
			assertThat(row.has("targetId") || row.has("targetLabel") || row.has("reason") || row.has("before")).isFalse();
			assertThat(data(call("GET", adminBase(c) + "/activities/" + row.path("eventId").asString(), app.token(), null))).isEqualTo(row);
		}
		assertThat(list.raw().body()).doesNotContain("제목", "본문");
		assertThat(count("select count(*) from private.center_actions a where a.center_id=? and to_jsonb(a)::text like '%본문%'", c)).isZero();
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void newFunctionsAndPoliciesAreNarrow() throws Exception {
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.proname in ('update_announcement','delete_announcement','require_announcement')"""))
			.isEqualTo("delete_announcement:gym_command_exec:false:true:false:false require_announcement:gym_command_exec:false:true:false:false "
					+ "update_announcement:gym_command_exec:false:true:false:false");
		assertThat(text("select string_agg(polname||':'||polcmd::text,',' order by polname) from pg_policy where polrelid='app.announcements'::regclass"))
			.isEqualTo("activity_read:r,announcements_booking_read_select:r,announcements_exec_insert:a,announcements_exec_select:r,"
					+ "announcements_exec_update:w,announcements_notify_select:r,announcements_push:r,notice_read:r");
		assertThat(count("select count(*) from pg_policy where polrelid='app.announcements'::regclass and 0=any(polroles)")).isZero();
		assertThat(count("select count(*) from pg_class c, aclexplode(c.relacl) a where c.oid='app.announcements'::regclass "
				+ "and a.grantee<>c.relowner")).isZero();
		// 배포 뒤 남은 임시 권한이 없다.
		assertThat(count("select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy' "
				+ "and (has_schema_privilege(r.oid,'private','CREATE') or has_schema_privilege(r.oid,'core','CREATE'))")).isZero();
	}

}
