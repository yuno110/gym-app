package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

/**
 * V10 회원 홀딩 19 create_hold·20 cancel_hold·21 end_hold(05 7장 "홀딩·기간 계산", 07 5장 19~21 행과 "권과 홀딩").
 * 모두 HTTP 경로로 부른다. 성공의 14·16·19 효과, 기간·상한·한도·충돌·상태 거절과 효과 0, 권한(타인·해제·관리자 토큰),
 * 회수(PASS_REVOKED), 같은 R 재전송과 X8 을 본다.
 */
class HoldIntegrationTest extends HoldPassSupport {

	/** 19 성공: h일 연장·한도 사용·hold 원장(−h,−1, 전후 종료일). 20 은 시작 전만 전액 복구, 다시 취소는 STATE_CHANGED. */
	@Test
	void createThenCancelBeforeStartRestoresEverything() throws Exception {
		Gym gym = newGym("hold-a");
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		LocalDate d = today();
		LocalDate end = d.plusDays(30);
		UUID h = holdOk(n, p, d.plusDays(5), d.plusDays(9));
		assertThat(passState(p)).isEqualTo(end.plusDays(5) + ",5,1,10,10,false");
		assertThat(holdState(h)).isEqualTo(d.plusDays(9) + ",open,-");
		assertThat(ledgerOf(p)).isEqualTo("hold:member:0/0/-5/-1:" + end + ">" + end.plusDays(5));

		// 미취소 홀딩(effective_end ≥ D)이 있으면 새 신청은 HOLD_CONFLICT, 효과 0
		assertFailure(createHold(n.token(), p, d.plusDays(20), d.plusDays(20), UUID.randomUUID()), 409, "HOLD_CONFLICT");
		assertThat(passState(p)).isEqualTo(end.plusDays(5) + ",5,1,10,10,false");

		ok(cancelHold(n.token(), h, UUID.randomUUID()));
		assertThat(passState(p)).isEqualTo(end + ",10,2,10,10,false");
		assertThat(holdState(h)).isEqualTo(d.plusDays(9) + ",cancelled,member");
		assertThat(ledgerOf(p)).endsWith(",hold_cancel:member:0/0/5/1:" + end.plusDays(5) + ">" + end);
		assertFailure(cancelHold(n.token(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(endHold(n.token(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 21: 진행 중만 effective_end=D, 신청 종료−D일만 복구하고 종료일에서 뺀다(05 7장 5의 예와 같은 계산). 같은 날 다시 종료·
	 * 진행 중 취소는 STATE_CHANGED, 당일 조기 종료한 홀딩이 있으면 19 는 HOLD_CONFLICT(07 5장).
	 */
	@Test
	void endOngoingHoldRestoresUnusedDaysOnly() throws Exception {
		Gym gym = newGym("hold-b");
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		LocalDate d = today();
		LocalDate end = d.plusDays(30);
		UUID h = holdOk(n, p, d, d.plusDays(4));
		assertThat(passState(p)).isEqualTo(end.plusDays(5) + ",5,1,10,10,false");
		assertFailure(cancelHold(n.token(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		ok(endHold(n.token(), h, UUID.randomUUID()));
		// 오늘까지 1일 사용, 4일 복구 → 종료일 +1
		assertThat(passState(p)).isEqualTo(end.plusDays(1) + ",9,1,10,10,false");
		assertThat(holdState(h)).isEqualTo(d + ",ended,member");
		assertThat(ledgerOf(p)).endsWith(",hold_end:member:0/0/4/0:" + end.plusDays(5) + ">" + end.plusDays(1));
		assertFailure(endHold(n.token(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(createHold(n.token(), p, d.plusDays(1), d.plusDays(1), UUID.randomUUID()), 409, "HOLD_CONFLICT");
		// 다음 날부터는 새 신청 가능
		this.clock.advance(Duration.ofDays(1));
		n = fresh(n);
		holdOk(n, p, today().plusDays(1), today().plusDays(1));
		assertHoldInvariants(gym.center());
	}

	/** 19 입력·한도: 과거 시작·권 시작 전·종료 뒤·시작 > 종료는 INVALID_INPUT, 일수·횟수 부족은 HOLD_LIMIT_EXCEEDED. 모두 효과 0. */
	@Test
	void createHoldRejectsPeriodAndLimit() throws Exception {
		Gym gym = newGym("hold-c");
		Member n = registered(gym);
		LocalDate d = today();
		UUID p = passWith(gym, n, "count", 5, null, d.plusDays(2), d.plusDays(20), 3, 1);
		String before = passState(p);
		assertFailure(createHold(n.token(), p, d.minusDays(1), d.plusDays(3), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(createHold(n.token(), p, d.plusDays(1), d.plusDays(3), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(createHold(n.token(), p, d.plusDays(19), d.plusDays(21), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(createHold(n.token(), p, d.plusDays(5), d.plusDays(4), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(createHold(n.token(), p, "2026-13-01", d.plusDays(4), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(createHold(n.token(), p, d.plusDays(2), d.plusDays(5), UUID.randomUUID()), 409,
				"HOLD_LIMIT_EXCEEDED");
		UUID h = holdOk(n, p, d.plusDays(2), d.plusDays(3));
		ok(cancelHold(n.token(), h, UUID.randomUUID()));
		// 횟수 1회는 취소로 돌아왔다. 2일 사용 뒤 같은 날 새 홀딩은 일수(3) 안에서 가능
		UUID h2 = holdOk(n, p, d.plusDays(2), d.plusDays(4));
		assertThat(h2).isNotEqualTo(h);
		assertThat(passState(p)).isEqualTo(d.plusDays(23) + ",0,0,5,5,false");
		assertThat(before).isEqualTo(d.plusDays(20) + ",3,1,5,5,false");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 19 상한(07 1장·5장 "장기권 경계"): 종료일 9999-12-31 인 권의 1일 홀딩은 연장 결과가 상한을 넘어 INVALID_INPUT, 종료일
	 * 9999-12-30 이면 1일은 가능. 다섯 자리 연도 날짜는 d 가 아니라 INVALID_INPUT(V9 경미 지적 9 와 같은 규칙).
	 */
	@Test
	void createHoldRespectsLastRepresentableDay() throws Exception {
		Gym gym = newGym("hold-d");
		Member n = registered(gym);
		LocalDate d = today();
		UUID last = passWith(gym, n, "unlimited", null, null, d, LocalDate.of(9999, 12, 31), 5, 1);
		assertFailure(createHold(n.token(), last, d.plusDays(1), d.plusDays(1), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertThat(passState(last)).isEqualTo("9999-12-31,5,1,-,-,false");
		assertFailure(createHold(n.token(), last, d.plusDays(1), "+10000-01-01", UUID.randomUUID()), 400,
				"INVALID_INPUT");
		UUID almost = passWith(gym, n, "unlimited", null, null, d, LocalDate.of(9999, 12, 30), 5, 1);
		holdOk(n, almost, d.plusDays(1), d.plusDays(1));
		assertThat(passState(almost)).isEqualTo("9999-12-31,4,0,-,-,false");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 19 일정 충돌: 신청 구간에 그 권의 확정·대기가 있으면 HOLD_CONFLICT(오늘 이미 시작한 수업 포함). 다른 권의 예약은 무관하다.
	 * 20·21 은 새 종료일 밖에 그 권의 확정·대기가 남으면 HOLD_CONFLICT 로 전부 거절하고 효과 0.
	 */
	@Test
	void holdConflictsWithBookingsOfThatPass() throws Exception {
		Gym gym = newGym("hold-e");
		Member n = registered(gym);
		Member o = registered(gym);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		UUID other = holdPass(gym, n);
		UUID l2 = classOn(gym, d.plusDays(2), 1, 3);
		UUID booked = bookOk(n, l2, p);
		assertFailure(createHold(n.token(), p, d.plusDays(1), d.plusDays(3), UUID.randomUUID()), 409, "HOLD_CONFLICT");
		holdOk(n, other, d.plusDays(1), d.plusDays(3));

		// 대기도 충돌(만석 수업에 o 확정, n 은 p 로 대기)
		UUID l4 = classOn(gym, d.plusDays(4), 1, 3);
		UUID po = holdPass(gym, o);
		bookOk(o, l4, po);
		UUID waiting = waitOk(n, l4, p);
		assertFailure(createHold(n.token(), p, d.plusDays(4), d.plusDays(4), UUID.randomUUID()), 409, "HOLD_CONFLICT");
		ok(cancelWait(n.token(), waiting, UUID.randomUUID()));
		ok(cancelBooking(n.token(), booked, UUID.randomUUID()));

		// 오늘 이미 시작한 수업
		UUID now = newClass(gym, Duration.ofMinutes(70), 3, null);
		bookOk(n, now, p);
		this.clock.advance(Duration.ofMinutes(80));
		n = fresh(n);
		gym = new Gym(gym.center(), fresh(gym.admin()), gym.classType());
		LocalDate today = today();
		assertFailure(createHold(n.token(), p, today, today, UUID.randomUUID()), 409, "HOLD_CONFLICT");

		// 20 의 단축 충돌: 권 종료 2일 뒤까지 h=2 홀딩 → 늘어난 날의 예약은 취소 시 밖으로 밀린다
		LocalDate t = today();
		UUID shortPass = passWith(gym, n, "count", 5, null, t, t.plusDays(3), 5, 2);
		UUID h = holdOk(n, shortPass, t.plusDays(1), t.plusDays(2));
		UUID l5 = classOn(gym, t.plusDays(5), 3, null);
		UUID late = bookOk(n, l5, shortPass);
		String before = passState(shortPass);
		assertFailure(cancelHold(n.token(), h, UUID.randomUUID()), 409, "HOLD_CONFLICT");
		assertThat(passState(shortPass)).isEqualTo(before);
		assertThat(holdState(h)).endsWith(",open,-");
		ok(cancelBooking(n.token(), late, UUID.randomUUID()));
		ok(cancelHold(n.token(), h, UUID.randomUUID()));
		assertThat(passState(shortPass)).startsWith(t.plusDays(3) + ",5,2,");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 권한: 다른 회원의 P·H, 없는 P·H, 해제된 회원은 ACCESS_DENIED(403), 관리자 토큰은 회원 경로에 ACCESS_DENIED, 회수권은
	 * PASS_REVOKED(409). 모두 효과 0.
	 */
	@Test
	void holdPermissions() throws Exception {
		Gym gym = newGym("hold-f");
		Member n = registered(gym);
		Member o = registered(gym);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		UUID h = holdOk(n, p, d.plusDays(3), d.plusDays(3));
		assertFailure(createHold(o.token(), p, d.plusDays(5), d.plusDays(5), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(cancelHold(o.token(), h, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(endHold(o.token(), h, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(createHold(n.token(), UUID.randomUUID(), d, d, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(cancelHold(n.token(), UUID.randomUUID(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(createHold(gym.admin().token(), p, d.plusDays(5), d.plusDays(5), UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertThat(holdState(h)).endsWith(",open,-");

		// 회수권: 19·20 모두 PASS_REVOKED(회수 때 홀딩은 정리되므로 20 은 회수 전 홀딩 H 의 재처리)
		ok(revokePass(gym.admin(), gym.center(), p, UUID.randomUUID()));
		assertFailure(createHold(n.token(), p, d.plusDays(5), d.plusDays(5), UUID.randomUUID()), 409, "PASS_REVOKED");
		assertFailure(cancelHold(n.token(), h, UUID.randomUUID()), 409, "PASS_REVOKED");

		// 해제된 회원은 본인 권도 ACCESS_DENIED
		UUID q = holdPass(gym, o);
		ok(post("/api/v1/centers/" + gym.center() + "/disconnect", o.token(), Map.of("requestId", UUID.randomUUID().toString())));
		assertFailure(createHold(o.token(), q, d.plusDays(5), d.plusDays(5), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 같은 R 재전송과 X8(07 2장): 같은 R·같은 입력은 같은 H 에 효과 1, 다른 입력은 REQUEST_CONFLICT. X8 은 DONE {holdId},
	 * 다른 입력 REQUEST_CONFLICT, 다른 회원의 P·H 나 없는 대상은 ACCESS_DENIED, C 를 보내면 INVALID_INPUT, 결과 없는 R 은
	 * UNKNOWN, 관리자 토큰은 ACCESS_DENIED, 해제 뒤에는 ACCESS_DENIED(현재 등록 필요).
	 */
	@Test
	void holdRetriesAndCommandResults() throws Exception {
		Gym gym = newGym("hold-g");
		Member n = registered(gym);
		Member o = registered(gym);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		UUID r = UUID.randomUUID();
		Reply first = createHold(n.token(), p, d.plusDays(3), d.plusDays(4), r);
		ok(first);
		Reply again = createHold(n.token(), p, d.plusDays(3), d.plusDays(4), r);
		ok(again);
		String h = first.data().path("holdId").asString();
		assertThat(again.data().path("holdId").asString()).isEqualTo(h);
		assertThat(count("select count(*) from app.pass_holds where pass_id = ?", p)).isEqualTo(1);
		assertThat(count("select count(*) from app.pass_ledger where pass_id = ? and kind = 'hold'", p)).isEqualTo(1);
		assertFailure(createHold(n.token(), p, d.plusDays(3), d.plusDays(5), r), 409, "REQUEST_CONFLICT");

		Map<String, Object> input = Map.of("passId", p.toString(), "startsOn", d.plusDays(3).toString(),
				"requestedEnd", d.plusDays(4).toString());
		Reply x = x8(n.token(), "create_hold", r, null, input);
		ok(x);
		assertThat(x.data().path("state").asString()).isEqualTo("DONE");
		assertThat(x.data().path("result").path("holdId").asString()).isEqualTo(h);
		assertFailure(x8(n.token(), "create_hold", r, null, Map.of("passId", p.toString(), "startsOn",
				d.plusDays(3).toString(), "requestedEnd", d.plusDays(5).toString())), 409, "REQUEST_CONFLICT");
		assertFailure(x8(o.token(), "create_hold", r, null, input), 403, "ACCESS_DENIED");
		assertFailure(x8(n.token(), "create_hold", r, gym.center(), input), 400, "INVALID_INPUT");
		assertFailure(x8(gym.admin().token(), "create_hold", r, null, input), 403, "ACCESS_DENIED");
		assertThat(x8(n.token(), "create_hold", UUID.randomUUID(), null, input).data().toString())
			.isEqualTo("{\"state\":\"UNKNOWN\"}");

		UUID rc = UUID.randomUUID();
		ok(cancelHold(n.token(), UUID.fromString(h), rc));
		Reply xc = x8(n.token(), "cancel_hold", rc, null, Map.of("holdId", h));
		assertThat(xc.data().path("result").path("holdId").asString()).as(xc.body().toString()).isEqualTo(h);
		assertFailure(x8(o.token(), "cancel_hold", rc, null, Map.of("holdId", h)), 403, "ACCESS_DENIED");
		assertFailure(x8(n.token(), "end_hold", rc, null, Map.of("holdId", UUID.randomUUID().toString())), 403,
				"ACCESS_DENIED");
		// 같은 R 의 취소 재전송은 저장된 결과(이미 취소됐어도 STATE_CHANGED 가 아니다)
		Reply resend = cancelHold(n.token(), UUID.fromString(h), rc);
		ok(resend);
		assertThat(resend.data().path("holdId").asString()).isEqualTo(h);

		ok(post("/api/v1/centers/" + gym.center() + "/disconnect", n.token(),
				Map.of("requestId", UUID.randomUUID().toString())));
		assertFailure(x8(n.token(), "create_hold", r, null, input), 403, "ACCESS_DENIED");
		assertHoldInvariants(gym.center());
	}

}
