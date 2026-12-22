package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import tools.jackson.databind.JsonNode;

/**
 * V5 수업·예약·수강권 시험의 공통 부분. 센터·관리자는 V4 도우미로 만들고, 회원은 가입 → 06 신청 → 36 승인을 거쳐 등록한다.
 * 회차 시각은 시험 시계의 기준 시각(clock.base())에서 정한다. 시계는 앞으로만 가므로 회차를 만들 때마다 그 시점의 base 를 쓴다.
 * 센터 설정은 provisionCenter 의 값(오픈 10080분·예약 마감 60분·취소 마감 120분·알림 60분 전, 대기 정원 5)이다.
 */
abstract class BookingIntegrationTestSupport extends CenterIntegrationTestSupport {

	static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

	/** 경합 시험 반복 횟수를 바꾸는 시스템 속성(Gradle 속성 concurrencyRounds 로 넘긴다. backend/README.md "시험"). */
	static final String ROUNDS_PROPERTY = "gym.test.concurrencyRounds";

	/**
	 * 경합 시험의 반복 횟수. 시스템 속성 {@value #ROUNDS_PROPERTY} 가 있으면 그 값(1 이상), 없으면 시험마다 정한 기본값이다.
	 * 회차는 반복마다 1분씩 늦춰 만들므로 오픈 창(10080분) 안에서 수천 번까지 늘릴 수 있다.
	 */
	static int rounds(int defaultRounds) {
		String value = System.getProperty(ROUNDS_PROPERTY);
		if (value == null || value.isBlank()) {
			return defaultRounds;
		}
		int n = Integer.parseInt(value.trim());
		if (n < 1 || n > 5000) {
			throw new IllegalArgumentException(ROUNDS_PROPERTY + " 는 1~5000 이어야 함: " + value);
		}
		return n;
	}

	record Member(String token, UUID centerMemberId) {
	}

	/** 센터·관리자·수업 종류 하나. */
	record Gym(UUID center, Admin admin, UUID classType) {
	}

	Gym newGym(String name) throws Exception {
		UUID center = provisionCenter(name + "-" + UUID.randomUUID());
		Admin admin = newAdmin(center);
		return new Gym(center, admin, newClassType(admin, center, "필라테스"));
	}

	/** 가입 → 신청 → 승인까지 마친 회원과 그 M. */
	Member registered(Gym gym) throws Exception {
		return registered(gym, newMemberToken());
	}

	Member registered(Gym gym, String token) throws Exception {
		return registered(gym, token, join(token, gym.center()));
	}

	Member registered(Gym gym, String token, UUID joinId) throws Exception {
		approveOk(gym.admin(), gym.center(), joinId);
		Reply link = approvedLink(gym.admin(), gym.center(), joinId);
		assertThat(link.status()).as(link.body().toString()).isEqualTo(200);
		return new Member(token, UUID.fromString(link.data().path("centerMemberId").asString()));
	}

	// ---------------------------------------------------------------- 관리자 40·41·45

	Reply createClassType(Admin admin, UUID center, String name, UUID requestId) throws Exception {
		return post("/api/v1/admin/centers/" + center + "/class-types", admin.token(),
				Map.of("name", name, "requestId", requestId.toString()));
	}

	UUID newClassType(Admin admin, UUID center, String name) throws Exception {
		Reply r = createClassType(admin, center, name, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("classTypeId").asString());
	}

	Map<String, Object> lessonBody(UUID classType, String title, Instant startsAt, Instant endsAt, int capacity,
			Integer waitCapacity, boolean visible) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("classTypeId", classType.toString());
		body.put("title", title);
		body.put("description", "시험 수업");
		body.put("instructorName", "강사");
		body.put("startsAt", startsAt.toString());
		body.put("endsAt", endsAt.toString());
		body.put("capacity", capacity);
		body.put("isVisible", visible);
		body.put("waitCapacity", waitCapacity);
		body.put("requestId", UUID.randomUUID().toString());
		return body;
	}

	Reply createClass(Admin admin, UUID center, Map<String, Object> body) throws Exception {
		return post("/api/v1/admin/centers/" + center + "/classes", admin.token(), body);
	}

	/** 지금(base)부터 startIn 뒤에 시작하는 50분 수업. */
	UUID newClass(Gym gym, Duration startIn, int capacity, Integer waitCapacity) throws Exception {
		Instant start = this.clock.base().plus(startIn);
		return newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), capacity, waitCapacity, true);
	}

	UUID newClassAt(Gym gym, Instant start, Instant end, int capacity, Integer waitCapacity, boolean visible)
			throws Exception {
		Reply r = createClass(gym.admin(), gym.center(),
				lessonBody(gym.classType(), "수업 " + start, start, end, capacity, waitCapacity, visible));
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("classId").asString());
	}

	Map<String, Object> passBody(UUID centerMember, String kind, Integer totalUses, Integer cancelLimit,
			LocalDate startsOn, LocalDate endsOn, List<UUID> classTypes) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("centerMemberId", centerMember.toString());
		body.put("name", "시험 수강권");
		body.put("kind", kind);
		body.put("startsOn", startsOn.toString());
		body.put("endsOn", endsOn.toString());
		body.put("totalUses", totalUses);
		body.put("cancelLimit", cancelLimit);
		body.put("holdDaysLimit", 0);
		body.put("holdCountLimit", 0);
		body.put("classTypeIds", classTypes.stream().map(UUID::toString).toList());
		body.put("requestId", UUID.randomUUID().toString());
		return body;
	}

	Reply issuePass(Admin admin, UUID center, Map<String, Object> body) throws Exception {
		return post("/api/v1/admin/centers/" + center + "/passes", admin.token(), body);
	}

	LocalDate today() {
		return LocalDate.ofInstant(this.clock.base(), SEOUL);
	}

	/** 오늘부터 60일, 수업 종류는 그 센터 기본 종류인 횟수권(취소 한도는 인자, NULL 이면 무제한). */
	UUID newPass(Gym gym, Member member, int uses, Integer cancelLimit) throws Exception {
		Reply r = issuePass(gym.admin(), gym.center(), passBody(member.centerMemberId(), "count", uses, cancelLimit,
				today(), today().plusDays(60), List.of(gym.classType())));
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("passId").asString());
	}

	// ---------------------------------------------------------------- 회원 13·14·16·17·18·22~25

	Reply book(String token, UUID classId, UUID passId, UUID requestId) throws Exception {
		return post("/api/v1/bookings", token, Map.of("classId", classId.toString(), "passId", passId.toString(),
				"requestId", requestId.toString()));
	}

	UUID bookOk(Member member, UUID classId, UUID passId) throws Exception {
		Reply r = book(member.token(), classId, passId, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("bookingId").asString());
	}

	Reply joinWaitlist(String token, UUID classId, UUID passId, UUID requestId) throws Exception {
		return post("/api/v1/waitlist", token, Map.of("classId", classId.toString(), "passId", passId.toString(),
				"requestId", requestId.toString()));
	}

	UUID waitOk(Member member, UUID classId, UUID passId) throws Exception {
		Reply r = joinWaitlist(member.token(), classId, passId, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("bookingId").asString());
	}

	Reply cancelBooking(String token, UUID bookingId, UUID requestId) throws Exception {
		return post("/api/v1/bookings/" + bookingId + "/cancel", token, Map.of("requestId", requestId.toString()));
	}

	Reply cancelWait(String token, UUID bookingId, UUID requestId) throws Exception {
		return post("/api/v1/waitlist/" + bookingId + "/cancel", token, Map.of("requestId", requestId.toString()));
	}

	Reply classes(String token, UUID center, LocalDate day) throws Exception {
		return call("GET", "/api/v1/centers/" + center + "/classes" + ((day == null) ? "" : "?day=" + day), token, null);
	}

	Reply detail(String token, UUID classId) throws Exception {
		return call("GET", "/api/v1/classes/" + classId, token, null);
	}

	Reply myBookings(String token, UUID center, LocalDate from, LocalDate until) throws Exception {
		return call("GET", "/api/v1/centers/" + center + "/my-bookings?fromDate=" + from + "&untilDate=" + until, token,
				null);
	}

	Reply passes(String token, UUID center) throws Exception {
		return call("GET", "/api/v1/centers/" + center + "/passes", token, null);
	}

	Reply history(String token, UUID passId) throws Exception {
		return call("GET", "/api/v1/passes/" + passId + "/history", token, null);
	}

	static String bookingStatus(UUID bookingId) throws Exception {
		return text("select status from app.bookings where id = ?", bookingId);
	}

	static Integer remaining(UUID passId) throws Exception {
		String v = text("select remaining_uses from app.passes where id = ?", passId);
		return (v == null) ? null : Integer.valueOf(v);
	}

	static long ledger(UUID bookingId, String kind) throws Exception {
		return count("select count(*) from app.pass_ledger where booking_id = ? and kind = ?", bookingId, kind);
	}

	static long notifications(UUID center, String kind) throws Exception {
		return count("select count(*) from app.notifications where center_id = ? and kind = ?", center, kind);
	}

	/**
	 * N0 불변식(05 10장): 26 0건, 확정 ≤ 정원, 횟수권 잔여 = 원장 증감 합, 확정 예약마다 차감 1, 회원 취소한 확정은 복구 1,
	 * booked·promoted 알림 수 = 확정 경로별 예약 수(수신자가 active 인 동안 생긴 것).
	 */
	static void assertInvariants(UUID center) throws Exception {
		assertThat(count("select count(*) from private.pending_commands")).as("26 커밋 0").isZero();
		assertThat(count("""
				select count(*) from app.classes l where l.center_id = ?
				   and (select count(*) from app.bookings b where b.class_id = l.id and b.status = 'confirmed') > l.capacity""",
				center)).as("정원 초과").isZero();
		assertThat(count("""
				select count(*) from app.passes p where p.center_id = ? and p.kind = 'count'
				   and p.remaining_uses <> (select sum(g.uses_delta) from app.pass_ledger g where g.pass_id = p.id)""",
				center)).as("잔여와 원장 합").isZero();
		assertThat(count("""
				select count(*) from app.bookings b join app.passes p on p.id = b.pass_id
				 where b.center_id = ? and p.kind = 'count' and b.confirmed_at is not null
				   and (select count(*) from app.pass_ledger g where g.booking_id = b.id and g.kind = 'debit') <> 1""",
				center)).as("확정마다 차감 1").isZero();
		assertThat(count("""
				select count(*) from app.bookings b join app.passes p on p.id = b.pass_id
				 where b.center_id = ? and p.kind = 'count' and b.status = 'cancelled' and b.confirmed_at is not null
				   and b.close_reason = 'member_cancel'
				   and (select count(*) from app.pass_ledger g where g.booking_id = b.id and g.kind = 'refund') <> 1""",
				center)).as("회원 취소 복구 1").isZero();
		assertThat(count("""
				select count(*) from app.bookings b where b.center_id = ? and b.status = 'confirmed' and b.wait_no is null
				   and b.confirmed_via <> 'member'""", center)).isZero();
		assertThat(notifications(center, "booked"))
			.isEqualTo(count("select count(*) from app.bookings where center_id = ? and confirmed_via = 'member'", center));
		assertThat(notifications(center, "promoted"))
			.isEqualTo(count("select count(*) from app.bookings where center_id = ? and confirmed_via = 'automatic'", center));
	}

	/**
	 * 배포 계정 연결로 센터 05 행을 잠근 채 work 를 다른 스레드에서 시작하고, holdMillis 뒤 duringHold 를 실행한 다음 잠금을 푼다.
	 * work 의 응답을 돌려준다(N5·N8·N10 의 "시험용 연결이 센터 행을 붙잡는" 재현).
	 */
	Reply whileCenterLocked(UUID center, long holdMillis, Call work, Runnable duringHold) throws Exception {
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (PreparedStatement ps = c.prepareStatement("select 1 from app.centers where id = ? for update")) {
				ps.setObject(1, center);
				ps.execute();
			}
			CountDownLatch started = new CountDownLatch(1);
			Reply[] out = new Reply[1];
			Exception[] error = new Exception[1];
			Thread t = new Thread(() -> {
				started.countDown();
				try {
					out[0] = work.run();
				}
				catch (Exception e) {
					error[0] = e;
				}
			});
			t.start();
			assertThat(started.await(10, TimeUnit.SECONDS)).isTrue();
			Thread.sleep(holdMillis);
			if (duringHold != null) {
				duringHold.run();
			}
			c.rollback();
			t.join(30_000);
			if (error[0] != null) {
				throw error[0];
			}
			return out[0];
		}
	}

	/**
	 * 잠금을 기다리는(pg_stat_activity.wait_event_type = 'Lock') 세션이 n 개 이상이 될 때까지 기다린다. 시험은 한 번에 한
	 * 클래스씩 돌므로 이 수는 시험이 만든 대기만 센다. 시험용 잠금을 붙잡은 쪽이 상대가 "줄에 섰음"을 확인할 때 쓴다.
	 */
	static void awaitLockWaiters(int n) throws Exception {
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
		while (count("select count(*) from pg_stat_activity where wait_event_type = 'Lock'") < n) {
			assertThat(System.nanoTime()).as("잠금 대기 %d개를 기다림", n).isLessThan(deadline);
			Thread.sleep(10);
		}
	}

	/** 다른 스레드에서 호출 하나를 시작한다. 결과는 {@link Pending#get()} 으로 받는다. */
	static Pending start(Call work) {
		Pending p = new Pending();
		p.thread = new Thread(() -> {
			try {
				p.reply = work.run();
			}
			catch (Exception e) {
				p.error = e;
			}
		});
		p.thread.start();
		return p;
	}

	static final class Pending {

		Thread thread;

		volatile Reply reply;

		volatile Exception error;

		Reply get() throws Exception {
			this.thread.join(30_000);
			assertThat(this.thread.isAlive()).as("호출이 30초 안에 끝나지 않음").isFalse();
			if (this.error != null) {
				throw this.error;
			}
			return this.reply;
		}

	}

	static JsonNode find(JsonNode array, String key, UUID value) {
		for (JsonNode e : array) {
			if (e.path(key).asString().equals(value.toString())) {
				return e;
			}
		}
		return null;
	}

}
