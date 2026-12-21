-- S2 센터 작업. 05 2·8·9장, 06 서버 작업, 07 S2. 22·24와 푸시 발송은 별도 단계다.
do $$
declare
  a record;
begin
  select rolsuper, rolcreaterole into a from pg_catalog.pg_roles where rolname = current_user;
  if current_user like 'gym\_%' or not (a.rolsuper or a.rolcreaterole) then
    raise exception '이 마이그레이션은 역할을 만들 수 있는 배포 계정으로 실행해야 함(현재 %)', current_user;
  end if;
end $$;

-- 06 배포 기준. 기존 gym_app 로그인과 작업 전용 NOLOGIN 소유자를 구분한다.
do $$
declare
  r text;
begin
  foreach r in array array['gym_job_scan'] loop
    if not exists (select 1 from pg_catalog.pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit nobypassrls', r);
    elsif exists (select 1 from pg_catalog.pg_roles where rolname = r and
                   (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication)) then
      raise exception '기존 작업 역할 % 속성 오류', r;
    end if;
  end loop;
end $$;

do $$
begin
  execute format('grant gym_deploy, gym_job_scan, gym_notify, gym_command_exec, gym_command_accept, gym_command_entry to %I with inherit false, set true', current_user);
end $$;

set role gym_job_scan; alter default privileges revoke execute on functions from public; reset role;
set role gym_deploy;
grant usage on schema private to gym_job_scan;
grant usage on schema app to gym_job_scan;
grant create on schema private to gym_job_scan, gym_command_accept, gym_command_exec, gym_command_entry;
grant create on schema core to gym_notify;

-- 공통 접속 역할에서 사용자·관리자 문맥의 오호출을 거절한다. 로그인 자체를 구분하는 장벽은 아니다.
create function private.require_job_context() returns void
  language plpgsql stable security invoker set search_path = '' as $$
begin
  if not (nullif(pg_catalog.current_setting('gym.actor_account_id', true), '') is null
     and nullif(pg_catalog.current_setting('gym.actor_session_id', true), '') is null
     and nullif(pg_catalog.current_setting('gym.command_handoff', true), '') is null) then
    raise exception '요청 문맥에서 정기 작업 실행 불가' using errcode = '42501';
  end if;
end $$;
revoke all on function private.require_job_context() from public;
grant execute on function private.require_job_context() to gym_job_scan, gym_command_entry;

-- ShedLock JDBC 전용. 런타임에는 고정 작업명만 등록하고 만료·점유 정보만 바꿀 수 있다.
create table private.shedlock (
  name varchar(64) primary key,
  -- ShedLock usingDbTime()은 timezone('utc', CURRENT_TIMESTAMP)로 UTC 벽시각을 직접 쓴다.
  lock_until timestamp not null,
  locked_at timestamp not null,
  locked_by varchar(255) not null,
  constraint shedlock_job_check check (name in ('expire_waits', 'remind_classes', 'remind_passes',
    'prune_notifications', 'prune_command_results', 'prune_auth', 'cleanup_incomplete'))
);
revoke all on private.shedlock from public;
alter table private.shedlock enable row level security;
alter table private.shedlock force row level security;
grant select, insert, update (lock_until, locked_at, locked_by) on private.shedlock to gym_app;
create policy shedlock_job_context on private.shedlock as restrictive to gym_app
  using (nullif(pg_catalog.current_setting('gym.actor_account_id', true), '') is null
     and nullif(pg_catalog.current_setting('gym.actor_session_id', true), '') is null
     and nullif(pg_catalog.current_setting('gym.command_handoff', true), '') is null);
create policy shedlock_read on private.shedlock for select to gym_app using (true);
create policy shedlock_insert on private.shedlock for insert to gym_app with check (true);
create policy shedlock_update on private.shedlock for update to gym_app using (true) with check (true);

-- 후보 선별은 센터 ID만 반환한다. 08과 17의 수신자·상태는 실행 시 센터 잠금 뒤 다시 확인한다.
grant select (id, center_id, cancel_closes_at, remind_at, starts_at, cancelled_at) on app.classes to gym_job_scan;
grant select (class_id, status, confirmed_at, reminder_created_at) on app.bookings to gym_job_scan;
grant select (center_id, ends_on, revoked_at) on app.passes to gym_job_scan;
create policy classes_job_scan on app.classes for select to gym_job_scan using (true);
create policy bookings_job_scan on app.bookings for select to gym_job_scan using (status in ('waiting','confirmed'));
create policy passes_job_scan on app.passes for select to gym_job_scan
  using (revoked_at is null);

-- 접수에는 기존 INSERT 열만 쓴다. system은 사용자 주체가 없으므로 request_actor를 평가하지 않는다.
alter policy pending_commands_accept_insert on private.pending_commands
  with check (case when actor_kind = 'system' then
    operation in ('expire_waits', 'remind_passes', 'remind_classes') and arguments = '{}'
    else actor_kind in ('member', 'admin')
      and auth_user_id = (select ra.user_id from private.request_actor() ra)
      and session_id = (select ra.session_id from private.request_actor() ra) end);

-- 알림 생성 소유자만 17의 NULL 표식과 21을 한 거래로 쓴다. 21 삭제·예약 상태 변경 권한은 없다.
grant select (actor_kind, operation, xmin) on private.pending_commands to gym_notify;
grant select (approved_at) on app.center_members to gym_notify;
grant select (cancelled_at, remind_at) on app.classes to gym_notify;
grant select (revoked_at) on app.passes to gym_notify;
grant select (reminder_created_at), update (reminder_created_at) on app.bookings to gym_notify;
grant select (created_at), insert (push_before) on app.notifications to gym_notify;
create policy bookings_notify_mark on app.bookings for update to gym_notify
  using (status = 'confirmed' and reminder_created_at is null
    and center_id in (select q.center_id from private.pending_commands q
                        where q.xmin = pg_catalog.pg_current_xact_id()::xid and q.actor_kind = 'system'
                          and q.operation = 'remind_classes'))
  with check (status = 'confirmed' and reminder_created_at is not null);
create policy notifications_notify_reminder on app.notifications for insert to gym_notify
  with check ((center_id, kind) in (
    select q.center_id, case q.operation when 'remind_classes' then 'class_reminder' else 'pass_expiring' end
      from private.pending_commands q where q.xmin = pg_catalog.pg_current_xact_id()::xid
       and q.actor_kind = 'system' and q.operation in ('remind_classes', 'remind_passes')));
reset role;

-- 발견 시각 t를 실제 처리에도 그대로 넘긴다. 후보가 사라지면 0건이다.
set role gym_job_scan;
create function private.due_centers(p_now timestamptz, p_operation text) returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_job_context();
  case p_operation
    when 'expire_waits' then
      return query select distinct l.center_id from app.classes l join app.bookings b on b.class_id = l.id
        where b.status = 'waiting' and l.cancel_closes_at <= p_now order by 1;
    when 'remind_classes' then
      return query select distinct l.center_id from app.classes l join app.bookings b on b.class_id = l.id
        where l.cancelled_at is null and l.remind_at <= p_now and p_now < l.starts_at
          and b.status = 'confirmed' and b.confirmed_at <= l.remind_at and b.reminder_created_at is null order by 1;
    when 'remind_passes' then
      return query select distinct p.center_id from app.passes p
        where p.revoked_at is null and p.ends_on = (p_now at time zone 'Asia/Seoul')::date + 5 order by 1;
    else raise exception '센터 작업 범위 밖' using errcode = 'GA004';
  end case;
end $$;
revoke all on function private.due_centers(timestamptz, text) from public;
grant execute on function private.due_centers(timestamptz, text) to gym_app;
reset role;

-- T22. 삽입이 시작 경계를 넘은 그 예약만 되돌린다. 표식 불일치 등 다른 오류는 센터 거래 전체를 되돌린다.
set role gym_notify;
create function core.remind_classes(p_center uuid, p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  stored timestamptz;
  n integer := 0;
begin
  for r in
    select b.id, m.member_id, l.id class_id, l.title, l.starts_at, l.starts_at at time zone 'Asia/Seoul' local_start
      from app.bookings b join app.classes l on l.id = b.class_id
      join app.center_members m on m.id = b.center_member_id
     where b.center_id = p_center and b.status = 'confirmed' and b.reminder_created_at is null
       and l.cancelled_at is null and b.confirmed_at <= l.remind_at and m.status = 'active'
       and m.approved_at <= l.remind_at and l.remind_at <= p_now and p_now < l.starts_at
     order by l.starts_at, b.id
  loop
    if pg_catalog.clock_timestamp() >= r.starts_at then continue; end if;
    begin
      insert into app.notifications(member_id, center_id, kind, event_key, title, body, class_id, class_date, push_before)
      values (r.member_id, p_center, 'class_reminder', 'class_reminder:' || r.id, '수업 시작 전 알림',
              pg_catalog.to_char(r.local_start, 'FMMM"월" FMDD"일" HH24:MI ') || r.title,
              r.class_id, r.local_start::date, r.starts_at)
      returning created_at into stored;
      if stored >= r.starts_at then
        raise exception '수업 시작 경과' using errcode = 'GJ001';
      end if;
      update app.bookings set reminder_created_at = stored
       where id = r.id and status = 'confirmed' and reminder_created_at is null;
      if not found then raise exception '수업 알림 생성 표식 불일치'; end if;
      n := n + 1;
    exception when sqlstate 'GJ001' then
      continue;
    end;
  end loop;
  return n;
end $$;

-- T23. 소진권도 포함한다. 재시작·동일 날짜 보완 실행은 회원·사건 키로 걸러낸다.
create function core.remind_passes(p_center uuid, p_now timestamptz) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  r record;
  stored timestamptz;
  d date := (p_now at time zone 'Asia/Seoul')::date;
  n integer := 0;
begin
  for r in
    select p.id, p.name, p.ends_on, m.member_id, 'pass_expiring:' || p.id || ':' ||
           pg_catalog.to_char(p.ends_on, 'YYYY-MM-DD') event_key
      from app.passes p join app.center_members m on m.id = p.center_member_id
     where p.center_id = p_center and p.revoked_at is null and p.ends_on = d + 5 and m.status = 'active'
     order by p.id
  loop
    if exists (select 1 from app.notifications f where f.member_id = r.member_id and f.event_key = r.event_key) then
      continue;
    end if;
    if (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date <> d then exit; end if;
    begin
      insert into app.notifications(member_id, center_id, kind, event_key, title, body, pass_id)
      values (r.member_id, p_center, 'pass_expiring', r.event_key, '수강권 만료 임박',
              r.name || ' · ' || pg_catalog.to_char(r.ends_on, 'YYYY-MM-DD') || '까지 사용할 수 있어요.', r.id)
      returning created_at into stored;
      if (stored at time zone 'Asia/Seoul')::date <> d then
        raise exception '만료 예고 날짜 경과' using errcode = 'GJ002';
      end if;
      n := n + 1;
    exception when sqlstate 'GJ002' then
      exit;
    end;
  end loop;
  return n;
end $$;
revoke all on function core.remind_classes(uuid, timestamptz), core.remind_passes(uuid, timestamptz) from public;
grant execute on function core.remind_classes(uuid, timestamptz), core.remind_passes(uuid, timestamptz)
  to gym_command_exec;
reset role;

set role gym_command_exec;
-- 공통 인계 검사와 26 소비. V10의 회원·관리자 분기는 UUID, 시스템 분기는 처리 수만 반환한다.
create function private.run_command(p_command_id uuid, p_system boolean, out result_ref uuid, out processed integer)
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_handoff text := pg_catalog.current_setting('gym.command_handoff', true);
  q record;
  v_hash bytea;
  v_prev record;
  v_ref uuid;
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
    v_ref := core.approve_join(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'reject_join' then
    v_ref := core.reject_join(q.center_id, q.actor_id, q.received_at, q.arguments);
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
    v_ref := core.create_class_type(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'create_class' then
    v_ref := core.create_class(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'issue_pass' then
    v_ref := core.issue_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'revoke_pass' then
    v_ref := core.revoke_pass(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'change_pass_end' then
    v_ref := core.change_pass_end(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'adjust_uses' then
    v_ref := core.adjust_uses(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_hold' then
    v_ref := core.admin_cancel_hold(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_book' then
    v_ref := core.admin_book(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_cancel_booking' then
    v_ref := core.admin_cancel(q.center_id, q.actor_id, q.received_at, q.arguments, 'confirmed');
  elsif q.operation = 'admin_cancel_wait' then
    v_ref := core.admin_cancel(q.center_id, q.actor_id, q.received_at, q.arguments, 'waiting');
  elsif q.operation = 'disconnect_center' then
    v_ref := core.disconnect_center(q.center_id, q.actor_id, q.received_at, q.arguments);
  elsif q.operation = 'admin_disconnect' then
    v_ref := core.admin_disconnect(q.center_id, q.actor_id, q.received_at, q.arguments);
  else
    raise exception 'run_command: 알 수 없는 동작' using errcode = 'GA002';
  end if;
  insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
  values (q.actor_kind, q.actor_id, q.operation, q.request_id, v_hash, 'OK', v_ref);
  delete from private.pending_commands c where c.id = q.id;
  result_ref := v_ref;
end $$;
revoke all on function private.run_command(uuid, boolean) from public;
grant execute on function private.run_command(uuid, boolean) to gym_command_entry;

-- V4 call_command의 기존 서명과 ACL을 유지한다.
create or replace function private.run_command(p_command_id uuid) returns uuid
  language sql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
  select r.result_ref from private.run_command(p_command_id, false) r
$$;
reset role;

-- 26의 system 문맥은 허용한 작업·센터와 서버가 만든 R만 받는다.
set role gym_command_accept;
create function private.accept_system(p_now timestamptz, p_operation text, p_center_id uuid) returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_q uuid := pg_catalog.gen_random_uuid();
begin
  if p_now is null or not pg_catalog.isfinite(p_now) or p_center_id is null or p_operation is null
     or p_operation not in ('expire_waits', 'remind_passes', 'remind_classes') then
    raise exception '센터 작업 범위 밖' using errcode = 'GA004';
  end if;
  insert into private.pending_commands(id, received_at, center_id, actor_kind, operation, request_id, arguments)
  values (v_q, p_now, p_center_id, 'system', p_operation, pg_catalog.gen_random_uuid(), '{}');
  return v_q;
end $$;
revoke all on function private.accept_system(timestamptz, text, uuid) from public;
grant execute on function private.accept_system(timestamptz, text, uuid) to gym_command_entry;
reset role;

set role gym_command_entry;
create function private.call_system_command(p_now timestamptz, p_operation text, p_center_id uuid) returns integer
  language plpgsql volatile security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  v_q uuid;
begin
  perform private.require_job_context();
  v_q := private.accept_system(p_now, p_operation, p_center_id);
  perform pg_catalog.set_config('gym.command_handoff', v_q::text, true);
  return (select r.processed from private.run_command(v_q, true) r);
end $$;
revoke all on function private.call_system_command(timestamptz, text, uuid) from public;
grant execute on function private.call_system_command(timestamptz, text, uuid) to gym_app;
reset role;

set role gym_deploy;
revoke create on schema private from gym_job_scan, gym_command_accept, gym_command_exec, gym_command_entry;
revoke create on schema core from gym_notify;
reset role;

do $$
begin
  execute format('grant gym_deploy, gym_job_scan, gym_notify, gym_command_exec, gym_command_accept, gym_command_entry to %I with inherit false, set false', current_user);
end $$;
