package com.gymapp.center;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

import tools.jackson.databind.JsonNode;

/** Y9 센터 활동 이력(07 12.3절). 열람 자격과 보여 줄 키는 DB가 정한다. 사유와 전후 값은 한 건 조회에만 있다. */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}/activities")
public class ActivityController {

	private final ActivityService activities;

	ActivityController(ActivityService activities) {
		this.activities = activities;
	}

	/** 한국 날짜 fromDate 이상 untilDate 미만, 최대 93일. 필수 값 누락도 INVALID_INPUT 봉투로 답하려고 required를 끈다. */
	@GetMapping
	ApiResponse<JsonNode> list(@PathVariable UUID centerId,
			@RequestParam(name = "fromDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
			@RequestParam(name = "untilDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate untilDate,
			@RequestParam(name = "operation", required = false) String operation,
			HttpServletRequest request, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.activities.list(principal.actor(), centerId, fromDate, untilDate, operation,
				request.getParameterMap()));
	}

	@GetMapping("/{eventId}")
	ApiResponse<JsonNode> get(@PathVariable UUID centerId, @PathVariable UUID eventId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.activities.get(principal.actor(), centerId, eventId));
	}

}
