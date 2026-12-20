# gym-app 백엔드 (Spring Boot)

회원 앱·관리자 웹의 앱 서버다. 저장소 안의 **독립 Gradle 프로젝트**이며 저장소 루트에는 빌드 파일을 두지 않는다(결정 D14). 설계 근거는 [전환 결정](../docs/backend/spring-migration-decision.md), [로컬 준비](../docs/backend/local-setup.md), [8단계 계획](../docs/plan/stages/08-backend.md)이다.

지금은 **로컬 골격 단계**다. Flyway 기준선은 역할·스키마·공통 시각 트리거·advisory 잠금 함수까지만 있고, 인증 표와 업무 표·함수는 다음 단계에서 더한다([대응표](docs/flyway-migration-map.md)).

## 구성

| 항목 | 값 |
|---|---|
| JDK | 21 (Gradle toolchain) |
| 빌드 | Gradle Wrapper 9.9.4 (`gradlew`, `gradlew.bat`. 전역 Gradle을 쓰지 않는다) |
| Spring Boot | 4.2.1 |
| DB | Docker Compose `postgres:17` 서비스 `db`, DB `gym`, 호스트 포트 `127.0.0.1:55432` |
| 앱 포트 | 8080 (`GYM_SERVER_PORT`로 변경) |
| 시간대 | Asia/Seoul (JVM·Jackson·DB 세션) |
| 패키지 루트 | `com.gymapp` (단일 모듈. 기능별 하위 패키지: 지금은 `common.config`) |
| 프로필 | `local`(로컬 개발 기본값), `test`(시험) |

### DB 계정

| 계정 | 쓰는 곳 | 비고 |
|---|---|---|
| `postgres` (로컬 superuser) | Flyway 마이그레이션(배포 계정) | 로컬 컨테이너에서만 superuser. 관리형 DB의 관리 역할은 D6 뒤 재검증 |
| `gym_app` | Spring 앱 접속 역할 | LOGIN·NOINHERIT·NOBYPASSRLS. 첫 기동 때 `docker/initdb/10-create-app-role.sh`가 만든다. 권한은 Flyway V1이 정한다(api USAGE만) |
| `gym_deploy`, `gym_signup` | NOLOGIN 소유자 | Flyway V1이 만든다(06 역할 표) |

Flyway 이력 표는 전용 스키마 `flyway`(`flyway.flyway_schema_history`)에 둔다. 업무 스키마는 `api`·`app`·`private`·`core`(모두 `gym_deploy` 소유)이고 `public`에는 객체를 만들지 않는다.

### 설정과 비밀값

- `application.yml`에는 비밀값이 없다. 접속 정보는 환경 변수 `GYM_DB_URL`, `GYM_APP_DB_USER`(기본 `gym_app`), `GYM_APP_DB_PASSWORD`, `GYM_DB_DEPLOY_USER`, `GYM_DB_DEPLOY_PASSWORD`로 받는다. 프로필 없이 실행하면 이 값이 없어서 기동이 실패한다.
- `application-local.yml`과 `compose.yaml`에는 **로컬 개발용 기본값만** 있다(`gym_local_admin`, `gym_app_local`). 운영·클라우드에서 쓰지 않는다. 바꾸려면 같은 이름의 환경 변수를 주거나 `backend/.env`(Git 제외)에 적는다. Compose와 Spring 양쪽에 같은 값을 줘야 한다.
- 로그인 역할의 암호는 마이그레이션에 넣지 않는다(Flyway 파일·이력에 남지 않게).

## 사전 요구

- JDK 21 (`java -version`이 21). Gradle은 설치하지 않아도 된다(Wrapper가 내려받는다).
- Docker Desktop(WSL2 엔진)과 `docker compose`. 시험(Testcontainers)도 Docker가 필요하다.
- 포트 55432(DB)와 8080(앱)이 비어 있어야 한다. 다른 워크트리에서 이미 띄웠다면 동시에 띄우지 않거나 `GYM_DB_PORT`·`GYM_SERVER_PORT`와 Compose 프로젝트 이름(`docker compose -p <이름>`)을 바꾼다.

## 로컬 실행

명령은 모두 `backend/` 폴더에서 실행한다.

### PowerShell

~~~powershell
cd backend
docker compose up -d                       # PostgreSQL 17 시작(첫 기동이면 gym_app 역할 생성)
docker compose ps                          # STATUS 가 (healthy) 인지 확인
docker compose exec db psql -U postgres -d gym -tAc "show server_version"   # 17.x

.\gradlew.bat bootRun --args='--spring.profiles.active=local'
# 기동 로그에 "Successfully applied 1 migration" 또는 "Schema ... is up to date", "Started GymBackendApplication"

# 다른 PowerShell 창에서
curl.exe -s http://localhost:8080/actuator/health
# {"components":{"db":{"status":"UP"},...},"status":"UP"}
~~~

앱 종료는 bootRun 창에서 `Ctrl+C`.

### Git Bash

~~~bash
cd backend
docker compose up -d
docker compose ps
docker compose exec -T db psql -U postgres -d gym -tAc "show server_version"

./gradlew bootRun --args='--spring.profiles.active=local'

# 다른 터미널에서
curl -s http://localhost:8080/actuator/health
~~~

### 헬스 체크

- `GET /actuator/health`만 공개다. 구성 요소 상태(`db` 포함)는 보이고 세부 값(DB 제품명·접속 정보)은 숨긴다.
- 그 밖의 경로는 골격 단계 보안 설정이 모두 거절한다(403). 자체 인증은 다음 단계에서 붙인다.

## 시험

~~~powershell
.\gradlew.bat test          # PowerShell
~~~

~~~bash
./gradlew test              # Git Bash
~~~

- Testcontainers가 개발용 Compose 컨테이너와 별개인 일회용 `postgres:17` 컨테이너를 띄우고(같은 initdb 스크립트·시간대), Flyway를 배포 계정으로 적용한 뒤 앱을 `gym_app`으로 띄운다. 개발용 DB가 꺼져 있어도 된다.
- `SkeletonIntegrationTest`: 헬스 UP(db 포함, 세부 값 없음), 나머지 경로 거절, Flyway V1 적용·PG 17·시간대, 역할 속성·스키마 소유·함수 실행 권한·기본 권한 회수·구성원 SET/INHERIT FALSE, 시각 트리거, 잠금 키 규약, `lock_account`의 거래 한정 잠금(다른 연결이 같은 키를 못 잡고 커밋 뒤 풀림), NULL 거절(22004), `gym_app`의 잠금 함수 호출 거절(42501).
- 결과 보고서: `build/reports/tests/test/index.html`.

## 정리

~~~bash
# 앱: bootRun 창에서 Ctrl+C
docker compose stop          # DB 컨테이너만 멈춤(데이터 유지)
docker compose down          # 컨테이너·네트워크 삭제(볼륨 gym-db-data 는 유지)
docker compose down -v       # 볼륨까지 삭제: 로컬 데이터가 모두 지워진다. 폐기해도 되는 데이터일 때만
~~~

- `docker/initdb`의 스크립트는 **빈 볼륨의 첫 기동에서만** 실행된다. 역할 암호를 바꿨거나 기준선을 처음부터 다시 적용하려면 `down -v` 뒤 다시 `up -d`한다.
- 이미 적용한 V 파일은 고치지 않고 새 V 파일을 더한다(local-setup 작성 규칙). 골격 단계처럼 폐기 가능한 로컬 DB만 `down -v`로 초기화한다.

## 버전과 호환 확인 (결정 D13, 2026-12-20)

| 구성 요소 | 선택 | 확인 근거 |
|---|---|---|
| Spring Boot | 4.2.1 | Maven Central `spring-boot` 최신 release 4.2.1(2026-12-17 게시). start.spring.io 기본 버전도 4.2.1 |
| Gradle | 9.9.4 | services.gradle.org `versions/current` = 9.9.4. Wrapper jar SHA-256이 공식 값과 같고, 배포본 SHA-256을 `gradle-wrapper.properties`에 고정 |
| JDK | 21 (Temurin 21.0.12.1) | 결정 D13 |
| Flyway | 12.11.0 (Boot 관리 버전) | Boot 4.2.1 BOM `flyway.version`. Maven Central 최신은 13.15.0이지만 Boot 자동 설정과 맞춘 BOM 값을 쓴다. 실측으로 PostgreSQL 17.12에 경고 없이 V1 적용 |
| PostgreSQL JDBC | 42.7.15 | Boot BOM 값이 Maven Central 최신과 같음 |
| Hibernate | 7.4.18.Final | Boot BOM |
| Testcontainers | 2.0.5 | Boot BOM 값이 Maven Central 최신과 같음. Docker Engine 29.9.2에서 동작 확인 |
| PostgreSQL 이미지 | `postgres:17` (실측 17.12) | 01 6장. 부 버전은 공급자(D6)와 함께 맞춘다 |
| springdoc-openapi | 3.3.0 (추가 안 함) | Maven Central 최신. 부모 POM이 `spring-boot-starter-parent` 4.2.0이라 Boot 4.2 계열용. 계약 고정 단계(8단계 순서 5)에서 추가하고 그때 다시 확인 |
