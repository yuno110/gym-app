-- 8-9 시험 계정·시험 정책 정리(postgres). 마이그레이션 객체는 남긴다.
-- -v PA= PX= PT= : 시험에 쓴 번호(관리 API 계정 A, 번호 변경 대상, 시험 OTP 번호). 변수가 없으면 아무것도 지우지 않고 멈춘다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?PA}
\else
  \warn 'PA 변수 없음: 중단'
  \quit
\endif
-- 남은 시험 정책(실행기가 중간에 멈춘 경우)
set role gym_deploy;
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p
 where p.polname like 'gt89\_%' and pg_get_userbyid((select relowner from pg_class where oid = p.polrelid)) = 'gym_deploy' \gexec
reset role;
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p
 where p.polname like 'gt89\_%' and pg_get_userbyid((select relowner from pg_class where oid = p.polrelid)) = 'postgres' \gexec
-- 01 시험 행(번호로 찾는다. 01 의 번호는 시험 번호 중 하나다)
begin;
set local role gym_deploy;
create policy gt89_cleanup_select on app.members for select to gym_deploy using (true);
create policy gt89_cleanup_delete on app.members for delete to gym_deploy using (true);
delete from app.members where phone in (:'PA', :'PX', :'PT');
drop policy gt89_cleanup_select on app.members;
drop policy gt89_cleanup_delete on app.members;
commit;
-- 시험 계정(31 은 FK 연쇄, 29·30 은 미러 트리거가 지운다). 8-9-checks.sql 의 고정 UUID 는 롤백되지만 함께 확인한다.
delete from auth.users
 where phone in (:'PA', :'PX', :'PT') or phone_change in (:'PA', :'PX', :'PT')
    or id in ('00000000-0000-4000-8000-000000890001', '00000000-0000-4000-8000-000000890002', '00000000-0000-4000-8000-000000890009');
select 'LEFT|users=' || (select count(*) from auth.users where phone in (:'PA', :'PX', :'PT') or phone_change in (:'PA', :'PX', :'PT')
                         or id::text like '00000000-0000-4000-8000-00000089%')
    || ' accounts_orphan=' || (select count(*) from private.accounts a where not exists (select 1 from auth.users u where u.id = a.auth_user_id))
    || ' test_policies=' || (select count(*) from pg_policy where polname like 'gt89\_%')
    || ' mirror_diff=' || (select coalesce(string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror), '-') from private.reconcile_auth_mirrors(false));
