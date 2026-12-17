-- 여정 작업 5 시험 모형 정리(로컬, supabase_admin). 처음과 끝에 실행한다. 잔여를 CHECK 줄로 판정한다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\set n ''
-- 시험 관문(advisory 75001·75002)을 쥔 세션이 남아 있으면 끝낸다(이 실험이 만든 psql 연결만 해당)
select pg_catalog.pg_terminate_backend(l.pid) from pg_catalog.pg_locks l
 where l.locktype = 'advisory' and l.classid in (75001, 75002) and l.pid <> pg_catalog.pg_backend_pid() \g /dev/null
drop function if exists api.gtj5_accept(int, text, uuid, text, jsonb);
drop function if exists api.gtj5_execute(uuid);
drop function if exists api.gtj5_clock();
drop function if exists api.gtj5_sleep(int);
drop schema if exists gtj5 cascade;
drop role if exists gtj5_owner;
notify pgrst, 'reload schema';
\warn CHECK|Z01|supabase_admin|정리 뒤 gtj5 스키마 수|ALLOW:0
select count(*)::text as n from pg_catalog.pg_namespace where nspname = 'gtj5' \gset
\warn ROWS|:n
\warn CHECK|Z02|supabase_admin|정리 뒤 gtj5_owner 역할 수|ALLOW:0
select count(*)::text as n from pg_catalog.pg_roles where rolname = 'gtj5_owner' \gset
\warn ROWS|:n
\warn CHECK|Z03|supabase_admin|정리 뒤 api 스키마의 gtj5_ 함수 수|ALLOW:0
select count(*)::text as n from pg_catalog.pg_proc p join pg_catalog.pg_namespace s on s.oid = p.pronamespace
 where s.nspname = 'api' and p.proname like 'gtj5\_%' \gset
\warn ROWS|:n
\warn CHECK|Z04|supabase_admin|정리 뒤 gtj5 이름이 붙은 객체(관계·함수·형식) 수|ALLOW:0
select ((select count(*) from pg_catalog.pg_class where relname like 'gtj5%') +
        (select count(*) from pg_catalog.pg_proc where proname like 'gtj5%') +
        (select count(*) from pg_catalog.pg_type where typname like 'gtj5%'))::text as n \gset
\warn ROWS|:n
\warn CHECK|Z05|supabase_admin|정리 뒤 시험 관문 advisory(75001·75002) 보유 수|ALLOW:0
select count(*)::text as n from pg_catalog.pg_locks where locktype = 'advisory' and classid in (75001, 75002) \gset
\warn ROWS|:n
\warn SECTION|END|supabase_admin|끝
