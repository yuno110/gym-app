package com.gymapp.auth;

import java.time.Instant;
import java.util.UUID;

import com.gymapp.common.db.DbActor;

/**
 * 매 요청 세션 검사(D9)를 통과한 주체. 시각은 세션 행의 값이다(최근 인증 판정용).
 * qualificationId와 activityId는 앱 관리자에게만 있다. 자격과 이 요청 한 번의 활동 기록 ID다.
 */
public record AuthPrincipal(UUID accountId, UUID sessionId, String audience, String accountKind, String otpPurpose,
		Instant otpVerifiedAt, Instant passwordVerifiedAt, boolean initialOnly,
		UUID qualificationId, UUID activityId) {

	public DbActor actor() {
		return new DbActor(this.accountId, this.sessionId, this.activityId);
	}

}
