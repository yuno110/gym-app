package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;

/** V37의 역할, 함수, 표 권한. 토큰은 준비 역할만, 제목과 본문은 수신·복구 역할만 읽는다. */
class PushDatabaseIntegrationTest extends PushSupport {

	private static final String ROLES = "'gym_push_create','gym_push_claim','gym_push_prepare','gym_push_finish','gym_push_read','gym_push_resume',"
			+ "'gym_push_stop'";

	@Test
	void tablesForceRowSecurityAndHaveNoDirectAccess() throws Exception {
		assertThat(count("select count(*) from pg_class where oid in ('app.push_outbox'::regclass,'app.notification_preferences'::regclass) "
				+ "and relrowsecurity and relforcerowsecurity and relowner='gym_deploy'::regrole")).isEqualTo(2);
		assertThat(count("select count(*) from pg_class c, aclexplode(c.relacl) a where c.oid in ('app.push_outbox'::regclass,"
				+ "'app.notification_preferences'::regclass) and (a.grantee=0 or a.grantee='gym_app'::regrole)")).isZero();
		assertThat(count("select count(*) from pg_attribute t, aclexplode(t.attacl) a where t.attrelid in ('app.push_outbox'::regclass,"
				+ "'app.notification_preferences'::regclass) and (a.grantee=0 or a.grantee='gym_app'::regrole)")).isZero();
	}

	@Test
	void rolesCannotLogInCreateOrBecomeOneAnother() throws Exception {
		assertThat(count("select count(*) from pg_roles r where rolname in (" + ROLES + ") and not (rolcanlogin or rolinherit or rolbypassrls "
				+ "or rolsuper or rolcreaterole or rolcreatedb) and not has_schema_privilege(r.oid,'private','CREATE') "
				+ "and not has_schema_privilege(r.oid,'app','CREATE') and not has_schema_privilege(r.oid,'core','USAGE')")).isEqualTo(7);
		assertThat(count("select count(*) from pg_auth_members m where m.roleid in (select oid from pg_roles where rolname in (" + ROLES
				+ ")) and (m.set_option or m.inherit_option)")).isZero();
		assertThat(count("select count(*) from pg_roles r where r.rolname in (" + ROLES + ",'gym_command_exec','gym_member_read','gym_member_write',"
				+ "'gym_result_read') and has_schema_privilege(r.oid,'private','CREATE')")).isZero();
	}

	@Test
	void functionsAreOwnedByTheirOwnRoleAndClosedToThePublic() throws Exception {
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||case when p.prosecdef then 'd' else 'i' end
				  ||case when has_function_privilege('gym_app',p.oid,'EXECUTE') then 'a' else '-' end,' ' order by p.proname collate "C")
				from pg_proc p where p.pronamespace='private'::regnamespace and (p.proname like '%push%' or p.proname like '%\\_receipt%')"""))
			.isEqualTo("claim_push:gym_push_claim:da claim_receipts:gym_push_finish:da close_push:gym_push_claim:da "
					+ "create_push_outbox:gym_push_create:d- due_push:gym_push_claim:da finish_push:gym_push_finish:da "
					+ "finish_receipt:gym_push_finish:da free_push_sessions:gym_push_stop:d- lock_push_devices:gym_push_stop:d- prepare_push:gym_push_prepare:da push_kinds:gym_deploy:i- "
					+ "push_preference_input:gym_deploy:i- push_receivable:gym_deploy:i- push_retry_delay:gym_deploy:i- "
					+ "read_push:gym_push_read:da resume_push:gym_push_resume:da set_push_preferences:gym_member_write:da "
					+ "skip_disconnected_push:gym_push_stop:d-");
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace,'core'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace='private'::regnamespace and (p.proname like '%push%'
				  or p.proname like '%\\_receipt%') and not coalesce(p.proconfig,'{}') @> array['search_path=""']""")).isZero();
	}

	/** 역할별로 읽고 쓸 수 있는 열. */
	private static String columns(String table, String privilege) throws Exception {
		return text("select coalesce(string_agg(r.rolname||'='||x.names,' ' order by r.rolname collate \"C\"),'') from pg_roles r, lateral("
				+ "select string_agg(t.attname,',' order by t.attname) names from pg_attribute t where t.attrelid=?::regclass and t.attnum>0 "
				+ "and has_column_privilege(r.oid,t.attrelid,t.attnum,?)) x where r.rolname in (" + ROLES + ") and x.names is not null", table,
				privilege);
	}

	@Test
	void eachStageReadsAndWritesOnlyItsColumns() throws Exception {
		assertThat(columns("app.push_devices", "SELECT")).isEqualTo("gym_push_create=id,member_id,session_id "
				+ "gym_push_finish=id,registered_at,session_id gym_push_prepare=id,member_id,platform,registered_at,session_id,token "
				+ "gym_push_read=id,member_id,registered_at,session_id gym_push_resume=id,member_id,registered_at,session_id "
				+ "gym_push_stop=id,member_id,session_id");
		assertThat(columns("app.push_devices", "UPDATE")).isEqualTo("gym_push_create=id gym_push_finish=id gym_push_prepare=id gym_push_stop=id");
		String content = "body,center_id,class_date,class_id,created_at,id,kind,member_id,announcement_id,pass_id,push_before,registration_result,title";
		String sorted = String.join(",", List.of(content.split(",")).stream().sorted().toList());
		assertThat(columns("app.notifications", "SELECT")).isEqualTo("gym_push_prepare=announcement_id,center_id,created_at,id,kind,member_id,push_before "
				+ "gym_push_read=" + sorted + " gym_push_resume=" + sorted + " gym_push_stop=center_id,id,kind,member_id");
		assertThat(columns("app.notifications", "UPDATE")).isEmpty();
		// V38: 지우지 않은 공지가 있는지만 본다.
		assertThat(columns("app.announcements", "SELECT")).isEqualTo("gym_push_prepare=id gym_push_read=id gym_push_resume=id");
		assertThat(columns("app.members", "SELECT")).isEqualTo("gym_push_create=id,push_enabled gym_push_prepare=auth_user_id,id,push_enabled "
				+ "gym_push_read=auth_user_id,id,push_enabled gym_push_resume=auth_user_id,id,push_enabled");
		assertThat(columns("app.push_outbox", "UPDATE")).isEqualTo("gym_push_claim=approved_attempt,attempts,last_error_code,lease_until,status "
				+ "gym_push_finish=available_at,last_error_code,lease_until,receipt_due_at,status,ticket_at,ticket_id,ticket_registered_at "
				+ "gym_push_prepare=approved_attempt,last_error_code,lease_until,status gym_push_stop=lease_until,status");
		assertThat(columns("app.push_outbox", "INSERT")).isEqualTo("gym_push_create=available_at,device_id,member_id,notification_id");
		assertThat(text("select string_agg(r.rolname,',') from pg_roles r where r.rolname in (" + ROLES
				+ ") and has_table_privilege(r.oid,'app.push_devices','DELETE')")).isEqualTo("gym_push_finish");
		assertThat(count("select count(*) from pg_roles r where r.rolname in (" + ROLES + ") and has_table_privilege(r.oid,'app.push_outbox','DELETE')"))
			.isZero();
	}

	/** 다시 만든 기존 함수의 소유자와 실행권은 그대로이고, 잠금용으로 더한 권한으로는 아무것도 고치지 못한다. */
	@Test
	void lockHelpersOnlyLockAndReplacedFunctionsKeepTheirOwners() throws Exception {
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||(select string_agg(a.grantee::regrole::text,',' order by a.grantee::regrole::text)
				  from aclexplode(p.proacl) a where a.grantee<>p.proowner),' ' order by p.proname) from pg_proc p where p.pronamespace='private'::regnamespace
				  and p.prosecdef and p.proname in ('auth_set_password','free_push_sessions','lock_account_sessions','lock_push_devices','prune_auth',
				    'prune_notifications','register_device','remove_device','request_withdrawal')"""))
			.isEqualTo("auth_set_password:gym_auth:gym_app free_push_sessions:gym_push_stop:gym_auth_prune "
					+ "lock_account_sessions:gym_auth:gym_withdrawal lock_push_devices:gym_push_stop:gym_auth,gym_device_write "
					+ "prune_auth:gym_auth_prune:gym_app prune_notifications:gym_notification_prune:gym_app register_device:gym_device_write:gym_app "
					+ "remove_device:gym_device_write:gym_auth request_withdrawal:gym_withdrawal:gym_app");
		for (String lock : List.of("gym_push_stop app.push_devices", "gym_notification_prune app.push_outbox",
				"gym_notification_prune app.notifications", "gym_auth_prune private.auth_sessions")) {
			String[] name = lock.split(" ");
			assertThat(text("select string_agg(a.attname,',') from pg_attribute a where a.attrelid=?::regclass and a.attnum>0 "
					+ "and has_column_privilege(?,a.attrelid,a.attnum,'UPDATE')", name[1], name[0])).as(lock).isEqualTo("id");
			assertThat(text("select string_agg(pg_get_expr(p.polwithcheck,p.polrelid),',') from pg_policy p where p.polrelid=?::regclass "
					+ "and p.polcmd='w' and ?::regrole=any(p.polroles)", name[1], name[0])).as(lock).isEqualTo("false");
		}
		assertThat(count("select count(*) from pg_roles r where r.rolname in ('gym_auth','gym_auth_prune','gym_device_write',"
				+ "'gym_notification_prune','gym_withdrawal') and has_schema_privilege(r.oid,'private','CREATE')")).isZero();
		assertThat(count("select count(*) from pg_auth_members m where m.roleid in (select oid from pg_roles where rolname in ('gym_auth',"
				+ "'gym_auth_prune','gym_device_write','gym_notification_prune','gym_withdrawal')) and (m.set_option or m.inherit_option)")).isZero();
	}

	@Test
	void constraintsRejectImpossibleStates() throws Exception {
		Gym gym = newGym("푸시 제약");
		var q = announce(gym, phone(registered(gym)), "제약");
		for (String change : List.of("status='sending'", "lease_until=now()", "approved_attempt=1", "attempts=-1", "status='done'",
				"ticket_id='a'", "status='sent',ticket_id='a'", "last_error_code='자세한 오류'")) {
			assertThat(org.assertj.core.api.Assertions.catchThrowableOfType(java.sql.SQLException.class,
					() -> sql("update app.push_outbox set " + change + " where id=?", q)).getSQLState()).as(change).isEqualTo("23514");
		}
		assertThat(state(q)).isEqualTo("pending:0:-");
	}

}
