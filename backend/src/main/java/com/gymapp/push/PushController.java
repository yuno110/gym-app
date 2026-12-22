package com.gymapp.push;

import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/** 푸시 설정 31과 받은 신호의 내용 확인 E6·E7(07 6절, V37). 회원 앱 접근 토큰만 받는다. */
@RestController
@RequestMapping("/api/v1/me")
public class PushController {

	private static final Pattern UUID_TEXT = Pattern.compile("[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}");

	/** 우리가 만드는 참조보다 넉넉한 상한. 더 긴 값은 입력 오류다. */
	private static final int REFERENCE_MAX = 500;

	private final PushService push;

	PushController(PushService push) {
		this.push = push;
	}

	/** 31 입력. 문자열이나 숫자가 켜짐으로 바뀌지 않게 원본을 X8과 같은 DB 규칙으로 판정한다. */
	public record PushPreferencesBody(JsonNode pushEnabled, JsonNode items,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** 31 set_push_preferences → OK. 보낸 항목만 바꾸며 모든 기기에 같은 값이 쓰인다. */
	@PutMapping("/push-preferences")
	ApiResponse<Map<String, Object>> setPreferences(@Valid @RequestBody PushPreferencesBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.push.setPreferences(principal.actor(), body.pushEnabled(), body.items(), body.requestId());
		return ApiResponse.success(Map.of());
	}

	/** E6. 받은 신호의 참조와 이 기기 V로 내용을 0~1건 준다. 보여 줄 수 없으면 이유와 관계없이 빈 배열이다. */
	@GetMapping("/push/deliveries")
	ApiResponse<JsonNode> readDelivery(@RequestParam(required = false) String reference,
			@RequestParam(required = false) String deviceId, @RequestParam MultiValueMap<String, String> query,
			@AuthenticationPrincipal AuthPrincipal principal) {
		only(query, 2);
		if (reference == null || reference.isBlank() || reference.length() > REFERENCE_MAX) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return ApiResponse.success(this.push.read(principal.actor(), reference, device(deviceId)));
	}

	/** E7. 이 기기로 보내려 한 적이 있고 지금도 보여 줄 수 있는 알림을 최신순으로 준다. */
	@GetMapping("/push/pending")
	ApiResponse<JsonNode> pendingDeliveries(@RequestParam(required = false) String deviceId,
			@RequestParam MultiValueMap<String, String> query, @AuthenticationPrincipal AuthPrincipal principal) {
		only(query, 1);
		return ApiResponse.success(this.push.resume(principal.actor(), device(deviceId)));
	}

	/** 이름 붙은 매개변수가 모두 있으므로 개수만 맞으면 다른 키와 중복이 없다. */
	private static void only(MultiValueMap<String, String> query, int size) {
		if (query.size() != size || query.values().stream().anyMatch(values -> values.size() != 1)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
	}

	private static UUID device(String value) {
		if (value == null || !UUID_TEXT.matcher(value).matches()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return UUID.fromString(value);
	}

}
