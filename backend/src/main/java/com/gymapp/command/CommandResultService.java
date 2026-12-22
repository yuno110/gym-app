package com.gymapp.command;

import java.time.Clock;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.auth.StaffAccountService;
import com.gymapp.auth.TokenService;
import com.gymapp.center.PlatformCenterService;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.JsonKeys;
import com.gymapp.member.ProfileInput;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * X8 결과 확인. input 의 최상위 키만 camelCase → snake_case 로 바꾸고(07 1장 "X8 input 도 같은 규칙", 값은 그대로) 정규화·
 * 해시·접근 범위 판정은 DB 함수가 한다. 주체 종류는 검증된 접근 토큰 대상에서 정한다(회원 앱 → member, 관리자 웹 → admin).
 * 관리자 웹의 직원·앱 관리자 구분은 토큰이 아니라 DB가 현재 세션과 자격으로 정한다(V22).
 */
@Service
public class CommandResultService {

	private final CommandResultRepository repository;

	private final ObjectMapper objectMapper;

	private final Clock clock;

	private final StaffAccountService staff;

	private final PlatformCenterService centers;

	public CommandResultService(CommandResultRepository repository, ObjectMapper objectMapper, Clock clock,
			StaffAccountService staff, PlatformCenterService centers) {
		this.staff = staff;
		this.centers = centers;
		this.repository = repository;
		this.objectMapper = objectMapper;
		this.clock = clock;
	}

	public JsonNode query(AuthPrincipal principal, String operation, UUID requestId, UUID centerId, JsonNode input) {
		if (StaffAccountService.handles(operation)) {
			return this.staff.result(principal, operation, requestId, centerId, input);
		}
		if (PlatformCenterService.handles(operation)) {
			return this.centers.result(principal, operation, requestId, centerId, input);
		}
		if ("update_profile".equals(operation)) {
			ProfileInput.parse(input);
		}
		String actorKind = TokenService.AUDIENCE_ADMIN.equals(principal.audience()) ? "admin" : "member";
		return this.repository.query(principal.actor(), this.clock.instant(), actorKind, operation, requestId, centerId,
				snakeKeys(input));
	}

	/** 최상위 키를 snake_case 로. 객체가 아니거나 바꾼 키가 겹치면(예: classId 와 class_id) INVALID_INPUT. */
	JsonNode snakeKeys(JsonNode input) {
		if (input == null || !input.isObject()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		ObjectNode out = this.objectMapper.createObjectNode();
		for (Map.Entry<String, JsonNode> e : input.properties()) {
			String key = JsonKeys.snakeKey(e.getKey());
			if (out.has(key)) {
				throw new ApiException(ErrorCode.INVALID_INPUT);
			}
			out.set(key, e.getValue());
		}
		return out;
	}

}
