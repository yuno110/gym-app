package com.gymapp.jobs;

import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.EnableScheduling;

import com.gymapp.auth.AuthProperties;

import jakarta.annotation.PreDestroy;
import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;
import net.javacrumbs.shedlock.spring.annotation.EnableSchedulerLock;
import net.javacrumbs.shedlock.support.KeepAliveLockProvider;

/** 06 서버 작업. 일반 요청과 같은 gym_app 풀에서 주체 없는 별도 거래로 호출한다. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "gym.jobs.enabled", havingValue = "true")
@EnableScheduling
@EnableSchedulerLock(defaultLockAtMostFor = "PT2M", defaultLockAtLeastFor = "PT10S")
class JobConfiguration {

	private final ScheduledExecutorService renewal = Executors.newSingleThreadScheduledExecutor();

	@Bean
	LockProvider jobLocks(JdbcTemplate template) {
		var jdbc = new JdbcTemplateLockProvider(JdbcTemplateLockProvider.Configuration.builder()
			.withJdbcTemplate(template)
			.withTableName("private.shedlock")
			.withLockedByValue(UUID.randomUUID().toString())
			.usingDbTime()
			.build());
		return new KeepAliveLockProvider(jdbc, this.renewal);
	}

	@PreDestroy
	void stopRenewal() {
		this.renewal.shutdownNow();
	}

	@Bean
	ScheduledJobs scheduledJobs(Clock clock, AuthProperties auth, JdbcTemplate template,
			@Value("${gym.jobs.statement-timeout}") Duration statementTimeout,
			@Value("${gym.jobs.auth-retention}") Duration retention,
			@Value("${gym.jobs.incomplete-grace}") Duration grace) {
		if (retention.compareTo(Duration.ofDays(7)) < 0
				|| retention.compareTo(auth.otp().ttl()) <= 0
				|| retention.compareTo(auth.otp().limits().phoneWindow()) <= 0
				|| retention.compareTo(auth.otp().limits().ipWindow()) <= 0
				|| retention.compareTo(auth.otp().limits().globalWindow()) <= 0
				|| retention.compareTo(auth.password().lockout().ipWindow()) <= 0
				|| retention.compareTo(auth.password().lockout().lockDuration()) <= 0
				|| grace.compareTo(auth.otp().ttl().plus(auth.recent().signupOtp())) <= 0
				|| grace.compareTo(Duration.ofHours(1)) < 0) {
			throw new IllegalArgumentException("인증 기록 보관 기간 또는 미완료 계정 유예가 너무 짧습니다.");
		}
		// 작업의 문장에만 시간 제한을 건다. 넘은 문장은 되돌려지고 다음 주기에 다시 한다. 0은 제한 없음이라 받지 않는다.
		if (statementTimeout.toSeconds() < 1) {
			throw new IllegalArgumentException("gym.jobs.statement-timeout은 1초 이상이어야 합니다.");
		}
		JdbcTemplate limited = new JdbcTemplate(template.getDataSource());
		limited.setQueryTimeout((int) statementTimeout.toSeconds());
		return new ScheduledJobs(clock, retention, grace, JdbcClient.create(limited));
	}

}
