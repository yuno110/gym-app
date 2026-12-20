package com.gymapp.member;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

/**
 * 회원 기준선 엔드포인트(07 1장 경로 대응표의 02·03·32·34, 회원 단계에서 확정). 모두 회원 앱 접근 토큰이 필요하고
 * 가입 완료 여부·최근 인증은 DB 함수가 판정한다. 변경(03·32·34)은 마지막 R(requestId)이 필수다(07 2장).
 */
@RestController
@RequestMapping("/api/v1/me")
public class MemberController {

	private final MemberService members;

	public MemberController(MemberService members) {
		this.members = members;
	}

	/** 03 입력: Profile(name, birthDate, gender), termIds(가입 약관 service·privacy 두 개), R. */
	public record SignupRequest(@NotNull String name, @NotNull LocalDate birthDate, @NotNull String gender,
			@NotNull List<@NotNull UUID> termIds, @NotNull UUID requestId) {
	}

	/** 32 입력: token, platform(ios/android), reset, R. */
	public record DeviceRequest(@NotNull String token, @NotNull String platform, @NotNull Boolean reset,
			@NotNull UUID requestId) {
	}

	/** 34 입력: R 만(회원 변경 (), 07 2장 "모든 변경 행에 마지막 R"). 탈퇴는 결과를 기록하지 않는다. */
	public record WithdrawalRequest(@NotNull UUID requestId) {
	}

	public record SignupStatus(boolean registered) {
	}

	public record SignupResult(UUID memberId) {
	}

	public record DeviceResult(UUID deviceId) {
	}

	/** 02 signup_status: registered 만. 관리자 전용 계정은 ACCESS_DENIED. */
	@GetMapping("/signup-status")
	ApiResponse<SignupStatus> signupStatus(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new SignupStatus(this.members.signupStatus(principal)));
	}

	/** 03 complete_signup → N. */
	@PostMapping("/signup")
	ApiResponse<SignupResult> completeSignup(@Valid @RequestBody SignupRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new SignupResult(this.members.completeSignup(principal, body.name(),
				body.birthDate(), body.gender(), body.termIds(), body.requestId())));
	}

	/** 32 register_device → V. */
	@PutMapping("/devices")
	ApiResponse<DeviceResult> registerDevice(@Valid @RequestBody DeviceRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new DeviceResult(this.members.registerDevice(principal, body.token(),
				body.platform(), body.reset(), body.requestId())));
	}

	/** 34 request_withdrawal → OK. 같은 세션의 비밀번호 확인 뒤 5분 안. */
	@DeleteMapping
	ApiResponse<Map<String, Object>> withdraw(@Valid @RequestBody WithdrawalRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.members.withdraw(principal);
		return ApiResponse.success(Map.of());
	}

}
