package com.gymapp.member;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Repository;

import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

/**
 * V3 회원 진입 함수 호출(JdbcClient, 결정 D2 메모). 01·02·03·23·25 는 이 함수들로만 읽고 쓴다(gym_app 에 표 권한 없음).
 * 메서드 하나가 한 거래다. 거절은 DB 함수의 SQLSTATE(GA0xx)로 끝나 공통 처리기가 07 오류 코드로 바꾼다.
 */
@Repository
public class MemberRepository {

	private final ActorTransactions tx;

	public MemberRepository(ActorTransactions tx) {
		this.tx = tx;
	}

	public boolean signupStatus(DbActor actor, Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("select private.signup_status(cast(:now as timestamptz)) as registered")
			.param("now", odt(now))
			.query((rs, n) -> rs.getBoolean("registered"))
			.single());
	}

	public UUID completeSignup(DbActor actor, String name, LocalDate birthDate, String gender, List<UUID> termIds,
			UUID requestId, Instant now, Duration otpWindow) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.complete_signup(cast(:name as text), cast(:birth as date), cast(:gender as text),
				  cast(:terms as uuid[]), cast(:request as uuid), cast(:now as timestamptz), cast(:window as integer))
				  as member_id""")
			.param("name", name)
			.param("birth", birthDate)
			.param("gender", gender)
			.param("terms", termIds.stream().map(UUID::toString).toArray(String[]::new))
			.param("request", requestId)
			.param("now", odt(now))
			.param("window", Math.toIntExact(otpWindow.toSeconds()))
			.query((rs, n) -> rs.getObject("member_id", UUID.class))
			.single());
	}

	public UUID registerDevice(DbActor actor, String token, String platform, boolean reset, UUID requestId,
			Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.register_device(cast(:token as text), cast(:platform as text), cast(:reset as boolean),
				  cast(:request as uuid), cast(:now as timestamptz)) as device_id""")
			.param("token", token)
			.param("platform", platform)
			.param("reset", reset)
			.param("request", requestId)
			.param("now", odt(now))
			.query((rs, n) -> rs.getObject("device_id", UUID.class))
			.single());
	}

	public void withdraw(DbActor actor, Instant now, Duration passwordWindow) {
		this.tx.asActor(actor, jdbc -> jdbc.sql(
				"select private.request_withdrawal(cast(:now as timestamptz), cast(:window as integer))")
			.param("now", odt(now))
			.param("window", Math.toIntExact(passwordWindow.toSeconds()))
			.query((rs, n) -> n)
			.single());
	}

	private static OffsetDateTime odt(Instant instant) {
		return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

}
