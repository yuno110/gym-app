package com.gymapp.auth;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.StaffAccountService.Change;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/** 앱 관리자 고유 업무와 단일 센터의 직원 관리를 구분한다. 주체·권한·대상은 DB에서 다시 판정한다. */
@RestController
@RequestMapping("/api/v1/admin")
public class StaffAccountController {

	private final StaffAccountService staff;

	StaffAccountController(StaffAccountService staff) {
		this.staff = staff;
	}

	// 숫자 아이디나 소수 버전이 문자열·정수로 자동 변환되지 않도록 원 JSON 형식으로 검사한다.
	public record HeadIssueBody(@NotNull JsonNode loginId,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {}

	public record CoachIssueBody(@NotNull JsonNode loginId, @NotNull List<@NotNull String> permissions,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {}

	public record StaffVersionBody(@NotNull JsonNode expectedVersion,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {}

	public record CoachPermissionsBody(@NotNull JsonNode expectedVersion, @NotNull List<@NotNull String> permissions,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {}

	@GetMapping("/platform/centers")
	ApiResponse<JsonNode> listStaffCenters(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.read(principal.actor(), "centers", null, null));
	}

	@GetMapping("/platform/accounts")
	ApiResponse<JsonNode> listStaffAccounts(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.read(principal.actor(), "accounts", null, null));
	}

	@GetMapping("/platform/accounts/{accountId}")
	ApiResponse<JsonNode> getStaffAccount(@PathVariable UUID accountId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.read(principal.actor(), "accounts", null, accountId));
	}

	@GetMapping("/centers/{centerId}/coaches")
	ApiResponse<JsonNode> listCoaches(@PathVariable UUID centerId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.read(principal.actor(), "coaches", centerId, null));
	}

	@GetMapping("/centers/{centerId}/coaches/{accountId}")
	ApiResponse<JsonNode> getCoach(@PathVariable UUID centerId, @PathVariable UUID accountId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.read(principal.actor(), "coaches", centerId, accountId));
	}

	@GetMapping("/centers/{centerId}/staff-history")
	ApiResponse<JsonNode> listStaffHistory(@PathVariable UUID centerId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.read(principal.actor(), "history", centerId, null));
	}

	@PostMapping("/platform/centers/{centerId}/head")
	ApiResponse<JsonNode> issueHead(@PathVariable UUID centerId, @Valid @RequestBody HeadIssueBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.ISSUE_HEAD, centerId,
			Map.of("loginId", body.loginId()), body.requestId()));
	}

	@PostMapping("/platform/accounts/{accountId}/reset")
	ApiResponse<JsonNode> resetHead(@PathVariable UUID accountId,
			@Valid @RequestBody StaffVersionBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.RESET_HEAD, null,
			Map.of("accountId", accountId, "expectedVersion", body.expectedVersion()), body.requestId()));
	}

	@PostMapping("/centers/{centerId}/coaches")
	ApiResponse<JsonNode> issueCoach(@PathVariable UUID centerId, @Valid @RequestBody CoachIssueBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.ISSUE_COACH, centerId,
			Map.of("loginId", body.loginId(), "permissions", body.permissions()), body.requestId()));
	}

	@PutMapping("/centers/{centerId}/coaches/{accountId}/permissions")
	ApiResponse<JsonNode> replaceCoachPermissions(@PathVariable UUID centerId, @PathVariable UUID accountId,
			@Valid @RequestBody CoachPermissionsBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.REPLACE_COACH_PERMISSIONS, centerId,
			Map.of("accountId", accountId, "expectedVersion", body.expectedVersion(), "permissions", body.permissions()),
			body.requestId()));
	}

	@PostMapping("/centers/{centerId}/coaches/{accountId}/reset")
	ApiResponse<JsonNode> resetCoach(@PathVariable UUID centerId, @PathVariable UUID accountId,
			@Valid @RequestBody StaffVersionBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.RESET_COACH, centerId,
			Map.of("accountId", accountId, "expectedVersion", body.expectedVersion()), body.requestId()));
	}

	@PostMapping("/centers/{centerId}/coaches/{accountId}/deactivate")
	ApiResponse<JsonNode> deactivateCoach(@PathVariable UUID centerId, @PathVariable UUID accountId,
			@Valid @RequestBody StaffVersionBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.DEACTIVATE_COACH, centerId,
			Map.of("accountId", accountId, "expectedVersion", body.expectedVersion()), body.requestId()));
	}

	@PostMapping("/centers/{centerId}/coaches/{accountId}/reactivate")
	ApiResponse<JsonNode> reactivateCoach(@PathVariable UUID centerId, @PathVariable UUID accountId,
			@Valid @RequestBody CoachPermissionsBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.staff.change(principal.actor(), Change.REACTIVATE_COACH, centerId,
			Map.of("accountId", accountId, "expectedVersion", body.expectedVersion(), "permissions", body.permissions()),
			body.requestId()));
	}
}
