package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;

/** S2·N12·N13. HTTP로 만든 실제 센터를 공통 gym_app 풀에서 처리한다. */
class ScheduledCenterIntegrationTest extends ScheduledJobIntegrationSupport {

	@Test
	void deadlineIsInclusiveAndTwoWorkersCloseOnlyOnce() throws Exception {
		Gym g = newGym("정각");
		Member a = registered(g);
		Member b = registered(g);
		UUID l = newClass(g, Duration.ofHours(3), 1, 1);
		bookOk(a, l, newPass(g, a, 1, null));
		UUID w = waitOk(b, l, newPass(g, b, 2, null));
		var deadline = odt(this.clock.base().plusSeconds(3600));
		assertThat(due(g, "expire_waits", deadline.minusSeconds(1))).isFalse();
		assertThat(run(g, "expire_waits", deadline.minusSeconds(1))).isZero();
		assertThat(due(g, "expire_waits", deadline)).isTrue();
		long results = count("select count(*) from app.command_results");
		try (Connection lock = deployConnection(); var executor = Executors.newVirtualThreadPerTaskExecutor()) {
			lock.setAutoCommit(false);
			exec(lock, "select 1 from app.centers where id = ? for update", g.center());
			var one = executor.submit(() -> run(g, "expire_waits", deadline));
			var two = executor.submit(() -> run(g, "expire_waits", deadline));
			awaitLockWaiters(2);
			lock.commit();
			assertThat(List.of(one.get(5, TimeUnit.SECONDS), two.get(5, TimeUnit.SECONDS)))
				.containsExactlyInAnyOrder(1, 0);
		}
		assertThat(text("select status || ':' || close_reason from app.bookings where id = ?", w))
			.isEqualTo("expired:deadline");
		assertThat(notifications(g.center(), "wait_ended")).isEqualTo(1);
		assertThat(run(g, "expire_waits", deadline)).isZero();
		assertThat(count("select count(*) from app.command_results")).isEqualTo(results);
		assertInvariants(g.center());
	}

	@Test
	void lockTimeoutRollsBackAndAnotherCenterCanStillRun() throws Exception {
		Gym busy = newGym("경합");
		Gym free = newGym("별도");
		Member m = registered(busy);
		Member n = registered(busy);
		UUID l = newClass(busy, Duration.ofHours(3), 1, 1);
		bookOk(m, l, newPass(busy, m, 1, null));
		UUID w = waitOk(n, l, newPass(busy, n, 2, null));
		var deadline = odt(this.clock.base().plusSeconds(3600));
		try (Connection lock = deployConnection()) {
			lock.setAutoCommit(false);
			exec(lock, "select 1 from app.centers where id = ? for update", busy.center());
			assertThatThrownBy(() -> run(busy, "expire_waits", deadline)).isInstanceOf(DataAccessException.class)
				.rootCause().isInstanceOf(SQLException.class).extracting(e -> ((SQLException) e).getSQLState())
				.isEqualTo("55P03");
			assertThat(bookingStatus(w)).isEqualTo("waiting");
			assertThat(run(free, "expire_waits", deadline)).isZero();
			assertInvariants(busy.center());
			lock.rollback();
		}
		assertThat(run(busy, "expire_waits", deadline)).isEqualTo(1);
		assertInvariants(busy.center());
	}

	@Test
	void remindersCheckConfirmationLatestApprovalAndTheActualStartBoundary() throws Exception {
		Gym g = newGym("수업예고");
		OffsetDateTime at = odt(this.clock.base().plusSeconds(7200));
		UUID l = newClass(g, Duration.ofHours(3), 5, null);
		Member m = registered(g);
		UUID b = bookOk(m, l, newPass(g, m, 2, null));
		Member late = registered(g);
		UUID lateB = bookOk(late, l, newPass(g, late, 2, null));
		Member relink = registered(g);
		bookOk(relink, l, newPass(g, relink, 2, null));
		this.seed.update("update app.bookings set confirmed_at = ? where id = ?", at.plusSeconds(1), lateB);
		this.seed.update("update app.center_members set approved_at = ? where id = ?", at.plusSeconds(1), relink.centerMemberId());
		this.seed.update("update app.bookings set confirmed_at = ? where id = ?", at, b);
		this.seed.update("update app.center_members set approved_at = ? where id = ?", at, m.centerMemberId());
		assertThat(due(g, "remind_classes", at.minusSeconds(1))).isFalse();
		assertThat(due(g, "remind_classes", at)).isTrue();
		assertThat(due(g, "remind_classes", at.plusHours(1))).isFalse();
		assertThat(run(g, "remind_classes", at.plusHours(1))).isZero();
		assertThat(run(g, "remind_classes", at)).isEqualTo(1);
		assertThat(run(g, "remind_classes", at.plusSeconds(2))).isZero();
		assertThat(count("""
				select count(*) from app.notifications f join app.bookings b on b.class_id = f.class_id
				 join app.classes l on l.id = b.class_id where f.kind = 'class_reminder' and b.id = ?
				   and f.push_before = l.starts_at and f.created_at = b.reminder_created_at
				   and f.created_at < f.push_before""", b)).isEqualTo(1);
		this.seed.update("delete from app.notifications where class_id = ? and kind = 'class_reminder'", l);
		assertThat(run(g, "remind_classes", at)).isZero();
		assertThat(notifications(g.center(), "class_reminder")).isZero();
		assertInvariants(g.center());
	}

	@Test
	void lateInsertRollsBackOnlyThatReminderAndCanRetry() throws Exception {
		Gym g = newGym("알림경계");
		Member m = registered(g);
		UUID p = newPass(g, m, 2, null);
		UUID early = newClass(g, Duration.ofHours(3), 1, null);
		UUID later = newClass(g, Duration.ofHours(4), 1, null);
		UUID b = bookOk(m, early, p);
		bookOk(m, later, p);
		var at = odt(this.clock.base().plusSeconds(7200));
		this.seed.update("update app.classes set remind_at = ? where id = ?", at, later);
		this.seed.execute("""
				create function private.test_late_insert() returns trigger language plpgsql as $$
				begin new.created_at := new.push_before; return new; end $$""");
		try {
			this.seed.execute("create trigger test_late before insert on app.notifications for each row when "
					+ "(new.kind='class_reminder' and new.class_id='" + early + "') execute function private.test_late_insert()");
			assertThat(run(g, "remind_classes", at)).isEqualTo(1);
			assertThat(text("select reminder_created_at from app.bookings where id = ?", b)).isNull();
			assertThat(notifications(g.center(), "class_reminder")).isEqualTo(1);
		}
		finally {
			this.seed.execute("drop trigger if exists test_late on app.notifications");
			this.seed.execute("drop function private.test_late_insert()");
		}
		assertThat(run(g, "remind_classes", at)).isEqualTo(1);
		assertThat(notifications(g.center(), "class_reminder")).isEqualTo(2);
		assertInvariants(g.center());
	}

	@Test
	void passReminderUsesActualKoreanDateAndIncludesExhaustedButNotRevokedOrDisconnected() throws Exception {
		Gym g = newGym("만료예고");
		Member m = registered(g);
		Member disconnected = registered(g);
		LocalDate day = LocalDate.now(SEOUL);
		OffsetDateTime at = day.atStartOfDay(SEOUL).toOffsetDateTime();
		UUID zero = newPass(g, m, 0, null);
		UUID revoked = newPass(g, m, 2, null);
		newPass(g, disconnected, 2, null);
		this.seed.update("update app.passes set starts_on = ?, ends_on = ? where center_id = ?", day, day.plusDays(5), g.center());
		this.seed.update("update app.passes set revoked_at = now() where id = ?", revoked);
		this.seed.update("update app.center_members set status='disconnected', disconnected_at=now(), sort_order=null "
				+ "where id=?", disconnected.centerMemberId());
		assertThat(due(g, "remind_passes", at.minusSeconds(1))).isFalse();
		assertThat(due(g, "remind_passes", at)).isTrue();
		assertThat(run(g, "remind_passes", at.minusSeconds(1))).isZero();
		// 삽입 직전에는 당일이지만 실제 저장 도중 자정을 넘은 경우 21만 되돌린다.
		this.seed.execute("""
				create function private.test_next_day() returns trigger language plpgsql as $$
				begin new.created_at := new.created_at + interval '1 day'; return new; end $$""");
		try {
			this.seed.execute("create trigger test_next_day before insert on app.notifications for each row when "
					+ "(new.kind='pass_expiring' and new.pass_id='" + zero + "') execute function private.test_next_day()");
			assertThat(run(g, "remind_passes", at)).isZero();
			assertThat(notifications(g.center(), "pass_expiring")).isZero();
		}
		finally {
			this.seed.execute("drop trigger if exists test_next_day on app.notifications");
			this.seed.execute("drop function private.test_next_day()");
		}
		assertThat(run(g, "remind_passes", at)).isEqualTo(1);
		assertThat(run(g, "remind_passes", at.plusHours(19))).isZero();
		assertThat(text("select pass_id from app.notifications where center_id=? and kind='pass_expiring'", g.center()))
			.isEqualTo(zero.toString());
		this.seed.update("update app.passes set ends_on = ? where id = ?", day.plusDays(4), zero);
		assertThat(run(g, "remind_passes", at.minusDays(1))).isZero();
		assertInvariants(g.center());
	}

	@Test
	void onlyJobEntriesAcceptUnattributedCalls() throws Exception {
		assertThat(this.app.queryForObject("select current_user", String.class)).isEqualTo("gym_app");
		for (String sql : List.of("select private.accept_system(now(),'expire_waits',gen_random_uuid())",
				"select private.run_command(gen_random_uuid(), true)", "select private.require_job_context()",
				"select core.remind_classes(gen_random_uuid(),now())", "select * from private.pending_commands",
				"select * from app.notifications", "select * from private.accounts", "delete from private.shedlock")) {
			assertRejected(sql, false, "42501");
		}
		for (String sql : List.of("select private.call_system_command(now(),'expire_waits',gen_random_uuid())",
				"select * from private.due_centers(now(),'remind_classes')", "select private.prune_notifications(now())",
				"select private.prune_command_results(now())", "select private.prune_auth(now(),604800)",
				"select private.incomplete_accounts(now())", "select private.cleanup_incomplete(gen_random_uuid(),now())")) {
			assertRejected(sql, true, "42501");
		}
		assertRejected("select private.call_system_command(now(),'book_class',gen_random_uuid())", false, "GA004");
		assertRejected("select private.call_command(now(),'expire_waits',gen_random_uuid(),gen_random_uuid(),'{}')",
				true, "GA002");
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	private void assertRejected(String sql, boolean actor, String state) throws Exception {
		try (Connection c = appConnection()) {
			c.setAutoCommit(false);
			if (actor) {
				exec(c, "select set_config('gym.actor_account_id',gen_random_uuid()::text,true), "
						+ "set_config('gym.actor_session_id',gen_random_uuid()::text,true)");
			}
			assertThatThrownBy(() -> exec(c, sql)).as(sql).isInstanceOf(SQLException.class)
				.extracting(e -> ((SQLException) e).getSQLState()).isEqualTo(state);
			c.rollback();
		}
	}

	@Test
	void deadlineAndMemberBookingSerializeOnTheCenter() throws Exception {
		Gym gym = newGym("마감경합");
		Member a = registered(gym);
		Member b = registered(gym);
		UUID full = newClass(gym, Duration.ofHours(2).plusSeconds(1), 1, 1);
		UUID other = newClass(gym, Duration.ofDays(1), 2, null);
		bookOk(a, full, newPass(gym, a, 2, null));
		UUID pass = newPass(gym, b, 2, null);
		UUID wait = waitOk(b, full, pass);
		this.clock.advance(Duration.ofSeconds(1));
		// 두 경로 다 같은 마감 대기를 정리할 수 있다.
		String token = b.token();
		try (Connection lock = deployConnection(); var executor = Executors.newVirtualThreadPerTaskExecutor()) {
			lock.setAutoCommit(false);
			exec(lock, "select 1 from app.centers where id = ? for no key update", gym.center());
			var job = executor.submit(() -> run(gym, "expire_waits", odt(this.clock.base())));
			var request = executor.submit(() -> book(token, other, pass, UUID.randomUUID()));
			awaitLockWaiters(2);
			lock.commit();
			assertThat(job.get(5, TimeUnit.SECONDS)).isIn(0, 1);
			assertThat(request.get(5, TimeUnit.SECONDS).status()).isEqualTo(200);
		}
		assertThat(bookingStatus(wait)).isEqualTo("expired");
		assertThat(notifications(gym.center(), "wait_ended")).isOne();
		assertThat(remaining(pass)).isOne();
		assertInvariants(gym.center());
	}

	@Test
	void onlyShedLockGetsRuntimeTablePrivilegesAndJobOwnersCannotLogIn() throws Exception {
		assertThat(text("""
				select string_agg(privilege_type || ':' || column_name, ',' order by privilege_type, column_name)
				from information_schema.column_privileges
				where grantee='gym_app' and table_schema='private' and table_name='shedlock'"""))
			.isEqualTo("INSERT:lock_until,INSERT:locked_at,INSERT:locked_by,INSERT:name,"
					+ "SELECT:lock_until,SELECT:locked_at,SELECT:locked_by,SELECT:name,"
					+ "UPDATE:lock_until,UPDATE:locked_at,UPDATE:locked_by");
		assertThat(count("""
				select count(*) from pg_policies where schemaname='private' and tablename='shedlock'
				   and roles=array['gym_app']::name[]""")).isEqualTo(4);
		assertThat(count("""
				select count(*) from pg_roles where rolname in ('gym_job_scan','gym_auth_prune','gym_result_prune',
				  'gym_notification_prune','gym_incomplete_cleanup') and not (rolcanlogin or rolinherit or rolbypassrls
				  or rolsuper or has_schema_privilege(rolname,'private','CREATE') or pg_has_role('gym_app',oid,'MEMBER'))"""))
			.isEqualTo(5);
		assertRejected("insert into private.shedlock values ('expire_waits',now(),now(),'x')", true, "42501");
	}

}
