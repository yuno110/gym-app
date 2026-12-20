package com.gymapp.auth;

import java.util.Map;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthService.Login;
import com.gymapp.common.api.ApiResponse;

/**
 * 회원 자체 인증 엔드포인트(07 3장 경로를 이 단계에서 확정). 성공 봉투의 OK 는 {@code {}} 이다.
 * 요청 IP 는 {@link HttpServletRequest#getRemoteAddr()} 만 쓴다(프록시 헤더는 배포 구성이 정해지면 다시 본다).
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

	private final AuthService auth;

	public AuthController(AuthService auth) {
		this.auth = auth;
	}

	public record OtpSendRequest(@NotNull String phone, @NotNull String purpose) {
	}

	public record OtpVerifyRequest(@NotNull String phone, @NotNull String code, @NotNull String purpose) {
	}

	public record LoginRequest(@NotNull String phone, @NotNull String password) {
	}

	public record PasswordRequest(@NotNull String password) {
	}

	public record RefreshRequest(@NotNull String refreshToken) {
	}

	/** E1 입력 (V?, R). 기기 표(23)가 아직 없어 deviceId 는 받기만 한다(다음 단계에서 같은 거래의 기기 정리에 쓴다). */
	public record LogoutRequest(UUID deviceId, @NotNull UUID requestId) {
	}

	/** A1 공개. purpose=change_phone 만 현 세션과 최근 비밀번호 확인이 필요하다. */
	@PostMapping("/otp")
	ApiResponse<Map<String, Object>> sendOtp(@Valid @RequestBody OtpSendRequest body,
			@AuthenticationPrincipal AuthPrincipal principal, HttpServletRequest request) {
		this.auth.sendOtp(body.phone(), body.purpose(), principal, request.getRemoteAddr());
		return ApiResponse.success(Map.of());
	}

	/** A2 공개. sign_in·reset 만. */
	@PostMapping("/otp/verify")
	ApiResponse<Login> verifyOtp(@Valid @RequestBody OtpVerifyRequest body) {
		return ApiResponse.success(this.auth.verifyOtp(body.phone(), body.code(), body.purpose()));
	}

	/** A3 공개. 실패 제한의 IP 는 A1 과 같은 요청 IP 다. */
	@PostMapping("/login")
	ApiResponse<Login> login(@Valid @RequestBody LoginRequest body, HttpServletRequest request) {
		return ApiResponse.success(this.auth.login(body.phone(), body.password(), request.getRemoteAddr()));
	}

	/** A4 최근 인증번호 확인 또는 최근 비밀번호 확인(password-check) 세션. */
	@PutMapping("/password")
	ApiResponse<Map<String, Object>> setPassword(@Valid @RequestBody PasswordRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.setPassword(principal, body.password());
		return ApiResponse.success(Map.of());
	}

	/** 본인 재확인. 같은 세션의 password_verified_at 만 기록한다. */
	@PostMapping("/password-check")
	ApiResponse<Map<String, Object>> passwordCheck(@Valid @RequestBody PasswordRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.passwordCheck(principal, body.password());
		return ApiResponse.success(Map.of());
	}

	/** A5 공개(갱신 토큰 본문). 관리자 웹 쿠키는 관리자 단계에서 더한다. */
	@PostMapping("/refresh")
	ApiResponse<Login> refresh(@Valid @RequestBody RefreshRequest body) {
		return ApiResponse.success(this.auth.refresh(body.refreshToken()));
	}

	/** E1 종료할 세션의 접근 토큰. */
	@PostMapping("/logout")
	ApiResponse<Map<String, Object>> logout(@Valid @RequestBody LogoutRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.logout(principal);
		return ApiResponse.success(Map.of());
	}

}
