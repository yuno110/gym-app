package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import com.gymapp.GymPostgresContainer;

/** S3·S5. 각 기준 정각의 앞뒤를 같은 t로 비교한다. */
class ScheduledCleanupIntegrationTest extends ScheduledJobIntegrationSupport {

	@Test
	void authDeletionIncludesWithdrawnNumbersAndKeepsTheWholeRateWindow() throws Exception {
		String phone = newPhone();
		var login = registerMember(phone, PASSWORD);
		var token = login.path("accessToken").asString();
		assertThat(passwordCheck(token, PASSWORD).status()).isEqualTo(200);
		assertThat(withdraw(token).status()).isEqualTo(200);
		String value = normalized(phone);
		this.seed.update("delete from private.otp_challenges where phone = ?", value);
		for (var at : List.of(this.now.minusDays(7), this.now.minusDays(7).plusSeconds(1), this.now.minusHours(24))) {
			this.seed.update("""
					insert into private.otp_challenges(phone,purpose,outcome,sent_at,expires_at)
					values (?, 'reset','not_registered',?,?)""", value, at, at.plusMinutes(3));
			this.seed.update("""
					insert into private.password_failures(kind,phone,status,failed_at)
					values ('login',?,'failed',?), ('login',?,'pending',?)""", value, at, value, at);
		}
		assertThatThrownBy(() -> this.app.queryForObject("select private.prune_auth(?,86400)", Integer.class, this.now))
			.isInstanceOf(DataAccessException.class);
		pruneAuth();
		pruneAuth();
		assertThat(count("select count(*) from private.otp_challenges where phone=?", value)).isEqualTo(2);
		assertThat(count("select count(*) from private.password_failures where phone=?", value)).isEqualTo(4);
		assertThat(count("select count(*) from private.password_failures where phone=? and failed_at<=?",
				value, this.now.minusDays(7))).isZero();
	}

	private void pruneAuth() {
		this.app.queryForObject("select private.prune_auth(?,604800)", Integer.class, this.now);
	}

	/** V35. 만료된 시도와 후보의 비밀값은 바로, 시도 행은 24시간, 교체와 보안 기록, 활동 기록은 한국 달력 1년 뒤 지운다. */
	@Test
	void appAdminOtpSecretsAndSecurityEventsFollowTheirOwnDeadlines() throws Exception {
		UUID u = UUID.randomUUID();
		this.seed.update("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", u, "prune." + u.toString().substring(0, 18));
		var year = this.now.atZoneSameInstant(java.time.ZoneId.of("Asia/Seoul")).minusYears(1).toOffsetDateTime();
		byte[] sealed = new byte[48];
		for (var at : List.of(this.now, this.now.plusHours(1), this.now.minusHours(24), this.now.minusHours(24).plusSeconds(1))) {
			this.seed.update("""
					insert into private.admin_otp_challenges(account_id,qualification_id,step,version,browser_hash,secret,key_no,expires_at,updated_at)
					  values (?,gen_random_uuid(),'enroll',0,sha256('x'::bytea),?,1,?,now())""", u, sealed, at);
		}
		for (var at : List.of(this.now, year, year.plusSeconds(1))) {
			this.seed.update("""
					insert into private.admin_otp_replacements(account_id,qualification_id,session_id,version,state,secret,key_no,expires_at,updated_at)
					  values (?,gen_random_uuid(),gen_random_uuid(),1,case when ? then 'pending' else 'completed' end,
					    case when ? then ?::bytea end,case when ? then 1 end,?,now())""",
					u, at == this.now, at == this.now, sealed, at == this.now, at);
			this.seed.update("insert into private.admin_security_events(occurred_at,account_id,qualification_id,operation,outcome) "
					+ "values (?,?,gen_random_uuid(),'login_otp','success')", at, u);
			this.seed.update("insert into private.app_admin_activities(id,occurred_at,account_id,qualification_id,operation,outcome) "
					+ "values (gen_random_uuid(),?,?,gen_random_uuid(),'get_coach','success')", at, u);
		}
		pruneAuth();
		assertThat(text("select string_agg(state||':'||(secret is null),',' order by expires_at) "
				+ "from private.admin_otp_challenges where account_id=?", u)).isEqualTo("closed:true,closed:true,open:false");
		assertThat(text("select string_agg(state||':'||(secret is null),',' order by expires_at) "
				+ "from private.admin_otp_replacements where account_id=?", u)).isEqualTo("completed:true,expired:true");
		assertThat(count("select count(*) from private.admin_security_events where account_id=?", u)).isEqualTo(2);
		assertThat(count("select count(*) from private.admin_security_events where account_id=? and occurred_at<=?", u, year)).isZero();
		assertThat(count("select count(*) from private.app_admin_activities where account_id=?", u)).isEqualTo(2);
		assertThat(count("select count(*) from private.app_admin_activities where account_id=? and occurred_at<=?", u, year)).isZero();
	}

	@Test
	void expiredSessionCascadesButRotatedSessionKeepsItsDevice() throws Exception {
		String phone = newPhone();
		var first = registerMember(phone, PASSWORD);
		var second = login(phone, PASSWORD).data();
		for (var login : List.of(first, second)) {
			assertThat(registerDevice(login.path("accessToken").asString(), "device-" + UUID.randomUUID(),
					"ios", false, UUID.randomUUID()).status()).isEqualTo(200);
		}
		UUID old = UUID.fromString(first.path("sessionId").asString());
		UUID live = UUID.fromString(second.path("sessionId").asString());
		this.seed.update("update private.auth_sessions set expires_at=? where id=?", this.now, old);
		this.seed.update("update private.auth_refresh_tokens set expires_at=?, used_at=? where session_id=?",
				this.now, this.now.minusDays(1), live);
		this.seed.update("insert into private.auth_refresh_tokens (session_id,token_hash,expires_at) "
				+ "values (?,sha256(convert_to(gen_random_uuid()::text,'UTF8')),?)", live, this.now.plusDays(1));
		pruneAuth();
		assertThat(count("select count(*) from private.auth_sessions where id=?", old)).isZero();
		assertThat(count("select count(*) from private.auth_refresh_tokens where session_id=?", old)).isZero();
		assertThat(count("select count(*) from app.push_devices where session_id=?", old)).isZero();
		assertThat(count("select count(*) from private.auth_refresh_tokens where session_id=?", live)).isEqualTo(1);
		assertThat(count("select count(*) from app.push_devices where session_id=?", live)).isEqualTo(1);
	}

	@Test
	void deviceResultsSurviveReplacementUntilOriginalSessionEndsAndLegacyResultsWaitForLastSession() throws Exception {
		String phone = newPhone();
		var first = registerMember(phone, PASSWORD);
		var second = login(phone, PASSWORD).data();
		UUID member = UUID.fromString(first.path("memberId").asString());
		UUID session = UUID.fromString(first.path("sessionId").asString());
		String token = first.path("accessToken").asString();
		UUID key = UUID.randomUUID();
		String device = "device-" + key;
		String initial = registerDevice(token, device, "ios", true, key).data().path("deviceId").asString();
		UUID replacement = UUID.fromString(registerDevice(token, "new-" + key, "ios", true, UUID.randomUUID())
			.data().path("deviceId").asString());
		assertThat(text("select device_session_id from app.command_results where request_id=?", key))
			.isEqualTo(session.toString());
		// 새로 쓴 실제 결과의 시각만 30일 전으로 옮긴다. created_at은 변경 금지 열이라 삭제·재삽입한다.
		this.seed.update("""
				with old as (delete from app.command_results where request_id=? returning *)
				insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,
				                                result_ref,device_session_id,created_at)
				  select actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref,device_session_id,?
				    from old""", key, this.now.minusDays(30));
		UUID legacy = addResult(member, "register_device", this.now.minusDays(31));
		UUID boundary = addResult(member, "book_class", this.now.minusDays(30));
		UUID recent = addResult(member, "book_class", this.now.minusDays(30).plusSeconds(1));
		pruneResults();
		assertThat(results(boundary)).isZero();
		assertThat(results(recent)).isOne();
		assertThat(results(legacy)).isOne();
		assertThat(results(key)).isOne();
		assertThat(registerDevice(token, device, "ios", true, key).data().path("deviceId").asString()).isEqualTo(initial);
		assertThat(text("select id from app.push_devices where session_id=?", session)).isEqualTo(replacement.toString());
		assertThat(logout(token, replacement).status()).isEqualTo(200);
		pruneResults();
		assertThat(results(key)).isZero();
		assertThat(results(legacy)).isOne();
		assertThat(logout(second.path("accessToken").asString()).status()).isEqualTo(200);
		pruneResults();
		assertThat(results(legacy)).isZero();
		assertThat(results(recent)).isOne();
	}

	@Test
	void flywayUpgradeCopiesOnlyKnownDeviceSessionsBeforeReplacement() {
		// 한 번만 쓰는 Testcontainers 클러스터에서 별도 DB를 V10까지만 올리고 실제 이전 형식으로 기록한다.
		this.seed.execute("create database gym_before_jobs");
		String base = GymPostgresContainer.INSTANCE.getJdbcUrl();
		String url = base.substring(0, base.lastIndexOf('/') + 1) + "gym_before_jobs";
		var deploy = new DriverManagerDataSource(url, GymPostgresContainer.DEPLOY_USER, GymPostgresContainer.DEPLOY_PASSWORD);
		var legacy = new JdbcTemplate(deploy);
		Flyway.configure().dataSource(deploy).schemas("flyway").target("10").load().migrate();
		UUID account = UUID.randomUUID();
		UUID member = UUID.randomUUID();
		UUID original = UUID.randomUUID();
		UUID device = UUID.randomUUID();
		legacy.update("insert into private.accounts(id,kind,phone) values (?,'member','821000000001')", account);
		legacy.update("insert into app.members(id,auth_user_id,phone,name,birth_date,gender) "
				+ "values (?,?,'821000000001','시험','1990-01-01','female')", member, account);
		for (UUID session : List.of(original, UUID.randomUUID())) {
			legacy.update("insert into private.auth_sessions(id,account_id,audience,last_active_at,expires_at) "
					+ "values (?,?,'member_app',now(),now()+interval '1 day')", session, account);
		}
		legacy.update("insert into app.push_devices(id,member_id,session_id,token,platform,registered_at) "
				+ "values (?,?,?,'legacy','ios',now())", device, member, original);
		for (UUID ref : List.of(device, UUID.randomUUID())) {
			legacy.update("""
					insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,
					                                result_ref,created_at)
					values ('member',?,'register_device',gen_random_uuid(),sha256('old'::bytea),'OK',?,?)""",
					member, ref, this.now.minusDays(31));
		}
		Flyway.configure().dataSource(deploy).schemas("flyway").load().migrate();
		assertThat(legacy.queryForList("select device_session_id from app.command_results", UUID.class))
			.containsExactlyInAnyOrder(original, null);
		assertThat(legacy.queryForObject("select count(*) from pg_policies where policyname like '%session_copy%'",
				Integer.class)).isZero();
		legacy.update("delete from app.push_devices where id=?", device);
		var jobs = new JdbcTemplate(new DriverManagerDataSource(url, GymPostgresContainer.APP_USER,
				GymPostgresContainer.APP_PASSWORD));
		String sql = "select private.prune_command_results(?)";
		assertThat(jobs.queryForObject(sql, Integer.class, this.now)).isZero();
		legacy.update("delete from private.auth_sessions where id=?", original);
		assertThat(jobs.queryForObject(sql, Integer.class, this.now)).isOne();
		assertThat(legacy.queryForObject("select device_session_id from app.command_results", UUID.class)).isNull();
		legacy.update("delete from private.auth_sessions where account_id=?", account);
		assertThat(jobs.queryForObject(sql, Integer.class, this.now)).isOne();
	}

	private UUID addResult(UUID member, String operation, OffsetDateTime at) {
		UUID key = UUID.randomUUID();
		this.seed.update("""
				insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref,created_at)
				  values ('member',?,?,?,sha256('input'::bytea),'OK',gen_random_uuid(),?)""", member, operation, key, at);
		return key;
	}

	private long results(UUID key) throws Exception {
		return count("select count(*) from app.command_results where request_id=?", key);
	}

	private void pruneResults() {
		this.app.queryForObject("select private.prune_command_results(?)", Integer.class, this.now);
	}

	@Test
	void resultPruningSkipsKeysInUseAndNotificationsExpireAtThirtyDays() throws Exception {
		Gym g = newGym("보관");
		Member m = registered(g);
		UUID member = UUID.fromString(text("select member_id from app.center_members where id=?", m.centerMemberId()));
		UUID key = addResult(member, "book_class", this.now.minusDays(30));
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			exec(c, "select private.lock_request_key('member',?,'book_class',?)", member, key);
			pruneResults();
			assertThat(results(key)).isOne();
			c.commit();
		}
		pruneResults();
		assertThat(results(key)).isZero();
		for (var at : List.of(this.now.minusDays(30), this.now.minusDays(30).plusSeconds(1))) {
			this.seed.update("""
					insert into app.notifications(member_id,center_id,kind,event_key,title,body,created_at)
					  values (?,?,'disconnected',gen_random_uuid()::text,'시험','시험',?)""", member, g.center(), at);
		}
		this.app.queryForObject("select private.prune_notifications(?)", Integer.class, this.now);
		assertThat(notifications(g.center(), "disconnected")).isOne();
		assertThat(count("select count(*) from app.notifications where center_id=? and created_at<=?",
				g.center(), this.now.minusDays(30))).isZero();
	}

	private UUID pending(OffsetDateTime sent, OffsetDateTime login) {
		UUID u = UUID.randomUUID();
		this.seed.update("insert into private.accounts(id,kind,phone,last_otp_sent_at,last_sign_in_at) "
				+ "values (?,'member',?,?,?)", u, normalized(newPhone()), sent, login);
		return u;
	}

	private int cleanup(UUID u) {
		return this.app.queryForObject("select private.cleanup_incomplete(?,?)", Integer.class, u, this.now.minusHours(1));
	}

	@Test
	void incompleteDeletionUsesStrictLatestActivityAndExcludesAdminsMappingsAndSignups() throws Exception {
		var cutoff = this.now.minusHours(1);
		var old = cutoff.minusSeconds(1);
		Gym g = newGym("계정정리");
		var user = registerMember(newPhone(), PASSWORD);
		var complete = UUID.fromString(user.path("authUserId").asString());
		this.seed.update("update private.accounts set last_sign_in_at=?, last_otp_sent_at=null where id in (?,?)",
				old, complete, g.admin().accountId());
		UUID mapped = pending(old, null);
		this.seed.update("insert into app.center_admins(center_id,auth_user_id,granted_at,revoked_at) "
				+ "values (?,?,now(),now())", g.center(), mapped);
		UUID eligible = pending(null, old);
		UUID staleSession = UUID.randomUUID();
		this.seed.update("insert into private.auth_sessions(id,account_id,audience,last_active_at,expires_at) "
				+ "values (?,?,'member_app',?,?)", staleSession, eligible, old, this.now.plusDays(1));
		var safe = List.of(pending(old, cutoff), pending(cutoff, old), pending(null, null), pending(old, this.now),
				complete, mapped, g.admin().accountId());
		assertThat(this.app.queryForList("select * from private.incomplete_accounts(?)", UUID.class, cutoff))
			.contains(eligible).doesNotContainAnyElementsOf(safe);
		for (UUID id : safe) {
			assertThat(cleanup(id)).isZero();
		}
		assertThat(cleanup(eligible)).isOne();
		assertThat(cleanup(eligible)).isZero();
		assertThat(count("select count(*) from private.auth_sessions where id=?", staleSession)).isZero();
	}

	@Test
	void incompleteDeletionRechecksActivityAfterAccountLockAndHonorsSignup() throws Exception {
		var old = this.now.minusHours(2);
		UUID u = pending(old, old);
		try (Connection c = deployConnection(); var executor = Executors.newVirtualThreadPerTaskExecutor()) {
			c.setAutoCommit(false);
			exec(c, "select private.lock_account(?)", u);
			var work = executor.submit(() -> cleanup(u));
			awaitLockWaiters(1);
			exec(c, "update private.accounts set last_sign_in_at=now() where id=?", u);
			c.commit();
			assertThat(work.get(5, TimeUnit.SECONDS)).isZero();
		}
		var login = registerWithPassword(newPhone(), PASSWORD);
		UUID completing = UUID.fromString(login.path("authUserId").asString());
		this.seed.update("update private.accounts set last_sign_in_at=?, last_otp_sent_at=null where id=?", old, completing);
		assertThat(this.app.queryForList("select * from private.incomplete_accounts(?)", UUID.class, this.now.minusHours(1)))
			.contains(completing);
		assertThat(completeSignup(login.path("accessToken").asString(), signupBody(UUID.randomUUID())).status()).isEqualTo(200);
		assertThat(cleanup(completing)).isZero();
	}

}
