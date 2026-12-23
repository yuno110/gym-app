package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** 31과 X2의 푸시 설정. */
class PushPreferenceIntegrationTest extends PushSupport {

	static final List<String> KINDS = List.of("registration", "disconnected", "booked", "promoted", "booking_cancelled", "wait_ended",
			"class_cancelled", "class_reminder", "pass_issued", "pass_changed", "pass_expiring", "announcement");

	private static Map<String, Object> pref(Object kind, Object enabled) {
		return map("kind", kind, "enabled", enabled);
	}

	private JsonNode profile(String token) throws Exception {
		return data(call("GET", "/api/v1/me", token, null));
	}

	private static List<String> off(JsonNode profile) {
		assertThat(ids(profile.path("items"), "kind")).isEqualTo(KINDS);
		List<String> off = new ArrayList<>();
		profile.path("items").forEach(i -> {
			assertThat(i.propertyNames()).containsExactlyInAnyOrder("kind", "enabled");
			if (!i.path("enabled").asBoolean()) off.add(i.path("kind").asString());
		});
		return off;
	}

	private void save(String token, Object enabled, Object items) throws Exception {
		Reply r = preferences(token, enabled, items, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		assertThat(r.data().isObject() && r.data().isEmpty()).isTrue();
	}

	@Test
	void twelveKindsInOrderStartOnAndPartialChangesKeepTheRest() throws Exception {
		String token = newMemberToken();
		assertThat(profile(token).path("pushEnabled").asBoolean()).isTrue();
		assertThat(off(profile(token))).isEmpty();
		save(token, null, List.of(pref("announcement", false), pref("booked", false)));
		assertThat(profile(token).path("pushEnabled").asBoolean()).isTrue();
		assertThat(off(profile(token))).containsExactly("booked", "announcement");
		save(token, false, null);
		assertThat(profile(token).path("pushEnabled").asBoolean()).isFalse();
		assertThat(off(profile(token))).containsExactly("booked", "announcement");
		save(token, true, List.of(pref("booked", true), pref("registration", false)));
		assertThat(profile(token).path("pushEnabled").asBoolean()).isTrue();
		assertThat(off(profile(token))).containsExactly("registration", "announcement");
		// 전체값이 있으면 빈 배열은 보내지 않은 것과 같다.
		save(token, false, List.of());
		assertThat(off(profile(token))).containsExactly("registration", "announcement");
	}

	@Test
	void rejectsUnknownDuplicateAndWronglyTypedInputWithoutChange() throws Exception {
		String token = newMemberToken();
		List<Object[]> bad = List.of(new Object[] { null, null }, new Object[] { null, List.of() }, new Object[] { "true", null },
				new Object[] { 1, null }, new Object[] { true, List.of(pref("marketing", true)) },
				new Object[] { true, List.of(pref("booked", true), pref("booked", true)) }, new Object[] { true, List.of(pref("booked", "true")) },
				new Object[] { true, List.of(pref("booked", null)) }, new Object[] { true, List.of(pref(null, true)) },
				new Object[] { true, List.of(Map.of("kind", "booked")) }, new Object[] { true, List.of("booked") },
				new Object[] { true, Map.of("booked", true) }, new Object[] { true, List.of(map("kind", "booked", "enabled", true, "x", 1)) });
		for (Object[] input : bad) {
			assertFailure(preferences(token, input[0], input[1], UUID.randomUUID()), 400, "INVALID_INPUT");
			Reply asked = x8(token, "set_push_preferences", UUID.randomUUID(), null, map("pushEnabled", input[0], "items", input[1]));
			assertFailure(asked, 400, "INVALID_INPUT");
		}
		assertFailure(preferences(token, true, null, null), 400, "INVALID_INPUT");
		assertFailure(call("PUT", "/api/v1/me/push-preferences", token, map("pushEnabled", true, "other", 1, "requestId", UUID.randomUUID())),
				400, "INVALID_INPUT");
		assertThat(off(profile(token))).isEmpty();
		assertThat(count("select count(*) from app.command_results where operation='set_push_preferences' and actor_id=(select id from app.members "
				+ "where auth_user_id=?)", UUID.fromString(this.objectMapper.readTree(java.util.Base64.getUrlDecoder().decode(token.split("\\.")[1]))
					.path("sub").asString()))).isZero();
	}

	@Test
	void appliesToEveryDeviceAndWorksWithoutAnyOpenCenter() throws Exception {
		Gym gym = newGym("푸시 설정");
		Member m = registered(gym);
		Phone one = phone(m);
		Phone two = phone(anotherLogin(m));
		save(two.member().token(), true, List.of(pref("booked", false)));
		assertThat(off(profile(one.member().token()))).containsExactly("booked");
		assertThat(profile(one.member().token())).isEqualTo(profile(two.member().token()));
		// 정지한 센터만 있는 회원
		grantAppAdmin();
		try {
			data(suspend(gym.center(), 1));
			save(m.token(), false, List.of(pref("booked", true)));
			assertThat(profile(m.token()).path("pushEnabled").asBoolean()).isFalse();
			assertThat(off(profile(m.token()))).isEmpty();
		}
		finally {
			removeAppAdmin();
		}
		// 가입을 마치지 않은 계정, 관리자, 끝난 로그인
		String incomplete = otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString();
		assertFailure(preferences(incomplete, true, null, UUID.randomUUID()), 403, "SIGNUP_INCOMPLETE");
		assertFailure(preferences(gym.admin().token(), true, null, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertThat(logout(m.token(), one.device()).status()).isEqualTo(200);
		assertFailure(preferences(m.token(), true, null, UUID.randomUUID()), 401, "SESSION_INVALID");
		assertFailure(preferences(null, true, null, UUID.randomUUID()), 401, "SESSION_INVALID");
	}

	@Test
	void replayReturnsFirstResultAndX8ComparesTheNormalizedInput() throws Exception {
		String token = newMemberToken();
		UUID r = UUID.randomUUID();
		List<Object> items = List.of(pref("announcement", false), pref("booked", false));
		assertThat(preferences(token, null, items, r).status()).isEqualTo(200);
		save(token, null, List.of(pref("booked", true)));
		// 순서만 다른 같은 입력은 첫 결과를 주고 다시 저장하지 않는다.
		assertThat(preferences(token, null, List.of(items.get(1), items.get(0)), r).status()).isEqualTo(200);
		assertThat(off(profile(token))).containsExactly("announcement");
		assertFailure(preferences(token, true, items, r), 409, "REQUEST_CONFLICT");
		JsonNode done = data(x8(token, "set_push_preferences", r, null, map("pushEnabled", null, "items", items)));
		assertThat(done.path("state").asString()).isEqualTo("DONE");
		assertThat(done.path("result").isObject() && done.path("result").isEmpty()).isTrue();
		assertFailure(x8(token, "set_push_preferences", r, null, map("pushEnabled", false, "items", items)), 409, "REQUEST_CONFLICT");
		assertThat(data(x8(token, "set_push_preferences", UUID.randomUUID(), null, map("pushEnabled", false, "items", null))).path("state").asString())
			.isEqualTo("UNKNOWN");
		assertFailure(x8(token, "set_push_preferences", r, UUID.randomUUID(), map("pushEnabled", null, "items", items)), 400, "INVALID_INPUT");
	}

	@Test
	void simultaneousSavesEndAsOneOfThemOrTheUnionOfSeparateKinds() throws Exception {
		String token = newMemberToken();
		// 서로 다른 종류를 함께 저장하면 모두 남는다.
		List<Reply> each = concurrently(6, i -> () -> preferences(token, null, List.of(pref(KINDS.get(i), false)), UUID.randomUUID()));
		assertThat(countStatus(each, 200)).isEqualTo(6);
		assertThat(off(profile(token))).isEqualTo(KINDS.subList(0, 6));
		for (int round = 0; round < 5; round++) {
			// 열두 개를 모두 바꾸는 두 저장은 섞이지 않는다. 전체 스위치까지 한쪽의 값이다.
			List<Reply> both = concurrently(4, i -> () -> {
				List<Object> all = new ArrayList<>();
				KINDS.forEach(k -> all.add(pref(k, i % 2 == 0)));
				Collections.shuffle(all);
				return preferences(token, i % 2 == 0, all, UUID.randomUUID());
			});
			assertThat(countStatus(both, 200)).isEqualTo(4);
			JsonNode now = profile(token);
			assertThat(off(now)).hasSize(now.path("pushEnabled").asBoolean() ? 0 : 12);
		}
	}

}
