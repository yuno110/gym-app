-- V21. U46~48. 직원의 A와 앱 관리자의 처리 사건을 분리한다.
-- 사유·전후 값과 외부 계약을 열기 전 단계. gym_app의 진입점 및 X8 권한은 그대로다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_link_read, gym_command_accept, gym_command_entry,
    gym_command_exec to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth, gym_link_read, gym_command_accept, gym_command_entry, gym_command_exec;
grant create on schema core to gym_command_exec;

-- 1. 39는 기존 7종에서만 처리자를 복원한다. 저장된 값을 유지한 채 생성식을 제거한다.
-- 회수 후 바뀐 37을 조인하지 않는다. 신규 쓰기는 발급자가 판정한 종류를 명시한다.
alter table private.staff_events add column actor_kind text generated always as
  (case when operation in ('issue_head','reset_head') then 'app_admin' else 'admin' end) stored;
alter table private.staff_events alter column actor_kind drop expression;
alter table private.staff_events alter column actor_kind set not null,
  add constraint staff_events_kind_check check (actor_kind in ('admin','app_admin')),
  add column staff_id uuid generated always as (case when actor_kind='admin' then actor_id end) stored,
  add foreign key (center_id,staff_id) references app.center_admins(center_id,id);
grant insert(actor_kind) on private.staff_events to gym_auth;
alter policy staff_event_add on private.staff_events with check (
  actor_account_id=(select user_id from private.request_actor())
  and private.staff_result_scope(actor_kind,actor_id,operation)
  and exists(select 1 from private.admin_memberships m where m.account_id=staff_events.target_id
    and m.center_id=staff_events.center_id and m.version=staff_events.version
    and m.role=case when operation in ('issue_head','reset_head') then 'head' else 'coach' end));

-- 2. 25의 보관 기간과 무관한 추가형 센터 업무 성공 이력. 39의 직원 계정 변경과 중복하지 않는다.
-- id는 거래 안에서 한 번 발행한 Q. 앱 관리자 사건만 아래 7곳의 참조 대상이 된다.
create table private.center_actions (
  id uuid primary key,
  center_id uuid not null references app.centers(id),
  actor_kind text not null check (actor_kind in ('admin','app_admin')),
  actor_account_id uuid not null references private.accounts(id),
  actor_id uuid not null, -- 04 A 또는 당시 37 qualification_id. 37은 재부여 때 같은 행을 갱신한다.
  operation text not null check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','issue_pass','revoke_pass','change_pass_end','adjust_uses',
    'admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance')),
  target_id uuid not null,
  occurred_at timestamptz not null,
  staff_id uuid generated always as (case when actor_kind='admin' then actor_id end) stored,
  app_action_id uuid generated always as (case when actor_kind='app_admin' then id end) stored,
  foreign key (center_id,staff_id) references app.center_admins(center_id,id),
  unique (center_id,app_action_id,operation,target_id)
);
create index center_actions_history on private.center_actions(center_id,occurred_at desc,id desc);
alter table private.center_actions enable row level security;
alter table private.center_actions force row level security;
revoke all on private.center_actions from public;
grant insert(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
  on private.center_actions to gym_command_exec;
create policy center_action_add on private.center_actions for insert to gym_command_exec with check (
  (id,center_id,actor_kind,actor_account_id,actor_id,operation,occurred_at) in
  (select q.id,q.center_id,q.actor_kind,q.auth_user_id,q.actor_id,q.operation,q.received_at
     from private.pending_commands q where q.xmin=pg_current_xact_id()::xid
       and (q.auth_user_id,q.session_id)=(select user_id,session_id from private.request_actor())));

-- 3. 기존 (C,A) FK 유지. 새 (C,사건,동작,대상) FK는 업무가 대상 ID를 정한 뒤
-- 같은 거래에서 이력을 추가할 수 있게 커밋 때 검사한다. 06·10과 14·19는 두 종류 모두 동일인만 허용한다.
alter table app.join_requests drop constraint join_requests_state_check,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then
    case status when 'approved' then 'approve_join' when 'rejected' then 'reject_join' end end) stored,
  add constraint join_requests_state_check check (
    (status='pending' and member_id is not null and resolved_at is null and admin_id is null and app_action_id is null)
    or (status in ('approved','rejected') and resolved_at is not null and num_nonnulls(admin_id,app_action_id)=1)),
  add foreign key (center_id,app_action_id,app_operation,id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred,
  add column approved_id uuid generated always as (case when status='approved' then id end) stored,
  add unique (approved_id,admin_id), add unique (approved_id,app_action_id);

alter table app.membership_links alter column admin_id drop not null,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then 'approve_join' end) stored,
  add check (num_nonnulls(admin_id,app_action_id)=1),
  add foreign key (center_id,app_action_id,app_operation,request_id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred,
  add foreign key (request_id,admin_id) references app.join_requests(approved_id,admin_id),
  add foreign key (request_id,app_action_id) references app.join_requests(approved_id,app_action_id);

alter table app.passes alter column issued_by drop not null,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then 'issue_pass' end) stored,
  add check (num_nonnulls(issued_by,app_action_id)=1),
  add foreign key (center_id,app_action_id,app_operation,id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred,
  add unique (id,issued_by), add unique (id,app_action_id);

alter table app.pass_holds drop constraint pass_holds_ended_by_check, drop constraint pass_holds_admin_check,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then 'admin_cancel_hold' end) stored,
  add constraint pass_holds_ended_by_check check (ended_by in ('member','admin','app_admin','system')),
  add constraint pass_holds_admin_check check (
    (ended_by is not distinct from 'admin') = (admin_id is not null)
    and (ended_by is not distinct from 'app_admin') = (app_action_id is not null)
    and (app_action_id is null or cancelled_at is not null)),
  add unique (id,app_action_id),
  add foreign key (center_id,app_action_id,app_operation,id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred;

-- 53은 아직 실행권을 열지 않는다. 앱 관리자의 확인과 정정은 같은 B의 출석 사건도 필요하다.
alter table app.bookings drop constraint bookings_attendance_set_check,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then 'set_attendance' end) stored,
  add constraint bookings_attendance_set_check check ((attendance is null)=(checked_at is null)
    and num_nonnulls(checked_by,app_action_id)=case when attendance is null then 0 else 1 end),
  add foreign key (center_id,app_action_id,app_operation,id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred;

alter table app.booking_events drop constraint booking_events_actor_check, drop constraint booking_events_transition_check,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then case
    when event_kind in ('create','promote') then 'admin_book'
    when event_kind='cancel' and from_status='waiting' then 'admin_cancel_wait'
    when event_kind='cancel' then 'admin_cancel_booking'
    when event_kind='attendance' then 'set_attendance' end end) stored,
  add constraint booking_events_actor_check check (actor_kind in ('member','admin','app_admin','system')
    and (actor_kind='admin')=(admin_id is not null) and (actor_kind='app_admin')=(app_action_id is not null)
    and (actor_kind<>'app_admin' or (app_operation is not null
      and (event_kind='create' or from_status is not null)
      and (event_kind<>'create' or to_status='confirmed')
      and (event_kind<>'cancel' or reason_code='admin_cancel')))),
  add foreign key (center_id,app_action_id,app_operation,booking_id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred,
  add unique (booking_id,app_action_id,new_attendance),
  add unique (booking_id,app_action_id),
  add constraint booking_events_transition_check check (case event_kind
    when 'create' then from_status is null and old_pass_id is null and to_status in ('waiting', 'confirmed')
                       and new_pass_id is not null and reason_code is null
                       and old_attendance is null and new_attendance is null
    when 'promote' then from_status = 'waiting' and to_status = 'confirmed' and old_pass_id is not null
                        and new_pass_id is not null and (actor_kind in ('admin','app_admin') or new_pass_id = old_pass_id)
                        and reason_code is null and old_attendance is null and new_attendance is null
    when 'cancel' then from_status in ('waiting', 'confirmed') and to_status = 'cancelled' and old_pass_id is not null
                       and new_pass_id is null and reason_code is not null
                       and old_attendance is null and new_attendance is null
    when 'expire' then from_status = 'waiting' and to_status = 'expired' and old_pass_id is not null
                       and new_pass_id is null and reason_code is not null
                       and old_attendance is null and new_attendance is null
    when 'attendance' then from_status = 'confirmed' and to_status = 'confirmed' and old_pass_id is not null
                           and new_pass_id is null and actor_kind in ('admin','app_admin') and new_attendance is not null
                           and reason_code is null
    else false end);
alter table app.bookings add foreign key (id,app_action_id,attendance)
  references app.booking_events(booking_id,app_action_id,new_attendance) deferrable initially deferred;

alter table app.pass_ledger drop constraint pass_ledger_actor_check, drop constraint pass_ledger_delta_check,
  add column app_action_id uuid,
  add column app_operation text generated always as (case when app_action_id is not null then case kind
    when 'issue' then 'issue_pass' when 'adjust' then 'adjust_uses' when 'change_end' then 'change_pass_end'
    when 'revoke' then 'revoke_pass' when 'debit' then 'admin_book' when 'refund' then 'admin_cancel_booking'
    when 'hold_cancel' then 'admin_cancel_hold' end end) stored,
  add column app_target_id uuid generated always as (case when app_action_id is not null
    then coalesce(booking_id,hold_id,pass_id) end) stored,
  add constraint pass_ledger_actor_check check (actor_kind in ('member','admin','app_admin','system')
    and (actor_kind='admin')=(admin_id is not null) and (actor_kind='app_admin')=(app_action_id is not null)
    and (actor_kind<>'app_admin' or (app_operation is not null
      and reason_code=case when kind='refund' then 'admin_cancel' else kind end))),
  add foreign key (center_id,app_action_id,app_operation,app_target_id)
    references private.center_actions(center_id,app_action_id,operation,target_id) deferrable initially deferred,
  add column issue_pass_id uuid generated always as (case when kind='issue' then pass_id end) stored,
  add foreign key (issue_pass_id,admin_id) references app.passes(id,issued_by),
  add foreign key (issue_pass_id,app_action_id) references app.passes(id,app_action_id),
  add foreign key (hold_id,app_action_id) references app.pass_holds(id,app_action_id),
  add foreign key (booking_id,app_action_id) references app.booking_events(booking_id,app_action_id),
  add constraint pass_ledger_delta_check check (case kind
    when 'issue' then actor_kind in ('admin','app_admin') and total_delta >= 0 and uses_delta = total_delta and cancels_delta >= 0
                      and hold_days_delta >= 0 and holds_delta >= 0
    when 'debit' then total_delta = 0 and uses_delta = -1 and cancels_delta = 0 and hold_days_delta = 0 and holds_delta = 0
    when 'refund' then total_delta = 0 and uses_delta = 1 and cancels_delta in (0, -1) and hold_days_delta = 0
                       and holds_delta = 0
    when 'cancel_use' then total_delta = 0 and uses_delta = 0 and cancels_delta = -1 and hold_days_delta = 0
                           and holds_delta = 0
    when 'adjust' then actor_kind in ('admin','app_admin') and note is not null and pg_catalog.length(pg_catalog.btrim(note)) > 0
                       and total_delta = uses_delta and total_delta <> 0 and cancels_delta = 0
                       and hold_days_delta = 0 and holds_delta = 0
    when 'hold' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta < 0 and holds_delta = -1
    when 'hold_cancel' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta > 0
                            and holds_delta = 1
    when 'hold_end' then total_delta = 0 and uses_delta = 0 and cancels_delta = 0 and hold_days_delta >= 0
                         and holds_delta = 0
    when 'change_end' then actor_kind in ('admin','app_admin') and total_delta = 0 and uses_delta = 0 and cancels_delta = 0
                           and hold_days_delta = 0 and holds_delta = 0
    when 'revoke' then actor_kind in ('admin','app_admin') and total_delta = 0 and uses_delta = 0 and cancels_delta = 0
                       and hold_days_delta = 0 and holds_delta = 0
    else false end);

-- 4. 앱 관리자는 별도 내부 접수에서만 인정한다. 37·38, 현재 A 동시 보유, 제한 세션은 거절한다.
alter table private.pending_commands drop constraint pending_commands_actor_kind_check,
  add constraint pending_commands_actor_kind_check check (actor_kind in ('member','admin','app_admin','system'));
reset role;
set role gym_auth;
create function private.app_business_actor(t timestamptz,c uuid,op text,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security definer set search_path='' as $$
begin
  account_id:=private.staff_actor(t);
  if c is null or op is null or op not in ('approve_join','reject_join','create_class_type','create_class',
      'issue_pass','admin_cancel_hold','admin_book','admin_cancel_wait') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select r.session_id,p.qualification_id into session_id,qualification_id
    from private.request_actor() r join private.app_admins p on p.account_id=r.user_id
    join app.centers b on b.id=c
   where p.revoked_at is null and p.granted_at<=t
     and not exists(select 1 from private.admin_memberships m where m.account_id=r.user_id)
     and not exists(select 1 from app.center_admins a where a.auth_user_id=r.user_id and a.revoked_at is null);
  if not found then raise exception '앱 관리자 자격 또는 대상 없음' using errcode='GA004'; end if;
end $$;
create function private.lock_app_business_actor(t timestamptz) returns void
  language plpgsql volatile security definer set search_path='' as $$
begin
  -- V19 자격 회수와 같은 U 잠금. S 잠금은 로그아웃·초기화와 직렬화한다.
  perform private.lock_account((select user_id from private.request_actor()));
  perform private.admin_actor(t,false);
end $$;
revoke all on function private.app_business_actor(timestamptz,uuid,text),
    private.lock_app_business_actor(timestamptz) from public;
grant execute on function private.app_business_actor(timestamptz,uuid,text) to gym_command_accept,gym_command_exec;
grant execute on function private.lock_app_business_actor(timestamptz) to gym_command_exec;

-- V19의 잠금·허용 범위와 반환값은 그대로 두고 39에 명시적으로 종류를 기록한다.
create or replace function private.staff_command(t timestamptz,op text,c uuid,r uuid,args jsonb,h text,
    out account_id uuid,out issued boolean)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  start_req record; q record; active_now boolean; next_version integer; action text;
  needs_hash boolean:=op in ('issue_head','reset_head','issue_coach','reset_coach','reactivate_coach');
begin
  select * into start_req from private.staff_request(t,op,c,r,args);
  if (h is not null)<>needs_hash or h='' then raise exception '발급값 오류' using errcode='GA002'; end if;
  perform private.lock_request_key(start_req.kind,start_req.actor,op,r);
  perform private.lock_account(least(start_req.issuer,start_req.target));
  if start_req.target is not null then
    perform private.lock_account(greatest(start_req.issuer,start_req.target));
  end if;
  perform private.admin_actor(t,false);
  perform 1 from app.centers b where b.id=start_req.center for no key update;
  if not found then raise exception '센터 접근 불가' using errcode='GA004'; end if;
  select * into q from private.staff_request(t,op,c,r,args);
  if q.actor<>start_req.actor then raise exception '주체 변경' using errcode='GA004'; end if;
  if q.previous is not null then
    account_id:=q.previous;
    issued:=false;
    return;
  end if;
  issued:=needs_hash;
  if q.target is null then
    account_id:=private.issue_center_admin(q.center,args->>'loginId',
        case when op='issue_head' then 'head' else 'coach' end,h,t);
    if op='issue_coach' then
      update private.admin_memberships m set permissions=q.perms where m.account_id=staff_command.account_id;
    end if;
    next_version:=1;
  else
    account_id:=q.target;
    select m.active into active_now from private.admin_memberships m where m.account_id=q.target and m.version=q.ver;
    if not found or active_now=(op='reactivate_coach') then
      raise exception '버전 또는 상태 변경' using errcode='GA005';
    end if;
    if op<>'replace_coach_permissions' then
      action:=case op when 'deactivate_coach' then 'deactivate' when 'reactivate_coach' then 'reactivate' else 'reset' end;
      perform private.reset_center_admin(q.center,q.target,action,h,t);
    end if;
    update private.admin_memberships m set permissions=coalesce(q.perms,m.permissions),version=m.version+1
      where m.account_id=q.target and m.version=q.ver returning m.version into next_version;
    if not found then raise exception '버전 변경' using errcode='GA005'; end if;
  end if;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values(q.kind,q.actor,op,r,q.digest,'OK',account_id);
  insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version)
    values(t,q.center,q.issuer,q.kind,q.actor,op,account_id,next_version);
end $$;
reset role;
set role gym_deploy;
-- 26의 필수 U·S·C 등은 V4 제약을 유지한다. 기존 접수 정책과 분리해 system 분기에서 U·S를 읽지 않는다.
create policy app_business_accept on private.pending_commands for insert to gym_command_accept
  with check (case when actor_kind='app_admin' then (auth_user_id,session_id,actor_id)=
    (select * from private.app_business_actor(received_at,center_id,operation)) else false end);
create policy app_business_context on private.pending_commands as restrictive for all to gym_command_exec
  using (case when actor_kind='app_admin' then xmin=pg_current_xact_id()::xid
    and (auth_user_id,session_id)=(select user_id,session_id from private.request_actor()) else true end)
  with check (actor_kind<>'app_admin');

-- 기존 25 선택·삽입은 26의 (종류,ID,동작,R)과 일치해야 한다. 앱 관리자 결과는 X8에 추가하지 않는다.
-- 06 삭제 때의 거절 결과 참조 정리만 예외로 유지한다.
grant select(app_action_id) on app.join_requests,app.membership_links to gym_link_read;
grant update(app_action_id) on app.join_requests,app.pass_holds to gym_command_exec;
grant insert(app_action_id) on app.membership_links,app.passes,app.booking_events,app.pass_ledger to gym_command_exec;
-- N 잠금과 프로필 검토는 해당 C·J로 한정한다. 기존 해제용 정책은 건드리지 않는다.
alter policy members_exec_select on app.members
  using (id in (select q.actor_id from private.pending_commands q where q.actor_kind = 'member')
         or id in (select j.member_id from app.join_requests j join private.pending_commands q
                     on q.actor_kind in ('admin','app_admin') and q.operation in ('approve_join','reject_join')
                    and q.center_id = j.center_id
                    and j.id::text = q.arguments ->> 'join_request_id'));
alter policy members_exec_lock on app.members
  using (id in (select q.actor_id from private.pending_commands q where q.actor_kind = 'member')
         or id in (select j.member_id from app.join_requests j join private.pending_commands q
                     on q.actor_kind in ('admin','app_admin') and q.operation in ('approve_join','reject_join')
                    and q.center_id = j.center_id
                    and j.id::text = q.arguments ->> 'join_request_id'))
  with check (false);

-- 06의 재신청 때 기존 거절 카드 종료가 가능해야 한다. 결정자·승인 이력에는 같은 Q만 쓴다.
create policy join_decision_scope on app.join_requests as restrictive for update to gym_command_exec
  using (true) with check (
    (status='rejected' and rejection_card_ended_at is not null and (center_id,member_id) in
      (select q.center_id,q.actor_id from private.pending_commands q
        where q.actor_kind='member' and q.operation='request_join'))
    or (center_id,id::text,coalesce(admin_id,app_action_id)) in
      (select q.center_id,q.arguments->>'join_request_id',case q.actor_kind when 'admin' then q.actor_id else q.id end
         from private.pending_commands q
        where q.operation=case join_requests.status when 'approved' then 'approve_join' else 'reject_join' end
          and q.actor_kind=case when join_requests.admin_id is null then 'app_admin' else 'admin' end));
create policy app_link_add on app.membership_links for insert to gym_command_exec
  with check ((center_id,app_action_id,request_id::text) in
    (select q.center_id,q.id,q.arguments->>'join_request_id' from private.pending_commands q
      where q.actor_kind='app_admin' and q.operation='approve_join'));
alter policy class_types_exec_insert on app.class_types with check (
  center_id in (select q.center_id from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='create_class_type'));
alter policy classes_exec_insert on app.classes with check (
  center_id in (select q.center_id from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='create_class'));
create policy app_issue_add on app.passes for insert to gym_command_exec
  with check ((center_id,app_action_id,center_member_id::text) in
    (select q.center_id,q.id,q.arguments->>'center_member_id' from private.pending_commands q
      where q.actor_kind='app_admin' and q.operation='issue_pass'));
alter policy pass_class_types_exec_insert on app.pass_class_types with check (
  center_id in (select q.center_id from private.pending_commands q
    where q.actor_kind in ('admin','app_admin') and q.operation='issue_pass'));
create policy hold_actor_scope on app.pass_holds as restrictive for update to gym_command_exec
  using (true) with check (ended_by in ('member','system') or
    (center_id,ended_by,coalesce(admin_id,app_action_id),id::text) in
      (select q.center_id,q.actor_kind,case q.actor_kind when 'admin' then q.actor_id else q.id end,q.arguments->>'hold_id'
         from private.pending_commands q where q.operation='admin_cancel_hold'));
alter policy bookings_exec_admin_insert on app.bookings with check (
  status='confirmed' and confirmed_via='admin'
  and (center_id,center_member_id) in (select cm.center_id,cm.id from app.center_members cm
    join private.pending_commands q on q.center_id=cm.center_id and cm.id::text=q.arguments->>'center_member_id'
    where q.actor_kind in ('admin','app_admin') and q.operation='admin_book' and cm.status='active'));
-- V5의 admin_id IS NULL에는 앱 관리자 행도 포함되므로 회원·시스템으로 한정한다.
alter policy booking_events_exec_insert on app.booking_events with check (
  actor_kind in ('member','system') and center_id in (select q.center_id from private.pending_commands q));
create policy app_booking_event_add on app.booking_events for insert to gym_command_exec
  with check (actor_kind='app_admin' and (center_id,app_action_id) in
    (select q.center_id,q.id from private.pending_commands q where q.actor_kind='app_admin'
      and q.operation in ('admin_book','admin_cancel_wait')));
alter policy pass_ledger_exec_insert on app.pass_ledger with check (
  center_id in (select q.center_id from private.pending_commands q)
  and (actor_kind in ('member','system') or (center_id,actor_kind,coalesce(admin_id,app_action_id)) in
    (select q.center_id,q.actor_kind,case q.actor_kind when 'admin' then q.actor_id else q.id end
       from private.pending_commands q where q.operation in ('issue_pass','admin_cancel_hold','admin_book',
        'admin_cancel_booking','revoke_pass','change_pass_end','adjust_uses'))));
reset role;

-- 5. X4의 비교에는 두 참조가 모두 일치해야 한다. 반환값은 기존 M 하나다.
set role gym_link_read;
create or replace function private.get_approved_link(p_now timestamptz, p_center_id uuid, p_join_request_id uuid) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  perform 1 from private.business_actor(p_now,p_center_id,'get_approved_link',null);
  if p_join_request_id is null then
    raise exception 'get_approved_link: J 없음' using errcode = 'GA002';
  end if;
  select l.center_member_id into v
    from app.membership_links l join app.join_requests q
      on q.id = l.request_id and q.center_id = l.center_id and q.admin_id is not distinct from l.admin_id
       and q.app_action_id is not distinct from l.app_action_id
   where q.id = p_join_request_id and q.center_id = p_center_id and q.status = 'approved';
  if v is null then
    raise exception 'get_approved_link: 승인 이력 없음' using errcode = 'GA004';
  end if;
  return v;
end $$;
reset role;

-- 6. V4의 접수·실행 분리와 일회성 인계 유지. 운영 역할에 내부 진입점 EXECUTE를 부여하지 않는다.
set role gym_command_accept;
create function private.accept_app_command(t timestamptz,op text,r uuid,c uuid,args jsonb) returns uuid
  language plpgsql volatile security definer set search_path='' as $$
declare a record; q uuid:=gen_random_uuid();
begin
  select * into a from private.app_business_actor(t,c,op);
  if r is null then raise exception '요청 키 누락' using errcode='GA002'; end if;
  insert into private.pending_commands(id,received_at,center_id,actor_kind,actor_id,auth_user_id,session_id,
    operation,request_id,arguments)
    values(q,t,c,'app_admin',a.qualification_id,a.account_id,a.session_id,op,r,private.business_arguments(op,args));
  return q;
end $$;
revoke all on function private.accept_app_command(timestamptz,text,uuid,uuid,jsonb) from public;
grant execute on function private.accept_app_command(timestamptz,text,uuid,uuid,jsonb) to gym_command_entry;
reset role;
set role gym_command_entry;
create function private.call_app_command(t timestamptz,op text,r uuid,c uuid,args jsonb) returns uuid
  language plpgsql volatile security definer set search_path='' as $$
declare q uuid;
begin
  q:=private.accept_app_command(t,op,r,c,args);
  perform set_config('gym.command_handoff',q::text,true);
  return private.run_command(q);
end $$;
revoke all on function private.call_app_command(timestamptz,text,uuid,uuid,jsonb) from public;
reset role;
set role gym_command_exec;

-- V4 lock_pending_join 및 V5 prepare_admin은 잠금 후 A로 재검사한다.
-- 앱 관리자 경로는 A를 비워 두고 같은 거래에서 단 하나인 26을 다시 찾는다.
create function core.app_action(c uuid,staff uuid) returns uuid
  language plpgsql stable security invoker set search_path='' as $$
declare action_id uuid;
begin
  if staff is not null then return null; end if;
  select q.id into strict action_id from private.pending_commands q
   where q.xmin=pg_current_xact_id()::xid and q.actor_kind='app_admin' and q.center_id=c;
  return action_id;
end $$;
revoke all on function core.app_action(uuid,uuid) from public;

create or replace function core.recheck_actor(p_now timestamptz,p_actor_kind text,p_actor_id uuid,p_center_id uuid)
  returns void language plpgsql volatile security invoker set search_path='' as $$
declare
  q record;
  a record;
begin
  if p_actor_kind='app_admin' or (p_actor_kind='admin' and p_actor_id is null) then
    select x.auth_user_id,x.session_id,x.actor_id,x.operation into strict q
      from private.pending_commands x
     where x.xmin=pg_current_xact_id()::xid and x.actor_kind='app_admin'
       and x.center_id=p_center_id and x.received_at=p_now;
    select * into a from private.app_business_actor(p_now,p_center_id,q.operation);
    if (a.account_id,a.session_id,a.qualification_id) is distinct from (q.auth_user_id,q.session_id,q.actor_id)
       or (p_actor_kind='app_admin' and p_actor_id is distinct from q.actor_id) then
      raise exception '앱 관리자 주체 변경' using errcode='GA004';
    end if;
  elsif p_actor_kind='admin' then
    -- 실행 진입 및 기존 N → C 또는 C 잠금 뒤 같은 거래의 접수 동작과 원 A를 다시 확인한다.
    select x.auth_user_id,x.session_id,x.operation,x.arguments into strict q
      from private.pending_commands x
     where x.xmin=pg_current_xact_id()::xid and x.actor_kind='admin'
       and x.actor_id=p_actor_id and x.center_id=p_center_id and x.received_at=p_now;
    select * into a from private.business_actor(p_now,p_center_id,q.operation,q.arguments);
    if (a.account_id,a.session_id,a.admin_id) is distinct from (q.auth_user_id,q.session_id,p_actor_id) then
      raise exception '센터 업무 주체 변경' using errcode='GA004';
    end if;
  else
    select * into a from private.check_actor(p_now,'member',p_center_id);
    if a.member_id is distinct from p_actor_id then
      raise exception '회원 주체 변경' using errcode='GA001';
    end if;
  end if;
end $$;

-- 7. V4 승인·거절과 V5 발급. 기존 C·대상·버전·동의·원장·알림 검사를 그대로 거친다.
create or replace function core.approve_join(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_j uuid := (p_arguments ->> 'join_request_id')::uuid;
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_s uuid := (p_arguments ->> 'previous_snapshot_id')::uuid;
  v_choice text := p_arguments ->> 'mode';
  v_n uuid;
  v jsonb;
  v_pos integer;
  v_action uuid;
begin
  v_n := core.lock_pending_join(p_center_id, p_admin_id, p_now, v_j);
  v_action := core.app_action(p_center_id,p_admin_id);
  if exists (select 1 from app.center_members cm
              where cm.center_id = p_center_id and cm.member_id = v_n and cm.status = 'active') then
    raise exception 'approve_join: 이미 등록됨' using errcode = 'GA005';
  end if;
  v := core.link_review(p_center_id, v_j);
  if v is null or v ->> 'review' is distinct from p_arguments ->> 'review'
     or (v_choice = 'new' and v ->> 'mode' = 'reconnect')
     or (v_choice <> 'new' and (v_choice <> v ->> 'mode' or not exists (
           select 1 from pg_catalog.jsonb_array_elements(v -> 'candidates') z
            where z ->> 'center_member_id' = v_m::text and z ->> 'previous_snapshot_id' = v_s::text))) then
    raise exception 'approve_join: 검토 이후 변화' using errcode = 'GA005';
  end if;
  v_pos := private.max_active_order(v_n) + 1;
  update app.join_requests j set status = 'approved', resolved_at = p_now, admin_id = p_admin_id, app_action_id = v_action
   where j.id = v_j and j.center_id = p_center_id and j.member_id = v_n and j.status = 'pending';
  if v_choice = 'new' then
    insert into app.center_members (center_id, member_id, status, approved_at, sort_order)
    values (p_center_id, v_n, 'active', p_now, v_pos)
    returning id into v_m;
  else
    update app.center_members cm
       set member_id = v_n, status = 'active', approved_at = p_now, sort_order = v_pos,
           disconnected_at = null, withdrawn_at = null
     where cm.id = v_m and cm.center_id = p_center_id
       and ((v_choice = 'reconnect' and cm.status = 'disconnected' and cm.member_id = v_n)
            or (v_choice = 'restore' and cm.status = 'withdrawn' and cm.member_id is null));
    if not found then
      raise exception 'approve_join: 연결 대상 변화' using errcode = 'GA005';
    end if;
  end if;
  insert into app.membership_links (center_id, request_id, center_member_id, admin_id, app_action_id,
                                    mode, previous_snapshot_id, linked_at)
  values (p_center_id, v_j, v_m, p_admin_id, v_action, v_choice, v_s, p_now);
  perform core.notify(p_center_id, v_n, 'registration', v_j, 'approved');
  return v_j;
end $$;

create or replace function core.reject_join(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb) returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_j uuid := (p_arguments ->> 'join_request_id')::uuid;
  v_n uuid;
begin
  v_n := core.lock_pending_join(p_center_id, p_admin_id, p_now, v_j);
  update app.join_requests j set status = 'rejected', resolved_at = p_now, admin_id = p_admin_id,
    app_action_id = core.app_action(p_center_id,p_admin_id)
   where j.id = v_j and j.center_id = p_center_id and j.member_id = v_n and j.status = 'pending';
  perform core.notify(p_center_id, v_n, 'registration', v_j, 'rejected');
  return v_j;
end $$;

create or replace function core.issue_pass(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_m uuid := (p_arguments ->> 'center_member_id')::uuid;
  v_n uuid;
  v_uses integer := (p_arguments ->> 'total_uses')::integer;
  v_cancels integer := (p_arguments ->> 'cancel_limit')::integer;
  v_days integer := (p_arguments ->> 'hold_days_limit')::integer;
  v_holds integer := (p_arguments ->> 'hold_count_limit')::integer;
  p app.passes;
  v_entry uuid;
begin
  perform core.prepare_admin(p_center_id, p_admin_id, p_now);
  select cm.member_id into v_n from app.center_members cm
   where cm.center_id = p_center_id and cm.id = v_m and cm.status = 'active';
  if v_n is null or exists (select 1 from pg_catalog.jsonb_array_elements_text(p_arguments -> 'class_type_ids') k
                             where not exists (select 1 from app.class_types t
                                                where t.center_id = p_center_id and t.id = k::uuid)) then
    raise exception 'issue_pass: 다른 센터·비활성 회원 또는 없는 종류' using errcode = 'GA004';
  end if;
  insert into app.passes (center_id, center_member_id, issued_by, app_action_id, name, kind, starts_on, ends_on, total_uses,
                          remaining_uses, cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit,
                          holds_left)
  values (p_center_id, v_m, p_admin_id, core.app_action(p_center_id,p_admin_id),
          p_arguments ->> 'name', p_arguments ->> 'kind',
          (p_arguments ->> 'starts_on')::date, (p_arguments ->> 'ends_on')::date, v_uses, v_uses, v_cancels, v_cancels,
          v_days, v_days, v_holds, v_holds)
  returning * into p;
  insert into app.pass_class_types (center_id, pass_id, class_type_id)
  select p_center_id, p.id, k::uuid from pg_catalog.jsonb_array_elements_text(p_arguments -> 'class_type_ids') k;
  v_entry := core.apply_ledger(case when p_admin_id is null then 'app_admin' else 'admin' end,
                               p_admin_id, 'issue', null, 'issue', null, p);
  perform core.refresh_exhaustion(p.id, p_now);
  perform core.notify(p_center_id, v_n, 'pass_issued', v_entry, null, p.id);
  return p.id;
end $$;

-- 8. V10 원장·사건. 회원·시스템 처리는 관리자 거래의 부수 효과라도 원래 주체를 유지한다.
create or replace function core.apply_ledger(p_actor_kind text, p_admin_id uuid, p_kind text, p_booking_id uuid, p_hold_id uuid,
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
  if p_actor_kind is null or p_actor_kind not in ('member', 'admin', 'app_admin', 'system')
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
      when 'adjust' then p_actor_kind in ('admin','app_admin') and c.kind = 'count' and d_total = d_uses and d_total <> 0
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
      when 'change_end' then p_actor_kind in ('admin','app_admin') and d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days = 0
                             and d_holds = 0
      else p_actor_kind in ('admin','app_admin') and d_total = 0 and d_uses = 0 and d_cancels = 0 and d_days = 0 and d_holds = 0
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
                               app_action_id, reason_code, note)
  values (c.center_id, c.id, p_booking_id, p_hold_id, v_no, p_kind, d_total, d_uses, d_cancels, d_days, d_holds, v_old,
          v_new, p_actor_kind, p_admin_id,
          case when p_actor_kind='app_admin' then core.app_action(c.center_id,p_admin_id) end, p_reason_code, p_note)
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
                                  old_pass_id, new_pass_id, actor_kind, admin_id, app_action_id, reason_code, note)
  values (b.center_id, b.center_member_id, b.id, v_no, p_event_kind, p_before.status, b.status, p_before.pass_id,
          case when p_event_kind in ('create', 'promote') then b.pass_id end, p_actor_kind, p_admin_id,
          case when p_actor_kind='app_admin' then core.app_action(b.center_id,p_admin_id) end,
          case when p_event_kind in ('cancel', 'expire') then b.close_reason end, p_note);
end $$;

create or replace function core.admin_cancel_hold(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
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
  update app.pass_holds x set cancelled_at = p_now, ended_by = v_kind, admin_id = p_admin_id,
    app_action_id = core.app_action(p_center_id,p_admin_id) where x.id = h.id;
  v := p;
  v.hold_days_left := p.hold_days_left + v_days;
  v.holds_left := p.holds_left + 1;
  v.ends_on := p.ends_on - v_days;
  v_entry := core.apply_ledger(v_kind, p_admin_id, 'hold_cancel', null, h.id, 'hold_cancel', null, p, v);
  v_bookings := core.close_pass_bookings(p_center_id, p.id, v.ends_on, 'hold_cancel', p_now);
  perform core.send_pass_changed(p_center_id, p.id, v_entry,
    core.pass_change_body(p.name, '홀딩 ' || h.starts_on::text || '~' || h.requested_end::text || ' 취소, 종료일 '
                                  || p.ends_on::text || ' → ' || v.ends_on::text || ', ' || v_days || '일·1회 복구',
                          null, v_bookings));
  return h.id;
end $$;

create or replace function core.admin_book(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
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
    perform core.record_booking_event(v_kind, p_admin_id, w.id, 'promote', w, null);
    v_b := w.id;
  else
    insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via)
    values (p_center_id, v_m, v_l, v_p, 'confirmed', p_now, 'admin')
    returning id into v_b;
    perform core.record_booking_event(v_kind, p_admin_id, v_b, 'create', null, null);
  end if;
  select * into strict p from app.passes x where x.id = v_p for no key update;
  if p.kind = 'count' then
    v := p;
    v.remaining_uses := p.remaining_uses - 1;
    perform core.apply_ledger(v_kind, p_admin_id, 'debit', v_b, 'debit', p, v);
    perform core.refresh_exhaustion(p.id, p_now);
  end if;
  perform core.notify(p_center_id, v_n, 'booked', v_b, v_l, null);
  return v_b;
end $$;

create or replace function core.admin_cancel(p_center_id uuid, p_admin_id uuid, p_now timestamptz, p_arguments jsonb,
                                  p_target text)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kind text := case when p_admin_id is null then 'app_admin' else 'admin' end;
  b app.bookings;
  v_end timestamptz;
  warning boolean;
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
    select * into strict p from app.passes x where x.id=b.pass_id and x.center_id=b.center_id
        and x.center_member_id=b.center_member_id for no key update;
    if p_arguments ? 'cancel_review' then
      warning:=p.revoked_at is not null or p.ends_on < (p_now at time zone 'Asia/Seoul')::date;
      if (p_arguments->>'warning_confirmed')::boolean is distinct from warning
         or p_arguments->>'cancel_review' is distinct from
             private.cancel_comparison(b.center_id,b.id,b.center_member_id,b.class_id,b.pass_id,warning) then
        raise exception '대상 또는 경고 재확인 필요' using errcode='GA005';
      end if;
    end if;
    if p_now >= v_end and (v_note is null or v_note ~ '^[[:space:]]*$') then
      raise exception 'admin_cancel: 종료된 수업은 사유 필수' using errcode = 'GA002';
    end if;
  end if;
  update app.bookings x set status = 'cancelled', closed_at = p_now, close_reason = 'admin_cancel'
   where x.id = b.id and x.status = b.status;
  if not found then
    raise exception 'admin_cancel: 취소 실패';
  end if;
  perform core.record_booking_event(v_kind, p_admin_id, b.id, 'cancel', b, v_note);
  select cm.member_id into v_n from app.center_members cm where cm.center_id = b.center_id and cm.id = b.center_member_id;
  if p_target = 'confirmed' then
    if p.kind = 'count' then
      v := p;
      v.remaining_uses := p.remaining_uses + 1;
      v.exhausted_on := null;
      perform core.apply_ledger(v_kind, p_admin_id, 'refund', b.id, 'admin_cancel', p, v);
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

-- 9. R → 앱 관리자 U·S → (해당 시 N) → C. 새 성공만 25와 장기 이력을 함께 저장한다.
create or replace function private.run_command(p_command_id uuid, p_system boolean, out result_ref uuid, out processed integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
  v_admin_id uuid;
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
    v_ref := core.revoke_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_hold' then
    v_ref := core.admin_cancel_hold(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_book' then
    v_ref := core.admin_book(q.center_id, v_admin_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_booking' then
    v_ref := core.admin_cancel(q.center_id, v_admin_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'admin_cancel_wait' then
    v_ref := core.admin_cancel(q.center_id, v_admin_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, q.actor_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  if q.actor_kind in ('admin','app_admin') then
    insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
      values(q.id,q.center_id,q.actor_kind,q.auth_user_id,q.actor_id,q.operation,v_ref,q.received_at);
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  result_ref := v_ref;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_link_read, gym_command_accept, gym_command_entry, gym_command_exec;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_link_read, gym_command_accept, gym_command_entry,
    gym_command_exec to %I with inherit false, set false', current_user);
end $$;
