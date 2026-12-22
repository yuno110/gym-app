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
 * 관리자 센터 회원 관리(07 7장 38·X5, 경로는 1장 대응표의 `…/members/{centerMemberId}`(V9)·`…/disconnect`(V8)).
 * 관리자 웹 접근 토큰이 필요하고 해당 C 의 직원 권한(04) 또는 앱 관리자 자격(37)과 대상 M 의 소속·상태는 DB 함수가 매 호출 다시 확인한다.
 */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}/members")
public class AdminMemberController {

	private final CenterService centers;

	public AdminMemberController(CenterService centers) {
		this.centers = centers;
	}

	/**
	 * X5는 회원 조회 권한으로 회원과 예약 요약을 읽는다. 수강권·일정·예약 관리별 허용 키만 추가한다.
	 * active는 현재 프로필, 끊김·탈퇴는 최신 사본이다. 다른 센터·없는 M은 ACCESS_DENIED다.
	 */
	@GetMapping("/{centerMemberId}")
	ApiResponse<JsonNode> member(@PathVariable UUID centerId, @PathVariable UUID centerMemberId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.centers.getCenterMember(principal, centerId, centerMemberId));
	}

	/** 38 입력: R(M 은 경로). 앱 관리자만 reason(공백 불가)을 필수로 보낸다. 직원이 보내면 INVALID_INPUT 이다. */
	public record DisconnectBody(JsonNode reason, @NotNull UUID requestId) {
	}

	/**
	 * 38 admin_disconnect → M. active 만, 이미 끊겼거나 탈퇴했으면 STATE_CHANGED, 다른 센터의 M 은 ACCESS_DENIED.
	 * 성공하면 회원에게 요약 알림(disconnected) 한 건이 남는다(V8). 같은 R 의 재전송은 저장된 M 을 돌려준다.
	 */
	@PostMapping("/{centerMemberId}/disconnect")
	ApiResponse<Map<String, Object>> disconnect(@PathVariable UUID centerId, @PathVariable UUID centerMemberId,
			@Valid @RequestBody DisconnectBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(AdminCenterController.ref("centerMemberId",
				this.centers.adminDisconnect(principal, centerId, centerMemberId, body.reason(),
						body.requestId())));
	}

}
