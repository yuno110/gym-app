-- =====================================================================================
-- V2 인증 기준선: 자체 인증 표 31~35, 주체 전달 함수 request_actor, 인증 진입 함수, 권한·RLS
-- 근거: docs/backend/spring-migration-decision.md D3·D4·D9·D10·D17, docs/backend/04-table-specification.md 인증 표,
--       docs/backend/05-database-functions.md 3장(인증 표는 전용 private 함수로만 읽고 쓴다),
--       docs/backend/06-security.md 1·2절(인증 표 경계, 배포 기준, 역할 표), local-setup.md 마이그레이션 작성 규칙
-- 옛 이관 대응: 옛 F0의 31 계정 표(auth.users FK)는 쓰지 않고 새로 정의한다. 나머지는 새로 만듦.
--       객체별 대응은 backend/docs/flyway-migration-map.md 의 V2 절.
-- 이번 범위 밖: 업무 표(01~28)와 complete_signup·change_phone·탈퇴·관리자 로그인 함수, 기기 표(23) 정리.
--
-- gym_app 의 인증 표 접근 경로(06 인증 표 경계의 "전용 함수 또는 표별로 좁힌 권한" 중 전용 함수로 확정)
--   - gym_app 은 31~35 에 표 권한이 없다. private USAGE 와 아래 auth_* 함수의 EXECUTE 만 받는다(06 배포 기준 3,
--     역할 표 gym_app "허용 진입점 EXECUTE"). 05 3장 "인증 표는 Spring의 인증 처리가 전용 private 함수로만"과 같다.
--     JPA 엔티티는 두지 않는다(결정 D2, 사용자 결정 2026-12-20).
--   - 함수는 전용 소유자 gym_auth(NOLOGIN·NOINHERIT·NOBYPASSRLS) 의 SECURITY DEFINER, 빈 search_path, 스키마 한정 이름.
--   - 31~35 는 gym_deploy 소유, ENABLE·FORCE RLS. gym_auth 에는 동작별 정책과 필요한 열 권한만 연다(06 2절).
--   - 판정 시각: 인증 함수는 Spring 이 주입한 Clock 의 현재 시각(p_now)으로 만료·재요청·최근 인증을 판정하고
--     같은 값을 판정용 시각 열에 쓴다(시험에서 만료 재현). created_at·updated_at 은 V1 공통 트리거의 실제 DB 시각이다.
--     발송 수·실패 수를 세는 창은 (판정 시각 - 길이, 판정 시각] 이다(판정 시각보다 늦은 행은 세지 않는다).
--   - 제한 판정 시각(동시 요청, 재검증 지적 2026-12-20): p_now 는 Spring 이 DB 잠금 전에 정하므로 늦게 잠금을 얻은
--     요청의 p_now 가 먼저 기록된 행보다 이를 수 있다. 그래서 발송 제한(A1)과 비밀번호 실패 제한(A3·password-check)은
--     대상 키(번호·IP·세션)의 advisory·행 잠금을 잡은 뒤 판정 시각을 greatest(p_now, 그 키들의 기존 행 가운데
--     p_now + 5분 이하인 행의 최대 시각)로 올려 판정·기록·해제에 쓴다. 키별 행 시각이 잠금 순서대로 단조 증가하므로
--     먼저 기록된 행을 빠짐없이 센다(동시 요청도 키별 상한을 넘지 않는다). 5분은 시각을 정한 뒤 잠금을 얻기까지의
--     허용 지연이다(연결 대기 30초·lock_timeout 2초보다 넉넉함). 그보다 먼 미래 행(시계 오류·시험의 먼 미래 구간)은
--     예전처럼 세지 않고 판정 시각도 끌어올리지 않는다. 만료·최근 인증(A2·A5·세션)은 p_now 그대로다(지나야 거절).
--
-- 오류 SQLSTATE(Spring 의 SqlStateErrorTranslator 가 07 오류 코드로 바꾼다)
--   GA001 SESSION_INVALID   주체 설정값 없음·형식 오류, 세션 행 없음·계정 불일치·만료
--   GA002 INVALID_INPUT     형식·목적·번호 점유
--   GA003 REAUTH_REQUIRED   최근 인증 근거 부족
--   GA005 STATE_CHANGED     확인 뒤 비밀번호가 바뀜
--   인증번호 오입력·만료·시도 초과·발송 제한, 찾기 대상 계정 없음(not_registered), 비밀번호 실패·잠금은 시도·거절
--   기록을 커밋해야 하므로 오류가 아니라 result 값으로 돌려준다(Spring 이 NOT_REGISTERED·OTP_RATE_LIMITED·LOGIN_LOCKED 등으로 바꾼다).
-- =====================================================================================

-- 0. 실행 계정 확인(V1 과 같은 규칙)
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 인증 함수 소유자 gym_auth(06 역할 표에 추가). 이미 있으면 속성만 확인한다.
--    재검증 필요(D6 뒤): V1 1절과 같다.
-- -------------------------------------------------------------------------------------
do $$
declare
  a record;
begin
  select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
    from pg_catalog.pg_roles where rolname = 'gym_auth';
  if not found then
    create role gym_auth nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception '기존 역할 gym_auth 의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름';
  end if;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE. 파일 끝에서 끈다(V1 머리 주석의 규칙).
do $$
begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set true', current_user);
end $$;

-- 함수 생성 역할의 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2)
set role gym_auth; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 잠금 이름 공간 추가(V1 4절 규약에 이어 72003~72006)
--      otp_phone    72003  같은 번호의 인증번호 발송·확인 직렬화
--      login_phone  72004  같은 번호의 비밀번호 로그인 시도 예약 직렬화
--      login_ip     72005  같은 IP 의 비밀번호 로그인 시도 예약 직렬화
--      otp_ip       72006  같은 IP 의 인증번호 발송 직렬화
--    번호 키 = 정규화 번호 8210XXXXXXXX 의 뒤 8자리 숫자(0~99999999, int4 범위). IP 키 = IP 해시(HMAC-SHA256 32바이트)의
--    앞 4바이트를 int4 로(private.hash_lock_key). 해시 함수 버전에 의존하지 않는다. 키 충돌은 대기만 늘린다.
--    한 거래에서 둘 이상 잡을 때는 항상 번호 → IP 순서다(교착 방지). 다른 이름 공간과 섞어 잡는 함수는 없다.
--    V1 함수를 같은 서명으로 바꾸므로 소유자(gym_deploy)와 EXECUTE(gym_signup)는 그대로 남는다.
-- -------------------------------------------------------------------------------------
set role gym_deploy;

create or replace function private.lock_namespace(p_name text) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select case p_name when 'account' then 72001 when 'request_key' then 72002 when 'otp_phone' then 72003
                     when 'login_phone' then 72004 when 'login_ip' then 72005 when 'otp_ip' then 72006 end
$$;

-- 해시(bytea, 4바이트 이상)의 앞 4바이트를 int4 잠금 키로. 짧은 값은 오류로 끝낸다(잠그지 않고 넘어가지 않게).
create function private.hash_lock_key(p_hash bytea) returns integer
  language plpgsql immutable strict parallel safe set search_path = '' as $$
begin
  if pg_catalog.octet_length(p_hash) < 4 then
    raise exception 'hash_lock_key: 해시가 4바이트보다 짧음' using errcode = '22023';
  end if;
  return ('x' || pg_catalog.encode(pg_catalog.substr(p_hash, 1, 4), 'hex'))::bit(32)::integer;
end $$;
revoke all on function private.hash_lock_key(bytea) from public;

-- -------------------------------------------------------------------------------------
-- 3. 인증 표 31~35(04 인증 표. 제안안이던 열·이름을 이 파일로 확정). 모두 gym_deploy 소유, 변경형.
-- -------------------------------------------------------------------------------------

-- 31 계정. member 는 번호, admin 은 아이디로 로그인한다(D17, 관리자 웹 U8). 관리자 계정도 같은 표에 둔다.
create table private.accounts (
  id uuid not null default gen_random_uuid() primary key,
  kind text not null,
  phone text,
  login_id text,
  password_hash text,
  password_changed_at timestamptz,
  last_sign_in_at timestamptz,
  last_otp_sent_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint accounts_kind_check check (kind in ('member', 'admin')),
  constraint accounts_identity_check check (
    (kind = 'member' and phone is not null and login_id is null)
    or (kind = 'admin' and login_id is not null and phone is null)),
  constraint accounts_phone_format_check check (phone is null or phone ~ '^8210[0-9]{8}$'),
  constraint accounts_login_id_check check (login_id is null or pg_catalog.length(pg_catalog.btrim(login_id)) > 0),
  constraint accounts_password_pair_check check ((password_hash is null) = (password_changed_at is null))
);
create unique index accounts_phone_key on private.accounts (phone) where phone is not null;
create unique index accounts_login_id_key on private.accounts (login_id) where login_id is not null;
create index accounts_incomplete_cleanup_idx on private.accounts (last_otp_sent_at) where kind = 'member';
create trigger accounts_set_row_timestamps before insert or update on private.accounts
  for each row execute function private.set_row_timestamps();

-- 32 세션. 접근 토큰 sid 가 id. 행이 없으면 끝난 세션이다.
--   otp_purpose: 이 세션을 연 인증번호의 목적(sign_in/reset). 비밀번호 설정(A4)이 찾기만 같은 비밀번호를 거절하는 데 쓴다.
--   expires_at: 갱신할 때마다 새 갱신 토큰 만료(30일)로 늦춘다.
create table private.auth_sessions (
  id uuid not null default gen_random_uuid() primary key,
  account_id uuid not null references private.accounts (id) on delete cascade,
  audience text not null,
  otp_purpose text,
  otp_verified_at timestamptz,
  password_verified_at timestamptz,
  last_active_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint auth_sessions_audience_check check (audience in ('member_app', 'admin_web')),
  constraint auth_sessions_otp_purpose_check check (otp_purpose is null or otp_purpose in ('sign_in', 'reset')),
  constraint auth_sessions_otp_pair_check check ((otp_purpose is null) = (otp_verified_at is null))
);
create index auth_sessions_account_idx on private.auth_sessions (account_id);
create index auth_sessions_expires_idx on private.auth_sessions (expires_at);
create trigger auth_sessions_set_row_timestamps before insert or update on private.auth_sessions
  for each row execute function private.set_row_timestamps();

-- 33 갱신 토큰. token_hash = 토큰 원문(UTF-8)의 SHA-256 32바이트. 회전마다 새 행.
create table private.auth_refresh_tokens (
  id uuid not null default gen_random_uuid() primary key,
  session_id uuid not null references private.auth_sessions (id) on delete cascade,
  token_hash bytea not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint auth_refresh_tokens_hash_check check (pg_catalog.octet_length(token_hash) = 32),
  constraint auth_refresh_tokens_token_hash_key unique (token_hash)
);
create index auth_refresh_tokens_session_idx on private.auth_refresh_tokens (session_id);
create trigger auth_refresh_tokens_set_row_timestamps before insert or update on private.auth_refresh_tokens
  for each row execute function private.set_row_timestamps();

-- 34 인증번호 시도. FK 없음(가입 전 번호도 대상). sent_at 은 발송 판정 시각(재요청·속도 제한·만료 기준).
--   code_hash = HMAC-SHA256(인증번호 해시 비밀, purpose:phone:code), client_ip_hash = HMAC-SHA256(같은 비밀, ip:주소).
--   outcome: sent(발송함) / not_registered(찾기 대상 계정이 없어 발송하지 않음. 인증번호 없음). 거절한 요청도 행으로 남겨
--   재요청 간격·번호별·IP별·전체·일일 제한에 똑같이 센다(미가입 번호 찾기로 제한 없이 가입 여부를 알아내지 못하게).
create table private.otp_challenges (
  id uuid not null default gen_random_uuid() primary key,
  phone text not null,
  purpose text not null,
  outcome text not null default 'sent',
  code_hash bytea,
  client_ip_hash bytea,
  sent_at timestamptz not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint otp_challenges_phone_format_check check (phone ~ '^8210[0-9]{8}$'),
  constraint otp_challenges_purpose_check check (purpose in ('sign_in', 'reset', 'change_phone')),
  constraint otp_challenges_outcome_check check (outcome in ('sent', 'not_registered')
                                                 and (outcome = 'sent' or purpose = 'reset')),
  constraint otp_challenges_code_hash_check check (
    (outcome = 'sent' and code_hash is not null and pg_catalog.octet_length(code_hash) = 32)
    or (outcome = 'not_registered' and code_hash is null)),
  constraint otp_challenges_ip_hash_check check (client_ip_hash is null or pg_catalog.octet_length(client_ip_hash) = 32),
  constraint otp_challenges_attempts_check check (attempts >= 0),
  constraint otp_challenges_expiry_check check (expires_at > sent_at)
);
create index otp_challenges_phone_sent_idx on private.otp_challenges (phone, sent_at desc);
create index otp_challenges_ip_sent_idx on private.otp_challenges (client_ip_hash, sent_at) where client_ip_hash is not null;
create index otp_challenges_sent_idx on private.otp_challenges (sent_at);
create trigger otp_challenges_set_row_timestamps before insert or update on private.otp_challenges
  for each row execute function private.set_row_timestamps();

-- 35 비밀번호 실패(사용자 결정 2026-12-20). 비밀번호 로그인(A3)과 본인 재확인(password-check)의 비교 시도 한 건이 한 행이다.
--   예약 → 비교 → 확정: 비밀번호를 비교하기 전에 짧은 거래에서 잠금 판정과 함께 status=pending 행을 먼저 넣고(예약),
--     거래 밖에서 비교한 뒤, 틀리면 status=failed 로 확정하고 맞으면 그 행을 지운다(성공은 남기지 않는다). 그래서 이 표의
--     행은 모두 실패이거나 결과 미정이고, 결과 미정(pending)도 실패로 센다. 동시에 들어온 요청도 예약 단계에서 상한에 걸리므로
--     비교 횟수가 상한을 넘지 않는다. 확정 전에 프로세스가 죽어 남은 pending 은 그대로 실패로 센다(보수적).
--   login: phone(정규화 번호, 형식이 틀린 입력이면 NULL)과 client_ip_hash(34 와 같은 HMAC). 계정이 없는 번호도 같은 방식으로
--     기록해 잠금 응답이 가입 여부를 드러내지 않게 한다(FK 없음). 같은 번호의 미해제 행이 상한(5)에 닿으면 마지막 행
--     뒤 잠금 시간(15분) 동안 A3 를 막고, IP별 창 내 행 수가 상한에 닿으면 그 IP 의 A3 를 막는다.
--   password_check: session_id(32). 같은 세션의 미해제 행이 상한에 닿으면 그 세션의 password-check 를 잠금 시간 동안 막는다.
--   failed_at: 시도(예약) 판정 시각. cleared_at: 성공(또는 잠금이 끝난 뒤의 첫 시도)으로 연속 실패 수를 0 으로 되돌린 시각.
--   IP별 실패 수는 해제와 무관하게 센다.
create table private.password_failures (
  id uuid not null default gen_random_uuid() primary key,
  kind text not null,
  phone text,
  session_id uuid references private.auth_sessions (id) on delete cascade,
  client_ip_hash bytea,
  status text not null default 'pending',
  failed_at timestamptz not null,
  cleared_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint password_failures_status_check check (status in ('pending', 'failed')),
  constraint password_failures_kind_check check (
    (kind = 'login' and session_id is null)
    or (kind = 'password_check' and session_id is not null and phone is null and client_ip_hash is null)),
  constraint password_failures_phone_format_check check (phone is null or phone ~ '^8210[0-9]{8}$'),
  constraint password_failures_ip_hash_check check (client_ip_hash is null or pg_catalog.octet_length(client_ip_hash) = 32),
  constraint password_failures_cleared_check check (cleared_at is null or cleared_at >= failed_at)
);
create index password_failures_phone_idx on private.password_failures (phone, failed_at)
  where kind = 'login' and phone is not null and cleared_at is null;
create index password_failures_session_idx on private.password_failures (session_id)
  where session_id is not null;
create index password_failures_ip_idx on private.password_failures (client_ip_hash, failed_at)
  where client_ip_hash is not null;
create index password_failures_failed_idx on private.password_failures (failed_at);
create trigger password_failures_set_row_timestamps before insert or update on private.password_failures
  for each row execute function private.set_row_timestamps();

-- 표 권한 회수와 RLS(06 배포 기준 2·4). 정책이 없는 역할은 모두 거절된다.
revoke all on private.accounts, private.auth_sessions, private.auth_refresh_tokens, private.otp_challenges,
  private.password_failures from public;
alter table private.accounts enable row level security;
alter table private.accounts force row level security;
alter table private.auth_sessions enable row level security;
alter table private.auth_sessions force row level security;
alter table private.auth_refresh_tokens enable row level security;
alter table private.auth_refresh_tokens force row level security;
alter table private.otp_challenges enable row level security;
alter table private.otp_challenges force row level security;
alter table private.password_failures enable row level security;
alter table private.password_failures force row level security;

-- gym_auth 권한: 06 테이블별 적용표 31~35 의 "인증 처리" 범위만. 공통 시각 열의 INSERT·UPDATE 권한은 주지 않는다.
grant usage on schema private to gym_auth;
grant select on private.accounts to gym_auth;
grant insert (kind, phone) on private.accounts to gym_auth;
grant update (password_hash, password_changed_at, last_sign_in_at, last_otp_sent_at) on private.accounts to gym_auth;

grant select, delete on private.auth_sessions to gym_auth;
grant insert (account_id, audience, otp_purpose, otp_verified_at, password_verified_at, last_active_at, expires_at)
  on private.auth_sessions to gym_auth;
grant update (password_verified_at, last_active_at, expires_at) on private.auth_sessions to gym_auth;

grant select on private.auth_refresh_tokens to gym_auth;
grant insert (session_id, token_hash, expires_at) on private.auth_refresh_tokens to gym_auth;
grant update (used_at) on private.auth_refresh_tokens to gym_auth;

grant select on private.otp_challenges to gym_auth;
grant insert (phone, purpose, outcome, code_hash, client_ip_hash, sent_at, expires_at) on private.otp_challenges to gym_auth;
grant update (attempts, consumed_at) on private.otp_challenges to gym_auth;

grant select, delete on private.password_failures to gym_auth;
grant insert (kind, phone, session_id, client_ip_hash, failed_at) on private.password_failures to gym_auth;
grant update (status, cleared_at) on private.password_failures to gym_auth;

-- 동작별 정책(06 2절: 역할별·동작별 분리, 정적으로 검사할 수 있는 조건만. 행별 주체 대조는 함수가 한다)
create policy accounts_auth_select on private.accounts for select to gym_auth using (true);
-- 인증 처리가 만드는 계정은 인증번호로 확인한 member 계정뿐이다(비밀번호 없음). 관리자 계정은 운영 작업으로만.
create policy accounts_auth_insert on private.accounts for insert to gym_auth
  with check (kind = 'member' and login_id is null and password_hash is null);
create policy accounts_auth_update on private.accounts for update to gym_auth
  using (kind = 'member') with check (kind = 'member');

create policy auth_sessions_auth_select on private.auth_sessions for select to gym_auth using (true);
-- 이번 단계는 회원 앱 세션만 발급한다. 관리자 웹(admin_web)은 관리자 로그인 단계에서 정책을 더한다.
create policy auth_sessions_auth_insert on private.auth_sessions for insert to gym_auth
  with check (audience = 'member_app');
create policy auth_sessions_auth_update on private.auth_sessions for update to gym_auth using (true) with check (true);
create policy auth_sessions_auth_delete on private.auth_sessions for delete to gym_auth using (true);

create policy auth_refresh_tokens_auth_select on private.auth_refresh_tokens for select to gym_auth using (true);
create policy auth_refresh_tokens_auth_insert on private.auth_refresh_tokens for insert to gym_auth
  with check (used_at is null);
-- 06 2절 "33 회전은 used_at NULL → 시각만"
create policy auth_refresh_tokens_auth_update on private.auth_refresh_tokens for update to gym_auth
  using (used_at is null) with check (used_at is not null);

create policy otp_challenges_auth_select on private.otp_challenges for select to gym_auth using (true);
create policy otp_challenges_auth_insert on private.otp_challenges for insert to gym_auth
  with check (attempts = 0 and consumed_at is null);
create policy otp_challenges_auth_update on private.otp_challenges for update to gym_auth
  using (consumed_at is null) with check (true);

create policy password_failures_auth_select on private.password_failures for select to gym_auth using (true);
-- 새 행은 결과 미정 예약뿐이다.
create policy password_failures_auth_insert on private.password_failures for insert to gym_auth
  with check (status = 'pending' and cleared_at is null);
-- 갱신은 미해제 행의 해제(cleared_at)와 예약의 실패 확정(pending → failed)뿐이다. 결과 미정으로 되돌리지 못한다.
create policy password_failures_auth_update on private.password_failures for update to gym_auth
  using (cleared_at is null or status = 'pending') with check (cleared_at is not null or status = 'failed');
-- 삭제는 비밀번호가 맞은 예약(pending)을 지우는 것뿐이다. 확정된 실패는 정리 작업만 지운다.
create policy password_failures_auth_delete on private.password_failures for delete to gym_auth
  using (status = 'pending');

-- -------------------------------------------------------------------------------------
-- 4. 주체 전달(D3). Spring 이 거래 안에서 set_config('gym.actor_account_id'|'gym.actor_session_id', 값, true)로 넣는다.
--    거래가 끝나면 값은 빈 문자열이 되므로 빈 값·NULL·형식 오류는 모두 GA001 로 거절한다. 전환 전 request.jwt 읽기를 대체.
--    상속(SECURITY INVOKER), 소유 gym_deploy. EXECUTE 는 진입 함수 소유자(지금은 gym_auth)만.
--    출력 이름 user_id·session_id 는 전환 전 함수와 같게 두어 옮겨 올 호출부(select ra.user_id, ra.session_id)를 그대로 쓴다.
--    전환 전과 달리 값이 없으면 NULL 을 돌려주지 않고 거절한다(05 1장 2, 06 함수 표).
-- -------------------------------------------------------------------------------------
create function private.request_actor(out user_id uuid, out session_id uuid)
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_account text := pg_catalog.current_setting('gym.actor_account_id', true);
  v_session text := pg_catalog.current_setting('gym.actor_session_id', true);
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_account is null or v_session is null
     or pg_catalog.lower(v_account) !~ v_uuid or pg_catalog.lower(v_session) !~ v_uuid then
    raise exception 'request_actor: 주체 설정값 없음 또는 형식 오류' using errcode = 'GA001';
  end if;
  user_id := v_account::uuid;
  session_id := v_session::uuid;
end $$;
revoke all on function private.request_actor() from public;
grant execute on function private.request_actor() to gym_auth;
grant execute on function private.lock_namespace(text), private.account_lock_key(uuid), private.lock_account(uuid),
  private.hash_lock_key(bytea) to gym_auth;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. 인증 진입 함수(소유 gym_auth, SECURITY DEFINER). local-setup 작성 규칙: 배포 역할 외 소유자가 private 에
--    함수를 만들 때는 같은 거래 안에서 private CREATE 를 임시로 주고 회수한다.
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant create on schema private to gym_auth;
reset role;

set role gym_auth;

-- 내부: 주체의 유효 세션 행(같은 계정·대상·미만료)을 읽는다. 없으면 GA001. gym_auth 함수끼리만 쓴다.
create function private.auth_actor_session(p_now timestamptz, p_audience text, p_for_update boolean)
  returns private.auth_sessions
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  a record;
  s private.auth_sessions;
begin
  if p_now is null or p_audience is null then
    raise exception 'auth_actor_session: 인자 누락' using errcode = 'GA002';
  end if;
  select * into a from private.request_actor();
  if p_for_update then
    select * into s from private.auth_sessions
     where id = a.session_id and account_id = a.user_id for update;
  else
    select * into s from private.auth_sessions
     where id = a.session_id and account_id = a.user_id;
  end if;
  if s.id is null or s.audience <> p_audience or s.expires_at <= p_now then
    raise exception 'auth_actor_session: 세션 없음' using errcode = 'GA001';
  end if;
  return s;
end $$;
revoke all on function private.auth_actor_session(timestamptz, text, boolean) from public;

-- 내부: 새 세션과 첫 갱신 토큰을 만든다. 호출부가 계정 잠금을 잡은 뒤 부른다.
create function private.auth_open_session(
    p_account_id uuid, p_otp_purpose text, p_password_verified boolean, p_refresh_hash bytea,
    p_now timestamptz, p_ttl_seconds integer,
    out session_id uuid, out session_expires_at timestamptz)
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_ttl_seconds is null or p_ttl_seconds <= 0 or p_refresh_hash is null then
    raise exception 'auth_open_session: 인자 오류' using errcode = 'GA002';
  end if;
  session_expires_at := p_now + pg_catalog.make_interval(secs => p_ttl_seconds);
  insert into private.auth_sessions (account_id, audience, otp_purpose, otp_verified_at, password_verified_at,
                                     last_active_at, expires_at)
  values (p_account_id, 'member_app', p_otp_purpose,
          case when p_otp_purpose is null then null else p_now end,
          case when p_password_verified then p_now else null end,
          p_now, session_expires_at)
  returning id into session_id;
  insert into private.auth_refresh_tokens (session_id, token_hash, expires_at)
  values (session_id, p_refresh_hash, session_expires_at);
  update private.accounts set last_sign_in_at = p_now where id = p_account_id;
end $$;
revoke all on function private.auth_open_session(uuid, text, boolean, bytea, timestamptz, integer) from public;

-- A1 인증번호 발송 기록. result: sent / rate_limited(retry_after_seconds 동반) / not_registered.
--   change_phone: 주체의 유효 세션 필요(GA001), 새 번호를 다른 계정이 쓰면 GA002. 최근 비밀번호 확인(10분)은
--   Spring 이 같은 요청에서 먼저 판정한다.
--   제한(D10): 같은 번호·같은 목적 재요청 간격, 번호별·IP별·전체 창 내 요청 수, 번호별·전체 24시간 상한.
--   제한 검사는 가입 여부 판정보다 먼저 한다. reset 인데 그 번호의 member 계정이 없으면 발송하지 않고
--   outcome=not_registered 행을 남긴 뒤 not_registered 를 돌려준다(커밋). 그래서 거절된 찾기 요청도 위 제한에 모두 센다.
create function private.auth_issue_otp(
    p_phone text, p_purpose text, p_code_hash bytea, p_ip_hash bytea, p_now timestamptz,
    p_ttl_seconds integer, p_resend_seconds integer,
    p_phone_window_seconds integer, p_phone_window_max integer,
    p_ip_window_seconds integer, p_ip_window_max integer,
    p_global_window_seconds integer, p_global_window_max integer,
    p_phone_daily_max integer, p_global_daily_max integer)
  returns table (result text, retry_after_seconds integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_last timestamptz;
  v_oldest timestamptz;
  v_count integer;
  v_wait numeric;
  v_day constant interval := interval '24 hours';
  v_now timestamptz;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$' or p_purpose is null
     or p_purpose not in ('sign_in', 'reset', 'change_phone') or p_code_hash is null or p_now is null
     or p_ttl_seconds is null or p_ttl_seconds <= 0 or p_resend_seconds is null or p_resend_seconds < 0
     or p_phone_window_seconds is null or p_phone_window_max is null
     or p_ip_window_seconds is null or p_ip_window_max is null
     or p_global_window_seconds is null or p_global_window_max is null
     or p_phone_daily_max is null or p_global_daily_max is null
     or (p_ip_hash is not null and pg_catalog.octet_length(p_ip_hash) <> 32) then
    raise exception 'auth_issue_otp: 인자 오류' using errcode = 'GA002';
  end if;

  -- 같은 번호의 발송·확인을 직렬화한다(번호 뒤 8자리 키). 이어서 같은 IP 의 발송을 직렬화한다(IP 해시 앞 4바이트 키).
  -- 순서는 항상 번호 → IP 다. 그래서 서로 다른 번호로 같은 IP 에서 동시에 요청해도 IP별 상한을 넘지 않는다.
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.substr(p_phone, 5)::integer);
  if p_ip_hash is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_ip'), private.hash_lock_key(p_ip_hash));
  end if;

  -- 번호 변경은 로그인한 회원만 요청할 수 있다(세션 없으면 제한 집계 전에 GA001).
  if p_purpose = 'change_phone' then
    perform private.auth_actor_session(p_now, 'member_app', false);
  end if;

  -- 제한 판정 시각(머리말): 잠금을 잡은 뒤 이 번호·이 IP 의 기존 행(p_now + 5분 이하) 최대 시각까지 올린다.
  --   아래 판정·기록은 모두 v_now 로 한다. 전체 창은 잠금으로 묶이지 않아 이 보정과 무관하게 넘칠 수 있다.
  v_now := greatest(p_now,
    (select max(o.sent_at) from private.otp_challenges o
      where o.phone = p_phone and o.sent_at <= p_now + interval '5 minutes'),
    (select max(o.sent_at) from private.otp_challenges o
      where p_ip_hash is not null and o.client_ip_hash = p_ip_hash and o.sent_at <= p_now + interval '5 minutes'));

  -- 재요청 간격(같은 번호·같은 목적, 01 9장). 거절 행(not_registered)도 센다.
  select max(o.sent_at) into v_last from private.otp_challenges o
   where o.phone = p_phone and o.purpose = p_purpose and o.sent_at <= v_now;
  if v_last is not null and v_last + pg_catalog.make_interval(secs => p_resend_seconds) > v_now then
    v_wait := extract(epoch from (v_last + pg_catalog.make_interval(secs => p_resend_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;

  -- 번호별 창
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.phone = p_phone and o.sent_at > v_now - pg_catalog.make_interval(secs => p_phone_window_seconds)
     and o.sent_at <= v_now;
  if v_count >= p_phone_window_max then
    v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_phone_window_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  -- 번호별 24시간 상한
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.phone = p_phone and o.sent_at > v_now - v_day and o.sent_at <= v_now;
  if v_count >= p_phone_daily_max then
    v_wait := extract(epoch from (v_oldest + v_day - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  -- IP별 창(IP 를 모르면 건너뛴다)
  if p_ip_hash is not null then
    select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
     where o.client_ip_hash = p_ip_hash
       and o.sent_at > v_now - pg_catalog.make_interval(secs => p_ip_window_seconds) and o.sent_at <= v_now;
    if v_count >= p_ip_window_max then
      v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_ip_window_seconds) - v_now));
      return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
      return;
    end if;
  end if;
  -- 전체 창과 전체 24시간 상한(여러 번호·여러 IP 의 동시 요청은 번호·IP 잠금으로 묶이지 않아 경합 수만큼 넘칠 수 있다)
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.sent_at > v_now - pg_catalog.make_interval(secs => p_global_window_seconds) and o.sent_at <= v_now;
  if v_count >= p_global_window_max then
    v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_global_window_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.sent_at > v_now - v_day and o.sent_at <= v_now;
  if v_count >= p_global_daily_max then
    v_wait := extract(epoch from (v_oldest + v_day - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;

  -- 가입 여부 판정은 제한을 통과한 요청에만 한다.
  if p_purpose = 'reset' then
    if not exists (select 1 from private.accounts a where a.phone = p_phone and a.kind = 'member') then
      insert into private.otp_challenges (phone, purpose, outcome, code_hash, client_ip_hash, sent_at, expires_at)
      values (p_phone, p_purpose, 'not_registered', null, p_ip_hash, v_now,
              v_now + pg_catalog.make_interval(secs => p_ttl_seconds));
      return query select 'not_registered'::text, null::integer;
      return;
    end if;
  elsif p_purpose = 'change_phone' then
    if exists (select 1 from private.accounts a where a.phone = p_phone) then
      raise exception 'auth_issue_otp: 이미 등록된 번호' using errcode = 'GA002';
    end if;
  end if;

  insert into private.otp_challenges (phone, purpose, outcome, code_hash, client_ip_hash, sent_at, expires_at)
  values (p_phone, p_purpose, 'sent', p_code_hash, p_ip_hash, v_now,
          v_now + pg_catalog.make_interval(secs => p_ttl_seconds));
  -- 미완료 정리 기준(04 31 last_otp_sent_at). 번호 변경의 새 번호는 계정이 없어 0건이다.
  update private.accounts set last_otp_sent_at = v_now where phone = p_phone;
  return query select 'sent'::text, null::integer;
end $$;

-- A2 인증번호 확인. result: ok / invalid / expired / attempts_exceeded / not_registered.
--   같은 번호·같은 목적의 가장 최근 발송 건(outcome=sent)만 본다(다른 목적의 인증번호는 쓸 수 없다). change_phone 은 A6 단계라 GA002.
--   오입력도 attempts 를 1 늘려 커밋해야 하므로 오류를 내지 않는다. 성공하면 같은 거래에서 계정·세션을 처리한다.
create function private.auth_verify_otp(
    p_phone text, p_purpose text, p_code_hash bytea, p_now timestamptz, p_max_attempts integer,
    p_refresh_hash bytea, p_session_ttl_seconds integer)
  returns table (result text, account_id uuid, session_id uuid, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  c private.otp_challenges;
  v_account uuid;
  s record;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$' or p_purpose is null or p_purpose not in ('sign_in', 'reset')
     or p_code_hash is null or p_now is null or p_max_attempts is null or p_max_attempts <= 0 then
    raise exception 'auth_verify_otp: 인자 오류' using errcode = 'GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.substr(p_phone, 5)::integer);

  -- 행 잠금(FOR UPDATE)을 쓰지 않는다: UPDATE 정책(consumed_at IS NULL)이 잠금 조회에도 적용되어 소진된 최신 건을
  -- 건너뛰고 더 오래된 건을 고르게 되기 때문이다. 같은 번호의 쓰기는 위 번호 잠금으로 이미 직렬화된다.
  select * into c from private.otp_challenges o
   where o.phone = p_phone and o.purpose = p_purpose and o.outcome = 'sent' order by o.sent_at desc limit 1;
  if c.id is null or c.consumed_at is not null then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if c.expires_at <= p_now then
    return query select 'expired'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if c.attempts >= p_max_attempts then
    return query select 'attempts_exceeded'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if c.code_hash <> p_code_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = c.id;
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  update private.otp_challenges set attempts = attempts + 1, consumed_at = p_now where id = c.id;

  select a.id into v_account from private.accounts a where a.phone = p_phone;
  if v_account is null then
    if p_purpose = 'reset' then
      return query select 'not_registered'::text, null::uuid, null::uuid, null::timestamptz;
      return;
    end if;
    -- 가입: 번호가 확인된 계정(비밀번호 없음)을 만든다(01 9장 가입 절차 3, 제안안을 이 단계에서 확정).
    insert into private.accounts (kind, phone) values ('member', p_phone) on conflict do nothing;
    select a.id into v_account from private.accounts a where a.phone = p_phone;
  end if;

  -- 계정 단위 잠금 뒤 재확인(D4). 비밀번호 설정·다른 세션 삭제와 직렬화한다.
  perform private.lock_account(v_account);
  if not exists (select 1 from private.accounts a where a.id = v_account and a.phone = p_phone) then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  select * into s from private.auth_open_session(v_account, p_purpose, false, p_refresh_hash, p_now, p_session_ttl_seconds);
  return query select 'ok'::text, v_account, s.session_id, s.session_expires_at;
end $$;

-- A3 비교 대상 조회(1단계 예약 뒤): 번호의 member 계정과 비밀번호 해시(비밀번호 설정된 계정만). 없으면 0행.
--   해시 검증은 Spring PasswordEncoder 가 한다(06 31 "비밀번호 해시는 인증 처리만 R").
create function private.auth_password_candidate(p_phone text)
  returns table (account_id uuid, password_hash text, password_changed_at timestamptz)
  language sql stable security definer set search_path = '' as $$
  select a.id, a.password_hash, a.password_changed_at from private.accounts a
   where a.phone = p_phone and a.kind = 'member' and a.password_hash is not null
$$;

-- A3 3단계(성공 확정): 계정 잠금 뒤 비밀번호가 확인 시점과 같은지 다시 보고 세션을 연다.
--   p_attempt_id 는 1단계(auth_login_attempt_begin)의 예약이다. 그 번호의 결과 미정 예약이어야 하고, 지운다(성공은 실패로
--   남기지 않는다). 예약이 없거나 번호가 다르면 0행이고 아무것도 바꾸지 않는다(예약은 실패로 남는다).
--   비밀번호가 그사이 바뀌었으면 예약만 지우고 0행(로그인 실패, 틀린 비밀번호가 아니므로 실패로 세지 않는다).
--   성공하면 같은 거래에서 그 번호의 미해제 확정 실패(35)를 해제해 연속 실패 수를 0 으로 되돌린다.
create function private.auth_open_password_session(
    p_attempt_id uuid, p_account_id uuid, p_password_changed_at timestamptz, p_refresh_hash bytea,
    p_now timestamptz, p_session_ttl_seconds integer)
  returns table (session_id uuid, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_phone text;
  v_same boolean;
  v_deleted integer;
  v_now timestamptz;
begin
  if p_attempt_id is null or p_account_id is null or p_password_changed_at is null or p_now is null then
    raise exception 'auth_open_password_session: 인자 오류' using errcode = 'GA002';
  end if;
  perform private.lock_account(p_account_id);
  select a.phone, (a.password_hash is not null and a.password_changed_at = p_password_changed_at)
    into v_phone, v_same
    from private.accounts a where a.id = p_account_id and a.kind = 'member';
  if v_phone is null then
    return;
  end if;
  delete from private.password_failures f
   where f.id = p_attempt_id and f.kind = 'login' and f.phone = v_phone and f.status = 'pending';
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 or not v_same then
    return;
  end if;
  -- 해제는 확정된 실패(failed)만 한다. 동시에 들어와 아직 비교 중인 다른 예약(pending)은 남겨 결과대로 센다
  -- (성공 뒤에도 잠금 시간 안의 틀린 비교가 5건을 넘지 않게). 해제 시각은 해제할 행의 최대 시각까지 올린다(머리말).
  v_now := greatest(p_now, (select max(f.failed_at) from private.password_failures f
                             where f.kind = 'login' and f.phone = v_phone and f.cleared_at is null
                               and f.status = 'failed' and f.failed_at <= p_now + interval '5 minutes'));
  update private.password_failures f set cleared_at = v_now
   where f.kind = 'login' and f.phone = v_phone and f.cleared_at is null and f.status = 'failed'
     and f.failed_at <= v_now;
  return query select o.session_id, o.session_expires_at
    from private.auth_open_session(p_account_id, null, true, p_refresh_hash, p_now, p_session_ttl_seconds) o;
end $$;

-- 내부: 비밀번호 실패 제한의 판정 시각(머리말 "제한 판정 시각"). greatest(p_now, 대상(login 은 번호의 미해제 행과
--   IP 의 행, password_check 는 세션의 행) 가운데 p_now + 5분 이하인 행의 최대 failed_at). 1단계는 키 잠금을 잡은 뒤
--   부르므로 키별 행 시각이 단조 증가한다. 2단계(fail)는 잠금 없이 응답(failed/locked)만 정하는 데 쓴다.
create function private.auth_failure_now(
    p_kind text, p_phone text, p_session_id uuid, p_ip_hash bytea, p_now timestamptz)
  returns timestamptz
  language sql stable security invoker set search_path = '' as $$
  select greatest(p_now,
    (select max(f.failed_at) from private.password_failures f
      where p_kind = 'login' and p_phone is not null and f.kind = 'login' and f.phone = p_phone
        and f.cleared_at is null and f.failed_at <= p_now + interval '5 minutes'),
    (select max(f.failed_at) from private.password_failures f
      where p_kind = 'login' and p_ip_hash is not null and f.kind = 'login' and f.client_ip_hash = p_ip_hash
        and f.failed_at <= p_now + interval '5 minutes'),
    (select max(f.failed_at) from private.password_failures f
      where p_kind = 'password_check' and p_session_id is not null and f.kind = 'password_check'
        and f.session_id = p_session_id and f.failed_at <= p_now + interval '5 minutes'))
$$;
revoke all on function private.auth_failure_now(text, text, uuid, bytea, timestamptz) from public;

-- 내부: 비밀번호 실패 잠금 판정(35, 사용자 결정 2026-12-20). 잠겼으면 다시 시도할 수 있기까지 남은 초, 아니면 NULL.
--   35 의 행은 확정된 실패와 결과 미정 예약뿐이므로(맞은 예약은 지운다) 둘 다 실패로 센다.
--   대상(login 은 번호, password_check 는 세션)의 미해제 행이 p_max_failures 이상이고 마지막 행 뒤
--   p_lock_seconds 가 지나지 않았으면 잠김. login 은 IP별 창 내 행 수가 p_ip_window_max 이상이어도 잠김(창이 빌 때까지).
--   계정 존재 여부는 보지 않는다(없는 번호도 같은 판정).
create function private.auth_failure_lock(
    p_kind text, p_phone text, p_session_id uuid, p_ip_hash bytea, p_now timestamptz,
    p_max_failures integer, p_lock_seconds integer, p_ip_window_seconds integer, p_ip_window_max integer)
  returns integer
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_count integer;
  v_last timestamptz;
  v_oldest timestamptz;
  v_retry integer;
  v_now timestamptz;
begin
  v_now := private.auth_failure_now(p_kind, p_phone, p_session_id, p_ip_hash, p_now);
  if p_phone is not null or p_session_id is not null then
    select count(*), max(f.failed_at) into v_count, v_last from private.password_failures f
     where f.kind = p_kind and f.cleared_at is null and f.failed_at <= v_now
       and ((p_kind = 'login' and f.phone = p_phone) or (p_kind = 'password_check' and f.session_id = p_session_id));
    if v_count >= p_max_failures and v_last + pg_catalog.make_interval(secs => p_lock_seconds) > v_now then
      v_retry := greatest(1, pg_catalog.ceil(extract(epoch from (
                   v_last + pg_catalog.make_interval(secs => p_lock_seconds) - v_now))))::integer;
    end if;
  end if;
  if p_kind = 'login' and p_ip_hash is not null then
    select count(*), min(f.failed_at) into v_count, v_oldest from private.password_failures f
     where f.kind = 'login' and f.client_ip_hash = p_ip_hash
       and f.failed_at > v_now - pg_catalog.make_interval(secs => p_ip_window_seconds) and f.failed_at <= v_now;
    if v_count >= p_ip_window_max then
      v_retry := greatest(coalesce(v_retry, 1), pg_catalog.ceil(extract(epoch from (
                   v_oldest + pg_catalog.make_interval(secs => p_ip_window_seconds) - v_now)))::integer);
    end if;
  end if;
  return v_retry;
end $$;
revoke all on function private.auth_failure_lock(text, text, uuid, bytea, timestamptz, integer, integer, integer, integer)
  from public;

-- A3 1단계(예약): 비밀번호를 비교하기 전에 잠금을 판정하고 시도를 예약한다. result: ok(attempt_id 동반) /
--   locked(retry_after_seconds 동반, 기록하지 않음).
--   같은 번호(login_phone) → 같은 IP(login_ip) 순서로 advisory 잠금을 잡고 판정과 예약 행(status=pending) 삽입을 이
--   짧은 거래에서 끝낸다. 예약도 실패로 세므로 동시에 들어와도 잠금 시간 안에 비교로 넘어가는 요청은 번호별
--   p_max_failures 건, IP별 창 안 p_ip_window_max 건을 넘지 않는다. 잠금 시간이 끝난 뒤의 첫 시도는 이전 행을 해제하고
--   1 부터 다시 센다. 비밀번호 비교(bcrypt)는 이 거래가 끝난 뒤 Spring 이 하고 2단계(fail) 또는 3단계(open)로 확정한다.
--   p_phone 은 정규화 번호 또는 NULL(형식이 틀린 입력. 이때는 IP 잠금과 IP별 제한만). 없는 번호도 같은 경로다.
create function private.auth_login_attempt_begin(
    p_phone text, p_ip_hash bytea, p_now timestamptz, p_max_failures integer, p_lock_seconds integer,
    p_ip_window_seconds integer, p_ip_window_max integer)
  returns table (result text, retry_after_seconds integer, attempt_id uuid)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_count integer;
  v_last timestamptz;
  v_retry integer;
  v_id uuid;
  v_now timestamptz;
begin
  if (p_phone is not null and p_phone !~ '^8210[0-9]{8}$')
     or (p_ip_hash is not null and pg_catalog.octet_length(p_ip_hash) <> 32) or p_now is null
     or p_max_failures is null or p_max_failures <= 0 or p_lock_seconds is null or p_lock_seconds <= 0
     or p_ip_window_seconds is null or p_ip_window_seconds <= 0 or p_ip_window_max is null or p_ip_window_max <= 0 then
    raise exception 'auth_login_attempt_begin: 인자 오류' using errcode = 'GA002';
  end if;
  if p_phone is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('login_phone'),
                                             pg_catalog.substr(p_phone, 5)::integer);
  end if;
  if p_ip_hash is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('login_ip'), private.hash_lock_key(p_ip_hash));
  end if;
  -- 판정·예약 시각은 잠금을 잡은 뒤의 판정 시각(머리말)이다. 먼저 예약된 행보다 이르지 않다.
  v_now := private.auth_failure_now('login', p_phone, null, p_ip_hash, p_now);
  if p_phone is not null then
    select count(*), max(f.failed_at) into v_count, v_last from private.password_failures f
     where f.kind = 'login' and f.phone = p_phone and f.cleared_at is null and f.failed_at <= v_now;
    if v_count >= p_max_failures and v_last + pg_catalog.make_interval(secs => p_lock_seconds) <= v_now then
      update private.password_failures f set cleared_at = v_now
       where f.kind = 'login' and f.phone = p_phone and f.cleared_at is null and f.failed_at <= v_now;
    end if;
  end if;
  v_retry := private.auth_failure_lock('login', p_phone, null, p_ip_hash, v_now, p_max_failures, p_lock_seconds,
                                       p_ip_window_seconds, p_ip_window_max);
  if v_retry is not null then
    return query select 'locked'::text, v_retry, null::uuid;
    return;
  end if;
  insert into private.password_failures (kind, phone, session_id, client_ip_hash, failed_at)
  values ('login', p_phone, null, p_ip_hash, v_now)
  returning id into v_id;
  return query select 'ok'::text, null::integer, v_id;
end $$;

-- A3 2단계(실패 확정): 비밀번호가 틀린 예약을 failed 로 확정한다. result: failed / locked(이번 실패로 상한에 닿았거나
--   동시에 들어온 다른 예약까지 세어 상한에 닿음, retry_after_seconds 동반). 결과 미정 login 예약이 아니면 GA002.
create function private.auth_login_attempt_fail(
    p_attempt_id uuid, p_now timestamptz, p_max_failures integer, p_lock_seconds integer,
    p_ip_window_seconds integer, p_ip_window_max integer)
  returns table (result text, retry_after_seconds integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_phone text;
  v_ip bytea;
  v_found boolean;
  v_retry integer;
begin
  if p_attempt_id is null or p_now is null or p_max_failures is null or p_max_failures <= 0
     or p_lock_seconds is null or p_lock_seconds <= 0 or p_ip_window_seconds is null or p_ip_window_seconds <= 0
     or p_ip_window_max is null or p_ip_window_max <= 0 then
    raise exception 'auth_login_attempt_fail: 인자 오류' using errcode = 'GA002';
  end if;
  update private.password_failures f set status = 'failed'
   where f.id = p_attempt_id and f.kind = 'login' and f.status = 'pending'
   returning f.phone, f.client_ip_hash, true into v_phone, v_ip, v_found;
  if v_found is null then
    raise exception 'auth_login_attempt_fail: 결과 미정 예약 없음' using errcode = 'GA002';
  end if;
  v_retry := private.auth_failure_lock('login', v_phone, null, v_ip, p_now, p_max_failures, p_lock_seconds,
                                       p_ip_window_seconds, p_ip_window_max);
  return query select case when v_retry is null then 'failed' else 'locked' end, v_retry;
end $$;

-- 매 요청 세션 검사(D9). 주체 설정값의 세션이 살아 있고 같은 계정·대상인지 확인하고 판정에 필요한 시각을 돌려준다.
--   last_active_at 은 1분 넘게 지났을 때만 갱신한다(관리자 자동 로그아웃 U16 판정용, 쓰기 횟수 절약).
create function private.auth_current_session(p_now timestamptz, p_audience text)
  returns table (account_id uuid, session_id uuid, account_kind text, otp_purpose text,
                 otp_verified_at timestamptz, password_verified_at timestamptz, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.auth_sessions;
  v_kind text;
begin
  s := private.auth_actor_session(p_now, p_audience, false);
  select a.kind into v_kind from private.accounts a where a.id = s.account_id;
  if v_kind is null or (p_audience = 'member_app' and v_kind <> 'member') then
    raise exception 'auth_current_session: 계정 종류 불일치' using errcode = 'GA001';
  end if;
  if s.last_active_at < p_now - interval '1 minute' then
    update private.auth_sessions set last_active_at = p_now where id = s.id;
  end if;
  return query select s.account_id, s.id, v_kind, s.otp_purpose, s.otp_verified_at, s.password_verified_at, s.expires_at;
end $$;

-- 비밀번호 비교용: 주체 세션의 계정 비밀번호 해시와 세션의 인증번호·비밀번호 확인 근거(A4·password-check).
create function private.auth_session_password(p_now timestamptz)
  returns table (account_id uuid, session_id uuid, password_hash text, password_changed_at timestamptz,
                 otp_purpose text, otp_verified_at timestamptz, password_verified_at timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.auth_sessions;
begin
  s := private.auth_actor_session(p_now, 'member_app', false);
  return query select a.id, s.id, a.password_hash, a.password_changed_at, s.otp_purpose, s.otp_verified_at,
                      s.password_verified_at
    from private.accounts a where a.id = s.account_id and a.kind = 'member';
end $$;

-- A4 비밀번호 설정. 이 세션에서 최근 인증번호 확인(p_otp_window_seconds, 가입·찾기) 또는 최근 비밀번호 확인
--   (p_password_window_seconds, 로그인 상태 변경. 사용자 결정 2026-12-20)이 있어야 한다(둘 다 없으면 GA003).
--   계정 잠금 뒤 비밀번호가 확인 시점(p_expected_changed_at)과 같은지 재확인(다르면 GA005).
--   같은 거래에서 그 계정의 다른 세션을 모두 지우고 이 세션은 남긴다(01 9장, 사용자 결정 2026-12-20). 지운 수를 돌려준다.
create function private.auth_set_password(
    p_password_hash text, p_expected_changed_at timestamptz, p_now timestamptz, p_otp_window_seconds integer,
    p_password_window_seconds integer)
  returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  a record;
  s private.auth_sessions;
  v_deleted integer;
begin
  if p_password_hash is null or pg_catalog.length(p_password_hash) = 0 or p_now is null
     or p_otp_window_seconds is null or p_otp_window_seconds <= 0
     or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'auth_set_password: 인자 오류' using errcode = 'GA002';
  end if;
  select * into a from private.request_actor();
  perform private.lock_account(a.user_id);
  s := private.auth_actor_session(p_now, 'member_app', true);
  -- 판정 경계는 Spring RecentAuthentication 과 같다(확인 시각 ≤ 지금, 지난 시간 < 허용 시간).
  if not ((s.otp_verified_at is not null and s.otp_verified_at <= p_now
           and s.otp_verified_at > p_now - pg_catalog.make_interval(secs => p_otp_window_seconds))
          or (s.password_verified_at is not null and s.password_verified_at <= p_now
              and s.password_verified_at > p_now - pg_catalog.make_interval(secs => p_password_window_seconds))) then
    raise exception 'auth_set_password: 최근 인증번호·비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  if not exists (select 1 from private.accounts x where x.id = s.account_id and x.kind = 'member'
                   and x.password_changed_at is not distinct from p_expected_changed_at) then
    raise exception 'auth_set_password: 비밀번호가 바뀜' using errcode = 'GA005';
  end if;
  update private.accounts set password_hash = p_password_hash, password_changed_at = p_now where id = s.account_id;
  delete from private.auth_sessions where account_id = s.account_id and id <> s.id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;

-- password-check 3단계(성공 확정): 같은 세션의 password_verified_at 만 기록한다(사용자 결정 2026-12-20).
--   p_attempt_id 는 1단계(auth_password_check_begin)의 이 세션 예약이어야 하고, 지운다(성공은 실패로 남기지 않는다).
--   예약이 없으면 NULL 이고 아무것도 바꾸지 않는다. 비밀번호가 확인 시점과 달라졌으면 예약만 지우고 NULL(기록 안 함).
--   기록한 시각을 돌려준다. 같은 거래에서 이 세션의 미해제 확정 실패(35)를 해제한다(비교 중인 다른 예약은 남긴다).
create function private.auth_mark_password_verified(
    p_attempt_id uuid, p_expected_changed_at timestamptz, p_now timestamptz)
  returns timestamptz
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
  v_deleted integer;
  v_now timestamptz;
begin
  if p_attempt_id is null or p_expected_changed_at is null or p_now is null then
    raise exception 'auth_mark_password_verified: 인자 오류' using errcode = 'GA002';
  end if;
  s := private.auth_actor_session(p_now, 'member_app', true);
  delete from private.password_failures f
   where f.id = p_attempt_id and f.kind = 'password_check' and f.session_id = s.id and f.status = 'pending';
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    return null;
  end if;
  if not exists (select 1 from private.accounts x where x.id = s.account_id and x.kind = 'member'
                   and x.password_changed_at = p_expected_changed_at) then
    return null;
  end if;
  update private.auth_sessions set password_verified_at = p_now where id = s.id;
  -- A3 성공과 같이 확정된 실패만 해제하고, 해제 시각은 해제할 행의 최대 시각까지 올린다(머리말).
  v_now := greatest(p_now, (select max(f.failed_at) from private.password_failures f
                             where f.kind = 'password_check' and f.session_id = s.id and f.cleared_at is null
                               and f.status = 'failed' and f.failed_at <= p_now + interval '5 minutes'));
  update private.password_failures f set cleared_at = v_now
   where f.kind = 'password_check' and f.session_id = s.id and f.cleared_at is null and f.status = 'failed'
     and f.failed_at <= v_now;
  return p_now;
end $$;

-- password-check 1단계(예약, 사용자 결정 2026-12-20): 비밀번호를 비교하기 전에 주체 세션의 잠금을 판정하고 시도를
--   예약한다. result: ok(attempt_id 동반) / locked(retry_after_seconds 동반, 기록하지 않음).
--   세션 행 잠금(FOR UPDATE)으로 같은 세션의 예약을 직렬화한다(advisory 이름 공간을 따로 두지 않는다). 예약도 실패로
--   세므로 동시에 들어와도 잠금 시간 안에 비교로 넘어가는 요청은 세션별 p_max_failures 건을 넘지 않는다.
--   잠금 시간이 끝난 뒤의 첫 시도는 이전 행을 해제하고 1 부터 다시 센다.
create function private.auth_password_check_begin(p_now timestamptz, p_max_failures integer, p_lock_seconds integer)
  returns table (result text, retry_after_seconds integer, attempt_id uuid)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
  v_count integer;
  v_last timestamptz;
  v_retry integer;
  v_id uuid;
  v_now timestamptz;
begin
  if p_now is null or p_max_failures is null or p_max_failures <= 0 or p_lock_seconds is null or p_lock_seconds <= 0 then
    raise exception 'auth_password_check_begin: 인자 오류' using errcode = 'GA002';
  end if;
  s := private.auth_actor_session(p_now, 'member_app', true);
  -- 세션 행 잠금 뒤의 판정 시각(머리말)으로 판정·해제·예약한다.
  v_now := private.auth_failure_now('password_check', null, s.id, null, p_now);
  select count(*), max(f.failed_at) into v_count, v_last from private.password_failures f
   where f.kind = 'password_check' and f.session_id = s.id and f.cleared_at is null and f.failed_at <= v_now;
  if v_count >= p_max_failures and v_last + pg_catalog.make_interval(secs => p_lock_seconds) <= v_now then
    update private.password_failures f set cleared_at = v_now
     where f.kind = 'password_check' and f.session_id = s.id and f.cleared_at is null and f.failed_at <= v_now;
  end if;
  v_retry := private.auth_failure_lock('password_check', null, s.id, null, v_now, p_max_failures, p_lock_seconds, 1, 1);
  if v_retry is not null then
    return query select 'locked'::text, v_retry, null::uuid;
    return;
  end if;
  insert into private.password_failures (kind, phone, session_id, client_ip_hash, failed_at)
  values ('password_check', null, s.id, null, v_now)
  returning id into v_id;
  return query select 'ok'::text, null::integer, v_id;
end $$;

-- password-check 2단계(실패 확정): 이 세션의 결과 미정 예약을 failed 로 확정한다. result: failed / locked
--   (retry_after_seconds 동반). 이 세션의 결과 미정 예약이 아니면 GA002.
create function private.auth_password_check_fail(
    p_attempt_id uuid, p_now timestamptz, p_max_failures integer, p_lock_seconds integer)
  returns table (result text, retry_after_seconds integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
  v_found boolean;
  v_retry integer;
begin
  if p_attempt_id is null or p_now is null or p_max_failures is null or p_max_failures <= 0
     or p_lock_seconds is null or p_lock_seconds <= 0 then
    raise exception 'auth_password_check_fail: 인자 오류' using errcode = 'GA002';
  end if;
  s := private.auth_actor_session(p_now, 'member_app', false);
  update private.password_failures f set status = 'failed'
   where f.id = p_attempt_id and f.kind = 'password_check' and f.session_id = s.id and f.status = 'pending'
   returning true into v_found;
  if v_found is null then
    raise exception 'auth_password_check_fail: 결과 미정 예약 없음' using errcode = 'GA002';
  end if;
  v_retry := private.auth_failure_lock('password_check', null, s.id, null, p_now, p_max_failures, p_lock_seconds, 1, 1);
  return query select case when v_retry is null then 'failed' else 'locked' end, v_retry;
end $$;

-- A5 갱신 토큰 회전(D9). result: ok / invalid / reused.
--   쓰인 토큰이 다시 오면 그 세션을 지워 모든 갱신 토큰을 무효로 한다(reused, 커밋해야 하므로 오류를 내지 않는다).
--   회전 직후 응답 유실을 위한 허용 간격은 두지 않는다(04 33 미정 항목을 가장 보수적으로 확정).
--   성공하면 세션 만료를 새 갱신 토큰 만료로 늦춘다.
create function private.auth_rotate_refresh(
    p_token_hash bytea, p_new_hash bytea, p_now timestamptz, p_ttl_seconds integer)
  returns table (result text, account_id uuid, session_id uuid, session_expires_at timestamptz)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  t private.auth_refresh_tokens;
  s private.auth_sessions;
  v_expires timestamptz;
  v_marked integer;
begin
  if p_token_hash is null or p_new_hash is null or p_now is null or p_ttl_seconds is null or p_ttl_seconds <= 0 then
    raise exception 'auth_rotate_refresh: 인자 오류' using errcode = 'GA002';
  end if;
  -- 잠금 없이 읽는다(UPDATE 정책 used_at IS NULL 이 FOR UPDATE 에도 적용되어 쓰인 토큰이 보이지 않게 되므로).
  select * into t from private.auth_refresh_tokens r where r.token_hash = p_token_hash;
  if t.id is null then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  if t.used_at is not null then
    delete from private.auth_sessions x where x.id = t.session_id;
    return query select 'reused'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  select * into s from private.auth_sessions x where x.id = t.session_id for update;
  if s.id is null or t.expires_at <= p_now or s.expires_at <= p_now or s.audience <> 'member_app' then
    return query select 'invalid'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  v_expires := p_now + pg_catalog.make_interval(secs => p_ttl_seconds);
  -- 조건부 갱신으로 한 번만 쓴다. 동시에 같은 토큰을 쓴 다른 요청이 먼저 커밋했으면 0건이고 재사용으로 본다.
  update private.auth_refresh_tokens set used_at = p_now where id = t.id and used_at is null;
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    delete from private.auth_sessions x where x.id = t.session_id;
    return query select 'reused'::text, null::uuid, null::uuid, null::timestamptz;
    return;
  end if;
  insert into private.auth_refresh_tokens (session_id, token_hash, expires_at) values (s.id, p_new_hash, v_expires);
  update private.auth_sessions set expires_at = v_expires, last_active_at = p_now where id = s.id;
  return query select 'ok'::text, s.account_id, s.id, v_expires;
end $$;

-- E1 로그아웃: 주체 세션 행을 지운다(33 은 연쇄). 이미 없으면 GA001(07 E1: 재전송의 SESSION_INVALID 는 완료로 본다).
--   기기 등록(23)·발송 대기(24) 삭제는 해당 표를 만드는 단계에서 같은 거래에 더한다.
create function private.auth_logout(p_now timestamptz)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
begin
  s := private.auth_actor_session(p_now, 'member_app', true);
  delete from private.auth_sessions where id = s.id;
end $$;

-- 내부 함수 네 개(auth_actor_session·auth_open_session·auth_failure_now·auth_failure_lock)는 PUBLIC 회수만
-- (gym_auth 함수 안에서 소유자 권한으로 호출). 진입 함수 14개는 gym_app 에만 EXECUTE.
revoke all on function
  private.auth_issue_otp(text, text, bytea, bytea, timestamptz, integer, integer, integer, integer, integer, integer,
                         integer, integer, integer, integer),
  private.auth_verify_otp(text, text, bytea, timestamptz, integer, bytea, integer),
  private.auth_password_candidate(text),
  private.auth_open_password_session(uuid, uuid, timestamptz, bytea, timestamptz, integer),
  private.auth_login_attempt_begin(text, bytea, timestamptz, integer, integer, integer, integer),
  private.auth_login_attempt_fail(uuid, timestamptz, integer, integer, integer, integer),
  private.auth_current_session(timestamptz, text),
  private.auth_session_password(timestamptz),
  private.auth_set_password(text, timestamptz, timestamptz, integer, integer),
  private.auth_mark_password_verified(uuid, timestamptz, timestamptz),
  private.auth_password_check_begin(timestamptz, integer, integer),
  private.auth_password_check_fail(uuid, timestamptz, integer, integer),
  private.auth_rotate_refresh(bytea, bytea, timestamptz, integer),
  private.auth_logout(timestamptz)
  from public;
grant execute on function
  private.auth_issue_otp(text, text, bytea, bytea, timestamptz, integer, integer, integer, integer, integer, integer,
                         integer, integer, integer, integer),
  private.auth_verify_otp(text, text, bytea, timestamptz, integer, bytea, integer),
  private.auth_password_candidate(text),
  private.auth_open_password_session(uuid, uuid, timestamptz, bytea, timestamptz, integer),
  private.auth_login_attempt_begin(text, bytea, timestamptz, integer, integer, integer, integer),
  private.auth_login_attempt_fail(uuid, timestamptz, integer, integer, integer, integer),
  private.auth_current_session(timestamptz, text),
  private.auth_session_password(timestamptz),
  private.auth_set_password(text, timestamptz, timestamptz, integer, integer),
  private.auth_mark_password_verified(uuid, timestamptz, timestamptz),
  private.auth_password_check_begin(timestamptz, integer, integer),
  private.auth_password_check_fail(uuid, timestamptz, integer, integer),
  private.auth_rotate_refresh(bytea, bytea, timestamptz, integer),
  private.auth_logout(timestamptz)
  to gym_app;
reset role;

-- private CREATE 임시 부여 회수, gym_app 에 private USAGE(인증 진입점. 31~35 표 권한은 없다, 06 역할 표 주석·N13)
set role gym_deploy;
revoke create on schema private from gym_auth;
grant usage on schema private to gym_app;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set false', current_user);
end $$;
