package com.gymapp.notice;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 공지 조회와 게시(V33), 수정과 삭제(V38). 자격, 센터 상태, 글자 수, 알림 받을 회원은 모두 DB가 한 거래로 정한다. */
@Service
public class NoticeService {

	private final ActorTransactions transactions;

	private final Clock clock;

	private final ObjectMapper mapper;

	NoticeService(ActorTransactions transactions, Clock clock, ObjectMapper mapper) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
	}

	JsonNode list(DbActor actor, UUID center) {
		return read(actor, "select private.list_announcements(?,?)::text", now(), center);
	}

	JsonNode get(DbActor actor, UUID center, UUID announcement) {
		return read(actor, "select private.get_announcement(?,?,?)::text", now(), center, announcement);
	}

	JsonNode listForCenter(DbActor actor, UUID center) {
		return read(actor, "select private.list_center_announcements(?,?)::text", now(), center);
	}

	JsonNode getForCenter(DbActor actor, UUID center, UUID announcement) {
		return read(actor, "select private.get_center_announcement(?,?,?)::text", now(), center, announcement);
	}

	UUID publish(DbActor actor, UUID center, NoticeController.AnnouncementBody body) {
		return command(actor, "publish_announcement", body.requestId(), center,
				Map.of("title", body.title(), "body", body.body(), "is_pinned", body.isPinned()));
	}

	UUID update(DbActor actor, UUID center, UUID announcement, NoticeController.AnnouncementBody body) {
		return command(actor, "update_announcement", body.requestId(), center, Map.of("announcement_id", announcement, "title",
				body.title(), "body", body.body(), "is_pinned", body.isPinned()));
	}

	UUID delete(DbActor actor, UUID center, UUID announcement, UUID request) {
		return command(actor, "delete_announcement", request, center, Map.of("announcement_id", announcement));
	}

	private UUID command(DbActor actor, String operation, UUID request, UUID center, Map<String, Object> arguments) {
		String json = this.mapper.writeValueAsString(arguments);
		return this.transactions.asActor(actor, jdbc -> jdbc.sql("select private.call_command(?,?,?,?,cast(? as jsonb))")
			.params(now(), operation, request, center, json).query(UUID.class).single());
	}

	private JsonNode read(DbActor actor, String sql, Object... params) {
		String json = this.transactions.asActor(actor, jdbc -> jdbc.sql(sql).params(params).query(String.class).single());
		return this.mapper.readTree(json);
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

}
