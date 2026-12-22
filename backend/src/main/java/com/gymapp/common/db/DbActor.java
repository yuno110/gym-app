package com.gymapp.common.db;

import java.util.Objects;
import java.util.UUID;

/**
 * Spring 이 검증한 호출 주체: 계정 U(접근 토큰 sub)와 세션 S(sid). DB 에는 거래 한정 설정값으로만 넘긴다(결정 D3).
 * activityId는 앱 관리자의 요청에만 있다. 성공한 변경의 활동 기록(45)이 이 ID로 남는다. 직원과 회원은 null이다.
 */
public record DbActor(UUID accountId, UUID sessionId, UUID activityId) {

	public DbActor(UUID accountId, UUID sessionId) {
		this(accountId, sessionId, null);
	}

	public DbActor {
		Objects.requireNonNull(accountId, "accountId");
		Objects.requireNonNull(sessionId, "sessionId");
	}

}
