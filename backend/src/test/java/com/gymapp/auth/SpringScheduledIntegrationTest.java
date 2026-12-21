package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;

import com.gymapp.jobs.ScheduledJobs;

import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;

/** 실제 Spring 예약 등록과 기동. 같은 PostgreSQL을 쓰는 두 번째 인스턴스가 점유 중인 작업은 건너뛴다. */
@TestPropertySource(properties = { "gym.jobs.enabled=true", "gym.jobs.expire-waits-cron=* * * * * *" })
@DirtiesContext
class SpringScheduledIntegrationTest extends ScheduledJobIntegrationSupport {

	@Autowired
	ScheduledJobs jobs;

	@Autowired
	ScheduledAnnotationBeanPostProcessor scheduler;

	@Test
	void springFiresAndHonorsAnIndependentShedLock() throws Exception {
		assertThat(this.scheduler.getScheduledTasks()).hasSize(7);
		Gym gym = newGym("스케줄");
		Member a = registered(gym);
		Member b = registered(gym);
		UUID lesson = newClass(gym, Duration.ofHours(3), 1, 1);
		bookOk(a, lesson, newPass(gym, a, 1, null));
		UUID waiting = waitOk(b, lesson, newPass(gym, b, 2, null));

		var other = new JdbcTemplateLockProvider(JdbcTemplateLockProvider.Configuration.builder()
			.withJdbcTemplate(this.app)
			.withTableName("private.shedlock").withLockedByValue("other").usingDbTime().build());
		// 보관 작업 한 개를 별도 인스턴스가 점유한 상태에서 프록시를 거친 실행도 차단되는지 본다.
		var config = new LockConfiguration(Instant.now(), "prune_notifications", Duration.ofMinutes(1), Duration.ZERO);
		var held = other.lock(config);
		Instant until = Instant.now().plusSeconds(15);
		while (held.isEmpty() && Instant.now().isBefore(until)) {
			Thread.sleep(100);
			held = other.lock(config);
		}
		var lock = held.orElseThrow();
		try {
			this.seed.update("""
					insert into app.notifications(member_id,center_id,kind,event_key,title,body,created_at)
					select member_id,center_id,'disconnected',gen_random_uuid()::text,'시험','시험',?
					  from app.center_members where id=?""", this.now.minusDays(31), a.centerMemberId());
			this.jobs.pruneNotifications();
			assertThat(notifications(gym.center(), "disconnected")).isOne();
			assertThat(text("select locked_by from private.shedlock where name = 'prune_notifications'")).isEqualTo("other");
		}
		finally {
			lock.unlock();
		}
		this.jobs.pruneNotifications();
		assertThat(notifications(gym.center(), "disconnected")).isZero();
		assertThat(text("select locked_by from private.shedlock where name = 'prune_notifications'")).isNotEqualTo("other");

		this.clock.advance(Duration.ofHours(1));
		// expireWaits는 직접 호출하지 않는다. 1초 시험 cron과 기본 최소 점유 10초를 모두 고려한다.
		Instant limit = Instant.now().plusSeconds(20);
		while ("waiting".equals(bookingStatus(waiting)) && Instant.now().isBefore(limit)) {
			Thread.sleep(100);
		}
		assertThat(bookingStatus(waiting)).isEqualTo("expired");
		assertThat(notifications(gym.center(), "wait_ended")).isEqualTo(1);
		assertThat(count("select count(*) from private.shedlock where name = 'expire_waits'")).isEqualTo(1);
		assertInvariants(gym.center());
	}

}
