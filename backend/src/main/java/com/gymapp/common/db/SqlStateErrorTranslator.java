package com.gymapp.common.db;

import java.sql.SQLException;
import java.util.Map;

import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.stereotype.Component;

import com.gymapp.common.api.ErrorCode;

/**
 * DB 함수가 낸 SQLSTATE 를 07 오류 코드로 바꾼다. 우리 함수의 사용자 정의 SQLSTATE(GA0xx)는 V2·V3·V5 머리 주석과 같다.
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
			// V5 예약·수강권 업무 거절(V5 머리 주석의 표와 같아야 한다)
			Map.entry("GA009", ErrorCode.NOT_OPEN),
			Map.entry("GA010", ErrorCode.BOOKING_CLOSED),
			Map.entry("GA011", ErrorCode.CLASS_FULL),
			Map.entry("GA012", ErrorCode.WAITLIST_CLOSED),
			Map.entry("GA013", ErrorCode.TIME_CONFLICT),
			Map.entry("GA014", ErrorCode.PASS_REVOKED),
			Map.entry("GA015", ErrorCode.PASS_TYPE_MISMATCH),
			Map.entry("GA016", ErrorCode.PASS_EXPIRED),
			Map.entry("GA017", ErrorCode.PASS_OUT_OF_PERIOD),
			Map.entry("GA018", ErrorCode.PASS_ON_HOLD),
			Map.entry("GA019", ErrorCode.PASS_EXHAUSTED),
			Map.entry("GA020", ErrorCode.CANCEL_CLOSED),
			Map.entry("GA021", ErrorCode.CANCEL_LIMIT_EXCEEDED),
			Map.entry("GA022", ErrorCode.HOLD_CONFLICT),
			Map.entry("GA023", ErrorCode.HOLD_LIMIT_EXCEEDED),
			// V26 번호 변경(A6)의 새 번호 점유
			Map.entry("GA024", ErrorCode.PHONE_TAKEN),
			// V38 지워진 공지의 상세(27)
			Map.entry("GA025", ErrorCode.ANNOUNCEMENT_DELETED),
			// 입력 문자열의 NUL(U+0000)은 jsonb에 담을 수 없다. 저장된 jsonb에는 있을 수 없으므로 언제나 입력 오류다.
			// 본문의 NUL은 RequestBodyCheck가 먼저 거절한다. 조회 문자열의 NUL은 문자열 인자라 22021이다.
			Map.entry("22P05", ErrorCode.INVALID_INPUT),
			Map.entry("22021", ErrorCode.INVALID_INPUT),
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
