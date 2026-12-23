package com.gymapp.seed;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.gymapp.GymBackendApplication;
import com.gymapp.auth.OtpPurpose;
import com.gymapp.auth.PhoneNumbers;
import com.gymapp.auth.sms.FakeSmsSender;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 로컬 DB에 시험 자료를 넣는 도구(backend/README.md "시험 자료 넣기"). {@code gradlew seedLocal}로 실행한다. 별도 소스 폴더라 배포용
 * jar에 들어가지 않는다.
 *
 * <p>local 프로필의 서버를 이 프로세스 안에 빈 포트로 잠깐 띄우고 앱·관리자 웹과 같은 HTTP 업무를 부른다. 지난 수업의 예약은 이 서버의
 * 시계만 며칠 앞으로 돌려 만든다. 부를 업무가 없는 약관·앱 버전·첫 앱 관리자·센터·최고 관리자만 DB에 직접 넣는다.
 */
public final class LocalSeed {

	/** 로컬 전용이다. 공개 저장소에 있으므로 비밀이 아니고 운영에서 쓰지 않는다. */
	static final String PASSWORD = "Local123!";

	static final UUID CENTER_A = UUID.fromString("00000000-0000-4000-8000-00000000c001");

	static final UUID CENTER_B = UUID.fromString("00000000-0000-4000-8000-00000000c002");

	static final String APP_ADMIN = "local-app-admin";

	static final String HEAD_A = "local-head-1";

	static final String HEAD_B = "local-head-2";

	static final String COACH = "local-coach";

	static final String MEMBER_BOTH = "01000000011";

	static final String MEMBER_ONE = "01000000012";

	static final String MEMBER_PENDING = "01000000013";

	static final String MEMBER_NONE = "01000000014";

	/** 앞으로 채울 날 수. */
	static final int DAYS = 14;

	private static final ZoneId SEOUL = ZoneId.of(GymBackendApplication.SERVICE_TIME_ZONE);

	/** 접속할 곳을 바꾸는 인자(?PGHOST= 등)나 여러 주소를 적은 URL도 거절한다. */
	private static final Pattern LOCAL_DB = Pattern
		.compile("jdbc:postgresql://(127\\.0\\.0\\.1|localhost)(:[0-9]+)?/[A-Za-z0-9_-]+");

	/** 사용자에게 그대로 보여 줄 이유. */
	static final class Stopped extends RuntimeException {

		Stopped(String message) {
			super(message);
		}

	}

	/** 지난 수업을 예약하는 동안만 과거로 돌리는 서버 시계. */
	private static final class ShiftedClock extends Clock {

		private volatile Duration back = Duration.ZERO;

		@Override
		public ZoneId getZone() {
			return SEOUL;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.offset(Clock.system(zone), this.back.negated());
		}

		@Override
		public Instant instant() {
			return Instant.now().minus(this.back);
		}

	}

	private final ShiftedClock clock;

	private final JdbcClient db;

	private final Connection connection;

	private final PasswordEncoder passwords;

	private final FakeSmsSender sms;

	private final ObjectMapper json;

	private final String base;

	private final HttpClient http = HttpClient.newHttpClient();

	private final LocalDate today = LocalDate.now(SEOUL);

	private LocalSeed(ConfigurableApplicationContext app, ShiftedClock clock, Connection connection) {
		this.clock = clock;
		this.connection = connection;
		this.db = JdbcClient.create(new SingleConnectionDataSource(connection, true));
		this.passwords = app.getBean(PasswordEncoder.class);
		this.sms = app.getBean(FakeSmsSender.class);
		this.json = app.getBean(ObjectMapper.class);
		this.base = "http://127.0.0.1:" + app.getEnvironment().getProperty("local.server.port") + "/api/v1";
	}

	public static void main(String[] args) {
		TimeZone.setDefault(TimeZone.getTimeZone(SEOUL));
		try {
			// 결과만 보이게 서버 로그를 줄인다. 실패 원인은 아래에서 적는다.
			List<String> all = new ArrayList<>(List.of("--logging.level.root=warn", "--logging.level.com.gymapp.auth.sms=warn",
					"--logging.level.org.springframework.boot.SpringApplication=off"));
			all.addAll(List.of(args));
			System.out.println(run(all.toArray(String[]::new)));
		}
		catch (Exception ex) {
			Throwable cause = ex;
			while (!(cause instanceof Stopped) && cause.getCause() != null) {
				cause = cause.getCause();
			}
			System.out.println();
			System.out.println(cause instanceof Stopped ? "멈춤: " + cause.getMessage()
					: "실패: " + cause + System.lineSeparator()
							+ "DB가 켜져 있는지(docker compose up -d) 확인하세요. 중간에 멈췄다면 backend/README.md의 \"처음 상태로 되돌리기\"를 보세요.");
			System.exit(1);
		}
	}

	/** 자료를 넣고 화면에 보여 줄 안내를 돌려준다. */
	static String run(String... args) throws Exception {
		ShiftedClock clock = new ShiftedClock();
		SpringApplication app = new SpringApplication(GymBackendApplication.class);
		app.setDefaultProperties(Map.of("spring.profiles.active", "local"));
		// 빈을 만들기 전, 곧 Flyway가 DB에 접속하기 전에 확인한다.
		app.addInitializers(context -> {
			requireLocal(context.getEnvironment());
			((GenericApplicationContext) context).registerBean("seedClock", Clock.class, () -> clock,
					bean -> bean.setPrimary(true));
		});
		List<String> all = new ArrayList<>(List.of(args));
		all.addAll(List.of("--server.port=0", "--server.address=127.0.0.1", "--gym.jobs.enabled=false",
				"--gym.push.enabled=false", "--spring.main.banner-mode=off"));
		try (ConfigurableApplicationContext context = app.run(all.toArray(String[]::new))) {
			ConfigurableEnvironment env = context.getEnvironment();
			try (Connection c = DriverManager.getConnection(env.getProperty("spring.datasource.url"),
					env.getProperty("spring.flyway.user"), env.getProperty("spring.flyway.password"))) {
				return new LocalSeed(context, clock, c).seed();
			}
		}
	}

	static void requireLocal(ConfigurableEnvironment env) {
		if (!List.of(env.getActiveProfiles()).equals(List.of("local"))) {
			throw new Stopped("local 프로필에서만 쓸 수 있습니다. 아무것도 넣지 않았습니다. 지금 프로필: "
					+ String.join(",", env.getActiveProfiles()));
		}
		for (String key : List.of("spring.datasource.url", "spring.datasource.hikari.jdbc-url", "spring.flyway.url")) {
			String url = env.getProperty(key);
			if (url == null ? key.equals("spring.datasource.url") : !LOCAL_DB.matcher(url).matches()) {
				throw new Stopped("이 PC의 DB(127.0.0.1 또는 localhost)에만 쓸 수 있습니다. 아무것도 넣지 않았습니다. 설정: " + key);
			}
		}
	}

	private String seed() throws Exception {
		boolean exists = count("select count(*) from app.centers where id in (?, ?)", CENTER_A, CENTER_B) > 0;
		// 코치는 맨 마지막에 만든다. 코치가 있으면 처음 넣기가 끝까지 간 것이다.
		boolean finished = count("select count(*) from private.accounts where login_id = ?", COACH) > 0;
		if (exists != finished || !exists && count("""
				select count(*) from private.accounts where login_id in (?, ?) or phone in (?, ?, ?, ?)""", HEAD_A, HEAD_B,
				normalized(MEMBER_BOTH), normalized(MEMBER_ONE), normalized(MEMBER_PENDING), normalized(MEMBER_NONE)) > 0) {
			throw new Stopped("앞선 실행이 중간에 멈췄거나, 이 도구가 쓰는 번호·아이디로 만든 계정이 이미 있습니다. 더 넣지 않았습니다. "
					+ "backend/README.md의 \"처음 상태로 되돌리기\"를 보세요.");
		}
		String appAdmin = base();
		StringBuilder out = new StringBuilder(System.lineSeparator());
		if (exists) {
			line(out, "시험 자료가 이미 있어 그대로 두었습니다.");
			line(out, fill(CENTER_A, HEAD_A));
			line(out, fill(CENTER_B, HEAD_B));
		}
		else {
			create();
			line(out, "시험 자료를 넣었습니다.");
		}
		line(out, "");
		line(out, "비밀번호는 모두 " + PASSWORD + " (로컬 전용. 직접 바꿨다면 바꾼 값)");
		line(out, "");
		line(out, "회원 앱");
		line(out, "  010-0000-0011    두 센터에 등록된 회원 (센터 전환)");
		line(out, "  010-0000-0012    한강 필라테스에만 등록된 회원");
		line(out, "  010-0000-0013    한강 필라테스의 등록 승인을 기다리는 회원");
		line(out, "  010-0000-0014    등록한 센터가 없는 회원");
		line(out, "  010-0000-0001    비어 있음. 가입 화면 시험용 (인증번호 123456)");
		line(out, "관리자 웹");
		line(out, "  local-head-1     한강 필라테스 최고 관리자");
		line(out, "  local-head-2     남산 피트니스 최고 관리자");
		line(out, "  local-coach      한강 필라테스 코치");
		line(out, APP_ADMIN.equals(appAdmin) ? "  local-app-admin  앱 관리자 (첫 로그인 때 인증 앱으로 QR 등록)"
				: "  앱 관리자는 이미 있던 " + appAdmin + " 계정을 그대로 씁니다 (비밀번호도 그대로)");
		return out.toString();
	}

	// ---------------------------------------------------------------- DB에 직접 넣는 것

	/** 없는 것만 채운다. 약관은 terms-site/manifest.json과 같은 ID·버전·시각이다. 앱 관리자의 아이디를 돌려준다. */
	private String base() throws SQLException {
		return inTransaction(() -> {
			for (String[] t : new String[][] { { "service", "042e5d4d-51ea-4faf-9a44-51f4531efe5a" },
					{ "privacy", "0861315f-7604-4323-be10-66da2ebb1ccb" },
					{ "center_share", "52b48922-f281-4510-9052-34e70f50a4b9" } }) {
				this.db.sql("""
						insert into app.terms (id, kind, version, document_url, effective_at, is_required)
						select ?::uuid, ?, 'test-1', ?, '2026-12-17T00:00:00Z', true
						 where not exists (select 1 from app.terms where kind = ? and effective_at <= now())""")
					.params(t[1], t[0], "http://127.0.0.1:8790/terms/" + t[0] + "/" + t[1] + ".html", t[0])
					.update();
			}
			for (String platform : List.of("ios", "android")) {
				if (count("select count(*) from api.app_versions where platform = ?", platform) == 0) {
					as("gym_op_release", "select private.release_version(?, 1, 1, ?)", platform,
							"https://example.invalid/store/" + platform);
				}
			}
			if (count("select count(*) from private.app_admins") == 0) {
				as("gym_op_bootstrap", "select private.bootstrap_app_admin(?, ?, false, false)", APP_ADMIN,
						this.passwords.encode(PASSWORD));
			}
			return this.db.sql("""
					select k.login_id from private.app_admins a join private.accounts k on k.id = a.account_id
					 order by a.revoked_at desc nulls first, a.granted_at limit 1""").query(String.class).single();
		});
	}

	/** 센터(O2)와 최고 관리자. 앱 관리자는 인증 앱을 등록해야 업무를 할 수 있어 HTTP로 만들지 않는다. */
	private void center(UUID id, String name, String address, String description, String head) throws SQLException {
		inTransaction(() -> {
			as("gym_op_center", "select private.provision_center(?, ?, ?, '02-0000-0000', ?, ?, 10080, 60, 120, 60, 5)", id,
					name, address, "평일 06:00~22:00, 주말 09:00~18:00", description);
			UUID account = this.db.sql("select private.new_admin_account(?, ?, false, now())")
				.params(head, this.passwords.encode(PASSWORD))
				.query(UUID.class)
				.single();
			this.db.sql("insert into private.admin_memberships (account_id, center_id, role) values (?, ?, 'head')")
				.params(account, id)
				.update();
			as("gym_op_admin", "select private.grant_admin(?, ?, ?)", id, account, UUID.randomUUID());
			return null;
		});
	}

	private interface Work<T> {

		T run() throws SQLException;

	}

	private <T> T inTransaction(Work<T> work) throws SQLException {
		this.connection.setAutoCommit(false);
		try {
			T result = work.run();
			this.connection.commit();
			return result;
		}
		catch (SQLException | RuntimeException ex) {
			this.connection.rollback();
			throw ex;
		}
		finally {
			this.connection.setAutoCommit(true);
		}
	}

	/** 운영 함수를 그 함수의 실행 역할로 부른다. */
	private void as(String role, String call, Object... params) {
		this.db.sql("set local role " + role).update();
		this.db.sql(call).params(params).query((rs, n) -> 1).list();
		this.db.sql("reset role").update();
	}

	private long count(String sql, Object... params) {
		return this.db.sql(sql).params(params).query(Long.class).single();
	}

	// ---------------------------------------------------------------- HTTP 업무로 만드는 것

	private void create() throws Exception {
		String both = signUp(MEMBER_BOTH, "김하나", "1994-03-12", "female");
		String one = signUp(MEMBER_ONE, "이두리", "1989-11-02", "male");
		String pending = signUp(MEMBER_PENDING, "박새봄", "2001-07-25", "female");
		String none = signUp(MEMBER_NONE, "최나래", "1998-01-30", "female");
		center(CENTER_A, "한강 필라테스", "서울시 시험구 강변로 1", "로컬 시험용 센터입니다. 필라테스와 요가 수업을 합니다.", HEAD_A);
		center(CENTER_B, "남산 피트니스", "서울시 시험구 남산로 2", "로컬 시험용 센터입니다. 그룹 트레이닝 수업을 합니다.", HEAD_B);
		String headA = adminLogin(HEAD_A);
		String headB = adminLogin(HEAD_B);
		String a = "/admin/centers/" + CENTER_A;
		String b = "/admin/centers/" + CENTER_B;

		// 닷새 전: 등록, 수강권, 지난 수업과 그 예약
		this.clock.back = Duration.ofDays(5);
		String pilates = created(headA, a + "/class-types", "classTypeId", "name", "필라테스");
		String yoga = created(headA, a + "/class-types", "classTypeId", "name", "요가");
		String training = created(headB, b + "/class-types", "classTypeId", "name", "그룹 트레이닝");
		String bothInA = register(both, headA, CENTER_A);
		String oneInA = register(one, headA, CENTER_A);
		String bothInB = register(both, headB, CENTER_B);
		String bothPassA = pass(headA, a, bothInA, "3개월 자유이용권", null, List.of(pilates, yoga));
		String onePass = pass(headA, a, oneInA, "필라테스·요가 20회권", 20, List.of(pilates, yoga));
		String bothPassB = pass(headB, b, bothInB, "그룹 트레이닝 10회권", 10, List.of(training));
		String past1 = lesson(headA, a, pilates, "저녁 필라테스", this.today.minusDays(3), 19, 8, 5);
		String past2 = lesson(headA, a, yoga, "아침 요가", this.today.minusDays(1), 7, 8, 5);
		String todays = lesson(headA, a, yoga, "새벽 요가", this.today, 7, 8, 5);
		String past3 = lesson(headB, b, training, "저녁 그룹 트레이닝", this.today.minusDays(2), 19, 10, 5);
		String attended = book(both, past1, bothPassA);
		String absent = book(one, past1, onePass);
		book(both, past2, bothPassA);
		book(both, todays, bothPassA);
		String attendedB = book(both, past3, bothPassB);

		// 지금: 출석, 앞으로의 수업과 예약·대기, 공지, 기다리는 신청
		this.clock.back = Duration.ZERO;
		attendance(headA, a, attended, "present");
		attendance(headA, a, absent, "absent");
		attendance(headB, b, attendedB, "present");
		fill(headA, CENTER_A);
		fill(headB, CENTER_B);
		String waiting = lesson(headA, a, pilates, "소수 정예 필라테스 (꽉 참)", this.today.plusDays(2), 15, 1, 3);
		book(one, waiting, onePass);
		post(both, "/waitlist", "classId", waiting, "passId", bothPassA);
		String full = lesson(headA, a, yoga, "소수 정예 요가 (꽉 참)", this.today.plusDays(3), 15, 1, 3);
		book(one, full, onePass);
		book(both, classAt(CENTER_A, this.today.plusDays(1), 19), bothPassA);
		book(both, classAt(CENTER_B, this.today.plusDays(4), 19), bothPassB);
		String cancelled = book(both, classAt(CENTER_B, this.today.plusDays(5), 19), bothPassB);
		post(both, "/bookings/" + cancelled + "/cancel");
		post(headA, a + "/announcements", "title", "연말 운영 안내", "body",
				"12월 31일은 오후 6시까지 운영합니다.\n1월 1일은 쉽니다.", "isPinned", true);
		post(headA, a + "/announcements", "title", "탈의실 공사 안내", "body", "이번 주말에 탈의실을 고칩니다. 불편을 드려 죄송합니다.",
				"isPinned", false);
		post(headB, b + "/announcements", "title", "새 수업을 열었어요", "body", "매일 저녁 7시 그룹 트레이닝에서 만나요.", "isPinned", false);
		join(pending, CENTER_A);

		// 이 계정이 있으면 끝까지 간 것으로 본다. 다른 단계를 이 뒤에 두지 않는다.
		JsonNode coach = post(headA, a + "/coaches", "loginId", COACH, "permissions",
				List.of("schedule_read", "roster_read", "attendance_write", "notice_read"));
		String first = call("POST", null, "/admin/auth/login",
				Map.of("loginId", COACH, "password", coach.path("temporaryPassword").asString())).path("accessToken").asString();
		call("PUT", first, "/admin/auth/initial-password", Map.of("password", PASSWORD));
		for (String member : List.of(both, one, pending, none)) {
			post(member, "/auth/logout", "deviceId", null);
		}
		adminLogout(headA);
		adminLogout(headB);
	}

	/** 수업이 하나도 없는 날에만 하루치 수업을 만든다. 만든 날 수를 돌려준다. */
	private int fill(String token, UUID center) throws Exception {
		String path = "/admin/centers/" + center;
		int days = 0;
		for (int i = 1; i <= DAYS; i++) {
			LocalDate day = this.today.plusDays(i);
			if (count("""
					select count(*) from app.classes
					 where center_id = ? and (starts_at at time zone 'Asia/Seoul')::date = ?""", center, day) > 0) {
				continue;
			}
			if (center.equals(CENTER_A)) {
				lesson(token, path, classType(center, "필라테스"), "아침 필라테스", day, 10, 8, 5);
				lesson(token, path, classType(center, "요가"), "저녁 요가", day, 19, 6, 5);
			}
			else {
				lesson(token, path, classType(center, "그룹 트레이닝"), "저녁 그룹 트레이닝", day, 19, 10, 5);
			}
			days++;
		}
		return days;
	}

	/** 다시 실행할 때. 비밀번호를 바꿨거나 센터를 정지했으면 채우지 않고 알려만 준다. */
	private String fill(UUID center, String head) throws SQLException {
		String name = this.db.sql("select name from app.centers where id = ?").param(center).query(String.class).single();
		try {
			String token = adminLogin(head);
			int days = fill(token, center);
			adminLogout(token);
			return "  " + name + ": " + (days == 0 ? "앞으로 " + DAYS + "일의 수업이 모두 있습니다."
					: "수업이 없던 " + days + "일에 수업을 채웠습니다.");
		}
		catch (Exception ex) {
			return "  " + name + ": 수업을 더 채우지 못했습니다. " + head + "의 비밀번호나 센터 상태를 바꿨는지 보세요. (" + ex.getMessage() + ")";
		}
	}

	private String classType(UUID center, String name) {
		return this.db.sql("select id::text from app.class_types where center_id = ? and name = ? order by created_at limit 1")
			.params(center, name)
			.query(String.class)
			.single();
	}

	private String classAt(UUID center, LocalDate day, int hour) {
		return this.db.sql("select id::text from app.classes where center_id = ? and starts_at = ?::timestamptz")
			.params(center, at(day, hour))
			.query(String.class)
			.single();
	}

	private String signUp(String phone, String name, String birth, String gender) throws Exception {
		call("POST", null, "/auth/otp", Map.of("phone", phone, "purpose", OtpPurpose.SIGN_IN.value()));
		String code = this.sms.lastCode(normalized(phone), OtpPurpose.SIGN_IN).orElseThrow();
		String token = call("POST", null, "/auth/otp/verify",
				Map.of("phone", phone, "code", code, "purpose", OtpPurpose.SIGN_IN.value())).path("accessToken").asString();
		call("PUT", token, "/auth/password", Map.of("password", PASSWORD));
		post(token, "/me/signup", "name", name, "birthDate", birth, "gender", gender, "termIds",
				List.of(currentTerm("service"), currentTerm("privacy")));
		return token;
	}

	private String currentTerm(String kind) {
		return this.db.sql("select id::text from app.terms where kind = ? and effective_at <= ?::timestamptz "
				+ "order by effective_at desc limit 1")
			.params(kind, this.clock.instant().toString())
			.query(String.class)
			.optional()
			.orElseThrow(() -> new Stopped("현행 약관이 없습니다: " + kind));
	}

	private String adminLogin(String loginId) throws Exception {
		return call("POST", null, "/admin/auth/login", Map.of("loginId", loginId, "password", PASSWORD)).path("accessToken")
			.asString();
	}

	private void adminLogout(String token) throws Exception {
		call("POST", token, "/admin/auth/logout", Map.of());
	}

	private String join(String member, UUID center) throws Exception {
		return created(member, "/centers/" + center + "/join-requests", "joinRequestId", "termId",
				currentTerm("center_share"));
	}

	/** 신청 → 검토 → 승인. 센터 회원 ID를 돌려준다. */
	private String register(String member, String head, UUID center) throws Exception {
		String request = "/admin/centers/" + center + "/join-requests/" + join(member, center);
		String review = call("GET", head, request + "/link-candidates", null).path("review").asString();
		post(head, request + "/approve", "mode", "new", "review", review, "centerMemberId", null, "previousSnapshotId", null,
				"confirmed", true);
		return call("GET", head, request + "/link", null).path("centerMemberId").asString();
	}

	/** uses가 없으면 기간권이다. */
	private String pass(String head, String center, String member, String name, Integer uses, List<String> types)
			throws Exception {
		return created(head, center + "/passes", "passId", "centerMemberId", member, "name", name, "kind",
				uses == null ? "unlimited" : "count", "startsOn", this.today.minusDays(5).toString(), "endsOn",
				this.today.plusDays(85).toString(), "totalUses", uses, "cancelLimit", uses == null ? null : 5, "holdDaysLimit",
				14, "holdCountLimit", 2, "classTypeIds", types);
	}

	private String lesson(String head, String center, String type, String title, LocalDate day, int hour, int capacity,
			int waitCapacity) throws Exception {
		return created(head, center + "/classes", "classId", "classTypeId", type, "title", title, "description",
				"로컬 시험용 수업입니다. 편한 옷과 물을 준비해 주세요.", "instructorName", "시험 강사", "startsAt", at(day, hour), "endsAt",
				at(day, hour).replace(":00:00+", ":50:00+"), "capacity", capacity, "isVisible", true, "waitCapacity",
				waitCapacity);
	}

	private String book(String member, String lesson, String pass) throws Exception {
		return created(member, "/bookings", "bookingId", "classId", lesson, "passId", pass);
	}

	private void attendance(String head, String center, String booking, String value) throws Exception {
		call("PUT", head, center + "/bookings/" + booking + "/attendance",
				Map.of("attendance", value, "requestId", UUID.randomUUID().toString()));
	}

	private static String at(LocalDate day, int hour) {
		return day + "T" + LocalTime.of(hour, 0) + ":00+09:00";
	}

	private static String normalized(String phone) {
		return PhoneNumbers.normalize(phone);
	}

	private String created(String token, String path, String key, Object... body) throws Exception {
		return post(token, path, body).path(key).asString();
	}

	/** body는 이름과 값을 번갈아 적는다. requestId는 여기서 붙인다. */
	private JsonNode post(String token, String path, Object... body) throws Exception {
		Map<String, Object> map = new LinkedHashMap<>();
		for (int i = 0; i < body.length; i += 2) {
			map.put((String) body[i], body[i + 1]);
		}
		map.put("requestId", UUID.randomUUID().toString());
		return call("POST", token, path, map);
	}

	private JsonNode call(String method, String token, String path, Map<String, Object> body)
			throws IOException, InterruptedException {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(this.base + path))
			.header("Content-Type", "application/json")
			.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
					: HttpRequest.BodyPublishers.ofString(this.json.writeValueAsString(body)));
		if (token != null) {
			request.header("Authorization", "Bearer " + token);
		}
		if (path.startsWith("/admin/auth/")) {
			request.header("Origin", "http://localhost:5173").header("X-Admin-Request", "1");
		}
		HttpResponse<String> response = this.http.send(request.build(), HttpResponse.BodyHandlers.ofString());
		JsonNode reply = this.json.readTree(response.body());
		if (response.statusCode() != 200) {
			throw new IllegalStateException(method + " " + path + " → " + response.statusCode() + " "
					+ reply.path("error").path("code").asString());
		}
		return reply.path("data");
	}

	private static void line(StringBuilder out, String text) {
		out.append(text).append(System.lineSeparator());
	}

}
