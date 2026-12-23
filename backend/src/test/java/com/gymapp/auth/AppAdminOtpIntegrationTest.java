package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

import com.gymapp.GymPostgresContainer;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;

import tools.jackson.databind.JsonNode;

/**
 * 07 12.5·12.6절 Q-65. 앱 관리자의 인증 앱 등록, 로그인 확인, 기기 교체, 서버 복구를 실제 HTTP와 DB로 본다.
 * IP 해시 비밀을 따로 두어 다른 시험의 실패가 IP 집계에 섞이지 않는다.
 */
@TestPropertySource(properties = { "gym.auth.password.lockout.ip-window-max=20",
		"gym.auth.otp.hash-secret=YWRtaW4tb3RwLXRlc3Qtb25seS1pcC1oYXNoLXNlY3JldCEh" })
@ExtendWith(OutputCaptureExtension.class)
class AppAdminOtpIntegrationTest extends CenterIntegrationTestSupport {

	private static final String AUTH = "/api/v1/admin/auth/";
	private static final String OTP = AUTH + "otp/";
	private static final String PASS = "Test!12345";
	private static final String NEXT = "Other!12345";
	private static final String REFRESH_COOKIE = "__Secure-gym-admin=";
	private static final String OTP_COOKIE = "__Secure-gym-admin-otp=";

	@Autowired PasswordEncoder encoder;
	@Autowired ActorTransactions tx;
	@Autowired OtpCodes codes;
	@Autowired AuthProperties properties;

	private final List<UUID> made = new ArrayList<>();
	private UUID account;
	private String login;

	/** 비밀번호를 통과한 로그인 시도. */
	private record Try(Reply reply, String id, String cookie) {
		String step() {
			return this.reply.data().path("step").asString();
		}
	}
	private record Web(String token, String cookie, UUID session) {}

	@BeforeEach
	void operator() throws Exception {
		// IP 한 시간 창과 앞 시험의 잠금을 벗어난다.
		this.clock.advance(Duration.ofMinutes(61));
		this.login = "otp." + UUID.randomUUID().toString().substring(0, 18);
		this.account = appAdmin(this.login);
	}

	@AfterEach
	void removeQualifications() throws Exception {
		for (UUID id : this.made) run("delete from private.app_admins where account_id=?", id);
	}

	private UUID appAdmin(String id) throws Exception {
		UUID u = UUID.randomUUID();
		run("insert into private.accounts(id,kind,login_id,password_hash,password_changed_at) values (?,'admin',?,?,now())", u, id, this.encoder.encode(PASS));
		run("insert into private.app_admins(account_id,granted_at) values (?,?)", u, odt(this.clock.base().minusSeconds(1)));
		this.made.add(u);
		return u;
	}

	private static void run(String sql, Object... args) throws SQLException {
		try (Connection db = deployConnection()) {
			exec(db, sql, args);
		}
	}

	private static String value(String sql, Object... args) throws SQLException {
		try (Connection db = deployConnection(); var ps = db.prepareStatement(sql)) {
			for (int i = 0; i < args.length; i++) ps.setObject(i + 1, args[i]);
			try (var rs = ps.executeQuery()) {
				assertThat(rs.next()).isTrue();
				return rs.getString(1);
			}
		}
	}

	private Reply send(String method, String path, String token, String cookie, Object body) throws Exception {
		var b = HttpRequest.newBuilder(URI.create("http://localhost:" + this.port + path))
			.header("Content-Type", "application/json").header("Origin", "http://localhost:5173")
			.header("X-Admin-Request", "1");
		if (token != null) b.header("Authorization", "Bearer " + token);
		if (cookie != null) b.header("Cookie", cookie);
		b.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
				: HttpRequest.BodyPublishers.ofString(this.objectMapper.writeValueAsString(body)));
		var response = this.http.send(b.build(), HttpResponse.BodyHandlers.ofString());
		return new Reply(response.statusCode(), this.objectMapper.readTree(response.body()), response);
	}

	private static JsonNode ok(Reply r) {
		assertThat(r.status()).as(String.valueOf(r.body())).isEqualTo(200);
		assertThat(r.raw().headers().firstValue("Cache-Control").orElse("")).contains("no-store");
		return r.data();
	}

	private static String cookie(Reply r, String name) {
		return r.raw().headers().allValues("Set-Cookie").stream().filter(c -> c.startsWith(name)).findFirst()
			.map(c -> c.split(";")[0]).orElse(null);
	}

	private Reply password(String id, String pass, String cookie) throws Exception {
		return send("POST", AUTH + "login", null, cookie, Map.of("loginId", id, "password", pass));
	}

	private Try start() throws Exception {
		return start(this.login, null);
	}

	private Try start(String id, String cookie) throws Exception {
		Reply r = password(id, PASS, cookie);
		ok(r);
		return new Try(r, r.data().path("challengeId").asString(), cookie(r, OTP_COOKIE));
	}

	private Reply qr(Try t) throws Exception {
		return send("POST", OTP + "enrollment", null, t.cookie(), Map.of("challengeId", t.id()));
	}

	private Reply verify(Try t, String code) throws Exception {
		return send("POST", OTP + "verify", null, t.cookie(), Map.of("challengeId", t.id(), "code", code));
	}

	private Web web(Reply r) {
		return new Web(ok(r).path("accessToken").asString(), cookie(r, REFRESH_COOKIE),
				UUID.fromString(r.data().path("sessionId").asString()));
	}

	/** 등록을 마치고 다음 구간으로 옮긴다. */
	private OtpApp enrolled() throws Exception {
		Try t = start();
		OtpApp phone = OtpApp.scan(ok(qr(t)).path("qrPng").asString());
		web(verify(t, phone.code(this.clock.base())));
		nextStep();
		return phone;
	}

	private Web signIn(OtpApp phone) throws Exception {
		Web web = web(verify(start(), phone.code(this.clock.base())));
		nextStep();
		return web;
	}

	private void nextStep() {
		this.clock.advance(Duration.ofSeconds(30));
	}

	private Reply me(Web w) throws Exception {
		return call("GET", AUTH + "me", w.token(), null);
	}

	private Reply rotate(String cookie) throws Exception {
		return send("POST", AUTH + "refresh", null, cookie, null);
	}

	private Reply replace(Web w, String pass) throws Exception {
		return send("POST", OTP + "replacements", w.token(), null, Map.of("password", pass));
	}

	private Reply confirm(Web w, JsonNode started, String code) throws Exception {
		return send("POST", OTP + "replacements/confirm", w.token(), null, Map.of("replacementId",
				started.path("replacementId").asString(), "expectedVersion", started.path("version").asInt(), "code", code));
	}

	private Reply cancel(Web w, JsonNode started) throws Exception {
		return send("POST", OTP + "replacements/cancel", w.token(), null,
				Map.of("replacementId", started.path("replacementId").asString()));
	}

	private JsonNode status(Web w) throws Exception {
		return ok(send("GET", OTP + "status", w.token(), null, null));
	}

	private void state(Web w, int version, String state) throws Exception {
		JsonNode s = status(w);
		assertThat(s.path("registered").asBoolean()).isTrue();
		assertThat(s.path("version").asInt()).isEqualTo(version);
		assertThat(s.path("state").asString()).isEqualTo(state);
		assertThat(s.path("expiresAt").isNull()).isEqualTo(!state.equals("pending"));
		assertThat(s.path("replacementId").isNull()).isEqualTo(state.equals("none"));
	}

	private String events() throws Exception {
		return value("select coalesce(string_agg(operation||':'||outcome,',' order by tx,created),'') from "
				+ "(select *,xmin::text::bigint tx,ctid created from private.admin_security_events where account_id=?) e", this.account);
	}

	private String registration() throws Exception {
		return value("select coalesce(max(version||':'||encode(secret,'hex')||':'||key_no),'none') "
				+ "from private.admin_otp where account_id=?", this.account);
	}

	private long sessions() throws Exception {
		return count("select count(*) from private.auth_sessions where account_id=?", this.account);
	}

	private static void locked(Reply r, int seconds) {
		assertFailure(r, 429, "LOGIN_LOCKED");
		assertThat(r.body().path("error").path("retryable").asBoolean()).isTrue();
		assertThat(r.raw().headers().firstValue("Retry-After")).contains(Integer.toString(seconds));
	}

	// ---------------------------------------------------------------- 등록과 로그인

	@Test
	void firstLoginEnrollsThroughTheQrAndOpensASessionOnlyAfterTheNumber() throws Exception {
		Try t = start(this.login, REFRESH_COOKIE + "x".repeat(43));
		assertThat(t.reply().data().propertyNames()).containsExactlyInAnyOrder("step", "challengeId", "expiresAt");
		assertThat(t.step()).isEqualTo("enroll");
		assertThat(OffsetDateTime.parse(t.reply().data().path("expiresAt").asString()).toInstant())
			.isEqualTo(this.clock.base().plus(Duration.ofMinutes(5)));
		assertThat(t.reply().data().path("expiresAt").asString()).endsWith("Z");
		var cookies = t.reply().raw().headers().allValues("Set-Cookie");
		assertThat(cookies).hasSize(2);
		assertThat(cookies.get(0)).startsWith(REFRESH_COOKIE + ";").contains("Max-Age=0");
		assertThat(cookies.get(1)).startsWith(OTP_COOKIE).contains("Secure", "HttpOnly", "SameSite=Strict",
				"Path=/api/v1/admin/auth", "Max-Age=300").doesNotContain("Domain");
		assertThat(sessions()).isZero();
		// 로그인 시도와 쿠키로는 본인 조회·센터·업무·결과 확인·갱신을 열 수 없다.
		for (String token : new String[] { null, t.id(), t.cookie().split("=")[1] }) {
			for (String path : List.of(AUTH + "me", OTP + "status", "/api/v1/admin/me/centers", "/api/v1/admin/platform/centers")) {
				assertFailure(send("GET", path, token, t.cookie(), null), 401, "SESSION_INVALID");
			}
			assertFailure(send("POST", "/api/v1/command-results/query", token, t.cookie(), Map.of()), 401, "SESSION_INVALID");
			assertFailure(send("POST", OTP + "replacements", token, t.cookie(), Map.of("password", PASS)), 401, "SESSION_INVALID");
		}
		assertFailure(rotate(t.cookie()), 401, "SESSION_INVALID");
		assertFailure(rotate(REFRESH_COOKIE + t.cookie().split("=")[1]), 401, "SESSION_INVALID");

		// QR을 받기 전에는 번호 단계로 갈 수 없다. QR을 다시 받으면 이전 QR은 못 쓰고 기한은 그대로다.
		assertFailure(verify(t, "000000"), 403, "ACCESS_DENIED");
		JsonNode first = ok(qr(t));
		assertThat(first.propertyNames()).containsExactlyInAnyOrder("qrPng", "expiresAt");
		OtpApp stale = OtpApp.scan(first.path("qrPng").asString());
		assertThat(stale.label()).isEqualTo("/gym-app test:" + this.login);
		this.clock.advance(Duration.ofSeconds(60));
		JsonNode second = ok(qr(t));
		assertThat(second.path("expiresAt")).isEqualTo(first.path("expiresAt")).isEqualTo(t.reply().data().path("expiresAt"));
		OtpApp phone = OtpApp.scan(second.path("qrPng").asString());
		assertThat(phone.secret()).hasSize(20).isNotEqualTo(stale.secret());
		assertFailure(verify(t, stale.code(this.clock.base())), 400, "INVALID_INPUT");
		assertThat(registration()).isEqualTo("none");

		Reply done = verify(t, phone.code(this.clock.base()));
		Web web = web(done);
		assertThat(done.data().propertyNames()).containsExactlyInAnyOrder("accountId", "sessionId", "accessToken", "expiresAt",
				"passwordChangeRequired");
		assertThat(done.data().path("passwordChangeRequired").asBoolean()).isFalse();
		assertThat(cookie(done, OTP_COOKIE)).isEqualTo(OTP_COOKIE);
		ok(me(web));
		state(web, 1, "none");
		assertThat(cookie(rotate(web.cookie()), REFRESH_COOKIE)).isNotNull();
		// 끝난 시도는 다시 쓸 수 없고, 등록한 뒤에는 새 QR을 받을 수 없다.
		assertFailure(verify(t, phone.code(this.clock.base())), 409, "STATE_CHANGED");
		assertFailure(qr(t), 409, "STATE_CHANGED");
		nextStep();
		Try again = start();
		assertThat(again.step()).isEqualTo("verify");
		assertFailure(qr(again), 403, "ACCESS_DENIED");
		ok(me(web(verify(again, phone.code(this.clock.base())))));
		assertThat(count("select count(*) from private.admin_otp_challenges where account_id=? and secret is not null",
				this.account)).isZero();
		assertThat(events()).isEqualTo("login_password:success,otp_qr:success,otp_qr:success,otp_enroll:failure,"
				+ "otp_enroll:success,login_password:success,login_otp:success");
	}

	@Test
	void anAttemptBelongsToOneBrowserAccountAndStep() throws Exception {
		OtpApp phone = enrolled();
		Try mine = start();
		String other = "otp." + UUID.randomUUID().toString().substring(0, 18);
		appAdmin(other);
		Try theirs = start(other, null);
		String code = phone.code(this.clock.base());
		assertFailure(verify(new Try(null, mine.id(), theirs.cookie()), code), 403, "ACCESS_DENIED");
		assertFailure(verify(new Try(null, theirs.id(), mine.cookie()), code), 403, "ACCESS_DENIED");
		assertFailure(verify(new Try(null, mine.id(), null), code), 403, "ACCESS_DENIED");
		assertFailure(verify(new Try(null, mine.id(), mine.cookie() + "; " + mine.cookie()), code), 403, "ACCESS_DENIED");
		assertFailure(verify(new Try(null, UUID.randomUUID().toString(), mine.cookie()), code), 403, "ACCESS_DENIED");
		// 거절한 확인은 횟수에 넣지 않는다. 형식 오류도 비교하지 않는다.
		for (Object bad : new Object[] { "12345", "1234567", "12 456", "１２３４５６", "abcdef", "" }) {
			assertFailure(send("POST", OTP + "verify", null, mine.cookie(), Map.of("challengeId", mine.id(), "code", bad)),
					400, "INVALID_INPUT");
		}
		assertFailure(send("POST", OTP + "verify", null, mine.cookie(), Map.of("challengeId", mine.id(), "code", code, "x", 1)),
				400, "INVALID_INPUT");
		assertThat(count("select count(*) from private.password_failures where login_id=?", this.login)).isZero();
		// 같은 브라우저의 새 로그인은 이전 시도를 대체한다. 다른 브라우저의 시도는 그대로다.
		Try elsewhere = start();
		Try next = start(this.login, mine.cookie());
		assertFailure(verify(mine, code), 409, "STATE_CHANGED");
		// 브라우저의 쿠키는 새것으로 바뀌어 있으므로 이전 탭의 시도 번호는 찾지 못한다.
		assertFailure(verify(new Try(null, mine.id(), next.cookie()), code), 403, "ACCESS_DENIED");
		ok(verify(next, code));
		nextStep();
		ok(verify(elsewhere, phone.code(this.clock.base())));
		// 허용 출처와 전용 헤더가 없으면 닫힌다.
		assertFailure(call("POST", OTP + "verify", null, Map.of("challengeId", next.id(), "code", code)), 403, "ACCESS_DENIED");
		assertFailure(call("POST", OTP + "enrollment", null, Map.of("challengeId", next.id())), 403, "ACCESS_DENIED");
	}

	@Test
	void theAttemptEndsExactlyAtFiveMinutes() throws Exception {
		Try t = start();
		OtpApp phone = OtpApp.scan(ok(qr(t)).path("qrPng").asString());
		this.clock.advance(Duration.ofSeconds(300));
		assertFailure(verify(t, phone.code(this.clock.base())), 400, "OTP_EXPIRED");
		assertFailure(qr(t), 400, "OTP_EXPIRED");
		assertThat(count("select count(*) from private.admin_otp_challenges where account_id=? and secret is not null",
				this.account)).isZero();
		assertThat(registration()).isEqualTo("none");
		Try last = start();
		assertThat(last.step()).isEqualTo("enroll");
		phone = OtpApp.scan(ok(qr(last)).path("qrPng").asString());
		this.clock.advance(Duration.ofSeconds(299));
		ok(verify(last, phone.code(this.clock.base())));
	}

	@Test
	void aNumberWorksOnceEvenAcrossAttemptsAndAtTheSameTime() throws Exception {
		OtpApp phone = enrolled();
		// 한 구간 앞의 번호로 들어온 뒤 같은 번호는 못 쓰고 다음 번호는 쓴다. 뒤로 돌아갈 수도 없다.
		String early = phone.code(this.clock.base(), 1);
		ok(verify(start(), early));
		Try again = start();
		assertFailure(verify(again, early), 400, "INVALID_INPUT");
		assertFailure(verify(again, phone.code(this.clock.base())), 400, "INVALID_INPUT");
		this.clock.advance(Duration.ofSeconds(60));
		assertFailure(verify(again, phone.code(this.clock.base(), -2)), 400, "INVALID_INPUT");
		ok(verify(again, phone.code(this.clock.base())));
		this.clock.advance(Duration.ofSeconds(60));
		for (int round = 0; round < 5; round++) {
			String code = phone.code(this.clock.base());
			List<Try> tries = List.of(start(), start(), start());
			assertThat(concurrently(3, i -> () -> verify(tries.get(i), code))).extracting(Reply::status)
				.containsExactlyInAnyOrder(200, 400, 400);
			nextStep();
			Try same = start();
			String next = phone.code(this.clock.base());
			var replies = concurrently(3, i -> () -> verify(same, next));
			assertThat(replies.stream().filter(r -> r.status() == 200)).hasSize(1);
			assertThat(replies.stream().filter(r -> r.status() != 200)).allSatisfy(r -> assertThat(r.errorCode())
				.isIn("STATE_CHANGED", "INVALID_INPUT"));
			nextStep();
		}
	}

	@Test
	void concurrentEnrollmentRegistersOnlyOnePhone() throws Exception {
		for (int round = 0; round < 5; round++) {
			run("update private.admin_otp set version=version+1,secret=null,key_no=null,last_step=null,registered_at=null "
					+ "where account_id=?", this.account);
			List<Try> tries = List.of(start(), start());
			List<OtpApp> phones = new ArrayList<>();
			for (Try t : tries) phones.add(OtpApp.scan(ok(qr(t)).path("qrPng").asString()));
			var replies = concurrently(2, i -> () -> verify(tries.get(i), phones.get(i).code(this.clock.base())));
			assertThat(replies).extracting(Reply::status).containsExactlyInAnyOrder(200, 409);
			int winner = replies.get(0).status() == 200 ? 0 : 1;
			nextStep();
			assertFailure(verify(start(), phones.get(1 - winner).code(this.clock.base())), 400, "INVALID_INPUT");
			ok(verify(start(), phones.get(winner).code(this.clock.base())));
			nextStep();
		}
	}

	// ---------------------------------------------------------------- 횟수와 잠금

	@Test
	void passwordAndNumberFailuresShareTheLockAndNothingBeforeTheLoginResetsIt() throws Exception {
		OtpApp phone = enrolled();
		Web open = signIn(phone);
		Try first = start();
		assertFailure(password(this.login, "wrong", null), 400, "INVALID_INPUT");
		assertFailure(password(" " + this.login.toUpperCase() + " ", "wrong", null), 400, "INVALID_INPUT");
		String wrong = phone.wrong(this.clock.base());
		assertFailure(verify(first, wrong), 400, "INVALID_INPUT");
		// 비밀번호 단계를 다시 통과하고 다른 브라우저로 나눠도 이어서 센다.
		Try second = start();
		assertFailure(verify(second, wrong), 400, "INVALID_INPUT");
		Try third = start();
		locked(verify(third, wrong), 900);
		String good = phone.code(this.clock.base());
		for (Try t : List.of(first, second, third)) locked(verify(t, good), 900);
		this.clock.advance(Duration.ofSeconds(100));
		locked(password(this.login, PASS, null), 800);
		assertThat(count("select count(*) from private.password_failures where login_id=? and cleared_at is null", this.login))
			.isEqualTo(5);
		assertThat(count("select count(*) from private.admin_otp_challenges where account_id=? and state='open'", this.account))
			.isZero();
		assertThat(events()).endsWith("login_otp:failure,login_lock:failure");
		// 이미 연 세션은 그대로이고, 잠금이 끝나도 이전 시도는 살아나지 않는다.
		ok(me(open));
		this.clock.advance(Duration.ofSeconds(799));
		locked(password(this.login, PASS, null), 1);
		this.clock.advance(Duration.ofSeconds(1));
		Try after = start();
		assertFailure(verify(after, phone.wrong(this.clock.base())), 400, "INVALID_INPUT");
		ok(verify(after, phone.code(this.clock.base())));
		assertThat(count("select count(*) from private.password_failures where login_id=? and cleared_at is null", this.login))
			.isZero();
	}

	/** 서버가 다시 뜬 것처럼 서비스를 새로 만들어도 잠금과 시도는 DB에 남아 있다. */
	@Test
	void theLockAndTheAttemptSurviveARestart() throws Exception {
		OtpApp phone = enrolled();
		Try open = start();
		var cipher = new AdminOtpCipher(this.properties);
		var auth = new AdminAuthService(this.tx, this.encoder, new PasswordPolicy(), this.properties, this.tokens,
				this.codes, this.clock, cipher);
		var otp = new AdminOtpService(this.tx, auth, cipher, this.tokens, this.codes, this.properties, this.clock);
		String browser = open.cookie().substring(OTP_COOKIE.length());
		assertThat(otp.verify(UUID.fromString(open.id()), browser, phone.code(this.clock.base()), "127.0.0.1").access()
			.accountId()).isEqualTo(this.account);
		nextStep();
		Try next = start();
		String wrong = phone.wrong(this.clock.base());
		for (int i = 0; i < 4; i++) assertFailure(verify(next, wrong), 400, "INVALID_INPUT");
		locked(verify(next, wrong), 900);
		for (ThrowingCallable work : List.<ThrowingCallable>of(
				() -> auth.login(this.login, PASS, "127.0.0.1", null),
				() -> otp.verify(UUID.fromString(next.id()), next.cookie().substring(OTP_COOKIE.length()),
						phone.code(this.clock.base()), "127.0.0.1"))) {
			assertThatThrownBy(work).isInstanceOfSatisfying(ApiException.class,
					ex -> assertThat(ex.code()).isEqualTo(ErrorCode.LOGIN_LOCKED));
		}
	}

	/** 완료 응답을 잃은 탭 A는 새로 로그인하고, 그 사이 다른 탭 B의 세션은 끊기지 않는다. */
	@Test
	void aLostCompletionIsRecoveredByANewLoginWithoutTouchingOtherSessions() throws Exception {
		Try a = start();
		OtpApp phone = OtpApp.scan(ok(qr(a)).path("qrPng").asString());
		// 등록을 마친 응답을 잃었다고 보고 버린다. 서버에는 등록과 세션이 남아 있다.
		ok(verify(a, phone.code(this.clock.base())));
		assertFailure(verify(a, phone.code(this.clock.base())), 409, "STATE_CHANGED");
		nextStep();
		Web b = signIn(phone);
		Try again = start();
		assertThat(again.step()).isEqualTo("verify");
		assertFailure(qr(again), 403, "ACCESS_DENIED");
		Web w = web(verify(again, phone.code(this.clock.base())));
		ok(me(w));
		ok(me(b));
		assertThat(sessions()).isEqualTo(3);
		// 완료되지 않은 등록이면 새 로그인에서 새 QR을 받는다.
		this.login = "otp." + UUID.randomUUID().toString().substring(0, 18);
		this.account = appAdmin(this.login);
		Try lost = start();
		ok(qr(lost));
		Try fresh = start();
		assertThat(fresh.step()).isEqualTo("enroll");
		OtpApp registered = OtpApp.scan(ok(qr(fresh)).path("qrPng").asString());
		ok(verify(fresh, registered.code(this.clock.base())));
	}

	@Test
	void parallelGuessesNeverCompareMoreThanFive() throws Exception {
		OtpApp phone = enrolled();
		List<Try> tries = List.of(start(), start(), start());
		String wrong = phone.wrong(this.clock.base());
		var replies = concurrently(12, i -> () -> verify(tries.get(i % 3), wrong));
		assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(400, 409, 429));
		assertThat(count("select count(*) from private.password_failures where login_id=?", this.login)).isEqualTo(5);
		assertThat(count("select count(*) from private.admin_security_events where account_id=? and operation='login_lock'",
				this.account)).isOne();
		locked(verify(tries.get(0), phone.code(this.clock.base())), 900);
	}

	@Test
	void theTwentiethFailureFromOneAddressStopsEveryAccount() throws Exception {
		OtpApp phone = enrolled();
		for (int i = 0; i < 18; i++) assertFailure(password("nobody." + i, "wrong", null), 400, "INVALID_INPUT");
		Try t = start();
		Try other = start();
		String wrong = phone.wrong(this.clock.base());
		assertFailure(verify(t, wrong), 400, "INVALID_INPUT");
		locked(verify(t, wrong), 3600);
		locked(verify(other, phone.code(this.clock.base())), 3600);
		locked(password(this.login, PASS, null), 3600);
		// 없는 아이디의 실패는 앱 관리자의 기록이 아니다.
		assertThat(events()).doesNotContain("login_password:failure").endsWith("login_otp:failure,login_lock:failure");
		this.clock.advance(Duration.ofHours(1));
		ok(verify(start(), phone.code(this.clock.base())));
	}

	// ---------------------------------------------------------------- 기기 교체

	@Test
	void replacementKeepsTheOldPhoneUntilTheNewNumberAndThenOnlyThisSession() throws Exception {
		OtpApp old = enrolled();
		Web s1 = signIn(old);
		Web s2 = signIn(old);
		String before = registration();
		ok(send("POST", AUTH + "password-check", s1.token(), null, Map.of("password", PASS)));
		assertFailure(replace(s1, "wrong"), 400, "INVALID_INPUT");
		state(s1, 1, "none");
		JsonNode started = ok(replace(s1, PASS));
		assertThat(started.propertyNames()).containsExactlyInAnyOrder("replacementId", "qrPng", "expiresAt", "version");
		assertThat(OffsetDateTime.parse(started.path("expiresAt").asString()).toInstant())
			.isEqualTo(this.clock.base().plus(Duration.ofMinutes(5)));
		OtpApp fresh = OtpApp.scan(started.path("qrPng").asString());
		state(s1, 1, "pending");
		assertThat(status(s2).path("replacementId")).isEqualTo(started.path("replacementId"));
		// 다른 세션은 이 후보를 확인하거나 취소하지 못한다. 확인 전에는 이전 기기만 로그인한다.
		assertFailure(confirm(s2, started, fresh.code(this.clock.base())), 403, "ACCESS_DENIED");
		assertFailure(cancel(s2, started), 403, "ACCESS_DENIED");
		assertFailure(confirm(s1, started, fresh.wrong(this.clock.base())), 400, "INVALID_INPUT");
		assertFailure(verify(start(), fresh.code(this.clock.base())), 400, "INVALID_INPUT");
		Web s3 = signIn(old);
		assertThat(registration()).isEqualTo(before);
		Try pending = start();
		long expiry = Long.parseLong(value("select extract(epoch from expires_at)::bigint from private.auth_sessions where id=?",
				s1.session()));

		Reply done = confirm(s1, started, fresh.code(this.clock.base()));
		assertThat(ok(done).propertyNames()).containsExactlyInAnyOrder("replacementId", "state", "version");
		assertThat(done.data().path("state").asString()).isEqualTo("completed");
		assertThat(done.data().path("version").asInt()).isEqualTo(2);
		assertThat(done.raw().headers().allValues("Set-Cookie")).isEmpty();
		state(s1, 2, "completed");
		assertThat(status(s1).path("replacementId")).isEqualTo(started.path("replacementId"));
		for (Web gone : List.of(s2, s3)) {
			assertFailure(me(gone), 401, "SESSION_INVALID");
			assertFailure(rotate(gone.cookie()), 401, "SESSION_INVALID");
		}
		assertFailure(verify(pending, old.code(this.clock.base())), 409, "STATE_CHANGED");
		assertThat(sessions()).isOne();
		assertThat(Long.parseLong(value("select extract(epoch from expires_at)::bigint from private.auth_sessions where id=?",
				s1.session()))).isEqualTo(expiry);
		assertFailure(send("PUT", AUTH + "password", s1.token(), null, Map.of("password", NEXT)), 403, "REAUTH_REQUIRED");
		assertFailure(confirm(s1, started, fresh.code(this.clock.base())), 409, "STATE_CHANGED");
		assertFailure(cancel(s1, started), 409, "STATE_CHANGED");
		// 새 기기의 확인 번호도 로그인에 다시 쓸 수 없고, 이전 기기는 더 받지 않는다.
		assertFailure(verify(start(), fresh.code(this.clock.base())), 400, "INVALID_INPUT");
		nextStep();
		assertFailure(verify(start(), old.code(this.clock.base())), 400, "INVALID_INPUT");
		ok(verify(start(), fresh.code(this.clock.base())));
		ok(rotate(s1.cookie()));
		assertThat(events()).contains("replace_start:failure", "replace_start:success", "replace_confirm:failure",
				"replace_confirm:success");
	}

	@Test
	void cancelReissueExpiryAndLogoutKeepTheOldRegistration() throws Exception {
		OtpApp old = enrolled();
		Web s1 = signIn(old);
		String before = registration();
		JsonNode one = ok(replace(s1, PASS));
		JsonNode cancelled = ok(cancel(s1, one));
		assertThat(cancelled.path("state").asString()).isEqualTo("cancelled");
		assertThat(cancelled.path("version").asInt()).isEqualTo(1);
		state(s1, 1, "cancelled");
		assertFailure(confirm(s1, one, OtpApp.scan(one.path("qrPng").asString()).code(this.clock.base())), 409, "STATE_CHANGED");
		JsonNode two = ok(replace(s1, PASS));
		JsonNode three = ok(replace(s1, PASS));
		assertFailure(confirm(s1, two, OtpApp.scan(two.path("qrPng").asString()).code(this.clock.base())), 409, "STATE_CHANGED");
		assertThat(status(s1).path("replacementId")).isEqualTo(three.path("replacementId"));
		this.clock.advance(Duration.ofMinutes(5));
		state(s1, 1, "expired");
		assertFailure(confirm(s1, three, OtpApp.scan(three.path("qrPng").asString()).code(this.clock.base())), 409, "STATE_CHANGED");
		assertFailure(cancel(s1, three), 409, "STATE_CHANGED");
		JsonNode four = ok(replace(s1, PASS));
		var stale = this.objectMapper.createObjectNode().put("replacementId", four.path("replacementId").asString()).put("version", 2);
		assertFailure(confirm(s1, stale, OtpApp.scan(four.path("qrPng").asString()).code(this.clock.base())), 409, "STATE_CHANGED");
		ok(send("POST", AUTH + "logout", s1.token(), null, null));
		assertThat(count("select count(*) from private.admin_otp_replacements where account_id=? and secret is not null",
				this.account)).isZero();
		assertThat(registration()).isEqualTo(before);
		state(signIn(old), 1, "cancelled");
	}

	@Test
	void replacementFailuresLockOnlyThisSessionsReplacement() throws Exception {
		OtpApp old = enrolled();
		Web s1 = signIn(old);
		Web s2 = signIn(old);
		assertFailure(replace(s1, "wrong"), 400, "INVALID_INPUT");
		assertFailure(replace(s1, "wrong"), 400, "INVALID_INPUT");
		JsonNode one = ok(replace(s1, PASS));
		String wrong = OtpApp.scan(one.path("qrPng").asString()).wrong(this.clock.base());
		assertFailure(confirm(s1, one, wrong), 400, "INVALID_INPUT");
		ok(cancel(s1, one));
		JsonNode two = ok(replace(s1, PASS));
		OtpApp fresh = OtpApp.scan(two.path("qrPng").asString());
		assertFailure(confirm(s1, two, fresh.wrong(this.clock.base())), 400, "INVALID_INPUT");
		locked(confirm(s1, two, fresh.wrong(this.clock.base())), 900);
		locked(confirm(s1, two, fresh.code(this.clock.base())), 900);
		locked(replace(s1, PASS), 900);
		state(s1, 1, "cancelled");
		// 비밀번호 변경용 확인과 로그인, 다른 세션의 교체는 따로 센다.
		ok(send("POST", AUTH + "password-check", s1.token(), null, Map.of("password", PASS)));
		signIn(old);
		ok(replace(s2, PASS));
		this.clock.advance(Duration.ofSeconds(870));
		ok(replace(web(rotate(s1.cookie())), PASS));
		assertThat(events()).contains("replace_confirm:failure,replace_lock:failure");
		assertThat(count("select count(*) from private.password_failures where login_id=? and status='failed'", this.login)).isZero();
	}

	@Test
	void confirmationRacesLeaveExactlyOneWorkingPhone() throws Exception {
		OtpApp phone = enrolled();
		for (int round = 0; round < 6; round++) {
			OtpApp current = phone;
			Web s1 = signIn(current);
			Web s2 = signIn(current);
			JsonNode started = ok(replace(s1, PASS));
			OtpApp fresh = OtpApp.scan(started.path("qrPng").asString());
			Try login = start();
			int mode = round % 3;
			int version = started.path("version").asInt();
			var replies = concurrently(3, i -> () -> switch (i) {
				case 0 -> confirm(s1, started, fresh.code(this.clock.base()));
				case 1 -> mode == 0 ? cancel(s1, started) : mode == 1 ? verify(login, current.code(this.clock.base()))
						: confirm(s1, started, fresh.code(this.clock.base()));
				default -> rotate(s2.cookie());
			});
			assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(200, 401, 409));
			boolean replaced = status(s1).path("version").asInt() == version + 1;
			if (mode == 0) assertThat(replies.subList(0, 2)).extracting(Reply::status).containsExactlyInAnyOrder(200, 409);
			else assertThat(replaced).isTrue();
			if (mode == 2) assertThat(replies.subList(0, 2)).extracting(Reply::status).containsExactlyInAnyOrder(200, 409);
			if (replaced) assertThat(sessions()).isOne();
			nextStep();
			OtpApp works = replaced ? fresh : current;
			OtpApp dead = replaced ? current : fresh;
			assertFailure(verify(start(), dead.code(this.clock.base())), 400, "INVALID_INPUT");
			ok(verify(start(), works.code(this.clock.base())));
			nextStep();
			phone = works;
		}
	}

	@Test
	void aFailureInTheMiddleOfConfirmationRollsEverythingBack() throws Exception {
		OtpApp old = enrolled();
		Web s1 = signIn(old);
		Web s2 = signIn(old);
		JsonNode started = ok(replace(s1, PASS));
		OtpApp fresh = OtpApp.scan(started.path("qrPng").asString());
		Try login = start();
		String before = registration();
		// 마지막 단계인 기록 저장만 실패시킨다(P0001 "otp event stop").
		run("create function public.otp_event_stop() returns trigger language plpgsql as "
				+ "$$ begin raise exception 'otp event stop'; end $$");
		run("create trigger otp_event_stop before insert on private.admin_security_events for each row "
				+ "when (new.account_id='" + this.account + "'::uuid) execute function public.otp_event_stop()");
		try {
			assertThat(confirm(s1, started, fresh.code(this.clock.base())).status()).isEqualTo(500);
			assertThat(verify(login, old.code(this.clock.base())).status()).isEqualTo(500);
		}
		finally {
			run("drop trigger otp_event_stop on private.admin_security_events");
			run("drop function public.otp_event_stop()");
		}
		assertThat(registration()).isEqualTo(before);
		ok(me(s2));
		state(s1, 1, "pending");
		ok(verify(login, old.code(this.clock.base())));
		ok(confirm(s1, started, fresh.code(this.clock.base())));
	}

	// ---------------------------------------------------------------- 서버 복구

	/** 다른 시험이 남긴 앱 관리자를 잠시 회수해 단독 조건을 만든다. */
	private void alone(Work work) throws Exception {
		run("create table public.otp_others as select account_id from private.app_admins where revoked_at is null and account_id<>?",
				this.account);
		run("update private.app_admins set revoked_at=greatest(now(),granted_at) where account_id in (select account_id from public.otp_others)");
		try {
			work.run();
		}
		finally {
			run("update private.app_admins set revoked_at=null where account_id in (select account_id from public.otp_others)");
			run("drop table public.otp_others");
		}
	}

	private interface Work {
		void run() throws Exception;
	}

	private UUID recover(String id, String pass, boolean reset) throws Exception {
		try (Connection db = deployConnection()) {
			return AdminBootstrap.execute(db, id, pass, true, reset);
		}
	}

	@Test
	void serverResetRequiresEnrollmentAgainWhilePlainRecoveryKeepsThePhone() throws Exception {
		OtpApp old = enrolled();
		alone(() -> {
			Web s1 = signIn(old);
			Try pending = start();
			assertThat(recover(this.login, NEXT, false)).isEqualTo(this.account);
			assertFailure(me(s1), 401, "SESSION_INVALID");
			assertFailure(verify(pending, old.code(this.clock.base())), 409, "STATE_CHANGED");
			assertFailure(password(this.login, PASS, null), 400, "INVALID_INPUT");
			recover(this.login, PASS, false);
			Try kept = start();
			assertThat(kept.step()).isEqualTo("verify");
			Web s2 = web(verify(kept, old.code(this.clock.base())));
			nextStep();

			JsonNode started = ok(replace(s2, PASS));
			Try open = start();
			String before = registration();
			assertThatThrownBy(() -> recover("unknown.id", NEXT, true)).isInstanceOf(RuntimeException.class);
			assertThatThrownBy(() -> recover(this.login, "short", true)).isInstanceOf(IllegalArgumentException.class);
			appAdmin("otp.second." + UUID.randomUUID().toString().substring(0, 8));
			assertThatThrownBy(() -> recover(this.login, NEXT, true)).isInstanceOf(RuntimeException.class);
			run("delete from private.app_admins where account_id=?", this.made.getLast());
			assertThat(registration()).isEqualTo(before);
			ok(me(s2));

			recover(this.login, PASS, true);
			assertThat(registration()).isEqualTo("none");
			assertThat(sessions()).isZero();
			assertThat(count("select count(*) from private.admin_otp_replacements where account_id=? and state='pending'",
					this.account)).isZero();
			assertFailure(confirm(s2, started, "000000"), 401, "SESSION_INVALID");
			assertFailure(rotate(s2.cookie()), 401, "SESSION_INVALID");
			assertFailure(verify(open, old.code(this.clock.base())), 409, "STATE_CHANGED");
			Try again = start();
			assertThat(again.step()).isEqualTo("enroll");
			OtpApp fresh = OtpApp.scan(ok(qr(again)).path("qrPng").asString());
			Web s3 = web(verify(again, fresh.code(this.clock.base())));
			assertThat(status(s3).path("version").asInt()).isEqualTo(3);
			nextStep();
			assertFailure(verify(start(), old.code(this.clock.base())), 400, "INVALID_INPUT");
			ok(verify(start(), fresh.code(this.clock.base())));
			// 서버 복구는 실제 시각으로 남아 시험 시계의 사건과 순서가 다를 수 있다.
			assertThat(count("select count(*) from private.admin_security_events where account_id=? and operation='server_recover'",
					this.account)).isEqualTo(2);
			assertThat(count("select count(*) from private.admin_security_events where account_id=? and operation='server_reset_otp'",
					this.account)).isOne();
		});
	}

	@Test
	void resetRacesWithLoginAndReplacementAndAlwaysEndsUnregistered() throws Exception {
		alone(() -> {
			for (int round = 0; round < 4; round++) {
				OtpApp old = enrolled();
				Web s1 = signIn(old);
				JsonNode started = ok(replace(s1, PASS));
				OtpApp fresh = OtpApp.scan(started.path("qrPng").asString());
				Try login = start();
				var replies = concurrently(3, i -> () -> switch (i) {
					case 0 -> {
						recover(this.login, PASS, true);
						yield new Reply(200, null, null);
					}
					case 1 -> verify(login, old.code(this.clock.base()));
					default -> confirm(s1, started, fresh.code(this.clock.base()));
				});
				assertThat(replies.get(0).status()).isEqualTo(200);
				assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(200, 401, 409));
				assertThat(registration()).isEqualTo("none");
				assertThat(sessions()).isZero();
				assertThat(start().step()).isEqualTo("enroll");
				nextStep();
			}
		});
	}

	// ---------------------------------------------------------------- 로그인 이력(V36)

	private String history(Web w, String filter) throws Exception {
		var day = this.clock.base().atZone(java.time.ZoneId.of("Asia/Seoul")).toLocalDate();
		var out = new ArrayList<String>();
		ok(call("GET", "/api/v1/admin/platform/login-history?fromDate=" + day.minusDays(2) + "&untilDate=" + day.plusDays(2) + filter,
				w.token(), null)).forEach(r -> out.add(r.path("operation").asString() + ":" + r.path("outcome").asString()));
		return String.join(",", out.reversed());
	}

	/** 한 번의 시도가 한 번씩, 처음부터 끝까지 시간순으로 남는다. */
	@Test
	void loginHistoryShowsEachStepOnce() throws Exception {
		Try first = start();
		nextStep();
		OtpApp phone = OtpApp.scan(ok(qr(first)).path("qrPng").asString());
		nextStep();
		assertFailure(verify(first, phone.wrong(this.clock.base())), 400, "INVALID_INPUT");
		nextStep();
		ok(verify(first, phone.code(this.clock.base())));
		nextStep();
		assertFailure(password(this.login, "wrong", null), 400, "INVALID_INPUT");
		nextStep();
		Try second = start();
		nextStep();
		Web web = web(verify(second, phone.code(this.clock.base())));
		nextStep();
		assertFailure(send("POST", AUTH + "password-check", web.token(), null, Map.of("password", "wrong")), 400, "INVALID_INPUT");
		nextStep();
		ok(send("POST", AUTH + "password-check", web.token(), null, Map.of("password", PASS)));
		nextStep();
		ok(send("PUT", AUTH + "password", web.token(), null, Map.of("password", NEXT)));
		nextStep();
		JsonNode gone = ok(replace(web, NEXT));
		nextStep();
		ok(cancel(web, gone));
		nextStep();
		JsonNode started = ok(replace(web, NEXT));
		nextStep();
		OtpApp fresh = OtpApp.scan(started.path("qrPng").asString());
		ok(confirm(web, started, fresh.code(this.clock.base())));
		nextStep();
		String steps = "login_password:success,otp_qr:success,otp_enroll:failure,otp_enroll:success,login_password:failure,"
				+ "login_password:success,login_otp:success,password_check:failure,password_check:success,password_change:success,"
				+ "replace_start:success,replace_cancel:success,replace_start:success,replace_confirm:success";
		assertThat(history(web, "")).isEqualTo(steps);
		assertThat(history(web, "&outcome=failure")).isEqualTo("otp_enroll:failure,login_password:failure,password_check:failure");

		// 갱신과 본인 조회, 형식 오류, 재인증 없는 변경은 남지 않는다.
		web = web(rotate(web.cookie()));
		ok(me(web));
		assertFailure(send("POST", AUTH + "password-check", web.token(), null, Map.of("x", 1)), 400, "INVALID_INPUT");
		assertFailure(send("PUT", AUTH + "password", web.token(), null, Map.of("password", PASS)), 403, "REAUTH_REQUIRED");
		// 없는 아이디와 직원 아이디의 시도는 어떤 앱 관리자에게도 붙지 않는다.
		long all = count("select count(*) from private.admin_security_events");
		assertFailure(password("nobody." + this.login.substring(4, 16), PASS, null), 400, "INVALID_INPUT");
		Admin head = newAdmin(provisionCenter("이력 밖 직원"));
		assertFailure(password(value("select login_id from private.accounts where id=?", head.accountId()), PASS, null), 400, "INVALID_INPUT");
		ok(send("POST", AUTH + "logout", head.token(), null, null));
		assertThat(count("select count(*) from private.admin_security_events")).isEqualTo(all);
		assertThat(history(web, "")).isEqualTo(steps);

		// 비밀번호 확인 잠금은 잠기는 순간 한 번이다. 잠긴 동안의 시도는 비교하지 않아 남지 않는다.
		for (int i = 0; i < 4; i++) {
			assertFailure(send("POST", AUTH + "password-check", web.token(), null, Map.of("password", "wrong")), 400, "INVALID_INPUT");
			this.clock.advance(Duration.ofSeconds(1));
		}
		for (int i = 0; i < 3; i++) {
			assertThat(send("POST", AUTH + "password-check", web.token(), null, Map.of("password", "wrong")).status()).isEqualTo(429);
			this.clock.advance(Duration.ofSeconds(1));
		}
		String failed = "password_check:failure";
		assertThat(events()).endsWith(String.join(",", failed, failed, failed, failed, failed, "password_check_lock:failure"));
		ok(send("POST", AUTH + "logout", web.token(), null, null));
		assertThat(events()).endsWith("password_check_lock:failure,logout:success");
		assertFailure(send("POST", AUTH + "logout", web.token(), null, null), 401, "SESSION_INVALID");
		assertThat(count("select count(*) from private.admin_security_events where account_id=? and operation='logout'", this.account)).isOne();
		// 로그인 단계는 활동 기록에 남지 않는다.
		assertThat(count("select count(*) from private.app_admin_activities where account_id=?", this.account)).isZero();
	}

	/** 동시에 틀려도 잠금은 한 번만 적힌다. */
	@Test
	void simultaneousPasswordCheckFailuresRecordOneLock() throws Exception {
		Web web = signIn(enrolled());
		var replies = concurrently(8, i -> () -> send("POST", AUTH + "password-check", web.token(), null, Map.of("password", "wrong")));
		assertThat(replies).allMatch(r -> r.status() == 400 || r.status() == 429);
		assertThat(count("select count(*) from private.admin_security_events where account_id=? and operation='password_check'", this.account))
			.isEqualTo(5);
		assertThat(count("select count(*) from private.admin_security_events where account_id=? and operation='password_check_lock'", this.account))
			.isOne();
	}

	// ---------------------------------------------------------------- 자격, 비밀번호, 직원

	@Test
	void sessionsWithoutTheNumberAndStaffAccountsStayOutside() throws Exception {
		OtpApp phone = enrolled();
		// 번호를 확인하지 않은 앱 관리자 세션은 접근·갱신 모두 무효다.
		UUID bare = UUID.randomUUID();
		run("insert into private.auth_sessions(id,account_id,audience,last_active_at,expires_at) values (?,?,'admin_web',?,?)",
				bare, this.account, odt(this.clock.base()), odt(this.clock.base().plus(Duration.ofDays(1))));
		String token = this.tokens.issueAccessToken(this.account, bare, TokenService.AUDIENCE_ADMIN).value();
		assertFailure(call("GET", AUTH + "me", token, null), 401, "SESSION_INVALID");
		// 비밀번호 변경은 이전 비밀번호로 시작한 시도를 끝낸다.
		Web s1 = signIn(phone);
		Try before = start();
		ok(send("POST", AUTH + "password-check", s1.token(), null, Map.of("password", PASS)));
		ok(send("PUT", AUTH + "password", s1.token(), null, Map.of("password", NEXT)));
		assertFailure(verify(before, phone.code(this.clock.base())), 409, "STATE_CHANGED");
		// 자격을 회수하면 시도도 끝난다. 다시 부여해도 되살아나지 않는다.
		Reply r = password(this.login, NEXT, null);
		Try open = new Try(r, ok(r).path("challengeId").asString(), cookie(r, OTP_COOKIE));
		run("update private.app_admins set revoked_at=granted_at where account_id=?", this.account);
		run("update private.app_admins set revoked_at=null where account_id=?", this.account);
		assertFailure(verify(open, phone.code(this.clock.base())), 409, "STATE_CHANGED");

		Admin head = newAdmin(provisionCenter("직원 확인"));
		run("update private.accounts set password_hash=?,password_changed_at=now() where id=?", this.encoder.encode(PASS), head.accountId());
		String id = value("select login_id from private.accounts where id=?", head.accountId());
		Reply staff = password(id, PASS, null);
		assertThat(ok(staff).propertyNames()).containsExactlyInAnyOrder("accountId", "sessionId", "accessToken", "expiresAt",
				"passwordChangeRequired");
		assertThat(staff.raw().headers().allValues("Set-Cookie")).hasSize(1);
		Web web = web(staff);
		for (Reply denied : List.of(send("GET", OTP + "status", web.token(), null, null), replace(web, PASS),
				cancel(web, this.objectMapper.createObjectNode().put("replacementId", UUID.randomUUID().toString())))) {
			assertFailure(denied, 403, "ACCESS_DENIED");
		}
		assertFailure(password(id, "wrong", null), 400, "INVALID_INPUT");
		assertThat(count("select count(*) from private.admin_security_events where account_id=?", head.accountId())).isZero();
		assertThat(count("select count(*) from private.admin_otp_challenges where account_id=?", head.accountId())).isZero();
		assertFailure(send("GET", OTP + "status", newMemberToken(), null, null), 403, "ACCESS_DENIED");
	}

	// ---------------------------------------------------------------- 비밀값

	@Test
	void secretsStayEncryptedBoundToTheAccountAndOutOfEveryLog(CapturedOutput output) throws Exception {
		Try t = start();
		String enrollment = ok(qr(t)).path("qrPng").asString();
		OtpApp phone = OtpApp.scan(enrollment);
		String wrong = phone.wrong(this.clock.base());
		assertFailure(verify(t, wrong), 400, "INVALID_INPUT");
		String code = phone.code(this.clock.base());
		Web s1 = web(verify(t, code));
		nextStep();
		JsonNode started = ok(replace(s1, PASS));
		OtpApp fresh = OtpApp.scan(started.path("qrPng").asString());
		assertThat(status(s1).toString()).doesNotContain("qrPng");

		// 저장된 값은 암호문이다. 다른 계정의 값을 옮기면 풀리지 않아 로그인이 닫히고, 원인이 로그에 남는다.
		String stored = value("select string_agg(encode(secret,'hex'),',') from (select secret from private.admin_otp where account_id=? "
				+ "union all select secret from private.admin_otp_replacements where account_id=?) s", this.account, this.account);
		for (OtpApp app : List.of(phone, fresh)) {
			assertThat(stored).doesNotContain(java.util.HexFormat.of().formatHex(app.secret()));
		}
		UUID mine = this.account;
		String other = "otp." + UUID.randomUUID().toString().substring(0, 18);
		UUID target = appAdmin(other);
		run("insert into private.admin_otp(account_id,version,secret,key_no,last_step,registered_at,updated_at) "
				+ "select ?,1,secret,key_no,0,registered_at,now() from private.admin_otp where account_id=?", target, mine);
		Reply moved = password(other, PASS, null);
		assertFailure(moved, 503, "TEMPORARILY_UNAVAILABLE");
		assertThat(output).contains("열쇠 1번으로 등록을 풀 수 없음");
		assertThat(count("select count(*) from private.auth_sessions where account_id=?", target)).isZero();
		// 설정에 없는 열쇠면 닫히고 통과시키지 않는다. 비교하지 못한 확인은 실패로 세지 않는다.
		Try open = start();
		run("update private.admin_otp set key_no=9 where account_id=?", mine);
		assertFailure(verify(open, phone.code(this.clock.base())), 503, "TEMPORARILY_UNAVAILABLE");
		assertFailure(password(this.login, PASS, null), 503, "TEMPORARILY_UNAVAILABLE");
		assertThat(count("select count(*) from private.password_failures where login_id=? and cleared_at is null", this.login)).isZero();
		assertThat(output).contains("열쇠 9번이 설정에 없음");
		run("update private.admin_otp set key_no=1 where account_id=?", mine);
		ok(verify(open, phone.code(this.clock.base())));

		String logs = output.getAll() + GymPostgresContainer.INSTANCE.getLogs();
		String rows = value("select string_agg(to_jsonb(e)::text,'|') from private.admin_security_events e where account_id=?", mine);
		for (String secret : List.of(Totp.base32(phone.secret()), Totp.base32(fresh.secret()), "otpauth:", enrollment.substring(60, 160),
				PASS, t.cookie().split("=")[1], s1.cookie().split("=")[1], s1.token(), t.id())) {
			assertThat(logs.contains(secret)).isFalse();
			assertThat(rows.contains(secret)).isFalse();
		}
		// 6자리는 다른 숫자의 일부일 수 있어 따옴표나 이름과 함께 나온 경우만 본다.
		for (String number : List.of(code, wrong)) {
			assertThat(logs).doesNotContain("\"" + number + "\"", "code=" + number, "'" + number + "'", "[" + number + "]");
		}
		assertThat(value("select string_agg(column_name,',' order by ordinal_position) from information_schema.columns "
				+ "where table_schema='private' and table_name='admin_security_events'"))
			.isEqualTo("id,occurred_at,account_id,qualification_id,operation,outcome");
	}

	@Test
	void newFunctionsAreClosedToEveryoneButTheirCaller() throws Exception {
		String mine = "p.pronamespace='private'::regnamespace and (p.proname like 'app\\_otp\\_%' or p.proname like 'app\\_replace\\_%' "
				+ "or p.proname in ('app_security_event','app_login_locked','app_qualification','close_otp_replacement'))";
		assertThat(value("select string_agg(p.proname,',' order by p.proname) from pg_proc p where " + mine
				+ " and has_function_privilege('gym_app',p.oid,'EXECUTE')"))
			.isEqualTo("app_otp_begin,app_otp_candidate,app_otp_fail,app_otp_finish,app_otp_status,app_replace_begin,"
					+ "app_replace_cancel,app_replace_confirm,app_replace_fail,app_replace_start");
		assertThat(value("select bool_and(pg_get_userbyid(p.proowner)='gym_auth' and p.proconfig @> array['search_path=\"\"'] "
				+ "and p.prosecdef=(p.proname='close_otp_replacement' or has_function_privilege('gym_app',p.oid,'EXECUTE'))) "
				+ "from pg_proc p where " + mine)).isEqualTo("t");
		// 다른 역할은 새 표를 읽지 못한다. gym_platform_read는 V36 로그인 이력에서 보안 기록만 읽는다.
		assertThat(value("select string_agg(distinct r.rolname,',' order by r.rolname) from pg_roles r, pg_class c "
				+ "where c.relnamespace='private'::regnamespace and c.relname in ('admin_otp','admin_otp_challenges',"
				+ "'admin_otp_replacements','admin_security_events') and r.rolname like 'gym\\_%' "
				+ "and has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE')"))
			.isEqualTo("gym_auth,gym_auth_prune,gym_deploy,gym_platform_read");
	}

}
