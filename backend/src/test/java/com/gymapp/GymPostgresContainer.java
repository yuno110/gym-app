package com.gymapp;

import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import org.testcontainers.utility.MountableFile;

/**
 * 시험용 일회용 PostgreSQL 17 컨테이너(개발용 compose 컨테이너와 별개, local-setup 로컬 골격 실행 5).
 *
 * <p>compose.yaml 과 같은 구성을 쓴다: DB {@code gym}, 배포 계정 {@code postgres}, 같은 initdb 스크립트로
 * 앱 접속 역할 {@code gym_app} 을 만들고, 시간대 Asia/Seoul. 시험 JVM 하나에서 한 번만 띄운다.
 */
public final class GymPostgresContainer {

	public static final String IMAGE = "postgres:17";
	public static final String DATABASE = "gym";
	public static final String DEPLOY_USER = "postgres";
	public static final String DEPLOY_PASSWORD = "gym_test_admin";
	public static final String APP_USER = "gym_app";
	public static final String APP_PASSWORD = "gym_app_test";

	@SuppressWarnings("resource")
	public static final PostgreSQLContainer INSTANCE = new PostgreSQLContainer(DockerImageName.parse(IMAGE))
		.withDatabaseName(DATABASE)
		.withUsername(DEPLOY_USER)
		.withPassword(DEPLOY_PASSWORD)
		.withEnv("GYM_APP_DB_PASSWORD", APP_PASSWORD)
		.withEnv("TZ", "Asia/Seoul")
		.withCopyFileToContainer(MountableFile.forHostPath("docker/initdb/10-create-app-role.sh", 0755),
				"/docker-entrypoint-initdb.d/10-create-app-role.sh")
		.withCommand("postgres", "-c", "fsync=off", "-c", "timezone=Asia/Seoul");

	static {
		INSTANCE.start();
	}

	private GymPostgresContainer() {
	}

	/** 앱은 gym_app 으로, Flyway 는 배포 계정으로 접속하게 한다(application.yml 과 같은 분리). */
	public static void register(DynamicPropertyRegistry registry) {
		registry.add("spring.datasource.url", INSTANCE::getJdbcUrl);
		registry.add("spring.datasource.username", () -> APP_USER);
		registry.add("spring.datasource.password", () -> APP_PASSWORD);
		registry.add("spring.flyway.user", () -> DEPLOY_USER);
		registry.add("spring.flyway.password", () -> DEPLOY_PASSWORD);
	}

}
