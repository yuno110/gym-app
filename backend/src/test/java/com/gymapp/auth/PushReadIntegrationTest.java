package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.gymapp.push.PushTestAccess;

import tools.jackson.databind.JsonNode;

/** E6·E7. 받은 신호의 내용은 지금 로그인한 본인의 현재 등록에만 준다. */
class PushReadIntegrationTest extends PushSupport {

	private static final String DELIVERIES = "/api/v1/me/push/deliveries";

	private static final String PENDING = "/api/v1/me/push/pending";

	@Test
	void returnsTheSameContentAsTheInboxOnlyToTheCurrentRegistration() throws Exception {
		Gym gym = newGym("수신");
		Member m = registered(gym);
		Phone one = phone(m);
		Phone two = phone(anotherLogin(m));
		Phone stranger = phone(registered(gym));
		publishOk(gym.admin(), gym.center(), "수신 공지", false);
		tick();
		String ref = reference(one);
		JsonNode got = delivery(one, ref);
		assertThat(got.size()).isOne();
		JsonNode item = got.get(0);
		assertThat(item.propertyNames()).containsExactlyInAnyOrder("notificationId", "centerId", "kind", "title", "body", "registrationResult",
				"classId", "classDate", "passId", "announcementId", "pushBefore");
		JsonNode shown = find(inbox(m.token(), gym.center()), "notificationId", UUID.fromString(item.path("notificationId").asString()));
		for (String key : List.of("centerId", "kind", "title", "body", "announcementId", "classId", "passId")) {
			assertThat(item.path(key)).as(key).isEqualTo(shown.path(key));
		}
		assertThat(item.path("pushBefore").isNull()).isTrue();
		assertThat(got.toString()).doesNotContain(one.token());
		// 같은 회원의 두 휴대폰은 같은 알림을 각자의 참조로 받는다.
		assertThat(delivery(two, reference(two)).get(0)).isEqualTo(item);
		assertThat(reference(two)).isNotEqualTo(ref);
		// 다른 기기, 다른 회원, 남의 기기 ID, 만든 적 없는 참조는 모두 같은 빈 답이다.
		assertThat(delivery(two, ref).isEmpty()).isTrue();
		assertThat(delivery(stranger, ref).isEmpty()).isTrue();
		assertThat(delivery(new Phone(stranger.member(), one.device(), one.token()), ref).isEmpty()).isTrue();
		assertThat(delivery(new Phone(two.member(), one.device(), one.token()), ref).isEmpty()).isTrue();
		assertThat(delivery(one, "AAAA").isEmpty()).isTrue();
		assertThat(delivery(one, ref.substring(0, 30) + (ref.charAt(30) == 'A' ? 'B' : 'A') + ref.substring(31)).isEmpty()).isTrue();
		assertThat(delivery(new Phone(m, UUID.randomUUID(), ""), ref).isEmpty()).isTrue();
		// 조회는 읽음으로 바꾸지 않고 몇 번이고 같은 답을 준다.
		assertThat(delivery(one, ref)).isEqualTo(got);
		assertThat(readAt(UUID.fromString(item.path("notificationId").asString()))).isEqualTo("-");
	}

	@Test
	void stopsAfterApprovalWhenSwitchedOffDisconnectedReplacedOrExpired() throws Exception {
		Gym gym = newGym("승인 뒤");
		Member m = registered(gym);
		Phone p = phone(m);
		UUID q = announce(gym, p, "승인 뒤");
		assertThat(pending(p).isEmpty()).isTrue(); // 아직 보내려 한 적이 없다
		String ref = PushTestAccess.approve(this.context, q);
		assertThat(delivery(p, ref).size()).isOne(); // 업체의 답보다 신호가 먼저 와도 된다
		assertThat(pending(p).size()).isOne();
		ok(preferences(m.token(), false, null, UUID.randomUUID()));
		assertThat(delivery(p, ref).isEmpty() && pending(p).isEmpty()).isTrue();
		ok(preferences(m.token(), true, List.of(map("kind", "announcement", "enabled", false)), UUID.randomUUID()));
		assertThat(delivery(p, ref).isEmpty() && pending(p).isEmpty()).isTrue();
		ok(preferences(m.token(), null, List.of(map("kind", "announcement", "enabled", true)), UUID.randomUUID()));
		assertThat(delivery(p, ref).size()).isOne();
		// 만료된 참조. 서버는 시험 시계와 DB 시각 중 늦은 쪽으로 판정한다.
		Instant now = java.util.Collections.max(List.of(this.clock.base(), Instant.now()));
		UUID session = UUID.fromString(text("select session_id::text from app.push_devices where id=?", p.device()));
		Instant registered = Instant.parse(text("select private.utc_text(registered_at) from app.push_devices where id=?", p.device()));
		assertThat(delivery(p, PushTestAccess.seal(this.context, q, p.device(), session, registered, now.plusSeconds(60))).size()).isOne();
		assertThat(delivery(p, PushTestAccess.seal(this.context, q, p.device(), session, registered, now)).isEmpty()).isTrue();
		// 같은 기기를 다시 등록하면(앱 복귀) 옛 참조는 못 쓰고 복귀 조회는 된다.
		phone(m, p.token(), false);
		assertThat(delivery(p, ref).isEmpty()).isTrue();
		assertThat(pending(p).size()).isOne();
		// 연결을 끊으면 일반 알림은 멈추고 다시 연결해도 옛 신호는 열리지 않는다.
		assertThat(leave(m.token(), gym.center(), UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(pending(p).isEmpty()).isTrue();
		registered(gym, m.token());
		assertThat(pending(p).isEmpty()).isTrue();
	}

	@Test
	void changingTheAccountOnAPhoneNeverShowsThePreviousMember() throws Exception {
		Gym gym = newGym("계정 전환");
		Phone before = phone(registered(gym));
		publishOk(gym.admin(), gym.center(), "이전 회원", false);
		tick();
		String ref = reference(before);
		Phone after = phone(registered(gym), before.token(), true);
		for (Phone p : List.of(before, after, new Phone(after.member(), before.device(), ""), new Phone(before.member(), after.device(), ""))) {
			assertThat(delivery(p, ref).isEmpty()).isTrue();
			assertThat(pending(p).isEmpty()).isTrue();
		}
		publishOk(gym.admin(), gym.center(), "새 회원", false);
		tick();
		assertThat(pending(after).size()).isOne();
		assertThat(delivery(after, reference(after)).get(0).path("body").asString()).isEqualTo("새 회원");
		assertThat(count("select count(*) from app.push_outbox where member_id=?", idOf(before.member()))).isZero();
		assertThat(inbox(before.member().token(), gym.center()).size()).isPositive();
	}

	@Test
	void pendingListsAttemptedRowsNewestFirstAndExceptionsWithoutConnection() throws Exception {
		Gym gym = newGym("복귀");
		Member m = registered(gym);
		Phone p = phone(m);
		for (String title : List.of("하나", "둘", "셋")) publishOk(gym.admin(), gym.center(), title, false);
		EXPO.ticketErrors.put(p.token(), "MessageTooBig");
		tick();
		EXPO.reset();
		assertThat(ids(pending(p), "body")).containsExactly("셋", "둘", "하나"); // 업체가 거절한 건도 앱이 열리면 보인다
		data(business(gym.admin(), gym.center(), "admin_disconnect", map("centerMemberId", m.centerMemberId()), UUID.randomUUID()));
		assertThat(pending(p).isEmpty()).isTrue();
		tick();
		assertThat(ids(pending(p), "kind")).containsExactly("disconnected");
		assertThat(delivery(p, reference(p)).get(0).path("kind").asString()).isEqualTo("disconnected");
	}

	@Test
	void rejectsBadQueriesAndWrongCallers() throws Exception {
		Gym gym = newGym("입력");
		Phone p = phone(registered(gym));
		String token = p.member().token();
		String device = "deviceId=" + p.device();
		for (String path : List.of(DELIVERIES, DELIVERIES + "?" + device, DELIVERIES + "?reference=AAAA", DELIVERIES + "?reference=&" + device,
				DELIVERIES + "?reference=AAAA&deviceId=1-1-1-1-1", DELIVERIES + "?reference=AAAA&" + device + "&x=1",
				DELIVERIES + "?reference=AAAA&reference=BBBB&" + device, DELIVERIES + "?reference=" + "A".repeat(501) + "&" + device, PENDING,
				PENDING + "?deviceId=", PENDING + "?" + device + "&" + device, PENDING + "?" + device + "&centerId=" + gym.center())) {
			assertFailure(call("GET", path, token, null), 400, "INVALID_INPUT");
		}
		String incomplete = otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString();
		for (String path : List.of(DELIVERIES + "?reference=AAAA&" + device, PENDING + "?" + device)) {
			assertFailure(call("GET", path, null, null), 401, "SESSION_INVALID");
			assertFailure(call("GET", path, gym.admin().token(), null), 403, "ACCESS_DENIED");
			assertFailure(call("GET", path, incomplete, null), 403, "SIGNUP_INCOMPLETE");
		}
		assertThat(logout(token, p.device()).status()).isEqualTo(200);
		assertFailure(call("GET", PENDING + "?" + device, token, null), 401, "SESSION_INVALID");
	}

}
