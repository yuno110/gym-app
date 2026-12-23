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
 * 모든 요청 본문을 읽기 전에 지나는 곳이다. 너무 큰 본문과 NUL이 든 본문을 INVALID_INPUT으로 거절한다.
 *
 * <p>NUL(U+0000)이 든 JSON 본문을 DB에 보내기 전에 거절한다. DB의 jsonb도 거절하지만 그때는 입력 일부가 PostgreSQL 로그에 남는다.
 * JSON에서 NUL은 {@code \}{@code u0000}으로만 쓸 수 있다(날것의 제어 문자는 읽기 단계에서 거절된다).
 */
@RestControllerAdvice
class RequestBodyCheck extends RequestBodyAdviceAdapter {

	/** 본문 크기 상한 1MB. 가장 긴 정상 입력(글자 수 상한을 채운 공지)은 모두 이스케이프해도 수십 KB다. */
	static final int MAX_BYTES = 1024 * 1024;

	/** 앞의 역슬래시가 짝수 개일 때만 NUL이다. 홀수면 역슬래시와 u0000 글자다. */
	private static final Pattern NUL = Pattern.compile("(?<!\\\\)(?:\\\\\\\\)*+\\\\u0000");

	@Override
	public boolean supports(MethodParameter parameter, Type type, Class<? extends HttpMessageConverter<?>> converter) {
		return true;
	}

	@Override
	public HttpInputMessage beforeBodyRead(HttpInputMessage message, MethodParameter parameter, Type type,
			Class<? extends HttpMessageConverter<?>> converter) throws IOException {
		// 길이를 알리지 않은 요청은 상한보다 한 바이트까지만 읽어 본다.
		byte[] body = message.getHeaders().getContentLength() > MAX_BYTES ? null : message.getBody().readNBytes(MAX_BYTES + 1);
		if (body == null || body.length > MAX_BYTES || NUL.matcher(new String(body, StandardCharsets.ISO_8859_1)).find()) {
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
