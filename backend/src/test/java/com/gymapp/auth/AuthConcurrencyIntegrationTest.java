package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.RepeatedTest;

import tools.jackson.databind.JsonNode;

/**
 * 비밀번호 실패 제한의 동시 요청 시험(사용자 결정 2026-12-20, 재검증 지적 1). 실제 스레드로 같은 순간에 요청을 보내도
 * 예약 → 비교 → 확정 구조 때문에 잠금 시간 안의 비밀번호 비교가 번호별·세션별 5회를 넘지 않는지 본다. 35 의 행은
 * 확정된 실패와 결과 미정 예약뿐이므로(맞은 예약은 지운다) 행 수가 곧 틀린 비교 횟수다. 안정성을 보려고 3회 반복한다.
 * IP별 상한의 동시 시험은 상한을 낮춘 문맥이 필요해 {@link AuthIpLimitIntegrationTest} 에 둔다.
 * 흔들린 시계 시험은 요청마다 시각을 0~50ms 앞당겨, 늦게 잠금을 얻은 요청의 시각이 먼저 예약된 행보다 이른 경우를
 * 만든다(재검증 지적 2026-12-20: 판정 시각을 잠금 뒤 단조 증가로 올리는지).
 */
class AuthConcurrencyIntegrationTest extends AuthIntegrationTestSupport {

	private static final String PASSWORD = "Abcdef1!";

	private static final String WRONG = "Wrong123!";

	private static final int BURST = 15;

	@RepeatedTest(3)
	void concurrentWrongPasswordsCompareAtMostFiveTimes() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		double okBefore = counter("gym.auth.login", "ok");

		List<Reply> replies = concurrently(BURST, i -> () -> login(phone, WRONG));

		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 429));
		// 비교까지 간 요청은 정확히 5건이고 모두 실패로 확정됐다(결과 미정으로 남은 행 없음)
		assertThat(rows(phone, "failed", null)).isEqualTo(5);
		assertThat(rows(phone, "pending", null)).isZero();
		// INVALID_INPUT 은 비교한 5건 가운데 상한에 닿기 전의 것뿐이다(동시 예약까지 세므로 0~4건)
		assertThat(countStatus(replies, 400)).isLessThanOrEqualTo(4);
		assertThat(countStatus(replies, 429)).isGreaterThanOrEqualTo(BURST - 5);
		// 상한 뒤에는 맞는 비밀번호도 거절된다
		assertFailure(login(phone, PASSWORD), 429, "LOGIN_LOCKED");
		assertThat(counter("gym.auth.login", "ok")).isEqualTo(okBefore);
		assertThat(rows(phone, null, null)).isEqualTo(5);
	}

	@RepeatedTest(3)
	void correctPasswordInsideConcurrentBurstCannotPassTheLimit() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		int correctIndex = 11; // 15개 가운데 12번째

		List<Reply> replies = concurrently(BURST, i -> () -> login(phone, (i == correctIndex) ? PASSWORD : WRONG));

		Reply correct = replies.get(correctIndex);
		assertThat(correct.status()).isIn(200, 429);
		assertThat(rows(phone, "pending", null)).isZero();
		// 해제된 행 = 맞는 비밀번호가 성공하기 전에 예약된 틀린 시도. 성공도 5칸 가운데 하나를 썼으므로 4건 이하
		int cleared = rows(phone, null, true);
		int uncleared = rows(phone, null, false);
		assertThat(cleared).isLessThanOrEqualTo(4);
		assertThat(uncleared).isLessThanOrEqualTo(5);
		if (correct.status() == 429) {
			// 이미 5건이 예약된 뒤에 도착했다: 성공 없음, 해제 없음
			assertFailure(correct, 429, "LOGIN_LOCKED");
			assertThat(countStatus(replies, 200)).isZero();
			assertThat(cleared).isZero();
			assertThat(uncleared).isEqualTo(5);
		}
		else {
			// 5칸 안에 들어 성공했다: 그 전의 틀린 시도는 모두 해제됐고 성공은 하나뿐이다
			assertThat(countStatus(replies, 200)).isEqualTo(1);
		}
		// 남은 행은 모두 확정된 실패다(맞은 예약은 지워졌다). 틀린 비교는 성공 전 4건 이하, 성공 뒤 5건 이하
		assertThat(rows(phone, "failed", null)).isEqualTo(cleared + uncleared);
	}

	@RepeatedTest(3)
	void concurrentPasswordChecksCompareAtMostFiveTimesPerSession() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode session = login(phone, PASSWORD).data();
		String token = session.path("accessToken").asString();
		UUID sessionId = UUID.fromString(session.path("sessionId").asString());

		List<Reply> replies = concurrently(12, i -> () -> passwordCheck(token, WRONG));

		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 429));
		assertThat(sessionRows(sessionId, "failed")).isEqualTo(5);
		assertThat(sessionRows(sessionId, "pending")).isZero();
		assertThat(countStatus(replies, 400)).isLessThanOrEqualTo(4);
		assertFailure(passwordCheck(token, PASSWORD), 429, "LOGIN_LOCKED");
		// 다른 세션은 영향이 없다
		String other = login(phone, PASSWORD).data().path("accessToken").asString();
		assertThat(passwordCheck(other, PASSWORD).status()).isEqualTo(200);
	}

	// ---------------------------------------------------------------- 흔들린 시계(요청마다 -0~50ms)

	@RepeatedTest(3)
	void jitteredClockConcurrentWrongPasswordsCompareAtMostFiveTimes() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		List<Reply> replies = withJitter(() -> concurrently(BURST, i -> () -> login(phone, WRONG)));

		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 429));
		assertThat(rows(phone, "failed", null)).isEqualTo(5);
		assertThat(rows(phone, "pending", null)).isZero();
		assertThat(countStatus(replies, 429)).isGreaterThanOrEqualTo(BURST - 5);
		// 잠금 해제까지 남은 초는 잠금 시간(900초)을 넘지 않는다
		assertThat(replies).filteredOn(r -> r.status() == 429)
			.allSatisfy(r -> assertThat(retryAfter(r)).isBetween(1L, 900L));
		assertFailure(login(phone, PASSWORD), 429, "LOGIN_LOCKED");
	}

	@RepeatedTest(3)
	void jitteredClockCorrectPasswordInsideBurstCannotPassTheLimit() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		int correctIndex = 11;
		List<Reply> replies = withJitter(
				() -> concurrently(BURST, i -> () -> login(phone, (i == correctIndex) ? PASSWORD : WRONG)));

		assertThat(replies.get(correctIndex).status()).isIn(200, 429);
		assertThat(rows(phone, "pending", null)).isZero();
		// 성공 전 틀린 비교(해제됨)는 4건 이하, 성공 뒤(미해제)는 5건 이하. 성공은 연속 실패 수를 초기화하므로(사용자 결정)
		// 합계는 5 를 넘을 수 있다. 성공 시점에 비교 중이던 예약은 해제하지 않고 성공 뒤 실패로 센다.
		int cleared = rows(phone, null, true);
		int uncleared = rows(phone, null, false);
		assertThat(cleared).isLessThanOrEqualTo(4);
		assertThat(uncleared).isLessThanOrEqualTo(5);
		assertThat(rows(phone, "failed", null)).isEqualTo(cleared + uncleared);
		if (replies.get(correctIndex).status() == 429) {
			assertThat(cleared).isZero();
			assertThat(uncleared).isEqualTo(5);
		}
	}

	@RepeatedTest(3)
	void jitteredClockConcurrentPasswordChecksCompareAtMostFiveTimes() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode session = login(phone, PASSWORD).data();
		String token = session.path("accessToken").asString();
		UUID sessionId = UUID.fromString(session.path("sessionId").asString());

		List<Reply> replies = withJitter(() -> concurrently(12, i -> () -> passwordCheck(token, WRONG)));

		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 429));
		assertThat(sessionRows(sessionId, "failed")).isEqualTo(5);
		assertThat(sessionRows(sessionId, "pending")).isZero();
		assertFailure(passwordCheck(token, PASSWORD), 429, "LOGIN_LOCKED");
	}

	/** 번호의 login 행 수. status·cleared 가 null 이면 그 조건을 보지 않는다. */
	private static int rows(String phone, String status, Boolean cleared) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement("""
				select count(*) from private.password_failures
				where kind = 'login' and phone = ? and (cast(? as text) is null or status = ?)
				  and (cast(? as boolean) is null or (cleared_at is not null) = ?)""")) {
			ps.setString(1, normalized(phone));
			ps.setString(2, status);
			ps.setString(3, status);
			ps.setObject(4, cleared);
			ps.setObject(5, cleared);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

	private static int sessionRows(UUID sessionId, String status) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement("""
				select count(*) from private.password_failures
				where kind = 'password_check' and session_id = ? and status = ?""")) {
			ps.setObject(1, sessionId);
			ps.setString(2, status);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getInt(1);
			}
		}
	}

}
