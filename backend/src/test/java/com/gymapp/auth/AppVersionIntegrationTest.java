package com.gymapp.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class AppVersionIntegrationTest extends CenterIntegrationTestSupport {

	private static final String PATH = "/api/v1/app-versions/";

	private static void publish(String platform, int min, int latest, String url) throws SQLException {
		try (Connection c = deployConnection()) {
			c.setAutoCommit(false);
			exec(c, "set local role gym_op_release");
			exec(c, "select private.release_version(?, ?, ?, ?)", platform, min, latest, url);
			c.commit();
		}
	}

	@Test
	void publicLookupUsesOnlyPublishedPlatformAndFourFields() throws Exception {
		Reply missing = call("GET", PATH + "ios", null, null);
		assertFailure(missing, 503, "TEMPORARILY_UNAVAILABLE");
		assertThat(missing.body().path("error").path("retryable").asBoolean()).isTrue();
		for (String bad : List.of("IOS", "windows", "ios?build=11", "android?platform=ios")) {
			assertFailure(call("GET", PATH + bad, null, null), 400, "INVALID_INPUT");
		}
		for (String os : List.of("ios", "android")) {
			String url = "https://example.invalid/" + os;
			int min = os.equals("ios") ? 0 : 10;
			int latest = os.equals("ios") ? 0 : 12;
			publish(os, min, latest, url);
			Reply read = call("GET", PATH + os, null, null);
			assertThat(read.status()).isEqualTo(200);
			assertThat(read.data()).isEqualTo(this.objectMapper.valueToTree(Map.of("platform", os, "minimumBuild", min,
					"latestBuild", latest, "storeUrl", url)));
			assertThat(call("GET", PATH + os, newAdmin(null).token(), null).data()).isEqualTo(read.data());
			assertThat(call("GET", PATH + os, "invalid", null).data()).isEqualTo(read.data());
		}
		publish("ios", 1, 1, "https://example.invalid/store");
		String updated = text("select updated_at from api.app_versions where platform='ios'");
		publish("ios", 1, 1, "https://example.invalid/store");
		assertThat(text("select updated_at from api.app_versions where platform='ios'")).isEqualTo(updated);
		assertThatThrownBy(() -> publish("ios", 0, 0, "url")).isInstanceOf(SQLException.class)
			.extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("GA005");
		assertThat(call("GET", PATH + "ios", null, null).data().path("latestBuild").asInt()).isOne();
		assertThat(call("GET", PATH + "android", null, null).data().path("latestBuild").asInt()).isEqualTo(12);
		assertFailure(post(PATH + "ios", null, Map.of()), 401, "SESSION_INVALID");
	}

	@Test
	void releaseRejectsBadBoundsPlatformAndBlankAddress() {
		for (RunnableSql bad : List.<RunnableSql>of(() -> publish("android", -1, 5, "url"),
				() -> publish("ios", 6, 5, "url"), () -> publish("web", 1, 2, "url"),
				() -> publish("ios", 1, 2, " \t "))) {
			assertThatThrownBy(bad::run).isInstanceOf(SQLException.class)
				.extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("GA002");
		}
	}

	@FunctionalInterface
	interface RunnableSql {
		void run() throws SQLException;
	}

	@Test
	void runtimeCannotPublishOrReadPrivateColumnsAndHelpers() throws Exception {
		try (Connection c = appConnection()) {
			exec(c, "select platform, minimum_build, latest_build, store_url from api.app_versions");
			for (String sql : List.of("select * from api.app_versions", "select created_at from api.app_versions",
					"select updated_at from api.app_versions", "update api.app_versions set latest_build=5",
					"select private.release_version('ios', 0, 9, 'url')", "set role gym_op_release",
					"select private.profile_input('{}')", "select * from app.notifications",
					"update app.members set name='임의'")) {
				assertThatThrownBy(() -> exec(c, sql)).as(sql).isInstanceOf(SQLException.class)
					.extracting(e -> ((SQLException) e).getSQLState()).isEqualTo("42501");
			}
		}
		assertThat(count("select count(*) from pg_class where oid='api.app_versions'::regclass "
				+ "and relrowsecurity and relforcerowsecurity and relowner='gym_deploy'::regrole")).isOne();
		assertThat(count("""
				select count(*) from pg_roles where rolname in ('gym_member_write', 'gym_inbox_read',
				'gym_op_release', 'gym_release_publish') and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper
				or rolcreaterole or rolcreatedb or has_schema_privilege(rolname,'private','CREATE'))""")).isEqualTo(4);
		assertThat(count("""
				select count(*) from pg_proc p where pronamespace='private'::regnamespace
				and proname in ('list_notifications','update_profile','release_version')
				and prosecdef and proconfig @> array['search_path=""']
				and has_function_privilege('gym_app',p.oid,'execute') = (proname <> 'release_version')
				and has_function_privilege('gym_op_release',p.oid,'execute') = (proname = 'release_version')"""))
			.isEqualTo(3);
	}

}
