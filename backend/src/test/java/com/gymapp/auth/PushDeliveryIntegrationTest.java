package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataAccessException;

import com.gymapp.LocalOnlyNetwork;
import com.gymapp.push.PushTestAccess;

import tools.jackson.databind.JsonNode;

/** S6~S8 발송 작업자. 업체는 로컬 가짜 서버다. */
@ExtendWith(OutputCaptureExtension.class)
class PushDeliveryIntegrationTest extends PushSupport {

	private Gym gym;

	private Phone phone;

	/** 센터 하나와 휴대폰 하나인 회원. */
	private void one(String name) throws Exception {
		this.gym = newGym(name);
		this.phone = phone(registered(this.gym));
	}

	private OffsetDateTime at() {
		return odt(this.clock.base());
	}

	@Test
	void vendorSeesOnlyTokenAndOpaqueReferenceAndLogsHideSecrets(CapturedOutput output) throws Exception {
		one("비밀 센터 이름");
		UUID q = announce(this.gym, this.phone, "비밀 공지 제목");
		EXPO.scripts.add(EXPO.refuse(401, "UNAUTHORIZED"));
		tick();
		dueNow(q);
		tick();
		assertThat(state(q)).isEqualTo("sent:2:-");
		assertThat(EXPO.hits).hasSize(2).allSatisfy(hit -> {
			assertThat(hit.path()).isEqualTo("/--/api/v2/push/send");
			assertThat(hit.authorization()).isEqualTo("Bearer " + ACCESS_TOKEN);
			String n = text("select notification_id::text from app.push_outbox where id=?", q);
			assertThat(hit.body()).doesNotContain("비밀", PROFILE_NAME, "본문", "announcement", n, this.gym.center().toString(),
					this.phone.device().toString(), q.toString(), idOf(this.phone.member()).toString(),
					text("select phone from app.members where id=?", idOf(this.phone.member())));
		});
		JsonNode message = EXPO.messages().getFirst();
		// 우선순위는 플랫폼마다 다르다. 이 휴대폰은 iOS다.
		assertThat(message.propertyNames()).containsExactlyInAnyOrder("to", "data", "contentAvailable", "priority", "ttl");
		assertThat(message.path("data").propertyNames()).containsExactly("reference");
		assertThat(message.path("contentAvailable").asBoolean()).isTrue();
		assertThat(message.path("priority").asString()).isEqualTo("normal");
		assertThat(message.path("ttl").asLong()).isBetween(86_000L, 86_400L);
		sql("update app.push_devices set platform='android' where id=?", this.phone.device());
		announce(this.gym, this.phone, "안드로이드");
		tick();
		JsonNode android = EXPO.messages().getLast();
		assertThat(android.path("to").asString()).isEqualTo(this.phone.token());
		assertThat(android.propertyNames()).containsExactlyInAnyOrder("to", "data", "contentAvailable", "priority", "ttl");
		assertThat(android.path("priority").asString()).isEqualTo("high");
		assertThat(output.getAll()).contains("GYM_EXPO_ACCESS_TOKEN").doesNotContain(ACCESS_TOKEN, this.phone.token(), reference(this.phone));
		assertThatThrownBy(() -> PushTestAccess.approve(this.context, q)).isInstanceOf(java.util.NoSuchElementException.class);
	}

	@Test
	void testsCannotReachAnyOutsideAddress() throws Exception {
		one("외부 차단");
		UUID q = announce(this.gym, this.phone, "차단");
		LocalOnlyNetwork.lastBlocked = null;
		PushTestAccess.run(this.context, true, URI.create("https://exp.host/--/api/v2/push"));
		assertThat(LocalOnlyNetwork.lastBlocked).isEqualTo("exp.host");
		assertThat(state(q)).isEqualTo("pending:1:network");
		assertThat(EXPO.hits).isEmpty();
	}

	@Test
	void retriesFollowTheScheduleAndEndAfterTheSixthAttempt() throws Exception {
		one("재시도");
		UUID q = announce(this.gym, this.phone, "재시도");
		List<Long> waits = new ArrayList<>();
		for (int attempt = 1; attempt <= 6; attempt++) {
			EXPO.scripts.add(EXPO.refuse(503, "INTERNAL_SERVER_ERROR"));
			tick();
			assertThat(state(q)).isEqualTo((attempt < 6 ? "pending:" : "failed:") + attempt + ":server_error");
			if (attempt < 6) {
				waits.add(count("select round(extract(epoch from available_at-greatest(updated_at,?)))::bigint from app.push_outbox "
						+ "where id=?", at(), q));
				// 기한 전에는 다시 보내지 않는다.
				tick();
				assertThat(EXPO.hits).hasSize(attempt);
			}
			dueNow(q);
		}
		assertThat(waits).containsExactly(30L, 120L, 600L, 3600L, 21600L);
		tick();
		assertThat(EXPO.hits).hasSize(6);
		assertThat(text("select status||(lease_until is null) from app.push_outbox where id=?", q)).isEqualTo("failedtrue");
	}

	@Test
	void everyWholeRequestFailureBecomesARetryAndStopsTheRound() throws Exception {
		one("요청 실패");
		Map<String, FakeExpo.Script> cases = new java.util.LinkedHashMap<>();
		cases.put("rate_limited", EXPO.refuse(429, "TOO_MANY_REQUESTS"));
		cases.put("server_error", EXPO.refuse(500, "INTERNAL_SERVER_ERROR"));
		cases.put("unauthorized", EXPO.refuse(400, "UNAUTHORIZED"));
		cases.put("bad_response", (exchange, body) -> FakeExpo.raw(exchange, 200, "<html>점검 중</html>"));
		cases.put("bad_response ", (exchange, body) -> EXPO.reply(exchange, 200, Map.of("data", List.of())));
		cases.put("bad_response  ", (exchange, body) -> EXPO.reply(exchange, 200, Map.of("data", List.of(Map.of("status", "?")))));
		// 연결은 했지만 답이 없는 경우와, 머리글만 주고 본문을 천천히 보내는 경우
		cases.put("timeout", (exchange, body) -> Thread.sleep(2500));
		cases.put("timeout ", (exchange, body) -> {
			exchange.sendResponseHeaders(200, 100);
			for (int i = 0; i < 25; i++) {
				exchange.getResponseBody().write(' ');
				exchange.getResponseBody().flush();
				Thread.sleep(100);
			}
		});
		// 요청을 받은 뒤 답하지 않고 연결을 끊는다. 업체가 이미 보냈을 수도 있다.
		cases.put("network", (exchange, body) -> exchange.close());
		for (var item : cases.entrySet()) {
			UUID q = announce(this.gym, this.phone, "실패 " + item.getKey());
			EXPO.reset();
			EXPO.scripts.add(item.getValue());
			long start = System.nanoTime();
			tick();
			assertThat(state(q)).as(item.getKey()).isEqualTo("pending:1:" + item.getKey().strip());
			assertThat((System.nanoTime() - start) / 1_000_000).as(item.getKey()).isLessThan(2400);
			assertThat(EXPO.hits).hasSize(1);
		}
	}

	@Test
	void eachTicketIsHandledOnItsOwn() throws Exception {
		Gym g = newGym("부분 성공");
		Map<String, Phone> phones = new java.util.LinkedHashMap<>();
		for (String code : List.of("ok", "DeviceNotRegistered", "MessageTooBig", "MessageRateExceeded", "InvalidCredentials", "Unknown")) {
			Phone p = phone(registered(g));
			phones.put(code, p);
			if (!code.equals("ok")) EXPO.ticketErrors.put(p.token(), code);
		}
		// 모양이 틀린 토큰은 업체에 보내지 않는다.
		Phone odd = phone(registered(g), "모양이 틀린 토큰 " + UUID.randomUUID(), true);
		publishOk(g.admin(), g.center(), "부분", false);
		tick();
		assertThat(state(latest(phones.get("ok")))).isEqualTo("sent:1:-");
		assertThat(state(latest(phones.get("MessageTooBig")))).isEqualTo("failed:1:message_too_big");
		assertThat(state(latest(phones.get("MessageRateExceeded")))).isEqualTo("pending:1:message_rate_exceeded");
		assertThat(state(latest(phones.get("InvalidCredentials")))).isEqualTo("failed:1:invalid_credentials");
		assertThat(state(latest(phones.get("Unknown")))).isEqualTo("failed:1:vendor_error");
		for (Phone gone : List.of(phones.get("DeviceNotRegistered"), odd)) {
			assertThat(count("select count(*) from app.push_devices where id=?", gone.device())).isZero();
			assertThat(count("select count(*) from app.push_outbox where device_id=?", gone.device())).isZero();
			assertThat(count("select count(*) from app.notifications where member_id=?", idOf(gone.member()))).isPositive();
		}
		assertThat(EXPO.messages()).noneMatch(m -> m.path("to").asString().equals(odd.token()));
	}

	@Test
	void oneRejectedMessageDoesNotBlockTheOthersInTheRequest() throws Exception {
		Gym g = newGym("거절 분리");
		List<Phone> phones = new ArrayList<>();
		for (int i = 0; i < 7; i++) phones.add(phone(registered(g)));
		String poison = phones.get(3).token();
		publishOk(g.admin(), g.center(), "거절", false);
		// 다른 프로젝트의 토큰이 섞이면 업체는 요청 전체를 거절한다.
		FakeExpo.Script script = (exchange, body) -> {
			for (JsonNode m : body) {
				if (m.path("to").asString().equals(poison)) {
					EXPO.refuse(400, "PUSH_TOO_MANY_EXPERIENCE_IDS").answer(exchange, body);
					return;
				}
			}
			EXPO.reply(exchange, 200, Map.of("data", EXPO.tickets(body)));
		};
		for (int i = 0; i < 20; i++) EXPO.scripts.add(script);
		tick();
		for (int i = 0; i < 7; i++) {
			assertThat(state(latest(phones.get(i)))).isEqualTo(i == 3 ? "failed:1:rejected" : "sent:1:-");
		}
	}

	@Test
	void invalidTokenRemovesOnlyTheSameRegistration() throws Exception {
		one("무효 토큰");
		Phone other = phone(anotherLogin(this.phone.member()));
		UUID q = announce(this.gym, this.phone, "무효");
		EXPO.ticketErrors.put(this.phone.token(), "DeviceNotRegistered");
		// 업체가 답하기 직전에 앱이 같은 토큰을 다시 등록했다.
		EXPO.scripts.add(EXPO.after(body -> {
			try {
				return phone(this.phone.member(), this.phone.token(), false);
			}
			catch (Exception ex) {
				throw new IllegalStateException(ex);
			}
		}));
		tick();
		assertThat(state(q)).isEqualTo("failed:1:device_not_registered");
		assertThat(count("select count(*) from app.push_devices where id in (?,?)", this.phone.device(), other.device())).isEqualTo(2);
		// 답하기 직전에 새 토큰으로 바꿨다. 옛 발송은 이미 없고 새 등록은 그대로다.
		announce(this.gym, this.phone, "교체");
		AtomicReference<Phone> fresh = new AtomicReference<>();
		EXPO.scripts.add(EXPO.after(body -> {
			try {
				fresh.set(phone(this.phone.member()));
			}
			catch (Exception ex) {
				throw new IllegalStateException(ex);
			}
			return null;
		}));
		tick();
		assertThat(count("select count(*) from app.push_devices where id=?", fresh.get().device())).isOne();
		assertThat(count("select count(*) from app.push_outbox where device_id=?", fresh.get().device())).isZero();
		// 그대로인 등록은 지운다.
		EXPO.ticketErrors.put(fresh.get().token(), "DeviceNotRegistered");
		announce(this.gym, fresh.get(), "삭제");
		tick();
		assertThat(count("select count(*) from app.push_devices where id=?", fresh.get().device())).isZero();
		assertThat(count("select count(*) from app.push_devices where id=?", other.device())).isOne();
	}

	@Test
	void claimAndApprovalHappenOnceAndLateResultsChangeNothing() throws Exception {
		one("점유");
		UUID q = announce(this.gym, this.phone, "점유");
		String session = text("select session_id::text from app.push_devices where id=?", this.phone.device());
		OffsetDateTime registered = this.database.queryForObject("select clock_timestamp()", OffsetDateTime.class);
		assertThat(call(at(), "private.claim_push", q, 60)).contains("1");
		assertThat(call(at(), "private.claim_push", q, 60)).isEqualTo("[]");
		Object[] result = { q, 1, "sent", null, this.phone.device(), UUID.fromString(session), registered, null };
		// 승인 전 결과, 다른 시도 번호, 두 번째 승인은 모두 0건이다.
		assertThat(finish(result)).isZero();
		assertThat(call(at(), "private.prepare_push", q, 2)).isEqualTo("[]");
		List<String> approvals = new ArrayList<>();
		try (var pool = Executors.newFixedThreadPool(4)) {
			CountDownLatch go = new CountDownLatch(1);
			var work = java.util.stream.IntStream.range(0, 4).mapToObj(i -> pool.submit(() -> {
				go.await();
				return call(at(), "private.prepare_push", q, 1);
			})).toList();
			go.countDown();
			for (var f : work) approvals.add(f.get(20, TimeUnit.SECONDS));
		}
		assertThat(approvals).filteredOn(a -> a.contains("ready")).hasSize(1);
		assertThat(approvals).filteredOn(a -> a.equals("[]")).hasSize(3);
		// 점유가 끝나면 다시 점유할 수 있고 옛 시도의 결과는 반영되지 않는다.
		expireLease(q);
		assertThat(finish(result)).isZero();
		assertThat(PushTestAccess.due(this.context)).contains(q);
		assertThat(call(at(), "private.claim_push", q, 60)).contains("2");
		assertThat(text("select coalesce(approved_attempt::text,'-') from app.push_outbox where id=?", q)).isEqualTo("-");
		assertThat(finish(result)).isZero();
		result[2] = "unregistered";
		result[3] = "device_not_registered";
		assertThat(finish(result)).isZero();
		assertThat(count("select count(*) from app.push_devices where id=?", this.phone.device())).isOne();
		assertThat(state(q)).isEqualTo("sending:2:-");
	}

	private int finish(Object... args) {
		Object[] all = new Object[args.length + 1];
		all[0] = at();
		System.arraycopy(args, 0, all, 1, args.length);
		return this.database.queryForObject("select private.finish_push(?,?,?,?,cast(? as text),?,?,?,cast(? as text))", Integer.class, all);
	}

	@Test
	void twoWorkersTogetherSendEachRowOnce() throws Exception {
		Gym g = newGym("작업자 둘");
		for (int i = 0; i < 5; i++) phone(registered(g));
		for (int i = 0; i < 30; i++) publishOk(g.admin(), g.center(), "동시 " + i, false);
		assertThat(PushTestAccess.due(this.context)).hasSize(150);
		try (var pool = Executors.newFixedThreadPool(2)) {
			var work = List.of(pool.submit(this::tick), pool.submit(this::tick));
			for (var f : work) f.get(60, TimeUnit.SECONDS);
		}
		// 둘 중 늦게 끝난 쪽이 남은 것까지 보낸다. 참조는 보낼 때마다 새로 만들므로 토큰과 건수로 센다.
		tick();
		assertThat(EXPO.messages()).hasSize(150);
		assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=? "
				+ "and q.status='sent' and q.attempts=1", g.center())).isEqualTo(150);
		assertThat(EXPO.hits).allSatisfy(h -> assertThat(EXPO.mapper.readTree(h.body()).size()).isLessThanOrEqualTo(100));
	}

	@Test
	void stoppedWorkerIsPickedUpAfterTheLeaseAndCrashesDoNotLoopForever() throws Exception {
		one("중단 복구");
		UUID claimed = announce(this.gym, this.phone, "점유 뒤 중단");
		assertThat(call(at(), "private.claim_push", claimed, 60)).contains("1");
		UUID approved = announce(this.gym, this.phone, "승인 뒤 중단");
		PushTestAccess.approve(this.context, approved);
		tick();
		assertThat(EXPO.messages()).isEmpty();
		expireLease(claimed);
		expireLease(approved);
		tick();
		assertThat(EXPO.messages()).hasSize(2);
		assertThat(state(claimed)).isEqualTo("sent:2:-");
		assertThat(state(approved)).isEqualTo("sent:2:-");
		UUID loop = announce(this.gym, this.phone, "계속 중단");
		for (int i = 1; i <= 6; i++) {
			assertThat(call(at(), "private.claim_push", loop, 60)).contains(String.valueOf(i));
			expireLease(loop);
		}
		tick();
		assertThat(state(loop)).isEqualTo("failed:6:lease_expired");
		assertThat(EXPO.messages()).hasSize(2);
	}

	@Test
	void databaseTransactionIsNotOpenWhileTheVendorAnswers() throws Exception {
		one("거래 분리");
		UUID q = announce(this.gym, this.phone, "거래");
		AtomicReference<String> during = new AtomicReference<>();
		EXPO.scripts.add(EXPO.after(body -> {
			try {
				during.set(text("select count(*) filter (where state<>'idle')||':'||(select status||attempts from app.push_outbox where id=?) "
						+ "from pg_stat_activity where usename='gym_app'", q));
			}
			catch (Exception ex) {
				throw new IllegalStateException(ex);
			}
			return null;
		}));
		tick();
		assertThat(during.get()).isEqualTo("0:sending1");
		assertThat(state(q)).isEqualTo("sent:1:-");
	}

	@Test
	void everyStopConditionBeforePreparationSkipsWithoutCallingTheVendor() throws Exception {
		Map<String, FakeWork> stops = new java.util.LinkedHashMap<>();
		stops.put("전체 끔", (p, q) -> ok(preferences(p.member().token(), false, null, UUID.randomUUID())));
		stops.put("종류 끔", (p, q) -> ok(preferences(p.member().token(), null, List.of(map("kind", "announcement", "enabled", false)),
				UUID.randomUUID())));
		stops.put("만료된 로그인", (p, q) -> sql("update private.auth_sessions set expires_at=now() where id=(select session_id from app.push_devices "
				+ "where id=?)", p.device()));
		stops.put("끊긴 연결", (p, q) -> sql("update app.center_members set status='disconnected',disconnected_at=now(),sort_order=null where id=?",
				p.member().centerMemberId()));
		stops.put("30일 지난 알림", (p, q) -> age(q, "30 days"));
		stops.put("하루 지난 알림", (p, q) -> age(q, "24 hours"));
		for (var stop : stops.entrySet()) {
			one("중단 " + stop.getKey());
			UUID q = announce(this.gym, this.phone, stop.getKey());
			stop.getValue().run(this.phone, q);
			tick();
			assertThat(state(q)).as(stop.getKey()).isEqualTo("skipped:1:" + (stop.getKey().contains("지난") ? "expired" : "not_receivable"));
		}
		// 로그아웃, 기기 교체, 다른 회원으로 계정 전환, 탈퇴는 발송 대기 자체가 사라진다.
		one("중단 로그아웃");
		UUID out = announce(this.gym, this.phone, "로그아웃");
		assertThat(logout(this.phone.member().token(), this.phone.device()).status()).isEqualTo(200);
		assertThat(count("select count(*) from app.push_outbox where id=?", out)).isZero();
		one("중단 교체");
		UUID replaced = announce(this.gym, this.phone, "교체");
		phone(this.phone.member());
		assertThat(count("select count(*) from app.push_outbox where id=?", replaced)).isZero();
		one("중단 전환");
		UUID switched = announce(this.gym, this.phone, "전환");
		phone(registered(newGym("전환 상대")), this.phone.token(), true);
		assertThat(count("select count(*) from app.push_outbox where id=?", switched)).isZero();
		one("중단 탈퇴");
		UUID left = announce(this.gym, this.phone, "탈퇴");
		assertThat(withdrawNow(this.phone.member().token()).status()).isEqualTo(200);
		assertThat(count("select count(*) from app.push_outbox where id=?", left)).isZero();
		tick();
		assertThat(EXPO.messages()).isEmpty();
	}

	private interface FakeWork {

		void run(Phone phone, UUID outbox) throws Exception;

	}

	private static void age(UUID outbox, String by) throws Exception {
		// 공통 시각 트리거가 created_at을 지키므로 시험에서만 잠시 끈다.
		sql("alter table app.notifications disable trigger notifications_set_row_timestamps");
		try {
			sql("update app.notifications set created_at=clock_timestamp()-?::interval where id=(select notification_id from app.push_outbox where id=?)",
					by, outbox);
		}
		finally {
			sql("alter table app.notifications enable trigger notifications_set_row_timestamps");
		}
	}

	/** 시작 몇 시간 전의 수업 알림 하나와 그 발송 대기. */
	private UUID classReminder() throws Exception {
		UUID pass = newPass(this.gym, this.phone.member(), 3, null);
		UUID lesson = newClass(this.gym, Duration.ofHours(3), 3, 0);
		bookOk(this.phone.member(), lesson, pass);
		sql("update app.push_outbox set status='skipped' where status='pending'");
		this.database.queryForObject("select private.call_system_command(?,'remind_classes',?)", Integer.class, at().plusHours(2), this.gym.center());
		return UUID.fromString(text("select q.id::text from app.push_outbox q join app.notifications n on n.id=q.notification_id "
				+ "where q.device_id=? and n.kind='class_reminder'", this.phone.device()));
	}

	@Test
	void classReminderStopsExactlyAtTheStart() throws Exception {
		one("시작 경계");
		UUID q = classReminder();
		OffsetDateTime start = this.database.queryForObject("select ?::timestamptz", OffsetDateTime.class,
				odt(this.clock.base().plus(Duration.ofHours(3))));
		assertThat(call(start.minusSeconds(30), "private.claim_push", q, 60)).contains("1");
		String justBefore = call(start.minusNanos(1000), "private.prepare_push", q, 1);
		assertThat(justBefore).contains("ready");
		// 승인한 뒤 시작했다. 수신과 복귀 모두 직전까지만 준다.
		String target = text("select id||'\",\"'||session_id||'\",\"'||registered_at from app.push_devices where id=?", this.phone.device());
		String[] parts = target.split("\",\"");
		String fixed = "'" + q + "','" + parts[0] + "','" + parts[1] + "','" + parts[2] + "','infinity','" + this.phone.device() + "')::text";
		for (OffsetDateTime t : List.of(start.minusNanos(1000), start, start.plusSeconds(1))) {
			int expected = t.isBefore(start) ? 1 : 0;
			JsonNode read = this.objectMapper.readTree(asMember(this.phone.member(), "select private.read_push('" + t + "'," + fixed));
			JsonNode resumed = this.objectMapper.readTree(asMember(this.phone.member(),
					"select private.resume_push('" + t + "','" + this.phone.device() + "')::text"));
			assertThat(read.size()).as("E6 " + t).isEqualTo(expected);
			assertThat(resumed.size()).as("E7 " + t).isEqualTo(expected);
		}
		// 정각부터는 준비도 승인하지 않는다.
		expireLease(q);
		assertThat(call(start.minusSeconds(30), "private.claim_push", q, 60)).contains("2");
		assertThat(call(start, "private.prepare_push", q, 2)).contains("skipped");
		assertThat(state(q)).isEqualTo("skipped:2:not_receivable");
		assertThat(ids(inbox(this.phone.member().token(), this.gym.center()), "kind")).contains("class_reminder");
	}

	@Test
	void signalForAClassLivesOnlyUntilItsStart() throws Exception {
		one("신호 수명");
		classReminder();
		tick();
		assertThat(EXPO.messages()).hasSize(1);
		assertThat(EXPO.messages().getFirst().path("ttl").asLong()).isBetween(10_700L, 10_800L);
	}

	@Test
	void disabledServerEndsLeftoversAndOldBacklogNeverBursts() throws Exception {
		one("꺼짐");
		UUID waiting = announce(this.gym, this.phone, "남은 대기");
		UUID later = announce(this.gym, this.phone, "재시도 대기");
		sql("update app.push_outbox set available_at=now()+interval '6 hours',attempts=5 where id=?", later);
		UUID stuck = announce(this.gym, this.phone, "멈춘 점유");
		assertThat(call(at(), "private.claim_push", stuck, 60)).contains("1");
		expireLease(stuck);
		UUID busy = announce(this.gym, this.phone, "진행 중");
		assertThat(call(at(), "private.claim_push", busy, 60)).contains("1");
		PushTestAccess.run(this.context, false, EXPO.url());
		assertThat(state(waiting)).isEqualTo("skipped:0:disabled");
		assertThat(state(later)).isEqualTo("skipped:5:disabled");
		assertThat(state(stuck)).isEqualTo("skipped:1:disabled");
		assertThat(state(busy)).isEqualTo("sending:1:-");
		// 켜져 있어도 하루 넘게 밀린 대기는 보내지 않고 끝낸다.
		UUID old = announce(this.gym, this.phone, "밀림");
		sql("update app.push_outbox set available_at=now()-interval '24 hours' where id=?", old);
		tick();
		assertThat(state(old)).isEqualTo("skipped:0:expired");
		assertThat(EXPO.hits).isEmpty();
	}

	@Test
	void receiptsConfirmRemoveOrRetry() throws Exception {
		Gym g = newGym("영수증");
		Map<String, Phone> phones = new java.util.LinkedHashMap<>();
		for (String code : List.of("ok", "DeviceNotRegistered", "MessageRateExceeded", "MismatchSenderId", "none", "refreshed")) {
			phones.put(code, phone(registered(g)));
		}
		publishOk(g.admin(), g.center(), "영수증", false);
		tick();
		tick();
		assertThat(EXPO.hits).noneMatch(h -> h.path().endsWith("getReceipts"));
		for (var p : phones.entrySet()) {
			String ticket = text("select ticket_id from app.push_outbox where id=?", latest(p.getValue()));
			if (!p.getKey().equals("none")) EXPO.receipts.put(ticket, p.getKey().equals("refreshed") ? "DeviceNotRegistered" : p.getKey());
		}
		assertThat(count("select count(*) from app.push_outbox where ticket_id is not null and receipt_due_at-ticket_at=interval '15 minutes'"))
			.isEqualTo(6);
		Phone refreshed = phones.get("refreshed");
		phone(refreshed.member(), refreshed.token(), false);
		sql("update app.push_outbox set receipt_due_at=now() where ticket_id is not null");
		// 영수증 조회가 실패하면 상태를 바꾸지 않는다.
		EXPO.scripts.add(EXPO.refuse(500, "INTERNAL_SERVER_ERROR"));
		tick();
		assertThat(count("select count(*) from app.push_outbox where ticket_id is not null")).isEqualTo(6);
		sql("update app.push_outbox set receipt_due_at=now() where ticket_id is not null");
		tick();
		assertThat(state(latest(phones.get("ok")))).isEqualTo("sent:1:-");
		assertThat(count("select count(*) from app.push_devices where id=?", phones.get("DeviceNotRegistered").device())).isZero();
		assertThat(state(latest(phones.get("MessageRateExceeded")))).isEqualTo("pending:1:message_rate_exceeded");
		assertThat(state(latest(phones.get("MismatchSenderId")))).isEqualTo("failed:1:mismatch_sender_id");
		assertThat(count("select count(*) from app.push_devices where id=?", refreshed.device())).isOne();
		assertThat(state(latest(refreshed))).isEqualTo("failed:1:device_not_registered");
		// 아직 없는 영수증은 15분 뒤 다시 묻고 하루가 지나면 그만둔다.
		UUID none = latest(phones.get("none"));
		assertThat(count("select count(*) from app.push_outbox where id=? and receipt_due_at>now()+interval '14 minutes'", none)).isOne();
		sql("update app.push_outbox set receipt_due_at=now(),ticket_at=now()-interval '24 hours' where id=?", none);
		int asked = EXPO.hits.size();
		tick();
		assertThat(EXPO.hits).hasSize(asked);
		assertThat(text("select status||coalesce(ticket_id,'-') from app.push_outbox where id=?", none)).isEqualTo("sent-");
	}

	@Test
	void slowVendorDoesNotDelayMembersStaffOrJobs() throws Exception {
		one("느린 업체");
		CountDownLatch release = new CountDownLatch(1);
		CountDownLatch reached = new CountDownLatch(1);
		for (int i = 0; i < 50; i++) {
			EXPO.scripts.add((exchange, body) -> {
				reached.countDown();
				release.await(20, TimeUnit.SECONDS);
			});
		}
		try (AutoCloseable worker = PushTestAccess.worker(this.context, EXPO.url())) {
			announce(this.gym, this.phone, "느림");
			assertThat(reached.await(10, TimeUnit.SECONDS)).isTrue();
			long start = System.nanoTime();
			for (int i = 0; i < 10; i++) {
				ok(myCenters(this.phone.member().token()));
				publishOk(this.gym.admin(), this.gym.center(), "계속 " + i, false);
				this.database.queryForObject("select private.call_system_command(?,'expire_waits',?)", Integer.class, at(), this.gym.center());
			}
			long millis = (System.nanoTime() - start) / 1_000_000;
			System.out.println("V37 업체가 멈춘 동안 조회·게시·정기 작업 30회 " + millis + "ms");
			assertThat(millis).isLessThan(5000);
		}
		finally {
			release.countDown();
			EXPO.scripts.clear();
		}
		// 닫을 때 진행하던 요청은 시간 초과로 적히고 점유를 남기지 않는다.
		assertThat(count("select count(*) from app.push_outbox where status='sending'")).isZero();
	}

	@Test
	void workerRunsOnItsOwnThread() throws Exception {
		one("작업자 스레드");
		try (AutoCloseable worker = PushTestAccess.worker(this.context, EXPO.url())) {
			UUID q = announce(this.gym, this.phone, "자동");
			long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
			while (!state(q).startsWith("sent") && System.nanoTime() < until) Thread.sleep(50);
			assertThat(state(q)).isEqualTo("sent:1:-");
		}
	}

	@Test
	void requestsWithAnActorCannotRunTheWorkerFunctions() throws Exception {
		one("문맥");
		UUID q = announce(this.gym, this.phone, "문맥");
		for (String query : List.of("select private.due_push(now(),1)", "select private.claim_push(now(),'" + q + "',60)",
				"select private.prepare_push(now(),'" + q + "',1)", "select private.close_push(now(),true,1)",
				"select private.claim_receipts(now(),1)")) {
			assertThatThrownBy(() -> asMember(this.phone.member(), query)).hasMessageContaining("요청 문맥에서 정기 작업 실행 불가");
		}
		assertThatThrownBy(() -> this.database.queryForList("select * from app.push_outbox")).isInstanceOf(DataAccessException.class);
		assertThat(state(q)).isEqualTo("pending:0:-");
	}

}
