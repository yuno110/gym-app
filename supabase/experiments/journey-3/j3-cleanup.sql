-- 작업 3 시험 계정·시험 정책·시험 객체 정리(postgres, 시험 도구 SET 창 필요). 마이그레이션 객체와 시드는 남긴다.
-- -v PA= PB= PC= PD= : HTTP 시험에 쓴 번호(시험 OTP 번호·관리 API 가짜 번호). 변수가 없으면 아무것도 지우지 않고 멈춘다.
-- K 절 계정(앞 8자리 0039000n)과 G 절 고정 UUID(…39xxxx, 롤백되지만 함께 확인)도 지운다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?PA}
\else
  \warn 'PA 변수 없음: 중단'
  \quit
\endif
-- 중간에 멈춘 실행이 남긴 시험 정책·주입 객체(이름 gtj3_)
set role gym_deploy;
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p
 where p.polname like 'gtj3\_%' and pg_get_userbyid((select relowner from pg_class where oid = p.polrelid)) = 'gym_deploy' \gexec
select format('drop trigger %I on %s', t.tgname, t.tgrelid::regclass) from pg_trigger t where t.tgname like 'gtj3\_%' \gexec
select format('drop function %s', p.oid::regprocedure) from pg_proc p
 where p.proname like 'gtj3\_%' and p.pronamespace = 'private'::regnamespace \gexec
reset role;
-- 시험 계정의 25·03·01 행(배포 역할이 이 거래 안에서만 시험 정책을 만들었다 지운다, 작업 2 정리와 같은 방식)
select coalesce(array_agg(m.id)::text, '{}') as tids from app.members m join auth.users u on u.id = m.auth_user_id
 where u.phone in (:'PA', :'PB', :'PC', :'PD') or u.id::text like '003900%-0000-4000-8000-00000039%'
    or u.id::text like '00000000-0000-4000-8000-00000039%' \gset
begin;
set local role gym_deploy;
create policy gtj3_cleanup_results_select on app.command_results for select to gym_deploy using (true);
create policy gtj3_cleanup_results_delete on app.command_results for delete to gym_deploy using (true);
create policy gtj3_cleanup_acceptances_select on app.term_acceptances for select to gym_deploy using (true);
create policy gtj3_cleanup_acceptances_delete on app.term_acceptances for delete to gym_deploy using (true);
create policy gtj3_cleanup_members_select on app.members for select to gym_deploy using (true);
create policy gtj3_cleanup_members_delete on app.members for delete to gym_deploy using (true);
delete from app.command_results r where r.actor_kind = 'member' and r.actor_id in (select unnest(:'tids'::uuid[]));
delete from app.term_acceptances a where a.subject_id in (select unnest(:'tids'::uuid[]));
delete from app.members m where m.id in (select unnest(:'tids'::uuid[]));
drop policy gtj3_cleanup_results_select on app.command_results;
drop policy gtj3_cleanup_results_delete on app.command_results;
drop policy gtj3_cleanup_acceptances_select on app.term_acceptances;
drop policy gtj3_cleanup_acceptances_delete on app.term_acceptances;
drop policy gtj3_cleanup_members_select on app.members;
drop policy gtj3_cleanup_members_delete on app.members;
commit;
-- 시험 계정(31 은 FK 연쇄, 29·30 은 미러 트리거가 지운다)
delete from auth.users
 where phone in (:'PA', :'PB', :'PC', :'PD') or id::text like '003900%-0000-4000-8000-00000039%'
    or id::text like '00000000-0000-4000-8000-00000039%';
select 'LEFT|users=' || (select count(*) from auth.users where phone in (:'PA', :'PB', :'PC', :'PD')
                           or id::text like '003900%-0000-4000-8000-00000039%' or id::text like '00000000-0000-4000-8000-00000039%')
    || ' members=' || (select count(*) from app.members m where not exists (select 1 from auth.users u where u.id = m.auth_user_id))
    || ' acceptances_orphan=' || (select count(*) from app.term_acceptances a where not exists (select 1 from app.members m where m.id = a.subject_id))
    || ' results_orphan=' || (select count(*) from app.command_results r where r.actor_kind = 'member' and not exists (select 1 from app.members m where m.id = r.actor_id))
    || ' deletions=' || (select count(*) from private.account_deletions)
    || ' accounts_orphan=' || (select count(*) from private.accounts a where not exists (select 1 from auth.users u where u.id = a.auth_user_id))
    || ' test_terms=' || (select count(*) from app.terms where version like 'gtj3-%')
    || ' test_objects=' || ((select count(*) from pg_policy where polname like 'gtj3\_%') + (select count(*) from pg_trigger where tgname like 'gtj3\_%')
                            + (select count(*) from pg_proc where proname like 'gtj3\_%'))
    || ' mirror_diff=' || (select coalesce(string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror), '-') from private.reconcile_auth_mirrors(false));
