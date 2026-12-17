-- =====================================================================================
-- 8-9 첫 마이그레이션: 역할·권한 기반, Auth 미러(29·30), 자체 계정 표(31), auth 읽기 래퍼,
--                    01 members, 번호 동기화 트리거, advisory 잠금 규약
-- 근거: docs/plan/stages/08-backend.md 8-9 항목 1~9, docs/backend/06-security.md 2·3절,
--       docs/backend/04-table-specification.md 01·29·30·31, docs/backend/auth-constraint-design.md 결정 1~7
-- 범위 결정(2026-12-17, 오케스트레이터 승인 A안): 04·05·02·03·28 표와 check_actor·complete_signup 등
-- 업무 함수는 08 여정 작업 2~4에서 만든다. 실행 기록: docs/backend/evidence/2026-12-17-first-migration.md
--
-- 실행 주체: postgres(로컬 db reset·클라우드 db push). superuser 를 가정하지 않는다.
-- 이 파일은 CLI 가 한 거래로 적용한다(실측은 실행 기록). 생성·회수·선별 부여를 같은 거래에 둔다.
--
-- 이름(8-9 확정)
--   스키마  api(노출, invoker 만) / app(01~25 표) / private(비노출 진입점·내부 함수, 26·27·29·30·31 표) / core(업무 함수 전용, 지금은 비어 있음)
--   역할    gym_deploy             배포 전용 NOLOGIN 소유자(스키마·표·invoker 함수)
--           gym_session_mirror     세션 미러 트리거 실행 소유자(29 I·D, 30 D)
--           gym_admin_flag_mirror  관리 표시 미러 트리거 실행 소유자(30 I·D)
--           gym_phone_sync         번호 동기화 트리거 실행 소유자(01 phone)
--           gym_signup             complete_signup 소유자(래퍼 EXECUTE, 31 INSERT). 함수는 작업 3
--           gym_incomplete_cleanup 미완료 정리 선정 소유자(MFA 래퍼 EXECUTE). 함수는 정리 기준 결정 뒤
--   모두 NOLOGIN·NOINHERIT·NOBYPASSRLS. postgres 는 구성원 INHERIT FALSE·SET FALSE 가 평소 상태다.
--
-- SET 옵션 규칙(사용자 결정 2026-12-17: 배포할 때만 SET TRUE. 06-security.md 배포 기준 3 "SET ROLE 로 다른 소유자가 되지 못하게")
--   이 파일과 앞으로의 마이그레이션은 모두 다음 순서를 지킨다.
--     켜기: SET ROLE 이 필요한 구간 바로 앞에서 grant <쓸 gym 역할> to postgres with inherit false, set true;
--     작업: SET ROLE 로 소유자를 정해 객체를 만들고 기본 권한을 바꾼다. 구간 끝은 reset role;
--     끄기: 같은 파일(같은 거래) 안에서 grant <같은 역할> to postgres with inherit false, set false;
--   postgres 는 CREATE ROLE 때 자동으로 받은 ADMIN 행이 있어 스스로 켜고 끌 수 있다. 켜기·끄기는 같은 거래이므로
--   중간에 실패하면 함께 롤백된다. 끄기를 빠뜨리면 8-9 실행기의 G01(구성원 INHERIT·SET 모두 FALSE)이 FAIL 한다.
--   SET ROLE 로 만든 객체의 소유자와 ALTER DEFAULT PRIVILEGES 결과는 끈 뒤에도 그대로다(소유자·pg_default_acl 에 저장).
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 역할(클러스터 공용이므로 있으면 속성만 확인)
-- -------------------------------------------------------------------------------------
do $$
declare
  r text;
  a record;
begin
  foreach r in array array['gym_deploy', 'gym_session_mirror', 'gym_admin_flag_mirror',
                           'gym_phone_sync', 'gym_signup', 'gym_incomplete_cleanup'] loop
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
      from pg_catalog.pg_roles where rolname = r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '기존 역할 %의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름', r;
    end if;
  end loop;
end $$;

-- 배포 기준 3: postgres 는 구성원 INHERIT FALSE. 복원 작업 때만 INHERIT 를 켠다(06 백업 복원).
-- [SET 켜기] 아래 SET ROLE 구간(1~10절)에서만 SET TRUE. 10절 끝에서 끈다(머리 주석의 규칙).
-- SET FALSE 이면 SET ROLE·CREATE SCHEMA … AUTHORIZATION·ALTER … OWNER TO 가 42501 로 거절된다(8-9 실측).
grant gym_deploy, gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync, gym_signup, gym_incomplete_cleanup
   to postgres with inherit false, set true;

-- 함수 생성 역할별 전역 PUBLIC EXECUTE 기본값 회수(06 배포 기준 2). 스키마 단위 회수로는 전역값이 취소되지 않는다.
-- postgres 의 전역 기본값은 Supabase 관리 public 객체에도 걸리므로 바꾸지 않고(8-8 결정 5),
-- postgres 소유 함수(래퍼·대조)는 함수마다 명시적으로 회수한다.
-- FOR ROLE 지정은 그 역할의 권한 상속(INHERIT)이 필요하므로(8-9 실측 42501) 역할마다 SET ROLE 로 바꾼다.
set role gym_deploy;             alter default privileges revoke execute on functions from public; reset role;
set role gym_session_mirror;     alter default privileges revoke execute on functions from public; reset role;
set role gym_admin_flag_mirror;  alter default privileges revoke execute on functions from public; reset role;
set role gym_phone_sync;         alter default privileges revoke execute on functions from public; reset role;
set role gym_signup;             alter default privileges revoke execute on functions from public; reset role;
set role gym_incomplete_cleanup; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 스키마(배포 역할 소유). Data API 노출은 api 만(config.jsonc, 클라우드 대시보드는 생성 직후 변경)
-- -------------------------------------------------------------------------------------
create schema api authorization gym_deploy;
create schema app authorization gym_deploy;
create schema private authorization gym_deploy;
create schema core authorization gym_deploy;

-- 이후 스키마 권한·객체 생성은 소유자인 배포 역할로 한다(postgres 는 INHERIT FALSE 라 소유자 권한이 없다).
set role gym_deploy;
revoke all on schema api, app, private, core from public;
-- anon·authenticated 는 api USAGE 만. private 진입점·app(공지 열)·core 는 해당 기능을 만들 때 정한다.
grant usage on schema api to anon, authenticated;
-- postgres: 31 소유, auth 트리거 설치(트리거 함수 스키마 USAGE 필요), 래퍼 소유, 초기 적재·정기 대조
grant usage on schema private to postgres;
grant usage on schema private to gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync, gym_signup, gym_incomplete_cleanup;
grant usage on schema app to gym_phone_sync;

-- -------------------------------------------------------------------------------------
-- 3. 공통 시각 트리거 함수(06 2절: 변경형에만, 비노출 SECURITY INVOKER)
-- -------------------------------------------------------------------------------------

create function private.set_row_timestamps() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.updated_at := new.created_at;
  else
    new.created_at := old.created_at;
    new.updated_at := pg_catalog.clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function private.set_row_timestamps() from public;

-- -------------------------------------------------------------------------------------
-- 4. advisory 잠금 이름 공간과 키 규약(08 8-9 항목 3)
--    두 int4 키 형식 pg_advisory_xact_lock(이름 공간, 키)만 쓴다. 이 형식은 pg_locks 에서 objsubid=2 로
--    단일 bigint 키(objsubid=1)와 공간이 나뉜다. 이름 공간 값은 72001~72099 를 이 앱에 예약한다.
--      account      72001  키 = 계정 UUID 의 앞 32비트(16진 8자리)를 int4 로. 해시 함수 버전에 의존하지 않는다.
--      request_key  72002  키 = (actor_kind, actor_id, operation, R) 해시. 함수는 작업 2(25 구현)에서 만든다.
--    키 충돌은 대기만 늘리고 판정은 전체 키로 한다(05 2절).
-- -------------------------------------------------------------------------------------
create function private.lock_namespace(p_name text) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select case p_name when 'account' then 72001 when 'request_key' then 72002 end
$$;
revoke all on function private.lock_namespace(text) from public;

create function private.account_lock_key(p_user_id uuid) returns integer
  language sql immutable strict parallel safe set search_path = '' as $$
  select ('x' || pg_catalog.left(pg_catalog.replace(p_user_id::text, '-', ''), 8))::bit(32)::integer
$$;
revoke all on function private.account_lock_key(uuid) from public;

-- U 계정 잠금. NULL 이면 잠그지 않고 넘어가는 일이 없도록 오류로 끝낸다.
create function private.lock_account(p_user_id uuid) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_user_id is null then
    raise exception 'lock_account: 계정 ID 가 NULL' using errcode = '22004';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('account'), private.account_lock_key(p_user_id));
end $$;
revoke all on function private.lock_account(uuid) from public;

-- -------------------------------------------------------------------------------------
-- 5. 29 세션 미러, 30 관리 표시 미러(배포 역할 소유, 비노출 private, ENABLE·FORCE RLS)
-- -------------------------------------------------------------------------------------
create table private.auth_session_mirror (
  session_id uuid not null,
  user_id    uuid not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint auth_session_mirror_pkey primary key (session_id)
);
create index auth_session_mirror_user_id_idx on private.auth_session_mirror (user_id);
comment on table private.auth_session_mirror is '29 세션 미러: auth.sessions 의 (id, user_id) 사본. 트리거만 쓴다. FK 없음';

create table private.auth_admin_flag_mirror (
  user_id    uuid not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint auth_admin_flag_mirror_pkey primary key (user_id)
);
comment on table private.auth_admin_flag_mirror is
  '30 관리 표시 미러: auth.users.raw_app_meta_data 의 gym_admin 이 JSON true 인 계정. 트리거만 쓴다. FK 없음';

alter table private.auth_session_mirror enable row level security;
alter table private.auth_session_mirror force row level security;
alter table private.auth_admin_flag_mirror enable row level security;
alter table private.auth_admin_flag_mirror force row level security;
revoke all on private.auth_session_mirror, private.auth_admin_flag_mirror from public, anon, authenticated, service_role;

-- 29: 세션 미러 실행 소유자 I·D 와 삭제 조건 열 SELECT, 이 역할 대상 정책 세 개(04 29 처리, 06 Auth 번호 동기화 문단)
grant insert (session_id, user_id), delete, select (session_id, user_id)
   on private.auth_session_mirror to gym_session_mirror;
create policy session_mirror_writer_insert on private.auth_session_mirror
  for insert to gym_session_mirror with check (true);
create policy session_mirror_writer_delete on private.auth_session_mirror
  for delete to gym_session_mirror using (true);
create policy session_mirror_writer_select on private.auth_session_mirror
  for select to gym_session_mirror using (true);   -- 삭제 대상 판정 전용(조회 경로 아님)

-- 30: 관리 표시 미러 실행 소유자 I·D·조건 열 SELECT, 세션 미러 실행 소유자 D·조건 열 SELECT(계정 삭제 정리)
grant insert (user_id), delete, select (user_id) on private.auth_admin_flag_mirror to gym_admin_flag_mirror;
grant delete, select (user_id) on private.auth_admin_flag_mirror to gym_session_mirror;
create policy admin_flag_writer_insert on private.auth_admin_flag_mirror
  for insert to gym_admin_flag_mirror with check (true);
create policy admin_flag_writer_delete on private.auth_admin_flag_mirror
  for delete to gym_admin_flag_mirror using (true);
create policy admin_flag_writer_select on private.auth_admin_flag_mirror
  for select to gym_admin_flag_mirror using (true);   -- 삭제 대상 판정 전용
create policy admin_flag_session_cleanup_delete on private.auth_admin_flag_mirror
  for delete to gym_session_mirror using (true);
create policy admin_flag_session_cleanup_select on private.auth_admin_flag_mirror
  for select to gym_session_mirror using (true);      -- 삭제 대상 판정 전용

-- postgres: 초기 적재(아래 9)와 정기 대조(private.reconcile_auth_mirrors)용. postgres 는 BYPASSRLS 라 정책이 필요 없다.
grant select, insert, delete on private.auth_session_mirror, private.auth_admin_flag_mirror to postgres;

-- 31 은 postgres 소유이므로 잠시 postgres 에게 private CREATE 를 주고 아래에서 회수한다.
grant create on schema private to postgres;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. 31 자체 계정 표(postgres 소유, 06:44 의 유일한 소유자 예외). auth.users FK 는 ON DELETE CASCADE(8-9 확정)
--    01·04 가 31 을 RESTRICT 로 참조하는 동안 Auth 삭제는 실패하고, 참조가 없으면 31 행이 함께 지워진다.
-- -------------------------------------------------------------------------------------
create table private.accounts (
  auth_user_id uuid not null,
  created_at   timestamptz not null default pg_catalog.clock_timestamp(),
  constraint accounts_pkey primary key (auth_user_id),
  constraint accounts_auth_user_id_fkey foreign key (auth_user_id) references auth.users (id) on delete cascade
);
comment on table private.accounts is '31 자체 계정 표: auth.users FK 를 가진 유일한 표(postgres 소유). 01·04 가 참조한다';
alter table private.accounts enable row level security;
alter table private.accounts force row level security;
revoke all on private.accounts from public, anon, authenticated, service_role;
grant references (auth_user_id) on private.accounts to gym_deploy;
-- 행 생성 경로: 가입(complete_signup 소유자). 04 부여 경로 소유자는 04 를 만들 때 같은 방식으로 추가한다.
-- 행 삭제 경로: Auth 계정 삭제의 FK 연쇄뿐(앱 역할에 DELETE 없음).
grant insert (auth_user_id), select (auth_user_id) on private.accounts to gym_signup;
create policy accounts_signup_insert on private.accounts for insert to gym_signup with check (true);
create policy accounts_signup_select on private.accounts for select to gym_signup using (true);  -- ON CONFLICT 판정용

-- -------------------------------------------------------------------------------------
-- 7. auth 읽기 래퍼(postgres 소유 SECURITY DEFINER, 비노출 private, 정적 SQL, search_path='')
--    판정 래퍼는 불리언만 반환. 확정 번호 원값은 complete_signup 소유자 전용 래퍼 하나만(결정 2·5).
--    EXECUTE 는 지정 경로 소유자에게만. check_actor 등 매 요청 경로와 관리자 부여에는 쓰지 않는다.
-- -------------------------------------------------------------------------------------
create function private.auth_phone_confirmed(p_user_id uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u
                  where u.id = p_user_id and u.deleted_at is null
                    and u.phone is not null and u.phone <> '' and u.phone_confirmed_at is not null)
$$;
comment on function private.auth_phone_confirmed(uuid) is 'auth 읽기 래퍼(판정): 확정 번호 존재';

create function private.auth_has_other_login(p_user_id uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u
                  where u.id = p_user_id
                    and (coalesce(u.email, '') <> '' or coalesce(u.email_change, '') <> ''))
      or exists (select 1 from auth.identities i
                  where i.user_id = p_user_id and i.provider <> 'phone')
$$;
comment on function private.auth_has_other_login(uuid) is 'auth 읽기 래퍼(판정): 이메일·변경 중 이메일·전화 외 로그인 수단 존재';

create function private.auth_has_mfa_factor(p_user_id uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors f where f.user_id = p_user_id)
$$;
comment on function private.auth_has_mfa_factor(uuid) is 'auth 읽기 래퍼(판정): MFA 요소 존재';

create function private.auth_session_amr_within(p_session_id uuid, p_user_id uuid, p_method text, p_max_age interval)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_amr_claims c
                   join auth.sessions s on s.id = c.session_id
                  where c.session_id = p_session_id and s.user_id = p_user_id
                    and c.authentication_method = p_method
                    and c.updated_at >= pg_catalog.now() - p_max_age)
$$;
comment on function private.auth_session_amr_within(uuid, uuid, text, interval) is
  'auth 읽기 래퍼(판정): 세션 S(U)의 해당 인증 방식 시각이 허용 시간 안';

create function private.auth_confirmed_phone(p_user_id uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select u.phone from auth.users u
   where u.id = p_user_id and u.deleted_at is null and u.phone_confirmed_at is not null
$$;
comment on function private.auth_confirmed_phone(uuid) is 'auth 읽기 래퍼(원값): 확정 번호. complete_signup 소유자 전용';

revoke all on function private.auth_phone_confirmed(uuid), private.auth_has_other_login(uuid),
  private.auth_has_mfa_factor(uuid), private.auth_session_amr_within(uuid, uuid, text, interval),
  private.auth_confirmed_phone(uuid) from public, anon, authenticated, service_role;
grant execute on function private.auth_phone_confirmed(uuid), private.auth_has_other_login(uuid),
  private.auth_has_mfa_factor(uuid), private.auth_session_amr_within(uuid, uuid, text, interval),
  private.auth_confirmed_phone(uuid) to gym_signup;
grant execute on function private.auth_has_mfa_factor(uuid) to gym_incomplete_cleanup;

-- -------------------------------------------------------------------------------------
-- 8. 정기 대조(postgres 전용, SECURITY INVOKER). p_apply=false 는 차이 수만, true 는 맞춘다.
--    일정 등록(pg_cron)은 예약 작업을 구현할 때 한다.
-- -------------------------------------------------------------------------------------
create function private.reconcile_auth_mirrors(p_apply boolean default false)
  returns table (mirror text, missing bigint, extra bigint)
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  s_missing bigint; s_extra bigint; a_missing bigint; a_extra bigint;
begin
  select count(*) into s_missing from auth.sessions s
   where not exists (select 1 from private.auth_session_mirror m where m.session_id = s.id and m.user_id = s.user_id);
  select count(*) into s_extra from private.auth_session_mirror m
   where not exists (select 1 from auth.sessions s where s.id = m.session_id and s.user_id = m.user_id);
  select count(*) into a_missing from auth.users u
   where u.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb
     and not exists (select 1 from private.auth_admin_flag_mirror m where m.user_id = u.id);
  select count(*) into a_extra from private.auth_admin_flag_mirror m
   where not exists (select 1 from auth.users u where u.id = m.user_id and u.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb);
  if p_apply then
    delete from private.auth_session_mirror m
     where not exists (select 1 from auth.sessions s where s.id = m.session_id and s.user_id = m.user_id);
    insert into private.auth_session_mirror (session_id, user_id)
    select s.id, s.user_id from auth.sessions s
     where not exists (select 1 from private.auth_session_mirror m where m.session_id = s.id)
    on conflict do nothing;
    delete from private.auth_admin_flag_mirror m
     where not exists (select 1 from auth.users u where u.id = m.user_id and u.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb);
    insert into private.auth_admin_flag_mirror (user_id)
    select u.id from auth.users u where u.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb
    on conflict do nothing;
  end if;
  return query values ('session'::text, s_missing, s_extra), ('admin_flag'::text, a_missing, a_extra);
end $$;
revoke all on function private.reconcile_auth_mirrors(boolean) from public, anon, authenticated, service_role;

-- -------------------------------------------------------------------------------------
-- 9. 01 members(배포 역할 소유, app). FK 는 31 참조(RESTRICT)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
create table app.members (
  id           uuid not null default pg_catalog.gen_random_uuid(),
  auth_user_id uuid not null,
  phone        text not null,
  name         text not null,
  birth_date   date not null,
  gender       text not null,
  push_enabled boolean not null default true,
  created_at   timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at   timestamptz not null,
  constraint members_pkey primary key (id),
  constraint members_auth_user_id_key unique (auth_user_id),
  constraint members_phone_key unique (phone),
  constraint members_auth_user_id_fkey foreign key (auth_user_id)
    references private.accounts (auth_user_id) on delete restrict,
  constraint members_phone_format check (phone ~ '^8210[0-9]{8}$'),
  constraint members_name_not_blank check (pg_catalog.length(pg_catalog.regexp_replace(name, '\s', '', 'g')) > 0),
  constraint members_gender_check check (gender in ('male', 'female'))
);
comment on table app.members is '01 서비스 회원(변경형)';
create trigger members_set_row_timestamps before insert or update on app.members
  for each row execute function private.set_row_timestamps();
alter table app.members enable row level security;
alter table app.members force row level security;
revoke all on app.members from public, anon, authenticated, service_role;

-- 번호 동기화 실행 소유자: 01 의 auth_user_id·phone SELECT 와 phone UPDATE, 계정 연결 행 정책(06 Auth 번호 동기화)
grant select (auth_user_id, phone), update (phone) on app.members to gym_phone_sync;
create policy members_phone_sync_select on app.members
  for select to gym_phone_sync using (auth_user_id is not null);
create policy members_phone_sync_update on app.members
  for update to gym_phone_sync using (auth_user_id is not null)
  with check (auth_user_id is not null and phone ~ '^8210[0-9]{8}$');

-- private.sync_member_phone: 배포 역할 소유 SECURITY INVOKER, 번호 동기화 소유자만 EXECUTE.
-- 확정 번호·확정 상태가 바뀐 경우(트리거 WHEN)에만 불리며, 확정일 때만 U 계정 잠금을 lock_timeout 2초로 잡는다(결정 5).
create function private.sync_member_phone(p_old_phone text, p_new_phone text, p_confirmed boolean, p_user_id uuid)
  returns integer
  language plpgsql volatile security invoker set search_path = '' set lock_timeout = '2s' as $$
declare
  n integer := 0;
begin
  if not coalesce(p_confirmed, false) or p_new_phone is null or p_new_phone = '' then
    return 0;   -- 임시·미확정 번호는 반영하지 않는다
  end if;
  perform private.lock_account(p_user_id);
  -- 잠금 뒤 새 문장(READ COMMITTED)으로 01 만 다시 읽는다. auth 는 재조회하지 않는다.
  update app.members m set phone = p_new_phone
   where m.auth_user_id = p_user_id and m.phone is distinct from p_new_phone;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.sync_member_phone(text, text, boolean, uuid) from public;
grant execute on function private.sync_member_phone(text, text, boolean, uuid) to gym_phone_sync;
grant execute on function private.lock_account(uuid), private.lock_namespace(text), private.account_lock_key(uuid)
   to gym_phone_sync, gym_signup;

-- 트리거 함수 소유자들이 private 에 함수를 만들 수 있도록 잠시 CREATE 를 준다(아래에서 회수).
grant create on schema private to gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. 트리거 함수(실행 소유자 SECURITY DEFINER, OLD/NEW 만, auth 재조회·UPDATE 없음)
--     실행 소유자가 설치자(postgres)에게 EXECUTE 만 준다(06 Auth 번호 동기화, 8-7 O02).
-- -------------------------------------------------------------------------------------
set role gym_session_mirror;
create function private.mirror_session_insert() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into private.auth_session_mirror (session_id, user_id) values (new.id, new.user_id) on conflict do nothing;
  return null;
end $$;
create function private.mirror_session_delete() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from private.auth_session_mirror where session_id = old.id;
  return null;
end $$;
create function private.mirror_user_delete() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from private.auth_session_mirror where user_id = old.id;
  delete from private.auth_admin_flag_mirror where user_id = old.id;
  return null;
end $$;
revoke all on function private.mirror_session_insert(), private.mirror_session_delete(),
  private.mirror_user_delete() from public;
grant execute on function private.mirror_session_insert(), private.mirror_session_delete(),
  private.mirror_user_delete() to postgres;
reset role;

set role gym_admin_flag_mirror;
-- 관리 표시: raw_app_meta_data 의 gym_admin 이 JSON true 일 때만 표시로 본다(8-9 확정).
create function private.mirror_admin_flag() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb, false) then
    insert into private.auth_admin_flag_mirror (user_id) values (new.id) on conflict do nothing;
  elsif tg_op = 'UPDATE' then
    delete from private.auth_admin_flag_mirror where user_id = new.id;
  end if;
  return null;
end $$;
revoke all on function private.mirror_admin_flag() from public;
grant execute on function private.mirror_admin_flag() to postgres;
reset role;

set role gym_phone_sync;
-- sync_confirmed_phone: auth.users AFTER UPDATE 행 트리거. NEW·OLD 만 넘기고 NEW 를 반환한다(05 3절).
create function private.sync_confirmed_phone() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform private.sync_member_phone(old.phone, new.phone, new.phone_confirmed_at is not null, new.id);
  return new;
end $$;
revoke all on function private.sync_confirmed_phone() from public;
grant execute on function private.sync_confirmed_phone() to postgres;
reset role;

set role gym_deploy;
revoke create on schema private from gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync, postgres;
reset role;

-- [SET 끄기] SET ROLE 구간 끝. 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
-- 아래 11절(auth 트리거 설치·초기 적재)은 postgres 자신으로 실행하므로 SET 이 필요 없다.
grant gym_deploy, gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync, gym_signup, gym_incomplete_cleanup
   to postgres with inherit false, set false;

-- -------------------------------------------------------------------------------------
-- 11. auth 표 트리거 설치(설치자 postgres)와 같은 거래 안의 초기 적재
--     CREATE TRIGGER 가 auth.sessions·auth.users 에 SHARE ROW EXCLUSIVE 를 잡으므로 적재가 끝나 커밋할 때까지
--     새 세션·계정 변경이 기다린다(누락 없음).
-- -------------------------------------------------------------------------------------
create trigger gym_session_mirror_insert after insert on auth.sessions
  for each row execute function private.mirror_session_insert();
create trigger gym_session_mirror_delete after delete on auth.sessions
  for each row execute function private.mirror_session_delete();
create trigger gym_user_mirror_delete after delete on auth.users
  for each row execute function private.mirror_user_delete();
create trigger gym_admin_flag_insert after insert on auth.users
  for each row when (new.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb)
  execute function private.mirror_admin_flag();
create trigger gym_admin_flag_update after update of raw_app_meta_data on auth.users
  for each row when (old.raw_app_meta_data -> 'gym_admin' is distinct from new.raw_app_meta_data -> 'gym_admin')
  execute function private.mirror_admin_flag();
create trigger gym_sync_confirmed_phone after update of phone, phone_confirmed_at on auth.users
  for each row when (old.phone is distinct from new.phone
                     or (old.phone_confirmed_at is null) <> (new.phone_confirmed_at is null))
  execute function private.sync_confirmed_phone();

insert into private.auth_session_mirror (session_id, user_id)
select s.id, s.user_id from auth.sessions s
on conflict do nothing;
insert into private.auth_admin_flag_mirror (user_id)
select u.id from auth.users u where u.raw_app_meta_data -> 'gym_admin' = 'true'::jsonb
on conflict do nothing;
