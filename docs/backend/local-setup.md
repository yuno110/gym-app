# 회원 앱 백엔드 로컬 준비

[로드맵](../plan/roadmap.md) · [01 개발 환경과 인증](../foundation/01-tech-stack.md) · [8단계 작업 순서](../plan/stages/08-backend.md) · [첫 화면 계약](../member-app/startup-api-matrix.md)

Windows의 저장소 루트에서 시작한다. 아래는 다른 PC에서도 반복할 절차와 기대값이다. 현재 문서만으로는 엔진 기동, DB 권한, Auth 동작이나 개발 클라우드 호환성이 입증되지 않는다.

## 읽기 전용 사전점검

PowerShell에서 실행한다. 명령이 없으면 해당 항목을 미준비로 남긴다. 설치를 유발할 수 있는 npx 호출과 서비스 시작은 이 단계에서 제외한다.

~~~powershell
git branch --show-current
git rev-parse HEAD
node --version
npm.cmd --version
git --version
(Get-CimInstance Win32_OperatingSystem).Version
[math]::Round((Get-CimInstance Win32_OperatingSystem).TotalVisibleMemorySize / 1MB, 1)
(Get-CimInstance Win32_ComputerSystem).HypervisorPresent
wsl.exe --version
$distros = wsl.exe -l -v | ForEach-Object { $_ -replace '\x00','' }
($distros | Where-Object { $_ -match '2\s*$' } | Measure-Object).Count
docker --version
$endpoint = docker context inspect --format '{{.Endpoints.docker.Host}}' 2>$null
if (!$env:DOCKER_HOST -and $endpoint -like 'npipe:////./pipe/*') {
    docker version --format '{{.Server.Version}} {{.Server.Os}}' 2>$null
    "엔진 조회 종료 코드 $LASTEXITCODE"
} else { '로컬 엔진 대상 확인 필요' }
'package.json','package-lock.json','node_modules/.bin/supabase.cmd','supabase/migrations' | ForEach-Object {
    "$_ $(Test-Path -LiteralPath $_)"
}
$configs = @('supabase/config.jsonc','supabase/config.json','supabase/config.toml' |
    Where-Object { Test-Path -LiteralPath $_ -ErrorAction Stop })
$configs
if ($configs.Count -eq 0) { '새 프로젝트 여부 확인 필요' }
elseif ($configs.Count -gt 1) { 'init 금지, 설정 충돌과 적용 파일 먼저 확인' }
else { 'init 금지, 기존 설정 확인' }
if (Test-Path package.json) {
    (Get-Content -Raw -Encoding UTF8 package.json | ConvertFrom-Json).devDependencies.supabase
}
$ports = 54320..54329
Get-NetTCPConnection -State Listen -ErrorAction Stop |
    Where-Object { $_.LocalPort -in $ports } | Select-Object -Unique LocalPort
netsh interface ipv4 show excludedportrange protocol=tcp
netsh interface ipv6 show excludedportrange protocol=tcp
~~~

| 항목 | 통과 기준 | 부족할 때 |
|---|---|---|
| 도구 | 01 기준 Node 24계열 24.3 이상, npm과 Git 정상 응답. RAM 16GB 권장 | 버전 불일치나 PATH 문제를 먼저 해결한다. 가용 메모리가 적으면 기동 후 자원 부족 여부를 별도 확인한다. |
| Windows | 가상화·WSL2 사용 가능, Docker Desktop에서 WSL2 엔진 선택, 서버 조회 코드 0과 Linux 버전 응답 | 배포판 수만으로 엔진 설정을 판정하지 않는다. [Docker의 WSL 안내](https://docs.docker.com/desktop/features/wsl/)에 따라 OS·가상화·WSL 업데이트와 로컬 컨텍스트를 확인한다. 파이프가 없으면 다음 실행 단계에서 Desktop을 열고 준비 후 재검사한다. |
| 프로젝트 | 루트 개발 의존성 3.6.x, 잠금 파일과 설치본 일치. 최초 구성 후 설정과 이력 확인 | 새 체크아웃인지 설치만 빠졌는지 구분한다. PATH에 보이는 전역 CLI로 대신하지 않는다. 기존 설정은 덮어쓰지 않는다. |
| TCP | 01 기본 API 54321, DB 54322, Studio 54323, Mailpit 54324에 리스너와 제외 범위 중첩 없음 | 위 범위는 예비 검사다. 설정 생성 후 활성 서비스와 보조 포트를 모두 반영해 다시 검사한다. 다른 워크트리와 프로젝트 ID·포트가 겹치면 동시에 시작하지 않는다. 소유 불명 프로세스를 종료하지 않는다. |

조회 오류는 미확인이다. 점검 순간에 비어 있어도 실제 바인딩은 기동 뒤 확인한다. 결과 기록에는 날짜·커밋, 버전과 성공 여부, 충돌 포트만 남긴다. 환경 전체, 접속 문자열, 경로, 배포판·컨테이너 이름과 CLI 기동 출력은 공유하지 않는다.

실행 결과는 [실행 기록](evidence/README.md)에 날짜별 파일로 남긴다.

## 다음 실행 단계에서만 수행할 초기 구성

[공식 설정 형식과 우선순위](https://supabase.com/docs/guides/local-development/cli/config-formats)에 따르면 CLI 3.1.0부터 TOML 외에 JSON과 JSONC를 읽는다. `init`은 3.4.0 이전에는 `supabase/config.toml`, 3.4.0부터는 `supabase/config.jsonc`를 만든다. 이 프로젝트의 3.6.x에서 `supabase/config.json`과 `supabase/config.jsonc`가 함께 있으면 오류이므로 중단한다. 둘 중 하나와 TOML이 함께 있으면 JSON 또는 JSONC가 우선한다. 적용 파일과 의도한 설정이 일치하는지 먼저 대조하고 기존 파일은 모두 보존한다.

1. [CLI 설치 안내](https://supabase.com/docs/guides/local-development/cli/getting-started)와 [v3 대상 규칙](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3)을 확인한다. 기존 루트 선언과 잠금 파일이 일치하면 깨끗한 설치 환경에서 npm ci로 복원한다. 루트가 처음이면 앱과 별개로 비공개 package.json을 준비하고 `npm install --save-dev --save-exact supabase@3.6.x`로 패치와 잠금 파일을 고정한다. 설치 가능 버전이 다르면 기준부터 다시 맞춘다.
2. 루트의 `.\node_modules\.bin\supabase.cmd --version`과 하위 명령 도움말을 확인한다. 이하 CLI는 이 파일이다. 루트에서 위 세 경로를 다시 조회해 하나라도 있거나 조회 오류가 나면 `init`하지 않는다. 모두 없고 기존 프로젝트의 설정 누락이 아닌 새 프로젝트로 확인될 때만 `init`한 뒤 다시 조회한다. 상위 프로젝트를 잘못 선택하지 않도록 작업 디렉터리와 적용 파일을 확인하고 플래그·환경 변수·프로젝트 env 파일의 재정의까지 반영해 project_id와 포트, DB 주 버전, Data API 노출 목록(api만), 인증과 시드·기존 마이그레이션을 검토한다. api 생성 전에는 업무 접근 시험을 통과로 기록하지 않는다.
3. 01 9장에 맞춰 `auth.enable_signup`과 `auth.sms.enabled`, 번호 변경 확인(enable_confirmations)을 켠다. 이메일이 필요 없는 동안은 `auth.email.enabled`를 끄고 MFA 등록을 끈다. 로컬은 시험 번호·test_otp와 로컬 전용 가짜 공급자 설정으로 실발송을 막는다. 6자리 OTP, 재요청 60초, 암호 최소 8자와 영문 대·소문자·숫자·특수문자 모두를 서버와 앱에 맞춘다. 고정 코드로는 일반 OTP의 서버 만료를 입증할 수 없다.
4. 격리된 로컬 대상에서만 `start`한다. 이미지 다운로드와 포트 개방이 발생한다. `status`로 서비스 상태와 실제 포트를 비공개로 확인하고, 작업이 끝나면 같은 프로젝트에서 `stop`한다. PC는 루프백, 후속 실기기는 신뢰하는 동일 망에서 PC 내부 주소의 API만 연결한다. DB와 Studio를 기기용으로 열지 않는다.
5. 설정 예시에는 회원 앱 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, 웹 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` 이름만 둔다. 환경별 값은 분리한다. 서버 DB·삭제·서명·업체 자격은 용도별 서버 저장소에만 둔다.

개발 클라우드는 별도 프로젝트다. 로컬 절차에는 login·link·원격 반영·함수 배포가 없다. v3의 로컬 지원 명령은 기본 로컬이며 `--remote`와 클라우드 전용 명령은 별도 대상 확인이 필요하다. 개발 프로젝트 생성 시 Dashboard의 Auth에서 전체 가입을 허용하고 Phone을 켠다. 이메일이 필요 없는 동안은 [기본 활성화된 Email](https://supabase.com/docs/guides/auth/passwords)을 끈다. MFA 등록 차단도 확인한다. 클라우드 반영 전 가입 조회·문자 남용 방지와 미완료 계정 정리 기준을 결정하고 config diff에서 번호 확인·시험 OTP·가짜 공급자 차이를 검토한다. 로컬 설정을 그대로 올리지 않는다. 개발 클라우드는 만료가 있는 시험 번호만 별도 등록한다. 실제 번호 시험 전에 문자 업체를 정한다.

관리자 로그인 수단은 미정이다. [CLI v3 변경 사항](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3)과 [공식 설정 스키마](https://supabase.com/schemas/config/v1.json)를 고정한 3.6.x 패치와 대조한다. 공급자를 끄면 기존 로그인도 막힌다. 옛 `auth.email.enable_signup`도 같은 동작이며 전체 가입을 끄면 전화 가입까지 막힌다.

운영자가 별도 발급한 관리자에게 이메일 로그인이 필요해지면 두 환경에서 각각 [Before User Created Hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) 지원과 적용 범위를 확인한다. 로컬은 `auth.hook.before_user_created`, 개발 프로젝트는 Auth Hooks에서 전화번호 전용 가입을 허용하고 공개 이메일 계정 생성을 거절하는 훅을 먼저 연결한 뒤 Email을 켠다. 앱 화면이나 사용자가 보낸 관리자 표시에 의존하지 않는다. 운영자 발급 경로까지 차단되거나 공개 가입 차단을 보장할 수 없으면 Email을 꺼 둔다.

<a id="cloud-diff"></a>

## 개발 클라우드와 로컬의 차이 (8-8)

2026-12-17 8-8에서 개발 클라우드 프로젝트를 만들고 로컬과 대조했다([실행 기록](evidence/2026-12-17-cloud-compare.md) 2·3·6절). 남은 차이와 처리 방침(같은 날 사용자 결정), 8-9 첫 마이그레이션 뒤의 상태([8-9 기록](evidence/2026-12-17-first-migration.md))는 다음과 같다.

| 차이 | 로컬 | 개발 클라우드 | 처리 |
|---|---|---|---|
| Data API 노출 스키마 | api만(config) | `api`(대시보드 기본값 `public, graphql_public`에서 변경) | 8-9 첫 마이그레이션으로 api 스키마를 만든 **직후** 대시보드 설정을 api만으로 바꿨다(2026-12-17, REST 406 `PGRST106`, 8-9 기록 6절). 재적용 뒤에도 유지됐다. 새 프로젝트도 이 순서를 지킨다. api 없이 먼저 바꾸면 REST가 503 `PGRST002`가 된다 |
| 문자 재요청 간격 | 60초 | 실측 5초. 대시보드 Authentication → Rate Limits에는 SMS 사용자별 재요청 간격 칸이 없다(시간당 SMS 발송 수, 토큰 검증·가입 요청 한도, 사용자 지정 SMTP일 때만 이메일 사용자별 최소 간격만 있음, 8-9 기록 6절) | 문서 기준 60초로 맞춘다. 적용은 Management API의 Auth 설정 갱신이나 `config push`(`auth.sms.max_frequency`)로만 가능하고 둘 다 액세스 토큰이 필요하다. `config push`는 다른 설정도 함께 바꿀 수 있다. 아직 설정하지 않았고, 적용은 문자 업체 연결 전까지 하며 오케스트레이터 확인 뒤 한다. 그때까지는 시험 번호 외 발송이 불가해 당장 피해는 없다 |
| public 기본 권한(`postgres`가 만드는 객체) | anon·authenticated·service_role에 표 전체 권한·시퀀스·함수 실행 | 표에 TRUNCATE·REFERENCES·TRIGGER·MAINTAIN만, 시퀀스·함수 부여 없음 | 그대로 두고 같은 회수 SQL을 양쪽에서 실행해 대조했다. 우리 객체는 같음 118, 다름 3은 이 행의 public 기본 권한 차이 그대로다(2026-12-17, 8-9 기록 7절, [06 배포 기준 2](06-security.md#rows)) |
| OTP 유효 시간 | 6000초(CLI 고정) | 60초 | 일반 OTP 서버 만료 시험은 문자 업체 결정 뒤 |
| `postgres` statement_timeout | 0 | 2분 | 초기 적재·긴 관리 작업은 클라우드에서 2분 안에 끝나야 한다 |
| superuser | `supabase_admin` | 없음 | 클라우드 복원은 아래 [복원](#restore) 절차로만 한다 |

- 무료 플랜은 7일 동안 사용이 없으면 프로젝트가 일시정지된다. 클라우드 작업을 시작하기 전에 대시보드에서 상태를 확인하고 멈춰 있으면 재개한다. 시험 번호의 유효 기한은 2026-12-31이다.
- 8-8 작업 중 워커 터미널에 클라우드 DB 비밀번호와 secret 키가 표시된 적이 있다(같은 기록 11절). 사용자는 지금 교체하지 않기로 했다. 실데이터를 넣기 전(베타·운영 준비 전)에는 교체를 다시 권고한다([8단계 확인 항목](../plan/stages/08-backend.md#auth-constraint-follow-up)).

<a id="restore"></a>

## 백업 복원

원칙과 이유는 [06 백업 복원](06-security.md#restore)에 있다. 배포 역할 소유 표를 superuser가 아닌 `postgres`로 복원할 때는 다음 순서를 지킨다. 2026-12-17 8-9에서 실제 마이그레이션 객체로 이 순서를 시험했다([8-9 기록](evidence/2026-12-17-first-migration.md) 5절, 실행기 `supabase/experiments/8-9/8-9-restore.ps1`). 켜고 끄는 순서는 맞았고, 처음 절차(배포 역할의 INHERIT만)에 아래 보완을 더해야 원본과 같아졌다. 보완을 더한 절차는 로컬과 개발 클라우드 모두 통과했다. SET을 평소 FALSE로 바꾼 뒤의 복원 시험은 로컬에서만 했다(클라우드는 미입증).

복원 대상 역할은 `gym_deploy`와 함수 소유자 `gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync`다.

1. 역할은 pg_dump에 들어가지 않으므로 역할과 auth 데이터가 먼저 있어야 한다. 역할 덤프가 구성원 INHERIT·SET 옵션을 보존하는지는 시험하지 않았다(8-8 기록 7절). 덤프는 평소 상태(INHERIT·SET FALSE)로 `pg_dump -n api -n app -n private -n core`(소유자 포함)로 만든다. `postgres`가 `pg_read_all_data` 구성원이라 전환 없이 성공한다.
2. 복원 대상 역할의 SET을 TRUE로 켠다(`grant … to postgres with inherit false, set true`). 이때부터 06 배포 기준 3이 일시 완화된다. 빠뜨리면 다음 단계와 덤프의 소유자 변경이 `42501 must be able to SET ROLE`로 거절되어 모두 `postgres` 소유로 남는다.
3. 대상 스키마와 배포 역할의 스키마 권한을 먼저 만들고(`create schema … authorization gym_deploy`), 함수 소유자 역할 세 개에 private CREATE를 임시로 준다.
4. 복원 대상 역할의 INHERIT를 TRUE로 켜고 소유자를 포함한 덤프로 복원한다. `--no-owner`는 오류 없이 소유자를 잃는다(X3). `supabase db dump`도 pg_dump와 같은 순서라 2~4가 필요하다(X2·X7). 오류를 모두 모으고 스키마가 이미 있다는 `42P06` 외의 오류는 실패로 본다. 복원 뒤 3의 private CREATE를 회수한다.
5. 덤프에 들어가지 않는 auth 표 트리거를 마이그레이션 11절과 같은 문장으로 다시 설치하고(`8-9-restore-triggers.sql`), `select * from private.reconcile_auth_mirrors(true)`로 미러를 맞춘다.
6. 원본과 소유자·FK·인덱스·ACL·정책·함수 정의·트리거·행 수를 같은 확인 SQL(`8-9-catalog.sql`)로 대조한다.
7. INHERIT·SET을 함께 FALSE로 되돌리고(`grant … to postgres with inherit false, set false`) `pg_auth_members`에서 둘 다 FALSE인지 확인한다. 2·4를 빠뜨리면 데이터·PK·인덱스·FK나 소유자가 빠지고(X5, 8-9 `-NoSet`), 3·4의 함수 소유자 보완을 빠뜨리면 트리거 함수가 `postgres` 소유로 남고 ACL을 잃으며(8-9 `-DocOnly`), 7을 빠뜨리면 완화가 상시가 된다.

<a id="terms-site"></a>

## 로컬 약관 사이트 W

[약관 공개 사이트 W](terms-site-hosting.md)는 Supabase와 별개로 띄운다. 8단계 작업 2 전에 준비한다.

- 불변 원문 HTML과 버전 목록(manifest)은 정적 파일로, `/terms/{kind}/current.json`은 요청 시각에 현행을 고르는 선택 함수로 서빙한다. 호스팅 공급자는 미정이므로 공급자의 로컬 런타임 또는 같은 선택 로직의 작은 로컬 서버로 실행한다.
- 포트는 공급자를 정할 때 함께 정하되 Supabase 포트 범위(54320~54329)와 겹치지 않게 한다. 실기기는 신뢰하는 동일 망에서 PC 내부 주소로 접속하므로 Windows 방화벽에서 그 포트만 허용한다. 앱의 W 기준 주소 환경 변수(예: `EXPO_PUBLIC_TERMS_BASE_URL`)에 그 주소를 넣는다.
- 시드의 02 terms 행과 W manifest가 같은 약관 원본에서 만들어졌는지 (id, kind, version, document_url, effective_at)를 대조하고, current.json과 HTML meta 네 값이 같은지 확인한다.
- 로컬·시험은 배포 대상 설정값(W 호스트·DB 프로젝트)이 운영이 아닐 때 즉시 시행을 허용하는 예외다. 미래 전환은 선택 함수에 시각을 주입하고 시드의 effective_at을 시험 시각 기준으로 계산해 재현한다.

## 첫 마이그레이션 전 확인과 구현 후 회귀

[03 DB 설계](03-database-design.md) · [04 테이블과 제약](04-table-specification.md) · [05 함수 계약](05-database-functions.md#contract) · [06 역할과 권한](06-security.md)

동일한 시험을 로컬과 개발 클라우드에 각각 기록한다. 대상별로 PostgreSQL 주 버전(`SHOW server_version`), 실제 노출 스키마, 배포 역할의 역할 생성·전환, 지정 경로 래퍼의 Auth 조회, auth.users·auth.sessions 트리거 설치 권한, auth.users FK를 가질 수 있는 표 소유자, advisory 잠금 실행 권한, Edge 전용 연결을 대조한다([8-8 항목](../plan/stages/08-backend.md#auth-constraint-follow-up)). 2026-12-17 8-8 결과는 [실행 기록](evidence/2026-12-17-cloud-compare.md)에 있고, 남은 환경 차이는 [위 표](#cloud-diff)에 있다. 카탈로그 확인 뒤 격리된 시험 객체와 연결에서 실제 허용·거절을 확인한다. 권한 변경 실험은 폐기 가능한 환경에서 롤백한다. 미확인·불일치에 의존하는 SQL 확정은 보류한다.

| 시험 준비 | 실행과 기대값 |
|---|---|
| 배포 역할과 런타임 역할 | 배포 전용 NOLOGIN 소유자와 용도별 NOLOGIN·NOBYPASSRLS 함수 소유자를 분리한다. 예외는 지정 경로의 `postgres` 소유 auth 읽기 래퍼뿐이다([결정](auth-constraint-design.md#decision)). 8-8에서 R-FK가 사실로 확인돼 확정한 `postgres` 소유 자체 계정 표([04의 31](04-table-specification.md#s31))도 소유자 예외다. `postgres`의 `gym_*` 구성원 INHERIT·SET은 평소 FALSE다. SET은 배포 거래 안에서만([작성 규칙](#migration-rules)), INHERIT·SET은 [복원](#restore) 작업 동안만 켠다. INHERIT FALSE가 막는 것은 소유자·쓰기 권한이고, `postgres`는 `pg_read_all_data` 구성원이라 우리 표를 읽을 수 있어 덤프에는 전환이 필요 없다(8-9 기록 5절 D01). 8-9에서 만든 역할 이름과 권한은 [06 역할 표](06-security.md#roles)에 있다. 배포 계정만 필요한 역할로 전환하고 런타임은 소유자 전환·상속·DDL이 거절돼야 한다. 생성 역할별 전역 PUBLIC 함수 실행 기본값과 스키마 추가 부여, 기존 자동 권한을 각각 회수한다. 새 함수와 기존 함수에 대한 비허용 실행을 모두 시험한다. |
| 초기 모의 권한 시험 | 격리한 시험 표·함수로 api는 invoker, 비노출 private 진입점은 최소 권한 definer와 고정 검색 경로로 구성한다. core 직접 접근을 막고 ENABLE·FORCE RLS와 기본 거절, 선별 부여 전후의 허용·거절을 시험한다. |
| 구현 후 회귀 | 실제 31개 테이블([04](04-table-specification.md)의 01~28, 세션 미러·관리 표시 미러 29·30, 자체 계정 표 31)은 각각 생성 시점부터 ENABLE·FORCE RLS와 기본 거절을 확인한다. X1·01·02 구현 후 익명, 미완료, 회원 두 명, 별도 관리자와 두 센터로 실제 Data API와 역할별 별도 SQL 연결에서 재시험한다. 공개 범위는 X1 네 열·01이며 02는 유효한 회원·미완료 세션에만 허용한다. 허용 외 열, 직접 쓰기, 타인·타 센터 조회는 거절 또는 정책상 0행이어야 한다. 관리자 키로 대체하지 않는다. |
| Auth와 서버 경계 | 검사 역할이 세션 미러 표로 U·S 일치 및 종료·삭제 표식을 판정하고 다른 계정 조합은 거절하는지 본다. 로그인·로그아웃·삭제가 미러에 반영되는지 확인한다. 래퍼 판정과 가입·번호 변경·부여·정리의 advisory 순서 경합을 별도 연결로 재현해 교착 0건을 확인한다. 일반 사용자의 직접 변경과 래퍼·미러 표 직접 접근은 거절돼야 한다. 지정 경로 래퍼 밖의 권한 확대나 관리 객체 정책 변경으로 대신하지 않는다([결정](auth-constraint-design.md#decision)). 번호 확정 변경만 동기화하는 트리거를 시험한다. Edge별 전용 연결에서 담당 private 함수만 호출되고 원표·다른 서버 함수·삭제 자격 접근이 막혀야 한다. |
| 공개 가입 | 각 격리 환경에서 publishable key로 앱 밖에서 Auth를 직접 호출한다. 미등록 시험 번호로 A1 → A2 성공과 전화 전용 Auth 계정 1건 생성을 확인한다. 별도 미등록 시험 이메일로 유효한 암호를 쓴 `signUp`과 자동 생성을 허용한 이메일 OTP 요청을 각각 다른 주소로 시험한다. 각 요청이 가입 정책으로 거절되고 관리자 조회로 요청 전후 해당 Auth 계정이 모두 0건이어야 한다. |
| 관리자 이메일 채택 시 | 훅 적용 상태에서 운영자의 전용 계정 발급과 발급된 계정의 이메일·암호 로그인 성공을 각각 확인하고 공개 가입 시험을 반복한다. 02·03 구현 후 관리자 회원 절차 거절도 확인한다. |
| [Auth 세션](07-api-specification.md#auth) | A1은 발송 요청 응답까지만 확인한다. 기존 세션의 amr을 A1 결과로 쓰지 않는다. A2(sms) 성공 직후, 그 세션의 갱신 성공 직후, 별도 A3 성공 직후에 각각 해당 응답에서 발급된 액세스 토큰을 검증하고 사용자·세션 일치를 확인한다. amr 종류와 인증 후 경과 시간만 비교한다. 최근 인증 허용 시간은 amr의 해당 방식 시각 기준 가입 otp 10분, 탈퇴 password 5분으로 정했다([01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)). |
| 로컬 고정 코드와 앱 | 시험 번호로 A1 재요청 60초 제한, A2 오입력과 고정 코드 성공을 확인한다. 앱 구현 후 남은 시간과 만료 안내를 앱 타이머로 별도 확인한다. |
| 일반 OTP 서버 만료 | 문자 업체 결정 후 일반 발급이 가능한 시험 환경에서 고정 코드 대상이 아닌 번호를 쓴다. 실효 유효시간을 확인하고 서로 독립된 두 발급 건의 미사용 코드를 재전송 없이 각각 만료 직전·직후에 서버로 직접 검증해 성공·거절을 대조한다. 시험하지 못하면 서버 만료는 미입증으로 남긴다. |
| 비밀번호 저장 | 임시값이나 기존 값이 있을 수 있어 암호 열의 존재만으로 A4 성공을 판단하지 않는다. 격리한 미완료 계정에서 새 시험 암호로 A4 전후 별도 A3 실패·성공을 대조하고 같은 암호 재입력도 시험한다. 02 구현 후에는 미완료 상태에서 false도 대조한다. 해시·암호·토큰·번호·OTP는 남기지 않는다. |
| [T01](07-api-specification.md#test) 후속 | 미완료 02 허용, 05·22 차단, 관리자 02·03 거절, 종료 S 차단과 다른 폰 유지, 14세 전날 거절·당일 허용, 중복 03에도 회원·필수 동의 한 벌과 N 생성 전 거절 결과 0건을 별도 연결로 확인한다. 미구현 호출은 미시험으로 남긴다. |

[01의 시험 번호 설명](../foundation/01-tech-stack.md)과 Supabase Auth의 [v2.180.0](https://github.com/supabase/auth/blob/v2.180.0/internal/api/verify.go#L673-L693) 및 [master 검증 코드](https://github.com/supabase/auth/blob/master/internal/api/verify.go#L715-L751)에서 유효한 시험 번호의 고정 코드가 일치하면 일반 발급 시각과 만료 시간 검사 전에 성공한다. 실행 시 환경별 Auth 버전과 공급자 검증 경로를 대조한다. 시험 번호 설정 자체의 만료와 일반 OTP 만료는 구분한다.

[05 순서 실험](05-database-functions.md#order)은 첫 06 전에 별도로 수행한다. 풀 지연과 첫 DB 진입 뒤 미기록 거래를 분리하고 가상 잠금 관찰, 시계 역행·재시작 시 중단과 원 Q 복구를 입증한다. [25 결과](04-table-specification.md#s25)와 [26 접수](04-table-specification.md#s26)를 제3 연결에서 대조한다. 잠금 대기·결과 보관 기준과 푸시 업체·주기·발송 시각은 미정이다. T21·T30 입증 전 배포는 보류한다.

기록 한 행에는 환경·빌드·마이그레이션, 시험 ID, 역할·조건, 예상 응답과 행 수, 실측, 차이와 재시험 여부를 적는다. 8-6~8-9에서 실행한 시험은 [실행 기록](evidence/README.md)에 있고, 그 밖의 시험은 아직 실시하지 않았다.

<a id="migration-rules"></a>

### 마이그레이션 작성 규칙

첫 마이그레이션(역할·권한 기반)은 2026-12-17 8-9에서 이 규칙대로 만들었다(`supabase/migrations/20261217035041_first_migration_role_base.sql`, [8-9 기록](evidence/2026-12-17-first-migration.md)). 이후 마이그레이션도 같다.

- `migration new`에 이름을 주고 만든다. 객체 생성·회수·선별 부여는 한 거래로 묶고 FK 부모부터 준비한다. CLI는 파일 하나를 한 거래로 적용한다(8-9 실측: 실패하는 임시 마이그레이션은 만든 스키마 0, 이력 불변). 파일 첫 문장에서 실행 역할이 `postgres`인지 확인한다.
- **SET 켜기 → 작업 → 끄기**(사용자 결정 2026-12-17, [06 배포 거래의 SET](06-security.md#deploy-set)). `SET ROLE`이 필요한 구간 바로 앞에서 `grant <쓸 gym 역할> to postgres with inherit false, set true`, 구간 끝은 `reset role`, 같은 파일 안에서 `grant <같은 역할> to postgres with inherit false, set false`. 배포 뒤 `pg_auth_members`에서 `postgres`→`gym_*` 각 역할이 행 두 개이고 INHERIT·SET 모두 FALSE인지 시험한다(8-9 실행기 G01·G02).
- 역할별 전역 기본 권한 회수는 `ALTER DEFAULT PRIVILEGES FOR ROLE`이 아니라 그 역할로 `SET ROLE` 뒤 실행한다(`postgres`는 INHERIT FALSE라 `FOR ROLE`이 42501). [06 배포 기준 2](06-security.md#rows).
- 배포 역할 외 함수 소유자가 private에 함수를 만들 때는 같은 거래 안에서 private CREATE를 임시로 주고 회수한다.
- 폐기 가능한 로컬 DB와 시드임을 재확인한 경우에만 `db reset`으로 재적용한다. 초기화는 데이터를 지운다.
- 타입은 `gen types typescript --schema api`로 만든다. Windows PowerShell 5.1의 `>`는 UTF-16으로 저장되므로 `cmd /c "… > 파일"`로 UTF-8(BOM 없음)로 저장한다. 공용 원본은 `supabase/types/database.types.ts`이며 각 앱 출력과의 대조는 앱 폴더를 만드는 10단계에서 한다([01 Supabase CLI](../foundation/01-tech-stack.md#supabase-cli)).

<a id="cloud-reapply"></a>

### 개발 클라우드에 다시 적용하기

원격 `db reset --remote`는 이 소유 모델에서 쓸 수 없다. 원격 초기화의 스키마 삭제를 `postgres`가 실행하는데 우리 스키마 소유자는 `gym_deploy`이고 `postgres`는 INHERIT FALSE라 `42501 must be owner of schema private`로 실패한다(8-9 기록 6.1. 로컬 `db reset`은 DB를 통째로 다시 만들어 이 문제가 없다). 개발 클라우드에서 같은 버전의 마이그레이션 파일을 고쳐 다시 적용해야 할 때는 다음 순서로 한다. **운영 프로젝트에는 쓰지 않는다.**

1. 접속 대상이 개발 프로젝트인지와 지울 데이터(우리 스키마 표·auth 계정·시험 정책)를 값을 출력하지 않고 확인한다.
2. 비우기 직전 카탈로그 스냅숏(스키마·객체 수·트리거·역할·구성원·기본 권한·확장·이벤트 트리거·이력·`auth.users` 행 수)을 남긴다.
3. `postgres`가 ADMIN 행으로 `gym_deploy`의 SET을 잠시 켜고(`grant gym_deploy to postgres with inherit false, set true`), `set role gym_deploy; drop schema api, app, private, core cascade; reset role;`을 실행한 뒤 SET을 끈다.
4. 스냅숏과 대조해 사라진 것이 우리 스키마·그 객체·auth 표의 gym 트리거뿐인지 확인한다.
5. `migration repair --status reverted <버전> --remote=<URL>` → `db push --remote=<URL> --dry-run`으로 대상 확인 → 같은 명령으로 적용.
6. 적용 뒤 스냅숏을 다시 대조하고 실행기와 기본 권한 대조를 돌린다. 노출 스키마는 대시보드 설정이라 DB를 비워도 그대로다.

> 2026-12-20 백엔드를 Spring Boot + 관리형 PostgreSQL로 전환하기로 결정했다([결정 기록](spring-migration-decision.md)). 이 문서의 Supabase 전제 부분은 개정 예정이다.
