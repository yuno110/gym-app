package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.OutputStream;
import java.net.Socket;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** 요청 본문 1MB 상한. 길이를 알린 요청과 알리지 않은(chunked) 요청 모두 끝까지 받기 전에 거절한다. */
class RequestBodyLimitIntegrationTest extends AuthIntegrationTestSupport {

	private static final int LIMIT = 1024 * 1024;

	private static final String LOGIN = "/api/v1/auth/login";

	/** 300MB라고 알리고 몇 바이트만 보낸 채 멈춰도 답이 온다. */
	@Test
	void declaredLengthIsRejectedBeforeTheBodyArrives() throws Exception {
		try (Socket socket = open("Content-Length: " + 300L * LIMIT)) {
			socket.getOutputStream().write("{\"phone\"".getBytes(StandardCharsets.UTF_8));
			assertRejected(socket);
		}
	}

	/** 끝을 알리는 조각을 보내지 않았으므로, 답이 왔다면 다 읽기 전에 거절한 것이다. */
	@Test
	void chunkedBodyIsRejectedAsSoonAsItPassesTheLimit() throws Exception {
		try (Socket socket = open("Transfer-Encoding: chunked")) {
			OutputStream out = socket.getOutputStream();
			byte[] spaces = " ".repeat(LIMIT / 4).getBytes(StandardCharsets.UTF_8);
			for (int i = 0; i < 5; i++) {
				out.write((Integer.toHexString(spaces.length) + "\r\n").getBytes(StandardCharsets.UTF_8));
				out.write(spaces);
				out.write("\r\n".getBytes(StandardCharsets.UTF_8));
			}
			out.flush();
			assertRejected(socket);
		}
	}

	@Test
	void bodyAtTheLimitStillWorksAndOneMoreByteDoesNot() throws Exception {
		String phone = newPhone();
		registerMember(phone, "Abc12345!");
		String json = this.objectMapper.writeValueAsString(Map.of("phone", phone, "password", "Abc12345!"));
		String full = json + " ".repeat(LIMIT - json.length());
		assertThat(post(LOGIN, null, full).status()).isEqualTo(200);
		assertThat(chunked(full).statusCode()).isEqualTo(200);
		assertFailure(post(LOGIN, null, full + " "), 400, "INVALID_INPUT");
		assertThat(chunked(full + " ").statusCode()).isEqualTo(400);
	}

	private HttpResponse<String> chunked(String body) throws Exception {
		byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
		return this.http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + this.port + LOGIN))
			.version(java.net.http.HttpClient.Version.HTTP_1_1)
			.header("Content-Type", "application/json")
			.POST(HttpRequest.BodyPublishers.ofInputStream(() -> new java.io.ByteArrayInputStream(bytes)))
			.build(), HttpResponse.BodyHandlers.ofString());
	}

	private Socket open(String lengthHeader) throws Exception {
		Socket socket = new Socket("localhost", this.port);
		socket.setSoTimeout(10_000);
		socket.getOutputStream()
			.write(("POST " + LOGIN + " HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n" + lengthHeader
					+ "\r\n\r\n")
				.getBytes(StandardCharsets.UTF_8));
		return socket;
	}

	private void assertRejected(Socket socket) throws Exception {
		StringBuilder reply = new StringBuilder();
		byte[] buffer = new byte[4096];
		while (!reply.toString().contains("INVALID_INPUT")) {
			int n = socket.getInputStream().read(buffer);
			assertThat(n).as("받은 답: %s", reply).isPositive();
			reply.append(new String(buffer, 0, n, StandardCharsets.UTF_8));
		}
		assertThat(reply.toString()).startsWith("HTTP/1.1 400");
		String text = reply.substring(reply.indexOf("{"), reply.lastIndexOf("}") + 1);
		JsonNode body = this.objectMapper.readTree(text);
		assertThat(body.path("ok").asBoolean()).isFalse();
		assertThat(body.path("error").path("code").asString()).isEqualTo("INVALID_INPUT");
	}

}
