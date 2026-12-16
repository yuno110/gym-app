-- 8-7 Auth 실험용 DB 준비와 정적 확인 (폐기 가능한 시험 객체만, 마이그레이션 아님)
--
-- 실행: supabase/experiments/8-7-auth.ps1 이 DB 컨테이너 안에서 postgres 계정으로 돌린다.
-- 기준: docs/backend/local-setup.md "Auth와 서버 경계" 행, docs/backend/06-security.md 1절 관리 객체 경계·3절 Auth 번호 동기화
-- 표기는 8-6-privileges.sql 과 같다(\warn CHECK / ROWS).
--
-- 시험 객체: 스키마 api(임시), gt87_private, gt87_core / 역할 gt87_* / auth.users 트리거 gt87_sync_phone

\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off

\warn SECTION|1|postgres|검사·잠금·동기화 역할과 객체
\warn CHECK|C01|postgres|검사 역할 3종(스키마 USAGE 없음 / anon 경유 USAGE / anon 경유 USAGE + BYPASSRLS) 생성|ALLOW
create role gt87_chk_plain nologin noinherit nobypassrls;
create role gt87_chk_rls nologin noinherit nobypassrls;
create role gt87_chk_bypass nologin noinherit bypassrls;
create role gt87_locker nologin noinherit nobypassrls;
create role gt87_sync nologin noinherit nobypassrls;

\warn CHECK|C02|postgres|auth.users·auth.sessions 의 필요한 열만 SELECT 부여(postgres 는 SELECT 에만 GRANT OPTION)|ALLOW
grant select (id, user_id) on auth.sessions to gt87_chk_plain, gt87_chk_rls, gt87_chk_bypass;
grant select (id, deleted_at) on auth.users to gt87_chk_plain, gt87_chk_rls, gt87_chk_bypass;
grant select (id) on auth.users to gt87_locker;

\warn CHECK|C03|postgres|auth 스키마 USAGE 직접 부여(GRANT OPTION 없음)|WARN:01007:no privileges were granted for "auth"
grant usage on schema auth to gt87_chk_rls;

\warn CHECK|C04|postgres|잠금 전용 역할에 auth.users 열 UPDATE 부여(FOR UPDATE 에 필요, GRANT OPTION 없음)|WARN:01007:no privileges were granted for column "id" of relation "users"
grant update (id) on auth.users to gt87_locker;

\warn CHECK|C05|postgres|auth.users TRIGGER 부여(설치자 분리용, GRANT OPTION 없음)|WARN:01007:no privileges were granted for "users"
grant trigger on auth.users to gt87_sync;

-- auth 스키마 USAGE 를 얻는 유일한 경로: USAGE 가 있는 기존 역할(anon)의 구성원으로 만든다(시험용 우회)
grant anon to gt87_chk_rls, gt87_chk_bypass, gt87_locker with inherit true, set false;

\warn CHECK|C06|postgres|만든 역할로 소유자를 바꾸려면 자신에게 SET 구성원 자격을 따로 줘야 함(PG16+ 는 ADMIN 만 자동, 첫 실행에서 확인)|ALLOW
grant gt87_chk_plain, gt87_chk_rls, gt87_chk_bypass, gt87_locker, gt87_sync to postgres with inherit false, set true;

create schema gt87_private;
create schema gt87_core;
create schema api;
revoke all on schema gt87_private, gt87_core from public;
grant usage on schema api to anon, authenticated;
grant usage on schema gt87_private to authenticated, gt87_chk_plain, gt87_chk_rls, gt87_chk_bypass, gt87_locker, gt87_sync;
grant usage on schema gt87_core to gt87_sync;

-- 세션 검사: 토큰의 sub·session_id 로만 판정(주체 인자 없음). 종료 = 세션 행 부재, 삭제 = 계정 부재 또는 deleted_at
create function gt87_private.session_valid_plain() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
     where s.id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid
       and s.user_id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
       and u.deleted_at is null)
$$;
create function gt87_private.session_valid_rls() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
     where s.id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid
       and s.user_id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
       and u.deleted_at is null)
$$;
create function gt87_private.session_valid() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
     where s.id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid
       and s.user_id = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
       and u.deleted_at is null)
$$;
create function gt87_private.read_password_column() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.encrypted_password is not null)
$$;

-- 원행 잠금: 고정 문장 하나. 최소 권한 역할용과 관리 계정(postgres)용 두 가지
create function gt87_private.lock_user_minimal(u uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform 1 from auth.users where id = u for update;
  return found;
end $$;
create function gt87_private.lock_user_admin(u uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform 1 from auth.users where id = u for update;
  return found;
end $$;

-- 번호 동기화 대상 표(회원 표 01 의 축소판)와 트리거 함수
create table gt87_core.members (
  auth_user_id uuid primary key,
  phone text not null
);
alter table gt87_core.members enable row level security;
alter table gt87_core.members force row level security;
grant select (auth_user_id, phone), update (phone) on gt87_core.members to gt87_sync;
create policy gt87_sync_sel on gt87_core.members for select to gt87_sync using (auth_user_id is not null);
create policy gt87_sync_upd on gt87_core.members for update to gt87_sync
  using (auth_user_id is not null) with check (phone ~ '^8210[0-9]{8}$');

-- 확정 번호가 실제로 바뀐 경우에만 갱신한다. NEW/OLD 만 쓰고 auth 를 다시 읽지 않는다.
create function gt87_private.sync_phone() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is distinct from old.phone and new.phone is not null and new.phone_confirmed_at is not null then
    update gt87_core.members set phone = new.phone where auth_user_id = new.id;
  end if;
  return null;
end $$;

-- 06 3절의 "새 문장에서 Auth 재조회" 를 같은 소유자로 할 수 있는지(트리거에는 걸지 않고 직접 호출만)
create function gt87_private.reread_phone(u uuid) returns text
  language sql stable security definer set search_path = '' as $$ select phone from auth.users where id = u $$;

-- 공개 실행 권한 회수와 authenticated 선별 부여는 소유자 변경 전에 한다(소유자가 바뀌면 postgres 는 부여할 수 없음, 8-6 G02)
revoke execute on all functions in schema gt87_private from public;
grant execute on function gt87_private.session_valid(), gt87_private.session_valid_rls() to authenticated;

\warn CHECK|O01|postgres|함수 소유자를 전용 역할로 변경(새 소유자에게 스키마 CREATE 를 잠시 준 뒤 회수)|ALLOW
grant create on schema gt87_private to gt87_chk_plain, gt87_chk_rls, gt87_chk_bypass, gt87_locker, gt87_sync;
alter function gt87_private.session_valid_plain() owner to gt87_chk_plain;
alter function gt87_private.session_valid_rls() owner to gt87_chk_rls;
alter function gt87_private.session_valid() owner to gt87_chk_bypass;
alter function gt87_private.read_password_column() owner to gt87_chk_bypass;
alter function gt87_private.lock_user_minimal(uuid) owner to gt87_locker;
alter function gt87_private.sync_phone() owner to gt87_sync;
alter function gt87_private.reread_phone(uuid) owner to gt87_sync;
revoke create on schema gt87_private from gt87_chk_plain, gt87_chk_rls, gt87_chk_bypass, gt87_locker, gt87_sync;

\warn CHECK|O02|gt87_sync|소유자가 트리거 설치자(postgres)에게 함수 EXECUTE 부여(설치자는 소유자가 아니므로 필요, 두 번째 실행 T01 실패로 확인)|ALLOW
set role gt87_sync;
grant execute on function gt87_private.sync_phone() to postgres;
reset role;
-- 정적 확인(2절)은 postgres 가 부른다. 소유자가 바뀌어 postgres 에 EXECUTE 가 없으므로 각 소유자가 부여한다(4회차 판독에서 확인: 없으면 권한 오류가 함수 단계에서 나서 시험 의미가 없음)
set role gt87_chk_plain;  grant execute on function gt87_private.session_valid_plain() to postgres; reset role;
set role gt87_chk_bypass; grant execute on function gt87_private.read_password_column() to postgres; reset role;
set role gt87_locker;     grant execute on function gt87_private.lock_user_minimal(uuid) to postgres; reset role;
set role gt87_sync;       grant execute on function gt87_private.reread_phone(uuid) to postgres; reset role;

\warn CHECK|T01|postgres|auth.users 에 확정 번호 동기화 트리거 설치(postgres 의 TRIGGER 권한)|ALLOW
create trigger gt87_sync_phone after update of phone, phone_confirmed_at on auth.users
  for each row execute function gt87_private.sync_phone();

-- 토큰 클레임을 DB 함수에서 읽는 시험용 노출 함수(invoker)
create function api.gt8_auth_whoami() returns jsonb
  language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'sub', c ->> 'sub',
    'session_id', c ->> 'session_id',
    'role', c ->> 'role',
    'aal', c ->> 'aal',
    'amr', c -> 'amr',
    'auth_age_sec', extract(epoch from now())::bigint
                    - (select max((e ->> 'timestamp')::bigint) from jsonb_array_elements(c -> 'amr') e),
    'session_valid', gt87_private.session_valid(),
    'session_valid_rls', gt87_private.session_valid_rls())
  from (select current_setting('request.jwt.claims', true)::jsonb as c) x
$$;
-- 스키마 단위 기본값 회수로는 전역 PUBLIC EXECUTE 가 남으므로(8-6 K02) 만든 뒤 직접 회수한다
revoke execute on all functions in schema api from public;
grant execute on function api.gt8_auth_whoami() to authenticated;

\warn SECTION|2|postgres|정적 확인
\warn CHECK|C10|postgres|USAGE 없는 검사 소유자의 세션 검사 실행|DENY:42501:permission denied for schema auth
select gt87_private.session_valid_plain();
\warn CHECK|C11|postgres|BYPASSRLS 검사 소유자도 허용 열 밖(encrypted_password) 조회는 거절|DENY:42501:permission denied for table users
select gt87_private.read_password_column();
\warn CHECK|L01|postgres|최소 권한 잠금 소유자의 FOR UPDATE (UPDATE 권한 부여 불가)|DENY:42501:permission denied for table users
select gt87_private.lock_user_minimal('00000000-0000-4000-8000-000000000000');
\warn CHECK|S01|postgres|동기화 소유자가 auth.users 를 새 문장으로 재조회|DENY:42501:permission denied for schema auth
select gt87_private.reread_phone('00000000-0000-4000-8000-000000000000');
\warn CHECK|K01|postgres|auth.users·auth.sessions 에 걸린 RLS 정책 수(RLS 는 켜져 있음)|ALLOW:0
\set n ''
select count(*) as n from pg_policies where schemaname = 'auth' and tablename in ('users', 'sessions') \gset
\warn ROWS|:n
\warn CHECK|K02|postgres|auth.users·auth.sessions 의 RLS 켜짐 여부(둘 다)|ALLOW:2
\set n ''
select count(*) as n from pg_class where oid in ('auth.users'::regclass, 'auth.sessions'::regclass) and relrowsecurity \gset
\warn ROWS|:n

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role authenticated;
\warn SECTION|3|authenticated|일반 사용자의 관리 객체 직접 변경
\warn CHECK|U01|authenticated|auth.users 직접 UPDATE|DENY:42501:permission denied for table users
update auth.users set phone = phone where id is null;
\warn CHECK|U02|authenticated|auth.sessions 직접 DELETE|DENY:42501:permission denied for table sessions
delete from auth.sessions where id is null;
\warn CHECK|U03|authenticated|gt87_private.lock_user_admin 실행(부여 없음)|DENY:42501:permission denied for function lock_user_admin
select gt87_private.lock_user_admin('00000000-0000-4000-8000-000000000000');
\warn SECTION|END|postgres|끝
