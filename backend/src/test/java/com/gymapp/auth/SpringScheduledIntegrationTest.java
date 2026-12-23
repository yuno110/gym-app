package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.AopTestUtils;

import com.gymapp.jobs.ScheduledJobs;

import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;

/** 실제 Spring 예약 등록과 기동. 같은 PostgreSQL을 쓰는 두 번째 인스턴스가 점유 중인 작업은 건너뛴다. */
@TestPropertySource(properties = { "gym.jobs.enabled=true", "gym.jobs.expire-waits-cron=* * * * * *",
		"gym.jobs.statement-timeout=5s" })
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

	/** 정기 작업의 문장이 제한을 넘으면 되돌려지고 다음 실행이 이어서 한다. */
	@Test
	void aJobStatementOverTheLimitRollsBackAndRunsNextTime() throws Exception {
		ScheduledJobs unlocked = AopTestUtils.getTargetObject(this.jobs);
		Gym gym = newGym("작업 제한");
		Member m = registered(gym);
		this.seed.update("""
				insert into app.notifications(member_id,center_id,kind,event_key,title,body,created_at)
				select member_id,center_id,'disconnected',gen_random_uuid()::text,'시험','시험',? from app.center_members where id=?""",
				this.now.minusDays(31), m.centerMemberId());
		this.seed.execute("create function private.test_slow() returns trigger language plpgsql as "
				+ "$$ begin perform pg_sleep(20); return old; end $$");
		this.seed.execute("create trigger test_slow before delete on app.notifications for each row execute function private.test_slow()");
		try {
			long from = System.nanoTime();
			assertThatThrownBy(unlocked::pruneNotifications).isInstanceOf(DataAccessException.class)
				.rootCause().isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("57014"));
			assertThat(Duration.ofNanos(System.nanoTime() - from)).isBetween(Duration.ofSeconds(4), Duration.ofSeconds(9));
			assertThat(notifications(gym.center(), "disconnected")).isOne();
		}
		finally {
			this.seed.execute("drop trigger test_slow on app.notifications");
			this.seed.execute("drop function private.test_slow()");
		}
		unlocked.pruneNotifications();
		assertThat(notifications(gym.center(), "disconnected")).isZero();
	}

	/** 정리 한 번은 만료 세션과 지난 알림을 5,000건까지만 지운다. 작업은 남은 것이 없을 때까지 이어 부른다.
	 * ShedLock은 끝난 작업도 10초 동안 점유하므로 앞 시험의 실행 때문에 건너뛰지 않게 프록시를 거치지 않고 부른다. */
	@Test
	void pruneJobsDrainABacklogLargerThanOneCall() throws Exception {
		ScheduledJobs unlocked = AopTestUtils.getTargetObject(this.jobs);
		Gym gym = newGym("스케줄 만료");
		Member m = registered(gym);
		this.seed.update("""
				insert into private.auth_sessions(account_id,audience,last_active_at,expires_at)
				select m.auth_user_id,'member_app',?::timestamptz-interval '31 days',?::timestamptz-interval '1 minute'
				  from app.center_members c join app.members m on m.id=c.member_id, generate_series(1,5500) where c.id=?""",
				this.now, this.now, m.centerMemberId());
		String left = "select count(*) from private.auth_sessions s join app.members m on m.auth_user_id=s.account_id "
				+ "join app.center_members c on c.member_id=m.id where c.id=? and s.expires_at<=now()";
		assertThat(count(left, m.centerMemberId())).isEqualTo(5500);
		unlocked.pruneAuth();
		assertThat(count(left, m.centerMemberId())).isZero();

		this.seed.update("""
				insert into app.notifications(member_id,center_id,kind,event_key,title,body,created_at)
				select member_id,center_id,'disconnected',gen_random_uuid()::text,'시험','시험',?
				  from app.center_members, generate_series(1,5500) where id=?""", this.now.minusDays(31), m.centerMemberId());
		assertThat(notifications(gym.center(), "disconnected")).isEqualTo(5500);
		unlocked.pruneNotifications();
		assertThat(notifications(gym.center(), "disconnected")).isZero();
	}

}
