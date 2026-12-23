-- V38. 게시한 공지의 수정(update_announcement)과 삭제(delete_announcement).
-- · 권한과 정지한 센터의 규칙은 54와 같다: notice_manage 코치, 최고 관리자, 센터를 고른 앱 관리자. 중요 변경(U50)이 아니라 사유가 없다.
-- · 수정은 제목·본문·고정 전부를 바꾸고 나중 저장이 남는다. 게시 시각과 처리자는 그대로이고 알림을 만들거나 고치지 않는다.
-- · 삭제는 제목과 본문을 지우고 행만 남긴다. 받은 알림(21)과 이력이 공지 ID를 가리키고, 회원이 그 알림을 눌렀을 때 지워진 공지임을 알려야 한다.
--   지운 뒤에는 어떤 조회에도 제목과 본문이 나오지 않고 되돌릴 수 없다.
-- · 27만 지워진 공지를 GA025(ANNOUNCEMENT_DELETED)로 구별한다. 등록·정지·권한을 먼저 본 뒤다.
-- · 아직 보내지 않은 푸시는 준비 단계에서, 이미 보낸 신호의 E6·E7은 읽을 때 지워진 공지를 거른다. 삭제가 24를 잠그지 않는다.
-- 이미 있던 함수는 V33 조회 넷, V34 업무 함수 여섯, V37 push_receivable·get_command_result의 본문에 필요한 줄만 더했다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_notice_read, gym_booking_read '
    'to %I with inherit false, set true',current_user);
end $$;

-- 1. 20 announcements를 추가형에서 변경형으로 바꾼다.
set role gym_deploy;
grant create on schema private to gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_notice_read, gym_booking_read;
grant create on schema core to gym_command_exec;
alter table app.announcements add column updated_at timestamptz, add column deleted_at timestamptz;
-- 강제 RLS 때문에 소유자의 UPDATE는 기존 행을 보지 못한다. 열을 다시 쓰면서 채운다.
alter table app.announcements alter column updated_at type timestamptz using created_at;
alter table app.announcements alter column updated_at set not null, alter column title drop not null, alter column body drop not null,
  add constraint announcements_deleted_check check (num_nonnulls(title,body)=case when deleted_at is null then 2 else 0 end);
create trigger announcements_set_row_timestamps before insert or update on app.announcements
  for each row execute function private.set_row_timestamps();
comment on table app.announcements is '20 공지(변경형). 지우면 제목과 본문을 비우고 deleted_at을 적는다. 되돌리지 않는다';

alter table private.center_actions drop constraint center_actions_operation_check,
  add constraint center_actions_operation_check check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','update_class','change_capacity','cancel_class','issue_pass','revoke_pass',
    'change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance',
    'publish_announcement','update_announcement','delete_announcement',
    'update_center_settings','create_class_template','update_class_template','delete_class_template',
    'create_center','edit_center','suspend_center','resume_center'));
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id))
  or (actor_kind='app_admin' and actor_id=(select r.qualification_id from private.app_business_reader() r)
    and operation in ('approve_join','reject_join','admin_disconnect','create_class_type','create_class','update_class','change_capacity',
      'cancel_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance','publish_announcement','update_announcement','delete_announcement',
      'update_center_settings','create_class_template','update_class_template','delete_class_template')));

-- 실행: 접수한 공지 하나만 고친다. 지운 행은 다시 고치지 못하고, 지우는 것은 삭제 동작만 할 수 있다. 제목과 본문은 읽지 못한다.
grant select(deleted_at),update(title,body,is_pinned,deleted_at) on app.announcements to gym_command_exec;
alter policy announcements_exec_select on app.announcements
  using (center_id in (select q.center_id from private.pending_commands q
    where q.operation in ('publish_announcement','update_announcement','delete_announcement')));
create policy announcements_exec_update on app.announcements for update to gym_command_exec
  using (deleted_at is null and (center_id,id::text) in (select q.center_id,q.arguments->>'announcement_id' from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation in ('update_announcement','delete_announcement')))
  with check ((center_id,id::text) in (select q.center_id,q.arguments->>'announcement_id' from private.pending_commands q
    where q.actor_kind in ('admin','app_admin')
      and q.operation=case when deleted_at is null then 'update_announcement' else 'delete_announcement' end));

-- 조회: 27은 지웠는지 보고, 이력은 지운 공지를 보지 못해 등록·수정·삭제 기록 모두 ID와 제목이 나오지 않는다(지운 템플릿과 같다).
grant select(deleted_at) on app.announcements to gym_notice_read, gym_booking_read;
alter policy activity_read on app.announcements using (deleted_at is null and center_id=(select private.activity_center(false)));
-- 푸시: 지우지 않은 공지가 있는지만 본다.
grant select(announcement_id) on app.notifications to gym_push_prepare;
grant select(id) on app.announcements to gym_push_prepare, gym_push_read, gym_push_resume;
create policy announcements_push on app.announcements for select to gym_push_prepare, gym_push_read, gym_push_resume using (deleted_at is null);
create or replace function private.push_receivable(t timestamptz,p_outbox_id uuid) returns boolean
  language sql stable security invoker set search_path='' as $$
  select exists(select 1 from app.push_outbox q
      join app.notifications n on n.id=q.notification_id and n.member_id=q.member_id
      join app.members m on m.id=q.member_id
      join app.push_devices d on d.id=q.device_id and d.member_id=q.member_id
      join private.auth_sessions s on s.id=d.session_id and s.account_id=m.auth_user_id and s.audience='member_app'
      left join app.notification_preferences p on p.member_id=q.member_id and p.kind=n.kind
    where q.id=p_outbox_id and m.push_enabled and coalesce(p.enabled,true) and t<s.expires_at
      and n.created_at>t-interval '720 hours' and (n.push_before is null or t<n.push_before)
      and (n.kind in ('registration','disconnected')
        or exists(select 1 from app.center_members c where c.center_id=n.center_id and c.member_id=q.member_id and c.status='active'))
      and (n.kind<>'announcement' or exists(select 1 from app.announcements a where a.id=n.announcement_id)))
$$;

-- 2. 접수와 X8이 함께 쓰는 입력 정규화. 형식은 54와 같고 글자 수 상한은 실행 때 본다.
create or replace function private.business_arguments(op text,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  keys text[]:=case op
    when 'update_center_settings' then array['open_before_min','book_before_min','cancel_before_min','remind_before_min','wait_capacity']
    when 'delete_class_template' then array['class_template_id']
    when 'update_announcement' then array['announcement_id','title','body','is_pinned']
    when 'delete_announcement' then array['announcement_id']
    when 'create_class_template' then array['name','class_type_id','title','description','instructor_name','duration_minutes','capacity',
      'wait_capacity','is_visible']
    when 'update_class_template' then array['class_template_id','name','class_type_id','title','description','instructor_name',
      'duration_minutes','capacity','wait_capacity','is_visible'] end;
  k text;
  v jsonb:='{}';
begin
  if op='admin_cancel_booking' and args ?| array['cancel_review','warning_confirmed'] then
    if jsonb_typeof(args->'cancel_review') is distinct from 'string'
       or (args->>'cancel_review') collate "C" !~ '^[a-f0-9]{64}$'
       or jsonb_typeof(args->'warning_confirmed') is distinct from 'boolean' then
      raise exception '취소 대조값과 경고 확인값 필요' using errcode='GA002';
    end if;
    return private.command_arguments(op,args - 'cancel_review' - 'warning_confirmed')
        || jsonb_build_object('cancel_review',args->'cancel_review','warning_confirmed',args->'warning_confirmed');
  end if;
  if keys is null then return private.command_arguments(op,args); end if;
  -- 강사와 대기 정원은 생략할 수 있다. 생략은 null과 같은 요청이라 먼저 채워 원 호출과 X8의 해시를 맞춘다.
  if op in ('create_class_template','update_class_template') and jsonb_typeof(args)='object' then
    args:='{"instructor_name":null,"wait_capacity":null}'::jsonb||args;
  end if;
  if jsonb_typeof(args) is distinct from 'object' or not args ?& keys or args-keys<>'{}' then
    raise exception '설정·템플릿·공지 입력 키' using errcode='GA002';
  end if;
  if op='update_center_settings' then
    foreach k in array keys loop
      v:=v||jsonb_build_object(k,private.json_integer(args->k,case k when 'remind_before_min' then 1 else 0 end,false));
    end loop;
    if (v->>'open_before_min')::integer<=(v->>'book_before_min')::integer then
      raise exception '예약 오픈은 예약 마감보다 빨라야 함' using errcode='GA002';
    end if;
    return v;
  end if;
  foreach k in array array['class_template_id','class_type_id','announcement_id'] loop
    if k=any(keys) then
      if jsonb_typeof(args->k)<>'string' then raise exception '대상 ID 형식' using errcode='GA002'; end if;
      v:=v||jsonb_build_object(k,((args->>k)::uuid)::text);
    end if;
  end loop;
  if op in ('delete_class_template','delete_announcement') then return v; end if;
  if op='update_announcement' then
    return v||private.command_arguments('publish_announcement',args-'announcement_id');
  end if;
  if jsonb_typeof(args->'name')<>'string' or jsonb_typeof(args->'title')<>'string' or jsonb_typeof(args->'description')<>'string'
     or jsonb_typeof(args->'instructor_name') not in ('string','null') or jsonb_typeof(args->'is_visible')<>'boolean'
     or private.blank_text(args->>'name') or private.blank_text(args->>'title')
     or (private.json_integer(args->'duration_minutes',1,false)#>>'{}')::integer>1440 then
    raise exception '템플릿 입력' using errcode='GA002';
  end if;
  -- 강사는 비울 수 있다(D-11). 생략·null·공백뿐인 값은 같은 뜻이라 null 하나로 저장한다.
  return v||jsonb_build_object('name',args->'name','title',args->'title','description',args->'description',
    'instructor_name',case when private.blank_text(coalesce(args->>'instructor_name','')) then null else args->>'instructor_name' end,
    'duration_minutes',private.json_integer(args->'duration_minutes',1,false),'capacity',private.json_integer(args->'capacity',1,false),
    'wait_capacity',private.json_integer(args->'wait_capacity',0,true),'is_visible',args->'is_visible');
exception when invalid_text_representation then
  raise exception '대상 ID 형식' using errcode='GA002';
end $$;

-- 3. Y9와 45의 동작.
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
    ('set_attendance','booking'),('publish_announcement','announcement'),
    ('update_announcement','announcement'),('delete_announcement','announcement'),
    ('update_center_settings','center'),('create_class_template','classTemplate'),('update_class_template','classTemplate'),
    ('delete_class_template','classTemplate')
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
       when op in ('create_class_type','create_class','update_class','cancel_class','list_class_templates',
                   'create_class_template','update_class_template','delete_class_template')
         then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass','admin_create_hold') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='set_attendance' then m.role='head' or 'attendance_write'=any(m.permissions)
       when op='list_announcements' then m.role='head' or 'notice_read'=any(m.permissions)
       when op in ('publish_announcement','update_announcement','delete_announcement') then m.role='head' or 'notice_manage'=any(m.permissions)
       when op='admin_cancel_booking' then m.role='head' or 'booking_manage'=any(m.permissions)
       when op in ('admin_disconnect','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_wait',
                   'change_capacity','get_center_settings','update_center_settings')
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
      'list_announcements','publish_announcement','update_announcement','delete_announcement','get_center_settings','list_class_templates',
      'update_center_settings','create_class_template','update_class_template','delete_class_template') then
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
                                      'set_attendance', 'update_class', 'change_capacity', 'cancel_class', 'publish_announcement',
                                      'update_announcement', 'delete_announcement',
                                      'update_center_settings', 'create_class_template', 'update_class_template', 'delete_class_template')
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

-- 6. 실행. 순서는 54와 같다: 센터 잠금 → 자격 재확인 → 직원이면 정지 확인 → 대상 확인 → 저장.
set role gym_command_exec;
-- 다른 센터와 없는 공지는 같은 오류이고, 이 센터에서 지운 공지만 상태 변경으로 알린다. 센터를 잠근 뒤에 부른다.
create function core.require_announcement(p_center_id uuid, p_id uuid) returns void
  language plpgsql stable security invoker set search_path = '' as $$
declare
  v_deleted boolean;
begin
  select a.deleted_at is not null into v_deleted from app.announcements a where a.center_id = p_center_id and a.id = p_id;
  if not found then
    raise exception 'announcement: 다른 센터 또는 없는 공지' using errcode = 'GA004';
  elsif v_deleted then
    raise exception 'announcement: 이미 지움' using errcode = 'GA005';
  end if;
end $$;
-- 값이 그대로여도 성공한다. 게시 시각이 그대로라 목록에서는 고정 여부만 순서를 바꾼다.
create function core.update_announcement(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v uuid := (p_arguments ->> 'announcement_id')::uuid;
begin
  perform core.check_length(p_arguments ->> 'title', 100);
  perform core.check_length(p_arguments ->> 'body', 5000);
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  perform core.require_announcement(p_center_id, v);
  update app.announcements a set title = p_arguments ->> 'title', body = p_arguments ->> 'body',
         is_pinned = (p_arguments ->> 'is_pinned')::boolean
   where a.id = v;
  if not found then raise exception 'announcement: 저장 실패'; end if;
  return v;
end $$;
create function core.delete_announcement(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v uuid := (p_arguments ->> 'announcement_id')::uuid;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  perform core.require_announcement(p_center_id, v);
  update app.announcements a set title = null, body = null, deleted_at = p_now where a.id = v;
  if not found then raise exception 'announcement: 삭제 실패'; end if;
  return v;
end $$;
revoke all on function core.require_announcement(uuid,uuid),core.update_announcement(uuid,uuid,timestamptz,jsonb),
  core.delete_announcement(uuid,uuid,timestamptz,jsonb) from public;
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
  elsif q.operation = 'update_announcement' then
    v_ref := core.update_announcement(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'delete_announcement' then
    v_ref := core.delete_announcement(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'update_center_settings' then
    v_ref := core.update_center_settings(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation in ('create_class_template', 'update_class_template') then
    v_ref := core.save_class_template(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'delete_class_template' then
    v_ref := core.delete_class_template(q.center_id, v_admin_id, q.received_at, q.arguments);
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
                         'admin_disconnect', 'revoke_pass', 'change_pass_end', 'adjust_uses', 'admin_create_hold', 'admin_cancel_hold',
                         'admin_book', 'admin_cancel_booking', 'admin_cancel_wait', 'set_attendance', 'update_class',
                         'change_capacity', 'cancel_class', 'publish_announcement', 'update_announcement', 'delete_announcement',
                         'update_center_settings', 'create_class_template', 'update_class_template', 'delete_class_template') then 'admin'
    when p_operation in ('mark_read', 'mark_all_read') then 'inbox'
    when p_operation = 'update_profile' then 'profile'
    when p_operation = 'set_push_preferences' then 'push'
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
      elsif v_kind = 'push' then
        v_hash := private.command_input_hash(private.push_preference_input(p_input));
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
    when p_operation in ('publish_announcement', 'update_announcement', 'delete_announcement') then 'announcement_id'
    when p_operation = 'update_center_settings' then 'center_id'
    when p_operation in ('create_class_template', 'update_class_template', 'delete_class_template') then 'class_template_id'
    when p_operation = 'mark_read' then 'notification_id'
    when p_operation = 'update_profile' then 'member_id'
    when p_operation = 'register_device' then 'device_id' end;
  return pg_catalog.jsonb_build_object('state', 'DONE', 'result',
    case when v_key is null or v_prev.result_ref is null then '{}'::jsonb
         else pg_catalog.jsonb_build_object(v_key, v_prev.result_ref) end);
end $$;
reset role;

-- 8. 26·27.
set role gym_notice_read;
create or replace function private.list_center_announcements(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.center_reader(t,c,'list_announcements');
  return (select coalesce(jsonb_agg(jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at)) order by a.is_pinned desc,a.published_at desc,a.id),'[]'::jsonb)
    from app.announcements a where a.center_id=c and a.deleted_at is null);
end $$;
create or replace function private.get_center_announcement(t timestamptz,c uuid,g uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  data jsonb;
  gone boolean;
begin
  perform private.center_reader(t,c,'list_announcements');
  select jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at),'body',a.body),a.deleted_at is not null into data,gone
    from app.announcements a where a.center_id=c and a.id=g;
  if data is null then raise exception '공지 없음' using errcode='GA004'; end if;
  if gone then raise exception '지워진 공지' using errcode='GA025'; end if;
  return data;
end $$;
reset role;
set role gym_booking_read;
create or replace function private.list_announcements(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform 1 from private.check_actor(t,'registered',c);
  if not private.member_center_active(c) then raise exception '지금 열 수 없는 공지' using errcode='GA005'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at)) order by a.is_pinned desc,a.published_at desc,a.id),'[]'::jsonb)
    from app.announcements a where a.center_id=c and a.deleted_at is null);
end $$;
create or replace function private.get_announcement(t timestamptz,c uuid,g uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  data jsonb;
  gone boolean;
begin
  perform 1 from private.check_actor(t,'registered',c);
  if not private.member_center_active(c) then raise exception '지금 열 수 없는 공지' using errcode='GA005'; end if;
  select jsonb_build_object('announcementId',a.id,'title',a.title,'isPinned',a.is_pinned,
      'publishedAt',private.utc_text(a.published_at),'body',a.body),a.deleted_at is not null into data,gone
    from app.announcements a where a.center_id=c and a.id=g;
  if data is null then raise exception '공지 없음' using errcode='GA004'; end if;
  if gone then raise exception '지워진 공지' using errcode='GA025'; end if;
  return data;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_notice_read, gym_booking_read;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_notice_read, gym_booking_read '
    'to %I with inherit false, set false',current_user);
end $$;
