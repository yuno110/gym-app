-- V29. 출석 입력·정정(53 set_attendance), 오늘 현황(Y8 get_today_summary), 승인 대기 건수(count_join_requests).
-- · 53은 attendance_write 코치, 최고 관리자, 센터를 고른 앱 관리자가 시작 정각부터 확정 예약에만 쓴다. 횟수·원장·예약 상태·알림은 그대로다.
-- · 앱 관리자는 읽은 출석 값(expected_attendance)을 늘 보내고, 이미 있는 값을 바꿀 때만 사유를 보낸다. 그때만 이력에 사유와 전후 값이 남는다.
-- · 두 조회는 숫자만 준다. 오늘 현황은 활성 직원 모두, 승인 대기 건수는 application_manage가 부르고 정지한 센터에서도 된다.
-- 이미 있던 함수는 V10·V21~V23·V27·V28의 본문에 새 동작 줄만 더했다.
do $$
declare
  a record;
begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  select * into a from pg_catalog.pg_roles where rolname='gym_dashboard';
  if not found then
    create role gym_dashboard nologin noinherit nobypassrls;
  elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
    raise exception 'gym_dashboard 역할 속성 불일치';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_dashboard to %I with inherit false, set true',current_user);
end $$;
set role gym_dashboard; alter default privileges revoke execute on functions from public; reset role;

-- 1. 이력과 실행 권한. 처리자·대상 센터 조건은 그대로 두고 동작 하나를 더한다.
set role gym_deploy;
grant usage on schema app, private to gym_dashboard;
grant create on schema private to gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_dashboard;
grant create on schema core to gym_command_exec;
grant execute on function private.utc_text(timestamptz) to gym_dashboard;
alter table private.center_actions drop constraint center_actions_change_check,
  add constraint center_actions_change_check check (case
    when operation in ('suspend_center','resume_center') then
      num_nonnulls(reason,before_value,after_value)=3 and reason ~ '[^[:space:]]'
      and jsonb_typeof(before_value)='object' and jsonb_typeof(after_value)='object'
      and before_value ?& array['center_status','status_version'] and after_value ?& array['center_status','status_version']
      and (before_value - array['center_status','status_version'])='{}'
      and (after_value - array['center_status','status_version'])='{}'
      and before_value->>'center_status'=case operation when 'suspend_center' then 'active' else 'suspended' end
      and after_value->>'center_status'=case operation when 'suspend_center' then 'suspended' else 'active' end
      and (after_value->>'status_version')::integer=(before_value->>'status_version')::integer+1
    when actor_kind='app_admin' and operation in ('admin_disconnect','revoke_pass','change_pass_end','adjust_uses',
        'admin_cancel_booking') then
      num_nonnulls(reason,before_value,after_value)=3 and reason ~ '[^[:space:]]'
      and jsonb_typeof(before_value)='object' and jsonb_typeof(after_value)='object'
      and case operation
        when 'admin_disconnect' then before_value ?& array['status'] and after_value ?& array['status']
          and (before_value - array['status'])='{}' and (after_value - array['status'])='{}'
        when 'revoke_pass' then before_value ?& array['revoked_at','remaining_uses']
          and after_value ?& array['revoked_at','remaining_uses']
          and (before_value - array['revoked_at','remaining_uses'])='{}'
          and (after_value - array['revoked_at','remaining_uses'])='{}'
        when 'change_pass_end' then before_value ?& array['ends_on'] and after_value ?& array['ends_on']
          and (before_value - array['ends_on'])='{}' and (after_value - array['ends_on'])='{}'
        when 'adjust_uses' then before_value ?& array['total_uses','remaining_uses']
          and after_value ?& array['total_uses','remaining_uses']
          and (before_value - array['total_uses','remaining_uses'])='{}'
          and (after_value - array['total_uses','remaining_uses'])='{}'
        else before_value ?& array['status','remaining_uses'] and after_value ?& array['status','remaining_uses']
          and (before_value - array['status','remaining_uses'])='{}'
          and (after_value - array['status','remaining_uses'])='{}' end
    -- 출석은 정정만 중요 변경이다. 첫 입력에는 셋 다 없다.
    when actor_kind='app_admin' and operation='set_attendance' and num_nonnulls(reason,before_value,after_value)>0 then
      num_nonnulls(reason,before_value,after_value)=3 and reason ~ '[^[:space:]]'
      and jsonb_typeof(before_value)='object' and jsonb_typeof(after_value)='object'
      and before_value in ('{"attendance":"present"}','{"attendance":"absent"}')
      and after_value in ('{"attendance":"present"}','{"attendance":"absent"}') and before_value<>after_value
    else num_nonnulls(reason,before_value,after_value)=0 end);
alter policy center_action_add on private.center_actions with check (
  (id,center_id,actor_kind,actor_account_id,actor_id,operation,occurred_at) in
  (select q.id,q.center_id,q.actor_kind,q.auth_user_id,q.actor_id,q.operation,q.received_at
     from private.pending_commands q where q.xmin=pg_current_xact_id()::xid
       and (q.auth_user_id,q.session_id)=(select user_id,session_id from private.request_actor())
       and center_actions.reason is not distinct from case when q.actor_kind='app_admin' then case
         when q.operation in ('admin_disconnect','revoke_pass','change_pass_end','set_attendance') then q.arguments->>'reason'
         when q.operation in ('adjust_uses','admin_cancel_booking') then q.arguments->>'note' end end));
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id))
  or (actor_kind='app_admin' and actor_id=(select r.qualification_id from private.app_business_reader() r)
    and operation in ('approve_join','reject_join','admin_disconnect','create_class_type','create_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance')));
grant update(attendance,checked_at,checked_by,app_action_id) on app.bookings to gym_command_exec;
grant insert(old_attendance,new_attendance) on app.booking_events to gym_command_exec;
alter policy booking_events_exec_admin_insert on app.booking_events
  with check (actor_kind='admin' and (center_id,admin_id) in (select q.center_id,q.actor_id from private.pending_commands q
    where q.actor_kind='admin' and q.operation in ('admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance')));
alter policy app_booking_event_add on app.booking_events
  with check (actor_kind='app_admin' and (center_id,app_action_id) in
    (select q.center_id,q.id from private.pending_commands q where q.actor_kind='app_admin'
      and q.operation in ('admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance')));

-- 2. 접수와 X8이 함께 쓰는 입력 정규화. 직원 입력에는 대조값과 사유 키가 없다.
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
    when 'set_attendance' then array['attendance', 'booking_id']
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
    elsif p_operation = 'set_attendance' then
      -- 53 set_attendance(B, present/absent)
      if pg_catalog.jsonb_typeof(p_arguments -> 'booking_id') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'attendance') <> 'string'
         or (p_arguments ->> 'attendance') not in ('present', 'absent') then
        raise exception 'set_attendance 인자' using errcode = 'GA002';
      end if;
      return pg_catalog.jsonb_build_object('booking_id', ((p_arguments ->> 'booking_id')::uuid)::text,
                                           'attendance', p_arguments ->> 'attendance');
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
create or replace function private.app_arguments(op text,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  k text:=case when op in ('admin_disconnect','revoke_pass','change_pass_end') then 'reason'
               when op in ('adjust_uses','admin_cancel_booking') then 'note' end;
  v text;
begin
  if op='set_attendance' then
    if jsonb_typeof(args) is distinct from 'object' or not args ? 'expected_attendance'
       or not (args->'expected_attendance'='null' or args->'expected_attendance' in ('"present"','"absent"'))
       or (args ? 'reason' and jsonb_typeof(args->'reason')<>'string') then
      raise exception '출석 대조값 또는 사유 형식' using errcode='GA002';
    end if;
    -- 사유가 필요한지, 비었는지는 잠근 뒤 상태가 맞을 때 core.set_attendance가 본다. 여기서는 양끝 공백만 지운다.
    if args ? 'reason' then
      begin
        v:=private.app_reason(args->'reason');
      exception when sqlstate 'GA002' then v:='';
      end;
    end if;
    return private.business_arguments(op,args - array['expected_attendance','reason'])
        || jsonb_build_object('expected_attendance',args->'expected_attendance')
        || case when v is null then '{}'::jsonb else jsonb_build_object('reason',v) end;
  end if;
  if k is null then return private.business_arguments(op,args); end if;
  if jsonb_typeof(args) is distinct from 'object' then
    raise exception '앱 관리자 사유 필요' using errcode='GA002';
  end if;
  v:=private.app_reason(args->k);
  if k='reason' then
    return private.business_arguments(op,args - 'reason') || jsonb_build_object('reason',v);
  end if;
  if op='admin_cancel_booking' and not args ?& array['cancel_review','warning_confirmed'] then
    raise exception '앱 관리자는 대조 후 취소 가능' using errcode='GA002';
  end if;
  return private.business_arguments(op,args || jsonb_build_object('note',v));
end $$;

-- 3. Y9. 새 동작과 전후 값의 키를 함께 연다.
create or replace function private.activity_operations() returns table(operation text,target_type text)
  language sql immutable security invoker set search_path='' as $$
  values ('create_center','center'),('edit_center','center'),('suspend_center','center'),('resume_center','center'),
    ('issue_head','account'),('reset_head','account'),('issue_coach','account'),('replace_coach_permissions','account'),
    ('reset_coach','account'),('deactivate_coach','account'),('reactivate_coach','account'),
    ('approve_join','application'),('reject_join','application'),('admin_disconnect','member'),
    ('create_class_type','classType'),('create_class','class'),
    ('issue_pass','pass'),('revoke_pass','pass'),('change_pass_end','pass'),('adjust_uses','pass'),
    ('admin_cancel_hold','hold'),('admin_book','booking'),('admin_cancel_booking','booking'),('admin_cancel_wait','booking'),
    ('set_attendance','booking')
$$;
create or replace function private.activity_change(op text,stored jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  names constant jsonb:='{"status":"status","revoked_at":"revokedAt","remaining_uses":"remainingUses","ends_on":"endsOn",
    "total_uses":"totalUses","center_status":"centerStatus","status_version":"statusVersion","version":"version",
    "password_change_required":"passwordChangeRequired","permissions":"permissions","active":"active","attendance":"attendance"}';
  keys text[]:=case
    when op='admin_disconnect' then array['status']
    when op='set_attendance' then array['attendance']
    when op='revoke_pass' then array['revoked_at','remaining_uses']
    when op='change_pass_end' then array['ends_on']
    when op='adjust_uses' then array['total_uses','remaining_uses']
    when op='admin_cancel_booking' then array['status','remaining_uses']
    when op in ('suspend_center','resume_center') then array['center_status','status_version']
    when op in ('reset_head','reset_coach') then array['version','password_change_required']
    when op in ('replace_coach_permissions','reactivate_coach') then array['version','permissions']
    when op='deactivate_coach' then array['version','active'] end;
begin
  if keys is null or jsonb_typeof(stored) is distinct from 'object' or not stored ?& keys or stored-keys<>'{}'::jsonb then
    raise exception 'activity_change: 정하지 않은 전후 값' using errcode='22023';
  end if;
  return (select jsonb_object_agg(names->>k,stored->k) from unnest(keys) k);
end $$;
reset role;

-- 4. 처리자 판정.
set role gym_auth;
create or replace function private.business_access(t timestamptz,c uuid,op text) returns uuid
  language sql stable security definer set search_path='' as $$
  select a.id
    from private.request_actor() r
    join private.auth_sessions s on s.account_id=r.user_id and s.id=r.session_id
    join private.admin_memberships m on m.account_id=r.user_id and m.center_id=c and m.active
    join app.center_admins a on a.auth_user_id=m.account_id and a.center_id=c and a.revoked_at is null
   where not s.initial_only and private.admin_live(s,t)
     and not exists(select 1 from private.app_admins p where p.account_id=r.user_id)
     and case
       when op in ('list_join_requests','count_join_requests','list_link_candidates','get_approved_link','approve_join','reject_join')
         then m.role='head' or 'application_manage'=any(m.permissions)
       when op in ('get_center_member','query_center_members') then m.role='head' or 'member_read'=any(m.permissions)
       when op='get_member_passes' then m.role='head' or 'pass_read'=any(m.permissions)
       when op='get_class_roster' then m.role='head' or 'roster_read'=any(m.permissions)
       when op='list_center_classes' then m.role='head' or 'schedule_read'=any(m.permissions)
       when op='list_class_types' then m.role='head' or m.permissions && array['pass_read','pass_manage','class_manage']
       when op='get_today_summary' then true
       when op in ('create_class_type','create_class') then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='set_attendance' then m.role='head' or 'attendance_write'=any(m.permissions)
       when op='admin_cancel_booking' then m.role='head' or 'booking_manage'=any(m.permissions)
       when op in ('admin_disconnect','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_wait')
         then m.role='head'
       else false end
$$;
create or replace function private.app_business_actor(t timestamptz,c uuid,op text,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.staff_actor(t);
  if c is null or op is null or op not in ('list_join_requests','list_link_candidates','get_approved_link',
      'get_center_member','get_class_roster','list_class_types','query_center_members','list_center_classes',
      'get_today_summary','count_join_requests',
      'approve_join','reject_join','admin_disconnect','create_class_type','create_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select a.account_id,a.session_id,a.qualification_id into strict account_id,session_id,qualification_id
    from private.app_center_actor(t,c) a;
end $$;
grant execute on function private.reading_center(text),private.center_reader(timestamptz,uuid,text) to gym_dashboard;
reset role;

-- 5. 접수.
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
                                      'admin_cancel_hold', 'admin_book', 'admin_cancel_booking', 'admin_cancel_wait',
                                      'set_attendance')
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
  elsif v_kind='admin' then
    select u.kind,u.account_id,u.session_id,u.actor_id as admin_id,null::uuid as member_id into a
      from private.center_actor(p_now,p_center_id,p_operation,p_arguments) u;
    if p_request_id is null then raise exception '요청 키 누락' using errcode='GA002'; end if;
    v_kind:=a.kind;
    v_args:=case v_kind when 'app_admin' then private.app_arguments(p_operation,p_arguments)
                        else private.business_arguments(p_operation,p_arguments) end;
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

-- 6. 실행. 처리 순서는 다른 대리 업무와 같다: 센터 잠금 → 자격 재확인 → 직원이면 정지 확인 → 지난 대기 정리 → 상태 재판정.
set role gym_command_exec;
create or replace function core.record_booking_event(p_actor_kind text, p_admin_id uuid, p_booking_id uuid, p_event_kind text,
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
                                  old_pass_id, new_pass_id, old_attendance, new_attendance, actor_kind, admin_id, app_action_id,
                                  reason_code, note)
  values (b.center_id, b.center_member_id, b.id, v_no, p_event_kind, p_before.status, b.status, p_before.pass_id,
          case when p_event_kind in ('create', 'promote') then b.pass_id end,
          case when p_event_kind = 'attendance' then p_before.attendance end,
          case when p_event_kind = 'attendance' then b.attendance end, p_actor_kind, p_admin_id,
          case when p_actor_kind='app_admin' then core.app_action(b.center_id,p_admin_id) end,
          case when p_event_kind in ('cancel', 'expire') then b.close_reason end, p_note);
end $$;

create function core.set_attendance(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  v_new text := p_arguments ->> 'attendance';
  b app.bookings;
  l record;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select * into b from app.bookings x
   where x.id = (p_arguments ->> 'booking_id')::uuid and x.center_id = p_center_id;
  if b.id is null then
    raise exception 'set_attendance: 다른 센터 또는 없는 예약' using errcode = 'GA004';
  end if;
  select c.starts_at, c.cancelled_at into strict l from app.classes c where c.id = b.class_id;
  if b.status <> 'confirmed' or l.cancelled_at is not null or p_now < l.starts_at or b.attendance = v_new
     or (p_admin_id is null and p_arguments ->> 'expected_attendance' is distinct from b.attendance) then
    raise exception 'set_attendance: 상태 변화' using errcode = 'GA005';
  end if;
  -- 상태가 맞은 뒤에만 사유를 본다. 앱 관리자의 정정에는 있어야 하고 첫 입력에는 없어야 한다.
  if p_admin_id is null and (coalesce(p_arguments ->> 'reason', '') = '') <> (b.attendance is null)
     or b.attendance is null and p_arguments ? 'reason' then
    raise exception 'set_attendance: 사유' using errcode = 'GA002';
  end if;
  update app.bookings x set attendance = v_new, checked_at = p_now, checked_by = p_admin_id,
         app_action_id = core.app_action(p_center_id, p_admin_id)
   where x.id = b.id and x.status = 'confirmed';
  if not found then
    raise exception 'set_attendance: 저장 실패';
  end if;
  perform core.record_booking_event(v_kind, p_admin_id, b.id, 'attendance', b, null);
  if p_admin_id is null and b.attendance is not null then
    perform core.keep_change(jsonb_build_object('attendance', b.attendance), jsonb_build_object('attendance', v_new));
  end if;
  return b.id;
end $$;
revoke all on function core.set_attendance(uuid,uuid,timestamptz,jsonb) from public;

create or replace function private.run_command(p_command_id uuid, p_system boolean, out result_ref uuid, out processed integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
  v_admin_id uuid;
  v_change jsonb;
begin
  if p_command_id is null or v_handoff is null or v_handoff <> p_command_id::text then
    raise exception 'run_command: 접수 인계 없음' using errcode = '42501';
  end if;
  perform pg_catalog.set_config('gym.command_handoff', '', true);
  select c.id, c.received_at, c.center_id, c.actor_kind, c.actor_id, c.auth_user_id, c.session_id, c.operation,
         c.request_id, c.arguments into q
    from private.pending_commands c where c.id = p_command_id;
  if q.id is null or p_system is distinct from (q.actor_kind = 'system') then
    raise exception 'run_command: 문맥 행 없음' using errcode = '42501';
  end if;
  if p_system then
    perform core.lock_center(q.center_id);
    case q.operation
      when 'expire_waits' then processed := core.expire_waits(q.center_id, q.received_at);
      when 'remind_classes' then processed := core.remind_classes(q.center_id, q.received_at);
      when 'remind_passes' then processed := core.remind_passes(q.center_id, q.received_at);
      else raise exception '센터 작업 범위 밖' using errcode = 'GA004';
    end case;
    delete from private.pending_commands c where c.id = q.id;
    if not found then raise exception '시스템 문맥 정리 실패'; end if;
    return;
  end if;
  perform core.recheck_actor(q.received_at, q.actor_kind, q.actor_id, q.center_id);
  v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', q.center_id::text) || q.arguments);
  perform private.lock_request_key(q.actor_kind, q.actor_id, q.operation, q.request_id);
  -- 동일 요청을 기다리는 동안 회수된 권한으로 이전 성공이나 충돌 여부를 읽지 않는다.
  if q.actor_kind='app_admin' then
    perform private.lock_app_business_actor(q.received_at);
    perform core.recheck_actor(q.received_at,q.actor_kind,q.actor_id,q.center_id);
  elsif q.actor_kind='admin' then
    v_admin_id:=q.actor_id;
    perform core.recheck_actor(q.received_at,q.actor_kind,q.actor_id,q.center_id);
  end if;
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result(q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'run_command: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    delete from private.pending_commands c where c.id = q.id;
    result_ref := v_prev.result_ref;
    return;
  end if;
  perform pg_catalog.set_config('gym.action_change', '', true);
  if q.operation = 'request_join' then
    v_ref := core.request_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'pending');
  elsif q.operation = 'delete_rejected_join' then
    v_ref := core.remove_own_join(q.center_id, q.actor_id, q.received_at, q.arguments, 'rejected');
  elsif q.operation = 'approve_join' then
    v_ref := core.approve_join(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, v_admin_id, q.received_at, q.arguments);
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
    v_ref := core.create_class_type(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'revoke_pass' then
    v_ref := core.revoke_pass(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_hold' then
    v_ref := core.admin_cancel_hold(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_book' then
    v_ref := core.admin_book(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_booking' then
    v_ref := core.admin_cancel(q.center_id, v_admin_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'admin_cancel_wait' then
    v_ref := core.admin_cancel(q.center_id, v_admin_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'set_attendance' then
    v_ref := core.set_attendance(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, v_admin_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  if q.actor_kind in ('admin','app_admin') then
    v_change := nullif(pg_catalog.current_setting('gym.action_change', true), '')::jsonb;
    insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at,
        reason,before_value,after_value)
      values(q.id,q.center_id,q.actor_kind,q.auth_user_id,q.actor_id,q.operation,v_ref,q.received_at,
        case when v_change is not null then coalesce(q.arguments->>'reason',q.arguments->>'note') end,
        v_change->'before',v_change->'after');
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  result_ref := v_ref;
end $$;
reset role;

-- 7. X8.
set role gym_result_read;
create or replace function private.get_command_result(p_now timestamptz, p_actor_kind text, p_operation text, p_request_id uuid,
                                           p_center_id uuid, p_input jsonb) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  a record;
  v_actor uuid;
  v_actor_kind text := p_actor_kind;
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
                         'admin_book', 'admin_cancel_booking', 'admin_cancel_wait', 'set_attendance') then 'admin'
    when p_operation = 'update_profile' then 'profile'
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
    -- 관리자 동작: 그 C 의 현재 직원 A 또는 앱 관리자 자격(C 가 없으면 GA002). 다른 종류·옛 자격의 결과는 찾지 않는다.
    select * into a from private.center_actor(p_now,p_center_id,p_operation,p_input);
    v_actor := a.actor_id;
    v_actor_kind := a.kind;
    v_args := case a.kind when 'app_admin' then private.app_arguments(p_operation, p_input)
                          else private.business_arguments(p_operation, p_input) end;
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
      if p_operation in ('book_class', 'join_waitlist') then
        v_center := private.visible_class_center((v_args ->> 'class_id')::uuid);
      else
        v_center := private.command_center(p_operation, v_args);
      end if;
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
      if v_kind = 'profile' then
        v_hash := private.command_input_hash(private.profile_input(p_input));
      elsif v_kind = 'reorder' then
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
    from private.resolve_result(v_actor_kind, v_actor, p_operation, p_request_id, v_hash) rr;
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
                         'admin_cancel_booking', 'admin_cancel_wait', 'set_attendance') then 'booking_id'
    when p_operation in ('create_hold', 'cancel_hold', 'end_hold', 'admin_cancel_hold') then 'hold_id'
    when p_operation = 'create_class_type' then 'class_type_id'
    when p_operation = 'create_class' then 'class_id'
    when p_operation in ('issue_pass', 'revoke_pass', 'change_pass_end', 'adjust_uses') then 'pass_id'
    when p_operation = 'admin_disconnect' then 'center_member_id'
    when p_operation = 'update_profile' then 'member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

-- 8. 두 조회. 한 역할이 세 표에서 세는 데 필요한 열만 읽고, 회원·예약 식별 값은 읽지 못한다.
set role gym_deploy;
grant select(id,center_id,starts_at,cancel_closes_at,is_visible,cancelled_at) on app.classes to gym_dashboard;
grant select(center_id,class_id,status,attendance) on app.bookings to gym_dashboard;
grant select(center_id,status) on app.join_requests to gym_dashboard;
create policy dashboard on app.classes for select to gym_dashboard
  using (center_id=(select private.reading_center('get_today_summary')));
create policy dashboard on app.bookings for select to gym_dashboard
  using (status in ('confirmed','waiting') and center_id=(select private.reading_center('get_today_summary')));
create policy dashboard on app.join_requests for select to gym_dashboard
  using (status='pending' and center_id=(select private.reading_center('count_join_requests')));
reset role;
set role gym_dashboard;
-- Y8. 한국 날짜로 오늘 시작하는 수업만 본다. 예약과 출석은 폐강을 뺀 수업의 연인원이다. 대기는 X6·Y2처럼 취소 마감 전만 센다.
create function private.get_today_summary(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare
  d date:=(t at time zone 'Asia/Seoul')::date;
  since timestamptz:=d::timestamp at time zone 'Asia/Seoul';
  until timestamptz:=(d+1)::timestamp at time zone 'Asia/Seoul';
  data jsonb;
begin
  perform private.center_reader(t,c,'get_today_summary');
  with l as materialized (
    select x.id,x.starts_at<=t as started,t<x.cancel_closes_at as open,x.is_visible,x.cancelled_at is not null as cancelled
      from app.classes x where x.center_id=c and x.starts_at>=since and x.starts_at<until
  ), n as (
    select b.class_id,count(*) filter(where b.status='confirmed') as confirmed,count(*) filter(where b.status='waiting') as waiting,
        count(*) filter(where b.status='confirmed' and b.attendance='present') as present,
        count(*) filter(where b.status='confirmed' and b.attendance='absent') as absent
      from app.bookings b
     where b.center_id=c and b.class_id=any(array(select l.id from l where not l.cancelled)) and b.status in ('confirmed','waiting')
     group by b.class_id
  ), s as (
    select count(*) filter(where not l.cancelled) as total,count(*) filter(where not l.cancelled and not l.is_visible) as hidden,
        count(*) filter(where l.cancelled) as cancelled,
        coalesce(sum(n.confirmed),0) as confirmed,coalesce(sum(n.waiting) filter(where l.open),0) as waiting,
        coalesce(sum(n.confirmed) filter(where l.started),0) as target,
        coalesce(sum(n.present) filter(where l.started),0) as present,coalesce(sum(n.absent) filter(where l.started),0) as absent
      from l left join n on n.class_id=l.id
  )
  select jsonb_build_object('today',to_char(d,'YYYY-MM-DD'),'asOf',private.utc_text(t),
      'classes',jsonb_build_object('total',s.total,'hidden',s.hidden,'cancelled',s.cancelled),
      'bookings',jsonb_build_object('confirmed',s.confirmed,'waiting',s.waiting),
      'attendance',jsonb_build_object('target',s.target,'present',s.present,'absent',s.absent,'unchecked',s.target-s.present-s.absent))
    into data from s;
  return data;
end $$;
-- 승인 대기 건수. X3에 나오는 신청 수와 같고 날짜 제한이 없다.
create function private.count_join_requests(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.center_reader(t,c,'count_join_requests');
  return (select jsonb_build_object('count',count(*)) from app.join_requests j where j.center_id=c and j.status='pending');
end $$;
revoke all on function private.get_today_summary(timestamptz,uuid),private.count_join_requests(timestamptz,uuid) from public;
grant execute on function private.get_today_summary(timestamptz,uuid),private.count_join_requests(timestamptz,uuid) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_dashboard;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_dashboard to %I with inherit false, set false',current_user);
end $$;
