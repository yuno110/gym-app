package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** V33 공지 게시(54)와 관리자·회원의 목록(26)·상세(27). */
class NoticeIntegrationTest extends NoticeSupport {

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static void at(UUID g, Instant when) throws Exception {
		sql("update app.announcements set published_at=? where id=?", odt(when), g);
	}

	// ---------------------------------------------------------------- 목록·상세·입력

	@Test
	void listsPinnedFirstThenNewestThenIdAndOnlyDetailHasTheBody() throws Exception {
		Gym gym = newGym("공지 목록");
		UUID c = gym.center();
		Member m = registered(gym);
		for (Reply empty : List.of(notices(m.token(), c), adminNotices(gym.admin(), c))) {
			assertThat(data(empty).isArray()).isTrue();
			assertThat(data(empty).size()).isZero();
		}
		Instant t = clock.base();
		// 고정과 일반을 번갈아 올리고 각각 옛것, 같은 시각 셋, 새것을 둔다. 마이크로초 차이도 순서에 들어간다.
		List<UUID> pinned = new ArrayList<>();
		List<UUID> plain = new ArrayList<>();
		for (int i = 0; i < 6; i++) {
			for (boolean pin : new boolean[] { false, true }) {
				UUID g = publishOk(i % 2 == 0 ? gym.admin() : app, c, (pin ? "고정 " : "일반 ") + i, pin);
				at(g, i < 3 ? t.minusSeconds(100) : t.minusSeconds(100).plusNanos(1000L * (i - 4)));
				(pin ? pinned : plain).add(g);
			}
		}
		List<String> expected = new ArrayList<>();
		for (List<UUID> group : List.of(pinned, plain)) {
			expected.add(group.get(5).toString());
			// i=0,1,2와 4는 같은 시각이라 ID 순서다.
			group.stream().filter(g -> !g.equals(group.get(5)) && !g.equals(group.get(3))).map(UUID::toString).sorted().forEach(expected::add);
			expected.add(group.get(3).toString());
		}
		JsonNode mine = data(notices(m.token(), c));
		assertThat(ids(mine, "announcementId")).isEqualTo(expected);
		assertThat(data(adminNotices(gym.admin(), c))).isEqualTo(mine);
		assertThat(data(adminNotices(app, c))).isEqualTo(mine);
		for (JsonNode row : mine) {
			assertThat(row.propertyNames()).containsExactlyInAnyOrder("announcementId", "title", "isPinned", "publishedAt");
			assertThat(row.path("publishedAt").asString()).matches("\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{6}Z");
			UUID g = UUID.fromString(row.path("announcementId").asString());
			JsonNode detail = data(notice(m.token(), c, g));
			assertThat(detail.propertyNames()).containsExactlyInAnyOrder("announcementId", "title", "isPinned", "publishedAt", "body");
			assertThat(detail.path("body").asString()).isEqualTo(row.path("title").asString() + " 본문");
			assertThat(detail.path("isPinned").asBoolean()).isEqualTo(row.path("title").asString().startsWith("고정"));
			assertThat(detail.path("publishedAt")).isEqualTo(row.path("publishedAt"));
			assertThat(data(adminNotice(gym.admin(), c, g))).isEqualTo(detail);
		}
	}

	@Test
	void textIsStoredExactlyAndLimitsCountCodePoints() throws Exception {
		Gym gym = newGym("공지 글");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID n = idOf(m);
		List<String[]> texts = List.of(new String[] { "가".repeat(100), "나".repeat(5000) },
				new String[] { "🏋".repeat(100), "🧘".repeat(5000) },
				new String[] { "  앞뒤 공백 ", "\n첫 줄\r\n\t둘째 줄\n\n마지막 https://example.com/?a=1&b=2 \n" },
				new String[] { "<b>굵게</b> & \"따옴표\" '홑' \\ {} %s", "<script>alert(1)</script>\n<a href='javascript:x'>링크</a> &lt; ${a} \u200b" },
				new String[] { "가".repeat(60), "." }, new String[] { "가".repeat(61), "." }, new String[] { "🏋".repeat(61), "." });
		for (String[] v : texts) {
			UUID r = UUID.randomUUID();
			UUID g = UUID.fromString(data(business(gym.admin(), c, PUBLISH, notice(v[0], v[1], false), r)).path("announcementId").asString());
			for (JsonNode detail : List.of(data(notice(m.token(), c, g)), data(adminNotice(app, c, g)))) {
				assertThat(detail.path("title").asString()).isEqualTo(v[0]);
				assertThat(detail.path("body").asString()).isEqualTo(v[1]);
			}
			int length = v[0].codePointCount(0, v[0].length());
			String told = length > 60 ? v[0].substring(0, v[0].offsetByCodePoints(0, 59)) + "…" : v[0];
			assertThat(text("select kind||'|'||title||'|'||body from app.notifications where announcement_id=? and member_id=?", g, n))
				.isEqualTo("announcement|새 공지|" + told);
			assertThat(data(x8(gym.admin().token(), PUBLISH, r, c, notice(v[0], v[1], false))).path("result").path("announcementId").asString())
				.isEqualTo(g.toString());
		}
	}

	@Test
	void malformedInputIsRejectedWithoutAnyEffect() throws Exception {
		Gym gym = newGym("공지 입력");
		UUID c = gym.center();
		registered(gym);
		UUID g = publishOk(gym.admin(), c, "처음", false);
		String before = everything();
		List<Map<String, Object>> shaped = new ArrayList<>();
		for (Object bad : new Object[] { null, "", " ", "\t\r\n", "\u3000\u00a0", 3, true, List.of("가"), Map.of("a", 1), "가\u0000나" }) {
			shaped.add(notice(bad, "본문", false));
			shaped.add(notice("제목", bad, false));
		}
		for (Object bad : new Object[] { null, "true", 1, 0, List.of() }) {
			shaped.add(notice("제목", "본문", bad));
		}
		for (String key : List.of("title", "body", "isPinned")) {
			Map<String, Object> missing = notice("제목", "본문", false);
			missing.remove(key);
			shaped.add(missing);
		}
		for (String extra : List.of("reason", "centerId", "adminId", "publishedAt", "attachments")) {
			Map<String, Object> more = notice("제목", "본문", false);
			more.put(extra, WHY);
			shaped.add(more);
		}
		for (Admin actor : List.of(gym.admin(), app)) {
			for (Map<String, Object> input : shaped) {
				invalid(business(actor, c, PUBLISH, input, UUID.randomUUID()));
				invalid(x8(actor.token(), PUBLISH, UUID.randomUUID(), c, input));
			}
			// 상한은 새로 저장할 때만 본다. X8은 결과가 없다고 답한다.
			for (Map<String, Object> input : List.of(notice("가".repeat(101), "본문", false), notice("🏋".repeat(101), "본문", false),
					notice("제목", "나".repeat(5001), true))) {
				invalid(business(actor, c, PUBLISH, input, UUID.randomUUID()));
				assertThat(data(x8(actor.token(), PUBLISH, UUID.randomUUID(), c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			}
			invalid(post(adminBase(c) + "/announcements", actor.token(), notice("제목", "본문", false)));
			for (Object r : new Object[] { null, "", "x" }) {
				Map<String, Object> body = notice("제목", "본문", false);
				body.put("requestId", r);
				invalid(post(adminBase(c) + "/announcements", actor.token(), body));
			}
			invalid(call("GET", adminBase(c) + "/announcements/x", actor.token(), null));
		}
		// 수정은 PUT, 삭제는 POST …/delete뿐이다.
		for (String method : List.of("PATCH", "DELETE")) {
			assertThat(call(method, adminBase(c) + "/announcements/" + g, app.token(), notice("새 제목", "본문", true)).status()).isEqualTo(403);
		}
		assertThat(everything()).isEqualTo(before);
	}

	// ---------------------------------------------------------------- 알림

	@Test
	void eachCurrentMemberGetsExactlyOneNoticeForTheirOwnCenter() throws Exception {
		Gym gym = newGym("공지 알림");
		Gym other = newGym("공지 알림 밖");
		UUID c = gym.center();
		Member a = registered(gym);
		Member b = registered(gym);
		Member both = registered(gym);
		registered(other, both.token());
		Member outside = registered(other);
		Member left = registered(gym);
		ok(leave(left.token(), c, UUID.randomUUID()));
		Member removed = registered(gym);
		ok(business(gym.admin(), c, "admin_disconnect", map("centerMemberId", removed.centerMemberId()), UUID.randomUUID()));
		String waiting = newMemberToken();
		join(waiting, c);
		String refused = newMemberToken();
		ok(reject(gym.admin(), c, join(refused, c), UUID.randomUUID()));
		Member gone = registered(gym);
		ok(withdrawNow(gone.token()));

		UUID r = UUID.randomUUID();
		Map<String, Object> input = notice("휴관 안내", "내일 쉽니다", true);
		JsonNode made = data(business(gym.admin(), c, PUBLISH, input, r));
		UUID g = UUID.fromString(made.path("announcementId").asString());
		for (int i = 0; i < 3; i++) {
			assertThat(data(business(gym.admin(), c, PUBLISH, input, r))).isEqualTo(made);
		}
		assertThat(count("select count(*) from app.announcements where center_id=?", c)).isOne();
		assertThat(count("select count(*) from app.notifications where announcement_id=?", g)).isEqualTo(3);
		for (Member m : List.of(a, b, both)) {
			assertThat(told(g, idOf(m))).isOne();
			JsonNode row = find(inbox(m.token(), c), "announcementId", g);
			assertThat(row.path("title").asString()).isEqualTo("새 공지");
			assertThat(row.path("body").asString()).isEqualTo("휴관 안내");
			assertThat(row.path("centerId").asString()).isEqualTo(c.toString());
			assertThat(row.path("kind").asString()).isEqualTo("announcement");
			for (String key : List.of("registrationResult", "classId", "classDate", "passId", "readAt")) {
				assertThat(row.path(key).isNull()).as(key).isTrue();
			}
			assertThat(data(notice(m.token(), c, UUID.fromString(row.path("announcementId").asString()))).path("title").asString())
				.isEqualTo("휴관 안내");
			assertBadgesMatchInbox(m.token());
		}
		// 다른 센터의 공지는 그 센터 범위에서만 보이고 09도 센터별로 갈린다.
		assertThat(ids(inbox(both.token(), other.center()), "kind")).doesNotContain("announcement");
		UUID second = publishOk(other.admin(), other.center(), "다른 센터 공지", false);
		assertThat(told(second, idOf(both))).isOne();
		assertThat(told(second, idOf(a))).isZero();
		assertThat(told(g, idOf(outside))).isZero();
		assertThat(ids(inbox(both.token(), c), "announcementId")).contains(g.toString()).doesNotContain(second.toString());
		// 게시 뒤에 등록한 회원은 공지를 보지만 지난 알림은 받지 않는다.
		Member late = registered(gym);
		ok(notice(late.token(), c, g));
		assertThat(told(g, idOf(late))).isZero();
	}

	// ---------------------------------------------------------------- 회원의 접근

	@Test
	void membersReadOnlyWhileRegisteredInAnOpenCenter() throws Exception {
		Gym gym = newGym("공지 접근");
		Gym other = newGym("공지 접근 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID g = publishOk(app, c, "올린 공지", false);
		UUID theirs = publishOk(other.admin(), other.center(), "남의 공지", false);
		UUID none = UUID.randomUUID();
		String waiting = newMemberToken();
		join(waiting, c);
		ok(notices(m.token(), c));
		assertThat(notice(m.token(), c, theirs).raw().body()).isEqualTo(notice(m.token(), c, none).raw().body());
		denied(notice(m.token(), c, theirs));
		String incomplete = otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString();
		for (UUID center : List.of(c, other.center(), none)) {
			for (UUID id : List.of(g, theirs, none)) {
				denied(notice(waiting, center, id));
				assertFailure(notice(null, center, id), 401, "SESSION_INVALID");
				assertFailure(notice(incomplete, center, id), 403, "SIGNUP_INCOMPLETE");
				denied(notice(gym.admin().token(), center, id));
			}
			denied(notices(waiting, center));
			assertFailure(notices(incomplete, center), 403, "SIGNUP_INCOMPLETE");
			denied(notices(app.token(), center));
		}
		denied(notices(m.token(), other.center()));

		// 정지하면 있는 공지와 없는 공지가 똑같이 닫히고 09와 맞는다. 등록이 없는 사람에게는 정지했다는 것도 알리지 않는다.
		ok(suspend(c, 1));
		closed(notices(m.token(), c));
		for (UUID id : List.of(g, theirs, none)) {
			closed(notice(m.token(), c, id));
			denied(notice(waiting, c, id));
		}
		assertThat(data(myCenters(m.token())).path("active").get(0).path("canReadAnnouncements").asBoolean()).isFalse();
		assertThat(data(adminNotices(gym.admin(), c)).size()).isOne();
		ok(adminNotice(app, c, g));
		closed(publish(gym.admin(), c, "정지 중", "본문", false));
		closed(publish(coach(c, "notice_read", "notice_manage"), c, "정지 중", "본문", false));
		// 앱 관리자는 정지 중에도 올리고 알림도 평소와 같다. 정지 중에는 내용이 열리지 않고 복구하면 열린다.
		UUID during = publishOk(app, c, "정지 중 앱 공지", true);
		assertThat(told(during, idOf(m))).isOne();
		assertThat(ids(inbox(m.token(), c), "announcementId")).contains(during.toString());
		closed(notice(m.token(), c, during));
		assertBadgesMatchInbox(m.token());
		ok(resume(c, 2));
		assertThat(ids(data(notices(m.token(), c)), "announcementId")).containsExactly(during.toString(), g.toString());
		ok(notice(m.token(), c, during));
		assertThat(data(myCenters(m.token())).path("active").get(0).path("canReadAnnouncements").asBoolean()).isTrue();

		ok(leave(m.token(), c, UUID.randomUUID()));
		denied(notices(m.token(), c));
		denied(notice(m.token(), c, g));
		Member back = registered(gym, m.token());
		ok(notice(back.token(), c, g));
		ok(withdrawNow(back.token()));
		assertFailure(notices(back.token(), c), 401, "SESSION_INVALID");
		// 탈퇴는 그 회원의 알림만 지운다.
		assertThat(count("select count(*) from app.notifications where announcement_id in (?,?)", g, during)).isZero();
		assertThat(count("select count(*) from app.announcements where center_id=?", c)).isEqualTo(2);
	}

	// ---------------------------------------------------------------- 관리자의 권한과 노출

	@Test
	void eachStaffRoleGetsExactlyItsOwnCallsAndNobodySeesWhoPublished() throws Exception {
		Gym gym = newGym("공지 권한");
		Gym other = newGym("공지 권한 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID g = publishOk(gym.admin(), c, "센터가 올림", false);
		UUID byApp = publishOk(app, c, "앱 관리자가 올림", false);
		UUID theirs = publishOk(other.admin(), other.center(), "남의 공지", false);
		String[] rest = ALL_PERMISSIONS.stream().filter(p -> !p.startsWith("notice_")).toArray(String[]::new);
		record Case(Admin who, boolean read, boolean write) {
		}
		Admin manager = coach(c, "notice_read", "notice_manage");
		Admin reader = coach(c, "notice_read");
		int made = 2;
		for (Case v : List.of(new Case(gym.admin(), true, true), new Case(app, true, true), new Case(reader, true, false),
				new Case(manager, true, true),
				new Case(coach(c, rest), false, false), new Case(coach(c), false, false), new Case(other.admin(), false, false),
				new Case(coach(other.center(), ALL_PERMISSIONS.toArray(String[]::new)), false, false))) {
			UUID r = UUID.randomUUID();
			if (v.read()) {
				assertThat(data(adminNotices(v.who(), c)).size()).isEqualTo(made);
				ok(adminNotice(v.who(), c, g));
				denied(adminNotice(v.who(), c, theirs));
				assertThat(adminNotice(v.who(), c, theirs).raw().body()).isEqualTo(adminNotice(v.who(), c, UUID.randomUUID()).raw().body());
			}
			else {
				denied(adminNotices(v.who(), c));
				denied(adminNotice(v.who(), c, g));
			}
			Map<String, Object> input = notice("권한 확인", "본문", false);
			Reply sent = business(v.who(), c, PUBLISH, input, r);
			if (v.write()) {
				ok(sent);
				made++;
				assertThat(data(x8(v.who().token(), PUBLISH, r, c, input)).path("result")).isEqualTo(sent.data());
			}
			else {
				denied(sent);
				denied(x8(v.who().token(), PUBLISH, r, c, input));
			}
		}
		for (String token : new String[] { m.token(), null }) {
			for (Reply reply : List.of(call("GET", adminBase(c) + "/announcements", token, null),
					post(adminBase(c) + "/announcements", token, map("title", "가", "body", "나", "isPinned", false, "requestId", UUID.randomUUID())))) {
				assertThat(reply.status()).isEqualTo(token == null ? 401 : 403);
			}
		}
		denied(adminNotices(app, UUID.randomUUID()));
		denied(publish(app, UUID.randomUUID(), "없는 센터", "본문", false));

		// 처리자는 어디에도 나오지 않고, 앱 관리자가 올린 것도 회원에게는 센터가 올린 것과 같은 모양이다.
		String[] secrets = { app.accountId().toString(), gym.admin().accountId().toString(), gym.admin().adminId().toString(), "app_admin",
				"actor", "admin" };
		for (Reply reply : List.of(notices(m.token(), c), notice(m.token(), c, byApp), adminNotices(reader, c), adminNotice(reader, c, byApp),
				call("GET", INBOX + "?centerId=" + c, m.token(), null))) {
			assertThat(reply.raw().body()).doesNotContain(secrets);
		}
		assertThat(data(notice(m.token(), c, byApp)).propertyNames()).isEqualTo(data(notice(m.token(), c, g)).propertyNames());
		assertThat(text("select string_agg((admin_id is not null)||':'||(app_action_id is not null),',' order by title) from app.announcements where id in (?,?)",
				g, byApp)).isEqualTo("true:false,false:true");
		assertThat(count("select count(*) from private.center_actions a join app.announcements n on n.id=a.target_id and n.center_id=a.center_id "
				+ "where a.operation='publish_announcement' and a.center_id=? and num_nonnulls(a.reason,a.before_value,a.after_value)=0", c)).isEqualTo(made);

		// 권한과 자격을 잃으면 조회·게시·X8이 바로 닫힌다.
		UUID r = UUID.randomUUID();
		Map<String, Object> input = notice("회수 전", "본문", false);
		ok(business(manager, c, PUBLISH, input, r));
		sql("update private.admin_memberships set permissions='{notice_read}' where account_id=?", manager.accountId());
		denied(business(manager, c, PUBLISH, input, r));
		denied(x8(manager.token(), PUBLISH, r, c, input));
		ok(adminNotices(manager, c));
		revokeAdmin(c, reader.adminId());
		assertThat(adminNotices(reader, c).status()).isBetween(401, 403);
		removeAppAdmin();
		assertThat(adminNotices(app, c).status()).isBetween(401, 403);
		assertThat(publish(app, c, "회수 뒤", "본문", false).status()).isBetween(401, 403);
	}

	// ---------------------------------------------------------------- 재전송·실패

	@Test
	void theSameKeyKeepsOneResultAndDifferentContentConflicts() throws Exception {
		Gym gym = newGym("공지 재전송");
		UUID c = gym.center();
		Member m = registered(gym);
		for (Admin actor : List.of(gym.admin(), app)) {
			UUID r = UUID.randomUUID();
			Map<String, Object> input = notice("제목", "본문", false);
			assertThat(data(x8(actor.token(), PUBLISH, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			JsonNode made = data(business(actor, c, PUBLISH, input, r));
			String before = everything();
			assertThat(data(business(actor, c, PUBLISH, input, r))).isEqualTo(made);
			JsonNode known = data(x8(actor.token(), PUBLISH, r, c, input));
			assertThat(known.path("state").asString()).isEqualTo("DONE");
			assertThat(known.path("result")).isEqualTo(made);
			for (Map<String, Object> different : List.of(notice("제목 ", "본문", false), notice("제목", "본문.", false), notice("제목", "본문", true))) {
				assertFailure(business(actor, c, PUBLISH, different, r), 409, "REQUEST_CONFLICT");
				assertFailure(x8(actor.token(), PUBLISH, r, c, different), 409, "REQUEST_CONFLICT");
			}
			denied(x8(m.token(), PUBLISH, r, c, input));
			invalid(x8(actor.token(), PUBLISH, r, null, input));
			assertThat(everything()).isEqualTo(before);
		}
		assertThat(count("select count(*) from app.notifications where member_id=? and kind='announcement'", idOf(m))).isEqualTo(2);
	}

	/** 마지막 회원의 알림에서 실패하면 공지·앞선 알림·이력·결과가 모두 없다. 서버 기록에 P0001이 남는 것이 정상이다. */
	@Test
	void aFailureInTheMiddleLeavesNothing() throws Exception {
		Gym gym = newGym("공지 롤백");
		UUID c = gym.center();
		registered(gym);
		registered(gym);
		UUID last = idOf(registered(gym));
		UUID r = UUID.randomUUID();
		String before = everything();
		sql("create function public.notice_fail() returns trigger language plpgsql as $$ begin raise exception '시험용 공지 알림 실패'; end $$");
		try {
			sql("create trigger notice_fail before insert on app.notifications for each row when (new.member_id='" + last
					+ "') execute function public.notice_fail()");
			for (Admin actor : List.of(gym.admin(), app)) {
				assertFailure(business(actor, c, PUBLISH, notice("실패", "본문", true), r), 500, "INTERNAL_ERROR");
				assertThat(data(x8(actor.token(), PUBLISH, r, c, notice("실패", "본문", true))).path("state").asString()).isEqualTo("UNKNOWN");
			}
		}
		finally {
			sql("drop function public.notice_fail() cascade");
		}
		assertThat(everything()).isEqualTo(before);
		ok(business(gym.admin(), c, PUBLISH, notice("실패", "본문", true), r));
		assertThat(notifications(c, "announcement")).isEqualTo(3);
	}

	// ---------------------------------------------------------------- 활동 이력(Y9)

	@Test
	void historyShowsTheTitleOnlyToThoseWhoCanReadNotices() throws Exception {
		Gym gym = newGym("공지 이력");
		UUID c = gym.center();
		UUID g = publishOk(app, c, "이력 공지", false);
		String path = adminBase(c) + "/activities?operation=publish_announcement&fromDate=" + today() + "&untilDate=" + today().plusDays(1);
		Map<Admin, Boolean> viewers = new LinkedHashMap<>();
		viewers.put(app, true);
		viewers.put(gym.admin(), true);
		viewers.put(coach(c, "history_read", "member_read", "pass_read", "notice_read"), true);
		viewers.put(coach(c, "history_read", "member_read", "pass_read"), false);
		for (var v : viewers.entrySet()) {
			JsonNode rows = data(call("GET", path, v.getKey().token(), null));
			assertThat(rows.size()).isOne();
			JsonNode row = rows.get(0);
			assertThat(data(call("GET", adminBase(c) + "/activities/" + row.path("eventId").asString(), v.getKey().token(), null))).isEqualTo(row);
			assertThat(row.path("targetType").asString()).isEqualTo("announcement");
			assertThat(row.path("actorRole").asString()).isEqualTo("app_admin");
			assertThat(row.has("actorLoginId") || row.has("reason") || row.has("memberName")).isFalse();
			assertThat(row.has("targetId") && row.has("targetLabel")).isEqualTo(v.getValue());
			assertThat(row.has("targetId") || row.has("targetLabel")).isEqualTo(v.getValue());
			if (v.getValue()) {
				assertThat(row.path("targetId").asString()).isEqualTo(g.toString());
				assertThat(row.path("targetLabel").asString()).isEqualTo("이력 공지");
			}
		}
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void databaseRolesAndPoliciesAreNarrow() throws Exception {
		assertThat(count("""
				select count(*) from pg_roles where rolname in ('gym_notice_read','gym_inbox_write')
				 and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb)
				 and not has_schema_privilege(rolname,'private','CREATE') and not has_schema_privilege(rolname,'app','CREATE')""")).isEqualTo(2);
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.proname in ('publish_announcement','notify_announcement','list_center_announcements',
				  'get_center_announcement','list_announcements','get_announcement','mark_read','mark_all_read','mark_notifications','read_input')"""))
			.isEqualTo("get_announcement:gym_booking_read:true:true:true:false get_center_announcement:gym_notice_read:true:true:true:false "
					+ "list_announcements:gym_booking_read:true:true:true:false list_center_announcements:gym_notice_read:true:true:true:false "
					+ "mark_all_read:gym_inbox_write:true:true:true:false mark_notifications:gym_inbox_write:false:true:false:false "
					+ "mark_read:gym_inbox_write:true:true:true:false notify_announcement:gym_notify:true:true:false:false "
					+ "publish_announcement:gym_command_exec:false:true:false:false read_input:gym_deploy:false:true:false:false");
		assertThat(text("""
				select coalesce(string_agg(p.proname,','),'') from pg_proc p
				where p.pronamespace in ('core'::regnamespace,'private'::regnamespace) and has_function_privilege('public',p.oid,'EXECUTE')""")).isEmpty();
		assertThat(count("""
				select count(*) from pg_class t where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and t.relname<>'shedlock' and (has_any_column_privilege('gym_app',t.oid,'SELECT,INSERT,UPDATE') or has_table_privilege('gym_app',t.oid,'DELETE,TRUNCATE'))"""))
			.isZero();
		assertThat(count("select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.announcements'::regclass,"
				+ "'app.notifications'::regclass,'app.command_results'::regclass)")).isEqualTo(3);
		// 본문은 두 조회 소유자만 읽고, 처리자는 아무도 읽지 못한다. 고치는 역할은 업무 실행 하나이고(V38) 행을 지울 수 있는 역할은 없다.
		assertThat(text("""
				select string_agg(r.rolname||'='||a.attname,',' order by r.rolname,a.attname) from pg_roles r, pg_attribute a
				where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy' and a.attrelid='app.announcements'::regclass and a.attnum>0
				  and a.attname in ('body','admin_id','app_action_id') and has_column_privilege(r.oid,a.attrelid,a.attnum,'SELECT')"""))
			.isEqualTo("gym_booking_read=body,gym_notice_read=body");
		assertThat(count("""
				select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and has_table_privilege(r.oid,'app.announcements','DELETE,TRUNCATE')""")).isZero();
		assertThat(text("""
				select string_agg(r.rolname||'='||a.attname,',' order by r.rolname,a.attname) from pg_roles r, pg_attribute a
				where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy' and a.attrelid='app.announcements'::regclass and a.attnum>0
				  and has_column_privilege(r.oid,a.attrelid,a.attnum,'UPDATE')"""))
			.isEqualTo("gym_command_exec=body,gym_command_exec=deleted_at,gym_command_exec=is_pinned,gym_command_exec=title");
		assertThat(text("""
				select string_agg(a.attname,',' order by a.attname) from pg_attribute a where a.attrelid='app.notifications'::regclass and a.attnum>0
				  and not a.attisdropped and has_column_privilege('gym_inbox_write',a.attrelid,a.attnum,'UPDATE')""")).isEqualTo("read_at");
	}

	/** 함수를 거치지 않고 역할로 직접 읽어도 자기 범위의 행만 보인다. */
	@Test
	void rowPoliciesLimitEachOwnerToItsScope() throws Exception {
		Gym gym = newGym("공지 정책");
		Gym far = newGym("공지 정책 밖");
		Member m = registered(gym);
		UUID g = publishOk(gym.admin(), gym.center(), "안", false);
		publishOk(far.admin(), far.center(), "밖", false);
		String rows = "select coalesce(string_agg(id::text,','),'') from app.announcements";
		assertThat(rowsAs(gym.admin(), "gym_notice_read", null, rows)).isEqualTo(g.toString());
		assertThat(rowsAs(coach(gym.center(), "notice_read"), "gym_notice_read", far.center(), rows)).isEqualTo(g.toString());
		assertThat(rowsAs(coach(gym.center(), "schedule_read"), "gym_notice_read", null, rows)).isEmpty();
		assertThat(rowsAs(app, "gym_notice_read", gym.center(), rows)).isEqualTo(g.toString());
		assertThat(rowsAs(app, "gym_notice_read", null, rows)).isEmpty();
		Admin member = sessionOf(m);
		assertThat(rowsAs(member, "gym_booking_read", null, rows)).isEqualTo(g.toString());
		String unread = "select coalesce(string_agg(distinct member_id::text,','),'') from app.notifications";
		assertThat(rowsAs(member, "gym_inbox_write", null, unread)).isEqualTo(idOf(m).toString());
		ok(suspend(gym.center(), 1));
		assertThat(rowsAs(member, "gym_booking_read", null, rows)).isEmpty();
		assertThat(rowsAs(gym.admin(), "gym_notice_read", null, rows)).isEqualTo(g.toString());
	}

	private static Admin sessionOf(Member m) throws Exception {
		UUID account = UUID.fromString(text("select auth_user_id::text from app.members where id=?", idOf(m)));
		return new Admin(account, UUID.fromString(text("select id::text from private.auth_sessions where account_id=? limit 1", account)), null, null);
	}

	private static String rowsAs(Admin who, String role, UUID chosen, String query) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			CenterBasicReadsIntegrationTest.as(db, who, role, chosen);
			String out = CenterBasicReadsIntegrationTest.read(db, query);
			db.rollback();
			return out;
		}
	}

}
