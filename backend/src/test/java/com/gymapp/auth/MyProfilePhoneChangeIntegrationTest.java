package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import tools.jackson.databind.JsonNode;

/** V26. X2 내 정보 조회와 A6 번호 변경의 결과 구별·응답 유실 확인. 모두 실제 HTTP로 부르고 배포 계정으로 대조한다. */
@ExtendWith(OutputCaptureExtension.class)
class MyProfilePhoneChangeIntegrationTest extends CenterSuspensionSupport {

	private record Person(String phone, UUID account, String token) {
	}

	/** 가입을 마치고 비밀번호로 로그인한 회원. 로그인이 최근 비밀번호 확인이다. */
	private Person person() throws Exception {
		String phone = newPhone();
		UUID account = UUID.fromString(registerMember(phone, PASSWORD).path("authUserId").asString());
		return new Person(phone, account, data(login(phone, PASSWORD)).path("accessToken").asString());
	}

	private Reply me(String token) throws Exception {
		return call("GET", "/api/v1/me", token, null);
	}

	private String myPhone(String token) throws Exception {
		return data(me(token)).path("phone").asString();
	}

	private String sendCode(String token, String phone) throws Exception {
		ok(post("/api/v1/auth/otp", token, Map.of("phone", phone, "purpose", "change_phone")));
		return lastCode(phone, OtpPurpose.CHANGE_PHONE);
	}

	private Reply change(String token, String phone, String code) throws Exception {
		return post("/api/v1/auth/phone-change", token, Map.of("phone", phone, "code", code));
	}

	private static String wrong(String code) {
		return code.equals("000000") ? "111111" : "000000";
	}

	/** 그 번호의 번호 변경 인증번호: 시도 횟수와 소진 여부. */
	private static String otp(String phone) throws Exception {
		return text("select string_agg(attempts||':'||(consumed_at is not null),',' order by sent_at) "
				+ "from private.otp_challenges where phone=? and purpose='change_phone'", normalized(phone));
	}

	private static void assertPhone(Person p, String phone) throws Exception {
		assertThat(text("select a.phone||','||m.phone from private.accounts a join app.members m on m.auth_user_id=a.id "
				+ "where a.id=?", p.account())).isEqualTo(normalized(phone) + "," + normalized(phone));
	}

	// ---------------------------------------------------------------- X2

	/** 바꾼 적 없는 푸시 설정. */
	private static final java.util.List<Map<String, Object>> ALL_ON = PushPreferenceIntegrationTest.KINDS.stream()
		.map(kind -> map("kind", kind, "enabled", true)).toList();

	@Test
	void profileReturnsOnlyOwnCurrentValues() throws Exception {
		Person a = person();
		Person b = person();
		JsonNode mine = data(me(a.token()));
		assertThat(Set.copyOf(mine.propertyNames())).isEqualTo(Set.of("name", "birthDate", "gender", "phone", "loginMethod",
				"pushEnabled", "items"));
		assertThat(mine).isEqualTo(this.objectMapper.valueToTree(Map.of("name", PROFILE_NAME, "birthDate", PROFILE_BIRTH,
				"gender", "female", "phone", normalized(a.phone()), "loginMethod", "phone", "pushEnabled", true, "items", ALL_ON)));
		assertThat(myPhone(b.token())).isEqualTo(normalized(b.phone()));

		// 04와 A6 직후 바뀐 값을 준다. 다른 회원의 값은 그대로다.
		ok(call("PUT", "/api/v1/me/profile", a.token(), map("name", " 새 이름 ", "birthDate", "1999-01-31", "gender", "male",
				"requestId", UUID.randomUUID())));
		String next = newPhone();
		ok(change(a.token(), next, sendCode(a.token(), next)));
		assertThat(data(me(a.token()))).isEqualTo(this.objectMapper.valueToTree(Map.of("name", "새 이름", "birthDate",
				"1999-01-31", "gender", "male", "phone", normalized(next), "loginMethod", "phone", "pushEnabled", true, "items", ALL_ON)));
		assertThat(data(me(b.token())).path("name").asString()).isEqualTo(PROFILE_NAME);
		assertThat(myPhone(b.token())).isEqualTo(normalized(b.phone()));
	}

	@Test
	void profileFollowsAccountAndSessionState() throws Exception {
		assertFailure(me(null), 401, "SESSION_INVALID");
		assertFailure(me("wrong"), 401, "SESSION_INVALID");
		assertFailure(me(otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString()), 403, "SIGNUP_INCOMPLETE");
		denied(me(this.app.token()));
		denied(me(newAdmin(null).token()));

		Person out = person();
		ok(logout(out.token()));
		assertFailure(me(out.token()), 401, "SESSION_INVALID");

		Person gone = person();
		ok(withdraw(gone.token()));
		assertFailure(me(gone.token()), 401, "SESSION_INVALID");

		// 접근 토큰 만료는 갱신하면 다시 읽을 수 있고, 만료된 세션은 갱신도 안 된다.
		String phone = person().phone();
		JsonNode login = data(login(phone, PASSWORD));
		this.clock.advance(Duration.ofMinutes(16));
		assertFailure(me(login.path("accessToken").asString()), 401, "SESSION_INVALID");
		JsonNode next = data(refresh(login.path("refreshToken").asString()));
		assertThat(myPhone(next.path("accessToken").asString())).isEqualTo(normalized(phone));
		// 시계는 다른 시험과 함께 쓰므로 며칠씩 옮기지 않고 이 세션의 만료 시각만 지금으로 당긴다(만료 시각부터 거절)
		sql("update private.auth_sessions set expires_at=? where id=?", odt(this.clock.base()),
				UUID.fromString(next.path("sessionId").asString()));
		assertFailure(me(next.path("accessToken").asString()), 401, "SESSION_INVALID");
		assertFailure(refresh(next.path("refreshToken").asString()), 401, "SESSION_INVALID");
	}

	@Test
	void profileDoesNotDependOnCenters() throws Exception {
		Gym gym = newGym("내 정보");
		var none = newMemberToken();
		var n = registered(gym, newMemberToken());
		JsonNode before = data(me(n.token()));
		ok(suspend(gym.center(), 1));
		assertThat(data(me(n.token()))).isEqualTo(before);
		assertThat(Set.copyOf(data(me(none)).propertyNames())).isEqualTo(Set.copyOf(before.propertyNames()));
	}

	@Test
	void profileFunctionIsOpenOnlyThroughItsOwner() throws Exception {
		assertThat(text("""
				select pg_get_userbyid(p.proowner)||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'
				  ||(select count(*) from aclexplode(p.proacl) a where a.grantee=0)
				from pg_proc p where p.oid='private.get_profile(timestamptz)'::regprocedure"""))
			.isEqualTo("gym_member_read:true:true:true:0");
		assertThat(text("select has_table_privilege('gym_app','app.members','SELECT')||':'"
				+ "||has_any_column_privilege('gym_app','app.members','SELECT')")).isEqualTo("false:false");
		assertThat(text("select string_agg(r||':'||has_schema_privilege(r,'private','CREATE'),',') "
				+ "from unnest(array['gym_auth','gym_phone_change','gym_member_read']) r"))
			.isEqualTo("gym_auth:false,gym_phone_change:false,gym_member_read:false");
	}

	// ---------------------------------------------------------------- A6 결과 구별

	@Test
	void eachPhoneChangeResultHasItsOwnEffectOnTheCode() throws Exception {
		Person a = person();
		String next = newPhone();
		// 받은 인증번호 없음
		assertFailure(change(a.token(), next, "123456"), 400, "INVALID_INPUT");
		assertThat(otp(next)).isNull();
		// 오입력은 횟수만 늘고 번호는 그대로다
		String code = sendCode(a.token(), next);
		assertFailure(change(a.token(), next, wrong(code)), 400, "INVALID_INPUT");
		assertThat(otp(next)).isEqualTo("1:false");
		assertPhone(a, a.phone());
		// 성공
		ok(change(a.token(), next, code));
		assertThat(otp(next)).isEqualTo("2:true");
		assertPhone(a, next);
		// 이미 본인 번호. 맞는 코드든 틀린 코드든 같고 인증번호와 번호를 건드리지 않는다
		for (String again : List.of(code, wrong(code))) {
			assertFailure(change(a.token(), next, again), 409, "PHONE_UNCHANGED");
		}
		assertThat(otp(next)).isEqualTo("2:true");
		assertPhone(a, next);

		// 만료
		String late = newPhone();
		String expired = sendCode(a.token(), late);
		this.clock.advance(Duration.ofSeconds(180));
		assertFailure(change(a.token(), late, expired), 400, "OTP_EXPIRED");
		assertThat(otp(late)).isEqualTo("0:false");
		// 시도 초과
		String many = newPhone();
		String good = sendCode(a.token(), many);
		for (int i = 0; i < 5; i++) {
			assertFailure(change(a.token(), many, wrong(good)), 400, "INVALID_INPUT");
		}
		assertFailure(change(a.token(), many, good), 400, "OTP_ATTEMPTS_EXCEEDED");
		assertThat(otp(many)).isEqualTo("5:false");
		assertPhone(a, next);
	}

	@Test
	void takenNumberIsToldOnlyWithTheRightCodeAndKeepsTheCode() throws Exception {
		Person a = person();
		// 완료 회원과 가입 미완료 계정의 점유를 구별하지 않는다
		for (boolean complete : new boolean[] { true, false }) {
			String next = newPhone();
			String code = sendCode(a.token(), next);
			if (complete) {
				registerMember(next, PASSWORD);
			}
			else {
				otpLogin(next, OtpPurpose.SIGN_IN);
			}
			assertFailure(change(a.token(), next, wrong(code)), 400, "INVALID_INPUT");
			assertThat(otp(next)).isEqualTo("1:false");
			for (int i = 0; i < 2; i++) {
				Reply taken = change(a.token(), next, code);
				assertFailure(taken, 409, "PHONE_TAKEN");
				assertThat(Set.copyOf(taken.body().path("error").propertyNames())).isEqualTo(Set.of("code", "retryable"));
				assertThat(otp(next)).isEqualTo("1:false");
			}
			assertPhone(a, a.phone());
			assertThat(myPhone(a.token())).isEqualTo(normalized(a.phone()));
		}
	}

	@Test
	void wrongCodesLookTheSameForFreeAndTakenNumbers() throws Exception {
		Person a = person();
		String free = newPhone();
		String taken = newPhone();
		String freeCode = sendCode(a.token(), free);
		String takenCode = sendCode(a.token(), taken);
		registerMember(taken, PASSWORD);
		for (int i = 0; i < 5; i++) {
			same(change(a.token(), free, wrong(freeCode)), change(a.token(), taken, wrong(takenCode)), "INVALID_INPUT");
		}
		// 횟수를 다 쓰면 맞는 코드로도 점유를 알 수 없다
		same(change(a.token(), free, freeCode), change(a.token(), taken, takenCode), "OTP_ATTEMPTS_EXCEEDED");
		same(change(a.token(), free, wrong(freeCode)), change(a.token(), taken, wrong(takenCode)), "OTP_ATTEMPTS_EXCEEDED");

		// 인증번호를 받지 않은 번호, 다른 계정이 그 코드로 이미 바꾼 번호도 점유를 드러내지 않는다
		Person b = person();
		same(change(b.token(), newPhone(), "123456"), change(b.token(), a.phone(), "123456"), "INVALID_INPUT");
		String moved = newPhone();
		String used = sendCode(a.token(), moved);
		ok(change(a.token(), moved, used));
		Reply none = change(b.token(), newPhone(), "123456");
		same(none, change(b.token(), moved, wrong(used)), "INVALID_INPUT");
		same(none, change(b.token(), moved, used), "INVALID_INPUT");
		assertPhone(b, b.phone());
	}

	private static void same(Reply one, Reply other, String code) {
		assertThat(one.errorCode()).isEqualTo(code);
		assertThat(other.status()).isEqualTo(one.status());
		assertThat(other.body()).isEqualTo(one.body());
	}

	@Test
	void recentPasswordIsCheckedBeforeOwnNumberIsCompared() throws Exception {
		String phone = newPhone();
		String fresh = registerMember(phone, PASSWORD).path("accessToken").asString();
		// 인증번호로 연 세션에는 비밀번호 확인이 없다
		assertFailure(change(fresh, phone, "123456"), 403, "REAUTH_REQUIRED");
		ok(passwordCheck(fresh, PASSWORD));
		assertFailure(change(fresh, phone, "123456"), 409, "PHONE_UNCHANGED");
		assertFailure(change(null, phone, "123456"), 401, "SESSION_INVALID");
		denied(change(newAdmin(null).token(), phone, "123456"));
	}

	// ---------------------------------------------------------------- 동시 요청

	@Test
	void onlyOneOfTwoAccountsGetsTheNumber() throws Exception {
		for (int round = 0; round < 5; round++) {
			Person[] people = { person(), person() };
			String next = newPhone();
			// 인증번호는 번호마다 최신 한 건이라 두 계정이 같은 코드를 쓴다
			String code = sendCode(people[round % 2].token(), next);
			List<Reply> replies = concurrently(2, i -> () -> change(people[i].token(), next, code));
			assertThat(replies).filteredOn(r -> r.status() == 200).hasSize(1);
			int winner = replies.get(0).status() == 200 ? 0 : 1;
			assertFailure(replies.get(1 - winner), 400, "INVALID_INPUT");
			assertPhone(people[winner], next);
			assertPhone(people[1 - winner], people[1 - winner].phone());
			assertThat(myPhone(people[winner].token())).isEqualTo(normalized(next));
			assertThat(myPhone(people[1 - winner].token())).isEqualTo(normalized(people[1 - winner].phone()));
			assertThat(otp(next)).isEqualTo("1:true");
		}
	}

	@Test
	void signupRacingForTheNumberLeavesOneAccount() throws Exception {
		for (int round = 0; round < 5; round++) {
			Person a = person();
			String next = newPhone();
			String code = sendCode(a.token(), next);
			ok(sendOtp(next, "sign_in"));
			String joining = lastCode(next, OtpPurpose.SIGN_IN);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? change(a.token(), next, code)
					: verifyOtp(next, joining, "sign_in"));
			ok(replies.get(1));
			assertThat(count("select count(*) from private.accounts where phone=?", normalized(next))).isEqualTo(1);
			if (replies.get(0).status() == 200) {
				assertPhone(a, next);
			}
			else {
				assertFailure(replies.get(0), 409, "PHONE_TAKEN");
				assertPhone(a, a.phone());
				assertThat(otp(next)).isEqualTo("0:false");
			}
		}
	}

	@Test
	void sameRequestSentTwiceAtOnceChangesOnce() throws Exception {
		Person a = person();
		String next = newPhone();
		String code = sendCode(a.token(), next);
		List<Reply> replies = concurrently(2, i -> () -> change(a.token(), next, code));
		assertThat(replies).filteredOn(r -> r.status() == 200).hasSize(1);
		assertThat(replies).filteredOn(r -> r.status() != 200).hasSize(1)
			.allSatisfy(r -> assertFailure(r, 409, "PHONE_UNCHANGED"));
		assertThat(otp(next)).isEqualTo("1:true");
		assertPhone(a, next);
	}

	// ---------------------------------------------------------------- 응답 유실

	/** 요청만 보내고 응답을 읽지 않은 채 연결을 끊는다. */
	private void sendAndHangUp(String token, String phone, String code) throws Exception {
		byte[] body = this.objectMapper.writeValueAsBytes(Map.of("phone", phone, "code", code));
		try (Socket socket = new Socket("localhost", this.port)) {
			socket.getOutputStream().write(("POST /api/v1/auth/phone-change HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer "
					+ token + "\r\nContent-Type: application/json\r\nContent-Length: " + body.length
					+ "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
			socket.getOutputStream().write(body);
			socket.getOutputStream().flush();
			socket.shutdownOutput();
		}
	}

	@Test
	void lostSuccessIsConfirmedByReadingTheProfile() throws Exception {
		Person a = person();
		String next = newPhone();
		String code = sendCode(a.token(), next);
		sendAndHangUp(a.token(), next, code);
		long until = System.nanoTime() + Duration.ofSeconds(10).toNanos();
		while (!myPhone(a.token()).equals(normalized(next))) {
			assertThat(System.nanoTime()).as("끊긴 요청의 번호 변경").isLessThan(until);
			Thread.sleep(50);
		}
		// 확인 전에 다시 보냈더라도 "이미 바뀜"이며 점유나 오입력과 섞이지 않는다
		assertFailure(change(a.token(), next, code), 409, "PHONE_UNCHANGED");
		// 비밀번호 확인 10분이 지난 뒤에도 X2로는 확인된다
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(change(a.token(), next, code), 403, "REAUTH_REQUIRED");
		assertThat(myPhone(a.token())).isEqualTo(normalized(next));
		assertPhone(a, next);
		ok(login(next, PASSWORD));
	}

	@Test
	void unsentRequestIsSeenAsOldNumberAndCanBeSentAgain() throws Exception {
		Person a = person();
		String next = newPhone();
		String code = sendCode(a.token(), next);
		assertThat(myPhone(a.token())).isEqualTo(normalized(a.phone()));
		ok(change(a.token(), next, code));
		assertThat(myPhone(a.token())).isEqualTo(normalized(next));
	}

	@Test
	void phoneNumbersStayOutOfTheLog(CapturedOutput output) throws Exception {
		Person a = person();
		String next = newPhone();
		String code = sendCode(a.token(), next);
		String busy = newPhone();
		String busyCode = sendCode(a.token(), busy);
		registerMember(busy, PASSWORD);
		int from = output.getAll().length();
		assertFailure(change(a.token(), busy, busyCode), 409, "PHONE_TAKEN");
		assertFailure(change(a.token(), next, wrong(code)), 400, "INVALID_INPUT");
		ok(change(a.token(), next, code));
		assertFailure(change(a.token(), next, code), 409, "PHONE_UNCHANGED");
		ok(me(a.token()));
		String log = output.getAll().substring(from);
		assertThat(log).contains("번호 변경 완료");
		for (String phone : List.of(a.phone(), next, busy)) {
			assertThat(log).doesNotContain(phone).doesNotContain(normalized(phone));
		}
		assertThat(log).doesNotContain(PROFILE_NAME);
	}

}
