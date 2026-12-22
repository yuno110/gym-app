package com.gymapp.center;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.gymapp.auth.AuthPrincipal;

import tools.jackson.databind.JsonNode;

/**
 * 센터 선택·신청·연결 끊기(07 4장)와 관리자 신청 처리·연결 끊기(07 7장). 업무 판정은 모두 V4·V8 의 DB 함수가 한 거래로 하고(결정 D1),
 * 여기서는 판정 시각(주입한 {@link Clock})과 동작별 인자만 넘긴다. 프로필·번호는 로그에 남기지 않는다.
 */
@Service
public class CenterService {

	/** 실행 통로 동작명(V4 command_arguments·run_command 와 같아야 한다). */
	static final String REQUEST_JOIN = "request_join";

	static final String CANCEL_JOIN = "cancel_join";

	static final String DELETE_REJECTED_JOIN = "delete_rejected_join";

	static final String APPROVE_JOIN = "approve_join";

	static final String REJECT_JOIN = "reject_join";

	static final String DISCONNECT_CENTER = "disconnect_center";

	static final String ADMIN_DISCONNECT = "admin_disconnect";

	private final CenterRepository repository;

	private final Clock clock;

	public CenterService(CenterRepository repository, Clock clock) {
		this.repository = repository;
		this.clock = clock;
	}

	public JsonNode searchCenters(AuthPrincipal principal, String query) {
		return this.repository.searchCenters(principal.actor(), this.clock.instant(), query);
	}

	public JsonNode listMyCenters(AuthPrincipal principal) {
		return this.repository.listMyCenters(principal.actor(), this.clock.instant());
	}

	public void reorderCenters(AuthPrincipal principal, List<UUID> centerIds, UUID requestId) {
		this.repository.reorderCenters(principal.actor(), this.clock.instant(), centerIds, requestId);
	}

	public UUID requestJoin(AuthPrincipal principal, UUID centerId, UUID termId, UUID requestId) {
		return command(principal, REQUEST_JOIN, requestId, centerId, Map.of("term_id", termId.toString()));
	}

	public void cancelJoin(AuthPrincipal principal, UUID centerId, UUID joinRequestId, UUID requestId) {
		command(principal, CANCEL_JOIN, requestId, centerId, Map.of("join_request_id", joinRequestId.toString()));
	}

	public void deleteRejectedJoin(AuthPrincipal principal, UUID centerId, UUID joinRequestId, UUID requestId) {
		command(principal, DELETE_REJECTED_JOIN, requestId, centerId,
				Map.of("join_request_id", joinRequestId.toString()));
	}

	public JsonNode previewDisconnect(AuthPrincipal principal, UUID centerId) {
		return this.repository.previewDisconnect(principal.actor(), this.clock.instant(), centerId);
	}

	public void disconnectCenter(AuthPrincipal principal, UUID centerId, UUID requestId) {
		command(principal, DISCONNECT_CENTER, requestId, centerId, Map.of());
	}

	public UUID adminDisconnect(AuthPrincipal principal, UUID centerId, UUID centerMemberId, JsonNode reason,
			UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("center_member_id", centerMemberId.toString());
		// 앱 관리자 사유. 생략과 명시적 null 을 구분해 넘기고 처리자별 필수·금지는 DB가 판정한다.
		if (reason != null) {
			args.put("reason", reason);
		}
		return command(principal, ADMIN_DISCONNECT, requestId, centerId, args);
	}

	public JsonNode listJoinRequests(AuthPrincipal principal, UUID centerId) {
		return this.repository.listJoinRequests(principal.actor(), this.clock.instant(), centerId);
	}

	public JsonNode listLinkCandidates(AuthPrincipal principal, UUID centerId, UUID joinRequestId) {
		return this.repository.listLinkCandidates(principal.actor(), this.clock.instant(), centerId, joinRequestId);
	}

	public UUID approveJoin(AuthPrincipal principal, UUID centerId, UUID joinRequestId, String mode, String review,
			UUID centerMemberId, UUID previousSnapshotId, boolean confirmed, UUID requestId) {
		Map<String, Object> args = new LinkedHashMap<>();
		args.put("join_request_id", joinRequestId.toString());
		args.put("mode", mode);
		args.put("review", review);
		args.put("center_member_id", (centerMemberId == null) ? null : centerMemberId.toString());
		args.put("previous_snapshot_id", (previousSnapshotId == null) ? null : previousSnapshotId.toString());
		args.put("confirmed", confirmed);
		return command(principal, APPROVE_JOIN, requestId, centerId, args);
	}

	public UUID rejectJoin(AuthPrincipal principal, UUID centerId, UUID joinRequestId, UUID requestId) {
		return command(principal, REJECT_JOIN, requestId, centerId, Map.of("join_request_id", joinRequestId.toString()));
	}

	public JsonNode getCenterMember(AuthPrincipal principal, UUID centerId, UUID centerMemberId) {
		return this.repository.getCenterMember(principal.actor(), this.clock.instant(), centerId, centerMemberId);
	}

	public UUID getApprovedLink(AuthPrincipal principal, UUID centerId, UUID joinRequestId) {
		return this.repository.getApprovedLink(principal.actor(), this.clock.instant(), centerId, joinRequestId);
	}

	private UUID command(AuthPrincipal principal, String operation, UUID requestId, UUID centerId,
			Map<String, Object> arguments) {
		return this.repository.command(principal.actor(), this.clock.instant(), operation, requestId, centerId, arguments);
	}

}
