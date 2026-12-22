package com.gymapp.push;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.stereotype.Component;

import com.gymapp.common.crypto.AesKeys;

/**
 * 업체를 거쳐 앱에 가는 불투명 참조(05 "커밋 후 발송 작업자", 06 5절). 발송 ID·기기·세션·등록 시각·만료를 AES-256-GCM으로
 * 암호화하고 난수를 섞어 매번 다르다. 이 값만으로는 아무것도 읽을 수 없다. E6이 로그인한 회원의 현재 등록과 대조한다.
 */
@Component
public class PushReference {

	private static final int NONCE = 12;
	private static final int BODY = 16 * 3 + 8 * 2;
	private static final int LENGTH = 4 + NONCE + BODY + 16;

	/** 시각은 DB와 같은 마이크로초까지다. */
	public record Target(UUID outboxId, UUID deviceId, UUID sessionId, Instant registeredAt, Instant expiresAt) {
	}

	private final SecureRandom random = new SecureRandom();
	private final Map<Integer, SecretKeySpec> keys;

	PushReference(PushProperties properties) {
		String value = properties.referenceKeys();
		if (!properties.enabled() && (value == null || value.isBlank())) {
			this.keys = Map.of();
			return;
		}
		try {
			this.keys = AesKeys.parse(value);
		}
		catch (IllegalArgumentException ex) {
			throw new IllegalStateException("푸시 발송을 켤 수 없음: GYM_PUSH_REFERENCE_KEYS " + ex.getMessage());
		}
	}

	public String seal(Target target) {
		int keyNo = this.keys.keySet().iterator().next();
		byte[] nonce = new byte[NONCE];
		this.random.nextBytes(nonce);
		ByteBuffer body = ByteBuffer.allocate(BODY);
		for (UUID id : new UUID[] { target.outboxId(), target.deviceId(), target.sessionId() }) {
			body.putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits());
		}
		body.putLong(micros(target.registeredAt())).putLong(micros(target.expiresAt()));
		try {
			byte[] sealed = cipher(Cipher.ENCRYPT_MODE, keyNo, nonce).doFinal(body.array());
			return Base64.getUrlEncoder().withoutPadding()
				.encodeToString(ByteBuffer.allocate(LENGTH).putInt(keyNo).put(nonce).put(sealed).array());
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("푸시 참조 암호화 실패", ex);
		}
	}

	/** 우리가 만든 참조가 아니면 비어 있다. */
	public Optional<Target> open(String reference) {
		try {
			ByteBuffer in = ByteBuffer.wrap(Base64.getUrlDecoder().decode(reference));
			if (in.remaining() != LENGTH) {
				return Optional.empty();
			}
			int keyNo = in.getInt();
			if (!this.keys.containsKey(keyNo)) {
				return Optional.empty();
			}
			byte[] nonce = new byte[NONCE];
			in.get(nonce);
			byte[] sealed = new byte[in.remaining()];
			in.get(sealed);
			ByteBuffer body = ByteBuffer.wrap(cipher(Cipher.DECRYPT_MODE, keyNo, nonce).doFinal(sealed));
			return Optional.of(new Target(id(body), id(body), id(body), instant(body), instant(body)));
		}
		catch (IllegalArgumentException | GeneralSecurityException ex) {
			return Optional.empty();
		}
	}

	private static UUID id(ByteBuffer body) {
		return new UUID(body.getLong(), body.getLong());
	}

	private static Instant instant(ByteBuffer body) {
		return Instant.EPOCH.plus(body.getLong(), ChronoUnit.MICROS);
	}

	private static long micros(Instant at) {
		return ChronoUnit.MICROS.between(Instant.EPOCH, at);
	}

	private Cipher cipher(int mode, int keyNo, byte[] nonce) throws GeneralSecurityException {
		Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
		cipher.init(mode, this.keys.get(keyNo), new GCMParameterSpec(128, nonce));
		cipher.updateAAD(("gym-push:" + keyNo).getBytes(StandardCharsets.UTF_8));
		return cipher;
	}

}
