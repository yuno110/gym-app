package com.gymapp.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.regex.Pattern;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.stereotype.Component;

/**
 * 인증번호 생성과 해시(01 9장, 04 34). 서버 난수 6자리, DB 에는 HMAC-SHA256(인증번호 해시 비밀, purpose:phone:code)만 둔다.
 * 요청 IP 도 같은 비밀로 HMAC 해 IP별 제한에만 쓴다(원문 IP 를 저장하지 않는다).
 */
@Component
public class OtpCodes {

	private static final Pattern CODE = Pattern.compile("[0-9]{6}");

	private final SecureRandom random = new SecureRandom();

	private final SecretKeySpec key;

	public OtpCodes(AuthProperties properties) {
		this.key = new SecretKeySpec(Secrets.decode(properties.otp().hashSecret(), "gym.auth.otp.hash-secret"),
				"HmacSHA256");
	}

	public String generate() {
		return String.format("%06d", this.random.nextInt(1_000_000));
	}

	public static boolean isWellFormed(String code) {
		return code != null && CODE.matcher(code).matches();
	}

	public byte[] codeHash(String phone, OtpPurpose purpose, String code) {
		return hmac(purpose.value() + ":" + phone + ":" + code);
	}

	public byte[] ipHash(String ip) {
		return (ip == null || ip.isBlank()) ? null : hmac("ip:" + ip);
	}

	/** 01 기록은 발송·로그인과 서로 다른 용도 표기를 사용한다. */
	byte[] lookupPhoneHash(String normalized) {
		return hmac("phone-status:phone:" + normalized);
	}

	byte[] lookupIpHash(String ip) {
		return hmac("phone-status:ip:" + ip);
	}

	private byte[] hmac(String value) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(this.key);
			return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("HMAC-SHA256 사용 불가", ex);
		}
	}

}
