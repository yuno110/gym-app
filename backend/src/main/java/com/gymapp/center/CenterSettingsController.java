package com.gymapp.center;

import java.util.Map;
import java.util.UUID;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.RequestIdDeserializer;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * 센터 설정(07 7장 Y7·39)과 수업 템플릿(TM1~4, V34). 설정은 최고 관리자와 센터를 고른 앱 관리자만, 템플릿은 수업 관리 코치도 쓴다.
 * 소수나 문자열이 정수로 바뀌지 않게 원본을 X8과 같은 DB 규칙으로 판정한다.
 */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}")
public class CenterSettingsController {

	private final CenterSettingsService settings;

	CenterSettingsController(CenterSettingsService settings) {
		this.settings = settings;
	}

	/** 39 입력. 바꾸지 않은 값도 포함해 다섯 값을 늘 함께 보낸다. */
	public record SettingsBody(@NotNull JsonNode openBeforeMin, @NotNull JsonNode bookBeforeMin,
			@NotNull JsonNode cancelBeforeMin, @NotNull JsonNode remindBeforeMin, @NotNull JsonNode waitCapacity,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** TM2·TM3 입력. 강사와 대기 정원은 생략하거나 null로 비운다. */
	public record ClassTemplateBody(@NotNull JsonNode name, @NotNull JsonNode classTypeId, @NotNull JsonNode title,
			@NotNull JsonNode description, JsonNode instructorName, @NotNull JsonNode durationMinutes,
			@NotNull JsonNode capacity, JsonNode waitCapacity, @NotNull JsonNode isVisible,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** TM4 입력. */
	public record ClassTemplateDeleteBody(
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** Y7. */
	@GetMapping("/settings")
	ApiResponse<JsonNode> settings(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.settings.settings(principal.actor(), centerId));
	}

	/** 39 update_center_settings → C. 이후에 개설하는 수업부터 적용된다. */
	@PutMapping("/settings")
	ApiResponse<Map<String, Object>> updateSettings(@PathVariable UUID centerId, @Valid @RequestBody SettingsBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(Map.of("centerId", this.settings.update(principal.actor(), centerId, body)));
	}

	/** TM1. 이름, ID 순의 전체 배열이다. */
	@GetMapping("/class-templates")
	ApiResponse<JsonNode> templates(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.settings.templates(principal.actor(), centerId));
	}

	/** TM2 create_class_template. */
	@PostMapping("/class-templates")
	ApiResponse<Map<String, Object>> createTemplate(@PathVariable UUID centerId, @Valid @RequestBody ClassTemplateBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return template(this.settings.saveTemplate(principal.actor(), centerId, null, body));
	}

	/** TM3 update_class_template. 아홉 값 전부를 바꾼다. 이미 개설한 수업은 그대로다. */
	@PutMapping("/class-templates/{classTemplateId}")
	ApiResponse<Map<String, Object>> updateTemplate(@PathVariable UUID centerId, @PathVariable UUID classTemplateId,
			@Valid @RequestBody ClassTemplateBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return template(this.settings.saveTemplate(principal.actor(), centerId, classTemplateId, body));
	}

	/** TM4 delete_class_template. 되돌릴 수 없다. 관리자 웹 출처에 DELETE를 열지 않아 다른 업무처럼 POST로 받는다. */
	@PostMapping("/class-templates/{classTemplateId}/delete")
	ApiResponse<Map<String, Object>> deleteTemplate(@PathVariable UUID centerId, @PathVariable UUID classTemplateId,
			@Valid @RequestBody ClassTemplateDeleteBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return template(this.settings.deleteTemplate(principal.actor(), centerId, classTemplateId, body.requestId()));
	}

	private static ApiResponse<Map<String, Object>> template(UUID id) {
		return ApiResponse.success(Map.of("classTemplateId", id));
	}

}
