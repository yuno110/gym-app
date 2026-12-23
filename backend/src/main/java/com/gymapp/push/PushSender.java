package com.gymapp.push;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BooleanSupplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;

import com.gymapp.push.ExpoPushClient.Kind;
import com.gymapp.push.ExpoPushClient.Message;
import com.gymapp.push.ExpoPushClient.Result;
import com.gymapp.push.PushOutbox.Prepared;
import com.gymapp.push.PushOutbox.Receipt;

import io.micrometer.core.instrument.MeterRegistry;

/**
 * 발송 작업자의 한 차례(05 8절, 07 S6~S8). 점유 → 준비 → 업체 호출 → 결과 순이고 여러 서버가 함께 돌아도 된다.
 * 중간에 멈추면 점유가 끝난 뒤 다시 시작한다. 업체가 받았는데 결과를 적지 못하면 같은 신호가 한 번 더 갈 수 있고 앱이 알림 ID로 거른다.
 */
@Component
class PushSender {

	private static final Logger LOG = LoggerFactory.getLogger(PushSender.class);

	/** 신호와 참조가 살아 있는 시간. 수업 시작 전 알림은 시작 시각까지만이다. */
	static final Duration SIGNAL_LIFE = Duration.ofHours(24);

	private static final int CLOSE = 1000;

	private record Ready(UUID id, int attempt, Prepared target) {
	}

	private final PushProperties properties;

	private final PushOutbox outbox;

	private final ExpoPushClient expo;

	private final PushReference references;

	private final Clock clock;

	private final MeterRegistry meters;

	PushSender(PushProperties properties, PushOutbox outbox, ExpoPushClient expo, PushReference references, Clock clock,
			MeterRegistry meters) {
		this.properties = properties;
		this.outbox = outbox;
		this.expo = expo;
		this.references = references;
		this.clock = clock;
		this.meters = meters;
	}

	/** 꺼져 있으면 남은 발송 대기만 끝낸다. going이 거짓이 되면 지금 묶음까지만 하고 멈춘다. */
	void run(BooleanSupplier going) {
		boolean on = this.properties.enabled();
		int closed;
		do {
			closed = this.outbox.close(!on, CLOSE);
			count("closed", null, closed);
		}
		while (closed >= CLOSE && going.getAsBoolean());
		if (!on) {
			return;
		}
		receipts(going);
		while (going.getAsBoolean() && batch()) {
			// 도래한 건이 없거나 업체가 응답하지 못할 때까지 이어서 보낸다.
		}
	}

	/** 한 묶음. 바로 이어서 할 일이 있으면 true. */
	private boolean batch() {
		List<Ready> ready = new ArrayList<>();
		int claimed = 0;
		for (UUID id : this.outbox.due(ExpoPushClient.BATCH)) {
			try {
				var claim = this.outbox.claim(id, Math.toIntExact(this.properties.lease().toSeconds()));
				if (claim.isEmpty()) {
					continue;
				}
				claimed++;
				Optional<Prepared> target = prepare(id, claim.get().attempt());
				if (target.isPresent() && "ready".equals(target.get().outcome())) {
					ready.add(new Ready(id, claim.get().attempt(), target.get()));
				}
				else {
					count("skipped", null, target.isPresent() ? 1 : 0);
				}
			}
			catch (DataAccessException ex) {
				failed("준비", ex);
			}
		}
		if (ready.isEmpty()) {
			return claimed > 0;
		}
		ExpoPushClient.Sent sent = this.expo.send(ready.stream().map(this::message).toList());
		for (int i = 0; i < ready.size(); i++) {
			finish(ready.get(i), sent.results().get(i));
		}
		return !sent.down();
	}

	/** 같은 점유의 준비는 한 번만 승인된다. 오류 뒤 다시 불러도 이미 승인됐으면 0건이라 두 번 보내지 않는다. */
	private Optional<Prepared> prepare(UUID id, int attempt) {
		try {
			return this.outbox.prepare(id, attempt);
		}
		catch (DataAccessException ex) {
			return this.outbox.prepare(id, attempt);
		}
	}

	private Message message(Ready ready) {
		Prepared target = ready.target();
		Instant expires = this.clock.instant().plus(SIGNAL_LIFE).truncatedTo(ChronoUnit.MICROS);
		if (target.pushBefore() != null && target.pushBefore().isBefore(expires)) {
			expires = target.pushBefore();
		}
		String reference = this.references.seal(new PushReference.Target(ready.id(), target.deviceId(), target.sessionId(),
				target.registeredAt().toInstant(), expires));
		return new Message(target.token(), target.platform(), reference, expires, target.leaseUntil(), target.pushBefore());
	}

	private void finish(Ready ready, Result result) {
		count(result.kind().name().toLowerCase(Locale.ROOT), result.code(), 1);
		if (result.kind() == Kind.NOT_SENT) {
			return;
		}
		String name = result.kind().name().toLowerCase(Locale.ROOT);
		for (int i = 0; i < 2; i++) {
			try {
				this.outbox.finish(ready.id(), ready.attempt(), name, result.code(), ready.target(), result.ticket());
				return;
			}
			catch (DataAccessException ex) {
				failed("결과 기록", ex);
			}
		}
	}

	private void receipts(BooleanSupplier going) {
		List<Receipt> due;
		do {
			due = this.outbox.claimReceipts(ExpoPushClient.RECEIPTS);
			if (due.isEmpty()) {
				return;
			}
			Map<String, Result> results = this.expo.receipts(due.stream().map(Receipt::ticket).toList());
			if (results.isEmpty()) {
				return;
			}
			for (Receipt receipt : due) {
				Result result = results.get(receipt.ticket());
				if (result == null) {
					continue;
				}
				String name = (result.kind() == Kind.SENT) ? "ok" : result.kind().name().toLowerCase(Locale.ROOT);
				count("receipt_" + name, result.code(), 1);
				try {
					this.outbox.finishReceipt(receipt, name, result.code());
				}
				catch (DataAccessException ex) {
					failed("영수증 기록", ex);
				}
			}
		}
		while (due.size() == ExpoPushClient.RECEIPTS && going.getAsBoolean());
	}

	private void count(String result, String code, int amount) {
		if (amount > 0) {
			this.meters.counter("gym.push", "result", result, "code", (code == null) ? "none" : code).increment(amount);
		}
	}

	private static void failed(String step, DataAccessException ex) {
		// 입력과 DB 오류 본문은 기기 정보를 담을 수 있어 종류만 남긴다.
		LOG.warn("푸시 발송 {} 실패, 점유가 끝난 뒤 다시 시도 ({})", step, ex.getClass().getSimpleName());
	}

}
