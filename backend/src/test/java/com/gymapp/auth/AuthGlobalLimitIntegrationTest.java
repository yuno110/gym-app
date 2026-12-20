package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/**
 * 전체 창·전체 24시간·번호별 24시간 발송 제한의 HTTP 수준 시험(결정 D10). 이 클래스만 상한을 낮춘 별도 앱 문맥을
 * 쓰고, 시험마다 시험 시계를 다른 시험과 겹치지 않는 먼 미래의 빈 구간으로 옮긴다.
 */
@TestPropertySource(properties = { "gym.auth.otp.limits.global-window-max=3", "gym.auth.otp.limits.global-daily-max=5",
		"gym.auth.otp.limits.phone-daily-max=4" })
class AuthGlobalLimitIntegrationTest extends AuthIntegrationTestSupport {

	@BeforeEach
	void moveToEmptyTimeRegion() {
		this.clock.advance(Duration.ofDays(45_000));
	}

	@Test
	void globalWindowAndGlobalDailyLimitsApplyAcrossNumbers() throws Exception {
		double limitedBefore = counter("gym.auth.otp.send", "rate_limited");
		assertThat(sendOtp(newPhone(), "sign_in").status()).isEqualTo(200);
		// 미가입 찾기 거절도 전체 제한에 센다
		assertFailure(sendOtp(newPhone(), "reset"), 409, "NOT_REGISTERED");
		assertThat(sendOtp(newPhone(), "sign_in").status()).isEqualTo(200);
		Reply windowLimited = sendOtp(newPhone(), "sign_in");
		assertFailure(windowLimited, 429, "OTP_RATE_LIMITED");
		assertThat(retryAfter(windowLimited)).isEqualTo(60);

		// 1분 창이 비면 다시 보내지만 24시간 5건에 닿으면 막힌다
		this.clock.advance(Duration.ofSeconds(61));
		assertThat(sendOtp(newPhone(), "sign_in").status()).isEqualTo(200);
		assertThat(sendOtp(newPhone(), "sign_in").status()).isEqualTo(200);
		this.clock.advance(Duration.ofSeconds(61));
		Reply dailyLimited = sendOtp(newPhone(), "sign_in");
		assertFailure(dailyLimited, 429, "OTP_RATE_LIMITED");
		assertThat(retryAfter(dailyLimited)).isEqualTo(86_400 - 122);
		assertThat(counter("gym.auth.otp.send", "rate_limited")).isEqualTo(limitedBefore + 2);

		// 가장 오래된 건이 24시간 창 밖으로 나가면 다시 보낸다
		this.clock.advance(Duration.ofSeconds(86_400 - 122));
		assertThat(sendOtp(newPhone(), "sign_in").status()).isEqualTo(200);
	}

	@Test
	void perPhoneDailyLimitApplies() throws Exception {
		String phone = newPhone();
		for (int i = 0; i < 3; i++) {
			assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
			this.clock.advance(Duration.ofSeconds(61));
		}
		// 번호별 1시간 3건(시험 프로필)
		assertFailure(sendOtp(phone, "sign_in"), 429, "OTP_RATE_LIMITED");
		this.clock.advance(Duration.ofHours(1));
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		this.clock.advance(Duration.ofSeconds(61));
		// 번호별 24시간 4건(이 문맥 값): 1시간 창은 비어 있어도 막힌다
		Reply daily = sendOtp(phone, "sign_in");
		assertFailure(daily, 429, "OTP_RATE_LIMITED");
		assertThat(retryAfter(daily)).isEqualTo(86_400 - (3 * 61 + 3600 + 61));
	}

}
