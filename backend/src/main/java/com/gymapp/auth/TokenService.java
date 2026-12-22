package com.gymapp.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Component;

import com.nimbusds.jose.jwk.source.ImmutableSecret;

/**
 * 접근 토큰(JWT)과 갱신 토큰(결정 D9·D17, 01 9장 토큰과 세션).
 *
 * <ul>
 * <li>접근 토큰: HS256, 수명 15분. 클레임 iss·sub(계정 U)·aud(member_app / admin_web)·sid(세션 S)·iat·exp·jti.
 * 같은 서버가 발급과 검증을 모두 하므로 대칭 키(HS256)로 정했다. 키는 환경 변수로만 받는다.</li>
 * <li>갱신 토큰: 32바이트 난수의 Base64url. DB 에는 원문(UTF-8)의 SHA-256 만 둔다(04 33).</li>
 * </ul>
 * 시각은 주입한 {@link Clock} 으로 정하고 검증한다(시험에서 만료 재현). 허용 오차는 0이다.
 */
@Component
public class TokenService {

	public static final String AUDIENCE_MEMBER = "member_app";

	public static final String AUDIENCE_ADMIN = "admin_web";

	static final String SESSION_CLAIM = "sid";

	private final JwtEncoder encoder;

	private final NimbusJwtDecoder decoder;

	private final Clock clock;

	private final String issuer;

	private final Duration accessTokenTtl;

	private final SecureRandom random = new SecureRandom();

	public TokenService(AuthProperties properties, Clock clock) {
		SecretKey key = new SecretKeySpec(Secrets.decode(properties.jwt().secret(), "gym.auth.jwt.secret"), "HmacSHA256");
		this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
		this.decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
		JwtTimestampValidator timestamps = new JwtTimestampValidator(Duration.ZERO);
		timestamps.setClock(clock);
		this.decoder.setJwtValidator(
				new DelegatingOAuth2TokenValidator<>(timestamps, new JwtIssuerValidator(properties.jwt().issuer())));
		this.clock = clock;
		this.issuer = properties.jwt().issuer();
		this.accessTokenTtl = properties.jwt().accessTokenTtl();
	}

	public record AccessToken(String value, Instant expiresAt) {
	}

	public record AccessClaims(UUID accountId, UUID sessionId, String audience) {
	}

	public AccessToken issueAccessToken(UUID accountId, UUID sessionId, String audience) {
		return issueAccessToken(accountId, sessionId, audience, this.clock.instant().plus(this.accessTokenTtl));
	}

	AccessToken issueAccessToken(UUID accountId, UUID sessionId, String audience, Instant expiresAt) {
		Instant now = this.clock.instant();
		JwtClaimsSet claims = JwtClaimsSet.builder()
			.issuer(this.issuer)
			.subject(accountId.toString())
			.audience(List.of(audience))
			.claim(SESSION_CLAIM, sessionId.toString())
			.issuedAt(now)
			.expiresAt(expiresAt)
			.id(UUID.randomUUID().toString())
			.build();
		String value = this.encoder
			.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
			.getTokenValue();
		return new AccessToken(value, expiresAt);
	}

	/** 서명·발급자·만료·대상을 검증한다. 하나라도 틀리면 빈 값(호출부는 SESSION_INVALID 로 처리). */
	public Optional<AccessClaims> verify(String token, String expectedAudience) {
		try {
			Jwt jwt = this.decoder.decode(token);
			// 만료 시각 정각부터 거절한다(Spring 검증기는 정각을 허용하므로 한 번 더 본다).
			if (jwt.getExpiresAt() == null || !this.clock.instant().isBefore(jwt.getExpiresAt())
					|| jwt.getAudience() == null || jwt.getAudience().size() != 1
					|| !expectedAudience.equals(jwt.getAudience().get(0))) {
				return Optional.empty();
			}
			UUID account = UUID.fromString(jwt.getSubject());
			UUID session = UUID.fromString(jwt.getClaimAsString(SESSION_CLAIM));
			return Optional.of(new AccessClaims(account, session, expectedAudience));
		}
		catch (JwtException | IllegalArgumentException | NullPointerException ex) {
			return Optional.empty();
		}
	}

	public String newRefreshToken() {
		byte[] bytes = new byte[32];
		this.random.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	public static byte[] refreshTokenHash(String token) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("SHA-256 사용 불가", ex);
		}
	}

}
