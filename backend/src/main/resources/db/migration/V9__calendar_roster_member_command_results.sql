-- =====================================================================================
-- V9 조회와 결과 확인: 회원 15 get_calendar, 관리자 X5 get_center_member·X6 get_class_roster, 회원·관리자 X8
--   get_command_result(대응표 V5 절 "관리자 X5용 gym_pass_admin 은 다음 단계"와 "미이식" 절의 X5·calendar·roster, 07 2장 X8).
-- 근거: docs/backend/05-database-functions.md 2장 X8(get_command_result)·4장 get_calendar·get_center_member·get_class_roster 행,
--       06-security.md 3절 15~16·X5·X6·X8 행과 테이블별 적용표(13 "명단 R 소속 L·K·시각", 17 "명단 R 확정·유효 대기의
--       B·M·P·상태·순번·출석", 14 "관리 조회는 회수 상태도"), 07-api-specification.md 1장 경로 대응표 15·X5·X6·X8, 1장 타입
--       사전(Range·long), 2장 X8 표와 1~4, 5장 15 행, 7장 첫 문단·Roster·Use·X5·X6 행, 5장 PassBase·Hold·Entry
--
-- 정한 것(문서 그대로)
--   - 15 get_calendar(C, Range) 등록 조회: 16 과 같은 대상(본인 confirmed 와 t < 취소 마감인 waiting, 한국 자정 범위,
--     수업일은 startsAt 의 한국 날짜)에서 날짜별 표시를 present·absent·confirmed·waiting 순으로 각 한 번, 네 가지가 모두면
--     waiting 을 뺀다. 표시 있는 날만 날짜순. 범위가 없거나 from ≥ until 이면 GA002(16 과 같음).
--   - X6 get_class_roster(C, L) 관리자 조회: 해당 C 의 L 만(아니면 GA004). L·K·시각과 확정(B 순)·유효 대기(t < 취소 마감,
--     waitNo 순)의 Roster(B·M·P·상태·순번·출석). 순번은 07 타입 long(십진 문자열). 프로필·이름·전화번호는 없다.
--   - X5 get_center_member(C, M) 관리자 조회: 해당 C 의 M 만(아니면 GA004). today(t 의 한국 날짜), 08 상태, active 면 01 현재
--     프로필·번호, 끊김·탈퇴면 그 M 의 최신 09 사본. 발급 A 와 무관하게 그 M 의 14 전부(회수 포함, P 순)와 15 K·16 홀딩·
--     19 이력(Entry, 역순, 노출 L 만 수업)·17 전부(Use, 시작·B 순).
--   - X8 get_command_result(operation, R, C?, input) 회원·관리자: 25 의 (주체 종류, 주체 id, 동작, R) 키와 원 호출과 같은
--     정규화·해시를 대조한다. 같은 해시면 {state:DONE, result:원 호출의 성공 data}, 다른 해시면 GA006, 없으면 {state:UNKNOWN}.
--     최종 거절은 25 를 남기지 않으므로 UNKNOWN 이다(07 2장 4). 해시는 실행 통로 동작이면 run_command 와 같은
--     {center_id:C} || command_arguments(동작, input), 10 은 {center_ids:순열 그대로}, 32 는 {token,platform,reset} || {session_id:
--     검증한 현재 S}(07 2장 1 "32 와 그 X8 은 검증한 S 를 해시에").
--   - X8 의 현재 접근 범위(사용자 결정 2026-12-21, 05 2장·07 2장에 적음): 06~08 은 가입 완료 회원이면 되고(원 C 필수),
--     22~25 는 원 호출처럼 C 없이 L·B 의 센터에 현재 active 등록이 있어야 하며(아니면 GA004), 관리자 동작은 그 C 의 현재 유효
--     A 여야 한다(주체 id 는 현재 A, 07 2장 "관리자 X8 은 현재 유효 A 범위만"). 12 만 예외로, 본인 키의 결과가 있으면 현재
--     등록이 없어도 DONE {} 이고 결과가 없을 때만 그 C 의 등록을 요구한다(없으면 GA004). 결과 참조는 이 범위 안에서만 나간다.
--   - X8 대상이 아닌 동작: 03 complete_signup(07 2장 3 "03 유실은 항상 02부터"), 34 탈퇴(결과를 남기지 않음), 그 밖의 이름은
--     GA002. 접근 토큰 대상(회원 앱·관리자 웹)과 동작의 주체 종류가 다르면 GA004(Spring 이 대상에서 주체 종류를 넘긴다).
--
-- 역할: 15 는 V5 gym_booking_read(표 권한 추가 없음), X5·X6 은 V4 gym_admin_read 를 넓혀 쓴다(관리자 조회 소유자, 해당 C 의
--   08·09·13·14·15·16·17·19 읽기 열 권한과 유효 A 센터 정책). X8 은 새 역할 gym_result_read(가칭)다. 기존 역할 가운데 회원과
--   관리자 양쪽의 25 를 현재 주체로 좁혀 읽는 역할이 없고, 접수 소유자(gym_command_accept)는 06 역할 표상 "검사와 26 추가만"
--   이라 결과 읽기를 더하지 않았다. 새 SQLSTATE·새 advisory 이름 공간은 없다. V1~V8 은 고치지 않는다.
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

-- -------------------------------------------------------------------------------------
-- 1. 새 소유자 역할(06 역할 표, NOLOGIN·NOINHERIT·NOBYPASSRLS. 있으면 속성을 확인한다)
--      gym_result_read  X8 private.get_command_result 소유자(현재 주체의 25 만 읽는다)
-- -------------------------------------------------------------------------------------
do $$
declare
  a record;
begin
  select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
    from pg_catalog.pg_roles where rolname = 'gym_result_read';
  if not found then
    create role gym_result_read nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception '기존 역할 gym_result_read 의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름';
  end if;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE.
do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_admin_read, gym_booking_read, gym_result_read to %I '
                 'with inherit false, set true', current_user);
end $$;

set role gym_result_read; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 소유자별 표 권한과 정책(06 테이블별 적용표 "관리자" 열과 명단·관리 조회 경계)
-- -------------------------------------------------------------------------------------
set role gym_deploy;

grant usage on schema private to gym_result_read;
grant usage on schema app to gym_result_read;

-- 2-1. 관리자 조회 소유자 gym_admin_read(X5·X6): 유효 A 가 있는 센터의 행만. 04 정책은 V4 4-5 의 본인 행 그대로다.
--      정책은 04 → 주체 한 방향만 참조하고, 01 은 08 을 거쳐 04 로 끝난다(재귀 없음).
grant select (id, center_id, member_id, status) on app.center_members to gym_admin_read;
create policy center_members_admin_read_select on app.center_members for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
-- 01: V4 의 pending 신청자 정책에 더해 해당 센터 active M 의 회원(현재 프로필·번호). 열 권한은 V4 그대로.
create policy members_admin_read_center_select on app.members for select to gym_admin_read
  using (id in (select cm.member_id from app.center_members cm where cm.status = 'active'));
grant select (center_id, center_member_id, snapshot_no, name, phone, birth_date, gender) on app.member_snapshots
   to gym_admin_read;
create policy member_snapshots_admin_read_select on app.member_snapshots for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (id, center_id, class_type_id, title, starts_at, ends_at, cancel_closes_at, is_visible) on app.classes
   to gym_admin_read;
create policy classes_admin_read_select on app.classes for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (id, center_id, center_member_id, name, kind, starts_on, ends_on, revoked_at, total_uses, remaining_uses,
              cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit, holds_left)
   on app.passes to gym_admin_read;
create policy passes_admin_read_select on app.passes for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (center_id, pass_id, class_type_id) on app.pass_class_types to gym_admin_read;
create policy pass_class_types_admin_read_select on app.pass_class_types for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (id, center_id, pass_id, starts_on, requested_end, effective_end, cancelled_at, ended_early_at)
   on app.pass_holds to gym_admin_read;
create policy pass_holds_admin_read_select on app.pass_holds for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (center_id, pass_id, booking_id, entry_no, kind, uses_delta, created_at) on app.pass_ledger to gym_admin_read;
create policy pass_ledger_admin_read_select on app.pass_ledger for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));
grant select (id, center_id, center_member_id, class_id, pass_id, status, wait_no, attendance) on app.bookings
   to gym_admin_read;
create policy bookings_admin_read_select on app.bookings for select to gym_admin_read
  using (center_id in (select a.center_id from app.center_admins a
                        where a.auth_user_id = (select ra.user_id from private.request_actor() ra) and a.revoked_at is null));

-- 2-2. 결과 확인 소유자 gym_result_read(X8): 현재 주체의 25 만. 회원은 본인 계정의 01, 관리자는 본인 계정의 미회수 04.
grant select (id, auth_user_id) on app.members to gym_result_read;
create policy members_result_read_select on app.members for select to gym_result_read
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, auth_user_id, revoked_at) on app.center_admins to gym_result_read;
create policy center_admins_result_read_select on app.center_admins for select to gym_result_read
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref) on app.command_results
   to gym_result_read;
create policy command_results_result_read_select on app.command_results for select to gym_result_read
  using ((actor_kind = 'member' and actor_id in (select m.id from app.members m))
         or (actor_kind = 'admin' and actor_id in (select a.id from app.center_admins a where a.revoked_at is null)));

-- 2-3. 도우미 EXECUTE(쓰는 소유자만). command_arguments 는 SECURITY INVOKER 라 안에서 부르는 json_integer·utc_text 도 필요하다.
grant execute on function private.request_actor() to gym_result_read;
grant execute on function private.command_arguments(text, jsonb), private.json_integer(jsonb, integer, boolean),
  private.utc_text(timestamptz), private.command_input_hash(jsonb), private.resolve_result(text, uuid, text, uuid, bytea)
  to gym_result_read;
grant execute on function private.utc_text(timestamptz) to gym_admin_read;

-- 진입 함수 소유자가 private 에 함수를 만들 수 있도록 같은 거래 안에서 CREATE 를 임시로 준다(local-setup 작성 규칙).
grant create on schema private to gym_admin_read, gym_booking_read, gym_result_read;
reset role;

-- 검사 소유자의 함수 EXECUTE(check_actor 는 X8 주체 판정, command_center 는 22~25 의 C 찾기)
set role gym_actor_check;
grant execute on function private.check_actor(timestamptz, text, uuid), private.command_center(text, jsonb)
  to gym_result_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 3. 15 get_calendar(C, Range)(소유 gym_booking_read, SECURITY DEFINER STABLE. 05 4장, 07 5장 15 행).
--    세션(GA001) → 그 C 의 등록(GA004·GA008) → 범위(GA002). 16 list_my_bookings 와 같은 대상에서 날짜별 표시만 낸다.
--    X5 의 이력은 회원 이력과 같은 Entry 라 V5 pass_entries(SECURITY INVOKER)를 관리자 조회 소유자에게도 연다.
-- -------------------------------------------------------------------------------------
set role gym_booking_read;
create function private.get_calendar(p_now timestamptz, p_center_id uuid, p_from date, p_until date) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  if p_from is null or p_until is null or p_from >= p_until then
    raise exception 'get_calendar: 범위' using errcode = 'GA002';
  end if;
  with marks as (
    select distinct (x.starts_at at time zone 'Asia/Seoul')::date as day,
           case when b.status = 'waiting' then 'waiting' else coalesce(b.attendance, 'confirmed') end as mark
      from app.bookings b join app.classes x on x.id = b.class_id
     where b.center_member_id = a.center_member_id
       and (b.status = 'confirmed' or (b.status = 'waiting' and p_now < x.cancel_closes_at))
       and x.starts_at >= (p_from::timestamp at time zone 'Asia/Seoul')
       and x.starts_at < (p_until::timestamp at time zone 'Asia/Seoul')
  ), days as (
    select m.day, pg_catalog.array_agg(m.mark order by pg_catalog.array_position(
             array['present', 'absent', 'confirmed', 'waiting'], m.mark)) as ms
      from marks m group by m.day
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'day', pg_catalog.to_char(d.day, 'YYYY-MM-DD'),
           'marks', pg_catalog.to_jsonb(case when pg_catalog.cardinality(d.ms) = 4 then d.ms[1:3] else d.ms end))
           order by d.day), '[]'::jsonb)
    into v
    from days d;
  return v;
end $$;
revoke all on function private.get_calendar(timestamptz, uuid, date, date) from public;
grant execute on function private.get_calendar(timestamptz, uuid, date, date) to gym_app;
grant execute on function private.pass_entries(uuid) to gym_admin_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 4. 관리자 X6 get_class_roster(C, L)·X5 get_center_member(C, M)(소유 gym_admin_read, SECURITY DEFINER STABLE. 05 4장,
--    07 7장). 세션·관리자·그 C 의 유효 A(GA001·GA004·GA002) → 대상 필수(GA002) → 그 C 의 L·M(없거나 다른 센터면 GA004).
--    한 함수 안의 읽기는 같은 스냅샷이다(STABLE).
-- -------------------------------------------------------------------------------------
set role gym_admin_read;
create function private.get_class_roster(p_now timestamptz, p_center_id uuid, p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  l record;
  v_confirmed jsonb;
  v_waiting jsonb;
begin
  perform 1 from private.check_actor(p_now, 'admin', p_center_id);
  if p_class_id is null then
    raise exception 'get_class_roster: L 없음' using errcode = 'GA002';
  end if;
  select x.id, x.class_type_id, x.starts_at, x.ends_at, x.cancel_closes_at into l
    from app.classes x where x.id = p_class_id and x.center_id = p_center_id;
  if l.id is null then
    raise exception 'get_class_roster: 대상 없음' using errcode = 'GA004';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'booking_id', b.id, 'center_member_id', b.center_member_id, 'pass_id', b.pass_id, 'status', b.status,
           'wait_no', b.wait_no::text, 'attendance', b.attendance) order by b.id), '[]'::jsonb)
    into v_confirmed
    from app.bookings b where b.class_id = l.id and b.status = 'confirmed';
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'booking_id', b.id, 'center_member_id', b.center_member_id, 'pass_id', b.pass_id, 'status', b.status,
           'wait_no', b.wait_no::text, 'attendance', b.attendance) order by b.wait_no), '[]'::jsonb)
    into v_waiting
    from app.bookings b where b.class_id = l.id and b.status = 'waiting' and p_now < l.cancel_closes_at;
  return pg_catalog.jsonb_build_object(
    'class_id', l.id, 'class_type_id', l.class_type_id, 'starts_at', private.utc_text(l.starts_at),
    'ends_at', private.utc_text(l.ends_at), 'confirmed', v_confirmed, 'waiting', v_waiting);
end $$;

create function private.get_center_member(p_now timestamptz, p_center_id uuid, p_center_member_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  m record;
  pr record;
  v_passes jsonb;
  v_bookings jsonb;
begin
  perform 1 from private.check_actor(p_now, 'admin', p_center_id);
  if p_center_member_id is null then
    raise exception 'get_center_member: M 없음' using errcode = 'GA002';
  end if;
  select cm.id, cm.member_id, cm.status into m
    from app.center_members cm where cm.id = p_center_member_id and cm.center_id = p_center_id;
  if m.id is null then
    raise exception 'get_center_member: 대상 없음' using errcode = 'GA004';
  end if;
  if m.status = 'active' then
    select x.name, x.birth_date, x.gender, x.phone into pr from app.members x where x.id = m.member_id;
  else
    select s.name, s.birth_date, s.gender, s.phone into pr
      from app.member_snapshots s
     where s.center_id = p_center_id and s.center_member_id = m.id
     order by s.snapshot_no desc limit 1;
  end if;
  if not found then
    raise exception 'get_center_member: 프로필 원본 없음(불변식)' using errcode = '22023';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pass_id', p.id, 'name', p.name, 'kind', p.kind, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
           'total_uses', p.total_uses, 'remaining_uses', p.remaining_uses, 'cancel_limit', p.cancel_limit,
           'cancels_left', p.cancels_left, 'hold_days_limit', p.hold_days_limit, 'hold_days_left', p.hold_days_left,
           'hold_count_limit', p.hold_count_limit, 'holds_left', p.holds_left,
           'class_type_ids', (select coalesce(pg_catalog.jsonb_agg(t.class_type_id order by t.class_type_id), '[]'::jsonb)
                                from app.pass_class_types t where t.pass_id = p.id),
           'holds', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                       'hold_id', s.id, 'starts_on', s.starts_on, 'requested_end', s.requested_end,
                       'effective_end', s.effective_end, 'status', case
                         when s.cancelled_at is not null then 'cancelled'
                         when s.ended_early_at is not null then 'ended_early'
                         when d < s.starts_on then 'scheduled' when d <= s.effective_end then 'ongoing'
                         else 'ended' end) order by s.starts_on, s.id), '[]'::jsonb)
                       from app.pass_holds s where s.pass_id = p.id),
           'revoked_at', private.utc_text(p.revoked_at), 'history', private.pass_entries(p.id))
           order by p.id), '[]'::jsonb)
    into v_passes
    from app.passes p where p.center_id = p_center_id and p.center_member_id = m.id;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'booking_id', b.id, 'class_id', x.id, 'pass_id', b.pass_id, 'starts_at', private.utc_text(x.starts_at),
           'ends_at', private.utc_text(x.ends_at), 'status', b.status, 'attendance', b.attendance)
           order by x.starts_at, b.id), '[]'::jsonb)
    into v_bookings
    from app.bookings b join app.classes x on x.id = b.class_id
   where b.center_id = p_center_id and b.center_member_id = m.id;
  return pg_catalog.jsonb_build_object(
    'center_member_id', m.id, 'today', pg_catalog.to_char(d, 'YYYY-MM-DD'), 'status', m.status,
    'name', pr.name, 'birth_date', pg_catalog.to_char(pr.birth_date, 'YYYY-MM-DD'), 'gender', pr.gender,
    'phone', pr.phone, 'passes', v_passes, 'bookings', v_bookings);
end $$;
revoke all on function private.get_class_roster(timestamptz, uuid, uuid), private.get_center_member(timestamptz, uuid, uuid)
  from public;
grant execute on function private.get_class_roster(timestamptz, uuid, uuid), private.get_center_member(timestamptz, uuid, uuid)
  to gym_app;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. X8 get_command_result(소유 gym_result_read, SECURITY DEFINER STABLE. 05 2장, 07 2장 X8 표와 1~4).
--    p_actor_kind 는 Spring 이 검증한 접근 토큰 대상(member_app → member, admin_web → admin)이고 check_actor 가 세션 대상을
--    다시 확인한다. 판정 순서: 입력·동작(GA002) → 주체 종류 일치(GA004) → 현재 접근 범위(GA001·GA004·GA008) → 정규화(GA002)
--    → 25 대조(같은 해시 DONE, 다른 해시 GA006, 없음 UNKNOWN. 12 의 결과 없음은 그 C 의 등록을 요구한다).
-- -------------------------------------------------------------------------------------
set role gym_result_read;
create function private.get_command_result(p_now timestamptz, p_actor_kind text, p_operation text, p_request_id uuid,
                                           p_center_id uuid, p_input jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_actor uuid;
  v_center uuid := p_center_id;
  v_args jsonb;
  v_hash bytea;
  v_prev record;
  v_given text[];
  v_ids jsonb;
  v_key text;
begin
  if p_now is null or p_request_id is null or p_operation is null or p_actor_kind is null
     or p_actor_kind not in ('member', 'admin') or p_input is null or pg_catalog.jsonb_typeof(p_input) <> 'object' then
    raise exception 'get_command_result: 입력 오류' using errcode = 'GA002';
  end if;
  v_kind := case
    when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member_center'
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait') then 'registered'
    when p_operation = 'disconnect_center' then 'disconnect'
    when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                         'admin_disconnect') then 'admin'
    when p_operation = 'reorder_centers' then 'reorder'
    when p_operation = 'register_device' then 'device' end;
  if v_kind is null then
    -- 03 complete_signup·34 request_withdrawal·알 수 없는 동작(07 2장 3)
    raise exception 'get_command_result: X8 대상 아닌 동작' using errcode = 'GA002';
  end if;
  if (v_kind = 'admin') <> (p_actor_kind = 'admin') then
    raise exception 'get_command_result: 주체 종류 불일치' using errcode = 'GA004';
  end if;

  if v_kind = 'admin' then
    -- 관리자 동작: 그 C 의 현재 유효 A(C 가 없으면 GA002). 키의 주체 id 는 현재 A 다.
    select * into a from private.check_actor(p_now, 'admin', p_center_id);
    v_actor := a.admin_id;
    v_args := private.command_arguments(p_operation, p_input);
    v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || v_args);
  else
    select * into a from private.check_actor(p_now, 'member', null);
    v_actor := a.member_id;
    if v_kind in ('member_center', 'disconnect') then
      if p_center_id is null then
        raise exception 'get_command_result: C 누락' using errcode = 'GA002';
      end if;
      v_args := private.command_arguments(p_operation, p_input);
      v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || v_args);
    elsif v_kind = 'registered' then
      -- 22~25: 원 호출처럼 C 없이 L·B 의 센터를 찾고 그 센터의 현재 active 등록을 요구한다(사용자 결정 2026-12-21)
      if p_center_id is not null then
        raise exception 'get_command_result: 22~25 는 C 를 보내지 않음' using errcode = 'GA002';
      end if;
      v_args := private.command_arguments(p_operation, p_input);
      v_center := private.command_center(p_operation, v_args);
      if v_center is null then
        raise exception 'get_command_result: 대상 없음' using errcode = 'GA004';
      end if;
      perform 1 from private.check_actor(p_now, 'registered', v_center);
      v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', v_center::text) || v_args);
    else
      if p_center_id is not null then
        raise exception 'get_command_result: 전역 동작은 C 가 null' using errcode = 'GA002';
      end if;
      select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
        from pg_catalog.jsonb_object_keys(p_input) k;
      if v_kind = 'reorder' then
        -- 10: {center_ids: 순열 그대로}(V4 reorder_centers 와 같은 해시). NULL·중복·형식 오류는 GA002.
        if v_given <> array['center_ids'] or pg_catalog.jsonb_typeof(p_input -> 'center_ids') <> 'array'
           or exists (select 1 from pg_catalog.jsonb_array_elements(p_input -> 'center_ids') e
                       where pg_catalog.jsonb_typeof(e) <> 'string') then
          raise exception 'get_command_result: 10 입력' using errcode = 'GA002';
        end if;
        begin
          select coalesce(pg_catalog.jsonb_agg(((e #>> '{}')::uuid)::text order by o), '[]'::jsonb) into v_ids
            from pg_catalog.jsonb_array_elements(p_input -> 'center_ids') with ordinality u(e, o);
        exception when invalid_text_representation then
          raise exception 'get_command_result: 10 UUID' using errcode = 'GA002';
        end;
        if (select pg_catalog.count(*) <> pg_catalog.count(distinct x) from pg_catalog.jsonb_array_elements_text(v_ids) x)
        then
          raise exception 'get_command_result: 10 중복' using errcode = 'GA002';
        end if;
        v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_ids', v_ids));
      else
        -- 32: {token,platform,reset} || {session_id: 검증한 현재 S}(V3 register_device 와 같은 해시, 07 2장 1)
        if v_given <> array['platform', 'reset', 'token'] or pg_catalog.jsonb_typeof(p_input -> 'token') <> 'string'
           or pg_catalog.jsonb_typeof(p_input -> 'platform') <> 'string'
           or pg_catalog.jsonb_typeof(p_input -> 'reset') <> 'boolean'
           or pg_catalog.length(pg_catalog.btrim(p_input ->> 'token')) = 0
           or pg_catalog.length(p_input ->> 'token') > 4096 or (p_input ->> 'platform') not in ('ios', 'android') then
          raise exception 'get_command_result: 32 입력' using errcode = 'GA002';
        end if;
        v_hash := private.command_input_hash(pg_catalog.jsonb_build_object(
                    'token', p_input ->> 'token', 'platform', p_input ->> 'platform',
                    'reset', (p_input -> 'reset')::text::boolean)
                  || pg_catalog.jsonb_build_object('session_id', a.session_id));
      end if;
    end if;
  end if;

  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(p_actor_kind, v_actor, p_operation, p_request_id, v_hash) rr;
  if not found then
    if v_kind = 'disconnect' then
      -- 12: 결과가 없을 때만 현재 등록을 요구한다(성공 뒤에는 등록이 없어도 위에서 DONE)
      perform 1 from private.check_actor(p_now, 'registered', p_center_id);
    end if;
    return pg_catalog.jsonb_build_object('state', 'UNKNOWN');
  end if;
  if v_prev.state = 'CONFLICT' then
    raise exception 'get_command_result: 같은 요청 키의 다른 입력' using errcode = 'GA006';
  end if;
  -- 원 호출의 성공 data(07 각 행의 결과 참조 이름). 참조가 제거된 성공은 {}(07 2장 3).
  v_key := case
    when p_operation in ('request_join', 'approve_join', 'reject_join') then 'join_request_id'
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait') then 'booking_id'
    when p_operation = 'create_class_type' then 'class_type_id'
    when p_operation = 'create_class' then 'class_id'
    when p_operation = 'issue_pass' then 'pass_id'
    when p_operation = 'admin_disconnect' then 'center_member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
revoke all on function private.get_command_result(timestamptz, text, text, uuid, uuid, jsonb) from public;
grant execute on function private.get_command_result(timestamptz, text, text, uuid, uuid, jsonb) to gym_app;
reset role;

-- private CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_admin_read, gym_booking_read, gym_result_read;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_admin_read, gym_booking_read, gym_result_read to %I '
                 'with inherit false, set false', current_user);
end $$;
