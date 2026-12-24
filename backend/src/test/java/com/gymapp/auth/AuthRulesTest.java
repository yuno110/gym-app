package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;

import com.gymapp.common.api.ApiException;

/** 비밀번호 규칙·번호 형식·최근 인증 판정의 단위 시험. */
class AuthRulesTest {

	private final PasswordPolicy policy = new PasswordPolicy();

	@Test
	void passwordPolicyFollowsDocumentedRules() {
		assertThat(this.policy.isAcceptable("Abcdef1!")).isTrue();
		for (char special : PasswordPolicy.SPECIALS.toCharArray()) {
			assertThat(this.policy.isAcceptable("Abcdef1" + special)).as(String.valueOf(special)).isTrue();
		}
		assertThat(this.policy.isAcceptable("Abcde1!")).isFalse(); // 7자
		assertThat(this.policy.isAcceptable("abcdef1!")).isFalse(); // 대문자 없음
		assertThat(this.policy.isAcceptable("ABCDEF1!")).isFalse(); // 소문자 없음
		assertThat(this.policy.isAcceptable("Abcdefg!")).isFalse(); // 숫자 없음
		assertThat(this.policy.isAcceptable("Abcdefg1")).isFalse(); // 특수문자 없음
		assertThat(this.policy.isAcceptable("Abcdefg1 ")).isFalse(); // 공백은 특수문자가 아님
		assertThat(this.policy.isAcceptable("Abcdef1한")).isFalse(); // 목록 밖 문자는 특수문자로 세지 않음
		assertThat(this.policy.isAcceptable("Abcdef1!한글")).isTrue(); // 목록 밖 문자 자체는 막지 않음
		assertThat(this.policy.isAcceptable("Aa1!" + "x".repeat(68))).isTrue(); // 72바이트
		assertThat(this.policy.isAcceptable("Aa1!" + "x".repeat(69))).isFalse(); // 73바이트
		assertThat(this.policy.isAcceptable(null)).isFalse();
	}

	@Test
	void onlyDomestic010PhoneIsAcceptedAsIs() {
		assertThat(PhoneNumbers.require("01012345678")).isEqualTo("01012345678");
		for (String bad : new String[] { "010-1234-5678", "+821012345678", "821012345678", "0111234567", "0101234567",
				"010123456789", "", null }) {
			assertThat(PhoneNumbers.isValid(bad)).as(String.valueOf(bad)).isFalse();
			assertThatThrownBy(() -> PhoneNumbers.require(bad)).as(String.valueOf(bad)).isInstanceOf(ApiException.class);
		}
		assertThat(PhoneNumbers.mask("01012345678")).isEqualTo("****5678");
	}

	@Test
	void recentAuthenticationUsesStrictWindow() {
		Instant now = Instant.parse("2026-12-20T00:10:00Z");
		Duration tenMinutes = Duration.ofMinutes(10);
		assertThat(RecentAuthentication.isRecent(now.minus(Duration.ofMinutes(9)).minusSeconds(59), tenMinutes, now)).isTrue();
		assertThat(RecentAuthentication.isRecent(now.minus(tenMinutes), tenMinutes, now)).isFalse();
		assertThat(RecentAuthentication.isRecent(now, Duration.ofMinutes(5), now)).isTrue();
		assertThat(RecentAuthentication.isRecent(now.plusSeconds(1), tenMinutes, now)).isFalse();
		assertThat(RecentAuthentication.isRecent(null, tenMinutes, now)).isFalse();
	}

}
