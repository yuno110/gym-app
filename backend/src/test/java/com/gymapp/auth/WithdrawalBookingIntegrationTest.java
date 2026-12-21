package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V6 탈퇴·연결 종료 회원의 예약·대기 정리(02 4.10·4.11, 04 "연결 해제와 탈퇴", 05 5장 해제와 탈퇴·6장 일괄 정리와 승격).
 * 탈퇴(34)는 API 로, 해제는 명령 11·12·38 이 아직 없어 공용 정리 core.close_member_bookings 를 실행 소유자 문맥에서 직접 부른다.
 * 복구(36 restore·reconnect) 뒤 옛 예약·대기가 되살아나지 않는지, 탈퇴와 예약·취소의 실제 스레드 경합도 본다.
 */
class WithdrawalBookingIntegrationTest extends BookingIntegrationTestSupport {

	/** 번호를 아는 회원(탈퇴·재가입에 쓴다). */
	record Person(String phone, String token) {
	}

	Person person() throws Exception {
		String phone = newPhone();
		return new Person(phone, registerMember(phone, PASSWORD).path("accessToken").asString());
	}

	/** 같은 세션에서 비밀번호를 다시 확인하고 탈퇴한다(5분 창). */
	Reply withdrawNow(String token) throws Exception {
		Reply check = passwordCheck(token, PASSWORD);
		assertThat(check.status()).as(check.body().toString()).isEqualTo(200);
		return withdraw(token);
	}

	static String closeOf(UUID bookingId) throws Exception {
		return text("select status || ':' || coalesce(close_reason, '-') from app.bookings where id = ?", bookingId);
	}

	static Integer cancelsLeft(UUID passId) throws Exception {
		String v = text("select cancels_left from app.passes where id = ?", passId);
		return (v == null) ? null : Integer.valueOf(v);
	}

	/**
	 * 정리 뒤 불변식(N0 중 탈퇴로 지워진 알림과 무관한 것): 26 0건, 확정 ≤ 정원, 잔여 = 원장 합, 확정마다 차감 1,
	 * 취소된 확정(회원 취소·탈퇴·해제)마다 횟수권 복구 1, 같은 B 의 복구 중복 없음.
	 */
	static void assertLedgerInvariants(UUID center) throws Exception {
		assertThat(count("select count(*) from private.pending_commands")).as("26 커밋 0").isZero();
		assertThat(count("""
				select count(*) from app.classes l where l.center_id = ?
				   and (select count(*) from app.bookings b where b.class_id = l.id and b.status = 'confirmed') > l.capacity""",
				center)).as("정원 초과").isZero();
		assertThat(count("""
				select count(*) from app.passes p where p.center_id = ? and p.kind = 'count'
				   and p.remaining_uses <> (select sum(g.uses_delta) from app.pass_ledger g where g.pass_id = p.id)""",
				center)).as("잔여와 원장 합").isZero();
		assertThat(count("""
				select count(*) from app.bookings b join app.passes p on p.id = b.pass_id
				 where b.center_id = ? and p.kind = 'count' and b.confirmed_at is not null
				   and (select count(*) from app.pass_ledger g where g.booking_id = b.id and g.kind = 'debit') <> 1""",
				center)).as("확정마다 차감 1").isZero();
		assertThat(count("""
				select count(*) from app.bookings b join app.passes p on p.id = b.pass_id
				 where b.center_id = ? and p.kind = 'count' and b.status = 'cancelled' and b.confirmed_at is not null
				   and b.close_reason in ('member_cancel', 'withdrawal', 'disconnect')
				   and (select count(*) from app.pass_ledger g where g.booking_id = b.id and g.kind = 'refund') <> 1""",
				center)).as("취소된 확정마다 복구 1").isZero();
		assertThat(count("""
				select count(*) from app.bookings b where b.center_id = ? and b.status in ('cancelled', 'expired')
				   and b.close_reason in ('withdrawal', 'disconnect')
				   and not exists (select 1 from app.booking_events e where e.booking_id = b.id and e.actor_kind = 'system'
				                     and e.reason_code = b.close_reason
				                     and e.event_kind = case b.status when 'cancelled' then 'cancel' else 'expire' end)""",
				center)).as("정리 사건 system·원인").isZero();
	}

	// ---------------------------------------------------------------- 탈퇴 정리

	/**
	 * 탈퇴: 취소 마감 전 확정은 cancelled/withdrawal + 복구(한도 0 이어도, 한도는 그대로), 대기는 expired/withdrawal,
	 * 취소 마감이 지난 확정은 남고 마감 대기는 deadline. 자리 난 회차는 다음 대기가 승격되고, 다른 회원·다른 센터 예약은 그대로다.
	 * 두 센터 모두 active 였으므로 둘 다 정리한다.
	 */
	@Test
	void withdrawalClosesFutureBookingsAndWaitsInEveryActiveCenter() throws Exception {
		Gym gym = newGym("탈퇴정리");
		Gym gym2 = newGym("탈퇴정리2");
		Person p = person();
		Member n = registered(gym, p.token());
		Member n2 = registered(gym2, p.token());
		Member x = registered(gym);
		Member y = registered(gym);
		Member z = registered(gym2);
		UUID passN = newPass(gym, n, 5, 0);
		UUID passN2 = newPass(gym2, n2, 3, null);
		UUID passX = newPass(gym, x, 3, null);
		UUID passY = newPass(gym, y, 3, null);
		UUID passZ = newPass(gym2, z, 3, null);

		// 3시간 뒤 수업 둘(곧 취소 마감이 지난다): N 확정 유지 대상, N·Y 의 마감 대기
		UUID soon = newClass(gym, Duration.ofHours(3), 5, null);
		UUID soonFull = newClass(gym, Duration.ofHours(3).plusMinutes(55), 1, null);
		UUID soonKept = bookOk(n, soon, passN);
		bookOk(x, soonFull, passX);
		UUID soonWaitN = waitOk(n, soonFull, passN);
		UUID soonWaitY = waitOk(y, soonFull, passY);
		// 내일 수업: N 확정(정원 1, X 대기), Y 확정(정원 1, N 대기), 다른 센터 N2·Z 확정
		UUID full = newClass(gym, Duration.ofDays(1), 1, null);
		UUID other = newClass(gym, Duration.ofDays(1).plusHours(2), 1, null);
		UUID far = newClass(gym2, Duration.ofDays(1), 5, null);
		UUID bookedN = bookOk(n, full, passN);
		UUID waitX = waitOk(x, full, passX);
		UUID bookedY = bookOk(y, other, passY);
		UUID waitN = waitOk(n, other, passN);
		UUID farN = bookOk(n2, far, passN2);
		UUID farZ = bookOk(z, far, passZ);
		assertThat(remaining(passN)).isEqualTo(3);

		this.clock.advance(Duration.ofMinutes(120)); // soon(+1h)·soonFull(+1h55m) 의 취소 마감이 지났다(시작은 아직)
		// 접근 토큰이 만료됐으므로 다시 로그인한 세션(비밀번호 확인 시각이 새로 찍힘)으로 탈퇴한다
		Reply out = withdraw(login(p.phone(), PASSWORD).data().path("accessToken").asString());
		assertThat(out.status()).as(out.body().toString()).isEqualTo(200);

		// 취소 마감 전 확정: 취소와 원래 P 1회 복구(취소 한도 0 이어도 복구, 한도는 쓰지 않음)
		assertThat(closeOf(bookedN)).isEqualTo("cancelled:withdrawal");
		assertThat(text("select concat_ws(',', actor_kind, reason_code, uses_delta, cancels_delta) from app.pass_ledger "
				+ "where booking_id = ? and kind = 'refund'", bookedN)).isEqualTo("system,withdrawal,1,0");
		assertThat(remaining(passN)).isEqualTo(4);
		assertThat(cancelsLeft(passN)).isZero();
		// 대기는 expired/withdrawal, 승격되지 않는다
		assertThat(closeOf(waitN)).isEqualTo("expired:withdrawal");
		assertThat(closeOf(bookedY)).isEqualTo("confirmed:-");
		// 취소 마감이 지난 확정은 남고(출석·결석 대상), 마감 대기는 deadline
		assertThat(closeOf(soonKept)).isEqualTo("confirmed:-");
		assertThat(closeOf(soonWaitN)).isEqualTo("expired:deadline");
		assertThat(closeOf(soonWaitY)).isEqualTo("expired:deadline");
		// 다른 회원의 마감 대기 종료 알림은 평소처럼 간다
		assertThat(count("select count(*) from app.notifications where kind = 'wait_ended' and class_id = ?", soonFull))
			.isEqualTo(1);
		// 자리 난 회차는 X 가 승격(차감·promoted 알림)
		assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", waitX))
			.isEqualTo("confirmed:automatic");
		assertThat(ledger(waitX, "debit")).isEqualTo(1);
		assertThat(remaining(passX)).isEqualTo(1);
		assertThat(count("select count(*) from app.notifications where kind = 'promoted' and class_id = ?", full))
			.isEqualTo(1);
		// 다른 센터도 active 였으므로 정리, 그 센터의 다른 회원은 그대로
		assertThat(closeOf(farN)).isEqualTo("cancelled:withdrawal");
		assertThat(remaining(passN2)).isEqualTo(3);
		assertThat(closeOf(farZ)).isEqualTo("confirmed:-");
		assertThat(remaining(passZ)).isEqualTo(2);
		// 본인 건별 알림은 남지 않는다(회원 삭제 연쇄 포함), 탈퇴는 25 를 남기지 않는다
		assertThat(count("select count(*) from app.notifications where kind = 'booking_cancelled' and class_id in (?, ?)",
				full, far)).isZero();
		assertThat(count("select count(*) from app.notifications where kind = 'wait_ended' and class_id = ?", other))
			.isZero();
		assertThat(count("select count(*) from app.command_results where operation = 'withdrawal_cleanup'")).isZero();
		assertLedgerInvariants(gym.center());
		assertLedgerInvariants(gym2.center());
	}

	/**
	 * 승격 연쇄(T26): N 이 18시·19시를 모두 확정, X 는 남은 1회 권으로 두 회차 1순위 대기, W 는 19시 2순위.
	 * 탈퇴하면 18시부터 검사해 X 가 18시만 차감, 19시는 X 탈락(ineligible·wait_ended)과 W 승격이다.
	 */
	@Test
	void withdrawalPromotesFreedClassesInStartOrderWithIneligibleSkip() throws Exception {
		Gym gym = newGym("승격연쇄");
		Person p = person();
		Member n = registered(gym, p.token());
		Member x = registered(gym);
		Member w = registered(gym);
		UUID passN = newPass(gym, n, 4, null);
		UUID passX = newPass(gym, x, 1, null);
		UUID passW = newPass(gym, w, 2, null);
		Instant s = this.clock.base().plus(Duration.ofDays(1));
		UUID six = newClassAt(gym, s, s.plus(Duration.ofMinutes(50)), 1, null, true);
		UUID seven = newClassAt(gym, s.plus(Duration.ofHours(1)), s.plus(Duration.ofMinutes(110)), 1, null, true);
		UUID bookedSix = bookOk(n, six, passN);
		UUID bookedSeven = bookOk(n, seven, passN);
		UUID xSix = waitOk(x, six, passX);
		UUID xSeven = waitOk(x, seven, passX);
		UUID wSeven = waitOk(w, seven, passW);

		assertThat(withdrawNow(p.token()).status()).isEqualTo(200);

		assertThat(closeOf(bookedSix)).isEqualTo("cancelled:withdrawal");
		assertThat(closeOf(bookedSeven)).isEqualTo("cancelled:withdrawal");
		assertThat(remaining(passN)).isEqualTo(4);
		assertThat(closeOf(xSix)).isEqualTo("confirmed:-");
		assertThat(remaining(passX)).isZero();
		assertThat(closeOf(xSeven)).isEqualTo("expired:ineligible");
		assertThat(count("select count(*) from app.notifications where kind = 'wait_ended' and class_id = ?", seven))
			.isEqualTo(1);
		assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", wSeven))
			.isEqualTo("confirmed:automatic");
		assertThat(remaining(passW)).isEqualTo(1);
		assertLedgerInvariants(gym.center());
	}

	/**
	 * 복구(36 restore): 탈퇴 뒤 같은 번호로 다시 가입해 예전 기록에 이어도 정리된 예약·대기는 종료 상태 그대로이고,
	 * 그 자리·대기 순번을 다시 차지하지 않는다. 탈퇴 회원의 끝난 대기는 이후 빈자리에서도 승격 대상이 아니다.
	 */
	@Test
	void restoredMemberDoesNotGetOldBookingsOrWaitsBack() throws Exception {
		Gym gym = newGym("복구");
		Person p = person();
		Member n = registered(gym, p.token());
		Member y = registered(gym);
		Member w = registered(gym);
		UUID passN = newPass(gym, n, 3, 1);
		UUID passY = newPass(gym, y, 3, null);
		UUID passW = newPass(gym, w, 3, null);
		UUID booked = newClass(gym, Duration.ofDays(2), 3, null);
		UUID full = newClass(gym, Duration.ofDays(2).plusHours(2), 1, null);
		UUID bookedN = bookOk(n, booked, passN);
		bookOk(y, full, passY);
		UUID waitN = waitOk(n, full, passN);
		UUID waitW = waitOk(w, full, passW);

		assertThat(withdrawNow(p.token()).status()).isEqualTo(200);
		assertThat(closeOf(bookedN)).isEqualTo("cancelled:withdrawal");
		assertThat(closeOf(waitN)).isEqualTo("expired:withdrawal");

		// 다른 회원이 자리를 비우면 탈퇴 회원의 (끝난) 1순위 대기가 아니라 W 가 승격된다
		UUID yBooking = UUID.fromString(text("select id::text from app.bookings where class_id = ? and status = 'confirmed'",
				full));
		assertThat(cancelBooking(y.token(), yBooking, UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", waitW))
			.isEqualTo("confirmed:automatic");
		assertThat(closeOf(waitN)).isEqualTo("expired:withdrawal");

		// 같은 번호로 다시 가입 → 신청 → restore 승인(같은 M)
		this.clock.advance(Duration.ofSeconds(61));
		String again = registerMember(p.phone(), PASSWORD).path("accessToken").asString();
		UUID rejoin = join(again, gym.center());
		JsonNode review = candidates(gym.admin(), gym.center(), rejoin).data();
		assertThat(review.path("mode").asString()).isEqualTo("restore");
		approveOk(gym.admin(), gym.center(), rejoin);
		assertThat(text("select status from app.center_members where id = ?", n.centerMemberId())).isEqualTo("active");

		// 옛 예약·대기는 종료 상태 그대로, 집계에도 없다. 복구된 횟수와 남은 취소 한도는 그대로 쓸 수 있다
		assertThat(closeOf(bookedN)).isEqualTo("cancelled:withdrawal");
		assertThat(closeOf(waitN)).isEqualTo("expired:withdrawal");
		assertThat(count("select count(*) from app.bookings where center_member_id = ? and status in ('waiting', 'confirmed')",
				n.centerMemberId())).isZero();
		assertThat(remaining(passN)).isEqualTo(3);
		assertThat(cancelsLeft(passN)).isEqualTo(1);
		// 같은 회차를 새 예약으로 다시 잡을 수 있다(새 B, 차감 1)
		Member restored = new Member(again, n.centerMemberId());
		UUID rebooked = bookOk(restored, booked, passN);
		assertThat(rebooked).isNotEqualTo(bookedN);
		assertThat(remaining(passN)).isEqualTo(2);
		assertLedgerInvariants(gym.center());
	}

	// ---------------------------------------------------------------- 연결 종료(해제) 정리

	/**
	 * 해제 명령 11·12·38 은 다음 단계라, 실행 통로 안과 같게 같은 거래에 대상 C 의 26 행을 두고 08 을 disconnected 로 바꾼 뒤
	 * 실행 소유자(gym_command_exec)로 core.close_member_bookings(…, 'disconnect') 를 부른다. 그 센터의 본인 예약·대기만 정리되고
	 * 다른 센터 본인 예약·같은 센터 다른 회원 예약은 그대로, 두 번째 호출은 빈 결과, 본인 알림 0건. 이어 같은 계정이 다시 신청해
	 * reconnect 로 승인받아도 정리된 예약은 되살아나지 않는다.
	 */
	@Test
	void disconnectCleanupIsScopedToOneCenterAndSurvivesReconnect() throws Exception {
		Gym gym = newGym("해제정리");
		Gym gym2 = newGym("해제정리2");
		String token = newMemberToken();
		Member n = registered(gym, token);
		Member n2 = registered(gym2, token);
		Member x = registered(gym);
		UUID passN = newPass(gym, n, 3, 0);
		UUID passN2 = newPass(gym2, n2, 3, null);
		UUID passX = newPass(gym, x, 3, null);
		UUID full = newClass(gym, Duration.ofDays(1), 1, null);
		UUID open = newClass(gym, Duration.ofDays(1).plusHours(2), 5, null);
		UUID elsewhere = newClass(gym2, Duration.ofDays(1), 5, null);
		UUID bookedN = bookOk(n, full, passN);
		UUID waitX = waitOk(x, full, passX);
		UUID bookedX = bookOk(x, open, passX);
		UUID openN = bookOk(n, open, passN);
		UUID otherCenterN = bookOk(n2, elsewhere, passN2);
		long notificationsBefore = count("select count(*) from app.notifications n join app.center_members cm "
				+ "on cm.center_id = n.center_id and cm.member_id = n.member_id where cm.id = ?", n.centerMemberId());

		Instant t = this.clock.base();
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			exec(c, """
					insert into app.member_snapshots (center_id, center_member_id, name, phone, birth_date, gender, captured_at,
					                                  reason, snapshot_no)
					select cm.center_id, cm.id, m.name, m.phone, m.birth_date, m.gender, ?, 'disconnect', 1
					  from app.center_members cm join app.members m on m.id = cm.member_id where cm.id = ?""",
					odt(t), n.centerMemberId());
			exec(c, "update app.center_members set status = 'disconnected', sort_order = null, disconnected_at = ? "
					+ "where id = ?", odt(t), n.centerMemberId());
			exec(c, "insert into private.pending_commands (received_at, center_id, actor_kind, operation, request_id, "
					+ "arguments) values (?, ?, 'system', 'disconnect_probe', gen_random_uuid(), '{}')", odt(t), gym.center());
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_command_exec");
			}
			// 연결이 끝나지 않은 M·원인 불일치는 불변식 오류(22023)로 막는다
			assertThat(sqlStateOf(c, "select core.close_member_bookings('" + gym.center() + "', '" + x.centerMemberId()
					+ "', 'disconnect', now())")).isEqualTo("22023");
			assertThat(sqlStateOf(c, "select core.close_member_bookings('" + gym.center() + "', '" + n.centerMemberId()
					+ "', 'withdrawal', now())")).isEqualTo("22023");
			JsonNode first = closeMember(c, gym.center(), n.centerMemberId(), t);
			assertThat(first.path("cancelled").size()).isEqualTo(2);
			assertThat(first.path("refunded").asInt()).isEqualTo(2);
			assertThat(first.path("ended_waits").size()).isZero();
			JsonNode second = closeMember(c, gym.center(), n.centerMemberId(), t);
			assertThat(second.path("cancelled").size()).isZero();
			assertThat(second.path("refunded").asInt()).isZero();
			try (Statement s = c.createStatement()) {
				s.execute("reset role");
				s.execute("delete from private.pending_commands");
			}
			c.commit();
		}

		assertThat(closeOf(bookedN)).isEqualTo("cancelled:disconnect");
		assertThat(closeOf(openN)).isEqualTo("cancelled:disconnect");
		assertThat(remaining(passN)).isEqualTo(3);
		assertThat(cancelsLeft(passN)).isZero();
		assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", waitX))
			.isEqualTo("confirmed:automatic");
		assertThat(closeOf(bookedX)).isEqualTo("confirmed:-");
		assertThat(closeOf(otherCenterN)).isEqualTo("confirmed:-");
		assertThat(remaining(passN2)).isEqualTo(2);
		// 본인 건별 알림(booking_cancelled 등)은 새로 생기지 않는다
		assertThat(count("select count(*) from app.notifications n join app.center_members cm "
				+ "on cm.center_id = n.center_id and cm.member_id = n.member_id where cm.id = ?", n.centerMemberId()))
			.isEqualTo(notificationsBefore);
		// 해제된 센터의 일반 동작은 거절된다
		assertFailure(book(token, open, passN, UUID.randomUUID()), 403, "ACCESS_DENIED");

		// 같은 계정이 다시 신청 → reconnect 승인(같은 M). 정리된 예약은 그대로, 새 예약은 새 B
		UUID rejoin = join(token, gym.center());
		assertThat(candidates(gym.admin(), gym.center(), rejoin).data().path("mode").asString()).isEqualTo("reconnect");
		approveOk(gym.admin(), gym.center(), rejoin);
		assertThat(text("select status from app.center_members where id = ?", n.centerMemberId())).isEqualTo("active");
		assertThat(closeOf(bookedN)).isEqualTo("cancelled:disconnect");
		assertThat(closeOf(openN)).isEqualTo("cancelled:disconnect");
		UUID again = bookOk(n, open, passN);
		assertThat(again).isNotIn(openN, bookedN);
		assertLedgerInvariants(gym.center());
		assertLedgerInvariants(gym2.center());
	}

	/** 탈퇴 연결 함수는 gym_withdrawal 만 부를 수 있고, 정리 함수는 앱·접수 역할에 열리지 않는다. */
	@Test
	void cleanupFunctionsAreOnlyReachableFromTheirOwners() throws Exception {
		try (Connection c = deployConnection(); Statement s = c.createStatement();
				ResultSet rs = s.executeQuery("""
						select string_agg(f || ':' || pg_get_userbyid(p.proowner) || ':' || p.prosecdef || ':'
						                  || has_function_privilege('gym_app', p.oid, 'EXECUTE')
						                  || has_function_privilege('gym_withdrawal', p.oid, 'EXECUTE')
						                  || has_function_privilege('gym_command_accept', p.oid, 'EXECUTE')
						                  || has_function_privilege('public', p.oid, 'EXECUTE'), ',' order by f)
						from unnest(array['core.close_member_bookings(uuid,uuid,text,timestamptz)',
						                  'private.close_withdrawn_bookings(uuid,uuid,timestamptz)']) f
						join pg_proc p on p.oid = f::regprocedure""")) {
			assertThat(rs.next()).isTrue();
			assertThat(rs.getString(1)).isEqualTo(
					"core.close_member_bookings(uuid,uuid,text,timestamptz):gym_command_exec:false:falsefalsefalsefalse,"
							+ "private.close_withdrawn_bookings(uuid,uuid,timestamptz):gym_command_exec:true:falsetruefalsefalse");
		}
		try (Connection c = appConnection()) {
			assertThat(sqlStateOf(c, "select private.close_withdrawn_bookings(gen_random_uuid(), gen_random_uuid(), now())"))
				.isEqualTo("42501");
		}
	}

	/**
	 * V7: 탈퇴 정리 연결의 "다른 26 행" 검사는 현재 거래가 만든 행만 본다. 같은 거래의 다른 26 행은 여전히 42501 이고,
	 * 다른 거래가 커밋해 남긴 26 행(이상 상태)은 검사를 막지 않는다(검사를 지난 뒤 없는 M 이라 22023 으로 멈춘다).
	 */
	@Test
	void cleanupContextCheckOnlyLooksAtRowsOfTheCurrentTransaction() throws Exception {
		Gym gym = newGym("문맥검사");
		String probe = "select private.close_withdrawn_bookings('" + gym.center() + "', gen_random_uuid(), now())";
		UUID leftover = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			// 같은 거래의 다른 26 행 → 42501
			exec(c, "insert into private.pending_commands (received_at, center_id, actor_kind, operation, request_id, "
					+ "arguments) values (now(), ?, 'system', 'same_tx_probe', gen_random_uuid(), '{}')", gym.center());
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_withdrawal");
			}
			assertThat(sqlStateOf(c, probe)).isEqualTo("42501");
			c.rollback();

			// 다른 거래가 남긴(커밋된) 26 행만 있으면 검사를 지난다
			c.setAutoCommit(true);
			exec(c, "insert into private.pending_commands (id, received_at, center_id, actor_kind, operation, request_id, "
					+ "arguments) values (?, now(), ?, 'system', 'leftover_probe', gen_random_uuid(), '{}')", leftover,
					gym.center());
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_withdrawal");
			}
			assertThat(sqlStateOf(c, probe)).isEqualTo("22023");
			c.rollback();
		}
		finally {
			try (Connection c = deployConnection()) {
				exec(c, "delete from private.pending_commands where id = ?", leftover);
			}
		}
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	/**
	 * V7: 커밋된 26 행이 남은 이상 상태에서도 탈퇴는 정상 처리된다(V6 에서는 모든 탈퇴가 42501 → 실패했다). 남은 행은 건드리지
	 * 않고, 이번 탈퇴의 문맥 행만 같은 거래에서 지운다.
	 */
	@Test
	void withdrawalStillWorksWhenAnotherTransactionLeftAContextRow() throws Exception {
		Gym gym = newGym("남은문맥");
		Gym elsewhere = newGym("남은문맥2");
		Person p = person();
		Member n = registered(gym, p.token());
		Member w = registered(gym);
		UUID passN = newPass(gym, n, 3, null);
		UUID passW = newPass(gym, w, 3, null);
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, null);
		UUID bookedN = bookOk(n, lesson, passN);
		UUID waitW = waitOk(w, lesson, passW);
		UUID leftover = UUID.randomUUID();
		try {
			try (Connection c = deployConnection()) {
				exec(c, "insert into private.pending_commands (id, received_at, center_id, actor_kind, operation, request_id, "
						+ "arguments) values (?, now(), ?, 'system', 'leftover_probe', gen_random_uuid(), '{}')", leftover,
						elsewhere.center());
			}
			Reply out = withdrawNow(p.token());
			assertThat(out.status()).as(out.body().toString()).isEqualTo(200);
			assertThat(closeOf(bookedN)).isEqualTo("cancelled:withdrawal");
			assertThat(ledger(bookedN, "refund")).isEqualTo(1);
			assertThat(remaining(passN)).isEqualTo(3);
			assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", waitW))
				.isEqualTo("confirmed:automatic");
			assertThat(count("select count(*) from private.pending_commands where id = ?", leftover)).isEqualTo(1);
			assertThat(count("select count(*) from private.pending_commands")).isEqualTo(1);
		}
		finally {
			try (Connection c = deployConnection()) {
				exec(c, "delete from private.pending_commands where id = ?", leftover);
			}
		}
		assertLedgerInvariants(gym.center());
	}

	// ---------------------------------------------------------------- 실제 스레드 경합

	/**
	 * N15: 탈퇴와 본인 예약이 동시에. 탈퇴가 먼저면 예약은 세션 없음(SESSION_INVALID, 판정 사이에 끼면 ACCESS_DENIED),
	 * 예약이 먼저면 탈퇴가 그 예약까지 취소·복구한다. 어느 쪽이든 확정 0건·잔여 원래대로·불변식 통과.
	 */
	@Test
	void n15WithdrawalRacingOwnBookingNeverLeavesALiveBookingOrLostUse() throws Exception {
		Gym gym = newGym("N15");
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		for (int round = 0; round < rounds(4); round++) {
			Person p = person();
			Member n = registered(gym, p.token());
			UUID pass = newPass(gym, n, 2, null);
			assertThat(passwordCheck(p.token(), PASSWORD).status()).isEqualTo(200);
			List<Reply> replies = concurrently(2,
					i -> () -> (i == 0) ? withdraw(p.token()) : book(p.token(), lesson, pass, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.toString()).isEqualTo(200);
			Reply booked = replies.get(1);
			if (booked.status() == 200) {
				UUID b = UUID.fromString(booked.data().path("bookingId").asString());
				assertThat(closeOf(b)).isEqualTo("cancelled:withdrawal");
				assertThat(ledger(b, "refund")).isEqualTo(1);
			}
			else if (booked.status() == 401) {
				assertFailure(booked, 401, "SESSION_INVALID");
			}
			else {
				assertFailure(booked, 403, "ACCESS_DENIED");
			}
			assertThat(count("select count(*) from app.bookings where center_member_id = ? and status = 'confirmed'",
					n.centerMemberId())).isZero();
			assertThat(remaining(pass)).isEqualTo(2);
			assertLedgerInvariants(gym.center());
		}
	}

	/**
	 * N15 의 예약 선착 순서를 결정적으로 재현: 시험 연결이 센터 행을 붙잡은 동안 예약이 01 을 잡고 센터를 기다리게 한 뒤
	 * 탈퇴를 실제 스레드로 출발시킨다(탈퇴는 01 에서 예약을 기다림). 센터를 놓으면 예약이 먼저 확정되고 탈퇴가 그 예약까지
	 * 취소·복구한다. 두 요청 모두 성공, 교착·503 없음.
	 */
	@Test
	void n15BookingThatWinsTheLockIsClosedByTheFollowingWithdrawal() throws Exception {
		Gym gym = newGym("N15선착");
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		Person p = person();
		Member n = registered(gym, p.token());
		UUID pass = newPass(gym, n, 2, null);
		assertThat(passwordCheck(p.token(), PASSWORD).status()).isEqualTo(200);
		Reply[] withdrawn = new Reply[1];
		Thread[] thread = new Thread[1];
		Reply booked = whileCenterLocked(gym.center(), 500, () -> book(p.token(), lesson, pass, UUID.randomUUID()), () -> {
			thread[0] = new Thread(() -> {
				try {
					withdrawn[0] = withdraw(p.token());
				}
				catch (Exception e) {
					throw new IllegalStateException(e);
				}
			});
			thread[0].start();
			try {
				Thread.sleep(500);
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
		});
		thread[0].join(30_000);
		assertThat(booked.status()).as(booked.body().toString()).isEqualTo(200);
		assertThat(withdrawn[0].status()).as(withdrawn[0].body().toString()).isEqualTo(200);
		UUID b = UUID.fromString(booked.data().path("bookingId").asString());
		assertThat(closeOf(b)).isEqualTo("cancelled:withdrawal");
		assertThat(ledger(b, "debit")).isEqualTo(1);
		assertThat(ledger(b, "refund")).isEqualTo(1);
		assertThat(remaining(pass)).isEqualTo(2);
		assertLedgerInvariants(gym.center());
	}

	/**
	 * 탈퇴 회원이 1순위 대기인 회차에서 다른 회원의 취소와 탈퇴가 동시에. 취소가 먼저면 N 이 잠깐 승격됐다가 탈퇴가 취소·복구하고
	 * 다음 W 를 승격한다. 탈퇴가 먼저면 N 의 대기가 끝나고 취소가 W 를 승격한다. 어느 쪽이든 W 확정·N 확정 0·잔여 원래대로.
	 */
	@Test
	void withdrawalRacingAnotherCancelPromotesOnlyTheRemainingWaiter() throws Exception {
		Gym gym = newGym("탈퇴경합");
		for (int round = 0; round < rounds(4); round++) {
			Person p = person();
			Member n = registered(gym, p.token());
			Member y = registered(gym);
			Member w = registered(gym);
			UUID passN = newPass(gym, n, 2, null);
			UUID passY = newPass(gym, y, 2, null);
			UUID passW = newPass(gym, w, 2, null);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusMinutes(round), 1, null);
			UUID yBooking = bookOk(y, lesson, passY);
			UUID waitN = waitOk(n, lesson, passN);
			UUID waitW = waitOk(w, lesson, passW);
			assertThat(passwordCheck(p.token(), PASSWORD).status()).isEqualTo(200);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? withdraw(p.token())
					: cancelBooking(y.token(), yBooking, UUID.randomUUID()));
			assertThat(replies).as(replies.toString()).allSatisfy(r -> assertThat(r.status()).isEqualTo(200));
			assertThat(text("select status || ':' || confirmed_via from app.bookings where id = ?", waitW))
				.isEqualTo("confirmed:automatic");
			assertThat(text("select status from app.bookings where id = ?", waitN)).isIn("expired", "cancelled");
			assertThat(text("select close_reason from app.bookings where id = ?", waitN)).isEqualTo("withdrawal");
			assertThat(remaining(passN)).isEqualTo(2);
			assertThat(remaining(passW)).isEqualTo(1);
			assertLedgerInvariants(gym.center());
		}
	}

	// ---------------------------------------------------------------- 도우미

	static JsonNode closeMember(Connection c, UUID center, UUID centerMember, Instant t) throws Exception {
		try (PreparedStatement ps = c.prepareStatement("select core.close_member_bookings(?, ?, 'disconnect', ?)::text")) {
			ps.setObject(1, center);
			ps.setObject(2, centerMember);
			ps.setObject(3, odt(t));
			try (ResultSet rs = ps.executeQuery()) {
				assertThat(rs.next()).isTrue();
				return new tools.jackson.databind.ObjectMapper().readTree(rs.getString(1));
			}
		}
	}

	static String sqlStateOf(Connection c, String sql) throws Exception {
		if (c.getAutoCommit()) {
			try (Statement s = c.createStatement()) {
				s.execute(sql);
				return "00000";
			}
			catch (java.sql.SQLException e) {
				return e.getSQLState();
			}
		}
		try (Statement s = c.createStatement()) {
			s.execute("savepoint probe");
			try {
				s.execute(sql);
				s.execute("release savepoint probe");
				return "00000";
			}
			catch (java.sql.SQLException e) {
				s.execute("rollback to savepoint probe");
				return e.getSQLState();
			}
		}
	}

}
