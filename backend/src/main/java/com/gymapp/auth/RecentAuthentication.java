package com.gymapp.auth;

import java.time.Duration;
import java.time.Instant;

/**
 * 최근 인증 판정(01 9장 "방금"): 같은 세션의 확인 시각(otp_verified_at 또는 password_verified_at)부터 지금까지
 * 지난 시간이 허용 시간보다 짧을 때만 참이다. 허용 시간을 꽉 채운 순간은 거절한다(DB 함수와 같은 경계).
 */
public final class RecentAuthentication {

	private RecentAuthentication() {
	}

	public static boolean isRecent(Instant verifiedAt, Duration window, Instant now) {
		return verifiedAt != null && !verifiedAt.isAfter(now) && verifiedAt.isAfter(now.minus(window));
	}

}
