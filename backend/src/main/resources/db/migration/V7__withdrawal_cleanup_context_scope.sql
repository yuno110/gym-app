-- =====================================================================================
-- V7 탈퇴 정리의 26 문맥 행 검사를 현재 거래로 좁힘(V6 경미 보완, 2026-12-21)
--   - V6 private.close_withdrawn_bookings 는 "같은 거래에 다른 26 행이 있으면(실행 통로 안에서 잘못 불림) 거절"하려고
--     표 26 전체를 보았다(exists (select 1 from private.pending_commands)). 26 행은 넣은 거래 안에서 지워지므로 평소에는
--     같은 뜻이지만, 커밋된 26 행이 남는 이상 상태(다른 거래가 남긴 행)에서는 모든 탈퇴가 42501 로 막혔다.
--   - 같은 서명으로 다시 정의해 현재 거래가 만든 행(xmin = 현재 거래 ID)만 본다. 다른 거래가 남긴 행은 이 검사에서 빼고,
--     현재 거래에 다른 26 행이 있으면 V6 과 같이 42501 로 거절한다.
--   - 현재 거래 ID 는 pg_current_xact_id()(최상위 거래)다. 실행 통로(call_command·run_command)와 탈퇴(34)에는 저장점이
--     없어(05 2장 "일시 실패와 재시도") 같은 거래의 26 행은 모두 최상위 거래 ID 를 xmin 으로 가진다.
--   - 이를 위해 실행 소유자(gym_command_exec)에게 26 의 시스템 열 xmin 읽기만 더한다. 그 밖의 권한·정책은 그대로다.
-- 범위: 이 함수 하나와 xmin 열 권한. V1~V6 파일은 고치지 않는다. 이상 상태에서 남은 행이 V4·V5 정책의 "같은 거래 26 행의 C"
--       범위를 넓히는 점은 이 파일에서 바꾸지 않는다(정리 함수는 인자 C 의 행만 다룬다).
-- 근거: docs/backend/05-database-functions.md 5장 해제와 탈퇴, 06-security.md 내부 함수 표(private.close_withdrawn_bookings),
--       backend/docs/flyway-migration-map.md V6·V7 절
-- =====================================================================================

-- 0. 실행 계정 확인(V1 과 같은 규칙)
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE.
do $$
begin
  execute format('grant gym_deploy, gym_command_exec to %I with inherit false, set true', current_user);
end $$;

-- -------------------------------------------------------------------------------------
-- 1. 26 의 xmin 읽기(실행 소유자). 현재 거래가 만든 행을 가리는 데만 쓴다.
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant select (xmin) on private.pending_commands to gym_command_exec;
grant create on schema private to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 2. private.close_withdrawn_bookings 다시 정의(소유 gym_command_exec, 같은 서명이라 CREATE OR REPLACE 로 소유자·EXECUTE 유지).
--    V6 3절과 같고, 다른 26 행 검사만 현재 거래가 만든 행으로 좁힌다.
-- -------------------------------------------------------------------------------------
set role gym_command_exec;
create or replace function private.close_withdrawn_bookings(p_center_id uuid, p_center_member_id uuid, p_now timestamptz)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_q uuid := pg_catalog.gen_random_uuid();
  v jsonb;
begin
  if p_center_id is null or p_center_member_id is null or p_now is null then
    raise exception 'close_withdrawn_bookings: 인자 오류' using errcode = '22023';
  end if;
  if exists (select 1 from private.pending_commands q
              where q.xmin = pg_catalog.pg_current_xact_id()::xid) then
    raise exception 'close_withdrawn_bookings: 같은 거래에 다른 문맥 행이 있음' using errcode = '42501';
  end if;
  insert into private.pending_commands (id, received_at, center_id, actor_kind, operation, request_id, arguments)
  values (v_q, p_now, p_center_id, 'system', 'withdrawal_cleanup', pg_catalog.gen_random_uuid(),
          pg_catalog.jsonb_build_object('center_member_id', p_center_member_id::text));
  v := core.close_member_bookings(p_center_id, p_center_member_id, 'withdrawal', p_now);
  delete from private.pending_commands q where q.id = v_q;
  if not found then
    raise exception 'close_withdrawn_bookings: 문맥 행 정리 실패';
  end if;
  return v;
end $$;
reset role;

-- private CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_command_exec;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_command_exec to %I with inherit false, set false', current_user);
end $$;
