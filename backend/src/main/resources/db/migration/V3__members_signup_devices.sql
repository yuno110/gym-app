-- =====================================================================================
-- V3 회원 기준선: 회원 01·약관 02·가입 동의 03·기기 23·요청 결과 25, 가입 완료·가입 상태·번호 변경(A6)·탈퇴(34)·
--   기기 등록(32)·로그아웃 기기 정리(E1, 33 remove_device), 비밀번호 찾기 발송의 가입 완료 확인, V2 이월 보완
-- 근거: docs/backend/04-table-specification.md 01·02·03·23·25·관계와 삭제 순서, 05-database-functions.md 3장·5장·8장,
--       06-security.md 역할 표·테이블별 적용표·번호 변경·로그아웃, 07-api-specification.md 2장·3장·6장, 01-tech-stack.md 9장
-- 옛 이관 대응: F0 01 members, J2 02 terms·25 command_results·요청 키 잠금·해시·결과 확인, J3 03 term_acceptances·가입 입력
--       정규화·check_terms·complete_signup, J6 23 push_devices·register_device 를 V2 규약으로 옮겼다. 객체별 대응은
--       backend/docs/flyway-migration-map.md 의 V3 절.
-- 다음 단계에 연결할 지점(이번 범위 밖, 본문에 "다음 단계 연결 지점"으로 표시): 04 center_admins(가입·가입 상태의 관리 권한
--       확인, 탈퇴의 권한 회수), 05~09 센터·신청·연결·사본(탈퇴 정리), 21·22·24 알림·설정·발송 대기(01·23 삭제 연쇄),
--       26 거래 안 문맥 행과 실행 통로(탈퇴의 실행 경로), 01 is_registered(번호별·IP별 속도 제한 설계 필요),
--       update_profile·X2, 미완료 정리·기기·결과 정리 작업, publish_terms(약관 게시).
--
-- V2 규약을 따른다
--   - 주체: Spring 이 거래 안에서 set_config('gym.actor_account_id'|'gym.actor_session_id', 값, true)로 넣고
--     private.request_actor() 가 읽는다(D3). 진입 함수는 그 세션이 32 에 살아 있는지 매 호출 확인한다.
--   - 판정 시각: Spring 이 주입한 Clock 의 현재 시각(p_now)을 받는다(V2 머리말과 같음, 시험에서 시각 재현).
--   - 한 호출 한 거래(동시성 단순화 결정 1·2·5): 각 진입 함수가 최종 결과까지 한 거래로 끝낸다. 거절은 오류(SQLSTATE)로
--     롤백한다. 인증번호 오입력처럼 기록을 남겨야 하는 결과만 값으로 돌려준다(V2 와 같음).
--   - 소유: 표·invoker 도우미는 gym_deploy, 진입 함수는 동작별 전용 소유자(NOLOGIN·NOINHERIT·NOBYPASSRLS)의
--     SECURITY DEFINER·빈 search_path·스키마 한정 이름. gym_app 에는 진입 함수 EXECUTE 만 주고 표 권한은 주지 않는다.
--   - 잠금 순서(교착 방지): 인증번호 번호 잠금(72003) → 요청 키(72002) → 계정(72001) → 회원 01 행 → 기기 토큰(72007) → 23 행.
--     세션 32 행은 회원 01 행 뒤에 잠근다(로그아웃). 같은 함수가 이 순서를 거꾸로 잡지 않는다.
--
-- 오류 SQLSTATE(V2 의 GA001·GA002·GA003·GA005 에 더함. Spring 의 SqlStateErrorTranslator 가 07 오류 코드로 바꾼다)
--   GA004 ACCESS_DENIED      관리자 전용 계정(가입·가입 상태)
--   GA006 REQUEST_CONFLICT   같은 요청 키(R)에 다른 입력
--   GA007 TERMS_CHANGED      제출한 약관 id 가 종류별 현행본과 다름
--   GA008 SIGNUP_INCOMPLETE  회원 01 이 없는 계정의 회원 업무(기기 등록·탈퇴)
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
-- 1. 동작별 함수 소유자(06 역할 표). 이미 있으면 속성만 확인한다. 재검증 필요(D6 뒤): V1 1절과 같다.
--      gym_phone_change  번호 변경 change_phone 소유자(06 "change_phone 소유자", 이름은 이 단계에서 정함)
--      gym_withdrawal    탈퇴 request_withdrawal 소유자(가칭. 06 은 실행 통로 gym_command_exec 를 가정하나 실행 통로는
--                        다음 단계라 전용 역할로 둔다. 실행 통로를 만들 때 옮긴다)
--      gym_device_write  기기 등록·정리 register_device·remove_device 소유자(전환 전 역할 이름을 그대로 옮김, 06 역할 표 주석)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_phone_change', 'gym_withdrawal', 'gym_device_write'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 % 의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE. 파일 끝에서 끈다(V1 머리 주석의 규칙).
do $$
begin
  execute format('grant gym_deploy, gym_signup, gym_auth, gym_phone_change, gym_withdrawal, gym_device_write to %I '
                 'with inherit false, set true', current_user);
end $$;

-- 새 함수 생성 역할의 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2)
set role gym_phone_change; alter default privileges revoke execute on functions from public; reset role;
set role gym_withdrawal; alter default privileges revoke execute on functions from public; reset role;
set role gym_device_write; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 표(04 01·02·03·23·25. 모두 gym_deploy 소유, app 스키마, ENABLE·FORCE RLS)
-- -------------------------------------------------------------------------------------
set role gym_deploy;

-- 2-1. 01 members(변경형). 31 계정 FK(RESTRICT). 열 이름 auth_user_id 는 전환 전 그대로 둔다(04 01, 이 단계에서 확정).
create table app.members (
  id           uuid not null default gen_random_uuid() primary key,
  auth_user_id uuid not null,
  phone        text not null,
  name         text not null,
  birth_date   date not null,
  gender       text not null,
  push_enabled boolean not null default true,
  created_at   timestamptz not null default clock_timestamp(),
  updated_at   timestamptz not null,
  constraint members_auth_user_id_key unique (auth_user_id),
  constraint members_phone_key unique (phone),
  constraint members_auth_user_id_fkey foreign key (auth_user_id) references private.accounts (id) on delete restrict,
  constraint members_phone_format check (phone ~ '^8210[0-9]{8}$'),
  constraint members_name_not_blank check (pg_catalog.length(pg_catalog.regexp_replace(name, '\s', '', 'g')) > 0),
  constraint members_gender_check check (gender in ('male', 'female'))
);
comment on table app.members is '01 서비스 회원(변경형). complete_signup 이 만들고 change_phone 이 번호를, 탈퇴가 행을 지운다';
create trigger members_set_row_timestamps before insert or update on app.members
  for each row execute function private.set_row_timestamps();

-- 2-2. 02 terms(추가형). 원문 변경은 새 행. 게시(publish_terms)는 다음 단계, 지금은 운영자 SQL 로 넣는다(local-setup).
create table app.terms (
  id           uuid not null default gen_random_uuid() primary key,
  kind         text not null,
  version      text not null,
  document_url text not null,
  effective_at timestamptz not null,
  is_required  boolean not null,
  created_at   timestamptz not null default clock_timestamp(),
  constraint terms_kind_version_key unique (kind, version),
  constraint terms_kind_effective_at_key unique (kind, effective_at),
  constraint terms_kind_check check (kind in ('service', 'privacy', 'center_share')),
  constraint terms_version_not_blank check (pg_catalog.length(pg_catalog.btrim(version)) > 0),
  constraint terms_document_url_not_blank check (pg_catalog.length(pg_catalog.btrim(document_url)) > 0),
  constraint terms_is_required_check check (is_required is true)
);
comment on table app.terms is '02 약관 원문 버전(추가형). 원문은 약관 공개 사이트 W';

-- 2-3. 03 term_acceptances(추가형). subject_id 는 FK 없는 회원 id 사본(탈퇴 뒤에도 남는다).
create table app.term_acceptances (
  id          uuid not null default gen_random_uuid() primary key,
  subject_id  uuid not null,
  term_id     uuid not null,
  accepted_at timestamptz not null,
  created_at  timestamptz not null default clock_timestamp(),
  constraint term_acceptances_subject_id_term_id_key unique (subject_id, term_id),
  constraint term_acceptances_term_id_fkey foreign key (term_id) references app.terms (id) on delete restrict
);
comment on table app.term_acceptances is '03 가입 동의(추가형). complete_signup 이 01 과 한 거래로 쓴다';

-- 2-4. 25 command_results(변경형). FK 없음. 지금 쓰는 동작은 complete_signup·register_device 두 개다.
create table app.command_results (
  actor_kind  text not null,
  actor_id    uuid not null,
  operation   text not null,
  request_id  uuid not null,
  input_hash  bytea not null,
  result_code text not null,
  result_ref  uuid,
  created_at  timestamptz not null default clock_timestamp(),
  updated_at  timestamptz not null,
  constraint command_results_pkey primary key (actor_kind, actor_id, operation, request_id),
  constraint command_results_actor_kind_check check (actor_kind in ('member', 'admin')),
  constraint command_results_input_hash_len check (pg_catalog.octet_length(input_hash) = 32),
  constraint command_results_operation_not_blank check (pg_catalog.length(pg_catalog.btrim(operation)) > 0),
  constraint command_results_result_code_not_blank check (pg_catalog.length(pg_catalog.btrim(result_code)) > 0)
);
create index command_results_result_ref_idx on app.command_results (result_ref) where result_ref is not null;
comment on table app.command_results is '25 요청 결과(변경형). FK 없음. 진입 함수만 쓴다';
create trigger command_results_set_row_timestamps before insert or update on app.command_results
  for each row execute function private.set_row_timestamps();

-- 2-5. 23 push_devices(변경형). 04 23 의 열·제약에 더해 session_id → 32 FK(ON DELETE CASCADE)를 둔다:
--   04 32 "세션 삭제와 같은 거래에서 해당 기기 행을 지운다"를 로그아웃·다른 세션 삭제(A4)·갱신 토큰 재사용·탈퇴의
--   모든 세션 삭제 경로에서 DB 가 보장한다(04 의 "검증한 세션 사본" 표현을 이 단계에서 FK 로 확정, 대응표 V3 절).
--   전환 전의 token_kind(Expo 형식, journey-6 O3)는 04·07 에 없어 두지 않는다(토큰은 공백 불가만).
create table app.push_devices (
  id            uuid not null default gen_random_uuid() primary key,
  member_id     uuid not null,
  session_id    uuid not null,
  token         text not null,
  platform      text not null,
  registered_at timestamptz not null,
  created_at    timestamptz not null default clock_timestamp(),
  updated_at    timestamptz not null,
  constraint push_devices_token_key unique (token),
  constraint push_devices_member_id_session_id_key unique (member_id, session_id),
  constraint push_devices_member_id_id_key unique (member_id, id),
  constraint push_devices_member_id_fkey foreign key (member_id) references app.members (id) on delete cascade,
  constraint push_devices_session_id_fkey foreign key (session_id) references private.auth_sessions (id) on delete cascade,
  constraint push_devices_token_not_blank check (pg_catalog.length(pg_catalog.btrim(token)) > 0),
  constraint push_devices_platform_check check (platform in ('ios', 'android'))
);
create index push_devices_session_idx on app.push_devices (session_id);
comment on table app.push_devices is '23 기기 등록(변경형). register_device 가 등록·교체·인계, remove_device(E1)·세션 삭제 연쇄가 지운다';
create trigger push_devices_set_row_timestamps before insert or update on app.push_devices
  for each row execute function private.set_row_timestamps();

-- 표 권한 회수와 RLS(06 배포 기준 2·4). 정책이 없는 역할은 모두 거절된다.
revoke all on app.members, app.terms, app.term_acceptances, app.command_results, app.push_devices from public;
alter table app.members enable row level security;
alter table app.members force row level security;
alter table app.terms enable row level security;
alter table app.terms force row level security;
alter table app.term_acceptances enable row level security;
alter table app.term_acceptances force row level security;
alter table app.command_results enable row level security;
alter table app.command_results force row level security;
alter table app.push_devices enable row level security;
alter table app.push_devices force row level security;

-- -------------------------------------------------------------------------------------
-- 3. 공용 도우미(gym_deploy 소유 SECURITY INVOKER. 쓰는 소유자에게만 EXECUTE)
-- -------------------------------------------------------------------------------------

-- 잠금 이름 공간 72007 push_token 추가(같은 서명이라 V1 소유자·EXECUTE 유지). 전환 전 72003 이던 값은 V2 의 otp_phone
-- 이 쓰므로 새 값을 쓴다. 키 = 토큰 SHA-256 앞 4바이트(hash_lock_key).
create or replace function private.lock_namespace(p_name text) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select case p_name when 'account' then 72001 when 'request_key' then 72002 when 'otp_phone' then 72003
                     when 'login_phone' then 72004 when 'login_ip' then 72005 when 'otp_ip' then 72006
                     when 'push_token' then 72007 end
$$;

-- 정규화 입력의 SHA-256(25.input_hash). jsonb 의 텍스트 표현은 키 순서가 정해져 있다.
create function private.command_input_hash(p_input jsonb) returns bytea
  language sql immutable strict parallel safe set search_path = '' as $$
  select pg_catalog.sha256(pg_catalog.convert_to(p_input::text, 'UTF8'))
$$;

-- 25 요청 키 잠금(이름 공간 72002, V1 4절 예약). 키 = (actor_kind|actor_id|operation|R) SHA-256 앞 32비트.
-- 충돌은 대기만 늘리고 판정은 25 의 전체 키로 한다(05 2절).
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
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('request_key'),
                                           private.request_lock_key(p_actor_kind, p_actor_id, p_operation, p_request_id));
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

-- 주체의 유효 회원 앱 세션(32 의 id=S·account_id=U·대상 member_app·미만료). 없으면 GA001(05 1장 check_actor 의 세션 부분).
--   V2 의 gym_auth 내부 함수 auth_actor_session 과 같은 판정을 다른 소유자가 쓰도록 둔 것이다. 잠그지 않는다.
--   호출 소유자에게 32 의 id·account_id·audience·otp_verified_at·password_verified_at·expires_at SELECT 와 본인 세션 정책이 필요하다.
create function private.actor_session(p_now timestamptz,
    out account_id uuid, out session_id uuid, out otp_verified_at timestamptz, out password_verified_at timestamptz)
  language plpgsql stable security invoker set search_path = '' as $$
declare
  a record;
  s record;
begin
  if p_now is null then
    raise exception 'actor_session: 판정 시각 없음' using errcode = 'GA002';
  end if;
  select * into a from private.request_actor();
  select x.id, x.account_id, x.audience, x.otp_verified_at, x.password_verified_at, x.expires_at into s
    from private.auth_sessions x where x.id = a.session_id and x.account_id = a.user_id;
  if s.id is null or s.audience <> 'member_app' or s.expires_at <= p_now then
    raise exception 'actor_session: 세션 없음' using errcode = 'GA001';
  end if;
  account_id := s.account_id;
  session_id := s.id;
  otp_verified_at := s.otp_verified_at;
  password_verified_at := s.password_verified_at;
end $$;

-- 최근 인증 판정(V2 auth_set_password·Spring RecentAuthentication 과 같은 경계: 확인 시각 ≤ 지금, 지난 시간 < 허용 시간).
create function private.is_recent(p_verified_at timestamptz, p_window_seconds integer, p_now timestamptz) returns boolean
  language sql immutable parallel safe set search_path = '' as $$
  select coalesce(p_verified_at is not null and p_window_seconds is not null and p_window_seconds > 0
                  and p_verified_at <= p_now
                  and p_verified_at > p_now - pg_catalog.make_interval(secs => p_window_seconds), false)
$$;

-- 가입 입력 정규화(05 2절 1, 07 3장 Profile). 이름 앞뒤 공백 제거·날짜 표기 통일, 약관 id 집합은 정렬한다.
--   공백 이름·허용 외 성별·NULL·약관 id 의 NULL 원소·중복은 GA002(INVALID_INPUT). 약관 개수·종류는 check_terms(GA007).
create function private.normalize_signup_input(p_name text, p_birth_date date, p_gender text, p_term_ids uuid[])
  returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_name text;
begin
  v_name := pg_catalog.regexp_replace(p_name, '^\s+|\s+$', '', 'g');
  if v_name is null or v_name = '' or p_gender is null or p_gender not in ('male', 'female') or p_birth_date is null then
    raise exception 'normalize_signup_input: 이름 공백·성별·생년월일' using errcode = 'GA002';
  end if;
  if p_term_ids is null or pg_catalog.array_position(p_term_ids, null) is not null
     or (select pg_catalog.count(*) from pg_catalog.unnest(p_term_ids) x)
        <> (select pg_catalog.count(distinct x) from pg_catalog.unnest(p_term_ids) x) then
    raise exception 'normalize_signup_input: 약관 id 집합(NULL 원소·중복)' using errcode = 'GA002';
  end if;
  return pg_catalog.jsonb_build_object(
           'name', v_name, 'birth_date', pg_catalog.to_char(p_birth_date, 'YYYY-MM-DD'), 'gender', p_gender,
           'term_ids', (select coalesce(pg_catalog.jsonb_agg(x::text order by x), '[]'::jsonb)
                          from pg_catalog.unnest(p_term_ids) x));
end $$;

-- core.check_terms(05 3장, 06 내부 실행 목록 "가입·신청, 상속"): 02 에서 종류별 effective_at ≤ t 중 최신 id 를 구해
--   제출 id 집합과 정확히 같은지 본다. 낡은 버전·누락·초과·타 종류·현행 없음은 GA007(TERMS_CHANGED). 확인된 id(정렬)를 돌려준다.
create function core.check_terms(p_at timestamptz, p_kinds text[], p_term_ids uuid[]) returns uuid[]
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_current uuid[];
  v_given uuid[];
begin
  if p_at is null or p_kinds is null or pg_catalog.cardinality(p_kinds) = 0 then
    raise exception 'check_terms: 판정 시각·종류 필요' using errcode = 'GA002';
  end if;
  select pg_catalog.array_agg(c order by c) into v_current
    from (select (select t.id from app.terms t
                   where t.kind = k and t.effective_at <= p_at
                   order by t.effective_at desc limit 1) c
            from pg_catalog.unnest(p_kinds) k) s;
  select pg_catalog.array_agg(x order by x) into v_given from pg_catalog.unnest(p_term_ids) x;
  if v_current is null or pg_catalog.array_position(v_current, null) is not null
     or v_given is null or v_given is distinct from v_current then
    raise exception 'check_terms: 현행 약관과 다름' using errcode = 'GA007';
  end if;
  return v_current;
end $$;

revoke all on function private.command_input_hash(jsonb), private.request_lock_key(text, uuid, text, uuid),
  private.lock_request_key(text, uuid, text, uuid), private.resolve_result(text, uuid, text, uuid, bytea),
  private.actor_session(timestamptz), private.is_recent(timestamptz, integer, timestamptz),
  private.normalize_signup_input(text, date, text, uuid[]), core.check_terms(timestamptz, text[], uuid[])
  from public;

-- 스키마 USAGE: 가입 소유자는 01·02·03·25(app)와 core.check_terms(core). 나머지 새 소유자는 app·private.
-- gym_auth 는 찾기 발송의 가입 완료 확인(01 읽기) 때문에 app USAGE 를 받는다. gym_app 은 app·core USAGE 가 없다.
grant usage on schema app, core to gym_signup;
grant usage on schema app, private to gym_phone_change, gym_withdrawal, gym_device_write;
grant usage on schema app to gym_auth;

-- 도우미 EXECUTE(쓰는 소유자만)
grant execute on function private.request_actor(), private.actor_session(timestamptz),
  private.is_recent(timestamptz, integer, timestamptz)
  to gym_signup, gym_phone_change, gym_withdrawal, gym_device_write;
grant execute on function private.lock_namespace(text), private.account_lock_key(uuid), private.lock_account(uuid)
  to gym_phone_change, gym_withdrawal;
grant execute on function private.normalize_signup_input(text, date, text, uuid[]), core.check_terms(timestamptz, text[], uuid[])
  to gym_signup;
grant execute on function private.command_input_hash(jsonb), private.resolve_result(text, uuid, text, uuid, bytea)
  to gym_signup, gym_device_write;
grant execute on function private.lock_namespace(text), private.hash_lock_key(bytea),
  private.request_lock_key(text, uuid, text, uuid), private.lock_request_key(text, uuid, text, uuid)
  to gym_device_write;

-- -------------------------------------------------------------------------------------
-- 4. 소유자별 표 권한과 정책(06 테이블별 적용표·내부 정책의 동작별 조건. 열은 실제로 쓰는 것만, 정책은 역할·동작별)
--    정책의 주체 조건은 거래 한정 설정값(private.request_actor)이다. 행별 대조는 함수가 다시 한다.
-- -------------------------------------------------------------------------------------

-- 4-1. 가입 소유자 gym_signup(06 "01·03 가입 경로와 31·32의 가입 판정 열만")
grant select (id, kind, phone, password_changed_at) on private.accounts to gym_signup;
create policy accounts_signup_select on private.accounts for select to gym_signup
  using (id = (select ra.user_id from private.request_actor() ra));
grant select (id, account_id, audience, otp_verified_at, password_verified_at, expires_at) on private.auth_sessions to gym_signup;
create policy auth_sessions_signup_select on private.auth_sessions for select to gym_signup
  using (id = (select ra.session_id from private.request_actor() ra)
         and account_id = (select ra.user_id from private.request_actor() ra));
grant select (id, auth_user_id), insert (auth_user_id, phone, name, birth_date, gender) on app.members to gym_signup;
create policy members_signup_select on app.members for select to gym_signup
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
-- 06 "가입은 U·확정 번호 고정": 새 행은 주체 계정이고 번호는 그 계정(31)의 확인된 번호다.
create policy members_signup_insert on app.members for insert to gym_signup
  with check (auth_user_id = (select ra.user_id from private.request_actor() ra)
              and phone = (select a.phone from private.accounts a
                            where a.id = (select ra.user_id from private.request_actor() ra)));
grant select (id, kind, effective_at) on app.terms to gym_signup;
create policy terms_signup_select on app.terms for select to gym_signup using (true);
grant insert (subject_id, term_id, accepted_at) on app.term_acceptances to gym_signup;
create policy term_acceptances_signup_insert on app.term_acceptances for insert to gym_signup
  with check (subject_id in (select m.id from app.members m
                              where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_signup;
create policy command_results_signup_select on app.command_results for select to gym_signup
  using (actor_kind = 'member' and operation = 'complete_signup'
         and actor_id in (select m.id from app.members m
                           where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
create policy command_results_signup_insert on app.command_results for insert to gym_signup
  with check (actor_kind = 'member' and operation = 'complete_signup'
              and actor_id in (select m.id from app.members m
                                where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 4-2. 인증 소유자 gym_auth: 찾기(reset) 발송의 가입 완료 확인만(01 의 계정 열). 01 의 다른 열·쓰기는 없다.
grant select (auth_user_id) on app.members to gym_auth;
create policy members_auth_select on app.members for select to gym_auth using (true);

-- 4-3. 번호 변경 소유자 gym_phone_change(06 번호 변경: 31·01 의 phone 과 식별 열만 SELECT·UPDATE)
--   점유 검사는 모든 계정·회원의 번호를 봐야 하므로 SELECT 는 true, 갱신은 주체 계정의 행만·번호 형식 고정이다.
grant select (id, account_id, audience, otp_verified_at, password_verified_at, expires_at) on private.auth_sessions
  to gym_phone_change;
create policy auth_sessions_phone_change_select on private.auth_sessions for select to gym_phone_change
  using (id = (select ra.session_id from private.request_actor() ra)
         and account_id = (select ra.user_id from private.request_actor() ra));
grant select (id, kind, phone), update (phone) on private.accounts to gym_phone_change;
create policy accounts_phone_change_select on private.accounts for select to gym_phone_change using (true);
create policy accounts_phone_change_update on private.accounts for update to gym_phone_change
  using (id = (select ra.user_id from private.request_actor() ra) and kind = 'member')
  with check (id = (select ra.user_id from private.request_actor() ra) and kind = 'member'
              and phone ~ '^8210[0-9]{8}$');
grant select (id, auth_user_id, phone), update (phone) on app.members to gym_phone_change;
create policy members_phone_change_select on app.members for select to gym_phone_change using (true);
create policy members_phone_change_update on app.members for update to gym_phone_change
  using (auth_user_id = (select ra.user_id from private.request_actor() ra))
  with check (auth_user_id = (select ra.user_id from private.request_actor() ra) and phone ~ '^8210[0-9]{8}$');

-- 4-4. 탈퇴 소유자 gym_withdrawal(06 01 "탈퇴 D", 25 "탈퇴 D 관련 N·A만", 31 삭제. 32·33·23 은 FK 연쇄)
grant select (id, account_id, audience, otp_verified_at, password_verified_at, expires_at) on private.auth_sessions
  to gym_withdrawal;
create policy auth_sessions_withdrawal_select on private.auth_sessions for select to gym_withdrawal
  using (id = (select ra.session_id from private.request_actor() ra)
         and account_id = (select ra.user_id from private.request_actor() ra));
grant select (id), delete on private.accounts to gym_withdrawal;
create policy accounts_withdrawal_select on private.accounts for select to gym_withdrawal
  using (id = (select ra.user_id from private.request_actor() ra));
create policy accounts_withdrawal_delete on private.accounts for delete to gym_withdrawal
  using (id = (select ra.user_id from private.request_actor() ra) and kind = 'member');
-- 01: 잠금(FOR UPDATE)에 UPDATE 권한이 필요해 id 열만 주고 WITH CHECK false 로 실제 갱신은 막는다(06 2절 잠금용 정책).
grant select (id, auth_user_id), update (id), delete on app.members to gym_withdrawal;
create policy members_withdrawal_select on app.members for select to gym_withdrawal
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
create policy members_withdrawal_lock on app.members for update to gym_withdrawal
  using (auth_user_id = (select ra.user_id from private.request_actor() ra)) with check (false);
create policy members_withdrawal_delete on app.members for delete to gym_withdrawal
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (actor_kind, actor_id), delete on app.command_results to gym_withdrawal;
create policy command_results_withdrawal_select on app.command_results for select to gym_withdrawal
  using (actor_kind = 'member' and actor_id in (select m.id from app.members m
                                                 where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
create policy command_results_withdrawal_delete on app.command_results for delete to gym_withdrawal
  using (actor_kind = 'member' and actor_id in (select m.id from app.members m
                                                 where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 4-5. 기기 소유자 gym_device_write(06 23 "RIUD 기기 등록·종료", 25 "공통 RI 주체·동작·R별")
--   23 SELECT·DELETE 와 잠금용 UPDATE USING 은 true: 제출 토큰의 다른 회원 행(인계 대상)을 정적 조건으로 좁힐 수 없다
--   (06 2절 "정책만으로 대상을 정할 수 없는 내부 동작은 해당 전용 역할에 한해 true", 전환 전 journey-6 I12). 대상 행은
--   함수가 (N,S) 또는 제출 토큰으로 고정한다. 새 행·갱신 결과는 정적 조건(본인 N·요청 S).
grant select (id, account_id, audience, otp_verified_at, password_verified_at, expires_at) on private.auth_sessions
  to gym_device_write;
create policy auth_sessions_device_write_select on private.auth_sessions for select to gym_device_write
  using (id = (select ra.session_id from private.request_actor() ra)
         and account_id = (select ra.user_id from private.request_actor() ra));
grant select (id, auth_user_id), update (id) on app.members to gym_device_write;
create policy members_device_write_select on app.members for select to gym_device_write
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
create policy members_device_write_lock on app.members for update to gym_device_write
  using (auth_user_id = (select ra.user_id from private.request_actor() ra)) with check (false);
grant select (id, member_id, session_id, token, registered_at),
      insert (member_id, session_id, token, platform, registered_at),
      update (platform, registered_at), delete on app.push_devices to gym_device_write;
create policy push_devices_device_write_select on app.push_devices for select to gym_device_write using (true);
create policy push_devices_device_write_insert on app.push_devices for insert to gym_device_write
  with check (member_id in (select m.id from app.members m
                             where m.auth_user_id = (select ra.user_id from private.request_actor() ra))
              and session_id = (select ra.session_id from private.request_actor() ra));
create policy push_devices_device_write_update on app.push_devices for update to gym_device_write
  using (true)
  with check (member_id in (select m.id from app.members m
                             where m.auth_user_id = (select ra.user_id from private.request_actor() ra))
              and session_id = (select ra.session_id from private.request_actor() ra));
create policy push_devices_device_write_delete on app.push_devices for delete to gym_device_write using (true);
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref),
      insert (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
   on app.command_results to gym_device_write;
create policy command_results_device_write_select on app.command_results for select to gym_device_write
  using (actor_kind = 'member' and operation = 'register_device'
         and actor_id in (select m.id from app.members m
                           where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));
create policy command_results_device_write_insert on app.command_results for insert to gym_device_write
  with check (actor_kind = 'member' and operation = 'register_device'
              and actor_id in (select m.id from app.members m
                                where m.auth_user_id = (select ra.user_id from private.request_actor() ra)));

-- 진입 함수 소유자가 private 에 함수를 만들 수 있도록 같은 거래 안에서 CREATE 를 임시로 준다(local-setup 작성 규칙).
grant create on schema private to gym_signup, gym_auth, gym_phone_change, gym_withdrawal, gym_device_write;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. 02 signup_status·03 complete_signup(소유 gym_signup, SECURITY DEFINER)
-- -------------------------------------------------------------------------------------
set role gym_signup;

-- 02 signup_status() → b(05 3장, 06 "자기 01 존재만"). 세션이 없으면 GA001, 관리자 전용 계정은 GA004(ACCESS_DENIED).
--   다음 단계 연결 지점: 04 center_admins 매핑이 있는 계정도 관리자 전용으로 GA004(04 표를 만드는 단계).
create function private.signup_status(p_now timestamptz) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  s record;
  v_kind text;
begin
  select * into s from private.actor_session(p_now);
  select a.kind into v_kind from private.accounts a where a.id = s.account_id;
  if v_kind is null then
    raise exception 'signup_status: 계정 없음' using errcode = 'GA001';
  elsif v_kind <> 'member' then
    raise exception 'signup_status: 관리자 전용 계정' using errcode = 'GA004';
  end if;
  return exists (select 1 from app.members m where m.auth_user_id = s.account_id);
end $$;

-- 03 complete_signup(name, birth_date, gender, term_ids, R) → N(05 3장, 07 3장 03, 04 01·03).
--   순서: 세션(GA001) → 입력 정규화(GA002) → U 계정 잠금 → 새 문장으로 세션·31·01 재조회 →
--   [이미 회원] 같은 R·같은 해시는 저장한 N, 다른 해시는 GA006, 새 R 은 25 에 기록하고 기존 N(프로필을 덮지 않는다) →
--   [미완료자] 최근 인증번호 확인(p_otp_window_seconds, 10분)·31 의 확인된 번호와 비밀번호 설정(없으면 GA003) →
--   관리자 전용 계정(GA004) → 만 14세(한국 날짜, 당일 허용·전날 거절, GA002) → 가입용 현행 약관 service·privacy(GA007) →
--   01(31 의 번호, push_enabled 기본 true)·03(accepted_at = 판정 시각)·25 를 한 번에 만든다.
--   N 생성 전 거절은 25 에 쓰지 않는다(오류로 전체 롤백). 01 의 번호 고유 충돌은 STATE_CHANGED(GA005).
--   전환 전 옛 순서(31 쓰기 → U 잠금 → 재조회 → 01·03·25)를 따른다. 31 은 A2 가 이미 만들었으므로 31 쓰기가 없다
--   (05 의 "01을 먼저 삽입"은 전환 전 31 FK 행 쓰기를 가리키던 문구라 대응표 V3 절에 차이를 적는다).
--   다음 단계 연결 지점: 04 center_admins 매핑(관리 권한) 부재 확인.
create function private.complete_signup(
    p_name text, p_birth_date date, p_gender text, p_term_ids uuid[], p_request_id uuid,
    p_now timestamptz, p_otp_window_seconds integer)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  a record;
  v_input jsonb;
  v_hash bytea;
  v_member uuid;
  v_prev record;
  v_terms uuid[];
  v_constraint text;
begin
  if p_request_id is null or p_now is null or p_otp_window_seconds is null or p_otp_window_seconds <= 0 then
    raise exception 'complete_signup: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  v_input := private.normalize_signup_input(p_name, p_birth_date, p_gender, p_term_ids);
  v_hash := private.command_input_hash(v_input);

  perform private.lock_account(s.account_id);
  -- 잠금 뒤 새 문장으로 세션·계정·회원을 다시 읽는다(D4)
  select * into s from private.actor_session(p_now);
  select x.id, x.kind, x.phone, x.password_changed_at into a from private.accounts x where x.id = s.account_id;
  if a.id is null then
    raise exception 'complete_signup: 계정 없음' using errcode = 'GA001';
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id;

  if v_member is not null then
    select rr.state, rr.result_code, rr.result_ref into v_prev
      from private.resolve_result('member', v_member, 'complete_signup', p_request_id, v_hash) rr;
    if found then
      if v_prev.state = 'CONFLICT' then
        raise exception 'complete_signup: 같은 요청 키의 다른 입력' using errcode = 'GA006';
      end if;
      return v_prev.result_ref;
    end if;
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
    values ('member', v_member, 'complete_signup', p_request_id, v_hash, 'OK', v_member);
    return v_member;
  end if;

  -- 미완료자 판정(05 3장 complete_signup)
  if not private.is_recent(s.otp_verified_at, p_otp_window_seconds, p_now) then
    raise exception 'complete_signup: 최근 인증번호 확인 없음' using errcode = 'GA003';
  end if;
  if a.phone is null or a.password_changed_at is null then
    raise exception 'complete_signup: 확인된 번호 또는 비밀번호 없음' using errcode = 'GA003';
  end if;
  if a.kind <> 'member' then
    raise exception 'complete_signup: 관리자 전용 계정' using errcode = 'GA004';
  end if;
  if ((v_input ->> 'birth_date')::date + interval '14 years')::date > (p_now at time zone 'Asia/Seoul')::date then
    raise exception 'complete_signup: 만 14세 미만' using errcode = 'GA002';
  end if;
  v_terms := core.check_terms(p_now, array['privacy', 'service'], p_term_ids);

  begin
    insert into app.members (auth_user_id, phone, name, birth_date, gender)
    values (s.account_id, a.phone, v_input ->> 'name', (v_input ->> 'birth_date')::date, v_input ->> 'gender')
    returning id into v_member;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint in ('members_phone_key', 'members_auth_user_id_key') then
      raise exception 'complete_signup: 번호 선점' using errcode = 'GA005';
    end if;
    raise;
  end;
  insert into app.term_acceptances (subject_id, term_id, accepted_at)
  select v_member, x, p_now from pg_catalog.unnest(v_terms) x;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values ('member', v_member, 'complete_signup', p_request_id, v_hash, 'OK', v_member);
  return v_member;
end $$;

revoke all on function private.signup_status(timestamptz),
  private.complete_signup(text, date, text, uuid[], uuid, timestamptz, integer) from public;
grant execute on function private.signup_status(timestamptz),
  private.complete_signup(text, date, text, uuid[], uuid, timestamptz, integer) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. 번호 변경(06 번호 변경, 05 3장 change_phone, 07 A6)
--    private.change_phone(소유 gym_phone_change): U 계정 잠금 → 세션·31 재조회 → 새 번호의 31·01 점유 검사 → 31·01 갱신.
--    gym_auth 의 A6 진입 함수만 부른다(인증번호 확인과 같은 거래).
-- -------------------------------------------------------------------------------------
set role gym_phone_change;
create function private.change_phone(p_phone text, p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_kind text;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$' or p_now is null then
    raise exception 'change_phone: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  perform private.lock_account(s.account_id);
  select * into s from private.actor_session(p_now);
  if not private.is_recent(s.password_verified_at, p_password_window_seconds, p_now) then
    raise exception 'change_phone: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  select a.kind into v_kind from private.accounts a where a.id = s.account_id;
  if v_kind is distinct from 'member' then
    raise exception 'change_phone: 회원 계정 아님' using errcode = 'GA001';
  end if;
  -- 미완료 계정을 포함해 어느 계정(본인 포함)·회원이든 그 번호를 쓰면 변경하지 않는다(07 A6, A1 change_phone 과 같은 판정)
  if exists (select 1 from private.accounts a where a.phone = p_phone)
     or exists (select 1 from app.members m where m.phone = p_phone) then
    raise exception 'change_phone: 이미 등록된 번호' using errcode = 'GA002';
  end if;
  begin
    update private.accounts set phone = p_phone where id = s.account_id;
    -- 회원 행이 없는 계정은 31 만 바꾼다(05 3장)
    update app.members set phone = p_phone where auth_user_id = s.account_id;
  exception when unique_violation then
    raise exception 'change_phone: 이미 등록된 번호' using errcode = 'GA002';
  end;
end $$;
revoke all on function private.change_phone(text, timestamptz, integer) from public;
grant execute on function private.change_phone(text, timestamptz, integer) to gym_auth;
reset role;

-- -------------------------------------------------------------------------------------
-- 7. 34 request_withdrawal(소유 gym_withdrawal, SECURITY DEFINER. 05 5장 해제와 탈퇴, 04 관계와 삭제 순서 1~3)
--    한 거래(동시성 단순화 결정 5): U 계정 잠금 → 세션 재조회 → 같은 세션의 최근 비밀번호 확인(5분, 없으면 GA003) →
--    01 잠금(없으면 GA008) → [다음 단계 연결 지점: 06·08·04 관련 C 를 UUID 순으로 잠그고 09 사본·08 withdrawn·
--    06 pending erase_join·04 회수와 계정 FK 해제·24] → 그 N 의 25 삭제 → 01 삭제(23 연쇄, 21·22·24 는 다음 단계) →
--    31 삭제(32·33·35 세션 행 연쇄). 성공·거절 모두 25 를 쓰지 않는다. 03 의 subject_id 는 사본이라 남는다.
--    26(근거 시각 보관)은 실행 통로와 함께 다음 단계에서 만든다. 커밋 뒤 같은 번호로 새 U·N 가입이 바로 가능하다.
-- -------------------------------------------------------------------------------------
set role gym_withdrawal;
create function private.request_withdrawal(p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_member uuid;
  v_deleted integer;
begin
  if p_now is null or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'request_withdrawal: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  perform private.lock_account(s.account_id);
  select * into s from private.actor_session(p_now);
  if not private.is_recent(s.password_verified_at, p_password_window_seconds, p_now) then
    raise exception 'request_withdrawal: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id for update;
  if v_member is null then
    raise exception 'request_withdrawal: 가입 미완료' using errcode = 'GA008';
  end if;
  delete from app.command_results r where r.actor_kind = 'member' and r.actor_id = v_member;
  delete from app.members m where m.id = v_member;
  delete from private.accounts a where a.id = s.account_id;
  get diagnostics v_deleted = row_count;
  if v_deleted <> 1 then
    raise exception 'request_withdrawal: 계정 삭제 실패' using errcode = 'GA005';
  end if;
end $$;
revoke all on function private.request_withdrawal(timestamptz, integer) from public;
grant execute on function private.request_withdrawal(timestamptz, integer) to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 8. 32 register_device·33 remove_device(소유 gym_device_write, SECURITY DEFINER. 05 8장, 04 23, 07 32·E1)
-- -------------------------------------------------------------------------------------
set role gym_device_write;

-- 32 register_device(token, platform, reset, R) → V.
--   입력 검사(공백 토큰·플랫폼·reset, GA002) → 세션(GA001) → 본인 01(없으면 GA008) → 해시(정규화 입력 + 검증한 S) →
--   요청 키 잠금 → 기존 결과(같은 해시는 과거 V 그대로·교체 재실행 없음, 다른 해시는 GA006) → 01 잠금 → 세션 재검사 →
--   제출 토큰 잠금(72007, 행 부재 포함) → 같은 N·S 또는 제출 토큰의 23 을 id 순으로 잠금 → 같은 N·S·토큰이고
--   reset=false 면 V 유지(platform·이전과 구별되는 registered_at 만 갱신), 그 밖에는 0~2행을 지우고 새 V 한 건 → 25.
--   세션이 그사이 지워졌으면(로그아웃 커밋) 23 의 세션 FK 가 막고 GA001 이다. 24(종속 발송) 연쇄는 다음 단계.
create function private.register_device(
    p_token text, p_platform text, p_reset boolean, p_request_id uuid, p_now timestamptz)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_member uuid;
  v_input jsonb;
  v_hash bytea;
  v_prev record;
  v_keep uuid;
  v_new uuid;
begin
  if p_token is null or pg_catalog.length(pg_catalog.btrim(p_token)) = 0 or pg_catalog.length(p_token) > 4096
     or p_platform is null or p_platform not in ('ios', 'android') or p_reset is null or p_request_id is null
     or p_now is null then
    raise exception 'register_device: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id;
  if v_member is null then
    raise exception 'register_device: 가입 미완료' using errcode = 'GA008';
  end if;
  v_input := pg_catalog.jsonb_build_object('token', p_token, 'platform', p_platform, 'reset', p_reset);
  v_hash := private.command_input_hash(v_input || pg_catalog.jsonb_build_object('session_id', s.session_id));

  perform private.lock_request_key('member', v_member, 'register_device', p_request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result('member', v_member, 'register_device', p_request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'register_device: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    return v_prev.result_ref;
  end if;

  perform 1 from app.members m where m.id = v_member and m.auth_user_id = s.account_id for no key update;
  if not found then
    raise exception 'register_device: 회원 변경' using errcode = 'GA005';
  end if;
  select * into s from private.actor_session(p_now);

  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('push_token'),
            private.hash_lock_key(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))));
  perform 1 from app.push_devices d
   where (d.member_id = v_member and d.session_id = s.session_id) or d.token = p_token
   order by d.id for update;

  begin
    select d.id into v_keep from app.push_devices d
     where d.member_id = v_member and d.session_id = s.session_id and d.token = p_token and not p_reset;
    if v_keep is not null then
      update app.push_devices d
         set platform = p_platform,
             registered_at = greatest(p_now, d.registered_at + interval '1 microsecond')
       where d.id = v_keep;
      v_new := v_keep;
    else
      delete from app.push_devices d where (d.member_id = v_member and d.session_id = s.session_id) or d.token = p_token;
      insert into app.push_devices (member_id, session_id, token, platform, registered_at)
      values (v_member, s.session_id, p_token, p_platform, p_now)
      returning id into v_new;
    end if;
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
    values ('member', v_member, 'register_device', p_request_id, v_hash, 'OK', v_new);
  exception when foreign_key_violation then
    raise exception 'register_device: 세션 없음' using errcode = 'GA001';
  end;
  return v_new;
end $$;

-- 33 remove_device(V?)(05 8장 로그아웃 1·2, 06 5장 로그아웃 1). E1 의 gym_auth 진입 함수가 같은 거래에서 부른다.
--   회원 01 이 없는 세션(가입 전 임시 로그인)은 기기 처리 없이 끝낸다. 01 잠금 뒤 자기 N·현재 S 의 23 을 모두 지운다.
--   V 생략은 실제 미등록일 때만 허용하고 등록이 있으면 GA005(STATE_CHANGED, 이 단계에서 정함). 지정한 V 가 이미 없거나
--   다른 N·S 로 인계됐다면 그 행은 건드리지 않는다(N·S 조건으로만 지운다). 24 연쇄는 다음 단계.
create function private.remove_device(p_device_id uuid, p_now timestamptz)
  returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_member uuid;
  v_deleted integer;
begin
  select * into s from private.actor_session(p_now);
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id for no key update;
  if v_member is null then
    return 0;
  end if;
  if p_device_id is null
     and exists (select 1 from app.push_devices d where d.member_id = v_member and d.session_id = s.session_id) then
    raise exception 'remove_device: 등록된 기기가 있는데 V 생략' using errcode = 'GA005';
  end if;
  delete from app.push_devices d where d.member_id = v_member and d.session_id = s.session_id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;

revoke all on function private.register_device(text, text, boolean, uuid, timestamptz),
  private.remove_device(uuid, timestamptz) from public;
grant execute on function private.register_device(text, text, boolean, uuid, timestamptz) to gym_app;
grant execute on function private.remove_device(uuid, timestamptz) to gym_auth;
reset role;

-- -------------------------------------------------------------------------------------
-- 9. gym_auth 진입 함수: A6 번호 변경, E1 로그아웃(기기 정리 포함), V2 함수 세 개 다시 정의
--    V2 는 main 에 병합되어 고치지 않는다. 같은 서명의 함수는 CREATE OR REPLACE(소유자·EXECUTE 유지), 서명이 바뀐
--    auth_logout 은 V2 의 한 인자 함수를 지우고 새로 만든다.
-- -------------------------------------------------------------------------------------
set role gym_auth;

-- A6 번호 변경(07 A6). result: ok / invalid / expired / attempts_exceeded.
--   새 번호의 인증번호 번호 잠금(72003, A1·A2 와 같은 직렬화) → 주체 세션(GA001) → 같은 세션의 최근 비밀번호 확인
--   (p_password_window_seconds, 10분. 없으면 시도를 쓰지 않고 GA003) → 새 번호의 가장 최근 change_phone 발송 건 확인
--   (오입력은 attempts 를 늘려 커밋해야 하므로 오류가 아닌 값) → 성공하면 같은 거래에서 private.change_phone 으로
--   31·01 번호를 바꾼다. 점유 충돌 등으로 change_phone 이 거절하면 인증번호 소진까지 전체 롤백이다.
create function private.auth_change_phone(
    p_phone text, p_code_hash bytea, p_now timestamptz, p_max_attempts integer, p_password_window_seconds integer)
  returns text
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
  c private.otp_challenges;
begin
  if p_phone is null or p_phone !~ '^8210[0-9]{8}$' or p_code_hash is null or p_now is null
     or p_max_attempts is null or p_max_attempts <= 0
     or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'auth_change_phone: 인자 오류' using errcode = 'GA002';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.substr(p_phone, 5)::integer);
  s := private.auth_actor_session(p_now, 'member_app', false);
  if not (s.password_verified_at is not null and s.password_verified_at <= p_now
          and s.password_verified_at > p_now - pg_catalog.make_interval(secs => p_password_window_seconds)) then
    raise exception 'auth_change_phone: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  -- 잠금 없이 읽는다(V2 auth_verify_otp 와 같은 이유. 같은 번호의 쓰기는 번호 잠금으로 직렬화됨)
  select * into c from private.otp_challenges o
   where o.phone = p_phone and o.purpose = 'change_phone' and o.outcome = 'sent' order by o.sent_at desc limit 1;
  if c.id is null or c.consumed_at is not null then
    return 'invalid';
  end if;
  if c.expires_at <= p_now then
    return 'expired';
  end if;
  if c.attempts >= p_max_attempts then
    return 'attempts_exceeded';
  end if;
  if c.code_hash <> p_code_hash then
    update private.otp_challenges set attempts = attempts + 1 where id = c.id;
    return 'invalid';
  end if;
  update private.otp_challenges set attempts = attempts + 1, consumed_at = p_now where id = c.id;
  perform private.change_phone(p_phone, p_now, p_password_window_seconds);
  return 'ok';
end $$;

-- E1 로그아웃(07 E1, 05 8장): 같은 거래에서 33 remove_device(해당 N·S 의 기기 전부, 인계된 V 보존, 실제 미등록만
--   V=NULL) → 주체 세션 행 삭제(33 갱신 토큰·35 재확인 실패는 연쇄). 이미 없으면 GA001(재전송의 SESSION_INVALID 는 완료).
--   잠금 순서: remove_device 의 01 잠금 → 세션 32 행 잠금(기기 등록의 01 잠금 → 23 삽입 순서와 같다).
drop function private.auth_logout(timestamptz);
create function private.auth_logout(p_now timestamptz, p_device_id uuid)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s private.auth_sessions;
begin
  perform private.remove_device(p_device_id, p_now);
  s := private.auth_actor_session(p_now, 'member_app', true);
  delete from private.auth_sessions where id = s.id;
end $$;

-- A1 인증번호 발송: V2 와 같고, 찾기(reset)의 가입 여부를 "member 계정 있음"에서 "가입 완료(01 있음)"로 바꾼다
--   (01 9장·05 3장 4 "가입된 계정이 없어요", V2 의 다음 단계 한계 해소). 순서는 V2 그대로 제한 검사 → 가입 여부 판정이다.
create or replace function private.auth_issue_otp(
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

  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_phone'),
                                           pg_catalog.substr(p_phone, 5)::integer);
  if p_ip_hash is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('otp_ip'), private.hash_lock_key(p_ip_hash));
  end if;

  if p_purpose = 'change_phone' then
    perform private.auth_actor_session(p_now, 'member_app', false);
  end if;

  v_now := greatest(p_now,
    (select max(o.sent_at) from private.otp_challenges o
      where o.phone = p_phone and o.sent_at <= p_now + interval '5 minutes'),
    (select max(o.sent_at) from private.otp_challenges o
      where p_ip_hash is not null and o.client_ip_hash = p_ip_hash and o.sent_at <= p_now + interval '5 minutes'));

  select max(o.sent_at) into v_last from private.otp_challenges o
   where o.phone = p_phone and o.purpose = p_purpose and o.sent_at <= v_now;
  if v_last is not null and v_last + pg_catalog.make_interval(secs => p_resend_seconds) > v_now then
    v_wait := extract(epoch from (v_last + pg_catalog.make_interval(secs => p_resend_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;

  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.phone = p_phone and o.sent_at > v_now - pg_catalog.make_interval(secs => p_phone_window_seconds)
     and o.sent_at <= v_now;
  if v_count >= p_phone_window_max then
    v_wait := extract(epoch from (v_oldest + pg_catalog.make_interval(secs => p_phone_window_seconds) - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
  select count(*), min(o.sent_at) into v_count, v_oldest from private.otp_challenges o
   where o.phone = p_phone and o.sent_at > v_now - v_day and o.sent_at <= v_now;
  if v_count >= p_phone_daily_max then
    v_wait := extract(epoch from (v_oldest + v_day - v_now));
    return query select 'rate_limited'::text, greatest(1, pg_catalog.ceil(v_wait))::integer;
    return;
  end if;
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

  -- 가입 여부 판정은 제한을 통과한 요청에만 한다. 찾기는 가입을 마친 회원(01)의 계정이 있어야 발송한다.
  if p_purpose = 'reset' then
    if not exists (select 1 from private.accounts a join app.members m on m.auth_user_id = a.id
                    where a.phone = p_phone and a.kind = 'member') then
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
  update private.accounts set last_otp_sent_at = v_now where phone = p_phone;
  return query select 'sent'::text, null::integer;
end $$;

-- A3 3단계(성공 확정): V2 와 같고, 성공하면 그 번호의 오래된 결과 미정 예약(failed_at 이 판정 시각보다 1분 넘게 이른
--   pending)도 해제한다(V2 이월 보완 (a)). 확정 전에 끊긴 예약이 성공 뒤에도 연속 실패로 남아 정상 회원을 잠그지 않게 한다.
--   1분 안의 pending 은 지금 비교 중인 동시 요청일 수 있으므로 V2 처럼 남겨 결과대로 센다(1분은 bcrypt 비교·연결 대기
--   30초·잠금 대기 2초보다 넉넉한 값). 해제는 cleared_at 만 쓰고 status 는 그대로다(IP별 실패 수에는 계속 센다).
create or replace function private.auth_open_password_session(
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
  v_now := greatest(p_now, (select max(f.failed_at) from private.password_failures f
                             where f.kind = 'login' and f.phone = v_phone and f.cleared_at is null
                               and f.status = 'failed' and f.failed_at <= p_now + interval '5 minutes'));
  update private.password_failures f set cleared_at = v_now
   where f.kind = 'login' and f.phone = v_phone and f.cleared_at is null
     and ((f.status = 'failed' and f.failed_at <= v_now)
          or (f.status = 'pending' and f.failed_at < p_now - interval '1 minute'));
  return query select o.session_id, o.session_expires_at
    from private.auth_open_session(p_account_id, null, true, p_refresh_hash, p_now, p_session_ttl_seconds) o;
end $$;

-- password-check 3단계(성공 확정): V2 와 같고, A3 성공과 같이 이 세션의 오래된(1분 넘게 이른) pending 도 해제한다(이월 (a)).
create or replace function private.auth_mark_password_verified(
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
  v_now := greatest(p_now, (select max(f.failed_at) from private.password_failures f
                             where f.kind = 'password_check' and f.session_id = s.id and f.cleared_at is null
                               and f.status = 'failed' and f.failed_at <= p_now + interval '5 minutes'));
  update private.password_failures f set cleared_at = v_now
   where f.kind = 'password_check' and f.session_id = s.id and f.cleared_at is null
     and ((f.status = 'failed' and f.failed_at <= v_now)
          or (f.status = 'pending' and f.failed_at < p_now - interval '1 minute'));
  return p_now;
end $$;

revoke all on function private.auth_change_phone(text, bytea, timestamptz, integer, integer),
  private.auth_logout(timestamptz, uuid) from public;
grant execute on function private.auth_change_phone(text, bytea, timestamptz, integer, integer),
  private.auth_logout(timestamptz, uuid) to gym_app;
reset role;

-- private CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_signup, gym_auth, gym_phone_change, gym_withdrawal, gym_device_write;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_signup, gym_auth, gym_phone_change, gym_withdrawal, gym_device_write to %I '
                 'with inherit false, set false', current_user);
end $$;
