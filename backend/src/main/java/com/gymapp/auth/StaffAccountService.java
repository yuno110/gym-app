package com.gymapp.auth;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** 센터 직원 계정. 임시값은 새로 커밋된 발급 응답에서만 메모리에 합친다. */
@Service
public class StaffAccountService {

	private static final Set<String> INPUT_KEYS = Set.of("loginId", "accountId", "expectedVersion", "permissions",
			"reason");

	enum Change {
		ISSUE_HEAD(true), RESET_HEAD(true), ISSUE_COACH(true), REPLACE_COACH_PERMISSIONS(false),
		RESET_COACH(true), DEACTIVATE_COACH(false), REACTIVATE_COACH(true);

		final boolean temporary;

		Change(boolean temporary) {
			this.temporary = temporary;
		}

		String operation() {
			return name().toLowerCase(java.util.Locale.ROOT);
		}
	}

	public static boolean handles(String operation) {
		for (Change change : Change.values()) {
			if (change.operation().equals(operation)) return true;
		}
		return false;
	}

	private final ActorTransactions transactions;
	private final Clock clock;
	private final ObjectMapper mapper;
	private final PasswordEncoder encoder;

	StaffAccountService(ActorTransactions transactions, Clock clock, ObjectMapper mapper, PasswordEncoder encoder) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
		this.encoder = encoder;
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

	JsonNode read(DbActor actor, String scope, UUID center, UUID account) {
		String json = this.transactions.asActor(actor, jdbc -> jdbc.sql("select private.staff_read(?,?,?,?)::text")
			.params(now(), scope, center, account).query(String.class).single());
		return this.mapper.readTree(json);
	}

	private String input(JsonNode args) {
		if (!(args instanceof ObjectNode fields) || !INPUT_KEYS.containsAll(fields.propertyNames())) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		if (fields.has("expectedVersion") && !fields.path("expectedVersion").isIntegralNumber()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		if (fields.has("permissions")) {
			JsonNode permissions = fields.path("permissions");
			if (!permissions.isArray() || permissions.size() > 12) throw new ApiException(ErrorCode.INVALID_INPUT);
			for (JsonNode item : permissions) {
				if (!item.isString() || !item.asString().matches("[a-z_]{1,32}")) {
					throw new ApiException(ErrorCode.INVALID_INPUT);
				}
			}
		}
		if (fields.has("loginId")) {
			JsonNode id = fields.get("loginId");
			String normalized = id.isString() ? AdminAuthService.normalize(id.asString()) : null;
			if (normalized == null) throw new ApiException(ErrorCode.INVALID_INPUT);
			fields = fields.deepCopy().put("loginId", normalized);
		}
		return this.mapper.writeValueAsString(fields);
	}

	public JsonNode result(AuthPrincipal principal, String operation, UUID requestId, UUID center, JsonNode args) {
		if (!TokenService.AUDIENCE_ADMIN.equals(principal.audience())) throw new ApiException(ErrorCode.ACCESS_DENIED);
		String original = input(args);
		String json = this.transactions.asActor(principal.actor(), jdbc -> jdbc
			.sql("select private.staff_result(?,?,?,?,cast(? as jsonb))::text")
			.params(now(), operation, center, requestId, original).query(String.class).single());
		return this.mapper.readTree(json);
	}

	private record Receipt(UUID account, boolean issued) {}

	JsonNode change(DbActor actor, Change change, UUID center, Map<String, ?> arguments, UUID requestId) {
		String original = input(this.mapper.valueToTree(arguments));
		String temporary = change.temporary ? TemporaryPassword.generate() : null;
		String hash = temporary == null ? null : this.encoder.encode(temporary);
		OffsetDateTime t = now();
		Receipt receipt = this.transactions.asActor(actor, jdbc -> jdbc
			.sql("select * from private.staff_command(?,?,?,?,cast(? as jsonb),?)")
			.params(t, change.operation(), center, requestId, original, hash)
			.query((rs, n) -> new Receipt(rs.getObject(1, UUID.class), rs.getBoolean(2))).single());
		ObjectNode result = this.mapper.createObjectNode().put("accountId", receipt.account().toString());
		if (receipt.issued()) {
			result.put("temporaryPassword", temporary);
			result.put("temporaryUntil", t.plusHours(24).toInstant().toString());
		}
		return result;
	}
}
