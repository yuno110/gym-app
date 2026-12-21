package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.time.LocalDate;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/** V14. 17의 한국 오늘과 13·14·22·24의 수업일은 서로 다른 기준이다. */
class MemberPassPeriodIntegrationTest extends HoldPassSupport {

	@Test
	void upcomingAndLongExhaustedCardsRemainVisibleThroughEndDay() throws Exception {
		Gym g = newGym("권기간");
		Member m = registered(g);
		LocalDate d = today();
		UUID first = passWith(g, m, "count", 2, null, d, d.plusDays(2), 0, 0);
		UUID last = passWith(g, m, "count", 2, null, d.minusDays(2), d, 0, 0);
		UUID next = passWith(g, m, "count", 2, null, d.plusDays(1), d.plusDays(10), 0, 0);
		UUID expired = passWith(g, m, "count", 2, null, d.minusDays(10), d.minusDays(1), 0, 0);
		UUID zero = passWith(g, m, "count", 0, null, d.minusDays(50), d.plusDays(2), 0, 0);
		UUID withdrawn = newPass(g, m, 2, null);
		ok(revokePass(g.admin(), g.center(), withdrawn, UUID.randomUUID()));
		try (Connection c = deployConnection()) {
			exec(c, "update app.passes set exhausted_on = ? where id = ?", d.minusDays(31), zero);
		}
		JsonNode cards = passes(m.token(), g.center()).data().path("passes");
		assertThat(cards.size()).isEqualTo(4);
		assertThat(cards.get(0).path("passId").asString()).isEqualTo(last.toString());
		assertThat(find(cards, "passId", first)).isNotNull();
		assertThat(find(cards, "passId", zero).path("status").asString()).isEqualTo("exhausted");
		assertThat(find(cards, "passId", next).path("status").asString()).isEqualTo("upcoming");
		for (UUID hidden : new UUID[] { expired, withdrawn }) {
			assertThat(find(cards, "passId", hidden)).isNull();
		}
		assertThat(remaining(expired)).isEqualTo(2);
		ok(history(m.token(), expired));
		assertFailure(history(m.token(), withdrawn), 403, "ACCESS_DENIED");
		assertThat(count("select count(*) from app.passes where center_id = ?", g.center())).isEqualTo(6);
		UUID lesson = classOn(g, d.plusDays(1), 2, null);
		JsonNode choices = detail(m.token(), lesson).data().path("choices");
		assertThat(find(choices, "passId", expired)).isNull();
		assertThat(find(choices, "passId", withdrawn)).isNull();
		assertThat(find(choices, "passId", zero).path("eligible").asBoolean()).isFalse();
		assertThat(find(choices, "passId", zero).path("reasons").get(0).asString()).isEqualTo("PASS_EXHAUSTED");
		assertFailure(book(m.token(), lesson, zero, UUID.randomUUID()), 409, "PASS_EXHAUSTED");
		assertHoldInvariants(g.center());
	}

	@Test
	void futurePassIsVisibleButUsableOnlyFromStartDayAndForClassesWithinPeriod() throws Exception {
		Gym g = newGym("수업일기간");
		Member m = registered(g);
		LocalDate d = today().plusDays(2);
		UUID p = passWith(g, m, "count", 2, null, d, d.plusDays(1), 0, 0);
		assertThat(passes(m.token(), g.center()).data().path("passes").get(0).path("status").asString())
			.isEqualTo("upcoming");
		UUID lesson = classOn(g, d, 1, 1);
		Member other = registered(g);
		UUID full = classOn(g, d.plusDays(1), 1, 1);
		bookOk(other, full, newPass(g, other, 1, null));
		JsonNode unavailable = find(classes(m.token(), g.center(), d).data(), "classId", lesson);
		assertThat(unavailable.path("action").asString()).isEqualTo("need_pass");
		assertThat(find(unavailable.path("choices"), "passId", p).path("reasons").get(0).asString())
			.isEqualTo("PASS_OUT_OF_PERIOD");
		assertThat(detail(m.token(), lesson).data().path("selectedPassId").isNull()).isTrue();
		assertFailure(book(m.token(), lesson, p, UUID.randomUUID()), 409, "PASS_OUT_OF_PERIOD");
		assertFailure(joinWaitlist(m.token(), full, p, UUID.randomUUID()), 409, "PASS_OUT_OF_PERIOD");
		assertFailure(adminBook(g.admin(), g.center(), m.centerMemberId(), lesson, p, UUID.randomUUID()), 409,
				"PASS_OUT_OF_PERIOD");
		assertThat(remaining(p)).isEqualTo(2);
		this.clock.advance(java.time.Duration.between(this.clock.base(), kst(d, 0, 0)));
		m = fresh(m);
		g = new Gym(g.center(), fresh(g.admin()), g.classType());
		assertThat(passes(m.token(), g.center()).data().path("passes").get(0).path("status").asString())
			.isEqualTo("active");
		UUID outside = classOn(g, d.plusDays(2), 1, 1);
		assertFailure(book(m.token(), outside, p, UUID.randomUUID()), 409, "PASS_OUT_OF_PERIOD");
		JsonNode card = find(classes(m.token(), g.center(), d).data(), "classId", lesson);
		assertThat(find(card.path("choices"), "passId", p).path("eligible").asBoolean()).isTrue();
		assertThat(detail(m.token(), lesson).data().path("selectedPassId").asString()).isEqualTo(p.toString());
		UUID b = bookOk(m, lesson, p);
		assertThat(detail(m.token(), lesson).data().path("usedPassName").asString()).isEqualTo("시험 수강권");
		ok(cancelBooking(m.token(), b, UUID.randomUUID()));
		UUID wait = waitOk(m, full, p);
		assertThat(detail(m.token(), full).data().path("waitingPass").path("remainingUses").asInt()).isEqualTo(2);
		ok(cancelWait(m.token(), wait, UUID.randomUUID()));
		assertThat(history(m.token(), p).data().size()).isEqualTo(2);
		assertHoldInvariants(g.center());
	}

	@Test
	void onlyPromotionRechecksLegacyWaitAndKeepsExistingConfirmation() throws Exception {
		Gym g = newGym("기존대기");
		Member a = registered(g);
		Member b = registered(g);
		LocalDate d = today().plusDays(2);
		UUID full = classOn(g, d, 1, 1);
		UUID other = classOn(g, d.plusDays(1), 1, 1);
		UUID seat = bookOk(a, full, newPass(g, a, 2, null));
		UUID pass = newPass(g, b, 3, null);
		UUID wait = waitOk(b, full, pass);
		UUID existing = bookOk(b, other, pass);
		// V14 이전에는 수업일만 맞으면 시작 전에도 확정·대기가 가능했다.
		try (Connection c = deployConnection()) {
			exec(c, "update app.passes set starts_on = ? where id = ?", d, pass);
		}
		assertThat(find(passes(b.token(), g.center()).data().path("passes"), "passId", pass)
			.path("status").asString()).isEqualTo("upcoming");
		assertThat(detail(b.token(), full).data().path("waitingPass").path("remainingUses").asInt()).isEqualTo(2);
		assertThat(bookingStatus(wait)).isEqualTo("waiting");
		assertThat(bookingStatus(existing)).isEqualTo("confirmed");
		ok(cancelBooking(a.token(), seat, UUID.randomUUID()));
		assertThat(text("select status || ':' || close_reason from app.bookings where id = ?", wait))
			.isEqualTo("expired:ineligible");
		assertThat(notifications(g.center(), "wait_ended")).isOne();
		assertThat(bookingStatus(existing)).isEqualTo("confirmed");
		assertThat(remaining(pass)).isEqualTo(2);
		ok(cancelBooking(b.token(), existing, UUID.randomUUID()));
		assertThat(remaining(pass)).isEqualTo(3);
		assertHoldInvariants(g.center());
	}

}
