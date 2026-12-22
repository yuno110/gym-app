package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V30. 수업 명단(X6)과 회원 상세(X5)의 비용이 DB에 쌓인 예약 수를 따라 늘지 않는지 본다.
 * 시간은 흔들리므로 재지 않고, 호출 한 번이 읽은 예약 행 수와 권한 판정 함수의 실행 횟수로 판정한다.
 */
class RosterScaleIntegrationTest extends CenterSuspensionSupport {

	/** 호출 하나가 읽은 예약 행과 권한 판정 횟수. */
	record Cost(long bookings, long checks) {
	}

	@Test
	void rosterAndMemberDetailDoNotGrowWithStoredBookings() throws Exception {
		Gym gym = newGym("명단 규모");
		Gym far = newGym("명단 규모 밖");
		try {
			Map<String, Admin> viewers = new LinkedHashMap<>();
			viewers.put("최고 관리자", gym.admin());
			viewers.put("앱 관리자", app);
			viewers.put("명단 코치", coach(gym.center(), "schedule_read", "roster_read"));
			viewers.put("예약 관리 코치", coach(gym.center(), "schedule_read", "roster_read", "member_read", "booking_manage"));

			fill(gym, 0, 1);
			fill(far, 0, 1);
			UUID full = UUID.fromString(text("select min(class_id::text) from app.bookings where center_id=?", gym.center()));
			UUID busy = UUID.fromString(text("select min(center_member_id::text) from app.bookings where class_id=?", full));
			Map<String, Cost> before = measure(viewers, gym, full, busy);
			fill(gym, 1, 5);
			fill(far, 1, 5);
			Map<String, Cost> after = measure(viewers, gym, full, busy);
			System.out.println("V30 예약 2천 건 " + before + "\nV30 예약 1만 2천 건 " + after);

			long own = count("select count(*) from app.bookings where center_member_id=?", busy);
			assertThat(own).isEqualTo(300);
			after.forEach((call, cost) -> {
				// 판정은 표와 정책마다 한 번씩이라 19~39번으로 정해져 있다. 행마다 하면 20명 명단에서도 60번을 넘는다.
				assertThat(cost.checks()).as(call).isPositive().isLessThanOrEqualTo(60);
				// 한 예약은 목록·대조값·행 정책에서 몇 번 읽힐 뿐이다. 표를 한 번이라도 훑으면 1만 2천을 넘는다.
				// 1,000은 계획을 세울 때 색인 끝값을 확인하며 읽는 행의 여유다(보통 0~20).
				long rows = call.contains("20명") ? 20 : call.contains("300건") ? own : 1;
				assertThat(cost.bookings()).as(call).isPositive().isLessThanOrEqualTo(rows * 10 + 1_000);
			});

			JsonNode list = data(call("GET", adminBase(gym.center()) + "/classes/" + full + "/roster", gym.admin().token(), null)).path("confirmed");
			JsonNode detail = data(call("GET", adminBase(gym.center()) + "/members/" + busy, gym.admin().token(), null)).path("bookings");
			assertThat(list.size()).isEqualTo(20);
			assertThat(detail.size()).isEqualTo(300);
			// 한 번에 계산한 대조값이 예약마다 제자리에 붙는다.
			assertThat(list.valueStream().map(row -> row.path("cancelReview").asString()).distinct().count()).isEqualTo(20);
			assertThat(detail.valueStream().map(row -> row.path("cancelReview").asString()).distinct().count()).isEqualTo(300);
			JsonNode mine = list.valueStream().filter(row -> row.path("centerMemberId").asString().equals(busy.toString())).findFirst().orElseThrow();
			assertThat(find(detail, "bookingId", UUID.fromString(mine.path("bookingId").asString())).path("cancelReview"))
				.isEqualTo(mine.path("cancelReview"));
		}
		finally {
			clear(gym, far);
		}
	}

	/** 명단 소유자에게 열리는 행은 명단 조회와 예약 관리가 따로 정한다. 기대값은 정책을 거치지 않고 구한다. */
	@Test
	void rosterOwnerSeesOnlyRowsOfEachPermission() throws Exception {
		Gym gym = newGym("명단 행");
		Gym far = newGym("명단 행 밖");
		for (Gym g : List.of(gym, far)) {
			Member n = registered(g);
			Member w = registered(g);
			Member left = registered(g);
			registered(g);
			UUID lesson = newClass(g, Duration.ofHours(5), 1, 3);
			bookOk(n, lesson, holdPass(g, n));
			waitOk(w, lesson, holdPass(g, w));
			UUID other = newClass(g, Duration.ofHours(8), 3, 3);
			ok(cancelBooking(left.token(), bookOk(left, other, holdPass(g, left)), UUID.randomUUID()));
			ok(leave(left.token(), g.center(), UUID.randomUUID()));
		}
		String c = "center_id='" + gym.center() + "'";
		String booked = " and exists(select 1 from app.bookings b where b.center_member_id=x.id and b.status in ('confirmed','waiting'))";
		Map<String, String> rosterRows = Map.of("bookings", c + " and status in ('confirmed','waiting')", "center_members", c + booked,
				"members", "id in (select x.member_id from app.center_members x where status='active' and " + c + booked + ")", "passes", "false",
				"member_snapshots", "false", "classes", c);
		Map<String, String> manageRows = Map.of("bookings", c + " and status='confirmed'", "center_members", "false", "members", "false", "passes",
				c + " and exists(select 1 from app.bookings b where b.pass_id=x.id and b.status='confirmed')", "member_snapshots", "false",
				"classes", c);
		Map<String, String> both = new LinkedHashMap<>(rosterRows);
		both.put("passes", manageRows.get("passes"));
		Map<String, String> none = new LinkedHashMap<>(rosterRows);
		none.replaceAll((table, rows) -> "false");
		assertRows(coach(gym.center(), "schedule_read", "roster_read"), null, rosterRows);
		assertRows(coach(gym.center(), "member_read", "booking_manage"), null, manageRows);
		assertRows(coach(gym.center(), "schedule_read", "member_read", "pass_read"), null, none);
		assertRows(gym.admin(), null, both);
		assertRows(gym.admin(), far.center(), both);
		assertRows(app, gym.center(), both);
		assertRows(app, null, none);
		// 예약 여러 건의 대조값 함수는 X5 소유자만 부른다.
		assertThat(text("""
				select string_agg(pg_get_function_identity_arguments(p.oid)||'|'||p.proowner::regrole||'|'||(select string_agg(a.grantee::regrole::text,',' order by a.grantee::regrole::text)
				    from aclexplode(p.proacl) a),';') from pg_proc p where p.pronamespace='private'::regnamespace and p.proname='booking_review'"""))
			.isEqualTo("t timestamp with time zone, c uuid, ids uuid[]|gym_roster_read|gym_admin_read,gym_roster_read");
	}

	private void assertRows(Admin who, UUID chosen, Map<String, String> expected) throws Exception {
		for (var e : expected.entrySet()) {
			// 배포 계정은 정책을 거치지 않는다. id 열이 없는 사본은 회원 ID로 비교한다.
			String id = e.getKey().equals("member_snapshots") ? "center_member_id" : "id";
			String rows = "select coalesce(string_agg(x." + id + "::text,',' order by x." + id + "),'') from app." + e.getKey() + " x";
			String wanted = text(rows + " where " + e.getValue());
			try (Connection db = deployConnection()) {
				db.setAutoCommit(false);
				CenterBasicReadsIntegrationTest.as(db, who, "gym_roster_read", chosen);
				assertThat(CenterBasicReadsIntegrationTest.read(db, rows)).as(e.getKey()).isEqualTo(wanted);
				db.rollback();
			}
		}
	}

	private Map<String, Cost> measure(Map<String, Admin> viewers, Gym gym, UUID full, UUID busy) throws Exception {
		// 방금 처음 예약한 회원. 그 예약은 표의 끝에 있어서, 색인을 쓰지 않으면 쌓인 예약을 모두 지나야 찾는다.
		Member last = registered(gym);
		UUID one = last.centerMemberId();
		UUID small = newClass(gym, Duration.ofHours(30), 5, 3);
		bookOk(last, small, holdPass(gym, last));
		analyze();
		Map<String, Cost> out = new LinkedHashMap<>();
		for (var who : viewers.entrySet()) {
			out.put(who.getKey() + " X6 1명", cost(who.getValue(), "get_class_roster", gym.center(), small));
			out.put(who.getKey() + " X6 20명", cost(who.getValue(), "get_class_roster", gym.center(), full));
			if (!who.getKey().equals("명단 코치")) {
				out.put(who.getKey() + " X5 1건", cost(who.getValue(), "get_center_member", gym.center(), one));
				out.put(who.getKey() + " X5 300건", cost(who.getValue(), "get_center_member", gym.center(), busy));
			}
		}
		return out;
	}

	Cost cost(Admin who, String function, UUID center, UUID target) throws Exception {
		try (Connection db = deployConnection(); Statement s = db.createStatement()) {
			db.setAutoCommit(false);
			s.execute("set local track_functions='all'");
			CenterBasicReadsIntegrationTest.as(db, who, "gym_app", null);
			s.executeQuery("select private." + function + "('" + clock.base() + "','" + center + "','" + target + "')").close();
			s.execute("reset role");
			try (ResultSet rs = s.executeQuery("""
					select (select coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0) from pg_stat_xact_user_tables where relid='app.bookings'::regclass),
					       (select coalesce(sum(calls),0) from pg_stat_xact_user_functions
					         where schemaname='private' and funcname in ('business_access','reading_center','app_business_reader'))""")) {
				rs.next();
				return new Cost(rs.getLong(1), rs.getLong(2));
			}
			finally {
				db.rollback();
			}
		}
	}

	static void analyze() throws Exception {
		for (String table : List.of("classes", "bookings", "passes", "center_members", "member_snapshots", "members", "join_requests")) {
			sql("analyze app." + table);
		}
	}

	/** 하루에 수업 50개·확정 1,000건. 회원 20명은 등록 중과 탈퇴가 반씩이다. 첫날을 넣을 때만 회원과 권을 만든다. */
	void fill(Gym g, int fromDay, int days) throws Exception {
		if (fromDay == 0) {
			String[] phones = Stream.generate(() -> normalized(newPhone())).limit(10).toArray(String[]::new);
			try (Connection db = deployConnection()) {
				exec(db, """
						with u as (insert into private.accounts(kind,phone) select 'member',unnest(?::text[]) returning id,phone),
						  n as (insert into app.members(auth_user_id,name,birth_date,gender,phone)
						    select id,'규모 회원','2000-01-01','female',phone from u returning id)
						insert into app.center_members(center_id,member_id,status,approved_at,sort_order) select ?,id,'active',now(),1 from n""",
						db.createArrayOf("text", phones), g.center());
			}
			sql("insert into app.center_members(center_id,status,approved_at,withdrawn_at) select ?,'withdrawn',now(),now() from generate_series(1,10)",
					g.center());
			sql("""
					insert into app.member_snapshots(center_id,center_member_id,name,phone,birth_date,gender,captured_at,reason,snapshot_no)
					  select center_id,id,'규모 사본','821000000000','2000-01-01','female',now(),'withdrawal',1
					    from app.center_members where center_id=? and status='withdrawn'""", g.center());
			sql("""
					insert into app.passes(center_id,center_member_id,issued_by,name,kind,starts_on,ends_on,total_uses,remaining_uses,
					    hold_days_limit,hold_days_left,hold_count_limit,holds_left)
					  select m.center_id,m.id,?,'규모','count',current_date-40,current_date+40,5000,5000,0,0,0,0 from app.center_members m
					   where m.center_id=? and not exists(select 1 from app.passes p where p.center_member_id=m.id)""",
					g.admin().adminId(), g.center());
		}
		sql("""
				insert into app.classes(center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,capacity,wait_capacity,
				    opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
				  select ?,?,'규모','설명','강사',s,s+interval '50 minutes',20,5,s-interval '7 days',s-interval '1 hour',s-interval '2 hours',
				    s-interval '1 hour',true
				  from (select ?::timestamptz-d*interval '1 day'+n*interval '20 minutes' s from generate_series(1,50) n,generate_series(?,?) d) z""",
				g.center(), g.classType(), odt(kst(today(), 0, 0)), fromDay, fromDay + days - 1);
		sql("""
				insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,confirmed_at,confirmed_via)
				  select l.center_id,p.center_member_id,l.id,p.id,'confirmed',now(),'member'
				  from app.classes l join app.passes p on p.center_id=l.center_id and p.name='규모' where l.center_id=? and l.title='규모'
				    and not exists(select 1 from app.bookings b where b.class_id=l.id)""", g.center());
	}

	/** 다른 시험이 같은 DB를 쓰므로 fill이 넣은 자료를 모두 지운다. */
	static void clear(Gym... gyms) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			for (Gym g : gyms) {
				exec(db, """
						create temp table filled on commit drop as select m.id,m.member_id,u.auth_user_id
						  from app.passes p join app.center_members m on m.id=p.center_member_id left join app.members u on u.id=m.member_id
						 where p.center_id=? and p.name='규모'""", g.center());
				exec(db, "delete from app.bookings where center_member_id in (select id from filled)");
				exec(db, "delete from app.classes where center_id=? and title='규모'", g.center());
				exec(db, "delete from app.member_snapshots where center_member_id in (select id from filled)");
				exec(db, "delete from app.passes where center_member_id in (select id from filled)");
				exec(db, "delete from app.center_members where id in (select id from filled)");
				exec(db, "delete from app.members where id in (select member_id from filled)");
				exec(db, "delete from private.accounts where id in (select auth_user_id from filled)");
				exec(db, "drop table filled");
			}
			db.commit();
		}
		analyze();
	}

}
