package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import com.gymapp.platform.AppActivityRoutes;

import tools.jackson.databind.JsonNode;

/** V36 앱 관리자의 활동 기록(45)과 본인 조회 둘(07 12.5절 Q-65). 기록은 실제 HTTP로 만들고 행은 배포 계정으로 대조한다. */
@ExtendWith(OutputCaptureExtension.class)
class PlatformHistoryIntegrationTest extends CenterSuspensionSupport {

	private static final String LOGINS = "/api/v1/admin/platform/login-history";

	private static final String ACTIVITIES = "/api/v1/admin/platform/activity-history";

	private static final String UUID_FORM = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	RequestMappingHandlerMapping handlers;

	@Autowired
	JdbcTemplate jdbc;

	@Value("${management.metrics.web.server.max-uri-tags}")
	int uriTags;

	private String span() {
		return "?fromDate=" + today().minusDays(1) + "&untilDate=" + today().plusDays(2);
	}

	private Reply logins(Admin who, String query) throws Exception {
		return call("GET", LOGINS + query, who.token(), null);
	}

	private Reply activities(Admin who, String query) throws Exception {
		return call("GET", ACTIVITIES + query, who.token(), null);
	}

	private static long rows(Admin who) throws Exception {
		return count("select count(*) from private.app_admin_activities where account_id=?", who.accountId());
	}

	/** 남은 행을 넣은 순서대로. 연결은 원 이력의 종류로 적는다. */
	private static String trail(Admin who) throws Exception {
		return text("""
				select coalesce(string_agg(operation||':'||outcome||case when center_id is null then '' else ':center' end
				    ||case when center_action_id is not null then ':action' when staff_event_id is not null then ':staff' else '' end,
				  ',' order by xmin::text::bigint),'') from private.app_admin_activities where account_id=?""", who.accountId());
	}

	private final List<UUID> others = new ArrayList<>();

	@AfterEach
	void removeOthers() throws Exception {
		for (UUID u : others) {
			sql("delete from private.app_admins where account_id=?", u);
		}
	}

	private Admin otherApp() throws Exception {
		UUID u = UUID.randomUUID();
		others.add(u);
		sql("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", u, "app2." + u.toString().substring(0, 20));
		sql("insert into private.app_admins(account_id,granted_at) values (?,?)", u, odt(clock.base().minusSeconds(1)));
		return adminSession(u, null);
	}

	private void activity(UUID id, Admin who, OffsetDateTime at, String op, String outcome, UUID center) throws Exception {
		sql("insert into private.app_admin_activities(id,occurred_at,account_id,qualification_id,operation,outcome,center_id) "
				+ "values (?,?,?,gen_random_uuid(),?,?,?)", id, at, who.accountId(), op, outcome, center);
	}

	private void login(UUID id, Admin who, OffsetDateTime at, String op, String outcome) throws Exception {
		sql("insert into private.admin_security_events(id,occurred_at,account_id,qualification_id,operation,outcome) "
				+ "values (?,?,?,gen_random_uuid(),?,?)", id, at, who.accountId(), op, outcome);
	}

	private static List<String> ids(Reply reply) {
		List<String> out = new ArrayList<>();
		data(reply).forEach(row -> out.add(row.path("eventId").asString()));
		return out;
	}

	private static UUID id(int n) {
		return UUID.fromString("%08x-0000-4000-8000-%012x".formatted(n, System.nanoTime() & 0xffffffffffffL));
	}

	private List<String> routes() {
		List<String> out = new ArrayList<>();
		handlers.getHandlerMethods().forEach((info, method) -> {
			if (method.getBeanType().getPackageName().startsWith("com.gymapp")) {
				for (var verb : info.getMethodsCondition().getMethods()) {
					info.getPatternValues().forEach(path -> out.add(verb + " " + path));
				}
			}
		});
		return out.stream().sorted().toList();
	}

	// ---------------------------------------------------------------- 분류

	/** 경로를 새로 만들고 분류하지 않으면 여기서 실패한다. */
	@Test
	void everyRouteAnAppAdminCanCallIsClassifiedOnce() throws Exception {
		var admin = new TreeSet<>(routes().stream().filter(r -> r.contains(" /api/v1/admin/") || r.contains("/command-results/")).toList());
		var classified = new TreeSet<>(AppActivityRoutes.RECORDED.keySet());
		classified.addAll(AppActivityRoutes.EXCLUDED);
		assertThat(classified).hasSize(AppActivityRoutes.RECORDED.size() + AppActivityRoutes.EXCLUDED.size()).isEqualTo(admin);

		var operations = new TreeSet<>(AppActivityRoutes.RECORDED.values());
		assertThat(operations).hasSize(AppActivityRoutes.RECORDED.size());
		assertThat(String.join(",", operations))
			.isEqualTo(text("select string_agg(operation,',' order by operation) from private.app_activity_operations()"));
		// 변경은 모두 Y9와 같은 이름이고 조회는 하나도 섞이지 않는다.
		var changes = new TreeSet<String>();
		AppActivityRoutes.RECORDED.forEach((route, op) -> {
			if (!route.startsWith("GET ") && !op.equals("query_members")) {
				changes.add(op);
			}
		});
		assertThat(String.join(",", changes))
			.isEqualTo(text("select string_agg(operation,',' order by operation) from private.activity_operations()"));

		JsonNode contract = objectMapper.readTree(Files.readAllBytes(Path.of("..", "contracts", "openapi.json")));
		var documented = new TreeSet<String>();
		contract.path("components").path("schemas").path("AppActivityOperation").path("enum").forEach(v -> documented.add(v.asString()));
		assertThat(documented).isEqualTo(operations);
	}

	/** 모든 경로를 한 번씩 부른다. 앱 관리자는 분류한 대로 한 행 또는 0행이고 직원과 회원은 늘 0행이다. */
	@Test
	void everyCallLeavesExactlyWhatItsClassSays() throws Exception {
		Gym gym = newGym("전체 호출");
		Admin head = gym.admin();
		String member = newMemberToken();
		Map<String, String> wrong = new TreeMap<>();
		int recorded = 0;
		double lost = meters.counter("gym.app_activity.unrecorded").count();
		for (String route : routes()) {
			String[] parts = route.split(" ", 2);
			String path = parts[1].replace("{centerId}", gym.center().toString()).replace("{platform}", "ios")
				.replaceAll("\\{[a-zA-Z]+}", UUID.randomUUID().toString());
			String op = AppActivityRoutes.RECORDED.get(route);
			// 로그아웃이 세션을 끝내므로 매번 새 세션으로 부른다.
			app = adminSession(app.accountId(), null);
			long before = rows(app);
			Reply reply = call(parts[0], path, app.token(), Map.of());
			long made = rows(app) - before;
			if (made != (op == null ? 0 : 1)) {
				wrong.put(route, made + "행");
			}
			else if (op != null) {
				recorded++;
				String last = text("select operation||':'||outcome||':'||(center_id is not distinct from ?::uuid) from private.app_admin_activities "
						+ "where account_id=? order by xmin::text::bigint desc limit 1",
						route.contains("{centerId}") ? gym.center() : null, app.accountId());
				if (!last.equals(op + ":" + (reply.status() == 200 ? "success" : "failure") + ":true")) {
					wrong.put(route, reply.status() + " " + last);
				}
			}
			call(parts[0], path, adminSession(head.accountId(), head.adminId()).token(), Map.of());
			call(parts[0], path, member, Map.of());
		}
		assertThat(wrong).isEmpty();
		// 남기지 않는 요청을 저장 실패로 세지 않는다.
		assertThat(meters.counter("gym.app_activity.unrecorded").count()).isEqualTo(lost);
		assertThat(recorded).isEqualTo(AppActivityRoutes.RECORDED.size());
		assertThat(rows(head)).isZero();
		assertThat(count("select count(*) from private.app_admin_activities a where not exists"
				+ "(select 1 from private.accounts k where k.id=a.account_id and k.kind='admin')")).isZero();
		// 측정값의 주소에는 틀만 남고 상한이 지금 주소 수의 두 배를 넘는다.
		var uris = new TreeSet<String>();
		meters.find("http.server.requests").timers().forEach(t -> uris.add(t.getId().getTag("uri")));
		assertThat(uris).contains("/api/v1/admin/centers/{centerId}/classes/{classId}/roster").noneMatch(u -> u.matches(".*" + UUID_FORM + ".*"));
		long paths = routes().stream().map(r -> r.split(" ")[1]).distinct().count();
		System.out.println("HTTP 측정값 주소: 경로 " + paths + "개, 나온 주소 " + uris.size() + "개, 상한 " + uriTags);
		assertThat((long) uriTags).isGreaterThan(paths * 2);
	}

	// ---------------------------------------------------------------- 기록의 행 수

	private String settings(int minutes, UUID r) {
		return objectMapper.writeValueAsString(map("openBeforeMin", 10080, "bookBeforeMin", minutes, "cancelBeforeMin", 120,
				"remindBeforeMin", 30, "waitCapacity", 5, "requestId", r));
	}

	@Test
	void eachRequestIsOneRowAndOnlyTheFirstSuccessIsLinked() throws Exception {
		Gym gym = newGym("행 수");
		String path = adminBase(gym.center()) + "/settings";
		UUID r = UUID.randomUUID();
		ok(call("PUT", path, app.token(), settings(61, r)));
		ok(call("PUT", path, app.token(), settings(61, r)));
		assertThat(trail(app)).isEqualTo("update_center_settings:success:center:action,update_center_settings:success:center");
		assertThat(text("""
				select (a.occurred_at=c.occurred_at and a.qualification_id=c.actor_id and a.center_id=c.center_id and a.operation=c.operation)::text
				  from private.app_admin_activities a join private.center_actions c on c.id=a.center_action_id where a.account_id=?""",
				app.accountId())).isEqualTo("true");
		// 결과 확인은 남기지 않는다.
		Map<String, Object> input = map("openBeforeMin", 10080, "bookBeforeMin", 61, "cancelBeforeMin", 120, "remindBeforeMin", 30,
				"waitCapacity", 5);
		assertThat(data(x8(app.token(), "update_center_settings", r, gym.center(), input)).path("state").asString()).isEqualTo("DONE");
		assertThat(rows(app)).isEqualTo(2);
		// 거절은 실패로 남고 업무 이력은 늘지 않는다.
		closed(suspend(gym.center(), 9));
		assertFailure(call("PUT", path, app.token(), "{\"x\":1}"), 400, "INVALID_INPUT");
		denied(call("GET", adminBase(UUID.randomUUID()) + "/settings", app.token(), null));
		assertFailure(call("GET", adminBase(gym.center()).replace(gym.center().toString(), "not-a-uuid") + "/settings", app.token(), null),
				400, "INVALID_INPUT");
		assertThat(trail(app)).endsWith("success:center,suspend_center:failure:center,update_center_settings:failure:center,"
				+ "get_center_settings:failure,get_center_settings:failure");
		// 계정 업무와 전역 업무. 센터는 원 이력에서 온다.
		String login = "head." + UUID.randomUUID().toString().substring(0, 18);
		UUID made = UUID.fromString(data(post(CENTERS, app.token(), map("name", "새 센터", "address", "서울", "phone", "02", "openingHours", "",
				"description", "", "openBeforeMin", 10080, "bookBeforeMin", 60, "cancelBeforeMin", 120, "remindBeforeMin", 60,
				"waitCapacity", 5, "requestId", UUID.randomUUID()))).path("centerId").asString());
		String head = data(post(CENTERS + "/" + made + "/head", app.token(), Map.of("loginId", login, "requestId", UUID.randomUUID())))
			.path("accountId").asString();
		ok(post("/api/v1/admin/platform/accounts/" + head + "/reset", app.token(),
				Map.of("expectedVersion", 1, "reason", WHY, "requestId", UUID.randomUUID())));
		ok(call("GET", "/api/v1/admin/platform/accounts/" + head, app.token(), null));
		assertThat(trail(app)).endsWith("create_center:success:center:action,issue_head:success:center:staff,"
				+ "reset_head:success:center:staff,get_staff_account:success");
		// 업무가 확정된 뒤 뒤늦게 오류로 적으려 해도 첫 행이 남는다.
		UUID event = UUID.fromString(text("select id from private.app_admin_activities where center_action_id is not null and account_id=? limit 1",
				app.accountId()));
		String was = text("select to_jsonb(a)::text from private.app_admin_activities a where id=?", event);
		jdbc.queryForObject("select private.record_app_activity(?,now(),?,gen_random_uuid(),'update_center_settings',false,null)::text",
				String.class, event, app.accountId());
		assertThat(text("select to_jsonb(a)::text from private.app_admin_activities a where id=?", event)).isEqualTo(was);
	}

	@Test
	void simultaneousRequestsEachLeaveOneRow() throws Exception {
		Gym gym = newGym("동시 요청");
		String path = adminBase(gym.center()) + "/settings";
		for (int round = 0; round < 5; round++) {
			long before = rows(app);
			int minutes = 70 + round;
			UUID r = UUID.randomUUID();
			assertThat(concurrently(4, i -> () -> call("PUT", path, app.token(), settings(minutes, r)))).allMatch(x -> x.status() == 200);
			assertThat(rows(app) - before).isEqualTo(4);
			assertThat(count("select count(center_action_id) from private.app_admin_activities where account_id=?", app.accountId()))
				.isEqualTo(round + 1);
		}
		long before = rows(app);
		concurrently(8, i -> () -> call("GET", path, app.token(), null));
		assertThat(rows(app) - before).isEqualTo(8);
	}

	@Test
	void anUnreadResponseStillLeavesItsLinkedRow() throws Exception {
		Gym gym = newGym("응답 유실");
		String body = settings(63, UUID.randomUUID());
		try (Connection db = deployConnection(); Socket socket = new Socket("localhost", this.port)) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", gym.center());
			byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
			socket.setSoLinger(true, 0);
			socket.getOutputStream().write(("PUT " + adminBase(gym.center()) + "/settings HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer "
					+ app.token() + "\r\nContent-Type: application/json\r\nContent-Length: " + bytes.length + "\r\n\r\n")
				.getBytes(StandardCharsets.US_ASCII));
			socket.getOutputStream().write(bytes);
			socket.getOutputStream().flush();
			awaitLockWaiters(1);
			// 업무가 기다리는 동안 연결을 끊고 나서 확정하게 한다.
			socket.close();
			db.commit();
		}
		for (int i = 0; i < 100 && rows(app) == 0; i++) {
			Thread.sleep(50);
		}
		Thread.sleep(300);
		assertThat(trail(app)).isEqualTo("update_center_settings:success:center:action");
		assertThat(text("select book_before_min from app.center_settings where center_id=?", gym.center())).isEqualTo("63");
	}

	/** 응답이 끝나면 기록도 끝나 있다. 기록 표를 잠가 두면 응답도 그동안 끝나지 않는다. */
	@Test
	void theAnswerEndsOnlyAfterTheRecord() throws Exception {
		Gym gym = newGym("기록 순서");
		Pending read;
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "lock table private.app_admin_activities in share row exclusive mode");
			read = start(() -> call("GET", adminBase(gym.center()) + "/class-types", app.token(), null));
			awaitLockWaiters(1);
			Thread.sleep(200);
			assertThat(read.reply).isNull();
			db.commit();
		}
		ok(read.get());
		assertThat(trail(app)).isEqualTo("list_class_types:success:center");
	}

	/** 업무 중간 오류(P0001 "activity stop")는 업무를 되돌리고 실패 한 행만 남긴다. */
	@Test
	void serverErrorsRollTheWorkBackAndLeaveOneFailure() throws Exception {
		Gym gym = newGym("서버 오류");
		String before = text("select to_jsonb(s)::text from app.center_settings s where center_id=?", gym.center());
		stop("app.command_results", "new.actor_id=(select qualification_id from private.app_admins where account_id='" + app.accountId() + "')",
				() -> assertThat(call("PUT", adminBase(gym.center()) + "/settings", app.token(), settings(64, UUID.randomUUID())).status())
					.isEqualTo(500));
		assertThat(text("select to_jsonb(s)::text from app.center_settings s where center_id=?", gym.center())).isEqualTo(before);
		assertThat(trail(app)).isEqualTo("update_center_settings:failure:center");
	}

	/** 기록 표가 막혀도(P0001 "activity stop") 조회와 확정된 재전송의 응답은 그대로고, 빠진 기록은 로그와 측정값에 나온다. */
	@Test
	void aLostRecordIsReportedAndNeverChangesTheAnswer(CapturedOutput output) throws Exception {
		Gym gym = newGym("기록 실패");
		String path = adminBase(gym.center()) + "/settings";
		UUID r = UUID.randomUUID();
		JsonNode done = data(call("PUT", path, app.token(), settings(65, r)));
		double before = meters.counter("gym.app_activity.unrecorded").count();
		UUID next = UUID.randomUUID();
		stop("private.app_admin_activities", "new.account_id='" + app.accountId() + "'::uuid", () -> {
			assertThat(data(call("GET", path, app.token(), null)).path("bookBeforeMin").asInt()).isEqualTo(65);
			assertThat(data(call("PUT", path, app.token(), settings(65, r)))).isEqualTo(done);
			closed(suspend(gym.center(), 9));
			// 새 변경은 기록과 함께만 확정된다. 기록할 수 없으면 업무도 일어나지 않는다.
			assertThat(call("PUT", path, app.token(), settings(66, next)).status()).isEqualTo(500);
			// 직원의 업무는 기록 표와 무관하다.
			ok(call("PUT", path, gym.admin().token(), settings(67, UUID.randomUUID())));
		});
		assertThat(meters.counter("gym.app_activity.unrecorded").count() - before).isEqualTo(4);
		assertThat(rows(app)).isOne();
		assertThat(output.getAll().lines().filter(l -> l.contains("활동 기록 저장 실패") && l.contains(app.accountId().toString())))
			.hasSize(4).allSatisfy(l -> assertThat(l).contains("event=", "center=" + gym.center(), "sqlState=P0001").doesNotContain(WHY));
		assertThat(text("select book_before_min from app.center_settings where center_id=?", gym.center())).isEqualTo("67");
		// 막힘이 풀린 뒤 같은 요청을 다시 보내면 업무와 기록이 함께 남는다.
		ok(call("PUT", path, app.token(), settings(66, next)));
		assertThat(trail(app)).endsWith(",update_center_settings:success:center:action");
	}

	private interface Step {

		void run() throws Exception;

	}

	private static void stop(String table, String when, Step step) throws Exception {
		// 트리거 조건에는 부질의를 쓸 수 없어 함수 안에서 본다.
		sql("create function public.activity_stop() returns trigger language plpgsql security definer as "
				+ "$$ begin if " + when + " then raise exception 'activity stop'; end if; return new; end $$");
		sql("create trigger activity_stop before insert on " + table + " for each row execute function public.activity_stop()");
		try {
			step.run();
		}
		finally {
			sql("drop trigger activity_stop on " + table);
			sql("drop function public.activity_stop()");
		}
	}

	// ---------------------------------------------------------------- 저장하지 않는 값

	@Test
	void searchWordsBodiesReasonsAndPersonalDataAreNeverStored() throws Exception {
		Gym gym = newGym("개인정보");
		Member m = registered(gym);
		String word = "한가람검색어";
		ok(post(adminBase(gym.center()) + "/members/query", app.token(), Map.of("name", word)));
		call("GET", adminBase(gym.center()) + "/settings?secretWord=leak-me", app.token(), null);
		ok(call("GET", adminBase(gym.center()) + "/members/" + m.centerMemberId(), app.token(), null));
		ok(post(adminBase(gym.center()) + "/members/" + m.centerMemberId() + "/disconnect", app.token(),
				Map.of("reason", WHY, "requestId", UUID.randomUUID())));
		// 센터 이름이 바뀌고 회원이 연결을 끊어도 기록은 그대로 읽힌다.
		sql("update app.centers set name='바뀐 이름' where id=?", gym.center());
		Reply mine = activities(app, span());
		assertThat(data(mine).size()).isGreaterThanOrEqualTo(4);
		String kept = text("select string_agg(to_jsonb(a)::text,'|') from private.app_admin_activities a where account_id=?", app.accountId())
				+ mine.body();
		String phone = text("select phone from app.member_snapshots where center_member_id=? limit 1", m.centerMemberId());
		for (String secret : List.of(word, "leak-me", WHY, PROFILE_NAME, PROFILE_BIRTH, phone, m.centerMemberId().toString(), "바뀐 이름",
				app.token(), "127.0.0.1", "Java-http-client")) {
			assertThat(kept).doesNotContain(secret);
		}
		assertThat(text("select string_agg(column_name,',' order by ordinal_position) from information_schema.columns "
				+ "where table_schema='private' and table_name='app_admin_activities'"))
			.isEqualTo("id,occurred_at,account_id,qualification_id,operation,outcome,center_id,center_action_id,staff_event_id");
	}

	// ---------------------------------------------------------------- 조회 계약

	@Test
	void bothListsReturnExactKeysNewestFirstWithFiltersAndPages() throws Exception {
		Gym gym = newGym("조회");
		Gym other = newGym("조회 둘");
		assertThat(data(logins(app, span())).size()).isZero();
		assertThat(activities(app, span()).body().path("data").isArray()).isTrue();
		assertThat(data(activities(app, span())).size()).isZero();

		var day = today().atStartOfDay(SEOUL).toOffsetDateTime();
		// 하루의 시작은 들어가고 끝은 빠진다. 같은 시각은 ID가 큰 것이 먼저다.
		UUID first = id(1), low = id(2), high = id(3), last = id(4), out = id(5), before = id(6);
		activity(first, app, day, "get_coach", "success", gym.center());
		activity(low, app, day.plusHours(1), "create_class", "failure", gym.center());
		activity(high, app, day.plusHours(1), "list_staff_centers", "success", null);
		activity(last, app, day.plusDays(1).minusNanos(1000), "create_class", "success", other.center());
		activity(out, app, day.plusDays(1), "get_coach", "success", gym.center());
		activity(before, app, day.minusNanos(1000), "get_coach", "success", gym.center());
		String one = "?fromDate=" + today() + "&untilDate=" + today().plusDays(1);
		Reply all = activities(app, one);
		assertThat(ids(all)).containsExactly(last.toString(), high.toString(), low.toString(), first.toString());
		assertThat(data(all).get(1)).isEqualTo(objectMapper.readTree("{\"eventId\":\"" + high + "\",\"occurredAt\":\""
				+ java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSSSSS'Z'").withZone(java.time.ZoneOffset.UTC)
					.format(day.plusHours(1)) + "\",\"operation\":\"list_staff_centers\",\"outcome\":\"success\",\"centerId\":null}"));
		assertThat(data(all).get(0).path("centerId").asString()).isEqualTo(other.center().toString());
		assertThat(ids(activities(app, one + "&centerId=" + gym.center()))).containsExactly(low.toString(), first.toString());
		assertThat(ids(activities(app, one + "&operation=create_class"))).containsExactly(last.toString(), low.toString());
		assertThat(ids(activities(app, one + "&operation=create_class&centerId=" + gym.center()))).containsExactly(low.toString());
		assertThat(ids(activities(app, one + "&centerId=" + UUID.randomUUID()))).isEmpty();
		assertThat(ids(activities(app, one + "&beforeEventId=" + high))).containsExactly(low.toString(), first.toString());
		assertThat(ids(activities(app, one + "&beforeEventId=" + first))).isEmpty();

		login(first, app, day, "login_password", "success");
		login(low, app, day.plusHours(1), "login_otp", "failure");
		login(high, app, day.plusHours(1), "login_lock", "failure");
		login(last, app, day.plusDays(1).minusNanos(1000), "logout", "success");
		login(out, app, day.plusDays(1), "logout", "success");
		all = logins(app, one);
		assertThat(ids(all)).containsExactly(last.toString(), high.toString(), low.toString(), first.toString());
		assertThat(data(all).get(1).propertyNames()).containsExactlyInAnyOrder("eventId", "occurredAt", "operation", "outcome");
		assertThat(ids(logins(app, one + "&outcome=failure"))).containsExactly(high.toString(), low.toString());
		assertThat(ids(logins(app, one + "&outcome=failure&beforeEventId=" + high))).containsExactly(low.toString());

		// 200건씩 이어 받아도 빠지거나 겹치지 않는다. 같은 시각이 쪽 경계에 걸리게 세 건씩 묶는다.
		sql("""
				insert into private.app_admin_activities(id,occurred_at,account_id,qualification_id,operation,outcome)
				  select gen_random_uuid(),?::timestamptz+(n/3)*interval '1 second',?,gen_random_uuid(),'get_coach','success'
				    from generate_series(1,450) n""", day.minusDays(3), app.accountId());
		String past = "?fromDate=" + today().minusDays(3) + "&untilDate=" + today().minusDays(2);
		List<String> seen = new ArrayList<>();
		List<Integer> sizes = new ArrayList<>();
		for (String cursor = ""; ; cursor = "&beforeEventId=" + seen.getLast()) {
			List<String> page = ids(activities(app, past + cursor));
			sizes.add(page.size());
			seen.addAll(page);
			if (page.size() < 200) {
				break;
			}
		}
		assertThat(sizes).containsExactly(200, 200, 50);
		assertThat(String.join(",", seen)).isEqualTo(text("select string_agg(id::text,',' order by occurred_at desc,id desc) "
				+ "from private.app_admin_activities where account_id=? and occurred_at<?", app.accountId(), day.minusDays(2)));
		// 조회 자체는 어떤 행도 남기지 않았다.
		assertThat(rows(app)).isEqualTo(456);
	}

	@Test
	void wrongConditionsAndForgedPositionsAreRejected() throws Exception {
		Gym gym = newGym("잘못된 조건");
		Admin other = otherApp();
		var at = odt(clock.base());
		UUID mine = id(1), theirs = id(2);
		activity(mine, app, at, "get_coach", "success", gym.center());
		activity(theirs, other, at, "get_coach", "success", gym.center());
		login(mine, app, at, "login_otp", "success");
		login(theirs, other, at, "login_otp", "success");
		LocalDate d = today();
		String ok = span();
		List<String> bad = new ArrayList<>(List.of("", "?fromDate=" + d, "?untilDate=" + d, "?fromDate=&untilDate=",
				"?fromDate=" + d + "&untilDate=" + d, "?fromDate=" + d + "&untilDate=" + d.minusDays(1), "?fromDate=2026-02-30&untilDate=2026-03-02",
				"?fromDate=20260101&untilDate=20260102", "?fromDate=0000-01-01&untilDate=0000-01-02",
				"?fromDate=%2B300000-01-01&untilDate=%2B300000-01-02", ok + "&fromDate=" + d, ok + "&beforeEventId=", ok + "&beforeEventId=x",
				ok + "&beforeEventId=" + theirs, ok + "&beforeEventId=" + UUID.randomUUID(),
				"?fromDate=" + d.plusDays(5) + "&untilDate=" + d.plusDays(6) + "&beforeEventId=" + mine, ok + "&accountId=" + app.accountId(),
				ok + "&page=1"));
		for (String query : bad) {
			assertFailure(logins(app, query), 400, "INVALID_INPUT");
			assertFailure(activities(app, query), 400, "INVALID_INPUT");
		}
		for (String query : List.of("&outcome=", "&outcome=SUCCESS", "&outcome=all", "&outcome=success&outcome=failure", "&operation=login_otp",
				"&outcome=failure&beforeEventId=" + mine)) {
			assertFailure(logins(app, ok + query), 400, "INVALID_INPUT");
		}
		for (String query : List.of("&operation=", "&operation=GET_COACH", "&operation=login_otp", "&operation=get_coach,get_activity",
				"&operation=get_coach&operation=get_activity", "&centerId=", "&centerId=x", "&outcome=success",
				"&operation=get_activity&beforeEventId=" + mine, "&centerId=" + UUID.randomUUID() + "&beforeEventId=" + mine)) {
			assertFailure(activities(app, ok + query), 400, "INVALID_INPUT");
		}
	}

	@Test
	void onlyTheAppAdminThemselfCanRead() throws Exception {
		Gym gym = newGym("본인");
		Admin other = otherApp();
		ok(call("GET", CENTERS, app.token(), null));
		login(id(1), app, odt(clock.base()), "login_otp", "success");
		assertThat(ids(activities(other, span()))).isEmpty();
		assertThat(ids(logins(other, span()))).isEmpty();
		assertThat(ids(activities(app, span()))).hasSize(1);
		for (String path : List.of(LOGINS + span(), ACTIVITIES + span())) {
			for (String token : List.of(gym.admin().token(), coach(gym.center(), "history_read", "member_read", "pass_read").token(), newMemberToken())) {
				denied(call("GET", path, token, null));
				// 자격이 없으면 조건이 틀려도 같은 거절이다.
				denied(call("GET", path.split("\\?")[0] + (path.startsWith(LOGINS) ? span() + "&outcome=x" : span() + "&operation=x"), token, null));
			}
			assertFailure(call("GET", path, null, null), 401, "SESSION_INVALID");
			// 번호를 확인하지 않은 세션
			UUID bare = UUID.randomUUID();
			sql("insert into private.auth_sessions(id,account_id,audience,last_active_at,expires_at) values (?,?,'admin_web',?,?)", bare,
					app.accountId(), odt(clock.base()), odt(clock.base().plus(Duration.ofDays(1))));
			assertFailure(call("GET", path, tokens.issueAccessToken(app.accountId(), bare, TokenService.AUDIENCE_ADMIN).value(), null), 401,
					"SESSION_INVALID");
		}
		// 자격을 잃으면 닫히고, 다시 받으면 예전 기록이 그대로 보인다.
		String before = activities(app, span()).body().path("data").toString();
		sql("update private.app_admins set revoked_at=greatest(now(),granted_at) where account_id=?", app.accountId());
		for (String path : List.of(LOGINS, ACTIVITIES)) {
			assertThat(call("GET", path + span(), app.token(), null).status()).isIn(401, 403);
		}
		sql("update private.app_admins set revoked_at=null,granted_at=?,qualification_id=gen_random_uuid() where account_id=?",
				odt(clock.base().minusSeconds(1)), app.accountId());
		app = adminSession(app.accountId(), null);
		assertThat(activities(app, span()).body().path("data").toString()).isEqualTo(before);
		assertThat(ids(logins(app, span()))).hasSize(1);
		// 회수된 동안의 요청은 남지 않는다.
		assertThat(rows(app)).isOne();
	}

	// ---------------------------------------------------------------- 권한과 규모

	@Test
	void theAppRoleCanOnlyCallTheThreeEntries() throws Exception {
		assertThat(text("select (relrowsecurity and relforcerowsecurity)::text from pg_class where oid='private.app_admin_activities'::regclass"))
			.isEqualTo("true");
		assertThat(text("select string_agg(r.rolname||':'||p,',' order by r.rolname,p) from pg_roles r,unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p "
				+ "where (r.rolname like 'gym\\_%' or r.rolname='public') and r.rolname<>'gym_deploy' "
				+ "and has_table_privilege(r.oid,'private.app_admin_activities',p)"))
			.isEqualTo("gym_auth_prune:DELETE,gym_platform_log:INSERT");
		for (String table : List.of("private.app_admin_activities", "private.admin_security_events")) {
			for (String statement : List.of("select * from " + table, "update " + table + " set outcome='success'", "delete from " + table,
					"insert into " + table + "(outcome) values ('success')", "truncate " + table)) {
				assertThatThrownBy(() -> jdbc.execute(statement)).hasStackTraceContaining("permission denied");
			}
		}
		String mine = "p.pronamespace='private'::regnamespace and p.proname in ('admin_visit','platform_reader','platform_self',"
				+ "'record_app_activity','link_app_activity','list_login_history','list_app_activities','app_activity_operations')";
		assertThat(text("select string_agg(proname||':'||pg_get_userbyid(proowner)||':'||prosecdef||':'||has_function_privilege('gym_app',p.oid,'EXECUTE')"
				+ "||':'||(proconfig @> array['search_path=\"\"']),' ' order by proname) from pg_proc p where " + mine))
			.isEqualTo("admin_visit:gym_auth:true:true:true app_activity_operations:gym_deploy:false:false:true "
					+ "link_app_activity:gym_platform_log:true:false:true list_app_activities:gym_platform_read:true:true:true "
					+ "list_login_history:gym_platform_read:true:true:true platform_reader:gym_auth:true:false:true "
					+ "platform_self:gym_auth:true:false:true record_app_activity:gym_platform_log:true:true:true");
		assertThat(count("select count(*) from pg_proc p,aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and " + mine)).isZero();
		assertThat(text("select bool_or(rolcanlogin or rolinherit or rolbypassrls or rolsuper)::text from pg_roles where rolname like 'gym\\_platform\\_%'"))
			.isEqualTo("false");
		// 앱 관리자였던 적이 없는 계정의 행은 만들 수 없고, 목록에 없는 동작은 거절한다.
		Gym gym = newGym("위조");
		assertThatThrownBy(() -> jdbc.queryForObject("select private.record_app_activity(gen_random_uuid(),now(),?,gen_random_uuid(),'get_coach',true,null)::text",
				String.class, gym.admin().accountId())).hasStackTraceContaining("row-level security");
		assertThatThrownBy(() -> jdbc.queryForObject("select private.record_app_activity(gen_random_uuid(),now(),?,gen_random_uuid(),'login_otp',true,null)::text",
				String.class, app.accountId())).hasStackTraceContaining("활동 기록 입력 오류");
		// 읽는 소유자도 본인 밖의 행은 못 본다.
		Admin other = otherApp();
		activity(id(1), other, odt(clock.base()), "get_coach", "success", null);
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "grant gym_platform_read to current_user with inherit false, set true");
			exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)", app.accountId().toString(),
					app.sessionId().toString());
			exec(db, "set local role gym_platform_read");
			assertThat(one(db, "select count(*) from private.app_admin_activities")).isEqualTo("0");
			db.rollback();
		}
	}

	private static String one(Connection db, String query) throws SQLException {
		try (var rs = db.createStatement().executeQuery(query)) {
			rs.next();
			return rs.getString(1);
		}
	}

	/** 10만 건에서 조회와 정리, 요청에 더해지는 시간을 잰다. */
	@Test
	void aHundredThousandRowsStayQuick() throws Exception {
		Gym gym = newGym("규모");
		var now = odt(clock.base());
		// 정리는 넘긴 시각과 DB 시각 중 이른 쪽을 쓴다. 시험 시계가 앞서 있어도 경계가 같게 한다.
		var year = odt(clock.base().isBefore(Instant.now()) ? clock.base() : Instant.now()).atZoneSameInstant(SEOUL).minusYears(1).toOffsetDateTime();
		long earlier = count("select count(*) from private.admin_security_events where account_id=?", app.accountId());
		// 절반은 1년이 지났고 절반은 남아 있다.
		for (String[] t : new String[][] { { "app_admin_activities", "get_coach" }, { "admin_security_events", "login_otp" } }) {
			sql("insert into private." + t[0] + "(id,occurred_at,account_id,qualification_id,operation,outcome) select gen_random_uuid(),"
					+ "case when n%2=0 then ?::timestamptz-n*interval '1 second' else ?::timestamptz-n*interval '1 second' end,?,gen_random_uuid(),'"
					+ t[1] + "','success' from generate_series(1,100000) n", now, year, app.accountId());
			sql("analyze private." + t[0]);
		}
		String wide = "?fromDate=" + today().minusYears(2) + "&untilDate=" + today().plusDays(1);
		Map<String, Long> millis = new TreeMap<>();
		for (int i = 0; i < 3; i++) {
			millis.put("로그인 이력 " + i, time(() -> assertThat(ids(logins(app, wide))).hasSize(200)));
			millis.put("활동 기록 " + i, time(() -> assertThat(ids(activities(app, wide))).hasSize(200)));
			millis.put("없는 센터로 거르기 " + i, time(() -> assertThat(ids(activities(app, wide + "&centerId=" + gym.center()))).isEmpty()));
		}
		// 1년이 지난 행은 정리 전에도 보이지 않는다.
		String old = "?fromDate=" + today().minusYears(2) + "&untilDate=" + today().minusYears(1);
		assertThat(ids(activities(app, old))).isEmpty();
		assertThat(ids(logins(app, old))).isEmpty();
		millis.put("정리(두 표 10만 행 삭제)", time(() -> jdbc.queryForObject("select private.prune_auth(?,604800)", Integer.class, now)));
		assertThat(count("select count(*) from private.app_admin_activities where account_id=? and operation='get_coach'", app.accountId()))
			.isEqualTo(50_000);
		assertThat(count("select count(*) from private.admin_security_events where account_id=?", app.accountId()))
			.isEqualTo(earlier + 50_000);
		System.out.println("앱 관리자 기록 10만 건씩 ms " + millis);
		assertThat(millis.values()).allMatch(ms -> ms < 5_000);

		String path = adminBase(gym.center()) + "/class-types";
		Admin head = gym.admin();
		List<Long> staff = new ArrayList<>();
		List<Long> mine = new ArrayList<>();
		for (int i = 0; i < 330; i++) {
			long a = System.nanoTime();
			ok(call("GET", path, head.token(), null));
			long b = System.nanoTime();
			ok(call("GET", path, app.token(), null));
			if (i >= 30) {
				staff.add((b - a) / 1000);
				mine.add((System.nanoTime() - b) / 1000);
			}
		}
		System.out.println("Y6 300회 중앙값·95% μs: 직원 " + middle(staff) + ", 앱 관리자 " + middle(mine));
		// 조회 한 번에 더해지는 저장 거래 하나(연결 얻기와 커밋 포함)
		List<Long> record = new ArrayList<>();
		for (int i = 0; i < 1100; i++) {
			long a = System.nanoTime();
			jdbc.queryForObject("select private.record_app_activity(gen_random_uuid(),?,?,gen_random_uuid(),'get_coach',true,?)::text", String.class,
					now, app.accountId(), gym.center());
			if (i >= 100) {
				record.add((System.nanoTime() - a) / 1000);
			}
		}
		System.out.println("활동 기록 저장 1000회 중앙값·95% μs: " + middle(record));
		// 직원의 세션 확인: 이전 함수와 자격을 함께 주는 새 함수
		List<Long> touch = new ArrayList<>();
		List<Long> visit = new ArrayList<>();
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)", head.accountId().toString(),
					head.sessionId().toString());
			exec(db, "grant gym_auth to current_user with inherit false, set true");
			exec(db, "set local role gym_auth");
			for (int i = 0; i < 1100; i++) {
				long a = System.nanoTime();
				one(db, "select private.admin_touch('" + now + "')");
				long b = System.nanoTime();
				one(db, "select initial,qualification from private.admin_visit('" + now + "')");
				if (i >= 100) {
					touch.add((b - a) / 1000);
					visit.add((System.nanoTime() - b) / 1000);
				}
			}
			db.rollback();
		}
		System.out.println("직원 세션 확인 1000회 중앙값·95% μs: admin_touch " + middle(touch) + ", admin_visit " + middle(visit));
		sql("delete from private.app_admin_activities where account_id=?", app.accountId());
		sql("delete from private.admin_security_events where account_id=?", app.accountId());
	}

	private static long time(Step step) throws Exception {
		long from = System.nanoTime();
		step.run();
		return (System.nanoTime() - from) / 1_000_000;
	}

	private static String middle(List<Long> values) {
		var sorted = values.stream().sorted().toList();
		return sorted.get(sorted.size() / 2) + "·" + sorted.get(sorted.size() * 95 / 100);
	}

}
