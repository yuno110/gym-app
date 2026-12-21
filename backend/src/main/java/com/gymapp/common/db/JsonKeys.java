package com.gymapp.common.db;

import java.util.Map;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * DB 조회 함수가 돌려준 snake_case 키를 07 의 lowerCamelCase 로 바꾼다(07 1장 "응답 키를 camelCase 로"). 값(열거값·
 * 불투명 문자열·NULL)은 그대로 둔다. V4 의 CenterRepository 와 같은 규칙이다.
 */
public final class JsonKeys {

	private JsonKeys() {
	}

	public static JsonNode camel(ObjectMapper mapper, JsonNode node) {
		if (node == null) {
			return null;
		}
		if (node.isObject()) {
			ObjectNode out = mapper.createObjectNode();
			for (Map.Entry<String, JsonNode> e : node.properties()) {
				out.set(camelKey(e.getKey()), camel(mapper, e.getValue()));
			}
			return out;
		}
		if (node.isArray()) {
			ArrayNode out = mapper.createArrayNode();
			for (JsonNode e : node) {
				out.add(camel(mapper, e));
			}
			return out;
		}
		return node;
	}

	/** camelCase → snake_case(X8 input 의 키, 07 1장). 이미 snake_case 인 키는 그대로다. */
	public static String snakeKey(String key) {
		StringBuilder b = new StringBuilder(key.length() + 4);
		for (char c : key.toCharArray()) {
			if (Character.isUpperCase(c)) {
				b.append('_').append(Character.toLowerCase(c));
			}
			else {
				b.append(c);
			}
		}
		return b.toString();
	}

	public static String camelKey(String key) {
		StringBuilder b = new StringBuilder(key.length());
		boolean upper = false;
		for (char c : key.toCharArray()) {
			if (c == '_') {
				upper = true;
			}
			else {
				b.append(upper ? Character.toUpperCase(c) : c);
				upper = false;
			}
		}
		return b.toString();
	}

}
