-- V27. 센터 활동 이력 조회 Y9. 목록 list_activities와 한 건 get_activity.
-- · 원천은 센터 업무 이력 center_actions와 직원 계정 이력 staff_events 둘이다. 동작 이름이 겹치지 않아 그대로 합친다.
--   원장·예약 사건·연결 이력은 같은 일의 세부 결과라 쓰지 않는다. V21 이전 업무와 사유 없는 행은 지어내지 않는다.
-- · 목록 소유자 gym_activity_read는 사유·전후 값 열을 읽을 권한이 없다. 상세 소유자 gym_activity_detail만 읽고,
--   그 RLS는 최고 관리자와 센터를 고른 앱 관리자에게만 열린다. gym_app에는 두 함수의 EXECUTE만 준다.
-- · 두 역할이 읽는 행은 모두 activity_center()가 현재 세션에서 확인한 센터 하나로 좁힌다.
-- · 센터 상태(정지)는 보지 않는다. 이력을 지우는 작업도 만들지 않는다.
do $$
declare
  r text;
  a record;
begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  foreach r in array array['gym_activity_read','gym_activity_detail'] loop
    select * into a from pg_catalog.pg_roles where rolname=r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '% 역할 속성 불일치',r;
    end if;
  end loop;
  execute format('grant gym_deploy, gym_auth, gym_activity_read, gym_activity_detail to %I with inherit false, set true',
    current_user);
end $$;
set role gym_activity_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_activity_detail; alter default privileges revoke execute on functions from public; reset role;
set role gym_deploy;
grant usage on schema app, private to gym_activity_read;
grant usage on schema private to gym_activity_detail;
grant create on schema private to gym_auth, gym_activity_read, gym_activity_detail;
grant execute on function private.utc_text(timestamptz) to gym_activity_read;

-- 1. 계정 이력의 외부 사건 ID. 숫자 id는 ST-history의 정렬에만 쓰고 밖으로 내보내지 않는다. 기존 행은 열을 더하면서 채워진다.
alter table private.staff_events add column event_id uuid not null default gen_random_uuid() unique;
comment on column private.staff_events.event_id is 'Y9 eventId. center_actions.id와 같은 쓰임이다';

-- 2. 첫 버전이 다루는 동작 24개와 대상 종류. 필터 허용값도 이 표다. 새 변경을 열 때 함께 더한다.
--    set_attendance(53)는 이력 제약에만 있고 아직 호출이 없어 넣지 않는다.
create function private.activity_operations() returns table(operation text,target_type text)
  language sql immutable security invoker set search_path='' as $$
  values ('create_center','center'),('edit_center','center'),('suspend_center','center'),('resume_center','center'),
    ('issue_head','account'),('reset_head','account'),('issue_coach','account'),('replace_coach_permissions','account'),
    ('reset_coach','account'),('deactivate_coach','account'),('reactivate_coach','account'),
    ('approve_join','application'),('reject_join','application'),('admin_disconnect','member'),
    ('create_class_type','classType'),('create_class','class'),
    ('issue_pass','pass'),('revoke_pass','pass'),('change_pass_end','pass'),('adjust_uses','pass'),
    ('admin_cancel_hold','hold'),('admin_book','booking'),('admin_cancel_booking','booking'),('admin_cancel_wait','booking')
$$;
-- 저장된 전후 값의 키를 응답 키로 바꾼다. 동작마다 정한 키와 정확히 같지 않으면 내보내지 않고 오류로 끝낸다.
create function private.activity_change(op text,stored jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  names constant jsonb:='{"status":"status","revoked_at":"revokedAt","remaining_uses":"remainingUses","ends_on":"endsOn",
    "total_uses":"totalUses","center_status":"centerStatus","status_version":"statusVersion","version":"version",
    "password_change_required":"passwordChangeRequired","permissions":"permissions","active":"active"}';
  keys text[]:=case
    when op='admin_disconnect' then array['status']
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
revoke all on function private.activity_operations(),private.activity_change(text,jsonb) from public;
grant execute on function private.activity_operations() to gym_activity_read;
grant execute on function private.activity_change(text,jsonb) to gym_activity_detail;
reset role;

-- 3. 열람자 판정. ST-history와 Y9가 같은 규칙을 쓴다: 최고 관리자, history_read 코치, 센터를 고른 앱 관리자.
set role gym_auth;
create function private.history_viewer(t timestamptz,c uuid,out full_view boolean,out permissions text[])
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t); m private.admin_memberships;
begin
  if exists(select 1 from private.app_admins p where p.account_id=u) then
    perform 1 from private.staff_manager(t,c);
    full_view:=true;
    permissions:=private.staff_permissions();
    return;
  end if;
  select h.* into m from private.admin_memberships h join app.center_admins a
    on a.auth_user_id=h.account_id and a.center_id=h.center_id and a.revoked_at is null
    where h.account_id=u and h.active and h.center_id=c;
  if m.account_id is null or (m.role<>'head' and not 'history_read'=any(m.permissions)) then
    raise exception '권한 없음' using errcode='GA004';
  end if;
  full_view:=m.role='head';
  permissions:=case when full_view then private.staff_permissions() else m.permissions end;
end $$;
-- RLS용. 현재 세션이 이력을 읽을 수 있는 센터 하나, 없으면 NULL이라 닫힌다. detail은 사유·전후 값이며 코치를 뺀다.
-- 앱 관리자의 C는 V22처럼 staff_manager가 확인해 둔 거래 한정 값이다.
-- 본인 계정과 세션을 먼저 정한 뒤 그 한 건만 찾는다. 한 문장으로 이으면 모든 센터의 직원을 훑는 계획이 나온다.
create function private.activity_center(detail boolean) returns uuid
  language plpgsql stable security definer set search_path='' as $$
declare c uuid; actor record; s private.auth_sessions; m private.admin_memberships;
begin
  select r.center_id into c from private.app_business_reader() r;
  if c is not null then return c; end if;
  select r.user_id,r.session_id into actor from private.request_actor() r;
  select x.* into s from private.auth_sessions x where x.id=actor.session_id and x.account_id=actor.user_id;
  if s.id is null or s.initial_only or private.admin_live(s,statement_timestamp()) is not true
      or exists(select 1 from private.app_admins p where p.account_id=actor.user_id) then
    return null;
  end if;
  select x.* into m from private.admin_memberships x where x.account_id=actor.user_id and x.active;
  if m.account_id is null or (m.role<>'head' and (detail or not 'history_read'=any(m.permissions)))
      or not exists(select 1 from app.center_admins a
        where a.auth_user_id=m.account_id and a.center_id=m.center_id and a.revoked_at is null) then
    return null;
  end if;
  return m.center_id;
end $$;
revoke all on function private.history_viewer(timestamptz,uuid),private.activity_center(boolean) from public;
grant execute on function private.history_viewer(timestamptz,uuid),private.activity_center(boolean)
  to gym_activity_read, gym_activity_detail;
-- V25 정의에서 이력 열람자 판정만 위 함수로 옮겼다. 입력과 응답은 그대로다.
create or replace function private.staff_read(t timestamptz,scope text,c uuid,target uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t); data jsonb; m private.admin_memberships; full_view boolean;
begin
  if scope in ('centers','accounts') then
    if not exists(select 1 from private.app_admins p where p.account_id=u and p.revoked_at is null) then
      raise exception '앱 관리자 전용' using errcode='GA004';
    end if;
    if scope='centers' then
      select jsonb_agg(jsonb_build_object('centerId',b.id,'name',b.name,'address',b.address,
        'headIssued',exists(select 1 from private.admin_memberships h where h.center_id=b.id and h.role='head'),
        'centerStatus',b.status,'statusVersion',b.status_version)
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
  elsif scope='coaches' then
    if exists(select 1 from private.app_admins p where p.account_id=u) then
      perform 1 from private.staff_manager(t,c);
    else
      select h.* into m from private.admin_memberships h join app.center_admins a
        on a.auth_user_id=h.account_id and a.center_id=h.center_id and a.revoked_at is null
        where h.account_id=u and h.active and h.center_id=c;
      if m.account_id is null or m.role<>'head' then raise exception '권한 없음' using errcode='GA004'; end if;
    end if;
    select jsonb_agg(jsonb_build_object('accountId',k.id,'loginId',k.login_id,'active',h.active,
      'permissions',h.permissions,'version',h.version) order by k.login_id,k.id) into data
    from private.admin_memberships h join private.accounts k on k.id=h.account_id
    where h.center_id=c and h.role='coach' and (target is null or k.id=target);
    if target is not null and data is null then raise exception '범위 밖' using errcode='GA004'; end if;
  elsif scope='history' then
    select v.full_view into strict full_view from private.history_viewer(t,c) v;
    -- 39의 직원 처리는 모두 최고 관리자가 했다(V19 발급 권한). 앱 관리자 행에는 역할만 준다.
    select jsonb_agg(jsonb_build_object('occurredAt',e.occurred_at,'operation',e.operation)
      || case e.actor_kind when 'admin' then jsonb_build_object('actorRole','head','actorLoginId',k.login_id)
           else jsonb_build_object('actorRole','app_admin') end
      || case when full_view then jsonb_build_object('accountId',e.target_id) else '{}'::jsonb end
      order by e.occurred_at desc,e.id desc) into data
    from private.staff_events e join private.accounts k on k.id=e.actor_account_id where e.center_id=c;
  else raise exception '미등록 조회' using errcode='GA002';
  end if;
  if target is not null then return data->0; end if;
  return coalesce(data,'[]'::jsonb);
end $$;
reset role;

-- 4. 열 권한과 RLS.
set role gym_deploy;
grant select(id,center_id,occurred_at,actor_kind,actor_account_id,operation,target_id) on private.center_actions
  to gym_activity_read;
grant select(event_id,center_id,occurred_at,actor_kind,actor_account_id,operation,target_id) on private.staff_events
  to gym_activity_read;
grant select(id,center_id,operation,reason,before_value,after_value) on private.center_actions to gym_activity_detail;
grant select(event_id,center_id,operation,reason,before_value,after_value) on private.staff_events to gym_activity_detail;
create policy activity_read on private.center_actions for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on private.staff_events for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_detail on private.center_actions for select to gym_activity_detail
  using (center_id=(select private.activity_center(true)));
create policy activity_detail on private.staff_events for select to gym_activity_detail
  using (center_id=(select private.activity_center(true)));
-- 처리자와 대상의 표시 값. 38에 소속이 있는 계정만 보이므로 앱 관리자의 아이디는 이 역할이 읽을 수 없다.
grant select(account_id,center_id,role) on private.admin_memberships to gym_activity_read;
grant select(id,login_id) on private.accounts to gym_activity_read;
grant select(id,name) on app.centers, app.members to gym_activity_read;
grant select(center_id,request_id) on app.membership_links to gym_activity_read;
grant select(id,center_id,member_id,status) on app.center_members to gym_activity_read;
grant select(center_id,center_member_id,snapshot_no,name) on app.member_snapshots to gym_activity_read;
grant select(id,center_id,center_member_id,name) on app.passes to gym_activity_read;
grant select(id,center_id,name) on app.class_types to gym_activity_read;
grant select(id,center_id,pass_id) on app.pass_holds to gym_activity_read;
grant select(id,center_id,title,starts_at) on app.classes to gym_activity_read;
grant select(id,center_id,center_member_id,class_id) on app.bookings to gym_activity_read;
create policy activity_read on private.admin_memberships for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on private.accounts for select to gym_activity_read
  using (id in (select m.account_id from private.admin_memberships m));
create policy activity_read on app.centers for select to gym_activity_read
  using (id=(select private.activity_center(false)));
create policy activity_read on app.membership_links for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.center_members for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.members for select to gym_activity_read
  using (id in (select m.member_id from app.center_members m where m.status='active'));
create policy activity_read on app.member_snapshots for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.passes for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.class_types for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.pass_holds for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.classes for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
create policy activity_read on app.bookings for select to gym_activity_read
  using (center_id=(select private.activity_center(false)));
reset role;

-- 5. 목록과 한 건이 함께 쓰는 행. 센터와 기간으로 먼저 좁히고 대상 종류마다 한 번씩 조인한다. 이름은 지금 값이다.
--    대상을 읽을 수 없으면 targetId와 targetLabel을 함께 뺀다. 사유와 전후 값은 여기서 읽을 수 없다.
--    기간·동작·사건 인자는 NULL이면 조건에서 빠진다. 그 값에 맞는 인덱스를 고르도록 계획을 매번 새로 세운다.
set role gym_activity_read;
create function private.activity_rows(t timestamptz,c uuid,since timestamptz,until timestamptz,op text,event uuid)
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
    -- 코치는 계정 대상을 보지 못하고, 신청·수업은 해당 조회 권한이 더 있어야 한다.
    select e.*,o.target_type,case
        when o.target_type='account' then v.full_view
        when o.target_type='application' then 'application_manage'=any(v.permissions)
        when o.target_type='class' then 'schedule_read'=any(v.permissions)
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
    cross join lateral (select
      coalesce(gym.id,who.id,link.request_id,case when y.target_type='member' then person.id end,hold.id,pass.id,kind.id,booking.id,lesson.id) as id,
      coalesce(gym.name,who.login_id,case when y.target_type='member' then person.name end,pass.name,kind.name,
        lesson.title||' · '||to_char(lesson.starts_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI')) as label) target;
end $$;
revoke all on function private.activity_rows(timestamptz,uuid,timestamptz,timestamptz,text,uuid) from public;
grant execute on function private.activity_rows(timestamptz,uuid,timestamptz,timestamptz,text,uuid) to gym_activity_detail;

-- 6. 목록. 권한을 먼저 보고 입력을 본다. 기간은 한국 날짜로 시작 포함·끝 제외, 최대 93일이다.
create function private.list_activities(t timestamptz,c uuid,from_date date,until_date date,op text) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare data jsonb; broken bigint;
begin
  perform 1 from private.history_viewer(t,c);
  if from_date is null or until_date is null or from_date>=until_date or until_date-from_date>93
      or (op is not null and not exists(select 1 from private.activity_operations() o where o.operation=op)) then
    raise exception '활동 이력 조회 조건 오류' using errcode='GA002';
  end if;
  select coalesce(jsonb_agg(r.item order by r.occurred_at desc,r.event_id desc),'[]'::jsonb),
      count(*) filter(where r.item->>'targetType' is null or r.item->>'actorRole' is null
        or r.item ? 'actorLoginId' and r.item->>'actorLoginId' is null)
    into data,broken
    from private.activity_rows(t,c,from_date::timestamp at time zone 'Asia/Seoul',
      until_date::timestamp at time zone 'Asia/Seoul',op,null) r;
  -- 일부 행만 빼거나 빈 값을 주지 않는다.
  if broken>0 then raise exception 'list_activities: 정하지 않은 동작 또는 처리자' using errcode='22023'; end if;
  return data;
end $$;
revoke all on function private.list_activities(timestamptz,uuid,date,date,text) from public;
grant execute on function private.list_activities(timestamptz,uuid,date,date,text) to gym_app;
reset role;

-- 7. 한 건. 없는 사건과 다른 센터의 사건은 똑같이 GA004다. 사유와 전후 값은 저장된 행에만, 코치에게는 키 없이 준다.
set role gym_activity_detail;
create function private.get_activity(t timestamptz,c uuid,event uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare v record; data jsonb; d record;
begin
  select * into strict v from private.history_viewer(t,c);
  if event is null then raise exception '사건 누락' using errcode='GA002'; end if;
  select r.item into data from private.activity_rows(t,c,null,null,null,event) r;
  if data is null then raise exception '활동 이력 없음' using errcode='GA004'; end if;
  if data->>'targetType' is null or data->>'actorRole' is null then
    raise exception 'get_activity: 정하지 않은 동작 또는 처리자' using errcode='22023';
  end if;
  if v.full_view then
    select x.operation,x.reason,x.before_value,x.after_value into strict d from (
      select a.operation,a.reason,a.before_value,a.after_value from private.center_actions a where a.id=event and a.center_id=c
      union all
      select s.operation,s.reason,s.before_value,s.after_value from private.staff_events s
       where s.event_id=event and s.center_id=c) x;
    if d.reason is not null then
      data:=data||jsonb_build_object('reason',d.reason,'before',private.activity_change(d.operation,d.before_value),
        'after',private.activity_change(d.operation,d.after_value));
    end if;
  end if;
  return data;
end $$;
revoke all on function private.get_activity(timestamptz,uuid,uuid) from public;
grant execute on function private.get_activity(timestamptz,uuid,uuid) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_activity_read, gym_activity_detail;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_activity_read, gym_activity_detail to %I with inherit false, set false',
    current_user);
end $$;
