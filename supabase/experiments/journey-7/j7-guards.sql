\warn SECTION|B|postgres|경계와 보관 결합 회귀
savepoint guards;
create function pg_temp.gtj7_resume(boundary bigint) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  set local role gym_op_commands;
  perform private.halt_commands('operator',boundary);
  r := private.resume_commands('reject_uncertain');
  reset role;
  return r;
end $$;
\set early '{"mode":"ok","tag":"early"}'
\set late '{"mode":"ok","tag":"late"}'
savepoint scenario;
\warn CHECK|B01|postgres|정상 선행과 격리 세 건의 키 통합, 정상 결과 선점 없음|ALLOW:RESUMED|3|1|0|PENDING
select pg_temp.gtj7_keep('a',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early')) \g /dev/null
select accept_seq as boundary from private.pending_commands where id=pg_temp.q('a') \gset
select pg_temp.gtj7_keep('b',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early')) \g /dev/null
select pg_temp.gtj7_keep('c',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'late')) \g /dev/null
select pg_temp.gtj7_keep('d',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C2',:'early')) \g /dev/null
select pg_temp.gtj7_resume(:boundary) as res \gset
select (:'res'::jsonb->>'state')||'|'||(:'res'::jsonb->>'merged')||'|'||(select count(*) from private.pending_commands)||'|'||
       (select count(*) from app.command_results where request_id=:'RX')||'|'||
       (pg_temp.gtj7_x8(:'U1',:'S1','gtj7_member',:'RX',:'C2',:'early')->'data'->>'state') as n \gset
\warn ROWS|:n
\warn CHECK|B02|postgres|정상 X7, 동일 입력 X8, 다른 입력·센터 X8, 효과|ALLOW:DONE|true|REQUEST_CONFLICT|REQUEST_CONFLICT|1
select pg_temp.gtj7_settle(pg_temp.q('a')) \g /dev/null
select pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('a')) as first \gset
select (:'first'::jsonb->'data'->>'state')||'|'||
       ((:'first'::jsonb#>>'{data,result,effect_id}')=(pg_temp.gtj7_x8(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early')#>>'{data,result,effect_id}'))||'|'||
       (pg_temp.gtj7_x8(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'late')->'error'->>'code')||'|'||
       (pg_temp.gtj7_x8(:'U1',:'S1','gtj7_member',:'RX',:'C2',:'early')->'error'->>'code')||'|'||count(*) as n from gtj7.effects \gset
\warn ROWS|:n
\warn CHECK|B03|postgres|기확정 결과의 참조와 효과 보존|ALLOW:OK|true|1
select pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C2',:'late') \g /dev/null
select pg_temp.gtj7_resume(0) \g /dev/null
select result_code||'|'||(result_ref::text=(:'first'::jsonb#>>'{data,result,effect_id}'))||'|'||
       (select count(*) from gtj7.effects) as n from app.command_results where request_id=:'RX' \gset
\warn ROWS|:n
\warn CHECK|B04|postgres|31일 경과, 같은 키 대기 중 보관, 중복 X7과 최종 정리|ALLOW:0|true|1|1|0
select pg_temp.gtj7_keep('b',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('b')) \g /dev/null
set local role gym_deploy;
create policy gtj7_ageq on private.pending_commands for all to gym_deploy using(true) with check(true);
alter table private.pending_commands disable trigger user;
update private.pending_commands set received_at=received_at-interval '31 days',created_at=created_at-interval '31 days' where request_id=:'RX';
alter table private.pending_commands enable trigger user;
create policy gtj7_agecs on private.command_center_state for all to gym_deploy using(true) with check(true);
update private.command_center_state set last_received_at=last_received_at-interval '31 days';
create policy gtj7_ager on app.command_results for all to gym_deploy using(true) with check(true);
alter table app.command_results disable trigger command_results_set_row_timestamps;
update app.command_results set created_at=now()-interval '31 days' where request_id=:'RX';
alter table app.command_results enable trigger command_results_set_row_timestamps;
set local role gym_op_prune_results;
select private.prune_command_results(1) as kept \gset
reset role;
select pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('b')) as second \gset
set local role gym_op_prune_results;
select private.prune_command_results(1) as removed \gset
reset role;
select :'kept'||'|'||((:'first'::jsonb#>>'{data,result,effect_id}')=(:'second'::jsonb#>>'{data,result,effect_id}'))||'|'||
       (select count(*) from gtj7.effects)||'|'||:'removed'||'|'||count(*) as n from app.command_results where request_id=:'RX' \gset
\warn ROWS|:n
rollback to scenario;

\warn CHECK|B05|postgres|탈퇴 장벽과 일반 건의 혼합 격리, 뒤 건 S1 대기|ALLOW:RESUMED|1|1|0|ORDER_UNCERTAIN|1|1
set local role gym_deploy;
create policy gtj7_s_pc_i on private.pending_commands for insert to gym_deploy with check (true);
insert into private.pending_commands (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id,
                                      auth_user_id, session_id, reauthenticated_at, operation, request_id, arguments)
values ('00000000-0000-4000-8000-0000007ff001', clock_timestamp(), '1/1', '{}', pg_postmaster_start_time(), 900001, null, 'member', :'N3',
        :'U3', :'S3', now(), 'request_withdrawal', gen_random_uuid(), '{}');
reset role;
select pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early') \g /dev/null
select pg_temp.gtj7_resume(0) as res \gset
select pg_temp.gtj7_keep('after',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RA',:'C2',:'early')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('after')) \g /dev/null
select pg_temp.gtj7_drain() as d \gset
select (:'res'::jsonb->>'state')||'|'||(:'res'::jsonb->>'withdrawal_barriers')||'|'||
       (select count(*) from private.pending_commands where operation='request_withdrawal')||'|'||
       (select count(*) from app.command_results where operation='request_withdrawal')||'|'||
       (select result_code from app.command_results where request_id=:'RX')||'|'||(:'d'::jsonb->>'forward')||'|'||(:'d'::jsonb->>'pending') as n \gset
\warn ROWS|:n
rollback to scenario;

\warn CHECK|B06|postgres|세션 종료와 관리자 회수는 결과 없이 폐기|ALLOW:RESUMED|2|0|0|0
select pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early') \g /dev/null
select pg_temp.gtj7_submit(:'UA',:'SA','gtj7_admin',:'RA',:'C1',:'late') \g /dev/null
delete from auth.sessions where id=:'S1';
set local role gym_op_admin;
select private.revoke_admin(:'C1',:'A1') \g /dev/null
reset role;
select pg_temp.gtj7_resume(0) as res \gset
select (:'res'::jsonb->>'state')||'|'||(:'res'::jsonb->>'discarded')||'|'||
       (select count(*) from private.pending_commands)||'|'||(select count(*) from gtj7.effects)||'|'||
       (select count(*) from app.command_results where request_id in (:'RX',:'RA')) as n \gset
\warn ROWS|:n
rollback to scenario;

\warn CHECK|B07|postgres|확인 함수 권한 장애면 재개 취소, 정지와 Q 보존|ALLOW:42501|true|1|0
select pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1',:'early') \g /dev/null
set local role gym_op_commands;
select private.halt_commands('operator',0) \g /dev/null
reset role;
grant gym_actor_check to postgres with inherit false,set true;
set local role gym_actor_check;
revoke execute on function private.check_actor(uuid,uuid,text) from gym_command_exec;
set local role gym_op_commands;
do $$ begin
  perform private.resume_commands('reject_uncertain');
  raise exception '확인 장애 미검출';
exception when insufficient_privilege then
  perform set_config('gtj7.failure',sqlstate,true);
end $$;
reset role;
select current_setting('gtj7.failure')||'|'||halted||'|'||(select count(*) from private.pending_commands)||'|'||
       (select count(*) from app.command_results where request_id=:'RX') as n from private.command_control \gset
\warn ROWS|:n
rollback to scenario;

\warn CHECK|B08|postgres|탈퇴 장벽 시각에 못 미치면 새 접수 추월 방지|ALLOW:REFUSED|clock_behind_hwm|true|1
set local role gym_deploy;
create policy gtj7_s_pc_i on private.pending_commands for insert to gym_deploy with check (true);
insert into private.pending_commands (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id,
                                      auth_user_id, session_id, reauthenticated_at, operation, request_id, arguments)
values ('00000000-0000-4000-8000-0000007ff001', clock_timestamp()+interval '1 day', '1/1', '{}', pg_postmaster_start_time(), 900001, null, 'member', :'N3',
        :'U3', :'S3', now(), 'request_withdrawal', gen_random_uuid(), '{}');
reset role;
select pg_temp.gtj7_resume(0) as res \gset
select (:'res'::jsonb->>'state')||'|'||(:'res'::jsonb->>'why')||'|'||halted||'|'||
       (select count(*) from private.pending_commands where operation='request_withdrawal') as n from private.command_control \gset
\warn ROWS|:n
rollback to guards;
release savepoint guards;
