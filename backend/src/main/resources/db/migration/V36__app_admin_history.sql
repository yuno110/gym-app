-- V36. 앱 관리자 본인의 로그인 이력(44)과 활동 기록(45), 두 조회(07 12.5절 Q-65, U53·69, N-20).
-- · 활동 기록은 요청 한 번에 한 행이다. 사건 ID는 Spring이 요청마다 하나 만들어 업무 거래에는 설정값 gym.activity_id로 넘긴다.
-- · 성공한 변경은 원 이력(center_actions, staff_events)이 생길 때 트리거가 같은 거래에서 적고 원 사건과 잇는다.
--   업무와 기록이 함께 확정되거나 함께 되돌려진다. 응답을 잃거나 서버가 멈춰도 남는다.
-- · 조회, 거절, 오류와 새 사건이 없는 재전송은 업무 거래가 끝난 뒤 record_app_activity가 같은 ID로 적는다. 이미 있으면 그대로 둔다.
-- · 요청 값에서는 센터 ID만 남긴다. 검색어, 본문, 대상, 사유, 전후 값, IP, 기기는 저장하지 않는다.
-- · 조회는 계정으로 묶는다. 자격을 다시 받아도 본인의 이전 기록이 보이고 다른 앱 관리자의 기록은 RLS에서 막힌다.
-- · 두 기록 모두 한국 달력으로 1년이 되면 보이지 않고 매시 인증 정리에서 지운다. 센터 이력 Y9는 바꾸지 않는다.
do $$
declare
  r text;
  a record;
begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  foreach r in array array['gym_platform_log','gym_platform_read'] loop
    select * into a from pg_catalog.pg_roles where rolname=r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '% 역할 속성 불일치',r;
    end if;
  end loop;
  execute format('grant gym_deploy, gym_auth, gym_auth_prune, gym_platform_log, gym_platform_read to %I with inherit false, set true',
    current_user);
end $$;
set role gym_platform_log; alter default privileges revoke execute on functions from public; reset role;
set role gym_platform_read; alter default privileges revoke execute on functions from public; reset role;

-- 1. 표와 권한.
set role gym_deploy;
grant usage on schema app, private to gym_platform_log;
grant usage on schema private to gym_platform_read;
grant create on schema private to gym_auth, gym_auth_prune, gym_platform_log, gym_platform_read;

-- 기록하는 동작. 변경 이름은 Y9와 같은 목록을 쓰고 조회만 더한다. Spring의 분류표(AppActivityRoutes)와 같아야 한다.
create function private.app_activity_operations() returns table(operation text)
  language sql immutable security invoker set search_path='' as $$
  select o.operation from private.activity_operations() o
  union all
  values ('list_staff_centers'),('get_platform_center'),('list_staff_accounts'),('get_staff_account'),
    ('list_coaches'),('get_coach'),('list_staff_history'),('list_activities'),('get_activity'),
    ('list_join_requests'),('count_join_requests'),('list_link_candidates'),('get_approved_link'),
    ('query_members'),('get_center_member'),('list_class_types'),('list_admin_classes'),('get_class_roster'),
    ('get_today_summary'),('list_center_announcements'),('get_center_announcement'),
    ('get_center_settings'),('list_class_templates')
$$;
revoke all on function private.app_activity_operations() from public;
grant execute on function private.app_activity_operations(),private.activity_operations() to gym_platform_log, gym_platform_read;
grant execute on function private.utc_text(timestamptz) to gym_platform_read;

create table private.app_admin_activities (
  id uuid primary key, -- 요청마다 Spring이 하나 만든다
  occurred_at timestamptz not null,
  account_id uuid not null references private.accounts(id),
  qualification_id uuid not null, -- 요청할 때의 37 자격
  operation text not null check (operation ~ '^[a-z_]{3,40}$'),
  outcome text not null check (outcome in ('success','failure')),
  center_id uuid references app.centers(id),
  center_action_id uuid unique references private.center_actions(id),
  staff_event_id uuid unique references private.staff_events(event_id),
  -- 성공한 변경만 원 사건을 가리킨다. 변경인데 비어 있으면 새 사건이 없는 재전송이다.
  constraint app_admin_activities_source_check check (num_nonnulls(center_action_id,staff_event_id)<=case outcome when 'success' then 1 else 0 end)
);
comment on table private.app_admin_activities is '45 앱 관리자 활동 기록(추가형, 1년)';
create index app_admin_activities_account_idx on private.app_admin_activities(account_id,occurred_at desc,id desc);
create index app_admin_activities_time_idx on private.app_admin_activities(occurred_at);
alter table private.app_admin_activities enable row level security;
alter table private.app_admin_activities force row level security;
revoke all on private.app_admin_activities from public;

-- 쓰는 소유자는 넣기만 한다. 앱 관리자였던 적이 없는 계정의 행은 만들 수 없다.
grant insert on private.app_admin_activities to gym_platform_log;
grant select(account_id) on private.app_admins to gym_platform_log;
grant select(id) on app.centers to gym_platform_log;
create policy platform_log_read on private.app_admins for select to gym_platform_log using (true);
create policy platform_log_read on app.centers for select to gym_platform_log using (true);
create policy app_admin_activity_add on private.app_admin_activities for insert to gym_platform_log with check (
  exists(select 1 from private.app_admins p where p.account_id=app_admin_activities.account_id));

-- 44에 본인 비밀번호 확인·변경과 로그아웃을 더한다. 기존 행은 모두 새 제약을 통과한다.
alter table private.admin_security_events drop constraint admin_security_events_operation_check,
  add constraint admin_security_events_operation_check check (operation in ('login_password','otp_qr','otp_enroll','login_otp',
    'login_lock','replace_start','replace_confirm','replace_cancel','replace_lock','server_recover','server_reset_otp',
    'password_check','password_check_lock','password_change','logout'));
reset role;

-- 2. 인증. 매 요청의 세션 확인에 당시 자격을 함께 준다. 직원은 NULL이다. admin_touch는 그대로 쓴다.
set role gym_auth;
create function private.admin_visit(t timestamptz,out initial boolean,out qualification uuid)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
begin
  initial:=private.admin_touch(t);
  if initial is not null then
    qualification:=private.app_qualification((select r.user_id from private.request_actor() r));
  end if;
end $$;
-- 두 조회의 주체. 번호 확인까지 마친 앱 관리자 본인이다.
create function private.platform_reader(t timestamptz) returns uuid
  language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.staff_actor(t);
begin
  if private.app_qualification(u) is null then raise exception '앱 관리자 전용' using errcode='GA004'; end if;
  return u;
end $$;
-- RLS용. 현재 세션의 앱 관리자 계정, 아니면 NULL이라 닫힌다.
create function private.platform_self() returns uuid
  language sql stable security definer set search_path='' as $$
  select s.account_id from private.request_actor() r
    join private.auth_sessions s on s.id=r.session_id and s.account_id=r.user_id
   where not s.initial_only and private.admin_live(s,statement_timestamp()) and private.app_qualification(s.account_id) is not null
$$;
grant execute on function private.admin_visit(timestamptz) to gym_app;
grant execute on function private.platform_reader(timestamptz),private.platform_self() to gym_platform_read;

-- V35 정의에 본인 비밀번호 확인(D-4)의 실패와 잠금 기록만 더했다.
create or replace function private.admin_fail(attempt uuid,checking boolean,t timestamptz,
    attempts int,seconds int,ip_window int,ip_max int) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; f private.password_failures; u uuid; retry int;
begin
  if checking then s:=private.admin_actor(t,false);
  else
    select k.id into u from private.password_failures x join private.accounts k on k.login_id=x.login_id
      where x.id=attempt and private.app_qualification(k.id) is not null;
    if u is not null then perform private.lock_account(u); end if;
  end if;
  update private.password_failures x set status='failed'
    where x.id=attempt and x.status='pending'
     and ((not checking and x.kind='admin_login') or (checking and x.kind='password_check' and x.session_id=s.id))
    returning * into f;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  retry:=private.admin_retry(f.login_id,f.client_ip_hash,s.id,t,attempts,seconds,ip_window,ip_max,false);
  if checking then
    perform private.app_security_event(s.account_id,'password_check',false,t);
    -- 함께 비교하던 요청이 남아 있으면 마지막 요청이 한 번만 적는다.
    if retry is not null and not exists(select 1 from private.password_failures x where x.kind='password_check'
        and x.session_id=s.id and x.status='pending' and x.cleared_at is null) then
      perform private.app_security_event(s.account_id,'password_check_lock',false,t);
    end if;
  end if;
  if u is not null then
    perform private.app_security_event(u,'login_password',false,t);
    if retry is not null then
      perform private.app_login_locked(u,f.login_id,null,t,attempts,seconds,ip_window,ip_max);
    end if;
  end if;
  return retry;
end $$;

-- V35 정의에 본인 비밀번호 확인의 성공 기록만 더했다.
create or replace function private.admin_finish(attempt uuid,expected text,checking boolean,refresh_hash bytea,
    t timestamptz,ttl int,browser bytea,old_browser bytea,otp_ttl int,
    out account uuid,out sid uuid,out initial boolean,
    out ref uuid,out stage text,out until_at timestamptz,out cipher bytea,out key_ref int)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions; f private.password_failures; k private.accounts; u uuid; q uuid; o private.admin_otp;
begin
  if expected is null or t is null or checking is null or ttl is null or ttl<=0
    or (not checking and (octet_length(browser) is distinct from 32 or coalesce(otp_ttl,0)<=0)) then
    raise exception '시도 입력 오류' using errcode='GA002';
  end if;
  if checking then
    select r.user_id into u from private.request_actor() r;
    perform private.lock_account(u);
    s:=private.admin_actor(t,false);
  end if;
  delete from private.password_failures x where x.id=attempt and x.status='pending'
    and ((not checking and x.kind='admin_login') or (checking and x.kind='password_check' and x.session_id=s.id))
    returning * into f;
  if not found then raise exception '예약 없음' using errcode='GA002'; end if;
  if not checking then
    select a.id into u from private.accounts a where a.login_id=f.login_id;
    if u is null then return; end if;
    perform private.lock_account(u);
  end if;
  select * into k from private.accounts a where a.id=u;
  if not private.admin_enabled(u) or coalesce(k.temporary_hash,k.password_hash) is distinct from expected
    or (k.temporary_hash is not null and (checking or k.temporary_used_at is not null or k.temporary_until<=t))
  then return; end if;
  q:=private.app_qualification(u);
  if q is not null and k.temporary_hash is not null then return; end if;
  account:=u;
  initial:=k.temporary_hash is not null;
  if not checking and old_browser is not null then
    -- 같은 브라우저의 이전 시도를 대체한다.
    update private.admin_otp_challenges set state='closed',secret=null,key_no=null where browser_hash=old_browser and state='open';
  end if;
  if not checking and q is not null then
    select * into o from private.admin_otp x where x.account_id=u;
    stage:=case when o.secret is null then 'enroll' else 'verify' end;
    cipher:=o.secret; key_ref:=o.key_no;
    until_at:=t+make_interval(secs=>otp_ttl);
    insert into private.admin_otp_challenges(account_id,qualification_id,step,version,browser_hash,expires_at)
      values(u,q,stage,coalesce(o.version,0),browser,until_at) returning id into ref;
    perform private.app_security_event(u,'login_password',true,t);
    return;
  end if;
  if checking then
    sid:=s.id;
    update private.auth_sessions set password_verified_at=t where id=s.id;
    perform private.app_security_event(u,'password_check',true,t);
  else
    update private.accounts set last_sign_in_at=t,temporary_used_at=case when initial then t end where id=u;
    insert into private.auth_sessions(account_id,audience,last_active_at,expires_at,initial_only)
      values(u,'admin_web',t,t+case when initial then interval '10 minutes' else make_interval(secs=>ttl) end,initial)
      returning id into sid;
    if not initial then
      insert into private.auth_refresh_tokens(session_id,token_hash,expires_at) values(sid,refresh_hash,t+make_interval(secs=>ttl));
    end if;
  end if;
  update private.password_failures x set cleared_at=greatest(t,x.failed_at)
    where x.cleared_at is null and x.status='failed' and x.kind=f.kind
      and (x.login_id=f.login_id or x.session_id=f.session_id);
end $$;

-- V35 정의에 기록만 더했다. 앱 관리자가 아니면 아무것도 남지 않는다.
create or replace function private.admin_password(t timestamptz,initial boolean,expected text,h text,window_seconds int)
  returns void language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions;
begin
  if initial is null or h is null or h='' or window_seconds is null or window_seconds<=0 then
    raise exception '입력 오류' using errcode='GA002';
  end if;
  perform private.lock_account((select user_id from private.request_actor()));
  s:=private.admin_actor(t,initial);
  if not initial and (s.password_verified_at is null or s.password_verified_at>t
      or s.password_verified_at<=t-make_interval(secs=>window_seconds)) then
    raise exception '재인증 필요' using errcode='GA003';
  end if;
  update private.accounts set password_hash=h,password_changed_at=t,temporary_hash=null,
    temporary_until=null,temporary_used_at=null where id=s.account_id and coalesce(temporary_hash,password_hash)=expected
    and initial=(temporary_used_at is not null);
  if not found then raise exception '비밀번호 변경됨' using errcode='GA005'; end if;
  delete from private.auth_sessions where account_id=s.account_id and (initial or id<>s.id);
  if not initial then update private.auth_sessions set password_verified_at=null where id=s.id; end if;
  perform private.app_otp_close(s.account_id,null);
  perform private.app_security_event(s.account_id,'password_change',true,t);
end $$;

create or replace function private.admin_logout(t timestamptz) returns void
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare s private.auth_sessions;
begin
  s:=private.admin_actor(t,null);
  delete from private.auth_sessions where id=s.id;
  perform private.app_security_event(s.account_id,'logout',true,t);
end $$;
reset role;

-- 3. 저장.
set role gym_platform_log;
-- 업무 거래가 끝난 뒤 부른다. 성공한 변경은 트리거가 같은 ID로 이미 적었으므로 아무 일도 하지 않는다.
-- 경로에 적힌 센터가 없으면 center_id를 비운다. 받은 값을 확인 없이 남기지 않는다.
create function private.record_app_activity(event uuid,t timestamptz,account uuid,qualification uuid,op text,ok boolean,c uuid)
  returns void language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
begin
  if ok is null or not exists(select 1 from private.app_activity_operations() o where o.operation=op) then
    raise exception '활동 기록 입력 오류' using errcode='GA002';
  end if;
  insert into private.app_admin_activities(id,occurred_at,account_id,qualification_id,operation,outcome,center_id)
    values(event,t,account,qualification,op,case when ok then 'success' else 'failure' end,
      (select x.id from app.centers x where x.id=c))
    on conflict do nothing;
end $$;
grant execute on function private.record_app_activity(uuid,timestamptz,uuid,uuid,text,boolean,uuid) to gym_app;

-- 원 이력의 행만 옮긴다. 설정값이 없으면 HTTP 요청이 아니므로 적지 않는다.
create function private.link_app_activity() returns trigger
  language plpgsql volatile security definer set search_path='' as $$
declare event uuid:=nullif(current_setting('gym.activity_id',true),'')::uuid;
begin
  if event is null then return null; end if;
  if tg_table_name='center_actions' then
    insert into private.app_admin_activities(id,occurred_at,account_id,qualification_id,operation,outcome,center_id,center_action_id)
      values(event,new.occurred_at,new.actor_account_id,new.actor_id,new.operation,'success',new.center_id,new.id)
      on conflict do nothing;
  else
    insert into private.app_admin_activities(id,occurred_at,account_id,qualification_id,operation,outcome,center_id,staff_event_id)
      values(event,new.occurred_at,new.actor_account_id,new.actor_id,new.operation,'success',new.center_id,new.event_id)
      on conflict do nothing;
  end if;
  return null;
end $$;
grant execute on function private.link_app_activity() to gym_deploy;
reset role;
set role gym_deploy;
create trigger center_actions_app_activity after insert on private.center_actions
  for each row when (new.actor_kind='app_admin') execute function private.link_app_activity();
create trigger staff_events_app_activity after insert on private.staff_events
  for each row when (new.actor_kind='app_admin') execute function private.link_app_activity();
reset role;
set role gym_platform_log;
revoke execute on function private.link_app_activity() from gym_deploy;
reset role;

-- 4. 조회. 두 표 모두 본인 계정의 행만 보인다.
set role gym_deploy;
grant select(id,occurred_at,account_id,operation,outcome) on private.admin_security_events to gym_platform_read;
grant select(id,occurred_at,account_id,operation,outcome,center_id) on private.app_admin_activities to gym_platform_read;
create policy platform_self_read on private.admin_security_events for select to gym_platform_read
  using (account_id=(select private.platform_self()));
create policy platform_self_read on private.app_admin_activities for select to gym_platform_read
  using (account_id=(select private.platform_self()));
reset role;

-- 한국 날짜로 시작 포함·끝 제외, 시각·사건 ID 내림차순, 한 번에 200건까지다. before는 앞 쪽의 마지막 사건이고 그다음 행부터 준다.
-- 같은 조건에서 볼 수 없는 before는 거절한다. NULL 인자의 조건이 빠지도록 계획을 매번 새로 세운다.
set role gym_platform_read;
create function private.list_login_history(t timestamptz,from_date date,until_date date,result text,before uuid) returns jsonb
  language plpgsql stable security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare
  u uuid:=private.platform_reader(t);
  since timestamptz:=from_date::timestamp at time zone 'Asia/Seoul';
  until timestamptz:=until_date::timestamp at time zone 'Asia/Seoul';
  expired timestamptz:=(t at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul';
  cursor_at timestamptz;
  data jsonb;
begin
  -- 두 시계가 어긋나 RLS만 닫히면 빈 목록처럼 보이므로 세션 오류로 끝낸다.
  if private.platform_self() is distinct from u then raise exception '관리자 세션 없음' using errcode='GA001'; end if;
  if from_date is null or until_date is null or from_date>=until_date
      or (result is not null and result not in ('success','failure')) then
    raise exception '로그인 이력 조회 조건 오류' using errcode='GA002';
  end if;
  if before is not null then
    select e.occurred_at into cursor_at from private.admin_security_events e
      where e.id=before and e.account_id=u and e.occurred_at>=since and e.occurred_at<until and e.occurred_at>expired
        and (result is null or e.outcome=result);
    if cursor_at is null then raise exception '이어 볼 사건 없음' using errcode='GA002'; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('eventId',r.id,'occurredAt',private.utc_text(r.occurred_at),
      'operation',r.operation,'outcome',r.outcome) order by r.occurred_at desc,r.id desc),'[]'::jsonb) into data
    from (select e.id,e.occurred_at,e.operation,e.outcome from private.admin_security_events e
      where e.account_id=u and e.occurred_at>=since and e.occurred_at<until and e.occurred_at>expired
        and (result is null or e.outcome=result)
        and (before is null or (e.occurred_at,e.id)<(cursor_at,before))
      order by e.occurred_at desc,e.id desc limit 200) r;
  return data;
end $$;

create function private.list_app_activities(t timestamptz,from_date date,until_date date,c uuid,op text,before uuid) returns jsonb
  language plpgsql stable security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare
  u uuid:=private.platform_reader(t);
  since timestamptz:=from_date::timestamp at time zone 'Asia/Seoul';
  until timestamptz:=until_date::timestamp at time zone 'Asia/Seoul';
  expired timestamptz:=(t at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul';
  cursor_at timestamptz;
  data jsonb;
begin
  -- 두 시계가 어긋나 RLS만 닫히면 빈 목록처럼 보이므로 세션 오류로 끝낸다.
  if private.platform_self() is distinct from u then raise exception '관리자 세션 없음' using errcode='GA001'; end if;
  if from_date is null or until_date is null or from_date>=until_date
      or (op is not null and not exists(select 1 from private.app_activity_operations() o where o.operation=op)) then
    raise exception '활동 기록 조회 조건 오류' using errcode='GA002';
  end if;
  if before is not null then
    select e.occurred_at into cursor_at from private.app_admin_activities e
      where e.id=before and e.account_id=u and e.occurred_at>=since and e.occurred_at<until and e.occurred_at>expired
        and (c is null or e.center_id=c) and (op is null or e.operation=op);
    if cursor_at is null then raise exception '이어 볼 사건 없음' using errcode='GA002'; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('eventId',r.id,'occurredAt',private.utc_text(r.occurred_at),
      'operation',r.operation,'outcome',r.outcome,'centerId',r.center_id) order by r.occurred_at desc,r.id desc),'[]'::jsonb) into data
    from (select e.id,e.occurred_at,e.operation,e.outcome,e.center_id from private.app_admin_activities e
      where e.account_id=u and e.occurred_at>=since and e.occurred_at<until and e.occurred_at>expired
        and (c is null or e.center_id=c) and (op is null or e.operation=op)
        and (before is null or (e.occurred_at,e.id)<(cursor_at,before))
      order by e.occurred_at desc,e.id desc limit 200) r;
  return data;
end $$;
grant execute on function private.list_login_history(timestamptz,date,date,text,uuid),
  private.list_app_activities(timestamptz,date,date,uuid,text,uuid) to gym_app;
reset role;

-- 5. 매시 인증 정리에 45를 더한다. 44와 같은 한국 달력 1년이다. 나머지는 V35와 같다.
set role gym_deploy;
grant select(id,occurred_at), delete on private.app_admin_activities to gym_auth_prune;
create policy app_admin_activity_prune_read on private.app_admin_activities for select to gym_auth_prune
  using (occurred_at<=(statement_timestamp() at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul');
create policy app_admin_activity_prune_delete on private.app_admin_activities for delete to gym_auth_prune
  using (occurred_at<=(statement_timestamp() at time zone 'Asia/Seoul'-interval '1 year') at time zone 'Asia/Seoul');
reset role;
set role gym_auth_prune;
create or replace function private.prune_auth(p_now timestamptz, p_retention_seconds bigint) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  cutoff timestamptz;
  year_ago timestamptz;
  n integer;
  changed integer;
begin
  perform private.require_job_context();
  if p_now is null or not pg_catalog.isfinite(p_now) or p_retention_seconds is null or p_retention_seconds < 604800 then
    raise exception '인증 보관 기간 오류' using errcode = 'GA002';
  end if;
  cutoff := least(p_now, statement_timestamp()) - pg_catalog.make_interval(secs => p_retention_seconds);
  year_ago := (least(p_now, statement_timestamp()) at time zone 'Asia/Seoul' - interval '1 year') at time zone 'Asia/Seoul';
  delete from private.auth_sessions where expires_at <= p_now;
  get diagnostics n = row_count;
  delete from private.auth_refresh_tokens where expires_at <= p_now;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.otp_challenges where sent_at <= cutoff;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.password_failures where failed_at <= cutoff;
  get diagnostics changed = row_count;
  n := n + changed;
  update private.admin_otp_challenges set state = 'closed', secret = null, key_no = null where state = 'open' and expires_at <= p_now;
  delete from private.admin_otp_challenges where expires_at <= p_now - interval '24 hours';
  get diagnostics changed = row_count;
  n := n + changed;
  update private.admin_otp_replacements set state = 'expired', secret = null, key_no = null where state = 'pending' and expires_at <= p_now;
  delete from private.admin_otp_replacements where expires_at <= year_ago;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.admin_security_events where occurred_at <= year_ago;
  get diagnostics changed = row_count;
  n := n + changed;
  delete from private.app_admin_activities where occurred_at <= year_ago;
  get diagnostics changed = row_count;
  n := n + changed;
  -- 먼저 대기 중인 조회가 자기 판정 시각에 유효한 행을 셀 때까지 36의 경계 행을 지우지 않는다.
  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('phone_status'), 0);
  delete from private.phone_status_lookups where checked_at <= least(p_now, statement_timestamp()) - interval '24 hours';
  get diagnostics changed = row_count;
  return n + changed;
end $$;
reset role;

set role gym_deploy;
revoke create on schema private from gym_auth, gym_auth_prune, gym_platform_log, gym_platform_read;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_auth, gym_auth_prune, gym_platform_log, gym_platform_read to %I with inherit false, set false',
    current_user);
end $$;
