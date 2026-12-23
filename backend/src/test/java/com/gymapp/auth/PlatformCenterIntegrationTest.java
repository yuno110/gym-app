package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDate;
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

/** V24. 앱 관리자의 센터 상세·생성·수정과 X8, 최고 관리자 발급 기준의 회원 검색(05)·신청(06). 업무는 실제 HTTP로 부른다. */
class PlatformCenterIntegrationTest extends HoldPassSupport {

	private static final String CENTERS = "/api/v1/admin/platform/centers";
	private static final String CREATE = "create_center";
	private static final String EDIT = "edit_center";

	private final UUID account = UUID.randomUUID();
	private Admin app;
	private UUID qualification;

	@BeforeEach
	void qualify() throws Exception {
		sql("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", account, login("app."));
		sql("insert into private.app_admins(account_id,granted_at) values (?,?)", account, odt(clock.base().minusSeconds(1)));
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

	private static String login(String prefix) {
		return prefix + UUID.randomUUID().toString().substring(0, 18);
	}

	private UUID currentQualification() throws Exception {
		return UUID.fromString(text("select qualification_id from private.app_admins where account_id=?", account));
	}

	private static JsonNode data(Reply reply) {
		ok(reply);
		return reply.data();
	}

	private static Map<String, Object> basic(String name) {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("name", name);
		out.put("address", "서울시 중구 24");
		out.put("phone", "02-000-0024");
		out.put("openingHours", "06:00-22:00");
		out.put("description", "소개");
		return out;
	}

	private static Map<String, Object> full(String name) {
		Map<String, Object> out = basic(name);
		out.put("openBeforeMin", 10080);
		out.put("bookBeforeMin", 60);
		out.put("cancelBeforeMin", 120);
		out.put("remindBeforeMin", 30);
		out.put("waitCapacity", 4);
		return out;
	}

	private static Map<String, Object> with(Map<String, Object> input, String key, Object value) {
		Map<String, Object> out = new LinkedHashMap<>(input);
		out.put(key, value);
		return out;
	}

	private static Map<String, Object> without(Map<String, Object> input, String key) {
		Map<String, Object> out = new LinkedHashMap<>(input);
		out.remove(key);
		return out;
	}

	/** V25부터 상세에 실리는 운영 상태. */
	private static Map<String, Object> opened(Map<String, Object> center) {
		return with(with(center, "centerStatus", "active"), "statusVersion", 1);
	}

	private Reply create(String token, Map<String, Object> input, UUID r) throws Exception {
		return post(CENTERS, token, with(input, "requestId", r));
	}

	private Reply edit(String token, UUID c, Map<String, Object> input, UUID r) throws Exception {
		return call("PUT", CENTERS + "/" + c, token, with(input, "requestId", r));
	}

	private Reply centerDetail(String token, Object c) throws Exception {
		return call("GET", CENTERS + "/" + c, token, null);
	}

	private UUID created(Map<String, Object> input) throws Exception {
		return id(create(app.token(), input, UUID.randomUUID()));
	}

	private static UUID id(Reply reply) {
		assertThat(data(reply).propertyNames()).containsExactly("centerId");
		return UUID.fromString(reply.data().path("centerId").asString());
	}

	private UUID issueHead(UUID c) throws Exception {
		return UUID.fromString(data(post(CENTERS + "/" + c + "/head", app.token(),
				Map.of("loginId", login("head."), "requestId", UUID.randomUUID()))).path("accountId").asString());
	}

	private String state(String op, UUID c, Map<String, Object> input, UUID r) throws Exception {
		return data(x8(app.token(), op, r, c, input)).path("state").asString();
	}

	private static long named(String name) throws Exception {
		return count("select count(*) from app.centers where name=?", name);
	}

	/** 센터 기본 정보와 설정, 이력, 결과 수. 거절이 아무것도 남기지 않았는지 본다. */
	private String everything() throws Exception {
		return text("""
				select md5(coalesce((select string_agg(to_jsonb(c)::text,'|' order by c.id) from app.centers c),'')
				  || coalesce((select string_agg(to_jsonb(g)::text,'|' order by g.center_id) from app.center_settings g),''))
				  || (select count(*) from private.center_actions) || '/' || (select count(*) from app.command_results
				        where operation in ('create_center','edit_center'))""");
	}

	/** 이 요청의 이력이 정확히 한 건이고 사유·전후 값이 없으며 처리자가 현재 자격인지. */
	private void recorded(String op, UUID c, UUID r) throws Exception {
		assertThat(count("""
				select count(*) from private.center_actions a join app.command_results x on x.actor_kind=a.actor_kind
				   and x.actor_id=a.actor_id and x.operation=a.operation and x.result_ref=a.target_id
				where x.request_id=? and a.operation=? and a.center_id=? and a.target_id=a.center_id and a.actor_kind='app_admin'
				  and a.actor_account_id=? and a.actor_id=? and a.staff_id is null and a.occurred_at=?
				  and num_nonnulls(a.reason,a.before_value,a.after_value)=0""", r, op, c, account, qualification,
				odt(clock.base()))).isOne();
	}

	// ---------------------------------------------------------------- 생성·상세·수정

	@Test
	void createMakesOneCenterWithSettingsAndEditChangesOnlyTheBasics() throws Exception {
		String name = login("새 센터 ");
		Map<String, Object> input = full(name);
		UUID r = UUID.randomUUID();
		UUID c = id(create(app.token(), input, r));
		assertThat(id(create(app.token(), input, r))).isEqualTo(c);
		assertThat(named(name)).isOne();
		recorded(CREATE, c, r);
		assertThat(text("""
				select concat_ws(',',open_before_min,book_before_min,cancel_before_min,remind_before_min,wait_capacity)
				from app.center_settings where center_id=?""", c)).isEqualTo("10080,60,120,30,4");
		JsonNode seen = data(centerDetail(app.token(), c));
		assertThat(seen).isEqualTo(objectMapper.valueToTree(opened(with(with(basic(name), "centerId", c), "headIssued", false))));
		assertThat(find(data(call("GET", CENTERS, app.token(), null)), "centerId", c).path("headIssued").asBoolean()).isFalse();
		// 같은 이름을 허용하고 새 요청 키는 다른 센터다.
		assertThat(created(input)).isNotEqualTo(c);
		assertThat(named(name)).isEqualTo(2);

		UUID head = issueHead(c);
		String rest = "select to_jsonb(g)||jsonb_build_object('head',(select to_jsonb(m) from private.admin_memberships m "
				+ "where m.account_id=?)) from app.center_settings g where center_id=?";
		String before = text(rest, head, c);
		Map<String, Object> next = basic(name + " 이전");
		next.put("address", "");
		next.put("phone", "");
		next.put("openingHours", "");
		next.put("description", "  여백 유지  ");
		UUID e = UUID.randomUUID();
		assertThat(id(edit(app.token(), c, next, e))).isEqualTo(c);
		recorded(EDIT, c, e);
		assertThat(text(rest, head, c)).isEqualTo(before);
		assertThat(data(centerDetail(app.token(), c))).isEqualTo(objectMapper.valueToTree(opened(with(with(next, "centerId", c), "headIssued", true))));

		// 버전 없이 나중 저장이 남고, 앞선 요청의 재전송은 되돌리지 않는다.
		Map<String, Object> last = basic(name + " 최종");
		ok(edit(app.token(), c, last, UUID.randomUUID()));
		assertThat(id(edit(app.token(), c, next, e))).isEqualTo(c);
		assertThat(data(centerDetail(app.token(), c)).path("name").asString()).isEqualTo(name + " 최종");
		assertThat(count("select count(*) from private.center_actions where center_id=? and operation='edit_center'", c)).isEqualTo(2);
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	@Test
	void differentInputsConflictAndResultsAreFoundOnlyWithTheOriginalRequest() throws Exception {
		Map<String, Object> input = full(login("결과 "));
		UUID r = UUID.randomUUID();
		assertThat(state(CREATE, null, input, r)).isEqualTo("UNKNOWN");
		// 응답을 받지 못한 생성은 서버가 만든 C를 원 요청으로 찾는다.
		create(app.token(), input, r);
		JsonNode found = data(x8(app.token(), CREATE, r, null, input));
		assertThat(found.propertyNames()).containsExactlyInAnyOrder("state", "result");
		assertThat(found.path("state").asString()).isEqualTo("DONE");
		assertThat(found.path("result").propertyNames()).containsExactly("centerId");
		UUID c = UUID.fromString(found.path("result").path("centerId").asString());
		assertThat(text("select name from app.centers where id=?", c)).isEqualTo(input.get("name"));

		String before = everything();
		for (var e : Map.<String, Object>of("description", "다름", "waitCapacity", 5).entrySet()) {
			Map<String, Object> other = with(input, e.getKey(), e.getValue());
			assertFailure(create(app.token(), other, r), 409, "REQUEST_CONFLICT");
			assertFailure(x8(app.token(), CREATE, r, null, other), 409, "REQUEST_CONFLICT");
		}
		assertThat(state(CREATE, null, input, UUID.randomUUID())).isEqualTo("UNKNOWN");
		assertFailure(x8(app.token(), CREATE, r, c, input), 400, "INVALID_INPUT");
		assertThat(everything()).isEqualTo(before);

		// 동작마다 키가 따로다. 수정은 원 C까지 대조한다.
		Map<String, Object> next = basic("결과 수정");
		assertThat(state(EDIT, c, next, r)).isEqualTo("UNKNOWN");
		ok(edit(app.token(), c, next, r));
		assertThat(data(x8(app.token(), EDIT, r, c, next)).path("result").path("centerId").asString()).isEqualTo(c.toString());
		UUID other = created(full("결과 다른 센터"));
		assertFailure(x8(app.token(), EDIT, r, other, next), 409, "REQUEST_CONFLICT");
		assertFailure(edit(app.token(), other, next, r), 409, "REQUEST_CONFLICT");
		assertFailure(edit(app.token(), c, with(next, "phone", "0"), r), 409, "REQUEST_CONFLICT");
		assertFailure(x8(app.token(), EDIT, r, null, next), 400, "INVALID_INPUT");
		assertFailure(x8(app.token(), EDIT, r, UUID.randomUUID(), next), 400, "INVALID_INPUT");
	}

	@Test
	void theSameKeySentTogetherMakesOneCenter() throws Exception {
		for (int round = 0; round < 5; round++) {
			String name = login("동시 생성 ");
			UUID r = UUID.randomUUID();
			List<Reply> replies = concurrently(6, i -> () -> create(app.token(), full(name), r));
			assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(6);
			assertThat(replies.stream().map(PlatformCenterIntegrationTest::id).distinct().count()).isOne();
			assertThat(named(name)).isOne();
			recorded(CREATE, id(replies.getFirst()), r);
		}
	}

	@Test
	void concurrentEditsAreSerializedByTheCenterAndTheLaterSaveRemains() throws Exception {
		UUID c = created(full("동시 수정"));
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> edit(app.token(), c, basic("나중 저장"), UUID.randomUUID()));
			awaitLockWaiters(1);
			exec(db, "update app.centers set name='먼저 저장' where id=?", c);
			db.commit();
			ok(pending.get());
		}
		assertThat(text("select name from app.centers where id=?", c)).isEqualTo("나중 저장");
		List<Reply> replies = concurrently(4, i -> () -> edit(app.token(), c, basic("저장 " + i), UUID.randomUUID()));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(4);
		assertThat(count("select count(*) from private.center_actions where center_id=? and operation='edit_center'", c)).isEqualTo(5);
	}

	// ---------------------------------------------------------------- 입력

	@Test
	void inputBoundariesAreCheckedTheSameWayForTheCallAndItsResult() throws Exception {
		Map<String, Integer> limits = Map.of("name", 100, "address", 200, "phone", 50, "openingHours", 500, "description", 2000);
		Map<String, Object> longest = full("");
		// 상한은 UTF-16 길이가 아니라 글자(코드 포인트) 수로 센다.
		limits.forEach((key, n) -> longest.put(key, "😀".repeat(n)));
		Map<String, Object> smallest = full(login("작은 값 "));
		smallest.putAll(Map.of("openBeforeMin", 1, "bookBeforeMin", 0, "cancelBeforeMin", 0, "remindBeforeMin", 1, "waitCapacity", 0));
		Map<String, Object> largest = full(login("큰 값 "));
		largest.putAll(Map.of("openBeforeMin", 525_600, "bookBeforeMin", 525_599, "cancelBeforeMin", 525_600, "remindBeforeMin",
				525_600, "waitCapacity", Integer.MAX_VALUE));
		for (Map<String, Object> input : List.of(longest, smallest, largest)) {
			UUID r = UUID.randomUUID();
			UUID c = id(create(app.token(), input, r));
			assertThat(state(CREATE, null, input, r)).isEqualTo("DONE");
			assertThat(data(centerDetail(app.token(), c)).path("description").asString()).isEqualTo(input.get("description"));
		}

		UUID c = created(full("입력"));
		String before = everything();
		List<Map<String, Object>> bad = new ArrayList<>();
		Map<String, Object> good = full("입력 오류");
		for (String key : good.keySet()) {
			bad.add(without(good, key));
			bad.add(with(good, key, null));
			bad.add(with(good, key, true));
			bad.add(with(good, key, good.get(key) instanceof String ? 7 : "7"));
			bad.add(with(good, key, List.of()));
		}
		limits.forEach((key, n) -> bad.add(with(good, key, "가".repeat(n + 1))));
		limits.keySet().forEach(key -> bad.add(with(good, key, "앞\u0000뒤")));
		for (String blank : List.of("", "  ", "\t\n", "\u3000\u00a0")) {
			bad.add(with(good, "name", blank));
		}
		for (String key : List.of("openBeforeMin", "bookBeforeMin", "cancelBeforeMin", "remindBeforeMin", "waitCapacity")) {
			for (Object value : List.of(-1, 2147483648L, 10_000_000_000L, 1.5, 100.0, 10000000.0)) {
				bad.add(with(good, key, value));
			}
		}
		for (String key : List.of("openBeforeMin", "cancelBeforeMin", "remindBeforeMin")) {
			assertFailure(create(app.token(), with(good, key, 525_601), UUID.randomUUID()), 400, "INVALID_INPUT");
		}
		assertFailure(create(app.token(), with(with(good, "openBeforeMin", 525_602), "bookBeforeMin", 525_601), UUID.randomUUID()), 400,
				"INVALID_INPUT");
		bad.add(with(good, "remindBeforeMin", 0));
		bad.add(with(good, "bookBeforeMin", 10080));
		for (String extra : List.of("reason", "centerId", "actorId", "expectedVersion", "centerStatus")) {
			bad.add(with(good, extra, "값"));
		}
		for (Map<String, Object> input : bad) {
			UUID r = UUID.randomUUID();
			invalid(create(app.token(), input, r), input);
			invalid(x8(app.token(), CREATE, r, null, input), input);
		}
		Map<String, Object> plain = basic("입력 오류");
		List<Map<String, Object>> badEdits = new ArrayList<>();
		for (String key : plain.keySet()) {
			badEdits.add(without(plain, key));
			badEdits.add(with(plain, key, null));
			badEdits.add(with(plain, key, 7));
			badEdits.add(with(plain, key, "가".repeat(limits.get(key) + 1)));
			badEdits.add(with(plain, key, "앞\u0000뒤"));
		}
		badEdits.add(with(plain, "name", " \u2003"));
		badEdits.add(with(plain, "reason", "사유"));
		badEdits.add(with(plain, "waitCapacity", 3));
		badEdits.add(with(plain, "expectedVersion", 1));
		for (Map<String, Object> input : badEdits) {
			UUID r = UUID.randomUUID();
			invalid(edit(app.token(), c, input, r), input);
			invalid(x8(app.token(), EDIT, r, c, input), input);
		}
		invalid(edit(app.token(), UUID.randomUUID(), plain, UUID.randomUUID()), plain);
		invalid(centerDetail(app.token(), UUID.randomUUID()), plain);
		invalid(centerDetail(app.token(), "없는-센터"), plain);
		invalid(post(CENTERS, app.token(), good), good);
		invalid(post(CENTERS, app.token(), with(good, "requestId", "1")), good);
		assertThat(everything()).isEqualTo(before);
	}

	private static void invalid(Reply reply, Object input) {
		assertThat(reply.status()).as(input + " " + reply.body()).isEqualTo(400);
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	@Test
	@ExtendWith(OutputCaptureExtension.class)
	void rejectedTextIsNotEchoedOrLogged(CapturedOutput output) throws Exception {
		String secret = UUID.randomUUID().toString();
		for (Object value : List.of(secret + "\u0000", secret.repeat(60))) {
			Map<String, Object> input = with(full("비노출"), "description", value);
			for (Reply reply : List.of(create(app.token(), input, UUID.randomUUID()),
					x8(app.token(), CREATE, UUID.randomUUID(), null, input))) {
				invalid(reply, "비노출");
				assertThat(reply.raw().body()).doesNotContain(secret);
			}
		}
		assertThat(output.getAll()).doesNotContain(secret);
	}

	// ---------------------------------------------------------------- 자격

	@ParameterizedTest
	@ValueSource(strings = { "head", "coach", "member", "initial", "expired", "revoked", "future", "mixed", "granted" })
	void onlyAQualifiedAppAdminMayReadCreateOrEdit(String who) throws Exception {
		UUID c = created(full("자격 " + who));
		UUID r = UUID.randomUUID();
		Map<String, Object> done = basic("자격 " + who);
		ok(edit(app.token(), c, done, r));
		String name = login("거절 ");
		int status = 403;
		String code = "ACCESS_DENIED";
		String token = app.token();
		switch (who) {
			case "head" -> token = newAdmin(c).token();
			case "coach" -> {
				UUID coach = UUID.randomUUID();
				sql("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", coach, login("coach."));
				sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'coach')", coach, c);
				grantAdmin(c, coach, UUID.randomUUID());
				token = adminSession(coach, null).token();
			}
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
				status = 401;
				code = "SESSION_INVALID";
			}
			case "future" -> {
				sql("update private.app_admins set granted_at=? where account_id=?", odt(clock.base().plusSeconds(60)), account);
				token = adminSession(account, null).token();
			}
			case "mixed" -> sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'coach')", account, c);
			// 회수 이력이 있는 계정은 최고 관리자 소속을 얻어도 이 업무를 할 수 없다.
			default -> {
				sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
				sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'head')", account, c);
				grantAdmin(c, account, UUID.randomUUID());
				token = adminSession(account, null).token();
			}
		}
		String before = everything();
		Map<String, Object> input = full(name);
		// 잘못된 입력과 없는 센터도 자격이 없으면 구별되지 않는다.
		for (Reply reply : List.of(centerDetail(token, c), centerDetail(token, UUID.randomUUID()), create(token, input, UUID.randomUUID()),
				create(token, with(input, "name", ""), UUID.randomUUID()), edit(token, c, basic(name), UUID.randomUUID()),
				edit(token, c, done, r), edit(token, UUID.randomUUID(), basic(name), UUID.randomUUID()),
				x8(token, CREATE, UUID.randomUUID(), null, input), x8(token, EDIT, r, c, done))) {
			assertFailure(reply, status, code);
		}
		assertThat(everything()).isEqualTo(before);
		assertThat(named(name)).isZero();
	}

	@Test
	void aRegrantedQualificationNeverSeesOldResults() throws Exception {
		String name = login("재부여 ");
		UUID r = UUID.randomUUID();
		UUID c = id(create(app.token(), full(name), r));
		UUID e = UUID.randomUUID();
		ok(edit(app.token(), c, basic(name), e));
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
		sql("update private.app_admins set revoked_at=null where account_id=?", account);
		assertFailure(x8(app.token(), CREATE, r, null, full(name)), 401, "SESSION_INVALID");
		app = adminSession(account, null);
		assertThat(currentQualification()).isNotEqualTo(qualification);
		assertThat(state(CREATE, null, full(name), r)).isEqualTo("UNKNOWN");
		assertThat(state(EDIT, c, basic(name), e)).isEqualTo("UNKNOWN");
		assertThat(count("select count(*) from private.center_actions where center_id=? and actor_id=?", c, qualification)).isEqualTo(2);
	}

	@ParameterizedTest
	@ValueSource(strings = { "revoke", "logout" })
	void losingAccessWhileWaitingForTheRequestKeyStopsTheCreation(String how) throws Exception {
		String name = login("요청 키 대기 ");
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select private.lock_request_key('app_admin',?,'create_center',?)", qualification, r);
			Pending pending = start(() -> create(app.token(), full(name), r));
			awaitLockWaiters(1);
			lose(db, how);
			db.commit();
			assertFailure(pending.get(), 401, "SESSION_INVALID");
		}
		assertThat(named(name)).isZero();
		assertThat(count("select count(*) from app.command_results where request_id=?", r)).isZero();
	}

	@ParameterizedTest
	@ValueSource(strings = { "revoke", "logout" })
	void anEditWaitingForTheCenterFinishesBeforeRevocationOrLogout(String how) throws Exception {
		UUID c = created(full("센터 대기"));
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> edit(app.token(), c, basic("대기 뒤"), r));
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
		recorded(EDIT, c, r);
		assertFailure(edit(app.token(), c, basic("대기 뒤"), r), 401, "SESSION_INVALID");
	}

	private void lose(Connection db, String how) throws SQLException {
		if (how.equals("revoke")) {
			exec(db, "update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
		}
		else {
			exec(db, "delete from private.auth_sessions where id=?", app.sessionId());
		}
	}

	// ---------------------------------------------------------------- 회원 검색·신청

	private JsonNode searched(String token, UUID c) throws Exception {
		return find(data(search(token, null)), "centerId", c);
	}

	@Test
	void aCenterAppearsToMembersOnlyAfterItsHeadIsIssuedAndStaysVisible() throws Exception {
		String name = login("공개 ");
		UUID c = created(full(name));
		String member = newMemberToken();
		ensureTerms();
		assertThat(searched(member, c)).isNull();
		assertThat(data(search(member, name)).size()).isZero();
		UUID r = UUID.randomUUID();
		Reply hidden = requestJoin(member, c, r);
		// 없는 센터와 같은 응답이라 준비 중인 센터가 있는지 알 수 없다.
		assertFailure(hidden, 403, "ACCESS_DENIED");
		assertThat(hidden.body()).isEqualTo(requestJoin(member, UUID.randomUUID(), UUID.randomUUID()).body());
		Map<String, Object> input = Map.of("termId", TERM_CENTER_SHARE);
		assertThat(data(x8(member, "request_join", r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(count("""
				select (select count(*) from app.join_requests where center_id=?)+(select count(*) from app.center_consents where center_id=?)
				  +(select count(*) from app.command_results where request_id=?)""", c, c, r)).isZero();
		// 코치만 있어도 아직 준비 중이다.
		ok(post(adminBase(c) + "/coaches", app.token(),
				Map.of("loginId", login("coach."), "permissions", List.of(), "requestId", UUID.randomUUID())));
		assertThat(searched(member, c)).isNull();

		UUID head = issueHead(c);
		JsonNode shown = searched(member, c);
		assertThat(shown).isEqualTo(objectMapper.valueToTree(with(with(with(basic(name), "centerId", c), "status", "none"), "canRequestJoin", true)));
		assertThat(data(search(member, name)).size()).isOne();
		// 첫 로그인 전이고, 비밀번호 초기화와 코치 권한 회수 뒤에도 계속 보인다. 같은 요청 키로 다시 신청할 수 있다.
		assertThat(count("select count(*) from private.accounts where id=? and temporary_hash is not null", head)).isOne();
		ok(requestJoin(member, c, r));
		ok(post("/api/v1/admin/platform/accounts/" + head + "/reset", app.token(),
				Map.of("expectedVersion", 1, "reason", "초기화", "requestId", UUID.randomUUID())));
		revokeAdmin(c, UUID.fromString(text("select id from app.center_admins where auth_user_id=?", head)));
		String other = newMemberToken();
		assertThat(searched(other, c).path("status").asString()).isEqualTo("none");
		assertThat(searched(member, c).path("status").asString()).isEqualTo("pending");
		ok(requestJoin(other, c, UUID.randomUUID()));
	}

	@Test
	void hidingAnUnissuedCenterLeavesItsExistingMembersAndRequestsWorking() throws Exception {
		Gym gym = newGym("기존 자료");
		UUID c = gym.center();
		Member active = registered(gym);
		UUID lesson = newClass(gym, Duration.ofHours(4), 5, 2);
		UUID pass = newPass(gym, active, 5, null);
		String waiting = newMemberToken();
		UUID request = UUID.randomUUID();
		Reply joined = requestJoin(waiting, c, request);
		ok(joined);
		String rejected = newMemberToken();
		UUID card = join(rejected, c);
		ok(reject(gym.admin(), c, card, UUID.randomUUID()));
		String[] tokens = { active.token(), waiting, rejected };
		List<JsonNode> mine = new ArrayList<>();
		for (String token : tokens) {
			mine.add(data(myCenters(token)));
		}
		// V17 이전 방식으로 관리자를 둔 센터처럼 최고 관리자 소속 행만 없는 상태로 만든다.
		sql("delete from private.admin_memberships where account_id=?", gym.admin().accountId());
		assertThat(find(data(call("GET", CENTERS, app.token(), null)), "centerId", c).path("headIssued").asBoolean()).isFalse();
		assertThat(data(centerDetail(app.token(), c)).path("headIssued").asBoolean()).isFalse();
		for (int i = 0; i < tokens.length; i++) {
			assertThat(searched(tokens[i], c)).isNull();
			// 다시 신청할 수 있는지(V25)만 미발급에 맞춰 바뀐다.
			for (JsonNode row : mine.get(i).path("requests")) {
				((ObjectNode) row).put("canRequestAgain", false);
			}
			assertThat(data(myCenters(tokens[i]))).isEqualTo(mine.get(i));
			assertFailure(requestJoin(tokens[i], c, UUID.randomUUID()), 403, "ACCESS_DENIED");
		}
		// 이미 성공한 신청의 재전송은 기존 결과다.
		assertThat(requestJoin(waiting, c, request).data()).isEqualTo(joined.data());
		assertThat(data(classes(active.token(), c, LocalDate.ofInstant(clock.base().plus(Duration.ofHours(4)), SEOUL))).size()).isOne();
		UUID booking = bookOk(active, lesson, pass);
		assertThat(data(passes(active.token(), c)).path("passes").size()).isOne();
		assertThat(data(myBookings(active.token(), c, today(), today().plusDays(2))).size()).isOne();
		ok(cancelBooking(active.token(), booking, UUID.randomUUID()));
		ok(cancelJoin(waiting, c, UUID.fromString(joined.data().path("joinRequestId").asString()), UUID.randomUUID()));
		ok(deleteRejected(rejected, c, card, UUID.randomUUID()));
		ok(post("/api/v1/centers/" + c + "/disconnect", active.token(), Map.of("requestId", UUID.randomUUID())));
	}

	@Test
	void issuingAndApplyingAreOrderedByTheCenterLock() throws Exception {
		UUID c = created(full("발급 대기"));
		String member = newMemberToken();
		ensureTerms();
		UUID head = UUID.randomUUID();
		sql("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", head, login("head."));
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> requestJoin(member, c, UUID.randomUUID()));
			awaitLockWaiters(1);
			exec(db, "insert into private.admin_memberships(account_id,center_id,role) values (?,?,'head')", head, c);
			db.commit();
			ok(pending.get());
		}
	}

	// ---------------------------------------------------------------- 이어지는 업무와 노출

	@Test
	void aNewCenterRunsFromCreationThroughHeadIssueToEverydayWork() throws Exception {
		String name = login("흐름 ");
		UUID c = created(full(name));
		UUID head = issueHead(c);
		UUID type = newClassType(app, c, "필라테스");
		Gym gym = new Gym(c, app, type);
		Member member = registered(gym);
		UUID pass = newPass(gym, member, 3, null);
		UUID lesson = newClass(gym, Duration.ofHours(30), 1, null);
		// 생성 때 넣은 설정이 수업에 그대로 쓰인다.
		assertThat(text("""
				select concat_ws(',',extract(epoch from starts_at-opens_at)::int/60,extract(epoch from starts_at-booking_closes_at)::int/60,
				  extract(epoch from starts_at-cancel_closes_at)::int/60,extract(epoch from starts_at-remind_at)::int/60,wait_capacity)
				from app.classes where id=?""", lesson)).isEqualTo("10080,60,120,30,4");
		UUID booking = bookOk(member, lesson, pass);
		ok(edit(app.token(), c, basic(name + " 수정"), UUID.randomUUID()));
		JsonNode joined = data(myCenters(member.token())).path("active").get(0);
		assertThat(joined.path("name").asString()).isEqualTo(name + " 수정");
		ok(cancelBooking(member.token(), booking, UUID.randomUUID()));

		// 센터와 회원 응답에는 앱 관리자와 발급 여부가 없다.
		String appLogin = text("select login_id from private.accounts where id=?", account);
		UUID adminId = UUID.fromString(text("select id from app.center_admins where auth_user_id=?", head));
		Admin staff = adminSession(head, adminId);
		for (Reply reply : List.of(call("GET", adminBase(c) + "/staff-history", staff.token(), null),
				call("GET", "/api/v1/admin/me/centers", staff.token(), null), listJoins(staff, c),
				call("GET", adminBase(c) + "/members/" + member.centerMemberId(), staff.token(), null),
				search(member.token(), null), myCenters(member.token()),
				call("GET", "/api/v1/me/notifications?centerId=" + c, member.token(), null), centerDetail(app.token(), c))) {
			ok(reply);
			assertThat(reply.raw().body()).doesNotContain(account.toString(), qualification.toString(), appLogin);
		}
		assertThat(search(member.token(), null).raw().body() + myCenters(member.token()).raw().body())
			.doesNotContain("headIssued", "centerStatus", "statusVersion");
		assertThat(data(call("GET", adminBase(c) + "/staff-history", staff.token(), null)).size()).isOne();
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void databaseRightsStayMinimalAndHistoryIsConstrained() throws Exception {
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace,'core'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isZero();
		assertThat(text("""
				select string_agg(p.proname||':'||pg_get_userbyid(p.proowner)||':'||p.prosecdef||':'||
				    has_function_privilege('gym_app',p.oid,'EXECUTE'),',' order by p.proname)
				from pg_proc p where p.pronamespace='private'::regnamespace and 'search_path=""'=any(p.proconfig)
				  and p.proname in ('app_actor','center_command','center_request','center_result','head_issued','platform_center')"""))
			.isEqualTo("app_actor:gym_auth:false:false,center_command:gym_auth:true:true,center_request:gym_auth:false:false,"
					+ "center_result:gym_auth:true:true,head_issued:gym_auth:true:false,platform_center:gym_auth:true:true");
		assertThat(count("""
				select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.centers'::regclass,
				  'app.center_settings'::regclass,'private.center_actions'::regclass,'private.admin_memberships'::regclass)""")).isEqualTo(4);
		assertThat(count("""
				select count(*) from information_schema.column_privileges where table_schema in ('app','private')
				  and grantee in ('gym_app','PUBLIC') and table_name<>'shedlock'""")).isZero();
		// 이력은 쓰기만, 센터 쓰기는 운영 명령 소유자에게만 있다.
		assertThat(text("""
				select string_agg(distinct privilege_type,',') from information_schema.column_privileges
				where grantee='gym_auth' and table_schema='private' and table_name='center_actions'""")).isEqualTo("INSERT");
		assertThat(text("""
				select string_agg(distinct privilege_type||':'||column_name,',') from information_schema.column_privileges
				where grantee='gym_auth' and table_schema='app' and table_name='centers' and privilege_type<>'SELECT'""")).isEqualTo("UPDATE:id");
		assertThat(count("""
				select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and (has_schema_privilege(r.rolname,'private','CREATE') or has_schema_privilege(r.rolname,'core','CREATE'))""")).isZero();
		UUID c = created(full("제약"));
		String insert = """
				insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,reason)
				values (gen_random_uuid(),?,?,?,?,?,?,now(),?)""";
		UUID admin = newAdmin(c).adminId();
		for (Object[] row : new Object[][] { { "admin", admin, CREATE, c, null }, { "app_admin", qualification, EDIT, admin, null },
				{ "app_admin", qualification, EDIT, c, "사유" }, { "app_admin", qualification, "remove_center", c, null } }) {
			assertThat(sqlState(() -> sql(insert, c, row[0], account, row[1], row[2], row[3], row[4]))).isEqualTo("23514");
		}
		for (String denied : List.of("select private.head_issued('" + c + "')", "select * from app.centers",
				"select private.provision_center(gen_random_uuid(),'x','','','','',2,1,0,1,0)",
				"select private.edit_center('" + c + "','x','','','','')", "select * from private.center_actions")) {
			assertThat(sqlState(() -> {
				try (Connection db = appConnection()) {
					exec(db, denied);
				}
			})).as(denied).isEqualTo("42501");
		}
	}

	private interface Sql {

		void run() throws Exception;

	}

	private static String sqlState(Sql work) throws Exception {
		try {
			work.run();
		}
		catch (SQLException e) {
			return e.getSQLState();
		}
		return "거절되지 않음";
	}

}
