package com.gymapp.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthRepository.OtpIssueResult;
import com.gymapp.auth.AuthRepository.OtpVerifyResult;
import com.gymapp.auth.AuthRepository.PasswordCandidate;
import com.gymapp.auth.AuthRepository.RotateResult;
import com.gymapp.auth.AuthRepository.SessionPassword;
import com.gymapp.auth.sms.SmsSender;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

import io.micrometer.core.instrument.MeterRegistry;

/**
 * 회원 자체 인증(07 3장 A1~A5·password-check·E1). 판정 시각은 주입한 {@link Clock} 이다.
 *
 * <p>로그에는 동작과 결과 코드만 남긴다. 번호·인증번호·비밀번호·토큰은 남기지 않는다(06 6장). 이상 지표는 Micrometer
 * 계수기 {@code gym.auth.*}(태그 result)로 센다(결정 D10).
 */
@Service
public class AuthService {

	private static final Logger log = LoggerFactory.getLogger(AuthService.class);

	private final AuthRepository repository;

	private final AuthProperties properties;

	private final TokenService tokens;

	private final OtpCodes otpCodes;

	private final PasswordPolicy passwordPolicy;

	private final PasswordEncoder passwordEncoder;

	private final SmsSender smsSender;

	private final Clock clock;

	private final MeterRegistry meters;

	/** 없는 번호로 로그인할 때도 해시 비교를 한 번 해서 응답 시간 차이를 줄인다. */
	private final String dummyPasswordHash;

	public AuthService(AuthRepository repository, AuthProperties properties, TokenService tokens, OtpCodes otpCodes,
			PasswordPolicy passwordPolicy, PasswordEncoder passwordEncoder, SmsSender smsSender, Clock clock,
			MeterRegistry meters) {
		this.repository = repository;
		this.properties = properties;
		this.tokens = tokens;
		this.otpCodes = otpCodes;
		this.passwordPolicy = passwordPolicy;
		this.passwordEncoder = passwordEncoder;
		this.smsSender = smsSender;
		this.clock = clock;
		this.meters = meters;
		this.dummyPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());
	}

	/** 07 3장 Login: U, S, accessToken, refreshToken, expiresAt(접근 토큰 만료, Unix 초). */
	public record Login(UUID authUserId, UUID sessionId, String accessToken, String refreshToken, long expiresAt) {
	}

	// ------------------------------------------------------------------ A1 인증번호 발송

	public void sendOtp(String rawPhone, String rawPurpose, AuthPrincipal principalOrNull, String clientIp) {
		OtpPurpose purpose = OtpPurpose.parse(rawPurpose).orElseThrow(() -> new ApiException(ErrorCode.INVALID_INPUT));
		String phone = PhoneNumbers.normalize(rawPhone);
		Instant now = this.clock.instant();
		if (purpose == OtpPurpose.CHANGE_PHONE) {
			// 번호 변경은 현 세션 필요(07 A1), 서버가 비밀번호 확인 뒤 10분을 강제(01 9장, 사용자 결정 2026-12-20).
			if (principalOrNull == null) {
				throw new ApiException(ErrorCode.SESSION_INVALID);
			}
			if (!RecentAuthentication.isRecent(principalOrNull.passwordVerifiedAt(),
					this.properties.recent().changePhonePassword(), now)) {
				throw new ApiException(ErrorCode.REAUTH_REQUIRED);
			}
		}
		if (!this.smsSender.available()) {
			count("gym.auth.otp.send", "unavailable");
			throw new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE);
		}
		String code = this.smsSender.fixedCodeFor(phone).orElseGet(this.otpCodes::generate);
		OtpIssueResult result;
		try {
			result = this.repository.issueOtp(
					(purpose == OtpPurpose.CHANGE_PHONE) ? principalOrNull.actor() : null, phone, purpose,
					this.otpCodes.codeHash(phone, purpose, code), this.otpCodes.ipHash(clientIp), now,
					this.properties.otp());
		}
		catch (RuntimeException ex) {
			count("gym.auth.otp.send", "rejected");
			throw ex;
		}
		if ("rate_limited".equals(result.result())) {
			count("gym.auth.otp.send", "rate_limited");
			log.info("인증번호 발송 제한 purpose={}", purpose.value());
			throw new ApiException(ErrorCode.OTP_RATE_LIMITED,
					Duration.ofSeconds((result.retryAfterSeconds() == null) ? 1 : result.retryAfterSeconds()));
		}
		// 커밋 뒤 발송. 실패하면 이미 기록한 건은 재요청 간격이 지난 뒤 다시 받는다.
		try {
			this.smsSender.sendOtp(phone, code, purpose);
		}
		catch (RuntimeException ex) {
			count("gym.auth.otp.send", "send_failed");
			log.warn("인증번호 문자 발송 실패 purpose={} type={}", purpose.value(), ex.getClass().getSimpleName());
			throw new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE);
		}
		count("gym.auth.otp.send", "sent");
	}

	// ------------------------------------------------------------------ A2 인증번호 확인

	public Login verifyOtp(String rawPhone, String code, String rawPurpose) {
		OtpPurpose purpose = OtpPurpose.parse(rawPurpose)
			.filter(p -> p != OtpPurpose.CHANGE_PHONE) // 번호 변경 인증번호는 A6 에서만 확인한다
			.orElseThrow(() -> new ApiException(ErrorCode.INVALID_INPUT));
		String phone = PhoneNumbers.normalize(rawPhone);
		if (!OtpCodes.isWellFormed(code)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		String refreshToken = this.tokens.newRefreshToken();
		OtpVerifyResult result = this.repository.verifyOtp(phone, purpose,
				this.otpCodes.codeHash(phone, purpose, code), this.clock.instant(), this.properties.otp().maxAttempts(),
				TokenService.refreshTokenHash(refreshToken), this.properties.refreshTokenTtl());
		count("gym.auth.otp.verify", result.result());
		return switch (result.result()) {
			case "ok" -> login(result.accountId(), result.sessionId(), refreshToken);
			case "expired" -> throw new ApiException(ErrorCode.OTP_EXPIRED);
			case "attempts_exceeded" -> throw new ApiException(ErrorCode.OTP_ATTEMPTS_EXCEEDED);
			case "not_registered" -> throw new ApiException(ErrorCode.NOT_REGISTERED);
			default -> throw new ApiException(ErrorCode.INVALID_INPUT);
		};
	}

	// ------------------------------------------------------------------ A3 비밀번호 로그인

	/** 실패는 번호 없음·비밀번호 없음·불일치·형식 오류 모두 같은 INVALID_INPUT 이다(07 A3). */
	public Login login(String rawPhone, String password) {
		String phone;
		try {
			phone = PhoneNumbers.normalize(rawPhone);
		}
		catch (ApiException ex) {
			this.passwordEncoder.matches(String.valueOf(password), this.dummyPasswordHash);
			throw loginFailed();
		}
		PasswordCandidate candidate = this.repository.passwordCandidate(phone).orElse(null);
		if (candidate == null) {
			this.passwordEncoder.matches(String.valueOf(password), this.dummyPasswordHash);
			throw loginFailed();
		}
		if (password == null || !this.passwordEncoder.matches(password, candidate.passwordHash())) {
			throw loginFailed();
		}
		String refreshToken = this.tokens.newRefreshToken();
		AuthRepository.OpenedSession session = this.repository
			.openPasswordSession(candidate.accountId(), candidate.passwordChangedAt(),
					TokenService.refreshTokenHash(refreshToken), this.clock.instant(), this.properties.refreshTokenTtl())
			.orElseThrow(this::loginFailed);
		count("gym.auth.login", "ok");
		return login(session.accountId(), session.sessionId(), refreshToken);
	}

	private ApiException loginFailed() {
		count("gym.auth.login", "failed");
		return new ApiException(ErrorCode.INVALID_INPUT);
	}

	// ------------------------------------------------------------------ A4 비밀번호 설정

	/**
	 * 인증번호로 연 이 세션에서 최근 확인 10분 안에만 허용한다. 찾기(reset) 세션은 예전과 같은 비밀번호를 거절하고
	 * 가입(sign_in) 세션은 같은 비밀번호 재저장도 성공이다(07 A4). 같은 거래에서 다른 세션을 모두 지운다.
	 */
	public void setPassword(AuthPrincipal principal, String newPassword) {
		if (!this.passwordPolicy.isAcceptable(newPassword)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		Instant now = this.clock.instant();
		SessionPassword state = this.repository.sessionPassword(principal.actor(), now);
		if (state.otpPurpose() == null
				|| !RecentAuthentication.isRecent(state.otpVerifiedAt(), this.properties.recent().passwordSetOtp(), now)) {
			throw new ApiException(ErrorCode.REAUTH_REQUIRED);
		}
		if (OtpPurpose.RESET.value().equals(state.otpPurpose()) && state.passwordHash() != null
				&& this.passwordEncoder.matches(newPassword, state.passwordHash())) {
			throw new ApiException(ErrorCode.PASSWORD_REUSED);
		}
		String hash = this.passwordEncoder.encode(newPassword);
		int closed = this.repository.setPassword(principal.actor(), hash, state.passwordChangedAt(), this.clock.instant(),
				this.properties.recent().passwordSetOtp());
		log.info("비밀번호 설정 purpose={} closedOtherSessions={}", state.otpPurpose(), closed);
	}

	// ------------------------------------------------------------------ 본인 재확인(password-check)

	public void passwordCheck(AuthPrincipal principal, String password) {
		SessionPassword state = this.repository.sessionPassword(principal.actor(), this.clock.instant());
		if (state.passwordHash() == null || password == null
				|| !this.passwordEncoder.matches(password, state.passwordHash())) {
			count("gym.auth.password_check", "failed");
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		this.repository.markPasswordVerified(principal.actor(), state.passwordChangedAt(), this.clock.instant())
			.orElseThrow(() -> new ApiException(ErrorCode.INVALID_INPUT));
		count("gym.auth.password_check", "ok");
	}

	// ------------------------------------------------------------------ A5 갱신

	public Login refresh(String refreshToken) {
		if (refreshToken == null || refreshToken.isBlank() || refreshToken.length() > 200) {
			throw new ApiException(ErrorCode.SESSION_INVALID);
		}
		String next = this.tokens.newRefreshToken();
		RotateResult result = this.repository.rotateRefresh(TokenService.refreshTokenHash(refreshToken),
				TokenService.refreshTokenHash(next), this.clock.instant(), this.properties.refreshTokenTtl());
		count("gym.auth.refresh", result.result());
		if ("reused".equals(result.result())) {
			log.warn("갱신 토큰 재사용 감지: 그 세션을 폐기함");
		}
		if (!"ok".equals(result.result())) {
			throw new ApiException(ErrorCode.SESSION_INVALID);
		}
		return login(result.accountId(), result.sessionId(), next);
	}

	// ------------------------------------------------------------------ E1 로그아웃

	public void logout(AuthPrincipal principal) {
		this.repository.logout(principal.actor(), this.clock.instant());
	}

	private Login login(UUID accountId, UUID sessionId, String refreshToken) {
		TokenService.AccessToken access = this.tokens.issueAccessToken(accountId, sessionId, TokenService.AUDIENCE_MEMBER);
		return new Login(accountId, sessionId, access.value(), refreshToken, access.expiresAt().getEpochSecond());
	}

	private void count(String name, String result) {
		this.meters.counter(name, "result", result).increment();
	}

}
