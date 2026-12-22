package com.gymapp.command;

import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * X8 get_command_result(07 1장 경로 대응표 `POST /api/v1/command-results/query`, 2장 X8 표와 1~4, V9). 회원 앱·관리자 웹 접근
 * 토큰 모두 쓴다. 입력은 원 호출의 동작명 operation, 원 R(requestId), 원 C(centerId, 센터 업무는 필수·22~25 와 전역은 null),
 * 원 업무 입력에서 R 과 최상위 C 만 뺀 input(camelCase, 서버가 snake_case 로 바꾼다)이다. 성공 data 는
 * {state:DONE, result:성공 참조} 또는 {state:UNKNOWN}. 직원 발급은 accountId만 반환한다. 같은 키의 다른 입력은 REQUEST_CONFLICT, 현재 접근 범위 밖은
 * ACCESS_DENIED(앱은 중단한다). 03·34 는 대상이 아니다(INVALID_INPUT).
 */
@RestController
public class CommandResultController {

	private final CommandResultService results;

	public CommandResultController(CommandResultService results) {
		this.results = results;
	}

	public record QueryBody(@NotNull String operation,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId, UUID centerId,
			@NotNull JsonNode input) {
	}

	@PostMapping("/api/v1/command-results/query")
	ApiResponse<JsonNode> query(@Valid @RequestBody QueryBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(
				this.results.query(principal, body.operation(), body.requestId(), body.centerId(), body.input()));
	}

}
