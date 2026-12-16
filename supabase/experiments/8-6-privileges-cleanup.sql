-- 8-6 시험 객체 정리. 로컬 DB 컨테이너 안에서 supabase_admin(로컬 전용 superuser)으로 실행한다.
-- api 스키마에 시험 객체(gt8_ 접두사) 말고 다른 것이 있으면 지우지 않고 멈춘다.
\set ON_ERROR_STOP 1
\set VERBOSITY terse
-- Data API 시험 계정의 가짜 번호는 파일에 두지 않는다. 실행기가 -v PHONE= 으로 넘기며, 없으면 아무것도 지우기 전에 멈춘다.
\if :{?PHONE}
\else
  do $$ begin raise exception 'PHONE 변수가 필요함(8-6-privileges.ps1 이 넘김)'; end $$;
\endif

do $$
begin
  if exists (
       select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'api' and p.proname not like 'gt8\_%')
     or exists (
       select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'api' and c.relname not like 'gt8\_%')
     or exists (
       select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
        where n.nspname = 'api' and t.typname not like 'gt8\_%' and t.typname not like '\_gt8\_%') then
    raise exception 'api 스키마에 시험 외 객체가 있어 정리를 멈춤';
  end if;
end $$;

drop schema if exists api cascade;
drop schema if exists gt8_private cascade;
drop schema if exists gt8_core cascade;
drop table if exists public.gt8_auto_probe;
drop table if exists public.gt8_evil;
-- 실행기가 중간에 멈춰 남은 Data API 시험 계정(번호는 맨 위 PHONE 변수)
delete from auth.users where phone = :'PHONE';

do $$
declare
  r text;
begin
  foreach r in array array['gt8_runtime', 'gt8_deploy_login', 'gt8_col_owner', 'gt8_task_owner', 'gt8_reader_owner', 'gt8_deployer'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('drop owned by %I cascade', r);
      execute format('drop role %I', r);
    end if;
  end loop;
end $$;

select count(*) as remaining_gt8_roles from pg_roles where rolname like 'gt8\_%';
select count(*) as remaining_test_schemas from pg_namespace where nspname in ('api', 'gt8_private', 'gt8_core');
