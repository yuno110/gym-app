# Flyway 새 기준선과 옛 이관 대응표

결정 D15([전환 결정](../../docs/backend/spring-migration-decision.md))에 따라 Flyway 새 기준선 V1~Vn은 전환 전 Supabase 마이그레이션(`supabase/migrations/`, 수정하지 않음)에서 Supabase 부분을 빼고 다시 쓴다. 실행 기록(`docs/backend/evidence/`)이 인용하는 옛 이관 이름과 줄을 여기서 새 V 파일로 찾는다.

- 옛 줄 번호 기준 커밋: `main` = 772072dce863e2692aa4ec2e23420ef903b8ee2d. 옛 파일은 그 커밋 기준 마지막으로 dee915e에서 바뀌었다.
- 새 줄 번호 기준: 이 파일과 같은 커밋의 `backend/src/main/resources/db/migration/` 파일.
- 상태: **옮김**(내용이 같음), **고침**(Supabase 부분을 빼거나 대상을 바꿈), **뺌**(전환으로 폐기), **미이식**(다음 V 파일에서 옮김), **새로 만듦**(옛 이관에 대응 객체가 없음).

## V1 `V1__base_roles_schemas_locks.sql` (골격 단계, 2026-12-20)

옛 파일: `supabase/migrations/20261217035041_first_migration_role_base.sql`(이하 F0)

| 객체·문장 | 옛 위치(F0 줄) | 새 위치(V1 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인 | 32-37 | 30-38 | 고침 | `postgres` 고정 대신 역할을 만들 수 있는 배포 계정(superuser 또는 CREATEROLE, `gym_*` 아님)인지 확인 |
| 역할 `gym_deploy`·`gym_signup` 생성·속성 확인 | 42-57 | 45-58 | 고침 | `gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync` 뺌(06 역할 표 폐기). `gym_incomplete_cleanup`은 정리 함수를 만드는 V 파일로 미룸 |
| 역할 `gym_app`(Spring 접속 역할) | 없음 | 60-69 | 새로 만듦 | 06 역할 표 "추가". LOGIN·암호는 환경 준비 단계(`backend/docker/initdb`)가 준다. 없으면 NOLOGIN으로 만든다 |
| SET 켜기 | 62-63 | 71-75 | 고침 | 대상 계정을 `postgres` 고정에서 `current_user`로. 역할은 `gym_deploy`·`gym_signup`만 |
| 역할별 전역 PUBLIC EXECUTE 기본값 회수 | 69-74 | 80-81 | 고침 | 남은 두 역할만 |
| 스키마 `api`·`app`·`private`·`core` 생성(배포 역할 소유) | 79-82 | 86-89 | 옮김 | – |
| 스키마 PUBLIC 회수 | 85-86 | 92-93 | 옮김 | – |
| api USAGE 부여 | 88 | 95 | 고침 | `anon, authenticated` → `gym_app` |
| private USAGE 부여 | 90-91 | 97 | 고침 | `postgres`(31 소유 예외)·미러·번호 역할 뺌. `gym_signup`만 |
| app USAGE `gym_phone_sync` | 92 | 없음 | 뺌 | 번호 동기화 트리거 폐기 |
| `private.set_row_timestamps()` | 98-109 | 102-113 | 옮김 | – |
| `private.lock_namespace(text)` | 119-123 | 123-127 | 옮김 | – |
| `private.account_lock_key(uuid)` | 125-129 | 129-133 | 옮김 | – |
| `private.lock_account(uuid)` | 132-140 | 136-144 | 옮김 | – |
| 잠금 함수 세 개 EXECUTE | 370-371 | 148-149 | 고침 | 대상 `gym_phone_sync, gym_signup` → `gym_signup`. 다른 소유자(실행 통로·번호 변경·정리)는 그 역할을 만드는 V 파일에서 더한다(전환 전 journey4 381, journey7 421 줄에 해당) |
| private CREATE 임시 부여, 10절 미러·번호 트리거 함수 | 372-437 | 없음 | 뺌 | 미러·번호 동기화 트리거 폐기 |
| SET 끄기 | 441-442 | 153-156 | 고침 | SET 켜기와 같은 차이 |
| 29 세션 미러·30 관리 표시 미러 | 142-197 | 없음 | 뺌 | auth-constraint-design 결정 1·2 폐기 |
| 31 자체 계정 표(auth.users FK) | 199-218 | 없음 | 뺌 | V2의 `private.accounts`로 새로 정의했다(V2 절). auth.users FK와 `gym_signup` 삽입 권한은 없다 |
| auth 읽기 래퍼 | 220-274 | 없음 | 뺌 | 결정 2·5 폐기 |
| 정기 대조 `reconcile_auth_mirrors` | 276-310 | 없음 | 뺌 | 미러 없음 |
| 01 members 표 | 312-348 | 없음 | 미이식 | 업무 기준선 V 파일에서 옮긴다. 번호 동기화 역할의 열 권한·정책(342-348)은 뺀다 |
| 번호 동기화 함수 `sync_member_phone` | 350-369 | 없음 | 뺌 | 번호 변경은 한 거래(05 change_phone) |
| 11절 auth 트리거·초기 적재 | 444-471 | 없음 | 뺌 | auth 스키마 없음 |

## V2 `V2__auth_tables_functions.sql` (인증 단계, 2026-12-20)

인증 표 31~35는 Supabase Auth를 쓰던 전환 전에는 없던 객체라 대부분 새로 만들었다. 옛 위치는 F0와 `20261217061740_journey2_common_contract.sql`(이하 J2) 기준이다. 줄 번호는 재검증 지적 수정(비밀번호 비교 전 시도 예약으로 실패 제한의 동시 요청 우회 차단, 발송 IP 잠금)과 그 재검증 지적 수정(잠금 뒤 판정 시각 단조 증가) 뒤의 파일 기준이다. V2는 아직 `main`에 병합 전이라 새 V 파일 대신 V2를 고쳤다.

| 객체·문장 | 옛 위치 | 새 위치(V2 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인 | F0 32-37 | 36-45 | 고침 | V1과 같은 규칙 |
| 역할 `gym_auth`(인증 함수 소유자) 생성·속성 확인 | 없음 | 48-62 | 새로 만듦 | NOLOGIN·NOINHERIT·NOBYPASSRLS. 06 역할 표에 추가 |
| SET 켜기(`gym_deploy`·`gym_auth`) | F0 62-63 | 64-68 | 고침 | V1과 같은 규칙, 대상 역할만 다름 |
| `gym_auth` 전역 PUBLIC EXECUTE 기본값 회수 | F0 69-74 | 71 | 고침 | 새 역할 하나 |
| `private.lock_namespace(text)` 'otp_phone' 72003·'login_phone' 72004·'login_ip' 72005·'otp_ip' 72006 추가 | F0 119-123 | 73-90 | 고침 | 같은 서명으로 바꿔 V1 소유자·EXECUTE 유지. 72001·72002 그대로. 한 거래에서 둘을 잡으면 번호 → IP 순서 |
| `private.hash_lock_key(bytea)` | 없음 | 92-101 | 새로 만듦 | IP 해시 앞 4바이트를 int4 잠금 키로(4바이트 미만은 22023). 소유 `gym_deploy`, invoker, EXECUTE `gym_auth`만 |
| 31 `private.accounts` | F0 199-218(옛 31) | 107-131 | 새로 만듦 | kind(member·admin), 번호·아이디, 비밀번호 해시와 변경 시각. 부분 유일 인덱스 2개, 정리용 인덱스, 시각 트리거 |
| 32 `private.auth_sessions` | 없음 | 133-154 | 새로 만듦 | audience(member_app·admin_web), otp_purpose·otp_verified_at, password_verified_at, last_active_at, expires_at |
| 33 `private.auth_refresh_tokens` | 없음 | 156-170 | 새로 만듦 | token_hash(SHA-256 32바이트) 유일, used_at |
| 34 `private.otp_challenges` | 없음 | 172-204 | 새로 만듦 | outcome(sent·not_registered, 찾기 미가입 거절 기록), code_hash(HMAC, not_registered는 NULL), client_ip_hash, sent_at, expires_at, attempts, consumed_at. 번호·IP·전체 발송 수 인덱스 |
| 35 `private.password_failures` | 없음 | 206-244 | 새로 만듦 | 비밀번호 로그인·재확인의 비교 시도 한 건(사용자 결정 2026-12-20). 비교 전 예약(status=pending) → 틀리면 failed, 맞으면 행 삭제. pending도 실패로 센다. kind(login·password_check), phone(FK 없음), session_id(32 연쇄 삭제), client_ip_hash, status, failed_at, cleared_at. 번호·세션·IP·정리 인덱스 |
| 31~35 PUBLIC 회수, ENABLE·FORCE RLS | F0 210-212(옛 31) | 246-258 | 새로 만듦 | 소유 `gym_deploy` |
| `gym_auth` 스키마 USAGE·열 단위 표 권한 | 없음 | 260-281 | 새로 만듦 | 동작에 필요한 열만 |
| `gym_auth` 동작별 정책 | 없음 | 283-320 | 새로 만듦 | 계정 삽입은 member·아이디와 비밀번호 없음만, 세션 삽입은 member_app만, 갱신 토큰 갱신은 미사용 행만, 35 삽입은 pending만·갱신은 해제(cleared_at)와 pending → failed만·삭제는 pending만 |
| `private.request_actor()` | J2 266-287 | 322-344 | 고침 | `request.jwt.claims` 대신 거래 한정 설정값 `gym.actor_account_id`·`gym.actor_session_id`. 값이 없거나 형식이 틀리면 NULL 대신 GA001로 거절. 출력 이름 `user_id`·`session_id`는 같다. EXECUTE는 `gym_auth`만 |
| 잠금 함수 세 개와 `hash_lock_key` EXECUTE `gym_auth` | F0 370-371 | 345-346 | 고침 | 새 소유자 추가(V1 행 차이 칸의 규칙) |
| private CREATE 임시 부여·회수 | F0 372 | 353-355, 1076-1077 | 고침 | 대상 `gym_auth` |
| 내부 함수 `auth_actor_session`·`auth_open_session`·`auth_failure_now`·`auth_failure_lock`(상속) | 없음 | 359-407, 657-716 | 새로 만듦 | `gym_auth` 함수끼리만 쓴다. EXECUTE 없음. `auth_failure_now`는 35의 제한 판정 시각(아래 판정 시각 방식), `auth_failure_lock`은 그 시각으로 35의 번호·세션별 연속 실패와 IP별 실패(예약 포함)를 세어 잠금 남은 초를 낸다 |
| 진입 함수 14개(정의자) | 없음 | 409-1035(657-716 제외) | 새로 만듦 | `auth_issue_otp`(번호 → IP 잠금, 제한 검사 뒤 가입 여부 판정, 미가입 찾기는 거절 행 기록 후 not_registered), `auth_verify_otp`, `auth_password_candidate`, `auth_login_attempt_begin`(A3 예약: 번호 → IP 잠금 아래 판정과 pending 삽입), `auth_login_attempt_fail`(failed 확정), `auth_open_password_session`(예약 삭제, 성공 시 번호의 실패 해제), `auth_current_session`, `auth_session_password`, `auth_set_password`(인증번호 확인 또는 비밀번호 확인 10분), `auth_password_check_begin`(세션 행 잠금 아래 예약), `auth_password_check_fail`, `auth_mark_password_verified`(예약 삭제, 성공 시 세션의 실패 해제), `auth_rotate_refresh`, `auth_logout` |
| 진입 함수 PUBLIC 회수·`gym_app` EXECUTE | 없음 | 1037-1073 | 새로 만듦 | – |
| `gym_app` private USAGE | F0 90-91 | 1078 | 고침 | V1에서 뺐던 `gym_app` USAGE를 인증 진입점 때문에 준다. 31~35 표 권한은 없다 |
| SET 끄기 | F0 441-442 | 1081-1085 | 고침 | SET 켜기와 같은 차이 |

**제한 판정 시각 방식**(재검증 지적 2026-12-20, V2 머리말 16-25줄). Spring은 요청 시각 `p_now`를 DB 잠금 전에 정하므로 늦게 잠금을 얻은 요청의 `p_now`가 먼저 기록된 행보다 이를 수 있고, 예전처럼 `<= p_now` 행만 세면 그 행을 놓쳐 동시 요청이 상한을 넘었다. 두 권고안 가운데 **잠금 뒤 판정 시각을 단조 증가로 올리는 방식**을 골랐다. `auth_issue_otp`(456-462)는 번호·IP 잠금 뒤 `v_now = greatest(p_now, 그 번호·그 IP 행 가운데 p_now + 5분 이하인 행의 최대 sent_at)`, `auth_login_attempt_begin`·`auth_password_check_begin`은 키 잠금 뒤 `auth_failure_now`로 같은 값을 구해 재요청·창·일일·연속 실패 판정, 예약·발송 행 기록, 잠금 해제 시각에 쓴다. 성공 확정(`auth_open_password_session`·`auth_mark_password_verified`)은 해제할 행의 최대 시각까지 올린 값으로 해제한다. 고른 이유: (1) 키별 행 시각이 잠금 순서대로 단조 증가해 먼저 기록된 행을 모두 세고, 창 아래 경계만 두는 안과 달리 `cleared_at >= failed_at` 제약과 해제 시각이 깨지지 않는다. (2) Retry-After는 `v_now` 기준이라 잠금 시간(900초)·창 길이를 넘지 않고 음수가 되지 않는다(1 이상으로 올림). (3) 5분보다 먼 미래 행은 예전처럼 세지 않고 판정 시각도 끌어올리지 않아 시계 오류 한 건이 그 키를 오래 잠그지 않는다(5분은 시각을 정한 뒤 잠금을 얻기까지의 허용 지연. 연결 대기 30초·`lock_timeout` 2초보다 넉넉하다). 같은 거래에서 성공 확정은 확정된 실패(failed)만 해제하고 비교 중인 다른 예약(pending)은 남겨 결과대로 센다. A2의 만료(`expires_at <= p_now`면 거절), A5·세션 만료, 최근 인증(10분) 판정은 "그 시각이 지나야 거절"이라 판정 시각을 올리면 아직 유효한 요청을 거절하게 되므로 `p_now` 그대로 둔다. 전체 창·전체 24시간은 잠금으로 묶이지 않아 이 보정과 무관하게 경합 수만큼 넘칠 수 있다(기존 허용).

## V3 `V3__members_signup_devices.sql` (회원 기준선 단계, 2026-12-20)

옛 파일: F0, J2, `20261217094606_journey3_signup.sql`(이하 J3), `20261217164307_journey6_business_tx.sql`(이하 J6). V2는 `main`에 병합되어 고치지 않고, V2 함수의 보완은 V3에서 같은 서명의 CREATE OR REPLACE(서명이 바뀐 `auth_logout`은 DROP 뒤 CREATE)로 했다. 옛 쪽의 `request.jwt.claims`·`auth.*`·미러·`anon, authenticated, service_role` 회수는 모두 V2 규약(`private.request_actor()`의 거래 한정 설정값, 32 세션 매 호출 확인, `gym_app` EXECUTE만, Spring `p_now`)으로 바꿨다.

| 객체·문장 | 옛 위치 | 새 위치(V3 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인 | F0 32-37 | 32-41 | 고침 | V1과 같은 규칙 |
| 역할 `gym_phone_change`·`gym_withdrawal`·`gym_device_write` 생성·속성 확인 | J6(gym_device_write), 없음 | 44-64 | 고침·새로 만듦 | `gym_device_write`는 옛 이름 그대로. `gym_phone_change`(06 "change_phone 소유자")·`gym_withdrawal`(가칭, 06의 실행 통로 `gym_command_exec`는 다음 단계)은 새로 만듦 |
| SET 켜기·전역 PUBLIC EXECUTE 기본값 회수 | F0 62-74 | 66-76 | 고침 | 대상 6개 역할, 기본값 회수는 새 3개 |
| 01 `app.members` | F0 316-334 | 83-103 | 고침 | `auth_user_id` → 31 `private.accounts(id)` FK(RESTRICT, 옛 auth.users FK 대신). 번호 유일·형식, 이름 공백 금지, 성별, `push_enabled` 기본 true, 시각 트리거 |
| 01 RLS·PUBLIC 회수 | F0 337-339 | 184-194 | 고침 | `anon, authenticated, service_role` 회수 대신 PUBLIC 회수 |
| 01 번호 동기화 열 권한·정책 | F0 342-348 | 없음 | 뺌 | 번호 변경은 한 거래(아래 change_phone) |
| 02 `app.terms` | J2 98-113 | 105-121 | 옮김 | 종류별 버전·시행 시각 유일, `is_required` true. 게시 역할 `gym_terms_publish`·`publish_terms`는 다음 단계(지금은 운영자 SQL, local-setup) |
| 25 `app.command_results` | J2 119-137 | 135-155 | 옮김 | 지금 쓰는 동작은 `complete_signup`·`register_device` |
| 03 `app.term_acceptances` | J3 48-57 | 123-133 | 옮김 | `subject_id`는 FK 없는 회원 id 사본(탈퇴 뒤에도 남음) |
| 23 `app.push_devices` | J6 431-452 | 157-181 | 고침 | `session_id` → 32 FK(ON DELETE CASCADE) 추가(옛 세션 미러 대신. 세션 삭제 경로 모두에서 그 세션의 기기가 같은 거래에 지워짐). 옛 `token_kind`(Expo 결정)는 04·07에 없어 뺐다. 토큰 4096자 상한 |
| `private.lock_namespace` 'push_token' 72007 | 없음 | 200-207 | 새로 만듦 | 같은 서명 CREATE OR REPLACE. 옛 J6은 토큰 잠금에 계정 이름 공간을 썼다 |
| `private.command_input_hash` | J2 331-334 | 209-213 | 옮김 | – |
| `private.request_lock_key`·`lock_request_key` | J2 339-354 | 215-233 | 옮김 | – |
| `private.resolve_result` | J2 357-364 | 235-243 | 옮김 | – |
| `private.actor_session`(주체 세션) | J2 `check_actor` 등 | 245-268 | 새로 만듦 | V2 `auth_actor_session`과 같은 판정(세션 부재·audience·만료 GA001)을 다른 소유자가 쓰는 invoker 도우미. 세션의 확인 시각도 돌려준다 |
| `private.is_recent` | J3 114-135 `request_amr_recent` | 270-276 | 고침 | JWT amr 대신 32의 확인 시각과 창(초) |
| `private.normalize_signup_input` | J3 91-110 | 278-299 | 옮김 | 오류 봉투 대신 GA002 |
| `core.check_terms` | J3 139-159 | 301-323 | 옮김 | 오류 봉투 대신 GA007 |
| 도우미 PUBLIC 회수·EXECUTE·스키마 USAGE | J2 90-93, J3 206-218 | 325-350 | 고침 | 쓰는 소유자에게만 |
| `gym_signup` 열 권한·정책 | J3 249-262 | 356-388 | 고침 | 정책 함수(`is_session_account`·`auth_confirmed_phone`·`is_session_member`) 대신 `request_actor()` 하위 질의와 31 번호 비교 |
| `gym_auth` 01 계정 열 읽기 | J2 243-244(`gym_registered_lookup`) | 390-392 | 고침 | 찾기 발송의 가입 완료 확인용 `auth_user_id`만 |
| `gym_phone_change` 열 권한·정책 | 없음 | 394-411 | 새로 만듦 | 31·01의 번호와 식별 열만 SELECT·UPDATE, 갱신은 주체 계정·회원만 |
| `gym_withdrawal` 열 권한·정책 | 없음 | 413-438 | 새로 만듦 | 01 잠금용 정책(WITH CHECK false), 01·31·주체 회원의 25 삭제 |
| `gym_device_write` 열 권한·정책 | J6 536-561 | 440-478 | 고침 | 정책 함수 대신 `request_actor()`. 삽입·갱신 새 행은 현재 세션의 N·S로 고정 |
| private CREATE 임시 부여·회수 | J3 220 | 480-481, 1068-1071 | 고침 | 대상 5개 소유자 |
| 02 `private.signup_status` | J2 482-493 `signup_status_from_session` | 489-505 | 고침 | 봉투 jsonb 대신 boolean, 관리자 전용 계정 GA004 |
| 03 `private.complete_signup` | J3 165-204 `signup_account_check`, 277-366 `complete_signup_from_session` | 507-593 | 고침 | 31 FK 행 쓰기(옛 순서 첫 단계)는 A2가 이미 만들므로 없다. 순서 계정 잠금 → 세션·31 재조회 → 기존 회원 결과(같은 R은 저장 결과, 새 R은 기존 N, 다른 입력 GA006) → 인증번호 확인 10분(Spring 창 주입) → 비밀번호 설정 → 관리자 전용 GA004 → 만 14세(한국 날짜) → check_terms → 01·03·25. 01 고유 충돌은 GA005. 관리 권한(04 center_admins) 확인은 다음 단계 연결 지점 |
| 가입 함수 PUBLIC 회수·`gym_app` EXECUTE | J3 369-372 | 595-599 | 고침 | `authenticated` 대신 `gym_app` |
| `private.change_phone` | F0 350-369 `sync_member_phone`(트리거) | 601-642 | 새로 만듦 | 트리거 대신 한 거래: 계정 잠금 → 세션 재조회 → 최근 비밀번호 10분(GA003) → 점유 확인(31·01 전체, 미완료 계정 포함, GA002) → 31·01 번호 갱신. EXECUTE `gym_auth`만 |
| `private.request_withdrawal` | 없음(옛 탈퇴는 `account_deletions` 대기열) | 644-684 | 새로 만듦 | 한 거래: 계정 잠금 → 최근 비밀번호 5분(GA003) → 01 잠금(없으면 GA008) → 그 N의 25 삭제 → 01 삭제(23 연쇄) → 31 삭제(32·33·35 연쇄). 26·06~09 정리는 다음 단계 연결 지점. 옛 J2 144-160 `account_deletions`는 뺌 |
| `private.register_device` | J6 1091-1184 `register_device_from_session` | 686-766 | 고침 | 세션 미러 대신 32 세션 확인, 토큰 잠금 72007, 회원 없으면 GA008, 같은 R 다른 입력 GA006, 세션이 그사이 지워지면 FK로 GA001 |
| `private.remove_device` | 없음 | 768-792 | 새로 만듦 | E1에서만(EXECUTE `gym_auth`). 회원 없는 세션은 0, 등록이 있는데 V 생략은 GA005, 그 N·S 행만 삭제 |
| 기기 함수 PUBLIC 회수·EXECUTE | J6 1185-1188 | 794-798 | 고침 | `register_device`는 `gym_app`, `remove_device`는 `gym_auth` |
| `private.auth_change_phone`(A6) | 없음 | 800-851 | 새로 만듦 | 번호 잠금 72003 → 세션 → 최근 비밀번호 10분(없으면 시도를 쓰지 않고 GA003) → 새 번호의 change_phone 인증번호 확인(오입력은 attempts 증가 값 반환) → 소진 → change_phone. 거절 오류는 소진까지 롤백 |
| `private.auth_logout(timestamptz, uuid)` | V2 `auth_logout(timestamptz)` | 853-866 | 고침 | V2 함수를 DROP 뒤 V 인자를 받아 같은 거래에서 remove_device → 세션 삭제 |
| `private.auth_issue_otp` | V2 같은 함수 | 868-983 | 고침 | 찾기(reset)의 가입 여부를 "member 계정 있음"에서 "member 계정과 01 행 있음"으로. 제한 검사 뒤 판정하는 순서는 그대로 |
| `private.auth_open_password_session` | V2 같은 함수 | 985-1025 | 고침 | V2 이월 보완 (a): 성공하면 그 번호의 확정 실패와 함께 판정 시각보다 1분 넘게 이른 pending(확정 전에 끊긴 예약)도 해제 |
| `private.auth_mark_password_verified` | V2 같은 함수 | 1027-1060 | 고침 | 이월 보완 (a): 그 세션의 1분 넘게 이른 pending도 해제 |
| 새 진입 함수 PUBLIC 회수·`gym_app` EXECUTE | 없음 | 1062-1066 | 새로 만듦 | `auth_change_phone`·`auth_logout(timestamptz, uuid)` |
| SET 끄기 | F0 441-442 | 1073-1078 | 고침 | 대상 6개 역할 |

**V2 이월 보완 (b): 미래 행과 Retry-After.** V2의 판정 시각 방식(위 V2 절)은 `p_now + 5분` 이하인 행의 시각까지만 판정 시각을 올린다. 그래서 시계 오류 등으로 5분보다 먼 미래 시각의 행이 있으면 그 행은 세지 않고, 그 행 때문에 생길 잠금의 Retry-After는 실제 해제보다 최대 5분 짧게 나올 수 있다(짧게 알려 준 뒤 다시 요청하면 그때의 판정으로 다시 거절된다). 안전 쪽 오차(상한을 넘기지는 않음)라 고치지 않고 기록만 한다(04 34·35 주석과 같음).

**보완 (a)의 1분 기준.** 비교 중일 수 있는 동시 요청의 pending은 남겨야 하므로 해제 대상은 "판정 시각보다 1분 넘게 이른 pending"이다(연결 대기 30초·`lock_timeout` 2초·비밀번호 비교 시간보다 넉넉한 값, 함수에 고정).

## V4 `V4__centers_join_requests.sql` (업무 기준선 1부, 2026-12-20)

옛 파일: `20261217110737_journey4_centers_admin.sql`(이하 J4), `20261218060000_journey8_application_approval.sql`(이하 J8), J6(`core.notify`), `20261217192503_journey7_command_recovery.sql`(이하 J7). V1~V3는 `main`에 병합되어 고치지 않고, V3 함수의 보완은 같은 서명의 CREATE OR REPLACE로 V4에 둔다(소유자·EXECUTE 유지). 이번 범위는 예약(수업·예약·취소·대기)을 뺀, 예약이 의존하는 센터·관리 권한·신청·연결이다. 수강권(14~16·19)·수업(12·13)·예약(17·18)·공지(20)·알림 설정·발송(22·24)은 다음 V 파일이다.

| 객체·문장 | 옛 위치 | 새 위치(V4 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인 | F0 32-37 | 39-49 | 고침 | V1과 같은 규칙 |
| 새 역할 14개 생성·속성 확인 | J4·J8의 역할(`gym_command_exec` 등), 없음 | 51-82 | 고침·새로 만듦 | 소유자는 동작별로 나눔(`gym_actor_check`·`gym_member_read`·`gym_admin_read`·`gym_link_read`·`gym_order_read`·`gym_notify`·`gym_center_order`·`gym_center_provision`·`gym_admin_grant`, 실행 통로 세 역할), 운영 실행 역할 `gym_op_center`·`gym_op_admin`. 모두 NOLOGIN·NOINHERIT·NOBYPASSRLS |
| SET 켜기·전역 PUBLIC EXECUTE 기본값 회수 | F0 62-74 | 84-105 | 고침 | 대상 16개 소유자(V3 세 소유자 포함), 운영 실행 역할은 SET FALSE로만 |
| 05 `app.centers` | J4 86-101 | 113-127 | 고침 | 이름 공백 금지·중복 허용. 운영 O2만 쓴다 |
| 04 `app.center_admins` | J4 103-123 | 129-148 | 고침 | `auth_user_id` → 31 FK(RESTRICT, 옛 auth.users 대신). 유효 권한 (C,U) 부분 유일 |
| 11 `app.center_settings` | J4 125-145 | 150-168 | 옮김 | remind ≥ 1, 나머지 ≥ 0, open > book |
| 06 `app.join_requests` | J4 196-227 | 170-200 | 옮김 | 회원 FK SET NULL, 결정 관리자 (C,A) → 04, pending·표시 중 거절 부분 유일 |
| 07 `app.center_consents` | J4 229-242 | 202-214 | 옮김 | 신청 삭제와 연쇄 삭제, subject_id는 사본 |
| 08 `app.center_members` | J4 244-273 | 216-243 | 옮김 | 상태별 CHECK(active·disconnected·withdrawn) |
| 09 `app.member_snapshots` | J8 47-61 | 245-269 | 옮김 | 번호 형식·이름 공백 금지는 01과 같게 |
| 10 `app.membership_links` | J8 62-79 | 271-296 | 옮김 | new일 때만 사본 없음 |
| 21 `app.notifications` | J4 275-329 | 298-348 | 고침 | 열·종류별 CHECK 전부, 13·14·20 FK는 다음 단계(연결 지점). 01 연쇄 삭제 |
| 26 `private.pending_commands` | J7 163 | 350-371 | 고침 | 옛 vxid·실행기 열 없이 04 26의 열. 같은 거래 안에서만 존재 |
| 표 PUBLIC 회수·ENABLE·FORCE RLS | J4 331-377 | 373-400 | 고침 | `anon, authenticated` 대신 PUBLIC 회수 |
| `private.command_arguments` | J8 196-218 `*_input` | 402-470 | 고침 | 동작별 허용 키 정확 일치·UUID 정규화(GA002). 해시 입력이 같은 의미면 같은 바이트 |
| `core.link_review` | J8 158-194 | 472-516 | 고침 | 정책 함수 대신 호출자 열 권한·정책(INVOKER). profile_version은 X3와 같은 식 |
| 도우미·스키마 USAGE·EXECUTE | J4 493-538(정책 함수) | 518-530 | 고침 | 정책 함수 대신 `request_actor()` 하위 질의, 쓰는 소유자에게만 |
| 소유자별 열 권한·정책 | J4 331-377, 493-538, J8 98-156 | 532-844 | 고침 | 주체 조건은 `request_actor()`, 실행 경로는 같은 거래의 26 행(센터·주체·인자). UPDATE의 새 행도 SELECT 정책을 통과해야 해 25 참조 비우기·탈퇴 withdrawn 행을 연다(아래 메모) |
| private·core CREATE 임시 부여·회수 | F0 372 | 846-849, 1917-1922 | 고침 | 대상 소유자 14개 |
| `private.check_actor` | J4 407-488 | 853-926 | 고침 | 세션 미러 대신 32(S·U·만료·대상: 회원·등록은 member_app, 관리자는 admin_web, 다르면 GA001). 관리자 전용 GA004, 미가입 GA008, 등록 없음·권한 없음 GA004, C 누락 GA002 |
| O2 `provision_center`·`edit_center` | J4 711-781 | 928-1005 | 고침 | 봉투 대신 GA002·GA005, 실행 역할 `gym_op_center` |
| O3 `grant_admin`·`revoke_admin` | J4 797-878 | 1007-1084 | 고침 | 관리 표시 미러 확인 대신 31.kind=admin, 순서 U 잠금 → 31·01 검사 → 05 잠금 → 04. 실행 역할 `gym_op_admin` |
| 05 `search_centers`·09 `list_my_centers` | J4 586-661 | 1086-1163 | 고침 | `*_from_session` 봉투 대신 jsonb 값과 GA 코드. 정렬 name COLLATE "C"·C |
| X3 `list_join_requests` | J4 672-700 | 1165-1195 | 고침 | profile_version을 같은 문장에서 계산 |
| 35 `list_link_candidates`·X4 `get_approved_link` | J8 303-332 | 1197-1242 | 고침 | 대기 중이 아니거나 이력이 없으면 GA004 |
| `private.max_active_order` | J8 89-92 | 1244-1256 | 옮김 | 소유 `gym_order_read`, EXECUTE `gym_command_exec`만 |
| `core.notify` | J6 869-1032 | 1258-1302 | 고침 | 이번에는 registration만(승인·거절 문구는 J6 그대로). 원인은 인자 J 자체(`j.id = p_source_id`)와 C·N·결정 상태를 함께 대조하고, 이를 위해 `gym_notify`에 06 `id` 열 읽기를 준다(663줄, 검증 지적 2026-12-20). 24 발송 대기는 다음 단계 |
| 10 `reorder_centers` | 없음 | 1304-1363 | 새로 만듦 | 직접 변경: 요청 키 → 01 잠금 → active 전체 순열 검사(GA005) → 순서 → 25 |
| 업무 함수 `core.request_join`·`remove_own_join`·`erase_join`·`lock_pending_join`·`approve_join`·`reject_join` | J8 220-286, 없음 | 1365-1562 | 고침·새로 만듦 | 취소·거절 카드 삭제·거절은 옛 파일에 없어 새로 만듦. 회원 01 → 센터 05 잠금 뒤 재검사. erase_join은 25의 같은 J 참조를 비운 뒤 06 삭제(07 연쇄) |
| `private.run_command` | J7(실행기) | 1564-1621 | 고침 | handoff 대조·비움 → 26 → 주체 재검사 → 요청 키 → 결과 대조 → 업무 → 25 → 26 삭제. PENDING·X7 없음 |
| `private.accept_command` | J7 accept | 1623-1657 | 고침 | 회원·관리자 동작별 필요 주체 검사와 26 추가만 |
| `private.call_command` | 없음 | 1659-1678 | 새로 만듦 | 조합 함수(표 권한 없음). 일시 실패는 저장점 없이 오류로 롤백 |
| `private.signup_status`·`complete_signup` | V3 489-593 | 1683-1777 | 고침 | 04 매핑(회수 포함) 있으면 GA004. 순서 잠금 → 재조회 → 검사 → 삽입은 V3 그대로 |
| `private.request_withdrawal` | V3 644-684 | 1779-1828 | 고침 | 01 잠금 뒤 본인 08·06의 C를 UUID 순으로 잠그고 active 08에 09(withdrawal), 08 전부 withdrawn·회원·순서 NULL, pending 06 삭제 |
| `private.register_device` | V3 686-766 | 1830-1915 | 고침 | 이월 (b) 01 잠금 뒤 주체 32 FOR KEY SHARE를 23보다 먼저, (c) 01 잠금에서 회원이 없으면 세션부터 다시 봐 GA001 |
| SET 끄기 | F0 441-442 | 1924-1931 | 고침 | 대상 16개 역할 |

**문서와 다르게 정했다가 문서를 맞춘 것(V2·V3 규약을 따름, 사용자 결정 2026-12-20으로 정식 채택).** 판정 시각 t는 원래 문서의 첫 동작 clock_timestamp() 대신 Spring 주입 `Clock` 시각이다(운영 서버 시계는 NTP로 맞추는 것을 전제. 운영 O2·O3만 clock_timestamp()). 최종 거절은 25에 남기지 않고 롤백하므로 같은 요청 키의 재전송은 다시 판정한다. 04·05·07 등 설계 문서도 이 방식으로 고쳤다. call_command의 일시 실패는 저장점 대신 오류 전파와 Spring의 TEMPORARILY_UNAVAILABLE 변환으로 같은 효과(26 포함 0건)를 낸다. 진입은 api 스키마 없이 `private.*`를 `gym_app`이 직접 부른다.

**UPDATE 새 행과 SELECT 정책.** PostgreSQL은 WHERE가 열을 읽는 UPDATE의 새 행도 그 역할의 SELECT 정책을 통과해야 한다. 그래서 신청 삭제 때 25의 `result_ref`를 NULL로 바꾸는 실행 역할 정책은 주체 본인의 결과와 참조가 빈 `reject_join` 결과를 보이게 하고, 탈퇴 역할의 08 정책은 회원 없는 withdrawn 행(판정 열만)을 보이게 한다.

**이월 (b)의 교착 경로.** V3 register_device는 23 행을 FOR UPDATE로 잡은 뒤 새 23 삽입의 FK 검사로 32 KEY SHARE를 기다렸다. 같은 세션을 지우는 거래(갱신 토큰 재사용·A4의 다른 세션 종료)는 32 행을 먼저 잡고 연쇄 삭제로 같은 23 행을 기다리므로 순환 대기(40P01)가 생길 수 있었다. V4는 01 잠금 직후 32를 FOR KEY SHARE로 먼저 잡아 모든 경로를 32 → 23 순서로 맞췄다(로그아웃은 원래 01 → 32 순서).

## V5 `V5__classes_passes_bookings.sql` (업무 기준선 2부, 2026-12-20)

옛 파일: J4(12·13 표), `20261217164307_journey6_business_tx.sql`(이하 J6), `20261218062941_journey9_pass_booking_prep.sql`(이하 J9), `20261218064226_journey9_exhaustion_policy.sql`(이하 J9b), `20261218071950_journey10_booking_promotion.sql`(이하 J10), `20261218082300_journey10_booking_transition.sql`(이하 J10b). V1~V4는 고치지 않고 V4 함수의 보완은 같은 서명의 CREATE OR REPLACE로 둔다. 이번 범위는 수업 종류·회차·수강권·예약·대기와 관리자 40·41·45, 회원 13·14·16·17·18·22~25다. 15 get_calendar·X6 roster, 홀딩 쓰기(19~21·49), 관리자 대리(50~53), 수업·수강권 변경(42~44·46~48), 39, 해제(11·12·38), 탈퇴의 예약 정리, X5, 시스템 진입점과 `@Scheduled` 작업, 알림 설정·발송(22·24), 공지(20)는 다음 V 파일이다.

| 객체·문장 | 옛 위치 | 새 위치(V5 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인 | F0 32-37 | 42-51 | 고침 | V1과 같은 규칙 |
| 새 역할 2개 생성·속성 확인, SET 켜기·기본값 회수 | J8의 `gym_class_read`·`gym_class_count`, J9 1-20의 `gym_pass_read`·`gym_past_pass`·`gym_history_read` | 54-83 | 고침 | 회원 조회 소유자 네 개(`gym_class_read`·`gym_pass_read`·`gym_past_pass`·`gym_history_read`)를 `gym_booking_read` 하나로 합치고(열 권한·정책으로 범위를 나눔), 인원 집계 `gym_class_count`는 이름을 유지. 관리자 X5용 `gym_pass_admin`은 다음 단계. 모두 NOLOGIN·NOINHERIT·NOBYPASSRLS |
| 12 `app.class_types` | J4 146-158 | 90-100 | 옮김 | 이름 공백 금지·동명 허용 |
| 13 `app.classes` | J4 159-195 | 102-136 | 옮김 | 정원 양수, 대기 정원 0 이상, 오픈 < 예약 마감 ≤ 시작 < 종료, 취소 마감 ≤ 시작, 알림 ≤ 시작 − 1분 |
| 14 `app.passes` | J6 83-138 | 138-187 | 옮김 | count 전체 필수·unlimited 전체 NULL, 잔여·취소 잔여 범위 |
| 15 `app.pass_class_types` | J6 139-154 | 189-201 | 옮김 | (C,P)·(C,K) 복합 FK |
| 16 `app.pass_holds` | J6 155-191 | 203-232 | 옮김 | 표만. 홀딩 쓰기는 다음 단계 |
| 17 `app.bookings` | J6 192-263 | 234-296 | 옮김 | 상태별 CHECK, (M,L) 유효 1건·(L,wait_no) 부분 유일 |
| 18 `app.booking_events` | J6 264-326 | 298-355 | 옮김 | (B,event_no) 유일, 추가형 |
| 19 `app.pass_ledger` | J6 327-409 | 357-427 | 옮김 | (B,kind) 유일, 발급 1건 |
| 21 `app.notifications` FK | J6 869-1032(notify가 쓰는 열) | 429-435 | 고침 | V4의 다음 단계 연결 지점. (C,class_id)→13·(C,pass_id)→14 |
| 표 PUBLIC 회수·ENABLE·FORCE RLS | J4·J6 권한 절 | 437-455 | 고침 | `anon, authenticated` 대신 PUBLIC 회수 |
| `private.command_arguments` | J10 377-391 `booking_input`·`cancel_input`, J9 271-298 `issue_pass_input` | 461-620 | 고침 | V4 동작은 그대로 두고 7개 동작의 허용 키 정확 일치·정규화(UUID 소문자, 시각 UTC 마이크로초, 오프셋 없는 시각 거절, KST 9999-12-31 상한). 형식 위반 GA002 |
| `private.json_integer`·`utc_text` | J9 498-501(utc_text) | 622-660 | 고침·새로 만듦 | 정수 검사 도우미를 새로 만듦. 쓰는 소유자에게만 EXECUTE |
| 소유자별 열 권한·정책 | J6·J9·J10 정책 | 662-821 | 고침 | 실행 경로(`gym_command_exec`·`gym_notify`)는 같은 거래 26 행의 센터·동작으로 좁힘. 조회 소유자는 본인 active 08 범위 |
| `private.command_center` | 없음(옛 진입은 C를 함께 받음) | 827-847 | 새로 만듦 | 22~25의 C를 L·B에서 찾고 없거나 남의 것이면 NULL(GA004로 숨김) |
| `private.class_counts` | J10 check_booking 안의 집계 | 849-867 | 새로 만듦 | 확정 수·유효 대기 수·순위를 센터 범위로만 읽는 정의자 함수 |
| `core.notify` 6인자 | J6 869-1032, J9 44-247, J10 11-173 | 869-968 | 고침 | booked·promoted·booking_cancelled·wait_ended·pass_issued만. 원인(B·P)과 C·N·종류를 대조, M 비활성이면 생략. V4 5인자 함수는 그대로 |
| `core.reject`·`registered_member` | 없음 | 970-1007 | 새로 만듦 | 업무 코드 → GA009~GA021 |
| `core.record_booking_event` | J6 644-698, J10b 14 | 1009-1025 | 고침 | 관리자 인자 제거(이번 범위는 회원·시스템), 전이 검사는 정책 대신 함수 안 |
| `core.apply_ledger` | J6 699-836, J10 174-376 | 1027-1115 | 고침 | issue·debit·refund·cancel_use. 14 잔여와 원장 합계 검산 |
| `core.refresh_exhaustion` | J9 248-270, J9b 15(pass_zero_day) | 1117-1144 | 옮김 | 04 소진일 규칙 |
| `core.consume_pass`·`refund_member_cancel` | J10 431-455 `booking_effect` | 1146-1189 | 고침 | 확정 차감과 회원 취소 복구를 나눔 |
| `core.check_booking` | J10 392-430 | 1191-1276 | 고침 | 검사 순서는 07 예약 검사. 미노출은 ACCESS_DENIED(옛 STATE_CHANGED), 폐강은 STATE_CHANGED |
| `core.expire_waits` | J6 1036-1090 `expire_due_waits` | 1278-1303 | 고침 | 실행 통로 업무가 센터 잠금 직후 t 기준으로 부름. suppress 인자는 해제·탈퇴 단계에서 |
| `core.promote_waitlist` | J10 456-480 | 1305-1349 | 고침 | 탈락은 ineligible + wait_ended, 적격은 automatic + system debit + promoted |
| `core.prepare_member`·`book_class`·`cancel_own` | J10 481-548 `close_bookings`·`booking_command` | 1351-1449 | 고침 | 01 → 05 잠금 → 재검사 → 마감 대기 정리 → 업무. 23·25는 대상 상태(confirmed·waiting)로 나눔 |
| `core.prepare_admin`·`create_class_type`·`create_class` | J4 관리자 함수 | 1451-1508 | 고침 | 11 설정 분을 빼 Clock 생성, 제약 위반 GA002 |
| `core.issue_pass` | J9 299-327 | 1510-1556 | 고침 | 다른 C의 M·K는 GA004, 발급 원장·소진 판정·pass_issued |
| `private.run_command` | V4 1564-1621 | 1558-1625 | 고침 | V4 분기 그대로 두고 7개 동작 분기를 더함 |
| `private.accept_command` | V4 1623-1657 | 1627-1677 | 고침 | 22~25는 등록 경로(C 입력 금지 → L·B에서 C → check_actor registered), 관리자 40·41·45 추가 |
| 조회 `pass_exhausted_on`·`pass_entries`·`class_card` | J9 406-543 | 1679-1806 | 고침 | `*_from_session` 봉투 대신 t를 인자로 받고 GA 코드 |
| 13 `list_classes`·14 `get_class_options`·16 `list_my_bookings`·17 `list_passes`·18 `get_pass_history` | J9 411-490, 544-645 | 1808-1982 | 고침 | 같은 문장에서 권한과 결과를 계산. EXECUTE는 `gym_app`만 |
| CREATE 임시 부여·회수, SET 끄기 | F0 372, 441-442 | 822-824, 1984-1996 | 고침 | 대상 소유자 7개 |

**V4 주석 보완.** V4 17절 call_command 머리 주석(V4 1660줄 근처)의 일시 실패 목록에 57014(문장 시간 초과)가 빠져 있었다. Spring 변환표(`SqlStateErrorTranslator`)는 V4부터 57014를 TEMPORARILY_UNAVAILABLE로 바꾸므로 동작은 같다. V4는 고치지 않고 V5 머리 주석과 이 절에 적는다.

**마감 대기 정리 범위.** 05 2장 6의 t 기준 마감 대기 정리는 V5 실행 통로 동작(40·41·45·22~25)이 센터 잠금 직후 실행한다. V4 동작(06·07·08·36·37)은 17을 바꾸지 않아 넣지 않았다. 조회는 마감 대기를 이미 빼므로 화면 값은 같다.

**줄 범위.** 이 절의 새 위치는 객체 머리 주석부터 그 객체의 마지막 줄(함께 묶인 EXECUTE·회수 문 포함)까지다. `core.reject` 행은 8절 머리(970)부터, `core.issue_pass` 행은 8절 core 함수 전체의 PUBLIC 회수(1548-1556)까지 포함한다. 2026-12-21에 실제 V5 파일과 다시 대조해 범위 끝이 다음 절 머리 주석까지 넘던 행을 고쳤다.

## V6 `V6__withdrawal_booking_cleanup.sql` (탈퇴·연결 종료 회원의 예약·대기 정리, 2026-12-21)

옛 파일에는 해당 함수가 없다(J10 `close_bookings`는 회원 직접 취소 한 건만 처리했다). V5 머리 주석의 "다음 단계 연결 지점: 11·12·38 해제와 탈퇴(34)의 예약 일괄 정리" 가운데 공용 정리와 탈퇴 연결만 만들었다. 해제 명령 11·12·38과 미리보기 11, 관리자 해제 요약 알림(disconnected), 발송 대기(24) 중단은 그 명령을 만드는 단계의 일이다. V1~V5는 고치지 않았다.

| 객체·문장 | 옛 위치 | 새 위치(V6 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인, SET 켜기·끄기 | F0 32-37, 441-442 | 29-44, 249-253 | 고침 | 대상 역할 3개(`gym_deploy`·`gym_command_exec`·`gym_withdrawal`) |
| 26 실행 소유자 INSERT 열 권한·정책 `pending_commands_exec_cleanup_insert` | 없음 | 46-57 | 새로 만듦 | `actor_kind='system'`·`operation='withdrawal_cleanup'`·C 필수 행만. 읽기·삭제는 V4 4-11 그대로 |
| `core.close_member_bookings(C,M,reason,t)` | 없음(05 6장 `close_bookings`의 연결 종료 분기) | 59-148 | 새로 만듦 | 08이 이미 disconnected·withdrawn인 M만(아니면 22023). 마감 대기 정리 → 본인 waiting expired/reason → 마감 전 confirmed cancelled/reason과 횟수권 refund(system, 취소 델타 0) → 자리 난 회차를 (starts_at,id) 순 승격. 사건·원장 처리자는 system, 본인 건별 알림 없음. 결과 jsonb(cancelled·ended_waits·refunded·kept) |
| `private.close_withdrawn_bookings(C,M,t)` | 없음 | 150-179 | 새로 만듦 | 소유 `gym_command_exec` 정의자, EXECUTE `gym_withdrawal`만. 같은 거래에 다른 26 행이 있으면 거절(42501. V6은 표 26 전체를 보았고 V7에서 현재 거래 행만 보도록 다시 정의), C의 system 문맥 행을 넣고 위 정리 후 지움(25 없음) |
| `private.request_withdrawal` | V4 1779-1828 | 181-241 | 고침 | 08을 withdrawn으로 바꾸기 전 active M 목록(C UUID 순)을 잡고 바꾼 직후 M마다 위 연결을 부름. 01 잠금을 FOR UPDATE에서 04 "잠금 순서" 2의 FOR NO KEY UPDATE로 고침 |
| CREATE 임시 부여·회수 | F0 372 | 55-56, 243-247 | 고침 | `gym_command_exec`(private·core)·`gym_withdrawal`(private) |

**탈퇴의 26 문맥 행.** 탈퇴는 실행 통로 밖(V4 2-10 주석)이라 26 행이 없는데, 예약·원장·사건·알림을 쓰는 실행 소유자(`gym_command_exec`·`gym_notify`)의 V4·V5 정책은 모두 "같은 거래 26 행의 C"로 대상을 좁힌다. 정책을 새로 넓히는 대신 탈퇴 정리 동안만 C마다 system 문맥 행을 두고 같은 거래에서 지운다. 06의 "탈퇴를 실행 통로로 옮길지"는 여전히 정하지 않았고, 탈퇴 자체의 26 근거 시각 보관도 없다.

**01 잠금 강도와 교착.** V4 `request_withdrawal`은 01을 FOR UPDATE로 잡았다. 다른 회원의 취소가 먼저 센터를 잡고 탈퇴 회원의 대기를 승격하면 그 회원에게 알림(21)을 쓰며 01 FK의 KEY SHARE를 기다리고, 탈퇴는 01을 쥔 채 그 센터를 기다려 교착(40P01 → 503)이 났다(V6 경합 시험에서 재현). FOR NO KEY UPDATE는 KEY SHARE와 충돌하지 않고 같은 회원의 예약·신청 잠금(FOR NO KEY UPDATE)과는 그대로 직렬화된다. 01 삭제는 관련 05를 모두 잡은 뒤라 그 센터의 새 알림과 겹치지 않는다.

**복구 경로.** 36 `approve_join`의 restore(탈퇴 M)·reconnect(해제 M)는 08만 active로 되돌리고 17은 건드리지 않는다. 정리된 예약은 종료 상태(cancelled·expired)라 되살아나지 않고, 취소 마감 뒤 남긴 확정만 원래대로 남는다.

## V7 `V7__withdrawal_cleanup_context_scope.sql` (탈퇴 정리의 26 문맥 행 검사 보완, 2026-12-21)

옛 파일에는 해당 함수가 없다. V6 `private.close_withdrawn_bookings`의 "다른 26 행" 검사가 표 26 전체를 보아, 커밋된 26 행이 남는 이상 상태(다른 거래가 남긴 행)에서는 모든 탈퇴가 42501로 막혔다. 같은 서명으로 다시 정의해 현재 거래가 만든 행만 보게 좁혔다. V1~V6은 고치지 않았다.

| 객체·문장 | 옛 위치 | 새 위치(V7 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인, SET 켜기·끄기 | F0 32-37, 441-442 | 17-32, 78-82 | 고침 | 대상 역할 2개(`gym_deploy`·`gym_command_exec`) |
| 26 `xmin` 열 읽기(`gym_command_exec`) | 없음 | 34-38 | 새로 만듦 | 시스템 열 xmin만. 다른 열 권한·정책은 V4 4-11·V6 그대로 |
| `private.close_withdrawn_bookings(C,M,t)` | 없음 | 42-71 | 고침(V6 150-179) | 같은 서명 CREATE OR REPLACE(소유자·EXECUTE `gym_withdrawal`만 유지). 검사를 `exists (select 1 from private.pending_commands)`에서 `xmin = pg_current_xact_id()::xid`인 행만으로 좁힘. 같은 거래의 다른 26 행은 그대로 42501 |
| CREATE 임시 부여·회수 | F0 372 | 39, 73-76 | 고침 | `gym_command_exec`(private) |

**현재 거래의 판정.** `pg_current_xact_id()`는 최상위 거래 ID다. 실행 통로(call_command·run_command)와 탈퇴(34)에는 저장점이 없어(05 2장 "일시 실패와 재시도") 같은 거래의 26 행은 모두 최상위 거래 ID를 xmin으로 가진다. 저장점 안에서 만든 26 행은 이 검사에 잡히지 않으므로, 이후 저장점을 쓰는 경로가 이 함수를 부르게 되면 검사를 다시 정한다.

**남은 행과 정책 범위.** 이상 상태에서 남은 26 행은 V4·V5 정책의 "같은 거래 26 행의 C" 범위를 그 C까지 넓힌다(V7 이전과 같음). 탈퇴 정리 함수는 인자 C의 행만 다루므로 결과는 바뀌지 않는다. 남은 행 자체를 찾고 지우는 운영 절차는 이번 범위 밖이다.

## V8 `V8__center_disconnect.sql` (센터 연결 끊기 11·12·38, 2026-12-21)

옛 이관에는 해제 함수가 없다(옛 줄 기준 커밋의 `supabase/migrations/` 어디에도 disconnect 함수·분기 없음). V4·V5·V6 머리 주석의 "다음 단계 연결 지점: 11·12·38"을 만들었다. V5의 `command_arguments`·`run_command`·`accept_command`는 같은 서명의 CREATE OR REPLACE로 분기만 더했다(소유자·EXECUTE 유지). V1~V7은 고치지 않았다. 줄 범위는 V5·V6처럼 절 머리 구분선부터 센다.

| 객체·문장 | 옛 위치 | 새 위치(V8 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인, SET 켜기·끄기 | F0 32-37, 441-442 | 41-57, 669-674 | 고침 | 대상 역할 5개(`gym_deploy`·`gym_notify`·`gym_command_accept`·`gym_command_exec`·`gym_booking_read`) |
| 실행 소유자 정책: 01 `members_exec_disconnect_select`·`_lock`, 08 `center_members_exec_disconnect`, 09 INSERT 열 권한·`member_snapshots_exec_disconnect_insert` | 없음 | 59-102 | 새로 만듦 | 모두 같은 거래 26 행의 C·동작·주체·인자로 좁힘. 01은 38 인자 M의 회원, 08은 active → disconnected만(12는 주체 N의 행, 38은 인자 M), 09는 reason=disconnect이고 아직 active인 대상 M만. 08 정책은 같은 표를 다시 읽지 않도록 26 행과의 행 비교로만 적음 |
| 알림 소유자 권한·정책: 09·08 `disconnected_at`·17 `pass_id`·`closed_at`·`close_reason` 읽기, `member_snapshots_notify_select`, `notifications_notify_insert_disconnected` | 없음 | 103-114 | 새로 만듦 | 21 추가는 kind=disconnected이고 같은 거래 26 행의 C만. `gym_notify`는 26의 `center_id`만 읽으므로 정책에 다른 26 열을 쓰지 않음(쓰면 같은 표의 다른 INSERT 정책까지 42501) |
| `private.command_arguments` | V5 464-620 | 119-291 | 고침 | `disconnect_center` 인자 없음(`{}`), `admin_disconnect`는 `center_member_id` UUID 정규화 |
| `core.notify_disconnected(C,N,사본)` | 없음 | 293-382 | 새로 만듦 | 소유 `gym_notify` 정의자, EXECUTE `gym_command_exec`만. 사건 키 `disconnected:`09 사본 id, 원인(09 disconnect 사본·08 disconnected·해제 시각 = 사본 시각) 대조. 본문은 이번 해제 시각에 disconnect로 닫힌 확정(취소·횟수권 복구 수)·대기(끝남)와 그 뒤 시작하는 남은 확정(유지)을 시작·L 순으로 다시 읽어 나눔. 제목 "센터 연결 해제"(02 용어 표), 본문 문장은 임시 문구 |
| `core.disconnect(C,M,t)`·`core.disconnect_center`·`core.admin_disconnect` | 없음 | 384-483 | 새로 만듦 | 소유 `gym_command_exec` 호출자 권한. 공용 해제는 없는 M GA004, active 아님 GA005, 01 네 값 → 09(snapshot_no=최대+1) → 08 disconnected → V6 `core.close_member_bookings(…,'disconnect',t)`. 12는 회원 01 → 센터 → 주체 재검사 → 등록 재조회(GA004). 38은 M의 회원 01 → 센터 → 관리자 재검사 → M의 회원이 바뀌었으면 GA005 → 공용 해제 → 요약 알림 |
| `private.run_command` | V5 1562-1625 | 485-555 | 고침 | `disconnect_center`·`admin_disconnect` 분기 |
| `private.accept_command` | V5 1634-1677 | 557-615 | 고침 | `disconnect_center`는 경로 C의 active 등록(`check_actor` registered, 아니면 GA004), `admin_disconnect`는 C의 admin |
| `private.preview_disconnect(t,C)` | 없음 | 617-661 | 새로 만듦 | 소유 `gym_booking_read` 정의자 STABLE, EXECUTE `gym_app`. 등록 확인 뒤 본인 M의 확정·대기를 cancel(확정, t < 취소 마감)·endWait(대기, t < 취소 마감)·keep(확정, 취소 마감 ≤ t < 시작)으로 나누고 각 건수와 cancel 중 횟수권 수(refundUses) |
| CREATE 임시 부여·회수 | F0 372 | 115-117, 663-667 | 고침 | `gym_command_accept`·`gym_command_exec`·`gym_booking_read`(private), `gym_notify`·`gym_command_exec`(core) |

**잠금 순서와 교착.** 05 2장 4 "신청·승인·해제는 대상 회원부터"대로 요청 키 → 대상 회원 01(FOR NO KEY UPDATE) → 센터 05 순이다. 38은 센터를 잡은 뒤 새 회원을 잠그지 않도록 M의 회원을 먼저 읽어 01을 잡고, 센터를 잡은 뒤 다시 읽어 다르면(그 사이 탈퇴·복구) GA005로 멈춘다. 같은 회원의 예약·취소·탈퇴와는 01에서, 다른 회원의 예약·취소와는 센터에서 직렬화된다. 해제 회원은 정리 전에 비활성이 되므로 정리 중 그 회원에게 알림(21)을 쓰지 않는다(V6 탈퇴 교착 메모와 같은 이유로 01 FK의 KEY SHARE 대기가 생기지 않음).

**재전송.** 12는 등록 접수라 성공 뒤 같은 R 재전송은 접수의 등록 검사에서 ACCESS_DENIED다(07 2장 3 "회원 변경의 UNKNOWN은 현재 권한이 확인될 때만 같은 R 재전송, 아니면 X8"). 요청 키 잠금에서 기다리던 동시 재전송은 저장된 OK를 받는다. 38은 관리 권한이 남아 같은 R이 저장된 M을 받는다.

**이번에 만들지 않은 것.** 24 발송 중단 `private.skip_disconnected_push`(07 8장 I4, 06 5절)는 24(`push_outbox`)가 아직 없어 만들지 않았다. 24를 만드는 단계가 `core.disconnect`의 해제 분기에 잇는다. 해제 중 일반 알림 숨김·재승인 뒤 복원은 알림 조회(28~30)가 없어 다음 단계다(새 일반 알림은 V5 `core.notify`가 비활성 M에 만들지 않음). 11의 refundUses는 `gym_booking_read`가 회수되지 않은 14만 읽으므로, 회수(46)를 만드는 단계에서 회수된 횟수권의 복구도 셈에 넣는다. 탈퇴 34는 07 I4와 달리 `core.disconnect`를 부르지 않고 V4·V6의 `request_withdrawal`이 08 withdrawn 전환과 `private.close_withdrawn_bookings`를 직접 부른다(같은 공용 정리).

## V9 `V9__calendar_roster_member_command_results.sql` (15·X5·X6·X8, 2026-12-21)

옛 파일: `supabase/migrations/20261218091417_b1_calendar_roster.sql`(이하 B1), `20261218062941_journey9_pass_booking_prep.sql`(이하 J9), `20261217061740_journey2_common_contract.sql`(이하 J2), `20261217192503_journey7_command_recovery.sql`(이하 J7). 옛 함수는 `*_from_session`(인자 S)·`api.*` 래퍼·봉투 반환이었고, 새 함수는 V4·V5처럼 `private.*(p_now,…)`가 SQLSTATE로 거절하고 snake_case jsonb를 돌려준다(Spring이 camelCase로). V1~V8은 고치지 않았다. 줄 범위는 V5·V6처럼 절 머리 구분선부터 센다.

| 객체·문장 | 옛 위치 | 새 위치(V9 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인, SET 켜기·끄기 | F0 32-37, 441-442 | 36-45, 64-69, 444-449 | 고침 | 대상 역할 5개(`gym_deploy`·`gym_actor_check`·`gym_admin_read`·`gym_booking_read`·`gym_result_read`) |
| 역할 `gym_result_read` 생성·속성 확인, PUBLIC EXECUTE 기본값 회수 | J2 21(X8 소유 `gym_member_read`) | 47-62, 71 | 새로 만듦 | 옛 X8은 `gym_member_read`(회원 결과만)가 소유했다. 회원·관리자 양쪽의 25를 현재 주체로 좁혀 읽는 전용 역할을 새로 두었다(접수 소유자는 06 "검사와 26 추가만") |
| `gym_admin_read` 열 권한·정책(08·01·09·13·14·15·16·19·17) | B1 1-52(`gym_roster_read`), J9 20-37·347·396(`gym_pass_admin`) | 73-123 | 고침 | 옛 명단·관리 권 전용 역할 둘을 V4 관리자 조회 소유자 `gym_admin_read` 하나로 합쳤다. 정책은 `is_session_admin(C)` 대신 본인 계정의 미회수 04 센터(V4 4-5 방식). 01은 해당 센터 active M의 회원만 더함 |
| `gym_result_read` 열 권한·정책(01·04·25) | J2 221–223 및 `20261217072838_journey2_member_row_policies.sql` 91–92 | 125-136 | 고침 | 25 정책은 회원 본인 N 또는 본인 계정의 미회수 A의 행만 |
| 도우미 EXECUTE, CREATE 임시 부여·회수 | B1 23-32·113, J9 30-37 | 138-153, 439-442 | 고침 | `command_arguments`(invoker라 `json_integer`·`utc_text`도)·해시·`resolve_result`·`check_actor`·`command_center`를 `gym_result_read`에, `utc_text`를 `gym_admin_read`에 |
| 15 `private.get_calendar(t,C,from,until)` | B1 56-81 | 155-195 | 고침 | 소유 `gym_booking_read`(옛 `gym_calendar_read` 합침), EXECUTE `gym_app`. 대상은 V5 16과 같음(본인 confirmed·t < 취소 마감 waiting, 한국 자정 범위). 표시는 `coalesce(attendance,status)` 대신 confirmed의 출석 또는 'confirmed', waiting은 'waiting'으로 같은 결과. 네 가지면 waiting 제외. 옛 범위 상한 검사(9999 배타)는 두지 않았다. date 형식이 막는다고 적었으나 Spring ISO 날짜 변환과 PostgreSQL date 모두 `+10000-01-01`을 받아 V10 11절에서 07 1장 d의 표현 범위(0001-01-01 ~ 9999-12-31) 검사를 더함(V9 경미 지적 9). `pass_entries` EXECUTE를 `gym_admin_read`에 줌 |
| X6 `private.get_class_roster(t,C,L)` | B1 85-109 | 197-233, 294-298 | 고침 | 소유 `gym_admin_read`(옛 `gym_roster_read`), 결과에 `class_id`·`class_type_id`·시각·`confirmed`(B 순)·`waiting`(t < 취소 마감, waitNo 순). waitNo는 07 long 문자열(옛과 같음) |
| X5 `private.get_center_member(t,C,M)` | J9 646-719 | 234-298 | 고침 | 소유 `gym_admin_read`(옛 `gym_pass_admin`). active는 01, 끊김·탈퇴는 최신 09 사본. 권은 회수 포함 P 순(PassBase·`revoked_at`·`history`는 V5 `pass_entries`), 예약은 모든 상태 시작·B 순, `today` |
| X8 `private.get_command_result(t,주체 종류,동작,R,C,input)` | J2 497-540, J7 1233-1314 | 300-437 | 고침 | 소유 `gym_result_read`. 접수(26)·PENDING·X7 분기 없음(한 거래 실행). 해시는 실행 통로 동작이면 run_command와 같은 `{center_id}‖command_arguments`, 10은 순열 그대로, 32는 검증한 현재 S 포함. 현재 접근 범위는 사용자 결정 2026-12-21(아래). 03·34는 대상 아님(GA002), 토큰 대상과 동작의 주체 종류가 다르면 GA004 |

**X8의 현재 접근 범위(사용자 결정 2026-12-21).** 06~08은 가입 완료 회원이면 되고 원 C가 필수다. 22~25는 C 없이 `command_center`로 L·B의 센터를 찾아 현재 등록을 요구한다(해제·탈퇴 뒤 GA004). 관리자 동작은 그 C의 현재 유효 A이고 키의 주체는 현재 A다(재부여 뒤 같은 R은 다른 키라 UNKNOWN, 07 2장 "관리자 UNKNOWN은 재전송 금지"). 12만 예외로 본인 키의 결과가 있으면 현재 등록이 없어도 DONE `{}`이고, 결과가 없을 때만 그 C의 등록을 요구한다(없으면 GA004). 옛 J7의 "등록부 판정 뒤 조회"와 달리 12 성공을 X8로 확정할 수 있다.

**조회 스냅샷.** 세 조회와 X8은 STABLE 정의자 함수라 권한 판정과 결과를 같은 스냅샷에서 읽는다(05 2장 "조회는 한 읽기 문장 안에서"). X8은 처리 중인 변경의 결과를 보지 못하므로 그동안은 UNKNOWN이고(N7), 변경이 커밋된 뒤 DONE이다.

**이번에 만들지 않은 것.** 출석 기록(50 set_attendance)이 없어 달력의 present·absent와 명단의 출석은 시험에서 표에 직접 넣어 확인했다. 지난 확정에 쓴 회수권 이름 전용 R(06 14~16 행)과 회수(46)는 다음 단계다(X5는 회수 상태를 `revoked_at`으로 이미 보여 준다). 관리자 대리 예약·취소에서 명단·회원 상세로 대기 권을 고르는 흐름(05 4장 admin_book)은 대리 단계다.

## V10 `V10__holds_pass_changes_admin_proxy.sql` (홀딩 19~21·수강권 변경 46~49·관리자 대리 50~52, 2026-12-21)

옛 파일: `supabase/migrations/20261218071950_journey10_booking_promotion.sql`(이하 J10), `20261218062941_journey9_pass_booking_prep.sql`(이하 J9, `gym_past_pass` 역할·정책만). 옛 이관에는 홀딩 쓰기·회수·종료일 변경·횟수 조정·관리자 대리 함수가 없다(옛 줄 기준 커밋의 `supabase/migrations/`에 create_hold·cancel_hold·end_hold·revoke_pass·change_pass_end·adjust_uses·admin_cancel_hold·admin_book·admin_cancel_booking·admin_cancel_wait·past_pass_name 정의 없음). 원장 일반형만 J10에 있다. V5·V8·V9의 함수는 같은 서명의 CREATE OR REPLACE로 다시 정의했다(소유자·EXECUTE 유지). V1~V9는 고치지 않았다. 줄 범위는 V5·V6처럼 절 머리 구분선부터 센다.

| 객체·문장 | 옛 위치 | 새 위치(V10 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정 확인, SET 켜기·끄기 | F0 32-37, 441-442 | 72-81, 100-105, 1787-1792 | 고침 | 대상 역할 8개(`gym_deploy`·`gym_actor_check`·`gym_notify`·`gym_command_accept`·`gym_command_exec`·`gym_booking_read`·`gym_result_read`·`gym_past_pass`) |
| 역할 `gym_past_pass` 생성·속성 확인, PUBLIC EXECUTE 기본값 회수 | J9 6-25(V5에서 `gym_booking_read`로 합쳤던 전환 전 역할) | 83-98, 107 | 고침 | `gym_booking_read`는 미회수 14만 읽으므로 회수권 이름 전용 소유자를 다시 둠(06 내부 함수 표 past_pass_name) |
| `gym_actor_check` 14·16 읽기와 정책 `passes_actor_check_select`·`pass_holds_actor_check_select` | 없음 | 109-121 | 새로 만듦 | 19~21의 C 찾기. 주체 본인 active M의 14(회수 포함)·그 16만 |
| `gym_command_exec` 14·16·17·18·19 열 권한, 정책 `pass_holds_exec_insert`·`pass_holds_exec_update`·`bookings_exec_admin_insert`·`booking_events_exec_admin_insert` | J10 345(16 SELECT만) | 122-163 | 새로 만듦 | 모두 같은 거래 26 행의 C·동작·주체·인자로 좁힘. 16 INSERT는 create_hold 주체 본인 active M의 권, UPDATE는 미취소·미종료 행을 20·21·49·46·47에서만, 17 INSERT는 admin_book 인자 M이 active인 confirmed/admin, 18은 50~52 주체 A만 |
| `gym_notify` 정책 `notifications_notify_insert_pass_changed` | 없음 | 164-167 | 새로 만듦 | kind=pass_changed이고 같은 거래 26 행의 C만 |
| `gym_past_pass` 열 권한·정책(01·08·17·13·14), `request_actor` EXECUTE | J9 30-32·36, 339, 359-361, 370-379 | 168-186 | 고침 | 옛 정책은 `check_actor(U,S,…)` 호출로 등록을 판정했다. 새 정책은 본인 계정 01 → 본인 active 08 → 그 M의 confirmed 17 → 그 13과 회수된 14(id·name·revoked_at)의 관계로만 좁히고, 노출·시작 검사는 `past_pass_name`이 한다. `check_actor` EXECUTE 없음. 쓰기 없음 |
| CREATE 임시 부여·회수 | F0 372 | 188-191, 1779-1785 | 고침 | private: `gym_actor_check`·`gym_command_accept`·`gym_command_exec`·`gym_booking_read`·`gym_result_read`·`gym_past_pass`, core: `gym_notify`·`gym_command_exec` |
| `private.command_arguments` | V8 119-291 | 193-449 | 고침 | 19~21·46~52 인자 정규화. 날짜 `^\d{4}-\d{2}-\d{2}$`와 date 변환, 19 시작 ≤ 신청 종료, 48 delta 0 아님·note 공백 아님, 51 note 공백은 null |
| `private.command_center` | V5 5절 | 451-472 | 고침 | create_hold는 14, cancel_hold·end_hold는 16의 C(정책상 본인 active M의 행만이라 타인·없는 대상은 NULL → 접수 GA004) |
| `core.notify_pass_changed(C,N,19 항목,P,본문)` | 없음 | 474-522 | 새로 만듦 | 소유 `gym_notify` 정의자, EXECUTE `gym_command_exec`만. 사건 키 `pass_changed:`19 항목 id, 항목 종류(adjust·change_end·revoke·hold_cancel)·권·수신 M 대조, 비활성 M이면 만들지 않음. 제목 "수강권 변경", 본문은 V39부터 확정 문장 |
| `core.reject` | V5 8-1 | 529-547 | 고침 | GA022 HOLD_CONFLICT·GA023 HOLD_LIMIT_EXCEEDED 추가 |
| `core.apply_ledger` 9인자 일반형 | J10 174-309 | 548-678 | 고침 | 홀딩·회수·종료일·조정 종류의 증감·전후 종료일 규칙 검사, hold_id·old_end·new_end·note 기록, 원장 합 검산 |
| `core.apply_ledger` 7인자 | V5 8-2 | 679-691 | 고침 | 일반형으로 넘김(issue·debit·refund·cancel_use만) |
| `core.record_booking_event` 6인자(A·note) | 없음 | 692-709 | 새로 만듦 | 관리자 사건 |
| `core.check_booking` | V5 8-8 | 710-801 | 고침 | admin 모드(오픈·마감·정원 면제, 지난 수업은 당시 기간·홀딩만, 회수는 PASS_REVOKED) |
| `core.close_pass_bookings`·`core.close_pass_holds` | 없음 | 802-926 | 새로 만듦 | 05 6장 "일괄 정리와 승격"(대기 먼저 끝냄 → 확정 취소·원래 P 복구 → 승격)과 05 7장 홀딩 정리(예정 전액 취소, 진행은 오늘 끝나는 effective_end = D 건까지 D로 조기 종료, 원장 전후 종료일 같음). close_pass_bookings 결과에 유지 예약(수업 종료 전 확정)·유지 대기 건수 |
| `core.pass_change_body`·`core.send_pass_changed` | 없음 | 927-961 | 새로 만듦 | 대표 pass_changed 한 건의 본문과 발송. 본문은 예약 취소·복구 횟수·대기 종료와 유지 예약·유지 대기를 구분(07 7장) |
| `core.member_pass`·`core.bookings_after`·`core.create_hold`·`core.change_own_hold` | 없음 | 962-1075 | 새로 만듦 | 19~21. 회원 01 → 센터 05 → 14 잠금, 16은 FOR UPDATE 없이 센터 잠금 아래 다시 읽음(닫힌 행이 UPDATE 정책에 걸려 안 보이지 않게) |
| `core.admin_pass`·`core.revoke_pass`·`core.change_pass_end`·`core.adjust_uses`·`core.admin_cancel_hold` | 없음 | 1076-1227 | 새로 만듦 | 46~49. 회수권의 47·48은 PASS_REVOKED, 49는 STATE_CHANGED(사용자 결정 2026-12-21). 47 같은 날짜는 pass_changed 없음 |
| `core.admin_book`·`core.admin_cancel` | 없음 | 1228-1348 | 새로 만듦 | 50~52. 유효 대기는 같은 B를 confirmed/admin으로 바꾸고 P 교체(18 promote admin), 알림은 booked 한 건. 51은 수업 종료부터 사유 필수. 새 core 함수 PUBLIC EXECUTE 회수 |
| `private.run_command` | V8 485-555 | 1349-1439 | 고침 | 19~21·46~52 분기 |
| `private.accept_command` | V8 557-615 | 1441-1500 | 고침 | 19~21은 registered(C는 command_center), 46~52는 admin |
| `private.get_command_result`(X8) | V9 300-437 | 1502-1640 | 고침 | 19~21(등록, `{hold_id}`)·46~48(`{pass_id}`)·49(`{hold_id}`)·50~52(`{booking_id}`) |
| `private.past_pass_name(t,B)` | 없음 | 1642-1658 | 새로 만듦 | 소유 `gym_past_pass` 정의자 STABLE, EXECUTE `gym_booking_read`만. 본인 확정·노출·시작한 B가 쓴 회수권 이름만 |
| `private.get_class_options`·`private.list_my_bookings`·`private.get_calendar` | V5 11-5·11-6, V9 155-195 | 1660-1778 | 고침 | 14 지난 상세 usedPassName에 회수권 이름 연결, 15·16 범위가 0001-01-01 ~ 9999-12-31 밖이면 GA002 |

**잠금과 RLS.** 회원 홀딩은 회원 01 → 센터 05 → 14 순, 관리자 변경은 센터 05 → 14 순이다(05 2장). 16·17은 센터 잠금 아래에서 FOR UPDATE 없이 다시 읽는다. `SELECT … FOR UPDATE`는 UPDATE 정책의 USING도 적용해 이미 닫힌 행을 숨기므로, 잠금 읽기를 쓰면 STATE_CHANGED 대신 "없음"이 되기 때문이다.

**홀딩 정리와 사용자 결정 A(2026-12-21).** 46·47의 진행 중 홀딩 정리는 05 7장 3·4대로 effective_end ≥ D인 미취소·미종료 건(오늘 끝나는 건 포함)을 D까지 조기 종료한다(V10 검증 지적 B1로 처음의 "effective_end > D만"을 고쳤다. 그래서 정리된 홀딩의 49·21은 STATE_CHANGED이고, 47로 오늘까지 줄인 뒤 49가 500이 되던 경로가 없다). 49는 대상 홀딩의 권이 회수권이면 잠금 뒤 STATE_CHANGED로 막는다. 사용자 결정 A(2026-12-21)에 따라 47의 같은 종료일 요청은 성공하고 change_end(전후 같음)만 기록하며 pass_changed는 보내지 않는다(05 7장·07 47 행·7절). 50의 미노출 회차는 ACCESS_DENIED다. 해제·탈퇴 회원의 권도 관리자 46~49는 처리하고 알림만 만들지 않는다.

**이월 해결(V11).** X8의 22·24는 현재 권한으로 볼 수 없는 회차와 없는 회차를 모두 ACCESS_DENIED로 처리한다. 과거 성공 키도 같다. 노출 회차의 DONE·UNKNOWN과 23·25 등 다른 동작은 유지한다.

**V10에서 만들지 않은 것.** 53 set_attendance, 24 발송 대기·22 설정, 알림 조회 28~30, pass_changed 확정 문구, @Scheduled 작업. 11 preview_disconnect의 refundUses는 46이 시작 전 확정을 모두 정리해 회수권 건이 cancel 범위에 남지 않으므로 바꾸지 않았다.

## V11 `V11__hide_unavailable_class_results.sql` (X8 22·24 회차 노출 검사, 2026-12-21)

| 객체·문장 | 옛 위치 | 새 위치(V11 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정·SET·CREATE 임시 부여와 회수 | F0 32-37, 441-442 | 1-18, 173-180 | 고침 | 배포와 소유자 전환은 이관 안에서만 |
| 13 is_visible SELECT, `private.visible_class_center` | 없음 | 19-30 | 새로 만듦 | `gym_actor_check` 소유. 현재 active 센터의 노출 회차만 C를 주며 `gym_result_read`만 실행 |
| `private.get_command_result` | V10 1507-1639 | 32-171 | 고침 | 22·24는 해시·결과 조회 전 존재와 노출을 같이 확인한다. 나머지 동작과 요청 키 판정 유지 |

## V12 `V12__scheduled_center_jobs.sql` (S2 센터 작업, 2026-12-21)

| 객체·문장 | 옛 위치 | 새 위치(V12 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정, `gym_job_scan`, SET·CREATE·기본 권한 | F0 32-37, 441-442 | 1-37, 360-368 | 고침 | 선별 전용 NOLOGIN 역할과 기존 접수·실행·조합·알림 소유자 사용 |
| `private.require_job_context`·`private.shedlock` | 없음 | 39-72 | 새로 만듦 | 사용자 문맥·인계 거절, 고정 7개 작업의 JDBC 잠금 표와 FORCE RLS. 공통 로그인 권한은 [README](../README.md) 참조 |
| 선별·알림 열 권한과 정책, 26 접수 정책 | 없음 | 74-109 | 새로 만듦 | 후보만 선별. system 3개 동작·빈 인자, 현재 거래의 26에 맞는 17 표식 변경과 21 생성 |
| `private.due_centers` | 없음 | 111-133 | 새로 만듦 | 발견 시각과 작업별로 C만 반환 |
| `core.remind_classes`·`core.remind_passes` | 없음 | 135-173, 174-212 | 새로 만듦 | `gym_notify` 소유. 17 표식과 21을 함께 기록하고 실제 저장 시각도 검사. 권·종료일당 한 번 |
| `private.run_command` 두 형식 | V10 1352-1438 | 214-324 | 고침 | Q와 system 여부 대조 후 센터 잠금. V5 1280-1303 `core.expire_waits` 재사용 또는 두 예고 실행. 사용자 경로·반환값 유지 |
| `private.accept_system`·`private.call_system_command` | 없음 | 326-343, 345-358 | 새로 만듦 | 동작·시각·센터 검증, 26 한 거래 인계와 소비. 사용자 요청 결과 25 없음 |

## V13 `V13__scheduled_pruning_and_incomplete_accounts.sql` (S3 보관 정리·S5 미완료 가입, 2026-12-21)

| 객체·문장 | 옛 위치 | 새 위치(V13 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정, 역할·SET·CREATE·기본 권한 | F0 32-37, 441-442 | 1-43, 329-337 | 고침 | 알림·결과·인증·미완료 소유자 분리, 공통 작업 문맥 검사 |
| 25 원 세션 사본·이관·인덱스와 정책 | 없음 | 45-71 | 새로 만듦 | 기기 등록 결과에 원 S 사본. 이전 결과는 23과 대조해 복사하고 임시 정책 제거 |
| 정리 열 권한과 RLS | 없음 | 73-138 | 새로 만듦 | 21·25 생성 30일, 32·33 만료, 34·35 발송·실패 7일, 미완료 31의 1시간 초과와 완료·관리자 제외 |
| `private.register_device` | V4 1837-1913 | 140-220 | 고침 | 새 결과에 검증한 원 S 기록. 기존 해시·교체 순서 유지 |
| `private.prune_notifications` | 없음 | 222-239 | 새로 만듦 | 기한 지난 21만 삭제하고 17 표식 유지 |
| `private.prune_command_results` | `20261217192503_journey7_command_recovery.sql` 1163-1187, `20261218043931_journey7_recovery_guards.sql` 197-225 | 241-264 | 고침 | 요청 키 잠금 경합은 보류. 기기 등록은 원 S 소멸, 불명은 회원의 모든 세션 소멸 후 정리 |
| `private.prune_auth` | 없음 | 266-294 | 새로 만듦 | 32 삭제 시 23 등 연쇄 삭제. 탈퇴 회원의 번호 평문도 같은 기한 적용 |
| `private.incomplete_accounts`·`private.cleanup_incomplete` | 없음 | 296-327 | 새로 만듦 | 후보 U별 계정 잠금 후 마지막 발송·로그인, 계정 종류, 회원·관리자 매핑 재검사 |

## V14 `V14__member_pass_period.sql` (회원 수강권 표시와 사용 시점, 2026-12-21)

| 객체·문장 | 옛 위치 | 새 위치(V14 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정·SET·CREATE 임시 부여와 회수 | F0 32-37, 441-442 | 1-19, 262-269 | 고침 | 기존 함수 소유자와 실행권 유지 |
| `core.check_booking` | V10 712-800 | 21-115 | 고침 | 22·24·50과 승격은 시작일 도래와 수업일 범위를 함께 검사. 지난 수업 대리 예외 유지 |
| `private.class_card` | V5 1717-1806 | 117-207 | 고침 | 13·14에서 시작 전과 0회는 보이되 선택 불가. 소진 후 경과일 제한 제거 |
| `private.list_passes` | V5 1905-1955 | 209-260 | 고침 | 미회수권은 시작 전부터 종료일까지 표시. 종료 다음 날부터 숨기며 이력·홀딩 관리는 유지 |

## V15 `V15__profile_notifications_versions.sql` (04·28·X1·O4 및 X8, 2026-12-21)

| 객체·문장 | 옛 위치 | 새 위치(V15 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정·소유자·일시 권한 | F0, J2, J8 | 1–42, 144–146, 394–402 | 고침 | 배포 거래에만 SET과 private CREATE를 부여한다. 역할별 권한은 아래 표와 같다 |
| 01·25 본인 RLS와 04 입력 | J2 214–220, 245–249, 289–328, 547–622 및 `20261217072838_journey2_member_row_policies.sql` 84–90, 94 | 44–88, 206–247 | 고침 | 01·25 본인 조건은 거래의 U와 N을 사용하고 진입 함수에서 V4 세션을 재검사한다. 04·X8 공통으로 이름 양끝 유니코드 공백을 제거한 뒤 V3 정규화를 적용한다. R·회원 잠금, 프로필 교체와 성공 참조 N을 한 거래로 처리한다 |
| 28 알림 조회 | `20261217072838_journey2_member_row_policies.sql` 62–77, J4 505–518, J8 40–43, 336–364 | 90–118, 177–204 | 고침 | J2 본인 세션·J4 등록 검사와 J8의 21 정책을 `can_read_notification`과 V4 `check_actor`로 구현했다. RLS는 유효 세션의 본인 30일 미만 전역 예외와 active 센터 일반 건만 허용한다. 조회 함수는 Spring t를 RLS와 공유하고 일반 건을 선택한 센터로 좁힌다 |
| 28 앱 버전 표, O4 | J2 162–204, 669–701 | 120–142, 148–175 | 고침 | 공개 SELECT는 gym_app의 네 열만, 쓰기는 운영 역할이 함수를 호출한다. 공통 시각은 공개하지 않는다 |
| X8 | V11 get_command_result | 249–392 | 고침 | 04에 프로필 정규화·해시와 N 참조를 추가한다. V11의 미노출 회차 거절 유지 |

V15에서 `gym_member_write`·`gym_inbox_read`·`gym_release_publish`·`gym_op_release`를 NOLOGIN·NOINHERIT·NOBYPASSRLS로 만들었다. 모든 새 역할은 private USAGE만 공통으로 받는다. 함수 소유자 세 역할의 기본 PUBLIC EXECUTE와 새 함수의 PUBLIC EXECUTE를 회수한다. 이관 거래에서만 배포 계정에 `gym_deploy`·`gym_actor_check`·`gym_result_read`와 세 소유자 SET을 허용한다(INHERIT FALSE). 세 소유자와 `gym_result_read`의 private CREATE도 같은 거래에서 회수한다.

| 역할 | V15에서 갖는 권한과 정책 |
|---|---|
| `gym_app` | `private.update_profile`·`private.list_notifications` EXECUTE 추가. `api.app_versions`의 platform·minimum_build·latest_build·store_url만 SELECT. `app_versions_public_select`는 ios·android만 허용한다. 공통 시각과 O4 접근 금지 |
| `gym_deploy` | `api.app_versions` 소유(ENABLE·FORCE RLS, PUBLIC 권한 없음, `set_row_timestamps` 트리거). INVOKER `private.profile_input`·`private.can_read_notification` 소유. `profile_input`·`normalize_signup_input` EXECUTE는 `gym_member_write`·`gym_result_read`에, `can_read_notification` EXECUTE는 `gym_inbox_read`에만 부여 |
| `gym_result_read` | X8 `get_command_result` 교체. `profile_input`으로 04와 같은 정규화·해시를 적용한다. 기존 진입 권한과 표 정책 유지 |
| `gym_member_write`·`gym_inbox_read` | app USAGE, `check_actor` EXECUTE. `request_actor` EXECUTE와 01 id·auth_user_id SELECT(`members_profile_read`, 본인)는 `gym_member_write`만 받는다 |
| `gym_member_write` | DEFINER `update_profile` 소유. `lock_namespace`·`request_lock_key`·`lock_request_key`·`command_input_hash`·`resolve_result` EXECUTE. 01 name·birth_date·gender UPDATE(`members_profile_update`, 본인). 25 actor_kind·actor_id·operation·request_id·input_hash·result_code·result_ref SELECT·INSERT(`command_results_profile_read`·`command_results_profile_insert`, 본인 member의 update_profile, INSERT는 OK와 본인 N 참조만) |
| `gym_inbox_read` | DEFINER `list_notifications` 소유. 21 id·member_id·center_id·kind·title·body·registration_result·class_id·class_date·pass_id·announcement_id·created_at·read_at SELECT. `notifications_inbox_read`는 `can_read_notification`과 검사 전용 DEFINER `check_actor`로 유효 세션·본인·30일 미만을 확인한다. 일반 건은 해당 센터 active까지 요구하며 registration·disconnected는 등록 조건만 면제한다. 01·08·31·32 직접 권한 없음 |
| `gym_release_publish` | api USAGE, DEFINER `release_version` 소유. 28 공개 네 열 SELECT·INSERT와 platform 외 세 열 UPDATE(`app_versions_release_select`·`app_versions_release_insert`·`app_versions_release_update`, 전체 행). 역행은 함수에서 거절 |
| `gym_op_release` | O4 운영 실행 역할. `private.release_version` EXECUTE만 추가. 표 권한 없음 |

## V16 `V16__phone_status.sql` (01 공개 조회와 독립 제한, 2026-12-21)

| 객체·문장 | 옛 위치 | 새 위치(V16 줄) | 상태 | 차이 |
|---|---|---|---|---|
| 실행 계정·역할·임시 권한과 회수 | F0, J2 | 1–23, 146–152 | 고침 | 배포 거래에서만 SET·private CREATE를 허용한다 |
| `lock_namespace`와 36, 01 번호 읽기 | V3 202–207, J2 243–244 | 25–57 | 추가 | 72008과 36의 권한·정책, 집계·정리 시각 인덱스, 01 phone 열 조회 권한 |
| `private.is_registered` | J2 455–475 | 59–109 | 고침 | 01.phone 존재 판정 전 독립된 번호·IP·전체 창과 일일 상한을 검사한다. 429는 집계하지 않는다 |
| `private.prune_auth` | V13 266–294 | 111–144 | 고침 | 32~35 정리 후 조회와 같은 잠금(72008, 0)을 잡고 36의 24시간 경과분을 삭제한다 |

V16은 조회 집계와 OTP를 분리한다. 배포 거래에서만 배포 계정에 `gym_deploy`·`gym_registered_lookup`·`gym_auth_prune` SET을 허용한다(INHERIT FALSE). 두 함수 소유자의 private CREATE는 같은 거래에서 회수한다. 새 소유자의 기본 PUBLIC EXECUTE와 새 함수의 PUBLIC EXECUTE도 회수한다.

| 역할 | V16에서 갖는 권한과 정책 |
|---|---|
| `gym_app` | `private.is_registered` EXECUTE만 추가. 36의 직접 권한 없음 |
| `gym_deploy` | `private.phone_status_lookups`(36) 소유. ENABLE·FORCE RLS, PUBLIC 권한 없음. 기존 `lock_namespace`에 phone_status=72008 추가 |
| `gym_registered_lookup` | NOLOGIN·NOINHERIT·NOBYPASSRLS, private·app USAGE. DEFINER `is_registered` 소유, `lock_namespace` EXECUTE. 01 phone만 SELECT(`members_registered_lookup_select`, 전체). 36 phone_hash·client_ip_hash·checked_at만 SELECT·INSERT(`phone_status_lookup_read`·`phone_status_lookup_insert`, 전체) |
| `gym_auth_prune` | 기존 DEFINER `prune_auth` 교체, `gym_app` EXECUTE 유지. `lock_namespace` EXECUTE로 36 삭제 직전 조회와 같은 거래 잠금(72008, 0)을 잡는다. 36 checked_at만 SELECT와 행 DELETE(`phone_status_prune_read`·`phone_status_prune_delete`, DB 문장 시각에서 24시간 경과). 두 해시 열 읽기 불가 |

## V17·V18 관리자 인증 (2026-12-22)

| 객체 | 기존 위치 | 새 위치 | 변경 |
|---|---|---|---|
| 계정·소속·실행 권한 | V2 31·32·35, V4 04, V16 lock_namespace | [V17](../src/main/resources/db/migration/V17__admin_accounts.sql) | 37·38, 전용 역할, 단일 소속·센터당 최고 관리자 하나. 기존 미분류 데이터는 유지하고 임의의 권한을 부여하지 않는다 |
| 주체·발급 | V4 grant_admin·check_actor | V17 | O3와 업무·조회 RLS에 새 경계 적용. 최초 앱 관리자 CLI 및 센터별 발급·초기화 내부 함수 |
| 인증·본인 조회 | V2 회원 로그인·세션·회전 | [V18](../src/main/resources/db/migration/V18__admin_web_sessions.sql) | 회원 경로 분리, 관리자 로그인·갱신·제한 세션·잠금·본인 확인 및 소속 |
| 후속 | 관리자 웹 요청 | V19 및 순서 6 후속 | 당시에는 계정 관리부터 반영하고 센터 개설·수정, 지원 연결, 나머지 업무와 전체 Y9를 후속으로 뒀다. 지원 연결 계획은 이후 폐기하고 [앱 관리자의 직접 센터 선택과 업무 조회·변경](../../docs/backend/07-api-specification.md#app-admin)을 V20 이후 목표로 정했다 |

### V17·V18 관리자 인증 권한

기존 `gym_app` 공통 로그인·Flyway 배포 계정 분리를 유지한다. 배포 시 `gym_deploy`·`gym_auth`·`gym_admin_grant`·`gym_actor_check` 중 해당 이관에서 필요한 역할에만 SET을 임시 허용하고 같은 거래에서 SET과 private CREATE를 회수한다. 새 운영 역할 및 함수 소유자는 NOLOGIN·NOINHERIT·NOBYPASSRLS다. 새 함수는 빈 search_path로 실행하고 PUBLIC EXECUTE를 주지 않는다.

| 역할 | 변경 권한과 정책 |
|---|---|
| `gym_deploy` | private 37 `app_admins`·38 `admin_memberships` 소유, ENABLE·FORCE RLS. 31 임시값 해시·기한·사용 시각, 32 initial_only, 35 login_id와 admin_login 추가. 잠금 72009 아이디·72010 관리자 IP·72011 최초 생성/단독 복구 |
| `gym_app` | 추가 EXECUTE는 `private.admin_begin`·`admin_fail`·`admin_finish`·`admin_touch`·`admin_rotate`·`admin_password_state`·`admin_password`·`admin_logout`·`admin_identity`·`admin_centers` 10개뿐이다. 31~38 표 권한과 초기 발급·재발급·비활성화 실행권 없음 |
| `gym_op_bootstrap` | private USAGE와 `bootstrap_app_admin` EXECUTE만. 별도 운영 접속 계정에서 SET LOCAL ROLE. HTTP·예약 작업·표 직접 권한 없음 |
| `gym_auth` | 위 11개 DEFINER 소유, 회원 전용 `auth_current_session`·`auth_rotate_refresh` 교체. 31 관리자 INSERT(login_id·해시·시각)·UPDATE(해시·시각), 32 admin_web INSERT(initial_only 포함), 35 login_id INSERT. 기존 SELECT와 32·33·35의 회전·폐기·예약 정책 유지. 37 SELECT·INSERT(계정·부여), 38 SELECT·INSERT(계정·센터·역할)·UPDATE(코치 active만). 04 본인 미회수 id·center_id·auth_user_id·revoked_at, 해당 05 id·name SELECT. `grant_admin` EXECUTE 추가. `new_admin_account`·`check_issuer`·`issue_center_admin`·`reset_center_admin`·`admin_enabled`·`admin_live`·`admin_actor`·`admin_retry`는 내부 invoker |
| `gym_admin_grant` | 38 활성 소속의 account_id·center_id·active SELECT. O3 부여도 해당 U의 단일 C만 허용. `gym_op_admin`의 부여·회수 EXECUTE는 유지 |
| `gym_actor_check`·`gym_admin_read`·`gym_link_read`·`gym_result_read` | `gym_auth` 소유 DEFINER `admin_head` EXECUTE. `check_actor`의 관리자 분기와 조회 역할 3개의 04 제한 정책에서 활성 최고 관리자·같은 C·일반 세션을 강제한다. 04 유효 A를 별도로 확인한다. V17~19에서는 코치·앱 관리자·미분류가 기존 업무와 관리자 X8에 접근할 수 없다. V20부터 코치의 업무별 권한은 아래 V20 표를 따른다 |

## V19 센터 직원 계정 (2026-12-22)

[V19](../src/main/resources/db/migration/V19__staff_accounts.sql)는 37의 자격 ID, 38의 권한·버전, 25의 앱 관리자 주체와 39의 계정 변경 성공 이력을 추가한다. [13개 HTTP 경로와 Y3·X8](../../docs/backend/07-api-specification.md#staff-accounts)은 V17 내부 발급·초기화, V18 본인 인증을 사용한다. 기존 회원과 미분류 행을 유지하며 기존 관리자의 역할을 추정하거나 옮기지 않는다.

### V19 센터 직원 계정 권한

V17의 발급·초기화 내부 함수는 V19의 변경 함수에서만 호출한다. `gym_app`은 여전히 내부 함수를 직접 실행할 수 없다. 새 역할은 없다. `gym_deploy`·`gym_auth`의 배포용 SET과 `gym_auth`의 private CREATE, 트리거 설치에 쓰는 `gym_deploy`의 함수 실행권은 같은 거래에서 회수한다. 모든 함수의 search_path는 비어 있고 PUBLIC EXECUTE는 없다.

| 역할 | 추가 권한과 정책 |
|---|---|
| `gym_app` | private의 `staff_read`·`staff_command`·`staff_result` EXECUTE만 추가한다. Y3 `admin_centers`는 반환 형식을 교체하고 다시 EXECUTE를 준다. 04·05·25·31~39 표와 열에 직접 권한이 없다 |
| `gym_deploy` | 37 자격 ID, 38 권한·버전, 25 주체 종류를 추가한다. 39 `private.staff_events` 소유, ENABLE·FORCE RLS. `staff_permissions`·`valid_staff_permissions`는 내부 invoker |
| `gym_auth` | 위 진입점과 `rotate_app_qualification` 트리거 함수의 DEFINER 소유자다. 37 회수 시 기존 32 삭제, 재부여 시 자격 ID 교체. 기존 37·38 SELECT, 38 UPDATE(version·permissions) 추가, 코치와 앱 관리자의 최고 관리자 버전 변경을 구분한다. 04 미회수 대상 A 조회는 앱 관리자에게 최고 관리자, 최고 관리자에게 자기 센터 코치만 추가한다. 05 주소 SELECT와 앱 관리자 전체 센터 조회, 앱 관리자·해당 최고 관리자 잠금용 UPDATE(id)는 WITH CHECK(false)다 |
| `gym_auth` 결과와 기록 | 25의 주체 종류·ID·동작·R·입력 해시·결과 코드·참조 SELECT·INSERT는 해당 주체의 계정 관리 동작만 허용한다. 39 SELECT는 유효 A와 활성 소속 및 최고 관리자 또는 이력 권한이 필요하다. INSERT는 발생 시각·센터·처리 계정·당시 자격 또는 A·동작·대상·버전만 허용하고 주체와 대상 소속·버전을 확인한다. 25·39 UPDATE·DELETE 권한은 없다 |
| `gym_auth` 내부 호출 | `staff_permissions`·`valid_staff_permissions`·`request_lock_key`·`lock_request_key`·`command_input_hash`·`resolve_result` EXECUTE를 추가한다. `staff_actor`·`staff_result_scope`·`staff_request`는 내부 invoker다. O2·O3 운영 역할과 기존 업무 조회 역할은 그대로 둔다 |

## V20 센터 업무 권한 (2026-12-22)

[V20](../src/main/resources/db/migration/V20__staff_business_permissions.sql)은 V19의 소속·개인 권한을 [기존 업무와 X8](../../docs/backend/07-api-specification.md#staff-business)에 적용한다. V1~19 파일과 기존 결과는 유지한다.

| 기존 구현 | V20 변경 |
|---|---|
| V4 신청·승인, V9 회원·명단 | X3 신청 시각 추가, 35·X4 신청 관리 검사, X5 필드 분리와 예약 제목, X6 전용 소유자와 이름 대조 |
| V10 변경 접수·51, V12 실행, V15 X8 | 동작별 검사와 잠금 뒤 재검사, 코치 51 비교값·경고 확인값 정규화와 결과 해시. V10 최고 관리자 원 입력 보존 |
| V17~19 인증·소속·계정 | 기존 최고 관리자 경계와 계정 이력 유지. V20은 별도 업무 함수로 현재 권한 확인. 25의 신청 참조 정리는 동작까지 검사 |

### V20 센터 업무 권한

V17~19의 역할 표 중 아래 항목을 교체한다. 로그인은 단일 `gym_app`을 유지한다. X6의 서명과 EXECUTE 대상은 그대로 두고 소유자만 교체한다. Spring 접속 역할의 업무 표·내부 함수 접근은 추가하지 않는다. 강제 RLS, 빈 search_path와 PUBLIC EXECUTE 회수를 유지한다.

| 역할 | V20 권한·정책·함수 |
|---|---|
| `gym_auth` | STABLE DEFINER `business_access(t,C,op)`는 일반 세션·비활성 여부·앱 관리자 제외·소속·현재 A·업무를 대조해 허용된 A만 반환한다. `business_actor(t,C,op,args)`는 현재 U·S·A·권한을 반환하고 코치 51 대조 키를 요구한다. 두 함수 EXECUTE는 `gym_admin_read`·`gym_link_read`·`gym_roster_read`·`gym_result_read`에 부여하고, `business_actor`만 `gym_command_accept`·`gym_command_exec`에도 준다. 37~39 직접 접근을 위임하지 않는다 |
| `gym_actor_check`·`gym_auth` | `check_actor` EXECUTE는 `gym_admin_read`·`gym_link_read`에서, `admin_head` EXECUTE는 두 역할과 `gym_result_read`에서 회수한다. 기존 `check_actor`의 admin과 직원 계정 관리의 최고 관리자 판정은 그대로다 |
| `gym_admin_read` | X3·X5 소유. 본인 04는 회원 조회(신청 관리의 선행), 06·07은 신청 관리, 14·15·16·19는 수강권 조회로 제한한다. 13 class_type_id·cancel_closes_at과 17 wait_no SELECT 회수. `booking_review` EXECUTE로만 수강권 조회 없는 예약 관리자의 경고를 구한다 |
| `gym_link_read` | 35·X4 소유. 본인 04에 신청 관리 제한을 적용해 그 센터의 후보·승인만 대조한다 |
| `gym_roster_read` | 신규 NOLOGIN·NOINHERIT·NOBYPASSRLS. app·private USAGE와 `utc_text` EXECUTE. X6 `get_class_roster`와 내부 `booking_review`의 STABLE DEFINER 소유자다. 후자의 외부 EXECUTE는 `gym_admin_read`만 받는다 |
| `gym_roster_read` 열 SELECT와 RLS | 명단·예약 관리의 해당 C에서 13 id·center_id·class_type_id·starts_at·ends_at·cancel_closes_at, 17 id·center_id·center_member_id·class_id·pass_id·status·wait_no·attendance. 예약 관리만으로는 확정 건만, 명단은 대기도 허용하며 X6에서 마감 대기를 제외한다. 명단 권한으로 17 대상의 08 id·center_id·member_id·status, 활성 회원 01 id·name, 종료 회원 09 center_id·center_member_id·snapshot_no·name만 읽는다. 예약 관리가 있어야 확정 건의 14 id·center_id·center_member_id·ends_on·revoked_at을 읽는다. 17 pass_id는 대조에만 사용한다 |
| `gym_deploy` | IMMUTABLE INVOKER `business_arguments` EXECUTE는 `gym_command_accept`·`gym_result_read`, `cancel_comparison` EXECUTE는 `gym_roster_read`·`gym_command_exec`만 받는다 |
| `gym_command_accept`·`gym_command_exec` | 접수·재검사·실행·51 함수를 교체한다. 26의 해당 거래 문맥에서 원 동작·U·S·A를 확인한다. 25 SELECT는 문맥의 주체·동작·R 일치 또는 신청 참조 정리에 필요한 행으로 제한한다. UPDATE는 해당 신청 J를 가리키는 request_join·reject_join의 result_ref를 NULL로만 바꾼다 |
| `gym_result_read` | 04 center_id SELECT 추가. 본인 미회수 A에 회원 조회 또는 수업 관리가 있어야 하며 25의 관리자 행은 동작별 권한을 다시 확인한다. X8의 회원 분기와 V19 직원 경로는 유지한다 |

배포 계정의 SET은 위 9개 역할에서 이관 거래 동안만 허용하고 INHERIT FALSE를 유지한다. private CREATE는 이 중 `gym_deploy`·`gym_actor_check`를 제외한 7개 역할, core CREATE는 `gym_command_exec`에만 일시 부여한다. 이관 끝에 SET과 임시 CREATE를 회수한다.

## V21 센터 업무 처리자 (2026-12-22)

[V21](../src/main/resources/db/migration/V21__app_admin_actor.sql)은 [앱 관리자 정책 전환](../../docs/backend/05-database-functions.md#app-admin)의 첫 내부 구현이다. V1~20은 유지한다. 기존 처리자의 A와 결과·계정 버전은 바꾸지 않는다.

| 기존 구현 | V21 변경 |
|---|---|
| V17·19의 37~39 | 기존 39의 발급·초기화와 코치 변경을 당시 역할로 분류하고 새 성공에는 종류를 명시한다. 재부여 후 현재 37을 과거 행에 적용하지 않는다 |
| V4·5의 06·10·14·16~19 | 기존 직원 복합 FK와 함께 [앱 관리자 복합 FK 7곳](../../docs/backend/04-table-specification.md#app-admin)을 둔다. 이력은 업무에서 대상 ID를 정한 뒤 추가하며 같은 거래의 커밋 때 참조를 검사한다 |
| V3·4·12·19·20의 25·26과 실행 통로 | 별도 내부 접수와 기존 실행 통로에서 U·S·37·C·동작을 대조한다. R → U·S → 필요 시 N → C 잠금과 재검사, 기존 키의 자격 구분, 거절 신청 삭제 때 참조 정리를 유지한다 |
| V4·5·10·20의 업무·X4 | 승인 이력과 발급 원장, 홀딩 종료·대리 사건에서 같은 처리자를 확인한다. 39와 별도로 새 센터 업무 성공만 기록한다. 기존 이력에 없던 사유나 전후 값은 추가하지 않는다 |

### V21 앱 관리자 처리자와 센터 업무 이력

V21 시점의 기록이며 이후 변경은 아래 V22를 따른다. HTTP 77개와 일반 X8은 V20 범위다. 내부 명령은 승인·거절, 수업 종류·회차 생성, 수강권 발급, 홀딩 취소, 대리 예약·대기 취소(36·37·40·41·45·49·50·52)만 허용한다. 별도 소속이나 04를 만들지 않는다. 사유·전후 값이 필요한 변경, 출석 실행, 이력 조회 확장과 외부 API 연결은 후속이다.

| 역할 | V21 권한·정책·함수 |
|---|---|
| `gym_app`·`gym_result_read` | 로그인·풀·진입점·X8·표 권한 변경 없음. `gym_app`은 새 함수·이력을 직접 실행하거나 읽고 쓸 수 없다 |
| `gym_deploy` | `private.center_actions` 소유. ENABLE·FORCE RLS, PUBLIC 권한 없음. `center_action_add`는 같은 거래 26의 Q·C·종류·U·당시 A 또는 자격 ID·동작·시각과 요청 U·S가 일치해야 한다. 읽기·수정·삭제 정책 없음 |
| `gym_auth` | STABLE DEFINER `app_business_actor(t,C,op)` EXECUTE는 `gym_command_accept`·`gym_command_exec`, VOLATILE DEFINER `lock_app_business_actor(t)`는 `gym_command_exec`만 받는다. 39에 INSERT(actor_kind) 추가. 기존 SELECT 유지. `staff_command`의 명시적 종류를 `staff_event_add`가 발급자·대상 역할·C·버전·`staff_result_scope`와 대조한다 |
| `gym_command_accept` | DEFINER `accept_app_command(t,op,R,C,args)` 소유. EXECUTE는 `gym_command_entry`만 받는다. 기존 26 INSERT 열을 쓴다. `app_business_accept`는 일반 S·실제 U·현재 37 자격·C·허용 동작을 다시 검사한다 |
| `gym_command_entry` | DEFINER `call_app_command` 소유. 다른 역할에 EXECUTE를 부여하지 않는다. 표 권한 없이 Q만 인계한다 |
| `gym_command_exec` | 기존 DEFINER `run_command`, INVOKER `core.recheck_actor`와 업무 함수 교체. 새 INVOKER `core.app_action`은 소유자 전용이다. 26의 `app_business_context`는 앱 관리자 행을 같은 거래·요청 U·S로 제한한다. 25의 결과 키·신청 참조 정리 정책 유지 |
| `gym_command_exec` 열·행 | `app_action_id`는 06·16 UPDATE, 10·14·18·19 INSERT 추가. 14·17은 기존 표 SELECT 유지. 17 출석 UPDATE 없음. 01은 신청자 조회·잠금, 06은 결정·재신청, 10·12~19는 각 업무의 기존 C 범위와 신규 처리자 조건을 적용한다. 18의 회원·시스템 정책을 분리한다. `center_actions`에는 INSERT(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)만 부여한다 |
| `gym_link_read` | 06·10의 SELECT(app_action_id) 추가. X4가 같은 C·신청과 두 처리자 열을 함께 대조한다. 기존 직원 접근 조건과 응답 M 유지 |

새 역할은 없다. 배포 계정은 `gym_deploy`·`gym_auth`·`gym_link_read`·`gym_command_accept`·`gym_command_entry`·`gym_command_exec`에 INHERIT FALSE를 유지한다. 이관 거래 안에서만 이 여섯 역할의 SET, 소유자 `gym_deploy`를 제외한 다섯 역할의 private CREATE, `gym_command_exec`의 core CREATE를 허용하고 회수한다. 함수의 search_path는 비우고 PUBLIC EXECUTE는 허용하지 않는다.

## V22 앱 관리자의 센터 업무 (2026-12-22)

[V22](../src/main/resources/db/migration/V22__app_admin_center_business.sql)는 V21 처리자 기록 위에 조회 5개·변경 13개와 X8의 외부 접근을 연다. V1~21은 유지하고 기존 행의 값은 바꾸지 않는다. 역할별 권한은 [06 V22](../../docs/backend/06-security.md#v22-app)에 있다.

| 기존 구현 | V22 변경 |
|---|---|
| V20 `business_access`·`business_actor` | 직원 판정은 그대로다. `center_actor`가 앱 관리자와 직원 중 한쪽 판정만 호출하고 `app_business_reader`가 RLS에 선택한 C를 준다 |
| V4·9·20의 조회 정책과 V20·21의 조회 함수 | 앱 관리자 분기를 선택한 C로 한정해 추가했다. X5의 앱 관리자 `note_required`만 항상 참이다 |
| V20 `accept_command`, V21 `accept_app_command`·`call_app_command` | 접수를 `accept_command` 하나로 합치고 내부 전용 두 함수를 삭제했다. 입력은 `app_arguments`로 정규화한다 |
| V8 `admin_disconnect`, V10 `revoke_pass`·`change_pass_end`·`adjust_uses`, V21 `admin_cancel`·`run_command` | 앱 관리자 처리자를 원장에 쓰고 전후 값을 이력에 남긴다. 업무 조건·잠금 순서·알림은 그대로다 |
| V21 `center_actions` | `reason`·`before_value`·`after_value`와 동작별 필수·금지 CHECK를 추가했다. 기존 행은 모두 NULL이다 |
| V20 `get_command_result` | 현재 처리자 종류를 DB가 정한다. 직원·앱 관리자·이전 자격의 결과를 서로 넘기지 않는다 |

## V23 앱 관리자의 직원 관리 (2026-12-22)

[V23](../src/main/resources/db/migration/V23__app_admin_staff_accounts.sql)은 V19 직원 관리 8개와 X8을 선택한 센터의 앱 관리자에게 연다. V1~22는 유지하고 기존 행의 값은 바꾸지 않는다. 역할별 권한은 [06 V23](../../docs/backend/06-security.md#v23-app)에 있다.

| 기존 구현 | V23 변경 |
|---|---|
| V19·21 `staff_events` | `reason`·`before_value`·`after_value`와 동작별 필수·금지 CHECK를 추가했다. reset_head의 사유 필수 제약은 NOT VALID라 기존 행은 검사하지 않고 새 행부터 적용한다 |
| V19 `staff_request` | X8 여부 인자와 사유 출력을 더해 다시 만들었다. 처리자 판정은 새 `staff_manager`로 옮겼다 |
| V19·21 `staff_read`·`staff_result`·`staff_command` | 인자와 실행 권한은 그대로다. 앱 관리자 분기와 전후 값 기록을 더했다. 이력 응답에 `actorRole`을 넣고 앱 관리자 행의 아이디를 뺐다 |
| V17 `check_issuer`, V21 `staff_result_scope`, V19·21의 04·39 정책 | 앱 관리자의 코치 처리를 이 거래에서 선택한 센터로 한정해 추가했다 |
| V22 `app_business_actor`·`app_arguments` | 자격 조건과 사유 정리를 `app_center_actor`·`app_reason`으로 떼어 함께 쓴다. 허용 동작과 결과는 같다 |

## V24 앱 관리자의 센터 생성·수정 (2026-12-22)

[V24](../src/main/resources/db/migration/V24__platform_centers.sql)는 앱 관리자에게 센터 상세·생성·기본 정보 수정과 X8을 열고, 회원 검색과 신청을 최고 관리자가 발급된 센터로 한정한다. V1~23은 유지하고 기존 행은 바꾸지 않는다. 역할별 권한은 [06 V24](../../docs/backend/06-security.md#v24-app)에 있다. [배포 전 확인](../README.md#v24-deploy)이 필요하다.

| 기존 구현 | V24 변경 |
|---|---|
| V4 `provision_center`·`edit_center` | 함수는 그대로다. `gym_auth`에 EXECUTE를 주어 새 `center_command`가 함께 쓴다 |
| V4 `search_centers`·`request_join` | 새 `head_issued(C)` 조건만 더해 다시 만들었다. 정렬·상태·중복 규칙은 같다 |
| V21·22 `center_actions` | 동작 두 개와 앱 관리자·대상 일치 CHECK, `gym_auth`의 INSERT 열과 정책을 추가했다 |
| V23 `app_center_actor`·`staff_result_scope` | 자격 조건을 `app_actor`로 떼어 함께 쓰고 결과 범위에 두 동작을 더했다. 기존 동작의 결과는 같다 |

## V25 센터 정지·복구 (2026-12-22)

[V25](../src/main/resources/db/migration/V25__center_suspension.sql)는 센터 상태와 전용 버전을 더하고 정지 중 제한과 복구 재검사를 적용한다. V1~24는 유지한다. 기존 센터는 모두 운영 중·버전 1이 되고 다른 행은 바꾸지 않는다. 역할별 권한은 [06 V25](../../docs/backend/06-security.md#v25-app)에 있다.

| 기존 구현 | V25 변경 |
|---|---|
| V5 `promote_waitlist` | 첫머리에서 정지면 0건을 돌려준다. 나머지는 같다 |
| V4 `lock_pending_join`, V5 `prepare_admin`, V22 `admin_disconnect` | 처리자가 A이고 정지면 GA005 |
| V5 `book_class`, V10 `member_pass`, V24 `request_join` | 정지면 GA005 |
| V5 `list_classes`, V10 `get_class_options` | 정지 중 일반 수업 탐색을 닫고 14에 가능 여부 세 값을 더했다 |
| V4 `list_my_centers`, V8 `preview_disconnect`, V24 `search_centers` | 기능별 가능 여부를 더했다 |
| V19 `admin_centers`, V23 `staff_read`, V24 `platform_center` | 상태와 버전을 더했다. `admin_centers`는 새로 만들고 실행권을 다시 줬다 |
| V23 `staff_command` | 직원의 새 변경만 정지 중 GA005 |
| V24 `center_request`·`center_command`·`staff_result_scope`, V22·24 `center_actions` 제약 | 정지·복구 두 동작과 사유·전후 값을 더했다 |
| V6 26의 system 행 정책 | `resume_center` 문맥을 더했다 |

## V26 내 정보 조회와 번호 변경 결과 (2026-12-22)

[V26](../src/main/resources/db/migration/V26__my_profile_phone_change_result.sql)은 X2를 새로 만들고 A6의 거절을 나눈다. V1~25와 모든 행은 그대로다. 권한은 [06 V26](../../docs/backend/06-security.md#v26-app)에 있다.

| 기존 구현 | V26 변경 |
|---|---|
| 없음(J2의 프로필 조회는 미이식) | `private.get_profile`을 새로 만들었다. `gym_member_read`에 01의 네 열 SELECT를 더했다 |
| V3 `change_phone` | 점유 오류를 GA002에서 GA024(PHONE_TAKEN)로 바꿨다. 나머지 본문은 같다 |
| V3 `auth_change_phone` | 최근 비밀번호 확인 뒤에 본인 번호 판정(`unchanged`)을 더했다. 나머지 본문은 같다 |

## V27 센터 활동 이력 조회 (2026-12-22)

[V27](../src/main/resources/db/migration/V27__center_activity_history.sql)은 Y9 목록과 한 건을 새로 만든다. V1~26의 파일과 기존 행의 값은 그대로이고 `staff_events`에 `event_id` 열만 더한다. 권한은 [06 V27](../../docs/backend/06-security.md#v27-app)에 있다.

| 기존 구현 | V27 변경 |
|---|---|
| V19 `private.staff_events` | `event_id uuid`(자동 생성·고유)를 더했다. 기존 행도 이관 때 채운다 |
| V25 `private.staff_read`의 `history` 분기 | 열람자 판정을 `private.history_viewer`로 옮겼다. 입력과 응답은 같다 |
| 없음 | 역할 `gym_activity_read`·`gym_activity_detail`, `list_activities`·`get_activity`와 내부 함수 `activity_rows`·`activity_center`·`activity_operations`·`activity_change` |

## V28 관리자 웹 기본 조회 (2026-12-22)

[V28](../src/main/resources/db/migration/V28__center_basic_reads.sql)은 Y6 수업 종류, Y1 회원 목록·검색, Y2 수업 일정을 새로 만든다. V1~27의 파일과 표·자료는 그대로다. 권한은 [06 V28](../../docs/backend/06-security.md#v28-app)에 있다.

| 기존 구현 | V28 변경 |
|---|---|
| V20 `private.business_access` | 허용 업무에 `list_class_types`·`query_center_members`·`list_center_classes`를 더했다. 나머지 조건은 같다 |
| V23 `private.app_business_actor` | 같은 세 업무를 허용 목록에 더했다 |
| 없음 | 역할 `gym_member_list`·`gym_class_list`, 위 세 이름의 조회 함수와 내부 함수 `center_reader`·`reading_center` |

## V29 출석과 오늘 현황 (2026-12-22)

[V29](../src/main/resources/db/migration/V29__attendance_dashboard.sql)은 53 출석 입력·정정, Y8 오늘 현황, 승인 대기 건수를 새로 만든다. V1~28의 파일과 표의 열·자료는 그대로다. 권한은 [06 V29](../../docs/backend/06-security.md#v29-app)에 있다.

| 기존 구현 | V29 변경 |
|---|---|
| V10 `private.command_arguments`, V23 `private.app_arguments` | `set_attendance` 입력을 더했다. 앱 관리자는 `expected_attendance`가 필수, `reason`은 선택이다 |
| V22 `private.accept_command`·`private.run_command`·`private.get_command_result` | 관리자 동작 목록과 실행 분기에 `set_attendance`를 더했다 |
| V21 `core.record_booking_event` | 출석 사건의 전후 출석 값을 쓴다. 다른 사건은 같다 |
| V25 `center_actions_change_check` | 앱 관리자의 출석 정정에 사유와 전후 값을 허용한다 |
| V22 정책 `center_action_add`·`command_results_result_read_select`·`app_booking_event_add`, V10 정책 `booking_events_exec_admin_insert` | 같은 동작을 더했다 |
| V27 `private.activity_operations`·`private.activity_change` | 25번째 동작과 전후 값 키 `attendance`를 더했다 |
| V28 `private.business_access`·`private.app_business_actor` | `set_attendance`·`get_today_summary`·`count_join_requests`를 더했다 |
| 없음 | 역할 `gym_dashboard`, `core.set_attendance`, 조회 함수 `get_today_summary`·`count_join_requests` |

## V30 명단과 회원 상세의 읽는 방법 (2026-12-23)

[V30](../src/main/resources/db/migration/V30__roster_member_reads.sql)은 X5·X6이 예약이 쌓일수록 느려지던 문제를 고친다. V1~29의 파일과 표·인덱스·자료, 보이는 행과 응답은 그대로다. 정책별 범위는 [06 V30](../../docs/backend/06-security.md#v30-app)에 있다.

| 기존 구현 | V30 변경 |
|---|---|
| V20·V22 정책 `roster_classes`·`roster_bookings`·`roster_members`·`roster_names`·`roster_snapshots`·`roster_warnings` | 조회당 한 번의 `reading_center`와 이어진 `exists`로 바꿨다 |
| V4 `members_admin_read_select`, V9 `members_admin_read_center_select` | 이어진 `exists`로 바꿨다 |
| V22 정책 `admin_reads_pass` 네 개 | 조회당 한 번의 `reading_center`로 바꿨다 |
| V22 `private.booking_review(t,C,B)` | 예약 여러 건을 받는 `private.booking_review(t,C,B[])`로 바꿨다 |
| V22 `private.get_class_roster`·`private.get_center_member` | 대조값을 한 번에 받고 `enable_seqscan=off`로 실행한다 |

## V31 수업 수정·정원 변경·폐강 (2026-12-23)

[V31](../src/main/resources/db/migration/V31__class_changes.sql)은 42·43·44와 글자 수 상한, 확정 알림 문구를 넣는다. V1~30의 파일과 표의 열·자료는 그대로다. 권한은 [06 V31](../../docs/backend/06-security.md#v31-app)에 있다.

| 기존 구현 | V31 변경 |
|---|---|
| `private.command_arguments`·`private.app_arguments` | 세 동작의 입력을 더했다. 앱 관리자의 폐강은 두 인원이 필수, `reason`은 선택이다 |
| `private.accept_command`·`private.run_command`·`private.get_command_result` | 관리자 동작 목록과 실행 분기에 세 동작을 더했다 |
| `private.business_access`·`private.app_business_actor` | 세 동작의 권한을 더했다 |
| `private.activity_operations`·`private.activity_change`, `center_actions`의 두 CHECK | 26~28번째 동작과 폐강의 전후 값 키를 더했다 |
| `core.notify` | 폐강 알림, 대기 종료와 지난 수업의 확정 문구 |
| `core.create_class_type`·`core.create_class`·`core.issue_pass` | 글자 수 상한 |
| 없음 | `core.update_class`·`core.change_capacity`·`core.cancel_class`, 내부 함수 `core.open_class`·`core.check_length`·`private.blank_text` |

## V32 대신 홀딩 신청 (2026-12-23)

[V32](../src/main/resources/db/migration/V32__admin_create_hold.sql)는 Y10을 열고 41·42의 입력 검사를 보완한다. V1~31의 파일과 기존 행의 값은 그대로다. 권한은 [06 V32](../../docs/backend/06-security.md#v32-app)에 있다.

| 기존 구현 | V32 변경 |
|---|---|
| V10 `core.create_hold` | 판정과 저장을 `core.place_hold`로 옮겨 함께 쓴다. 동작과 결과는 그대로다 |
| V10 `core.notify_pass_changed` | 관리자가 신청한 hold 항목도 원인으로 받는다 |
| V21 `app.pass_ledger`의 `app_operation`과 `(hold_id,app_action_id)` 외래 키 | hold를 `admin_create_hold`로 대응하고, 외래 키는 생성 열 `cancelled_hold_id`로 취소 원장만 대조한다 |
| V31 `private.command_arguments`·`private.run_command`·`private.get_command_result` | 새 동작을 더했다. 이제 받지 않는 정원과 시각에는 `invalid`를 붙이고 기존 결과가 없을 때만 거절한다 |
| V31 `private.accept_command`·`private.business_access`·`private.app_business_actor`·`private.activity_operations`, `center_actions`의 동작 CHECK | 새 동작을 더했다 |
| V31 `core.create_class` | 공백 제목을 거절한다 |
| 없음 | `core.admin_create_hold`·`core.hold_notice`·`private.old_integer` |

## V33 공지와 알림 읽음 (2026-12-23)

[V33](../src/main/resources/db/migration/V33__announcements_and_read_state.sql)은 54, 회원·관리자의 26·27, 29·30을 연다. V1~32의 파일과 기존 행의 값은 그대로다. 권한은 [06 V33](../../docs/backend/06-security.md#v33-app)에 있다.

| 기존 구현 | V33 변경 |
|---|---|
| V4 `app.notifications`의 `announcement_id` | 같은 센터의 20을 가리키는 외래 키를 더했다 |
| V20 04의 제한 정책 `admin_reads_results` | 공지 관리 권한만 있는 코치도 X8에서 자기 결과를 찾게 했다 |
| V27 `private.activity_rows` | 공지 제목을 표시한다. 코치는 `notice_read`가 있을 때만 본다 |
| V32 `private.command_arguments`·`accept_command`·`run_command`·`get_command_result`·`business_access`·`app_business_actor`·`activity_operations`, `center_actions`의 동작 CHECK | 새 동작을 더했다. X8은 29·30도 확인한다 |
| 없음 | 20 `app.announcements`, `gym_notice_read`·`gym_inbox_write`, `core.publish_announcement`·`core.notify_announcement`, 조회 네 개와 `private.mark_read`·`mark_all_read`·`mark_notifications`·`read_input` |

## V34 센터 설정과 수업 템플릿 (2026-12-23)

[V34](../src/main/resources/db/migration/V34__center_settings_and_class_templates.sql)는 Y7·39와 TM1~4를 연다. V1~33의 파일과 기존 행의 값은 그대로다. 권한은 [06 V34](../../docs/backend/06-security.md#v34-app)에 있다.

| 기존 구현 | V34 변경 |
|---|---|
| J4·J8의 설정 변경(39) | `core.update_center_settings`로 새로 만들었다 |
| V5 `center_settings_exec_select` | 39에서도 읽는다 |
| V20 `private.business_arguments` | 새 네 동작의 입력을 정규화한다 |
| V33 04의 제한 정책 `admin_reads_results` | 출석 담당 코치도 X8에서 자기 결과를 찾게 했다 |
| V33 `accept_command`·`run_command`·`get_command_result`·`business_access`·`app_business_actor`·`activity_operations`·`activity_rows`, `center_actions`의 동작 CHECK | 새 동작과 템플릿 이름 표시를 더했다 |
| 없음 | 40 `app.class_templates`, `core.save_class_template`·`delete_class_template`·`require_class_template`, `private.get_center_settings`·`list_class_templates` |

## V35 앱 관리자 인증 앱 (2026-12-23)

옛 이관에 없던 기능이라 새로 만들었다.

| 기존 구현 | V35 변경 |
|---|---|
| V18 `admin_finish` | 삭제하고 9인자로 다시 만들었다. 앱 관리자는 S 대신 42를 받는다 |
| V18 `admin_live`·`admin_fail`·`admin_password` | 번호 확인 시각을 판정하고, 앱 관리자의 실패를 기록하고, 비밀번호 변경 때 로그인 시도를 닫는다 |
| V17 `bootstrap_app_admin`(3인자) | 삭제하고 OTP 초기화 인자를 더한 4인자로 다시 만들었다 |
| V21 `rotate_app_qualification` | 자격이 바뀌면 시도와 후보를 닫는다 |
| V16 `prune_auth` | 42~44 정리를 더했다. 기존 정리는 그대로다 |
| 32·35 | 32 `app_otp_at`, 35의 `otp_replace`를 더했다. 앱 관리자의 S와 갱신 토큰만 지우고 다른 행은 그대로다 |
| 없음 | 41~44, `app_otp_*`·`app_replace_*` 함수, 세션 삭제 트리거 |

## V36 앱 관리자 본인 기록 (2026-12-23)

[V36](../src/main/resources/db/migration/V36__app_admin_history.sql)은 앱 관리자의 로그인 이력과 활동 기록을 연다. 옛 이관에 없던 기능이다. V1~35의 파일과 기존 행의 값은 그대로다. 권한은 [06 V36](../../docs/backend/06-security.md#v36-app)에 있다.

| 기존 구현 | V36 변경 |
|---|---|
| V18 `admin_touch` | 그대로 두고, 자격 ID를 함께 주는 `admin_visit`가 부른다 |
| V35 `admin_fail`·`admin_finish`·`admin_password`, V18 `admin_logout` | 앱 관리자의 비밀번호 확인·잠금·변경과 로그아웃을 44에 남긴다. 판정과 반환은 그대로다 |
| V35 44의 동작 CHECK | 네 동작을 더했다 |
| V35 `prune_auth` | 45 정리를 더했다 |
| V21 `center_actions`, V19 `staff_events` | 앱 관리자 행에 45와 잇는 트리거를 더했다. 열과 값은 그대로다 |
| 없음 | 45 `app_admin_activities`, `gym_platform_log`·`gym_platform_read`, 저장·조회 함수와 동작 목록 |

## V37 푸시 설정과 발송 (2026-12-23)

[V37](../src/main/resources/db/migration/V37__push_preferences_and_delivery.sql)은 J6의 22·24와 발송 함수를 Spring 구조로 옮긴다. V1~36의 파일과 기존 행의 값은 그대로다. 권한은 [06 V37](../../docs/backend/06-security.md#v37-app)에 있다.

| 기존 구현 | V37 변경 |
|---|---|
| J6 22·24 | 같은 뜻으로 만들고 24에 영수증용 티켓 열 네 개를 더했다 |
| J6 발송 함수(pg_cron·pg_net·Edge) | Spring `PushWorker`가 점유·준비·결과 함수를 부른다. 토큰 읽기, 결과 반영, 내용 조회의 역할을 나눴다 |
| J6 알림 생성 함수 안의 발송 대기 생성 | 21의 문장 트리거 `create_push_outbox`로 옮겼다 |
| V8 `core.disconnect` | 해제할 때 `skip_disconnected_push`를 부르는 한 줄을 더했다 |
| V26 `get_profile` | 다시 만들어 `push_enabled`와 `items`를 더했다 |
| V34 `get_command_result` | `set_push_preferences`의 대조를 더했다 |
| V2 `auth_set_password`, V6 `request_withdrawal` | 세션이나 회원을 지우기 전에 `lock_account_sessions`를 부르는 한 줄을 더했다 |
| V3 `remove_device` | 23을 지우기 전에 32를 잠그는 한 줄을 더했다 |
| V13 `register_device` | 23을 잠그는 문장을 `lock_push_devices` 호출로 바꿨다 |
| V13 `prune_notifications`, V36 `prune_auth` | 다른 거래가 잡은 행을 기다리지 않고 다음 실행으로 미룬다. 알림과 만료 세션을 한 번에 5,000건까지만 지우고 작업이 0건이 될 때까지 이어 부른다 |

마지막 네 줄은 알림 생성이 23을 잠그면서 생긴 교착을 막는다. 순서는 [05의 표](../../docs/backend/05-database-functions.md#push-locks)에 있고 입력·결과·오류는 그대로다.

## V38 공지 수정과 삭제 (2026-12-23)

[V38](../src/main/resources/db/migration/V38__announcement_edit_delete.sql)은 게시한 공지의 수정과 삭제를 연다. 옛 이관에 없던 기능이다. V1~37의 파일과 기존 행의 값은 그대로다. 권한은 [06 V38](../../docs/backend/06-security.md#v38-app)에 있다.

| 기존 구현 | V38 변경 |
|---|---|
| V33 20 `announcements` | `updated_at`·`deleted_at`과 시각 트리거를 더하고, 지운 행만 제목·본문을 비울 수 있게 했다. 기존 행의 `updated_at`은 `created_at`이다 |
| V33 목록·상세 함수 네 개 | 지운 공지를 목록에서 빼고 상세는 GA025로 구별한다 |
| V34 `business_arguments`·`activity_operations`·`business_access`·`app_business_actor`·`accept_command`·`run_command` | 두 동작을 더했다 |
| V37 `get_command_result` | 두 동작의 결과 대조를 더했다 |
| V37 `push_receivable` | 공지 알림이면 지우지 않은 공지가 있어야 한다 |
| V34 `center_actions`의 동작 CHECK, `command_results`의 X8 정책 | 두 동작을 더했다 |
| 없음 | `core.update_announcement`·`core.delete_announcement`·`core.require_announcement` |

## V39 8단계 마무리 (2026-12-23)

[V39](../src/main/resources/db/migration/V39__stage8_finish.sql)는 함수와 색인만 바꾼다. 표·역할·응답과 기존 행의 값은 그대로다. 다시 만든 함수의 소유자와 실행 권한도 같다.

| 기존 구현 | V39 변경 |
|---|---|
| V31 `core.notify`, V12 `core.remind_classes`·`core.remind_passes` | 확정 문장으로 본문을 만든다. 폐강·대기 종료·지난 수업 기록은 그대로다 |
| V10 `core.pass_change_body` | 없애고 `core.pass_notice`로 바꿨다 |
| V22 `core.revoke_pass`·`change_pass_end`·`adjust_uses`, V21 `core.admin_cancel_hold` | 알림 본문만 바꿨다 |
| V34 `core.update_center_settings`, V25 `private.center_command` | 네 시간 값의 상한 525,600분 |
| V14 `core.check_booking` | 겹침 검사에 센터 조건을 더했다. 결과는 같다 |
| V5 `core.expire_waits` | 함수는 그대로 두고 대기만 담는 부분 색인 `bookings_center_waiting_idx`를 더했다 |
| 없음 | `core.particle`·`core.notice_day`·`core.fit_name`·`core.class_notice`(소유 `gym_notify`), `core.pass_notice`(소유 `gym_command_exec`) |

## V40 회원 번호 형식 (2026-12-24)

[V40](../src/main/resources/db/migration/V40__domestic_phone_format.sql)은 회원 번호를 `82` 없이 `010` 뒤 8자리로 저장한다. 함수의 소유자와 실행 권한은 그대로다.

| 기존 구현 | V40 변경 |
|---|---|
| V2 `private.accounts`·`otp_challenges`·`password_failures`, V3 `app.members`, V4 `app.member_snapshots` | 저장된 번호와 형식 제약을 바꿨다. 번호 밖의 값은 그대로다 |
| V3 정책 `members_signup_insert`·`members_phone_change_update`·`accounts_phone_change_update` | 열을 바꾸려고 지웠다가 다시 만들었다. 뒤의 둘은 형식만 바뀌었다 |
| V3 `auth_issue_otp`, V2 `auth_verify_otp`·`auth_login_attempt_begin`, V26 `auth_change_phone` | 형식 검사를 바꿨다. 잠금 키는 전과 같은 뒤 8자리다 |
| V26 `change_phone`, V16 `is_registered` | 형식 검사만 바꿨다 |
| V28 `query_center_members` | 저장된 번호에만 부분 일치한다 |

## 미이식 옛 이관(다음 V 파일 대상)

J2(`request_actor`·02·25·요청 키 도우미·가입 상태·가입 여부·프로필·앱 버전 외)·J3(가입 외)·J6(23·기기 등록·registration 알림·V5로 옮긴 표·원장·사건 외), J2의 `account_deletions`는 아직 옮기지 않았다. J2 보완 이관 `20261217072838_journey2_member_row_policies.sql`의 회원 경로는 V9의 결과 조회와 V15의 프로필·알림 정책에 나누어 반영했다. J8의 알림 정책(336행부터)과 조회도 V15에 반영했다. 후속 기능을 옮길 때 이 표에 행을 더한다. 해제 명령 11·12·38은 옛 이관에 없어 V8에서 새로 만들었고, X5·calendar·roster·X8은 V9로 옮겼다. 홀딩 쓰기·수강권 변경·관리자 대리는 옛 이관에 없어 V10에서 새로 만들었다.
