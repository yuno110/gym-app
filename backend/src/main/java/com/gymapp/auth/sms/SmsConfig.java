package com.gymapp.auth.sms;

import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

import com.gymapp.auth.AuthProperties;

/**
 * 발송기 선택. 가짜 발송기는 local·test 프로필이면서 {@code gym.auth.sms.fake.enabled=true} 일 때만 만든다(01 9장
 * "켜는 방법은 골격 단계에서 확정" → 프로필 + 설정 키 두 조건으로 확정). 그 밖에는 {@link UnconfiguredSmsSender}.
 */
@Configuration(proxyBeanMethods = false)
public class SmsConfig {

	@Bean
	@Profile({ "local", "test" })
	@ConditionalOnProperty(name = "gym.auth.sms.fake.enabled", havingValue = "true")
	FakeSmsSender fakeSmsSender(AuthProperties properties, Environment environment) {
		return new FakeSmsSender(properties.sms().fake().testNumbers(), environment);
	}

	@Bean
	@ConditionalOnMissingBean(SmsSender.class)
	SmsSender unconfiguredSmsSender() {
		return new UnconfiguredSmsSender();
	}

}
