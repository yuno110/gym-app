package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** V34 센터 설정 조회(Y7)와 변경(39). 시험 센터의 처음 값은 10080·60·120·60분과 대기 정원 5다. */
class CenterSettingsIntegrationTest extends CenterSuspensionSupport {

	static final String OP = "update_center_settings";

	private static final List<String> KEYS = List.of("openBeforeMin", "bookBeforeMin", "cancelBeforeMin", "remindBeforeMin", "waitCapacity");

	private static Map<String, Object> five(Object open, Object book, Object cancel, Object remind, Object wait) {
		return map("openBeforeMin", open, "bookBeforeMin", book, "cancelBeforeMin", cancel, "remindBeforeMin", remind, "waitCapacity", wait);
	}

	private static Map<String, Object> with(String key, Object value) {
		Map<String, Object> out = five(10080, 61, 120, 60, 5);
		out.put(key, value);
		return out;
	}

	private Reply read(Admin who, UUID c) throws Exception {
		return call("GET", adminBase(c) + "/settings", who.token(), null);
	}

	private Reply save(Admin who, UUID c, Map<String, Object> input) throws Exception {
		return business(who, c, OP, input, UUID.randomUUID());
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	private static String times(UUID lesson) throws Exception {
		return text("""
				select concat_ws(',',extract(epoch from starts_at-opens_at)::int/60,extract(epoch from starts_at-booking_closes_at)::int/60,
				  extract(epoch from starts_at-cancel_closes_at)::int/60,extract(epoch from starts_at-remind_at)::int/60,wait_capacity)
				from app.classes where id=?""", lesson);
	}

	// ---------------------------------------------------------------- 값과 입력

	@Test
	void boundariesAreStoredAndEverythingOutsideIsRefusedWithoutEffect() throws Exception {
		Gym gym = newGym("설정 값");
		UUID c = gym.center();
		assertThat(data(read(gym.admin(), c))).isEqualTo(objectMapper.valueToTree(five(10080, 60, 120, 60, 5)));
		int max = Integer.MAX_VALUE;
		int year = 525_600;
		int i = 0;
		for (Map<String, Object> input : List.of(five(1, 0, 0, 1, 0), five(year, year - 1, year, year, max), five(10, 0, 500, 1, 7),
				five(10, 9, 500, 700, 7), five(10080, 60, 120, 60, 5))) {
			Admin actor = i++ % 2 == 0 ? gym.admin() : app;
			JsonNode done = data(save(actor, c, input));
			assertThat(done).isEqualTo(objectMapper.valueToTree(map("centerId", c)));
			for (Admin who : List.of(gym.admin(), app)) {
				assertThat(data(read(who, c))).isEqualTo(objectMapper.valueToTree(input));
			}
		}
		// 소수점 아래가 0인 수는 41과 같은 규칙으로 정수다.
		ok(save(app, c, with("waitCapacity", 7.0)));
		assertThat(data(read(app, c)).path("waitCapacity").toString()).isEqualTo("7");
		ok(save(app, c, five(10080, 60, 120, 60, 5)));
		String before = everything();
		List<Map<String, Object>> tooLong = new ArrayList<>();
		List<Map<String, Object>> bad = new ArrayList<>();
		for (String key : KEYS) {
			for (Object value : new Object[] { null, "60", "", 1.5, new BigDecimal("1e-1"), true, List.of(1), Map.of(), -1, max + 1L, Long.MIN_VALUE }) {
				bad.add(with(key, value));
			}
			Map<String, Object> missing = with("waitCapacity", 9);
			missing.remove(key);
			bad.add(missing);
		}
		for (String key : KEYS.subList(0, 4)) {
			tooLong.add(with(key, year + 1));
			tooLong.add(with(key, max));
		}
		// 마감이 오픈보다 앞서야 하는 기존 검사에 걸리지 않고 상한에만 걸리는 값
		tooLong.add(five(year + 2, year + 1, 120, 60, 5));
		bad.add(five(60, 60, 120, 60, 5));
		bad.add(five(60, 61, 120, 60, 5));
		bad.add(five(0, 0, 120, 60, 5));
		bad.add(five(10080, 60, 120, 0, 5));
		for (String extra : List.of("reason", "name", "expectedVersion", "centerId")) {
			bad.add(with(extra, "x"));
		}
		for (Admin actor : List.of(gym.admin(), app)) {
			for (Map<String, Object> input : bad) {
				Reply reply = save(actor, c, input);
				assertThat(reply.status()).as(input.toString()).isEqualTo(400);
				invalid(reply);
				invalid(x8(actor.token(), OP, UUID.randomUUID(), c, input));
			}
			// 1년을 넘는 값은 저장된 값과 견주어 정하므로 X8은 모르는 결과로 답한다.
			for (Map<String, Object> input : tooLong) {
				UUID r = UUID.randomUUID();
				Reply reply = business(actor, c, OP, input, r);
				assertThat(reply.status()).as(input.toString()).isEqualTo(400);
				invalid(reply);
			}
			// 지금과 똑같은 다섯 값은 바꿀 것이 없어 입력 오류이고 결과도 남지 않는다.
			UUID r = UUID.randomUUID();
			invalid(business(actor, c, OP, five(10080, 60, 120, 60, 5), r));
			assertThat(data(x8(actor.token(), OP, r, c, five(10080, 60, 120, 60, 5))).path("state").asString()).isEqualTo("UNKNOWN");
			invalid(call("PUT", adminBase(c) + "/settings", actor.token(), with("waitCapacity", 9)));
		}
		assertThat(everything()).isEqualTo(before);
	}

	/** 상한이 생기기 전에 저장된 1년 넘는 값은 그대로 두는 한 다른 칸을 막지 않는다. 바꾸는 칸은 1년 이하여야 한다. */
	@Test
	void valuesStoredBeforeTheYearLimitOnlyBlockTheirOwnChange() throws Exception {
		Gym gym = newGym("설정 옛 큰 값");
		UUID c = gym.center();
		int year = 525_600;
		int big = year * 2;
		sql("update app.center_settings set open_before_min=?,cancel_before_min=? where center_id=?", big, big, c);
		for (Admin actor : List.of(gym.admin(), app)) {
			int book = actor == app ? 90 : 91;
			ok(save(actor, c, five(big, book, big, 60, 5)));
			ok(save(actor, c, five(big, book, big, 60, 6)));
			ok(save(actor, c, five(big, book, big, year, 5)));
			for (Map<String, Object> input : List.of(five(big + 1, book, big, year, 5), five(big - 1, book, big, year, 5),
					five(big, book, year + 1, year, 5), five(big, year + 1, big, year, 5), five(big, book, big, big, 5))) {
				invalid(save(actor, c, input));
			}
			assertThat(data(read(actor, c))).isEqualTo(objectMapper.valueToTree(five(big, book, big, year, 5)));
		}
		// 앞서 성공한 큰 값의 재전송과 X8은 원래 결과다.
		UUID r = UUID.randomUUID();
		Map<String, Object> kept = five(big, 10, big, 60, 5);
		JsonNode done = data(business(gym.admin(), c, OP, kept, r));
		ok(save(gym.admin(), c, five(year, 10, big, 60, 5)));
		invalid(save(gym.admin(), c, kept));
		assertThat(data(business(gym.admin(), c, OP, kept, r))).isEqualTo(done);
		assertThat(data(x8(gym.admin().token(), OP, r, c, kept)).path("state").asString()).isEqualTo("DONE");
		ok(save(gym.admin(), c, five(year, 10, 120, 60, 5)));
		assertThat(data(read(app, c))).isEqualTo(objectMapper.valueToTree(five(year, 10, 120, 60, 5)));
	}

	// ---------------------------------------------------------------- 이후 개설하는 수업부터

	@Test
	void onlyClassesOpenedAfterwardsUseTheNewValues() throws Exception {
		Gym gym = newGym("설정 적용");
		UUID c = gym.center();
		sql("update app.center_settings set book_before_min=120,cancel_before_min=180,remind_before_min=30,wait_capacity=1 where center_id=?", c);
		Instant t0 = clock.base();
		Instant start = t0.plus(Duration.ofHours(4));
		UUID old = newClassAt(gym, start, start.plusSeconds(3000), 1, null, true);
		UUID given = newClassAt(gym, start, start.plusSeconds(3000), 1, 4, true);
		JsonNode login = registerMember(newPhone(), PASSWORD);
		Member a = registered(gym, login.path("accessToken").asString());
		Member b = registered(gym);
		Member d = registered(gym);
		UUID pa = newPass(gym, a, 9, null);
		UUID pb = newPass(gym, b, 9, null);
		UUID pd = newPass(gym, d, 9, null);
		UUID kept = bookOk(a, old, pa);
		UUID waits = waitOk(b, old, pb);
		JsonNode was = data(detail(d.token(), old));
		JsonNode mine = data(myCenters(a.token()));
		String rows = text("select md5(string_agg(to_jsonb(l)::text,'|' order by id)) from app.classes l where center_id=?", c);

		ok(save(gym.admin(), c, five(300, 30, 60, 20, 2)));
		assertThat(text("select md5(string_agg(to_jsonb(l)::text,'|' order by id)) from app.classes l where center_id=?", c)).isEqualTo(rows);
		assertThat(times(old)).isEqualTo("10080,120,180,30,1");
		assertThat(data(detail(d.token(), old))).isEqualTo(was);
		assertThat(data(myCenters(a.token()))).isEqualTo(mine);
		UUID fresh = newClassAt(gym, start.plusSeconds(3600), start.plusSeconds(6600), 1, null, true);
		UUID later = newClassAt(gym, t0.plus(Duration.ofHours(6)), t0.plus(Duration.ofHours(7)), 1, null, true);
		assertThat(times(fresh)).isEqualTo("300,30,60,20,2");
		assertThat(times(given)).endsWith(",4");
		// 앞 수업은 시각을 옮겨도 자기 간격을 지키고, 이미 연 예약 창도 그대로다.
		ok(business(gym.admin(), c, "update_class", map("classId", given, "startsAt", start.plusSeconds(3600).toString(), "endsAt",
				start.plusSeconds(6600).toString()), UUID.randomUUID()));
		assertThat(times(given)).isEqualTo("10080,120,180,30,4");
		// 새 오픈 시각(5시간 전)이 아직이라 6시간 뒤 수업은 예약할 수 없다.
		assertFailure(book(d.token(), later, pd, UUID.randomUUID()), 409, "NOT_OPEN");
		// 대기 정원: 앞은 한 명에서 차고 뒤는 두 명까지 받는다.
		assertFailure(joinWaitlist(d.token(), old, pd, UUID.randomUUID()), 409, "WAITLIST_CLOSED");
		UUID keptNew = bookOk(a, fresh, pa);
		waitOk(b, fresh, pb);
		waitOk(d, fresh, pd);

		// 앞 수업 시작 2시간 30분 전: 앞 수업은 취소 마감(3시간 전)이 지나 대기가 끝나고, 뒤 수업은 취소하면 첫 대기가 확정된다.
		moveTo(start.minus(Duration.ofMinutes(150)));
		String token = data(refresh(login.path("refreshToken").asString())).path("accessToken").asString();
		assertThat(cancelBooking(token, kept, UUID.randomUUID()).errorCode()).isEqualTo("CANCEL_CLOSED");
		assertThat(bookingStatus(kept)).isEqualTo("confirmed");
		ok(cancelBooking(token, keptNew, UUID.randomUUID()));
		assertThat(count("select count(*) from app.bookings where class_id=? and status='confirmed' and confirmed_via='automatic'", fresh)).isOne();
		assertThat(bookingStatus(waits)).isIn("waiting", "expired");
		assertThat(count("select count(*) from app.bookings where class_id=? and confirmed_via='automatic'", old)).isZero();
		assertThat(count("select count(*) from app.classes where id in (?,?) and booking_closes_at>?", old, fresh, odt(start.minusSeconds(3600)))).isOne();
	}

	// ---------------------------------------------------------------- 권한과 노출

	@Test
	void onlyTheHeadAndTheChosenAppAdminMayReadOrChange() throws Exception {
		Gym gym = newGym("설정 권한");
		Gym other = newGym("설정 권한 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		Admin all = coach(c, ALL_PERMISSIONS.toArray(String[]::new));
		Map<String, Object> input = five(500, 40, 50, 60, 1);
		String before = everything();
		for (Admin who : List.of(all, coach(c), other.admin())) {
			String now = everything();
			denied(read(who, c));
			denied(save(who, c, input));
			denied(x8(who.token(), OP, UUID.randomUUID(), c, input));
			assertThat(everything()).isEqualTo(now);
		}
		assertThat(before).isNotNull();
		assertThat(read(gym.admin(), other.center()).raw().body()).isEqualTo(read(gym.admin(), UUID.randomUUID()).raw().body());
		denied(read(app, UUID.randomUUID()));
		denied(save(app, UUID.randomUUID(), input));
		for (String token : new String[] { m.token(), null }) {
			int status = token == null ? 401 : 403;
			assertThat(call("GET", adminBase(c) + "/settings", token, null).status()).isEqualTo(status);
			assertThat(call("PUT", adminBase(c) + "/settings", token, input).status()).isEqualTo(status);
		}
		for (String method : List.of("POST", "PATCH", "DELETE")) {
			assertThat(call(method, adminBase(c) + "/settings", gym.admin().token(), input).status()).isEqualTo(403);
		}

		UUID r = UUID.randomUUID();
		ok(business(app, c, OP, input, r));
		// 센터 쪽 화면과 이력에는 앱 관리자의 역할만 보인다.
		String path = adminBase(c) + "/activities?operation=" + OP + "&fromDate=" + today() + "&untilDate=" + today().plusDays(1);
		Reply seen = call("GET", path, gym.admin().token(), null);
		assertThat(data(seen).size()).isOne();
		JsonNode row = data(seen).get(0);
		assertThat(row.path("actorRole").asString()).isEqualTo("app_admin");
		assertThat(row.path("targetType").asString()).isEqualTo("center");
		assertThat(row.path("targetId").asString()).isEqualTo(c.toString());
		for (Reply reply : List.of(seen, read(gym.admin(), c), call("GET", adminBase(c) + "/activities/" + row.path("eventId").asString(),
				gym.admin().token(), null))) {
			assertThat(reply.raw().body()).doesNotContain(app.accountId().toString(), "actorLoginId", "reason",
					text("select qualification_id from private.app_admins where account_id=?", app.accountId()));
		}

		// 정지 중에는 보기만 되고 앱 관리자는 바꿀 수 있다. 자격을 잃으면 결과 확인까지 닫힌다.
		Map<String, Object> second = five(501, 40, 50, 60, 1);
		UUID mine = UUID.randomUUID();
		ok(business(gym.admin(), c, OP, second, mine));
		ok(suspend(c, 1));
		assertThat(data(read(gym.admin(), c))).isEqualTo(objectMapper.valueToTree(second));
		closed(save(gym.admin(), c, input));
		closed(save(gym.admin(), c, second));
		ok(business(gym.admin(), c, OP, second, mine));
		ok(save(app, c, input));
		revokeAdmin(c, gym.admin().adminId());
		assertThat(read(gym.admin(), c).status()).isBetween(401, 403);
		assertThat(business(gym.admin(), c, OP, second, mine).status()).isBetween(401, 403);
		assertThat(x8(gym.admin().token(), OP, mine, c, second).status()).isBetween(401, 403);
		removeAppAdmin();
		assertThat(read(app, c).status()).isBetween(401, 403);
		assertThat(x8(app.token(), OP, r, c, input).status()).isBetween(401, 403);
	}

	// ---------------------------------------------------------------- 재전송·실패

	@Test
	void resendsKeepTheFirstResultAndNeverOverwriteALaterChange() throws Exception {
		Gym gym = newGym("설정 재전송");
		UUID c = gym.center();
		for (Admin actor : List.of(gym.admin(), app)) {
			UUID r = UUID.randomUUID();
			Map<String, Object> input = five(700, 40, 50, 60, 1);
			assertThat(data(x8(actor.token(), OP, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			JsonNode made = data(business(actor, c, OP, input, r));
			ok(save(actor, c, five(701, 40, 50, 60, 1)));
			String before = everything();
			assertThat(data(business(actor, c, OP, input, r))).isEqualTo(made);
			JsonNode known = data(x8(actor.token(), OP, r, c, input));
			assertThat(known.path("state").asString()).isEqualTo("DONE");
			assertThat(known.path("result")).isEqualTo(made);
			for (String key : KEYS) {
				Map<String, Object> different = five(700, 40, 50, 60, 1);
				different.put(key, (Integer) different.get(key) + 1);
				assertFailure(business(actor, c, OP, different, r), 409, "REQUEST_CONFLICT");
				assertFailure(x8(actor.token(), OP, r, c, different), 409, "REQUEST_CONFLICT");
			}
			assertThat(everything()).isEqualTo(before);
		}
		assertThat(count("select count(*) from private.center_actions where center_id=? and operation=? and num_nonnulls(reason,before_value,after_value)=0",
				c, OP)).isEqualTo(4);
	}

	/** 결과를 적다가 실패하면 설정과 이력도 되돌린다. 서버 기록에 P0001(시험용 설정 실패)이 남는 것이 정상이다. */
	@Test
	void aFailureWhileRecordingLeavesNothing() throws Exception {
		Gym gym = newGym("설정 롤백");
		UUID c = gym.center();
		UUID r = UUID.randomUUID();
		Map<String, Object> input = five(700, 40, 50, 60, 1);
		String before = everything();
		sql("create function public.settings_fail() returns trigger language plpgsql as $$ begin raise exception '시험용 설정 실패'; end $$");
		try {
			sql("create trigger settings_fail before insert on app.command_results for each row when (new.request_id='" + r
					+ "') execute function public.settings_fail()");
			for (Admin actor : List.of(gym.admin(), app)) {
				assertFailure(business(actor, c, OP, input, r), 500, "INTERNAL_ERROR");
			}
		}
		finally {
			sql("drop function public.settings_fail() cascade");
		}
		assertThat(everything()).isEqualTo(before);
		ok(business(gym.admin(), c, OP, input, r));
		// 설정 행이 없는 센터는 빈 값으로 넘기지 않는다.
		try {
			sql("create table public.settings_kept as select * from app.center_settings where center_id='" + c + "'");
			sql("delete from app.center_settings where center_id=?", c);
			assertFailure(read(gym.admin(), c), 500, "INTERNAL_ERROR");
			assertFailure(save(gym.admin(), c, input), 500, "INTERNAL_ERROR");
		}
		finally {
			sql("insert into app.center_settings select * from public.settings_kept");
			sql("drop table public.settings_kept");
		}
		ok(read(gym.admin(), c));
	}

	// ---------------------------------------------------------------- DB 권한

	@Test
	void databaseRightsAreNarrow() throws Exception {
		assertThat(text("""
				select string_agg(p.proname||':'||p.proowner::regrole||':'||p.prosecdef||':'||(p.proconfig @> array['search_path=""'])||':'
				  ||has_function_privilege('gym_app',p.oid,'EXECUTE')||':'||has_function_privilege('public',p.oid,'EXECUTE'),' ' order by p.proname)
				from pg_proc p where p.proname in ('update_center_settings','save_class_template','delete_class_template','require_class_template',
				  'get_center_settings','list_class_templates','business_arguments')"""))
			.isEqualTo("business_arguments:gym_deploy:false:true:false:false delete_class_template:gym_command_exec:false:true:false:false "
					+ "get_center_settings:gym_class_list:true:true:true:false list_class_templates:gym_class_list:true:true:true:false "
					+ "require_class_template:gym_command_exec:false:true:false:false save_class_template:gym_command_exec:false:true:false:false "
					+ "update_center_settings:gym_command_exec:false:true:false:false");
		assertThat(text("""
				select coalesce(string_agg(p.proname,','),'') from pg_proc p
				where p.pronamespace in ('core'::regnamespace,'private'::regnamespace) and has_function_privilege('public',p.oid,'EXECUTE')""")).isEmpty();
		assertThat(count("select count(*) from pg_class where relrowsecurity and relforcerowsecurity and oid in ('app.class_templates'::regclass,"
				+ "'app.center_settings'::regclass)")).isEqualTo(2);
		assertThat(count("""
				select count(*) from pg_class t where t.relkind='r' and t.relnamespace in ('app'::regnamespace,'private'::regnamespace)
				  and t.relname<>'shedlock' and (has_any_column_privilege('gym_app',t.oid,'SELECT,INSERT,UPDATE') or has_table_privilege('gym_app',t.oid,'DELETE,TRUNCATE'))"""))
			.isZero();
		assertThat(text("""
				select string_agg(r.rolname||':'||p.k,',' order by r.rolname,p.k) from pg_roles r,unnest(array['SELECT','INSERT','UPDATE']) p(k)
				where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy' and has_any_column_privilege(r.oid,'app.class_templates',p.k)"""))
			.isEqualTo("gym_activity_read:SELECT,gym_class_list:SELECT,gym_command_exec:INSERT,gym_command_exec:SELECT,gym_command_exec:UPDATE");
		assertThat(text("""
				select string_agg(r.rolname,',') from pg_roles r where r.rolname like 'gym\\_%' and r.rolname<>'gym_deploy'
				  and has_table_privilege(r.oid,'app.class_templates','DELETE')""")).isEqualTo("gym_command_exec");
		assertThat(text("""
				select string_agg(a.attname,',' order by a.attname) from pg_attribute a where a.attrelid='app.center_settings'::regclass and a.attnum>0
				  and not a.attisdropped and has_column_privilege('gym_command_exec',a.attrelid,a.attnum,'UPDATE')"""))
			.isEqualTo("book_before_min,cancel_before_min,open_before_min,remind_before_min,wait_capacity");
		assertThat(text("""
				select string_agg(r||':'||has_schema_privilege(r,'private','CREATE')||':'||has_schema_privilege(r,'core','CREATE'),',')
				from unnest(array['gym_auth','gym_class_list','gym_activity_read','gym_command_accept','gym_command_exec','gym_result_read','gym_app']) r"""))
			.doesNotContain("true");
	}

	/** 함수를 거치지 않고 소유자 역할로 직접 읽어도 자기 센터만 보이고, 접수 없이는 아무 행도 바꾸지 못한다. */
	@Test
	void rowPoliciesLimitEachOwnerToItsScope() throws Exception {
		Gym gym = newGym("설정 정책");
		Gym far = newGym("설정 정책 밖");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "안");
		templateOk(far.admin(), far.center(), far.classType(), "밖");
		String settings = "select coalesce(string_agg(center_id::text,','),'') from app.center_settings";
		String forms = "select coalesce(string_agg(id::text,','),'') from app.class_templates";
		Admin manager = coach(c, "schedule_read", "class_manage");
		record Case(Admin who, String role, UUID chosen, String query, String rows) {
		}
		for (Case v : List.of(new Case(gym.admin(), "gym_class_list", null, settings, c.toString()),
				new Case(gym.admin(), "gym_class_list", far.center(), forms, form.toString()), new Case(manager, "gym_class_list", null, settings, ""),
				new Case(manager, "gym_class_list", null, forms, form.toString()),
				new Case(coach(c, "schedule_read"), "gym_class_list", null, forms, ""), new Case(app, "gym_class_list", null, settings, ""),
				new Case(app, "gym_class_list", c, settings, c.toString()), new Case(app, "gym_class_list", c, forms, form.toString()),
				new Case(gym.admin(), "gym_command_exec", null, forms, ""),
				new Case(gym.admin(), "gym_command_exec", null, "select count(center_id)::text from private.center_actions", "0"),
				new Case(gym.admin(), "gym_command_exec", null,
						"with x as (update app.center_settings set wait_capacity=9 returning 1) select count(*)::text from x", "0"),
				new Case(gym.admin(), "gym_command_exec", null,
						"with x as (delete from app.class_templates returning 1) select count(*)::text from x", "0"))) {
			try (Connection db = deployConnection()) {
				db.setAutoCommit(false);
				CenterBasicReadsIntegrationTest.as(db, v.who(), v.role(), v.chosen());
				assertThat(CenterBasicReadsIntegrationTest.read(db, v.query())).as(v.toString()).isEqualTo(v.rows());
				db.rollback();
			}
		}
	}

}
