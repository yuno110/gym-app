package com.gymapp.push;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 푸시 발송 설정. 비밀값은 환경 변수로만 받는다. */
@ConfigurationProperties("gym.push")
public record PushProperties(boolean enabled, boolean worker, Duration interval, Duration lease, Duration connectTimeout,
		Duration requestTimeout, URI baseUrl, String accessToken, String referenceKeys) {

	public PushProperties {
		if (requestTimeout.multipliedBy(2).compareTo(lease) >= 0) {
			throw new IllegalArgumentException("gym.push.request-timeout은 lease의 절반보다 짧아야 합니다.");
		}
		boolean local = "127.0.0.1".equals(baseUrl.getHost()) || "localhost".equals(baseUrl.getHost());
		if (!"https".equals(baseUrl.getScheme()) && !local) {
			throw new IllegalArgumentException("gym.push.base-url은 https여야 합니다.");
		}
	}

	/** 비밀값을 빼고 적는다. */
	@Override
	public String toString() {
		return "PushProperties[enabled=" + this.enabled + ", worker=" + this.worker + "]";
	}

}
