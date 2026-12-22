package com.gymapp.center;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 센터 설정과 수업 템플릿(V34). 자격, 센터 상태, 값의 범위와 글자 수는 모두 DB가 한 거래로 정한다. */
@Service
public class CenterSettingsService {

	private final ActorTransactions transactions;

	private final Clock clock;

	private final ObjectMapper mapper;

	CenterSettingsService(ActorTransactions transactions, Clock clock, ObjectMapper mapper) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
	}

	JsonNode settings(DbActor actor, UUID center) {
		return read(actor, "select private.get_center_settings(?,?)::text", center);
	}

	JsonNode templates(DbActor actor, UUID center) {
		return read(actor, "select private.list_class_templates(?,?)::text", center);
	}

	UUID update(DbActor actor, UUID center, CenterSettingsController.SettingsBody body) {
		return command(actor, "update_center_settings", body.requestId(), center,
				Map.of("open_before_min", body.openBeforeMin(), "book_before_min", body.bookBeforeMin(), "cancel_before_min",
						body.cancelBeforeMin(), "remind_before_min", body.remindBeforeMin(), "wait_capacity",
						body.waitCapacity()));
	}

	/** template이 null이면 등록, 아니면 수정이다. 생략한 강사와 대기 정원은 X8의 원 입력처럼 null로 채운다. */
	UUID saveTemplate(DbActor actor, UUID center, UUID template, CenterSettingsController.ClassTemplateBody body) {
		Map<String, Object> args = new LinkedHashMap<>();
		if (template != null) {
			args.put("class_template_id", template);
		}
		args.put("name", body.name());
		args.put("class_type_id", body.classTypeId());
		args.put("title", body.title());
		args.put("description", body.description());
		args.put("instructor_name", body.instructorName());
		args.put("duration_minutes", body.durationMinutes());
		args.put("capacity", body.capacity());
		args.put("wait_capacity", body.waitCapacity());
		args.put("is_visible", body.isVisible());
		return command(actor, template == null ? "create_class_template" : "update_class_template", body.requestId(), center,
				args);
	}

	UUID deleteTemplate(DbActor actor, UUID center, UUID template, UUID request) {
		return command(actor, "delete_class_template", request, center, Map.of("class_template_id", template));
	}

	private UUID command(DbActor actor, String operation, UUID request, UUID center, Map<String, Object> arguments) {
		String json = this.mapper.writeValueAsString(arguments);
		return this.transactions.asActor(actor,
				jdbc -> jdbc.sql("select private.call_command(?,?,?,?,cast(? as jsonb))")
					.params(now(), operation, request, center, json).query(UUID.class).single());
	}

	private JsonNode read(DbActor actor, String sql, UUID center) {
		String json = this.transactions.asActor(actor,
				jdbc -> jdbc.sql(sql).params(now(), center).query(String.class).single());
		return this.mapper.readTree(json);
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

}
