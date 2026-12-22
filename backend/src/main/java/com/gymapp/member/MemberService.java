package com.gymapp.member;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.auth.AuthProperties;

import tools.jackson.databind.JsonNode;

/**
 * 회원 가입 완료·가입 상태·프로필·알림 조회와 읽음·기기 등록·탈퇴(05 3장·5장·8장). 업무 판정은 모두 회원 DB 함수가 한 거래로 하고(결정 D1),
 * 여기서는 판정 시각(주입한 {@link Clock})과 허용 시간 설정만 넘긴다. 로그에는 동작만 남기고 프로필·토큰은 남기지 않는다.
 */
@Service
public class MemberService {

	private static final Logger log = LoggerFactory.getLogger(MemberService.class);

	private final MemberRepository repository;

	private final AuthProperties properties;

	private final Clock clock;

	public MemberService(MemberRepository repository, AuthProperties properties, Clock clock) {
		this.repository = repository;
		this.properties = properties;
		this.clock = clock;
	}

	public boolean signupStatus(AuthPrincipal principal) {
		return this.repository.signupStatus(principal.actor(), this.clock.instant());
	}

	/**
	 * 이 세션의 인증번호 확인 뒤 10분 안(설정값 signup-otp, 04 32 "가입 완료에 otp_verified_at 10분")에만
	 * 새 회원을 만든다. 이미 회원이면 기존 N 을 돌려준다(프로필을 덮지 않는다).
	 */
	public UUID completeSignup(AuthPrincipal principal, String name, LocalDate birthDate, String gender,
			List<UUID> termIds, UUID requestId) {
		UUID member = this.repository.completeSignup(principal.actor(), name, birthDate, gender, termIds, requestId,
				this.clock.instant(), this.properties.recent().signupOtp());
		log.info("가입 완료 요청 처리");
		return member;
	}

	public MemberController.MyProfile profile(AuthPrincipal principal) {
		return this.repository.profile(principal.actor(), this.clock.instant());
	}

	public UUID updateProfile(AuthPrincipal principal, ProfileInput profile, UUID requestId) {
		return this.repository.updateProfile(principal.actor(), profile, requestId, this.clock.instant());
	}

	public JsonNode notifications(AuthPrincipal principal, UUID centerId) {
		return this.repository.notifications(principal.actor(), centerId, this.clock.instant());
	}

	public UUID markRead(AuthPrincipal principal, UUID centerId, UUID notificationId, UUID requestId) {
		return this.repository.markRead(principal.actor(), centerId, notificationId, requestId, this.clock.instant());
	}

	public void markAllRead(AuthPrincipal principal, UUID centerId, UUID requestId) {
		this.repository.markAllRead(principal.actor(), centerId, requestId, this.clock.instant());
	}

	public UUID registerDevice(AuthPrincipal principal, String token, String platform, boolean reset, UUID requestId) {
		return this.repository.registerDevice(principal.actor(), token, platform, reset, requestId, this.clock.instant());
	}

	/** 같은 세션의 비밀번호 확인 뒤 5분 안(withdrawal-password). 한 거래로 회원·계정·모든 세션을 지운다. */
	public void withdraw(AuthPrincipal principal) {
		this.repository.withdraw(principal.actor(), this.clock.instant(), this.properties.recent().withdrawalPassword());
		log.info("탈퇴 완료");
	}

}
