package com.gymapp.common.api;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.gymapp.common.db.SqlStateErrorTranslator;

/**
 * 컨트롤러에서 난 예외를 봉투와 HTTP 상태로 바꾼다(결정 D12). DB 오류 원문·SQLSTATE 는 응답에 싣지 않는다(07 2장).
 * 로그에는 오류 코드와 예외 종류만 남기고 요청 본문·파라미터는 남기지 않는다(06 6장).
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

	private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

	private final SqlStateErrorTranslator sqlStateTranslator;

	public GlobalExceptionHandler(SqlStateErrorTranslator sqlStateTranslator) {
		this.sqlStateTranslator = sqlStateTranslator;
	}

	@ExceptionHandler(ApiException.class)
	ResponseEntity<ApiResponse<Void>> handleApi(ApiException ex) {
		ResponseEntity.BodyBuilder builder = ResponseEntity.status(ex.code().status());
		if (ex.retryAfter() != null) {
			builder.header(HttpHeaders.RETRY_AFTER, Long.toString(Math.max(1, ex.retryAfter().toSeconds())));
		}
		return builder.body(ApiResponse.failure(ex.code()));
	}

	@ExceptionHandler({ MethodArgumentNotValidException.class, HttpMessageNotReadableException.class,
			MethodArgumentTypeMismatchException.class, HttpMediaTypeNotSupportedException.class })
	ResponseEntity<ApiResponse<Void>> handleInvalidInput(Exception ex) {
		return respond(ErrorCode.INVALID_INPUT);
	}

	@ExceptionHandler(HttpRequestMethodNotSupportedException.class)
	ResponseEntity<ApiResponse<Void>> handleMethod(HttpRequestMethodNotSupportedException ex) {
		return respond(ErrorCode.ACCESS_DENIED);
	}

	@ExceptionHandler(NoResourceFoundException.class)
	ResponseEntity<ApiResponse<Void>> handleNotFound(NoResourceFoundException ex) {
		return respond(ErrorCode.ACCESS_DENIED);
	}

	@ExceptionHandler(DataAccessException.class)
	ResponseEntity<ApiResponse<Void>> handleDataAccess(DataAccessException ex) {
		ErrorCode code = this.sqlStateTranslator.translate(ex);
		if (code == ErrorCode.INTERNAL_ERROR || code == ErrorCode.TEMPORARILY_UNAVAILABLE) {
			log.warn("DB 오류 code={} sqlState={} type={}", code, SqlStateErrorTranslator.sqlState(ex),
					ex.getClass().getSimpleName());
		}
		return respond(code);
	}

	@ExceptionHandler(Exception.class)
	ResponseEntity<ApiResponse<Void>> handleUnexpected(Exception ex) {
		log.error("예상하지 못한 오류 type={}", ex.getClass().getName(), ex);
		return respond(ErrorCode.INTERNAL_ERROR);
	}

	private static ResponseEntity<ApiResponse<Void>> respond(ErrorCode code) {
		return ResponseEntity.status(code.status()).body(ApiResponse.failure(code));
	}

}
