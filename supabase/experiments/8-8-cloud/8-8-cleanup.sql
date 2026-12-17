-- 8-8 시험 객체·시험 계정 정리 (postgres 로 실행. 클라우드에는 superuser 가 없음)
-- 실행기가 -v PA= PB= PX= 로 시험 번호를 넘긴다(값은 기록하지 않음). 셋 중 하나라도 없으면 아무것도 지우기 전에 멈춘다.
-- 순서: 트리거 함수 스키마를 CASCADE 로 지워 auth 표의 gt88 트리거를 함께 제거
--       (postgres 는 자기가 만든 auth 표 트리거를 DROP TRIGGER 로도 지울 수 있다(8-8-setup D01 실측 허용).
--        여기서는 트리거 이름을 몰라도 한 번에 지우려고 함수 CASCADE(D02)를 쓴다)
--       → 시험 스키마 → 시험 계정(시험 번호 3개, 덤프 시험의 고정 ID 계정) → 시험 역할 → 잔여 확인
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
delete from auth.users where id = '00000000-0000-4000-8000-0000000088d1';   -- 8-8-dump 의 고정 ID 시험 계정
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
select 'LEFT|test_users|' || count(*) from auth.users where phone in (:'PA', :'PB', :'PX') or id = '00000000-0000-4000-8000-0000000088d1';
select 'LEFT|all_users|' || count(*) from auth.users;
