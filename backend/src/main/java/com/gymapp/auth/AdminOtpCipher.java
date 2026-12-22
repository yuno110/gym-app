package com.gymapp.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

/**
 * 인증 앱 비밀값의 AES-256-GCM 암호화. 저장 형식은 nonce 12바이트 + 암호문 + 인증값 16바이트다. 계정 ID와 열쇠 번호를 함께
 * 인증하므로 다른 계정의 행으로 옮긴 값은 풀리지 않는다.
 *
 * <p>열쇠 설정이 없거나 틀려도 회원과 직원이 쓰는 서버는 기동한다. 앱 관리자 로그인만 503으로 닫고 원인을 로그에 남긴다.
 * 열쇠·비밀값은 로그와 예외에 넣지 않는다.
 */
@Component
class AdminOtpCipher {

	private static final Logger log = LoggerFactory.getLogger(AdminOtpCipher.class);
	private static final int NONCE = 12;

	record Sealed(byte[] value, int keyNo) {}

	private final SecureRandom random = new SecureRandom();
	private final Map<Integer, SecretKeySpec> keys;
	private final Integer current;

	AdminOtpCipher(AuthProperties properties) {
		Map<Integer, SecretKeySpec> found = Map.of();
		try {
			found = parse(properties.adminOtp().keys());
		}
		catch (IllegalArgumentException ex) {
			log.error("앱 관리자 로그인을 열 수 없음: GYM_ADMIN_OTP_KEYS {}", ex.getMessage());
		}
		this.keys = found;
		this.current = found.isEmpty() ? null : found.keySet().iterator().next();
	}

	private static Map<Integer, SecretKeySpec> parse(String value) {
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

	Sealed seal(UUID account, byte[] secret) {
		if (this.current == null) throw unavailable("GYM_ADMIN_OTP_KEYS를 쓸 수 없음");
		byte[] nonce = new byte[NONCE];
		this.random.nextBytes(nonce);
		try {
			byte[] sealed = cipher(Cipher.ENCRYPT_MODE, account, this.current, nonce).doFinal(secret);
			byte[] value = Arrays.copyOf(nonce, NONCE + sealed.length);
			System.arraycopy(sealed, 0, value, NONCE, sealed.length);
			return new Sealed(value, this.current);
		}
		catch (GeneralSecurityException ex) {
			throw unavailable("암호화 실패 " + ex.getClass().getSimpleName());
		}
	}

	byte[] open(UUID account, byte[] value, int keyNo) {
		if (!this.keys.containsKey(keyNo)) throw unavailable("등록에 쓴 열쇠 " + keyNo + "번이 설정에 없음");
		try {
			return cipher(Cipher.DECRYPT_MODE, account, keyNo, Arrays.copyOf(value, NONCE))
				.doFinal(value, NONCE, value.length - NONCE);
		}
		catch (GeneralSecurityException ex) {
			throw unavailable("열쇠 " + keyNo + "번으로 등록을 풀 수 없음(열쇠가 바뀌었거나 저장된 값이 손상됨)");
		}
	}

	/** 이 값을 지금 열쇠로 다시 암호화해야 하는가. */
	boolean outdated(int keyNo) {
		return this.current == null || this.current != keyNo;
	}

	/** 등록 전이면 새로 암호화할 수 있는지, 등록했으면 풀 수 있는지 확인한다. */
	void requireUsable(UUID account, byte[] value, Integer keyNo) {
		if (value == null) seal(account, new byte[Totp.SECRET_BYTES]);
		else open(account, value, keyNo);
	}

	private Cipher cipher(int mode, UUID account, int keyNo, byte[] nonce) throws GeneralSecurityException {
		Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
		cipher.init(mode, this.keys.get(keyNo), new GCMParameterSpec(128, nonce));
		cipher.updateAAD(("gym-admin-otp:" + account + ":" + keyNo).getBytes(StandardCharsets.UTF_8));
		return cipher;
	}

	private static ApiException unavailable(String reason) {
		log.error("앱 관리자 인증 앱 확인 불가: {}", reason);
		return new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE);
	}

}
