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

import tools.jackson.databind.JsonNode;

/** 28 · 실제 승인·거절·발급·예약·승격·해제 결과를 09와 함께 확인한다. */
class NotificationListIntegrationTest extends BookingIntegrationTestSupport {

	private static final String PATH = "/api/v1/me/notifications";

	private JsonNode inbox(String token, UUID center) throws Exception {
		Reply reply = call("GET", PATH + (center == null ? "" : "?centerId=" + center), token, null);
		assertThat(reply.status()).as(reply.body().toString()).isEqualTo(200);
		assertThat(reply.data().isArray()).isTrue();
		return reply.data();
	}

	private static List<String> values(JsonNode entries, String field) {
		List<String> result = new ArrayList<>();
		for (JsonNode item : entries) {
			result.add(item.path(field).asString());
		}
		return result;
	}

	private static JsonNode find(JsonNode entries, String kind) {
		for (JsonNode item : entries) {
			if (item.path("kind").asString().equals(kind)) {
				return item;
			}
		}
		throw new AssertionError("알림 없음 " + kind);
	}

	@Test
	void requiresMemberAndValidSingleActiveCenterWhenSupplied() throws Exception {
		Gym g = newGym("권한");
		String token = newMemberToken();
		String incomplete = otpLogin(newPhone(), OtpPurpose.SIGN_IN).path("accessToken").asString();
		assertFailure(call("GET", PATH, null, null), 401, "SESSION_INVALID");
		assertFailure(call("GET", PATH, incomplete, null), 403, "SIGNUP_INCOMPLETE");
		assertFailure(call("GET", PATH, g.admin().token(), null), 403, "ACCESS_DENIED");
		assertThat(inbox(token, null).size()).isZero();
		for (String query : List.of("centerId=", "centerId=1-1-1-1-1", "centerId=bad", "cursor=1",
				"memberId=" + UUID.randomUUID(), "centerId=" + g.center() + "&centerId=" + g.center())) {
			assertFailure(call("GET", PATH + "?" + query, token, null), 400, "INVALID_INPUT");
		}
		join(token, g.center());
		for (UUID center : List.of(g.center(), UUID.randomUUID())) {
			assertFailure(call("GET", PATH + "?centerId=" + center, token, null), 403, "ACCESS_DENIED");
		}
		assertThat(logout(token).status()).isEqualTo(200);
		assertFailure(call("GET", PATH, token, null), 401, "SESSION_INVALID");
	}

	@Test
	void returnsOnlyOwnSelectedHistoryPlusAllGlobalResultsWithoutMarkingRead() throws Exception {
		Gym g = newGym("예약");
		Gym second = newGym("다른센터");
		Gym rejected = newGym("거절");
		Member a = registered(g);
		Member b = registered(g);
		String token = a.token();
		Member a2 = registered(second, token);
		UUID rejectedJoin = join(token, rejected.center());
		assertThat(reject(rejected.admin(), rejected.center(), rejectedJoin, UUID.randomUUID()).status()).isEqualTo(200);
		UUID pass = newPass(g, a, 3, 1);
		UUID otherPass = newPass(second, a2, 2, null);
		UUID bPass = newPass(g, b, 2, 1);
		UUID lesson = newClass(g, Duration.ofDays(2), 1, 2);
		UUID booking = bookOk(a, lesson, pass);
		waitOk(b, lesson, bPass);
		assertThat(cancelBooking(token, booking, UUID.randomUUID()).status()).isEqualTo(200);
		JsonNode before = myCenters(token).data();
		assertThat(before.path("globalUnread").asBoolean()).isTrue();
		assertThat(before.path("active").get(0).path("hasUnread").asBoolean()).isTrue();
		JsonNode global = inbox(token, null);
		assertThat(values(global, "registrationResult")).containsExactlyInAnyOrder("approved", "approved", "rejected");
		JsonNode entries = inbox(token, g.center());
		assertThat(values(entries, "kind")).containsExactlyInAnyOrder("booking_cancelled", "booked", "pass_issued",
				"registration", "registration", "registration");
		assertThat(find(entries, "booked").path("classId").asString()).isEqualTo(lesson.toString());
		assertThat(find(entries, "booked").path("classDate").asString()).isEqualTo(today().plusDays(2).toString());
		assertThat(find(entries, "pass_issued").path("passId").asString()).isEqualTo(pass.toString());
		assertThat(find(inbox(token, second.center()), "pass_issued").path("passId").asString())
			.isEqualTo(otherPass.toString());
		assertThat(values(inbox(b.token(), g.center()), "kind")).contains("promoted").doesNotContain("booking_cancelled");
		for (JsonNode n : entries) {
			assertThat(n.propertyNames()).containsExactlyInAnyOrder("notificationId", "centerId", "kind", "title",
					"body", "registrationResult", "classId", "classDate", "passId", "announcementId", "createdAt", "readAt");
			assertThat(n.path("readAt").isNull()).isTrue();
			assertThat(n.path("createdAt").asString()).endsWith("Z");
		}
		assertThat(inbox(token, g.center())).isEqualTo(entries);
		assertThat(myCenters(token).data()).isEqualTo(before);
	}

	@Test
	void disconnectKeepsOnlySummaryAndRegistrationThenReapprovalRestoresGeneralHistory() throws Exception {
		Gym g = newGym("해제");
		Member a = registered(g);
		UUID p = newPass(g, a, 2, 1);
		bookOk(a, newClass(g, Duration.ofDays(2), 1, 1), p);
		JsonNode original = inbox(a.token(), g.center());
		UUID stale = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			exec(c, """
					insert into app.notifications(id, member_id, center_id, kind, event_key, title, body, pass_id, created_at)
					select ?, member_id, center_id, 'pass_issued', 'expired-history', '이전 발급', '내용', ?, ?
					from app.center_members where id=?""", stale, p, odt(this.clock.base().minus(Duration.ofDays(30))),
					a.centerMemberId());
		}
		String path = "/api/v1/admin/centers/" + g.center() + "/members/" + a.centerMemberId() + "/disconnect";
		assertThat(post(path, g.admin().token(), Map.of("requestId", UUID.randomUUID())).status()).isEqualTo(200);
		assertFailure(call("GET", PATH + "?centerId=" + g.center(), a.token(), null), 403, "ACCESS_DENIED");
		JsonNode global = inbox(a.token(), null);
		assertThat(values(global, "kind")).containsExactlyInAnyOrder("disconnected", "registration");
		JsonNode summary = find(global, "disconnected");
		assertThat(summary.path("body").asString()).contains("취소된 예약 1건(횟수 1회 복구)")
			.isEqualTo(text("select body from app.notifications where id=?",
					UUID.fromString(summary.path("notificationId").asString())));
		assertThat(summary.path("classId").isNull()).isTrue();
		assertThat(summary.path("registrationResult").isNull()).isTrue();
		assertThat(registered(g, a.token()).centerMemberId()).isEqualTo(a.centerMemberId());
		JsonNode restored = inbox(a.token(), g.center());
		assertThat(values(restored, "notificationId")).containsAll(values(original, "notificationId"))
			.doesNotContain(stale.toString());
		assertThat(values(restored, "kind")).containsExactlyInAnyOrder("registration", "registration",
				"disconnected", "pass_issued", "booked");
	}

	@Test
	void thirtyDayCutoffAndUuidTieBreakApplyToWholeArrayIncludingReadEntries() throws Exception {
		JsonNode person = registerMember(newPhone(), PASSWORD);
		String token = person.path("accessToken").asString();
		UUID id = UUID.fromString(person.path("memberId").asString());
		UUID center = provisionCenter("경계");
		Instant cutoff = this.clock.base().minus(Duration.ofDays(30));
		try (Connection c = deployConnection()) {
			for (int i = 105; i >= 0; i--) {
				Instant created = (i == 0) ? cutoff : (i == 105 ? cutoff.plusSeconds(1) : cutoff.plusNanos(1000));
				exec(c, """
						insert into app.notifications(id, member_id, center_id, kind, event_key, title, body,
						registration_result, created_at, read_at) values (?, ?, ?, 'registration', ?, '제목', '내용',
						'rejected', ?, ?)""", new UUID(0, i), id, center, Integer.toString(i), odt(created),
						i == 0 ? null : odt(this.clock.base()));
			}
		}
		JsonNode data = inbox(token, null);
		assertThat(data.size()).isEqualTo(105);
		assertThat(data.get(0).path("notificationId").asString()).isEqualTo(new UUID(0, 105).toString());
		for (int i = 1; i < 105; i++) {
			assertThat(data.get(i).path("notificationId").asString()).isEqualTo(new UUID(0, i).toString());
			assertThat(Instant.parse(data.get(i).path("createdAt").asString())).isEqualTo(cutoff.plusNanos(1000));
			assertThat(Instant.parse(data.get(i).path("readAt").asString())).isEqualTo(this.clock.base());
		}
		assertThat(myCenters(token).data().path("globalUnread").asBoolean()).isFalse();
		assertThat(count("select count(*) from app.notifications where member_id=? and read_at is null", id)).isOne();
	}

}
