package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.SQLWarning;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** V28 관리자 웹 기본 조회 Y6 수업 종류, Y1 회원 목록·검색, Y2 수업 일정. 응답은 키를 고르지 않고 행 전체를 비교한다. */
@ExtendWith(OutputCaptureExtension.class)
class CenterBasicReadsIntegrationTest extends CenterSuspensionSupport {

	private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSSSS'Z'")
		.withZone(ZoneOffset.UTC);

	// ---------------------------------------------------------------- 도우미

	private Reply kinds(String token, UUID center) throws Exception {
		return call("GET", adminBase(center) + "/class-types", token, null);
	}

	private Reply members(String token, UUID center, Object body) throws Exception {
		return post(adminBase(center) + "/members/query", token, body);
	}

	private Reply lessons(String token, UUID center, String query) throws Exception {
		return call("GET", adminBase(center) + "/classes" + query, token, null);
	}

	private static String span(LocalDate from, LocalDate until) {
		return "?fromDate=" + from + "&untilDate=" + until;
	}

	private static String ids(Object... ids) {
		return "?" + Arrays.stream(ids).map(id -> "classIds=" + id).collect(Collectors.joining("&"));
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static String[] without(String... removed) {
		return ALL_PERMISSIONS.stream().filter(p -> !List.of(removed).contains(p)).toArray(String[]::new);
	}

	private static List<String> column(JsonNode rows, String key) {
		return rows.valueStream().map(row -> row.path(key).asString()).toList();
	}

	/** 회원 이름을 바꾼다. */
	private static void rename(Member m, String name) throws Exception {
		sql("update app.members set name=? where id=(select member_id from app.center_members where id=?)", name, m.centerMemberId());
	}

	/** 회원 이름과 번호 뒤 8자리를 정하고 저장된 번호를 돌려준다. */
	private static String rename(Member m, String name, String last8) throws Exception {
		rename(m, name);
		sql("update app.members set phone=? where id=(select member_id from app.center_members where id=?)", "010" + last8, m.centerMemberId());
		return "010" + last8;
	}

	private static Map<String, Object> row(Member m, String status, String name, String phone) {
		return map("centerMemberId", m.centerMemberId().toString(), "status", status, "name", name, "phone", phone, "birthDate",
				PROFILE_BIRTH);
	}

	// ---------------------------------------------------------------- Y6

	@Test
	void classTypesAreCompleteAndOpenToEachOfThreePermissions() throws Exception {
		UUID center = provisionCenter("수업 종류");
		Admin head = newAdmin(center);
		assertThat(data(kinds(head.token(), center)).toString()).isEqualTo("[]");
		List<UUID> same = new ArrayList<>(List.of(newClassType(head, center, "요가"), newClassType(head, center, "요가")));
		same.sort(Comparator.comparing(UUID::toString));
		UUID first = newClassType(head, center, "가벼운 운동");
		UUID last = newClassType(head, center, "필라테스");
		newGym("수업 종류 밖");
		ArrayNode expected = objectMapper.createArrayNode();
		for (UUID id : List.of(first, same.get(0), same.get(1), last)) {
			expected.addObject().put("classTypeId", id.toString()).put("name", text("select name from app.class_types where id=?", id))
				.put("createdAt", text("select private.utc_text(created_at) from app.class_types where id=?", id));
		}
		for (Admin viewer : List.of(app, head, coach(center, "member_read", "pass_read"),
				coach(center, "member_read", "pass_read", "pass_manage"), coach(center, "schedule_read", "class_manage"),
				coach(center, ALL_PERMISSIONS.toArray(String[]::new)))) {
			assertThat(data(kinds(viewer.token(), center))).isEqualTo(expected);
		}
		denied(kinds(coach(center, without("pass_read", "pass_manage", "class_manage", "history_read")).token(), center));
		denied(kinds(coach(center).token(), center));
	}

	// ---------------------------------------------------------------- Y1

	@Test
	void membersAreFoundByCurrentOrFrozenProfile(CapturedOutput output) throws Exception {
		Gym gym = newGym("회원 검색");
		UUID c = gym.center();
		assertThat(data(members(gym.admin().token(), c, "{}")).toString()).isEqualTo("[]");
		String leaving = newMemberToken();
		Member gone = registered(gym, leaving);
		Member cut = registered(gym);
		Member back = registered(gym);
		Member kim1 = registered(gym);
		Member kim2 = registered(gym);
		Member odd = registered(gym);
		// 21·82·210·8210이 어느 번호에 들었는지 정해 둔다.
		String gonePhone = rename(gone, "김하늘", "40005577");
		String cutPhone = rename(cut, "박바다", "40008215");
		String backPhone = rename(back, "예전 이름", "70006699");
		String phone1 = rename(kim1, "김하늘", "12347000");
		String phone2 = rename(kim2, "김하늘", "40032100");
		String oddPhone = rename(odd, "Lee_100%\\길", "82107000");
		for (Member m : List.of(gone, cut, back)) {
			ok(business(gym.admin(), c, "admin_disconnect", map("centerMemberId", m.centerMemberId()), UUID.randomUUID()));
		}
		approveOk(gym.admin(), c, join(back.token(), c));
		ok(withdrawNow(leaving));
		// 연결이 끝난 뒤 바꾼 이름·번호는 이 센터에서 보이지도 찾아지지도 않는다. 다시 등록한 회원은 현재 값이다.
		sql("update app.members set name='끝난 뒤 이름',phone='01099998888' where id=(select member_id from app.center_members where id=?)",
				cut.centerMemberId());
		rename(back, "새 이름");
		Gym far = newGym("회원 검색 밖");
		rename(registered(far), "김하늘");

		Comparator<Map<String, Object>> order = Comparator.<Map<String, Object>, String>comparing(r -> (String) r.get("name"))
			.thenComparing(r -> (String) r.get("centerMemberId"));
		List<Map<String, Object>> all = new ArrayList<>(List.of(row(gone, "withdrawn", "김하늘", gonePhone),
				row(cut, "disconnected", "박바다", cutPhone), row(back, "active", "새 이름", backPhone),
				row(kim1, "active", "김하늘", phone1), row(kim2, "active", "김하늘", phone2), row(odd, "active", "Lee_100%\\길", oddPhone)));
		all.sort(order);
		for (Admin viewer : List.of(app, gym.admin(), coach(c, "member_read"), coach(c, ALL_PERMISSIONS.toArray(String[]::new)))) {
			assertThat(data(members(viewer.token(), c, "{}"))).isEqualTo(objectMapper.valueToTree(all));
		}
		// X5와 같은 값이다.
		for (Map<String, Object> r : all) {
			JsonNode detail = data(call("GET", adminBase(c) + "/members/" + r.get("centerMemberId"), app.token(), null));
			r.forEach((key, value) -> assertThat(detail.path(key).asString()).as(key).isEqualTo(value));
		}

		// 전체와 이어진 일부로 찾는다.
		for (String digits : List.of(phone1, phone1.substring(3), phone1.substring(1), "0101234", "2347")) {
			assertThat(column(found(c, map("phoneDigits", digits)), "centerMemberId")).as("번호 검색")
				.containsExactly(kim1.centerMemberId().toString());
		}
		assertThat(found(c, map("phoneDigits", "010")).size()).isEqualTo(6);
		assertThat(found(c, map("phoneDigits", "10")).size()).isEqualTo(6);
		// 번호에 그 숫자가 든 회원만 나온다. 연결이 끝난 회원은 사본 번호로 찾는다.
		for (var expected : Map.of("8", List.of(cut, odd), "21", List.of(cut, kim2, odd), "82", List.of(cut, odd), "821", List.of(cut, odd),
				"210", List.of(kim2, odd), "8210", List.of(odd), "2100", List.of(kim2), "82107", List.of(odd)).entrySet()) {
			assertThat(column(found(c, map("phoneDigits", expected.getKey())), "centerMemberId")).as(expected.getKey())
				.containsExactlyInAnyOrderElementsOf(expected.getValue().stream().map(m -> m.centerMemberId().toString()).toList());
		}
		// 국가 번호를 붙인 값과 연결이 끝난 뒤 바꾼 번호로는 찾지 못한다.
		for (String digits : List.of("82" + phone1.substring(1), "82101234", "2101", "99998888")) {
			assertThat(found(c, map("phoneDigits", digits)).size()).as(digits).isZero();
		}
		assertThat(found(c, map("name", "끝난 뒤")).size()).isZero();
		assertThat(found(c, map("name", "예전")).size()).isZero();
		assertThat(column(found(c, map("phoneDigits", cutPhone)), "name")).containsExactly("박바다");
		assertThat(column(found(c, map("phoneDigits", gonePhone)), "status")).containsExactly("withdrawn");

		assertThat(found(c, map("name", "김하늘")).size()).isEqualTo(3);
		assertThat(column(found(c, map("name", " 하늘 ", "statuses", List.of("active"))), "centerMemberId"))
			.containsExactlyElementsOf(all.stream().filter(r -> r.get("name").equals("김하늘") && r.get("status").equals("active"))
				.map(r -> (String) r.get("centerMemberId")).toList());
		assertThat(column(found(c, map("name", "하늘", "phoneDigits", phone1, "statuses", List.of("active", "withdrawn"))),
				"centerMemberId")).containsExactly(kim1.centerMemberId().toString());
		assertThat(found(c, map("name", "박", "phoneDigits", phone1)).size()).isZero();
		assertThat(column(found(c, map("statuses", List.of("disconnected", "withdrawn"))), "status"))
			.containsExactlyInAnyOrder("disconnected", "withdrawn");
		// 특수 문자는 글자 그대로, 영문은 대소문자를 가리지 않는다.
		for (String literal : List.of("%", "_", "\\", "_100%\\", "lee", "LEE_")) {
			assertThat(column(found(c, map("name", literal)), "name")).as(literal).containsExactly("Lee_100%\\길");
		}
		for (String none : List.of("김%", "김_늘", "%%", "\\%", ".*", "없는 이름")) {
			assertThat(found(c, map("name", none)).size()).as(none).isZero();
		}
		assertThat(data(members(app.token(), c, "{\"name\":null,\"phoneDigits\":null,\"statuses\":null}")).size()).isEqualTo(6);

		assertThat(output.getAll()).doesNotContain("김하늘", "박바다", "Lee_100", phone1, cutPhone, gonePhone);
	}

	private JsonNode found(UUID center, Map<String, Object> body) throws Exception {
		Reply reply = members(app.token(), center, body);
		assertThat(reply.raw().uri().toString()).endsWith("/members/query");
		return data(reply);
	}

	@Test
	void malformedMemberConditionsAreRejectedWithoutEcho(CapturedOutput output) throws Exception {
		Gym gym = newGym("검색 조건");
		registered(gym);
		String path = adminBase(gym.center()) + "/members/query";
		List<String> bad = List.of("{\"name\":\"\"}", "{\"name\":\"  \"}", "{\"name\":\"\\t\"}", "{\"name\":\"\u3000\"}",
				"{\"name\":\" \\n\u3000\u00a0\"}", "{\"name\":\"\ufeff\"}", "{\"name\":7777123}", "{\"name\":[\"비밀이름\"]}",
				"{\"name\":\"비밀이름\\u0000\"}", "{\"name\":\"비밀이름\\ud800\"}", "{\"phoneDigits\":\"\"}", "{\"phoneDigits\":7777123}",
				"{\"phoneDigits\":\"010-7777\"}", "{\"phoneDigits\":\"010 7777\"}", "{\"phoneDigits\":\"7777123\\n\"}",
				"{\"phoneDigits\":\"\uFF10\uFF11\uFF10\"}", "{\"phoneDigits\":\"0107777123456\"}", "{\"phoneDigits\":\"+8210\"}",
				"{\"phoneDigits\":\"%\"}", "{\"statuses\":[]}", "{\"statuses\":\"active\"}", "{\"statuses\":[null]}",
				"{\"statuses\":[\"active\",\"active\"]}", "{\"statuses\":[\"active\",\"비밀이름\"]}", "{\"statuses\":[\"ACTIVE\"]}",
				"{\"statuses\":{}}", "{\"phone\":\"7777123\"}", "{\"name\":\"비밀이름\",\"gender\":\"female\"}", "[]", "\"비밀이름\"", "null",
				"{\"name\":\"비밀이름\"");
		for (String body : bad) {
			for (Admin viewer : List.of(app, gym.admin())) {
				Reply reply = call("POST", path, viewer.token(), body);
				assertThat(reply.status()).as(body).isEqualTo(400);
				invalid(reply);
				assertThat(reply.raw().body()).doesNotContain("비밀이름", "7777");
			}
		}
		// 검색 값을 주소에 넣은 요청은 본문이 맞아도 받지 않는다.
		invalid(call("POST", path + "?phoneDigits=010", app.token(), "{}"));
		invalid(call("POST", path + "?name=" + "%EA%B9%80", app.token(), "{}"));
		assertThat(output.getAll()).doesNotContain("비밀이름", "7777123");
	}

	// ---------------------------------------------------------------- Y2

	/** 저장된 행에서 만든 기대 행. 인원은 따로 준다. */
	private ObjectNode lesson(UUID id, int confirmed, int waiting) throws Exception {
		ObjectNode out = (ObjectNode) objectMapper.readTree(text("""
				select jsonb_build_object('classId',l.id,'classTypeId',l.class_type_id,'classTypeName',k.name,'title',l.title,
				  'description',l.description,'instructorName',l.instructor_name,'startsAt',private.utc_text(l.starts_at),
				  'endsAt',private.utc_text(l.ends_at),'capacity',l.capacity,'waitCapacity',l.wait_capacity,
				  'opensAt',private.utc_text(l.opens_at),'bookingClosesAt',private.utc_text(l.booking_closes_at),
				  'cancelClosesAt',private.utc_text(l.cancel_closes_at),'remindAt',private.utc_text(l.remind_at),
				  'cancelledAt',private.utc_text(l.cancelled_at),'isVisible',l.is_visible)::text
				from app.classes l join app.class_types k on k.id=l.class_type_id where l.id=?""", id));
		return out.put("confirmedCount", confirmed).put("waitingCount", waiting);
	}

	private JsonNode page(ObjectNode... rows) {
		ObjectNode out = objectMapper.createObjectNode().put("today", today().toString()).put("asOf", UTC.format(clock.base()));
		ArrayNode classes = out.putArray("classes");
		Arrays.stream(rows).forEach(classes::add);
		return out;
	}

	@Test
	void classesShowHiddenAndCancelledOnesWithRosterCounts() throws Exception {
		Gym gym = newGym("수업 일정");
		UUID c = gym.center();
		LocalDate d = today().plusDays(2);
		UUID busy = newClassAt(gym, kst(d, 10, 0), kst(d, 11, 0), 2, 3, true);
		UUID hidden = newClassAt(gym, kst(d, 9, 0), kst(d, 9, 50), 5, 0, false);
		UUID closed = newClassAt(gym, kst(d, 12, 0), kst(d, 13, 0), 5, 3, true);
		sql("update app.classes set cancelled_at=? where id=?", odt(clock.base()), closed);
		List<UUID> tied = new ArrayList<>();
		for (int i = 0; i < 4; i++) {
			tied.add(newClassAt(gym, kst(d, 15, 0), kst(d, 16, 0), 5, 3, true));
		}
		tied.sort(Comparator.comparing(UUID::toString));
		Gym far = newGym("수업 일정 밖");
		UUID theirs = newClassAt(far, kst(d, 10, 0), kst(d, 11, 0), 2, 3, true);
		Member stranger = registered(far);
		bookOk(stranger, theirs, holdPass(far, stranger));

		// 확정 2, 대기 2에 회원 취소와 대기 취소 한 건씩을 섞고, 대리 예약으로 정원을 넘긴다.
		Member[] m = new Member[6];
		UUID[] p = new UUID[6];
		for (int i = 0; i < 6; i++) {
			m[i] = registered(gym);
			p[i] = holdPass(gym, m[i]);
		}
		ok(cancelBooking(m[5].token(), bookOk(m[5], busy, p[5]), UUID.randomUUID()));
		bookOk(m[0], busy, p[0]);
		bookOk(m[1], busy, p[1]);
		waitOk(m[2], busy, p[2]);
		waitOk(m[3], busy, p[3]);
		ok(cancelWait(m[4].token(), waitOk(m[4], busy, p[4]), UUID.randomUUID()));
		ok(adminBook(gym.admin(), c, m[5].centerMemberId(), busy, p[5], UUID.randomUUID()));

		JsonNode expected = page(lesson(hidden, 0, 0), lesson(busy, 3, 2), lesson(closed, 0, 0), lesson(tied.get(0), 0, 0),
				lesson(tied.get(1), 0, 0), lesson(tied.get(2), 0, 0), lesson(tied.get(3), 0, 0));
		String day = span(d, d.plusDays(1));
		for (Admin viewer : List.of(app, gym.admin(), coach(c, "schedule_read"), coach(c, ALL_PERMISSIONS.toArray(String[]::new)))) {
			assertThat(data(lessons(viewer.token(), c, day))).isEqualTo(expected);
			assertThat(data(lessons(viewer.token(), c, ids(busy)))).isEqualTo(page(lesson(busy, 3, 2)));
			// ID를 보낸 순서와 무관하게 시작 시각 순서다.
			assertThat(data(lessons(viewer.token(), c, ids(closed, busy.toString().toUpperCase(java.util.Locale.ROOT), hidden))))
				.isEqualTo(page(lesson(hidden, 0, 0), lesson(busy, 3, 2), lesson(closed, 0, 0)));
		}
		assertRosterCounts(gym, busy, 3, 2);

		// 정각부터 대기는 유효하지 않다. 정리 작업이 돌기 전이라 저장된 대기 행은 그대로다. X6과 같은 순간에 바뀐다.
		moveTo(kst(d, 8, 0).minusSeconds(1));
		Gym now = new Gym(c, fresh(gym.admin()), gym.classType());
		assertRosterCounts(now, busy, 3, 2);
		moveTo(kst(d, 8, 0));
		assertThat(count("select count(*) from app.bookings where class_id=? and status='waiting'", busy)).isEqualTo(2);
		assertRosterCounts(now, busy, 3, 0);
	}

	private void assertRosterCounts(Gym gym, UUID id, int confirmed, int waiting) throws Exception {
		JsonNode roster = data(call("GET", adminBase(gym.center()) + "/classes/" + id + "/roster", gym.admin().token(), null));
		assertThat(roster.path("confirmed").size()).isEqualTo(confirmed);
		assertThat(roster.path("waiting").size()).isEqualTo(waiting);
		assertThat(data(lessons(gym.admin().token(), gym.center(), ids(id)))).isEqualTo(page(lesson(id, confirmed, waiting)));
	}

	@Test
	void classDaysFollowKoreanMidnightAndTheSpanIsLimited() throws Exception {
		Gym gym = newGym("일정 날짜");
		UUID c = gym.center();
		LocalDate d = today().plusDays(3);
		Instant midnight = kst(d, 0, 0);
		Instant next = kst(d.plusDays(1), 0, 0);
		UUID before = newClassAt(gym, midnight.minusSeconds(1), midnight.plusSeconds(3000), 1, 0, true);
		UUID first = newClassAt(gym, midnight, midnight.plusSeconds(3000), 1, 0, true);
		UUID last = newClassAt(gym, next.minusNanos(1000), next.plusSeconds(3000), 1, 0, true);
		UUID after = newClassAt(gym, next, next.plusSeconds(3000), 1, 0, true);
		assertThat(shown(c, span(d, d.plusDays(1)))).containsExactly(first.toString(), last.toString());
		assertThat(shown(c, span(d.minusDays(1), d.plusDays(2)))).containsExactly(before.toString(), first.toString(), last.toString(),
				after.toString());
		assertThat(shown(c, span(d.minusDays(92), d.plusDays(1)))).containsExactly(before.toString(), first.toString(), last.toString());
		assertThat(shown(c, span(d.plusDays(1), d.plusDays(94)))).containsExactly(after.toString());
		invalid(lessons(app.token(), c, span(d, d.plusDays(94))));

		// 오늘은 요청한 날짜가 아니라 서버의 한국 날짜다. 자정 직전과 정각을 비교한다.
		LocalDate day = today();
		moveTo(kst(day.plusDays(1), 0, 0).minusSeconds(1));
		JsonNode late = data(lessons(app.token(), c, "?fromDate=2020-01-01&untilDate=2020-01-02"));
		assertThat(late).isEqualTo(page());
		assertThat(late.path("today").asString()).isEqualTo(day.toString());
		moveTo(kst(day.plusDays(1), 0, 0));
		assertThat(data(lessons(app.token(), c, "?fromDate=9999-12-30&untilDate=9999-12-31")).path("today").asString())
			.isEqualTo(day.plusDays(1).toString());
	}

	private List<String> shown(UUID center, String query) throws Exception {
		return column(data(lessons(app.token(), center, query)).path("classes"), "classId");
	}

	@Test
	void malformedClassConditionsAreRejected() throws Exception {
		Gym gym = newGym("일정 조건");
		UUID id = newClass(gym, Duration.ofDays(1), 1, 0);
		LocalDate d = today();
		String day = span(d, d.plusDays(1));
		UUID other = UUID.randomUUID();
		List<String> bad = List.of("", "?fromDate=" + d, "?untilDate=" + d, "?fromDate=&untilDate=", span(d, d), span(d, d.minusDays(1)),
				"?fromDate=2026-02-30&untilDate=2026-03-02", "?fromDate=20260101&untilDate=20260102",
				"?fromDate=0000-01-01&untilDate=0000-01-02", "?fromDate=%2B12026-01-01&untilDate=%2B12026-01-02", day + "&fromDate=" + d,
				day + "&classIds=" + id, "?fromDate=" + d + "&classIds=" + id, "?classIds=", ids(id) + "&classIds=", ids(id, id),
				ids(id, id.toString().toUpperCase(java.util.Locale.ROOT)), ids("1"), ids("1-1-1-1-1"), ids(id + "," + other),
				ids("%20" + id), ids("%7B" + id + "%7D"), day + "&status=confirmed", ids(id) + "&centerId=" + gym.center(),
				ids(IntStream.range(0, 101).mapToObj(i -> UUID.randomUUID()).toArray()));
		for (String query : bad) {
			for (Admin viewer : List.of(app, gym.admin())) {
				Reply reply = lessons(viewer.token(), gym.center(), query);
				assertThat(reply.status()).as(query).isEqualTo(400);
				invalid(reply);
			}
		}
		// 100개까지는 조건으로 받고, 모르는 ID가 섞여 있어 거절된다.
		denied(lessons(app.token(), gym.center(), ids(IntStream.range(0, 100).mapToObj(i -> UUID.randomUUID()).toArray())));
	}

	@Test
	void oneForeignOrMissingClassRejectsTheWholeRequestIndistinguishably() throws Exception {
		Gym gym = newGym("수업 ID");
		Gym far = newGym("수업 ID 밖");
		UUID mine = newClass(gym, Duration.ofDays(1), 1, 0);
		UUID theirs = newClass(far, Duration.ofDays(1), 1, 0);
		UUID missing = UUID.randomUUID();
		for (Admin viewer : List.of(app, gym.admin(), coach(gym.center(), "schedule_read"))) {
			Reply expected = lessons(viewer.token(), gym.center(), ids(missing));
			denied(expected);
			for (String query : List.of(ids(theirs), ids(mine, theirs), ids(theirs, mine), ids(mine, missing), ids(mine, missing, theirs))) {
				Reply reply = lessons(viewer.token(), gym.center(), query);
				assertThat(reply.status()).isEqualTo(403);
				assertThat(reply.raw().body()).isEqualTo(expected.raw().body());
			}
			ok(lessons(viewer.token(), gym.center(), ids(mine)));
		}
	}

	// ---------------------------------------------------------------- 자격

	@Test
	void onlyCurrentViewersOfTheCenterCanReadEvenWhileSuspended() throws Exception {
		Gym gym = newGym("조회 자격");
		Gym far = newGym("조회 자격 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		String day = span(today(), today().plusDays(7));
		newClass(gym, Duration.ofDays(1), 1, 0);
		denied(members(coach(c, "schedule_read", "roster_read", "attendance_write", "notice_read", "class_manage").token(), c, "{}"));
		denied(lessons(coach(c, "member_read", "pass_read", "pass_manage", "application_manage", "booking_manage", "history_read").token(),
				c, day));
		for (Admin outsider : List.of(far.admin(), coach(far.center(), ALL_PERMISSIONS.toArray(String[]::new)))) {
			for (Reply reply : every(outsider.token(), c, day)) {
				denied(reply);
			}
		}
		for (Reply reply : every(m.token(), c, day)) {
			denied(reply);
		}
		for (Reply reply : every(null, c, day)) {
			assertFailure(reply, 401, "SESSION_INVALID");
		}
		for (Reply reply : every(app.token(), UUID.randomUUID(), day)) {
			denied(reply);
		}

		// 정지 전후 응답이 같다. 읽기는 아무 행도 남기지 않는다.
		Admin worker = coach(c, ALL_PERMISSIONS.toArray(String[]::new));
		List<JsonNode> open = new ArrayList<>();
		for (Reply reply : every(app.token(), c, day)) {
			open.add(data(reply));
		}
		ok(suspend(c, 1));
		String stored = everything();
		for (Admin viewer : List.of(app, gym.admin(), worker)) {
			List<Reply> replies = every(viewer.token(), c, day);
			for (int i = 0; i < 3; i++) {
				assertThat(data(replies.get(i))).isEqualTo(open.get(i));
			}
		}
		assertThat(everything()).isEqualTo(stored);

		// 권한·활성·부여·자격을 잃으면 다음 요청부터 막힌다.
		sql("update private.admin_memberships set permissions='{}' where account_id=?", worker.accountId());
		every(worker.token(), c, day).forEach(CenterSuspensionSupport::denied);
		sql("update private.admin_memberships set permissions=?::text[],active=false where account_id=?",
				"{" + String.join(",", ALL_PERMISSIONS) + "}", worker.accountId());
		assertThat(every(worker.token(), c, day)).allMatch(reply -> reply.status() == 401 || reply.status() == 403);
		revokeAdmin(c, gym.admin().adminId());
		every(gym.admin().token(), c, day).forEach(CenterSuspensionSupport::denied);
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), app.accountId());
		assertThat(every(app.token(), c, day)).allMatch(reply -> reply.status() == 401 || reply.status() == 403);
	}

	private List<Reply> every(String token, UUID center, String day) throws Exception {
		return List.of(kinds(token, center), members(token, center, "{}"), lessons(token, center, day));
	}

	// ---------------------------------------------------------------- DB 권한

	static void as(Connection db, Admin user, String role, UUID chosen) throws SQLException {
		exec(db, "reset role");
		exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true),"
				+ "set_config('gym.app_center_id',?,true)", user.accountId().toString(), user.sessionId().toString(),
				chosen == null ? "" : chosen.toString());
		exec(db, "set local role " + role);
	}

	static String read(Connection db, String query) throws SQLException {
		try (Statement s = db.createStatement(); var rs = s.executeQuery(query)) {
			rs.next();
			return rs.getString(1);
		}
	}

	@Test
	void databaseRolesReadOnlyWhatTheirFunctionNeeds() throws Exception {
		assertThat(count("""
				select count(*) from pg_roles where rolname in ('gym_member_list','gym_class_list')
				 and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb)
				 and not has_schema_privilege(rolname,'private','CREATE') and not has_schema_privilege(rolname,'app','CREATE')""")).isEqualTo(2);
		String columns = """
				select string_agg(t.relname||'.'||a.attname,',' order by t.relname collate "C",a.attname collate "C") from pg_class t join pg_attribute a on a.attrelid=t.oid
				where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace) and a.attnum>0 and not a.attisdropped
				  and has_column_privilege('%s',t.oid,a.attnum,'SELECT')""";
		assertThat(text(columns.formatted("gym_member_list"))).isEqualTo("center_members.center_id,center_members.id,center_members.member_id,"
				+ "center_members.status,member_snapshots.birth_date,member_snapshots.center_id,member_snapshots.center_member_id,"
				+ "member_snapshots.name,member_snapshots.phone,member_snapshots.snapshot_no,members.birth_date,members.id,members.name,members.phone");
		assertThat(text(columns.formatted("gym_class_list"))).isEqualTo("bookings.center_id,bookings.class_id,bookings.status,"
				+ "center_settings.book_before_min,center_settings.cancel_before_min,center_settings.center_id,center_settings.open_before_min,center_settings.remind_before_min,center_settings.wait_capacity,"
				+ "class_templates.capacity,class_templates.center_id,class_templates.class_type_id,class_templates.description,class_templates.duration_minutes,class_templates.id,"
				+ "class_templates.instructor_name,class_templates.is_visible,class_templates.name,class_templates.title,class_templates.wait_capacity,"
				+ "class_types.center_id,class_types.created_at,class_types.id,class_types.name,classes.booking_closes_at,"
				+ "classes.cancel_closes_at,classes.cancelled_at,classes.capacity,classes.center_id,classes.class_type_id,classes.description,"
				+ "classes.ends_at,classes.id,classes.instructor_name,classes.is_visible,classes.opens_at,classes.remind_at,classes.starts_at,"
				+ "classes.title,classes.wait_capacity");
		assertThat(count("""
				select count(*) from pg_class t,unnest(array['gym_member_list','gym_class_list']) r
				where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and (has_any_column_privilege(r,t.oid,'INSERT,UPDATE') or has_table_privilege(r,t.oid,'DELETE,TRUNCATE'))""")).isZero();
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('list_class_types','query_center_members',
				  'list_center_classes','reading_center','center_reader','business_access','app_business_actor')"""))
			.isEqualTo("app_business_actor:gym_auth:true:true:false:false business_access:gym_auth:true:true:false:false "
					+ "center_reader:gym_auth:true:true:false:false list_center_classes:gym_class_list:true:true:true:false "
					+ "list_class_types:gym_class_list:true:true:true:false query_center_members:gym_member_list:true:true:true:false "
					+ "reading_center:gym_auth:true:true:false:false");
		assertThat(count("""
				select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.center_members'::regclass,
				  'app.members'::regclass,'app.member_snapshots'::regclass,'app.class_types'::regclass,'app.classes'::regclass,
				  'app.bookings'::regclass)""")).isEqualTo(6);

		Gym gym = newGym("행 정책");
		Gym far = newGym("행 정책 밖");
		for (Gym g : List.of(gym, far)) {
			registered(g);
			Member cut = registered(g);
			UUID lesson = newClass(g, Duration.ofDays(1), 3, 0);
			Member booked = registered(g);
			bookOk(booked, lesson, holdPass(g, booked));
			ok(business(g.admin(), g.center(), "admin_disconnect", map("centerMemberId", cut.centerMemberId()), UUID.randomUUID()));
		}
		Admin reader = coach(gym.center(), "member_read");
		Admin scheduler = coach(gym.center(), "schedule_read");
		String people = "select (select count(*) from app.center_members)||','||(select count(*) from app.members)||','"
				+ "||(select count(*) from app.member_snapshots)";
		String schedule = "select (select count(*) from app.class_types)||','||(select count(*) from app.classes)||','"
				+ "||(select count(*) from app.bookings)";
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			// 직원은 다른 센터를 고른 것처럼 꾸며도 자기 센터만 본다. 연결이 끝난 회원의 현재 행은 보이지 않는다.
			for (UUID chosen : new UUID[] { null, far.center() }) {
				for (Admin staff : List.of(gym.admin(), reader)) {
					as(db, staff, "gym_member_list", chosen);
					assertThat(read(db, people)).isEqualTo("3,2,1");
				}
				for (Admin staff : List.of(gym.admin(), scheduler)) {
					as(db, staff, "gym_class_list", chosen);
					assertThat(read(db, schedule)).isEqualTo("1,1,1");
				}
				as(db, scheduler, "gym_member_list", chosen);
				assertThat(read(db, people)).isEqualTo("0,0,0");
				as(db, reader, "gym_class_list", chosen);
				assertThat(read(db, schedule)).isEqualTo("0,0,0");
			}
			as(db, app, "gym_member_list", null);
			assertThat(read(db, people)).isEqualTo("0,0,0");
			as(db, app, "gym_member_list", gym.center());
			assertThat(read(db, people)).isEqualTo("3,2,1");
			as(db, app, "gym_class_list", gym.center());
			assertThat(read(db, schedule)).isEqualTo("1,1,1");
			db.rollback();
		}
		try (Connection db = appConnection()) {
			for (String table : List.of("center_members", "members", "member_snapshots", "class_types", "classes", "bookings")) {
				assertThatThrownBy(() -> read(db, "select count(*) from app." + table))
					.isInstanceOfSatisfying(SQLException.class, e -> assertThat(e.getSQLState()).isEqualTo("42501"));
			}
		}
	}

	// ---------------------------------------------------------------- 규모

	private static final Pattern SCAN = Pattern.compile("(Scan[^\\n]* on (?:app\\.)?(center_members|members|member_snapshots|class_types|classes|bookings)\\b"
			+ "[^\\n]*|Bitmap Index Scan on [^\\n]*)loops=(\\d+)");

	/** 함수 안의 실행 계획을 auto_explain으로 받아 업무 표를 읽는 노드가 몇 번씩 돌았는지 본다. */
	static List<String> scans(Admin viewer, String function) throws Exception {
		StringBuilder plans = new StringBuilder();
		try (Connection db = deployConnection(); Statement s = db.createStatement()) {
			db.setAutoCommit(false);
			s.execute("load 'auto_explain'");
			s.execute("set auto_explain.log_min_duration=0");
			s.execute("set auto_explain.log_analyze=on");
			s.execute("set auto_explain.log_nested_statements=on");
			s.execute("set auto_explain.log_level=notice");
			as(db, viewer, "gym_app", null);
			s.clearWarnings();
			s.executeQuery("select length((" + function + ")::text)").close();
			for (SQLWarning w = s.getWarnings(); w != null; w = w.getNextWarning()) {
				plans.append(w.getMessage()).append('\n');
			}
			db.rollback();
		}
		List<String> out = new ArrayList<>();
		Matcher found = SCAN.matcher(plans);
		while (found.find()) {
			assertThat(Integer.parseInt(found.group(3))).as(plans.toString()).isLessThanOrEqualTo(2);
			out.add(found.group().replaceAll("\\s*\\(cost.*loops", " loops"));
		}
		assertThat(out).as(plans.toString()).isNotEmpty();
		return out;
	}

	/** 회원 2,000명, 한 달 수업 500개, 예약 5,000건. 다른 센터에도 같은 양이 있다. */
	@Test
	void aBusyCenterIsReadWithoutPerRowQueries() throws Exception {
		Gym gym = newGym("규모");
		Gym far = newGym("규모 밖");
		for (Gym g : List.of(gym, far)) {
			Member m = registered(g);
			holdPass(g, m);
			sql("""
					with m as (insert into app.center_members(center_id,status,approved_at,withdrawn_at)
					    select ?,'withdrawn',now(),now() from generate_series(1,1999) returning id,center_id)
					insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
					  select m.center_id,m.id,'회원 '||n,'010'||lpad((dense_rank() over (order by m.id))::text,8,'0'),'2000-01-01','female',now(),'withdrawal',n
					    from m,generate_series(1,2) n""", g.center());
			sql("""
					insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
					    hold_days_limit,hold_days_left,hold_count_limit,holds_left)
					  select m.center_id,m.id,p.issued_by,p.name,'count',p.starts_on,p.ends_on,5,5,0,0,0,0
					    from app.center_members m join app.passes p on p.center_id=m.center_id where m.center_id=? and p.center_member_id<>m.id""",
					g.center());
			sql("""
					insert into app.classes(center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,wait_capacity,
					    opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
					  select ?,?,'수업 '||n,'설명','강사',s,s+interval '50 minutes',20,5,s-interval '7 days',s-interval '1 hour',s-interval '2 hours',
					    s-interval '1 hour',true
					  from (select n,?::timestamptz+n*interval '1 hour' s from generate_series(1,500) n) z""", g.center(), g.classType(),
					odt(clock.base()));
			// 수업마다 서로 다른 회원 10명의 확정 예약을 둔다.
			sql("""
					insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
					  select l.center_id,m.id,l.id,p.id,'confirmed',now(),'member'
					  from (select *,row_number() over (order by starts_at) r from app.classes where center_id=?) l
					  join (select id,center_id,row_number() over (order by id) r from app.center_members where center_id=?) m on (m.r-1)/10=(l.r-1)%200
					  join app.passes p on p.center_id=m.center_id and p.center_member_id=m.id""", g.center(), g.center());
		}
		for (String table : List.of("center_members", "member_snapshots", "members", "classes", "bookings", "class_types")) {
			sql("analyze app." + table);
		}
		LocalDate from = today();
		LocalDate until = from.plusDays(31);
		Admin worker = coach(gym.center(), "member_read", "schedule_read");
		Map<String, List<Long>> millis = new LinkedHashMap<>();
		for (Admin viewer : List.of(gym.admin(), worker, app, gym.admin(), worker, app)) {
			assertThat(timed(millis, "Y1 전체", () -> members(viewer.token(), gym.center(), "{}")).size()).isEqualTo(2_000);
			assertThat(timed(millis, "Y1 번호", () -> members(viewer.token(), gym.center(), "{\"phoneDigits\":\"0100000199\"}")).size())
				.isEqualTo(10);
			JsonNode classes = timed(millis, "Y2 한 달", () -> lessons(viewer.token(), gym.center(), span(from, until))).path("classes");
			assertThat(classes.size()).isEqualTo(500);
			assertThat(classes.valueStream().mapToInt(row -> row.path("confirmedCount").asInt()).sum()).isEqualTo(5_000);
		}
		String at = "'" + clock.base() + "','" + gym.center() + "'";
		List<String> y1 = scans(gym.admin(), "select private.query_center_members(" + at + ",'회원','010',null)");
		List<String> y2 = scans(gym.admin(), "select private.list_center_classes(" + at + ",'" + from + "','" + until + "',null)");
		System.out.println("V28 규모 측정(HTTP ms): " + millis + "\nY1 계획 " + y1 + "\nY2 계획 " + y2);
		assertThat(millis.values()).allSatisfy(times -> assertThat(times).allMatch(ms -> ms < 3_000));
	}

	private JsonNode timed(Map<String, List<Long>> millis, String label, Call call) throws Exception {
		long from = System.nanoTime();
		Reply reply = call.run();
		millis.computeIfAbsent(label, key -> new ArrayList<>()).add((System.nanoTime() - from) / 1_000_000);
		return data(reply);
	}

}
