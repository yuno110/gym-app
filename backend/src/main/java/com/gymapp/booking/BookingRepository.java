package com.gymapp.booking;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Repository;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;
import com.gymapp.common.db.JsonKeys;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * V5 수업·예약·수강권 진입 함수 호출(JdbcClient, 결정 D2 메모). 12~19 는 이 함수들로만 읽고 쓴다(gym_app 에 표 권한 없음).
 * 메서드 하나가 한 거래다. 거절은 DB 함수의 SQLSTATE(GA0xx)로 끝나 공통 처리기가 07 오류 코드로 바꾼다.
 */
@Repository
public class BookingRepository {

	private final ActorTransactions tx;

	private final ObjectMapper objectMapper;

	public BookingRepository(ActorTransactions tx, ObjectMapper objectMapper) {
		this.tx = tx;
		this.objectMapper = objectMapper;
	}

	public JsonNode listClasses(DbActor actor, Instant now, UUID centerId, LocalDate day) {
		return json(this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.list_classes(cast(:now as timestamptz), cast(:center as uuid), cast(:day as date))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("day", day)
			.query(String.class)
			.single()));
	}

	public JsonNode getClassOptions(DbActor actor, Instant now, UUID classId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.get_class_options(cast(:now as timestamptz), cast(:class as uuid))::text")
			.param("now", odt(now))
			.param("class", classId)
			.query(String.class)
			.single()));
	}

	public JsonNode listMyBookings(DbActor actor, Instant now, UUID centerId, LocalDate from, LocalDate until) {
		return json(this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.list_my_bookings(cast(:now as timestamptz), cast(:center as uuid), cast(:from as date),
				  cast(:until as date))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("from", from)
			.param("until", until)
			.query(String.class)
			.single()));
	}

	/** 15 get_calendar(V9). */
	public JsonNode getCalendar(DbActor actor, Instant now, UUID centerId, LocalDate from, LocalDate until) {
		return json(this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.get_calendar(cast(:now as timestamptz), cast(:center as uuid), cast(:from as date),
				  cast(:until as date))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("from", from)
			.param("until", until)
			.query(String.class)
			.single()));
	}

	/** X6 get_class_roster(V9, 관리자). */
	public JsonNode getClassRoster(DbActor actor, Instant now, UUID centerId, UUID classId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.get_class_roster(cast(:now as timestamptz), cast(:center as uuid), cast(:class as uuid))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("class", classId)
			.query(String.class)
			.single()));
	}

	public JsonNode listPasses(DbActor actor, Instant now, UUID centerId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.list_passes(cast(:now as timestamptz), cast(:center as uuid))::text")
			.param("now", odt(now))
			.param("center", centerId)
			.query(String.class)
			.single()));
	}

	public JsonNode getPassHistory(DbActor actor, Instant now, UUID passId) {
		return json(this.tx.asActor(actor, jdbc -> jdbc
			.sql("select private.get_pass_history(cast(:now as timestamptz), cast(:pass as uuid))::text")
			.param("now", odt(now))
			.param("pass", passId)
			.query(String.class)
			.single()));
	}

	/**
	 * 실행 통로(05 2장): 변경 하나를 한 거래로 끝내고 결과 대상 id 를 돌려준다. 22~25 는 C 를 보내지 않는다(null, DB 가
	 * L·B 의 부모에서 찾는다). arguments 는 동작별 허용 키를 모두 담는다(DB 의 command_arguments 가 다시 검사한다).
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
		return JsonKeys.camel(this.objectMapper, this.objectMapper.readTree(text));
	}

	private static OffsetDateTime odt(Instant instant) {
		return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

}
