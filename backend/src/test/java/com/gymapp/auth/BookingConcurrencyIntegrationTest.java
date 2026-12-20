package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

/**
 * V5 동시성(05 10장 N 시험 중 이번 범위). 실제 스레드를 한 신호(CountDownLatch)로 함께 출발시켜 센터 행 잠금과 재집계가
 * 정원 초과·이중 차감 없이 한 결과만 남기는지, 교착·500 이 없는지 본다. 모든 경우 끝에 N0 불변식을 확인한다.
 */
class BookingConcurrencyIntegrationTest extends BookingIntegrationTestSupport {

	/** N1: 정원 1 에 20명이 동시에 22. 성공 1, 나머지 CLASS_FULL, 자동 대기 0, 실패자 효과 0. */
	@Test
	void n1TwentyMembersRaceForOneSeat() throws Exception {
		Gym gym = newGym("N1");
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, null);
		List<Member> members = new ArrayList<>();
		List<UUID> passes = new ArrayList<>();
		for (int i = 0; i < 20; i++) {
			Member m = registered(gym);
			members.add(m);
			passes.add(newPass(gym, m, 2, null));
		}
		List<Reply> replies = concurrently(20,
				i -> () -> book(members.get(i).token(), lesson, passes.get(i), UUID.randomUUID()));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(1);
		assertThat(replies).filteredOn(r -> r.status() != 200).allSatisfy(r -> assertFailure(r, 409, "CLASS_FULL"));
		assertThat(count("select count(*) from app.bookings where class_id = ?", lesson)).isEqualTo(1);
		assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'waiting'", lesson)).isZero();
		assertThat(count("select count(*) from app.pass_ledger g join app.passes p on p.id = g.pass_id "
				+ "where p.center_id = ? and g.kind = 'debit'", gym.center())).isEqualTo(1);
		assertThat(notifications(gym.center(), "booked")).isEqualTo(1);
		assertInvariants(gym.center());
	}

	/** N1 변형: 요청마다 판정 시각을 0~50ms 흔들어 t 순서와 잠금 순서가 어긋나도 정원 3 에 10명 → 확정 3. */
	@Test
	void n1WithJitteredClockStillFillsExactlyCapacity() throws Exception {
		Gym gym = newGym("N1지터");
		UUID lesson = newClass(gym, Duration.ofDays(1), 3, null);
		List<Member> members = new ArrayList<>();
		List<UUID> passes = new ArrayList<>();
		for (int i = 0; i < 10; i++) {
			Member m = registered(gym);
			members.add(m);
			passes.add(newPass(gym, m, 1, null));
		}
		List<Reply> replies = withJitter(() -> concurrently(10,
				i -> () -> book(members.get(i).token(), lesson, passes.get(i), UUID.randomUUID())));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(3);
		assertThat(replies).filteredOn(r -> r.status() != 200).allSatisfy(r -> assertFailure(r, 409, "CLASS_FULL"));
		assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'confirmed'", lesson))
			.isEqualTo(3);
		assertInvariants(gym.center());
	}

	/** N2: 같은 권의 마지막 1회로 맞닿은 두 수업을 동시에. 한 건만 확정·차감, 다른 건 PASS_EXHAUSTED, 잔여 0. */
	@Test
	void n2LastUseOfOnePassCannotBeSpentTwice() throws Exception {
		Gym gym = newGym("N2");
		Member m = registered(gym);
		Instant s = this.clock.base().plus(Duration.ofDays(1));
		UUID first = newClassAt(gym, s, s.plus(Duration.ofMinutes(60)), 5, null, true);
		UUID second = newClassAt(gym, s.plus(Duration.ofMinutes(60)), s.plus(Duration.ofMinutes(120)), 5, null, true);
		for (int round = 0; round < 3; round++) {
			UUID pass = newPass(gym, m, 1, null);
			List<Reply> replies = concurrently(2,
					i -> () -> book(m.token(), (i == 0) ? first : second, pass, UUID.randomUUID()));
			assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(1);
			assertFailure(replies.stream().filter(r -> r.status() != 200).findFirst().orElseThrow(), 409,
					"PASS_EXHAUSTED");
			assertThat(remaining(pass)).isZero();
			// 다음 회차를 위해 확정 건을 취소(복구)한다
			UUID b = UUID.fromString(replies.stream().filter(r -> r.status() == 200).findFirst().orElseThrow()
				.data().path("bookingId").asString());
			assertThat(cancelBooking(m.token(), b, UUID.randomUUID()).status()).isEqualTo(200);
		}
		assertInvariants(gym.center());
	}

	/** N3: 정원 1 에 A 확정. A 의 23 과 B 의 22 를 동시에. 취소 선착이면 B 확정, 예약 선착이면 B CLASS_FULL. 초과 0. */
	@Test
	void n3CancelAndBookRace() throws Exception {
		Gym gym = newGym("N3");
		for (int round = 0; round < 5; round++) {
			Member a = registered(gym);
			Member b = registered(gym);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusHours(round), 1, null);
			UUID passA = newPass(gym, a, 2, null);
			UUID passB = newPass(gym, b, 2, null);
			UUID ba = bookOk(a, lesson, passA);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? cancelBooking(a.token(), ba, UUID.randomUUID())
					: book(b.token(), lesson, passB, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.get(0).body().toString()).isEqualTo(200);
			assertThat(remaining(passA)).isEqualTo(2);
			if (replies.get(1).status() == 200) {
				assertThat(remaining(passB)).isEqualTo(1);
			}
			else {
				assertFailure(replies.get(1), 409, "CLASS_FULL");
				assertThat(remaining(passB)).isEqualTo(2);
			}
		}
		assertInvariants(gym.center());
	}

	/** N4: 정원 1 에 A 확정, B 대기 1번. A 의 23 과 B 의 25 를 동시에. B 차감은 승격된 경우에만 1회. */
	@Test
	void n4CancelAndCancelWaitRace() throws Exception {
		Gym gym = newGym("N4");
		int promoted = 0;
		for (int round = 0; round < 6; round++) {
			Member a = registered(gym);
			Member b = registered(gym);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusHours(round), 1, null);
			UUID passA = newPass(gym, a, 2, null);
			UUID passB = newPass(gym, b, 2, null);
			UUID ba = bookOk(a, lesson, passA);
			UUID wb = waitOk(b, lesson, passB);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? cancelBooking(a.token(), ba, UUID.randomUUID())
					: cancelWait(b.token(), wb, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.get(0).body().toString()).isEqualTo(200);
			if (replies.get(1).status() == 200) {
				assertThat(bookingStatus(wb)).isEqualTo("cancelled");
				assertThat(remaining(passB)).isEqualTo(2);
				assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'confirmed'", lesson))
					.isZero();
			}
			else {
				assertFailure(replies.get(1), 409, "STATE_CHANGED");
				assertThat(bookingStatus(wb)).isEqualTo("confirmed");
				assertThat(ledger(wb, "debit")).isEqualTo(1);
				assertThat(remaining(passB)).isEqualTo(1);
				promoted++;
			}
		}
		assertThat(notifications(gym.center(), "promoted")).isEqualTo(promoted);
		assertInvariants(gym.center());
	}

	/**
	 * N5(a): 취소 마감 T 직전에 진입한 취소를 센터 잠금으로 T 뒤까지(1.2초, lock_timeout 2초 미만) 붙잡았다 풀면 진입 시각 t 로
	 * 판정해 허용되고 closed_at = t, 대기자는 승격된다. (b) T 정각 진입은 CANCEL_CLOSED, 효과 0.
	 */
	@Test
	void n5CancelEnteredBeforeDeadlineIsJudgedAtEntryTime() throws Exception {
		Gym gym = newGym("N5");
		Member a = registered(gym);
		Member b = registered(gym);
		// 취소 마감 T = 시작 − 120분 = 지금 + 1초
		Instant start = this.clock.base().plus(Duration.ofMinutes(120)).plusSeconds(1);
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), 1, null, true);
		UUID passA = newPass(gym, a, 2, null);
		UUID passB = newPass(gym, b, 2, null);
		UUID ba = bookOk(a, lesson, passA);
		UUID wb = waitOk(b, lesson, passB);
		Instant entered = this.clock.base();
		Reply held = whileCenterLocked(gym.center(), 1200, () -> cancelBooking(a.token(), ba, UUID.randomUUID()),
				() -> this.clock.advance(Duration.ofSeconds(2)));
		assertThat(held.status()).as(held.body().toString()).isEqualTo(200);
		assertThat(text("select closed_at = ? from app.bookings where id = ?", odt(entered), ba)).isEqualTo("t");
		assertThat(bookingStatus(wb)).isEqualTo("confirmed");

		// (b) 정각 진입: 새 회차의 취소 마감을 지금(t)과 같게 둔다(시작 = 지금 + 120분).
		Member c = registered(gym);
		UUID passC = newPass(gym, c, 2, null);
		Instant edge = this.clock.base().plus(Duration.ofMinutes(120));
		UUID lesson2 = newClassAt(gym, edge, edge.plus(Duration.ofMinutes(50)), 1, null, true);
		UUID bc = bookOk(c, lesson2, passC);
		assertFailure(cancelBooking(c.token(), bc, UUID.randomUUID()), 409, "CANCEL_CLOSED");
		assertThat(bookingStatus(bc)).isEqualTo("confirmed");
		assertThat(remaining(passC)).isEqualTo(1);
		assertInvariants(gym.center());
	}

	/** N5-o(c): 오픈 O 직전 진입한 예약을 잠금으로 O 뒤까지 붙잡아도 진입 시각으로 판정해 NOT_OPEN, 효과 0. */
	@Test
	void n5oBookingEnteredBeforeOpenStaysNotOpenAfterWaiting() throws Exception {
		Gym gym = newGym("N5o");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 2, null);
		UUID lesson = newClass(gym, Duration.ofMinutes(10080).plusSeconds(1), 3, null);
		Reply held = whileCenterLocked(gym.center(), 1200, () -> book(m.token(), lesson, pass, UUID.randomUUID()),
				() -> this.clock.advance(Duration.ofSeconds(2)));
		assertFailure(held, 409, "NOT_OPEN");
		assertThat(count("select count(*) from app.bookings where class_id = ?", lesson)).isZero();
		// 시계가 O 를 지난 뒤의 새 진입은 성공
		assertThat(book(m.token(), lesson, pass, UUID.randomUUID()).status()).isEqualTo(200);
		assertInvariants(gym.center());
	}

	/** N5-b(a): 예약 마감 B 직전 진입한 예약을 잠금으로 B 뒤까지 붙잡아도 진입 시각으로 판정해 성공, 확정 시각이 진입 시각. */
	@Test
	void n5bBookingEnteredBeforeCloseSucceedsAfterWaiting() throws Exception {
		Gym gym = newGym("N5b");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 2, null);
		// 예약 마감 = 시작 − 60분 = 지금 + 1초
		UUID lesson = newClass(gym, Duration.ofMinutes(60).plusSeconds(1), 3, null);
		Instant entered = this.clock.base();
		Reply held = whileCenterLocked(gym.center(), 1200, () -> book(m.token(), lesson, pass, UUID.randomUUID()),
				() -> this.clock.advance(Duration.ofSeconds(2)));
		assertThat(held.status()).as(held.body().toString()).isEqualTo(200);
		UUID b = UUID.fromString(held.data().path("bookingId").asString());
		assertThat(text("select confirmed_at = ? from app.bookings where id = ?", odt(entered), b)).isEqualTo("t");
		// 시계가 B 를 지난 뒤의 새 진입은 BOOKING_CLOSED
		Member late = registered(gym);
		assertFailure(book(late.token(), lesson, newPass(gym, late, 2, null), UUID.randomUUID()), 409, "BOOKING_CLOSED");
		assertInvariants(gym.center());
	}

	/** N6: 같은 R 로 같은 22 를 동시에 5번 → 모두 같은 B, 확정·차감·알림 각 1. */
	@Test
	void n6SameRequestKeyConcurrentlyHasOneEffect() throws Exception {
		Gym gym = newGym("N6");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		UUID r = UUID.randomUUID();
		List<Reply> replies = concurrently(5, i -> () -> book(m.token(), lesson, pass, r));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(5);
		assertThat(replies.stream().map(x -> x.data().path("bookingId").asString()).distinct().count()).isEqualTo(1);
		assertThat(count("select count(*) from app.bookings where class_id = ?", lesson)).isEqualTo(1);
		assertThat(remaining(pass)).isEqualTo(2);
		assertThat(notifications(gym.center(), "booked")).isEqualTo(1);
		assertInvariants(gym.center());
	}

	/** N8(a): 센터 행을 3초 붙잡는 동안 22 → TEMPORARILY_UNAVAILABLE, 효과 0·25 없음, 풀린 뒤 같은 R 재전송은 성공. */
	@Test
	void n8LockTimeoutIsTemporaryAndLeavesNoEffect() throws Exception {
		Gym gym = newGym("N8");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		UUID r = UUID.randomUUID();
		Reply held = whileCenterLocked(gym.center(), 3000, () -> book(m.token(), lesson, pass, r), null);
		assertFailure(held, 503, "TEMPORARILY_UNAVAILABLE");
		assertThat(held.body().path("error").path("retryable").asBoolean()).isTrue();
		assertThat(count("select count(*) from app.bookings where class_id = ?", lesson)).isZero();
		assertThat(count("select count(*) from app.command_results where request_id = ?", r)).isZero();
		Reply retry = book(m.token(), lesson, pass, r);
		assertThat(retry.status()).as(retry.body().toString()).isEqualTo(200);
		assertInvariants(gym.center());
	}

	/** N9: 대기 정원 1 인 만석 수업에 두 명이 동시에 24. 하나만 waiting, 다른 쪽 WAITLIST_CLOSED. */
	@Test
	void n9TwoMembersRaceForOneWaitSlot() throws Exception {
		Gym gym = newGym("N9");
		for (int round = 0; round < 4; round++) {
			Member a = registered(gym);
			Member b = registered(gym);
			Member c = registered(gym);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusHours(round), 1, 1);
			bookOk(a, lesson, newPass(gym, a, 2, null));
			UUID passB = newPass(gym, b, 2, null);
			UUID passC = newPass(gym, c, 2, null);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? joinWaitlist(b.token(), lesson, passB, UUID.randomUUID())
					: joinWaitlist(c.token(), lesson, passC, UUID.randomUUID()));
			assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(1);
			assertFailure(replies.stream().filter(x -> x.status() != 200).findFirst().orElseThrow(), 409,
					"WAITLIST_CLOSED");
			assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'waiting'", lesson))
				.isEqualTo(1);
		}
		assertInvariants(gym.center());
	}

	/** N10: 한 센터 행을 붙잡아도 다른 센터의 예약은 기다리지 않는다. */
	@Test
	void n10OtherCenterIsNotBlocked() throws Exception {
		Gym blocked = newGym("N10잠김");
		Gym free = newGym("N10자유");
		Member m = registered(free);
		UUID pass = newPass(free, m, 3, null);
		UUID lesson = newClass(free, Duration.ofDays(1), 5, null);
		long[] elapsed = new long[1];
		Reply[] freeReply = new Reply[1];
		whileCenterLocked(blocked.center(), 2500, () -> null, () -> {
			long t0 = System.nanoTime();
			try {
				freeReply[0] = book(m.token(), lesson, pass, UUID.randomUUID());
			}
			catch (Exception e) {
				throw new IllegalStateException(e);
			}
			elapsed[0] = (System.nanoTime() - t0) / 1_000_000;
		});
		assertThat(freeReply[0].status()).as(freeReply[0].body().toString()).isEqualTo(200);
		assertThat(elapsed[0]).isLessThan(2000);
		assertInvariants(free.center());
	}

}
