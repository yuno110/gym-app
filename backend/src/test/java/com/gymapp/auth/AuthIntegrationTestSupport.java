package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.IntFunction;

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
 * 인증·회원 통합 시험의 공통 부분: 일회용 PostgreSQL 17(V1~V3 적용), 앱은 gym_app 으로 접속, 시험 시계, HTTP 도우미.
 * 시험끼리 같은 DB 를 쓰므로 시험마다 새 번호를 쓴다. 가입용 현행 약관(service·privacy)은 처음 쓸 때 배포 계정으로 한 번 넣는다
 * (게시 함수 publish_terms 는 다음 단계라 운영자 SQL 과 같은 방식).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Import(AuthTestConfig.class)
abstract class AuthIntegrationTestSupport {

	/** 시험용 현행 가입 약관. 적용 시각은 시험 시계보다 충분히 이르다. 더 새 버전은 넣지 않는다(다른 시험의 현행이 바뀜). */
	static final UUID TERM_SERVICE = UUID.fromString("00000000-0000-4000-8000-00000000a001");

	static final UUID TERM_PRIVACY = UUID.fromString("00000000-0000-4000-8000-00000000a002");

	/** 현행보다 이른 옛 버전(TERMS_CHANGED 시험용)과 가입에 쓰지 않는 center_share. */
	static final UUID TERM_SERVICE_OLD = UUID.fromString("00000000-0000-4000-8000-00000000a003");

	static final UUID TERM_CENTER_SHARE = UUID.fromString("00000000-0000-4000-8000-00000000a004");

	static final String PROFILE_NAME = "한가람";

	static final String PROFILE_BIRTH = "2000-05-10";

	private static final AtomicBoolean TERMS_READY = new AtomicBoolean();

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

	Reply logout(String token, UUID deviceId) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("requestId", UUID.randomUUID().toString());
		body.put("deviceId", (deviceId == null) ? null : deviceId.toString());
		return post("/api/v1/auth/logout", token, body);
	}

	static synchronized void ensureTerms() throws SQLException {
		if (TERMS_READY.get()) {
			return;
		}
		try (Connection c = deployConnection(); Statement s = c.createStatement()) {
			s.execute("""
					insert into app.terms (id, kind, version, document_url, effective_at, is_required) values
					  ('%s', 'service', 'test-v1', 'https://example.org/terms/service/v1.html', '2020-01-01T00:00:00+09:00', true),
					  ('%s', 'privacy', 'test-v1', 'https://example.org/terms/privacy/v1.html', '2020-01-01T00:00:00+09:00', true),
					  ('%s', 'service', 'test-v0', 'https://example.org/terms/service/v0.html', '2019-01-01T00:00:00+09:00', true),
					  ('%s', 'center_share', 'test-v1', 'https://example.org/terms/center_share/v1.html',
					   '2020-01-01T00:00:00+09:00', true)
					on conflict do nothing""".formatted(TERM_SERVICE, TERM_PRIVACY, TERM_SERVICE_OLD, TERM_CENTER_SHARE));
		}
		TERMS_READY.set(true);
	}

	Reply signupStatus(String token) throws Exception {
		return call("GET", "/api/v1/me/signup-status", token, null);
	}

	Reply completeSignup(String token, Object body) throws Exception {
		ensureTerms();
		return post("/api/v1/me/signup", token, body);
	}

	static Map<String, Object> signupBody(UUID requestId) {
		return signupBody(PROFILE_NAME, PROFILE_BIRTH, "female", List.of(TERM_SERVICE.toString(), TERM_PRIVACY.toString()),
				requestId);
	}

	static Map<String, Object> signupBody(String name, String birthDate, String gender, List<String> termIds,
			UUID requestId) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("name", name);
		body.put("birthDate", birthDate);
		body.put("gender", gender);
		body.put("termIds", termIds);
		body.put("requestId", requestId.toString());
		return body;
	}

	Reply registerDevice(String token, String deviceToken, String platform, boolean reset, UUID requestId)
			throws Exception {
		return call("PUT", "/api/v1/me/devices", token,
				Map.of("token", deviceToken, "platform", platform, "reset", reset, "requestId", requestId.toString()));
	}

	Reply withdraw(String token) throws Exception {
		return call("DELETE", "/api/v1/me", token, Map.of("requestId", UUID.randomUUID().toString()));
	}

	/**
	 * 가입 흐름 전체(A1 → A2 → A4 → 03)로 가입을 마친 회원을 만든다. 가입 세션의 Login 에 memberId 를 더해 돌려준다.
	 */
	JsonNode registerMember(String phone, String password) throws Exception {
		JsonNode login = registerWithPassword(phone, password);
		Reply done = completeSignup(login.path("accessToken").asString(), signupBody(UUID.randomUUID()));
		assertThat(done.status()).as(done.body().toString()).isEqualTo(200);
		((tools.jackson.databind.node.ObjectNode) login).put("memberId", done.data().path("memberId").asString());
		return login;
	}

	/** 가입 흐름(A1 → A2 → A4)으로 비밀번호가 있는 계정을 만든다. 가입 세션의 Login 을 돌려준다. */
	JsonNode registerWithPassword(String phone, String password) throws Exception {
		JsonNode login = otpLogin(phone, OtpPurpose.SIGN_IN);
		Reply set = setPassword(login.path("accessToken").asString(), password);
		assertThat(set.status()).as(set.body().toString()).isEqualTo(200);
		return login;
	}

	/** HTTP 호출 하나. 동시 실행 도우미에 넘긴다. */
	interface Call {

		Reply run() throws Exception;

	}

	/**
	 * n 개의 호출을 실제 스레드 n 개에서 동시에 시작한다. 모든 스레드가 준비된 뒤 한 신호(CountDownLatch)로 함께 출발시키고,
	 * 결과를 입력 순서대로 돌려준다.
	 */
	List<Reply> concurrently(int n, IntFunction<Call> calls) throws Exception {
		ExecutorService pool = Executors.newFixedThreadPool(n);
		try {
			CountDownLatch ready = new CountDownLatch(n);
			CountDownLatch start = new CountDownLatch(1);
			List<Future<Reply>> futures = new ArrayList<>();
			for (int i = 0; i < n; i++) {
				Call call = calls.apply(i);
				Callable<Reply> task = () -> {
					ready.countDown();
					start.await();
					return call.run();
				};
				futures.add(pool.submit(task));
			}
			assertThat(ready.await(30, TimeUnit.SECONDS)).isTrue();
			start.countDown();
			List<Reply> replies = new ArrayList<>();
			for (Future<Reply> f : futures) {
				replies.add(f.get(60, TimeUnit.SECONDS));
			}
			return replies;
		}
		finally {
			pool.shutdownNow();
		}
	}

	interface Burst {

		List<Reply> run() throws Exception;

	}

	/** 시험 시계를 요청마다 0~50ms 앞당기도록 흔든 채 실행한다(끝나면 끈다). */
	List<Reply> withJitter(Burst burst) throws Exception {
		this.clock.jitter(java.time.Duration.ofMillis(50));
		try {
			return burst.run();
		}
		finally {
			this.clock.jitter(java.time.Duration.ZERO);
		}
	}

	static long countStatus(List<Reply> replies, int status) {
		return replies.stream().filter(r -> r.status() == status).count();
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
