package com.gymapp.booking;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthPrincipal;

import tools.jackson.databind.JsonNode;

/**
 * 수업·예약·수강권(07 5장)과 관리자 수업·수강권 생성(07 7장 40·41·45). 업무 판정은 모두 V5 의 DB 함수가 한 거래로 하고
 * (결정 D1), 여기서는 판정 시각(주입한 {@link Clock})과 동작별 인자만 넘긴다.
 */
@Service
public class BookingService {

	/** 실행 통로 동작명(V5 command_arguments·run_command 와 같아야 한다). */
	static final String BOOK_CLASS = "book_class";

	static final String CANCEL_BOOKING = "cancel_booking";

	static final String JOIN_WAITLIST = "join_waitlist";

	static final String CANCEL_WAIT = "cancel_wait";

	static final String CREATE_CLASS_TYPE = "create_class_type";

	static final String CREATE_CLASS = "create_class";

	static final String UPDATE_CLASS = "update_class";

	static final String CHANGE_CAPACITY = "change_capacity";

	static final String CANCEL_CLASS = "cancel_class";

	static final String ISSUE_PASS = "issue_pass";

	static final String CREATE_HOLD = "create_hold";

	static final String CANCEL_HOLD = "cancel_hold";

	static final String END_HOLD = "end_hold";

	static final String REVOKE_PASS = "revoke_pass";

	static final String CHANGE_PASS_END = "change_pass_end";

	static final String ADJUST_USES = "adjust_uses";

	static final String ADMIN_CREATE_HOLD = "admin_create_hold";

	static final String ADMIN_CANCEL_HOLD = "admin_cancel_hold";

	static final String ADMIN_BOOK = "admin_book";

	static final String ADMIN_CANCEL_BOOKING = "admin_cancel_booking";

	static final String ADMIN_CANCEL_WAIT = "admin_cancel_wait";

	static final String SET_ATTENDANCE = "set_attendance";

	/** DB 의 시각 정규화(UTC 마이크로초)와 같은 표기. 나노초는 마이크로초로 자른다. */
	private static final DateTimeFormatter UTC_MICROS = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSSSS'Z'")
		.withZone(ZoneOffset.UTC);

	private final BookingRepository repository;

	private final Clock clock;

	public BookingService(BookingRepository repository, Clock clock) {
		this.repository = repository;
		this.clock = clock;
	}

	public JsonNode listClasses(AuthPrincipal principal, UUID centerId, LocalDate day) {
		return this.repository.listClasses(principal.actor(), this.clock.instant(), centerId, day);
	}

	public JsonNode getClassOptions(AuthPrincipal principal, UUID classId) {
		return this.repository.getClassOptions(principal.actor(), this.clock.instant(), classId);
	}

	public JsonNode listMyBookings(AuthPrincipal principal, UUID centerId, LocalDate from, LocalDate until) {
		return this.repository.listMyBookings(principal.actor(), this.clock.instant(), centerId, from, until);
	}

	public JsonNode getCalendar(AuthPrincipal principal, UUID centerId, LocalDate from, LocalDate until) {
		return this.repository.getCalendar(principal.actor(), this.clock.instant(), centerId, from, until);
	}

	public JsonNode getClassRoster(AuthPrincipal principal, UUID centerId, UUID classId) {
		return this.repository.getClassRoster(principal.actor(), this.clock.instant(), centerId, classId);
	}

	public JsonNode listPasses(AuthPrincipal principal, UUID centerId) {
		return this.repository.listPasses(principal.actor(), this.clock.instant(), centerId);
	}

	public JsonNode getPassHistory(AuthPrincipal principal, UUID passId) {
		return this.repository.getPassHistory(principal.actor(), this.clock.instant(), passId);
	}

	public UUID bookClass(AuthPrincipal principal, UUID classId, UUID passId, UUID requestId) {
		return member(principal, BOOK_CLASS, requestId, lessonArgs(classId, passId));
	}

	public UUID joinWaitlist(AuthPrincipal principal, UUID classId, UUID passId, UUID requestId) {
		return member(principal, JOIN_WAITLIST, requestId, lessonArgs(classId, passId));
	}

	public UUID cancelBooking(AuthPrincipal principal, UUID bookingId, UUID requestId) {
		return member(principal, CANCEL_BOOKING, requestId, Map.of("booking_id", bookingId.toString()));
	}

	public UUID cancelWait(AuthPrincipal principal, UUID bookingId, UUID requestId) {
		return member(principal, CANCEL_WAIT, requestId, Map.of("booking_id", bookingId.toString()));
	}

	public UUID createClassType(AuthPrincipal principal, UUID centerId, String name, UUID requestId) {
		return admin(principal, CREATE_CLASS_TYPE, requestId, centerId, Map.of("name", name));
	}

	public UUID createClass(AuthPrincipal principal, UUID centerId, UUID classTypeId, String title, String description,
			String instructorName, OffsetDateTime startsAt, OffsetDateTime endsAt, JsonNode capacity, boolean isVisible,
			JsonNode waitCapacity, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("class_type_id", classTypeId.toString());
		args.put("title", title);
		args.put("description", description);
		args.put("instructor_name", instructorName);
		args.put("starts_at", UTC_MICROS.format(startsAt));
		args.put("ends_at", UTC_MICROS.format(endsAt));
		args.put("capacity", capacity);
		args.put("is_visible", isVisible);
		args.put("wait_capacity", waitCapacity);
		return admin(principal, CREATE_CLASS, requestId, centerId, args);
	}

	public UUID updateClass(AuthPrincipal principal, UUID centerId, UUID classId, AdminClassController.ClassEditBody body) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("class_id", classId.toString());
		putGiven(args, "class_type_id", body.classTypeId());
		putGiven(args, "title", body.title());
		putGiven(args, "description", body.description());
		putGiven(args, "instructor_name", body.instructorName());
		putGiven(args, "starts_at", body.startsAt());
		putGiven(args, "ends_at", body.endsAt());
		putGiven(args, "opens_at", body.opensAt());
		putGiven(args, "booking_closes_at", body.bookingClosesAt());
		putGiven(args, "cancel_closes_at", body.cancelClosesAt());
		putGiven(args, "remind_at", body.remindAt());
		putGiven(args, "is_visible", body.isVisible());
		return admin(principal, UPDATE_CLASS, body.requestId(), centerId, args);
	}

	public UUID changeCapacity(AuthPrincipal principal, UUID centerId, UUID classId, JsonNode capacity,
			JsonNode waitCapacity, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("class_id", classId.toString());
		putGiven(args, "capacity", capacity);
		putGiven(args, "wait_capacity", waitCapacity);
		return admin(principal, CHANGE_CAPACITY, requestId, centerId, args);
	}

	public UUID cancelClass(AuthPrincipal principal, UUID centerId, UUID classId, JsonNode expectedConfirmedCount,
			JsonNode expectedWaitingCount, JsonNode reason, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("class_id", classId.toString());
		putGiven(args, "expected_confirmed_count", expectedConfirmedCount);
		putGiven(args, "expected_waiting_count", expectedWaitingCount);
		return admin(principal, CANCEL_CLASS, requestId, centerId, withReason(args, reason));
	}

	/** 생략한 키(Java null)는 넘기지 않고 명시적 null(NullNode)은 그대로 넘긴다. */
	private static void putGiven(Map<String, Object> args, String key, JsonNode value) {
		if (value != null) {
			args.put(key, value);
		}
	}

	public UUID issuePass(AuthPrincipal principal, UUID centerId, UUID centerMemberId, String name, String kind,
			LocalDate startsOn, LocalDate endsOn, Integer totalUses, Integer cancelLimit, int holdDaysLimit,
			int holdCountLimit, List<UUID> classTypeIds, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("center_member_id", centerMemberId.toString());
		args.put("name", name);
		args.put("kind", kind);
		args.put("starts_on", startsOn.toString());
		args.put("ends_on", endsOn.toString());
		args.put("total_uses", totalUses);
		args.put("cancel_limit", cancelLimit);
		args.put("hold_days_limit", holdDaysLimit);
		args.put("hold_count_limit", holdCountLimit);
		args.put("class_type_ids", classTypeIds.stream().map(UUID::toString).toList());
		return admin(principal, ISSUE_PASS, requestId, centerId, args);
	}

	// ---------------------------------------------------------------- V10 홀딩(19~21)·수강권 변경·대리(46~52)

	public UUID createHold(AuthPrincipal principal, UUID passId, LocalDate startsOn, LocalDate requestedEnd,
			UUID requestId) {
		return member(principal, CREATE_HOLD, requestId, holdArgs(passId, startsOn, requestedEnd));
	}

	/** Y10. 19와 같은 입력을 센터 업무로 보낸다. */
	public UUID adminCreateHold(AuthPrincipal principal, UUID centerId, UUID passId, LocalDate startsOn,
			LocalDate requestedEnd, UUID requestId) {
		return admin(principal, ADMIN_CREATE_HOLD, requestId, centerId, holdArgs(passId, startsOn, requestedEnd));
	}

	private static Map<String, Object> holdArgs(UUID passId, LocalDate startsOn, LocalDate requestedEnd) {
		return Map.of("pass_id", passId.toString(), "starts_on", dateText(startsOn), "requested_end",
				dateText(requestedEnd));
	}

	public UUID cancelHold(AuthPrincipal principal, UUID holdId, UUID requestId) {
		return member(principal, CANCEL_HOLD, requestId, Map.of("hold_id", holdId.toString()));
	}

	public UUID endHold(AuthPrincipal principal, UUID holdId, UUID requestId) {
		return member(principal, END_HOLD, requestId, Map.of("hold_id", holdId.toString()));
	}

	public UUID revokePass(AuthPrincipal principal, UUID centerId, UUID passId, JsonNode reason, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("pass_id", passId.toString());
		return admin(principal, REVOKE_PASS, requestId, centerId, withReason(args, reason));
	}

	public UUID changePassEnd(AuthPrincipal principal, UUID centerId, UUID passId, LocalDate endsOn,
			JsonNode reason, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("pass_id", passId.toString());
		args.put("ends_on", dateText(endsOn));
		return admin(principal, CHANGE_PASS_END, requestId, centerId, withReason(args, reason));
	}

	/** 앱 관리자 사유. 생략(Java null)과 명시적 null(NullNode)을 구분해 넘기고 처리자별 필수·금지는 DB가 판정한다. */
	private static Map<String, Object> withReason(Map<String, Object> args, JsonNode reason) {
		if (reason != null) {
			args.put("reason", reason);
		}
		return args;
	}

	public UUID adjustUses(AuthPrincipal principal, UUID centerId, UUID passId, int delta, String note, UUID requestId) {
		return admin(principal, ADJUST_USES, requestId, centerId,
				Map.of("pass_id", passId.toString(), "delta", delta, "note", note));
	}

	public UUID adminCancelHold(AuthPrincipal principal, UUID centerId, UUID holdId, UUID requestId) {
		return admin(principal, ADMIN_CANCEL_HOLD, requestId, centerId, Map.of("hold_id", holdId.toString()));
	}

	public UUID adminBook(AuthPrincipal principal, UUID centerId, UUID centerMemberId, UUID classId, UUID passId,
			UUID requestId) {
		return admin(principal, ADMIN_BOOK, requestId, centerId, Map.of("center_member_id", centerMemberId.toString(),
				"class_id", classId.toString(), "pass_id", passId.toString()));
	}

	public UUID adminCancelBooking(AuthPrincipal principal, UUID centerId, UUID bookingId, JsonNode note,
			JsonNode cancelReview, JsonNode warningConfirmed, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("booking_id", bookingId.toString());
		// X8처럼 사유 생략은 null로 채운다. 나머지 키는 생략(Java null)과 명시적 null(NullNode)을 구분해 DB에 넘긴다.
		args.put("note", note);
		if (cancelReview != null) {
			args.put("cancel_review", cancelReview);
		}
		if (warningConfirmed != null) {
			args.put("warning_confirmed", warningConfirmed);
		}
		return admin(principal, ADMIN_CANCEL_BOOKING, requestId, centerId, args);
	}

	public UUID adminCancelWait(AuthPrincipal principal, UUID centerId, UUID bookingId, UUID requestId) {
		return admin(principal, ADMIN_CANCEL_WAIT, requestId, centerId, Map.of("booking_id", bookingId.toString()));
	}

	/** 생략(Java null)한 키는 넘기지 않고 명시적 null(NullNode)은 그대로 넘긴다. 처리자별 필수·금지는 DB가 판정한다. */
	public UUID setAttendance(AuthPrincipal principal, UUID centerId, UUID bookingId, String attendance,
			JsonNode expectedAttendance, JsonNode reason, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("booking_id", bookingId.toString());
		args.put("attendance", attendance);
		if (expectedAttendance != null) {
			args.put("expected_attendance", expectedAttendance);
		}
		return admin(principal, SET_ATTENDANCE, requestId, centerId, withReason(args, reason));
	}

	/**
	 * 07 1장 d(YYYY-MM-DD). LocalDate 는 다섯 자리 연도(+10000-01-01)도 받으므로 그대로 문자열로 넘겨 DB 의 형식 검사
	 * (네 자리 연도)가 INVALID_INPUT 으로 거절하게 한다.
	 */
	private static String dateText(LocalDate day) {
		return day.toString();
	}

	private static Map<String, Object> lessonArgs(UUID classId, UUID passId) {
		return Map.of("class_id", classId.toString(), "pass_id", passId.toString());
	}

	private UUID member(AuthPrincipal principal, String operation, UUID requestId, Map<String, Object> arguments) {
		return this.repository.command(principal.actor(), this.clock.instant(), operation, requestId, null, arguments);
	}

	private UUID admin(AuthPrincipal principal, String operation, UUID requestId, UUID centerId,
			Map<String, Object> arguments) {
		return this.repository.command(principal.actor(), this.clock.instant(), operation, requestId, centerId, arguments);
	}

}
