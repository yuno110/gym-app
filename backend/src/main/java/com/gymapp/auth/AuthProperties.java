package com.gymapp.auth;

import java.time.Duration;
import java.util.Map;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 자체 인증 설정(application.yml 의 {@code gym.auth}). 값의 근거는 01 9장·결정 D9·D10 이고 키 이름은 이 단계에서 확정했다.
 */
@ConfigurationProperties("gym.auth")
public record AuthProperties(Jwt jwt, Duration refreshTokenTtl, Otp otp, Password password, Recent recent, Sms sms) {

	/** 접근 토큰: HS256 서명 키(Base64, 32바이트 이상), 발급자, 수명 15분. */
	public record Jwt(String secret, String issuer, Duration accessTokenTtl) {
	}

	public record Otp(String hashSecret, Duration ttl, Duration resendInterval, int maxAttempts, Limits limits) {
	}

	/** 인증번호 발송 제한(D10). 창은 지금 시각에서 거슬러 센 길이, 일일 상한은 24시간 창이다. */
	public record Limits(Duration phoneWindow, int phoneWindowMax, Duration ipWindow, int ipWindowMax,
			Duration globalWindow, int globalWindowMax, int phoneDailyMax, int globalDailyMax) {
	}

	public record Password(int bcryptStrength) {
	}

	/** 최근 인증 허용 시간(01 9장 비밀번호 다시 확인하기). */
	public record Recent(Duration passwordSetOtp, Duration changePhonePassword, Duration withdrawalPassword) {
	}

	public record Sms(Fake fake) {
	}

	/** 가짜 발송기(local·test 프로필 전용). testNumbers: 정규화 번호 → 고정 인증번호. */
	public record Fake(boolean enabled, Map<String, String> testNumbers) {

		public Fake {
			testNumbers = (testNumbers == null) ? Map.of() : Map.copyOf(testNumbers);
		}

	}

}
