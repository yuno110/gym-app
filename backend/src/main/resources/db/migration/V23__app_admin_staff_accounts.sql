-- V23. U46~52. 앱 관리자가 선택한 센터의 직원 관리 8개(조회 3·변경 5)와 그 X8, 앱 관리자 초기화·권한 변경의 사유와 전후 값.
-- 직원(38·04)과 앱 관리자(37) 판정은 private.staff_manager 한 곳에서 갈린다. 자격 ID를 A로 쓰거나 가짜 소속을 만들지 않는다.
-- 선택한 C는 V22처럼 권한 확인 뒤 거래 한정 gym.app_center_id에만 둔다. gym_app이 부르는 함수 세 개와 그 인자는 그대로다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth;

-- 1. 39의 사유와 전후 값. 앱 관리자의 초기화·권한 변경·비활성화는 필수, 재활성화는 권한 집합이 바뀐 건만, 나머지와 직원 처리는 NULL이다.
alter table private.staff_events add column reason text, add column before_value jsonb, add column after_value jsonb,
  add constraint staff_events_change_check check (case
    when num_nonnulls(reason,before_value,after_value)=0 then
      actor_kind='admin' or operation in ('issue_head','issue_coach','reset_head','reactivate_coach')
    else actor_kind='app_admin' and num_nonnulls(reason,before_value,after_value)=3 and reason ~ '[^[:space:]]'
      and jsonb_typeof(before_value)='object' and jsonb_typeof(after_value)='object'
      and case
        when operation in ('reset_head','reset_coach') then
          before_value ?& array['version','password_change_required']
          and after_value ?& array['version','password_change_required']
          and (before_value - array['version','password_change_required'])='{}'
          and (after_value - array['version','password_change_required'])='{}'
        when operation='deactivate_coach' then
          before_value ?& array['version','active'] and after_value ?& array['version','active']
          and (before_value - array['version','active'])='{}' and (after_value - array['version','active'])='{}'
        when operation in ('replace_coach_permissions','reactivate_coach') then
          before_value ?& array['version','permissions'] and after_value ?& array['version','permissions']
          and (before_value - array['version','permissions'])='{}'
          and (after_value - array['version','permissions'])='{}'
        else false end
      and before_value->>'version'=(version-1)::text and after_value->>'version'=version::text end);
-- V21까지의 앱 관리자 reset_head에는 사유가 없다. 지어내지 않고 새 행부터 강제한다(NOT VALID는 앞으로의 쓰기에는 항상 적용된다).
alter table private.staff_events add constraint staff_events_head_reason_check
  check (operation<>'reset_head' or reason is not null) not valid;
-- 사유·전후 값은 쓰기만 한다. 이력 상세(Y9)를 만들기 전에는 직원 함수의 소유자도 읽지 못한다.
revoke select on private.staff_events from gym_auth;
grant select(id,occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version),
      insert(reason,before_value,after_value) on private.staff_events to gym_auth;

-- 2. 사유 정리는 센터 업무와 직원 관리가 같은 함수를 쓴다. 양끝 유니코드 공백(V15와 같은 목록)만 지운다.
create function private.app_reason(value jsonb) returns text
  language plpgsql immutable security invoker set search_path='' as $$
declare
  spaces constant text:=U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\0085\00A0\1680'
                       || U&'\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000';
  v text:=btrim(value #>> '{}',spaces);
begin
  if jsonb_typeof(value) is distinct from 'string' or v !~ '[^[:space:]]' then
    raise exception '앱 관리자 사유 필요' using errcode='GA002';
  end if;
  return v;
end $$;
revoke all on function private.app_reason(jsonb) from public;
grant execute on function private.app_reason(jsonb) to gym_auth, gym_command_accept, gym_result_read;
create or replace function private.app_arguments(op text,args jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  k text:=case when op in ('admin_disconnect','revoke_pass','change_pass_end') then 'reason'
               when op in ('adjust_uses','admin_cancel_booking') then 'note' end;
  v text;
begin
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
reset role;

-- 3. 처리자 판정.
set role gym_auth;
-- V22 app_business_actor의 자격 조건을 직원 관리와 함께 쓰도록 떼어 냈다. 조건은 같다.
create function private.app_center_actor(t timestamptz,c uuid,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security invoker set search_path='' as $$
begin
  account_id:=private.staff_actor(t);
  select r.session_id,p.qualification_id into session_id,qualification_id
    from private.request_actor() r join private.app_admins p on p.account_id=r.user_id
    join app.centers b on b.id=c
   where p.revoked_at is null and p.granted_at<=t
     and not exists(select 1 from private.admin_memberships m where m.account_id=r.user_id)
     and not exists(select 1 from app.center_admins a where a.auth_user_id=r.user_id and a.revoked_at is null);
  if not found then raise exception '앱 관리자 자격 또는 대상 없음' using errcode='GA004'; end if;
end $$;
create or replace function private.app_business_actor(t timestamptz,c uuid,op text,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security definer set search_path='' as $$
begin
  perform private.staff_actor(t);
  if c is null or op is null or op not in ('list_join_requests','list_link_candidates','get_approved_link',
      'get_center_member','get_class_roster','approve_join','reject_join','admin_disconnect','create_class_type','create_class',
      'issue_pass','revoke_pass','change_pass_end','adjust_uses','admin_cancel_hold','admin_book','admin_cancel_booking',
      'admin_cancel_wait') then
    raise exception '센터 또는 허용 업무 없음' using errcode='GA004';
  end if;
  select a.account_id,a.session_id,a.qualification_id into strict account_id,session_id,qualification_id
    from private.app_center_actor(t,c) a;
end $$;

-- 코치 관리자. 37 행이 있으면(회수 포함) 앱 관리자 분기로만 판정하고 직원 분기로 넘기지 않는다.
-- 센터 정지처럼 직원에게만 적용할 조건은 else 쪽에 둔다.
create function private.staff_manager(t timestamptz,c uuid,out kind text,out issuer uuid,out actor uuid)
  language plpgsql stable security invoker set search_path='' as $$
begin
  perform set_config('gym.app_center_id','',true);
  issuer:=private.staff_actor(t);
  if exists(select 1 from private.app_admins p where p.account_id=issuer) then
    kind:='app_admin';
    select a.qualification_id into strict actor from private.app_center_actor(t,c) a;
    perform set_config('gym.app_center_id',c::text,true);
  else
    kind:='admin';
    select a.id into actor from app.center_admins a where a.auth_user_id=issuer and a.center_id=c
      and a.revoked_at is null and private.admin_head(t,c);
    if actor is null then raise exception '발급 권한 없음' using errcode='GA004'; end if;
  end if;
end $$;
-- RLS·발급 재검사용. 현재 주체가 미회수 앱 관리자일 때만 이 거래에서 staff_manager가 확인한 C를 준다. 아니면 NULL이라 닫힌다.
-- 04 정책에서도 쓰므로 04를 읽지 않는다. 세션·부여 시각·04는 staff_manager가 이미 확인했다.
create function private.staff_app_center() returns uuid
  language sql stable security invoker set search_path='' as $$
  select nullif(current_setting('gym.app_center_id',true),'')::uuid
    from private.request_actor() r join private.app_admins p on p.account_id=r.user_id and p.revoked_at is null
   where not exists(select 1 from private.admin_memberships m where m.account_id=r.user_id)
$$;
revoke all on function private.app_center_actor(timestamptz,uuid),private.staff_manager(timestamptz,uuid),
  private.staff_app_center() from public;

create or replace function private.staff_result_scope(kind text,actor uuid,op text) returns boolean
  language sql stable security invoker set search_path='' as $$
  select case
    when kind='app_admin' and op in ('issue_head','reset_head','issue_coach','replace_coach_permissions','reset_coach',
                                     'deactivate_coach','reactivate_coach') then exists(
      select 1 from private.app_admins p where p.account_id=(select user_id from private.request_actor())
        and p.qualification_id=actor and p.revoked_at is null
        and (op in ('issue_head','reset_head') or private.staff_app_center() is not null))
    when kind='admin' and op in ('issue_coach','replace_coach_permissions','reset_coach','deactivate_coach',
                                'reactivate_coach') then exists(
      select 1 from app.center_admins a join private.admin_memberships m
        on m.account_id=a.auth_user_id and m.center_id=a.center_id and m.role='head' and m.active
      where a.id=actor and a.auth_user_id=(select user_id from private.request_actor()) and a.revoked_at is null)
    else false end
$$;
-- V17의 발급·초기화 내부 재검사. 앱 관리자의 코치 처리는 이 거래에서 선택한 C에서만 된다.
create or replace function private.check_issuer(c uuid,target_role text,t timestamptz) returns void
  language plpgsql volatile security invoker set search_path='' as $$
declare s private.auth_sessions;
begin
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.admin_actor(t,false);
  if target_role='head' and exists(select 1 from private.app_admins a where a.account_id=s.account_id and a.revoked_at is null)
     or target_role='coach' and private.admin_head(t,c)
        and exists(select 1 from app.center_admins a where a.center_id=c and a.auth_user_id=s.account_id and a.revoked_at is null)
     or target_role='coach' and c=private.staff_app_center()
  then return; end if;
  raise exception '발급 권한 없음' using errcode='GA004';
end $$;
reset role;

-- 4. 앱 관리자 분기의 RLS. 코치의 04와 39는 선택한 C의 행만 연다. 직원 분기는 V19 그대로다.
set role gym_deploy;
alter policy staff_target_grant on app.center_admins using (
  revoked_at is null and exists(select 1 from private.admin_memberships m
    where m.account_id=center_admins.auth_user_id and m.center_id=center_admins.center_id and (
      (m.role='head' and exists(select 1 from private.app_admins p
        where p.account_id=(select user_id from private.request_actor()) and p.revoked_at is null))
      or (m.role='coach' and m.center_id=(select private.staff_app_center()))
      or (m.role='coach' and exists(select 1 from private.admin_memberships h
        where h.account_id=(select user_id from private.request_actor()) and h.role='head' and h.center_id=m.center_id)))));
create policy staff_event_app_read on private.staff_events for select to gym_auth
  using (center_id=(select private.staff_app_center()));
alter policy staff_event_add on private.staff_events with check (
  actor_account_id=(select user_id from private.request_actor())
  and private.staff_result_scope(actor_kind,actor_id,operation)
  and (actor_kind='admin' or operation in ('issue_head','reset_head') or center_id=(select private.staff_app_center()))
  and exists(select 1 from private.admin_memberships m where m.account_id=staff_events.target_id
    and m.center_id=staff_events.center_id and m.version=staff_events.version
    and m.role=case when operation in ('issue_head','reset_head') then 'head' else 'coach' end));
reset role;

-- 5. 조회와 변경.
set role gym_auth;
create or replace function private.staff_read(t timestamptz,scope text,c uuid,target uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t); data jsonb; m private.admin_memberships; app boolean;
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
    app:=exists(select 1 from private.app_admins p where p.account_id=u);
    if app then
      perform 1 from private.staff_manager(t,c);
    else
      select h.* into m from private.admin_memberships h join app.center_admins a
        on a.auth_user_id=h.account_id and a.center_id=h.center_id and a.revoked_at is null
        where h.account_id=u and h.active and h.center_id=c;
      if m.account_id is null or (m.role<>'head' and (scope<>'history' or not 'history_read'=any(m.permissions))) then
        raise exception '권한 없음' using errcode='GA004';
      end if;
    end if;
    if scope='coaches' then
      select jsonb_agg(jsonb_build_object('accountId',k.id,'loginId',k.login_id,'active',h.active,
        'permissions',h.permissions,'version',h.version) order by k.login_id,k.id) into data
      from private.admin_memberships h join private.accounts k on k.id=h.account_id
      where h.center_id=c and h.role='coach' and (target is null or k.id=target);
      if target is not null and data is null then raise exception '범위 밖' using errcode='GA004'; end if;
    else
      -- 39의 직원 처리는 모두 최고 관리자가 했다(V19 발급 권한). 앱 관리자 행에는 역할만 준다.
      select jsonb_agg(jsonb_build_object('occurredAt',e.occurred_at,'operation',e.operation)
        || case e.actor_kind when 'admin' then jsonb_build_object('actorRole','head','actorLoginId',k.login_id)
             else jsonb_build_object('actorRole','app_admin') end
        || case when app or m.role='head' then jsonb_build_object('accountId',e.target_id) else '{}'::jsonb end
        order by e.occurred_at desc,e.id desc) into data
      from private.staff_events e join private.accounts k on k.id=e.actor_account_id where e.center_id=c;
    end if;
  else raise exception '미등록 조회' using errcode='GA002';
  end if;
  if target is not null then return data->0; end if;
  return coalesce(data,'[]'::jsonb);
end $$;

-- lookup은 X8이다. 결과는 해시로만 대조하므로 V21까지의 사유 없는 reset_head도 이때만 옛 형식 그대로 받는다.
drop function private.staff_request(timestamptz,text,uuid,uuid,jsonb);
create function private.staff_request(t timestamptz,op text,c uuid,r uuid,args jsonb,lookup boolean,
    out kind text,out actor uuid,out issuer uuid,out center uuid,out target uuid,out ver integer,
    out perms text[],out reason text,out digest bytea,out previous uuid)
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
    perform set_config('gym.app_center_id','',true);
    kind:='app_admin';
    select p.qualification_id into actor from private.app_admins p where p.account_id=issuer and p.revoked_at is null;
    if actor is null then raise exception '발급 권한 없음' using errcode='GA004'; end if;
  else
    select a.kind,a.actor into strict kind,actor from private.staff_manager(t,c) a;
  end if;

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
  -- 재활성화는 저장된 권한과 비교해야 필요 여부가 정해진다. 여기서는 형식만 보고 staff_command가 잠금 뒤 판정한다.
  if kind='app_admin' and not creating and (args ? 'reason'
      or not (op='reactivate_coach' or (op='reset_head' and lookup))) then
    fields:=array_append(fields,'reason');
    reason:=private.app_reason(args->'reason');
    normalized:=jsonb_set(normalized,'{reason}',to_jsonb(reason));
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
revoke all on function private.staff_request(timestamptz,text,uuid,uuid,jsonb,boolean) from public;

create or replace function private.staff_result(t timestamptz,op text,c uuid,r uuid,args jsonb) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare u uuid;
begin
  select previous into u from private.staff_request(t,op,c,r,args,true);
  if u is null then return jsonb_build_object('state','UNKNOWN'); end if;
  return jsonb_build_object('state','DONE','result',jsonb_build_object('accountId',u));
end $$;

-- V19의 잠금 순서(결과 키 → 관련 U 오름차순 → 발급자 S → C)와 반환값은 그대로다.
create or replace function private.staff_command(t timestamptz,op text,c uuid,r uuid,args jsonb,h text,
    out account_id uuid,out issued boolean)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  start_req record; q record; stored private.admin_memberships; saved private.admin_memberships;
  must_change boolean; action text; before_value jsonb; after_value jsonb;
  needs_hash boolean:=op in ('issue_head','reset_head','issue_coach','reset_coach','reactivate_coach');
begin
  select * into start_req from private.staff_request(t,op,c,r,args,false);
  if (h is not null)<>needs_hash or h='' then raise exception '발급값 오류' using errcode='GA002'; end if;
  perform private.lock_request_key(start_req.kind,start_req.actor,op,r);
  perform private.lock_account(least(start_req.issuer,start_req.target));
  if start_req.target is not null then
    perform private.lock_account(greatest(start_req.issuer,start_req.target));
  end if;
  perform private.admin_actor(t,false);
  perform 1 from app.centers b where b.id=start_req.center for no key update;
  if not found then raise exception '센터 접근 불가' using errcode='GA004'; end if;
  select * into q from private.staff_request(t,op,c,r,args,false);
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
    saved.version:=1;
  else
    account_id:=q.target;
    select m.* into stored from private.admin_memberships m where m.account_id=q.target and m.version=q.ver;
    if not found or stored.active=(op='reactivate_coach') then
      raise exception '버전 또는 상태 변경' using errcode='GA005';
    end if;
    -- 앱 관리자의 재활성화는 권한 집합이 달라질 때만 권한 변경으로 보고 사유를 받는다.
    if q.kind='app_admin' and op='reactivate_coach'
        and (q.reason is null)<>(q.perms @> stored.permissions and q.perms <@ stored.permissions) then
      raise exception '권한 변경과 사유 불일치' using errcode='GA002';
    end if;
    select k.temporary_hash is not null into strict must_change from private.accounts k where k.id=q.target;
    if op<>'replace_coach_permissions' then
      action:=case op when 'deactivate_coach' then 'deactivate' when 'reactivate_coach' then 'reactivate' else 'reset' end;
      perform private.reset_center_admin(q.center,q.target,action,h,t);
    end if;
    update private.admin_memberships m set permissions=coalesce(q.perms,m.permissions),version=m.version+1
      where m.account_id=q.target and m.version=q.ver returning m.* into saved;
    if not found then raise exception '버전 변경' using errcode='GA005'; end if;
    if q.reason is not null then
      before_value:=jsonb_build_object('version',stored.version) || case
        when op in ('reset_head','reset_coach') then jsonb_build_object('password_change_required',must_change)
        when op='deactivate_coach' then jsonb_build_object('active',stored.active)
        else jsonb_build_object('permissions',stored.permissions) end;
      select k.temporary_hash is not null into strict must_change from private.accounts k where k.id=q.target;
      after_value:=jsonb_build_object('version',saved.version) || case
        when op in ('reset_head','reset_coach') then jsonb_build_object('password_change_required',must_change)
        when op='deactivate_coach' then jsonb_build_object('active',saved.active)
        else jsonb_build_object('permissions',saved.permissions) end;
    end if;
  end if;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values(q.kind,q.actor,op,r,q.digest,'OK',account_id);
  insert into private.staff_events(occurred_at,center_id,actor_account_id,actor_kind,actor_id,operation,target_id,version,
      reason,before_value,after_value)
    values(t,q.center,q.issuer,q.kind,q.actor,op,account_id,saved.version,q.reason,before_value,after_value);
end $$;
reset role;
set role gym_deploy;
revoke create on schema private from gym_auth;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth to %I with inherit false, set false', current_user);
end $$;
