package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** V33 알림 읽음(29 한 건, 30 모두). 28의 readAt과 09의 두 미읽음 표시를 함께 본다. */
class NotificationReadIntegrationTest extends NoticeSupport {

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	/** 두 센터에 등록한 회원. 센터마다 일반 알림과 등록 결과가 있다. */
	private record Two(Gym a, Gym b, Member m, UUID id, UUID first, UUID second) {
	}

	private Two two() throws Exception {
		Gym a = newGym("읽음 가");
		Gym b = newGym("읽음 나");
		Member m = registered(a);
		registered(b, m.token());
		UUID n = idOf(m);
		return new Two(a, b, m, n, noticeOf(publishOk(a.admin(), a.center(), "가 공지", false), n),
				noticeOf(publishOk(b.admin(), b.center(), "나 공지", false), n));
	}

	private static String unread(UUID member) throws Exception {
		return text("select coalesce(string_agg(kind||':'||center_id,',' order by kind,center_id),'') from app.notifications "
				+ "where member_id=? and read_at is null", member);
	}

	private UUID insert(UUID member, UUID center, String kind, Duration age) throws Exception {
		UUID f = UUID.randomUUID();
		sql("insert into app.notifications(id,member_id,center_id,kind,event_key,title,body,registration_result,announcement_id,created_at) "
				+ "values (?,?,?,?,?,'제목','내용',case when ?='registration' then 'rejected' end,case when ?='announcement' then "
				+ "(select id from app.announcements where center_id=? limit 1) end,?)", f, member, center, kind, f.toString(), kind, kind, center,
				odt(clock.base().minus(age)));
		return f;
	}

	@Test
	void readingOneChangesOnlyThatNoticeAndKeepsTheFirstTime() throws Exception {
		Two v = two();
		String token = v.m().token();
		UUID a = v.a().center();
		UUID other = noticeOf(publishOk(v.a().admin(), a, "가 공지 둘", false), v.id());
		Member neighbour = registered(v.a());
		String before = unread(idOf(neighbour));
		UUID r = UUID.randomUUID();
		JsonNode done = data(read(token, a, v.first(), r));
		assertThat(done.propertyNames()).containsExactly("notificationId");
		assertThat(done.path("notificationId").asString()).isEqualTo(v.first().toString());
		String first = readAt(v.first());
		assertThat(find(inbox(token, a), "notificationId", v.first()).path("readAt").asString()).startsWith(clock.base().toString().substring(0, 19));
		assertThat(readAt(other)).isEqualTo("-");
		assertThat(readAt(v.second())).isEqualTo("-");
		assertBadgesMatchInbox(token);
		JsonNode mine = data(myCenters(token)).path("active");
		assertThat(find(mine, "centerId", a).path("hasUnread").asBoolean()).isTrue();

		clock.advance(Duration.ofSeconds(2));
		assertThat(data(read(token, a, v.first(), r))).isEqualTo(done);
		assertThat(data(read(token, a, v.first(), UUID.randomUUID()))).isEqualTo(done);
		assertThat(readAt(v.first())).isEqualTo(first);
		ok(read(token, a, other, UUID.randomUUID()));
		mine = data(myCenters(token)).path("active");
		assertThat(find(mine, "centerId", a).path("hasUnread").asBoolean()).isFalse();
		assertThat(find(mine, "centerId", v.b().center()).path("hasUnread").asBoolean()).isTrue();
		assertThat(data(myCenters(token)).path("globalUnread").asBoolean()).isTrue();
		assertBadgesMatchInbox(token);
		assertThat(unread(idOf(neighbour))).isEqualTo(before);
	}

	@Test
	void theScopeIsTheSameAsTheInbox() throws Exception {
		Two v = two();
		String token = v.m().token();
		UUID a = v.a().center();
		UUID result = UUID.fromString(text("select id::text from app.notifications where member_id=? and kind='registration' and center_id=?",
				v.id(), v.b().center()));
		Member neighbour = registered(v.a());
		UUID theirs = noticeOf(publishOk(v.a().admin(), a, "함께 받은 공지", false), idOf(neighbour));
		UUID stale = insert(v.id(), a, "announcement", Duration.ofDays(30));
		UUID edge = insert(v.id(), a, "announcement", Duration.ofDays(30).minusSeconds(60));
		String before = everything();
		String refused = read(token, a, UUID.randomUUID(), UUID.randomUUID()).raw().body();
		// 남의 알림, 다른 센터의 일반 알림, 30일이 지난 알림은 없는 알림과 똑같이 답한다.
		for (UUID f : List.of(theirs, v.second(), stale)) {
			Reply reply = read(token, a, f, UUID.randomUUID());
			denied(reply);
			assertThat(reply.raw().body()).isEqualTo(refused);
		}
		for (UUID f : List.of(v.first(), v.second(), theirs, UUID.randomUUID())) {
			assertThat(read(token, null, f, UUID.randomUUID()).raw().body()).isEqualTo(refused);
		}
		for (UUID c : List.of(newGym("읽음 밖").center(), UUID.randomUUID())) {
			denied(read(token, c, result, UUID.randomUUID()));
			denied(readAll(token, c, UUID.randomUUID()));
		}
		assertThat(count("select count(*) from app.notifications where read_at is not null and member_id in (?,?)", v.id(), idOf(neighbour)))
			.isZero();
		assertThat(count("select count(*) from app.command_results where operation in ('mark_read','mark_all_read') and actor_id=?", v.id())).isZero();
		assertThat(before).isNotEqualTo("");
		// 등록 결과는 어느 센터를 골랐든, 고르지 않았든 읽을 수 있다.
		ok(read(token, null, result, UUID.randomUUID()));
		ok(read(token, a, result, UUID.randomUUID()));
		ok(read(token, a, edge, UUID.randomUUID()));
		assertThat(readAt(stale)).isEqualTo("-");
	}

	@Test
	void readingAllCoversTheChosenCenterAndEveryRegistrationResult() throws Exception {
		Two v = two();
		String token = v.m().token();
		UUID a = v.a().center();
		UUID b = v.b().center();
		insert(v.id(), b, "disconnected", Duration.ofDays(1));
		UUID stale = insert(v.id(), a, "announcement", Duration.ofDays(31));
		Member neighbour = registered(v.a());
		publishOk(v.a().admin(), a, "이웃과 함께", false);
		String others = unread(idOf(neighbour));
		ok(read(token, a, v.first(), UUID.randomUUID()));
		String first = readAt(v.first());
		clock.advance(Duration.ofSeconds(2));

		// 센터를 고르지 않으면 등록 결과만 바뀐다.
		assertThat(data(readAll(token, null, UUID.randomUUID())).size()).isZero();
		assertThat(unread(v.id())).doesNotContain("registration", "disconnected").contains("announcement:" + a, "announcement:" + b);
		JsonNode mine = data(myCenters(token));
		assertThat(mine.path("globalUnread").asBoolean()).isFalse();
		assertThat(ids(mine.path("active"), "hasUnread")).containsOnly("true");
		assertBadgesMatchInbox(token);

		insert(v.id(), b, "registration", Duration.ofHours(1));
		ok(readAll(token, a, UUID.randomUUID()));
		mine = data(myCenters(token));
		assertThat(mine.path("globalUnread").asBoolean()).isFalse();
		assertThat(find(mine.path("active"), "centerId", a).path("hasUnread").asBoolean()).isFalse();
		assertThat(find(mine.path("active"), "centerId", b).path("hasUnread").asBoolean()).isTrue();
		assertThat(readAt(v.first())).isEqualTo(first);
		assertThat(readAt(v.second())).isEqualTo("-");
		assertThat(readAt(stale)).isEqualTo("-");
		assertBadgesMatchInbox(token);
		assertThat(unread(idOf(neighbour))).isEqualTo(others);
		// 읽을 것이 없어도 성공한다.
		ok(readAll(token, a, UUID.randomUUID()));
		ok(readAll(newMemberToken(), null, UUID.randomUUID()));
	}

	/** 응답을 잃은 30을 나중에 다시 보내도 그 사이의 새 알림은 읽음이 되지 않는다. */
	@Test
	void resendingKeepsTheResultAndLeavesLaterNoticesUnread() throws Exception {
		Two v = two();
		String token = v.m().token();
		UUID a = v.a().center();
		UUID all = UUID.randomUUID();
		UUID one = UUID.randomUUID();
		assertThat(data(x8(token, "mark_all_read", all, a, map())).path("state").asString()).isEqualTo("UNKNOWN");
		ok(readAll(token, a, all));
		UUID later = noticeOf(publishOk(app, a, "나중 공지", false), v.id());
		ok(readAll(token, a, all));
		assertThat(readAt(later)).isEqualTo("-");
		assertBadgesMatchInbox(token);
		JsonNode known = data(x8(token, "mark_all_read", all, a, map()));
		assertThat(known.path("state").asString()).isEqualTo("DONE");
		assertThat(known.path("result").size()).isZero();
		assertFailure(readAll(token, null, all), 409, "REQUEST_CONFLICT");
		assertFailure(readAll(token, v.b().center(), all), 409, "REQUEST_CONFLICT");
		assertFailure(x8(token, "mark_all_read", all, null, map()), 409, "REQUEST_CONFLICT");

		JsonNode done = data(read(token, a, later, one));
		assertThat(data(x8(token, "mark_read", one, a, map("notificationId", later))).path("result")).isEqualTo(done);
		assertFailure(read(token, a, v.first(), one), 409, "REQUEST_CONFLICT");
		assertFailure(x8(token, "mark_read", one, a, map("notificationId", v.first())), 409, "REQUEST_CONFLICT");
		assertFailure(read(token, v.b().center(), later, one), 409, "REQUEST_CONFLICT");
		assertThat(data(x8(registered(v.a()).token(), "mark_read", one, a, map("notificationId", later))).path("state").asString()).isEqualTo("UNKNOWN");
		denied(x8(v.a().admin().token(), "mark_read", one, a, map("notificationId", later)));
		denied(x8(token, "mark_read", one, UUID.randomUUID(), map("notificationId", later)));
		for (Map<String, Object> bad : List.of(map(), map("notificationId", null), map("notificationId", 1), map("notificationId", "x"),
				map("notificationId", later, "centerId", a))) {
			invalid(x8(token, "mark_read", one, a, bad));
		}
		invalid(x8(token, "mark_all_read", all, a, map("notificationId", later)));
		// 연결을 끊으면 그 센터를 고른 재전송과 확인은 28처럼 닫힌다.
		ok(leave(token, a, UUID.randomUUID()));
		denied(readAll(token, a, all));
		denied(x8(token, "mark_all_read", all, a, map()));
		ok(readAll(token, null, UUID.randomUUID()));
	}

	@Test
	void theyWorkWhileTheCenterIsSuspendedAndRejectBadInput() throws Exception {
		Two v = two();
		String token = v.m().token();
		UUID a = v.a().center();
		String incomplete = otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString();
		assertFailure(read(null, a, v.first(), UUID.randomUUID()), 401, "SESSION_INVALID");
		assertFailure(readAll(incomplete, null, UUID.randomUUID()), 403, "SIGNUP_INCOMPLETE");
		denied(read(v.a().admin().token(), a, v.first(), UUID.randomUUID()));
		denied(readAll(app.token(), a, UUID.randomUUID()));
		List<Map<String, Object>> bad = new ArrayList<>(List.of(map(), map("centerId", a), map("centerId", "", "requestId", UUID.randomUUID()),
				map("centerId", "1-1-1-1-1", "requestId", UUID.randomUUID()), map("centerId", 1, "requestId", UUID.randomUUID()),
				map("requestId", "x"), map("requestId", UUID.randomUUID(), "memberId", v.id())));
		for (Map<String, Object> body : bad) {
			invalid(post(INBOX + "/" + v.first() + "/read", token, body));
			invalid(post(INBOX + "/read-all", token, body));
		}
		invalid(post(INBOX + "/x/read", token, map("requestId", UUID.randomUUID())));
		assertThat(readAt(v.first())).isEqualTo("-");
		ok(suspend(a, 1));
		ok(read(token, a, v.first(), UUID.randomUUID()));
		ok(readAll(token, a, UUID.randomUUID()));
		assertBadgesMatchInbox(token);
		// centerId를 생략한 것과 null은 같은 요청이다.
		UUID r = UUID.randomUUID();
		ok(post(INBOX + "/read-all", token, map("requestId", r)));
		ok(readAll(token, null, r));
	}

	/** 정기 작업과 탈퇴가 읽은 알림·공지 알림·읽음 결과를 그대로 치운다. */
	@Test
	void cleanupAndWithdrawalStillWork() throws Exception {
		Two v = two();
		UUID a = v.a().center();
		ok(readAll(v.m().token(), a, UUID.randomUUID()));
		// 정리는 DB의 실제 시각도 확인하므로 앞서 갈 수 있는 시험 시계가 아니라 실제 시각에서 40일 전으로 넣는다.
		UUID old = insert(v.id(), a, "announcement", Duration.between(java.time.Instant.now(), clock.base()).plusDays(40));
		UUID r = UUID.randomUUID();
		// 결과의 시각은 고칠 수 없으므로 30일이 지난 행을 새로 넣는다.
		for (String op : List.of("mark_read", "mark_all_read")) {
			sql("insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref,created_at) "
					+ "values ('member',?,?,?,sha256('x'::bytea),'OK',case when ?='mark_read' then ?::uuid end,now()-interval '31 days')", v.id(), op, r,
					op, v.first());
		}
		ok(read(v.m().token(), a, v.first(), UUID.randomUUID()));
		sql("update app.notifications set read_at=created_at where id=?", old);
		try (var db = appConnection(); var s = db.createStatement()) {
			s.execute("select private.prune_notifications(now())");
			s.execute("select private.prune_command_results(now())");
		}
		assertThat(count("select count(*) from app.notifications where id=?", old)).isZero();
		assertThat(count("select count(*) from app.notifications where id=?", v.first())).isOne();
		assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();
		assertThat(count("select count(*) from app.announcements where center_id=?", a)).isOne();
		ok(withdrawNow(v.m().token()));
		assertThat(count("select count(*) from app.notifications where member_id=?", v.id())).isZero();
		assertThat(count("select count(*) from app.command_results where actor_id=?", v.id())).isZero();
	}

}
