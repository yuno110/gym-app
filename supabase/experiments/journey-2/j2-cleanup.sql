-- 작업 2 시험 계정·시험 정책·시험 객체 정리(postgres, 시험 도구 SET 창 필요). 마이그레이션 객체와 시드는 남긴다.
-- -v PA= PB= PC= PD= : Data API 시험에 쓴 가짜 번호. 변수가 없으면 아무것도 지우지 않고 멈춘다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?PA}
\else
  \warn 'PA 변수 없음: 중단'
  \quit
\endif
-- 중간에 멈춘 실행이 남긴 시험 정책·주입 객체(이름 gtj2_)
set role gym_deploy;
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p
 where p.polname like 'gtj2\_%' and pg_get_userbyid((select relowner from pg_class where oid = p.polrelid)) = 'gym_deploy' \gexec
select format('drop trigger %I on %s', t.tgname, t.tgrelid::regclass) from pg_trigger t where t.tgname like 'gtj2\_%' \gexec
select format('drop function %s', p.oid::regprocedure) from pg_proc p
 where p.proname like 'gtj2\_%' and p.pronamespace = 'private'::regnamespace \gexec
reset role;
-- 시험 계정의 25 행(시험 회원 N 의 결과)과 01 행
begin;
set local role gym_deploy;
create policy gtj2_cleanup_results_select on app.command_results for select to gym_deploy using (true);
create policy gtj2_cleanup_results_delete on app.command_results for delete to gym_deploy using (true);
create policy gtj2_cleanup_members_select on app.members for select to gym_deploy using (true);
create policy gtj2_cleanup_members_delete on app.members for delete to gym_deploy using (true);
delete from app.command_results r
 where r.actor_kind = 'member' and r.actor_id in (select m.id from app.members m where m.phone in (:'PA', :'PB', :'PC', :'PD'));
delete from app.members where phone in (:'PA', :'PB', :'PC', :'PD');
drop policy gtj2_cleanup_results_select on app.command_results;
drop policy gtj2_cleanup_results_delete on app.command_results;
drop policy gtj2_cleanup_members_select on app.members;
drop policy gtj2_cleanup_members_delete on app.members;
commit;
-- 시험 계정(31 은 FK 연쇄, 29·30 은 미러 트리거가 지운다). j2-checks.sql 의 고정 UUID 는 롤백되지만 함께 확인한다.
delete from auth.users
 where phone in (:'PA', :'PB', :'PC', :'PD') or id::text like '00000000-0000-4000-8000-00000029%';
select 'LEFT|users=' || (select count(*) from auth.users where phone in (:'PA', :'PB', :'PC', :'PD') or id::text like '00000000-0000-4000-8000-00000029%')
    || ' members=' || (select count(*) from app.members where phone in (:'PA', :'PB', :'PC', :'PD') or id::text like '00000000-0000-4000-8000-00000029%')
    || ' results=' || (select count(*) from app.command_results where request_id::text like '00000000-0000-4000-8000-00000029%'
                         or actor_id not in (select id from app.members))
    || ' deletions=' || (select count(*) from private.account_deletions)
    || ' accounts_orphan=' || (select count(*) from private.accounts a where not exists (select 1 from auth.users u where u.id = a.auth_user_id))
    || ' test_objects=' || ((select count(*) from pg_policy where polname like 'gtj2\_%') + (select count(*) from pg_trigger where tgname like 'gtj2\_%')
                            + (select count(*) from pg_proc where proname like 'gtj2\_%'))
    || ' mirror_diff=' || (select coalesce(string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror), '-') from private.reconcile_auth_mirrors(false));
