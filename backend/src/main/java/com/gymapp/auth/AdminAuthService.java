package com.gymapp.auth;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Function;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

/** AM1·AM2·Y3. 비교 시도 예약과 확정은 각각 짧은 거래다. BCrypt는 두 거래 밖에서 실행한다. */
@Service
public class AdminAuthService {

	private final ActorTransactions tx;
	private final PasswordEncoder encoder;
	private final PasswordPolicy policy;
	private final AuthProperties properties;
	private final TokenService tokens;
	private final OtpCodes codes;
	private final Clock clock;
	private final String dummy;

	AdminAuthService(ActorTransactions tx, PasswordEncoder encoder, PasswordPolicy policy, AuthProperties properties,
			TokenService tokens, OtpCodes codes, Clock clock) {
		this.tx = tx;
		this.encoder = encoder;
		this.policy = policy;
		this.properties = properties;
		this.tokens = tokens;
		this.codes = codes;
		this.clock = clock;
		this.dummy = encoder.encode(UUID.randomUUID().toString());
	}

	public record Access(UUID accountId, UUID sessionId, String accessToken, long expiresAt,
			boolean passwordChangeRequired) {}
	public record Identity(UUID accountId, String loginId, boolean isAppAdmin) {}
	public record Center(UUID centerId, String centerName, UUID adminId, String role, List<String> permissions,
			int version, String centerStatus, int statusVersion) {}
	record Issued(Access access, String refresh) {}
	private record Session(UUID account, UUID sid, Boolean initial) {}
	private record Attempt(UUID id, String hash, Integer retry) {}
	private record PasswordState(String actual, String temporary, OffsetDateTime verified) {}

	static String normalize(String raw) {
		String id = raw.strip();
		// ASCII 허용 문자를 먼저 검사해 유니코드 소문자 변환으로 다른 문자가 허용되는 경우를 막는다.
		return id.matches("[a-zA-Z0-9._-]{4,30}") ? id.toLowerCase(Locale.ROOT) : null;
	}

	private <T> T transaction(DbActor actor, Function<JdbcClient, T> work) {
		return actor == null ? this.tx.anonymous(work) : this.tx.asActor(actor, work);
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC);
	}

	private void checkLimit(Integer seconds) {
		if (seconds != null) {
			throw new ApiException(ErrorCode.LOGIN_LOCKED, Duration.ofSeconds(seconds));
		}
	}

	Issued login(String id, String password, String ip) {
		if (ip == null || ip.isBlank()) throw new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE);
		String refresh = this.tokens.newRefreshToken();
		OffsetDateTime t = now();
		Session session = authenticate(null, normalize(id), this.codes.ipHash(ip), password, refresh, t);
		return issue(session, refresh, t);
	}

	void verify(DbActor actor, String password) {
		authenticate(actor, null, null, password, null, now());
	}

	private Session authenticate(DbActor actor, String id, byte[] ip, String password, String refresh,
			OffsetDateTime t) {
		boolean checking = actor != null;
		AuthProperties.Lockout limit = this.properties.password().lockout();
		int duration = Math.toIntExact(limit.lockDuration().toSeconds());
		int window = Math.toIntExact(limit.ipWindow().toSeconds());
		Attempt attempt = transaction(actor, jdbc -> jdbc.sql("select * from private.admin_begin(?,?,?,?,?,?,?,?)")
			.params(id, ip, checking, t, limit.maxFailures(), duration, window, limit.ipWindowMax())
			.query((rs, n) -> new Attempt(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, Integer.class)))
			.single());
		checkLimit(attempt.retry());
		boolean lengthOk = password.getBytes(StandardCharsets.UTF_8).length <= PasswordPolicy.MAX_UTF8_BYTES;
		boolean matched = this.encoder.matches(lengthOk ? password : "", attempt.hash() == null ? this.dummy : attempt.hash());
		if (!lengthOk || !matched || attempt.hash() == null) {
			int retry = transaction(actor, jdbc -> jdbc.sql("select coalesce(private.admin_fail(?,?,?,?,?,?,?),0)")
				.params(attempt.id(), checking, t, limit.maxFailures(), duration, window, limit.ipWindowMax())
				.query(Integer.class).single());
			if (retry > 0) checkLimit(retry);
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		Session session = transaction(actor, jdbc -> jdbc.sql("select * from private.admin_finish(?,?,?,?,?,?)")
			.params(attempt.id(), attempt.hash(), checking, checking ? null : TokenService.refreshTokenHash(refresh),
					t, lifetime()).query(Session.class).single());
		if (session.account() == null) throw new ApiException(ErrorCode.INVALID_INPUT);
		return session;
	}

	int lifetime() {
		return Math.toIntExact(this.properties.refreshTokenTtl().toSeconds());
	}

	private Issued issue(Session session, String refresh, OffsetDateTime t) {
		Duration life = session.initial() ? Duration.ofMinutes(10) : this.properties.jwt().accessTokenTtl();
		TokenService.AccessToken access = this.tokens.issueAccessToken(session.account(), session.sid(),
				TokenService.AUDIENCE_ADMIN, t.toInstant().plus(life));
		return new Issued(new Access(session.account(), session.sid(), access.value(), access.expiresAt().getEpochSecond(),
				session.initial()), session.initial() ? null : refresh);
	}

	Issued refresh(String cookie) {
		if (cookie == null || !cookie.matches("[A-Za-z0-9_-]{43}")) throw new ApiException(ErrorCode.SESSION_INVALID);
		String next = this.tokens.newRefreshToken();
		OffsetDateTime t = now();
		Session session = this.tx.anonymous(jdbc -> jdbc.sql("select * from private.admin_rotate(?,?,?,?)")
			.params(TokenService.refreshTokenHash(cookie), TokenService.refreshTokenHash(next), t, lifetime())
			.query(Session.class).single());
		if (session.account() == null) throw new ApiException(ErrorCode.SESSION_INVALID);
		return issue(session, next, t);
	}

	void change(DbActor actor, String password, boolean initial) {
		if (!this.policy.isAcceptable(password)) throw new ApiException(ErrorCode.INVALID_INPUT);
		OffsetDateTime t = now();
		PasswordState state = transaction(actor, jdbc -> jdbc.sql("select * from private.admin_password_state(?,?)")
			.params(t, initial).query(PasswordState.class).single());
		Duration window = this.properties.recent().passwordSetPassword();
		if (!initial && (state.verified() == null ||
				!RecentAuthentication.isRecent(state.verified().toInstant(), window, t.toInstant()))) {
			throw new ApiException(ErrorCode.REAUTH_REQUIRED);
		}
		if ((state.temporary() != null && this.encoder.matches(password, state.temporary()))
				|| (state.actual() != null && this.encoder.matches(password, state.actual()))) {
			throw new ApiException(ErrorCode.PASSWORD_REUSED);
		}
		String hash = this.encoder.encode(password);
		transaction(actor, jdbc -> jdbc.sql("select private.admin_password(?,?,?,?,?)")
			.params(t, initial, initial ? state.temporary() : state.actual(), hash, Math.toIntExact(window.toSeconds()))
			.query((rs, n) -> true).single());
	}

	void logout(DbActor actor) {
		transaction(actor, jdbc -> jdbc.sql("select private.admin_logout(?)").param(now())
			.query((rs, n) -> true).single());
	}

	Identity identity(DbActor actor) {
		return transaction(actor, jdbc -> jdbc.sql("select * from private.admin_identity(?)").param(now())
			.query((rs, n) -> new Identity(rs.getObject(1, UUID.class), rs.getString(2), rs.getBoolean(3))).single());
	}

	List<Center> centers(DbActor actor) {
		return transaction(actor, jdbc -> jdbc.sql("select * from private.admin_centers(?)").param(now())
			.query((rs, n) -> new Center(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, UUID.class),
				rs.getString(4), List.of((String[]) rs.getArray(5).getArray()), rs.getInt(6),
				rs.getString(7), rs.getInt(8))).list());
	}
}
