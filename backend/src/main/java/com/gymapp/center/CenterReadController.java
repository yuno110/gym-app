package com.gymapp.center;

import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;

import tools.jackson.databind.JsonNode;

/** 관리자 웹 기본 조회 Y6 수업 종류, Y1 회원 목록·검색, Y2 수업 일정(V28), Y8 오늘 현황과 승인 대기 건수(V29). 권한과 대상 센터는 DB가 판정한다. */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}")
public class CenterReadController {

	private final CenterReadService reads;

	CenterReadController(CenterReadService reads) {
		this.reads = reads;
	}

	/** Y1 검색 조건. 모두 생략할 수 있다. 숫자를 문자열로 바꿔 받지 않도록 원래 JSON 형식을 그대로 받아 검사한다. */
	public record MemberQueryBody(JsonNode name, JsonNode phoneDigits, JsonNode statuses) {
	}

	@GetMapping("/class-types")
	ApiResponse<JsonNode> classTypes(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.reads.classTypes(principal.actor(), centerId));
	}

	/** 읽기 전용이다. 이름과 번호가 접속 기록에 남지 않게 본문으로만 받고 질의 문자열이 붙은 요청은 거절한다. */
	@PostMapping("/members/query")
	ApiResponse<JsonNode> members(@PathVariable UUID centerId, @RequestBody MemberQueryBody body, HttpServletRequest request,
			@AuthenticationPrincipal AuthPrincipal principal) {
		if (request.getQueryString() != null) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return ApiResponse.success(this.reads.members(principal.actor(), centerId, body.name(), body.phoneDigits(), body.statuses()));
	}

	/** fromDate·untilDate 한 쌍 또는 반복한 classIds. 쉼표로 이은 값을 나눠 받지 않도록 질의를 그대로 넘긴다. */
	@GetMapping("/classes")
	ApiResponse<JsonNode> classes(@PathVariable UUID centerId, @RequestParam MultiValueMap<String, String> query,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.reads.classes(principal.actor(), centerId, query));
	}

	/** Y8. 활성 직원 모두에게 숫자만 준다. */
	@GetMapping("/dashboard/today")
	ApiResponse<JsonNode> today(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.reads.today(principal.actor(), centerId));
	}

	/** 승인 대기 건수. 신청 관리 권한이 따로 필요해 Y8과 나눴다. */
	@GetMapping("/join-requests/pending-count")
	ApiResponse<JsonNode> pendingCount(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.reads.pendingCount(principal.actor(), centerId));
	}

}
