-- 8-8 시험 객체·시험 계정 정리 (postgres 로 실행. 클라우드에는 superuser 가 없음)
-- 실행기가 -v PA= PB= PX= 로 시험 번호를 넘긴다(값은 기록하지 않음). 셋 중 하나라도 없으면 아무것도 지우기 전에 멈춘다.
-- 순서: 트리거 함수 스키마를 CASCADE 로 지워 auth 표의 gt88 트리거를 함께 제거(postgres 는 DROP TRIGGER 불가, 8-8-setup D01·D02)
--       → 시험 스키마 → 시험 계정 → 시험 역할 → 잔여 확인
\set ON_ERROR_STOP 1
\if :{?PA}
\else
  \warn 'PA 변수 없음: 정리 중단'
  \quit
\endif
\if :{?PB}
\else
  \warn 'PB 변수 없음: 정리 중단'
  \quit
\endif
\if :{?PX}
\else
  \warn 'PX 변수 없음: 정리 중단'
  \quit
\endif
\pset tuples_only on
\pset format unaligned
\pset pager off

drop schema if exists gt88_private cascade;
drop schema if exists gt88_core cascade;
delete from auth.users where phone in (:'PA', :'PB', :'PX');
do $$
declare r text;
begin
  foreach r in array array['gt88_deploy', 'gt88_mirror', 'gt88_sync', 'gt88_bypass'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('drop role %I', r);
    end if;
  end loop;
end $$;

select 'LEFT|roles|' || count(*) from pg_roles where rolname like 'gt88\_%';
select 'LEFT|schemas|' || count(*) from pg_namespace where nspname like 'gt88\_%';
select 'LEFT|auth_triggers|' || count(*) from pg_trigger where not tgisinternal and tgname like 'gt88\_%';
select 'LEFT|test_users|' || count(*) from auth.users where phone in (:'PA', :'PB', :'PX');
select 'LEFT|all_users|' || count(*) from auth.users;
