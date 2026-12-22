package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * 회원 기준선 HTTP 통합 시험(V3): 가입 완료(03)·가입 상태(02)·번호 변경(A6)·탈퇴(34)·기기 등록(32)·로그아웃 기기
 * 정리(E1)·찾기 발송의 가입 완료 확인. 실제 앱(gym_app 접속)과 V3 함수를 거친다.
 */
class MemberFlowIntegrationTest extends AuthIntegrationTestSupport {

	private static final String PASSWORD = "Abcdef1!";

	private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

	// ---------------------------------------------------------------- 03 가입 완료·02 가입 상태

	@Test
	void signupFlowCreatesOneMemberAndStatusTurnsTrue() throws Exception {
		String phone = newPhone();
		JsonNode login = otpLogin(phone, OtpPurpose.SIGN_IN);
		String token = login.path("accessToken").asString();
		UUID account = UUID.fromString(login.path("authUserId").asString());

		Reply before = signupStatus(token);
		assertThat(before.status()).isEqualTo(200);
		assertThat(before.data().path("registered").asBoolean()).isFalse();
		// A4 전(비밀번호 없음)에는 가입 완료를 거절하고 아무것도 남기지 않는다
		assertFailure(completeSignup(token, signupBody(UUID.randomUUID())), 403, "REAUTH_REQUIRED");
		assertThat(count("select count(*) from app.command_results where operation = 'complete_signup' and actor_id in "
				+ "(select id from app.members where auth_user_id = ?)", account)).isZero();

		assertThat(setPassword(token, PASSWORD).status()).isEqualTo(200);
		UUID r1 = UUID.randomUUID();
		Reply done = completeSignup(token, signupBody(r1));
		assertThat(done.status()).as(done.body().toString()).isEqualTo(200);
		String member = done.data().path("memberId").asString();
		assertThat(UUID.fromString(member)).isNotNull();
		assertThat(signupStatus(token).data().path("registered").asBoolean()).isTrue();

		// 같은 R·같은 입력은 저장한 결과, 새 R 은 기존 N(프로필을 덮지 않는다), 같은 R 의 다른 입력은 REQUEST_CONFLICT
		assertThat(completeSignup(token, signupBody(r1)).data().path("memberId").asString()).isEqualTo(member);
		Reply other = completeSignup(token, signupBody("다른이름", "1999-01-01", "male",
				List.of(TERM_SERVICE.toString(), TERM_PRIVACY.toString()), UUID.randomUUID()));
		assertThat(other.data().path("memberId").asString()).isEqualTo(member);
		assertFailure(completeSignup(token, signupBody("다른이름", PROFILE_BIRTH, "female",
				List.of(TERM_SERVICE.toString(), TERM_PRIVACY.toString()), r1)), 409, "REQUEST_CONFLICT");

		assertThat(text("select name || ',' || birth_date || ',' || gender || ',' || phone || ',' || push_enabled "
				+ "from app.members where id = ?", UUID.fromString(member)))
			.isEqualTo(PROFILE_NAME + "," + PROFILE_BIRTH + ",female," + normalized(phone) + ",true");
		assertThat(count("select count(*) from app.members where auth_user_id = ?", account)).isEqualTo(1);
		assertThat(text("select string_agg(term_id::text, ',' order by term_id) from app.term_acceptances "
				+ "where subject_id = ?", UUID.fromString(member)))
			.isEqualTo(TERM_SERVICE + "," + TERM_PRIVACY);
		assertThat(count("select count(*) from app.command_results where actor_kind = 'member' and actor_id = ? "
				+ "and operation = 'complete_signup'", UUID.fromString(member))).isEqualTo(2);
		assertFailure(completeSignup(null, signupBody(UUID.randomUUID())), 401, "SESSION_INVALID");
		assertFailure(signupStatus(null), 401, "SESSION_INVALID");
	}

	@Test
	void signupRejectsBadInputTermsAndAgeWithoutRecordingAnything() throws Exception {
		String phone = newPhone();
		JsonNode login = registerWithPassword(phone, PASSWORD);
		String token = login.path("accessToken").asString();
		UUID account = UUID.fromString(login.path("authUserId").asString());
		List<String> terms = List.of(TERM_SERVICE.toString(), TERM_PRIVACY.toString());

		assertFailure(completeSignup(token, signupBody("   ", PROFILE_BIRTH, "female", terms, UUID.randomUUID())), 400,
				"INVALID_INPUT");
		assertFailure(completeSignup(token, signupBody(PROFILE_NAME, PROFILE_BIRTH, "other", terms, UUID.randomUUID())),
				400, "INVALID_INPUT");
		assertFailure(completeSignup(token, signupBody(PROFILE_NAME, "2000-13-01", "female", terms, UUID.randomUUID())),
				400, "INVALID_INPUT");
		assertFailure(completeSignup(token, signupBody(PROFILE_NAME, PROFILE_BIRTH, "female",
				List.of(TERM_SERVICE.toString(), TERM_SERVICE.toString()), UUID.randomUUID())), 400, "INVALID_INPUT");
		Map<String, Object> noRequest = new HashMap<>(signupBody(UUID.randomUUID()));
		noRequest.remove("requestId");
		assertFailure(completeSignup(token, noRequest), 400, "INVALID_INPUT");
		Map<String, Object> extra = new HashMap<>(signupBody(UUID.randomUUID()));
		extra.put("phone", phone);
		assertFailure(completeSignup(token, extra), 400, "INVALID_INPUT");

		// 약관: 누락·옛 버전·다른 종류 추가·없는 id 는 TERMS_CHANGED
		for (List<String> ids : List.of(List.of(TERM_SERVICE.toString()),
				List.of(TERM_SERVICE_OLD.toString(), TERM_PRIVACY.toString()),
				List.of(TERM_SERVICE.toString(), TERM_PRIVACY.toString(), TERM_CENTER_SHARE.toString()),
				List.of(UUID.randomUUID().toString(), TERM_PRIVACY.toString()))) {
			assertFailure(completeSignup(token, signupBody(PROFILE_NAME, PROFILE_BIRTH, "female", ids, UUID.randomUUID())),
					409, "TERMS_CHANGED");
		}

		// 만 14세: 한국 날짜 기준 생일 + 14년이 오늘보다 늦으면(하루 모자라면) 거절, 당일이면 허용
		LocalDate today = LocalDate.ofInstant(this.clock.instant(), SEOUL);
		LocalDate fourteen = today.minusYears(14);
		assertFailure(completeSignup(token, signupBody(PROFILE_NAME, fourteen.plusDays(1).toString(), "female", terms,
				UUID.randomUUID())), 400, "INVALID_INPUT");
		assertThat(count("select count(*) from app.members where auth_user_id = ?", account)).isZero();
		assertThat(count("select count(*) from app.command_results where operation = 'complete_signup' and actor_id in "
				+ "(select id from app.members where auth_user_id = ?)", account)).isZero();

		Reply ok = completeSignup(token, signupBody(PROFILE_NAME, fourteen.toString(), "female", terms, UUID.randomUUID()));
		assertThat(ok.status()).as(ok.body().toString()).isEqualTo(200);
	}

	@Test
	void signupNeedsRecentOtpVerificationOnThisSession() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerWithPassword(phone, PASSWORD);
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(completeSignup(signup.path("accessToken").asString(), signupBody(UUID.randomUUID())), 403,
				"REAUTH_REQUIRED");
		// 비밀번호 로그인 세션에는 인증번호 확인 근거가 없다
		JsonNode byPassword = login(phone, PASSWORD).data();
		assertFailure(completeSignup(byPassword.path("accessToken").asString(), signupBody(UUID.randomUUID())), 403,
				"REAUTH_REQUIRED");
		// 새로 인증번호를 확인한 세션은 가입을 마칠 수 있다(비밀번호는 이미 설정됨)
		JsonNode again = otpLogin(phone, OtpPurpose.SIGN_IN);
		Reply done = completeSignup(again.path("accessToken").asString(), signupBody(UUID.randomUUID()));
		assertThat(done.status()).as(done.body().toString()).isEqualTo(200);
	}

	@Test
	void concurrentSignupCompletionsFromTwoDevicesCreateOneMember() throws Exception {
		String phone = newPhone();
		JsonNode first = registerWithPassword(phone, PASSWORD);
		this.clock.advance(Duration.ofSeconds(61));
		JsonNode second = otpLogin(phone, OtpPurpose.SIGN_IN);
		String[] tokens = { first.path("accessToken").asString(), second.path("accessToken").asString() };
		UUID account = UUID.fromString(first.path("authUserId").asString());

		List<Reply> replies = concurrently(10, i -> () -> completeSignup(tokens[i % 2], signupBody(UUID.randomUUID())));
		assertThat(replies).allSatisfy(r -> assertThat(r.status()).as(r.body().toString()).isEqualTo(200));
		Set<String> members = replies.stream().map(r -> r.data().path("memberId").asString()).collect(Collectors.toSet());
		assertThat(members).hasSize(1);
		UUID member = UUID.fromString(members.iterator().next());
		assertThat(count("select count(*) from app.members where auth_user_id = ?", account)).isEqualTo(1);
		assertThat(count("select count(*) from app.term_acceptances where subject_id = ?", member)).isEqualTo(2);
		assertThat(count("select count(*) from app.command_results where actor_id = ? and operation = 'complete_signup'",
				member)).isEqualTo(10);
	}

	// ---------------------------------------------------------------- 찾기 발송의 가입 완료 확인

	@Test
	void resetSendsOnlyForCompletedMembers() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerWithPassword(phone, PASSWORD);
		// 계정은 있지만 가입 미완료: 발송하지 않고 거절 행을 남긴다(제한에 센다)
		assertFailure(sendOtp(phone, "reset"), 409, "NOT_REGISTERED");
		assertThat(this.sms.lastCode(normalized(phone), OtpPurpose.RESET)).isEmpty();
		assertThat(text("select string_agg(outcome, ',') from private.otp_challenges where phone = ? and purpose = 'reset'",
				normalized(phone))).isEqualTo("not_registered");

		assertThat(completeSignup(signup.path("accessToken").asString(), signupBody(UUID.randomUUID())).status())
			.isEqualTo(200);
		// 거절도 재요청 간격에 센다
		Reply tooSoon = sendOtp(phone, "reset");
		assertFailure(tooSoon, 429, "OTP_RATE_LIMITED");
		this.clock.advance(Duration.ofSeconds(61));
		assertThat(sendOtp(phone, "reset").status()).isEqualTo(200);
		assertThat(lastCode(phone, OtpPurpose.RESET)).hasSize(6);
	}

	// ---------------------------------------------------------------- A6 번호 변경

	@Test
	void phoneChangeWithinTenMinutesMovesAccountAndMemberToNewNumber() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		UUID account = UUID.fromString(signup.path("authUserId").asString());
		JsonNode login = login(phone, PASSWORD).data();
		String token = login.path("accessToken").asString();
		String target = newPhone();

		assertThat(post("/api/v1/auth/otp", token, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);
		String code = lastCode(target, OtpPurpose.CHANGE_PHONE);
		String wrong = code.equals("000000") ? "111111" : "000000";
		assertFailure(phoneChange(token, target, wrong), 400, "INVALID_INPUT");
		assertFailure(phoneChange(null, target, code), 401, "SESSION_INVALID");
		assertThat(phoneChange(token, target, code).status()).isEqualTo(200);

		assertThat(text("select phone from private.accounts where id = ?", account)).isEqualTo(normalized(target));
		assertThat(text("select phone from app.members where id = ?", member)).isEqualTo(normalized(target));
		// 세션은 바뀌지 않는다. 같은 요청을 다시 보내면 이미 본인 번호라고 답한다(V26)
		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		assertFailure(phoneChange(token, target, code), 409, "PHONE_UNCHANGED");
		// 새 번호로 로그인되고 옛 번호는 실패
		assertThat(login(target, PASSWORD).status()).isEqualTo(200);
		assertFailure(login(phone, PASSWORD), 400, "INVALID_INPUT");
		assertThat(signupStatus(token).data().path("registered").asBoolean()).isTrue();
	}

	@Test
	void phoneChangeAfterTenMinutesNeedsReauthAndChangesNothing() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID account = UUID.fromString(signup.path("authUserId").asString());
		String token = login(phone, PASSWORD).data().path("accessToken").asString();
		String target = newPhone();
		assertThat(post("/api/v1/auth/otp", token, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);
		String code = lastCode(target, OtpPurpose.CHANGE_PHONE);
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(phoneChange(token, target, code), 403, "REAUTH_REQUIRED");
		assertThat(text("select phone from private.accounts where id = ?", account)).isEqualTo(normalized(phone));
		// 근거 부족 거절은 인증번호 시도를 쓰지 않는다
		assertThat(text("select attempts || ',' || (consumed_at is null) from private.otp_challenges "
				+ "where phone = ? and purpose = 'change_phone'", normalized(target))).isEqualTo("0,true");
	}

	@Test
	void phoneChangeRejectsNumberTakenAfterTheCodeWasSent() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID account = UUID.fromString(signup.path("authUserId").asString());
		String token = login(phone, PASSWORD).data().path("accessToken").asString();
		String target = newPhone();
		assertThat(post("/api/v1/auth/otp", token, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);
		String code = lastCode(target, OtpPurpose.CHANGE_PHONE);
		// 그사이 그 번호로 다른 사람이 가입을 시작했다(미완료 계정도 점유)
		otpLogin(target, OtpPurpose.SIGN_IN);
		assertFailure(phoneChange(token, target, code), 409, "PHONE_TAKEN");
		assertThat(text("select phone from private.accounts where id = ?", account)).isEqualTo(normalized(phone));
		// 거절은 인증번호 소진까지 롤백한다
		assertThat(text("select (consumed_at is null)::text from private.otp_challenges "
				+ "where phone = ? and purpose = 'change_phone'", normalized(target))).isEqualTo("true");
	}

	@Test
	void concurrentPhoneChangesToTheSameNumberLeaveOneOwner() throws Exception {
		// 시험 번호 01000000002 는 인증번호가 고정(246802)이라 두 계정이 같은 인증번호를 받는다
		String target = "01000000002";
		String phoneA = newPhone();
		String phoneB = newPhone();
		registerMember(phoneA, PASSWORD);
		registerMember(phoneB, PASSWORD);
		String tokenA = login(phoneA, PASSWORD).data().path("accessToken").asString();
		String tokenB = login(phoneB, PASSWORD).data().path("accessToken").asString();
		assertThat(post("/api/v1/auth/otp", tokenA, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);
		this.clock.advance(Duration.ofSeconds(61));
		assertThat(post("/api/v1/auth/otp", tokenB, Map.of("phone", target, "purpose", "change_phone")).status())
			.isEqualTo(200);

		String[] tokens = { tokenA, tokenB };
		List<Reply> replies = concurrently(2, i -> () -> phoneChange(tokens[i], target, "246802"));
		assertThat(countStatus(replies, 200)).isEqualTo(1);
		assertThat(replies).filteredOn(r -> r.status() != 200)
			.allSatisfy(r -> assertFailure(r, 400, "INVALID_INPUT"));
		assertThat(count("select count(*) from private.accounts where phone = '821000000002'")).isEqualTo(1);
		assertThat(count("select count(*) from app.members where phone = '821000000002'")).isEqualTo(1);
		assertThat(count("select count(*) from private.accounts where phone in (?, ?)", normalized(phoneA),
				normalized(phoneB))).isEqualTo(1);
	}

	// ---------------------------------------------------------------- 34 탈퇴

	@Test
	void withdrawalWithinFiveMinutesDeletesMemberAccountAndAllSessions() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		UUID account = UUID.fromString(signup.path("authUserId").asString());
		JsonNode a = login(phone, PASSWORD).data();
		JsonNode b = login(phone, PASSWORD).data();
		String tokenA = a.path("accessToken").asString();
		assertThat(registerDevice(tokenA, "device-" + UUID.randomUUID(), "ios", false, UUID.randomUUID()).status())
			.isEqualTo(200);
		assertThat(registerDevice(b.path("accessToken").asString(), "device-" + UUID.randomUUID(), "android", false,
				UUID.randomUUID()).status()).isEqualTo(200);

		this.clock.advance(Duration.ofMinutes(4).plusSeconds(59));
		Reply out = withdraw(tokenA);
		assertThat(out.status()).as(out.body().toString()).isEqualTo(200);

		assertThat(count("select count(*) from app.members where id = ?", member)).isZero();
		assertThat(count("select count(*) from private.accounts where id = ?", account)).isZero();
		assertThat(count("select count(*) from private.auth_sessions where account_id = ?", account)).isZero();
		assertThat(count("select count(*) from app.push_devices where member_id = ?", member)).isZero();
		assertThat(count("select count(*) from app.command_results where actor_id = ?", member)).isZero();
		// 가입 동의는 subject_id 사본이라 남는다(04 03)
		assertThat(count("select count(*) from app.term_acceptances where subject_id = ?", member)).isEqualTo(2);

		// 재전송은 세션이 없어 SESSION_INVALID(완료로 본다). 다른 폰도 즉시 거절, 갱신도 안 된다
		assertFailure(withdraw(tokenA), 401, "SESSION_INVALID");
		assertFailure(passwordCheck(b.path("accessToken").asString(), PASSWORD), 401, "SESSION_INVALID");
		assertFailure(refresh(b.path("refreshToken").asString()), 401, "SESSION_INVALID");
		assertFailure(signupStatus(tokenA), 401, "SESSION_INVALID");
		assertFailure(login(phone, PASSWORD), 400, "INVALID_INPUT");

		// 커밋 직후 같은 번호로 새 U·N 가입이 된다
		this.clock.advance(Duration.ofSeconds(61));
		JsonNode again = registerMember(phone, "Xyz98765#");
		assertThat(again.path("authUserId").asString()).isNotEqualTo(account.toString());
		assertThat(again.path("memberId").asString()).isNotEqualTo(member.toString());
		assertThat(login(phone, "Xyz98765#").status()).isEqualTo(200);
	}

	@Test
	void withdrawalNeedsRecentPasswordOnThisSessionAndCompletedSignup() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		// 가입 세션에는 비밀번호 확인 근거가 없다(A4 는 password_verified_at 을 쓰지 않는다)
		assertFailure(withdraw(signup.path("accessToken").asString()), 403, "REAUTH_REQUIRED");
		String token = login(phone, PASSWORD).data().path("accessToken").asString();
		this.clock.advance(Duration.ofMinutes(5));
		assertFailure(withdraw(token), 403, "REAUTH_REQUIRED");
		assertThat(count("select count(*) from app.members where id = ?", member)).isEqualTo(1);
		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		assertThat(withdraw(token).status()).isEqualTo(200);

		// 가입 미완료 계정은 SIGNUP_INCOMPLETE, 계정은 남는다
		String incomplete = newPhone();
		JsonNode pending = registerWithPassword(incomplete, PASSWORD);
		String pendingToken = login(incomplete, PASSWORD).data().path("accessToken").asString();
		assertFailure(withdraw(pendingToken), 403, "SIGNUP_INCOMPLETE");
		assertThat(count("select count(*) from private.accounts where id = ?",
				UUID.fromString(pending.path("authUserId").asString()))).isEqualTo(1);
		assertFailure(call("DELETE", "/api/v1/me", pendingToken, Map.of()), 400, "INVALID_INPUT");
	}

	// ---------------------------------------------------------------- 32 기기 등록

	@Test
	void deviceRegistrationKeepsReplacesAndHandsOverByTokenAndSession() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		String tokenA = login(phone, PASSWORD).data().path("accessToken").asString();
		String tokenB = login(phone, PASSWORD).data().path("accessToken").asString();
		String t1 = "device-" + UUID.randomUUID();
		String t2 = "device-" + UUID.randomUUID();

		UUID r1 = UUID.randomUUID();
		String v1 = deviceId(registerDevice(tokenA, t1, "ios", false, r1));
		// 같은 R·입력은 과거 결과 그대로, 같은 R 의 다른 입력은 REQUEST_CONFLICT
		assertThat(deviceId(registerDevice(tokenA, t1, "ios", false, r1))).isEqualTo(v1);
		assertFailure(registerDevice(tokenA, t2, "ios", false, r1), 409, "REQUEST_CONFLICT");
		// 같은 N·S·토큰의 정상 갱신은 V 유지, platform·registered_at 만 바뀐다
		String before = text("select registered_at::text from app.push_devices where id = ?", UUID.fromString(v1));
		assertThat(deviceId(registerDevice(tokenA, t1, "android", false, UUID.randomUUID()))).isEqualTo(v1);
		assertThat(text("select platform from app.push_devices where id = ?", UUID.fromString(v1))).isEqualTo("android");
		assertThat(text("select registered_at::text from app.push_devices where id = ?", UUID.fromString(v1)))
			.isNotEqualTo(before);
		// reset=true 는 새 V
		String v2 = deviceId(registerDevice(tokenA, t1, "ios", true, UUID.randomUUID()));
		assertThat(v2).isNotEqualTo(v1);
		assertThat(count("select count(*) from app.push_devices where id = ?", UUID.fromString(v1))).isZero();
		// 같은 N·S 의 다른 토큰은 교체(그 세션에 한 건)
		String v3 = deviceId(registerDevice(tokenA, t2, "ios", false, UUID.randomUUID()));
		assertThat(count("select count(*) from app.push_devices where member_id = ?", member)).isEqualTo(1);
		assertThat(count("select count(*) from app.push_devices where id = ?", UUID.fromString(v2))).isZero();
		// 같은 토큰을 같은 회원의 다른 세션이 등록하면 인계(옛 행 삭제)
		String v4 = deviceId(registerDevice(tokenB, t2, "ios", false, UUID.randomUUID()));
		assertThat(v4).isNotEqualTo(v3);
		assertThat(count("select count(*) from app.push_devices where id = ?", UUID.fromString(v3))).isZero();
		// 다른 회원이 같은 토큰을 등록해도 인계
		String other = newPhone();
		registerMember(other, PASSWORD);
		String tokenC = login(other, PASSWORD).data().path("accessToken").asString();
		String v5 = deviceId(registerDevice(tokenC, t2, "android", false, UUID.randomUUID()));
		assertThat(count("select count(*) from app.push_devices where token = ?", t2)).isEqualTo(1);
		assertThat(text("select id::text from app.push_devices where token = ?", t2)).isEqualTo(v5);
		assertThat(count("select count(*) from app.push_devices where member_id = ?", member)).isZero();

		// 입력 오류와 미완료·세션 없음
		assertFailure(registerDevice(tokenA, "   ", "ios", false, UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(registerDevice(tokenA, t1, "web", false, UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(call("PUT", "/api/v1/me/devices", tokenA,
				Map.of("token", t1, "platform", "ios", "requestId", UUID.randomUUID().toString())), 400, "INVALID_INPUT");
		String incomplete = newPhone();
		JsonNode pending = registerWithPassword(incomplete, PASSWORD);
		assertFailure(registerDevice(pending.path("accessToken").asString(), t1, "ios", false, UUID.randomUUID()), 403,
				"SIGNUP_INCOMPLETE");
		assertFailure(registerDevice(null, t1, "ios", false, UUID.randomUUID()), 401, "SESSION_INVALID");
	}

	// ---------------------------------------------------------------- E1 로그아웃 기기 정리

	@Test
	void logoutRemovesOnlyThisSessionsDevicesInTheSameTransaction() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		JsonNode a = login(phone, PASSWORD).data();
		JsonNode b = login(phone, PASSWORD).data();
		String tokenA = a.path("accessToken").asString();
		String tokenB = b.path("accessToken").asString();
		UUID va = UUID.fromString(deviceId(registerDevice(tokenA, "device-" + UUID.randomUUID(), "ios", false,
				UUID.randomUUID())));
		UUID vb = UUID.fromString(deviceId(registerDevice(tokenB, "device-" + UUID.randomUUID(), "ios", false,
				UUID.randomUUID())));

		// 등록이 있는데 V 를 생략하면 STATE_CHANGED 이고 세션·기기는 그대로다(실패하면 모두 롤백)
		assertFailure(logout(tokenA, null), 409, "STATE_CHANGED");
		assertThat(count("select count(*) from app.push_devices where id = ?", va)).isEqualTo(1);
		assertThat(passwordCheck(tokenA, PASSWORD).status()).isEqualTo(200);

		assertThat(logout(tokenA, va).status()).isEqualTo(200);
		assertThat(count("select count(*) from app.push_devices where id = ?", va)).isZero();
		assertThat(count("select count(*) from private.auth_sessions where id = ?",
				UUID.fromString(a.path("sessionId").asString()))).isZero();
		assertThat(count("select count(*) from app.push_devices where id = ?", vb)).isEqualTo(1);
		assertFailure(logout(tokenA, va), 401, "SESSION_INVALID");

		// 인계된 V: C 의 토큰을 B 가 가져가면 C 의 로그아웃은 B 의 행을 건드리지 않는다
		String tokenC = login(phone, PASSWORD).data().path("accessToken").asString();
		String shared = "device-" + UUID.randomUUID();
		UUID vc = UUID.fromString(deviceId(registerDevice(tokenC, shared, "ios", false, UUID.randomUUID())));
		UUID vb2 = UUID.fromString(deviceId(registerDevice(tokenB, shared, "ios", false, UUID.randomUUID())));
		assertThat(logout(tokenC, vc).status()).isEqualTo(200);
		assertThat(count("select count(*) from app.push_devices where id = ?", vb2)).isEqualTo(1);
		assertThat(count("select count(*) from app.push_devices where member_id = ?", member)).isEqualTo(1);

		// 미등록 기기는 V 생략으로 로그아웃, 가입 전 임시 세션은 기기 처리 없이 세션만 지운다
		String tokenD = login(phone, PASSWORD).data().path("accessToken").asString();
		assertThat(logout(tokenD, null).status()).isEqualTo(200);
		String incomplete = newPhone();
		JsonNode pending = registerWithPassword(incomplete, PASSWORD);
		assertThat(logout(pending.path("accessToken").asString(), UUID.randomUUID()).status()).isEqualTo(200);
		assertFailure(signupStatus(pending.path("accessToken").asString()), 401, "SESSION_INVALID");
	}

	@Test
	void otherSessionDeletionsAlsoRemoveTheirDevices() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		String tokenA = login(phone, PASSWORD).data().path("accessToken").asString();
		JsonNode b = login(phone, PASSWORD).data();
		JsonNode c = login(phone, PASSWORD).data();
		registerDevice(b.path("accessToken").asString(), "device-" + UUID.randomUUID(), "ios", false, UUID.randomUUID());
		UUID vc = UUID.fromString(deviceId(registerDevice(c.path("accessToken").asString(), "device-" + UUID.randomUUID(),
				"android", false, UUID.randomUUID())));
		assertThat(count("select count(*) from app.push_devices where member_id = ?", member)).isEqualTo(2);

		// 갱신 토큰 재사용 감지로 C 세션이 지워지면 C 의 기기도 같은 거래에서 사라진다(세션 FK 연쇄)
		String refreshC = c.path("refreshToken").asString();
		assertThat(refresh(refreshC).status()).isEqualTo(200);
		assertFailure(refresh(refreshC), 401, "SESSION_INVALID");
		assertThat(count("select count(*) from app.push_devices where id = ?", vc)).isZero();
		// 로그인 상태 비밀번호 변경(A4)이 다른 세션을 지우면 그 기기도 사라진다
		assertThat(setPassword(tokenA, "Xyz98765#").status()).isEqualTo(200);
		assertThat(count("select count(*) from app.push_devices where member_id = ?", member)).isZero();
	}

	// ---------------------------------------------------------------- 도우미

	private Reply phoneChange(String token, String phone, String code) throws Exception {
		return post("/api/v1/auth/phone-change", token, Map.of("phone", phone, "code", code));
	}

	private static String deviceId(Reply reply) {
		assertThat(reply.status()).as(reply.body().toString()).isEqualTo(200);
		return reply.data().path("deviceId").asString();
	}

	static long count(String sql, Object... params) throws Exception {
		return Long.parseLong(text(sql, params));
	}

	static String text(String sql, Object... params) throws Exception {
		try (Connection c = deployConnection(); PreparedStatement ps = c.prepareStatement(sql)) {
			for (int i = 0; i < params.length; i++) {
				ps.setObject(i + 1, params[i]);
			}
			try (ResultSet rs = ps.executeQuery()) {
				assertThat(rs.next()).as(sql).isTrue();
				return rs.getString(1);
			}
		}
	}

}
