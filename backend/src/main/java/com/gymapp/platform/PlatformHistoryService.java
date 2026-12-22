package com.gymapp.platform;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 앱 관리자 본인 기록의 조회(V36). 자격, 기간, 허용 값, 이어 보기는 DB가 판정한다. 여기서는 질의의 모양만 본다. */
@Service
class PlatformHistoryService {

	private final ActorTransactions transactions;

	private final Clock clock;

	private final ObjectMapper mapper;

	PlatformHistoryService(ActorTransactions transactions, Clock clock, ObjectMapper mapper) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
	}

	JsonNode logins(DbActor actor, LocalDate from, LocalDate until, String outcome, UUID before, Map<String, String[]> query) {
		check(query, Set.of("fromDate", "untilDate", "outcome", "beforeEventId"), from, until);
		String json = this.transactions.asActor(actor, jdbc -> jdbc
			.sql("select private.list_login_history(?,cast(? as date),cast(? as date),?,cast(? as uuid))::text")
			.params(now(), from, until, outcome, before).query(String.class).single());
		return this.mapper.readTree(json);
	}

	JsonNode activities(DbActor actor, LocalDate from, LocalDate until, UUID center, String operation, UUID before,
			Map<String, String[]> query) {
		check(query, Set.of("fromDate", "untilDate", "centerId", "operation", "beforeEventId"), from, until);
		String json = this.transactions.asActor(actor, jdbc -> jdbc
			.sql("select private.list_app_activities(?,cast(? as date),cast(? as date),cast(? as uuid),?,cast(? as uuid))::text")
			.params(now(), from, until, center, operation, before).query(String.class).single());
		return this.mapper.readTree(json);
	}

	/** 모르는 키, 중복, 빈 값, 날짜로 받지 못하는 연도는 거절한다. 빈 값을 넘기면 조건 없이 조회한 것처럼 보인다. */
	private static void check(Map<String, String[]> query, Set<String> keys, LocalDate... days) {
		boolean bad = !keys.containsAll(query.keySet())
				|| query.values().stream().anyMatch(values -> values.length != 1 || values[0].isEmpty());
		for (LocalDate day : days) {
			bad |= day != null && (day.getYear() < 1 || day.getYear() > 9999);
		}
		if (bad) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

}
