package com.gymapp.auth;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

/**
 * V2·V3·V16 인증 진입 함수 호출. 인증 표 31~36 는 이 함수들로만 읽고 쓴다(05 3장, gym_app 에 표 권한 없음).
 * 인증 표에는 JPA 엔티티를 두지 않는다(결정 D2, 사용자 결정 2026-12-20). 메서드 하나가 한 거래다. 비밀번호 해시
 * 계산은 거래 밖(서비스)에서 한다.
 */
@Repository
public class AuthRepository {

	private final ActorTransactions tx;

	public AuthRepository(ActorTransactions tx) {
		this.tx = tx;
	}

	public record OtpIssueResult(String result, Integer retryAfterSeconds) {
	}

	public record OtpVerifyResult(String result, UUID accountId, UUID sessionId, Instant sessionExpiresAt) {
	}

	public record PasswordCandidate(UUID accountId, String passwordHash, Instant passwordChangedAt) {
	}

	public record OpenedSession(UUID accountId, UUID sessionId, Instant sessionExpiresAt) {
	}

	public record SessionPassword(UUID accountId, UUID sessionId, String passwordHash, Instant passwordChangedAt,
			String otpPurpose, Instant otpVerifiedAt, Instant passwordVerifiedAt) {
	}

	/** 비밀번호 실패 확정 결과. result: failed / locked(retryAfterSeconds 동반). */
	public record FailureGate(String result, Integer retryAfterSeconds) {

		public boolean locked() {
			return "locked".equals(this.result);
		}

	}

	/**
	 * 비밀번호 비교 전 시도 예약 결과. result: ok(attemptId 동반) / locked(retryAfterSeconds 동반, 기록 없음).
	 * 예약은 비교 결과가 정해지기 전에도 실패로 센다(35).
	 */
	public record AttemptReservation(String result, Integer retryAfterSeconds, UUID attemptId) {

		public boolean locked() {
			return "locked".equals(this.result);
		}

	}

	public record RotateResult(String result, UUID accountId, UUID sessionId, Instant sessionExpiresAt) {
	}

	public record PhoneStatus(Boolean registered, Integer retryAfterSeconds) {
	}

	public PhoneStatus phoneStatus(String phone, byte[] phoneHash, byte[] ipHash, Instant now, AuthProperties.Limits limits) {
		String sql = """
				select registered, retry_after_seconds from private.is_registered(
				  cast(:phone as text), cast(:phoneHash as bytea), cast(:ipHash as bytea), cast(:now as timestamptz),
				  cast(:phoneWindow as integer), cast(:phoneWindowMax as integer),
				  cast(:ipWindow as integer), cast(:ipWindowMax as integer),
				  cast(:globalWindow as integer), cast(:globalWindowMax as integer),
				  cast(:phoneDailyMax as integer), cast(:globalDailyMax as integer))""";
		return this.tx.anonymous(jdbc -> withLimits(jdbc.sql(sql), limits)
			.param("phone", phone)
			.param("phoneHash", phoneHash)
			.param("ipHash", ipHash)
			.param("now", odt(now))
			.query((rs, n) -> new PhoneStatus((Boolean) rs.getObject("registered"),
					(Integer) rs.getObject("retry_after_seconds")))
			.single());
	}

	public OtpIssueResult issueOtp(DbActor actorOrNull, String phone, OtpPurpose purpose, byte[] codeHash,
			byte[] ipHash, Instant now, AuthProperties.Otp otp) {
		AuthProperties.Limits l = otp.limits();
		String sql = """
				select result, retry_after_seconds from private.auth_issue_otp(
				  cast(:phone as text), cast(:purpose as text), cast(:codeHash as bytea), cast(:ipHash as bytea),
				  cast(:now as timestamptz), cast(:ttl as integer), cast(:resend as integer),
				  cast(:phoneWindow as integer), cast(:phoneWindowMax as integer),
				  cast(:ipWindow as integer), cast(:ipWindowMax as integer),
				  cast(:globalWindow as integer), cast(:globalWindowMax as integer),
				  cast(:phoneDailyMax as integer), cast(:globalDailyMax as integer))""";
		Function<JdbcClient, OtpIssueResult> work = jdbc -> withLimits(jdbc.sql(sql), l)
			.param("phone", phone)
			.param("purpose", purpose.value())
			.param("codeHash", codeHash)
			.param("ipHash", ipHash)
			.param("now", odt(now))
			.param("ttl", seconds(otp.ttl()))
			.param("resend", seconds(otp.resendInterval()))
			.query((rs, n) -> new OtpIssueResult(rs.getString("result"), (Integer) rs.getObject("retry_after_seconds")))
			.single();
		return (actorOrNull == null) ? this.tx.anonymous(work) : this.tx.asActor(actorOrNull, work);
	}

	public OtpVerifyResult verifyOtp(String phone, OtpPurpose purpose, byte[] codeHash, Instant now, int maxAttempts,
			byte[] refreshHash, Duration sessionTtl) {
		return this.tx.anonymous(jdbc -> jdbc.sql("""
				select result, account_id, session_id, session_expires_at from private.auth_verify_otp(
				  cast(:phone as text), cast(:purpose as text), cast(:codeHash as bytea), cast(:now as timestamptz),
				  cast(:maxAttempts as integer), cast(:refreshHash as bytea), cast(:ttl as integer))""")
			.param("phone", phone)
			.param("purpose", purpose.value())
			.param("codeHash", codeHash)
			.param("now", odt(now))
			.param("maxAttempts", maxAttempts)
			.param("refreshHash", refreshHash)
			.param("ttl", seconds(sessionTtl))
			.query((rs, n) -> new OtpVerifyResult(rs.getString("result"), uuid(rs, "account_id"),
					uuid(rs, "session_id"), instant(rs, "session_expires_at")))
			.single());
	}

	public Optional<PasswordCandidate> passwordCandidate(String phone) {
		return this.tx.anonymous(jdbc -> jdbc.sql("""
				select account_id, password_hash, password_changed_at
				from private.auth_password_candidate(cast(:phone as text))""")
			.param("phone", phone)
			.query((rs, n) -> new PasswordCandidate(uuid(rs, "account_id"), rs.getString("password_hash"),
					instant(rs, "password_changed_at")))
			.optional());
	}

	/** A3 성공 확정: 예약을 지우고 세션을 연다. 예약이 없거나 비밀번호가 그사이 바뀌었으면 빈 값. */
	public Optional<OpenedSession> openPasswordSession(UUID attemptId, UUID accountId, Instant passwordChangedAt,
			byte[] refreshHash, Instant now, Duration sessionTtl) {
		return this.tx.anonymous(jdbc -> jdbc.sql("""
				select session_id, session_expires_at from private.auth_open_password_session(
				  cast(:attempt as uuid), cast(:account as uuid), cast(:changedAt as timestamptz),
				  cast(:refreshHash as bytea), cast(:now as timestamptz), cast(:ttl as integer))""")
			.param("attempt", attemptId)
			.param("account", accountId)
			.param("changedAt", odt(passwordChangedAt))
			.param("refreshHash", refreshHash)
			.param("now", odt(now))
			.param("ttl", seconds(sessionTtl))
			.query((rs, n) -> new OpenedSession(accountId, uuid(rs, "session_id"), instant(rs, "session_expires_at")))
			.optional());
	}

	/** 매 요청 세션 검사. 회원 세션이 없으면 GA001, 관리자 세션이 없거나 만료되면 삭제 커밋 후 null이다. */
	public AuthPrincipal currentSession(DbActor actor, String audience, Instant now) {
		if (TokenService.AUDIENCE_ADMIN.equals(audience)) {
			// 만료 시 빈 인증으로 커밋해야 같은 거래의 세션 삭제도 남는다.
			return this.tx.asActor(actor, jdbc -> jdbc.sql("select initial, qualification from private.admin_visit(?)")
				.param(odt(now)).query((rs, n) -> {
					if (rs.getObject("initial") == null) {
						return null;
					}
					UUID qualification = uuid(rs, "qualification");
					return new AuthPrincipal(actor.accountId(), actor.sessionId(), audience, "admin", null, null, null,
							rs.getBoolean("initial"), qualification, qualification == null ? null : UUID.randomUUID());
				}).optional().orElse(null));
		}
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select account_id, session_id, account_kind, otp_purpose, otp_verified_at, password_verified_at
				from private.auth_current_session(cast(:now as timestamptz), cast(:audience as text))""")
			.param("now", odt(now))
			.param("audience", audience)
			.query((rs, n) -> new AuthPrincipal(uuid(rs, "account_id"), uuid(rs, "session_id"), audience,
					rs.getString("account_kind"), rs.getString("otp_purpose"), instant(rs, "otp_verified_at"),
					instant(rs, "password_verified_at"), false, null, null))
			.single());
	}

	/**
	 * A3 1단계: 비밀번호 비교 전 잠금 판정과 시도 예약(한 짧은 거래, 번호 → IP advisory 잠금). phone 이 null 이면 IP별
	 * 제한만 본다.
	 */
	public AttemptReservation beginLoginAttempt(String phoneOrNull, byte[] ipHash, Instant now,
			AuthProperties.Lockout lockout) {
		return this.tx.anonymous(jdbc -> lockoutParams(jdbc.sql("""
				select result, retry_after_seconds, attempt_id from private.auth_login_attempt_begin(
				  cast(:phone as text), cast(:ipHash as bytea), cast(:now as timestamptz), cast(:max as integer),
				  cast(:lock as integer), cast(:ipWindow as integer), cast(:ipMax as integer))"""), lockout)
			.param("phone", phoneOrNull)
			.param("ipHash", ipHash)
			.param("now", odt(now))
			.query((rs, n) -> reservation(rs))
			.single());
	}

	/** A3 2단계: 틀린 비밀번호의 예약을 실패로 확정. 상한에 닿았으면 locked. */
	public FailureGate failLoginAttempt(UUID attemptId, Instant now, AuthProperties.Lockout lockout) {
		return this.tx.anonymous(jdbc -> lockoutParams(jdbc.sql("""
				select result, retry_after_seconds from private.auth_login_attempt_fail(
				  cast(:attempt as uuid), cast(:now as timestamptz), cast(:max as integer), cast(:lock as integer),
				  cast(:ipWindow as integer), cast(:ipMax as integer))"""), lockout)
			.param("attempt", attemptId)
			.param("now", odt(now))
			.query((rs, n) -> gate(rs))
			.single());
	}

	/** password-check 1단계: 주체 세션의 잠금 판정과 시도 예약(세션 행 잠금으로 직렬화). */
	public AttemptReservation beginPasswordCheck(DbActor actor, Instant now, AuthProperties.Lockout lockout) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select result, retry_after_seconds, attempt_id from private.auth_password_check_begin(
				  cast(:now as timestamptz), cast(:max as integer), cast(:lock as integer))""")
			.param("now", odt(now))
			.param("max", lockout.maxFailures())
			.param("lock", seconds(lockout.lockDuration()))
			.query((rs, n) -> reservation(rs))
			.single());
	}

	/** password-check 2단계: 틀린 비밀번호의 예약을 실패로 확정. */
	public FailureGate failPasswordCheck(DbActor actor, UUID attemptId, Instant now, AuthProperties.Lockout lockout) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select result, retry_after_seconds from private.auth_password_check_fail(
				  cast(:attempt as uuid), cast(:now as timestamptz), cast(:max as integer), cast(:lock as integer))""")
			.param("attempt", attemptId)
			.param("now", odt(now))
			.param("max", lockout.maxFailures())
			.param("lock", seconds(lockout.lockDuration()))
			.query((rs, n) -> gate(rs))
			.single());
	}

	public SessionPassword sessionPassword(DbActor actor, Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select account_id, session_id, password_hash, password_changed_at, otp_purpose, otp_verified_at,
				       password_verified_at
				from private.auth_session_password(cast(:now as timestamptz))""")
			.param("now", odt(now))
			.query((rs, n) -> new SessionPassword(uuid(rs, "account_id"), uuid(rs, "session_id"),
					rs.getString("password_hash"), instant(rs, "password_changed_at"), rs.getString("otp_purpose"),
					instant(rs, "otp_verified_at"), instant(rs, "password_verified_at")))
			.optional()
			.orElseThrow(() -> new ApiException(ErrorCode.SESSION_INVALID)));
	}

	/** 비밀번호를 바꾸고 이 계정의 다른 세션을 지운다. 지운 세션 수를 돌려준다. */
	public int setPassword(DbActor actor, String passwordHash, Instant expectedChangedAt, Instant now,
			Duration otpWindow, Duration passwordWindow) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.auth_set_password(cast(:hash as text), cast(:expected as timestamptz),
				  cast(:now as timestamptz), cast(:window as integer), cast(:passwordWindow as integer))""")
			.param("hash", passwordHash)
			.param("expected", odt(expectedChangedAt))
			.param("now", odt(now))
			.param("window", seconds(otpWindow))
			.param("passwordWindow", seconds(passwordWindow))
			.query(Integer.class)
			.single());
	}

	/**
	 * password-check 3단계: 예약을 지우고 같은 세션의 password_verified_at 을 기록한다. 예약이 없거나 비밀번호가 그사이
	 * 바뀌었으면 빈 값.
	 */
	public Optional<Instant> markPasswordVerified(DbActor actor, UUID attemptId, Instant expectedChangedAt, Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.auth_mark_password_verified(cast(:attempt as uuid), cast(:expected as timestamptz),
				  cast(:now as timestamptz)) as at""")
			.param("attempt", attemptId)
			.param("expected", odt(expectedChangedAt))
			.param("now", odt(now))
			.query((rs, n) -> Optional.ofNullable(instant(rs, "at")))
			.single());
	}

	public RotateResult rotateRefresh(byte[] tokenHash, byte[] newHash, Instant now, Duration ttl) {
		return this.tx.anonymous(jdbc -> jdbc.sql("""
				select result, account_id, session_id, session_expires_at from private.auth_rotate_refresh(
				  cast(:hash as bytea), cast(:newHash as bytea), cast(:now as timestamptz), cast(:ttl as integer))""")
			.param("hash", tokenHash)
			.param("newHash", newHash)
			.param("now", odt(now))
			.param("ttl", seconds(ttl))
			.query((rs, n) -> new RotateResult(rs.getString("result"), uuid(rs, "account_id"), uuid(rs, "session_id"),
					instant(rs, "session_expires_at")))
			.single());
	}

	/** E1: V3 의 두 인자 함수(기기 정리 remove_device + 세션 삭제, 한 거래). */
	public void logout(DbActor actor, UUID deviceIdOrNull, Instant now) {
		this.tx.asActor(actor, jdbc -> jdbc.sql(
				"select private.auth_logout(cast(:now as timestamptz), cast(:device as uuid))")
			.param("now", odt(now))
			.param("device", deviceIdOrNull)
			.query((rs, n) -> n)
			.single());
	}

	/** A6: result ok / invalid / expired / attempts_exceeded. 점유·근거 부족은 SQLSTATE(GA002·GA003)로 끝난다. */
	public String changePhone(DbActor actor, String phone, byte[] codeHash, Instant now, int maxAttempts,
			Duration passwordWindow) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.auth_change_phone(cast(:phone as text), cast(:codeHash as bytea),
				  cast(:now as timestamptz), cast(:max as integer), cast(:window as integer)) as result""")
			.param("phone", phone)
			.param("codeHash", codeHash)
			.param("now", odt(now))
			.param("max", maxAttempts)
			.param("window", seconds(passwordWindow))
			.query((rs, n) -> rs.getString("result"))
			.single());
	}

	private static JdbcClient.StatementSpec lockoutParams(JdbcClient.StatementSpec spec, AuthProperties.Lockout l) {
		return spec.param("max", l.maxFailures())
			.param("lock", seconds(l.lockDuration()))
			.param("ipWindow", seconds(l.ipWindow()))
			.param("ipMax", l.ipWindowMax());
	}

	private static FailureGate gate(ResultSet rs) throws SQLException {
		return new FailureGate(rs.getString("result"), (Integer) rs.getObject("retry_after_seconds"));
	}

	private static AttemptReservation reservation(ResultSet rs) throws SQLException {
		return new AttemptReservation(rs.getString("result"), (Integer) rs.getObject("retry_after_seconds"),
				uuid(rs, "attempt_id"));
	}

	private static OffsetDateTime odt(Instant instant) {
		return (instant == null) ? null : OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

	private static JdbcClient.StatementSpec withLimits(JdbcClient.StatementSpec statement, AuthProperties.Limits l) {
		return statement.param("phoneWindow", seconds(l.phoneWindow()))
			.param("phoneWindowMax", l.phoneWindowMax())
			.param("ipWindow", seconds(l.ipWindow()))
			.param("ipWindowMax", l.ipWindowMax())
			.param("globalWindow", seconds(l.globalWindow()))
			.param("globalWindowMax", l.globalWindowMax())
			.param("phoneDailyMax", l.phoneDailyMax())
			.param("globalDailyMax", l.globalDailyMax());
	}

	private static int seconds(Duration duration) {
		return Math.toIntExact(duration.toSeconds());
	}

	private static UUID uuid(ResultSet rs, String column) throws SQLException {
		return rs.getObject(column, UUID.class);
	}

	private static Instant instant(ResultSet rs, String column) throws SQLException {
		OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
		return (value == null) ? null : value.toInstant();
	}

}
