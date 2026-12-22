package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import tools.jackson.databind.JsonNode;

/** V34 설정·템플릿 변경과 수업 개설·정지의 경합. */
class SettingsTemplateConcurrencyIntegrationTest extends CenterSuspensionSupport {

	private static final String SET = "update_center_settings";

	private static final String UPDATE = "update_class_template";

	private static final String DELETE = "delete_class_template";

	/** 다섯 값이 모두 n에서 나와 섞이면 바로 드러난다. */
	private static Map<String, Object> five(int n) {
		return map("openBeforeMin", 1000 * n, "bookBeforeMin", 10 * n, "cancelBeforeMin", 20 * n, "remindBeforeMin", 30 * n, "waitCapacity", n);
	}

	private static String copied(UUID lesson) throws Exception {
		return text("""
				select concat_ws(',',extract(epoch from starts_at-opens_at)::int/60,extract(epoch from starts_at-booking_closes_at)::int/60,
				  extract(epoch from starts_at-cancel_closes_at)::int/60,extract(epoch from starts_at-remind_at)::int/60,wait_capacity)
				from app.classes where id=?""", lesson);
	}

	private static String expected(int n) {
		return five(n).values().stream().map(String::valueOf).reduce((a, b) -> a + "," + b).orElseThrow();
	}

	private Call opening(Gym gym) {
		Instant start = clock.base().plus(Duration.ofDays(3));
		return () -> createClass(gym.admin(), gym.center(), lessonBody(gym.classType(), "경합 수업", start, start.plusSeconds(3000), 1, null, true));
	}

	@ParameterizedTest
	@ValueSource(booleans = { true, false })
	void aClassOpenedAroundASettingsChangeTakesExactlyOneSetOfValues(boolean settingsFirst) throws Exception {
		Gym gym = newGym("설정 개설");
		UUID c = gym.center();
		ok(business(gym.admin(), c, SET, five(1), UUID.randomUUID()));
		Call change = () -> business(app, c, SET, five(2), UUID.randomUUID());
		List<Reply> replies = settingsFirst ? inOrder(c, change, opening(gym)) : inOrder(c, opening(gym), change);
		ok(replies.get(settingsFirst ? 0 : 1));
		UUID lesson = UUID.fromString(data(replies.get(settingsFirst ? 1 : 0)).path("classId").asString());
		assertThat(copied(lesson)).isEqualTo(expected(settingsFirst ? 2 : 1));
	}

	/** 두 저장이 겹치면 나중 저장의 다섯 값이 통째로 남는다(D-10). 같은 값이 되어 버린 저장은 입력 오류다. */
	@Test
	void theLaterOfTwoSettingsWinsAsAWhole() throws Exception {
		Gym gym = newGym("설정 둘");
		UUID c = gym.center();
		inOrder(c, () -> business(gym.admin(), c, SET, five(1), UUID.randomUUID()), () -> business(app, c, SET, five(2), UUID.randomUUID()))
			.forEach(CenterSuspensionSupport::data);
		assertThat(data(call("GET", adminBase(c) + "/settings", app.token(), null))).isEqualTo(objectMapper.valueToTree(five(2)));
		List<Reply> same = inOrder(c, () -> business(gym.admin(), c, SET, five(3), UUID.randomUUID()),
				() -> business(app, c, SET, five(3), UUID.randomUUID()));
		ok(same.get(0));
		assertFailure(same.get(1), 400, "INVALID_INPUT");
	}

	@ParameterizedTest
	@CsvSource({ "true", "false" })
	void updatingAndDeletingTheSameTemplateAreSerialized(boolean deleteFirst) throws Exception {
		Gym gym = newGym("템플릿 경합");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "하나");
		Map<String, Object> input = template(gym.classType(), "고침");
		input.put("classTemplateId", form);
		Call delete = () -> business(gym.admin(), c, DELETE, map("classTemplateId", form), UUID.randomUUID());
		Call update = () -> business(app, c, UPDATE, input, UUID.randomUUID());
		List<Reply> replies = deleteFirst ? inOrder(c, delete, update) : inOrder(c, update, delete);
		ok(replies.get(0));
		if (deleteFirst) {
			closed(replies.get(1));
		}
		else {
			ok(replies.get(1));
		}
		assertThat(count("select count(*) from app.class_templates where center_id=?", c)).isZero();
		// 동시에 두 번 지우면 하나만 성공한다.
		UUID again = templateOk(gym.admin(), c, gym.classType(), "둘");
		Call twice = () -> business(gym.admin(), c, DELETE, map("classTemplateId", again), UUID.randomUUID());
		List<Reply> both = inOrder(c, twice, twice);
		ok(both.get(0));
		closed(both.get(1));
	}

	@Test
	void theLaterOfTwoTemplateEditsWinsAsAWhole() throws Exception {
		Gym gym = newGym("템플릿 둘");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "처음");
		Map<String, Object> first = template(gym.classType(), "먼저");
		first.putAll(map("classTemplateId", form, "title", "먼저 제목", "capacity", 1));
		Map<String, Object> second = template(gym.classType(), "나중");
		second.putAll(map("classTemplateId", form, "title", "나중 제목", "capacity", 2, "instructorName", null));
		inOrder(c, () -> business(gym.admin(), c, UPDATE, first, UUID.randomUUID()), () -> business(app, c, UPDATE, second, UUID.randomUUID()))
			.forEach(CenterSuspensionSupport::data);
		JsonNode row = data(call("GET", adminBase(c) + "/class-templates", app.token(), null)).get(0);
		second.put("classTypeName", "필라테스");
		assertThat(row).isEqualTo(objectMapper.valueToTree(second));
	}

	@ParameterizedTest
	@CsvSource({ "update_center_settings,true", "update_center_settings,false", "create_class_template,true", "create_class_template,false",
			"update_class_template,true", "update_class_template,false", "delete_class_template,true", "delete_class_template,false" })
	void staffChangesAndASuspensionAreSerialized(String op, boolean suspendFirst) throws Exception {
		Gym gym = newGym("정지 경합");
		UUID c = gym.center();
		UUID form = templateOk(gym.admin(), c, gym.classType(), "하나");
		Map<String, Object> edited = template(gym.classType(), "고침");
		edited.put("classTemplateId", form);
		Map<String, Object> input = switch (op) {
			case SET -> five(1);
			case UPDATE -> edited;
			case DELETE -> map("classTemplateId", form);
			default -> template(gym.classType(), "새것");
		};
		String state = "select (select to_jsonb(s)::text from app.center_settings s where center_id=?)||(select coalesce(string_agg(to_jsonb(f)::text,'|' "
				+ "order by id),'') from app.class_templates f where center_id=?)";
		String before = text(state, c, c);
		Call change = () -> business(gym.admin(), c, op, input, UUID.randomUUID());
		Call stop = () -> suspend(c, 1);
		List<Reply> replies = suspendFirst ? inOrder(c, stop, change) : inOrder(c, change, stop);
		ok(replies.get(0));
		if (suspendFirst) {
			closed(replies.get(1));
			assertThat(text(state, c, c)).isEqualTo(before);
		}
		else {
			ok(replies.get(1));
			assertThat(text(state, c, c)).isNotEqualTo(before);
		}
	}

	@Test
	void theSameRequestSentTogetherRunsOnce() throws Exception {
		Gym gym = newGym("템플릿 중복");
		UUID c = gym.center();
		UUID r = UUID.randomUUID();
		for (String op : List.of("create_class_template", SET)) {
			Map<String, Object> input = op.equals(SET) ? five(2) : template(gym.classType(), "한 번");
			List<Reply> replies = concurrently(4, i -> () -> business(gym.admin(), c, op, input, r));
			replies.forEach(reply -> assertThat(data(reply)).isEqualTo(data(replies.getFirst())));
			assertThat(count("select count(*) from private.center_actions where center_id=? and operation=?", c, op)).isOne();
		}
		assertThat(count("select count(*) from app.class_templates where center_id=?", c)).isOne();
	}

	/** 순서 없이 겹친다. 교착과 시간 초과(5xx)가 없고, 개설된 수업은 늘 한 벌의 설정만 갖는다. */
	@Test
	void mixedCallsNeitherDeadlockNorMixValues() throws Exception {
		for (int round = 0; round < rounds(8); round++) {
			Gym gym = newGym("설정 혼합");
			UUID c = gym.center();
			ok(business(gym.admin(), c, SET, five(1), UUID.randomUUID()));
			UUID form = templateOk(gym.admin(), c, gym.classType(), "하나");
			Map<String, Object> input = template(gym.classType(), "고침");
			input.put("classTemplateId", form);
			List<Call> calls = new ArrayList<>(List.of(opening(gym), opening(gym), opening(gym),
					() -> business(gym.admin(), c, SET, five(2), UUID.randomUUID()), () -> business(app, c, SET, five(3), UUID.randomUUID()),
					() -> business(app, c, UPDATE, input, UUID.randomUUID()),
					() -> business(gym.admin(), c, DELETE, map("classTemplateId", form), UUID.randomUUID()),
					() -> business(app, c, "create_class_template", template(gym.classType(), "새것"), UUID.randomUUID())));
			Collections.shuffle(calls, new Random(round));
			for (Reply reply : concurrently(calls.size(), calls::get)) {
				// 삭제가 먼저면 수정만 409다.
				assertThat(reply.status()).as(String.valueOf(reply.body())).isIn(200, 409);
				if (reply.status() == 409) {
					closed(reply);
				}
			}
			List<String> sets = List.of(expected(1), expected(2), expected(3));
			for (String id : text("select string_agg(id::text,',') from app.classes where center_id=?", c).split(",")) {
				assertThat(copied(UUID.fromString(id))).isIn(sets);
			}
			assertThat(count("select count(*) from app.classes where center_id=?", c)).isEqualTo(3);
			assertThat(count("select count(*) from app.class_templates where center_id=? and name='새것'", c)).isOne();
			assertThat(count("select count(*) from app.class_templates where center_id=?", c)).isOne();
		}
	}

}
