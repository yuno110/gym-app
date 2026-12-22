package com.gymapp;

import java.util.TimeZone;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;

/**
 * gym-app 앱 서버 진입점.
 *
 * <p>패키지 구성: {@code com.gymapp} 아래 기능별 패키지. {@code common.api}(봉투·오류 코드),
 * {@code common.db}(주체 전달 거래·SQLSTATE 매핑), {@code common.config}(보안·시계), {@code auth}(자체 인증).
 * 업무 흐름 패키지는 다음 단계에서 더한다.
 *
 * <p>기본 사용자·생성 암호를 만드는 자동 설정은 끈다. 인증은 {@code auth} 패키지가 직접 구현한다.
 */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@ConfigurationPropertiesScan
public class GymBackendApplication {

	/** 서비스 시간대(결정 D11). 예약 작업·로그·JDBC 세션 시간대의 기본값이 된다. */
	public static final String SERVICE_TIME_ZONE = "Asia/Seoul";

	public static void main(String[] args) {
		TimeZone.setDefault(TimeZone.getTimeZone(SERVICE_TIME_ZONE));
		if (args.length > 0 && "admin-bootstrap".equals(args[0])) {
			com.gymapp.auth.AdminBootstrap.run(args);
			return;
		}
		SpringApplication.run(GymBackendApplication.class, args);
	}

}
