package com.gymapp.center;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

import tools.jackson.databind.JsonNode;

/**
 * 회원 센터 선택과 신청·연결 끊기(07 4장 05~12, 1장 경로 대응표의 경로를 이 단계에서 확정). 모두 회원 앱 접근 토큰이 필요하고
 * 가입 완료·소유·상태는 DB 함수가 판정한다. 변경(06·07·08·12)과 즉시(10)는 마지막 R(requestId)이 필수다(07 2장).
 */
@RestController
public class CenterController {

	private final CenterService centers;

	public CenterController(CenterService centers) {
		this.centers = centers;
	}

	/** 06 입력: termId(현행 center_share), R. */
	public record JoinRequestBody(@NotNull UUID termId, @NotNull UUID requestId) {
	}

	/** 07·08 입력: R 만. */
	public record RequestKeyBody(@NotNull UUID requestId) {
	}

	/** 10 입력: centerIds(현재 active 전체의 순열), R. */
	public record ReorderBody(@NotNull List<@NotNull UUID> centerIds, @NotNull UUID requestId) {
	}

	/** 05 search_centers: query 생략·공백은 전체. name·C 순. */
	@GetMapping("/api/v1/centers")
	ApiResponse<JsonNode> search(@RequestParam(name = "query", required = false) String query,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.searchCenters(principal, query));
	}

	/** 06 request_join → J. 응답 유실 뒤 같은 R 의 재전송이 이미 지워진 신청을 가리키면 {}(07 2장 3). */
	@PostMapping("/api/v1/centers/{centerId}/join-requests")
	ApiResponse<Map<String, Object>> requestJoin(@PathVariable UUID centerId, @Valid @RequestBody JoinRequestBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		UUID j = this.centers.requestJoin(principal, centerId, body.termId(), body.requestId());
		return ApiResponse.success((j == null) ? Map.of() : Map.of("joinRequestId", j));
	}

	/** 07 cancel_join → OK. 본인 pending 만. */
	@PostMapping("/api/v1/centers/{centerId}/join-requests/{joinRequestId}/cancel")
	ApiResponse<Map<String, Object>> cancelJoin(@PathVariable UUID centerId, @PathVariable UUID joinRequestId,
			@Valid @RequestBody RequestKeyBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		this.centers.cancelJoin(principal, centerId, joinRequestId, body.requestId());
		return ApiResponse.success(Map.of());
	}

	/** 08 delete_rejected_join → OK. 표시 중인 본인 rejected 만. */
	@DeleteMapping("/api/v1/centers/{centerId}/join-requests/{joinRequestId}")
	ApiResponse<Map<String, Object>> deleteRejectedJoin(@PathVariable UUID centerId, @PathVariable UUID joinRequestId,
			@Valid @RequestBody RequestKeyBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		this.centers.deleteRejectedJoin(principal, centerId, joinRequestId, body.requestId());
		return ApiResponse.success(Map.of());
	}

	/** 09 list_my_centers → active·requests·globalUnread·today. */
	@GetMapping("/api/v1/me/centers")
	ApiResponse<JsonNode> listMyCenters(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.listMyCenters(principal));
	}

	/**
	 * 11 preview_disconnect → cancel·endWait·keep(Slot 배열)·cancelCount·waitCount·keepCount·refundUses. 그 C 에 등록된
	 * 회원만. 판정 시각 t 기준 예상치이고 실행은 12 가 다시 판정한다(07 4장).
	 */
	@GetMapping("/api/v1/centers/{centerId}/disconnect-preview")
	ApiResponse<JsonNode> previewDisconnect(@PathVariable UUID centerId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.previewDisconnect(principal, centerId));
	}

	/**
	 * 12 disconnect_center → OK. 그 C 의 active 등록만. 취소 마감 전 예약·대기 정리와 복구, 승격까지 한 거래다(V8). 이미 끊겼거나
	 * 성공 뒤 같은 R 을 다시 보내면 등록이 없어 ACCESS_DENIED 다(07 2장 3, 4장 "종료 경합은 상태 또는 권한").
	 */
	@PostMapping("/api/v1/centers/{centerId}/disconnect")
	ApiResponse<Map<String, Object>> disconnect(@PathVariable UUID centerId, @Valid @RequestBody RequestKeyBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.centers.disconnectCenter(principal, centerId, body.requestId());
		return ApiResponse.success(Map.of());
	}

	/** 10 reorder_centers → OK. */
	@PutMapping("/api/v1/me/centers/order")
	ApiResponse<Map<String, Object>> reorder(@Valid @RequestBody ReorderBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.centers.reorderCenters(principal, body.centerIds(), body.requestId());
		return ApiResponse.success(Map.of());
	}

}
