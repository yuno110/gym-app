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
			assertThat(flyway.migrate().migrationsExecuted).isOne();
			try (ResultSet rs = s.executeQuery("""
					select (select count(*) from private.admin_memberships where account_id=k.id),
					  (select count(*) from private.auth_sessions),
					  k.login_id, private.admin_enabled(k.id), a.revoked_at
					from private.accounts k join app.center_admins a on a.auth_user_id=k.id""")) {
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

}
