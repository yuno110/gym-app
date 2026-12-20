package com.gymapp.common.db;

import java.util.Objects;
import java.util.UUID;

/**
 * Spring 이 검증한 호출 주체: 계정 U(접근 토큰 sub)와 세션 S(sid). DB 에는 거래 한정 설정값으로만 넘긴다(결정 D3).
 */
public record DbActor(UUID accountId, UUID sessionId) {

	public DbActor {
		Objects.requireNonNull(accountId, "accountId");
		Objects.requireNonNull(sessionId, "sessionId");
	}

}
