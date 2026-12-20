package com.gymapp.auth;

import java.util.Base64;

/** 설정에서 받은 Base64 비밀값을 바이트로 바꾸고 길이를 확인한다. 값 자체는 오류 메시지에 넣지 않는다. */
final class Secrets {

	static final int MIN_BYTES = 32;

	private Secrets() {
	}

	static byte[] decode(String base64, String name) {
		if (base64 == null || base64.isBlank()) {
			throw new IllegalStateException(name + " 가 설정되지 않음");
		}
		byte[] bytes;
		try {
			bytes = Base64.getDecoder().decode(base64.trim());
		}
		catch (IllegalArgumentException ex) {
			throw new IllegalStateException(name + " 가 Base64 형식이 아님");
		}
		if (bytes.length < MIN_BYTES) {
			throw new IllegalStateException(name + " 는 " + MIN_BYTES + "바이트 이상이어야 함");
		}
		return bytes;
	}

}
