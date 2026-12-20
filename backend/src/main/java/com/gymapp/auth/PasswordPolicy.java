package com.gymapp.auth;

import java.nio.charset.StandardCharsets;

import org.springframework.stereotype.Component;

/**
 * 비밀번호 규칙(01 9장 인증번호와 비밀번호 설정): 8자 이상, 영문 소문자·대문자·숫자·특수문자를 모두 포함.
 * 특수문자로 인정하는 것은 {@link #SPECIALS} 뿐이다(전환 전 Supabase 규칙, 앱 입력 검사와 같은 목록).
 * 그 밖의 문자는 막지 않는다. BCrypt 가 72바이트까지만 쓰므로 UTF-8 72바이트를 넘으면 거절한다(이 단계에서 정함).
 */
@Component
public class PasswordPolicy {

	public static final String SPECIALS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

	public static final int MIN_LENGTH = 8;

	public static final int MAX_UTF8_BYTES = 72;

	public boolean isAcceptable(String password) {
		if (password == null || password.codePointCount(0, password.length()) < MIN_LENGTH
				|| password.getBytes(StandardCharsets.UTF_8).length > MAX_UTF8_BYTES) {
			return false;
		}
		boolean lower = false;
		boolean upper = false;
		boolean digit = false;
		boolean special = false;
		for (int i = 0; i < password.length(); i++) {
			char c = password.charAt(i);
			if (c >= 'a' && c <= 'z') {
				lower = true;
			}
			else if (c >= 'A' && c <= 'Z') {
				upper = true;
			}
			else if (c >= '0' && c <= '9') {
				digit = true;
			}
			else if (SPECIALS.indexOf(c) >= 0) {
				special = true;
			}
		}
		return lower && upper && digit && special;
	}

}
