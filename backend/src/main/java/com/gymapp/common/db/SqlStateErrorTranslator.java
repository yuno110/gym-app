package com.gymapp.common.db;

import java.sql.SQLException;
import java.util.Map;

import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.stereotype.Component;

import com.gymapp.common.api.ErrorCode;

/**
 * DB 함수가 낸 SQLSTATE 를 07 오류 코드로 바꾼다. 우리 함수의 사용자 정의 SQLSTATE(GA0xx)는 V2·V3 머리 주석과 같다.
 * 잠금 대기 초과·교착·직렬화 실패·문장 시간 초과는 효과가 없는 일시 실패로 본다(05 2장, 동시성 단순화 결정 4).
 * 권한 오류(42501)를 포함한 나머지는 배포·불변식 오류로 보고 자동 재시도 없이 운영 확인 대상(INTERNAL_ERROR)이다.
 */
@Component
public class SqlStateErrorTranslator {

	private static final Map<String, ErrorCode> CODES = Map.ofEntries(
			Map.entry("GA001", ErrorCode.SESSION_INVALID),
			Map.entry("GA002", ErrorCode.INVALID_INPUT),
			Map.entry("GA003", ErrorCode.REAUTH_REQUIRED),
			Map.entry("GA004", ErrorCode.ACCESS_DENIED),
			Map.entry("GA005", ErrorCode.STATE_CHANGED),
			Map.entry("GA006", ErrorCode.REQUEST_CONFLICT),
			Map.entry("GA007", ErrorCode.TERMS_CHANGED),
			Map.entry("GA008", ErrorCode.SIGNUP_INCOMPLETE),
			Map.entry("55P03", ErrorCode.TEMPORARILY_UNAVAILABLE),
			Map.entry("40P01", ErrorCode.TEMPORARILY_UNAVAILABLE),
			Map.entry("40001", ErrorCode.TEMPORARILY_UNAVAILABLE),
			Map.entry("57014", ErrorCode.TEMPORARILY_UNAVAILABLE),
			// 연결 실패 계열(08xxx)은 아래 접두 규칙으로 처리한다.
			Map.entry("57P01", ErrorCode.TEMPORARILY_UNAVAILABLE));

	public ErrorCode translate(Throwable error) {
		String state = sqlState(error);
		if (state == null) {
			// 연결 획득 실패·일시 오류만 재시도 가능으로 본다. 결과 건수 불일치 같은 나머지는 서버 오류다.
			return (error instanceof DataAccessResourceFailureException || error instanceof TransientDataAccessException)
					? ErrorCode.TEMPORARILY_UNAVAILABLE : ErrorCode.INTERNAL_ERROR;
		}
		ErrorCode code = CODES.get(state);
		if (code != null) {
			return code;
		}
		if (state.startsWith("08")) {
			return ErrorCode.TEMPORARILY_UNAVAILABLE;
		}
		return ErrorCode.INTERNAL_ERROR;
	}

	/** 원인 사슬에서 첫 SQLSTATE 를 찾는다. 없으면 null(연결 획득 실패 등). */
	public static String sqlState(Throwable error) {
		for (Throwable t = error; t != null; t = t.getCause()) {
			if (t instanceof SQLException sql && sql.getSQLState() != null) {
				return sql.getSQLState();
			}
		}
		return null;
	}

}
