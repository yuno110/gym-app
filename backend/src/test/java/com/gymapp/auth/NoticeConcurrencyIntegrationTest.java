package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** V33 게시와 등록 변화, 읽음과 새 알림의 경합. */
class NoticeConcurrencyIntegrationTest extends NoticeSupport {

	@ParameterizedTest
	@CsvSource({ "approve,true", "approve,false", "leave,true", "leave,false", "disconnect,true", "disconnect,false", "withdraw,true",
			"withdraw,false", "suspend,true", "suspend,false" })
	void publishingAndARegistrationChangeAreSerialized(String how, boolean publishFirst) throws Exception {
		Gym gym = newGym("공지 경합 " + how);
		UUID c = gym.center();
		Member stays = registered(gym);
		String token = newMemberToken();
		UUID ask = join(token, c);
		Member m = how.equals("approve") ? null : registered(gym, token, ask);
		if (how.equals("withdraw")) {
			ok(passwordCheck(token, PASSWORD));
		}
		UUID n = UUID.fromString(how.equals("approve") ? text("select member_id::text from app.join_requests where id=?", ask) : idOf(m).toString());
		Call publish = () -> publish(gym.admin(), c, "경합 공지", "본문", false);
		Call other = switch (how) {
			case "approve" -> () -> approveAsReviewed(gym.admin(), c, ask, UUID.randomUUID());
			case "leave" -> () -> leave(token, c, UUID.randomUUID());
			case "disconnect" -> () -> business(gym.admin(), c, "admin_disconnect", map("centerMemberId", m.centerMemberId()), UUID.randomUUID());
			case "withdraw" -> () -> withdraw(token);
			default -> () -> suspend(c, 1);
		};
		List<Reply> replies = publishFirst ? inOrder(c, publish, other) : inOrder(c, other, publish);
		Reply published = replies.get(publishFirst ? 0 : 1);
		ok(replies.get(publishFirst ? 1 : 0));
		if (how.equals("suspend") && !publishFirst) {
			closed(published);
			assertThat(count("select count(*) from app.announcements where center_id=?", c)).isZero();
			assertThat(notifications(c, "announcement")).isZero();
			return;
		}
		UUID g = UUID.fromString(data(published).path("announcementId").asString());
		assertThat(told(g, idOf(stays))).isOne();
		// 먼저 끝난 쪽이 등록 여부를 정한다. 게시 뒤에 탈퇴한 회원의 알림은 탈퇴가 지운다.
		boolean had = switch (how) {
			case "approve" -> !publishFirst;
			case "withdraw" -> false;
			default -> publishFirst;
		};
		assertThat(told(g, n)).isEqualTo(had ? 1 : 0);
	}

	@Test
	void theSameRequestSentTogetherPublishesOnce() throws Exception {
		Gym gym = newGym("공지 중복");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID r = UUID.randomUUID();
		Map<String, Object> input = notice("한 번", "본문", false);
		List<Reply> replies = concurrently(4, i -> () -> business(gym.admin(), c, PUBLISH, input, r));
		replies.forEach(reply -> assertThat(data(reply)).isEqualTo(data(replies.getFirst())));
		assertThat(notifications(c, "announcement")).isOne();
		UUID f = noticeOf(UUID.fromString(data(replies.getFirst()).path("announcementId").asString()), idOf(m));
		UUID one = UUID.randomUUID();
		concurrently(4, i -> () -> read(m.token(), c, f, one)).forEach(CenterSuspensionSupport::data);
		concurrently(4, i -> () -> i % 2 == 0 ? readAll(m.token(), c, one) : read(m.token(), c, f, UUID.randomUUID()))
			.forEach(CenterSuspensionSupport::data);
		assertThat(count("select count(*) from app.command_results where request_id=?", one)).isEqualTo(2);
	}

	/** 30이 회원 잠금을 기다리는 동안 생기거나 확정된 알림은 그 30이 읽음으로 만들지 않는다. */
	@Test
	void noticesCreatedWhileReadingAllStayUnread() throws Exception {
		Gym gym = newGym("읽음 경합");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID n = idOf(m);
		UUID before = noticeOf(publishOk(gym.admin(), c, "먼저", false), n);
		UUID after;
		UUID pending = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			// 30보다 먼저 만들었지만 30이 기다리는 동안 확정된다.
			exec(db, "insert into app.notifications(id,member_id,center_id,kind,event_key,title,body,registration_result) "
					+ "values (?,?,?,'registration',?,'가입 결과','내용','rejected')", pending, n, c, pending.toString());
			exec(db, "select id from app.members where id=? for no key update", n);
			Pending all = start(() -> readAll(m.token(), c, UUID.randomUUID()));
			awaitLockWaiters(1);
			after = noticeOf(publishOk(gym.admin(), c, "읽는 동안", false), n);
			db.commit();
			ok(all.get());
		}
		assertThat(readAt(before)).isNotEqualTo("-");
		assertThat(readAt(after)).isEqualTo("-");
		assertThat(readAt(pending)).isEqualTo("-");
		assertBadgesMatchInbox(m.token());
		assertThat(find(data(myCenters(m.token())).path("active"), "centerId", c).path("hasUnread").asBoolean()).isTrue();
	}

	/** 게시·읽음·연결 끊기·다시 승인·예약 알림을 순서 없이 겹친다. 교착과 시간 초과(5xx)가 없고 알림은 회원마다 한 건 이하다. */
	@Test
	void mixedCallsNeitherDeadlockNorDuplicate() throws Exception {
		for (int round = 0; round < rounds(8); round++) {
			Gym gym = newGym("공지 혼합");
			UUID c = gym.center();
			Member m = registered(gym);
			Member x = registered(gym);
			UUID f = noticeOf(publishOk(app, c, "처음", false), idOf(m));
			UUID ask = join(newMemberToken(), c);
			UUID lesson = newClass(gym, java.time.Duration.ofDays(2), 3, 3);
			UUID p = newPass(gym, m, 3, null);
			List<Call> calls = new ArrayList<>(List.of(() -> publish(gym.admin(), c, "하나", "본문", true), () -> publish(app, c, "둘", "본문", false),
					() -> readAll(m.token(), c, UUID.randomUUID()), () -> readAll(m.token(), null, UUID.randomUUID()),
					() -> read(m.token(), c, f, UUID.randomUUID()), () -> book(m.token(), lesson, p, UUID.randomUUID()),
					() -> approveAsReviewed(gym.admin(), c, ask, UUID.randomUUID()), () -> leave(x.token(), c, UUID.randomUUID())));
			java.util.Collections.shuffle(calls, new java.util.Random(round));
			for (Reply reply : concurrently(calls.size(), calls::get)) {
				assertThat(reply.status()).as(String.valueOf(reply.body())).isEqualTo(200);
			}
			assertThat(count("select count(*) from (select member_id,announcement_id from app.notifications where center_id=? and "
					+ "kind='announcement' group by 1,2 having count(*)>1) z", c)).isZero();
			assertThat(count("select count(*) from app.notifications where center_id=? and kind='announcement' and member_id=?", c, idOf(m)))
				.isEqualTo(3);
			assertBadgesMatchInbox(m.token());
		}
	}

}
