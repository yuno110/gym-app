package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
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
		for (int round = 0; round < rounds(3); round++) {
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
		for (int round = 0; round < rounds(5); round++) {
			Member a = registered(gym);
			Member b = registered(gym);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusMinutes(round), 1, null);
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
		for (int round = 0; round < rounds(6); round++) {
			Member a = registered(gym);
			Member b = registered(gym);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusMinutes(round), 1, null);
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

	/**
	 * N5(c): 취소 마감 T 뒤에 진입한 취소는 CANCEL_CLOSED, 효과 0. 같은 거래가 센터 잠금 직후 한 마감 대기 정리도 함께
	 * 롤백되므로 대기·원장·사건·알림·25 모두 그대로다.
	 */
	@Test
	void n5cCancelEnteredAfterDeadlineIsClosedWithNoEffect() throws Exception {
		Gym gym = newGym("N5c");
		Member a = registered(gym);
		Member b = registered(gym);
		// 취소 마감 T = 시작 − 120분 = 지금 + 1초
		Instant start = this.clock.base().plus(Duration.ofMinutes(120)).plusSeconds(1);
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), 1, null, true);
		UUID passA = newPass(gym, a, 2, null);
		UUID passB = newPass(gym, b, 2, null);
		UUID ba = bookOk(a, lesson, passA);
		UUID wb = waitOk(b, lesson, passB);
		long events = count("select count(*) from app.booking_events where center_id = ?", gym.center());
		long entries = count("select count(*) from app.pass_ledger g join app.passes p on p.id = g.pass_id "
				+ "where p.center_id = ?", gym.center());
		long notes = count("select count(*) from app.notifications where center_id = ?", gym.center());

		this.clock.advance(Duration.ofSeconds(2)); // T + 1초에 진입
		UUID r = UUID.randomUUID();
		assertFailure(cancelBooking(a.token(), ba, r), 409, "CANCEL_CLOSED");

		assertThat(text("select status || ':' || (closed_at is null) from app.bookings where id = ?", ba))
			.isEqualTo("confirmed:true");
		assertThat(ledger(ba, "refund")).isZero();
		assertThat(remaining(passA)).isEqualTo(1);
		assertThat(bookingStatus(wb)).isEqualTo("waiting");
		assertThat(remaining(passB)).isEqualTo(2);
		assertThat(count("select count(*) from app.booking_events where center_id = ?", gym.center())).isEqualTo(events);
		assertThat(count("select count(*) from app.pass_ledger g join app.passes p on p.id = g.pass_id "
				+ "where p.center_id = ?", gym.center())).isEqualTo(entries);
		assertThat(count("select count(*) from app.notifications where center_id = ?", gym.center())).isEqualTo(notes);
		assertThat(count("select count(*) from app.command_results where request_id = ?", r)).isZero();
		assertInvariants(gym.center());
	}

	/**
	 * N5(d): 마감 정리 작업이 (a) 의 취소보다 먼저 센터 잠금을 얻는 순서. 작업이 T 뒤 시각으로 대기를 deadline 으로 닫은 채
	 * 센터를 쥐고 있는 동안 T 직전에 진입한 취소가 줄을 서고, 작업이 커밋하면 취소는 진입 시각 t 로 허용(복구)되지만 승격할
	 * 대기가 없어 자리는 빈다(경계 사례 ④). 독립 작업(call_system_command·@Scheduled)은 아직 없으므로 같은 정리 함수
	 * core.expire_waits 를 실행 소유자 문맥(같은 거래의 system 26 행)에서 직접 부른다(V6 해제 시험과 같은 방식).
	 */
	@Test
	void n5dDeadlineJobThatWinsTheCenterLockLeavesTheSeatEmpty() throws Exception {
		Gym gym = newGym("N5d");
		Member a = registered(gym);
		Member b = registered(gym);
		Instant start = this.clock.base().plus(Duration.ofMinutes(120)).plusSeconds(1);
		Instant deadline = start.minus(Duration.ofMinutes(120)); // T
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), 1, null, true);
		UUID passA = newPass(gym, a, 2, null);
		UUID passB = newPass(gym, b, 2, null);
		UUID ba = bookOk(a, lesson, passA);
		UUID wb = waitOk(b, lesson, passB);
		Instant entered = this.clock.base(); // T − 1초
		Instant jobAt = deadline.plusSeconds(1);

		Pending cancel;
		try (Connection job = deployConnection()) {
			job.setAutoCommit(false);
			exec(job, "select 1 from app.centers where id = ? for no key update", gym.center());
			exec(job, "insert into private.pending_commands (received_at, center_id, actor_kind, operation, request_id, "
					+ "arguments) values (?, ?, 'system', 'expire_waits', gen_random_uuid(), '{}')", odt(jobAt), gym.center());
			try (Statement s = job.createStatement()) {
				s.execute("set local role gym_command_exec");
			}
			try (PreparedStatement ps = job.prepareStatement("select core.expire_waits(?, ?)")) {
				ps.setObject(1, gym.center());
				ps.setObject(2, odt(jobAt));
				try (ResultSet rs = ps.executeQuery()) {
					assertThat(rs.next()).isTrue();
					assertThat(rs.getInt(1)).isEqualTo(1);
				}
			}
			try (Statement s = job.createStatement()) {
				s.execute("reset role");
				s.execute("delete from private.pending_commands");
			}
			// 작업이 센터를 쥔 동안 T 직전 진입한 취소가 센터 잠금에서 줄을 선다
			cancel = start(() -> cancelBooking(a.token(), ba, UUID.randomUUID()));
			awaitLockWaiters(1);
			this.clock.advance(Duration.ofSeconds(2));
			job.commit();
		}
		Reply held = cancel.get();
		assertThat(held.status()).as(held.body().toString()).isEqualTo(200);
		assertThat(text("select closed_at = ? from app.bookings where id = ?", odt(entered), ba)).isEqualTo("t");
		assertThat(remaining(passA)).isEqualTo(2);
		assertThat(text("select status || ':' || close_reason || ':' || (closed_at = ?) from app.bookings where id = ?",
				odt(jobAt), wb)).isEqualTo("expired:deadline:true");
		assertThat(remaining(passB)).isEqualTo(2);
		assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'confirmed'", lesson)).isZero();
		assertThat(notifications(gym.center(), "promoted")).isZero();
		assertThat(count("select count(*) from app.notifications where kind = 'wait_ended' and class_id = ?", lesson))
			.isEqualTo(1);
		assertInvariants(gym.center());
	}

	/**
	 * N5(d) 의 실행 통로 경로: 작업 대신 T 뒤에 진입한 다른 회원의 22 가 먼저 센터를 잡아 센터 잠금 직후의 마감 대기 정리(05 2장 6)로
	 * 대기를 닫는다. 시험 연결이 A 의 01 과 센터를 함께 붙잡아 T 직전 진입한 A 의 취소는 01 에서, 뒤에 진입한 X 의 예약은 센터에서
	 * 기다리게 한 뒤 함께 놓는다. X 가 센터 줄의 앞이라 먼저 정리·예약하고, A 의 취소는 허용되지만 승격은 0, 자리는 빈다.
	 */
	@Test
	void n5dLaterRequestThatWinsTheCenterLockExpiresTheWaitFirst() throws Exception {
		Gym gym = newGym("N5d통로");
		Member a = registered(gym);
		Member b = registered(gym);
		Member x = registered(gym);
		Instant start = this.clock.base().plus(Duration.ofMinutes(120)).plusSeconds(1);
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), 1, null, true);
		UUID otherLesson = newClass(gym, Duration.ofDays(1), 5, null);
		UUID passA = newPass(gym, a, 2, null);
		UUID passB = newPass(gym, b, 2, null);
		UUID passX = newPass(gym, x, 2, null);
		UUID ba = bookOk(a, lesson, passA);
		UUID wb = waitOk(b, lesson, passB);
		Instant entered = this.clock.base(); // T − 1초

		Pending cancel;
		Pending later;
		try (Connection hold = deployConnection()) {
			hold.setAutoCommit(false);
			exec(hold, "select 1 from app.members m join app.center_members cm on cm.member_id = m.id where cm.id = ? "
					+ "for no key update of m", a.centerMemberId());
			exec(hold, "select 1 from app.centers where id = ? for no key update", gym.center());
			cancel = start(() -> cancelBooking(a.token(), ba, UUID.randomUUID()));
			awaitLockWaiters(1);
			this.clock.advance(Duration.ofSeconds(2)); // T + 1초
			later = start(() -> book(x.token(), otherLesson, passX, UUID.randomUUID()));
			awaitLockWaiters(2);
			hold.commit();
		}
		Reply laterReply = later.get();
		Reply cancelReply = cancel.get();
		assertThat(laterReply.status()).as(laterReply.body().toString()).isEqualTo(200);
		assertThat(cancelReply.status()).as(cancelReply.body().toString()).isEqualTo(200);
		assertThat(text("select closed_at = ? from app.bookings where id = ?", odt(entered), ba)).isEqualTo("t");
		assertThat(remaining(passA)).isEqualTo(2);
		assertThat(text("select status || ':' || close_reason from app.bookings where id = ?", wb))
			.isEqualTo("expired:deadline");
		// 대기를 닫은 것은 X 의 거래(T 뒤 시각)다
		assertThat(text("select closed_at > ? from app.bookings where id = ?", odt(entered), wb)).isEqualTo("t");
		assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'confirmed'", lesson)).isZero();
		assertThat(notifications(gym.center(), "promoted")).isZero();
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

	/**
	 * N8(b): 요청 키 잠금(72002)과 센터 잠금을 각각 1.5초씩 차례로 붙잡아 대기 합이 2초를 넘게 한다. 잠금마다 lock_timeout
	 * 2초 미만이라 성공하고, 걸린 시간은 붙잡은 잠금 수(2) × 2초 안이다. 각 단계에서 요청이 실제로 그 잠금을 기다리는지
	 * pg_locks 로 확인한다. 두 잠금을 놓는 시각은 시작 시각에서 1.5초·3초로 고정한다(앞 단계의 확인·폴링 시간이 뒤 단계에
	 * 쌓이지 않게, 남은 시간이 음수면 바로 놓는다). 그래서 걸린 시간은 3초 이상이 결정적이고 4초 상한까지 약 1초가 남는다.
	 */
	@Test
	void n8SequentialWaitsUnderTheLockTimeoutEachSucceed() throws Exception {
		Gym gym = newGym("N8b");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		UUID r = UUID.randomUUID();
		String member = text("select member_id::text from app.center_members where id = ?", m.centerMemberId());
		int key = Integer.parseInt(text("select private.request_lock_key('member', ?::uuid, 'book_class', ?)", member, r));

		Pending booking;
		long started;
		try (Connection keyHolder = deployConnection(); Connection centerHolder = deployConnection()) {
			keyHolder.setAutoCommit(false);
			centerHolder.setAutoCommit(false);
			exec(keyHolder, "select pg_advisory_xact_lock(72002, ?)", key);
			exec(centerHolder, "select 1 from app.centers where id = ? for no key update", gym.center());
			started = System.nanoTime();
			booking = start(() -> book(m.token(), lesson, pass, r));
			awaitLockWaiters(1);
			assertThat(count("select count(*) from pg_locks where locktype = 'advisory' and not granted "
					+ "and classid = 72002 and objid = ?::oid and objsubid = 2", Integer.toUnsignedString(key)))
				.as("요청 키 잠금 대기").isEqualTo(1);
			sleepUntil(started, 1500);
			keyHolder.commit();
			// 요청 키를 얻은 요청이 01 을 거쳐 센터 잠금에서 다시 기다린다
			long deadline = System.nanoTime() + 1_000_000_000L;
			while (count("select count(*) from pg_locks where locktype = 'advisory' and not granted and classid = 72002") > 0
					|| count("select count(*) from pg_stat_activity where wait_event_type = 'Lock'") < 1) {
				assertThat(System.nanoTime()).as("센터 잠금 대기로 넘어감").isLessThan(deadline);
				Thread.sleep(10);
			}
			sleepUntil(started, 3000);
			centerHolder.commit();
		}
		Reply reply = booking.get();
		long elapsed = (System.nanoTime() - started) / 1_000_000;
		assertThat(reply.status()).as(reply.body().toString()).isEqualTo(200);
		assertThat(elapsed).as("대기 합이 2초를 넘음(두 잠금을 1.5초씩)").isGreaterThanOrEqualTo(3000);
		assertThat(elapsed).as("잠금 수 × 2초 안").isLessThan(4000);
		assertThat(count("select count(*) from app.bookings where class_id = ? and status = 'confirmed'", lesson))
			.isEqualTo(1);
		assertThat(remaining(pass)).isEqualTo(2);
		assertThat(count("select count(*) from app.command_results where request_id = ?", r)).isEqualTo(1);
		assertInvariants(gym.center());
	}

	/** started(System.nanoTime) 에서 millis 가 지날 때까지 잔다. 이미 지났으면 바로 돌아온다. */
	static void sleepUntil(long started, long millis) throws InterruptedException {
		long left = millis - (System.nanoTime() - started) / 1_000_000;
		Thread.sleep(Math.max(0, left));
	}

	/** N9: 대기 정원 1 인 만석 수업에 두 명이 동시에 24. 하나만 waiting, 다른 쪽 WAITLIST_CLOSED. */
	@Test
	void n9TwoMembersRaceForOneWaitSlot() throws Exception {
		Gym gym = newGym("N9");
		for (int round = 0; round < rounds(4); round++) {
			Member a = registered(gym);
			Member b = registered(gym);
			Member c = registered(gym);
			UUID lesson = newClass(gym, Duration.ofDays(1).plusMinutes(round), 1, 1);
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
