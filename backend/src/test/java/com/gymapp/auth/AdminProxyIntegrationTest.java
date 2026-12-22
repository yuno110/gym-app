package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V10 관리자 대리 50 admin_book·51 admin_cancel_booking·52 admin_cancel_wait(05 6장, 07 7장 50~52 행과 "50 은 대기에서
 * 바뀌어도 promoted 대신 booked 한 건")와 V9 경미 지적 7(X8 23·25 의 다른 회원 B)·9(15·16 범위의 d 상한).
 * 모두 HTTP 경로로 부른다.
 */
class AdminProxyIntegrationTest extends HoldPassSupport {

	/**
	 * 50: 만석·마감 뒤에도 새 B confirmed/admin·차감(admin)·booked 한 건, 18 create 의 처리자는 A. 중복은 STATE_CHANGED,
	 * 시간 겹침 TIME_CONFLICT, 종류 PASS_TYPE_MISMATCH, 홀딩 PASS_ON_HOLD, 해제·다른 센터 M 은 ACCESS_DENIED. 같은 R 은 같은 B.
	 */
	@Test
	void adminBookIgnoresOpenCloseAndCapacity() throws Exception {
		Gym gym = newGym("prx-a");
		Gym other = newGym("prx-a2");
		Member n = registered(gym);
		Member o = registered(gym);
		Member stranger = registered(other);
		LocalDate d = today();
		UUID p = holdPass(gym, n);
		UUID po = holdPass(gym, o);
		UUID full = classOn(gym, d.plusDays(2), 1, 0);
		bookOk(o, full, po);
		UUID r = UUID.randomUUID();
		Reply first = adminBook(gym.admin(), gym.center(), n.centerMemberId(), full, p, r);
		ok(first);
		UUID b = UUID.fromString(first.data().path("bookingId").asString());
		assertThat(adminBook(gym.admin(), gym.center(), n.centerMemberId(), full, p, r).data().path("bookingId")
			.asString()).isEqualTo(b.toString());
		assertThat(text("select status || '/' || confirmed_via from app.bookings where id = ?", b))
			.isEqualTo("confirmed/admin");
		assertThat(text("select actor_kind || ':' || event_kind || ':' || admin_id from app.booking_events where booking_id = ?",
				b)).isEqualTo("admin:create:" + gym.admin().adminId());
		assertThat(text("select actor_kind || ':' || admin_id from app.pass_ledger where booking_id = ? and kind = 'debit'",
				b)).isEqualTo("admin:" + gym.admin().adminId());
		assertThat(remaining(p)).isEqualTo(9);
		assertThat(count("select count(*) from app.notifications where kind = 'booked' and class_id = ?", full))
			.isEqualTo(2);
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), full, p, UUID.randomUUID()), 409,
				"STATE_CHANGED");

		UUID overlap = newClassAt(gym, kst(d.plusDays(2), 10, 20), kst(d.plusDays(2), 11, 0), 5, null, true);
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), overlap, p, UUID.randomUUID()), 409,
				"TIME_CONFLICT");
		UUID yoga = newClassType(gym.admin(), gym.center(), "요가");
		UUID yogaClass = newClassAt(new Gym(gym.center(), gym.admin(), yoga), kst(d.plusDays(3), 10, 0),
				kst(d.plusDays(3), 11, 0), 5, null, true);
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), yogaClass, p, UUID.randomUUID()), 409,
				"PASS_TYPE_MISMATCH");
		holdOk(n, p, d.plusDays(5), d.plusDays(5));
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), classOn(gym, d.plusDays(5), 3, null), p,
				UUID.randomUUID()), 409, "PASS_ON_HOLD");
		assertFailure(adminBook(gym.admin(), gym.center(), stranger.centerMemberId(), full, p, UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(adminBook(gym.admin(), gym.center(), o.centerMemberId(), classOn(gym, d.plusDays(6), 3, null), p,
				UUID.randomUUID()), 403, "ACCESS_DENIED");
		ok(post("/api/v1/centers/" + gym.center() + "/disconnect", o.token(),
				Map.of("requestId", UUID.randomUUID().toString())));
		assertFailure(adminBook(gym.admin(), gym.center(), o.centerMemberId(), classOn(gym, d.plusDays(7), 3, null), po,
				UUID.randomUUID()), 403, "ACCESS_DENIED");
		JsonNode x = x8(gym.admin().token(), "admin_book", r, gym.center(), Map.of("centerMemberId",
				n.centerMemberId().toString(), "classId", full.toString(), "passId", p.toString())).data();
		assertThat(x.path("result").path("bookingId").asString()).isEqualTo(b.toString());
		assertHoldInvariants(gym.center());
	}

	/**
	 * 50 대기 전환: 같은 B 가 confirmed/admin 이 되고 P 를 다른 권으로 바꿀 수 있다(18 promote·actor admin·old→new P),
	 * 차감은 새 P 에 한 번, 알림은 promoted 가 아니라 booked 한 건(07 7장).
	 */
	@Test
	void adminBookPromotesOwnWaitWithPassSwap() throws Exception {
		Gym gym = newGym("prx-b");
		Member n = registered(gym);
		Member o = registered(gym);
		LocalDate d = today();
		UUID p1 = holdPass(gym, n);
		UUID p2 = holdPass(gym, n);
		UUID l = classOn(gym, d.plusDays(2), 1, 3);
		bookOk(o, l, holdPass(gym, o));
		UUID w = waitOk(n, l, p1);
		Reply r = adminBook(gym.admin(), gym.center(), n.centerMemberId(), l, p2, UUID.randomUUID());
		ok(r);
		assertThat(r.data().path("bookingId").asString()).isEqualTo(w.toString());
		assertThat(text("select status || '/' || confirmed_via || '/' || pass_id || '/' || (wait_no is not null) "
				+ "from app.bookings where id = ?", w)).isEqualTo("confirmed/admin/" + p2 + "/true");
		assertThat(text("""
				select event_kind || ':' || actor_kind || ':' || old_pass_id || '>' || new_pass_id from app.booking_events
				 where booking_id = ? order by event_no desc limit 1""", w)).isEqualTo("promote:admin:" + p1 + ">" + p2);
		assertThat(remaining(p1)).isEqualTo(10);
		assertThat(remaining(p2)).isEqualTo(9);
		assertThat(count("select count(*) from app.notifications where class_id = ? and kind = 'promoted'", l)).isZero();
		assertThat(count("""
				select count(*) from app.notifications n join app.center_members cm on cm.member_id = n.member_id
				 where n.class_id = ? and n.kind = 'booked' and cm.id = ?""", l, n.centerMemberId())).isEqualTo(1);
		assertHoldInvariants(gym.center());
	}

	/**
	 * 50 지난 수업: 현재 만료된 권이라도 수업일이 당시 기간 안이면 대리 확정(05 6장 3). 수업일이 기간 밖이면
	 * PASS_EXPIRED(현재 만료)·PASS_OUT_OF_PERIOD. 과거 홀딩 구간은 PASS_ON_HOLD.
	 */
	@Test
	void adminBookPastClassUsesPeriodAtThatTime() throws Exception {
		// 30분 뒤 수업이 오늘 안에 있어야 한다. 늦은 밤이면 다음 날 아침으로만 옮겨 날짜 경계를 피한다.
		LocalDate day = today();
		Instant start = this.clock.base();
		if (start.isAfter(kst(day, 21, 0))) {
			this.clock.advance(Duration.between(start, kst(day.plusDays(1), 9, 0)));
		}
		Gym gym = newGym("prx-c");
		Member n = registered(gym);
		LocalDate d = today();
		UUID soon = newClass(gym, Duration.ofMinutes(30), 3, null);
		UUID p = passWith(gym, n, "count", 5, null, d.minusDays(3), today(), 3, 1);
		UUID early = passWith(gym, n, "count", 5, null, d.minusDays(10), d.minusDays(5), 0, 0);
		this.clock.advance(Duration.ofDays(2));
		gym = new Gym(gym.center(), fresh(gym.admin()), gym.classType());
		Reply ok = adminBook(gym.admin(), gym.center(), n.centerMemberId(), soon, p, UUID.randomUUID());
		ok(ok);
		assertThat(remaining(p)).isEqualTo(4);
		UUID other = classOn(gym, today().plusDays(1), 3, null);
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), other, p, UUID.randomUUID()), 409,
				"PASS_EXPIRED");
		UUID soon2 = newClass(gym, Duration.ofMinutes(30), 3, null);
		this.clock.advance(Duration.ofHours(2));
		gym = new Gym(gym.center(), fresh(gym.admin()), gym.classType());
		assertFailure(adminBook(gym.admin(), gym.center(), n.centerMemberId(), soon2, early, UUID.randomUUID()), 409,
				"PASS_EXPIRED");
		assertHoldInvariants(gym.center());
	}

	/**
	 * 51: 확정만 cancelled/admin_cancel, 취소 마감 뒤에도 가능, 한도(cancel_limit) 사용 없이 원래 P 복구(admin), booking_cancelled,
	 * 마감 전이면 승격. 수업 종료 뒤에는 공백 아닌 사유 필수(INVALID_INPUT), 사유는 18 note. 대기·취소 건은 STATE_CHANGED.
	 * 해제된 회원의 남은 확정도 취소된다(알림은 만들지 않음). 52: 유효 대기만 cancelled/admin_cancel·wait_ended.
	 */
	@Test
	void adminCancelBookingAndWait() throws Exception {
		Gym gym = newGym("prx-d");
		Member n = registered(gym);
		Member o = registered(gym);
		LocalDate d = today();
		UUID p = passWith(gym, n, "count", 5, 1, d, d.plusDays(30), 0, 0);
		UUID po = holdPass(gym, o);
		UUID l = classOn(gym, d.plusDays(2), 1, 3);
		UUID b = bookOk(n, l, p);
		UUID w = waitOk(o, l, po);
		assertFailure(adminCancelBooking(gym.admin(), gym.center(), w, null, UUID.randomUUID()), 409, "STATE_CHANGED");
		ok(adminCancelBooking(gym.admin(), gym.center(), b, "  ", UUID.randomUUID()));
		assertThat(closeOf(b)).isEqualTo("cancelled/admin_cancel");
		assertThat(text("select cancels_left || ',' || remaining_uses from app.passes where id = ?", p)).isEqualTo("1,5");
		assertThat(text("select actor_kind || ':' || coalesce(note, '-') from app.booking_events where booking_id = ? "
				+ "order by event_no desc limit 1", b)).isEqualTo("admin:-");
		assertThat(text("select actor_kind || ':' || reason_code from app.pass_ledger where booking_id = ? and kind = 'refund'",
				b)).isEqualTo("admin:admin_cancel");
		assertThat(bookingStatus(w)).isEqualTo("confirmed");
		assertThat(count("select count(*) from app.notifications where class_id = ? and kind = 'booking_cancelled'", l))
			.isEqualTo(1);
		assertFailure(adminCancelBooking(gym.admin(), gym.center(), b, null, UUID.randomUUID()), 409, "STATE_CHANGED");

		// 52
		UUID l2 = classOn(gym, d.plusDays(3), 1, 3);
		bookOk(o, l2, po);
		UUID w2 = waitOk(n, l2, p);
		ok(adminCancelWait(gym.admin(), gym.center(), w2, UUID.randomUUID()));
		assertThat(closeOf(w2)).isEqualTo("cancelled/admin_cancel");
		assertThat(count("select count(*) from app.notifications where class_id = ? and kind = 'wait_ended'", l2))
			.isEqualTo(1);
		assertFailure(adminCancelWait(gym.admin(), gym.center(), w2, UUID.randomUUID()), 409, "STATE_CHANGED");

		// 종료된 수업: 사유 필수, 마감 뒤·해제 뒤에도 취소
		UUID soon = newClass(gym, Duration.ofMinutes(70), 3, null);
		UUID done = bookOk(n, soon, p);
		ok(post("/api/v1/centers/" + gym.center() + "/disconnect", n.token(),
				Map.of("requestId", UUID.randomUUID().toString())));
		// 취소 마감이 지난 확정은 해제 뒤에도 남는다(V6 정리 규칙). 관리자 51 로 취소하되 해제 회원에게 알림은 만들지 않는다.
		assertThat(bookingStatus(done)).isEqualTo("confirmed");
		long before = count("select count(*) from app.notifications where class_id = ?", soon);
		Admin admin = fresh(gym.admin());
		ok(adminCancelBooking(admin, gym.center(), done, null, UUID.randomUUID()));
		assertThat(closeOf(done)).isEqualTo("cancelled/admin_cancel");
		assertThat(count("select count(*) from app.notifications where class_id = ?", soon)).isEqualTo(before);
		UUID soon2 = newClass(gym, Duration.ofMinutes(70), 3, null);
		UUID kept = bookOk(o, soon2, po);
		this.clock.advance(Duration.ofHours(3));
		admin = fresh(gym.admin());
		assertFailure(adminCancelBooking(admin, gym.center(), kept, null, UUID.randomUUID()), 400, "INVALID_INPUT");
		assertThat(bookingStatus(kept)).isEqualTo("confirmed");
		ok(adminCancelBooking(admin, gym.center(), kept, "출석 오류 정정", UUID.randomUUID()));
		assertThat(text("select note from app.booking_events where booking_id = ? order by event_no desc limit 1", kept))
			.isEqualTo("출석 오류 정정");
		assertHoldInvariants(gym.center());
	}

	/** 다른 센터·없는 B 는 ACCESS_DENIED, 회원 토큰은 관리자 경로 ACCESS_DENIED. */
	@Test
	void adminProxyPermissions() throws Exception {
		Gym gym = newGym("prx-e");
		Gym other = newGym("prx-e2");
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		UUID l = classOn(gym, today().plusDays(2), 3, null);
		UUID b = bookOk(n, l, p);
		assertFailure(adminCancelBooking(other.admin(), other.center(), b, null, UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(adminCancelWait(other.admin(), other.center(), b, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(adminCancelBooking(gym.admin(), gym.center(), UUID.randomUUID(), null, UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(adminBook(other.admin(), gym.center(), n.centerMemberId(), l, p, UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(post(adminBase(gym.center()) + "/bookings/" + b + "/cancel", n.token(),
				Map.of("requestId", UUID.randomUUID().toString())), 403, "ACCESS_DENIED");
		assertThat(bookingStatus(b)).isEqualTo("confirmed");
	}

	/**
	 * V9 경미 지적 7: 같은 센터 회원 n·o 에서 n 의 토큰으로 o 의 B 를 넣은 cancel_booking·cancel_wait X8 은 ACCESS_DENIED,
	 * 없는 B 도 ACCESS_DENIED, 본인 B 는 DONE(V9 의 command_center 가 주체 본인 active M 의 17 만 보므로 V9 에서도 이미
	 * ACCESS_DENIED 였다. UNKNOWN 노출은 재현되지 않았고 이 시험으로 고정한다).
	 */
	@Test
	void commandResultDoesNotRevealOtherMembersBooking() throws Exception {
		Gym gym = newGym("prx-f");
		Member n = registered(gym);
		Member o = registered(gym);
		UUID l = classOn(gym, today().plusDays(2), 3, null);
		UUID bn = bookOk(n, l, holdPass(gym, n));
		UUID bo = bookOk(o, l, holdPass(gym, o));
		UUID r = UUID.randomUUID();
		ok(cancelBooking(n.token(), bn, r));
		assertFailure(x8(n.token(), "cancel_booking", r, null, Map.of("bookingId", bo.toString())), 403,
				"ACCESS_DENIED");
		assertFailure(x8(n.token(), "cancel_wait", UUID.randomUUID(), null, Map.of("bookingId", bo.toString())), 403,
				"ACCESS_DENIED");
		assertFailure(x8(n.token(), "cancel_booking", r, null, Map.of("bookingId", UUID.randomUUID().toString())), 403,
				"ACCESS_DENIED");
		JsonNode own = x8(n.token(), "cancel_booking", r, null, Map.of("bookingId", bn.toString())).data();
		assertThat(own.path("state").asString()).isEqualTo("DONE");
		assertThat(own.path("result").path("bookingId").asString()).isEqualTo(bn.toString());
		assertThat(x8(n.token(), "cancel_booking", UUID.randomUUID(), null, Map.of("bookingId", bn.toString())).data()
			.toString()).isEqualTo("{\"state\":\"UNKNOWN\"}");
	}

	/**
	 * V9 경미 지적 9: 07 1장 d 는 YYYY-MM-DD 이고 마지막 표현 가능일은 9999-12-31 이다. Spring 의 ISO 날짜 변환은
	 * +10000-01-01 을 받고 PostgreSQL date 도 받으므로 V10 전에는 조회가 성공했다. 15·16 모두 INVALID_INPUT, 9999-12-31 은 허용.
	 */
	@Test
	void rangeOutsideRepresentableDaysIsInvalid() throws Exception {
		Gym gym = newGym("prx-g");
		Member n = registered(gym);
		String base = "/api/v1/centers/" + gym.center();
		LocalDate d = today();
		ok(call("GET", base + "/calendar?fromDate=" + d + "&untilDate=9999-12-31", n.token(), null));
		ok(call("GET", base + "/my-bookings?fromDate=" + d + "&untilDate=9999-12-31", n.token(), null));
		assertFailure(call("GET", base + "/calendar?fromDate=" + d + "&untilDate=%2B10000-01-01", n.token(), null), 400,
				"INVALID_INPUT");
		assertFailure(call("GET", base + "/my-bookings?fromDate=" + d + "&untilDate=%2B10000-01-01", n.token(), null),
				400, "INVALID_INPUT");
		assertFailure(call("GET", base + "/calendar?fromDate=%2B10000-01-01&untilDate=%2B10000-02-01", n.token(), null),
				400, "INVALID_INPUT");
	}

}
