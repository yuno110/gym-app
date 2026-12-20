package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import com.gymapp.auth.sms.FakeSmsSender;
import com.gymapp.auth.sms.SmsConfig;
import com.gymapp.auth.sms.SmsSender;
import com.gymapp.auth.sms.UnconfiguredSmsSender;

/** 가짜 SMS 발송기가 운영 프로필에서 쓰이지 않는지(01 9장 개발 중 테스트). DB 없이 발송기 설정만 띄운다. */
class SmsProfileTest {

	@Configuration(proxyBeanMethods = false)
	@EnableConfigurationProperties(AuthProperties.class)
	static class PropertiesConfig {

	}

	private final ApplicationContextRunner runner = new ApplicationContextRunner()
		.withUserConfiguration(PropertiesConfig.class, SmsConfig.class)
		.withPropertyValues("gym.auth.sms.fake.enabled=true", "gym.auth.sms.fake.test-numbers.821000000001=123456");

	@Test
	void prodProfileNeverGetsFakeSender() {
		this.runner.withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("prod")).run(ctx -> {
			assertThat(ctx).doesNotHaveBean(FakeSmsSender.class);
			assertThat(ctx.getBean(SmsSender.class)).isInstanceOf(UnconfiguredSmsSender.class);
			assertThat(ctx.getBean(SmsSender.class).available()).isFalse();
			assertThat(ctx.getBean(SmsSender.class).fixedCodeFor("821000000001")).isEmpty();
		});
	}

	@Test
	void noProfileNeverGetsFakeSender() {
		this.runner.run(ctx -> assertThat(ctx.getBean(SmsSender.class)).isInstanceOf(UnconfiguredSmsSender.class));
	}

	@Test
	void localOrTestProfileWithFlagGetsFakeSender() {
		this.runner.withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("local")).run(ctx -> {
			assertThat(ctx.getBean(SmsSender.class)).isInstanceOf(FakeSmsSender.class);
			assertThat(ctx.getBean(SmsSender.class).fixedCodeFor("821000000001")).hasValue("123456");
		});
	}

	@Test
	void localProfileWithoutFlagGetsNoFakeSender() {
		new ApplicationContextRunner().withUserConfiguration(PropertiesConfig.class, SmsConfig.class)
			.withPropertyValues("gym.auth.sms.fake.enabled=false")
			.withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("local"))
			.run(ctx -> assertThat(ctx.getBean(SmsSender.class)).isInstanceOf(UnconfiguredSmsSender.class));
	}

	@Test
	void fakeSenderRefusesWhenProdProfileIsAlsoActive() {
		this.runner.withInitializer(ctx -> ctx.getEnvironment().setActiveProfiles("test", "prod"))
			.run(ctx -> assertThat(ctx).hasFailed());
	}

}
