package com.gymapp.auth;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AdminAuthService.Access;
import com.gymapp.auth.AdminAuthService.Center;
import com.gymapp.auth.AdminAuthService.Identity;
import com.gymapp.auth.AdminAuthService.Issued;
import com.gymapp.auth.AdminAuthService.LoginResult;
import com.gymapp.auth.AdminAuthService.LoginStep;
import com.gymapp.auth.AdminOtpService.OtpEnrollment;
import com.gymapp.auth.AdminOtpService.OtpReplacementResult;
import com.gymapp.auth.AdminOtpService.OtpReplacement;
import com.gymapp.auth.AdminOtpService.OtpStatus;
import com.gymapp.auth.AuthController.PasswordRequest;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.annotation.JsonDeserialize;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminAuthController {

	private static final String COOKIE = "__Secure-gym-admin";
	/** 앱 관리자의 로그인 시도를 시작한 브라우저를 확인한다. 업무 권한은 없다. */
	private static final String OTP_COOKIE = "__Secure-gym-admin-otp";
	private final AdminAuthService auth;
	private final AdminOtpService otp;

	AdminAuthController(AdminAuthService auth, AdminOtpService otp) {
		this.auth = auth;
		this.otp = otp;
	}

	public record AdminLoginRequest(@NotNull String loginId, @NotNull String password) {}

	@PostMapping("/auth/login")
	ApiResponse<LoginStep> adminLogin(@Valid @RequestBody AdminLoginRequest body, HttpServletRequest request,
			HttpServletResponse response) {
		String old = cookie(request, OTP_COOKIE);
		LoginResult result = this.auth.login(body.loginId(), body.password(), request.getRemoteAddr(), old);
		setCookie(response, result.refresh());
		if (old != null || result.browser() != null) setOtpCookie(response, result.browser());
		return ApiResponse.success(result.step());
	}

	public record AdminOtpEnrollmentRequest(@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID challengeId) {}
	public record AdminOtpVerifyRequest(@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID challengeId,
			@NotNull @Pattern(regexp = "^[0-9]{6}$") String code) {}
	public record AdminOtpConfirmRequest(@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID replacementId,
			@NotNull @Positive Integer expectedVersion, @NotNull @Pattern(regexp = "^[0-9]{6}$") String code) {}
	public record AdminOtpCancelRequest(@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID replacementId) {}

	@PostMapping("/auth/otp/enrollment")
	ApiResponse<OtpEnrollment> adminOtpEnroll(@Valid @RequestBody AdminOtpEnrollmentRequest body, HttpServletRequest request) {
		return ApiResponse.success(this.otp.enroll(body.challengeId(), cookie(request, OTP_COOKIE), request.getRemoteAddr()));
	}

	@PostMapping("/auth/otp/verify")
	ApiResponse<Access> adminOtpVerify(@Valid @RequestBody AdminOtpVerifyRequest body, HttpServletRequest request,
			HttpServletResponse response) {
		Issued result = this.otp.verify(body.challengeId(), cookie(request, OTP_COOKIE), body.code(),
				request.getRemoteAddr());
		setCookie(response, result.refresh());
		setOtpCookie(response, null);
		return ApiResponse.success(result.access());
	}

	@PostMapping("/auth/otp/replacements")
	ApiResponse<OtpReplacement> adminOtpReplace(@Valid @RequestBody PasswordRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.otp.replace(principal.actor(), body.password()));
	}

	@PostMapping("/auth/otp/replacements/confirm")
	ApiResponse<OtpReplacementResult> adminOtpReplaceConfirm(@Valid @RequestBody AdminOtpConfirmRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.otp.confirm(principal.actor(), body.replacementId(), body.expectedVersion(),
				body.code()));
	}

	@PostMapping("/auth/otp/replacements/cancel")
	ApiResponse<OtpReplacementResult> adminOtpReplaceCancel(@Valid @RequestBody AdminOtpCancelRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.otp.cancel(principal.actor(), body.replacementId()));
	}

	@GetMapping("/auth/otp/status")
	ApiResponse<OtpStatus> adminOtpStatus(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.otp.status(principal.actor()));
	}

	@PostMapping("/auth/refresh")
	ApiResponse<Access> adminRefresh(HttpServletRequest request, HttpServletResponse response) {
		String token = cookie(request, COOKIE);
		try {
			Issued result = this.auth.refresh(token);
			setCookie(response, result.refresh());
			return ApiResponse.success(result.access());
		}
		catch (ApiException e) {
			if (e.code() == ErrorCode.SESSION_INVALID) setCookie(response, null);
			throw e;
		}
	}

	/** 없거나 같은 이름이 둘 이상이거나 서버가 만든 형식이 아니면 null이다. */
	private static String cookie(HttpServletRequest request, String name) {
		String value = null;
		if (request.getCookies() != null) {
			for (var cookie : request.getCookies()) {
				if (!name.equals(cookie.getName())) continue;
				if (value != null) return null;
				value = cookie.getValue();
			}
		}
		return value != null && value.matches("[A-Za-z0-9_-]{43}") ? value : null;
	}

	private void setCookie(HttpServletResponse response, String value) {
		setCookie(response, COOKIE, value, this.auth.lifetime());
	}

	private void setOtpCookie(HttpServletResponse response, String value) {
		setCookie(response, OTP_COOKIE, value, this.otp.lifetime());
	}

	private static void setCookie(HttpServletResponse response, String name, String value, int seconds) {
		ResponseCookie cookie = ResponseCookie.from(name, value == null ? "" : value)
			.httpOnly(true).secure(true).sameSite("Strict").path("/api/v1/admin/auth")
			.maxAge(value == null ? 0 : seconds).build();
		response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
	}

	@PostMapping("/auth/password-check")
	ApiResponse<Map<String, Object>> adminPasswordCheck(@Valid @RequestBody PasswordRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.verify(principal.actor(), body.password());
		return ApiResponse.success(Map.of());
	}

	@PutMapping("/auth/password")
	ApiResponse<Map<String, Object>> adminPassword(@Valid @RequestBody PasswordRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.auth.change(principal.actor(), body.password(), false);
		return ApiResponse.success(Map.of());
	}

	@PutMapping("/auth/initial-password")
	ApiResponse<Map<String, Object>> adminInitialPassword(@Valid @RequestBody PasswordRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		if (!principal.initialOnly()) throw new ApiException(ErrorCode.ACCESS_DENIED);
		this.auth.change(principal.actor(), body.password(), true);
		return ApiResponse.success(Map.of());
	}

	@PostMapping("/auth/logout")
	ApiResponse<Map<String, Object>> adminLogout(@AuthenticationPrincipal AuthPrincipal principal,
			HttpServletResponse response) {
		this.auth.logout(principal.actor());
		setCookie(response, null);
		return ApiResponse.success(Map.of());
	}

	@GetMapping("/auth/me")
	ApiResponse<Identity> adminMe(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.auth.identity(principal.actor()));
	}

	@GetMapping("/me/centers")
	ApiResponse<List<Center>> adminCenters(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.auth.centers(principal.actor()));
	}
}
