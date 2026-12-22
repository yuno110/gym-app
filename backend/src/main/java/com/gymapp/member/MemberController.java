package com.gymapp.member;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.util.MultiValueMap;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiException;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.ErrorCode;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * 회원 기준선 엔드포인트(07 1장 경로 대응표의 X2·02·03·04·28~30·32·34). 모두 회원 앱 접근 토큰이 필요하고
 * 가입 완료 여부·최근 인증은 DB 함수가 판정한다. 변경(03·04·29·30·32·34)은 마지막 R(requestId)이 필수다(07 2장).
 */
@RestController
@RequestMapping("/api/v1/me")
public class MemberController {

	private final MemberService members;

	public MemberController(MemberService members) {
		this.members = members;
	}

	/** 03 입력: Profile(name, birthDate, gender), termIds(가입 약관 service·privacy 두 개), R. */
	public record SignupRequest(@NotNull String name, @NotNull LocalDate birthDate, @NotNull String gender,
			@NotNull List<@NotNull UUID> termIds, @NotNull UUID requestId) {
	}

	public record ProfileRequest(@NotNull JsonNode name, @NotNull JsonNode birthDate, @NotNull JsonNode gender,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** 32 입력: token, platform(ios/android), reset, R. */
	public record DeviceRequest(@NotNull String token, @NotNull String platform, @NotNull Boolean reset,
			@NotNull UUID requestId) {
	}

	/** 29·30 입력: 지금 고른 센터 C(생략·null이면 전역 예외만), R. */
	public record ReadBody(@JsonDeserialize(using = RequestIdDeserializer.class) UUID centerId,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** 34 입력: R 만(회원 변경 (), 07 2장 "모든 변경 행에 마지막 R"). 탈퇴는 결과를 기록하지 않는다. */
	public record WithdrawalRequest(@NotNull UUID requestId) {
	}

	public record SignupStatus(boolean registered) {
	}

	public record MemberResult(UUID memberId) {
	}

	/** 종류 하나의 푸시 설정. */
	public record PushPreference(String kind, boolean enabled) {
	}

	/** X2 출력. phone 은 8210 뒤 8자리, loginMethod 는 항상 phone 이다. items 는 알림 종류 12개 전부이고 순서가 정해져 있다. */
	public record MyProfile(String name, LocalDate birthDate, String gender, String phone, String loginMethod,
			boolean pushEnabled, List<PushPreference> items) {
	}

	public record DeviceResult(UUID deviceId) {
	}

	public record NotificationResult(UUID notificationId) {
	}

	/** X2 get_profile: 본인 프로필과 번호. 센터 연결 여부와 무관하다. */
	@GetMapping
	ApiResponse<MyProfile> profile(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.members.profile(principal));
	}

	/** 02 signup_status: registered 만. 관리자 전용 계정은 ACCESS_DENIED. */
	@GetMapping("/signup-status")
	ApiResponse<SignupStatus> signupStatus(@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new SignupStatus(this.members.signupStatus(principal)));
	}

	/** 03 complete_signup → N. */
	@PostMapping("/signup")
	ApiResponse<MemberResult> completeSignup(@Valid @RequestBody SignupRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new MemberResult(this.members.completeSignup(principal, body.name(),
				body.birthDate(), body.gender(), body.termIds(), body.requestId())));
	}

	/** 04 프로필 전체 교체 → N. */
	@PutMapping("/profile")
	ApiResponse<MemberResult> updateProfile(@Valid @RequestBody ProfileRequest body,
			@AuthenticationPrincipal AuthPrincipal principal, @RequestParam MultiValueMap<String, String> query) {
		if (!query.isEmpty()) {
			throw new ApiException(ErrorCode.INVALID_INPUT);
		}
		ProfileInput profile = ProfileInput.parse(body.name(), body.birthDate(), body.gender());
		return ApiResponse.success(new MemberResult(this.members.updateProfile(principal, profile, body.requestId())));
	}

	/** 28은 C를 생략한 경우에만 전역 범위다. 중복·빈 값·알 수 없는 질의 키를 거절한다. */
	@GetMapping("/notifications")
	ApiResponse<JsonNode> notifications(@AuthenticationPrincipal AuthPrincipal principal,
			@RequestParam MultiValueMap<String, String> query) {
		UUID center = null;
		if (!query.isEmpty()) {
			if (query.size() != 1 || !query.containsKey("centerId") || query.get("centerId").size() != 1) {
				throw new ApiException(ErrorCode.INVALID_INPUT);
			}
			String id = query.getFirst("centerId");
			try {
				center = UUID.fromString(id);
			}
			catch (IllegalArgumentException ex) {
				throw new ApiException(ErrorCode.INVALID_INPUT);
			}
			if (!center.toString().equalsIgnoreCase(id)) {
				throw new ApiException(ErrorCode.INVALID_INPUT);
			}
		}
		return ApiResponse.success(this.members.notifications(principal, center));
	}

	/** 29 mark_read → F. 이미 읽은 알림도 성공하고 처음 읽은 시각을 둔다. 28 범위 밖은 ACCESS_DENIED. */
	@PostMapping("/notifications/{notificationId}/read")
	ApiResponse<NotificationResult> markRead(@PathVariable UUID notificationId, @Valid @RequestBody ReadBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new NotificationResult(
				this.members.markRead(principal, body.centerId(), notificationId, body.requestId())));
	}

	/** 30 mark_all_read → OK. 28과 같은 범위에서 이 요청 전에 생긴 미읽음만 바꾼다. */
	@PostMapping("/notifications/read-all")
	ApiResponse<Map<String, Object>> markAllRead(@Valid @RequestBody ReadBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.members.markAllRead(principal, body.centerId(), body.requestId());
		return ApiResponse.success(Map.of());
	}

	/** 32 register_device → V. */
	@PutMapping("/devices")
	ApiResponse<DeviceResult> registerDevice(@Valid @RequestBody DeviceRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(new DeviceResult(this.members.registerDevice(principal, body.token(),
				body.platform(), body.reset(), body.requestId())));
	}

	/** 34 request_withdrawal → OK. 같은 세션의 비밀번호 확인 뒤 5분 안. */
	@DeleteMapping
	ApiResponse<Map<String, Object>> withdraw(@Valid @RequestBody WithdrawalRequest body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		this.members.withdraw(principal);
		return ApiResponse.success(Map.of());
	}

}
