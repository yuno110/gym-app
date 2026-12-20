package com.gymapp.center;

import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

import tools.jackson.databind.JsonNode;

/**
 * 관리자 신청 처리(07 7장 X3·35·36·37·X4, 경로는 1장 대응표의 `/api/v1/admin/centers/{centerId}` 아래로 이 단계에서 확정).
 * 관리자 웹 접근 토큰(대상 admin_web)이 필요하고, 해당 C 의 유효 권한(04)은 DB 함수가 매 호출 다시 확인한다.
 * 관리자 로그인·쿠키(D17)는 다음 단계라 이 단계의 시험은 시험용 관리자 세션을 직접 넣어 쓴다.
 */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}/join-requests")
public class AdminCenterController {

	private final CenterService centers;

	public AdminCenterController(CenterService centers) {
		this.centers = centers;
	}

	/** 36 입력: mode, review(35 의 값), M?·previousSnapshotId?(new 면 둘 다 null), confirmed(true 만), R. */
	public record ApproveBody(@NotNull String mode, @NotNull String review, UUID centerMemberId, UUID previousSnapshotId,
			@NotNull Boolean confirmed, @NotNull UUID requestId) {
	}

	/** 37 입력: R 만. */
	public record RejectBody(@NotNull UUID requestId) {
	}

	/** X3 list_join_requests: pending 만 신청 시각·J 순. */
	@GetMapping
	ApiResponse<JsonNode> list(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.listJoinRequests(principal, centerId));
	}

	/** 35 list_link_candidates: profileVersion·review·mode·candidates. */
	@GetMapping("/{joinRequestId}/link-candidates")
	ApiResponse<JsonNode> linkCandidates(@PathVariable UUID centerId, @PathVariable UUID joinRequestId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.listLinkCandidates(principal, centerId, joinRequestId));
	}

	/** 36 approve_join → J. */
	@PostMapping("/{joinRequestId}/approve")
	ApiResponse<Map<String, Object>> approve(@PathVariable UUID centerId, @PathVariable UUID joinRequestId,
			@Valid @RequestBody ApproveBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		UUID j = this.centers.approveJoin(principal, centerId, joinRequestId, body.mode(), body.review(),
				body.centerMemberId(), body.previousSnapshotId(), body.confirmed(), body.requestId());
		return ApiResponse.success(ref("joinRequestId", j));
	}

	/** 37 reject_join → J. 같은 R 재전송 때 그 신청이 이미 지워졌으면(08) 참조가 비어 {}(07 2장 3). */
	@PostMapping("/{joinRequestId}/reject")
	ApiResponse<Map<String, Object>> reject(@PathVariable UUID centerId, @PathVariable UUID joinRequestId,
			@Valid @RequestBody RejectBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(
				ref("joinRequestId", this.centers.rejectJoin(principal, centerId, joinRequestId, body.requestId())));
	}

	/** X4 get_approved_link → M. */
	@GetMapping("/{joinRequestId}/link")
	ApiResponse<Map<String, Object>> approvedLink(@PathVariable UUID centerId, @PathVariable UUID joinRequestId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(
				ref("centerMemberId", this.centers.getApprovedLink(principal, centerId, joinRequestId)));
	}

	/**
	 * DB 결과 참조 하나를 담은 성공 data. 저장된 결과의 참조가 제거됐으면(25 result_ref NULL) {} 를 돌려준다
	 * (07 2장 3 "참조가 제거된 성공은 {} 도 허용"). Map.of 는 NULL 값을 받지 않아 그대로 넣으면 500 이 된다.
	 */
	static Map<String, Object> ref(String key, UUID value) {
		return (value == null) ? Map.of() : Map.of(key, value);
	}

}
