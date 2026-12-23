package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V33. 등록 회원 2,000명 센터의 게시, 공지 1,000건의 목록, 알림 5,000건 회원의 30과 09.
 * 대상이 표의 절반이면 전체를 읽는 계획이 더 싸므로, 다른 센터의 공지와 다른 회원의 알림을 각각 9배 넣는다.
 * 시간은 기록만 하고, 다른 센터·회원의 행을 지나지 않는지는 읽은 행 수로 판정한다.
 */
class NoticeScaleIntegrationTest extends NoticeSupport {

	private static final int MEMBERS = 2000;

	private static final int NOTICES = 1000;

	private static final int INBOX_ROWS = 5000;

	private static long scanned(ResultSet rs) throws Exception {
		rs.next();
		return rs.getLong(1);
	}

	/** gym_app으로 부른 호출 하나가 표에서 읽은 행 수. 되돌린다. */
	private long cost(Admin who, String table, String query) throws Exception {
		try (Connection db = deployConnection(); Statement s = db.createStatement()) {
			db.setAutoCommit(false);
			CenterBasicReadsIntegrationTest.as(db, who, "gym_app", null);
			s.execute(query);
			s.execute("reset role");
			try (ResultSet rs = s.executeQuery("select coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0) from pg_stat_xact_user_tables "
					+ "where relid='app." + table + "'::regclass")) {
				return scanned(rs);
			}
			finally {
				db.rollback();
			}
		}
	}

	private interface Work {

		void run() throws Exception;

	}

	/** 다섯 번 가운데 값(ms). 첫 번은 준비로 버린다. */
	private static long millis(Work work) throws Exception {
		long[] out = new long[5];
		work.run();
		for (int i = 0; i < out.length; i++) {
			long start = System.nanoTime();
			work.run();
			out[i] = (System.nanoTime() - start) / 1_000_000;
		}
		java.util.Arrays.sort(out);
		return out[2];
	}

	private void crowd(UUID c) throws Exception {
		String[] phones = Stream.generate(() -> normalized(newPhone())).limit(MEMBERS).toArray(String[]::new);
		try (Connection db = deployConnection()) {
			exec(db, """
					with u as (insert into private.accounts(kind,phone) select 'member',unnest(?::text[]) returning id,phone),
					  n as (insert into app.members(auth_user_id,name,birth_date,gender,phone)
					    select id,'공지 규모','2000-01-01','female',phone from u returning id)
					insert into app.center_members(center_id,member_id,status,approved_at,sort_order) select ?,id,'active',now(),1 from n""",
					db.createArrayOf("text", phones), c);
		}
	}

	@Test
	void largeCentersAndInboxesReadOnlyTheirOwnRows() throws Exception {
		Gym gym = newGym("공지 규모");
		Gym far = newGym("공지 규모 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID n = idOf(m);
		Member x = registered(far);
		try {
			crowd(c);
			crowd(far.center());
			for (Gym g : List.of(gym, far)) {
				sql("insert into app.announcements(center_id,admin_id,title,body,is_pinned,published_at) select ?,?,'규모 '||i,repeat('본문',2500),i%50=0,"
						+ "now()-make_interval(mins=>i) from generate_series(1,?) i", g.center(), g.admin().adminId(), g == gym ? NOTICES : 9 * NOTICES);
			}
			sql("insert into app.notifications(member_id,center_id,kind,event_key,title,body,announcement_id) "
					+ "select k.member_id,a.center_id,'announcement','규모:'||a.id,'새 공지',a.title,a.id from app.center_members k "
					+ "cross join (select * from app.announcements where center_id=? limit 20) a where k.center_id=? and k.member_id<>?", far.center(),
					far.center(), idOf(x));
			for (UUID who : List.of(n, idOf(x))) {
				sql("insert into app.notifications(member_id,center_id,kind,event_key,title,body,announcement_id,created_at) "
						+ "select ?,a.center_id,'announcement','규모:'||a.id||':'||k,'새 공지',a.title,a.id,now()-make_interval(secs=>k) "
						+ "from (select * from app.announcements where center_id=? limit ?) a,generate_series(1,5) k", who,
						who.equals(n) ? c : far.center(), INBOX_ROWS / 5);
			}
			for (String table : List.of("announcements", "notifications", "center_members", "members")) {
				sql("analyze app." + table);
			}
			Admin member = new Admin(UUID.fromString(text("select auth_user_id::text from app.members where id=?", n)), UUID.fromString(text(
					"select s.id::text from private.auth_sessions s join app.members m on m.auth_user_id=s.account_id where m.id=? limit 1", n)), null, null);
			String t = "'" + clock.base() + "'";
			String at = t + ",'" + c + "'";
			assertThat(count("select count(*) from app.notifications where member_id=?", n)).isGreaterThan(INBOX_ROWS);

			long list = cost(gym.admin(), "announcements", "select private.list_center_announcements(" + at + ")");
			long mine = cost(member, "announcements", "select private.list_announcements(" + at + ")");
			String some = text("select id::text from app.announcements where center_id=? order by published_at limit 1", c);
			long one = cost(member, "announcements", "select private.get_announcement(" + at + ",'" + some + "')");
			long badge = cost(member, "notifications", "select private.list_my_centers(" + t + ")");
			long all = cost(member, "notifications", "select private.mark_all_read(" + at + ",gen_random_uuid())");
			String f = text("select id::text from app.notifications where member_id=? order by created_at limit 1", n);
			long single = cost(member, "notifications", "select private.mark_read(" + at + ",'" + f + "',gen_random_uuid())");
			long sent = cost(gym.admin(), "center_members", "select private.call_command(" + t + ",'publish_announcement',gen_random_uuid(),'" + c
					+ "','{\"title\":\"규모\",\"body\":\"본문\",\"is_pinned\":false}')");
			System.out.printf("V33 읽은 행: 관리자 목록 %d, 회원 목록 %d, 상세 %d, 09 알림 %d, 30 %d, 29 %d, 게시 회원 %d%n", list, mine, one, badge, all,
					single, sent);
			// 100은 권한 확인과 계획을 세울 때 색인 끝값을 확인하는 여유다. 다른 센터나 회원의 행을 지나면 두 배가 된다.
			assertThat(list).isBetween((long) NOTICES, NOTICES + 100L);
			assertThat(mine).isBetween((long) NOTICES, NOTICES + 100L);
			assertThat(one).isLessThanOrEqualTo(100);
			assertThat(badge).isLessThanOrEqualTo(INBOX_ROWS + 100L);
			assertThat(all).isBetween((long) INBOX_ROWS, 2L * INBOX_ROWS + 200);
			assertThat(single).isLessThanOrEqualTo(100);
			assertThat(sent).isLessThanOrEqualTo(2L * MEMBERS + 200);

			JsonNode rows = data(notices(m.token(), c));
			assertThat(rows.size()).isEqualTo(NOTICES);
			assertThat(data(adminNotices(gym.admin(), c))).isEqualTo(rows);
			long publishing = millis(() -> ok(publish(gym.admin(), c, "규모 게시", "본문", false)));
			long listing = millis(() -> ok(notices(m.token(), c)));
			long unreadBadge = millis(() -> ok(myCenters(m.token())));
			sql("update app.notifications set read_at=null where member_id=?", n);
			long start = System.nanoTime();
			ok(readAll(m.token(), c, UUID.randomUUID()));
			long reading = (System.nanoTime() - start) / 1_000_000;
			long readBadge = millis(() -> ok(myCenters(m.token())));
			assertThat(find(data(myCenters(m.token())).path("active"), "centerId", c).path("hasUnread").asBoolean()).isFalse();
			assertThat(count("select count(*) from app.notifications where member_id=? and read_at is null", idOf(x))).isGreaterThanOrEqualTo(INBOX_ROWS);
			System.out.printf("V33 HTTP: 회원 2천 명 게시 %dms, 공지 1천 건 목록 %dms, 미읽음 5천 건 09 %dms, 30 %dms, 모두 읽은 뒤 09 %dms%n", publishing,
					listing, unreadBadge, reading, readBadge);
			assertThat(count("select count(*) from app.notifications where center_id=? and title='새 공지' and body='규모 게시'", c))
				.isEqualTo(6L * (MEMBERS + 1));
			// 게시가 센터 잠금을 쥐는 시간은 거래 전체다. 넉넉한 상한으로만 본다.
			assertThat(publishing).isLessThan(2000);
		}
		finally {
			clear(gym, far);
		}
	}

	/** V38. 공지 1만 건 센터의 26을 지운 공지 조건이 없던 V33 본문과 같은 접속에서 견준다. 바꾼 함수는 되돌린다. */
	@Test
	void hidingDeletedNoticesDoesNotSlowTheList() throws Exception {
		Gym gym = newGym("공지 1만");
		UUID c = gym.center();
		Member m = registered(gym);
		try {
			sql("insert into app.announcements(center_id,admin_id,title,body,is_pinned,published_at) select ?,?,'규모 '||i,repeat('본문',2500),i%50=0,"
					+ "now()-make_interval(mins=>i) from generate_series(1,10000) i", c, gym.admin().adminId());
			sql("analyze app.announcements");
			String t = "'" + clock.base() + "','" + c + "'";
			assertThat(cost(gym.admin(), "announcements", "select private.list_center_announcements(" + t + ")")).isBetween(10000L, 10100L);
			long[] taken = new long[2];
			try (Connection db = deployConnection(); Statement s = db.createStatement()) {
				db.setAutoCommit(false);
				CenterBasicReadsIntegrationTest.as(db, gym.admin(), "gym_app", null);
				String list = "select private.list_center_announcements(" + t + ")::text";
				Work read = () -> {
					try (ResultSet rs = s.executeQuery(list)) {
						assertThat(rs.next()).isTrue();
					}
				};
				taken[0] = millis(read);
				s.execute("reset role");
				String source;
				try (ResultSet rs = s.executeQuery("select pg_get_functiondef('private.list_center_announcements(timestamptz,uuid)'::regprocedure)")) {
					rs.next();
					source = rs.getString(1);
				}
				assertThat(source).contains(" and a.deleted_at is null");
				s.execute(source.replace(" and a.deleted_at is null", ""));
				s.execute("set local role gym_app");
				taken[1] = millis(read);
				db.rollback();
			}
			long http = millis(() -> ok(notices(m.token(), c)));
			System.out.printf("V38 공지 1만 건 목록: 지금 %dms, V33 본문 %dms, 회원 HTTP %dms%n", taken[0], taken[1], http);
			assertThat(taken[0]).isLessThanOrEqualTo(taken[1] * 3 / 2 + 20);
			assertThat(data(notices(m.token(), c)).size()).isEqualTo(10000);
		}
		finally {
			clear(gym);
		}
	}

	private static void clear(Gym... gyms) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			for (Gym g : gyms) {
				exec(db, "delete from app.notifications where center_id=? and kind='announcement'", g.center());
				exec(db, "delete from app.announcements where center_id=?", g.center());
				exec(db, "create temp table filled on commit drop as select u.id,u.auth_user_id from app.center_members k join app.members u "
						+ "on u.id=k.member_id where k.center_id=? and u.name='공지 규모'", g.center());
				exec(db, "delete from app.center_members where member_id in (select id from filled)");
				exec(db, "delete from app.members where id in (select id from filled)");
				exec(db, "delete from private.accounts where id in (select auth_user_id from filled)");
				exec(db, "drop table filled");
			}
			db.commit();
		}
		for (String table : List.of("announcements", "notifications", "center_members", "members")) {
			sql("analyze app." + table);
		}
	}

}
