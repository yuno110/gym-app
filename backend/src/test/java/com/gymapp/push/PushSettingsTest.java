package com.gymapp.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;

/** 스프링 없이 확인하는 설정과 참조. */
class PushSettingsTest {

	private static final String KEY2 = Base64.getEncoder().encodeToString(new byte[32]);

	private static PushProperties settings(boolean enabled, String url, String token, String keys, int timeoutSeconds) {
		return new PushProperties(enabled, true, Duration.ofSeconds(5), Duration.ofSeconds(60), Duration.ofSeconds(5),
				Duration.ofSeconds(timeoutSeconds), URI.create(url), token, keys);
	}

	@Test
	void deliveryIsOffByDefaultAndSecretsComeOnlyFromTheEnvironment() throws Exception {
		var yaml = new YamlPropertySourceLoader().load("main", new ClassPathResource("application.yml")).getFirst();
		assertThat(yaml.getProperty("gym.push.enabled")).hasToString("${GYM_PUSH_ENABLED:false}");
		assertThat(yaml.getProperty("gym.push.access-token")).hasToString("${GYM_EXPO_ACCESS_TOKEN:}");
		assertThat(yaml.getProperty("gym.push.reference-keys")).hasToString("${GYM_PUSH_REFERENCE_KEYS:}");
		assertThat(yaml.getProperty("spring.datasource.hikari.connection-init-sql")).asString().contains("${gym.push.enabled}");
	}

	@Test
	void misconfigurationStopsStartupWithoutPrintingSecrets() {
		assertThatThrownBy(() -> settings(false, "http://example.invalid", "", "", 20)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> settings(false, "https://example.invalid", "", "", 30)).isInstanceOf(IllegalArgumentException.class);
		for (String keys : new String[] { "", "1:short", "x", "1:" + KEY2 + ",1:" + KEY2 }) {
			assertThatThrownBy(() -> new PushReference(settings(true, "https://example.invalid", "", keys, 20)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("GYM_PUSH_REFERENCE_KEYS").message().doesNotContain(KEY2);
		}
		assertThat(new PushReference(settings(false, "https://example.invalid", "", "", 20)).open("AAAA")).isEmpty();
		assertThat(settings(true, "https://example.invalid", "secret-token", "1:" + KEY2, 20).toString())
			.doesNotContain("secret-token").doesNotContain(KEY2);
	}

	@Test
	void referencesAreRandomOpaqueAndSurviveKeyRotation() {
		var old = new PushReference(settings(true, "https://example.invalid", "", "1:" + KEY2, 20));
		var target = new PushReference.Target(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				Instant.parse("2026-12-23T01:02:03.123456Z"), Instant.parse("2026-12-24T01:02:03.654321Z"));
		String first = old.seal(target);
		assertThat(first).isNotEqualTo(old.seal(target)).matches("[A-Za-z0-9_-]{100,200}");
		assertThat(old.open(first)).contains(target);
		String other = Base64.getEncoder().encodeToString(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
				22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32 });
		var rotated = new PushReference(settings(true, "https://example.invalid", "", "2:" + other + ",1:" + KEY2, 20));
		assertThat(rotated.open(first)).contains(target);
		assertThat(old.open(rotated.seal(target))).isEmpty();
		assertThat(new PushReference(settings(true, "https://example.invalid", "", "1:" + other, 20)).open(first)).isEmpty();
		char last = first.charAt(20);
		String broken = first.substring(0, 20) + (last == 'A' ? 'B' : 'A') + first.substring(21);
		for (String bad : new String[] { broken, first.substring(1), "", "한글", first + "AA", "=" }) {
			assertThat(old.open(bad)).as(bad).isEmpty();
		}
	}

}
