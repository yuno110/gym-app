package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import com.gymapp.GymPostgresContainer;

/** 같은 일회용 PostgreSQL 17의 별도 DB에서 V14 기존 회원을 두고 업그레이드한다. */
class FirstFlowUpgradeTest {

	private static final String USER = GymPostgresContainer.DEPLOY_USER;

	private static final String PASSWORD = GymPostgresContainer.DEPLOY_PASSWORD;

	@Test
	void migrationFromFourteenKeepsExistingMemberAndCanBeReapplied() throws Exception {
		String url = GymPostgresContainer.INSTANCE.getJdbcUrl();
		try (Connection c = DriverManager.getConnection(url, USER, PASSWORD); Statement s = c.createStatement()) {
			s.execute("create database first_flow_upgrade");
		}
		String upgrade = url.replace("/" + GymPostgresContainer.DATABASE, "/first_flow_upgrade");
		Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("14").load().migrate();
		try (Connection c = DriverManager.getConnection(upgrade, USER, PASSWORD); Statement s = c.createStatement()) {
			s.execute("""
					with account as (
					  insert into private.accounts(kind,phone) values ('member','821000000001') returning id,phone
					)
					insert into app.members(auth_user_id,phone,name,birth_date,gender)
					select id,phone,'기존 회원','2000-01-01','female' from account""");
			var flyway = Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").load();
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("16")
					.load().migrate().migrationsExecuted).isEqualTo(2);
			s.execute("""
					with legacy as (insert into private.accounts(kind,login_id) values('admin',' Legacy.Manager ') returning id),
					gym as (insert into app.centers(id,name,address,phone,opening_hours,description)
					  values(gen_random_uuid(),'기존 센터','서울','0212345678','09-21','기존') returning id)
					insert into app.center_admins(id,auth_user_id,center_id,granted_at)
					  select gen_random_uuid(),legacy.id,gym.id,now() from legacy,gym""");
			s.execute("""
					insert into private.auth_sessions(account_id,audience,last_active_at,expires_at)
					  select id,case kind when 'member' then 'member_app' else 'admin_web' end,now(),now()+interval '1 day'
					  from private.accounts""");
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("18")
					.load().migrate().migrationsExecuted).isEqualTo(2);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("19")
					.load().migrate().migrationsExecuted).isOne();
			s.execute("""
					with coach as (insert into private.accounts(kind,login_id) values ('admin','upgrade.coach') returning id)
					insert into private.admin_memberships(account_id,center_id,role,permissions,version)
					  select coach.id,c.id,'coach',array['member_read','booking_manage'],7 from coach,app.centers c""");
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("20")
					.load().migrate().migrationsExecuted).isOne();
			seedCenterHistory(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("21")
					.load().migrate().migrationsExecuted).isOne();
			checkCenterHistory(s);
			seedCenterActions(s);
			String before = v21Rows(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("22")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(v21Rows(s)).isEqualTo(before);
			checkCenterActions(s);
			seedReasonlessHeadReset(s);
			before = v21Rows(s);
			String actions = centerActions(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("23")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(v21Rows(s)).isEqualTo(before);
			assertThat(centerActions(s)).isEqualTo(actions);
			checkReasonlessHeadReset(s);
			seedUnissuedCenter(s);
			before = allRows(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("24")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allRows(s)).isEqualTo(before);
			checkIssuedSearch(s);
			seedPlatformActions(s);
			before = allRows(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("25")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(one(s, "select string_agg(distinct status||':'||status_version,',')||'/'||count(*) from app.centers"))
				.isEqualTo("active:1/2");
			assertThat(allRows(s)).isEqualTo(before);
			checkIssuedSearch(s);
			String everyColumn = allColumns(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("26")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkProfile(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("27")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkActivities(s);
			String events = one(s, "select string_agg(event_id::text,',' order by id) from private.staff_events");
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("28")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(one(s, "select string_agg(event_id::text,',' order by id) from private.staff_events")).isEqualTo(events);
			checkBasicReads(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("29")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkBasicReads(s);
			checkAttendance(s);
			String details = rosterAndDetails(s);
			assertThat(details).contains("cancel_review").contains("기존 회원");
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("30")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(rosterAndDetails(s)).isEqualTo(details);
			// 상한보다 긴 기존 값이 있어도 V31이 적용되고 행은 그대로다.
			s.execute("update app.classes set description=repeat('설',2500),instructor_name=repeat('강',80) where title='1'");
			s.execute("update app.class_types set name=repeat('종',80)||id");
			s.execute("update app.passes set name=repeat('권',150)");
			everyColumn = allColumns(s);
			details = rosterAndDetails(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("31")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(rosterAndDetails(s)).isEqualTo(details);
			checkClassChanges(s);
			seedHoldsAndBlankTitle(s);
			everyColumn = allColumns(s);
			details = rosterAndDetails(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("32")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(rosterAndDetails(s)).isEqualTo(details);
			checkProxyHold(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			seedUnread(s);
			everyColumn = allColumns(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("33")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(rosterAndDetails(s)).isEqualTo(details);
			checkAnnouncements(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("34")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(one(s, "select count(*) from app.class_templates")).isEqualTo("0");
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(rosterAndDetails(s)).isEqualTo(details);
			checkSettingsAndTemplates(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkAnnouncements(s);
			checkProxyHold(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkClassChanges(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkBasicReads(s);
			checkAttendance(s);
			everyColumn = allColumns(s);
			String old = seedAdminSessions(s);
			String accounts = accountRows(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("35")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(accountRows(s)).isEqualTo(accounts);
			checkAppAdminOtp(s, old);
			seedSecurityEvents(s);
			everyColumn = allColumns(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("36")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkOwnHistory(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			seedPhone(s);
			everyColumn = allColumns(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("37")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkPush(s);
			seedAnnouncement(s);
			everyColumn = allColumns(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("38")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkAnnouncementEdit(s);
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			checkPush(s);
			// 1년을 넘게 저장된 설정과 옛 문구의 알림이 있어도 V39가 적용되고 행은 그대로다.
			s.execute("update app.center_settings set open_before_min=1051200");
			everyColumn = allColumns(s);
			String owners = functionOwners(s);
			assertThat(Flyway.configure().dataSource(upgrade, USER, PASSWORD).schemas("flyway").target("39")
					.load().migrate().migrationsExecuted).isOne();
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(functionOwners(s)).isEqualTo(owners);
			checkPush(s);
			seedOldPhones(s);
			everyColumn = allColumns(s);
			owners = functionOwners(s);
			String rules = phoneRules(s);
			assertThat(flyway.migrate().migrationsExecuted).isOne();
			// 비교할 때 옛 번호의 82만 0으로 읽는다. 번호 밖의 값과 updated_at은 그대로다.
			assertThat(allColumns(s)).isEqualTo(everyColumn);
			assertThat(functionOwners(s)).isEqualTo(owners);
			assertThat(phoneRules(s)).isEqualTo(rules.replace("8210", "010"));
			checkDomesticPhones(s);
			checkPush(s);
			try (ResultSet rs = s.executeQuery("""
					select (select count(*) from private.admin_memberships where account_id=k.id),
					  (select count(*) from private.auth_sessions),
					  k.login_id, private.admin_enabled(k.id), a.revoked_at
					from private.accounts k join app.center_admins a on a.auth_user_id=k.id
					where k.login_id=' Legacy.Manager '""")) {
				assertThat(rs.next()).isTrue();
				assertThat(rs.getInt(1)).isZero();
				assertThat(rs.getInt(2)).isEqualTo(2);
				assertThat(rs.getString(3)).isEqualTo(" Legacy.Manager ");
				assertThat(rs.getBoolean(4)).isFalse();
				assertThat(rs.getObject(5)).isNull();
			}
			try (ResultSet rs = s.executeQuery("""
					select count(*) from private.admin_memberships where active and role='coach'
					  and version=7 and permissions=array['member_read','booking_manage']""")) {
				assertThat(rs.next()).isTrue();
				assertThat(rs.getInt(1)).isOne();
			}
			flyway.validate();
			assertThat(flyway.migrate().migrationsExecuted).isZero();
			try (ResultSet rs = s.executeQuery("select name, (select count(*) from api.app_versions) from app.members")) {
				assertThat(rs.next()).isTrue();
				assertThat(rs.getString(1)).isEqualTo("기존 회원");
				assertThat(rs.getInt(2)).isZero();
				assertThat(rs.next()).isFalse();
			}
		}
	}

	private static void seedCenterHistory(Statement s) throws Exception {
		s.execute("""
			insert into private.accounts(kind,login_id) values ('admin','upgrade.head'),('admin','upgrade.app');
			insert into private.app_admins(account_id,granted_at)
			  select id,now() from private.accounts where login_id='upgrade.app';
			insert into private.admin_memberships(account_id,center_id,role)
			  select k.id,c.id,'head' from private.accounts k,app.centers c where k.login_id='upgrade.head';
			insert into app.center_admins(center_id,auth_user_id,granted_at)
			  select center_id,account_id,now() from private.admin_memberships where role='head';
			insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_id,operation,target_id,version)
			  select now(),m.center_id,p.account_id,p.qualification_id,'issue_head',m.account_id,1
			    from private.app_admins p,private.admin_memberships m where m.role='head'
			  union all
			  select now(),m.center_id,a.auth_user_id,a.id,'replace_coach_permissions',m.account_id,m.version
			    from app.center_admins a join private.admin_memberships h on h.account_id=a.auth_user_id and h.role='head'
			    join private.admin_memberships m on m.center_id=h.center_id and m.role='coach';
			update private.app_admins set revoked_at=clock_timestamp();
			update private.app_admins set revoked_at=null;
			insert into app.join_requests(center_id,member_id,status,resolved_at,admin_id)
			  select a.center_id,n.id,'approved',now(),a.id from app.center_admins a
			    join private.admin_memberships h on h.account_id=a.auth_user_id and h.role='head' cross join app.members n;
			insert into app.center_members(center_id,member_id,status,approved_at,sort_order)
			  select center_id,member_id,'active',now(),1 from app.join_requests;
			insert into app.membership_links(center_id,request_id,center_member_id,admin_id,mode,linked_at)
			  select j.center_id,j.id,m.id,j.admin_id,'new',now() from app.join_requests j,app.center_members m;
			insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,
			    total_uses,remaining_uses,hold_days_limit,hold_days_left,hold_count_limit,holds_left)
			  select center_id,center_member_id,admin_id,'기존 권','count',current_date,current_date+7,5,5,0,0,0,0
			    from app.membership_links;
			insert into app.pass_ledger(center_id,pass_id,entry_no,kind,total_delta,uses_delta,cancels_delta,
			    hold_days_delta,holds_delta,new_end,actor_kind,admin_id,reason_code)
			  select center_id,id,1,'issue',5,5,0,0,0,ends_on,'admin',issued_by,'issue' from app.passes;
			insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
			  select 'admin',issued_by,'issue_pass',gen_random_uuid(),sha256('test'::bytea),'OK',id from app.passes;
			update app.center_admins set revoked_at=clock_timestamp() where id in (select issued_by from app.passes);
			""");
	}

	/** V21에서 남긴 직원·앱 관리자 이력과 앱 관리자 결과·참조. 재부여로 현재 자격 ID는 이미 바뀐 상태다. */
	private static void seedCenterActions(Statement s) throws Exception {
		s.execute("""
			insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
			  select gen_random_uuid(),a.center_id,'admin',a.auth_user_id,a.id,'revoke_pass',p.id,now()
			    from app.passes p join app.center_admins a on a.id=p.issued_by;
			with k as (insert into app.class_types(center_id,name) select id,'이전 종류' from app.centers returning id,center_id),
			e as (insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
			  select gen_random_uuid(),k.center_id,'app_admin',p.account_id,p.qualification_id,'create_class_type',k.id,now()
			    from k,private.app_admins p returning actor_id,operation,target_id)
			insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
			  select 'app_admin',actor_id,operation,gen_random_uuid(),sha256('app'::bytea),'OK',target_id from e;
			""");
	}

	private static final String AS_APP_ADMIN = """
			begin; set local role gym_app;
			select set_config('gym.actor_account_id','%s',true),set_config('gym.actor_session_id','%s',true)""";

	private static final String RESET = "00000000-0000-4000-8000-00000000b022";

	private static String one(Statement s, String query) throws Exception {
		try (ResultSet rs = s.executeQuery(query)) {
			assertThat(rs.next()).isTrue();
			return rs.getString(1);
		}
	}

	private static String appAdmin(Statement s) throws Exception {
		return one(s, "select id from private.accounts where login_id='upgrade.app'");
	}

	private static String headReset(Statement s) throws Exception {
		return "jsonb_build_object('accountId','" + one(s, "select id from private.accounts where login_id='upgrade.head'")
				+ "','expectedVersion',1)";
	}

	/** V22의 실제 함수로 사유 없는 reset_head를 실행하고, 사유가 있는 센터 업무 이력도 남긴다. */
	private static void seedReasonlessHeadReset(Statement s) throws Exception {
		s.execute("""
			insert into app.center_admins(center_id,auth_user_id,granted_at)
			  select center_id,account_id,now() from private.admin_memberships where role='head';
			insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,
			    reason,before_value,after_value)
			  select gen_random_uuid(),c.id,'app_admin',p.account_id,p.qualification_id,'admin_disconnect',m.id,now(),'이전 사유',
			    '{"status":"active"}','{"status":"disconnected"}' from app.centers c,private.app_admins p,app.center_members m;
			""");
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('"
				+ appAdmin(s) + "','admin_web',now(),now()+interval '1 day') returning id");
		String input = headReset(s);
		s.execute(AS_APP_ADMIN.formatted(appAdmin(s), session));
		assertThat(one(s, "select issued from private.staff_command(now(),'reset_head',null,'" + RESET + "'," + input
				+ ",'hash')")).isEqualTo("t");
		s.execute("commit");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** 과거 행에 사유를 지어내지 않고 X8만 옛 형식을 찾는다. 새 행에는 제약이 적용된다. */
	private static void checkReasonlessHeadReset(Statement s) throws Exception {
		assertThat(one(s, "select count(*) from private.staff_events where operation='reset_head' and actor_kind='app_admin' "
				+ "and version=2")).isEqualTo("1");
		assertThat(one(s, "select count(*) from private.staff_events where num_nonnulls(reason,before_value,after_value)>0"))
			.isEqualTo("0");
		assertThat(one(s, "select string_agg(conname||':'||convalidated,',' order by conname) from pg_constraint where conname in "
				+ "('staff_events_change_check','staff_events_head_reason_check')"))
			.isEqualTo("staff_events_change_check:true,staff_events_head_reason_check:false");
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('"
				+ appAdmin(s) + "','admin_web',now(),now()+interval '1 day') returning id");
		String input = headReset(s);
		s.execute(AS_APP_ADMIN.formatted(appAdmin(s), session));
		assertThat(one(s, "select private.staff_result(now(),'reset_head',null,'" + RESET + "'," + input + ")->>'state'"))
			.isEqualTo("DONE");
		s.execute("rollback");
		s.execute(AS_APP_ADMIN.formatted(appAdmin(s), session));
		assertThatThrownBy(() -> s.execute("select private.staff_command(now(),'reset_head',null,'" + RESET + "'," + input
				+ ",'hash')")).isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("GA002"));
		s.execute("rollback");
		assertThatThrownBy(() -> s.execute("""
				insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version)
				  select now(),center_id,actor_account_id,actor_kind,actor_id,operation,target_id,3 from private.staff_events
				  where operation='reset_head'"""))
			.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("23514"));
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** 최고 관리자 소속 행이 없는 기존 센터. V24부터 검색에서 빠지지만 자료는 그대로여야 한다. */
	private static void seedUnissuedCenter(Statement s) throws Exception {
		s.execute("""
			with gym as (insert into app.centers(id,name,address,phone,opening_hours,description)
			  values(gen_random_uuid(),'기존 미발급 센터','','','','') returning id),
			g as (insert into app.center_settings(center_id,open_before_min,book_before_min,cancel_before_min,remind_before_min,wait_capacity)
			  select id,1440,30,60,10,2 from gym)
			insert into app.center_members(center_id,member_id,status,approved_at,sort_order)
			  select gym.id,m.id,'active',now(),2 from gym,app.members m""");
	}

	/** V24의 센터 생성·수정 이력과 정지 전 대기·확정 예약. V25의 새 이력 제약도 이 행들을 받아야 한다. */
	private static void seedPlatformActions(Statement s) throws Exception {
		s.execute("""
			insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
			  select gen_random_uuid(),c.id,'app_admin',p.account_id,p.qualification_id,o,c.id,now()
			    from app.centers c,private.app_admins p,unnest(array['create_center','edit_center']) o;
			with l as (insert into app.classes(center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,
			    wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
			  select t.center_id,t.id,n::text,'','강사',now()+interval '1 day',now()+interval '25 hours',1,1,now()-interval '1 day',
			    now()+interval '20 hours',now()+interval '20 hours',now()+interval '20 hours',true
			  from app.class_types t,generate_series(1,2) n
			  where exists(select 1 from app.passes p where p.center_id=t.center_id) returning id,center_id,title)
			insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via,wait_no,waited_at)
			  select p.center_id,p.center_member_id,l.id,p.id,case l.title when '1' then 'confirmed' else 'waiting' end,
			    case l.title when '1' then now() end,case l.title when '1' then 'member' end,
			    case l.title when '2' then 1 end,case l.title when '2' then now() end
			  from app.passes p join l on l.center_id=p.center_id;
			""");
		assertThat(one(s, "select count(*) from app.bookings")).isEqualTo("2");
	}

	/** app·private 스키마의 모든 표에서 모든 행의 해시와 수. 이관이 자료를 고치지 않았는지 본다. V25가 더한 05의 두 열은 뺀다. */
	private static String allRows(Statement s) throws Exception {
		return rows(s, "-''status''-''status_version''");
	}

	/** V25의 두 열까지 모두 대조한다. V27이 더한 계정 이력의 event_id와 V32가 더한 원장의 취소 홀딩 열, V38이 더한 공지의 두 열만 뺀다. */
	private static String allColumns(Statement s) throws Exception {
		return rows(s, "");
	}

	private static String rows(Statement s, String centerColumns) throws Exception {
		StringBuilder union = new StringBuilder();
		try (ResultSet rs = s.executeQuery("""
				select format('select %L||(to_jsonb(x)%s)::text v from %s x',c.oid::regclass||':',
				  case when c.oid='app.centers'::regclass then '%s'
				    when c.oid='private.staff_events'::regclass then '-''event_id'''
				    when c.oid='private.auth_sessions'::regclass then '-''app_otp_at'''
				    when c.oid='app.pass_ledger'::regclass then '-''cancelled_hold_id'''
				    when c.oid=to_regclass('app.announcements') then '-''updated_at''-''deleted_at''' else '' end,c.oid::regclass) from pg_class c
				where c.relkind='r' and c.relnamespace in ('app'::regnamespace,'private'::regnamespace) order by c.oid"""
				.replace("then '%s'", "then '" + centerColumns + "'"))) {
			while (rs.next()) {
				union.append(union.isEmpty() ? "" : " union all ").append(rs.getString(1));
			}
		}
		return one(s, "select md5(string_agg(v,'|' order by v))||':'||count(*) from (select replace(v,'\"phone\": \"8210','\"phone\": \"010') v from ("
				+ union + ") y) z");
	}

	/** 발급된 기존 센터만 검색되고, 미발급 기존 센터의 회원은 내 센터에 그대로 남는다. */
	private static void checkIssuedSearch(Statement s) throws Exception {
		assertThat(one(s, "select string_agg(name||':'||private.head_issued(id),',' order by name collate \"C\") from app.centers"))
			.isEqualTo("기존 미발급 센터:false,기존 센터:true");
		String member = one(s, "select auth_user_id from app.members");
		String session = one(s, "select id from private.auth_sessions where account_id='" + member + "'");
		s.execute(AS_APP_ADMIN.formatted(member, session));
		assertThat(one(s, "select string_agg(e->>'name',',') from jsonb_array_elements(private.search_centers(now(),null)) e"))
			.isEqualTo("기존 센터");
		assertThat(one(s, "select private.list_my_centers(now())::text")).contains("기존 미발급 센터");
		s.execute("rollback");
	}

	/** V26 전부터 있던 회원도 X2로 본인 정보를 읽는다. */
	private static void checkProfile(Statement s) throws Exception {
		String member = one(s, "select auth_user_id from app.members");
		String session = one(s, "select id from private.auth_sessions where account_id='" + member + "'");
		s.execute(AS_APP_ADMIN.formatted(member, session));
		assertThat(one(s, "select concat_ws(',',name,birth_date,gender,phone) from private.get_profile(now())"))
			.isEqualTo("기존 회원,2000-01-01,female,821000000001");
		s.execute("rollback");
	}

	/** V27은 과거 계정 이력 모두에 사건 ID를 채우고, 사유가 없던 행에 사유를 지어내지 않는다. */
	private static void checkActivities(Statement s) throws Exception {
		assertThat(one(s, "select count(*)>0 and count(*)=count(distinct event_id) from private.staff_events")).isEqualTo("t");
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('"
				+ appAdmin(s) + "','admin_web',now(),now()+interval '1 day') returning id");
		String center = one(s, "select center_id from private.staff_events where operation='reset_head' and version=2");
		String stored = one(s, "select (select count(*) from private.staff_events where center_id='" + center
				+ "')+(select count(*) from private.center_actions where center_id='" + center + "')");
		String old = one(s, "select event_id from private.staff_events where operation='reset_head' and version=2");
		String reasoned = one(s, "select id from private.center_actions where reason='이전 사유' and center_id='" + center + "' limit 1");
		String span = "(now() at time zone 'Asia/Seoul')::date-60,(now() at time zone 'Asia/Seoul')::date+2";
		s.execute(AS_APP_ADMIN.formatted(appAdmin(s), session));
		assertThat(one(s, "select jsonb_array_length(private.list_activities(now(),'" + center + "'," + span + ",null))"))
			.isEqualTo(stored);
		assertThat(one(s, "select string_agg(k,',' order by k) from jsonb_object_keys(private.get_activity(now(),'" + center + "','"
				+ old + "')) k")).isEqualTo("actorRole,eventId,occurredAt,operation,targetId,targetLabel,targetType");
		assertThat(one(s, "select private.get_activity(now(),'" + center + "','" + reasoned + "')->>'reason'")).isEqualTo("이전 사유");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V28 전부터 있던 종류·회원·수업을 세 조회가 모두 읽는다. */
	private static void checkBasicReads(Statement s) throws Exception {
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('"
				+ appAdmin(s) + "','admin_web',now(),now()+interval '1 day') returning id");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		String kinds = one(s, "select count(*) from app.class_types where center_id='" + center + "'");
		s.execute(AS_APP_ADMIN.formatted(appAdmin(s), session));
		assertThat(one(s, "select jsonb_array_length(private.list_class_types(now(),'" + center + "'))")).isEqualTo(kinds);
		assertThat(one(s, "select concat_ws(',',e->>'name',e->>'phone',e->>'birthDate',e->>'status') from "
				+ "jsonb_array_elements(private.query_center_members(now(),'" + center + "',null,'0100000',null)) e"))
			.isEqualTo("기존 회원,821000000001,2000-01-01,active");
		assertThat(one(s, "select string_agg(concat_ws(',',e->>'title',e->>'confirmedCount',e->>'waitingCount'),' ' order by e->>'title') "
				+ "from jsonb_array_elements(private.list_center_classes(now(),'" + center + "',(now() at time zone 'Asia/Seoul')::date,"
				+ "(now() at time zone 'Asia/Seoul')::date+3,null)->'classes') e where e->>'confirmedCount'<>'0' or e->>'waitingCount'<>'0'"))
			.isEqualTo("1,1,0 2,0,1");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V29 전부터 있던 확정 예약에 출석을 넣고 고칠 수 있고, 오늘 현황도 그 자료를 센다. */
	private static void checkAttendance(Statement s) throws Exception {
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('"
				+ appAdmin(s) + "','admin_web',now(),now()+interval '30 days') returning id");
		String booking = one(s, "select b.id from app.bookings b join app.classes l on l.id=b.class_id where b.status='confirmed' "
				+ "and b.attendance is null and l.cancelled_at is null order by l.starts_at limit 1");
		String center = one(s, "select center_id from app.bookings where id='" + booking + "'");
		// 시작 시각을 요청 시각으로 준다. 세션은 그 시각에도 살아 있게 옮긴다.
		String account = appAdmin(s);
		String at = one(s, "select greatest(l.starts_at,now())::text from app.classes l join app.bookings b on b.class_id=l.id where b.id='" + booking + "'");
		s.execute("begin");
		s.execute("update private.auth_sessions set last_active_at='" + at + "' where id='" + session + "'");
		s.execute("set local role gym_app");
		s.execute("select set_config('gym.actor_account_id','" + account + "',true),set_config('gym.actor_session_id','" + session + "',true)");
		String call = "select private.call_command('" + at + "','set_attendance',gen_random_uuid(),'" + center + "','{\"booking_id\":\"" + booking
				+ "\",\"attendance\":\"%s\",\"expected_attendance\":%s}')";
		assertThat(one(s, call.formatted("present", "null"))).isEqualTo(booking);
		assertThat(one(s, call.replace("}')", ",\"reason\":\"정정\"}')").formatted("absent", "\"present\""))).isEqualTo(booking);
		assertThat(one(s, "select private.get_today_summary('" + at + "','" + center + "')->'attendance'->>'absent'")).isEqualTo("1");
		assertThat(one(s, "select private.count_join_requests('" + at + "','" + center + "')->>'count'")).isEqualTo("0");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V31 전부터 있던 수업을 고치고 정원을 바꾸고 폐강하면 기존 예약의 횟수가 돌아온다. */
	private static void checkClassChanges(Statement s) throws Exception {
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day') returning id");
		String booking = one(s, "select b.id from app.bookings b join app.classes l on l.id=b.class_id where l.title='1' and b.status='confirmed'");
		String found = one(s, "select concat_ws(',',b.class_id,b.center_id,coalesce(p.remaining_uses::text,'-')) from app.bookings b "
				+ "join app.passes p on p.id=b.pass_id where b.id='" + booking + "'");
		String lesson = found.split(",")[0];
		String call = "select private.call_command(now(),'%s',gen_random_uuid(),'" + found.split(",")[1] + "','{\"class_id\":\"" + lesson + "\"%s}')";
		// 준비한 예약은 원장 없이 넣은 것이라 되돌릴 거래 안에서 차감을 채운다.
		s.execute("begin");
		if (!found.endsWith("-")) {
			s.execute("insert into app.pass_ledger(center_id,pass_id,booking_id,entry_no,kind,total_delta,uses_delta,cancels_delta,"
					+ "hold_days_delta,holds_delta,actor_kind,reason_code) select center_id,pass_id,id,(select max(entry_no)+1 from app.pass_ledger g "
					+ "where g.pass_id=b.pass_id),'debit',0,-1,0,0,0,'member','debit' from app.bookings b where id='" + booking + "'");
			s.execute("update app.passes set remaining_uses=remaining_uses-1 where id=(select pass_id from app.bookings where id='" + booking + "')");
		}
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, call.formatted("update_class", ",\"title\":\"고친 제목\""))).isEqualTo(lesson);
		assertThat(one(s, call.formatted("change_capacity", ",\"capacity\":9,\"wait_capacity\":9"))).isEqualTo(lesson);
		assertThat(one(s, call.formatted("cancel_class",
				",\"expected_confirmed_count\":1,\"expected_waiting_count\":0,\"reason\":\"이관 확인\""))).isEqualTo(lesson);
		s.execute("reset role");
		assertThat(one(s, "select concat_ws(',',b.status,b.close_reason,length(l.description),p.remaining_uses-"
				+ (found.endsWith("-") ? "p.remaining_uses" : found.split(",")[2]) + ") from app.bookings b join app.classes l on l.id=b.class_id "
				+ "join app.passes p on p.id=b.pass_id where b.id='" + booking + "'"))
			.isEqualTo("cancelled,class_cancel,2500" + (found.endsWith("-") ? "" : ",0"));
		assertThat(one(s, "select count(*) from app.notifications where class_id='" + lesson
				+ "' and kind='class_cancelled' and body like '%고친 제목 수업이 폐강됐어요.'")).isEqualTo("1");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	private static final String BLANK = "00000000-0000-4000-8000-00000000b032";

	private static String blankClass(Statement s) throws Exception {
		return "'create_class','%s','" + one(s, "select id from app.centers where name='기존 센터'") + "',jsonb_build_object('class_type_id','"
				+ one(s, "select id from app.class_types where center_id=(select id from app.centers where name='기존 센터') order by id limit 1")
				+ "','title',' ','description','','instructor_name','','starts_at','2099-01-01T01:00:00Z','ends_at','2099-01-01T02:00:00Z',"
				+ "'capacity',3,'is_visible',false,'wait_capacity',null)";
	}

	/** V31에서 만든 빈 제목 수업과, 회원이 신청하고 앱 관리자가 취소한 홀딩. 원장의 새 외래 키가 이 행을 받아야 한다. */
	private static void seedHoldsAndBlankTitle(Statement s) throws Exception {
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day') returning id");
		s.execute("""
				insert into app.center_settings(center_id,open_before_min,book_before_min,cancel_before_min,remind_before_min,wait_capacity)
				  select id,1440,30,60,10,2 from app.centers where name='기존 센터';
				with p as (insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,hold_days_limit,hold_days_left,
				    hold_count_limit,holds_left)
				  select center_id,center_member_id,issued_by,'홀딩 권','unlimited',current_date,current_date+30,9,7,2,1 from app.passes
				  where name=repeat('권',150) returning *),
				h as (insert into app.pass_holds(center_id,pass_id,starts_on,requested_end,effective_end)
				  select center_id,id,current_date+5,current_date+6,current_date+6 from p returning *)
				insert into app.pass_ledger(center_id,pass_id,hold_id,entry_no,kind,total_delta,uses_delta,cancels_delta,hold_days_delta,holds_delta,
				    old_end,new_end,actor_kind,admin_id,reason_code)
				  select center_id,id,null::uuid,1,'issue',0,0,0,9,2,null::date,ends_on-2,'admin',issued_by,'issue' from p
				  union all select p.center_id,p.id,h.id,2,'hold',0,0,0,-2,-1,p.ends_on-2,p.ends_on,'member',null,'hold' from p,h""");
		String hold = one(s, "select id from app.pass_holds");
		String blank = blankClass(s).formatted(BLANK);
		String center = one(s, "select id from app.centers where name='기존 센터'");
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, "select private.call_command(now(),'admin_cancel_hold',gen_random_uuid(),'" + center + "','{\"hold_id\":\"" + hold
				+ "\"}')")).isEqualTo(hold);
		assertThat(one(s, "select private.call_command(now()," + blank + ")")).isNotNull();
		s.execute("commit");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V32 전에 있던 권에 대신 홀딩을 신청할 수 있고, 빈 제목으로 끝난 요청은 원래 결과를 준다. */
	private static void checkProxyHold(Statement s) throws Exception {
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day') returning id");
		String pass = one(s, "select id from app.passes where name='홀딩 권'");
		String days = one(s, "select current_date+1");
		String made = one(s, "select id from app.classes where title=' '");
		String known = blankClass(s).formatted(BLANK);
		String fresh = blankClass(s).formatted("00000000-0000-4000-8000-00000000b132");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, "select private.call_command(now()," + known + ")")).isEqualTo(made);
		assertThat(one(s, "select private.get_command_result(now(),'admin'," + known + ")->'result'->>'class_id'")).isEqualTo(made);
		String hold = one(s, "select private.call_command(now(),'admin_create_hold',gen_random_uuid(),'" + center + "','{\"pass_id\":\"" + pass
				+ "\",\"starts_on\":\"" + days + "\",\"requested_end\":\"" + days + "\"}')");
		s.execute("reset role");
		assertThat(one(s, "select concat_ws(',',ends_on-current_date,hold_days_left,holds_left) from app.passes where id='" + pass + "'"))
			.isEqualTo("29,8,1");
		assertThat(one(s, "select string_agg(kind||':'||(cancelled_hold_id is not null)||':'||(app_action_id is not null),',' order by entry_no) "
				+ "from app.pass_ledger where pass_id='" + pass + "'")).isEqualTo("issue:false:false,hold:false:false,hold_cancel:true:true,hold:false:true");
		assertThat(hold).isNotNull();
		s.execute("rollback");
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThatThrownBy(() -> s.execute("select private.call_command(now()," + fresh + ")"))
			.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("GA002"));
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V32까지 쌓인 알림. 읽음 열은 V4부터 있었지만 바꾸는 호출이 없었다. */
	private static void seedUnread(Statement s) throws Exception {
		s.execute("""
				insert into app.notifications(member_id,center_id,kind,event_key,title,body,registration_result)
				  select m.id,c.id,'registration','upgrade:'||n,'가입 거절','V33 전 알림','rejected'
				    from app.members m,app.centers c,generate_series(1,2) n where c.name='기존 센터'""");
	}

	/** V33 전에 있던 센터와 알림에 새 호출이 통한다. 모두 되돌린다. */
	private static void checkAnnouncements(Statement s) throws Exception {
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day') returning id");
		String member = one(s, "select auth_user_id from app.members");
		String phone = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + member
				+ "','member_app',now(),now()+interval '1 day') returning id");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		String active = one(s, "select count(*) from app.center_members where status='active' and center_id='" + center + "'");
		String first = one(s, "select id from app.notifications where event_key='upgrade:1'");
		s.execute(AS_APP_ADMIN.formatted(account, session));
		String made = one(s, "select private.call_command(now(),'publish_announcement',gen_random_uuid(),'" + center
				+ "','{\"title\":\"이관 뒤 공지\",\"body\":\"본문\",\"is_pinned\":true}')");
		assertThat(one(s, "select private.get_center_announcement(now(),'" + center + "','" + made + "')->>'title'")).isEqualTo("이관 뒤 공지");
		s.execute("reset role");
		assertThat(one(s, "select count(*) from app.notifications where announcement_id='" + made + "'")).isEqualTo(active);
		s.execute("rollback");
		s.execute(AS_APP_ADMIN.formatted(member, phone));
		assertThat(one(s, "select private.mark_read(now(),null,'" + first + "',gen_random_uuid())")).isEqualTo(first);
		s.execute("select private.mark_all_read(now(),null,gen_random_uuid())");
		s.execute("reset role");
		assertThat(one(s, "select count(*) from app.notifications where read_at is null and event_key like 'upgrade:%'")).isEqualTo("0");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id in ('" + session + "','" + phone + "')");
	}

	/** V34 전에 있던 센터, 설정, 수업 종류에 새 호출이 통하고 있던 수업은 그대로다. 모두 되돌린다. */
	private static void checkSettingsAndTemplates(Statement s) throws Exception {
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day') returning id");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		String kind = one(s, "select id from app.class_types where center_id='" + center + "' order by id limit 1");
		String old = one(s, "select md5(string_agg(to_jsonb(l)::text,'|' order by id)) from app.classes l");
		assertThat(old).isNotNull();
		String call = "select private.call_command(now(),'%s',gen_random_uuid(),'" + center + "','%s')";
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, call.formatted("update_center_settings",
				"{\"open_before_min\":777,\"book_before_min\":7,\"cancel_before_min\":8,\"remind_before_min\":9,\"wait_capacity\":0}")))
			.isEqualTo(center);
		assertThat(one(s, "select private.get_center_settings(now(),'" + center + "')->>'openBeforeMin'")).isEqualTo("777");
		String made = one(s, call.formatted("create_class_template", "{\"name\":\"이관 뒤\",\"class_type_id\":\"" + kind
				+ "\",\"title\":\"제목\",\"description\":\"\",\"instructor_name\":null,\"duration_minutes\":50,\"capacity\":1,"
				+ "\"wait_capacity\":null,\"is_visible\":true}"));
		assertThat(one(s, "select private.list_class_templates(now(),'" + center + "')->0->>'classTemplateId'")).isEqualTo(made);
		assertThat(one(s, call.formatted("delete_class_template", "{\"class_template_id\":\"" + made + "\"}"))).isEqualTo(made);
		s.execute("reset role");
		assertThat(one(s, "select md5(string_agg(to_jsonb(l)::text,'|' order by id)) from app.classes l")).isEqualTo(old);
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V35 전에 비밀번호만으로 연 앱 관리자 세션과 갱신 토큰. */
	private static String seedAdminSessions(Statement s) throws Exception {
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('"
				+ appAdmin(s) + "','admin_web',now(),now()+interval '1 day') returning id");
		s.execute("insert into private.auth_refresh_tokens(session_id,token_hash,expires_at) values ('" + session
				+ "',sha256('v34'::bytea),now()+interval '1 day')");
		return session;
	}

	private static String accountRows(Statement s) throws Exception {
		return one(s, "select md5(string_agg(v,'|' order by v)) from (select to_jsonb(k)::text v from private.accounts k "
				+ "union all select to_jsonb(p)::text from private.app_admins p "
				+ "union all select to_jsonb(m)::text from private.admin_memberships m) z");
	}

	/** 앱 관리자의 옛 세션만 끝난다. 계정·비밀번호·자격은 남고 다음 로그인은 등록 단계다. 직원과 회원의 세션은 그대로다. */
	private static void checkAppAdminOtp(Statement s, String old) throws Exception {
		assertThat(one(s, "select count(*) from private.auth_sessions where id='" + old + "'")).isEqualTo("0");
		assertThat(one(s, "select count(*) from private.auth_refresh_tokens where token_hash=sha256('v34'::bytea)")).isEqualTo("0");
		assertThat(one(s, "select count(*) from private.admin_otp")).isEqualTo("0");
		s.execute("begin");
		s.execute("update private.accounts set password_hash='hash',password_changed_at=now() where id='" + appAdmin(s) + "'");
		s.execute("set local role gym_app");
		String attempt = one(s, "select attempt from private.admin_begin('upgrade.app',sha256('ip'::bytea),false,now(),5,900,3600,20)");
		assertThat(one(s, "select stage||':'||(sid is null)||':'||(until_at=now()+interval '5 minutes') from private.admin_finish('"
				+ attempt + "','hash',false,sha256('r'::bytea),now(),2592000,sha256('b'::bytea),null,300)")).isEqualTo("enroll:true:true");
		s.execute("rollback");
	}

	/** V35의 로그인 기록. 동작마다 한 행이다. */
	private static void seedSecurityEvents(Statement s) throws Exception {
		s.execute("insert into private.admin_security_events(occurred_at,account_id,qualification_id,operation,outcome) "
				+ "select now(),'" + appAdmin(s) + "',gen_random_uuid(),o,'success' from unnest(array['login_password','otp_qr','otp_enroll',"
				+ "'login_otp','login_lock','replace_start','replace_confirm','replace_cancel','replace_lock','server_recover','server_reset_otp']) o");
	}

	/** V36 전의 로그인 기록이 그대로 보이고, 기존 센터의 업무는 활동 기록과 이어진다. 전의 센터 이력은 소급하지 않는다. */
	private static void checkOwnHistory(Statement s) throws Exception {
		assertThat(one(s, "select count(*) from private.app_admin_activities")).isEqualTo("0");
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at,app_otp_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day',now()) returning id");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		String list = "(now(),(now() at time zone 'Asia/Seoul')::date-1,(now() at time zone 'Asia/Seoul')::date+2,";
		String settings = "select private.call_command(now(),'update_center_settings',gen_random_uuid(),'" + center
				+ "','{\"open_before_min\":777,\"book_before_min\":7,\"cancel_before_min\":8,\"remind_before_min\":9,\"wait_capacity\":0}')";
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, "select jsonb_array_length(private.list_login_history" + list + "null,null))")).isEqualTo("11");
		// 활동 ID를 넘기지 않는 옛 서버의 변경은 그대로 되고 활동 기록만 없다.
		assertThat(one(s, settings)).isEqualTo(center);
		assertThat(one(s, "select private.list_app_activities" + list + "null,null,null)::text")).isEqualTo("[]");
		s.execute("select set_config('gym.activity_id',gen_random_uuid()::text,true)");
		assertThat(one(s, settings.replace("777", "778"))).isEqualTo(center);
		assertThat(one(s, "select private.list_app_activities" + list + "null,null,null)->0->>'operation'")).isEqualTo("update_center_settings");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** V30 전후에 같아야 하는 모든 수업의 명단(X6)과 모든 회원의 상세(X5). */
	private static String rosterAndDetails(Statement s) throws Exception {
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day') returning id");
		String calls = one(s, "select string_agg(q,' union all ' order by q) from (select format('select private.get_class_roster(now(),%L,%L)::text v',"
				+ "center_id,id) q from app.classes union all select format('select private.get_center_member(now(),%L,%L)::text',center_id,id) "
				+ "from app.center_members) z");
		s.execute(AS_APP_ADMIN.formatted(account, session));
		String found = one(s, "select string_agg(v,E'\n' order by v) from (" + calls + ") z(v)");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
		return found;
	}

	private static String centerActions(Statement s) throws Exception {
		return one(s, "select string_agg(to_jsonb(a)::text,'|' order by a.id) from private.center_actions a");
	}

	/** 이관 전후에 같아야 하는 기존 행. V22와 V23이 더한 세 열은 뺀다. */
	private static String v21Rows(Statement s) throws Exception {
		try (ResultSet rs = s.executeQuery("""
			select md5(string_agg(v,'|' order by v)) || ':' || count(*) from (
			  select (to_jsonb(a) - array['reason','before_value','after_value'])::text v from private.center_actions a
			  union all select to_jsonb(r)::text from app.command_results r
			  union all select to_jsonb(a)::text from app.center_admins a
			  union all select to_jsonb(p)::text from private.app_admins p
			  union all select (to_jsonb(e) - array['reason','before_value','after_value'])::text from private.staff_events e
			  union all select to_jsonb(j)::text from app.join_requests j
			  union all select to_jsonb(l)::text from app.membership_links l
			  union all select to_jsonb(p)::text from app.passes p
			  union all select to_jsonb(g)::text from app.pass_ledger g) z""")) {
			assertThat(rs.next()).isTrue();
			return rs.getString(1);
		}
	}

	private static void checkCenterActions(Statement s) throws Exception {
		try (ResultSet rs = s.executeQuery("""
			select count(*) filter(where actor_kind='admin'),count(*) filter(where actor_kind='app_admin'),
			  count(*) filter(where num_nonnulls(reason,before_value,after_value)>0) from private.center_actions""")) {
			assertThat(rs.next()).isTrue();
			assertThat(rs.getInt(1)).isOne();
			assertThat(rs.getInt(2)).isOne();
			assertThat(rs.getInt(3)).isZero();
		}
	}

	private static void checkCenterHistory(Statement s) throws Exception {
		try (ResultSet rs = s.executeQuery("""
			select count(*),(select count(*) from private.center_actions),(select count(*) from app.center_admins)
			  from app.join_requests j join app.membership_links l on l.request_id=j.id and l.admin_id=j.admin_id
			  join app.passes p on p.center_member_id=l.center_member_id and p.issued_by=j.admin_id
			  join app.pass_ledger g on g.pass_id=p.id and g.admin_id=p.issued_by and g.uses_delta=p.remaining_uses
			  join app.command_results r on r.actor_id=p.issued_by and r.result_ref=p.id and r.input_hash=sha256('test'::bytea)
			  join app.center_admins a on a.id=p.issued_by and a.revoked_at is not null
			  join private.staff_events h on h.target_id=a.auth_user_id and h.actor_kind='app_admin'
			  join private.app_admins q on q.account_id=h.actor_account_id and q.qualification_id<>h.actor_id
			  join private.staff_events e on e.actor_id=a.id and e.actor_kind='admin' and e.version=7
			where num_nonnulls(j.app_action_id,l.app_action_id,p.app_action_id,g.app_action_id)=0
			""")) {
			assertThat(rs.next()).isTrue();
			assertThat(rs.getInt(1)).isOne();
			assertThat(rs.getInt(2)).isZero();
			assertThat(rs.getInt(3)).isEqualTo(2);
		}
	}

	/** V37 전에 등록한 휴대폰. 이 회원에게는 이미 쌓인 알림이 있다. */
	private static void seedPhone(Statement s) throws Exception {
		s.execute("""
				insert into app.push_devices(member_id,session_id,token,platform,registered_at)
				select m.id,x.id,'ExponentPushToken[upgrade]','ios',now() from app.members m join private.auth_sessions x on x.account_id=m.auth_user_id
				 where exists(select 1 from app.notifications n where n.member_id=m.id) order by m.id limit 1""");
		assertThat(one(s, "select count(*)>0 from app.notifications n join app.push_devices d on d.member_id=n.member_id")).isEqualTo("t");
	}

	/** V39와 V40 전후에 모두 있는 함수의 소유자·실행 권한·보안 방식·설정. V39가 새로 만들거나 없앤 함수만 뺀다. */
	private static String functionOwners(Statement s) throws Exception {
		return one(s, """
				select string_agg(concat_ws(':',p.oid::regprocedure,p.proowner::regrole,p.proacl::text,p.prosecdef,p.proconfig::text,p.provolatile),
				    E'\n' order by p.oid::regprocedure::text)
				  from pg_proc p where p.pronamespace in ('core'::regnamespace,'private'::regnamespace) and p.proname not in
				    ('pass_change_body','particle','notice_day','fit_name','class_notice','pass_notice')""");
	}

	private static final List<String> PHONE_TABLES = List.of("private.accounts", "private.otp_challenges", "private.password_failures",
			"app.members", "app.member_snapshots");

	/** V39까지의 형식으로 저장된 번호. 진행 중인 인증번호, 로그인 실패, 탈퇴 회원의 사본을 더한다. */
	private static void seedOldPhones(Statement s) throws Exception {
		s.execute("""
				update private.accounts set password_hash='hash',password_changed_at=now() where phone='821000000001';
				insert into private.otp_challenges(phone,purpose,code_hash,sent_at,expires_at)
				  values ('821000000001','sign_in',decode(repeat('00',32),'hex'),now(),now()+interval '3 minutes');
				insert into private.password_failures(kind,phone,status,failed_at)
				  select 'login','821000000001','failed',now() from generate_series(1,4);
				insert into private.password_failures(kind,phone,status,failed_at) values ('login',null,'failed',now());
				with m as (insert into app.center_members(center_id,status,approved_at,withdrawn_at)
				    select id,'withdrawn',now(),now() from app.centers where name='기존 센터' returning id,center_id)
				insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
				  select center_id,id,'떠난 회원','821055553333','2000-01-01','female',now(),'withdrawal',1 from m""");
	}

	/** 번호가 있는 표의 제약·정책·색인과 번호 열의 권한. */
	private static String phoneRules(Statement s) throws Exception {
		String tables = "('" + String.join("'::regclass,'", PHONE_TABLES) + "'::regclass)";
		return one(s, "select string_agg(v,E'\n' order by v) from (select concat_ws(':',conrelid::regclass,conname,pg_get_constraintdef(oid)) v "
				+ "from pg_constraint where conrelid in " + tables + " union all select concat_ws(':',polrelid::regclass,polname,polcmd,"
				+ "polpermissive,polroles::regrole[],pg_get_expr(polqual,polrelid),pg_get_expr(polwithcheck,polrelid)) from pg_policy where polrelid in "
				+ tables + " union all select pg_get_indexdef(indexrelid) from pg_index where indrelid in " + tables
				+ " union all select concat_ws(':',attrelid::regclass,attnotnull,attacl::text) from pg_attribute where attname='phone' and attrelid in "
				+ tables + ") z");
	}

	/** V40 뒤에는 옛 번호가 없고 받지도 않으며, 바뀐 번호로 로그인·가입 여부·제한·회원 검색이 이어진다. */
	private static void checkDomesticPhones(Statement s) throws Exception {
		for (String table : PHONE_TABLES) {
			assertThat(one(s, "select count(phone)>0 and bool_and(phone ~ '^010[0-9]{8}$') from " + table)).as(table).isEqualTo("t");
			assertThatThrownBy(() -> s.execute("update " + table + " set phone='82'||substr(phone,2) where phone is not null"))
				.as(table).isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("23514"));
		}
		assertThat(one(s, "select count(*) from pg_proc where pronamespace in ('core'::regnamespace,'private'::regnamespace,"
				+ "'app'::regnamespace,'api'::regnamespace) and prosrc like '%8210%'")).isEqualTo("0");
		String hash = "decode(repeat('00',32),'hex')";
		s.execute("begin; set local role gym_app");
		assertThat(one(s, "select count(*) from private.auth_password_candidate('01000000001')")).isEqualTo("1");
		assertThat(one(s, "select registered from private.is_registered('01000000001'," + hash + "," + hash + ",now(),60,10,60,10,60,10,10,10)"))
			.isEqualTo("t");
		// 넷이던 실패에 하나를 더하면 잠긴다. 60초 안의 다시 받기도 막힌다.
		assertThat(one(s, "select result from private.auth_login_attempt_begin('01000000001',null,now(),5,900,3600,100)")).isEqualTo("ok");
		assertThat(one(s, "select result from private.auth_login_attempt_begin('01000000001',null,now(),5,900,3600,100)")).isEqualTo("locked");
		assertThat(one(s, "select result from private.auth_issue_otp('01000000001','sign_in'," + hash
				+ ",null,now(),180,60,3600,100,3600,100,60,100,100,100)")).isEqualTo("rate_limited");
		s.execute("rollback");
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at,app_otp_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day',now()) returning id");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, "select string_agg(concat_ws(',',e->>'name',e->>'phone',e->>'status'),' ') from jsonb_array_elements("
				+ "private.query_center_members(now(),'" + center + "',null,'0100000',null)) e")).isEqualTo("기존 회원,01000000001,active");
		String found = one(s, "select string_agg(concat_ws(',',e->>'centerMemberId',e->>'name',e->>'phone',e->>'status'),' ') from "
				+ "jsonb_array_elements(private.query_center_members(now(),'" + center + "',null,'0105555',null)) e");
		assertThat(found).endsWith(",떠난 회원,01055553333,withdrawn");
		assertThat(one(s, "select private.get_center_member(now(),'" + center + "','" + found.substring(0, 36) + "')->>'phone'"))
			.isEqualTo("01055553333");
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	private static final String OLD_NOTICE = "00000000-0000-4000-8000-00000000b038";

	/** V37까지 게시한 공지와 그 알림. */
	private static void seedAnnouncement(Statement s) throws Exception {
		s.execute("""
				insert into app.announcements(id,center_id,admin_id,title,body,is_pinned,published_at,created_at)
				  select '%s',c.id,a.id,'V38 전 공지','V38 전 본문',true,now()-interval '3 days',now()-interval '3 days'
				    from app.centers c join app.center_admins a on a.center_id=c.id where c.name='기존 센터' order by a.id limit 1;
				insert into app.notifications(member_id,center_id,kind,event_key,title,body,announcement_id)
				  select m.id,a.center_id,'announcement','upgrade:notice','새 공지',a.title,a.id from app.members m,app.announcements a where a.id='%s'"""
			.formatted(OLD_NOTICE, OLD_NOTICE));
		assertThat(one(s, "select count(*)>0 from app.notifications where announcement_id='" + OLD_NOTICE + "'")).isEqualTo("t");
	}

	/** 있던 공지와 알림이 그대로이고 새 수정·삭제가 통한다. 모두 되돌린다. */
	private static void checkAnnouncementEdit(Statement s) throws Exception {
		assertThat(one(s, "select bool_and(updated_at=created_at and deleted_at is null)::text||count(*) from app.announcements")).isEqualTo("true1");
		String account = appAdmin(s);
		String session = one(s, "insert into private.auth_sessions(account_id,audience,last_active_at,expires_at,app_otp_at) values ('" + account
				+ "','admin_web',now(),now()+interval '1 day',now()) returning id");
		String center = one(s, "select id from app.centers where name='기존 센터'");
		String told = "select string_agg(to_jsonb(n)::text,',' order by n.id) from app.notifications n where announcement_id='" + OLD_NOTICE + "'";
		String before = one(s, told);
		String run = "select private.call_command(now(),'%s',gen_random_uuid(),'" + center + "','%s')";
		s.execute(AS_APP_ADMIN.formatted(account, session));
		assertThat(one(s, run.formatted("update_announcement", "{\"announcement_id\":\"" + OLD_NOTICE
				+ "\",\"title\":\"고침\",\"body\":\"새 본문\",\"is_pinned\":false}"))).isEqualTo(OLD_NOTICE);
		assertThat(one(s, "select x->>'title'||(x->>'body')||(x->>'isPinned') from private.get_center_announcement(now(),'" + center + "','"
				+ OLD_NOTICE + "') x")).isEqualTo("고침새 본문false");
		assertThat(one(s, run.formatted("delete_announcement", "{\"announcement_id\":\"" + OLD_NOTICE + "\"}"))).isEqualTo(OLD_NOTICE);
		assertThat(one(s, "select private.list_center_announcements(now(),'" + center + "')")).isEqualTo("[]");
		s.execute("reset role");
		assertThat(one(s, "select num_nulls(title,body)::text||(deleted_at is not null) from app.announcements where id='" + OLD_NOTICE + "'"))
			.isEqualTo("2true");
		assertThat(one(s, told)).isEqualTo(before);
		s.execute("rollback");
		s.execute("delete from private.auth_sessions where id='" + session + "'");
	}

	/** 이미 쌓인 알림은 발송 대상이 되지 않고 새 알림만 된다. 기존 회원의 설정은 모두 켜짐이다. */
	private static void checkPush(Statement s) throws Exception {
		assertThat(one(s, "select count(*) from app.push_outbox")).isEqualTo("0");
		assertThat(one(s, "select count(*) from app.notification_preferences")).isEqualTo("0");
		assertThat(one(s, "select bool_and(push_enabled) from app.members")).isEqualTo("t");
		s.execute("begin");
		s.execute("select set_config('gym.push_enabled','true',true)");
		s.execute("insert into app.notifications(member_id,center_id,kind,event_key,title,body) select d.member_id,c.id,'disconnected','upgrade','제목','본문' "
				+ "from app.push_devices d,lateral(select id from app.centers limit 1) c");
		assertThat(one(s, "select count(*)||status from app.push_outbox group by status")).isEqualTo("1pending");
		assertThat(one(s, "select count(*) from private.due_push(now(),10)")).isEqualTo("1");
		s.execute("rollback");
		assertThat(one(s, "select count(*) from app.push_outbox")).isEqualTo("0");
	}

}
