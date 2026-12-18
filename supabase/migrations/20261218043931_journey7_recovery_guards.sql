-- 작업 7. 미결 요청의 보관과 격리 처분
do $$ begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
end $$;
grant gym_deploy, gym_command_exec, gym_result_prune to postgres with inherit false, set true;
set role gym_deploy;
grant create on schema private to gym_command_exec, gym_result_prune;

create or replace function private.accept(p_t timestamptz, p_operation text, p_request_id uuid, p_center_id uuid, p_actor_kind text,
                               p_actor_id uuid, p_user_id uuid, p_session_id uuid, p_reauth timestamptz, p_arguments jsonb)
  returns jsonb
  language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_epoch timestamptz := pg_catalog.pg_postmaster_start_time();
  v_ctl record;
  v_wait0 timestamptz;
  v_self text;
  v_selfn integer;
  v_obs text[];
  v_last timestamptz;
  v_seq bigint;
  v_id uuid := pg_catalog.gen_random_uuid();
begin
  if p_t is null or p_operation is null or p_request_id is null or p_actor_kind is null or p_arguments is null then
    raise exception 'accept: 필수 인자 없음' using errcode = '22004';
  end if;
  select c.halted, c.epoch into v_ctl from private.command_control c where c.id = 1;
  if not found then
    raise exception 'accept: 통제 행 없음' using errcode = 'GT500';
  end if;
  if v_ctl.epoch is distinct from v_epoch then
    perform private.command_halt('restart_detected', null);
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'restart_detected');
  end if;
  if v_ctl.halted then
    return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'halted');
  end if;
  -- DB 시계가 t 를 지난 뒤 관찰한다(05:66). 100ms 안에 지나지 않으면 시계 역행으로 보고 멈춘다(D3)
  v_wait0 := pg_catalog.clock_timestamp();
  loop
    exit when pg_catalog.clock_timestamp() > p_t;
    if pg_catalog.clock_timestamp() - v_wait0 > interval '100 milliseconds' then
      perform private.command_halt('clock_regression_at_accept', null);
      return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'clock_regression_at_accept');
    end if;
  end loop;
  begin
    select count(*), pg_catalog.min(l.virtualxid) into v_selfn, v_self
      from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid = pg_catalog.pg_backend_pid();
    select coalesce(pg_catalog.array_agg(l.virtualxid order by l.virtualxid), '{}') into v_obs
      from pg_catalog.pg_locks l
     where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted
       and l.pid is distinct from pg_catalog.pg_backend_pid();
  exception when others then
    return pg_catalog.jsonb_build_object('state', 'FAILED', 'reason', 'observe_failed');
  end;
  if v_selfn <> 1 or v_self is null or pg_catalog.btrim(v_self) = '' then
    return pg_catalog.jsonb_build_object('state', 'FAILED', 'reason', 'self_unknown');
  end if;
  -- 접수 때 역전 검출 D2: 이미 실행된 같은 센터 건보다 t 가 늦지 않으면 시계 역행 또는 관찰 누락이다
  if p_center_id is not null then
    select s.last_received_at into v_last from private.command_center_state s where s.center_id = p_center_id;
    if v_last is not null and p_t <= v_last then
      perform private.command_halt('inversion_at_accept', null);
      return pg_catalog.jsonb_build_object('state', 'HALTED', 'reason', 'inversion_at_accept');
    end if;
  end if;
  -- 접수끼리는 기다리지 않는다. 정리가 먼저 보호한 키는 접수 미확정으로 돌려보낸다.
  if p_actor_kind in ('member','admin') and p_operation <> 'request_withdrawal'
     and not pg_catalog.pg_try_advisory_xact_lock_shared(72003, pg_catalog.hashtext(p_request_id::text)) then
    return pg_catalog.jsonb_build_object('state', 'FAILED', 'reason', 'pruning');
  end if;
  v_seq := pg_catalog.nextval('private.command_accept_seq');
  insert into private.pending_commands (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind,
                                        actor_id, auth_user_id, session_id, reauthenticated_at, operation, request_id, arguments)
  values (v_id, p_t, v_self, v_obs, v_epoch, v_seq, p_center_id, p_actor_kind, p_actor_id, p_user_id, p_session_id, p_reauth,
          p_operation, p_request_id, p_arguments);
  return pg_catalog.jsonb_build_object('state', 'ACCEPTED', 'command_id', v_id);
end $$;

reset role;
set role gym_command_exec;
-- 정리 역할에 26 직접 조회를 열지 않는다. 후보를 추린 뒤에만 R 해시로 배타 잠금을 시도한다.
-- READ COMMITTED의 새 문장에서 전체 키를 재검사한다. 실행 중 미커밋 삭제도 대기로 보인다.
create function private.command_prunable(p_kind text, p_actor uuid, p_operation text, p_request uuid, p_guard boolean)
  returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_guard and not pg_catalog.pg_try_advisory_xact_lock(72003, pg_catalog.hashtext(p_request::text)) then
    return false;
  end if;
  return not exists (select 1 from private.pending_commands q
    where (q.actor_kind,q.actor_id,q.operation,q.request_id) = (p_kind,p_actor,p_operation,p_request));
end $$;
revoke all on function private.command_prunable(text,uuid,text,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function private.command_prunable(text,uuid,text,uuid,boolean) to gym_result_prune;

create or replace function private.resume_commands(p_disposition text) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ctl record;
  v_hwm timestamptz;
  v_q private.pending_commands;
  v_actor record;
  v_role text;
  v_barriers integer := 0;
  v_discarded integer := 0;
  v_merged integer := 0;
  v_n integer := 0;
  v_seq bigint;
  v_now timestamptz;
begin
  select c.halted, c.halt_reason, c.epoch, c.suspect_after_seq, c.clock_hwm into v_ctl
    from private.command_control c where c.id = 1 for update;
  if not found then
    raise exception 'resume_commands: 통제 행 없음' using errcode = 'GT500';
  end if;
  if not v_ctl.halted then
    return pg_catalog.jsonb_build_object('state', 'NOT_HALTED');
  end if;
  if pg_catalog.pg_is_in_recovery() then
    return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'in_recovery');
  end if;
  select pg_catalog.max(x) into v_hwm from (
    select pg_catalog.max(s.last_received_at) as x from private.command_center_state s
    union all
    select pg_catalog.max(q.received_at) from private.pending_commands q
     -- 격리 중에도 남는 탈퇴보다 새 접수가 앞서지 않도록 그 시각도 포함한다.
     where v_ctl.suspect_after_seq is null or q.accept_seq <= v_ctl.suspect_after_seq
        or q.operation = 'request_withdrawal'
    union all
    select v_ctl.clock_hwm) m;
  v_now := pg_catalog.clock_timestamp();
  if v_hwm is not null and v_now <= v_hwm then
    return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'clock_behind_hwm',
             'behind_ms', pg_catalog.round(extract(epoch from (v_hwm - v_now)) * 1000));
  end if;
  if v_ctl.suspect_after_seq is not null then
    if p_disposition is distinct from 'reject_uncertain' then
      return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'suspects_need_disposition',
               'suspects', (select count(*) from private.pending_commands q where q.accept_seq > v_ctl.suspect_after_seq));
    end if;
    for v_q in select * from private.pending_commands q where q.accept_seq > v_ctl.suspect_after_seq
                order by q.accept_seq for update loop
      -- 탈퇴는 Edge 전용이다. 전체 장벽은 그대로 두고 다른 격리 건을 계속 처리한다.
      if v_q.operation = 'request_withdrawal' then
        v_barriers := v_barriers + 1;
        continue;
      end if;
      if v_q.actor_kind in ('member', 'admin') then
        select o.required_role into strict v_role from private.command_operations o
         where o.operation = v_q.operation and o.actor_kind = v_q.actor_kind;
        select * into strict v_actor from private.command_actor_now(
          v_role, v_q.auth_user_id, v_q.session_id, v_q.center_id);
        -- 확인 오류는 재개 전체를 되돌린다. 확정된 상실만 결과 없이 폐기한다.
        if v_actor.code in ('SESSION_INVALID','ACCESS_DENIED','SIGNUP_INCOMPLETE')
           or (v_actor.code is null and v_actor.actor_id is not null and v_actor.actor_id <> v_q.actor_id) then
          delete from private.pending_commands q where q.id = v_q.id;
          v_discarded := v_discarded + 1;
          continue;
        elsif v_actor.code is not null or v_actor.actor_id is null then
          raise exception 'resume_commands: 권한 확인 미완료' using errcode = 'GT500';
        end if;
        -- 격리 구간의 t는 신뢰하지 않는다. 정상 구간의 같은 키가 있으면 그 실행에 귀속한다.
        if exists (select 1 from private.pending_commands p
                    where p.accept_seq <= v_ctl.suspect_after_seq
                      and (p.actor_kind,p.actor_id,p.operation,p.request_id) =
                          (v_q.actor_kind,v_q.actor_id,v_q.operation,v_q.request_id)) then
          delete from private.pending_commands q where q.id = v_q.id;
          v_merged := v_merged + 1;
          continue;
        end if;
        perform private.lock_request_key(v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id);
        insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
        values (v_q.actor_kind, v_q.actor_id, v_q.operation, v_q.request_id,
                private.command_hash(v_q.center_id, v_q.arguments), 'ORDER_UNCERTAIN', null)
        on conflict (actor_kind, actor_id, operation, request_id) do nothing;   -- 먼저 확정된 결과는 그대로
      end if;
      delete from private.pending_commands q where q.id = v_q.id;
      v_n := v_n + 1;
    end loop;
  elsif p_disposition is not null then
    return pg_catalog.jsonb_build_object('state', 'REFUSED', 'why', 'no_suspects');
  end if;
  select case when s.is_called then s.last_value else 0 end into v_seq from private.command_accept_seq s;
  update private.command_control c
     set halted = false, halt_reason = null, halted_at = null, suspect_after_seq = null,
         epoch = pg_catalog.pg_postmaster_start_time(), resumed_at = pg_catalog.clock_timestamp(),
         clock_hwm = pg_catalog.clock_timestamp(), clock_hwm_seq = v_seq
   where c.id = 1;
  return pg_catalog.jsonb_build_object('state', 'RESUMED', 'rejected_uncertain', v_n, 'prev_reason', v_ctl.halt_reason,
           'withdrawal_barriers', v_barriers, 'discarded', v_discarded, 'merged', v_merged);
end $$;

reset role;
set role gym_result_prune;
create or replace function private.prune_command_results(p_limit integer) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 10000 then
    raise exception 'prune_command_results: 한 번 정리 건수는 1~10000' using errcode = '22023';
  end if;
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'prune_command_results: READ COMMITTED required' using errcode = '25000';
  end if;
  with victims as materialized (
    select r.actor_kind, r.actor_id, r.operation, r.request_id from app.command_results r
     where r.created_at < pg_catalog.clock_timestamp() - interval '30 days'
       and not (r.operation = 'register_device' and r.actor_kind = 'member'
                and exists (select 1 from app.members m join private.auth_session_mirror sm on sm.user_id = m.auth_user_id
                             where m.id = r.actor_id))
       and not (r.operation = 'remove_device' and r.result_code = 'OK'
                and exists (select 1 from private.auth_session_mirror sm where sm.session_id = r.result_ref))
       and private.command_prunable(r.actor_kind, r.actor_id, r.operation, r.request_id, false)
     order by r.created_at
     limit p_limit), guarded as materialized (
    select * from victims v
     where private.command_prunable(v.actor_kind, v.actor_id, v.operation, v.request_id, true))
  delete from app.command_results d using guarded v
   where d.actor_kind = v.actor_kind and d.actor_id = v.actor_id and d.operation = v.operation and d.request_id = v.request_id;
  get diagnostics n = row_count;
  return n;
end $$;

reset role;
set role gym_deploy;
revoke create on schema private from gym_command_exec, gym_result_prune;
reset role;
grant gym_deploy, gym_command_exec, gym_result_prune to postgres with inherit false, set false;
