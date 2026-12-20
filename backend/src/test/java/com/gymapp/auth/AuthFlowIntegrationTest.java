package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import tools.jackson.databind.JsonNode;

/**
 * 회원 자체 인증 HTTP 통합 시험(07 3장 A1~A5·password-check·E1). 실제 앱(gym_app 접속)과 V2 함수를 거친다.
 */
class AuthFlowIntegrationTest extends AuthIntegrationTestSupport {

	private static final String PASSWORD = "Abcdef1!";

	@Autowired
	TokenService tokenService;

	// ---------------------------------------------------------------- A1 → A2 발급

	@Test
	void sendThenVerifyIssuesTokensAndCreatesAccount() throws Exception {
		String phone = newPhone();
		Reply sent = sendOtp(phone, "sign_in");
		assertThat(sent.status()).isEqualTo(200);
		assertThat(sent.body().toString()).isEqualTo("{\"ok\":true,\"data\":{},\"error\":null}");

		Reply verified = verifyOtp(phone, lastCode(phone, OtpPurpose.SIGN_IN), "sign_in");
		assertThat(verified.status()).isEqualTo(200);
		JsonNode login = verified.data();
		assertThat(login.path("authUserId").asString()).isNotBlank();
		assertThat(login.path("sessionId").asString()).isNotBlank();
		assertThat(login.path("refreshToken").asString()).hasSizeGreaterThanOrEqualTo(43);
		// 접근 토큰 15분
		assertThat(login.path("expiresAt").asLong()).isEqualTo(this.clock.instant().plus(Duration.ofMinutes(15)).getEpochSecond());
		TokenService.AccessClaims claims = this.tokenService
			.verify(login.path("accessToken").asString(), TokenService.AUDIENCE_MEMBER)
			.orElseThrow();
		assertThat(claims.accountId().toString()).isEqualTo(login.path("authUserId").asString());
		assertThat(claims.sessionId().toString()).isEqualTo(login.path("sessionId").asString());

		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement("""
				select a.kind, a.phone, a.password_hash is null, s.audience, s.otp_purpose, s.otp_verified_at,
				       s.password_verified_at is null, s.expires_at, o.consumed_at is not null, o.attempts,
				       (select count(*) from private.auth_refresh_tokens r where r.session_id = s.id and r.used_at is null)
				from private.accounts a join private.auth_sessions s on s.account_id = a.id
				join private.otp_challenges o on o.phone = a.phone
				where s.id = ?""")) {
			ps.setObject(1, UUID.fromString(login.path("sessionId").asString()));
			try (ResultSet rs = ps.executeQuery()) {
				assertThat(rs.next()).isTrue();
				assertThat(rs.getString(1)).isEqualTo("member");
				assertThat(rs.getString(2)).isEqualTo(normalized(phone));
				assertThat(rs.getBoolean(3)).as("비밀번호는 아직 없다").isTrue();
				assertThat(rs.getString(4)).isEqualTo("member_app");
				assertThat(rs.getString(5)).isEqualTo("sign_in");
				assertThat(rs.getObject(6, OffsetDateTime.class).toInstant()).isEqualTo(this.clock.instant());
				assertThat(rs.getBoolean(7)).isTrue();
				assertThat(rs.getObject(8, OffsetDateTime.class).toInstant())
					.isEqualTo(this.clock.instant().plus(Duration.ofDays(30)));
				assertThat(rs.getBoolean(9)).isTrue();
				assertThat(rs.getInt(10)).isEqualTo(1);
				assertThat(rs.getInt(11)).isEqualTo(1);
			}
		}
	}

	@Test
	void testNumberUsesFixedCodeButKeepsServerExpiry() throws Exception {
		// 01 9장: 테스트 번호 821000000001 → 123456. 고정 인증번호도 180초 만료를 서버가 판정한다.
		String phone = "01000000001";
		this.clock.advance(Duration.ofMinutes(2)); // 다른 시험이 같은 번호를 썼어도 재요청 간격을 넘긴다
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		assertThat(lastCode(phone, OtpPurpose.SIGN_IN)).isEqualTo("123456");
		this.clock.advance(Duration.ofSeconds(180));
		assertFailure(verifyOtp(phone, "123456", "sign_in"), 400, "OTP_EXPIRED");

		this.clock.advance(Duration.ofSeconds(1));
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		assertThat(verifyOtp(phone, "123456", "sign_in").status()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- A2 실패 분기

	@Test
	void wrongCodeIsInvalidInputAndAttemptsAreLimited() throws Exception {
		String phone = newPhone();
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		String code = lastCode(phone, OtpPurpose.SIGN_IN);
		String wrong = code.equals("000000") ? "111111" : "000000";

		for (int i = 0; i < 5; i++) {
			assertFailure(verifyOtp(phone, wrong, "sign_in"), 400, "INVALID_INPUT");
		}
		// 상한 5회를 다 쓰면 맞는 인증번호도 받지 않는다(그 인증번호 무효).
		assertFailure(verifyOtp(phone, code, "sign_in"), 400, "OTP_ATTEMPTS_EXCEEDED");
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement(
				"select attempts, consumed_at is null from private.otp_challenges where phone = ?")) {
			ps.setString(1, normalized(phone));
			try (ResultSet rs = ps.executeQuery()) {
				assertThat(rs.next()).isTrue();
				assertThat(rs.getInt(1)).isEqualTo(5);
				assertThat(rs.getBoolean(2)).isTrue();
			}
		}
		// 형식이 틀린 인증번호는 시도로 세지 않고 INVALID_INPUT
		assertFailure(verifyOtp(phone, "12ab56", "sign_in"), 400, "INVALID_INPUT");
	}

	@Test
	void codeExpiresAfter180Seconds() throws Exception {
		String phone = newPhone();
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		String code = lastCode(phone, OtpPurpose.SIGN_IN);
		this.clock.advance(Duration.ofSeconds(179));
		String other = newPhone();
		assertThat(sendOtp(other, "sign_in").status()).isEqualTo(200);
		this.clock.advance(Duration.ofSeconds(1));
		// 정확히 180초가 지나면 만료
		assertFailure(verifyOtp(phone, code, "sign_in"), 400, "OTP_EXPIRED");
		// 179초 시점의 다른 번호는 아직 1초 지남
		assertThat(verifyOtp(other, lastCode(other, OtpPurpose.SIGN_IN), "sign_in").status()).isEqualTo(200);
	}

	@Test
	void resendWithin60SecondsIsRateLimited() throws Exception {
		String phone = newPhone();
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		this.clock.advance(Duration.ofSeconds(59));
		Reply again = sendOtp(phone, "sign_in");
		assertFailure(again, 429, "OTP_RATE_LIMITED");
		assertThat(again.body().path("error").path("retryable").asBoolean()).isTrue();
		assertThat(again.raw().headers().firstValue("Retry-After")).hasValue("1");
		this.clock.advance(Duration.ofSeconds(1));
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		// 새 인증번호가 유효하고 이전 인증번호는 쓸 수 없다(가장 최근 건만 확인)
		assertThat(verifyOtp(phone, lastCode(phone, OtpPurpose.SIGN_IN), "sign_in").status()).isEqualTo(200);
	}

	@Test
	void perPhoneWindowLimitApplies() throws Exception {
		// 시험 프로필: 번호별 1시간 3건
		String phone = newPhone();
		for (int i = 0; i < 3; i++) {
			assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
			this.clock.advance(Duration.ofSeconds(61));
		}
		Reply limited = sendOtp(phone, "sign_in");
		assertFailure(limited, 429, "OTP_RATE_LIMITED");
		assertThat(Long.parseLong(limited.raw().headers().firstValue("Retry-After").orElseThrow()))
			.isBetween(3600L - 3 * 61L, 3600L);
	}

	@Test
	void purposesCannotBeMixed() throws Exception {
		String phone = newPhone();
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		String code = lastCode(phone, OtpPurpose.SIGN_IN);
		// 가입 목적 인증번호로 찾기 확인을 할 수 없다
		assertFailure(verifyOtp(phone, code, "reset"), 400, "INVALID_INPUT");
		// 번호 변경 목적은 A2 로 확인하지 않는다(A6 단계)
		assertFailure(verifyOtp(phone, code, "change_phone"), 400, "INVALID_INPUT");
		assertFailure(verifyOtp(phone, code, "other"), 400, "INVALID_INPUT");
		// 원래 목적으로는 여전히 확인된다
		assertThat(verifyOtp(phone, code, "sign_in").status()).isEqualTo(200);
	}

	@Test
	void resetForUnregisteredNumberSendsNothing() throws Exception {
		String phone = newPhone();
		assertFailure(sendOtp(phone, "reset"), 409, "NOT_REGISTERED");
		assertThat(this.sms.lastCode(normalized(phone), OtpPurpose.RESET)).isEmpty();
	}

	@Test
	void invalidPhoneAndUnknownKeysAreInvalidInput() throws Exception {
		assertFailure(sendOtp("821012345678", "sign_in"), 400, "INVALID_INPUT");
		assertFailure(sendOtp("0101234567", "sign_in"), 400, "INVALID_INPUT");
		assertFailure(post("/api/v1/auth/otp", null, "{\"phone\":\"" + newPhone() + "\",\"purpose\":\"sign_in\",\"x\":1}"),
				400, "INVALID_INPUT");
		assertFailure(post("/api/v1/auth/otp", null, "{\"phone\":"), 400, "INVALID_INPUT");
		assertFailure(post("/api/v1/auth/otp", null, Map.of("phone", newPhone())), 400, "INVALID_INPUT");
	}

	// ---------------------------------------------------------------- A4 비밀번호 규칙과 설정

	@Test
	void passwordRulesAreEnforced() throws Exception {
		JsonNode login = otpLogin(newPhone(), OtpPurpose.SIGN_IN);
		String token = login.path("accessToken").asString();
		for (String bad : new String[] { "Abcde1!", "abcdef1!", "ABCDEF1!", "Abcdefg!", "Abcdefg1", "Abcdef1 ",
				"Abcdef1\u00a7", "A1!" + "a".repeat(70) }) {
			assertFailure(setPassword(token, bad), 400, "INVALID_INPUT");
		}
		// 허용 특수문자 목록의 끝 문자들도 인정한다
		assertThat(setPassword(token, "Abcdef1~").status()).isEqualTo(200);
		assertThat(setPassword(token, "Abcdef1\\").status()).isEqualTo(200);
	}

	@Test
	void setPasswordNeedsRecentOtpSession() throws Exception {
		String phone = newPhone();
		JsonNode signup = otpLogin(phone, OtpPurpose.SIGN_IN);
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(setPassword(signup.path("accessToken").asString(), PASSWORD), 403, "REAUTH_REQUIRED");

		// 비밀번호 로그인 세션(인증번호 근거 없음)으로는 설정할 수 없다
		JsonNode fresh = otpLogin(phone, OtpPurpose.SIGN_IN);
		assertThat(setPassword(fresh.path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);
		JsonNode byPassword = login(phone, PASSWORD).data();
		assertFailure(setPassword(byPassword.path("accessToken").asString(), "Other12!x"), 403, "REAUTH_REQUIRED");
	}

	@Test
	void signupMayStoreSamePasswordAgain() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		this.clock.advance(Duration.ofSeconds(61));
		JsonNode again = otpLogin(phone, OtpPurpose.SIGN_IN);
		assertThat(setPassword(again.path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- A3 로그인

	@Test
	void loginSuccessAndIdenticalFailures() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);

		Reply ok = login(phone, PASSWORD);
		assertThat(ok.status()).isEqualTo(200);
		assertThat(passwordCheck(ok.data().path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);

		Reply wrongPassword = login(phone, "Abcdef1?");
		Reply unknownPhone = login(newPhone(), PASSWORD);
		Reply badFormat = login("12345", PASSWORD);
		String noPasswordPhone = newPhone();
		otpLogin(noPasswordPhone, OtpPurpose.SIGN_IN);
		Reply noPassword = login(noPasswordPhone, PASSWORD);
		for (Reply failure : new Reply[] { wrongPassword, unknownPhone, badFormat, noPassword }) {
			assertThat(failure.status()).isEqualTo(400);
			assertThat(failure.raw().body()).isEqualTo(wrongPassword.raw().body())
				.isEqualTo("{\"ok\":false,\"data\":null,\"error\":{\"code\":\"INVALID_INPUT\",\"retryable\":false}}");
		}
	}

	// ---------------------------------------------------------------- A5 갱신

	@Test
	void refreshRotatesAndReuseRevokesWholeSession() throws Exception {
		String phone = newPhone();
		JsonNode first = registerWithPassword(phone, PASSWORD);
		String firstRefresh = first.path("refreshToken").asString();

		this.clock.advance(Duration.ofMinutes(1));
		Reply rotated = refresh(firstRefresh);
		assertThat(rotated.status()).isEqualTo(200);
		JsonNode second = rotated.data();
		assertThat(second.path("sessionId").asString()).isEqualTo(first.path("sessionId").asString());
		assertThat(second.path("refreshToken").asString()).isNotEqualTo(firstRefresh);
		assertThat(passwordCheck(second.path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);

		// 이미 쓴 갱신 토큰 재사용 → 그 세션 폐기
		assertFailure(refresh(firstRefresh), 401, "SESSION_INVALID");
		// 새 갱신 토큰도, 아직 만료 전인 새 접근 토큰도 거절된다
		assertFailure(refresh(second.path("refreshToken").asString()), 401, "SESSION_INVALID");
		assertFailure(passwordCheck(second.path("accessToken").asString(), PASSWORD), 401, "SESSION_INVALID");
		assertFailure(passwordCheck(first.path("accessToken").asString(), PASSWORD), 401, "SESSION_INVALID");
		assertThat(sessionExists(first.path("sessionId").asString())).isFalse();

		assertFailure(refresh("not-a-token"), 401, "SESSION_INVALID");
	}

	@Test
	void accessTokenExpiresAfter15MinutesAndRefreshRestores() throws Exception {
		JsonNode login = otpLogin(newPhone(), OtpPurpose.SIGN_IN);
		this.clock.advance(Duration.ofMinutes(15));
		assertFailure(setPassword(login.path("accessToken").asString(), PASSWORD), 401, "SESSION_INVALID");
		Reply rotated = refresh(login.path("refreshToken").asString());
		assertThat(rotated.status()).isEqualTo(200);
		assertThat(rotated.data().path("expiresAt").asLong())
			.isEqualTo(this.clock.instant().plus(Duration.ofMinutes(15)).getEpochSecond());
	}

	@Test
	void otherAudienceOrForgedTokenIsRejected() throws Exception {
		JsonNode login = otpLogin(newPhone(), OtpPurpose.SIGN_IN);
		UUID account = UUID.fromString(login.path("authUserId").asString());
		UUID session = UUID.fromString(login.path("sessionId").asString());
		String adminAudience = this.tokenService.issueAccessToken(account, session, TokenService.AUDIENCE_ADMIN).value();
		assertFailure(setPassword(adminAudience, PASSWORD), 401, "SESSION_INVALID");
		String token = login.path("accessToken").asString();
		String tampered = token.substring(0, token.length() - 2) + (token.endsWith("AA") ? "BB" : "AA");
		assertFailure(setPassword(tampered, PASSWORD), 401, "SESSION_INVALID");
		assertFailure(setPassword(null, PASSWORD), 401, "SESSION_INVALID");
		// 다른 계정의 sub 로 세션을 쓰려는 토큰(서명은 맞음)도 세션 행의 계정과 달라 거절
		String mismatched = this.tokenService.issueAccessToken(UUID.randomUUID(), session, TokenService.AUDIENCE_MEMBER)
			.value();
		assertFailure(setPassword(mismatched, PASSWORD), 401, "SESSION_INVALID");
		assertThat(setPassword(token, PASSWORD).status()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- E1 로그아웃

	@Test
	void logoutDeletesSessionAndSameAccessTokenIsRejected() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode login = login(phone, PASSWORD).data();
		JsonNode otherPhone = login(phone, PASSWORD).data();
		String token = login.path("accessToken").asString();
		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);

		Reply out = logout(token);
		assertThat(out.status()).isEqualTo(200);
		assertThat(sessionExists(login.path("sessionId").asString())).isFalse();
		assertFailure(passwordCheck(token, PASSWORD), 401, "SESSION_INVALID");
		assertFailure(refresh(login.path("refreshToken").asString()), 401, "SESSION_INVALID");
		// 재전송은 SESSION_INVALID(완료로 본다)
		assertFailure(logout(token), 401, "SESSION_INVALID");
		// 다른 폰은 유지
		assertThat(passwordCheck(otherPhone.path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);
		// requestId 는 필수
		assertFailure(post("/api/v1/auth/logout", otherPhone.path("accessToken").asString(), Map.of()), 400,
				"INVALID_INPUT");
	}

	// ---------------------------------------------------------------- 비밀번호 찾기

	@Test
	void resetClosesOtherSessionsAndKeepsThisOne() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerWithPassword(phone, PASSWORD);
		JsonNode phoneA = login(phone, PASSWORD).data();
		JsonNode phoneB = login(phone, PASSWORD).data();

		this.clock.advance(Duration.ofSeconds(61));
		JsonNode reset = otpLogin(phone, OtpPurpose.RESET);
		String resetToken = reset.path("accessToken").asString();
		// 예전과 같은 비밀번호는 찾기에서 거절
		assertFailure(setPassword(resetToken, PASSWORD), 400, "PASSWORD_REUSED");
		assertThat(passwordCheck(phoneA.path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);

		String newPassword = "Xyz98765#";
		assertThat(setPassword(resetToken, newPassword).status()).isEqualTo(200);

		for (JsonNode other : new JsonNode[] { signup, phoneA, phoneB }) {
			assertFailure(passwordCheck(other.path("accessToken").asString(), newPassword), 401, "SESSION_INVALID");
			assertFailure(refresh(other.path("refreshToken").asString()), 401, "SESSION_INVALID");
		}
		assertThat(passwordCheck(resetToken, newPassword).status()).isEqualTo(200);
		assertThat(sessionExists(reset.path("sessionId").asString())).isTrue();
		assertFailure(login(phone, PASSWORD), 400, "INVALID_INPUT");
		assertThat(login(phone, newPassword).status()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- 본인 재확인

	@Test
	void passwordCheckRecordsVerifiedAtOnSameSession() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode login = login(phone, PASSWORD).data();
		String token = login.path("accessToken").asString();
		String sessionId = login.path("sessionId").asString();
		Instant loginAt = this.clock.instant();
		assertThat(passwordVerifiedAt(sessionId)).isEqualTo(loginAt);

		this.clock.advance(Duration.ofMinutes(3));
		assertFailure(passwordCheck(token, "Wrong123!"), 400, "INVALID_INPUT");
		assertThat(passwordVerifiedAt(sessionId)).as("틀리면 기록하지 않는다").isEqualTo(loginAt);

		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		assertThat(passwordVerifiedAt(sessionId)).isEqualTo(this.clock.instant());
		// 세션은 바뀌지 않는다(사용자 결정 2026-12-20)
		assertThat(sessionExists(sessionId)).isTrue();
		assertThat(countSessions(phone)).isEqualTo(2);
	}

	@Test
	void changePhoneOtpNeedsSessionRecentPasswordAndFreeNumber() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		String target = newPhone();
		assertFailure(sendOtp(target, "change_phone"), 401, "SESSION_INVALID");

		JsonNode login = login(phone, PASSWORD).data();
		String token = login.path("accessToken").asString();
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(post("/api/v1/auth/otp", token, Map.of("phone", target, "purpose", "change_phone")), 403,
				"REAUTH_REQUIRED");
		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		// 다른 계정이 쓰는 번호는 발송 전에 막는다
		String taken = newPhone();
		otpLogin(taken, OtpPurpose.SIGN_IN);
		assertFailure(post("/api/v1/auth/otp", token, Map.of("phone", taken, "purpose", "change_phone")), 400,
				"INVALID_INPUT");
		assertThat(post("/api/v1/auth/otp", token, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);
		assertThat(lastCode(target, OtpPurpose.CHANGE_PHONE)).hasSize(6);
	}

	// ---------------------------------------------------------------- 도우미

	private static boolean sessionExists(String sessionId) throws Exception {
		try (Connection c = deployConnection();
				PreparedStatement ps = c.prepareStatement("select count(*) from private.auth_sessions where id = ?")) {
			ps.setObject(1, UUID.fromString(sessionId));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1) == 1;
			}
		}
	}

	private static Instant passwordVerifiedAt(String sessionId) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c
			.prepareStatement("select password_verified_at from private.auth_sessions where id = ?")) {
			ps.setObject(1, UUID.fromString(sessionId));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				OffsetDateTime value = rs.getObject(1, OffsetDateTime.class);
				return (value == null) ? null : value.toInstant();
			}
		}
	}

	private static int countSessions(String phone) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement("""
				select count(*) from private.auth_sessions s join private.accounts a on a.id = s.account_id
				where a.phone = ?""")) {
			ps.setString(1, normalized(phone));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

}
