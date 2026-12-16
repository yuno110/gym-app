-- 8-6 DB 권한 모의 시험 (폐기 가능한 시험 객체만 사용, 마이그레이션 아님)
--
-- 실행: supabase/experiments/8-6-privileges.ps1 이 DB 컨테이너 안에서 postgres 계정으로 이 파일을 돌린다.
--       먼저 8-6-privileges-cleanup.sql 로 이전 흔적을 지우고, 끝나면 다시 지운다.
-- 기준: docs/backend/local-setup.md "첫 마이그레이션 전 확인" 표의 두 행(배포 역할과 런타임 역할, 초기 모의 권한 시험)
--       docs/backend/06-security.md 2·3절
--
-- 표기
--   \warn CHECK|ID|주체|확인 내용|기대   기대 = ALLOW, ALLOW:<행 수 또는 값>, DENY, WARN
--   \warn ROWS|<값>                      바로 앞 CHECK 문장이 돌려준 값
--   각 CHECK 결과는 실행기가 stderr 의 ERROR/WARNING 줄로 판정한다.
--   \c 는 새 연결이다. 컨테이너 안 127.0.0.1 접속은 pg_hba 상 trust 라서 암호는 쓰지 않는다(역할 권한만 시험).
--
-- 시험 객체: 스키마 api(임시, Data API 노출 대상 이름), gt8_private, gt8_core / 역할 gt8_* / public.gt8_auto_probe

\set ON_ERROR_STOP 0
\set VERBOSITY terse
\pset pager off
\if :{?U_A}
\else
  \set U_A '00000000-0000-4000-8000-0000000000a1'
\endif
\if :{?U_B}
\else
  \set U_B '00000000-0000-4000-8000-0000000000b2'
\endif
\set claims_a '{"role":"authenticated","sub":"' :U_A '"}'
\set claims_b '{"role":"authenticated","sub":"' :U_B '"}'
\set claims_nosub '{"role":"authenticated"}'

------------------------------------------------------------------------------------------
-- 1. 관리 계정(postgres): 역할 만들기. 클라우드에서 마이그레이션을 돌리는 계정과 같은 권한 수준
------------------------------------------------------------------------------------------
\warn SECTION|1|postgres|역할 생성과 배포 경로 준비
select current_user as who, current_setting('server_version') as ver \gset
\warn INFO|connected_as=:who server_version=:ver

\warn CHECK|P01|postgres|배포 전용 NOLOGIN 소유자와 용도별 NOLOGIN·NOBYPASSRLS 함수 소유자, 런타임·배포 로그인 생성|ALLOW
create role gt8_deployer nologin noinherit nobypassrls;
create role gt8_deploy_login login noinherit nobypassrls;
create role gt8_reader_owner nologin noinherit nobypassrls;
create role gt8_task_owner nologin noinherit nobypassrls;
create role gt8_runtime login noinherit nobypassrls;

\warn CHECK|P02|postgres|배포 로그인에만 배포 역할 전환(SET) 허용, 상속은 끔|ALLOW
grant gt8_deployer to gt8_deploy_login with inherit false, set true;
grant gt8_reader_owner, gt8_task_owner to gt8_deployer with inherit false, set true;
grant create on database postgres to gt8_deployer;

------------------------------------------------------------------------------------------
-- 2. 배포 로그인: 전환 전에는 아무것도 못 하고, 배포 역할로 전환한 뒤에만 객체를 만든다
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=gt8_deploy_login"
\warn SECTION|2|gt8_deploy_login|배포 역할 전환과 시험 객체 생성

\warn CHECK|D01|gt8_deploy_login(전환 전)|스키마 생성(상속 없음이라 배포 역할 권한을 못 씀)|DENY
create schema api;

\warn CHECK|D02|gt8_deploy_login|SET ROLE gt8_deployer|ALLOW
set role gt8_deployer;

\warn CHECK|D03|gt8_deployer|시험 스키마 3개와 core 표 생성, 기존 자동 권한 회수, 시드 3행|ALLOW
create schema api;
create schema gt8_private;
create schema gt8_core;
revoke all on schema api, gt8_private, gt8_core from public;
create table gt8_core.items (
  id int primary key,
  owner_uid uuid not null,
  title text not null,
  secret text not null
);
revoke all on table gt8_core.items from public, anon, authenticated;
insert into gt8_core.items values (1, :'U_A', 'a-1', 'x'), (2, :'U_A', 'a-2', 'x'), (3, :'U_B', 'b-1', 'x');
alter table gt8_core.items enable row level security;

-- 2-1. 기본 실행 권한 실험: "기존 함수"는 기본값 회수 전에 만든다
create function api.gt8_legacy() returns text
  language sql stable security invoker set search_path = '' as $$ select 'legacy'::text $$;

-- 스키마 단위 회수만 하면 전역 PUBLIC 기본값은 그대로 남는다
alter default privileges in schema gt8_core revoke execute on functions from public;
create function gt8_core.gt8_probe_schema_only() returns int
  language sql stable set search_path = '' as $$ select 1 $$;

-- 스키마에 추가 기본 부여가 있으면 전역 회수 뒤에도 그 역할에는 실행 권한이 생긴다
alter default privileges in schema api grant execute on functions to anon;
alter default privileges revoke execute on functions from public;
create function api.gt8_probe_extra() returns int
  language sql stable set search_path = '' as $$ select 1 $$;

\warn CHECK|K01|gt8_deployer|기존 함수(회수 전 생성) api.gt8_legacy 에 PUBLIC EXECUTE 존재|ALLOW:1
\set n ''
select count(*) as n from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.oid = 'api.gt8_legacy()'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE' \gset
\warn ROWS|:n

\warn CHECK|K02|gt8_deployer|스키마 단위 회수만 한 새 함수에도 PUBLIC EXECUTE 존재(전역 기본값 유지)|ALLOW:1
\set n ''
select count(*) as n from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.oid = 'gt8_core.gt8_probe_schema_only()'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE' \gset
\warn ROWS|:n

\warn CHECK|K03|gt8_deployer|전역 회수 뒤 새 함수: PUBLIC 없음, 스키마 추가 부여로 anon 만 EXECUTE|ALLOW:anon
\set n ''
select coalesce(string_agg(case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end, ',' order by 1), '-') as n
  from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.oid = 'api.gt8_probe_extra()'::regprocedure and a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner \gset
\warn ROWS|:n

-- 스키마 추가 부여도 따로 회수하고, 이미 생긴 함수 권한도 따로 회수한다
alter default privileges in schema api revoke execute on functions from anon;
revoke all on function api.gt8_probe_extra() from anon;

-- 2-2. 본 시험 함수
create function api.gt8_public_ping() returns text
  language sql stable security invoker set search_path = '' as $$ select 'pong'::text $$;
create function api.gt8_not_granted() returns text
  language sql stable security invoker set search_path = '' as $$ select 'should-not-run'::text $$;

create function gt8_private.my_items() returns table (id int, title text)
  language sql stable security definer set search_path = '' as $$
  select i.id, i.title
    from gt8_core.items i
   where i.owner_uid = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
   order by i.id
$$;
create function gt8_private.server_task() returns bigint
  language sql stable security definer set search_path = '' as $$ select count(*) from gt8_core.items $$;
create function gt8_private.other_task() returns bigint
  language sql stable security definer set search_path = '' as $$ select count(*) from gt8_core.items $$;

create function api.gt8_my_items() returns table (id int, title text)
  language sql stable security invoker set search_path = '' as $$
  select m.id, m.title from gt8_private.my_items() m
$$;

-- 함수 소유자: 쓰는 열과 정책만
grant usage on schema gt8_core to gt8_reader_owner, gt8_task_owner;
grant select (id, owner_uid, title) on gt8_core.items to gt8_reader_owner;
grant select (id) on gt8_core.items to gt8_task_owner;
create policy gt8_reader_own on gt8_core.items for select to gt8_reader_owner
  using (owner_uid = nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid);
create policy gt8_task_count on gt8_core.items for select to gt8_task_owner using (true);

\warn CHECK|D04|gt8_deployer|새 소유자에게 스키마 CREATE 없이 함수 소유자 변경|DENY
alter function gt8_private.my_items() owner to gt8_reader_owner;

\warn CHECK|D05|gt8_deployer|스키마 CREATE 를 잠시 준 뒤 소유자 변경, 바로 회수|ALLOW
grant create on schema gt8_private to gt8_reader_owner, gt8_task_owner;
alter function gt8_private.my_items() owner to gt8_reader_owner;
alter function gt8_private.server_task() owner to gt8_task_owner;
alter function gt8_private.other_task() owner to gt8_task_owner;
revoke create on schema gt8_private from gt8_reader_owner, gt8_task_owner;
-- 소유자가 자기 함수의 EXECUTE 를 부여하려면 그 스키마 USAGE 가 필요하다(첫 실행에서 G03 실패로 확인)
grant usage on schema gt8_private to gt8_reader_owner, gt8_task_owner;

-- Data API 노출에 필요한 스키마 USAGE 만 먼저 준다(함수 EXECUTE 는 5절에서 선별 부여)
grant usage on schema api to anon, authenticated;

\warn CHECK|O01|gt8_deployer(표 소유자)|ENABLE 만 켠 상태의 core 원표 SELECT(소유자는 RLS 예외)|ALLOW:3
\set n ''
select count(*) as n from gt8_core.items \gset
\warn ROWS|:n

alter table gt8_core.items force row level security;

\warn CHECK|O02|gt8_deployer(표 소유자)|FORCE 뒤 core 원표 SELECT(소유자 정책 없음 = 기본 거절, 0행)|ALLOW:0
\set n ''
select count(*) as n from gt8_core.items \gset
\warn ROWS|:n

\warn CHECK|O03|gt8_deployer(표 소유자)|FORCE 뒤 core 원표 INSERT|DENY
insert into gt8_core.items values (99, :'U_A', 'owner-insert', 'x');

------------------------------------------------------------------------------------------
-- 3. 카탈로그 대조 (관리 계정)
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=postgres"
\warn SECTION|3|postgres|카탈로그 대조

\warn CHECK|K10|postgres|core 표 ENABLE·FORCE RLS 둘 다 켜짐|ALLOW:1
\set n ''
select count(*) as n from pg_class where oid = 'gt8_core.items'::regclass and relrowsecurity and relforcerowsecurity \gset
\warn ROWS|:n

\warn CHECK|K11|postgres|api 의 gt8 함수 5개 모두 SECURITY INVOKER + search_path 빈 값|ALLOW:5
\set n ''
select count(*) as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
 where s.nspname = 'api' and p.proname like 'gt8\_%' and not p.prosecdef and p.proconfig = array['search_path=""'] \gset
\warn ROWS|:n

\warn CHECK|K12|postgres|gt8_private 함수 3개 모두 SECURITY DEFINER + search_path 빈 값 + 소유자가 NOLOGIN·NOBYPASSRLS 전용 역할|ALLOW:3
\set n ''
select count(*) as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace join pg_roles r on r.oid = p.proowner
 where s.nspname = 'gt8_private' and p.prosecdef and p.proconfig = array['search_path=""']
   and r.rolname in ('gt8_reader_owner', 'gt8_task_owner') and not r.rolcanlogin and not r.rolbypassrls \gset
\warn ROWS|:n

\warn CHECK|K13|postgres|시험 역할 중 BYPASSRLS·SUPERUSER·CREATEROLE 가진 역할 수|ALLOW:0
\set n ''
select count(*) as n from pg_roles where rolname like 'gt8\_%' and (rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n

\warn CHECK|K14|postgres|런타임 로그인이 다른 역할의 구성원인 수(상속·전환 경로)|ALLOW:0
\set n ''
select count(*) as n from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = 'gt8_runtime' \gset
\warn ROWS|:n

\warn CHECK|K15|postgres|gt8_deployer 의 전역 기본 권한에 함수 PUBLIC EXECUTE 회수 기록 존재|ALLOW:1
\set n ''
select count(*) as n from pg_default_acl d
 where d.defaclrole = 'gt8_deployer'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f' \gset
\warn ROWS|:n

\warn CHECK|K16|postgres|함수 소유자에게 auth 스키마 USAGE 부여 시도(postgres 에 GRANT OPTION 없음)|WARN
grant usage on schema auth to gt8_reader_owner;

-- 참고용 출력(stdout)
\echo '== roles'
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole from pg_roles where rolname like 'gt8\_%' order by 1;
\echo '== memberships'
select r.rolname as role, m.rolname as member, a.inherit_option, a.set_option, a.admin_option
  from pg_auth_members a join pg_roles r on r.oid = a.roleid join pg_roles m on m.oid = a.member
 where r.rolname like 'gt8\_%' or m.rolname like 'gt8\_%' order by 1, 2;
\echo '== functions'
select s.nspname, p.proname, pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.proconfig, p.proacl
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace
 where s.nspname in ('api', 'gt8_private', 'gt8_core') order by 1, 2;
\echo '== schemas'
select nspname, pg_get_userbyid(nspowner) as owner, nspacl from pg_namespace where nspname in ('api', 'gt8_private', 'gt8_core') order by 1;
\echo '== table'
select relname, pg_get_userbyid(relowner) as owner, relrowsecurity, relforcerowsecurity, relacl from pg_class where oid = 'gt8_core.items'::regclass;
select attname, attacl from pg_attribute where attrelid = 'gt8_core.items'::regclass and attacl is not null order by 1;
\echo '== policies'
select policyname, roles, cmd, qual from pg_policies where schemaname = 'gt8_core' order by 1;
\echo '== default acl'
select pg_get_userbyid(defaclrole) as role, defaclnamespace::regnamespace as schema, defaclobjtype, defaclacl
  from pg_default_acl where defaclrole = 'gt8_deployer'::regrole order by 2;

------------------------------------------------------------------------------------------
-- 4. 선별 부여 전: anon·authenticated 는 PostgREST 와 같은 방식(authenticator 로그인 → SET ROLE)으로 접속
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role anon;
\warn SECTION|4a|anon|선별 부여 전
\warn CHECK|N01|anon|core 원표 SELECT|DENY
select count(*) from gt8_core.items;
\warn CHECK|N02|anon|core 원표 INSERT(직접 쓰기)|DENY
insert into gt8_core.items values (90, :'U_A', 'anon', 'x');
\warn CHECK|N03|anon|api.gt8_public_ping (전역 회수 뒤 생성, 아직 부여 없음)|DENY
select api.gt8_public_ping();
\warn CHECK|N04|anon|api.gt8_legacy (기본값 회수 전에 만든 기존 함수)|ALLOW:legacy
\set n ''
select api.gt8_legacy() as n \gset
\warn ROWS|:n
\warn CHECK|N05|anon|api.gt8_not_granted|DENY
select api.gt8_not_granted();
\warn CHECK|N06|anon|api.gt8_my_items|DENY
select * from api.gt8_my_items();
\warn CHECK|N07|anon|gt8_private.my_items 직접 호출|DENY
select * from gt8_private.my_items();
\warn CHECK|N08|anon|api.gt8_probe_extra (스키마 추가 부여 회수 뒤)|DENY
select api.gt8_probe_extra();
\warn CHECK|N09|anon|gt8_core.gt8_probe_schema_only (PUBLIC EXECUTE 는 있으나 스키마 USAGE 없음)|DENY
select gt8_core.gt8_probe_schema_only();

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role authenticated;
select set_config('request.jwt.claims', :'claims_a', false) is not null as ok \gset
\warn SECTION|4b|authenticated(U_A)|선별 부여 전
\warn CHECK|A01|authenticated|api.gt8_public_ping|DENY
select api.gt8_public_ping();
\warn CHECK|A02|authenticated|api.gt8_my_items|DENY
select * from api.gt8_my_items();
\warn CHECK|A03|authenticated|gt8_private.my_items 직접 호출|DENY
select * from gt8_private.my_items();
\warn CHECK|A04|authenticated|core 원표 SELECT|DENY
select count(*) from gt8_core.items;

------------------------------------------------------------------------------------------
-- 5. 선별 부여 (배포 로그인 → 배포 역할 / 함수 소유자로 전환)
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=gt8_deploy_login"
\warn SECTION|5|gt8_deploy_login|선별 부여
set role gt8_deployer;
\warn CHECK|G01|gt8_deployer|기존 함수의 PUBLIC EXECUTE 회수와 api 함수 선별 부여|ALLOW
revoke all on function api.gt8_legacy() from public;
grant execute on function api.gt8_public_ping() to anon, authenticated;
grant execute on function api.gt8_my_items() to authenticated;
grant usage on schema gt8_private to authenticated, gt8_runtime;

\warn CHECK|G02|gt8_deployer|소유자가 아닌 private 함수의 EXECUTE 부여(소유자 권한 필요)|DENY
grant execute on function gt8_private.my_items() to authenticated;

\warn CHECK|G03|gt8_deploy_login|배포 역할을 거쳐 함수 소유자로 전환 후 EXECUTE 부여|ALLOW
reset role;
set role gt8_reader_owner;
grant execute on function gt8_private.my_items() to authenticated;
reset role;
set role gt8_task_owner;
grant execute on function gt8_private.server_task() to gt8_runtime;
reset role;

------------------------------------------------------------------------------------------
-- 6. 선별 부여 후: 각 주체를 새 연결로
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role anon;
\warn SECTION|6a|anon|선별 부여 후
\warn CHECK|N11|anon|api.gt8_public_ping|ALLOW:pong
\set n ''
select api.gt8_public_ping() as n \gset
\warn ROWS|:n
\warn CHECK|N12|anon|api.gt8_legacy (PUBLIC 회수 뒤)|DENY
select api.gt8_legacy();
\warn CHECK|N13|anon|api.gt8_my_items (authenticated 에만 부여)|DENY
select * from api.gt8_my_items();
\warn CHECK|N14|anon|gt8_private.my_items 직접 호출|DENY
select * from gt8_private.my_items();
\warn CHECK|N15|anon|core 원표 SELECT|DENY
select count(*) from gt8_core.items;
\warn CHECK|N16|anon|core 원표 DELETE|DENY
delete from gt8_core.items;

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role authenticated;
select set_config('request.jwt.claims', :'claims_a', false) is not null as ok \gset
\warn SECTION|6b|authenticated(U_A)|선별 부여 후
\warn CHECK|A11|authenticated(U_A)|api.gt8_public_ping|ALLOW:pong
\set n ''
select api.gt8_public_ping() as n \gset
\warn ROWS|:n
\warn CHECK|A12|authenticated(U_A)|api.gt8_my_items → 본인 행만|ALLOW:2
\set n ''
select count(*) as n from api.gt8_my_items() \gset
\warn ROWS|:n
\warn CHECK|A13|authenticated(U_A)|gt8_private.my_items 직접 호출(같은 검사, 본인 행만)|ALLOW:2
\set n ''
select count(*) as n from gt8_private.my_items() \gset
\warn ROWS|:n
\warn CHECK|A14|authenticated(U_A)|core 원표 SELECT|DENY
select count(*) from gt8_core.items;
\warn CHECK|A15|authenticated(U_A)|core 원표 INSERT|DENY
insert into gt8_core.items values (91, :'U_A', 'auth', 'x');
\warn CHECK|A16|authenticated(U_A)|core 원표 UPDATE|DENY
update gt8_core.items set title = 'changed';
\warn CHECK|A17|authenticated(U_A)|api.gt8_not_granted|DENY
select api.gt8_not_granted();
\warn CHECK|A18|authenticated(U_A)|gt8_private.server_task (서버 전용)|DENY
select gt8_private.server_task();
\warn CHECK|A19|authenticated(U_A)|api.gt8_legacy (PUBLIC 회수 뒤)|DENY
select api.gt8_legacy();
\warn CHECK|A20|authenticated(U_A)|SET ROLE gt8_deployer|DENY
set role gt8_deployer;
\warn CHECK|A21|authenticated(U_A)|api 에 함수 생성(DDL)|DENY
create function api.gt8_evil() returns int language sql as $$ select 1 $$;
\warn CHECK|A22|authenticated(U_A)|public 에 표 생성(DDL)|DENY
create table public.gt8_evil (x int);
\warn CHECK|A23|authenticated(U_A)|auth.users 직접 SELECT|DENY
select count(*) from auth.users;
\warn CHECK|A24|authenticated(U_A)|auth.users 직접 UPDATE|DENY
update auth.users set phone = phone where id is null;

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role authenticated;
select set_config('request.jwt.claims', :'claims_b', false) is not null as ok \gset
\warn SECTION|6c|authenticated(U_B)|다른 회원
\warn CHECK|B11|authenticated(U_B)|api.gt8_my_items → 본인 행만|ALLOW:1
\set n ''
select count(*) as n from api.gt8_my_items() \gset
\warn ROWS|:n

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role authenticated;
select set_config('request.jwt.claims', :'claims_nosub', false) is not null as ok \gset
\warn SECTION|6d|authenticated(sub 없음)|주체 누락
\warn CHECK|B12|authenticated(sub 없음)|api.gt8_my_items → 0행|ALLOW:0
\set n ''
select count(*) as n from api.gt8_my_items() \gset
\warn ROWS|:n

------------------------------------------------------------------------------------------
-- 7. 런타임(서버 전용 연결) — Edge 등 서버 작업 연결을 흉내 낸 LOGIN 역할
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=gt8_runtime"
\warn SECTION|7|gt8_runtime|서버 전용 연결
\warn CHECK|R01|gt8_runtime|담당 private 함수 gt8_private.server_task (definer, 전체 3행 집계)|ALLOW:3
\set n ''
select gt8_private.server_task() as n \gset
\warn ROWS|:n
\warn CHECK|R02|gt8_runtime|다른 서버 함수 gt8_private.other_task|DENY
select gt8_private.other_task();
\warn CHECK|R03|gt8_runtime|회원용 gt8_private.my_items|DENY
select * from gt8_private.my_items();
\warn CHECK|R04|gt8_runtime|core 원표 SELECT|DENY
select count(*) from gt8_core.items;
\warn CHECK|R05|gt8_runtime|api.gt8_public_ping (api USAGE 없음)|DENY
select api.gt8_public_ping();
\warn CHECK|R06|gt8_runtime|SET ROLE gt8_task_owner (소유자 전환)|DENY
set role gt8_task_owner;
\warn CHECK|R07|gt8_runtime|SET ROLE gt8_deployer|DENY
set role gt8_deployer;
\warn CHECK|R08|gt8_runtime|gt8_core 에 표 생성(DDL)|DENY
create table gt8_core.gt8_evil (x int);
\warn CHECK|R09|gt8_runtime|gt8_private 에 함수 생성(DDL)|DENY
create function gt8_private.gt8_evil() returns int language sql as $$ select 1 $$;
\warn CHECK|R10|gt8_runtime|public 에 표 생성(DDL)|DENY
create table public.gt8_evil (x int);
\warn CHECK|R11|gt8_runtime|담당 함수 소유자 변경|DENY
alter function gt8_private.server_task() owner to gt8_runtime;
\warn CHECK|R12|gt8_runtime|자기에게 다른 함수 EXECUTE 부여|DENY
grant execute on function gt8_private.other_task() to gt8_runtime;
\warn CHECK|R13|gt8_runtime|R12 뒤에도 다른 서버 함수 실행 불가|DENY
select gt8_private.other_task();
\warn CHECK|R14|gt8_runtime|auth.users SELECT (삭제 자격 등 관리 객체 접근)|DENY
select count(*) from auth.users;

------------------------------------------------------------------------------------------
-- 8. 참고: public 스키마의 자동 노출 기본값(auto_expose_new_tables 미설정 = 켬)
------------------------------------------------------------------------------------------
\c "host=127.0.0.1 dbname=postgres user=postgres"
\warn SECTION|8|postgres|public 자동 권한
create table public.gt8_auto_probe (x int);
\warn CHECK|X01|postgres|postgres 가 public 에 만든 새 표에 anon·authenticated 권한이 자동으로 붙음|ALLOW:anon,authenticated
\set n ''
select string_agg(distinct pg_get_userbyid(a.grantee), ',' order by pg_get_userbyid(a.grantee)) as n
  from pg_class c, aclexplode(c.relacl) a
 where c.oid = 'public.gt8_auto_probe'::regclass and pg_get_userbyid(a.grantee) in ('anon', 'authenticated') \gset
\warn ROWS|:n

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role anon;
\warn CHECK|X02|anon|자동 권한이 붙은 public 새 표에 직접 INSERT(RLS 없음)|ALLOW
insert into public.gt8_auto_probe values (1);

\c "host=127.0.0.1 dbname=postgres user=postgres"
drop table public.gt8_auto_probe;
\warn SECTION|END|postgres|끝
