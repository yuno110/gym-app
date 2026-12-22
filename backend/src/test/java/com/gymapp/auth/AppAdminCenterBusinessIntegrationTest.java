package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** V22. 앱 관리자의 센터 업무 18개와 X8. 업무는 모두 실제 HTTP로 부르고 효과·이력은 DB에서 대조한다. */
class AppAdminCenterBusinessIntegrationTest extends HoldPassSupport {

	private static final String WHY = "사유확인용-비공개";

	private final UUID account = UUID.randomUUID();
	private Admin app;
	private UUID qualification;

	@BeforeEach
	void qualify() throws Exception {
		try (Connection db = deployConnection()) {
			exec(db, "insert into private.accounts(id,kind,login_id) values (?,'admin',?)", account,
					"test." + account.toString().substring(0, 20));
			exec(db, "insert into private.app_admins(account_id,granted_at) values (?,?)", account,
					odt(clock.base().minusSeconds(1)));
		}
		app = adminSession(account, null);
		qualification = currentQualification();
	}

	@AfterEach
	void removeQualification() throws Exception {
		sql("delete from private.app_admins where account_id=?", account);
	}

	// ---------------------------------------------------------------- 도우미

	private static void sql(String text, Object... params) throws SQLException {
		try (Connection db = deployConnection()) {
			exec(db, text, params);
		}
	}

	private UUID currentQualification() throws Exception {
		return UUID.fromString(text("select qualification_id from private.app_admins where account_id=?", account));
	}

	private long actions() throws Exception {
		return count("select count(*) from private.center_actions where actor_account_id=?", account);
	}

	private long results() throws Exception {
		return count("select count(*) from app.command_results where actor_kind='app_admin' and actor_id in "
				+ "(select actor_id from private.center_actions where actor_account_id=?)", account);
	}

	private static void denied(Reply reply) {
		assertFailure(reply, 403, "ACCESS_DENIED");
	}

	private static JsonNode data(Reply reply) {
		ok(reply);
		return reply.data();
	}

	private static Map<String, Object> map(Object... pairs) {
		Map<String, Object> out = new LinkedHashMap<>();
		for (int i = 0; i < pairs.length; i += 2) {
			out.put((String) pairs[i], pairs[i + 1]);
		}
		return out;
	}

	/** 변경 13개의 경로와 본문. input은 X8에 그대로 보내는 원 입력(경로 ID 포함)이다. */
	private Reply send(Admin actor, UUID c, String op, Map<String, Object> input, UUID r) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>(input);
		body.put("requestId", r);
		String path = adminBase(c) + switch (op) {
			case "approve_join" -> "/join-requests/" + body.remove("joinRequestId") + "/approve";
			case "reject_join" -> "/join-requests/" + body.remove("joinRequestId") + "/reject";
			case "admin_disconnect" -> "/members/" + body.remove("centerMemberId") + "/disconnect";
			case "create_class_type" -> "/class-types";
			case "create_class" -> "/classes";
			case "issue_pass" -> "/passes";
			case "revoke_pass" -> "/passes/" + body.remove("passId") + "/revoke";
			case "change_pass_end" -> "/passes/" + body.remove("passId") + "/end-date";
			case "adjust_uses" -> "/passes/" + body.remove("passId") + "/use-adjustments";
			case "admin_cancel_hold" -> "/holds/" + body.remove("holdId") + "/cancel";
			case "admin_book" -> "/bookings";
			case "admin_cancel_booking" -> "/bookings/" + body.remove("bookingId") + "/cancel";
			case "admin_cancel_wait" -> "/waitlist/" + body.remove("bookingId") + "/cancel";
			default -> throw new IllegalArgumentException(op);
		};
		return call(op.equals("change_pass_end") ? "PUT" : "POST", path, actor.token(), body);
	}

	/**
	 * 앱 관리자 변경 한 번: 응답 키 하나, 25·이력 각 1건, 26 0건, 같은 R 재전송과 X8은 새 효과 0. change는
	 * "사유|전|후"(없으면 "-")다.
	 */
	private UUID change(UUID c, String op, Map<String, Object> input, String change) throws Exception {
		UUID r = UUID.randomUUID();
		long before = actions();
		JsonNode result = data(send(app, c, op, input, r));
		assertThat(result.size()).as(op).isOne();
		UUID target = UUID.fromString(result.iterator().next().asString());
		assertThat(data(send(app, c, op, input, r))).isEqualTo(result);
		JsonNode known = data(x8(app.token(), op, r, c, input));
		assertThat(known.path("state").asString()).isEqualTo("DONE");
		assertThat(known.path("result")).isEqualTo(result);
		assertThat(known.propertyNames()).containsExactlyInAnyOrder("state", "result");
		assertThat(actions()).as(op).isEqualTo(before + 1);
		assertThat(count("""
				select count(*) from private.center_actions a join app.command_results x
				  on x.actor_kind=a.actor_kind and x.actor_id=a.actor_id and x.operation=a.operation and x.result_ref=a.target_id
				where x.request_id=? and a.center_id=? and a.operation=? and a.target_id=? and a.actor_kind='app_admin'
				  and a.actor_account_id=? and a.actor_id=? and a.staff_id is null""", r, c, op, target, account, qualification))
			.as(op).isOne();
		assertThat(count("select count(*) from private.pending_commands")).isZero();
		assertThat(text("""
				select coalesce(reason||'|'||before_value||'|'||after_value,'-') from private.center_actions a
				where a.operation=? and a.target_id=? and a.actor_account_id=? order by a.occurred_at desc,a.ctid desc limit 1
				""", op, target, account)).as(op).isEqualTo(change);
		return target;
	}

	private static String log(String before, String after) {
		return WHY + "|" + before + "|" + after;
	}

	private JsonNode member(Admin actor, UUID c, UUID m) throws Exception {
		return data(call("GET", adminBase(c) + "/members/" + m, actor.token(), null));
	}

	private JsonNode roster(Admin actor, UUID c, UUID l) throws Exception {
		return data(call("GET", adminBase(c) + "/classes/" + l + "/roster", actor.token(), null));
	}

	private Map<String, Object> cancelInput(UUID c, UUID m, UUID b) throws Exception {
		JsonNode row = find(member(app, c, m).path("bookings"), "bookingId", b);
		return map("bookingId", b, "cancelReview", row.path("cancelReview").asString(), "warningConfirmed",
				row.path("warningRequired").asBoolean(), "note", WHY);
	}

	private static Map<String, Object> input(Map<String, Object> body) {
		Map<String, Object> out = new LinkedHashMap<>(body);
		out.remove("requestId");
		return out;
	}

	/** 승인 입력(35의 검토값). */
	private Map<String, Object> approval(UUID c, UUID j) throws Exception {
		JsonNode v = data(candidates(app, c, j));
		assertThat(v.path("mode").asString()).isEqualTo("new");
		return map("joinRequestId", j, "mode", "new", "review", v.path("review").asString(), "centerMemberId", null,
				"previousSnapshotId", null, "confirmed", true);
	}

	// ---------------------------------------------------------------- 18개 업무

	/** 미발급 센터에는 V24 전에 받은 신청만 있을 수 있다. */
	private UUID asked(String token, UUID c, UUID unissued) throws Exception {
		return c.equals(unissued) ? joinBeforeIssueRule(token, c) : join(token, c);
	}

	@Test
	void allEighteenOperationsWorkInTwoCentersWithoutAffiliationOrAnIssuedHead() throws Exception {
		UUID unissued = provisionCenter("최고 관리자 미발급");
		UUID issued = provisionCenter("최고 관리자 있음");
		newAdmin(issued);
		for (UUID c : List.of(unissued, issued)) {
			UUID k = change(c, "create_class_type", map("name", "필라테스"), "-");
			String user = newMemberToken();
			UUID j = asked(user, c, unissued);
			assertThat(data(listJoins(app, c)).get(0).path("joinRequestId").asString()).isEqualTo(j.toString());
			change(c, "approve_join", approval(c, j), "-");
			UUID m = UUID.fromString(data(approvedLink(app, c, j)).path("centerMemberId").asString());
			Member n = new Member(user, m);
			change(c, "reject_join", map("joinRequestId", asked(newMemberToken(), c, unissued)), "-");
			Gym gym = new Gym(c, app, k);
			Map<String, Object> pass = input(passBody(m, "count", 10, null, today(), today().plusDays(30), List.of(k)));
			pass.put("holdDaysLimit", 10);
			pass.put("holdCountLimit", 2);
			UUID p = change(c, "issue_pass", pass, "-");
			var start = clock.base().plus(Duration.ofHours(4));
			UUID l = change(c, "create_class", input(lessonBody(k, "수업", start, start.plusSeconds(3000), 1, 2, true)), "-");
			UUID b = change(c, "admin_book", map("centerMemberId", m, "classId", l, "passId", p), "-");
			assertThat(roster(app, c, l).path("confirmed").get(0).path("bookingId").asString()).isEqualTo(b.toString());
			String second = newMemberToken();
			Member w = registered(gym, second, asked(second, c, unissued));
			UUID wait = waitOk(w, l, holdPass(gym, w));
			change(c, "admin_cancel_wait", map("bookingId", wait), "-");
			change(c, "admin_cancel_booking", cancelInput(c, m, b), log("{\"status\": \"confirmed\", \"remaining_uses\": 9}",
					"{\"status\": \"cancelled\", \"remaining_uses\": 10}"));
			UUID h = holdOk(n, p, today().plusDays(5), today().plusDays(6));
			change(c, "admin_cancel_hold", map("holdId", h), "-");
			change(c, "adjust_uses", map("passId", p, "delta", -3, "note", WHY), log(
					"{\"total_uses\": 10, \"remaining_uses\": 10}", "{\"total_uses\": 7, \"remaining_uses\": 7}"));
			change(c, "change_pass_end", map("passId", p, "endsOn", today().plusDays(40).toString(), "reason", WHY), log(
					"{\"ends_on\": \"" + today().plusDays(30) + "\"}", "{\"ends_on\": \"" + today().plusDays(40) + "\"}"));
			UUID r = change(c, "revoke_pass", map("passId", p, "reason", WHY), log(
					"{\"revoked_at\": null, \"remaining_uses\": 7}", "{\"revoked_at\": \""
							+ revokedLater() + "\", \"remaining_uses\": 7}"));
			assertThat(r).isEqualTo(p);
			change(c, "admin_disconnect", map("centerMemberId", m, "reason", WHY),
					log("{\"status\": \"active\"}", "{\"status\": \"disconnected\"}"));
			assertHoldInvariants(c);
			assertThat(count("select count(distinct operation) from private.center_actions where center_id=? "
					+ "and actor_kind='app_admin'", c)).isEqualTo(13);
		}
		assertThat(count("select count(*) from app.center_admins where center_id=?", unissued)).isZero();
		assertThat(count("select count(*) from app.center_admins where auth_user_id=?", account)).isZero();
		assertThat(count("select count(*) from private.admin_memberships where account_id=?", account)).isZero();
		// 자격 ID는 직원 A 자리(04 참조) 어디에도 없다.
		assertThat(count("""
				select (select count(*) from app.join_requests where admin_id=q.id)+(select count(*) from app.membership_links where admin_id=q.id)
				  +(select count(*) from app.passes where issued_by=q.id)+(select count(*) from app.pass_holds where admin_id=q.id)
				  +(select count(*) from app.bookings where checked_by=q.id)+(select count(*) from app.booking_events where admin_id=q.id)
				  +(select count(*) from app.pass_ledger where admin_id=q.id) from (select ?::uuid id) q""", qualification)).isZero();
	}

	@Test
	void readsMatchTheHeadWhenEveryListHasData() throws Exception {
		Gym gym = newGym("조회 비교");
		UUID c = gym.center();
		Member n = registered(gym);
		Member w = registered(gym);
		Member gone = registered(gym);
		UUID l = newClass(gym, Duration.ofHours(4), 1, 2);
		UUID p = holdPass(gym, n);
		bookOk(n, l, p);
		waitOk(w, l, holdPass(gym, w));
		holdOk(n, p, today().plusDays(3), today().plusDays(4));
		String again = gone.token();
		ok(send(gym.admin(), c, "admin_disconnect", map("centerMemberId", gone.centerMemberId()), UUID.randomUUID()));
		UUID j = join(again, c);
		UUID done = join(newMemberToken(), c);
		approveOk(gym.admin(), c, done);

		JsonNode joins = data(listJoins(app, c));
		assertThat(joins.size()).isOne();
		assertThat(joins).isEqualTo(data(listJoins(gym.admin(), c)));
		JsonNode review = data(candidates(app, c, j));
		assertThat(review.path("candidates").size()).isOne();
		assertThat(review).isEqualTo(data(candidates(gym.admin(), c, j)));
		assertThat(data(approvedLink(app, c, done))).isEqualTo(data(approvedLink(gym.admin(), c, done)));
		JsonNode roster = roster(app, c, l);
		assertThat(roster.path("confirmed").size()).isOne();
		assertThat(roster.path("waiting").size()).isOne();
		assertThat(roster).isEqualTo(roster(gym.admin(), c, l));
		assertThat(member(app, c, gone.centerMemberId())).isEqualTo(member(gym.admin(), c, gone.centerMemberId()));
		JsonNode mine = member(app, c, n.centerMemberId());
		JsonNode head = member(gym.admin(), c, n.centerMemberId());
		assertThat(mine.path("passes").get(0).path("holds").size()).isOne();
		assertThat(mine.path("passes").get(0).path("history").size()).isOne();
		assertThat(mine.path("passes").get(0).path("classTypeIds").size()).isOne();
		assertThat(mine.path("bookings").get(0).path("noteRequired").asBoolean()).isTrue();
		assertThat(head.path("bookings").get(0).path("noteRequired").asBoolean()).isFalse();
		((ObjectNode) mine.path("bookings").get(0)).put("noteRequired", false);
		assertThat(mine).isEqualTo(head);
		assertThat(actions()).isZero();
	}

	// ---------------------------------------------------------------- 사유

	private record Target(String op, Map<String, Object> input, String key) {
	}

	/** 사유가 필수인 다섯 업무. 각각 독립된 대상이라 거절된 뒤에도 실행할 수 있다. */
	private List<Target> reasoned(Gym gym) throws Exception {
		Member n = registered(gym);
		Member booked = registered(gym);
		UUID b = bookOk(booked, newClass(gym, Duration.ofHours(4), 1, 1), holdPass(gym, booked));
		UUID m = n.centerMemberId();
		return List.of(new Target("admin_disconnect", map("centerMemberId", registered(gym).centerMemberId()), "reason"),
				new Target("revoke_pass", map("passId", holdPass(gym, n)), "reason"),
				new Target("change_pass_end", map("passId", holdPass(gym, n), "endsOn", today().plusDays(9).toString()), "reason"),
				new Target("adjust_uses", map("passId", holdPass(gym, n), "delta", 2), "note"),
				new Target("admin_cancel_booking", cancelInput(gym.center(), booked.centerMemberId(), b), "note"));
	}

	@Test
	void reasonsAreRequiredTrimmedAndHashedOnlyForTheFiveChanges() throws Exception {
		Gym gym = newGym("사유");
		UUID c = gym.center();
		String blank = "\u3000\u2003\u00a0\u0085\u202f \t";
		for (Target t : reasoned(gym)) {
			long before = actions();
			UUID r = UUID.randomUUID();
			List<Map<String, Object>> bad = new ArrayList<>();
			Map<String, Object> missing = new LinkedHashMap<>(t.input());
			missing.remove(t.key());
			bad.add(missing);
			List<Object> values = new ArrayList<>(List.of("", "  ", blank));
			values.add(null);
			for (Object v : values) {
				Map<String, Object> next = new LinkedHashMap<>(missing);
				next.put(t.key(), v);
				bad.add(next);
			}
			if (!t.op().equals("adjust_uses")) {
				Map<String, Object> number = new LinkedHashMap<>(missing);
				number.put(t.key(), 7);
				bad.add(number);
			}
			for (Map<String, Object> next : bad) {
				assertFailure(send(app, c, t.op(), next, r), 400, "INVALID_INPUT");
				assertFailure(x8(app.token(), t.op(), r, c, next), 400, "INVALID_INPUT");
			}
			assertThat(actions()).as(t.op()).isEqualTo(before);
			assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();

			Map<String, Object> padded = new LinkedHashMap<>(missing);
			padded.put(t.key(), blank + "회원 요청" + "\u3000 정정" + blank);
			ok(send(app, c, t.op(), padded, r));
			Map<String, Object> trimmed = new LinkedHashMap<>(missing);
			trimmed.put(t.key(), "회원 요청\u3000 정정");
			ok(send(app, c, t.op(), trimmed, r));
			assertThat(data(x8(app.token(), t.op(), r, c, trimmed)).path("state").asString()).isEqualTo("DONE");
			assertThat(actions()).as(t.op()).isEqualTo(before + 1);
			assertThat(text("select reason from private.center_actions where operation=? and actor_account_id=?", t.op(), account))
				.isEqualTo("회원 요청\u3000 정정");
			Map<String, Object> other = new LinkedHashMap<>(missing);
			other.put(t.key(), "다른 사유");
			assertFailure(send(app, c, t.op(), other, r), 409, "REQUEST_CONFLICT");
			assertFailure(x8(app.token(), t.op(), r, c, other), 409, "REQUEST_CONFLICT");
			assertThat(actions()).as(t.op()).isEqualTo(before + 1);
		}
	}

	/** jsonb에 담을 수 없는 NUL은 입력 오류다. 응답과 앱 로그에 입력값을 남기지 않는다. */
	@Test
	@ExtendWith(OutputCaptureExtension.class)
	void nulInReasonsIsAnInputErrorWithoutEffectsOrLeaks(CapturedOutput output) throws Exception {
		Gym gym = newGym("NUL 사유");
		UUID c = gym.center();
		UUID p = holdPass(gym, registered(gym));
		String row = "select to_jsonb(p)::text from app.passes p where id=?";
		String before = text(row, p);
		long ledger = count("select count(*) from app.pass_ledger where pass_id=?", p);
		long history = count("select count(*) from private.center_actions where target_id=?", p);
		// DB 오류 문맥은 앞이 잘리므로 잘려도 남는 길이의 값으로 찾는다.
		String secret = UUID.randomUUID().toString();
		String bad = secret + "\u0000" + secret;
		record Case(Admin actor, String op, Map<String, Object> input) {
		}
		for (Case t : List.of(new Case(app, "revoke_pass", map("passId", p, "reason", bad)),
				new Case(app, "adjust_uses", map("passId", p, "delta", 2, "note", bad)),
				new Case(gym.admin(), "adjust_uses", map("passId", p, "delta", 2, "note", bad)))) {
			UUID r = UUID.randomUUID();
			for (Reply reply : List.of(send(t.actor(), c, t.op(), t.input(), r),
					x8(t.actor().token(), t.op(), r, c, t.input()))) {
				assertFailure(reply, 400, "INVALID_INPUT");
				assertThat(reply.raw().body()).doesNotContain(secret);
			}
			assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();
		}
		assertThat(text(row, p)).isEqualTo(before);
		assertThat(count("select count(*) from app.pass_ledger where pass_id=?", p)).isEqualTo(ledger);
		assertThat(count("select count(*) from private.center_actions where target_id=?", p)).isEqualTo(history);
		assertThat(count("select count(*) from private.pending_commands")).isZero();
		assertThat(output.getAll()).doesNotContain(secret);
	}

	@Test
	void appCancelAlsoNeedsTheReviewedValuesEvenBeforeTheClassEnds() throws Exception {
		Gym gym = newGym("취소 대조");
		Member n = registered(gym);
		UUID b = bookOk(n, newClass(gym, Duration.ofHours(4), 1, 1), holdPass(gym, n));
		Map<String, Object> good = cancelInput(gym.center(), n.centerMemberId(), b);
		for (List<String> drop : List.of(List.of("cancelReview"), List.of("warningConfirmed"),
				List.of("cancelReview", "warningConfirmed"))) {
			Map<String, Object> bad = new LinkedHashMap<>(good);
			drop.forEach(bad::remove);
			assertFailure(send(app, gym.center(), "admin_cancel_booking", bad, UUID.randomUUID()), 400, "INVALID_INPUT");
		}
		Map<String, Object> stale = new LinkedHashMap<>(good);
		stale.put("cancelReview", "0".repeat(64));
		assertFailure(send(app, gym.center(), "admin_cancel_booking", stale, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(bookingStatus(b)).isEqualTo("confirmed");
		assertThat(actions()).isZero();
	}

	@Test
	void unneededReasonsActorKeysAndStaffReasonsAreRejected() throws Exception {
		Gym gym = newGym("불필요 사유");
		UUID c = gym.center();
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		UUID h = holdOk(n, p, today().plusDays(3), today().plusDays(4));
		UUID l = newClass(gym, Duration.ofHours(4), 1, 1);
		UUID j = join(newMemberToken(), c);
		var start = clock.base().plus(Duration.ofHours(6));
		Map<String, Map<String, Object>> plain = new LinkedHashMap<>();
		plain.put("reject_join", map("joinRequestId", j));
		plain.put("approve_join", approval(c, j));
		plain.put("create_class_type", map("name", "종류"));
		plain.put("create_class", input(lessonBody(gym.classType(), "수업", start, start.plusSeconds(600), 1, 1, true)));
		plain.put("issue_pass", input(passBody(n.centerMemberId(), "count", 3, 1, today(), today().plusDays(3),
				List.of(gym.classType()))));
		plain.put("admin_cancel_hold", map("holdId", h));
		plain.put("admin_book", map("centerMemberId", n.centerMemberId(), "classId", l, "passId", p));
		plain.put("admin_cancel_wait", map("bookingId", UUID.randomUUID()));
		for (var e : plain.entrySet()) {
			for (String key : List.of("reason", "actorId", "actorKind", "adminId")) {
				Map<String, Object> bad = new LinkedHashMap<>(e.getValue());
				bad.put(key, "값");
				assertFailure(send(app, c, e.getKey(), bad, UUID.randomUUID()), 400, "INVALID_INPUT");
				assertFailure(x8(app.token(), e.getKey(), UUID.randomUUID(), c, bad), 400, "INVALID_INPUT");
			}
		}
		for (Target t : reasoned(gym)) {
			Map<String, Object> bad = new LinkedHashMap<>(t.input());
			bad.put(t.key(), WHY);
			bad.put("actorId", qualification);
			assertFailure(send(app, c, t.op(), bad, UUID.randomUUID()), 400, "INVALID_INPUT");
			// 직원은 reason을 null로도 보낼 수 없고, 생략하면 이전처럼 처리된다.
			if (t.key().equals("reason")) {
				for (Object value : new Object[] { WHY, null }) {
					Map<String, Object> staff = new LinkedHashMap<>(t.input());
					staff.put("reason", value);
					assertFailure(send(gym.admin(), c, t.op(), staff, UUID.randomUUID()), 400, "INVALID_INPUT");
					assertFailure(x8(gym.admin().token(), t.op(), UUID.randomUUID(), c, staff), 400, "INVALID_INPUT");
				}
				ok(send(gym.admin(), c, t.op(), t.input(), UUID.randomUUID()));
			}
		}
		assertThat(actions()).isZero();
		assertThat(count("select count(*) from private.center_actions where center_id=? and actor_kind='admin' "
				+ "and num_nonnulls(reason,before_value,after_value)>0", c)).isZero();
	}

	// ---------------------------------------------------------------- 전후 값

	@Test
	void beforeAndAfterIncludeCascadedBookingsHoldsAndPromotion() throws Exception {
		Gym gym = newGym("전후 값");
		UUID c = gym.center();
		Member n = registered(gym);
		// 회수: 딸린 예약 복구까지 끝난 잔여
		UUID p = holdPass(gym, n);
		bookOk(n, newClass(gym, Duration.ofHours(4), 2, 1), p);
		change(c, "revoke_pass", map("passId", p, "reason", WHY), log("{\"revoked_at\": null, \"remaining_uses\": 9}",
				"{\"revoked_at\": \"" + revokedLater() + "\", \"remaining_uses\": 10}"));
		// 무제한권 회수의 잔여는 null
		UUID free = passWith(gym, n, "unlimited", null, null, today(), today().plusDays(9), 0, 0);
		change(c, "revoke_pass", map("passId", free, "reason", WHY), log("{\"revoked_at\": null, \"remaining_uses\": null}",
				"{\"revoked_at\": \"" + revokedLater() + "\", \"remaining_uses\": null}"));
		// 단축: 딸린 홀딩·예약을 정리해도 전 값은 원래 종료일
		UUID shorter = holdPass(gym, n);
		UUID late = bookOk(n, classOn(gym, today().plusDays(6), 1, 1), shorter);
		UUID h = holdOk(n, shorter, today().plusDays(8), today().plusDays(9));
		String old = text("select ends_on from app.passes where id=?", shorter);
		change(c, "change_pass_end", map("passId", shorter, "endsOn", today().plusDays(5).toString(), "reason", WHY),
				log("{\"ends_on\": \"" + old + "\"}", "{\"ends_on\": \"" + today().plusDays(5) + "\"}"));
		assertThat(closeOf(late)).isEqualTo("cancelled/shorten");
		assertThat(holdState(h)).contains("cancelled,system");
		// 횟수 조정
		change(c, "adjust_uses", map("passId", shorter, "delta", 4, "note", WHY), log(
				"{\"total_uses\": 10, \"remaining_uses\": 10}", "{\"total_uses\": 14, \"remaining_uses\": 14}"));
		// 취소: 복구 뒤 대기자가 자동 승격되어도 시스템 처리로 남는다
		Member w = registered(gym);
		UUID l = newClass(gym, Duration.ofHours(5), 1, 1);
		UUID one = passWith(gym, n, "count", 1, null, today(), today().plusDays(20), 0, 0);
		UUID b = bookOk(n, l, one);
		UUID wait = waitOk(w, l, holdPass(gym, w));
		change(c, "admin_cancel_booking", cancelInput(c, n.centerMemberId(), b), log(
				"{\"status\": \"confirmed\", \"remaining_uses\": 0}", "{\"status\": \"cancelled\", \"remaining_uses\": 1}"));
		assertThat(bookingStatus(wait)).isEqualTo("confirmed");
		assertThat(text("select actor_kind from app.booking_events where booking_id=? and event_kind='promote'", wait))
			.isEqualTo("system");
		UUID unlimited = passWith(gym, n, "unlimited", null, null, today(), today().plusDays(9), 0, 0);
		UUID last = bookOk(n, newClass(gym, Duration.ofHours(7), 1, 1), unlimited);
		change(c, "admin_cancel_booking", cancelInput(c, n.centerMemberId(), last), log(
				"{\"status\": \"confirmed\", \"remaining_uses\": null}", "{\"status\": \"cancelled\", \"remaining_uses\": null}"));
		assertHoldInvariants(c);
	}

	/** 시험 시계는 멈춰 있으므로 회수 시각은 지금 기준 시각과 같다. */
	private String revokedLater() throws Exception {
		return text("select private.utc_text(?::timestamptz)", odt(clock.base()));
	}

	// ---------------------------------------------------------------- 비노출

	@Test
	void reasonsAndTheAppActorNeverReachResponsesHistoryOrNotifications() throws Exception {
		Gym gym = newGym("비노출");
		UUID c = gym.center();
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		UUID b = bookOk(n, newClass(gym, Duration.ofHours(4), 1, 1), p);
		change(c, "admin_cancel_booking", cancelInput(c, n.centerMemberId(), b), log(
				"{\"status\": \"confirmed\", \"remaining_uses\": 9}", "{\"status\": \"cancelled\", \"remaining_uses\": 10}"));
		change(c, "adjust_uses", map("passId", p, "delta", 1, "note", WHY), log(
				"{\"total_uses\": 10, \"remaining_uses\": 10}", "{\"total_uses\": 11, \"remaining_uses\": 11}"));
		change(c, "change_pass_end", map("passId", p, "endsOn", today().plusDays(8).toString(), "reason", WHY), log(
				"{\"ends_on\": \"" + today().plusDays(30) + "\"}", "{\"ends_on\": \"" + today().plusDays(8) + "\"}"));
		List<Reply> seen = new ArrayList<>();
		// 회원 이력은 회수 전까지만 열린다.
		seen.add(history(n.token(), p));
		assertThat(seen.getLast().data().size()).isEqualTo(3);
		change(c, "revoke_pass", map("passId", p, "reason", WHY), log("{\"revoked_at\": null, \"remaining_uses\": 11}",
				"{\"revoked_at\": \"" + revokedLater() + "\", \"remaining_uses\": 11}"));
		for (Admin actor : List.of(app, gym.admin())) {
			seen.add(call("GET", adminBase(c) + "/members/" + n.centerMemberId(), actor.token(), null));
		}
		seen.add(passes(n.token(), c));
		seen.add(myBookings(n.token(), c, today(), today().plusDays(3)));
		seen.add(call("GET", "/api/v1/me/notifications?centerId=" + c, n.token(), null));
		assertThat(seen.getLast().data().toString()).contains("시험 수강권");
		change(c, "admin_disconnect", map("centerMemberId", n.centerMemberId(), "reason", WHY),
				log("{\"status\": \"active\"}", "{\"status\": \"disconnected\"}"));
		seen.add(call("GET", "/api/v1/me/notifications", n.token(), null));
		seen.add(call("GET", adminBase(c) + "/members/" + n.centerMemberId(), gym.admin().token(), null));
		String login = text("select login_id from private.accounts where id=?", account);
		for (Reply r : seen) {
			ok(r);
			assertThat(r.raw().body()).doesNotContain(WHY, account.toString(), qualification.toString(), login, "app_admin",
					"appAdmin", "reason\"", "beforeValue", "afterValue");
		}
		assertThat(count("select count(*) from app.notifications x where x.center_id=? and to_jsonb(x)::text like ?", c,
				"%" + WHY + "%")).isZero();
	}

	// ---------------------------------------------------------------- 격리

	@Test
	void pathCenterAndEveryNestedTargetMustMatch() throws Exception {
		Gym gym = newGym("격리 하나");
		Gym far = newGym("격리 둘");
		Member n = registered(gym);
		UUID m = n.centerMemberId();
		UUID p = holdPass(gym, n);
		UUID h = holdOk(n, p, today().plusDays(3), today().plusDays(4));
		UUID l = newClass(gym, Duration.ofHours(4), 1, 1);
		UUID b = bookOk(n, l, p);
		Member w = registered(gym);
		UUID wait = waitOk(w, l, holdPass(gym, w));
		UUID j = join(newMemberToken(), gym.center());
		UUID done = join(newMemberToken(), gym.center());
		approveOk(gym.admin(), gym.center(), done);
		Map<String, Object> approve = approval(gym.center(), j);
		Map<String, Object> cancel = cancelInput(gym.center(), m, b);
		UUID c = far.center();
		// 번갈아 불러도 앞 센터의 자료가 섞이지 않는다.
		for (int i = 0; i < 3; i++) {
			assertThat(data(listJoins(app, gym.center())).size()).isOne();
			assertThat(data(listJoins(app, c)).size()).isZero();
			ok(call("GET", adminBase(gym.center()) + "/members/" + m, app.token(), null));
			denied(call("GET", adminBase(c) + "/members/" + m, app.token(), null));
		}
		denied(candidates(app, c, j));
		denied(approvedLink(app, c, done));
		denied(call("GET", adminBase(c) + "/classes/" + l + "/roster", app.token(), null));
		Map<String, Map<String, Object>> wrong = new LinkedHashMap<>();
		wrong.put("admin_disconnect", map("centerMemberId", m, "reason", WHY));
		wrong.put("revoke_pass", map("passId", p, "reason", WHY));
		wrong.put("change_pass_end", map("passId", p, "endsOn", today().plusDays(9).toString(), "reason", WHY));
		wrong.put("adjust_uses", map("passId", p, "delta", 1, "note", WHY));
		wrong.put("admin_cancel_hold", map("holdId", h));
		wrong.put("admin_book", map("centerMemberId", m, "classId", l, "passId", p));
		wrong.put("admin_cancel_booking", cancel);
		wrong.put("admin_cancel_wait", map("bookingId", wait));
		wrong.put("issue_pass", input(passBody(m, "count", 3, 1, today(), today().plusDays(3), List.of(far.classType()))));
		var start = clock.base().plus(Duration.ofHours(6));
		wrong.put("create_class", input(lessonBody(gym.classType(), "수업", start, start.plusSeconds(600), 1, 1, true)));
		for (var e : wrong.entrySet()) {
			denied(send(app, c, e.getKey(), e.getValue(), UUID.randomUUID()));
		}
		// 다른 센터의 신청은 현행처럼 상태 변화로 답한다.
		assertFailure(send(app, c, "approve_join", approve, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(send(app, c, "reject_join", map("joinRequestId", j), UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(actions()).isZero();
		assertThat(results()).isZero();
		assertThat(passState(p)).endsWith("false");
		assertThat(bookingStatus(b)).isEqualTo("confirmed");
		assertThat(bookingStatus(wait)).isEqualTo("waiting");
		assertThat(holdState(h)).contains("open");
	}

	private static void actor(Connection db, Admin user) throws SQLException {
		exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)",
				user.accountId().toString(), user.sessionId().toString());
	}

	private static String read(Connection db, String query, Object... params) throws SQLException {
		try (var ps = db.prepareStatement(query)) {
			for (int i = 0; i < params.length; i++) {
				ps.setObject(i + 1, params[i]);
			}
			try (var rs = ps.executeQuery()) {
				assertThat(rs.next()).isTrue();
				return rs.getString(1);
			}
		}
	}

	@Test
	void ownerRolesSeeOnlyTheSelectedCenterAndNothingRemainsOnAReusedConnection() throws Exception {
		Gym gym = newGym("행 정책 하나");
		Gym far = newGym("행 정책 둘");
		UUID m = null;
		for (Gym g : List.of(gym, far)) {
			Member n = registered(g);
			UUID p = holdPass(g, n);
			bookOk(n, newClass(g, Duration.ofHours(4), 1, 1), p);
			holdOk(n, p, today().plusDays(3), today().plusDays(4));
			join(newMemberToken(), g.center());
			Member gone = registered(g);
			ok(send(g.admin(), g.center(), "admin_disconnect", map("centerMemberId", gone.centerMemberId()), UUID.randomUUID()));
			m = (g == gym) ? n.centerMemberId() : m;
		}
		Map<String, List<String>> tables = Map.of(
				"gym_admin_read", List.of("join_requests", "center_consents", "center_members", "member_snapshots", "classes",
						"passes", "pass_class_types", "pass_holds", "pass_ledger", "bookings"),
				"gym_link_read", List.of("join_requests", "center_members", "member_snapshots", "membership_links"),
				"gym_roster_read", List.of("classes", "bookings", "center_members", "passes"));
		try (Connection db = appConnection()) {
			db.setAutoCommit(false);
			actor(db, app);
			assertThat(read(db, "select private.get_center_member(?,?,?)->>'status'", odt(clock.base()), gym.center(), m))
				.isEqualTo("active");
			assertThat(read(db, "select current_setting('gym.app_center_id',true)")).isEqualTo(gym.center().toString());
			db.commit();
			assertThat(read(db, "select coalesce(current_setting('gym.app_center_id',true),'')")).isEmpty();
			// 같은 연결의 다음 직원 요청은 자기 센터만 읽고 선택값을 남기지 않는다.
			actor(db, far.admin());
			assertThat(read(db, "select jsonb_array_length(private.list_join_requests(?,?))", odt(clock.base()), far.center()))
				.isEqualTo("1");
			assertThat(read(db, "select current_setting('gym.app_center_id',true)")).isEmpty();
			db.rollback();
		}
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			for (var e : tables.entrySet()) {
				for (String table : e.getValue()) {
					String mine = "select count(*) from app." + table + " where center_id=?";
					String others = "select count(*) from app." + table + " where center_id<>?";
					actor(db, app);
					exec(db, "set local role " + e.getKey());
					assertThat(read(db, others, UUID.randomUUID())).as("선택 전 " + e.getKey() + "." + table).isEqualTo("0");
					exec(db, "select set_config('gym.app_center_id',?,true)", gym.center().toString());
					assertThat(Long.parseLong(read(db, mine, gym.center()))).as(e.getKey() + "." + table).isPositive();
					assertThat(read(db, others, gym.center())).as(e.getKey() + "." + table).isEqualTo("0");
					// 직원이 선택값을 흉내 내도 다른 센터는 열리지 않는다.
					actor(db, far.admin());
					assertThat(read(db, mine, gym.center())).as("직원 " + e.getKey() + "." + table).isEqualTo("0");
					db.rollback();
				}
			}
		}
	}

	// ---------------------------------------------------------------- 권한 거절

	private List<Reply> everything(String token, UUID c) throws Exception {
		Admin actor = new Admin(null, null, null, token);
		UUID any = UUID.randomUUID();
		List<Reply> out = new ArrayList<>(List.of(listJoins(actor, c), candidates(actor, c, any), approvedLink(actor, c, any),
				call("GET", adminBase(c) + "/members/" + any, token, null),
				call("GET", adminBase(c) + "/classes/" + any + "/roster", token, null)));
		var start = clock.base().plus(Duration.ofHours(6));
		Map<String, Map<String, Object>> inputs = new LinkedHashMap<>();
		inputs.put("approve_join", map("joinRequestId", any, "mode", "new", "review", "0".repeat(64), "centerMemberId", null,
				"previousSnapshotId", null, "confirmed", true));
		inputs.put("reject_join", map("joinRequestId", any));
		inputs.put("admin_disconnect", map("centerMemberId", any, "reason", WHY));
		inputs.put("create_class_type", map("name", "거절"));
		inputs.put("create_class", input(lessonBody(any, "수업", start, start.plusSeconds(600), 1, 1, true)));
		inputs.put("issue_pass", input(passBody(any, "count", 3, 1, today(), today().plusDays(3), List.of(any))));
		inputs.put("revoke_pass", map("passId", any, "reason", WHY));
		inputs.put("change_pass_end", map("passId", any, "endsOn", today().toString(), "reason", WHY));
		inputs.put("adjust_uses", map("passId", any, "delta", 1, "note", WHY));
		inputs.put("admin_cancel_hold", map("holdId", any));
		inputs.put("admin_book", map("centerMemberId", any, "classId", any, "passId", any));
		inputs.put("admin_cancel_booking", map("bookingId", any, "cancelReview", "0".repeat(64), "warningConfirmed", false,
				"note", WHY));
		inputs.put("admin_cancel_wait", map("bookingId", any));
		for (var e : inputs.entrySet()) {
			out.add(send(actor, c, e.getKey(), e.getValue(), UUID.randomUUID()));
			out.add(x8(token, e.getKey(), UUID.randomUUID(), c, e.getValue()));
		}
		return out;
	}

	@ParameterizedTest
	@ValueSource(strings = { "absent", "member", "initial", "expired", "revoked", "mixed", "granted" })
	void unqualifiedActorsAreRejectedEverywhereWithoutEffects(String state) throws Exception {
		UUID c = provisionCenter("권한 거절");
		int status = 403;
		String code = "ACCESS_DENIED";
		String token = app.token();
		switch (state) {
			case "absent" -> c = UUID.randomUUID();
			case "member" -> token = newMemberToken();
			case "initial" -> sql("update private.auth_sessions set initial_only=true where id=?", app.sessionId());
			case "expired" -> {
				sql("update private.auth_sessions set last_active_at=? where id=?", odt(clock.base().minus(Duration.ofHours(1))),
						app.sessionId());
				status = 401;
				code = "SESSION_INVALID";
			}
			case "revoked" -> {
				sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
				token = adminSession(account, null).token();
				status = 401;
				code = "SESSION_INVALID";
			}
			case "mixed" -> sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'head')", account, c);
			// 회수 이력이 있는 계정이 직원 소속을 얻어도 직원 분기로 넘어가지 않는다.
			default -> {
				sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
				sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'head')", account, c);
				grantAdmin(c, account, UUID.randomUUID());
				token = adminSession(account, null).token();
				assertThat(listJoins(new Admin(null, null, null, token), c).status()).isIn(401, 403);
				status = 0;
			}
		}
		for (Reply r : everything(token, c)) {
			if (status == 0) {
				assertThat(r.status()).as(r.body().toString()).isIn(401, 403);
			}
			else {
				assertFailure(r, status, code);
			}
		}
		assertThat(actions()).isZero();
		assertThat(count("select count(*) from private.center_actions where center_id=?", c)).isZero();
		assertThat(count("select count(*) from app.class_types where center_id=?", c)).isZero();
		assertThat(count("select count(*) from app.command_results where actor_id=?", qualification)).isZero();
	}

	// ---------------------------------------------------------------- X8과 경합

	@Test
	void resultLookupIsBoundToTheQualificationCenterAndInput() throws Exception {
		Gym gym = newGym("결과");
		UUID c = gym.center();
		UUID far = provisionCenter("다른 곳");
		Map<String, Object> type = map("name", "종류");
		UUID r = UUID.randomUUID();
		assertThat(data(x8(app.token(), "create_class_type", r, c, type)).path("state").asString()).isEqualTo("UNKNOWN");
		ok(send(app, c, "create_class_type", type, r));
		assertThat(data(x8(app.token(), "create_class_type", r, c, type)).path("state").asString()).isEqualTo("DONE");
		assertFailure(x8(app.token(), "create_class_type", r, far, type), 409, "REQUEST_CONFLICT");
		assertFailure(x8(app.token(), "create_class_type", r, null, type), 400, "INVALID_INPUT");
		assertThat(data(x8(gym.admin().token(), "create_class_type", r, c, type)).path("state").asString()).isEqualTo("UNKNOWN");
		UUID staff = UUID.randomUUID();
		ok(send(gym.admin(), c, "create_class_type", type, staff));
		assertThat(data(x8(app.token(), "create_class_type", staff, c, type)).path("state").asString()).isEqualTo("UNKNOWN");
		denied(x8(newMemberToken(), "create_class_type", r, c, type));
		assertThat(actions()).isOne();
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
		sql("update private.app_admins set revoked_at=null where account_id=?", account);
		assertFailure(x8(app.token(), "create_class_type", r, c, type), 401, "SESSION_INVALID");
		app = adminSession(account, null);
		assertThat(currentQualification()).isNotEqualTo(qualification);
		assertThat(data(x8(app.token(), "create_class_type", r, c, type)).path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(actions()).isOne();
	}

	@Test
	void theSameKeySentTogetherHasOneEffect() throws Exception {
		Gym gym = newGym("동시 요청");
		Member n = registered(gym);
		UUID p = holdPass(gym, n);
		UUID r = UUID.randomUUID();
		List<Reply> replies = concurrently(4, i -> () -> send(app, gym.center(), "adjust_uses",
				map("passId", p, "delta", 2, "note", WHY), r));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(4);
		assertThat(remaining(p)).isEqualTo(12);
		assertThat(actions()).isOne();
		assertThat(count("select count(*) from app.command_results where request_id=?", r)).isOne();
		assertThat(count("select count(*) from app.pass_ledger where pass_id=? and kind='adjust'", p)).isOne();
	}

	@ParameterizedTest
	@ValueSource(strings = { "revoke", "logout" })
	void losingAccessWhileWaitingForTheRequestKeyStopsTheReplay(String how) throws Exception {
		Gym gym = newGym("요청 키 대기");
		UUID c = gym.center();
		UUID p = holdPass(gym, registered(gym));
		Map<String, Object> input = map("passId", p, "reason", WHY);
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select private.lock_request_key('app_admin',?,'revoke_pass',?)", qualification, r);
			Pending pending = start(() -> send(app, c, "revoke_pass", input, r));
			awaitLockWaiters(1);
			lose(db, how);
			db.commit();
			assertFailure(pending.get(), 401, "SESSION_INVALID");
		}
		assertThat(passState(p)).endsWith("false");
		assertThat(actions()).isZero();
		if (how.equals("revoke")) {
			sql("update private.app_admins set revoked_at=null where account_id=?", account);
		}
		app = adminSession(account, null);
		assertThat(data(x8(app.token(), "revoke_pass", r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
	}

	private void lose(Connection db, String how) throws SQLException {
		if (how.equals("revoke")) {
			exec(db, "update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
		}
		else {
			exec(db, "delete from private.auth_sessions where id=?", app.sessionId());
		}
	}

	/** 이미 U·S를 잡은 변경은 센터를 기다리는 동안 회수·로그아웃보다 먼저 끝나고, 그 뒤 요청부터 막힌다. */
	@ParameterizedTest
	@ValueSource(strings = { "revoke", "logout" })
	void aChangeWaitingForTheCenterFinishesBeforeRevocationOrLogout(String how) throws Exception {
		Gym gym = newGym("센터 대기");
		UUID c = gym.center();
		Member n = registered(gym);
		Map<String, Object> input = map("centerMemberId", n.centerMemberId(), "reason", WHY);
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> send(app, c, "admin_disconnect", input, r));
			awaitLockWaiters(1);
			Pending losing = start(() -> {
				try (Connection other = deployConnection()) {
					lose(other, how);
				}
				return null;
			});
			awaitLockWaiters(2);
			db.commit();
			ok(pending.get());
			losing.get();
		}
		assertThat(actions()).isOne();
		assertFailure(send(app, c, "admin_disconnect", input, r), 401, "SESSION_INVALID");
		assertFailure(x8(app.token(), "admin_disconnect", r, c, input), 401, "SESSION_INVALID");
		assertThat(actions()).isOne();
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void changeRecordsAreClosedToEveryoneElseAndConstrained() throws Exception {
		assertThat(count("""
				select count(*) from pg_class where oid='private.center_actions'::regclass
				  and relrowsecurity and relforcerowsecurity""")).isOne();
		assertThat(count("""
				select count(*) from information_schema.column_privileges where table_schema='private' and table_name='center_actions'
				  and column_name in ('reason','before_value','after_value') and grantee<>'gym_deploy'
				  and (grantee not in ('gym_command_exec','gym_auth') or privilege_type<>'INSERT')
				  and (grantee<>'gym_activity_detail' or privilege_type<>'SELECT')""")).isZero();
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace,'core'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_proc where proname in ('center_actor','app_business_reader','app_arguments','keep_change',
				  'app_business_actor') and has_function_privilege('gym_app',oid,'EXECUTE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and has_schema_privilege(r.rolname,'private','CREATE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and has_schema_privilege(r.rolname,'core','CREATE')""")).isZero();
		UUID c = provisionCenter("이력 제약");
		String insert = """
				insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,
				  reason,before_value,after_value) values (gen_random_uuid(),?,'app_admin',?,?,?,gen_random_uuid(),now(),?,?::jsonb,?::jsonb)""";
		Object[][] bad = {
				{ "change_pass_end", null, null, null },
				{ "change_pass_end", " ", "{\"ends_on\":\"2026-01-01\"}", "{\"ends_on\":\"2026-01-02\"}" },
				{ "change_pass_end", "사유", "{\"ends_on\":\"2026-01-01\"}", null },
				{ "change_pass_end", "사유", "{\"ends_on\":\"2026-01-01\",\"x\":1}", "{\"ends_on\":\"2026-01-02\"}" },
				{ "admin_disconnect", "사유", "{}", "{\"status\":\"disconnected\"}" },
				{ "admin_book", "사유", "{\"status\":\"a\"}", "{\"status\":\"b\"}" } };
		for (Object[] row : bad) {
			try {
				sql(insert, c, account, qualification, row[0], row[1], row[2], row[3]);
				throw new AssertionError("제약이 받지 않아야 함: " + java.util.Arrays.toString(row));
			}
			catch (SQLException e) {
				assertThat(e.getSQLState()).isEqualTo("23514");
			}
		}
		try (Connection db = appConnection()) {
			try {
				exec(db, "select reason from private.center_actions");
				throw new AssertionError("gym_app이 이력을 읽음");
			}
			catch (SQLException e) {
				assertThat(e.getSQLState()).isEqualTo("42501");
			}
		}
	}

}
