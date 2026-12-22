package com.gymapp.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthRepository.AttemptReservation;
import com.gymapp.auth.AuthRepository.FailureGate;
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
 * 회원 자체 인증(07 3장 A1~A6·password-check·E1). 판정 시각은 주입한 {@link Clock} 이다.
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

	/** 01. 허용 건만 조회와 집계를 한 거래로 끝낸다. 지표에는 가입 여부도 싣지 않는다. */
	public boolean isRegistered(String rawPhone, String clientIp) {
		String phone = PhoneNumbers.normalize(rawPhone);
		if (clientIp == null || clientIp.isBlank()) {
			throw new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE);
		}
		AuthRepository.PhoneStatus result;
		try {
			result = this.repository.phoneStatus(phone, this.otpCodes.lookupPhoneHash(phone),
					this.otpCodes.lookupIpHash(clientIp), this.clock.instant(), this.properties.phoneStatus());
		}
		catch (RuntimeException ex) {
			count("gym.auth.phone.status", "failed");
			throw ex;
		}
		if (result.retryAfterSeconds() != null) {
			count("gym.auth.phone.status", "rate_limited");
			throw new ApiException(ErrorCode.PHONE_STATUS_RATE_LIMITED, retryAfter(result.retryAfterSeconds()));
		}
		if (result.registered() == null) {
			throw new ApiException(ErrorCode.INTERNAL_ERROR);
		}
		count("gym.auth.phone.status", "ok");
		return result.registered();
	}

	// ------------------------------------------------------------------ A1 인증번호 발송

	public void sendOtp(String rawPhone, String rawPurpose, AuthPrincipal principalOrNull, String clientIp) {
		OtpPurpose purpose = OtpPurpose.parse(rawPurpose).orElseThrow(() -> new ApiException(ErrorCode.INVALID_INPUT));
		String phone = PhoneNumbers.normalize(rawPhone);
		Instant now = this.clock.instant();
		if (purpose == OtpPurpose.CHANGE_PHONE) {
			// 번호 변경은 현 세션 필요(07 A1), 서버가 비밀번호 확인 뒤 10분을 강제(01 9장, 사용자 결정 2026-12-20).
			if (principalOrNull == null || !TokenService.AUDIENCE_MEMBER.equals(principalOrNull.audience())) {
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
			throw new ApiException(ErrorCode.OTP_RATE_LIMITED, retryAfter(result.retryAfterSeconds()));
		}
		if ("not_registered".equals(result.result())) {
			// 찾기 대상 계정 없음. 거절도 34 에 기록되어 발송 제한에 센다(제한 검사가 먼저다).
			count("gym.auth.otp.send", "not_registered");
			throw new ApiException(ErrorCode.NOT_REGISTERED);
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

	/**
	 * 실패는 번호 없음·비밀번호 없음·불일치·형식 오류 모두 같은 INVALID_INPUT 이다(07 A3).
	 *
	 * <p>실패 제한(사용자 결정 2026-12-20): 같은 번호로 연속 5회 실패하면 마지막 실패 뒤 15분 동안, 같은 IP 의 실패가
	 * 1시간 20회에 닿으면 창이 빌 때까지 LOGIN_LOCKED(429, Retry-After)다. 잠금 중에는 비밀번호를 보지 않는다.
	 * 없는 번호도 같은 방식으로 실패를 세고 잠그므로 응답이 가입 여부를 드러내지 않는다. 성공하면 그 번호의 연속 실패
	 * 수를 0 으로 되돌린다. 인증번호 로그인(A1·A2)과 비밀번호 찾기는 이 잠금과 무관하다.
	 *
	 * <p>예약 → 비교 → 확정(동시 요청 우회 방지): 비교 전에 짧은 거래에서 잠금 판정과 시도 예약을 하고(번호 → IP
	 * advisory 잠금), 거래 밖에서 bcrypt 비교를 한 뒤, 틀리면 실패로 확정하고 맞으면 예약을 지우며 세션을 연다. 예약도
	 * 실패로 세므로 동시에 들어와도 비교 횟수가 번호별·IP별 상한을 넘지 않는다. 확정 전에 끊긴 예약은 실패로 남는다.
	 */
	public Login login(String rawPhone, String password, String clientIp) {
		Instant now = this.clock.instant();
		AuthProperties.Lockout lockout = this.properties.password().lockout();
		byte[] ipHash = this.otpCodes.ipHash(clientIp);
		String phone = PhoneNumbers.tryNormalize(rawPhone).orElse(null);
		AttemptReservation attempt = this.repository.beginLoginAttempt(phone, ipHash, now, lockout);
		if (attempt.locked()) {
			throw locked("gym.auth.login", attempt.retryAfterSeconds());
		}
		PasswordCandidate candidate = (phone == null) ? null : this.repository.passwordCandidate(phone).orElse(null);
		boolean matched;
		if (candidate == null) {
			// 없는 번호·비밀번호 없는 계정·형식 오류도 해시 비교를 한 번 해서 응답 시간 차이를 줄인다.
			this.passwordEncoder.matches(String.valueOf(password), this.dummyPasswordHash);
			matched = false;
		}
		else {
			matched = password != null && this.passwordEncoder.matches(password, candidate.passwordHash());
		}
		if (!matched) {
			FailureGate failure = this.repository.failLoginAttempt(attempt.attemptId(), now, lockout);
			if (failure.locked()) {
				throw locked("gym.auth.login", failure.retryAfterSeconds());
			}
			count("gym.auth.login", "failed");
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		String refreshToken = this.tokens.newRefreshToken();
		AuthRepository.OpenedSession session = this.repository
			.openPasswordSession(attempt.attemptId(), candidate.accountId(), candidate.passwordChangedAt(),
					TokenService.refreshTokenHash(refreshToken), now, this.properties.refreshTokenTtl())
			.orElseThrow(() -> {
				// 확인 직후 비밀번호가 바뀐 경합. 틀린 비밀번호가 아니므로 실패로 세지 않는다(예약은 DB 가 지운다).
				count("gym.auth.login", "failed");
				return new ApiException(ErrorCode.INVALID_INPUT);
			});
		count("gym.auth.login", "ok");
		return login(session.accountId(), session.sessionId(), refreshToken);
	}

	private ApiException locked(String meter, Integer retryAfterSeconds) {
		count(meter, "locked");
		log.info("비밀번호 실패 제한으로 거절 action={}", meter);
		return new ApiException(ErrorCode.LOGIN_LOCKED, retryAfter(retryAfterSeconds));
	}

	private static Duration retryAfter(Integer seconds) {
		return Duration.ofSeconds((seconds == null || seconds < 1) ? 1 : seconds);
	}

	// ------------------------------------------------------------------ A4 비밀번호 설정

	/**
	 * 이 세션의 최근 근거가 있을 때만 허용한다(07 A4): 인증번호 확인 10분 안(가입·찾기) 또는 비밀번호 확인 10분 안
	 * (로그인 상태 변경, 사용자 결정 2026-12-20. password-check 와 비밀번호 로그인이 남기는 password_verified_at).
	 * 찾기(reset) 인증번호 근거로 바꿀 때만 예전과 같은 비밀번호를 거절하고 가입(sign_in) 세션의 같은 비밀번호 재저장과
	 * 로그인 상태 변경은 성공이다. 같은 거래에서 다른 세션을 모두 지우고 이 세션은 남긴다.
	 */
	public void setPassword(AuthPrincipal principal, String newPassword) {
		if (!this.passwordPolicy.isAcceptable(newPassword)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		Instant now = this.clock.instant();
		AuthProperties.Recent recent = this.properties.recent();
		SessionPassword state = this.repository.sessionPassword(principal.actor(), now);
		boolean byOtp = state.otpPurpose() != null
				&& RecentAuthentication.isRecent(state.otpVerifiedAt(), recent.passwordSetOtp(), now);
		boolean byPassword = state.passwordHash() != null
				&& RecentAuthentication.isRecent(state.passwordVerifiedAt(), recent.passwordSetPassword(), now);
		if (!byOtp && !byPassword) {
			throw new ApiException(ErrorCode.REAUTH_REQUIRED);
		}
		if (byOtp && OtpPurpose.RESET.value().equals(state.otpPurpose()) && state.passwordHash() != null
				&& this.passwordEncoder.matches(newPassword, state.passwordHash())) {
			throw new ApiException(ErrorCode.PASSWORD_REUSED);
		}
		String hash = this.passwordEncoder.encode(newPassword);
		int closed = this.repository.setPassword(principal.actor(), hash, state.passwordChangedAt(), now,
				recent.passwordSetOtp(), recent.passwordSetPassword());
		log.info("비밀번호 설정 basis={} closedOtherSessions={}", byOtp ? state.otpPurpose() : "password", closed);
	}

	// ------------------------------------------------------------------ 본인 재확인(password-check)

	/**
	 * 같은 세션의 password_verified_at 만 기록한다. 같은 세션에서 연속 5회 틀리면 마지막 실패 뒤 15분 동안 이 세션의
	 * password-check 가 LOGIN_LOCKED 다(사용자 결정 2026-12-20). 다른 세션과 A3 에는 영향이 없다. A3 와 같은
	 * 예약 → 비교 → 확정 구조라 같은 세션의 동시 요청도 비교 횟수가 상한을 넘지 않는다(세션 행 잠금으로 직렬화).
	 */
	public void passwordCheck(AuthPrincipal principal, String password) {
		Instant now = this.clock.instant();
		AuthProperties.Lockout lockout = this.properties.password().lockout();
		AttemptReservation attempt = this.repository.beginPasswordCheck(principal.actor(), now, lockout);
		if (attempt.locked()) {
			throw locked("gym.auth.password_check", attempt.retryAfterSeconds());
		}
		SessionPassword state = this.repository.sessionPassword(principal.actor(), now);
		if (state.passwordHash() == null || password == null
				|| !this.passwordEncoder.matches(password, state.passwordHash())) {
			FailureGate failure = this.repository.failPasswordCheck(principal.actor(), attempt.attemptId(), now,
					lockout);
			if (failure.locked()) {
				throw locked("gym.auth.password_check", failure.retryAfterSeconds());
			}
			count("gym.auth.password_check", "failed");
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		this.repository.markPasswordVerified(principal.actor(), attempt.attemptId(), state.passwordChangedAt(), now)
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

	// ------------------------------------------------------------------ A6 번호 변경

	/**
	 * 같은 세션의 비밀번호 확인 뒤 10분 안에만 허용한다(07 A6, 사용자 결정 2026-12-20. 지나면 REAUTH_REQUIRED). A1
	 * (change_phone)으로 새 번호에 받은 인증번호를 확인하고 같은 거래에서 계정(31)과 회원(01)의 번호를 바꾼다. 세션은
	 * 바뀌지 않는다. 오입력·만료·시도 초과는 A2 와 같은 코드다. 인증번호가 맞았는데 새 번호를 다른 계정(미완료 포함)이 쓰면
	 * PHONE_TAKEN 이고 인증번호 소진까지 롤백한다. 이미 이 계정의 번호면 인증번호를 보지 않고 PHONE_UNCHANGED 다. 최근
	 * 비밀번호 확인은 DB 함수도 같은 경계로 다시 판정한다.
	 */
	public void changePhone(AuthPrincipal principal, String rawPhone, String code) {
		String phone = PhoneNumbers.normalize(rawPhone);
		if (!OtpCodes.isWellFormed(code)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		Instant now = this.clock.instant();
		Duration window = this.properties.recent().changePhonePassword();
		if (!RecentAuthentication.isRecent(principal.passwordVerifiedAt(), window, now)) {
			throw new ApiException(ErrorCode.REAUTH_REQUIRED);
		}
		String result = this.repository.changePhone(principal.actor(), phone,
				this.otpCodes.codeHash(phone, OtpPurpose.CHANGE_PHONE, code), now, this.properties.otp().maxAttempts(),
				window);
		count("gym.auth.phone_change", result);
		switch (result) {
			case "ok" -> log.info("번호 변경 완료");
			case "unchanged" -> throw new ApiException(ErrorCode.PHONE_UNCHANGED);
			case "expired" -> throw new ApiException(ErrorCode.OTP_EXPIRED);
			case "attempts_exceeded" -> throw new ApiException(ErrorCode.OTP_ATTEMPTS_EXCEEDED);
			default -> throw new ApiException(ErrorCode.INVALID_INPUT);
		}
	}

	// ------------------------------------------------------------------ E1 로그아웃

	/** 같은 거래에서 이 세션의 기기(23, 지정한 V 가 인계됐으면 그 행은 보존)와 세션을 지운다(07 E1, 05 8장). */
	public void logout(AuthPrincipal principal, UUID deviceIdOrNull) {
		this.repository.logout(principal.actor(), deviceIdOrNull, this.clock.instant());
	}

	private Login login(UUID accountId, UUID sessionId, String refreshToken) {
		TokenService.AccessToken access = this.tokens.issueAccessToken(accountId, sessionId, TokenService.AUDIENCE_MEMBER);
		return new Login(accountId, sessionId, access.value(), refreshToken, access.expiresAt().getEpochSecond());
	}

	private void count(String name, String result) {
		this.meters.counter(name, "result", result).increment();
	}

}
