package com.gymapp.auth;

import java.security.SecureRandom;
import java.util.Base64;

/** 센터 계정 발급·재발급 시 한 번만 전달한다. 인증 DB에는 이 값의 BCrypt 해시만 보낸다. */
final class TemporaryPassword {

	private static final SecureRandom RANDOM = new SecureRandom();

	private TemporaryPassword() {}

	static String generate() {
		byte[] bytes = new byte[18];
		RANDOM.nextBytes(bytes);
		return "Aa1!" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}
}
