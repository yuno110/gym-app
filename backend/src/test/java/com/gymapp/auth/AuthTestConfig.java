package com.gymapp.auth;

import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** 인증 시험 공통 설정: 앱의 Clock 을 움직일 수 있는 시험 시계로 바꾼다. */
@TestConfiguration(proxyBeanMethods = false)
public class AuthTestConfig {

	@Bean
	@Primary
	MutableClock testClock() {
		// DB(마이크로초)와 JWT(초) 정밀도에 맞춰 초 단위에서 시작한다.
		return new MutableClock(Instant.now().truncatedTo(ChronoUnit.SECONDS), ZoneId.of("Asia/Seoul"));
	}

}
