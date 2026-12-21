package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import tools.jackson.databind.JsonNode;

/**
 * V10 홀딩(19~21)·수강권 변경(46~49)·대리 처리(50~52) 시험의 공통 부분. 모두 HTTP 경로로 부르고, 효과는 배포 계정 연결로
 * 14·16·17·18·19·21 을 직접 읽어 대조한다. 날짜는 시험 시계의 한국 날짜(today())에서 정한다.
 */
abstract class HoldPassSupport extends BookingIntegrationTestSupport {

	// ---------------------------------------------------------------- 발급·수업

	/** 홀딩 한도가 있는 권. kind 가 unlimited 면 uses 는 무시한다. */
	UUID passWith(Gym gym, Member member, String kind, Integer uses, Integer cancelLimit, LocalDate start,
			LocalDate end, int holdDays, int holdCount) throws Exception {
		Map<String, Object> body = passBody(member.centerMemberId(), kind, "count".equals(kind) ? uses : null,
				cancelLimit, start, end, List.of(gym.classType()));
		body.put("holdDaysLimit", holdDays);
		body.put("holdCountLimit", holdCount);
		Reply r = issuePass(gym.admin(), gym.center(), body);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("passId").asString());
	}

	/** 오늘부터 30일, 10회, 홀딩 10일·2회. */
	UUID holdPass(Gym gym, Member member) throws Exception {
		return passWith(gym, member, "count", 10, null, today(), today().plusDays(30), 10, 2);
	}

	/**
	 * 같은 계정·세션으로 새 회원 접근 토큰을 만든다(접근 토큰 15분. 시계를 앞당긴 뒤에도 같은 S 로 이어 부르기 위함).
	 */
	Member fresh(Member m) {
		JsonNode claims = this.objectMapper.readTree(new String(
				Base64.getUrlDecoder().decode(m.token().split("\\.")[1]), StandardCharsets.UTF_8));
		return new Member(this.tokens.issueAccessToken(UUID.fromString(claims.path("sub").asString()),
				UUID.fromString(claims.path(TokenService.SESSION_CLAIM).asString()), TokenService.AUDIENCE_MEMBER).value(),
				m.centerMemberId());
	}

	/** 관리자 토큰 재발급. */
	Admin fresh(Admin a) {
		return new Admin(a.accountId(), a.sessionId(), a.adminId(),
				this.tokens.issueAccessToken(a.accountId(), a.sessionId(), TokenService.AUDIENCE_ADMIN).value());
	}

	static Instant kst(LocalDate day, int hour, int minute) {
		return day.atTime(hour, minute).atZone(SEOUL).toInstant();
	}

	/** day 의 10:00(한국) 시작 50분 수업. */
	UUID classOn(Gym gym, LocalDate day, int capacity, Integer waitCapacity) throws Exception {
		Instant start = kst(day, 10, 0);
		return newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), capacity, waitCapacity, true);
	}

	// ---------------------------------------------------------------- 회원 19~21

	Reply createHold(String token, UUID passId, Object startsOn, Object requestedEnd, UUID requestId) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("startsOn", String.valueOf(startsOn));
		body.put("requestedEnd", String.valueOf(requestedEnd));
		body.put("requestId", requestId.toString());
		return post("/api/v1/passes/" + passId + "/holds", token, body);
	}

	UUID holdOk(Member member, UUID passId, LocalDate start, LocalDate end) throws Exception {
		Reply r = createHold(member.token(), passId, start, end, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("holdId").asString());
	}

	Reply cancelHold(String token, UUID holdId, UUID requestId) throws Exception {
		return post("/api/v1/holds/" + holdId + "/cancel", token, Map.of("requestId", requestId.toString()));
	}

	Reply endHold(String token, UUID holdId, UUID requestId) throws Exception {
		return post("/api/v1/holds/" + holdId + "/end", token, Map.of("requestId", requestId.toString()));
	}

	// ---------------------------------------------------------------- 관리자 46~52

	String adminBase(UUID center) {
		return "/api/v1/admin/centers/" + center;
	}

	Reply revokePass(Admin admin, UUID center, UUID passId, UUID requestId) throws Exception {
		return post(adminBase(center) + "/passes/" + passId + "/revoke", admin.token(),
				Map.of("requestId", requestId.toString()));
	}

	Reply changeEnd(Admin admin, UUID center, UUID passId, Object endsOn, UUID requestId) throws Exception {
		return call("PUT", adminBase(center) + "/passes/" + passId + "/end-date", admin.token(),
				Map.of("endsOn", String.valueOf(endsOn), "requestId", requestId.toString()));
	}

	Reply adjustUses(Admin admin, UUID center, UUID passId, int delta, String note, UUID requestId) throws Exception {
		return post(adminBase(center) + "/passes/" + passId + "/use-adjustments", admin.token(),
				Map.of("delta", delta, "note", note, "requestId", requestId.toString()));
	}

	Reply adminCancelHold(Admin admin, UUID center, UUID holdId, UUID requestId) throws Exception {
		return post(adminBase(center) + "/holds/" + holdId + "/cancel", admin.token(),
				Map.of("requestId", requestId.toString()));
	}

	Reply adminBook(Admin admin, UUID center, UUID centerMember, UUID classId, UUID passId, UUID requestId)
			throws Exception {
		return post(adminBase(center) + "/bookings", admin.token(), Map.of("centerMemberId", centerMember.toString(),
				"classId", classId.toString(), "passId", passId.toString(), "requestId", requestId.toString()));
	}

	Reply adminCancelBooking(Admin admin, UUID center, UUID bookingId, String note, UUID requestId) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("note", note);
		body.put("requestId", requestId.toString());
		return post(adminBase(center) + "/bookings/" + bookingId + "/cancel", admin.token(), body);
	}

	Reply adminCancelWait(Admin admin, UUID center, UUID bookingId, UUID requestId) throws Exception {
		return post(adminBase(center) + "/waitlist/" + bookingId + "/cancel", admin.token(),
				Map.of("requestId", requestId.toString()));
	}

	Reply x8(String token, String operation, UUID requestId, UUID center, Map<String, Object> input) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("operation", operation);
		body.put("requestId", requestId.toString());
		body.put("centerId", (center == null) ? null : center.toString());
		body.put("input", input);
		return post("/api/v1/command-results/query", token, body);
	}

	static void ok(Reply r) {
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- DB 대조

	/** 종료일,홀딩 일수 잔여,홀딩 횟수 잔여,잔여 횟수(무제한 -),전체 횟수(무제한 -),회수 여부. */
	static String passState(UUID passId) throws Exception {
		return text("""
				select ends_on || ',' || hold_days_left || ',' || holds_left || ',' || coalesce(remaining_uses::text, '-')
				       || ',' || coalesce(total_uses::text, '-') || ',' || (revoked_at is not null)
				  from app.passes where id = ?""", passId);
	}

	/** effective_end,상태(cancelled/ended/open),ended_by. */
	static String holdState(UUID holdId) throws Exception {
		return text("""
				select effective_end || ',' || case when cancelled_at is not null then 'cancelled'
				                                    when ended_early_at is not null then 'ended' else 'open' end
				       || ',' || coalesce(ended_by, '-')
				  from app.pass_holds where id = ?""", holdId);
	}

	/** 원장 항목(entry_no 순): 종류:처리자:전체/잔여/홀딩일/홀딩횟수:전→후 종료일. issue 는 뺀다. */
	static String ledgerOf(UUID passId) throws Exception {
		return text("""
				select coalesce(string_agg(kind || ':' || actor_kind || ':' || total_delta || '/' || uses_delta || '/'
				                           || hold_days_delta || '/' || holds_delta || ':' || coalesce(old_end::text, '')
				                           || '>' || coalesce(new_end::text, ''), ',' order by entry_no), '')
				  from app.pass_ledger where pass_id = ? and kind <> 'issue'""", passId);
	}

	static String closeOf(UUID bookingId) throws Exception {
		return text("select status || '/' || coalesce(close_reason, '-') from app.bookings where id = ?", bookingId);
	}

	static long passChanged(UUID passId) throws Exception {
		return count("select count(*) from app.notifications where pass_id = ? and kind = 'pass_changed'", passId);
	}

	/**
	 * 이 단계의 불변식(05 10장 N0 에서 관리자 대리 확정을 따로 세는 형태): 26 0건, 권마다 발급 + 원장 합 = 현재 값(전체·잔여·
	 * 취소·홀딩 일수·홀딩 횟수), 예약당 debit·refund·cancel_use 각 최대 1, 회원·자동 확정 ≤ 정원, 회수권의 시작 전 유효 예약 0,
	 * 홀딩 구간의 확정·대기 0, 같은 권의 미종료 미래 홀딩 최대 1.
	 */
	static void assertHoldInvariants(UUID center) throws Exception {
		assertThat(count("select count(*) from private.pending_commands")).as("26 커밋 0").isZero();
		assertThat(count("""
				select count(*) from app.passes p where p.center_id = ? and (
				  coalesce(p.total_uses, 0) <> (select sum(g.total_delta) from app.pass_ledger g where g.pass_id = p.id)
				  or coalesce(p.remaining_uses, 0) <> (select sum(g.uses_delta) from app.pass_ledger g where g.pass_id = p.id)
				  or coalesce(p.cancels_left, 0) <> (select sum(g.cancels_delta) from app.pass_ledger g where g.pass_id = p.id)
				  or p.hold_days_left <> (select sum(g.hold_days_delta) from app.pass_ledger g where g.pass_id = p.id)
				  or p.holds_left <> (select sum(g.holds_delta) from app.pass_ledger g where g.pass_id = p.id))""", center))
			.as("권 현재 값과 원장 합").isZero();
		assertThat(count("""
				select count(*) from (select booking_id, kind from app.pass_ledger
				 where center_id = ? and booking_id is not null group by booking_id, kind having count(*) > 1) z""", center))
			.as("예약당 종류별 원장 1").isZero();
		assertThat(count("""
				select count(*) from app.classes l where l.center_id = ?
				   and (select count(*) from app.bookings b where b.class_id = l.id and b.status = 'confirmed'
				          and b.confirmed_via <> 'admin') > l.capacity""", center)).as("정원 초과").isZero();
		assertThat(count("""
				select count(*) from app.bookings b join app.passes p on p.id = b.pass_id
				  join app.classes l on l.id = b.class_id
				 where b.center_id = ? and p.revoked_at is not null and b.status in ('confirmed', 'waiting')
				   and l.starts_at > p.revoked_at""", center)).as("회수권의 시작 전 유효 예약").isZero();
		assertThat(count("""
				select count(*) from app.bookings b join app.classes l on l.id = b.class_id
				  join app.pass_holds h on h.pass_id = b.pass_id and h.cancelled_at is null
				 where b.center_id = ? and b.status in ('confirmed', 'waiting') and b.confirmed_via is distinct from 'admin'
				   and (l.starts_at at time zone 'Asia/Seoul')::date between h.starts_on and h.effective_end
				   and h.created_at > b.created_at""", center)).as("홀딩 구간의 예약").isZero();
	}

}
