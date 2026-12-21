package com.gymapp.command;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import org.springframework.stereotype.Repository;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;
import com.gymapp.common.db.JsonKeys;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** V9 private.get_command_result 호출(한 거래, 읽기만). */
@Repository
public class CommandResultRepository {

	private final ActorTransactions tx;

	private final ObjectMapper objectMapper;

	public CommandResultRepository(ActorTransactions tx, ObjectMapper objectMapper) {
		this.tx = tx;
		this.objectMapper = objectMapper;
	}

	public JsonNode query(DbActor actor, Instant now, String actorKind, String operation, UUID requestId, UUID centerId,
			JsonNode input) {
		String text = this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.get_command_result(cast(:now as timestamptz), cast(:kind as text), cast(:operation as text),
				  cast(:request as uuid), cast(:center as uuid), cast(:input as jsonb))::text""")
			.param("now", OffsetDateTime.ofInstant(now, ZoneOffset.UTC))
			.param("kind", actorKind)
			.param("operation", operation)
			.param("request", requestId)
			.param("center", centerId)
			.param("input", this.objectMapper.writeValueAsString(input))
			.query(String.class)
			.single());
		return JsonKeys.camel(this.objectMapper, this.objectMapper.readTree(text));
	}

}
