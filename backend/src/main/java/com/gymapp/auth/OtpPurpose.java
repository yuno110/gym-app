package com.gymapp.auth;

import java.util.Arrays;
import java.util.Optional;

/** 인증번호 목적(04 34 purpose). 다른 목적의 인증번호로는 확인할 수 없다. */
public enum OtpPurpose {

	SIGN_IN("sign_in"), RESET("reset"), CHANGE_PHONE("change_phone");

	private final String value;

	OtpPurpose(String value) {
		this.value = value;
	}

	public String value() {
		return this.value;
	}

	public static Optional<OtpPurpose> parse(String value) {
		return Arrays.stream(values()).filter(p -> p.value.equals(value)).findFirst();
	}

}
