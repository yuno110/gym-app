package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/**
 * IP별 제한의 HTTP 수준 시험(결정 D10, 사용자 결정 2026-12-20). 모든 요청이 같은 IP(127.0.0.1)에서 오므로
 * 이 클래스만 IP별 상한을 낮춘 별도 앱 문맥을 쓴다. 다른 시험의 행과 섞이지 않게 시험마다 시험 시계를 먼 미래의
 * 빈 구간으로 옮긴다(창은 판정 시각 이하의 행만 센다).
 */
@TestPropertySource(properties = { "gym.auth.otp.limits.ip-window-max=4", "gym.auth.password.lockout.ip-window-max=3" })
class AuthIpLimitIntegrationTest extends AuthIntegrationTestSupport {

	private static final String PASSWORD = "Abcdef1!";

	@BeforeEach
	void moveToEmptyTimeRegion() {
		this.clock.advance(Duration.ofDays(40_000));
	}

	@Test
	void unregisteredResetFromOneIpHitsTheIpLimit() throws Exception {
		// 미가입 번호 찾기도 IP별 제한에 센다(검증 지적 1). 제한 검사가 가입 여부 판정보다 먼저다.
		double notRegisteredBefore = counter("gym.auth.otp.send", "not_registered");
		double limitedBefore = counter("gym.auth.otp.send", "rate_limited");
		for (int i = 0; i < 4; i++) {
			assertFailure(sendOtp(newPhone(), "reset"), 409, "NOT_REGISTERED");
		}
		Reply limited = sendOtp(newPhone(), "reset");
		assertFailure(limited, 429, "OTP_RATE_LIMITED");
		assertThat(retryAfter(limited)).isEqualTo(3600);
		// 상한에 닿은 IP 는 가입 목적 발송도 막힌다
		assertFailure(sendOtp(newPhone(), "sign_in"), 429, "OTP_RATE_LIMITED");
		assertThat(counter("gym.auth.otp.send", "not_registered")).isEqualTo(notRegisteredBefore + 4);
		assertThat(counter("gym.auth.otp.send", "rate_limited")).isEqualTo(limitedBefore + 2);

		// 창(1시간)이 지나면 다시 받는다
		this.clock.advance(Duration.ofHours(1));
		assertFailure(sendOtp(newPhone(), "reset"), 409, "NOT_REGISTERED");
	}

	@Test
	void loginFailuresFromOneIpLockLoginForThatIp() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		double lockedBefore = counter("gym.auth.login", "locked");
		// 서로 다른 번호로 틀려도 같은 IP 의 실패로 센다(1시간 3회, 이 문맥 값)
		assertFailure(login(newPhone(), "Wrong123!"), 400, "INVALID_INPUT");
		assertFailure(login("12345", "Wrong123!"), 400, "INVALID_INPUT");
		Reply third = login(newPhone(), "Wrong123!");
		assertFailure(third, 429, "LOGIN_LOCKED");
		assertThat(retryAfter(third)).isEqualTo(3600);
		// IP 가 잠기면 맞는 비밀번호도 거절한다
		this.clock.advance(Duration.ofMinutes(30));
		Reply correct = login(phone, PASSWORD);
		assertFailure(correct, 429, "LOGIN_LOCKED");
		assertThat(retryAfter(correct)).isEqualTo(1800);
		assertThat(counter("gym.auth.login", "locked")).isEqualTo(lockedBefore + 2);
		// 인증번호 로그인은 막히지 않는다
		this.clock.advance(Duration.ofSeconds(61));
		assertThat(otpLogin(phone, OtpPurpose.SIGN_IN).path("accessToken").asString()).isNotBlank();
		// 가장 오래된 실패가 창 밖으로 나가면 다시 시도할 수 있다
		this.clock.advance(Duration.ofMinutes(29));
		assertThat(login(phone, PASSWORD).status()).isEqualTo(200);
	}

}
