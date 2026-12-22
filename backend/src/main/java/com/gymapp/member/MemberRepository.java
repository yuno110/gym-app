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
import com.gymapp.common.db.JsonKeys;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * V3·V15·V26·V33·V37 회원 진입 함수 호출(JdbcClient, 결정 D2 메모). 01·02·03·21·23·25 는 이 함수들로만 읽고 쓴다(gym_app 에 표 권한 없음).
 * 메서드 하나가 한 거래다. 거절은 DB 함수의 SQLSTATE(GA0xx)로 끝나 공통 처리기가 07 오류 코드로 바꾼다.
 */
@Repository
public class MemberRepository {

	private final ActorTransactions tx;

	private final ObjectMapper mapper;

	public MemberRepository(ActorTransactions tx, ObjectMapper mapper) {
		this.tx = tx;
		this.mapper = mapper;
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

	public MemberController.MyProfile profile(DbActor actor, Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select name, birth_date, gender, phone, push_enabled, items::text as items from private.get_profile(cast(:now as timestamptz))""")
			.param("now", odt(now))
			.query((rs, n) -> new MemberController.MyProfile(rs.getString("name"),
					rs.getObject("birth_date", LocalDate.class), rs.getString("gender"), rs.getString("phone"), "phone",
					rs.getBoolean("push_enabled"), List.of(this.mapper.readValue(rs.getString("items"), MemberController.PushPreference[].class))))
			.single());
	}

	public UUID updateProfile(DbActor actor, ProfileInput profile, UUID requestId, Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.update_profile(cast(:now as timestamptz), cast(:input as jsonb), cast(:request as uuid))""")
			.param("now", odt(now))
			.param("input", this.mapper.writeValueAsString(profile.arguments()))
			.param("request", requestId)
			.query(UUID.class)
			.single());
	}

	public JsonNode notifications(DbActor actor, UUID centerId, Instant now) {
		String json = this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.list_notifications(cast(:now as timestamptz), cast(:center as uuid))::text""")
			.param("now", odt(now))
			.param("center", centerId)
			.query(String.class)
			.single());
		return JsonKeys.camel(this.mapper, this.mapper.readTree(json));
	}

	public UUID markRead(DbActor actor, UUID centerId, UUID notificationId, UUID requestId, Instant now) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.mark_read(cast(:now as timestamptz), cast(:center as uuid), cast(:id as uuid), cast(:request as uuid))""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("id", notificationId)
			.param("request", requestId)
			.query(UUID.class)
			.single());
	}

	public void markAllRead(DbActor actor, UUID centerId, UUID requestId, Instant now) {
		this.tx.asActor(actor, jdbc -> jdbc.sql("""
				select private.mark_all_read(cast(:now as timestamptz), cast(:center as uuid), cast(:request as uuid))""")
			.param("now", odt(now))
			.param("center", centerId)
			.param("request", requestId)
			.query((rs, n) -> n)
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
