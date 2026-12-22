package com.gymapp.auth;

import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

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
import com.gymapp.auth.AuthController.PasswordRequest;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminAuthController {

	private static final String COOKIE = "__Secure-gym-admin";
	private final AdminAuthService auth;

	AdminAuthController(AdminAuthService auth) {
		this.auth = auth;
	}

	public record AdminLoginRequest(@NotNull String loginId, @NotNull String password) {}

	@PostMapping("/auth/login")
	ApiResponse<Access> adminLogin(@Valid @RequestBody AdminLoginRequest body, HttpServletRequest request,
			HttpServletResponse response) {
		Issued result = this.auth.login(body.loginId(), body.password(), request.getRemoteAddr());
		setCookie(response, result.refresh());
		return ApiResponse.success(result.access());
	}

	@PostMapping("/auth/refresh")
	ApiResponse<Access> adminRefresh(HttpServletRequest request, HttpServletResponse response) {
		String token = null;
		if (request.getCookies() != null) {
			for (var cookie : request.getCookies()) {
				if (!COOKIE.equals(cookie.getName())) continue;
				if (token != null) throw new ApiException(ErrorCode.SESSION_INVALID);
				token = cookie.getValue();
			}
		}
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

	private void setCookie(HttpServletResponse response, String value) {
		ResponseCookie cookie = ResponseCookie.from(COOKIE, value == null ? "" : value)
			.httpOnly(true).secure(true).sameSite("Strict").path("/api/v1/admin/auth")
			.maxAge(value == null ? 0 : this.auth.lifetime()).build();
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
