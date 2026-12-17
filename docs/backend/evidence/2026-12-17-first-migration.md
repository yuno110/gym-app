# 2026-12-17 · 첫 마이그레이션 (8-9)

[기록 목록](README.md) · [8단계 작업 순서](../../plan/stages/08-backend.md#auth-constraint-follow-up) · [auth 제약 설계 결정](../auth-constraint-design.md#decision) · [06 역할과 권한](../06-security.md) · [04 테이블 명세](../04-table-specification.md) · [로컬 준비](../local-setup.md) · [8-8 클라우드 대조](2026-12-17-cloud-compare.md)

| 항목 | 값 |
|---|---|
| 실행일 | 2026-12-17 |
| 기준 커밋 | `219bb99` (main. 시작 때 `git fetch origin` 뒤 `git ls-remote origin refs/heads/main`이 같은 커밋임을 확인) |
| 작업 브랜치 | `feature/first-migration` (`219bb99`에서 생성. 시작 HEAD는 `9c1339d`, `feature/backend-cloud-compare`, 작업 트리 깨끗함) |
| 마이그레이션 | `supabase/migrations/20261217035041_first_migration_role_base.sql` (`migration new`로 만듦) |
| 생성 타입 | `supabase/types/database.types.ts` (`gen types typescript --schema api`, UTF-8) |
| 시험 스크립트 | `supabase/experiments/8-9/` (마이그레이션 아님. 같은 스크립트를 `-Target local`·`-Target cloud`로 실행하고, 시작과 끝에 정리한다) |
| 엔진(양쪽 같음) | PostgreSQL 17.12. 로컬은 CLI 3.6.0(`.\node_modules\.bin\supabase.cmd`) |
| 개발 클라우드 | 8-8에서 만든 무료 프로젝트 `gym-app-dev`(서울). 프로젝트 ref는 이 기록에 적지 않는다 |
| 결론 | 마이그레이션은 로컬 빈 환경에 재현되고(`db reset`), 개발 클라우드에도 적용했다(`db push`). 실제 객체 대상 시험은 로컬·클라우드 모두 119건(SQL 75, HTTP·값 44)이 기대와 같았다. 복원 순서 시험은 문서 절차만으로는 트리거 함수 소유자 5개가 `postgres`로 바뀌었고, 실측 보완 두 가지를 더하면 로컬·클라우드 모두 원본과 같게 복원됐다(5절). 노출 스키마는 `api`만으로 바꿨고, 기본 권한 대조에서 우리 객체는 차이 0건이었다 |

## 1. 범위 표

배정은 "08-backend.md의 8-9 항목 전부"였다. 문서끼리 01·04 표를 8-9에서 만드는지가 달라 오케스트레이터에게 물었고, **A안**으로 확정됐다(2026-12-17). 줄 번호는 `219bb99` 기준이다.

| 문서 근거(파일:줄) | 정한 것 | 8-9 처리 |
|---|---|---|
| `docs/plan/stages/08-backend.md:53` | 8-9는 "역할·권한 기반"에 아래 항목을 넣는다 | 역할·스키마·기본 권한 회수·RLS 기본 거절을 넣음(2절) |
| `08-backend.md:55` (항목 1) | `private` auth 읽기 래퍼. 판정은 불리언, 번호 원값은 complete_signup 소유자 전용 | 래퍼 5개(3.2) |
| `08-backend.md:56` (항목 2) | 세션 미러 표와 트리거 3개, 같은 거래 안의 초기 적재, 정기 대조. 관리 표시 미러와 INSERT·UPDATE 트리거 | 29·30, 트리거 5개, 초기 적재, `private.reconcile_auth_mirrors` |
| `08-backend.md:57` (항목 3) | advisory 잠금 이름 공간 상수와 키 생성 규약 | `private.lock_namespace`, `account_lock_key`, `lock_account`(3.3) |
| `08-backend.md:58` (항목 4) | 01·04의 FK는 대체안 1. 31의 FK 삭제 동작, 행 생성·삭제 경로, 경로별 권한·정책 확정 | 31과 01(→31 FK) 생성. 04는 만들지 않음(아래 A안) |
| `08-backend.md:59` (항목 5) | 번호 동기화 트리거 설치 절차와 `lock_timeout` 2초, 초과 시 HTTP 500 재확인 | 01 표와 트리거·`sync_member_phone`. 로컬·클라우드에서 500 재확인(4절 N03) |
| `08-backend.md:60` (항목 6) | 미러 트리거 DELETE의 SELECT 권한·RLS 정책 실측과 정책 이름·SQL 확정 | 4절 M01~M14 |
| `08-backend.md:61` (항목 7) | 복원 순서 시험(로컬·개발 클라우드) | 5절 |
| `08-backend.md:62` (항목 8) | api를 만든 직후 클라우드 노출 스키마를 api만으로 | 6절 |
| `08-backend.md:63` (항목 9) | 같은 회수 SQL을 양쪽에서 실행하고 ACL·기본 ACL 대조 | 7절 |
| `08-backend.md:65-68` | 8-9 이후 확인 항목: 문자 재요청 간격 60초 적용 방법, 비밀값 교체 재권고 | 적용 방법만 확인하고 설정하지 않음(6절). 비밀값 교체는 범위 밖 |
| `08-backend.md:20-23` | 여정 작업 2(앱 버전·약관), 3(가입·01 업무 함수), 4(센터 05·관리자 권한 04)는 8-9 뒤 | 02·03·04·05·28 표와 check_actor·complete_signup 등 업무 함수는 만들지 않음 |
| `docs/backend/03-database-design.md:642` | 작업 순서 1에 "스키마·기본 권한, 앱 버전, 약관, 회원과 관리자, 인증 검사"를 한 묶음으로 둠 | **일부만 맞음.** 스키마·기본 권한·회원(01)만 했다. 앱 버전·약관·관리자(04)·인증 검사는 08 여정 작업 2~4 |
| `docs/backend/04-table-specification.md:132` | 04에는 F(C)→05 centers가 있다 | 04를 만들려면 05가 필요하다. 04→31 FK는 01과 같은 방식이므로 01로 실측했고, **04를 만들 때 다시 확인**한다 |
| `docs/backend/auth-constraint-design.md:290` | 결정과 R-FK 확인 전에는 01·04·check_actor를 확정하지 않음 | 결정과 R-FK가 끝났으므로 01은 이번에 만듦 |
| `docs/backend/local-setup.md:139` | `migration new`, 역할·권한 기반부터, 한 거래, FK 부모부터, `db reset`, `gen types` | 그대로 따름(2절, 4.1) |
| `04-table-specification.md:21` | 29~31은 비노출 스키마(이름은 8-9 확정). `core`는 업무 함수 전용, 26~27은 `private` | 29~31을 `private`에 둠(3.1) |

**A안(확정)**: 역할·권한 기반, 29·30·31, auth 읽기 래퍼, 미러 트리거 5개, 초기 적재, 정기 대조 함수, advisory 규약, 01 members와 번호 동기화를 만든다. 04·05·02·03·28과 업무 함수는 각 여정 작업에서 만든다. 근거는 08 8-9 항목 1~9를 모두 실제 객체로 시험하려면 01이 필요하다는 점(항목 4·5)이다.

## 2. 만든 객체

마이그레이션 한 파일이며 `postgres`로 실행된다(파일 첫 문장에서 확인하고, 아니면 중단).

| 종류 | 객체 | 소유자 | 요점 |
|---|---|---|---|
| 역할 | `gym_deploy`, `gym_session_mirror`, `gym_admin_flag_mirror`, `gym_phone_sync`, `gym_signup`, `gym_incomplete_cleanup` | – | 모두 NOLOGIN·NOINHERIT·NOBYPASSRLS. 이미 있으면 속성을 확인하고, 다르면 중단 |
| 구성원 | `postgres`가 위 6개의 구성원 | – | INHERIT FALSE, SET TRUE(배포 때 `SET ROLE`로 소유자를 정해 만들기 위함). 자동 ADMIN 행(INHERIT·SET FALSE)은 그대로 |
| 기본 권한 | 6개 역할 각각의 전역 함수 PUBLIC EXECUTE 회수 | – | `postgres`의 전역값은 바꾸지 않음(3.4) |
| 스키마 | `api`, `app`, `private`, `core` | `gym_deploy` | PUBLIC 권한 없음. anon·authenticated는 `api` USAGE만 |
| 표 01 | `app.members` | `gym_deploy` | 04 01의 열·U·CHECK, FK→31(RESTRICT), BEFORE INSERT·UPDATE 공통 시각 트리거, ENABLE·FORCE RLS |
| 표 29 | `private.auth_session_mirror(session_id PK, user_id, created_at)`, (user_id) 인덱스 | `gym_deploy` | ENABLE·FORCE RLS, FK 없음 |
| 표 30 | `private.auth_admin_flag_mirror(user_id PK, created_at)` | `gym_deploy` | ENABLE·FORCE RLS, FK 없음 |
| 표 31 | `private.accounts(auth_user_id PK, created_at)` | `postgres` | FK→`auth.users(id)` ON DELETE CASCADE, ENABLE·FORCE RLS, `gym_deploy`에는 REFERENCES(auth_user_id)만 |
| 함수 | `private.set_row_timestamps()` | `gym_deploy` | INVOKER, 공통 시각(06 2절) |
| 함수 | `private.lock_namespace(text)`, `account_lock_key(uuid)`, `lock_account(uuid)` | `gym_deploy` | INVOKER. EXECUTE는 `gym_phone_sync`, `gym_signup`만 |
| 함수 | `private.sync_member_phone(text,text,boolean,uuid)` | `gym_deploy` | INVOKER, `SET lock_timeout = '2s'`, EXECUTE는 `gym_phone_sync`만 |
| 트리거 함수 | `private.mirror_session_insert()`, `mirror_session_delete()`, `mirror_user_delete()` | `gym_session_mirror` | DEFINER, OLD/NEW만. EXECUTE는 설치자 `postgres`만 |
| 트리거 함수 | `private.mirror_admin_flag()` | `gym_admin_flag_mirror` | DEFINER. 같은 함수를 INSERT·UPDATE 트리거 둘이 씀 |
| 트리거 함수 | `private.sync_confirmed_phone()` | `gym_phone_sync` | DEFINER. NEW를 반환 |
| 래퍼 | `private.auth_phone_confirmed`, `auth_has_other_login`, `auth_has_mfa_factor`, `auth_session_amr_within`, `auth_confirmed_phone` | `postgres` | DEFINER, 정적 SQL, `search_path=''`(3.2) |
| 정기 대조 | `private.reconcile_auth_mirrors(boolean)` | `postgres` | INVOKER, `postgres` 전용. `false`면 차이 수만, `true`면 맞춤. pg_cron 일정은 예약 작업을 구현할 때 등록 |
| auth 트리거 | `auth.sessions`: `gym_session_mirror_insert`, `gym_session_mirror_delete` / `auth.users`: `gym_user_mirror_delete`, `gym_admin_flag_insert`(WHEN 표시 true), `gym_admin_flag_update`(WHEN 표시 키 변경), `gym_sync_confirmed_phone`(WHEN 번호 또는 확정 여부 변경) | 설치자 `postgres` | 설치와 초기 적재(29: 기존 세션, 30: 표시 계정)를 같은 거래에서 함 |
| 정책 | 29: `session_mirror_writer_insert/delete/select`. 30: `admin_flag_writer_insert/delete/select`, `admin_flag_session_cleanup_delete/select`. 31: `accounts_signup_insert/select`. 01: `members_phone_sync_select/update` | – | 3.5 |

## 3. 8-9에서 확정한 항목과 근거

설계 문서는 고치지 않았다. 아래는 이 마이그레이션이 정한 값이며, 반영할 문서 위치는 9절에 적었다.

### 3.1 스키마와 표 이름

- 29·30·31은 `private.auth_session_mirror`, `private.auth_admin_flag_mirror`, `private.accounts`로 정했다. 결정 문서의 예시 이름은 `core.*`였다. 하지만 04:21이 "`core`는 검증된 주체와 대상, 서버 시각을 받는 업무 함수 전용"이라고 정하고 같은 줄에서 26·27 표를 `private`에 두므로, 문서 규칙에 맞춰 `private`에 두었다. 오케스트레이터 지시대로 먼저 충돌 여부를 확인했고, 규칙이 분명해 다시 묻지 않았다.
- 01은 `app.members`(04:21).
- 남는 차이: 오케스트레이터에게 알린 안에서는 "anon·authenticated의 USAGE 없음"을 `core`의 성질로 들었다. `private`도 지금은 anon·authenticated USAGE가 없다(4절 C05). 다만 06:46에 따라 private 진입점을 만들면 USAGE가 생기므로, 그때도 표 권한이 없고 FORCE RLS가 걸려 있어 막히는지 회귀 시험으로 다시 본다.

### 3.2 auth 읽기 래퍼와 EXECUTE 대상

| 래퍼 | 반환 | EXECUTE |
|---|---|---|
| `auth_phone_confirmed(U)` | 확정 번호 존재(불리언) | `gym_signup` |
| `auth_has_other_login(U)` | 이메일·변경 중 이메일·전화 외 identity 존재(불리언) | `gym_signup` |
| `auth_has_mfa_factor(U)` | MFA 요소 존재(불리언) | `gym_signup`, `gym_incomplete_cleanup` |
| `auth_session_amr_within(S,U,방식,허용 시간)` | 그 세션의 해당 방식 시각이 허용 시간 안(불리언, `auth.mfa_amr_claims.updated_at` 기준) | `gym_signup` |
| `auth_confirmed_phone(U)` | 확정 번호 원값(text) | `gym_signup`만 |

- 결정 2의 지정 경로 중 "필요 시 탈퇴 amr 확인"은 아직 정해지지 않아(Edge 판정 여부, 결정 문서 3.6) 탈퇴 경로 소유자에게는 EXECUTE를 주지 않았다.
- 가입 완료의 최근 인증 판정은 결정 4대로 토큰 amr로 한다. `auth_session_amr_within`은 같은 근거를 DB에서 확인하는 보조 수단으로 두었다. 작업 3에서 complete_signup을 만들 때 둘 중 무엇을 쓸지 정한다.

### 3.3 advisory 잠금 규약

- 두 int4 키 형식 `pg_advisory_xact_lock(이름 공간, 키)`만 쓴다. pg_locks에서 objsubid=2로 잡혀, Supabase 내부 등이 쓰는 단일 bigint 키(objsubid=1)와 공간이 나뉜다.
- 이름 공간은 72001~72099를 이 앱에 예약했다. `account` = 72001, `request_key` = 72002(25 구현 때 사용).
- 계정 키는 UUID 앞 32비트(16진 8자리)를 int4로 바꾼 값이다. 해시 함수 버전에 의존하지 않고, 충돌은 대기만 늘린다(05 2절). 시험 P20에서 `ffffffff…` → -1, `7fffffff…` → 2147483647을 확인했다.
- `lock_account(NULL)`은 잠그지 않고 넘어가는 대신 22004 오류를 낸다(P17).
- 시험용 잠금 유지 SQL(`8-9-hold-account.sql`)은 함수를 부르지 않고 규약대로 키를 따로 계산한다. 트리거가 그 잠금에서 2초 기다렸으므로(N03·N06) 규약과 구현이 같다.

### 3.4 기본 권한 회수

- 함수를 만드는 우리 역할 6개는 전역 PUBLIC EXECUTE 기본값을 회수했다(C13). 06 배포 기준 2의 "실제 생성 역할별 전역 회수"다.
- `postgres`의 전역 기본값은 바꾸지 않았다. 바꾸면 Supabase가 관리하는 public 객체에도 걸리고, 결정 5(public 기본 권한 차이는 그대로)와 부딪힌다. 대신 `postgres` 소유 함수(래퍼 5개, 정기 대조)는 함수마다 PUBLIC·anon·authenticated·service_role에서 회수했다(C08 = 0).
- 실측: `ALTER DEFAULT PRIVILEGES FOR ROLE gym_x …`를 `postgres`가 실행하면 `42501 permission denied to change default privileges`였다(첫 `db reset` 실패). FOR ROLE은 그 역할의 권한 상속이 필요한데 구성원 INHERIT가 FALSE이기 때문이다. 역할마다 `SET ROLE` 뒤 `ALTER DEFAULT PRIVILEGES`로 바꿨다.

### 3.5 정책 이름·SQL과 미러 DELETE 권한(08 8-9 항목 6)

- 29: `gym_session_mirror`에 `INSERT(session_id,user_id)`, `DELETE`, `SELECT(session_id,user_id)`. 정책은 `session_mirror_writer_insert`(WITH CHECK true), `_delete`(USING true), `_select`(USING true, 삭제 대상 판정 전용).
- 30: `gym_admin_flag_mirror`에 `INSERT(user_id)`, `DELETE`, `SELECT(user_id)`. 정책은 `admin_flag_writer_insert/delete/select`. `gym_session_mirror`(계정 삭제 교차 DELETE)에는 `DELETE`, `SELECT(user_id)`와 정책 `admin_flag_session_cleanup_delete/select`.
- 실측 결과(4절 M01~M14): 정해진 권한·정책이 모두 있으면 삭제 1행. 조건 열 SELECT 권한을 빼면 42501. SELECT 정책이나 DELETE 정책 중 하나라도 빼면 **오류 없이 0행**. INSERT 정책을 빼면 42501 RLS. 29 실행 소유자의 30 교차 DELETE도 같은 규칙이다. 30에 INSERT 권한이 없는 29 소유자의 30 INSERT는 42501이다.
- **0행 위험**: 정책 하나가 빠지면 트리거가 오류 없이 아무것도 지우지 않는다. 그러면 끊긴 세션이 유효로 남는 허용 쪽 오류가 된다. 회귀 시험에 M03·M04·M08·M09·M12를 둔다.

### 3.6 31 자체 계정 표

- **FK 삭제 동작: ON DELETE CASCADE**(오케스트레이터 승인 권고안). 두 경우를 모두 실측했다.

| 경우 | CASCADE(채택) | NO ACTION(비교, 롤백 거래에서 FK 교체) |
|---|---|---|
| 31 행만 있는 계정 삭제 | 성공, 31·29·30 행이 함께 지워짐(T11) | **거절** 23503 `accounts_auth_user_id_fkey`(T12). 정리 경로마다 31을 먼저 지우는 단계가 필요하다 |
| 01이 31을 참조하는 계정 삭제 | **거절** 23503 `members_auth_user_id_fkey`(T16, 01의 RESTRICT가 연쇄를 막음) | **거절** 23503 `accounts_auth_user_id_fkey`(T17) |
| 관리 API로 위 계정 삭제(HTTP) | **500**, 오류 코드 `23503`. 계정·31·01은 그대로(F02·F03, 로컬·클라우드) | 시험하지 않음(채택 안 함) |

  안전망("01·04가 참조하는 동안 Auth 삭제 실패", 04:753)은 CASCADE에서도 유지된다. 01을 지운 뒤 관리 API 삭제는 200이고, 31·29·30이 0행이 된다(E03·E04).
- **행 생성 경로**: 가입(`gym_signup`)만. `INSERT(auth_user_id)`, `SELECT(auth_user_id)`와 정책 `accounts_signup_insert`(WITH CHECK true), `accounts_signup_select`(USING true).
  - `INSERT … ON CONFLICT (auth_user_id) DO NOTHING`은 열 SELECT 권한이 없으면 42501(T09)이었다.
  - SELECT 정책이 없으면 기존 행과 충돌할 때 `new row violates row-level security policy`(T10)였다. 그래서 SELECT 권한과 정책을 둘 다 둔다.
  - 04 부여 경로 소유자는 04를 만들 때 같은 방식으로 더한다.
- **행 삭제 경로**: Auth 계정 삭제의 FK 연쇄뿐이다. 앱 역할에는 DELETE가 없다(P16).

### 3.7 관리 표시

- 키는 `raw_app_meta_data`의 `gym_admin`이다. **값이 JSON `true`일 때만** 표시로 본다. 문자열 `"true"`, `false`, 키 없음은 표시가 아니다(T04, A11, A12).
- AFTER INSERT 트리거에도 WHEN(표시가 true일 때만)을 붙여, 일반 가입의 Auth 거래에서는 미러 함수가 실행되지 않게 했다.
- 관리 API의 app_metadata 갱신은 기존 키를 병합하므로, 다른 키만 바꾸면 표시가 유지된다(A10. 8-8 관찰과 같음).

### 3.8 번호 동기화

- 트리거는 `AFTER UPDATE OF phone, phone_confirmed_at`에 WHEN(번호가 바뀌었거나 확정 여부가 바뀜)을 둔다. 함수는 확정 상태일 때만 U 잠금(lock_timeout 2초)을 잡고 01만 갱신한다.
- 미확정(임시) 번호 변경은 반영하지 않는다(T19). 확정 상태만 바뀐 경우는 반영한다(T20). 국내 형식이 아닌 확정 번호는 01의 RLS WITH CHECK에서 42501로 Auth 거래까지 실패한다(T21). 01이 없는 계정은 0건이다(T22).
- `lock_timeout`은 함수의 `SET` 절로 두어 함수가 끝나면 원래 값으로 돌아간다.

## 4. 시험 결과(실제 마이그레이션 객체)

실행기 `supabase/experiments/8-9/run.ps1`. 순서는 정리 → 카탈로그 사실 → SQL 시험 `8-9-checks.sql`(75건) → Data API → 관리 API 계정 A → 31·01 안전망과 번호 동기화 → OTP 가입 계정 B → 계정 삭제 → 정기 대조 → 정리다. SQL 시험의 시험 데이터(고정 UUID 계정·세션·31·01·시험 정책)는 한 거래 안에서만 만들고 롤백한다.

| 대상 | SQL 판정 | HTTP·값 판정 | 종료 코드 |
|---|---|---|---|
| 로컬(`db reset` 직후) | 75/75 | 44/44 | 0 |
| 개발 클라우드(`db push`와 노출 스키마 변경 직후) | 75/75 | 44/44 | 0 |

주요 판정(양쪽 같음):

| ID | 내용 | 결과 |
|---|---|---|
| C01~C15 | 역할 속성, 구성원 INHERIT 0·SET 6, 스키마 소유·PUBLIC 0, anon·authenticated·service_role 스키마 USAGE(api만 anon·authenticated), 표 소유자·RLS, 런타임 역할 표 권한 0, PUBLIC EXECUTE 0, `search_path=''` 누락 0, 함수별 소유자·EXECUTE 대상, auth 트리거 6개, FK 동작, 기본 권한 6행, 31 열 권한, 정책 12개 | 일치 |
| P01~P04 | anon·authenticated·service_role의 31·01·래퍼·29 접근 | 거절 42501(스키마 권한) |
| P05 | anon·authenticated·authenticator·service_role이 gym 역할의 구성원인지 | 모두 아님. SET ROLE 허용은 세션 사용자 기준이라 `SET ROLE`로는 시험할 수 없어 카탈로그로 봤다 |
| P06~P18 | 실행 소유자의 허용 외 열·DDL·다른 래퍼·번호 동기화 직접 호출·31 SELECT/DELETE·정기 대조 호출 | 모두 거절(42501 또는 22004) |
| P09·P11·P19·P20 | 지정 소유자의 래퍼 호출, 최소 권한 역할의 계정 잠금, 키 규약 | 허용, 값 일치 |
| T01~T06 | 관리 표시·세션 미러 트리거(INSERT, 표시 false·문자열 "true"·다른 키, 세션 삭제) | 일치 |
| T07~T17 | 31·01 생성, FK, CASCADE/NO ACTION 비교, 안전망, 소유자도 FORCE RLS에서 정책이 없으면 01 INSERT 거절(T13), 공통 시각 created_at=updated_at(T14) | 일치 |
| T18~T22 | 번호 동기화(3.8) | 일치 |
| M01~M14 | 미러 DELETE 권한·정책 조합과 실제 계정 삭제의 교차 DELETE(3.5) | 일치 |
| R01·R02 | 정기 대조: 차이 생성 뒤 `admin_flag:1:0,session:1:1`, 적용 뒤 0 | 일치 |
| D01~D04 | Data API 노출 `api`만(406 PGRST106 힌트), app·private 스키마 Accept/Content-Profile 거절 406, 기본 노출 스키마에 accounts 없음 404 PGRST205 | 일치 |
| A01~A13 | 관리 API 계정의 로그인 세션 미러 (S,U) 1행, 래퍼 `확정번호 t, 다른수단 f, MFA f, password 5분 t, otp 10분 f, 번호원값 일치 t`, 로그아웃 뒤 0행, 관리 표시 켜기·다른 키·문자열·끄기 | 일치 |
| F01~F03 | 31·01 시드 뒤 관리 API 삭제 → `500 23503`, 계정·31·01 유지 | 일치 |
| N01·N02 | 관리 API 확정 번호 변경 → 01 동기화 | 일치 |
| N03~N05 | 계정 잠금을 8초 쥔 동안 관리 API 번호 변경 → `500 unexpected_failure`, auth 번호·01 불변. 응답 로컬 2,044ms·클라우드 2,053ms | 일치(08 8-9 항목 5 재확인) |
| N06·N07 | SQL 경로 확정 번호 UPDATE → `55P03`, 로컬 2,010ms·클라우드 2,053ms | 일치 |
| N08·N09 | 잠금이 풀린 뒤 재시도 200, 01 동기화 | 일치 |
| B01~B06 | 시험 번호 OTP 가입·확인, 세션 미러, 래퍼 `otp 10분 t, password f`, global 로그아웃 뒤 0행 | 일치 |
| E01~E07 | 01 정리 뒤 계정 삭제 200, 29/30/31 `0/0/0`, 정기 대조 차이 0 | 일치 |
| Z01 | 정리 뒤 시험 계정·고아 31·시험 정책 0, 미러 차이 0 | 일치 |

### 4.1 로컬 적용과 재현

| 항목 | 결과 |
|---|---|
| `db reset`(빈 환경 재적용) | 첫 실행은 3.4의 42501로 실패했다. 고친 뒤에는 같은 파일로 5번 모두 성공했다(복원 시험 사이 재초기화 포함) |
| 한 거래 적용 | 일부러 실패하는 임시 마이그레이션(`create schema …; select 1/0;`)을 `migration up`으로 적용 → 종료 코드 1, 만들어진 스키마 0, 이력은 기존 1건 그대로. 파일 단위로 한 거래임을 확인하고 임시 파일은 지웠다 |
| 이력 | `supabase_migrations.schema_migrations` = `20261217035041` 1건(로컬·클라우드) |
| `gen types` | `cmd /c "… gen types typescript --schema api > supabase\types\database.types.ts"`. PowerShell 5.1의 `>`(UTF-16) 대신 cmd 리다이렉트로 UTF-8(BOM 없음)로 저장. 종료 코드 0, 4,866바이트, `api` 스키마는 아직 비어 있다. 01-tech-stack.md:55는 두 앱에 각각 출력한다고 하지만 앱 폴더가 아직 없어 공용 원본을 `supabase/types/`에 두었다. 앱 출력은 10단계 |
| 상태 검사를 켠 `start` | `stop` 뒤 `start`(`--ignore-health-check` 없이) 종료 코드 0. Data API가 `api`만 노출(406 PGRST106 힌트) |
| `supabase/config.jsonc` | 바꾸지 않음(노출 스키마 `api`는 8-5 설정 그대로) |

### 4.2 실험 실행기 종료 코드

`supabase/experiments/lib.ps1`에 `Exit-Gt8Results`를 더했다. 판정 결과 묶음 중 하나라도 기대와 다르면 1, 결과가 없으면 2, 모두 통과면 0으로 끝낸다. 8-6·8-7·8-8(`run.ps1`, `8-8-dump.ps1`)과 8-9 실행기 끝에서 부른다. 확인한 것:

- 가짜 결과로 실패·통과·없음 → 종료 코드 1·0·2.
- 실제 실패가 있는 실행: 복원 시험의 문서 절차만 실행(5절, 기대와 다름 3건) → 종료 코드 1.
- 모두 통과한 실행에서 종료 코드 0.

8-6~8-8 실행기 자체는 이번에 다시 실행하지 않았다(그 시험 객체는 8-9 범위 밖).

백그라운드 psql 종료 코드: `8-8-cloud/lib88.ps1`의 `Start-Gt88PsqlBg`는 `-Wait` 없는 `Start-Process`를 쓴다. Windows PowerShell 5.1에서는 이때 프로세스 핸들을 붙잡아 두지 않아 끝난 뒤 `ExitCode`가 비어 나와 8-9 실행기 N03 메모의 종료 코드가 빈칸이었다(독립 검증 지적, 판정과 무관). 시작 직후 `$p.Handle`을 한 번 읽도록 고쳤다. 로컬에서 8-9 실행기를 다시 돌려 N03 메모가 `2028ms, 유지 거래 8730ms exit 0`으로 나오고 판정 119건 모두 통과(종료 코드 0)를 확인했다. 실행 뒤 `stop`, 포트 54320~54329 닫힘을 확인했고 Docker Desktop은 켜 두었다. 같은 함수를 쓰는 8-8 `run.ps1`은 다시 돌리지 않았다.

## 5. 복원 순서 시험(결정 7 방식 (나))

실행기 `8-9/8-9-restore.ps1`. 대상은 실제 마이그레이션 객체와 고정 시험 계정 R의 29·30·31·01 각 1행이다. 덤프는 `pg_dump -n api -n app -n private -n core`(소유자 포함, `postgres`)로 만들고, 빈 상태는 배포 역할이 우리 스키마 4개를 CASCADE로 지워 만든다. 대조 항목은 8-9-catalog.sql의 사실 121개와 01 행 수, 런타임 3건이다. 소유자·FK·인덱스·ACL(NULL은 기본값으로 펼치고 정렬)·정책·함수 정의 해시·트리거·행 수가 들어 있다.

| 단계 | 문서(local-setup.md:97-104, 06:55-58) | 실측 |
|---|---|---|
| 0 | 평소 INHERIT FALSE | gym 역할의 INHERIT TRUE 행 0(S01) |
| 덤프 | (문서에 없음) | **INHERIT FALSE에서도 `pg_dump` 성공**(D01, 로컬·클라우드). `postgres`가 `pg_read_all_data`의 INHERIT 구성원이라 모든 표를 읽기 때문이다. 덤프에는 INHERIT 전환이 필요 없다 |
| 2 | 스키마·배포 역할의 스키마 권한 선생성 | `create schema … authorization gym_deploy` 4개 |
| 3 | `gym_deploy` INHERIT TRUE | R01 |
| 4 | 소유자 포함 덤프 복원, 42P06 외 오류는 실패 | 아래 |
| 5 | 원본과 대조 | 아래 |
| 6 | INHERIT FALSE, `pg_auth_members` 확인 | R06: INHERIT TRUE 0행, `gym_deploy` 구성원 행이 원래대로(`admin=false inherit=false set=true ; admin=true inherit=false set=false`) |

**문서 절차만(`-DocOnly`, 로컬)**: **불통과.**

- 복원 오류가 `42P06`×4(예상)에 더해 `42501 permission denied for schema private`×5였다. `pg_dump`의 `ALTER FUNCTION … OWNER TO gym_session_mirror` 등은 새 소유자에게 스키마 CREATE를 요구하는데, 이 역할들에는 그 권한이 없다.
- 결과로 트리거 함수 5개(`mirror_session_insert/delete`, `mirror_user_delete`, `mirror_admin_flag`, `sync_confirmed_phone`)가 **`postgres` 소유 SECURITY DEFINER로 남았다**.
- 그래서 번호 동기화가 `sync_member_phone` EXECUTE 거절로 실패했다. 복원본 SQL 시험은 9건이 달랐다(R07).
- `postgres`(BYPASSRLS)가 정의자가 되므로 권한 경계가 넓어진다. 오류를 무시하고 넘어가면 안 된다.

**실측 보완 두 가지(기본 실행, 로컬·클라우드)**: **통과.**

1. 복원 전 함수 소유자 역할 3개(`gym_session_mirror`, `gym_admin_flag_mirror`, `gym_phone_sync`)에 `private` CREATE를 임시로 주고, 복원 뒤 회수한다.
2. 같은 3개 역할의 `postgres` 구성원 INHERIT도 복원 동안 TRUE로 둔다. 1만 했을 때는 소유자는 맞았다. 하지만 덤프의 함수 `REVOKE … FROM PUBLIC`·`GRANT … TO postgres`가 소유자 권한 없이 실행돼 경고 01006·01007×5로 무시됐고, 트리거 함수에 PUBLIC EXECUTE가 남았다(복원본 C08 = 5).

| 판정 | 로컬 | 클라우드 |
|---|---|---|
| R02 복원 오류 | `42P06`×4만 | `42P06`×4만 |
| R03 원본과 다른 사실(auth 트리거·런타임·INHERIT 중 구성원 행 제외) | 없음 | 없음 |
| R04 복원 직후 auth 표 gym 트리거 | 0개: 트리거는 `auth` 스키마 표에 속해 `-n` 덤프에 들어가지 않는다 | 0개 |
| R05 트리거 재설치(`8-9-restore-triggers.sql`, 마이그레이션 11절과 같은 문장)와 정기 대조(적용) 뒤 원본과 다른 사실 | 없음 | 없음 |
| R06 INHERIT FALSE 복귀와 `pg_auth_members` | 일치 | 일치 |
| R07 복원본에서 SQL 시험 75건 재실행 | 기대와 다름 0 | 기대와 다름 0 |
| 종료 코드 | 0(12/12) | 0(12/12) |

정리: 문서 절차(2·3·6)의 켜고 끄는 순서 자체는 맞다. 다만 우리 마이그레이션처럼 배포 역할 외의 함수 소유자가 있으면 다음 세 가지를 절차에 더해야 원본과 같아진다.

- (a) 함수 소유자 역할의 private CREATE 임시 부여·회수
- (b) 그 역할들의 INHERIT 임시 TRUE
- (c) auth 표 트리거 재설치와 정기 대조

이 동안은 06:46 완화 범위가 `gym_deploy`에서 함수 소유자 3개 역할까지 넓어진다. (a)의 private CREATE 임시 부여도 06:46의 "소유자는 … 실제 사용하는 열·함수만 받는다"를 같은 동안 일시 완화한다. CREATE는 그 역할이 평소 쓰는 권한이 아니기 때문이다. 마이그레이션도 배포 거래 안에서 같은 임시 부여·회수를 한다(마이그레이션:363-364 부여, :426 회수). 문서 반영은 9절 1번이다. 클라우드에서 문서 절차만 돌리는 시험은 하지 않았다. 남는 `postgres` 소유 정의자 함수를 클라우드에서 되돌릴 초기화 수단이 없기 때문이다(미입증).

## 6. 개발 클라우드 적용과 노출 스키마(결정 A4)

| 순서 | 내용 | 결과 |
|---|---|---|
| 1 | 적용 전 읽기 전용 확인 | 우리 스키마·`gym_*` 역할·트리거·이력 없음. 8-8 시험 객체 잔여 0 |
| 2 | `db push --remote=<세션 풀러 URL> --skip-vault --yes --dry-run` | 대상 마이그레이션 1건, 시드·역할 없음 |
| 3 | 같은 명령으로 적용 | 종료 코드 0, `Applying migration 20261217035041…` |
| 4 | 적용 직후 대시보드(Integrations → Data API → Settings)에서 Exposed schemas를 `public, graphql_public` → `api` 하나로 바꾸고 Save | 다른 칸(Extra search path `public, extensions`, Max rows 1000, Pool size 자동)은 그대로. `public`을 빼자 "Automatically expose new tables" 칸이 화면에서 사라졌다(꺼진 상태였고 바꾸지 않음) |
| 5 | REST 확인 | `406 PGRST106`, 힌트 "Only the following schemas are exposed: api". 이후 실행기 D01도 같음 |

- 적용 방법: 01-tech-stack.md:222-223은 `link` → `db push --remote`인데, `link`·Management API에 필요한 액세스 토큰이 이 PC에 없다. 그래서 `db push --remote=<db URL>`을 썼다. URL은 `.env.cloud`의 환경 변수로 메모리에서만 만들었고, 출력은 파일로 받아 비밀값 대조 뒤 열었다. 출력에 풀러 호스트가 나와서 가린 채로만 봤다(11절).
- api는 1·3의 거래에서 만들어진 뒤 4를 했다. 순서는 결정 A4대로다. 3과 4 사이(약 수 분) 동안 클라우드 노출은 `public, graphql_public`이었고, api 스키마도 이미 있었으므로 503은 없었다.
- **문자 재요청 간격(8-9 이후 확인 항목, 설정하지 않음)**: 대시보드 Authentication → Rate Limits에는 시간당 SMS 발송 수, 토큰 검증·가입 요청 한도, (사용자 지정 SMTP일 때만) 이메일의 사용자별 최소 간격만 있고 **SMS 사용자별 재요청 간격 칸은 없다**. 그래서 적용 방법은 Management API의 Auth 설정 갱신이나 `config push`(`auth.sms.max_frequency`)다. 둘 다 액세스 토큰이 필요하고, `config push`는 다른 설정도 함께 바꿀 수 있어 쓰지 않았다. 적용하려면 오케스트레이터 확인이 필요하다.

## 7. 기본 권한 회수 대조(결정 A5)

같은 마이그레이션(회수 SQL 포함)을 적용한 뒤 `8-9-catalog.sql`로 양쪽 사실 121개를 뽑아 비교했다. 역할·구성원(grantor 포함)·스키마·표·열 ACL·제약·인덱스·정책·함수·트리거·기본 권한이 들어 있다.

| 결과 | 키 |
|---|---|
| 같음 118개 | 우리 역할 6개 속성, `postgres` 구성원 행과 grantor(양쪽 모두 자동 ADMIN 행 grantor `supabase_admin`, SET 행 grantor `postgres`), 스키마 4개 ACL, 표 4개·열 ACL, 함수 16개 소유자·설정·ACL·본문 해시, 트리거 7개, 정책 12개, gym 역할 6개 전역 함수 기본 권한(PUBLIC 없음) |
| 다름 3개 | `postgres`의 public 스키마 기본 권한(표·시퀀스·함수). 로컬은 anon·authenticated·service_role에 전체, 클라우드는 표에 `Dxtm`만·시퀀스·함수 부여 없음. 8-8에서 확인한 차이 그대로이며 결정 5대로 두었다. 우리 마이그레이션은 public에 객체를 만들지 않아 영향이 없다 |

## 8. 차이와 미입증

| 항목 | 판정 | 처리 |
|---|---|---|
| 문서 복원 절차만으로는 함수 소유자·ACL을 잃음 | 차이(로컬 실측) | 5절 보완. 문서 반영(9절 1번) |
| 덤프에 INHERIT 전환이 필요 없음(`pg_read_all_data`) | 차이(문서에 없는 사실) | 9절 2번 |
| `postgres`는 INHERIT FALSE여도 `pg_read_all_data`로 우리 표를 모두 읽음 | 사실(로컬·클라우드) | 06:46의 "소유자 권한을 상속하지 않음"은 쓰기·소유자 권한에만 맞다. 9절 2번 |
| 관리 API 계정 삭제가 FK로 막힐 때 응답은 `500 23503` | 사실 | 07의 Auth 삭제 재시도 처리에서 이 코드를 쓴다. 9절 13번 |
| 클라우드 문서 절차만 복원 | 미입증 | 5절 끝 |
| 정기 대조의 pg_cron 일정 | 미구현 | 예약 작업 구현 때 |
| Auth 자체 세션 정리·비밀번호 찾기 경로의 미러, MFA 요소가 있는 계정의 래퍼 판정 | 미입증(8-8과 같음) | 시험 번호 MFA 등록이 꺼져 있음 |
| 04→31 FK | 미시험(04 미생성) | 04를 만들 때 01과 같은 방식으로 재확인 |
| private 진입점 생성 뒤 anon·authenticated의 private USAGE 아래에서 29~31 접근 | 미시험(진입점 없음) | 진입점을 만들 때 회귀 |
| 대시보드 노출 스키마 변경 사이 시간(3·4 사이) | 기록만 | 503 없음(api 존재) |

## 9. 설계 문서에 반영할 점(이번에 고치지 않음)

설계 문서는 이번에 고치지 않았다. 줄 번호는 커밋 `c67723d` 기준이다. "마이그레이션:N"은 `supabase/migrations/20261217035041_first_migration_role_base.sql`의 N번째 줄이다. 각 항목은 대상 문서:줄 / 현재 서술 / 실측·구현 결과 / 바꿀 방향 순서다.

| 번호 | 대상 문서:줄 | 현재 서술 | 실측·구현 결과 | 바꿀 방향 |
|---|---|---|---|---|
| 1 | 06-security.md:55-60, local-setup.md:97-104 | 복원은 스키마·스키마 권한 선생성 → `postgres`의 배포 역할 구성원 INHERIT TRUE → 소유자 포함 덤프 복원 → 대조 → INHERIT FALSE. 완화 대상은 `gym_deploy` 하나로 서술 | 문서 절차만으로는 트리거 함수 5개가 `postgres` 소유로 남고 ACL을 잃는다(5절 `-DocOnly`, 로컬 실측). 보완 3가지를 더하면 로컬·클라우드 모두 원본과 같다(5절 R02~R07). 함수 소유자 역할이 private에 함수를 만들려면 CREATE가 필요하다(마이그레이션:363-364 임시 부여, :426 회수) | 복원 절차에 "배포 역할 외 함수 소유자 역할(`gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync`)의 private CREATE 임시 부여·회수, 같은 역할 INHERIT 임시 TRUE, auth 표 트리거 재설치와 정기 대조(적용)"를 더한다. 완화 범위가 그 역할들까지 넓어진다고 적는다(5절) |
| 2 | 06-security.md:46, local-setup.md:125 | `postgres`도 배포 역할 구성원 INHERIT를 평소 FALSE로 두어 "권한 상속으로 다른 소유자가 되지 못하게" 한다 | `postgres`는 `pg_read_all_data` 구성원이라 INHERIT FALSE여도 우리 표를 모두 읽고, 덤프에 INHERIT 전환이 필요 없다(5절 D01, 8절) | INHERIT FALSE가 막는 것은 소유자·쓰기 권한이라는 점과 덤프에는 전환이 필요 없다는 점을 적는다 |
| 3 | 04-table-specification.md:21·716·732·747, 06-security.md:123-125, 06-security.md:219-221 | 29~31은 비노출 스키마에 두고 이름은 8-9에서 확정(예시 `core.*`). 세션 미러 트리거 함수·관리 표시 미러 트리거 함수·auth 읽기 래퍼는 "이름 미정". 역할은 "배포 전용 역할"·"실행 소유자" 등 설명으로만 지칭 | 표: `private.auth_session_mirror`(마이그레이션:135)·`private.auth_admin_flag_mirror`(:144)·`private.accounts`(:193). 트리거 함수: `private.mirror_session_insert`·`mirror_session_delete`·`mirror_user_delete`(:372·378·384, 소유 `gym_session_mirror`), `private.mirror_admin_flag`(:399, 소유 `gym_admin_flag_mirror`), `private.sync_confirmed_phone`(:415, 소유 `gym_phone_sync`). auth 트리거 `gym_session_mirror_insert/delete`·`gym_user_mirror_delete`·`gym_admin_flag_insert/update`·`gym_sync_confirmed_phone`(:434-446). 래퍼 `private.auth_phone_confirmed`·`auth_has_other_login`·`auth_has_mfa_factor`·`auth_session_amr_within`·`auth_confirmed_phone`(:215-251, 3.2). 역할 `gym_deploy`·`gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync`·`gym_signup`·`gym_incomplete_cleanup`(:12-20 이름 표, :36-44 생성) | 04·06의 "8-9에서 확정"·"예시"·"이름 미정"을 위 이름으로 바꾸고, 06 함수 표(219-221)와 배포 기준에 `gym_*` 역할 이름과 각 역할이 소유하는 함수를 적는다(3.1·3.2) |
| 4 | 04-table-specification.md:753·755, 06-security.md:125 | 31의 auth.users FK 삭제 동작과 행 생성·삭제 경로·권한·정책은 8-9에서 확정 | FK ON DELETE CASCADE(마이그레이션:197). 생성 경로는 가입 소유자 `gym_signup`의 `INSERT`·`SELECT(auth_user_id)`와 정책 `accounts_signup_insert/select`(:206-208, ON CONFLICT에 SELECT 권한·정책 필요, T09·T10). 삭제 경로는 FK 연쇄뿐(P16) | 확정값으로 바꾼다(3.6) |
| 5 | 04-table-specification.md:738 | 관리 표시 키 하나를 비교하는 `WHEN` 조건 AFTER UPDATE. "관리 표시 키 이름·값 형식은 8-9에서 확정한다" | 키 `gym_admin`, JSON `true`만 표시(마이그레이션:402·441·444, T04·A11·A12). AFTER INSERT에도 WHEN(:441) | 키 이름·값 형식과 INSERT 트리거의 WHEN을 적는다(3.7) |
| 6 | 06-security.md:236, 04-table-specification.md:725·740 | 미러 실행 소유자의 최소 권한·정책 종류는 정했고 "정책 이름·세부 SQL은 8-9에서 확정하고 실측한다" | 정책 이름 `session_mirror_writer_*`·`admin_flag_writer_*`·`admin_flag_session_cleanup_*`·`members_phone_sync_*`(마이그레이션:161-179·334-336). SELECT 정책이나 DELETE 정책 하나라도 빠지면 오류 없이 0행(M01~M14) | 정책 이름을 적고 "정책 하나라도 빠지면 오류 없이 0행" 위험과 회귀 시험(M03·M04·M08·M09·M12)을 적는다(3.5) |
| 7 | 05-database-functions.md:75(2절), 06-security.md:236 | 05:75: "계정 잠금은 별도 이름 공간으로 키 다음에 잡는다"뿐이고 이름 공간 값·키 계산 규약은 없음. 06:236: 번호 동기화 실행 소유자에게 "private·app USAGE, private.sync_member_phone의 정확한 서명 EXECUTE, 01의 auth_user_id·phone SELECT와 phone UPDATE**만** 준다" | 이름 공간 72001~72099, `account`=72001, 계정 키 = UUID 앞 32비트(마이그레이션:101-130, 3.3). `sync_member_phone`(INVOKER, :342)이 부르는 `lock_account`·`lock_namespace`·`account_lock_key`도 INVOKER라서 호출자에게 EXECUTE가 필요해, `gym_phone_sync`·`gym_signup`에 이 세 함수 EXECUTE를 더 줬다(:360-361) | 05·06에 이름 공간·키 규약을 적는다. 06:236의 "만 준다" 목록에 잠금 함수 세 개 EXECUTE를 더하고, 이유(INVOKER 연쇄)와 `gym_signup`(complete_signup의 계정 잠금용, 작업 3)에도 같은 EXECUTE를 준다는 점을 적는다 |
| 8 | 06-security.md:45(배포 기준 2) | 실제 생성 역할별로 전역 기본 PUBLIC EXECUTE를 회수 | `ALTER DEFAULT PRIVILEGES FOR ROLE`은 INHERIT가 필요해 `postgres`(INHERIT FALSE)가 직접 실행하면 42501, 역할마다 `SET ROLE` 뒤 실행(마이그레이션:59-64). `postgres` 전역값은 결정 5로 두고 `postgres` 소유 함수는 함수마다 회수(3.4) | 실행 방법과 `postgres` 전역 기본값을 두는 이유를 적는다(3.4) |
| 9 | 01-tech-stack.md:216 | `supabase.cmd gen types typescript > <출력 경로>` | Windows PowerShell 5.1의 `>`는 UTF-16으로 저장된다. `cmd /c "… > 파일"`로 UTF-8 저장, 공용 원본 경로 `supabase/types/database.types.ts`(4.1) | PowerShell 5.1 저장 방법과 공용 원본 경로를 적는다 |
| 10 | plan/stages/08-backend.md:53 | 8-9 항목 목록(진행 표시 없음) | 8-9 작업은 이 기록대로 진행됐다 | 진행 표시는 고치지 않았다(설계 문서 수정 금지). 오케스트레이터 판정 뒤 반영한다 |
| 11 | auth-constraint-design.md:24·33·34, local-setup.md:83·97, 01-tech-stack.md:601, 04-table-specification.md:825 | 예정 문구가 남아 있다. auth:24 "켜고 끄는 순서는 8-9에서 시험한다", auth:33 "8-9에서 api 스키마를 만든 직후 노출 스키마를 api만으로 바꾼다", auth:34 "8-9 마이그레이션의 기본 권한 회수 SQL을 로컬과 클라우드에서 실행해 결과를 대조한다", local-setup:83 "8-9에서 api 스키마를 만든 직후 대시보드 설정을 api만으로 바꾼다", local-setup:97 "8-9에서 … 시험한 뒤 확정한다", 01:601 "켜고 끄는 순서는 8-9에서 시험", "8-9에서 api 생성 직후 api만으로 변경", "8-9의 회수 SQL을 양쪽에서 대조", 04:825 "클라우드 노출 스키마 변경과 기본 권한 회수 대조, 31의 행 생성·삭제 경로와 FK 삭제 동작, 복원 순서는 8-9에서 … 확인한다" | 복원 순서 시험(5절, 보완 3가지 필요), 클라우드 노출 `api`만 변경(6절, 406 PGRST106), 기본 권한 회수 대조(7절, 같음 118·다름 3은 결정 5의 기존 차이), 31 생성·삭제 경로와 CASCADE(3.6) 모두 실행했다 | 예정 문구를 결과 서술과 이 기록 링크로 바꾼다. 복원 순서는 1번 보완과 함께, 클라우드 노출 스키마는 "적용됨(2026-12-17)"으로, local-setup:83 표의 클라우드 칸은 `api`로 바꾼다 |
| 12 | 06-security.md:46·60 | 06:46 "권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다", 예외는 복원 작업 동안의 INHERIT 완화뿐. 06:60 "구성원의 SET 옵션은 이 결정에서 정하지 않았다" | `postgres`는 6개 `gym_*` 역할의 구성원 INHERIT FALSE·**SET TRUE**(마이그레이션:52-53). 마이그레이션이 `SET ROLE`로 소유자를 정해 스키마·표·함수를 만들고(:75·371·397·413) 역할별 기본 권한을 바꾸는(:59-64) 데 필요하다. SET FALSE면 `SET ROLE`이 거절되어 이 방식의 배포가 불가능하다(PostgreSQL 구성원 SET 옵션 정의, 시험은 하지 않음). `gym_*` 역할끼리는 구성원 관계가 없어 서로 `SET ROLE`할 수 없다 | 06:60의 "정하지 않았다"를 "SET TRUE로 정함(배포 때 `SET ROLE`로 소유자 생성)"으로 바꾼다. 06:46에 `postgres`(배포 실행 주체이자 래퍼·31 소유자)는 SET ROLE로 배포·함수 소유자가 될 수 있다는 **상시 예외**를 적는다. 06:46의 "예외는 복원 동안의 일시 완화뿐"과 맞지 않으므로 오케스트레이터 판정이 필요하다. 대안(평소 SET FALSE, 배포 때만 TRUE)은 시험하지 않았다 |
| 13 | 07-api-specification.md:354(S5 Auth 삭제), 07-api-specification.md:494(T17) | S5는 Auth 관리 삭제 "성공·이미 없음은 완료, 실패는 지연 재시도". FK에 막힌 실패의 응답 형태는 적지 않음 | 01이 31을 참조하는 계정의 관리 API 삭제는 `500`, 오류 코드 `23503`이고 계정·31·01은 그대로다(F02·F03, 로컬·클라우드, 8절) | S5의 실패 분기에 "`500 23503`은 01·04가 아직 참조함(정리 순서 문제)이므로 단순 지연 재시도가 아니라 정리 상태 재확인 뒤 재시도"를 적고, T17에 이 응답을 시험 항목으로 더한다 |

## 10. 정리

| 대상 | 결과 |
|---|---|
| 로컬 시험 계정·시험 정책·고아 31·미러 차이 | 0(실행기 Z01, 복원 시험 정리 `users=0 accounts=0 mirror=0/0`) |
| 클라우드 | 이력 1건, `auth.users` 0행, 시험 정책 0, 29/30/31/01 행 0, auth 표 gym 트리거 6개, `postgres`의 gym 역할 INHERIT TRUE 0, `private` CREATE는 `gym_deploy`만, 노출 `api`만 |
| 마이그레이션 객체 | 양쪽에 남김 |
| 로컬 스택 | 기록 마지막에 `stop`, 포트 54320~54329 닫힘 확인(보고에 적음). Docker Desktop은 켜 둠 |

## 11. 비식별·비밀값 규칙

- `.env.cloud`의 값은 출력·파일·기록·커밋에 쓰지 않았다. 스크립트는 `GT88_*` 환경 변수로만 읽었다(`Import-Gt88EnvFile`는 git 무시 대상 파일만 읽음).
- 클라우드에 닿는 명령은 모두 출력을 파일로 받았다. `.env.cloud` 값 9개의 등장 횟수만 세는 도우미로 대조한 뒤 열었다.
  - `db push` 출력 두 개에 풀러 호스트가 각각 2·3회 나와서 가린 채로만 봤다.
  - 나머지 출력 파일(상태 조회·실행기·사실·차이·복원·최종 확인)은 0회였다.
- 대시보드 조작은 Chrome 확장으로 했다. 이때 도구 결과의 탭 주소에 프로젝트 ref가 들어 있었고 화면에는 API URL이 보였다. 이 기록과 커밋에는 넣지 않았다.
- 시험 번호·OTP·사용자 ID·토큰은 출력하지 않았다. 판정은 일치 여부(`true/false`)와 개수만 남겼다. 고정 시험 UUID(`…890001` 등)와 가짜 번호(`821000008971` 등)는 실제 사람과 무관한 시험 값이다.
- 커밋 전 `git grep`으로 `.env.cloud` 값, 프로젝트 ref 전체, DB 접속 문자열(스킴으로 검색)이 우리 변경 파일에 0건임을 확인했다. 기존 01-tech-stack.md의 로컬 기본 접속 예시와 키 형식 자리표시(`sb_…_...`) 외에는 없다.
