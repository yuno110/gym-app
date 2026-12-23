package com.gymapp.auth;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.Executors;
import java.util.function.Function;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 로컬 가짜 Expo. 공식 문서(2026-12-23 확인)의 요청·티켓·영수증 모양을 따른다. 정해 둔 답이 없으면 모두 받아들인다.
 */
final class FakeExpo {

	/** 요청 하나를 직접 처리한다. */
	interface Script {

		void answer(HttpExchange exchange, JsonNode body) throws Exception;

	}

	record Hit(String path, String authorization, String body) {
	}

	final ObjectMapper mapper = new ObjectMapper();

	final List<Hit> hits = Collections.synchronizedList(new ArrayList<>());

	/** 앞에서부터 요청 하나에 하나씩 쓴다. */
	final Deque<Script> scripts = new ConcurrentLinkedDeque<>();

	/** 토큰마다 티켓 대신 돌려줄 오류 코드. */
	final Map<String, String> ticketErrors = new ConcurrentHashMap<>();

	/** 티켓별 영수증. "ok"이거나 오류 코드다. */
	final Map<String, String> receipts = new ConcurrentHashMap<>();

	private final HttpServer server;

	FakeExpo() {
		try {
			this.server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 50);
		}
		catch (IOException ex) {
			throw new IllegalStateException(ex);
		}
		this.server.setExecutor(Executors.newCachedThreadPool(Thread.ofPlatform().daemon().factory()));
		this.server.createContext("/", exchange -> {
			try (exchange) {
				String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
				this.hits.add(new Hit(exchange.getRequestURI().getPath(), exchange.getRequestHeaders().getFirst("Authorization"), body));
				Script script = this.scripts.poll();
				JsonNode json = this.mapper.readTree(body);
				if (script != null) {
					script.answer(exchange, json);
				}
				else if (exchange.getRequestURI().getPath().endsWith("/getReceipts")) {
					reply(exchange, 200, Map.of("data", receipts(json)));
				}
				else {
					reply(exchange, 200, Map.of("data", tickets(json)));
				}
			}
			catch (Exception ex) {
				throw new IOException(ex);
			}
		});
		this.server.start();
	}

	URI url() {
		return URI.create("http://127.0.0.1:" + this.server.getAddress().getPort() + "/--/api/v2/push");
	}

	void reset() {
		this.hits.clear();
		this.scripts.clear();
		this.ticketErrors.clear();
		this.receipts.clear();
	}

	/** 지금까지 받은 신호. */
	List<JsonNode> messages() {
		List<JsonNode> out = new ArrayList<>();
		for (Hit hit : List.copyOf(this.hits)) {
			if (hit.path().endsWith("/send")) {
				this.mapper.readTree(hit.body()).forEach(out::add);
			}
		}
		return out;
	}

	List<JsonNode> tickets(JsonNode messages) {
		List<JsonNode> out = new ArrayList<>();
		for (JsonNode message : messages) {
			String error = this.ticketErrors.get(message.path("to").asString());
			out.add(this.mapper.valueToTree(error == null ? Map.of("status", "ok", "id", UUID.randomUUID().toString()) : error(error)));
		}
		return out;
	}

	private Map<String, Object> receipts(JsonNode request) {
		Map<String, Object> out = new LinkedHashMap<>();
		for (JsonNode id : request.path("ids")) {
			String code = this.receipts.get(id.asString());
			if (code != null) {
				out.put(id.asString(), code.equals("ok") ? Map.of("status", "ok") : error(code));
			}
		}
		return out;
	}

	private static Map<String, Object> error(String code) {
		return Map.of("status", "error", "message", "시험 오류", "details", Map.of("error", code));
	}

	void reply(HttpExchange exchange, int status, Object body) throws IOException {
		raw(exchange, status, this.mapper.writeValueAsString(body));
	}

	static void raw(HttpExchange exchange, int status, String text) throws IOException {
		byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
		exchange.getResponseHeaders().add("Content-Type", "application/json");
		exchange.sendResponseHeaders(status, bytes.length);
		exchange.getResponseBody().write(bytes);
	}

	/** 요청 전체를 거절한다. */
	Script refuse(int status, String code) {
		return (exchange, body) -> reply(exchange, status, Map.of("errors", List.of(Map.of("code", code, "message", "시험 거절"))));
	}

	/** 평소처럼 답하되 그 전에 할 일을 한다. */
	Script after(Function<JsonNode, Object> work) {
		return (exchange, body) -> {
			work.apply(body);
			reply(exchange, 200, Map.of("data", tickets(body)));
		};
	}

}
