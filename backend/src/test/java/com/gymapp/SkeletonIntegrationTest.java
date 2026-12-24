package com.gymapp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.util.UUID;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 골격 통합 시험: 일회용 PostgreSQL 17 → Flyway 적용 → 컨텍스트 기동 → 헬스 UP,
 * 그리고 V1 로 옮긴 역할·스키마·시각 트리거·advisory 잠금 함수의 SQL 회귀. V2 가 바꾼 기대값(이력, private USAGE,
 * 기본 권한 역할)은 해당 줄에 적었고 인증 객체 자체는 {@code com.gymapp.auth} 시험이 본다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class SkeletonIntegrationTest {

	private static final UUID ACCOUNT = UUID.fromString("12345678-9abc-4def-8123-456789abcdef");

	/** 72001 = account 이름 공간, 0x12345678 = 위 UUID 앞 32비트. */
	private static final int ACCOUNT_NAMESPACE = 72001;
	private static final int ACCOUNT_KEY = 0x12345678;

	@DynamicPropertySource
	static void databaseProperties(DynamicPropertyRegistry registry) {
		GymPostgresContainer.register(registry);
	}

	@LocalServerPort
	int port;

	@Autowired
	DataSource appDataSource;

	@Autowired
	ObjectMapper objectMapper;

	private final HttpClient http = HttpClient.newHttpClient();

	private static Connection deployConnection() throws SQLException {
		return DriverManager.getConnection(GymPostgresContainer.INSTANCE.getJdbcUrl(),
				GymPostgresContainer.DEPLOY_USER, GymPostgresContainer.DEPLOY_PASSWORD);
	}

	private HttpResponse<String> get(String path) throws Exception {
		HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET().build();
		return http.send(request, HttpResponse.BodyHandlers.ofString());
	}

	private static String queryString(Connection c, String sql) throws SQLException {
		try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
			assertThat(rs.next()).as(sql).isTrue();
			return rs.getString(1);
		}
	}

	// ---------------------------------------------------------------- 헬스 체크와 보안

	@Test
	void healthIsUpIncludingDatabaseWithoutDetails() throws Exception {
		HttpResponse<String> response = get("/actuator/health");

		assertThat(response.statusCode()).isEqualTo(200);
		JsonNode body = objectMapper.readTree(response.body());
		assertThat(body.path("status").asString()).isEqualTo("UP");
		assertThat(body.path("components").path("db").path("status").asString()).isEqualTo("UP");
		// 세부 값(DB 제품명·검사 쿼리·접속 정보)은 노출하지 않는다.
		assertThat(body.path("components").path("db").has("details")).isFalse();
		assertThat(response.body()).doesNotContain("jdbc:").doesNotContain("PostgreSQL");
	}

	@Test
	void everythingElseIsDenied() throws Exception {
		assertThat(get("/api/v1/anything").statusCode()).isIn(401, 403);
		assertThat(get("/actuator/env").statusCode()).isIn(401, 403);
		assertThat(get("/").statusCode()).isIn(401, 403);
	}

	// ---------------------------------------------------------------- Flyway 와 역할·스키마

	@Test
	void flywayAppliedBaselineAndAppConnectsAsAppRole() throws Exception {
		try (Connection c = deployConnection()) {
			// V40(번호 형식)까지 적용된다. V1 객체 회귀는 아래 시험들이 그대로 본다.
			assertThat(queryString(c, "select string_agg(version || ':' || success, ',' order by installed_rank) "
					+ "from flyway.flyway_schema_history where version is not null"))
				.isEqualTo("1:true,2:true,3:true,4:true,5:true,6:true,7:true,8:true,9:true,10:true,11:true,12:true,13:true,14:true,15:true,16:true,17:true,18:true,19:true,20:true,21:true,22:true,23:true,24:true,25:true,26:true,27:true,28:true,29:true,30:true,31:true,32:true,33:true,34:true,35:true,36:true,37:true,38:true,39:true,40:true");
			assertThat(queryString(c, "show server_version")).startsWith("17.");
			assertThat(queryString(c, "show timezone")).isEqualTo("Asia/Seoul");
		}
		try (Connection c = appDataSource.getConnection()) {
			assertThat(queryString(c, "select current_user")).isEqualTo("gym_app");
		}
	}

	@Test
	void rolesSchemasAndOwnershipFollowBaseline() throws Exception {
		try (Connection c = deployConnection()) {
			assertThat(queryString(c, """
					select string_agg(rolname || ':' || rolcanlogin || rolinherit || rolbypassrls || rolsuper, ',' order by rolname)
					from pg_roles where rolname in ('gym_deploy', 'gym_signup', 'gym_app')"""))
				.isEqualTo("gym_app:truefalsefalsefalse,gym_deploy:falsefalsefalsefalse,gym_signup:falsefalsefalsefalse");

			assertThat(queryString(c, """
					select string_agg(nspname || ':' || pg_get_userbyid(nspowner), ',' order by nspname)
					from pg_namespace where nspname in ('api', 'app', 'private', 'core')"""))
				.isEqualTo("api:gym_deploy,app:gym_deploy,core:gym_deploy,private:gym_deploy");

			assertThat(queryString(c, """
					select string_agg(p.proname || ':' || pg_get_userbyid(p.proowner) || ':' || p.prosecdef, ',' order by p.proname)
					from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'
					  and p.proname in ('account_lock_key', 'lock_account', 'lock_namespace', 'set_row_timestamps')"""))
				.isEqualTo("account_lock_key:gym_deploy:false,lock_account:gym_deploy:false,"
						+ "lock_namespace:gym_deploy:false,set_row_timestamps:gym_deploy:false");

			// public 스키마에는 우리 객체를 만들지 않는다.
			assertThat(queryString(c, """
					select count(*) from pg_class cl join pg_namespace n on n.oid = cl.relnamespace
					where n.nspname = 'public'""")).isEqualTo("0");

			// 실행 권한: 잠금 함수는 gym_signup 만. PUBLIC 과 gym_app 은 없음. 시각 트리거 함수는 PUBLIC 없음.
			assertThat(queryString(c, """
					select string_agg(f || ':' || has_function_privilege('gym_signup', f, 'EXECUTE')
					                     || has_function_privilege('gym_app', f, 'EXECUTE'), ',' order by f)
					from unnest(array['private.lock_namespace(text)', 'private.account_lock_key(uuid)',
					                  'private.lock_account(uuid)']) f"""))
				.isEqualTo("private.account_lock_key(uuid):truefalse,private.lock_account(uuid):truefalse,"
						+ "private.lock_namespace(text):truefalse");
			assertThat(queryString(c, """
					select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
					  aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
					where n.nspname = 'private' and a.grantee = 0 and a.privilege_type = 'EXECUTE'"""))
				.isEqualTo("0");

			// 스키마 권한: gym_app 은 api USAGE 와 V2 부터 private USAGE(인증 진입 함수, 06 배포 기준 3), app·core 없음.
			// gym_signup 은 private USAGE 와 V3 부터 app(01·02·03·25)·core(check_terms) USAGE.
			assertThat(queryString(c, """
					select string_agg(s || ':' || has_schema_privilege('gym_app', s, 'USAGE')
					                     || has_schema_privilege('gym_signup', s, 'USAGE'), ',' order by s)
					from unnest(array['api', 'app', 'private', 'core']) s"""))
				.isEqualTo("api:truefalse,app:falsetrue,core:falsetrue,private:truetrue");

			// 배포 계정의 gym_* 구성원 관계는 평소 상태(INHERIT FALSE·SET FALSE)로 끝나야 한다.
			assertThat(queryString(c, """
					select count(*) from pg_auth_members m
					where pg_get_userbyid(m.roleid) like 'gym\\_%' and (m.inherit_option or m.set_option)"""))
				.isEqualTo("0");

			// 함수 생성 역할의 전역 기본 PUBLIC EXECUTE 회수가 남아 있다(V2 의 gym_auth, V3 의 세 소유자, V4 의 열두 소유자, V5 의 두 소유자, V9 의 gym_result_read, V10 의 gym_past_pass 포함).
			assertThat(queryString(c, """
					select string_agg(pg_get_userbyid(defaclrole), ',' order by pg_get_userbyid(defaclrole))
					from pg_default_acl where defaclobjtype = 'f' and defaclnamespace = 0"""))
				.isEqualTo("gym_activity_detail,gym_activity_read,gym_actor_check,gym_admin_grant,gym_admin_read,gym_auth,gym_auth_prune,gym_booking_read,gym_center_order,"
						+ "gym_center_provision,gym_class_count,gym_class_list,gym_command_accept,gym_command_entry,gym_command_exec,gym_dashboard,gym_deploy,gym_device_write,"
						+ "gym_inbox_read,gym_inbox_write,gym_incomplete_cleanup,gym_job_scan,gym_link_read,gym_member_list,gym_member_read,gym_member_write,"
						+ "gym_notice_read,gym_notification_prune,gym_notify,"
						+ "gym_order_read,gym_past_pass,gym_phone_change,gym_platform_log,gym_platform_read,gym_push_claim,gym_push_create,gym_push_finish,gym_push_prepare,gym_push_read,gym_push_resume,gym_push_stop,gym_registered_lookup,gym_release_publish,gym_result_prune,gym_result_read,gym_roster_read,gym_signup,gym_withdrawal");
		}
	}

	// ---------------------------------------------------------------- 공통 시각 트리거

	@Test
	void setRowTimestampsKeepsCreatedAtAndAdvancesUpdatedAt() throws Exception {
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("create temp table t_ts (id int primary key, v text, "
						+ "created_at timestamptz not null default clock_timestamp(), updated_at timestamptz)");
				s.execute("create trigger t_ts_set before insert or update on t_ts "
						+ "for each row execute function private.set_row_timestamps()");
				s.execute("insert into t_ts (id, v, updated_at) values (1, 'a', '2000-01-01')");
				try (ResultSet rs = s.executeQuery("select created_at, updated_at from t_ts")) {
					rs.next();
					assertThat(rs.getTimestamp(2)).isEqualTo(rs.getTimestamp(1));
				}
				Timestamp created;
				try (ResultSet rs = s.executeQuery("select created_at from t_ts")) {
					rs.next();
					created = rs.getTimestamp(1);
				}
				s.execute("update t_ts set v = 'b', created_at = '1999-01-01' where id = 1");
				try (ResultSet rs = s.executeQuery("select created_at, updated_at from t_ts")) {
					rs.next();
					assertThat(rs.getTimestamp(1)).isEqualTo(created);
					assertThat(rs.getTimestamp(2)).isAfter(created);
				}
			}
			c.rollback();
		}
	}

	// ---------------------------------------------------------------- advisory 잠금

	@Test
	void accountLockKeyFollowsKeyConvention() throws Exception {
		try (Connection c = deployConnection()) {
			assertThat(queryString(c, "select private.lock_namespace('account') || ',' || private.lock_namespace('request_key')"
					+ " || ',' || coalesce(private.lock_namespace('other')::text, 'null')"))
				.isEqualTo("72001,72002,null");
			assertThat(queryString(c, "select private.account_lock_key('" + ACCOUNT + "')"))
				.isEqualTo(Integer.toString(ACCOUNT_KEY));
			assertThat(queryString(c, "select private.account_lock_key('ffffffff-0000-4000-8000-000000000000')"))
				.isEqualTo("-1");
		}
	}

	@Test
	void lockAccountHoldsTransactionScopedLockUntilCommit() throws Exception {
		try (Connection holder = deployConnection(); Connection other = deployConnection()) {
			holder.setAutoCommit(false);
			try (Statement s = holder.createStatement()) {
				// 실제 호출 주체처럼 EXECUTE 를 받은 소유자 역할로 부른다.
				s.execute("set local role gym_signup");
				try (PreparedStatement ps = holder.prepareStatement("select private.lock_account(?)")) {
					ps.setObject(1, ACCOUNT);
					ps.executeQuery().close();
				}
			}

			// 두 int4 키 형식(objsubid=2)으로 잡혀 있다.
			assertThat(queryString(other, "select count(*) from pg_locks where locktype = 'advisory' and granted "
					+ "and classid = " + ACCOUNT_NAMESPACE + " and objid = " + ACCOUNT_KEY + " and objsubid = 2"))
				.isEqualTo("1");
			// 다른 연결은 같은 키를 잡지 못한다.
			assertThat(tryAccountLock(other)).isFalse();

			holder.commit();

			// 거래가 끝나면 풀린다(거래 한정 잠금).
			assertThat(tryAccountLock(other)).isTrue();
		}
	}

	private static boolean tryAccountLock(Connection c) throws SQLException {
		c.setAutoCommit(false);
		try (Statement s = c.createStatement();
				ResultSet rs = s.executeQuery("select pg_try_advisory_xact_lock(" + ACCOUNT_NAMESPACE + ", " + ACCOUNT_KEY + ")")) {
			rs.next();
			return rs.getBoolean(1);
		}
		finally {
			c.rollback();
			c.setAutoCommit(true);
		}
	}

	@Test
	void lockAccountRejectsNull() throws Exception {
		try (Connection c = deployConnection(); Statement s = c.createStatement()) {
			assertThatThrownBy(() -> s.executeQuery("select private.lock_account(null)"))
				.isInstanceOf(SQLException.class)
				.extracting(e -> ((SQLException) e).getSQLState())
				.isEqualTo("22004");
		}
	}

	@Test
	void appRoleCannotCallLockFunctions() throws Exception {
		// V1 만 적용된 골격 단계에서는 gym_app 에 private USAGE 가 없어 private 스키마 USAGE 단계에서 거절됐다
		// ("permission denied for schema private"). V2 부터 gym_app 은 인증 진입 함수 때문에 private USAGE 를 받으므로
		// 같은 42501 이 함수 EXECUTE 단계에서 난다. 어느 단계든 gym_app 은 잠금 함수를 부를 수 없다.
		try (Connection c = appDataSource.getConnection(); Statement s = c.createStatement()) {
			assertThatThrownBy(() -> s.executeQuery("select private.lock_account('" + ACCOUNT + "')"))
				.isInstanceOf(SQLException.class)
				.satisfies(e -> assertThat(e.getMessage()).contains("permission denied for function lock_account"))
				.extracting(e -> ((SQLException) e).getSQLState())
				.isEqualTo("42501");
		}
	}

}
