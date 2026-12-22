package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import com.gymapp.common.db.JsonKeys;

import tools.jackson.databind.JsonNode;

/** V32 센터가 대신 하는 홀딩 신청(Y10)과 41·42의 입력 검사 보완. 신청과 조회는 모두 실제 HTTP로 부른다. */
class ProxyHoldIntegrationTest extends CenterSuspensionSupport {

	private static final String OP = "admin_create_hold";

	private static final String[] MANAGER = { "member_read", "pass_read", "pass_manage" };

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static Map<String, Object> input(Object pass, Object start, Object end) {
		return map("passId", pass.toString(), "startsOn", String.valueOf(start), "requestedEnd", String.valueOf(end));
	}

	private Reply proxy(Admin actor, UUID c, Object pass, Object start, Object end) throws Exception {
		return business(actor, c, OP, input(pass, start, end), UUID.randomUUID());
	}

	private UUID proxyOk(Admin actor, UUID c, UUID pass, LocalDate start, LocalDate end) throws Exception {
		return UUID.fromString(data(proxy(actor, c, pass, start, end)).path("holdId").asString());
	}

	private static String holdsOf(UUID pass) throws Exception {
		return text("select coalesce(string_agg(concat_ws(',',starts_on,requested_end,effective_end,cancelled_at is not null,"
				+ "ended_early_at is not null,coalesce(ended_by,'-'),coalesce(app_operation,'-')),';' order by created_at,starts_on),'') "
				+ "from app.pass_holds where pass_id=?", pass);
	}

	/** 처리자를 뺀 권·홀딩·원장. */
	private static String effect(UUID pass) throws Exception {
		return passState(pass) + "|" + holdsOf(pass) + "|" + ledgerOf(pass).replace(":member:", ":*:").replace(":admin:", ":*:")
			.replace(":app_admin:", ":*:");
	}

	// ---------------------------------------------------------------- 19와 같은 판정

	@FunctionalInterface
	private interface Setup {

		/** 회원 한 명의 권을 준비한다. 두 회원에게 똑같이 부른다. */
		UUID of(Member m) throws Exception;

	}

	private record Case(String name, String expected, Setup pass, LocalDate start, LocalDate end) {
	}

	@Test
	void theSameSituationGivesTheSameAnswerAsTheMembersOwnRequest() throws Exception {
		Gym gym = newGym("대신 홀딩 비교");
		UUID c = gym.center();
		LocalDate d = today();
		UUID onThird = classOn(gym, d.plusDays(3), 20, 5);
		Instant early = kst(d.plusDays(5), 0, 0);
		UUID midnight = newClassAt(gym, early, early.plusSeconds(3000), 20, 5, true);
		UUID full = classOn(gym, d.plusDays(6), 1, 20);
		Member filler = registered(gym);
		bookOk(filler, full, holdPass(gym, filler));
		Setup plain = m -> holdPass(gym, m);
		List<Case> cases = List.of(new Case("횟수권", "OK", plain, d.plusDays(5), d.plusDays(9)),
				new Case("기간권", "OK", m -> passWith(gym, m, "unlimited", null, null, d, d.plusDays(30), 10, 2), d.plusDays(5), d.plusDays(9)),
				new Case("오늘 시작", "OK", plain, d, d.plusDays(4)), new Case("하루", "OK", plain, d.plusDays(1), d.plusDays(1)),
				new Case("한도 끝까지", "OK", plain, d.plusDays(1), d.plusDays(10)),
				new Case("한도보다 하루 더", "HOLD_LIMIT_EXCEEDED", plain, d.plusDays(1), d.plusDays(11)),
				new Case("종료일까지", "OK", plain, d.plusDays(28), d.plusDays(30)),
				new Case("종료일 다음 날까지", "INVALID_INPUT", plain, d.plusDays(28), d.plusDays(31)),
				new Case("어제부터", "INVALID_INPUT", plain, d.minusDays(1), d.plusDays(1)),
				new Case("거꾸로 된 기간", "INVALID_INPUT", plain, d.plusDays(5), d.plusDays(4)),
				new Case("시작 전 권", "OK", m -> passWith(gym, m, "count", 5, null, d.plusDays(4), d.plusDays(20), 5, 1), d.plusDays(4),
						d.plusDays(6)),
				new Case("권 시작보다 앞선 기간", "INVALID_INPUT",
						m -> passWith(gym, m, "count", 5, null, d.plusDays(4), d.plusDays(20), 5, 1), d.plusDays(3), d.plusDays(6)),
				new Case("홀딩 없는 권", "HOLD_LIMIT_EXCEEDED", m -> passWith(gym, m, "count", 5, null, d, d.plusDays(20), 0, 0),
						d.plusDays(1), d.plusDays(1)),
				new Case("횟수 소진", "HOLD_LIMIT_EXCEEDED", m -> {
					UUID p = passWith(gym, m, "count", 5, null, d, d.plusDays(20), 10, 1);
					ok(endHold(m.token(), holdOk(m, p, d, d.plusDays(2)), UUID.randomUUID()));
					return p;
				}, d.plusDays(3), d.plusDays(3)), new Case("예정된 홀딩", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					holdOk(m, p, d.plusDays(12), d.plusDays(13));
					return p;
				}, d.plusDays(1), d.plusDays(1)), new Case("겹치는 홀딩", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					holdOk(m, p, d.plusDays(12), d.plusDays(13));
					return p;
				}, d.plusDays(13), d.plusDays(14)), new Case("홀딩 중", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					holdOk(m, p, d, d.plusDays(2));
					return p;
				}, d.plusDays(5), d.plusDays(5)), new Case("오늘 끝낸 홀딩", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					ok(endHold(m.token(), holdOk(m, p, d, d.plusDays(2)), UUID.randomUUID()));
					return p;
				}, d.plusDays(5), d.plusDays(5)), new Case("취소한 홀딩", "OK", m -> {
					UUID p = holdPass(gym, m);
					ok(cancelHold(m.token(), holdOk(m, p, d.plusDays(6), d.plusDays(7)), UUID.randomUUID()));
					return p;
				}, d.plusDays(5), d.plusDays(7)), new Case("예약 있는 기간", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					bookOk(m, onThird, p);
					return p;
				}, d.plusDays(2), d.plusDays(4)), new Case("대기 있는 기간", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					waitOk(m, full, p);
					return p;
				}, d.plusDays(6), d.plusDays(7)), new Case("자정 수업 전날까지", "OK", m -> {
					UUID p = holdPass(gym, m);
					bookOk(m, midnight, p);
					return p;
				}, d.plusDays(4), d.plusDays(4)), new Case("자정 수업 당일", "HOLD_CONFLICT", m -> {
					UUID p = holdPass(gym, m);
					bookOk(m, midnight, p);
					return p;
				}, d.plusDays(5), d.plusDays(5)), new Case("다른 권의 예약", "OK", m -> {
					bookOk(m, onThird, holdPass(gym, m));
					return holdPass(gym, m);
				}, d.plusDays(2), d.plusDays(4)), new Case("만료된 권", "INVALID_INPUT", m -> {
					UUID p = holdPass(gym, m);
					sql("update app.passes set starts_on=?,ends_on=? where id=?", d.minusDays(9), d.minusDays(1), p);
					return p;
				}, d, d), new Case("회수된 권", "PASS_REVOKED", m -> {
					UUID p = holdPass(gym, m);
					ok(revokePass(gym.admin(), c, p, UUID.randomUUID()));
					return p;
				}, d.plusDays(1), d.plusDays(1)),
				new Case("회수된 권의 잘못된 기간", "PASS_REVOKED", m -> {
					UUID p = holdPass(gym, m);
					ok(revokePass(gym.admin(), c, p, UUID.randomUUID()));
					return p;
				}, d.minusDays(1), d.plusDays(1)),
				new Case("마지막 날짜", "INVALID_INPUT", m -> passWith(gym, m, "unlimited", null, null, d, LocalDate.of(9999, 12, 31), 5, 1),
						d.plusDays(1), d.plusDays(1)),
				new Case("마지막 날짜 하루 전", "OK", m -> passWith(gym, m, "unlimited", null, null, d, LocalDate.of(9999, 12, 30), 5, 1),
						d.plusDays(1), d.plusDays(1)));
		List<Admin> actors = List.of(gym.admin(), coach(c, MANAGER), app);
		int turn = 0;
		for (Case one : cases) {
			Member self = registered(gym);
			Member helped = registered(gym);
			UUID own = one.pass().of(self);
			UUID theirs = one.pass().of(helped);
			String before = effect(theirs);
			assertThat(before).as(one.name()).isEqualTo(effect(own));
			Admin actor = actors.get(turn++ % 3);
			Reply byMember = createHold(self.token(), own, one.start(), one.end(), UUID.randomUUID());
			long told = passChanged(theirs);
			Reply byCenter = proxy(actor, c, theirs, one.start(), one.end());
			assertThat(byCenter.status()).as(one.name() + byCenter.body()).isEqualTo(byMember.status());
			if (one.expected().equals("OK")) {
				ok(byCenter);
				assertThat(data(byCenter).propertyNames()).containsExactly("holdId");
				assertThat(effect(theirs)).as(one.name()).isNotEqualTo(before);
				assertThat(passChanged(theirs)).as(one.name()).isEqualTo(told + 1);
				assertThat(ledgerOf(theirs)).contains("hold:" + (actor == app ? "app_admin" : "admin") + ":");
				// 회원이 보는 수강권도 ID 말고는 같다.
				assertThat(blind(passes(helped.token(), c), theirs)).isEqualTo(blind(passes(self.token(), c), own));
			}
			else {
				assertThat(byCenter.body()).as(one.name()).isEqualTo(byMember.body());
				assertThat(byCenter.raw().body()).contains(one.expected());
				assertThat(effect(theirs)).as(one.name()).isEqualTo(before);
				assertThat(passChanged(theirs)).as(one.name()).isEqualTo(told);
			}
			assertThat(effect(theirs)).as(one.name()).isEqualTo(effect(own));
			// 19는 지금처럼 알리지 않는다.
			assertThat(passChanged(own)).as(one.name()).isEqualTo(told);
		}
		assertHoldInvariants(c);
	}

	private String blind(Reply passes, UUID pass) {
		return find(data(passes).path("passes"), "passId", pass).toString().replaceAll("[0-9a-f]{8}-[0-9a-f-]{27}", "id")
			.replaceAll("\"createdAt\":\"[^\"]*\"", "");
	}

	/** 한국 자정 1초 전에는 그날부터, 자정부터는 다음 날부터 신청할 수 있다. */
	@Test
	void theFirstDayChangesAtMidnightInKorea() throws Exception {
		LocalDate d = today();
		moveTo(kst(d.plusDays(1), 0, 0).minusSeconds(1));
		Gym gym = newGym("자정 홀딩");
		Member a = registered(gym);
		Member b = registered(gym);
		UUID[] own = { holdPass(gym, a), holdPass(gym, a) };
		UUID[] theirs = { holdPass(gym, b), holdPass(gym, b) };
		ok(createHold(a.token(), own[0], d, d, UUID.randomUUID()));
		ok(proxy(gym.admin(), gym.center(), theirs[0], d, d));
		assertThat(effect(theirs[0])).isEqualTo(effect(own[0]));
		clock.advance(Duration.ofSeconds(1));
		assertThat(today()).isEqualTo(d.plusDays(1));
		invalid(createHold(a.token(), own[1], d, d.plusDays(1), UUID.randomUUID()));
		invalid(proxy(app, gym.center(), theirs[1], d, d.plusDays(1)));
		// 어제 끝난 홀딩은 새 홀딩을 막지 않는다.
		for (int i = 0; i < 2; i++) {
			ok(createHold(a.token(), own[i], d.plusDays(1), d.plusDays(2), UUID.randomUUID()));
			ok(proxy(app, gym.center(), theirs[i], d.plusDays(1), d.plusDays(2)));
			assertThat(effect(theirs[i])).isEqualTo(effect(own[i]));
		}
		assertHoldInvariants(gym.center());
	}

	@Test
	void malformedInputIsRejected() throws Exception {
		Gym gym = newGym("대신 홀딩 입력");
		UUID c = gym.center();
		UUID p = holdPass(gym, registered(gym));
		LocalDate d = today();
		String before = everything();
		List<Map<String, Object>> bad = new ArrayList<>();
		for (String key : List.of("startsOn", "requestedEnd")) {
			for (Object value : new Object[] { null, "", "2026-13-01", "2026-02-30", "+10000-01-01", "내일", "infinity" }) {
				Map<String, Object> one = input(p, d, d);
				one.put(key, value);
				bad.add(one);
			}
			Map<String, Object> none = input(p, d, d);
			none.remove(key);
			bad.add(none);
		}
		for (String extra : List.of("reason", "centerMemberId", "note", "invalid")) {
			Map<String, Object> one = input(p, d, d);
			one.put(extra, WHY);
			bad.add(one);
		}
		bad.add(input("x", d, d));
		for (Map<String, Object> one : bad) {
			for (Admin actor : List.of(gym.admin(), app)) {
				assertThat(business(actor, c, OP, one, UUID.randomUUID()).status()).as(one.toString()).isEqualTo(400);
				assertThat(x8(actor.token(), OP, UUID.randomUUID(), c, one).status()).as(one.toString()).isEqualTo(400);
			}
		}
		Map<String, Object> keyless = input(p, d, d);
		keyless.remove("passId");
		invalid(post(adminBase(c) + "/passes/" + p + "/holds", gym.admin().token(), keyless));
		assertThat(everything()).isEqualTo(before);
	}

	// ---------------------------------------------------------------- 신청 뒤의 변경

	@ParameterizedTest
	@CsvSource({ "cancel,5", "end,0", "headCancel,5", "appCancel,5", "headEnd,5", "appEnd,5", "revokeSoon,5", "revokeNow,0" })
	void laterChangesTreatAProxyHoldLikeTheMembersOwn(String how, int from) throws Exception {
		Gym gym = newGym("대신 홀딩 뒤 " + how);
		UUID c = gym.center();
		LocalDate d = today();
		List<String> seen = new ArrayList<>();
		for (Admin actor : java.util.Arrays.asList(null, gym.admin(), app)) {
			Member m = registered(gym);
			UUID p = holdPass(gym, m);
			UUID h = actor == null ? holdOk(m, p, d.plusDays(from), d.plusDays(from + 4))
					: proxyOk(actor, c, p, d.plusDays(from), d.plusDays(from + 4));
			UUID r = UUID.randomUUID();
			ok(switch (how) {
				case "cancel" -> cancelHold(m.token(), h, r);
				case "end" -> endHold(m.token(), h, r);
				case "headCancel" -> adminCancelHold(gym.admin(), c, h, r);
				case "appCancel" -> adminCancelHold(app, c, h, r);
				case "headEnd" -> changeEnd(gym.admin(), c, p, d.plusDays(20), r);
				case "appEnd" -> business(app, c, "change_pass_end", map("passId", p, "endsOn", d.plusDays(20).toString(), "reason", WHY), r);
				default -> revokePass(gym.admin(), c, p, r);
			});
			seen.add(effect(p) + blind(passes(m.token(), c), p, how.startsWith("revoke")));
			assertThat(count("select count(*) from app.pass_ledger where pass_id=? and kind='hold' and hold_id=? and actor_kind=?", p, h,
					actor == null ? "member" : actor == app ? "app_admin" : "admin")).isOne();
		}
		assertThat(seen.get(1)).isEqualTo(seen.get(0));
		assertThat(seen.get(2)).isEqualTo(seen.get(0));
		assertHoldInvariants(c);
	}

	/** 회수권은 회원 목록에서 빠질 수 있어 권만 비교한다. */
	private String blind(Reply passes, UUID pass, boolean skip) {
		return skip ? "" : blind(passes, pass);
	}

	// ---------------------------------------------------------------- 재전송과 되돌림

	@Test
	void repeatedKeysReturnTheFirstResult() throws Exception {
		Gym gym = newGym("대신 홀딩 재전송");
		UUID c = gym.center();
		Member m = registered(gym);
		LocalDate d = today();
		for (Admin actor : List.of(gym.admin(), app)) {
			UUID p = holdPass(gym, m);
			UUID r = UUID.randomUUID();
			Map<String, Object> input = input(p, d.plusDays(2), d.plusDays(3));
			assertThat(data(x8(actor.token(), OP, r, c, input)).toString()).isEqualTo("{\"state\":\"UNKNOWN\"}");
			JsonNode first = data(business(actor, c, OP, input, r));
			String after = effect(p);
			assertThat(data(business(actor, c, OP, input, r))).isEqualTo(first);
			JsonNode known = data(x8(actor.token(), OP, r, c, input));
			assertThat(known.path("state").asString()).isEqualTo("DONE");
			assertThat(known.path("result")).isEqualTo(first);
			Map<String, Object> other = input(p, d.plusDays(2), d.plusDays(4));
			assertFailure(business(actor, c, OP, other, r), 409, "REQUEST_CONFLICT");
			assertFailure(x8(actor.token(), OP, r, c, other), 409, "REQUEST_CONFLICT");
			assertThat(effect(p)).isEqualTo(after);
			assertThat(passChanged(p)).isOne();
			// 홀딩을 취소하고 권을 회수한 뒤에도 원래 결과다.
			ok(adminCancelHold(gym.admin(), c, UUID.fromString(first.path("holdId").asString()), UUID.randomUUID()));
			ok(revokePass(gym.admin(), c, p, UUID.randomUUID()));
			assertThat(data(business(actor, c, OP, input, r))).isEqualTo(first);
			assertThat(data(x8(actor.token(), OP, r, c, input)).path("result")).isEqualTo(first);
		}
		// 회원의 19와 이름이 달라 서로의 결과를 찾지 못한다.
		denied(x8(m.token(), OP, UUID.randomUUID(), c, input(UUID.randomUUID(), d, d)));
		denied(x8(gym.admin().token(), "create_hold", UUID.randomUUID(), null, input(UUID.randomUUID(), d, d)));
	}

	/** 어느 단계에서 실패해도 전부 되돌아가고 같은 키로 다시 할 수 있다. 일부러 내는 오류는 P0001이다. */
	@ParameterizedTest
	@ValueSource(strings = { "app.pass_holds:true", "app.pass_ledger:new.kind='hold'", "app.notifications:new.kind='pass_changed'",
			"private.center_actions:new.operation='admin_create_hold'", "app.command_results:new.operation='admin_create_hold'" })
	void aFailureAnywhereRollsBackTheWholeRequest(String where) throws Exception {
		Gym gym = newGym("대신 홀딩 되돌림");
		UUID c = gym.center();
		UUID p = holdPass(gym, registered(gym));
		Map<String, Object> input = input(p, today().plusDays(1), today().plusDays(2));
		String[] at = where.split(":", 2);
		sql("create function private.test_proxy_hold_failure() returns trigger language plpgsql as "
				+ "$$ begin raise exception 'test failure'; end $$");
		try {
			sql("create trigger test_proxy_hold before insert on " + at[0] + " for each row when (" + at[1]
					+ ") execute function private.test_proxy_hold_failure()");
			String before = everything();
			for (Admin actor : List.of(gym.admin(), app)) {
				UUID r = UUID.randomUUID();
				assertThat(business(actor, c, OP, input, r).status()).isGreaterThanOrEqualTo(500);
				assertThat(everything()).isEqualTo(before);
				assertThat(data(x8(actor.token(), OP, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			}
		}
		finally {
			sql("drop trigger if exists test_proxy_hold on " + at[0]);
			sql("drop function private.test_proxy_hold_failure()");
		}
		ok(business(gym.admin(), c, OP, input, UUID.randomUUID()));
		assertThat(passChanged(p)).isOne();
		assertHoldInvariants(c);
	}

	// ---------------------------------------------------------------- 자격

	@Test
	void onlyTheRightPeopleMayApplyAndMissingPassesLookTheSame() throws Exception {
		Gym gym = newGym("대신 홀딩 권한");
		Gym far = newGym("대신 홀딩 다른 센터");
		UUID c = gym.center();
		LocalDate d = today().plusDays(2);
		Member m = registered(gym);
		UUID p = holdPass(gym, m);
		UUID theirs = holdPass(far, registered(far));
		Admin manager = coach(c, MANAGER);
		Admin others = coach(c, ALL_PERMISSIONS.stream().filter(x -> !x.equals("pass_manage")).toArray(String[]::new));
		Admin lost = coach(c, MANAGER);
		sql("update private.admin_memberships set permissions=array['member_read'] where account_id=?", lost.accountId());
		Admin retired = coach(c, MANAGER);
		sql("update private.admin_memberships set active=false where account_id=?", retired.accountId());
		String before = everything();
		for (Admin outsider : List.of(others, lost, far.admin())) {
			for (Object target : List.of(p, theirs, UUID.randomUUID())) {
				denied(proxy(outsider, c, target, d, d));
			}
			denied(x8(outsider.token(), OP, UUID.randomUUID(), c, input(p, d, d)));
		}
		for (Admin actor : List.of(gym.admin(), manager, app)) {
			Reply foreign = proxy(actor, c, theirs, d, d);
			denied(foreign);
			Reply none = proxy(actor, c, UUID.randomUUID(), d, d);
			assertThat(none.raw().body()).isEqualTo(foreign.raw().body());
			// 기간이 틀려도 남의 권인지 드러나지 않는다.
			denied(proxy(actor, c, theirs, d.minusDays(9), d));
		}
		assertFailure(proxy(retired, c, p, d, d), 401, "SESSION_INVALID");
		denied(proxy(new Admin(null, null, null, m.token()), c, p, d, d));
		assertThat(proxy(new Admin(null, null, null, null), c, p, d, d).status()).isEqualTo(401);
		denied(createHold(gym.admin().token(), p, d, d, UUID.randomUUID()));
		assertThat(everything()).isEqualTo(before);
		ok(proxy(manager, c, p, d, d));
		assertThat(text("select operation||':'||actor_kind||':'||(target_id=(select id from app.pass_holds where pass_id=?))||':'"
				+ "||num_nonnulls(reason,before_value,after_value) from private.center_actions where center_id=? and operation=?", p, c, OP))
			.isEqualTo("admin_create_hold:admin:true:0");
	}

	@Test
	void theAppAdminActsWithoutAReasonAndIsNeverNamed() throws Exception {
		Gym gym = newGym("대신 홀딩 이력");
		UUID c = gym.center();
		LocalDate d = today();
		Member m = registered(gym);
		UUID p = holdPass(gym, m);
		UUID q = holdPass(gym, m);
		UUID byApp = proxyOk(app, c, p, d.plusDays(2), d.plusDays(3));
		clock.advance(Duration.ofSeconds(1));
		proxyOk(gym.admin(), c, q, d.plusDays(2), d.plusDays(3));
		String qualification = text("select qualification_id from private.app_admins where account_id=?", app.accountId());
		assertThat(text("select actor_account_id||','||actor_id||','||target_id from private.center_actions where center_id=? and "
				+ "operation=? and actor_kind='app_admin'", c, OP)).isEqualTo(app.accountId() + "," + qualification + "," + byApp);
		assertThat(text("select (g.admin_id is null)||','||g.app_operation||','||(g.app_target_id=p.id or g.app_target_id=g.hold_id) "
				+ "from app.pass_ledger g join app.passes p on p.id=g.pass_id where g.pass_id=? and g.kind='hold'", p))
			.isEqualTo("true,admin_create_hold,true");
		Reply list = call("GET", adminBase(c) + "/activities?fromDate=" + d + "&untilDate=" + d.plusDays(1) + "&operation=" + OP,
				gym.admin().token(), null);
		assertThat(data(list)).hasSize(2);
		assertThat(data(list).get(1).propertyNames()).containsExactlyInAnyOrder("eventId", "occurredAt", "operation", "actorRole",
				"targetType", "targetId", "targetLabel", "memberName");
		assertThat(data(list).get(1).path("actorRole").asString()).isEqualTo("app_admin");
		assertThat(data(list).get(0).path("actorRole").asString()).isEqualTo("head");
		// 회원에게는 누가 했는지 드러나지 않는다.
		String notices = "select string_agg(kind||'|'||title||'|'||body,';') from app.notifications where pass_id=? and kind='pass_changed'";
		assertThat(text(notices, p)).isEqualTo(text(notices, q));
		String member = passes(m.token(), c).raw().body() + history(m.token(), p).raw().body()
				+ call("GET", "/api/v1/me/notifications?centerId=" + c, m.token(), null).raw().body();
		assertThat(member + list.raw().body() + call("GET", adminBase(c) + "/members/" + m.centerMemberId(), gym.admin().token(), null).raw()
			.body()).doesNotContain(app.accountId().toString(), qualification, "app." + app.accountId().toString().substring(0, 20));
		assertThat(member).doesNotContain("app_admin", "admin_create_hold").contains("홀딩이 신청됐어요.");
	}

	@Test
	void suspensionStopsStaffButNotTheAppAdminOrFinishedRequests() throws Exception {
		Gym gym = newGym("대신 홀딩 정지");
		UUID c = gym.center();
		LocalDate d = today().plusDays(2);
		Member m = registered(gym);
		UUID done = holdPass(gym, m);
		UUID p = holdPass(gym, m);
		Admin manager = coach(c, MANAGER);
		UUID r = UUID.randomUUID();
		JsonNode first = data(business(manager, c, OP, input(done, d, d), r));
		ok(suspend(c, 1));
		String before = everything();
		closed(proxy(gym.admin(), c, p, d, d));
		closed(proxy(manager, c, p, d, d));
		assertThat(data(business(manager, c, OP, input(done, d, d), r))).isEqualTo(first);
		assertThat(data(x8(manager.token(), OP, r, c, input(done, d, d))).path("result")).isEqualTo(first);
		assertThat(everything()).isEqualTo(before);
		ok(proxy(app, c, p, d, d));
		assertThat(passChanged(p)).isOne();
		ok(resume(c, 2));
		ok(proxy(gym.admin(), c, holdPass(gym, m), d, d));
		assertHoldInvariants(c);
	}

	@Test
	void membersWhoLeftCannotBeHelped() throws Exception {
		Gym gym = newGym("대신 홀딩 해제");
		UUID c = gym.center();
		LocalDate d = today().plusDays(2);
		for (String how : List.of("leave", "disconnect", "withdraw")) {
			Member m = registered(gym);
			UUID p = holdPass(gym, m);
			UUID revoked = holdPass(gym, m);
			ok(revokePass(gym.admin(), c, revoked, UUID.randomUUID()));
			ok(switch (how) {
				case "leave" -> leave(m.token(), c, UUID.randomUUID());
				case "disconnect" -> business(gym.admin(), c, "admin_disconnect", map("centerMemberId", m.centerMemberId()), UUID.randomUUID());
				default -> withdrawNow(m.token());
			});
			String before = everything();
			for (Admin actor : List.of(gym.admin(), app)) {
				closed(proxy(actor, c, p, d, d));
				closed(proxy(actor, c, revoked, d, d));
			}
			assertThat(everything()).isEqualTo(before);
		}
	}

	// ---------------------------------------------------------------- 알림

	/** 확정 문장과 날짜·이름의 변형. 오늘은 2027-01-10이고 마지막 열은 전체 글자 수다. */
	@Test
	void theNoticeIsWrittenExactlyAsDecided() throws Exception {
		String[][] rows = {
				{ "10회권", "2027-01-25", "2027-01-29", "2027-03-31", "10회권 홀딩이 신청됐어요. 1월 25일~29일(5일, 1회 사용), 종료일 3월 31일 → 4월 5일" },
				{ "그룹 10회권", "2027-01-30", "2027-02-03", "2027-03-31",
						"그룹 10회권 홀딩이 신청됐어요. 1월 30일~2월 3일(5일, 1회 사용), 종료일 3월 31일 → 4월 5일" },
				{ "필라테스", "2027-01-25", "2027-01-25", "2027-03-30", "필라테스 홀딩이 신청됐어요. 1월 25일 하루(1일, 1회 사용), 종료일 3월 30일 → 3월 31일" },
				{ "10회권", "2027-12-30", "2028-01-02", "2027-12-30",
						"10회권 홀딩이 신청됐어요. 12월 30일~2028년 1월 2일(4일, 1회 사용), 종료일 12월 30일 → 2028년 1월 3일" },
				{ "10회권", "2028-01-30", "2028-02-01", "2028-05-01",
						"10회권 홀딩이 신청됐어요. 2028년 1월 30일~2월 1일(3일, 1회 사용), 종료일 2028년 5월 1일 → 5월 4일" },
				{ "10회권", "2028-01-03", "2028-01-04", "2028-12-31",
						"10회권 홀딩이 신청됐어요. 2028년 1월 3일~4일(2일, 1회 사용), 종료일 2028년 12월 31일 → 2029년 1월 2일" },
				{ "무제한 자유이용 3개월권", "2027-01-25", "2027-01-29", "2027-03-31", null },
				{ "가".repeat(100), "2027-11-20", "2027-12-29", "2027-12-31", null } };
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "grant gym_command_exec to current_user with set true");
			exec(db, "set local role gym_command_exec");
			for (String[] row : rows) {
				int days = (int) (LocalDate.parse(row[2]).toEpochDay() - LocalDate.parse(row[1]).toEpochDay() + 1);
				String body = CenterBasicReadsIntegrationTest.read(db, "select core.hold_notice('" + row[0] + "','2027-01-10','" + row[1]
						+ "','" + row[2] + "','" + row[3] + "','" + LocalDate.parse(row[3]).plusDays(days) + "')");
				if (row[4] != null) {
					assertThat(body).isEqualTo(row[4]);
				}
				else {
					int kept = body.indexOf('…');
					assertThat(kept).as(body).isGreaterThanOrEqualTo(6);
					assertThat(body).startsWith(row[0].substring(0, kept) + "… 홀딩이 신청됐어요. ").endsWith("일");
					assertThat(body.length() == 60 || kept == 6).as(body.length() + body).isTrue();
				}
				System.out.println("V32 알림 " + body.length() + "자 " + body);
			}
			db.rollback();
		}
	}

	@Test
	void eachRequestSendsOneNoticeToThatMember() throws Exception {
		Gym gym = newGym("대신 홀딩 알림");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID p = holdPass(gym, m);
		LocalDate d = today();
		LocalDate start = d.plusDays(5);
		LocalDate end = d.plusDays(9);
		UUID h = proxyOk(app, c, p, start, end);
		LocalDate was = d.plusDays(30);
		String period = day(start, d) + "~" + (end.getYear() != start.getYear() ? day(end, start)
				: end.getMonthValue() != start.getMonthValue() ? day(end, end) : end.getDayOfMonth() + "일");
		String expected = "시험 수강권 홀딩이 신청됐어요. " + period + "(5일, 1회 사용), 종료일 " + day(was, d) + " → " + day(was.plusDays(5), was);
		String body = text("select kind||'|'||title||'|'||body from app.notifications where pass_id=? and kind='pass_changed'", p);
		assertThat(body).startsWith("pass_changed|수강권 변경|");
		assertThat(body).endsWith("|" + expected);
		assertThat(count("select count(*) from app.notifications n join app.center_members k on k.member_id=n.member_id "
				+ "where n.pass_id=? and n.kind='pass_changed' and k.id=?", p, m.centerMemberId())).isOne();
		// 회원이 직접 신청·취소하면 여전히 알림이 없고 센터가 취소하면 원래의 알림이 온다.
		ok(cancelHold(m.token(), h, UUID.randomUUID()));
		UUID own = holdOk(m, p, start, end);
		assertThat(passChanged(p)).isOne();
		ok(adminCancelHold(gym.admin(), c, own, UUID.randomUUID()));
		assertThat(passChanged(p)).isEqualTo(2);
	}

	private static String day(LocalDate day, LocalDate base) {
		return (day.getYear() == base.getYear() ? "" : day.getYear() + "년 ") + day.getMonthValue() + "월 " + day.getDayOfMonth() + "일";
	}

	// ---------------------------------------------------------------- 41·42 입력

	private Map<String, Object> lesson(Gym gym) {
		Instant start = kst(today().plusDays(3), 10, 0);
		Map<String, Object> out = new LinkedHashMap<>(lessonBody(gym.classType(), "입력", start, start.plusSeconds(3000), 3, 2, true));
		out.remove("requestId");
		return out;
	}

	@Test
	void newClassesNeedATitleAndWholeSeatNumbers() throws Exception {
		Gym gym = newGym("수업 입력");
		UUID c = gym.center();
		Map<String, Object> good = lesson(gym);
		String before = everything();
		for (Admin actor : List.of(gym.admin(), app)) {
			for (String title : List.of("", " ", "\t\n", "\u3000", "\u00a0")) {
				Map<String, Object> body = new LinkedHashMap<>(good);
				body.put("title", title);
				invalid(business(actor, c, "create_class", body, UUID.randomUUID()));
			}
			for (String key : List.of("capacity", "waitCapacity")) {
				for (Object value : new Object[] { 3.5, 0.5, -0.5, "3", " 3 ", "", true, List.of(3), Map.of(), 2147483648L, 1e300, -1 }) {
					Map<String, Object> body = new LinkedHashMap<>(good);
					body.put(key, value);
					invalid(business(actor, c, "create_class", body, UUID.randomUUID()));
				}
			}
			for (Object value : new Object[] { null, 0 }) {
				Map<String, Object> body = new LinkedHashMap<>(good);
				body.put("capacity", value);
				invalid(business(actor, c, "create_class", body, UUID.randomUUID()));
			}
			Map<String, Object> none = new LinkedHashMap<>(good);
			none.remove("capacity");
			invalid(business(actor, c, "create_class", none, UUID.randomUUID()));
			Map<String, Object> marked = new LinkedHashMap<>(good);
			marked.put("invalid", true);
			invalid(business(actor, c, "create_class", marked, UUID.randomUUID()));
			invalid(x8(actor.token(), "create_class", UUID.randomUUID(), c, marked));
			for (String key : List.of("startsAt", "endsAt")) {
				Map<String, Object> ancient = new LinkedHashMap<>(good);
				ancient.put(key, "0001-01-01T00:00:00+14:00");
				invalid(business(actor, c, "create_class", ancient, UUID.randomUUID()));
			}
		}
		assertThat(everything()).isEqualTo(before);
		// 3.0은 정수다. 대기 정원은 생략하거나 null이면 센터 설정을 쓴다.
		for (Object[] seats : new Object[][] { { 3.0, 0 }, { 1, null }, { 1, "없음" } }) {
			Map<String, Object> body = new LinkedHashMap<>(good);
			body.put("capacity", seats[0]);
			body.put("waitCapacity", seats[1]);
			if ("없음".equals(seats[1])) {
				body.remove("waitCapacity");
			}
			UUID r = UUID.randomUUID();
			JsonNode made = data(business(gym.admin(), c, "create_class", body, r));
			assertThat(count("select capacity from app.classes where id=?", UUID.fromString(made.path("classId").asString())))
				.isEqualTo(((Number) seats[0]).longValue());
			body.putIfAbsent("waitCapacity", null);
			assertThat(data(x8(gym.admin().token(), "create_class", r, c, body)).path("result")).isEqualTo(made);
		}
	}

	/** V31까지 받아 준 입력으로 끝난 요청은 재전송과 X8에서 원래 결과를 준다. 같은 입력의 새 요청만 거절한다. */
	@Test
	void requestsFinishedBeforeTheseChecksKeepTheirResults() throws Exception {
		Gym gym = newGym("옛 수업 입력");
		UUID c = gym.center();
		Admin head = gym.admin();
		// 3.5와 "3"은 V31에서 3으로 저장됐다.
		for (Object seats : List.of(3.5, "3", " 3 ")) {
			Map<String, Object> body = lesson(gym);
			UUID r = UUID.randomUUID();
			JsonNode first = data(business(head, c, "create_class", body, r));
			body.put("capacity", seats);
			body.put("waitCapacity", 2.9);
			keepsResult(head, c, "create_class", body, r, first);
			body.put("capacity", 4.5);
			assertFailure(business(head, c, "create_class", body, r), 409, "REQUEST_CONFLICT");
			assertFailure(x8(head.token(), "create_class", r, c, body), 409, "REQUEST_CONFLICT");
		}
		// 빈 대기 정원 문자열은 null로, 빈 제목은 그대로 저장됐다.
		Map<String, Object> body = lesson(gym);
		body.put("waitCapacity", null);
		UUID r = UUID.randomUUID();
		JsonNode first = data(business(head, c, "create_class", body, r));
		body.put("waitCapacity", "");
		keepsResult(head, c, "create_class", body, r, first);

		body = lesson(gym);
		r = UUID.randomUUID();
		first = data(business(head, c, "create_class", body, r));
		body.put("title", " ");
		finishedAs(c, "create_class", body, r);
		sql("update app.classes set title=' ' where id=?", UUID.fromString(first.path("classId").asString()));
		keepsResult(head, c, "create_class", body, r, first);

		// 42의 서기 1년 전 시각. 빈 제목으로 남은 수업도 그대로 고칠 수 있다.
		Map<String, Object> edit = map("classId", first.path("classId").asString(), "instructorName", "새 강사");
		r = UUID.randomUUID();
		first = data(business(head, c, "update_class", edit, r));
		edit = map("classId", first.path("classId").asString(), "startsAt", "0001-01-01T00:00:00+14:00");
		finishedAs(c, "update_class", edit, r);
		keepsResult(head, c, "update_class", edit, r, first);
		String before = everything();
		for (String key : List.of("startsAt", "endsAt", "opensAt", "bookingClosesAt", "cancelClosesAt", "remindAt")) {
			for (Admin actor : List.of(head, app)) {
				invalid(business(actor, c, "update_class", map("classId", first.path("classId").asString(), key, "0001-01-01T00:00:00+14:00"),
						UUID.randomUUID()));
			}
		}
		assertThat(everything()).isEqualTo(before);
	}

	private void keepsResult(Admin head, UUID c, String op, Map<String, Object> input, UUID r, JsonNode first) throws Exception {
		String before = everything();
		assertThat(data(business(head, c, op, input, r))).isEqualTo(first);
		assertThat(data(x8(head.token(), op, r, c, input)).path("result")).isEqualTo(first);
		invalid(business(head, c, op, input, UUID.randomUUID()));
		assertThat(data(x8(head.token(), op, UUID.randomUUID(), c, input)).path("state").asString()).isEqualTo("UNKNOWN");
		assertThat(everything()).isEqualTo(before);
	}

	/** V31이 이 입력으로 남겼을 해시로 바꾼다. */
	private void finishedAs(UUID c, String op, Map<String, Object> input, UUID r) throws Exception {
		Map<String, Object> args = new LinkedHashMap<>();
		input.forEach((k, v) -> args.put(JsonKeys.snakeKey(k), v));
		sql("update app.command_results set input_hash=private.command_input_hash(jsonb_build_object('center_id',?::text)"
				+ "||(private.command_arguments(?,?::jsonb)-'invalid')) where request_id=?", c, op, objectMapper.writeValueAsString(args), r);
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void databaseRolesPoliciesAndConstraintsAreNarrow() throws Exception {
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.proname in ('place_hold','create_hold','admin_create_hold','hold_notice','old_integer')"""))
			.isEqualTo("admin_create_hold:gym_command_exec:false:true:false:false create_hold:gym_command_exec:false:true:false:false "
					+ "hold_notice:gym_command_exec:false:true:false:false old_integer:gym_deploy:false:true:false:false "
					+ "place_hold:gym_command_exec:false:true:false:false");
		assertThat(text("""
				select coalesce(string_agg(p.proname,','),'') from pg_proc p
				where p.pronamespace in ('core'::regnamespace,'private'::regnamespace)
				  and has_function_privilege('public',p.oid,'EXECUTE')""")).isEmpty();
		assertThat(count("""
				select count(*) from pg_class t where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and t.relname<>'shedlock' and (has_any_column_privilege('gym_app',t.oid,'SELECT,INSERT,UPDATE') or has_table_privilege('gym_app',t.oid,'DELETE,TRUNCATE'))"""))
			.isZero();
		assertThat(text("""
				select string_agg(r||':'||has_schema_privilege(r,'private','CREATE')||':'||has_schema_privilege(r,'core','CREATE'),',')
				from unnest(array['gym_auth','gym_notify','gym_command_accept','gym_command_exec','gym_result_read','gym_app']) r"""))
			.doesNotContain("true");
		assertThat(count("select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.pass_holds'::regclass,"
				+ "'app.pass_ledger'::regclass,'app.passes'::regclass,'app.notifications'::regclass)")).isEqualTo(4);
		assertThat(text("""
				select string_agg(a.attname,',' order by a.attname) from pg_attribute a where a.attrelid='app.pass_ledger'::regclass and a.attnum>0
				  and not a.attisdropped and has_column_privilege('gym_notify',a.attrelid,a.attnum,'SELECT')"""))
			.isEqualTo("actor_kind,center_id,id,kind,pass_id");
		// 센터가 취소한 홀딩을 나열한 곳에 새 동작이 빠지지 않았다. 홀딩 행의 생성 열은 취소한 사람만 가리킨다.
		assertThat(text("""
				select coalesce(string_agg(name,',' order by name),'') from (
				  select proname::text name,prosrc body from pg_proc where pronamespace in ('core'::regnamespace,'private'::regnamespace)
				  union all select policyname::text,coalesce(qual,'')||coalesce(with_check,'') from pg_policies
				  union all select conname::text,pg_get_constraintdef(oid) from pg_constraint) z
				where body like '%admin_cancel_hold%' and body not like '%admin_create_hold%'"""))
			.isEqualTo("admin_cancel_hold,hold_actor_scope,pass_holds_exec_update");
	}

}
