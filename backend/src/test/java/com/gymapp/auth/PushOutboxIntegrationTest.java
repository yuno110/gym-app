package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.Statement;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

/** 알림이 생기는 모든 길에서 같은 거래로 기기마다 한 건씩 발송 대기가 생기는지, 생기지 않아야 할 때 0건인지. */
class PushOutboxIntegrationTest extends PushSupport {

	/** 센터 알림 가운데 그때 받는 회원의 기기 수와 발송 대기 수가 다른 것. */
	private static final String MISMATCH = """
			select count(*) from app.notifications n where n.center_id=? and n.created_at>=?
			  and (select count(*) from app.push_devices d where d.member_id=n.member_id and d.created_at<n.created_at)
			    <>(select count(*) from app.push_outbox q where q.notification_id=n.id and q.member_id=n.member_id)""";

	private int job(Gym gym, String name, OffsetDateTime at) {
		return this.database.queryForObject("select private.call_system_command(?,?,?)", Integer.class, at, name, gym.center());
	}

	private static long outbox(Gym gym) throws Exception {
		return count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=?", gym.center());
	}

	@Test
	void everyKindCreatesOneRowPerDeviceInTheSameTransaction() throws Exception {
		Gym gym = newGym("푸시 생성");
		UUID c = gym.center();
		// 신청할 때부터 휴대폰이 있는 두 회원. 한 명은 두 대다.
		String ta = newMemberToken();
		String tb = newMemberToken();
		Member early = new Member(ta, null);
		OffsetDateTime from = OffsetDateTime.now().minusMinutes(5);
		assertThat(registerDevice(ta, expoToken(), "ios", true, UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(registerDevice(tb, expoToken(), "android", true, UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(reject(gym.admin(), c, join(ta, c), UUID.randomUUID()).status()).isEqualTo(200);
		Member a = registered(gym, early.token());
		Member b = registered(gym, tb);
		phone(anotherLogin(a));
		UUID pa = newPass(gym, a, 9, null);
		UUID pb = newPass(gym, b, 9, null);
		// 예약, 대기 승격, 취소
		UUID first = newClass(gym, Duration.ofDays(2), 1, 3);
		UUID ba = bookOk(a, first, pa);
		waitOk(b, first, pb);
		ok(cancelBooking(a.token(), ba, UUID.randomUUID()));
		// 폐강
		data(business(gym.admin(), c, "cancel_class", map("classId", first), UUID.randomUUID()));
		// 마감으로 끝난 대기와 수업 시작 전 알림
		UUID soon = newClass(gym, Duration.ofHours(3), 1, 3);
		bookOk(a, soon, pa);
		waitOk(b, soon, pb);
		OffsetDateTime later = odt(this.clock.base().plusSeconds(7200));
		assertThat(job(gym, "expire_waits", later)).isEqualTo(1);
		assertThat(job(gym, "remind_classes", later)).isEqualTo(1);
		// 수강권 변경과 대신 홀딩, 만료 예고, 공지
		ok(adjustUses(gym.admin(), c, pa, 1, "추가", UUID.randomUUID()));
		UUID held = passWith(gym, b, "count", 5, null, today(), today().plusDays(60), 30, 2);
		Reply hold = call("POST", adminBase(c) + "/passes/" + held + "/holds", gym.admin().token(),
				map("startsOn", today().plusDays(1).toString(), "requestedEnd", today().plusDays(3).toString(), "requestId", UUID.randomUUID()));
		assertThat(hold.status()).as(hold.body().toString()).isEqualTo(200);
		LocalDate day = LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
		sql("update app.passes set ends_on=? where id=?", day.plusDays(5), pb);
		assertThat(job(gym, "remind_passes", day.atStartOfDay(java.time.ZoneId.of("Asia/Seoul")).toOffsetDateTime())).isEqualTo(1);
		publishOk(gym.admin(), c, "푸시 공지", false);
		// 관리자 해제
		data(business(gym.admin(), c, "admin_disconnect", map("centerMemberId", b.centerMemberId()), UUID.randomUUID()));
		assertThat(text("select string_agg(distinct kind,',' order by kind) from app.notifications where center_id=?", c))
			.isEqualTo(PushPreferenceIntegrationTest.KINDS.stream().sorted().collect(java.util.stream.Collectors.joining(",")));
		assertThat(count(MISMATCH, c, from)).isZero();
		assertThat(outbox(gym)).isEqualTo(count("select count(*) from app.notifications n join app.push_devices d on d.member_id=n.member_id "
				+ "and d.created_at<n.created_at where n.center_id=?", c));
		// 해제한 회원의 일반 알림은 멈추고 해제 요약과 등록 결과는 남는다.
		assertThat(text("select string_agg(distinct n.kind,',' order by n.kind) from app.push_outbox q join app.notifications n on n.id=q.notification_id "
				+ "where n.center_id=? and q.status='pending' and n.member_id=?", c, idOf(b))).isEqualTo("disconnected,registration");
		assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=? "
				+ "and n.member_id=? and q.status='skipped'", c, idOf(b))).isPositive();
		assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=? "
				+ "and n.member_id=? and q.status<>'pending'", c, idOf(a))).isZero();
	}

	@Test
	void switchesSessionsAndMissingDevicesKeepTheHistoryButCreateNothing() throws Exception {
		Gym gym = newGym("푸시 스위치");
		Member a = registered(gym);
		Member none = registered(gym);
		Phone one = phone(a);
		Phone expired = phone(anotherLogin(a));
		sql("update private.auth_sessions set expires_at=now()-interval '1 second' where id=(select session_id from app.push_devices where id=?)",
				expired.device());
		long before = outbox(gym);
		publishOk(gym.admin(), gym.center(), "하나", false);
		assertThat(outbox(gym)).isEqualTo(before + 1);
		assertThat(told(UUID.fromString(text("select id::text from app.announcements where center_id=?", gym.center())), idOf(none))).isOne();
		ok(preferences(a.token(), null, List.of(map("kind", "announcement", "enabled", false)), UUID.randomUUID()));
		publishOk(gym.admin(), gym.center(), "종류 끔", false);
		ok(preferences(a.token(), false, List.of(map("kind", "announcement", "enabled", true)), UUID.randomUUID()));
		publishOk(gym.admin(), gym.center(), "전체 끔", false);
		assertThat(outbox(gym)).isEqualTo(before + 1);
		ok(preferences(a.token(), true, null, UUID.randomUUID()));
		// 다시 켜도 지난 알림은 나가지 않는다. 내역에는 모두 있다.
		tick();
		assertThat(EXPO.messages()).hasSize(1);
		assertThat(ids(inbox(a.token(), gym.center()), "body")).contains("하나", "종류 끔", "전체 끔");
		UUID next = announce(gym, one, "다시 켬");
		assertThat(outbox(gym)).isEqualTo(before + 2);
		assertThat(state(next)).isEqualTo("pending:0:-");
	}

	@Test
	void rollbackRemovesBothAndServersWithDeliveryOffCreateNothing() throws Exception {
		Gym gym = newGym("푸시 되돌림");
		phone(registered(gym));
		String publish = "select private.call_command('" + this.clock.base() + "','publish_announcement',gen_random_uuid(),'" + gym.center()
				+ "','{\"title\":\"제목\",\"body\":\"본문\",\"is_pinned\":false}')";
		long before = outbox(gym);
		for (String on : List.of("true", "false", "")) {
			try (Connection db = deployConnection(); Statement s = db.createStatement()) {
				db.setAutoCommit(false);
				CenterBasicReadsIntegrationTest.as(db, gym.admin(), "gym_app", null);
				s.execute("select set_config('gym.push_enabled','" + on + "',true)");
				s.execute(publish);
				s.execute("reset role");
				assertThat(CenterBasicReadsIntegrationTest.read(db, "select count(*) from app.notifications where kind='announcement' and center_id='"
						+ gym.center() + "'")).isEqualTo("1");
				assertThat(CenterBasicReadsIntegrationTest.read(db, "select count(*) from app.push_outbox q join app.notifications n "
						+ "on n.id=q.notification_id where n.kind='announcement' and n.center_id='" + gym.center() + "'"))
					.isEqualTo(on.equals("true") ? "1" : "0");
				db.rollback();
			}
		}
		assertThat(outbox(gym)).isEqualTo(before);
		assertThat(notifications(gym.center(), "announcement")).isZero();
		// 앱의 연결 풀은 설정과 같은 값을 갖는다.
		assertThat(this.database.queryForObject("select current_setting('gym.push_enabled')", String.class)).isEqualTo("true");
	}

	@Test
	void replacingOrRemovingADeviceDuringPublishNeverFailsTheBusiness() throws Exception {
		Gym gym = newGym("푸시 교체");
		Member m = registered(gym);
		Phone old = phone(m);
		// 기기 교체가 먼저 행을 잡고 있으면 게시가 기다렸다가 사라진 기기를 건너뛴다.
		try (Connection swap = deployConnection()) {
			swap.setAutoCommit(false);
			exec(swap, "delete from app.push_devices where id=?", old.device());
			var publishing = start(() -> publish(gym.admin(), gym.center(), "교체 중", "본문", false));
			awaitLockWaiters(1);
			swap.commit();
			ok(publishing.get());
		}
		assertThat(notifications(gym.center(), "announcement")).isOne();
		assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.center_id=? "
				+ "and n.kind='announcement'", gym.center())).isZero();
		// 게시·교체·해제가 섞여도 오류가 없고 남은 발송 대기는 살아 있는 기기의 것이다.
		for (int round = 0; round < 4; round++) {
			List<Reply> replies = concurrently(4, i -> () -> i % 2 == 0 ? publish(gym.admin(), gym.center(), "경합", "본문", false)
					: registerDevice(m.token(), expoToken(), "ios", true, UUID.randomUUID()));
			assertThat(countStatus(replies, 200)).isEqualTo(4);
		}
		assertThat(count("select count(*) from app.push_outbox q join app.push_devices d on d.id=q.device_id where d.member_id=?", idOf(m)))
			.isEqualTo(count("select count(*) from app.push_outbox where member_id=?", idOf(m)));
	}

	@Test
	void disconnectingStopsWaitingAndClaimedRowsAndReconnectingDoesNotReviveThem() throws Exception {
		Gym gym = newGym("푸시 해제");
		Gym other = newGym("푸시 다른 센터");
		Member m = registered(gym);
		registered(other, m.token());
		Phone p = phone(m);
		UUID waiting = announce(gym, p, "대기");
		UUID claimed = announce(gym, p, "점유");
		UUID elsewhere = announce(other, p, "다른 센터");
		assertThat(call(odt(this.clock.base()), "private.claim_push", claimed, 60)).contains("1");
		assertThat(leave(m.token(), gym.center(), UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(state(waiting)).isEqualTo("skipped:0:-");
		assertThat(state(claimed)).isEqualTo("skipped:1:-");
		assertThat(state(elsewhere)).isEqualTo("pending:0:-");
		assertThat(call(odt(this.clock.base()), "private.prepare_push", claimed, 1)).isEqualTo("[]");
		registered(gym, m.token());
		tick();
		assertThat(state(waiting)).isEqualTo("skipped:0:-");
		// 다른 센터의 공지와 다시 연결한 승인 결과만 나간다.
		assertThat(EXPO.messages()).hasSize(2);
	}

}
