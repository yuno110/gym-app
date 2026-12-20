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

## 미이식 옛 이관(다음 V 파일 대상)

`20261217061740_journey2_common_contract.sql`부터 `20261218091417_b1_calendar_roster.sql`까지 17개 파일과 F0의 미이식 행은 아직 옮기지 않았다(J2의 `request_actor`만 V2로 옮김). 다음 단계에서 업무 기준선(표·함수·정책, 한 호출 한 거래)을 V3 이후로 옮기고 이 표에 행을 더한다.
