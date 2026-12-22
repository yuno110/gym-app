package com.gymapp.push;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;

/** 다른 패키지의 통합 시험이 발송 작업자를 직접 부르는 통로. */
public final class PushTestAccess {

	private PushTestAccess() {
	}

	/** 켜짐 여부와 업체 주소만 바꾼 다른 작업자의 한 차례. */
	public static void run(ApplicationContext context, boolean enabled, URI vendor) {
		sender(context, enabled, vendor).run(() -> true);
	}

	private static PushSender sender(ApplicationContext context, boolean enabled, URI vendor) {
		PushProperties p = properties(context, enabled, vendor);
		var clock = context.getBean(java.time.Clock.class);
		return new PushSender(p, new PushOutbox(context.getBean(JdbcClient.class), clock),
				new ExpoPushClient(p, context.getBean(tools.jackson.databind.ObjectMapper.class), clock), new PushReference(p), clock,
				new SimpleMeterRegistry());
	}

	private static PushProperties properties(ApplicationContext context, boolean enabled, URI vendor) {
		PushProperties p = context.getBean(PushProperties.class);
		return new PushProperties(enabled, p.worker(), Duration.ofMillis(200), p.lease(), p.connectTimeout(), p.requestTimeout(), vendor,
				p.accessToken(), p.referenceKeys());
	}

	/** 실제 전용 스레드로 도는 작업자. 닫으면 지금 묶음을 끝내고 멈춘다. */
	public static AutoCloseable worker(ApplicationContext context, URI vendor) {
		PushProperties p = properties(context, true, vendor);
		PushWorker worker = new PushWorker(p, sender(context, true, vendor));
		worker.start();
		return worker::stop;
	}

	/** 준비를 승인하고 신호의 참조까지 만든다. 업체는 부르지 않는다. */
	public static String approve(ApplicationContext context, UUID outbox) {
		PushOutbox box = context.getBean(PushOutbox.class);
		var claim = box.claim(outbox, 60).orElseThrow();
		var target = box.prepare(outbox, claim.attempt()).orElseThrow();
		if (!"ready".equals(target.outcome())) {
			throw new IllegalStateException(target.outcome());
		}
		return seal(context, outbox, target.deviceId(), target.sessionId(), target.registeredAt().toInstant(),
				context.getBean(java.time.Clock.class).instant().plus(PushSender.SIGNAL_LIFE));
	}

	public static String seal(ApplicationContext context, UUID outbox, UUID device, UUID session, Instant registered, Instant expires) {
		return context.getBean(PushReference.class).seal(new PushReference.Target(outbox, device, session, registered, expires));
	}

	public static List<UUID> due(ApplicationContext context) {
		return context.getBean(PushOutbox.class).due(1000);
	}

}
