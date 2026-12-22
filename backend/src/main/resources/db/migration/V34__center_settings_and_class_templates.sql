-- V34. 센터 설정(Y7 조회, 39 변경)과 수업 템플릿(TM1 목록, TM2 등록, TM3 수정, TM4 삭제).
-- · Y7·39는 최고 관리자와 센터를 고른 앱 관리자만, 템플릿은 class_manage 코치도 쓴다. 중요 변경(U50)이 아니라 사유가 없다.
-- · 39는 11의 다섯 값만 바꾼다. 수업은 개설할 때 값을 복사해 갖고 있으므로 이미 개설한 수업은 그대로다. 39와 41은 센터 잠금으로 순서가 정해진다.
-- · 템플릿은 개설 화면을 채우는 값일 뿐이라 수업과 이어지지 않는다. 지우면 행을 없애고 이력에는 지웠다는 사실만 남긴다.
-- · 두 조회의 소유자는 Y6과 같은 gym_class_list다. 새 역할은 없다.
-- · 출석 담당 코치가 자기 53의 결과를 X8로 읽지 못하던 정책을 고친다.
-- 이미 있던 함수는 V20·V33의 본문에 필요한 줄만 더했다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_activity_read, gym_class_list '
    'to %I with inherit false, set true',current_user);
end $$;

-- 1. 40 class_templates(변경형).
set role gym_deploy;
grant create on schema private to gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_activity_read, gym_class_list;
grant create on schema core to gym_command_exec;
create table app.class_templates (
  id uuid not null default gen_random_uuid() primary key,
  center_id uuid not null references app.centers(id) on delete restrict,
  class_type_id uuid not null,
  name text not null,
  title text not null,
  description text not null,
  instructor_name text,
  duration_minutes integer not null,
  capacity integer not null,
  wait_capacity integer,
  is_visible boolean not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  foreign key (center_id,class_type_id) references app.class_types(center_id,id) on delete restrict,
  constraint class_templates_name_check check (btrim(name)<>'' and char_length(name)<=100),
  constraint class_templates_title_check check (btrim(title)<>'' and char_length(title)<=100),
  constraint class_templates_description_check check (char_length(description)<=2000),
  constraint class_templates_instructor_check check (btrim(instructor_name)<>'' and char_length(instructor_name)<=50),
  constraint class_templates_duration_check check (duration_minutes between 1 and 1440),
  constraint class_templates_capacity_check check (capacity>=1 and wait_capacity>=0)
);
comment on table app.class_templates is '40 수업 템플릿(변경형). 개설 화면을 채우는 값이며 수업은 이 표를 가리키지 않는다';
create index class_templates_list_idx on app.class_templates (center_id,name collate "C",id);
create trigger class_templates_set_row_timestamps before insert or update on app.class_templates
  for each row execute function private.set_row_timestamps();
alter table app.class_templates enable row level security;
alter table app.class_templates force row level security;
revoke all on app.class_templates from public;

alter table private.center_actions drop constraint center_actions_operation_check,
  add constraint center_actions_operation_check check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','update_class','change_capacity','cancel_class','issue_pass','revoke_pass',
    'change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance',
    'publish_announcement','update_center_settings','create_class_template','update_class_template','delete_class_template',
    'create_center','edit_center','suspend_center','resume_center'));
alter policy command_results_result_read_select on app.command_results using (
  (actor_kind='member' and actor_id in (select m.id from app.members m))
  or (actor_kind='admin' and exists(select 1 from app.center_admins a where a.id=command_results.actor_id
    and private.business_access(statement_timestamp(),a.center_id,command_results.operation)=a.id))
  or (actor_kind='app_admin' and actor_id=(select r.qualification_id from private.app_business_reader() r)
    and operation in ('approve_join','reject_join','admin_disconnect','create_class_type','create_class','update_class','change_capacity',
      'cancel_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_create_hold','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait','set_attendance','publish_announcement',
      'update_center_settings','create_class_template','update_class_template','delete_class_template')));
-- 회원 조회·수업 관리·공지 관리가 모두 없는 출석 담당 코치도 자기 53의 결과를 찾게 한다. 결과 행은 위 정책이 동작별 권한으로 다시 거른다.
alter policy admin_reads_results on app.center_admins using (revoked_at is null
  and (private.business_access(statement_timestamp(),center_id,'get_center_member')=id
    or private.business_access(statement_timestamp(),center_id,'create_class')=id
    or private.business_access(statement_timestamp(),center_id,'publish_announcement')=id
    or private.business_access(statement_timestamp(),center_id,'set_attendance')=id));

-- 39: 접수한 센터의 다섯 값만.
grant update(open_before_min,book_before_min,cancel_before_min,remind_before_min,wait_capacity) on app.center_settings to gym_command_exec;
alter policy center_settings_exec_select on app.center_settings
  using (center_id in (select q.center_id from private.pending_commands q where q.operation in ('create_class','update_center_settings')));
create policy center_settings_exec_update on app.center_settings for update to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='update_center_settings'));

-- TM2~4: 등록은 접수한 센터에, 수정·삭제는 접수한 템플릿 하나에만.
grant select(id,center_id),insert(center_id,class_type_id,name,title,description,instructor_name,duration_minutes,capacity,wait_capacity,is_visible),
  update(class_type_id,name,title,description,instructor_name,duration_minutes,capacity,wait_capacity,is_visible),delete
  on app.class_templates to gym_command_exec;
create policy class_templates_exec_select on app.class_templates for select to gym_command_exec
  using (center_id in (select q.center_id from private.pending_commands q
    where q.operation in ('create_class_template','update_class_template','delete_class_template')));
create policy class_templates_exec_insert on app.class_templates for insert to gym_command_exec
  with check (center_id in (select q.center_id from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='create_class_template'));
create policy class_templates_exec_update on app.class_templates for update to gym_command_exec
  using ((center_id,id::text) in (select q.center_id,q.arguments->>'class_template_id' from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='update_class_template'));
create policy class_templates_exec_delete on app.class_templates for delete to gym_command_exec
  using ((center_id,id::text) in (select q.center_id,q.arguments->>'class_template_id' from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='delete_class_template'));
-- 이미 지운 템플릿(GA005)과 없는 템플릿(GA004)을 가를 때 그 센터의 삭제 기록만 본다.
grant select(center_id,operation,target_id) on private.center_actions to gym_command_exec;
create policy center_action_deleted_template on private.center_actions for select to gym_command_exec
  using (operation='delete_class_template' and center_id in (select q.center_id from private.pending_commands q
    where q.operation in ('update_class_template','delete_class_template')));

-- 조회: 현재 세션에서 확인한 센터 하나.
grant select(center_id,open_before_min,book_before_min,cancel_before_min,remind_before_min,wait_capacity) on app.center_settings to gym_class_list;
create policy class_list on app.center_settings for select to gym_class_list
  using (center_id=(select private.reading_center('get_center_settings')));
grant select(id,center_id,class_type_id,name,title,description,instructor_name,duration_minutes,capacity,wait_capacity,is_visible)
  on app.class_templates to gym_class_list;
create policy class_list on app.class_templates for select to gym_class_list
  using (center_id=(select private.reading_center('list_class_templates')));
grant select(id,center_id,name) on app.class_templates to gym_activity_read;
create policy activity_read on app.class_templates for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));

-- 2. 접수와 X8이 함께 쓰는 입력 정규화. 새 네 동작은 관리자 전용이라 여기서 끝낸다. 글자 수 상한은 실행 때 본다.
create or replace function private.business_arguments(op text,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  keys text[]:=case op
    when 'update_center_settings' then array['open_before_min','book_before_min','cancel_before_min','remind_before_min','wait_capacity']
    when 'delete_class_template' then array['class_template_id']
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
    raise exception '설정·템플릿 입력 키' using errcode='GA002';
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
  foreach k in array array['class_template_id','class_type_id'] loop
    if k=any(keys) then
      if jsonb_typeof(args->k)<>'string' then raise exception '템플릿 ID 형식' using errcode='GA002'; end if;
      v:=v||jsonb_build_object(k,((args->>k)::uuid)::text);
    end if;
  end loop;
  if op='delete_class_template' then return v; end if;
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
  raise exception '템플릿 ID 형식' using errcode='GA002';
end $$;

-- 3. Y9. 39의 대상은 센터, TM2~4의 대상은 템플릿이다. 코치는 class_manage도 있어야 템플릿 이름과 ID를 본다.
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
    ('update_center_settings','center'),('create_class_template','classTemplate'),('update_class_template','classTemplate'),
    ('delete_class_template','classTemplate')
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
    -- 코치는 계정 대상을 보지 못하고, 신청·수업·공지·템플릿은 해당 조회 권한이 더 있어야 한다.
    select e.*,o.target_type,case
        when o.target_type='account' then v.full_view
        when o.target_type='application' then 'application_manage'=any(v.permissions)
        when o.target_type='class' then 'schedule_read'=any(v.permissions)
        when o.target_type='announcement' then 'notice_read'=any(v.permissions)
        when o.target_type='classTemplate' then 'class_manage'=any(v.permissions)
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
    -- 지운 템플릿은 행이 없어 등록·수정·삭제 기록 모두 이름과 ID가 나오지 않는다.
    left join app.class_templates form on y.shown and y.target_type='classTemplate' and form.id=y.target_id
    cross join lateral (select
      coalesce(gym.id,who.id,link.request_id,case when y.target_type='member' then person.id end,hold.id,pass.id,kind.id,booking.id,lesson.id,notice.id,form.id) as id,
      coalesce(gym.name,who.login_id,case when y.target_type='member' then person.name end,pass.name,kind.name,notice.title,form.name,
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
       when op in ('create_class_type','create_class','update_class','cancel_class','list_class_templates',
                   'create_class_template','update_class_template','delete_class_template')
         then m.role='head' or 'class_manage'=any(m.permissions)
       when op in ('issue_pass','revoke_pass','admin_create_hold') then m.role='head' or 'pass_manage'=any(m.permissions)
       when op='set_attendance' then m.role='head' or 'attendance_write'=any(m.permissions)
       when op='list_announcements' then m.role='head' or 'notice_read'=any(m.permissions)
       when op='publish_announcement' then m.role='head' or 'notice_manage'=any(m.permissions)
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
      'list_announcements','publish_announcement','get_center_settings','list_class_templates',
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

-- 6. 실행. 처리 순서는 다른 센터 업무와 같다: 센터 잠금 → 자격 재확인 → 직원이면 정지 확인 → 대상 확인 → 저장.
set role gym_command_exec;
-- 39. 기대 버전을 받지 않아 나중 저장이 남는다(D-10). 다섯 값이 모두 지금과 같으면 입력 오류다.
create function core.update_center_settings(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  n record;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select * into strict n from pg_catalog.jsonb_to_record(p_arguments)
    as x(open_before_min integer, book_before_min integer, cancel_before_min integer, remind_before_min integer, wait_capacity integer);
  update app.center_settings s set open_before_min = n.open_before_min, book_before_min = n.book_before_min,
         cancel_before_min = n.cancel_before_min, remind_before_min = n.remind_before_min, wait_capacity = n.wait_capacity
   where s.center_id = p_center_id
     and (s.open_before_min, s.book_before_min, s.cancel_before_min, s.remind_before_min, s.wait_capacity)
         is distinct from (n.open_before_min, n.book_before_min, n.cancel_before_min, n.remind_before_min, n.wait_capacity);
  if not found then
    if exists (select 1 from app.center_settings s where s.center_id = p_center_id) then
      raise exception 'update_center_settings: 같은 값' using errcode = 'GA002';
    end if;
    raise exception 'update_center_settings: 센터 설정 없음';
  end if;
  return p_center_id;
end $$;

-- TM3·TM4의 대상. 다른 센터와 없는 템플릿은 같은 오류이고, 이 센터에서 지운 템플릿만 상태 변경으로 알린다.
create function core.require_class_template(p_center_id uuid, p_id uuid) returns void
  language plpgsql stable security invoker set search_path = '' as $$
begin
  if exists (select 1 from app.class_templates f where f.center_id = p_center_id and f.id = p_id) then
    return;
  elsif exists (select 1 from private.center_actions x where x.center_id = p_center_id and x.operation = 'delete_class_template'
                   and x.target_id = p_id) then
    raise exception 'class_template: 이미 지움' using errcode = 'GA005';
  end if;
  raise exception 'class_template: 다른 센터 또는 없는 템플릿' using errcode = 'GA004';
end $$;

-- TM2·TM3. 입력에 템플릿 ID가 없으면 등록, 있으면 아홉 값 전부를 바꾼다. 값이 그대로여도 42처럼 성공한다.
create function core.save_class_template(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  n record;
begin
  select * into strict n from pg_catalog.jsonb_to_record(p_arguments)
    as x(class_template_id uuid, class_type_id uuid, name text, title text, description text, instructor_name text,
         duration_minutes integer, capacity integer, wait_capacity integer, is_visible boolean);
  perform core.check_length(n.name, 100);
  perform core.check_length(n.title, 100);
  perform core.check_length(n.description, 2000);
  perform core.check_length(n.instructor_name, 50);
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  if n.class_template_id is not null then
    perform core.require_class_template(p_center_id, n.class_template_id);
  end if;
  if not exists (select 1 from app.class_types k where k.center_id = p_center_id and k.id = n.class_type_id) then
    raise exception 'class_template: 다른 센터 또는 없는 종류' using errcode = 'GA004';
  end if;
  if n.class_template_id is null then
    insert into app.class_templates (center_id, class_type_id, name, title, description, instructor_name, duration_minutes,
                                     capacity, wait_capacity, is_visible)
    values (p_center_id, n.class_type_id, n.name, n.title, n.description, n.instructor_name, n.duration_minutes, n.capacity,
            n.wait_capacity, n.is_visible)
    returning id into n.class_template_id;
  else
    update app.class_templates f set class_type_id = n.class_type_id, name = n.name, title = n.title, description = n.description,
           instructor_name = n.instructor_name, duration_minutes = n.duration_minutes, capacity = n.capacity,
           wait_capacity = n.wait_capacity, is_visible = n.is_visible
     where f.id = n.class_template_id;
    if not found then raise exception 'class_template: 저장 실패'; end if;
  end if;
  return n.class_template_id;
end $$;

-- TM4. 행을 없앤다. 개설한 수업은 템플릿을 가리키지 않으므로 그대로다.
create function core.delete_class_template(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v uuid := (p_arguments ->> 'class_template_id')::uuid;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  perform core.require_class_template(p_center_id, v);
  delete from app.class_templates f where f.id = v;
  if not found then raise exception 'class_template: 삭제 실패'; end if;
  return v;
end $$;
revoke all on function core.update_center_settings(uuid,uuid,timestamptz,jsonb),core.require_class_template(uuid,uuid),
  core.save_class_template(uuid,uuid,timestamptz,jsonb),core.delete_class_template(uuid,uuid,timestamptz,jsonb) from public;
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
                         'change_capacity', 'cancel_class', 'publish_announcement',
                         'update_center_settings', 'create_class_template', 'update_class_template', 'delete_class_template') then 'admin'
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

-- 8. Y7·TM1. 정지한 센터에서도 본다. 설정이 없는 센터는 빈 값이 아니라 서버 오류다.
set role gym_class_list;
create function private.get_center_settings(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare data jsonb;
begin
  perform private.center_reader(t,c,'get_center_settings');
  select jsonb_build_object('openBeforeMin',s.open_before_min,'bookBeforeMin',s.book_before_min,'cancelBeforeMin',s.cancel_before_min,
      'remindBeforeMin',s.remind_before_min,'waitCapacity',s.wait_capacity) into data
    from app.center_settings s where s.center_id=c;
  if data is null then raise exception '센터 설정 없음'; end if;
  return data;
end $$;
create function private.list_class_templates(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.center_reader(t,c,'list_class_templates');
  return (select coalesce(jsonb_agg(jsonb_build_object('classTemplateId',f.id,'name',f.name,'classTypeId',f.class_type_id,'classTypeName',k.name,
      'title',f.title,'description',f.description,'instructorName',f.instructor_name,'durationMinutes',f.duration_minutes,
      'capacity',f.capacity,'waitCapacity',f.wait_capacity,'isVisible',f.is_visible) order by f.name collate "C",f.id),'[]'::jsonb)
    from app.class_templates f join app.class_types k on k.center_id=f.center_id and k.id=f.class_type_id where f.center_id=c);
end $$;
revoke all on function private.get_center_settings(timestamptz,uuid),private.list_class_templates(timestamptz,uuid) from public;
grant execute on function private.get_center_settings(timestamptz,uuid),private.list_class_templates(timestamptz,uuid) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_activity_read, gym_class_list;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_command_accept, gym_command_exec, gym_result_read, gym_activity_read, gym_class_list '
    'to %I with inherit false, set false',current_user);
end $$;
