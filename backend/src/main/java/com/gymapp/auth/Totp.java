package com.gymapp.auth;

import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** RFC 6238 TOTP. 인증 앱이 공통으로 지원하는 SHA-1·30초·6자리만 쓴다. */
final class Totp {

	static final int SECRET_BYTES = 20;
	private static final int PERIOD = 30;
	/** 휴대폰 시계 오차와 입력 시간을 위해 앞뒤 한 구간(30초)까지 받는다. */
	private static final int DRIFT = 1;
	private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
	private static final SecureRandom RANDOM = new SecureRandom();

	private Totp() {}

	static byte[] newSecret() {
		byte[] secret = new byte[SECRET_BYTES];
		RANDOM.nextBytes(secret);
		return secret;
	}

	static long step(long epochSecond) {
		return Math.floorDiv(epochSecond, PERIOD);
	}

	static String code(byte[] secret, long step, int digits) {
		try {
			Mac mac = Mac.getInstance("HmacSHA1");
			mac.init(new SecretKeySpec(secret, "HmacSHA1"));
			byte[] h = mac.doFinal(ByteBuffer.allocate(Long.BYTES).putLong(step).array());
			int value = ByteBuffer.wrap(h, h[h.length - 1] & 0xf, Integer.BYTES).getInt() & 0x7fffffff;
			return String.format("%0" + digits + "d", value % (long) Math.pow(10, digits));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("HMAC-SHA1 사용 불가");
		}
	}

	/** 맞는 구간. 이미 쓴 구간(used)과 그 앞은 받지 않는다. 없으면 -1이다. */
	static long match(byte[] secret, String code, long epochSecond, long used) {
		long now = step(epochSecond);
		long found = -1;
		for (long step = now - DRIFT; step <= now + DRIFT; step++) {
			boolean same = MessageDigest.isEqual(code(secret, step, 6).getBytes(StandardCharsets.US_ASCII),
					code.getBytes(StandardCharsets.US_ASCII));
			if (same && step > used && found < 0) found = step;
		}
		return found;
	}

	/** 인증 앱이 읽는 QR의 내용. 비밀값이 들어 있으므로 QR 그림으로만 내보낸다. */
	static String uri(String issuer, String account, byte[] secret) {
		String name = encode(issuer);
		return "otpauth://totp/" + name + ":" + encode(account) + "?secret=" + base32(secret) + "&issuer=" + name
				+ "&algorithm=SHA1&digits=6&period=" + PERIOD;
	}

	private static String encode(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
	}

	/** SECRET_BYTES가 5의 배수라 채움 문자가 없다. */
	static String base32(byte[] bytes) {
		StringBuilder out = new StringBuilder();
		int buffer = 0;
		int bits = 0;
		for (byte b : bytes) {
			buffer = (buffer << 8 | b & 0xff) & 0xffff;
			bits += 8;
			while (bits >= 5) {
				bits -= 5;
				out.append(BASE32.charAt(buffer >> bits & 31));
			}
		}
		return out.toString();
	}

}
