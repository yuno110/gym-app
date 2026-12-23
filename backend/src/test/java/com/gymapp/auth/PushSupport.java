package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import com.gymapp.push.PushTestAccess;

import tools.jackson.databind.JsonNode;

/** 푸시 시험의 공통 도우미. 업체는 로컬 가짜 서버이고 작업자는 시험이 직접 부른다. 연결 풀이 늘지 않게 다른 시험과 같은 컨텍스트를 쓴다. 다른 시험이 남긴 발송 대기는 먼저 끝낸다. */
abstract class PushSupport extends NoticeSupport {

	static final FakeExpo EXPO = new FakeExpo();

	/** application-test.yml의 값. */
	static final String ACCESS_TOKEN = "expo-access-token-for-test";

	private static final AtomicInteger SERIAL = new AtomicInteger();

	@Autowired
	ApplicationContext context;

	/** gym_app으로 접속한 앱의 연결 풀. */
	@Autowired
	JdbcTemplate database;

	/** 등록된 휴대폰 하나. member는 이 휴대폰의 로그인이다. */
	record Phone(Member member, UUID device, String token) {
	}

	/** 다른 시험이 공용 시계를 앞으로 옮겨 둔 만큼. 끝나면 그대로 돌려놓는다. */
	private Duration ahead;

	/** 알림이 생긴 시각은 DB의 실제 시각이라 앱의 시계도 실제 시각에서 시작한다. */
	@BeforeEach
	void begin() throws Exception {
		this.ahead = Duration.between(Instant.now().truncatedTo(ChronoUnit.SECONDS), this.clock.base());
		this.clock.advance(this.ahead.negated());
		// 앱 관리자 자격은 되돌리기 전의 시각으로 만들어졌다. 지금 시계에 맞춘다.
		sql("update private.app_admins set granted_at=? where account_id=?", odt(this.clock.base().minusSeconds(1)), app.accountId());
		moveTo(this.clock.base());
		quiet();
	}

	@AfterEach
	void end() throws Exception {
		this.clock.advance(this.ahead);
		quiet();
	}

	private static void quiet() throws Exception {
		sql("update app.push_outbox set status='skipped',lease_until=null where status in ('pending','sending')");
		sql("update app.push_outbox set ticket_id=null,ticket_at=null,ticket_registered_at=null,receipt_due_at=null where ticket_id is not null");
		EXPO.reset();
	}

	static String expoToken() {
		return "ExponentPushToken[test-" + SERIAL.incrementAndGet() + "-" + UUID.randomUUID() + "]";
	}

	Phone phone(Member m) throws Exception {
		return phone(m, expoToken(), true);
	}

	Phone phone(Member m, String token, boolean reset) throws Exception {
		Reply r = registerDevice(m.token(), token, "ios", reset, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return new Phone(m, UUID.fromString(r.data().path("deviceId").asString()), token);
	}

	/** 같은 회원의 다른 로그인. */
	Member anotherLogin(Member m) throws Exception {
		UUID account = UUID.fromString(text("select m.auth_user_id::text from app.members m join app.center_members c on c.member_id=m.id where c.id=?",
				m.centerMemberId()));
		UUID session = UUID.randomUUID();
		sql("insert into private.auth_sessions(id,account_id,audience,last_active_at,expires_at) values(?,?,'member_app',?,?)", session, account,
				odt(this.clock.base()), odt(this.clock.base().plus(Duration.ofDays(30))));
		return new Member(this.tokens.issueAccessToken(account, session, TokenService.AUDIENCE_MEMBER).value(), m.centerMemberId());
	}

	void tick() {
		PushTestAccess.run(this.context, true, EXPO.url());
	}

	/** 이 기기의 가장 최근 발송 대기. */
	static UUID latest(Phone phone) throws Exception {
		return UUID.fromString(text("select q.id::text from app.push_outbox q join app.notifications n on n.id=q.notification_id "
				+ "where q.device_id=? order by n.created_at desc,n.id limit 1", phone.device()));
	}

	/** 상태:시도 수:오류 코드. */
	static String state(UUID outbox) throws Exception {
		return text("select status||':'||attempts||':'||coalesce(last_error_code,'-') from app.push_outbox where id=?", outbox);
	}

	static void dueNow(UUID outbox) throws Exception {
		sql("update app.push_outbox set available_at=now()-interval '1 second' where id=?", outbox);
	}

	static void expireLease(UUID outbox) throws Exception {
		sql("update app.push_outbox set lease_until=now()-interval '1 second' where id=? and status='sending'", outbox);
	}

	/** 센터에 공지를 올려 등록 회원에게 알림을 만든다. 알림 하나의 발송 대기를 돌려준다. */
	UUID announce(Gym gym, Phone phone, String title) throws Exception {
		publishOk(gym.admin(), gym.center(), title, false);
		return latest(phone);
	}

	Reply preferences(String token, Object enabled, Object items, UUID request) throws Exception {
		return call("PUT", "/api/v1/me/push-preferences", token, map("pushEnabled", enabled, "items", items, "requestId", request));
	}

	JsonNode delivery(Phone phone, String reference) throws Exception {
		return data(call("GET", "/api/v1/me/push/deliveries?reference=" + reference + "&deviceId=" + phone.device(), phone.member().token(), null));
	}

	JsonNode pending(Phone phone) throws Exception {
		return data(call("GET", "/api/v1/me/push/pending?deviceId=" + phone.device(), phone.member().token(), null));
	}

	/** 가짜 서버가 이 기기로 받은 마지막 참조. */
	static String reference(Phone phone) {
		return EXPO.messages().stream().filter(m -> m.path("to").asString().equals(phone.token())).toList().getLast().path("data")
			.path("reference").asString();
	}

	String call(OffsetDateTime at, String function, Object... args) {
		Object[] all = new Object[args.length + 1];
		all[0] = at;
		System.arraycopy(args, 0, all, 1, args.length);
		return this.database.queryForList("select x::text from " + function + "(?" + ",?".repeat(args.length) + ") x", String.class, all).toString();
	}

	/** 회원의 로그인으로 정한 시각에 부른 DB 함수의 결과. */
	String asMember(Member m, String query) throws Exception {
		JsonNode claims = this.objectMapper.readTree(java.util.Base64.getUrlDecoder().decode(m.token().split("\\.")[1]));
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			CenterBasicReadsIntegrationTest.as(db, new Admin(UUID.fromString(claims.path("sub").asString()),
					UUID.fromString(claims.path(TokenService.SESSION_CLAIM).asString()), null, null), "gym_app", null);
			return CenterBasicReadsIntegrationTest.read(db, query);
		}
	}

}
