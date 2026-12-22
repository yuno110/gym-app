package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** V32 대신 홀딩 신청의 경합. 순서를 정한 겹침과 순서 없는 혼합에서 한도 초과·이중 연장·교착이 없는지 본다. */
class ProxyHoldConcurrencyIntegrationTest extends CenterSuspensionSupport {

	private Reply proxy(Admin actor, UUID c, UUID pass, LocalDate start, LocalDate end, UUID r) throws Exception {
		return business(actor, c, "admin_create_hold",
				map("passId", pass, "startsOn", start.toString(), "requestedEnd", end.toString()), r);
	}

	/** 한도 안, 미취소 홀딩 하나, 홀딩 신청마다 알림 하나, 그 기간의 유효 예약 0. */
	private static void assertHeldAtMostOnce(UUID c) throws Exception {
		assertThat(count("select count(*) from app.passes where center_id=? and (hold_days_left<0 or holds_left<0 "
				+ "or hold_days_left>hold_days_limit or holds_left>hold_count_limit)", c)).isZero();
		assertThat(count("select count(*) from (select pass_id from app.pass_holds where center_id=? and cancelled_at is null "
				+ "group by pass_id having count(*)>1) z", c)).isZero();
		assertThat(count("""
				select count(*) from app.pass_holds h join app.bookings b on b.pass_id=h.pass_id and b.status in ('confirmed','waiting')
				  join app.classes l on l.id=b.class_id where h.center_id=? and h.cancelled_at is null
				  and (l.starts_at at time zone 'Asia/Seoul')::date between h.starts_on and h.effective_end""", c)).isZero();
		// 탈퇴하면 그 회원의 알림은 지워진다.
		assertThat(count("""
				select count(*) from app.pass_ledger g join app.passes p on p.id=g.pass_id
				  join app.center_members m on m.id=p.center_member_id and m.status<>'withdrawn'
				  where g.center_id=? and g.kind='hold' and (g.actor_kind<>'member')
				  <> exists(select 1 from app.notifications n where n.event_key='pass_changed:'||g.id)""", c)).isZero();
		assertHoldInvariants(c);
	}

	@ParameterizedTest
	@CsvSource({ "member,true", "member,false", "twin,true", "twin,false", "book,true", "book,false", "wait,true", "wait,false",
			"adminBook,true", "adminBook,false", "cancelBooking,true", "cancelBooking,false", "revoke,true", "revoke,false", "change,true",
			"change,false", "disconnect,true", "disconnect,false", "leave,true", "leave,false", "withdraw,true", "withdraw,false",
			"cancelHold,true", "cancelHold,false", "suspend,true", "suspend,false" })
	void aProxyHoldAndAnotherChangeAreSerialized(String how, boolean holdFirst) throws Exception {
		Gym gym = newGym("대신 홀딩 경합 " + how);
		UUID c = gym.center();
		LocalDate d = today();
		LocalDate from = d.plusDays(2);
		LocalDate to = d.plusDays(4);
		Member m = registered(gym);
		UUID p = holdPass(gym, m);
		UUID lesson = classOn(gym, d.plusDays(3), 1, 3);
		if (how.equals("wait")) {
			Member x = registered(gym);
			bookOk(x, lesson, newPass(gym, x, 3, null));
		}
		UUID booking = how.equals("cancelBooking") ? bookOk(m, lesson, p) : null;
		UUID held = how.equals("cancelHold") ? holdOk(m, p, d.plusDays(6), d.plusDays(7)) : null;
		if (how.equals("withdraw")) {
			ok(passwordCheck(m.token(), PASSWORD));
		}
		UUID r = UUID.randomUUID();
		Call other = switch (how) {
			case "member" -> () -> createHold(m.token(), p, d.plusDays(8), d.plusDays(9), r);
			case "twin" -> () -> proxy(app, c, p, d.plusDays(8), d.plusDays(9), r);
			case "book" -> () -> book(m.token(), lesson, p, r);
			case "wait" -> () -> joinWaitlist(m.token(), lesson, p, r);
			case "adminBook" -> () -> adminBook(gym.admin(), c, m.centerMemberId(), lesson, p, r);
			case "cancelBooking" -> () -> cancelBooking(m.token(), booking, r);
			case "revoke" -> () -> revokePass(gym.admin(), c, p, r);
			case "change" -> () -> changeEnd(gym.admin(), c, p, d.plusDays(3), r);
			case "disconnect" -> () -> business(gym.admin(), c, "admin_disconnect", map("centerMemberId", m.centerMemberId()), r);
			case "leave" -> () -> leave(m.token(), c, r);
			case "withdraw" -> () -> withdraw(m.token());
			case "cancelHold" -> () -> cancelHold(m.token(), held, r);
			default -> () -> suspend(c, 1);
		};
		Call hold = () -> proxy(gym.admin(), c, p, from, to, UUID.randomUUID());
		List<Reply> replies = holdFirst ? inOrder(c, hold, other) : inOrder(c, other, hold);
		Reply mine = replies.get(holdFirst ? 0 : 1);
		Reply theirs = replies.get(holdFirst ? 1 : 0);
		String first = holdFirst ? "OK" : switch (how) {
			case "member", "twin", "book", "wait", "adminBook" -> "HOLD_CONFLICT";
			case "revoke" -> "PASS_REVOKED";
			case "change" -> "INVALID_INPUT";
			case "disconnect", "leave", "withdraw", "suspend" -> "STATE_CHANGED";
			default -> "OK";
		};
		// 예약이 있거나 다른 홀딩이 있으면 신청이 먼저여도 거절되고, 그 예약·홀딩의 취소가 먼저면 된다.
		String expected = holdFirst && (how.equals("cancelBooking") || how.equals("cancelHold")) ? "HOLD_CONFLICT" : first;
		if (expected.equals("OK")) {
			ok(mine);
		}
		else {
			assertFailure(mine, expected.equals("INVALID_INPUT") ? 400 : 409, expected);
		}
		if (holdFirst && List.of("member", "twin").contains(how)) {
			assertFailure(theirs, 409, "HOLD_CONFLICT");
		}
		else if (holdFirst && List.of("book", "wait", "adminBook").contains(how)) {
			assertThat(theirs.status()).as(String.valueOf(theirs.body())).isBetween(400, 499);
		}
		else if (!(holdFirst && how.equals("change"))) {
			assertThat(theirs.status()).as(String.valueOf(theirs.body())).isEqualTo(200);
		}
		else {
			assertThat(theirs.status()).as(String.valueOf(theirs.body())).isLessThan(500);
		}
		assertHeldAtMostOnce(c);
	}

	@Test
	void theSameRequestSentTogetherRunsOnce() throws Exception {
		Gym gym = newGym("대신 홀딩 중복");
		UUID c = gym.center();
		UUID p = holdPass(gym, registered(gym));
		UUID r = UUID.randomUUID();
		for (Reply reply : concurrently(4, i -> () -> proxy(gym.admin(), c, p, today().plusDays(1), today().plusDays(2), r))) {
			ok(reply);
		}
		assertThat(passState(p)).startsWith(today().plusDays(32) + ",8,1,");
		assertThat(passChanged(p)).isOne();
		assertHeldAtMostOnce(c);
	}

	/** 같은 권의 신청·예약·취소·회수·종료일 변경·연결 해제를 순서 없이 겹친다. 교착·시간 초과(5xx)가 없어야 한다. */
	@Test
	void mixedCallsNeverExceedTheLimit() throws Exception {
		for (int round = 0; round < rounds(12); round++) {
			Gym gym = newGym("대신 홀딩 혼합");
			UUID c = gym.center();
			LocalDate d = today();
			Member m = registered(gym);
			UUID p = holdPass(gym, m);
			UUID lesson = classOn(gym, d.plusDays(3), 3, 3);
			UUID later = classOn(gym, d.plusDays(6), 3, 3);
			UUID booking = bookOk(m, later, p);
			List<Call> calls = new ArrayList<>(List.of(
					() -> proxy(gym.admin(), c, p, d.plusDays(2), d.plusDays(5), UUID.randomUUID()),
					() -> proxy(app, c, p, d.plusDays(6), d.plusDays(8), UUID.randomUUID()),
					() -> proxy(gym.admin(), c, p, d, d, UUID.randomUUID()),
					() -> createHold(m.token(), p, d.plusDays(3), d.plusDays(5), UUID.randomUUID()),
					() -> book(m.token(), lesson, p, UUID.randomUUID()), () -> cancelBooking(m.token(), booking, UUID.randomUUID()),
					() -> changeEnd(gym.admin(), c, p, d.plusDays(25), UUID.randomUUID())));
			if (round % 3 == 1) {
				calls.add(() -> revokePass(gym.admin(), c, p, UUID.randomUUID()));
			}
			if (round % 3 == 2) {
				calls.add(() -> leave(m.token(), c, UUID.randomUUID()));
			}
			java.util.Collections.shuffle(calls, new java.util.Random(round));
			for (Reply reply : concurrently(calls.size(), calls::get)) {
				assertThat(reply.status()).as(String.valueOf(reply.body())).isLessThan(500);
			}
			// 회수는 진행 중이던 홀딩을 정리하므로 원장·예약 불변식만 본다.
			assertHeldAtMostOnce(c);
		}
	}

}
