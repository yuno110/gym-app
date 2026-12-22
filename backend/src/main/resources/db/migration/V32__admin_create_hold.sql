-- V32. 센터가 회원을 대신해 신청하는 홀딩(Y10 admin_create_hold)과 41·42 입력 검사 보완.
-- · pass_manage 코치, 최고 관리자, 센터를 고른 앱 관리자가 쓴다. 기간·한도·예약 충돌은 19 create_hold와 같은 함수(core.place_hold)가 판정한다.
-- · 홀딩과 원장은 19와 같고 원장의 처리자만 관리자다. 회원에게 pass_changed 한 건을 보낸다. 19는 지금처럼 알림이 없다.
-- · 중요 변경(U50)이 아니라 사유와 전후 값을 받거나 남기지 않는다.
-- · 41의 공백 제목과 정수가 아닌 정원, 42의 서기 1년 전 시각을 거절한다. 모두 기존 결과를 찾은 뒤에 검사하므로
--   이미 끝난 요청의 재전송과 X8은 원래 결과다.
-- 이미 있던 함수는 V10·V31의 본문에 필요한 줄만 더했다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_notify, gym_command_accept, gym_command_exec, gym_result_read to %I with inherit false, set true',current_user);
end $$;

-- 1. 이력·원장·정책.
set role gym_deploy;
grant create on schema private to gym_auth, gym_command_accept, gym_command_exec, gym_result_read;
grant create on schema core to gym_command_exec, gym_notify;
alter table private.center_actions drop constraint center_actions_operation_check,
  add constraint center_actions_operation_check check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','update_class','change_capacity','cancel_class','issue_pass','revoke_pass',
    'change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance',
    'create_center','edit_center','suspend_center','resume_center'));
-- 원장의 처리자는 홀딩을 만든 사람과 취소한 사람을 모두 가리킨다. 홀딩 행의 처리자는 취소한 사람이라 취소 원장만 대조한다(V21은 취소뿐이었다).
alter table app.pass_ledger alter column app_operation set expression as (case when app_action_id is not null then case kind
    when 'issue' then 'issue_pass' when 'adjust' then 'adjust_uses' when 'change_end' then 'change_pass_end'
    when 'revoke' then 'revoke_pass' when 'debit' then 'admin_book' when 'refund' then 'admin_cancel_booking'
    when 'hold' then 'admin_create_hold' when 'hold_cancel' then 'admin_cancel_hold' end end);
alter table app.pass_ledger drop constraint pass_ledger_hold_id_app_action_id_fkey,
  add column cancelled_hold_id uuid generated always as (case when kind='hold_cancel' then hold_id end) stored,
  add foreign key (cancelled_hold_id,app_action_id) references app.pass_holds(id,app_action_id);
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id))
  or (actor_kind='app_admin' and actor_id=(select r.qualification_id from private.app_business_reader() r)
    and operation in ('approve_join','reject_join','admin_disconnect','create_class_type','create_class','update_class','change_capacity',
      'cancel_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance')));
create policy pass_holds_exec_admin_insert on app.pass_holds for insert to gym_command_exec
  with check (cancelled_at is null and ended_early_at is null and ended_by is null and admin_id is null and app_action_id is null
    and (center_id,pass_id) in (select p.center_id,p.id from app.passes p
      join app.center_members cm on cm.center_id=p.center_id and cm.id=p.center_member_id and cm.status='active'
      join private.pending_commands q on q.center_id=p.center_id and q.arguments->>'pass_id'=p.id::text
     where q.actor_kind in ('admin','app_admin') and q.operation='admin_create_hold'));
alter policy pass_ledger_exec_insert on app.pass_ledger with check (
  center_id in (select q.center_id from private.pending_commands q)
  and (actor_kind in ('member','system') or (center_id,actor_kind,coalesce(admin_id,app_action_id)) in
    (select q.center_id,q.actor_kind,case q.actor_kind when 'admin' then q.actor_id else q.id end
       from private.pending_commands q where q.operation in ('issue_pass','admin_create_hold','admin_cancel_hold','admin_book',
        'admin_cancel_booking','revoke_pass','change_pass_end','adjust_uses'))));
grant select(actor_kind) on app.pass_ledger to gym_notify;

-- 2. 접수와 X8이 함께 쓰는 입력 정규화.
--    V31까지 받았지만 이제 새로 저장할 수 없는 값은 예전과 똑같이 정규화하고 invalid 표시를 붙인다. 표시는 해시에서 빼며,
--    run_command가 기존 결과를 찾지 못했을 때만 거절한다. 요청에 invalid 키를 넣으면 키 검사에서 거절된다.
grant execute on function private.blank_text(text) to gym_command_exec;
-- 41의 두 정원을 V31까지 HTTP가 읽던 방식: 소수는 버리고 정수 문자열은 숫자로, 빈 문자열은 null로.
create function private.old_integer(v jsonb) returns jsonb
  language sql immutable security invoker set search_path='' as $$
  select case jsonb_typeof(v)
    when 'number' then to_jsonb(trunc((v#>>'{}')::numeric))
    when 'string' then case
      when btrim(v#>>'{}',E' \t\r\n') ~ '^[+-]?[0-9]+$' then to_jsonb(btrim(v#>>'{}',E' \t\r\n')::numeric)
      when btrim(v#>>'{}',E' \t\r\n') in ('','null') then 'null' else v end
    else v end
$$;
revoke all on function private.old_integer(jsonb) from public;
grant execute on function private.old_integer(jsonb) to gym_command_accept, gym_result_read;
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
  v_out jsonb := '{}';
  v_key text;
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
    when 'admin_create_hold' then array['pass_id', 'requested_end', 'starts_on']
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
    when 'update_class' then array['class_id']
    when 'change_capacity' then array['capacity', 'class_id', 'wait_capacity']
    when 'cancel_class' then array['class_id']
    end;
  if v_keys is null or p_arguments is null or pg_catalog.jsonb_typeof(p_arguments) <> 'object' then
    raise exception 'command_arguments: 동작 또는 인자 형식' using errcode = 'GA002';
  end if;
  select coalesce(pg_catalog.array_agg(k order by k collate "C"), array[]::text[]) into v_given
    from pg_catalog.jsonb_object_keys(p_arguments) k;
  -- 42만 부분 수정이라 대상 말고 고칠 항목이 하나 이상 있으면 된다.
  if (case when p_operation = 'update_class' then not v_given @> v_keys or v_given <@ v_keys
            or not v_given <@ array['class_id', 'class_type_id', 'title', 'description', 'instructor_name', 'starts_at',
              'ends_at', 'opens_at', 'booking_closes_at', 'cancel_closes_at', 'remind_at', 'is_visible']
          else v_given <> v_keys end) then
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
    elsif p_operation in ('create_hold', 'admin_create_hold') then
      -- 19 create_hold·Y10 admin_create_hold(P,startsOn:d,requestedEnd:d). 날짜는 YYYY-MM-DD(07 1장 d, 마지막 표현 가능일 9999-12-31),
      --   시작 ≤ 신청 종료. 오늘·권 기간·연장 상한은 실행 때 판정한다(core.place_hold).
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
    elsif p_operation in ('update_class', 'change_capacity', 'cancel_class') then
      if pg_catalog.jsonb_typeof(p_arguments -> 'class_id') <> 'string' then
        raise exception 'class_id' using errcode = 'GA002';
      end if;
      v_out := pg_catalog.jsonb_build_object('class_id', ((p_arguments ->> 'class_id')::uuid)::text);
      if p_operation = 'cancel_class' then
        return v_out;
      elsif p_operation = 'change_capacity' then
        return v_out || pg_catalog.jsonb_build_object('capacity', private.json_integer(p_arguments -> 'capacity', 1, false),
          'wait_capacity', private.json_integer(p_arguments -> 'wait_capacity', 0, false));
      end if;
      -- 42. 보낸 항목만 41과 같은 형식으로 본다. 시작 이동은 네 시각을 함께 옮기므로 그 시각을 직접 고치는 것과 같이 보낼 수 없다.
      if p_arguments ? 'starts_at'
         and p_arguments ?| array['opens_at', 'booking_closes_at', 'cancel_closes_at', 'remind_at'] then
        raise exception 'update_class: 시작 이동과 시각 수정' using errcode = 'GA002';
      end if;
      foreach v_key in array v_given loop
        if v_key = 'class_id' then
          continue;
        elsif pg_catalog.jsonb_typeof(p_arguments -> v_key) <> (case v_key when 'is_visible' then 'boolean' else 'string' end) then
          raise exception 'update_class 인자' using errcode = 'GA002';
        elsif v_key = 'class_type_id' then
          v_out := v_out || pg_catalog.jsonb_build_object(v_key, ((p_arguments ->> v_key)::uuid)::text);
        elsif v_key in ('starts_at', 'ends_at', 'opens_at', 'booking_closes_at', 'cancel_closes_at', 'remind_at') then
          if (p_arguments ->> v_key) !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then
            raise exception 'update_class 시각' using errcode = 'GA002';
          end if;
          v_out := v_out || pg_catalog.jsonb_build_object(v_key, private.utc_text((p_arguments ->> v_key)::timestamptz));
          -- 서기 1년보다 앞서면 정규화한 글자에서 기원전 표시가 사라져 다른 시각이 된다.
          if (p_arguments ->> v_key)::timestamptz < timestamptz '0001-01-01 00:00:00+00' then
            v_out := v_out || '{"invalid":true}';
          end if;
        else
          v_out := v_out || pg_catalog.jsonb_build_object(v_key, p_arguments -> v_key);
        end if;
      end loop;
      if v_out ? 'title' and private.blank_text(v_out ->> 'title') then
        raise exception 'update_class: 공백 제목' using errcode = 'GA002';
      end if;
      if (v_out ->> 'starts_at')::timestamptz at time zone 'Asia/Seoul' >= timestamp '9999-12-31 00:00:00' then
        raise exception 'update_class: 시작 상한' using errcode = 'GA002';
      end if;
      return v_out;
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
        'capacity', private.json_integer(private.old_integer(p_arguments -> 'capacity'), 1, false),
        'wait_capacity', private.json_integer(private.old_integer(p_arguments -> 'wait_capacity'), 0, true))
        || case when private.old_integer(p_arguments -> 'capacity') = p_arguments -> 'capacity'
                 and private.old_integer(p_arguments -> 'wait_capacity') = p_arguments -> 'wait_capacity'
                then '{}'::jsonb else '{"invalid":true}' end;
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

-- 3. Y9.
create or replace function private.activity_operations() returns table(operation text,target_type text)
  language sql immutable security invoker set search_path='' as $$
  values ('create_center','center'),('edit_center','center'),('suspend_center','center'),('resume_center','center'),
    ('issue_head','account'),('reset_head','account'),('issue_coach','account'),('replace_coach_permissions','account'),
    ('reset_coach','account'),('deactivate_coach','account'),('reactivate_coach','account'),
    ('approve_join','application'),('reject_join','application'),('admin_disconnect','member'),
    ('create_class_type','classType'),('create_class','class'),
    ('update_class','class'),('change_capacity','class'),('cancel_class','class'),
    ('issue_pass','pass'),('revoke_pass','pass'),('change_pass_end','pass'),('adjust_uses','pass'),
    ('admin_create_hold','hold'),('admin_cancel_hold','hold'),('admin_book','booking'),('admin_cancel_booking','booking'),('admin_cancel_wait','booking'),
    ('set_attendance','booking')
$$;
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
       when op in ('create_class_type','create_class','update_class','cancel_class') then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass','admin_create_hold') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='set_attendance' then m.role='head' or 'attendance_write'=any(m.permissions)
       when op='admin_cancel_booking' then m.role='head' or 'booking_manage'=any(m.permissions)
       when op in ('admin_disconnect','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_wait',
                   'change_capacity')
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
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance','update_class','change_capacity','cancel_class') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select a.account_id,a.session_id,a.qualification_id into strict account_id,session_id,qualification_id
    from private.app_center_actor(t,c) a;
end $$;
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
                                      'admin_create_hold', 'admin_cancel_hold', 'admin_book', 'admin_cancel_booking', 'admin_cancel_wait',
                                      'set_attendance', 'update_class', 'change_capacity', 'cancel_class')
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

-- 6. 알림. 홀딩 신청은 관리자가 한 것만 원인으로 받는다.
set role gym_notify;
create or replace function core.notify_pass_changed(p_center_id uuid, p_member_id uuid, p_entry_id uuid, p_pass_id uuid,
                                         p_body text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text;
  v_id uuid;
  v_kind text;
  v_actor text;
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
  select g.kind, g.actor_kind into v_kind, v_actor from app.pass_ledger g
   where g.center_id = p_center_id and g.id = p_entry_id and g.pass_id = p_pass_id;
  if v_kind is null or not (v_kind in ('adjust', 'change_end', 'revoke', 'hold_cancel')
                            or v_kind = 'hold' and v_actor in ('admin', 'app_admin')) then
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
reset role;

-- 7. 실행.
set role gym_command_exec;
-- 19와 Y10이 함께 쓰는 판정과 저장. 권은 호출자가 잠그고 회원·회수 상태를 확인한 것이다.
create function core.place_hold(p_actor_kind text, p_admin_id uuid, p app.passes, p_now timestamptz, p_arguments jsonb,
                                out hold_id uuid, out entry_id uuid, out days integer)
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  v app.passes;
  v_start date := (p_arguments ->> 'starts_on')::date;
  v_end date := (p_arguments ->> 'requested_end')::date;
begin
  if v_start < greatest(d, p.starts_on) or v_end < v_start or v_end > p.ends_on then
    raise exception 'place_hold: 신청 기간' using errcode = 'GA002';
  end if;
  days := v_end - v_start + 1;
  if days > date '9999-12-31' - p.ends_on then
    raise exception 'place_hold: 연장 후 종료일 상한 초과' using errcode = 'GA002';
  end if;
  if p.hold_days_left < days or p.holds_left < 1 then
    perform core.reject('HOLD_LIMIT_EXCEEDED');
  end if;
  if exists (select 1 from app.pass_holds h where h.pass_id = p.id and h.cancelled_at is null and h.effective_end >= d)
     or exists (select 1 from app.bookings b join app.classes l on l.center_id = b.center_id and l.id = b.class_id
                 where b.pass_id = p.id and b.status in ('confirmed', 'waiting')
                   and (l.starts_at at time zone 'Asia/Seoul')::date between v_start and v_end) then
    perform core.reject('HOLD_CONFLICT');
  end if;
  insert into app.pass_holds (center_id, pass_id, starts_on, requested_end, effective_end)
  values (p.center_id, p.id, v_start, v_end, v_end)
  returning id into hold_id;
  v := p;
  v.hold_days_left := p.hold_days_left - days;
  v.holds_left := p.holds_left - 1;
  v.ends_on := p.ends_on + days;
  entry_id := core.apply_ledger(p_actor_kind, p_admin_id, 'hold', null, hold_id, 'hold', null, p, v);
end $$;

create or replace function core.create_hold(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
begin
  return (core.place_hold('member', null,
            core.member_pass(p_center_id, p_member_id, (p_arguments ->> 'pass_id')::uuid, p_now), p_now, p_arguments)).hold_id;
end $$;

-- 확정 문장(2026-12-22). 연도는 올해와 다를 때만 쓰고(앱 문구 규칙 1.4) 뒤 날짜는 앞 날짜와 같은 연도와, 기간 안에서는 같은 달도 줄인다.
-- 하루면 "하루"로 쓴다. 60자를 넘으면 수강권 이름을 줄이되 일곱 글자는 남긴다. 연도가 여럿이면 60자를 넘을 수 있다.
create function core.hold_notice(p_name text, p_today date, p_start date, p_end date, p_old_end date, p_new_end date) returns text
  language plpgsql immutable security invoker set search_path = '' as $$
declare
  v_full constant text := 'FMYYYY"년 "FMMM"월 "FMDD"일"';
  v_day constant text := 'FMMM"월 "FMDD"일"';
  v_tail text;
  v_keep integer;
begin
  v_tail := ' 홀딩이 신청됐어요. '
    || pg_catalog.to_char(p_start, case when pg_catalog.date_part('year', p_start) = pg_catalog.date_part('year', p_today) then v_day else v_full end)
    || case when p_end = p_start then ' 하루'
            else '~' || pg_catalog.to_char(p_end, case
              when pg_catalog.date_part('year', p_end) <> pg_catalog.date_part('year', p_start) then v_full
              when pg_catalog.date_part('month', p_end) <> pg_catalog.date_part('month', p_start) then v_day else 'FMDD"일"' end) end
    || '(' || (p_end - p_start + 1) || '일, 1회 사용), 종료일 '
    || pg_catalog.to_char(p_old_end, case when pg_catalog.date_part('year', p_old_end) = pg_catalog.date_part('year', p_today) then v_day else v_full end)
    || ' → '
    || pg_catalog.to_char(p_new_end, case when pg_catalog.date_part('year', p_new_end) = pg_catalog.date_part('year', p_old_end) then v_day else v_full end);
  v_keep := greatest(7, 60 - pg_catalog.length(v_tail));
  return case when pg_catalog.length(p_name) > v_keep then pg_catalog.left(p_name, v_keep - 1) || '…' else p_name end || v_tail;
end $$;

-- Y10. 회원 01은 잠그지 않는다. 연결 끊기·탈퇴도 센터를 잠근 채 상태를 바꾸므로 센터 잠금 뒤의 확인으로 충분하다(50과 같다).
create function core.admin_create_hold(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  p app.passes;
  h record;
begin
  p := core.admin_pass(p_center_id, p_admin_id, (p_arguments ->> 'pass_id')::uuid, p_now);
  if not exists (select 1 from app.center_members cm
                  where cm.center_id = p_center_id and cm.id = p.center_member_id and cm.status = 'active') then
    raise exception 'admin_create_hold: 등록이 끝난 회원' using errcode = 'GA005';
  end if;
  if p.revoked_at is not null then
    perform core.reject('PASS_REVOKED');
  end if;
  select * into strict h
    from core.place_hold(case when p_admin_id is null then 'app_admin' else 'admin' end, p_admin_id, p, p_now, p_arguments);
  perform core.send_pass_changed(p_center_id, p.id, h.entry_id,
    core.hold_notice(p.name, (p_now at time zone 'Asia/Seoul')::date, (p_arguments ->> 'starts_on')::date,
                     (p_arguments ->> 'requested_end')::date, p.ends_on, p.ends_on + h.days));
  return h.hold_id;
end $$;
revoke all on function core.place_hold(text,uuid,app.passes,timestamptz,jsonb),core.hold_notice(text,date,date,date,date,date),
  core.admin_create_hold(uuid,uuid,timestamptz,jsonb) from public;

create or replace function core.create_class(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  s record;
  v_start timestamptz := (p_arguments ->> 'starts_at')::timestamptz;
  v uuid;
begin
  if private.blank_text(p_arguments ->> 'title') then
    raise exception 'create_class: 공백 제목' using errcode = 'GA002';
  end if;
  perform core.check_length(p_arguments ->> 'title', 100);
  perform core.check_length(p_arguments ->> 'description', 2000);
  perform core.check_length(p_arguments ->> 'instructor_name', 50);
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  if not exists (select 1 from app.class_types k where k.center_id = p_center_id
                                                and k.id = (p_arguments ->> 'class_type_id')::uuid) then
    raise exception 'create_class: 다른 센터 또는 없는 종류' using errcode = 'GA004';
  end if;
  select cs.open_before_min, cs.book_before_min, cs.cancel_before_min, cs.remind_before_min, cs.wait_capacity into s
    from app.center_settings cs where cs.center_id = p_center_id;
  if not found then
    raise exception 'create_class: 센터 설정 없음';
  end if;
  begin
    insert into app.classes (center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity,
                             wait_capacity, opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
    values (p_center_id, (p_arguments ->> 'class_type_id')::uuid, p_arguments ->> 'title', p_arguments ->> 'description',
            p_arguments ->> 'instructor_name', v_start, (p_arguments ->> 'ends_at')::timestamptz,
            (p_arguments ->> 'capacity')::integer, coalesce((p_arguments ->> 'wait_capacity')::integer, s.wait_capacity),
            v_start - pg_catalog.make_interval(mins => s.open_before_min),
            v_start - pg_catalog.make_interval(mins => s.book_before_min),
            v_start - pg_catalog.make_interval(mins => s.cancel_before_min),
            v_start - pg_catalog.make_interval(mins => s.remind_before_min),
            (p_arguments ->> 'is_visible')::boolean)
    returning id into v;
  exception when check_violation then
    raise exception 'create_class: 시각 순서·정원 제약' using errcode = 'GA002';
  end;
  return v;
end $$;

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
  v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', q.center_id::text)
                                       || (q.arguments - 'invalid'));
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
  if q.arguments ? 'invalid' then
    raise exception 'run_command: 더는 받지 않는 입력' using errcode = 'GA002';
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
  elsif q.operation = 'update_class' then
    v_ref := core.update_class(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'change_capacity' then
    v_ref := core.change_capacity(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'cancel_class' then
    v_ref := core.cancel_class(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'revoke_pass' then
    v_ref := core.revoke_pass(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_create_hold' then
    v_ref := core.admin_create_hold(q.center_id, v_admin_id, q.received_at, q.arguments);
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

-- 8. X8.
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
                         'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses', 'admin_create_hold', 'admin_cancel_hold',
                         'admin_book', 'admin_cancel_booking', 'admin_cancel_wait', 'set_attendance', 'update_class',
                         'change_capacity', 'cancel_class') then 'admin'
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
    v_hash := private.command_input_hash(pg_catalog.jsonb_build_object('center_id', p_center_id::text) || (v_args - 'invalid'));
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
    when p_operation in ('create_hold', 'cancel_hold', 'end_hold', 'admin_create_hold', 'admin_cancel_hold') then 'hold_id'
    when p_operation = 'create_class_type' then 'class_type_id'
    when p_operation in ('create_class', 'update_class', 'change_capacity', 'cancel_class') then 'class_id'
    when p_operation in ('issue_pass', 'revoke_pass', 'change_pass_end', 'adjust_uses') then 'pass_id'
    when p_operation = 'admin_disconnect' then 'center_member_id'
    when p_operation = 'update_profile' then 'member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_command_accept, gym_command_exec, gym_result_read;
revoke create on schema core from gym_command_exec, gym_notify;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_notify, gym_command_accept, gym_command_exec, gym_result_read to %I with inherit false, set false',current_user);
end $$;
