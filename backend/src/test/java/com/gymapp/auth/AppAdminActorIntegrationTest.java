package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** V21 처리자 기록과 잠금. V22부터 직원과 같은 call_command를 앱 접속 역할로 부른다. 외부 HTTP는 AppAdminCenterBusiness 시험이 본다. */
class AppAdminActorIntegrationTest extends HoldPassSupport {

	private final UUID account = UUID.randomUUID();
	private final UUID request = UUID.randomUUID();
	private final Map<String, Object> name = Map.of("name", "앱 처리");
	private Admin app;
	private UUID qualification;

	@BeforeEach
	void qualify() throws Exception {
		try (Connection db = deployConnection()) {
			exec(db, "insert into private.accounts(id,kind,login_id) values (?,'admin',?)", account,
					"test." + account.toString().substring(0, 20));
			exec(db, "insert into private.app_admins(account_id,granted_at) values (?,?)", account,
					odt(clock.base().minusSeconds(1)));
		}
		app = adminSession(account, null);
		qualification = currentQualification();
	}

	@AfterEach
	void removeQualification() throws Exception {
		try (Connection db = deployConnection()) {
			exec(db, "delete from private.app_admins where account_id=?", account);
		}
	}

	private UUID currentQualification() throws Exception {
		return UUID.fromString(text("select qualification_id from private.app_admins where account_id=?", account));
	}

	private static void actor(Connection db, Admin user) throws SQLException {
		exec(db, "select set_config('gym.actor_account_id',?,true),set_config('gym.actor_session_id',?,true)",
				user.accountId().toString(), user.sessionId().toString());
	}

	private UUID command(Admin user, UUID center, String op, UUID key, Map<String, ?> args) throws Exception {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			actor(db, user);
			exec(db, "set local role gym_app");
			try (var ps = db.prepareStatement("select private.call_command(?,?,?,?,?::jsonb)")) {
				ps.setObject(1, odt(clock.base()));
				ps.setString(2, op);
				ps.setObject(3, key);
				ps.setObject(4, center);
				ps.setString(5, objectMapper.writeValueAsString(args));
				try (var rs = ps.executeQuery()) {
					assertThat(rs.next()).isTrue();
					UUID ref = rs.getObject(1, UUID.class);
					db.commit();
					return ref;
				}
			}
		}
	}

	/** 앱 관리자 자격 판정만 실행 소유자로 부른다. */
	private void judge(Admin user, String op, UUID center) throws SQLException {
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			actor(db, user);
			exec(db, "set local role gym_command_exec");
			exec(db, "select private.app_business_actor(?,?,?)", odt(clock.base()), center, op);
		}
	}

	private static void fails(String state, ThrowingCallable work) {
		assertThatThrownBy(work).isInstanceOfSatisfying(SQLException.class,
				error -> assertThat(error.getSQLState()).as(error.getMessage()).isEqualTo(state));
	}

	private UUID type(UUID center) throws Exception {
		return command(app, center, "create_class_type", request, name);
	}

	private long actions() throws Exception {
		return count("select count(*) from private.center_actions where actor_account_id=?", account);
	}

	@Test
	void selectionNeedsNoHeadOrAffiliationAndOpensThePublicCommandAndX8() throws Exception {
		UUID first = provisionCenter("미발급");
		UUID other = provisionCenter("다른 지점");
		UUID type = type(first);
		assertThat(type(first)).isEqualTo(type);
		fails("GA006", () -> type(other));
		fails("GA006", () -> command(app, first, "create_class_type", request, Map.of("name", "다른 입력")));
		command(app, other, "create_class_type", UUID.randomUUID(), name);
		assertThat(actions()).isEqualTo(2);
		assertThat(count("""
			select count(*) from private.center_actions a join app.class_types k
			  on k.center_id=a.center_id and k.id=a.target_id
			where a.actor_kind='app_admin' and a.actor_account_id=? and a.actor_id=? and a.staff_id is null
			  and a.operation='create_class_type' and a.center_id in (?,?)""", account, qualification, first, other)).isEqualTo(2);
		assertThat(count("select count(*) from app.center_admins where center_id in (?,?)", first, other)).isZero();
		assertThat(count("select count(*) from private.admin_memberships where account_id=?", account)).isZero();
		assertThat(count("select count(*) from private.pending_commands where auth_user_id=?", account)).isZero();
		Reply replay = createClassType(app, first, "앱 처리", request);
		ok(replay);
		assertThat(replay.data().path("classTypeId").asString()).isEqualTo(type.toString());
		ok(listJoins(app, first));
		Reply mine = x8(app.token(), "create_class_type", request, first, name);
		ok(mine);
		assertThat(mine.data().path("state").asString()).isEqualTo("DONE");
		assertThat(mine.data().path("result").path("classTypeId").asString()).isEqualTo(type.toString());
		assertThat(actions()).isEqualTo(2);
		Admin head = newAdmin(first);
		Reply result = x8(head.token(), "create_class_type", request, first, name);
		ok(result);
		assertThat(result.data().path("state").asString())
			.isEqualTo("UNKNOWN");
		assertThat(newClassType(head, first, "직원 처리")).isNotNull();
		assertThat(count("""
			select count(*) from private.center_actions where actor_kind='admin' and actor_account_id=?
			  and actor_id=? and app_action_id is null and center_id=?""", head.accountId(), head.adminId(), first)).isOne();
	}

	@Test
	void actorComesOnlyFromTheNormalSessionAndAmbiguousOrOutOfScopeOperationsFailClosed() throws Exception {
		Gym gym = newGym("자격");
		UUID c = gym.center();
		fails("GA004", () -> type(UUID.randomUUID()));
		fails("GA002", () -> type(null));
		fails("GA004", () -> judge(app, "create_class_type", null));
		// 직원은 앱 관리자로 판정되지 않는다(공용 진입점에서는 직원 A로만 처리된다).
		fails("GA004", () -> judge(gym.admin(), "create_class_type", c));
		Admin mixed = new Admin(account, gym.admin().sessionId(), null, app.token());
		fails("GA001", () -> command(mixed, c, "create_class_type", request, name));
		fails("GA002", () -> command(app, c, "create_class_type", request, Map.of("name", "시험", "actor_id", qualification)));
		// V22에서 연 다섯 업무와 V29의 출석, V31의 수업 변경, V32의 대신 홀딩 신청, V33의 공지, V34의 설정과 템플릿, V38의 공지 수정·삭제는 필수 입력이 없으면 입력 오류다. 열지 않은 동작은 접수와 자격 판정 모두 거절한다.
		for (String op : List.of("admin_cancel_booking", "revoke_pass", "admin_disconnect", "change_pass_end",
				"adjust_uses", "set_attendance", "update_class", "change_capacity", "cancel_class",
				"admin_create_hold", "publish_announcement", "update_center_settings", "create_class_template",
				"update_class_template", "delete_class_template", "update_announcement", "delete_announcement")) {
			fails("GA002", () -> command(app, c, op, request, Map.of()));
		}
		for (String op : List.of("reset_coach", "unknown")) {
			fails("GA002", () -> command(app, c, op, request, Map.of()));
			fails("GA004", () -> judge(app, op, c));
		}
		try (Connection db = deployConnection()) {
			exec(db, "update private.auth_sessions set initial_only=true where id=?", app.sessionId());
			fails("GA004", () -> type(c));
			exec(db, "update private.auth_sessions set initial_only=false,last_active_at=? where id=?",
					odt(clock.base().minus(Duration.ofHours(1))), app.sessionId());
			fails("GA001", () -> type(c));
			app = adminSession(account, null);
			exec(db, "insert into private.admin_memberships(account_id,center_id,role) values (?,?,'coach')", account, c);
			fails("GA004", () -> type(c));
		}
		assertThat(actions()).isZero();
	}

	@Test
	void decisionsShareAnActorWithTheLinkAndDeletingARejectionClearsOnlyTheShortLivedReference() throws Exception {
		Gym gym = newGym("결정");
		UUID c = gym.center();
		String user = newMemberToken();
		UUID j = join(user, c);
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("join_request_id", j);
		args.put("review", candidates(gym.admin(), c, j).data().path("review").asString());
		args.put("mode", "new");
		args.put("confirmed", true);
		args.put("center_member_id", null);
		args.put("previous_snapshot_id", null);
		fails("GA005", () -> command(app, provisionCenter("별도"), "approve_join", request, args));
		assertThat(command(app, c, "approve_join", request, args)).isEqualTo(j);
		assertThat(command(app, c, "approve_join", request, args)).isEqualTo(j);
		Reply link = approvedLink(gym.admin(), c, j);
		ok(link);
		Reply sameLink = approvedLink(app, c, j);
		ok(sameLink);
		assertThat(sameLink.data()).isEqualTo(link.data());
		assertThat(count("""
			select count(*) from app.join_requests j join app.membership_links l on l.request_id=j.id
			  join private.center_actions a on a.id=j.app_action_id and a.id=l.app_action_id
			where j.id=? and j.status='approved' and j.admin_id is null and l.admin_id is null
			  and a.center_id=? and a.actor_account_id=? and a.actor_id=? and a.target_id=j.id
			""", j, c, account, qualification)).isOne();
		String applicant = newMemberToken();
		UUID denied = join(applicant, c);
		Map<String, UUID> reject = Map.of("join_request_id", denied);
		assertThat(command(app, c, "reject_join", request, reject)).isEqualTo(denied);
		ok(deleteRejected(applicant, c, denied, UUID.randomUUID()));
		assertThat(command(app, c, "reject_join", request, reject)).isNull();
		assertThat(count("select count(*) from private.center_actions where target_id=? and actor_id=?", denied,
				qualification)).isOne();
		assertThat(count("select count(*) from app.command_results where actor_id=? and result_ref is null",
				qualification)).isOne();
		assertThat(actions()).isEqualTo(2);
	}

	private Map<String, Object> issue(UUID m, UUID k) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("center_member_id", m);
		args.put("class_type_ids", List.of(k));
		args.put("kind", "count");
		args.put("name", "시험권");
		args.put("total_uses", 4);
		args.put("cancel_limit", null);
		args.put("hold_days_limit", 4);
		args.put("hold_count_limit", 1);
		args.put("starts_on", today().toString());
		args.put("ends_on", today().plusDays(30).toString());
		return args;
	}

	@Test
	void passHoldProxyAndWaitKeepMemberAndAutomationSeparate() throws Exception {
		Gym gym = newGym("원장");
		UUID c = gym.center();
		Member member = registered(gym);
		UUID m = member.centerMemberId();
		Gym other = newGym("두 번째");
		fails("GA004", () -> command(app, c, "issue_pass", request, issue(m, other.classType())));
		fails("GA004", () -> command(app, other.center(), "issue_pass", request, issue(m, other.classType())));
		UUID p = command(app, c, "issue_pass", request, issue(m, gym.classType()));
		assertThat(count("""
			select count(*) from app.passes p join app.pass_ledger g on g.pass_id=p.id and g.kind='issue'
			where p.id=? and p.issued_by is null and g.admin_id is null and p.app_action_id=g.app_action_id
			  and g.actor_kind='app_admin'""", p)).isOne();
		UUID h = holdOk(member, p, today().plusDays(8), today().plusDays(9));
		command(app, c, "admin_cancel_hold", request, Map.of("hold_id", h));
		assertThat(count("""
			select count(*) from app.pass_holds h join app.pass_ledger g on g.hold_id=h.id and g.kind='hold_cancel'
			where h.id=? and h.ended_by='app_admin' and h.app_action_id=g.app_action_id and g.actor_kind=h.ended_by
			""", h)).isOne();
		assertThat(count("select count(*) from app.pass_ledger where hold_id=? and actor_kind='member' "
				+ "and app_action_id is null and admin_id is null", h)).isOne();
		var start = clock.base().plus(Duration.ofDays(2));
		UUID lesson = command(app, c, "create_class", request, Map.of(
				"class_type_id", gym.classType(), "title", "수업", "description", "시험", "instructor_name", "강사",
				"starts_at", start.toString(), "ends_at", start.plusSeconds(3000).toString(), "capacity", 1,
				"wait_capacity", 3, "is_visible", true));
		UUID b = command(app, c, "admin_book", request, Map.of("center_member_id", m, "class_id", lesson, "pass_id", p));
		assertThat(count("""
			select count(*) from app.booking_events e join app.pass_ledger g on g.booking_id=e.booking_id
			where e.booking_id=? and e.actor_kind='app_admin' and e.app_action_id=g.app_action_id
			  and g.actor_kind=e.actor_kind and g.kind='debit'""", b)).isOne();
		Member waiting = registered(gym);
		UUID otherPass = newPass(gym, waiting, 5, null);
		UUID w = waitOk(waiting, lesson, otherPass);
		command(app, c, "admin_cancel_wait", request, Map.of("booking_id", w));
		assertThat(count("select count(*) from app.booking_events where booking_id=? and actor_kind='app_admin' "
				+ "and app_action_id is not null and event_kind='cancel'", w)).isOne();
		UUID promoted = waitOk(waiting, lesson, otherPass);
		ok(cancelBooking(member.token(), b, UUID.randomUUID()));
		assertThat(count("select count(*) from app.booking_events where booking_id=? and actor_kind='system' "
				+ "and app_action_id is null and event_kind='promote'", promoted)).isOne();
		assertThat(actions()).isEqualTo(5);
		assertThat(remaining(p)).isEqualTo(4);
		assertThat(notifications(c, "booked")).isOne();
		assertThat(notifications(c, "promoted")).isOne();
	}

	@Test
	void revokeDuringRequestLockWaitRejectsReplayAndRegrantNeverAdoptsOldHistory() throws Exception {
		UUID c = provisionCenter("자격 교체");
		UUID old = type(c);
		try (var pool = Executors.newVirtualThreadPerTaskExecutor(); Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select private.lock_request_key('app_admin',?,'create_class_type',?)", qualification, request);
			var replay = pool.submit(() -> type(c));
			awaitLockWaiters(1);
			exec(db, "update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
			db.commit();
			assertThatThrownBy(() -> replay.get(5, TimeUnit.SECONDS)).hasRootCauseInstanceOf(SQLException.class)
				.rootCause().extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("GA001");
			exec(db, "update private.app_admins set revoked_at=null where account_id=?", account);
			db.commit();
		}
		fails("GA001", () -> type(c));
		app = adminSession(account, null);
		UUID fresh = currentQualification();
		assertThat(fresh).isNotEqualTo(qualification);
		UUID second = type(c);
		assertThat(second).isNotEqualTo(old);
		assertThat(count("""
			select count(*) from private.center_actions a join app.command_results r
			  on r.actor_kind=a.actor_kind and r.actor_id=a.actor_id and r.operation=a.operation and r.result_ref=a.target_id
			where r.request_id=? and a.actor_account_id=? and (a.actor_id,a.target_id) in ((?,?),(?,?))
			""", request, account, qualification, old, fresh, second)).isEqualTo(2);
	}

	@Test
	void commandHoldsAccountAndSessionUntilCommitAndRechecksAfterCenterWait() throws Exception {
		UUID c = provisionCenter("센터 잠금");
		try (var pool = Executors.newVirtualThreadPerTaskExecutor(); Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			var creating = pool.submit(() -> type(c));
			awaitLockWaiters(1);
			var revocation = pool.submit(() -> {
				try (Connection other = deployConnection()) {
					exec(other, "update private.app_admins set revoked_at=? where account_id=?", odt(clock.base()), account);
				}
				return true;
			});
			awaitLockWaiters(2);
			db.commit();
			assertThat(creating.get(5, TimeUnit.SECONDS)).isNotNull();
			assertThat(revocation.get(5, TimeUnit.SECONDS)).isTrue();
			assertThat(actions()).isOne();
			fails("GA001", () -> type(c));
		}
	}

	@Test
	void logoutBeforeSessionLockCancelsTheCommandEvenWithAnUnchangedQualification() throws Exception {
		UUID c = provisionCenter("세션 종료");
		try (var pool = Executors.newVirtualThreadPerTaskExecutor(); Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from private.auth_sessions where id=? for update", app.sessionId());
			var creating = pool.submit(() -> type(c));
			awaitLockWaiters(1);
			exec(db, "delete from private.auth_sessions where id=?", app.sessionId());
			db.commit();
			assertThatThrownBy(() -> creating.get(5, TimeUnit.SECONDS)).hasRootCauseInstanceOf(SQLException.class)
				.rootCause().extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("GA001");
		}
		assertThat(actions()).isZero();
		assertThat(currentQualification()).isEqualTo(qualification);
	}

	@Test
	void lateAmbiguityAtCenterLockAbortsAllEffects() throws Exception {
		UUID c = provisionCenter("재검사");
		try (var pool = Executors.newVirtualThreadPerTaskExecutor(); Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, "select id from app.centers where id=? for no key update", c);
			var creating = pool.submit(() -> type(c));
			awaitLockWaiters(1);
			exec(db, "insert into private.admin_memberships(account_id,center_id,role) values (?,?,'coach')", account, c);
			db.commit();
			assertThatThrownBy(() -> creating.get(5, TimeUnit.SECONDS)).hasRootCauseInstanceOf(SQLException.class)
				.rootCause().extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("GA004");
		}
		assertThat(actions()).isZero();
		assertThat(count("select count(*) from app.class_types where center_id=?", c)).isZero();
		assertThat(count("select count(*) from private.pending_commands where auth_user_id=?", account)).isZero();
		assertThat(count("select count(*) from app.command_results where actor_id=?", qualification)).isZero();
	}

	@Test
	void referencesRequireExactlyOneActorAndTheSameCenterOperationAndTarget() throws Exception {
		Gym gym = newGym("처리자 제약");
		Member user = registered(gym);
		UUID c = gym.center();
		UUID issued = command(app, c, "issue_pass", request, issue(user.centerMemberId(), gym.classType()));
		UUID staff = gym.admin().adminId();
		UUID foreign = provisionCenter("다른 센터");
		type(foreign);
		UUID wrong = UUID.fromString(text("select id from private.center_actions where center_id=?", foreign));
		try (Connection db = deployConnection()) {
			fails("23514", () -> exec(db, "update app.passes set issued_by=? where id=?", staff, issued));
			fails("23514", () -> exec(db, "update app.passes set app_action_id=null where id=?", issued));
			fails("23503", () -> exec(db, "update app.pass_ledger set actor_kind='admin',admin_id=?,app_action_id=null "
					+ "where pass_id=? and kind='issue'", staff, issued));
			fails("23503", () -> exec(db, "update app.membership_links set admin_id=null,app_action_id=? where center_member_id=?",
					wrong, user.centerMemberId()));
			UUID rejected = join(newMemberToken(), c);
			fails("23514", () -> exec(db, "update app.join_requests set app_action_id=? where id=?", wrong, rejected));
			fails("23503", () -> exec(db, "update app.join_requests set app_action_id=?,status='rejected',resolved_at=now() "
					+ "where id=?", wrong, rejected));
			fails("23503", () -> exec(db, "update app.join_requests set app_action_id=(select app_action_id from app.passes "
					+ "where id=?),status='rejected',resolved_at=now() where id=?", issued, rejected));
			UUID lesson = newClass(gym, Duration.ofDays(2), 1, 1);
			UUID b = bookOk(user, lesson, issued);
			fails("23514", () -> exec(db, "update app.bookings set attendance='present',checked_at=now() where id=?", b));
			fails("23503", () -> exec(db, "update app.bookings set attendance='present',checked_at=now(),app_action_id=? "
					+ "where id=?", wrong, b));
			fails("23514", () -> exec(db, "update app.booking_events set app_action_id=? where booking_id=?", wrong, b));
			fails("23514", () -> exec(db, "update app.pass_ledger set app_action_id=? where booking_id=?", wrong, b));
			UUID h = holdOk(user, issued, today().plusDays(5), today().plusDays(6));
			fails("23514", () -> exec(db, "update app.pass_holds set app_action_id=? where id=?", wrong, h));
		}
	}

	@Test
	void attendanceRequiresAnEventForTheSameBookingAndValue() throws Exception {
		Gym gym = newGym("출석 제약");
		Member user = registered(gym);
		UUID lesson = newClass(gym, Duration.ofDays(1), 2, 1);
		UUID booking = bookOk(user, lesson, newPass(gym, user, 2, null));
		// 53을 거치지 않고 표의 제약만 검사한 뒤 전체를 되돌린다.
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			exec(db, """
				insert into private.center_actions(id,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,occurred_at)
				values(?,?,?,'app_admin',?,'set_attendance',?,now())""", request, gym.center(), account, qualification, booking);
			exec(db, "update app.bookings set attendance='present',checked_at=now(),app_action_id=? where id=?",
					request, booking);
			var beforeEvent = db.setSavepoint();
			fails("23503", () -> exec(db, "set constraints all immediate"));
			db.rollback(beforeEvent);
			exec(db, """
				insert into app.booking_events(center_id,center_member_id,booking_id,event_no,event_kind,from_status,
				  to_status,old_pass_id,new_attendance,actor_kind,app_action_id)
				select center_id,center_member_id,id,2,'attendance','confirmed','confirmed',pass_id,'present','app_admin',?
				from app.bookings where id=?""", request, booking);
			exec(db, "set constraints all immediate");
			fails("23503", () -> exec(db, "update app.bookings set attendance='absent' where id=?", booking));
			db.rollback();
		}
		assertThat(actions()).isZero();
	}

	@Test
	void onlyInternalOwnersHaveAccessAndTheAcceptancePolicyChecksTheCurrentQualification() throws Exception {
		UUID c = provisionCenter("권한 검사");
		assertThat(count("""
			select count(*) from pg_proc where pronamespace in ('core'::regnamespace,'private'::regnamespace)
			  and proname in ('app_business_actor','lock_app_business_actor','app_action','center_actor',
			    'app_business_reader','app_arguments','keep_change')
			  and not has_function_privilege('gym_app',oid,'EXECUTE') and not has_function_privilege('public',oid,'EXECUTE')
			  and proconfig @> array['search_path=""']""")).isEqualTo(7);
		assertThat(count("select count(*) from pg_proc where proname in ('call_app_command','accept_app_command')")).isZero();
		assertThat(count("""
			select count(*) from information_schema.column_privileges where table_schema='private'
			  and table_name='center_actions' and grantee<>'gym_deploy'
			  and (grantee not in ('gym_command_exec','gym_auth') or privilege_type<>'INSERT')
			  and (grantee<>'gym_command_exec' or privilege_type<>'SELECT' or column_name not in ('center_id','operation','target_id'))
			  and (grantee<>'gym_activity_read' or privilege_type<>'SELECT' or column_name in ('reason','before_value','after_value'))
			  and (grantee<>'gym_activity_detail' or privilege_type<>'SELECT')""")).isZero();
		assertThat(count("""
			select count(*) from pg_constraint where confrelid='private.center_actions'::regclass
			  and contype='f' and convalidated and array_length(conkey,1)=4""")).isEqualTo(8);
		try (Connection db = deployConnection()) {
			db.setAutoCommit(false);
			actor(db, app);
			exec(db, "set local role gym_command_accept");
			fails("42501", () -> exec(db, """
				insert into private.pending_commands(id,received_at,center_id,actor_kind,actor_id,auth_user_id,
				  session_id,operation,request_id,arguments)
				values(gen_random_uuid(),?,?,'app_admin',gen_random_uuid(),?,?,'create_class_type',?,'{}')
				""", odt(clock.base()), c, account, app.sessionId(), request));
			db.rollback();
		}
	}
}
