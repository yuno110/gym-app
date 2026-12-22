-- V33. 공지(54 게시, 관리자·회원 26 목록·27 상세)와 알림 읽음(29 한 건, 30 모두).
-- · 54는 notice_manage 코치, 최고 관리자, 센터를 고른 앱 관리자가 쓴다. 게시한 공지는 고치거나 지우지 않는다. 중요 변경(U50)이 아니라 사유가 없다.
-- · 게시와 그 센터 등록 중 회원의 알림 한 건씩이 한 거래다. 센터를 잠근 뒤 회원을 고르므로 승인·연결 끊기와 순서가 정해진다.
-- · 관리자 26·27은 새 소유자 gym_notice_read, 회원 26·27은 gym_booking_read의 진입 함수다. gym_app은 표를 직접 읽지 않는다.
-- · 29·30은 새 소유자 gym_inbox_write가 본인의 미읽음 read_at만 바꾸고 25에 결과를 남긴다. 늦게 다시 보낸 30이 그 사이의 새 알림을 읽음으로 만들지 않는다.
-- 이미 있던 함수는 V27·V32의 본문에 필요한 줄만 더했다.
do $$
declare
  r text;
  a record;
begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  foreach r in array array['gym_notice_read','gym_inbox_write'] loop
    select * into a from pg_catalog.pg_roles where rolname=r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '% 역할 속성 불일치',r;
    end if;
  end loop;
  execute format('grant gym_deploy, gym_auth, gym_actor_check, gym_notify, gym_command_accept, gym_command_exec, gym_result_read, '
    'gym_booking_read, gym_activity_read, gym_notice_read, gym_inbox_write to %I with inherit false, set true',current_user);
end $$;
set role gym_notice_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_inbox_write; alter default privileges revoke execute on functions from public; reset role;

-- 1. 20 announcements(추가형)와 알림의 공지 참조.
set role gym_deploy;
grant usage on schema app, private to gym_notice_read, gym_inbox_write;
grant create on schema private to gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_booking_read, gym_activity_read,
  gym_notice_read, gym_inbox_write;
grant create on schema core to gym_command_exec, gym_notify;
create table app.announcements (
  id uuid not null default gen_random_uuid() primary key,
  center_id uuid not null references app.centers(id) on delete restrict,
  admin_id uuid,
  app_action_id uuid,
  app_operation text generated always as (case when app_action_id is not null then 'publish_announcement' end) stored,
  title text not null,
  body text not null,
  is_pinned boolean not null,
  published_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint announcements_center_id_id_key unique (center_id,id),
  constraint announcements_actor_check check (num_nonnulls(admin_id,app_action_id)=1),
  constraint announcements_title_check check (btrim(title)<>'' and char_length(title)<=100),
  constraint announcements_body_check check (btrim(body)<>'' and char_length(body)<=5000),
  foreign key (center_id,admin_id) references app.center_admins(center_id,id),
  foreign key (center_id,app_action_id,app_operation,id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred
);
comment on table app.announcements is '20 공지(추가형). 게시한 뒤 고치거나 지우지 않는다';
create index announcements_list_idx on app.announcements (center_id,is_pinned desc,published_at desc,id);
alter table app.announcements enable row level security;
alter table app.announcements force row level security;
revoke all on app.announcements from public;
alter table app.notifications add foreign key (center_id,announcement_id) references app.announcements(center_id,id);

alter table private.center_actions drop constraint center_actions_operation_check,
  add constraint center_actions_operation_check check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','update_class','change_capacity','cancel_class','issue_pass','revoke_pass',
    'change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance',
    'publish_announcement','create_center','edit_center','suspend_center','resume_center'));
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id))
  or (actor_kind='app_admin' and actor_id=(select r.qualification_id from private.app_business_reader() r)
    and operation in ('approve_join','reject_join','admin_disconnect','create_class_type','create_class','update_class','change_capacity',
      'cancel_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance','publish_announcement')));
-- V20은 회원 조회나 수업 관리가 있는 코치의 04만 X8에 보여 주었다. 공지 권한만 있는 코치도 자기 54의 결과를 찾게 한다.
alter policy admin_reads_results on app.center_admins using (revoked_at is null
  and (private.business_access(statement_timestamp(),center_id,'get_center_member')=id
    or private.business_access(statement_timestamp(),center_id,'create_class')=id
    or private.business_access(statement_timestamp(),center_id,'publish_announcement')=id));

-- 게시: 같은 거래의 26 행이 정한 센터와 처리자만 쓴다. 실행 소유자는 본문을 다시 읽지 못한다.
grant select(id,center_id),insert(center_id,admin_id,app_action_id,title,body,is_pinned,published_at) on app.announcements to gym_command_exec;
create policy announcements_exec_select on app.announcements for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q where q.operation='publish_announcement'));
create policy announcements_exec_insert on app.announcements for insert to gym_command_exec
  with check ((center_id,coalesce(admin_id,app_action_id),app_action_id is null) in
    (select q.center_id,case q.actor_kind when 'admin' then q.actor_id else q.id end,q.actor_kind='admin'
       from private.pending_commands q where q.actor_kind in ('admin','app_admin') and q.operation='publish_announcement'));
grant select(id,center_id,title) on app.announcements to gym_notify;
create policy announcements_notify_select on app.announcements for select to gym_notify
  using (center_id in (select q.center_id from private.pending_commands q where q.operation='publish_announcement'));
grant insert(announcement_id) on app.notifications to gym_notify;
create policy notifications_notify_insert_announcement on app.notifications for insert to gym_notify
  with check (kind='announcement'
    and center_id in (select q.center_id from private.pending_commands q where q.operation='publish_announcement'));

-- 조회: 관리자는 현재 세션에서 확인한 센터 하나, 회원은 본인이 등록 중이고 운영 중인 센터만. 처리자 열은 아무도 읽지 못한다.
grant select(id,center_id,title,body,is_pinned,published_at) on app.announcements to gym_notice_read, gym_booking_read;
create policy notice_read on app.announcements for select to gym_notice_read
  using (center_id=(select private.reading_center('list_announcements')));
create policy announcements_booking_read_select on app.announcements for select to gym_booking_read
  using (center_id in (select cm.center_id from app.center_members cm join app.centers c on c.id=cm.center_id
    where cm.status='active' and c.status='active'));
grant select(id,center_id,title) on app.announcements to gym_activity_read;
create policy activity_read on app.announcements for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
grant execute on function private.utc_text(timestamptz) to gym_notice_read;

-- 읽음: 본인 계정의 01·08과, 등록 중 센터의 일반 알림 또는 모든 센터의 등록 결과만. 바꾸는 열은 read_at 하나다. 30일은 28과 같은 시각으로 함수가 본다.
grant execute on function private.request_actor(),private.lock_namespace(text),private.request_lock_key(text,uuid,text,uuid),
  private.lock_request_key(text,uuid,text,uuid),private.command_input_hash(jsonb),private.resolve_result(text,uuid,text,uuid,bytea)
  to gym_inbox_write;
grant select(id,auth_user_id),update(id) on app.members to gym_inbox_write;
create policy members_inbox_write_select on app.members for select to gym_inbox_write
  using (auth_user_id=(select a.user_id from private.request_actor() a));
create policy members_inbox_write_lock on app.members for update to gym_inbox_write
  using (auth_user_id=(select a.user_id from private.request_actor() a)) with check (false);
grant select(center_id,member_id,status) on app.center_members to gym_inbox_write;
create policy center_members_inbox_write_select on app.center_members for select to gym_inbox_write
  using (member_id in (select m.id from app.members m));
grant select(id,member_id,center_id,kind,created_at,read_at),update(read_at) on app.notifications to gym_inbox_write;
create policy notifications_inbox_write_select on app.notifications for select to gym_inbox_write
  using (member_id in (select m.id from app.members m) and (kind in ('registration','disconnected')
    or center_id in (select cm.center_id from app.center_members cm where cm.status='active')));
create policy notifications_inbox_write_update on app.notifications for update to gym_inbox_write
  using (read_at is null and member_id in (select m.id from app.members m)) with check (read_at is not null);
grant select(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref),
      insert(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref) on app.command_results to gym_inbox_write;
create policy command_results_inbox_write_select on app.command_results for select to gym_inbox_write
  using (actor_kind='member' and operation in ('mark_read','mark_all_read') and actor_id in (select m.id from app.members m));
create policy command_results_inbox_write_insert on app.command_results for insert to gym_inbox_write
  with check (actor_kind='member' and operation in ('mark_read','mark_all_read') and actor_id in (select m.id from app.members m)
    and result_code='OK' and (result_ref is not null)=(operation='mark_read'));

-- 2. 입력 정규화. 29·30과 X8은 선택 센터까지 같은 입력으로 해시한다.
create function private.read_input(op text,c uuid,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
begin
  if op='mark_all_read' and args='{}' then
    return jsonb_build_object('center_id',c);
  elsif op='mark_read' and jsonb_typeof(args)='object' and args-'notification_id'='{}' and jsonb_typeof(args->'notification_id')='string' then
    return jsonb_build_object('center_id',c,'notification_id',(args->>'notification_id')::uuid);
  end if;
  raise exception '읽음 처리 입력' using errcode='GA002';
exception when invalid_text_representation then
  raise exception '알림 ID 형식' using errcode='GA002';
end $$;
revoke all on function private.read_input(text,uuid,jsonb) from public;
grant execute on function private.read_input(text,uuid,jsonb) to gym_inbox_write, gym_result_read;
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
    when 'publish_announcement' then array['body', 'is_pinned', 'title']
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
    elsif p_operation = 'publish_announcement' then
      -- 54 (title:s,body:s,isPinned:b). 공백만 있는 제목·본문은 입력 오류. 앞뒤 공백과 줄바꿈은 그대로 둔다. 상한은 실행 때 본다.
      if pg_catalog.jsonb_typeof(p_arguments -> 'title') <> 'string' or pg_catalog.jsonb_typeof(p_arguments -> 'body') <> 'string'
         or pg_catalog.jsonb_typeof(p_arguments -> 'is_pinned') <> 'boolean'
         or private.blank_text(p_arguments ->> 'title') or private.blank_text(p_arguments ->> 'body') then
        raise exception 'publish_announcement 인자' using errcode = 'GA002';
      end if;
      return p_arguments;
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

-- 3. Y9. 공지 대상은 제목이며 코치는 notice_read도 있어야 본다.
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
    ('set_attendance','booking'),('publish_announcement','announcement')
$$;
reset role;
set role gym_activity_read;
create or replace function private.activity_rows(t timestamptz,c uuid,since timestamptz,until timestamptz,op text,event uuid)
  returns table(event_id uuid,occurred_at timestamptz,item jsonb)
  language plpgsql stable security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare v record;
begin
  select * into strict v from private.history_viewer(t,c);
  return query
  with e as materialized (
    select x.id,x.occurred_at,x.actor_kind,x.actor_account_id,x.operation,x.target_id
      from private.center_actions x
     where x.center_id=c and (since is null or x.occurred_at>=since) and (until is null or x.occurred_at<until)
       and (op is null or x.operation=op) and (event is null or x.id=event)
    union all
    select x.event_id,x.occurred_at,x.actor_kind,x.actor_account_id,x.operation,x.target_id
      from private.staff_events x
     where x.center_id=c and (since is null or x.occurred_at>=since) and (until is null or x.occurred_at<until)
       and (op is null or x.operation=op) and (event is null or x.event_id=event)
  ), typed as (
    -- 코치는 계정 대상을 보지 못하고, 신청·수업·공지는 해당 조회 권한이 더 있어야 한다.
    select e.*,o.target_type,case
        when o.target_type='account' then v.full_view
        when o.target_type='application' then 'application_manage'=any(v.permissions)
        when o.target_type='class' then 'schedule_read'=any(v.permissions)
        when o.target_type='announcement' then 'notice_read'=any(v.permissions)
        else true end as shown
      from e left join private.activity_operations() o on o.operation=e.operation
  ), names as (
    -- 등록 중이면 현재 이름, 연결이 끝났으면 최신 사본의 이름
    select m.id,coalesce(n.name,s.name) as name
      from app.center_members m
      left join app.members n on m.status='active' and n.id=m.member_id
      left join (select distinct on (z.center_member_id) z.center_member_id,z.name from app.member_snapshots z
                  where z.center_id=c order by z.center_member_id,z.snapshot_no desc) s
        on m.status<>'active' and s.center_member_id=m.id
     where m.center_id=c
  )
  select y.id,y.occurred_at,
    jsonb_build_object('eventId',y.id,'occurredAt',private.utc_text(y.occurred_at),'operation',y.operation,
      'targetType',y.target_type,'actorRole',case when y.actor_kind='app_admin' then 'app_admin' else r.role end)
    || case when y.actor_kind='admin' then jsonb_build_object('actorLoginId',k.login_id) else '{}'::jsonb end
    || case when target.id is null then '{}'::jsonb
            when target.label is null then jsonb_build_object('targetId',target.id)
            else jsonb_build_object('targetId',target.id,'targetLabel',target.label) end
    -- 수강권·홀딩·예약의 회원. 회원이 대상인 행은 targetLabel이 이름이라 겹쳐 넣지 않는다.
    || case when y.target_type in ('pass','hold','booking') and person.name is not null
            then jsonb_build_object('memberName',person.name) else '{}'::jsonb end
    from typed y
    left join private.admin_memberships r on y.actor_kind='admin' and r.account_id=y.actor_account_id
    left join private.accounts k on y.actor_kind='admin' and k.id=y.actor_account_id
    left join app.centers gym on y.target_type='center' and gym.id=y.target_id
    left join private.accounts who on y.shown and y.target_type='account' and who.id=y.target_id
    -- 거절한 신청은 승인 이력이 없어 누구에게도 ID가 나오지 않는다.
    left join app.membership_links link on y.shown and y.target_type='application' and link.request_id=y.target_id
    left join app.pass_holds hold on y.target_type='hold' and hold.id=y.target_id
    left join app.passes pass on y.target_type in ('pass','hold')
      and pass.id=case y.target_type when 'pass' then y.target_id else hold.pass_id end
    left join app.class_types kind on y.target_type='classType' and kind.id=y.target_id
    left join app.bookings booking on y.target_type='booking' and booking.id=y.target_id
    left join names person on person.id=case when y.target_type='member' then y.target_id
      else coalesce(pass.center_member_id,booking.center_member_id) end
    left join app.classes lesson on y.shown and y.target_type in ('class','booking')
      and lesson.id=case y.target_type when 'class' then y.target_id else booking.class_id end
    left join app.announcements notice on y.shown and y.target_type='announcement' and notice.id=y.target_id
    cross join lateral (select
      coalesce(gym.id,who.id,link.request_id,case when y.target_type='member' then person.id end,hold.id,pass.id,kind.id,booking.id,lesson.id,notice.id) as id,
      coalesce(gym.name,who.login_id,case when y.target_type='member' then person.name end,pass.name,kind.name,notice.title,
        lesson.title||' · '||to_char(lesson.starts_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI')) as label) target;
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
       when op in ('create_class_type','create_class','update_class','cancel_class') then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass','admin_create_hold') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='set_attendance' then m.role='head' or 'attendance_write'=any(m.permissions)
       when op='list_announcements' then m.role='head' or 'notice_read'=any(m.permissions)
       when op='publish_announcement' then m.role='head' or 'notice_manage'=any(m.permissions)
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
      'admin_cancel_wait','set_attendance','update_class','change_capacity','cancel_class',
      'list_announcements','publish_announcement') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select a.account_id,a.session_id,a.qualification_id into strict account_id,session_id,qualification_id
    from private.app_center_actor(t,c) a;
end $$;
grant execute on function private.reading_center(text),private.center_reader(timestamptz,uuid,text) to gym_notice_read;
reset role;
set role gym_actor_check;
grant execute on function private.check_actor(timestamptz,text,uuid) to gym_inbox_write;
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
                                      'set_attendance', 'update_class', 'change_capacity', 'cancel_class', 'publish_announcement')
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

-- 6. 게시 알림. 등록 중 회원 전체에 한 문장으로 한 건씩 만든다. 부르기 전에 센터를 잠갔으므로 그 뒤에 끝난 승인·연결 끊기는 기다린다.
set role gym_notify;
create function core.notify_announcement(p_center_id uuid, p_announcement_id uuid) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_title text;
  n integer;
begin
  select a.title into v_title from app.announcements a where a.center_id = p_center_id and a.id = p_announcement_id;
  if v_title is null then
    raise exception 'notify_announcement: 공지가 없음' using errcode = '22023';
  end if;
  insert into app.notifications (member_id, center_id, kind, event_key, title, body, announcement_id)
  select cm.member_id, p_center_id, 'announcement', 'announcement:' || p_announcement_id::text, '새 공지',
         case when pg_catalog.char_length(v_title) > 60 then pg_catalog.left(v_title, 59) || '…' else v_title end, p_announcement_id
    from app.center_members cm where cm.center_id = p_center_id and cm.status = 'active' and cm.member_id is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function core.notify_announcement(uuid,uuid) from public;
grant execute on function core.notify_announcement(uuid,uuid) to gym_command_exec;
reset role;

-- 7. 실행.
set role gym_command_exec;
create function core.publish_announcement(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v uuid;
begin
  perform core.check_length(p_arguments ->> 'title', 100);
  perform core.check_length(p_arguments ->> 'body', 5000);
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  insert into app.announcements (center_id, admin_id, app_action_id, title, body, is_pinned, published_at)
  values (p_center_id, p_admin_id, core.app_action(p_center_id, p_admin_id), p_arguments ->> 'title', p_arguments ->> 'body',
          (p_arguments ->> 'is_pinned')::boolean, p_now)
  returning id into v;
  perform core.notify_announcement(p_center_id, v);
  return v;
end $$;
revoke all on function core.publish_announcement(uuid,uuid,timestamptz,jsonb) from public;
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
  elsif q.operation = 'publish_announcement' then
    v_ref := core.publish_announcement(q.center_id, v_admin_id, q.received_at, q.arguments);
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
                         'change_capacity', 'cancel_class', 'publish_announcement') then 'admin'
    when p_operation in ('mark_read', 'mark_all_read') then 'inbox'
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
    if v_kind = 'inbox' then
      -- 29·30: 원 호출의 선택 센터 C(전역 예외만 볼 때는 null). C 를 보냈으면 28 처럼 현재 등록이 있어야 한다.
      if p_center_id is not null then
        perform 1 from private.check_actor(p_now, 'registered', p_center_id);
      end if;
      v_hash := private.command_input_hash(private.read_input(p_operation, p_center_id, p_input));
    elsif v_kind in ('member_center', 'disconnect') then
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
    when p_operation = 'publish_announcement' then 'announcement_id'
    when p_operation = 'mark_read' then 'notification_id'
    when p_operation = 'update_profile' then 'member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

-- 9. 관리자 26·27. 정지한 센터에서도 본다. 다른 센터의 공지와 없는 공지는 똑같이 GA004다.
set role gym_notice_read;
create function private.list_center_announcements(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.center_reader(t,c,'list_announcements');
  return (select coalesce(jsonb_agg(jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at)) order by a.is_pinned desc,a.published_at desc,a.id),'[]'::jsonb)
    from app.announcements a where a.center_id=c);
end $$;
create function private.get_center_announcement(t timestamptz,c uuid,g uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare data jsonb;
begin
  perform private.center_reader(t,c,'list_announcements');
  select jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at),'body',a.body) into data
    from app.announcements a where a.center_id=c and a.id=g;
  if data is null then raise exception '공지 없음' using errcode='GA004'; end if;
  return data;
end $$;
revoke all on function private.list_center_announcements(timestamptz,uuid),private.get_center_announcement(timestamptz,uuid,uuid) from public;
grant execute on function private.list_center_announcements(timestamptz,uuid),private.get_center_announcement(timestamptz,uuid,uuid) to gym_app;
reset role;

-- 10. 회원 26·27. 등록을 먼저, 센터 상태를 그다음에 본다. 정지한 센터에서는 있는 공지와 없는 공지가 똑같이 GA005다.
set role gym_booking_read;
create function private.list_announcements(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform 1 from private.check_actor(t,'registered',c);
  if not private.member_center_active(c) then raise exception '지금 열 수 없는 공지' using errcode='GA005'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at)) order by a.is_pinned desc,a.published_at desc,a.id),'[]'::jsonb)
    from app.announcements a where a.center_id=c);
end $$;
create function private.get_announcement(t timestamptz,c uuid,g uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare data jsonb;
begin
  perform 1 from private.check_actor(t,'registered',c);
  if not private.member_center_active(c) then raise exception '지금 열 수 없는 공지' using errcode='GA005'; end if;
  select jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at),'body',a.body) into data
    from app.announcements a where a.center_id=c and a.id=g;
  if data is null then raise exception '공지 없음' using errcode='GA004'; end if;
  return data;
end $$;
revoke all on function private.list_announcements(timestamptz,uuid),private.get_announcement(timestamptz,uuid,uuid) from public;
grant execute on function private.list_announcements(timestamptz,uuid),private.get_announcement(timestamptz,uuid,uuid) to gym_app;
reset role;

-- 11. 29·30. 표시 범위는 28과 같다: 30일 미만이면서 모든 센터의 등록 결과, C를 고르면 그 센터의 일반 알림까지. 정지는 보지 않는다.
set role gym_inbox_write;
create function private.mark_notifications(t timestamptz,op text,c uuid,f uuid,r uuid) returns uuid
  language plpgsql volatile security invoker set search_path='' as $$
declare
  required text:=case when c is null then 'member' else 'registered' end;
  a record;
  digest bytea;
  prev record;
  seen uuid[];
begin
  select * into a from private.check_actor(t,required,c);
  if r is null then raise exception '요청 키 누락' using errcode='GA002'; end if;
  digest:=private.command_input_hash(private.read_input(op,c,
    case op when 'mark_read' then jsonb_build_object('notification_id',f) else '{}' end));
  if op='mark_all_read' then
    -- 잠금을 기다리기 전에 보이던 미읽음만 고른다. 기다리는 동안 확정된 알림은 아직 보여 준 적이 없으므로 건드리지 않는다.
    select array_agg(n.id) into seen from app.notifications n
     where n.member_id=a.member_id and n.read_at is null and n.created_at>t-interval '30 days'
       and (n.kind in ('registration','disconnected') or n.center_id=c);
  end if;
  perform private.lock_request_key('member',a.member_id,op,r);
  -- 같은 회원의 읽음·탈퇴·센터 순서 변경과 줄을 세운다. 센터는 잠그지 않는다.
  perform 1 from app.members m where m.id=a.member_id for no key update;
  perform 1 from private.check_actor(t,required,c) x where x.member_id=a.member_id;
  if not found then raise exception '주체 변경' using errcode='GA001'; end if;
  select * into prev from private.resolve_result('member',a.member_id,op,r,digest);
  if found then
    if prev.state='CONFLICT' then raise exception '같은 요청 키의 다른 입력' using errcode='GA006'; end if;
    return prev.result_ref;
  end if;
  if op='mark_read' then
    perform 1 from app.notifications n where n.id=f and n.member_id=a.member_id and n.created_at>t-interval '30 days'
      and (n.kind in ('registration','disconnected') or n.center_id=c);
    if not found then raise exception '알림 없음' using errcode='GA004'; end if;
    update app.notifications n set read_at=t where n.id=f and n.read_at is null;
  else
    update app.notifications n set read_at=t where n.id=any(seen) and n.read_at is null;
  end if;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values('member',a.member_id,op,r,digest,'OK',f);
  return f;
end $$;
create function private.mark_read(t timestamptz,c uuid,f uuid,r uuid) returns uuid
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
begin
  return private.mark_notifications(t,'mark_read',c,f,r);
end $$;
create function private.mark_all_read(t timestamptz,c uuid,r uuid) returns void
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
begin
  perform private.mark_notifications(t,'mark_all_read',c,null,r);
end $$;
revoke all on function private.mark_notifications(timestamptz,text,uuid,uuid,uuid),private.mark_read(timestamptz,uuid,uuid,uuid),
  private.mark_all_read(timestamptz,uuid,uuid) from public;
grant execute on function private.mark_read(timestamptz,uuid,uuid,uuid),private.mark_all_read(timestamptz,uuid,uuid) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_booking_read, gym_activity_read,
  gym_notice_read, gym_inbox_write;
revoke create on schema core from gym_command_exec, gym_notify;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_actor_check, gym_notify, gym_command_accept, gym_command_exec, gym_result_read, '
    'gym_booking_read, gym_activity_read, gym_notice_read, gym_inbox_write to %I with inherit false, set false',current_user);
end $$;
