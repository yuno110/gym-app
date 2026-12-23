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
import java.time.temporal.ChronoUnit;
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
 * V3 의 DB 경계 시험: gym_app 의 최소 권한(N13 일부, 업무 표 01·02·03·23·25 직접 접근 거절), FORCE RLS·소유자·함수 속성,
 * 번호 변경 함수의 최근 비밀번호 재판정, 찾기의 제한 우선 순서(미완료 계정), V2 이월 보완 (a) 오래된 예약 해제(함수 직접).
 */
class MemberDatabaseIntegrationTest extends AuthIntegrationTestSupport {

	private static final String[] APP_TABLES = { "members", "terms", "term_acceptances", "command_results",
			"push_devices" };

	private static final String PASSWORD = "Abcdef1!";

	private final SecureRandom random = new SecureRandom();

	@Autowired
	ActorTransactions actorTransactions;

	@Autowired
	SqlStateErrorTranslator translator;

	// ---------------------------------------------------------------- 권한·RLS·함수 속성

	@Test
	void appRoleHasNoDirectAccessToMemberTablesOrInternalFunctions() throws Exception {
		try (Connection c = appConnection(); Statement s = c.createStatement()) {
			for (String table : APP_TABLES) {
				assertThat(sqlState(() -> s.executeQuery("select * from app." + table))).as(table).isEqualTo("42501");
				assertThat(sqlState(() -> s.executeUpdate("delete from app." + table))).as(table).isEqualTo("42501");
			}
			assertThat(sqlState(() -> s.executeUpdate("insert into app.terms (kind, version, document_url, effective_at, "
					+ "is_required) values ('service', 'x', 'https://x', now(), true)"))).isEqualTo("42501");
			// 내부 함수(번호 변경 본체·기기 정리·주체 세션·도우미)는 직접 부를 수 없다
			for (String sql : new String[] { "select private.change_phone('821099999999', now(), 600)",
					"select private.remove_device(null, now())", "select * from private.actor_session(now())",
					"select private.normalize_signup_input('a', '2000-01-01', 'male', array[]::uuid[])",
					"select private.lock_request_key('member', gen_random_uuid(), 'x', gen_random_uuid())",
					"select private.command_input_hash('{}'::jsonb)",
					"select core.check_terms(now(), array['service'], array[]::uuid[])" }) {
				assertThat(sqlState(() -> s.executeQuery(sql))).as(sql).isEqualTo("42501");
			}
		}
	}

	@Test
	void memberTablesRolesAndFunctionsFollowSecurityBaseline() throws Exception {
		try (Connection c = deployConnection()) {
			assertThat(queryString(c, """
					select string_agg(relname || ':' || pg_get_userbyid(relowner) || ':' || relrowsecurity || relforcerowsecurity,
					                  ',' order by relname)
					from pg_class where relnamespace = 'app'::regnamespace and relkind = 'r'"""))
				// V4 의 센터·신청 표(05·04·11·06·07·08·09·10·21)와 V5 의 수업·수강권·예약 표(12~19), V33의 공지 20, V34의 템플릿 40, V37의 설정 22와 발송 대기 24도 같은 기준이다
				.isEqualTo("announcements:gym_deploy:truetrue,booking_events:gym_deploy:truetrue,bookings:gym_deploy:truetrue,"
						+ "center_admins:gym_deploy:truetrue,center_consents:gym_deploy:truetrue,"
						+ "center_members:gym_deploy:truetrue,center_settings:gym_deploy:truetrue,centers:gym_deploy:truetrue,"
						+ "class_templates:gym_deploy:truetrue,class_types:gym_deploy:truetrue,classes:gym_deploy:truetrue,"
						+ "command_results:gym_deploy:truetrue,join_requests:gym_deploy:truetrue,"
						+ "member_snapshots:gym_deploy:truetrue,members:gym_deploy:truetrue,"
						+ "membership_links:gym_deploy:truetrue,notification_preferences:gym_deploy:truetrue,notifications:gym_deploy:truetrue,"
						+ "pass_class_types:gym_deploy:truetrue,pass_holds:gym_deploy:truetrue,"
						+ "pass_ledger:gym_deploy:truetrue,passes:gym_deploy:truetrue,"
						+ "push_devices:gym_deploy:truetrue,push_outbox:gym_deploy:truetrue,term_acceptances:gym_deploy:truetrue,terms:gym_deploy:truetrue");
			// 새 소유자 세 개: NOLOGIN·NOINHERIT·NOBYPASSRLS, private CREATE 임시 부여는 회수됨
			assertThat(queryString(c, """
					select string_agg(rolname || ':' || rolcanlogin || rolinherit || rolbypassrls || rolsuper
					                  || has_schema_privilege(rolname, 'private', 'CREATE'), ',' order by rolname)
					from pg_roles where rolname in ('gym_device_write', 'gym_phone_change', 'gym_withdrawal', 'gym_signup',
					                                 'gym_auth')"""))
				.isEqualTo("gym_auth:falsefalsefalsefalsefalse,gym_device_write:falsefalsefalsefalsefalse,"
						+ "gym_phone_change:falsefalsefalsefalsefalse,gym_signup:falsefalsefalsefalsefalse,"
						+ "gym_withdrawal:falsefalsefalsefalsefalse");
			// 진입 함수: 전용 소유자 definer·빈 search_path, gym_app EXECUTE 는 진입점에만
			assertThat(queryString(c, """
					select string_agg(p.proname || ':' || pg_get_userbyid(p.proowner) || ':' || p.prosecdef
					                  || (p.proconfig @> array['search_path=""']) || has_function_privilege('gym_app', p.oid, 'EXECUTE'),
					                  ',' order by p.proname)
					from pg_proc p where p.pronamespace = 'private'::regnamespace
					  and p.proname in ('complete_signup', 'signup_status', 'change_phone', 'request_withdrawal',
					                    'register_device', 'remove_device', 'auth_change_phone', 'auth_logout')"""))
				.isEqualTo("auth_change_phone:gym_auth:truetruetrue,auth_logout:gym_auth:truetruetrue,"
						+ "change_phone:gym_phone_change:truetruefalse,complete_signup:gym_signup:truetruetrue,"
						+ "register_device:gym_device_write:truetruetrue,remove_device:gym_device_write:truetruefalse,"
						+ "request_withdrawal:gym_withdrawal:truetruetrue,signup_status:gym_signup:truetruetrue");
			// 번호 변경 본체는 gym_auth 만, 기기 정리는 gym_auth 만 부른다
			assertThat(queryString(c, """
					select has_function_privilege('gym_auth', 'private.change_phone(text, timestamptz, integer)', 'EXECUTE')
					       || ',' || has_function_privilege('gym_auth', 'private.remove_device(uuid, timestamptz)', 'EXECUTE')
					       || ',' || has_function_privilege('gym_signup', 'private.change_phone(text, timestamptz, integer)', 'EXECUTE')"""))
				.isEqualTo("true,true,false");
			// V2 의 한 인자 auth_logout 은 없어졌다
			assertThat(queryString(c, "select count(*) from pg_proc where proname = 'auth_logout'")).isEqualTo("1");
			// PUBLIC EXECUTE 는 private·core 어디에도 없다
			assertThat(queryString(c, """
					select count(*) from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
					where p.pronamespace in ('private'::regnamespace, 'core'::regnamespace) and a.grantee = 0"""))
				.isEqualTo("0");
			// gym_app 의 app 표 권한·정책·스키마 USAGE 없음
			assertThat(queryString(c, """
					select count(*) from information_schema.role_table_grants
					where grantee = 'gym_app' and table_schema in ('app', 'private')
					and (table_schema, table_name) <> ('private','shedlock')""")).isEqualTo("0");
			assertThat(queryString(c, """
					select count(*) from pg_policies where 'public' = any(roles) or ('gym_app' = any(roles)
					and (schemaname, tablename) <> ('private','shedlock')
					and (schemaname, tablename, policyname, cmd) <> ('api','app_versions','app_versions_public_select','SELECT'))""")).isEqualTo("0");
			assertThat(queryString(c, "select has_schema_privilege('gym_app', 'app', 'USAGE') || ',' "
					+ "|| has_schema_privilege('gym_app', 'core', 'USAGE')")).isEqualTo("false,false");
			// 23 의 두 FK 는 연쇄 삭제(회원 삭제·세션 삭제와 같은 거래에서 기기 행이 사라진다)
			assertThat(queryString(c, """
					select string_agg(conname || ':' || confdeltype::text, ',' order by conname) from pg_constraint
					where conrelid = 'app.push_devices'::regclass and contype = 'f'"""))
				.isEqualTo("push_devices_member_id_fkey:c,push_devices_session_id_fkey:c");
			assertThat(queryString(c, "select private.lock_namespace('push_token')")).isEqualTo("72007");
		}
	}

	// ---------------------------------------------------------------- 번호 변경 함수의 재판정(Spring 판정을 거치지 않음)

	@Test
	void changePhoneFunctionRechecksRecentPasswordItself() throws Exception {
		String phone = newPhone();
		JsonNode session = otpLogin(phone, OtpPurpose.SIGN_IN);
		DbActor actor = new DbActor(UUID.fromString(session.path("authUserId").asString()),
				UUID.fromString(session.path("sessionId").asString()));
		// 인증번호 세션에는 비밀번호 확인 근거가 없다: 함수가 직접 GA003(REAUTH_REQUIRED)으로 거절한다
		assertThatThrownBy(() -> this.actorTransactions.asActor(actor, jdbc -> jdbc
			.sql("select private.auth_change_phone(:phone, :hash, now(), 5, 600)")
			.param("phone", normalized(newPhone()))
			.param("hash", randomBytes())
			.query(String.class)
			.single()))
			.isInstanceOfSatisfying(DataAccessException.class,
					e -> assertThat(this.translator.translate(e)).isEqualTo(ErrorCode.REAUTH_REQUIRED));
		// 가입 상태·탈퇴·기기 등록도 주체 설정값이 없으면 GA001
		for (String sql : new String[] { "select private.signup_status(now())",
				"select private.request_withdrawal(now(), 300)",
				"select private.register_device('t', 'ios', false, gen_random_uuid(), now())" }) {
			assertThatThrownBy(() -> this.actorTransactions.anonymous(jdbc -> jdbc.sql(sql).query(String.class).list()))
				.as(sql)
				.isInstanceOfSatisfying(DataAccessException.class,
						e -> assertThat(this.translator.translate(e)).isEqualTo(ErrorCode.SESSION_INVALID));
		}
	}

	// ---------------------------------------------------------------- 찾기: 제한 검사가 가입 완료 판정보다 먼저

	@Test
	void resetForIncompleteAccountIsJudgedOnlyAfterLimits() throws Exception {
		String phone = normalized(newPhone());
		registerWithPassword("0" + phone.substring(2), PASSWORD);
		Instant t = farFuture(4000);
		byte[] ip = randomBytes();
		try (Connection c = appConnection()) {
			// 계정은 있지만 가입 미완료: 제한 안에서는 not_registered(발송 안 함)
			assertThat(issueReset(c, phone, ip, t, 2)).isEqualTo("not_registered");
			assertThat(issueReset(c, normalized(newPhone()), ip, t.plusSeconds(61), 2)).isEqualTo("not_registered");
			// 같은 IP 상한(2)에 닿으면 가입 여부와 무관하게 rate_limited(제한 먼저)
			assertThat(issueReset(c, phone, ip, t.plusSeconds(122), 2)).isEqualTo("rate_limited");
		}
	}

	// ---------------------------------------------------------------- V2 이월 보완 (a): 오래된 예약 해제

	@Test
	void loginSuccessAlsoClearsStalePendingReservations() throws Exception {
		String phone = newPhone();
		JsonNode signup = registerWithPassword(phone, PASSWORD);
		UUID account = UUID.fromString(signup.path("authUserId").asString());
		String normalizedPhone = normalized(phone);
		Instant base = farFuture(4100);
		byte[] ip = randomBytes();
		try (Connection c = appConnection()) {
			UUID stale = beginLogin(c, normalizedPhone, ip, base);
			UUID recent = beginLogin(c, normalizedPhone, ip, base.plusSeconds(90));
			UUID attempt = beginLogin(c, normalizedPhone, ip, base.plusSeconds(120));
			try (PreparedStatement ps = c.prepareStatement("""
					select session_id from private.auth_open_password_session(?, ?, ?, ?, ?, 3600)""")) {
				ps.setObject(1, attempt);
				ps.setObject(2, account);
				ps.setObject(3, passwordChangedAt(account));
				ps.setBytes(4, randomBytes());
				ps.setObject(5, OffsetDateTime.ofInstant(base.plusSeconds(120), ZoneOffset.UTC));
				try (ResultSet rs = ps.executeQuery()) {
					assertThat(rs.next()).isTrue();
				}
			}
			// 판정 시각보다 1분 넘게 이른 pending 은 해제, 1분 안(비교 중일 수 있음)은 남겨 결과대로 센다
			assertThat(reservationState(stale)).isEqualTo("pending:true");
			assertThat(reservationState(recent)).isEqualTo("pending:false");
			assertThat(MemberFlowIntegrationTest.count("select count(*) from private.password_failures where id = ?",
					attempt)).isZero();
		}
	}

	@Test
	void passwordCheckSuccessAlsoClearsStalePendingReservations() throws Exception {
		String phone = newPhone();
		registerWithPassword(phone, PASSWORD);
		JsonNode login = login(phone, PASSWORD).data();
		UUID account = UUID.fromString(login.path("authUserId").asString());
		UUID session = UUID.fromString(login.path("sessionId").asString());
		Instant base = this.clock.instant().plus(Duration.ofDays(1)).truncatedTo(ChronoUnit.SECONDS);
		try (Connection c = appConnection()) {
			c.setAutoCommit(false);
			UUID stale = beginCheck(c, account, session, base);
			UUID recent = beginCheck(c, account, session, base.plusSeconds(90));
			UUID attempt = beginCheck(c, account, session, base.plusSeconds(120));
			actor(c, account, session);
			try (PreparedStatement ps = c.prepareStatement("select private.auth_mark_password_verified(?, ?, ?)")) {
				ps.setObject(1, attempt);
				ps.setObject(2, passwordChangedAt(account));
				ps.setObject(3, OffsetDateTime.ofInstant(base.plusSeconds(120), ZoneOffset.UTC));
				try (ResultSet rs = ps.executeQuery()) {
					rs.next();
					assertThat(rs.getObject(1)).isNotNull();
				}
			}
			c.commit();
			assertThat(reservationState(stale)).isEqualTo("pending:true");
			assertThat(reservationState(recent)).isEqualTo("pending:false");
		}
	}

	// ---------------------------------------------------------------- 도우미

	private static Instant farFuture(int days) {
		return Instant.now().plus(Duration.ofDays(days)).truncatedTo(ChronoUnit.SECONDS);
	}

	private String issueReset(Connection c, String phone, byte[] ip, Instant now, int ipMax) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement("""
				select result from private.auth_issue_otp(?, 'reset', ?, ?, ?, 180, 60, 3600, 1000, 3600, ?, 60, 100000,
				  1000, 100000)""")) {
			ps.setString(1, phone);
			ps.setBytes(2, randomBytes());
			ps.setBytes(3, ip);
			ps.setObject(4, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			ps.setInt(5, ipMax);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getString(1);
			}
		}
	}

	private static UUID beginLogin(Connection c, String phone, byte[] ip, Instant now) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement(
				"select result, attempt_id from private.auth_login_attempt_begin(?, ?, ?, 5, 900, 3600, 1000)")) {
			ps.setString(1, phone);
			ps.setBytes(2, ip);
			ps.setObject(3, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				assertThat(rs.getString(1)).isEqualTo("ok");
				return rs.getObject(2, UUID.class);
			}
		}
	}

	private static UUID beginCheck(Connection c, UUID account, UUID session, Instant now) throws SQLException {
		actor(c, account, session);
		try (PreparedStatement ps = c.prepareStatement(
				"select result, attempt_id from private.auth_password_check_begin(?, 5, 900)")) {
			ps.setObject(1, OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				assertThat(rs.getString(1)).isEqualTo("ok");
				UUID id = rs.getObject(2, UUID.class);
				c.commit();
				return id;
			}
		}
	}

	private static void actor(Connection c, UUID account, UUID session) throws SQLException {
		try (Statement s = c.createStatement()) {
			s.execute("select set_config('gym.actor_account_id', '" + account + "', true), "
					+ "set_config('gym.actor_session_id', '" + session + "', true)");
		}
	}

	private static OffsetDateTime passwordChangedAt(UUID account) throws SQLException {
		try (Connection d = deployConnection();
				PreparedStatement ps = d.prepareStatement("select password_changed_at from private.accounts where id = ?")) {
			ps.setObject(1, account);
			try (ResultSet rs = ps.executeQuery()) {
				rs.next();
				return rs.getObject(1, OffsetDateTime.class);
			}
		}
	}

	private static String reservationState(UUID id) throws Exception {
		return MemberFlowIntegrationTest.text(
				"select status || ':' || (cleared_at is not null) from private.password_failures where id = ?", id);
	}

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
