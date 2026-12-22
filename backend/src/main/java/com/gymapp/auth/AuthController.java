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
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;

/**
 * 회원 자체 인증 엔드포인트(07 3장 경로. A1~A5·password-check·E1 은 인증 단계, A6 은 회원 단계에서 확정).
 * 성공 봉투의 OK 는 {@code {}} 이다.
 * 요청 IP 는 {@link HttpServletRequest#getRemoteAddr()} 만 쓴다(프록시 헤더는 배포 구성이 정해지면 다시 본다).
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

	private final AuthService auth;

	public AuthController(AuthService auth) {
		this.auth = auth;
	}

	public record PhoneStatusRequest(@NotNull String phone) {
	}

	/** 01 공개. 본문 번호를 조회하며 02처럼 요청 세션의 계정을 조회하지 않는다. */
	@PostMapping("/phone-status")
	ApiResponse<Map<String, Boolean>> phoneStatus(@Valid @RequestBody PhoneStatusRequest body,
			HttpServletRequest request) {
		if (request.getQueryString() != null) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return ApiResponse.success(Map.of("registered", this.auth.isRegistered(body.phone(), request.getRemoteAddr())));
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

	/** E1 입력 (V?, R). V 는 이 세션에 등록한 기기(23) id 이고, 실제 미등록일 때만 생략한다(05 8장). */
	public record LogoutRequest(UUID deviceId, @NotNull UUID requestId) {
	}

	/** A6 입력 (phone, code). A1(change_phone)으로 새 번호에 받은 인증번호다. */
	public record PhoneChangeRequest(@NotNull String phone, @NotNull String code) {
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

	/** A5 공개(갱신 토큰 본문). 관리자 갱신 쿠키는 AdminAuthController에서만 받는다. */
	@PostMapping("/refresh")
	ApiResponse<Login> refresh(@Valid @RequestBody RefreshRequest body) {
		return ApiResponse.success(this.auth.refresh(body.refreshToken()));
	}

	/** A6 같은 세션에서 비밀번호를 확인한 회원(10분 안). 계정과 회원 번호를 한 거래에서 바꾼다. */
	@PostMapping("/phone-change")
	ApiResponse<Map<String, Object>> changePhone(@Valid @RequestBody PhoneChangeRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.changePhone(principal, body.phone(), body.code());
		return ApiResponse.success(Map.of());
	}

	/** E1 종료할 세션의 접근 토큰. 같은 거래에서 이 세션의 기기(23)를 지우고 세션을 지운다. */
	@PostMapping("/logout")
	ApiResponse<Map<String, Object>> logout(@Valid @RequestBody LogoutRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.logout(principal, body.deviceId());
		return ApiResponse.success(Map.of());
	}

}
