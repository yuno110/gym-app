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
		double sentBefore = counter("gym.auth.otp.send", "sent");
		double verifiedBefore = counter("gym.auth.otp.verify", "ok");
		Reply sent = sendOtp(phone, "sign_in");
		assertThat(sent.status()).isEqualTo(200);
		assertThat(sent.body().toString()).isEqualTo("{\"ok\":true,\"data\":{},\"error\":null}");
		assertThat(counter("gym.auth.otp.send", "sent")).isEqualTo(sentBefore + 1);

		Reply verified = verifyOtp(phone, lastCode(phone, OtpPurpose.SIGN_IN), "sign_in");
		assertThat(verified.status()).isEqualTo(200);
		assertThat(counter("gym.auth.otp.verify", "ok")).isEqualTo(verifiedBefore + 1);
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

		double invalidBefore = counter("gym.auth.otp.verify", "invalid");
		double exceededBefore = counter("gym.auth.otp.verify", "attempts_exceeded");
		for (int i = 0; i < 5; i++) {
			assertFailure(verifyOtp(phone, wrong, "sign_in"), 400, "INVALID_INPUT");
		}
		// 상한 5회를 다 쓰면 맞는 인증번호도 받지 않는다(그 인증번호 무효).
		assertFailure(verifyOtp(phone, code, "sign_in"), 400, "OTP_ATTEMPTS_EXCEEDED");
		assertThat(counter("gym.auth.otp.verify", "invalid")).isEqualTo(invalidBefore + 5);
		assertThat(counter("gym.auth.otp.verify", "attempts_exceeded")).isEqualTo(exceededBefore + 1);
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
		double limitedBefore = counter("gym.auth.otp.send", "rate_limited");
		Reply again = sendOtp(phone, "sign_in");
		assertFailure(again, 429, "OTP_RATE_LIMITED");
		assertThat(counter("gym.auth.otp.send", "rate_limited")).isEqualTo(limitedBefore + 1);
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
	void resetForUnregisteredNumberSendsNothingButCountsTowardLimits() throws Exception {
		String phone = newPhone();
		double before = counter("gym.auth.otp.send", "not_registered");
		assertFailure(sendOtp(phone, "reset"), 409, "NOT_REGISTERED");
		assertThat(this.sms.lastCode(normalized(phone), OtpPurpose.RESET)).isEmpty();
		assertThat(counter("gym.auth.otp.send", "not_registered")).isEqualTo(before + 1);
		// 거절도 34 에 남아(인증번호 없음) 재요청 간격·번호별 제한에 센다
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement(
				"select outcome, code_hash is null, purpose from private.otp_challenges where phone = ?")) {
			ps.setString(1, normalized(phone));
			try (ResultSet rs = ps.executeQuery()) {
				assertThat(rs.next()).isTrue();
				assertThat(rs.getString(1)).isEqualTo("not_registered");
				assertThat(rs.getBoolean(2)).isTrue();
				assertThat(rs.getString(3)).isEqualTo("reset");
			}
		}
		Reply again = sendOtp(phone, "reset");
		assertFailure(again, 429, "OTP_RATE_LIMITED");
		assertThat(retryAfter(again)).isEqualTo(60);
		// 번호별 1시간 3건(시험 프로필): 거절 2건 + 가입 1건이면 다음은 제한
		this.clock.advance(Duration.ofSeconds(61));
		assertFailure(sendOtp(phone, "reset"), 409, "NOT_REGISTERED");
		this.clock.advance(Duration.ofSeconds(61));
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		this.clock.advance(Duration.ofSeconds(61));
		assertFailure(sendOtp(phone, "sign_in"), 429, "OTP_RATE_LIMITED");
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
	void setPasswordNeedsRecentOtpOrPasswordVerification() throws Exception {
		String phone = newPhone();
		JsonNode signup = otpLogin(phone, OtpPurpose.SIGN_IN);
		this.clock.advance(Duration.ofMinutes(10));
		// 인증번호 확인 뒤 10분이 지났고 비밀번호 확인 근거도 없다
		assertFailure(setPassword(signup.path("accessToken").asString(), PASSWORD), 403, "REAUTH_REQUIRED");

		JsonNode fresh = otpLogin(phone, OtpPurpose.SIGN_IN);
		assertThat(setPassword(fresh.path("accessToken").asString(), PASSWORD).status()).isEqualTo(200);
		// 비밀번호 로그인 세션은 인증번호 근거가 없고, 로그인 때의 비밀번호 확인도 10분이 지나면 근거가 아니다
		JsonNode byPassword = login(phone, PASSWORD).data();
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(setPassword(byPassword.path("accessToken").asString(), "Other12!x"), 403, "REAUTH_REQUIRED");
	}

	@Test
	void loggedInPasswordChangeWithin10MinutesOfPasswordCheck() throws Exception {
		// 사용자 결정 2026-12-20: password-check 뒤 10분 안에는 A4 허용, 성공하면 다른 세션 모두 종료·이 세션 유지
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode thisPhone = login(phone, PASSWORD).data();
		String token = thisPhone.path("accessToken").asString();
		this.clock.advance(Duration.ofMinutes(11));
		// 재확인 없이(로그인 때 확인은 10분 넘음) → REAUTH_REQUIRED
		assertFailure(setPassword(token, "Changed1!a"), 403, "REAUTH_REQUIRED");
		// 접근 토큰은 15분이므로 갱신한 토큰으로 계속한다(갱신은 비밀번호 확인 시각을 바꾸지 않는다)
		Reply refreshed = refresh(thisPhone.path("refreshToken").asString());
		assertThat(refreshed.status()).isEqualTo(200);
		token = refreshed.data().path("accessToken").asString();
		assertFailure(setPassword(token, "Changed1!a"), 403, "REAUTH_REQUIRED");

		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		JsonNode otherPhone = login(phone, PASSWORD).data();
		this.clock.advance(Duration.ofMinutes(9).plusSeconds(59));
		String changed = "Changed1!a";
		assertThat(setPassword(token, changed).status()).isEqualTo(200);
		// 다른 폰의 세션은 끝났고(만료 전 접근 토큰·갱신 토큰 모두 401) 이 세션은 남는다
		assertFailure(passwordCheck(otherPhone.path("accessToken").asString(), PASSWORD), 401, "SESSION_INVALID");
		assertThat(sessionExists(otherPhone.path("sessionId").asString())).isFalse();
		assertFailure(refresh(otherPhone.path("refreshToken").asString()), 401, "SESSION_INVALID");
		assertThat(sessionExists(thisPhone.path("sessionId").asString())).isTrue();
		assertFailure(login(phone, PASSWORD), 400, "INVALID_INPUT");
		assertThat(login(phone, changed).status()).isEqualTo(200);

		// 재확인 뒤 정확히 10분이면 거절(경계는 최근 인증 판정과 같다)
		assertThat(passwordCheck(token, changed).status()).isEqualTo(200);
		this.clock.advance(Duration.ofMinutes(10));
		Reply late = refresh(refreshed.data().path("refreshToken").asString());
		assertThat(late.status()).isEqualTo(200);
		assertFailure(setPassword(late.data().path("accessToken").asString(), "Another2@b"), 403, "REAUTH_REQUIRED");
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
		// 찾기는 가입을 마친 회원만 발송한다(V3)
		JsonNode signup = registerMember(phone, PASSWORD);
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

	// ---------------------------------------------------------------- 비밀번호 실패 제한(사용자 결정 2026-12-20)

	private static final String WRONG = "Wrong123!";

	@Test
	void loginLocksAfterFiveFailuresForFifteenMinutesAndOtpStillWorks() throws Exception {
		String phone = newPhone();
		registerMember(phone, PASSWORD);
		double failedBefore = counter("gym.auth.login", "failed");
		double lockedBefore = counter("gym.auth.login", "locked");
		for (int i = 0; i < 4; i++) {
			assertFailure(login(phone, WRONG), 400, "INVALID_INPUT");
		}
		Reply fifth = login(phone, WRONG);
		assertFailure(fifth, 429, "LOGIN_LOCKED");
		assertThat(fifth.body().path("error").path("retryable").asBoolean()).isTrue();
		assertThat(retryAfter(fifth)).isEqualTo(900);
		// 잠금 중에는 맞는 비밀번호도 거절한다(비밀번호를 보지 않는다)
		this.clock.advance(Duration.ofMinutes(1));
		Reply whileLocked = login(phone, PASSWORD);
		assertFailure(whileLocked, 429, "LOGIN_LOCKED");
		assertThat(retryAfter(whileLocked)).isEqualTo(840);
		assertThat(counter("gym.auth.login", "failed")).isEqualTo(failedBefore + 4);
		assertThat(counter("gym.auth.login", "locked")).isEqualTo(lockedBefore + 2);

		// 잠금 중에도 인증번호 로그인(A1·A2)과 비밀번호 찾기 발송은 된다
		JsonNode byOtp = otpLogin(phone, OtpPurpose.SIGN_IN);
		assertThat(byOtp.path("accessToken").asString()).isNotBlank();
		assertThat(sendOtp(phone, "reset").status()).isEqualTo(200);

		// 마지막 실패 뒤 15분이 지나면 풀린다
		this.clock.advance(Duration.ofMinutes(13).plusSeconds(59));
		assertFailure(login(phone, PASSWORD), 429, "LOGIN_LOCKED");
		this.clock.advance(Duration.ofSeconds(1));
		assertThat(login(phone, PASSWORD).status()).isEqualTo(200);

		// 성공하면 연속 실패 수가 0 이 된다: 다시 4번 틀려도 잠기지 않고 5번째에 잠긴다
		for (int i = 0; i < 4; i++) {
			assertFailure(login(phone, WRONG), 400, "INVALID_INPUT");
		}
		assertFailure(login(phone, WRONG), 429, "LOGIN_LOCKED");
	}

	@Test
	void lockExpiryRestartsTheFailureCount() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		for (int i = 0; i < 4; i++) {
			assertFailure(login(phone, WRONG), 400, "INVALID_INPUT");
		}
		assertFailure(login(phone, WRONG), 429, "LOGIN_LOCKED");
		this.clock.advance(Duration.ofMinutes(15));
		// 잠금이 끝난 뒤의 실패는 1 부터 다시 센다
		for (int i = 0; i < 4; i++) {
			assertFailure(login(phone, WRONG), 400, "INVALID_INPUT");
		}
		assertFailure(login(phone, WRONG), 429, "LOGIN_LOCKED");
	}

	@Test
	void lockResponseDoesNotRevealWhetherNumberExists() throws Exception {
		String known = newPhone();
		registerWithPassword(known, PASSWORD);
		String unknown = newPhone();
		String noPassword = newPhone();
		otpLogin(noPassword, OtpPurpose.SIGN_IN);
		for (int i = 0; i < 5; i++) {
			Reply k = login(known, WRONG);
			Reply u = login(unknown, WRONG);
			Reply n = login(noPassword, WRONG);
			assertThat(u.status()).isEqualTo(k.status()).isEqualTo(n.status());
			assertThat(u.raw().body()).isEqualTo(k.raw().body()).isEqualTo(n.raw().body());
			assertThat(u.raw().headers().firstValue("Retry-After")).isEqualTo(k.raw().headers().firstValue("Retry-After"))
				.isEqualTo(n.raw().headers().firstValue("Retry-After"));
		}
		Reply knownLocked = login(known, PASSWORD);
		Reply unknownLocked = login(unknown, PASSWORD);
		assertFailure(knownLocked, 429, "LOGIN_LOCKED");
		assertThat(unknownLocked.raw().body()).isEqualTo(knownLocked.raw().body())
			.isEqualTo("{\"ok\":false,\"data\":null,\"error\":{\"code\":\"LOGIN_LOCKED\",\"retryable\":true}}");
		assertThat(retryAfter(unknownLocked)).isEqualTo(retryAfter(knownLocked)).isEqualTo(900);
		// 없는 번호의 실패도 35 에 같은 방식으로 남는다
		assertThat(uncleared(known)).isEqualTo(5);
		assertThat(uncleared(unknown)).isEqualTo(5);
	}

	@Test
	void passwordCheckLocksOnlyThisSessionAfterFiveFailures() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		String a = login(phone, PASSWORD).data().path("accessToken").asString();
		String b = login(phone, PASSWORD).data().path("accessToken").asString();
		double lockedBefore = counter("gym.auth.password_check", "locked");
		for (int i = 0; i < 4; i++) {
			assertFailure(passwordCheck(a, WRONG), 400, "INVALID_INPUT");
		}
		Reply fifth = passwordCheck(a, WRONG);
		assertFailure(fifth, 429, "LOGIN_LOCKED");
		assertThat(retryAfter(fifth)).isEqualTo(900);
		assertFailure(passwordCheck(a, PASSWORD), 429, "LOGIN_LOCKED");
		assertThat(counter("gym.auth.password_check", "locked")).isEqualTo(lockedBefore + 2);
		// 다른 세션의 재확인과 비밀번호 로그인은 막히지 않는다
		assertThat(passwordCheck(b, PASSWORD).status()).isEqualTo(200);
		Reply relogin = login(phone, PASSWORD);
		assertThat(relogin.status()).isEqualTo(200);

		this.clock.advance(Duration.ofMinutes(15));
		Reply refreshed = refresh(relogin.data().path("refreshToken").asString());
		// 잠긴 세션 a 는 접근 토큰이 15분으로 끝났으므로 새 로그인 세션으로 같은 규칙을 다시 본다
		String c = refreshed.data().path("accessToken").asString();
		for (int i = 0; i < 4; i++) {
			assertFailure(passwordCheck(c, WRONG), 400, "INVALID_INPUT");
		}
		assertThat(passwordCheck(c, PASSWORD).status()).isEqualTo(200);
		// 성공으로 초기화: 다시 4번 틀려도 잠기지 않는다
		for (int i = 0; i < 4; i++) {
			assertFailure(passwordCheck(c, WRONG), 400, "INVALID_INPUT");
		}
		assertFailure(passwordCheck(c, WRONG), 429, "LOGIN_LOCKED");
	}

	@Test
	void passwordCheckLockExpiresAfterFifteenMinutes() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode session = login(phone, PASSWORD).data();
		String token = session.path("accessToken").asString();
		for (int i = 0; i < 5; i++) {
			passwordCheck(token, WRONG);
		}
		this.clock.advance(Duration.ofMinutes(14).plusSeconds(59));
		assertFailure(passwordCheck(token, PASSWORD), 429, "LOGIN_LOCKED");
		this.clock.advance(Duration.ofSeconds(1));
		// 접근 토큰이 만료됐으므로 같은 세션을 갱신해 확인한다
		String sameSession = refresh(session.path("refreshToken").asString()).data().path("accessToken").asString();
		assertThat(passwordCheck(sameSession, PASSWORD).status()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- 도우미

	private static int uncleared(String phone) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement("""
				select count(*) from private.password_failures
				where kind = 'login' and phone = ? and cleared_at is null""")) {
			ps.setString(1, normalized(phone));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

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
