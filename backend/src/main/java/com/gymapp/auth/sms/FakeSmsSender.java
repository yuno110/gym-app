package com.gymapp.auth.sms;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

import com.gymapp.auth.OtpPurpose;
import com.gymapp.auth.PhoneNumbers;

/**
 * 가짜 발송기(결정 D8, 01 9장 개발 중 테스트). 문자를 보내지 않고 로그에 인증번호를 출력한다.
 *
 * <p><b>로그 예외</b>: 인증번호를 로그에 남기는 것은 local·test 프로필의 이 클래스뿐이다(번호는 뒤 4자리만).
 * {@link SmsConfig} 가 local·test 프로필이고 {@code gym.auth.sms.fake.enabled=true} 일 때만 만들고, 생성자가
 * prod·production 프로필이 함께 켜져 있으면 기동을 막는다. 테스트 번호에는 고정 인증번호를 쓰며 만료·재요청·시도
 * 제한은 일반 번호와 똑같이 서버가 판정한다.
 */
public class FakeSmsSender implements SmsSender {

	private static final Logger log = LoggerFactory.getLogger(FakeSmsSender.class);

	private final Map<String, String> testNumbers;

	private final Map<String, String> lastCodes = new ConcurrentHashMap<>();

	public FakeSmsSender(Map<String, String> testNumbers, Environment environment) {
		if (environment.acceptsProfiles(Profiles.of("prod | production"))
				|| !environment.acceptsProfiles(Profiles.of("local | test"))) {
			throw new IllegalStateException("가짜 SMS 발송기는 local·test 프로필에서만 쓸 수 있음");
		}
		this.testNumbers = Map.copyOf(testNumbers);
	}

	@Override
	public Optional<String> fixedCodeFor(String normalizedPhone) {
		return Optional.ofNullable(this.testNumbers.get(normalizedPhone));
	}

	@Override
	public void sendOtp(String normalizedPhone, String code, OtpPurpose purpose) {
		this.lastCodes.put(normalizedPhone + "|" + purpose.value(), code);
		log.info("[가짜 SMS, local·test 전용 출력] 번호 {} 목적 {} 인증번호 {}", PhoneNumbers.mask(normalizedPhone),
				purpose.value(), code);
	}

	/** 시험용: 마지막으로 보낸 인증번호. */
	public Optional<String> lastCode(String normalizedPhone, OtpPurpose purpose) {
		return Optional.ofNullable(this.lastCodes.get(normalizedPhone + "|" + purpose.value()));
	}

}
