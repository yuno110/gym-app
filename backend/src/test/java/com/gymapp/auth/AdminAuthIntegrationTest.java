package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestPropertySource(properties = "gym.auth.password.lockout.ip-window-max=20")
class AdminAuthIntegrationTest extends CenterIntegrationTestSupport {

	private static final String BASE = "/api/v1/admin/auth/";
	private static final String CENTERS = "/api/v1/admin/me/centers";
	private static final String ORIGIN = "http://localhost:5173";
	private static final String APP = "gym.operator";
	private static final String PASS = "Test!12345";
	private static final String NEXT = "Other!12345";
	@Autowired PasswordEncoder encoder;
	UUID app;
	private OtpApp phone;

	record Staff(UUID account, String login, String temporary) {}

	@BeforeAll
	void bootstrap() throws Exception {
		try (Connection db = deployConnection()) {
			app = AdminBootstrap.execute(db, " Gym.Operator ", PASS, false);
		}
	}

	/**
	 * 이 클래스의 시계는 다른 시험보다 며칠 앞설 수 있다. 같은 IP 의 앞선 발송 기록이 남으면 A1 이 판정 시각을 최대 5분 끌어올려
	 * 뒤 시험의 재요청 간격(429)에 걸리므로 지운다.
	 */
	@AfterAll
	static void removeFutureOtp() throws Exception {
		try (Connection db = deployConnection(); var s = db.createStatement()) {
			int removed = s.executeUpdate("delete from private.otp_challenges where sent_at > now() + interval '1 day'");
			assertThat(removed).isPositive();
		}
	}

	@BeforeEach
	void cleanWindow() {
		this.clock.advance(Duration.ofDays(2));
	}

	private Reply browser(String method, String path, String bearer, Object body, String cookie,
			String origin, boolean header) throws Exception {
		var b = HttpRequest.newBuilder(URI.create("http://localhost:" + this.port + path));
		if (origin != null) b.header("Origin", origin);
		if (header) b.header("X-Admin-Request", "1");
		if (cookie != null) b.header("Cookie", cookie);
		if (bearer != null) b.header("Authorization", "Bearer " + bearer);
		b.header("Content-Type", "application/json");
		b.method(method, body == null ? HttpRequest.BodyPublishers.noBody() :
				HttpRequest.BodyPublishers.ofString(this.objectMapper.writeValueAsString(body)));
		var response = this.http.send(b.build(), HttpResponse.BodyHandlers.ofString());
		return new Reply(response.statusCode(), this.objectMapper.readTree(response.body()), response);
	}

	/** 앱 관리자는 V35부터 비밀번호 뒤에 인증 앱 번호까지 확인한다. 같은 시각의 여러 로그인을 위해 쓴 번호 기록만 되돌린다. */
	private Reply signIn(String id, String pass) throws Exception {
		Reply first = browser("POST", BASE + "login", null, Map.of("loginId", id, "password", pass), null, ORIGIN, true);
		if (first.status() != 200 || !first.data().has("step")) return first;
		String challenge = first.data().path("challengeId").asString();
		String otpCookie = first.raw().headers().allValues("Set-Cookie").get(1).split(";")[0];
		if (first.data().path("step").asString().equals("enroll")) {
			this.phone = OtpApp.scan(browser("POST", BASE + "otp/enrollment", null, Map.of("challengeId", challenge),
					otpCookie, ORIGIN, true).data().path("qrPng").asString());
		}
		try (Connection db = deployConnection()) {
			exec(db, "update private.admin_otp set last_step=0 where secret is not null");
		}
		return browser("POST", BASE + "otp/verify", null,
				Map.of("challengeId", challenge, "code", this.phone.code(this.clock.base())), otpCookie, ORIGIN, true);
	}

	private static String cookie(Reply r) {
		return r.raw().headers().firstValue("Set-Cookie").orElseThrow().split(";")[0];
	}

	private String access(Reply r) {
		assertThat(r.status()).as(r.errorCode()).isEqualTo(200);
		assertThat(r.data().has("refreshToken")).isFalse();
		return r.data().path("accessToken").asString();
	}

	private UUID sid(Reply r) {
		return UUID.fromString(r.data().path("sessionId").asString());
	}

	private Reply rotate(String value) throws Exception {
		return browser("POST", BASE + "refresh", null, null, value, ORIGIN, true);
	}

	private Reply change(String bearer, String action, String value) throws Exception {
		return browser(action.endsWith("password") ? "PUT" : "POST", BASE + action, bearer,
				value == null ? null : Map.of("password", value), null, ORIGIN, true);
	}

	private Reply me(String bearer) throws Exception {
		return call("GET", BASE + "me", bearer, null);
	}

	private Reply centers(String bearer) throws Exception {
		return call("GET", CENTERS, bearer, null);
	}

	private void issuer(Connection db, UUID u, UUID session) throws SQLException {
		db.setAutoCommit(false);
		exec(db, "set local role gym_auth");
		exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)",
				u.toString(), session.toString());
	}

	private Staff issue(Reply actor, UUID c, String role, String login) throws Exception {
		String temp = TemporaryPassword.generate();
		try (Connection db = deployConnection()) {
			issuer(db, UUID.fromString(actor.data().path("accountId").asString()), sid(actor));
			try (var ps = db.prepareStatement("select private.issue_center_admin(?,?,?,?,?)")) {
				ps.setObject(1,c);
				ps.setString(2,login);
				ps.setString(3,role);
				ps.setString(4,this.encoder.encode(temp));
				ps.setObject(5,odt(this.clock.base()));
				try (var rs = ps.executeQuery()) {
					rs.next();
					UUID id = rs.getObject(1,UUID.class);
					db.commit();
					return new Staff(id,login,temp);
				}
			}
		}
	}

	private String reset(Reply actor, UUID center, Staff target, String action) throws Exception {
		String value = action.equals("deactivate") ? null : TemporaryPassword.generate();
		try (Connection db = deployConnection()) {
			issuer(db, UUID.fromString(actor.data().path("accountId").asString()), sid(actor));
			exec(db, "select private.reset_center_admin(?,?,?,?,?)",center,target.account(),action,
					value == null ? null : this.encoder.encode(value),odt(this.clock.base()));
			db.commit();
		}
		return value;
	}

	private Reply activate(Staff user) throws Exception {
		Reply initial = signIn(user.login(),user.temporary());
		assertThat(change(access(initial),"initial-password",PASS).status()).isEqualTo(200);
		return signIn(user.login(),PASS);
	}

	@Test
	void bootstrapRecoveryNormalizationAndIsolation() throws Exception {
		assertThat(AdminAuthService.normalize(" xxx ")).isNull();
		assertThat(AdminAuthService.normalize("  _Ab- ")).isEqualTo("_ab-");
		assertThat(AdminAuthService.normalize("a".repeat(30))).hasSize(30);
		assertThat(AdminAuthService.normalize("a".repeat(31))).isNull();
		assertThat(AdminAuthService.normalize("kKab")).isNull();
		Reply first = signIn(" GYM.operaTOR ",PASS);
		String token = access(first);
		assertThat(me(token).data().path("loginId").asString()).isEqualTo(APP);
		assertThat(me(token).data().path("isAppAdmin").asBoolean()).isTrue();
		assertThat(centers(token).data().size()).isZero();
		assertFailure(search(token,null),403,"ACCESS_DENIED");
		assertFailure(me(newMemberToken()),403,"ACCESS_DENIED");
		assertFailure(post("/api/v1/auth/refresh",null,Map.of("refreshToken",cookie(first).split("=")[1])),401,"SESSION_INVALID");
		try (Connection db = deployConnection()) {
			assertThatThrownBy(() -> AdminBootstrap.execute(db, "second", PASS, false)).isInstanceOf(RuntimeException.class);
			assertThatThrownBy(() -> AdminBootstrap.execute(db, "unknown", PASS, true)).isInstanceOf(RuntimeException.class);
			assertThat(AdminBootstrap.execute(db, APP, NEXT, true)).isEqualTo(app);
			assertFailure(me(token),401,"SESSION_INVALID");
			assertFailure(rotate(cookie(first)),401,"SESSION_INVALID");
			assertFailure(signIn(APP,PASS),400,"INVALID_INPUT");
			access(signIn(APP,NEXT));
			AdminBootstrap.execute(db, APP, PASS, true);
		}
	}

	@Test
	void appQualificationRevocationStopsLiveSessionAndRefresh() throws Exception {
		Reply login = signIn(APP, PASS);
		Reply other = signIn(APP, PASS);
		try (Connection db = deployConnection()) {
			exec(db, "update private.app_admins set revoked_at=now() where account_id=?", app);
			try {
				assertFailure(me(access(login)), 401, "SESSION_INVALID");
				assertFailure(rotate(cookie(other)), 401, "SESSION_INVALID");
				assertFailure(signIn(APP, PASS), 400, "INVALID_INPUT");
			}
			finally {
				exec(db, "update private.app_admins set revoked_at=null where account_id=?", app);
			}
		}
		assertFailure(me(access(login)), 401, "SESSION_INVALID");
	}

	@Test
	void browserPolicyRotationAndReuse() throws Exception {
		var body = Map.of("loginId", APP, "password", PASS);
		for (String invalid : List.of("null","http://localhost:51730","https://untrusted.invalid")) {
			assertFailure(browser("POST",BASE+"login",null,body,null,invalid,true),403,"ACCESS_DENIED");
		}
		assertFailure(browser("POST",BASE+"login",null,body,null,null,true),403,"ACCESS_DENIED");
		assertFailure(browser("POST",BASE+"login",null,body,null,ORIGIN,false),403,"ACCESS_DENIED");
		for (String path : List.of(BASE+"login", CENTERS, "/api/v1/command-results/query")) {
			var preflight = HttpRequest.newBuilder(URI.create("http://localhost:"+this.port+path))
				.header("Origin",ORIGIN).header("Access-Control-Request-Method",path.equals(CENTERS)?"GET":"POST")
				.header("Access-Control-Request-Headers","content-type,x-admin-request,authorization")
				.method("OPTIONS",HttpRequest.BodyPublishers.noBody()).build();
			var pre = this.http.send(preflight,HttpResponse.BodyHandlers.discarding());
			assertThat(pre.statusCode()).isEqualTo(200);
			assertThat(pre.headers().firstValue("Access-Control-Allow-Origin")).contains(ORIGIN);
			assertThat(pre.headers().firstValue("Access-Control-Allow-Credentials")).contains("true");
		}
		Reply login = signIn(APP,PASS);
		access(login);
		var foreign = otpLogin(newPhone(), OtpPurpose.SIGN_IN);
		String memberCookie = "__Secure-gym-admin=" + foreign.path("refreshToken").asString();
		assertFailure(rotate(memberCookie),401,"SESSION_INVALID");
		assertThat(post("/api/v1/auth/refresh",null,Map.of("refreshToken",
				foreign.path("refreshToken").asString())).status()).isEqualTo(200);
		assertThat(login.raw().headers().firstValue("Set-Cookie").orElseThrow())
			.contains("Secure","HttpOnly","SameSite=Strict","Path=/api/v1/admin/auth","Max-Age=2592000").doesNotContain("Domain");
		assertFailure(browser("POST",BASE+"refresh",null,Map.of("refreshToken",cookie(login)),null,ORIGIN,true),401,"SESSION_INVALID");
		assertFailure(browser("POST",BASE+"refresh",null,null,cookie(login),ORIGIN,false),403,"ACCESS_DENIED");
		assertFailure(browser("GET",BASE+"me",null,null,cookie(login),ORIGIN,false),401,"SESSION_INVALID");
		var next = rotate(cookie(login));
		assertThat(cookie(next)).isNotEqualTo(cookie(login));
		assertThat(sid(next)).isEqualTo(sid(login));
		assertFailure(rotate(cookie(login)),401,"SESSION_INVALID");
		assertFailure(me(access(next)),401,"SESSION_INVALID");
		assertFailure(rotate(cookie(next)),401,"SESSION_INVALID");
	}

	@Test
	void temporaryOnceRestrictedThenReloginAndReissue() throws Exception {
		var operator = signIn(APP,PASS);
		UUID c = provisionCenter("본점");
		Staff head = issue(operator,c,"head","head.once");
		var replies = concurrently(2, i -> () -> signIn(head.login(),head.temporary()));
		assertThat(replies).extracting(Reply::status).containsExactlyInAnyOrder(200,400);
		Reply restricted = replies.stream().filter(r -> r.status()==200).findFirst().orElseThrow();
		String token = access(restricted);
		assertThat(restricted.data().path("passwordChangeRequired").asBoolean()).isTrue();
		assertThat(cookie(restricted)).endsWith("=");
		assertThat(count("select count(*) from private.auth_refresh_tokens where session_id=?",sid(restricted))).isZero();
		assertFailure(me(token),403,"ACCESS_DENIED");
		assertFailure(centers(token),403,"ACCESS_DENIED");
		assertFailure(change(token,"password-check",head.temporary()),403,"ACCESS_DENIED");
		assertFailure(change(token,"password",PASS),403,"ACCESS_DENIED");
		assertFailure(call("GET","/api/v1/admin/centers/"+c+"/join-requests",token,null),403,"ACCESS_DENIED");
		assertFailure(post("/api/v1/command-results/query",token,Map.of()),403,"ACCESS_DENIED");
		assertFailure(change(token,"initial-password","short"),400,"INVALID_INPUT");
		assertFailure(change(token,"initial-password",head.temporary()),400,"PASSWORD_REUSED");
		assertThat(change(token,"initial-password",PASS).status()).isEqualTo(200);
		assertFailure(me(token),401,"SESSION_INVALID");
		var normal = signIn(head.login(),PASS);
		assertThat(centers(access(normal)).data().get(0).path("role").asString()).isEqualTo("head");
		String one = reset(operator,c,head,"reset");
		String two = reset(operator,c,head,"reset");
		assertFailure(signIn(head.login(),one),400,"INVALID_INPUT");
		assertFailure(signIn(head.login(),PASS),400,"INVALID_INPUT");
		assertFailure(rotate(cookie(normal)),401,"SESSION_INVALID");
		String current = access(signIn(head.login(),two));
		assertFailure(change(current,"initial-password",PASS),400,"PASSWORD_REUSED");
		assertThat(change(current,"logout",null).status()).isEqualTo(200);
		assertFailure(signIn(head.login(),two),400,"INVALID_INPUT");
	}

	@Test
	void temporaryAndRestrictedExactDeadlines() throws Exception {
		UUID c = provisionCenter("시간");
		Staff user = issue(signIn(APP,PASS),c,"head","head.time");
		this.clock.advance(Duration.ofHours(24));
		assertFailure(signIn(user.login(),user.temporary()),400,"INVALID_INPUT");
		String temp = reset(signIn(APP,PASS),c,user,"reset");
		this.clock.advance(Duration.ofHours(24).minusSeconds(1));
		String token = access(signIn(user.login(),temp));
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(change(token,"initial-password",PASS),401,"SESSION_INVALID");
		assertFailure(signIn(user.login(),temp),400,"INVALID_INPUT");
	}

	@Test
	void verifyThenChangeWithinWindowKeepsOnlyOneSession() throws Exception {
		var user = issue(signIn(APP,PASS),provisionCenter("비밀번호"),"head","head.password");
		Reply other = activate(user);
		String token = access(signIn(user.login(),PASS));
		assertFailure(change(token,"password",NEXT),403,"REAUTH_REQUIRED");
		for (int i=0; i<4; i++) assertFailure(change(access(other),"password-check","wrong"),400,"INVALID_INPUT");
		assertFailure(change(access(other),"password-check","wrong"),429,"LOGIN_LOCKED");
		assertFailure(change(access(other),"password-check",PASS),429,"LOGIN_LOCKED");
		assertThat(change(token,"password-check",PASS).status()).isEqualTo(200);
		this.clock.advance(Duration.ofMinutes(10));
		assertFailure(change(token,"password",NEXT),403,"REAUTH_REQUIRED");
		assertThat(change(token,"password-check",PASS).status()).isEqualTo(200);
		assertFailure(change(token,"password",PASS),400,"PASSWORD_REUSED");
		assertThat(change(token,"password",NEXT).status()).isEqualTo(200);
		assertFailure(change(token,"password",PASS),403,"REAUTH_REQUIRED");
		assertFailure(me(access(other)),401,"SESSION_INVALID");
		assertFailure(rotate(cookie(other)),401,"SESSION_INVALID");
		assertThat(me(token).status()).isEqualTo(200);
		assertFailure(signIn(user.login(),PASS),400,"INVALID_INPUT");
		access(signIn(user.login(),NEXT));
	}

	@Test
	void rotationDoesNotExtendIdleButActivityDoes() throws Exception {
		var actor = signIn(APP,PASS);
		var head = issue(actor,provisionCenter("세션"),"head","head.idle");
		var normal = activate(head);
		this.clock.advance(Duration.ofMinutes(15));
		assertFailure(me(access(actor)),401,"SESSION_INVALID");
		var rotated = rotate(cookie(actor));
		access(rotated);
		this.clock.advance(Duration.ofMinutes(44));
		var penultimate = rotate(cookie(rotated));
		var last = browser("POST",BASE+"refresh",access(penultimate),null,cookie(penultimate),ORIGIN,true);
		access(last);
		this.clock.advance(Duration.ofMinutes(1));
		assertFailure(me(access(last)),401,"SESSION_INVALID");
		assertThat(count("select count(*) from private.auth_sessions where id=?",sid(last))).isZero();
		var another = signIn(head.login(),PASS);
		this.clock.advance(Duration.ofHours(7));
		assertFailure(rotate(cookie(normal)),401,"SESSION_INVALID");
		var before = rotate(cookie(another));
		assertThat(centers(access(before)).status()).isEqualTo(200);
		this.clock.advance(Duration.ofHours(7));
		var fresh = rotate(cookie(before));
		access(fresh);
		this.clock.advance(Duration.ofHours(1));
		assertFailure(rotate(cookie(fresh)),401,"SESSION_INVALID");
	}

	@Test
	void headCoachScopeDeactivationAndCurrentGrant() throws Exception {
		var operator = signIn(APP,PASS);
		UUID c = provisionCenter("권한");
		UUID other = provisionCenter("다른 센터");
		var head = issue(operator,c,"head","head.boundary");
		var owner = activate(head);
		var coach = issue(owner,c,"coach","coach.boundary");
		var logged = activate(coach);
		String path = "/api/v1/admin/centers/"+c;
		assertThat(centers(access(logged)).data().get(0).path("role").asString()).isEqualTo("coach");
		assertThat(call("GET",path+"/join-requests",access(owner),null).status()).isEqualTo(200);
		var key = UUID.randomUUID();
		var input = Map.of("name","어깨");
		var command = Map.of("operation","create_class_type","requestId",key,"centerId",c,"input",input);
		var write = Map.of("name","어깨","requestId",key);
		assertThat(post(path+"/class-types",access(owner),write).status()).isEqualTo(200);
		assertFailure(call("GET",path+"/join-requests",access(logged),null),403,"ACCESS_DENIED");
		assertFailure(post(path+"/class-types",access(logged),write),403,"ACCESS_DENIED");
		assertFailure(post("/api/v1/command-results/query",access(logged),command),403,"ACCESS_DENIED");
		// V22부터 앱 관리자는 선택한 센터의 업무를 한다. 같은 R이라도 최고 관리자의 결과를 보거나 이어받지 않는다.
		assertThat(call("GET",path+"/join-requests",access(operator),null).status()).isEqualTo(200);
		assertThat(post("/api/v1/command-results/query",access(operator),command).data().path("state").asString())
			.isEqualTo("UNKNOWN");
		var own = post(path+"/class-types",access(operator),write);
		assertThat(own.status()).isEqualTo(200);
		var headResult = post("/api/v1/command-results/query",access(owner),command).data().path("result");
		assertThat(headResult.path("classTypeId").asString()).isNotEmpty()
			.isNotEqualTo(own.data().path("classTypeId").asString());
		// 조회 함수 소유자에게도 04의 역할 제한이 적용된다.
		try (Connection db = deployConnection()) {
			issuer(db, coach.account(), sid(logged));
			exec(db, "set local role gym_admin_read");
			try (var ps = db.prepareStatement("select center_id from app.center_admins")) {
				assertThat(ps.executeQuery().next()).isFalse();
			}
		}
		assertThatThrownBy(() -> issue(operator,c,"coach","invalid.coach")).isInstanceOf(SQLException.class);
		assertThatThrownBy(() -> issue(owner,other,"coach","outside")).isInstanceOf(SQLException.class);
		assertThatThrownBy(() -> issue(logged,c,"coach","peer")).isInstanceOf(SQLException.class);
		assertThatThrownBy(() -> issue(operator,other,"head",coach.login())).isInstanceOf(SQLException.class);
		assertThatThrownBy(() -> reset(operator,c,coach,"reset")).isInstanceOf(SQLException.class);
		assertThatThrownBy(() -> grantAdmin(other,head.account(),UUID.randomUUID())).isInstanceOf(SQLException.class);
		reset(owner,c,coach,"deactivate");
		assertFailure(me(access(logged)),401,"SESSION_INVALID");
		assertFailure(rotate(cookie(logged)),401,"SESSION_INVALID");
		assertFailure(signIn(coach.login(),PASS),400,"INVALID_INPUT");
		assertThatThrownBy(() -> reset(owner,c,coach,"reset")).isInstanceOf(SQLException.class);
		String temp = reset(owner,c,coach,"reactivate");
		assertFailure(signIn(coach.login(),PASS),400,"INVALID_INPUT");
		assertThat(change(access(signIn(coach.login(),temp)),"initial-password",NEXT).status()).isEqualTo(200);
		access(signIn(coach.login(),NEXT));
		UUID a = UUID.fromString(centers(access(owner)).data().get(0).path("adminId").asString());
		revokeAdmin(c,a);
		assertThat(centers(access(owner)).data().size()).isZero();
		assertFailure(post("/api/v1/command-results/query",access(owner),command),403,"ACCESS_DENIED");
		var next = UUID.randomUUID();
		grantAdmin(c,head.account(),next);
		assertThat(centers(access(owner)).data().get(0).path("adminId").asString()).isEqualTo(next.toString());
		assertThat(post("/api/v1/command-results/query",access(owner),command).data().path("state").asString()).isEqualTo("UNKNOWN");
	}

	@Test
	void accountAndIpWindowsAndConcurrentLock() throws Exception {
		var failed = concurrently(8, i -> () -> signIn(i%2==0 ? " MISSING " : "missing","wrong"));
		assertThat(failed).allSatisfy(r -> assertThat(r.status()).isIn(400,429));
		assertThat(count("select count(*) from private.password_failures where login_id='missing'")).isEqualTo(5);
		var blocked = signIn("missing","wrong");
		assertFailure(blocked,429,"LOGIN_LOCKED");
		assertThat(blocked.raw().headers().firstValue("Retry-After")).contains("900");
		this.clock.advance(Duration.ofMinutes(15));
		assertFailure(signIn("missing","wrong"),400,"INVALID_INPUT");
		for (int i=0; i<13; i++) assertFailure(signIn("missing."+i,"wrong"),400,"INVALID_INPUT");
		assertFailure(signIn("missing.14","wrong"),429,"LOGIN_LOCKED");
		assertFailure(signIn(APP,PASS),429,"LOGIN_LOCKED");
		assertFailure(post("/api/v1/auth/login",null,Map.of("phone",newPhone(),"password",PASS)),400,"INVALID_INPUT");
		this.clock.advance(Duration.ofHours(1));
		access(signIn(APP,PASS));
	}

	@Test
	void duplicateHeadIssuanceRollsBackAndPrivilegesRemainInternal() throws Exception {
		UUID c = provisionCenter("발급 경합");
		Reply actor = signIn(APP,PASS);
		var results = concurrently(2,i -> () -> {
			try {
				issue(actor,c,"head","race."+i);
				return new Reply(200,null,null);
			}
			catch (SQLException ex) {
				assertThat(ex.getSQLState()).isEqualTo("GA005");
				return new Reply(409,null,null);
			}
		});
		assertThat(results).extracting(Reply::status).containsExactlyInAnyOrder(200,409);
		assertThat(count("select count(*) from private.accounts where login_id like 'race.%'")).isOne();
		assertThat(count("select count(*) from app.center_admins where center_id=?",c)).isOne();
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace='private'::regnamespace
				 and p.proname in ('bootstrap_app_admin','new_admin_account','issue_center_admin','reset_center_admin',
				 'check_issuer','admin_actor','admin_live','admin_head','admin_enabled','admin_retry')
				 and has_function_privilege('gym_app',p.oid,'EXECUTE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace='private'::regnamespace
				 and has_function_privilege('gym_op_bootstrap',p.oid,'EXECUTE')""")).isOne();
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace='private'::regnamespace
				 and p.proname like 'admin_%' and p.prosecdef and pg_get_userbyid(p.proowner)='gym_auth'
				 and has_function_privilege('gym_app',p.oid,'EXECUTE')""")).isEqualTo(11);
	}
}
