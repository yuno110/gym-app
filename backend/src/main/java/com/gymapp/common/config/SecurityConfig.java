package com.gymapp.common.config;

import java.time.Clock;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;

import org.springframework.boot.health.actuate.endpoint.HealthEndpoint;
import org.springframework.boot.security.autoconfigure.actuate.web.servlet.EndpointRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import com.gymapp.auth.AdminBrowserFilter;
import com.gymapp.auth.AuthProperties;
import com.gymapp.auth.AuthRepository;
import com.gymapp.auth.AuthSessionFilter;
import com.gymapp.auth.TokenService;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.api.ErrorResponseWriter;
import com.gymapp.common.db.SqlStateErrorTranslator;

/**
 * 보안 설정. 헬스 체크와 공개 엔드포인트(X1·01·A1·A2·A3·A5)만 익명으로 열고, A4·password-check·A6·E1 과 회원 경로
 * (X2·02·03·04·28·32·34, V4 의 05~10)는 세션 검사를 통과한 회원 앱 접근 토큰, V4 관리자 경로(X3·35·36·37·X4)는 관리자 웹 접근 토큰이
 * 필요하다(가입 완료 여부는 각 DB 함수가 판정한다). V9 의 X8 결과 확인은 두 토큰 모두 받는다. 그 밖의 경로는 모두 거절한다. 서버 세션·폼 로그인·HTTP Basic·CSRF 토큰은 쓰지 않는다
 * (관리자 인증 변경에는 AdminBrowserFilter가 출처·사용자 지정 헤더를 강제한다).
 *
 * <p>비밀번호 해시는 BCrypt(강도 설정값, 기본 12)로 정했다: Spring Security 기본 제공이라 의존성을 늘리지 않고
 * 전환 전 Supabase Auth 도 bcrypt 였다. 72바이트 제한은 {@link com.gymapp.auth.PasswordPolicy} 가 먼저 막는다.
 */
@Configuration(proxyBeanMethods = false)
public class SecurityConfig {

	@Bean
	PasswordEncoder passwordEncoder(AuthProperties properties) {
		return new BCryptPasswordEncoder(properties.password().bcryptStrength());
	}

	@Bean
	SecurityFilterChain securityFilterChain(HttpSecurity http, TokenService tokens, AuthRepository repository,
			SqlStateErrorTranslator translator, ErrorResponseWriter errors, Clock clock,
			@Value("${gym.admin-origins:}") List<String> origins) throws Exception {
		http
			.authorizeHttpRequests(auth -> auth
				.requestMatchers(EndpointRequest.to(HealthEndpoint.class)).permitAll()
				.requestMatchers(HttpMethod.GET, "/api/v1/app-versions/*").permitAll()
				.requestMatchers(HttpMethod.POST, "/api/v1/auth/otp", "/api/v1/auth/otp/verify", "/api/v1/auth/login",
						"/api/v1/auth/refresh", "/api/v1/auth/phone-status").permitAll()
				.requestMatchers(HttpMethod.PUT, "/api/v1/auth/password").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/auth/password-check", "/api/v1/auth/logout",
						"/api/v1/auth/phone-change", "/api/v1/me/signup").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.GET, "/api/v1/me", "/api/v1/me/signup-status",
						"/api/v1/me/notifications").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.PUT, "/api/v1/me/devices", "/api/v1/me/profile").hasRole("MEMBER_APP")
				// V37 푸시 설정(07 6절 31)과 받은 신호의 내용 확인(E6·E7)
				.requestMatchers(HttpMethod.PUT, "/api/v1/me/push-preferences").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.GET, "/api/v1/me/push/deliveries", "/api/v1/me/push/pending").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.DELETE, "/api/v1/me").hasRole("MEMBER_APP")
				// V4 센터·신청(07 4장 05~10)
				.requestMatchers(HttpMethod.GET, "/api/v1/centers", "/api/v1/me/centers").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/centers/*/join-requests",
						"/api/v1/centers/*/join-requests/*/cancel").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.DELETE, "/api/v1/centers/*/join-requests/*").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.PUT, "/api/v1/me/centers/order").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/login", "/api/v1/admin/auth/refresh").permitAll()
				// V35 앱 관리자 인증 앱. 등록·확인은 로그인 시도와 전용 쿠키로, 교체와 상태는 번호 확인을 마친 세션으로 받는다
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/otp/enrollment", "/api/v1/admin/auth/otp/verify")
				.permitAll()
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/otp/replacements",
						"/api/v1/admin/auth/otp/replacements/confirm", "/api/v1/admin/auth/otp/replacements/cancel")
				.hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/auth/otp/status").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/auth/me", "/api/v1/admin/me/centers").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/platform/centers", "/api/v1/admin/platform/centers/*",
						"/api/v1/admin/platform/accounts",
						"/api/v1/admin/platform/accounts/*", "/api/v1/admin/centers/*/coaches",
						"/api/v1/admin/centers/*/coaches/*", "/api/v1/admin/centers/*/staff-history").hasRole("ADMIN_WEB")
				// V27 센터 활동 이력 Y9. 관리자 웹 접근 토큰만
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/activities",
						"/api/v1/admin/centers/*/activities/*").hasRole("ADMIN_WEB")
				// V28 기본 조회 Y6·Y2·Y1. Y1은 검색 값을 본문으로 받는 읽기 전용 POST다
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/class-types",
						"/api/v1/admin/centers/*/classes").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/members/query").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/platform/centers", "/api/v1/admin/platform/centers/*/head",
						"/api/v1/admin/platform/centers/*/suspend", "/api/v1/admin/platform/centers/*/resume",
						"/api/v1/admin/platform/accounts/*/reset", "/api/v1/admin/centers/*/coaches",
						"/api/v1/admin/centers/*/coaches/*/reset", "/api/v1/admin/centers/*/coaches/*/deactivate",
						"/api/v1/admin/centers/*/coaches/*/reactivate").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/platform/centers/*",
						"/api/v1/admin/centers/*/coaches/*/permissions").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/auth/password-check", "/api/v1/admin/auth/logout")
					.hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/auth/password", "/api/v1/admin/auth/initial-password")
					.hasRole("ADMIN_WEB")
				// V4 관리자 신청 처리(07 7장 X3·35·36·37·X4). 관리자 웹 접근 토큰만
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/join-requests",
						"/api/v1/admin/centers/*/join-requests/*/link-candidates",
						"/api/v1/admin/centers/*/join-requests/*/link").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/join-requests/*/approve",
						"/api/v1/admin/centers/*/join-requests/*/reject").hasRole("ADMIN_WEB")
				// V5 수업·예약·수강권(07 5장 13·14·16·17·18·22~25). 회원 앱 접근 토큰만
				.requestMatchers(HttpMethod.GET, "/api/v1/centers/*/classes", "/api/v1/classes/*",
						"/api/v1/centers/*/my-bookings", "/api/v1/centers/*/passes", "/api/v1/passes/*/history")
				.hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/bookings", "/api/v1/bookings/*/cancel", "/api/v1/waitlist",
						"/api/v1/waitlist/*/cancel").hasRole("MEMBER_APP")
				// V5 관리자 수업·수강권(07 7장 40·41·45). 관리자 웹 접근 토큰만
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/class-types", "/api/v1/admin/centers/*/classes",
						"/api/v1/admin/centers/*/passes").hasRole("ADMIN_WEB")
				// V8 센터 연결 끊기: 회원 11·12(회원 앱), 관리자 38(관리자 웹)
				.requestMatchers(HttpMethod.GET, "/api/v1/centers/*/disconnect-preview").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/centers/*/disconnect").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/members/*/disconnect").hasRole("ADMIN_WEB")
				// V9 조회: 회원 15(회원 앱), 관리자 X5·X6(관리자 웹), 결과 확인 X8(두 토큰 모두. 주체 종류는 DB 가 동작과 대조)
				.requestMatchers(HttpMethod.GET, "/api/v1/centers/*/calendar").hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/members/*",
						"/api/v1/admin/centers/*/classes/*/roster").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/command-results/query").hasAnyRole("MEMBER_APP", "ADMIN_WEB")
				// V10 홀딩(회원 19~21, 회원 앱)과 수강권 변경·대리 처리(관리자 46~52, 관리자 웹)
				.requestMatchers(HttpMethod.POST, "/api/v1/passes/*/holds", "/api/v1/holds/*/cancel", "/api/v1/holds/*/end")
				.hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/passes/*/revoke",
						"/api/v1/admin/centers/*/passes/*/use-adjustments", "/api/v1/admin/centers/*/holds/*/cancel",
						"/api/v1/admin/centers/*/bookings", "/api/v1/admin/centers/*/bookings/*/cancel",
						"/api/v1/admin/centers/*/waitlist/*/cancel").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/centers/*/passes/*/end-date").hasRole("ADMIN_WEB")
				// V29 출석 입력·정정(53), 오늘 현황(Y8), 승인 대기 건수
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/centers/*/bookings/*/attendance").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/dashboard/today",
						"/api/v1/admin/centers/*/join-requests/pending-count").hasRole("ADMIN_WEB")
				// V31 수업 수정(42)·정원 변경(43)·폐강(44)
				.requestMatchers(HttpMethod.PATCH, "/api/v1/admin/centers/*/classes/*").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/centers/*/classes/*/capacity").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/classes/*/cancel").hasRole("ADMIN_WEB")
				// V32 대신 홀딩 신청(Y10)
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/passes/*/holds").hasRole("ADMIN_WEB")
				// V33 공지(회원 26·27, 관리자 26·27·54)와 알림 읽음(29·30)
				.requestMatchers(HttpMethod.GET, "/api/v1/centers/*/announcements", "/api/v1/centers/*/announcements/*")
				.hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.POST, "/api/v1/me/notifications/*/read", "/api/v1/me/notifications/read-all")
				.hasRole("MEMBER_APP")
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/announcements",
						"/api/v1/admin/centers/*/announcements/*").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/announcements").hasRole("ADMIN_WEB")
				// V38 공지 수정과 삭제
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/centers/*/announcements/*").hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/announcements/*/delete").hasRole("ADMIN_WEB")
				// V34 센터 설정(Y7·39)과 수업 템플릿(TM1~4)
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/centers/*/settings", "/api/v1/admin/centers/*/class-templates")
				.hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.PUT, "/api/v1/admin/centers/*/settings", "/api/v1/admin/centers/*/class-templates/*")
				.hasRole("ADMIN_WEB")
				.requestMatchers(HttpMethod.POST, "/api/v1/admin/centers/*/class-templates",
						"/api/v1/admin/centers/*/class-templates/*/delete").hasRole("ADMIN_WEB")
				// V36 앱 관리자 본인의 로그인 이력과 활동 기록
				.requestMatchers(HttpMethod.GET, "/api/v1/admin/platform/login-history",
						"/api/v1/admin/platform/activity-history").hasRole("ADMIN_WEB")
				.anyRequest().denyAll())
			.addFilterBefore(new AuthSessionFilter(tokens, repository, translator, errors, clock),
					UsernamePasswordAuthenticationFilter.class)
			.addFilterBefore(new AdminBrowserFilter(origins, errors), AuthSessionFilter.class)
			.exceptionHandling(ex -> ex
				.authenticationEntryPoint((request, response, e) -> errors.write(response, ErrorCode.SESSION_INVALID))
				.accessDeniedHandler((request, response, e) -> errors.write(response, ErrorCode.ACCESS_DENIED)))
			.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.csrf(csrf -> csrf.disable())
			.formLogin(form -> form.disable())
			.httpBasic(basic -> basic.disable())
			.logout(logout -> logout.disable())
			.requestCache(cache -> cache.disable());
		return http.build();
	}

}
