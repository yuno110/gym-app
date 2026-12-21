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

	static final String ISSUE_PASS = "issue_pass";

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
			String instructorName, OffsetDateTime startsAt, OffsetDateTime endsAt, int capacity, boolean isVisible,
			Integer waitCapacity, UUID requestId) {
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
