package com.gymapp.auth;

import java.time.Duration;
import java.util.Map;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 자체 인증 설정(application.yml 의 {@code gym.auth}). 값의 근거는 01 9장·결정 D9·D10 이고 키 이름은 이 단계에서 확정했다.
 */
@ConfigurationProperties("gym.auth")
public record AuthProperties(Jwt jwt, Duration refreshTokenTtl, Otp otp, Limits phoneStatus,
		Password password, Recent recent, Sms sms, AdminOtp adminOtp) {

	/** 접근 토큰: HS256 서명 키(Base64, 32바이트 이상), 발급자, 수명 15분. */
	public record Jwt(String secret, String issuer, Duration accessTokenTtl) {
	}

	public record Otp(String hashSecret, Duration ttl, Duration resendInterval, int maxAttempts, Limits limits) {
	}

	/** 인증번호 발송과 가입 여부 조회가 별도로 설정하는 제한(D10). 창은 지금 시각에서 거슬러 센 길이, 일일 상한은 24시간 창이다. */
	public record Limits(Duration phoneWindow, int phoneWindowMax, Duration ipWindow, int ipWindowMax,
			Duration globalWindow, int globalWindowMax, int phoneDailyMax, int globalDailyMax) {
	}

	public record Password(int bcryptStrength, Lockout lockout) {
	}

	/**
	 * 비밀번호 실패 제한(사용자 결정 2026-12-20). 같은 번호의 A3 또는 같은 세션의 password-check 가 연속
	 * maxFailures 회 실패하면 마지막 실패 뒤 lockDuration 동안 잠근다. A3 는 IP별로 ipWindow 안의 실패가 ipWindowMax
	 * 이상이어도 잠근다(인증번호 IP별 제한 D10 과 같은 창·건수).
	 */
	public record Lockout(int maxFailures, Duration lockDuration, Duration ipWindow, int ipWindowMax) {
	}

	/**
	 * 최근 인증 허용 시간(01 9장 비밀번호 다시 확인하기). passwordSetOtp·passwordSetPassword 는 A4 의 인증번호 확인·
	 * 비밀번호 확인 뒤 허용 시간, signupOtp 는 가입 완료(03)의 인증번호 확인 뒤 허용 시간, changePhonePassword 는 A1
	 * (change_phone)·A6, withdrawalPassword 는 탈퇴(34)의 비밀번호 확인 뒤 허용 시간이다.
	 */
	public record Recent(Duration passwordSetOtp, Duration passwordSetPassword, Duration signupOtp,
			Duration changePhonePassword, Duration withdrawalPassword) {
	}

	/**
	 * 앱 관리자 인증 앱 확인(07 12.5절). keys 는 "번호:Base64 32바이트"를 쉼표로 이은 값이고 맨 앞이 새 암호화에 쓰는 열쇠다.
	 * issuer 는 인증 앱에 보이는 서비스 이름, challengeTtl 은 로그인 시도와 교체 후보의 유효 시간이다.
	 */
	public record AdminOtp(String keys, String issuer, Duration challengeTtl) {
	}

	public record Sms(Fake fake) {
	}

	/** 가짜 발송기(local·test 프로필 전용). testNumbers: 010 뒤 8자리 번호 → 고정 인증번호. */
	public record Fake(boolean enabled, Map<String, String> testNumbers) {

		public Fake {
			testNumbers = (testNumbers == null) ? Map.of() : Map.copyOf(testNumbers);
		}

	}

}
