package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

/**
 * V10 경합(실제 스레드). 회차 수는 Gradle 속성 concurrencyRounds(-PconcurrencyRounds=30)로 바꾼다. 모든 회차 뒤 이 단계의
 * 불변식(26 0건·원장 합·예약당 원장 1·회원 확정 ≤ 정원·회수권의 시작 전 유효 예약 0·홀딩 구간의 예약 0)을 본다.
 */
class HoldPassConcurrencyIntegrationTest extends HoldPassSupport {

	/** 회차마다 예약 오픈 범위 안(2~6일 뒤)의 서로 겹치지 않는 20분 수업. 하루 57칸이라 285회까지 겹치지 않는다. */
	private UUID slot(Gym gym, int round) throws Exception {
		Instant start = kst(today().plusDays(2 + (round % 5)), 0, 10).plus(Duration.ofMinutes(25L * (round / 5)));
		return newClassAt(gym, start, start.plus(Duration.ofMinutes(20)), 3, null, true);
	}

	private LocalDate slotDay(int round) {
		return today().plusDays(2 + (round % 5));
	}

	private static long ok(List<Reply> replies) {
		return replies.stream().filter(r -> r.status() == 200).count();
	}

	/** 19 와 22 동시(같은 권, 홀딩 구간 안 수업): 둘 중 하나만 성공. 홀딩 선착이면 PASS_ON_HOLD, 예약 선착이면 HOLD_CONFLICT. */
	@Test
	void createHoldAndBookRace() throws Exception {
		Gym gym = newGym("hr-a");
		Member n = registered(gym);
		for (int round = 0; round < rounds(5); round++) {
			UUID p = holdPass(gym, n);
			UUID l = slot(gym, round);
			LocalDate day = slotDay(round);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? createHold(n.token(), p, day, day, UUID.randomUUID())
					: book(n.token(), l, p, UUID.randomUUID()));
			assertThat(ok(replies)).as(replies.toString()).isEqualTo(1);
			if (replies.get(0).status() == 200) {
				assertFailure(replies.get(1), 409, "PASS_ON_HOLD");
				assertThat(remaining(p)).isEqualTo(10);
			}
			else {
				assertFailure(replies.get(0), 409, "HOLD_CONFLICT");
				assertThat(remaining(p)).isEqualTo(9);
			}
		}
		assertHoldInvariants(gym.center());
	}

	/** 46 과 22 동시: 회수 선착이면 PASS_REVOKED, 예약 선착이면 회수가 그 예약을 정리해 원래 P 로 복구. 어느 쪽이든 유효 예약 0. */
	@Test
	void revokeAndBookRace() throws Exception {
		Gym gym = newGym("hr-b");
		Member n = registered(gym);
		for (int round = 0; round < rounds(5); round++) {
			UUID p = holdPass(gym, n);
			UUID l = slot(gym, round);
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? revokePass(gym.admin(), gym.center(), p, UUID.randomUUID())
					: book(n.token(), l, p, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.get(0).body().toString()).isEqualTo(200);
			if (replies.get(1).status() != 200) {
				assertFailure(replies.get(1), 409, "PASS_REVOKED");
			}
			assertThat(count("select count(*) from app.bookings where pass_id = ? and status in ('confirmed','waiting')", p))
				.isZero();
			assertThat(remaining(p)).isEqualTo(10);
			assertThat(passChanged(p)).isEqualTo(1);
		}
		assertHoldInvariants(gym.center());
	}

	/** 같은 M·L 의 50 두 건(다른 R) 동시: 한 건만 확정, 다른 건 STATE_CHANGED. 차감 한 번. */
	@Test
	void twoAdminBooksForSameMemberAndClass() throws Exception {
		Gym gym = newGym("hr-c");
		Member n = registered(gym);
		for (int round = 0; round < rounds(5); round++) {
			UUID p = holdPass(gym, n);
			UUID l = slot(gym, round);
			List<Reply> replies = concurrently(2,
					i -> () -> adminBook(gym.admin(), gym.center(), n.centerMemberId(), l, p, UUID.randomUUID()));
			assertThat(ok(replies)).as(replies.toString()).isEqualTo(1);
			assertFailure(replies.stream().filter(r -> r.status() != 200).findFirst().orElseThrow(), 409,
					"STATE_CHANGED");
			assertThat(remaining(p)).isEqualTo(9);
			ok(adminCancelBooking(gym.admin(), gym.center(), UUID.fromString(replies.stream()
				.filter(r -> r.status() == 200).findFirst().orElseThrow().data().path("bookingId").asString()), null,
					UUID.randomUUID()));
		}
		assertHoldInvariants(gym.center());
	}

	/** 49 와 21 동시(진행 중 홀딩): 하나만 성공, 다른 건 STATE_CHANGED. 원장은 hold_cancel 또는 hold_end 한 건. */
	@Test
	void adminCancelHoldAndEndHoldRace() throws Exception {
		Gym gym = newGym("hr-d");
		Member n = registered(gym);
		LocalDate d = today();
		for (int round = 0; round < rounds(5); round++) {
			UUID p = holdPass(gym, n);
			UUID h = holdOk(n, p, d, d.plusDays(2));
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? adminCancelHold(gym.admin(), gym.center(), h, UUID.randomUUID())
					: endHold(n.token(), h, UUID.randomUUID()));
			assertThat(ok(replies)).as(replies.toString()).isEqualTo(1);
			assertFailure(replies.stream().filter(r -> r.status() != 200).findFirst().orElseThrow(), 409,
					"STATE_CHANGED");
			assertThat(count("select count(*) from app.pass_ledger where hold_id = ? and kind in ('hold_cancel','hold_end')",
					h)).isEqualTo(1);
		}
		assertHoldInvariants(gym.center());
	}

	/** 같은 권의 19 두 건(다른 기간) 동시: 하나만 성공, 다른 건 HOLD_CONFLICT. */
	@Test
	void twoHoldsOnSamePass() throws Exception {
		Gym gym = newGym("hr-e");
		Member n = registered(gym);
		LocalDate d = today();
		for (int round = 0; round < rounds(5); round++) {
			UUID p = holdPass(gym, n);
			List<Reply> replies = concurrently(2, i -> () -> createHold(n.token(), p, d.plusDays(2 + i * 3),
					d.plusDays(3 + i * 3), UUID.randomUUID()));
			assertThat(ok(replies)).as(replies.toString()).isEqualTo(1);
			assertFailure(replies.stream().filter(r -> r.status() != 200).findFirst().orElseThrow(), 409,
					"HOLD_CONFLICT");
			assertThat(count("select count(*) from app.pass_holds where pass_id = ?", p)).isEqualTo(1);
		}
		assertHoldInvariants(gym.center());
	}

}
