package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V8 센터 연결 끊기(02 4.9·4.10, 04 08·09·21 "연결 해제와 탈퇴", 05 4장 preview_disconnect·5장 해제와 탈퇴, 07 4장 11·12,
 * 7장 38). 모두 HTTP 경로로 부른다(V6 때 공용 정리를 DB 직접 호출로만 본 것을 이번에 API 로 확인한다).
 * 미리보기의 나눔, 12·38 의 정리·승격·사본·요약 알림, 거절(권한·다른 센터·상태)과 같은 R 재전송, 재연결 뒤 미부활,
 * 해제와 예약·취소·해제끼리의 실제 스레드 경합을 본다. 반복 횟수는 -PconcurrencyRounds 로 바꾼다.
 */
class DisconnectIntegrationTest extends BookingIntegrationTestSupport {

	/** 번호를 아는 회원(시계를 크게 옮긴 뒤 다시 로그인하거나 탈퇴할 때 쓴다). */
	record Person(String phone, String token) {
	}

	Person person() throws Exception {
		String phone = newPhone();
		return new Person(phone, registerMember(phone, PASSWORD).path("accessToken").asString());
	}

	String relogin(Person p) throws Exception {
		Reply r = login(p.phone(), PASSWORD);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return r.data().path("accessToken").asString();
	}

	/** 접근 토큰(15분)이 지난 관리자에게 같은 세션의 새 토큰을 준다(세션은 30일). */
	Admin refreshed(Admin a) {
		return new Admin(a.accountId(), a.sessionId(), a.adminId(),
				this.tokens.issueAccessToken(a.accountId(), a.sessionId(), TokenService.AUDIENCE_ADMIN).value());
	}

	Reply preview(String token, UUID center) throws Exception {
		return call("GET", "/api/v1/centers/" + center + "/disconnect-preview", token, null);
	}

	Reply disconnect(String token, UUID center, UUID requestId) throws Exception {
		return post("/api/v1/centers/" + center + "/disconnect", token, Map.of("requestId", requestId.toString()));
	}

	Reply adminDisconnect(Admin admin, UUID center, UUID centerMember, UUID requestId) throws Exception {
		return post("/api/v1/admin/centers/" + center + "/members/" + centerMember + "/disconnect", admin.token(),
				Map.of("requestId", requestId.toString()));
	}

	static String closeOf(UUID bookingId) throws Exception {
		return WithdrawalBookingIntegrationTest.closeOf(bookingId);
	}

	static String memberOf(UUID centerMember) throws Exception {
		return text("select member_id::text from app.center_members where id = ?", centerMember);
	}

	static long notificationsOf(String member) throws Exception {
		return count("select count(*) from app.notifications where member_id = ?::uuid", member);
	}

	static long snapshots(UUID centerMember) throws Exception {
		return count("select count(*) from app.member_snapshots where center_member_id = ? and reason = 'disconnect'",
				centerMember);
	}

	static List<String> ids(JsonNode slots) {
		return slots.valueStream().map(s -> s.path("bookingId").asString()).toList();
	}

	/** 수업 제목(시험 도우미의 "수업 {시작 시각}")과 같은 제목을 쓰는 회차. */
	static String title(UUID classId) throws Exception {
		return text("select title from app.classes where id = ?", classId);
	}

	/**
	 * 한 회원(N)의 예약 묶음. 시작 기준 T0 에서 만들고 160분 뒤로 옮겨 판정한다.
	 * past(T0+2h 시작): 이미 시작한 확정 → 어느 쪽에도 없음. keep(T0+3h): 마감 뒤 시작 전 확정 → 유지.
	 * lateWait(T0+3h50m, 정원 1 만석): 마감 지난 대기 → deadline. full(T0+1d, 정원 1): 확정 → 취소·복구, W 가 대기 1번.
	 * waitOn(T0+1d+1h, 정원 1, Y 확정): N 대기 → 종료. unl(T0+1d+3h): 기간권 확정 → 취소, 복구 횟수 없음.
	 */
	record Scenario(Gym gym, Person person, Member n, Member w, Member x, Member y, UUID passN, UUID passUnl,
			UUID passW, UUID past, UUID keep, UUID lateWait, UUID full, UUID waitOn, UUID unl, UUID bPast, UUID bKeep,
			UUID bLateWait, UUID bFull, UUID bWaitOn, UUID bUnl, UUID wFull, UUID xLate, UUID yWaitOn) {
	}

	Scenario scenario(String name) throws Exception {
		Gym gym = newGym(name);
		Person p = person();
		Member n = registered(gym, p.token());
		Member w = registered(gym);
		Member x = registered(gym);
		Member y = registered(gym);
		UUID passN = newPass(gym, n, 6, 0);
		Reply unlimited = issuePass(gym.admin(), gym.center(), passBody(n.centerMemberId(), "unlimited", null, null,
				today(), today().plusDays(60), List.of(gym.classType())));
		assertThat(unlimited.status()).as(unlimited.body().toString()).isEqualTo(200);
		UUID passUnl = UUID.fromString(unlimited.data().path("passId").asString());
		UUID passW = newPass(gym, w, 3, null);
		UUID passX = newPass(gym, x, 3, null);
		UUID passY = newPass(gym, y, 3, null);
		Instant t0 = this.clock.base();
		UUID past = newClassAt(gym, t0.plus(Duration.ofMinutes(120)), t0.plus(Duration.ofMinutes(170)), 5, null, true);
		UUID keep = newClassAt(gym, t0.plus(Duration.ofHours(3)), t0.plus(Duration.ofMinutes(230)), 5, null, true);
		UUID lateWait = newClassAt(gym, t0.plus(Duration.ofMinutes(230)), t0.plus(Duration.ofMinutes(280)), 1, null,
				true);
		UUID full = newClassAt(gym, t0.plus(Duration.ofDays(1)), t0.plus(Duration.ofDays(1)).plus(Duration.ofMinutes(50)),
				1, null, true);
		UUID waitOn = newClassAt(gym, t0.plus(Duration.ofDays(1)).plus(Duration.ofHours(1)),
				t0.plus(Duration.ofDays(1)).plus(Duration.ofMinutes(110)), 1, null, true);
		UUID unl = newClassAt(gym, t0.plus(Duration.ofDays(1)).plus(Duration.ofHours(3)),
				t0.plus(Duration.ofDays(1)).plus(Duration.ofMinutes(230)), 5, null, true);
		UUID bPast = bookOk(n, past, passN);
		UUID bKeep = bookOk(n, keep, passN);
		UUID xLate = bookOk(x, lateWait, passX);
		UUID bLateWait = waitOk(n, lateWait, passN);
		UUID bFull = bookOk(n, full, passN);
		UUID wFull = waitOk(w, full, passW);
		UUID yWaitOn = bookOk(y, waitOn, passY);
		UUID bWaitOn = waitOk(n, waitOn, passN);
		UUID bUnl = bookOk(n, unl, passUnl);
		assertThat(remaining(passN)).isEqualTo(3);
		this.clock.advance(Duration.ofMinutes(160));
		return new Scenario(gym, p, new Member(relogin(p), n.centerMemberId()), w, x, y, passN, passUnl, passW, past,
				keep, lateWait, full, waitOn, unl, bPast, bKeep, bLateWait, bFull, bWaitOn, bUnl, wFull, xLate, yWaitOn);
	}

	/** 해제 뒤 공통 결과: 정리·복구·승격, 남는 것, 다른 회원 불변. */
	void assertCleaned(Scenario s) throws Exception {
		assertThat(closeOf(s.bFull())).isEqualTo("cancelled:disconnect");
		assertThat(text("select concat_ws(',', actor_kind, reason_code, uses_delta, cancels_delta) from app.pass_ledger "
				+ "where booking_id = ? and kind = 'refund'", s.bFull())).isEqualTo("system,disconnect,1,0");
		assertThat(remaining(s.passN())).isEqualTo(4);
		assertThat(WithdrawalBookingIntegrationTest.cancelsLeft(s.passN())).isZero();
		assertThat(closeOf(s.bUnl())).isEqualTo("cancelled:disconnect");
		assertThat(ledger(s.bUnl(), "refund")).isZero();
		assertThat(closeOf(s.bWaitOn())).isEqualTo("expired:disconnect");
		assertThat(closeOf(s.bLateWait())).isEqualTo("expired:deadline");
		assertThat(closeOf(s.bKeep())).isEqualTo("confirmed:-");
		assertThat(closeOf(s.bPast())).isEqualTo("confirmed:-");
		// 자리 난 회차는 W 가 승격(차감·promoted), 다른 회원 확정은 그대로
		assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", s.wFull()))
			.isEqualTo("confirmed:automatic");
		assertThat(remaining(s.passW())).isEqualTo(2);
		assertThat(count("select count(*) from app.notifications where kind = 'promoted' and class_id = ?", s.full()))
			.isEqualTo(1);
		assertThat(closeOf(s.xLate())).isEqualTo("confirmed:-");
		assertThat(closeOf(s.yWaitOn())).isEqualTo("confirmed:-");
		// 08·09: disconnected(N 유지·순서 NULL·해제 시각), reason=disconnect 사본 한 건
		assertThat(text("select status || ':' || (member_id is not null) || ':' || coalesce(sort_order::text, '-') || ':' "
				+ "|| (disconnected_at is not null) from app.center_members where id = ?", s.n().centerMemberId()))
			.isEqualTo("disconnected:true:-:true");
		assertThat(text("select concat_ws(',', s.reason, s.snapshot_no, s.name = m.name, s.phone = m.phone, "
				+ "s.captured_at = cm.disconnected_at) from app.member_snapshots s join app.center_members cm "
				+ "on cm.id = s.center_member_id join app.members m on m.id = cm.member_id where s.center_member_id = ?",
				s.n().centerMemberId())).isEqualTo("disconnect,1,t,t,t");
		WithdrawalBookingIntegrationTest.assertLedgerInvariants(s.gym().center());
	}

	// ---------------------------------------------------------------- 11 미리보기와 12 회원 해제

	/**
	 * 11 은 취소 마감 전 확정(cancel)·유효 대기(endWait)·마감 뒤 시작 전 확정(keep)을 시작 순으로 나누고 횟수권 복구 수만 센다
	 * (지난 수업·마감 대기 제외, 기간권은 복구 수에 없음). 아무것도 바꾸지 않는다. 12 는 그대로 정리하고 OK, 회원 본인 알림은
	 * 없다. 그 센터는 목록에서 빠지고 그 센터의 일반 동작·미리보기는 권한 거절이다. 다른 센터 등록·예약은 그대로다.
	 */
	@Test
	void memberPreviewMatchesWhatDisconnectThenDoes() throws Exception {
		Scenario s = scenario("회원해제");
		Gym other = newGym("회원해제2");
		Member elsewhere = registered(other, s.n().token());
		UUID passElse = newPass(other, elsewhere, 2, null);
		UUID elseClass = newClass(other, Duration.ofDays(2), 5, null);
		UUID bElse = bookOk(elsewhere, elseClass, passElse);
		String member = memberOf(s.n().centerMemberId());

		Reply pre = preview(s.n().token(), s.gym().center());
		assertThat(pre.status()).as(pre.body().toString()).isEqualTo(200);
		JsonNode v = pre.data();
		assertThat(ids(v.path("cancel"))).containsExactly(s.bFull().toString(), s.bUnl().toString());
		assertThat(ids(v.path("endWait"))).containsExactly(s.bWaitOn().toString());
		assertThat(ids(v.path("keep"))).containsExactly(s.bKeep().toString());
		assertThat(v.path("cancelCount").asInt()).isEqualTo(2);
		assertThat(v.path("waitCount").asInt()).isEqualTo(1);
		assertThat(v.path("keepCount").asInt()).isEqualTo(1);
		assertThat(v.path("refundUses").asInt()).isEqualTo(1);
		JsonNode slot = v.path("cancel").get(0);
		assertThat(slot.path("classId").asString()).isEqualTo(s.full().toString());
		assertThat(slot.path("title").asString()).isEqualTo(title(s.full()));
		assertThat(slot.path("status").asString()).isEqualTo("confirmed");
		assertThat(slot.path("startsAt").asString()).endsWith("Z");
		assertThat(slot.path("endsAt").asString()).endsWith("Z");
		assertThat(v.path("endWait").get(0).path("status").asString()).isEqualTo("waiting");
		// 미리보기는 효과가 없다(마감 대기도 그대로 waiting)
		assertThat(closeOf(s.bLateWait())).isEqualTo("waiting:-");
		assertThat(closeOf(s.bFull())).isEqualTo("confirmed:-");

		long before = notificationsOf(member);
		UUID r = UUID.randomUUID();
		Reply out = disconnect(s.n().token(), s.gym().center(), r);
		assertThat(out.status()).as(out.body().toString()).isEqualTo(200);
		assertThat(out.data().isEmpty()).isTrue();
		assertCleaned(s);
		// 회원 해제는 요약 알림도, 건별 알림(booking_cancelled·wait_ended, 마감 대기 종료 포함)도 없다
		assertThat(notificationsOf(member)).isEqualTo(before);
		assertThat(notifications(s.gym().center(), "disconnected")).isZero();
		assertThat(count("select count(*) from app.command_results where request_id = ? and operation = 'disconnect_center' "
				+ "and result_code = 'OK' and result_ref is null", r)).isEqualTo(1);
		// 그 센터는 목록에서 빠지고, 미리보기·예약은 권한 거절. 다른 센터는 그대로
		Reply mine = myCenters(s.n().token());
		assertThat(find(mine.data().path("active"), "centerId", s.gym().center())).isNull();
		assertThat(find(mine.data().path("active"), "centerId", other.center())).isNotNull();
		assertFailure(preview(s.n().token(), s.gym().center()), 403, "ACCESS_DENIED");
		assertFailure(book(s.n().token(), s.full(), s.passN(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertThat(closeOf(bElse)).isEqualTo("confirmed:-");
		assertThat(remaining(passElse)).isEqualTo(1);
		// 이미 끊긴 센터의 12(새 R·같은 R 모두)는 등록 접수에서 권한 거절이고 사본은 그대로 한 건
		assertFailure(disconnect(s.n().token(), s.gym().center(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(disconnect(s.n().token(), s.gym().center(), r), 403, "ACCESS_DENIED");
		assertThat(snapshots(s.n().centerMemberId())).isEqualTo(1);
		WithdrawalBookingIntegrationTest.assertLedgerInvariants(other.center());
	}

	/**
	 * 11·12 의 권한과 입력: 등록하지 않은 센터·없는 센터는 ACCESS_DENIED, 관리자 웹 토큰은 회원 경로 거절, 토큰 없음은
	 * SESSION_INVALID, R 없음은 INVALID_INPUT. 같은 R 을 다른 센터의 12 에 다시 쓰면 REQUEST_CONFLICT 이고 그 센터는 그대로다.
	 */
	@Test
	void memberDisconnectRejectsOtherCentersRolesAndReusedRequestKeys() throws Exception {
		Gym gym = newGym("회원거절");
		Gym gym2 = newGym("회원거절2");
		Gym stranger = newGym("회원거절3");
		String token = newMemberToken();
		Member n = registered(gym, token);
		Member n2 = registered(gym2, token);
		String outsider = newMemberToken();

		assertFailure(preview(outsider, gym.center()), 403, "ACCESS_DENIED");
		assertFailure(disconnect(outsider, gym.center(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(preview(token, stranger.center()), 403, "ACCESS_DENIED");
		assertFailure(disconnect(token, stranger.center(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(disconnect(token, UUID.randomUUID(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(preview(gym.admin().token(), gym.center()), 403, "ACCESS_DENIED");
		assertFailure(disconnect(gym.admin().token(), gym.center(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(disconnect(null, gym.center(), UUID.randomUUID()), 401, "SESSION_INVALID");
		assertFailure(post("/api/v1/centers/" + gym.center() + "/disconnect", token, Map.of()), 400, "INVALID_INPUT");

		UUID r = UUID.randomUUID();
		assertThat(disconnect(token, gym.center(), r).status()).isEqualTo(200);
		assertFailure(disconnect(token, gym2.center(), r), 409, "REQUEST_CONFLICT");
		assertThat(text("select status from app.center_members where id = ?", n2.centerMemberId())).isEqualTo("active");
		assertThat(text("select status from app.center_members where id = ?", n.centerMemberId()))
			.isEqualTo("disconnected");
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	// ---------------------------------------------------------------- 38 관리자 해제

	/**
	 * 38 은 12 와 같은 정리를 하고 M 을 돌려주며, 회원에게 "센터 연결 해제" 요약 한 건만 남긴다. 본문은 취소·복구된 일정과
	 * 복구 횟수, 끝난 대기, 마감 뒤 남은 일정과 건수를 나눠 시작 순으로 적는다(07 6장). 같은 R 재전송은 같은 M·효과 추가 0,
	 * 새 R 은 STATE_CHANGED, 같은 R 에 다른 M 은 REQUEST_CONFLICT.
	 */
	@Test
	void adminDisconnectCleansUpAndLeavesOneSummaryNotification() throws Exception {
		Scenario s = scenario("관리자해제");
		Admin admin = refreshed(s.gym().admin());
		String member = memberOf(s.n().centerMemberId());
		long before = notificationsOf(member);
		UUID r = UUID.randomUUID();

		Reply out = adminDisconnect(admin, s.gym().center(), s.n().centerMemberId(), r);
		assertThat(out.status()).as(out.body().toString()).isEqualTo(200);
		assertThat(out.data().path("centerMemberId").asString()).isEqualTo(s.n().centerMemberId().toString());
		assertCleaned(s);
		// 요약 한 건만(건별 알림 없음), 연결 예외 종류라 해제 뒤에도 남는다
		assertThat(notificationsOf(member)).isEqualTo(before + 1);
		JsonNode summary = null;
		String row = text("""
				select json_build_object('kind', n.kind, 'title', n.title, 'body', n.body, 'key', n.event_key,
				         'snapshot', 'disconnected:' || s.id, 'refs', concat_ws(',', n.registration_result, n.class_id,
				         n.class_date, n.pass_id, n.announcement_id, n.push_before))::text
				  from app.notifications n join app.member_snapshots s on s.center_member_id = ?
				 where n.member_id = ?::uuid and n.kind = 'disconnected'""", s.n().centerMemberId(), member);
		summary = this.objectMapper.readTree(row);
		assertThat(summary.path("title").asString()).isEqualTo("센터 연결 해제");
		assertThat(summary.path("key").asString()).isEqualTo(summary.path("snapshot").asString());
		assertThat(summary.path("refs").asString()).isEmpty();
		String body = summary.path("body").asString();
		assertThat(body).startsWith(text("select name from app.centers where id = ?", s.gym().center()) + " 연결이 해제됐어요.");
		assertThat(body).contains("취소된 예약 2건(횟수 1회 복구): ", "끝난 대기 1건: ",
				"취소 마감이 지나 남은 예약 1건: ", "수업에 오지 않으면 결석으로 기록돼요.");
		// 시작 순: 취소(full → unl), 대기(waitOn), 유지(keep). 지난 수업·마감 대기는 없다
		int iFull = body.indexOf(title(s.full()));
		int iUnl = body.indexOf(title(s.unl()));
		int iWait = body.indexOf(title(s.waitOn()));
		int iKeep = body.indexOf(title(s.keep()));
		assertThat(iFull).isPositive().isLessThan(iUnl);
		assertThat(iUnl).isLessThan(iWait);
		assertThat(iWait).isLessThan(iKeep);
		assertThat(body).doesNotContain(title(s.past()), title(s.lateWait()));
		assertThat(count("select count(*) from app.notifications where member_id = ?::uuid and kind in "
				+ "('booking_cancelled', 'wait_ended')", member)).isZero();

		// 같은 R 은 저장된 M, 효과 추가 0
		Reply again = adminDisconnect(admin, s.gym().center(), s.n().centerMemberId(), r);
		assertThat(again.status()).as(again.body().toString()).isEqualTo(200);
		assertThat(again.data().path("centerMemberId").asString()).isEqualTo(s.n().centerMemberId().toString());
		assertThat(snapshots(s.n().centerMemberId())).isEqualTo(1);
		assertThat(notifications(s.gym().center(), "disconnected")).isEqualTo(1);
		assertThat(count("select count(*) from app.command_results where request_id = ?", r)).isEqualTo(1);
		// 새 R 은 상태 변화, 같은 R 에 다른 M 은 키 재사용 오류
		assertFailure(adminDisconnect(admin, s.gym().center(), s.n().centerMemberId(), UUID.randomUUID()), 409,
				"STATE_CHANGED");
		assertFailure(adminDisconnect(admin, s.gym().center(), s.w().centerMemberId(), r), 409, "REQUEST_CONFLICT");
		assertThat(text("select status from app.center_members where id = ?", s.w().centerMemberId())).isEqualTo("active");
		WithdrawalBookingIntegrationTest.assertLedgerInvariants(s.gym().center());
	}

	/**
	 * 38 의 권한(IDOR 포함): 다른 센터의 M 을 내 센터 경로로(존재를 숨겨 ACCESS_DENIED), 권한 없는 센터 경로로(ACCESS_DENIED),
	 * 회원 토큰, 없는 M, 회수된 권한. 탈퇴한 M 은 STATE_CHANGED. 모두 효과 0.
	 */
	@Test
	void adminDisconnectRejectsForeignMembersRolesAndEndedLinks() throws Exception {
		Gym gym = newGym("관리자거절");
		Gym gym2 = newGym("관리자거절2");
		Member mine = registered(gym);
		Member foreign = registered(gym2);
		Person leaver = person();
		Member gone = registered(gym, leaver.token());

		assertFailure(adminDisconnect(gym.admin(), gym.center(), foreign.centerMemberId(), UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(adminDisconnect(gym2.admin(), gym.center(), mine.centerMemberId(), UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(adminDisconnect(gym.admin(), gym.center(), UUID.randomUUID(), UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(post("/api/v1/admin/centers/" + gym.center() + "/members/" + mine.centerMemberId() + "/disconnect",
				mine.token(), Map.of("requestId", UUID.randomUUID().toString())), 403, "ACCESS_DENIED");
		assertFailure(post("/api/v1/admin/centers/" + gym.center() + "/members/not-a-uuid/disconnect", gym.admin().token(),
				Map.of("requestId", UUID.randomUUID().toString())), 400, "INVALID_INPUT");
		assertThat(passwordCheck(leaver.token(), PASSWORD).status()).isEqualTo(200);
		assertThat(withdraw(leaver.token()).status()).isEqualTo(200);
		assertFailure(adminDisconnect(gym.admin(), gym.center(), gone.centerMemberId(), UUID.randomUUID()), 409,
				"STATE_CHANGED");
		Admin revoked = newAdmin(gym.center());
		revokeAdmin(gym.center(), revoked.adminId());
		assertFailure(adminDisconnect(revoked, gym.center(), mine.centerMemberId(), UUID.randomUUID()), 403,
				"ACCESS_DENIED");

		assertThat(text("select status from app.center_members where id = ?", mine.centerMemberId())).isEqualTo("active");
		assertThat(text("select status from app.center_members where id = ?", foreign.centerMemberId()))
			.isEqualTo("active");
		assertThat(count("select count(*) from app.member_snapshots where center_member_id in (?, ?, ?) "
				+ "and reason = 'disconnect'", mine.centerMemberId(), foreign.centerMemberId(), gone.centerMemberId()))
			.isZero();
		assertThat(notifications(gym.center(), "disconnected")).isZero();
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	/**
	 * 해제 → 같은 계정 재신청 → reconnect 승인(같은 M): 정리된 예약·대기는 종료 상태 그대로, 미리보기는 비고, 요약 알림은
	 * 남는다. 다시 해제하면 사본 번호가 2 가 된다(12 로 해제, 요약 없음).
	 */
	@Test
	void reconnectAfterAdminDisconnectDoesNotReviveOldBookings() throws Exception {
		Gym gym = newGym("재연결");
		String token = newMemberToken();
		Member n = registered(gym, token);
		Member w = registered(gym);
		UUID passN = newPass(gym, n, 3, null);
		UUID passW = newPass(gym, w, 3, null);
		UUID full = newClass(gym, Duration.ofDays(1), 1, null);
		UUID other = newClass(gym, Duration.ofDays(1).plusHours(2), 1, null);
		UUID bookedN = bookOk(n, full, passN);
		UUID bookedW = bookOk(w, other, passW);
		UUID waitN = waitOk(n, other, passN);

		assertThat(adminDisconnect(gym.admin(), gym.center(), n.centerMemberId(), UUID.randomUUID()).status())
			.isEqualTo(200);
		assertThat(closeOf(bookedN)).isEqualTo("cancelled:disconnect");
		assertThat(closeOf(waitN)).isEqualTo("expired:disconnect");
		assertThat(remaining(passN)).isEqualTo(3);

		UUID rejoin = join(token, gym.center());
		assertThat(candidates(gym.admin(), gym.center(), rejoin).data().path("mode").asString()).isEqualTo("reconnect");
		approveOk(gym.admin(), gym.center(), rejoin);
		assertThat(text("select status from app.center_members where id = ?", n.centerMemberId())).isEqualTo("active");
		assertThat(closeOf(bookedN)).isEqualTo("cancelled:disconnect");
		assertThat(closeOf(waitN)).isEqualTo("expired:disconnect");
		Reply pre = preview(token, gym.center());
		assertThat(pre.status()).as(pre.body().toString()).isEqualTo(200);
		assertThat(pre.data().path("cancelCount").asInt() + pre.data().path("waitCount").asInt()
				+ pre.data().path("keepCount").asInt()).isZero();
		assertThat(notifications(gym.center(), "disconnected")).isEqualTo(1);
		// 새 예약은 새 B, 차감 1. W 의 확정은 처음부터 그대로
		UUID again = bookOk(n, full, passN);
		assertThat(again).isNotEqualTo(bookedN);
		assertThat(remaining(passN)).isEqualTo(2);
		assertThat(closeOf(bookedW)).isEqualTo("confirmed:-");

		assertThat(disconnect(token, gym.center(), UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(text("select string_agg(snapshot_no::text, ',' order by snapshot_no) from app.member_snapshots "
				+ "where center_member_id = ?", n.centerMemberId())).isEqualTo("1,2");
		assertThat(closeOf(again)).isEqualTo("cancelled:disconnect");
		assertThat(notifications(gym.center(), "disconnected")).isEqualTo(1);
		WithdrawalBookingIntegrationTest.assertLedgerInvariants(gym.center());
	}

	// ---------------------------------------------------------------- 실제 스레드 경합

	/**
	 * N16: 회원 해제(12)와 같은 회원의 예약(22)이 동시에. 예약이 먼저면 해제가 그 예약까지 취소·복구하고, 해제가 먼저면 예약은
	 * 등록 없음(ACCESS_DENIED). 어느 쪽이든 확정 0건·잔여 원래대로·교착(503) 없음.
	 */
	@Test
	void n16MemberDisconnectRacingOwnBooking() throws Exception {
		Gym gym = newGym("N16회원");
		UUID lesson = newClass(gym, Duration.ofDays(1), 50, null);
		for (int round = 0; round < rounds(4); round++) {
			String token = newMemberToken();
			Member n = registered(gym, token);
			UUID pass = newPass(gym, n, 2, null);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? disconnect(token, gym.center(), UUID.randomUUID())
					: book(token, lesson, pass, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.toString()).isEqualTo(200);
			Reply booked = replies.get(1);
			if (booked.status() == 200) {
				UUID b = UUID.fromString(booked.data().path("bookingId").asString());
				assertThat(closeOf(b)).isEqualTo("cancelled:disconnect");
				assertThat(ledger(b, "refund")).isEqualTo(1);
			}
			else {
				assertFailure(booked, 403, "ACCESS_DENIED");
			}
			assertThat(count("select count(*) from app.bookings where center_member_id = ? and status = 'confirmed'",
					n.centerMemberId())).isZero();
			assertThat(remaining(pass)).isEqualTo(2);
			WithdrawalBookingIntegrationTest.assertLedgerInvariants(gym.center());
		}
	}

	/**
	 * N16 의 예약 선착을 결정적으로: 시험 연결이 센터를 붙잡은 동안 예약이 01 을 잡고 센터를 기다리게 한 뒤 12 를 출발시킨다
	 * (12 는 01 에서 예약을 기다린다). 센터를 놓으면 예약이 먼저 확정되고 해제가 그 예약까지 취소·복구한다. 둘 다 성공.
	 */
	@Test
	void n16BookingThatWinsTheLockIsClosedByTheFollowingDisconnect() throws Exception {
		Gym gym = newGym("N16선착");
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		String token = newMemberToken();
		Member n = registered(gym, token);
		UUID pass = newPass(gym, n, 2, null);
		Pending[] later = new Pending[1];
		Reply booked = whileCenterLocked(gym.center(), 500, () -> book(token, lesson, pass, UUID.randomUUID()), () -> {
			later[0] = start(() -> disconnect(token, gym.center(), UUID.randomUUID()));
			try {
				awaitLockWaiters(2);
			}
			catch (Exception e) {
				throw new IllegalStateException(e);
			}
		});
		Reply out = later[0].get();
		assertThat(booked.status()).as(booked.body().toString()).isEqualTo(200);
		assertThat(out.status()).as(out.body().toString()).isEqualTo(200);
		UUID b = UUID.fromString(booked.data().path("bookingId").asString());
		assertThat(closeOf(b)).isEqualTo("cancelled:disconnect");
		assertThat(ledger(b, "debit")).isEqualTo(1);
		assertThat(ledger(b, "refund")).isEqualTo(1);
		assertThat(remaining(pass)).isEqualTo(2);
		WithdrawalBookingIntegrationTest.assertLedgerInvariants(gym.center());
	}

	/**
	 * 관리자 해제(38)와 다른 회원의 취소(23)가 동시에. 해제 대상 N 이 1순위 대기다. 취소가 먼저면 N 이 잠깐 승격됐다가 해제가
	 * 취소·복구하고 W 를 승격하며, 해제가 먼저면 N 의 대기가 끝나고 취소가 W 를 승격한다. 어느 쪽이든 W 확정·N 잔여 원래대로·
	 * 요약 한 건.
	 */
	@Test
	void adminDisconnectRacingAnotherCancelPromotesOnlyTheRemainingWaiter() throws Exception {
		Gym gym = newGym("해제경합");
		for (int round = 0; round < rounds(4); round++) {
			Member n = registered(gym);
			Member y = registered(gym);
			Member w = registered(gym);
			UUID passN = newPass(gym, n, 2, null);
			UUID passY = newPass(gym, y, 2, null);
			UUID passW = newPass(gym, w, 2, null);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusMinutes(round), 1, null);
			UUID yBooking = bookOk(y, lesson, passY);
			UUID waitN = waitOk(n, lesson, passN);
			UUID waitW = waitOk(w, lesson, passW);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? adminDisconnect(gym.admin(), gym.center(), n.centerMemberId(), UUID.randomUUID())
					: cancelBooking(y.token(), yBooking, UUID.randomUUID()));
			assertThat(replies).as(replies.toString()).allSatisfy(r -> assertThat(r.status()).isEqualTo(200));
			assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", waitW))
				.isEqualTo("confirmed:automatic");
			assertThat(text("select status from app.bookings where id = ?", waitN)).isIn("expired", "cancelled");
			assertThat(text("select close_reason from app.bookings where id = ?", waitN)).isEqualTo("disconnect");
			assertThat(remaining(passN)).isEqualTo(2);
			assertThat(remaining(passW)).isEqualTo(1);
			assertThat(count("select count(*) from app.notifications where member_id = ?::uuid and kind = 'disconnected'",
					memberOf(n.centerMemberId()))).isEqualTo(1);
			WithdrawalBookingIntegrationTest.assertLedgerInvariants(gym.center());
		}
	}

	/**
	 * 같은 M 에 회원 해제(12)와 관리자 해제(38)가 동시에. 하나만 성공한다: 12 가 먼저면 38 은 STATE_CHANGED, 38 이 먼저면 12 는
	 * 등록 없음(ACCESS_DENIED). 사본 한 건, 요약은 38 이 이긴 경우에만 한 건.
	 */
	@Test
	void memberAndAdminDisconnectRaceOnTheSameLink() throws Exception {
		Gym gym = newGym("해제끼리");
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		for (int round = 0; round < rounds(4); round++) {
			String token = newMemberToken();
			Member n = registered(gym, token);
			UUID pass = newPass(gym, n, 2, null);
			UUID b = bookOk(n, lesson, pass);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? disconnect(token, gym.center(), UUID.randomUUID())
					: adminDisconnect(gym.admin(), gym.center(), n.centerMemberId(), UUID.randomUUID()));
			Reply member = replies.get(0);
			Reply admin = replies.get(1);
			assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(1);
			if (member.status() == 200) {
				assertFailure(admin, 409, "STATE_CHANGED");
			}
			else {
				assertFailure(member, 403, "ACCESS_DENIED");
			}
			assertThat(snapshots(n.centerMemberId())).isEqualTo(1);
			assertThat(count("select count(*) from app.notifications where member_id = ?::uuid and kind = 'disconnected'",
					memberOf(n.centerMemberId()))).isEqualTo((admin.status() == 200) ? 1 : 0);
			assertThat(closeOf(b)).isEqualTo("cancelled:disconnect");
			assertThat(remaining(pass)).isEqualTo(2);
			WithdrawalBookingIntegrationTest.assertLedgerInvariants(gym.center());
		}
	}

	/**
	 * 같은 R 의 동시 재전송. 38 은 모두 같은 M(효과 1, 요약 1, 25 한 건). 12 는 먼저 끝난 요청 뒤 접수에서 등록이 없으면
	 * ACCESS_DENIED, 요청 키에서 기다린 요청은 저장된 OK 를 받는다. 어느 쪽이든 성공 1건 이상·효과 1.
	 */
	@Test
	void sameRequestKeyRetriesInFlightHaveOneEffect() throws Exception {
		Gym gym = newGym("같은R");
		for (int round = 0; round < rounds(4); round++) {
			Member a = registered(gym);
			UUID ra = UUID.randomUUID();
			List<Reply> admins = concurrently(3,
					i -> () -> adminDisconnect(gym.admin(), gym.center(), a.centerMemberId(), ra));
			assertThat(admins).as(admins.toString()).allSatisfy(r -> {
				assertThat(r.status()).isEqualTo(200);
				assertThat(r.data().path("centerMemberId").asString()).isEqualTo(a.centerMemberId().toString());
			});
			assertThat(snapshots(a.centerMemberId())).isEqualTo(1);
			assertThat(count("select count(*) from app.notifications where member_id = ?::uuid and kind = 'disconnected'",
					memberOf(a.centerMemberId()))).isEqualTo(1);
			assertThat(count("select count(*) from app.command_results where request_id = ?", ra)).isEqualTo(1);

			String token = newMemberToken();
			Member m = registered(gym, token);
			UUID rm = UUID.randomUUID();
			List<Reply> members = concurrently(3, i -> () -> disconnect(token, gym.center(), rm));
			assertThat(countStatus(members, 200)).as(members.toString()).isPositive();
			assertThat(members).allSatisfy(r -> {
				if (r.status() != 200) {
					assertFailure(r, 403, "ACCESS_DENIED");
				}
			});
			assertThat(snapshots(m.centerMemberId())).isEqualTo(1);
			assertThat(count("select count(*) from app.command_results where request_id = ?", rm)).isEqualTo(1);
		}
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	/** 해제 진입 함수는 앱에 열리지 않고(미리보기만), 업무 함수·요약 알림은 실행·알림 소유자만 부른다. */
	@Test
	void disconnectFunctionsAreOnlyReachableFromTheirOwners() throws Exception {
		assertThat(text("""
				select string_agg(f || ':' || pg_get_userbyid(p.proowner) || ':' || p.prosecdef || ':'
				                  || has_function_privilege('gym_app', p.oid, 'EXECUTE')
				                  || has_function_privilege('gym_command_exec', p.oid, 'EXECUTE')
				                  || has_function_privilege('public', p.oid, 'EXECUTE'), ',' order by f collate "C")
				  from unnest(array['core.admin_disconnect(uuid,uuid,timestamptz,jsonb)',
				                    'core.disconnect(uuid,uuid,timestamptz)',
				                    'core.disconnect_center(uuid,uuid,timestamptz,jsonb)',
				                    'core.notify_disconnected(uuid,uuid,uuid)',
				                    'private.preview_disconnect(timestamptz,uuid)']) f
				  join pg_proc p on p.oid = f::regprocedure""")).isEqualTo(String.join(",",
				"core.admin_disconnect(uuid,uuid,timestamptz,jsonb):gym_command_exec:false:falsetruefalse",
				"core.disconnect(uuid,uuid,timestamptz):gym_command_exec:false:falsetruefalse",
				"core.disconnect_center(uuid,uuid,timestamptz,jsonb):gym_command_exec:false:falsetruefalse",
				"core.notify_disconnected(uuid,uuid,uuid):gym_notify:true:falsetruefalse",
				"private.preview_disconnect(timestamptz,uuid):gym_booking_read:true:truefalsefalse"));
	}

}
