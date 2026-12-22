package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** V34 수업 템플릿의 목록(TM1), 등록(TM2), 수정(TM3), 삭제(TM4). */
class ClassTemplateIntegrationTest extends CenterSuspensionSupport {

	private static final String CREATE = "create_class_template";

	private static final String UPDATE = "update_class_template";

	private static final String DELETE = "delete_class_template";

	private Reply list(Admin who, UUID c) throws Exception {
		return call("GET", adminBase(c) + "/class-templates", who.token(), null);
	}

	private Reply send(Admin who, UUID c, String op, Map<String, Object> input) throws Exception {
		return business(who, c, op, input, UUID.randomUUID());
	}

	private static Map<String, Object> with(Map<String, Object> base, Object... pairs) {
		Map<String, Object> out = new LinkedHashMap<>(base);
		out.putAll(map(pairs));
		return out;
	}

	/** TM3 입력. */
	private static Map<String, Object> edit(UUID form, Map<String, Object> base, Object... pairs) {
		return with(with(base, pairs), "classTemplateId", form);
	}

	private JsonNode row(UUID form, String typeName, Map<String, Object> input) {
		return objectMapper.valueToTree(with(input, "classTemplateId", form, "classTypeName", typeName));
	}

	private static void invalid(Reply reply) {
		assertFailure(reply, 400, "INVALID_INPUT");
	}

	// ---------------------------------------------------------------- 목록과 값

	@Test
	void theListIsEmptyAtFirstAndSortedByNameThenId() throws Exception {
		Gym gym = newGym("템플릿 목록");
		Gym other = newGym("템플릿 목록 밖");
		UUID c = gym.center();
		assertThat(data(list(gym.admin(), c)).isArray()).isTrue();
		assertThat(data(list(gym.admin(), c)).size()).isZero();
		UUID yoga = newClassType(gym.admin(), c, "요가");
		templateOk(other.admin(), other.center(), other.classType(), "가");
		List<String> names = List.of("나", "가", "a", "B", "가", "가나", "🏋", "1", "가", "A");
		Map<UUID, JsonNode> made = new LinkedHashMap<>();
		for (int i = 0; i < names.size(); i++) {
			boolean first = i % 2 == 0;
			Map<String, Object> input = with(template(first ? gym.classType() : yoga, names.get(i)), "capacity", i + 1);
			UUID form = UUID.fromString(data(send(first ? gym.admin() : app, c, CREATE, input)).path("classTemplateId").asString());
			made.put(form, row(form, first ? "필라테스" : "요가", input));
		}
		// 이름은 코드 포인트 순서이고 같은 이름은 ID 순서다.
		List<JsonNode> expected = new ArrayList<>(made.values());
		expected.sort(java.util.Comparator.<JsonNode>comparingInt(v -> List.of("1", "A", "B", "a", "가", "가나", "나", "🏋")
			.indexOf(v.path("name").asString())).thenComparing(v -> v.path("classTemplateId").asString()));
		for (Admin who : List.of(gym.admin(), app, coach(c, "schedule_read", "class_manage"))) {
			assertThat(data(list(who, c)).valueStream().toList()).isEqualTo(expected);
		}
		assertThat(data(list(app, other.center())).size()).isOne();
	}

	@Test
	void everyValueIsKeptExactlyWithinTheLimits() throws Exception {
		Gym gym = newGym("템플릿 값");
		UUID c = gym.center();
		UUID yoga = newClassType(gym.admin(), c, "요가");
		Map<String, Object> base = template(gym.classType(), "처음");
		int max = Integer.MAX_VALUE;
		List<Map<String, Object>> good = List.of(
				with(base, "name", "가".repeat(100), "title", "나".repeat(100), "description", "다".repeat(2000), "instructorName", "라".repeat(50)),
				with(base, "name", "🏋".repeat(100), "title", "🧘".repeat(100), "description", "🏋".repeat(2000), "instructorName", "🧘".repeat(50)),
				with(base, "name", "  앞뒤 공백 ", "title", " <b>굵게</b> & \"따옴표\" ", "description", "", "instructorName", " 김 강사 "),
				with(base, "description", " \n\t ", "durationMinutes", 1, "capacity", 1, "waitCapacity", 0, "isVisible", false),
				with(base, "durationMinutes", 1440, "capacity", max, "waitCapacity", max),
				with(base, "instructorName", null, "waitCapacity", null, "classTypeId", yoga));
		UUID form = templateOk(gym.admin(), c, gym.classType(), "처음");
		for (Map<String, Object> input : good) {
			String type = input.get("classTypeId").equals(yoga) ? "요가" : "필라테스";
			UUID r = UUID.randomUUID();
			UUID fresh = UUID.fromString(data(business(gym.admin(), c, CREATE, input, r)).path("classTemplateId").asString());
			assertThat(find(data(list(app, c)), "classTemplateId", fresh)).isEqualTo(row(fresh, type, input));
			assertThat(data(x8(gym.admin().token(), CREATE, r, c, input)).path("result"))
				.isEqualTo(objectMapper.valueToTree(map("classTemplateId", fresh)));
			assertThat(data(send(app, c, UPDATE, edit(form, input)))).isEqualTo(objectMapper.valueToTree(map("classTemplateId", form)));
			assertThat(find(data(list(gym.admin(), c)), "classTemplateId", form)).isEqualTo(row(form, type, input));
		}
		// 강사와 대기 정원은 빼도 되고, 빈 강사는 null과 같은 요청이다. X8도 같은 결과를 찾는다.
		for (String op : List.of(CREATE, UPDATE)) {
			Map<String, Object> none = op.equals(CREATE) ? with(base, "waitCapacity", null, "instructorName", null)
					: edit(form, base, "waitCapacity", null, "instructorName", null);
			Map<String, Object> omitted = new LinkedHashMap<>(none);
			omitted.keySet().removeAll(List.of("waitCapacity", "instructorName"));
			UUID r = UUID.randomUUID();
			JsonNode made = data(business(gym.admin(), c, op, omitted, r));
			for (Map<String, Object> same : List.of(none, omitted, with(omitted, "instructorName", ""), with(none, "instructorName", " \t\u3000"))) {
				assertThat(data(business(gym.admin(), c, op, same, r))).isEqualTo(made);
				assertThat(data(x8(gym.admin().token(), op, r, c, same)).path("result")).isEqualTo(made);
			}
			UUID id = UUID.fromString(made.path("classTemplateId").asString());
			JsonNode shown = find(data(list(app, c)), "classTemplateId", id);
			assertThat(shown).isEqualTo(row(id, "필라테스", with(base, "waitCapacity", null, "instructorName", null)));
		}
		// 값이 그대로인 수정도 42처럼 성공하고 이력이 한 건 남는다.
		long before = count("select count(*) from private.center_actions where operation=? and target_id=?", UPDATE, form);
		JsonNode was = data(list(app, c));
		ok(send(gym.admin(), c, UPDATE, edit(form, base, "waitCapacity", null, "instructorName", null)));
		assertThat(data(list(app, c))).isEqualTo(was);
		assertThat(count("select count(*) from private.center_actions where operation=? and target_id=?", UPDATE, form)).isEqualTo(before + 1);
	}

	@Test
	void malformedInputIsRejectedWithoutAnyEffect() throws Exception {
		Gym gym = newGym("템플릿 입력");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "처음");
		Map<String, Object> base = template(gym.classType(), "이름");
		List<Map<String, Object>> shaped = new ArrayList<>();
		for (String key : List.of("name", "title")) {
			for (Object bad : new Object[] { null, "", " ", "\t\r\n", "\u3000\u00a0", 3, true, List.of("가"), "가\u0000나" }) {
				shaped.add(with(base, key, bad));
			}
		}
		for (Object bad : new Object[] { null, 3, true, List.of("가"), Map.of() }) {
			shaped.add(with(base, "description", bad));
			if (bad != null) {
				shaped.add(with(base, "instructorName", bad));
			}
		}
		for (Object bad : new Object[] { null, "", "x", 3, List.of() }) {
			shaped.add(with(base, "classTypeId", bad));
		}
		for (String key : List.of("durationMinutes", "capacity", "waitCapacity")) {
			for (Object bad : new Object[] { "5", 1.5, 5.25, true, List.of(5), -1, Integer.MAX_VALUE + 1L }) {
				shaped.add(with(base, key, bad));
			}
		}
		for (Object bad : new Object[] { null, 0 }) {
			shaped.add(with(base, "durationMinutes", bad));
			shaped.add(with(base, "capacity", bad));
		}
		shaped.add(with(base, "durationMinutes", 1441));
		for (Object bad : new Object[] { null, "true", 1, List.of() }) {
			shaped.add(with(base, "isVisible", bad));
		}
		for (String key : List.of("name", "classTypeId", "title", "description", "durationMinutes", "capacity", "isVisible")) {
			Map<String, Object> missing = with(base);
			missing.remove(key);
			shaped.add(missing);
		}
		for (String extra : List.of("reason", "centerId", "classTypeName", "expectedVersion", "startsAt")) {
			shaped.add(with(base, extra, WHY));
		}
		List<Map<String, Object>> tooLong = List.of(with(base, "name", "가".repeat(101)), with(base, "title", "🏋".repeat(101)),
				with(base, "description", "다".repeat(2001)), with(base, "instructorName", "🧘".repeat(51)));
		String before = everything();
		for (Admin actor : List.of(gym.admin(), app)) {
			for (Map<String, Object> input : shaped) {
				for (Map<String, Object> sent : List.of(input, edit(form, input))) {
					String op = sent == input ? CREATE : UPDATE;
					Reply reply = send(actor, c, op, sent);
					assertThat(reply.status()).as(op + sent).isEqualTo(400);
					invalid(reply);
					invalid(x8(actor.token(), op, UUID.randomUUID(), c, sent));
				}
			}
			for (Map<String, Object> input : tooLong) {
				invalid(send(actor, c, CREATE, input));
				invalid(send(actor, c, UPDATE, edit(form, input)));
				assertThat(data(x8(actor.token(), CREATE, UUID.randomUUID(), c, input)).path("state").asString()).isEqualTo("UNKNOWN");
			}
			invalid(call("PUT", adminBase(c) + "/class-templates/x", actor.token(), with(base, "requestId", UUID.randomUUID())));
			invalid(send(actor, c, DELETE, map("classTemplateId", form, "reason", WHY)));
			invalid(post(adminBase(c) + "/class-templates/" + form + "/delete", actor.token(), map()));
			invalid(post(adminBase(c) + "/class-templates", actor.token(), base));
			invalid(x8(actor.token(), DELETE, UUID.randomUUID(), c, map()));
			invalid(x8(actor.token(), DELETE, UUID.randomUUID(), c, map("classTemplateId", 3)));
			invalid(x8(actor.token(), UPDATE, UUID.randomUUID(), c, base));
			invalid(x8(actor.token(), CREATE, UUID.randomUUID(), c, edit(form, base)));
		}
		assertThat(everything()).isEqualTo(before);
	}

	// ---------------------------------------------------------------- 대상

	@Test
	void unknownForeignAndDeletedTargetsAreToldApartOnlyInsideTheCenter() throws Exception {
		Gym gym = newGym("템플릿 대상");
		Gym other = newGym("템플릿 대상 밖");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "남길 것");
		UUID gone = templateOk(gym.admin(), c, gym.classType(), "지울 것");
		UUID theirs = templateOk(other.admin(), other.center(), other.classType(), "남의 것");
		UUID theirsGone = templateOk(other.admin(), other.center(), other.classType(), "남의 지운 것");
		ok(send(other.admin(), other.center(), DELETE, map("classTemplateId", theirsGone)));
		UUID r = UUID.randomUUID();
		JsonNode done = data(business(gym.admin(), c, DELETE, map("classTemplateId", gone), r));
		assertThat(done).isEqualTo(objectMapper.valueToTree(map("classTemplateId", gone)));
		String before = everything();
		// 같은 요청은 첫 결과를, 새 요청은 이미 지웠다는 답을 받는다.
		assertThat(data(business(gym.admin(), c, DELETE, map("classTemplateId", gone), r))).isEqualTo(done);
		assertThat(data(x8(gym.admin().token(), DELETE, r, c, map("classTemplateId", gone))).path("result")).isEqualTo(done);
		Map<String, Object> base = template(gym.classType(), "이름");
		for (Admin actor : List.of(gym.admin(), app, coach(c, "schedule_read", "class_manage"))) {
			String still = everything();
			closed(send(actor, c, DELETE, map("classTemplateId", gone)));
			closed(send(actor, c, UPDATE, edit(gone, base)));
			for (UUID id : List.of(theirs, theirsGone, UUID.randomUUID())) {
				denied(send(actor, c, DELETE, map("classTemplateId", id)));
				denied(send(actor, c, UPDATE, edit(id, base)));
			}
			for (UUID kind : List.of(other.classType(), UUID.randomUUID())) {
				denied(send(actor, c, CREATE, with(base, "classTypeId", kind)));
				denied(send(actor, c, UPDATE, edit(form, base, "classTypeId", kind)));
			}
			assertThat(everything()).isEqualTo(still);
		}
		assertThat(before).isNotNull();
		assertThat(data(list(gym.admin(), c)).size()).isOne();
		assertThat(data(list(other.admin(), other.center())).size()).isOne();
		// 템플릿이 쓰는 종류는 행으로도 지울 수 없다. 종류의 이름 변경·삭제 호출은 없다.
		assertThat(org.assertj.core.api.Assertions.catchThrowableOfType(java.sql.SQLException.class,
				() -> sql("delete from app.class_types where id=?", gym.classType())).getSQLState()).isEqualTo("23503");
		for (String method : List.of("PUT", "PATCH", "DELETE")) {
			assertThat(call(method, adminBase(c) + "/class-types/" + gym.classType(), app.token(), map("name", "x")).status()).isEqualTo(403);
		}
		assertThat(call("DELETE", adminBase(c) + "/class-templates/" + form, app.token(), map("requestId", UUID.randomUUID())).status())
			.isEqualTo(403);
	}

	/** 템플릿으로 채워 개설한 수업은 템플릿을 고치거나 지워도 그대로다. */
	@Test
	void classesOpenedFromATemplateNeverChangeWithIt() throws Exception {
		Gym gym = newGym("템플릿 개설");
		UUID c = gym.center();
		UUID yoga = newClassType(gym.admin(), c, "요가");
		UUID form = templateOk(gym.admin(), c, gym.classType(), "아침반");
		ObjectNode t = (ObjectNode) data(list(gym.admin(), c)).get(0);
		Instant start = clock.base().plus(Duration.ofDays(2));
		Map<String, Object> body = map("classTypeId", t.path("classTypeId"), "title", t.path("title"), "description", t.path("description"),
				"instructorName", t.path("instructorName"), "startsAt", start.toString(), "endsAt",
				start.plus(Duration.ofMinutes(t.path("durationMinutes").asInt())).toString(), "capacity", t.path("capacity"), "isVisible",
				t.path("isVisible"), "waitCapacity", t.path("waitCapacity"));
		UUID lesson = UUID.fromString(data(send(gym.admin(), c, "create_class", body)).path("classId").asString());
		assertThat(text("select concat_ws('|',title,description,instructor_name,capacity,wait_capacity,ends_at-starts_at) from app.classes where id=?",
				lesson)).isEqualTo("저녁 필라테스|준비물 없음|김강사|8|3|00:50:00");
		Member m = registered(gym);
		String was = text("select to_jsonb(l)::text from app.classes l where id=?", lesson);
		JsonNode seen = data(detail(m.token(), lesson));
		ok(send(gym.admin(), c, UPDATE, edit(form, template(yoga, "바뀐 반"), "title", "바뀐 제목", "capacity", 1, "isVisible", false)));
		assertThat(text("select to_jsonb(l)::text from app.classes l where id=?", lesson)).isEqualTo(was);
		ok(send(gym.admin(), c, DELETE, map("classTemplateId", form)));
		assertThat(text("select to_jsonb(l)::text from app.classes l where id=?", lesson)).isEqualTo(was);
		assertThat(data(detail(m.token(), lesson))).isEqualTo(seen);
		assertThat(data(list(gym.admin(), c)).size()).isZero();
	}

	// ---------------------------------------------------------------- 권한·정지

	@Test
	void classManagersAndHigherUseTemplatesAndNobodyElse() throws Exception {
		Gym gym = newGym("템플릿 권한");
		Gym other = newGym("템플릿 권한 밖");
		UUID c = gym.center();
		Member m = registered(gym);
		UUID form = templateOk(app, c, gym.classType(), "앱 관리자가 만듦");
		Map<String, Object> base = template(gym.classType(), "권한 확인");
		Admin manager = coach(c, "schedule_read", "class_manage");
		String[] rest = ALL_PERMISSIONS.stream().filter(p -> !p.equals("class_manage")).toArray(String[]::new);
		for (Admin who : List.of(coach(c, rest), coach(c), other.admin(), coach(other.center(), ALL_PERMISSIONS.toArray(String[]::new)))) {
			String before = everything();
			denied(list(who, c));
			for (var v : Map.of(CREATE, base, UPDATE, edit(form, base), DELETE, map("classTemplateId", form)).entrySet()) {
				denied(send(who, c, v.getKey(), v.getValue()));
				denied(x8(who.token(), v.getKey(), UUID.randomUUID(), c, v.getValue()));
			}
			assertThat(everything()).isEqualTo(before);
		}
		for (String token : new String[] { m.token(), null }) {
			int status = token == null ? 401 : 403;
			assertThat(call("GET", adminBase(c) + "/class-templates", token, null).status()).isEqualTo(status);
			assertThat(post(adminBase(c) + "/class-templates", token, base).status()).isEqualTo(status);
			assertThat(call("PUT", adminBase(c) + "/class-templates/" + form, token, base).status()).isEqualTo(status);
			assertThat(post(adminBase(c) + "/class-templates/" + form + "/delete", token, base).status()).isEqualTo(status);
		}
		denied(list(app, UUID.randomUUID()));

		// 코치가 등록·수정·삭제하고, 앱 관리자가 만든 것도 고친다. 응답에는 처리자가 없다.
		UUID r = UUID.randomUUID();
		JsonNode mine = data(business(manager, c, CREATE, base, r));
		ok(send(manager, c, UPDATE, edit(form, base, "name", "코치가 고침")));
		assertThat(data(x8(manager.token(), CREATE, r, c, base)).path("result")).isEqualTo(mine);
		assertThat(list(manager, c).raw().body()).doesNotContain(app.accountId().toString(), manager.accountId().toString(), "actor", "app_admin");

		// 정지 중에는 보기와 재전송만 되고 앱 관리자는 계속 쓴다.
		ok(suspend(c, 1));
		assertThat(data(list(manager, c)).size()).isEqualTo(2);
		for (Admin who : List.of(gym.admin(), manager)) {
			closed(send(who, c, CREATE, base));
			closed(send(who, c, UPDATE, edit(form, base)));
			closed(send(who, c, DELETE, map("classTemplateId", form)));
		}
		assertThat(data(business(manager, c, CREATE, base, r))).isEqualTo(mine);
		ok(send(app, c, UPDATE, edit(form, base)));
		ok(send(app, c, DELETE, map("classTemplateId", form)));

		// 권한과 자격을 잃으면 결과 확인까지 바로 닫힌다.
		sql("update private.admin_memberships set permissions='{schedule_read}' where account_id=?", manager.accountId());
		denied(list(manager, c));
		denied(business(manager, c, CREATE, base, r));
		denied(x8(manager.token(), CREATE, r, c, base));
		revokeAdmin(c, manager.adminId());
		assertThat(list(manager, c).status()).isBetween(401, 403);
	}

	// ---------------------------------------------------------------- 재전송·실패·이력

	@Test
	void theSameKeyKeepsOneResultAndDifferentContentConflicts() throws Exception {
		Gym gym = newGym("템플릿 재전송");
		UUID c = gym.center();
		for (Admin actor : List.of(gym.admin(), app)) {
			UUID form = templateOk(actor, c, gym.classType(), "대상");
			UUID spare = templateOk(actor, c, gym.classType(), "다른 대상");
			Map<String, Object> base = template(gym.classType(), "이름");
			for (var v : List.of(Map.entry(CREATE, base), Map.entry(UPDATE, edit(form, base)), Map.entry(DELETE, map("classTemplateId", form)))) {
				String op = v.getKey();
				Map<String, Object> input = v.getValue();
				UUID r = UUID.randomUUID();
				assertThat(data(x8(actor.token(), op, r, c, input)).path("state").asString()).isEqualTo("UNKNOWN");
				JsonNode made = data(business(actor, c, op, input, r));
				String before = everything();
				assertThat(data(business(actor, c, op, input, r))).isEqualTo(made);
				assertThat(data(x8(actor.token(), op, r, c, input)).path("result")).isEqualTo(made);
				List<Map<String, Object>> different = new ArrayList<>();
				if (!op.equals(CREATE)) {
					different.add(with(input, "classTemplateId", spare));
				}
				if (!op.equals(DELETE)) {
					different.addAll(List.of(with(input, "name", "이름 "), with(input, "title", "x"), with(input, "description", ""),
							with(input, "instructorName", null), with(input, "durationMinutes", 51), with(input, "capacity", 9),
							with(input, "waitCapacity", null), with(input, "isVisible", false), with(input, "classTypeId", UUID.randomUUID())));
				}
				for (Map<String, Object> other : different) {
					assertFailure(business(actor, c, op, other, r), 409, "REQUEST_CONFLICT");
					assertFailure(x8(actor.token(), op, r, c, other), 409, "REQUEST_CONFLICT");
				}
				assertThat(everything()).isEqualTo(before);
			}
		}
	}

	/** 결과를 적다가 실패하면 템플릿과 이력도 되돌린다. 서버 기록에 P0001(시험용 템플릿 실패)이 남는 것이 정상이다. */
	@Test
	void aFailureWhileRecordingLeavesNothing() throws Exception {
		Gym gym = newGym("템플릿 롤백");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "그대로");
		Map<String, Object> base = template(gym.classType(), "실패");
		UUID r = UUID.randomUUID();
		var all = List.of(Map.entry(CREATE, base), Map.entry(UPDATE, edit(form, base)), Map.entry(DELETE, map("classTemplateId", form)));
		String before = everything();
		sql("create function public.template_fail() returns trigger language plpgsql as $$ begin raise exception '시험용 템플릿 실패'; end $$");
		try {
			sql("create trigger template_fail before insert on app.command_results for each row when (new.request_id='" + r
					+ "') execute function public.template_fail()");
			for (Admin actor : List.of(gym.admin(), app)) {
				for (var v : all) {
					assertFailure(business(actor, c, v.getKey(), v.getValue(), r), 500, "INTERNAL_ERROR");
				}
			}
		}
		finally {
			sql("drop function public.template_fail() cascade");
		}
		assertThat(everything()).isEqualTo(before);
		for (var v : all) {
			ok(business(gym.admin(), c, v.getKey(), v.getValue(), r));
		}
	}

	@Test
	void historyNamesOnlyLivingTemplatesAndOnlyForClassManagers() throws Exception {
		Gym gym = newGym("템플릿 이력");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "옛 이름");
		ok(send(app, c, UPDATE, edit(form, template(gym.classType(), "새 이름"))));
		UUID gone = templateOk(app, c, gym.classType(), "사라질 이름");
		ok(send(gym.admin(), c, DELETE, map("classTemplateId", gone)));
		Map<Admin, Boolean> viewers = new LinkedHashMap<>();
		viewers.put(app, true);
		viewers.put(gym.admin(), true);
		viewers.put(coach(c, "history_read", "member_read", "pass_read", "schedule_read", "class_manage"), true);
		viewers.put(coach(c, "history_read", "member_read", "pass_read", "schedule_read"), false);
		for (var v : viewers.entrySet()) {
			for (String op : List.of(CREATE, UPDATE, DELETE)) {
				Reply reply = call("GET", adminBase(c) + "/activities?operation=" + op + "&fromDate=" + today() + "&untilDate=" + today().plusDays(1),
						v.getKey().token(), null);
				assertThat(data(reply).size()).isEqualTo(op.equals(CREATE) ? 2 : 1);
				assertThat(reply.raw().body()).doesNotContain("사라질 이름", "옛 이름", gone.toString(), app.accountId().toString(), "reason");
				int named = 0;
				for (JsonNode row : data(reply)) {
					assertThat(row.path("targetType").asString()).isEqualTo("classTemplate");
					assertThat(data(call("GET", adminBase(c) + "/activities/" + row.path("eventId").asString(), v.getKey().token(), null)))
						.isEqualTo(row);
					assertThat(row.has("targetId")).isEqualTo(row.has("targetLabel"));
					if (row.has("targetId")) {
						named++;
						assertThat(row.path("targetId").asString()).isEqualTo(form.toString());
						assertThat(row.path("targetLabel").asString()).isEqualTo("새 이름");
					}
				}
				assertThat(named).isEqualTo(v.getValue() && !op.equals(DELETE) ? 1 : 0);
			}
		}
	}

}
