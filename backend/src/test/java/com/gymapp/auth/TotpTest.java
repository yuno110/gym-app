package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

/** 인증 앱 번호 계산과 비밀값 암호화. DB 없이 본다. */
@ExtendWith(OutputCaptureExtension.class)
class TotpTest {

	private static final byte[] RFC = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);
	private static final UUID ACCOUNT = UUID.randomUUID();
	private static final String KEY1 = key('a');
	private static final String KEY2 = key('b');

	private static String key(char fill) {
		return Base64.getEncoder().encodeToString(String.valueOf(fill).repeat(32).getBytes(StandardCharsets.US_ASCII));
	}

	private static AdminOtpCipher cipher(String keys) {
		return new AdminOtpCipher(new AuthProperties(null, null, null, null, null, null, null,
				new AuthProperties.AdminOtp(keys, "시험", Duration.ofMinutes(5))));
	}

	/** RFC 6238 부록 B의 SHA-1 값. 6자리는 같은 값의 뒤 여섯 자리다. */
	@Test
	void rfc6238AppendixBValues() {
		Map.of(59L, "94287082", 1111111109L, "07081804", 1111111111L, "14050471", 1234567890L, "89005924",
				2000000000L, "69279037", 20000000000L, "65353130").forEach((time, expected) -> {
			assertThat(Totp.code(RFC, Totp.step(time), 8)).isEqualTo(expected);
			assertThat(Totp.code(RFC, Totp.step(time), 6)).isEqualTo(expected.substring(2));
			assertThat(Totp.match(RFC, expected.substring(2), time, -1)).isEqualTo(Totp.step(time));
		});
		assertThat(Totp.base32(RFC)).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
	}

	@Test
	void acceptsOneStepEachSideAndNeverAnUsedOrEarlierStep() {
		long time = 1111111110L; // 구간의 첫 순간
		long step = Totp.step(time);
		String now = Totp.code(RFC, step, 6);
		assertThat(Totp.match(RFC, now, time - 30, -1)).isEqualTo(step);
		assertThat(Totp.match(RFC, now, time - 31, -1)).isEqualTo(-1);
		assertThat(Totp.match(RFC, now, time + 59, -1)).isEqualTo(step);
		assertThat(Totp.match(RFC, now, time + 60, -1)).isEqualTo(-1);
		assertThat(Totp.match(RFC, now, time, step)).isEqualTo(-1);
		assertThat(Totp.match(RFC, Totp.code(RFC, step - 1, 6), time, step)).isEqualTo(-1);
		assertThat(Totp.match(RFC, Totp.code(RFC, step + 1, 6), time, step)).isEqualTo(step + 1);
	}

	@Test
	void uriEscapesNamesAndUsesTheCommonParameters() {
		assertThat(Totp.uri("gym app&x", "a.b_c-1", RFC)).isEqualTo("otpauth://totp/gym%20app%26x:a.b_c-1"
				+ "?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=gym%20app%26x&algorithm=SHA1&digits=6&period=30");
		assertThat(Totp.newSecret()).hasSize(20).isNotEqualTo(Totp.newSecret());
	}

	@Test
	void sealedValueOpensOnlyForItsAccountAndKey() {
		AdminOtpCipher cipher = cipher("1:" + KEY1);
		var first = cipher.seal(ACCOUNT, RFC);
		assertThat(first.value()).hasSize(48).isNotEqualTo(cipher.seal(ACCOUNT, RFC).value());
		assertThat(cipher.open(ACCOUNT, first.value(), 1)).isEqualTo(RFC);
		unavailable(() -> cipher.open(UUID.randomUUID(), first.value(), 1));
		byte[] broken = first.value().clone();
		broken[20] ^= 1;
		unavailable(() -> cipher.open(ACCOUNT, broken, 1));
		unavailable(() -> cipher("1:" + KEY2).open(ACCOUNT, first.value(), 1));
		// 같은 열쇠를 다른 번호로 옮겨도 풀리지 않는다.
		unavailable(() -> cipher("2:" + KEY1).open(ACCOUNT, first.value(), 2));
	}

	@Test
	void newKeyIsUsedFirstWhilePreviousKeyStillOpens() {
		var old = cipher("1:" + KEY1).seal(ACCOUNT, RFC);
		AdminOtpCipher rotated = cipher("2:" + KEY2 + ", 1:" + KEY1);
		assertThat(rotated.open(ACCOUNT, old.value(), old.keyNo())).isEqualTo(RFC);
		assertThat(rotated.outdated(1)).isTrue();
		assertThat(rotated.outdated(2)).isFalse();
		assertThat(rotated.seal(ACCOUNT, RFC).keyNo()).isEqualTo(2);
		unavailable(() -> cipher("2:" + KEY2).open(ACCOUNT, old.value(), old.keyNo()));
	}

	@Test
	void missingOrWrongKeysCloseTheLoginAndTellWhyWithoutTheValue(CapturedOutput output) {
		String shortKey = Base64.getEncoder().encodeToString("sixteen-byte-key".getBytes(StandardCharsets.US_ASCII));
		for (String keys : new String[] { null, " ", KEY1, "0:" + KEY1, "1:" + shortKey, "1:!!" + KEY1,
				"1:" + KEY1 + ",1:" + KEY2, "1:" + KEY1 + "," }) {
			AdminOtpCipher cipher = cipher(keys);
			unavailable(() -> cipher.requireUsable(ACCOUNT, null, null));
			unavailable(() -> cipher.requireUsable(ACCOUNT, new byte[48], 1));
		}
		assertThat(output).contains("GYM_ADMIN_OTP_KEYS 설정 없음", "형식 오류", "32바이트가 아님", "Base64가 아님", "두 번 있음",
				"열쇠 1번이 설정에 없음").doesNotContain(KEY1, KEY2, shortKey);
	}

	@Test
	void bootstrapCommandAcceptsOnlyTheThreeForms() {
		assertThat(AdminBootstrap.Command.parse(new String[] { "admin-bootstrap", "create" }))
			.isEqualTo(AdminBootstrap.Command.CREATE);
		assertThat(AdminBootstrap.Command.parse(new String[] { "admin-bootstrap", "recover" }))
			.isEqualTo(AdminBootstrap.Command.RECOVER);
		assertThat(AdminBootstrap.Command.parse(new String[] { "admin-bootstrap", "recover", "--reset-otp" }))
			.isEqualTo(AdminBootstrap.Command.RESET_OTP);
		for (String[] wrong : new String[][] { { "admin-bootstrap" }, { "admin-bootstrap", "create", "--reset-otp" },
				{ "admin-bootstrap", "--reset-otp" }, { "admin-bootstrap", "recover", "--reset" },
				{ "admin-bootstrap", "recover", "--reset-otp", "x" }, { "admin-bootstrap", "recover --reset-otp" } }) {
			assertThat(AdminBootstrap.Command.parse(wrong)).as(String.join("|", wrong)).isNull();
			assertThatThrownBy(() -> AdminBootstrap.run(wrong)).isInstanceOf(IllegalArgumentException.class);
		}
	}

	private static void unavailable(Runnable work) {
		assertThatThrownBy(work::run).isInstanceOfSatisfying(ApiException.class,
				ex -> assertThat(ex.code()).isEqualTo(ErrorCode.TEMPORARILY_UNAVAILABLE));
	}

}
