package com.gymapp.center;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Repository;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * V4·V8 센터·신청·연결 끊기 진입 함수 호출(JdbcClient, 결정 D2 메모). 05~10·21·26 은 이 함수들로만 읽고 쓴다(gym_app 에 표 권한 없음).
 *
 * <p>조회도 JPA 를 쓰지 않는다: 05·06 문서가 조회마다 세션·권한(check_actor)과 결과를 한 문장·한 스냅샷으로 계산하고
 * 표에는 소유자별 열 권한과 RLS 만 두도록 요구하므로(05 2장 "조회는 한 읽기 문장 안에서 권한과 결과를 같은 스냅샷으로",
 * 06 배포 기준 3), Spring 접속 역할이 표를 직접 읽는 JPA 엔티티는 그 경계를 깬다. JPA 는 이 경계가 없는 업무가 생길 때 쓴다.
 *
 * <p>메서드 하나가 한 거래다. 거절은 DB 함수의 SQLSTATE(GA0xx)로 끝나 공통 처리기가 07 오류 코드로 바꾼다.
 * 조회 결과는 DB 의 snake_case 키를 07 의 camelCase 로 바꿔 돌려준다(열거값·불투명 문자열은 그대로).
 */
@Repository
public class CenterRepository {

	private final ActorTransactions tx;

	private final ObjectMapper objectMapper;

	public CenterRepository(ActorTransactions tx, ObjectMapper objectMapper) {
		this.tx = tx;
		this.objectMapper = objectMapper;
	}

	public JsonNode searchCenters(DbActor actor, Instant now, String query) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.search_centers(cast(:now as timestamptz), cast(:query as text))::text")
			.param("now", odt(now))
			.param("query", query)
			.query(String.class)
			.single()));
	}

	public JsonNode listMyCenters(DbActor actor, Instant now) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.list_my_centers(cast(:now as timestamptz))::text")
			.param("now", odt(now))
			.query(String.class)
			.single()));
	}

	public void reorderCenters(DbActor actor, Instant now, List<UUID> centerIds, UUID requestId) {
		this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.reorder_centers(cast(:now as timestamptz), cast(:ids as uuid[]), cast(:request as uuid))""")
			.param("now", odt(now))
			.param("ids", centerIds.stream().map(UUID::toString).toArray(String[]::new))
			.param("request", requestId)
			.query((rs, n) -> n)
			.single());
	}

	/** 11 preview_disconnect(V8): 등록 회원 본인의 예상 정리 결과. */
	public JsonNode previewDisconnect(DbActor actor, Instant now, UUID centerId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.preview_disconnect(cast(:now as timestamptz), cast(:center as uuid))::text")
			.param("now", odt(now))
			.param("center", centerId)
			.query(String.class)
			.single()));
	}

	public JsonNode listJoinRequests(DbActor actor, Instant now, UUID centerId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.list_join_requests(cast(:now as timestamptz), cast(:center as uuid))::text")
			.param("now", odt(now))
			.param("center", centerId)
			.query(String.class)
			.single()));
	}

	public JsonNode listLinkCandidates(DbActor actor, Instant now, UUID centerId, UUID joinRequestId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.list_link_candidates(cast(:now as timestamptz), cast(:center as uuid),
				  cast(:join as uuid))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("join", joinRequestId)
			.query(String.class)
			.single()));
	}

	/** X5 get_center_member(V9, 관리자). */
	public JsonNode getCenterMember(DbActor actor, Instant now, UUID centerId, UUID centerMemberId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.get_center_member(cast(:now as timestamptz), cast(:center as uuid),
				  cast(:member as uuid))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("member", centerMemberId)
			.query(String.class)
			.single()));
	}

	public UUID getApprovedLink(DbActor actor, Instant now, UUID centerId, UUID joinRequestId) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.get_approved_link(cast(:now as timestamptz), cast(:center as uuid), cast(:join as uuid))
				  as center_member_id""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("join", joinRequestId)
			.query((rs, n) -> rs.getObject("center_member_id", UUID.class))
			.optional()
			.orElse(null));
	}

	/**
	 * 실행 통로(05 2장): 신청·연결 변경 하나를 한 거래로 끝내고 결과 대상 id(삭제된 신청은 null)를 돌려준다.
	 * arguments 는 동작별 허용 키만 담는다(DB 의 command_arguments 가 다시 검사한다).
	 */
	public UUID command(DbActor actor, Instant now, String operation, UUID requestId, UUID centerId,
			Map<String, Object> arguments) {
		String args = this.objectMapper.writeValueAsString(arguments);
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.call_command(cast(:now as timestamptz), cast(:operation as text), cast(:request as uuid),
				  cast(:center as uuid), cast(:args as jsonb)) as ref""")
			.param("now", odt(now))
			.param("operation", operation)
			.param("request", requestId)
			.param("center", centerId)
			.param("args", args)
			.query((rs, n) -> rs.getObject("ref", UUID.class))
			.optional()
			.orElse(null));
	}

	private JsonNode json(String text) {
		return camel(this.objectMapper.readTree(text));
	}

	/** snake_case 키를 lowerCamelCase 로 바꾼다(07 1장 "응답 키를 camelCase 로"). 값은 그대로다. */
	JsonNode camel(JsonNode node) {
		if (node.isObject()) {
			ObjectNode out = this.objectMapper.createObjectNode();
			for (Map.Entry<String, JsonNode> e : node.properties()) {
				out.set(camelKey(e.getKey()), camel(e.getValue()));
			}
			return out;
		}
		if (node.isArray()) {
			ArrayNode out = this.objectMapper.createArrayNode();
			for (JsonNode e : node) {
				out.add(camel(e));
			}
			return out;
		}
		return node;
	}

	static String camelKey(String key) {
		StringBuilder b = new StringBuilder(key.length());
		boolean upper = false;
		for (char c : key.toCharArray()) {
			if (c == '_') {
				upper = true;
			}
			else {
				b.append(upper ? Character.toUpperCase(c) : c);
				upper = false;
			}
		}
		return b.toString();
	}

	private static OffsetDateTime odt(Instant instant) {
		return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

}
