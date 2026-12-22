package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V4 센터 선택·신청(07 4장 05~10)과 관리자 신청 처리(07 7장 X3·35·36·37·X4)의 정상·거절 흐름, 요청 키 멱등,
 * 권한(IDOR)·탈퇴 정리·복원 승인을 HTTP 로 확인한다.
 */
class CenterFlowIntegrationTest extends CenterIntegrationTestSupport {

	@Test
	void joinRequestApprovalCreatesCenterMemberLinkAndNotification() throws Exception {
		String name = "가람짐-" + UUID.randomUUID();
		UUID center = provisionCenter(name);
		Admin admin = newAdmin(center);
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		String token = signup.path("accessToken").asString();
		UUID member = UUID.fromString(signup.path("memberId").asString());

		// 05: 부분 일치(대소문자 무시)·07 의 camelCase, 처음은 none
		Reply found = search(token, name.substring(0, 6));
		assertThat(found.status()).as(found.body().toString()).isEqualTo(200);
		assertThat(found.data()).anySatisfy(item -> {
			assertThat(item.path("centerId").asString()).isEqualTo(center.toString());
			assertThat(item.path("openingHours").asString()).isEqualTo("06:00-22:00");
			assertThat(item.path("status").asString()).isEqualTo("none");
		});

		// 06 신청 → pending. 같은 R 재전송은 같은 J, 다른 R 은 STATE_CHANGED(대기 중)
		UUID r1 = UUID.randomUUID();
		Reply first = requestJoin(token, center, r1);
		assertThat(first.status()).as(first.body().toString()).isEqualTo(200);
		UUID joinId = UUID.fromString(first.data().path("joinRequestId").asString());
		assertThat(requestJoin(token, center, r1).data().path("joinRequestId").asString()).isEqualTo(joinId.toString());
		assertFailure(requestJoin(token, center, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(statusOf(token, center)).isEqualTo("pending");
		assertThat(count("select count(*) from app.center_consents where request_id = ? and subject_id = ? and term_id = ?",
				joinId, member, TERM_CENTER_SHARE)).isEqualTo(1);
		JsonNode mine = myCenters(token).data();
		assertThat(mine.path("active").size()).isZero();
		assertThat(mine.path("requests").get(0).path("joinRequestId").asString()).isEqualTo(joinId.toString());
		assertThat(mine.path("requests").get(0).path("status").asString()).isEqualTo("pending");
		assertThat(mine.path("today").asString()).matches("\\d{4}-\\d{2}-\\d{2}");

		// X3: pending 만, 동의 여부·현재 프로필·불투명 버전
		Reply list = listJoins(admin, center);
		assertThat(list.status()).as(list.body().toString()).isEqualTo(200);
		assertThat(list.data().size()).isEqualTo(1);
		JsonNode row = list.data().get(0);
		assertThat(row.path("joinRequestId").asString()).isEqualTo(joinId.toString());
		assertThat(row.path("consented").asBoolean()).isTrue();
		assertThat(row.path("name").asString()).isEqualTo(PROFILE_NAME);
		assertThat(row.path("birthDate").asString()).isEqualTo(PROFILE_BIRTH);
		assertThat(row.path("phone").asString()).isEqualTo(normalized(phone));

		// 35: 같은 계정의 끊긴 M 도 같은 번호의 탈퇴 사본도 없으니 new
		JsonNode review = candidates(admin, center, joinId).data();
		assertThat(review.path("mode").asString()).isEqualTo("new");
		assertThat(review.path("candidates").size()).isZero();
		assertThat(review.path("profileVersion").asString()).isEqualTo(row.path("profileVersion").asString());

		// 36: 검토값이 다르면 STATE_CHANGED, new 에 M 을 주면 INVALID_INPUT, confirmed=false 도 INVALID_INPUT
		assertFailure(approve(admin, center, joinId, "new", "stale", null, null, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(approve(admin, center, joinId, "new", review.path("review").asString(), UUID.randomUUID(),
				UUID.randomUUID(), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertFailure(post("/api/v1/admin/centers/" + center + "/join-requests/" + joinId + "/approve", admin.token(),
				java.util.Map.of("mode", "new", "review", review.path("review").asString(), "confirmed", false,
						"requestId", UUID.randomUUID().toString())), 400, "INVALID_INPUT");
		UUID ra = UUID.randomUUID();
		Reply approved = approve(admin, center, joinId, "new", review.path("review").asString(), null, null, ra);
		assertThat(approved.status()).as(approved.body().toString()).isEqualTo(200);
		assertThat(approved.data().path("joinRequestId").asString()).isEqualTo(joinId.toString());
		// 같은 R·입력 재전송은 같은 결과, 같은 R 의 다른 입력은 REQUEST_CONFLICT
		assertThat(approve(admin, center, joinId, "new", review.path("review").asString(), null, null, ra).status())
			.isEqualTo(200);
		assertFailure(approve(admin, center, joinId, "new", "other", null, null, ra), 409, "REQUEST_CONFLICT");
		// 결정 뒤 신청 프로필 접근은 닫힌다
		assertThat(listJoins(admin, center).data().size()).isZero();
		assertFailure(candidates(admin, center, joinId), 403, "ACCESS_DENIED");

		// X4: 결정 관리자의 승인 이력으로 M
		Reply link = approvedLink(admin, center, joinId);
		assertThat(link.status()).as(link.body().toString()).isEqualTo(200);
		UUID centerMember = UUID.fromString(link.data().path("centerMemberId").asString());
		assertThat(text("select status || ':' || sort_order || ':' || member_id from app.center_members where id = ?",
				centerMember)).isEqualTo("active:1:" + member);
		assertThat(text("select mode || ':' || (previous_snapshot_id is null) from app.membership_links where request_id = ?",
				joinId)).isEqualTo("new:true");
		assertThat(text("select title || '|' || body || '|' || registration_result from app.notifications "
				+ "where member_id = ? and event_key = ?", member, "registration:" + joinId))
			.isEqualTo("등록 승인|" + name + " 등록이 승인됐어요.|approved");
		assertThat(statusOf(token, center)).isEqualTo("active");
		mine = myCenters(token).data();
		assertThat(mine.path("active").get(0).path("centerId").asString()).isEqualTo(center.toString());
		assertThat(mine.path("requests").size()).isZero();
		assertThat(mine.path("globalUnread").asBoolean()).isTrue();

		// 등록 중에는 새 신청을 받지 않는다. 신청할 때 받은 R 의 재전송은 여전히 같은 J
		assertFailure(requestJoin(token, center, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(requestJoin(token, center, r1).data().path("joinRequestId").asString()).isEqualTo(joinId.toString());
		// 거래 안 문맥 행은 커밋 뒤 남지 않는다
		assertThat(count("select count(*) from private.pending_commands")).isZero();
	}

	@Test
	void rejectionShowsCardUntilDeletedOrReplacedByNewRequest() throws Exception {
		String name = "거절짐-" + UUID.randomUUID();
		UUID center = provisionCenter(name);
		Admin admin = newAdmin(center);
		JsonNode signup = registerMember(newPhone(), PASSWORD);
		String token = signup.path("accessToken").asString();
		UUID member = UUID.fromString(signup.path("memberId").asString());

		UUID j1 = join(token, center);
		UUID rr = UUID.randomUUID();
		assertThat(reject(admin, center, j1, rr).status()).isEqualTo(200);
		assertThat(reject(admin, center, j1, rr).status()).isEqualTo(200);
		assertFailure(reject(admin, center, j1, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(candidates(admin, center, j1), 403, "ACCESS_DENIED");
		assertThat(text("select title || '|' || body from app.notifications where member_id = ? and event_key = ?", member,
				"registration:" + j1)).isEqualTo("등록 거절|" + name + " 등록이 거절됐어요.");
		assertThat(statusOf(token, center)).isEqualTo("rejected");
		assertThat(myCenters(token).data().path("requests").get(0).path("status").asString()).isEqualTo("rejected");
		// 거절된 신청은 취소할 수 없다(STATE_CHANGED)
		assertFailure(cancelJoin(token, center, j1, UUID.randomUUID()), 409, "STATE_CHANGED");

		// 새 신청이 이전 거절 카드를 끝낸다. 끝난 카드는 지울 대상이 아니다
		UUID j2 = join(token, center);
		assertThat(count("select count(*) from app.join_requests where id = ? and rejection_card_ended_at is not null", j1))
			.isEqualTo(1);
		assertFailure(deleteRejected(token, center, j1, UUID.randomUUID()), 409, "STATE_CHANGED");
		UUID rj2 = UUID.randomUUID();
		Reply rejected = reject(admin, center, j2, rj2);
		assertThat(rejected.status()).isEqualTo(200);
		assertThat(rejected.data().path("joinRequestId").asString()).isEqualTo(j2.toString());

		// 표시 중인 거절 카드 삭제(같은 R 재전송은 OK), 지운 뒤 다시 지우면 ACCESS_DENIED
		UUID rd = UUID.randomUUID();
		assertThat(deleteRejected(token, center, j2, rd).status()).isEqualTo(200);
		assertThat(deleteRejected(token, center, j2, rd).status()).isEqualTo(200);
		assertFailure(deleteRejected(token, center, j2, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertThat(count("select count(*) from app.join_requests where id = ?", j2)).isZero();
		assertThat(count("select count(*) from app.center_consents where request_id = ?", j2)).isZero();
		assertThat(statusOf(token, center)).isEqualTo("none");
		// 관리자 결정 결과의 참조는 신청 삭제와 함께 비워진다(25 result_ref)
		assertThat(count("select count(*) from app.command_results where result_ref = ?", j2)).isZero();
		// 37 응답 유실 뒤 같은 R 재전송: 저장된 결과의 참조가 비었으므로 성공 data 는 {}(07 2장 3, 500 이 아니다)
		Reply resent = reject(admin, center, j2, rj2);
		assertThat(resent.status()).as(resent.body().toString()).isEqualTo(200);
		assertThat(resent.body().path("ok").asBoolean()).isTrue();
		assertThat(resent.data().isObject()).isTrue();
		assertThat(resent.data().size()).isZero();
	}

	@Test
	void cancelRemovesPendingRequestAndLateDecisionsSeeStateChanged() throws Exception {
		UUID center = provisionCenter("취소짐-" + UUID.randomUUID());
		Admin admin = newAdmin(center);
		String token = newMemberToken();
		UUID r1 = UUID.randomUUID();
		Reply created = requestJoin(token, center, r1);
		UUID joinId = UUID.fromString(created.data().path("joinRequestId").asString());
		String review = candidates(admin, center, joinId).data().path("review").asString();

		UUID rc = UUID.randomUUID();
		assertThat(cancelJoin(token, center, joinId, rc).status()).isEqualTo(200);
		assertThat(cancelJoin(token, center, joinId, rc).status()).isEqualTo(200);
		assertFailure(cancelJoin(token, center, joinId, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertThat(statusOf(token, center)).isEqualTo("none");
		assertThat(listJoins(admin, center).data().size()).isZero();
		// 취소 선착: 관리자 승인·거절은 STATE_CHANGED
		assertFailure(approve(admin, center, joinId, "new", review, null, null, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(reject(admin, center, joinId, UUID.randomUUID()), 409, "STATE_CHANGED");
		// 지워진 신청을 가리키던 신청 결과 참조는 비워져, 같은 R 재전송은 빈 결과({})
		Reply resent = requestJoin(token, center, r1);
		assertThat(resent.status()).as(resent.body().toString()).isEqualTo(200);
		assertThat(resent.data().has("joinRequestId")).isFalse();
		// 다시 신청할 수 있다
		join(token, center);
	}

	@Test
	void reorderAcceptsOnlyAPermutationOfActiveCenters() throws Exception {
		UUID c1 = provisionCenter("순서짐A-" + UUID.randomUUID());
		UUID c2 = provisionCenter("순서짐B-" + UUID.randomUUID());
		UUID c3 = provisionCenter("순서짐C-" + UUID.randomUUID());
		Admin a1 = newAdmin(c1);
		Admin a2 = newAdmin(c2);
		Admin a3 = newAdmin(c3);
		String token = newMemberToken();
		approveOk(a1, c1, join(token, c1));
		approveOk(a2, c2, join(token, c2));
		join(token, c3);
		assertThat(activeIds(token)).containsExactly(c1, c2);

		UUID r = UUID.randomUUID();
		assertThat(reorder(token, List.of(c2, c1), r).status()).isEqualTo(200);
		assertThat(activeIds(token)).containsExactly(c2, c1);
		assertThat(reorder(token, List.of(c2, c1), r).status()).isEqualTo(200);
		assertFailure(reorder(token, List.of(c1, c2), r), 409, "REQUEST_CONFLICT");
		// 일부만·대기 중 센터 포함은 STATE_CHANGED, 중복은 INVALID_INPUT
		assertFailure(reorder(token, List.of(c1), UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(reorder(token, List.of(c1, c2, c3), UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(reorder(token, List.of(c1, c1), UUID.randomUUID()), 400, "INVALID_INPUT");
		assertThat(activeIds(token)).containsExactly(c2, c1);
		// 새로 승인된 센터는 맨 뒤
		UUID pending = UUID.fromString(myCenters(token).data().path("requests").get(0).path("joinRequestId").asString());
		approveOk(a3, c3, pending);
		assertThat(activeIds(token)).containsExactly(c2, c1, c3);
	}

	@Test
	void otherMembersAndOtherCentersAdminsCannotReachRequests() throws Exception {
		UUID center = provisionCenter("권한짐-" + UUID.randomUUID());
		UUID other = provisionCenter("다른짐-" + UUID.randomUUID());
		Admin admin = newAdmin(center);
		Admin otherAdmin = newAdmin(other);
		String owner = newMemberToken();
		String stranger = newMemberToken();
		UUID joinId = join(owner, center);

		// 다른 회원: 남의 신청 취소·삭제는 존재를 숨긴 ACCESS_DENIED
		assertFailure(cancelJoin(stranger, center, joinId, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(deleteRejected(stranger, center, joinId, UUID.randomUUID()), 403, "ACCESS_DENIED");
		// 경로의 C 를 바꿔도 다른 센터의 신청은 보이지 않는다
		assertFailure(cancelJoin(owner, other, joinId, UUID.randomUUID()), 403, "ACCESS_DENIED");
		// 없는 센터 신청
		assertFailure(requestJoin(owner, UUID.randomUUID(), UUID.randomUUID()), 403, "ACCESS_DENIED");

		// 다른 센터 관리자: X3·35·36·37·X4 모두 ACCESS_DENIED, 자기 센터 경로에 남의 J 를 넣어도 대기 중 신청이 아니다
		assertFailure(listJoins(otherAdmin, center), 403, "ACCESS_DENIED");
		assertFailure(candidates(otherAdmin, center, joinId), 403, "ACCESS_DENIED");
		assertFailure(approve(otherAdmin, center, joinId, "new", "x", null, null, UUID.randomUUID()), 403,
				"ACCESS_DENIED");
		assertFailure(reject(otherAdmin, center, joinId, UUID.randomUUID()), 403, "ACCESS_DENIED");
		assertFailure(approvedLink(otherAdmin, center, joinId), 403, "ACCESS_DENIED");
		assertFailure(candidates(otherAdmin, other, joinId), 403, "ACCESS_DENIED");
		assertFailure(reject(otherAdmin, other, joinId, UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(count("select count(*) from app.join_requests where id = ? and status = 'pending'", joinId)).isEqualTo(1);

		// 토큰 대상이 다르면 경로 자체가 거절된다(회원 토큰 → 관리자 경로, 관리자 토큰 → 회원 경로)
		assertFailure(call("GET", "/api/v1/admin/centers/" + center + "/join-requests", owner, null), 403,
				"ACCESS_DENIED");
		assertFailure(call("GET", "/api/v1/centers", admin.token(), null), 403, "ACCESS_DENIED");
		assertFailure(call("GET", "/api/v1/admin/centers/" + center + "/join-requests", null, null), 401,
				"SESSION_INVALID");

		// 권한 회수 뒤 같은 관리자는 ACCESS_DENIED, 세션이 지워진 관리자는 SESSION_INVALID
		revokeAdmin(center, admin.adminId());
		assertFailure(listJoins(admin, center), 403, "ACCESS_DENIED");
		Admin second = adminSession(admin.accountId(), admin.adminId());
		try (var c = deployConnection()) {
			exec(c, "delete from private.auth_sessions where id = ?", second.sessionId());
		}
		assertFailure(listJoins(second, center), 401, "SESSION_INVALID");
		// 미가입 계정은 05 에서 SIGNUP_INCOMPLETE
		JsonNode incomplete = registerWithPassword(newPhone(), PASSWORD);
		assertFailure(search(incomplete.path("accessToken").asString(), null), 403, "SIGNUP_INCOMPLETE");
	}

	@Test
	void withdrawalEndsCenterMembershipsAndSameNumberCanBeRestored() throws Exception {
		UUID c1 = provisionCenter("탈퇴짐A-" + UUID.randomUUID());
		UUID c2 = provisionCenter("탈퇴짐B-" + UUID.randomUUID());
		Admin a1 = newAdmin(c1);
		Admin a2 = newAdmin(c2);
		String phone = newPhone();
		JsonNode signup = registerMember(phone, PASSWORD);
		UUID member = UUID.fromString(signup.path("memberId").asString());
		String token = signup.path("accessToken").asString();
		UUID approvedJoin = join(token, c1);
		approveOk(a1, c1, approvedJoin);
		UUID centerMember = UUID.fromString(approvedLink(a1, c1, approvedJoin).data().path("centerMemberId").asString());
		UUID pendingJoin = join(token, c2);

		String login = login(phone, PASSWORD).data().path("accessToken").asString();
		Reply out = withdraw(login);
		assertThat(out.status()).as(out.body().toString()).isEqualTo(200);
		assertThat(text("select status || ':' || (member_id is null) || ':' || (sort_order is null) || ':' "
				+ "|| (withdrawn_at is not null) from app.center_members where id = ?", centerMember))
			.isEqualTo("withdrawn:true:true:true");
		assertThat(text("select reason || ':' || snapshot_no || ':' || name || ':' || phone from app.member_snapshots "
				+ "where center_member_id = ?", centerMember))
			.isEqualTo("withdrawal:1:" + PROFILE_NAME + ":" + normalized(phone));
		assertThat(count("select count(*) from app.join_requests where id = ?", pendingJoin)).isZero();
		// 결정된 신청은 회원 FK 가 비워진 채 남고 승인 이력도 남는다
		assertThat(text("select status || ':' || (member_id is null) from app.join_requests where id = ?", approvedJoin))
			.isEqualTo("approved:true");
		assertThat(count("select count(*) from app.membership_links where request_id = ?", approvedJoin)).isEqualTo(1);
		assertThat(count("select count(*) from app.members where id = ?", member)).isZero();
		assertThat(listJoins(a2, c2).data().size()).isZero();

		// 같은 번호로 다시 가입해 신청하면 35 가 restore 후보(번호 일치 사본)를 주고, 승인은 같은 M 을 다시 쓴다
		this.clock.advance(Duration.ofSeconds(61));
		String again = registerMember(phone, PASSWORD).path("accessToken").asString();
		UUID rejoin = join(again, c1);
		JsonNode review = candidates(a1, c1, rejoin).data();
		assertThat(review.path("mode").asString()).isEqualTo("restore");
		assertThat(review.path("candidates").size()).isEqualTo(1);
		JsonNode candidate = review.path("candidates").get(0);
		assertThat(candidate.path("centerMemberId").asString()).isEqualTo(centerMember.toString());
		assertThat(candidate.path("nameMatches").asBoolean()).isTrue();
		assertThat(candidate.path("birthDateMatches").asBoolean()).isTrue();
		// 후보에 없는 쌍·다른 경로는 STATE_CHANGED
		assertFailure(approve(a1, c1, rejoin, "restore", review.path("review").asString(), centerMember, UUID.randomUUID(),
				UUID.randomUUID()), 409, "STATE_CHANGED");
		assertFailure(approve(a1, c1, rejoin, "reconnect", review.path("review").asString(), centerMember,
				UUID.fromString(candidate.path("previousSnapshotId").asString()), UUID.randomUUID()), 409, "STATE_CHANGED");
		assertThat(approve(a1, c1, rejoin, "restore", review.path("review").asString(), centerMember,
				UUID.fromString(candidate.path("previousSnapshotId").asString()), UUID.randomUUID()).status()).isEqualTo(200);
		assertThat(approvedLink(a1, c1, rejoin).data().path("centerMemberId").asString()).isEqualTo(centerMember.toString());
		assertThat(text("select status || ':' || (withdrawn_at is null) from app.center_members where id = ?", centerMember))
			.isEqualTo("active:true");
		assertThat(statusOf(again, c1)).isEqualTo("active");
	}

	@Test
	void operatorFunctionsValidateInputAndStayIdempotent() throws Exception {
		UUID center = provisionCenter("운영짐-" + UUID.randomUUID());
		try (var c = deployConnection()) {
			c.setAutoCommit(false);
			try (var s = c.createStatement()) {
				s.execute("set local role gym_op_center");
			}
			// 같은 C 의 같은 값은 그대로, 다른 값은 STATE_CHANGED, 범위 위반은 INVALID_INPUT
			assertThat(sqlState(c, "select private.provision_center('" + center
					+ "', null, 'a', 'p', 'h', 'd', 10080, 60, 120, 60, 5)"))
				.isEqualTo("GA002");
			assertThat(sqlState(c, "select private.provision_center('" + UUID.randomUUID()
					+ "', 'x', 'a', 'p', 'h', 'd', 60, 60, 120, 60, 5)")).isEqualTo("GA002");
			assertThat(sqlState(c, "select private.edit_center('" + UUID.randomUUID() + "', 'x', 'a', 'p', 'h', 'd')"))
				.isEqualTo("GA002");
			c.rollback();
		}
		// 회원 계정에는 관리 권한을 줄 수 없다
		JsonNode member = registerMember(newPhone(), PASSWORD);
		try (var c = deployConnection()) {
			c.setAutoCommit(false);
			try (var s = c.createStatement()) {
				s.execute("set local role gym_op_admin");
			}
			assertThat(sqlState(c, "select private.grant_admin('" + center + "', '" + member.path("authUserId").asString()
					+ "', '" + UUID.randomUUID() + "')")).isEqualTo("GA005");
			c.rollback();
		}
		Admin admin = newAdmin(center);
		// 같은 A 재호출은 그대로, 같은 C·U 의 다른 A 는 STATE_CHANGED
		grantAdmin(center, admin.accountId(), admin.adminId());
		try (var c = deployConnection()) {
			c.setAutoCommit(false);
			try (var s = c.createStatement()) {
				s.execute("set local role gym_op_admin");
			}
			assertThat(sqlState(c, "select private.grant_admin('" + center + "', '" + admin.accountId() + "', '"
					+ UUID.randomUUID() + "')")).isEqualTo("GA005");
			c.rollback();
		}
		revokeAdmin(center, admin.adminId());
		revokeAdmin(center, admin.adminId());
		assertThat(count("select count(*) from app.center_admins where id = ? and revoked_at is not null",
				admin.adminId())).isEqualTo(1);
		// 회수 뒤 같은 계정에 새 A 로 재부여(새 행)
		UUID again = UUID.randomUUID();
		grantAdmin(center, admin.accountId(), again);
		assertThat(count("select count(*) from app.center_admins where auth_user_id = ?", admin.accountId())).isEqualTo(2);
	}

	// ---------------------------------------------------------------- 도우미

	private List<UUID> activeIds(String token) throws Exception {
		Reply r = myCenters(token);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		java.util.ArrayList<UUID> ids = new java.util.ArrayList<>();
		for (JsonNode item : r.data().path("active")) {
			ids.add(UUID.fromString(item.path("centerId").asString()));
		}
		return ids;
	}

	static String sqlState(java.sql.Connection c, String sql) throws Exception {
		try (var s = c.createStatement()) {
			s.execute("savepoint probe");
			try {
				s.execute(sql);
				s.execute("release savepoint probe");
				return "00000";
			}
			catch (java.sql.SQLException ex) {
				s.execute("rollback to savepoint probe");
				return ex.getSQLState();
			}
		}
	}

}
