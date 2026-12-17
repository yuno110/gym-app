-- =====================================================================================
-- 8단계 여정 작업 2 수정: 회원 경로 내부 정책을 06 설계 조건으로 좁히고(D1) 01 열 권한을 줄인다(O2)
--   앞 마이그레이션(20261217061740_journey2_common_contract.sql)은 개발 클라우드에 이미 적용돼 고치지 않고 이 파일로 바꾼다.
--   첫 판의 회원 경로 정책 네 개는 조건이 true 였다(대상 행을 정의자 함수가 고정한다는 이유). 06 설계는 이를 허용하지 않는다.
--     25 command_results_member_read_select(gym_member_read, X8)   using (true)
--     25 command_results_member_write_select(gym_member_write, 04)  using (true)
--     01 members_member_write_select(gym_member_write, 04)          using (true)
--     01 members_member_write_update(gym_member_write, 04)          using (true) with check (true)
-- 근거(docs/backend/06-security.md, 줄은 기준 커밋 c5872ff 원문)
--   :109  일반 회원 조회와 회원용 집계에는 무조건 참인 정책을 두지 않는다(true 는 검사·시스템 전용 역할만)
--   :114  조회 함수 안에서도 RLS 가 행을 거른다. 각 분기는 1절의 유효 U·S 와 현재 N 을 필수로 검사
--   :118  계정 경로 RLS 허용 행은 01.id=N
--   :126  정책의 세션·소유 판정은 비노출 definer 로 격리: 01·08 정책 → 검사 소유자의 check_actor → 검사 전용 기초 정책
--   :132  01 회원 RU 본인(본인 수정은 이름·생일·성별)
--   :156  25 회원 칸 없음, 공통 RI 는 주체·동작·R 별(회원 경로의 25 행 = 현재 N 의 member 결과)
--   :184  회원 조회 소유자는 현재 세션 판정 함수 EXECUTE 를 받고, 정책용 함수는 행의 식별자를 받아 검증된 토큰으로
--         check_actor 를 호출해 일치 여부만 반환한다. 검사 역할의 SELECT 정책에는 다시 검사 함수를 넣지 않는다(재귀 금지)
--   :46   소유자는 실제 사용하는 열·함수만 받는다(O2: gym_member_write 의 01 SELECT 를 id 하나로)
--
-- 바뀐 조건
--   새 정책용 함수 private.is_session_member(p_member_id uuid) → boolean
--     검사 소유자 gym_actor_check 소유 SECURITY DEFINER, search_path=''. 검증된 토큰(request.jwt.claims, request_actor)의
--     U·S 로 check_actor(U,S,'member')를 불러 통과했고 그 N 이 인자와 같을 때만 true(NULL·검사 실패는 false).
--     EXECUTE 는 gym_member_read·gym_member_write 만. 검사 역할의 기초 정책(29·30·01·25·27 의 gym_actor_check 대상)은
--     그대로 true 이고 검사 함수를 부르지 않으므로 정책 → 정책용 함수 → check_actor → 기초 정책에서 끝난다.
--   01 members_member_write_select  using (private.is_session_member(id))
--   01 members_member_write_update  using (private.is_session_member(id)) with check (private.is_session_member(id))
--   25 command_results_member_write_select  using (actor_kind = 'member' and private.is_session_member(actor_id))
--   25 command_results_member_read_select   using (actor_kind = 'member' and private.is_session_member(actor_id))
--   01 열 권한: gym_member_write SELECT 는 id 만(WHERE·잠금·정책이 읽는 열). UPDATE(name, birth_date, gender)는 그대로.
--   25 INSERT 정책(command_results_member_write_insert, with check actor_kind='member')은 바꾸지 않는다(무조건 참이 아님).
-- 실행 기록: docs/backend/evidence/2026-12-17-journey-2.md
--
-- 실행 주체: postgres. 첫 마이그레이션의 규칙(docs/backend/local-setup.md#migration-rules)을 그대로 따른다.
--   SET 켜기(쓰는 역할만: gym_deploy, gym_actor_check) → 작업 → 끄기(같은 파일·같은 거래).
--   검사 소유자가 private 에 함수를 만들 동안만 private CREATE 를 임시로 주고 같은 거래에서 회수한다.
--   gym_actor_check 의 전역 PUBLIC EXECUTE 기본값 회수는 앞 마이그레이션에서 했다(새 함수도 PUBLIC EXECUTE 없음).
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
-- 1. 정책용 함수 준비(배포 역할): 검사 소유자에게 private CREATE 임시 부여, 검증된 토큰을 읽는 request_actor EXECUTE
-- -------------------------------------------------------------------------------------
set role gym_deploy;
grant create on schema private to gym_actor_check;
grant execute on function private.request_actor() to gym_actor_check;
reset role;

-- -------------------------------------------------------------------------------------
-- 2. 정책용 함수(검사 소유자 SECURITY DEFINER). 행의 N 을 받아 현재 세션의 N 과 같은지만 돌려준다.
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create function private.is_session_member(p_member_id uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid; s uuid; a record;
begin
  if p_member_id is null then
    return false;
  end if;
  select ra.user_id, ra.session_id into u, s from private.request_actor() ra;
  select ca.code, ca.member_id into a from private.check_actor(u, s, 'member') ca;
  return coalesce(a.code is null and a.member_id = p_member_id, false);
end $$;
comment on function private.is_session_member(uuid) is
  '회원 경로 RLS 정책용(06 3절 경로 규칙). 검증된 토큰의 U·S 로 check_actor(member)를 통과한 N 이 인자와 같을 때만 true';
revoke all on function private.is_session_member(uuid) from public, anon, authenticated, service_role;
grant execute on function private.is_session_member(uuid) to gym_member_read, gym_member_write;
reset role;

-- -------------------------------------------------------------------------------------
-- 3. 회원 경로 정책을 현재 N 의 행으로 좁히고(D1), 개인 변경 정의자의 01 SELECT 를 id 하나로 줄인다(O2)
-- -------------------------------------------------------------------------------------
set role gym_deploy;
alter policy members_member_write_select on app.members
  using (private.is_session_member(id));
alter policy members_member_write_update on app.members
  using (private.is_session_member(id))
  with check (private.is_session_member(id));
alter policy command_results_member_write_select on app.command_results
  using (actor_kind = 'member' and private.is_session_member(actor_id));
alter policy command_results_member_read_select on app.command_results
  using (actor_kind = 'member' and private.is_session_member(actor_id));

revoke select (auth_user_id, name, birth_date, gender) on app.members from gym_member_write;

revoke create on schema private from gym_actor_check;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
grant gym_deploy, gym_actor_check to postgres with inherit false, set false;

-- Data API 스키마 캐시 갱신
notify pgrst, 'reload schema';
