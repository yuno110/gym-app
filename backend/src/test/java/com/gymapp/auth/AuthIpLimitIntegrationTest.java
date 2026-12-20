package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/**
 * IP별 제한의 HTTP 수준 시험(결정 D10, 사용자 결정 2026-12-20). 모든 요청이 같은 IP(127.0.0.1)에서 오므로
 * 이 클래스만 IP별 상한을 낮춘 별도 앱 문맥을 쓴다. 다른 시험의 행과 섞이지 않게 시험마다 시험 시계를 먼 미래의
 * 빈 구간으로 옮긴다(창은 판정 시각 이하의 행만 세고, 판정 시각은 5분 넘게 먼 미래 행으로 끌어올리지 않는다).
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

	// ---------------------------------------------------------------- 동시 요청(재검증 지적 1·2, 3회 반복)

	@RepeatedTest(3)
	void concurrentLoginsFromOneIpCompareAtMostTheIpLimit() throws Exception {
		// 서로 다른 번호 15개로 같은 IP 에서 동시에 틀린 로그인: 비교까지 가는 것은 IP 상한(이 문맥 3)건뿐
		List<Reply> replies = concurrently(15, i -> {
			String phone = newPhone();
			return () -> login(phone, "Wrong123!");
		});
		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 429));
		assertThat(countRows("password_failures", "failed_at")).isEqualTo(3);
		assertThat(countStatus(replies, 429)).isGreaterThanOrEqualTo(12);
	}

	@RepeatedTest(3)
	void concurrentOtpSendsFromOneIpStayWithinTheIpLimit() throws Exception {
		// 서로 다른 번호 15개로 같은 IP 에서 동시에 발송: IP 상한(이 문맥 4)건만 발송하고 나머지는 429
		List<Reply> replies = concurrently(15, i -> {
			String phone = newPhone();
			return () -> sendOtp(phone, "sign_in");
		});
		assertThat(countStatus(replies, 200)).isEqualTo(4);
		assertThat(replies).filteredOn(r -> r.status() != 200)
			.allSatisfy(r -> assertFailure(r, 429, "OTP_RATE_LIMITED"));
		assertThat(countRows("otp_challenges", "sent_at")).isEqualTo(4);
	}

	@RepeatedTest(2)
	void jitteredClockConcurrentLoginsFromOneIpCompareAtMostTheIpLimit() throws Exception {
		// 요청마다 시각이 0~50ms 앞당겨져도(잠금 순서와 시각 순서가 어긋나도) 같은 IP 의 비교는 IP 상한(3)건뿐
		List<Reply> replies = withJitter(() -> concurrently(30, i -> {
			String phone = newPhone();
			return () -> login(phone, "Wrong123!");
		}));
		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 429));
		assertThat(countRecentRows("password_failures", "failed_at")).isEqualTo(3);
		assertThat(replies).filteredOn(r -> r.status() == 429)
			.allSatisfy(r -> assertThat(retryAfter(r)).isBetween(1L, 3600L));
	}

	@RepeatedTest(2)
	void jitteredClockConcurrentOtpSendsFromOneIpStayWithinTheIpLimit() throws Exception {
		List<Reply> replies = withJitter(() -> concurrently(30, i -> {
			String phone = newPhone();
			return () -> sendOtp(phone, "sign_in");
		}));
		assertThat(countStatus(replies, 200)).isEqualTo(4);
		assertThat(replies).filteredOn(r -> r.status() != 200)
			.allSatisfy(r -> assertFailure(r, 429, "OTP_RATE_LIMITED"));
		assertThat(replies).filteredOn(r -> r.status() == 429)
			.allSatisfy(r -> assertThat(retryAfter(r)).isBetween(1L, 3600L));
		assertThat(countRecentRows("otp_challenges", "sent_at")).isEqualTo(4);
	}

	/** 흔들린 시계 시험의 행 수: 기준 시각 1초 전부터 기준 시각까지(흔들림 50ms, 판정 시각은 기준을 넘지 않는다). */
	private int countRecentRows(String table, String timeColumn) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement("select count(*) from private."
				+ table + " where " + timeColumn + " between ? and ?")) {
			ps.setObject(1, OffsetDateTime.ofInstant(this.clock.base().minusSeconds(1), ZoneOffset.UTC));
			ps.setObject(2, OffsetDateTime.ofInstant(this.clock.base(), ZoneOffset.UTC));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

	/** 이 시험의 빈 시간 구간(판정 시각 = 시험 시계)에 쓰인 행 수. */
	private int countRows(String table, String timeColumn) throws Exception {
		try (Connection c = deployConnection();
				PreparedStatement ps = c.prepareStatement(
						"select count(*) from private." + table + " where " + timeColumn + " = ?")) {
			ps.setObject(1, OffsetDateTime.ofInstant(this.clock.instant(), ZoneOffset.UTC));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

}
