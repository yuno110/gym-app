package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V10 관리자 수강권 변경 46 revoke_pass·47 change_pass_end·48 adjust_uses·49 admin_cancel_hold(05 7장, 07 7장 46~49 행과
 * 아래 문단). 모두 HTTP 경로로 부르고 14·16·17·19·21 효과(정리 원인·원래 P 복구·승격·대표 pass_changed 한 건), 상태·입력
 * 거절의 효과 0, 회수권의 47·48 PASS_REVOKED(사용자 결정 2026-12-21), 권한(다른 센터·회원 토큰), 46 의 조회 연결
 * (14 지난 상세 usedPassName·11 refundUses)을 본다.
 */
class AdminPassIntegrationTest extends HoldPassSupport {

	/**
	 * 46: 시작 전 확정·대기 전부를 revoke 원인으로 정리(대기 expired, 확정 cancelled·원래 P 복구 system·booking_cancelled),
	 * 비운 자리는 다음 대기자 승격, 진행 중 홀딩은 D 까지 조기 종료(원장 전후 종료일 같음), revoke 원장·pass_changed 한 건.
	 * 다시 회수는 STATE_CHANGED, 회수권의 19·47·48·50 은 PASS_REVOKED.
	 */
	@Test
	void revokeCleansFutureBookingsAndHolds() throws Exception {
		Gym gym = newGym("adm-a");
		Member n = registered(gym);
		Member o = registered(gym);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		UUID po = holdPass(gym, o);
		UUID l2 = classOn(gym, d.plusDays(2), 1, 3);
		UUID l3 = classOn(gym, d.plusDays(3), 1, 3);
		UUID mine = bookOk(n, l2, p);
		UUID wo = waitOk(o, l2, po);
		bookOk(o, l3, po);
		UUID wn = waitOk(n, l3, p);
		UUID h = holdOk(n, p, d, d.plusDays(1));
		String endBefore = passState(p).split(",")[0];

		UUID r = UUID.randomUUID();
		Reply rv = revokePass(gym.admin(), gym.center(), p, r);
		ok(rv);
		assertThat(rv.data().path("passId").asString()).isEqualTo(p.toString());
		assertThat(passState(p)).isEqualTo(endBefore + ",9,1,10,10,true");
		assertThat(holdState(h)).isEqualTo(d + ",ended,system");
		assertThat(closeOf(mine)).isEqualTo("cancelled/revoke");
		assertThat(closeOf(wn)).isEqualTo("expired/revoke");
		assertThat(bookingStatus(wo)).isEqualTo("confirmed");
		assertThat(ledgerOf(p)).isEqualTo(String.join(",",
				"debit:member:0/-1/0/0:>",
				"hold:member:0/0/-2/-1:" + d.plusDays(30) + ">" + d.plusDays(32),
				"revoke:admin:0/0/0/0:>",
				"hold_end:system:0/0/1/0:" + endBefore + ">" + endBefore,
				"refund:system:0/1/0/0:>"));
		assertThat(remaining(p)).isEqualTo(10);
		assertThat(passChanged(p)).isEqualTo(1);
		assertThat(text("select body from app.notifications where pass_id = ? and kind = 'pass_changed'", p))
			.contains("회수").contains("예약 취소 1건").contains("대기 종료 1건").contains("유지 예약 0건·유지 대기 0건");
		assertThat(count("select count(*) from app.notifications where kind = 'booking_cancelled' and class_id = ?", l2))
			.isEqualTo(1);
		assertThat(count("select count(*) from app.notifications where kind = 'promoted' and class_id = ?", l2))
			.isEqualTo(1);

		// 같은 R 재전송은 저장된 결과, 새 R 은 STATE_CHANGED
		ok(revokePass(gym.admin(), gym.center(), p, r));
		assertFailure(revokePass(gym.admin(), gym.center(), p, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(changeEnd(gym.admin(), gym.center(), p, d.plusDays(40), UUID.randomUUID()), 409, "PASS_REVOKED");
		assertFailure(adjustUses(gym.admin(), gym.center(), p, 1, "정정", UUID.randomUUID()), 409, "PASS_REVOKED");
		assertFailure(createHold(n.token(), p, d.plusDays(5), d.plusDays(5), UUID.randomUUID()), 409, "PASS_REVOKED");
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), classOn(gym, d.plusDays(4), 3, null), p,
				UUID.randomUUID()), 409, "PASS_REVOKED");
		assertFailure(adminCancelHold(gym.admin(), gym.center(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(ledgerOf(p).split(",")).hasSize(5);
		assertHoldInvariants(gym.center());
	}

	/**
	 * 46 의 조회 연결: 이미 시작한 확정은 회수 뒤에도 남고(시작한 예약은 유지), 14 지난 상세의 usedPassName 은 회수권 이름을
	 * past_pass_name 으로 보이며 selectedPassId 는 NULL(06 14 행). 11 미리보기의 refundUses 에는 회수권 건이 없다(시작 전 건이
	 * 회수 때 모두 정리됨).
	 */
	@Test
	void revokedPassNameStillShownForPastBooking() throws Exception {
		Gym gym = newGym("adm-b");
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		UUID keep = holdPass(gym, n);
		UUID soon = newClass(gym, Duration.ofMinutes(70), 3, null);
		UUID past = bookOk(n, soon, p);
		UUID later = classOn(gym, today().plusDays(3), 3, null);
		bookOk(n, later, keep);
		this.clock.advance(Duration.ofMinutes(80));
		n = fresh(n);
		Admin admin = fresh(gym.admin());
		ok(revokePass(admin, gym.center(), p, UUID.randomUUID()));
		assertThat(bookingStatus(past)).isEqualTo("confirmed");
		Reply detail = detail(n.token(), soon);
		ok(detail);
		assertThat(detail.data().path("usedPassName").asString()).isEqualTo("시험 수강권");
		assertThat(detail.data().path("selectedPassId").isNull()).as(detail.body().toString()).isTrue();
		Reply preview = call("GET", "/api/v1/centers/" + gym.center() + "/disconnect-preview", n.token(), null);
		ok(preview);
		assertThat(preview.data().path("refundUses").asInt()).isEqualTo(1);
		assertThat(preview.data().path("cancelCount").asInt()).isEqualTo(1);
		// 다른 회원은 이 B 의 이름을 받지 못한다(본인 확정 관계만)
		Member o = registered(new Gym(gym.center(), admin, gym.classType()));
		Reply other = detail(o.token(), soon);
		ok(other);
		assertThat(other.data().path("usedPassName").isNull()).isTrue();
		assertHoldInvariants(gym.center());
	}

	/**
	 * 47: 연장은 홀딩 유지·change_end 만, 단축은 예정 홀딩 system 취소(전후 종료일 같음) → change_end → 새 종료일 밖 예정 건
	 * shorten 정리, 오늘 전 단축·시작일 전·다섯 자리 연도는 INVALID_INPUT(효과 0), 9999-12-31 은 허용. pass_changed 는 처리마다 한 건.
	 */
	@Test
	void changeEndExtendsOrShortens() throws Exception {
		Gym gym = newGym("adm-c");
		Member n = registered(gym);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		LocalDate end = d.plusDays(30);
		UUID h = holdOk(n, p, d.plusDays(8), d.plusDays(9));
		ok(changeEnd(gym.admin(), gym.center(), p, end.plusDays(10), UUID.randomUUID()));
		assertThat(passState(p)).isEqualTo(end.plusDays(10) + ",8,1,10,10,false");
		assertThat(holdState(h)).endsWith(",open,-");
		assertThat(ledgerOf(p)).endsWith(",change_end:admin:0/0/0/0:" + end.plusDays(2) + ">" + end.plusDays(10));

		UUID l3 = classOn(gym, d.plusDays(3), 3, null);
		UUID l5 = classOn(gym, d.plusDays(5), 3, null);
		UUID b3 = bookOk(n, l3, p);
		UUID b5 = bookOk(n, l5, p);
		assertFailure(changeEnd(gym.admin(), gym.center(), p, d.minusDays(1), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(changeEnd(gym.admin(), gym.center(), p, "+10000-01-01", UUID.randomUUID()), 400, "INVALID_INPUT");
		assertThat(passState(p)).isEqualTo(end.plusDays(10) + ",8,1,8,10,false");
		ok(changeEnd(gym.admin(), gym.center(), p, d.plusDays(4), UUID.randomUUID()));
		assertThat(passState(p)).isEqualTo(d.plusDays(4) + ",10,2,9,10,false");
		assertThat(holdState(h)).endsWith(",cancelled,system");
		assertThat(closeOf(b3)).isEqualTo("confirmed/-");
		assertThat(closeOf(b5)).isEqualTo("cancelled/shorten");
		assertThat(ledgerOf(p)).endsWith(String.join(",",
				"hold_cancel:system:0/0/2/1:" + end.plusDays(10) + ">" + end.plusDays(10),
				"change_end:admin:0/0/0/0:" + end.plusDays(10) + ">" + d.plusDays(4),
				"refund:system:0/1/0/0:>"));
		assertThat(passChanged(p)).isEqualTo(2);
		assertThat(text("""
				select string_agg(body, ' | ') from app.notifications where pass_id = ? and kind = 'pass_changed'""", p))
			.contains("예약 취소 1건").contains("유지 예약 1건·유지 대기 0건");

		// 같은 날짜는 효과가 없어 change_end(전후 같음)만 남고 pass_changed 는 보내지 않는다(M3)
		ok(changeEnd(gym.admin(), gym.center(), p, d.plusDays(4), UUID.randomUUID()));
		assertThat(ledgerOf(p)).endsWith(",change_end:admin:0/0/0/0:" + d.plusDays(4) + ">" + d.plusDays(4));
		assertThat(passChanged(p)).isEqualTo(2);

		UUID future = passWith(gym, n, "count", 3, null, d.plusDays(10), d.plusDays(20), 0, 0);
		assertFailure(changeEnd(gym.admin(), gym.center(), future, d.plusDays(9), UUID.randomUUID()), 400,
				"INVALID_INPUT");
		ok(changeEnd(gym.admin(), gym.center(), future, LocalDate.of(9999, 12, 31), UUID.randomUUID()));
		assertThat(passState(future)).startsWith("9999-12-31,");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 48: 전체·잔여를 같이 바꾸고 adjust(A·note) 원장·소진 재판정·pass_changed, 기존 예약 유지. 0·공백 사유·결과 음수·무제한은
	 * INVALID_INPUT. 같은 R 재전송은 효과 1, X8 은 DONE {passId}.
	 */
	@Test
	void adjustUsesChangesTotalAndRemaining() throws Exception {
		Gym gym = newGym("adm-d");
		Member n = registered(gym);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		UUID b = bookOk(n, classOn(gym, d.plusDays(2), 3, null), p);
		UUID r = UUID.randomUUID();
		ok(adjustUses(gym.admin(), gym.center(), p, 2, "보상 2회", r));
		ok(adjustUses(gym.admin(), gym.center(), p, 2, "보상 2회", r));
		assertThat(passState(p)).endsWith(",11,12,false");
		assertThat(text("select note from app.pass_ledger where pass_id = ? and kind = 'adjust'", p)).isEqualTo("보상 2회");
		assertThat(count("select count(*) from app.pass_ledger where pass_id = ? and kind = 'adjust'", p)).isEqualTo(1);
		assertFailure(adjustUses(gym.admin(), gym.center(), p, 3, "보상 2회", r), 409, "REQUEST_CONFLICT");
		JsonNode x = x8(gym.admin().token(), "adjust_uses", r, gym.center(),
				Map.of("passId", p.toString(), "delta", 2, "note", "보상 2회")).data();
		assertThat(x.path("result").path("passId").asString()).as(x.toString()).isEqualTo(p.toString());

		assertFailure(adjustUses(gym.admin(), gym.center(), p, 0, "x", UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(adjustUses(gym.admin(), gym.center(), p, -1, "  ", UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(adjustUses(gym.admin(), gym.center(), p, -12, "x", UUID.randomUUID()), 400, "INVALID_INPUT");
		ok(adjustUses(gym.admin(), gym.center(), p, -11, "정정", UUID.randomUUID()));
		assertThat(passState(p)).endsWith(",0,1,false");
		assertThat(bookingStatus(b)).isEqualTo("confirmed");
		// 미래 확정이 남아 있으면 소진이 아니다
		assertThat(text("select exhausted_on::text from app.passes where id = ?", p)).isNull();
		ok(cancelBooking(n.token(), b, UUID.randomUUID()));
		ok(adjustUses(gym.admin(), gym.center(), p, -1, "정정", UUID.randomUUID()));
		assertThat(text("select exhausted_on::text from app.passes where id = ?", p)).isNotNull();
		assertThat(passChanged(p)).isEqualTo(3);

		UUID u = passWith(gym, n, "unlimited", null, null, d, d.plusDays(5), 0, 0);
		assertFailure(adjustUses(gym.admin(), gym.center(), u, 1, "x", UUID.randomUUID()), 400, "INVALID_INPUT");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 49: 예정·진행 모두 전액 복구(h일·1회, 종료일 −h)·hold_cancel(admin·A)·새 종료일 밖 예정 건 hold_cancel 정리·pass_changed.
	 * 이미 취소·종료·끝난 홀딩은 STATE_CHANGED, 다른 센터의 H 는 ACCESS_DENIED.
	 */
	@Test
	void adminCancelHoldRestoresAndCleans() throws Exception {
		Gym gym = newGym("adm-e");
		Gym other = newGym("adm-e2");
		Member n = registered(gym);
		LocalDate d = today();
		UUID p = passWith(gym, n, "count", 5, null, d, d.plusDays(3), 5, 2);
		UUID h = holdOk(n, p, d, d.plusDays(1));
		UUID l5 = classOn(gym, d.plusDays(5), 3, null);
		UUID b5 = bookOk(n, l5, p);
		assertFailure(adminCancelHold(other.admin(), other.center(), h, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(adminCancelHold(other.admin(), gym.center(), h, UUID.randomUUID()), 403, "ACCESS_DENIED");
		UUID r = UUID.randomUUID();
		Reply x = adminCancelHold(gym.admin(), gym.center(), h, r);
		ok(x);
		assertThat(x.data().path("holdId").asString()).isEqualTo(h.toString());
		assertThat(passState(p)).isEqualTo(d.plusDays(3) + ",5,2,5,5,false");
		assertThat(holdState(h)).endsWith(",cancelled,admin");
		assertThat(text("select admin_id::text from app.pass_holds where id = ?", h))
			.isEqualTo(gym.admin().adminId().toString());
		assertThat(closeOf(b5)).isEqualTo("cancelled/hold_cancel");
		assertThat(ledgerOf(p)).contains("hold_cancel:admin:0/0/2/1:" + d.plusDays(5) + ">" + d.plusDays(3));
		assertThat(passChanged(p)).isEqualTo(1);
		assertFailure(adminCancelHold(gym.admin(), gym.center(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		JsonNode res = x8(gym.admin().token(), "admin_cancel_hold", r, gym.center(), Map.of("holdId", h.toString()))
			.data();
		assertThat(res.path("result").path("holdId").asString()).isEqualTo(h.toString());

		// 끝난 홀딩(effective_end < D)과 회원이 조기 종료한 홀딩
		UUID q = passWith(gym, n, "count", 5, null, d, d.plusDays(20), 5, 2);
		UUID ended = holdOk(n, q, d, d.plusDays(2));
		ok(endHold(n.token(), ended, UUID.randomUUID()));
		assertFailure(adminCancelHold(gym.admin(), gym.center(), ended, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 검증 지적 B1(1): 오늘 하루짜리 홀딩(D~D)은 46 회수 때 진행 중으로 D 까지 조기 종료된다(hold_end system 0일·0회, 전후
	 * 종료일 같음). 이어 49 는 STATE_CHANGED 이고 종료일·홀딩·원장·pass_changed 건수가 그대로다(사용자 결정 2026-12-21).
	 */
	@Test
	void adminCancelHoldAfterRevokeOfTodayHoldIsStateChanged() throws Exception {
		Gym gym = newGym("adm-g");
		Member n = registered(gym);
		LocalDate d = today();
		UUID p = passWith(gym, n, "count", 5, null, d, d.plusDays(30), 5, 2);
		UUID h = holdOk(n, p, d, d);
		LocalDate end = d.plusDays(31);
		ok(revokePass(gym.admin(), gym.center(), p, UUID.randomUUID()));
		assertThat(holdState(h)).isEqualTo(d + ",ended,system");
		assertThat(passState(p)).isEqualTo(end + ",4,1,5,5,true");
		assertThat(ledgerOf(p)).endsWith(",revoke:admin:0/0/0/0:>,hold_end:system:0/0/0/0:" + end + ">" + end);
		String ledger = ledgerOf(p);
		assertThat(passChanged(p)).isEqualTo(1);

		assertFailure(adminCancelHold(gym.admin(), gym.center(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(passState(p)).isEqualTo(end + ",4,1,5,5,true");
		assertThat(holdState(h)).isEqualTo(d + ",ended,system");
		assertThat(ledgerOf(p)).isEqualTo(ledger);
		assertThat(passChanged(p)).isEqualTo(1);
		// 회원 21·20 도 회수권이면 PASS_REVOKED
		assertFailure(endHold(n.token(), h, UUID.randomUUID()), 409, "PASS_REVOKED");
		assertFailure(cancelHold(n.token(), h, UUID.randomUUID()), 409, "PASS_REVOKED");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 검증 지적 B1(2): 오늘 시작한 권의 오늘 하루짜리 홀딩(D~D)은 47 로 종료일을 오늘로 줄이면 D 까지 조기 종료된다. 이어 49 는
	 * 500 이 아니라 STATE_CHANGED 이고(종료일 D − 1 < 시작일이 되는 경로가 없음) 회원 21 도 STATE_CHANGED 다.
	 */
	@Test
	void adminCancelHoldAfterShortenToTodayIsStateChanged() throws Exception {
		Gym gym = newGym("adm-h");
		Member n = registered(gym);
		LocalDate d = today();
		UUID p = passWith(gym, n, "count", 5, null, d, d.plusDays(30), 5, 2);
		UUID h = holdOk(n, p, d, d);
		ok(changeEnd(gym.admin(), gym.center(), p, d, UUID.randomUUID()));
		assertThat(holdState(h)).isEqualTo(d + ",ended,system");
		assertThat(passState(p)).isEqualTo(d + ",4,1,5,5,false");
		assertThat(ledgerOf(p)).endsWith(String.join(",",
				"hold_end:system:0/0/0/0:" + d.plusDays(31) + ">" + d.plusDays(31),
				"change_end:admin:0/0/0/0:" + d.plusDays(31) + ">" + d));
		String ledger = ledgerOf(p);
		assertThat(passChanged(p)).isEqualTo(1);

		Reply x = adminCancelHold(gym.admin(), gym.center(), h, UUID.randomUUID());
		assertFailure(x, 409, "STATE_CHANGED");
		assertFailure(endHold(n.token(), h, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(passState(p)).isEqualTo(d + ",4,1,5,5,false");
		assertThat(holdState(h)).isEqualTo(d + ",ended,system");
		assertThat(ledgerOf(p)).isEqualTo(ledger);
		assertThat(passChanged(p)).isEqualTo(1);
		assertHoldInvariants(gym.center());
	}

	/** 권한: 회원 토큰은 관리자 경로 ACCESS_DENIED, 다른 센터 관리자·없는 P 도 ACCESS_DENIED(효과 0). */
	@Test
	void adminPassPermissions() throws Exception {
		Gym gym = newGym("adm-f");
		Gym other = newGym("adm-f2");
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		String before = passState(p);
		assertFailure(post(adminBase(gym.center()) + "/passes/" + p + "/revoke", n.token(),
				Map.of("requestId", UUID.randomUUID().toString())), 403, "ACCESS_DENIED");
		assertFailure(revokePass(other.admin(), gym.center(), p, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(revokePass(other.admin(), other.center(), p, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(changeEnd(other.admin(), other.center(), p, today().plusDays(40), UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(adjustUses(other.admin(), other.center(), p, 1, "x", UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(revokePass(gym.admin(), gym.center(), UUID.randomUUID(), UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(post(adminBase(gym.center()) + "/passes/" + p + "/use-adjustments", gym.admin().token(),
				Map.of("delta", 1, "note", "x")), 400, "INVALID_INPUT");
		assertThat(passState(p)).isEqualTo(before);
		// 회수된 관리자 A 는 ACCESS_DENIED, X8 도 현재 유효 A 만
		UUID r = UUID.randomUUID();
		ok(adjustUses(gym.admin(), gym.center(), p, 1, "x", r));
		revokeAdmin(gym.center(), gym.admin().adminId());
		assertFailure(adjustUses(gym.admin(), gym.center(), p, 1, "x", UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(x8(gym.admin().token(), "adjust_uses", r, gym.center(),
				Map.of("passId", p.toString(), "delta", 1, "note", "x")), 403, "ACCESS_DENIED");
		assertHoldInvariants(gym.center());
	}

	// ---------------------------------------------------------------- 역할·권한 기준

	/**
	 * V10 새 역할·소유자·EXECUTE: gym_past_pass 는 로그인·상속·RLS 우회가 없고, 새 core 함수는 gym_command_exec 소유
	 * INVOKER 로 gym_app·public 에 열리지 않으며, notify_pass_changed 는 gym_notify 소유 DEFINER 로 gym_command_exec 에만,
	 * past_pass_name 은 gym_past_pass 소유 DEFINER 로 gym_booking_read 에만 열린다. 이 파일이 켠 SET·CREATE 는 남지 않는다.
	 */
	@Test
	void v10FunctionsAreOwnedAndExposedAsPlanned() throws Exception {
		assertThat(text("""
				select rolname || ':' || rolcanlogin || rolinherit || rolbypassrls from pg_roles
				 where rolname = 'gym_past_pass'""")).isEqualTo("gym_past_pass:falsefalsefalse");
		assertThat(text("""
				select string_agg(f || ':' || pg_get_userbyid(p.proowner) || ':' || p.prosecdef || ':'
				                  || has_function_privilege('gym_app', p.oid, 'EXECUTE')
				                  || has_function_privilege('public', p.oid, 'EXECUTE')
				                  || has_function_privilege('gym_command_exec', p.oid, 'EXECUTE')
				                  || has_function_privilege('gym_booking_read', p.oid, 'EXECUTE'), ',' order by f collate "C")
				  from unnest(array['core.notify_pass_changed(uuid,uuid,uuid,uuid,text)',
				                    'private.past_pass_name(timestamptz,uuid)',
				                    'core.revoke_pass(uuid,uuid,timestamptz,jsonb)',
				                    'core.admin_book(uuid,uuid,timestamptz,jsonb)',
				                    'core.create_hold(uuid,uuid,timestamptz,jsonb)',
				                    'core.close_pass_bookings(uuid,uuid,date,text,timestamptz)']) f
				  join pg_proc p on p.oid = f::regprocedure""")).isEqualTo(String.join(",",
				"core.admin_book(uuid,uuid,timestamptz,jsonb):gym_command_exec:false:falsefalsetruefalse",
				"core.close_pass_bookings(uuid,uuid,date,text,timestamptz):gym_command_exec:false:falsefalsetruefalse",
				"core.create_hold(uuid,uuid,timestamptz,jsonb):gym_command_exec:false:falsefalsetruefalse",
				"core.notify_pass_changed(uuid,uuid,uuid,uuid,text):gym_notify:true:falsefalsetruefalse",
				"core.revoke_pass(uuid,uuid,timestamptz,jsonb):gym_command_exec:false:falsefalsetruefalse",
				"private.past_pass_name(timestamptz,uuid):gym_past_pass:true:falsefalsefalsetrue"));
		// 새 core 함수 어느 것도 앱·public 에 열리지 않는다
		assertThat(count("""
				select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
				 where n.nspname = 'core' and (has_function_privilege('gym_app', p.oid, 'EXECUTE')
				    or has_function_privilege('public', p.oid, 'EXECUTE'))""")).isZero();
		// gym_past_pass 는 쓰기 권한이 없고 읽는 열도 이름·회수 시각·식별자뿐이다
		assertThat(text("""
				select has_table_privilege('gym_past_pass', 'app.passes', 'UPDATE')::text
				       || has_table_privilege('gym_past_pass', 'app.bookings', 'UPDATE')
				       || has_column_privilege('gym_past_pass', 'app.passes', 'remaining_uses', 'SELECT')
				       || has_column_privilege('gym_past_pass', 'app.passes', 'name', 'SELECT')""")).isEqualTo("falsefalsefalsetrue");
		assertThat(count("""
				select count(*) from pg_auth_members m
				 where pg_get_userbyid(m.roleid) like 'gym\\_%' and (m.inherit_option or m.set_option)""")).isZero();
		assertThat(count("""
				select count(*) from pg_namespace n
				 where n.nspname in ('core', 'private') and (has_schema_privilege('gym_past_pass', n.oid, 'CREATE')
				   or has_schema_privilege('gym_command_exec', n.oid, 'CREATE')
				   or has_schema_privilege('gym_notify', n.oid, 'CREATE'))""")).isZero();
	}

}
