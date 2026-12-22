package com.gymapp.platform;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

import tools.jackson.databind.JsonNode;

/** 앱 관리자 본인의 로그인 이력과 활동 기록(07 12.5절). 자격과 본인 범위는 DB가 정한다. 필수 값 누락도 봉투로 답하려고 required를 끈다. */
@RestController
@RequestMapping("/api/v1/admin/platform")
public class PlatformHistoryController {

	private final PlatformHistoryService history;

	PlatformHistoryController(PlatformHistoryService history) {
		this.history = history;
	}

	@GetMapping("/login-history")
	ApiResponse<JsonNode> loginHistory(
			@RequestParam(name = "fromDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
			@RequestParam(name = "untilDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate untilDate,
			@RequestParam(name = "outcome", required = false) String outcome,
			@RequestParam(name = "beforeEventId", required = false) UUID beforeEventId,
			HttpServletRequest request, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.history.logins(principal.actor(), fromDate, untilDate, outcome, beforeEventId,
				request.getParameterMap()));
	}

	@GetMapping("/activity-history")
	ApiResponse<JsonNode> activityHistory(
			@RequestParam(name = "fromDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
			@RequestParam(name = "untilDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate untilDate,
			@RequestParam(name = "centerId", required = false) UUID centerId,
			@RequestParam(name = "operation", required = false) String operation,
			@RequestParam(name = "beforeEventId", required = false) UUID beforeEventId,
			HttpServletRequest request, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.history.activities(principal.actor(), fromDate, untilDate, centerId, operation,
				beforeEventId, request.getParameterMap()));
	}

}
