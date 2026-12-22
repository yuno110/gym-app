package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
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

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** V29 출석 입력·정정(53), 오늘 현황(Y8), 승인 대기 건수. 변경과 조회는 모두 실제 HTTP로 부른다. */
class AttendanceDashboardIntegrationTest extends CenterSuspensionSupport {

	private static final String OP = "set_attendance";

	private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSSSS'Z'")
		.withZone(ZoneOffset.UTC);

	// ---------------------------------------------------------------- 도우미

	private static Map<String, Object> staff(UUID booking, String attendance) {
		return map("bookingId", booking, "attendance", attendance);
	}

	private static Map<String, Object> byApp(UUID booking, String attendance, String expected) {
		return map("bookingId", booking, "attendance", attendance, "expectedAttendance", expected);
	}

	private static Map<String, Object> byApp(UUID booking, String attendance, String expected, String reason) {
		Map<String, Object> out = byApp(booking, attendance, expected);
		out.put("reason", reason);
		return out;
	}

	private Reply attend(Admin actor, UUID center, Map<String, Object> input) throws Exception {
		return business(actor, center, OP, input, UUID.randomUUID());
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static String saved(UUID booking) throws Exception {
		return text("""
				select concat_ws('/',attendance,private.utc_text(checked_at),checked_by,(select actor_kind from private.center_actions a
				  where a.id=b.app_action_id)) from app.bookings b where id=?""", booking);
	}

	/** 출석 사건만 순서대로. */
	private static String events(UUID booking) throws Exception {
		return text("""
				select coalesce(string_agg(coalesce(old_attendance,'-')||'>'||new_attendance||':'||actor_kind,',' order by event_no),'')
				from app.booking_events where booking_id=? and event_kind='attendance'""", booking);
	}

	/** 마지막 값이 마지막 사건과 같고 사건의 앞뒤 값이 끊기지 않는다. 사건과 관리자 이력은 한 건씩 짝이 맞는다. */
	private static void assertChain(UUID booking) throws Exception {
		assertThat(count("""
				select count(*) from (select old_attendance,lag(new_attendance) over (order by event_no) as earlier
				  from app.booking_events where booking_id=? and event_kind='attendance') z where old_attendance is distinct from earlier""",
				booking)).isZero();
		assertThat(text("select attendance from app.bookings where id=?", booking)).isEqualTo(text("""
				select new_attendance from app.booking_events where booking_id=? and event_kind='attendance' order by event_no desc limit 1""",
				booking));
		assertThat(count("select count(*) from private.center_actions where operation='set_attendance' and target_id=?", booking))
			.isEqualTo(count("select count(*) from app.booking_events where event_kind='attendance' and booking_id=?", booking));
	}

	/** 출석이 바꾸면 안 되는 자료 전부: 수강권·원장·홀딩·알림·수업, 출석 열을 뺀 예약, 출석이 아닌 사건. */
	private static String untouched(UUID center) throws Exception {
		return text("""
				select md5(string_agg(v,'|' order by v))||':'||count(*) from (
				  select 'p'||to_jsonb(x)::text v from app.passes x where center_id=?1
				  union all select 'g'||to_jsonb(x)::text from app.pass_ledger x where center_id=?1
				  union all select 'h'||to_jsonb(x)::text from app.pass_holds x where center_id=?1
				  union all select 'n'||to_jsonb(x)::text from app.notifications x where center_id=?1
				  union all select 'l'||to_jsonb(x)::text from app.classes x where center_id=?1
				  union all select 'e'||to_jsonb(x)::text from app.booking_events x where center_id=?1 and event_kind<>'attendance'
				  union all select 'b'||(to_jsonb(x)-array['attendance','checked_at','checked_by','app_action_id','app_operation','updated_at'])::text
				    from app.bookings x where center_id=?1) z""".replace("?1", "'" + center + "'"));
	}

	/** 3시간 뒤 시작하는 수업과 확정 예약 n건. */
	private record Room(Gym gym, UUID lesson, Instant start, List<Member> members, List<UUID> bookings) {

		UUID center() {
			return gym.center();
		}

		UUID b(int i) {
			return bookings.get(i);
		}
	}

	private Room room(String name, int n) throws Exception {
		Gym gym = newGym(name);
		Instant start = clock.base().plus(Duration.ofHours(3));
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), Math.max(n, 1), 3, true);
		List<Member> members = new ArrayList<>();
		List<UUID> bookings = new ArrayList<>();
		for (int i = 0; i < n; i++) {
			members.add(registered(gym));
			bookings.add(bookOk(members.get(i), lesson, holdPass(gym, members.get(i))));
		}
		return new Room(gym, lesson, start, members, bookings);
	}

	private Room started(Room room) throws Exception {
		moveTo(room.start());
		return new Room(new Gym(room.center(), fresh(room.gym().admin()), room.gym().classType()), room.lesson(), room.start(),
				room.members().stream().map(this::fresh).toList(), room.bookings());
	}

	private Reply x6(Admin actor, UUID center, UUID lesson) throws Exception {
		return call("GET", adminBase(center) + "/classes/" + lesson + "/roster", actor.token(), null);
	}

	private Reply today(String token, UUID center) throws Exception {
		return call("GET", adminBase(center) + "/dashboard/today", token, null);
	}

	private Reply pending(String token, UUID center) throws Exception {
		return call("GET", adminBase(center) + "/join-requests/pending-count", token, null);
	}

	// ---------------------------------------------------------------- 53 직원

	@Test
	void staffRecordAndCorrectOnlyConfirmedBookingsFromTheStart() throws Exception {
		Room room = room("출석", 4);
		UUID c = room.center();
		Gym far = newGym("출석 밖");
		UUID theirs;
		{
			UUID lesson = newClassAt(far, room.start(), room.start().plusSeconds(3000), 1, 0, true);
			Member m = registered(far);
			theirs = bookOk(m, lesson, holdPass(far, m));
		}
		// 폐강한 수업의 확정 예약, 회원이 취소한 예약, 마감 전이라 살아 있는 대기.
		UUID closedLesson = newClassAt(room.gym(), room.start().minusSeconds(3600), room.start().minusSeconds(60), 1, 0, true);
		Member extra = registered(room.gym());
		UUID pass = holdPass(room.gym(), extra);
		UUID onClosed = bookOk(extra, closedLesson, pass);
		sql("update app.classes set cancelled_at=? where id=?", odt(clock.base()), closedLesson);
		ok(cancelBooking(room.members().get(3).token(), room.b(3), UUID.randomUUID()));
		UUID later = newClassAt(room.gym(), room.start().plus(Duration.ofDays(1)), room.start().plus(Duration.ofDays(1)).plusSeconds(3000),
				1, 3, true);
		bookOk(room.members().get(0), later, holdPass(room.gym(), room.members().get(0)));
		UUID waiting = waitOk(extra, later, pass);

		// 시작 1초 전에는 거절하고 정각부터 받는다.
		moveTo(room.start().minusSeconds(1));
		Admin head = fresh(room.gym().admin());
		String before = everything();
		closed(attend(head, c, staff(room.b(0), "present")));
		closed(attend(app, c, byApp(room.b(0), "present", null)));
		assertThat(everything()).isEqualTo(before);
		room = started(room);
		head = room.gym().admin();
		Admin worker = coach(c, "schedule_read", "roster_read", "attendance_write");
		String fixed = untouched(c);

		UUID b = room.b(0);
		Reply first = attend(head, c, staff(b, "present"));
		assertThat(data(first)).isEqualTo(objectMapper.valueToTree(map("bookingId", b.toString())));
		String at = UTC.format(clock.base());
		assertThat(saved(b)).isEqualTo("present/" + at + "/" + head.adminId());
		// 같은 값은 상태 변화다. 출석과 결석은 서로 바꿀 수 있고 마지막 처리자와 시각이 남는다.
		closed(attend(worker, c, staff(b, "present")));
		clock.advance(Duration.ofSeconds(1));
		ok(attend(worker, c, staff(b, "absent")));
		assertThat(saved(b)).isEqualTo("absent/" + UTC.format(clock.base()) + "/" + worker.adminId());
		closed(attend(head, c, staff(b, "absent")));
		ok(attend(head, c, staff(b, "present")));
		assertThat(events(b)).isEqualTo("->present:admin,present>absent:admin,absent>present:admin");
		ok(attend(worker, c, staff(room.b(1), "absent")));
		assertThat(events(room.b(1))).isEqualTo("->absent:admin");
		// 연결을 끊어도 시작한 수업의 확정 예약은 남고 출석도 넣을 수 있다.
		ok(business(head, c, "admin_disconnect", map("centerMemberId", room.members().get(2).centerMemberId()), UUID.randomUUID()));
		String afterLeaving = untouched(c);
		ok(attend(worker, c, staff(room.b(2), "present")));
		assertThat(untouched(c)).isEqualTo(afterLeaving);
		for (int i = 0; i < 3; i++) {
			assertChain(room.b(i));
		}
		JsonNode roster = data(x6(worker, c, room.lesson())).path("confirmed");
		assertThat(find(roster, "bookingId", b).path("attendance").asString()).isEqualTo("present");
		assertThat(find(roster, "bookingId", room.b(1)).path("attendance").asString()).isEqualTo("absent");

		String stored = everything();
		for (UUID wrong : List.of(room.b(3), waiting, onClosed)) {
			closed(attend(head, c, staff(wrong, "present")));
			closed(attend(app, c, byApp(wrong, "present", null)));
		}
		// 다른 센터의 예약과 없는 예약은 본문까지 같다.
		for (Admin actor : List.of(head, worker, app)) {
			Reply foreign = attend(actor, c, actor == app ? byApp(theirs, "present", null) : staff(theirs, "present"));
			Reply missing = attend(actor, c, actor == app ? byApp(UUID.randomUUID(), "present", null) : staff(UUID.randomUUID(), "present"));
			denied(foreign);
			denied(missing);
			assertThat(foreign.raw().body()).isEqualTo(missing.raw().body());
		}
		String path = adminBase(c) + "/bookings/" + b + "/attendance";
		String key = "\"requestId\":\"" + UUID.randomUUID() + "\"";
		for (String body : List.of("{" + key + "}", "{\"attendance\":null," + key + "}", "{\"attendance\":\"\"," + key + "}",
				"{\"attendance\":\"unchecked\"," + key + "}", "{\"attendance\":\"PRESENT\"," + key + "}", "{\"attendance\":true," + key + "}",
				"{\"attendance\":\"absent\"}", "{\"attendance\":\"absent\",\"note\":\"x\"," + key + "}",
				// 앱 관리자 전용 두 키는 직원에게 받지 않는다.
				"{\"attendance\":\"absent\",\"expectedAttendance\":\"present\"," + key + "}",
				"{\"attendance\":\"absent\",\"expectedAttendance\":null," + key + "}",
				"{\"attendance\":\"absent\",\"reason\":\"사유\"," + key + "}", "{\"attendance\":\"absent\",\"reason\":null," + key + "}")) {
			Reply reply = call("PUT", path, head.token(), body);
			assertThat(reply.status()).as(body).isEqualTo(400);
			invalid(reply);
		}
		assertThat(everything()).isEqualTo(stored);
		assertThat(fixed).isNotEqualTo(afterLeaving);
		assertHoldInvariants(c);
	}

	/** 처음 입력과 정정을 직원과 앱 관리자가 섞어 해도 출석 말고는 아무것도 바뀌지 않는다. */
	@Test
	void attendanceNeverTouchesUsesLedgerStatusOrNotifications() throws Exception {
		Room room = started(room("불변", 2));
		UUID c = room.center();
		Admin head = room.gym().admin();
		String fixed = untouched(c);
		ok(attend(head, c, staff(room.b(0), "present")));
		ok(attend(app, c, byApp(room.b(0), "absent", "present", WHY)));
		ok(attend(head, c, staff(room.b(0), "present")));
		ok(attend(app, c, byApp(room.b(1), "absent", null)));
		ok(attend(head, c, staff(room.b(1), "present")));
		ok(attend(app, c, byApp(room.b(1), "absent", "present", WHY)));
		assertThat(untouched(c)).isEqualTo(fixed);
		assertThat(events(room.b(0))).isEqualTo("->present:admin,present>absent:app_admin,absent>present:admin");
		assertThat(events(room.b(1))).isEqualTo("->absent:app_admin,absent>present:admin,present>absent:app_admin");
		assertChain(room.b(0));
		assertChain(room.b(1));
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- 53 앱 관리자

	@Test
	void appAdminComparesFirstAndExplainsOnlyCorrections() throws Exception {
		Room room = started(room("앱 관리자 출석", 2));
		UUID c = room.center();
		UUID b = room.b(0);
		Admin head = room.gym().admin();
		String before = everything();
		// 대조값은 늘 필요하고, 사유의 형식은 상태보다 먼저 본다.
		invalid(attend(app, c, staff(b, "present")));
		invalid(attend(app, c, byApp(b, "present", "unchecked")));
		invalid(attend(app, c, byApp(b, "present", null, null)));
		// 처음 입력에는 사유를 받지 않는다. 읽은 값이 다르면 사유와 무관하게 상태 변화다.
		invalid(attend(app, c, byApp(b, "present", null, WHY)));
		invalid(attend(app, c, byApp(b, "present", null, " ")));
		closed(attend(app, c, byApp(b, "present", "absent")));
		closed(attend(app, c, byApp(b, "present", "absent", WHY)));
		assertThat(everything()).isEqualTo(before);

		UUID r1 = UUID.randomUUID();
		Map<String, Object> entry = byApp(b, "present", null);
		ok(business(app, c, OP, entry, r1));
		assertThat(saved(b)).isEqualTo("present/" + UTC.format(clock.base()) + "/app_admin");
		before = everything();
		closed(attend(app, c, byApp(b, "present", "present")));
		closed(attend(app, c, byApp(b, "present", "present", WHY)));
		closed(attend(app, c, byApp(b, "absent", null)));
		closed(attend(app, c, byApp(b, "absent", null, WHY)));
		invalid(attend(app, c, byApp(b, "absent", "present")));
		invalid(attend(app, c, byApp(b, "absent", "present", "")));
		invalid(attend(app, c, byApp(b, "absent", "present", " \t\u3000\u00a0")));
		assertThat(everything()).isEqualTo(before);
		clock.advance(Duration.ofSeconds(1));
		UUID r2 = UUID.randomUUID();
		Map<String, Object> correction = byApp(b, "absent", "present", "\u3000" + WHY + " ");
		ok(business(app, c, OP, correction, r2));
		clock.advance(Duration.ofSeconds(1));
		UUID r3 = UUID.randomUUID();
		ok(business(head, c, OP, staff(b, "present"), r3));

		assertThat(text("""
				select string_agg(concat_ws('/',actor_kind,coalesce(reason,'-'),coalesce(before_value::text,'-'),coalesce(after_value::text,'-')),' ' order by occurred_at)
				from private.center_actions where target_id=?""", b)).isEqualTo("app_admin/-/-/- app_admin/" + WHY
						+ "/{\"attendance\": \"present\"}/{\"attendance\": \"absent\"} admin/-/-/-");
		assertThat(events(b)).isEqualTo("->present:app_admin,present>absent:app_admin,absent>present:admin");
		assertChain(b);

		// X8은 원 입력으로만 대조한다. 지금 출석 값으로 사유가 필요한지 다시 정하지 않는다.
		JsonNode done = objectMapper.valueToTree(map("state", "DONE", "result", map("bookingId", b.toString())));
		assertThat(data(x8(app.token(), OP, r1, c, entry))).isEqualTo(done);
		assertThat(data(x8(app.token(), OP, r2, c, correction))).isEqualTo(done);
		assertThat(data(x8(app.token(), OP, r2, c, byApp(b, "absent", "present", WHY)))).isEqualTo(done);
		assertThat(data(x8(head.token(), OP, r3, c, staff(b, "present")))).isEqualTo(done);
		assertFailure(x8(app.token(), OP, r2, c, byApp(b, "absent", "present")), 409, "REQUEST_CONFLICT");
		assertFailure(x8(app.token(), OP, r2, c, byApp(b, "absent", null, WHY)), 409, "REQUEST_CONFLICT");
		assertThat(data(x8(app.token(), OP, UUID.randomUUID(), c, entry)).path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(data(x8(head.token(), OP, r1, c, staff(b, "present"))).path("state").asString()).isEqualTo("UNKNOWN");
		invalid(x8(app.token(), OP, r1, c, staff(b, "present")));
		invalid(x8(head.token(), OP, r3, c, entry));

		assertHistory(room, b, head);
		assertMemberSeesNoDifference(room);
	}

	/** Y9에 세 건이 한 번씩, 열람자마다 정해진 키로 나온다. */
	private void assertHistory(Room room, UUID b, Admin head) throws Exception {
		UUID c = room.center();
		String base = adminBase(c) + "/activities";
		String list = base + "?fromDate=" + today().minusDays(1) + "&untilDate=" + today().plusDays(1) + "&operation=" + OP;
		Admin worker = coach(c, "history_read", "member_read", "pass_read");
		String appLogin = text("select login_id from private.accounts where id=?", app.accountId());
		String qualification = text("select qualification_id::text from private.app_admins where account_id=?", app.accountId());
		for (Admin viewer : List.of(app, head, worker)) {
			Reply reply = call("GET", list, viewer.token(), null);
			JsonNode rows = data(reply);
			assertThat(rows.size()).isEqualTo(3);
			StringBuilder bodies = new StringBuilder(reply.raw().body());
			for (int i = 0; i < 3; i++) {
				ObjectNode row = (ObjectNode) rows.get(i);
				List<String> keys = new ArrayList<>(List.of("eventId", "occurredAt", "operation", "actorRole", "targetType", "targetId",
						"targetLabel", "memberName"));
				if (i == 0) {
					keys.add("actorLoginId");
				}
				if (viewer == worker) {
					keys.remove("targetLabel");
					// 수업 조회 권한이 없는 코치의 표시명은 기존 예약 행과 같은 규칙을 따른다.
					if (row.has("targetLabel")) {
						keys.add("targetLabel");
					}
				}
				assertThat(row.propertyNames()).containsExactlyInAnyOrderElementsOf(keys);
				assertThat(row.path("actorRole").asString()).isEqualTo(i == 0 ? "head" : "app_admin");
				assertThat(row.path("targetType").asString()).isEqualTo("booking");
				assertThat(row.path("targetId").asString()).isEqualTo(b.toString());
				ObjectNode detail = row.deepCopy();
				if (i == 1 && viewer != worker) {
					detail.put("reason", WHY);
					detail.putObject("before").put("attendance", "present");
					detail.putObject("after").put("attendance", "absent");
				}
				Reply one = call("GET", base + "/" + row.path("eventId").asString(), viewer.token(), null);
				assertThat(data(one)).isEqualTo(detail);
				bodies.append(one.raw().body());
			}
			assertThat(bodies.toString()).doesNotContain(app.accountId().toString(), qualification, appLogin);
			if (viewer == worker) {
				assertThat(bodies.toString()).doesNotContain(WHY, "\"before\"", "\"after\"");
			}
		}
	}

	/** 앱 관리자가 넣은 출석과 센터가 넣은 출석은 회원에게 같은 모양이다. */
	private void assertMemberSeesNoDifference(Room room) throws Exception {
		UUID c = room.center();
		ok(attend(app, c, byApp(room.b(1), "present", null)));
		List<ObjectNode> rows = new ArrayList<>();
		LocalDate day = LocalDate.ofInstant(room.start(), SEOUL);
		for (int i = 0; i < 2; i++) {
			Reply reply = myBookings(room.members().get(i).token(), c, day, day.plusDays(1));
			assertThat(reply.raw().body()).doesNotContain(WHY, "app_admin", "reason");
			ObjectNode row = ((ObjectNode) find(data(reply), "bookingId", room.b(i))).deepCopy();
			assertThat(row.path("attendance").asString()).isEqualTo("present");
			row.remove("bookingId");
			rows.add(row);
		}
		assertThat(rows.get(0)).isEqualTo(rows.get(1));
	}

	// ---------------------------------------------------------------- 재전송과 경합

	@Test
	void repeatedKeysAnswerTheOriginalResultOnce() throws Exception {
		Room room = started(room("출석 재전송", 2));
		UUID c = room.center();
		Admin head = room.gym().admin();
		UUID r = UUID.randomUUID();
		Reply first = business(head, c, OP, staff(room.b(0), "present"), r);
		ok(first);
		ok(attend(head, c, staff(room.b(0), "absent")));
		String stored = everything();
		assertThat(data(business(head, c, OP, staff(room.b(0), "present"), r))).isEqualTo(first.data());
		assertFailure(business(head, c, OP, staff(room.b(0), "absent"), r), 409, "REQUEST_CONFLICT");
		assertFailure(business(head, c, OP, staff(room.b(1), "present"), r), 409, "REQUEST_CONFLICT");
		assertThat(everything()).isEqualTo(stored);
		assertThat(events(room.b(0))).isEqualTo("->present:admin,present>absent:admin");

		// 같은 키를 동시에 보내도 한 번만 처리한다.
		UUID same = UUID.randomUUID();
		List<Pending> calls = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			calls.add(start(() -> business(head, c, OP, staff(room.b(1), "present"), same)));
		}
		for (Pending p : calls) {
			ok(p.get());
		}
		assertThat(events(room.b(1))).isEqualTo("->present:admin");
		assertChain(room.b(0));
		assertChain(room.b(1));
	}

	private List<Reply> inOrder(UUID c, Call first, Call second) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending a = start(first);
			awaitLockWaiters(1);
			Pending b = start(second);
			awaitLockWaiters(2);
			db.commit();
			return List.of(a.get(), b.get());
		}
	}

	@Test
	void simultaneousCorrectionsKeepTheLastValueAndHistoryTogether() throws Exception {
		Room room = started(room("동시 정정", 3));
		UUID c = room.center();
		Admin head = room.gym().admin();
		Admin worker = coach(c, "schedule_read", "roster_read", "attendance_write");
		for (int i = 0; i < 3; i++) {
			ok(attend(head, c, staff(room.b(i), "present")));
		}
		// 둘이 같은 값으로 바꾸면 뒤쪽은 상태 변화다.
		List<Reply> same = inOrder(c, () -> attend(head, c, staff(room.b(0), "absent")), () -> attend(worker, c, staff(room.b(0), "absent")));
		ok(same.get(0));
		closed(same.get(1));
		// 앱 관리자가 읽은 값이 먼저 바뀌었으면 덮어쓰지 않는다. 반대 순서에서는 직원이 같은 값이라 거절된다.
		List<Reply> stale = inOrder(c, () -> attend(worker, c, staff(room.b(1), "absent")),
				() -> attend(app, c, byApp(room.b(1), "absent", "present", WHY)));
		ok(stale.get(0));
		closed(stale.get(1));
		List<Reply> opposite = inOrder(c, () -> attend(app, c, byApp(room.b(2), "absent", "present", WHY)),
				() -> attend(worker, c, staff(room.b(2), "present")));
		ok(opposite.get(0));
		ok(opposite.get(1));
		assertThat(events(room.b(2))).isEqualTo("->present:admin,present>absent:app_admin,absent>present:admin");

		List<Pending> calls = new ArrayList<>();
		for (int i = 0; i < 6; i++) {
			String value = i % 2 == 0 ? "present" : "absent";
			Admin actor = i < 3 ? head : worker;
			calls.add(start(() -> attend(actor, c, staff(room.b(0), value))));
		}
		int done = 0;
		for (Pending p : calls) {
			Reply reply = p.get();
			if (reply.status() == 200) {
				done++;
			}
			else {
				closed(reply);
			}
		}
		assertThat(done).isPositive();
		assertThat(events(room.b(0)).split(",")).hasSize(2 + done);
		for (int i = 0; i < 3; i++) {
			assertChain(room.b(i));
		}
	}

	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void attendanceAndCancellationAreSerialized(boolean attendanceFirst) throws Exception {
		Room room = started(room("출석과 취소", 1));
		UUID c = room.center();
		UUID b = room.b(0);
		Admin head = room.gym().admin();
		Call attendance = () -> attend(app, c, byApp(b, "present", null));
		Call cancel = () -> adminCancelBooking(head, c, b, "잘못된 예약", UUID.randomUUID());
		List<Reply> replies = attendanceFirst ? inOrder(c, attendance, cancel) : inOrder(c, cancel, attendance);
		ok(replies.get(0));
		if (attendanceFirst) {
			// 취소는 받아들이고 남긴 출석은 기록으로 남는다. 그 뒤에는 정정할 수 없다.
			ok(replies.get(1));
			assertThat(events(b)).isEqualTo("->present:app_admin");
			closed(attend(app, c, byApp(b, "absent", "present", WHY)));
			assertChain(b);
		}
		else {
			closed(replies.get(1));
			assertThat(events(b)).isEmpty();
		}
		assertThat(bookingStatus(b)).isEqualTo("cancelled");
		assertThat(ledger(b, "refund")).isOne();
		JsonNode summary = data(today(head.token(), c));
		assertThat(summary.path("attendance").path("target").asInt()).isZero();
		assertThat(summary.path("attendance").path("present").asInt()).isZero();
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- Y8

	private JsonNode summary(LocalDate day, int total, int hidden, int cancelled, int confirmed, int waiting, int target, int present,
			int absent) {
		return objectMapper.valueToTree(map("today", day.toString(), "asOf", UTC.format(clock.base()), "classes",
				map("total", total, "hidden", hidden, "cancelled", cancelled), "bookings", map("confirmed", confirmed, "waiting", waiting),
				"attendance", map("target", target, "present", present, "absent", absent, "unchecked", target - present - absent)));
	}

	/** 같은 시각의 Y2와 X6으로 다시 센 값과 같다. */
	private void assertSummary(UUID c, JsonNode expected) throws Exception {
		LocalDate day = today();
		JsonNode page = data(call("GET", adminBase(c) + "/classes?fromDate=" + day + "&untilDate=" + day.plusDays(1), app.token(), null));
		int[] n = new int[8];
		for (JsonNode row : page.path("classes")) {
			if (!row.path("cancelledAt").isNull()) {
				n[2]++;
				continue;
			}
			n[0]++;
			n[1] += row.path("isVisible").asBoolean() ? 0 : 1;
			n[3] += row.path("confirmedCount").asInt();
			n[4] += row.path("waitingCount").asInt();
			JsonNode roster = data(x6(app, c, UUID.fromString(row.path("classId").asString())));
			assertThat(roster.path("waiting").size()).isEqualTo(row.path("waitingCount").asInt());
			if (!Instant.parse(row.path("startsAt").asString()).isAfter(clock.base())) {
				n[5] += roster.path("confirmed").size();
				for (JsonNode entry : roster.path("confirmed")) {
					n[6] += entry.path("attendance").asString("").equals("present") ? 1 : 0;
					n[7] += entry.path("attendance").asString("").equals("absent") ? 1 : 0;
				}
			}
		}
		assertThat(summary(day, n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7])).isEqualTo(expected);
		// 업무 권한이 하나도 없는 활성 코치도 같은 숫자를 본다. 식별 값은 없다.
		for (Admin viewer : List.of(app, coach(c), coach(c, ALL_PERMISSIONS.toArray(String[]::new)))) {
			Reply reply = today(viewer.token(), c);
			assertThat(data(reply)).isEqualTo(expected);
			assertThat(reply.raw().body()).doesNotContainPattern("[0-9a-f]{8}-[0-9a-f]{4}-").doesNotContain(PROFILE_NAME, "8210");
		}
	}

	@Test
	void todaySummaryMatchesTheScheduleAndRostersAcrossKoreanMidnight() throws Exception {
		Gym gym = newGym("오늘 현황");
		UUID c = gym.center();
		LocalDate day = today().plusDays(1);
		// 앞뒤 날의 수업은 1초 차이로 빠진다.
		UUID before = newClassAt(gym, kst(day, 0, 0).minusSeconds(1), kst(day, 0, 40), 5, 3, true);
		UUID first = newClassAt(gym, kst(day, 0, 0), kst(day, 0, 50), 5, 3, true);
		UUID busy = newClassAt(gym, kst(day, 10, 0), kst(day, 10, 50), 2, 3, true);
		UUID hidden = newClassAt(gym, kst(day, 11, 0), kst(day, 11, 50), 5, 3, true);
		UUID closed = newClassAt(gym, kst(day, 12, 0), kst(day, 12, 50), 5, 3, true);
		UUID last = newClassAt(gym, kst(day.plusDays(1), 0, 0).minusNanos(1000), kst(day.plusDays(1), 1, 0), 5, 3, true);
		UUID after = newClassAt(gym, kst(day.plusDays(1), 0, 0), kst(day.plusDays(1), 1, 0), 5, 3, true);
		Member[] m = new Member[4];
		UUID[] p = new UUID[4];
		for (int i = 0; i < 4; i++) {
			m[i] = registered(gym);
			p[i] = holdPass(gym, m[i]);
		}
		// 자정 전후 수업은 예약 마감이 지났을 수 있어 대리로 넣는다. 자정에 걸쳐 겹치는 두 수업은 다른 회원이다.
		UUID early = null;
		for (UUID lesson : List.of(before, first, hidden, closed, last, after)) {
			int who = lesson.equals(before) || lesson.equals(last) ? 1 : 0;
			UUID id = UUID.fromString(data(adminBook(gym.admin(), c, m[who].centerMemberId(), lesson, p[who], UUID.randomUUID()))
				.path("bookingId").asString());
			early = lesson.equals(first) ? id : early;
		}
		UUID b0 = bookOk(m[0], busy, newPass(gym, m[0], 3, null));
		UUID b1 = bookOk(m[1], busy, p[1]);
		waitOk(m[2], busy, p[2]);
		ok(cancelWait(m[3].token(), waitOk(m[3], busy, p[3]), UUID.randomUUID()));
		// 숨긴 수업에는 새로 예약할 수 없어 예약을 받은 뒤 숨긴다.
		sql("update app.classes set is_visible=false where id=?", hidden);
		sql("update app.classes set cancelled_at=? where id=?", odt(clock.base()), closed);

		moveTo(kst(day, 0, 0).minusSeconds(1));
		assertSummary(c, summary(day.minusDays(1), 1, 0, 0, 1, 0, 1, 0, 0));
		moveTo(kst(day, 0, 0));
		assertSummary(c, summary(day, 4, 1, 1, 5, 1, 1, 0, 0));
		ok(attend(app, c, byApp(early, "present", null)));
		assertSummary(c, summary(day, 4, 1, 1, 5, 1, 1, 1, 0));
		// 취소 마감(2시간 전) 정각부터 대기는 세지 않는다. 저장된 대기 행은 아직 그대로다.
		moveTo(kst(day, 8, 0).minusSeconds(1));
		assertSummary(c, summary(day, 4, 1, 1, 5, 1, 1, 1, 0));
		moveTo(kst(day, 8, 0));
		assertThat(count("select count(*) from app.bookings where class_id=? and status='waiting'", busy)).isOne();
		assertSummary(c, summary(day, 4, 1, 1, 5, 0, 1, 1, 0));
		moveTo(kst(day, 10, 0));
		assertSummary(c, summary(day, 4, 1, 1, 5, 0, 3, 1, 0));
		ok(attend(app, c, byApp(b0, "absent", null)));
		assertSummary(c, summary(day, 4, 1, 1, 5, 0, 3, 1, 1));
		ok(attend(app, c, byApp(b0, "present", "absent", WHY)));
		ok(attend(app, c, byApp(b1, "absent", null)));
		assertSummary(c, summary(day, 4, 1, 1, 5, 0, 3, 2, 1));

		UUID empty = provisionCenter("빈 현황");
		assertSummary(empty, summary(day, 0, 0, 0, 0, 0, 0, 0, 0));
	}

	// ---------------------------------------------------------------- 승인 대기 건수

	@Test
	void pendingCountFollowsOnlyOpenApplications() throws Exception {
		Gym gym = newGym("대기 건수");
		Gym far = newGym("대기 건수 밖");
		UUID c = gym.center();
		join(newMemberToken(), far.center());
		Admin worker = coach(c, "member_read", "application_manage");
		assertPending(c, 0, app, gym.admin(), worker);
		List<UUID> joins = new ArrayList<>();
		List<String> tokens = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			tokens.add(newMemberToken());
			joins.add(join(tokens.get(i), c));
		}
		// 날짜로 자르지 않는다.
		sql("update app.join_requests set created_at=created_at-interval '100 days' where id=?", joins.get(3));
		assertPending(c, 4, app, gym.admin(), worker);
		approveOk(gym.admin(), c, joins.get(0));
		assertPending(c, 3, app, gym.admin(), worker);
		ok(reject(gym.admin(), c, joins.get(1), UUID.randomUUID()));
		ok(cancelJoin(tokens.get(2), c, joins.get(2), UUID.randomUUID()));
		assertPending(c, 1, app, gym.admin(), worker);
		String[] others = ALL_PERMISSIONS.stream().filter(right -> !right.equals("application_manage")).toArray(String[]::new);
		denied(pending(coach(c, others).token(), c));
		denied(pending(coach(c).token(), c));
	}

	private void assertPending(UUID c, int n, Admin... viewers) throws Exception {
		assertThat(count("select count(*) from app.join_requests where center_id=? and status='pending'", c)).isEqualTo(n);
		for (Admin viewer : viewers) {
			assertThat(data(pending(viewer.token(), c))).isEqualTo(objectMapper.valueToTree(map("count", n)));
			assertThat(data(listJoins(viewer, c)).size()).isEqualTo(n);
		}
	}

	// ---------------------------------------------------------------- 자격

	@Test
	void suspensionStopsStaffAttendanceButNotReadsOrFinishedRequests() throws Exception {
		Room room = started(room("정지와 출석", 2));
		UUID c = room.center();
		UUID b = room.b(0);
		Admin head = room.gym().admin();
		Admin worker = coach(c, "schedule_read", "roster_read", "attendance_write", "application_manage", "member_read");
		UUID r = UUID.randomUUID();
		Reply done = business(worker, c, OP, staff(b, "present"), r);
		ok(done);
		JsonNode open = data(today(worker.token(), c));
		ok(suspend(c, 1));
		String stored = everything();
		for (Admin actor : List.of(head, worker)) {
			closed(attend(actor, c, staff(b, "absent")));
			closed(attend(actor, c, staff(room.b(1), "present")));
			assertThat(data(today(actor.token(), c))).isEqualTo(open);
			assertThat(data(pending(actor.token(), c)).path("count").asInt()).isZero();
		}
		assertThat(data(business(worker, c, OP, staff(b, "present"), r))).isEqualTo(done.data());
		assertThat(data(x8(worker.token(), OP, r, c, staff(b, "present"))).path("state").asString()).isEqualTo("DONE");
		assertThat(everything()).isEqualTo(stored);
		ok(attend(app, c, byApp(b, "absent", "present", WHY)));
		ok(attend(app, c, byApp(room.b(1), "present", null)));
		assertThat(data(today(app.token(), c)).path("attendance")).isEqualTo(objectMapper.valueToTree(
				map("target", 2, "present", 1, "absent", 1, "unchecked", 0)));
	}

	@Test
	void onlyCurrentlyQualifiedStaffOfTheCenterAreAccepted() throws Exception {
		Room room = started(room("출석 자격", 1));
		Gym far = newGym("출석 자격 밖");
		UUID c = room.center();
		UUID b = room.b(0);
		String[] others = ALL_PERMISSIONS.stream().filter(right -> !right.equals("attendance_write")).toArray(String[]::new);
		String stored = untouched(c);
		denied(attend(coach(c, others), c, staff(b, "present")));
		for (Admin outsider : List.of(far.admin(), coach(far.center(), ALL_PERMISSIONS.toArray(String[]::new)))) {
			denied(attend(outsider, c, staff(b, "present")));
			denied(today(outsider.token(), c));
			denied(pending(outsider.token(), c));
		}
		String member = room.members().get(0).token();
		denied(attend(new Admin(null, null, null, member), c, staff(b, "present")));
		denied(today(member, c));
		denied(pending(member, c));
		assertFailure(today(null, c), 401, "SESSION_INVALID");
		assertFailure(pending(null, c), 401, "SESSION_INVALID");
		denied(attend(app, UUID.randomUUID(), byApp(b, "present", null)));
		denied(today(app.token(), UUID.randomUUID()));
		denied(pending(app.token(), UUID.randomUUID()));

		// 권한·활성·부여·자격을 잃으면 끝난 요청의 재전송과 X8까지 막힌다.
		Admin worker = coach(c, ALL_PERMISSIONS.toArray(String[]::new));
		UUID r = UUID.randomUUID();
		ok(business(worker, c, OP, staff(b, "present"), r));
		sql("update private.admin_memberships set permissions=array_remove(array_remove(permissions,'attendance_write'),'application_manage') where account_id=?",
				worker.accountId());
		denied(business(worker, c, OP, staff(b, "present"), r));
		denied(x8(worker.token(), OP, r, c, staff(b, "present")));
		denied(pending(worker.token(), c));
		ok(today(worker.token(), c));
		sql("update private.admin_memberships set active=false where account_id=?", worker.accountId());
		assertThat(List.of(attend(worker, c, staff(b, "absent")), today(worker.token(), c), pending(worker.token(), c)))
			.allMatch(reply -> reply.status() == 401 || reply.status() == 403);
		Admin head = room.gym().admin();
		revokeAdmin(c, head.adminId());
		denied(attend(head, c, staff(b, "absent")));
		denied(today(head.token(), c));
		denied(pending(head.token(), c));
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), app.accountId());
		assertThat(List.of(attend(app, c, byApp(b, "absent", "present", WHY)), today(app.token(), c), pending(app.token(), c)))
			.allMatch(reply -> reply.status() == 401 || reply.status() == 403);
		assertThat(events(b)).isEqualTo("->present:admin");
		assertThat(untouched(c)).isEqualTo(stored);
	}

	// ---------------------------------------------------------------- DB 권한과 규모

	@Test
	void databaseRolesAndConstraintsAreNarrow() throws Exception {
		assertThat(count("""
				select count(*) from pg_roles where rolname='gym_dashboard' and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper
				  or rolcreaterole or rolcreatedb) and not has_schema_privilege(rolname,'private','CREATE')""")).isOne();
		assertThat(text("""
				select string_agg(t.relname||'.'||a.attname,',' order by t.relname collate "C",a.attname collate "C")
				from pg_class t join pg_attribute a on a.attrelid=t.oid
				where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace) and a.attnum>0 and not a.attisdropped
				  and has_column_privilege('gym_dashboard',t.oid,a.attnum,'SELECT')"""))
			.isEqualTo("bookings.attendance,bookings.center_id,bookings.class_id,bookings.status,classes.cancel_closes_at,classes.cancelled_at,"
					+ "classes.center_id,classes.id,classes.is_visible,classes.starts_at,join_requests.center_id,join_requests.status");
		assertThat(count("""
				select count(*) from pg_class t where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and (has_any_column_privilege('gym_dashboard',t.oid,'INSERT,UPDATE') or has_table_privilege('gym_dashboard',t.oid,'DELETE,TRUNCATE'))"""))
			.isZero();
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.proname in ('get_today_summary','count_join_requests','set_attendance')"""))
			.isEqualTo("count_join_requests:gym_dashboard:true:true:true:false get_today_summary:gym_dashboard:true:true:true:false "
					+ "set_attendance:gym_command_exec:false:true:false:false");
		assertThat(count("""
				select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.classes'::regclass,
				  'app.bookings'::regclass,'app.join_requests'::regclass,'app.booking_events'::regclass,'private.center_actions'::regclass)"""))
			.isEqualTo(5);
		// 관리자 업무를 나열한 함수·정책·제약에 새 동작이 빠지지 않았다.
		assertThat(text("""
				select coalesce(string_agg(name,','),'') from (
				  select proname::text name,prosrc body from pg_proc where pronamespace in ('core'::regnamespace,'private'::regnamespace)
				  union all select policyname::text,coalesce(qual,'')||coalesce(with_check,'') from pg_policies
				  union all select conname::text,pg_get_constraintdef(oid) from pg_constraint) z
				where body like '%admin_cancel_wait%' and body not like '%set_attendance%'""")).isEmpty();

		Gym gym = newGym("현황 행 정책");
		Gym far = newGym("현황 행 정책 밖");
		for (Gym g : List.of(gym, far)) {
			UUID lesson = newClass(g, Duration.ofDays(1), 3, 0);
			Member m = registered(g);
			bookOk(m, lesson, holdPass(g, m));
			join(newMemberToken(), g.center());
		}
		String rows = "select (select count(*) from app.classes)||','||(select count(*) from app.bookings)||','"
				+ "||(select count(*) from app.join_requests)";
		Admin plain = coach(gym.center());
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			for (UUID chosen : new UUID[] { null, far.center() }) {
				CenterBasicReadsIntegrationTest.as(db, gym.admin(), "gym_dashboard", chosen);
				assertThat(CenterBasicReadsIntegrationTest.read(db, rows)).isEqualTo("1,1,1");
				CenterBasicReadsIntegrationTest.as(db, plain, "gym_dashboard", chosen);
				assertThat(CenterBasicReadsIntegrationTest.read(db, rows)).isEqualTo("1,1,0");
			}
			CenterBasicReadsIntegrationTest.as(db, app, "gym_dashboard", null);
			assertThat(CenterBasicReadsIntegrationTest.read(db, rows)).isEqualTo("0,0,0");
			CenterBasicReadsIntegrationTest.as(db, app, "gym_dashboard", gym.center());
			assertThat(CenterBasicReadsIntegrationTest.read(db, rows)).isEqualTo("1,1,1");
			db.rollback();
		}
		// 앱 관리자 출석 이력은 셋이 모두 없거나, 서로 다른 두 값과 사유가 모두 있어야 한다.
		String present = "'{\"attendance\":\"present\"}'";
		String absent = "'{\"attendance\":\"absent\"}'";
		String add = """
				insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,reason,before_value,after_value)
				select gen_random_uuid(),'%s','app_admin',account_id,qualification_id,'set_attendance',gen_random_uuid(),now(),%s from private.app_admins
				where account_id='%s'""";
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, add.formatted(gym.center(), "null,null,null", app.accountId()));
			exec(db, add.formatted(gym.center(), "'x'," + present + "," + absent, app.accountId()));
			for (String values : List.of("'x',null,null", "null," + present + "," + absent, "' '," + present + "," + absent,
					"'x'," + present + "," + present, "'x','{\"attendance\":null}'," + present, "'x','{}'," + present)) {
				var point = db.setSavepoint();
				assertThatThrownBy(() -> exec(db, add.formatted(gym.center(), values, app.accountId()))).as(values)
					.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("23514"));
				db.rollback(point);
			}
			db.rollback();
		}
	}

	/** 하루 수업 50개·확정 1,000건. 앞선 29일도 같은 양이고 다른 센터에도 똑같이 있다. */
	@Test
	void aBusyDayIsCountedWithoutPerRowQueries() throws Exception {
		Gym gym = newGym("현황 규모");
		Gym far = newGym("현황 규모 밖");
		try {
			fillMonth(gym);
			fillMonth(far);
			assertCountedOnce(gym);
		}
		finally {
			// X6은 DB 전체 예약 수에 비례해 느려진다(V20 행 정책). 다른 시험을 늦추지 않게 이 자료만 지운다.
			for (Gym g : List.of(gym, far)) {
				for (String table : List.of("bookings", "classes", "passes", "center_members")) {
					sql("delete from app." + table + " where center_id=?", g.center());
				}
			}
			analyze();
		}
	}

	private static void analyze() throws Exception {
		for (String table : List.of("classes", "bookings", "passes", "center_members", "join_requests")) {
			sql("analyze app." + table);
		}
	}

	private void fillMonth(Gym g) throws Exception {
		for (int i = 0; i < 20; i++) {
			sql("insert into app.center_members(center_id,status,approved_at,withdrawn_at) values (?,'withdrawn',now(),now())", g.center());
		}
		sql("""
				insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
				    hold_days_limit,hold_days_left,hold_count_limit,holds_left)
				  select center_id,id,?,'규모','count',current_date-40,current_date+40,5000,5000,0,0,0,0 from app.center_members where center_id=?""",
				g.admin().adminId(), g.center());
		sql("""
				insert into app.classes(center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,wait_capacity,
				    opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
				  select ?,?,'수업 '||n,'설명','강사',s,s+interval '50 minutes',20,5,s-interval '7 days',s-interval '1 hour',s-interval '2 hours',
				    s-interval '1 hour',true
				  from (select n,?::timestamptz-d*interval '1 day'+n*interval '20 minutes' s from generate_series(1,50) n,generate_series(0,29) d) z""",
				g.center(), g.classType(), odt(kst(today(), 0, 0)));
		sql("""
				insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
				  select l.center_id,p.center_member_id,l.id,p.id,'confirmed',now(),'member'
				  from app.classes l join app.passes p on p.center_id=l.center_id where l.center_id=?""", g.center());
	}

	private void assertCountedOnce(Gym gym) throws Exception {
		analyze();
		Map<String, List<Long>> millis = new LinkedHashMap<>();
		for (int i = 0; i < 5; i++) {
			long from = System.nanoTime();
			JsonNode found = data(today(gym.admin().token(), gym.center()));
			millis.computeIfAbsent("Y8", key -> new ArrayList<>()).add((System.nanoTime() - from) / 1_000_000);
			assertThat(found.path("classes").path("total").asInt()).isEqualTo(50);
			assertThat(found.path("bookings").path("confirmed").asInt()).isEqualTo(1_000);
		}
		List<String> plan = CenterBasicReadsIntegrationTest.scans(gym.admin(),
				"select private.get_today_summary('" + clock.base() + "','" + gym.center() + "')");
		System.out.println("V29 규모 측정(HTTP ms): " + millis + "\nY8 계획 " + plan);
		assertThat(millis.get("Y8")).allMatch(ms -> ms < 3_000);
	}

}
