package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

/**
 * V37. 발송 대기 10만 건에서 고르기·점유·끝내기·보관 정리와, 회원 2,000명 공지에 발송 대기 생성이 더하는 시간.
 * 시간은 기록하고 넉넉한 상한만 본다. 표 전체를 훑지 않는지는 읽은 행 수로 판정한다.
 */
class PushScaleIntegrationTest extends PushSupport {

	private static final int ROWS = 100_000;

	private static final int MEMBERS = 2000;

	private interface Work {

		void run(Statement s) throws Exception;

	}

	private static double millis(Work work, Statement s) throws Exception {
		long start = System.nanoTime();
		work.run(s);
		return (System.nanoTime() - start) / 10_000 / 100.0;
	}

	/** 한 거래에서 24를 읽은 행 수. 되돌린다. */
	private long read(String query) throws Exception {
		try (Connection db = deployConnection(); Statement s = db.createStatement()) {
			db.setAutoCommit(false);
			s.execute("set local role gym_app");
			s.execute(query);
			s.execute("reset role");
			try (ResultSet rs = s.executeQuery("select coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0) from pg_stat_xact_user_tables "
					+ "where relid='app.push_outbox'::regclass")) {
				rs.next();
				return rs.getLong(1);
			}
			finally {
				db.rollback();
			}
		}
	}

	private void crowd(UUID c, String name, int devices) throws Exception {
		String[] phones = Stream.generate(() -> normalized(newPhone())).limit(MEMBERS).toArray(String[]::new);
		try (Connection db = deployConnection()) {
			exec(db, """
					with u as (insert into private.accounts(kind,phone) select 'member',unnest(?::text[]) returning id,phone),
					  n as (insert into app.members(auth_user_id,name,birth_date,gender,phone)
					    select id,?,'2000-01-01','female',phone from u returning id,auth_user_id),
					  k as (insert into app.center_members(center_id,member_id,status,approved_at,sort_order) select ?,id,'active',now(),1 from n
					    returning member_id),
					  s as (insert into private.auth_sessions(account_id,audience,last_active_at,expires_at)
					    select n.auth_user_id,'member_app',now(),now()+interval '30 days' from n,generate_series(1,?) returning id,account_id)
					insert into app.push_devices(member_id,session_id,token,platform,registered_at)
					  select n.id,s.id,'ExponentPushToken['||s.id||']','ios',now() from s join n on n.auth_user_id=s.account_id
					  where (select count(*) from k)>0""", db.createArrayOf("text", phones), name, c, devices);
		}
	}

	@Test
	void hundredThousandRowsAreClaimedAndCleanedWithoutScanningTheTable() throws Exception {
		Gym gym = newGym("푸시 규모");
		UUID c = gym.center();
		String name = "푸시규모" + UUID.randomUUID().toString().substring(0, 6);
		try {
			crowd(c, name, 1);
			// 회원 2,000명에게 알림 50건씩. 40일 전 1만 건은 보관 기간이 지났다. 90%는 이미 보냈다.
			sql("alter table app.notifications disable trigger notifications_create_push");
			try {
				sql("insert into app.notifications(member_id,center_id,kind,event_key,title,body,created_at) select m.id,?,'disconnected','규모:'||i,"
						+ "'제목','본문',now()-case when i<=5 then interval '40 days' else make_interval(mins=>i) end from app.members m,"
						+ "generate_series(1,50) i where m.name=?", c, name);
			}
			finally {
				sql("alter table app.notifications enable trigger notifications_create_push");
			}
			sql("insert into app.push_outbox(member_id,notification_id,device_id,status,attempts,approved_attempt,available_at) "
					+ "select n.member_id,n.id,d.id,case when n.event_key in ('규모:46','규모:47','규모:48','규모:49','규모:50') then 'pending' else 'sent' end,"
					+ "0,null,now()-interval '1 minute' from app.notifications n join app.push_devices d on d.member_id=n.member_id where n.center_id=? "
					+ "and n.event_key like '규모:%'", c);
			for (String table : new String[] { "push_outbox", "notifications", "push_devices", "members", "center_members" }) {
				sql("analyze app." + table);
			}
			assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=?", c))
				.isEqualTo(ROWS);

			assertThat(read("select * from private.due_push(now(),100)")).isLessThanOrEqualTo(200);
			String one = this.database.queryForObject("select private.due_push(now(),1)::text", String.class);
			assertThat(read("select * from private.claim_push(now(),'" + one + "',60)")).isLessThanOrEqualTo(10);
			assertThat(read("select private.close_push(now(),false,1000)")).isLessThanOrEqualTo(10);
			assertThat(read("select * from private.claim_receipts(now(),1000)")).isLessThanOrEqualTo(10);
			try (Connection db = this.database.getDataSource().getConnection(); Statement s = db.createStatement()) {
				double due = millis(x -> x.execute("select * from private.due_push(now(),100)"), s);
				double claim = millis(x -> {
					try (Connection other = this.database.getDataSource().getConnection(); Statement y = other.createStatement();
							ResultSet rs = x.executeQuery("select * from private.due_push(now(),100)")) {
						while (rs.next()) y.execute("select * from private.claim_push(now(),'" + rs.getString(1) + "',60)");
					}
				}, s);
				double prepare = millis(x -> {
					try (Connection other = deployConnection(); Statement ids = other.createStatement(); ResultSet rs = ids.executeQuery(
							"select id from app.push_outbox where status='sending' limit 100")) {
						while (rs.next()) x.execute("select * from private.prepare_push(now(),'" + rs.getString(1) + "',1)");
					}
				}, s);
				assertThat(count("select count(*) from app.push_outbox where status='sending' and approved_attempt=1")).isEqualTo(100);
				double closing = millis(x -> x.execute("select private.close_push(now(),true,10000)"), s);
				int[] calls = new int[1];
				double prune = millis(x -> {
					int deleted;
					do {
						try (ResultSet rs = x.executeQuery("select private.prune_notifications(now())")) {
							rs.next();
							deleted = rs.getInt(1);
						}
						// 한 번에 5,000건까지만 지운다.
						assertThat(deleted).isLessThanOrEqualTo(5000);
						calls[0]++;
					}
					while (deleted > 0);
				}, s);
				assertThat(calls[0]).isGreaterThanOrEqualTo(3);
				System.out.printf("V37 발송 대기 10만 건: 100건 고르기 %.1fms, 점유 100건 %.1fms, 준비 100건 %.1fms, 9,900건 끝내기 %.1fms, 30일 지난 알림 1만 건과 "
						+ "발송 대기 정리 %.1fms%n", due, claim, prepare, closing, prune);
				assertThat(due).isLessThan(500);
				assertThat(claim).isLessThan(5000);
				assertThat(prune).isLessThan(30_000);
			}
			assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=?", c))
				.isEqualTo(ROWS - 10_000);
			assertThat(count("select count(*) from app.push_outbox where status='pending'")).isZero();
		}
		finally {
			clear(c, name);
		}
	}

	@Test
	void publishingToTwoThousandMembersWithPhonesStaysClose() throws Exception {
		Gym gym = newGym("푸시 게시 규모");
		UUID c = gym.center();
		String name = "게시규모" + UUID.randomUUID().toString().substring(0, 6);
		try {
			crowd(c, name, 1);
			for (String table : new String[] { "push_devices", "members", "center_members" }) sql("analyze app." + table);
			String publish = "select private.call_command('" + this.clock.base() + "','publish_announcement',gen_random_uuid(),'" + c
					+ "','{\"title\":\"제목\",\"body\":\"본문\",\"is_pinned\":false}')";
			// 0은 V36과 같은 길(트리거 없음), 1은 발송 꺼짐, 2는 켜짐이다.
			double[][] took = new double[3][6];
			try (Connection db = deployConnection(); Statement s = db.createStatement()) {
				db.setAutoCommit(false);
				for (int i = 0; i < 6; i++) {
					for (int on = 0; on < 3; on++) {
						if (on == 0) s.execute("alter table app.notifications disable trigger notifications_create_push");
						CenterBasicReadsIntegrationTest.as(db, gym.admin(), "gym_app", null);
						s.execute("select set_config('gym.push_enabled','" + (on == 2) + "',true)");
						took[on][i] = millis(x -> x.execute(publish), s);
						s.execute("reset role");
						assertThat(CenterBasicReadsIntegrationTest.read(db, "select count(*) from app.push_outbox q join app.notifications n "
								+ "on n.id=q.notification_id where n.center_id='" + c + "'")).isEqualTo(on == 2 ? String.valueOf(MEMBERS) : "0");
						db.rollback();
					}
				}
			}
			for (double[] t : took) java.util.Arrays.sort(t, 1, 6);
			System.out.printf("V37 회원 2,000명 게시: V36과 같은 길 %.1fms, 발송 꺼짐 %.1fms, 휴대폰 2,000대 발송 켜짐 %.1fms%n", took[0][3], took[1][3],
					took[2][3]);
			assertThat(took[2][3]).isLessThan(2000);
		}
		finally {
			clear(c, name);
		}
	}

	/**
	 * 밀린 만료 세션의 정리. 시간 대신 23을 잠그는 함수를 부른 횟수로 판정한다. 후보 행마다 다시 부르면 시간이 건수의 제곱으로 는다.
	 * 한 번에 5,000개까지만 지워 기기를 오래 쥐지 않고, 이어 부르면 남지 않는다. 모두 한 거래에서 하고 되돌린다.
	 */
	@Test
	void expiredSessionBacklogIsLockedOncePerCallAndDrains() throws Exception {
		UUID member = idOf(registered(newGym("만료 규모")));
		try (Connection db = deployConnection(); Statement s = db.createStatement()) {
			db.setAutoCommit(false);
			exec(db, """
					with s as (insert into private.auth_sessions(account_id,audience,last_active_at,expires_at)
					  select m.auth_user_id,'member_app',now()-interval '31 days',now()-make_interval(secs=>i) from app.members m,
					    generate_series(1,5500) i where m.id=? returning id)
					insert into app.push_devices(member_id,session_id,token,platform,registered_at)
					  select ?,id,'ExponentPushToken['||id||']','ios',now() from s""", member, member);
			s.execute("set local track_functions='all'");
			String expired = "select count(*) from private.auth_sessions where expires_at<=now()";
			int before = Integer.parseInt(CenterBasicReadsIntegrationTest.read(db, expired));
			String prune = "select private.prune_auth(now(),604800)";
			s.execute("set local role gym_app");
			String first = CenterBasicReadsIntegrationTest.read(db, prune);
			s.execute("reset role");
			assertThat(CenterBasicReadsIntegrationTest.read(db, "select calls from pg_stat_xact_user_functions where funcname='free_push_sessions'"))
				.as("정리 한 번에 잠금 함수를 부른 횟수").isEqualTo("1");
			assertThat(first).isEqualTo("5000");
			assertThat(CenterBasicReadsIntegrationTest.read(db, expired)).isEqualTo(String.valueOf(before - 5000));
			s.execute("set local role gym_app");
			for (int i = 0; i < 1 + before / 5000; i++) CenterBasicReadsIntegrationTest.read(db, prune);
			s.execute("reset role");
			assertThat(CenterBasicReadsIntegrationTest.read(db, expired)).isEqualTo("0");
			assertThat(CenterBasicReadsIntegrationTest.read(db, "select count(*) from app.push_devices where member_id='" + member + "'")).isEqualTo("0");
			db.rollback();
		}
	}

	private static void clear(UUID c, String name) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "delete from app.notifications where center_id=? and kind in ('disconnected','announcement')", c);
			exec(db, "delete from app.announcements where center_id=?", c);
			exec(db, "create temp table filled on commit drop as select id,auth_user_id from app.members where name=?", name);
			exec(db, "delete from app.push_devices where member_id in (select id from filled)");
			exec(db, "delete from app.center_members where member_id in (select id from filled)");
			exec(db, "delete from app.members where id in (select id from filled)");
			exec(db, "delete from private.accounts where id in (select auth_user_id from filled)");
			db.commit();
		}
		for (String table : new String[] { "push_outbox", "notifications", "push_devices", "members", "center_members" }) sql("analyze app." + table);
	}

}
