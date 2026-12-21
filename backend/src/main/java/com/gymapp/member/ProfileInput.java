package com.gymapp.member;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

import tools.jackson.databind.JsonNode;

/** 04와 X8의 동일한 Profile 형식. 숫자·배열을 문자열이나 날짜로 강제 변환하지 않는다. */
public record ProfileInput(String name, LocalDate birthDate, String gender) {

	// Java 공백과 Unicode White_Space(줄 바꿈 없는 공백 등)의 합집합. 양끝 정리는 04·X8 공통 DB 함수가 한다.
	private static final Pattern BLANK_NAME = Pattern.compile("[\\p{javaWhitespace}\\p{IsWhite_Space}]*");

	public static ProfileInput parse(JsonNode input) {
		if (input == null || !input.isObject() || !input.propertyNames().equals(Set.of("name", "birthDate", "gender"))) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return parse(input.get("name"), input.get("birthDate"), input.get("gender"));
	}

	static ProfileInput parse(JsonNode name, JsonNode birthDate, JsonNode gender) {
		if (!name.isString() || BLANK_NAME.matcher(name.asString()).matches() || name.asString().indexOf(0) >= 0
				|| !birthDate.isString() || !birthDate.asString().matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")
				|| !gender.isString() || !Set.of("male", "female").contains(gender.asString())) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		try {
			LocalDate date = LocalDate.parse(birthDate.asString());
			if (date.getYear() == 0) {
				throw new ApiException(ErrorCode.INVALID_INPUT);
			}
			return new ProfileInput(name.asString(), date, gender.asString());
		}
		catch (DateTimeParseException ex) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
	}

	Map<String, String> arguments() {
		return Map.of("name", name, "birth_date", birthDate.toString(), "gender", gender);
	}

}
