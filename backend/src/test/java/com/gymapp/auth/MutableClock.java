package com.gymapp.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 시험용 시계. 실제 시각에서 시작해 {@link #advance} 로만 앞으로 간다(만료·재요청 간격 재현).
 * {@link #jitter} 를 켜면 호출마다 기준 시각에서 0~지정 밀리초를 무작위로 뺀 값을 돌려준다(동시 요청의 시각이 서로
 * 다르고 DB 잠금 순서와 어긋나는 상황 재현, 재검증 지적 2026-12-20).
 */
public final class MutableClock extends Clock {

	private final AtomicReference<Instant> now;

	private final ZoneId zone;

	private volatile long jitterMillis;

	public MutableClock(Instant start, ZoneId zone) {
		this.now = new AtomicReference<>(start);
		this.zone = zone;
	}

	public void advance(Duration duration) {
		this.now.updateAndGet(t -> t.plus(duration));
	}

	/** 호출마다 0~maxBack 을 무작위로 뒤로 흔든다. {@link Duration#ZERO} 면 끈다. */
	public void jitter(Duration maxBack) {
		this.jitterMillis = maxBack.toMillis();
	}

	/** 흔들기 전 기준 시각. */
	public Instant base() {
		return this.now.get();
	}

	@Override
	public Instant instant() {
		long jitter = this.jitterMillis;
		Instant base = this.now.get();
		return (jitter <= 0) ? base : base.minusMillis(ThreadLocalRandom.current().nextLong(jitter + 1));
	}

	@Override
	public ZoneId getZone() {
		return this.zone;
	}

	@Override
	public Clock withZone(ZoneId zone) {
		return this;
	}

}
