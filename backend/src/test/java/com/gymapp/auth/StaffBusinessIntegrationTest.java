package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.NullNode;

/** V20. 가상 계정·A와 S만 격리 DB에 준비하고 ST3, 업무, X8은 같은 로그인에서 HTTP로 호출한다. */
class StaffBusinessIntegrationTest extends HoldPassSupport {

	private static final String[] ALL = { "member_read", "application_manage", "schedule_read", "roster_read",
			"attendance_write", "notice_read", "notice_manage", "class_manage", "pass_read", "pass_manage",
			"booking_manage", "history_read" };

	private Admin coach(Gym gym, String... permissions) throws Exception {
		UUID u = UUID.randomUUID();
		UUID a = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			exec(db, "insert into private.accounts(id,kind,login_id) values (?,'admin',?)", u,
					"coach." + u.toString().substring(0, 20));
			exec(db, "insert into private.admin_memberships(account_id,center_id,role,permissions) "
					+ "values (?,?,'coach',?::text[])", u, gym.center(), db.createArrayOf("text", permissions));
		}
		grantAdmin(gym.center(), u, a);
		return adminSession(u, a);
	}

	private void replace(Gym gym, Admin coach, int version, String... permissions) throws Exception {
		ok(call("PUT", adminBase(gym.center()) + "/coaches/" + coach.accountId() + "/permissions", gym.admin().token(),
				Map.of("permissions", permissions, "expectedVersion", version, "requestId", UUID.randomUUID())));
	}

	private Reply details(Gym gym, Admin actor, Member m) throws Exception {
		return call("GET", adminBase(gym.center()) + "/members/" + m.centerMemberId(), actor.token(), null);
	}

	private Reply roster(Gym gym, Admin actor, UUID lesson) throws Exception {
		return call("GET", adminBase(gym.center()) + "/classes/" + lesson + "/roster", actor.token(), null);
	}

	private static JsonNode data(Reply reply) {
		ok(reply);
		return reply.data();
	}

	private static void denied(Reply reply) {
		assertFailure(reply, 403, "ACCESS_DENIED");
	}

	@Test
	void applicationReviewDecisionAndResultUseCurrentPermissionAndCenter() throws Exception {
		Gym gym = newGym("신청");
		UUID c = gym.center();
		Admin a = coach(gym, "member_read");
		String user = newMemberToken();
		UUID j = join(user, c);
		UUID r = UUID.randomUUID();
		denied(listJoins(a, c));
		denied(candidates(a, c, j));
		denied(approve(a, c, j, "new", "x", null, null, r));
		denied(reject(a, c, j, r));
		replace(gym, a, 1, "member_read", "application_manage");
		UUID other = provisionCenter("다른 지점");
		newAdmin(other);
		denied(listJoins(a, other));
		denied(candidates(a, c, join(newMemberToken(), other)));
		var first = data(listJoins(a, c)).get(0);
		assertThat(first.path("requestedAt").asString()).isEqualTo(
				text("select private.utc_text(created_at) from app.join_requests where id=?", j));
		var review = data(candidates(a, c, j));
		assertThat(review.path("profileVersion")).isEqualTo(first.path("profileVersion"));
		assertThat(review.propertyNames()).containsExactlyInAnyOrder("profileVersion", "mode", "review", "candidates");
		ok(reject(a, c, j, r));
		var original = Map.<String, Object>of("joinRequestId", j);
		assertThat(data(x8(a.token(), "reject_join", r, c, original)).path("result").path("joinRequestId").asString())
			.isEqualTo(j.toString());
		ok(deleteRejected(user, c, j, UUID.randomUUID()));
		assertThat(data(x8(a.token(), "reject_join", r, c, original)).path("result").size()).isZero();
		UUID accepted = join(user, c);
		approveOk(a, c, accepted);
		var m = new Member(user, UUID.fromString(data(approvedLink(a, c, accepted)).path("centerMemberId").asString()));
		assertThat(data(details(gym, a, m)).has("passes")).isFalse();
		replace(gym, a, 2, "member_read");
		denied(approvedLink(a, c, accepted));
		denied(reject(a, c, j, r));
		denied(x8(a.token(), "reject_join", r, c, original));
	}

	@Test
	void deletingAJoinDoesNotEraseUnrelatedReferencesWithTheSameUuid() throws Exception {
		Gym gym = newGym("참조 보호");
		String member = newMemberToken();
		UUID id = join(member, gym.center());
		UUID r = UUID.randomUUID();
		// 25는 서로 다른 표의 UUID를 같은 열에 보관한다. 시험 DB에서 같은 값인 계정 결과를 만든다.
		try (Connection db = deployConnection()) {
			exec(db, """
					insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
					values ('admin',?,'issue_coach',?,sha256('test'::bytea),'OK',?)
					""", gym.admin().adminId(), r, id);
		}
		ok(cancelJoin(member, gym.center(), id, UUID.randomUUID()));
		assertThat(text("select result_ref from app.command_results where request_id=?", r)).isEqualTo(id.toString());
		assertThat(count("select count(*) from app.command_results where operation='request_join' and result_ref=?", id))
			.isZero();
	}

	@Test
	void memberAndRosterReturnOnlyTheSelectedFields() throws Exception {
		Gym gym = newGym("조회");
		Admin a = coach(gym, "schedule_read");
		Member n = registered(gym);
		Member w = registered(gym);
		UUID l = newClass(gym, Duration.ofHours(4), 1, 2);
		UUID b = bookOk(n, l, holdPass(gym, n));
		waitOk(w, l, holdPass(gym, w));
		denied(roster(gym, a, l));
		denied(details(gym, a, n));
		replace(gym, a, 1, "schedule_read", "roster_read", "attendance_write", "notice_read");
		var list = data(roster(gym, a, l));
		for (String group : List.of("confirmed", "waiting")) {
			var item = list.path(group).get(0);
			assertThat(item.propertyNames()).containsExactlyInAnyOrder("bookingId", "centerMemberId", "name",
					"attendance", "waitNo", "status");
			assertThat(item.path("name").asString()).isEqualTo(text("select u.name from app.members u "
					+ "join app.center_members m on m.member_id=u.id where m.id=?::uuid", item.path("centerMemberId").asString()));
		}
		denied(details(gym, a, n));
		replace(gym, a, 2, "member_read");
		var detail = data(details(gym, a, n));
		assertThat(detail.propertyNames()).containsExactlyInAnyOrder("centerMemberId", "name", "phone", "birthDate",
				"gender", "today", "status", "bookings");
		var row = detail.path("bookings").get(0);
		assertThat(row.propertyNames()).containsExactlyInAnyOrder("title", "startsAt", "endsAt", "status", "attendance");
		assertThat(row.path("title").asString()).isEqualTo(text("select title from app.classes where id=?", l));
		replace(gym, a, 3, "member_read", "pass_read", "schedule_read", "roster_read");
		var full = data(details(gym, a, n));
		assertThat(full.path("passes").get(0).path("history").size()).isOne();
		assertThat(full.path("bookings").get(0).propertyNames()).contains("passId", "classId").doesNotContain("bookingId");
		replace(gym, a, 4, ALL);
		var both = data(details(gym, a, n)).path("bookings").get(0);
		assertThat(both.path("bookingId").asString()).isEqualTo(b.toString());
		for (Admin actor : List.of(a, gym.admin())) {
			var roster = data(roster(gym, actor, l));
			assertThat(roster.toString()).doesNotContain("phone", "birthDate", "gender", "passId", "warningRequired", "noteRequired");
			assertThat(roster.path("confirmed").get(0).path("cancelReview")).isEqualTo(both.path("cancelReview"));
			assertThat(roster.path("waiting").get(0).has("cancelReview")).isFalse();
			assertThat(data(details(gym, actor, w)).path("bookings").get(0).has("cancelReview")).isFalse();
		}
		Gym other = newGym("다른 지점");
		denied(details(gym, a, registered(other)));
		denied(roster(gym, a, newClass(other, Duration.ofHours(4), 1, 2)));
		denied(roster(other, a, l));
	}

	@Test
	void classesPassesAndResultsAreIndependentEvenWhenTheSameCoachCreatedThem() throws Exception {
		Gym gym = newGym("수업과 권");
		UUID c = gym.center();
		Admin a = coach(gym, "schedule_read", "member_read", "pass_read", "history_read");
		Member n = registered(gym);
		UUID r = UUID.randomUUID();
		UUID p = holdPass(gym, n);
		var pass = passBody(n.centerMemberId(), "count", 4, 1, today(), today().plusDays(10), List.of(gym.classType()));
		Instant start = clock.base().plus(Duration.ofHours(4));
		var lesson = lessonBody(gym.classType(), "다른 강사", start, start.plus(Duration.ofHours(1)), 2, 1, true);
		denied(createClassType(a, c, "시범", r));
		denied(createClass(a, c, lesson));
		denied(issuePass(a, c, pass));
		denied(revokePass(a, c, p, r));
		replace(gym, a, 1, "class_manage", "schedule_read");
		ok(createClassType(a, c, "시범", r));
		ok(createClass(a, c, lesson));
		denied(issuePass(a, c, pass));
		denied(roster(gym, a, UUID.randomUUID()));
		var input = Map.<String, Object>of("name", "시범");
		assertThat(data(x8(a.token(), "create_class_type", r, c, input)).path("state").asString()).isEqualTo("DONE");
		denied(x8(a.token(), "create_class_type", r, provisionCenter("다른 지점"), input));
		replace(gym, a, 2, "member_read", "pass_read", "pass_manage");
		denied(createClassType(a, c, "시범", r));
		denied(x8(a.token(), "create_class_type", r, c, input));
		ok(issuePass(a, c, pass));
		ok(revokePass(a, c, p, r));
		var revoke = Map.<String, Object>of("passId", p);
		assertThat(data(x8(a.token(), "revoke_pass", r, c, revoke)).path("state").asString()).isEqualTo("DONE");
		replace(gym, a, 3, "member_read", "pass_read");
		denied(x8(a.token(), "revoke_pass", r, c, revoke));
		denied(revokePass(a, c, p, r));
		replace(gym, a, 4, ALL);
		revokeAdmin(c, a.adminId());
		denied(x8(a.token(), "revoke_pass", r, c, revoke));
		denied(details(gym, a, n));
		grantAdmin(c, a.accountId(), UUID.randomUUID());
		assertThat(data(x8(a.token(), "revoke_pass", r, c, revoke)).path("state").asString()).isEqualTo("UNKNOWN");
	}

	@Test
	void allTwelveDoNotAuthorizeHeadOnlyActionsOrResultLookups() throws Exception {
		Gym gym = newGym("전용");
		UUID c = gym.center();
		Admin a = coach(gym, ALL);
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		UUID l = newClass(gym, Duration.ofHours(4), 1, 2);
		UUID r = UUID.randomUUID();
		denied(post(adminBase(c) + "/members/" + n.centerMemberId() + "/disconnect", a.token(), Map.of("requestId", r)));
		denied(changeEnd(a, c, p, today().plusDays(31), r));
		denied(adjustUses(a, c, p, 1, "조정", r));
		denied(adminCancelHold(a, c, UUID.randomUUID(), r));
		denied(adminBook(a, c, n.centerMemberId(), l, p, r));
		denied(adminCancelWait(a, c, UUID.randomUUID(), r));
		denied(call("PUT", adminBase(c) + "/classes/" + l + "/capacity", a.token(),
				Map.of("capacity", 2, "waitCapacity", 2, "requestId", r)));
		denied(call("GET", adminBase(c) + "/coaches", a.token(), null));
		for (String op : List.of("admin_disconnect", "change_pass_end", "adjust_uses", "admin_cancel_hold", "admin_book",
				"admin_cancel_wait", "change_capacity")) {
			denied(x8(a.token(), op, r, c, Map.of()));
		}
		assertThat(count("select count(*) from app.command_results where actor_id=?", a.adminId())).isZero();
	}

	private Reply cancel(Admin actor, UUID c, UUID b, UUID r, String review, boolean warning, String note) throws Exception {
		var body = new LinkedHashMap<String, Object>();
		body.put("requestId", r);
		body.put("cancelReview", review);
		body.put("warningConfirmed", warning);
		body.put("note", note);
		return post(adminBase(c) + "/bookings/" + b + "/cancel", actor.token(), body);
	}

	static Stream<Arguments> invalidCancelInputs() {
		var nil = NullNode.getInstance();
		return Stream.of(
				Arguments.of("head", Map.of("cancelReview", nil)),
				Arguments.of("head", Map.of("warningConfirmed", nil)),
				Arguments.of("head", Map.of("cancelReview", nil, "warningConfirmed", nil)),
				Arguments.of("coach", Map.of("note", 123)),
				Arguments.of("coach", Map.of("note", true)));
	}

	private static Map<String, Object> cancelInput(UUID booking, Map<String, Object> body) {
		var input = new LinkedHashMap<>(body);
		input.remove("requestId");
		input.put("bookingId", booking);
		input.putIfAbsent("note", null);
		return input;
	}

	@ParameterizedTest
	@MethodSource("invalidCancelInputs")
	void invalidCancelLeavesNoEffectsAndCorrectedInputMatchesX8(String role, Map<String, Object> invalid) throws Exception {
		Gym gym = newGym("취소 입력");
		UUID c = gym.center();
		Member n = registered(gym);
		Member waiting = registered(gym);
		UUID l = newClass(gym, Duration.ofHours(4), 1, 1);
		UUID p = holdPass(gym, n);
		UUID b = bookOk(n, l, p);
		UUID w = waitOk(waiting, l, holdPass(gym, waiting));
		UUID r = UUID.randomUUID();
		String path = adminBase(c) + "/bookings/" + b + "/cancel";
		String op = "admin_cancel_booking";
		boolean head = role.equals("head");
		Admin actor = head ? gym.admin() : coach(gym, "member_read", "booking_manage");
		var valid = new LinkedHashMap<String, Object>();
		valid.put("requestId", r);
		if (!head) {
			var row = data(details(gym, actor, n)).path("bookings").get(0);
			valid.put("cancelReview", row.path("cancelReview").asString());
			valid.put("warningConfirmed", false);
			valid.put("note", null);
		}
		var bad = new LinkedHashMap<>(valid);
		bad.putAll(invalid);
		assertFailure(post(path, actor.token(), bad), 400, "INVALID_INPUT");
		assertFailure(x8(actor.token(), op, r, c, cancelInput(b, bad)), 400, "INVALID_INPUT");
		assertThat(closeOf(b)).isEqualTo("confirmed/-");
		assertThat(bookingStatus(w)).isEqualTo("waiting");
		assertThat(remaining(p)).isEqualTo(9);
		assertThat(ledger(b, "refund")).isZero();
		assertThat(count("select count(*) from app.booking_events where booking_id=? and event_kind='cancel'", b)).isZero();
		assertThat(notifications(c, "booking_cancelled")).isZero();
		assertThat(notifications(c, "promoted")).isZero();
		assertThat(count("select count(*) from private.pending_commands where request_id=?", r)).isZero();
		assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();

		// 거절된 R은 소진되지 않는다. 최고 관리자는 두 키와 사유 생략, 코치는 대조 후 null 사유로 제출한다.
		var input = cancelInput(b, valid);
		assertThat(data(x8(actor.token(), op, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
		ok(post(path, actor.token(), valid));
		ok(post(path, actor.token(), valid));
		var result = data(x8(actor.token(), op, r, c, input));
		assertThat(result.path("state").asString()).isEqualTo("DONE");
		assertThat(result.path("result").path("bookingId").asString()).isEqualTo(b.toString());
		assertThat(count("select count(*) from app.command_results where request_id=?", r)).isOne();
		assertThat(ledger(b, "refund")).isOne();
		assertThat(bookingStatus(w)).isEqualTo("confirmed");
		assertThat(notifications(c, "booking_cancelled")).isOne();
		assertThat(notifications(c, "promoted")).isOne();
	}

	@Test
	void reviewedCancelWorksWithoutRosterScheduleOrPassAndProtectsReplayAndX8() throws Exception {
		Gym gym = newGym("대리 취소");
		UUID c = gym.center();
		Member n = registered(gym);
		UUID l = newClass(gym, Duration.ofHours(4), 1, 2);
		UUID p = holdPass(gym, n);
		UUID b = bookOk(n, l, p);
		UUID r = UUID.randomUUID();
		Admin a = coach(gym, "member_read", "booking_manage");
		var row = data(details(gym, a, n)).path("bookings").get(0);
		assertThat(row.propertyNames()).containsExactlyInAnyOrder("title", "startsAt", "endsAt", "status", "attendance",
				"bookingId", "cancelReview", "warningRequired", "noteRequired");
		String review = row.path("cancelReview").asString();
		assertThat(review).matches("[0-9a-f]{64}");
		assertThat(row.path("warningRequired").asBoolean()).isFalse();
		assertThat(row.path("noteRequired").asBoolean()).isFalse();
		denied(roster(gym, a, l));
		assertFailure(adminCancelBooking(a, c, b, "사유", r), 400, "INVALID_INPUT");
		assertFailure(cancel(a, c, b, r, "x", false, "사유"), 400, "INVALID_INPUT");
		assertFailure(post(adminBase(c) + "/bookings/" + b + "/cancel", a.token(), Map.of("requestId", r,
				"cancelReview", review, "warningConfirmed", "false")), 400, "INVALID_INPUT");
		assertFailure(cancel(a, c, b, r, "0".repeat(64), false, "사유"), 409, "STATE_CHANGED");
		assertFailure(cancel(a, c, b, r, review, true, "사유"), 409, "STATE_CHANGED");
		assertThat(bookingStatus(b)).isEqualTo("confirmed");
		assertThat(data(details(gym, a, n)).path("bookings").get(0)).isEqualTo(row);
		ok(cancel(a, c, b, r, review, false, "사유"));
		ok(cancel(a, c, b, r, review, false, "사유"));
		assertFailure(cancel(a, c, b, UUID.randomUUID(), review, false, "사유"), 409, "STATE_CHANGED");
		assertThat(ledger(b, "refund")).isOne();
		assertThat(remaining(p)).isEqualTo(10);
		String op = "admin_cancel_booking";
		var input = Map.<String, Object>of("bookingId", b, "cancelReview", review, "warningConfirmed", false, "note", "사유");
		assertFailure(x8(a.token(), op, r, c, Map.of("bookingId", b, "note", "사유")), 400, "INVALID_INPUT");
		assertThat(data(x8(a.token(), op, r, c, input)).path("result").path("bookingId").asString()).isEqualTo(b.toString());
		var changed = new LinkedHashMap<>(input);
		changed.put("warningConfirmed", true);
		assertFailure(x8(a.token(), op, r, c, changed), 409, "REQUEST_CONFLICT");
		replace(gym, a, 1, "member_read", "pass_read", "pass_manage");
		denied(cancel(a, c, b, r, review, false, "사유"));
		denied(x8(a.token(), op, r, c, input));
		// 이전 최고 관리자 입력의 해시도 유지한다.
		UUID next = bookOk(n, l, p);
		ok(adminCancelBooking(gym.admin(), c, next, "사유", r));
		assertThat(data(x8(gym.admin().token(), op, r, c, Map.of("bookingId", next, "note", "사유")))
			.path("result").path("bookingId").asString()).isEqualTo(next.toString());
	}

	@Test
	void expiryRequiresAChangedWarningAndEndedClassRequiresANote() throws Exception {
		Gym gym = newGym("만료 경고");
		Member n = registered(gym);
		Admin a = coach(gym, "member_read", "booking_manage");
		UUID p = passWith(gym, n, "count", 3, null, today(), today().plusDays(1), 0, 0);
		UUID b = bookOk(n, classOn(gym, today().plusDays(1), 1, 1), p);
		clock.advance(Duration.between(clock.base(), kst(today().plusDays(1), 11, 0)));
		var endDay = data(details(gym, fresh(a), n)).path("bookings").get(0);
		assertThat(endDay.path("warningRequired").asBoolean()).isFalse();
		assertThat(endDay.path("noteRequired").asBoolean()).isTrue();
		String previous = endDay.path("cancelReview").asString();
		clock.advance(Duration.ofHours(14));
		Admin actor = fresh(a);
		var expired = data(details(gym, actor, n)).path("bookings").get(0);
		assertThat(expired.path("warningRequired").asBoolean()).isTrue();
		String current = expired.path("cancelReview").asString();
		assertThat(current).isNotEqualTo(previous);
		UUID r = UUID.randomUUID();
		UUID c = gym.center();
		assertFailure(cancel(actor, c, b, r, previous, false, "변경"), 409, "STATE_CHANGED");
		assertFailure(cancel(actor, c, b, r, current, false, "변경"), 409, "STATE_CHANGED");
		assertFailure(cancel(actor, c, b, r, current, true, " \t"), 400, "INVALID_INPUT");
		ok(cancel(actor, c, b, r, current, true, "변경"));
		assertThat(remaining(p)).isEqualTo(3);
	}

	@Test
	void revocationDuringCenterLockWaitRequiresFreshConfirmation() throws Exception {
		Gym gym = newGym("회수 경고");
		Member n = registered(gym);
		Admin a = coach(gym, "member_read", "booking_manage");
		UUID c = gym.center();
		UUID p = holdPass(gym, n);
		UUID b = bookOk(n, newClass(gym, Duration.ofMinutes(70), 2, 1), p);
		clock.advance(Duration.ofHours(3));
		Admin actor = fresh(a);
		String old = data(details(gym, actor, n)).path("bookings").get(0).path("cancelReview").asString();
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> cancel(actor, c, b, r, old, false, "정정"));
			awaitLockWaiters(1);
			exec(db, "update app.passes set revoked_at=now() where id=?", p);
			db.commit();
			assertFailure(pending.get(), 409, "STATE_CHANGED");
		}
		var updated = data(details(gym, actor, n)).path("bookings").get(0);
		assertThat(updated.path("warningRequired").asBoolean()).isTrue();
		assertThat(updated.has("passId")).isFalse();
		ok(cancel(actor, c, b, r, updated.path("cancelReview").asString(), true, "정정"));
	}

	@Test
	void permissionsAreRecheckedAfterCenterAndDuplicateRequestLocks() throws Exception {
		Gym gym = newGym("경합");
		Admin a = coach(gym, "class_manage", "schedule_read");
		UUID c = gym.center();
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> createClassType(a, c, "거절", r));
			awaitLockWaiters(1);
			exec(db, "update private.admin_memberships set permissions='{}',version=version+1 where account_id=?", a.accountId());
			db.commit();
			denied(pending.get());
			assertThat(count("select count(*) from app.class_types where center_id=? and name='거절'", c)).isZero();
			replace(gym, a, 2, "schedule_read", "class_manage");
			ok(createClassType(a, c, "허용", r));
			exec(db, "select private.lock_request_key('admin',?,'create_class_type',?)", a.adminId(), r);
			Pending retry = start(() -> createClassType(a, c, "허용", r));
			awaitLockWaiters(1);
			replace(gym, a, 3);
			db.commit();
			denied(retry.get());
			assertThat(count("select count(*) from app.class_types where center_id=? and name='허용'", c)).isOne();
			assertThat(count("select count(*) from private.pending_commands where actor_id=?", a.adminId())).isZero();
		}
	}

	@Test
	void rosterOwnerCannotReadContactInformationAndRawPoliciesFollowStaffChanges() throws Exception {
		Gym gym = newGym("열 제한");
		Member n = registered(gym);
		Admin a = coach(gym, "schedule_read", "roster_read");
		UUID l = newClass(gym, Duration.ofMinutes(70), 1, 1);
		bookOk(n, l, holdPass(gym, n));
		String name = data(details(gym, gym.admin(), n)).path("name").asString();
		ok(post("/api/v1/centers/" + gym.center() + "/disconnect", n.token(), Map.of("requestId", UUID.randomUUID())));
		assertThat(data(roster(gym, a, l)).path("confirmed").get(0).path("name").asString()).isEqualTo(name);
		assertThat(count("""
				select count(*) from pg_roles where rolname='gym_roster_read'
				 and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb)
				 and not has_schema_privilege(rolname,'private','CREATE')
				 and not has_column_privilege(rolname,'app.member_snapshots','birth_date','SELECT')
				 and not has_column_privilege(rolname,'app.members','phone','SELECT')
				 and not has_column_privilege(rolname,'app.passes','name','SELECT')
				 and not has_column_privilege(rolname,'app.members','gender','SELECT')
				""")).isOne();
		assertThat(count("""
				select count(*) from pg_proc where pronamespace='private'::regnamespace and proname in
				('business_access','business_actor','business_arguments','cancel_comparison','booking_review')
				and (has_function_privilege('gym_app',oid,'EXECUTE') or has_function_privilege('public',oid,'EXECUTE'))
				""")).isZero();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)",
					a.accountId().toString(), a.sessionId().toString());
			exec(db, "set local role gym_roster_read");
			try (var query = db.prepareStatement("select name from app.member_snapshots")) {
				assertThat(query.executeQuery().next()).isTrue();
				replace(gym, a, 1, "member_read");
				assertThat(query.executeQuery().next()).isFalse();
			}
			exec(db, "set local role gym_admin_read");
			try (var query = db.prepareStatement("select id from app.passes")) {
				assertThat(query.executeQuery().next()).isFalse();
				replace(gym, a, 2, "member_read", "pass_read");
				assertThat(query.executeQuery().next()).isTrue();
			}
			db.rollback();
		}
	}
}
