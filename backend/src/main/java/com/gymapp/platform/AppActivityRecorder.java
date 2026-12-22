package com.gymapp.platform;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import io.micrometer.core.instrument.MeterRegistry;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.SqlStateErrorTranslator;

/**
 * 앱 관리자의 요청 한 번을 활동 기록(45) 한 행으로 남긴다. 성공한 변경은 DB 트리거가 업무와 같은 거래에서 같은 ID로 이미 적었다.
 * 여기서는 조회, 거절, 오류, 재전송을 업무 거래가 끝난 뒤 따로 적는다. 저장에 실패해도 응답은 바꾸지 않고 로그와 측정값으로 알린다.
 */
@Component
class AppActivityRecorder implements HandlerInterceptor, WebMvcConfigurer {

	static final String UNRECORDED = "gym.app_activity.unrecorded";

	private static final String STARTED = AppActivityRecorder.class.getName() + ".started";

	private static final Logger log = LoggerFactory.getLogger(AppActivityRecorder.class);

	private final ActorTransactions transactions;

	private final Clock clock;

	private final MeterRegistry meters;

	AppActivityRecorder(ActorTransactions transactions, Clock clock, MeterRegistry meters) {
		this.transactions = transactions;
		this.clock = clock;
		this.meters = meters;
		// 한 번도 실패하지 않았을 때도 0으로 보이게 미리 만든다.
		meters.counter(UNRECORDED);
	}

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		// 누구나 부르는 공개 경로(앱 버전, 회원 로그인)는 앱 관리자의 업무가 아니다. X8은 EXCLUDED에 있다.
		registry.addInterceptor(this).addPathPatterns("/api/v1/admin/**");
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (appAdmin() != null) {
			request.setAttribute(STARTED, this.clock.instant().atOffset(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS));
		}
		return true;
	}

	@Override
	public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
		AuthPrincipal principal = appAdmin();
		if (principal == null || !(request.getAttribute(STARTED) instanceof OffsetDateTime at)) {
			return;
		}
		String route = request.getMethod() + " " + request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
		if (AppActivityRoutes.EXCLUDED.contains(route)) {
			return;
		}
		String operation = AppActivityRoutes.RECORDED.get(route);
		boolean success = ex == null && response.getStatus() >= 200 && response.getStatus() < 300;
		UUID center = center(request);
		try {
			if (operation == null) {
				throw new IllegalStateException("분류되지 않은 경로");
			}
			this.transactions.anonymous(jdbc -> jdbc.sql("select private.record_app_activity(?,?,?,?,?,?,?)::text")
				.params(principal.activityId(), at, principal.accountId(), principal.qualificationId(), operation, success, center)
				.query((rs, n) -> n).single());
		}
		catch (RuntimeException failure) {
			this.meters.counter(UNRECORDED).increment();
			// 복원에 필요한 값만 남긴다. 예외 메시지와 요청 내용은 적지 않는다. 경로는 ID가 빠진 틀이다.
			log.error("활동 기록 저장 실패 event={} at={} account={} route={} success={} center={} sqlState={} type={}",
					principal.activityId(), at, principal.accountId(), route, success, center,
					SqlStateErrorTranslator.sqlState(failure), failure.getClass().getSimpleName());
		}
	}

	/** 앱 관리자의 요청이면 주체, 아니면 null. 직원과 회원은 여기서 끝난다. */
	private static AuthPrincipal appAdmin() {
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		return authentication != null && authentication.getPrincipal() instanceof AuthPrincipal principal
				&& principal.activityId() != null ? principal : null;
	}

	/** 경로에 적힌 센터. UUID가 아니면 남기지 않는다. 실제로 있는 센터인지는 DB가 본다. */
	private static UUID center(HttpServletRequest request) {
		Object variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
		if (!(variables instanceof Map<?, ?> map) || !(map.get("centerId") instanceof String text)) {
			return null;
		}
		try {
			return UUID.fromString(text);
		}
		catch (IllegalArgumentException ex) {
			return null;
		}
	}

}
