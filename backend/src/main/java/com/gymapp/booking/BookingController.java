package com.gymapp.booking;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

import tools.jackson.databind.JsonNode;

/**
 * 회원 수업·예약·수강권(07 5장 13·14·15·16·17·18·22~25, 1장 경로 대응표의 경로를 이 단계에서 확정). 모두 회원 앱 접근 토큰이
 * 필요하고 등록·소유·상태는 DB 함수가 판정한다. 변경(22~25)은 마지막 R(requestId)이 필수이고 C 는 보내지 않는다
 * (DB 가 L·B 의 부모에서 찾는다, 07 2장).
 */
@RestController
public class BookingController {

	private final BookingService bookings;

	public BookingController(BookingService bookings) {
		this.bookings = bookings;
	}

	/** 22·24 입력: L, P, R. */
	public record LessonBody(@NotNull UUID classId, @NotNull UUID passId, @NotNull UUID requestId) {
	}

	/** 23·25 입력: R 만(B 는 경로). */
	public record RequestKeyBody(@NotNull UUID requestId) {
	}

	/** 13 list_classes: 해당 한국 날짜의 노출 회차 ClassCard[]. day 누락·형식 오류는 INVALID_INPUT. */
	@GetMapping("/api/v1/centers/{centerId}/classes")
	ApiResponse<JsonNode> listClasses(@PathVariable UUID centerId,
			@RequestParam(name = "day", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.listClasses(principal, centerId, day));
	}

	/** 14 get_class_options: Detail. 미노출·다른 센터는 ACCESS_DENIED. */
	@GetMapping("/api/v1/classes/{classId}")
	ApiResponse<JsonNode> classOptions(@PathVariable UUID classId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.getClassOptions(principal, classId));
	}

	/** 16 list_my_bookings: 본인 확정·유효 대기 Schedule[](fromDate < untilDate). */
	@GetMapping("/api/v1/centers/{centerId}/my-bookings")
	ApiResponse<JsonNode> myBookings(@PathVariable UUID centerId,
			@RequestParam(name = "fromDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
			@RequestParam(name = "untilDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate untilDate,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.listMyBookings(principal, centerId, fromDate, untilDate));
	}

	/**
	 * 15 get_calendar: 날짜별 표시 {day, marks}[](fromDate < untilDate, 한국 자정 기준). 표시는 present·absent·confirmed·
	 * waiting 순으로 각 한 번, 네 가지면 waiting 을 뺀다(V9).
	 */
	@GetMapping("/api/v1/centers/{centerId}/calendar")
	ApiResponse<JsonNode> calendar(@PathVariable UUID centerId,
			@RequestParam(name = "fromDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
			@RequestParam(name = "untilDate", required = false)
			@DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate untilDate,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.getCalendar(principal, centerId, fromDate, untilDate));
	}

	/** 17 list_passes: {passes, manageableHolds}. */
	@GetMapping("/api/v1/centers/{centerId}/passes")
	ApiResponse<JsonNode> passes(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.listPasses(principal, centerId));
	}

	/** 18 get_pass_history: Entry[]. 회수·타인 권은 ACCESS_DENIED. */
	@GetMapping("/api/v1/passes/{passId}/history")
	ApiResponse<JsonNode> passHistory(@PathVariable UUID passId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.getPassHistory(principal, passId));
	}

	/** 22 book_class → B. */
	@PostMapping("/api/v1/bookings")
	ApiResponse<Map<String, Object>> book(@Valid @RequestBody LessonBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(ref("bookingId",
				this.bookings.bookClass(principal, body.classId(), body.passId(), body.requestId())));
	}

	/** 23 cancel_booking → B. */
	@PostMapping("/api/v1/bookings/{bookingId}/cancel")
	ApiResponse<Map<String, Object>> cancelBooking(@PathVariable UUID bookingId, @Valid @RequestBody RequestKeyBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(ref("bookingId", this.bookings.cancelBooking(principal, bookingId, body.requestId())));
	}

	/** 24 join_waitlist → B. */
	@PostMapping("/api/v1/waitlist")
	ApiResponse<Map<String, Object>> joinWaitlist(@Valid @RequestBody LessonBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(ref("bookingId",
				this.bookings.joinWaitlist(principal, body.classId(), body.passId(), body.requestId())));
	}

	/** 25 cancel_wait → B. */
	@PostMapping("/api/v1/waitlist/{bookingId}/cancel")
	ApiResponse<Map<String, Object>> cancelWait(@PathVariable UUID bookingId, @Valid @RequestBody RequestKeyBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(ref("bookingId", this.bookings.cancelWait(principal, bookingId, body.requestId())));
	}

	/**
	 * DB 결과 참조 하나를 담은 성공 data. 참조가 비면 {}(07 2장 3). Map.of 는 NULL 값을 받지 않아 그대로 넣으면 500 이 된다.
	 */
	static Map<String, Object> ref(String key, UUID value) {
		return (value == null) ? Map.of() : Map.of(key, value);
	}

}
