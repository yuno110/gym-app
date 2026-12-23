package com.gymapp.common.crypto;

import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.crypto.spec.SecretKeySpec;

/** 환경 변수로 받는 AES-256 열쇠 목록. "번호:Base64 32바이트"를 쉼표로 잇고 맨 앞이 지금 쓰는 열쇠다. */
public final class AesKeys {

	private AesKeys() {
	}

	/** 적은 순서를 지킨다. 오류 문구에는 열쇠 번호까지만 넣고 값은 넣지 않는다. */
	public static Map<Integer, SecretKeySpec> parse(String value) {
		if (value == null || value.isBlank()) throw new IllegalArgumentException("설정 없음");
		Map<Integer, SecretKeySpec> keys = new LinkedHashMap<>();
		for (String entry : value.split(",", -1)) {
			String[] parts = entry.strip().split(":", -1);
			if (parts.length != 2 || !parts[0].matches("[1-9][0-9]{0,8}")) {
				throw new IllegalArgumentException("형식 오류: \"번호:Base64\"를 쉼표로 이어야 함");
			}
			byte[] key;
			try {
				key = Base64.getDecoder().decode(parts[1]);
			}
			catch (IllegalArgumentException ex) {
				throw new IllegalArgumentException("열쇠 " + parts[0] + "번이 Base64가 아님");
			}
			if (key.length != 32) throw new IllegalArgumentException("열쇠 " + parts[0] + "번이 32바이트가 아님");
			if (keys.put(Integer.valueOf(parts[0]), new SecretKeySpec(key, "AES")) != null) {
				throw new IllegalArgumentException("열쇠 " + parts[0] + "번이 두 번 있음");
			}
		}
		return keys;
	}

}
