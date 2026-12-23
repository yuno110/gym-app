package com.gymapp.seed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import com.gymapp.GymBackendApplication;
import com.gymapp.GymPostgresContainer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 로컬 시험 자료 도구. 일회용 PostgreSQL 17 안에 시험마다 빈 DB를 만들어 명령과 같은 코드를 실행한다. */
class LocalSeedTest {

	private final ObjectMapper json = new ObjectMapper();

	private final HttpClient http = HttpClient.newHttpClient();

	private String api;

	@Test
	void fillsAnEmptyDatabaseAndRunningAgainChangesNothing() throws Exception {
		String url = newDatabase("seed_empty");
		JdbcClient db = client(url);
		assertThat(LocalSeed.run(args(url))).contains("시험 자료를 넣었습니다", LocalSeed.PASSWORD, LocalSeed.APP_ADMIN);
		assertConsistent(db);

		try (ConfigurableApplicationContext server = server(url)) {
			this.api = "http://127.0.0.1:" + server.getEnvironment().getProperty("local.server.port") + "/api/v1";
			checkMembers();
			checkAdmins();
		}
		assertConsistent(db);

		String before = rows(db);
		assertThat(LocalSeed.run(args(url))).contains("이미 있어 그대로", "한강 필라테스: 앞으로 14일의 수업이 모두 있습니다",
				"남산 피트니스: 앞으로 14일의 수업이 모두 있습니다");
		assertThat(rows(db)).isEqualTo(before);

		// 수업이 없는 날만 다시 채운다.
		LocalDate day = LocalDate.now().plusDays(10);
		int removed = db.sql("delete from app.classes where (starts_at at time zone 'Asia/Seoul')::date = ?").param(day).update();
		assertThat(removed).isEqualTo(3);
		assertThat(LocalSeed.run(args(url))).contains("한강 필라테스: 수업이 없던 1일에", "남산 피트니스: 수업이 없던 1일에");
		assertThat(db.sql("select count(*) from app.classes where (starts_at at time zone 'Asia/Seoul')::date = ?")
			.param(day)
			.query(Integer.class)
			.single()).isEqualTo(3);

		// 사용자가 비밀번호를 바꿨으면 수업만 채우지 못하고 나머지는 그대로다.
		db.sql("update private.accounts set password_hash = 'x' where login_id = ?").param(LocalSeed.HEAD_B).update();
		before = rows(db);
		assertThat(LocalSeed.run(args(url))).contains("남산 피트니스: 수업을 더 채우지 못했습니다");
		assertThat(rows(db)).isEqualTo(before);
	}

	private void checkMembers() throws Exception {
		String both = memberLogin(LocalSeed.MEMBER_BOTH);
		List<String> centers = new ArrayList<>();
		call("GET", both, "/me/centers", null).findParents("centerId").forEach(c -> centers.add(c.path("centerId").asString()));
		assertThat(centers).containsExactlyInAnyOrder(LocalSeed.CENTER_A.toString(), LocalSeed.CENTER_B.toString());
		List<String> names = new ArrayList<>();
		for (String center : centers) {
			JsonNode passes = call("GET", both, "/centers/" + center + "/passes", null);
			assertThat(passes.toString()).contains("passId");
			names.add(passes.findValue("name").asString());
			assertThat(call("GET", both, "/centers/" + center + "/announcements", null).size()).isPositive();
			assertThat(call("GET", both, "/me/notifications?centerId=" + center, null).size()).isPositive();
			assertThat(call("GET", both, "/centers/" + center + "/my-bookings?fromDate=" + LocalDate.now().minusDays(7)
					+ "&untilDate=" + LocalDate.now().plusDays(14), null).toString()).contains("\"past\"", "\"upcoming\"");
		}
		assertThat(names).containsExactlyInAnyOrder("3개월 자유이용권", "그룹 트레이닝 10회권");

		// 빈자리가 있는 수업은 예약하고, 꽉 찬 수업은 대기한다.
		String pass = passOf(both, LocalSeed.CENTER_A);
		String open = lesson(both, LocalDate.now().plusDays(6), "아침 필라테스");
		assertThat(call("POST", both, "/bookings", body("classId", open, "passId", pass)).path("bookingId").asString()).isNotEmpty();
		String full = lesson(both, LocalDate.now().plusDays(3), "소수 정예 요가 (꽉 참)");
		assertThat(send("POST", both, "/bookings", body("classId", full, "passId", pass)).statusCode()).isEqualTo(409);
		assertThat(call("POST", both, "/waitlist", body("classId", full, "passId", pass)).path("bookingId").asString()).isNotEmpty();

		String one = memberLogin(LocalSeed.MEMBER_ONE);
		assertThat(call("GET", one, "/passes/" + passOf(one, LocalSeed.CENTER_A) + "/history", null).toString()).contains("debit");
		assertThat(call("GET", memberLogin(LocalSeed.MEMBER_PENDING), "/centers", null).toString()).contains("\"pending\"");
		assertThat(call("GET", memberLogin(LocalSeed.MEMBER_NONE), "/me/centers", null).toString()).doesNotContain("centerId");
	}

	private void checkAdmins() throws Exception {
		for (String[] admin : new String[][] { { LocalSeed.HEAD_A, LocalSeed.CENTER_A.toString(), "head" },
				{ LocalSeed.HEAD_B, LocalSeed.CENTER_B.toString(), "head" },
				{ LocalSeed.COACH, LocalSeed.CENTER_A.toString(), "coach" } }) {
			JsonNode mine = call("GET", adminLogin(admin[0]), "/admin/me/centers", null);
			assertThat(mine.toString()).contains(admin[1], "\"" + admin[2] + "\"");
		}
		String head = adminLogin(LocalSeed.HEAD_A);
		String center = "/admin/centers/" + LocalSeed.CENTER_A;
		assertThat(call("GET", head, center + "/join-requests/pending-count", null).toString()).contains("1");
		JsonNode request = call("GET", head, center + "/join-requests", null);
		String join = request.findValue("joinRequestId").asString();
		assertThat(call("GET", head, center + "/join-requests/" + join + "/link-candidates", null).path("mode").asString())
			.isEqualTo("new");
		JsonNode members = call("POST", head, center + "/members/query", Map.of());
		assertThat(members.toString()).contains("김하나", "이두리").doesNotContain("박새봄");
		JsonNode detail = call("GET", head, center + "/members/" + members.findValue("centerMemberId").asString(), null);
		assertThat(detail.toString()).contains("passId");
		JsonNode lessons = call("GET", head, center + "/classes?fromDate=" + LocalDate.now().minusDays(3) + "&untilDate="
				+ LocalDate.now().minusDays(2), null);
		assertThat(call("GET", head, center + "/classes/" + lessons.findValue("classId").asString() + "/roster", null).toString())
			.contains("\"present\"", "\"absent\"");
		assertThat(call("GET", head, center + "/dashboard/today", null).path("bookings").path("confirmed").asInt()).isOne();
		// 앱 관리자의 인증 앱은 첫 로그인 때 등록한다.
		assertThat(call("POST", null, "/admin/auth/login", login(LocalSeed.APP_ADMIN)).toString()).contains("\"enroll\"");
	}

	/** 사용자가 먼저 만든 자료는 덮어쓰거나 지우지 않는다. */
	@Test
	void keepsWhatTheUserAlreadyMade() throws Exception {
		String url = newDatabase("seed_existing");
		Flyway.configure()
			.dataSource(url, GymPostgresContainer.DEPLOY_USER, GymPostgresContainer.DEPLOY_PASSWORD)
			.schemas("flyway")
			.load()
			.migrate();
		JdbcClient db = client(url);
		UUID center = UUID.randomUUID();
		db.sql("""
				insert into app.terms(id,kind,version,document_url,effective_at,is_required)
				values (gen_random_uuid(),'service','mine','http://127.0.0.1/mine.html','2020-01-01 00:00+09',true)""").update();
		db.sql("select private.release_version('android',3,5,'https://example.invalid/mine')").query(String.class).single();
		db.sql("select private.bootstrap_app_admin('my.admin','hash',false,false)").query(UUID.class).single();
		db.sql("select private.provision_center(?,'내 센터','주소','전화','시간','소개',10080,60,120,60,5)")
			.param(center).query((rs, n) -> 1).list();
		db.sql("insert into private.accounts(kind,phone) values ('member','821000000001')").update();
		String mine = mine(db);

		assertThat(LocalSeed.run(args(url))).contains("시험 자료를 넣었습니다", "이미 있던 my.admin 계정");
		assertThat(mine(db)).isEqualTo(mine);
		assertThat(db.sql("select string_agg(kind||':'||version,',' order by kind) from app.terms").query(String.class).single())
			.isEqualTo("center_share:test-1,privacy:test-1,service:mine");
		assertThat(db.sql("select minimum_build||'/'||latest_build from api.app_versions where platform='ios'")
			.query(String.class).single()).isEqualTo("1/1");
		assertThat(db.sql("select count(*) from private.app_admins").query(Integer.class).single()).isOne();
		assertConsistent(db);
	}

	/** 도구가 쓰는 번호를 사용자가 이미 쓰면 섞지 않고 멈춘다. */
	@Test
	void stopsWhenItsPhoneNumberIsTaken() throws Exception {
		String url = newDatabase("seed_taken");
		Flyway.configure()
			.dataSource(url, GymPostgresContainer.DEPLOY_USER, GymPostgresContainer.DEPLOY_PASSWORD)
			.schemas("flyway")
			.load()
			.migrate();
		JdbcClient db = client(url);
		db.sql("insert into private.accounts(kind,phone) values ('member','821000000012')").update();
		String before = rows(db);
		refused("더 넣지 않았습니다", args(url));
		assertThat(rows(db)).isEqualTo(before);
	}

	/** 빈 DB에 표조차 만들지 않는다. Flyway보다 먼저 거절한다. */
	@Test
	void refusesOtherProfilesAndRemoteDatabases() throws Exception {
		String url = newDatabase("seed_refused");
		for (String profiles : List.of("prod", "test", "local,prod")) {
			refused("local 프로필에서만", args(url, "--spring.profiles.active=" + profiles));
		}
		String local = url.substring(url.indexOf("//") + 2);
		for (String other : List.of("jdbc:postgresql://db.example.invalid:5432/gym", "jdbc:postgresql://10.0.0.5/gym",
				"jdbc:postgresql://" + local.replace("/", ",db.example.invalid:5432/"),
				"jdbc:postgresql://localhost.example.invalid/gym", url + "?PGHOST=db.example.invalid")) {
			refused("이 PC의 DB", args(other));
			refused("이 PC의 DB", args(url, "--spring.flyway.url=" + other));
			refused("이 PC의 DB", args(url, "--spring.datasource.hikari.jdbc-url=" + other));
		}
		assertThat(client(url).sql("select count(*) from pg_namespace where nspname in ('flyway','app','private')")
			.query(Integer.class).single()).isZero();
	}

	private static void refused(String reason, String[] args) {
		assertThatThrownBy(() -> LocalSeed.run(args)).satisfies(ex -> {
			Throwable cause = ex;
			while (cause.getCause() != null) {
				cause = cause.getCause();
			}
			assertThat(cause).isInstanceOf(LocalSeed.Stopped.class).hasMessageContaining(reason);
		});
	}

	// ---------------------------------------------------------------- 도우미

	private static String newDatabase(String name) throws SQLException {
		String url = GymPostgresContainer.INSTANCE.getJdbcUrl().replaceAll("\\?.*", "");
		client(url).sql("create database " + name).update();
		return url.replace("/" + GymPostgresContainer.DATABASE, "/" + name);
	}

	private static JdbcClient client(String url) {
		return JdbcClient.create(new DriverManagerDataSource(url, GymPostgresContainer.DEPLOY_USER,
				GymPostgresContainer.DEPLOY_PASSWORD));
	}

	private static String[] args(String url, String... more) {
		List<String> args = new ArrayList<>(List.of("--spring.datasource.url=" + url,
				"--spring.datasource.password=" + GymPostgresContainer.APP_PASSWORD,
				"--spring.flyway.user=" + GymPostgresContainer.DEPLOY_USER,
				"--spring.flyway.password=" + GymPostgresContainer.DEPLOY_PASSWORD));
		args.addAll(Arrays.asList(more));
		return args.toArray(String[]::new);
	}

	private static ConfigurableApplicationContext server(String url) {
		return new SpringApplication(GymBackendApplication.class).run(args(url, "--spring.profiles.active=local",
				"--server.port=0", "--server.address=127.0.0.1", "--gym.jobs.enabled=false"));
	}

	/** 업무 자료 전체. 로그인 세션은 뺀다. */
	private static String rows(JdbcClient db) {
		StringBuilder out = new StringBuilder();
		for (String table : db.sql("""
				select quote_ident(schemaname)||'.'||quote_ident(tablename) from pg_tables
				 where schemaname in ('app','api') or tablename in ('app_admins','admin_memberships','staff_events','center_actions')
				 order by 1""").query(String.class).list()) {
			out.append(table).append('=')
				.append(db.sql("select count(*)||':'||coalesce(md5(string_agg(t::text,'|' order by t::text)),'') from " + table + " t")
					.query(String.class).single())
				.append('\n');
		}
		return out.toString();
	}

	private static String mine(JdbcClient db) {
		return db.sql("""
				select (select string_agg(t::text,'|') from app.terms t where version='mine')
				  ||(select string_agg(t::text,'|') from api.app_versions t where platform='android')
				  ||(select string_agg(t::text,'|') from private.accounts t where login_id='my.admin' or phone='821000000001')
				  ||(select string_agg(t::text,'|') from private.app_admins t)
				  ||(select string_agg(t::text,'|') from app.centers t where name='내 센터')""").query(String.class).single();
	}

	private static void assertConsistent(JdbcClient db) {
		for (String wrong : List.of("select count(*) from private.pending_commands",
				"""
				select count(*) from app.passes p where p.kind = 'count'
				   and p.remaining_uses <> (select sum(g.uses_delta) from app.pass_ledger g where g.pass_id = p.id)""",
				"""
				select count(*) from app.classes l
				 where (select count(*) from app.bookings b where b.class_id = l.id and b.status = 'confirmed') > l.capacity""",
				"""
				select count(*) from app.bookings b join app.classes l on l.id = b.class_id
				 where b.confirmed_at >= l.booking_closes_at or b.confirmed_at < l.opens_at""")) {
			assertThat(db.sql(wrong).query(Integer.class).single()).as(wrong).isZero();
		}
	}

	private String memberLogin(String phone) throws Exception {
		return call("POST", null, "/auth/login", Map.of("phone", phone, "password", LocalSeed.PASSWORD)).path("accessToken")
			.asString();
	}

	private static Map<String, Object> login(String id) {
		return Map.of("loginId", id, "password", LocalSeed.PASSWORD);
	}

	private String adminLogin(String id) throws Exception {
		return call("POST", null, "/admin/auth/login", login(id)).path("accessToken").asString();
	}

	private String passOf(String member, UUID center) throws Exception {
		return call("GET", member, "/centers/" + center + "/passes", null).findValue("passId").asString();
	}

	private String lesson(String member, LocalDate day, String title) throws Exception {
		JsonNode reply = call("GET", member, "/centers/" + LocalSeed.CENTER_A + "/classes?day=" + day, null);
		for (JsonNode node : reply.isArray() ? reply : reply.path("classes")) {
			if (node.path("title").asString().equals(title)) {
				return node.path("classId").asString();
			}
		}
		throw new AssertionError("수업 없음 " + title + " " + reply);
	}

	private static Map<String, Object> body(String... pairs) {
		Map<String, Object> body = new java.util.HashMap<>();
		for (int i = 0; i < pairs.length; i += 2) {
			body.put(pairs[i], pairs[i + 1]);
		}
		body.put("requestId", UUID.randomUUID().toString());
		return body;
	}

	private JsonNode call(String method, String token, String path, Object body) throws Exception {
		HttpResponse<String> response = send(method, token, path, body);
		assertThat(response.statusCode()).as("%s %s %s", method, path, response.body()).isEqualTo(200);
		return this.json.readTree(response.body()).path("data");
	}

	private HttpResponse<String> send(String method, String token, String path, Object body) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(this.api + path))
			.header("Content-Type", "application/json")
			.header("X-Admin-Request", "1")
			.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
					: HttpRequest.BodyPublishers.ofString(this.json.writeValueAsString(body)));
		if (path.startsWith("/admin/")) {
			request.header("Origin", "http://localhost:5173");
		}
		if (token != null) {
			request.header("Authorization", "Bearer " + token);
		}
		return this.http.send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

}
