package com.gymapp.common.api;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;

/**
 * NUL(U+0000)이 든 JSON 본문을 DB에 보내기 전에 거절한다. DB의 jsonb도 거절하지만 그때는 입력 일부가 PostgreSQL 로그에 남는다.
 * JSON에서 NUL은 {@code \}{@code u0000}으로만 쓸 수 있다(날것의 제어 문자는 읽기 단계에서 거절된다).
 */
@RestControllerAdvice
class NulBodyAdvice extends RequestBodyAdviceAdapter {

	/** 앞의 역슬래시가 짝수 개일 때만 NUL이다. 홀수면 역슬래시와 u0000 글자다. */
	private static final Pattern NUL = Pattern.compile("(?<!\\\\)(?:\\\\\\\\)*+\\\\u0000");

	@Override
	public boolean supports(MethodParameter parameter, Type type, Class<? extends HttpMessageConverter<?>> converter) {
		return true;
	}

	@Override
	public HttpInputMessage beforeBodyRead(HttpInputMessage message, MethodParameter parameter, Type type,
			Class<? extends HttpMessageConverter<?>> converter) throws IOException {
		byte[] body = message.getBody().readAllBytes();
		if (NUL.matcher(new String(body, StandardCharsets.ISO_8859_1)).find()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return new HttpInputMessage() {
			@Override
			public InputStream getBody() {
				return new ByteArrayInputStream(body);
			}

			@Override
			public HttpHeaders getHeaders() {
				return message.getHeaders();
			}
		};
	}

}
