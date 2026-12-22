-- V24. 앱 관리자의 센터 상세·생성·기본 정보 수정과 그 X8. 최고 관리자가 발급된 센터만 회원 검색(05)과 신청(06)에 연다.
-- 변경 두 개는 직원 관리(V19·V23)처럼 gym_auth의 전용 함수가 처리한다. 센터 업무의 접수·실행(V22 accept_command·run_command)은
-- 대상 C가 이미 있어야 하고 해시에 C가 들어가므로, C를 서버가 만드는 생성을 끼워 넣지 않는다.
-- 05·11의 쓰기는 운영 명령(V4 provision_center·edit_center)을 그대로 불러 값 규칙과 표 권한을 한 곳에 둔다.
-- 정지·복구와 운영 상태 열은 다음 이관에서 더한다.
do $$ begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  execute format('grant gym_deploy, gym_auth, gym_center_provision, gym_member_read, gym_command_exec
    to %I with inherit false, set true', current_user);
end $$;
set role gym_deploy;
grant create on schema private to gym_auth, gym_member_read;
grant create on schema core to gym_command_exec;

-- 1. 이력. 센터 자체를 바꾼 앱 관리자 사건이다. 사유와 전후 값은 V22 제약(center_actions_change_check)대로 항상 NULL이다.
alter table private.center_actions drop constraint center_actions_operation_check,
  add constraint center_actions_operation_check check (operation in ('approve_join','reject_join','admin_disconnect',
    'create_class_type','create_class','issue_pass','revoke_pass','change_pass_end','adjust_uses',
    'admin_cancel_hold','admin_book','admin_cancel_booking','admin_cancel_wait','set_attendance',
    'create_center','edit_center')),
  add constraint center_actions_platform_check check (operation not in ('create_center','edit_center')
    or (actor_kind='app_admin' and target_id=center_id));
grant insert(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
  on private.center_actions to gym_auth;
create policy platform_action_add on private.center_actions for insert to gym_auth with check (
  actor_account_id=(select user_id from private.request_actor())
  and operation in ('create_center','edit_center')
  and private.staff_result_scope(actor_kind,actor_id,operation));
grant select(phone,opening_hours,description) on app.centers to gym_auth;
reset role;
set role gym_center_provision;
grant execute on function private.provision_center(uuid,text,text,text,text,text,integer,integer,integer,integer,integer),
  private.edit_center(uuid,text,text,text,text,text) to gym_auth;
reset role;

set role gym_auth;
-- 2. 앱 관리자 자격만 본다. V23 app_center_actor의 조건에서 대상 센터를 떼어 냈고 조건은 같다.
create function private.app_actor(t timestamptz,out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security invoker set search_path='' as $$
begin
  account_id:=private.staff_actor(t);
  select r.session_id,p.qualification_id into session_id,qualification_id
    from private.request_actor() r join private.app_admins p on p.account_id=r.user_id
   where p.revoked_at is null and p.granted_at<=t
     and not exists(select 1 from private.admin_memberships m where m.account_id=r.user_id)
     and not exists(select 1 from app.center_admins a where a.auth_user_id=r.user_id and a.revoked_at is null);
  if not found then raise exception '앱 관리자 자격 없음' using errcode='GA004'; end if;
end $$;
create or replace function private.app_center_actor(t timestamptz,c uuid,
    out account_id uuid,out session_id uuid,out qualification_id uuid)
  language plpgsql stable security invoker set search_path='' as $$
begin
  select a.account_id,a.session_id,a.qualification_id into strict account_id,session_id,qualification_id
    from private.app_actor(t) a;
  if not exists(select 1 from app.centers b where b.id=c) then
    raise exception '앱 관리자 대상 없음' using errcode='GA004';
  end if;
end $$;
-- V23 정의에 센터 생성·수정 결과를 더한다. 두 동작은 선택한 C 없이 자격만으로 연다.
create or replace function private.staff_result_scope(kind text,actor uuid,op text) returns boolean
  language sql stable security invoker set search_path='' as $$
  select case
    when kind='app_admin' and op in ('issue_head','reset_head','create_center','edit_center','issue_coach',
        'replace_coach_permissions','reset_coach','deactivate_coach','reactivate_coach') then exists(
      select 1 from private.app_admins p where p.account_id=(select user_id from private.request_actor())
        and p.qualification_id=actor and p.revoked_at is null
        and (op in ('issue_head','reset_head','create_center','edit_center') or private.staff_app_center() is not null))
    when kind='admin' and op in ('issue_coach','replace_coach_permissions','reset_coach','deactivate_coach',
                                'reactivate_coach') then exists(
      select 1 from app.center_admins a join private.admin_memberships m
        on m.account_id=a.auth_user_id and m.center_id=a.center_id and m.role='head' and m.active
      where a.id=actor and a.auth_user_id=(select user_id from private.request_actor()) and a.revoked_at is null)
    else false end
$$;

-- 3. 회원 검색과 신청이 쓰는 발급 여부. 38의 최고 관리자 행은 지우지 않으므로 한 번 발급하면 계속 참이다(AM3 headIssued와 같은 기준).
create function private.head_issued(c uuid) returns boolean
  language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.admin_memberships m where m.center_id=c and m.role='head')
$$;
revoke all on function private.app_actor(timestamptz),private.head_issued(uuid) from public;
grant execute on function private.head_issued(uuid) to gym_member_read, gym_command_exec;

-- 4. 상세. 자격이 없으면 GA004, 자격이 있고 센터가 없으면 GA002다.
create function private.platform_center(t timestamptz,c uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
  perform 1 from private.app_actor(t);
  select jsonb_build_object('centerId',b.id,'name',b.name,'address',b.address,'phone',b.phone,
      'openingHours',b.opening_hours,'description',b.description,'headIssued',private.head_issued(b.id))
    into v from app.centers b where b.id=c;
  if v is null then raise exception '센터 없음' using errcode='GA002'; end if;
  return v;
end $$;

-- 5. 접수와 X8이 함께 쓰는 판정: 자격 → 입력 → 대상 → 기존 결과. 문자열은 보낸 그대로 저장한다.
--    글자 수 상한은 이 경로에만 둔다. 표에는 제약을 더하지 않아 기존 센터와 운영 명령은 그대로다.
create function private.center_request(t timestamptz,op text,c uuid,r uuid,args jsonb,
    out account uuid,out actor uuid,out digest bytea,out previous uuid)
  language plpgsql stable security invoker set search_path='' as $$
declare
  texts constant jsonb:='{"name":100,"address":200,"phone":50,"openingHours":500,"description":2000}';
  settings constant text[]:=array['openBeforeMin','bookBeforeMin','cancelBeforeMin','remindBeforeMin','waitCapacity'];
  spaces constant text:=U&'\0009\000A\000B\000C\000D\001C\001D\001E\001F\0020\0085\00A0\1680'
                       || U&'\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000';
  keys text[]; k text; prior record;
begin
  select a.account_id,a.qualification_id into strict account,actor from private.app_actor(t) a;
  if r is null or op is null or op not in ('create_center','edit_center') or (c is null)<>(op='create_center')
      or jsonb_typeof(args) is distinct from 'object' then
    raise exception '잘못된 요청' using errcode='GA002';
  end if;
  keys:=array(select jsonb_object_keys(texts)) || case when op='create_center' then settings else '{}' end;
  if not args ?& keys or args-keys<>'{}'::jsonb then
    raise exception '항목 누락 또는 알 수 없는 항목' using errcode='GA002';
  end if;
  for k in select jsonb_object_keys(texts) loop
    if jsonb_typeof(args->k)<>'string' or char_length(args->>k)>(texts->>k)::integer then
      raise exception '기본 정보 오류' using errcode='GA002';
    end if;
  end loop;
  if btrim(args->>'name',spaces)='' then raise exception '공백 이름' using errcode='GA002'; end if;
  if op='create_center' then
    foreach k in array settings loop
      if jsonb_typeof(args->k)<>'number' or (args->>k) !~ '^[0-9]{1,10}$' or (args->>k)::bigint>2147483647 then
        raise exception '설정 오류' using errcode='GA002';
      end if;
    end loop;
    if (args->>'remindBeforeMin')::integer<1
        or (args->>'openBeforeMin')::integer<=(args->>'bookBeforeMin')::integer then
      raise exception '설정 범위' using errcode='GA002';
    end if;
  elsif not exists(select 1 from app.centers b where b.id=c) then
    raise exception '센터 없음' using errcode='GA002';
  end if;
  -- 생성의 C는 해시에 넣지 않는다. 같은 요청의 재전송은 먼저 만든 C를 찾는다.
  digest:=private.command_input_hash(jsonb_build_object('centerId',c)||args);
  select * into prior from private.resolve_result('app_admin',actor,op,r,digest);
  if found then
    if prior.state='CONFLICT' then raise exception '다른 요청' using errcode='GA006'; end if;
    previous:=prior.result_ref;
  end if;
end $$;
revoke all on function private.center_request(timestamptz,text,uuid,uuid,jsonb) from public;

create function private.center_result(t timestamptz,op text,c uuid,r uuid,args jsonb) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare v uuid;
begin
  select q.previous into strict v from private.center_request(t,op,c,r,args) q;
  if v is null then return jsonb_build_object('state','UNKNOWN'); end if;
  return jsonb_build_object('state','DONE','result',jsonb_build_object('centerId',v));
end $$;

-- 6. 변경. 잠금 순서는 다른 앱 관리자 변경과 같은 결과 키 → U → S → C이고, 잠근 뒤 자격과 기존 결과를 다시 읽는다.
--    수정은 버전을 받지 않는다. C를 나중에 잠근 저장이 남는다.
create function private.center_command(t timestamptz,op text,c uuid,r uuid,args jsonb) returns uuid
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare first record; q record; center uuid;
begin
  select * into strict first from private.center_request(t,op,c,r,args);
  perform private.lock_request_key('app_admin',first.actor,op,r);
  perform private.lock_account(first.account);
  perform private.admin_actor(t,false);
  select * into strict q from private.center_request(t,op,c,r,args);
  if q.actor<>first.actor then raise exception '주체 변경' using errcode='GA004'; end if;
  if q.previous is not null then return q.previous; end if;
  if op='create_center' then
    center:=private.provision_center(gen_random_uuid(),args->>'name',args->>'address',args->>'phone',
      args->>'openingHours',args->>'description',(args->>'openBeforeMin')::integer,(args->>'bookBeforeMin')::integer,
      (args->>'cancelBeforeMin')::integer,(args->>'remindBeforeMin')::integer,(args->>'waitCapacity')::integer);
  else
    center:=private.edit_center(c,args->>'name',args->>'address',args->>'phone',args->>'openingHours',
      args->>'description');
  end if;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values('app_admin',q.actor,op,r,q.digest,'OK',center);
  insert into private.center_actions(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)
    values(gen_random_uuid(),center,'app_admin',q.account,q.actor,op,center,t);
  return center;
end $$;
revoke all on function private.platform_center(timestamptz,uuid),
  private.center_result(timestamptz,text,uuid,uuid,jsonb),
  private.center_command(timestamptz,text,uuid,uuid,jsonb) from public;
grant execute on function private.platform_center(timestamptz,uuid),
  private.center_result(timestamptz,text,uuid,uuid,jsonb),
  private.center_command(timestamptz,text,uuid,uuid,jsonb) to gym_app;
reset role;

-- 7. 05. V4 정의에 발급 조건 한 줄만 더한다. 이미 등록·신청한 센터라도 검색에서는 같은 기준이고, 09는 바뀌지 않는다.
set role gym_member_read;
create or replace function private.search_centers(p_now timestamptz, p_query text) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_q text;
  v_data jsonb;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  v_q := pg_catalog.lower(pg_catalog.btrim(p_query));
  if v_q = '' then
    v_q := null;
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'center_id', c.id, 'name', c.name, 'address', c.address, 'phone', c.phone,
           'opening_hours', c.opening_hours, 'description', c.description,
           'status', case
             when exists (select 1 from app.center_members m
                           where m.center_id = c.id and m.member_id = a.member_id and m.status = 'active') then 'active'
             when exists (select 1 from app.join_requests j
                           where j.center_id = c.id and j.member_id = a.member_id and j.status = 'pending') then 'pending'
             when exists (select 1 from app.join_requests j
                           where j.center_id = c.id and j.member_id = a.member_id and j.status = 'rejected'
                             and j.rejection_card_ended_at is null) then 'rejected'
             else 'none' end)
         order by c.name collate "C", c.id), '[]'::jsonb)
    into v_data
    from app.centers c
   where (v_q is null or pg_catalog.strpos(pg_catalog.lower(c.name), v_q) > 0)
     and private.head_issued(c.id);
  return v_data;
end $$;
reset role;

-- 8. 06. V4 정의에 C 잠금 뒤 발급 확인만 더한다. 발급(AM-head)도 같은 C를 잠그므로 먼저 잠근 쪽이 확정된다.
--    없는 센터와 같은 GA004라 회원은 미발급인지 구별할 수 없다.
set role gym_command_exec;
create or replace function core.request_join(p_center_id uuid, p_member_id uuid, p_now timestamptz, p_arguments jsonb)
  returns uuid
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_terms uuid[];
  v_j uuid;
begin
  perform 1 from app.members m where m.id = p_member_id for no key update;
  if not found then
    raise exception 'request_join: 회원 없음' using errcode = 'GA001';
  end if;
  perform core.lock_center(p_center_id);
  perform core.recheck_actor(p_now, 'member', p_member_id, p_center_id);
  if not private.head_issued(p_center_id) then
    raise exception 'request_join: 신청할 수 없는 센터' using errcode = 'GA004';
  end if;
  if exists (select 1 from app.center_members cm
              where cm.center_id = p_center_id and cm.member_id = p_member_id and cm.status = 'active')
     or exists (select 1 from app.join_requests j
                 where j.center_id = p_center_id and j.member_id = p_member_id and j.status = 'pending') then
    raise exception 'request_join: 이미 등록·신청 중' using errcode = 'GA005';
  end if;
  v_terms := core.check_terms(p_now, array['center_share'], array[(p_arguments ->> 'term_id')::uuid]);
  update app.join_requests j set rejection_card_ended_at = greatest(p_now, j.resolved_at)
   where j.center_id = p_center_id and j.member_id = p_member_id and j.status = 'rejected'
     and j.rejection_card_ended_at is null;
  insert into app.join_requests (center_id, member_id, status) values (p_center_id, p_member_id, 'pending')
  returning id into v_j;
  insert into app.center_consents (request_id, center_id, subject_id, term_id, accepted_at)
  values (v_j, p_center_id, p_member_id, v_terms[1], p_now);
  return v_j;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_member_read;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_center_provision, gym_member_read, gym_command_exec
    to %I with inherit false, set false', current_user);
end $$;
