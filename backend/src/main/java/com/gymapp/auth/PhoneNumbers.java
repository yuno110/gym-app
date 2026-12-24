package com.gymapp.auth;

import java.util.regex.Pattern;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

/**
 * 번호 형식(07 3장 Phone, 05 3장): 국내 010 과 뒤 8자리만 받아 그대로 저장한다. 그 밖은 INVALID_INPUT.
 */
public final class PhoneNumbers {

	private static final Pattern DOMESTIC = Pattern.compile("010[0-9]{8}");

	private PhoneNumbers() {
	}

	/** 형식이 맞으면 받은 번호를 그대로 돌려준다. */
	public static String require(String input) {
		if (!isValid(input)) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return input;
	}

	/** A3 가 형식 오류도 다른 실패와 같은 응답을 내기 위해 쓴다. */
	public static boolean isValid(String input) {
		return input != null && DOMESTIC.matcher(input).matches();
	}

	/** 로그용 가림 표기(뒤 4자리만). 가짜 발송기 출력에서만 쓴다. */
	public static String mask(String phone) {
		return "****" + phone.substring(Math.max(0, phone.length() - 4));
	}

}
