package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V5 흐름(07 5장·7장, 05 6장·7장): 관리자 40·41·45 → 회원 13·14·16·17·18 조회 → 22 예약·23 취소·24 대기·25 대기 취소,
 * 승격·탈락·마감 대기 정리, 원장·사건·알림, 업무 거절 코드와 입력 오류, 같은 R 의 멱등과 거절 뒤 재판정.
 */
class BookingFlowIntegrationTest extends BookingIntegrationTestSupport {

	@Test
	void adminCreatesClassTypeClassAndPassWithClockFromSettings() throws Exception {
		Gym gym = newGym("발급");
		Member m = registered(gym);
		Instant start = this.clock.base().plus(Duration.ofDays(2));
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), 4, null, true);
		// 11 설정(10080·60·120·60, 대기 5)을 시작에서 뺀 네 시각과 대기 기본값
		assertThat(text("""
				select concat_ws(',', extract(epoch from starts_at - opens_at)::int / 60,
				  extract(epoch from starts_at - booking_closes_at)::int / 60,
				  extract(epoch from starts_at - cancel_closes_at)::int / 60,
				  extract(epoch from starts_at - remind_at)::int / 60, wait_capacity, capacity)
				from app.classes where id = ?""", lesson)).isEqualTo("10080,60,120,60,5,4");

		UUID pass = newPass(gym, m, 3, 1);
		assertThat(text("""
				select concat_ws(',', kind, total_uses, remaining_uses, cancel_limit, cancels_left, exhausted_on)
				from app.passes where id = ?""", pass)).isEqualTo("count,3,3,1,1");
		assertThat(count("select count(*) from app.pass_ledger where pass_id = ? and kind = 'issue' and uses_delta = 3",
				pass)).isEqualTo(1);
		assertThat(text("select body from app.notifications where pass_id = ? and kind = 'pass_issued'", pass))
			.isEqualTo("시험 수강권이 등록됐어요. " + (today().getYear() == LocalDate.now(SEOUL).getYear() ? ""
					: today().getYear() + "년 ") + day(today()) + "~" + (today().plusDays(60).getYear() == today().getYear() ? ""
					: today().plusDays(60).getYear() + "년 ") + day(today().plusDays(60)) + "(3회)");

		// 같은 R 재전송은 같은 결과, 다른 입력은 REQUEST_CONFLICT(관리자 동작도 같은 키 규칙)
		UUID r = UUID.randomUUID();
		Reply first = createClassType(gym.admin(), gym.center(), "요가", r);
		Reply again = createClassType(gym.admin(), gym.center(), "요가", r);
		assertThat(again.data().path("classTypeId").asString()).isEqualTo(first.data().path("classTypeId").asString());
		assertFailure(createClassType(gym.admin(), gym.center(), "요가2", r), 409, "REQUEST_CONFLICT");

		// 0회 발급은 발급일에 소진(04 소진일 규칙)
		Reply zero = issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 0, null, today(),
				today().plusDays(10), List.of(gym.classType())));
		assertThat(zero.status()).as(zero.body().toString()).isEqualTo(200);
		assertThat(text("select exhausted_on from app.passes where id = ?",
				UUID.fromString(zero.data().path("passId").asString()))).isEqualTo(LocalDate.now(SEOUL).toString());
		assertInvariants(gym.center());
	}

	@Test
	void adminInputErrorsAndOtherCenterTargetsAreRejected() throws Exception {
		Gym gym = newGym("입력");
		Gym other = newGym("남의센터");
		Member m = registered(gym);
		Member stranger = registered(other);
		Instant start = this.clock.base().plus(Duration.ofDays(1));

		assertFailure(createClassType(gym.admin(), gym.center(), "  ", UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(createClass(gym.admin(), gym.center(),
				lessonBody(gym.classType(), "t", start, start, 3, null, true)), 400, "INVALID_INPUT");
		assertFailure(createClass(gym.admin(), gym.center(),
				lessonBody(gym.classType(), "t", start, start.plusSeconds(3000), 0, null, true)), 400, "INVALID_INPUT");
		Map<String, Object> noOffset = lessonBody(gym.classType(), "t", start, start.plusSeconds(3000), 3, null, true);
		noOffset.put("startsAt", "2027-01-01T10:00:00");
		assertFailure(createClass(gym.admin(), gym.center(), noOffset), 400, "INVALID_INPUT");
		// 다른 센터의 종류, 다른 센터 관리자
		assertFailure(createClass(gym.admin(), gym.center(),
				lessonBody(other.classType(), "t", start, start.plusSeconds(3000), 3, null, true)), 403, "ACCESS_DENIED");
		assertFailure(createClass(other.admin(), gym.center(),
				lessonBody(gym.classType(), "t", start, start.plusSeconds(3000), 3, null, true)), 403, "ACCESS_DENIED");

		// 45: count 의 전체 누락, unlimited 의 전체 지정, 기간 역전, 종류 중복·빈 집합, 다른 센터 M·K
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", null, null, today(),
				today(), List.of(gym.classType()))), 400, "INVALID_INPUT");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "unlimited", 3, null, today(),
				today(), List.of(gym.classType()))), 400, "INVALID_INPUT");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 3, null, today(),
				today().minusDays(1), List.of(gym.classType()))), 400, "INVALID_INPUT");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 3, null, today(),
				today(), List.of(gym.classType(), gym.classType()))), 400, "INVALID_INPUT");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 3, null, today(),
				today(), List.of())), 400, "INVALID_INPUT");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", -1, null, today(),
				today(), List.of(gym.classType()))), 400, "INVALID_INPUT");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(stranger.centerMemberId(), "count", 3, null,
				today(), today(), List.of(gym.classType()))), 403, "ACCESS_DENIED");
		assertFailure(issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 3, null, today(),
				today(), List.of(other.classType()))), 403, "ACCESS_DENIED");
		// 회원 토큰으로 관리자 경로, 관리자 토큰으로 회원 경로
		assertFailure(createClassType(new Admin(null, null, null, m.token()), gym.center(), "x", UUID.randomUUID()),
				403, "ACCESS_DENIED");
		assertFailure(classes(gym.admin().token(), gym.center(), today()), 403, "ACCESS_DENIED");
		assertThat(count("select count(*) from app.passes where center_id = ?", gym.center())).isZero();
		assertInvariants(gym.center());
	}

	@Test
	void bookCancelAndRebookUpdateBalanceLedgerEventsAndNotifications() throws Exception {
		Gym gym = newGym("예약");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, 1);
		UUID lesson = newClass(gym, Duration.ofDays(1), 5, null);
		LocalDate day = LocalDate.ofInstant(this.clock.base().plus(Duration.ofDays(1)), SEOUL);

		// 13: 예약 전 카드는 book, 선택지에 적격 권과 예상 잔여
		JsonNode card = find(classes(m.token(), gym.center(), day).data(), "classId", lesson);
		assertThat(card.path("action").asString()).isEqualTo("book");
		JsonNode choice = card.path("choices").get(0);
		assertThat(choice.path("passId").asString()).isEqualTo(pass.toString());
		assertThat(choice.path("eligible").asBoolean()).isTrue();
		assertThat(choice.path("afterBooking").asInt()).isEqualTo(2);
		assertThat(detail(m.token(), lesson).data().path("selectedPassId").asString()).isEqualTo(pass.toString());

		UUID r = UUID.randomUUID();
		Reply booked = book(m.token(), lesson, pass, r);
		assertThat(booked.status()).as(booked.body().toString()).isEqualTo(200);
		UUID b1 = UUID.fromString(booked.data().path("bookingId").asString());
		assertThat(remaining(pass)).isEqualTo(2);
		assertThat(ledger(b1, "debit")).isEqualTo(1);
		assertThat(text("select concat_ws(',', event_kind, to_status, new_pass_id) "
				+ "from app.booking_events where booking_id = ? and event_no = 1", b1)).isEqualTo("create,confirmed," + pass);
		assertThat(text("select title from app.notifications where class_id = ? and kind = 'booked'", lesson))
			.isEqualTo("예약 확정");
		// 같은 R 재전송: 같은 B, 효과 추가 없음
		Reply replay = book(m.token(), lesson, pass, r);
		assertThat(replay.data().path("bookingId").asString()).isEqualTo(b1.toString());
		assertThat(remaining(pass)).isEqualTo(2);
		assertFailure(book(m.token(), lesson, newPass(gym, m, 1, null), r), 409, "REQUEST_CONFLICT");
		// 같은 회차 재예약은 상태 오류
		assertFailure(book(m.token(), lesson, pass, UUID.randomUUID()), 409, "STATE_CHANGED");

		// 14: 본인 확정 → choices 비움, 사용 권, 취소 가능
		JsonNode d = detail(m.token(), lesson).data();
		assertThat(d.path("action").asString()).isEqualTo("confirmed");
		assertThat(d.path("mine").path("bookingId").asString()).isEqualTo(b1.toString());
		assertThat(d.path("choices").size()).isZero();
		assertThat(d.path("selectedPassId").asString()).isEqualTo(pass.toString());
		assertThat(d.path("cancelBlock").isNull()).isTrue();
		assertThat(d.path("confirmedCount").asInt()).isEqualTo(1);
		// 16: 예정 목록
		JsonNode mine = myBookings(m.token(), gym.center(), today(), LocalDate.parse("9999-12-31")).data();
		assertThat(mine.size()).isEqualTo(1);
		assertThat(mine.get(0).path("period").asString()).isEqualTo("upcoming");

		// 23: 1회 복구 + 취소 한도 1 사용 → 알림, 이력
		Reply cancelled = cancelBooking(m.token(), b1, UUID.randomUUID());
		assertThat(cancelled.status()).as(cancelled.body().toString()).isEqualTo(200);
		assertThat(bookingStatus(b1)).isEqualTo("cancelled");
		assertThat(text("select concat_ws(',', remaining_uses, cancels_left) from app.passes where id = ?", pass))
			.isEqualTo("3,0");
		assertThat(text("select concat_ws(',', uses_delta, cancels_delta, reason_code) from app.pass_ledger "
				+ "where booking_id = ? and kind = 'refund'", b1)).isEqualTo("1,-1,member_cancel");
		assertThat(notifications(gym.center(), "booking_cancelled")).isEqualTo(1);
		JsonNode entries = history(m.token(), pass).data();
		assertThat(entries.size()).isEqualTo(2);
		assertThat(entries.get(0).path("kind").asString()).isEqualTo("refund");
		assertThat(entries.get(1).path("kind").asString()).isEqualTo("debit");
		assertThat(entries.get(1).path("lesson").path("title").asString()).startsWith("수업 ");
		// 이미 취소한 B 재취소는 상태, 재예약은 새 B, 한도 0 이면 취소 불가
		assertFailure(cancelBooking(m.token(), b1, UUID.randomUUID()), 409, "STATE_CHANGED");
		UUID b2 = bookOk(m, lesson, pass);
		assertThat(b2).isNotEqualTo(b1);
		assertThat(detail(m.token(), lesson).data().path("cancelBlock").asString()).isEqualTo("CANCEL_LIMIT_EXCEEDED");
		assertFailure(cancelBooking(m.token(), b2, UUID.randomUUID()), 409, "CANCEL_LIMIT_EXCEEDED");
		assertThat(bookingStatus(b2)).isEqualTo("confirmed");

		// 17: 카드(사용 중)와 이력
		JsonNode cards = passes(m.token(), gym.center()).data().path("passes");
		JsonNode p = find(cards, "passId", pass);
		assertThat(p.path("status").asString()).isEqualTo("active");
		assertThat(p.path("remainingUses").asInt()).isEqualTo(2);
		assertThat(p.path("history").size()).isEqualTo(3);
		assertThat(passes(m.token(), gym.center()).data().path("manageableHolds").size()).isZero();
		assertInvariants(gym.center());
	}

	@Test
	void unlimitedPassUsesCancelLimitWithoutUses() throws Exception {
		Gym gym = newGym("기간권");
		Member m = registered(gym);
		Reply issued = issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "unlimited", null, 2, today(),
				today().plusDays(30), List.of(gym.classType())));
		assertThat(issued.status()).as(issued.body().toString()).isEqualTo(200);
		UUID pass = UUID.fromString(issued.data().path("passId").asString());
		UUID lesson = newClass(gym, Duration.ofDays(1), 3, null);
		UUID b = bookOk(m, lesson, pass);
		assertThat(count("select count(*) from app.pass_ledger where pass_id = ?", pass)).isEqualTo(1);
		assertThat(cancelBooking(m.token(), b, UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(text("select concat_ws(',', coalesce(remaining_uses::text, 'null'), cancels_left) from app.passes "
				+ "where id = ?", pass)).isEqualTo("null,1");
		assertThat(ledger(b, "cancel_use")).isEqualTo(1);
		assertInvariants(gym.center());
	}

	@Test
	void businessRejectionsMapToCodesAndLeaveNoEffect() throws Exception {
		Gym gym = newGym("거절");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 5, null);
		Instant base = this.clock.base();

		// NOT_OPEN: 오픈 1분 전 / 정각(오픈 = 시작 − 10080분 = 지금)은 성공
		UUID notOpen = newClass(gym, Duration.ofMinutes(10080 + 1), 3, null);
		assertFailure(book(m.token(), notOpen, pass, UUID.randomUUID()), 409, "NOT_OPEN");
		UUID openNow = newClassAt(gym, base.plus(Duration.ofMinutes(10080)), base.plus(Duration.ofMinutes(10130)), 3,
				null, true);
		assertThat(book(m.token(), openNow, pass, UUID.randomUUID()).status()).isEqualTo(200);
		// BOOKING_CLOSED: 예약 마감 = 시작 − 60분 = 지금(정각부터 마감)
		UUID closedNow = newClassAt(gym, base.plus(Duration.ofMinutes(60)), base.plus(Duration.ofMinutes(110)), 3, null,
				true);
		assertFailure(book(m.token(), closedNow, pass, UUID.randomUUID()), 409, "BOOKING_CLOSED");
		// TIME_CONFLICT: 겹침은 거절, 맞닿음은 허용
		Instant s = base.plus(Duration.ofDays(2));
		UUID a = newClassAt(gym, s, s.plus(Duration.ofMinutes(60)), 3, null, true);
		UUID overlap = newClassAt(gym, s.plus(Duration.ofMinutes(30)), s.plus(Duration.ofMinutes(90)), 3, null, true);
		UUID touching = newClassAt(gym, s.plus(Duration.ofMinutes(60)), s.plus(Duration.ofMinutes(120)), 3, null, true);
		bookOk(m, a, pass);
		assertFailure(book(m.token(), overlap, pass, UUID.randomUUID()), 409, "TIME_CONFLICT");
		assertThat(book(m.token(), touching, pass, UUID.randomUUID()).status()).isEqualTo(200);
		JsonNode overlapCard = detail(m.token(), overlap).data();
		assertThat(overlapCard.path("action").asString()).isEqualTo("conflict");
		// 겹치는 본인 확정 두 건(a, touching)의 제목이 시작순으로
		assertThat(overlapCard.path("conflictTitles").size()).isEqualTo(2);
		// PASS_TYPE_MISMATCH, PASS_OUT_OF_PERIOD, PASS_EXPIRED, PASS_EXHAUSTED
		UUID yoga = newClassType(gym.admin(), gym.center(), "요가");
		UUID yogaLesson = newClassAt(new Gym(gym.center(), gym.admin(), yoga), s.plus(Duration.ofDays(1)),
				s.plus(Duration.ofDays(1)).plusSeconds(3000), 3, null, true);
		assertFailure(book(m.token(), yogaLesson, pass, UUID.randomUUID()), 409, "PASS_TYPE_MISMATCH");
		Reply shortPass = issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 3, null, today(),
				today(), List.of(gym.classType())));
		UUID shortId = UUID.fromString(shortPass.data().path("passId").asString());
		UUID later = newClass(gym, Duration.ofDays(4), 3, null);
		assertFailure(book(m.token(), later, shortId, UUID.randomUUID()), 409, "PASS_OUT_OF_PERIOD");
		Reply oldPass = issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 3, null,
				today().minusDays(10), today().minusDays(1), List.of(gym.classType())));
		assertFailure(book(m.token(), later, UUID.fromString(oldPass.data().path("passId").asString()),
				UUID.randomUUID()), 409, "PASS_EXPIRED");
		Reply zero = issuePass(gym.admin(), gym.center(), passBody(m.centerMemberId(), "count", 0, null, today(),
				today().plusDays(30), List.of(gym.classType())));
		UUID zeroId = UUID.fromString(zero.data().path("passId").asString());
		assertFailure(book(m.token(), later, zeroId, UUID.randomUUID()), 409, "PASS_EXHAUSTED");
		JsonNode laterChoices = detail(m.token(), later).data().path("choices");
		assertThat(find(laterChoices, "passId", zeroId).path("reasons").get(0).asString()).isEqualTo("PASS_EXHAUSTED");
		assertThat(find(laterChoices, "passId", shortId).path("reasons").get(0).asString())
			.isEqualTo("PASS_OUT_OF_PERIOD");
		// CANCEL_CLOSED: 취소 마감 = 시작 − 120분 = 지금
		UUID cancelEdge = newClassAt(gym, base.plus(Duration.ofMinutes(120)), base.plus(Duration.ofMinutes(170)), 3,
				null, true);
		UUID booked = bookOk(m, cancelEdge, pass);
		assertFailure(cancelBooking(m.token(), booked, UUID.randomUUID()), 409, "CANCEL_CLOSED");
		assertThat(bookingStatus(booked)).isEqualTo("confirmed");
		// 대기: 만석 미만은 STATE_CHANGED
		assertFailure(joinWaitlist(m.token(), later, pass, UUID.randomUUID()), 409, "STATE_CHANGED");
		// 입력 오류
		assertFailure(classes(m.token(), gym.center(), null), 400, "INVALID_INPUT");
		assertFailure(post("/api/v1/bookings", m.token(), Map.of("classId", "x", "passId", pass.toString(),
				"requestId", UUID.randomUUID().toString())), 400, "INVALID_INPUT");
		assertFailure(myBookings(m.token(), gym.center(), today(), today()), 400, "INVALID_INPUT");
		// 거절된 요청은 26·25 를 남기지 않는다
		assertThat(count("select count(*) from app.command_results where operation = 'book_class' and actor_id = "
				+ "(select member_id from app.center_members where id = ?)", m.centerMemberId())).isEqualTo(4);
		assertInvariants(gym.center());
	}

	@Test
	void rejectionIsNotStoredSoSameRequestIsJudgedAgain() throws Exception {
		Gym gym = newGym("재판정");
		Member a = registered(gym);
		Member b = registered(gym);
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, null);
		UUID passA = newPass(gym, a, 3, null);
		UUID passB = newPass(gym, b, 3, null);
		UUID ba = bookOk(a, lesson, passA);
		UUID r = UUID.randomUUID();
		assertFailure(book(b.token(), lesson, passB, r), 409, "CLASS_FULL");
		assertThat(count("select count(*) from app.command_results where request_id = ?", r)).isZero();
		assertThat(cancelBooking(a.token(), ba, UUID.randomUUID()).status()).isEqualTo(200);
		// 같은 R·같은 입력 재전송은 새 t 로 다시 판정되어 이번에는 성공(N6 후반, 사용자 결정 2026-12-20)
		Reply retry = book(b.token(), lesson, passB, r);
		assertThat(retry.status()).as(retry.body().toString()).isEqualTo(200);
		assertThat(remaining(passB)).isEqualTo(2);
		assertInvariants(gym.center());
	}

	@Test
	void waitlistPromotesInOrderSkipsIneligibleAndCancelWaitHasNoEffect() throws Exception {
		Gym gym = newGym("대기");
		Member a = registered(gym);
		Member b = registered(gym);
		Member c = registered(gym);
		Member d = registered(gym);
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, 3);
		UUID other = newClass(gym, Duration.ofDays(3), 3, null);
		UUID passA = newPass(gym, a, 3, null);
		UUID passB = newPass(gym, b, 1, null);
		UUID passC = newPass(gym, c, 3, null);
		UUID passD = newPass(gym, d, 3, null);
		UUID ba = bookOk(a, lesson, passA);
		assertFailure(book(b.token(), lesson, passB, UUID.randomUUID()), 409, "CLASS_FULL");
		assertThat(detail(b.token(), lesson).data().path("action").asString()).isEqualTo("join_waitlist");
		UUID wb = waitOk(b, lesson, passB);
		UUID wc = waitOk(c, lesson, passC);
		UUID wd = waitOk(d, lesson, passD);
		assertThat(remaining(passB)).isEqualTo(1);
		assertThat(detail(c.token(), lesson).data().path("mine").path("rank").asInt()).isEqualTo(2);
		assertThat(text("select string_agg(wait_no::text, ',' order by wait_no) from app.bookings where class_id = ? "
				+ "and status = 'waiting'", lesson)).isEqualTo("1,2,3");
		// 대기 정원 3 소진 → WAITLIST_CLOSED
		Member e = registered(gym);
		UUID passE = newPass(gym, e, 3, null);
		assertFailure(joinWaitlist(e.token(), lesson, passE, UUID.randomUUID()), 409, "WAITLIST_CLOSED");
		assertThat(detail(e.token(), lesson).data().path("action").asString()).isEqualTo("waitlist_closed");
		// 25: d 대기 취소는 차감·복구·알림 없음
		assertThat(cancelWait(d.token(), wd, UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(bookingStatus(wd)).isEqualTo("cancelled");
		assertThat(count("select count(*) from app.pass_ledger where booking_id = ?", wd)).isZero();
		assertThat(count("select count(*) from app.notifications where class_id = ? and member_id = "
				+ "(select member_id from app.center_members where id = ?)", lesson, d.centerMemberId())).isZero();

		// b 는 마지막 1회를 다른 수업에 써서 자격을 잃는다 → a 취소 시 b 는 ineligible 종료, c 가 승격
		bookOk(b, other, passB);
		assertThat(cancelBooking(a.token(), ba, UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(text("select concat_ws(',', status, close_reason) from app.bookings where id = ?", wb))
			.isEqualTo("expired,ineligible");
		assertThat(text("select concat_ws(',', status, confirmed_via) from app.bookings where id = ?", wc))
			.isEqualTo("confirmed,automatic");
		assertThat(remaining(passC)).isEqualTo(2);
		assertThat(text("select concat_ws(',', actor_kind, reason_code) from app.pass_ledger where booking_id = ? "
				+ "and kind = 'debit'", wc)).isEqualTo("system,promote");
		assertThat(notifications(gym.center(), "promoted")).isEqualTo(1);
		assertThat(notifications(gym.center(), "wait_ended")).isEqualTo(1);
		assertThat(text("select string_agg(event_kind, ',' order by event_no) from app.booking_events where booking_id = ?",
				wc)).isEqualTo("create,promote");
		// 승격된 c 의 옛 대기 취소는 STATE_CHANGED, 확정·차감 유지
		assertFailure(cancelWait(c.token(), wc, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(bookingStatus(wc)).isEqualTo("confirmed");
		assertInvariants(gym.center());
	}

	@Test
	void waitsPastCancelDeadlineExpireOnNextCommandWithoutPromotion() throws Exception {
		Gym gym = newGym("마감대기");
		Member a = registered(gym);
		Member b = registered(gym);
		// 취소 마감 = 시작 − 120분 = 지금 + 1분
		UUID lesson = newClass(gym, Duration.ofMinutes(121), 1, null);
		UUID passA = newPass(gym, a, 3, null);
		UUID passB = newPass(gym, b, 3, null);
		bookOk(a, lesson, passA);
		UUID wb = waitOk(b, lesson, passB);
		this.clock.advance(Duration.ofMinutes(2));
		// 조회는 마감 대기를 이미 빼고(카드에 mine 없음), 다음 업무 거래가 정리한다
		assertThat(detail(b.token(), lesson).data().path("mine").isNull()).isTrue();
		assertThat(bookingStatus(wb)).isEqualTo("waiting");
		UUID next = newClass(gym, Duration.ofDays(1), 3, null);
		assertThat(text("select concat_ws(',', status, close_reason) from app.bookings where id = ?", wb))
			.isEqualTo("expired,deadline");
		assertThat(notifications(gym.center(), "wait_ended")).isEqualTo(1);
		assertThat(next).isNotNull();
		assertInvariants(gym.center());
	}

	@Test
	void hiddenClassesAreInvisibleAndUnbookable() throws Exception {
		Gym gym = newGym("미노출");
		Member m = registered(gym);
		UUID pass = newPass(gym, m, 3, null);
		Instant start = this.clock.base().plus(Duration.ofDays(1));
		UUID hidden = newClassAt(gym, start, start.plusSeconds(3000), 3, null, false);
		LocalDate day = LocalDate.ofInstant(start, SEOUL);
		assertThat(find(classes(m.token(), gym.center(), day).data(), "classId", hidden)).isNull();
		assertFailure(detail(m.token(), hidden), 403, "ACCESS_DENIED");
		assertFailure(book(m.token(), hidden, pass, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertInvariants(gym.center());
	}

	private static String day(java.time.LocalDate day) {
		return day.getMonthValue() + "월 " + day.getDayOfMonth() + "일";
	}

}
