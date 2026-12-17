-- HTTP 응답 유실 시험(로컬)의 서버 쪽 실패 주입. -v ON=1 이면 03 BEFORE INSERT 에서 실패하는 시험 트리거를 커밋하고, ON=0 이면 지운다.
-- 배포 역할(03 소유자)이 만든다. 시험 도구 SET 창 필요. 이름은 gtj3_ 로 시작해 정리 스크립트가 남은 것을 지운다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set role gym_deploy;
\if :ON
create function private.gtj3_fail_insert() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'gtj3 주입: 03 삽입 실패' using errcode = 'P0001';
end $$;
revoke all on function private.gtj3_fail_insert() from public, anon, authenticated, service_role;
create trigger gtj3_fail_insert before insert on app.term_acceptances for each row execute function private.gtj3_fail_insert();
select 'INJECT|on';
\else
drop trigger if exists gtj3_fail_insert on app.term_acceptances;
drop function if exists private.gtj3_fail_insert();
select 'INJECT|off';
\endif
reset role;
