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
			assertThat(flyway.migrate().migrationsExecuted).isEqualTo(2);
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
