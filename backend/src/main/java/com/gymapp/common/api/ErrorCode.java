package com.gymapp.common.api;

import org.springframework.http.HttpStatus;

/**
 * 봉투 {@code error.code} 와 HTTP 상태(결정 D12, 07 2장 공통 오류). 인증 엔드포인트 전용 코드는 07 2장
 * "코드 이름은 골격 단계에서 확정"에 따라 이 단계에서 정했다.
 */
public enum ErrorCode {

	/** 세션 없음(로그아웃·재사용 감지·찾기 완료로 끝난 세션), 접근 토큰 없음·만료·서명 오류·다른 대상. */
	SESSION_INVALID(HttpStatus.UNAUTHORIZED, false),
	SIGNUP_INCOMPLETE(HttpStatus.FORBIDDEN, false),
	ACCESS_DENIED(HttpStatus.FORBIDDEN, false),
	/** 형식·제약, 잘못된 로그인·인증번호, 번호 점유, 비밀번호 규칙 위반(07 2장). */
	INVALID_INPUT(HttpStatus.BAD_REQUEST, false),
	/** 제출한 약관 id 가 종류별 현행본과 다름(07 2장 400·409·403 행, 회원 단계에서 409 로 확정). W 를 다시 읽는다. */
	TERMS_CHANGED(HttpStatus.CONFLICT, false),
	REAUTH_REQUIRED(HttpStatus.FORBIDDEN, false),
	STATE_CHANGED(HttpStatus.CONFLICT, false),
	/** 같은 요청 키(R)에 다른 입력(07 2장 409). */
	REQUEST_CONFLICT(HttpStatus.CONFLICT, false),
	/** 인증번호 유효 시간(180초) 경과. */
	OTP_EXPIRED(HttpStatus.BAD_REQUEST, false),
	/** 한 인증번호의 확인 시도 상한 초과. 새 인증번호를 받아야 한다. */
	OTP_ATTEMPTS_EXCEEDED(HttpStatus.BAD_REQUEST, false),
	/** 재요청 60초·번호별·IP별·전체·일일 발송 제한(429, Retry-After 동반). */
	OTP_RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, true),
	/**
	 * 비밀번호 로그인(A3) 또는 본인 재확인(password-check) 연속 5회 실패 뒤 15분, 또는 IP별 로그인 실패 상한
	 * (429, Retry-After 동반). 번호의 가입 여부와 무관하게 같은 응답이다(사용자 결정 2026-12-20).
	 */
	LOGIN_LOCKED(HttpStatus.TOO_MANY_REQUESTS, true),
	/** 비밀번호 찾기 대상 번호에 가입된 계정이 없음(01 9장 "가입된 계정이 없어요"). */
	NOT_REGISTERED(HttpStatus.CONFLICT, false),
	/** 비밀번호 찾기에서 예전과 같은 비밀번호(01 9장). */
	PASSWORD_REUSED(HttpStatus.BAD_REQUEST, false),
	TEMPORARILY_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE, true),
	/** 예상하지 못한 서버 오류(배포·불변식 오류). 자동 재시도하지 않는다(07 2장 "운영 확인"). */
	INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, false);

	private final HttpStatus status;

	private final boolean retryable;

	ErrorCode(HttpStatus status, boolean retryable) {
		this.status = status;
		this.retryable = retryable;
	}

	public HttpStatus status() {
		return this.status;
	}

	public boolean retryable() {
		return this.retryable;
	}

}
