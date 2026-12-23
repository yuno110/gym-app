package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import com.gymapp.push.PushTestAccess;

/** V38 공지 수정·삭제의 경합. 센터 잠금으로 줄을 세워 두 순서를 모두 본다. */
class AnnouncementEditConcurrencyIntegrationTest extends PushSupport {

	private static String stored(UUID g) throws Exception {
		return text("select coalesce(title,'-')||'|'||coalesce(body,'-')||'|'||is_pinned||'|'||(deleted_at is not null) from app.announcements where id=?", g);
	}

	@Test
	void theLaterOfTwoEditsWinsAsAWhole() throws Exception {
		Gym gym = newGym("공지 수정 둘");
		UUID c = gym.center();
		UUID g = publishOk(gym.admin(), c, "처음", false);
		inOrder(c, () -> edit(gym.admin(), c, g, "먼저", "먼저 본문", true), () -> edit(app, c, g, "나중", "나중 본문", false))
			.forEach(CenterSuspensionSupport::data);
		assertThat(stored(g)).isEqualTo("나중|나중 본문|false|false");
	}

	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void editingAndDeletingAreSerialized(boolean deleteFirst) throws Exception {
		Gym gym = newGym("공지 수정 삭제");
		UUID c = gym.center();
		UUID g = publishOk(gym.admin(), c, "처음", false);
		Call delete = () -> erase(gym.admin(), c, g);
		Call update = () -> edit(app, c, g, "고침", "본문", true);
		List<Reply> replies = deleteFirst ? inOrder(c, delete, update) : inOrder(c, update, delete);
		ok(replies.get(0));
		if (deleteFirst) {
			closed(replies.get(1));
		}
		else {
			ok(replies.get(1));
		}
		assertThat(stored(g)).isEqualTo("-|-|" + !deleteFirst + "|true");
		// 동시에 두 번 지우면 하나만 성공한다. 같은 요청이면 둘 다 첫 결과다.
		UUID h = publishOk(gym.admin(), c, "둘", false);
		List<Reply> twice = inOrder(c, () -> erase(gym.admin(), c, h), () -> erase(app, c, h));
		ok(twice.get(0));
		closed(twice.get(1));
		UUID k = publishOk(gym.admin(), c, "셋", false);
		for (String op : List.of(UPDATE, DELETE)) {
			UUID r = UUID.randomUUID();
			Map<String, Object> input = op.equals(UPDATE) ? edited(k, "한 번", "본문", true) : map("announcementId", k);
			List<Reply> same = concurrently(4, i -> () -> business(gym.admin(), c, op, input, r));
			same.forEach(reply -> assertThat(data(reply)).isEqualTo(data(same.getFirst())));
			assertThat(count("select count(*) from private.center_actions where target_id=? and operation=?", k, op)).isOne();
		}
	}

	@ParameterizedTest
	@CsvSource({ "update_announcement,suspend,true", "update_announcement,suspend,false", "delete_announcement,suspend,true",
			"delete_announcement,suspend,false", "update_announcement,permission,true", "update_announcement,permission,false",
			"delete_announcement,permission,true", "delete_announcement,permission,false" })
	void changesAndALostRightAreSerialized(String op, String how, boolean lostFirst) throws Exception {
		Gym gym = newGym("공지 회수 경합");
		UUID c = gym.center();
		Admin worker = coach(c, "notice_read", "notice_manage");
		UUID g = publishOk(gym.admin(), c, "처음", false);
		String before = stored(g);
		Map<String, Object> input = op.equals(UPDATE) ? edited(g, "고침", "본문", true) : map("announcementId", g);
		Call change = () -> business(worker, c, op, input, UUID.randomUUID());
		Call lost = how.equals("suspend") ? () -> suspend(c, 1)
				: () -> business(gym.admin(), c, "replace_coach_permissions",
						map("accountId", worker.accountId(), "expectedVersion", 1, "permissions", List.of("notice_read")), UUID.randomUUID());
		List<Reply> replies = lostFirst ? inOrder(c, lost, change) : inOrder(c, change, lost);
		ok(replies.get(0));
		if (!lostFirst) {
			ok(replies.get(1));
			assertThat(stored(g)).isNotEqualTo(before);
			return;
		}
		if (how.equals("suspend")) {
			closed(replies.get(1));
		}
		else {
			denied(replies.get(1));
		}
		assertThat(stored(g)).isEqualTo(before);
	}

	/** 게시 직후의 발송과 삭제. 삭제가 먼저면 나가지 않고, 준비가 먼저면 나갔더라도 내용이 열리지 않는다. */
	@Test
	void sendingRightAfterPublishingAndDeletingNeitherDeadlockNorShowTheNotice() throws Exception {
		Gym gym = newGym("공지 발송 삭제");
		UUID c = gym.center();
		List<Phone> phones = List.of(phone(registered(gym)), phone(registered(gym)), phone(registered(gym)));
		for (int round = 0; round < rounds(8); round++) {
			EXPO.reset();
			UUID g = publishOk(gym.admin(), c, "곧 지울 공지 " + round, false);
			CompletableFuture<Void> sending = CompletableFuture.runAsync(this::tick);
			List<Reply> replies = concurrently(2, i -> () -> i == 0 ? erase(gym.admin(), c, g) : edit(app, c, g, "겹친 수정", "본문", true));
			sending.get(30, TimeUnit.SECONDS);
			ok(replies.get(0));
			assertThat(replies.get(1).status()).isIn(200, 409);
			tick();
			assertThat(stored(g)).startsWith("-|-|").endsWith("|true");
			assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.announcement_id=? "
					+ "and not (q.status='sent' or q.status='skipped' and q.last_error_code='not_receivable')", g)).isZero();
			assertThat(count("select count(*) from app.push_outbox q join app.notifications n on n.id=q.notification_id where n.announcement_id=? "
					+ "and q.status='sent'", g)).isEqualTo(EXPO.messages().size());
			for (Phone p : phones) {
				assertThat(pending(p).isEmpty()).isTrue();
				if (EXPO.messages().stream().anyMatch(x -> x.path("to").asString().equals(p.token()))) {
					assertThat(delivery(p, reference(p)).isEmpty()).isTrue();
				}
			}
		}
	}

	/** 삭제가 확정된 뒤 준비가 시작하면 승인되지 않는다. 삭제가 잠금을 쥔 동안의 준비는 기다리지 않는다. */
	@Test
	void preparingDuringADeleteDoesNotWaitForIt() throws Exception {
		Gym gym = newGym("공지 준비 삭제");
		UUID c = gym.center();
		Phone p = phone(registered(gym));
		UUID q = announce(gym, p, "준비와 삭제");
		UUID g = UUID.fromString(text("select announcement_id::text from app.notifications n join app.push_outbox q on q.notification_id=n.id where q.id=?", q));
		String ref;
		try (var db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "update app.announcements set title=null,body=null,deleted_at=now() where id=?", g);
			ref = CompletableFuture.supplyAsync(() -> PushTestAccess.approve(this.context, q)).get(5, TimeUnit.SECONDS);
			assertThat(delivery(p, ref).size()).isOne();
			db.commit();
		}
		assertThat(delivery(p, ref).isEmpty() && pending(p).isEmpty()).isTrue();
	}

	/** 게시·수정·삭제·읽음·연결 끊기·발송을 순서 없이 겹친다. 교착과 시간 초과(5xx)가 없고 값이 섞이지 않는다. */
	@Test
	void mixedCallsNeitherDeadlockNorMixValues() throws Exception {
		for (int round = 0; round < rounds(8); round++) {
			Gym gym = newGym("공지 수정 혼합");
			UUID c = gym.center();
			Phone p = phone(registered(gym));
			Member m = p.member();
			Member x = registered(gym);
			UUID g = publishOk(gym.admin(), c, "처음", false);
			UUID h = publishOk(gym.admin(), c, "지울 것", false);
			UUID f = noticeOf(h, idOf(m));
			List<Call> calls = new ArrayList<>(List.of(() -> edit(gym.admin(), c, g, "가", "가 본문", true), () -> edit(app, c, g, "나", "나 본문", false),
					() -> edit(gym.admin(), c, h, "다", "다 본문", true), () -> erase(app, c, h), () -> publish(gym.admin(), c, "새것", "본문", false),
					() -> read(m.token(), c, f, UUID.randomUUID()), () -> readAll(m.token(), c, UUID.randomUUID()),
					() -> notice(m.token(), c, h), () -> leave(x.token(), c, UUID.randomUUID())));
			Collections.shuffle(calls, new Random(round));
			CompletableFuture<Void> sending = CompletableFuture.runAsync(this::tick);
			for (Reply reply : concurrently(calls.size(), calls::get)) {
				// 삭제가 먼저면 그 공지의 수정과 조회만 409다.
				assertThat(reply.status()).as(String.valueOf(reply.body())).isIn(200, 409);
			}
			sending.get(30, TimeUnit.SECONDS);
			assertThat(stored(g)).isIn("가|가 본문|true|false", "나|나 본문|false|false");
			assertThat(stored(h)).startsWith("-|-|").endsWith("|true");
			assertThat(count("select count(*) from app.notifications where center_id=? and kind='announcement' and member_id=?", c, idOf(m)))
				.isEqualTo(3);
			assertBadgesMatchInbox(m.token());
		}
	}

}
