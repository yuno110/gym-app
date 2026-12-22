package com.gymapp.auth;

import java.io.Console;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/** HTTP·Flyway·예약 작업을 기동하지 않는 Spring JDBC 운영 명령. DB 계정은 운영 전용 SET ROLE 권한이 필요하다. */
public final class AdminBootstrap {

	enum Command {
		CREATE, RECOVER, RESET_OTP;

		/** 정한 세 형태가 아니면 null. */
		static Command parse(String[] args) {
			return switch (List.of(args).subList(1, args.length)) {
				case List<String> a when a.equals(List.of("create")) -> CREATE;
				case List<String> a when a.equals(List.of("recover")) -> RECOVER;
				case List<String> a when a.equals(List.of("recover", "--reset-otp")) -> RESET_OTP;
				default -> null;
			};
		}
	}

	private AdminBootstrap() {}

	public static void run(String[] args) {
		Console console = System.console();
		Command command = Command.parse(args);
		if (command == null || console == null) {
			throw new IllegalArgumentException(
					"대화형 콘솔에서 admin-bootstrap create, recover 또는 recover --reset-otp를 실행하세요");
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
				execute(connection, id, new String(password), command != Command.CREATE, command == Command.RESET_OTP);
				console.printf(command == Command.RESET_OTP ? "ENROLL_REQUIRED%n" : "처리 완료%n");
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
		return execute(connection, raw, password, recover, false);
	}

	/** resetOtp는 인증 앱 등록까지 지운다. 다음 로그인은 등록부터 다시 한다. */
	static UUID execute(Connection connection, String raw, String password, boolean recover, boolean resetOtp)
			throws SQLException {
		String login = AdminAuthService.normalize(raw);
		if (login == null || !new PasswordPolicy().isAcceptable(password)) {
			throw new IllegalArgumentException("아이디 또는 비밀번호 오류");
		}
		String hash = new BCryptPasswordEncoder(12).encode(password);
		connection.setAutoCommit(false);
		try {
			JdbcClient jdbc = JdbcClient.create(new SingleConnectionDataSource(connection, true));
			jdbc.sql("set local role gym_op_bootstrap").update();
			UUID result = jdbc.sql("select private.bootstrap_app_admin(?,?,?,?)")
				.params(login, hash, recover, resetOtp).query(UUID.class).single();
			connection.commit();
			return result;
		}
		catch (SQLException | RuntimeException e) {
			connection.rollback();
			throw e;
		}
	}
}
