package com.gymapp.push;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * 발송 전용 스레드 하나. 업체가 느려도 정기 작업과 회원 요청이 쓰는 스레드를 잡지 않는다. 종료할 때는 지금 묶음의 결과를 적을 때까지 기다린다.
 */
@Component
@ConditionalOnProperty(name = "gym.push.worker", havingValue = "true")
class PushWorker implements SmartLifecycle {

	private static final Logger LOG = LoggerFactory.getLogger(PushWorker.class);

	/** 꺼져 있을 때 남은 대기를 끝내는 간격. */
	private static final long CLEANUP_MILLIS = 60_000;

	private final PushProperties properties;

	private final PushSender sender;

	private volatile ScheduledExecutorService executor;

	private volatile boolean running;

	PushWorker(PushProperties properties, PushSender sender) {
		this.properties = properties;
		this.sender = sender;
	}

	@Override
	public void start() {
		this.running = true;
		this.executor = Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().name("push-sender").daemon().factory());
		boolean on = this.properties.enabled();
		long delay = on ? this.properties.interval().toMillis() : CLEANUP_MILLIS;
		this.executor.scheduleWithFixedDelay(this::tick, on ? delay : 0, delay, TimeUnit.MILLISECONDS);
		LOG.info("푸시 발송 {}", on ? "켜짐" : "꺼짐");
	}

	private void tick() {
		try {
			this.sender.run(this::isRunning);
		}
		catch (RuntimeException ex) {
			LOG.warn("푸시 발송 차례 실패, 다음 차례에 다시 시도 ({})", ex.getClass().getSimpleName());
		}
	}

	@Override
	public void stop() {
		this.running = false;
		this.executor.shutdown();
		try {
			if (!this.executor.awaitTermination(this.properties.requestTimeout().toMillis() + 5_000, TimeUnit.MILLISECONDS)) {
				this.executor.shutdownNow();
			}
		}
		catch (InterruptedException ex) {
			this.executor.shutdownNow();
			Thread.currentThread().interrupt();
		}
	}

	@Override
	public boolean isRunning() {
		return this.running;
	}

}
