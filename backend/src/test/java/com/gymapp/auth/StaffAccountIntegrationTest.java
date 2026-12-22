package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** V19. 일회용 PostgreSQL 17에 O2와 가상 앱 관리자만 준비하고 발급부터 HTTP로 확인한다. */
class StaffAccountIntegrationTest extends CenterIntegrationTestSupport {

	private static final String ROOT = "/api/v1/admin/";
	private static final String PLATFORM = ROOT + "platform/";
	private static final String ACCOUNTS = PLATFORM + "accounts";
	private static final String ME = ROOT + "me/centers";
	private static final List<String> INITIAL = List.of("schedule_read","roster_read","attendance_write","notice_read");
	private static final List<String> HISTORY = List.of("member_read","pass_read","history_read");
	private final UUID operator = UUID.randomUUID();
	private UUID center;
	private String app;
	private String heads;
	private String coaches;
	private String history;

	@BeforeEach
	void setup() throws Exception {
		center = provisionCenter("계정 시험");
		heads = PLATFORM + "centers/" + center + "/head";
		coaches = ROOT + "centers/" + center + "/coaches";
		history = ROOT + "centers/" + center + "/staff-history";
		try (Connection db = deployConnection()) {
			exec(db,"insert into private.accounts(id,kind,login_id) values (?,'admin',?)",operator,id());
			exec(db,"insert into private.app_admins(account_id,granted_at) values (?,?)",operator,
				odt(clock.base().minusSeconds(1)));
		}
		app = adminSession(operator,null).token();
	}

	@AfterEach
	void removeTestQualification() throws Exception {
		try (Connection db = deployConnection()) {
			exec(db,"delete from private.app_admins where account_id=?",operator);
		}
	}

	private static String id() {
		return "staff." + UUID.randomUUID().toString().substring(0,18);
	}

	private static JsonNode ok(Reply r) {
		assertThat(r.status()).as(r.errorCode()).isEqualTo(200);
		return r.data();
	}

	private Reply get(String url, String token) throws Exception {
		return call("GET",url,token,null);
	}

	private Reply auth(String endpoint, String token, Map<String,?> body) throws Exception {
		var builder = HttpRequest.newBuilder(URI.create("http://localhost:" + port + ROOT + "auth/" + endpoint))
			.header("Content-Type","application/json").header("Origin","http://localhost:5173")
			.header("X-Admin-Request","1");
		if (token != null) builder.header("Authorization","Bearer " + token);
		var response = http.send(builder.method(token == null ? "POST" : "PUT",
			HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body))).build(),
			HttpResponse.BodyHandlers.ofString());
		return new Reply(response.statusCode(),objectMapper.readTree(response.body()),response);
	}

	private Reply signIn(String login, String password) throws Exception {
		return auth("login",null,Map.of("loginId",login,"password",password));
	}

	private String activate(String login, JsonNode receipt) throws Exception {
		String first = ok(signIn(login,receipt.path("temporaryPassword").asString())).path("accessToken").asString();
		assertFailure(get(ME,first),403,"ACCESS_DENIED");
		ok(auth("initial-password",first,Map.of("password",PASSWORD)));
		return ok(signIn(login,PASSWORD)).path("accessToken").asString();
	}

	private String head() throws Exception {
		String login = id();
		return activate(login,ok(post(heads,app,Map.of("loginId",login,"requestId",UUID.randomUUID()))));
	}

	private static Map<String,Object> version(int n) {
		return Map.of("expectedVersion",n,"requestId",UUID.randomUUID());
	}

	/** AM11-head는 V23부터 사유가 필수다. */
	private static Map<String,Object> headReset(int n) {
		return Map.of("expectedVersion",n,"reason","본인 요청","requestId",UUID.randomUUID());
	}

	private static Map<String,Object> permissions(int n,List<String> values) {
		return Map.of("expectedVersion",n,"permissions",values,"requestId",UUID.randomUUID());
	}

	private Reply query(String token,String op,UUID r,UUID c,Map<String,?> input) throws Exception {
		Map<String,Object> args = new HashMap<>(Map.of("operation",op,"requestId",r,"input",input));
		if (c != null) args.put("centerId",c);
		return post("/api/v1/command-results/query",token,args);
	}

	@Test
	void headDeliveryOnceAndRecoveryAreBoundToQualification() throws Exception {
		String name = id();
		UUID r = UUID.randomUUID();
		var input = Map.of("loginId",name);
		var body = Map.of("loginId"," " + name.toUpperCase(java.util.Locale.ROOT) + " ","requestId",r);
		assertThat(ok(get(PLATFORM+"centers",app)).toString()).contains(center.toString());
		assertThat(ok(query(app,"issue_head",UUID.randomUUID(),center,input)).path("state").asString()).isEqualTo("UNKNOWN");
		Reply created = post(heads,app,body);
		var receipt = ok(created);
		String u = receipt.path("accountId").asString();
		assertThat(Instant.parse(receipt.path("temporaryUntil").asString()))
			.isEqualTo(clock.base().truncatedTo(ChronoUnit.MICROS).plus(24,ChronoUnit.HOURS));
		assertThat(created.raw().headers().firstValue("Cache-Control").orElse("")).contains("no-store");
		assertThat(ok(post(heads,app,body)).propertyNames()).containsExactly("accountId");
		var result = ok(query(app,"issue_head",r,center,input));
		assertThat(result.path("state").asString()).isEqualTo("DONE");
		assertThat(result.path("result").propertyNames()).containsExactly("accountId");
		assertThat(result.path("result").path("accountId").asString()).isEqualTo(u);
		assertFailure(query(app,"issue_head",r,center,Map.of("loginId",id())),409,"REQUEST_CONFLICT");
		assertFailure(query(app,"issue_head",r,center,Map.of("loginId",name,"password","ignored")),400,"INVALID_INPUT");
		assertFailure(query(app,"issue_head",r,null,input),400,"INVALID_INPUT");
		assertFailure(post(heads,app,Map.of("loginId",id(),"requestId",r)),409,"REQUEST_CONFLICT");
		assertFailure(post(heads,app,Map.of("loginId",id(),"requestId",UUID.randomUUID())),409,"STATE_CHANGED");
		assertThat(ok(get(ACCOUNTS+"/"+u,app)).path("loginId").asString()).isEqualTo(name);
		String token = activate(name,receipt);
		assertThat(ok(get(ME,token)).get(0).path("permissions").size()).isEqualTo(12);
		assertFailure(get(ACCOUNTS,token),403,"ACCESS_DENIED");
		assertFailure(get(PLATFORM+"centers",newMemberToken()),403,"ACCESS_DENIED");
		assertFailure(post(ACCOUNTS+"/"+operator+"/reset",app,headReset(1)),400,"INVALID_INPUT");
		var reset = headReset(1);
		String path = ACCOUNTS+"/"+u+"/reset";
		var renewed = ok(post(path,app,reset));
		assertFailure(get(ME,token),401,"SESSION_INVALID");
		assertFailure(signIn(name,PASSWORD),400,"INVALID_INPUT");
		assertThat(ok(post(path,app,reset)).size()).isOne();
		assertFailure(post(path,app,version(1)),400,"INVALID_INPUT");
		assertFailure(post(path,app,headReset(1)),409,"STATE_CHANGED");
		var args = Map.of("accountId",u,"expectedVersion",1,"reason","본인 요청");
		assertThat(ok(query(app,"reset_head",(UUID)reset.get("requestId"),null,args)).path("result").size()).isOne();
		assertFailure(query(app,"reset_head",(UUID)reset.get("requestId"),center,args),400,"INVALID_INPUT");
		ok(post(path,app,headReset(2)));
		assertFailure(signIn(name,renewed.path("temporaryPassword").asString()),400,"INVALID_INPUT");
		assertThat(count("select count(*) from private.staff_events where center_id=?",center)).isEqualTo(3);
		try (Connection db = deployConnection()) {
			exec(db,"update private.app_admins set revoked_at=? where account_id=?",odt(clock.base()),operator);
			exec(db,"update private.app_admins set revoked_at=null where account_id=?",operator);
		}
		assertFailure(get(ACCOUNTS,app),401,"SESSION_INVALID");
		String next = adminSession(operator,null).token();
		assertThat(ok(query(next,"issue_head",r,center,input)).path("state").asString()).isEqualTo("UNKNOWN");
	}

	@Test
	void permissionsApplyNextRequestAndDeactivationKeepsHistory() throws Exception {
		String head = head();
		String name = id();
		var initial = Map.of("loginId",name,"permissions",INITIAL,"requestId",UUID.randomUUID());
		JsonNode created = ok(post(coaches,head,initial));
		String u = created.path("accountId").asString();
		String path = coaches+"/"+u;
		String coach = activate(name,created);
		assertThat(ok(get(ME,coach)).get(0).path("permissions").size()).isEqualTo(4);
		assertThat(ok(get(coaches,head)).size()).isOne();
		for (var row : ok(get(ACCOUNTS,app))) {
			assertThat(row.propertyNames()).containsExactlyInAnyOrder("accountId","loginId","role","centerId","version");
			assertThat(row.path("accountId").asString()).isNotEqualTo(u);
			assertThat(row.path("loginId").asString()).isNotEqualTo(name);
			assertThat(row.path("role").asString()).isIn("app_admin","head");
		}
		assertFailure(get(ACCOUNTS+"/"+u,app),400,"INVALID_INPUT");
		assertFailure(post(ACCOUNTS+"/"+u+"/reset",app,headReset(1)),400,"INVALID_INPUT");
		for (String other : List.of(coach,newAdmin(provisionCenter("다른 지점")).token())) {
			assertFailure(get(coaches,other),403,"ACCESS_DENIED");
			assertFailure(get(path,other),403,"ACCESS_DENIED");
			assertFailure(get(history,other),403,"ACCESS_DENIED");
			assertFailure(post(path+"/reset",other,version(1)),403,"ACCESS_DENIED");
			assertFailure(query(other,"issue_coach",(UUID)initial.get("requestId"),center,
				Map.of("loginId",name,"permissions",INITIAL)),403,"ACCESS_DENIED");
		}
		// V23부터 앱 관리자는 같은 코치와 이력을 읽는다. 사유 없는 초기화와 최고 관리자의 결과는 열리지 않는다.
		assertThat(ok(get(coaches,app))).isEqualTo(ok(get(coaches,head)));
		assertThat(ok(get(path,app))).isEqualTo(ok(get(path,head)));
		assertThat(ok(get(history,app))).isEqualTo(ok(get(history,head)));
		assertFailure(post(path+"/reset",app,version(1)),400,"INVALID_INPUT");
		assertThat(ok(query(app,"issue_coach",(UUID)initial.get("requestId"),center,
			Map.of("loginId",name,"permissions",INITIAL))).path("state").asString()).isEqualTo("UNKNOWN");
		assertFailure(get(coaches+"/"+operator,head),403,"ACCESS_DENIED");
		assertThat(ok(call("PUT",path+"/permissions",head,permissions(1,HISTORY))).size()).isOne();
		var mine = ok(get(ME,coach)).get(0);
		assertThat(mine.path("version").asInt()).isEqualTo(2);
		assertThat(mine.path("permissions").size()).isEqualTo(3);
		assertFailure(get(ROOT+"centers/"+center+"/join-requests",coach),403,"ACCESS_DENIED");
		var log = ok(get(history,coach));
		assertThat(log.size()).isEqualTo(3);
		for (var event : log) assertThat(event.propertyNames()).containsExactlyInAnyOrderElementsOf(
			event.path("operation").asString().equals("issue_head") ? List.of("occurredAt","operation","actorRole")
				: List.of("occurredAt","operation","actorRole","actorLoginId"));
		var events = ok(get(history,head));
		assertThat(events.get(0).path("accountId").asString()).isEqualTo(u);
		for (var event : events) assertThat(event.propertyNames()).containsExactlyInAnyOrderElementsOf(
			event.path("operation").asString().equals("issue_head") ? List.of("occurredAt","operation","actorRole","accountId")
				: List.of("occurredAt","operation","actorRole","actorLoginId","accountId"));
		ok(call("PUT",path+"/permissions",head,permissions(2,List.of())));
		assertFailure(get(history,coach),403,"ACCESS_DENIED");
		assertThat(ok(get(ME,coach)).get(0).path("permissions").size()).isZero();
		var temp = ok(post(path+"/reset",head,version(3)));
		assertFailure(get(ME,coach),401,"SESSION_INVALID");
		var session = ok(signIn(name,temp.path("temporaryPassword").asString())).path("accessToken").asString();
		ok(post(path+"/deactivate",head,version(4)));
		assertFailure(auth("initial-password",session,Map.of("password","Changed!12")),401,"SESSION_INVALID");
		assertFailure(signIn(name,PASSWORD),400,"INVALID_INPUT");
		assertThat(ok(get(path,head)).path("active").asBoolean()).isFalse();
		assertFailure(post(path+"/reset",head,version(5)),409,"STATE_CHANGED");
		assertFailure(call("PUT",path+"/permissions",head,permissions(5,INITIAL)),409,"STATE_CHANGED");
		assertFailure(post(path+"/reactivate",head,version(5)),400,"INVALID_INPUT");
		var again = ok(post(path+"/reactivate",head,permissions(5,INITIAL)));
		assertThat(ok(get(path,head)).path("version").asInt()).isEqualTo(6);
		assertFailure(signIn(name,PASSWORD),400,"INVALID_INPUT");
		ok(signIn(name,again.path("temporaryPassword").asString()));
		assertThat(ok(get(history,head)).size()).isEqualTo(7);
		assertThat(count("select count(*) from app.center_admins where center_id=? and revoked_at is null",center))
			.isEqualTo(2);
	}

	@Test
	void allDependenciesAndStrictInputsAreCheckedOnServer() throws Exception {
		String head = head();
		String login = id();
		String account = ok(post(coaches,head,Map.of("loginId",login,"permissions",List.of(),"requestId",UUID.randomUUID())))
			.path("accountId").asString();
		String url = coaches+"/"+account+"/permissions";
		for (var bad : List.of(List.of("pass_read"),List.of("pass_manage","member_read"),List.of("roster_read"),
				List.of("attendance_write","schedule_read"),List.of("class_manage"),List.of("notice_manage"),
				List.of("booking_manage"),List.of("application_manage"),List.of("history_read","member_read"),
				List.of("member_read","member_read"),List.of("center_settings"),List.of("coach_manage"),List.of("dashboard"))) {
			assertFailure(call("PUT",url,head,permissions(1,bad)),400,"INVALID_INPUT");
		}
		for (Object bad : List.of(0,-1,1.5,"1",true,2147483648L)) {
			assertFailure(call("PUT",url,head,Map.of("expectedVersion",bad,"permissions",INITIAL,"requestId",UUID.randomUUID())),
				400,"INVALID_INPUT");
		}
		for (Object bad : List.of(12345,"ab","한글test","bad id","A".repeat(31))) {
			assertFailure(post(coaches,head,Map.of("loginId",bad,"permissions",INITIAL,"requestId",UUID.randomUUID())),
				400,"INVALID_INPUT");
		}
		assertFailure(post(coaches,head,Map.of("loginId",id(),"requestId",UUID.randomUUID())),400,"INVALID_INPUT");
		assertFailure(post(coaches,head,Map.of("loginId",id(),"permissions",List.of("booking_manage"),
			"requestId",UUID.randomUUID())),400,"INVALID_INPUT");
		assertFailure(post(coaches,head,Map.of("loginId",login,"permissions",List.of(),"requestId",UUID.randomUUID())),
			409,"STATE_CHANGED");
		assertFailure(post(coaches,head,Map.of("loginId",id(),"permissions",List.of(),"password","ignored",
			"requestId",UUID.randomUUID())),400,"INVALID_INPUT");
		assertThat(ok(get(coaches+"/"+account,head)).path("version").asInt()).isOne();
		assertThat(ok(get(history,head)).size()).isEqualTo(2);
		int v = 1;
		for (var selection : List.of(INITIAL,HISTORY,List.of("member_read","booking_manage","application_manage"),
				List.of("pass_manage","pass_read","member_read"),List.of("schedule_read","class_manage"),
				List.of("notice_manage","notice_read"))) {
			ok(call("PUT",url,head,permissions(v++,selection)));
			assertThat(ok(get(coaches+"/"+account,head)).path("permissions").size()).isEqualTo(selection.size());
		}
	}

	@Test
	void concurrentRequestsHaveOneDeliveryOneEffectAndOneVersionWinner() throws Exception {
		String name = id();
		var duplicate = Map.of("loginId",name,"requestId",UUID.randomUUID());
		var replies = concurrently(4,i -> () -> post(heads,app,duplicate));
		assertThat(countStatus(replies,200)).isEqualTo(4);
		assertThat(replies.stream().filter(r -> r.data().has("temporaryPassword")).count()).isOne();
		assertThat(replies.stream().map(r -> r.data().path("accountId").asString()).distinct().count()).isOne();
		var first = replies.stream().filter(r -> r.data().has("temporaryPassword")).findFirst().orElseThrow();
		String head = activate(name,first.data());
		UUID key = UUID.randomUUID();
		String coachName = id();
		var pair = concurrently(2,i -> () -> post(coaches,head,Map.of("loginId",coachName,"requestId",key,
			"permissions",i==0 ? INITIAL : INITIAL.reversed())));
		assertThat(countStatus(pair,200)).isEqualTo(2);
		assertThat(pair.stream().filter(r -> r.data().has("temporaryPassword")).count()).isOne();
		String path = coaches+"/"+pair.getFirst().data().path("accountId").asString();
		var x8 = query(head,"issue_coach",key,center,Map.of("loginId",coachName,"permissions",INITIAL));
		assertThat(ok(x8).path("state").asString()).isEqualTo("DONE");
		assertFailure(query(head,"issue_coach",key,center,Map.of("loginId",coachName,"permissions",List.of())),
			409,"REQUEST_CONFLICT");
		var race = concurrently(2,i -> () -> i==0 ? call("PUT",path+"/permissions",head,permissions(1,HISTORY))
			: post(path+"/reset",head,version(1)));
		assertThat(race).extracting(Reply::status).containsExactlyInAnyOrder(200,409);
		assertThat(ok(get(path,head)).path("version").asInt()).isEqualTo(2);
		assertThat(count("select count(*) from private.staff_events where center_id=?",center)).isEqualTo(3);
		assertThat(count("select count(*) from app.command_results where request_id=?",key)).isOne();
	}

	@Test
	void independentIssuersCannotCreateTwoHeadsOrSeeEachOthersResults() throws Exception {
		UUID second = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			exec(db,"insert into private.accounts(id,kind,login_id) values (?,'admin',?)",second,id());
			exec(db,"insert into private.app_admins(account_id,granted_at) values (?,now())",second);
			try {
				String other = adminSession(second,null).token();
				UUID r = UUID.randomUUID();
				var names = List.of(id(),id());
				var pair = concurrently(2,i -> () -> post(heads,i==0 ? app : other,
					Map.of("loginId",names.get(i),"requestId",r)));
				assertThat(pair).extracting(Reply::status).containsExactlyInAnyOrder(200,409);
				int winner = pair.getFirst().status()==200 ? 0 : 1;
				String loser = winner==0 ? other : app;
				var q = query(loser,"issue_head",r,center,Map.of("loginId",names.get(winner)));
				assertThat(ok(q).path("state").asString()).isEqualTo("UNKNOWN");
				assertThat(count("select count(*) from private.accounts where login_id in (?,?)",names.get(0),names.get(1))).isOne();
				assertThat(count("select count(*) from app.center_admins where center_id=?",center)).isOne();
				assertThat(count("select count(*) from private.staff_events where center_id=?",center)).isOne();
			}
			finally {
				exec(db,"delete from private.app_admins where account_id=?",second);
			}
		}
	}

	@Test
	void revokedIssuerAndTargetGrantsBlockChangesAndRecovery() throws Exception {
		String head = head();
		var current = ok(get(ME,head)).get(0);
		UUID actor = UUID.fromString(current.path("adminId").asString());
		UUID headAccount = UUID.fromString(ok(get(ROOT+"auth/me",head)).path("accountId").asString());
		String name = id();
		UUID r = UUID.randomUUID();
		var args = Map.of("loginId",name,"permissions",INITIAL);
		var command = new HashMap<String,Object>(args);
		command.put("requestId",r);
		UUID coach = UUID.fromString(ok(post(coaches,head,command)).path("accountId").asString());
		UUID grant = UUID.fromString(text("select id from app.center_admins where auth_user_id=?",coach));
		revokeAdmin(center,grant);
		assertFailure(post(coaches+"/"+coach+"/reset",head,version(1)),403,"ACCESS_DENIED");
		assertFailure(query(head,"issue_coach",r,center,args),403,"ACCESS_DENIED");
		assertFailure(post(coaches,head,command),403,"ACCESS_DENIED");
		grantAdmin(center,coach,UUID.randomUUID());
		assertThat(ok(query(head,"issue_coach",r,center,args)).path("state").asString()).isEqualTo("DONE");
		revokeAdmin(center,actor);
		assertFailure(get(coaches,head),403,"ACCESS_DENIED");
		assertFailure(post(ACCOUNTS+"/"+headAccount+"/reset",app,headReset(1)),403,"ACCESS_DENIED");
		assertFailure(query(head,"issue_coach",r,center,args),403,"ACCESS_DENIED");
		grantAdmin(center,headAccount,UUID.randomUUID());
		assertThat(ok(query(head,"issue_coach",r,center,args)).path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(ok(get(history,head)).size()).isEqualTo(2);
	}

	@Test
	void inFlightIssueIsUnknownAndRollbackLeavesNoAccountResultOrEvent() throws Exception {
		Admin issuer = adminSession(operator,null);
		UUID request = UUID.randomUUID();
		String login = id();
		var input = Map.of("loginId",login);
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db,"set local role gym_app");
			exec(db,"select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)",
				operator.toString(),issuer.sessionId().toString());
			exec(db,"select * from private.staff_command(?,'issue_head',?,?,?::jsonb,?)",odt(clock.base()),center,request,
				objectMapper.writeValueAsString(input),new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(4)
					.encode(TemporaryPassword.generate()));
			var lookup = ok(query(app,"issue_head",request,center,input));
			assertThat(lookup.path("state").asString()).isEqualTo("UNKNOWN");
			db.rollback();
		}
		assertThat(count("select count(*) from private.accounts where login_id=?",login)).isZero();
		assertThat(count("select count(*) from private.admin_memberships where center_id=?",center)).isZero();
		assertThat(count("select count(*) from app.center_admins where center_id=?",center)).isZero();
		assertThat(count("select count(*) from app.command_results where request_id=?",request)).isZero();
		assertThat(count("select count(*) from private.staff_events where center_id=?",center)).isZero();
	}

	@Test
	void staffAccessIsRestrictedToThreeEntryPoints() throws Exception {
		assertThat(text("""
			select string_agg(proname,',' order by proname) from pg_proc where pronamespace='private'::regnamespace
			  and (proname like 'staff_%' or proname in ('rotate_app_qualification','valid_staff_permissions'))
			  and has_function_privilege('gym_app',oid,'execute')""")).isEqualTo("staff_command,staff_read,staff_result");
		assertThat(count("""
			select count(*) from pg_proc where pronamespace='private'::regnamespace
			  and proname in ('staff_command','staff_result','staff_read') and prosecdef
			  and pg_get_userbyid(proowner)='gym_auth' and proconfig @> array['search_path=""']
			  and not has_function_privilege('public',oid,'execute')""")).isEqualTo(3);
		assertThat(count("""
			select count(*) from information_schema.column_privileges where table_schema='private'
			  and table_name='staff_events' and (grantee='gym_app'
			  or grantee='gym_auth' and privilege_type not in ('SELECT','INSERT'))""")).isZero();
		assertThat(count("""
			select count(*) from information_schema.columns where table_schema='private' and table_name='staff_events'
			  and column_name not in ('id','occurred_at','center_id','actor_account_id','actor_id','actor_kind',
			    'staff_id','operation','target_id','version','reason','before_value','after_value','event_id')
			""")).isZero();
	}
}
