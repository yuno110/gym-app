package com.gymapp.jobs;

import static com.gymapp.GymBackendApplication.SERVICE_TIME_ZONE;

import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

/**
 * S2·S3·S5. 후보 조회와 각 함수 호출이 독립된 자동 커밋 거래다. 발견 시각을 유지하고 DB가 잠금 뒤 재검사한다.
 * 실패한 대상은 다음 주기에 다시 선별한다. 작업 전체를 하나의 거래로 묶지 않는다.
 */
public class ScheduledJobs {

	private static final Logger LOG = LoggerFactory.getLogger(ScheduledJobs.class);

	private final Clock clock;
	private final Duration retention;
	private final Duration grace;
	private final JdbcClient jdbc;

	ScheduledJobs(Clock clock, Duration retention, Duration grace, JdbcClient jdbc) {
		this.clock = clock;
		this.retention = retention;
		this.grace = grace;
		this.jdbc = jdbc;
	}

	@Scheduled(cron = "${gym.jobs.expire-waits-cron:0 * * * * *}", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "expire_waits")
	public void expireWaits() {
		runCenters("expire_waits");
	}

	@Scheduled(cron = "*/30 * * * * *", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "remind_classes")
	public void remindClasses() {
		runCenters("remind_classes");
	}

	@Scheduled(cron = "0 0 10,13,16,19 * * *", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "remind_passes")
	public void remindPasses() {
		runCenters("remind_passes");
	}

	private void runCenters(String operation) {
		var now = OffsetDateTime.now(this.clock);
		var ids = this.jdbc.sql("select * from private.due_centers(?, ?)")
			.params(now, operation).query(UUID.class).list();
		runEach(operation, ids, id -> this.jdbc.sql("select private.call_system_command(?, ?, ?)")
			.params(now, operation, id).query(Integer.class).single());
	}

	@Scheduled(cron = "0 5 * * * *", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "prune_notifications")
	public void pruneNotifications() {
		// 한 번에 5,000건까지만 지운다. 거래를 나눠 함께 지우는 발송 대기를 오래 쥐지 않는다.
		var now = OffsetDateTime.now(this.clock);
		int deleted;
		do {
			deleted = this.jdbc.sql("select private.prune_notifications(?)")
				.param(now).query(Integer.class).single();
		}
		while (deleted > 0);
	}

	@Scheduled(cron = "0 10 * * * *", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "prune_auth")
	public void pruneAuth() {
		// 한 번에 만료 세션을 5,000개까지만 지운다. 거래를 나눠 회원의 기기를 오래 쥐지 않는다.
		var now = OffsetDateTime.now(this.clock);
		int deleted;
		do {
			deleted = this.jdbc.sql("select private.prune_auth(?, ?)")
				.params(now, this.retention.toSeconds()).query(Integer.class).single();
		}
		while (deleted > 0);
	}

	@Scheduled(cron = "0 15 * * * *", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "prune_command_results")
	public void pruneCommandResults() {
		var now = OffsetDateTime.now(this.clock);
		int deleted;
		do {
			deleted = this.jdbc.sql("select private.prune_command_results(?)")
				.param(now).query(Integer.class).single();
		}
		while (deleted == 1000);
	}

	@Scheduled(cron = "0 */10 * * * *", zone = SERVICE_TIME_ZONE)
	@SchedulerLock(name = "cleanup_incomplete")
	public void cleanupIncomplete() {
		var cutoff = OffsetDateTime.now(this.clock).minus(this.grace);
		var ids = this.jdbc.sql("select * from private.incomplete_accounts(?)")
			.param(cutoff).query(UUID.class).list();
		runEach("cleanup_incomplete", ids, id -> this.jdbc.sql("select private.cleanup_incomplete(?, ?)")
			.params(id, cutoff).query(Integer.class).single());
	}

	private static void runEach(String operation, List<UUID> ids, Consumer<UUID> run) {
		for (UUID id : ids) {
			try {
				run.accept(id);
			}
			catch (DataAccessException e) {
				// 계정·입력·DB 오류 본문을 로그에 남기지 않는다.
				LOG.warn("정기 작업 {} 대상 1건 실패, 다음 주기에 재검사 ({})", operation, e.getClass().getSimpleName());
			}
		}
	}

}
