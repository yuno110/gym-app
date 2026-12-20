package com.gymapp.auth.sms;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.gymapp.auth.OtpPurpose;

/**
 * 실제 SMS 업체가 정해지기 전(D8 보류)의 기본 발송기. 발송할 수 없다고 알려 인증번호 발송을 일시 장애로 끝낸다.
 * 가짜 발송기가 없는 프로필(운영 등)에서 쓰인다.
 */
public class UnconfiguredSmsSender implements SmsSender {

	private static final Logger log = LoggerFactory.getLogger(UnconfiguredSmsSender.class);

	@Override
	public boolean available() {
		log.warn("SMS 발송기가 설정되지 않음(결정 D8 보류). 인증번호를 보내지 않는다");
		return false;
	}

	@Override
	public void sendOtp(String normalizedPhone, String code, OtpPurpose purpose) {
		throw new IllegalStateException("SMS 발송기가 설정되지 않음");
	}

}
