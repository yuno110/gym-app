package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;

/**
 * V4 의 동시성(05 10장 N 시험 중 이번 범위): 실제 스레드로 같은 대상에 동시에 보내 잠금 순서(요청 키 → 회원 01 → 센터 05)와
 * 재검사가 한 결과만 남기는지, 교착·잠금 대기 초과(TEMPORARILY_UNAVAILABLE)·500 이 없는지 본다.
 */
class CenterConcurrencyIntegrationTest extends CenterIntegrationTestSupport {

	@Test
	void concurrentJoinRequestsLeaveOnePendingRequest() throws Exception {
		UUID center = provisionCenter("동시신청-" + UUID.randomUUID());
		newAdmin(center);
		String token = newMemberToken();
		ensureTerms();
		List<Reply> replies = concurrently(8, i -> () -> requestJoin(token, center, UUID.randomUUID()));
		assertThat(countStatus(replies, 200)).isEqualTo(1);
		assertThat(replies).filteredOn(r -> r.status() != 200).allSatisfy(r -> assertFailure(r, 409, "STATE_CHANGED"));
		assertThat(count("select count(*) from app.join_requests where center_id = ?", center)).isEqualTo(1);

		// 같은 R 을 동시에 보내도 결과는 하나(요청 키 잠금)
		UUID other = provisionCenter("동시재전송-" + UUID.randomUUID());
		newAdmin(other);
		UUID r = UUID.randomUUID();
		List<Reply> same = concurrently(8, i -> () -> requestJoin(token, other, r));
		assertThat(countStatus(same, 200)).isEqualTo(8);
		assertThat(same.stream().map(x -> x.data().path("joinRequestId").asString()).distinct().count()).isEqualTo(1);
		assertThat(count("select count(*) from app.join_requests where center_id = ?", other)).isEqualTo(1);
	}

	@Test
	void approveAndCancelRaceHasExactlyOneWinner() throws Exception {
		UUID center = provisionCenter("승인취소-" + UUID.randomUUID());
		Admin admin = newAdmin(center);
		for (int round = 0; round < 6; round++) {
			String token = newMemberToken();
			UUID joinId = join(token, center);
			String review = candidates(admin, center, joinId).data().path("review").asString();
			List<Reply> replies = concurrently(2, i -> () -> (i == 0)
					? approve(admin, center, joinId, "new", review, null, null, UUID.randomUUID())
					: cancelJoin(token, center, joinId, UUID.randomUUID()));
			assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(1);
			Reply loser = replies.stream().filter(r -> r.status() != 200).findFirst().orElseThrow();
			assertFailure(loser, 409, "STATE_CHANGED");
			if (replies.get(0).status() == 200) {
				assertThat(statusOf(token, center)).isEqualTo("active");
				assertThat(count("select count(*) from app.membership_links where request_id = ?", joinId)).isEqualTo(1);
			}
			else {
				assertThat(count("select count(*) from app.join_requests where id = ?", joinId)).isZero();
				assertThat(statusOf(token, center)).isEqualTo("none");
			}
		}
	}

	@Test
	void concurrentDecisionsByDifferentHeadSessionsApplyOnce() throws Exception {
		UUID center = provisionCenter("관리자경합-" + UUID.randomUUID());
		List<Admin> admins = new ArrayList<>();
		Admin head = newAdmin(center);
		for (int i = 0; i < 4; i++) {
			admins.add(adminSession(head.accountId(), head.adminId()));
		}
		String token = newMemberToken();
		UUID joinId = join(token, center);
		String review = candidates(admins.get(0), center, joinId).data().path("review").asString();
		List<Reply> replies = concurrently(4, i -> () -> (i % 2 == 0)
				? approve(admins.get(i), center, joinId, "new", review, null, null, UUID.randomUUID())
				: reject(admins.get(i), center, joinId, UUID.randomUUID()));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(1);
		assertThat(replies).filteredOn(r -> r.status() != 200).allSatisfy(r -> assertFailure(r, 409, "STATE_CHANGED"));
		assertThat(count("select count(*) from app.notifications where event_key = ?", "registration:" + joinId))
			.isEqualTo(1);
		assertThat(count("select count(*) from app.center_members where center_id = ?", center))
			.isEqualTo(text("select status from app.join_requests where id = ?", joinId).equals("approved") ? 1 : 0);
	}

	@Test
	void concurrentApprovalsInManyCentersGiveDistinctOrders() throws Exception {
		String token = newMemberToken();
		int n = 5;
		List<UUID> centers = new ArrayList<>();
		List<Admin> admins = new ArrayList<>();
		List<UUID> joins = new ArrayList<>();
		List<String> reviews = new ArrayList<>();
		for (int i = 0; i < n; i++) {
			UUID c = provisionCenter("다중승인-" + i + "-" + UUID.randomUUID());
			Admin a = newAdmin(c);
			UUID j = join(token, c);
			centers.add(c);
			admins.add(a);
			joins.add(j);
			reviews.add(candidates(a, c, j).data().path("review").asString());
		}
		List<Reply> replies = concurrently(n, i -> () -> approve(admins.get(i), centers.get(i), joins.get(i), "new",
				reviews.get(i), null, null, UUID.randomUUID()));
		assertThat(countStatus(replies, 200)).as(replies.toString()).isEqualTo(n);
		JsonNode active = myCenters(token).data().path("active");
		assertThat(active.size()).isEqualTo(n);
		String member = text("select member_id::text from app.join_requests where id = ?", joins.get(0));
		assertThat(text("select string_agg(sort_order::text, ',' order by sort_order) from app.center_members "
				+ "where member_id = ?::uuid and status = 'active'", member)).isEqualTo("1,2,3,4,5");
	}

	@Test
	void reorderAndApprovalRaceKeepsOrdersDistinct() throws Exception {
		for (int round = 0; round < 4; round++) {
			UUID c1 = provisionCenter("순서경합A-" + UUID.randomUUID());
			UUID c2 = provisionCenter("순서경합B-" + UUID.randomUUID());
			UUID c3 = provisionCenter("순서경합C-" + UUID.randomUUID());
			Admin a1 = newAdmin(c1);
			Admin a2 = newAdmin(c2);
			Admin a3 = newAdmin(c3);
			String token = newMemberToken();
			approveOk(a1, c1, join(token, c1));
			approveOk(a2, c2, join(token, c2));
			UUID j3 = join(token, c3);
			String review = candidates(a3, c3, j3).data().path("review").asString();
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? reorder(token, List.of(c2, c1), UUID.randomUUID())
					: approve(a3, c3, j3, "new", review, null, null, UUID.randomUUID()));
			assertThat(replies.get(1).status()).as(replies.get(1).body().toString()).isEqualTo(200);
			if (replies.get(0).status() != 200) {
				assertFailure(replies.get(0), 409, "STATE_CHANGED");
			}
			String member = text("select member_id::text from app.join_requests where id = ?", j3);
			assertThat(text("select string_agg(sort_order::text, ',' order by sort_order) from app.center_members "
					+ "where member_id = ?::uuid and status = 'active'", member)).isEqualTo("1,2,3");
		}
	}

	@Test
	void withdrawalAndApprovalRaceLeavesNoActiveMembership() throws Exception {
		UUID center = provisionCenter("탈퇴승인-" + UUID.randomUUID());
		Admin admin = newAdmin(center);
		for (int round = 0; round < 4; round++) {
			String phone = newPhone();
			JsonNode signup = registerMember(phone, PASSWORD);
			String token = login(phone, PASSWORD).data().path("accessToken").asString();
			UUID joinId = join(signup.path("accessToken").asString(), center);
			String review = candidates(admin, center, joinId).data().path("review").asString();
			List<Reply> replies = concurrently(2, i -> () -> (i == 0) ? withdraw(token)
					: approve(admin, center, joinId, "new", review, null, null, UUID.randomUUID()));
			assertThat(replies.get(0).status()).as(replies.get(0).body().toString()).isEqualTo(200);
			if (replies.get(1).status() == 200) {
				// 승인 선착: 탈퇴가 활성 연결을 끝내고 사본을 남긴다
				UUID m = UUID.fromString(approvedLink(admin, center, joinId).data().path("centerMemberId").asString());
				assertThat(text("select status from app.center_members where id = ?", m)).isEqualTo("withdrawn");
				assertThat(count("select count(*) from app.member_snapshots where center_member_id = ?", m)).isEqualTo(1);
			}
			else {
				assertFailure(replies.get(1), 409, "STATE_CHANGED");
				assertThat(count("select count(*) from app.join_requests where id = ?", joinId)).isZero();
			}
			assertThat(count("select count(*) from app.center_members where center_id = ? and status = 'active'", center))
				.isZero();
		}
	}

}
