-- =====================================================================================
-- 8단계 여정 작업 2: 가입 전 공통 계약
--   표   02 app.terms, 25 app.command_results, 27 private.account_deletions, 28 api.app_versions
--   함수 O1 publish_terms, O4 release_version, 약관 대조(CI) terms_for_check,
--        01 is_registered, 02 signup_status, 유효 세션 검사 check_actor,
--        즉시 변경 04 update_profile(R·정규화·키 잠금·회원 잠금·25 단일 거래), X8 get_command_result(본인)
-- 근거: docs/plan/stages/08-backend.md 작업 2 행, docs/backend/04(02·25·27·28), 05 1~3절, 06 1~3절, 07 1~3·8절
-- 범위 결정(2026-12-17 오케스트레이터): 즉시 변경은 04 update_profile, 09 제외, 27 은 표만 만들고 쓰기 경로 없음,
--   check_actor 는 29·30·01·25·27 을 보고 04 관리자 매핑·08 등록 판정은 작업 4 에서 더한다.
-- 실행 기록: docs/backend/evidence/2026-12-17-journey-2.md
--
-- 실행 주체: postgres. 첫 마이그레이션(20261217035041)의 규칙을 그대로 따른다.
--   SET 켜기 → 작업 → 끄기(같은 파일·같은 거래), 역할별 전역 PUBLIC EXECUTE 회수는 SET ROLE 뒤,
--   api 는 배포 역할 소유 SECURITY INVOKER, private 진입점은 전용 소유자 SECURITY DEFINER + search_path='',
--   표는 ENABLE·FORCE RLS 와 선별 열 권한·대상 역할 정책.
--
-- 새 역할(모두 NOLOGIN·NOINHERIT·NOBYPASSRLS)
--   함수 소유자(정의자)
--     gym_actor_check        private.check_actor(검사 전용). 29·30·01·25·27 의 판정 열만 읽음
--     gym_registered_lookup  private.is_registered(공개 번호 검사). 01.phone 만 읽음
--     gym_member_read        본인 조회 진입점(signup_status, get_command_result). 25 읽기
--     gym_member_write       개인 변경 진입점(update_profile). 01 프로필 세 열 갱신, 25 추가
--     gym_terms_publish      O1 publish_terms. 02 추가
--     gym_release_publish    O4 release_version. 28 추가·갱신
--     gym_terms_check        약관 대조 작업용 terms_for_check. 02 대조 열 읽기
--   운영 실행 역할(06 운영과 서버 진입점: 각 행은 별도 역할이 전용 definer 만 실행. 로그인 수단은 운영 배포 때 정함)
--     gym_op_terms           publish_terms EXECUTE 만
--     gym_op_release         release_version EXECUTE 만
--     gym_op_terms_check     terms_for_check EXECUTE 만
--
-- 오류 표기
--   앱 RPC(api.*)는 07 1절 봉투 {ok,data,error:{code,retryable}} 를 jsonb 하나로 돌려준다.
--   운영 함수(O1·O4)는 내부 값을 돌려주고 업무 거절은 예외로 끝낸다: SQLSTATE GT400 = INVALID_INPUT, GT409 = STATE_CHANGED.
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 역할(있으면 속성만 확인)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_actor_check', 'gym_registered_lookup', 'gym_member_read', 'gym_member_write',
                           'gym_terms_publish', 'gym_release_publish', 'gym_terms_check',
                           'gym_op_terms', 'gym_op_release', 'gym_op_terms_check'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 %의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- [SET 켜기] 이 파일에서 SET ROLE 로 쓰는 역할만(배포 역할과 함수 소유자 7개). 13절 끝에서 끈다.
grant gym_deploy, gym_actor_check, gym_registered_lookup, gym_member_read, gym_member_write,
      gym_terms_publish, gym_release_publish, gym_terms_check
   to postgres with inherit false, set true;
-- 운영 실행 역할은 SET ROLE 하지 않지만 다른 gym 역할과 같은 평소 상태(명시 행 INHERIT·SET FALSE)를 둔다.
grant gym_op_terms, gym_op_release, gym_op_terms_check to postgres with inherit false, set false;

-- 함수를 만드는 새 역할별 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2, SET ROLE 뒤 실행)
set role gym_actor_check;       alter default privileges revoke execute on functions from public; reset role;
set role gym_registered_lookup; alter default privileges revoke execute on functions from public; reset role;
set role gym_member_read;       alter default privileges revoke execute on functions from public; reset role;
set role gym_member_write;      alter default privileges revoke execute on functions from public; reset role;
set role gym_terms_publish;     alter default privileges revoke execute on functions from public; reset role;
set role gym_release_publish;   alter default privileges revoke execute on functions from public; reset role;
set role gym_terms_check;       alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 스키마 권한
--    anon·authenticated: api 와 private 진입점 USAGE(06 배포 기준 3). 29~31 은 표 권한이 없고 FORCE RLS 라 계속 막힌다
--    (06 역할 표 아래 주의: 회귀 시험으로 다시 확인).
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant usage on schema private to anon, authenticated;
grant usage on schema private to gym_actor_check, gym_registered_lookup, gym_member_read, gym_member_write,
                                 gym_terms_publish, gym_release_publish, gym_terms_check,
                                 gym_op_terms, gym_op_release, gym_op_terms_check;
grant usage on schema app to gym_actor_check, gym_registered_lookup, gym_member_read, gym_member_write,
                             gym_terms_publish, gym_terms_check;
grant usage on schema api to gym_release_publish;
grant usage on schema core to gym_member_write;

-- -------------------------------------------------------------------------------------
-- 3. 02 terms(추가형). 원문 변경은 새 행. U(kind,version), U(kind,effective_at), is_required 는 TRUE 만
-- -------------------------------------------------------------------------------------
create table app.terms (
  id           uuid not null default pg_catalog.gen_random_uuid(),
  kind         text not null,
  version      text not null,
  document_url text not null,
  effective_at timestamptz not null,
  is_required  boolean not null,
  created_at   timestamptz not null default pg_catalog.clock_timestamp(),
  constraint terms_pkey primary key (id),
  constraint terms_kind_version_key unique (kind, version),
  constraint terms_kind_effective_at_key unique (kind, effective_at),
  constraint terms_kind_check check (kind in ('service', 'privacy', 'center_share')),
  constraint terms_version_not_blank check (pg_catalog.length(pg_catalog.btrim(version)) > 0),
  constraint terms_document_url_not_blank check (pg_catalog.length(pg_catalog.btrim(document_url)) > 0),
  constraint terms_is_required_check check (is_required is true)
);
comment on table app.terms is '02 약관 원문 버전(추가형). 게시는 W 먼저(07 O1), 원문은 약관 공개 사이트 W';

-- -------------------------------------------------------------------------------------
-- 4. 25 command_results(변경형). 한 처리자의 한 동작과 요청 UUID 의 최종 결과
-- -------------------------------------------------------------------------------------
create table app.command_results (
  actor_kind  text not null,
  actor_id    uuid not null,
  operation   text not null,
  request_id  uuid not null,
  input_hash  bytea not null,
  result_code text not null,
  result_ref  uuid,
  created_at  timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at  timestamptz not null,
  constraint command_results_pkey primary key (actor_kind, actor_id, operation, request_id),
  constraint command_results_actor_kind_check check (actor_kind in ('member', 'admin')),
  constraint command_results_input_hash_len check (pg_catalog.octet_length(input_hash) = 32),
  constraint command_results_operation_not_blank check (pg_catalog.length(pg_catalog.btrim(operation)) > 0),
  constraint command_results_result_code_not_blank check (pg_catalog.length(pg_catalog.btrim(result_code)) > 0)
);
create index command_results_result_ref_idx on app.command_results (result_ref) where result_ref is not null;
comment on table app.command_results is '25 요청 결과(변경형). FK 없음. 시스템 전용 쓰기';
create trigger command_results_set_row_timestamps before insert or update on app.command_results
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 5. 27 private.account_deletions(변경형). 이번 작업은 표만 만든다(쓰기 경로는 S5·탈퇴 작업에서).
--    check_actor 가 U 존재 시 SESSION_INVALID 로 막는 근거(05 1절 1).
-- -------------------------------------------------------------------------------------
create table private.account_deletions (
  auth_user_id  uuid not null,
  requested_at  timestamptz not null,
  attempts      integer not null default 0,
  next_retry_at timestamptz not null,
  reason        text not null,
  created_at    timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at    timestamptz not null,
  constraint account_deletions_pkey primary key (auth_user_id),
  constraint account_deletions_attempts_check check (attempts >= 0),
  constraint account_deletions_reason_check check (reason in ('withdrawal', 'incomplete'))
);
create index account_deletions_next_retry_at_idx on private.account_deletions (next_retry_at);
comment on table private.account_deletions is '27 Auth 삭제 재시도(변경형). 쓰기 경로는 아직 없음(작업 2 는 표와 판정 읽기만)';
create trigger account_deletions_set_row_timestamps before insert or update on private.account_deletions
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 6. 28 api.app_versions(변경형). 공개는 네 열 SELECT 만(06 2절)
-- -------------------------------------------------------------------------------------
create table api.app_versions (
  platform      text not null,
  minimum_build integer not null,
  latest_build  integer not null,
  store_url     text not null,
  created_at    timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at    timestamptz not null,
  constraint app_versions_pkey primary key (platform),
  constraint app_versions_platform_check check (platform in ('ios', 'android')),
  constraint app_versions_build_check check (0 <= minimum_build and minimum_build <= latest_build),
  constraint app_versions_store_url_not_blank check (pg_catalog.length(pg_catalog.btrim(store_url)) > 0)
);
comment on table api.app_versions is '28 최소 지원 빌드(변경형). 공개 네 열 SELECT, 쓰기는 O4 release_version 만';
create trigger app_versions_set_row_timestamps before insert or update on api.app_versions
  for each row execute function private.set_row_timestamps();

-- -------------------------------------------------------------------------------------
-- 7. RLS·표 권한(기본 거절 뒤 선별 부여). 정책 조건이 true 인 것은 대상 행을 정의자 함수가 고정하기 때문이다.
-- -------------------------------------------------------------------------------------
alter table app.terms enable row level security;
alter table app.terms force row level security;
alter table app.command_results enable row level security;
alter table app.command_results force row level security;
alter table private.account_deletions enable row level security;
alter table private.account_deletions force row level security;
alter table api.app_versions enable row level security;
alter table api.app_versions force row level security;
revoke all on app.terms, app.command_results, private.account_deletions, api.app_versions
  from public, anon, authenticated, service_role;

-- 28 공개 읽기: 네 열만, platform 이 ios·android 인 행만(06 2절)
grant select (platform, minimum_build, latest_build, store_url) on api.app_versions to anon, authenticated;
create policy app_versions_public_select on api.app_versions
  for select to anon, authenticated using (platform in ('ios', 'android'));
-- 28 쓰기: O4 정의자
grant select (platform, minimum_build, latest_build, store_url),
      insert (platform, minimum_build, latest_build, store_url),
      update (minimum_build, latest_build, store_url) on api.app_versions to gym_release_publish;
create policy app_versions_release_select on api.app_versions for select to gym_release_publish using (true);
create policy app_versions_release_insert on api.app_versions for insert to gym_release_publish with check (true);
create policy app_versions_release_update on api.app_versions for update to gym_release_publish using (true) with check (true);

-- 02: O1 정의자 추가·확인, 약관 대조 정의자 대조 열 읽기(06 운영과 서버 진입점)
grant select (id, kind, version, document_url, effective_at, is_required),
      insert (id, kind, version, document_url, effective_at, is_required) on app.terms to gym_terms_publish;
create policy terms_publish_select on app.terms for select to gym_terms_publish using (true);
create policy terms_publish_insert on app.terms for insert to gym_terms_publish with check (true);
grant select (id, kind, version, document_url, effective_at) on app.terms to gym_terms_check;
create policy terms_check_select on app.terms for select to gym_terms_check using (true);

-- 25: 개인 변경 정의자 추가·확인, 본인 조회 정의자 확인, 검사 정의자 종료 표식(remove_device) 판정 열
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_member_write;
create policy command_results_member_write_select on app.command_results for select to gym_member_write using (true);
create policy command_results_member_write_insert on app.command_results
  for insert to gym_member_write with check (actor_kind = 'member');
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_member_read;
create policy command_results_member_read_select on app.command_results for select to gym_member_read using (true);
grant select (actor_kind, actor_id, operation, result_code, result_ref) on app.command_results to gym_actor_check;
create policy command_results_actor_check_select on app.command_results for select to gym_actor_check using (true);

-- 27: 검사 정의자 판정 열만
grant select (auth_user_id) on private.account_deletions to gym_actor_check;
create policy account_deletions_actor_check_select on private.account_deletions
  for select to gym_actor_check using (true);

-- 29·30: 검사 정의자 판정 열만(06 3절 경로 규칙: check_actor 는 세션 미러·관리 표시 미러의 판정 열만)
grant select (session_id, user_id) on private.auth_session_mirror to gym_actor_check;
create policy session_mirror_actor_check_select on private.auth_session_mirror
  for select to gym_actor_check using (true);
grant select (user_id) on private.auth_admin_flag_mirror to gym_actor_check;
create policy admin_flag_actor_check_select on private.auth_admin_flag_mirror
  for select to gym_actor_check using (true);

-- 01: 검사 정의자(id·auth_user_id), 공개 번호 검사 정의자(phone), 개인 변경 정의자(프로필 세 열)
grant select (id, auth_user_id) on app.members to gym_actor_check;
create policy members_actor_check_select on app.members for select to gym_actor_check using (true);
grant select (phone) on app.members to gym_registered_lookup;
create policy members_registered_lookup_select on app.members for select to gym_registered_lookup using (true);
grant select (id, auth_user_id, name, birth_date, gender), update (name, birth_date, gender)
   on app.members to gym_member_write;
create policy members_member_write_select on app.members for select to gym_member_write using (true);
create policy members_member_write_update on app.members
  for update to gym_member_write using (true) with check (true);

-- -------------------------------------------------------------------------------------
-- 8. 공용 내부 함수(배포 역할 소유 SECURITY INVOKER, 호출하는 정의자에게만 EXECUTE)
-- -------------------------------------------------------------------------------------

-- 07 1절 봉투
create function private.envelope_ok(p_data jsonb) returns jsonb
  language sql immutable security invoker set search_path = '' as $$
  select pg_catalog.jsonb_build_object('ok', true, 'data', p_data, 'error', null)
$$;
create function private.envelope_fail(p_code text) returns jsonb
  language sql immutable security invoker set search_path = '' as $$
  select pg_catalog.jsonb_build_object('ok', false, 'data', null,
           'error', pg_catalog.jsonb_build_object('code', p_code, 'retryable', p_code = 'TEMPORARILY_UNAVAILABLE'))
$$;

-- 검증된 요청 주체(U,S). Data API 가 서명·만료를 검증한 JWT 의 sub·session_id 만 쓴다(06 1절).
-- authenticated 역할 토큰이 아니거나 익명 사용자·형식 오류면 둘 다 NULL. 본문·메타데이터는 읽지 않는다.
-- (auth.uid() 는 auth 스키마 USAGE 가 필요해 우리 역할이 쓸 수 없다: 06 관리 객체 경계)
create function private.request_actor(out user_id uuid, out session_id uuid)
  language plpgsql stable security invoker set search_path = '' as $$
declare
  c jsonb;
begin
  user_id := null; session_id := null;
  begin
    c := nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb;
    if c is null or pg_catalog.jsonb_typeof(c) <> 'object'
       or c ->> 'role' is distinct from 'authenticated'
       or coalesce(c -> 'is_anonymous' = 'true'::jsonb, false) then
      return;
    end if;
    user_id := (c ->> 'sub')::uuid;
    session_id := (c ->> 'session_id')::uuid;
  exception when others then
    user_id := null; session_id := null;
  end;
end $$;

-- 즉시·결과 조회 입력 정규화(05 2절 4). 동작별 허용 키만, 키 순서·공백·날짜 표기를 통일한다.
-- 허용 외 키·누락·형식 오류는 SQLSTATE GT400(INVALID_INPUT). R 과 최상위 C 는 입력에 넣지 않는다(07 2절 X8).
create function private.normalize_command_input(p_operation text, p_input jsonb) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_keys text[];
  v_name text;
  v_birth date;
  v_gender text;
begin
  if p_operation = 'update_profile' then
    if p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' then
      raise exception 'INVALID_INPUT: 입력은 객체' using errcode = 'GT400';
    end if;
    select pg_catalog.array_agg(k order by k) into v_keys from pg_catalog.jsonb_object_keys(p_input) k;
    if v_keys is distinct from array['birth_date', 'gender', 'name'] then
      raise exception 'INVALID_INPUT: 키는 name·birth_date·gender' using errcode = 'GT400';
    end if;
    if pg_catalog.jsonb_typeof(p_input -> 'name') <> 'string' or pg_catalog.jsonb_typeof(p_input -> 'birth_date') <> 'string'
       or pg_catalog.jsonb_typeof(p_input -> 'gender') <> 'string' then
      raise exception 'INVALID_INPUT: 값은 문자열' using errcode = 'GT400';
    end if;
    v_name := pg_catalog.regexp_replace(p_input ->> 'name', '^\s+|\s+$', '', 'g');
    v_gender := p_input ->> 'gender';
    if (p_input ->> 'birth_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'INVALID_INPUT: 날짜 형식' using errcode = 'GT400';
    end if;
    begin
      v_birth := (p_input ->> 'birth_date')::date;
    exception when others then
      raise exception 'INVALID_INPUT: 날짜 값' using errcode = 'GT400';
    end;
    if v_name = '' or v_gender not in ('male', 'female') then
      raise exception 'INVALID_INPUT: 이름 공백 또는 성별' using errcode = 'GT400';
    end if;
    return pg_catalog.jsonb_build_object('name', v_name, 'birth_date', pg_catalog.to_char(v_birth, 'YYYY-MM-DD'),
                                         'gender', v_gender);
  end if;
  raise exception 'INVALID_INPUT: 알 수 없는 동작' using errcode = 'GT400';
end $$;

-- 정규화 입력의 SHA-256(25.input_hash). jsonb 의 텍스트 표현은 키 순서가 정해져 있다.
create function private.command_input_hash(p_input jsonb) returns bytea
  language sql stable security invoker set search_path = '' as $$
  select pg_catalog.sha256(pg_catalog.convert_to(p_input::text, 'UTF8'))
$$;

-- 25 요청 키 잠금 키. 이름 공간은 첫 마이그레이션의 private.lock_namespace('request_key') = 72002 와 같은 값이다
-- (그 함수의 EXECUTE 는 8-9 지정 역할만 가지므로 값을 고정하고, 실행기가 두 값의 일치를 시험한다).
-- 키는 (actor_kind|actor_id|operation|R) 의 SHA-256 앞 32비트. 충돌은 대기만 늘리고 판정은 25 의 전체 키로 한다.
create function private.request_lock_key(p_actor_kind text, p_actor_id uuid, p_operation text, p_request_id uuid)
  returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select ('x' || pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
            p_actor_kind || '|' || p_actor_id::text || '|' || p_operation || '|' || p_request_id::text, 'UTF8')), 'hex'), 8)
         )::bit(32)::integer
$$;
create function private.lock_request_key(p_actor_kind text, p_actor_id uuid, p_operation text, p_request_id uuid)
  returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_actor_kind is null or p_actor_id is null or p_operation is null or p_request_id is null then
    raise exception 'lock_request_key: 키 값이 NULL' using errcode = '22004';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(72002, private.request_lock_key(p_actor_kind, p_actor_id, p_operation, p_request_id));
end $$;

-- 기존 결과 확인(06 내부 실행 목록 resolve_result, 상속). 행이 없으면 0행, 해시가 같으면 SAME, 다르면 CONFLICT.
create function private.resolve_result(p_actor_kind text, p_actor_id uuid, p_operation text, p_request_id uuid,
                                       p_input_hash bytea)
  returns table (state text, result_code text, result_ref uuid)
  language sql stable security invoker set search_path = '' as $$
  select case when r.input_hash = p_input_hash then 'SAME' else 'CONFLICT' end, r.result_code, r.result_ref
    from app.command_results r
   where r.actor_kind = p_actor_kind and r.actor_id = p_actor_id and r.operation = p_operation and r.request_id = p_request_id
$$;

-- 동작별 성공 결과 형태(07: 04 update_profile 은 N 별칭 = {member_id})
create function private.command_result_data(p_operation text, p_result_ref uuid) returns jsonb
  language sql immutable security invoker set search_path = '' as $$
  select case p_operation when 'update_profile' then pg_catalog.jsonb_build_object('member_id', p_result_ref)
              else pg_catalog.jsonb_build_object() end
$$;

revoke all on function private.envelope_ok(jsonb), private.envelope_fail(text), private.request_actor(),
  private.normalize_command_input(text, jsonb), private.command_input_hash(jsonb),
  private.request_lock_key(text, uuid, text, uuid), private.lock_request_key(text, uuid, text, uuid),
  private.resolve_result(text, uuid, text, uuid, bytea), private.command_result_data(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.envelope_ok(jsonb), private.envelope_fail(text)
   to gym_registered_lookup, gym_member_read, gym_member_write;
grant execute on function private.request_actor(), private.normalize_command_input(text, jsonb),
  private.command_input_hash(jsonb), private.resolve_result(text, uuid, text, uuid, bytea),
  private.command_result_data(text, uuid)
   to gym_member_read, gym_member_write;
grant execute on function private.request_lock_key(text, uuid, text, uuid), private.lock_request_key(text, uuid, text, uuid)
   to gym_member_write;

-- 04 업무 함수(core, 상속). 검증된 N 과 정규화된 세 값만 받는다. 외부 EXECUTE 없음.
create function core.update_profile(p_member_id uuid, p_name text, p_birth_date date, p_gender text) returns integer
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  n integer;
begin
  update app.members m set name = p_name, birth_date = p_birth_date, gender = p_gender where m.id = p_member_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function core.update_profile(uuid, text, date, text) from public, anon, authenticated, service_role;
grant execute on function core.update_profile(uuid, text, date, text) to gym_member_write;

-- 정의자 함수를 만들 수 있도록 소유자들에게 잠시 private CREATE(13절에서 회수)
grant create on schema private to gym_actor_check, gym_registered_lookup, gym_member_read, gym_member_write,
                                  gym_terms_publish, gym_release_publish, gym_terms_check;
reset role;

-- -------------------------------------------------------------------------------------
-- 9. check_actor(검사 전용 SECURITY DEFINER, 소유 gym_actor_check). 05 1절 1, 06 1절.
--    반환 code 가 NULL 이면 통과, 아니면 SESSION_INVALID·SIGNUP_INCOMPLETE·ACCESS_DENIED. member_id 는 N 또는 NULL.
--    p_required: 'auth'(가입 전 포함, 관리자 전용은 ACCESS_DENIED), 'member'(가입 완료 본인 N).
--    이번 작업에서 보는 것: 29 (S,U) 존재, 27 의 U 부재, 01 의 N, 25 의 remove_device 성공 표식(result_ref=S), 30 관리 표시.
--    작업 4 에서 더할 것: 04 관리자 매핑(관리자 전용 판정과 'admin'), 08 등록('registered').
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create function private.check_actor(p_user_id uuid, p_session_id uuid, p_required text)
  returns table (code text, member_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_member uuid;
  v_admin_only boolean;
begin
  if p_required is null or p_required not in ('auth', 'member') then
    raise exception 'check_actor: 지원하지 않는 판정 %', p_required using errcode = '22023';
  end if;
  if p_user_id is null or p_session_id is null
     or not exists (select 1 from private.auth_session_mirror s
                     where s.session_id = p_session_id and s.user_id = p_user_id)
     or exists (select 1 from private.account_deletions d where d.auth_user_id = p_user_id) then
    return query select 'SESSION_INVALID'::text, null::uuid;
    return;
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = p_user_id;
  if v_member is not null and exists (
       select 1 from app.command_results r
        where r.actor_kind = 'member' and r.actor_id = v_member and r.operation = 'remove_device'
          and r.result_code = 'OK' and r.result_ref = p_session_id) then
    return query select 'SESSION_INVALID'::text, null::uuid;
    return;
  end if;
  v_admin_only := v_member is null
                  and exists (select 1 from private.auth_admin_flag_mirror f where f.user_id = p_user_id);
  if v_admin_only then
    return query select 'ACCESS_DENIED'::text, null::uuid;
    return;
  end if;
  if p_required = 'member' and v_member is null then
    return query select 'SIGNUP_INCOMPLETE'::text, null::uuid;
    return;
  end if;
  return query select null::text, v_member;
end $$;
revoke all on function private.check_actor(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function private.check_actor(uuid, uuid, text) to gym_member_read, gym_member_write;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. 01 is_registered(공개 번호 검사 SECURITY DEFINER, 소유 gym_registered_lookup)
--     010 뒤 8자리 또는 8210 뒤 8자리만 받아 8210 형식으로 통일하고 01.phone 존재만 돌려준다(05 3절, 06 1절).
-- -------------------------------------------------------------------------------------
set role gym_registered_lookup;
create function private.is_registered(p_phone text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone text;
begin
  if p_phone ~ '^010[0-9]{8}$' then
    v_phone := '82' || pg_catalog.substr(p_phone, 2);
  elsif p_phone ~ '^8210[0-9]{8}$' then
    v_phone := p_phone;
  else
    return private.envelope_fail('INVALID_INPUT');
  end if;
  return private.envelope_ok(pg_catalog.jsonb_build_object(
           'registered', exists (select 1 from app.members m where m.phone = v_phone)));
end $$;
revoke all on function private.is_registered(text) from public, anon, authenticated, service_role;
grant execute on function private.is_registered(text) to anon, authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 11. 본인 조회(소유 gym_member_read): 02 signup_status, X8 get_command_result
-- -------------------------------------------------------------------------------------
set role gym_member_read;
create function private.signup_status_from_session() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'auth') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  return private.envelope_ok(pg_catalog.jsonb_build_object('registered', a.member_id is not null));
end $$;

-- X8: 회원 본인 결과 조회. 26 접수(작업 7)가 아직 없으므로 PENDING 은 없고 DONE·실패 봉투·UNKNOWN 만 있다.
-- 키는 (member, N, operation, R). 다른 회원의 R 은 이 키로 보이지 않아 UNKNOWN 이다(존재를 추측하지 않음, 07 1절).
create function private.get_command_result_from_session(p_operation text, p_request_id uuid, p_center_id uuid, p_input jsonb)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record; v_input jsonb; v_prev record;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  if p_operation is null or p_request_id is null or p_operation not in ('update_profile') then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  if p_center_id is not null then           -- 전역 동작은 C 가 null 이어야 한다(07 2절 X8)
    return private.envelope_fail('INVALID_INPUT');
  end if;
  begin
    v_input := private.normalize_command_input(p_operation, p_input);
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result('member', a.member_id, p_operation, p_request_id, private.command_input_hash(v_input)) rr;
  if not found then
    return private.envelope_ok(pg_catalog.jsonb_build_object('state', 'UNKNOWN'));
  end if;
  if v_prev.state = 'CONFLICT' then
    return private.envelope_fail('REQUEST_CONFLICT');
  end if;
  if v_prev.result_code <> 'OK' then
    return private.envelope_fail(v_prev.result_code);
  end if;
  return private.envelope_ok(pg_catalog.jsonb_build_object(
           'state', 'DONE', 'result', private.command_result_data(p_operation, v_prev.result_ref)));
end $$;
revoke all on function private.signup_status_from_session(),
  private.get_command_result_from_session(text, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.signup_status_from_session(),
  private.get_command_result_from_session(text, uuid, uuid, jsonb) to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 12. 즉시 변경 04 update_profile(개인 변경 SECURITY DEFINER, 소유 gym_member_write)
--     05 2절 직접 변경: 첫 동작으로 t → 검증 → 키 잠금 → 기존 결과 → 회원 잠금 → 재검사 → 변경·25 한 거래.
--     같은 키 같은 입력은 저장 결과만(효과 한 번), 다른 입력은 REQUEST_CONFLICT. 형식·나이 오류와 인증 실패는
--     효과·결과 없이 거절(N 생성 전·무권한 결과 미기록 원칙과 같은 처리, 07 2절 4).
--     잠금 대기 초과·교착·직렬화 실패는 이 블록 전체를 되돌리고 TEMPORARILY_UNAVAILABLE(retryable).
-- -------------------------------------------------------------------------------------
set role gym_member_write;
create function private.update_profile_from_session(p_name text, p_birth_date date, p_gender text, p_request_id uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  t timestamptz := pg_catalog.clock_timestamp();   -- 판정 시각 t(첫 동작)
  u uuid; s uuid; a record; v_member uuid; v_input jsonb; v_hash bytea; v_prev record;
begin
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  if a.code is not null then
    return private.envelope_fail(a.code);
  end if;
  v_member := a.member_id;
  if p_request_id is null then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  begin
    v_input := private.normalize_command_input('update_profile', pg_catalog.jsonb_build_object(
                 'name', p_name, 'birth_date', pg_catalog.to_char(p_birth_date, 'YYYY-MM-DD'), 'gender', p_gender));
  exception when sqlstate 'GT400' then
    return private.envelope_fail('INVALID_INPUT');
  end;
  -- 만 14세: 한국 날짜 D 기준 생일 + 14년 ≤ D(당일 허용, 하루 전 거절)
  if ((v_input ->> 'birth_date')::date + interval '14 years')::date > (t at time zone 'Asia/Seoul')::date then
    return private.envelope_fail('INVALID_INPUT');
  end if;
  v_hash := private.command_input_hash(v_input);

  begin
    perform private.lock_request_key('member', v_member, 'update_profile', p_request_id);
    select rr.state, rr.result_code, rr.result_ref into v_prev
      from private.resolve_result('member', v_member, 'update_profile', p_request_id, v_hash) rr;
    if found then
      if v_prev.state = 'CONFLICT' then
        return private.envelope_fail('REQUEST_CONFLICT');
      elsif v_prev.result_code <> 'OK' then
        return private.envelope_fail(v_prev.result_code);
      end if;
      return private.envelope_ok(private.command_result_data('update_profile', v_prev.result_ref));
    end if;

    perform 1 from app.members m where m.id = v_member for no key update;
    -- 잠금 뒤 새 문장으로 세션·회원을 다시 확인한다
    select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
    if a.code is not null then
      return private.envelope_fail(a.code);
    elsif a.member_id is distinct from v_member then
      return private.envelope_fail('STATE_CHANGED');
    end if;

    begin
      if core.update_profile(v_member, v_input ->> 'name', (v_input ->> 'birth_date')::date, v_input ->> 'gender') <> 1 then
        raise exception 'update_profile: 회원 행 갱신 수가 1이 아님' using errcode = 'GT500';
      end if;
      insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
      values ('member', v_member, 'update_profile', p_request_id, v_hash, 'OK', v_member);
    exception when unique_violation then
      -- 결과 삽입 충돌: 업무 효과까지 되돌리고(이 블록) 앞선 결과를 다시 확인한다(05 2절 6)
      select rr.state, rr.result_code, rr.result_ref into v_prev
        from private.resolve_result('member', v_member, 'update_profile', p_request_id, v_hash) rr;
      if not found then
        raise;
      elsif v_prev.state = 'CONFLICT' then
        return private.envelope_fail('REQUEST_CONFLICT');
      elsif v_prev.result_code <> 'OK' then
        return private.envelope_fail(v_prev.result_code);
      end if;
      return private.envelope_ok(private.command_result_data('update_profile', v_prev.result_ref));
    end;
    return private.envelope_ok(private.command_result_data('update_profile', v_member));
  exception when lock_not_available or deadlock_detected or serialization_failure then
    return private.envelope_fail('TEMPORARILY_UNAVAILABLE');
  end;
end $$;
revoke all on function private.update_profile_from_session(text, date, text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.update_profile_from_session(text, date, text, uuid) to authenticated;
reset role;

-- -------------------------------------------------------------------------------------
-- 13. 운영·서버 진입점(각 전용 정의자, 실행은 운영 실행 역할만)
-- -------------------------------------------------------------------------------------

-- O1 publish_terms: 02 추가. 같은 id·같은 값은 그대로 id 반환, 같은 id 다른 값·종류별 버전/시각 중복은 STATE_CHANGED.
-- is_required 는 TRUE 만(false·NULL 은 INVALID_INPUT). document_url 은 W 의 /terms/{kind}/{id}.html 로 끝나야 한다.
-- 게시 순서(W 미확정 배포 → 대조 → 이 함수 → 최종 대조 → W 확정)와 시행 여유·예외 판정은 게시 스크립트가 한다(07 O1).
set role gym_terms_publish;
create function private.publish_terms(p_id uuid, p_kind text, p_version text, p_document_url text,
                                      p_effective_at timestamptz, p_is_required boolean)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
begin
  if p_id is null or p_kind is null or p_version is null or p_document_url is null or p_effective_at is null
     or p_is_required is distinct from true then
    raise exception 'INVALID_INPUT: 필수 값 누락 또는 is_required 가 true 아님' using errcode = 'GT400';
  end if;
  if p_kind not in ('service', 'privacy', 'center_share') or pg_catalog.btrim(p_version) = ''
     or p_document_url !~ ('^https?://[^/[:space:]]+(/[^[:space:]]*)?/terms/' || p_kind || '/' || p_id::text || '\.html$') then
    raise exception 'INVALID_INPUT: 종류·버전·원문 주소 형식' using errcode = 'GT400';
  end if;
  select t.kind, t.version, t.document_url, t.effective_at, t.is_required into v from app.terms t where t.id = p_id;
  if found then
    if (v.kind, v.version, v.document_url, v.effective_at, v.is_required)
       is not distinct from (p_kind, p_version, p_document_url, p_effective_at, p_is_required) then
      return p_id;
    end if;
    raise exception 'STATE_CHANGED: 같은 id 의 다른 값' using errcode = 'GT409';
  end if;
  begin
    insert into app.terms (id, kind, version, document_url, effective_at, is_required)
    values (p_id, p_kind, p_version, p_document_url, p_effective_at, true);
  exception when unique_violation then
    raise exception 'STATE_CHANGED: 같은 종류의 버전 또는 적용 시각 중복' using errcode = 'GT409';
  end;
  return p_id;
end $$;
revoke all on function private.publish_terms(uuid, text, text, text, timestamptz, boolean)
  from public, anon, authenticated, service_role;
grant execute on function private.publish_terms(uuid, text, text, text, timestamptz, boolean) to gym_op_terms;
reset role;

-- O4 release_version: 28 플랫폼별 생성·갱신. 0 ≤ 최소 ≤ 최신(위반 INVALID_INPUT), 최신 역행 STATE_CHANGED, 같은 값은 그대로.
set role gym_release_publish;
create function private.release_version(p_platform text, p_minimum_build integer, p_latest_build integer, p_store_url text)
  returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v record;
  n integer;
begin
  if p_platform is null or p_minimum_build is null or p_latest_build is null or p_store_url is null
     or p_platform not in ('ios', 'android') or p_minimum_build < 0 or p_minimum_build > p_latest_build
     or pg_catalog.btrim(p_store_url) = '' then
    raise exception 'INVALID_INPUT: 플랫폼·빌드 범위·스토어 주소' using errcode = 'GT400';
  end if;
  insert into api.app_versions (platform, minimum_build, latest_build, store_url)
  values (p_platform, p_minimum_build, p_latest_build, p_store_url)
  on conflict (platform) do nothing;
  get diagnostics n = row_count;
  if n = 1 then
    return p_platform;
  end if;
  select a.minimum_build, a.latest_build, a.store_url into v from api.app_versions a where a.platform = p_platform for update;
  if p_latest_build < v.latest_build then
    raise exception 'STATE_CHANGED: 최신 빌드 역행' using errcode = 'GT409';
  end if;
  if (v.minimum_build, v.latest_build, v.store_url) is distinct from (p_minimum_build, p_latest_build, p_store_url) then
    update api.app_versions a set minimum_build = p_minimum_build, latest_build = p_latest_build, store_url = p_store_url
     where a.platform = p_platform;
  end if;
  return p_platform;
end $$;
revoke all on function private.release_version(text, integer, integer, text) from public, anon, authenticated, service_role;
grant execute on function private.release_version(text, integer, integer, text) to gym_op_release;
reset role;

-- 약관 대조 작업(CI): 02 의 대조 열만 돌려준다(06 운영과 서버 진입점, 이름은 이번에 정함)
set role gym_terms_check;
create function private.terms_for_check()
  returns table (id uuid, kind text, version text, document_url text, effective_at timestamptz)
  language sql stable security definer set search_path = '' as $$
  select t.id, t.kind, t.version, t.document_url, t.effective_at from app.terms t order by t.kind, t.effective_at, t.id
$$;
revoke all on function private.terms_for_check() from public, anon, authenticated, service_role;
grant execute on function private.terms_for_check() to gym_op_terms_check;
reset role;

-- -------------------------------------------------------------------------------------
-- 14. api(노출, 배포 역할 소유 SECURITY INVOKER, 얇은 위임). 인자 이름이 RPC 키다(07 1절 snake_case).
-- -------------------------------------------------------------------------------------
set role gym_deploy;
create function api.is_registered(phone text) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select private.is_registered($1)
$$;
create function api.signup_status() returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select private.signup_status_from_session()
$$;
create function api.update_profile(name text, birth_date date, gender text, request_id uuid) returns jsonb
  language sql volatile security invoker set search_path = '' as $$
  select private.update_profile_from_session($1, $2, $3, $4)
$$;
create function api.get_command_result(operation text, request_id uuid, center_id uuid, input jsonb) returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select private.get_command_result_from_session($1, $2, $3, $4)
$$;
revoke all on function api.is_registered(text), api.signup_status(), api.update_profile(text, date, text, uuid),
  api.get_command_result(text, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function api.is_registered(text) to anon, authenticated;
grant execute on function api.signup_status(), api.update_profile(text, date, text, uuid),
  api.get_command_result(text, uuid, uuid, jsonb) to authenticated;

revoke create on schema private from gym_actor_check, gym_registered_lookup, gym_member_read, gym_member_write,
                                     gym_terms_publish, gym_release_publish, gym_terms_check;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check, gym_registered_lookup, gym_member_read, gym_member_write,
      gym_terms_publish, gym_release_publish, gym_terms_check
   to postgres with inherit false, set false;

-- Data API 스키마 캐시 갱신
notify pgrst, 'reload schema';
