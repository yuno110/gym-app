package com.gymapp;

import java.util.TimeZone;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration;

/**
 * gym-app 앱 서버 진입점.
 *
 * <p>패키지 구성(골격 단계 제안): {@code com.gymapp} 아래에 기능별 패키지를 둔다.
 * 지금은 공통 설정({@code common.config})만 있고, 다음 단계에서 {@code auth}(자체 인증),
 * 업무 흐름 패키지를 더한다.
 *
 * <p>기본 사용자·생성 암호를 만드는 자동 설정은 끈다. 자체 인증은 다음 단계에서 직접 구현한다.
 */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class GymBackendApplication {

	/** 서비스 시간대(결정 D11). 예약 작업·로그·JDBC 세션 시간대의 기본값이 된다. */
	public static final String SERVICE_TIME_ZONE = "Asia/Seoul";

	public static void main(String[] args) {
		TimeZone.setDefault(TimeZone.getTimeZone(SERVICE_TIME_ZONE));
		SpringApplication.run(GymBackendApplication.class, args);
	}

}
