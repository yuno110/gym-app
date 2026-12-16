# 2026-12-17 · 로컬 초기 구성과 첫 기동 (8-0 ~ 8-5)

[기록 목록](README.md) · [로컬 준비](../local-setup.md) · [01 개발 환경](../../foundation/01-tech-stack.md)

| 항목 | 값 |
|---|---|
| 실행일 | 2026-12-17 |
| 기준 커밋 | `3e55c56` (main) |
| 작업 브랜치 | `feature/backend-local-init` (이 기록과 같은 커밋에 실행 결과물 포함) |
| 실행 위치 | 8단계 로컬 Supabase 전용 작업 공간 한 곳. 다른 체크아웃에서는 `start`하지 않음 |
| CLI | 루트 개발 의존성 `supabase` 3.6.0, `.\node_modules\.bin\supabase.cmd`로만 실행 |
| 결론 | 도구·엔진·CLI 고정·설정은 준비됨. `start`는 `api` 스키마가 없어 REST 상태 검사에서 실패(예상된 원인). 상태 검사를 무시한 진단 기동에서 나머지 서비스 정상, `stop` 후 포트 0개 |

## 1. 사전점검 (8-0)

[로컬 준비](../local-setup.md)의 읽기 전용 사전점검 명령을 Docker Desktop 실행 전에 그대로 돌렸다.

| 항목 | 결과 | 판정 |
|---|---|---|
| Node | v24.20.0 | 일치 (24계열 24.3 이상) |
| npm | 11.19.0 | 일치 |
| Git | 2.55.0 (Windows) | 일치 |
| Windows | 10.0.26300, 하이퍼바이저 있음 | 일치 |
| RAM | 15.6GB | 권장 16GB에 약간 못 미침. 기동 뒤 자원 부족은 관찰되지 않음 |
| WSL | 2.7.12.0, 커널 6.18.33.2-2, VERSION 2 배포판 2개 | 일치 (배포판 수만으로 엔진 판정하지 않음, 2절에서 확인) |
| Docker 클라이언트 | 29.9.2 | 일치 |
| Docker 대상 | `DOCKER_HOST` 미설정, 현재 컨텍스트가 로컬 named pipe | 일치 |
| Docker 엔진 | 서버 조회 종료 코드 1 (Desktop 미실행) | 이 시점 미준비 → 2절에서 기동 |
| 프로젝트 파일 | `package.json`, `package-lock.json`, `supabase.cmd`, `supabase/migrations`, 설정 파일 세 종류 모두 없음 | 새 프로젝트로 확인 |
| 상위 폴더 | 작업 공간 위 모든 상위 폴더에 `supabase/` 없음 | 상위 프로젝트 오선택 위험 없음 |
| TCP 54320~54329 | LISTEN 0개 | 충돌 없음 (아래 조회 한계 참고) |
| 제외 포트 범위 | IPv4·IPv6 모두 50000~50059만 | 54320~54329와 겹치지 않음 |

조회 한계: 이 PC에서는 Supabase 컨테이너 포트가 기동 중에도 `Get-NetTCPConnection`·`netstat`의 LISTEN 목록에 나타나지 않았다. 이 PC의 WSL은 mirrored 네트워킹 모드(`.wslconfig`의 `networkingMode=mirrored`)이고, 이것이 원인으로 보인다(직접 입증하지는 않음, 5절 망 노출 확인 참고). 그래서 기동 중·종료 후 포트 상태는 127.0.0.1로의 TCP 연결 시험으로 판정했다(5절). 사전점검의 LISTEN 0개는 다른 프로그램의 일반 리스너가 없다는 뜻으로만 본다.

## 2. Docker 엔진 기동 (8-1)

| 항목 | 결과 | 판정 |
|---|---|---|
| 실행 | Docker Desktop을 에이전트가 직접 실행 | - |
| 서버 조회 | 실행 약 9초 뒤 `docker version` 서버 응답 `29.9.2 linux`, 종료 코드 0 | 일치 |
| 엔진 종류 | 엔진 커널이 `microsoft-standard-WSL2` 계열, 운영체제 `Docker Desktop`, Docker Desktop 전용 WSL 배포판이 VERSION 2로 실행 중 | WSL2 엔진 확인 |
| 엔진 자원 | 메모리 약 5.8GiB(6,213,459,968바이트), CPU 8개, 저장 드라이버 overlayfs | 기록 (PC RAM 15.6GB 중 엔진 할당) |
| 작업 후 | `supabase stop` 뒤에도 Docker Desktop은 켜 둠, 서버 응답 유지 | - |

## 3. CLI 고정 설치 (8-3)

| 항목 | 결과 | 판정 |
|---|---|---|
| 설치 가능 버전 | npm `latest` 태그 3.6.0, 3.6.x 정식판은 3.6.0뿐(3.6.1은 베타) | 3.6.0 선택 |
| 루트 패키지 | `private: true` 루트 `package.json` 새로 작성, 앱 의존성 없음 | 일치 |
| 설치 | `npm install --save-dev --save-exact supabase@3.6.0` 종료 코드 0, `devDependencies.supabase` = `3.6.0`(범위 기호 없음), 취약점 0 | 일치 |
| 버전 확인 | `.\node_modules\.bin\supabase.cmd --version` = 3.6.0 | 일치 |
| 재현 | 별도 임시 폴더에 `package.json`·`package-lock.json`만 복사해 `npm ci` 종료 코드 0, 그 폴더의 `supabase.cmd --version` = 3.6.0, 잠금 파일 해시 동일. 임시 폴더는 삭제 | 일치 |
| 커밋 대상 | `package.json`, `package-lock.json`. `node_modules/`는 기존 `.gitignore`로 제외 | 일치 |

## 4. 초기화와 설정 대조 (8-4)

`init` 전 설정 파일 세 종류가 모두 없음을 다시 확인하고 `supabase.cmd init --workdir .`을 실행했다(종료 코드 0). 생성 파일은 `supabase/config.jsonc`, `supabase/.gitignore`, `supabase/README.md`와 커밋하지 않는 `supabase/.temp/`다. 설정 파일은 `config.jsonc` 하나뿐이라 형식 충돌이 없다.

`init`은 실험용 새 로컬 스택을 쓰려면 `init --force`로 설정을 다시 만들라고 안내했다. 설정 파일을 교체하는 작업이고 이번 범위가 아니어서 따르지 않았다.

아래 "실측"은 진단 기동(5절) 중 Auth·REST 컨테이너에 실제로 전달된 값을 항목 이름으로만 확인한 것이다. 비밀값은 조회하지 않았다.

| 기준 문서 | 항목 | 설정 (3.6 형식) | 실측 | 판정 |
|---|---|---|---|---|
| local-setup 61줄 | 적용 설정 파일 | `supabase/config.jsonc` 하나 | 같음 | 일치 |
| local-setup 64줄 | project_id | `backend-local` (`init`이 작업 폴더 이름으로 생성) | - | 기록. 커밋되므로 다른 체크아웃도 같은 ID·포트를 씀 → 동시 기동 금지 |
| 01 6장, local-setup 53줄 | API·DB·Studio·Mailpit 포트 | 54321, 54322, 54323, 54324 | 4개 모두 연결됨 | 일치 |
| local-setup 53줄 | 보조 포트 | shadow DB 54320, pooler 54329(꺼짐), analytics 54327, Edge 검사기 8083 | 54327만 열림, 54320·54329 닫힘, 8083은 호스트에 게시되지 않음 | 기록 |
| local-setup 64줄 | DB 주 버전 | `db.major_version` 17 | `SHOW server_version` = 17.12 | 로컬 확인. 개발 클라우드와의 대조는 미확인 |
| local-setup 64줄, 06 | Data API 노출 스키마 | `api.schemas` = `["api"]` (기본 `public`, `graphql_public` 제거) | REST가 `db-schemas=api`로 기동 시도 | 설정 일치. `api` 스키마가 아직 없어 REST 비정상(5절) |
| local-setup 64줄 | 검색 경로 | `api.extra_search_path` = `public`, `extensions` (생성값 유지) | - | 기록. 8-6 권한 실험 때 재검토 |
| local-setup 83·84줄 | 새 객체 자동 노출 | `api.auto_expose_new_tables` 주석 상태(생성 기본: 켬) | - | 범위 밖. 8-6에서 기본 권한 회수와 함께 결정 |
| local-setup 64줄 | 시드 | `db.seed.sql_paths` = `./seed.sql`, 파일 없음 | 기동 시 "일치하는 파일 없음" 안내 | 기록. 시드 작성 때 정리 |
| local-setup 64줄 | 기존 마이그레이션 | 없음 | - | 기록 |
| local-setup 65줄, 01 9장 | 전체 가입 | `auth.enable_signup` = true | `GOTRUE_DISABLE_SIGNUP=false` | 일치 |
| local-setup 65줄, 01 9장 | SMS 공급자 | `auth.sms.enabled` = true | `GOTRUE_EXTERNAL_PHONE_ENABLED=true` | 일치 |
| local-setup 65줄, 01 9장 | 번호 변경 확인 | `auth.sms.enable_confirmations` = true | `GOTRUE_SMS_AUTOCONFIRM=false` | 일치 |
| local-setup 65줄, 01 9장 | Email 공급자 | `auth.email.enabled` = false | `GOTRUE_EXTERNAL_EMAIL_ENABLED=false` | 일치 |
| local-setup 65줄, 01 9장 | MFA 등록 | `auth.mfa.totp.enroll_enabled`, `auth.mfa.phone.enroll_enabled` = false (생성 기본값 그대로) | TOTP·Phone 등록·검증 모두 false | 일치 |
| local-setup 65줄, 01 9장 | 시험 번호와 고정 코드 | `auth.sms.test_otp`에 01 예시 시험 번호 1개 | 시험 번호 1건 전달됨 | 일치 |
| local-setup 65줄, 01 9장 | 로컬 전용 가짜 공급자 | `auth.sms.twilio.enabled` = true, 세 값 모두 `placeholder` | `GOTRUE_SMS_PROVIDER=twilio` | 일치. 생성 파일은 `auth_token`에 `env(...)` 참조를 권하지만 01 예시대로 가짜 값을 적음(실제 자격 아님) |
| local-setup 65줄, 01 9장 | OTP 자릿수 | `auth.sms.otp_length` = 6 (3.6 형식에 있는 항목, 기본값과 같음) | `GOTRUE_SMS_OTP_LENGTH=6` | 일치 |
| local-setup 65줄, 01 9장 | 재요청 간격 | `auth.sms.max_frequency` = `60s` (생성값 `5s`) | `1m0s` | 일치 |
| 01 9장 | OTP 유효 시간 | `auth.sms.otp_expiry` 설정 안 함 (스키마 기본 60). 앱 타이머와 맞출 값이 미정 | `GOTRUE_SMS_OTP_EXP=6000` | 차이. 미설정 상태에서 로컬 CLI가 6000초를 전달함(01의 "로컬은 따로 고정" 설명과 같은 현상). 값을 넣었을 때 반영되는지는 미확인 → 8-7 Auth 실험에서 확인 |
| local-setup 65줄, 01 9장 | 암호 최소 길이 | `auth.minimum_password_length` = 8 (생성값 6) | `GOTRUE_PASSWORD_MIN_LENGTH=8` | 일치 |
| local-setup 65줄, 01 9장 | 암호 필수 문자 | `auth.password_requirements` = `lower_upper_letters_digits_symbols` | 소문자·대문자·숫자·특수문자 네 묶음, 특수문자 목록이 01과 같음 | 일치 |
| 01 9장 | 비밀번호 변경 시 현재 비밀번호 | `auth.email.require_current_password` = true | `GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD=true` | 일치. 형식 차이: 01은 Dashboard 이름만 적었고 3.6 형식에서는 `auth.email` 아래에 있으나 Auth에는 전역 값으로 전달됨 |
| 01 9장 | 문자 발송 한도 | `auth.rate_limit.sms_sent` = 30 (생성값) | `GOTRUE_RATE_LIMIT_SMS_SENT=30` | 일치 (기본 시간당 30건) |
| local-setup 66줄 | 기기용 노출 범위 | 포트 설정만 있고 바인딩 주소 항목 없음 | API·DB·Studio·Mailpit·analytics가 모든 주소(`0.0.0.0`, `[::]`)에 게시됨. PC 자신의 Wi-Fi IP로 연결하면 5개 모두 닫힘(5절 망 노출 확인) | 차이. 문서는 "실기기에는 API만, DB와 Studio는 열지 않음". 다른 기기에서 실제로 닿는지는 미확인 → 처리 계획은 남은 항목 참고 |
| local-setup 67줄 | 설정 예시 변수 | 이번에 예시 파일을 만들지 않음. 커밋 대상에 키·URL 값 없음 | - | 범위 밖 (앱 구성 때 이름만 둔 예시 작성) |

## 5. 기동 시험 (8-5)

| 순서 | 명령 | 결과 | 판정 |
|---|---|---|---|
| 1 | `start` | 이미지 내려받기 포함 약 288초 뒤 종료 코드 1. REST 상태 검사가 503으로 시간 초과하고 CLI가 컨테이너를 스스로 정리함. REST 로그: `schema "api" does not exist` 반복 | 실패. 원인은 노출 스키마 `api`가 아직 없음(마이그레이션 전이라 예상된 상태) |
| 2 | `start --ignore-health-check` (설정 파일은 그대로) | 약 83초, 종료 코드 0 | 진단 기동 성공 |
| 3 | `status -o json` | 종료 코드 0. 출력은 키·URL을 포함하므로 저장소에 남기지 않음 | 성공 |
| 4 | `SHOW server_version` (DB 컨테이너 안에서 실행) | 17.12 | 기록 |
| 5 | `stop` | 종료 코드 0. 프로젝트 컨테이너 0개, 데이터 볼륨은 유지(기본 동작) | 성공 |

진단 기동 중 서비스 상태:

| 서비스 | 상태 | 확인 방법 |
|---|---|---|
| DB | 정상 | 컨테이너 상태 검사 healthy, 17.12 응답 |
| API 게이트웨이 | 정상 | 상태 검사 healthy, 54321 연결 |
| Auth | 정상 | 상태 검사 healthy, 게이트웨이 경유 Auth 상태 조회 200 |
| REST(Data API) | 비정상 | 게이트웨이 경유 조회 503. `api` 스키마가 없어 스키마 캐시를 읽지 못함 |
| Realtime, Storage, pg-meta | 정상 | 상태 검사 healthy |
| Studio | 정상 | 상태 검사 healthy, 54323 응답 307(내부 이동) |
| Mailpit | 정상 | 상태 검사 healthy, 54324 응답 200 |
| Analytics | 정상 | 상태 검사 healthy, 54327 연결 |
| Edge Runtime | 실행 중 | 상태 검사 없음, 재시작 0회 |
| Vector(로그 수집) | 비정상 | 재시작 반복. 로그상 Docker 엔진 API를 호스트의 TCP 2375로 찾다가 연결 거절됨. Docker Desktop의 "tcp://localhost:2375 노출" 설정이 꺼져 있기 때문으로 추정(설정 확인은 안 함). 영향은 컨테이너 로그 수집으로 보임 |

포트 (127.0.0.1 TCP 연결 시험):

| 포트 | 진단 기동 중 | `stop` 후 |
|---|---|---|
| 54320 | 닫힘 | 닫힘 |
| 54321 | 열림 | 닫힘 |
| 54322 | 열림 | 닫힘 |
| 54323 | 열림 | 닫힘 |
| 54324 | 열림 | 닫힘 |
| 54325, 54326 | 닫힘 | 닫힘 |
| 54327 | 열림 | 닫힘 |
| 54328, 54329 | 닫힘 | 닫힘 |

`stop` 후 54320~54329에 열린 포트 0개, `Get-NetTCPConnection` LISTEN 0개.

망 노출 확인 (같은 날 보정 때 진단 기동을 다시 해서 확인하고 `stop`, 경로·IP 값은 기록하지 않음):

| 항목 | 확인 방법 | 결과 |
|---|---|---|
| WSL 네트워킹 모드 | 사용자 `.wslconfig` 조회 | `networkingMode=mirrored` |
| 컨테이너 포트 게시 | `docker ps` 포트 열 | 54321~54324·54327이 `0.0.0.0`과 `[::]`에 게시됨 |
| Windows LISTEN 목록 | `Get-NetTCPConnection -State Listen` | 기동 중에도 54320~54329 0개 |
| WSL VM 방화벽(Hyper-V 방화벽) | `Get-NetFirewallHyperVVMSetting`, `Get-NetFirewallHyperVProfile` | WSL VM 대상 방화벽 사용, 들어오는 연결 기본 동작 Block(세 프로필 모두) |
| 54320번대 허용 규칙 | `Get-NetFirewallHyperVRule`(WSL VM, 들어오는 허용), `Get-NetFirewallRule`+`Get-NetFirewallPortFilter`(호스트 들어오는 허용) | 54320번대 포트를 허용하는 규칙을 찾지 못함 |
| 네트워크 프로필 | `Get-NetConnectionProfile` | Wi-Fi 연결이 Public |
| PC 자신의 Wi-Fi IP로 연결 | TCP 연결 시험(2초 제한) | 54321~54324·54327 모두 닫힘. 같은 시점 127.0.0.1로는 모두 열림 |
| 다른 기기에서 연결 | - | 미확인 |

해석: 컨테이너는 모든 주소에 게시되지만, mirrored 모드의 WSL VM에 Hyper-V 방화벽이 들어오는 연결을 기본 차단하고 있어 현재는 PC 밖에서 닿지 않을 가능성이 높다. 다른 기기에서 시험하지 않았으므로 노출되지 않는다고 판정하지는 않는다.

내려받은 이미지 버전: postgres 17.12.0.006, gotrue v2.199.0, postgrest v16.7, kong 2.8.1, realtime v2.190.3, storage-api v1.106.5, postgres-meta v1.1.1, studio 2026.12.07, edge-runtime v1.81.0, logflare 1.50.15, vector 0.58.0, mailpit v1.31.3. Auth v2.199.0은 [로컬 준비](../local-setup.md) 95줄에서 대조한 v2.180.0·master 검증 코드와 다른 버전이라 시험 번호 경로는 8-7에서 다시 대조한다.

## 남은 항목

- `api` 스키마를 만드는 첫 마이그레이션 전까지 상태 검사를 켠 `start`는 계속 실패한다. 첫 마이그레이션(8-6) 뒤 `start`를 다시 시험한다.
- 남은 차이 3건의 처리 계획:
  - OTP 유효 시간(로컬 실효값 6000초): 8-7 Auth 실험에서 `auth.sms.otp_expiry` 값을 설정한 뒤 반영 여부를 확인한다.
  - 망 노출(모든 주소 게시): 실기기 연결 전 방화벽에서 54321만 허용하고, 다른 기기에서 DB(54322)·Studio(54323)에 접근할 수 없음을 확인한다.
  - Vector 재시작(로그 수집에만 영향): Docker 2375 노출은 하지 않으며, analytics 비활성화 여부는 첫 마이그레이션 단계(8-6)에서 결정한다.
- 개발 클라우드와의 PostgreSQL 주 버전·노출 스키마·Auth 설정 대조는 클라우드 프로젝트가 없어 미확인이다.
