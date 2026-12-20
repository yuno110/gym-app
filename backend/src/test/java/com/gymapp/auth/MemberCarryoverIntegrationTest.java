package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V3 회원 기준선 검증에서 넘어온 보완(V4 에서 함께 처리): 관리자 전용 계정의 가입 거절, A6 인증번호 만료·시도 초과,
 * 가입×번호 변경 경합(T03), 탈퇴×기기 등록 경합의 코드, 기기 등록과 세션 삭제의 교착 없음.
 */
class MemberCarryoverIntegrationTest extends CenterIntegrationTestSupport {

	@Test
	void accountWithCenterAdminMappingCannotSignUp() throws Exception {
		UUID center = provisionCenter("관리자전용-" + UUID.randomUUID());
		for (boolean revoked : new boolean[] { false, true }) {
			JsonNode login = registerWithPassword(newPhone(), PASSWORD);
			String token = login.path("accessToken").asString();
			UUID account = UUID.fromString(login.path("authUserId").asString());
			assertThat(signupStatus(token).data().path("registered").asBoolean()).isFalse();
			// 04 매핑(회수된 것 포함)이 있는 계정은 관리자 전용이다. 운영 O3 는 회원 계정에 주지 않으므로 배포 계정으로 직접 넣는다
			try (Connection c = deployConnection()) {
				exec(c, "insert into app.center_admins (center_id, auth_user_id, granted_at, revoked_at) "
						+ "values (?, ?, now() - interval '1 day', " + (revoked ? "now()" : "null") + ")", center, account);
			}
			assertFailure(signupStatus(token), 403, "ACCESS_DENIED");
			assertFailure(completeSignup(token, signupBody(UUID.randomUUID())), 403, "ACCESS_DENIED");
			assertThat(count("select count(*) from app.members where auth_user_id = ?", account)).isZero();
		}
	}

	@Test
	void phoneChangeCodeExpiresAndAttemptsAreLimitedLikeA2() throws Exception {
		String phone = newPhone();
		registerMember(phone, PASSWORD);
		String token = login(phone, PASSWORD).data().path("accessToken").asString();

		String target = newPhone();
		assertThat(post("/api/v1/auth/otp", token, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);
		String code = lastCode(target, OtpPurpose.CHANGE_PHONE);
		this.clock.advance(Duration.ofSeconds(180));
		assertFailure(phoneChange(token, target, code), 400, "OTP_EXPIRED");

		String second = newPhone();
		assertThat(post("/api/v1/auth/otp", token, Map.of("phone", second, "purpose", "change_phone")).status())
			.isEqualTo(200);
		String good = lastCode(second, OtpPurpose.CHANGE_PHONE);
		String wrong = good.equals("000000") ? "111111" : "000000";
		for (int i = 0; i < 5; i++) {
			assertFailure(phoneChange(token, second, wrong), 400, "INVALID_INPUT");
		}
		assertFailure(phoneChange(token, second, good), 400, "OTP_ATTEMPTS_EXCEEDED");
		assertThat(text("select phone from app.members where phone in (?, ?, ?)", normalized(phone), normalized(target),
				normalized(second))).isEqualTo(normalized(phone));
	}

	@Test
	void signupAndPhoneChangeRaceEndsWithTheLatestNumberEverywhere() throws Exception {
		for (int round = 0; round < 4; round++) {
			String phone = newPhone();
			JsonNode signupSession = registerWithPassword(phone, PASSWORD);
			UUID account = UUID.fromString(signupSession.path("authUserId").asString());
			String loginToken = login(phone, PASSWORD).data().path("accessToken").asString();
			String target = newPhone();
			assertThat(post("/api/v1/auth/otp", loginToken, Map.of("phone", target, "purpose", "change_phone")).status())
				.isEqualTo(200);
			String code = lastCode(target, OtpPurpose.CHANGE_PHONE);
			ensureTerms();
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? completeSignup(signupSession.path("accessToken").asString(), signupBody(UUID.randomUUID()))
					: phoneChange(loginToken, target, code));
			assertThat(replies).allSatisfy(r -> assertThat(r.status()).as(r.body().toString()).isEqualTo(200));
			// 어느 쪽이 먼저든 계정과 회원의 번호는 최신 번호로 같다(U 계정 잠금으로 직렬화)
			assertThat(text("select phone from private.accounts where id = ?", account)).isEqualTo(normalized(target));
			assertThat(text("select phone from app.members where auth_user_id = ?", account)).isEqualTo(normalized(target));
		}
	}

	@Test
	void deviceRegistrationRacingWithdrawalSeesSessionInvalid() throws Exception {
		for (int round = 0; round < 6; round++) {
			String phone = newPhone();
			registerMember(phone, PASSWORD);
			String token = login(phone, PASSWORD).data().path("accessToken").asString();
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? withdraw(token)
					: registerDevice(token, "device-" + UUID.randomUUID(), "ios", false, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.get(0).body().toString()).isEqualTo(200);
			Reply device = replies.get(1);
			if (device.status() != 200) {
				// 탈퇴가 먼저 커밋되면 세션이 없어진 것이므로 STATE_CHANGED 가 아니라 SESSION_INVALID
				assertFailure(device, 401, "SESSION_INVALID");
			}
			assertThat(count("select count(*) from app.members where phone = ?", normalized(phone))).isZero();
		}
	}

	@Test
	void deviceRegistrationAndSessionDeletionDoNotDeadlock() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		for (int round = 0; round < 8; round++) {
			JsonNode session = login(phone, PASSWORD).data();
			String token = session.path("accessToken").asString();
			String deviceToken = "device-" + UUID.randomUUID();
			assertThat(registerDevice(token, deviceToken, "android", false, UUID.randomUUID()).status()).isEqualTo(200);
			// 갱신 토큰을 한 번 돌린 뒤 옛 토큰을 다시 쓰면 재사용 감지로 이 세션이 지워진다(23 연쇄 삭제)
			String oldRefresh = session.path("refreshToken").asString();
			assertThat(refresh(oldRefresh).status()).isEqualTo(200);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? registerDevice(token, deviceToken, "android", true, UUID.randomUUID())
					: refresh(oldRefresh));
			assertFailure(replies.get(1), 401, "SESSION_INVALID");
			Reply device = replies.get(0);
			if (device.status() != 200) {
				assertFailure(device, 401, "SESSION_INVALID");
			}
			assertThat(count("select count(*) from private.auth_sessions where id = ?",
					UUID.fromString(session.path("sessionId").asString()))).isZero();
			assertThat(count("select count(*) from app.push_devices where token = ?", deviceToken)).isZero();
		}
		// 로그아웃(회원 → 세션 순)과 같은 세션의 기기 등록도 교착 없이 한쪽 결과로 끝난다
		for (int round = 0; round < 6; round++) {
			String token = login(phone, PASSWORD).data().path("accessToken").asString();
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? registerDevice(token, "device-" + UUID.randomUUID(), "ios", false, UUID.randomUUID())
					: logout(token, null));
			assertThat(replies).allSatisfy(r -> assertThat(r.status()).as(r.body().toString()).isIn(200, 401, 409));
			assertThat(replies).noneSatisfy(r -> assertThat(r.errorCode()).isEqualTo("TEMPORARILY_UNAVAILABLE"));
		}
		assertThat(count("select count(*) from app.members where id = ?", member)).isEqualTo(1);
	}

	private Reply phoneChange(String token, String phone, String code) throws Exception {
		return post("/api/v1/auth/phone-change", token, Map.of("phone", phone, "code", code));
	}

}
