package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import com.gymapp.common.db.JsonKeys;

import tools.jackson.databind.JsonNode;

/** V31 수업 수정(42)·정원 변경(43)·폐강(44), 글자 수 상한과 확정 알림 문구. 변경과 조회는 모두 실제 HTTP로 부른다. */
class ClassChangeIntegrationTest extends CenterSuspensionSupport {

	private static final String EDIT = "update_class";

	private static final String CAPACITY = "change_capacity";

	private static final String CANCEL = "cancel_class";

	private static final String REASON = "강사 사정으로 폐강";

	private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSSSS'Z'")
		.withZone(ZoneOffset.UTC);

	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일").withZone(SEOUL);

	// ---------------------------------------------------------------- 도우미

	private Instant threeDays() {
		return kst(today().plusDays(3), 10, 0);
	}

	private Reply edit(Admin actor, UUID c, UUID lesson, Object... patch) throws Exception {
		Map<String, Object> input = map(patch);
		input.put("classId", lesson);
		return business(actor, c, EDIT, input, UUID.randomUUID());
	}

	private Reply seats(Admin actor, UUID c, UUID lesson, Object capacity, Object wait) throws Exception {
		return business(actor, c, CAPACITY, map("classId", lesson, "capacity", capacity, "waitCapacity", wait), UUID.randomUUID());
	}

	private static Map<String, Object> counts(UUID lesson, Object confirmed, Object waiting) {
		return map("classId", lesson, "expectedConfirmedCount", confirmed, "expectedWaitingCount", waiting);
	}

	private static Map<String, Object> counts(UUID lesson, Object confirmed, Object waiting, Object reason) {
		Map<String, Object> out = counts(lesson, confirmed, waiting);
		out.put("reason", reason);
		return out;
	}

	private Reply cancelClass(Admin actor, UUID c, UUID lesson) throws Exception {
		return business(actor, c, CANCEL, map("classId", lesson), UUID.randomUUID());
	}

	private Reply cancelByApp(UUID c, Map<String, Object> input) throws Exception {
		return business(app, c, CANCEL, input, UUID.randomUUID());
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static String column(UUID lesson, String expression) throws Exception {
		return text("select (" + expression + ")::text from app.classes where id=?", lesson);
	}

	private static String lessonRow(UUID lesson) throws Exception {
		return text("select (to_jsonb(l)-'updated_at')::text from app.classes l where id=?", lesson);
	}

	/** 시작 기준 네 시각의 간격과 시작·종료. */
	private static String clocks(UUID lesson) throws Exception {
		return column(lesson, "concat_ws(',',starts_at-opens_at,starts_at-booking_closes_at,starts_at-cancel_closes_at,"
				+ "starts_at-remind_at)");
	}

	private static String notices(UUID booking) throws Exception {
		return text("select coalesce(string_agg(n.kind||'|'||n.title||'|'||n.body,';' order by n.created_at,n.id),'') "
				+ "from app.bookings b join app.center_members m on m.id=b.center_member_id "
				+ "join app.notifications n on n.member_id=m.member_id and n.class_id=b.class_id where b.id=?", booking);
	}

	private static String events(UUID booking) throws Exception {
		return text("select string_agg(event_kind||':'||actor_kind||':'||coalesce(reason_code,'-'),',' order by event_no) "
				+ "from app.booking_events where booking_id=?", booking);
	}

	/** 폐강 알림을 받은 회원마다 정확히 한 건인지. 회원 수를 돌려준다. */
	private static long cancelledNotices(UUID lesson) throws Exception {
		assertThat(count("select count(*) from (select member_id from app.notifications where class_id=? and kind='class_cancelled' "
				+ "group by member_id having count(*)>1) z", lesson)).isZero();
		return count("select count(*) from app.notifications where class_id=? and kind='class_cancelled'", lesson);
	}

	private Line line(Instant start) throws Exception {
		return line("수업 변경", start);
	}

	private UUID proxyBook(Gym gym, UUID m, UUID lesson, UUID pass) throws Exception {
		return UUID.fromString(data(adminBook(gym.admin(), gym.center(), m, lesson, pass, UUID.randomUUID())).path("bookingId")
			.asString());
	}

	// ---------------------------------------------------------------- 42

	@Test
	void editsOnlyTheGivenFieldsAndMovesTheOtherTimesWithTheStart() throws Exception {
		Gym gym = newGym("수업 수정");
		UUID c = gym.center();
		UUID yoga = newClassType(gym.admin(), c, "요가");
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 3, 2, false);
		String gaps = clocks(lesson);
		Object[][] steps = { { "title", "저녁 요가" }, { "description", "" }, { "instructorName", "" }, { "classTypeId", yoga },
				{ "isVisible", true } };
		String[] columns = { "title", "description", "instructor_name", "class_type_id", "is_visible" };
		for (int i = 0; i < steps.length; i++) {
			String others = "to_jsonb(classes)-array['updated_at','" + columns[i] + "']";
			String before = column(lesson, others);
			JsonNode done = data(edit(gym.admin(), c, lesson, steps[i]));
			assertThat(done.toString()).isEqualTo("{\"classId\":\"" + lesson + "\"}");
			assertThat(column(lesson, columns[i])).isEqualTo(steps[i][1].toString());
			assertThat(column(lesson, others)).isEqualTo(before);
		}
		// 시작만 옮기면 네 시각이 같은 간격으로 따라가고 종료는 그대로다. 오프셋 표기도 같은 시각이다.
		Instant later = threeDays().plusSeconds(1800);
		ok(edit(gym.admin(), c, lesson, "startsAt", later.atOffset(ZoneOffset.ofHours(9)).toString()));
		assertThat(clocks(lesson)).isEqualTo(gaps);
		assertThat(column(lesson, "private.utc_text(starts_at)||private.utc_text(ends_at)"))
			.isEqualTo(UTC.format(later) + UTC.format(threeDays().plusSeconds(3000)));
		// 종료보다 늦은 시작은 종료를 함께 보내야 한다.
		Instant next = threeDays().plusSeconds(86_400);
		invalid(edit(gym.admin(), c, lesson, "startsAt", next.toString()));
		ok(edit(gym.admin(), c, lesson, "startsAt", next.toString(), "endsAt", next.plusSeconds(3600).toString()));
		assertThat(clocks(lesson)).isEqualTo(gaps);
		// 네 시각은 시작을 보내지 않으면 하나씩 고칠 수 있다.
		ok(edit(gym.admin(), c, lesson, "cancelClosesAt", next.minusSeconds(60).toString()));
		ok(edit(gym.admin(), c, lesson, "remindAt", next.minusSeconds(60).toString(), "bookingClosesAt", next.toString(), "opensAt",
				next.minusSeconds(120).toString()));
		assertThat(clocks(lesson)).isEqualTo("00:02:00,00:00:00,00:01:00,00:01:00");
		// 값이 같은 요청은 성공하고 아무것도 달라지지 않는다.
		String same = lessonRow(lesson);
		ok(edit(gym.admin(), c, lesson, "title", "저녁 요가", "startsAt", next.toString(), "isVisible", true));
		assertThat(lessonRow(lesson)).isEqualTo(same);
		assertThat(count("select count(*) from app.notifications where center_id=?", c)).isZero();
	}

	@Test
	void brokenPatchesAreInvalidAndLeaveNothing() throws Exception {
		Gym gym = newGym("수정 입력");
		UUID c = gym.center();
		Instant s = threeDays();
		UUID lesson = newClassAt(gym, s, s.plusSeconds(3000), 3, 2, true);
		String before = everything();
		List<Map<String, Object>> bad = new ArrayList<>(List.of(map(), map("capacity", 5), map("waitCapacity", 5),
				map("title", "가", "note", "x"), map("title", " \u3000\t"), map("title", ""), map("title", 3), map("isVisible", "true"),
				map("startsAt", "2099-01-01"), map("startsAt", "내일"), map("endsAt", "2099-01-01T10:00:00"), map("startsAt", 5),
				map("classTypeId", "x"), map("startsAt", "9999-12-31T00:00:00+09:00", "endsAt", "9999-12-31T01:00:00+09:00"),
				map("startsAt", s.toString(), "endsAt", s.toString()), map("endsAt", s.minusSeconds(1).toString()),
				map("bookingClosesAt", s.plusSeconds(1).toString()), map("cancelClosesAt", s.plusSeconds(1).toString()),
				map("remindAt", s.minusSeconds(59).toString()), map("opensAt", s.toString()), map("reason", "사유"),
				map("title", "가", "reason", "사유")));
		for (String key : List.of("classTypeId", "title", "description", "instructorName", "startsAt", "endsAt", "opensAt",
				"bookingClosesAt", "cancelClosesAt", "remindAt", "isVisible")) {
			bad.add(map(key, null));
		}
		for (String key : List.of("opensAt", "bookingClosesAt", "cancelClosesAt", "remindAt")) {
			bad.add(map("startsAt", s.toString(), key, s.minusSeconds(86_400).toString()));
		}
		for (Admin actor : List.of(gym.admin(), app)) {
			for (Map<String, Object> patch : bad) {
				patch.put("classId", lesson);
				Reply reply = business(actor, c, EDIT, patch, UUID.randomUUID());
				assertThat(reply.status()).as(patch.toString()).isEqualTo(400);
				invalid(reply);
			}
			assertThat(call("PATCH", adminBase(c) + "/classes/x", actor.token(), map("title", "가", "requestId", UUID.randomUUID()))
				.status()).isEqualTo(400);
			invalid(call("PATCH", adminBase(c) + "/classes/" + lesson, actor.token(), map("title", "가")));
		}
		assertThat(everything()).isEqualTo(before);
	}

	@Test
	void withBookingsOnlyTextAndShowingMayChange() throws Exception {
		Line v = line(threeDays());
		UUID c = v.gym().center();
		Admin head = v.gym().admin();
		UUID yoga = newClassType(head, c, "요가");
		long sent = count("select count(*) from app.notifications where center_id=?", c);
		Instant s = threeDays();
		List<Object[]> locked = List.of(new Object[] { "isVisible", false }, new Object[] { "classTypeId", yoga },
				new Object[] { "startsAt", s.plusSeconds(60).toString() }, new Object[] { "endsAt", s.plusSeconds(3600).toString() },
				new Object[] { "opensAt", s.minusSeconds(864_000).toString() },
				new Object[] { "bookingClosesAt", s.minusSeconds(60).toString() },
				new Object[] { "cancelClosesAt", s.minusSeconds(60).toString() },
				new Object[] { "remindAt", s.minusSeconds(60).toString() },
				new Object[] { "title", "함께 고침", "endsAt", s.plusSeconds(3600).toString() });
		// 확정과 대기, 대기만, 유효한 예약 없음의 차례로 본다. 대기만 있는 상태는 정지 중 취소로 만든다.
		for (String stage : List.of("both", "waiting", "none")) {
			if (stage.equals("waiting")) {
				ok(suspend(c, 1));
				ok(cancelBooking(v.n().token(), v.booking(), UUID.randomUUID()));
			}
			if (stage.equals("none")) {
				ok(cancelWait(v.w1().token(), v.b1(), UUID.randomUUID()));
				ok(cancelWait(v.w2().token(), v.b2(), UUID.randomUUID()));
				ok(resume(c, 2));
				sent = count("select count(*) from app.notifications where center_id=?", c);
			}
			Admin actor = stage.equals("both") ? head : app;
			String before = lessonRow(v.lesson());
			for (Object[] patch : locked) {
				if (stage.equals("none")) {
					break;
				}
				closed(edit(actor, c, v.lesson(), patch));
			}
			assertThat(lessonRow(v.lesson())).isEqualTo(before);
			ok(edit(actor, c, v.lesson(), "title", "새 제목 " + stage, "description", "새 설명", "instructorName", "새 강사", "startsAt",
					s.toString(), "isVisible", true));
			assertThat(column(v.lesson(), "title||description||instructor_name")).isEqualTo("새 제목 " + stage + "새 설명새 강사");
		}
		ok(edit(head, c, v.lesson(), "isVisible", false));
		ok(edit(head, c, v.lesson(), "classTypeId", yoga, "startsAt", s.plusSeconds(60).toString()));
		assertThat(count("select count(*) from app.notifications where center_id=?", c)).isEqualTo(sent);
		assertHoldInvariants(c);
	}

	@Test
	void hiddenClassWithBookingsMayBeShownAndStartedClassFollowsTheSameRules() throws Exception {
		Gym gym = newGym("시작한 수업");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		Instant s = clock.base().plusSeconds(600);
		UUID hidden = newClassAt(gym, s, s.plusSeconds(3000), 2, 0, true);
		UUID empty = newClassAt(gym, s, s.plusSeconds(3000), 2, 0, true);
		proxyBook(gym, m.centerMemberId(), hidden, pass);
		// 지금은 이 상태를 만드는 업무가 없지만 규칙은 막지 않는다.
		sql("update app.classes set is_visible=false where id=?", hidden);
		ok(edit(gym.admin(), c, hidden, "isVisible", true));
		closed(edit(gym.admin(), c, hidden, "isVisible", false));
		moveTo(s.plusSeconds(60));
		ok(edit(gym.admin(), c, hidden, "title", "진행 중"));
		closed(edit(gym.admin(), c, hidden, "endsAt", s.plusSeconds(3600).toString()));
		ok(seats(gym.admin(), c, hidden, 1, 0));
		ok(edit(gym.admin(), c, empty, "endsAt", s.plusSeconds(3600).toString()));
		// 종료 정각부터 세 변경 모두 닫힌다.
		moveTo(s.plusSeconds(3000));
		Admin head = fresh(gym.admin());
		String before = everything();
		closed(edit(head, c, hidden, "title", "늦음"));
		closed(seats(head, c, hidden, 5, 0));
		closed(cancelClass(head, c, hidden));
		closed(cancelByApp(c, counts(hidden, 1, 0)));
		assertThat(everything()).isEqualTo(before);
		ok(cancelClass(head, c, empty));
		closed(edit(head, c, empty, "title", "폐강 뒤"));
		closed(seats(head, c, empty, 5, 0));
		closed(cancelClass(head, c, empty));
		closed(cancelByApp(c, counts(empty, 0, 0)));
	}

	// ---------------------------------------------------------------- 43

	@Test
	void addedSeatsGoToWaitersInOrderAndSmallerThanCurrentIsRefused() throws Exception {
		Gym gym = newGym("정원 확대");
		UUID c = gym.center();
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 5, true);
		Member first = registered(gym);
		bookOk(first, lesson, newPass(gym, first, 3, null));
		List<UUID> pass = new ArrayList<>();
		List<UUID> wait = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			Member m = registered(gym);
			pass.add(newPass(gym, m, 3, null));
			wait.add(waitOk(m, lesson, pass.get(i)));
		}
		closed(seats(gym.admin(), c, lesson, 1, 3));
		for (Object[] bad : new Object[][] { { 0, 5 }, { -1, 5 }, { 3, -1 }, { null, 5 }, { 3, null }, { 3.5, 5 }, { "3", 5 }, { 2147483648L, 5 } }) {
			invalid(seats(gym.admin(), c, lesson, bad[0], bad[1]));
		}
		invalid(business(gym.admin(), c, CAPACITY, map("classId", lesson, "capacity", 3), UUID.randomUUID()));
		// 두 자리를 늘리면 앞의 두 명만 확정된다. 대기 정원은 지금 인원까지 줄일 수 있다.
		ok(seats(gym.admin(), c, lesson, 3, 4));
		for (int i = 0; i < 4; i++) {
			assertThat(bookingStatus(wait.get(i))).isEqualTo(i < 2 ? "confirmed" : "waiting");
			assertThat(remaining(pass.get(i))).isEqualTo(i < 2 ? 2 : 3);
			assertThat(notices(wait.get(i))).isEqualTo(i < 2 ? "promoted|대기 예약 확정|" + text(
					"select to_char(starts_at at time zone 'Asia/Seoul','FMMM\"월\" FMDD\"일\"') from app.classes where id=?", lesson)
					+ notices(wait.get(i)).split("일", 2)[1] : "");
		}
		assertThat(notifications(c, "promoted")).isEqualTo(2);
		closed(seats(gym.admin(), c, lesson, 2, 4));
		closed(seats(gym.admin(), c, lesson, 3, 1));
		ok(seats(gym.admin(), c, lesson, 3, 2));
		ok(seats(app, c, lesson, 3, 2));
		assertThat(notifications(c, "promoted")).isEqualTo(2);
		ok(seats(app, c, lesson, 10, 0 + 2));
		assertThat(count("select count(*) from app.bookings where class_id=? and status='confirmed'", lesson)).isEqualTo(5);
		ok(seats(gym.admin(), c, lesson, 5, 0));
		assertInvariants(c);
		assertHoldInvariants(c);
	}

	@Test
	void overbookedClassNeedsRealRoomBeforeAnyoneIsPromoted() throws Exception {
		Line v = line(threeDays());
		Gym gym = v.gym();
		UUID c = gym.center();
		for (int i = 0; i < 2; i++) {
			Member m = registered(gym);
			proxyBook(gym, m.centerMemberId(), v.lesson(), newPass(gym, m, 3, null));
		}
		// 확정 3명, 정원 1명. 그대로 두거나 늘리는 것은 되지만 자리가 나야 승격된다.
		ok(seats(gym.admin(), c, v.lesson(), 1, 2));
		ok(seats(gym.admin(), c, v.lesson(), 3, 2));
		assertStillWaiting(v);
		closed(seats(gym.admin(), c, v.lesson(), 2, 2));
		ok(seats(gym.admin(), c, v.lesson(), 4, 2));
		assertFirstPromotedOnce(v);
		assertHoldInvariants(c);
	}

	@Test
	void ineligibleOrLateWaitersAreNotPromotedByMoreSeats() throws Exception {
		Line v = line(kst(today().plusDays(1), 23, 0));
		UUID c = v.gym().center();
		// 첫 대기자의 권이 그 수업을 더 이상 덮지 못하면 다음 사람이 확정된다.
		sql("update app.passes set ends_on=? where id=?", today(), v.p1());
		ok(seats(v.gym().admin(), c, v.lesson(), 2, 5));
		assertThat(closeOf(v.b1())).isEqualTo("expired/ineligible");
		assertThat(bookingStatus(v.b2())).isEqualTo("confirmed");
		assertThat(remaining(v.p1()) + "," + remaining(v.p2())).isEqualTo("3,2");

		Line late = line(clock.base().plus(Duration.ofHours(3)));
		moveTo(clock.base().plus(Duration.ofHours(1)));
		ok(seats(fresh(late.gym().admin()), late.gym().center(), late.lesson(), 9, 5));
		assertThat(closeOf(late.b1()) + closeOf(late.b2())).isEqualTo("expired/deadlineexpired/deadline");
		assertThat(remaining(late.p1()) + remaining(late.p2())).isEqualTo(6);
		assertThat(notices(late.b1())).isEqualTo("wait_ended|대기 종료|" + DAY.format(clock.base().plus(Duration.ofHours(2))) + " "
				+ column(late.lesson(), "title") + " 대기가 끝났어요.");
	}

	// ---------------------------------------------------------------- 44

	private record Seat(String name, Member m, UUID pass, UUID booking, String uses, boolean told) {
	}

	/** 여러 권과 회원을 섞은 폐강. uses는 폐강 뒤 잔여 횟수(무제한 -)다. */
	@ParameterizedTest
	@ValueSource(booleans = { false, true })
	void cancellingGivesBackEveryUseOnceAndTellsEachMemberOnce(boolean byApp) throws Exception {
		Gym gym = newGym("폐강 섞임");
		UUID c = gym.center();
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 7, 10, true);
		UUID other = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 7, 1, true);
		List<Seat> seats = new ArrayList<>();
		Member a = registered(gym);
		UUID pa = holdPass(gym, a);
		seats.add(new Seat("횟수권", a, pa, bookOk(a, lesson, pa), "10", true));
		Member b = registered(gym);
		UUID pb = passWith(gym, b, "unlimited", null, null, today(), today().plusDays(30), 0, 0);
		seats.add(new Seat("기간권", b, pb, bookOk(b, lesson, pb), "-", true));
		Member d = registered(gym);
		UUID pd = newPass(gym, d, 1, null);
		seats.add(new Seat("마지막 한 번", d, pd, bookOk(d, lesson, pd), "1", true));
		Member e = registered(gym);
		UUID old = newPass(gym, e, 3, null);
		UUID now = newPass(gym, e, 3, null);
		UUID dropped = bookOk(e, lesson, old);
		ok(cancelBooking(e.token(), dropped, UUID.randomUUID()));
		UUID again = bookOk(e, lesson, now);
		seats.add(new Seat("다른 권으로 다시 예약", e, now, again, "3", true));
		Member f = registered(gym);
		UUID pf = holdPass(gym, f);
		holdOk(f, pf, today(), today().plusDays(1));
		seats.add(new Seat("홀딩 중인 권", f, pf, proxyBook(gym, f.centerMemberId(), lesson, pf), "10", true));
		Member g = registered(gym);
		UUID pg = newPass(gym, g, 3, null);
		seats.add(new Seat("종료일 지난 권", g, pg, bookOk(g, lesson, pg), "3", true));
		Member h = registered(gym);
		UUID ph = newPass(gym, h, 4, null);
		UUID elsewhere = bookOk(h, other, ph);
		seats.add(new Seat("다른 수업도 예약", h, ph, bookOk(h, lesson, ph), "3", true));
		Member gone = registered(gym);
		UUID pgone = newPass(gym, gone, 3, null);
		UUID left = waitOk(gone, lesson, pgone);
		List<Seat> waits = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			Member w = registered(gym);
			UUID p = i == 1 ? passWith(gym, w, "unlimited", null, null, today(), today().plusDays(30), 0, 0) : newPass(gym, w, 3, null);
			waits.add(new Seat("대기 " + i, w, p, waitOk(w, lesson, p), i == 1 ? "-" : "3", true));
		}
		ok(leave(gone.token(), c, UUID.randomUUID()));
		sql("update app.passes set starts_on=?,ends_on=? where id=?", today().minusDays(9), today().minusDays(1), pg);
		String untouched = text("select to_jsonb(x)::text from app.bookings x where id=?", elsewhere) + passState(old) + passState(pgone)
				+ text("select to_jsonb(x)::text from app.bookings x where id=?", left);
		String title = column(lesson, "title");
		String message = "class_cancelled|수업 폐강|" + DAY.format(threeDays()) + " " + title + " 수업이 폐강됐어요.";
		assertThat(message.length()).isLessThan(80);

		UUID r = UUID.randomUUID();
		Map<String, Object> input = byApp ? counts(lesson, 7, 3, " " + REASON + "\u3000") : map("classId", lesson);
		Admin actor = byApp ? app : gym.admin();
		JsonNode done = data(business(actor, c, CANCEL, input, r));
		assertThat(done.toString()).isEqualTo("{\"classId\":\"" + lesson + "\"}");
		assertThat(column(lesson, "cancelled_at='" + odt(clock.base()) + "'")).isEqualTo("true");
		for (Seat s : seats) {
			assertThat(closeOf(s.booking())).as(s.name()).isEqualTo("cancelled/class_cancel");
			assertThat(passState(s.pass()).split(",")[3]).as(s.name()).isEqualTo(s.uses());
			assertThat(ledger(s.booking(), "refund")).as(s.name()).isEqualTo(s.uses().equals("-") ? 0 : 1);
			assertThat(events(s.booking())).as(s.name()).endsWith("cancel:system:class_cancel");
		}
		assertThat(text("select exhausted_on is null from app.passes where id=?", pd)).isEqualTo("t");
		assertThat(text("select string_agg(uses_delta||':'||actor_kind||':'||reason_code,',') from app.pass_ledger where booking_id=? "
				+ "and kind='refund'", seats.getFirst().booking())).isEqualTo("1:system:class_cancel");
		for (Seat s : waits) {
			assertThat(closeOf(s.booking())).as(s.name()).isEqualTo("expired/class_cancel");
			assertThat(passState(s.pass()).split(",")[3]).as(s.name()).isEqualTo(s.uses());
			assertThat(count("select count(*) from app.pass_ledger where booking_id=?", s.booking())).as(s.name()).isZero();
			assertThat(notices(s.booking())).as(s.name()).isEqualTo(message);
			assertThat(events(s.booking())).as(s.name()).endsWith("expire:system:class_cancel");
		}
		for (Seat s : seats) {
			assertThat(notices(s.booking())).as(s.name()).endsWith(message);
			assertThat(call("GET", "/api/v1/me/notifications?centerId=" + c, s.m().token(), null).raw().body())
				.contains(message.split("\\|")[2]).doesNotContain(REASON, "app_admin");
		}
		assertThat(cancelledNotices(lesson)).isEqualTo(10);
		assertThat(notifications(c, "promoted") + notifications(c, "booking_cancelled")).isEqualTo(1);
		assertThat(ledger(dropped, "refund")).isOne();
		assertThat(text("select to_jsonb(x)::text from app.bookings x where id=?", elsewhere) + passState(old) + passState(pgone)
				+ text("select to_jsonb(x)::text from app.bookings x where id=?", left)).isEqualTo(untouched);
		assertHoldInvariants(c);

		// 재전송과 X8은 원래 결과이고 한 번 더 돌려주지 않는다. 다른 내용의 같은 키와 새 폐강은 거절이다.
		String after = everything();
		assertThat(data(business(actor, c, CANCEL, input, r))).isEqualTo(done);
		JsonNode known = data(x8(actor.token(), CANCEL, r, c, input));
		assertThat(known.path("state").asString()).isEqualTo("DONE");
		assertThat(known.path("result")).isEqualTo(done);
		Map<String, Object> changed = byApp ? counts(lesson, 7, 3, "다른 사유") : map("classId", other);
		assertFailure(business(actor, c, CANCEL, changed, r), 409, "REQUEST_CONFLICT");
		assertFailure(x8(actor.token(), CANCEL, r, c, changed), 409, "REQUEST_CONFLICT");
		closed(business(actor, c, CANCEL, byApp ? counts(lesson, 0, 0) : input, UUID.randomUUID()));
		assertThat(everything()).isEqualTo(after);
		// 되돌리는 기능이 없고 폐강된 수업은 예약할 수 없다.
		assertThat(book(a.token(), lesson, pa, UUID.randomUUID()).status()).isNotEqualTo(200);
		assertThat(remaining(pa)).isEqualTo(10);
	}

	/** 시작한 수업도 끝나기 전이면 폐강한다. 회수된 권과 연결이 끝난 회원의 예약, 출석이 든 예약이 남아 있다. */
	@Test
	void cancellingAStartedClassAlsoRepaysRevokedPassesAndDisconnectedMembers() throws Exception {
		Gym gym = newGym("진행 중 폐강");
		UUID c = gym.center();
		Instant s = clock.base().plusSeconds(5);
		UUID lesson = newClassAt(gym, s, s.plusSeconds(3000), 5, 0, true);
		List<Member> m = new ArrayList<>();
		List<UUID> pass = new ArrayList<>();
		List<UUID> booking = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			m.add(registered(gym));
			pass.add(newPass(gym, m.get(i), 3, null));
			booking.add(proxyBook(gym, m.get(i).centerMemberId(), lesson, pass.get(i)));
		}
		clock.advance(Duration.ofSeconds(6));
		ok(business(gym.admin(), c, "set_attendance", map("bookingId", booking.get(0), "attendance", "present"), UUID.randomUUID()));
		ok(revokePass(gym.admin(), c, pass.get(1), UUID.randomUUID()));
		ok(leave(m.get(2).token(), c, UUID.randomUUID()));
		ok(withdrawNow(m.get(3).token()));
		long live = count("select count(*) from app.bookings where class_id=? and status='confirmed'", lesson);
		assertThat(live).isGreaterThanOrEqualTo(3);
		closed(cancelByApp(c, counts(lesson, live - 1, 0, REASON)));
		ok(cancelByApp(c, counts(lesson, live, 0, REASON)));
		for (int i = 0; i < 4; i++) {
			if (count("select count(*) from app.bookings where id=?", booking.get(i)) == 1) {
				assertThat(bookingStatus(booking.get(i))).isEqualTo("cancelled");
				assertThat(remaining(pass.get(i))).isEqualTo(3);
				assertThat(ledger(booking.get(i), "refund")).isOne();
			}
		}
		assertThat(text("select attendance from app.bookings where id=?", booking.get(0))).isEqualTo("present");
		// 연결이 끝났거나 탈퇴한 사람에게는 알리지 않는다.
		assertThat(cancelledNotices(lesson)).isEqualTo(2);
		assertHoldInvariants(c);
	}

	@Test
	void theAppAdminSendsCountsAlwaysAndAReasonOnlyWithConfirmedBookings() throws Exception {
		Line v = line(threeDays());
		Gym gym = v.gym();
		UUID c = gym.center();
		UUID empty = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 2, 2, true);
		String before = everything();
		for (Map<String, Object> bad : List.of(map("classId", v.lesson()), counts(v.lesson(), 1, null), counts(v.lesson(), null, 2),
				counts(v.lesson(), -1, 2), counts(v.lesson(), "1", 2), counts(v.lesson(), 1.5, 2), counts(v.lesson(), 1, 2),
				counts(v.lesson(), 1, 2, null), counts(v.lesson(), 1, 2, " \u3000"), counts(v.lesson(), 1, 2, 5),
				counts(empty, 0, 0, REASON), counts(empty, 0, 0, null), counts(empty, 0, 0, ""))) {
			Reply reply = cancelByApp(c, bad);
			assertThat(reply.status()).as(bad.toString()).isEqualTo(400);
			invalid(reply);
		}
		// 읽은 인원과 다르면 사유와 무관하게 상태 오류다. 예약자가 없다고 보고 사유를 뺀 요청도 여기서 막힌다.
		for (Map<String, Object> old : List.of(counts(v.lesson(), 0, 0), counts(v.lesson(), 0, 2), counts(v.lesson(), 1, 1, REASON),
				counts(v.lesson(), 2, 2, REASON), counts(empty, 1, 0, REASON), counts(empty, 0, 1))) {
			closed(cancelByApp(c, old));
		}
		// 직원은 앱 관리자용 값을 보낼 수 없다.
		for (Map<String, Object> extra : List.of(counts(v.lesson(), 1, 2), map("classId", v.lesson(), "reason", REASON),
				map("classId", v.lesson(), "expectedConfirmedCount", null))) {
			invalid(business(gym.admin(), c, CANCEL, extra, UUID.randomUUID()));
		}
		assertThat(everything()).isEqualTo(before);

		UUID r = UUID.randomUUID();
		ok(business(app, c, CANCEL, counts(empty, 0, 0), r));
		assertThat(data(x8(app.token(), CANCEL, r, c, counts(empty, 0, 0))).path("state").asString()).isEqualTo("DONE");
		ok(cancelByApp(c, counts(v.lesson(), 1, 2, REASON)));
		String day = "?fromDate=" + today() + "&untilDate=" + today().plusDays(1) + "&operation=" + CANCEL;
		JsonNode rows = data(call("GET", adminBase(c) + "/activities" + day, app.token(), null));
		assertThat(rows.size()).isEqualTo(2);
		Admin worker = coach(c, "history_read", "member_read", "pass_read");
		for (JsonNode row : rows) {
			boolean full = row.path("targetId").asString().equals(v.lesson().toString());
			assertThat(row.path("actorRole").asString()).isEqualTo("app_admin");
			assertThat(row.has("actorLoginId")).isFalse();
			for (Admin viewer : List.of(app, gym.admin(), worker)) {
				JsonNode detail = data(call("GET", adminBase(c) + "/activities/" + row.path("eventId").asString(), viewer.token(), null));
				assertThat(detail.has("reason")).isEqualTo(full && viewer != worker);
				assertThat(detail.toString()).doesNotContain(app.accountId().toString());
				if (full && viewer != worker) {
					assertThat(detail.path("reason").asString()).isEqualTo(REASON);
					assertThat(detail.path("before")).isEqualTo(objectMapper.readTree("{\"cancelledAt\":null,\"confirmedCount\":1,\"waitingCount\":2}"));
					assertThat(detail.path("after")).isEqualTo(objectMapper.readTree("{\"cancelledAt\":\"" + UTC.format(clock.base())
							+ "\",\"confirmedCount\":0,\"waitingCount\":0}"));
				}
			}
		}
	}

	/** 앱 관리자가 빈 수업으로 읽은 뒤 예약이 끼어들면 사유 없는 폐강은 되지 않는다. */
	@Test
	void aBookingThatArrivesWhileCancellingCannotSkipTheReason() throws Exception {
		Gym gym = newGym("폐강 끼어듦");
		UUID c = gym.center();
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 2, 1, true);
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending booking = start(() -> book(m.token(), lesson, pass, UUID.randomUUID()));
			awaitLockWaiters(1);
			Pending closing = start(() -> cancelByApp(c, counts(lesson, 0, 0)));
			awaitLockWaiters(2);
			db.commit();
			ok(booking.get());
			closed(closing.get());
		}
		assertThat(column(lesson, "cancelled_at is null")).isEqualTo("true");
		assertThat(count("select count(*) from private.center_actions where center_id=? and operation=?", c, CANCEL)).isZero();
		assertThat(remaining(pass)).isEqualTo(2);
	}

	/** 어느 단계에서 실패해도 전부 되돌아가고 같은 키로 다시 할 수 있다. 일부러 내는 오류는 P0001이다. */
	@ParameterizedTest
	@ValueSource(strings = { "notifications:new.kind='class_cancelled'", "pass_ledger:new.kind='refund'",
			"booking_events:new.event_kind='expire'", "command_results:new.operation='cancel_class'" })
	void aFailureAnywhereRollsBackTheWholeCancellation(String where) throws Exception {
		Line v = line(threeDays());
		UUID c = v.gym().center();
		String[] at = where.split(":", 2);
		String before = everything();
		UUID r = UUID.randomUUID();
		Map<String, Object> input = map("classId", v.lesson());
		sql("""
				create function private.test_class_cancel_failure() returns trigger language plpgsql as $$
				begin raise exception 'test failure'; end $$""");
		try {
			sql("create trigger test_class_cancel before insert on app." + at[0] + " for each row when (" + at[1]
					+ ") execute function private.test_class_cancel_failure()");
			assertThat(business(v.gym().admin(), c, CANCEL, input, r).status()).isGreaterThanOrEqualTo(500);
			assertThat(everything()).isEqualTo(before);
			assertThat(data(x8(v.gym().admin().token(), CANCEL, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
		}
		finally {
			sql("drop trigger if exists test_class_cancel on app." + at[0]);
			sql("drop function private.test_class_cancel_failure()");
		}
		ok(business(v.gym().admin(), c, CANCEL, input, r));
		assertThat(remaining(v.pass())).isEqualTo(10);
		assertThat(cancelledNotices(v.lesson())).isEqualTo(3);
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- 자격과 정지

	@Test
	void onlyTheRightPeopleMayChangeAClassAndMissingOnesLookTheSame() throws Exception {
		Gym gym = newGym("수업 변경 권한");
		Gym far = newGym("수업 변경 다른 센터");
		UUID c = gym.center();
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 1, true);
		UUID theirs = newClassAt(far, threeDays(), threeDays().plusSeconds(3000), 1, 1, true);
		Admin manager = coach(c, "schedule_read", "class_manage");
		Admin others = coach(c, ALL_PERMISSIONS.stream().filter(p -> !p.equals("class_manage")).toArray(String[]::new));
		Admin retired = coach(c, "schedule_read", "class_manage");
		sql("update private.admin_memberships set active=false where account_id=?", retired.accountId());
		Member m = registered(gym);
		String before = everything();
		List<Map<String, Object>> inputs = List.of(map("title", "x"), map("capacity", 2, "waitCapacity", 1), map());
		List<String> ops = List.of(EDIT, CAPACITY, CANCEL);
		for (int i = 0; i < 3; i++) {
			for (UUID target : List.of(theirs, UUID.randomUUID())) {
				Map<String, Object> input = map("classId", target);
				input.putAll(inputs.get(i));
				denied(business(gym.admin(), c, ops.get(i), input, UUID.randomUUID()));
				if (i == 2) {
					input.putAll(counts(target, 0, 0));
				}
				denied(business(app, c, ops.get(i), input, UUID.randomUUID()));
			}
			Map<String, Object> input = map("classId", lesson);
			input.putAll(inputs.get(i));
			for (Admin outsider : List.of(others, far.admin())) {
				denied(business(outsider, c, ops.get(i), input, UUID.randomUUID()));
			}
			// 비활성이 된 코치는 로그인 자체가 끊긴다.
			assertFailure(business(retired, c, ops.get(i), input, UUID.randomUUID()), 401, "SESSION_INVALID");
			Admin asMember = new Admin(null, null, null, m.token());
			assertThat(business(asMember, c, ops.get(i), input, UUID.randomUUID()).status()).isIn(401, 403);
			assertThat(business(new Admin(null, null, null, null), c, ops.get(i), input, UUID.randomUUID()).status()).isEqualTo(401);
		}
		// 다른 센터의 수업 종류로 옮길 수 없다.
		denied(edit(gym.admin(), c, lesson, "classTypeId", far.classType()));
		denied(edit(gym.admin(), c, lesson, "classTypeId", UUID.randomUUID()));
		// 정원은 최고 관리자와 앱 관리자만 바꾼다.
		denied(seats(manager, c, lesson, 2, 1));
		assertThat(everything()).isEqualTo(before);
		UUID r = UUID.randomUUID();
		Map<String, Object> title = map("classId", lesson, "title", "코치가 고침");
		ok(business(manager, c, EDIT, title, r));
		assertThat(data(x8(manager.token(), EDIT, r, c, title)).path("state").asString()).isEqualTo("DONE");
		ok(seats(gym.admin(), c, lesson, 2, 1));
		ok(cancelClass(manager, c, lesson));
		assertThat(text("select string_agg(operation||':'||actor_kind,',' order by operation) from private.center_actions where target_id=? "
				+ "and operation<>'create_class'", lesson)).isEqualTo("cancel_class:admin,change_capacity:admin,update_class:admin");
	}

	@Test
	void suspensionStopsStaffButNotTheAppAdminOrFinishedRequests() throws Exception {
		Line v = line(threeDays());
		Gym gym = v.gym();
		UUID c = gym.center();
		UUID done = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 2, 2, true);
		List<String> ops = List.of(EDIT, CAPACITY, CANCEL);
		List<Map<String, Object>> inputs = List.of(map("classId", done, "title", "정지 전"),
				map("classId", done, "capacity", 3, "waitCapacity", 2), map("classId", done));
		List<UUID> keys = new ArrayList<>();
		for (int i = 0; i < 3; i++) {
			keys.add(UUID.randomUUID());
			ok(business(gym.admin(), c, ops.get(i), inputs.get(i), keys.get(i)));
		}
		ok(suspend(c, 1));
		String before = everything();
		for (int i = 0; i < 3; i++) {
			ok(business(gym.admin(), c, ops.get(i), inputs.get(i), keys.get(i)));
			assertThat(data(x8(gym.admin().token(), ops.get(i), keys.get(i), c, inputs.get(i))).path("state").asString())
				.isEqualTo("DONE");
		}
		closed(edit(gym.admin(), c, v.lesson(), "title", "정지 중"));
		closed(seats(gym.admin(), c, v.lesson(), 3, 2));
		closed(cancelClass(gym.admin(), c, v.lesson()));
		assertThat(everything()).isEqualTo(before);
		// 앱 관리자는 정지 중에도 바꾸지만 늘린 자리에 아무도 올라가지 않는다. 복구하면 순서대로 찬다.
		ok(edit(app, c, v.lesson(), "title", "앱 관리자"));
		ok(seats(app, c, v.lesson(), 2, 2));
		assertStillWaiting(v);
		ok(resume(c, 2));
		assertFirstPromotedOnce(v);
		ok(suspend(c, 3));
		ok(cancelByApp(c, counts(v.lesson(), 2, 1, REASON)));
		assertThat(remaining(v.pass()) + "," + remaining(v.p1()) + "," + remaining(v.p2())).isEqualTo("10,3,3");
		assertThat(cancelledNotices(v.lesson())).isEqualTo(3);
		assertHoldInvariants(c);
	}

	@Test
	void repeatedKeysReturnTheFirstResultEvenAfterLaterChanges() throws Exception {
		Gym gym = newGym("수정 재전송");
		UUID c = gym.center();
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 1, true);
		UUID r = UUID.randomUUID();
		Map<String, Object> input = map("classId", lesson, "startsAt", threeDays().plusSeconds(600).toString());
		assertThat(data(x8(gym.admin().token(), EDIT, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
		ok(business(gym.admin(), c, EDIT, input, r));
		ok(edit(gym.admin(), c, lesson, "startsAt", threeDays().plusSeconds(1200).toString()));
		String row = lessonRow(lesson);
		ok(business(gym.admin(), c, EDIT, input, r));
		// 같은 시각의 다른 표기는 같은 요청이다.
		Map<String, Object> seoul = map("classId", lesson, "startsAt",
				threeDays().plusSeconds(600).atOffset(ZoneOffset.ofHours(9)).toString());
		ok(business(gym.admin(), c, EDIT, seoul, r));
		assertThat(data(x8(gym.admin().token(), EDIT, r, c, seoul)).path("state").asString()).isEqualTo("DONE");
		assertThat(lessonRow(lesson)).isEqualTo(row);
		assertFailure(business(gym.admin(), c, EDIT, map("classId", lesson, "title", "다름"), r), 409, "REQUEST_CONFLICT");
		assertFailure(x8(gym.admin().token(), EDIT, r, c, map("classId", lesson, "title", "다름")), 409, "REQUEST_CONFLICT");
		// 정원 요청의 키는 수정 요청의 키와 따로다. 같은 정원으로 다시 바꾸는 것은 성공이다.
		ok(business(gym.admin(), c, CAPACITY, map("classId", lesson, "capacity", 1, "waitCapacity", 1), r));
		assertFailure(business(gym.admin(), c, CAPACITY, map("classId", lesson, "capacity", 2, "waitCapacity", 1), r), 409,
				"REQUEST_CONFLICT");
	}

	/** 관리자 웹은 다른 출처에서 부르므로 PATCH 사전 요청이 통과해야 한다. */
	@Test
	void browsersMaySendPatchFromTheAdminOrigin() throws Exception {
		HttpRequest request = HttpRequest
			.newBuilder(URI.create("http://localhost:" + port + adminBase(UUID.randomUUID()) + "/classes/" + UUID.randomUUID()))
			.method("OPTIONS", HttpRequest.BodyPublishers.noBody())
			.header("Origin", "http://localhost:5173")
			.header("Access-Control-Request-Method", "PATCH")
			.header("Access-Control-Request-Headers", "authorization,content-type")
			.build();
		HttpResponse<String> response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
		assertThat(response.statusCode()).isEqualTo(200);
		assertThat(response.headers().firstValue("Access-Control-Allow-Methods").orElse("")).contains("PATCH");
	}

	// ---------------------------------------------------------------- 글자 수 상한

	/** 상한은 코드 포인트 수다. 이모지 하나는 1, 조합형 한글 한 글자는 낱자 수만큼 센다. */
	@Test
	void textLimitsCountCodePointsOnEveryCallThatStoresThem() throws Exception {
		Gym gym = newGym("글자 수");
		UUID c = gym.center();
		Admin head = gym.admin();
		Member m = registered(gym);
		List<String> units = List.of("가", "😀", "\u1100\u1161");
		for (String unit : units) {
			int size = unit.codePointCount(0, unit.length());
			for (int limit : List.of(50, 100, 2000)) {
				String full = unit.repeat(limit / size);
				String over = full + "a";
				for (Admin actor : List.of(head, app)) {
					if (limit == 50) {
						ok(business(actor, c, "create_class_type", map("name", full), UUID.randomUUID()));
						invalid(business(actor, c, "create_class_type", map("name", over), UUID.randomUUID()));
					}
					if (limit == 100) {
						Map<String, Object> pass = passBody(m.centerMemberId(), "count", 5, null, today(), today().plusDays(9),
								List.of(gym.classType()));
						pass.remove("requestId");
						pass.put("name", full);
						ok(business(actor, c, "issue_pass", pass, UUID.randomUUID()));
						pass.put("name", over);
						invalid(business(actor, c, "issue_pass", pass, UUID.randomUUID()));
					}
					String key = Map.of(50, "instructorName", 100, "title", 2000, "description").get(limit);
					Map<String, Object> lesson = lessonBody(gym.classType(), "상한", threeDays(), threeDays().plusSeconds(3000), 1, 1, true);
					lesson.remove("requestId");
					lesson.put(key, full);
					UUID id = UUID.fromString(data(business(actor, c, "create_class", lesson, UUID.randomUUID())).path("classId").asString());
					lesson.put(key, over);
					invalid(business(actor, c, "create_class", lesson, UUID.randomUUID()));
					String row = lessonRow(id);
					invalid(edit(actor, c, id, key, over));
					assertThat(lessonRow(id)).isEqualTo(row);
					ok(edit(actor, c, id, key, "b" + full.substring(unit.length())));
				}
			}
		}
	}

	@Test
	void longerValuesStoredBeforeTheLimitStopNothing() throws Exception {
		Gym gym = newGym("옛 긴 값");
		UUID c = gym.center();
		String title = "가".repeat(150);
		String text = "나".repeat(2500);
		String teacher = "다".repeat(80);
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 2, true);
		UUID empty = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 1, 2, true);
		Member m = registered(gym);
		Member w = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		UUID wait = newPass(gym, w, 3, null);
		sql("update app.classes set title=?,description=?,instructor_name=? where center_id=?", title, text, teacher, c);
		sql("update app.class_types set name=? where center_id=?", teacher, c);
		sql("update app.passes set name=? where center_id=?", title, c);
		// 끝난 긴 값 요청의 재전송과 X8. V30까지 성공한 결과를 그대로 만든다.
		for (String op : List.of("create_class_type", "create_class")) {
			Map<String, Object> input = op.equals("create_class_type") ? map("name", "짧음")
					: lessonBody(gym.classType(), "짧음", threeDays(), threeDays().plusSeconds(3000), 1, 1, true);
			input.remove("requestId");
			UUID r = UUID.randomUUID();
			JsonNode first = data(business(gym.admin(), c, op, input, r));
			input.put(op.equals("create_class_type") ? "name" : "title", title);
			Map<String, Object> args = new LinkedHashMap<>();
			input.forEach((k, v) -> args.put(JsonKeys.snakeKey(k), v));
			sql("update app.command_results set input_hash=private.command_input_hash(jsonb_build_object('center_id',?::text)"
					+ "||private.command_arguments(?,?::jsonb)) where request_id=?", c, op, objectMapper.writeValueAsString(args), r);
			assertThat(data(business(gym.admin(), c, op, input, r))).isEqualTo(first);
			assertThat(data(x8(gym.admin().token(), op, r, c, input)).path("result")).isEqualTo(first);
			invalid(business(gym.admin(), c, op, input, UUID.randomUUID()));
		}
		ok(edit(gym.admin(), c, lesson, "isVisible", true));
		ok(edit(gym.admin(), c, lesson, "title", title, "instructorName", "새 강사"));
		assertThat(column(lesson, "title||instructor_name")).isEqualTo(title + "새 강사");
		invalid(edit(gym.admin(), c, lesson, "title", title + "라"));
		ok(edit(gym.admin(), c, empty, "startsAt", threeDays().plusSeconds(7260).toString()));
		UUID booking = bookOk(m, lesson, pass);
		UUID waiting = waitOk(w, lesson, wait);
		ok(detail(m.token(), lesson));
		ok(passes(m.token(), c));
		ok(call("GET", adminBase(c) + "/classes/" + lesson + "/roster", gym.admin().token(), null));
		ok(call("GET", adminBase(c) + "/members/" + m.centerMemberId(), gym.admin().token(), null));
		ok(seats(gym.admin(), c, lesson, 1, 1));
		ok(cancelClass(gym.admin(), c, lesson));
		// 본문은 60자에 맞추되 줄이는 것은 수업 이름이고 문장 끝은 남는다.
		for (UUID b : List.of(booking, waiting)) {
			String body = notices(b).substring(notices(b).lastIndexOf('|') + 1);
			assertThat(body).hasSize(60).startsWith(DAY.format(threeDays()) + " 가가").endsWith("가… 수업이 폐강됐어요.");
		}
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- 알림 문구

	@Test
	void pastProxyChangesAreAnnouncedAsPastRecords() throws Exception {
		Gym gym = newGym("지난 기록");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 5, null);
		sql("update app.passes set starts_on=? where id=?", today().minusDays(2), pass);
		Instant s = clock.base().minusSeconds(7200);
		UUID past = newClassAt(gym, s, s.plusSeconds(3000), 2, 0, true);
		Instant n = clock.base().plusSeconds(3600);
		UUID ahead = newClassAt(gym, n, n.plusSeconds(3000), 2, 0, true);
		UUID running = newClassAt(gym, clock.base().minusSeconds(600), clock.base().plusSeconds(600), 2, 0, true);
		for (UUID lesson : List.of(past, ahead, running)) {
			UUID b = proxyBook(gym, m.centerMemberId(), lesson, pass);
			ok(business(app, c, "admin_cancel_booking", cancelInput(c, m.centerMemberId(), b), UUID.randomUUID()));
			String[] sent = notices(b).split(";");
			assertThat(sent).hasSize(2);
			boolean ended = lesson == past;
			assertThat(sent[0]).startsWith(ended ? "booked|지난 수업 기록이 추가됐어요|" : "booked|예약 확정|");
			assertThat(sent[1]).startsWith(ended ? "booking_cancelled|지난 수업 기록이 취소됐어요|" : "booking_cancelled|예약 취소|");
			String booked = sent[0].split("\\|")[2];
			String cancelled = sent[1].split("\\|")[2];
			assertThat(booked).contains(column(lesson, "title").substring(0, 10));
			if (ended) {
				assertThat(cancelled).isEqualTo(booked).doesNotContain("됐어요");
			}
			else {
				assertThat(booked).endsWith(" 예약이 확정됐어요.");
				assertThat(cancelled).isEqualTo(booked.replace("예약이 확정됐어요.", "예약이 취소됐어요."));
			}
		}
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void databaseRolesPoliciesAndConstraintsAreNarrow() throws Exception {
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.proname in ('update_class','change_capacity','cancel_class','open_class','check_length','blank_text')"""))
			.isEqualTo("blank_text:gym_deploy:false:true:false:false cancel_class:gym_command_exec:false:true:false:false "
					+ "change_capacity:gym_command_exec:false:true:false:false check_length:gym_command_exec:false:true:false:false "
					+ "open_class:gym_command_exec:false:true:false:false update_class:gym_command_exec:false:true:false:false");
		assertThat(text("""
				select coalesce(string_agg(p.proname||':'||p.proowner::regrole,','),'') from pg_proc p
				where p.pronamespace in ('core'::regnamespace,'private'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isEmpty();
		assertThat(count("""
				select count(*) from pg_class t where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and t.relname<>'shedlock' and (has_any_column_privilege('gym_app',t.oid,'SELECT,INSERT,UPDATE') or has_table_privilege('gym_app',t.oid,'DELETE,TRUNCATE'))"""))
			.isZero();
		assertThat(text("""
				select string_agg(r||':'||has_schema_privilege(r,'private','CREATE')||':'||has_schema_privilege(r,'core','CREATE'),',')
				from unnest(array['gym_auth','gym_notify','gym_command_accept','gym_command_exec','gym_result_read','gym_app']) r"""))
			.doesNotContain("true");
		assertThat(text("""
				select string_agg(a.attname,',' order by a.attname) from pg_attribute a where a.attrelid='app.classes'::regclass and a.attnum>0
				  and not a.attisdropped and has_column_privilege('gym_command_exec',a.attrelid,a.attnum,'UPDATE')"""))
			.isEqualTo("booking_closes_at,cancel_closes_at,cancelled_at,capacity,class_type_id,description,ends_at,instructor_name,"
					+ "is_visible,opens_at,remind_at,starts_at,title,wait_capacity");
		assertThat(count("select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.classes'::regclass,"
				+ "'app.bookings'::regclass,'app.notifications'::regclass,'app.passes'::regclass)")).isEqualTo(4);
		// 관리자 업무를 나열한 함수·정책·제약에 새 동작이 빠지지 않았다. 예약 사건은 폐강도 system 주체라 처리자 정책이 필요 없다.
		assertThat(text("""
				select coalesce(string_agg(name,',' order by name),'') from (
				  select proname::text name,prosrc body from pg_proc where pronamespace in ('core'::regnamespace,'private'::regnamespace)
				  union all select policyname::text,coalesce(qual,'')||coalesce(with_check,'') from pg_policies
				  union all select conname::text,pg_get_constraintdef(oid) from pg_constraint) z
				where body like '%admin_cancel_wait%' and body not like '%cancel_class%' and name not like '%booking_event%'""")).isEmpty();

		Gym gym = newGym("폐강 이력 제약");
		String add = """
				insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,reason,before_value,after_value)
				select gen_random_uuid(),'%s','app_admin',account_id,qualification_id,'cancel_class',gen_random_uuid(),now(),%s from private.app_admins
				where account_id='%s'""";
		String open = "'{\"cancelled_at\":null,\"confirmed_count\":%d,\"waiting_count\":0}'";
		String shut = "'{\"cancelled_at\":\"2026-01-01T00:00:00Z\",\"confirmed_count\":0,\"waiting_count\":0}'";
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, add.formatted(gym.center(), "null,null,null", app.accountId()));
			exec(db, add.formatted(gym.center(), "'x'," + open.formatted(1) + "," + shut, app.accountId()));
			for (String values : List.of("'x',null,null", "null," + open.formatted(1) + "," + shut, "' '," + open.formatted(1) + "," + shut,
					"'x'," + open.formatted(0) + "," + shut, "'x'," + shut + "," + shut, "'x',null," + shut)) {
				var point = db.setSavepoint();
				assertThatThrownBy(() -> exec(db, add.formatted(gym.center(), values, app.accountId()))).as(values)
					.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("23514"));
				db.rollback(point);
			}
			db.rollback();
		}
	}

}
