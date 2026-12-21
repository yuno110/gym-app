package com.gymapp.center;

import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

/**
 * 관리자 센터 회원 관리(07 7장 38, 경로는 1장 대응표의 `…/members/{centerMemberId}/disconnect` 를 V8 단계에서 확정).
 * 관리자 웹 접근 토큰이 필요하고 해당 C 의 유효 권한(04)과 대상 M 의 소속·상태는 DB 함수가 매 호출 다시 확인한다.
 * X5 get_center_member 는 다음 단계다.
 */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}/members")
public class AdminMemberController {

	private final CenterService centers;

	public AdminMemberController(CenterService centers) {
		this.centers = centers;
	}

	/** 38 입력: R 만(M 은 경로). */
	public record DisconnectBody(@NotNull UUID requestId) {
	}

	/**
	 * 38 admin_disconnect → M. active 만, 이미 끊겼거나 탈퇴했으면 STATE_CHANGED, 다른 센터의 M 은 ACCESS_DENIED.
	 * 성공하면 회원에게 요약 알림(disconnected) 한 건이 남는다(V8). 같은 R 의 재전송은 저장된 M 을 돌려준다.
	 */
	@PostMapping("/{centerMemberId}/disconnect")
	ApiResponse<Map<String, Object>> disconnect(@PathVariable UUID centerId, @PathVariable UUID centerMemberId,
			@Valid @RequestBody DisconnectBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(AdminCenterController.ref("centerMemberId",
				this.centers.adminDisconnect(principal, centerId, centerMemberId, body.requestId())));
	}

}
