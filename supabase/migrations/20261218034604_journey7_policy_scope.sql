-- 작업 7. 배포 소유자 전환은 이 거래에서만 허용한다.
do $$ begin
  if current_user <> 'postgres' then raise exception 'postgres required'; end if;
end $$;
grant gym_deploy to postgres with inherit false, set true;
set role gym_deploy;

alter table private.pending_commands add constraint pending_commands_vxid_format
  check (arrival_vxid ~ '^[0-9]+/[0-9]+$' and array_to_string(observed_vxids, ',') ~ '^([0-9]+/[0-9]+(,[0-9]+/[0-9]+)*)?$');
-- 삭제 대상 네 열 키를 비교한다. 보관 정책과 실행 함수 양쪽에서 30일을 확인한다.
grant select (request_id) on app.command_results to gym_result_prune;
alter policy members_prune_select on app.members using (exists (
  select 1 from app.command_results r where r.actor_kind='member' and r.actor_id=members.id and r.operation='register_device'));
alter policy session_mirror_prune_select on private.auth_session_mirror using (exists (
  select 1 from app.command_results r where
    (r.operation='remove_device' and r.result_ref=auth_session_mirror.session_id)
    or (r.operation='register_device' and exists (select 1 from app.members m where m.id=r.actor_id and m.auth_user_id=auth_session_mirror.user_id))));

-- S2의 인자는 서버 상수다. 마지막 재개 시각은 기록만 한다.
revoke execute on function core.cmd_expire_waits_input(jsonb) from gym_command_exec;
revoke select (resumed_at) on private.command_control from gym_command_exec;
-- NULL인 판정 종류가 CHECK의 UNKNOWN으로 통과하지 않게 한다.
alter table private.command_operations add constraint command_operations_required
  check ((actor_kind='system') = (required_role is null));
drop policy command_operations_deploy_all on private.command_operations;
create policy command_operations_deploy_insert on private.command_operations for insert to gym_deploy
  with check (current_user='gym_deploy' and private.command_function_ok(normalizer,'normalizer')
              and private.command_function_ok(handler,'handler'));
-- 교체는 같은 배포 거래에서 삭제와 추가로 한다. 배포 역할의 일반 조회 정책은 없다.
create policy command_operations_deploy_delete on private.command_operations for delete to gym_deploy
  using (current_user='gym_deploy');
alter policy command_operations_exec_select on private.command_operations using (current_user='gym_command_exec');
alter policy command_control_accept_select on private.command_control using (id=1);
alter policy command_control_exec_select on private.command_control using (id=1);
alter policy command_control_exec_update on private.command_control using (id=1);
-- D1/D2와 재개 시 전체 센터 고점 및 전체 장벽을 보아야 한다. 상속 경로는 막는다.
alter policy command_center_state_accept_select on private.command_center_state using (current_user='gym_command_accept');
alter policy command_center_state_exec_select on private.command_center_state using (current_user='gym_command_exec');
alter policy command_center_state_exec_insert on private.command_center_state with check (current_user='gym_command_exec' and last_received_at <= clock_timestamp());
alter policy command_center_state_exec_update on private.command_center_state using (current_user='gym_command_exec')
  with check (current_user='gym_command_exec' and last_received_at <= clock_timestamp());
alter policy pending_commands_exec_select on private.pending_commands using (current_user='gym_command_exec');
alter policy pending_commands_exec_lock on private.pending_commands using (current_user='gym_command_exec');
alter policy pending_commands_exec_delete on private.pending_commands using (current_user='gym_command_exec' and operation <> 'request_withdrawal');
alter policy command_results_exec_select on app.command_results using (actor_kind in ('member','admin') and operation not in ('register_device','remove_device','update_profile','complete_signup'));
alter policy command_results_exec_insert on app.command_results with check (exists (
  select 1 from private.pending_commands q where q.actor_kind in ('member','admin') and q.operation <> 'request_withdrawal'
    and (q.actor_kind,q.actor_id,q.operation,q.request_id)=(command_results.actor_kind,command_results.actor_id,command_results.operation,command_results.request_id)));
alter policy members_exec_select on app.members using (exists (select 1 from private.pending_commands q where q.actor_kind='member' and q.actor_id=members.id));
alter policy members_exec_lock on app.members using (exists (select 1 from private.pending_commands q where q.actor_kind='member' and q.actor_id=members.id));
alter policy centers_exec_select on app.centers using (exists (select 1 from private.pending_commands q where q.center_id=centers.id));
alter policy centers_exec_lock on app.centers using (exists (select 1 from private.pending_commands q where q.center_id=centers.id));
alter policy centers_accept_select on app.centers using (exists (select 1 from private.request_actor() a where a.user_id is not null and a.session_id is not null));
alter policy classes_accept_select on app.classes using (cancel_closes_at <= clock_timestamp());
alter policy bookings_accept_select on app.bookings using (status='waiting');
alter policy classes_exec_select on app.classes using (exists (select 1 from private.pending_commands q where q.center_id=classes.center_id));
alter policy bookings_exec_select on app.bookings using (status in ('waiting','expired') and exists (select 1 from private.pending_commands q where q.center_id=bookings.center_id));
alter policy bookings_exec_update on app.bookings using (status in ('waiting','expired'));
alter policy booking_events_exec_select on app.booking_events using (exists (select 1 from app.bookings b where b.id=booking_events.booking_id));
alter policy center_members_exec_select on app.center_members using (exists (select 1 from private.pending_commands q where q.center_id=center_members.center_id));
reset role;
grant gym_deploy to postgres with inherit false, set false;
