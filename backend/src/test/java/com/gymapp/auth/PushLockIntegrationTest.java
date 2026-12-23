package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * 23 기기와 24 발송 대기를 함께 건드리는 일끼리 겹쳐도 교착하지 않는지. 다른 접속이 행 하나를 잡아 첫 번째 일을 정한 자리에 세우고,
 * 두 번째 일을 시작한 뒤 놓는다. 시간 차이에 기대지 않는다. 결과는 ok나 오류 코드이며 교착은 40P01(HTTP는 503)이다.
 */
class PushLockIntegrationTest extends PushSupport {

	private static final String BOOKING = "select 1 from app.bookings where id=? for update";

	private static final String DEVICE = "select 1 from app.push_devices where id=? for update";

	private static final String DEVICE_WAITS = "select 1 from app.push_outbox where device_id=? for update";

	/** blocker를 잡은 채 first와 second를 차례로 세운 뒤 놓는다. 이미 끝난 일은 기다리지 않는다. */
	private static List<String> overlap(String blocker, Object row, Callable<String> first, Callable<String> second) throws Exception {
		CompletableFuture<String> a;
		CompletableFuture<String> b;
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, blocker, row);
			a = run(first);
			settle(1, a);
			b = run(second);
			settle(2, a, b);
			db.commit();
		}
		return List.of(a.get(30, TimeUnit.SECONDS), b.get(30, TimeUnit.SECONDS));
	}

	private static CompletableFuture<String> run(Callable<String> work) {
		CompletableFuture<String> result = new CompletableFuture<>();
		new Thread(() -> {
			try {
				result.complete(work.call());
			}
			catch (Exception ex) {
				Throwable cause = ex;
				while (cause.getCause() != null && !(cause instanceof SQLException)) {
					cause = cause.getCause();
				}
				result.complete(cause instanceof SQLException sql ? sql.getSQLState() : cause.toString());
			}
		}).start();
		return result;
	}

	/** 멈춘 접속과 끝난 일이 모두 n개가 될 때까지. 잠금을 쥐지 않고 다시 시도하는 기다림(PgSleep)도 멈춘 것이다. */
	private static void settle(int n, CompletableFuture<?>... works) throws Exception {
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
		while (Stream.of(works).filter(CompletableFuture::isDone).count()
				+ count("select count(*) from pg_stat_activity where wait_event_type='Lock' or wait_event='PgSleep'") < n) {
			assertThat(System.nanoTime()).as("멈춘 일 %d개를 기다림", n).isLessThan(deadline);
			Thread.sleep(5);
		}
	}

	private static String http(Reply reply) {
		return reply.status() == 200 ? "ok" : String.valueOf(reply.status());
	}

	private Callable<String> disconnect(Gym gym, Member m) {
		return () -> http(business(gym.admin(), gym.center(), "admin_disconnect", map("centerMemberId", m.centerMemberId()), UUID.randomUUID()));
	}

	private Callable<String> takeOver(Member thief, Phone phone) {
		return () -> http(registerDevice(thief.token(), phone.token(), "ios", true, UUID.randomUUID()));
	}

	/** 주체 없는 정기 작업. */
	private Callable<String> job(String query, Object... args) {
		return () -> {
			this.database.queryForList(query, args);
			return "ok";
		};
	}

	/** 만료된 세션을 만료 시각순으로 지우게 색인을 쓰게 한 정리. */
	private static Callable<String> pruneSessions() {
		return () -> {
			try (Connection db = deployConnection()) {
				db.setAutoCommit(false);
				exec(db, "set local enable_seqscan=off");
				exec(db, "set local enable_bitmapscan=off");
				exec(db, "set local role gym_app");
				exec(db, "select private.prune_auth(now(),604800)");
				db.commit();
				return "ok";
			}
		};
	}

	/** 회원의 로그인으로 부른 DB 함수. */
	private Callable<String> as(Member m, String query, Object... args) throws Exception {
		JsonNode claims = this.objectMapper.readTree(java.util.Base64.getUrlDecoder().decode(m.token().split("\\.")[1]));
		Admin actor = new Admin(UUID.fromString(claims.path("sub").asString()), session(m), null, null);
		return () -> {
			try (Connection db = deployConnection()) {
				db.setAutoCommit(false);
				CenterBasicReadsIntegrationTest.as(db, actor, "gym_app", null);
				exec(db, query, args);
				db.commit();
				return "ok";
			}
		};
	}

	private UUID session(Member m) throws Exception {
		return UUID.fromString(this.objectMapper.readTree(java.util.Base64.getUrlDecoder().decode(m.token().split("\\.")[1]))
			.path(TokenService.SESSION_CLAIM).asString());
	}

	/** DB의 정렬 순서로 앞선 것부터. */
	private static UUID[] ids(int n) {
		return Stream.generate(UUID::randomUUID).limit(n).sorted(java.util.Comparator.comparing(UUID::toString)).toArray(UUID[]::new);
	}

	/** 새 로그인과 정한 id의 휴대폰. */
	private Phone phone(Member m, UUID id) throws Exception {
		Member login = anotherLogin(m);
		String token = expoToken();
		sql("insert into app.push_devices(id,member_id,session_id,token,platform,registered_at) values(?,?,?,?,'ios',now())", id, idOf(m),
				session(login), token);
		return new Phone(login, id, token);
	}

	/** 차례대로 만든 발송 대기. */
	private static void waits(Member m, UUID notification, UUID... devices) throws Exception {
		for (UUID device : devices) {
			sql("insert into app.push_outbox(member_id,notification_id,device_id,available_at) values(?,?,?,now())", idOf(m), notification, device);
		}
	}

	/** 발송 대기가 없는 알림. */
	private static void notice(Gym gym, Member m, UUID id, Duration age) throws Exception {
		sql("insert into app.notifications(id,member_id,center_id,kind,event_key,title,body,created_at) values(?,?,?,'disconnected',?,'제목','본문',"
				+ "now()-make_interval(secs=>?))", id, idOf(m), gym.center(), "잠금:" + id, age.toSeconds());
	}

	private void passwordConfirmed(Member m) throws Exception {
		sql("update private.auth_sessions set password_verified_at=now()-interval '1 second' where id=?", session(m));
	}

	private Callable<String> setPassword(Member m) throws Exception {
		return as(m, "select private.auth_set_password('hash',?::timestamptz,now(),600,600)", text("select a.password_changed_at::text from private.accounts a "
				+ "join app.members m on m.auth_user_id=a.id where m.id=?", idOf(m)));
	}

	private Callable<String> withdraw(Member m) throws Exception {
		return as(m, "select private.request_withdrawal(now(),600)");
	}

	/** 이미 쓴 갱신 토큰을 다시 써서 세션을 지운다. */
	private Callable<String> reuseRefresh(Member m) throws Exception {
		String token = UUID.randomUUID().toString();
		sql("insert into private.auth_refresh_tokens(session_id,token_hash,expires_at,used_at) values(?,sha256(?::text::bytea),now()+interval '1 day',now())",
				session(m), token);
		return job("select * from private.auth_rotate_refresh(sha256(?::text::bytea),sha256(?::text::bytea),now(),3600)", token, token + "2");
	}

	private static Callable<String> deleteSession(UUID session) {
		return () -> {
			sql("delete from private.auth_sessions where id=?", session);
			return "ok";
		};
	}

	private Callable<String> unregistered(UUID outbox, Phone phone) throws Exception {
		return job("select private.finish_push(now(),?,1,'unregistered','device_not_registered',?,?,?::timestamptz,null)", outbox, phone.device(),
				session(phone.member()), text("select registered_at::text from app.push_devices where id=?", phone.device()));
	}

	private void approve(UUID outbox) {
		assertThat(call(OffsetDateTime.now(), "private.claim_push", outbox, 60)).contains("1");
		assertThat(call(OffsetDateTime.now(), "private.prepare_push", outbox, 1)).contains("ready");
	}

	private static void gone(Phone phone) throws Exception {
		assertThat(count("select count(*) from app.push_devices where id=?", phone.device())).isZero();
		assertThat(count("select count(*) from app.push_outbox where device_id=?", phone.device())).isZero();
	}

	private static void disconnected(Gym gym, Member m, UUID member) throws Exception {
		assertThat(text("select status from app.center_members where id=?", m.centerMemberId())).isEqualTo("disconnected");
		assertThat(count("select count(*) from app.notifications where member_id=? and center_id=? and kind='disconnected'", member, gym.center()))
			.isOne();
	}

	// 1. 관리자 연결 해제가 발송 대기를 멈춘 뒤 예약을 정리하다 선 자리에 기기 삭제가 겹친다.

	@Test
	void disconnectAndTokenTakeOver() throws Exception {
		Gym gym = newGym("잠금 인계");
		Phone p = phone(registered(gym));
		UUID booking = bookOk(p.member(), newClass(gym, Duration.ofHours(30), 3, 0), newPass(gym, p.member(), 3, null));
		Member thief = registered(newGym("잠금 인계 상대"));
		announce(gym, p, "대기");
		UUID member = idOf(p.member());
		assertThat(overlap(BOOKING, booking, disconnect(gym, p.member()), takeOver(thief, p))).containsExactly("ok", "ok");
		disconnected(gym, p.member(), member);
		gone(p);
	}

	@Test
	void disconnectAndUnregisteredToken() throws Exception {
		Gym gym = newGym("잠금 무효");
		Gym other = newGym("잠금 무효 다른 센터");
		Phone p = phone(registered(gym));
		registered(other, p.member().token());
		UUID booking = bookOk(p.member(), newClass(gym, Duration.ofHours(30), 3, 0), newPass(gym, p.member(), 3, null));
		UUID sending = announce(other, p, "보내는 중");
		approve(sending);
		announce(gym, p, "대기");
		UUID member = idOf(p.member());
		assertThat(overlap(BOOKING, booking, disconnect(gym, p.member()), unregistered(sending, p))).containsExactly("ok", "ok");
		disconnected(gym, p.member(), member);
		gone(p);
	}

	@Test
	void disconnectAndSessionDeletion() throws Exception {
		Gym gym = newGym("잠금 세션");
		Phone p = phone(registered(gym));
		UUID booking = bookOk(p.member(), newClass(gym, Duration.ofHours(30), 3, 0), newPass(gym, p.member(), 3, null));
		announce(gym, p, "대기");
		UUID member = idOf(p.member());
		assertThat(overlap(BOOKING, booking, disconnect(gym, p.member()), deleteSession(session(p.member())))).containsExactly("ok", "ok");
		disconnected(gym, p.member(), member);
		gone(p);
	}

	/** 무효 토큰을 지우는 쪽이 먼저다. 이 센터의 발송 결과를 적으며 기기 삭제를 기다리는 자리에 해제가 겹친다. */
	@Test
	void unregisteredTokenThenDisconnect() throws Exception {
		Gym gym = newGym("잠금 무효 먼저");
		Phone p = phone(registered(gym));
		UUID sending = announce(gym, p, "보내는 중");
		approve(sending);
		UUID member = idOf(p.member());
		assertThat(overlap("select 1 from app.push_devices where id=? for key share", p.device(), unregistered(sending, p),
				disconnect(gym, p.member()))).containsExactly("ok", "ok");
		disconnected(gym, p.member(), member);
	}

	// 2. 한 회원의 여러 기기.

	@Test
	void noticeAndEndingOtherSessions() throws Exception {
		Gym gym = newGym("잠금 다른 세션");
		Member m = registered(gym);
		UUID[] d = ids(3);
		Phone last = phone(m, d[2]);
		Phone first = phone(m, d[0]);
		phone(m, d[1]);
		passwordConfirmed(m);
		assertThat(overlap(DEVICE, d[1], () -> http(publish(gym.admin(), gym.center(), "공지", "본문", false)), setPassword(m)))
			.containsExactly("ok", "ok");
		gone(first);
		gone(last);
		assertThat(notifications(gym.center(), "announcement")).isOne();
	}

	@Test
	void disconnectAndExpiredSessions() throws Exception {
		Gym gym = newGym("잠금 만료");
		Member m = registered(gym);
		UUID[] d = ids(3);
		Phone last = phone(m, d[2]);
		Phone first = phone(m, d[0]);
		Phone middle = phone(m, d[1]);
		publishOk(gym.admin(), gym.center(), "대기", false);
		sql("delete from app.push_outbox where member_id=?", idOf(m));
		waits(m, UUID.fromString(text("select id::text from app.notifications where member_id=? and kind='announcement'", idOf(m))), d[0], d[1],
				d[2]);
		int minutes = 9;
		for (Phone p : List.of(last, first, middle)) {
			sql("update private.auth_sessions set expires_at=now()-make_interval(mins=>?) where id=?", minutes--, session(p.member()));
		}
		UUID member = idOf(m);
		assertThat(overlap("select 1 from app.push_outbox q join app.push_devices d on d.id=q.device_id where d.id=? for update", d[1],
				disconnect(gym, m), pruneSessions()))
			.containsExactly("ok", "ok");
		disconnected(gym, m, member);
		// 해제가 잡고 있던 기기의 세션은 다음 정리가 지운다.
		pruneSessions().call();
		gone(first);
		gone(middle);
		gone(last);
	}

	// 3. 여러 회원의 알림을 차례로 만드는 업무와, 다른 회원의 토큰을 넘겨받는 32.

	@Test
	void classCancellationAndTokenTakeOver() throws Exception {
		Gym gym = newGym("잠금 폐강");
		Member a = registered(gym);
		Member b = registered(gym);
		UUID lesson = newClass(gym, Duration.ofHours(30), 3, 0);
		UUID ba = bookOk(a, lesson, newPass(gym, a, 3, null));
		UUID bb = bookOk(b, lesson, newPass(gym, b, 3, null));
		boolean order = ba.toString().compareTo(bb.toString()) < 0;
		UUID[] d = ids(2);
		// 폐강은 예약 id순으로 알리고 32는 자기 기기와 상대 기기를 함께 잡는다.
		Phone told = phone(order ? a : b, d[1]);
		Phone thief = phone(order ? b : a, d[0]);
		assertThat(overlap(BOOKING, order ? bb : ba,
				() -> http(business(gym.admin(), gym.center(), "cancel_class", map("classId", lesson), UUID.randomUUID())),
				takeOver(thief.member(), told))).containsExactly("ok", "ok");
		gone(told);
		gone(thief);
		assertThat(text("select member_id::text from app.push_devices where token=?", told.token())).isEqualTo(idOf(thief.member()).toString());
		assertThat(notifications(gym.center(), "class_cancelled")).isEqualTo(2);
	}

	// 4. 30일 지난 알림의 정리와 기기 삭제.

	@Test
	void notificationPruneAndLogout() throws Exception {
		Gym gym = newGym("잠금 보관");
		Phone p = phone(registered(gym));
		UUID[] n = ids(3);
		for (UUID id : new UUID[] { n[2], n[0], n[1] }) {
			notice(gym, p.member(), id, Duration.ofDays(40));
			waits(p.member(), id, p.device());
		}
		assertThat(overlap("select 1 from app.notifications where id=? for update", n[1], job("select private.prune_notifications(now())"),
				as(p.member(), "select private.auth_logout(now(),?)", p.device()))).containsExactly("ok", "ok");
		gone(p);
		job("select private.prune_notifications(now())").call();
		assertThat(count("select count(*) from app.notifications where id=any(?::uuid[])", "{" + n[0] + "," + n[1] + "," + n[2] + "}")).isZero();
	}

	// 5. 자기 기기를 지운 뒤 세션을 지우는 일과 세션부터 지우는 일.

	private Phone oneWait(String name) throws Exception {
		Gym gym = newGym(name);
		Phone p = phone(registered(gym));
		announce(gym, p, "대기");
		return p;
	}

	@Test
	void logoutAndRefreshReuse() throws Exception {
		Phone p = oneWait("잠금 로그아웃");
		List<String> done = overlap(DEVICE_WAITS, p.device(), as(p.member(), "select private.auth_logout(now(),?)", p.device()),
				reuseRefresh(p.member()));
		assertThat(done).containsExactly("ok", "ok");
		gone(p);
	}

	@Test
	void withdrawalAndRefreshReuse() throws Exception {
		Phone p = oneWait("잠금 탈퇴 재사용");
		passwordConfirmed(p.member());
		assertThat(overlap(DEVICE_WAITS, p.device(), withdraw(p.member()), reuseRefresh(p.member()))).containsExactly("ok", "ok");
		gone(p);
	}

	@Test
	void withdrawalAndExpiredSessions() throws Exception {
		Phone p = oneWait("잠금 탈퇴 만료");
		Member m = anotherLogin(p.member());
		passwordConfirmed(m);
		sql("update private.auth_sessions set expires_at=now()-interval '1 minute' where id=?", session(p.member()));
		assertThat(overlap(DEVICE_WAITS, p.device(), withdraw(m), pruneSessions())).containsExactly("ok", "ok");
		gone(p);
	}

	@Test
	void withdrawalAndSendResult() throws Exception {
		Phone p = oneWait("잠금 탈퇴 발송");
		UUID sending = latest(p);
		approve(sending);
		passwordConfirmed(p.member());
		assertThat(overlap(DEVICE_WAITS, p.device(), withdraw(p.member()), unregistered(sending, p))).containsExactly("ok", "ok");
		gone(p);
	}

}
