# 회원 앱 백엔드 로컬 준비

[로드맵](../plan/roadmap.md) · [01 개발 환경과 인증](../foundation/01-tech-stack.md) · [8단계 작업 순서](../plan/stages/08-backend.md) · [첫 화면 계약](../member-app/startup-api-matrix.md) · [전환 결정](spring-migration-decision.md)

Windows의 저장소 루트에서 시작한다. 2026-12-20 전환 결정에 따라 로컬 환경은 **Docker Compose의 PostgreSQL 17 컨테이너 하나와 로컬 Spring Boot 앱(`backend/`, Gradle, JDK 21)**이다(결정 D13·D14, [결정 기록](spring-migration-decision.md) 5절 순서 2). 아래는 다른 PC에서도 반복할 절차와 기대값이다. `backend/` 폴더와 Compose 파일(`backend/compose.yaml`)은 골격 단계에서 만들었다. 인증 단계까지 로컬 실행과 Testcontainers 시험을 확인했다. 관리형 공급자에서의 DB 권한과 업무 동작은 아직 입증하지 않았다.

**골격 단계에서 확정할 항목**. 골격·인증 단계(2026-12-20)에서 확정한 값은 확정값 칸에 적었다. 확정값이 없는 항목은 제안안이다. 명령과 값의 자세한 내용은 [backend/README](../../backend/README.md)에 있다.

| 항목 | 제안안 | 확정값 | 근거 |
|---|---|---|---|
| Spring Boot 버전 | 골격을 만들 때의 최신 안정판. springdoc·Flyway·Testcontainers 호환 확인 뒤 01에 기록 | Boot 4.2.1, Gradle 9.9.4, Flyway 12.11.0, Testcontainers 2.0.5, PostgreSQL 17.12(`postgres:17`). springdoc 호환은 8단계 순서 5에서 확인 | D13 |
| Compose 파일 위치·서비스 이름 | 저장소 루트 `compose.yaml`, 서비스 `db` | `backend/compose.yaml`, 서비스 `db`, Compose 프로젝트 `gym-backend`. `backend/`에서 실행(사용자 결정 2026-12-20) | 01 6장 |
| DB 포트·이름·계정 이름 | 다른 프로젝트와 겹치지 않는 호스트 포트(예: 55432), DB `gym`, 배포·접속 계정은 [06 역할 표](06-security.md#roles) 기준 | `127.0.0.1:55432`, DB `gym`. 배포 계정은 로컬 `postgres`, 접속 역할 `gym_app`(`backend/docker/initdb`가 첫 기동 때 생성) | 01 6장 |
| Spring 포트 | 8080 또는 겹치지 않는 값 | 8080(`GYM_SERVER_PORT`로 변경) | – |
| 로컬 비밀값 위치 | Git에 올리지 않는 로컬 파일 또는 환경 변수 | 환경 변수 또는 `backend/.env`(Git 제외). `application-local.yml`에는 로컬 전용 기본값만 두고 운영 금지 주석을 단다 | 01 6장 비밀값 |
| 시드 위치 | 전환 전 `supabase/seed.sql`·`seed-centers.sql`을 Flyway 개발 전용 위치로 옮김 | Flyway에 두지 않고 별도 명령 `gradlew seedLocal`로 넣는다(`backend/src/localSeed`, [시험 자료 넣기](../../backend/README.md#seed-local)) | 01 6장 |
| Flyway 기준선 파일 이름과 옛 이관 대응표 위치 | V1~Vn, 대응표는 `backend/` 안 문서 | `backend/src/main/resources/db/migration/V{n}__*.sql`, 대응표 `backend/docs/flyway-migration-map.md` | D15 |
| 가짜 SMS 발송기의 시험 번호·고정 코드 | `application.yml`(예: `821000000001` → `123456`) | `application-local.yml`·`application-test.yml`의 `gym.auth.sms.fake.test-numbers`에 `821000000001` → `123456`. 가짜 발송기는 local·test 프로필에서만 만들어진다 | D8·D10 |

## 읽기 전용 사전점검

PowerShell에서 실행한다. 명령이 없으면 해당 항목을 미준비로 남긴다. 설치와 서비스 시작은 이 단계에서 제외한다. 포트 값은 위 확정값이다. Compose 파일은 `backend/compose.yaml`에 있다.

~~~powershell
git branch --show-current
git rev-parse HEAD
git --version
java -version
(Get-CimInstance Win32_OperatingSystem).Version
[math]::Round((Get-CimInstance Win32_OperatingSystem).TotalVisibleMemorySize / 1MB, 1)
(Get-CimInstance Win32_ComputerSystem).HypervisorPresent
wsl.exe --version
docker --version
docker compose version
$endpoint = docker context inspect --format '{{.Endpoints.docker.Host}}' 2>$null
if (!$env:DOCKER_HOST -and $endpoint -like 'npipe:////./pipe/*') {
    docker version --format '{{.Server.Version}} {{.Server.Os}}' 2>$null
    "엔진 조회 종료 코드 $LASTEXITCODE"
} else { '로컬 엔진 대상 확인 필요' }
'backend/compose.yaml','backend/gradlew.bat','backend/build.gradle','backend/build.gradle.kts' | ForEach-Object {
    "$_ $(Test-Path -LiteralPath $_)"
}
$ports = 55432, 8080
Get-NetTCPConnection -State Listen -ErrorAction Stop |
    Where-Object { $_.LocalPort -in $ports } | Select-Object -Unique LocalPort
netsh interface ipv4 show excludedportrange protocol=tcp
netsh interface ipv6 show excludedportrange protocol=tcp
~~~

| 항목 | 통과 기준 | 부족할 때 |
|---|---|---|
| 도구 | Git 정상 응답. JDK 21. RAM 16GB 권장 | JDK가 없거나 주 버전이 다르면 21을 설치하고 `JAVA_HOME`을 맞춘다. 앱 개발용 Node는 10단계에서 01 기준으로 확인한다. |
| Windows | 가상화·WSL2 사용 가능, Docker Desktop에서 WSL2 엔진 선택, 서버 조회 코드 0과 Linux 버전 응답, `docker compose` 응답 | [Docker의 WSL 안내](https://docs.docker.com/desktop/features/wsl/)에 따라 OS·가상화·WSL 업데이트와 로컬 컨텍스트를 확인한다. 파이프가 없으면 Desktop을 열고 준비 후 재검사한다. |
| 프로젝트 | 골격 단계 전에는 위 경로가 모두 false. 골격 뒤에는 Compose 파일과 Gradle 래퍼가 있음 | 이미 있으면 덮어쓰지 않고 내용과 버전부터 확인한다. 전역 Gradle로 래퍼를 대신하지 않는다. |
| TCP | 확정한 DB·Spring 포트에 리스너와 제외 범위 중첩 없음 | 다른 워크트리나 프로젝트와 포트가 겹치면 동시에 시작하지 않는다. 소유 불명 프로세스를 종료하지 않는다. |

조회 오류는 미확인이다. 점검 순간에 비어 있어도 실제 바인딩은 기동 뒤 확인한다. 결과 기록에는 날짜·커밋, 버전과 성공 여부, 충돌 포트만 남긴다. 환경 전체, 접속 문자열, 비밀값, 경로와 컨테이너 기동 출력은 공유하지 않는다.

실행 결과는 [실행 기록](evidence/README.md)에 날짜별 파일로 남긴다. 2026-12-17~19의 기존 기록은 전환 전 Supabase 환경의 기록이며 수정하지 않는다.

## 로컬 골격 실행

[01 6장 로컬 실행](../foundation/01-tech-stack.md)의 요지를 절차로 적는다. 명령과 이름은 골격 단계에서 확정했고 그대로 실행하는 명령은 [backend/README](../../backend/README.md)에 있다.

1. `backend/`에서 `docker compose up -d`로 PostgreSQL 17 컨테이너(공식 이미지 `postgres:17`)를 띄운다. 데이터는 이름 있는 볼륨에 둔다. 포트는 루프백(`127.0.0.1`)에만 열고 실기기나 같은 망에 열지 않는다.
2. `docker compose ps`로 상태를 확인하고 `SHOW server_version`이 17 주 버전인지 본다.
3. `backend`에서 `.\gradlew.bat bootRun --args='--spring.profiles.active=local'`로 Spring 앱을 띄운다. 시작할 때 Flyway가 새 기준선 V1~Vn을 적용한다. 배포(마이그레이션) 계정과 앱 접속 계정은 분리한다([06 배포 기준](06-security.md#rows)).
4. Actuator 헬스 체크(예: `GET /actuator/health`)가 UP인지 확인한다. 헬스 응답에 DB 접속 정보를 노출하지 않는다.
5. `.\gradlew.bat test`로 Testcontainers 시험을 돌린다. 시험은 개발용 컨테이너와 별도의 일회용 PostgreSQL 17 컨테이너를 쓴다.
6. 작업이 끝나면 Spring 앱을 멈춘다. DB 컨테이너는 `docker compose stop`으로 멈춘다. 데이터를 지우는 `docker compose down -v`는 폐기 가능한 로컬 데이터임을 확인한 경우에만 쓴다.

**완료 기준**(결정 기록 5절 순서 2): 빈 환경에서 `compose up` → Flyway 적용 → 헬스 체크 성공, 옮긴 업무 함수의 SQL 회귀 통과.

- 실기기는 신뢰하는 동일 망에서 PC 내부 주소의 **Spring 포트만** 연결한다. Windows 방화벽에서 그 포트만 허용한다. 앱 환경 변수 이름은 10단계에서 정한다.
- 그래서 local 프로필의 Spring은 모든 주소(`0.0.0.0`)에 열려 같은 망에서 접속할 수 있다(`application-local.yml`의 `server.address`, 기본값 `0.0.0.0`). local은 가짜 SMS 발송기와 저장소에 공개된 local 키를 쓰므로 **공용 와이파이에서는 띄우지 않는다**. 이 PC에서만 열려면 `GYM_SERVER_ADDRESS=127.0.0.1`을 준다. DB 포트는 위 1처럼 루프백에만 연다.
- 비밀값(DB 암호, 접근 토큰 서명 키, 해시 비밀)은 `application.yml`이 환경 변수로 받는다. 로컬 값은 Git에 올리지 않는다.
- 로컬 SMS는 가짜 발송기다(결정 D8). 실제 문자를 보내지 않고 설정한 시험 번호에 고정 코드를 쓴다. 고정 코드에도 180초 만료·60초 재요청·시도 상한을 서버가 그대로 판정한다(결정 D10). 그래서 전환 전과 달리 서버 만료를 로컬에서 재현할 수 있다(재검증 필요).
- 같은 포트로는 PC당 DB 컨테이너와 Spring 앱을 하나씩만 띄운다. 워크트리 여러 개에서 동시에 띄우려면 Compose 프로젝트 이름과 포트를 바꾼다.
- **시험 자료는 명령 하나로 넣는다** · `backend`에서 `.\gradlew.bat seedLocal`을 실행하면 아래 네 항목의 약관, 앱 버전, 센터, 관리자, 회원, 수업, 수강권이 모두 들어간다([시험 자료 넣기](../../backend/README.md#seed-local)). 아래는 하나씩 손으로 넣을 때의 안내다.
- **로컬 앱 버전**(V15, X1). 이관 직후에는 게시한 행이 없어 X1이 503을 준다. 로컬 시험은 `backend`에서 `docker compose exec db psql -U postgres -d gym -v ON_ERROR_STOP=1 -c "begin; set local role gym_op_release; select private.release_version('ios',1,1,'https://example.invalid/store/ios'); select private.release_version('android',1,1,'https://example.invalid/store/android'); commit;"`으로 두 플랫폼을 설정한다. `GET /api/v1/app-versions/ios`와 `/api/v1/app-versions/android`를 각각 확인한다. 새 앱의 빌드 번호가 1이라 최소 빌드가 더 크면 앱이 업데이트 화면에서 막힌다. 최신 빌드는 다시 낮출 수 없다. 예시 주소는 시험 전용이다. 운영에서는 배포 담당이 실제 스토어 URL을 지정한다. 기존 최신 빌드보다 낮은 최신 빌드는 거절한다.
- **로컬 약관 행**(회원 기준선 단계 V3). 가입 완료(03)는 02 terms의 service·privacy 현행본 id를 요구하지만 게시 함수(publish_terms)는 다음 단계다. 그동안 로컬은 배포 계정으로 직접 넣는다. `gym_app`은 02에 권한이 없다. 예: `docker compose exec db psql -U postgres -d gym -c "insert into app.terms (id, kind, version, document_url, effective_at, is_required) values ('00000000-0000-4000-8000-00000000a001', 'service', 'local-1', 'http://127.0.0.1/terms/service/00000000-0000-4000-8000-00000000a001.html', '2020-01-01 00:00+09', true), ('00000000-0000-4000-8000-00000000a002', 'privacy', 'local-1', 'http://127.0.0.1/terms/privacy/00000000-0000-4000-8000-00000000a002.html', '2020-01-01 00:00+09', true)"`. 02는 추가형이라 고치지 않고 새 행을 넣는다. 로컬 W를 띄우면 그 manifest와 같은 id·값을 쓴다.
- **로컬 센터와 관리자**(업무 기준선 1부 V4). 센터 가입 신청(06)에는 02의 center_share 현행본도 같은 방식으로 넣는다. 센터는 운영 O2를 운영 실행 역할로 부른다: `docker compose exec db psql -U postgres -d gym -c "begin; set local role gym_op_center; select private.provision_center('<C>', '센터 이름', '주소', '전화', '운영 시간', '소개', 10080, 60, 120, 60, 5); commit;"`(설정은 open·book·cancel·remind 분과 대기 정원, remind ≥ 1·open > book). V17부터 O3로 권한 A를 부여하려면 계정에 해당 센터의 활성 소속이 있어야 한다. 회수에는 활성 소속이 필요 없다. 비활성 코치에게 남은 같은 센터의 A도 회수할 수 있지만, ST5로 재활성화하려면 A를 유지해야 한다. 최초 앱 관리자와 단독 복구는 [별도 운영 명령](../../backend/README.md#admin-auth)을 사용한다. V19부터 [직원 계정 API](07-api-specification.md#staff-accounts)로 기존 센터의 최고 관리자를 발급한다. V20의 앱 관리자 토큰으로는 아래 수업·수강권 업무를 할 수 없다. local 브라우저는 `http://localhost:5173`을 허용하며 API도 같은 사이트로 연결한다. 자동 발급이나 운영 데이터가 필요하지 않다.
- **로컬 수업과 수강권**(업무 기준선 2부 V5). 센터 최고 관리자 토큰으로 `POST /api/v1/admin/centers/<C>/class-types` → `…/classes`(시각은 `2027-01-10T18:00:00+09:00`처럼 오프셋 포함) → 승인으로 얻은 M에 `…/passes`를 부르면 회원 앱 13·14·22~25를 바로 시험할 수 있다. 한글 본문은 UTF-8 파일로 저장해 `curl --data-binary @파일`로 보낸다. 오픈·마감 시각은 센터 설정 분을 시작에서 뺀 값이고 판정은 Spring 시계(로컬은 PC 시각)로 한다. 시험은 같은 방식을 `BookingIntegrationTestSupport`가 한다.

<a id="cloud-diff"></a>

## 개발 클라우드와 로컬의 차이 (전환 전 8-8, 역사 기록)

2026-12-17 8-8에서 Supabase 개발 클라우드와 로컬 Supabase를 대조한 결과는 [실행 기록](evidence/2026-12-17-cloud-compare.md)과 [8-9 기록](evidence/2026-12-17-first-migration.md)에 있다. 전환 결정으로 다음과 같이 정리한다([결정 기록](spring-migration-decision.md) 6절).

| 전환 전 차이 | 전환 후 |
|---|---|
| Data API 노출 스키마(api만) | 폐기. REST는 Spring이 제공한다 |
| 문자 재요청 간격(로컬 60초, 클라우드 실측 5초) | 60초 유지(D10). Spring이 직접 판정하므로 환경 차이가 없어진다 |
| public 기본 권한 차이 | 폐기. 새 기준선은 역할별 기본 권한 회수를 Flyway에서 직접 한다(아래 [작성 규칙](#migration-rules)) |
| OTP 유효 시간(CLI 6000초 고정, 클라우드 60초) | 자체 구현의 180초로 없어진다 |
| `postgres` statement_timeout(로컬 0, 클라우드 2분) | 관리형 공급자(D6)를 정할 때 다시 확인한다(재검증 필요) |
| superuser 유무 | 공급자(D6)를 정할 때 다시 확인한다. [복원](#restore) 절차도 그때 정한다 |

- Supabase 개발 클라우드 프로젝트의 정리는 D6 뒤로 보류한다(D16). 8-8 작업 중 워커 터미널에 클라우드 DB 비밀번호와 secret 키가 표시된 적이 있다(같은 기록 11절). 교체·삭제는 D16과 함께 정한다([8단계 확인 항목](../plan/stages/08-backend.md#auth-constraint-follow-up)).
- 새 개발 클라우드 배포는 결정 기록 5절의 "뒤로" 단계에서 한다. 그때 배포본에서 인증·첫 업무 흐름 시험을 다시 돌리고 이 표를 새 공급자 기준으로 다시 쓴다.

<a id="restore"></a>

## 백업 복원

원칙과 이유는 [06 백업 복원](06-security.md#restore)에 있다. 전환 전 8-9에서 시험한 Supabase용 복원 순서(superuser가 아닌 `postgres`로 배포 역할 소유 표를 복원하려고 SET·INHERIT를 잠시 켜는 절차, 실행기 `supabase/experiments/8-9/8-9-restore.ps1`)는 `git show 51030d8:docs/backend/local-setup.md`의 이 절과 [8-9 기록](evidence/2026-12-17-first-migration.md) 5절에 역사 기록으로 남아 있다. 그 절차의 함수 소유자 `gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync`, auth 표 트리거 재설치, 미러 정기 대조는 전환으로 없어졌다.

로컬 Docker PostgreSQL에서는 컨테이너의 superuser로 복원할 수 있다. 관리형 공급자의 관리자 역할 권한(SET ROLE·소유자 변경)과 백업 복원 방식은 공급자를 정할 때(D6) 확인하고 이 절차를 다시 쓴다(재검증 필요). 그때까지 다음 원칙만 유지한다.

1. 역할은 pg_dump에 들어가지 않으므로 복원 전에 기준선과 같은 역할을 먼저 만든다.
2. 소유자를 포함한 덤프로 복원한다. `--no-owner`는 오류 없이 소유자를 잃는다(전환 전 8-9의 X3).
3. 원본과 소유자·FK·인덱스·ACL·정책·함수 정의·행 수를 같은 확인 SQL로 대조한다.
4. 복원 때만 켠 권한은 복원 뒤 되돌리고 확인한다.

<a id="terms-site"></a>

## 로컬 약관 사이트 W

[약관 공개 사이트 W](terms-site-hosting.md)는 Spring 앱과 별개로 띄운다. 인증 단계(결정 기록 5절 순서 3) 전에 준비한다.

- 불변 원문 HTML과 버전 목록(manifest)은 정적 파일로, `/terms/{kind}/current.json`은 요청 시각에 현행을 고르는 선택 함수로 서빙한다. 호스팅 공급자는 미정이므로 공급자의 로컬 런타임 또는 같은 선택 로직의 작은 로컬 서버로 실행한다.
- 포트는 공급자를 정할 때 함께 정하되 로컬 DB·Spring 포트와 겹치지 않게 한다. 실기기는 신뢰하는 동일 망에서 PC 내부 주소로 접속하므로 Windows 방화벽에서 그 포트만 허용한다. 앱의 W 기준 주소 환경 변수(예: `EXPO_PUBLIC_TERMS_BASE_URL`)에 그 주소를 넣는다.
- 시드의 02 terms 행과 W manifest가 같은 약관 원본에서 만들어졌는지 (id, kind, version, document_url, effective_at)를 대조하고, current.json과 HTML meta 네 값이 같은지 확인한다.
- 로컬·시험은 배포 대상 설정값(W 호스트·DB)이 운영이 아닐 때 즉시 시행을 허용하는 예외다. 미래 전환은 선택 함수에 시각을 주입하고 시드의 effective_at을 시험 시각 기준으로 계산해 재현한다.

## 첫 기준선 전 확인과 구현 후 회귀

[03 DB 설계](03-database-design.md) · [04 테이블과 제약](04-table-specification.md) · [05 함수 계약](05-database-functions.md#contract) · [06 역할과 권한](06-security.md) · [07 검증표](07-api-specification.md#test)

로컬 Docker PostgreSQL과 Testcontainers에서 같은 시험을 돌린다. 관리형 공급자에서의 확인은 D6 뒤에 한다. 전환 전 Supabase에서 얻은 측정(8-6~8-9, 여정 실험)은 새 환경에서 다시 증명할 항목의 목록으로 쓴다([결정 기록](spring-migration-decision.md) 6절). 권한 변경 실험은 폐기 가능한 환경에서 롤백한다. 미확인·불일치에 의존하는 SQL 확정은 보류한다.

| 시험 준비 | 실행과 기대값 |
|---|---|
| 배포 역할과 런타임 역할 | 배포 전용 NOLOGIN 소유자(`gym_deploy`)와 용도별 NOLOGIN·NOBYPASSRLS 함수 소유자를 분리한다. Flyway는 배포 계정으로, Spring 앱은 접속 역할 `gym_app`으로 접속한다. 접속 역할은 앱이 부르는 진입 함수의 실행 권한과 06에 적은 인증 표 권한만 가진다. 소유자 전환·상속·DDL이 거절돼야 한다. 생성 역할별 전역 PUBLIC 함수 실행 기본값과 스키마 추가 부여를 각각 회수하고, 새 함수와 기존 함수에 대한 비허용 실행을 모두 시험한다(전환 전 42501 실측은 재검증 필요). |
| 모의 권한 시험 | api는 invoker, 비노출 private 진입점은 최소 권한 definer와 고정 검색 경로로 구성한다. core 직접 접근을 막고 ENABLE·FORCE RLS와 기본 거절, 선별 부여 전후의 허용·거절을 시험한다. |
| 구현 후 회귀 | [04](04-table-specification.md)의 업무 표 01~28과 인증 표 31~36은 각각 생성 시점부터 ENABLE·FORCE RLS와 기본 거절을 확인한다. X1·01·02 구현 후 익명, 미완료, 회원 두 명, 별도 관리자와 두 센터로 실제 HTTP와 역할별 별도 SQL 연결에서 재시험한다. 공개 범위는 X1 네 열·01이며 02는 유효한 회원·미완료 세션에만 허용한다. 허용 외 열, 직접 쓰기, 타인·타 센터 조회는 거절 또는 정책상 0행이어야 한다. |
| 주체 전달과 세션 | Spring이 거래 안에서만 `set_config(…, true)`로 넣은 U·S를 `private.request_actor`가 읽는지, 거래가 끝나면 값이 남지 않는지(연결 풀 재사용 포함) 확인한다. 세션 표에 행이 없거나 계정이 다르면 거절한다. 로그아웃·탈퇴·갱신 토큰 재사용 감지 뒤 같은 접근 토큰이 즉시 거절되는지 본다. 가입·번호 변경·부여·정리의 계정 advisory 잠금(72001) 순서 경합을 별도 연결로 재현해 교착 0건을 확인한다(D4). |
| 한 호출 한 거래 | [05 10장](05-database-functions.md)의 시험 N0~N16. `lock_timeout` 2초 초과 시 효과 0과 TEMPORARILY_UNAVAILABLE, 재시도가 새 t로 판정되는지, 결과 행과 업무 효과가 함께 커밋·롤백되는지 확인한다. 전환 전 lock_timeout·문장 시간 초과 실측은 재검증 필요다. |
| [자체 인증](07-api-specification.md#auth) | 가짜 발송기로 A1 재요청 60초 제한, A2 오입력·시도 상한·180초 만료(고정 코드 포함)를 서버에서 확인한다. 최근 인증은 같은 세션의 시각 기록으로 가입 인증번호 10분, 탈퇴 비밀번호 5분, 번호 변경 비밀번호 10분(사용자 결정 2026-12-20)을 판정한다([01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)). 갱신 토큰 회전과 재사용 시 세션 폐기, 속도 제한(429)을 확인한다. 해시·암호·토큰·번호·인증번호는 기록에 남기지 않는다. |
| 비밀번호 저장 | 비밀번호 열의 존재만으로 A4 성공을 판단하지 않는다. 격리한 미완료 계정에서 새 시험 암호로 A4 전후 별도 A3 실패·성공을 대조하고 같은 암호 재입력도 시험한다. 02 구현 후에는 미완료 상태에서 false도 대조한다. |
| [T01](07-api-specification.md#test) 후속 | 미완료 02 허용, 05·22 차단, 관리자 02·03 거절, 종료 S 차단과 다른 폰 유지, 14세 전날 거절·당일 허용, 중복 03에도 회원·필수 동의 한 벌과 N 생성 전 거절 결과 0건을 별도 연결로 확인한다. 미구현 호출은 미시험으로 남긴다. 회원 기준선 단계(V3)에서 02·03·A6·32·34·E1과 14세 경계, 중복 03, N 생성 전 거절 결과 0건을 `MemberFlowIntegrationTest`로 확인했다(05·22·관리자 02·03은 해당 단계에서). |

기록 한 행에는 환경·빌드·기준선 버전, 시험 ID, 역할·조건, 예상 응답과 행 수, 실측, 차이와 재시험 여부를 적는다.

<a id="migration-rules"></a>

### 마이그레이션 작성 규칙

Flyway 새 기준선 V1~Vn은 전환 전 Supabase 마이그레이션(`supabase/migrations/`)에서 Supabase 부분(auth 스키마 참조·미러·래퍼·번호 동기화 트리거·anon/authenticated 부여)을 빼고 처음부터 한 호출 한 거래로 쓴다(결정 D5·D15). 옛 이관 이름과 V 번호의 대응표를 유지해 실행 기록이 인용하는 옛 이름을 찾을 수 있게 한다. 전환 전 첫 마이그레이션의 작성 규칙(8-9)은 `git show 51030d8:docs/backend/local-setup.md`의 이 절에 있다.

- 파일 하나를 한 거래로 적용한다. 객체 생성·회수·선별 부여는 같은 파일 안에서 묶고 FK 부모부터 준비한다. 실패한 파일은 만든 객체가 남지 않고 Flyway 이력도 바뀌지 않는지 확인한다(전환 전 8-9 실측, 재검증 필요).
- 파일 첫 문장에서 실행 계정이 배포 계정인지 확인한다. 소유자 역할로 바꿔야 하는 구간은 그 구간에서만 `SET ROLE`하고 끝에서 `RESET ROLE`한다. 배포 계정의 역할 구성원 옵션(INHERIT·SET)을 평소에 어떻게 둘지는 공급자(D6)를 정할 때 다시 확인한다([06 배포 거래의 SET](06-security.md#deploy-set)).
- 역할별 전역 기본 권한 회수는 그 역할로 `SET ROLE` 뒤 실행한다. [06 배포 기준 2](06-security.md#rows).
- 배포 역할 외 함수 소유자가 private에 함수를 만들 때는 같은 거래 안에서 private CREATE를 임시로 주고 회수한다.
- 이미 적용한 V 파일은 고치지 않고 새 V를 더한다. 폐기 가능한 로컬 DB임을 확인한 경우에만 볼륨을 지우고 처음부터 다시 적용한다. 초기화는 데이터를 지운다.
- 개발용 시드는 Flyway에 두지 않는다. 배포용 jar에 들어가지 않는 [시험 자료 도구](../../backend/README.md#seed-local)로 넣는다.
- 클라이언트 타입은 DB에서 만들지 않고 springdoc OpenAPI 문서에서 생성한다(결정 기록 5절 순서 5). 전환 전 `supabase/types/database.types.ts` 생성 절차는 폐기했다.

<a id="cloud-reapply"></a>

### 개발 클라우드에 다시 적용하기

전환 전 Supabase 개발 클라우드에서 `db reset --remote` 대신 쓰던 재적용 순서(배포 역할로 우리 스키마를 지우고 `migration repair` → `db push`)는 `git show 51030d8:docs/backend/local-setup.md`의 이 절에 역사 기록으로 남아 있다. Supabase CLI를 쓰지 않으므로 그대로는 쓸 수 없다.

새 개발 클라우드(D6·D7 뒤)에서는 Flyway로 같은 기준선을 적용한다. 이미 적용한 버전의 파일을 고쳐 다시 적용해야 할 때의 순서(대상 확인, 비우기 전 카탈로그 스냅숏, 배포 역할로 우리 스키마만 삭제, 스냅숏 대조, Flyway 이력 정리 후 재적용)는 공급자를 정할 때 이 절에 다시 쓴다. **운영 DB에는 쓰지 않는다.**

> 2026-12-20 Spring Boot 전환 결정과 동시성 단순화 결정 1~9에 맞춰 개정했다([결정 기록](spring-migration-decision.md)). 전환 전 원문은 `git show 51030d8:docs/backend/local-setup.md`로 볼 수 있다.
