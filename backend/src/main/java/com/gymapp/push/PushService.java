package com.gymapp.push;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;
import com.gymapp.common.db.JsonKeys;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** 회원이 부르는 푸시 업무. 자격과 표시할 수 있는지는 모두 DB가 한 거래로 판정한다. */
@Service
class PushService {

	private final ActorTransactions transactions;

	private final PushReference references;

	private final ObjectMapper mapper;

	private final Clock clock;

	PushService(ActorTransactions transactions, PushReference references, ObjectMapper mapper, Clock clock) {
		this.transactions = transactions;
		this.references = references;
		this.mapper = mapper;
		this.clock = clock;
	}

	void setPreferences(DbActor actor, JsonNode pushEnabled, JsonNode items, UUID requestId) {
		ObjectNode input = this.mapper.createObjectNode();
		if (pushEnabled != null) {
			input.set("push_enabled", pushEnabled);
		}
		if (items != null) {
			input.set("items", items);
		}
		this.transactions.asActor(actor, jdbc -> jdbc.sql("select private.set_push_preferences(?,cast(? as jsonb),?)")
			.params(at(this.clock.instant()), this.mapper.writeValueAsString(input), requestId).query((rs, n) -> n).single());
	}

	/** 우리가 만들지 않은 참조도 DB까지 가서 로그인과 가입 상태를 먼저 확인한다. 이유에 따라 답이 달라지지 않는다. */
	JsonNode read(DbActor actor, String reference, UUID device) {
		UUID none = new UUID(0, 0);
		PushReference.Target target = this.references.open(reference)
			.orElse(new PushReference.Target(none, none, none, Instant.EPOCH, Instant.EPOCH));
		return deliveries(actor, "select private.read_push(?,?,?,?,?,?,?)::text", target.outboxId(), target.deviceId(),
				target.sessionId(), at(target.registeredAt()), at(target.expiresAt()), device);
	}

	JsonNode resume(DbActor actor, UUID device) {
		return deliveries(actor, "select private.resume_push(?,?)::text", device);
	}

	private JsonNode deliveries(DbActor actor, String sql, Object... args) {
		String json = this.transactions.asActor(actor, jdbc -> jdbc.sql(sql).param(at(this.clock.instant())).params(args)
			.query(String.class).single());
		return JsonKeys.camel(this.mapper, this.mapper.readTree(json));
	}

	private static OffsetDateTime at(Instant instant) {
		return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

}
