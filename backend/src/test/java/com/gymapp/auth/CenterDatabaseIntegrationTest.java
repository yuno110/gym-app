package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;

import org.junit.jupiter.api.Test;

/**
 * V4 의 DB 보안 기준(06 배포 기준 1~4): 표 소유·RLS, 새 소유자 역할 속성, 진입 함수의 정의자·search_path·EXECUTE 대상,
 * gym_app 의 표 직접 권한 없음, 실행 통로 내부 함수의 직접 호출 차단을 확인한다.
 */
class CenterDatabaseIntegrationTest extends CenterIntegrationTestSupport {

	private static final String NEW_TABLES = "'app.centers','app.center_admins','app.center_settings','app.join_requests',"
			+ "'app.center_consents','app.center_members','app.member_snapshots','app.membership_links',"
			+ "'app.notifications','private.pending_commands'";

	@Test
	void newTablesAreOwnedByDeployWithForcedRlsAndNoAppPrivileges() throws Exception {
		try (Connection c = deployConnection()) {
			assertThat(query(c, "select string_agg(c.oid::regclass::text || ':' || pg_get_userbyid(c.relowner) || ':' "
					+ "|| c.relrowsecurity || c.relforcerowsecurity, ',' order by c.oid::regclass::text collate \"C\") from pg_class c "
					+ "where c.oid in (" + regclasses() + ")"))
				.isEqualTo("app.center_admins:gym_deploy:truetrue,app.center_consents:gym_deploy:truetrue,"
						+ "app.center_members:gym_deploy:truetrue,app.center_settings:gym_deploy:truetrue,"
						+ "app.centers:gym_deploy:truetrue,app.join_requests:gym_deploy:truetrue,"
						+ "app.member_snapshots:gym_deploy:truetrue,app.membership_links:gym_deploy:truetrue,"
						+ "app.notifications:gym_deploy:truetrue,private.pending_commands:gym_deploy:truetrue");
			// gym_app·PUBLIC 은 새 표에 어떤 권한도 없다
			assertThat(query(c, "select count(*) from (select unnest(array[" + NEW_TABLES + "]) t) x, "
					+ "unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p "
					+ "where has_table_privilege('gym_app', x.t, p) or has_any_column_privilege('gym_app', x.t, 'SELECT')"))
				.isEqualTo("0");
			assertThat(query(c, "select count(*) from information_schema.role_table_grants where grantee = 'PUBLIC' "
					+ "and table_schema in ('app', 'private', 'core')")).isEqualTo("0");
			// PUBLIC 정책 없음. gym_app 정책은 private.shedlock에만 허용.
			assertThat(query(c, "select count(*) from pg_policies where schemaname in ('app', 'private') "
					+ "and (roles @> array['public']::name[] or (roles @> array['gym_app']::name[] "
					+ "and (schemaname, tablename) <> ('private','shedlock')))")).isEqualTo("0");
		}
	}

	@Test
	void newOwnerRolesAndEntryFunctionsFollowSecurityBaseline() throws Exception {
		try (Connection c = deployConnection()) {
			assertThat(query(c, "select string_agg(rolname || ':' || rolcanlogin || rolinherit || rolbypassrls || rolsuper "
					+ "|| has_schema_privilege(rolname, 'private', 'CREATE') || has_schema_privilege(rolname, 'core', 'CREATE'), "
					+ "',' order by rolname) from pg_roles where rolname in ('gym_actor_check', 'gym_center_provision', "
					+ "'gym_admin_grant', 'gym_op_center', 'gym_op_admin', 'gym_member_read', 'gym_admin_read', 'gym_link_read', "
					+ "'gym_order_read', 'gym_notify', 'gym_center_order', 'gym_command_entry', 'gym_command_accept', "
					+ "'gym_command_exec')"))
				.isEqualTo(String.join(",", "gym_actor_check:falsefalsefalsefalsefalsefalse",
						"gym_admin_grant:falsefalsefalsefalsefalsefalse", "gym_admin_read:falsefalsefalsefalsefalsefalse",
						"gym_center_order:falsefalsefalsefalsefalsefalse",
						"gym_center_provision:falsefalsefalsefalsefalsefalse",
						"gym_command_accept:falsefalsefalsefalsefalsefalse",
						"gym_command_entry:falsefalsefalsefalsefalsefalse", "gym_command_exec:falsefalsefalsefalsefalsefalse",
						"gym_link_read:falsefalsefalsefalsefalsefalse", "gym_member_read:falsefalsefalsefalsefalsefalse",
						"gym_notify:falsefalsefalsefalsefalsefalse", "gym_op_admin:falsefalsefalsefalsefalsefalse",
						"gym_op_center:falsefalsefalsefalsefalsefalse", "gym_order_read:falsefalsefalsefalsefalsefalse"));
			// 배포 계정의 새 역할 멤버십은 평소 SET FALSE
			assertThat(query(c, "select count(*) from pg_auth_members m join pg_roles r on r.oid = m.roleid "
					+ "where m.member = (select oid from pg_roles where rolname = current_user) and r.rolname like 'gym\\_%' "
					+ "and (m.set_option or m.inherit_option)")).isEqualTo("0");
			// gym_app 이 부를 수 있는 V4 함수는 진입점뿐이다
			assertThat(query(c, "select string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text) "
					+ "from pg_proc p where p.pronamespace in ('private'::regnamespace, 'core'::regnamespace) "
					+ "and has_function_privilege('gym_app', p.oid, 'EXECUTE') and p.proname in ('call_command', "
					+ "'accept_command', 'run_command', 'check_actor', 'search_centers', 'list_my_centers', 'reorder_centers', "
					+ "'list_join_requests', 'list_link_candidates', 'get_approved_link', 'max_active_order', 'notify', "
					+ "'provision_center', 'edit_center', 'grant_admin', 'revoke_admin', 'link_review', 'request_join', "
					+ "'approve_join', 'reject_join', 'erase_join', 'command_arguments')"))
				.isEqualTo("private.call_command(timestamp with time zone,text,uuid,uuid,jsonb),"
						+ "private.get_approved_link(timestamp with time zone,uuid,uuid),"
						+ "private.list_join_requests(timestamp with time zone,uuid),"
						+ "private.list_link_candidates(timestamp with time zone,uuid,uuid),"
						+ "private.list_my_centers(timestamp with time zone),"
						+ "private.reorder_centers(timestamp with time zone,uuid[],uuid),"
						+ "private.search_centers(timestamp with time zone,text)");
			// 정의자 함수는 모두 빈 search_path 이고 전용 소유자다(gym_deploy·슈퍼유저 소유 정의자 없음)
			assertThat(query(c, "select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace, "
					+ "'core'::regnamespace) and p.prosecdef and not coalesce(p.proconfig @> array['search_path=\"\"'], false)"))
				.isEqualTo("0");
			assertThat(query(c, "select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace, "
					+ "'core'::regnamespace) and p.prosecdef and pg_get_userbyid(p.proowner) in ('gym_deploy', 'postgres')"))
				.isEqualTo("0");
			assertThat(query(c, "select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace, "
					+ "'core'::regnamespace) and has_function_privilege('public', p.oid, 'EXECUTE')")).isEqualTo("0");
		}
	}

	@Test
	void appRoleCannotReachTablesOrInternalCommandFunctions() throws Exception {
		try (Connection c = appConnection()) {
			assertThat(sqlStateOf(c, "select count(*) from app.centers")).isEqualTo("42501");
			assertThat(sqlStateOf(c, "select count(*) from private.pending_commands")).isEqualTo("42501");
			assertThat(sqlStateOf(c, "select private.run_command(gen_random_uuid())")).isEqualTo("42501");
			assertThat(sqlStateOf(c, "select private.accept_command(now(), 'request_join', gen_random_uuid(), "
					+ "gen_random_uuid(), '{}')")).isEqualTo("42501");
			assertThat(sqlStateOf(c, "select private.check_actor(now(), 'member', null)")).isEqualTo("42501");
			assertThat(sqlStateOf(c, "select private.provision_center(gen_random_uuid(), 'x', 'a', 'p', 'h', 'd', 100, 60, "
					+ "120, 60, 5)")).isEqualTo("42501");
			assertThat(sqlStateOf(c, "select private.grant_admin(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())"))
				.isEqualTo("42501");
			// 주체 설정값이 없으면 진입점도 SESSION_INVALID(GA001)
			assertThat(sqlStateOf(c, "select private.search_centers(now(), null)")).isEqualTo("GA001");
			assertThat(sqlStateOf(c, "select private.call_command(now(), 'request_join', gen_random_uuid(), "
					+ "gen_random_uuid(), '{}')")).isEqualTo("GA001");
		}
		// 접수 소유자만 가진 역할로도 인계 값 없이 run_command 를 부를 수 없다(위조 Q·인계 없음은 42501)
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("grant gym_command_entry to current_user with inherit false, set true");
				s.execute("set local role gym_command_entry");
			}
			assertThat(sqlStateOf(c, "select private.run_command(gen_random_uuid())")).isEqualTo("42501");
			UUID q = UUID.randomUUID();
			try (Statement s = c.createStatement()) {
				s.execute("select set_config('gym.command_handoff', '" + q + "', true)");
			}
			assertThat(sqlStateOf(c, "select private.run_command('" + q + "')")).isEqualTo("42501");
			c.rollback();
			try (Statement s = c.createStatement()) {
				s.execute("grant gym_command_entry to current_user with inherit false, set false");
			}
			c.commit();
		}
	}

	@Test
	void unknownOperationsAndArgumentShapesAreInvalidInput() throws Exception {
		UUID center = provisionCenter("인자검사-" + UUID.randomUUID());
		String token = newMemberToken();
		// 07 경로 밖 동작·키는 Spring 에서 막히지만 DB 도 정규화에서 GA002 로 막는다
		TokenService.AccessClaims claims = this.tokens.verify(token, TokenService.AUDIENCE_MEMBER).orElseThrow();
		UUID account = claims.accountId();
		UUID session = claims.sessionId();
		try (Connection c = appConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("select set_config('gym.actor_account_id', '" + account + "', true), "
						+ "set_config('gym.actor_session_id', '" + session + "', true)");
			}
			String now = "'" + odt(this.clock.instant()) + "'::timestamptz";
			// 회원 세션으로 관리자 동작: 세션 대상(admin_web)이 달라 SESSION_INVALID
			assertThat(sqlStateOf(c, "select private.call_command(" + now + ", 'approve_join', gen_random_uuid(), '"
					+ center + "', '{}')")).isEqualTo("GA001");
			assertThat(sqlStateOf(c, "select private.call_command(" + now + ", 'drop_everything', gen_random_uuid(), '"
					+ center + "', '{}')")).isEqualTo("GA002");
			assertThat(sqlStateOf(c, "select private.call_command(" + now + ", 'request_join', gen_random_uuid(), '"
					+ center + "', '{\"term_id\": \"" + TERM_CENTER_SHARE + "\", \"extra\": 1}')")).isEqualTo("GA002");
			assertThat(sqlStateOf(c, "select private.call_command(" + now + ", 'request_join', gen_random_uuid(), '"
					+ center + "', '{\"term_id\": \"not-a-uuid\"}')")).isEqualTo("GA002");
			assertThat(sqlStateOf(c, "select private.call_command(" + now + ", 'cancel_join', gen_random_uuid(), '"
					+ center + "', '[]')")).isEqualTo("GA002");
			c.rollback();
		}
	}

	@Test
	void notifyRequiresTheDecidedJoinRequestAsItsSource() throws Exception {
		UUID center = provisionCenter("알림원인-" + UUID.randomUUID());
		Admin admin = newAdmin(center);
		String token = newMemberToken();
		UUID j = join(token, center);
		assertThat(reject(admin, center, j, UUID.randomUUID()).status()).isEqualTo(200);
		UUID member = UUID.fromString(text("select member_id::text from app.join_requests where id = ?", j));
		// 실행 통로 안처럼 같은 거래에 C 의 26 행을 두고 core.notify 소유 경로(gym_command_exec)로 직접 부른다
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			exec(c, "insert into private.pending_commands (received_at, center_id, actor_kind, operation, request_id, "
					+ "arguments) values (now(), ?, 'system', 'notify_probe', gen_random_uuid(), '{}')", center);
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_command_exec");
			}
			// 같은 C·N 의 rejected 신청이 있어도 원인 id 가 그 J 가 아니면 만들지 않는다(22023)
			assertThat(sqlStateOf(c, "select core.notify('" + center + "', '" + member + "', 'registration', "
					+ "gen_random_uuid(), 'rejected')")).isEqualTo("22023");
			// 원래 원인이면 같은 사건 키의 기존 알림 id 를 돌려준다
			assertThat(query(c, "select core.notify('" + center + "', '" + member + "', 'registration', '" + j
					+ "', 'rejected') is not null")).isEqualTo("t");
			c.rollback();
		}
		assertThat(count("select count(*) from app.notifications where member_id = ?", member)).isEqualTo(1);
	}

	private static String regclasses() {
		return NEW_TABLES.replace("',", "'::regclass,") + "::regclass";
	}

	private static String query(Connection c, String sql) throws SQLException {
		try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
			assertThat(rs.next()).isTrue();
			return rs.getString(1);
		}
	}

	private static String sqlStateOf(Connection c, String sql) throws SQLException {
		boolean auto = c.getAutoCommit();
		try (Statement s = c.createStatement()) {
			if (!auto) {
				s.execute("savepoint probe");
			}
			try {
				s.execute(sql);
				if (!auto) {
					s.execute("release savepoint probe");
				}
				return "00000";
			}
			catch (SQLException ex) {
				if (!auto) {
					s.execute("rollback to savepoint probe");
				}
				return ex.getSQLState();
			}
		}
	}

}
