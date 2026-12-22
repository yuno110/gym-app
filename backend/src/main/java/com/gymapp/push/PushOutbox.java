package com.gymapp.push;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 발송 작업자가 쓰는 DB 함수(V37). 한 호출이 짧은 거래 하나이며 업체를 기다리는 동안에는 연결을 잡지 않는다. */
@Repository
class PushOutbox {

	record Claim(int attempt, Instant leaseUntil) {
	}

	/** 준비 결과. outcome이 skipped면 나머지는 비어 있다. */
	record Prepared(String outcome, String token, String platform, UUID deviceId, UUID sessionId, OffsetDateTime registeredAt,
			Instant leaseUntil, Instant pushBefore) {
	}

	record Receipt(UUID outboxId, String ticket) {
	}

	private final JdbcClient jdbc;

	private final Clock clock;

	PushOutbox(JdbcClient jdbc, Clock clock) {
		this.jdbc = jdbc;
		this.clock = clock;
	}

	int close(boolean all, int limit) {
		return this.jdbc.sql("select private.close_push(?,?,?)").params(now(), all, limit).query(Integer.class).single();
	}

	List<UUID> due(int limit) {
		return this.jdbc.sql("select * from private.due_push(?,?)").params(now(), limit).query(UUID.class).list();
	}

	Optional<Claim> claim(UUID id, int leaseSeconds) {
		return this.jdbc.sql("select * from private.claim_push(?,?,?)").params(now(), id, leaseSeconds)
			.query((rs, n) -> new Claim(rs.getInt("attempt"), instant(rs, "leased_until"))).optional();
	}

	Optional<Prepared> prepare(UUID id, int attempt) {
		return this.jdbc.sql("select * from private.prepare_push(?,?,?)").params(now(), id, attempt)
			.query((rs, n) -> new Prepared(rs.getString("outcome"), rs.getString("token"), rs.getString("platform"),
					rs.getObject("device_id", UUID.class), rs.getObject("session_id", UUID.class),
					rs.getObject("registered_at", OffsetDateTime.class), instant(rs, "leased_until"), instant(rs, "push_before")))
			.optional();
	}

	int finish(UUID id, int attempt, String result, String code, Prepared target, String ticket) {
		return this.jdbc.sql("select private.finish_push(?,?,?,?,cast(? as text),?,?,?,cast(? as text))")
			.params(now(), id, attempt, result, code, target.deviceId(), target.sessionId(), target.registeredAt(), ticket)
			.query(Integer.class).single();
	}

	List<Receipt> claimReceipts(int limit) {
		return this.jdbc.sql("select * from private.claim_receipts(?,?)").params(now(), limit)
			.query((rs, n) -> new Receipt(rs.getObject("outbox_id", UUID.class), rs.getString("ticket"))).list();
	}

	int finishReceipt(Receipt receipt, String result, String code) {
		return this.jdbc.sql("select private.finish_receipt(?,?,?,?,cast(? as text))")
			.params(now(), receipt.outboxId(), receipt.ticket(), result, code).query(Integer.class).single();
	}

	private OffsetDateTime now() {
		return OffsetDateTime.ofInstant(this.clock.instant(), ZoneOffset.UTC);
	}

	private static Instant instant(ResultSet rs, String column) throws SQLException {
		OffsetDateTime at = rs.getObject(column, OffsetDateTime.class);
		return (at == null) ? null : at.toInstant();
	}

}
