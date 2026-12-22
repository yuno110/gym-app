package com.gymapp.center;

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

/** Y9 센터 활동 이력(V27). 자격, 기간 상한, 허용 동작, 보이는 키는 모두 DB가 판정한다. 여기서는 질의의 모양만 본다. */
@Service
public class ActivityService {

	private static final Set<String> QUERY_KEYS = Set.of("fromDate", "untilDate", "operation");

	private final ActorTransactions transactions;

	private final Clock clock;

	private final ObjectMapper mapper;

	ActivityService(ActorTransactions transactions, Clock clock, ObjectMapper mapper) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
	}

	JsonNode list(DbActor actor, UUID center, LocalDate from, LocalDate until, String operation, Map<String, String[]> query) {
		// 모르는 키를 조용히 무시하면 숨긴 값으로도 걸러지는 것처럼 보인다. 중복 지정도 하나를 고르지 않고 거절한다.
		if (!QUERY_KEYS.containsAll(query.keySet()) || query.values().stream().anyMatch(values -> values.length != 1)
				|| outOfRange(from) || outOfRange(until)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		String json = this.transactions.asActor(actor, jdbc -> jdbc
			.sql("select private.list_activities(?,?,cast(? as date),cast(? as date),?)::text")
			.params(now(), center, from, until, operation).query(String.class).single());
		return this.mapper.readTree(json);
	}

	JsonNode get(DbActor actor, UUID center, UUID event) {
		String json = this.transactions.asActor(actor, jdbc -> jdbc.sql("select private.get_activity(?,?,?)::text")
			.params(now(), center, event).query(String.class).single());
		return this.mapper.readTree(json);
	}

	/** 날짜 표기 YYYY-MM-DD 밖의 연도는 DB가 받지 못해 서버 오류가 되므로 먼저 거절한다. 누락은 DB가 거절한다. */
	private static boolean outOfRange(LocalDate day) {
		return day != null && (day.getYear() < 1 || day.getYear() > 9999);
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

}
