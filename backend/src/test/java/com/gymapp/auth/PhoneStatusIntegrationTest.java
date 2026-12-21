package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

/** 01 공개 조회. 기본 상한과 같은 DB의 A1·02·03·34를 함께 확인한다. */
@TestPropertySource(properties = "gym.jobs.enabled=false")
class PhoneStatusIntegrationTest extends CenterIntegrationTestSupport {

	private static final String PATH = "/api/v1/auth/phone-status";

	@Autowired
	OtpCodes codes;

	@BeforeEach
	void nextDay() {
		// 별도 앱 문맥의 시험 시계를 옮겨 같은 IP의 이전 시험 결과와 분리한다.
		this.clock.advance(Duration.ofDays(2));
	}

	private Reply status(String phone) throws Exception {
		return post(PATH, null, Map.of("phone", phone));
	}

	private void expect(Reply reply, boolean registered) {
		assertThat(reply.status()).as(reply.body().toString()).isEqualTo(200);
		assertThat(reply.data()).isEqualTo(this.objectMapper.valueToTree(Map.of("registered", registered)));
	}

	private static void limited(Reply reply, long seconds) {
		assertFailure(reply, 429, "PHONE_STATUS_RATE_LIMITED");
		assertThat(reply.body().path("error").path("retryable").asBoolean()).isTrue();
		assertThat(retryAfter(reply)).isEqualTo(seconds);
	}

	@Test
	void onlyCompletedPhoneIsTrueAndPublicLookupIsIndependentOfSession() throws Exception {
		String phone = newPhone();
		expect(status(phone), false);
		assertFailure(signupStatus(null), 401, "SESSION_INVALID");
		assertThat(count("select count(*) from private.otp_challenges where phone=?", normalized(phone))).isZero();
		String token = registerWithPassword(phone, PASSWORD).path("accessToken").asString();
		expect(status(phone), false);
		expect(signupStatus(token), false);
		assertThat(completeSignup(token, signupBody(UUID.randomUUID())).status()).isEqualTo(200);
		expect(status(phone), true);
		expect(signupStatus(token), true);
		expect(post(PATH, token, Map.of("phone", newPhone())), false);
		expect(post(PATH, newAdmin(null).token(), Map.of("phone", phone)), true);
		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		assertThat(withdraw(token).status()).isEqualTo(200);
		expect(status(phone), false);
		assertFailure(signupStatus(token), 401, "SESSION_INVALID");
	}

	@Test
	void acceptsDomesticStringInBodyOnlyAndDoesNotCountMalformedCalls() throws Exception {
		String phone = newPhone();
		long before = count("select count(*) from private.phone_status_lookups");
		for (String bad : List.of("", "0101234567", "010-1234-5678", "01112345678", normalized(phone), "+" + normalized(phone))) {
			assertFailure(status(bad), 400, "INVALID_INPUT");
		}
		assertFailure(post(PATH, null, Map.of()), 400, "INVALID_INPUT");
		assertFailure(post(PATH, null, Map.of("phone", phone, "requestId", UUID.randomUUID())), 400, "INVALID_INPUT");
		assertFailure(post(PATH + "?extra=1", null, Map.of("phone", phone)), 400, "INVALID_INPUT");
		assertFailure(call("GET", PATH, null, null), 401, "SESSION_INVALID");
		assertThat(count("select count(*) from private.phone_status_lookups")).isEqualTo(before);
	}

	@Test
	void registeredAndUnknownUseSameLimitsRetryAndIndependentOtpBudget() throws Exception {
		String phone = newPhone();
		String token = registerMember(phone, PASSWORD).path("accessToken").asString();
		String unknown = newPhone();
		double ok = counter("gym.auth.phone.status", "ok");
		double blocked = counter("gym.auth.phone.status", "rate_limited");
		for (int i = 0; i < 5; i++) {
			expect(status(phone), true);
			expect(status(unknown), false);
		}
		limited(status(phone), 3600);
		limited(status(unknown), 3600);
		assertThat(counter("gym.auth.phone.status", "ok")).isEqualTo(ok + 10);
		assertThat(counter("gym.auth.phone.status", "rate_limited")).isEqualTo(blocked + 2);
		assertThat(sendOtp(unknown, "sign_in").status()).isEqualTo(200);
		assertFailure(sendOtp(unknown, "sign_in"), 429, "OTP_RATE_LIMITED");
		expect(signupStatus(token), true);
		assertThat(login(phone, PASSWORD).status()).isEqualTo(200);
		this.clock.advance(Duration.ofMinutes(60).minusMillis(1));
		limited(status(phone), 1);
		this.clock.advance(Duration.ofMillis(1));
		for (int i = 0; i < 5; i++) {
			expect(status(phone), true);
		}
		limited(status(phone), 23 * 3600);
		assertThat(count("select count(*) from private.phone_status_lookups where phone_hash=?",
				this.codes.lookupPhoneHash(normalized(phone)))).isEqualTo(10);
		this.clock.advance(Duration.ofHours(23));
		expect(status(phone), true);
	}

	@Test
	void concurrentPhoneAndIpRequestsNeverExceedEitherCap() throws Exception {
		String phone = newPhone();
		List<Reply> same = withJitter(() -> concurrently(12, i -> () -> status(phone)));
		assertThat(countStatus(same, 200)).isEqualTo(5);
		assertThat(countStatus(same, 429)).isEqualTo(7);
		List<Reply> many = withJitter(() -> concurrently(24, i -> () -> status(newPhone())));
		assertThat(countStatus(many, 200)).isEqualTo(15);
		assertThat(countStatus(many, 429)).isEqualTo(9);
		assertThat(count("select count(*) from private.phone_status_lookups where checked_at between ? and ?",
				odt(this.clock.base().minusSeconds(1)), odt(this.clock.base()))).isEqualTo(20);
		limited(status(newPhone()), 3600);
		this.clock.advance(Duration.ofHours(1));
		expect(status(newPhone()), false);
	}

	@Test
	void storesOnlySeparateHmacIdentifiersAndPrunesAtTwentyFourHours() throws Exception {
		String phone = newPhone();
		expect(status(phone), false);
		byte[] hash = this.codes.lookupPhoneHash(normalized(phone));
		assertThat(count("select count(*) from private.phone_status_lookups where phone_hash=? and client_ip_hash=?",
				hash, this.codes.lookupIpHash("127.0.0.1"))).isOne();
		assertThat(text("""
				select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
				where table_schema='private' and table_name='phone_status_lookups'"""))
			.isEqualTo("id,phone_hash,client_ip_hash,checked_at,created_at");
		assertThat(count("select count(*) from pg_class where oid='private.phone_status_lookups'::regclass "
				+ "and relrowsecurity and relforcerowsecurity and relowner='gym_deploy'::regrole")).isOne();
		assertThat(count("""
				select count(*) from pg_roles where rolname='gym_registered_lookup' and not (rolcanlogin or rolinherit
				or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or has_schema_privilege(rolname,'private','CREATE')
				or has_column_privilege(rolname,'app.members','name','SELECT'))
				and has_column_privilege(rolname,'app.members','phone','SELECT')""")).isOne();
		assertThat(count("""
				select count(*) from pg_proc where pronamespace='private'::regnamespace and proname='is_registered'
				and proowner='gym_registered_lookup'::regrole and prosecdef and proconfig @> array['search_path=""']
				and has_function_privilege('gym_app',oid,'execute')""")).isOne();
		assertThat(count("""
				select count(*) from information_schema.column_privileges where table_schema='private'
				and table_name='phone_status_lookups' and grantee='gym_auth_prune'
				and column_name in ('phone_hash','client_ip_hash')""")).isZero();
		try (Connection app = appConnection(); Connection seed = deployConnection()) {
			for (String sql : List.of("select * from private.phone_status_lookups",
					"delete from private.phone_status_lookups", "set role gym_registered_lookup")) {
				assertThatThrownBy(() -> exec(app, sql)).isInstanceOf(SQLException.class)
					.extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("42501");
			}
			var now = odt(java.time.Instant.now().minusSeconds(5));
			var cutoff = now.minusHours(24);
			for (var at : List.of(cutoff.minusSeconds(1), cutoff, cutoff.plusNanos(1000))) {
				exec(seed, "insert into private.phone_status_lookups(phone_hash,client_ip_hash,checked_at) values(?,?,?)",
						hash, this.codes.lookupIpHash("test"), at);
			}
			exec(app, "select private.prune_auth(?,604800)", now);
			exec(app, "select private.prune_auth(?,604800)", now);
			assertThat(count("select count(*) from private.phone_status_lookups where phone_hash=?", hash)).isEqualTo(2);
			assertThat(count("select count(*) from private.phone_status_lookups where phone_hash=? and checked_at<=?",
					hash, cutoff)).isZero();
		}
	}

}
