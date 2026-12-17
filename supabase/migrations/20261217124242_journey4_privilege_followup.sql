-- =====================================================================================
-- 8단계 여정 작업 4 후속: 독립 검증(불통과) 지적 반영
--   D1  쓰지 않는 권한 회수(06:46 "소유자는 참조 스키마 USAGE와 실제 사용하는 열·함수만 받는다").
--       20261217110737 이 준 권한 116개(열 88·함수 20·스키마 8)를 하나씩 빼고 운영·회원·관리자·배포 시나리오를 다시
--       돌린 탐침(supabase/experiments/journey-4/j4-privprobe.sql)에서 빼도 결과가 같은 것은 아래 하나뿐이다.
--         app.center_admins.granted_at SELECT → gym_admin_grant
--           grant_admin·revoke_admin 은 04 의 id·center_id·auth_user_id·revoked_at 만 읽는다(granted_at 은 INSERT 만,
--           CHECK revoked_after_granted 평가와 정책식에는 열 권한이 필요 없다).
--       gym_center_provision 의 private USAGE 는 함수 본문이 쓰지 않지만 소유자가 배포 때 자기 함수 EXECUTE 를
--       부여·회수하는 데 쓴다. 06:46 의 참조 스키마 USAGE 에 포함한다고 보고 유지한다(오케스트레이터 2026-12-17 가).
--   검증 의견 O2: 4인자 check_actor 의 admin 분기에도 25 remove_device 종료 표식 검사를 둔다(06:22 "N이 있으면 25에서
--       member·N·remove_device·OK·result_ref=S 하나라도 있으면 차단", 06:23 두 자격 공존 데이터의 방어).
--       본문만 교체(서명·반환·소유·ACL 유지). 01·25 판정 열 권한과 검사 전용 기초 정책은 작업 2 것을 그대로 쓴다.
-- 이미 적용된 20261217110737 은 고치지 않는다(주석 포함). 실행 기록: docs/backend/evidence/2026-12-17-journey-4.md 12절
--
-- 실행 주체: postgres. 첫 마이그레이션의 규칙(docs/backend/local-setup.md#migration-rules)을 그대로 따른다.
--   SET 켜기(이 파일에서 SET ROLE 로 쓰는 gym_deploy·gym_actor_check 만) → 작업 → 끄기(같은 파일·같은 거래).
--   함수를 바꾸는 소유자(gym_actor_check)에게만 private CREATE 를 임시로 주고 같은 거래에서 회수한다.
-- 새 역할·새 표·새 권한 없음.
-- =====================================================================================

do $$
begin
  if current_user <> 'postgres' then
    raise exception '이 마이그레이션은 postgres 로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- [SET 켜기] 이 파일에서 SET ROLE 로 쓰는 역할만. 끝에서 끈다.
grant gym_deploy, gym_actor_check to postgres with inherit false, set true;

-- -------------------------------------------------------------------------------------
-- 1. D1 쓰지 않는 권한 회수(부여자 gym_deploy)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
revoke select (granted_at) on app.center_admins from gym_admin_grant;
-- 4인자 check_actor 본문 교체에 필요한 임시 private CREATE(끝에서 회수)
grant create on schema private to gym_actor_check;
reset role;

-- -------------------------------------------------------------------------------------
-- 2. 검증 의견 O2: 4인자 check_actor(검사 전용 SECURITY DEFINER, 소유 gym_actor_check). 본문만 교체
--    admin: 29 (S,U)·27 → SESSION_INVALID, 01 N 이 있으면 25 종료 표식 → SESSION_INVALID, 04(C,U,유효) → A.
--    registered: 3인자 member 판정(25 포함) 뒤 08(C,N,active) → M. 바뀐 것은 admin 분기의 25 검사 하나다.
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create or replace function private.check_actor(p_user_id uuid, p_session_id uuid, p_required text, p_center_id uuid)
  returns table (code text, member_id uuid, admin_id uuid, center_member_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_member uuid;
  v_admin uuid;
  v_cm uuid;
begin
  if p_required is null or p_required not in ('admin', 'registered') then
    raise exception 'check_actor: 지원하지 않는 판정 %', p_required using errcode = '22023';
  end if;
  if p_required = 'registered' then
    select ca.code, ca.member_id into a from private.check_actor(p_user_id, p_session_id, 'member') ca;
    if a.code is not null then
      return query select a.code, null::uuid, null::uuid, null::uuid;
      return;
    end if;
    select m.id into v_cm from app.center_members m
     where m.center_id = p_center_id and m.member_id = a.member_id and m.status = 'active';
    if v_cm is null then
      return query select 'ACCESS_DENIED'::text, null::uuid, null::uuid, null::uuid;
      return;
    end if;
    return query select null::text, a.member_id, null::uuid, v_cm;
    return;
  end if;
  -- 관리자: 유효 세션(29 의 (S,U), 27 부재) + 회원 N 이 있으면 25 종료 표식 부재 + 해당 C 의 유효 A
  if p_user_id is null or p_session_id is null
     or not exists (select 1 from private.auth_session_mirror s
                     where s.session_id = p_session_id and s.user_id = p_user_id)
     or exists (select 1 from private.account_deletions d where d.auth_user_id = p_user_id) then
    return query select 'SESSION_INVALID'::text, null::uuid, null::uuid, null::uuid;
    return;
  end if;
  select m.id into v_member from app.members m where m.auth_user_id = p_user_id;
  if v_member is not null and exists (
       select 1 from app.command_results r
        where r.actor_kind = 'member' and r.actor_id = v_member and r.operation = 'remove_device'
          and r.result_code = 'OK' and r.result_ref = p_session_id) then
    return query select 'SESSION_INVALID'::text, null::uuid, null::uuid, null::uuid;
    return;
  end if;
  select ad.id into v_admin from app.center_admins ad
   where ad.center_id = p_center_id and ad.auth_user_id = p_user_id and ad.revoked_at is null;
  if v_admin is null then
    return query select 'ACCESS_DENIED'::text, null::uuid, null::uuid, null::uuid;
    return;
  end if;
  return query select null::text, null::uuid, v_admin, null::uuid;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_actor_check;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check to postgres with inherit false, set false;
