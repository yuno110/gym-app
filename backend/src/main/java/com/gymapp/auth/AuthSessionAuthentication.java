package com.gymapp.auth;

import java.util.List;
import java.util.Locale;

import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

/** 세션 검사를 통과한 요청의 인증 객체. 자격 증명(토큰)은 들고 있지 않는다. */
public class AuthSessionAuthentication extends AbstractAuthenticationToken {

	private final AuthPrincipal principal;

	public AuthSessionAuthentication(AuthPrincipal principal) {
		super(List.of(new SimpleGrantedAuthority("ROLE_" + principal.audience().toUpperCase(Locale.ROOT))));
		this.principal = principal;
		setAuthenticated(true);
	}

	@Override
	public Object getCredentials() {
		return null;
	}

	@Override
	public AuthPrincipal getPrincipal() {
		return this.principal;
	}

}
