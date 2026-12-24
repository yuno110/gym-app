package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;

import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;
import com.gymapp.common.db.SqlStateErrorTranslator;

import tools.jackson.databind.JsonNode;

/**
 * 인증 표 31~38의 DB 경계 시험: 주체 전달(거래 한정), gym_app 의 최소 권한(N13 일부), FORCE RLS, 함수 속성,
 * IP별·전체·일일 발송 제한과 비밀번호 시도 예약(함수 직접 호출).
 */
class AuthDatabaseIntegrationTest extends AuthIntegrationTestSupport {

	private static final String[] AUTH_TABLES = { "accounts", "auth_sessions", "auth_refresh_tokens", "otp_challenges",
			"password_failures", "phone_status_lookups", "app_admins", "admin_memberships", "staff_events", "center_actions",
			"admin_otp", "admin_otp_challenges", "admin_otp_replacements", "admin_security_events",
			"app_admin_activities" };

	private final SecureRandom random = new SecureRandom();

	@Autowired
	ActorTransactions actorTransactions;

	@Autowired
	SqlStateErrorTranslator translator;

	// ---------------------------------------------------------------- 주체 전달

	@Test
	void requestActorReadsTransactionLocalSettingsOnly() throws Exception {
		UUID account = UUID.randomUUID();
		UUID session = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_auth");
				s.execute("select set_config('gym.actor_account_id', '" + account + "', true), "
						+ "set_config('gym.actor_session_id', '" + session + "', true)");
				try (ResultSet rs = s.executeQuery("select user_id, session_id from private.request_actor()")) {
					rs.next();
					assertThat(rs.getObject(1, UUID.class)).isEqualTo(account);
					assertThat(rs.getObject(2, UUID.class)).isEqualTo(session);
				}
			}
			c.commit();

			// 같은 연결의 다음 거래에는 값이 남지 않는다(연결 풀 재사용과 같은 상황).
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_auth");
				assertThat(sqlState(() -> s.executeQuery("select * from private.request_actor()"))).isEqualTo("GA001");
			}
			c.rollback();

			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_auth");
				s.execute("select set_config('gym.actor_account_id', 'not-a-uuid', true), "
						+ "set_config('gym.actor_session_id', '" + session + "', true)");
				assertThat(sqlState(() -> s.executeQuery("select * from private.request_actor()"))).isEqualTo("GA001");
			}
			c.rollback();
		}
	}

	@Test
	void actorTransactionsDoNotLeakActorToLaterTransactions() {
		DbActor actor = new DbActor(UUID.randomUUID(), UUID.randomUUID());
		for (int i = 0; i < 20; i++) {
			String inside = this.actorTransactions.asActor(actor, jdbc -> jdbc
				.sql("select current_setting('gym.actor_session_id', true)").query(String.class).single());
			assertThat(inside).isEqualTo(actor.sessionId().toString());
		}
		for (int i = 0; i < 20; i++) {
			String after = this.actorTransactions.anonymous(jdbc -> jdbc
				.sql("select coalesce(current_setting('gym.actor_session_id', true), '')").query(String.class).single());
			assertThat(after).isEmpty();
		}
		// 없는 세션의 주체는 SESSION_INVALID 로 바뀐다(SQLSTATE GA001 → 07 오류 코드)
		assertThatThrownBy(() -> this.actorTransactions.asActor(actor, jdbc -> jdbc
			.sql("select * from private.auth_current_session(now(), 'member_app')").query(String.class).list()))
			.isInstanceOfSatisfying(DataAccessException.class,
					e -> assertThat(this.translator.translate(e)).isEqualTo(ErrorCode.SESSION_INVALID));
		// 주체 없이 부르면 역시 GA001
		assertThatThrownBy(() -> this.actorTransactions.anonymous(jdbc -> jdbc
			.sql("select * from private.auth_logout(now(), null)").query(String.class).list()))
			.isInstanceOfSatisfying(DataAccessException.class,
					e -> assertThat(this.translator.translate(e)).isEqualTo(ErrorCode.SESSION_INVALID));
	}

	// ---------------------------------------------------------------- 권한·RLS·함수 속성

	@Test
	void appRoleHasNoDirectAccessToAuthTables() throws Exception {
		try (Connection c = appConnection(); Statement s = c.createStatement()) {
			for (String table : AUTH_TABLES) {
				assertThat(sqlState(() -> s.executeQuery("select * from private." + table))).as(table).isEqualTo("42501");
				assertThat(sqlState(() -> s.executeUpdate("delete from private." + table))).as(table).isEqualTo("42501");
			}
			assertThat(sqlState(() -> s.executeUpdate("insert into private.accounts (kind, phone) values ('member', '01099999999')")))
				.isEqualTo("42501");
			// 37·38의 자격·소속 발급과 상태 변경도 직접 실행할 수 없다.
			for (String sql : new String[] {
					"insert into private.app_admins (account_id, granted_at) values (gen_random_uuid(), now())",
					"update private.app_admins set revoked_at = now() where false",
					"insert into private.admin_memberships (account_id, center_id, role) values (gen_random_uuid(), gen_random_uuid(), 'coach')",
					"update private.admin_memberships set active = false where false" }) {
				assertThat(sqlState(() -> s.executeUpdate(sql))).as(sql).isEqualTo("42501");
			}
			// 내부 함수·주체 함수·잠금 함수는 직접 부를 수 없다
			assertThat(sqlState(() -> s.executeQuery("select * from private.request_actor()"))).isEqualTo("42501");
			assertThat(sqlState(() -> s.executeQuery("select * from private.auth_actor_session(now(), 'member_app', false)")))
				.isEqualTo("42501");
			assertThat(sqlState(() -> s.executeQuery("select private.lock_account(gen_random_uuid())"))).isEqualTo("42501");
			assertThat(sqlState(() -> s.executeQuery("select private.hash_lock_key('\\x01020304'::bytea)"))).isEqualTo("42501");
			// private 에 객체를 만들 수 없다(USAGE 만, CREATE 없음)
			assertThat(sqlState(() -> s.executeQuery("create table private.x (id int)"))).isEqualTo("42501");
		}
	}

	@Test
	void authTablesAndFunctionsFollowSecurityBaseline() throws Exception {
		try (Connection c = deployConnection()) {
			assertThat(queryString(c, """
					select string_agg(relname || ':' || pg_get_userbyid(relowner) || ':' || relrowsecurity || relforcerowsecurity,
					                  ',' order by relname)
					from pg_class where relnamespace = 'private'::regnamespace and relkind = 'r'"""))
				.isEqualTo("accounts:gym_deploy:truetrue,admin_memberships:gym_deploy:truetrue,"
						+ "admin_otp:gym_deploy:truetrue,admin_otp_challenges:gym_deploy:truetrue,"
						+ "admin_otp_replacements:gym_deploy:truetrue,admin_security_events:gym_deploy:truetrue,"
						+ "app_admin_activities:gym_deploy:truetrue,app_admins:gym_deploy:truetrue,auth_refresh_tokens:gym_deploy:truetrue,"
						+ "auth_sessions:gym_deploy:truetrue,center_actions:gym_deploy:truetrue,otp_challenges:gym_deploy:truetrue,"
						+ "password_failures:gym_deploy:truetrue,pending_commands:gym_deploy:truetrue,"
						+ "phone_status_lookups:gym_deploy:truetrue,shedlock:gym_deploy:truetrue,staff_events:gym_deploy:truetrue");

			// 잠금 표를 제외한 private 정책은 함수 소유자만 대상으로 한다.
			assertThat(queryString(c, """
					select string_agg(distinct array_to_string(roles, ','), ';') from pg_policies
					where schemaname = 'private' and tablename <> 'shedlock'"""))
				.isEqualTo("gym_activity_detail;gym_activity_read;gym_actor_check;gym_admin_grant;gym_auth;gym_auth_prune;"
						+ "gym_command_accept;gym_command_exec;gym_device_write;"
						+ "gym_incomplete_cleanup;gym_notify;gym_phone_change;gym_platform_log;gym_platform_read;"
						+ "gym_push_create;gym_push_prepare;gym_push_read,gym_push_resume;gym_registered_lookup;gym_result_prune;gym_signup;gym_withdrawal");

			// 진입 함수 15개(V2 14개 + V3 auth_change_phone, auth_logout 은 두 인자로 교체): gym_auth 소유 definer,
			// search_path 고정, gym_app 만 EXECUTE, PUBLIC 없음
			assertThat(queryString(c, """
					select count(*) || ':' || bool_and(pg_get_userbyid(p.proowner) = 'gym_auth')
					       || bool_and(p.prosecdef) || bool_and(p.proconfig @> array['search_path=""'])
					       || bool_and(has_function_privilege('gym_app', p.oid, 'EXECUTE'))
					       || bool_and(not has_function_privilege('gym_signup', p.oid, 'EXECUTE'))
					from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname like 'auth\\_%'
					  and p.proname not in ('auth_actor_session', 'auth_open_session', 'auth_failure_now', 'auth_failure_lock')"""))
				.isEqualTo("15:truetruetruetruetrue");
			// 내부 함수 네 개는 invoker, gym_app EXECUTE 없음
			assertThat(queryString(c, """
					select string_agg(p.proname || ':' || p.prosecdef || has_function_privilege('gym_app', p.oid, 'EXECUTE'),
					                  ',' order by p.proname)
					from pg_proc p where p.pronamespace = 'private'::regnamespace
					  and p.proname in ('auth_actor_session', 'auth_failure_lock', 'auth_failure_now', 'auth_open_session',
					                    'request_actor')"""))
				.isEqualTo("auth_actor_session:falsefalse,auth_failure_lock:falsefalse,auth_failure_now:falsefalse,"
						+ "auth_open_session:falsefalse,request_actor:falsefalse");
			assertThat(queryString(c, """
					select count(*) from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
					where p.pronamespace = 'private'::regnamespace and a.grantee = 0"""))
				.isEqualTo("0");

			// gym_auth: NOLOGIN·NOINHERIT·NOBYPASSRLS, private CREATE 임시 부여는 회수됨
			assertThat(queryString(c, """
					select rolcanlogin || ',' || rolinherit || ',' || rolbypassrls || ',' || has_schema_privilege('gym_auth', 'private', 'CREATE')
					from pg_roles where rolname = 'gym_auth'""")).isEqualTo("false,false,false,false");
			// 잠금 표를 제외하면 gym_app 은 private 표 전체나 개별 열에 어떤 권한도 없다.
			assertThat(queryString(c, """
					select string_agg(relname, ',' order by relname) from pg_class
					where relnamespace = 'private'::regnamespace and relkind = 'r' and relname <> 'shedlock'
					  and (has_table_privilege('gym_app', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
					       or has_any_column_privilege('gym_app', oid, 'SELECT,INSERT,UPDATE,REFERENCES'))"""))
				.isNull();
			// 잠금 이름 공간 72003~72008 추가, 기존 값 유지. IP 키는 해시 앞 4바이트
			assertThat(queryString(c, "select private.lock_namespace('otp_phone') || ',' || private.lock_namespace('login_phone')"
					+ " || ',' || private.lock_namespace('login_ip') || ',' || private.lock_namespace('otp_ip')"
					+ " || ',' || private.lock_namespace('account') || ',' || private.lock_namespace('request_key')"))
				.isEqualTo("72003,72004,72005,72006,72001,72002");
			assertThat(queryString(c, "select private.lock_namespace('push_token') || ',' "
					+ "|| private.lock_namespace('phone_status')")).isEqualTo("72007,72008");
			assertThat(queryString(c, "select private.hash_lock_key('\\xffffffff00'::bytea) || ',' "
					+ "|| private.hash_lock_key('\\x0000000102'::bytea)")).isEqualTo("-1,1");
		}
	}

	// ---------------------------------------------------------------- IP별·전체·일일 제한(함수 직접)

	@Test
	void ipGlobalAndDailyLimitsAreEnforced() throws Exception {
		Instant base = Instant.now().plus(Duration.ofDays(3650)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
		byte[] ipA = randomBytes();
		byte[] ipB = randomBytes();
		try (Connection c = appConnection()) {
			// IP별: 창 1시간 2건
			assertThat(issue(c, newPhone(), ipA, base, 2, 1000, 1000, 1000)).isEqualTo("sent");
			assertThat(issue(c, newPhone(), ipA, base, 2, 1000, 1000, 1000)).isEqualTo("sent");
			assertThat(issue(c, newPhone(), ipA, base, 2, 1000, 1000, 1000)).isEqualTo("rate_limited");
			assertThat(issue(c, newPhone(), ipB, base, 2, 1000, 1000, 1000)).isEqualTo("sent");
			assertThat(issue(c, newPhone(), ipA, base.plus(Duration.ofHours(1)), 2, 1000, 1000, 1000)).isEqualTo("sent");

			// 전체 창: 다른 미래 시각에서 1분 2건(앞 시각의 행은 이 창 밖)
			Instant g = base.plus(Duration.ofDays(10));
			assertThat(issue(c, newPhone(), null, g, 1000, 2, 1000, 100000)).isEqualTo("sent");
			assertThat(issue(c, newPhone(), null, g, 1000, 2, 1000, 100000)).isEqualTo("sent");
			assertThat(issue(c, newPhone(), null, g, 1000, 2, 1000, 100000)).isEqualTo("rate_limited");

			// 번호별 24시간 상한: 재요청 간격 0, 번호별 창은 넉넉히
			Instant d = base.plus(Duration.ofDays(20));
			String phone = newPhone();
			assertThat(issue(c, phone, null, d, 1000, 1000, 2, 100000)).isEqualTo("sent");
			assertThat(issue(c, phone, null, d.plusSeconds(1), 1000, 1000, 2, 100000)).isEqualTo("sent");
			assertThat(issue(c, phone, null, d.plus(Duration.ofHours(23)), 1000, 1000, 2, 100000)).isEqualTo("rate_limited");
			assertThat(issue(c, phone, null, d.plus(Duration.ofHours(24)).plusSeconds(1), 1000, 1000, 2, 100000))
				.isEqualTo("sent");

			// 전체 24시간 상한
			Instant e = base.plus(Duration.ofDays(30));
			assertThat(issue(c, newPhone(), null, e, 1000, 1000, 1000, 1)).isEqualTo("sent");
			assertThat(issue(c, newPhone(), null, e.plus(Duration.ofHours(2)), 1000, 1000, 1000, 1)).isEqualTo("rate_limited");

			// 찾기 목적의 계정 없는 번호: 발송하지 않고 거절 행(outcome=not_registered, 인증번호 없음)을 남긴다
			String unregistered = newPhone();
			assertThat(issue(c, "reset", unregistered, null, e, 1000, 1000, 1000, 1000)).isEqualTo("not_registered");
			try (Connection d2 = deployConnection(); PreparedStatement ps = d2.prepareStatement(
					"select outcome, code_hash is null from private.otp_challenges where phone = ?")) {
				ps.setString(1, unregistered);
				try (ResultSet rs = ps.executeQuery()) {
					assertThat(rs.next()).isTrue();
					assertThat(rs.getString(1)).isEqualTo("not_registered");
					assertThat(rs.getBoolean(2)).isTrue();
					assertThat(rs.next()).isFalse();
				}
			}

			// 제한 검사가 가입 여부 판정보다 먼저다: IP 상한에 닿으면 미가입 찾기도 rate_limited(가입 여부를 알 수 없음)
			Instant r = base.plus(Duration.ofDays(40));
			byte[] ipC = randomBytes();
			assertThat(issue(c, "reset", newPhone(), ipC, r, 2, 1000, 1000, 100000)).isEqualTo("not_registered");
			assertThat(issue(c, "reset", newPhone(), ipC, r, 2, 1000, 1000, 100000)).isEqualTo("not_registered");
			assertThat(issue(c, "reset", newPhone(), ipC, r, 2, 1000, 1000, 100000)).isEqualTo("rate_limited");
			assertThat(issue(c, newPhone(), ipC, r, 2, 1000, 1000, 100000)).isEqualTo("rate_limited");
		}
	}

	// ---------------------------------------------------------------- 비밀번호 시도 예약(함수 직접)

	@Test
	void unsettledLoginReservationsCountAsFailures() throws Exception {
		// 확정 전에 프로세스가 죽어 남은 예약(pending)도 실패로 센다: 예약만 5번 하면 6번째는 잠김(보수적)
		Instant now = Instant.now().plus(Duration.ofDays(5000)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
		String phone = newPhone();
		try (Connection c = appConnection()) {
			for (int i = 0; i < 5; i++) {
				assertThat(beginLogin(c, phone, randomBytes(), now)).isEqualTo("ok");
			}
			assertThat(beginLogin(c, phone, randomBytes(), now)).isEqualTo("locked");
			// 잠금 시간(900초)이 지나면 남은 예약을 해제하고 1 부터 다시 센다
			assertThat(beginLogin(c, phone, randomBytes(), now.plusSeconds(900))).isEqualTo("ok");
		}
		try (Connection d = deployConnection()) {
			assertThat(queryString(d, "select count(*) filter (where status = 'pending' and cleared_at is not null) || ',' "
					+ "|| count(*) filter (where cleared_at is null) from private.password_failures where phone = '" + phone
					+ "'")).isEqualTo("5,1");
		}
		// 결과 미정이 아닌 예약은 확정할 수 없다(GA002)
		try (Connection c = appConnection(); PreparedStatement ps = c.prepareStatement(
				"select * from private.auth_login_attempt_fail(?, now(), 5, 900, 3600, 20)")) {
			ps.setObject(1, UUID.randomUUID());
			assertThat(sqlState(ps::executeQuery)).isEqualTo("GA002");
		}
	}

	// ---------------------------------------------------------------- 어긋난 판정 시각(재검증 지적 2026-12-20)
	// Spring 은 DB 잠금 전에 시각을 정하므로 늦게 잠금을 얻은 요청의 시각이 먼저 기록된 행보다 이를 수 있다.
	// 줄어드는 시각과 뒤섞인 시각으로 함수를 직접 차례로 불러 그 상황을 결정적으로 만들고, 키별 상한을 넘지 않는지 본다.

	/** 기준 시각에서 0~(n-1) ms 를 뺀 시각 n 개. shuffled 면 순서를 섞는다(고정 시드). */
	private static List<Instant> skewedTimes(Instant base, int n, boolean shuffled) {
		List<Instant> times = new ArrayList<>();
		for (int i = 0; i < n; i++) {
			times.add(base.minusMillis(i));
		}
		if (shuffled) {
			Collections.shuffle(times, new Random(20261220L + n));
		}
		return times;
	}

	private static Instant farFuture(int days) {
		return Instant.now().plus(Duration.ofDays(days)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
	}

	@Test
	void loginReservationsWithEarlierTimesStillStopAtFivePerPhone() throws Exception {
		for (boolean shuffled : new boolean[] { false, true }) {
			Instant base = farFuture(shuffled ? 5100 : 5200);
			String phone = newPhone();
			int ok = 0;
			try (Connection c = appConnection()) {
				for (Instant t : skewedTimes(base, 15, shuffled)) {
					ok += "ok".equals(beginLogin(c, phone, randomBytes(), t)) ? 1 : 0;
				}
			}
			assertThat(ok).as("shuffled=" + shuffled).isEqualTo(5);
			try (Connection d = deployConnection(); PreparedStatement ps = d.prepareStatement(
					"select count(*) || ',' || bool_and(failed_at <= ?) from private.password_failures where phone = ?")) {
				// 예약 시각은 판정 시각(기존 행의 최대 시각 이상)이라 기준 시각을 넘지 않는다
				ps.setObject(1, OffsetDateTime.ofInstant(base, ZoneOffset.UTC));
				ps.setString(2, phone);
				try (ResultSet rs = ps.executeQuery()) {
					rs.next();
					assertThat(rs.getString(1)).isEqualTo("5,true");
				}
			}
			// 잠금 시간이 지나면 다시 1 부터 센다(해제 시각이 예약 시각보다 이르지 않다)
			try (Connection c = appConnection()) {
				assertThat(beginLogin(c, phone, randomBytes(), base.plusSeconds(900))).isEqualTo("ok");
			}
		}
	}

	@Test
	void loginReservationsWithEarlierTimesStillStopAtTheIpLimit() throws Exception {
		for (boolean shuffled : new boolean[] { false, true }) {
			Instant base = farFuture(shuffled ? 5300 : 5400);
			byte[] ip = randomBytes();
			int ok = 0;
			try (Connection c = appConnection()) {
				for (Instant t : skewedTimes(base, 30, shuffled)) {
					ok += "ok".equals(beginLogin(c, newPhone(), ip, t, 20)) ? 1 : 0;
				}
			}
			assertThat(ok).as("shuffled=" + shuffled).isEqualTo(20);
		}
	}

	@Test
	void passwordCheckReservationsWithEarlierTimesStillStopAtFivePerSession() throws Exception {
		for (boolean shuffled : new boolean[] { false, true }) {
			String phone = newPhone();
			registerWithPassword(phone, "Abcdef1!");
			JsonNode session = login(phone, "Abcdef1!").data();
			UUID account = UUID.fromString(session.path("authUserId").asString());
			UUID sessionId = UUID.fromString(session.path("sessionId").asString());
			Instant base = this.clock.instant();
			int ok = 0;
			try (Connection c = appConnection()) {
				c.setAutoCommit(false);
				for (Instant t : skewedTimes(base, 12, shuffled)) {
					try (Statement s = c.createStatement()) {
						s.execute("select set_config('gym.actor_account_id', '" + account + "', true), "
								+ "set_config('gym.actor_session_id', '" + sessionId + "', true)");
					}
					try (PreparedStatement ps = c.prepareStatement(
							"select result from private.auth_password_check_begin(?, 5, 900)")) {
						ps.setObject(1, OffsetDateTime.ofInstant(t, ZoneOffset.UTC));
						try (ResultSet rs = ps.executeQuery()) {
							rs.next();
							ok += "ok".equals(rs.getString(1)) ? 1 : 0;
						}
					}
					c.commit();
				}
			}
			assertThat(ok).as("shuffled=" + shuffled).isEqualTo(5);
		}
	}

	@Test
	void otpSendsWithEarlierTimesStillStayWithinIpPhoneAndResendLimits() throws Exception {
		for (boolean shuffled : new boolean[] { false, true }) {
			int region = shuffled ? 0 : 1;
			// IP별 창 상한 4: 서로 다른 번호 30개, 같은 IP
			Instant ipBase = farFuture(6000 + region);
			byte[] ip = randomBytes();
			int sent = 0;
			try (Connection c = appConnection()) {
				for (Instant t : skewedTimes(ipBase, 30, shuffled)) {
					sent += "sent".equals(issueWith(c, newPhone(), ip, t, 0, 1000, 4, 1000)) ? 1 : 0;
				}
			}
			assertThat(sent).as("ip shuffled=" + shuffled).isEqualTo(4);

			// 번호별 1시간 창 상한 3(재요청 간격 0)
			Instant phoneBase = farFuture(6010 + region);
			String phone = newPhone();
			sent = 0;
			try (Connection c = appConnection()) {
				for (Instant t : skewedTimes(phoneBase, 10, shuffled)) {
					sent += "sent".equals(issueWith(c, phone, null, t, 0, 3, 1000, 1000)) ? 1 : 0;
				}
			}
			assertThat(sent).as("phone window shuffled=" + shuffled).isEqualTo(3);

			// 번호별 24시간 상한 2(재요청 간격 0, 1시간 창은 넉넉히)
			Instant dailyBase = farFuture(6020 + region);
			String daily = newPhone();
			sent = 0;
			try (Connection c = appConnection()) {
				for (Instant t : skewedTimes(dailyBase, 10, shuffled)) {
					sent += "sent".equals(issueWith(c, daily, null, t, 0, 1000, 1000, 2)) ? 1 : 0;
				}
			}
			assertThat(sent).as("phone daily shuffled=" + shuffled).isEqualTo(2);

			// 재요청 간격 60초: 같은 번호·같은 목적은 1건만
			Instant resendBase = farFuture(6030 + region);
			String resend = newPhone();
			sent = 0;
			try (Connection c = appConnection()) {
				for (Instant t : skewedTimes(resendBase, 10, shuffled)) {
					sent += "sent".equals(issueWith(c, resend, null, t, 60, 1000, 1000, 1000)) ? 1 : 0;
				}
			}
			assertThat(sent).as("resend shuffled=" + shuffled).isEqualTo(1);
		}
	}

	/** 번호 잠금 키는 뒤 8자리 전체다. 같은 번호의 잠금만 기다리고, 앞자리만 다른 번호의 잠금은 기다리지 않는다. */
	@Test
	void phoneLockKeysUseAllEightDigits() throws Exception {
		String phone = "'01072345678'";
		String at = "'" + farFuture(6100) + "'";
		String hash = "decode(repeat('00',32),'hex')";
		for (var call : Map.of(
				"private.auth_issue_otp(" + phone + ",'sign_in'," + hash + ",null," + at + ",180,0,3600,100,3600,100,60,100000,100,100000)", 72003,
				"private.auth_verify_otp(" + phone + ",'sign_in'," + hash + "," + at + ",5," + hash + ",3600)", 72003,
				"private.auth_change_phone(" + phone + "," + hash + "," + at + ",5,600)", 72003,
				"private.auth_login_attempt_begin(" + phone + ",null," + at + ",5,900,3600,1000)", 72004).entrySet()) {
			assertThat(stateWhileLocked(call.getKey(), call.getValue(), 72345678)).as(call.getKey()).isEqualTo("55P03");
			assertThat(stateWhileLocked(call.getKey(), call.getValue(), 32345678, 2345678)).as(call.getKey()).isNotEqualTo("55P03");
		}
	}

	/** 다른 연결이 키를 잡은 동안 부른 함수의 SQLSTATE. 성공하면 빈 값이다. 모두 되돌린다. */
	private static String stateWhileLocked(String function, int namespace, int... keys) throws SQLException {
		try (Connection holder = deployConnection(); Statement h = holder.createStatement();
				Connection c = deployConnection(); Statement s = c.createStatement()) {
			holder.setAutoCommit(false);
			c.setAutoCommit(false);
			for (int key : keys) {
				h.execute("select pg_advisory_xact_lock(" + namespace + "," + key + ")");
			}
			try {
				s.execute("select * from " + function);
				return "";
			}
			catch (SQLException ex) {
				return ex.getSQLState();
			}
			finally {
				c.rollback();
				holder.rollback();
			}
		}
	}

	/** 발송(sign_in, 만료 180초). 전체 창·전체 24시간은 넉넉히 둔다. */
	private String issueWith(Connection c, String phone, byte[] ip, Instant now, int resendSeconds, int phoneWindowMax,
			int ipMax, int phoneDailyMax) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement("select result from private.auth_issue_otp("
				+ "?, 'sign_in', ?, ?, ?, 180, ?, 3600, ?, 3600, ?, 60, 100000, ?, 100000)")) {
			ps.setString(1, phone);
			ps.setBytes(2, randomBytes());
			ps.setBytes(3, ip);
			ps.setObject(4, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			ps.setInt(5, resendSeconds);
			ps.setInt(6, phoneWindowMax);
			ps.setInt(7, ipMax);
			ps.setInt(8, phoneDailyMax);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getString(1);
			}
		}
	}

	private static String beginLogin(Connection c, String phone, byte[] ip, Instant now, int ipMax) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement(
				"select result from private.auth_login_attempt_begin(?, ?, ?, 5, 900, 3600, ?)")) {
			ps.setString(1, phone);
			ps.setBytes(2, ip);
			ps.setObject(3, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			ps.setInt(4, ipMax);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getString(1);
			}
		}
	}

	private static String beginLogin(Connection c, String phone, byte[] ip, Instant now) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement(
				"select result from private.auth_login_attempt_begin(?, ?, ?, 5, 900, 3600, 1000)")) {
			ps.setString(1, phone);
			ps.setBytes(2, ip);
			ps.setObject(3, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getString(1);
			}
		}
	}

	private String issue(Connection c, String phone, byte[] ip, Instant now, int ipMax, int globalMax, int phoneDailyMax,
			int globalDailyMax) throws SQLException {
		return issue(c, "sign_in", phone, ip, now, ipMax, globalMax, phoneDailyMax, globalDailyMax);
	}

	private String issue(Connection c, String purpose, String phone, byte[] ip, Instant now, int ipMax, int globalMax,
			int phoneDailyMax, int globalDailyMax) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement("""
				select result from private.auth_issue_otp(?, ?, ?, ?, ?, 180, 0, 3600, 1000, 3600, ?, 60, ?, ?, ?)""")) {
			ps.setString(1, phone);
			ps.setString(2, purpose);
			ps.setBytes(3, randomBytes());
			ps.setBytes(4, ip);
			ps.setObject(5, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			ps.setInt(6, ipMax);
			ps.setInt(7, globalMax);
			ps.setInt(8, phoneDailyMax);
			ps.setInt(9, globalDailyMax);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getString(1);
			}
		}
	}

	// ---------------------------------------------------------------- 도우미

	interface SqlAction {

		Object run() throws SQLException;

	}

	private static String sqlState(SqlAction action) {
		try {
			action.run();
			return "none";
		}
		catch (SQLException ex) {
			return ex.getSQLState();
		}
	}

	private byte[] randomBytes() {
		byte[] bytes = new byte[32];
		this.random.nextBytes(bytes);
		return bytes;
	}

	private static String queryString(Connection c, String sql) throws SQLException {
		try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
			assertThat(rs.next()).as(sql).isTrue();
			return rs.getString(1);
		}
	}

}
