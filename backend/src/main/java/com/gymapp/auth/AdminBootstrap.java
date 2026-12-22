package com.gymapp.auth;

import java.io.Console;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/** HTTP·Flyway·예약 작업을 기동하지 않는 Spring JDBC 운영 명령. DB 계정은 운영 전용 SET ROLE 권한이 필요하다. */
public final class AdminBootstrap {

	private AdminBootstrap() {}

	public static void run(String[] args) {
		Console console = System.console();
		if (args.length != 2 || !("create".equals(args[1]) || "recover".equals(args[1])) || console == null) {
			throw new IllegalArgumentException("대화형 콘솔에서 admin-bootstrap create 또는 recover를 실행하세요");
		}
		String id = console.readLine("관리자 아이디 > ");
		char[] db = console.readPassword("운영 DB 비밀번호 > ");
		char[] password = console.readPassword("새 비밀번호 > ");
		char[] confirmation = console.readPassword("새 비밀번호 확인 > ");
		try {
			if (id == null || db == null || password == null || !Arrays.equals(password, confirmation)) {
				throw new IllegalArgumentException("입력 취소 또는 비밀번호 불일치");
			}
			try (Connection connection = DriverManager.getConnection(System.getenv("GYM_OPERATOR_DB_URL"),
					System.getenv("GYM_OPERATOR_DB_USER"), new String(db))) {
				execute(connection, id, new String(password), "recover".equals(args[1]));
				console.printf("처리 완료%n");
			}
		}
		catch (SQLException | RuntimeException ex) {
			throw new IllegalStateException("운영 DB 접속·역할, 아이디·비밀번호 규칙과 최초 발급 또는 단독 복구 조건을 확인하세요");
		}
		finally {
			if (db != null) Arrays.fill(db, '\0');
			if (password != null) Arrays.fill(password, '\0');
			if (confirmation != null) Arrays.fill(confirmation, '\0');
		}
	}

	static UUID execute(Connection connection, String raw, String password, boolean recover) throws SQLException {
		String login = AdminAuthService.normalize(raw);
		if (login == null || !new PasswordPolicy().isAcceptable(password)) {
			throw new IllegalArgumentException("아이디 또는 비밀번호 오류");
		}
		String hash = new BCryptPasswordEncoder(12).encode(password);
		connection.setAutoCommit(false);
		try {
			JdbcClient jdbc = JdbcClient.create(new SingleConnectionDataSource(connection, true));
			jdbc.sql("set local role gym_op_bootstrap").update();
			UUID result = jdbc.sql("select private.bootstrap_app_admin(?,?,?)")
				.params(login, hash, recover).query(UUID.class).single();
			connection.commit();
			return result;
		}
		catch (SQLException | RuntimeException e) {
			connection.rollback();
			throw e;
		}
	}
}
