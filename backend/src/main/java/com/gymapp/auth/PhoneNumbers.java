package com.gymapp.auth;

import java.util.Optional;
import java.util.regex.Pattern;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

/**
 * 번호 정규화(07 3장 Phone, 05 3장): 국내 010 과 뒤 8자리만 받아 8210 과 뒤 8자리로 바꾼다. 그 밖은 INVALID_INPUT.
 */
public final class PhoneNumbers {

	private static final Pattern DOMESTIC = Pattern.compile("010[0-9]{8}");

	private PhoneNumbers() {
	}

	public static String normalize(String input) {
		if (input == null || !DOMESTIC.matcher(input).matches()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return "82" + input.substring(1);
	}

	/** 형식이 맞으면 정규화 번호, 아니면 빈 값(A3 가 형식 오류도 다른 실패와 같은 응답을 내기 위해 쓴다). */
	public static Optional<String> tryNormalize(String input) {
		return (input == null || !DOMESTIC.matcher(input).matches()) ? Optional.empty()
				: Optional.of("82" + input.substring(1));
	}

	/** 로그용 가림 표기(뒤 4자리만). 가짜 발송기 출력에서만 쓴다. */
	public static String mask(String normalized) {
		return "****" + normalized.substring(Math.max(0, normalized.length() - 4));
	}

}
