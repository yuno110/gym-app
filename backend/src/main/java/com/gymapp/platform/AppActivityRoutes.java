package com.gymapp.platform;

import java.util.Map;
import java.util.Set;

/**
 * 앱 관리자의 요청을 활동 기록(45)에 남길지 정한 표(07 12.5절). "메서드 경로 틀"마다 동작 이름 하나다. 앱 관리자가 부를 수 있는
 * 모든 경로는 둘 중 한 곳에 있어야 한다. 시험이 실제 경로 전체, DB의 허용 목록, 공개 계약과 대조한다.
 */
public final class AppActivityRoutes {

	private static final String CENTER = "/api/v1/admin/centers/{centerId}";

	private static final String PLATFORM = "/api/v1/admin/platform";

	/** 남기는 요청. 변경의 이름은 Y9 활동 이력과 같다. */
	public static final Map<String, String> RECORDED = Map.ofEntries(
			// 앱 관리자 고유 업무
			Map.entry("GET " + PLATFORM + "/centers", "list_staff_centers"),
			Map.entry("GET " + PLATFORM + "/centers/{centerId}", "get_platform_center"),
			Map.entry("POST " + PLATFORM + "/centers", "create_center"),
			Map.entry("PUT " + PLATFORM + "/centers/{centerId}", "edit_center"),
			Map.entry("POST " + PLATFORM + "/centers/{centerId}/suspend", "suspend_center"),
			Map.entry("POST " + PLATFORM + "/centers/{centerId}/resume", "resume_center"),
			Map.entry("POST " + PLATFORM + "/centers/{centerId}/head", "issue_head"),
			Map.entry("GET " + PLATFORM + "/accounts", "list_staff_accounts"),
			Map.entry("GET " + PLATFORM + "/accounts/{accountId}", "get_staff_account"),
			Map.entry("POST " + PLATFORM + "/accounts/{accountId}/reset", "reset_head"),
			// 센터를 고른 업무
			Map.entry("GET " + CENTER + "/coaches", "list_coaches"),
			Map.entry("GET " + CENTER + "/coaches/{accountId}", "get_coach"),
			Map.entry("POST " + CENTER + "/coaches", "issue_coach"),
			Map.entry("PUT " + CENTER + "/coaches/{accountId}/permissions", "replace_coach_permissions"),
			Map.entry("POST " + CENTER + "/coaches/{accountId}/reset", "reset_coach"),
			Map.entry("POST " + CENTER + "/coaches/{accountId}/deactivate", "deactivate_coach"),
			Map.entry("POST " + CENTER + "/coaches/{accountId}/reactivate", "reactivate_coach"),
			Map.entry("GET " + CENTER + "/staff-history", "list_staff_history"),
			Map.entry("GET " + CENTER + "/activities", "list_activities"),
			Map.entry("GET " + CENTER + "/activities/{eventId}", "get_activity"),
			Map.entry("GET " + CENTER + "/join-requests", "list_join_requests"),
			Map.entry("GET " + CENTER + "/join-requests/pending-count", "count_join_requests"),
			Map.entry("GET " + CENTER + "/join-requests/{joinRequestId}/link-candidates", "list_link_candidates"),
			Map.entry("GET " + CENTER + "/join-requests/{joinRequestId}/link", "get_approved_link"),
			Map.entry("POST " + CENTER + "/join-requests/{joinRequestId}/approve", "approve_join"),
			Map.entry("POST " + CENTER + "/join-requests/{joinRequestId}/reject", "reject_join"),
			Map.entry("POST " + CENTER + "/members/query", "query_members"),
			Map.entry("GET " + CENTER + "/members/{centerMemberId}", "get_center_member"),
			Map.entry("POST " + CENTER + "/members/{centerMemberId}/disconnect", "admin_disconnect"),
			Map.entry("GET " + CENTER + "/class-types", "list_class_types"),
			Map.entry("POST " + CENTER + "/class-types", "create_class_type"),
			Map.entry("GET " + CENTER + "/classes", "list_admin_classes"),
			Map.entry("POST " + CENTER + "/classes", "create_class"),
			Map.entry("PATCH " + CENTER + "/classes/{classId}", "update_class"),
			Map.entry("PUT " + CENTER + "/classes/{classId}/capacity", "change_capacity"),
			Map.entry("POST " + CENTER + "/classes/{classId}/cancel", "cancel_class"),
			Map.entry("GET " + CENTER + "/classes/{classId}/roster", "get_class_roster"),
			Map.entry("POST " + CENTER + "/passes", "issue_pass"),
			Map.entry("POST " + CENTER + "/passes/{passId}/revoke", "revoke_pass"),
			Map.entry("PUT " + CENTER + "/passes/{passId}/end-date", "change_pass_end"),
			Map.entry("POST " + CENTER + "/passes/{passId}/use-adjustments", "adjust_uses"),
			Map.entry("POST " + CENTER + "/passes/{passId}/holds", "admin_create_hold"),
			Map.entry("POST " + CENTER + "/holds/{holdId}/cancel", "admin_cancel_hold"),
			Map.entry("POST " + CENTER + "/bookings", "admin_book"),
			Map.entry("POST " + CENTER + "/bookings/{bookingId}/cancel", "admin_cancel_booking"),
			Map.entry("POST " + CENTER + "/waitlist/{bookingId}/cancel", "admin_cancel_wait"),
			Map.entry("PUT " + CENTER + "/bookings/{bookingId}/attendance", "set_attendance"),
			Map.entry("GET " + CENTER + "/dashboard/today", "get_today_summary"),
			Map.entry("GET " + CENTER + "/announcements", "list_center_announcements"),
			Map.entry("GET " + CENTER + "/announcements/{announcementId}", "get_center_announcement"),
			Map.entry("POST " + CENTER + "/announcements", "publish_announcement"),
			Map.entry("PUT " + CENTER + "/announcements/{announcementId}", "update_announcement"),
			Map.entry("POST " + CENTER + "/announcements/{announcementId}/delete", "delete_announcement"),
			Map.entry("GET " + CENTER + "/settings", "get_center_settings"),
			Map.entry("PUT " + CENTER + "/settings", "update_center_settings"),
			Map.entry("GET " + CENTER + "/class-templates", "list_class_templates"),
			Map.entry("POST " + CENTER + "/class-templates", "create_class_template"),
			Map.entry("PUT " + CENTER + "/class-templates/{classTemplateId}", "update_class_template"),
			Map.entry("POST " + CENTER + "/class-templates/{classTemplateId}/delete", "delete_class_template"));

	/** 남기지 않는 요청. 본인 인증은 보안 기록(44)이 맡고 나머지는 센터 업무가 아니다. */
	public static final Set<String> EXCLUDED = Set.of(
			"POST /api/v1/admin/auth/login", "POST /api/v1/admin/auth/refresh", "POST /api/v1/admin/auth/logout",
			"POST /api/v1/admin/auth/password-check", "PUT /api/v1/admin/auth/password",
			"PUT /api/v1/admin/auth/initial-password", "GET /api/v1/admin/auth/me",
			"POST /api/v1/admin/auth/otp/enrollment", "POST /api/v1/admin/auth/otp/verify",
			"POST /api/v1/admin/auth/otp/replacements", "POST /api/v1/admin/auth/otp/replacements/confirm",
			"POST /api/v1/admin/auth/otp/replacements/cancel", "GET /api/v1/admin/auth/otp/status",
			// 직원 소속 확인. 앱 관리자에게는 늘 빈 목록이다
			"GET /api/v1/admin/me/centers",
			// 앞선 변경의 결과를 자동으로 다시 묻는 호출. 원 변경이 이미 남아 있다
			"POST /api/v1/command-results/query",
			// 자기 기록을 보는 조회. 남기면 볼 때마다 목록이 밀린다
			"GET " + PLATFORM + "/login-history", "GET " + PLATFORM + "/activity-history");

	private AppActivityRoutes() {
	}

}
