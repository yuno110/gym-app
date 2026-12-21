package com.gymapp.member;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;

import tools.jackson.databind.JsonNode;

/** 04와 X8의 동일한 Profile 형식. 숫자·배열을 문자열이나 날짜로 강제 변환하지 않는다. */
public record ProfileInput(String name, LocalDate birthDate, String gender) {

	public static ProfileInput parse(JsonNode input) {
		if (input == null || !input.isObject() || !input.propertyNames().equals(Set.of("name", "birthDate", "gender"))) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return parse(input.get("name"), input.get("birthDate"), input.get("gender"));
	}

	static ProfileInput parse(JsonNode name, JsonNode birthDate, JsonNode gender) {
		if (!name.isString() || name.asString().isBlank() || name.asString().indexOf(0) >= 0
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
