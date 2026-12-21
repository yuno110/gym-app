package com.gymapp.auth;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import com.gymapp.GymPostgresContainer;

/** PostgreSQL과 작업자가 주고받는 실제 로그인·함수 경계. 시드와 결과 확인에만 배포 계정을 쓴다. */
abstract class ScheduledJobIntegrationSupport extends BookingIntegrationTestSupport {

	static JdbcTemplate connection(String user, String password) {
		return new JdbcTemplate(new DriverManagerDataSource(GymPostgresContainer.INSTANCE.getJdbcUrl(), user, password));
	}

	final JdbcTemplate seed = connection(GymPostgresContainer.DEPLOY_USER, GymPostgresContainer.DEPLOY_PASSWORD);
	@Autowired
	JdbcTemplate app;

	final OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.SECONDS).minusSeconds(1);

	int run(Gym gym, String job, OffsetDateTime at) {
		return this.app.queryForObject("select private.call_system_command(?, ?, ?)", Integer.class, at, job, gym.center());
	}

	boolean due(Gym gym, String job, OffsetDateTime at) {
		return this.app.queryForList("select * from private.due_centers(?, ?)", UUID.class, at, job).contains(gym.center());
	}

}
