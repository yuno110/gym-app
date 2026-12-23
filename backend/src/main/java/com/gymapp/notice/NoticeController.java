package com.gymapp.notice;

import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.gymapp.auth.AuthPrincipal;
import com.gymapp.common.api.ApiResponse;
import com.gymapp.common.api.RequestIdDeserializer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * 공지(07 6장 26·27, 7장 54, V33. 수정과 삭제는 V38). 회원과 관리자는 경로와 접근 토큰이 다르고 자격과 센터 범위는 DB가 판정한다.
 * 목록은 고정, 게시 최신순, ID 순의 전체 배열이고 본문은 상세에만 있다.
 */
@RestController
public class NoticeController {

	private final NoticeService notices;

	NoticeController(NoticeService notices) {
		this.notices = notices;
	}

	/** 54와 수정의 입력. 문자열이나 숫자가 고정 여부로 바뀌지 않게 원본을 X8과 같은 DB 규칙으로 판정한다. */
	public record AnnouncementBody(@NotNull JsonNode title, @NotNull JsonNode body, @NotNull JsonNode isPinned,
			@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** 삭제 입력. */
	public record AnnouncementDeleteBody(@NotNull @JsonDeserialize(using = RequestIdDeserializer.class) UUID requestId) {
	}

	/** 회원 26. 정지한 센터면 STATE_CHANGED다. */
	@GetMapping("/api/v1/centers/{centerId}/announcements")
	ApiResponse<JsonNode> list(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.notices.list(principal.actor(), centerId));
	}

	/** 회원 27. 볼 수 없는 공지와 없는 공지는 똑같이 ACCESS_DENIED이고, 볼 수 있는 센터에서 지워진 공지만 ANNOUNCEMENT_DELETED다. */
	@GetMapping("/api/v1/centers/{centerId}/announcements/{announcementId}")
	ApiResponse<JsonNode> get(@PathVariable UUID centerId, @PathVariable UUID announcementId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.notices.get(principal.actor(), centerId, announcementId));
	}

	/** 관리자 26. 정지한 센터에서도 본다. */
	@GetMapping("/api/v1/admin/centers/{centerId}/announcements")
	ApiResponse<JsonNode> listForCenter(@PathVariable UUID centerId, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.notices.listForCenter(principal.actor(), centerId));
	}

	/** 관리자 27. 지워진 공지는 회원과 같은 코드다. */
	@GetMapping("/api/v1/admin/centers/{centerId}/announcements/{announcementId}")
	ApiResponse<JsonNode> getForCenter(@PathVariable UUID centerId, @PathVariable UUID announcementId,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(this.notices.getForCenter(principal.actor(), centerId, announcementId));
	}

	/** 54 publish_announcement → G. 그 센터 등록 중 회원의 알림까지 함께 확정한다. */
	@PostMapping("/api/v1/admin/centers/{centerId}/announcements")
	ApiResponse<Map<String, Object>> publish(@PathVariable UUID centerId, @Valid @RequestBody AnnouncementBody body,
			@AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(Map.of("announcementId", this.notices.publish(principal.actor(), centerId, body)));
	}

	/** update_announcement → G. 제목, 본문, 고정 전부를 바꾼다. 알림은 다시 만들지 않는다. */
	@PutMapping("/api/v1/admin/centers/{centerId}/announcements/{announcementId}")
	ApiResponse<Map<String, Object>> update(@PathVariable UUID centerId, @PathVariable UUID announcementId,
			@Valid @RequestBody AnnouncementBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse
			.success(Map.of("announcementId", this.notices.update(principal.actor(), centerId, announcementId, body)));
	}

	/** delete_announcement → G. 되돌릴 수 없다. 관리자 웹 출처에 DELETE를 열지 않아 다른 업무처럼 POST로 받는다. */
	@PostMapping("/api/v1/admin/centers/{centerId}/announcements/{announcementId}/delete")
	ApiResponse<Map<String, Object>> delete(@PathVariable UUID centerId, @PathVariable UUID announcementId,
			@Valid @RequestBody AnnouncementDeleteBody body, @AuthenticationPrincipal AuthPrincipal principal) {
		return ApiResponse.success(
				Map.of("announcementId", this.notices.delete(principal.actor(), centerId, announcementId, body.requestId())));
	}

}
