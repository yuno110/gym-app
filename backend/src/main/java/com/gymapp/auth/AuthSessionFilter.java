package com.gymapp.auth;

import java.io.IOException;
import java.time.Clock;
import java.util.Optional;
import java.util.Set;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.api.ErrorResponseWriter;
import com.gymapp.common.db.DbActor;
import com.gymapp.common.db.SqlStateErrorTranslator;

/**
 * 매 요청 세션 유효 검사(결정 D9, auth-constraint-design 결정 3의 목적 유지).
 *
 * <p>{@code Authorization: Bearer} 가 있으면 서명·발급자·만료·대상(member_app, V4 부터 admin_web 도)을 검증하고, 거래 한정 설정값으로
 * U·S 를 넘겨 회원 auth_current_session·관리자 admin_visit 로 세션 행이 살아 있는지 확인한다. 하나라도 실패하면 인증하지
 * 않은 요청으로 두고, 보호 경로는 진입점이 401 SESSION_INVALID 로 끝낸다. DB 장애는 세션 무효로 바꾸지 않고
 * 503 TEMPORARILY_UNAVAILABLE 로 끝낸다(07 2장 "장애를 무효로 해석하지 않는다").
 */
public class AuthSessionFilter extends OncePerRequestFilter {

	private static final String BEARER = "Bearer ";

	/** 접근 토큰 없이 부르는 관리자 인증 경로. */
	private static final Set<String> NO_BEARER = Set.of("/api/v1/admin/auth/refresh", "/api/v1/admin/auth/login",
			"/api/v1/admin/auth/otp/enrollment", "/api/v1/admin/auth/otp/verify");

	private final TokenService tokens;

	private final AuthRepository repository;

	private final SqlStateErrorTranslator translator;

	private final ErrorResponseWriter errors;

	private final Clock clock;

	public AuthSessionFilter(TokenService tokens, AuthRepository repository, SqlStateErrorTranslator translator,
			ErrorResponseWriter errors, Clock clock) {
		this.tokens = tokens;
		this.repository = repository;
		this.translator = translator;
		this.errors = errors;
		this.clock = clock;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		// 자동 갱신에 이전 접근 토큰이 함께 와도 마지막 활동 시각을 연장하지 않는다.
		String path = request.getServletPath();
		if (NO_BEARER.contains(path)) {
			chain.doFilter(request, response);
			return;
		}
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		if (header != null && header.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
			String token = header.substring(BEARER.length()).trim();
			Optional<TokenService.AccessClaims> claims = this.tokens.verify(token, TokenService.AUDIENCE_MEMBER);
			if (claims.isEmpty()) {
				// 관리자 웹 접근 토큰(V4 관리자 경로). 대상이 다르면 역할(ROLE_ADMIN_WEB)도 달라 회원 경로에 쓰지 못한다.
				claims = this.tokens.verify(token, TokenService.AUDIENCE_ADMIN);
			}
			if (claims.isPresent()) {
				AuthPrincipal principal = null;
				try {
					principal = this.repository.currentSession(
							new DbActor(claims.get().accountId(), claims.get().sessionId()), claims.get().audience(),
							this.clock.instant());
				}
				catch (DataAccessException ex) {
					ErrorCode code = this.translator.translate(ex);
					if (code != ErrorCode.SESSION_INVALID) {
						this.errors.write(response, code);
						return;
					}
				}
				if (principal != null) {
					if (principal.initialOnly() && !(path.equals("/api/v1/admin/auth/initial-password")
							|| path.equals("/api/v1/admin/auth/logout"))) {
						this.errors.write(response, ErrorCode.ACCESS_DENIED);
						return;
					}
					SecurityContext context = SecurityContextHolder.createEmptyContext();
					context.setAuthentication(new AuthSessionAuthentication(principal));
					SecurityContextHolder.setContext(context);
				}
			}
		}
		chain.doFilter(request, response);
	}

}
