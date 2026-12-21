package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** 04 · 본인 프로필 교체와 결과 복구, 승인·연결 상태에 따른 노출. */
class ProfileIntegrationTest extends BookingIntegrationTestSupport {

	private static final String PATH = "/api/v1/me/profile";

	private Map<String, Object> profile(String name) {
		return Map.of("name", name, "birthDate", today().minusYears(14).toString(), "gender", "male");
	}

	private Reply update(String token, Object key, Map<String, Object> input) throws Exception {
		var body = new HashMap<>(input);
		body.put("requestId", key);
		return call("PUT", PATH, token, body);
	}

	private Reply query(String token, Object key, Map<String, Object> input) throws Exception {
		return post("/api/v1/command-results/query", token,
				Map.of("operation", "update_profile", "requestId", key, "input", input));
	}

	@Test
	void onlyCompletedMemberCanReadOrWriteOwnProfileResult() throws Exception {
		String incomplete = otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString();
		String admin = newAdmin(null).token();
		String token = newMemberToken();
		UUID key = UUID.randomUUID();
		var input = profile("수정");
		assertFailure(update(null, key, input), 401, "SESSION_INVALID");
		assertFailure(update(incomplete, key, input), 403, "SIGNUP_INCOMPLETE");
		assertFailure(update(admin, key, input), 403, "ACCESS_DENIED");
		assertFailure(query(admin, key, input), 403, "ACCESS_DENIED");
		assertFailure(query(incomplete, key, input), 403, "SIGNUP_INCOMPLETE");
		assertThat(logout(token).status()).isEqualTo(200);
		assertFailure(update(token, key, input), 401, "SESSION_INVALID");
		assertThat(count("select count(*) from app.command_results where request_id = ?", key)).isZero();
	}

	@Test
	void invalidOrPartialInputAndDayBeforeFourteenLeaveNoEffect() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		UUID id = UUID.fromString(person.path("memberId").asString());
		UUID key = UUID.randomUUID();
		var input = profile("수정");
		assertFailure(call("PUT", PATH, token, input), 400, "INVALID_INPUT");
		for (String field : input.keySet()) {
			var bad = new HashMap<>(input);
			bad.remove(field);
			assertFailure(update(token, key, bad), 400, "INVALID_INPUT");
			bad.put(field, null);
			assertFailure(update(token, key, bad), 400, "INVALID_INPUT");
		}
		for (Map<String, ?> patch : List.of(Map.of("phone", newPhone()), Map.of("memberId", id),
				Map.of("name", " \t\n"), Map.of("name", 123), Map.of("gender", "other"),
				Map.of("birthDate", "2001-02-29"), Map.of("birthDate", "2000-1-1"),
				Map.of("birthDate", List.of(2000, 1, 1)))) {
			var bad = new HashMap<>(input);
			bad.putAll(patch);
			assertFailure(update(token, key, bad), 400, "INVALID_INPUT");
			assertFailure(query(token, key, bad), 400, "INVALID_INPUT");
		}
		var young = new HashMap<>(input);
		young.put("birthDate", today().minusYears(14).plusDays(1).toString());
		assertFailure(update(token, key, young), 400, "INVALID_INPUT");
		assertThat(query(token, key, young).data().path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(count("select count(*) from app.command_results where request_id = ?", key)).isZero();
		assertThat(text("select name from app.members where id = ?", id)).isEqualTo(PROFILE_NAME);
		assertThat(update(token, key, input).status()).isEqualTo(200);
	}

	@Test
	void onlyCanonicalUuidStringsAreRequestKeysForProfileAndQuery() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		UUID member = UUID.fromString(person.path("memberId").asString());
		String key = UUID.randomUUID().toString();
		var input = profile("이름");
		for (Object invalid : List.of("A".repeat(22) + "==", "A".repeat(22), "1-1-1-1-1", " " + key, key + " ",
				key.replace("-", ""), "{" + key + "}", 123, List.of(key))) {
			assertFailure(update(token, invalid, input), 400, "INVALID_INPUT");
			assertFailure(query(token, invalid, input), 400, "INVALID_INPUT");
		}
		assertThat(text("select name from app.members where id=?", member)).isEqualTo(PROFILE_NAME);
		assertThat(count("select count(*) from app.command_results where actor_id=? and operation='update_profile'",
				member)).isZero();
		assertThat(update(token, key.toUpperCase(), input).status()).isEqualTo(200);
		assertThat(query(token, key, input).data().path("state").asString()).isEqualTo("DONE");
	}

	@Test
	void unicodeWhitespaceIsTrimmedOnlyAtTheEdgesForStorageRetryAndRecovery() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		UUID id = UUID.fromString(person.path("memberId").asString());
		UUID key = UUID.randomUUID();
		String spaces = "\u00a0\u0085\u2007\u202f\u3000\t \n";
		for (String blank : List.of("\u00a0", "\u2007", "\u202f", "\u0085", spaces)) {
			assertFailure(update(token, key, profile(blank)), 400, "INVALID_INPUT");
			assertFailure(query(token, key, profile(blank)), 400, "INVALID_INPUT");
		}
		assertThat(count("select count(*) from app.command_results where request_id=?", key)).isZero();
		assertThat(text("select name from app.members where id=?", id)).isEqualTo(PROFILE_NAME);
		String name = "윤  가\u00a0람";
		var padded = profile(spaces + name + spaces);
		assertThat(update(token, key, padded).status()).isEqualTo(200);
		assertThat(text("select name from app.members where id=?", id)).isEqualTo(name);
		assertThat(update(token, key, profile(name)).status()).isEqualTo(200);
		assertThat(query(token, key, padded).data().path("state").asString()).isEqualTo("DONE");
		assertThat(query(token, key, profile(name)).data().path("state").asString()).isEqualTo("DONE");
		assertFailure(query(token, key, profile("윤 가 람")), 409, "REQUEST_CONFLICT");
		assertThat(count("select count(*) from app.command_results where request_id=?", key)).isOne();
	}

	@Test
	void databaseNormalizesTheSameWhitespaceWithoutHttpBinding() throws Exception {
		String sql = """
				select private.profile_input(jsonb_build_object('name', ?, 'birth_date', '2000-01-01',
					'gender', 'male')) ->> 'name'""";
		String spaces = "\t\u2007\u00a0\u0085\u202f\u3000";
		assertThat(text(sql, spaces + "이\u00a0  름" + spaces)).isEqualTo("이\u00a0  름");
		assertThatThrownBy(() -> text(sql, spaces)).isInstanceOf(SQLException.class)
			.extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("GA002");
	}

	@Test
	void sameKeyConcurrentRetryAndRecoveryAcrossSessionsNeverOverwriteLaterEdit() throws Exception {
		String phone = newPhone();
		JsonNode person = registerMember(phone, PASSWORD);
		String token = person.path("accessToken").asString();
		UUID id = UUID.fromString(person.path("memberId").asString());
		String otherSession = login(phone, PASSWORD).data().path("accessToken").asString();
		UUID key = UUID.randomUUID();
		var input = profile("  새 이름  ");
		for (Reply r : concurrently(6, i -> () -> update(i % 2 == 0 ? token : otherSession, key, input))) {
			assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
			assertThat(r.data().size()).isOne();
			assertThat(r.data().path("memberId").asString()).isEqualTo(id.toString());
		}
		assertThat(count("select count(*) from app.members where id=? and phone=? and name='새 이름' "
				+ "and birth_date=? and gender='male'", id, normalized(phone), today().minusYears(14))).isOne();
		assertThat(count("select count(*) from app.command_results where request_id=? and actor_id=? "
				+ "and operation='update_profile' and result_ref=? and result_code='OK'", key, id, id)).isOne();
		assertThat(update(token, UUID.randomUUID(), profile("현재")).status()).isEqualTo(200);
		assertThat(update(token, key, profile("새 이름")).status()).isEqualTo(200);
		assertThat(text("select name from app.members where id=?", id)).isEqualTo("현재");
		Reply done = query(otherSession, key, profile("새 이름"));
		assertThat(done.data().path("state").asString()).isEqualTo("DONE");
		assertThat(done.data().path("result").path("memberId").asString()).isEqualTo(id.toString());
		assertThat(query(newMemberToken(), key, input).data().path("state").asString()).isEqualTo("UNKNOWN");
		assertFailure(update(token, key, profile("충돌")), 409, "REQUEST_CONFLICT");
		assertFailure(query(token, key, profile("충돌")), 409, "REQUEST_CONFLICT");
		assertFailure(post("/api/v1/command-results/query", token, Map.of("operation", "update_profile",
				"requestId", key, "centerId", UUID.randomUUID(), "input", input)), 400, "INVALID_INPUT");
	}

	@Test
	void logoutWhileWaitingForRequestKeyRejectsTheWrite() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		UUID id = UUID.fromString(person.path("memberId").asString());
		UUID key = UUID.randomUUID();
		try (Connection c = deployConnection(); var worker = Executors.newSingleThreadExecutor()) {
			c.setAutoCommit(false);
			// E1도 회원 행을 잠그므로 그보다 앞선 R 잠금에서 04를 기다리게 한다.
			exec(c, "select private.lock_request_key('member', ?, 'update_profile', ?)", id, key);
			var pending = worker.submit(() -> update(token, key, profile("저장 안 됨")));
			awaitLockWaiters(1);
			assertThat(logout(token).status()).isEqualTo(200);
			c.rollback();
			assertFailure(pending.get(10, TimeUnit.SECONDS), 401, "SESSION_INVALID");
		}
		assertThat(count("select count(*) from app.command_results where request_id=?", key)).isZero();
		assertThat(text("select name from app.members where id=?", id)).isEqualTo(PROFILE_NAME);
	}

	@Test
	void lockTimeoutRollsBackAndAllowsSameKeyRetry() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		UUID id = UUID.fromString(person.path("memberId").asString());
		UUID key = UUID.randomUUID();
		var input = profile("변경");
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			exec(c, "select 1 from app.members where id=? for no key update", id);
			assertFailure(update(token, key, input), 503, "TEMPORARILY_UNAVAILABLE");
			assertThat(query(token, key, input).data().path("state").asString()).isEqualTo("UNKNOWN");
			assertThat(text("select name from app.members where id=?", id)).isEqualTo(PROFILE_NAME);
			c.rollback();
		}
		assertThat(update(token, key, input).status()).isEqualTo(200);
		assertThat(query(token, key, input).data().path("state").asString()).isEqualTo("DONE");
	}

	@Test
	void newProfileInvalidatesPendingReviewAndOnlyActiveLinkShowsLatest() throws Exception {
		String token = newMemberToken();
		Gym g = newGym("프로필");
		UUID j = join(token, g.center());
		JsonNode old = candidates(g.admin(), g.center(), j).data();
		assertThat(update(token, UUID.randomUUID(), profile("승인 전")).status()).isEqualTo(200);
		assertThat(candidates(g.admin(), g.center(), j).data().path("profileVersion"))
			.isNotEqualTo(old.path("profileVersion"));
		assertFailure(approve(g.admin(), g.center(), j, "new", old.path("review").asString(), null, null,
				UUID.randomUUID()), 409, "STATE_CHANGED");
		approveOk(g.admin(), g.center(), j);
		String m = approvedLink(g.admin(), g.center(), j).data().path("centerMemberId").asString();
		String path = "/api/v1/admin/centers/" + g.center() + "/members/" + m;
		assertThat(update(token, UUID.randomUUID(), profile("등록 중")).status()).isEqualTo(200);
		assertThat(call("GET", path, g.admin().token(), null).data().path("name").asString()).isEqualTo("등록 중");
		assertThat(post(path + "/disconnect", g.admin().token(), Map.of("requestId", UUID.randomUUID())).status())
			.isEqualTo(200);
		assertThat(update(token, UUID.randomUUID(), profile("연결 후")).status()).isEqualTo(200);
		assertThat(call("GET", path, g.admin().token(), null).data().path("name").asString()).isEqualTo("등록 중");
		assertThat(registered(g, token).centerMemberId().toString()).isEqualTo(m);
		assertThat(call("GET", path, g.admin().token(), null).data().path("name").asString()).isEqualTo("연결 후");
	}

}
