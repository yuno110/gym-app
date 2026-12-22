package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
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

/** V23. 앱 관리자의 직원 관리 8개와 AM11-head 사유, ST-history 표시. 업무는 실제 HTTP로 부르고 효과·이력은 DB에서 대조한다. */
class AppAdminStaffIntegrationTest extends HoldPassSupport {

	private static final String WHY = "직원사유-비공개";
	private static final String PLATFORM = "/api/v1/admin/platform/";
	private static final List<String> BASIC = List.of("notice_read", "schedule_read");
	private static final List<String> HISTORY = List.of("history_read", "member_read", "pass_read");
	/** 기존 코치를 바꾸는 네 동작. 재활성화는 비활성 코치가 필요하다. */
	private static final List<String> EDITS = List.of("replace_coach_permissions", "reset_coach", "deactivate_coach",
			"reactivate_coach");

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

	private long events() throws Exception {
		return count("select count(*) from private.staff_events where actor_account_id=?", account);
	}

	private long results(UUID r) throws Exception {
		return count("select count(*) from app.command_results where request_id=?", r);
	}

	/** 거절이 아무것도 남기지 않았는지 볼 때 쓰는 센터의 직원 상태 전체. */
	private String staffState(UUID c) throws Exception {
		return text("""
				select coalesce(jsonb_agg(to_jsonb(m) || jsonb_build_object('hash',k.temporary_hash,'until',k.temporary_until,
				    'sessions',(select count(*) from private.auth_sessions s where s.account_id=m.account_id)) order by m.account_id),
				  '[]')::text || (select count(*) from private.staff_events e where e.center_id=x.id)
				from app.centers x left join private.admin_memberships m on m.center_id=x.id
				left join private.accounts k on k.id=m.account_id where x.id=? group by x.id""", c);
	}

	private static void denied(Reply reply) {
		assertFailure(reply, 403, "ACCESS_DENIED");
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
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

	private static Map<String, Object> with(Map<String, Object> input, String key, Object value) {
		Map<String, Object> out = new LinkedHashMap<>(input);
		out.put(key, value);
		return out;
	}

	private String coaches(UUID c) {
		return adminBase(c) + "/coaches";
	}

	private Reply get(String path, Admin actor) throws Exception {
		return call("GET", path, actor.token(), null);
	}

	/** 변경 7개의 경로와 본문. input은 X8에 그대로 보내는 원 입력(대상 계정 포함)이다. */
	private Reply send(Admin actor, UUID c, String op, Map<String, Object> input, UUID r) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>(input);
		body.put("requestId", r);
		Object target = body.remove("accountId");
		String path = switch (op) {
			case "issue_head" -> PLATFORM + "centers/" + c + "/head";
			case "reset_head" -> PLATFORM + "accounts/" + target + "/reset";
			case "issue_coach" -> coaches(c);
			case "replace_coach_permissions" -> coaches(c) + "/" + target + "/permissions";
			case "reset_coach" -> coaches(c) + "/" + target + "/reset";
			case "deactivate_coach" -> coaches(c) + "/" + target + "/deactivate";
			case "reactivate_coach" -> coaches(c) + "/" + target + "/reactivate";
			default -> throw new IllegalArgumentException(op);
		};
		return call(op.equals("replace_coach_permissions") ? "PUT" : "POST", path, actor.token(), body);
	}

	private Reply ask(Admin actor, UUID c, String op, Map<String, Object> input, UUID r) throws Exception {
		return x8(actor.token(), op, r, op.equals("reset_head") ? null : c, input);
	}

	private static String state(Reply reply) {
		return data(reply).path("state").asString();
	}

	private static boolean temporary(String op) {
		return !op.equals("replace_coach_permissions") && !op.equals("deactivate_coach");
	}

	/** 기존 코치 변경의 입력. 사유는 넣지 않는다. */
	private static Map<String, Object> edit(String op, UUID coach, int version, List<String> permissions) {
		Map<String, Object> out = map("accountId", coach, "expectedVersion", version);
		if (op.equals("replace_coach_permissions") || op.equals("reactivate_coach")) {
			out.put("permissions", permissions);
		}
		return out;
	}

	/**
	 * 앱 관리자 변경 한 번. 임시값은 최초 응답에만, 결과·이력은 1건, 같은 R 재전송과 X8은 새 효과 0. change는 "사유|전|후"
	 * (없으면 "-")다.
	 */
	private UUID change(UUID c, String op, Map<String, Object> input, String change) throws Exception {
		UUID r = UUID.randomUUID();
		long before = events();
		JsonNode first = data(send(app, c, op, input, r));
		if (temporary(op)) {
			assertThat(first.propertyNames()).as(op)
				.containsExactlyInAnyOrder("accountId", "temporaryPassword", "temporaryUntil");
		}
		else {
			assertThat(first.propertyNames()).as(op).containsExactly("accountId");
		}
		UUID target = UUID.fromString(first.path("accountId").asString());
		String state = staffState(c);
		JsonNode again = data(send(app, c, op, input, r));
		assertThat(again.propertyNames()).as(op).containsExactly("accountId");
		assertThat(again.path("accountId").asString()).isEqualTo(target.toString());
		JsonNode known = data(ask(app, c, op, input, r));
		assertThat(known.propertyNames()).containsExactlyInAnyOrder("state", "result");
		assertThat(known.path("state").asString()).as(op).isEqualTo("DONE");
		assertThat(known.path("result")).isEqualTo(again);
		assertThat(staffState(c)).as(op).isEqualTo(state);
		assertThat(events()).as(op).isEqualTo(before + 1);
		assertThat(count("""
				select count(*) from private.staff_events e join app.command_results x
				  on x.actor_kind=e.actor_kind and x.actor_id=e.actor_id and x.operation=e.operation and x.result_ref=e.target_id
				where x.request_id=? and e.center_id=? and e.operation=? and e.target_id=? and e.actor_kind='app_admin'
				  and e.actor_account_id=? and e.actor_id=? and e.staff_id is null
				  and e.version=(select m.version from private.admin_memberships m where m.account_id=e.target_id)""",
				r, c, op, target, account, qualification)).as(op).isOne();
		assertThat(text("""
				select coalesce(reason||'|'||before_value||'|'||after_value,'-') from private.staff_events
				where target_id=? order by id desc limit 1""", target)).as(op).isEqualTo(change);
		return target;
	}

	private static String log(String before, String after) {
		return WHY + "|" + before + "|" + after;
	}

	private UUID coach(UUID c, List<String> permissions) throws Exception {
		return UUID.fromString(data(send(app, c, "issue_coach", map("loginId", login("coach."), "permissions", permissions),
				UUID.randomUUID())).path("accountId").asString());
	}

	private Admin session(UUID coach) throws Exception {
		return adminSession(coach, null);
	}

	// ---------------------------------------------------------------- 8개 업무

	@Test
	void allEightOperationsWorkInTwoCentersWithoutAffiliationEvenBeforeAHeadIsIssued() throws Exception {
		UUID ready = provisionCenter("발급된 지점");
		Admin head = newAdmin(ready);
		UUID bare = provisionCenter("미발급 지점");
		List<UUID> made = new ArrayList<>();
		// 한 단계씩 두 센터를 번갈아 처리한다.
		for (UUID c : List.of(ready, bare)) {
			assertThat(data(get(coaches(c), app)).size()).isZero();
			assertThat(data(get(adminBase(c) + "/staff-history", app)).size()).isZero();
			made.add(change(c, "issue_coach", map("loginId", login("coach."), "permissions", BASIC), "-"));
		}
		for (int i = 0; i < 2; i++) {
			UUID c = i == 0 ? ready : bare;
			UUID u = made.get(i);
			Admin worker = session(u);
			String mine = "/api/v1/admin/me/centers";
			change(c, "replace_coach_permissions", with(edit("replace_coach_permissions", u, 1, HISTORY), "reason", WHY),
					log("{\"version\": 1, \"permissions\": [\"notice_read\", \"schedule_read\"]}",
							"{\"version\": 2, \"permissions\": [\"history_read\", \"member_read\", \"pass_read\"]}"));
			assertThat(data(get(mine, worker)).get(0).path("version").asInt()).isEqualTo(2);
			// 첫 비밀번호를 정한 코치와 임시값이 남은 코치의 변경 전 값이 다르다.
			sql("update private.accounts set password_hash='x',password_changed_at=now(),temporary_hash=null,temporary_until=null "
					+ "where id=?", u);
			change(c, "reset_coach", with(edit("reset_coach", u, 2, null), "reason", WHY),
					log("{\"version\": 2, \"password_change_required\": false}",
							"{\"version\": 3, \"password_change_required\": true}"));
			assertFailure(get(mine, worker), 401, "SESSION_INVALID");
			change(c, "reset_coach", with(edit("reset_coach", u, 3, null), "reason", WHY),
					log("{\"version\": 3, \"password_change_required\": true}",
							"{\"version\": 4, \"password_change_required\": true}"));
			change(c, "deactivate_coach", with(edit("deactivate_coach", u, 4, null), "reason", WHY),
					log("{\"active\": true, \"version\": 4}", "{\"active\": false, \"version\": 5}"));
			JsonNode row = data(get(coaches(c) + "/" + u, app));
			assertThat(row.path("active").asBoolean()).isFalse();
			// 같은 권한 집합이면 순서가 달라도 단순 재활성화다.
			change(c, "reactivate_coach", edit("reactivate_coach", u, 5, HISTORY.reversed()), "-");
			change(c, "deactivate_coach", with(edit("deactivate_coach", u, 6, null), "reason", WHY),
					log("{\"active\": true, \"version\": 6}", "{\"active\": false, \"version\": 7}"));
			change(c, "reactivate_coach", with(edit("reactivate_coach", u, 7, List.of()), "reason", WHY),
					log("{\"version\": 7, \"permissions\": [\"history_read\", \"member_read\", \"pass_read\"]}",
							"{\"version\": 8, \"permissions\": []}"));
			JsonNode list = data(get(coaches(c), app));
			assertThat(list.size()).isOne();
			assertThat(list.get(0)).isEqualTo(data(get(coaches(c) + "/" + u, app)));
			assertThat(list.get(0).propertyNames())
				.containsExactlyInAnyOrder("accountId", "loginId", "active", "permissions", "version");
			assertThat(data(get(adminBase(c) + "/staff-history", app)).size()).isEqualTo(8);
		}
		assertThat(data(get(coaches(ready), head))).isEqualTo(data(get(coaches(ready), app)));
		assertThat(data(get(adminBase(ready) + "/staff-history", head)))
			.isEqualTo(data(get(adminBase(ready) + "/staff-history", app)));
		// 최고 관리자가 없는 센터도 그대로 미발급이고 앱 관리자에게는 소속·A가 생기지 않는다.
		assertThat(count("select count(*) from private.admin_memberships where center_id=? and role='head'", bare)).isZero();
		assertThat(count("select count(*) from private.admin_memberships where account_id=?", account)).isZero();
		assertThat(count("select count(*) from app.center_admins where auth_user_id=? or id=?", account, qualification)).isZero();
		assertThat(data(get("/api/v1/admin/me/centers", app)).size()).isZero();
	}

	@Test
	void headIssueStaysReasonlessAndHeadResetAlwaysRecordsTheReason() throws Exception {
		UUID c = provisionCenter("최고 관리자");
		Map<String, Object> issue = map("loginId", login("head."));
		invalid(send(app, c, "issue_head", with(issue, "reason", WHY), UUID.randomUUID()));
		UUID head = change(c, "issue_head", issue, "-");
		Map<String, Object> input = map("accountId", head, "expectedVersion", 1);
		String state = staffState(c);
		for (Object bad : Arrays.asList(null, "", " ", "\u3000\u00a0\u2003", 7, true, List.of(WHY))) {
			invalid(send(app, c, "reset_head", with(input, "reason", bad), UUID.randomUUID()));
			invalid(ask(app, c, "reset_head", with(input, "reason", bad), UUID.randomUUID()));
		}
		invalid(send(app, c, "reset_head", input, UUID.randomUUID()));
		assertThat(staffState(c)).isEqualTo(state);
		change(c, "reset_head", with(input, "reason", "\u3000" + WHY + "\u00a0"),
				log("{\"version\": 1, \"password_change_required\": true}",
						"{\"version\": 2, \"password_change_required\": true}"));
		// 최고 관리자에게는 AM11-head가 열리지 않는다.
		denied(send(adminSession(head, null), c, "reset_head", with(map("accountId", head, "expectedVersion", 2), "reason", WHY),
				UUID.randomUUID()));
	}

	/** V21까지의 사유 없는 reset_head는 X8에서만 옛 형식으로 대조한다. 새 변경은 같은 R이라도 사유가 필요하다. */
	@Test
	void reasonlessHeadResetsFromBeforeAreFoundOnlyByResultLookup() throws Exception {
		UUID c = provisionCenter("옛 초기화");
		Admin head = newAdmin(c);
		Map<String, Object> old = map("accountId", head.accountId(), "expectedVersion", 1);
		UUID r = UUID.randomUUID();
		assertThat(state(ask(app, c, "reset_head", old, r))).isEqualTo("UNKNOWN");
		sql("""
				insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
				values ('app_admin',?,'reset_head',?,private.command_input_hash(
				  jsonb_build_object('centerId',null,'accountId',?::text,'expectedVersion',1)),'OK',?)""", qualification, r,
				head.accountId().toString(), head.accountId());
		JsonNode known = data(ask(app, c, "reset_head", old, r));
		assertThat(known.path("state").asString()).isEqualTo("DONE");
		assertThat(known.path("result").propertyNames()).containsExactly("accountId");
		assertFailure(ask(app, c, "reset_head", with(old, "reason", WHY), r), 409, "REQUEST_CONFLICT");
		assertFailure(ask(app, c, "reset_head", with(old, "expectedVersion", 2), r), 409, "REQUEST_CONFLICT");
		invalid(send(app, c, "reset_head", old, r));
		assertFailure(send(app, c, "reset_head", with(old, "reason", WHY), r), 409, "REQUEST_CONFLICT");
		assertThat(events()).isZero();
	}

	// ---------------------------------------------------------------- 사유

	@Test
	void reasonsAreRequiredTrimmedAndHashed() throws Exception {
		UUID c = provisionCenter("사유");
		UUID u = coach(c, BASIC);
		for (String op : EDITS) {
			boolean reactivating = op.equals("reactivate_coach");
			if (reactivating) {
				sql("update private.admin_memberships set active=false where account_id=?", u);
			}
			int version = Integer.parseInt(text("select version from private.admin_memberships where account_id=?", u));
			Map<String, Object> input = edit(op, u, version, reactivating ? BASIC : HISTORY);
			String state = staffState(c);
			List<Map<String, Object>> bad = new ArrayList<>();
			for (Object value : Arrays.asList(null, "", " \t\n", "\u3000\u00a0\u2003\u0085", 7, false, Map.of("a", 1))) {
				bad.add(with(input, "reason", value));
			}
			bad.add(with(with(input, "reason", WHY), "before", Map.of()));
			bad.add(with(with(input, "reason", WHY), "actorId", qualification));
			for (Map<String, Object> wrong : bad) {
				invalid(send(app, c, op, wrong, UUID.randomUUID()));
				invalid(ask(app, c, op, wrong, UUID.randomUUID()));
			}
			invalid(send(app, c, op, input, UUID.randomUUID()));
			if (reactivating) {
				// X8은 현재 권한으로 다시 판정하지 않고 해시로만 찾는다.
				assertThat(state(ask(app, c, op, input, UUID.randomUUID()))).isEqualTo("UNKNOWN");
			}
			else {
				invalid(ask(app, c, op, input, UUID.randomUUID()));
			}
			assertThat(staffState(c)).as(op).isEqualTo(state);
			UUID r = UUID.randomUUID();
			ok(send(app, c, op, with(input, "reason", "\u2003 " + WHY + "\u3000"), r));
			assertThat(text("select reason from private.staff_events where target_id=? order by id desc limit 1", u))
				.isEqualTo(WHY);
			assertThat(state(ask(app, c, op, with(input, "reason", WHY), r))).isEqualTo("DONE");
			assertFailure(ask(app, c, op, with(input, "reason", "다른 사유"), r), 409, "REQUEST_CONFLICT");
			assertFailure(send(app, c, op, with(input, "reason", "다른 사유"), r), 409, "REQUEST_CONFLICT");
			assertThat(results(r)).isOne();
		}
	}

	@Test
	void unneededReasonsAreRejectedAndStateIsJudgedBeforeTheReason() throws Exception {
		UUID c = provisionCenter("불필요 사유");
		Admin head = newAdmin(c);
		invalid(send(app, c, "issue_coach", map("loginId", login("c."), "permissions", BASIC, "reason", WHY), UUID.randomUUID()));
		invalid(ask(app, c, "issue_coach", map("loginId", login("c."), "permissions", BASIC, "reason", WHY), UUID.randomUUID()));
		UUID u = coach(c, BASIC);
		Map<String, Object> same = edit("reactivate_coach", u, 1, BASIC);
		// 활성 코치이거나 버전이 다르면 사유 판정보다 상태 변화가 먼저다.
		assertFailure(send(app, c, "reactivate_coach", with(same, "reason", WHY), UUID.randomUUID()), 409, "STATE_CHANGED");
		ok(send(app, c, "deactivate_coach", with(edit("deactivate_coach", u, 1, null), "reason", WHY), UUID.randomUUID()));
		assertFailure(send(app, c, "reactivate_coach", with(same, "reason", WHY), UUID.randomUUID()), 409, "STATE_CHANGED");
		same.put("expectedVersion", 2);
		String state = staffState(c);
		invalid(send(app, c, "reactivate_coach", with(same, "reason", WHY), UUID.randomUUID()));
		invalid(send(app, c, "reactivate_coach", edit("reactivate_coach", u, 2, HISTORY), UUID.randomUUID()));
		// 최고 관리자는 다섯 동작 어디에서도 reason을 보낼 수 없고 기존 입력은 그대로 성공한다.
		for (String op : EDITS) {
			invalid(send(head, c, op, with(edit(op, u, 2, HISTORY), "reason", WHY), UUID.randomUUID()));
			invalid(ask(head, c, op, with(edit(op, u, 2, HISTORY), "reason", WHY), UUID.randomUUID()));
		}
		invalid(send(head, c, "issue_coach", map("loginId", login("c."), "permissions", BASIC, "reason", WHY), UUID.randomUUID()));
		assertThat(staffState(c)).isEqualTo(state);
		int version = 2;
		for (String op : List.of("reactivate_coach", "replace_coach_permissions", "reset_coach", "deactivate_coach")) {
			UUID r = UUID.randomUUID();
			Map<String, Object> input = edit(op, u, version++, HISTORY);
			ok(send(head, c, op, input, r));
			assertThat(state(ask(head, c, op, input, r))).isEqualTo("DONE");
		}
		assertThat(count("""
				select count(*) from private.staff_events where center_id=? and actor_kind='admin' and actor_id=? and staff_id=actor_id
				  and num_nonnulls(reason,before_value,after_value)=0""", c, head.adminId())).isEqualTo(4);
	}

	@Test
	@ExtendWith(OutputCaptureExtension.class)
	void nulInReasonsIsAnInputErrorAndSecretsStayOutOfResponsesAndLogs(CapturedOutput output) throws Exception {
		UUID c = provisionCenter("NUL 사유");
		Admin head = newAdmin(c);
		UUID u = coach(c, BASIC);
		String secret = UUID.randomUUID().toString();
		Map<String, Map<String, Object>> inputs = new LinkedHashMap<>();
		inputs.put("reset_head", map("accountId", head.accountId(), "expectedVersion", 1));
		for (String op : EDITS) {
			inputs.put(op, edit(op, u, 1, HISTORY));
		}
		String state = staffState(c);
		for (var e : inputs.entrySet()) {
			UUID r = UUID.randomUUID();
			Map<String, Object> bad = with(e.getValue(), "reason", secret + "\u0000" + secret);
			for (Reply reply : List.of(send(app, c, e.getKey(), bad, r), ask(app, c, e.getKey(), bad, r))) {
				invalid(reply);
				assertThat(reply.raw().body()).doesNotContain(secret);
			}
			assertThat(results(r)).isZero();
		}
		assertThat(staffState(c)).isEqualTo(state);
		Reply reset = send(app, c, "reset_coach", with(edit("reset_coach", u, 1, null), "reason", secret), UUID.randomUUID());
		ok(reset);
		assertThat(reset.raw().body()).doesNotContain(secret);
		assertThat(output.getAll()).doesNotContain(secret, reset.data().path("temporaryPassword").asString());
	}

	// ---------------------------------------------------------------- 이력 표시

	@Test
	void historyShowsEachReaderOnlyItsKeysAndNeverTheAppAdmin() throws Exception {
		UUID c = provisionCenter("이력");
		UUID other = provisionCenter("다른 이력");
		coach(other, BASIC);
		Admin head = newAdmin(c);
		UUID u = coach(c, BASIC);
		ok(send(app, c, "replace_coach_permissions", with(edit("replace_coach_permissions", u, 1, HISTORY), "reason", WHY),
				UUID.randomUUID()));
		ok(send(head, c, "replace_coach_permissions", edit("replace_coach_permissions", u, 2, HISTORY), UUID.randomUUID()));
		ok(send(app, c, "reset_head", with(map("accountId", head.accountId(), "expectedVersion", 1), "reason", WHY),
				UUID.randomUUID()));
		head = adminSession(head.accountId(), head.adminId());
		String headLogin = text("select login_id from private.accounts where id=?", head.accountId());
		String appLogin = text("select login_id from private.accounts where id=?", account);
		List<String> operations = List.of("reset_head", "replace_coach_permissions", "replace_coach_permissions", "issue_coach");
		List<String> roles = List.of("app_admin", "head", "app_admin", "app_admin");
		List<UUID> targets = List.of(head.accountId(), u, u, u);
		Admin reader = session(u);
		for (Admin viewer : List.of(app, head, reader)) {
			Reply reply = get(adminBase(c) + "/staff-history", viewer);
			JsonNode rows = data(reply);
			assertThat(rows.size()).isEqualTo(4);
			for (int i = 0; i < 4; i++) {
				List<String> keys = new ArrayList<>(List.of("occurredAt", "operation", "actorRole"));
				JsonNode row = rows.get(i);
				if (roles.get(i).equals("head")) {
					keys.add("actorLoginId");
					assertThat(row.path("actorLoginId").asString()).isEqualTo(headLogin);
				}
				if (viewer != reader) {
					keys.add("accountId");
					assertThat(row.path("accountId").asString()).isEqualTo(targets.get(i).toString());
				}
				assertThat(row.propertyNames()).containsExactlyInAnyOrderElementsOf(keys);
				assertThat(row.path("operation").asString()).isEqualTo(operations.get(i));
				assertThat(row.path("actorRole").asString()).isEqualTo(roles.get(i));
			}
			assertThat(reply.raw().body()).doesNotContain(WHY, appLogin, account.toString(), qualification.toString(), "version",
					"permissions\":");
			if (viewer == reader) {
				assertThat(reply.raw().body()).doesNotContain(u.toString(), head.accountId().toString());
			}
		}
		// 이력 권한이 없는 코치와 다른 센터의 직원에게는 닫혀 있다.
		ok(send(head, c, "replace_coach_permissions", edit("replace_coach_permissions", u, 3, BASIC), UUID.randomUUID()));
		denied(get(adminBase(c) + "/staff-history", reader));
		denied(get(adminBase(c) + "/staff-history", newAdmin(other)));
	}

	// ---------------------------------------------------------------- 센터 격리

	@Test
	void pathCenterAndTargetRoleMustMatchAndCoachesStayOutOfPlatformAccounts() throws Exception {
		UUID c = provisionCenter("지점 하나");
		UUID far = provisionCenter("지점 둘");
		Admin head = newAdmin(c);
		UUID u = coach(c, BASIC);
		UUID r = UUID.randomUUID();
		Map<String, Object> done = with(edit("reset_coach", u, 1, null), "reason", WHY);
		ok(send(app, c, "reset_coach", done, r));
		String here = staffState(c);
		String there = staffState(far);
		long before = events();
		// 다른 센터 경로의 코치, 코치 경로의 최고 관리자·앱 관리자·없는 계정.
		record Wrong(UUID center, UUID target, int version) {
		}
		for (Wrong w : List.of(new Wrong(far, u, 2), new Wrong(c, head.accountId(), 1), new Wrong(c, account, 1),
				new Wrong(c, UUID.randomUUID(), 1))) {
			denied(get(coaches(w.center()) + "/" + w.target(), app));
			for (String op : EDITS) {
				Map<String, Object> input = with(edit(op, w.target(), w.version(), HISTORY), "reason", WHY);
				denied(send(app, w.center(), op, input, UUID.randomUUID()));
				denied(ask(app, w.center(), op, input, UUID.randomUUID()));
			}
		}
		assertFailure(send(app, far, "reset_coach", done, r), 409, "REQUEST_CONFLICT");
		assertFailure(ask(app, far, "reset_coach", done, r), 409, "REQUEST_CONFLICT");
		invalid(x8(app.token(), "reset_coach", r, null, done));
		assertThat(data(get(coaches(far), app)).size()).isZero();
		// AM6과 AM11-head는 코치를 다루지 않는다.
		for (JsonNode row : data(get(PLATFORM + "accounts", app))) {
			assertThat(row.path("accountId").asString()).isNotEqualTo(u.toString());
			assertThat(row.path("role").asString()).isIn("head", "app_admin");
		}
		invalid(get(PLATFORM + "accounts/" + u, app));
		invalid(send(app, c, "reset_head", with(map("accountId", u, "expectedVersion", 2), "reason", WHY), UUID.randomUUID()));
		invalid(send(app, c, "reset_head", with(map("accountId", account, "expectedVersion", 1), "reason", WHY),
				UUID.randomUUID()));
		assertThat(staffState(c)).isEqualTo(here);
		assertThat(staffState(far)).isEqualTo(there);
		assertThat(events()).isEqualTo(before);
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
	void ownerRoleSeesOnlyTheSelectedCenterAndNothingRemainsOnAReusedConnection() throws Exception {
		UUID c = provisionCenter("행 정책 하나");
		UUID far = provisionCenter("행 정책 둘");
		Admin farHead = newAdmin(far);
		coach(c, BASIC);
		coach(far, BASIC);
		String list = "select jsonb_array_length(private.staff_read(?,?,?,null))";
		try (Connection db = appConnection()) {
			db.setAutoCommit(false);
			actor(db, app);
			for (UUID x : List.of(c, far, c)) {
				assertThat(read(db, list, odt(clock.base()), "coaches", x)).isEqualTo("1");
				assertThat(read(db, list, odt(clock.base()), "history", x)).isEqualTo("1");
				assertThat(read(db, "select current_setting('gym.app_center_id',true)")).isEqualTo(x.toString());
			}
			db.commit();
			assertThat(read(db, "select coalesce(current_setting('gym.app_center_id',true),'')")).isEmpty();
			// 직원이 선택값을 흉내 내도 자기 센터만 읽는다.
			actor(db, farHead);
			exec(db, "select set_config('gym.app_center_id',?,true)", c.toString());
			assertThat(read(db, list, odt(clock.base()), "coaches", far)).isEqualTo("1");
			exec(db, "select set_config('gym.app_center_id',?,true)", c.toString());
			try {
				read(db, list, odt(clock.base()), "coaches", c);
				throw new AssertionError("다른 센터가 열림");
			}
			catch (SQLException e) {
				assertThat(e.getSQLState()).isEqualTo("GA004");
			}
			db.rollback();
		}
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			String events = "select count(*) from private.staff_events where center_id";
			String grants = "select count(*) from app.center_admins a join private.admin_memberships m "
					+ "on m.account_id=a.auth_user_id and m.role='coach' where a.center_id";
			for (String rows : List.of(events, grants)) {
				actor(db, app);
				exec(db, "set local role gym_auth");
				assertThat(read(db, rows + "<>?", UUID.randomUUID())).as("선택 전").isEqualTo("0");
				exec(db, "select set_config('gym.app_center_id',?,true)", c.toString());
				assertThat(read(db, rows + "=?", c)).isEqualTo("1");
				assertThat(read(db, rows + "<>?", c)).isEqualTo("0");
				actor(db, farHead);
				assertThat(read(db, rows + "=?", c)).as("직원").isEqualTo("0");
				db.rollback();
			}
		}
	}

	// ---------------------------------------------------------------- 권한 거절

	private List<Reply> everything(Admin actor, UUID c) throws Exception {
		UUID any = UUID.randomUUID();
		List<Reply> out = new ArrayList<>(List.of(get(coaches(c), actor), get(coaches(c) + "/" + any, actor),
				get(adminBase(c) + "/staff-history", actor)));
		Map<String, Map<String, Object>> inputs = new LinkedHashMap<>();
		inputs.put("issue_coach", map("loginId", login("no."), "permissions", BASIC));
		for (String op : EDITS) {
			inputs.put(op, with(edit(op, any, 1, HISTORY), "reason", WHY));
		}
		for (var e : inputs.entrySet()) {
			out.add(send(actor, c, e.getKey(), e.getValue(), UUID.randomUUID()));
			out.add(ask(actor, c, e.getKey(), e.getValue(), UUID.randomUUID()));
		}
		return out;
	}

	@ParameterizedTest
	@ValueSource(strings = { "absent", "member", "initial", "expired", "revoked", "future", "mixed", "granted" })
	void unqualifiedActorsAreRejectedEverywhereWithoutEffects(String state) throws Exception {
		UUID c = provisionCenter("권한 거절");
		int status = 403;
		String code = "ACCESS_DENIED";
		Admin actor = app;
		switch (state) {
			case "absent" -> c = UUID.randomUUID();
			case "member" -> actor = new Admin(null, null, null, newMemberToken());
			case "initial" -> sql("update private.auth_sessions set initial_only=true where id=?", app.sessionId());
			case "future" -> {
				sql("update private.app_admins set granted_at=? where account_id=?", odt(clock.base().plusSeconds(60)), account);
				actor = adminSession(account, null);
			}
			case "expired" -> {
				sql("update private.auth_sessions set last_active_at=? where id=?", odt(clock.base().minus(Duration.ofHours(1))),
						app.sessionId());
				status = 401;
				code = "SESSION_INVALID";
			}
			case "revoked" -> {
				sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
				actor = adminSession(account, null);
				status = 401;
				code = "SESSION_INVALID";
			}
			case "mixed" -> sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'head')", account, c);
			// 회수 이력이 있는 계정이 최고 관리자 소속을 얻어도 직원 분기로 넘어가지 않는다.
			default -> {
				sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
				sql("insert into private.admin_memberships(account_id,center_id,role) values (?,?,'head')", account, c);
				grantAdmin(c, account, UUID.randomUUID());
				actor = adminSession(account, null);
			}
		}
		for (Reply r : everything(actor, c)) {
			assertFailure(r, status, code);
		}
		assertThat(count("select count(*) from private.staff_events where center_id=?", c)).isZero();
		assertThat(count("select count(*) from private.admin_memberships where center_id=? and role='coach'", c)).isZero();
		assertThat(count("select count(*) from app.command_results where actor_id=?", qualification)).isZero();
	}

	// ---------------------------------------------------------------- X8과 경합

	@Test
	void resultLookupIsBoundToTheQualificationAndSeparateFromTheHead() throws Exception {
		UUID c = provisionCenter("결과");
		Admin head = newAdmin(c);
		UUID u = coach(c, BASIC);
		UUID r = UUID.randomUUID();
		Map<String, Object> mine = with(edit("reset_coach", u, 1, null), "reason", WHY);
		Map<String, Object> plain = edit("reset_coach", u, 2, null);
		ok(send(app, c, "reset_coach", mine, r));
		UUID hers = UUID.randomUUID();
		ok(send(head, c, "reset_coach", plain, hers));
		assertThat(state(ask(app, c, "reset_coach", mine, r))).isEqualTo("DONE");
		assertThat(state(ask(app, c, "reset_coach", with(plain, "reason", WHY), hers))).isEqualTo("UNKNOWN");
		assertThat(state(ask(head, c, "reset_coach", edit("reset_coach", u, 1, null), r))).isEqualTo("UNKNOWN");
		long before = events();
		sql("update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
		sql("update private.app_admins set revoked_at=null where account_id=?", account);
		assertFailure(ask(app, c, "reset_coach", mine, r), 401, "SESSION_INVALID");
		app = adminSession(account, null);
		assertThat(currentQualification()).isNotEqualTo(qualification);
		assertThat(state(ask(app, c, "reset_coach", mine, r))).isEqualTo("UNKNOWN");
		assertThat(events()).isEqualTo(before);
		// 재부여 뒤에도 과거 행의 처리자는 당시 자격 그대로다.
		assertThat(count("select count(*) from private.staff_events where target_id=? and actor_id=?", u, qualification))
			.isEqualTo(2);
	}

	@Test
	void theSameKeySentTogetherHasOneEffectAndOneTemporaryPassword() throws Exception {
		UUID c = provisionCenter("동시 요청");
		UUID u = coach(c, BASIC);
		String login = login("same.");
		for (var e : Map.of("issue_coach", map("loginId", login, "permissions", BASIC), "reset_coach",
				with(edit("reset_coach", u, 1, null), "reason", WHY)).entrySet()) {
			UUID r = UUID.randomUUID();
			long before = events();
			List<Reply> replies = concurrently(4, i -> () -> send(app, c, e.getKey(), e.getValue(), r));
			assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(4);
			assertThat(replies.stream().filter(x -> x.data().has("temporaryPassword")).count()).isOne();
			assertThat(replies.stream().map(x -> x.data().path("accountId").asString()).distinct().count()).isOne();
			assertThat(events()).isEqualTo(before + 1);
			assertThat(results(r)).isOne();
		}
		assertThat(count("select count(*) from private.accounts where login_id=?", login)).isOne();
	}

	@Test
	void headAndAppAdminChangingTheSameCoachHaveOneVersionWinner() throws Exception {
		UUID c = provisionCenter("버전 경합");
		Admin head = newAdmin(c);
		UUID u = coach(c, BASIC);
		for (int version = 1; version <= 6; version++) {
			int v = version;
			List<Reply> race = concurrently(2, i -> () -> i == 0
					? send(app, c, "replace_coach_permissions",
							with(edit("replace_coach_permissions", u, v, HISTORY), "reason", WHY), UUID.randomUUID())
					: send(head, c, "reset_coach", edit("reset_coach", u, v, null), UUID.randomUUID()));
			assertThat(race).extracting(Reply::status).as(race.toString()).containsExactlyInAnyOrder(200, 409);
			assertThat(race.stream().filter(x -> x.status() == 409).findFirst().orElseThrow().errorCode())
				.isEqualTo("STATE_CHANGED");
			String winner = race.getFirst().status() == 200 ? "app_admin" : "admin";
			assertThat(text("select string_agg(actor_kind,',') from private.staff_events where target_id=? and version=?", u,
					v + 1)).isEqualTo(winner);
		}
		assertThat(data(get(coaches(c) + "/" + u, app)).path("version").asInt()).isEqualTo(7);
	}

	private void lose(Connection db, String how) throws SQLException {
		if (how.equals("revoke")) {
			exec(db, "update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
		}
		else {
			exec(db, "delete from private.auth_sessions where id=?", app.sessionId());
		}
	}

	@ParameterizedTest
	@ValueSource(strings = { "revoke", "logout" })
	void losingAccessWhileWaitingForTheRequestKeyStopsTheChange(String how) throws Exception {
		UUID c = provisionCenter("요청 키 대기");
		UUID u = coach(c, BASIC);
		Map<String, Object> input = with(edit("deactivate_coach", u, 1, null), "reason", WHY);
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select private.lock_request_key('app_admin',?,'deactivate_coach',?)", qualification, r);
			Pending pending = start(() -> send(app, c, "deactivate_coach", input, r));
			awaitLockWaiters(1);
			lose(db, how);
			db.commit();
			assertFailure(pending.get(), 401, "SESSION_INVALID");
		}
		assertThat(count("select count(*) from private.admin_memberships where account_id=? and active and version=1", u)).isOne();
		assertThat(events()).isOne();
		if (how.equals("revoke")) {
			sql("update private.app_admins set revoked_at=null where account_id=?", account);
		}
		app = adminSession(account, null);
		assertThat(state(ask(app, c, "deactivate_coach", input, r))).isEqualTo("UNKNOWN");
	}

	/** 이미 U·S를 잡은 변경은 센터를 기다리는 동안 회수·로그아웃보다 먼저 끝나고, 그 뒤 요청부터 막힌다. */
	@ParameterizedTest
	@ValueSource(strings = { "revoke", "logout" })
	void aChangeWaitingForTheCenterFinishesBeforeRevocationOrLogout(String how) throws Exception {
		UUID c = provisionCenter("센터 대기");
		UUID u = coach(c, BASIC);
		Map<String, Object> input = with(edit("deactivate_coach", u, 1, null), "reason", WHY);
		UUID r = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending pending = start(() -> send(app, c, "deactivate_coach", input, r));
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
		assertThat(events()).isEqualTo(2);
		assertFailure(send(app, c, "deactivate_coach", input, r), 401, "SESSION_INVALID");
		assertFailure(ask(app, c, "deactivate_coach", input, r), 401, "SESSION_INVALID");
		assertThat(events()).isEqualTo(2);
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void eventReasonsAreWriteOnlyAndConstrained() throws Exception {
		assertThat(count("""
				select count(*) from pg_class where oid='private.staff_events'::regclass
				  and relrowsecurity and relforcerowsecurity""")).isOne();
		assertThat(text("""
				select string_agg(distinct grantee||':'||privilege_type,',') from information_schema.column_privileges
				where table_schema='private' and table_name='staff_events' and grantee<>'gym_deploy'
				  and column_name in ('reason','before_value','after_value')""")).isEqualTo("gym_activity_detail:SELECT,gym_auth:INSERT");
		assertThat(count("""
				select count(*) from pg_proc p where p.pronamespace in ('private'::regnamespace,'core'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_proc where proname in ('staff_manager','staff_app_center','app_center_actor','app_reason',
				  'staff_request','staff_result_scope','check_issuer') and pronamespace='private'::regnamespace""")).isEqualTo(7);
		assertThat(count("""
				select count(*) from pg_proc where proname in ('staff_manager','staff_app_center','app_center_actor','app_reason',
				  'staff_request','staff_result_scope','check_issuer') and has_function_privilege('gym_app',oid,'EXECUTE')""")).isZero();
		assertThat(count("""
				select count(*) from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and has_schema_privilege(r.rolname,'private','CREATE')""")).isZero();
		UUID c = provisionCenter("이력 제약");
		UUID u = coach(c, BASIC);
		String insert = """
				insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version,
				  reason,before_value,after_value) values (now(),?,?,?,?,?,?,2,?,?::jsonb,?::jsonb)""";
		String active = "{\"version\":1,\"active\":true}";
		String closed = "{\"version\":2,\"active\":false}";
		Object[][] bad = { { "app_admin", "deactivate_coach", null, null, null },
				{ "app_admin", "replace_coach_permissions", null, null, null }, { "app_admin", "reset_coach", null, null, null },
				{ "app_admin", "reset_head", null, null, null }, { "app_admin", "deactivate_coach", " ", active, closed },
				{ "app_admin", "deactivate_coach", "사유", active, null },
				{ "app_admin", "deactivate_coach", "사유", active, "{\"version\":3,\"active\":false}" },
				{ "app_admin", "deactivate_coach", "사유", active, "{\"version\":2,\"active\":false,\"x\":1}" },
				{ "app_admin", "reset_coach", "사유", active, closed }, { "app_admin", "issue_coach", "사유", active, closed },
				{ "admin", "deactivate_coach", "사유", active, closed } };
		for (Object[] row : bad) {
			try {
				sql(insert, c, account, row[0], qualification, row[1], u, row[2], row[3], row[4]);
				throw new AssertionError("제약이 받지 않아야 함: " + Arrays.toString(row));
			}
			catch (SQLException e) {
				assertThat(e.getSQLState()).as(Arrays.toString(row)).isEqualTo("23514");
			}
		}
		for (String role : List.of("gym_app", "gym_auth")) {
			try (Connection db = deployConnection()) {
				db.setAutoCommit(false);
				exec(db, "set local role " + role);
				exec(db, "select reason from private.staff_events");
				throw new AssertionError(role + "이 사유를 읽음");
			}
			catch (SQLException e) {
				assertThat(e.getSQLState()).isEqualTo("42501");
			}
		}
	}

}
