package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.UUID;

import org.junit.jupiter.api.Test;

/**
 * V5 권한 경계(06 역할 표·테이블별 적용표, 05 10장 N13): 접속 역할 gym_app 은 V5 표를 직접 읽거나 쓸 수 없고 core·내부 함수도
 * 실행할 수 없다. 새 소유 역할의 속성, RLS 강제, 다른 센터·다른 회원 대상의 존재 은닉(IDOR)을 본다.
 */
class BookingDatabaseIntegrationTest extends BookingIntegrationTestSupport {

	private static final String[] TABLES = { "app.class_types", "app.classes", "app.passes", "app.pass_class_types",
			"app.pass_holds", "app.bookings", "app.booking_events", "app.pass_ledger" };

	@Test
	void appRoleHasNoTableOrInternalFunctionAccess() throws Exception {
		try (Connection c = appConnection(); Statement s = c.createStatement()) {
			for (String table : TABLES) {
				assertThatThrownBy(() -> s.executeQuery("select count(*) from " + table)).as(table)
					.isInstanceOf(SQLException.class)
					.extracting(e -> ((SQLException) e).getSQLState())
					.isEqualTo("42501");
			}
			for (String call : new String[] {
					"select core.book_class(gen_random_uuid(), gen_random_uuid(), now(), '{}'::jsonb, false)",
					"select core.check_booking(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'member', null, now())",
					"select core.notify(gen_random_uuid(), gen_random_uuid(), 'booked', gen_random_uuid(), gen_random_uuid(), null)",
					"select core.expire_waits(gen_random_uuid(), now())",
					"select private.class_counts(gen_random_uuid(), null)",
					"select private.command_center('book_class', '{}'::jsonb)",
					"select private.class_card(now(), gen_random_uuid(), gen_random_uuid())",
					"select private.run_command(gen_random_uuid())",
					"select private.accept_command(now(), 'book_class', gen_random_uuid(), null, '{}'::jsonb)" }) {
				assertThatThrownBy(() -> s.executeQuery(call)).as(call)
					.isInstanceOf(SQLException.class)
					.extracting(e -> ((SQLException) e).getSQLState())
					.isEqualTo("42501");
			}
		}
	}

	@Test
	void newOwnerRolesAndRowLevelSecurityFollowBaseline() throws Exception {
		assertThat(text("""
				select string_agg(rolname || ':' || rolcanlogin || rolinherit || rolbypassrls, ',' order by rolname)
				from pg_roles where rolname in ('gym_booking_read', 'gym_class_count')"""))
			.isEqualTo("gym_booking_read:falsefalsefalse,gym_class_count:falsefalsefalse");
		assertThat(count("""
				select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
				 where n.nspname = 'app' and c.relname in ('class_types', 'classes', 'passes', 'pass_class_types',
				   'pass_holds', 'bookings', 'booking_events', 'pass_ledger')
				   and c.relrowsecurity and c.relforcerowsecurity and pg_get_userbyid(c.relowner) = 'gym_deploy'"""))
			.isEqualTo(8);
		// gym_app 이 실행할 수 있는 V5 함수는 조회 진입 다섯 개뿐(변경은 V4 의 call_command)
		assertThat(text("""
				select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
				 where n.nspname = 'private' and p.proname in ('list_classes', 'get_class_options', 'list_my_bookings',
				   'list_passes', 'get_pass_history', 'class_card', 'class_counts', 'command_center', 'pass_entries',
				   'pass_exhausted_on', 'json_integer', 'utc_text')
				   and has_function_privilege('gym_app', p.oid, 'execute')"""))
			.isEqualTo("get_class_options,get_pass_history,list_classes,list_my_bookings,list_passes");
		// 이 파일이 켠 SET 이 남아 있지 않다
		assertThat(count("""
				select count(*) from pg_auth_members m
				 where pg_get_userbyid(m.roleid) in ('gym_booking_read', 'gym_class_count') and (m.inherit_option or m.set_option)"""))
			.isZero();
	}

	@Test
	void otherCenterAndOtherMemberTargetsAreHidden() throws Exception {
		Gym gym = newGym("은닉");
		Gym other = newGym("은닉타센터");
		Member a = registered(gym);
		Member b = registered(gym);
		Member outsider = registered(other);
		UUID lesson = newClass(gym, Duration.ofDays(1), 1, 3);
		UUID otherLesson = newClass(other, Duration.ofDays(1), 3, null);
		UUID passA = newPass(gym, a, 3, null);
		UUID passB = newPass(gym, b, 3, null);
		UUID passOutsider = newPass(other, outsider, 3, null);
		UUID ba = bookOk(a, lesson, passA);
		UUID wb = waitOk(b, lesson, passB);

		// 등록되지 않은 센터의 회차·목록·권
		assertFailure(book(a.token(), otherLesson, passA, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(detail(a.token(), otherLesson), 403, "ACCESS_DENIED");
		assertFailure(classes(a.token(), other.center(), today()), 403, "ACCESS_DENIED");
		assertFailure(passes(a.token(), other.center()), 403, "ACCESS_DENIED");
		// 다른 회원의 권·예약·대기·이력
		assertFailure(book(b.token(), newClass(gym, Duration.ofDays(2), 3, null), passA, UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(book(outsider.token(), otherLesson, passA, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(cancelBooking(b.token(), ba, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(cancelWait(a.token(), wb, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(cancelBooking(outsider.token(), ba, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(history(b.token(), passA), 403, "ACCESS_DENIED");
		assertFailure(history(a.token(), passOutsider), 403, "ACCESS_DENIED");
		// 없는 대상도 같은 응답
		assertFailure(cancelBooking(a.token(), UUID.randomUUID(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(detail(a.token(), UUID.randomUUID()), 403, "ACCESS_DENIED");
		// 본인 대기를 23 으로, 본인 확정을 25 로 보내면 상태 오류
		assertFailure(cancelBooking(b.token(), wb, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(cancelWait(a.token(), ba, UUID.randomUUID()), 409, "STATE_CHANGED");
		// 다른 회원의 상세에는 그 회원의 예약·순번이 드러나지 않는다(인원만)
		var card = detail(newMemberRegistered(gym), lesson).data();
		assertThat(card.path("mine").isNull()).isTrue();
		assertThat(card.path("confirmedCount").asInt()).isEqualTo(1);
		assertThat(card.path("waitingCount").asInt()).isEqualTo(1);
		assertThat(card.toString()).doesNotContain(ba.toString()).doesNotContain(wb.toString());
		assertThat(bookingStatus(ba)).isEqualTo("confirmed");
		assertThat(bookingStatus(wb)).isEqualTo("waiting");
		assertInvariants(gym.center());
		assertInvariants(other.center());
	}

	private String newMemberRegistered(Gym gym) throws Exception {
		return registered(gym).token();
	}

}
