package com.gymapp.common.api;

import java.time.Duration;

/**
 * 봉투 실패로 끝낼 업무·인증 거절. 메시지에는 번호·토큰·인증번호 같은 민감한 값을 넣지 않는다.
 */
public class ApiException extends RuntimeException {

	private final ErrorCode code;

	private final Duration retryAfter;

	public ApiException(ErrorCode code) {
		this(code, null);
	}

	public ApiException(ErrorCode code, Duration retryAfter) {
		super(code.name(), null, false, false);
		this.code = code;
		this.retryAfter = retryAfter;
	}

	public ErrorCode code() {
		return this.code;
	}

	/** 속도 제한일 때 다시 시도할 수 있기까지 남은 시간(Retry-After). 없으면 null. */
	public Duration retryAfter() {
		return this.retryAfter;
	}

}
