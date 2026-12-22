package com.gymapp.booking;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * 관리자 수강권 변경과 대리 처리(07 7장 46 revoke_pass·47 change_pass_end·48 adjust_uses·49 admin_cancel_hold·50 admin_book·
 * 51 admin_cancel_booking·52 admin_cancel_wait·53 set_attendance, 1장 경로 대응표)과 대신 홀딩 신청(Y10 admin_create_hold). 관리자 웹 접근 토큰이 필요하고 해당 C 의 직원 권한(04) 또는
 * 앱 관리자 자격(37)은 DB 함수가 매 호출 다시 확인한다(V22). 응답 유실 때는 같은 R·새 R 모두 재전송하지 않고 X8 로 확인한다(07 2장 3).
 */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}")
public class AdminPassController {

	private final BookingService bookings;

	public AdminPassController(BookingService bookings) {
		this.bookings = bookings;
	}

	/** 46 입력: R. 앱 관리자만 reason(공백 불가)을 필수로 보낸다. 직원이 보내면 DB 가 INVALID_INPUT 으로 거절한다. */
	public record RevokeBody(JsonNode reason, @NotNull UUID requestId) {
	}

	/** 47 입력: endsOn(d), R. reason 은 46 과 같다. */
	public record EndDateBody(@NotNull LocalDate endsOn, JsonNode reason, @NotNull UUID requestId) {
	}

	/** 48 입력: delta(0 아님), note(공백 불가, 앱 관리자에게는 처리 사유), R. 결과 잔여 ≥ 0·횟수권 여부는 DB 가 INVALID_INPUT 으로 거절한다. */
	public record AdjustBody(@NotNull Integer delta, @NotNull String note, @NotNull UUID requestId) {
	}

	/** 50 입력: M, L, P, R. */
	public record AdminBookBody(@NotNull UUID centerMemberId, @NotNull UUID classId, @NotNull UUID passId,
			@NotNull UUID requestId) {
	}

	/** 51은 코치에게 X5 대조값과 경고 확인값이, 앱 관리자에게 note 까지 세 값이 필수다. 두 값을 생략한 기존 최고 관리자 요청도 지원한다. */
	public record AdminCancelBody(JsonNode note, JsonNode cancelReview, JsonNode warningConfirmed,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/**
	 * 53은 직원에게 attendance만 받는다. 앱 관리자는 X6에서 읽은 expectedAttendance(미체크면 null)를 늘 보내고, 이미 있는 값을 바꿀 때만
	 * reason을 보낸다. 키의 생략과 명시적 null을 DB가 구분하도록 원본을 넘긴다.
	 */
	public record AttendanceBody(@NotNull String attendance, JsonNode expectedAttendance, JsonNode reason,
			@NotNull UUID requestId) {
	}

	/** 46 revoke_pass → P. */
	@PostMapping("/passes/{passId}/revoke")
	ApiResponse<Map<String, Object>> revoke(@PathVariable UUID centerId, @PathVariable UUID passId,
			@Valid @RequestBody RevokeBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("passId",
				this.bookings.revokePass(principal, centerId, passId, body.reason(), body.requestId())));
	}

	/** 47 change_pass_end → P. */
	@PutMapping("/passes/{passId}/end-date")
	ApiResponse<Map<String, Object>> changeEnd(@PathVariable UUID centerId, @PathVariable UUID passId,
			@Valid @RequestBody EndDateBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("passId",
				this.bookings.changePassEnd(principal, centerId, passId, body.endsOn(), body.reason(),
						body.requestId())));
	}

	/** 48 adjust_uses → P. */
	@PostMapping("/passes/{passId}/use-adjustments")
	ApiResponse<Map<String, Object>> adjust(@PathVariable UUID centerId, @PathVariable UUID passId,
			@Valid @RequestBody AdjustBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("passId",
				this.bookings.adjustUses(principal, centerId, passId, body.delta(), body.note(), body.requestId())));
	}

	/** Y10 admin_create_hold → H. 회원의 19와 같은 입력·판정·한도이고 사유는 받지 않는다(V32). */
	@PostMapping("/passes/{passId}/holds")
	ApiResponse<Map<String, Object>> createHold(@PathVariable UUID centerId, @PathVariable UUID passId,
			@Valid @RequestBody HoldController.HoldBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("holdId", this.bookings.adminCreateHold(principal, centerId,
				passId, body.startsOn(), body.requestedEnd(), body.requestId())));
	}

	/** 49 admin_cancel_hold → H. */
	@PostMapping("/holds/{holdId}/cancel")
	ApiResponse<Map<String, Object>> cancelHold(@PathVariable UUID centerId, @PathVariable UUID holdId,
			@Valid @RequestBody BookingController.RequestKeyBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("holdId",
				this.bookings.adminCancelHold(principal, centerId, holdId, body.requestId())));
	}

	/** 50 admin_book → B. */
	@PostMapping("/bookings")
	ApiResponse<Map<String, Object>> book(@PathVariable UUID centerId, @Valid @RequestBody AdminBookBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("bookingId", this.bookings.adminBook(principal, centerId,
				body.centerMemberId(), body.classId(), body.passId(), body.requestId())));
	}

	/** 51 admin_cancel_booking → B. */
	@PostMapping("/bookings/{bookingId}/cancel")
	ApiResponse<Map<String, Object>> cancelBooking(@PathVariable UUID centerId, @PathVariable UUID bookingId,
			@Valid @RequestBody AdminCancelBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("bookingId",
				this.bookings.adminCancelBooking(principal, centerId, bookingId, body.note(),
						body.cancelReview(), body.warningConfirmed(), body.requestId())));
	}

	/** 53 set_attendance → B. 시작 정각부터 확정 예약만. 횟수와 예약 상태는 그대로다. */
	@PutMapping("/bookings/{bookingId}/attendance")
	ApiResponse<Map<String, Object>> setAttendance(@PathVariable UUID centerId, @PathVariable UUID bookingId,
			@Valid @RequestBody AttendanceBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("bookingId",
				this.bookings.setAttendance(principal, centerId, bookingId, body.attendance(), body.expectedAttendance(),
						body.reason(), body.requestId())));
	}

	/** 52 admin_cancel_wait → B. */
	@PostMapping("/waitlist/{bookingId}/cancel")
	ApiResponse<Map<String, Object>> cancelWait(@PathVariable UUID centerId, @PathVariable UUID bookingId,
			@Valid @RequestBody BookingController.RequestKeyBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("bookingId",
				this.bookings.adminCancelWait(principal, centerId, bookingId, body.requestId())));
	}

}
