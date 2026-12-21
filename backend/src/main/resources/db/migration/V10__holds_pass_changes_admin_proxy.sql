-- =====================================================================================
-- V10 홀딩·수강권 변경·관리자 대리 처리: 회원 19 create_hold·20 cancel_hold·21 end_hold, 관리자 46 revoke_pass·
--   47 change_pass_end·48 adjust_uses·49 admin_cancel_hold·50 admin_book·51 admin_cancel_booking·52 admin_cancel_wait.
--   V5 머리 주석의 "다음 단계 연결 지점"(16 쓰기 19·20·21·49, 관리자 사건 50~53, 지난 확정의 회수권 이름 전용 R)과
--   V8 의 "회수(46)를 만드는 단계" 연결 지점을 잇는다. 함께 V9 경미 지적 두 건을 고친다(아래 "V9 보완").
-- 근거: docs/foundation/02-requirements.md 4.5·4.6(수강권·홀딩), docs/backend/04-table-specification.md 14·16·17·18·19,
--       05-database-functions.md 6장 check_booking·admin_book·admin_cancel_booking·admin_cancel_wait 행과 "일괄 정리와
--       승격", 7장 표·"홀딩·기간 계산"·"원장과 소진일", 06-security.md 3절 19~21·46~52 행·14~16 행·내부 함수 표
--       (private.past_pass_name), 07-api-specification.md 1장 경로 대응표·타입 사전(d 의 상한), 2장 X8·공통 오류,
--       5장 19~21 행과 "권과 홀딩" 문단, 7장 46~52 행과 그 아래 문단(pass_changed 내용·대리 규칙)
--
-- 정한 것(문서 그대로)
--   - 19~21 은 등록 변경이다. C 는 P·H 의 부모에서 찾고(command_center) 주체 본인 active M 의 권·홀딩이 아니면 접수에서
--     GA004 다(회수권도 찾아 실행에서 PASS_REVOKED). 잠금은 회원 01 → 센터 05 → 14(→ 16) 순, 마감 대기 정리 뒤 판정한다.
--   - 19: max(D,권 시작) ≤ 시작 ≤ 신청 종료 ≤ 현재 종료일, h ≤ 9999-12-31 − 현재 종료일(아니면 INVALID_INPUT),
--     h일·1회 부족은 HOLD_LIMIT_EXCEEDED, 미취소 16 중 effective_end ≥ D(당일 조기 종료 포함)나 신청 구간에 그 권의
--     확정·대기가 있으면 HOLD_CONFLICT. 성공은 16 생성·h일 연장·19 hold(−h,−1, 전후 종료일).
--   - 20: 시작 전(D < 시작)이고 미취소·미종료만(아니면 STATE_CHANGED), h일·1회 복구·종료일 −h·19 hold_cancel.
--     21: 진행 중(시작 ≤ D ≤ effective_end)이고 미취소·미종료만, effective_end=D·신청 종료−D일 복구·19 hold_end.
--     둘 다 새 종료일 밖(수업일 > 새 종료일)에 그 권의 확정·대기가 남으면 HOLD_CONFLICT 로 전부 거절한다.
--   - 49: 미회수 권의 예정·진행(미취소·미종료·effective_end ≥ D)만 cancelled_at·ended_by=admin·A, h일·1회 전액 복구·종료일 −h·19
--     hold_cancel(admin). 새 종료일 밖 예정 건은 hold_cancel 원인으로 정리하고 pass_changed 한 건. 끝난 건·회수권은 STATE_CHANGED.
--   - 46: 미회수만(아니면 STATE_CHANGED) revoked_at=t·19 revoke(admin) → 홀딩 system 정리(예정 전액 취소, 진행(오늘 끝나는
--     effective_end = D 포함)은 D 까지 조기 종료, 원장 전후 종료일 같음) → 시작 전(starts_at > t) 확정·대기 전부를 revoke 원인으로 정리(원래 P 복구) → 승격 →
--     pass_changed 한 건.
--   - 47: 종료일 ≥ 시작일, 단축이면 ≥ D(아니면 INVALID_INPUT). 연장은 홀딩 유지, 단축은 홀딩 system 정리 → change_end
--     (전후 종료일) → 새 종료일 밖 예정 건 shorten 정리 → pass_changed. 같은 날짜(효과 없음)는 알림을 보내지 않는다.
--   - 48: 횟수권만, 0 아닌 증감·공백 아닌 사유, 결과 잔여 ≥ 0(아니면 INVALID_INPUT). 전체와 잔여를 같이 바꾸고 19 adjust
--     (A·note)·소진 재판정·pass_changed. 기존 예약·대기는 유지.
--   - 50: active M·같은 C 의 L·M 의 P. check_booking 의 admin 모드(오픈·마감·정원 면제, 지난 수업은 당시 기간·홀딩만 보고
--     현재 만료는 묻지 않음, 회수는 PASS_REVOKED). 유효 대기가 있으면 같은 B 를 confirmed/admin 으로 바꾸고 선택 P 로
--     교체(18 promote·actor admin), 없으면 새 B confirmed/admin(18 create). 차감(admin)·booked 한 건(promoted 아님).
--   - 51: confirmed 만(아니면 STATE_CHANGED). 수업 종료(t ≥ ends_at)부터 공백 아닌 사유 필수(INVALID_INPUT). 마감·해제 뒤에도
--     가능, cancelled/admin_cancel·18 note·한도 사용 없는 원래 P 복구(admin)·booking_cancelled·승격.
--     52: 유효 waiting 만(아니면 STATE_CHANGED) cancelled/admin_cancel·wait_ended.
--   - 일괄 정리(05 6장 "일괄 정리와 승격"): 대상 대기를 먼저 모두 expired/원인으로 끝내고(wait_ended) 대상 확정을 cancelled/
--     원인으로 취소·원래 P 복구(system, 한도 사용 없음)·booking_cancelled 한 뒤, 자리가 난 회차를 (starts_at,id) 순으로 승격.
--     비활성 M 의 개별 알림은 core.notify 가 만들지 않는다(해제 중 일반 알림 없음).
--   - pass_changed(07 7장): 처리 거래당 대표 한 건, 사건 키 = pass_changed:그 거래의 대표 19 항목 id(46 revoke, 47 change_end,
--     48 adjust, 49 hold_cancel). 본문은 권 이름·변경 내용·홀딩 정리·예약 정리(취소 확정·복구량·종료 대기·유지 예약) 요약이다. 문구는 확정 문구가 없어 임시 문구다.
--   - 새 SQLSTATE: GA022 HOLD_CONFLICT, GA023 HOLD_LIMIT_EXCEEDED(07 2장 "홀딩 쓰기 단계에서 더한다"). 둘 다 409.
--
-- 사용자 결정과 작업자 결정(보고에 적음)
--   - 회수권에 대한 47·48 은 PASS_REVOKED(409)로 거절한다(사용자 결정 2026-12-21, 05 7장·07 7장에 적음). 49 의 대상 홀딩이
--     회수권의 것이면 STATE_CHANGED 다(회수 때 이미 정리돼 있고, 49 가 잠금 뒤 revoked_at 도 직접 본다).
--   - 46·47 의 "진행 중 홀딩"은 05 7장 3·4 대로 effective_end ≥ D(오늘 끝나는 건 포함)인 미취소·미종료 건을 D 까지 조기
--     종료한다(hold_end system, 복구 requested_end − D 일·0회, 전후 종료일 같음). 그래서 이미 정리된 홀딩의 49·21 은
--     STATE_CHANGED 다(검증 지적 B1 수정).
--   - 47 에서 같은 날짜로 바꾸는 요청은 연장·단축이 아니므로 홀딩·예약을 정리하지 않고 change_end(전후 같음)만 남기며,
--     효과가 없으므로 pass_changed 를 보내지 않는다(05·07 에 정한 바 없음, 작업자 결정·05 7장에 적음).
--   - 50 의 미노출 회차는 check_booking 1(노출 확인)대로 ACCESS_DENIED 다.
--
-- V9 보완(경미 지적 7·9)
--   - X8 get_command_result 를 다시 정의해 19~21·46~52 를 더한다. 23·25 의 B 는 command_center(gym_actor_check 의 정책이
--     주체 본인 active M 의 17 만 보임)로 찾으므로 같은 센터 다른 회원의 B·없는 B 모두 GA004 다(지적 7 의 UNKNOWN 노출은
--     재현되지 않았고 HTTP 시험으로 고정했다). 19~21 의 P·H 도 같은 방식(본인 active M 의 14·16 만)으로 찾는다.
--   - 15 get_calendar·16 list_my_bookings 의 범위에 07 1장 d 의 표현 범위(0001-01-01 ~ 9999-12-31)를 검사한다. Spring 의
--     ISO 날짜 변환은 +10000-01-01 같은 다섯 자리 연도를 받고 PostgreSQL date 도 받으므로 지금까지는 그대로 조회됐다.
--
-- 46 의 조회 연결(V5·V8 의 다음 단계 연결 지점)
--   - 14 get_class_options 의 지난 상세 usedPassName: 회원 조회 소유자는 미회수 14 만 읽으므로 회수권 이름 전용 R
--     private.past_pass_name(06 내부 함수 표)을 새 소유자 gym_past_pass 로 만들고 get_class_options 를 다시 정의해 잇는다.
--   - 11 preview_disconnect 의 refundUses: 46 은 시작 전 확정·대기를 모두 정리하고 회수권은 새 예약·승격을 받지 않으므로
--     회수권에 남는 확정은 이미 시작한 것뿐이다. 11 의 cancel(t < 취소 마감 ≤ 시작)에는 회수권 건이 생기지 않아 바꿀 것이 없다.
--
-- 이번에 만들지 않은 것: 53 set_attendance(범위 제외), 24 발송 대기·22 설정(표 없음), 알림 문구 확정, @Scheduled 작업.
--
-- V2~V9 규약을 따른다. V1~V9 는 고치지 않고 V5·V8·V9 의 함수는 같은 서명의 CREATE OR REPLACE 로 다시 정의한다(소유자·
--   EXECUTE 유지). 줄 범위는 대응표 V10 절에 적는다.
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
--      gym_past_pass  private.past_pass_name 소유자(지난 확정에 쓴 회수권의 이름만 읽는다)
-- -------------------------------------------------------------------------------------
do $$
declare
  a record;
begin
  select rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole, rolcreatedb into a
    from pg_catalog.pg_roles where rolname = 'gym_past_pass';
  if not found then
    create role gym_past_pass nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception '기존 역할 gym_past_pass 의 속성이 NOLOGIN·NOINHERIT·NOBYPASSRLS 기준과 다름';
  end if;
end $$;

-- [SET 켜기] 이 파일의 SET ROLE 구간에서만 SET TRUE.
do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_notify, gym_command_accept, gym_command_exec, gym_booking_read, '
                 'gym_result_read, gym_past_pass to %I with inherit false, set true', current_user);
end $$;

set role gym_past_pass; alter default privileges revoke execute on functions from public; reset role;

-- -------------------------------------------------------------------------------------
-- 2. 소유자별 표 권한과 정책(06 테이블별 적용표. 실행 경로는 같은 거래의 26 행의 C·동작·주체·인자로 좁힌다)
-- -------------------------------------------------------------------------------------
set role gym_deploy;

-- 2-1. 검사 소유자 gym_actor_check: 19~21 의 C 찾기. 주체 본인 active M 의 14(회수 포함)와 그 16 만.
grant select (id, center_id, center_member_id) on app.passes to gym_actor_check;
create policy passes_actor_check_select on app.passes for select to gym_actor_check
  using (center_member_id in (select cm.id from app.center_members cm where cm.status = 'active'));
grant select (id, center_id, pass_id) on app.pass_holds to gym_actor_check;
create policy pass_holds_actor_check_select on app.pass_holds for select to gym_actor_check
  using (pass_id in (select p.id from app.passes p));

-- 2-2. 실행 소유자 gym_command_exec
-- 14: 홀딩·회수·기간·횟수 변경 열(원장과 함께 core.apply_ledger 만 바꾼다. 정책은 V5 passes_exec_update 그대로)
grant update (total_uses, ends_on, revoked_at, hold_days_left, holds_left) on app.passes to gym_command_exec;
-- 16: 19 의 주체 본인 active M 의 권에만 새 행, 갱신은 미취소·미종료 행을 20·21·49·46·47 에서만
grant select (requested_end, ended_early_at, ended_by, admin_id),
      insert (center_id, pass_id, starts_on, requested_end, effective_end),
      update (effective_end, cancelled_at, ended_early_at, ended_by, admin_id) on app.pass_holds to gym_command_exec;
create policy pass_holds_exec_insert on app.pass_holds for insert to gym_command_exec
  with check (cancelled_at is null and ended_early_at is null and ended_by is null
              and (center_id, pass_id) in (
                select p.center_id, p.id from app.passes p
                  join app.center_members cm on cm.center_id = p.center_id and cm.id = p.center_member_id
                  join private.pending_commands q on q.center_id = p.center_id and q.actor_id = cm.member_id
                 where q.actor_kind = 'member' and q.operation = 'create_hold' and cm.status = 'active'
                   and p.id::text = q.arguments ->> 'pass_id'));
create policy pass_holds_exec_update on app.pass_holds for update to gym_command_exec
  using (cancelled_at is null and ended_early_at is null
         and center_id in (select q.center_id from private.pending_commands q
                            where q.operation in ('cancel_hold', 'end_hold', 'admin_cancel_hold', 'revoke_pass',
                                                  'change_pass_end')))
  with check (center_id in (select q.center_id from private.pending_commands q
                             where q.operation in ('cancel_hold', 'end_hold', 'admin_cancel_hold', 'revoke_pass',
                                                   'change_pass_end')));
-- 17: 50 의 관리자 대리 새 행(인자 M 이 active 인 confirmed/admin 만)과 대기 → 확정의 P 교체
grant update (pass_id) on app.bookings to gym_command_exec;
create policy bookings_exec_admin_insert on app.bookings for insert to gym_command_exec
  with check (status = 'confirmed' and confirmed_via = 'admin'
              and center_member_id in (select cm.id from app.center_members cm join private.pending_commands q
                                         on q.center_id = cm.center_id and cm.id::text = q.arguments ->> 'center_member_id'
                                        where q.actor_kind = 'admin' and q.operation = 'admin_book'
                                          and cm.status = 'active'));
-- 18: 관리자 사건(50~52 의 주체 A 만, note 포함)
grant insert (admin_id, note) on app.booking_events to gym_command_exec;
create policy booking_events_exec_admin_insert on app.booking_events for insert to gym_command_exec
  with check (actor_kind = 'admin'
              and (center_id, admin_id) in (select q.center_id, q.actor_id from private.pending_commands q
                                             where q.actor_kind = 'admin'
                                               and q.operation in ('admin_book', 'admin_cancel_booking',
                                                                   'admin_cancel_wait')));
-- 19: 홀딩 원인·전후 종료일·조정 사유(정책은 V5 pass_ledger_exec_insert 그대로)
grant insert (hold_id, old_end, note) on app.pass_ledger to gym_command_exec;

-- 2-3. 알림 생성 소유자 gym_notify: 같은 거래 26 센터의 pass_changed 추가(원인 대조는 core.notify_pass_changed)
create policy notifications_notify_insert_pass_changed on app.notifications for insert to gym_notify
  with check (kind = 'pass_changed' and center_id in (select q.center_id from private.pending_commands q));

-- 2-4. 회수권 이름 소유자 gym_past_pass(06 14~16 행 "회수권 이름은 아래 별도 경로만", 내부 함수 표 past_pass_name):
--      본인 계정의 01 → 본인 active 08 → 그 M 의 confirmed 17 → 그 L 과 그 P 중 회수된 것의 이름만
grant usage on schema app, private to gym_past_pass;
grant select (id, auth_user_id) on app.members to gym_past_pass;
create policy members_past_pass_select on app.members for select to gym_past_pass
  using (auth_user_id = (select ra.user_id from private.request_actor() ra));
grant select (id, center_id, member_id, status) on app.center_members to gym_past_pass;
create policy center_members_past_pass_select on app.center_members for select to gym_past_pass
  using (status = 'active' and member_id in (select m.id from app.members m));
grant select (id, center_member_id, class_id, pass_id, status) on app.bookings to gym_past_pass;
create policy bookings_past_pass_select on app.bookings for select to gym_past_pass
  using (status = 'confirmed' and center_member_id in (select cm.id from app.center_members cm));
grant select (id, starts_at, is_visible) on app.classes to gym_past_pass;
create policy classes_past_pass_select on app.classes for select to gym_past_pass
  using (id in (select b.class_id from app.bookings b));
grant select (id, name, revoked_at) on app.passes to gym_past_pass;
create policy passes_past_pass_select on app.passes for select to gym_past_pass
  using (revoked_at is not null and id in (select b.pass_id from app.bookings b));
grant execute on function private.request_actor() to gym_past_pass;

-- 진입 함수 소유자가 private·core 에 함수를 만들 수 있도록 같은 거래 안에서 CREATE 를 임시로 준다(local-setup 작성 규칙).
grant create on schema private to gym_actor_check, gym_command_accept, gym_command_exec, gym_booking_read, gym_result_read,
  gym_past_pass;
grant create on schema core to gym_notify, gym_command_exec;

-- -------------------------------------------------------------------------------------
-- 3. 실행 통로 인자 정규화 다시 정의(V8 2절과 같은 서명·소유자 gym_deploy). V4·V5·V8 동작은 그대로 두고 19~21·46~52 를 더한다.
-- -------------------------------------------------------------------------------------
create or replace function private.command_arguments(p_operation text, p_arguments jsonb) returns jsonb
  language plpgsql immutable set search_path = '' as $$
declare
  v_keys text[];
  v_given text[];
  v_mode text;
  v_m uuid;
  v_s uuid;
  v_ids uuid[];
  v_n integer;
  v_start timestamptz;
  v_end timestamptz;
  v_on date;
  v_off date;
  v_kind text;
begin
  v_keys := case p_operation
    when 'request_join' then array['term_id']
    when 'cancel_join' then array['join_request_id']
    when 'delete_rejected_join' then array['join_request_id']
    when 'reject_join' then array['join_request_id']
    when 'approve_join' then array['center_member_id', 'confirmed', 'join_request_id', 'mode', 'previous_snapshot_id',
                                   'review']
    when 'book_class' then array['class_id', 'pass_id']
    when 'join_waitlist' then array['class_id', 'pass_id']
    when 'cancel_booking' then array['booking_id']
    when 'cancel_wait' then array['booking_id']
    when 'create_class_type' then array['name']
    when 'create_class' then array['capacity', 'class_type_id', 'description', 'ends_at', 'instructor_name', 'is_visible',
                                   'starts_at', 'title', 'wait_capacity']
    when 'issue_pass' then array['cancel_limit', 'center_member_id', 'class_type_ids', 'ends_on', 'hold_count_limit',
                                 'hold_days_limit', 'kind', 'name', 'starts_on', 'total_uses']
    when 'disconnect_center' then array[]::text[]
    when 'admin_disconnect' then array['center_member_id']
    when 'create_hold' then array['pass_id', 'requested_end', 'starts_on']
    when 'cancel_hold' then array['hold_id']
    when 'end_hold' then array['hold_id']
    when 'revoke_pass' then array['pass_id']
    when 'change_pass_end' then array['ends_on', 'pass_id']
    when 'adjust_uses' then array['delta', 'note', 'pass_id']
    when 'admin_cancel_hold' then array['hold_id']
    when 'admin_book' then array['center_member_id', 'class_id', 'pass_id']
    when 'admin_cancel_booking' then array['booking_id', 'note']
    when 'admin_cancel_wait' then array['booking_id']
    end;
  if v_keys is null or p_arguments is null or pg_catalog.jsonb_typeof(p_arguments) <> 'object' then
    raise exception 'command_arguments: 동작 또는 인자 형식' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
    from pg_catalog.jsonb_object_keys(p_arguments) k;
  if v_given <> v_keys then
    raise exception 'command_arguments: 인자 키' using errcode = 'GA002';
  end if;
  begin
    if p_operation = 'request_join' then
      if pg_catalog.jsonb_typeof(p_arguments -> 'term_id') <> 'string' then
        raise exception 'term_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('term_id', ((p_arguments ->> 'term_id')::uuid)::text);
    elsif p_operation in ('cancel_join', 'delete_rejected_join', 'reject_join') then
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string' then
        raise exception 'join_request_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text);
    elsif p_operation = 'approve_join' then
      -- 36 approve_join(V4 와 같음)
      v_mode := p_arguments ->> 'mode';
      v_m := (p_arguments ->> 'center_member_id')::uuid;
      v_s := (p_arguments ->> 'previous_snapshot_id')::uuid;
      if pg_catalog.jsonb_typeof(p_arguments -> 'join_request_id') <> 'string'
         or v_mode is null or v_mode not in ('new', 'reconnect', 'restore')
         or pg_catalog.jsonb_typeof(p_arguments -> 'review') <> 'string'
         or pg_catalog.btrim(p_arguments ->> 'review') = ''
         or p_arguments -> 'confirmed' is distinct from 'true'::jsonb
         or pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') not in ('string', 'null')
         or pg_catalog.jsonb_typeof(p_arguments -> 'previous_snapshot_id') not in ('string', 'null')
         or (v_m is null) <> (v_s is null) or (v_m is null) <> (v_mode = 'new') then
        raise exception 'approve_join 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object(
        'join_request_id', ((p_arguments ->> 'join_request_id')::uuid)::text, 'mode', v_mode,
        'review', p_arguments ->> 'review', 'center_member_id', v_m::text, 'previous_snapshot_id', v_s::text,
        'confirmed', true);
    elsif p_operation in ('book_class', 'join_waitlist') then
      -- 22·24 (L,P)
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string' then
        raise exception 'class_id·pass_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('class_id', ((p_arguments ->> 'class_id')::uuid)::text,
                                           'pass_id', ((p_arguments ->> 'pass_id')::uuid)::text);
    elsif p_operation in ('cancel_booking', 'cancel_wait') then
      -- 23·25 (B)
      if pg_catalog.jsonb_typeof(p_arguments -> 'booking_id') <> 'string' then
        raise exception 'booking_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('booking_id', ((p_arguments ->> 'booking_id')::uuid)::text);
    elsif p_operation = 'disconnect_center' then
      -- 12 disconnect_center(C): 인자 없음(C 는 경로, 대상은 주체 본인의 그 센터 M)
      return '{}'::jsonb;
    elsif p_operation = 'admin_disconnect' then
      -- 38 admin_disconnect(M)
      if pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') <> 'string' then
        raise exception 'center_member_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('center_member_id', ((p_arguments ->> 'center_member_id')::uuid)::text);
    elsif p_operation in ('cancel_hold', 'end_hold', 'admin_cancel_hold') then
      -- 20 cancel_hold(H)·21 end_hold(H)·49 admin_cancel_hold(H)
      if pg_catalog.jsonb_typeof(p_arguments -> 'hold_id') <> 'string' then
        raise exception 'hold_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('hold_id', ((p_arguments ->> 'hold_id')::uuid)::text);
    elsif p_operation = 'create_hold' then
      -- 19 create_hold(P,startsOn:d,requestedEnd:d). 날짜는 YYYY-MM-DD(07 1장 d, 마지막 표현 가능일 9999-12-31),
      --   시작 ≤ 신청 종료. 오늘·권 기간·연장 상한은 실행 때 판정한다(core.create_hold).
      if pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'starts_on') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'requested_end') <> 'string'
         or (p_arguments ->> 'starts_on') !~ '^\d{4}-\d{2}-\d{2}$'
         or (p_arguments ->> 'requested_end') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'create_hold 인자' using errcode = 'GA002';
      end if;
      v_on := (p_arguments ->> 'starts_on')::date;
      v_off := (p_arguments ->> 'requested_end')::date;
      if v_on > v_off then
        raise exception 'create_hold 기간' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('pass_id', ((p_arguments ->> 'pass_id')::uuid)::text,
                                           'starts_on', v_on::text, 'requested_end', v_off::text);
    elsif p_operation = 'revoke_pass' then
      -- 46 revoke_pass(P)
      if pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string' then
        raise exception 'pass_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('pass_id', ((p_arguments ->> 'pass_id')::uuid)::text);
    elsif p_operation = 'change_pass_end' then
      -- 47 change_pass_end(P,endsOn:d). 시작일 이상·단축이면 오늘 이상은 실행 때 판정한다.
      if pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'ends_on') <> 'string'
         or (p_arguments ->> 'ends_on') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'change_pass_end 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('pass_id', ((p_arguments ->> 'pass_id')::uuid)::text,
                                           'ends_on', ((p_arguments ->> 'ends_on')::date)::text);
    elsif p_operation = 'adjust_uses' then
      -- 48 adjust_uses(P,delta:i,note:s). 0 아닌 증감·공백 아닌 사유. 결과 잔여 ≥ 0·횟수권은 실행 때 판정한다.
      if pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'note') <> 'string'
         or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'note')) = 0
         or private.json_integer(p_arguments -> 'delta', -2147483647, false) = '0'::jsonb then
        raise exception 'adjust_uses 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('pass_id', ((p_arguments ->> 'pass_id')::uuid)::text,
                                           'delta', private.json_integer(p_arguments -> 'delta', -2147483647, false),
                                           'note', p_arguments ->> 'note');
    elsif p_operation = 'admin_book' then
      -- 50 admin_book(M,L,P)
      if pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'class_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'pass_id') <> 'string' then
        raise exception 'admin_book 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('center_member_id', ((p_arguments ->> 'center_member_id')::uuid)::text,
                                           'class_id', ((p_arguments ->> 'class_id')::uuid)::text,
                                           'pass_id', ((p_arguments ->> 'pass_id')::uuid)::text);
    elsif p_operation = 'admin_cancel_booking' then
      -- 51 admin_cancel_booking(B,note:s?). 생략·null·공백 사유는 같은 뜻이라 null 로 통일한다(필수 여부는 실행 때).
      if pg_catalog.jsonb_typeof(p_arguments -> 'booking_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'note') not in ('string', 'null') then
        raise exception 'admin_cancel_booking 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('booking_id', ((p_arguments ->> 'booking_id')::uuid)::text,
                                           'note', case when pg_catalog.length(pg_catalog.btrim(
                                                              coalesce(p_arguments ->> 'note', ''))) = 0 then null
                                                        else p_arguments ->> 'note' end);
    elsif p_operation = 'admin_cancel_wait' then
      -- 52 admin_cancel_wait(B)
      if pg_catalog.jsonb_typeof(p_arguments -> 'booking_id') <> 'string' then
        raise exception 'booking_id' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('booking_id', ((p_arguments ->> 'booking_id')::uuid)::text);
    elsif p_operation = 'create_class_type' then
      -- 40 (name:s) 공백 이름은 입력 오류, 동명 허용(07 7장)
      if pg_catalog.jsonb_typeof(p_arguments -> 'name') <> 'string'
         or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'name')) = 0 then
        raise exception 'name' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('name', p_arguments ->> 'name');
    elsif p_operation = 'create_class' then
      -- 41 NewLesson(07 7장). 시각은 오프셋 필수 RFC 3339, 시작의 한국 시각은 9999-12-31 자정 미만(07 1장 배타 상한).
      --   정원 양수, 대기 정원 NULL(센터 기본값) 또는 0 이상. 시작 < 종료와 네 시각 순서는 create_class·CHECK 가 본다.
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_type_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'title') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'description') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'instructor_name') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'is_visible') <> 'boolean'
         or pg_catalog.jsonb_typeof(p_arguments -> 'starts_at') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'ends_at') <> 'string'
         or (p_arguments ->> 'starts_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$'
         or (p_arguments ->> 'ends_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then
        raise exception 'create_class 인자' using errcode = 'GA002';
      end if;
      v_start := (p_arguments ->> 'starts_at')::timestamptz;
      v_end := (p_arguments ->> 'ends_at')::timestamptz;
      if (v_start at time zone 'Asia/Seoul') >= timestamp '9999-12-31 00:00:00' or v_start >= v_end then
        raise exception 'create_class 시각' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object(
        'class_type_id', ((p_arguments ->> 'class_type_id')::uuid)::text,
        'title', p_arguments ->> 'title', 'description', p_arguments ->> 'description',
        'instructor_name', p_arguments ->> 'instructor_name', 'is_visible', p_arguments -> 'is_visible',
        'starts_at', private.utc_text(v_start), 'ends_at', private.utc_text(v_end),
        'capacity', private.json_integer(p_arguments -> 'capacity', 1, false),
        'wait_capacity', private.json_integer(p_arguments -> 'wait_capacity', 0, true));
    end if;
    -- 45 issue_pass Issue(07 7장): active M, 시작 ≤ 종료(≤ 9999-12-31), 한도·전체 0 이상, count 는 전체 필수,
    --   unlimited 는 전체 NULL, 같은 C 의 K 한 개 이상(중복·NULL 원소는 입력 오류). 취소 한도 NULL 은 무제한.
    v_kind := p_arguments ->> 'kind';
    if pg_catalog.jsonb_typeof(p_arguments -> 'center_member_id') <> 'string'
       or pg_catalog.jsonb_typeof(p_arguments -> 'name') <> 'string'
       or pg_catalog.length(pg_catalog.btrim(p_arguments ->> 'name')) = 0
       or pg_catalog.jsonb_typeof(p_arguments -> 'kind') <> 'string' or v_kind not in ('count', 'unlimited')
       or pg_catalog.jsonb_typeof(p_arguments -> 'starts_on') <> 'string'
       or pg_catalog.jsonb_typeof(p_arguments -> 'ends_on') <> 'string'
       or (p_arguments ->> 'starts_on') !~ '^\d{4}-\d{2}-\d{2}$' or (p_arguments ->> 'ends_on') !~ '^\d{4}-\d{2}-\d{2}$'
       or pg_catalog.jsonb_typeof(p_arguments -> 'class_type_ids') <> 'array'
       or (v_kind = 'count') <> (pg_catalog.jsonb_typeof(p_arguments -> 'total_uses') = 'number') then
      raise exception 'issue_pass 인자' using errcode = 'GA002';
    end if;
    v_on := (p_arguments ->> 'starts_on')::date;
    v_off := (p_arguments ->> 'ends_on')::date;
    if v_on > v_off or exists (select 1 from pg_catalog.jsonb_array_elements(p_arguments -> 'class_type_ids') e
                                where pg_catalog.jsonb_typeof(e) <> 'string') then
      raise exception 'issue_pass 기간·종류' using errcode = 'GA002';
    end if;
    select pg_catalog.array_agg(x order by x), pg_catalog.count(distinct x) into v_ids, v_n
      from (select (e #>> '{}')::uuid x from pg_catalog.jsonb_array_elements(p_arguments -> 'class_type_ids') e) z;
    if v_ids is null or v_n <> pg_catalog.cardinality(v_ids) then
      raise exception 'issue_pass 종류 집합' using errcode = 'GA002';
    end if;
    return pg_catalog.jsonb_build_object(
      'center_member_id', ((p_arguments ->> 'center_member_id')::uuid)::text, 'name', p_arguments ->> 'name',
      'kind', v_kind, 'starts_on', v_on::text, 'ends_on', v_off::text,
      'total_uses', private.json_integer(p_arguments -> 'total_uses', 0, v_kind = 'unlimited'),
      'cancel_limit', private.json_integer(p_arguments -> 'cancel_limit', 0, true),
      'hold_days_limit', private.json_integer(p_arguments -> 'hold_days_limit', 0, false),
      'hold_count_limit', private.json_integer(p_arguments -> 'hold_count_limit', 0, false),
      'class_type_ids', (select pg_catalog.jsonb_agg(x::text order by x) from pg_catalog.unnest(v_ids) x));
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                  or numeric_value_out_of_range then
    raise exception 'command_arguments: UUID·시각·날짜·정수 형식' using errcode = 'GA002';
  end;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 4. 19~21 의 C 찾기 command_center 다시 정의(V5 5절, 같은 서명·소유 gym_actor_check). 19 는 주체 본인 active M 의 P,
--    20·21 은 그 P 의 H. 없거나 남의 것이면 NULL(호출자가 GA004). 22~25 는 V5 그대로.
-- -------------------------------------------------------------------------------------
set role gym_actor_check;
create or replace function private.command_center(p_operation text, p_arguments jsonb) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  if p_operation in ('book_class', 'join_waitlist') then
    select l.center_id into v from app.classes l where l.id = (p_arguments ->> 'class_id')::uuid;
  elsif p_operation in ('cancel_booking', 'cancel_wait') then
    select b.center_id into v from app.bookings b where b.id = (p_arguments ->> 'booking_id')::uuid;
  elsif p_operation = 'create_hold' then
    select p.center_id into v from app.passes p where p.id = (p_arguments ->> 'pass_id')::uuid;
  elsif p_operation in ('cancel_hold', 'end_hold') then
    select h.center_id into v from app.pass_holds h where h.id = (p_arguments ->> 'hold_id')::uuid;
  end if;
  return v;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 5. pass_changed 대표 알림 core.notify_pass_changed(C, N, 19 항목, P, 본문)(소유 gym_notify, SECURITY DEFINER.
--    04 21 pass_changed 행, 07 7장 "46~49 는 처리 거래당 대표 pass_changed 한 건"). 사건 키 = pass_changed:19 항목 id.
--    같은 키가 있으면 기존 id. 원인 항목이 그 C·P 의 adjust·change_end·revoke·hold_cancel 이 아니거나 P 의 M 이 수신자 N 의
--    것이 아니면 불변식 오류(22023), M 이 active 가 아니면 만들지 않고 NULL(해제 중 일반 알림 없음).
--    본문은 실행 함수가 이번 거래의 변경을 요약해 넘긴다(확정 문구 없음, 임시 문구).
-- -------------------------------------------------------------------------------------
set role gym_notify;
create function core.notify_pass_changed(p_center_id uuid, p_member_id uuid, p_entry_id uuid, p_pass_id uuid,
                                         p_body text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_kind text;
  v_cm uuid;
begin
  if p_center_id is null or p_member_id is null or p_entry_id is null or p_pass_id is null or p_body is null
     or pg_catalog.length(pg_catalog.btrim(p_body)) = 0 then
    raise exception 'notify_pass_changed: 인자 오류' using errcode = '22023';
  end if;
  v_key := 'pass_changed:' || p_entry_id::text;
  select n.id into v_id from app.notifications n where n.member_id = p_member_id and n.event_key = v_key;
  if found then
    return v_id;
  end if;
  select g.kind into v_kind from app.pass_ledger g
   where g.center_id = p_center_id and g.id = p_entry_id and g.pass_id = p_pass_id;
  if v_kind is null or v_kind not in ('adjust', 'change_end', 'revoke', 'hold_cancel') then
    raise exception 'notify_pass_changed: 원인(19 변경 항목)이 없음' using errcode = '22023';
  end if;
  select ps.center_member_id into v_cm from app.passes ps where ps.center_id = p_center_id and ps.id = p_pass_id;
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = v_cm and cm.member_id = p_member_id) then
    raise exception 'notify_pass_changed: 원인의 센터 회원이 수신자와 다름' using errcode = '22023';
  end if;
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = v_cm and cm.status = 'active') then
    return null;
  end if;
  insert into app.notifications (member_id, center_id, kind, event_key, title, body, pass_id)
  values (p_member_id, p_center_id, 'pass_changed', v_key, '수강권 변경', p_body, p_pass_id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function core.notify_pass_changed(uuid, uuid, uuid, uuid, text) from public;
grant execute on function core.notify_pass_changed(uuid, uuid, uuid, uuid, text) to gym_command_exec;
reset role;

-- -------------------------------------------------------------------------------------
-- 6. 실행 통로 업무 함수(core.*, 소유 gym_command_exec, SECURITY INVOKER — run_command 안에서만 실행된다)
-- -------------------------------------------------------------------------------------
set role gym_command_exec;

-- 6-1. 업무 거절 코드 → SQLSTATE(V5 8-1 다시 정의). GA022 HOLD_CONFLICT, GA023 HOLD_LIMIT_EXCEEDED 를 더한다.
create or replace function core.reject(p_code text) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_state text := case p_code
    when 'ACCESS_DENIED' then 'GA004' when 'STATE_CHANGED' then 'GA005'
    when 'NOT_OPEN' then 'GA009' when 'BOOKING_CLOSED' then 'GA010' when 'CLASS_FULL' then 'GA011'
    when 'WAITLIST_CLOSED' then 'GA012' when 'TIME_CONFLICT' then 'GA013' when 'PASS_REVOKED' then 'GA014'
    when 'PASS_TYPE_MISMATCH' then 'GA015' when 'PASS_EXPIRED' then 'GA016' when 'PASS_OUT_OF_PERIOD' then 'GA017'
    when 'PASS_ON_HOLD' then 'GA018' when 'PASS_EXHAUSTED' then 'GA019' when 'CANCEL_CLOSED' then 'GA020'
    when 'CANCEL_LIMIT_EXCEEDED' then 'GA021' when 'HOLD_CONFLICT' then 'GA022'
    when 'HOLD_LIMIT_EXCEEDED' then 'GA023' end;
begin
  if v_state is null then
    raise exception 'reject: 알 수 없는 거절 코드 %', p_code;
  end if;
  raise exception 'business rejection %', p_code using errcode = v_state;
end $$;

-- 6-2. 원장 반영 일반형(05 7장 apply_ledger(P,kind,B?,H?,reason_code,note?,변경 전후 14 행 쌍)). V5 의 네 종류에
--      adjust·hold·hold_cancel·hold_end·change_end·revoke 를 더한다. 현재 14 가 이전 행과 같고 바꾸지 않는 열이 같은지
--      본 뒤 실제 차이가 종류의 델타 형식과 맞을 때만 14 와 19 를 함께 쓰고, 발급부터의 델타 합을 14 현재 값과 대조한다.
--      종료일은 hold(+h), 회원·관리자의 hold_cancel·hold_end(−복구 일수), change_end(임의)만 바꾼다. 회수·단축의 system
--      홀딩 정리는 전후 종료일이 같다(05 7장 4). revoked_at 은 revoke 만 비어 있던 값을 채운다.
create function core.apply_ledger(p_actor_kind text, p_admin_id uuid, p_kind text, p_booking_id uuid, p_hold_id uuid,
                                  p_reason_code text, p_note text, p_before app.passes, p_after app.passes)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  c app.passes;
  d_total integer;
  d_uses integer;
  d_cancels integer;
  d_days integer;
  d_holds integer;
  v_ok boolean;
  v_old date;
  v_new date;
  v_no bigint;
  v_id uuid;
  s record;
begin
  if p_actor_kind is null or p_actor_kind not in ('member', 'admin', 'system')
     or (p_actor_kind = 'admin') <> (p_admin_id is not null) or p_after.id is null or p_kind is null
     or p_kind not in ('issue', 'debit', 'refund', 'cancel_use', 'adjust', 'hold', 'hold_cancel', 'hold_end',
                       'change_end', 'revoke')
     or (p_kind in ('debit', 'refund', 'cancel_use')) <> (p_booking_id is not null)
     or (p_kind in ('hold', 'hold_cancel', 'hold_end')) <> (p_hold_id is not null)
     or (p_kind = 'adjust') <> (p_note is not null) then
    raise exception 'apply_ledger: 처리자·종류·원인 문맥 오류';
  end if;
  select * into c from app.passes x where x.id = p_after.id for no key update;
  if not found then
    raise exception 'apply_ledger: 대상 수강권 없음';
  end if;
  if p_kind = 'issue' then
    if p_before.id is not null or c.remaining_uses is distinct from c.total_uses
       or c.cancels_left is distinct from c.cancel_limit or c.hold_days_left <> c.hold_days_limit
       or c.holds_left <> c.hold_count_limit or c.revoked_at is not null then
      raise exception 'apply_ledger: 발급 행은 잔여 = 한도인 새 행이어야 함';
    end if;
    d_total := coalesce(c.total_uses, 0);
    d_uses := coalesce(c.remaining_uses, 0);
    d_cancels := coalesce(c.cancels_left, 0);
    d_days := c.hold_days_left;
    d_holds := c.holds_left;
    v_new := c.ends_on;
  else
    if p_before.id is distinct from c.id
       or (c.total_uses, c.remaining_uses, c.cancels_left, c.exhausted_on, c.ends_on, c.revoked_at, c.hold_days_left,
           c.holds_left)
          is distinct from (p_before.total_uses, p_before.remaining_uses, p_before.cancels_left, p_before.exhausted_on,
                            p_before.ends_on, p_before.revoked_at, p_before.hold_days_left, p_before.holds_left)
       or (p_after.center_id, p_after.center_member_id, p_after.kind, p_after.name, p_after.starts_on,
           p_after.cancel_limit, p_after.hold_days_limit, p_after.hold_count_limit)
          is distinct from (c.center_id, c.center_member_id, c.kind, c.name, c.starts_on, c.cancel_limit,
                            c.hold_days_limit, c.hold_count_limit) then
      raise exception 'apply_ledger: 현재 14 가 이전 행과 다르거나 바꾸지 않는 열이 다름';
    end if;
    d_total := coalesce(p_after.total_uses, 0) - coalesce(p_before.total_uses, 0);
    d_uses := coalesce(p_after.remaining_uses, 0) - coalesce(p_before.remaining_uses, 0);
    d_cancels := coalesce(p_after.cancels_left, 0) - coalesce(p_before.cancels_left, 0);
    d_days := p_after.hold_days_left - p_before.hold_days_left;
    d_holds := p_after.holds_left - p_before.holds_left;
    v_ok := case p_kind
      when 'debit' then c.kind = 'count' and d_total = 0 and d_uses = -1 and d_cancels = 0 and d_days = 0 and d_holds = 0
      when 'refund' then c.kind = 'count' and d_total = 0 and d_uses = 1 and d_cancels in (0, -1) and d_days = 0
                         and d_holds = 0
      when 'cancel_use' then c.kind = 'unlimited' and d_total = 0 and d_uses = 0 and d_cancels = -1 and d_days = 0
                             and d_holds = 0
      when 'adjust' then p_actor_kind = 'admin' and c.kind = 'count' and d_total = d_uses and d_total <> 0
                         and d_cancels = 0 and d_days = 0 and d_holds = 0
                         and pg_catalog.length(pg_catalog.btrim(p_note)) > 0
      when 'hold' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days < 0 and d_holds = -1
                       and p_after.ends_on = p_before.ends_on - d_days
      when 'hold_cancel' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days > 0 and d_holds = 1
                              and (p_after.ends_on = p_before.ends_on - d_days
                                   or (p_actor_kind = 'system' and p_after.ends_on = p_before.ends_on))
      when 'hold_end' then d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days >= 0 and d_holds = 0
                           and (p_after.ends_on = p_before.ends_on - d_days
                                or (p_actor_kind = 'system' and p_after.ends_on = p_before.ends_on))
      when 'change_end' then p_actor_kind = 'admin' and d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days = 0
                             and d_holds = 0
      else p_actor_kind = 'admin' and d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days = 0 and d_holds = 0
           and p_before.revoked_at is null and p_after.revoked_at is not null end
      and (p_kind in ('hold', 'hold_cancel', 'hold_end', 'change_end') or p_after.ends_on = p_before.ends_on)
      and (p_kind = 'revoke' or p_after.revoked_at is not distinct from p_before.revoked_at);
    if not coalesce(v_ok, false) then
      raise exception 'apply_ledger: % 의 실제 차이가 델타 형식과 맞지 않음', p_kind;
    end if;
    if p_kind in ('refund', 'cancel_use')
       and not exists (select 1 from app.pass_ledger g where g.pass_id = c.id and g.booking_id = p_booking_id
                                                          and g.kind = 'debit')
       and c.kind = 'count' then
      raise exception 'apply_ledger: 복구할 차감이 없음';
    end if;
    update app.passes x set total_uses = p_after.total_uses, remaining_uses = p_after.remaining_uses,
                            cancels_left = p_after.cancels_left, exhausted_on = p_after.exhausted_on,
                            ends_on = p_after.ends_on, revoked_at = p_after.revoked_at,
                            hold_days_left = p_after.hold_days_left, holds_left = p_after.holds_left
     where x.id = c.id;
    if not found then
      raise exception 'apply_ledger: 14 갱신 실패';
    end if;
    if p_kind in ('hold', 'hold_cancel', 'hold_end', 'change_end') then
      v_old := p_before.ends_on;
      v_new := p_after.ends_on;
    end if;
  end if;
  select coalesce(pg_catalog.max(g.entry_no), 0) + 1 into v_no from app.pass_ledger g where g.pass_id = c.id;
  insert into app.pass_ledger (center_id, pass_id, booking_id, hold_id, entry_no, kind, total_delta, uses_delta,
                               cancels_delta, hold_days_delta, holds_delta, old_end, new_end, actor_kind, admin_id,
                               reason_code, note)
  values (c.center_id, c.id, p_booking_id, p_hold_id, v_no, p_kind, d_total, d_uses, d_cancels, d_days, d_holds, v_old,
          v_new, p_actor_kind, p_admin_id, p_reason_code, p_note)
  returning id into v_id;
  select coalesce(pg_catalog.sum(g.total_delta), 0) t, coalesce(pg_catalog.sum(g.uses_delta), 0) u,
         coalesce(pg_catalog.sum(g.cancels_delta), 0) cn, coalesce(pg_catalog.sum(g.hold_days_delta), 0) hd,
         coalesce(pg_catalog.sum(g.holds_delta), 0) h
    into s from app.pass_ledger g where g.pass_id = c.id;
  select * into c from app.passes x where x.id = c.id;
  if (c.kind = 'count' and (s.t <> c.total_uses or s.u <> c.remaining_uses))
     or (c.kind = 'unlimited' and (s.t <> 0 or s.u <> 0))
     or (c.cancel_limit is not null and s.cn <> c.cancels_left) or (c.cancel_limit is null and s.cn <> 0)
     or s.hd <> c.hold_days_left or s.h <> c.holds_left then
    raise exception 'apply_ledger: 원장 합계와 14 현재 값이 다름';
  end if;
  return v_id;
end $$;

-- 6-3. V5 의 7인자 원장 반영은 일반형으로 넘긴다(같은 서명 다시 정의. 호출부 consume_pass·refund_member_cancel·issue_pass·
--      close_member_bookings 는 그대로).
create or replace function core.apply_ledger(p_actor_kind text, p_admin_id uuid, p_kind text, p_booking_id uuid,
                                             p_reason_code text, p_before app.passes, p_after app.passes)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('issue', 'debit', 'refund', 'cancel_use') then
    raise exception 'apply_ledger: 7인자 형은 issue·debit·refund·cancel_use 만';
  end if;
  return core.apply_ledger(p_actor_kind, p_admin_id, p_kind, p_booking_id, null, p_reason_code, null, p_before, p_after);
end $$;

-- 6-4. 관리자 사건(05 6장 사건 기록의 actor admin·note). V5 8-3 과 같은 대조로 18 을 쓰고 A·note 를 더한다.
create function core.record_booking_event(p_actor_kind text, p_admin_id uuid, p_booking_id uuid, p_event_kind text,
                                          p_before app.bookings, p_note text)
  returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  b app.bookings;
  v_no bigint;
begin
  select * into strict b from app.bookings x where x.id = p_booking_id;
  select coalesce(pg_catalog.max(e.event_no), 0) + 1 into v_no from app.booking_events e where e.booking_id = b.id;
  insert into app.booking_events (center_id, center_member_id, booking_id, event_no, event_kind, from_status, to_status,
                                  old_pass_id, new_pass_id, actor_kind, admin_id, reason_code, note)
  values (b.center_id, b.center_member_id, b.id, v_no, p_event_kind, p_before.status, b.status, p_before.pass_id,
          case when p_event_kind in ('create', 'promote') then b.pass_id end, p_actor_kind, p_admin_id,
          case when p_event_kind in ('cancel', 'expire') then b.close_reason end, p_note);
end $$;

-- 6-5. 예약 검사 다시 정의(V5 8-8, 같은 서명). admin 모드(50)를 더한다: 오픈·마감·정원 면제, 수업일이 권 기간 안이면 현재
--      만료는 묻지 않는다(05 6장 3 "지난 수업 대리는 현재 만료라도 당시 기간·과거 홀딩을 적용"). 회수는 예외가 없다.
create or replace function core.check_booking(p_center_id uuid, p_center_member_id uuid, p_class_id uuid, p_pass_id uuid,
                                              p_mode text, p_exclude uuid, p_now timestamptz)
  returns text
  language plpgsql stable security invoker set search_path = '' as $$
declare
  l app.classes;
  p app.passes;
  v_day date;
  v_today date := (p_now at time zone 'Asia/Seoul')::date;
  v_seats integer;
begin
  select * into l from app.classes x where x.id = p_class_id and x.center_id = p_center_id;
  if l.id is null then
    return 'ACCESS_DENIED';
  end if;
  select * into p from app.passes x
   where x.id = p_pass_id and x.center_id = p_center_id and x.center_member_id = p_center_member_id;
  if p.id is null or not exists (select 1 from app.center_members cm where cm.id = p_center_member_id
                                    and cm.center_id = p_center_id and cm.status = 'active') then
    return 'ACCESS_DENIED';
  end if;
  if not l.is_visible then
    return 'ACCESS_DENIED';
  end if;
  if l.cancelled_at is not null then
    return 'STATE_CHANGED';
  end if;
  if exists (select 1 from app.bookings b where b.center_member_id = p_center_member_id and b.class_id = p_class_id
                                            and b.id is distinct from p_exclude and b.status in ('confirmed', 'waiting')) then
    return 'STATE_CHANGED';
  end if;
  if exists (select 1 from app.bookings b join app.classes h on h.center_id = b.center_id and h.id = b.class_id
              where b.center_member_id = p_center_member_id and b.id is distinct from p_exclude
                and (b.status = 'confirmed' or (b.status = 'waiting' and p_now < h.cancel_closes_at))
                and h.starts_at < l.ends_at and l.starts_at < h.ends_at) then
    return 'TIME_CONFLICT';
  end if;
  v_day := (l.starts_at at time zone 'Asia/Seoul')::date;
  if p.revoked_at is not null then
    return 'PASS_REVOKED';
  end if;
  if not exists (select 1 from app.pass_class_types t where t.pass_id = p.id and t.class_type_id = l.class_type_id) then
    return 'PASS_TYPE_MISMATCH';
  end if;
  if p_mode = 'admin' then
    if v_day not between p.starts_on and p.ends_on then
      return case when p.ends_on < v_today then 'PASS_EXPIRED' else 'PASS_OUT_OF_PERIOD' end;
    end if;
  else
    if p.ends_on < v_today then
      return 'PASS_EXPIRED';
    end if;
    if v_day not between p.starts_on and p.ends_on then
      return 'PASS_OUT_OF_PERIOD';
    end if;
  end if;
  if exists (select 1 from app.pass_holds h where h.pass_id = p.id and h.cancelled_at is null
                                             and v_day between h.starts_on and h.effective_end) then
    return 'PASS_ON_HOLD';
  end if;
  if p.remaining_uses <= 0 then
    return 'PASS_EXHAUSTED';
  end if;
  if p_mode in ('automatic', 'admin') then
    return null;
  end if;
  if p_now < l.opens_at then
    return 'NOT_OPEN';
  end if;
  if p_now >= l.booking_closes_at then
    return 'BOOKING_CLOSED';
  end if;
  select pg_catalog.count(*)::integer into v_seats from app.bookings b
   where b.class_id = p_class_id and b.status = 'confirmed';
  if p_mode = 'member' and v_seats >= l.capacity then
    return 'CLASS_FULL';
  end if;
  if p_mode = 'wait' then
    if v_seats < l.capacity then
      return 'STATE_CHANGED';
    end if;
    if p_now >= l.cancel_closes_at
       or (select pg_catalog.count(*) from app.bookings b where b.class_id = p_class_id and b.status = 'waiting')
          >= l.wait_capacity then
      return 'WAITLIST_CLOSED';
    end if;
  end if;
  return null;
end $$;

-- 6-6. 권 변경의 예약 일괄 정리(05 6장 "일괄 정리와 승격"의 46·47·49 분기). 대상은 P 의 시작 전(starts_at > t) 확정·대기 중
--      p_after_day 가 NULL 이면 전부(46), 아니면 수업일(한국) > p_after_day(47 단축·49). 대기 전부를 expired/원인·wait_ended 로
--      먼저 끝내고, 확정을 cancelled/원인·원래 P 복구(system, 한도 사용 없음)·booking_cancelled 로 취소한 뒤, 자리가 난 회차를
--      (starts_at,id) 순으로 승격한다. 결과는 끝낸 대기·취소한 확정의 B 와 복구 횟수, 정리 뒤 이 P 에 남은 유지 예약(수업 종료
--      전 확정)·유지 대기(시작 전 대기) 건수(07 7장 "종료 대기와 유지 예약을 구분").
create function core.close_pass_bookings(p_center_id uuid, p_pass_id uuid, p_after_day date, p_reason text,
                                         p_now timestamptz)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  b app.bookings;
  p app.passes;
  v app.passes;
  v_n uuid;
  v_class uuid;
  v_ended uuid[] := '{}';
  v_cancelled uuid[] := '{}';
  v_refunded integer := 0;
begin
  if p_center_id is null or p_pass_id is null or p_now is null or p_reason is null
     or p_reason not in ('revoke', 'shorten', 'hold_cancel') then
    raise exception 'close_pass_bookings: 인자 오류' using errcode = '22023';
  end if;
  for b in select bk.* from app.bookings bk join app.classes l on l.center_id = bk.center_id and l.id = bk.class_id
            where bk.center_id = p_center_id and bk.pass_id = p_pass_id and bk.status = 'waiting' and p_now < l.starts_at
              and (p_after_day is null or (l.starts_at at time zone 'Asia/Seoul')::date > p_after_day)
            order by l.starts_at, l.id loop
    update app.bookings x set status = 'expired', closed_at = p_now, close_reason = p_reason
     where x.id = b.id and x.status = 'waiting';
    if not found then
      raise exception 'close_pass_bookings: 대기 종료 실패';
    end if;
    perform core.record_booking_event('system', b.id, 'expire', b);
    select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
    if v_n is not null then
      perform core.notify(p_center_id, v_n, 'wait_ended', b.id, b.class_id, null);
    end if;
    v_ended := v_ended || b.id;
  end loop;
  for b in select bk.* from app.bookings bk join app.classes l on l.center_id = bk.center_id and l.id = bk.class_id
            where bk.center_id = p_center_id and bk.pass_id = p_pass_id and bk.status = 'confirmed' and p_now < l.starts_at
              and (p_after_day is null or (l.starts_at at time zone 'Asia/Seoul')::date > p_after_day)
            order by l.starts_at, l.id loop
    update app.bookings x set status = 'cancelled', closed_at = p_now, close_reason = p_reason
     where x.id = b.id and x.status = 'confirmed';
    if not found then
      raise exception 'close_pass_bookings: 확정 취소 실패';
    end if;
    perform core.record_booking_event('system', b.id, 'cancel', b);
    select * into strict p from app.passes x where x.id = b.pass_id for no key update;
    if p.kind = 'count' then
      v := p;
      v.remaining_uses := p.remaining_uses + 1;
      v.exhausted_on := null;
      perform core.apply_ledger('system', null, 'refund', b.id, p_reason, p, v);
      perform core.refresh_exhaustion(p.id, p_now);
      v_refunded := v_refunded + 1;
    end if;
    select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
    if v_n is not null then
      perform core.notify(p_center_id, v_n, 'booking_cancelled', b.id, b.class_id, null);
    end if;
    v_cancelled := v_cancelled || b.id;
  end loop;
  for v_class in select l.id from app.classes l
                  where l.center_id = p_center_id
                    and l.id in (select bk.class_id from app.bookings bk where bk.id = any (v_cancelled))
                  order by l.starts_at, l.id loop
    perform core.promote_waitlist(p_center_id, v_class, p_now);
  end loop;
  return pg_catalog.jsonb_build_object('cancelled', pg_catalog.to_jsonb(v_cancelled),
                                       'ended_waits', pg_catalog.to_jsonb(v_ended), 'refunded', v_refunded,
    'kept', (select pg_catalog.count(*) from app.bookings bk join app.classes l on l.center_id = bk.center_id
                                                                              and l.id = bk.class_id
              where bk.center_id = p_center_id and bk.pass_id = p_pass_id and bk.status = 'confirmed'
                and p_now < l.ends_at),
    'kept_waits', (select pg_catalog.count(*) from app.bookings bk join app.classes l on l.center_id = bk.center_id
                                                                                    and l.id = bk.class_id
                    where bk.center_id = p_center_id and bk.pass_id = p_pass_id and bk.status = 'waiting'
                      and p_now < l.starts_at));
end $$;

-- 6-7. 회수·단축의 홀딩 정리(05 7장 "홀딩·기간 계산" 4). system 이 미취소·미종료 홀딩 중 예정(시작 > D)은 전액 취소
--      (hold_cancel +h·+1), 진행 중(시작 ≤ D ≤ effective_end, 오늘 끝나는 건 포함)은 D 까지 조기 종료(hold_end +신청 종료−D·0)
--      한다. 원장의 전후 종료일은 같다. 결과는 처리한 홀딩별 원래·처리 후 구간과 복구량.
create function core.close_pass_holds(p_center_id uuid, p_pass_id uuid, p_reason text, p_now timestamptz)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  h record;
  p app.passes;
  v app.passes;
  v_days integer;
  v_out jsonb := '[]'::jsonb;
begin
  if p_reason is null or p_reason not in ('revoke', 'shorten') then
    raise exception 'close_pass_holds: 인자 오류' using errcode = '22023';
  end if;
  for h in select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at from app.pass_holds x
            where x.center_id = p_center_id and x.pass_id = p_pass_id and x.cancelled_at is null
              and x.ended_early_at is null and x.effective_end >= d
            order by x.starts_on, x.id loop
    select * into strict p from app.passes x where x.id = p_pass_id for no key update;
    v := p;
    if h.starts_on > d then
      v_days := h.requested_end - h.starts_on + 1;
      update app.pass_holds x set cancelled_at = p_now, ended_by = 'system' where x.id = h.id;
      v.hold_days_left := p.hold_days_left + v_days;
      v.holds_left := p.holds_left + 1;
      perform core.apply_ledger('system', null, 'hold_cancel', null, h.id, p_reason, null, p, v);
      v_out := v_out || pg_catalog.jsonb_build_object('hold_id', h.id, 'starts_on', h.starts_on,
                 'requested_end', h.requested_end, 'action', 'cancelled', 'days', v_days, 'holds', 1);
    else
      v_days := h.requested_end - d;
      update app.pass_holds x set effective_end = d, ended_early_at = p_now, ended_by = 'system' where x.id = h.id;
      v.hold_days_left := p.hold_days_left + v_days;
      perform core.apply_ledger('system', null, 'hold_end', null, h.id, p_reason, null, p, v);
      v_out := v_out || pg_catalog.jsonb_build_object('hold_id', h.id, 'starts_on', h.starts_on,
                 'requested_end', h.requested_end, 'effective_end', d, 'action', 'ended', 'days', v_days, 'holds', 0);
    end if;
  end loop;
  return v_out;
end $$;

-- 6-8. pass_changed 본문(07 7장 "46~49 는 … 해당 권 이름과 변경 내용", 홀딩 정리·예약 정리 요약). 임시 문구.
create function core.pass_change_body(p_name text, p_change text, p_holds jsonb, p_bookings jsonb) returns text
  language plpgsql immutable security invoker set search_path = '' as $$
declare
  v text := p_name || ': ' || p_change;
  e jsonb;
begin
  for e in select x from pg_catalog.jsonb_array_elements(coalesce(p_holds, '[]'::jsonb)) x loop
    v := v || ' / 홀딩 ' || (e ->> 'starts_on') || '~' || (e ->> 'requested_end')
         || case when e ->> 'action' = 'cancelled' then ' 취소'
                 else ' → ' || (e ->> 'starts_on') || '~' || (e ->> 'effective_end') || ' 단축' end
         || '(' || (e ->> 'days') || '일·' || (e ->> 'holds') || '회 복구)';
  end loop;
  if p_bookings is not null then
    v := v || ' / 예약 취소 ' || pg_catalog.jsonb_array_length(p_bookings -> 'cancelled') || '건(횟수 복구 '
         || (p_bookings ->> 'refunded') || '회), 대기 종료 ' || pg_catalog.jsonb_array_length(p_bookings -> 'ended_waits')
         || '건, 유지 예약 ' || (p_bookings ->> 'kept') || '건·유지 대기 ' || (p_bookings ->> 'kept_waits') || '건';
  end if;
  return v;
end $$;

-- 6-9. 권 변경 대표 알림(수신자 N 이 없거나 M 이 비활성이면 만들지 않는다).
create function core.send_pass_changed(p_center_id uuid, p_pass_id uuid, p_entry_id uuid, p_body text) returns void
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_n uuid;
begin
  select cm.member_id into v_n from app.passes p join app.center_members cm on cm.center_id = p.center_id
                                                                        and cm.id = p.center_member_id
   where p.center_id = p_center_id and p.id = p_pass_id;
  if v_n is not null then
    perform core.notify_pass_changed(p_center_id, v_n, p_entry_id, p_pass_id, p_body);
  end if;
end $$;

-- 6-10. 회원 홀딩 대상(19~21 공통): 회원 01 → 센터 05 잠금·주체 재검사·active M·마감 대기 정리(core.prepare_member) 뒤
--       P 를 잠그고 본인 M 의 권인지(GA004), 회수인지(PASS_REVOKED) 본다.
create function core.member_pass(p_center_id uuid, p_member_id uuid, p_pass_id uuid, p_now timestamptz)
  returns app.passes
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_cm uuid;
  p app.passes;
begin
  v_cm := core.prepare_member(p_center_id, p_member_id, p_now);
  select * into p from app.passes x where x.id = p_pass_id and x.center_id = p_center_id for no key update;
  if p.id is null or p.center_member_id <> v_cm then
    raise exception 'member_pass: 본인 권 아님' using errcode = 'GA004';
  end if;
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  return p;
end $$;

-- 6-11. 회원·관리자 홀딩 변경의 남은 예약 검사: P 의 확정·대기 중 수업일(한국)이 새 종료일 뒤인 것이 있는지.
create function core.bookings_after(p_pass_id uuid, p_day date) returns boolean
  language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from app.bookings b join app.classes l on l.center_id = b.center_id and l.id = b.class_id
                  where b.pass_id = p_pass_id and b.status in ('confirmed', 'waiting')
                    and (l.starts_at at time zone 'Asia/Seoul')::date > p_day)
$$;

-- 6-12. 19 create_hold(P,startsOn,requestedEnd) → H(05 7장, 07 5장 "권과 홀딩").
create function core.create_hold(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  p app.passes;
  v app.passes;
  v_start date := (p_arguments ->> 'starts_on')::date;
  v_end date := (p_arguments ->> 'requested_end')::date;
  v_days integer;
  v_h uuid;
begin
  p := core.member_pass(p_center_id, p_member_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if v_start < greatest(d, p.starts_on) or v_end < v_start or v_end > p.ends_on then
    raise exception 'create_hold: 신청 기간' using errcode = 'GA002';
  end if;
  v_days := v_end - v_start + 1;
  if v_days > date '9999-12-31' - p.ends_on then
    raise exception 'create_hold: 연장 후 종료일 상한 초과' using errcode = 'GA002';
  end if;
  if p.hold_days_left < v_days or p.holds_left < 1 then
    perform core.reject('HOLD_LIMIT_EXCEEDED');
  end if;
  if exists (select 1 from app.pass_holds h where h.pass_id = p.id and h.cancelled_at is null and h.effective_end >= d)
     or exists (select 1 from app.bookings b join app.classes l on l.center_id = b.center_id and l.id = b.class_id
                 where b.pass_id = p.id and b.status in ('confirmed', 'waiting')
                   and (l.starts_at at time zone 'Asia/Seoul')::date between v_start and v_end) then
    perform core.reject('HOLD_CONFLICT');
  end if;
  insert into app.pass_holds (center_id, pass_id, starts_on, requested_end, effective_end)
  values (p_center_id, p.id, v_start, v_end, v_end)
  returning id into v_h;
  v := p;
  v.hold_days_left := p.hold_days_left - v_days;
  v.holds_left := p.holds_left - 1;
  v.ends_on := p.ends_on + v_days;
  perform core.apply_ledger('member', null, 'hold', null, v_h, 'hold', null, p, v);
  return v_h;
end $$;

-- 6-13. 20 cancel_hold(H) → H, 21 end_hold(H) → H(05 7장 "홀딩·기간 계산" 3). 본인 권의 H 가 아니면 GA004, 회수는
--       PASS_REVOKED, 이미 취소·종료이거나 시점이 맞지 않으면 STATE_CHANGED, 새 종료일 밖 확정·대기가 남으면 HOLD_CONFLICT.
create function core.change_own_hold(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb,
                                     p_end boolean)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  h record;
  p app.passes;
  v app.passes;
  v_days integer;
begin
  select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at into h
    from app.pass_holds x where x.id = (p_arguments ->> 'hold_id')::uuid and x.center_id = p_center_id;
  if h.id is null then
    raise exception 'change_own_hold: 대상 없음' using errcode = 'GA004';
  end if;
  p := core.member_pass(p_center_id, p_member_id, h.pass_id, p_now);
  -- 잠금 뒤 다시 읽는다(16 은 센터 잠금 아래에서만 바뀐다. FOR UPDATE 는 UPDATE 정책까지 적용돼 끝난 행이 숨으므로 쓰지 않음)
  select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at into strict h
    from app.pass_holds x where x.id = h.id;
  if h.cancelled_at is not null or h.ended_early_at is not null
     or (not p_end and d >= h.starts_on) or (p_end and (d < h.starts_on or d > h.effective_end)) then
    raise exception 'change_own_hold: 상태 변화' using errcode = 'GA005';
  end if;
  v := p;
  if p_end then
    v_days := h.requested_end - d;
    update app.pass_holds x set effective_end = d, ended_early_at = p_now, ended_by = 'member' where x.id = h.id;
  else
    v_days := h.requested_end - h.starts_on + 1;
    update app.pass_holds x set cancelled_at = p_now, ended_by = 'member' where x.id = h.id;
    v.holds_left := p.holds_left + 1;
  end if;
  v.hold_days_left := p.hold_days_left + v_days;
  v.ends_on := p.ends_on - v_days;
  if core.bookings_after(p.id, v.ends_on) then
    perform core.reject('HOLD_CONFLICT');
  end if;
  perform core.apply_ledger('member', null, case when p_end then 'hold_end' else 'hold_cancel' end, null, h.id,
                            case when p_end then 'hold_end' else 'hold_cancel' end, null, p, v);
  return h.id;
end $$;

-- 6-14. 관리자 권 대상: 센터 05 잠금·주체 재검사·마감 대기 정리(core.prepare_admin) 뒤 같은 C 의 P 를 잠근다(아니면 GA004).
create function core.admin_pass(p_center_id uuid, p_admin_id uuid, p_pass_id uuid, p_now timestamptz)
  returns app.passes
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  p app.passes;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select * into p from app.passes x where x.id = p_pass_id and x.center_id = p_center_id for no key update;
  if p.id is null then
    raise exception 'admin_pass: 다른 센터 또는 없는 권' using errcode = 'GA004';
  end if;
  return p;
end $$;

-- 6-15. 46 revoke_pass(P) → P(05 7장, 07 7장 46 행과 아래 문단).
create function core.revoke_pass(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  p app.passes;
  v app.passes;
  v_entry uuid;
  v_holds jsonb;
  v_bookings jsonb;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    raise exception 'revoke_pass: 이미 회수' using errcode = 'GA005';
  end if;
  v := p;
  v.revoked_at := p_now;
  v_entry := core.apply_ledger('admin', p_admin_id, 'revoke', null, null, 'revoke', null, p, v);
  v_holds := core.close_pass_holds(p_center_id, p.id, 'revoke', p_now);
  v_bookings := core.close_pass_bookings(p_center_id, p.id, null, 'revoke', p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_change_body(p.name, '회수됨(사용 중 → 회수)', v_holds, v_bookings));
  return p.id;
end $$;

-- 6-16. 47 change_pass_end(P,endsOn) → P(05 7장, 07 7장 47 행). 회수권은 PASS_REVOKED(사용자 결정 2026-12-21).
create function core.change_pass_end(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  p app.passes;
  v app.passes;
  v_new date := (p_arguments ->> 'ends_on')::date;
  v_old date;
  v_entry uuid;
  v_holds jsonb := '[]'::jsonb;
  v_bookings jsonb;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  v_old := p.ends_on;
  if v_new < p.starts_on or (v_new < v_old and v_new < d) then
    raise exception 'change_pass_end: 종료일' using errcode = 'GA002';
  end if;
  if v_new < v_old then
    v_holds := core.close_pass_holds(p_center_id, p.id, 'shorten', p_now);
    select * into strict p from app.passes x where x.id = p.id for no key update;
  end if;
  v := p;
  v.ends_on := v_new;
  v_entry := core.apply_ledger('admin', p_admin_id, 'change_end', null, null, 'change_end', null, p, v);
  if v_new < v_old then
    v_bookings := core.close_pass_bookings(p_center_id, p.id, v_new, 'shorten', p_now);
  end if;
  -- 같은 날짜는 효과가 없으므로 change_end 만 남기고 pass_changed 를 보내지 않는다(작업자 결정, 05 7장)
  if v_new <> v_old then
    perform core.send_pass_changed(p_center_id, p.id, v_entry,
      core.pass_change_body(p.name, '종료일 ' || v_old::text || ' → ' || v_new::text, v_holds, v_bookings));
  end if;
  return p.id;
end $$;

-- 6-17. 48 adjust_uses(P,delta,note) → P(05 7장, 07 7장 48 행). 횟수권만, 결과 잔여 ≥ 0. 회수권은 PASS_REVOKED.
create function core.adjust_uses(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  p app.passes;
  v app.passes;
  v_delta integer := (p_arguments ->> 'delta')::integer;
  v_entry uuid;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  if p.kind <> 'count' or p.remaining_uses::bigint + v_delta < 0 or p.total_uses::bigint + v_delta > 2147483647 then
    raise exception 'adjust_uses: 횟수권 아님 또는 결과 잔여' using errcode = 'GA002';
  end if;
  v := p;
  v.total_uses := p.total_uses + v_delta;
  v.remaining_uses := p.remaining_uses + v_delta;
  if v.remaining_uses > 0 then
    v.exhausted_on := null;
  end if;
  v_entry := core.apply_ledger('admin', p_admin_id, 'adjust', null, null, 'adjust', p_arguments ->> 'note', p, v);
  perform core.refresh_exhaustion(p.id, p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_change_body(p.name, '전체 ' || p.total_uses || '회 → ' || v.total_uses || '회, 잔여 '
                                  || p.remaining_uses || '회 → ' || v.remaining_uses || '회', null, null));
  return p.id;
end $$;

-- 6-18. 49 admin_cancel_hold(H) → H(05 7장, 07 7장 49 행). 같은 C 의 H 가 아니면 GA004, 취소·종료·끝난 건과 회수권의 건은
--       STATE_CHANGED(사용자 결정 2026-12-21).
create function core.admin_cancel_hold(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  h record;
  p app.passes;
  v app.passes;
  v_days integer;
  v_entry uuid;
  v_bookings jsonb;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at into h
    from app.pass_holds x where x.id = (p_arguments ->> 'hold_id')::uuid and x.center_id = p_center_id;
  if h.id is null then
    raise exception 'admin_cancel_hold: 다른 센터 또는 없는 홀딩' using errcode = 'GA004';
  end if;
  select * into strict p from app.passes x where x.id = h.pass_id for no key update;
  select x.id, x.center_id, x.pass_id, x.starts_on, x.requested_end, x.effective_end, x.cancelled_at, x.ended_early_at into strict h
    from app.pass_holds x where x.id = h.id;
  if p.revoked_at is not null or h.cancelled_at is not null or h.ended_early_at is not null or h.effective_end < d then
    raise exception 'admin_cancel_hold: 상태 변화' using errcode = 'GA005';
  end if;
  v_days := h.requested_end - h.starts_on + 1;
  update app.pass_holds x set cancelled_at = p_now, ended_by = 'admin', admin_id = p_admin_id where x.id = h.id;
  v := p;
  v.hold_days_left := p.hold_days_left + v_days;
  v.holds_left := p.holds_left + 1;
  v.ends_on := p.ends_on - v_days;
  v_entry := core.apply_ledger('admin', p_admin_id, 'hold_cancel', null, h.id, 'hold_cancel', null, p, v);
  v_bookings := core.close_pass_bookings(p_center_id, p.id, v.ends_on, 'hold_cancel', p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_change_body(p.name, '홀딩 ' || h.starts_on::text || '~' || h.requested_end::text || ' 취소, 종료일 '
                                  || p.ends_on::text || ' → ' || v.ends_on::text || ', ' || v_days || '일·1회 복구',
                          null, v_bookings));
  return h.id;
end $$;

-- 6-19. 50 admin_book(M,L,P) → B(05 6장 admin_book 행, 07 7장 50 행). 유효 대기가 있으면 같은 B 를 확정(P 교체 가능),
--       없으면 새 B. confirmed/admin·confirmed_at=t·차감(admin)·booked 한 건.
create function core.admin_book(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_l uuid := (p_arguments ->> 'class_id')::uuid;
  v_p uuid := (p_arguments ->> 'pass_id')::uuid;
  v_n uuid;
  w app.bookings;
  v_code text;
  v_b uuid;
  p app.passes;
  v app.passes;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select cm.member_id into v_n from app.center_members cm
   where cm.center_id = p_center_id and cm.id = v_m and cm.status = 'active';
  if v_n is null then
    raise exception 'admin_book: 다른 센터·비활성 회원' using errcode = 'GA004';
  end if;
  select * into w from app.bookings x
   where x.center_id = p_center_id and x.center_member_id = v_m and x.class_id = v_l and x.status = 'waiting';
  v_code := core.check_booking(p_center_id, v_m, v_l, v_p, 'admin', w.id, p_now);
  if v_code is not null then
    perform core.reject(v_code);
  end if;
  if w.id is not null then
    update app.bookings x set status = 'confirmed', confirmed_at = p_now, confirmed_via = 'admin', pass_id = v_p
     where x.id = w.id and x.status = 'waiting';
    if not found then
      raise exception 'admin_book: 대기 확정 실패';
    end if;
    perform core.record_booking_event('admin', p_admin_id, w.id, 'promote', w, null);
    v_b := w.id;
  else
    insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via)
    values (p_center_id, v_m, v_l, v_p, 'confirmed', p_now, 'admin')
    returning id into v_b;
    perform core.record_booking_event('admin', p_admin_id, v_b, 'create', null, null);
  end if;
  select * into strict p from app.passes x where x.id = v_p for no key update;
  if p.kind = 'count' then
    v := p;
    v.remaining_uses := p.remaining_uses - 1;
    perform core.apply_ledger('admin', p_admin_id, 'debit', v_b, 'debit', p, v);
    perform core.refresh_exhaustion(p.id, p_now);
  end if;
  perform core.notify(p_center_id, v_n, 'booked', v_b, v_l, null);
  return v_b;
end $$;

-- 6-20. 51 admin_cancel_booking(B,note?) → B, 52 admin_cancel_wait(B) → B(05 6장, 07 7장 51·52 행).
--       같은 C 의 B 가 아니면 GA004, 상태가 다르면 GA005. 51 은 수업 종료(t ≥ ends_at)부터 사유 필수(GA002), 마감·해제
--       뒤에도 cancelled/admin_cancel·18 note·한도 사용 없는 원래 P 복구(admin)·booking_cancelled·승격.
--       52 는 cancelled/admin_cancel·wait_ended.
create function core.admin_cancel(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb,
                                  p_target text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  b app.bookings;
  v_end timestamptz;
  v_note text := p_arguments ->> 'note';
  v_n uuid;
  p app.passes;
  v app.passes;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select * into b from app.bookings x
   where x.id = (p_arguments ->> 'booking_id')::uuid and x.center_id = p_center_id;
  if b.id is null then
    raise exception 'admin_cancel: 다른 센터 또는 없는 예약' using errcode = 'GA004';
  end if;
  if b.status <> p_target then
    raise exception 'admin_cancel: 상태 변화' using errcode = 'GA005';
  end if;
  if p_target = 'confirmed' then
    select l.ends_at into strict v_end from app.classes l where l.id = b.class_id;
    if p_now >= v_end and v_note is null then
      raise exception 'admin_cancel: 종료된 수업은 사유 필수' using errcode = 'GA002';
    end if;
  end if;
  update app.bookings x set status = 'cancelled', closed_at = p_now, close_reason = 'admin_cancel'
   where x.id = b.id and x.status = b.status;
  if not found then
    raise exception 'admin_cancel: 취소 실패';
  end if;
  perform core.record_booking_event('admin', p_admin_id, b.id, 'cancel', b, v_note);
  select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
  if p_target = 'confirmed' then
    select * into strict p from app.passes x where x.id = b.pass_id for no key update;
    if p.kind = 'count' then
      v := p;
      v.remaining_uses := p.remaining_uses + 1;
      v.exhausted_on := null;
      perform core.apply_ledger('admin', p_admin_id, 'refund', b.id, 'admin_cancel', p, v);
      perform core.refresh_exhaustion(p.id, p_now);
    end if;
    if v_n is not null then
      perform core.notify(p_center_id, v_n, 'booking_cancelled', b.id, b.class_id, null);
    end if;
    perform core.promote_waitlist(p_center_id, b.class_id, p_now);
  elsif v_n is not null then
    perform core.notify(p_center_id, v_n, 'wait_ended', b.id, b.class_id, null);
  end if;
  return b.id;
end $$;

revoke all on function core.apply_ledger(text, uuid, text, uuid, uuid, text, text, app.passes, app.passes),
  core.record_booking_event(text, uuid, uuid, text, app.bookings, text),
  core.close_pass_bookings(uuid, uuid, date, text, timestamptz), core.close_pass_holds(uuid, uuid, text, timestamptz),
  core.pass_change_body(text, text, jsonb, jsonb), core.send_pass_changed(uuid, uuid, uuid, text),
  core.member_pass(uuid, uuid, uuid, timestamptz), core.bookings_after(uuid, date),
  core.create_hold(uuid, uuid, timestamptz, jsonb), core.change_own_hold(uuid, uuid, timestamptz, jsonb, boolean),
  core.admin_pass(uuid, uuid, uuid, timestamptz), core.revoke_pass(uuid, uuid, timestamptz, jsonb),
  core.change_pass_end(uuid, uuid, timestamptz, jsonb), core.adjust_uses(uuid, uuid, timestamptz, jsonb),
  core.admin_cancel_hold(uuid, uuid, timestamptz, jsonb), core.admin_book(uuid, uuid, timestamptz, jsonb),
  core.admin_cancel(uuid, uuid, timestamptz, jsonb, text) from public;

-- -------------------------------------------------------------------------------------
-- 7. run_command(Q) 다시 정의(V8 5절, 같은 서명이라 CREATE OR REPLACE 로 소유자·EXECUTE 유지). 19~21·46~52 분기를 더한다.
-- -------------------------------------------------------------------------------------
create or replace function private.run_command(p_command_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
begin
  if p_command_id is null or v_handoff is null or v_handoff <> p_command_id::text then
    raise exception 'run_command: 접수 인계 없음' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('gym.command_handoff', '', true);
  select c.id, c.received_at, c.center_id, c.actor_kind, c.actor_id, c.auth_user_id, c.session_id, c.operation,
         c.request_id, c.arguments into q
    from private.pending_commands c where c.id = p_command_id;
  if q.id is null then
    raise exception 'run_command: 문맥 행 없음' using errcode = '42501';
  end if;
  perform core.recheck_actor(q.received_at, q.actor_kind, q.actor_id, q.center_id);
  v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', q.center_id::text) || q.arguments);
  perform private.lock_request_key(q.actor_kind, q.actor_id, q.operation, q.request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'run_command: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    delete from private.pending_commands c where c.id = q.id;
    return v_prev.result_ref;
  end if;
  if q.operation = 'request_join' then
    v_ref := core.request_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'pending');
  elsif q.operation = 'delete_rejected_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'rejected');
  elsif q.operation = 'approve_join' then
    v_ref := core.approve_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'book_class' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, false);
  elsif q.operation = 'join_waitlist' then
    v_ref := core.book_class(q.center_id, q.actor_id, q.received_at, q.arguments, true);
  elsif q.operation = 'cancel_booking' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'cancel_wait' then
    v_ref := core.cancel_own(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'create_hold' then
    v_ref := core.create_hold(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_hold' then
    v_ref := core.change_own_hold(q.center_id, q.actor_id, q.received_at, q.arguments, false);
  elsif q.operation = 'end_hold' then
    v_ref := core.change_own_hold(q.center_id, q.actor_id, q.received_at, q.arguments, true);
  elsif q.operation = 'create_class_type' then
    v_ref := core.create_class_type(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'revoke_pass' then
    v_ref := core.revoke_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_hold' then
    v_ref := core.admin_cancel_hold(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_book' then
    v_ref := core.admin_book(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_booking' then
    v_ref := core.admin_cancel(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'admin_cancel_wait' then
    v_ref := core.admin_cancel(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, q.actor_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  return v_ref;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 8. accept_command 다시 정의(V8 6절, 같은 서명). 19~21 은 22~25 처럼 C 없이 P·H 의 센터를 찾아 그 C 의 active 등록을
--    요구하고(06 3절 "등록 접수"), 46~52 는 경로 C 의 admin 이다(06 3절 "관리자 접수").
-- -------------------------------------------------------------------------------------
set role gym_command_accept;
create or replace function private.accept_command(p_now timestamptz, p_operation text, p_request_id uuid,
                                                  p_center_id uuid, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_args jsonb;
  v_center uuid := p_center_id;
  v_q uuid := pg_catalog.gen_random_uuid();
begin
  v_kind := case when p_operation in ('request_join', 'cancel_join', 'delete_rejected_join') then 'member'
                 when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'create_hold',
                                      'cancel_hold', 'end_hold') then 'registered'
                 when p_operation = 'disconnect_center' then 'registered_center'
                 when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                                      'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses',
                                      'admin_cancel_hold', 'admin_book', 'admin_cancel_booking', 'admin_cancel_wait')
                   then 'admin' end;
  if v_kind is null or p_now is null then
    raise exception 'accept_command: 동작 오류' using errcode = 'GA002';
  end if;
  if v_kind = 'registered' then
    perform 1 from private.check_actor(p_now, 'member', null);
    if p_request_id is null or p_center_id is not null then
      raise exception 'accept_command: R 누락 또는 C 지정' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_center := private.command_center(p_operation, v_args);
    if v_center is null then
      raise exception 'accept_command: 대상 없음' using errcode = 'GA004';
    end if;
    select * into a from private.check_actor(p_now, 'registered', v_center);
    v_kind := 'member';
  elsif v_kind = 'registered_center' then
    select * into a from private.check_actor(p_now, 'registered', p_center_id);
    if p_request_id is null then
      raise exception 'accept_command: R 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
    v_kind := 'member';
  else
    select * into a from private.check_actor(p_now, v_kind, p_center_id);
    if p_request_id is null or p_center_id is null then
      raise exception 'accept_command: R·C 누락' using errcode = 'GA002';
    end if;
    v_args := private.command_arguments(p_operation, p_arguments);
  end if;
  insert into private.pending_commands (id, received_at, center_id, actor_kind, actor_id, auth_user_id, session_id,
                                        operation, request_id, arguments)
  values (v_q, p_now, v_center, v_kind, coalesce(a.member_id, a.admin_id), a.account_id, a.session_id,
          p_operation, p_request_id, v_args);
  return v_q;
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 9. X8 get_command_result 다시 정의(V9 5절, 같은 서명·소유 gym_result_read). 19~21 은 22~25 와 같은 등록 범위, 46~52 는
--    관리자 범위. 결과 키: 19~21·49 hold_id, 46~48 pass_id, 50~52 booking_id.
-- -------------------------------------------------------------------------------------
set role gym_result_read;
create or replace function private.get_command_result(p_now timestamptz, p_actor_kind text, p_operation text, p_request_id uuid,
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
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'create_hold', 'cancel_hold',
                         'end_hold') then 'registered'
    when p_operation = 'disconnect_center' then 'disconnect'
    when p_operation in ('approve_join', 'reject_join', 'create_class_type', 'create_class', 'issue_pass',
                         'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses', 'admin_cancel_hold',
                         'admin_book', 'admin_cancel_booking', 'admin_cancel_wait') then 'admin'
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
      -- 19~25: 원 호출처럼 C 없이 L·B·P·H 의 센터를 찾고 그 센터의 현재 active 등록을 요구한다(사용자 결정 2026-12-21).
      --   command_center 는 주체 본인 active M 의 17·14·16 만 보므로 다른 회원의 B·P·H 와 없는 대상은 모두 GA004 다.
      if p_center_id is not null then
        raise exception 'get_command_result: 19~25 는 C 를 보내지 않음' using errcode = 'GA002';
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
    when p_operation in ('book_class', 'join_waitlist', 'cancel_booking', 'cancel_wait', 'admin_book',
                         'admin_cancel_booking', 'admin_cancel_wait') then 'booking_id'
    when p_operation in ('create_hold', 'cancel_hold', 'end_hold', 'admin_cancel_hold') then 'hold_id'
    when p_operation = 'create_class_type' then 'class_type_id'
    when p_operation = 'create_class' then 'class_id'
    when p_operation in ('issue_pass', 'revoke_pass', 'change_pass_end', 'adjust_uses') then 'pass_id'
    when p_operation = 'admin_disconnect' then 'center_member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

-- -------------------------------------------------------------------------------------
-- 10. 회수권 이름 전용 R private.past_pass_name(t,B)(소유 gym_past_pass, SECURITY DEFINER STABLE. 06 내부 함수 표,
--     14~16 행 "회수권 이름은 아래 별도 경로만"). 주체 본인 active M 의 confirmed B 이고 그 L 이 노출되며 이미 시작했고
--     그 P 가 회수된 경우에만 이름을 준다(나머지는 NULL). 표 정책도 같은 관계(본인 08 → 확정 17 → 그 13·회수 14)로 좁혔다.
-- -------------------------------------------------------------------------------------
set role gym_past_pass;
create function private.past_pass_name(p_now timestamptz, p_booking_id uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select p.name from app.bookings b
    join app.classes l on l.id = b.class_id
    join app.passes p on p.id = b.pass_id
   where b.id = p_booking_id and b.status = 'confirmed' and l.is_visible and l.starts_at <= p_now
     and p.revoked_at is not null
$$;
revoke all on function private.past_pass_name(timestamptz, uuid) from public;
grant execute on function private.past_pass_name(timestamptz, uuid) to gym_booking_read;
reset role;

-- -------------------------------------------------------------------------------------
-- 11. 회원 조회 다시 정의(소유 gym_booking_read, 같은 서명).
--     14 get_class_options(V5 11-5): 지난 확정의 회수권 이름(usedPassName)을 past_pass_name 으로 채운다(selectedPassId 는
--       06 14 행대로 미회수 P 만이라 그대로 NULL).
--     16 list_my_bookings(V5 11-6)·15 get_calendar(V9 3절): 범위 양끝이 07 1장 d 의 표현 범위(0001-01-01 ~ 9999-12-31)
--       밖이면 GA002(V9 경미 지적 9).
-- -------------------------------------------------------------------------------------
set role gym_booking_read;
create or replace function private.get_class_options(p_now timestamptz, p_class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_center uuid;
  l record;
  card jsonb;
  v_status text;
  v_selected uuid;
  v_used text;
  v_waiting_pass jsonb;
  v_block text;
  p record;
begin
  perform 1 from private.check_actor(p_now, 'member', null);
  if p_class_id is null then
    raise exception 'get_class_options: L 없음' using errcode = 'GA002';
  end if;
  select x.center_id into v_center from app.classes x where x.id = p_class_id and x.is_visible;
  if v_center is null then
    raise exception 'get_class_options: 대상 없음' using errcode = 'GA004';
  end if;
  select * into a from private.check_actor(p_now, 'registered', v_center);
  select x.booking_closes_at, x.cancel_closes_at into l from app.classes x where x.id = p_class_id;
  card := private.class_card(p_now, a.center_member_id, p_class_id);
  v_status := card #>> '{mine,status}';
  if v_status is null then
    select (e ->> 'pass_id')::uuid into v_selected
      from pg_catalog.jsonb_array_elements(card -> 'choices') with ordinality c(e, i)
     where (e ->> 'eligible')::boolean order by i limit 1;
  else
    select s.id, s.name, s.kind, s.remaining_uses, s.cancel_limit, s.cancels_left into p
      from app.bookings b join app.passes s on s.id = b.pass_id where b.id = (card #>> '{mine,booking_id}')::uuid;
    v_selected := p.id;
    v_used := p.name;
    if p.id is null and v_status = 'confirmed' then
      -- 회수권은 이 소유자가 읽지 못한다(미회수 14 만). 지난 확정이면 이름만 전용 R 로 읽는다(06 14~16 행).
      v_used := private.past_pass_name(p_now, (card #>> '{mine,booking_id}')::uuid);
    end if;
    if v_status = 'waiting' and p.id is not null then
      v_waiting_pass := pg_catalog.jsonb_build_object('kind', p.kind, 'remaining_uses', p.remaining_uses,
        'cancel_limit', p.cancel_limit, 'cancels_left', p.cancels_left,
        'after_booking', case when p.remaining_uses > 0 then p.remaining_uses - 1 end);
    elsif v_status = 'confirmed' then
      v_block := case when p_now >= l.cancel_closes_at then 'CANCEL_CLOSED'
                      when p.cancels_left = 0 then 'CANCEL_LIMIT_EXCEEDED' end;
    end if;
  end if;
  return card || pg_catalog.jsonb_build_object(
    'as_of', private.utc_text(p_now), 'booking_closed', p_now >= l.booking_closes_at,
    'cancel_closed', p_now >= l.cancel_closes_at, 'selected_pass_id', v_selected, 'used_pass_name', v_used,
    'waiting_pass', v_waiting_pass, 'cancel_block', v_block, 'can_rebook', p_now < l.booking_closes_at);
end $$;

create or replace function private.list_my_bookings(p_now timestamptz, p_center_id uuid, p_from date, p_until date) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  if p_from is null or p_until is null or p_from >= p_until or p_from < date '0001-01-01'
     or p_until > date '9999-12-31' then
    raise exception 'list_my_bookings: 범위' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'booking_id', b.id, 'class_id', x.id, 'title', x.title, 'starts_at', private.utc_text(x.starts_at),
           'ends_at', private.utc_text(x.ends_at), 'status', b.status, 'attendance', b.attendance,
           'period', case when p_now < x.starts_at then 'upcoming' else 'past' end) order by x.starts_at, x.id), '[]'::jsonb)
    into v
    from app.bookings b join app.classes x on x.id = b.class_id
   where b.center_member_id = a.center_member_id
     and (b.status = 'confirmed' or (b.status = 'waiting' and p_now < x.cancel_closes_at))
     and x.starts_at >= (p_from::timestamp at time zone 'Asia/Seoul')
     and x.starts_at < (p_until::timestamp at time zone 'Asia/Seoul');
  return v;
end $$;

create or replace function private.get_calendar(p_now timestamptz, p_center_id uuid, p_from date, p_until date) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v jsonb;
begin
  select * into a from private.check_actor(p_now, 'registered', p_center_id);
  if p_from is null or p_until is null or p_from >= p_until or p_from < date '0001-01-01'
     or p_until > date '9999-12-31' then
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
reset role;

-- private·core CREATE 임시 부여 회수
set role gym_deploy;
revoke create on schema private from gym_actor_check, gym_command_accept, gym_command_exec, gym_booking_read,
  gym_result_read, gym_past_pass;
revoke create on schema core from gym_notify, gym_command_exec;
reset role;

-- [SET 끄기] 같은 거래 안에서 평소 상태(INHERIT FALSE·SET FALSE)로 되돌린다.
do $$
begin
  execute format('grant gym_deploy, gym_actor_check, gym_notify, gym_command_accept, gym_command_exec, gym_booking_read, '
                 'gym_result_read, gym_past_pass to %I with inherit false, set false', current_user);
end $$;
