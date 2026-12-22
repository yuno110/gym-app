package com.gymapp.center;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.auth.TokenService;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 앱 관리자의 센터 상세·생성·기본 정보 수정(V24)과 정지·복구(V25), 그 X8. 자격·입력·중복은 DB가 판정하고 새 센터의 ID도 DB가 만든다. */
@Service
public class PlatformCenterService {

	static final String CREATE = "create_center";

	static final String EDIT = "edit_center";

	static final String SUSPEND = "suspend_center";

	static final String RESUME = "resume_center";

	private static final Set<String> OPERATIONS = Set.of(CREATE, EDIT, SUSPEND, RESUME);

	private static final List<String> INTEGERS = List.of("openBeforeMin", "bookBeforeMin", "cancelBeforeMin",
			"remindBeforeMin", "waitCapacity", "expectedStatusVersion");

	private final ActorTransactions transactions;

	private final Clock clock;

	private final ObjectMapper mapper;

	PlatformCenterService(ActorTransactions transactions, Clock clock, ObjectMapper mapper) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
	}

	public static boolean handles(String operation) {
		return OPERATIONS.contains(operation);
	}

	JsonNode get(DbActor actor, UUID center) {
		String json = this.transactions.asActor(actor, jdbc -> jdbc.sql("select private.platform_center(?,?)::text")
			.params(now(), center).query(String.class).single());
		return this.mapper.readTree(json);
	}

	UUID change(DbActor actor, String operation, UUID center, UUID requestId, Object fields) {
		String input = input(this.mapper.valueToTree(fields));
		return this.transactions.asActor(actor, jdbc -> jdbc
			.sql("select private.center_command(?,?,?,?,cast(? as jsonb))")
			.params(now(), operation, center, requestId, input).query(UUID.class).single());
	}

	public JsonNode result(AuthPrincipal principal, String operation, UUID requestId, UUID center, JsonNode fields) {
		if (!TokenService.AUDIENCE_ADMIN.equals(principal.audience())) {
			throw new ApiException(ErrorCode.ACCESS_DENIED);
		}
		String input = input(fields);
		String json = this.transactions.asActor(principal.actor(), jdbc -> jdbc
			.sql("select private.center_result(?,?,?,?,cast(? as jsonb))::text")
			.params(now(), operation, center, requestId, input).query(String.class).single());
		return this.mapper.readTree(json);
	}

	/** 소수 표기는 jsonb로 바꾸면 정수와 구별되지 않을 수 있어 원 JSON 형식을 여기서 본다. 나머지 규칙은 DB가 검사한다. */
	private String input(JsonNode fields) {
		if (fields == null || !fields.isObject()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		for (String key : INTEGERS) {
			if (fields.has(key) && !fields.get(key).isIntegralNumber()) {
				throw new ApiException(ErrorCode.INVALID_INPUT);
			}
		}
		return this.mapper.writeValueAsString(fields);
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

}
