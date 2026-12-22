package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import tools.jackson.databind.JsonNode;

/** V25. 정지·복구와 회원·직원·정기 작업의 경합. 센터 행을 붙잡아 두 호출을 줄 세우고 양쪽 순서를 모두 본다. */
class CenterSuspensionConcurrencyIntegrationTest extends CenterSuspensionSupport {

	private Instant threeDays() {
		return kst(today().plusDays(3), 10, 0);
	}

	/** first가 잠금 줄에 선 것을 확인한 뒤 second를 세우고 놓아 준다. */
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

	private Reply job(UUID c, String name, Instant at) throws Exception {
		try (Connection db = appConnection(); var ps = db.prepareStatement("select private.call_system_command(?,?,?)")) {
			ps.setObject(1, odt(at));
			ps.setString(2, name);
			ps.setObject(3, c);
			ps.execute();
			return new Reply(200, null, null);
		}
	}

	private long consents(UUID c) throws Exception {
		return count("select (select count(*) from app.join_requests where center_id=?)+(select count(*) from "
				+ "app.center_consents where center_id=?)", c, c);
	}

	/** 정지 대 다른 업무. 먼저 센터를 잡은 쪽이 확정된다. */
	@ParameterizedTest
	@CsvSource({ "22,true", "22,false", "24,true", "24,false", "23,true", "23,false", "12,true", "12,false", "34,true",
			"34,false", "06,true", "06,false", "staff,true", "staff,false", "job,true", "job,false" })
	void suspensionAndAnotherChangeAreSerialized(String how, boolean suspendFirst) throws Exception {
		Gym gym = newGym("정지 경합 " + how);
		UUID c = gym.center();
		Instant t0 = clock.base();
		boolean deadline = how.equals("job");
		Line v = line(gym, newMemberToken(), deadline ? t0.plus(Duration.ofHours(3)) : threeDays());
		Instant now = deadline ? t0.plus(Duration.ofHours(1)) : t0;
		if (deadline) {
			moveTo(now);
		}
		Member x = registered(new Gym(c, fresh(gym.admin()), gym.classType()));
		UUID pass = newPass(new Gym(c, fresh(gym.admin()), gym.classType()), x, 3, null);
		UUID room = deadline ? null : newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 1, 2, true);
		String visitor = newMemberToken();
		ensureTerms();
		long records = consents(c);
		if (how.equals("34")) {
			ok(passwordCheck(v.n().token(), PASSWORD));
		}
		UUID r = UUID.randomUUID();
		Call other = switch (how) {
			case "22" -> () -> book(x.token(), room, pass, r);
			case "24" -> () -> joinWaitlist(x.token(), v.lesson(), pass, r);
			case "23" -> () -> cancelBooking(v.n().token(), v.booking(), r);
			case "12" -> () -> leave(v.n().token(), c, r);
			case "34" -> () -> withdraw(v.n().token());
			case "06" -> () -> requestJoin(visitor, c, r);
			case "staff" -> () -> business(gym.admin(), c, "create_class_type", map("name", "경합"), r);
			default -> () -> job(c, "expire_waits", now);
		};
		Call closing = () -> suspend(c, 1);
		List<Reply> replies = suspendFirst ? inOrder(c, closing, other) : inOrder(c, other, closing);
		ok(replies.get(suspendFirst ? 0 : 1));
		assertThat(stateOf(c)).isEqualTo("suspended:2");
		Reply reply = replies.get(suspendFirst ? 1 : 0);
		boolean blocked = suspendFirst && List.of("22", "24", "06", "staff").contains(how);
		if (blocked) {
			closed(reply);
			assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();
		}
		else {
			assertThat(reply.status()).isEqualTo(200);
		}
		switch (how) {
			case "22" -> {
				assertThat(remaining(pass)).isEqualTo(blocked ? 3 : 2);
				assertThat(notifications(c, "booked")).isEqualTo(blocked ? 1 : 2);
			}
			case "24" -> assertThat(count("select count(*) from app.bookings where class_id=? and status='waiting'", v.lesson()))
				.isEqualTo(blocked ? 2 : 3);
			case "06" -> assertThat(consents(c)).isEqualTo(records + (blocked ? 0 : 2));
			case "staff" -> assertThat(count("select count(*) from app.class_types where center_id=? and name='경합'", c))
				.isEqualTo(blocked ? 0 : 1);
			case "job" -> {
				assertThat(closeOf(v.b1()) + closeOf(v.b2())).isEqualTo("expired/deadlineexpired/deadline");
				assertThat(notifications(c, "wait_ended")).isEqualTo(2);
			}
			// 자리를 비우는 세 업무는 어느 순서로도 되고, 정지 뒤에 비면 승격이 없다.
			default -> {
				if (suspendFirst) {
					assertStillWaiting(v);
				}
				else {
					assertFirstPromotedOnce(v);
				}
			}
		}
		assertHoldInvariants(c);
	}

	/** 복구 대 취소·매분 작업·새 예약. 순서와 무관하게 자리마다 한 번만 채워진다. */
	@ParameterizedTest
	@CsvSource({ "23,true", "23,false", "22,true", "22,false", "job,true", "job,false" })
	void resumeAndAnotherChangeAreSerialized(String how, boolean resumeFirst) throws Exception {
		Gym gym = newGym("복구 경합 " + how);
		UUID c = gym.center();
		Instant t0 = clock.base();
		boolean deadline = how.equals("job");
		Line v = line(gym, newMemberToken(), deadline ? t0.plus(Duration.ofHours(3)) : threeDays());
		Member x = registered(gym);
		UUID pass = newPass(gym, x, 3, null);
		ok(suspend(c, 1));
		if (!how.equals("23")) {
			ok(cancelBooking(v.n().token(), v.booking(), UUID.randomUUID()));
		}
		Instant now = deadline ? t0.plus(Duration.ofHours(1)) : t0;
		if (deadline) {
			moveTo(now);
		}
		Call other = switch (how) {
			case "23" -> () -> cancelBooking(v.n().token(), v.booking(), UUID.randomUUID());
			case "22" -> () -> book(x.token(), v.lesson(), pass, UUID.randomUUID());
			default -> () -> job(c, "expire_waits", now);
		};
		Call opening = () -> resume(c, 2);
		List<Reply> replies = resumeFirst ? inOrder(c, opening, other) : inOrder(c, other, opening);
		ok(replies.get(resumeFirst ? 0 : 1));
		assertThat(stateOf(c)).isEqualTo("active:3");
		Reply reply = replies.get(resumeFirst ? 1 : 0);
		if (how.equals("22")) {
			// 복구가 먼저면 대기자가 자리를 받아 만석이고, 예약이 먼저면 아직 정지라 거절이다.
			assertFailure(reply, 409, resumeFirst ? "CLASS_FULL" : "STATE_CHANGED");
			assertThat(remaining(pass)).isEqualTo(3);
		}
		else {
			assertThat(reply.status()).isEqualTo(200);
		}
		if (deadline) {
			assertThat(closeOf(v.b1()) + closeOf(v.b2())).isEqualTo("expired/deadlineexpired/deadline");
			assertThat(notifications(c, "wait_ended")).isEqualTo(2);
			assertThat(notifications(c, "promoted")).isZero();
		}
		else {
			assertFirstPromotedOnce(v);
		}
		assertHoldInvariants(c);
	}

	/** 정지·복구끼리. 같은 버전을 본 두 요청은 하나만 된다. */
	@ParameterizedTest
	@CsvSource({ "suspend,suspend,suspended:2,200,409", "suspend,resume,active:3,200,200", "resume,suspend,suspended:2,409,200" })
	void twoStatusChangesNeverBothUseTheSameVersion(String first, String second, String end, int a, int b) throws Exception {
		UUID c = newGym("상태 경합").center();
		Admin mine = app;
		// 다른 앱 관리자라 계정 잠금이 아니라 센터 잠금에서 만난다.
		UUID account = UUID.randomUUID();
		sql("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", account, "app2." + account.toString().substring(0, 18));
		sql("insert into private.app_admins(account_id,granted_at) values (?,?)", account, odt(clock.base().minusSeconds(1)));
		Admin yours = adminSession(account, null);
		try {
			List<Reply> replies = inOrder(c, () -> move(mine, c, first), () -> move(yours, c, second));
			assertThat(List.of(replies.get(0).status(), replies.get(1).status())).isEqualTo(List.of(a, b));
			for (Reply reply : replies) {
				if (reply.status() == 409) {
					closed(reply);
				}
			}
			assertThat(stateOf(c)).isEqualTo(end);
			assertThat(count("select count(*) from private.center_actions where center_id=? and operation in (?,?)", c, SUSPEND, RESUME))
				.isEqualTo(replies.stream().filter(reply -> reply.status() == 200).count());
		}
		finally {
			sql("delete from private.app_admins where account_id=?", account);
		}
	}

	private Reply move(Admin actor, UUID c, String how) throws Exception {
		boolean suspend = how.equals("suspend");
		return change(actor.token(), c, suspend ? SUSPEND : RESUME, state(suspend ? 1 : 2), UUID.randomUUID());
	}

	@Test
	void theSameRequestSentTogetherRunsOnce() throws Exception {
		Line v = line("복구 중복", threeDays());
		UUID c = v.gym().center();
		ok(suspend(c, 1));
		ok(cancelBooking(v.n().token(), v.booking(), UUID.randomUUID()));
		UUID r = UUID.randomUUID();
		for (Reply reply : concurrently(4, i -> () -> change(app.token(), c, RESUME, state(2), r))) {
			ok(reply);
		}
		assertThat(stateOf(c)).isEqualTo("active:3");
		assertFirstPromotedOnce(v);
		assertThat(count("select count(*) from private.center_actions where center_id=? and operation=?", c, RESUME)).isOne();
	}

	/** 줄 세우지 않고 함께 부른다. 교착이나 잠금 시간 초과 없이 허용된 결과만 나와야 한다. */
	@Test
	void mixedCallsNeverDeadlock() throws Exception {
		for (int round = 0; round < rounds(6); round++) {
			Line v = line("혼합 경합", threeDays());
			Gym gym = v.gym();
			UUID c = gym.center();
			Member x = registered(gym);
			UUID pass = newPass(gym, x, 3, null);
			UUID room = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 1, 2, true);
			String visitor = newMemberToken();
			ok(passwordCheck(v.w2().token(), PASSWORD));
			List<Call> calls = List.of(() -> suspend(c, 1), () -> resume(c, 2),
					() -> cancelBooking(v.n().token(), v.booking(), UUID.randomUUID()),
					() -> book(x.token(), room, pass, UUID.randomUUID()), () -> leave(v.w1().token(), c, UUID.randomUUID()),
					() -> withdraw(v.w2().token()), () -> requestJoin(visitor, c, UUID.randomUUID()),
					() -> business(gym.admin(), c, "create_class_type", map("name", "혼합"), UUID.randomUUID()));
			List<Reply> replies = concurrently(calls.size(), calls::get);
			for (int i = 0; i < replies.size(); i++) {
				Reply reply = replies.get(i);
				JsonNode body = reply.body();
				if (List.of(0, 2, 4, 5).contains(i)) {
					assertThat(reply.status()).as(i + " " + body).isEqualTo(200);
				}
				else if (reply.status() != 200) {
					closed(reply);
				}
			}
			assertHoldInvariants(c);
			assertThat(count("select count(*) from app.bookings where center_id=? and status='waiting' and center_member_id in (?,?)",
					c, v.w1().centerMemberId(), v.w2().centerMemberId())).isZero();
		}
	}

	/**
	 * 대기가 많은 센터의 복구 시간. 기본은 수업 20개·대기 200건이고 환경 변수 GYM_RESUME_CLASSES(쉼표 구분)로 수업 수를 늘려 잰다.
	 * 수업마다 정원 5에 대기 10명이라 절반이 승격된다.
	 */
	@Test
	void resumeWithManyWaitsFillsEverySeat() throws Exception {
		String sizes = System.getenv().getOrDefault("GYM_RESUME_CLASSES", "20");
		for (String size : sizes.split(",")) {
			int classes = Integer.parseInt(size.trim());
			Gym gym = newGym("복구 시간 " + classes);
			UUID c = gym.center();
			for (int i = 0; i < 10; i++) {
				newPass(gym, registered(gym), 1000, null);
			}
			ok(suspend(c, 1));
			sql("""
					with l as (insert into app.classes(center_id,class_type_id,title,description,instructor_name,starts_at,ends_at,
					    capacity,wait_capacity,opens_at,booking_closes_at,cancel_closes_at,remind_at,is_visible)
					  select ?,?,'수업 '||n,'','강사',t,t+interval '50 minutes',5,10,?,t-interval '1 hour',t-interval '2 hours',
					    t-interval '1 hour',true from (select n,?::timestamptz+n*interval '1 hour' t from generate_series(1,?) n) z
					  returning id,center_id)
					insert into app.bookings(center_id,center_member_id,class_id,pass_id,status,wait_no,waited_at)
					  select l.center_id,p.center_member_id,l.id,p.id,'waiting',p.no,? from l join (select x.*,row_number() over(order by id) no
					    from app.passes x where x.center_id=?) p on p.center_id=l.center_id""", c, gym.classType(), odt(clock.base()),
					odt(threeDays()), classes, odt(clock.base()), c);
			sql("analyze app.bookings");
			long begun = System.nanoTime();
			ok(resume(c, 2));
			long millis = Duration.ofNanos(System.nanoTime() - begun).toMillis();
			System.out.printf("RESUME classes=%d waits=%d promoted=%d millis=%d%n", classes, classes * 10, classes * 5, millis);
			assertThat(notifications(c, "promoted")).isEqualTo(classes * 5L);
			assertThat(count("select count(*) from app.bookings where center_id=? and status='waiting' and wait_no<=5", c)).isZero();
			assertHoldInvariants(c);
		}
	}

}
