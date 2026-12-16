# 2026-12-17 · DB 권한 모의 시험과 Auth 실험 (8-6 · 8-7)

[기록 목록](README.md) · [로컬 준비](../local-setup.md) · [8단계 작업 순서](../../plan/stages/08-backend.md) · [06 역할과 권한](../06-security.md) · [01 개발 환경](../../foundation/01-tech-stack.md) · [1차 기록](2026-12-17-local-init.md)

| 항목 | 값 |
|---|---|
| 실행일 | 2026-12-17 |
| 기준 커밋 | `8ab3b80` (main, 원격 main과 같음을 시작 때 확인) |
| 작업 브랜치 | `feature/backend-auth-rls-tests` |
| 실행 위치 | 8단계 로컬 Supabase 전용 작업 공간 한 곳 |
| CLI | 루트 개발 의존성 `supabase` 3.6.0, `.\node_modules\.bin\supabase.cmd`로만 실행 |
| 엔진 | PostgreSQL 17.12, Auth(gotrue) v2.199.0, PostgREST 16.7 |
| 실험 스크립트 | `supabase/experiments/` (마이그레이션 아님, 재실행 가능, 시작·끝에 시험 객체 정리) |
| 결론 | 8-6 SQL 74건·Data API 14건, 8-7 SQL 25건·Auth/HTTP 43건이 최종 실행에서 모두 기대와 같음. 설계와 어긋나는 플랫폼 제약 4건(아래 3.4·4.9)은 결정이 필요함. analytics를 끈 뒤 Vector 재시작 문제는 사라짐 |

모든 시험은 폐기 가능한 시험 객체(`api`·`gt8_*`·`gt87_*`)와 시험 계정으로만 했고, 실행기 끝에서 정리 스크립트로 지웠다(정리 뒤 시험 역할·스키마·시험 계정 0개). 실제 마이그레이션은 만들지 않았다. 아래 "첫 실행 결함"은 스크립트 오류로 기대와 달랐던 실행이며, 원인과 수정 뒤 재실행 결과를 함께 적는다.

## 1. 시작 상태

| 항목 | 결과 |
|---|---|
| 시작 HEAD·브랜치 | `8ab3b80`, `feature/backend-local-init`, 작업 트리 깨끗함 |
| 원격 main | `8ab3b80` (배정과 일치) |
| 작업 브랜치 | `8ab3b80`에서 `feature/backend-auth-rls-tests` 생성 |
| Docker 엔진 | 29.9.2 linux, 조회 종료 코드 0 (이미 실행 중) |
| CLI 버전 | 3.6.0 |

## 2. 로컬 analytics 끄기와 기동 결과 (Vector 재시작 처리)

1차 기록의 Vector(로그 수집) 재시작은 Docker 엔진 API를 TCP 2375로 찾다가 생긴 것이었다. 2375 노출은 보안상 하지 않기로 했으므로 로컬 설정에서 analytics를 껐다.

| 설정 | 변경 전 | 변경 후 |
|---|---|---|
| `analytics.enabled` (`supabase/config.jsonc`) | `true` | `false` (이유를 주석으로 남김) |

| 순서 | 상황 | 명령 | 결과 |
|---|---|---|---|
| 1 | `api` 스키마 없음 | `start` (상태 검사 켬) | 약 60초 뒤 종료 코드 1. REST 상태 검사 503(`schema "api" does not exist`), CLI가 컨테이너를 정리함. 1차와 같은 원인이며 analytics와 무관 |
| 2 | `api` 스키마 없음 | `start --ignore-health-check` | 약 44초, 종료 코드 0. 컨테이너 10개(DB·Kong·Auth·REST·Realtime·Storage·pg-meta·Studio·Mailpit·Edge). **analytics·vector 컨테이너는 만들어지지 않음** |
| 3 | 2와 같음 | 게이트웨이 경유 REST 조회 | 503 `PGRST002`(스키마 캐시를 못 읽음) |
| 4 | 8-6 시험 객체를 남겨 `api` 스키마가 있는 상태 | `stop` 후 `start` (상태 검사 켬) | 약 15초, **종료 코드 0**. 10개 모두 실행, REST 조회 200 |
| 5 | 시험 정리 뒤 `api` 없음 | (상태 검사를 켠 `start`는 1과 같이 실패하므로 이후 실험은 `--ignore-health-check`로 기동) | - |

포트(127.0.0.1 TCP 연결 시험, 순서 2 직후): 54321·54322·54323·54324만 열림, **54327(analytics)은 닫힘**, 54320·54325·54326·54328·54329 닫힘.

판정: Vector 재시작 문제는 analytics를 꺼서 해소됨(일치). 상태 검사를 켠 `start`의 성공 조건은 `api` 스키마 존재뿐임을 확인했다(순서 1·4). 첫 마이그레이션이 `api` 스키마를 만들면 통과할 것으로 본다.

## 3. 8-6 DB 권한 모의 시험

기준: [로컬 준비](../local-setup.md)의 "배포 역할과 런타임 역할", "초기 모의 권한 시험" 행, [06](../06-security.md) 2·3절. 스크립트: `supabase/experiments/8-6-privileges.{ps1,sql}`, 정리 `8-6-privileges-cleanup.sql`.

### 3.1 시험 구성

| 구분 | 시험 객체 | 06의 대응 |
|---|---|---|
| 관리 계정 | `postgres`(로컬, superuser 아님·CREATEROLE·BYPASSRLS). 클라우드에서 마이그레이션을 돌리는 계정과 같은 수준 | 배포 경로 시작점 |
| 배포 전용 소유자 | `gt8_deployer` NOLOGIN·NOINHERIT·NOBYPASSRLS. 스키마·표·api 함수 소유 | 배포 전용 NOLOGIN 역할 |
| 배포 로그인 | `gt8_deploy_login` LOGIN. `gt8_deployer`에 SET만 허용, 상속 끔 | 배포 계정만 필요한 역할로 전환 |
| 함수 소유자 | `gt8_reader_owner`(회원 조회 진입점), `gt8_task_owner`(서버 작업) NOLOGIN·NOBYPASSRLS | 용도별 함수 소유자 |
| 런타임 | `gt8_runtime` LOGIN, 어떤 역할의 구성원도 아님. `gt8_private` USAGE와 `server_task` EXECUTE만 | Edge 등 서버 전용 연결(흉내) |
| 앱 역할 | `anon`, `authenticated`. PostgREST와 같게 `authenticator`로 접속한 뒤 SET ROLE, 토큰 클레임은 `request.jwt.claims`로 설정 | 공개·로그인 사용자 |
| 스키마 | `api`(노출 대상 이름, 임시), `gt8_private`(비노출 진입점), `gt8_core`(원표) | api / private / core |
| 표 | `gt8_core.items` (회원 두 명 U_A 2행·U_B 1행). ENABLE 후 FORCE RLS. 함수 소유자별 SELECT 정책만 | 원표, 기본 거절 |
| 함수 | api: `gt8_public_ping`, `gt8_my_items`(invoker → private), `gt8_not_granted`, `gt8_legacy`(기본값 회수 전 생성), `gt8_probe_extra` / private: `my_items`(definer, 토큰 sub의 행만), `server_task`·`other_task`(definer) | api invoker, private definer + 빈 search_path |

각 CHECK는 지정 주체의 **새 연결**(`\c`)에서 실행했다. Data API 시험은 게이트웨이(54321)로 publishable key와 실제 로그인 토큰을 써서 호출했다. 로그인 토큰은 관리 API로 번호 확정 시험 계정을 만들고 비밀번호 로그인으로 받았다(문자 발송 없음, 끝에 삭제).

### 3.2 역할별 허용·거절표 (최종 실행)

앱 역할과 런타임 (선별 부여 = 5단계에서 배포 역할·소유자가 부여한 뒤):

| 확인 | anon | authenticated | 런타임 | 근거 ID |
|---|---|---|---|---|
| core 원표 SELECT | 거절 | 거절 | 거절 | N01·N15 / A04·A14 / R04 |
| core 원표 직접 쓰기 (INSERT·UPDATE·DELETE) | 거절 | 거절 | 미시험(SELECT부터 거절) | N02·N16 / A15·A16 |
| 선별 부여 전 api 함수(`gt8_public_ping`, `gt8_my_items`) | 거절 | 거절 | 거절(api USAGE 없음) | N03·N06 / A01·A02 / R05 |
| 부여하지 않은 api 함수 `gt8_not_granted` | 거절 | 거절 | - | N05 / A17 |
| 기본값 회수 **전**에 만든 기존 함수 `gt8_legacy` | **허용**(PUBLIC 실행 권한이 남아 있음을 확인) | - | - | N04 |
| 같은 함수, PUBLIC 개별 회수 뒤 | 거절 | 거절 | - | N12 / A19 |
| 선별 부여 후 `gt8_public_ping` (anon·authenticated에 부여) | 허용 | 허용 | 거절 | N11 / A11 / R05 |
| 선별 부여 후 `gt8_my_items` (authenticated에만 부여) | 거절 | 허용, **본인 행만** (U_A 2행, U_B 1행, sub 없는 토큰 0행) | - | N13 / A12·B11·B12 |
| private 진입점 직접 호출 `gt8_private.my_items` | 거절 | 허용, api 경유와 같은 결과(2행) | 거절 | N07·N14 / A03·A13 / R03 |
| 서버 함수 `server_task` | - | 거절 | 허용(전체 3행 집계) | A18 / R01 |
| 다른 서버 함수 `other_task` | - | - | 거절. 자기에게 EXECUTE 부여 시도도 거절, 그 뒤에도 거절 | R02·R12·R13 |
| 배포 역할·함수 소유자로 SET ROLE | 미시험 | 거절 | 거절 | A20 / R06·R07 |
| DDL (api 함수, public 표, core 표, private 함수 생성) | 미시험 | 거절 | 거절 | A21·A22 / R08·R09·R10 |
| 담당 함수 소유자 변경 | - | - | 거절 | R11 |
| `auth.users` 직접 SELECT·UPDATE | - | 거절 | 거절 | A23·A24 / R14 |
| PUBLIC EXECUTE는 있으나 스키마 USAGE가 없는 함수 | 거절 | - | - | N09 |

배포·소유자 경로:

| 확인 | 결과 | 근거 ID |
|---|---|---|
| 배포 로그인이 전환 없이 스키마 생성 | 거절(상속 없음) | D01 |
| 배포 로그인 → `SET ROLE gt8_deployer` | 허용 | D02 |
| 배포 역할로 스키마·표·함수 생성, 기존 자동 권한 회수 | 허용 | D03 |
| 함수 소유자 변경, 새 소유자에게 스키마 CREATE 없음 | **거절** | D04 |
| 새 소유자에게 CREATE를 잠시 준 뒤 변경·즉시 회수 | 허용 | D05 |
| 배포 역할(소유자 아님)이 private 함수 EXECUTE 부여 | 거절 | G02 |
| 배포 로그인이 배포 역할을 거쳐 함수 소유자로 전환해 부여 | 허용 | G03 |
| 표 소유자, ENABLE만 켠 상태의 원표 SELECT | 허용 3행(소유자는 RLS 예외) | O01 |
| 표 소유자, FORCE 뒤 원표 SELECT | 허용 **0행**(소유자용 정책 없음 = 기본 거절) | O02 |
| 표 소유자, FORCE 뒤 INSERT | 거절(RLS 위반) | O03 |

카탈로그 대조:

| 확인 | 결과 | 근거 ID |
|---|---|---|
| `gt8_core.items` ENABLE·FORCE RLS | 둘 다 켜짐 | K10 |
| api 함수 5개 SECURITY INVOKER + `search_path` 빈 값 | 5개 | K11 |
| private 함수 3개 SECURITY DEFINER + `search_path` 빈 값 + 소유자 NOLOGIN·NOBYPASSRLS | 3개 | K12 |
| 시험 역할 중 BYPASSRLS·SUPERUSER·CREATEROLE·CREATEDB | 0개 | K13 |
| 런타임이 구성원인 역할 수 | 0개 | K14 |
| 배포 역할의 전역 함수 기본 권한 회수 기록 | 있음 | K15 |
| 기본값 회수 전 함수의 PUBLIC EXECUTE | 있음 | K01 |
| **스키마 단위 회수만** 한 뒤 만든 함수의 PUBLIC EXECUTE | **있음**(전역 기본값이 그대로 적용) | K02 |
| 전역 회수 뒤 만든 함수, 스키마에 anon 추가 기본 부여가 있을 때 | PUBLIC 없음, **anon만 EXECUTE**(스키마 추가 부여가 따로 남음) | K03 |

Data API 실제 호출(publishable key, 로그인 토큰):

| ID | 주체 | 요청 | 결과 |
|---|---|---|---|
| H01 | anon | `rpc/gt8_public_ping` | 200 |
| H02 | anon | `rpc/gt8_my_items` | 401 `42501` |
| H03 | anon | `rpc/gt8_not_granted` | 401 `42501` |
| H04 | anon | `rpc/gt8_legacy` (PUBLIC 회수 뒤) | 401 `42501` |
| H05 | anon | 원표 GET, `Accept-Profile: gt8_core` | 406 `PGRST106` (노출 스키마 아님) |
| H06 | anon | private 함수 RPC, `Content-Profile: gt8_private` | 406 `PGRST106` |
| H11 | authenticated | `rpc/gt8_public_ping` | 200 |
| H12 | authenticated | `rpc/gt8_my_items` | 200, 본인 행 2개만 |
| H13 | authenticated | `rpc/gt8_legacy` | 403 `42501` |
| H14 | authenticated | `rpc/gt8_not_granted` | 403 `42501` |
| H15 | authenticated | api에 없는 원표 GET | 404 `PGRST205` |
| H16 | authenticated | 원표 직접 쓰기, `Content-Profile: gt8_core` | 406 `PGRST106` |
| H17 | authenticated | 서버 전용 private 함수 RPC | 406 `PGRST106` |
| H18 | authenticated | `auth.users` GET, `Accept-Profile: auth` | 406 `PGRST106` |

참고 시험(public 스키마 자동 권한): 관리 계정이 `public`에 만든 새 표에는 기본 권한으로 anon·authenticated 권한이 자동으로 붙었고(X01), anon이 RLS 없는 그 표에 바로 INSERT할 수 있었다(X02). `api.auto_expose_new_tables`를 설정하지 않은 상태(생성 기본: 켬)다. 시험 표는 바로 지웠다.

### 3.3 첫 실행 결함과 재실행

| 실행 | 기대와 다름 | 원인 | 조치 |
|---|---|---|---|
| 1회차 | SQL 6건(G03 → A12·A13·B11·B12·R01), HTTP 1건(H12) | 스크립트 결함. 함수 소유자에게 자기 스키마(`gt8_private`) USAGE가 없어 소유자로 전환해도 EXECUTE를 부여하지 못함(`permission denied for schema`). 그 뒤 부여에 기대던 6건이 연쇄로 거절 | 소유자에게 `gt8_private` USAGE 부여를 추가 |
| 1회차 | A24가 권한 오류가 아닌 `UPDATE requires a WHERE clause`로 거절 | 로컬 DB의 WHERE 없는 UPDATE 차단(safeupdate로 보임)이 권한 검사보다 먼저 걸림 | 조건을 붙여 권한 오류(`permission denied for table users`)를 확인 |
| 2회차 이후 | 없음 (SQL 74/74, HTTP 14/14) | - | 이후 실행기 대기 조건을 "시험 함수가 스키마 캐시에 보일 때"로 바꾼 최종본도 다시 실행해 같은 결과 |

### 3.4 확인한 사실과 설계 영향

| 번호 | 사실 | 근거 | 06·문서와의 관계 |
|---|---|---|---|
| 8-6-a | 함수의 전역 PUBLIC EXECUTE 기본값은 **스키마 단위 회수로 지워지지 않는다**. 역할별 전역 회수가 따로 필요하고, 회수 전에 있던 함수는 개별 REVOKE가 필요하다 | K01·K02·N04·N12 | 06 2절 2항과 일치. 마이그레이션에 전역 회수 + 기존 객체 회수 둘 다 넣어야 함 |
| 8-6-b | 스키마별 **추가** 기본 부여는 전역 회수 뒤에도 따로 적용된다 | K03 | 06 2절 2항 "각 스키마의 추가 기본 부여도 제거"와 일치 |
| 8-6-c | 함수 소유자를 바꾸려면 새 소유자가 그 스키마의 **CREATE** 권한을 가져야 한다. 소유자가 EXECUTE를 부여하려면 그 스키마 **USAGE**가 필요하다. 소유자가 아닌 배포 역할은 부여하지 못한다 | D04·D05·G02·G03·3.3 | 06은 "소유자는 실제 사용하는 열·함수만"이라 함. 배포 거래 안에서 CREATE를 잠시 주고 회수하는 순서가 필요(결정·문서 반영 필요) |
| 8-6-d | FORCE RLS에서는 표 소유자도 정책이 없으면 0행·쓰기 거절 | O01~O03 | 06 2절 4항과 일치 |
| 8-6-e | 관리 계정 `postgres`는 `auth` 스키마 USAGE를 다른 역할에 부여할 수 없다(GRANT OPTION 없음). 따라서 전용 함수 소유자는 `auth.uid()`를 부를 수 없다. 시험 함수는 `request.jwt.claims`의 sub를 직접 읽었다 | K16 | 06 3절의 check_actor·정책 함수 구현 방식에 영향(4.9의 결정과 함께) |
| 8-6-f | `postgres`가 `public`에 만든 새 표·함수·시퀀스에는 anon·authenticated 권한이 기본으로 붙는다 | X01·X02, 기본 권한 카탈로그 | 앱 객체를 public에 두지 않으면 직접 영향은 없음. `api.auto_expose_new_tables` 값은 첫 마이그레이션 전에 결정 필요 |
| 8-6-g | `postgres`가 만든 역할에는 ADMIN 자격만 자동으로 생기고 SET·상속은 없다(PG 16 이후 동작, `createrole_self_grant` 빈 값) | 카탈로그의 구성원 표 | 소유자 전환이 필요한 배포 절차는 SET 자격을 명시적으로 줘야 함(4.9 C06에서 재확인) |

미확인·범위 밖: 컨테이너 안 루프백 접속은 trust 인증이라 시험 로그인 역할의 암호 인증은 시험하지 않았다. 실제 Edge Function의 DB 연결은 시험하지 않았다(런타임 LOGIN 역할로 흉내만 냄). 실제 28개 테이블과 54개 호출의 회귀는 구현 후 범위다. 개발 클라우드 대조는 프로젝트가 없어 미확인이다.

## 4. 8-7 Auth 실험

기준: [로컬 준비](../local-setup.md)의 "Auth와 서버 경계", "공개 가입", "Auth 세션", "로컬 고정 코드와 앱", "일반 OTP 서버 만료", "비밀번호 저장" 행, [01 9장](../../foundation/01-tech-stack.md), [07 Auth 어댑터](../07-api-specification.md#auth). 스크립트: `supabase/experiments/8-7-auth.{ps1,sql}`, `8-7-auth-session.sql`, 정리 `8-7-auth-cleanup.sql`.

시험 계정: config의 시험 번호(고정 코드 대상) 계정 A, 관리 API로 만든 번호 확정 계정 B, 번호 변경용 가짜 번호 하나, `example.invalid` 이메일 두 개. 번호·코드·암호·토큰·사용자 ID 값은 기록하지 않는다. 암호는 실행할 때마다 새로 만든 일회용 값이다.

### 4.1 Auth 실효 설정 (Auth 컨테이너 환경 변수, 지정 항목만)

| 항목 | 실효값 | 판정 |
|---|---|---|
| Auth 버전 | v2.199.0 | 기록 |
| `GOTRUE_EXTERNAL_PHONE_ENABLED` / `GOTRUE_SMS_AUTOCONFIRM` | true / false | 일치 |
| `GOTRUE_EXTERNAL_EMAIL_ENABLED` / `GOTRUE_DISABLE_SIGNUP` | false / false | 일치 |
| `GOTRUE_SMS_MAX_FREQUENCY` | 1m0s | 일치 |
| `GOTRUE_SMS_OTP_LENGTH` | 6 | 일치 (4.6의 CLI 고정값이기도 함) |
| `GOTRUE_SMS_OTP_EXP` | 6000 | 차이 유지 (4.6) |
| `GOTRUE_SMS_TEST_OTP` | 1건(값 미기록) | 일치 |
| `GOTRUE_PASSWORD_MIN_LENGTH` / 암호 변경 시 현재 암호 요구 | 8 / true | 일치 |
| `GOTRUE_JWT_EXP` / 갱신 토큰 회전 | 3600 / true | 기록 |
| `GOTRUE_RATE_LIMIT_SMS_SENT` / 공급자 | 30 / twilio(가짜 값) | 일치 |

### 4.2 공개 가입 (publishable key로 앱 밖에서 Auth 직접 호출)

| ID | 요청 | 결과 | 요청 전→후 해당 계정 수 | 판정 |
|---|---|---|---|---|
| E01 | 이메일 + 유효한 암호로 `signUp` | 400 `email_provider_disabled` | 0 → 0 | 일치 |
| E02 | 다른 이메일로 OTP 요청, 자동 생성 허용 | 422 `email_provider_disabled` | 0 → 0 | 일치 |
| E03 | 두 이메일 Auth 계정 합계(관리 조회) | 0 | - | 일치 |
| P01~P03 | 미등록 시험 번호 A1(`shouldCreateUser=true`) | 200. A1 직후 계정 1건 생성, 번호 미확정 | 0 → 1 | 기록 |
| P07·P08 | A2(sms, 고정 코드) | 200. 계정 1건, 번호 확정, 이메일 없음, 로그인 수단 `phone` 하나 | 1 → 1 | 일치 |
| P09 | A2 토큰의 session_id | `auth.sessions`에 같은 user_id로 1행 | - | 일치 |

### 4.3 Auth 세션과 amr (각 응답에서 발급된 액세스 토큰을 직접 해석)

| 시점 | amr 종류 | 발급 시각 − amr 시각 | 세션 | 사용자 일치 | 근거 |
|---|---|---|---|---|---|
| A2(sms) 성공 직후 | `otp` | 0초 | 새 세션 S1 | 일치 | P07 |
| 같은 세션 갱신 성공 직후(5초 대기 후 갱신) | `otp` | 6초 (amr 시각이 A2 때와 같음) | S1 유지 | 일치 | R01~R03 |
| 별도 A3(비밀번호) 성공 직후 | `password` | 0초 | 새 세션 S2, S1도 남음 | 일치 | W05·W06 |
| 기존 계정의 두 번째 A2 | `otp` | 0초 | 새 세션 S3 | 일치 | P11 |
| A2 `phone_change` 확인 직후 | `otp` | 0초 | 새 토큰 발급 | 일치 | Y05 |

- 모든 토큰의 aal은 `aal1`, 유효 기간은 3600초다.
- **갱신은 amr 시각을 새로 만들지 않는다.** 인증 후 경과 시간은 갱신과 무관하게 amr 시각부터 늘어난다. 따라서 "방금 인증했는지"는 토큰의 발급 시각(iat)이 아니라 amr의 timestamp로 판정해야 한다.
- **DB 함수에서 amr 읽기 확인**: Data API로 부른 invoker 함수가 `request.jwt.claims`에서 sub·session_id·amr을 읽어 반환했다(갱신 토큰 `otp`·경과 9초, 비밀번호 토큰 `password`·경과 2초). [01 10장](../../foundation/01-tech-stack.md)의 "DB 함수에서 amr 읽기" 미확인 항목은 로컬에서 확인됨.

### 4.4 로컬 고정 코드와 재요청 제한

| ID | 요청 | 결과 | 판정 |
|---|---|---|---|
| P05 | A1 직후 같은 번호로 재요청 | 429 `over_sms_send_rate_limit`, 메시지에 남은 초(57초) 표시 | 일치 (60초 제한) |
| P10 | 첫 A1 61초 뒤 재요청 | 200 | 일치 |
| P06 | A2 오입력 | 403 `otp_expired` ("Token has expired or is invalid") | 일치 (오입력과 만료가 같은 오류, 01 9장) |
| P07 | A2 고정 코드 | 200 | 일치 |

앱의 남은 시간·만료 안내는 앱 구현 후 별도 확인이다(범위 밖).

### 4.5 비밀번호 저장 확인 방법

A1이 계정을 만든 직후 암호 열에 이미 값이 있었다(P04, 서버가 넣은 임시값). **암호 열의 존재로는 A4 성공을 판단할 수 없다**는 문서의 주의가 맞다. 그래서 A4 전후의 별도 A3로 대조했다.

| ID | 요청 | 결과 | 판정 |
|---|---|---|---|
| W01 | A4 전, 새 시험 암호로 A3 | 400 `invalid_credentials` | 일치 |
| W02 | A4 규칙 위반 암호(소문자만 8자) | 422 `weak_password` | 일치 |
| W03 | A4 새 암호 (SMS 세션, 현재 암호 없이) | 200 | 일치 (OTP 세션은 현재 암호 검사 없음, 01 9장) |
| W04 | A4 같은 암호 재입력 | 422 `same_password` | 일치 |
| W05 | A4 뒤 같은 암호로 별도 A3 | 200, amr `password` | 일치 |
| W07 | 비밀번호 세션에서 A4, 현재 암호 없이 | 400 `current_password_required` | 일치 |
| W08 | 비밀번호 세션에서 A4, 현재 암호 포함 | 200 | 일치 |
| W09 | 변경 뒤 세션 존재 S1/S2/S3 | 없음/있음/없음 (변경한 세션만 남고 다른 세션 삭제) | 일치 |
| W12 | 바뀌기 전 암호로 A3 | 400 `invalid_credentials` | 일치 |

확인 방법(결정 초안): A4 성공 판정은 응답 200과 "새 암호로 별도 A3 성공"으로 한다. 암호 열·해시는 보지 않는다. 02가 false인 미완료 상태의 대조는 02 구현 후로 남긴다.

### 4.6 OTP 유효 시간과 일반 OTP 서버 만료

| 확인 | 방법 | 결과 | 판정 |
|---|---|---|---|
| 문서가 정한 값 | 01 9장, local-setup | 값 없음("앱 타이머와 같은 값으로 맞춤", 서버 기본 60초) | 설정 변경하지 않음 |
| 설정값 반영 여부 | `auth.sms.otp_expiry: 60`을 **임시로** 넣고 재기동 | 실효값 **6000 그대로**. 임시 변경은 되돌리고 재기동해 6000 재확인. 커밋한 설정에는 이 항목이 없음 | 차이 유지 |
| 원인 | 고정한 CLI 3.6.0 실행 파일의 문자열 조사 | 로컬 기동용 Auth 환경 변수 구성에 `GOTRUE_SMS_OTP_EXP:"6000"`, `GOTRUE_SMS_OTP_LENGTH:"6"`이 상수로 들어 있음. config의 `otp_expiry`를 쓰는 코드는 다른 설정 경로에만 있음 | 01 9장 "로컬 CLI는 이 값을 따로 고정"과 일치 |
| 시험 번호 경로 (1차 기록의 재대조 항목) | Auth v2.199.0 소스 `internal/api/verify.go` 원문 | `verifyUserAndToken`의 sms·phone_change 공통 분기에서 `GetTestOTP`가 있고 코드가 같으면 바로 성공을 반환한다. 만료 검사(`isOtpValid` → `isOtpExpired`)는 그 뒤 일반 코드에만 적용된다 | local-setup 95줄의 v2.180.0·master 설명과 같은 동작. 줄 번호는 확인하지 못함 |
| 일반 OTP 서버 만료 | - | 로컬은 고정 코드만 쓰고 실제 문자 업체가 없어 일반 발급 불가 | **미입증** (문자 업체 결정 후 시험 환경에서) |

### 4.7 세션 일치 판정과 끊긴 로그인의 토큰

`gt87_private.session_valid()`는 주체 인자 없이 토큰의 sub·session_id로 `auth.sessions`와 `auth.users`(삭제 표식 `deleted_at`)를 대조한다.

| ID | 조합(authenticated 새 연결) | 결과 | 판정 |
|---|---|---|---|
| V01 | A의 U + A의 S | 참 | 일치 |
| V03 | B의 U + B의 S | 참 | 일치 |
| V04 / V05 | A의 U + B의 S / B의 U + A의 S | 거짓 / 거짓 | 일치 |
| V06 / V07 | A의 U + 없는 S / session_id 누락 | 거짓 / 거짓 | 일치 |
| V02 | A의 U + A의 S, **NOBYPASSRLS 검사 소유자** | **거짓**(정상 세션인데 거짓) | 차이 → 4.9 |

| ID | 상황 | Data API(서명만 검증) | DB 세션 검사 | 전용 `GET /auth/v1/user` (API 버전 2024-01-01) |
|---|---|---|---|---|
| W10·W11 | A가 비밀번호를 바꿔 삭제된 다른 세션(S1·S3)의 옛 토큰 | 200 (통과) | 거짓 | 403 `session_not_found` |
| Z01~Z03 | B가 local 로그아웃(204)한 뒤 옛 토큰 | 200 (통과) | 거짓 | 403 `session_not_found` |
| Z04~Z06 | 관리 API로 A 삭제(200) 뒤 남은 세션 S2의 옛 토큰 | 200 (통과) | 거짓 | 403 `user_not_found` |

끊긴 로그인의 토큰은 만료 전까지 Data API를 통과하므로 DB의 세션 검사가 꼭 필요하다는 [01 9장](../../foundation/01-tech-stack.md)의 설명과 일치한다. 07의 `session_not_found`·`user_not_found` 판정 경로도 실측과 같다.

### 4.8 원행 잠금과 번호 동기화 트리거

| ID | 확인 | 결과 | 판정 |
|---|---|---|---|
| C04 | 잠금 전용 역할에 `auth.users` 열 UPDATE 부여(FOR UPDATE에 필요) | 경고 "no privileges were granted". `postgres`는 auth 표에 SELECT만 GRANT OPTION이 있음 | 차이 → 4.9 |
| L01 | 최소 권한 잠금 소유자의 고정 `FOR UPDATE` 함수 | 거절 | 차이 → 4.9 |
| L02 | 관리 계정 소유 잠금 함수로 A 행을 8초 잠근 동안, 별도 연결의 같은 행 UPDATE(lock_timeout 1.5초) | `lock timeout` | 잠금 경합 확인 (관리 권한으로만) |
| L03 | 같은 잠금 동안 A가 Auth로 사용자 정보 변경(PUT /user) | 약 4.1초 기다린 뒤 200 (잠금 해제 후 처리, 잠금 연결 전체 약 8.1초) | Auth의 원행 갱신도 같은 잠금에 막힘을 확인 |
| U01·U02·U03 | 일반 사용자(authenticated)의 `auth.users` UPDATE, `auth.sessions` DELETE, 잠금 함수 실행 | 모두 거절 | 일치 |
| C05 | 동기화 역할에 `auth.users` TRIGGER 부여 | 경고(부여 안 됨) | 설치자는 `postgres`만 가능(자기 TRIGGER 권한) |
| O02·T01 | 트리거 함수 소유자가 설치자(`postgres`)에게 EXECUTE 부여 → `auth.users`에 AFTER UPDATE 트리거 설치 | 허용 | 일치 (06 3절 "설치자에게 외부 함수 EXECUTE") |
| S01 | 동기화 소유자(NOBYPASSRLS)가 `auth.users`를 새 문장으로 재조회 | 거절(auth 스키마 USAGE 없음) | 차이 → 4.9. 시험 트리거는 NEW·OLD 값만 사용 |
| Y01·Y02 | 관리 API로 A 번호 확정 변경 | Auth 200, 회원 표 번호가 새 번호로 갱신 | 일치 |
| Y03·Y04 | B가 A6로 번호 변경 요청 | 200. 확인 전 auth 번호 불변, 변경 대기 열만 설정, **회원 표 불변** | 일치 (확정 변경만 동기화) |
| Y05·Y06 | B가 A2 `phone_change`(고정 코드)로 확인 | 200. auth 번호 변경, 회원 표 동기화 | 일치. 시험 번호 고정 코드가 번호 변경에도 적용됨(01 9장) |

트리거 함수는 Auth(`supabase_auth_admin`)의 갱신 거래 안에서 소유자 권한으로 실행됐고 Auth 응답에 오류가 없었다. 형식 오류·고유 충돌 때 Auth 거래까지 롤백되는지는 시험하지 않았다(06 T03, 구현 후).

### 4.9 설계와 어긋나는 플랫폼 제약 (결정 필요)

| 번호 | 사실 | 근거 | 영향과 선택지 (결정하지 않음) |
|---|---|---|---|
| 8-7-a | `auth.users`·`auth.sessions`는 RLS가 켜져 있고 정책이 없다. NOBYPASSRLS 소유자의 definer 함수는 열 권한을 받아도 **0행을 본다** | K01·K02·V02 | 06 1절·3절의 "비노출 검사 함수 소유자에게 필요한 열만"을 NOBYPASSRLS로는 구현할 수 없다. 관리 객체 정책은 바꾸지 않는다는 전제에서, 후보는 ① BYPASSRLS 검사 전용 소유자 + 필요한 열만 SELECT(시험에서 정상 판정, 허용 열 밖 조회는 거절 C11) ② `postgres` 소유 definer(권한이 넓음) |
| 8-7-b | `postgres`는 `auth` 스키마 USAGE를 부여할 수 없다. 시험에서는 USAGE가 있는 `anon`의 구성원으로 만들어 우회했다 | C03·C10 | 우회는 검사 소유자에게 anon의 다른 권한까지 상속시킨다. 우회 여부와 방식 결정 필요 |
| 8-7-c | 최소 권한 잠금 전용 소유자는 만들 수 없다(UPDATE 부여 불가 + 8-7-a·b). 잠금은 관리 권한 계정에서만 됐다 | C04·L01·L02 | [로컬 준비](../local-setup.md) 86줄대로 권한 확대 없이 **가입·부여 경합 설계를 재검토**해야 함 |
| 8-7-d | 트리거 설치자는 `postgres`만 될 수 있고(TRIGGER 부여 불가), 트리거 함수 소유자는 auth를 재조회할 수 없다 | C05·S01·T01 | 06 3절의 "새 문장에서 Auth와 01을 다시 읽는다"는 NOBYPASSRLS 소유자로 불가. NEW 값만 쓸지, 재조회용 권한을 8-7-a와 같은 방식으로 줄지 결정 필요 |

### 4.10 최근 인증 허용 시간 (결정 초안, 확정 아님)

| 동작 | 판정 근거 | 초안 값 | 실험 근거 |
|---|---|---|---|
| 03 가입 완료 | 토큰 amr에 `otp`가 있고, 그 timestamp부터 DB 현재 시각까지 경과가 허용 시간 이하 | 10분 (01 9장 예시값) | A2 직후 경과 0초. 갱신해도 amr 시각이 유지되므로 갱신으로 허용 시간을 늘릴 수 없음(R03). 로컬에서 A2 → 갱신 → DB 함수 호출까지 경과 9초 |
| 34 탈퇴 접수 | amr에 `password`가 있고 경과가 허용 시간 이하 | 5분 (01 9장 예시값) | A3 직후 DB 함수에서 경과 1~2초 |
| 공통 | iat가 아니라 amr timestamp 사용. 종류가 여러 개면 해당 종류의 timestamp를 사용. 세션 유효성(4.7)과 함께 검사 | - | 갱신 토큰의 iat는 새 값, amr 시각은 옛 값(R03) |

확정은 사용자·오케스트레이터 결정 사항이다. 서버 시계와 기기 시계 차이, 느린 네트워크 재시도 여유는 실기기 시험 뒤 다시 본다.

### 4.11 첫 실행 결함과 재실행

| 실행 | 기대와 다름 | 원인 | 조치 |
|---|---|---|---|
| 1회차 | SQL 5건(C10·C11·L01·S01이 허용, V02가 참), whoami 호출 404, 요약 줄 오류 | ① `postgres`가 자신이 만든 역할로 함수 소유자를 바꾸지 못해(`must be able to SET ROLE`) 함수가 `postgres` 소유로 남음(8-6-g) ② REST 스키마 캐시가 새 함수를 읽기 전에 호출 ③ PowerShell 5.1 배열 처리 오류. C05는 경고가 맞았으나 같은 블록의 다음 오류로 잘못 판정 | ① `postgres`에 시험 역할 SET 자격 부여(C06)와 새 소유자 CREATE 잠시 부여(O01) ② 캐시 반영 대기 조건 변경 ③ 집계 방식 수정, 확인 블록 분리 |
| 2회차 | 시작 정리 실패 | `auth` 표의 열 권한은 부여자가 `postgres`라 `DROP OWNED`로 지워지지 않음 | 정리 스크립트에서 `postgres`로 전환해 회수 |
| 3회차 | T01 거절(→ Y02·Y06 동기화 안 됨) | 소유자를 바꾼 뒤 설치자 `postgres`에게 트리거 함수 EXECUTE가 없음 | 소유자가 설치자에게 EXECUTE 부여(O02) |
| 4회차 | 판정상 없음 (SQL 25/25, Auth·HTTP 43/43) | 결과 판독에서 C10·C11·L01·S01이 의도한 이유가 아니라 `permission denied for function`으로 거절된 것을 발견. 소유자를 바꾼 뒤 호출자 `postgres`에게 EXECUTE가 없었음 | 각 소유자가 `postgres`에게 EXECUTE 부여 |
| 5회차(최종) | 없음 (SQL 25/25, Auth·HTTP 43/43). 거절 이유도 의도대로: C10·S01 `permission denied for schema auth`, C11·L01 `permission denied for table users` | - | 정리 뒤 시험 역할·시험 계정 0개 |

## 5. 8단계 작업 1 증거 대조표

[8단계 작업 순서](../../plan/stages/08-backend.md) 표의 작업 1과 [로컬 준비](../local-setup.md)의 관련 행을 이번 기록과 대조했다.

| 요구 증거·작업 | 이번 기록 | 판정 |
|---|---|---|
| Data API는 api만 노출 | 2절 설정, 3.2 H05·H06·H16~H18 (다른 스키마 요청 406) | 로컬 충족 |
| 기본 실행 권한 회수 | 3.2 K01~K03·K15·N03~N05·N12, 3.4 8-6-a·b | 로컬 충족 (모의 객체) |
| RLS 기본 거절 뒤 허용 열·함수만 개방 | 3.2 O01~O03·K10·A12~A16·B11·B12·H12 | 로컬 충족 (모의 객체) |
| private·core와 서버 역할 분리 | 3.2 R01~R14·N07·N14·A18 | 로컬 충족 (런타임 LOGIN 역할로 흉내, 실제 Edge 연결 미시험) |
| 배포 역할과 런타임 역할 (local-setup 83줄) | 3.2 D01~D05·G02·G03·A20·R06·R07·R11 | 로컬 충족. 소유자 변경 절차 보완 필요(8-6-c) |
| 초기 모의 권한 시험 (local-setup 84줄) | 3.2 전체 | 로컬 충족 |
| **역할별 비공개 데이터·직접 쓰기 거절표** | 3.2 | 로컬 모의 객체 기준 충족. 실제 28개 테이블은 구현 후 회귀(local-setup 85줄) |
| Auth와 서버 경계 (local-setup 86줄) | 4.7·4.8 | 부분 충족. 세션 판정·직접 변경 거절·트리거는 확인. 최소 권한 잠금은 불가(8-7-c, 설계 재검토 필요). Edge 전용 연결 미시험 |
| 공개 가입 (local-setup 87줄) | 4.2 | 로컬 충족. 개발 클라우드 미확인 |
| **실제 amr** | 4.3 | 로컬 충족 (A2·갱신·A3, DB 함수에서 읽기 포함) |
| 로컬 고정 코드와 재요청 제한 (local-setup 90줄) | 4.4 | 로컬 충족. 앱 타이머는 앱 구현 후 |
| **OTP 만료** | 4.6 | 부분. 로컬 실효값 6000 고정 원인과 시험 번호 경로 확인. 일반 OTP 서버 만료는 미입증 |
| **비밀번호 저장 확인 방법** | 4.5 | 로컬 충족 (방법 초안 포함). 02 false 대조는 02 구현 후 |
| **최근 인증 허용 시간 결정 기록** | 4.10 | 초안만. 확정 결정은 남음 |
| 관리자 이메일 채택 시 (local-setup 88줄) | - | 범위 밖 (관리자 로그인 수단 미정) |
| 로컬·클라우드 대조 (작업 1의 전제, 08 "첫 마이그레이션 전에" 2항) | - | 미확인 (개발 클라우드 프로젝트 없음) |

## 6. 문서에서 고칠 점 (이번에는 고치지 않음)

- [06](../06-security.md) 1절 관리 객체 경계와 3절: NOBYPASSRLS 검사·동기화 소유자로는 auth 표를 읽을 수 없고, `postgres`는 auth 스키마 USAGE·auth 표 UPDATE·TRIGGER를 부여할 수 없다(4.9). 결정 뒤 소유자 속성과 재조회 방식을 고쳐야 한다.
- [06](../06-security.md) 2·3절 배포 기준: 함수 소유자 변경 시 새 소유자의 스키마 CREATE, 소유자의 자기 스키마 USAGE, 관리 계정의 SET 자격이 필요하다(8-6-c·g). 배포 순서에 넣어야 한다.
- [01 10장](../../foundation/01-tech-stack.md): "로그인 토큰의 amr 읽기"와 "문자 인증번호 유효 시간"의 로컬 확인 결과(4.3·4.6)를 반영할 수 있다. 9장 "로컬 CLI는 이 값을 따로 고정"에 CLI 3.6.0의 상수값 6000(자릿수 6도 상수)을 적을 수 있다.
- [로컬 준비](../local-setup.md) 95줄: Auth v2.199.0도 같은 시험 번호 경로임을 추가할 수 있다.
- [1차 기록](2026-12-17-local-init.md) 남은 항목의 "첫 마이그레이션(8-6)" 표현은 단계 번호와 맞지 않는다(8-6은 권한 모의 시험). 기록 파일이라 고치지 않고 여기서만 밝혀 둔다.
- `api.auto_expose_new_tables`(8-6-f)를 어떻게 둘지 local-setup이나 06에 결정이 없다.

## 7. 종료와 남은 항목

| 항목 | 결과 |
|---|---|
| 시험 객체 정리 | 8-6·8-7 정리 스크립트 실행, 시험 역할·스키마·시험 계정 0개 |
| `stop` | 종료 코드 0, 프로젝트 컨테이너 0개 |
| 포트 54320~54329 | `stop` 뒤 127.0.0.1 연결 시험 10개 모두 닫힘, `Get-NetTCPConnection` LISTEN 0개 |
| Docker Desktop | 켜 둠 (서버 응답 29.9.2) |

남은 항목:

- 결정 필요: 4.9의 네 가지(검사 소유자 BYPASSRLS 여부, auth 스키마 USAGE 우회, 원행 잠금을 쓰는 가입·부여 경합 설계, 트리거 재조회), 4.10 최근 인증 허용 시간 확정, `api.auto_expose_new_tables` 값.
- 미입증·미확인: 일반 OTP 서버 만료(문자 업체 결정 후), 실제 Edge 전용 연결, 시험 로그인 역할의 암호 인증, 트리거 실패 시 Auth 거래 롤백, 개발 클라우드 대조 전부.
- 1차 기록의 남은 차이 3건 처리: OTP 유효 시간은 차이 유지(문서에 값 없음, 로컬 CLI 상수), Vector 재시작은 analytics 끄기로 해소, 망 노출은 이번 범위 밖(실기기 연결 전 처리).
