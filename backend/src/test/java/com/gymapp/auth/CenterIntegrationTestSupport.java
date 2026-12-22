package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;

import tools.jackson.databind.JsonNode;

/**
 * V4 센터·신청 시험의 공통 부분. 센터는 운영 실행 역할(gym_op_center)로 O2 를, 관리자는 시험용 관리자 계정·admin_web 세션을
 * 배포 계정으로 직접 넣은 뒤 운영 실행 역할(gym_op_admin)로 O3 grant_admin 을 불러 만든다(V17 최고 관리자, 인증 시험은 실제 로그인).
 * 관리자 접근 토큰은 앱과 같은 {@link TokenService} 로 대상 admin_web 을 발급한다.
 */
abstract class CenterIntegrationTestSupport extends AuthIntegrationTestSupport {

	static final String PASSWORD = "Abc12345!";

	@Autowired
	TokenService tokens;

	record Admin(UUID accountId, UUID sessionId, UUID adminId, String token) {
	}

	/** O2 provision_center 를 운영 실행 역할로 불러 센터를 만든다. */
	static UUID provisionCenter(String name) throws SQLException {
		UUID id = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_op_center");
			}
			try (PreparedStatement ps = c.prepareStatement(
					"select private.provision_center(?, ?, '서울시 중구 1', '0212345678', '06:00-22:00', '시험 센터', 10080, 60, 120, 60, 5)")) {
				ps.setObject(1, id);
				ps.setString(2, name);
				ps.execute();
			}
			c.commit();
		}
		return id;
	}

	/** 시험용 관리자 계정·admin_web 세션을 넣고 O3 grant_admin 으로 C 의 권한을 준다. */
	Admin newAdmin(UUID centerId) throws SQLException {
		UUID account = UUID.randomUUID();
		UUID admin = UUID.randomUUID();
		UUID center = centerId == null ? provisionCenter("미배정-" + account) : centerId;
		try (Connection c = deployConnection()) {
			exec(c, "insert into private.accounts (id, kind, login_id) values (?, 'admin', ?)", account,
					"admin-" + account.toString().substring(0, 22));
			exec(c, "insert into private.admin_memberships(account_id,center_id,role) values(?,?,'head')", account, center);
		}
		if (centerId != null) {
			grantAdmin(centerId, account, admin);
		}
		return adminSession(account, admin);
	}

	Admin adminSession(UUID account, UUID admin) throws SQLException {
		UUID session = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			// 앱 관리자의 세션은 번호 확인 시각이 있어야 살아 있다(V35).
			exec(c, "insert into private.auth_sessions (id, account_id, audience, last_active_at, expires_at, app_otp_at) "
					+ "select ?, a, 'admin_web', t, ?, case when exists(select 1 from private.app_admins p "
					+ "where p.account_id = a and p.revoked_at is null) then t end from (values (?::uuid, ?::timestamptz)) v(a, t)",
					session, odt(this.clock.base().plus(Duration.ofDays(30))), account, odt(this.clock.base()));
		}
		String token = this.tokens.issueAccessToken(account, session, TokenService.AUDIENCE_ADMIN).value();
		return new Admin(account, session, admin, token);
	}

	static void grantAdmin(UUID centerId, UUID account, UUID admin) throws SQLException {
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_op_admin");
			}
			exec(c, "select private.grant_admin(?, ?, ?)", centerId, account, admin);
			c.commit();
		}
	}

	static void revokeAdmin(UUID centerId, UUID admin) throws SQLException {
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			try (Statement s = c.createStatement()) {
				s.execute("set local role gym_op_admin");
			}
			exec(c, "select private.revoke_admin(?, ?)", centerId, admin);
			c.commit();
		}
	}

	static void exec(Connection c, String sql, Object... params) throws SQLException {
		try (PreparedStatement ps = c.prepareStatement(sql)) {
			for (int i = 0; i < params.length; i++) {
				ps.setObject(i + 1, params[i]);
			}
			ps.execute();
		}
	}

	static OffsetDateTime odt(java.time.Instant instant) {
		return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
	}

	/** 가입을 마친 회원의 가입 세션 접근 토큰(그대로 회원 앱 토큰). */
	String newMemberToken() throws Exception {
		return registerMember(newPhone(), PASSWORD).path("accessToken").asString();
	}

	// ---------------------------------------------------------------- 회원 05~10

	Reply search(String token, String query) throws Exception {
		String path = "/api/v1/centers" + ((query == null) ? "" : "?query=" + URLEncoder.encode(query, StandardCharsets.UTF_8));
		return call("GET", path, token, null);
	}

	/** 검색 결과에서 C 의 상태(none·pending·rejected·active). */
	String statusOf(String token, UUID centerId) throws Exception {
		Reply r = search(token, null);
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		for (JsonNode item : r.data()) {
			if (item.path("centerId").asString().equals(centerId.toString())) {
				return item.path("status").asString();
			}
		}
		throw new AssertionError("검색 결과에 센터 없음 " + centerId);
	}

	Reply requestJoin(String token, UUID centerId, UUID requestId) throws Exception {
		ensureTerms();
		return post("/api/v1/centers/" + centerId + "/join-requests", token,
				Map.of("termId", TERM_CENTER_SHARE.toString(), "requestId", requestId.toString()));
	}

	UUID join(String token, UUID centerId) throws Exception {
		Reply r = requestJoin(token, centerId, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
		return UUID.fromString(r.data().path("joinRequestId").asString());
	}

	/**
	 * V24부터 최고 관리자 미발급 센터는 새 신청을 받지 않는다. 그 전에 받은 신청이 남은 미발급 센터를 만들 때만 쓴다(신청하는 동안만
	 * 최고 관리자 소속 행을 둔다).
	 */
	UUID joinBeforeIssueRule(String token, UUID centerId) throws Exception {
		UUID account = UUID.randomUUID();
		try (Connection c = deployConnection()) {
			exec(c, "insert into private.accounts (id, kind, login_id) values (?, 'admin', ?)", account,
					"legacy-" + account.toString().substring(0, 20));
			exec(c, "insert into private.admin_memberships(account_id,center_id,role) values(?,?,'head')", account, centerId);
			UUID joinId = join(token, centerId);
			exec(c, "delete from private.admin_memberships where account_id=?", account);
			return joinId;
		}
	}

	Reply cancelJoin(String token, UUID centerId, UUID joinId, UUID requestId) throws Exception {
		return post("/api/v1/centers/" + centerId + "/join-requests/" + joinId + "/cancel", token,
				Map.of("requestId", requestId.toString()));
	}

	Reply deleteRejected(String token, UUID centerId, UUID joinId, UUID requestId) throws Exception {
		return call("DELETE", "/api/v1/centers/" + centerId + "/join-requests/" + joinId, token,
				Map.of("requestId", requestId.toString()));
	}

	Reply myCenters(String token) throws Exception {
		return call("GET", "/api/v1/me/centers", token, null);
	}

	Reply reorder(String token, List<UUID> centerIds, UUID requestId) throws Exception {
		return call("PUT", "/api/v1/me/centers/order", token,
				Map.of("centerIds", centerIds.stream().map(UUID::toString).toList(), "requestId", requestId.toString()));
	}

	// ---------------------------------------------------------------- 관리자 X3·35·36·37·X4

	Reply listJoins(Admin admin, UUID centerId) throws Exception {
		return call("GET", "/api/v1/admin/centers/" + centerId + "/join-requests", admin.token(), null);
	}

	Reply candidates(Admin admin, UUID centerId, UUID joinId) throws Exception {
		return call("GET", "/api/v1/admin/centers/" + centerId + "/join-requests/" + joinId + "/link-candidates",
				admin.token(), null);
	}

	Reply approve(Admin admin, UUID centerId, UUID joinId, String mode, String review, UUID centerMemberId,
			UUID snapshotId, UUID requestId) throws Exception {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("mode", mode);
		body.put("review", review);
		body.put("centerMemberId", (centerMemberId == null) ? null : centerMemberId.toString());
		body.put("previousSnapshotId", (snapshotId == null) ? null : snapshotId.toString());
		body.put("confirmed", true);
		body.put("requestId", requestId.toString());
		return post("/api/v1/admin/centers/" + centerId + "/join-requests/" + joinId + "/approve", admin.token(), body);
	}

	/** 35 로 검토값을 받아 그 경로(new 면 new, 아니면 첫 후보)로 승인한다. */
	Reply approveAsReviewed(Admin admin, UUID centerId, UUID joinId, UUID requestId) throws Exception {
		Reply review = candidates(admin, centerId, joinId);
		assertThat(review.status()).as(review.body().toString()).isEqualTo(200);
		JsonNode v = review.data();
		String mode = v.path("mode").asString();
		if (mode.equals("new")) {
			return approve(admin, centerId, joinId, "new", v.path("review").asString(), null, null, requestId);
		}
		JsonNode first = v.path("candidates").get(0);
		return approve(admin, centerId, joinId, mode, v.path("review").asString(),
				UUID.fromString(first.path("centerMemberId").asString()),
				UUID.fromString(first.path("previousSnapshotId").asString()), requestId);
	}

	void approveOk(Admin admin, UUID centerId, UUID joinId) throws Exception {
		Reply r = approveAsReviewed(admin, centerId, joinId, UUID.randomUUID());
		assertThat(r.status()).as(r.body().toString()).isEqualTo(200);
	}

	Reply reject(Admin admin, UUID centerId, UUID joinId, UUID requestId) throws Exception {
		return post("/api/v1/admin/centers/" + centerId + "/join-requests/" + joinId + "/reject", admin.token(),
				Map.of("requestId", requestId.toString()));
	}

	Reply approvedLink(Admin admin, UUID centerId, UUID joinId) throws Exception {
		return call("GET", "/api/v1/admin/centers/" + centerId + "/join-requests/" + joinId + "/link", admin.token(),
				null);
	}

	static long count(String sql, Object... params) throws Exception {
		return MemberFlowIntegrationTest.count(sql, params);
	}

	static String text(String sql, Object... params) throws Exception {
		return MemberFlowIntegrationTest.text(sql, params);
	}

}
