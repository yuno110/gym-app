package com.gymapp.auth;

import java.io.IOException;
import java.net.URI;
import java.util.Collections;
import java.util.List;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsUtils;
import org.springframework.web.cors.DefaultCorsProcessor;
import org.springframework.web.filter.OncePerRequestFilter;

import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.api.ErrorResponseWriter;

/** 관리자 브라우저의 출처를 자격 확인 전에 검사한다. 쿠키를 읽거나 설정하는 요청은 헤더도 필수다. */
public final class AdminBrowserFilter extends OncePerRequestFilter {

	private final CorsConfiguration policy = new CorsConfiguration();
	private final DefaultCorsProcessor cors = new DefaultCorsProcessor();
	private final ErrorResponseWriter errors;

	public AdminBrowserFilter(List<String> origins, ErrorResponseWriter errors) {
		this.errors = errors;
		for (String value : origins) {
			if (value.isBlank()) continue;
			URI uri = URI.create(value);
			if (uri.getHost() == null || uri.getUserInfo() != null || uri.getRawQuery() != null
					|| uri.getRawFragment() != null || !uri.getPath().isEmpty()
					|| !("https".equals(uri.getScheme()) || value.equals("http://localhost:5173"))) {
				throw new IllegalArgumentException("관리자 웹 출처는 정확한 HTTPS origin이어야 합니다");
			}
			this.policy.addAllowedOrigin(value);
		}
		this.policy.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH"));
		this.policy.setAllowedHeaders(List.of("Content-Type", "Authorization", "X-Admin-Request"));
		this.policy.setExposedHeaders(List.of("Retry-After"));
		this.policy.setAllowCredentials(true);
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		String path = request.getServletPath();
		if (path.startsWith("/api/v1/admin/") || path.equals("/api/v1/command-results/query")) {
			String origin = request.getHeader("Origin");
			boolean preflight = CorsUtils.isPreFlightRequest(request);
			boolean mutation = path.startsWith("/api/v1/admin/auth/") && !"GET".equals(request.getMethod());
			if ((origin != null && (this.policy.getAllowedOrigins() == null
					|| !this.policy.getAllowedOrigins().contains(origin)
					|| !Collections.list(request.getHeaders("Origin")).equals(List.of(origin))))
					|| (!preflight && mutation && (origin == null
						|| !Collections.list(request.getHeaders("X-Admin-Request")).equals(List.of("1"))))) {
				this.errors.write(response, ErrorCode.ACCESS_DENIED);
				return;
			}
			if (!this.cors.processRequest(this.policy, request, response) || preflight) return;
			if (path.startsWith("/api/v1/admin/auth/") && request.getQueryString() != null) {
				this.errors.write(response, ErrorCode.INVALID_INPUT);
				return;
			}
		}
		chain.doFilter(request, response);
	}
}
