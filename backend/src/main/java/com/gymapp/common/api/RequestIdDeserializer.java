package com.gymapp.common.api;

import java.util.UUID;
import java.util.regex.Pattern;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

/** 07의 R은 8-4-4-4-12 자리 UUID 문자열이다. Jackson의 바이너리 대체 표기와 공백 제거를 허용하지 않는다. */
public final class RequestIdDeserializer extends ValueDeserializer<UUID> {

	private static final Pattern UUID_TEXT = Pattern.compile("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}",
			Pattern.CASE_INSENSITIVE);

	@Override
	public UUID deserialize(JsonParser parser, DeserializationContext context) {
		if (!parser.hasToken(JsonToken.VALUE_STRING) || !UUID_TEXT.matcher(parser.getString()).matches()) {
			return context.reportInputMismatch(UUID.class, "requestId는 UUID 문자열이어야 합니다");
		}
		return UUID.fromString(parser.getString());
	}

}
