package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import com.gymapp.GymPostgresContainer;

/** V39 8단계 마무리: 확정된 회원 알림 문구, 문장 시간 제한, 요청 본문의 NUL. */
class Stage8FinishIntegrationTest extends CenterSuspensionSupport {

	@Autowired
	private JdbcTemplate jdbc;

	// ---------------------------------------------------------------- 알림 문구

	/** 날짜를 고정해 확정한 예문 그대로인지 본다. 기준 날짜(오늘)는 2027-01-10이다. */
	@Test
	void decidedSentencesAreWrittenExactly() throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "grant gym_command_exec, gym_notify to current_user with set true");
			exec(db, "set local role gym_notify");
			for (String[] row : new String[][] { { " 예약이 확정됐어요.", "1월 14일 (목) 19:00 필라테스 예약이 확정됐어요." },
					{ " 대기가 예약으로 바뀌었어요.", "1월 14일 (목) 19:00 필라테스 대기가 예약으로 바뀌었어요." },
					{ " 예약이 취소됐어요.", "1월 14일 (목) 19:00 필라테스 예약이 취소됐어요." },
					{ " 수업이 있어요.", "1월 14일 (목) 19:00 필라테스 수업이 있어요." } }) {
				assertThat(read(db, "core.class_notice('2027-01-14 19:00','필라테스','" + row[0] + "')")).isEqualTo(row[1]);
				// 긴 이름은 이름만 줄고 날짜와 결과가 남는다.
				assertThat(read(db, "core.class_notice('2027-12-14 19:00',repeat('가',100),'" + row[0] + "')")).hasSize(60)
					.startsWith("12월 14일 (화) 19:00 가가").endsWith("가…" + row[0]);
			}
			// 받침 있음·없음, 숫자와 영문
			for (String[] row : new String[][] { { "10회권", "이", "은" }, { "필라테스", "가", "는" }, { "이용권 10", "이(가)", "은(는)" },
					{ "PT", "이(가)", "은(는)" } }) {
				assertThat(read(db, "core.particle('" + row[0] + "','이','가')")).isEqualTo(row[1]);
				assertThat(read(db, "core.particle('" + row[0] + "','은','는')")).isEqualTo(row[2]);
			}
			for (String[] row : new String[][] { { "2027-03-31", "2027-01-10", "3월 31일" }, { "2028-01-02", "2027-12-30", "2028년 1월 2일" },
					{ "2026-12-31", "2027-01-10", "2026년 12월 31일" }, { "2028-02-01", "2028-01-30", "2월 1일" } }) {
				assertThat(read(db, "core.notice_day('" + row[0] + "','" + row[1] + "')")).isEqualTo(row[2]);
			}

			exec(db, "set local role gym_command_exec");
			String two = "'{\"cancelled\":[1],\"ended_waits\":[1]}'";
			String wait = "'{\"cancelled\":[],\"ended_waits\":[1,2]}'";
			String none = "'{\"cancelled\":[],\"ended_waits\":[]}'";
			String end = "'10회권',' 종료일이 바뀌었어요.','3월 31일 → 4월 5일',";
			for (String[] row : new String[][] { { "'10회권','이 회수됐어요.',null," + two, "10회권이 회수됐어요. 예약 1건 취소, 대기 1건 종료" },
					{ "'10회권','이 회수됐어요.',null," + wait, "10회권이 회수됐어요. 대기 2건 종료" },
					{ "'10회권','이 회수됐어요.',null," + none, "10회권이 회수됐어요." }, { end + none, "10회권 종료일이 바뀌었어요. 3월 31일 → 4월 5일" },
					{ end + two, "10회권 종료일이 바뀌었어요. 3월 31일 → 4월 5일, 예약 1건 취소, 대기 1건 종료" },
					{ "'10회권',' 횟수가 바뀌었어요.','남은 횟수 5회 → 7회',null", "10회권 횟수가 바뀌었어요. 남은 횟수 5회 → 7회" },
					{ "'10회권',' 홀딩이 취소됐어요.','종료일 4월 5일 → 3월 31일'," + none, "10회권 홀딩이 취소됐어요. 종료일 4월 5일 → 3월 31일" } }) {
				assertThat(read(db, "core.pass_notice(" + row[0] + ")")).isEqualTo(row[1]);
			}
			assertThat(read(db, "core.pass_notice(repeat('가',100),' 종료일이 바뀌었어요.','3월 31일 → 4월 5일'," + two + ")")).hasSize(60)
				.endsWith("가… 종료일이 바뀌었어요. 3월 31일 → 4월 5일, 예약 1건 취소, 대기 1건 종료");
			db.rollback();
		}
	}

	private static String read(Connection db, String call) throws Exception {
		return CenterBasicReadsIntegrationTest.read(db, "select " + call);
	}

	/** 실제 업무가 저장하는 제목과 본문. 푸시도 같은 행을 읽는다. */
	@Test
	void eachChangeStoresItsDecidedNotice() throws Exception {
		Gym gym = newGym("마무리 문구");
		UUID c = gym.center();
		Member m = registered(gym);
		Member w = registered(gym);
		LocalDate d = today();
		LocalDate end = d.plusDays(30);
		// 발급 알림의 올해는 시험 시계가 아니라 DB의 오늘이다.
		LocalDate real = LocalDate.now(SEOUL);
		UUID p = named(gym, m, "10회권", "count", d, end);
		assertThat(last(p)).isEqualTo("pass_issued|새 수강권|10회권이 등록됐어요. " + day(d, real) + "~" + day(end, d) + "(10회)");
		UUID free = named(gym, w, "1개월 자유권", "unlimited", d, end);
		assertThat(last(free)).isEqualTo("pass_issued|새 수강권|1개월 자유권이 등록됐어요. " + day(d, real) + "~" + day(end, d) + "(횟수 제한 없음)");
		assertThat(last(named(gym, w, "체험 PT", "count", d, d)))
			.isEqualTo("pass_issued|새 수강권|체험 PT이(가) 등록됐어요. " + day(d, real) + " 하루(10회)");
		assertThat(last(named(gym, w, "가".repeat(100), "count", d, end))).endsWith("(10회)").contains("가…가 등록됐어요. ");

		// 확정 → 대기 → 회원 취소로 승격
		UUID lesson = classOn(gym, d.plusDays(3), 1, 3);
		String when = moment(kst(d.plusDays(3), 10, 0)) + " " + text("select title from app.classes where id=?", lesson);
		UUID b = bookOk(m, lesson, p);
		assertThat(lastOf(b)).isEqualTo("booked|예약 확정|" + fit(when, " 예약이 확정됐어요."));
		UUID waiting = waitOk(w, lesson, free);
		ok(cancelBooking(m.token(), b, UUID.randomUUID()));
		assertThat(lastOf(b)).isEqualTo("booking_cancelled|예약 취소|" + fit(when, " 예약이 취소됐어요."));
		assertThat(lastOf(waiting)).isEqualTo("promoted|대기 예약 확정|" + fit(when, " 대기가 예약으로 바뀌었어요."));

		// 횟수·종료일·홀딩 취소·회수
		ok(adjustUses(gym.admin(), c, p, 2, "조정", UUID.randomUUID()));
		assertThat(last(p)).isEqualTo("pass_changed|수강권 변경|10회권 횟수가 바뀌었어요. 남은 횟수 10회 → 12회");
		ok(changeEnd(gym.admin(), c, p, end.plusDays(5), UUID.randomUUID()));
		assertThat(last(p)).isEqualTo("pass_changed|수강권 변경|10회권 종료일이 바뀌었어요. " + day(end, d) + " → " + day(end.plusDays(5), end));
		UUID hold = holdOk(m, p, d.plusDays(10), d.plusDays(11));
		ok(adminCancelHold(gym.admin(), c, hold, UUID.randomUUID()));
		LocalDate held = end.plusDays(7);
		assertThat(last(p)).isEqualTo(
				"pass_changed|수강권 변경|10회권 홀딩이 취소됐어요. 종료일 " + day(held, d) + " → " + day(end.plusDays(5), held));
		UUID far = classOn(gym, d.plusDays(5), 1, 3);
		UUID near = classOn(gym, d.plusDays(4), 1, 3);
		bookOk(m, far, p);
		bookOk(w, near, free);
		waitOk(m, near, p);
		ok(changeEnd(gym.admin(), c, p, d.plusDays(4), UUID.randomUUID()));
		assertThat(last(p)).isEqualTo("pass_changed|수강권 변경|10회권 종료일이 바뀌었어요. " + day(end.plusDays(5), d) + " → "
				+ day(d.plusDays(4), end.plusDays(5)) + ", 예약 1건 취소");
		ok(revokePass(gym.admin(), c, p, UUID.randomUUID()));
		assertThat(last(p)).isEqualTo("pass_changed|수강권 변경|10회권이 회수됐어요. 대기 1건 종료");
		UUID unused = named(gym, m, "필라테스", "count", d, end);
		ok(revokePass(gym.admin(), c, unused, UUID.randomUUID()));
		assertThat(last(unused)).isEqualTo("pass_changed|수강권 변경|필라테스가 회수됐어요.");
		assertHoldInvariants(c);
	}

	@Test
	void remindersUseTheDecidedSentences() throws Exception {
		Gym gym = newGym("마무리 예고");
		Member m = registered(gym);
		UUID p = newPass(gym, m, 3, null);
		Instant start = clock.base().plus(Duration.ofHours(3));
		UUID b = bookOk(m, newClass(gym, Duration.ofHours(3), 1, 1), p);
		assertThat(job("remind_classes", gym, odt(start.minusSeconds(3600)))).isOne();
		assertThat(lastOf(b)).isEqualTo("class_reminder|수업 시작 전 알림|"
				+ fit(moment(start) + " " + text("select l.title from app.classes l join app.bookings b on b.class_id=l.id where b.id=?", b), " 수업이 있어요."));
		LocalDate day = LocalDate.now(SEOUL);
		UUID open = newPass(gym, m, 3, null);
		sql("update app.passes set starts_on=?,ends_on=? where center_id=?", day, day.plusDays(5), gym.center());
		sql("update app.passes set name='10회권' where id=?", p);
		sql("update app.passes set name='필라테스' where id=?", open);
		assertThat(job("remind_passes", gym, day.atStartOfDay(SEOUL).toOffsetDateTime())).isEqualTo(2);
		assertThat(last(p)).isEqualTo("pass_expiring|수강권 만료 임박|10회권은 " + day(day.plusDays(5), day) + "까지 쓸 수 있어요.");
		assertThat(last(open)).isEqualTo("pass_expiring|수강권 만료 임박|필라테스는 " + day(day.plusDays(5), day) + "까지 쓸 수 있어요.");
	}

	private int job(String name, Gym gym, OffsetDateTime at) {
		return jdbc.queryForObject("select private.call_system_command(?,?,?)", Integer.class, at, name, gym.center());
	}

	private UUID named(Gym gym, Member m, String name, String kind, LocalDate from, LocalDate until) throws Exception {
		Map<String, Object> body = passBody(m.centerMemberId(), kind, "count".equals(kind) ? 10 : null, null, from, until,
				List.of(gym.classType()));
		body.put("name", name);
		body.put("holdDaysLimit", 10);
		body.put("holdCountLimit", 2);
		return UUID.fromString(data(issuePass(gym.admin(), gym.center(), body)).path("passId").asString());
	}

	private static String last(UUID pass) throws Exception {
		return text("select kind||'|'||title||'|'||body from app.notifications where pass_id=? order by created_at desc limit 1", pass);
	}

	private static String lastOf(UUID booking) throws Exception {
		return text("select n.kind||'|'||n.title||'|'||n.body from app.bookings b join app.center_members m on m.id=b.center_member_id "
				+ "join app.notifications n on n.member_id=m.member_id and n.class_id=b.class_id where b.id=? order by n.created_at desc limit 1",
				booking);
	}

	private static String moment(Instant at) {
		return DateTimeFormatter.ofPattern("M월 d일 (E) HH:mm", Locale.KOREAN).format(ZonedDateTime.ofInstant(at, SEOUL));
	}

	private static String day(LocalDate day, LocalDate base) {
		return (day.getYear() == base.getYear() ? "" : day.getYear() + "년 ") + day.getMonthValue() + "월 " + day.getDayOfMonth() + "일";
	}

	private static String fit(String head, String tail) {
		return (head.length() + tail.length() > 60 ? head.substring(0, 59 - tail.length()) + "…" : head) + tail;
	}

	// ---------------------------------------------------------------- 문장 시간 제한

	/** 요청의 문장이 10초를 넘으면 503이고 그 업무는 모두 되돌려진다. 설정은 거래와 함께 사라져 연결에 남지 않는다. */
	@Test
	void aStatementOverTheLimitIsTemporarilyUnavailableAndRollsBack() throws Exception {
		Gym gym = newGym("시간 제한");
		Member m = registered(gym);
		UUID p = newPass(gym, m, 3, null);
		UUID lesson = newClass(gym, Duration.ofHours(5), 1, 1);
		UUID r = UUID.randomUUID();
		sql("create function private.test_slow() returns trigger language plpgsql as $$ begin perform pg_sleep(13); return new; end $$");
		sql("create trigger test_slow before insert on app.notifications for each row when (new.class_id='" + lesson
				+ "') execute function private.test_slow()");
		try {
			long from = System.nanoTime();
			Reply reply = book(m.token(), lesson, p, r);
			Duration took = Duration.ofNanos(System.nanoTime() - from);
			assertFailure(reply, 503, "TEMPORARILY_UNAVAILABLE");
			assertThat(took).isBetween(Duration.ofSeconds(9), Duration.ofSeconds(12));
		}
		finally {
			sql("drop trigger test_slow on app.notifications");
			sql("drop function private.test_slow()");
		}
		assertThat(count("select count(*) from app.bookings where class_id=?", lesson)).isZero();
		assertThat(remaining(p)).isEqualTo(3);
		assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();
		assertThat(jdbc.queryForObject("show statement_timeout", String.class)).isEqualTo("0");
		ok(book(m.token(), lesson, p, r));
		assertInvariants(gym.center());
	}

	// ---------------------------------------------------------------- NUL

	/** NUL이 든 본문은 DB에 보내기 전에 거절한다. PostgreSQL 로그에 입력 일부가 남지 않는다. */
	@Test
	void nulInTheBodyNeverReachesTheDatabase() throws Exception {
		Gym gym = newGym("NUL 본문");
		Member m = registered(gym);
		UUID p = holdPass(gym, m);
		String secret = "s" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
		String bad = secret + "\u0000" + secret;
		Map<String, Object> input = map("passId", p, "delta", 2, "note", bad);
		Map<String, Object> lesson = new LinkedHashMap<>(lessonBody(gym.classType(), bad, kst(today().plusDays(2), 9, 0),
				kst(today().plusDays(2), 10, 0), 1, 1, true));
		assertFailure(createClass(gym.admin(), gym.center(), lesson), 400, "INVALID_INPUT");
		assertFailure(business(gym.admin(), gym.center(), "adjust_uses", input, UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(x8(gym.admin().token(), "adjust_uses", UUID.randomUUID(), gym.center(), input), 400, "INVALID_INPUT");
		assertFailure(post(adminBase(gym.center()) + "/members/query", gym.admin().token(), map("query", bad)), 400, "INVALID_INPUT");
		Reply search = call("GET", "/api/v1/centers?query=" + URLEncoder.encode(bad, StandardCharsets.UTF_8), m.token(), null);
		assertFailure(search, 400, "INVALID_INPUT");
		String logs = GymPostgresContainer.INSTANCE.getLogs();
		assertThat(logs).doesNotContain(secret);
		// 역슬래시와 u0000 글자는 NUL이 아니다.
		ok(adjustUses(gym.admin(), gym.center(), p, 1, "글자 \\u0000 \\\\u0000", UUID.randomUUID()));
		assertThat(text("select note from app.pass_ledger where pass_id=? order by entry_no desc limit 1", p)).isEqualTo("글자 \\u0000 \\\\u0000");
	}

}
