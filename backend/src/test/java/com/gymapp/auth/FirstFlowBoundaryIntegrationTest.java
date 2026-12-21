package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import tools.jackson.databind.JsonNode;

/** 36 정리와 21 직접 조회는 DB 시각도 확인한다. 며칠씩 앞당기는 다른 시험과 별도 시계를 쓴다. */
@TestPropertySource(properties = { "gym.jobs.enabled=false", "gym.auth.phone-status.phone-daily-max=10" })
class FirstFlowBoundaryIntegrationTest extends CenterIntegrationTestSupport {

	@Autowired
	OtpCodes codes;

	private static void awaitWaiters(int expected, Future<?> request) throws Exception {
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
		// 수정 전처럼 정리가 조회를 건너뛰고 끝나는 경우에도 대기를 마치고 실제 응답을 대조한다.
		while (!request.isDone() && count("""
				select count(*) from pg_locks where locktype='advisory' and classid=72008
				and objid=0 and objsubid=2 and not granted""") < expected) {
			assertThat(System.nanoTime()).as("조회 집계 잠금 대기 %d건", expected).isLessThan(deadline);
			Thread.sleep(10);
		}
	}

	@Test
	void lookupWaitingAtDailyBoundaryCountsTheRowThatExpiresDuringPruning() throws Exception {
		String phone = newPhone();
		byte[] hash = this.codes.lookupPhoneHash(normalized(phone));
		var t = odt(this.clock.base());
		String path = "/api/v1/auth/phone-status";
		try (Connection blocker = deployConnection(); Connection job = appConnection();
				var requests = Executors.newFixedThreadPool(2)) {
			// 첫 행만 t+1ms에 24시간 경계를 지난다. 다른 한도는 모두 여유가 있다.
			for (int i = 0; i < 10; i++) {
				exec(blocker, "insert into private.phone_status_lookups(phone_hash,client_ip_hash,checked_at) values(?,?,?)",
						hash, this.codes.lookupIpHash("127.0.0.1"), t.minusHours(24 - i).plusNanos(1_000_000));
			}
			blocker.setAutoCommit(false);
			exec(blocker, "select pg_advisory_xact_lock(72008, 0)");
			var lookup = requests.submit(() -> post(path, null, Map.of("phone", phone)));
			awaitWaiters(1, lookup);
			assertThat(lookup.isDone()).isFalse();
			this.clock.advance(Duration.ofMillis(1));
			var prune = requests.submit(() -> {
				exec(job, "select private.prune_auth(?,604800)", odt(this.clock.base()));
				return null;
			});
			awaitWaiters(2, prune);
			blocker.commit();
			prune.get(10, TimeUnit.SECONDS);
			Reply reply = lookup.get(10, TimeUnit.SECONDS);
			assertFailure(reply, 429, "PHONE_STATUS_RATE_LIMITED");
			assertThat(retryAfter(reply)).isOne();
		}
		assertThat(count("select count(*) from private.phone_status_lookups where phone_hash=?", hash)).isEqualTo(9);
		assertThat(post(path, null, Map.of("phone", phone)).status()).isEqualTo(200);
		assertThat(count("select count(*) from private.phone_status_lookups where phone_hash=?", hash)).isEqualTo(10);
	}

	@Test
	void directInboxPolicyAlsoRequiresLiveSessionAndRecentOwnHistory() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		String path = "/api/v1/me/notifications";
		var t = odt(this.clock.base());
		UUID member = UUID.fromString(person.path("memberId").asString());
		UUID center = provisionCenter("내역 범위");
		UUID recent = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			exec(c, """
					insert into app.notifications(id, member_id, center_id, kind, event_key, title, body,
						registration_result, created_at)
					values (?, ?, ?, 'registration', 'recent', '제목', '내용', 'rejected', ?),
						(gen_random_uuid(), ?, ?, 'registration', 'old', '제목', '내용', 'rejected', ?)""",
					recent, member, center, t.minusDays(1), member, center, t.minusDays(31));
			Reply inbox = call("GET", path, token, null);
			assertThat(inbox.status()).isEqualTo(200);
			assertThat(inbox.data().size()).isOne();
			assertThat(inbox.data().get(0).path("notificationId").asString()).isEqualTo(recent.toString());
			c.setAutoCommit(false);
			exec(c, "select set_config('gym.actor_account_id', ?, true), set_config('gym.actor_session_id', ?, true)",
					person.path("authUserId").asString(), person.path("sessionId").asString());
			exec(c, "set local role gym_app");
			exec(c, "set local gym.inbox_at = '2100-01-01T00:00:00Z'");
			// 외부 설정값과 무관하게 주입한 t로 읽고 원래 값으로 복원한다.
			try (var ps = c.prepareStatement("select private.list_notifications(?,null)->0->>'notification_id'")) {
				ps.setObject(1, t);
				try (var result = ps.executeQuery()) {
					assertThat(result.next()).isTrue();
					assertThat(result.getString(1)).isEqualTo(recent.toString());
				}
			}
			try (var s = c.createStatement()) {
				try (var settings = s.executeQuery("show gym.inbox_at")) {
					assertThat(settings.next()).isTrue();
					assertThat(settings.getString(1)).isEqualTo("2100-01-01T00:00:00Z");
				}
				exec(c, "set local role gym_inbox_read");
				exec(c, "select set_config('gym.inbox_at', (statement_timestamp() - interval '2 days')::text, true)");
				// WHERE 없이 역할의 정책만으로 본인의 1일 전 건만 보인다. 설정으로 31일 전 건을 열지 못한다.
				try (var rows = s.executeQuery("select id from app.notifications")) {
					assertThat(rows.next()).isTrue();
					assertThat(rows.getObject(1, UUID.class)).isEqualTo(recent);
					assertThat(rows.next()).isFalse();
				}
				assertThat(logout(token).status()).isEqualTo(200);
				assertFailure(call("GET", path, token, null), 401, "SESSION_INVALID");
				try (var rows = s.executeQuery("select id from app.notifications")) {
					assertThat(rows.next()).isFalse();
				}
			}
			c.rollback();
		}
		assertThat(count("select count(*) from app.notifications where member_id=? and read_at is null", member))
			.isEqualTo(2);
	}

	@Test
	void inboxRoleOnlyReadsNotificationColumnsThroughItsPolicy() throws Exception {
		assertThat(count("""
				select count(*) from information_schema.column_privileges where grantee='gym_inbox_read'
					and table_name in ('members','center_members','auth_sessions','accounts')""")).isZero();
		assertThat(count("""
				select count(*) from pg_proc where pronamespace='private'::regnamespace
					and proname='can_read_notification' and not prosecdef and proowner='gym_deploy'::regrole
					and has_function_privilege('gym_inbox_read',oid,'execute')
					and not has_function_privilege('gym_app',oid,'execute')""")).isOne();
	}

}
