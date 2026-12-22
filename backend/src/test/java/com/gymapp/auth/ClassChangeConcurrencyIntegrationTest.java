package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;


/** V31 수업 변경의 경합과 규모. 순서를 정한 겹침, 순서 없는 혼합, 큰 수업의 폐강·정원 확대를 본다. */
class ClassChangeConcurrencyIntegrationTest extends CenterSuspensionSupport {

	private Instant threeDays() {
		return kst(today().plusDays(3), 10, 0);
	}

	private Reply cancelClass(Admin actor, UUID c, UUID lesson) throws Exception {
		return business(actor, c, "cancel_class", map("classId", lesson), UUID.randomUUID());
	}

	private Reply seats(Admin actor, UUID c, UUID lesson, int capacity, int wait) throws Exception {
		return business(actor, c, "change_capacity", map("classId", lesson, "capacity", capacity, "waitCapacity", wait),
				UUID.randomUUID());
	}

	private Reply edit(Admin actor, UUID c, UUID lesson, String key, Object value) throws Exception {
		return business(actor, c, "update_class", map("classId", lesson, key, value), UUID.randomUUID());
	}

	/** 폐강된 수업에는 유효 예약이 없고, 차감마다 복구가 한 번이며, 회원마다 폐강 알림이 많아야 한 건이다. */
	private static void assertClosedOnce(UUID center, UUID lesson) throws Exception {
		assertThat(count("select count(*) from app.classes where id=? and cancelled_at is not null", lesson)).isOne();
		assertThat(count("select count(*) from app.bookings where class_id=? and status in ('confirmed','waiting')", lesson)).isZero();
		assertThat(count("""
				select count(*) from app.bookings b where b.class_id=?
				  and (select count(*) from app.pass_ledger g where g.booking_id=b.id and g.kind='debit')
				   <> (select count(*) from app.pass_ledger g where g.booking_id=b.id and g.kind='refund')""", lesson)).isZero();
		assertThat(count("select count(*) from (select member_id from app.notifications where class_id=? and kind='class_cancelled' "
				+ "group by member_id having count(*)>1) z", lesson)).isZero();
		assertThat(count("select count(*) from app.passes where center_id=? and remaining_uses>total_uses", center)).isZero();
		assertHoldInvariants(center);
	}

	// ---------------------------------------------------------------- 두 요청의 순서

	@ParameterizedTest
	@CsvSource({ "book,true", "book,false", "wait,true", "wait,false", "memberCancel,true", "memberCancel,false", "waitCancel,true",
			"waitCancel,false", "proxy,true", "proxy,false", "proxyCancel,true", "proxyCancel,false", "revoke,true", "revoke,false",
			"leave,true", "leave,false", "disconnect,true", "disconnect,false", "withdraw,true", "withdraw,false", "capacity,true",
			"capacity,false", "title,true", "title,false", "twin,true", "twin,false" })
	void cancellingAndAnotherChangeAreSerialized(String how, boolean cancelFirst) throws Exception {
		Line v = line("폐강 경합 " + how, threeDays());
		Gym gym = v.gym();
		UUID c = gym.center();
		UUID lesson = v.lesson();
		Member x = registered(gym);
		UUID pass = newPass(gym, x, 3, null);
		if (how.equals("book")) {
			ok(seats(gym.admin(), c, lesson, 4, 5));
		}
		if (how.equals("withdraw")) {
			ok(passwordCheck(v.n().token(), PASSWORD));
		}
		UUID r = UUID.randomUUID();
		Call other = switch (how) {
			case "book" -> () -> book(x.token(), lesson, pass, r);
			case "wait" -> () -> joinWaitlist(x.token(), lesson, pass, r);
			case "memberCancel" -> () -> cancelBooking(v.n().token(), v.booking(), r);
			case "waitCancel" -> () -> cancelWait(v.w1().token(), v.b1(), r);
			case "proxy" -> () -> adminBook(gym.admin(), c, x.centerMemberId(), lesson, pass, r);
			case "proxyCancel" -> () -> business(gym.admin(), c, "admin_cancel_booking",
					cancelInput(c, v.n().centerMemberId(), v.booking()), r);
			case "revoke" -> () -> revokePass(gym.admin(), c, v.pass(), r);
			case "leave" -> () -> leave(v.n().token(), c, r);
			case "disconnect" -> () -> business(gym.admin(), c, "admin_disconnect", map("centerMemberId", v.n().centerMemberId()), r);
			case "withdraw" -> () -> withdraw(v.n().token());
			case "capacity" -> () -> seats(gym.admin(), c, lesson, 3, 5);
			case "title" -> () -> edit(gym.admin(), c, lesson, "title", "경합");
			default -> () -> cancelClass(gym.admin(), c, lesson);
		};
		Call closing = () -> cancelClass(gym.admin(), c, lesson);
		List<Reply> replies = cancelFirst ? inOrder(c, closing, other) : inOrder(c, other, closing);
		Reply reply = replies.get(cancelFirst ? 1 : 0);
		Reply done = replies.get(cancelFirst ? 0 : 1);
		if (how.equals("twin")) {
			ok(replies.get(0));
			closed(replies.get(1));
		}
		else {
			ok(done);
			boolean independent = List.of("revoke", "leave", "disconnect", "withdraw").contains(how);
			if (cancelFirst && !independent) {
				assertThat(reply.status()).as(reply.body().toString()).isBetween(400, 499);
			}
			else {
				assertThat(reply.status()).as(String.valueOf(reply.body())).isEqualTo(200);
			}
		}
		assertClosedOnce(c, lesson);
		assertThat(remaining(v.pass())).isEqualTo(10);
		assertThat(remaining(v.p1()) + "," + remaining(v.p2()) + "," + remaining(pass)).isEqualTo("3,3,3");
	}

	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void attendanceAndCancellationAreSerialized(boolean cancelFirst) throws Exception {
		Gym gym = newGym("폐강과 출석");
		UUID c = gym.center();
		Instant s = clock.base().plusSeconds(5);
		UUID lesson = newClassAt(gym, s, s.plusSeconds(3000), 2, 0, true);
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		UUID b = UUID.fromString(data(adminBook(gym.admin(), c, m.centerMemberId(), lesson, pass, UUID.randomUUID()))
			.path("bookingId").asString());
		clock.advance(Duration.ofSeconds(6));
		Call closing = () -> cancelClass(gym.admin(), c, lesson);
		Call mark = () -> business(gym.admin(), c, "set_attendance", map("bookingId", b, "attendance", "absent"), UUID.randomUUID());
		List<Reply> replies = cancelFirst ? inOrder(c, closing, mark) : inOrder(c, mark, closing);
		ok(replies.get(0));
		if (cancelFirst) {
			closed(replies.get(1));
		}
		else {
			ok(replies.get(1));
		}
		assertThat(text("select coalesce(attendance,'-') from app.bookings where id=?", b)).isEqualTo(cancelFirst ? "-" : "absent");
		assertThat(remaining(pass)).isEqualTo(3);
		assertClosedOnce(c, lesson);
	}

	/** 앱 관리자의 폐강은 읽은 인원이 그대로일 때만 된다. 정원 확대로 확정 수가 바뀌면 다시 읽어야 한다. */
	@Test
	void promotionBeforeTheAppAdminCancelsMakesTheOldCountsStale() throws Exception {
		Line v = line("폐강 대조", threeDays());
		UUID c = v.gym().center();
		Call closing = () -> business(app, c, "cancel_class", map("classId", v.lesson(), "expectedConfirmedCount", 1,
				"expectedWaitingCount", 2, "reason", WHY), UUID.randomUUID());
		List<Reply> replies = inOrder(c, () -> seats(v.gym().admin(), c, v.lesson(), 2, 5), closing);
		ok(replies.get(0));
		closed(replies.get(1));
		assertFirstPromotedOnce(v);
		assertHoldInvariants(c);
	}

	@Test
	void theSameRequestSentTogetherRunsOnce() throws Exception {
		Line v = line("폐강 중복", threeDays());
		UUID c = v.gym().center();
		UUID r = UUID.randomUUID();
		for (Reply reply : concurrently(4, i -> () -> business(v.gym().admin(), c, "cancel_class", map("classId", v.lesson()), r))) {
			ok(reply);
		}
		assertThat(count("select count(*) from private.center_actions where target_id=? and operation='cancel_class'", v.lesson())).isOne();
		assertThat(notifications(c, "class_cancelled")).isEqualTo(3);
		assertClosedOnce(c, v.lesson());
	}

	// ---------------------------------------------------------------- 순서를 정하지 않은 혼합

	/** 42와 43은 서로 다른 열을 고치므로 어느 순서로 겹쳐도 둘 다 남는다. */
	@Test
	void editsAndCapacityChangesDoNotOverwriteEachOther() throws Exception {
		Line v = line("수정과 정원", threeDays());
		Gym gym = v.gym();
		UUID c = gym.center();
		for (int round = 0; round < rounds(5); round++) {
			String title = "제목 " + round;
			int seats = 3 + round;
			for (Reply reply : concurrently(3, i -> () -> i == 0 ? edit(gym.admin(), c, v.lesson(), "title", title)
					: i == 1 ? edit(app, c, v.lesson(), "instructorName", title) : seats(gym.admin(), c, v.lesson(), seats, 5))) {
				ok(reply);
			}
			assertThat(text("select title||'/'||instructor_name||'/'||capacity from app.classes where id=?", v.lesson()))
				.isEqualTo(title + "/" + title + "/" + seats);
		}
		assertThat(notifications(c, "promoted")).isEqualTo(2);
		assertInvariants(c);
	}

	/** 폐강과 나머지 업무를 한꺼번에 부른다. 교착·시간 초과(5xx) 없이 끝나고 횟수가 모두 돌아와야 한다. */
	@Test
	void mixedCallsNeverLoseOrDoubleAnyUse() throws Exception {
		for (int round = 0; round < rounds(10); round++) {
			Line v = line("혼합 폐강", threeDays());
			Gym gym = v.gym();
			UUID c = gym.center();
			Member x = registered(gym);
			UUID pass = newPass(gym, x, 3, null);
			Member y = registered(gym);
			UUID spare = newPass(gym, y, 3, null);
			UUID proxied = UUID.fromString(data(adminBook(gym.admin(), c, y.centerMemberId(), v.lesson(), spare, UUID.randomUUID()))
				.path("bookingId").asString());
			ok(passwordCheck(v.w2().token(), PASSWORD));
			Map<String, Object> proxyCancel = cancelInput(c, y.centerMemberId(), proxied);
			List<Call> calls = new ArrayList<>(List.of(() -> cancelClass(gym.admin(), c, v.lesson()),
					() -> business(app, c, "cancel_class", map("classId", v.lesson(), "expectedConfirmedCount", 2,
							"expectedWaitingCount", 2, "reason", WHY), UUID.randomUUID()),
					() -> cancelBooking(v.n().token(), v.booking(), UUID.randomUUID()),
					() -> joinWaitlist(x.token(), v.lesson(), pass, UUID.randomUUID()),
					() -> adminBook(gym.admin(), c, x.centerMemberId(), v.lesson(), pass, UUID.randomUUID()),
					() -> business(gym.admin(), c, "admin_cancel_booking", proxyCancel, UUID.randomUUID()),
					() -> revokePass(gym.admin(), c, v.p1(), UUID.randomUUID()), () -> leave(v.w1().token(), c, UUID.randomUUID()),
					() -> withdraw(v.w2().token()), () -> seats(gym.admin(), c, v.lesson(), 5, 5),
					() -> edit(gym.admin(), c, v.lesson(), "title", "혼합")));
			java.util.Collections.shuffle(calls, new java.util.Random(round));
			for (Reply reply : concurrently(calls.size(), calls::get)) {
				assertThat(reply.status()).as(String.valueOf(reply.body())).isLessThan(500);
			}
			assertClosedOnce(c, v.lesson());
			assertThat(List.of(remaining(v.pass()), remaining(v.p1()), remaining(v.p2()), remaining(pass), remaining(spare)))
				.containsExactly(10, 3, 3, 3, 3);
			assertThat(count("select count(*) from private.center_actions where target_id=? and operation='cancel_class'", v.lesson()))
				.isOne();
		}
	}

	// ---------------------------------------------------------------- 규모

	/** 확정 100명과 대기 50명. 회원·권·원장을 SQL로 넣되 원장 합이 맞게 넣는다. */
	private UUID fullClass(Gym g) throws Exception {
		UUID lesson = newClassAt(g, threeDays(), threeDays().plusSeconds(3000), 100, 50, true);
		sql("""
				with n as (select i,gen_random_uuid() a,gen_random_uuid() m,gen_random_uuid() cm,gen_random_uuid() p,gen_random_uuid() b,
				    ('8210'||lpad((floor(random()*90000000)::bigint+i)::text,8,'0')) phone from generate_series(1,150) i),
				acc as (insert into private.accounts(id,kind,phone) select a,'member',phone from n returning id),
				mem as (insert into app.members(id,auth_user_id,phone,name,birth_date,gender)
				  select m,a,phone,'규모 회원','2000-01-01','female' from n join acc on acc.id=n.a returning id),
				cen as (insert into app.center_members(id,center_id,member_id,status,approved_at,sort_order)
				  select cm,?::uuid,m,'active',now(),1 from n join mem on mem.id=n.m returning id),
				pas as (insert into app.passes(id,center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
				    hold_days_limit,hold_days_left,hold_count_limit,holds_left)
				  select p,?::uuid,cm,?::uuid,'규모','count',?::date,?::date+60,5,case when i<=100 then 4 else 5 end,0,0,0,0
				  from n join cen on cen.id=n.cm returning id),
				typ as (insert into app.pass_class_types(center_id,pass_id,class_type_id) select ?::uuid,id,?::uuid from pas returning pass_id),
				boo as (insert into app.bookings(id,center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via,wait_no,waited_at)
				  select b,?::uuid,cm,?::uuid,p,case when i<=100 then 'confirmed' else 'waiting' end,case when i<=100 then now() end,
				    case when i<=100 then 'member' end,case when i>100 then i-100 end,case when i>100 then now() end
				  from n join typ on typ.pass_id=n.p returning id)
				insert into app.pass_ledger(center_id,pass_id,booking_id,entry_no,kind,total_delta,uses_delta,cancels_delta,hold_days_delta,
				    holds_delta,new_end,actor_kind,admin_id,reason_code)
				  select ?::uuid,p,null,1,'issue',5,5,0,0,0,?::date+60,'admin',?::uuid,'issue' from n
				  union all select ?::uuid,p,b,2,'debit',0,-1,0,0,0,null,'member',null,'debit' from n join boo on boo.id=n.b where i<=100""",
				g.center(), g.center(), g.admin().adminId(), today(), today(), g.center(), g.classType(), g.center(), lesson, g.center(),
				today(), g.admin().adminId(), g.center());
		return lesson;
	}

	/** 다른 수업의 예약 3만 건. 회원 연결이 없는 권이라 다른 업무에는 영향이 없다. */
	private void noise(Gym g) throws Exception {
		sql("""
				insert into app.center_members(center_id,status,approved_at,withdrawn_at)
				  select ?,'withdrawn',now(),now() from generate_series(1,20)""", g.center());
		sql("""
				insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,hold_days_limit,hold_days_left,
				    hold_count_limit,holds_left)
				  select center_id,id,?,'소음','unlimited',?::date-90,?::date+90,0,0,0,0 from app.center_members
				  where center_id=? and status='withdrawn'""", g.admin().adminId(), today(), today(), g.center());
		sql("""
				insert into app.classes(center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,wait_capacity,
				    opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
				  select ?,?,'소음','','',s,s+interval '50 minutes',20,5,s-interval '7 days',s-interval '1 hour',s-interval '2 hours',
				    s-interval '1 hour',true from (select ?::timestamptz+n*interval '1 hour' s from generate_series(1,750) n) z""",
				g.center(), g.classType(), odt(threeDays()));
		sql("""
				insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
				  select l.center_id,p.center_member_id,l.id,p.id,'confirmed',now(),'member'
				  from app.classes l join app.passes p on p.center_id=l.center_id and p.name='소음' where l.center_id=? and l.title='소음'""",
				g.center());
	}

	/** 되돌리는 거래 안에서 한 번 부르고, 그 거래가 예약·수업·권·원장 표에서 읽은 행 수를 돌려준다. */
	private long rowsRead(Gym g, String op, Map<String, Object> args) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			CenterBasicReadsIntegrationTest.as(db, g.admin(), "gym_app", null);
			CenterBasicReadsIntegrationTest.read(db, "select private.call_command('" + clock.base() + "','" + op + "',gen_random_uuid(),'"
					+ g.center() + "','" + objectMapper.writeValueAsString(args) + "')::text");
			exec(db, "reset role");
			String read = CenterBasicReadsIntegrationTest.read(db, "select sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0))::text "
					+ "from pg_stat_xact_user_tables where relid in ('app.bookings'::regclass,'app.classes'::regclass,"
					+ "'app.passes'::regclass,'app.pass_ledger'::regclass,'app.center_members'::regclass)");
			db.rollback();
			return Long.parseLong(read);
		}
	}

	private static void analyze() throws Exception {
		for (String table : List.of("classes", "bookings", "passes", "pass_ledger", "center_members", "booking_events", "notifications")) {
			sql("analyze app." + table);
		}
	}

	@Test
	void aFullClassIsClosedOrEnlargedWithoutReadingOtherClasses() throws Exception {
		Gym gym = newGym("폐강 규모");
		Gym twin = newGym("정원 규모");
		UUID lesson = fullClass(gym);
		UUID wide = fullClass(twin);
		Map<String, Object> bigger = Map.of("class_id", wide, "capacity", 150, "wait_capacity", 50);
		analyze();
		long close = rowsRead(gym, "cancel_class", Map.of("class_id", lesson));
		long grow = rowsRead(twin, "change_capacity", bigger);
		try {
			noise(gym);
			noise(twin);
			analyze();
			long closeLater = rowsRead(gym, "cancel_class", Map.of("class_id", lesson));
			long growLater = rowsRead(twin, "change_capacity", bigger);
			long from = System.nanoTime();
			ok(cancelClass(gym.admin(), gym.center(), lesson));
			long closing = (System.nanoTime() - from) / 1_000_000;
			from = System.nanoTime();
			ok(seats(twin.admin(), twin.center(), wide, 150, 50));
			long growing = (System.nanoTime() - from) / 1_000_000;
			System.out.printf("V31 규모 폐강(확정 100·대기 50) %d ms, 읽은 행 %d → %d / 정원 확대(승격 50) %d ms, 읽은 행 %d → %d%n", closing, close,
					closeLater, growing, grow, growLater);
			assertThat(closeLater).isLessThan(close * 2 + 1_000);
			assertThat(growLater).isLessThan(grow * 2 + 1_000);
			assertThat(closing).isLessThan(5_000);
			assertThat(growing).isLessThan(5_000);
			assertClosedOnce(gym.center(), lesson);
			assertThat(notifications(gym.center(), "class_cancelled")).isEqualTo(150);
			assertThat(count("select count(*) from app.passes where center_id=? and name='규모' and remaining_uses<>5", gym.center())).isZero();
			assertThat(count("select count(*) from app.bookings where class_id=? and status='confirmed'", wide)).isEqualTo(150);
			assertThat(count("select count(*) from app.passes where center_id=? and name='규모' and remaining_uses<>4", twin.center())).isZero();
			assertHoldInvariants(twin.center());
		}
		finally {
			for (Gym g : List.of(gym, twin)) {
				sql("delete from app.bookings b using app.classes l where l.id=b.class_id and l.center_id=? and l.title='소음'", g.center());
				sql("delete from app.classes where center_id=? and title='소음'", g.center());
				sql("delete from app.passes where center_id=? and name='소음'", g.center());
				sql("delete from app.center_members where center_id=? and status='withdrawn'", g.center());
			}
			analyze();
		}
	}

}
