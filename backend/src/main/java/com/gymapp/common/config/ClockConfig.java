package com.gymapp.common.config;

import java.time.Clock;
import java.time.ZoneId;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.gymapp.GymBackendApplication;

/** 서버 시계. 인증의 만료·재요청·최근 인증 판정과 토큰 시각에 쓰고, 시험은 이 빈을 바꿔 만료를 재현한다. */
@Configuration(proxyBeanMethods = false)
public class ClockConfig {

	@Bean
	Clock clock() {
		return Clock.system(ZoneId.of(GymBackendApplication.SERVICE_TIME_ZONE));
	}

}
