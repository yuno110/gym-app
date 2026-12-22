package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V9 조회와 결과 확인(05 2장 X8·4장 get_calendar·get_center_member·get_class_roster, 06 3절 15·X5·X6·X8, 07 1장 경로 대응표,
 * 2장 X8 표와 1~4, 5장 15, 7장 X5·X6). 모두 HTTP 경로로 부른다. 15 는 날짜 경계(한국 자정·월 경계)·표시 순서·네 가지일 때
 * waiting 제외·취소 마감 지난 대기 제외·범위 거절·권한, X6 은 확정 B 순·유효 대기 waitNo 순·이름 외 개인정보 제외·권한, X5 는 active·
 * 끊김·탈퇴의 프로필 원본과 권(회수 포함)·이력·홀딩·예약, X8 은 동작별 DONE·UNKNOWN·REQUEST_CONFLICT·현재 접근 범위
 * (사용자 결정 2026-12-21: 12 만 결과가 있으면 등록 없이 DONE)를 본다. 경합(N7: 처리 중 X8 은 UNKNOWN, 끝나면 DONE,
 * PENDING 없음)은 실제 스레드로 보고 반복 횟수는 -PconcurrencyRounds 로 바꾼다.
 */
class CalendarRosterResultIntegrationTest extends BookingIntegrationTestSupport {

	record Person(String phone, String token) {
	}

	Person person() throws Exception {
		String phone = newPhone();
		return new Person(phone, registerMember(phone, PASSWORD).path("accessToken").asString());
	}

	String relogin(Person p) throws Exception {
		Reply r = login(p.phone(), PASSWORD);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return r.data().path("accessToken").asString();
	}

	Admin refreshed(Admin a) {
		return new Admin(a.accountId(), a.sessionId(), a.adminId(),
				this.tokens.issueAccessToken(a.accountId(), a.sessionId(), TokenService.AUDIENCE_ADMIN).value());
	}

	Reply calendar(String token, UUID center, Object from, Object until) throws Exception {
		StringBuilder q = new StringBuilder();
		if (from != null) {
			q.append("fromDate=").append(from);
		}
		if (until != null) {
			q.append(q.isEmpty() ? "" : "&").append("untilDate=").append(until);
		}
		return call("GET", "/api/v1/centers/" + center + "/calendar" + (q.isEmpty() ? "" : "?" + q), token, null);
	}

	JsonNode calendarOk(String token, UUID center, LocalDate from, LocalDate until) throws Exception {
		Reply r = calendar(token, center, from, until);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return r.data();
	}

	Reply roster(Admin admin, UUID center, UUID classId) throws Exception {
		return call("GET", "/api/v1/admin/centers/" + center + "/classes/" + classId + "/roster", admin.token(), null);
	}

	Reply centerMember(String token, UUID center, UUID centerMember) throws Exception {
		return call("GET", "/api/v1/admin/centers/" + center + "/members/" + centerMember, token, null);
	}

	Reply x8(String token, String operation, UUID requestId, UUID center, Map<String, Object> input) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("operation", operation);
		body.put("requestId", requestId.toString());
		body.put("centerId", (center == null) ? null : center.toString());
		body.put("input", input);
		return post("/api/v1/command-results/query", token, body);
	}

	JsonNode x8Ok(String token, String operation, UUID requestId, UUID center, Map<String, Object> input)
			throws Exception {
		Reply r = x8(token, operation, requestId, center, input);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return r.data();
	}

	static void assertDone(JsonNode data, String key, Object value) {
		assertThat(data.path("state").asString()).as(data.toString()).isEqualTo("DONE");
		if (key == null) {
			assertThat(data.path("result").isObject()).isTrue();
			assertThat(data.path("result").size()).as(data.toString()).isZero();
		}
		else {
			assertThat(data.path("result").path(key).asString()).as(data.toString()).isEqualTo(value.toString());
		}
	}

	static void assertUnknown(JsonNode data) {
		assertThat(data.toString()).isEqualTo("{\"state\":\"UNKNOWN\"}");
	}

	static Instant kst(LocalDate day, int hour, int minute) {
		return day.atTime(hour, minute).atZone(SEOUL).toInstant();
	}

	UUID classAt(Gym gym, Instant start, int capacity) throws Exception {
		return newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), capacity, null, true);
	}

	void setAttendance(Gym gym, UUID bookingId, String value) throws Exception {
		try (Connection c = deployConnection()) {
			exec(c, "update app.bookings set attendance = ?, checked_at = now(), checked_by = ? where id = ?", value,
					gym.admin().adminId(), bookingId);
		}
	}

	static List<String> days(JsonNode calendar) {
		return calendar.valueStream().map(d -> d.path("day").asString() + "=" + d.path("marks").toString()).toList();
	}

	// ---------------------------------------------------------------- 15 get_calendar

	/**
	 * 15: 한국 자정 경계(23:00 수업은 그날, 00:00 수업은 다음 날), 표시 순서 present·absent·confirmed·waiting 각 한 번,
	 * 네 가지면 waiting 제외, 취소한 예약은 표시 없음, 표시 있는 날만 날짜순, 범위의 끝 날짜 자정 미만.
	 */
	@Test
	void calendarMarksDaysAtSeoulMidnightInOrderAndDropsWaitingWhenAllFour() throws Exception {
		Gym gym = newGym("달력");
		Member n = registered(gym);
		Member o = registered(gym);
		UUID passN = newPass(gym, n, 10, null);
		UUID passO = newPass(gym, o, 10, null);
		LocalDate d = today();
		UUID e = classAt(gym, kst(d.plusDays(1), 23, 0), 5);
		UUID a = classAt(gym, kst(d.plusDays(2), 0, 0), 5);
		UUID b = classAt(gym, kst(d.plusDays(2), 10, 0), 5);
		UUID c = classAt(gym, kst(d.plusDays(2), 12, 0), 5);
		UUID w1 = classAt(gym, kst(d.plusDays(2), 14, 0), 1);
		UUID f = classAt(gym, kst(d.plusDays(3), 14, 0), 1);
		UUID g = classAt(gym, kst(d.plusDays(3), 16, 0), 5);
		UUID h = classAt(gym, kst(d.plusDays(4), 10, 0), 5);
		UUID w2 = classAt(gym, kst(d.plusDays(4), 12, 0), 1);
		bookOk(n, e, passN);
		setAttendance(gym, bookOk(n, a, passN), "present");
		setAttendance(gym, bookOk(n, b, passN), "absent");
		bookOk(n, c, passN);
		bookOk(o, w1, passO);
		waitOk(n, w1, passN);
		bookOk(o, f, passO);
		waitOk(n, f, passN);
		Reply cancel = cancelBooking(n.token(), bookOk(n, g, passN), UUID.randomUUID());
		assertThat(cancel.status()).as(cancel.body().toString()).isEqualTo(200);
		bookOk(n, h, passN);
		bookOk(o, w2, passO);
		waitOk(n, w2, passN);

		JsonNode all = calendarOk(n.token(), gym.center(), d, d.plusDays(7));
		assertThat(days(all)).containsExactly(
				d.plusDays(1) + "=[\"confirmed\"]",
				d.plusDays(2) + "=[\"present\",\"absent\",\"confirmed\"]",
				d.plusDays(3) + "=[\"waiting\"]",
				d.plusDays(4) + "=[\"confirmed\",\"waiting\"]");
		// 끝 날짜 자정 미만: D+2 00:00 수업은 [D+1, D+2) 에 없다
		assertThat(days(calendarOk(n.token(), gym.center(), d.plusDays(1), d.plusDays(2))))
			.containsExactly(d.plusDays(1) + "=[\"confirmed\"]");
		assertThat(days(calendarOk(n.token(), gym.center(), d.plusDays(2), d.plusDays(3))))
			.containsExactly(d.plusDays(2) + "=[\"present\",\"absent\",\"confirmed\"]");
		// 빈 결과는 []
		assertThat(calendarOk(n.token(), gym.center(), d.plusDays(10), d.plusDays(11)).toString()).isEqualTo("[]");
		// 다른 회원의 달력에는 그 회원 것만
		assertThat(days(calendarOk(o.token(), gym.center(), d, d.plusDays(7)))).containsExactly(
				d.plusDays(2) + "=[\"confirmed\"]", d.plusDays(3) + "=[\"confirmed\"]",
				d.plusDays(4) + "=[\"confirmed\"]");
	}

	/** 15 범위·권한 거절: from ≥ until·누락·형식은 INVALID_INPUT, 미등록·다른 센터는 ACCESS_DENIED, 관리자 토큰은 경로 거절. */
	@Test
	void calendarRejectsBadRangesAndForeignCenters() throws Exception {
		Gym gym = newGym("달력거절");
		Gym other = newGym("달력거절타");
		Member n = registered(gym);
		LocalDate d = today();
		assertFailure(calendar(n.token(), gym.center(), d, d), 400, "INVALID_INPUT");
		assertFailure(calendar(n.token(), gym.center(), d.plusDays(1), d), 400, "INVALID_INPUT");
		assertFailure(calendar(n.token(), gym.center(), d, null), 400, "INVALID_INPUT");
		assertFailure(calendar(n.token(), gym.center(), null, null), 400, "INVALID_INPUT");
		assertFailure(calendar(n.token(), gym.center(), "2026-13-01", d), 400, "INVALID_INPUT");
		assertFailure(calendar(n.token(), other.center(), d, d.plusDays(1)), 403, "ACCESS_DENIED");
		assertFailure(calendar(n.token(), UUID.randomUUID(), d, d.plusDays(1)), 403, "ACCESS_DENIED");
		assertFailure(calendar(gym.admin().token(), gym.center(), d, d.plusDays(1)), 403, "ACCESS_DENIED");
		assertFailure(calendar(null, gym.center(), d, d.plusDays(1)), 401, "SESSION_INVALID");
		// 마지막 표현 가능일까지의 범위는 허용
		assertThat(calendarOk(n.token(), gym.center(), d, LocalDate.of(9999, 12, 31)).toString()).isEqualTo("[]");
	}

	/** 15·X6: 취소 마감이 지난 대기는 달력·명단의 대기에서 빠지고(16 과 같은 유효 대기), 확정은 남는다. */
	@Test
	void waitsPastCancelDeadlineLeaveCalendarAndRoster() throws Exception {
		Gym gym = newGym("마감대기");
		Person p = person();
		Member n = registered(gym, p.token());
		Member o = registered(gym);
		UUID passN = newPass(gym, n, 5, null);
		UUID passO = newPass(gym, o, 5, null);
		Instant t0 = this.clock.base();
		UUID full = classAt(gym, t0.plus(Duration.ofHours(3)), 1);
		UUID mine = classAt(gym, t0.plus(Duration.ofHours(4)), 5);
		UUID bo = bookOk(o, full, passO);
		UUID wn = waitOk(n, full, passN);
		bookOk(n, mine, passN);
		LocalDate dayFull = LocalDate.ofInstant(t0.plus(Duration.ofHours(3)), SEOUL);
		LocalDate dayMine = LocalDate.ofInstant(t0.plus(Duration.ofHours(4)), SEOUL);
		JsonNode before = roster(gym.admin(), gym.center(), full).data();
		assertThat(before.path("waiting").get(0).path("bookingId").asString()).isEqualTo(wn.toString());
		assertThat(before.path("waiting").get(0).path("waitNo").asString()).isEqualTo("1");
		assertThat(calendarOk(n.token(), gym.center(), dayFull, dayFull.plusDays(1)).toString()).contains("waiting");

		// 취소 마감(시작 120분 전)을 넘긴다
		this.clock.advance(Duration.ofMinutes(65));
		String token = relogin(p);
		Admin admin = refreshed(gym.admin());
		JsonNode after = roster(admin, gym.center(), full).data();
		assertThat(after.path("waiting").toString()).isEqualTo("[]");
		assertThat(after.path("confirmed").get(0).path("bookingId").asString()).isEqualTo(bo.toString());
		JsonNode cal = calendarOk(token, gym.center(), dayFull, dayMine.plusDays(1));
		assertThat(cal.toString()).doesNotContain("waiting").contains("confirmed");
		assertThat(bookingStatus(wn)).isEqualTo("waiting");
	}

	/** 15: 월 경계(말일 23:00 은 말일, 다음 달 1일 00:00 은 1일). 시계를 말일 정오로 옮긴 뒤 만든다. */
	@Test
	void calendarSplitsAtMonthBoundary() throws Exception {
		LocalDate first = today().withDayOfMonth(1).plusMonths(1);
		if (!kst(first.minusDays(1), 12, 0).isAfter(this.clock.base())) {
			first = first.plusMonths(1);
		}
		this.clock.advance(Duration.between(this.clock.base(), kst(first.minusDays(1), 12, 0)));
		Gym gym = newGym("월경계");
		Member n = registered(gym);
		UUID pass = newPass(gym, n, 5, null);
		bookOk(n, classAt(gym, kst(first.minusDays(1), 23, 0), 5), pass);
		bookOk(n, classAt(gym, kst(first, 0, 0), 5), pass);
		LocalDate last = first.minusDays(1);
		assertThat(days(calendarOk(n.token(), gym.center(), last, first)))
			.containsExactly(last + "=[\"confirmed\"]");
		assertThat(days(calendarOk(n.token(), gym.center(), first, first.plusDays(1))))
			.containsExactly(first + "=[\"confirmed\"]");
		assertThat(days(calendarOk(n.token(), gym.center(), last.minusDays(3), first.plusMonths(1))))
			.containsExactly(last + "=[\"confirmed\"]", first + "=[\"confirmed\"]");
	}

	// ---------------------------------------------------------------- X6 get_class_roster

	/** X6: 확정 B 순·유효 대기 waitNo 순(long 은 문자열), 취소·종료 대기 제외, 이름만 표시, 빈 명단, 권한 거절. */
	@Test
	void rosterListsConfirmedByBookingAndValidWaitsByNumberWithNamesOnly() throws Exception {
		Gym gym = newGym("명단");
		Gym other = newGym("명단타");
		Member a = registered(gym);
		Member b = registered(gym);
		Member c = registered(gym);
		Member d = registered(gym);
		UUID lesson = newClass(gym, Duration.ofDays(1), 2, 5);
		UUID empty = newClass(gym, Duration.ofDays(2), 2, 5);
		UUID otherLesson = newClass(other, Duration.ofDays(1), 2, 5);
		UUID ba = bookOk(a, lesson, newPass(gym, a, 3, null));
		UUID bb = bookOk(b, lesson, newPass(gym, b, 3, null));
		UUID wc = waitOk(c, lesson, newPass(gym, c, 3, null));
		UUID wd = waitOk(d, lesson, newPass(gym, d, 3, null));
		Reply cw = cancelWait(c.token(), wc, UUID.randomUUID());
		assertThat(cw.status()).as(cw.body().toString()).isEqualTo(200);

		Reply r = roster(gym.admin(), gym.center(), lesson);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		JsonNode v = r.data();
		assertThat(v.path("classId").asString()).isEqualTo(lesson.toString());
		assertThat(v.path("classTypeId").asString()).isEqualTo(gym.classType().toString());
		assertThat(OffsetDateTime.parse(v.path("startsAt").asString()).toInstant())
			.isEqualTo(Instant.parse(text("select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') "
					+ "from app.classes where id = ?", lesson)));
		List<String> confirmed = v.path("confirmed").valueStream().map(e -> e.path("bookingId").asString()).toList();
		assertThat(confirmed).containsExactlyElementsOf(
				new ArrayList<>(List.of(ba.toString(), bb.toString())).stream().sorted().toList());
		JsonNode first = v.path("confirmed").get(0);
		assertThat(first.path("status").asString()).isEqualTo("confirmed");
		assertThat(first.path("waitNo").isNull()).isTrue();
		assertThat(first.path("attendance").isNull()).isTrue();
		assertThat(first.has("name") && first.has("centerMemberId") && first.has("cancelReview")).isTrue();
		assertThat(v.path("waiting").size()).isEqualTo(1);
		JsonNode w = v.path("waiting").get(0);
		assertThat(w.path("bookingId").asString()).isEqualTo(wd.toString());
		assertThat(w.path("centerMemberId").asString()).isEqualTo(d.centerMemberId().toString());
		assertThat(w.path("waitNo").asString()).isEqualTo("2");
		assertThat(w.path("status").asString()).isEqualTo("waiting");
		String json = v.toString();
		assertThat(json).doesNotContain("passId", "phone", "birthDate", "gender");

		JsonNode none = roster(gym.admin(), gym.center(), empty).data();
		assertThat(none.path("confirmed").toString()).isEqualTo("[]");
		assertThat(none.path("waiting").toString()).isEqualTo("[]");

		// 다른 센터의 L·없는 L·다른 센터 관리자·회원 토큰·회수된 관리자
		assertFailure(roster(gym.admin(), gym.center(), otherLesson), 403, "ACCESS_DENIED");
		assertFailure(roster(gym.admin(), other.center(), lesson), 403, "ACCESS_DENIED");
		assertFailure(roster(gym.admin(), gym.center(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(roster(other.admin(), gym.center(), lesson), 403, "ACCESS_DENIED");
		assertFailure(call("GET", "/api/v1/admin/centers/" + gym.center() + "/classes/" + lesson + "/roster", a.token(),
				null), 403, "ACCESS_DENIED");
		revokeAdmin(gym.center(), gym.admin().adminId());
		assertFailure(roster(gym.admin(), gym.center(), lesson), 403, "ACCESS_DENIED");
	}

	// ---------------------------------------------------------------- X5 get_center_member

	/**
	 * X5: active 는 현재 01 프로필·번호, 권 전부(회수 포함, P 순)와 허용 K·홀딩·이력(역순)·예약(시작·B 순, 취소 포함), today.
	 * 해제 뒤에는 disconnected 와 해제 사본(01 이 바뀌어도 사본), 탈퇴 뒤에는 withdrawn 과 탈퇴 사본. 권한 거절.
	 */
	@Test
	void centerMemberShowsProfileSourcePassesHistoryAndBookingsAcrossStates() throws Exception {
		Gym gym = newGym("회원상세");
		Gym other = newGym("회원상세타");
		Person p = person();
		Member n = registered(gym, p.token());
		Member outsider = registered(other);
		UUID pass1 = newPass(gym, n, 5, null);
		Reply unlimited = issuePass(gym.admin(), gym.center(), passBody(n.centerMemberId(), "unlimited", null, null,
				today(), today().plusDays(30), List.of(gym.classType())));
		assertThat(unlimited.status()).as(unlimited.body().toString()).isEqualTo(200);
		UUID pass2 = UUID.fromString(unlimited.data().path("passId").asString());
		UUID k1 = newClass(gym, Duration.ofDays(1), 5, null);
		UUID k2 = newClass(gym, Duration.ofDays(2), 5, null);
		UUID b1 = bookOk(n, k1, pass1);
		Reply cancel = cancelBooking(n.token(), b1, UUID.randomUUID());
		assertThat(cancel.status()).as(cancel.body().toString()).isEqualTo(200);
		UUID b2 = bookOk(n, k2, pass1);
		UUID hold;
		try (Connection c = deployConnection()) {
			hold = UUID.randomUUID();
			exec(c, "insert into app.pass_holds (id, center_id, pass_id, starts_on, requested_end, effective_end) "
					+ "values (?, ?, ?, ?, ?, ?)", hold, gym.center(), pass1, today().plusDays(5), today().plusDays(7),
					today().plusDays(7));
			exec(c, "update app.passes set revoked_at = now() where id = ?", pass2);
		}

		Reply r = centerMember(gym.admin().token(), gym.center(), n.centerMemberId());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		JsonNode v = r.data();
		String member = text("select member_id::text from app.center_members where id = ?", n.centerMemberId());
		assertThat(v.path("centerMemberId").asString()).isEqualTo(n.centerMemberId().toString());
		assertThat(v.path("today").asString()).isEqualTo(today().toString());
		assertThat(v.path("status").asString()).isEqualTo("active");
		assertThat(v.path("name").asString()).isEqualTo(text("select name from app.members where id = ?::uuid", member));
		assertThat(v.path("phone").asString()).isEqualTo(text("select phone from app.members where id = ?::uuid", member));
		assertThat(v.path("birthDate").asString())
			.isEqualTo(text("select birth_date::text from app.members where id = ?::uuid", member));
		assertThat(v.path("gender").asString()).isEqualTo(text("select gender from app.members where id = ?::uuid", member));
		List<String> passIds = v.path("passes").valueStream().map(e -> e.path("passId").asString()).toList();
		assertThat(passIds).containsExactlyElementsOf(List.of(pass1.toString(), pass2.toString()).stream().sorted().toList());
		JsonNode p1 = find(v.path("passes"), "passId", pass1);
		JsonNode p2 = find(v.path("passes"), "passId", pass2);
		assertThat(p1.path("revokedAt").isNull()).isTrue();
		assertThat(p2.path("revokedAt").asString()).endsWith("Z");
		assertThat(p1.path("kind").asString()).isEqualTo("count");
		assertThat(p1.path("totalUses").asInt()).isEqualTo(5);
		assertThat(p1.path("remainingUses").asInt()).isEqualTo(4);
		assertThat(p2.path("totalUses").isNull()).isTrue();
		assertThat(p1.path("classTypeIds").toString()).isEqualTo("[\"" + gym.classType() + "\"]");
		assertThat(p1.path("holds").size()).isEqualTo(1);
		assertThat(p1.path("holds").get(0).path("holdId").asString()).isEqualTo(hold.toString());
		assertThat(p1.path("holds").get(0).path("status").asString()).isEqualTo("scheduled");
		assertThat(p1.path("history").valueStream().map(e -> e.path("kind").asString()).toList())
			.containsExactly("debit", "refund", "debit");
		assertThat(p1.path("history").get(0).path("lesson").path("title").asString()).isEqualTo(title(k2));
		assertThat(p1.path("history").toString()).doesNotContain("note");
		assertThat(p2.path("history").toString()).isEqualTo("[]");
		assertThat(v.path("bookings").valueStream().map(e -> e.path("bookingId").asString() + ":"
				+ e.path("status").asString() + ":" + e.path("classId").asString()).toList())
			.containsExactly(b1 + ":cancelled:" + k1, b2 + ":confirmed:" + k2);

		// 권한: 다른 센터의 M·없는 M·다른 센터 관리자·회원 토큰·회수된 관리자
		assertFailure(centerMember(gym.admin().token(), gym.center(), outsider.centerMemberId()), 403, "ACCESS_DENIED");
		assertFailure(centerMember(gym.admin().token(), gym.center(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(centerMember(other.admin().token(), gym.center(), n.centerMemberId()), 403, "ACCESS_DENIED");
		assertFailure(centerMember(n.token(), gym.center(), n.centerMemberId()), 403, "ACCESS_DENIED");

		// 회원 12 해제 → disconnected, 해제 사본이 원본(01 이 바뀌어도 사본)
		String oldName = v.path("name").asString();
		Reply off = post("/api/v1/centers/" + gym.center() + "/disconnect", n.token(),
				Map.of("requestId", UUID.randomUUID().toString()));
		assertThat(off.status()).as(off.body().toString()).isEqualTo(200);
		try (Connection c = deployConnection()) {
			exec(c, "update app.members set name = '바뀐이름' where id = ?::uuid", member);
		}
		JsonNode gone = centerMember(gym.admin().token(), gym.center(), n.centerMemberId()).data();
		assertThat(gone.path("status").asString()).isEqualTo("disconnected");
		assertThat(gone.path("name").asString()).isEqualTo(oldName);
		assertThat(gone.path("passes").size()).isEqualTo(2);
		assertThat(find(gone.path("bookings"), "bookingId", b2).path("status").asString()).isEqualTo("cancelled");

		// 탈퇴 → withdrawn, 탈퇴 사본
		Person q = person();
		Member w = registered(gym, q.token());
		String wName = text("select m.name from app.members m join app.center_members cm on cm.member_id = m.id "
				+ "where cm.id = ?", w.centerMemberId());
		String wPhone = text("select m.phone from app.members m join app.center_members cm on cm.member_id = m.id "
				+ "where cm.id = ?", w.centerMemberId());
		Reply check = passwordCheck(q.token(), PASSWORD);
		assertThat(check.status()).as(check.body().toString()).isEqualTo(200);
		Reply bye = withdraw(q.token());
		assertThat(bye.status()).as(bye.body().toString()).isEqualTo(200);
		JsonNode left = centerMember(gym.admin().token(), gym.center(), w.centerMemberId()).data();
		assertThat(left.path("status").asString()).isEqualTo("withdrawn");
		assertThat(left.path("name").asString()).isEqualTo(wName);
		assertThat(left.path("phone").asString()).isEqualTo(wPhone);
		assertThat(left.path("passes").toString()).isEqualTo("[]");
		assertThat(left.path("bookings").toString()).isEqualTo("[]");

		revokeAdmin(gym.center(), gym.admin().adminId());
		assertFailure(centerMember(gym.admin().token(), gym.center(), n.centerMemberId()), 403, "ACCESS_DENIED");
	}

	static String title(UUID classId) throws Exception {
		return text("select title from app.classes where id = ?", classId);
	}

	// ---------------------------------------------------------------- X8 get_command_result

	@Test
	void bookResultHidesUnavailableClasses() throws Exception {
		assertClassScope("book_class");
	}

	@Test
	void waitResultHidesUnavailableClasses() throws Exception {
		assertClassScope("join_waitlist");
	}

	private void assertClassScope(String operation) throws Exception {
		Gym gym = newGym("결과노출");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 2, null);
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, 2);
		UUID key = UUID.randomUUID();
		Map<String, Object> input = Map.of("classId", lesson, "passId", pass);
		assertUnknown(x8Ok(m.token(), operation, key, null, input));
		Reply original;
		if ("join_waitlist".equals(operation)) {
			Member other = registered(gym);
			bookOk(other, lesson, newPass(gym, other, 1, null));
			original = joinWaitlist(m.token(), lesson, pass, key);
		}
		else {
			original = book(m.token(), lesson, pass, key);
		}
		assertThat(original.status()).as(original.body().toString()).isEqualTo(200);
		assertDone(x8Ok(m.token(), operation, key, null, input), "bookingId",
				UUID.fromString(original.data().path("bookingId").asString()));
		try (Connection c = deployConnection()) {
			exec(c, "update app.classes set is_visible = false where id = ?", lesson);
		}
		for (UUID request : List.of(UUID.randomUUID(), key)) {
			Reply hidden = x8(m.token(), operation, request, null, input);
			Reply absent = x8(m.token(), operation, request, null, Map.of("classId", UUID.randomUUID(), "passId", pass));
			assertFailure(hidden, 403, "ACCESS_DENIED");
			assertFailure(absent, 403, "ACCESS_DENIED");
			assertThat(hidden.body()).isEqualTo(absent.body());
		}
	}

	/**
	 * X8 회원 22~25: 성공은 DONE 과 원 B, 다른 P 는 REQUEST_CONFLICT, 결과 없는 R·최종 거절은 UNKNOWN, C 를 보내면
	 * INVALID_INPUT. 해제 뒤에는 현재 등록이 없어 ACCESS_DENIED(사용자 결정 2026-12-21).
	 */
	@Test
	void resultQueryForBookingsFollowsKeyHashAndCurrentRegistration() throws Exception {
		Gym gym = newGym("결과예약");
		Member n = registered(gym);
		Member o = registered(gym);
		UUID pass = newPass(gym, n, 5, null);
		UUID pass2 = newPass(gym, n, 5, null);
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, 0);
		UUID r = UUID.randomUUID();
		Reply booked = book(n.token(), lesson, pass, r);
		assertThat(booked.status()).as(booked.body().toString()).isEqualTo(200);
		UUID b = UUID.fromString(booked.data().path("bookingId").asString());
		Map<String, Object> input = Map.of("classId", lesson.toString(), "passId", pass.toString());

		assertDone(x8Ok(n.token(), "book_class", r, null, input), "bookingId", b);
		assertFailure(x8(n.token(), "book_class", r, null, Map.of("classId", lesson.toString(), "passId",
				pass2.toString())), 409, "REQUEST_CONFLICT");
		assertUnknown(x8Ok(n.token(), "book_class", UUID.randomUUID(), null, input));
		assertFailure(x8(n.token(), "book_class", r, gym.center(), input), 400, "INVALID_INPUT");
		assertFailure(x8(n.token(), "book_class", r, null, Map.of("classId", lesson.toString())), 400, "INVALID_INPUT");
		// 다른 회원은 같은 R 이라도 자기 키라 UNKNOWN(남의 결과가 보이지 않는다)
		assertUnknown(x8Ok(o.token(), "book_class", r, null, input));
		// 최종 거절(정원 1 만석)은 결과를 남기지 않아 UNKNOWN
		UUID rFull = UUID.randomUUID();
		Reply full = book(o.token(), lesson, newPass(gym, o, 3, null), rFull);
		assertFailure(full, 409, "CLASS_FULL");
		assertUnknown(x8Ok(o.token(), "book_class", rFull, null, Map.of("classId", lesson.toString(), "passId",
				text("select id::text from app.passes where center_member_id = ?", o.centerMemberId()))));
		// 23 취소도 같은 규칙
		UUID rc = UUID.randomUUID();
		assertThat(cancelBooking(n.token(), b, rc).status()).isEqualTo(200);
		assertDone(x8Ok(n.token(), "cancel_booking", rc, null, Map.of("bookingId", b.toString())), "bookingId", b);
		// 다른 센터의 L·없는 B 는 ACCESS_DENIED
		assertFailure(x8(n.token(), "cancel_booking", rc, null, Map.of("bookingId", UUID.randomUUID().toString())), 403,
				"ACCESS_DENIED");

		// 해제 뒤 22·23 의 X8 은 ACCESS_DENIED(현재 등록 필요)
		Reply off = post("/api/v1/centers/" + gym.center() + "/disconnect", n.token(),
				Map.of("requestId", UUID.randomUUID().toString()));
		assertThat(off.status()).as(off.body().toString()).isEqualTo(200);
		assertFailure(x8(n.token(), "book_class", r, null, input), 403, "ACCESS_DENIED");
		assertFailure(x8(n.token(), "cancel_booking", rc, null, Map.of("bookingId", b.toString())), 403, "ACCESS_DENIED");
	}

	/**
	 * X8 회원 12: 성공 뒤 응답이 유실돼도 같은 R·C 의 X8 은 현재 등록 없이 DONE {}. 결과 없는 R 은 등록 중이면 UNKNOWN,
	 * 등록이 없으면 ACCESS_DENIED. 관리자 38 해제 뒤에도 같다. 다른 C 는 다른 해시라 REQUEST_CONFLICT.
	 */
	@Test
	void resultQueryForMemberDisconnectConfirmsSuccessWithoutRegistration() throws Exception {
		Gym gym = newGym("결과해제");
		Gym other = newGym("결과해제타");
		Member n = registered(gym);
		registered(other, n.token());
		UUID before = UUID.randomUUID();
		assertUnknown(x8Ok(n.token(), "disconnect_center", before, gym.center(), Map.of()));
		UUID r = UUID.randomUUID();
		Reply off = post("/api/v1/centers/" + gym.center() + "/disconnect", n.token(), Map.of("requestId", r.toString()));
		assertThat(off.status()).as(off.body().toString()).isEqualTo(200);
		assertDone(x8Ok(n.token(), "disconnect_center", r, gym.center(), Map.of()), null, null);
		assertFailure(x8(n.token(), "disconnect_center", UUID.randomUUID(), gym.center(), Map.of()), 403,
				"ACCESS_DENIED");
		assertFailure(x8(n.token(), "disconnect_center", r, other.center(), Map.of()), 409, "REQUEST_CONFLICT");
		assertFailure(x8(n.token(), "disconnect_center", r, null, Map.of()), 400, "INVALID_INPUT");
		assertFailure(x8(n.token(), "disconnect_center", r, gym.center(), Map.of("x", 1)), 400, "INVALID_INPUT");

		// 관리자 38 해제 뒤: 그 회원의 진행 중이던 12 는 결과 없음 + 등록 없음 → ACCESS_DENIED
		Member m = registered(other);
		UUID ra = UUID.randomUUID();
		Reply admin = post("/api/v1/admin/centers/" + other.center() + "/members/" + m.centerMemberId() + "/disconnect",
				other.admin().token(), Map.of("requestId", ra.toString()));
		assertThat(admin.status()).as(admin.body().toString()).isEqualTo(200);
		assertFailure(x8(m.token(), "disconnect_center", UUID.randomUUID(), other.center(), Map.of()), 403,
				"ACCESS_DENIED");
		assertDone(x8Ok(other.admin().token(), "admin_disconnect", ra, other.center(),
				Map.of("centerMemberId", m.centerMemberId().toString())), "centerMemberId", m.centerMemberId());
	}

	/**
	 * X8 회원 06~08·10·32: 06 은 J, 07·08·10 은 {}, 32 는 V. 06~08 은 C 필수(해제 뒤에도 가입 회원이면 확인), 10·32 는 C 가
	 * null. 10 은 순열 그대로(다른 순서는 REQUEST_CONFLICT), 32 는 검증한 S 를 해시에 넣어 다른 세션의 같은 R 은
	 * REQUEST_CONFLICT. 03·34·모르는 동작은 INVALID_INPUT.
	 */
	@Test
	void resultQueryForJoinReorderAndDevice() throws Exception {
		Gym gym = newGym("결과신청");
		Gym second = newGym("결과신청둘");
		Person p = person();
		UUID rj = UUID.randomUUID();
		Reply joined = requestJoin(p.token(), gym.center(), rj);
		assertThat(joined.status()).as(joined.body().toString()).isEqualTo(200);
		UUID j = UUID.fromString(joined.data().path("joinRequestId").asString());
		Map<String, Object> joinInput = Map.of("termId", TERM_CENTER_SHARE.toString());
		assertDone(x8Ok(p.token(), "request_join", rj, gym.center(), joinInput), "joinRequestId", j);
		assertFailure(x8(p.token(), "request_join", rj, null, joinInput), 400, "INVALID_INPUT");
		assertFailure(x8(p.token(), "request_join", rj, gym.center(), Map.of("termId", UUID.randomUUID().toString())),
				409, "REQUEST_CONFLICT");
		UUID rcj = UUID.randomUUID();
		assertThat(cancelJoin(p.token(), gym.center(), j, rcj).status()).isEqualTo(200);
		assertDone(x8Ok(p.token(), "cancel_join", rcj, gym.center(), Map.of("joinRequestId", j.toString())), null, null);

		// 10: 두 센터에 등록한 뒤 순서 변경
		registered(gym, p.token());
		registered(second, p.token());
		UUID ro = UUID.randomUUID();
		List<UUID> order = List.of(second.center(), gym.center());
		assertThat(reorder(p.token(), order, ro).status()).isEqualTo(200);
		Map<String, Object> orderInput = Map.of("centerIds", order.stream().map(UUID::toString).toList());
		assertDone(x8Ok(p.token(), "reorder_centers", ro, null, orderInput), null, null);
		assertFailure(x8(p.token(), "reorder_centers", ro, null,
				Map.of("centerIds", List.of(gym.center().toString(), second.center().toString()))), 409, "REQUEST_CONFLICT");
		assertFailure(x8(p.token(), "reorder_centers", ro, gym.center(), orderInput), 400, "INVALID_INPUT");
		assertFailure(x8(p.token(), "reorder_centers", ro, null,
				Map.of("centerIds", List.of(gym.center().toString(), gym.center().toString()))), 400, "INVALID_INPUT");

		// 32: 검증한 S 가 해시에 들어간다
		UUID rd = UUID.randomUUID();
		String deviceToken = "tok-" + UUID.randomUUID();
		Reply dev = registerDevice(p.token(), deviceToken, "ios", false, rd);
		assertThat(dev.status()).as(dev.body().toString()).isEqualTo(200);
		Map<String, Object> devInput = new LinkedHashMap<>();
		devInput.put("token", deviceToken);
		devInput.put("platform", "ios");
		devInput.put("reset", false);
		assertDone(x8Ok(p.token(), "register_device", rd, null, devInput), "deviceId", dev.data().path("deviceId").asString());
		String otherSession = relogin(p);
		assertFailure(x8(otherSession, "register_device", rd, null, devInput), 409, "REQUEST_CONFLICT");
		devInput.put("reset", true);
		assertFailure(x8(p.token(), "register_device", rd, null, devInput), 409, "REQUEST_CONFLICT");

		// 03·34·모르는 동작·input 이 객체가 아님
		assertFailure(x8(p.token(), "complete_signup", UUID.randomUUID(), null, Map.of()), 400, "INVALID_INPUT");
		assertFailure(x8(p.token(), "request_withdrawal", UUID.randomUUID(), null, Map.of()), 400, "INVALID_INPUT");
		assertFailure(x8(p.token(), "nope", UUID.randomUUID(), null, Map.of()), 400, "INVALID_INPUT");
		Map<String, Object> bad = new LinkedHashMap<>();
		bad.put("operation", "book_class");
		bad.put("requestId", UUID.randomUUID().toString());
		bad.put("centerId", null);
		bad.put("input", List.of());
		assertFailure(post("/api/v1/command-results/query", p.token(), bad), 400, "INVALID_INPUT");
		assertFailure(x8(null, "book_class", UUID.randomUUID(), null, Map.of()), 401, "SESSION_INVALID");
	}

	/**
	 * X8 관리자 40·41·45·38: 주체 id 는 현재 A, 시각·집합은 원 호출과 같은 정규화(+09:00 ↔ Z, K 순서 무관)로 DONE. 회수 뒤
	 * ACCESS_DENIED, 재부여(새 A)는 UNKNOWN(재전송 금지 근거). 토큰 대상과 동작의 주체 종류가 다르면 ACCESS_DENIED.
	 */
	@Test
	void resultQueryForAdminCommandsUsesCurrentAdminScope() throws Exception {
		Gym gym = newGym("결과관리");
		Gym other = newGym("결과관리타");
		Member n = registered(gym);
		Admin admin = gym.admin();
		UUID rk = UUID.randomUUID();
		Reply type = createClassType(admin, gym.center(), "요가", rk);
		assertThat(type.status()).as(type.body().toString()).isEqualTo(200);
		UUID k2 = UUID.fromString(type.data().path("classTypeId").asString());
		assertDone(x8Ok(admin.token(), "create_class_type", rk, gym.center(), Map.of("name", "요가")), "classTypeId", k2);
		assertFailure(x8(admin.token(), "create_class_type", rk, gym.center(), Map.of("name", "필라")), 409,
				"REQUEST_CONFLICT");
		assertFailure(x8(admin.token(), "create_class_type", rk, null, Map.of("name", "요가")), 400, "INVALID_INPUT");
		assertFailure(x8(admin.token(), "create_class_type", rk, other.center(), Map.of("name", "요가")), 403,
				"ACCESS_DENIED");

		// 41: 원 호출은 Z, X8 은 +09:00 로 같은 시각
		Instant start = this.clock.base().plus(Duration.ofDays(2)).truncatedTo(java.time.temporal.ChronoUnit.MINUTES);
		Map<String, Object> lesson = lessonBody(gym.classType(), "결과 수업", start, start.plus(Duration.ofMinutes(50)), 3,
				null, true);
		UUID rl = UUID.fromString((String) lesson.get("requestId"));
		Reply created = createClass(admin, gym.center(), lesson);
		assertThat(created.status()).as(created.body().toString()).isEqualTo(200);
		Map<String, Object> lessonInput = new LinkedHashMap<>(lesson);
		lessonInput.remove("requestId");
		lessonInput.put("startsAt", OffsetDateTime.ofInstant(start, SEOUL).toString());
		lessonInput.put("endsAt", OffsetDateTime.ofInstant(start.plus(Duration.ofMinutes(50)), SEOUL).toString());
		assertDone(x8Ok(admin.token(), "create_class", rl, gym.center(), lessonInput), "classId",
				created.data().path("classId").asString());

		// 45: K 집합 순서 무관
		Map<String, Object> issue = passBody(n.centerMemberId(), "count", 5, null, today(), today().plusDays(10),
				List.of(gym.classType(), k2));
		UUID rp = UUID.fromString((String) issue.get("requestId"));
		Reply issued = issuePass(admin, gym.center(), issue);
		assertThat(issued.status()).as(issued.body().toString()).isEqualTo(200);
		Map<String, Object> issueInput = new LinkedHashMap<>(issue);
		issueInput.remove("requestId");
		issueInput.put("classTypeIds", List.of(k2.toString(), gym.classType().toString()));
		assertDone(x8Ok(admin.token(), "issue_pass", rp, gym.center(), issueInput), "passId",
				issued.data().path("passId").asString());

		// 토큰 대상과 동작의 주체 종류가 다르면 ACCESS_DENIED
		assertFailure(x8(n.token(), "create_class_type", rk, gym.center(), Map.of("name", "요가")), 403, "ACCESS_DENIED");
		assertFailure(x8(admin.token(), "book_class", rk, null,
				Map.of("classId", UUID.randomUUID().toString(), "passId", UUID.randomUUID().toString())), 403,
				"ACCESS_DENIED");

		// 회수 → ACCESS_DENIED, 같은 계정에 새 A 재부여 → 다른 키라 UNKNOWN(07 2장: 관리자 UNKNOWN 은 재전송 금지)
		revokeAdmin(gym.center(), admin.adminId());
		assertFailure(x8(admin.token(), "create_class_type", rk, gym.center(), Map.of("name", "요가")), 403,
				"ACCESS_DENIED");
		grantAdmin(gym.center(), admin.accountId(), UUID.randomUUID());
		assertUnknown(x8Ok(admin.token(), "create_class_type", rk, gym.center(), Map.of("name", "요가")));
	}

	/**
	 * N7(05 10장): 22 가 센터 잠금을 기다리는 동안의 X8 은 UNKNOWN(PENDING 없음), 끝나면 DONE 과 같은 B, 같은 R 재전송은
	 * 같은 B 에 효과 추가 0. 22 와 X8 을 실제 스레드로 함께 출발시키면 X8 은 DONE(그 B) 또는 UNKNOWN 뿐이다.
	 */
	@Test
	void resultQueryDuringInFlightBookingIsUnknownThenDone() throws Exception {
		Gym gym = newGym("결과경합");
		Member n = registered(gym);
		UUID pass = newPass(gym, n, 3, null);
		int rounds = rounds(3);
		for (int i = 0; i < rounds; i++) {
			UUID lesson = newClass(gym, Duration.ofDays(1).plusMinutes(i), 5, null);
			Map<String, Object> input = Map.of("classId", lesson.toString(), "passId", pass.toString());
			UUID r = UUID.randomUUID();
			List<JsonNode> during = new ArrayList<>();
			Reply held = whileCenterLocked(gym.center(), 300, () -> book(n.token(), lesson, pass, r), () -> {
				try {
					awaitLockWaiters(1);
					during.add(x8Ok(n.token(), "book_class", r, null, input));
				}
				catch (Exception e) {
					throw new IllegalStateException(e);
				}
			});
			assertThat(held.status()).as(held.body().toString()).isEqualTo(200);
			UUID b = UUID.fromString(held.data().path("bookingId").asString());
			assertThat(during).hasSize(1);
			assertUnknown(during.get(0));
			assertDone(x8Ok(n.token(), "book_class", r, null, input), "bookingId", b);
			Reply again = book(n.token(), lesson, pass, r);
			assertThat(again.data().path("bookingId").asString()).isEqualTo(b.toString());
			assertThat(ledger(b, "debit")).isEqualTo(1);
			assertThat(cancelBooking(n.token(), b, UUID.randomUUID()).status()).isEqualTo(200);

			UUID r2 = UUID.randomUUID();
			List<Reply> race = concurrently(4, k -> (k == 0) ? () -> book(n.token(), lesson, pass, r2)
					: () -> x8(n.token(), "book_class", r2, null, input));
			assertThat(race.get(0).status()).as(race.get(0).body().toString()).isEqualTo(200);
			String b2 = race.get(0).data().path("bookingId").asString();
			for (Reply x : race.subList(1, 4)) {
				assertThat(x.status()).as(x.body().toString()).isEqualTo(200);
				String state = x.data().path("state").asString();
				assertThat(state).isIn("DONE", "UNKNOWN");
				if (state.equals("DONE")) {
					assertThat(x.data().path("result").path("bookingId").asString()).isEqualTo(b2);
				}
			}
			assertDone(x8Ok(n.token(), "book_class", r2, null, input), "bookingId", b2);
			assertThat(ledger(UUID.fromString(b2), "debit")).isEqualTo(1);
			assertThat(cancelBooking(n.token(), UUID.fromString(b2), UUID.randomUUID()).status()).isEqualTo(200);
		}
		assertInvariants(gym.center());
	}

	// ---------------------------------------------------------------- 역할·권한 기준

	/** V9 새 역할·EXECUTE·소유자: 진입 네 함수만 gym_app 에, 내부 함수는 열리지 않고, 이 파일이 켠 SET 이 남지 않는다. */
	@Test
	void v9FunctionsAreOwnedAndExposedAsPlanned() throws Exception {
		assertThat(text("""
				select rolname || ':' || rolcanlogin || rolinherit || rolbypassrls from pg_roles
				 where rolname = 'gym_result_read'""")).isEqualTo("gym_result_read:falsefalsefalse");
		assertThat(text("""
				select string_agg(f || ':' || pg_get_userbyid(p.proowner) || ':' || p.prosecdef || ':' || p.provolatile::text || ':'
				                  || has_function_privilege('gym_app', p.oid, 'EXECUTE')
				                  || has_function_privilege('public', p.oid, 'EXECUTE'), ',' order by f collate "C")
				  from unnest(array['private.get_calendar(timestamptz,uuid,date,date)',
				                    'private.get_center_member(timestamptz,uuid,uuid)',
				                    'private.get_class_roster(timestamptz,uuid,uuid)',
				                    'private.get_command_result(timestamptz,text,text,uuid,uuid,jsonb)']) f
				  join pg_proc p on p.oid = f::regprocedure""")).isEqualTo(String.join(",",
				"private.get_calendar(timestamptz,uuid,date,date):gym_booking_read:true:s:truefalse",
				"private.get_center_member(timestamptz,uuid,uuid):gym_admin_read:true:s:truefalse",
				"private.get_class_roster(timestamptz,uuid,uuid):gym_roster_read:true:s:truefalse",
				"private.get_command_result(timestamptz,text,text,uuid,uuid,jsonb):gym_result_read:true:s:truefalse"));
		// 앱은 결과·명단 표와 내부 도우미에 직접 닿지 않는다
		assertThat(text("""
				select has_table_privilege('gym_app', 'app.command_results', 'SELECT')::text
				       || has_function_privilege('gym_app', 'private.pass_entries(uuid)', 'EXECUTE')
				       || has_function_privilege('gym_app', 'private.command_center(text,jsonb)', 'EXECUTE')
				       || has_function_privilege('gym_app', 'private.resolve_result(text,uuid,text,uuid,bytea)', 'EXECUTE')"""))
			.isEqualTo("falsefalsefalsefalse");
		assertThat(count("""
				select count(*) from pg_auth_members m
				 where pg_get_userbyid(m.roleid) like 'gym\\_%' and (m.inherit_option or m.set_option)""")).isZero();
		assertThat(count("""
				select count(*) from pg_namespace n
				 where n.nspname = 'private' and (has_schema_privilege('gym_admin_read', n.oid, 'CREATE')
				   or has_schema_privilege('gym_booking_read', n.oid, 'CREATE')
				   or has_schema_privilege('gym_result_read', n.oid, 'CREATE'))""")).isZero();
	}

}
