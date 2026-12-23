package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;

import tools.jackson.databind.JsonNode;

/** V25 센터 정지·복구 시험의 공통 도우미. 정지·복구와 업무는 실제 HTTP로 부르고 결과는 배포 계정으로 대조한다. */
abstract class CenterSuspensionSupport extends HoldPassSupport {

	static final String CENTERS = "/api/v1/admin/platform/centers";

	static final String SUSPEND = "suspend_center";

	static final String RESUME = "resume_center";

	static final String WHY = "임대 사유로 잠시 닫음";

	private UUID appAccount;

	Admin app;

	@BeforeEach
	void grantAppAdmin() throws Exception {
		appAccount = UUID.randomUUID();
		sql("insert into private.accounts(id,kind,login_id) values (?,'admin',?)", appAccount,
				"app." + appAccount.toString().substring(0, 20));
		sql("insert into private.app_admins(account_id,granted_at) values (?,?)", appAccount, odt(clock.base().minusSeconds(1)));
		app = adminSession(appAccount, null);
	}

	@AfterEach
	void removeAppAdmin() throws Exception {
		sql("delete from private.app_admins where account_id=?", appAccount);
	}

	static void sql(String text, Object... params) throws SQLException {
		try (Connection db = deployConnection()) {
			exec(db, text, params);
		}
	}

	static JsonNode data(Reply reply) {
		ok(reply);
		return reply.data();
	}

	static Map<String, Object> map(Object... pairs) {
		Map<String, Object> out = new LinkedHashMap<>();
		for (int i = 0; i < pairs.length; i += 2) {
			out.put((String) pairs[i], pairs[i + 1]);
		}
		return out;
	}

	static void closed(Reply reply) {
		assertFailure(reply, 409, "STATE_CHANGED");
	}

	static void denied(Reply reply) {
		assertFailure(reply, 403, "ACCESS_DENIED");
	}

	/** 시계를 옮기고 앱 관리자 세션도 새로 연다. */
	void moveTo(java.time.Instant at) throws Exception {
		clock.advance(Duration.between(clock.base(), at));
		app = adminSession(appAccount, null);
	}

	static Map<String, Object> state(int version) {
		return map("expectedStatusVersion", version, "reason", WHY);
	}

	Reply change(String token, UUID c, String op, Map<String, Object> input, UUID r) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>(input);
		body.put("requestId", r);
		return post(CENTERS + "/" + c + (op.equals(SUSPEND) ? "/suspend" : "/resume"), token, body);
	}

	Reply suspend(UUID c, int version) throws Exception {
		return change(app.token(), c, SUSPEND, state(version), UUID.randomUUID());
	}

	Reply resume(UUID c, int version) throws Exception {
		return change(app.token(), c, RESUME, state(version), UUID.randomUUID());
	}

	static String stateOf(UUID c) throws Exception {
		return text("select status||':'||status_version from app.centers where id=?", c);
	}

	/** first가 잠금 줄에 선 것을 확인한 뒤 second를 세우고 놓아 준다. */
	List<Reply> inOrder(UUID c, Call first, Call second) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			Pending a = start(first);
			awaitLockWaiters(1);
			Pending b = start(second);
			awaitLockWaiters(2);
			db.commit();
			return List.of(a.get(), b.get());
		}
	}

	/** 직원 업무의 HTTP 요청. input은 X8에 그대로 보내는 원 입력(경로 ID 포함)이다. */
	Reply business(Admin actor, UUID c, String op, Map<String, Object> input, UUID r) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>(input);
		body.put("requestId", r);
		String path = adminBase(c) + switch (op) {
			case "approve_join" -> "/join-requests/" + body.remove("joinRequestId") + "/approve";
			case "reject_join" -> "/join-requests/" + body.remove("joinRequestId") + "/reject";
			case "admin_disconnect" -> "/members/" + body.remove("centerMemberId") + "/disconnect";
			case "create_class_type" -> "/class-types";
			case "create_class" -> "/classes";
			case "update_class" -> "/classes/" + body.remove("classId");
			case "change_capacity" -> "/classes/" + body.remove("classId") + "/capacity";
			case "cancel_class" -> "/classes/" + body.remove("classId") + "/cancel";
			case "issue_pass" -> "/passes";
			case "revoke_pass" -> "/passes/" + body.remove("passId") + "/revoke";
			case "change_pass_end" -> "/passes/" + body.remove("passId") + "/end-date";
			case "adjust_uses" -> "/passes/" + body.remove("passId") + "/use-adjustments";
			case "admin_create_hold" -> "/passes/" + body.remove("passId") + "/holds";
			case "admin_cancel_hold" -> "/holds/" + body.remove("holdId") + "/cancel";
			case "admin_book" -> "/bookings";
			case "admin_cancel_booking" -> "/bookings/" + body.remove("bookingId") + "/cancel";
			case "admin_cancel_wait" -> "/waitlist/" + body.remove("bookingId") + "/cancel";
			case "set_attendance" -> "/bookings/" + body.remove("bookingId") + "/attendance";
			case "publish_announcement" -> "/announcements";
			case "update_announcement" -> "/announcements/" + body.remove("announcementId");
			case "delete_announcement" -> "/announcements/" + body.remove("announcementId") + "/delete";
			case "update_center_settings" -> "/settings";
			case "create_class_template" -> "/class-templates";
			case "update_class_template" -> "/class-templates/" + body.remove("classTemplateId");
			case "delete_class_template" -> "/class-templates/" + body.remove("classTemplateId") + "/delete";
			case "issue_coach" -> "/coaches";
			case "replace_coach_permissions" -> "/coaches/" + body.remove("accountId") + "/permissions";
			case "reset_coach" -> "/coaches/" + body.remove("accountId") + "/reset";
			case "deactivate_coach" -> "/coaches/" + body.remove("accountId") + "/deactivate";
			case "reactivate_coach" -> "/coaches/" + body.remove("accountId") + "/reactivate";
			default -> throw new IllegalArgumentException(op);
		};
		boolean put = op.equals("change_pass_end") || op.equals("replace_coach_permissions") || op.equals("set_attendance")
				|| op.equals("change_capacity") || op.equals("update_center_settings") || op.equals("update_class_template")
				|| op.equals("update_announcement");
		return call(put ? "PUT" : op.equals("update_class") ? "PATCH" : "POST", path, actor.token(), body);
	}

	/** TM2의 아홉 값. TM3은 여기에 classTemplateId를 더한다. */
	static Map<String, Object> template(UUID classType, Object name) {
		return map("name", name, "classTypeId", classType, "title", "저녁 필라테스", "description", "준비물 없음", "instructorName", "김강사",
				"durationMinutes", 50, "capacity", 8, "waitCapacity", 3, "isVisible", true);
	}

	UUID templateOk(Admin actor, UUID c, UUID classType, String name) throws Exception {
		return UUID.fromString(data(business(actor, c, "create_class_template", template(classType, name), UUID.randomUUID()))
			.path("classTemplateId").asString());
	}

	Admin coach(UUID c, String... permissions) throws Exception {
		UUID u = UUID.randomUUID();
		UUID a = UUID.randomUUID();
		try (Connection db = deployConnection()) {
			exec(db, "insert into private.accounts(id,kind,login_id) values (?,'admin',?)", u,
					"coach." + u.toString().substring(0, 20));
			exec(db, "insert into private.admin_memberships(account_id,center_id,role,permissions) "
					+ "values (?,?,'coach',?::text[])", u, c, db.createArrayOf("text", permissions));
		}
		grantAdmin(c, u, a);
		return adminSession(u, a);
	}

	/** 앱 관리자의 51 입력. 38·X5의 대조값을 읽어 만든다. */
	Map<String, Object> cancelInput(UUID c, UUID m, UUID b) throws Exception {
		JsonNode row = find(data(call("GET", adminBase(c) + "/members/" + m, app.token(), null)).path("bookings"),
				"bookingId", b);
		return map("bookingId", b, "cancelReview", row.path("cancelReview").asString(), "warningConfirmed",
				row.path("warningRequired").asBoolean(), "note", WHY);
	}

	Reply leave(String token, UUID c, UUID r) throws Exception {
		return post("/api/v1/centers/" + c + "/disconnect", token, Map.of("requestId", r));
	}

	Reply leavePreview(String token, UUID c) throws Exception {
		return call("GET", "/api/v1/centers/" + c + "/disconnect-preview", token, null);
	}

	Reply withdrawNow(String token) throws Exception {
		ok(passwordCheck(token, PASSWORD));
		return withdraw(token);
	}

	/** 자리 하나가 찬 수업과 대기 두 명. n이 확정, w1·w2가 대기 순서대로다. */
	record Line(Gym gym, UUID lesson, Member n, UUID pass, UUID booking, Member w1, UUID p1, UUID b1, Member w2, UUID p2,
			UUID b2) {
	}

	Line line(String name, java.time.Instant start) throws Exception {
		return line(newGym(name), newMemberToken(), start);
	}

	Line line(Gym gym, String token, java.time.Instant start) throws Exception {
		UUID lesson = newClassAt(gym, start, start.plus(Duration.ofMinutes(50)), 1, null, true);
		Member n = registered(gym, token);
		UUID pass = holdPass(gym, n);
		UUID booking = bookOk(n, lesson, pass);
		Member w1 = registered(gym);
		Member w2 = registered(gym);
		UUID p1 = newPass(gym, w1, 3, null);
		UUID p2 = newPass(gym, w2, 3, null);
		return new Line(gym, lesson, n, pass, booking, w1, p1, waitOk(w1, lesson, p1), w2, p2, waitOk(w2, lesson, p2));
	}

	/** 대기 순서 그대로, 차감·승격 알림·자동 확정 0건. */
	static void assertStillWaiting(Line v) throws Exception {
		assertThat(text("select string_agg(id::text,',' order by wait_no) from app.bookings where class_id=? and status='waiting'",
				v.lesson())).isEqualTo(v.b1() + "," + v.b2());
		assertThat(remaining(v.p1())).isEqualTo(3);
		assertThat(remaining(v.p2())).isEqualTo(3);
		assertThat(ledger(v.b1(), "debit") + ledger(v.b2(), "debit")).isZero();
		assertThat(notifications(v.gym().center(), "promoted")).isZero();
		assertThat(count("select count(*) from app.bookings where center_id=? and confirmed_via='automatic'", v.gym().center()))
			.isZero();
	}

	/** 첫 대기만 한 번 확정된 상태. */
	static void assertFirstPromotedOnce(Line v) throws Exception {
		assertThat(bookingStatus(v.b1())).isEqualTo("confirmed");
		assertThat(bookingStatus(v.b2())).isEqualTo("waiting");
		assertThat(remaining(v.p1())).isEqualTo(2);
		assertThat(remaining(v.p2())).isEqualTo(3);
		assertThat(ledger(v.b1(), "debit")).isOne();
		assertThat(notifications(v.gym().center(), "promoted")).isOne();
		assertThat(count("select count(*) from app.booking_events where booking_id=? and event_kind='promote'", v.b1())).isOne();
	}

	/** 세션 활동 시각과 앱 관리자의 활동 기록(V36은 거절과 조회도 남긴다)을 뺀 app·private의 모든 행. 거절이 아무 효과도 남기지 않았는지 본다. */
	static String everything() throws Exception {
		try (Connection db = deployConnection(); Statement s = db.createStatement()) {
			StringBuilder union = new StringBuilder();
			try (ResultSet rs = s.executeQuery("""
					select format('select %L||to_jsonb(x)::text v from %s x',c.oid::regclass||':',c.oid::regclass) from pg_class c
					where c.relkind='r' and c.relnamespace in ('app'::regnamespace,'private'::regnamespace)
					  and c.relname not in ('auth_sessions','shedlock','app_admin_activities') order by c.oid""")) {
				while (rs.next()) {
					union.append(union.isEmpty() ? "" : " union all ").append(rs.getString(1));
				}
			}
			try (ResultSet rs = s.executeQuery("select md5(string_agg(v,'|' order by v))||':'||count(*) from (" + union + ") z")) {
				rs.next();
				return rs.getString(1);
			}
		}
	}

	static final List<String> ALL_PERMISSIONS = List.of("schedule_read", "roster_read", "attendance_write", "notice_read",
			"member_read", "application_manage", "pass_read", "pass_manage", "class_manage", "booking_manage", "notice_manage",
			"history_read");

}
