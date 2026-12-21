package com.gymapp.booking;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

/**
 * 회원 홀딩 19 create_hold·20 cancel_hold·21 end_hold(07 5장, 1장 경로 대응표). 회원 앱 접근 토큰이 필요하고 C 는 보내지
 * 않는다(DB 가 P·H 의 부모에서 찾고 본인 active M 의 권·홀딩이 아니면 ACCESS_DENIED, V10). 마지막 R 이 필수다.
 */
@RestController
public class HoldController {

	private final BookingService bookings;

	public HoldController(BookingService bookings) {
		this.bookings = bookings;
	}

	/** 19 입력: startsOn, requestedEnd(d), R. */
	public record HoldBody(@NotNull LocalDate startsOn, @NotNull LocalDate requestedEnd, @NotNull UUID requestId) {
	}

	/** 19 create_hold → H. */
	@PostMapping("/api/v1/passes/{passId}/holds")
	ApiResponse<Map<String, Object>> createHold(@PathVariable UUID passId, @Valid @RequestBody HoldBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("holdId",
				this.bookings.createHold(principal, passId, body.startsOn(), body.requestedEnd(), body.requestId())));
	}

	/** 20 cancel_hold → H(시작 전만). */
	@PostMapping("/api/v1/holds/{holdId}/cancel")
	ApiResponse<Map<String, Object>> cancelHold(@PathVariable UUID holdId,
			@Valid @RequestBody BookingController.RequestKeyBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("holdId",
				this.bookings.cancelHold(principal, holdId, body.requestId())));
	}

	/** 21 end_hold → H(진행 중 1회만). */
	@PostMapping("/api/v1/holds/{holdId}/end")
	ApiResponse<Map<String, Object>> endHold(@PathVariable UUID holdId,
			@Valid @RequestBody BookingController.RequestKeyBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("holdId",
				this.bookings.endHold(principal, holdId, body.requestId())));
	}

}
