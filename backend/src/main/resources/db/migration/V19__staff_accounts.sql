-- 37의 자격 기간, 38의 편집 버전과 코치 권한, 39 계정 변경 성공 이력.
do $$ begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth;
alter table private.app_admins add column qualification_id uuid not null default gen_random_uuid() unique;

-- U43. 대시보드·최고 관리자 전용 기능은 체크 목록에 없다.
create function private.staff_permissions() returns text[]
  language sql immutable set search_path='' as $$
  select array['schedule_read','roster_read','attendance_write','notice_read','member_read','application_manage',
               'pass_read','pass_manage','class_manage','booking_manage','notice_manage','history_read']
$$;
create function private.valid_staff_permissions(p text[]) returns boolean
  language sql immutable set search_path='' as $$
  select p is not null and cardinality(p) = (select count(distinct v) from unnest(p) v)
    and p <@ private.staff_permissions()
    and (not p && array['pass_read','pass_manage','booking_manage','application_manage','history_read']
         or 'member_read'=any(p))
    and (not p && array['pass_manage','history_read'] or 'pass_read'=any(p))
    and (not p && array['roster_read','attendance_write','class_manage'] or 'schedule_read'=any(p))
    and (not 'attendance_write'=any(p) or 'roster_read'=any(p))
    and (not 'notice_manage'=any(p) or 'notice_read'=any(p))
$$;
grant execute on function private.staff_permissions(), private.valid_staff_permissions(text[]) to gym_auth;
alter table private.admin_memberships
  add column version integer not null default 1 check (version>0),
  add column permissions text[] not null default '{}',
  add constraint staff_permissions_check check (private.valid_staff_permissions(permissions)
    and (role='coach' or cardinality(permissions)=0));
grant update(version,permissions) on private.admin_memberships to gym_auth;
create policy head_version on private.admin_memberships for update to gym_auth
  using (role='head' and exists(select 1 from private.app_admins p
    where p.account_id=(select user_id from private.request_actor()) and p.revoked_at is null))
  with check (role='head' and active);
-- 앱 관리자 전용 센터 목록, 발급자에게 필요한 대상 A. 기존 본인 조회 정책은 보존한다.
grant select(address),update(id) on app.centers to gym_auth;
create policy staff_centers on app.centers for select to gym_auth using (
  exists(select 1 from private.app_admins p where p.account_id=(select user_id from private.request_actor())
    and p.revoked_at is null));
create policy staff_center_lock on app.centers for update to gym_auth using (
  exists(select 1 from private.app_admins p where p.account_id=(select user_id from private.request_actor())
    and p.revoked_at is null) or exists(select 1 from private.admin_memberships m
    where m.account_id=(select user_id from private.request_actor()) and m.role='head' and m.center_id=centers.id))
  with check (false);
create policy staff_target_grant on app.center_admins for select to gym_auth using (
  revoked_at is null and exists(select 1 from private.admin_memberships m
    where m.account_id=center_admins.auth_user_id and m.center_id=center_admins.center_id and (
      (m.role='head' and exists(select 1 from private.app_admins p
        where p.account_id=(select user_id from private.request_actor()) and p.revoked_at is null))
      or (m.role='coach' and exists(select 1 from private.admin_memberships h
        where h.account_id=(select user_id from private.request_actor()) and h.role='head' and h.center_id=m.center_id)))));
alter table app.command_results drop constraint command_results_actor_kind_check,
  add constraint command_results_actor_kind_check check (actor_kind in ('member','admin','app_admin'));
grant select(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref),
      insert(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
  on app.command_results to gym_auth;
grant execute on function private.request_lock_key(text,uuid,text,uuid),private.lock_request_key(text,uuid,text,uuid),
  private.command_input_hash(jsonb), private.resolve_result(text,uuid,text,uuid,bytea) to gym_auth;

create table private.staff_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null,
  center_id uuid not null references app.centers(id),
  actor_account_id uuid not null references private.accounts(id),
  actor_id uuid not null, -- 발급 당시의 37 자격 ID 또는 04 A
  operation text not null check (operation in ('issue_head','reset_head','issue_coach','replace_coach_permissions',
      'reset_coach','deactivate_coach','reactivate_coach')),
  target_id uuid not null references private.admin_memberships(account_id),
  version integer not null check (version>0),
  unique(target_id,version)
);
create index staff_events_center on private.staff_events(center_id,occurred_at desc,id desc);
alter table private.staff_events enable row level security;
alter table private.staff_events force row level security;
revoke all on private.staff_events from public;
grant select,insert(occurred_at,center_id,actor_account_id,actor_id,operation,target_id,version)
  on private.staff_events to gym_auth;
create policy staff_event_read on private.staff_events for select to gym_auth using (
  exists(select 1 from private.admin_memberships m join app.center_admins a
    on a.auth_user_id=m.account_id and a.center_id=m.center_id and a.revoked_at is null
    where m.account_id=(select user_id from private.request_actor()) and m.active
      and m.center_id=staff_events.center_id and (m.role='head' or 'history_read'=any(m.permissions))));
reset role;

set role gym_auth;
-- 회수한 자격을 다시 부여해도 이전 세션과 결과 키를 되살리지 않는다.
create function private.rotate_app_qualification() returns trigger
  language plpgsql security definer set search_path='' set lock_timeout='2s' as $$
begin
  perform private.lock_account(old.account_id);
  delete from private.auth_sessions where account_id=old.account_id;
  if tg_op='DELETE' then return old; end if;
  if new.revoked_at is null then new.qualification_id:=gen_random_uuid(); end if;
  return new;
end $$;
grant execute on function private.rotate_app_qualification() to gym_deploy;

create function private.staff_result_scope(kind text,actor uuid,op text) returns boolean
  language sql stable security invoker set search_path='' as $$
  select case
    when kind='app_admin' and op in ('issue_head','reset_head') then exists(
      select 1 from private.app_admins p where p.account_id=(select user_id from private.request_actor())
        and p.qualification_id=actor and p.revoked_at is null)
    when kind='admin' and op in ('issue_coach','replace_coach_permissions','reset_coach','deactivate_coach',
                                'reactivate_coach') then exists(
      select 1 from app.center_admins a join private.admin_memberships m
        on m.account_id=a.auth_user_id and m.center_id=a.center_id and m.role='head' and m.active
      where a.id=actor and a.auth_user_id=(select user_id from private.request_actor()) and a.revoked_at is null)
    else false end
$$;
reset role;
set role gym_deploy;
create trigger app_qualification_period before update of revoked_at,granted_at or delete on private.app_admins
  for each row execute function private.rotate_app_qualification();
create policy staff_result_read on app.command_results for select to gym_auth
  using (private.staff_result_scope(actor_kind,actor_id,operation));
create policy staff_result_add on app.command_results for insert to gym_auth
  with check (private.staff_result_scope(actor_kind,actor_id,operation) and result_code='OK' and result_ref is not null);
create policy staff_event_add on private.staff_events for insert to gym_auth
  with check (actor_account_id=(select user_id from private.request_actor())
    and private.staff_result_scope(case when operation in ('issue_head','reset_head') then 'app_admin' else 'admin' end,
      actor_id,operation)
    and exists(select 1 from private.admin_memberships m where m.account_id=staff_events.target_id
      and m.center_id=staff_events.center_id and m.version=staff_events.version));
reset role;

set role gym_auth;
revoke execute on function private.rotate_app_qualification() from gym_deploy;
-- 읽기는 같은 스냅샷에서 일반 세션, 역할, 현재 A 및 반환 범위를 결정한다.
create function private.staff_actor(t timestamptz) returns uuid
  language plpgsql stable security invoker set search_path='' as $$
declare s private.auth_sessions;
begin
  select a.* into s from private.request_actor() r join private.auth_sessions a
    on a.id=r.session_id and a.account_id=r.user_id;
  if t is null or s.id is null or not private.admin_live(s,t) then
    raise exception '관리자 세션 없음' using errcode='GA001';
  end if;
  if s.initial_only then raise exception '최초 변경 필요' using errcode='GA004'; end if;
  return s.account_id;
end $$;

drop function private.admin_centers(timestamptz);
create function private.admin_centers(t timestamptz)
  returns table(center_id uuid,center_name text,admin_id uuid,role text,permissions text[],version integer)
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t);
begin
  return query select c.id,c.name,a.id,m.role,
    case when m.role='head' then private.staff_permissions() else m.permissions end,m.version
    from private.admin_memberships m
    join app.center_admins a on a.center_id=m.center_id and a.auth_user_id=m.account_id and a.revoked_at is null
    join app.centers c on c.id=m.center_id
    where m.account_id=u and m.active and not exists(select 1 from private.app_admins p where p.account_id=u);
end $$;
grant execute on function private.admin_centers(timestamptz) to gym_app;

create function private.staff_read(t timestamptz,scope text,c uuid,target uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t); data jsonb; m private.admin_memberships;
begin
  if scope in ('centers','accounts') then
    if not exists(select 1 from private.app_admins p where p.account_id=u and p.revoked_at is null) then
      raise exception '앱 관리자 전용' using errcode='GA004';
    end if;
    if scope='centers' then
      select jsonb_agg(jsonb_build_object('centerId',b.id,'name',b.name,'address',b.address,
        'headIssued',exists(select 1 from private.admin_memberships h where h.center_id=b.id and h.role='head'))
        order by b.name,b.id) into data from app.centers b;
    else
      select jsonb_agg(jsonb_build_object('accountId',k.id,'loginId',k.login_id,
        'role',coalesce(h.role,'app_admin'),'centerId',h.center_id,'version',h.version)
        order by k.login_id,k.id) into data
      from private.accounts k left join private.admin_memberships h on h.account_id=k.id
      left join private.app_admins p on p.account_id=k.id
      where k.kind='admin' and (target is null or k.id=target)
        and ((h.role='head' and p.account_id is null) or
             (h.account_id is null and p.account_id is not null and p.revoked_at is null));
      if target is not null and data is null then raise exception '대상 없음' using errcode='GA002'; end if;
    end if;
  elsif scope in ('coaches','history') then
    select h.* into m from private.admin_memberships h join app.center_admins a
      on a.auth_user_id=h.account_id and a.center_id=h.center_id and a.revoked_at is null
      where h.account_id=u and h.active and h.center_id=c
        and not exists(select 1 from private.app_admins p where p.account_id=u);
    if m.account_id is null or (m.role<>'head' and (scope<>'history' or not 'history_read'=any(m.permissions))) then
      raise exception '권한 없음' using errcode='GA004';
    end if;
    if scope='coaches' then
      select jsonb_agg(jsonb_build_object('accountId',k.id,'loginId',k.login_id,'active',h.active,
        'permissions',h.permissions,'version',h.version) order by k.login_id,k.id) into data
      from private.admin_memberships h join private.accounts k on k.id=h.account_id
      where h.center_id=c and h.role='coach' and (target is null or k.id=target);
      if target is not null and data is null then raise exception '범위 밖' using errcode='GA004'; end if;
    else
      select jsonb_agg(jsonb_build_object('occurredAt',e.occurred_at,'actorLoginId',k.login_id,'operation',e.operation)
        || case when m.role='head' then jsonb_build_object('accountId',e.target_id) else '{}'::jsonb end
        order by e.occurred_at desc,e.id desc) into data
      from private.staff_events e join private.accounts k on k.id=e.actor_account_id where e.center_id=c;
    end if;
  else raise exception '미등록 조회' using errcode='GA002';
  end if;
  if target is not null then return data->0; end if;
  return coalesce(data,'[]'::jsonb);
end $$;
grant execute on function private.staff_read(timestamptz,text,uuid,uuid) to gym_app;

-- 원 변경과 X8의 허용 키·형식·주체·결과 대조를 한 곳에서 처리한다. 비밀번호는 입력에 없다.
create function private.staff_request(t timestamptz,op text,c uuid,r uuid,args jsonb,
    out kind text,out actor uuid,out issuer uuid,out center uuid,out target uuid,out ver integer,
    out perms text[],out digest bytea,out previous uuid)
  language plpgsql stable security invoker set search_path='' as $$
declare
  is_head boolean:=op in ('issue_head','reset_head');
  creating boolean:=op in ('issue_head','issue_coach');
  fields text[]:='{}'; normalized jsonb:=args; prior record; login text;
begin
  issuer:=private.staff_actor(t);
  if r is null or op is null or op not in ('issue_head','reset_head','issue_coach','replace_coach_permissions',
      'reset_coach','deactivate_coach','reactivate_coach') or (c is null)<>(op='reset_head')
      or jsonb_typeof(args) is distinct from 'object' then
    raise exception '잘못된 요청' using errcode='GA002';
  end if;
  center:=c;
  if is_head then
    kind:='app_admin';
    select p.qualification_id into actor from private.app_admins p where p.account_id=issuer and p.revoked_at is null;
  else
    kind:='admin';
    select a.id into actor from app.center_admins a where a.auth_user_id=issuer and a.center_id=c
      and a.revoked_at is null and private.admin_head(t,c);
  end if;
  if actor is null then raise exception '발급 권한 없음' using errcode='GA004'; end if;

  if creating then
    fields:=array['loginId'];
    login:=args->>'loginId';
    if jsonb_typeof(args->'loginId') is distinct from 'string' or login collate "C" !~ '^[a-z0-9._-]{4,30}$' then
      raise exception '관리자 아이디 오류' using errcode='GA002';
    end if;
  else
    fields:=array['accountId','expectedVersion'];
    if jsonb_typeof(args->'accountId') is distinct from 'string'
       or (args->>'accountId') !~* '^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$'
       or jsonb_typeof(args->'expectedVersion') is distinct from 'number'
       or (args->>'expectedVersion') !~ '^[1-9][0-9]{0,9}$' then
      raise exception '계정 또는 버전 오류' using errcode='GA002';
    end if;
    target:=(args->>'accountId')::uuid;
    ver:=(args->>'expectedVersion')::integer;
    normalized:=jsonb_set(normalized,'{accountId}',to_jsonb(target));
    if is_head then
      select m.center_id into center from private.admin_memberships m where m.account_id=target and m.role='head';
      if center is null or issuer=target then raise exception '대상 없음' using errcode='GA002'; end if;
    end if;
  end if;
  if op in ('issue_coach','replace_coach_permissions','reactivate_coach') then
    fields:=array_append(fields,'permissions');
    if jsonb_typeof(args->'permissions') is distinct from 'array' then
      raise exception '권한 목록 필요' using errcode='GA002';
    end if;
    perms:=array(select v from jsonb_array_elements_text(args->'permissions') v order by v collate "C");
    if not private.valid_staff_permissions(perms) then raise exception '권한 조합 오류' using errcode='GA002'; end if;
    normalized:=jsonb_set(normalized,'{permissions}',to_jsonb(perms));
  end if;
  if args-fields <> '{}'::jsonb then raise exception '알 수 없는 항목' using errcode='GA002'; end if;
  if not exists(select 1 from app.centers b where b.id=center) then
    raise exception '센터 없음' using errcode='GA002';
  end if;
  digest:=private.command_input_hash(jsonb_build_object('centerId',c)||normalized);
  select * into prior from private.resolve_result(kind,actor,op,r,digest);
  if found then
    if prior.state='CONFLICT' then raise exception '다른 요청' using errcode='GA006'; end if;
    previous:=prior.result_ref;
  end if;
  if not creating or previous is not null then
    if not exists(select 1 from private.admin_memberships m join app.center_admins a
      on a.auth_user_id=m.account_id and a.center_id=m.center_id and a.revoked_at is null
      where m.account_id=coalesce(target,previous) and m.center_id=center
        and m.role=case when is_head then 'head' else 'coach' end
        and not exists(select 1 from private.app_admins p where p.account_id=m.account_id)) then
      raise exception '대상 권한 없음' using errcode='GA004';
    end if;
  end if;
exception when numeric_value_out_of_range then raise exception '버전 오류' using errcode='GA002';
end $$;

create function private.staff_result(t timestamptz,op text,c uuid,r uuid,args jsonb) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare u uuid;
begin
  select previous into u from private.staff_request(t,op,c,r,args);
  if u is null then return jsonb_build_object('state','UNKNOWN'); end if;
  return jsonb_build_object('state','DONE','result',jsonb_build_object('accountId',u));
end $$;

-- 결과 키 → 기존 U 오름차순 → 발급자 S → C. 새 U는 이 거래에서 만들고 V17 grant_admin으로 부여한다.
create function private.staff_command(t timestamptz,op text,c uuid,r uuid,args jsonb,h text,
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
  insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_id,operation,target_id,version)
    values(t,q.center,q.issuer,q.actor,op,account_id,next_version);
end $$;
grant execute on function private.staff_command(timestamptz,text,uuid,uuid,jsonb,text),
  private.staff_result(timestamptz,text,uuid,uuid,jsonb) to gym_app;
reset role;
set role gym_deploy;
revoke create on schema private from gym_auth;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set false', current_user);
end $$;
