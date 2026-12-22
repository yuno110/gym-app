package com.gymapp.center;

import java.util.LinkedHashMap;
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

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/** 앱 관리자 고유 업무 중 센터 상세·생성·기본 정보 수정·정지·복구(07 12.2절). 목록 AM3와 최고 관리자 발급은 StaffAccountController에 있다. */
@RestController
@RequestMapping("/api/v1/admin/platform/centers")
public class PlatformCenterController {

	private final PlatformCenterService centers;

	PlatformCenterController(PlatformCenterService centers) {
		this.centers = centers;
	}

	// 숫자가 문자열로, 소수가 정수로 자동 변환되지 않도록 원 JSON 형식으로 받는다. 사유(reason)는 모르는 키라 거절된다.
	public record CenterEditBody(@NotNull JsonNode name, @NotNull JsonNode address, @NotNull JsonNode phone,
			@NotNull JsonNode openingHours, @NotNull JsonNode description,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {

		Map<String, Object> fields() {
			Map<String, Object> out = new LinkedHashMap<>();
			out.put("name", this.name);
			out.put("address", this.address);
			out.put("phone", this.phone);
			out.put("openingHours", this.openingHours);
			out.put("description", this.description);
			return out;
		}

	}

	public record CenterCreateBody(@NotNull JsonNode name, @NotNull JsonNode address, @NotNull JsonNode phone,
			@NotNull JsonNode openingHours, @NotNull JsonNode description, @NotNull JsonNode openBeforeMin,
			@NotNull JsonNode bookBeforeMin, @NotNull JsonNode cancelBeforeMin, @NotNull JsonNode remindBeforeMin,
			@NotNull JsonNode waitCapacity,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {

		Map<String, Object> fields() {
			Map<String, Object> out = new CenterEditBody(this.name, this.address, this.phone, this.openingHours,
					this.description, this.requestId).fields();
			out.put("openBeforeMin", this.openBeforeMin);
			out.put("bookBeforeMin", this.bookBeforeMin);
			out.put("cancelBeforeMin", this.cancelBeforeMin);
			out.put("remindBeforeMin", this.remindBeforeMin);
			out.put("waitCapacity", this.waitCapacity);
			return out;
		}

	}

	public record CenterStateBody(@NotNull JsonNode expectedStatusVersion, @NotNull JsonNode reason,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {

		Map<String, Object> fields() {
			Map<String, Object> out = new LinkedHashMap<>();
			out.put("expectedStatusVersion", this.expectedStatusVersion);
			out.put("reason", this.reason);
			return out;
		}

	}

	@GetMapping("/{centerId}")
	ApiResponse<JsonNode> getPlatformCenter(@PathVariable UUID centerId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.get(principal.actor(), centerId));
	}

	/** AM4. 센터와 예약 설정을 함께 만들고 서버가 만든 C를 돌려준다. 최고 관리자는 따로 발급한다(AM-head). */
	@PostMapping
	ApiResponse<Map<String, UUID>> createCenter(@Valid @RequestBody CenterCreateBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(Map.of("centerId", this.centers.change(principal.actor(),
				PlatformCenterService.CREATE, null, body.requestId(), body.fields())));
	}

	/** AM5. 기본 정보 다섯 값을 모두 바꾼다. 예약 설정은 그대로다. */
	@PutMapping("/{centerId}")
	ApiResponse<Map<String, UUID>> editCenter(@PathVariable UUID centerId, @Valid @RequestBody CenterEditBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(Map.of("centerId", this.centers.change(principal.actor(),
				PlatformCenterService.EDIT, centerId, body.requestId(), body.fields())));
	}

	/** 정지한다. 이미 정지했거나 본 뒤로 상태가 바뀌었으면 STATE_CHANGED다. */
	@PostMapping("/{centerId}/suspend")
	ApiResponse<Map<String, UUID>> suspendCenter(@PathVariable UUID centerId, @Valid @RequestBody CenterStateBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(Map.of("centerId", this.centers.change(principal.actor(),
				PlatformCenterService.SUSPEND, centerId, body.requestId(), body.fields())));
	}

	/** 복구하고 취소 마감 전 회차의 빈자리를 대기 순서대로 채운다. 한 거래라 일부만 반영되지 않는다. */
	@PostMapping("/{centerId}/resume")
	ApiResponse<Map<String, UUID>> resumeCenter(@PathVariable UUID centerId, @Valid @RequestBody CenterStateBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(Map.of("centerId", this.centers.change(principal.actor(),
				PlatformCenterService.RESUME, centerId, body.requestId(), body.fields())));
	}

}
