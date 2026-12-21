package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = { "gym.auth.phone-status.global-window-max=3", "gym.auth.phone-status.global-daily-max=5" })
class PhoneStatusGlobalLimitIntegrationTest extends CenterIntegrationTestSupport {

	private Reply lookup() throws Exception {
		return post("/api/v1/auth/phone-status", null, Map.of("phone", newPhone()));
	}

	@Test
	void concurrentGlobalLimitCountsOnlyAcceptedLookupsAndRollsOverAtBothBoundaries() throws Exception {
		this.clock.advance(Duration.ofDays(500));
		List<Reply> replies = concurrently(16, i -> this::lookup);
		assertThat(countStatus(replies, 200)).isEqualTo(3);
		assertThat(countStatus(replies, 429)).isEqualTo(13);
		assertThat(retryAfter(lookup())).isEqualTo(60);
		this.clock.advance(Duration.ofMinutes(1));
		assertThat(lookup().status()).isEqualTo(200);
		assertThat(lookup().status()).isEqualTo(200);
		Reply rejected = lookup();
		assertFailure(rejected, 429, "PHONE_STATUS_RATE_LIMITED");
		assertThat(retryAfter(rejected)).isEqualTo(86400 - 60);
		assertThat(count("select count(*) from private.phone_status_lookups where checked_at between ? and ?",
				odt(this.clock.base().minusSeconds(60)), odt(this.clock.base()))).isEqualTo(5);
		this.clock.advance(Duration.ofSeconds(86400 - 60));
		assertThat(lookup().status()).isEqualTo(200);
	}

}
