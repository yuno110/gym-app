package com.gymapp.push;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Expo Push API 호출(공식 문서 확인 2026-12-23, docs.expo.dev/push-notifications/sending-notifications).
 * 발송은 한 요청에 100건, 영수증은 1,000건까지다. 데이터와 contentAvailable만 있는 신호라 휴대폰이 스스로 표시하지 않는다.
 * 제목·본문·소리·배지는 보내지 않는다. 기기 토큰, 접근 토큰, 업체의 응답 문구는 로그에 남기지 않는다.
 */
@Component
class ExpoPushClient {

	static final int BATCH = 100;

	static final int RECEIPTS = 1000;

	private static final Logger LOG = LoggerFactory.getLogger(ExpoPushClient.class);

	private static final Pattern TOKEN = Pattern.compile("Expo(?:nent)?PushToken\\[[^\\[\\]\\s]{1,200}]");

	private static final Pattern TICKET = Pattern.compile("[A-Za-z0-9-]{1,100}");

	/** 신호 하나. leaseUntil 안에 답을 받을 수 없거나 pushBefore가 되면 보내지 않는다. */
	record Message(String token, String platform, String reference, Instant expiresAt, Instant leaseUntil, Instant pushBefore) {
	}

	enum Kind {

		SENT, RETRY, FAILED, UNREGISTERED,
		/** 요청하지 않았다. 점유가 끝난 뒤 처음부터 다시 판정한다. */
		NOT_SENT

	}

	record Result(Kind kind, String code, String ticket) {

		static Result of(Kind kind, String code) {
			return new Result(kind, code, null);
		}

	}

	/** down이면 업체가 요청 전체를 처리하지 못한 것이므로 이번 차례를 멈춘다. */
	record Sent(List<Result> results, boolean down) {
	}

	private record Answer(int status, JsonNode body, String failure) {
	}

	private final PushProperties properties;

	private final ObjectMapper mapper;

	private final Clock clock;

	private final HttpClient http;

	ExpoPushClient(PushProperties properties, ObjectMapper mapper, Clock clock) {
		this.properties = properties;
		this.mapper = mapper;
		this.clock = clock;
		// 넘겨주기(redirect)는 따르지 않는다. 접근 토큰이 다른 주소로 가지 않게 하는 기본값이다.
		this.http = HttpClient.newBuilder().connectTimeout(properties.connectTimeout()).build();
	}

	/** 입력과 같은 순서로 결과를 준다. 예외를 던지지 않는다. */
	Sent send(List<Message> messages) {
		Result[] results = new Result[messages.size()];
		List<Integer> open = new ArrayList<>();
		for (int i = 0; i < results.length; i++) {
			// 기기 등록은 토큰의 모양을 검사하지 않는다. 잘못된 토큰 하나가 묶음 전체를 실패시키지 않게 먼저 뺀다.
			if (TOKEN.matcher(messages.get(i).token()).matches()) {
				open.add(i);
			}
			else {
				results[i] = Result.of(Kind.UNREGISTERED, "invalid_token");
			}
		}
		boolean down = false;
		for (int from = 0; from < open.size(); from += BATCH) {
			down |= post(messages, open.subList(from, Math.min(from + BATCH, open.size())), results);
		}
		return new Sent(List.of(results), down);
	}

	/** 업체가 요청 전체를 거절하면 반으로 나눠 문제가 있는 건만 찾아낸다(다른 프로젝트의 토큰이 섞인 경우 등). */
	private boolean post(List<Message> messages, List<Integer> targets, Result[] results) {
		Instant now = this.clock.instant();
		Instant until = now.plus(this.properties.requestTimeout());
		List<Integer> batch = new ArrayList<>();
		List<Map<String, Object>> body = new ArrayList<>();
		for (int i : targets) {
			Message m = messages.get(i);
			if (!until.isBefore(m.leaseUntil()) || (m.pushBefore() != null && !now.isBefore(m.pushBefore()))) {
				results[i] = Result.of(Kind.NOT_SENT, "too_late");
				continue;
			}
			batch.add(i);
			Map<String, Object> message = new LinkedHashMap<>();
			message.put("to", m.token());
			message.put("data", Map.of("reference", m.reference()));
			message.put("contentAvailable", true);
			// 잠든 안드로이드는 high라야 바로 깨어난다. 애플은 화면에 표시하지 않는 신호를 normal로만 받는다.
			message.put("priority", "android".equals(m.platform()) ? "high" : "normal");
			message.put("ttl", Math.max(1, Duration.between(now, m.expiresAt()).toSeconds()));
			body.add(message);
		}
		if (batch.isEmpty()) {
			return false;
		}
		Answer answer = call("/send", body);
		if (answer.failure() == null) {
			JsonNode data = answer.body().path("data");
			boolean valid = data.isArray() && data.size() == batch.size();
			for (int k = 0; k < batch.size(); k++) {
				results[batch.get(k)] = valid ? ticket(data.get(k)) : Result.of(Kind.RETRY, "bad_response");
			}
			return !valid;
		}
		if (!"rejected".equals(answer.failure())) {
			batch.forEach(i -> results[i] = Result.of(Kind.RETRY, answer.failure()));
			return true;
		}
		if (batch.size() == 1) {
			results[batch.getFirst()] = Result.of(Kind.FAILED, "rejected");
			return false;
		}
		int half = batch.size() / 2;
		boolean down = post(messages, batch.subList(0, half), results);
		return post(messages, batch.subList(half, batch.size()), results) || down;
	}

	/** 영수증 번호별 결과. 아직 없는 번호는 빠진다. 확인하지 못했으면 빈 값이고 다음 차례에 다시 묻는다. */
	Map<String, Result> receipts(List<String> tickets) {
		Answer answer = call("/getReceipts", Map.of("ids", tickets));
		Map<String, Result> results = new LinkedHashMap<>();
		if (answer.failure() == null) {
			for (String ticket : tickets) {
				JsonNode receipt = answer.body().path("data").path(ticket);
				if ("ok".equals(receipt.path("status").asString(""))) {
					results.put(ticket, Result.of(Kind.SENT, null));
				}
				else if ("error".equals(receipt.path("status").asString(""))) {
					results.put(ticket, error(receipt));
				}
			}
		}
		return results;
	}

	private static Result ticket(JsonNode ticket) {
		String id = ticket.path("id").asString("");
		return switch (ticket.path("status").asString("")) {
			// 번호를 알아볼 수 없어도 업체는 받았다. 다시 보내지 않고 영수증만 포기한다.
			case "ok" -> new Result(Kind.SENT, null, TICKET.matcher(id).matches() ? id : null);
			case "error" -> error(ticket);
			default -> Result.of(Kind.RETRY, "bad_response");
		};
	}

	private static Result error(JsonNode ticket) {
		String code = ticket.path("details").path("error").asString("");
		return switch (code) {
			case "DeviceNotRegistered" -> Result.of(Kind.UNREGISTERED, "device_not_registered");
			case "MessageRateExceeded" -> Result.of(Kind.RETRY, "message_rate_exceeded");
			case "MessageTooBig" -> Result.of(Kind.FAILED, "message_too_big");
			case "MismatchSenderId", "InvalidCredentials" -> {
				LOG.error("푸시 업체의 앱 인증 정보 오류 {}. Expo 대시보드의 FCM·APNs 자격 증명을 확인해야 함", code);
				yield Result.of(Kind.FAILED, code.equals("InvalidCredentials") ? "invalid_credentials" : "mismatch_sender_id");
			}
			default -> Result.of(Kind.FAILED, "vendor_error");
		};
	}

	private Answer call(String path, Object body) {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(this.properties.baseUrl() + path))
			.header("Content-Type", "application/json").header("Accept", "application/json")
			.POST(HttpRequest.BodyPublishers.ofString(this.mapper.writeValueAsString(body)));
		String token = this.properties.accessToken();
		if (token != null && !token.isBlank()) {
			request.header("Authorization", "Bearer " + token.strip());
		}
		// HttpRequest.timeout은 응답 머리글까지만 잰다. 본문을 천천히 보내는 경우까지 막으려고 전체 시간을 잰다.
		CompletableFuture<HttpResponse<String>> future = null;
		String failure;
		try {
			future = this.http.sendAsync(request.build(), HttpResponse.BodyHandlers.ofString());
			HttpResponse<String> response = future.get(this.properties.requestTimeout().toMillis(), TimeUnit.MILLISECONDS);
			return read(response.statusCode(), response.body());
		}
		catch (TimeoutException ex) {
			future.cancel(true);
			failure = "timeout";
		}
		catch (InterruptedException ex) {
			future.cancel(true);
			Thread.currentThread().interrupt();
			failure = "interrupted";
		}
		catch (ExecutionException | RuntimeException ex) {
			failure = "network";
		}
		LOG.warn("푸시 업체 요청 실패 {} ({})", path, failure);
		return new Answer(0, null, failure);
	}

	private Answer read(int status, String text) {
		JsonNode body = null;
		try {
			body = this.mapper.readTree(text);
		}
		catch (JacksonException ex) {
			// 아래에서 상태 코드로 나눈다. 응답 본문은 토큰을 담을 수 있어 남기지 않는다.
		}
		String code = (body == null) ? "" : body.path("errors").path(0).path("code").asString("");
		String failure;
		if (status == 429 || "TOO_MANY_REQUESTS".equals(code)) failure = "rate_limited";
		else if (status == 401 || status == 403 || "UNAUTHORIZED".equals(code)) failure = "unauthorized";
		else if (status == 408 || status >= 500) failure = "server_error";
		else if (status >= 400) failure = "rejected";
		else if (status != 200 || body == null || !body.isObject()) failure = "bad_response";
		else return new Answer(status, body, null);
		if ("unauthorized".equals(failure)) {
			LOG.error("푸시 업체가 접근 토큰을 거절함(HTTP {}). GYM_EXPO_ACCESS_TOKEN을 확인해야 함", status);
		}
		else {
			LOG.warn("푸시 업체 응답 {} (HTTP {})", failure, status);
		}
		return new Answer(status, body, failure);
	}

}
