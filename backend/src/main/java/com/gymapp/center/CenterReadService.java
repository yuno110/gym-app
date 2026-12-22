package com.gymapp.center;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;
import org.springframework.util.MultiValueMap;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 관리자 웹 기본 조회(V28·V29). 여기서는 값의 형식만 보고 자격, 조건의 범위, 대상은 DB가 판정한다. 검색 값은 로그에 남기지 않는다. */
@Service
public class CenterReadService {

	private static final Set<String> CLASS_KEYS = Set.of("fromDate", "untilDate", "classIds");

	private static final Pattern DAY = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");

	private static final Pattern ID = Pattern.compile("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}");

	private final ActorTransactions transactions;

	private final Clock clock;

	private final ObjectMapper mapper;

	CenterReadService(ActorTransactions transactions, Clock clock, ObjectMapper mapper) {
		this.transactions = transactions;
		this.clock = clock;
		this.mapper = mapper;
	}

	JsonNode classTypes(DbActor actor, UUID center) {
		return read(actor, "select private.list_class_types(?,?)::text", now(), center);
	}

	JsonNode members(DbActor actor, UUID center, JsonNode name, JsonNode phoneDigits, JsonNode statuses) {
		String[] states = null;
		if (!absent(statuses)) {
			if (!statuses.isArray()) {
				throw invalid();
			}
			states = statuses.valueStream().map(CenterReadService::text).toArray(String[]::new);
		}
		// 탭이나 전각 공백만 있는 이름도 빈 검색어다(OpenAPI의 \S와 같은 범위). DB의 btrim은 일반 공백만 지운다.
		if (!absent(name) && text(name).matches("[\\s\\p{Z}\\uFEFF]*")) {
			throw invalid();
		}
		return read(actor, "select private.query_center_members(?,?,cast(? as text),cast(? as text),cast(? as text[]))::text", now(),
				center, absent(name) ? null : text(name), absent(phoneDigits) ? null : text(phoneDigits), states);
	}

	JsonNode classes(DbActor actor, UUID center, MultiValueMap<String, String> query) {
		if (!CLASS_KEYS.containsAll(query.keySet())) {
			throw invalid();
		}
		List<String> ids = query.get("classIds");
		if (ids != null && !ids.stream().allMatch(id -> ID.matcher(id).matches())) {
			throw invalid();
		}
		return read(actor,
				"select private.list_center_classes(?,?,cast(? as date),cast(? as date),cast(? as uuid[]))::text", now(), center,
				day(query.get("fromDate")), day(query.get("untilDate")), (ids == null) ? null : ids.toArray(String[]::new));
	}

	JsonNode today(DbActor actor, UUID center) {
		return read(actor, "select private.get_today_summary(?,?)::text", now(), center);
	}

	JsonNode pendingCount(DbActor actor, UUID center) {
		return read(actor, "select private.count_join_requests(?,?)::text", now(), center);
	}

	private JsonNode read(DbActor actor, String sql, Object... params) {
		String json = this.transactions.asActor(actor,
				jdbc -> jdbc.sql(sql).params(params).query(String.class).single());
		return this.mapper.readTree(json);
	}

	private static boolean absent(JsonNode value) {
		return value == null || value.isNull();
	}

	/** DB가 담을 수 없는 NUL과 짝이 없는 대리 문자는 서버 오류가 되므로 먼저 거절한다. */
	private static String text(JsonNode value) {
		if (!value.isString() || value.stringValue().indexOf('\0') >= 0
				|| !StandardCharsets.UTF_8.newEncoder().canEncode(value.stringValue())) {
			throw invalid();
		}
		return value.stringValue();
	}

	/** 없으면 null이고 누락과 기간의 앞뒤는 DB가 거절한다. */
	private static LocalDate day(List<String> values) {
		if (values == null) {
			return null;
		}
		if (values.size() != 1 || !DAY.matcher(values.getFirst()).matches() || values.getFirst().startsWith("0000")) {
			throw invalid();
		}
		try {
			return LocalDate.parse(values.getFirst());
		}
		catch (DateTimeException ex) {
			throw invalid();
		}
	}

	private static ApiException invalid() {
		return new ApiException(ErrorCode.INVALID_INPUT);
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
	}

}
