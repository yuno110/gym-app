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
	/** 형식·제약, 잘못된 로그인·인증번호, 발송(A1) 전 번호 점유, 비밀번호 규칙 위반(07 2장). */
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
	/** 공개 가입 여부 조회(01) 전용. OTP 발송 제한과 별도로 센다. */
	PHONE_STATUS_RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, true),
	/**
	 * 비밀번호 로그인(A3) 또는 본인 재확인(password-check) 연속 5회 실패 뒤 15분, 또는 IP별 로그인 실패 상한
	 * (429, Retry-After 동반). 번호의 가입 여부와 무관하게 같은 응답이다(사용자 결정 2026-12-20).
	 */
	LOGIN_LOCKED(HttpStatus.TOO_MANY_REQUESTS, true),
	/** 비밀번호 찾기 대상 번호에 가입된 계정이 없음(01 9장 "가입된 계정이 없어요"). */
	NOT_REGISTERED(HttpStatus.CONFLICT, false),
	/** 번호 변경(A6)에서 인증번호는 맞았지만 새 번호를 다른 계정이 쓰고 있음(V26 GA024). 가입 완료 여부는 구별하지 않는다. */
	PHONE_TAKEN(HttpStatus.CONFLICT, false),
	/** 번호 변경(A6)의 새 번호가 이미 이 계정의 번호임. 응답 유실 뒤 재전송이면 앞선 변경이 끝난 것이다. */
	PHONE_UNCHANGED(HttpStatus.CONFLICT, false),
	/** 비밀번호 찾기에서 예전과 같은 비밀번호(01 9장). */
	PASSWORD_REUSED(HttpStatus.BAD_REQUEST, false),
	/**
	 * 예약·수강권 업무 거절(07 2장 409 행, V5 GA009~GA021). 모두 효과 없이 롤백되고 같은 R 의 재전송은 새 t 로 다시 판정된다
	 * (사용자 결정 2026-12-20). 화면은 해당 조회(13·14·16·17)를 다시 읽는다.
	 */
	NOT_OPEN(HttpStatus.CONFLICT, false),
	BOOKING_CLOSED(HttpStatus.CONFLICT, false),
	CLASS_FULL(HttpStatus.CONFLICT, false),
	WAITLIST_CLOSED(HttpStatus.CONFLICT, false),
	TIME_CONFLICT(HttpStatus.CONFLICT, false),
	PASS_REVOKED(HttpStatus.CONFLICT, false),
	PASS_TYPE_MISMATCH(HttpStatus.CONFLICT, false),
	PASS_EXPIRED(HttpStatus.CONFLICT, false),
	PASS_OUT_OF_PERIOD(HttpStatus.CONFLICT, false),
	PASS_ON_HOLD(HttpStatus.CONFLICT, false),
	PASS_EXHAUSTED(HttpStatus.CONFLICT, false),
	CANCEL_CLOSED(HttpStatus.CONFLICT, false),
	CANCEL_LIMIT_EXCEEDED(HttpStatus.CONFLICT, false),
	/** 19~21 일정·홀딩 충돌(V10 GA022). */
	HOLD_CONFLICT(HttpStatus.CONFLICT, false),
	/** 19 홀딩 일수·횟수 부족(V10 GA023). */
	HOLD_LIMIT_EXCEEDED(HttpStatus.CONFLICT, false),
	/** 27에서 이 센터가 지운 공지(V38 GA025). 등록·정지·권한을 통과한 사람에게만 알린다. */
	ANNOUNCEMENT_DELETED(HttpStatus.CONFLICT, false),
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
