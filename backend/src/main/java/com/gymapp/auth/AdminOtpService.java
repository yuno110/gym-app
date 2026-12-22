package com.gymapp.auth;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.springframework.stereotype.Service;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.gymapp.auth.AdminAuthService.Issued;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.db.ActorTransactions;
import com.gymapp.common.db.DbActor;

/**
 * 앱 관리자 인증 앱의 등록·확인·교체(07 12.5절). 예약과 확정은 각각 짧은 거래이고 복호화·번호 비교는 그 사이에 한다.
 * DB는 거절도 커밋해야 하므로 오류 대신 결과 값을 돌려주고 여기서 응답 오류로 바꾼다.
 */
@Service
class AdminOtpService {

	private static final int QR_PIXELS = 320;

	private final ActorTransactions tx;
	private final AdminAuthService auth;
	private final AdminOtpCipher cipher;
	private final TokenService tokens;
	private final OtpCodes codes;
	private final AuthProperties properties;
	private final Clock clock;

	AdminOtpService(ActorTransactions tx, AdminAuthService auth, AdminOtpCipher cipher, TokenService tokens,
			OtpCodes codes, AuthProperties properties, Clock clock) {
		this.tx = tx;
		this.auth = auth;
		this.cipher = cipher;
		this.tokens = tokens;
		this.codes = codes;
		this.properties = properties;
		this.clock = clock;
	}

	public record OtpEnrollment(String qrPng, Instant expiresAt) {}
	public record OtpReplacement(UUID replacementId, String qrPng, Instant expiresAt, int version) {}
	public record OtpReplacementResult(UUID replacementId, String state, int version) {}
	public record OtpStatus(boolean registered, int version, UUID replacementId, String state, Instant expiresAt) {}

	private record Login(String result, Integer retry, UUID attempt, UUID account, String login, String step,
			byte[] secret, Integer keyNo, Long used) {}
	private record Change(String result, Integer retry, UUID attempt, UUID account, String login, String password,
			byte[] secret, Integer keyNo) {}
	private record Candidate(String result, UUID id, OffsetDateTime until, Integer version) {}
	private record Done(String result, Integer retry, UUID account, UUID session) {}

	int lifetime() {
		return Math.toIntExact(this.properties.adminOtp().challengeTtl().toSeconds());
	}

	// ---------------------------------------------------------------- 로그인

	OtpEnrollment enroll(UUID challenge, String browser, String ip) {
		OffsetDateTime t = now();
		Login login = begin(challenge, browser, ip, false, t);
		byte[] secret = Totp.newSecret();
		AdminOtpCipher.Sealed sealed = this.cipher.seal(login.account(), secret);
		String qr = qr(login.login(), secret);
		Candidate made = this.tx.anonymous(jdbc -> jdbc.sql("select * from private.app_otp_candidate(?,?,?,?,?)")
			.params(challenge, TokenService.refreshTokenHash(browser), sealed.value(), sealed.keyNo(), t)
			.query((rs, n) -> new Candidate(rs.getString(1), null, rs.getObject(2, OffsetDateTime.class), null)).single());
		requireLogin(made.result(), null);
		return new OtpEnrollment(qr, utc(made.until()));
	}

	Issued verify(UUID challenge, String browser, String code, String ip) {
		OffsetDateTime t = now();
		Login login = begin(challenge, browser, ip, true, t);
		byte[] secret;
		try {
			secret = this.cipher.open(login.account(), login.secret(), login.keyNo());
		}
		catch (ApiException ex) {
			fail(login.attempt(), challenge, false, t);
			throw ex;
		}
		long step = Totp.match(secret, code, t.toEpochSecond(), login.used());
		if (step < 0) {
			checkLimit(fail(login.attempt(), challenge, true, t));
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		AdminOtpCipher.Sealed renewed = "verify".equals(login.step()) && this.cipher.outdated(login.keyNo())
				? this.cipher.seal(login.account(), secret) : null;
		String refresh = this.tokens.newRefreshToken();
		AuthProperties.Lockout limit = this.properties.password().lockout();
		Done done = this.tx.anonymous(jdbc -> jdbc
			.sql("select * from private.app_otp_finish(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
			.params(login.attempt(), challenge, TokenService.refreshTokenHash(browser), step, login.secret(),
					renewed == null ? null : renewed.value(), renewed == null ? null : renewed.keyNo(),
					TokenService.refreshTokenHash(refresh), t, this.auth.lifetime(), limit.maxFailures(),
					seconds(limit.lockDuration()), seconds(limit.ipWindow()), limit.ipWindowMax())
			.query((rs, n) -> new Done(rs.getString(1), rs.getObject(2, Integer.class), rs.getObject(3, UUID.class),
				rs.getObject(4, UUID.class))).single());
		requireLogin(done.result(), done.retry());
		return this.auth.issue(done.account(), done.session(), false, refresh, t);
	}

	private Login begin(UUID challenge, String browser, String ip, boolean reserve, OffsetDateTime t) {
		if (ip == null || ip.isBlank()) throw new ApiException(ErrorCode.TEMPORARILY_UNAVAILABLE);
		if (browser == null) throw new ApiException(ErrorCode.ACCESS_DENIED);
		AuthProperties.Lockout limit = this.properties.password().lockout();
		Login login = this.tx.anonymous(jdbc -> jdbc.sql("select * from private.app_otp_begin(?,?,?,?,?,?,?,?,?)")
			.params(challenge, TokenService.refreshTokenHash(browser), this.codes.ipHash(ip), reserve, t,
					limit.maxFailures(), seconds(limit.lockDuration()), seconds(limit.ipWindow()), limit.ipWindowMax())
			.query((rs, n) -> new Login(rs.getString(1), rs.getObject(2, Integer.class), rs.getObject(3, UUID.class),
				rs.getObject(4, UUID.class), rs.getString(5), rs.getString(6), rs.getBytes(7),
				rs.getObject(8, Integer.class), rs.getObject(9, Long.class))).single());
		requireLogin(login.result(), login.retry());
		return login;
	}

	private Integer fail(UUID attempt, UUID challenge, boolean counted, OffsetDateTime t) {
		AuthProperties.Lockout limit = this.properties.password().lockout();
		return this.tx.anonymous(jdbc -> jdbc.sql("select private.app_otp_fail(?,?,?,?,?,?,?,?)")
			.params(attempt, challenge, counted, t, limit.maxFailures(), seconds(limit.lockDuration()),
					seconds(limit.ipWindow()), limit.ipWindowMax())
			.query((rs, n) -> new Done(null, rs.getObject(1, Integer.class), null, null)).single()).retry();
	}

	private static void requireLogin(String result, Integer retry) {
		require(result, retry, ErrorCode.OTP_EXPIRED);
	}

	// ---------------------------------------------------------------- 교체

	OtpReplacement replace(DbActor actor, String password) {
		OffsetDateTime t = now();
		Change change = begin(actor, null, null, t);
		if (!this.auth.matches(password, change.password())) {
			checkLimit(fail(actor, change.attempt(), true, false, t));
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		byte[] secret = Totp.newSecret();
		AdminOtpCipher.Sealed sealed;
		try {
			sealed = this.cipher.seal(change.account(), secret);
		}
		catch (ApiException ex) {
			fail(actor, change.attempt(), false, false, t);
			throw ex;
		}
		String qr = qr(change.login(), secret);
		Candidate made = this.tx.asActor(actor, jdbc -> jdbc.sql("select * from private.app_replace_start(?,?,?,?,?,?)")
			.params(change.attempt(), change.password(), sealed.value(), sealed.keyNo(), t, lifetime())
			.query((rs, n) -> new Candidate(rs.getString(1), rs.getObject(2, UUID.class),
				rs.getObject(3, OffsetDateTime.class), rs.getObject(4, Integer.class))).single());
		requireChange(made.result(), null);
		return new OtpReplacement(made.id(), qr, utc(made.until()), made.version());
	}

	OtpReplacementResult confirm(DbActor actor, UUID replacement, int expected, String code) {
		OffsetDateTime t = now();
		Change change = begin(actor, replacement, expected, t);
		byte[] secret;
		try {
			secret = this.cipher.open(change.account(), change.secret(), change.keyNo());
		}
		catch (ApiException ex) {
			fail(actor, change.attempt(), false, true, t);
			throw ex;
		}
		long step = Totp.match(secret, code, t.toEpochSecond(), -1);
		if (step < 0) {
			checkLimit(fail(actor, change.attempt(), true, true, t));
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		return finish(actor, replacement, "completed", "select * from private.app_replace_confirm(?,?,?,?,?)",
				change.attempt(), replacement, expected, step, t);
	}

	OtpReplacementResult cancel(DbActor actor, UUID replacement) {
		return finish(actor, replacement, "cancelled", "select * from private.app_replace_cancel(?,?)", replacement, now());
	}

	OtpStatus status(DbActor actor) {
		return this.tx.asActor(actor, jdbc -> jdbc.sql("select * from private.app_otp_status(?)").param(now())
			.query((rs, n) -> new OtpStatus(rs.getBoolean(1), rs.getInt(2), rs.getObject(3, UUID.class), rs.getString(4),
				utc(rs.getObject(5, OffsetDateTime.class)))).single());
	}

	private Change begin(DbActor actor, UUID replacement, Integer expected, OffsetDateTime t) {
		AuthProperties.Lockout limit = this.properties.password().lockout();
		Change change = this.tx.asActor(actor, jdbc -> jdbc.sql("select * from private.app_replace_begin(?,?,?,?,?)")
			.params(replacement, expected, t, limit.maxFailures(), seconds(limit.lockDuration()))
			.query((rs, n) -> new Change(rs.getString(1), rs.getObject(2, Integer.class), rs.getObject(3, UUID.class),
				rs.getObject(4, UUID.class), rs.getString(5), rs.getString(6), rs.getBytes(7),
				rs.getObject(8, Integer.class))).single());
		requireChange(change.result(), change.retry());
		return change;
	}

	private Integer fail(DbActor actor, UUID attempt, boolean counted, boolean confirming, OffsetDateTime t) {
		AuthProperties.Lockout limit = this.properties.password().lockout();
		return this.tx.asActor(actor, jdbc -> jdbc.sql("select private.app_replace_fail(?,?,?,?,?,?)")
			.params(attempt, counted, confirming, t, limit.maxFailures(), seconds(limit.lockDuration()))
			.query((rs, n) -> new Done(null, rs.getObject(1, Integer.class), null, null)).single()).retry();
	}

	private OtpReplacementResult finish(DbActor actor, UUID replacement, String state, String sql, Object... args) {
		Candidate done = this.tx.asActor(actor, jdbc -> jdbc.sql(sql).params(args)
			.query((rs, n) -> new Candidate(rs.getString(1), null, null, rs.getObject(2, Integer.class))).single());
		requireChange(done.result(), null);
		return new OtpReplacementResult(replacement, state, done.version());
	}

	private static void requireChange(String result, Integer retry) {
		require(result, retry, ErrorCode.STATE_CHANGED);
	}

	// ---------------------------------------------------------------- 공통

	private static void require(String result, Integer retry, ErrorCode expired) {
		checkLimit(retry);
		switch (result) {
			case "ok" -> { }
			case "denied" -> throw new ApiException(ErrorCode.ACCESS_DENIED);
			case "expired" -> throw new ApiException(expired);
			case "closed" -> throw new ApiException(ErrorCode.STATE_CHANGED);
			case "invalid" -> throw new ApiException(ErrorCode.INVALID_INPUT);
			default -> throw new IllegalStateException("알 수 없는 결과");
		}
	}

	private static void checkLimit(Integer seconds) {
		if (seconds != null) throw new ApiException(ErrorCode.LOGIN_LOCKED, Duration.ofSeconds(seconds));
	}

	private static int seconds(Duration duration) {
		return Math.toIntExact(duration.toSeconds());
	}

	private OffsetDateTime now() {
		return this.clock.instant().atOffset(ZoneOffset.UTC);
	}

	private static Instant utc(OffsetDateTime value) {
		return value == null ? null : value.toInstant();
	}

	private String qr(String login, byte[] secret) {
		try {
			BitMatrix bits = new QRCodeWriter().encode(Totp.uri(this.properties.adminOtp().issuer(), login, secret),
					BarcodeFormat.QR_CODE, QR_PIXELS, QR_PIXELS, Map.of(EncodeHintType.CHARACTER_SET, "UTF-8"));
			BufferedImage image = new BufferedImage(bits.getWidth(), bits.getHeight(), BufferedImage.TYPE_BYTE_BINARY);
			for (int y = 0; y < bits.getHeight(); y++) {
				for (int x = 0; x < bits.getWidth(); x++) image.setRGB(x, y, bits.get(x, y) ? 0xff000000 : 0xffffffff);
			}
			ByteArrayOutputStream png = new ByteArrayOutputStream();
			// 캐시를 끄지 않으면 ImageIO가 비밀값이 든 그림을 임시 파일로 쓸 수 있다.
			ImageIO.setUseCache(false);
			ImageIO.write(image, "png", png);
			return Base64.getEncoder().encodeToString(png.toByteArray());
		}
		catch (WriterException | IOException ex) {
			// 원인 예외에는 QR 내용이 들어갈 수 있어 붙이지 않는다.
			throw new IllegalStateException("QR 생성 실패");
		}
	}

}
