package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import tools.jackson.databind.JsonNode;

/** V25. 정지·복구의 계약, 정지 중 허용·차단 표(회원 38개·관리자 40개·새 호출 5개), 승격 정지와 복구의 재검사. */
class CenterSuspensionIntegrationTest extends CenterSuspensionSupport {

	private static final List<String> LEAKS = List.of("centerStatus", "statusVersion", "headIssued", "suspend", "정지", "복구",
			WHY);

	private Instant threeDays() {
		return kst(today().plusDays(3), 10, 0);
	}

	private JsonNode platformCenter(UUID c) throws Exception {
		return data(call("GET", CENTERS + "/" + c, app.token(), null));
	}

	private Reply notices(String token, UUID c) throws Exception {
		return call("GET", "/api/v1/me/notifications" + (c == null ? "" : "?centerId=" + c), token, null);
	}

	// ---------------------------------------------------------------- 정지·복구 호출

	@Test
	void suspendAndResumeChangeOnlyTheStatusAndLeaveOneReasonedRecordEach() throws Exception {
		Gym gym = newGym("정지 기본");
		UUID c = gym.center();
		assertThat(stateOf(c)).isEqualTo("active:1");
		String others = "select (to_jsonb(c)-array['status','status_version','updated_at'])::text from app.centers c where id=?";
		String before = text(others, c);
		long notified = count("select count(*) from app.notifications");
		UUID r = UUID.randomUUID();
		Map<String, Object> input = map("expectedStatusVersion", 1, "reason", " \u3000" + WHY + "\t");
		JsonNode done = data(change(app.token(), c, SUSPEND, input, r));
		assertThat(done.toString()).isEqualTo("{\"centerId\":\"" + c + "\"}");
		assertThat(stateOf(c)).isEqualTo("suspended:2");
		// 앞뒤 공백만 다른 사유는 같은 요청이다.
		assertThat(data(change(app.token(), c, SUSPEND, state(1), r))).isEqualTo(done);
		assertThat(data(x8(app.token(), SUSPEND, r, c, input)).toString())
			.isEqualTo("{\"state\":\"DONE\",\"result\":{\"centerId\":\"" + c + "\"}}");
		assertFailure(change(app.token(), c, SUSPEND, map("expectedStatusVersion", 1, "reason", "다름"), r), 409, "REQUEST_CONFLICT");
		assertFailure(x8(app.token(), SUSPEND, r, c, state(2)), 409, "REQUEST_CONFLICT");

		// 관리자 세 조회만 상태와 버전을 받는다.
		JsonNode detail = platformCenter(c);
		JsonNode row = find(data(call("GET", CENTERS, app.token(), null)), "centerId", c);
		JsonNode mine = data(call("GET", "/api/v1/admin/me/centers", gym.admin().token(), null)).get(0);
		for (JsonNode seen : List.of(detail, row, mine)) {
			assertThat(seen.path("centerStatus").asString()).isEqualTo("suspended");
			assertThat(seen.path("statusVersion").asInt()).isEqualTo(2);
			assertThat(seen.toString()).doesNotContain(WHY, app.accountId().toString());
		}
		assertThat(mine.propertyNames()).containsExactlyInAnyOrder("centerId", "centerName", "adminId", "role", "permissions",
				"version", "centerStatus", "statusVersion");

		// 이미 정지했거나 버전이 지났으면 거절하고, 기본 정보 수정은 상태 버전을 바꾸지 않는다.
		closed(suspend(c, 2));
		closed(suspend(c, 1));
		closed(resume(c, 1));
		assertThat(stateOf(c)).isEqualTo("suspended:2");
		UUID back = UUID.randomUUID();
		data(change(app.token(), c, RESUME, state(2), back));
		assertThat(stateOf(c)).isEqualTo("active:3");
		closed(resume(c, 3));
		assertThat(data(change(app.token(), c, SUSPEND, state(1), r))).isEqualTo(done);
		assertThat(data(change(app.token(), c, RESUME, state(2), back))).isEqualTo(done);
		assertThat(stateOf(c)).isEqualTo("active:3");
		assertThat(text(others, c)).isEqualTo(before);
		assertThat(count("select count(*) from app.notifications")).isEqualTo(notified);
		assertThat(text("""
				select string_agg(concat_ws('|',operation,reason,before_value,after_value),E'\\n' order by occurred_at,operation desc)
				from private.center_actions where center_id=? and actor_kind='app_admin' and target_id=center_id
				  and actor_account_id=? and staff_id is null""", c, app.accountId())).isEqualTo(SUSPEND + "|" + WHY
				+ "|{\"center_status\": \"active\", \"status_version\": 1}|{\"center_status\": \"suspended\", \"status_version\": 2}\n"
				+ RESUME + "|" + WHY
				+ "|{\"center_status\": \"suspended\", \"status_version\": 2}|{\"center_status\": \"active\", \"status_version\": 3}");
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	@Test
	void wrongInputsAndUnqualifiedCallersNeverChangeTheStatus() throws Exception {
		Gym gym = newGym("정지 거절");
		UUID c = gym.center();
		Admin worker = coach(c, ALL_PERMISSIONS.toArray(String[]::new));
		String member = registered(gym).token();
		List<Map<String, Object>> bad = new ArrayList<>();
		for (Object v : new Object[] { null, 0, -1, 1.0, 1.5, "1", true, 2147483648L }) {
			bad.add(map("expectedStatusVersion", v, "reason", WHY));
		}
		for (Object v : new Object[] { null, "", " \u3000\u00a0", 7, true }) {
			bad.add(map("expectedStatusVersion", 1, "reason", v));
		}
		bad.add(map("reason", WHY));
		bad.add(map("expectedStatusVersion", 1));
		bad.add(map("expectedStatusVersion", 1, "reason", WHY, "note", "모르는 키"));
		String before = everything();
		for (String op : List.of(SUSPEND, RESUME)) {
			for (Map<String, Object> input : bad) {
				assertFailure(change(app.token(), c, op, input, UUID.randomUUID()), 400, "INVALID_INPUT");
				assertFailure(x8(app.token(), op, UUID.randomUUID(), c, input), 400, "INVALID_INPUT");
			}
			assertFailure(change(app.token(), UUID.randomUUID(), op, state(1), UUID.randomUUID()), 400, "INVALID_INPUT");
			assertFailure(x8(app.token(), op, UUID.randomUUID(), null, state(1)), 400, "INVALID_INPUT");
			for (String token : List.of(gym.admin().token(), worker.token(), member)) {
				denied(change(token, c, op, state(1), UUID.randomUUID()));
				denied(x8(token, op, UUID.randomUUID(), c, state(1)));
			}
			assertFailure(change(null, c, op, state(1), UUID.randomUUID()), 401, "SESSION_INVALID");
			assertThat(data(x8(app.token(), op, UUID.randomUUID(), c, state(1))).toString()).isEqualTo("{\"state\":\"UNKNOWN\"}");
		}
		closed(resume(c, 1));
		closed(suspend(c, 2));
		assertThat(everything()).isEqualTo(before);
		assertThat(stateOf(c)).isEqualTo("active:1");
	}

	@Test
	void aRegrantedQualificationDoesNotFindTheOldResult() throws Exception {
		UUID c = newGym("정지 재부여").center();
		UUID r = UUID.randomUUID();
		ok(change(app.token(), c, SUSPEND, state(1), r));
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), app.accountId());
		sql("update private.app_admins set revoked_at=null where account_id=?", app.accountId());
		app = adminSession(app.accountId(), null);
		assertThat(data(x8(app.token(), SUSPEND, r, c, state(1))).path("state").asString()).isEqualTo("UNKNOWN");
		closed(change(app.token(), c, SUSPEND, state(1), r));
		assertThat(stateOf(c)).isEqualTo("suspended:2");
	}

	// ---------------------------------------------------------------- 3.1 회원

	@Test
	void membersKeepTheirRecordsAndExitsButNewActivityIsClosed() throws Exception {
		Gym gym = newGym("회원 표");
		UUID c = gym.center();
		Member n = registered(gym);
		Member w = registered(gym);
		UUID pass = holdPass(gym, n);
		UUID past = newClass(gym, Duration.ofHours(3), 3, 2);
		UUID mine = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 3, true);
		UUID other = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 3, 3, true);
		bookOk(n, past, pass);
		UUID booking = bookOk(n, mine, pass);
		UUID waitPass = holdPass(gym, w);
		UUID waiting = waitOk(w, mine, waitPass);
		UUID hold = holdOk(n, pass, today().plusDays(10), today().plusDays(11));
		UUID going = holdPass(gym, n);
		UUID ongoing = holdOk(n, going, today(), today().plusDays(1));
		String asked = newMemberToken();
		UUID request = join(asked, c);
		String refused = newMemberToken();
		UUID card = join(refused, c);
		ok(reject(gym.admin(), c, card, UUID.randomUUID()));
		String fresh = newMemberToken();
		// 지난 확정이 되도록 시작 뒤로 옮긴다. 기록 조회는 그대로여야 한다.
		moveTo(clock.base().plus(Duration.ofHours(5)));
		Member n2 = again(n);
		Member w2 = again(w);
		asked = again(new Member(asked, null)).token();
		refused = again(new Member(refused, null)).token();
		fresh = again(new Member(fresh, null)).token();
		var from = today().minusDays(1);
		var until = today().plusDays(6);
		String span = "?fromDate=" + from + "&untilDate=" + until;
		List<Call> records = List.of(() -> call("GET", "/api/v1/centers/" + c + "/calendar" + span, n2.token(), null),
				() -> myBookings(n2.token(), c, from, until), () -> passes(n2.token(), c), () -> history(n2.token(), pass),
				() -> notices(n2.token(), c), () -> notices(n2.token(), null));
		List<JsonNode> before = new ArrayList<>();
		for (Call call : records) {
			before.add(data(call.run()));
		}
		JsonNode open = data(myCenters(n2.token())).path("active").get(0);
		for (String key : List.of("canBrowseClasses", "canReadAnnouncements", "canBook", "canManageHolds", "canDisconnect")) {
			assertThat(open.path(key).asBoolean()).as(key).isTrue();
		}
		assertThat(find(data(search(fresh, null)), "centerId", c).path("canRequestJoin").asBoolean()).isTrue();
		assertThat(find(data(search(refused, null)), "centerId", c).path("canRequestJoin").asBoolean()).isTrue();
		for (String token : List.of(asked, n2.token())) {
			assertThat(find(data(search(token, null)), "centerId", c).path("canRequestJoin").asBoolean()).isFalse();
		}
		assertThat(data(leavePreview(n2.token(), c)).path("canRequestAgain").asBoolean()).isTrue();
		assertThat(data(detail(w2.token(), mine)).path("canAutoConfirm").asBoolean()).isTrue();
		ok(classes(n2.token(), c, today()));

		ok(suspend(c, 1));
		List<Reply> replies = new ArrayList<>();
		// 15·16·17·18·28은 정지 전과 완전히 같다.
		for (int i = 0; i < records.size(); i++) {
			Reply reply = records.get(i).run();
			replies.add(reply);
			assertThat(data(reply)).isEqualTo(before.get(i));
		}
		// 05·09·11·14의 가능 여부.
		for (String token : List.of(asked, refused, fresh, n2.token())) {
			Reply found = search(token, null);
			assertThat(found.raw().body()).doesNotContain("centerStatus", "statusVersion", "headIssued", "suspended");
			assertThat(find(data(found), "centerId", c).path("canRequestJoin").asBoolean()).isFalse();
		}
		Reply centers = myCenters(n2.token());
		replies.add(centers);
		JsonNode active = data(centers).path("active").get(0);
		for (String key : List.of("canBrowseClasses", "canReadAnnouncements", "canBook", "canManageHolds")) {
			assertThat(active.path(key).asBoolean(true)).as(key).isFalse();
		}
		assertThat(active.path("canDisconnect").asBoolean()).isTrue();
		Reply pendingCard = myCenters(asked);
		Reply rejectedCard = myCenters(refused);
		replies.addAll(List.of(pendingCard, rejectedCard));
		assertThat(flags(data(pendingCard).path("requests").get(0))).isEqualTo("true,false,false");
		assertThat(flags(data(rejectedCard).path("requests").get(0))).isEqualTo("false,true,false");
		Reply preview = leavePreview(n2.token(), c);
		replies.add(preview);
		assertThat(data(preview).path("canRequestAgain").asBoolean(true)).isFalse();
		Reply confirmed = detail(n2.token(), mine);
		Reply gone = detail(n2.token(), past);
		Reply queued = detail(w2.token(), mine);
		replies.addAll(List.of(confirmed, gone, queued));
		assertThat(actions(data(confirmed))).isEqualTo("true,false,false,false,0");
		assertThat(actions(data(gone))).isEqualTo("false,false,false,false,0");
		assertThat(actions(data(queued))).isEqualTo("false,true,false,false,0");

		// 막는 것: 13, 본인 예약이 없는 14, 06, 19~21, 22·24. 효과는 0건이다.
		String still = everything();
		List<Reply> shut = List.of(classes(n2.token(), c, today()), detail(n2.token(), other), detail(w2.token(), past),
				requestJoin(fresh, c, UUID.randomUUID()), requestJoin(refused, c, UUID.randomUUID()),
				requestJoin(asked, c, UUID.randomUUID()), requestJoin(n2.token(), c, UUID.randomUUID()),
				createHold(n2.token(), pass, today().plusDays(20), today().plusDays(21), UUID.randomUUID()),
				cancelHold(n2.token(), hold, UUID.randomUUID()), endHold(n2.token(), ongoing, UUID.randomUUID()),
				book(n2.token(), other, pass, UUID.randomUUID()), joinWaitlist(n2.token(), mine, pass, UUID.randomUUID()),
				book(w2.token(), mine, waitPass, UUID.randomUUID()));
		for (Reply reply : shut) {
			closed(reply);
		}
		replies.addAll(shut);
		// 입력·소유 오류는 정지보다 먼저 평소대로 답한다.
		assertFailure(classes(n2.token(), c, null), 400, "INVALID_INPUT");
		denied(classes(fresh, c, today()));
		denied(detail(fresh, mine));
		assertThat(everything()).isEqualTo(still);

		// 허용: 25·23·07·08·10·11·12와 그 X8. 끊은 뒤의 06은 409다.
		UUID[] keys = Stream.generate(UUID::randomUUID).limit(6).toArray(UUID[]::new);
		replies.add(cancelWait(w2.token(), waiting, keys[0]));
		replies.add(cancelBooking(n2.token(), booking, keys[1]));
		replies.add(cancelJoin(asked, c, request, keys[2]));
		replies.add(deleteRejected(refused, c, card, keys[3]));
		replies.add(reorder(n2.token(), List.of(c), keys[4]));
		for (Reply reply : replies.subList(replies.size() - 5, replies.size())) {
			ok(reply);
		}
		// 응답을 잃어도 X8로 확인한다. 23·25의 X8은 원래 현재 등록이 필요해 끊기 전에 부른다.
		List<Reply> known = new ArrayList<>(List.of(x8(w2.token(), "cancel_wait", keys[0], null, map("bookingId", waiting)),
				x8(n2.token(), "cancel_booking", keys[1], null, map("bookingId", booking)),
				x8(asked, "cancel_join", keys[2], c, map("joinRequestId", request)),
				x8(refused, "delete_rejected_join", keys[3], c, map("joinRequestId", card))));
		Reply left = leave(n2.token(), c, keys[5]);
		ok(left);
		replies.add(left);
		known.add(x8(n2.token(), "disconnect_center", keys[5], c, map()));
		for (Reply reply : known) {
			assertThat(data(reply).path("state").asString()).isEqualTo("DONE");
		}
		replies.addAll(known);
		assertThat(bookingStatus(waiting)).isEqualTo("cancelled");
		assertThat(remaining(waitPass)).isEqualTo(10);
		assertThat(bookingStatus(booking)).isEqualTo("cancelled");
		closed(requestJoin(n2.token(), c, UUID.randomUUID()));
		assertThat(find(data(search(n2.token(), null)), "centerId", c).path("canRequestJoin").asBoolean(true)).isFalse();
		replies.add(notices(n2.token(), null));
		replies.add(notices(w2.token(), c));
		for (Reply reply : replies) {
			assertThat(reply.raw().body()).doesNotContain(LEAKS.toArray(String[]::new));
		}
		// 34도 정지 센터에 등록된 채로 끝난다.
		ok(withdrawNow(w2.token()));
		ok(resume(c, 2));
		assertThat(find(data(search(fresh, null)), "centerId", c).path("canRequestJoin").asBoolean()).isTrue();
		ok(requestJoin(fresh, c, UUID.randomUUID()));
	}

	/** 시계를 옮긴 뒤 쓰는 같은 세션의 새 토큰. */
	private Member again(Member m) {
		return super.fresh(m);
	}

	private static String flags(JsonNode card) {
		return card.path("canCancelRequest").asBoolean() + "," + card.path("canDeleteRequest").asBoolean() + ","
				+ card.path("canRequestAgain").asBoolean(true);
	}

	private static String actions(JsonNode detail) {
		return detail.path("canCancelBooking").asBoolean() + "," + detail.path("canCancelWait").asBoolean() + ","
				+ detail.path("canAutoConfirm").asBoolean(true) + "," + detail.path("canRebook").asBoolean(true) + ","
				+ detail.path("choices").size();
	}

	@Test
	void accountCallsAndTheSuccessBeforeSuspensionStayAvailable() throws Exception {
		Gym gym = newGym("회원 계정");
		UUID c = gym.center();
		String phone = newPhone();
		Member n = registered(gym, registerMember(phone, PASSWORD).path("accessToken").asString());
		UUID pass = holdPass(gym, n);
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 3, true);
		UUID full = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 1, 3, true);
		Member o = registered(gym);
		bookOk(o, full, holdPass(gym, o));
		UUID[] r = Stream.generate(UUID::randomUUID).limit(5).toArray(UUID[]::new);
		Reply booked = book(n.token(), lesson, pass, r[0]);
		Reply queued = joinWaitlist(n.token(), full, pass, r[1]);
		Reply held = createHold(n.token(), pass, today().plusDays(12), today().plusDays(13), r[2]);
		UUID holdId = UUID.fromString(data(held).path("holdId").asString());
		Reply unheld = cancelHold(n.token(), holdId, r[3]);
		String visitor = newMemberToken();
		Reply joined = requestJoin(visitor, c, r[4]);
		for (Reply reply : List.of(booked, queued, held, unheld, joined)) {
			ok(reply);
		}
		ok(suspend(c, 1));
		String before = everything();
		// 정지 전에 성공한 요청의 재전송과 X8은 막힌 동작이라도 원래 결과다.
		assertThat(data(book(n.token(), lesson, pass, r[0]))).isEqualTo(booked.data());
		assertThat(data(joinWaitlist(n.token(), full, pass, r[1]))).isEqualTo(queued.data());
		assertThat(data(createHold(n.token(), pass, today().plusDays(12), today().plusDays(13), r[2]))).isEqualTo(held.data());
		assertThat(data(cancelHold(n.token(), holdId, r[3]))).isEqualTo(unheld.data());
		assertThat(data(requestJoin(visitor, c, r[4]))).isEqualTo(joined.data());
		Map<String, Object> target = map("classId", lesson, "passId", pass);
		assertThat(data(x8(n.token(), "book_class", r[0], null, target)).path("result")).isEqualTo(booked.data());
		assertThat(data(x8(visitor, "request_join", r[4], c, map("termId", TERM_CENTER_SHARE))).path("result"))
			.isEqualTo(joined.data());
		assertThat(data(x8(n.token(), "book_class", UUID.randomUUID(), null, target)).path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(everything()).isEqualTo(before);

		// 01~04·32·A1~A6·password-check·E1은 센터 상태와 무관하다. X1은 자료가 없으면 원래 503이다.
		ok(post("/api/v1/auth/phone-status", null, Map.of("phone", phone)));
		assertThat(call("GET", "/api/v1/app-versions/ios", null, null).status()).isIn(200, 503);
		JsonNode login = data(login(phone, PASSWORD));
		String token = data(refresh(login.path("refreshToken").asString())).path("accessToken").asString();
		assertThat(data(signupStatus(token)).path("registered").asBoolean()).isTrue();
		ok(call("PUT", "/api/v1/me/profile", token, map("name", "새 이름", "birthDate", "1999-01-01", "gender", "male",
				"requestId", UUID.randomUUID())));
		String device = data(registerDevice(token, "device-" + UUID.randomUUID(), "ios", false, UUID.randomUUID()))
			.path("deviceId").asString();
		ok(passwordCheck(token, PASSWORD));
		String next = newPhone();
		ok(call("POST", "/api/v1/auth/otp", token, Map.of("phone", next, "purpose", "change_phone")));
		ok(post("/api/v1/auth/phone-change", token, Map.of("phone", next, "code", lastCode(next, OtpPurpose.CHANGE_PHONE))));
		ok(logout(token, UUID.fromString(device)));
		// A1·A2·A4·03: 새 가입, A2·A4: 비밀번호 재설정.
		String joiner = registerMember(newPhone(), PASSWORD).path("accessToken").asString();
		assertThat(find(data(search(joiner, null)), "centerId", c).path("canRequestJoin").asBoolean(true)).isFalse();
	}

	@Test
	void waitsPastTheirDeadlineAndCancelLimitsKeepTheirUsualAnswers() throws Exception {
		Gym gym = newGym("회원 마감");
		UUID c = gym.center();
		Instant start = clock.base().plus(Duration.ofHours(4));
		Line v = line(gym, newMemberToken(), start);
		UUID free = newClassAt(gym, start.plus(Duration.ofHours(2)), start.plus(Duration.ofHours(3)), 2, 1, true);
		UUID none = newPass(gym, v.n(), 3, 0);
		UUID limited = bookOk(v.n(), free, none);
		ok(suspend(c, 1));
		assertFailure(cancelBooking(v.n().token(), limited, UUID.randomUUID()), 409, "CANCEL_LIMIT_EXCEEDED");
		assertThat(data(detail(v.n().token(), free)).path("canCancelBooking").asBoolean(true)).isFalse();
		moveTo(start.minus(Duration.ofHours(2)));
		assertFailure(cancelBooking(again(v.n()).token(), v.booking(), UUID.randomUUID()), 409, "CANCEL_CLOSED");
		// 마감 정각의 대기는 유효하지 않아 14도 닫히고 취소도 늦었다.
		closed(detail(again(v.w1()).token(), v.lesson()));
		closed(cancelWait(again(v.w1()).token(), v.b1(), UUID.randomUUID()));
		assertThat(bookingStatus(v.booking())).isEqualTo("confirmed");
	}

	// ---------------------------------------------------------------- 3.2 직원·앱 관리자

	private record Task(String op, Map<String, Object> input, boolean coach) {
	}

	private UUID coachId(UUID c) throws Exception {
		return coach(c, "schedule_read").accountId();
	}

	private int round;

	private UUID noticeId(Gym gym, String title) throws Exception {
		return UUID.fromString(data(business(gym.admin(), gym.center(), "publish_announcement", map("title", title, "body", "본문", "isPinned",
				false), UUID.randomUUID())).path("announcementId").asString());
	}

	/** 직원 변경 29개를 한 번씩 성공시킬 수 있는 독립된 대상. 사유는 앱 관리자에게만 붙인다. */
	private List<Task> tasks(Gym gym) throws Exception {
		UUID c = gym.center();
		Member n = registered(gym);
		Member b = registered(gym);
		Member w = registered(gym);
		Member out = registered(gym);
		UUID lesson = newClassAt(gym, threeDays(), threeDays().plusSeconds(3000), 1, 3, true);
		UUID room = newClassAt(gym, threeDays().plusSeconds(7200), threeDays().plusSeconds(9000), 3, 3, true);
		UUID spare = newClassAt(gym, threeDays().plusSeconds(10800), threeDays().plusSeconds(12600), 3, 3, true);
		UUID booking = bookOk(b, lesson, holdPass(gym, b));
		UUID wait = waitOk(w, lesson, holdPass(gym, w));
		UUID held = holdPass(gym, n);
		UUID hold = holdOk(n, held, today().plusDays(10), today().plusDays(11));
		UUID idle = coachId(c);
		ok(business(gym.admin(), c, "deactivate_coach", map("accountId", idle, "expectedVersion", 1), UUID.randomUUID()));
		UUID ask = join(newMemberToken(), c);
		JsonNode review = data(candidates(gym.admin(), c, ask));
		Map<String, Object> pass = passBody(n.centerMemberId(), "count", 5, null, today(), today().plusDays(9),
				List.of(gym.classType()));
		pass.remove("requestId");
		Map<String, Object> lessonBody = lessonBody(gym.classType(), "새 수업", threeDays(), threeDays().plusSeconds(3000), 2, 1, true);
		lessonBody.remove("requestId");
		UUID form = templateOk(gym.admin(), c, gym.classType(), "정지 전 템플릿");
		UUID spareForm = templateOk(gym.admin(), c, gym.classType(), "지울 템플릿");
		Map<String, Object> changed = template(gym.classType(), "고친 템플릿");
		changed.put("classTemplateId", form);
		UUID post = noticeId(gym, "정지 전 공지");
		UUID sparePost = noticeId(gym, "지울 공지");
		// 같은 값은 입력 오류라 부를 때마다 다른 값을 만든다.
		int remind = Integer.parseInt(text("select remind_before_min from app.center_settings where center_id=?", c)) + ++round;
		return List.of(
				new Task("approve_join", map("joinRequestId", ask, "mode", "new", "review", review.path("review").asString(),
						"centerMemberId", null, "previousSnapshotId", null, "confirmed", true), true),
				new Task("reject_join", map("joinRequestId", join(newMemberToken(), c)), true),
				new Task("admin_disconnect", map("centerMemberId", out.centerMemberId()), false),
				new Task("create_class_type", map("name", "요가"), true), new Task("create_class", lessonBody, true),
				new Task("update_class", map("classId", spare, "title", "고친 수업"), true),
				new Task("change_capacity", map("classId", spare, "capacity", 4, "waitCapacity", 1), false),
				new Task("cancel_class", map("classId", spare), true),
				new Task("issue_pass", pass, true), new Task("revoke_pass", map("passId", holdPass(gym, n)), true),
				new Task("change_pass_end", map("passId", holdPass(gym, n), "endsOn", today().plusDays(20).toString()), false),
				new Task("adjust_uses", map("passId", holdPass(gym, n), "delta", 2, "note", WHY), false),
				new Task("admin_create_hold", map("passId", holdPass(gym, n), "startsOn", today().plusDays(3).toString(), "requestedEnd",
						today().plusDays(4).toString()), true),
				new Task("admin_cancel_hold", map("holdId", hold), false),
				new Task("admin_book", map("centerMemberId", n.centerMemberId(), "classId", room, "passId", held), false),
				new Task("admin_cancel_wait", map("bookingId", wait), false),
				new Task("admin_cancel_booking", cancelInput(c, b.centerMemberId(), booking), true),
				new Task("issue_coach", map("loginId", "new." + UUID.randomUUID().toString().substring(0, 18), "permissions",
						List.of("schedule_read")), false),
				new Task("replace_coach_permissions", map("accountId", coachId(c), "expectedVersion", 1, "permissions",
						List.of("notice_read")), false),
				new Task("reset_coach", map("accountId", coachId(c), "expectedVersion", 1), false),
				new Task("deactivate_coach", map("accountId", coachId(c), "expectedVersion", 1), false),
				new Task("reactivate_coach", map("accountId", idle, "expectedVersion", 2, "permissions", List.of("notice_read")), false),
				new Task("publish_announcement", map("title", "정지 전후 공지", "body", "본문", "isPinned", false), true),
				new Task("update_announcement", map("announcementId", post, "title", "고친 공지", "body", "본문", "isPinned", true), true),
				new Task("delete_announcement", map("announcementId", sparePost), true),
				new Task("update_center_settings", map("openBeforeMin", 10080, "bookBeforeMin", 60, "cancelBeforeMin", 120,
						"remindBeforeMin", remind, "waitCapacity", 5), false),
				new Task("create_class_template", template(gym.classType(), "새 템플릿"), true),
				new Task("update_class_template", changed, true),
				new Task("delete_class_template", map("classTemplateId", spareForm), true));
	}

	/** 발급 응답의 임시 비밀번호는 한 번만 나오므로 대상 ID만 견준다. */
	private static String target(JsonNode result) {
		return result.has("accountId") ? result.path("accountId").asString() : result.toString();
	}

	@Test
	void everyStaffChangeIsRefusedWhileReadsResendsAndTheAppAdminContinue() throws Exception {
		Gym gym = newGym("직원 표");
		UUID c = gym.center();
		Admin head = gym.admin();
		Admin worker = coach(c, ALL_PERMISSIONS.toArray(String[]::new));
		// 정지 전에 성공한 29개.
		List<Task> earlier = tasks(gym);
		List<UUID> keys = new ArrayList<>();
		List<String> results = new ArrayList<>();
		for (Task task : earlier) {
			UUID r = UUID.randomUUID();
			keys.add(r);
			results.add(target(data(business(head, c, task.op(), task.input(), r))));
		}
		assertThat(earlier).hasSize(29);
		List<Task> later = tasks(gym);
		Gym other = newGym("다른 센터");
		UUID lesson = newClassAt(gym, threeDays().plusSeconds(20000), threeDays().plusSeconds(23000), 1, 3, true);
		Member seen = registered(gym);
		UUID ask = join(newMemberToken(), c);
		UUID linked = join(newMemberToken(), c);
		approveOk(head, c, linked);
		List<String> reads = List.of("/join-requests", "/join-requests/" + ask + "/link-candidates",
				"/join-requests/" + linked + "/link", "/members/" + seen.centerMemberId(), "/classes/" + lesson + "/roster",
				"/coaches", "/coaches/" + worker.accountId(), "/staff-history", "/settings", "/class-templates");
		List<JsonNode> before = new ArrayList<>();
		for (Admin actor : List.of(head, worker, app)) {
			for (String path : reads) {
				before.add(call("GET", adminBase(c) + path, actor.token(), null).body());
			}
		}
		ok(suspend(c, 1));

		// X3·35·X4·X5·X6·ST1·ST-history·Y7·TM1은 세 주체 모두 정지 전과 같은 응답이다(코치의 ST1과 Y7은 원래 거절).
		int i = 0;
		for (Admin actor : List.of(head, worker, app)) {
			for (String path : reads) {
				Reply reply = call("GET", adminBase(c) + path, actor.token(), null);
				if (actor == worker && (path.startsWith("/coaches") || path.equals("/settings"))) {
					denied(reply);
				}
				else {
					ok(reply);
				}
				assertThat(reply.body()).isEqualTo(before.get(i++));
				assertThat(reply.raw().body()).doesNotContain(WHY, app.accountId().toString());
			}
		}
		String still = everything();
		for (int k = 0; k < earlier.size(); k++) {
			Task task = earlier.get(k);
			assertThat(target(data(business(head, c, task.op(), task.input(), keys.get(k))))).as(task.op()).isEqualTo(results.get(k));
			JsonNode known = data(x8(head.token(), task.op(), keys.get(k), c, task.input()));
			assertThat(known.path("state").asString()).as(task.op()).isEqualTo("DONE");
			assertThat(target(known.path("result"))).as(task.op()).isEqualTo(results.get(k));
		}
		for (Task task : later) {
			closed(business(head, c, task.op(), task.input(), UUID.randomUUID()));
			Reply byCoach = business(worker, c, task.op(), task.input(), UUID.randomUUID());
			if (task.coach()) {
				closed(byCoach);
			}
			else {
				denied(byCoach);
			}
			assertThat(data(x8(head.token(), task.op(), UUID.randomUUID(), c, task.input())).path("state").asString())
				.as(task.op()).isEqualTo("UNKNOWN");
		}
		assertThat(everything()).isEqualTo(still);

		// 앱 관리자는 같은 대상을 정상 처리하고, 다른 센터의 직원에게는 영향이 없다.
		for (Task task : later) {
			Map<String, Object> input = new LinkedHashMap<>(task.input());
			if (List.of("admin_disconnect", "revoke_pass", "change_pass_end", "replace_coach_permissions", "reset_coach",
					"deactivate_coach", "reactivate_coach").contains(task.op())) {
				input.put("reason", WHY);
			}
			if (task.op().equals("cancel_class")) {
				input.putAll(map("expectedConfirmedCount", 0, "expectedWaitingCount", 0));
			}
			UUID r = UUID.randomUUID();
			String done = target(data(business(app, c, task.op(), input, r)));
			assertThat(target(data(x8(app.token(), task.op(), r, c, input)).path("result"))).as(task.op()).isEqualTo(done);
		}
		assertThat(notifications(c, "promoted")).isEqualTo(count("select count(*) from app.bookings where center_id=? "
				+ "and confirmed_via='automatic'", c));
		assertHoldInvariants(c);
		ok(business(other.admin(), other.center(), "create_class_type", map("name", "다른 종류"), UUID.randomUUID()));
		ok(resume(c, 2));
		ok(business(head, c, "create_class_type", map("name", "복구 뒤"), UUID.randomUUID()));
	}

	@Test
	void accountAndPlatformCallsAreUnaffected() throws Exception {
		Gym gym = newGym("관리자 계정");
		UUID c = gym.center();
		UUID headAccount = gym.admin().accountId();
		ok(suspend(c, 1));
		// 새 호출과 고유 업무: 상세·생성·수정, AM3, AM6, 최고 관리자 초기화.
		Map<String, Object> basic = map("name", "정지 중 수정", "address", "", "phone", "", "openingHours", "", "description", "");
		ok(call("PUT", CENTERS + "/" + c, app.token(), withKey(basic)));
		assertThat(platformCenter(c).path("name").asString()).isEqualTo("정지 중 수정");
		assertThat(stateOf(c)).isEqualTo("suspended:2");
		Map<String, Object> full = new LinkedHashMap<>(basic);
		full.putAll(map("openBeforeMin", 100, "bookBeforeMin", 10, "cancelBeforeMin", 10, "remindBeforeMin", 10, "waitCapacity", 1));
		UUID made = UUID.fromString(data(post(CENTERS, app.token(), withKey(full))).path("centerId").asString());
		assertThat(platformCenter(made).path("centerStatus").asString()).isEqualTo("active");
		assertThat(platformCenter(made).path("statusVersion").asInt()).isOne();
		// 미발급 센터도 정지할 수 있고 회원에게는 계속 없는 센터다.
		ok(suspend(made, 1));
		String member = newMemberToken();
		assertThat(find(data(search(member, null)), "centerId", made)).isNull();
		denied(requestJoin(member, made, UUID.randomUUID()));
		String loginId = "head." + UUID.randomUUID().toString().substring(0, 18);
		JsonNode issued = data(post(CENTERS + "/" + made + "/head", app.token(), withKey(map("loginId", loginId))));
		assertThat(find(data(search(member, null)), "centerId", made).path("canRequestJoin").asBoolean(true)).isFalse();
		closed(requestJoin(member, made, UUID.randomUUID()));
		ok(call("GET", "/api/v1/admin/platform/accounts", app.token(), null));
		ok(call("GET", "/api/v1/admin/platform/accounts/" + headAccount, app.token(), null));
		for (Admin staff : List.of(gym.admin(), coach(c))) {
			for (String path : List.of(CENTERS, CENTERS + "/" + c, "/api/v1/admin/platform/accounts",
					"/api/v1/admin/platform/accounts/" + headAccount)) {
				denied(call("GET", path, staff.token(), null));
			}
			denied(post(CENTERS, staff.token(), withKey(full)));
			denied(call("PUT", CENTERS + "/" + c, staff.token(), withKey(basic)));
			denied(post(CENTERS + "/" + c + "/head", staff.token(), withKey(map("loginId", "x" + loginId.substring(6)))));
			denied(post("/api/v1/admin/platform/accounts/" + headAccount + "/reset", staff.token(),
					withKey(map("expectedVersion", 1, "reason", WHY))));
			ok(call("GET", "/api/v1/admin/auth/me", staff.token(), null));
		}
		assertThat(data(call("GET", "/api/v1/admin/me/centers", app.token(), null)).size()).isZero();
		ok(call("GET", "/api/v1/admin/auth/me", app.token(), null));

		// AM1: 정지 센터의 최고 관리자가 임시 로그인, 최초 변경, 로그인, 갱신, 확인, 변경, 로그아웃까지 마친다.
		JsonNode first = data(admin("POST", "login", null, null, Map.of("loginId", loginId, "password",
				issued.path("temporaryPassword").asString())));
		assertThat(first.path("passwordChangeRequired").asBoolean()).isTrue();
		ok(admin("PUT", "initial-password", first.path("accessToken").asString(), null, Map.of("password", PASSWORD)));
		Reply login = admin("POST", "login", null, null, Map.of("loginId", loginId, "password", PASSWORD));
		ok(login);
		String cookie = login.raw().headers().firstValue("set-cookie").orElseThrow().split(";")[0];
		String token = data(admin("POST", "refresh", null, cookie, null)).path("accessToken").asString();
		assertThat(data(call("GET", "/api/v1/admin/me/centers", token, null)).get(0).path("centerStatus").asString())
			.isEqualTo("suspended");
		ok(admin("POST", "password-check", token, null, Map.of("password", PASSWORD)));
		ok(admin("PUT", "password", token, null, Map.of("password", "Xyz98765!")));
		ok(admin("POST", "logout", token, null, null));
		ok(post("/api/v1/admin/platform/accounts/" + headAccount + "/reset", app.token(),
				withKey(map("expectedVersion", 1, "reason", WHY))));
	}

	private static Map<String, Object> withKey(Map<String, Object> input) {
		Map<String, Object> out = new LinkedHashMap<>(input);
		out.put("requestId", UUID.randomUUID());
		return out;
	}

	/** AM1은 Origin과 전용 헤더를 요구한다. */
	private Reply admin(String method, String path, String token, String cookie, Object body) throws Exception {
		var request = HttpRequest.newBuilder(URI.create("http://localhost:" + this.port + "/api/v1/admin/auth/" + path))
			.header("Content-Type", "application/json").header("Origin", "http://localhost:5173").header("X-Admin-Request", "1");
		if (token != null) {
			request.header("Authorization", "Bearer " + token);
		}
		if (cookie != null) {
			request.header("Cookie", cookie);
		}
		request.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
				: HttpRequest.BodyPublishers.ofString(this.objectMapper.writeValueAsString(body)));
		var response = this.http.send(request.build(), HttpResponse.BodyHandlers.ofString());
		return new Reply(response.statusCode(), this.objectMapper.readTree(response.body()), response);
	}

	// ---------------------------------------------------------------- 승격 정지

	/** 자리를 비우는 여덟 경로. 정지 중에는 승격 0건, 복구하면 첫 대기부터 채운다. */
	@ParameterizedTest
	@ValueSource(strings = { "23", "51", "12", "38", "34", "46", "47", "49" })
	void noFreedSeatIsFilledWhileSuspended(String how) throws Exception {
		Gym gym = newGym("승격 " + how);
		UUID c = gym.center();
		boolean hold = how.equals("49");
		Line v = hold ? heldLine(gym) : line(gym, newMemberToken(), threeDays());
		ok(suspend(c, 1));
		UUID m = v.n().centerMemberId();
		Reply freed = switch (how) {
			case "23" -> cancelBooking(v.n().token(), v.booking(), UUID.randomUUID());
			case "51" -> business(app, c, "admin_cancel_booking", cancelInput(c, m, v.booking()), UUID.randomUUID());
			case "12" -> leave(v.n().token(), c, UUID.randomUUID());
			case "38" -> business(app, c, "admin_disconnect", map("centerMemberId", m, "reason", WHY), UUID.randomUUID());
			case "34" -> withdrawNow(v.n().token());
			case "46" -> business(app, c, "revoke_pass", map("passId", v.pass(), "reason", WHY), UUID.randomUUID());
			case "47" -> business(app, c, "change_pass_end", map("passId", v.pass(), "endsOn", today().plusDays(1).toString(),
					"reason", WHY), UUID.randomUUID());
			default -> business(app, c, "admin_cancel_hold", map("holdId", UUID.fromString(text(
					"select id from app.pass_holds where pass_id=?", v.pass()))), UUID.randomUUID());
		};
		ok(freed);
		assertThat(bookingStatus(v.booking())).isEqualTo("cancelled");
		assertThat(ledger(v.booking(), "refund")).isOne();
		assertStillWaiting(v);
		ok(resume(c, 2));
		assertFirstPromotedOnce(v);
		assertHoldInvariants(c);
	}

	/** 홀딩으로 늘어난 기간에 잡은 예약. 홀딩을 취소하면 기간 밖이 되어 정리된다. */
	private Line heldLine(Gym gym) throws Exception {
		Instant start = threeDays();
		UUID lesson = newClassAt(gym, start, start.plusSeconds(3000), 1, null, true);
		Member n = registered(gym);
		UUID pass = passWith(gym, n, "count", 5, null, today(), today().plusDays(2), 5, 1);
		holdOk(n, pass, today().plusDays(1), today().plusDays(2));
		UUID booking = bookOk(n, lesson, pass);
		Member w1 = registered(gym);
		Member w2 = registered(gym);
		UUID p1 = newPass(gym, w1, 3, null);
		UUID p2 = newPass(gym, w2, 3, null);
		return new Line(gym, lesson, n, pass, booking, w1, p1, waitOk(w1, lesson, p1), w2, p2, waitOk(w2, lesson, p2));
	}

	@Test
	void withdrawalPromotesOnlyInTheCentersThatAreOpen() throws Exception {
		String token = newMemberToken();
		Line shut = line(newGym("탈퇴 정지"), token, threeDays());
		Line open = line(newGym("탈퇴 운영"), token, threeDays().plusSeconds(7200));
		ok(suspend(shut.gym().center(), 1));
		ok(withdrawNow(token));
		assertThat(bookingStatus(shut.booking())).isEqualTo("cancelled");
		assertThat(bookingStatus(open.booking())).isEqualTo("cancelled");
		assertStillWaiting(shut);
		assertFirstPromotedOnce(open);
	}

	// ---------------------------------------------------------------- 복구

	/** 예약 마감이 취소 마감보다 한 시간 이른 수업. 취소 마감 전까지만 채운다. */
	@ParameterizedTest
	@CsvSource({ "5400,true", "7199,true", "7200,false" })
	void resumeFillsOnlyBeforeTheCancelDeadline(int seconds, boolean filled) throws Exception {
		Gym gym = newGym("복구 마감");
		UUID c = gym.center();
		sql("update app.center_settings set book_before_min=120,cancel_before_min=60 where center_id=?", c);
		Instant t0 = clock.base();
		Line v = line(gym, newMemberToken(), t0.plus(Duration.ofHours(3)));
		assertThat(text("select booking_closes_at=? and cancel_closes_at=? from app.classes where id=?", odt(t0.plusSeconds(3600)),
				odt(t0.plusSeconds(7200)), v.lesson())).isEqualTo("t");
		ok(suspend(c, 1));
		ok(cancelBooking(v.n().token(), v.booking(), UUID.randomUUID()));
		moveTo(t0.plusSeconds(seconds));
		ok(resume(c, 2));
		if (filled) {
			assertFirstPromotedOnce(v);
			return;
		}
		for (UUID b : List.of(v.b1(), v.b2())) {
			assertThat(closeOf(b)).isEqualTo("expired/deadline");
		}
		assertThat(notifications(c, "wait_ended")).isEqualTo(2);
		assertThat(notifications(c, "promoted")).isZero();
		assertThat(remaining(v.p1())).isEqualTo(3);
	}

	@Test
	void resumeChecksEligibilityAgainAndFillsClassesInStartOrder() throws Exception {
		Gym gym = newGym("복구 순서");
		UUID c = gym.center();
		Member n = registered(gym);
		UUID keep = holdPass(gym, n);
		Instant day = threeDays();
		// 늦은 수업을 먼저 만들고 먼저 기다린다. 차례는 만든 순서가 아니라 시작 순서다.
		UUID late = newClassAt(gym, day.plusSeconds(7200), day.plusSeconds(9000), 1, 5, true);
		UUID early = newClassAt(gym, day, day.plusSeconds(1800), 1, 5, true);
		UUID bLate = bookOk(n, late, keep);
		UUID bEarly = bookOk(n, early, keep);
		Member single = registered(gym);
		UUID one = newPass(gym, single, 1, null);
		UUID singleLate = waitOk(single, late, one);
		UUID singleEarly = waitOk(single, early, one);
		Member next = registered(gym);
		UUID np = newPass(gym, next, 5, null);
		UUID nextLate = waitOk(next, late, np);
		// 정지 중 앱 관리자가 권을 회수한 사람은 첫 순번이어도 탈락하고 다음 사람이 된다.
		UUID third = newClassAt(gym, day.plusSeconds(20000), day.plusSeconds(23000), 1, 5, true);
		UUID bThird = bookOk(n, third, keep);
		Member spent = registered(gym);
		UUID spentPass = newPass(gym, spent, 1, null);
		UUID spentWait = waitOk(spent, third, spentPass);
		UUID nextThird = waitOk(next, third, np);
		ok(suspend(c, 1));
		for (UUID b : List.of(bLate, bEarly, bThird)) {
			ok(cancelBooking(n.token(), b, UUID.randomUUID()));
		}
		ok(business(app, c, "adjust_uses", map("passId", spentPass, "delta", -1, "note", WHY), UUID.randomUUID()));
		UUID r = UUID.randomUUID();
		Reply done = change(app.token(), c, RESUME, state(2), r);
		ok(done);
		assertThat(bookingStatus(singleEarly)).isEqualTo("confirmed");
		assertThat(remaining(one)).isZero();
		assertThat(closeOf(singleLate)).isEqualTo("expired/ineligible");
		assertThat(bookingStatus(nextLate)).isEqualTo("confirmed");
		assertThat(closeOf(spentWait)).isEqualTo("expired/ineligible");
		assertThat(bookingStatus(nextThird)).isEqualTo("confirmed");
		assertThat(remaining(np)).isEqualTo(3);
		assertThat(notifications(c, "promoted")).isEqualTo(3);
		assertThat(notifications(c, "wait_ended")).isEqualTo(2);
		String before = everything();
		// 같은 요청의 재전송·X8과 다른 요청의 중복 복구는 다시 승격하지 않는다.
		assertThat(data(change(app.token(), c, RESUME, state(2), r))).isEqualTo(done.data());
		assertThat(data(x8(app.token(), RESUME, r, c, state(2))).path("state").asString()).isEqualTo("DONE");
		closed(resume(c, 2));
		closed(resume(c, 3));
		assertThat(everything()).isEqualTo(before);
		assertHoldInvariants(c);
	}

	@Test
	void aFailureInAnyClassRollsBackTheWholeResume() throws Exception {
		Gym gym = newGym("복구 장애");
		UUID c = gym.center();
		Line first = line(gym, newMemberToken(), threeDays());
		Line second = line(gym, newMemberToken(), threeDays().plusSeconds(7200));
		ok(suspend(c, 1));
		ok(cancelBooking(first.n().token(), first.booking(), UUID.randomUUID()));
		ok(cancelBooking(second.n().token(), second.booking(), UUID.randomUUID()));
		String before = everything();
		UUID r = UUID.randomUUID();
		sql("""
				create function private.test_resume_failure() returns trigger language plpgsql as $$
				begin raise exception 'test failure'; end $$""");
		try {
			sql("create trigger test_resume before insert on app.notifications for each row when (new.kind='promoted' "
					+ "and new.class_id='" + second.lesson() + "') execute function private.test_resume_failure()");
			assertThat(change(app.token(), c, RESUME, state(2), r).status()).isGreaterThanOrEqualTo(500);
			assertThat(everything()).isEqualTo(before);
			assertThat(stateOf(c)).isEqualTo("suspended:2");
			assertThat(data(x8(app.token(), RESUME, r, c, state(2))).path("state").asString()).isEqualTo("UNKNOWN");
		}
		finally {
			sql("drop trigger if exists test_resume on app.notifications");
			sql("drop function private.test_resume_failure()");
		}
		ok(change(app.token(), c, RESUME, state(2), r));
		assertThat(bookingStatus(first.b1())).isEqualTo("confirmed");
		assertThat(bookingStatus(second.b1())).isEqualTo("confirmed");
		assertThat(notifications(c, "promoted")).isEqualTo(2);
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- 마감·정기 작업

	private int job(UUID c, String name, Instant at) throws Exception {
		try (Connection db = appConnection(); var ps = db.prepareStatement("select private.call_system_command(?,?,?)")) {
			ps.setObject(1, odt(at));
			ps.setString(2, name);
			ps.setObject(3, c);
			var rs = ps.executeQuery();
			rs.next();
			return rs.getInt(1);
		}
	}

	@Test
	void theDeadlineStillEndsWaitsOnceAndRemindersContinue() throws Exception {
		Instant t0 = clock.base();
		Gym gym = newGym("정지 마감");
		UUID c = gym.center();
		Line v = line(gym, newMemberToken(), t0.plus(Duration.ofHours(3)));
		ok(suspend(c, 1));
		assertThat(job(c, "expire_waits", t0.plusSeconds(3599))).isZero();
		assertStillWaiting(v);
		Instant deadline = t0.plusSeconds(3600);
		moveTo(deadline);
		assertThat(job(c, "expire_waits", deadline)).isEqualTo(2);
		assertThat(job(c, "expire_waits", deadline)).isZero();
		// 업무 전 정리(회원 취소·앱 관리자 업무)가 겹쳐도 다시 끝내지 않는다.
		assertFailure(cancelBooking(again(v.n()).token(), v.booking(), UUID.randomUUID()), 409, "CANCEL_CLOSED");
		ok(business(app, c, "create_class_type", map("name", "정리"), UUID.randomUUID()));
		ok(resume(c, 2));
		for (UUID b : List.of(v.b1(), v.b2())) {
			assertThat(closeOf(b)).isEqualTo("expired/deadline");
			assertThat(count("select count(*) from app.booking_events where booking_id=? and event_kind='expire'", b)).isOne();
		}
		assertThat(notifications(c, "wait_ended")).isEqualTo(2);
		ok(suspend(c, 3));
		Instant remind = t0.plus(Duration.ofHours(2));
		moveTo(remind);
		assertThat(job(c, "remind_classes", remind)).isOne();
		assertThat(notifications(c, "class_reminder")).isOne();
		assertThat(text("select string_agg(ends_on::text,',' order by id) from app.passes where center_id=? and id=?", c, v.pass()))
			.isEqualTo(java.time.LocalDate.ofInstant(t0, SEOUL).plusDays(30).toString());
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void databaseRightsStayMinimal() throws Exception {
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace,'core'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isZero();
		assertThat(text("""
				select string_agg(p.proname||':'||pg_get_userbyid(p.proowner)||':'||p.prosecdef||':'
				  ||coalesce((select string_agg(r.rolname,'+' order by r.rolname) from pg_roles r where r.rolname like 'gym\\_%'
				       and r.rolname not in ('gym_deploy',pg_get_userbyid(p.proowner)) and has_function_privilege(r.rolname,p.oid,'EXECUTE')),'-'),
				  ',' order by p.proname) from pg_proc p where p.proname in ('admin_centers','center_active',
				  'member_center_active','require_active_center','resume_waitlists','set_center_status')
				  and p.proconfig[1]='search_path=""' and p.pronamespace in ('private'::regnamespace,'core'::regnamespace)"""))
			.isEqualTo("admin_centers:gym_auth:true:gym_app,center_active:gym_command_exec:false:-,"
					+ "member_center_active:gym_booking_read:false:-,require_active_center:gym_command_exec:false:-,"
					+ "resume_waitlists:gym_command_exec:true:gym_auth,set_center_status:gym_center_provision:true:gym_auth");
		assertThat(text("""
				select string_agg(grantee||':'||privilege_type||':'||column_name,',' order by grantee,column_name,privilege_type)
				from information_schema.column_privileges where table_schema='app' and table_name='centers'
				  and column_name in ('status','status_version') and grantee<>'gym_deploy'""")).isEqualTo(
				"gym_auth:SELECT:status,gym_auth:SELECT:status_version,gym_booking_read:SELECT:status,"
						+ "gym_center_provision:SELECT:status,gym_center_provision:UPDATE:status,"
						+ "gym_center_provision:SELECT:status_version,gym_center_provision:UPDATE:status_version,"
						+ "gym_command_exec:SELECT:status,gym_member_read:SELECT:status");
		assertThat(count("select count(*) from pg_class where oid in ('app.centers'::regclass,'private.center_actions'::regclass,"
				+ "'private.pending_commands'::regclass) and relrowsecurity and relforcerowsecurity")).isEqualTo(3);
		assertThat(count("""
				select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and (has_schema_privilege(r.rolname,'private','CREATE') or has_schema_privilege(r.rolname,'core','CREATE'))""")).isZero();
		UUID c = newGym("권한").center();
		for (String text : List.of("select status from app.centers", "update app.centers set status='suspended'",
				"select private.set_center_status('" + c + "',1,'suspended')", "select private.resume_waitlists('" + c + "',now())",
				"select core.center_active('" + c + "')", "select private.member_center_active('" + c + "')")) {
			assertThat(failure(true, text)).as(text).isEqualTo("42501");
		}
		String row = """
				insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,
				    reason,before_value,after_value) values (gen_random_uuid(),'%1$s','app_admin','%2$s',gen_random_uuid(),'%3$s','%1$s',
				    now(),%4$s,%5$s,%6$s)""";
		String on = "'{\"center_status\":\"active\",\"status_version\":1}'";
		String off = "'{\"center_status\":\"suspended\",\"status_version\":2}'";
		for (String[] v : new String[][] { { SUSPEND, "null", on, off }, { SUSPEND, "'  '", on, off }, { SUSPEND, "'x'", "null", off },
				{ SUSPEND, "'x'", off, on }, { RESUME, "'x'", on, off }, { "edit_center", "'x'", on, off },
				{ SUSPEND, "'x'", on, "'{\"center_status\":\"suspended\",\"status_version\":3}'" },
				{ SUSPEND, "'x'", on, "'{\"center_status\":\"suspended\",\"status_version\":2,\"name\":\"x\"}'" } }) {
			assertThat(failure(false, row.formatted(c, app.accountId(), v[0], v[1], v[2], v[3]))).as(String.join(",", v)).isEqualTo("23514");
		}
		assertThat(failure(false, "update app.centers set status='closed' where id='" + c + "'")).isEqualTo("23514");
		assertThat(failure(false, "update app.centers set status_version=0 where id='" + c + "'")).isEqualTo("23514");
	}

	private static String failure(boolean asApp, String text) throws Exception {
		try (Connection db = asApp ? appConnection() : deployConnection()) {
			exec(db, text);
			return "거절되지 않음";
		}
		catch (SQLException e) {
			return e.getSQLState();
		}
	}

}
