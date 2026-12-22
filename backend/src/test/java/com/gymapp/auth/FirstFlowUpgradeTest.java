package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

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
			assertThat(flyway.migrate().migrationsExecuted).isOne();
			assertThat(v21Rows(s)).isEqualTo(before);
			checkCenterActions(s);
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

	/** 이관 전후에 같아야 하는 기존 행. V22가 더한 세 열은 뺀다. */
	private static String v21Rows(Statement s) throws Exception {
		try (ResultSet rs = s.executeQuery("""
			select md5(string_agg(v,'|' order by v)) || ':' || count(*) from (
			  select (to_jsonb(a) - array['reason','before_value','after_value'])::text v from private.center_actions a
			  union all select to_jsonb(r)::text from app.command_results r
			  union all select to_jsonb(a)::text from app.center_admins a
			  union all select to_jsonb(p)::text from private.app_admins p
			  union all select to_jsonb(e)::text from private.staff_events e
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

}
