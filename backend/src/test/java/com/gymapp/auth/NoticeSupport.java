package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import tools.jackson.databind.JsonNode;

/** V33 공지와 알림 읽음 시험의 공통 도우미. 모든 호출은 실제 HTTP다. */
abstract class NoticeSupport extends CenterSuspensionSupport {

	static final String PUBLISH = "publish_announcement";

	static final String UPDATE = "update_announcement";

	static final String DELETE = "delete_announcement";

	static final String INBOX = "/api/v1/me/notifications";

	static Map<String, Object> notice(Object title, Object body, Object pinned) {
		return map("title", title, "body", body, "isPinned", pinned);
	}

	Reply publish(Admin actor, UUID c, Object title, Object body, Object pinned) throws Exception {
		return business(actor, c, PUBLISH, notice(title, body, pinned), UUID.randomUUID());
	}

	UUID publishOk(Admin actor, UUID c, String title, boolean pinned) throws Exception {
		JsonNode made = data(publish(actor, c, title, title + " 본문", pinned));
		assertThat(made.propertyNames()).containsExactly("announcementId");
		return UUID.fromString(made.path("announcementId").asString());
	}

	/** 수정 입력. X8에도 그대로 보낸다. */
	static Map<String, Object> edited(UUID g, Object title, Object body, Object pinned) {
		return map("announcementId", g, "title", title, "body", body, "isPinned", pinned);
	}

	Reply edit(Admin actor, UUID c, UUID g, String title, String body, boolean pinned) throws Exception {
		return business(actor, c, UPDATE, edited(g, title, body, pinned), UUID.randomUUID());
	}

	Reply erase(Admin actor, UUID c, UUID g) throws Exception {
		return business(actor, c, DELETE, map("announcementId", g), UUID.randomUUID());
	}

	static void gone(Reply reply) {
		assertFailure(reply, 409, "ANNOUNCEMENT_DELETED");
	}

	Reply notices(String token, UUID c) throws Exception {
		return call("GET", "/api/v1/centers/" + c + "/announcements", token, null);
	}

	Reply notice(String token, UUID c, UUID g) throws Exception {
		return call("GET", "/api/v1/centers/" + c + "/announcements/" + g, token, null);
	}

	Reply adminNotices(Admin who, UUID c) throws Exception {
		return call("GET", adminBase(c) + "/announcements", who.token(), null);
	}

	Reply adminNotice(Admin who, UUID c, UUID g) throws Exception {
		return call("GET", adminBase(c) + "/announcements/" + g, who.token(), null);
	}

	static Map<String, Object> scope(UUID c, UUID r) {
		return map("centerId", c, "requestId", r);
	}

	Reply read(String token, UUID c, UUID f, UUID r) throws Exception {
		return post(INBOX + "/" + f + "/read", token, scope(c, r));
	}

	Reply readAll(String token, UUID c, UUID r) throws Exception {
		return post(INBOX + "/read-all", token, scope(c, r));
	}

	JsonNode inbox(String token, UUID c) throws Exception {
		return data(call("GET", INBOX + (c == null ? "" : "?centerId=" + c), token, null));
	}

	static UUID idOf(Member m) throws Exception {
		return UUID.fromString(text("select member_id::text from app.center_members where id=?", m.centerMemberId()));
	}

	/** 그 회원에게 간 공지 알림 수. */
	static long told(UUID g, UUID member) throws Exception {
		return count("select count(*) from app.notifications where announcement_id=? and member_id=?", g, member);
	}

	static UUID noticeOf(UUID g, UUID member) throws Exception {
		return UUID.fromString(text("select id::text from app.notifications where announcement_id=? and member_id=?", g, member));
	}

	static List<String> ids(JsonNode rows, String key) {
		List<String> out = new ArrayList<>();
		rows.forEach(row -> out.add(row.path(key).asString()));
		return out;
	}

	static String readAt(UUID f) throws Exception {
		return text("select coalesce(read_at::text,'-') from app.notifications where id=?", f);
	}

	/** 09의 미읽음 표시가 28의 내용과 같은지 본다. */
	void assertBadgesMatchInbox(String token) throws Exception {
		JsonNode mine = data(myCenters(token));
		boolean global = false;
		for (JsonNode n : inbox(token, null)) {
			global |= n.path("readAt").isNull();
		}
		assertThat(mine.path("globalUnread").asBoolean()).isEqualTo(global);
		for (JsonNode center : mine.path("active")) {
			boolean unread = false;
			for (JsonNode n : inbox(token, UUID.fromString(center.path("centerId").asString()))) {
				unread |= n.path("readAt").isNull() && !List.of("registration", "disconnected").contains(n.path("kind").asString());
			}
			assertThat(center.path("hasUnread").asBoolean()).isEqualTo(unread);
		}
	}

}
