package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import com.gymapp.common.api.ErrorCode;
import com.sun.net.httpserver.HttpServer;

/** 실제 컨트롤러를 읽되 springdoc은 시험 JVM의 MockMvc에서만 사용한다. */
@Import(OpenApiContractTest.Metadata.class)
@TestPropertySource(properties = { "springdoc.paths-to-match=/api/v1/**", "springdoc.override-with-generic-response=false",
		"server.address=127.0.0.1", "logging.level.root=WARN", "logging.level.com.gymapp.auth.sms=OFF" })
class OpenApiContractTest extends BookingIntegrationTestSupport {

	@TestConfiguration(proxyBeanMethods = false)
	static class Metadata {

		@Bean
		OperationCustomizer sourceMethod() {
			return (operation, method) -> {
				operation.addExtension("x-handler", method.getBeanType().getSimpleName() + "." + method.getMethod().getName());
				return operation;
			};
		}

	}

	@Test
	void contract(@Autowired WebApplicationContext context,
			@Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mapping) throws Exception {
		String mode = System.getProperty("gym.contract.mode");
		assertThat(mode).isIn("check", "generate");
		// 필터를 따로 등록하지 않은 MockMvc에서만 내부 문서를 읽는다. 실제 HTTP에는 기존 denyAll을 유지한다.
		var response = MockMvcBuilders.webAppContextSetup(context).build()
			.perform(MockMvcRequestBuilders.get("/v3/api-docs")).andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(200);
		var spec = this.objectMapper.readTree(response.getContentAsByteArray());
		assertThat(spec.path("openapi").asString()).startsWith("3.1.");
		var routes = new TreeSet<String>();
		mapping.getHandlerMethods().forEach((key, handler) -> {
			if (handler.getBeanType().getPackageName().startsWith("com.gymapp.")) {
				key.getPatternValues().forEach(path -> key.getMethodsCondition().getMethods().forEach(method ->
					routes.add(method.name() + " " + path)));
			}
		});
		var documented = new TreeSet<String>();
		spec.path("paths").properties().forEach(path -> path.getValue().propertyNames().forEach(method ->
			documented.add(method.toUpperCase(java.util.Locale.ROOT) + " " + path.getKey())));
		assertThat(documented).hasSize(114).isEqualTo(routes);
		var errors = new LinkedHashMap<String, Object>();
		for (ErrorCode code : ErrorCode.values()) {
			errors.put(code.name(), Map.of("status", code.status().value(), "retryable", code.retryable()));
		}
		Path raw = Path.of("build", "contracts", "springdoc.json");
		Files.createDirectories(raw.getParent());
		this.objectMapper.writeValue(raw.toFile(), Map.of("spec", spec, "errors", errors));
		node("tools/generate.mjs", mode, Map.of());
		if ("check".equals(mode)) {
			assertFailure(call("GET", "/v3/api-docs", null, null), 401, "SESSION_INVALID");
			node("node_modules/typescript/bin/tsc", "--pretty", Map.of());
			HttpServer phone = phone();
			try {
				var input = new LinkedHashMap<>(fixtures());
				input.put("phonePort", phone.getAddress().getPort());
				node("build/smoke.js", "--http", input);
			}
			finally {
				phone.stop(0);
			}
		}
	}

	/** 계약 시험의 인증 앱. 응답의 QR 그림을 읽어 멈춘 시험 시계의 앞 구간·지금·다음 구간 번호를 준다. 비밀값은 주지 않는다. */
	private HttpServer phone() throws IOException {
		HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		server.createContext("/", exchange -> {
			try (exchange) {
				OtpApp app = OtpApp.scan(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.US_ASCII));
				byte[] codes = this.objectMapper.writeValueAsBytes(java.util.stream.IntStream.rangeClosed(-1, 1)
					.mapToObj(i -> app.code(this.clock.base(), i)).toList());
				exchange.sendResponseHeaders(200, codes.length);
				exchange.getResponseBody().write(codes);
			}
			catch (Exception ex) {
				throw new IOException("QR을 읽지 못함", ex);
			}
		});
		server.start();
		return server;
	}

	private Map<String, Object> fixtures() throws Exception {
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			exec(c, "set local role gym_op_release");
			exec(c, "select private.release_version('ios', 10, 12, 'https://example.invalid/store')");
			c.commit();
		}
		String operatorPassword = TemporaryPassword.generate();
		try (Connection c = deployConnection()) {
			AdminBootstrap.execute(c, "contract.operator", operatorPassword, false);
		}
		// 부여 시각은 DB 시계, 요청 시각은 멈춘 시험 시계다. 부여 뒤 요청이 되도록 다른 자료를 만들기 전에 맞춘다.
		// 초 단위를 지킨다(AuthTestConfig). 마이크로초 아래 자리가 섞이면 DB가 올림한 인증 시각이 멈춘 시계보다 뒤가 되어 REAUTH_REQUIRED가 난다.
		Instant granted;
		try (Connection c = deployConnection(); var row = c.createStatement().executeQuery("select clock_timestamp()")) {
			row.next();
			granted = row.getObject(1, OffsetDateTime.class).toInstant();
		}
		this.clock.advance(Duration.between(this.clock.base(), granted.truncatedTo(ChronoUnit.SECONDS).plusSeconds(1)));
		assertThat(this.clock.base()).isAfter(granted).isEqualTo(this.clock.base().truncatedTo(ChronoUnit.SECONDS));
		ensureTerms();
		var center = provisionCenter("계약 시험");
		String phone = newPhone();
		assertThat(sendOtp(phone, "sign_in").status()).isEqualTo(200);
		String nextPhone = "01000000001";
		var signup = Map.of("phone", phone, "code", lastCode(phone, OtpPurpose.SIGN_IN),
				"nextPhone", nextPhone, "nextCode", this.sms.fixedCodeFor(normalized(nextPhone)).orElseThrow());
		return Map.of("port", this.port, "centerId", center, "otherCenter", provisionCenter("다른 센터"),
				"operatorPassword", operatorPassword, "member", newMemberToken(), "share", TERM_CENTER_SHARE,
				"service", TERM_SERVICE, "privacy", TERM_PRIVACY, "today", today(), "signup", signup);
	}

	// 시험 세션은 표준 입력으로만 전달한다. 인자·파일·출력에 토큰을 넣지 않는다.
	private void node(String script, String argument, Map<String, Object> input) throws Exception {
		Process process = new ProcessBuilder("node", script, argument)
			.directory(Path.of("..", "contracts").toFile()).redirectErrorStream(true).start();
		try (var stdin = process.getOutputStream()) {
			stdin.write(this.objectMapper.writeValueAsBytes(input));
		}
		String log = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
		System.out.print(log);
		assertThat(process.waitFor()).as(script).isZero();
	}

}
