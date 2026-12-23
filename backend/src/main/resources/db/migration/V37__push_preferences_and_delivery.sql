-- V37. 푸시 설정(31, X2)과 푸시 발송(S6~S8), 받은 신호의 내용 확인(S9, E6·E7).
-- · 알림(21)이 새로 생기면 트리거가 같은 거래에서 기기별 발송 대기(24)를 만든다. 업무가 되돌려지면 함께 사라진다.
--   어떤 함수가 알림을 만들든 빠지지 않는다. 이 이관 전에 쌓인 알림에는 만들지 않는다.
-- · 서버가 발송을 켠 연결(gym.push_enabled)에서만 만든다. 꺼져 있던 동안의 알림은 나중에 켜도 나가지 않는다.
-- · 발송 작업자는 점유(claim) → 준비(prepare) → 업체 호출 → 결과(finish)를 각각 짧은 거래로 부른다. 단계마다 소유 역할이 다르고
--   기기 토큰은 준비 역할만, 제목과 본문은 수신·복구 역할만 읽는다.
-- · 시각은 Spring이 넘긴 t와 실제 시각 중 늦은 쪽이다. 서버 시계가 늦어도 수업 시작이 지난 알림을 보내지 않는다.
-- 이미 있던 함수는 V8 core.disconnect, V26 get_profile, V34 get_command_result의 본문에 필요한 줄만 더했다.
-- · 알림을 만드는 업무가 이제 23을 잠그므로 23을 지우는 일과 교착하지 않게 V2 auth_set_password, V3 remove_device, V6 request_withdrawal,
--   V13 register_device·prune_notifications, V36 prune_auth의 잠그는 줄만 고치고, 두 정리에는 한 번에 지우는 상한을 더했다(10절).
do $$
declare
  r text;
  a record;
begin
  if current_user like 'gym\_%' or not exists(select 1 from pg_catalog.pg_roles
      where rolname=current_user and (rolsuper or rolcreaterole)) then
    raise exception '배포 계정 필요';
  end if;
  foreach r in array array['gym_push_create','gym_push_claim','gym_push_prepare','gym_push_finish','gym_push_read','gym_push_resume',
      'gym_push_stop'] loop
    select * into a from pg_catalog.pg_roles where rolname=r;
    if not found then
      execute format('create role %I nologin noinherit nobypassrls',r);
    elsif a.rolcanlogin or a.rolinherit or a.rolbypassrls or a.rolsuper or a.rolcreaterole or a.rolcreatedb then
      raise exception '% 역할 속성 불일치',r;
    end if;
  end loop;
  execute format('grant gym_deploy, gym_actor_check, gym_command_exec, gym_result_read, gym_member_read, gym_member_write, gym_push_create, '
    'gym_push_claim, gym_push_prepare, gym_push_finish, gym_push_read, gym_push_resume, gym_push_stop, gym_auth, gym_auth_prune, '
    'gym_device_write, gym_notification_prune, gym_withdrawal to %I with inherit false, set true',
    current_user);
end $$;
set role gym_push_create; alter default privileges revoke execute on functions from public; reset role;
set role gym_push_claim; alter default privileges revoke execute on functions from public; reset role;
set role gym_push_prepare; alter default privileges revoke execute on functions from public; reset role;
set role gym_push_finish; alter default privileges revoke execute on functions from public; reset role;
set role gym_push_read; alter default privileges revoke execute on functions from public; reset role;
set role gym_push_resume; alter default privileges revoke execute on functions from public; reset role;
set role gym_push_stop; alter default privileges revoke execute on functions from public; reset role;

-- 1. 22 종류별 설정과 24 발송 대기(둘 다 변경형).
set role gym_deploy;
grant usage on schema app, private to gym_push_create, gym_push_claim, gym_push_prepare, gym_push_finish, gym_push_read, gym_push_resume,
  gym_push_stop;
grant create on schema private to gym_result_read, gym_member_read, gym_member_write, gym_push_create, gym_push_claim, gym_push_prepare,
  gym_push_finish, gym_push_read, gym_push_resume, gym_push_stop, gym_auth, gym_auth_prune, gym_device_write, gym_notification_prune,
  gym_withdrawal;
grant create on schema core to gym_command_exec;

create table app.notification_preferences (
  member_id uuid not null references app.members(id) on delete cascade,
  kind text not null check (kind in ('registration','disconnected','booked','promoted','booking_cancelled','wait_ended','class_cancelled',
    'class_reminder','pass_issued','pass_changed','pass_expiring','announcement')),
  enabled boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  primary key (member_id,kind)
);
comment on table app.notification_preferences is '22 종류별 푸시 설정(변경형). 행이 없으면 켜짐이다';
create trigger notification_preferences_set_row_timestamps before insert or update on app.notification_preferences
  for each row execute function private.set_row_timestamps();

create table app.push_outbox (
  id uuid not null default gen_random_uuid() primary key,
  member_id uuid not null,
  notification_id uuid not null,
  device_id uuid not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','skipped','failed')),
  attempts integer not null default 0 check (attempts>=0),
  approved_attempt integer check (approved_attempt>0 and approved_attempt=attempts),
  available_at timestamptz not null,
  lease_until timestamptz,
  last_error_code text check (last_error_code ~ '^[a-z_]{1,40}$'),
  -- 업체가 받아들인 뒤 영수증을 확인할 때까지만 있다. 무효 토큰을 지울 때 그 사이 갱신한 등록을 구별한다.
  ticket_id text check (ticket_id ~ '^[A-Za-z0-9-]{1,100}$'),
  ticket_at timestamptz,
  ticket_registered_at timestamptz,
  receipt_due_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null,
  constraint push_outbox_notification_id_device_id_key unique (notification_id,device_id),
  constraint push_outbox_lease_check check ((status='sending')=(lease_until is not null)),
  constraint push_outbox_ticket_check check (num_nonnulls(ticket_id,ticket_at,ticket_registered_at,receipt_due_at) in (0,4)
    and (ticket_id is null or status='sent')),
  foreign key (member_id,notification_id) references app.notifications(member_id,id) on delete cascade,
  foreign key (member_id,device_id) references app.push_devices(member_id,id) on delete cascade
);
comment on table app.push_outbox is '24 기기별 발송 대기(변경형). 21이나 23이 지워지면 함께 지워진다';
create index push_outbox_due_idx on app.push_outbox (status,available_at);
create index push_outbox_lease_idx on app.push_outbox (lease_until) where status='sending';
create index push_outbox_device_idx on app.push_outbox (device_id);
create index push_outbox_receipt_idx on app.push_outbox (receipt_due_at) where ticket_id is not null;
create trigger push_outbox_set_row_timestamps before insert or update on app.push_outbox
  for each row execute function private.set_row_timestamps();
alter table app.notification_preferences enable row level security;
alter table app.notification_preferences force row level security;
alter table app.push_outbox enable row level security;
alter table app.push_outbox force row level security;
revoke all on app.notification_preferences, app.push_outbox from public;

-- 2. 역할별 표 권한. 열은 각 함수가 쓰는 것만 준다.
-- 생성: 토큰, 제목, 본문을 읽지 못한다. 기기 행은 외래 키가 잡을 잠금을 미리 ID순으로 잡는다.
grant select(id,push_enabled) on app.members to gym_push_create;
create policy members_push_create on app.members for select to gym_push_create using (true);
grant select(member_id,kind,enabled) on app.notification_preferences to gym_push_create;
create policy preferences_push_create on app.notification_preferences for select to gym_push_create using (true);
grant select(id,member_id,session_id),update(id) on app.push_devices to gym_push_create;
create policy devices_push_create on app.push_devices for select to gym_push_create using (true);
create policy devices_push_create_lock on app.push_devices for update to gym_push_create using (true) with check (false);
grant select(id,expires_at) on private.auth_sessions to gym_push_create;
create policy sessions_push_create on private.auth_sessions for select to gym_push_create using (true);
grant insert(member_id,notification_id,device_id,available_at) on app.push_outbox to gym_push_create;
create policy outbox_push_create on app.push_outbox for insert to gym_push_create
  with check (status='pending' and attempts=0 and lease_until is null and approved_attempt is null);

-- 점유와 오래된 대기 끝내기: 24만.
grant select(id,status,attempts,available_at,lease_until,last_error_code),
      update(status,attempts,approved_attempt,lease_until,last_error_code) on app.push_outbox to gym_push_claim;
create policy outbox_push_claim_select on app.push_outbox for select to gym_push_claim using (true);
create policy outbox_push_claim_update on app.push_outbox for update to gym_push_claim
  using (status in ('pending','sending')) with check (status in ('sending','skipped','failed') and approved_attempt is null);

-- 준비, 수신, 복구가 같은 조건을 다시 본다. 준비만 토큰을, 수신·복구만 제목과 본문을 읽는다.
grant select(id,auth_user_id,push_enabled) on app.members to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(member_id,kind,enabled) on app.notification_preferences to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(id,member_id,session_id,registered_at) on app.push_devices to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(id,account_id,audience,expires_at) on private.auth_sessions to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(center_id,member_id,status) on app.center_members to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(id,member_id,center_id,kind,push_before,created_at) on app.notifications to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(id,member_id,notification_id,device_id,status) on app.push_outbox to gym_push_prepare, gym_push_read, gym_push_resume;
grant select(token,platform),update(id) on app.push_devices to gym_push_prepare;
grant select(attempts,approved_attempt,lease_until),update(status,approved_attempt,lease_until,last_error_code) on app.push_outbox
  to gym_push_prepare;
create policy members_push_prepare on app.members for select to gym_push_prepare using (true);
create policy preferences_push_prepare on app.notification_preferences for select to gym_push_prepare using (true);
create policy devices_push_prepare on app.push_devices for select to gym_push_prepare using (true);
create policy devices_push_prepare_lock on app.push_devices for update to gym_push_prepare using (true) with check (false);
create policy sessions_push_prepare on private.auth_sessions for select to gym_push_prepare using (audience='member_app');
create policy links_push_prepare on app.center_members for select to gym_push_prepare using (status='active');
create policy notifications_push_prepare on app.notifications for select to gym_push_prepare using (true);
create policy outbox_push_prepare_select on app.push_outbox for select to gym_push_prepare using (true);
create policy outbox_push_prepare_update on app.push_outbox for update to gym_push_prepare
  using (status='sending' and approved_attempt is null) with check (status='skipped' or (status='sending' and approved_attempt=attempts));

-- 수신·복구: 요청한 회원 본인의 행만.
grant select(title,body,registration_result,class_id,class_date,pass_id,announcement_id) on app.notifications to gym_push_read, gym_push_resume;
grant select(attempts) on app.push_outbox to gym_push_read, gym_push_resume;
create policy members_push_read on app.members for select to gym_push_read, gym_push_resume
  using (auth_user_id=(select a.user_id from private.request_actor() a));
create policy preferences_push_read on app.notification_preferences for select to gym_push_read, gym_push_resume
  using (member_id in (select m.id from app.members m));
create policy devices_push_read on app.push_devices for select to gym_push_read, gym_push_resume
  using (session_id=(select a.session_id from private.request_actor() a) and member_id in (select m.id from app.members m));
create policy sessions_push_read on private.auth_sessions for select to gym_push_read, gym_push_resume
  using (id=(select a.session_id from private.request_actor() a));
create policy links_push_read on app.center_members for select to gym_push_read, gym_push_resume
  using (status='active' and member_id in (select m.id from app.members m));
create policy notifications_push_read on app.notifications for select to gym_push_read, gym_push_resume
  using (member_id in (select m.id from app.members m));
create policy outbox_push_read on app.push_outbox for select to gym_push_read, gym_push_resume
  using (status<>'skipped' and attempts>0 and member_id in (select m.id from app.members m));

-- 결과와 영수증: 23은 무효로 확정된 같은 등록만 지운다. 토큰은 읽지 못한다.
grant select(id,session_id,registered_at),update(id),delete on app.push_devices to gym_push_finish;
create policy devices_push_finish on app.push_devices for select to gym_push_finish using (true);
create policy devices_push_finish_lock on app.push_devices for update to gym_push_finish using (true) with check (false);
create policy devices_push_finish_delete on app.push_devices for delete to gym_push_finish using (true);
grant select(id,device_id,status,attempts,approved_attempt,available_at,lease_until,ticket_id,ticket_at,ticket_registered_at,receipt_due_at),
      update(status,available_at,lease_until,last_error_code,ticket_id,ticket_at,ticket_registered_at,receipt_due_at)
  on app.push_outbox to gym_push_finish;
create policy outbox_push_finish_select on app.push_outbox for select to gym_push_finish using (true);
create policy outbox_push_finish_update on app.push_outbox for update to gym_push_finish
  using ((status='sending' and approved_attempt=attempts) or ticket_id is not null) with check (status in ('pending','sent','failed'));

-- 해제 중단: 일반 알림의 미발송 건만 skipped로 바꾼다.
grant select(id,member_id,center_id,kind) on app.notifications to gym_push_stop;
create policy notifications_push_stop on app.notifications for select to gym_push_stop using (kind not in ('registration','disconnected'));
grant select(member_id,notification_id,status,lease_until),update(status,lease_until) on app.push_outbox to gym_push_stop;
create policy outbox_push_stop_select on app.push_outbox for select to gym_push_stop
  using (status in ('pending','sending') or (status='skipped' and lease_until is null));
create policy outbox_push_stop_update on app.push_outbox for update to gym_push_stop
  using (status in ('pending','sending')) with check (status='skipped' and lease_until is null);
-- 23은 24보다 먼저 잠그기만 한다. 토큰은 읽지 못하고 고치거나 지우지 못한다. 10절의 잠금 함수도 이 권한을 쓴다.
grant select(id,member_id,session_id),update(id) on app.push_devices to gym_push_stop;
create policy devices_push_stop on app.push_devices for select to gym_push_stop using (true);
create policy devices_push_stop_lock on app.push_devices for update to gym_push_stop using (true) with check (false);

-- 정리 작업이 남이 잡은 행을 건너뛰게 하는 잠금. 고치지는 못한다.
grant update(id) on app.notifications to gym_notification_prune;
create policy notifications_prune_lock on app.notifications for update to gym_notification_prune
  using (created_at<=statement_timestamp()-interval '720 hours') with check (false);
grant select(notification_id),update(id) on app.push_outbox to gym_notification_prune;
create policy outbox_prune_read on app.push_outbox for select to gym_notification_prune using (true);
create policy outbox_prune_lock on app.push_outbox for update to gym_notification_prune using (true) with check (false);
grant update(id) on private.auth_sessions to gym_auth_prune;
create policy auth_sessions_prune_lock on private.auth_sessions for update to gym_auth_prune
  using (expires_at<=statement_timestamp()) with check (false);

-- 31과 X2: 본인의 01.push_enabled와 22만.
grant update(push_enabled) on app.members to gym_member_write;
grant select(member_id,kind,enabled),insert(member_id,kind,enabled),update(enabled) on app.notification_preferences to gym_member_write;
create policy preferences_write_select on app.notification_preferences for select to gym_member_write
  using (member_id in (select m.id from app.members m));
create policy preferences_write_insert on app.notification_preferences for insert to gym_member_write
  with check (member_id in (select m.id from app.members m));
create policy preferences_write_update on app.notification_preferences for update to gym_member_write
  using (member_id in (select m.id from app.members m)) with check (member_id in (select m.id from app.members m));
create policy command_results_preferences_read on app.command_results for select to gym_member_write
  using (actor_kind='member' and operation='set_push_preferences' and actor_id in (select m.id from app.members m));
create policy command_results_preferences_insert on app.command_results for insert to gym_member_write
  with check (actor_kind='member' and operation='set_push_preferences' and actor_id in (select m.id from app.members m)
    and result_code='OK' and result_ref is null);
grant select(push_enabled) on app.members to gym_member_read;
grant select(member_id,kind,enabled) on app.notification_preferences to gym_member_read;
create policy preferences_member_read on app.notification_preferences for select to gym_member_read
  using (member_id in (select m.id from app.members m));

grant execute on function private.request_actor() to gym_push_read, gym_push_resume;
grant execute on function private.require_job_context() to gym_push_claim, gym_push_prepare, gym_push_finish;

-- 3. 공용 함수.
-- 알림 종류 12개의 정해진 순서(07 6절).
create function private.push_kinds() returns text[]
  language sql immutable security invoker set search_path='' as $$
  select array['registration','disconnected','booked','promoted','booking_cancelled','wait_ended','class_cancelled','class_reminder',
    'pass_issued','pass_changed','pass_expiring','announcement']
$$;
-- 31과 X8이 같은 값을 해시한다. null과 빈 배열은 보내지 않은 것과 같고 종류는 위 순서로 놓는다.
create function private.push_preference_input(p_input jsonb) returns jsonb
  language plpgsql immutable security invoker set search_path='' as $$
declare
  v_all jsonb := nullif(p_input->'push_enabled','null');
  v_items jsonb := nullif(p_input->'items','null');
  v_sorted jsonb;
  v jsonb := '{}';
begin
  if p_input is null or jsonb_typeof(p_input)<>'object' or p_input-array['push_enabled','items']<>'{}'
     or jsonb_typeof(v_all)<>'boolean' or jsonb_typeof(v_items)<>'array' then
    raise exception 'push_preference_input: 형식 오류' using errcode='GA002';
  end if;
  if v_all is not null then
    v := jsonb_build_object('push_enabled',v_all);
  end if;
  if v_items is not null then
    if exists(select 1 from jsonb_array_elements(v_items) e
        where jsonb_typeof(e)<>'object' or jsonb_typeof(e->'kind') is distinct from 'string'
          or jsonb_typeof(e->'enabled') is distinct from 'boolean') then
      raise exception 'push_preference_input: 항목 형식 오류' using errcode='GA002';
    end if;
    if exists(select 1 from jsonb_array_elements(v_items) e
        where e-array['kind','enabled']<>'{}' or e->>'kind'<>all(private.push_kinds()))
       or (select count(*)<>count(distinct e->>'kind') from jsonb_array_elements(v_items) e) then
      raise exception 'push_preference_input: 모르는 종류나 중복' using errcode='GA002';
    end if;
    select jsonb_agg(e order by array_position(private.push_kinds(),e->>'kind')) into v_sorted from jsonb_array_elements(v_items) e;
    if v_sorted is not null then
      v := v||jsonb_build_object('items',v_sorted);
    end if;
  end if;
  if v='{}' then
    raise exception 'push_preference_input: 바꿀 값 없음' using errcode='GA002';
  end if;
  return v;
end $$;
-- 재시도 간격. 다섯 번 다시 보낸 뒤에는 NULL이다.
create function private.push_retry_delay(p_attempt integer) returns interval
  language sql immutable security invoker set search_path='' as $$
  select (array['30 seconds','2 minutes','10 minutes','1 hour','6 hours']::interval[])[p_attempt]
$$;
-- 지금 이 기기로 보내거나 보여 줄 수 있는가. 준비, 수신, 복구가 각자의 역할과 RLS로 실행한다.
create function private.push_receivable(t timestamptz,p_outbox_id uuid) returns boolean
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
        or exists(select 1 from app.center_members c where c.center_id=n.center_id and c.member_id=q.member_id and c.status='active')))
$$;
revoke all on function private.push_kinds(),private.push_preference_input(jsonb),private.push_retry_delay(integer),
  private.push_receivable(timestamptz,uuid) from public;
grant execute on function private.push_kinds() to gym_member_read, gym_member_write, gym_result_read;
grant execute on function private.push_preference_input(jsonb) to gym_member_write, gym_result_read;
grant execute on function private.push_retry_delay(integer) to gym_push_finish, gym_push_claim;
grant execute on function private.push_receivable(timestamptz,uuid) to gym_push_prepare, gym_push_read, gym_push_resume;
reset role;
set role gym_actor_check;
grant execute on function private.check_actor(timestamptz,text,uuid) to gym_push_read, gym_push_resume;
reset role;

-- 4. 발송 대기 생성. 알림을 만든 문장마다 한 번 실행한다. 공지처럼 한 문장에서 여러 회원의 알림을 만들어도 한 번이다.
set role gym_push_create;
create function private.create_push_outbox() returns trigger
  language plpgsql volatile security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare
  t timestamptz := clock_timestamp();
begin
  if not coalesce(nullif(current_setting('gym.push_enabled',true),'')::boolean,false) then
    return null;
  end if;
  -- 기기를 먼저 잠가 동시에 교체되거나 지워지는 기기 때문에 업무가 외래 키 오류로 실패하지 않게 한다.
  with device as materialized (
    select d.id,d.member_id from app.push_devices d join private.auth_sessions s on s.id=d.session_id
     where d.member_id in (select a.member_id from added a) and s.expires_at>t
     order by d.id for key share of d)
  insert into app.push_outbox(member_id,notification_id,device_id,available_at)
  select a.member_id,a.id,d.id,t from added a
    join app.members m on m.id=a.member_id and m.push_enabled
    join device d on d.member_id=a.member_id
    left join app.notification_preferences p on p.member_id=a.member_id and p.kind=a.kind
   where coalesce(p.enabled,true);
  return null;
end $$;
revoke all on function private.create_push_outbox() from public;
grant execute on function private.create_push_outbox() to gym_deploy;
reset role;
set role gym_deploy;
create trigger notifications_create_push after insert on app.notifications
  referencing new table as added for each statement execute function private.create_push_outbox();
reset role;
set role gym_push_create;
revoke execute on function private.create_push_outbox() from gym_deploy;
reset role;

-- 5. 발송 작업자. 모두 주체 없는 정기 작업 문맥에서만 실행된다.
set role gym_push_claim;
-- 도래한 대기와 점유가 만료된 건을 오래된 순서로 고른다. 고르기만 하며 점유는 claim_push가 한다.
create function private.due_push(p_now timestamptz,p_limit integer) returns setof uuid
  language plpgsql stable security definer set search_path='' as $$
declare
  t timestamptz := greatest(p_now,clock_timestamp());
begin
  perform private.require_job_context();
  if p_now is null or p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'due_push: 인자 오류' using errcode='GA002';
  end if;
  return query select x.id from (
      (select q.id,q.available_at as due from app.push_outbox q where q.status='pending' and q.available_at<=t
        order by q.available_at limit p_limit)
      union all
      (select q.id,q.lease_until from app.push_outbox q where q.status='sending' and q.lease_until<=t order by q.lease_until limit p_limit)) x
    order by x.due limit p_limit;
end $$;
-- S6. 다른 작업자가 잡고 있거나 이미 점유한 건은 0건이다. 여섯 번 시도한 뒤 점유만 만료된 건은 failed로 끝낸다.
create function private.claim_push(p_now timestamptz,p_outbox_id uuid,p_lease_seconds integer)
  returns table(attempt integer,leased_until timestamptz)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  t timestamptz := greatest(p_now,clock_timestamp());
  q record;
begin
  perform private.require_job_context();
  if p_now is null or p_outbox_id is null or p_lease_seconds is null or p_lease_seconds not between 1 and 3600 then
    raise exception 'claim_push: 인자 오류' using errcode='GA002';
  end if;
  select o.attempts into q from app.push_outbox o where o.id=p_outbox_id
     and ((o.status='pending' and o.available_at<=t) or (o.status='sending' and o.lease_until<=t))
    for update skip locked;
  if not found then return; end if;
  if q.attempts>0 and private.push_retry_delay(q.attempts) is null then
    update app.push_outbox o set status='failed',approved_attempt=null,lease_until=null,
        last_error_code=coalesce(o.last_error_code,'lease_expired') where o.id=p_outbox_id;
    return;
  end if;
  attempt := q.attempts+1;
  leased_until := t+make_interval(secs=>p_lease_seconds);
  update app.push_outbox o set status='sending',attempts=attempt,approved_attempt=null,lease_until=leased_until where o.id=p_outbox_id;
  return next;
end $$;
-- 보내지 않을 대기를 끝낸다. 켜져 있으면 24시간 넘게 밀린 건, 꺼져 있으면 남은 모든 건이다.
create function private.close_push(p_now timestamptz,p_all boolean,p_limit integer) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  t timestamptz := greatest(p_now,clock_timestamp());
  n integer;
  changed integer;
begin
  perform private.require_job_context();
  if p_now is null or p_all is null or p_limit is null or p_limit not between 1 and 10000 then
    raise exception 'close_push: 인자 오류' using errcode='GA002';
  end if;
  update app.push_outbox o set status='skipped',approved_attempt=null,last_error_code=case when p_all then 'disabled' else 'expired' end
    where o.id=any(array(select q.id from app.push_outbox q where q.status='pending'
        and q.available_at<=case when p_all then 'infinity'::timestamptz else t-interval '24 hours' end
      order by q.available_at limit p_limit for update skip locked));
  get diagnostics n = row_count;
  if p_all then
    update app.push_outbox o set status='skipped',approved_attempt=null,lease_until=null,last_error_code='disabled'
      where o.id=any(array(select q.id from app.push_outbox q where q.status='sending' and q.lease_until<=t
        order by q.lease_until limit p_limit for update skip locked));
    get diagnostics changed = row_count;
    n := n+changed;
  end if;
  return n;
end $$;
revoke all on function private.due_push(timestamptz,integer),private.claim_push(timestamptz,uuid,integer),
  private.close_push(timestamptz,boolean,integer) from public;
grant execute on function private.due_push(timestamptz,integer),private.claim_push(timestamptz,uuid,integer),
  private.close_push(timestamptz,boolean,integer) to gym_app;
reset role;

-- S7. 23 → 24 순으로 잠근 뒤 새 문장에서 조건을 다시 본다. 조건을 잃은 점유는 아무것도 바꾸지 않고 0건이다.
set role gym_push_prepare;
create function private.prepare_push(p_now timestamptz,p_outbox_id uuid,p_attempt integer)
  returns table(outcome text,token text,platform text,notification_id uuid,device_id uuid,session_id uuid,registered_at timestamptz,
    leased_until timestamptz,push_before timestamptz)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
#variable_conflict use_column
declare
  t timestamptz;
  v_device uuid;
  v_created timestamptz;
begin
  perform private.require_job_context();
  if p_now is null or p_outbox_id is null or p_attempt is null then
    raise exception 'prepare_push: 인자 오류' using errcode='GA002';
  end if;
  select q.device_id into v_device from app.push_outbox q where q.id=p_outbox_id;
  perform 1 from app.push_devices d where d.id=v_device for no key update;
  perform 1 from app.push_outbox q where q.id=p_outbox_id and q.status='sending' and q.approved_attempt is null for update;
  t := greatest(p_now,clock_timestamp());
  select n.created_at into v_created from app.push_outbox q join app.notifications n on n.id=q.notification_id
   where q.id=p_outbox_id and q.status='sending' and q.attempts=p_attempt and q.approved_attempt is null and t<q.lease_until;
  if not found then return; end if;
  if v_created<=t-interval '24 hours' or not private.push_receivable(t,p_outbox_id) then
    update app.push_outbox q set status='skipped',lease_until=null,
        last_error_code=case when v_created<=t-interval '24 hours' then 'expired' else 'not_receivable' end where q.id=p_outbox_id;
    outcome := 'skipped';
    return next;
    return;
  end if;
  update app.push_outbox q set approved_attempt=q.attempts where q.id=p_outbox_id;
  return query select 'ready'::text,d.token,d.platform,n.id,d.id,d.session_id,d.registered_at,q.lease_until,n.push_before
    from app.push_outbox q join app.push_devices d on d.id=q.device_id join app.notifications n on n.id=q.notification_id
   where q.id=p_outbox_id;
end $$;
revoke all on function private.prepare_push(timestamptz,uuid,integer) from public;
grant execute on function private.prepare_push(timestamptz,uuid,integer) to gym_app;
reset role;

-- S8과 영수증. 준비가 돌려준 등록과 승인 번호가 모두 맞을 때만 반영한다.
set role gym_push_finish;
create function private.finish_push(p_now timestamptz,p_outbox_id uuid,p_attempt integer,p_result text,p_error_code text,p_device_id uuid,
    p_session_id uuid,p_registered_at timestamptz,p_ticket_id text) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  t timestamptz;
  v_delay interval := private.push_retry_delay(p_attempt);
begin
  perform private.require_job_context();
  if p_now is null or p_outbox_id is null or p_attempt is null or p_device_id is null or p_session_id is null or p_registered_at is null
     or p_result is null or p_result not in ('sent','retry','failed','unregistered') or (p_result<>'sent' and p_error_code is null) then
    raise exception 'finish_push: 인자 오류' using errcode='GA002';
  end if;
  -- 지울 기기는 처음부터 삭제할 세기로 잠근다. 24를 쥔 채 23의 잠금을 올리면 23 → 24로 잠그는 해제와 교착한다.
  if p_result='unregistered' then
    perform 1 from app.push_devices d where d.id=p_device_id for update;
  else
    perform 1 from app.push_devices d where d.id=p_device_id for no key update;
  end if;
  perform 1 from app.push_outbox q where q.id=p_outbox_id and q.status='sending' and q.approved_attempt=p_attempt for update;
  t := greatest(p_now,clock_timestamp());
  perform 1 from app.push_outbox q where q.id=p_outbox_id and q.device_id=p_device_id and q.status='sending' and q.attempts=p_attempt
     and q.approved_attempt=p_attempt and t<q.lease_until;
  if not found then return 0; end if;
  if p_result='unregistered' then
    delete from app.push_devices d where d.id=p_device_id and d.session_id=p_session_id and d.registered_at=p_registered_at;
    if found then return 1; end if;
  end if;
  update app.push_outbox q set
      status=case when p_result='sent' then 'sent' when p_result='retry' and v_delay is not null then 'pending' else 'failed' end,
      available_at=case when p_result='retry' and v_delay is not null then t+v_delay else q.available_at end,
      lease_until=null,last_error_code=case when p_result<>'sent' then p_error_code end,
      ticket_id=case when p_result='sent' then p_ticket_id end,
      ticket_at=case when p_result='sent' and p_ticket_id is not null then t end,
      ticket_registered_at=case when p_result='sent' and p_ticket_id is not null then p_registered_at end,
      receipt_due_at=case when p_result='sent' and p_ticket_id is not null then t+interval '15 minutes' end
    where q.id=p_outbox_id;
  return 1;
end $$;
-- 확인할 영수증을 고르고 다음 확인을 15분 뒤로 미룬다. 업체는 24시간 뒤 영수증을 지우므로 그때까지 없으면 그만 찾는다.
create function private.claim_receipts(p_now timestamptz,p_limit integer) returns table(outbox_id uuid,ticket text)
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  t timestamptz := greatest(p_now,clock_timestamp());
  v_ids uuid[];
begin
  perform private.require_job_context();
  if p_now is null or p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'claim_receipts: 인자 오류' using errcode='GA002';
  end if;
  v_ids := array(select q.id from app.push_outbox q where q.ticket_id is not null and q.receipt_due_at<=t
    order by q.receipt_due_at limit p_limit for update skip locked);
  update app.push_outbox q set ticket_id=null,ticket_at=null,ticket_registered_at=null,receipt_due_at=null
    where q.id=any(v_ids) and q.ticket_at<=t-interval '24 hours';
  return query update app.push_outbox q set receipt_due_at=t+interval '15 minutes' where q.id=any(v_ids) and q.ticket_id is not null
    returning q.id,q.ticket_id;
end $$;
create function private.finish_receipt(p_now timestamptz,p_outbox_id uuid,p_ticket_id text,p_result text,p_error_code text) returns integer
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  t timestamptz;
  v_device uuid;
  v_registered timestamptz;
  v_attempts integer;
begin
  perform private.require_job_context();
  if p_now is null or p_outbox_id is null or p_ticket_id is null or p_result is null
     or p_result not in ('ok','retry','failed','unregistered') or (p_result<>'ok' and p_error_code is null) then
    raise exception 'finish_receipt: 인자 오류' using errcode='GA002';
  end if;
  select q.device_id into v_device from app.push_outbox q where q.id=p_outbox_id;
  if p_result='unregistered' then
    perform 1 from app.push_devices d where d.id=v_device for update;
  else
    perform 1 from app.push_devices d where d.id=v_device for no key update;
  end if;
  select q.ticket_registered_at,q.attempts into v_registered,v_attempts from app.push_outbox q
   where q.id=p_outbox_id and q.status='sent' and q.ticket_id=p_ticket_id for update;
  if not found then return 0; end if;
  t := greatest(p_now,clock_timestamp());
  if p_result='unregistered' then
    delete from app.push_devices d where d.id=v_device and d.registered_at=v_registered;
    if found then return 1; end if;
  end if;
  update app.push_outbox q set
      status=case when p_result='ok' then 'sent' when p_result='retry' and private.push_retry_delay(v_attempts) is not null then 'pending'
        else 'failed' end,
      available_at=coalesce(case when p_result='retry' then t+private.push_retry_delay(v_attempts) end,q.available_at),
      last_error_code=case when p_result<>'ok' then p_error_code end,
      ticket_id=null,ticket_at=null,ticket_registered_at=null,receipt_due_at=null
    where q.id=p_outbox_id;
  return 1;
end $$;
revoke all on function private.finish_push(timestamptz,uuid,integer,text,text,uuid,uuid,timestamptz,text),
  private.claim_receipts(timestamptz,integer),private.finish_receipt(timestamptz,uuid,text,text,text) from public;
grant execute on function private.finish_push(timestamptz,uuid,integer,text,text,uuid,uuid,timestamptz,text),
  private.claim_receipts(timestamptz,integer),private.finish_receipt(timestamptz,uuid,text,text,text) to gym_app;
reset role;

-- 6. S9. E6은 참조가 가리키는 한 건, E7은 이 기기로 보내려 한 적이 있는 건이다. 어긋난 이유는 구별하지 않고 빈 배열이다.
set role gym_push_read;
create function private.read_push(p_now timestamptz,p_outbox_id uuid,p_device_id uuid,p_session_id uuid,p_registered_at timestamptz,
    p_expires_at timestamptz,p_current_device_id uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  t timestamptz := greatest(p_now,clock_timestamp());
  a record;
begin
  select * into a from private.check_actor(p_now,'member',null);
  return (select coalesce(jsonb_agg(jsonb_build_object('notification_id',n.id,'center_id',n.center_id,'kind',n.kind,'title',n.title,
      'body',n.body,'registration_result',n.registration_result,'class_id',n.class_id,'class_date',n.class_date,'pass_id',n.pass_id,
      'announcement_id',n.announcement_id,'push_before',to_char(n.push_before at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))),'[]')
    from app.push_outbox q join app.notifications n on n.id=q.notification_id join app.push_devices d on d.id=q.device_id
   where q.id=p_outbox_id and q.device_id=p_device_id and q.device_id=p_current_device_id and q.member_id=a.member_id
     and d.session_id=a.session_id and d.session_id=p_session_id and d.registered_at=p_registered_at and t<p_expires_at
     and private.push_receivable(t,q.id));
end $$;
revoke all on function private.read_push(timestamptz,uuid,uuid,uuid,timestamptz,timestamptz,uuid) from public;
grant execute on function private.read_push(timestamptz,uuid,uuid,uuid,timestamptz,timestamptz,uuid) to gym_app;
reset role;
set role gym_push_resume;
create function private.resume_push(p_now timestamptz,p_current_device_id uuid) returns jsonb
  language plpgsql stable security definer set search_path='' as $$
declare
  t timestamptz := greatest(p_now,clock_timestamp());
  a record;
begin
  select * into a from private.check_actor(p_now,'member',null);
  return (select coalesce(jsonb_agg(jsonb_build_object('notification_id',n.id,'center_id',n.center_id,'kind',n.kind,'title',n.title,
      'body',n.body,'registration_result',n.registration_result,'class_id',n.class_id,'class_date',n.class_date,'pass_id',n.pass_id,
      'announcement_id',n.announcement_id,'push_before',to_char(n.push_before at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
      order by n.created_at desc,n.id),'[]')
    from app.push_outbox q join app.notifications n on n.id=q.notification_id join app.push_devices d on d.id=q.device_id
   where q.device_id=p_current_device_id and q.member_id=a.member_id and d.session_id=a.session_id and private.push_receivable(t,q.id));
end $$;
revoke all on function private.resume_push(timestamptz,uuid) from public;
grant execute on function private.resume_push(timestamptz,uuid) to gym_app;
reset role;

-- 7. 31과 X2.
set role gym_member_write;
create function private.set_push_preferences(p_now timestamptz,p_input jsonb,p_request_id uuid) returns void
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  a record;
  v_input jsonb;
  v_hash bytea;
  v_prev record;
begin
  select * into a from private.check_actor(p_now,'member',null);
  v_input := private.push_preference_input(p_input);
  if p_request_id is null then
    raise exception 'set_push_preferences: 요청 키 없음' using errcode='GA002';
  end if;
  v_hash := private.command_input_hash(v_input);
  perform private.lock_request_key('member',a.member_id,'set_push_preferences',p_request_id);
  perform 1 from app.members m where m.id=a.member_id for no key update;
  perform 1 from private.check_actor(p_now,'member',null) x where x.member_id=a.member_id;
  if not found then
    raise exception 'set_push_preferences: 주체 변경' using errcode='GA001';
  end if;
  select * into v_prev from private.resolve_result('member',a.member_id,'set_push_preferences',p_request_id,v_hash);
  if found then
    if v_prev.state='CONFLICT' then
      raise exception 'set_push_preferences: 같은 요청 키의 다른 입력' using errcode='GA006';
    end if;
    return;
  end if;
  if v_input ? 'push_enabled' then
    update app.members set push_enabled=(v_input->'push_enabled')::boolean where id=a.member_id;
  end if;
  insert into app.notification_preferences(member_id,kind,enabled)
    select a.member_id,e->>'kind',(e->'enabled')::boolean from jsonb_array_elements(v_input->'items') e
    on conflict (member_id,kind) do update set enabled=excluded.enabled;
  insert into app.command_results(actor_kind,actor_id,operation,request_id,input_hash,result_code,result_ref)
    values('member',a.member_id,'set_push_preferences',p_request_id,v_hash,'OK',null);
end $$;
revoke all on function private.set_push_preferences(timestamptz,jsonb,uuid) from public;
grant execute on function private.set_push_preferences(timestamptz,jsonb,uuid) to gym_app;
reset role;

set role gym_member_read;
drop function private.get_profile(timestamptz);
create function private.get_profile(p_now timestamptz,
    out name text, out birth_date date, out gender text, out phone text, out push_enabled boolean, out items jsonb)
  language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
begin
  select * into a from private.check_actor(p_now, 'member', null);
  select m.name, m.birth_date, m.gender, m.phone, m.push_enabled into strict name, birth_date, gender, phone, push_enabled
    from app.members m where m.id = a.member_id;
  select jsonb_agg(jsonb_build_object('kind',k.kind,'enabled',coalesce(p.enabled,true)) order by k.no) into items
    from unnest(private.push_kinds()) with ordinality k(kind,no)
    left join app.notification_preferences p on p.member_id=a.member_id and p.kind=k.kind;
end $$;
revoke all on function private.get_profile(timestamptz) from public;
grant execute on function private.get_profile(timestamptz) to gym_app;
reset role;

-- 8. 해제한 센터의 일반 알림 중 아직 나가지 않은 건을 멈춘다. 다시 연결해도 보내지 않는다.
set role gym_push_stop;
create function private.skip_disconnected_push(p_center_id uuid,p_member_id uuid) returns void
  language plpgsql volatile security definer set search_path='' as $$
begin
  if p_center_id is null or p_member_id is null then
    raise exception 'skip_disconnected_push: 인자 오류' using errcode='22023';
  end if;
  -- 뒤이은 해제 알림이 23을 잠그므로 여기서 먼저 잠가 23 → 24 순서를 지킨다.
  perform 1 from app.push_devices d where d.member_id=p_member_id order by d.id for key share;
  update app.push_outbox q set status='skipped',lease_until=null from app.notifications n
    where n.member_id=p_member_id and n.center_id=p_center_id and n.kind not in ('registration','disconnected')
      and q.notification_id=n.id and q.member_id=n.member_id and q.status in ('pending','sending');
end $$;
revoke all on function private.skip_disconnected_push(uuid,uuid) from public;
grant execute on function private.skip_disconnected_push(uuid,uuid) to gym_command_exec;
reset role;
set role gym_command_exec;
create or replace function core.disconnect(p_center_id uuid, p_center_member_id uuid, p_now timestamptz) returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  cm record;
  m record;
  v_no bigint;
  v_snapshot uuid;
begin
  if p_center_id is null or p_center_member_id is null or p_now is null then
    raise exception 'disconnect: 인자 오류' using errcode = '22023';
  end if;
  select x.id, x.member_id, x.status into cm from app.center_members x
   where x.center_id = p_center_id and x.id = p_center_member_id;
  if cm.id is null then
    raise exception 'disconnect: 없는 센터 회원' using errcode = 'GA004';
  end if;
  if cm.status <> 'active' then
    raise exception 'disconnect: 이미 끝난 연결' using errcode = 'GA005';
  end if;
  select x.name, x.phone, x.birth_date, x.gender into m from app.members x where x.id = cm.member_id;
  if m.name is null then
    raise exception 'disconnect: 회원 프로필을 읽지 못함';
  end if;
  select coalesce(pg_catalog.max(x.snapshot_no), 0) + 1 into v_no from app.member_snapshots x
   where x.center_member_id = cm.id;
  insert into app.member_snapshots (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason,
                                    snapshot_no)
  values (p_center_id, cm.id, m.name, m.phone, m.birth_date, m.gender, p_now, 'disconnect', v_no)
  returning id into v_snapshot;
  update app.center_members x set status = 'disconnected', sort_order = null, disconnected_at = p_now
   where x.id = cm.id and x.center_id = p_center_id and x.status = 'active';
  if not found then
    raise exception 'disconnect: 08 해제 실패';
  end if;
  perform private.skip_disconnected_push(p_center_id, cm.member_id);
  return core.close_member_bookings(p_center_id, cm.id, 'disconnect', p_now)
         || pg_catalog.jsonb_build_object('snapshot_id', v_snapshot::text, 'member_id', cm.member_id::text);
end $$;
reset role;

-- 9. X8에 31을 더한다. 결과는 {}이다.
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

-- 10. 23을 지우는 일의 잠금. 업무는 알림을 만들 때마다 그 회원의 23을 KEY SHARE로 잠그고 커밋까지 쥔다. 여러 회원에게 차례로 알리면
--     23을 잡는 순서가 회원 순서라 id순이 아니다. 그래서 23을 둘 이상 지우는 쪽이 하나를 쥔 채 다른 하나를 기다리지 않는다.
--     세션까지 지우는 일은 01 → 32 → 23 → 24 순서다.
set role gym_push_stop;
-- 이 세션들의 23을 한꺼번에 잠근다. 하나라도 잡혀 있으면 잡은 것을 모두 놓고 다시 시도한다. 2초가 지나면 잠금 대기 초과(55P03)다.
create function private.lock_push_devices(p_sessions uuid[]) returns void
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
declare
  v_until timestamptz := clock_timestamp()+interval '2 seconds';
begin
  -- 하나뿐이면 쥔 채 기다릴 것이 없으므로 그냥 기다린다.
  if (select count(*) from app.push_devices d where d.session_id=any(p_sessions))<2 then
    perform 1 from app.push_devices d where d.session_id=any(p_sessions) for update;
    return;
  end if;
  loop
    begin
      perform 1 from app.push_devices d where d.session_id=any(p_sessions) order by d.id for update nowait;
      return;
    exception when lock_not_available then
      if clock_timestamp()>=v_until then raise; end if;
    end;
    perform pg_sleep(0.01);
  end loop;
end $$;
-- 이 세션들 가운데 23이 없거나 기다리지 않고 잠근 것만 돌려준다. 정기 정리가 쓴다.
-- 재사용된 연결의 일반 계획은 큰 배열을 행마다 차례로 비교할 수 있어 매번 계획을 세운다.
create function private.free_push_sessions(p_sessions uuid[]) returns uuid[]
  language plpgsql volatile security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare
  v_locked uuid[] := array(select d.session_id from app.push_devices d where d.session_id=any(p_sessions) for update skip locked);
begin
  return array(select unnest(p_sessions) except
    (select d.session_id from app.push_devices d where d.session_id=any(p_sessions) except select unnest(v_locked)));
end $$;
revoke all on function private.lock_push_devices(uuid[]),private.free_push_sessions(uuid[]) from public;
grant execute on function private.lock_push_devices(uuid[]) to gym_auth, gym_device_write;
grant execute on function private.free_push_sessions(uuid[]) to gym_auth_prune;
reset role;

set role gym_auth;
-- 한 계정의 32를 id순으로, 이어 그 23을 잠근다. p_keep은 남길 세션이다.
create function private.lock_account_sessions(p_account_id uuid,p_keep uuid) returns void
  language plpgsql volatile security definer set search_path='' set lock_timeout='2s' as $$
begin
  perform private.lock_push_devices(array(select x.id from private.auth_sessions x
    where x.account_id=p_account_id and x.id is distinct from p_keep order by x.id for update));
end $$;
revoke all on function private.lock_account_sessions(uuid,uuid) from public;
grant execute on function private.lock_account_sessions(uuid,uuid) to gym_withdrawal;
-- 다른 세션을 지우기 전에 잠근다(한 줄).
create or replace function private.auth_set_password(
    p_password_hash text, p_expected_changed_at timestamptz, p_now timestamptz, p_otp_window_seconds integer,
    p_password_window_seconds integer)
  returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  a record;
  s private.auth_sessions;
  v_deleted integer;
begin
  if p_password_hash is null or pg_catalog.length(p_password_hash) = 0 or p_now is null
     or p_otp_window_seconds is null or p_otp_window_seconds <= 0
     or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'auth_set_password: 인자 오류' using errcode = 'GA002';
  end if;
  select * into a from private.request_actor();
  perform private.lock_account(a.user_id);
  s := private.auth_actor_session(p_now, 'member_app', true);
  -- 판정 경계는 Spring RecentAuthentication 과 같다(확인 시각 ≤ 지금, 지난 시간 < 허용 시간).
  if not ((s.otp_verified_at is not null and s.otp_verified_at <= p_now
           and s.otp_verified_at > p_now - pg_catalog.make_interval(secs => p_otp_window_seconds))
          or (s.password_verified_at is not null and s.password_verified_at <= p_now
              and s.password_verified_at > p_now - pg_catalog.make_interval(secs => p_password_window_seconds))) then
    raise exception 'auth_set_password: 최근 인증번호·비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  if not exists (select 1 from private.accounts x where x.id = s.account_id and x.kind = 'member'
                   and x.password_changed_at is not distinct from p_expected_changed_at) then
    raise exception 'auth_set_password: 비밀번호가 바뀜' using errcode = 'GA005';
  end if;
  update private.accounts set password_hash = p_password_hash, password_changed_at = p_now where id = s.account_id;
  perform private.lock_account_sessions(s.account_id, s.id);
  delete from private.auth_sessions where account_id = s.account_id and id <> s.id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;
reset role;

set role gym_device_write;
-- 로그아웃은 23보다 32를 먼저 잠근다(한 줄).
create or replace function private.remove_device(p_device_id uuid, p_now timestamptz)
  returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_member uuid;
  v_deleted integer;
begin
  select * into s from private.actor_session(p_now);
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id for no key update;
  if v_member is null then
    return 0;
  end if;
  perform 1 from private.auth_sessions x where x.id = s.session_id for update;
  if p_device_id is null
     and exists (select 1 from app.push_devices d where d.member_id = v_member and d.session_id = s.session_id) then
    raise exception 'remove_device: 등록된 기기가 있는데 V 생략' using errcode = 'GA005';
  end if;
  delete from app.push_devices d where d.member_id = v_member and d.session_id = s.session_id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;
-- 자기 기기와 이 토큰의 기기를 한꺼번에 잠근다(23을 잠그는 문장만 바꿨다).
create or replace function private.register_device(
    p_token text, p_platform text, p_reset boolean, p_request_id uuid, p_now timestamptz)
  returns uuid
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_member uuid;
  v_input jsonb;
  v_hash bytea;
  v_prev record;
  v_keep uuid;
  v_new uuid;
begin
  if p_token is null or pg_catalog.length(pg_catalog.btrim(p_token)) = 0 or pg_catalog.length(p_token) > 4096
     or p_platform is null or p_platform not in ('ios', 'android') or p_reset is null or p_request_id is null
     or p_now is null then
    raise exception 'register_device: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  select m.id into v_member from app.members m where m.auth_user_id = s.account_id;
  if v_member is null then
    raise exception 'register_device: 가입 미완료' using errcode = 'GA008';
  end if;
  v_input := pg_catalog.jsonb_build_object('token', p_token, 'platform', p_platform, 'reset', p_reset);
  v_hash := private.command_input_hash(v_input || pg_catalog.jsonb_build_object('session_id', s.session_id));

  perform private.lock_request_key('member', v_member, 'register_device', p_request_id);
  select rr.state, rr.result_code, rr.result_ref into v_prev
    from private.resolve_result('member', v_member, 'register_device', p_request_id, v_hash) rr;
  if found then
    if v_prev.state = 'CONFLICT' then
      raise exception 'register_device: 같은 요청 키의 다른 입력' using errcode = 'GA006';
    end if;
    return v_prev.result_ref;
  end if;

  perform 1 from app.members m where m.id = v_member and m.auth_user_id = s.account_id for no key update;
  if not found then
    -- (c) 탈퇴 경합: 세션이 없으면 actor_session 이 GA001 을 낸다
    perform private.actor_session(p_now);
    raise exception 'register_device: 회원 변경' using errcode = 'GA005';
  end if;
  -- (b) 23 보다 먼저 32 를 잡는다
  perform 1 from private.auth_sessions x where x.id = s.session_id and x.account_id = s.account_id for key share;
  if not found then
    raise exception 'register_device: 세션 없음' using errcode = 'GA001';
  end if;
  select * into s from private.actor_session(p_now);

  perform pg_catalog.pg_advisory_xact_lock(private.lock_namespace('push_token'),
            private.hash_lock_key(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))));
  perform private.lock_push_devices(array(select d.session_id from app.push_devices d
   where (d.member_id = v_member and d.session_id = s.session_id) or d.token = p_token));

  begin
    select d.id into v_keep from app.push_devices d
     where d.member_id = v_member and d.session_id = s.session_id and d.token = p_token and not p_reset;
    if v_keep is not null then
      update app.push_devices d
         set platform = p_platform,
             registered_at = greatest(p_now, d.registered_at + interval '1 microsecond')
       where d.id = v_keep;
      v_new := v_keep;
    else
      delete from app.push_devices d where (d.member_id = v_member and d.session_id = s.session_id) or d.token = p_token;
      insert into app.push_devices (member_id, session_id, token, platform, registered_at)
      values (v_member, s.session_id, p_token, p_platform, p_now)
      returning id into v_new;
    end if;
    insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref,
                                     device_session_id)
    values ('member', v_member, 'register_device', p_request_id, v_hash, 'OK', v_new, s.session_id);
  exception when foreign_key_violation then
    raise exception 'register_device: 세션 없음' using errcode = 'GA001';
  end;
  return v_new;
end $$;
reset role;

set role gym_withdrawal;
-- 회원을 지우기 전에 32와 23을 잠근다(한 줄).
create or replace function private.request_withdrawal(p_now timestamptz, p_password_window_seconds integer)
  returns void
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  s record;
  v_m record;
  v_deleted integer;
  v_centers uuid[];
  v_members uuid[];
  i integer;
begin
  if p_now is null or p_password_window_seconds is null or p_password_window_seconds <= 0 then
    raise exception 'request_withdrawal: 인자 오류' using errcode = 'GA002';
  end if;
  select * into s from private.actor_session(p_now);
  perform private.lock_account(s.account_id);
  select * into s from private.actor_session(p_now);
  if not private.is_recent(s.password_verified_at, p_password_window_seconds, p_now) then
    raise exception 'request_withdrawal: 최근 비밀번호 확인 없음' using errcode = 'GA003';
  end if;
  select m.id, m.name, m.phone, m.birth_date, m.gender into v_m
    from app.members m where m.auth_user_id = s.account_id for no key update;
  if v_m.id is null then
    raise exception 'request_withdrawal: 가입 미완료' using errcode = 'GA008';
  end if;
  perform 1 from app.centers c
   where c.id in (select cm.center_id from app.center_members cm where cm.member_id = v_m.id
                  union select j.center_id from app.join_requests j where j.member_id = v_m.id)
   order by c.id for no key update;
  select pg_catalog.array_agg(cm.center_id order by cm.center_id), pg_catalog.array_agg(cm.id order by cm.center_id)
    into v_centers, v_members
    from app.center_members cm where cm.member_id = v_m.id and cm.status = 'active';
  insert into app.member_snapshots (center_id, center_member_id, name, phone, birth_date, gender, captured_at, reason,
                                    snapshot_no)
  select cm.center_id, cm.id, v_m.name, v_m.phone, v_m.birth_date, v_m.gender, p_now, 'withdrawal',
         coalesce((select pg_catalog.max(x.snapshot_no) from app.member_snapshots x where x.center_member_id = cm.id), 0) + 1
    from app.center_members cm where cm.member_id = v_m.id and cm.status = 'active';
  update app.center_members cm set status = 'withdrawn', member_id = null, sort_order = null, withdrawn_at = p_now
   where cm.member_id = v_m.id;
  for i in 1 .. coalesce(pg_catalog.array_length(v_centers, 1), 0) loop
    perform private.close_withdrawn_bookings(v_centers[i], v_members[i], p_now);
  end loop;
  delete from app.join_requests j where j.member_id = v_m.id and j.status = 'pending';
  delete from app.command_results r where r.actor_kind = 'member' and r.actor_id = v_m.id;
  perform private.lock_account_sessions(s.account_id, null);
  delete from app.members m where m.id = v_m.id;
  delete from private.accounts a where a.id = s.account_id;
  get diagnostics v_deleted = row_count;
  if v_deleted <> 1 then
    raise exception 'request_withdrawal: 계정 삭제 실패' using errcode = 'GA005';
  end if;
end $$;
reset role;

-- 두 정리는 남이 잡은 행을 기다리지 않고 다음 차례로 미룬다. 기다리지 않으므로 어떤 순서로 겹쳐도 교착하지 않는다.
set role gym_notification_prune;
create or replace function private.prune_notifications(p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_id uuid;
  n integer := 0;
begin
  perform private.require_job_context();
  -- 함께 지우는 24를 오래 쥐면 그 기기를 바꾸는 32가 기다리다 실패한다. 한 번에 5,000건까지만 지우고 작업이 다시 부른다.
  for v_id in select id from app.notifications where created_at <= p_now - interval '720 hours' order by created_at, id limit 5000 loop
    perform 1 from app.notifications where id = v_id for update skip locked;
    continue when not found;
    continue when (select count(*) from app.push_outbox q where q.notification_id = v_id)
      > (select count(*) from (select 1 from app.push_outbox q where q.notification_id = v_id for update skip locked) x);
    delete from app.notifications where id = v_id and created_at <= p_now - interval '720 hours';
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
reset role;
set role gym_auth_prune;
create or replace function private.prune_auth(p_now timestamptz, p_retention_seconds bigint) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  cutoff timestamptz;
  year_ago timestamptz;
  n integer;
  changed integer;
  v_sessions uuid[];
begin
  perform private.require_job_context();
  if p_now is null or not pg_catalog.isfinite(p_now) or p_retention_seconds is null or p_retention_seconds < 604800 then
    raise exception '인증 보관 기간 오류' using errcode = 'GA002';
  end if;
  cutoff := least(p_now, statement_timestamp()) - pg_catalog.make_interval(secs => p_retention_seconds);
  year_ago := (least(p_now, statement_timestamp()) at time zone 'Asia/Seoul' - interval '1 year') at time zone 'Asia/Seoul';
  -- 만료가 밀려도 기기를 오래 쥐지 않게 오래된 것부터 5,000개까지만 지운다. 더 있을 수 있으면 여기서 끝내고 작업이 다시 부른다.
  -- 잠금 함수는 FROM에서 한 번만 부른다. WHERE에 두면 행마다 다시 불러 시간이 건수의 제곱으로 는다.
  v_sessions := array(select x.id from private.auth_sessions x where x.expires_at <= p_now order by x.expires_at limit 5000
    for update skip locked);
  delete from private.auth_sessions s using unnest(private.free_push_sessions(v_sessions)) f(id) where s.id = f.id;
  get diagnostics n = row_count;
  if n > 0 and cardinality(v_sessions) = 5000 then
    return n;
  end if;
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
revoke create on schema private from gym_result_read, gym_member_read, gym_member_write, gym_push_create, gym_push_claim, gym_push_prepare,
  gym_push_finish, gym_push_read, gym_push_resume, gym_push_stop, gym_auth, gym_auth_prune, gym_device_write, gym_notification_prune,
  gym_withdrawal;
revoke create on schema core from gym_command_exec;
reset role;
do $$ begin
  execute format('grant gym_deploy, gym_actor_check, gym_command_exec, gym_result_read, gym_member_read, gym_member_write, gym_push_create, '
    'gym_push_claim, gym_push_prepare, gym_push_finish, gym_push_read, gym_push_resume, gym_push_stop, gym_auth, gym_auth_prune, '
    'gym_device_write, gym_notification_prune, gym_withdrawal to %I with inherit false, set false',
    current_user);
end $$;
