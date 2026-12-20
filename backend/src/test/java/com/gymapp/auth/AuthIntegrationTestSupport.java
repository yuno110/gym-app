package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import com.gymapp.GymPostgresContainer;
import com.gymapp.auth.sms.FakeSmsSender;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 인증 통합 시험의 공통 부분: 일회용 PostgreSQL 17(V1·V2 적용), 앱은 gym_app 으로 접속, 시험 시계, HTTP 도우미.
 * 시험끼리 같은 DB 를 쓰므로 시험마다 새 번호를 쓴다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import(AuthTestConfig.class)
abstract class AuthIntegrationTestSupport {

	/** 시험 번호 대역 010-2xxx-xxxx 에서 겹치지 않게 뽑는다(테스트 번호 01000000001 과 다르다). */
	private static final AtomicInteger NEXT_PHONE = new AtomicInteger(20_000_000 + ThreadLocalRandom.current().nextInt(5_000_000));

	@DynamicPropertySource
	static void databaseProperties(DynamicPropertyRegistry registry) {
		GymPostgresContainer.register(registry);
	}

	@LocalServerPort
	int port;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	MutableClock clock;

	@Autowired
	FakeSmsSender sms;

	@Autowired
	MeterRegistry meters;

	final HttpClient http = HttpClient.newHttpClient();

	static String newPhone() {
		return "010" + NEXT_PHONE.getAndIncrement();
	}

	static String normalized(String phone) {
		return "82" + phone.substring(1);
	}

	record Reply(int status, JsonNode body, HttpResponse<String> raw) {

		String errorCode() {
			return this.body.path("error").path("code").asString();
		}

		JsonNode data() {
			return this.body.path("data");
		}

	}

	Reply call(String method, String path, String token, Object body) throws Exception {
		HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + this.port + path))
			.header("Content-Type", "application/json");
		if (token != null) {
			b.header("Authorization", "Bearer " + token);
		}
		String json = (body == null) ? "{}" : (body instanceof String s ? s : this.objectMapper.writeValueAsString(body));
		b.method(method, HttpRequest.BodyPublishers.ofString(json));
		HttpResponse<String> response = this.http.send(b.build(), HttpResponse.BodyHandlers.ofString());
		return new Reply(response.statusCode(), this.objectMapper.readTree(response.body()), response);
	}

	Reply post(String path, String token, Object body) throws Exception {
		return call("POST", path, token, body);
	}

	Reply sendOtp(String phone, String purpose) throws Exception {
		return post("/api/v1/auth/otp", null, Map.of("phone", phone, "purpose", purpose));
	}

	Reply verifyOtp(String phone, String code, String purpose) throws Exception {
		return post("/api/v1/auth/otp/verify", null, Map.of("phone", phone, "code", code, "purpose", purpose));
	}

	String lastCode(String phone, OtpPurpose purpose) {
		return this.sms.lastCode(normalized(phone), purpose).orElseThrow();
	}

	/** A1 → A2 성공까지. Login data 를 돌려준다. */
	JsonNode otpLogin(String phone, OtpPurpose purpose) throws Exception {
		Reply sent = sendOtp(phone, purpose.value());
		assertThat(sent.status()).as(sent.body().toString()).isEqualTo(200);
		Reply verified = verifyOtp(phone, lastCode(phone, purpose), purpose.value());
		assertThat(verified.status()).as(verified.body().toString()).isEqualTo(200);
		return verified.data();
	}

	Reply setPassword(String token, String password) throws Exception {
		return call("PUT", "/api/v1/auth/password", token, Map.of("password", password));
	}

	Reply passwordCheck(String token, String password) throws Exception {
		return post("/api/v1/auth/password-check", token, Map.of("password", password));
	}

	Reply login(String phone, String password) throws Exception {
		return post("/api/v1/auth/login", null, Map.of("phone", phone, "password", password));
	}

	Reply refresh(String refreshToken) throws Exception {
		return post("/api/v1/auth/refresh", null, Map.of("refreshToken", refreshToken));
	}

	Reply logout(String token) throws Exception {
		return post("/api/v1/auth/logout", token, Map.of("requestId", java.util.UUID.randomUUID().toString()));
	}

	/** 가입 흐름(A1 → A2 → A4)으로 비밀번호가 있는 계정을 만든다. 가입 세션의 Login 을 돌려준다. */
	JsonNode registerWithPassword(String phone, String password) throws Exception {
		JsonNode login = otpLogin(phone, OtpPurpose.SIGN_IN);
		Reply set = setPassword(login.path("accessToken").asString(), password);
		assertThat(set.status()).as(set.body().toString()).isEqualTo(200);
		return login;
	}

	/** Micrometer 계수기 gym.auth.*(태그 result)의 현재 값. 아직 없으면 0. */
	double counter(String name, String result) {
		Counter c = this.meters.find(name).tag("result", result).counter();
		return (c == null) ? 0 : c.count();
	}

	static long retryAfter(Reply reply) {
		return Long.parseLong(reply.raw().headers().firstValue("Retry-After").orElseThrow());
	}

	static void assertFailure(Reply reply, int status, String code) {
		assertThat(reply.status()).as(reply.body().toString()).isEqualTo(status);
		assertThat(reply.body().path("ok").asBoolean()).isFalse();
		assertThat(reply.body().path("data").isNull()).isTrue();
		assertThat(reply.errorCode()).isEqualTo(code);
	}

	static Connection deployConnection() throws SQLException {
		return DriverManager.getConnection(GymPostgresContainer.INSTANCE.getJdbcUrl(), GymPostgresContainer.DEPLOY_USER,
				GymPostgresContainer.DEPLOY_PASSWORD);
	}

	static Connection appConnection() throws SQLException {
		return DriverManager.getConnection(GymPostgresContainer.INSTANCE.getJdbcUrl(), GymPostgresContainer.APP_USER,
				GymPostgresContainer.APP_PASSWORD);
	}

}
