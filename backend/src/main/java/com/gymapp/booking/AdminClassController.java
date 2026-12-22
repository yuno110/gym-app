package com.gymapp.booking;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;

import tools.jackson.databind.JsonNode;

/**
 * 관리자 수업 종류·수업·수강권 생성, 수업 변경과 명단 조회(07 7장 40~45·X6, 경로는 1장 대응표의 `/api/v1/admin/centers/{centerId}` 아래로 이 단계에서
 * 확정). 관리자 웹 접근 토큰이 필요하고 해당 C 의 유효 권한(04)은 DB 함수가 매 호출 다시 확인한다. 관리자 변경은 응답 유실 때
 * 같은 R·새 R 모두 재전송하지 않고 X8 로 확인한다(07 2장, V9).
 */
@RestController
@RequestMapping("/api/v1/admin/centers/{centerId}")
public class AdminClassController {

	private final BookingService bookings;

	public AdminClassController(BookingService bookings) {
		this.bookings = bookings;
	}

	/** 40 입력: name(공백 불가, 동명 허용), R. */
	public record ClassTypeBody(@NotNull String name, @NotNull UUID requestId) {
	}

	/** 41 입력: NewLesson(K,title,description,instructorName,startsAt,endsAt,capacity,isVisible,waitCapacity?), R. 두 정원은 43처럼 DB가 판정한다. */
	public record NewLessonBody(@NotNull UUID classTypeId, @NotNull String title, @NotNull String description,
			@NotNull String instructorName, @NotNull OffsetDateTime startsAt, @NotNull OffsetDateTime endsAt,
			@NotNull JsonNode capacity, @NotNull Boolean isVisible, JsonNode waitCapacity, @NotNull UUID requestId) {
	}

	/**
	 * 42 입력: 바꿀 항목만 보낸다. 생략(Java null)과 명시적 null(NullNode)을 구분하고 형식·조합은 X8과 같은 DB 규칙이 판정한다.
	 */
	public record ClassEditBody(JsonNode classTypeId, JsonNode title, JsonNode description, JsonNode instructorName,
			JsonNode startsAt, JsonNode endsAt, JsonNode opensAt, JsonNode bookingClosesAt, JsonNode cancelClosesAt,
			JsonNode remindAt, JsonNode isVisible, @NotNull UUID requestId) {
	}

	/** 43 입력: 두 정원을 늘 함께 보낸다. 소수·문자열이 정수로 바뀌지 않게 원본을 DB 규칙으로 판정한다. */
	public record CapacityBody(JsonNode capacity, JsonNode waitCapacity, @NotNull UUID requestId) {
	}

	/** 44 입력: 직원은 requestId만, 앱 관리자는 읽은 두 인원과 확정 예약이 있을 때의 사유도 보낸다. */
	public record ClassCancelBody(JsonNode expectedConfirmedCount, JsonNode expectedWaitingCount, JsonNode reason,
			@NotNull UUID requestId) {
	}

	/**
	 * 45 입력: Issue(M,name,kind,startsOn,endsOn,totalUses?,cancelLimit?,holdDaysLimit,holdCountLimit,classTypeIds[]), R.
	 * 집합의 중복·범위·kind 별 필수값은 DB 가 INVALID_INPUT 으로 거절한다.
	 */
	public record IssueBody(@NotNull UUID centerMemberId, @NotNull String name, @NotNull String kind,
			@NotNull LocalDate startsOn, @NotNull LocalDate endsOn, Integer totalUses, Integer cancelLimit,
			@NotNull Integer holdDaysLimit, @NotNull Integer holdCountLimit, @NotNull List<@NotNull UUID> classTypeIds,
			@NotNull UUID requestId) {
	}

	/**
	 * X6는 확정(B 순)·유효 대기(waitNo 순)의 이름만 노출한다. 예약 관리자는 확정 건의 대조값도 받는다.
	 * 다른 센터·없는 L 은 ACCESS_DENIED(V9).
	 */
	@GetMapping("/classes/{classId}/roster")
	ApiResponse<JsonNode> roster(@PathVariable UUID centerId, @PathVariable UUID classId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.bookings.getClassRoster(principal, centerId, classId));
	}

	/** 40 create_class_type → K. */
	@PostMapping("/class-types")
	ApiResponse<Map<String, Object>> createClassType(@PathVariable UUID centerId, @Valid @RequestBody ClassTypeBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("classTypeId",
				this.bookings.createClassType(principal, centerId, body.name(), body.requestId())));
	}

	/** 41 create_class → L. Clock 네 시각은 센터 설정(11)에서 DB 가 만든다. */
	@PostMapping("/classes")
	ApiResponse<Map<String, Object>> createClass(@PathVariable UUID centerId, @Valid @RequestBody NewLessonBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("classId",
				this.bookings.createClass(principal, centerId, body.classTypeId(), body.title(), body.description(),
						body.instructorName(), body.startsAt(), body.endsAt(), body.capacity(), body.isVisible(),
						body.waitCapacity(), body.requestId())));
	}

	/** 42 update_class → L. 예약·대기가 있으면 제목·설명·강사와 노출만 바꿀 수 있다. 알림은 없다. */
	@PatchMapping("/classes/{classId}")
	ApiResponse<Map<String, Object>> updateClass(@PathVariable UUID centerId, @PathVariable UUID classId,
			@Valid @RequestBody ClassEditBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("classId",
				this.bookings.updateClass(principal, centerId, classId, body)));
	}

	/** 43 change_capacity → L. 정원을 늘리면 대기 순서대로 확정한다. */
	@PutMapping("/classes/{classId}/capacity")
	ApiResponse<Map<String, Object>> changeCapacity(@PathVariable UUID centerId, @PathVariable UUID classId,
			@Valid @RequestBody CapacityBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("classId", this.bookings.changeCapacity(principal, centerId,
				classId, body.capacity(), body.waitCapacity(), body.requestId())));
	}

	/** 44 cancel_class → L. 확정 예약의 횟수를 돌려주고 대기를 끝낸다. 되돌릴 수 없다. */
	@PostMapping("/classes/{classId}/cancel")
	ApiResponse<Map<String, Object>> cancelClass(@PathVariable UUID centerId, @PathVariable UUID classId,
			@Valid @RequestBody ClassCancelBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("classId",
				this.bookings.cancelClass(principal, centerId, classId, body.expectedConfirmedCount(),
						body.expectedWaitingCount(), body.reason(), body.requestId())));
	}

	/** 45 issue_pass → P. */
	@PostMapping("/passes")
	ApiResponse<Map<String, Object>> issuePass(@PathVariable UUID centerId, @Valid @RequestBody IssueBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(BookingController.ref("passId",
				this.bookings.issuePass(principal, centerId, body.centerMemberId(), body.name(), body.kind(),
						body.startsOn(), body.endsOn(), body.totalUses(), body.cancelLimit(), body.holdDaysLimit(),
						body.holdCountLimit(), body.classTypeIds(), body.requestId())));
	}

}
