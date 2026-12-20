package com.gymapp.auth.sms;

import java.util.Optional;

import com.gymapp.auth.OtpPurpose;

/**
 * 인증번호 문자 발송 인터페이스. 실제 업체 연동은 결정 D8(보류) 뒤에 이 인터페이스의 구현으로 더한다.
 */
public interface SmsSender {

	/** 발송할 수 있는 상태인지. 아니면 인증번호를 만들지 않고 TEMPORARILY_UNAVAILABLE 로 끝낸다. */
	default boolean available() {
		return true;
	}

	/** 시험 번호의 고정 인증번호(가짜 발송기 전용). 실제 발송기는 항상 빈 값이다. */
	default Optional<String> fixedCodeFor(String normalizedPhone) {
		return Optional.empty();
	}

	/** 커밋 뒤에 부른다. 인증번호·번호를 로그에 남기지 않는다(가짜 발송기만 예외). */
	void sendOtp(String normalizedPhone, String code, OtpPurpose purpose);

}
