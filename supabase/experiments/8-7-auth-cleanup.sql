-- 8-7 시험 객체와 시험 계정 정리. 로컬 DB 컨테이너 안에서 supabase_admin(로컬 전용 superuser)으로 실행한다.
-- 시험 계정: config.jsonc 의 시험 번호, 8-7 에서 만든 가짜 번호 두 개, gt87-*@example.invalid 이메일
\set ON_ERROR_STOP 1
\set VERBOSITY terse

do $$
begin
  if exists (
       select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'api' and p.proname not like 'gt8\_%')
     or exists (
       select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'api' and c.relname not like 'gt8\_%') then
    raise exception 'api 스키마에 시험 외 객체가 있어 정리를 멈춤';
  end if;
end $$;

drop trigger if exists gt87_sync_phone on auth.users;
drop schema if exists api cascade;
drop schema if exists gt87_private cascade;
drop schema if exists gt87_core cascade;

delete from auth.users
 where phone in ('821000000001', '821000000087', '821000000088')
    or phone_change in ('821000000001', '821000000087', '821000000088')
    or email like 'gt87-%@example.invalid';

do $$
declare
  r text;
begin
  foreach r in array array['gt87_chk_plain', 'gt87_chk_rls', 'gt87_chk_bypass', 'gt87_locker', 'gt87_sync'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      -- auth 표의 열 권한은 postgres 가 부여자라 DROP OWNED 로 지워지지 않는다(첫 정리에서 확인). 부여자로 회수한다.
      execute 'set role postgres';
      execute format('revoke all on table auth.users, auth.sessions from %I', r);
      execute 'reset role';
      execute format('drop owned by %I cascade', r);
      execute format('drop role %I', r);
    end if;
  end loop;
end $$;

select count(*) as remaining_gt87_roles from pg_roles where rolname like 'gt87\_%';
select count(*) as remaining_test_users from auth.users
 where phone in ('821000000001', '821000000087', '821000000088') or email like 'gt87-%@example.invalid';
