-- 작업 7 객체 시험(postgres 로 실행, 마이그레이션 아님). 판정 표기는 ../lib.ps1 의 Read-Gt8Checks.
-- C: 카탈로그(작업 7 객체·바뀐 앞 객체·노출 경로)   P: 역할별 거절(저장점, 데이터 없음)
-- 한 거래(롤백): j7-setup.sql 시험 데이터 → j7-testops.sql 시험 동작 → B 경계·보관 → G 등록부 보안 → A 접수 → X X7·실행 거래·X8 → S S1·S2
--   → H 멈춤·재개·역전·ORDER_UNCERTAIN → R 25 정리 → K 26 제약 → Z 거래 안 잔여
-- 접수와 실행이 같은 거래라 커밋 사이 순서(별도 연결)는 이 파일이 아니라 실행기의 로컬 여러 연결 시험(M)이 본다.
-- 커밋되는 변경은 없다(클라우드도 같은 파일). SET ROLE 을 쓰므로 실행기가 연 거래 안 SET 창에서 돈다.
\set ON_ERROR_STOP 1
BEGIN;
\set VERBOSITY verbose
\pset pager off
\ir j7-vars.sql
\set n ''
\set NEWTABLES '{private.command_center_state,private.command_control,private.command_operations,private.pending_commands}'
\set NEWROLES '{gym_command_accept,gym_command_exec,gym_result_prune,gym_op_drain,gym_op_center_jobs,gym_op_commands,gym_op_prune_results}'

-- =====================================================================================
\warn SECTION|C|postgres|카탈로그(작업 7 객체·바뀐 앞 객체·노출 경로)
-- =====================================================================================
\warn CHECK|C01|postgres|gym 역할 39개 속성(NOLOGIN·NOINHERIT·NOBYPASSRLS 등, 새 역할 7개 포함)|ALLOW:gym_actor_check,gym_admin_flag_mirror,gym_admin_grant,gym_admin_read,gym_center_provision,gym_class_count,gym_class_read,gym_command_accept,gym_command_exec,gym_deploy,gym_device_write,gym_history_read,gym_inbox_read,gym_incomplete_cleanup,gym_link_read,gym_member_read,gym_member_write,gym_notify,gym_op_admin,gym_op_center,gym_op_center_jobs,gym_op_commands,gym_op_drain,gym_op_prune_results,gym_op_release,gym_op_terms,gym_op_terms_check,gym_order_read,gym_pass_admin,gym_pass_read,gym_past_pass,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_result_prune,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish
select string_agg(rolname, ',' order by rolname collate "C") as n from pg_roles
 where rolname like 'gym\_%' and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n
\warn CHECK|C02|postgres|postgres 의 gym 역할 ADMIN 구성원 수|ALLOW:39
select count(distinct m.roleid) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and m.admin_option \gset
\warn ROWS|:n
\warn CHECK|C03|postgres|새 표 4개 소유자·ENABLE·FORCE RLS|ALLOW:private.command_center_state=gym_deploy/true/true,private.command_control=gym_deploy/true/true,private.command_operations=gym_deploy/true/true,private.pending_commands=gym_deploy/true/true
select string_agg(c.oid::regclass::text || '=' || pg_get_userbyid(c.relowner) || '/' || c.relrowsecurity || '/' || c.relforcerowsecurity,
                  ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.oid::regclass::text = any (:'NEWTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C04|postgres|새 표의 표 단위 권한(소유자 제외: 26 삭제는 실행 소유자만)·접수 순번 시퀀스 권한|ALLOW:private.command_center_state=-,private.command_control=-,private.command_operations=-,private.pending_commands=gym_command_exec:DELETE|seq=gym_command_accept:USAGE+gym_command_exec:SELECT
select string_agg(c.oid::regclass::text || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type)
                    from aclexplode(c.relacl) a where a.grantee <> c.relowner), '-'), ',' order by c.oid::regclass::text collate "C")
       || '|seq=' || (select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type)
                        from pg_class s, aclexplode(s.relacl) a where s.oid = 'private.command_accept_seq'::regclass and a.grantee <> s.relowner) as n
  from pg_class c where c.oid::regclass::text = any (:'NEWTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C05|postgres|새 표의 열 권한 전체(표.열=grantee:권한)|ALLOW:private.command_center_state.center_id=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT,private.command_center_state.last_arrival_vxid=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_center_state.last_epoch=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_center_state.last_received_at=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.clock_hwm=gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.clock_hwm_seq=gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.epoch=gym_command_accept:SELECT+gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.halt_reason=gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.halted=gym_command_accept:SELECT+gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.halted_at=gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_control.id=gym_command_accept:SELECT+gym_command_exec:SELECT,private.command_control.resumed_at=gym_command_exec:UPDATE,private.command_control.suspect_after_seq=gym_command_exec:SELECT+gym_command_exec:UPDATE,private.command_operations.actor_kind=gym_command_exec:SELECT,private.command_operations.handler=gym_command_exec:SELECT,private.command_operations.normalizer=gym_command_exec:SELECT,private.command_operations.operation=gym_command_exec:SELECT,private.command_operations.required_role=gym_command_exec:SELECT,private.command_operations.result_key=gym_command_exec:SELECT,private.pending_commands.accept_seq=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.actor_id=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.actor_kind=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.arguments=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.arrival_vxid=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.auth_user_id=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.center_id=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.created_at=gym_command_exec:SELECT,private.pending_commands.epoch=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.id=gym_command_accept:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,private.pending_commands.observed_vxids=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.operation=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.reauthenticated_at=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.received_at=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.request_id=gym_command_accept:INSERT+gym_command_exec:SELECT,private.pending_commands.session_id=gym_command_accept:INSERT+gym_command_exec:SELECT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type) as x
    from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
   where c.oid::regclass::text = any (:'NEWTABLES'::text[]) and t.attacl is not null
   group by c.oid, t.attname) s \gset
\warn ROWS|:n
\warn CHECK|C06|postgres|새 역할 7개와 X8 소유자(gym_member_read)가 앞 표에서 새로 받은 열 권한(표.열=grantee:권한)|ALLOW:app.booking_events.actor_kind=gym_command_exec:INSERT,app.booking_events.admin_id=gym_command_exec:INSERT,app.booking_events.booking_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.booking_events.center_id=gym_command_exec:INSERT,app.booking_events.center_member_id=gym_command_exec:INSERT,app.booking_events.event_kind=gym_command_exec:INSERT,app.booking_events.event_no=gym_command_exec:INSERT+gym_command_exec:SELECT,app.booking_events.from_status=gym_command_exec:INSERT,app.booking_events.id=gym_command_exec:SELECT,app.booking_events.new_attendance=gym_command_exec:INSERT,app.booking_events.new_pass_id=gym_command_exec:INSERT,app.booking_events.note=gym_command_exec:INSERT,app.booking_events.old_attendance=gym_command_exec:INSERT,app.booking_events.old_pass_id=gym_command_exec:INSERT,app.booking_events.reason_code=gym_command_exec:INSERT,app.booking_events.to_status=gym_command_exec:INSERT,app.bookings.attendance=gym_command_exec:SELECT,app.bookings.center_id=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT,app.bookings.center_member_id=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT,app.bookings.checked_at=gym_command_exec:SELECT,app.bookings.checked_by=gym_command_exec:SELECT,app.bookings.class_id=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT,app.bookings.close_reason=gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.closed_at=gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.confirmed_at=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.confirmed_via=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.created_at=gym_command_exec:SELECT,app.bookings.id=gym_command_accept:SELECT+gym_command_exec:SELECT,app.bookings.pass_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.bookings.reminder_created_at=gym_command_exec:SELECT,app.bookings.status=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.updated_at=gym_command_exec:SELECT,app.bookings.wait_no=gym_command_exec:INSERT+gym_command_exec:SELECT,app.bookings.waited_at=gym_command_exec:INSERT+gym_command_exec:SELECT,app.center_consents.accepted_at=gym_command_exec:INSERT,app.center_consents.center_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.center_consents.request_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.center_consents.subject_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.center_consents.term_id=gym_command_exec:INSERT,app.center_members.approved_at=gym_command_exec:INSERT+gym_command_exec:UPDATE,app.center_members.center_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.center_members.disconnected_at=gym_command_exec:UPDATE,app.center_members.id=gym_command_exec:SELECT,app.center_members.member_id=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.center_members.sort_order=gym_command_exec:INSERT+gym_command_exec:UPDATE,app.center_members.status=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.center_members.withdrawn_at=gym_command_exec:UPDATE,app.centers.id=gym_command_accept:SELECT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.class_types.center_id=gym_command_exec:SELECT,app.class_types.id=gym_command_exec:SELECT,app.classes.booking_closes_at=gym_command_exec:SELECT,app.classes.cancel_closes_at=gym_command_accept:SELECT+gym_command_exec:SELECT,app.classes.cancelled_at=gym_command_exec:SELECT,app.classes.capacity=gym_command_exec:SELECT,app.classes.center_id=gym_command_accept:SELECT+gym_command_exec:SELECT,app.classes.class_type_id=gym_command_exec:SELECT,app.classes.ends_at=gym_command_exec:SELECT,app.classes.id=gym_command_accept:SELECT+gym_command_exec:SELECT,app.classes.is_visible=gym_command_exec:SELECT,app.classes.opens_at=gym_command_exec:SELECT,app.classes.starts_at=gym_command_exec:SELECT,app.classes.wait_capacity=gym_command_exec:SELECT,app.command_results.actor_id=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_result_prune:SELECT,app.command_results.actor_kind=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_result_prune:SELECT,app.command_results.created_at=gym_result_prune:SELECT,app.command_results.input_hash=gym_command_exec:INSERT+gym_command_exec:SELECT,app.command_results.operation=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_result_prune:SELECT,app.command_results.request_id=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_result_prune:SELECT,app.command_results.result_code=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_result_prune:SELECT,app.command_results.result_ref=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_result_prune:SELECT,app.join_requests.admin_id=gym_command_exec:SELECT+gym_command_exec:UPDATE,app.join_requests.center_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.join_requests.id=gym_command_exec:SELECT,app.join_requests.member_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.join_requests.rejection_card_ended_at=gym_command_exec:SELECT+gym_command_exec:UPDATE,app.join_requests.resolved_at=gym_command_exec:UPDATE,app.join_requests.status=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.member_snapshots.birth_date=gym_command_exec:SELECT,app.member_snapshots.center_id=gym_command_exec:SELECT,app.member_snapshots.center_member_id=gym_command_exec:SELECT,app.member_snapshots.id=gym_command_exec:SELECT,app.member_snapshots.name=gym_command_exec:SELECT,app.member_snapshots.phone=gym_command_exec:SELECT,app.member_snapshots.snapshot_no=gym_command_exec:SELECT,app.members.auth_user_id=gym_result_prune:SELECT,app.members.birth_date=gym_command_exec:SELECT,app.members.gender=gym_command_exec:SELECT,app.members.id=gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_result_prune:SELECT,app.members.name=gym_command_exec:SELECT,app.members.phone=gym_command_exec:SELECT,app.membership_links.admin_id=gym_command_exec:INSERT,app.membership_links.center_id=gym_command_exec:INSERT,app.membership_links.center_member_id=gym_command_exec:INSERT,app.membership_links.linked_at=gym_command_exec:INSERT,app.membership_links.mode=gym_command_exec:INSERT,app.membership_links.previous_snapshot_id=gym_command_exec:INSERT,app.membership_links.request_id=gym_command_exec:INSERT,app.pass_class_types.center_id=gym_command_exec:INSERT,app.pass_class_types.class_type_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_class_types.pass_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_holds.cancelled_at=gym_command_exec:SELECT,app.pass_holds.effective_end=gym_command_exec:SELECT,app.pass_holds.pass_id=gym_command_exec:SELECT,app.pass_holds.starts_on=gym_command_exec:SELECT,app.pass_ledger.actor_kind=gym_command_exec:INSERT,app.pass_ledger.admin_id=gym_command_exec:INSERT,app.pass_ledger.booking_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.cancels_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.center_id=gym_command_exec:INSERT,app.pass_ledger.created_at=gym_command_exec:SELECT,app.pass_ledger.entry_no=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.hold_days_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.hold_id=gym_command_exec:INSERT,app.pass_ledger.holds_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.id=gym_command_exec:SELECT,app.pass_ledger.kind=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.new_end=gym_command_exec:INSERT,app.pass_ledger.note=gym_command_exec:INSERT,app.pass_ledger.old_end=gym_command_exec:INSERT,app.pass_ledger.pass_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.reason_code=gym_command_exec:INSERT,app.pass_ledger.total_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.uses_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.cancel_limit=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.cancels_left=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.passes.center_id=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.center_member_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.created_at=gym_command_exec:SELECT,app.passes.ends_on=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.exhausted_on=gym_command_accept:SELECT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.passes.hold_count_limit=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.hold_days_left=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.hold_days_limit=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.holds_left=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.id=gym_command_exec:SELECT,app.passes.issued_by=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.kind=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.limit_count=gym_command_exec:SELECT,app.passes.limit_unit=gym_command_exec:SELECT,app.passes.name=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.remaining_uses=gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE,app.passes.revoked_at=gym_command_exec:SELECT,app.passes.starts_on=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.total_uses=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.updated_at=gym_command_exec:SELECT,app.terms.effective_at=gym_command_exec:SELECT,app.terms.id=gym_command_exec:SELECT,app.terms.kind=gym_command_exec:SELECT,private.auth_session_mirror.session_id=gym_result_prune:SELECT,private.auth_session_mirror.user_id=gym_result_prune:SELECT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type) as x
    from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
   where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r'
     and not (c.oid::regclass::text = any (:'NEWTABLES'::text[])) and t.attacl is not null
     and pg_get_userbyid(a.grantee) = any (:'NEWROLES'::text[])
   group by c.oid, t.attname) s \gset
\warn ROWS|:n
\warn CHECK|C07|postgres|작업 7 이 만들거나 본문·EXECUTE 를 바꾼 함수(서명=소유자/DEFINER/휘발성/소유자 외 EXECUTE 대상/설정)|ALLOW:api.process_command(uuid)=gym_deploy/false/v/authenticated/search_path="";core.cmd_expire_waits(uuid,uuid,text,uuid,timestamp with time zone,jsonb)=gym_deploy/false/v/gym_command_exec/search_path="";core.cmd_expire_waits_input(jsonb)=gym_deploy/false/i/-/search_path="";private.accept(timestamp with time zone,text,uuid,uuid,text,uuid,uuid,uuid,timestamp with time zone,jsonb)=gym_deploy/false/v/gym_command_accept/search_path="";private.command_actor_now(text,uuid,uuid,uuid)=gym_command_exec/false/s/-/search_path="";private.command_function_ok(regprocedure,text)=gym_deploy/false/s/gym_command_exec/search_path="";private.command_halt(text,bigint)=gym_command_exec/true/v/gym_command_accept/search_path="";private.command_hash(uuid,jsonb)=gym_command_exec/false/s/-/search_path="";private.command_lookup(text,uuid,uuid,text,uuid,jsonb)=gym_command_exec/true/s/gym_member_read/search_path="";private.command_normalize(text,jsonb)=gym_command_exec/true/s/gym_command_accept/search_path="";private.command_operations_check()=gym_deploy/false/v/-/search_path="";private.command_prunable(text,uuid,text,uuid,boolean)=gym_command_exec/true/v/gym_result_prune/search_path="";private.command_spec(text)=gym_command_exec/true/s/gym_command_accept+gym_member_read/search_path="";private.command_status()=gym_command_exec/true/s/gym_op_commands/search_path="";private.drain_commands(integer,integer)=gym_deploy/false/v/gym_op_drain/-;private.drain_next()=gym_command_exec/true/v/gym_op_drain/search_path="";private.execute_command(uuid,text)=gym_command_exec/false/v/-/search_path=""+lock_timeout=2s;private.expire_waits(uuid)=gym_command_accept/true/v/gym_op_center_jobs/search_path="";private.expire_waits_centers()=gym_command_accept/true/s/gym_op_center_jobs/search_path="";private.get_command_result_from_session(text,uuid,uuid,jsonb)=gym_member_read/true/s/authenticated/search_path="";private.halt_commands(text,bigint)=gym_command_exec/true/v/gym_op_commands/search_path="";private.process_command_from_session(uuid)=gym_command_exec/true/v/authenticated/search_path="";private.prune_command_results(integer)=gym_result_prune/true/v/gym_op_prune_results/search_path="";private.resume_commands(text)=gym_command_exec/true/v/gym_op_commands/search_path="";private.submit_command_from_session(text,uuid,uuid,jsonb)=gym_command_accept/true/v/authenticated/search_path="";private.watch_clock()=gym_command_exec/true/v/gym_op_drain/search_path=""
select string_agg(f, ';' order by f collate "C") as n from (
  select p.oid::regprocedure::text || '=' || pg_get_userbyid(p.proowner) || '/' || p.prosecdef || '/' || p.provolatile::text || '/' ||
         coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee) collate "C")
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '-') || '/' ||
         coalesce(array_to_string(p.proconfig, '+'), '-') as f
    from pg_proc p
   where (p.pronamespace in ('api'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
          and p.proname in ('accept', 'submit_command_from_session', 'expire_waits', 'expire_waits_centers', 'command_function_ok',
                            'command_operations_check', 'command_halt', 'command_spec', 'command_normalize', 'command_actor_now',
                            'command_hash', 'execute_command', 'process_command_from_session', 'process_command', 'command_lookup',
                            'watch_clock', 'drain_next', 'drain_commands', 'halt_commands', 'resume_commands', 'command_status',
                            'command_prunable', 'prune_command_results', 'cmd_expire_waits', 'cmd_expire_waits_input', 'get_command_result_from_session'))) s \gset
\warn ROWS|:n
\warn CHECK|C08|postgres|우리 스키마 함수 중 PUBLIC EXECUTE 수|ALLOW:0
select count(*) as n from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and a.grantee = 0 and a.privilege_type = 'EXECUTE' \gset
\warn ROWS|:n
\warn CHECK|C09|postgres|우리 스키마 함수 중 search_path='' 고정이 없는 것(COMMIT 하는 S1 절차 하나: CREATE PROCEDURE 제약, 이름·연산자 한정)|ALLOW:private.drain_commands(integer,integer):p:false
select string_agg(p.oid::regprocedure::text || ':' || p.prokind::text || ':' || p.prosecdef, ',' order by p.oid::regprocedure::text) as n from pg_proc p
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and not coalesce(p.proconfig @> array['search_path=""'], false) \gset
\warn ROWS|:n
\warn CHECK|C10|postgres|작업 7 정책 전체(표:정책:명령:대상:USING:WITH CHECK, 작은따옴표는 큰따옴표로)|ALLOW:app.booking_events:booking_event:a:gym_command_exec:-:((admin_id IS NULL) AND (((actor_kind = "member"::text) AND (event_kind = ANY (ARRAY["create"::text, "cancel"::text]))) OR ((actor_kind = "system"::text) AND (event_kind = "promote"::text))) AND (EXISTS ( SELECT FROM app.bookings b WHERE ((b.id = booking_events.booking_id) AND (b.status = booking_events.to_status)))));app.booking_events:booking_events_exec_insert:a:gym_command_exec:-:((actor_kind = "system"::text) AND (event_kind = "expire"::text) AND (admin_id IS NULL));app.booking_events:booking_events_exec_select:r:gym_command_exec:(EXISTS ( SELECT 1 FROM app.bookings b WHERE (b.id = booking_events.booking_id))):-;app.bookings:accept_booking:r:gym_command_accept:(EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, bookings.center_id) a(code, member_id, admin_id, center_member_id) WHERE ((a.code IS NULL) AND (a.center_member_id = bookings.center_member_id)))):-;app.bookings:booking_lock:w:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = bookings.center_id) AND ((q.operation = ANY (ARRAY["book_class"::text, "cancel_booking"::text])) OR ((q.operation = "cancel_wait"::text) AND (bookings.id = ((q.arguments ->> "booking_id"::text))::uuid)))))):(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = bookings.center_id) AND (((q.operation = "cancel_booking"::text) AND (((bookings.status = "confirmed"::text) AND (bookings.confirmed_via = "automatic"::text)) OR ((bookings.status = "expired"::text) AND (bookings.close_reason = "ineligible"::text)))) OR ((q.operation = ANY (ARRAY["cancel_booking"::text, "cancel_wait"::text])) AND (bookings.id = ((q.arguments ->> "booking_id"::text))::uuid) AND (bookings.status = "cancelled"::text) AND (bookings.close_reason = "member_cancel"::text))))));app.bookings:booking_new:a:gym_command_exec:-:(EXISTS ( SELECT FROM (private.pending_commands q JOIN app.center_members m ON (((m.center_id = q.center_id) AND (m.member_id = q.actor_id)))) WHERE ((q.center_id = bookings.center_id) AND (m.id = bookings.center_member_id) AND (m.status = "active"::text) AND (((q.arguments ->> "class_id"::text))::uuid = bookings.class_id) AND (((q.arguments ->> "pass_id"::text))::uuid = bookings.pass_id) AND (((q.operation = "book_class"::text) AND (bookings.status = "confirmed"::text) AND (bookings.confirmed_via = "member"::text)) OR ((q.operation = "join_waitlist"::text) AND (bookings.status = "waiting"::text))))));app.bookings:booking_scope:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = bookings.center_id) AND (q.operation = ANY (ARRAY["book_class"::text, "join_waitlist"::text, "cancel_booking"::text, "cancel_wait"::text]))))):-;app.bookings:bookings_accept_select:r:gym_command_accept:(status = "waiting"::text):-;app.bookings:bookings_exec_select:r:gym_command_exec:((status = ANY (ARRAY["waiting"::text, "expired"::text])) AND (EXISTS ( SELECT 1 FROM private.pending_commands q WHERE (q.center_id = bookings.center_id)))):-;app.bookings:bookings_exec_update:w:gym_command_exec:(status = ANY (ARRAY["waiting"::text, "expired"::text])):((status = "expired"::text) AND (close_reason = "deadline"::text));app.bookings:exhaustion_booking:r:gym_command_exec:((status = "confirmed"::text) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = bookings.pass_id) AND (p.center_id = bookings.center_id))))):-;app.center_consents:consent_apply:a:gym_command_exec:-:(EXISTS ( SELECT FROM app.join_requests j WHERE ((j.id = center_consents.request_id) AND (j.center_id = center_consents.center_id) AND (j.member_id = center_consents.subject_id) AND (j.status = "pending"::text))));app.center_consents:consent_read:r:gym_command_exec:(EXISTS ( SELECT FROM app.join_requests j WHERE ((j.id = center_consents.request_id) AND (j.center_id = center_consents.center_id) AND (j.member_id = center_consents.subject_id) AND (j.status = "pending"::text)))):-;app.center_members:center_members_exec_select:r:gym_command_exec:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE (q.center_id = center_members.center_id))):-;app.center_members:link_back:w:gym_command_exec:(status = ANY (ARRAY["disconnected"::text, "withdrawn"::text])):(status = "active"::text);app.center_members:link_new:a:gym_command_exec:-:(status = "active"::text);app.centers:centers_accept_select:r:gym_command_accept:(EXISTS ( SELECT 1 FROM private.request_actor() a(user_id, session_id) WHERE ((a.user_id IS NOT NULL) AND (a.session_id IS NOT NULL)))):-;app.centers:centers_exec_lock:w:gym_command_exec:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE (q.center_id = centers.id))):false;app.centers:centers_exec_select:r:gym_command_exec:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE (q.center_id = centers.id))):-;app.class_types:issue_kind:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = class_types.center_id) AND (q.operation = "issue_pass"::text)))):-;app.classes:accept_lesson:r:gym_command_accept:(EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, classes.center_id) a(code, member_id, admin_id, center_member_id) WHERE (a.code IS NULL))):-;app.classes:classes_accept_select:r:gym_command_accept:(cancel_closes_at <= clock_timestamp()):-;app.classes:classes_exec_select:r:gym_command_exec:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE (q.center_id = classes.center_id))):-;app.command_results:command_results_exec_insert:a:gym_command_exec:-:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE ((q.actor_kind = ANY (ARRAY["member"::text, "admin"::text])) AND (q.operation <> "request_withdrawal"::text) AND ((q.actor_kind = command_results.actor_kind) AND (q.actor_id = command_results.actor_id) AND (q.operation = command_results.operation) AND (q.request_id = command_results.request_id)))));app.command_results:command_results_exec_select:r:gym_command_exec:((actor_kind = ANY (ARRAY["member"::text, "admin"::text])) AND (operation <> ALL (ARRAY["register_device"::text, "remove_device"::text, "update_profile"::text, "complete_signup"::text]))):-;app.command_results:command_results_prune_delete:d:gym_result_prune:(created_at < (clock_timestamp() - "30 days"::interval)):-;app.command_results:command_results_prune_select:r:gym_result_prune:(created_at < (clock_timestamp() - "30 days"::interval)):-;app.join_requests:join_apply:a:gym_command_exec:-:((status = "pending"::text) AND (EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.operation = "request_join"::text) AND (q.center_id = join_requests.center_id) AND (q.actor_id = join_requests.member_id)))));app.join_requests:join_decide:w:gym_command_exec:((status = "pending"::text) OR ((status = "rejected"::text) AND (rejection_card_ended_at IS NULL))):(((status = "approved"::text) AND (admin_id IS NOT NULL) AND (resolved_at IS NOT NULL)) OR ((status = "rejected"::text) AND (rejection_card_ended_at IS NOT NULL)));app.join_requests:join_exec_read:r:gym_command_exec:((member_id IS NOT NULL) AND (EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = join_requests.center_id) AND (((q.operation = "request_join"::text) AND (q.actor_id = join_requests.member_id)) OR ((q.operation = "approve_join"::text) AND ((q.arguments ->> "join_request_id"::text) = (join_requests.id)::text))))))):-;app.member_snapshots:snapshots_exec:r:gym_command_exec:(EXISTS ( SELECT FROM app.center_members m WHERE ((m.center_id = member_snapshots.center_id) AND (m.id = member_snapshots.center_member_id) AND (m.status = ANY (ARRAY["disconnected"::text, "withdrawn"::text]))))):-;app.members:applicant_lock:w:gym_command_exec:(EXISTS ( SELECT FROM (private.pending_commands q JOIN app.join_requests j ON (((j.center_id = q.center_id) AND (j.id = ((q.arguments ->> "join_request_id"::text))::uuid)))) WHERE ((q.operation = "approve_join"::text) AND (j.status = "pending"::text) AND (j.member_id = members.id)))):false;app.members:applicant_read:r:gym_command_exec:(EXISTS ( SELECT FROM (private.pending_commands q JOIN app.join_requests j ON (((j.center_id = q.center_id) AND (j.id = ((q.arguments ->> "join_request_id"::text))::uuid)))) WHERE ((q.operation = "approve_join"::text) AND (j.status = "pending"::text) AND (j.member_id = members.id)))):-;app.members:members_exec_lock:w:gym_command_exec:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE ((q.actor_kind = "member"::text) AND (q.actor_id = members.id)))):false;app.members:members_exec_select:r:gym_command_exec:(EXISTS ( SELECT 1 FROM private.pending_commands q WHERE ((q.actor_kind = "member"::text) AND (q.actor_id = members.id)))):-;app.members:members_prune_select:r:gym_result_prune:(EXISTS ( SELECT 1 FROM app.command_results r WHERE ((r.actor_kind = "member"::text) AND (r.actor_id = members.id) AND (r.operation = "register_device"::text)))):-;app.membership_links:link_record:a:gym_command_exec:-:(EXISTS ( SELECT FROM (app.join_requests j JOIN app.center_members m ON (((m.center_id = j.center_id) AND (m.member_id = j.member_id) AND (m.status = "active"::text)))) WHERE ((j.center_id = membership_links.center_id) AND (j.id = membership_links.request_id) AND (j.status = "approved"::text) AND (j.admin_id = membership_links.admin_id) AND (m.id = membership_links.center_member_id))));app.pass_class_types:booking_types:r:gym_command_exec:(EXISTS ( SELECT FROM app.passes WHERE (passes.id = pass_class_types.pass_id))):-;app.pass_class_types:issue_types:a:gym_command_exec:-:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_class_types.pass_id) AND (p.center_id = pass_class_types.center_id))));app.pass_holds:booking_holds:r:gym_command_exec:(EXISTS ( SELECT FROM app.passes WHERE (passes.id = pass_holds.pass_id))):-;app.pass_ledger:booking_entry:a:gym_command_exec:-:((admin_id IS NULL) AND (EXISTS ( SELECT FROM app.bookings b WHERE ((b.id = pass_ledger.booking_id) AND (b.pass_id = pass_ledger.pass_id) AND (((pass_ledger.kind = "debit"::text) AND (b.status = "confirmed"::text) AND (((pass_ledger.actor_kind = "system"::text) AND (b.confirmed_via = "automatic"::text)) OR ((pass_ledger.actor_kind = "member"::text) AND (b.confirmed_via = "member"::text)))) OR ((pass_ledger.kind = ANY (ARRAY["refund"::text, "cancel_use"::text])) AND (pass_ledger.actor_kind = "member"::text) AND (b.status = "cancelled"::text) AND (b.close_reason = "member_cancel"::text)))))));app.pass_ledger:issue_entries:r:gym_command_exec:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_ledger.pass_id) AND (p.center_id = pass_ledger.center_id)))):-;app.pass_ledger:issue_entry:a:gym_command_exec:-:((kind = "issue"::text) AND (actor_kind = "admin"::text) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_ledger.pass_id) AND (p.center_id = pass_ledger.center_id) AND (p.issued_by = pass_ledger.admin_id)))));app.passes:accept_zero:r:gym_command_accept:((remaining_uses = 0) AND (exhausted_on IS NULL)):-;app.passes:booking_balance:w:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (((q.operation = "refresh_exhausted_passes"::text) AND (passes.remaining_uses = 0)) OR (q.operation = "cancel_booking"::text) OR ((q.operation = "book_class"::text) AND (passes.id = ((q.arguments ->> "pass_id"::text))::uuid)))))):-;app.passes:booking_pass:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (((q.operation = "refresh_exhausted_passes"::text) AND (passes.remaining_uses = 0)) OR ((q.operation = ANY (ARRAY["book_class"::text, "join_waitlist"::text, "cancel_booking"::text])) AND ((passes.id = ((q.arguments ->> "pass_id"::text))::uuid) OR (q.operation = "cancel_booking"::text))))))):-;app.passes:issue_exhaust:w:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (q.operation = "issue_pass"::text) AND (q.actor_id = passes.issued_by) AND (passes.center_member_id = ((q.arguments ->> "center_member_id"::text))::uuid)))):-;app.passes:issue_insert:a:gym_command_exec:-:(EXISTS ( SELECT FROM (private.pending_commands q JOIN app.center_members m ON ((m.center_id = q.center_id))) WHERE ((q.center_id = passes.center_id) AND (q.operation = "issue_pass"::text) AND (q.actor_id = passes.issued_by) AND (m.id = passes.center_member_id) AND (m.status = "active"::text) AND (m.id = ((q.arguments ->> "center_member_id"::text))::uuid))));app.passes:issue_read:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (q.operation = "issue_pass"::text) AND (q.actor_id = passes.issued_by) AND (passes.center_member_id = ((q.arguments ->> "center_member_id"::text))::uuid)))):-;app.terms:join_terms:r:gym_command_exec:(kind = "center_share"::text):-;private.auth_session_mirror:session_mirror_prune_select:r:gym_result_prune:(EXISTS ( SELECT 1 FROM app.command_results r WHERE (((r.operation = "remove_device"::text) AND (r.result_ref = auth_session_mirror.session_id)) OR ((r.operation = "register_device"::text) AND (EXISTS ( SELECT 1 FROM app.members m WHERE ((m.id = r.actor_id) AND (m.auth_user_id = auth_session_mirror.user_id)))))))):-;private.command_center_state:command_center_state_accept_select:r:gym_command_accept:(CURRENT_USER = "gym_command_accept"::name):-;private.command_center_state:command_center_state_exec_insert:a:gym_command_exec:-:((CURRENT_USER = "gym_command_exec"::name) AND (last_received_at <= clock_timestamp()));private.command_center_state:command_center_state_exec_select:r:gym_command_exec:(CURRENT_USER = "gym_command_exec"::name):-;private.command_center_state:command_center_state_exec_update:w:gym_command_exec:(CURRENT_USER = "gym_command_exec"::name):((CURRENT_USER = "gym_command_exec"::name) AND (last_received_at <= clock_timestamp()));private.command_control:command_control_accept_select:r:gym_command_accept:(id = 1):-;private.command_control:command_control_exec_select:r:gym_command_exec:(id = 1):-;private.command_control:command_control_exec_update:w:gym_command_exec:(id = 1):(id = 1);private.command_operations:command_operations_deploy_delete:d:gym_deploy:(CURRENT_USER = "gym_deploy"::name):-;private.command_operations:command_operations_deploy_insert:a:gym_deploy:-:((CURRENT_USER = "gym_deploy"::name) AND private.command_function_ok(normalizer, "normalizer"::text) AND private.command_function_ok(handler, "handler"::text));private.command_operations:command_operations_exec_select:r:gym_command_exec:(CURRENT_USER = "gym_command_exec"::name):-;private.pending_commands:accept_refresh:a:gym_command_accept:-:((operation = "refresh_exhausted_passes"::text) AND (actor_kind = "system"::text) AND (arguments = "{}"::jsonb) AND (actor_id IS NULL) AND (auth_user_id IS NULL) AND (session_id IS NULL));private.pending_commands:pending_commands_accept_insert:a:gym_command_accept:-: CASE WHEN (actor_kind = "system"::text) THEN ((operation = "expire_waits"::text) AND (arguments = "{}"::jsonb) AND (actor_id IS NULL) AND (auth_user_id IS NULL) AND (session_id IS NULL)) ELSE (EXISTS ( SELECT 1 FROM private.request_actor() ra(user_id, session_id), private.command_spec(pending_commands.operation) spec(actor_kind, required_role, result_key) WHERE ((ra.user_id = pending_commands.auth_user_id) AND (ra.session_id = pending_commands.session_id) AND (spec.actor_kind = pending_commands.actor_kind) AND CASE spec.required_role WHEN "member"::text THEN (EXISTS ( SELECT 1 FROM private.check_actor(ra.user_id, ra.session_id, "member"::text) a(code, member_id) WHERE ((a.code IS NULL) AND (a.member_id = pending_commands.actor_id)))) WHEN "registered"::text THEN (EXISTS ( SELECT 1 FROM private.check_actor(ra.user_id, ra.session_id, "registered"::text, pending_commands.center_id) a(code, member_id, admin_id, center_member_id) WHERE ((a.code IS NULL) AND (a.member_id = pending_commands.actor_id)))) WHEN "admin"::text THEN (EXISTS ( SELECT 1 FROM private.check_actor(ra.user_id, ra.session_id, "admin"::text, pending_commands.center_id) a(code, member_id, admin_id, center_member_id) WHERE ((a.code IS NULL) AND (a.admin_id = pending_commands.actor_id)))) ELSE false END))) END;private.pending_commands:pending_commands_exec_delete:d:gym_command_exec:((CURRENT_USER = "gym_command_exec"::name) AND (operation <> "request_withdrawal"::text)):-;private.pending_commands:pending_commands_exec_lock:w:gym_command_exec:(CURRENT_USER = "gym_command_exec"::name):false;private.pending_commands:pending_commands_exec_select:r:gym_command_exec:(CURRENT_USER = "gym_command_exec"::name):-
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
                  (select string_agg(pg_get_userbyid(r), '+' order by pg_get_userbyid(r) collate "C") from unnest(p.polroles) r) || ':' ||
                  translate(regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), '\s+', ' ', 'g'), '''', '"'),
                  ';' order by c.relnamespace::regnamespace::text collate "C", c.relname collate "C", p.polname collate "C") as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where c.oid::regclass::text = any (:'NEWTABLES'::text[])
    or p.polroles && (select array_agg(oid) from pg_roles where rolname = any (:'NEWROLES'::text[])) \gset
\warn ROWS|:n
\warn CHECK|C11|postgres|새 표 제약(표:이름:종류, FK 는 >참조 표/삭제 동작). 26 은 센터 FK 없음(04:28 사본), 센터 상태 표는 센터 FK|ALLOW:private.command_center_state:command_center_state_center_id_fkey:f>app.centers/r,private.command_center_state:command_center_state_pkey:p,private.command_control:command_control_halt_check:c,private.command_control:command_control_hwm_pair:c,private.command_control:command_control_pkey:p,private.command_control:command_control_seq_check:c,private.command_control:command_control_single:c,private.command_operations:command_operations_actor_check:c,private.command_operations:command_operations_operation_check:c,private.command_operations:command_operations_pkey:p,private.command_operations:command_operations_required:c,private.command_operations:command_operations_result_key_check:c,private.pending_commands:pending_commands_accept_seq_check:c,private.pending_commands:pending_commands_accept_seq_key:u,private.pending_commands:pending_commands_actor_check:c,private.pending_commands:pending_commands_actor_kind_check:c,private.pending_commands:pending_commands_arguments_object:c,private.pending_commands:pending_commands_arrival_vxid_not_blank:c,private.pending_commands:pending_commands_observed_vxids_check:c,private.pending_commands:pending_commands_operation_not_blank:c,private.pending_commands:pending_commands_pkey:p,private.pending_commands:pending_commands_vxid_format:c,private.pending_commands:pending_commands_withdrawal_check:c
select string_agg(conrelid::regclass::text || ':' || conname || ':' || contype::text ||
                  case when contype = 'f' then '>' || confrelid::regclass::text || '/' || confdeltype::text else '' end,
                  ',' order by conrelid::regclass::text collate "C", conname collate "C") as n
  from pg_constraint where conrelid::regclass::text = any (:'NEWTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C12|postgres|새 색인(제약 밖)과 25 created_at 색인(이름:정의 요지, 작은따옴표는 큰따옴표로)|ALLOW:app.command_results_created_at_idx:(created_at);private.pending_commands_center_order_idx:(center_id, received_at, arrival_vxid COLLATE "C");private.pending_commands_key_order_idx:(actor_kind, actor_id, operation, request_id, received_at, arrival_vxid COLLATE "C");private.pending_commands_order_idx:(received_at, arrival_vxid COLLATE "C")
select string_agg(i.indexrelid::regclass::text || ':' || translate(regexp_replace(pg_get_indexdef(i.indexrelid), '^.* USING btree ', ''), '''', '"'), ';'
                  order by i.indexrelid::regclass::text collate "C") as n
  from pg_index i where (i.indrelid::regclass::text = any (:'NEWTABLES'::text[]) or i.indexrelid = 'app.command_results_created_at_idx'::regclass)
   and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid) \gset
\warn ROWS|:n
\warn CHECK|C13|postgres|새 표 트리거(공통 시각은 변경형 셋, 등록부 검사)·updated_at 없는 새 표(추가형 26)|ALLOW:private.command_center_state.command_center_state_set_row_timestamps,private.command_control.command_control_set_row_timestamps,private.command_operations.command_operations_check,private.command_operations.command_operations_set_row_timestamps|private.pending_commands
select (select string_agg(tgrelid::regclass::text || '.' || tgname, ',' order by tgrelid::regclass::text collate "C", tgname collate "C")
          from pg_trigger where not tgisinternal and tgrelid::regclass::text = any (:'NEWTABLES'::text[])) || '|' ||
       (select string_agg(c.oid::regclass::text, ',' order by c.oid::regclass::text collate "C") from pg_class c
         where c.oid::regclass::text = any (:'NEWTABLES'::text[])
           and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'updated_at' and not a.attisdropped)) as n \gset
\warn ROWS|:n
\warn CHECK|C14|postgres|전역 PUBLIC EXECUTE 회수 기본값을 가진 gym 역할 수(작업 9 역할 포함 30개)|ALLOW:30
select count(*) as n from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) like 'gym\_%' and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
   and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0) \gset
\warn ROWS|:n
\warn CHECK|C15|postgres|노출 경로: anon·authenticated·service_role 의 새 표 네 동작 권한 수, 새 함수 중 anon·service_role EXECUTE 수, authenticated EXECUTE 목록|ALLOW:0|0|api.process_command(uuid),private.process_command_from_session(uuid),private.submit_command_from_session(text,uuid,uuid,jsonb)
select (select count(*) from unnest(:'NEWTABLES'::text[]) t, unnest(array['anon', 'authenticated', 'service_role']) r,
               unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op where has_table_privilege(r, t, op)) || '|' ||
       (select count(*) from pg_proc p, unnest(array['anon', 'service_role']) r
         where p.pronamespace in ('api'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
           and p.proname in ('accept', 'submit_command_from_session', 'expire_waits', 'expire_waits_centers', 'execute_command', 'drain_next',
                             'drain_commands', 'watch_clock', 'resume_commands', 'halt_commands', 'command_status', 'command_prunable', 'prune_command_results',
                             'process_command_from_session', 'process_command', 'command_lookup', 'command_spec', 'command_normalize')
           and has_function_privilege(r, p.oid, 'EXECUTE')) || '|' ||
       (select string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text) from pg_proc p
         where p.pronamespace in ('api'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
           and p.proname in ('accept', 'submit_command_from_session', 'expire_waits', 'expire_waits_centers', 'execute_command', 'drain_next',
                             'drain_commands', 'watch_clock', 'resume_commands', 'halt_commands', 'command_status', 'command_prunable', 'prune_command_results',
                             'process_command_from_session', 'process_command', 'command_lookup', 'command_spec', 'command_normalize',
                             'command_halt', 'command_actor_now', 'command_hash', 'command_function_ok', 'cmd_expire_waits', 'cmd_expire_waits_input')
           and has_function_privilege('authenticated', p.oid, 'EXECUTE')) as n \gset
\warn ROWS|:n
\warn CHECK|C16|postgres|등록부 행(동작:주체:판정:정규화:업무:결과 키)|ALLOW:approve_join:admin:admin:core.approve_join_input(jsonb):core.approve_join(uuid,uuid,text,uuid,timestamp with time zone,jsonb):join_request_id,book_class:member:registered:core.booking_input(jsonb):core.booking_command(uuid,uuid,text,uuid,timestamp with time zone,jsonb):booking_id,cancel_booking:member:registered:core.cancel_input(jsonb):core.booking_command(uuid,uuid,text,uuid,timestamp with time zone,jsonb):booking_id,cancel_wait:member:registered:core.cancel_input(jsonb):core.booking_command(uuid,uuid,text,uuid,timestamp with time zone,jsonb):booking_id,expire_waits:system:-:core.cmd_expire_waits_input(jsonb):core.cmd_expire_waits(uuid,uuid,text,uuid,timestamp with time zone,jsonb):-,issue_pass:admin:admin:core.issue_pass_input(jsonb):core.issue_pass(uuid,uuid,text,uuid,timestamp with time zone,jsonb):pass_id,join_waitlist:member:registered:core.booking_input(jsonb):core.booking_command(uuid,uuid,text,uuid,timestamp with time zone,jsonb):booking_id,refresh_exhausted_passes:system:-:core.cmd_expire_waits_input(jsonb):core.refresh_exhausted_passes(uuid,uuid,text,uuid,timestamp with time zone,jsonb):-,request_join:member:member:core.request_join_input(jsonb):core.request_join(uuid,uuid,text,uuid,timestamp with time zone,jsonb):join_request_id
select string_agg(operation || ':' || actor_kind || ':' || coalesce(required_role, '-') || ':' || normalizer::text || ':' || handler::text || ':' || coalesce(result_key, '-'), ',' order by operation) as n
  from private.command_operations \gset
\warn ROWS|:n
\warn CHECK|C17|postgres|통제 행(멈춤 아님·epoch = 지금 postmaster 시작 시각·격리 경계 없음)|ALLOW:false|true|-
select halted || '|' || (epoch = pg_postmaster_start_time()) || '|' || coalesce(suspect_after_seq::text, '-') as n from private.command_control \gset
\warn ROWS|:n
\warn CHECK|C18|postgres|우리 스키마 CREATE 보유(소유자 외 0, 임시 CREATE 회수)|ALLOW:api=-,app=-,core=-,private=-
select string_agg(nspname || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee), '+') from aclexplode(nspacl) a
                    where a.privilege_type = 'CREATE' and a.grantee <> nspowner), '-'), ',' order by nspname) as n
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') \gset
\warn ROWS|:n
\warn CHECK|C19|postgres|api 스키마 함수 목록(작업 7 은 process_command 하나 추가)|ALLOW:approve_join,book_class,cancel_booking,cancel_wait,complete_signup,get_approved_link,get_center_member,get_class_options,get_command_result,get_pass_history,is_registered,issue_pass,join_waitlist,list_classes,list_join_requests,list_link_candidates,list_my_bookings,list_my_centers,list_notifications,list_passes,process_command,register_device,request_join,search_centers,signup_status,update_profile
select string_agg(proname, ',' order by proname) as n from pg_proc where pronamespace = 'api'::regnamespace \gset
\warn ROWS|:n
\warn CHECK|C20|postgres|동적 SQL 이 있는 우리 함수와 그 문장 틀(등록 OID 의 regproc 만 끼우고 값은 매개변수)|ALLOW:private.command_normalize=select %s($1)|v_fn::oid::regproc;private.execute_command=select %s($1, $2, $3, $4, $5, $6)|v_spec.handler::oid::regproc
select string_agg(p.oid::regproc::text || '=' || (regexp_match(p.prosrc, 'format\(''([^'']*)'', ([^)]*\)?[^)]*)\)'))[1] || '|' ||
                  (regexp_match(p.prosrc, 'format\(''[^'']*'', ([a-z_.]+::oid::regproc)\)'))[1], ';' order by p.oid::regproc::text) as n
  from pg_proc p where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and p.prosrc ~* '\mexecute\M\s+pg_catalog\.format' \gset
\warn ROWS|:n
\warn CHECK|C21|postgres|센터 단일 FK 전수(04:28, 26 제외): center_id 열이 있는 우리 표 중 centers(id) 단일 FK(RESTRICT)가 없는 표|ALLOW:-
select coalesce(string_agg(c.oid::regclass::text, ',' order by c.oid::regclass::text), '-') as n
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'center_id' and not a.attisdropped
 where c.relnamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace) and c.relkind in ('r', 'p')
   and c.oid <> 'private.pending_commands'::regclass
   and not exists (select 1 from pg_constraint k where k.conrelid = c.oid and k.contype = 'f' and k.confrelid = 'app.centers'::regclass
                    and k.conkey = array[a.attnum] and k.confdeltype = 'r') \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|P|여러 역할|역할별 거절(데이터 없음)
-- =====================================================================================
\warn CHECK|P01|anon|X7 api.process_command 실행 권한 없음|DENY:42501:permission denied for function process_command
\set ON_ERROR_STOP 1
grant gym_command_accept, gym_command_exec, gym_deploy, gym_member_read, gym_op_admin, gym_op_center, gym_op_center_jobs, gym_op_commands, gym_op_drain, gym_op_prune_results, gym_result_prune, gym_signup to postgres with inherit false, set true;
\set ON_ERROR_ROLLBACK on
\set ON_ERROR_STOP 0
set local role gym_deploy;
alter sequence private.command_accept_seq restart with 1;
reset role;
set role anon;
select api.process_command('00000000-0000-4000-8000-000000000000');
reset role;
\warn CHECK|P02|authenticated|26 직접 읽기|DENY:42501:permission denied for table pending_commands
set role authenticated;
select count(*) from private.pending_commands;
reset role;
\warn CHECK|P03|authenticated|등록부 직접 쓰기|DENY:42501:permission denied for table command_operations
set role authenticated;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_x', 'system', null, 0::oid, 0::oid);
reset role;
\warn CHECK|P04|authenticated|S1 drain_next 실행 권한 없음|DENY:42501:permission denied for function drain_next
set role authenticated;
select private.drain_next();
reset role;
\warn CHECK|P05|authenticated|S2 expire_waits 실행 권한 없음|DENY:42501:permission denied for function expire_waits
set role authenticated;
select private.expire_waits(:'C1');
reset role;
\warn CHECK|P06|authenticated|운영자 재개 실행 권한 없음|DENY:42501:permission denied for function resume_commands
set role authenticated;
select private.resume_commands(null);
reset role;
\warn CHECK|P07|authenticated|상속 접수 함수 private.accept 직접 실행(시각 주입 경로 없음)|DENY:42501:permission denied for function accept
set role authenticated;
select private.accept(now(), 'gtj7_member', gen_random_uuid(), :'C1', 'member', :'N1', :'U1', :'S1', null, '{}'::jsonb);
reset role;
\warn CHECK|P08|authenticated|실행 거래 execute_command 직접 실행|DENY:42501:permission denied for function execute_command
set role authenticated;
select private.execute_command(gen_random_uuid(), 'caller');
reset role;
\warn CHECK|P09|gym_op_drain|S1 실행 역할의 운영자 재개|DENY:42501:permission denied for function resume_commands
set role gym_op_drain;
select private.resume_commands(null);
reset role;
\warn CHECK|P10|gym_op_commands|운영자의 S1 drain_next|DENY:42501:permission denied for function drain_next
set role gym_op_commands;
select private.drain_next();
reset role;
\warn CHECK|P11|gym_op_center_jobs|S2 실행 역할의 접수 진입점(회원 경로)|DENY:42501:permission denied for function submit_command_from_session
set role gym_op_center_jobs;
select private.submit_command_from_session('gtj7_member', gen_random_uuid(), :'C1', '{}'::jsonb);
reset role;
\warn CHECK|P12|gym_op_prune_results|25 정리 실행 역할의 25 직접 삭제|DENY:42501:permission denied for schema app
set role gym_op_prune_results;
delete from app.command_results;
reset role;
\warn CHECK|P13|gym_command_accept|접수 소유자의 26 읽기(검사와 26 추가만: 06:186)|DENY:42501:permission denied for table pending_commands
set role gym_command_accept;
select count(*) from private.pending_commands;
reset role;
\warn CHECK|P14|gym_command_accept|접수 소유자의 실행 거래 함수|DENY:42501:permission denied for function execute_command
set role gym_command_accept;
select private.execute_command(gen_random_uuid(), 'server');
reset role;
\warn CHECK|P15|gym_command_accept|접수 소유자의 등록부 읽기(읽기는 실행 소유자만)|DENY:42501:permission denied for table command_operations
set role gym_command_accept;
select count(*) from private.command_operations;
reset role;
\warn CHECK|P16|gym_member_read|X8 소유자의 등록부 읽기|DENY:42501:permission denied for table command_operations
set role gym_member_read;
select count(*) from private.command_operations;
reset role;
\warn CHECK|P17|gym_command_exec|실행 소유자의 등록부 쓰기|DENY:42501:permission denied for table command_operations
set role gym_command_exec;
update private.command_operations set result_key = 'x';
reset role;
\warn CHECK|P18|gym_command_exec|실행 소유자의 26 추가(접수 권한 없음)|DENY:42501:permission denied for table pending_commands
set role gym_command_exec;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 1, :'C1', 'system', 'expire_waits', gen_random_uuid(), '{}');
reset role;
\warn CHECK|P19|gym_command_exec|실행 소유자의 26 갱신(잠금용 UPDATE 는 WITH CHECK false)|ALLOW:0
set role gym_command_exec;
with u as (update private.pending_commands set id = id where false returning 1) select count(*) as n from u \gset
reset role;
\warn ROWS|:n
\warn CHECK|P20|gym_result_prune|정리 소유자의 26 접근|DENY:42501:permission denied for table pending_commands
set role gym_result_prune;
select count(*) from private.pending_commands;
reset role;

-- =====================================================================================
-- 같은 거래에서 시험 데이터·시험 동작 설치
-- =====================================================================================
\set ON_ERROR_STOP 1
\ir j7-setup.sql
\ir j7-testops.sql

create function pg_temp.gtj7_claims(p_u uuid, p_s uuid) returns void
  language sql as $$
  select pg_catalog.set_config('request.jwt.claims',
    case when p_u is null then ''
         else pg_catalog.json_build_object('role', 'authenticated', 'sub', p_u, 'session_id', p_s, 'aal', 'aal1')::text end, true)
$$;
create function pg_temp.gtj7_submit(p_u uuid, p_s uuid, p_op text, p_r uuid, p_c uuid, p_in jsonb) returns jsonb
  language plpgsql as $f$
declare j jsonb;
begin
  perform pg_temp.gtj7_claims(p_u, p_s);
  set local role authenticated;
  j := private.submit_command_from_session(p_op, p_r, p_c, p_in);
  reset role;
  return j;
end $f$;
create function pg_temp.gtj7_x7(p_u uuid, p_s uuid, p_q uuid) returns jsonb
  language plpgsql as $f$
declare j jsonb;
begin
  perform pg_temp.gtj7_claims(p_u, p_s);
  set local role authenticated;
  j := api.process_command(p_q);
  reset role;
  return j;
end $f$;
create function pg_temp.gtj7_x8(p_u uuid, p_s uuid, p_op text, p_r uuid, p_c uuid, p_in jsonb) returns jsonb
  language plpgsql as $f$
declare j jsonb;
begin
  perform pg_temp.gtj7_claims(p_u, p_s);
  set local role authenticated;
  j := api.get_command_result(p_op, p_r, p_c, p_in);
  reset role;
  return j;
end $f$;
-- 관찰 대상(다른 연결의 짧은 거래)이 끝날 때까지 기다린다(최대 3초). 같은 거래 안 시험이라 접수와 실행 사이 커밋이 없다.
create function pg_temp.gtj7_settle(p_q uuid) returns boolean
  language plpgsql as $f$
declare i integer;
begin
  for i in 1 .. 300 loop
    if not exists (select 1 from private.pending_commands q, pg_catalog.pg_locks l
                    where q.id = p_q and l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted
                      and l.virtualxid = any (q.observed_vxids)) then
      return true;
    end if;
    perform pg_catalog.pg_sleep(0.01);
  end loop;
  return false;
end $f$;
create function pg_temp.gtj7_drain() returns jsonb
  language plpgsql as $f$
declare j jsonb;
begin
  set local role gym_op_drain;
  j := private.drain_next();
  reset role;
  return j;
end $f$;
create function pg_temp.gtj7_q(j jsonb) returns uuid language sql as $$ select (j -> 'data' ->> 'command_id')::uuid $$;
create temp table gtj7_q (k text primary key, q uuid);
create function pg_temp.gtj7_keep(p_k text, j jsonb) returns jsonb language plpgsql as $f$
begin
  insert into gtj7_q values (p_k, pg_temp.gtj7_q(j)) on conflict (k) do update set q = excluded.q;
  return j;
end $f$;
create function pg_temp.q(p_k text) returns uuid language sql as $$ select q from gtj7_q where k = p_k $$;

grant select on gtj7_q to gym_deploy;
\ir j7-guards.sql
\set ON_ERROR_STOP 0
-- =====================================================================================
\warn SECTION|G|gym_deploy 외|등록부 보안(쓰기는 배포 역할만·읽기는 실행 소유자만·남의 함수·임의 함수 불가)
-- =====================================================================================
savepoint g;
\set ON_ERROR_STOP 0
\warn CHECK|G01|gym_deploy|남의 함수(postgres 소유 core 함수, 서명은 맞음) 등록|DENY:22023:정규화 함수
set local role gym_deploy;
grant create, usage on schema core to postgres;
reset role;
create function core.gtj7_foreign(p_input jsonb) returns jsonb language sql immutable set search_path = '' as $$ select p_input $$;
set local role gym_deploy;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_bad1', 'system', null, 'core.gtj7_foreign(jsonb)', 'core.gtj7_handler(uuid,uuid,text,uuid,timestamptz,jsonb)');
rollback to savepoint g;
\warn CHECK|G02|gym_deploy|배포 역할 소유지만 private 스키마 함수(envelope_ok, (jsonb)→jsonb) 등록|DENY:22023:정규화 함수
set local role gym_deploy;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_bad2', 'system', null, 'private.envelope_ok(jsonb)', 'core.gtj7_handler(uuid,uuid,text,uuid,timestamptz,jsonb)');
rollback to savepoint g;
\warn CHECK|G03|gym_deploy|SECURITY DEFINER 업무 함수(배포 역할 소유 core) 등록|DENY:22023:업무 함수
set local role gym_deploy;
create function core.gtj7_definer(a uuid, b uuid, c text, d uuid, e timestamptz, f jsonb) returns jsonb
  language sql volatile security definer set search_path = '' as $$ select '{"code":"OK"}'::jsonb $$;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_bad3', 'system', null, 'core.gtj7_input(jsonb)', 'core.gtj7_definer(uuid,uuid,text,uuid,timestamptz,jsonb)');
rollback to savepoint g;
\warn CHECK|G04|gym_deploy|서명이 다른 업무 함수(core.expire_due_waits) 등록|DENY:22023:업무 함수
set local role gym_deploy;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_bad4', 'system', null, 'core.gtj7_input(jsonb)', 'core.expire_due_waits(uuid,timestamptz,uuid)');
rollback to savepoint g;
\warn CHECK|G05|gym_deploy|search_path 고정이 없는 업무 함수 등록|DENY:22023:업무 함수
set local role gym_deploy;
create function core.gtj7_nopath(a uuid, b uuid, c text, d uuid, e timestamptz, f jsonb) returns jsonb
  language sql volatile security invoker as $$ select '{"code":"OK"}'::jsonb $$;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_bad5', 'system', null, 'core.gtj7_input(jsonb)', 'core.gtj7_nopath(uuid,uuid,text,uuid,timestamptz,jsonb)');
rollback to savepoint g;
\warn CHECK|G06|gym_deploy|문자열로 SQL 을 넣으려는 등록(regprocedure 입력 단계에서 거절)|DENY:22P02:expected a right parenthesis
set local role gym_deploy;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('gtj7_bad6', 'system', null, 'core.gtj7_input(jsonb); drop table app.members', 'core.gtj7_handler(uuid,uuid,text,uuid,timestamptz,jsonb)');
rollback to savepoint g;
\warn CHECK|G07|gym_deploy|동작 이름 형식 위반(대문자·따옴표)|DENY:23514:command_operations_operation_check
set local role gym_deploy;
insert into private.command_operations (operation, actor_kind, required_role, normalizer, handler)
values ('Bad''op', 'system', null, 'core.gtj7_input(jsonb)', 'core.gtj7_handler(uuid,uuid,text,uuid,timestamptz,jsonb)');
rollback to savepoint g;
\warn CHECK|G08|gym_deploy|배포 역할의 UPDATE는 조회 정책이 없어 대상 0건|ALLOW:0
set local role gym_deploy;
with changed as (update private.command_operations set handler = 'core.notify(uuid,uuid,text,uuid,text,uuid,uuid,uuid)' where operation = 'gtj7_member' returning 1) select count(*) as n from changed \gset
\warn ROWS|:n
rollback to savepoint g;
\warn CHECK|G09|gym_command_accept|접수 소유자의 등록부 쓰기|DENY:42501:permission denied for table command_operations
set local role gym_command_accept;
delete from private.command_operations;
rollback to savepoint g;
\warn CHECK|G10|postgres|등록 뒤 업무 함수를 SECURITY DEFINER 로 바꾸면 실행기가 거절(GT500, 효과·결과 0)|DENY:GT500:기준을 벗어남
select pg_temp.gtj7_keep('g10', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RX', :'C1', '{"mode":"ok","tag":"g10"}')) \g /dev/null
set local role gym_deploy;
alter function core.gtj7_handler(uuid, uuid, text, uuid, timestamptz, jsonb) security definer;
reset role;
select pg_temp.gtj7_settle(pg_temp.q('g10')) \g /dev/null
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('g10'));
rollback to savepoint g;
\warn CHECK|G11|postgres|G10 뒤(되돌림): 효과·25·남은 Q|ALLOW:0|0|0
select (select count(*) from gtj7.effects) || '|' || (select count(*) from app.command_results where request_id = :'RX') || '|' ||
       (select count(*) from private.pending_commands) as n \gset
\warn ROWS|:n
\warn CHECK|G12|gym_command_exec|등록부 읽기는 실행 소유자만(행 수)|ALLOW:12
set local role gym_command_exec;
select count(*) as n from private.command_operations \gset
reset role;
\warn ROWS|:n
release savepoint g;

-- =====================================================================================
\warn SECTION|A|authenticated|접수(05:65-68, 07:64): 첫 동작 t·관찰·26 저장, 입력·세션·권한 거절
-- =====================================================================================
\warn CHECK|A01|N1(S1)|회원 접수 gtj7_member(C1) → ACCEPTED(Q)|ALLOW:ACC
select :EA as n from (select pg_temp.gtj7_keep('a01', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R1', :'C1', '{"tag":"a01","mode":"ok"}')) as j) s \gset
\warn ROWS|:n
\warn CHECK|A02|postgres|26 행: 주체·계정·세션·C·동작·R·정규화 인자(키 순서 통일)·epoch = 지금·자기 vxid 형식·순번 양수·재인증 없음|ALLOW:member|true|true|true|true|gtj7_member|true|{"tag": "a01", "mode": "ok"}|true|true|true|-
select q.actor_kind || '|' || (q.actor_id = :'N1') || '|' || (q.auth_user_id = :'U1') || '|' || (q.session_id = :'S1') || '|' || (q.center_id = :'C1')
       || '|' || q.operation || '|' || (q.request_id = :'R1') || '|' || q.arguments::text || '|' || (q.epoch = pg_postmaster_start_time())
       || '|' || (q.arrival_vxid ~ '^[0-9]+/[0-9]+$') || '|' || (q.accept_seq > 0) || '|' || coalesce(q.reauthenticated_at::text, '-') as n
  from private.pending_commands q where q.id = pg_temp.q('a01') \gset
\warn ROWS|:n
\warn CHECK|A03|postgres|t 는 DB 진입 첫 시각(이 거래의 26 추가 시각보다 앞서고 거래 시작 now() 이후)|ALLOW:true|true
select (q.received_at >= now()) || '|' || (q.received_at <= q.created_at) as n from private.pending_commands q where q.id = pg_temp.q('a01') \gset
\warn ROWS|:n
\warn CHECK|A04|N1(S1)|입력 거절 5종: R 없음·C 없음·알 수 없는 동작·시스템 동작·허용 밖 키, 26 증가 0|ALLOW:ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false|1
select string_agg(:E, ',' order by o) || '|' || (select count(*) from private.pending_commands) as n from (
  select 1 o, pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', null, :'C1', '{"tag":"x","mode":"ok"}') j union all
  select 2, pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R2', null, '{"tag":"x","mode":"ok"}') union all
  select 3, pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_nope', :'R2', :'C1', '{"tag":"x","mode":"ok"}') union all
  select 4, pg_temp.gtj7_submit(:'U1', :'S1', 'expire_waits', :'R2', :'C1', '{}') union all
  select 5, pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R2', :'C1', '{"tag":"x","mode":"ok","center_id":"x"}')) s \gset
\warn ROWS|:n
\warn CHECK|A05|여러 주체|세션·권한 거절 7종: 끝난 세션·미완료·관리자 전용의 회원 동작·회원의 관리자 동작·미등록 회원의 등록 동작·관리 표시만 있는 계정·없는 센터|ALLOW:ERR:SESSION_INVALID:false,ERR:SIGNUP_INCOMPLETE:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false|1
select string_agg(:E, ',' order by o) || '|' || (select count(*) from private.pending_commands) as n from (
  select 1 o, pg_temp.gtj7_submit(:'U1', :'SX', 'gtj7_member', :'R2', :'C1', '{"tag":"x","mode":"ok"}') j union all
  select 2, pg_temp.gtj7_submit(:'U9', :'S9', 'gtj7_member', :'R2', :'C1', '{"tag":"x","mode":"ok"}') union all
  select 3, pg_temp.gtj7_submit(:'UA', :'SA', 'gtj7_member', :'R2', :'C1', '{"tag":"x","mode":"ok"}') union all
  select 4, pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_admin', :'R2', :'C1', '{"tag":"x","mode":"ok"}') union all
  select 5, pg_temp.gtj7_submit(:'U3', :'S3', 'gtj7_registered', :'R2', :'C1', '{"tag":"x","mode":"ok"}') union all
  select 6, pg_temp.gtj7_submit(:'UB', :'SB', 'gtj7_admin', :'R2', :'C1', '{"tag":"x","mode":"ok"}') union all
  select 7, pg_temp.gtj7_submit(:'U3', :'S3', 'gtj7_member', :'R2', :'CZ', '{"tag":"x","mode":"ok"}')) s \gset
\warn ROWS|:n
\warn CHECK|A06|UA(SA)·N2(S2)|관리자 접수(gtj7_admin, C1 → 주체 A1)·등록 회원 접수(gtj7_registered, C1 → 주체 N2)|ALLOW:ACC|ACC|admin:true|member:true
select pg_temp.gtj7_keep('a06a', pg_temp.gtj7_submit(:'UA', :'SA', 'gtj7_admin', :'R4', :'C1', '{"tag":"a06a","mode":"ok"}')) as aa \gset
select pg_temp.gtj7_keep('a06r', pg_temp.gtj7_submit(:'U2', :'S2', 'gtj7_registered', :'R3', :'C1', '{"tag":"a06r","mode":"ok"}')) as ar \gset
select :EA || '|' || (select :EA from (select :'ar'::jsonb j) t)
       || '|' || (select actor_kind || ':' || (actor_id = :'A1') from private.pending_commands where id = pg_temp.q('a06a'))
       || '|' || (select actor_kind || ':' || (actor_id = :'N2') from private.pending_commands where id = pg_temp.q('a06r')) as n
 from (select :'aa'::jsonb j) s \gset
\warn ROWS|:n
\warn CHECK|A07|gym_command_accept|접수 소유자가 다른 U·S 로 26 직접 추가(정책: 검증된 토큰의 U·S 만)|DENY:42501:new row violates row-level security policy
savepoint a7;
select pg_temp.gtj7_claims(:'U1', :'S1') \g /dev/null
set local role gym_command_accept;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id,
                                      auth_user_id, session_id, operation, request_id, arguments)
values (now(), '9/9', '{}', now(), 999999, :'C1', 'member', :'N2', :'U2', :'S2', 'gtj7_member', gen_random_uuid(), '{}');
rollback to savepoint a7;
release savepoint a7;
\warn CHECK|A08|gym_command_accept|접수 소유자가 같은 U·S, 다른 N 로 26 직접 추가(정책: 검증된 토큰의 U·S 만)|DENY:42501:new row violates row-level security policy
savepoint a7;
select pg_temp.gtj7_claims(:'U1', :'S1') \g /dev/null
set local role gym_command_accept;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id,
                                      auth_user_id, session_id, operation, request_id, arguments)
values (now(), '9/9', '{}', now(), 999999, :'C1', 'member',  :'N2', :'U1', :'S1', 'gtj7_member', gen_random_uuid(), '{}');
rollback to savepoint a7;
release savepoint a7;
\warn CHECK|L01|gym_command_exec|private.pending_commands 실제 행 잠금 후 같은 값 UPDATE도 금지|DENY:42501:new row violates row-level security policy
savepoint locked;
set local role gym_command_exec;
select id from private.pending_commands where request_id=:'R1' for no key update;
update private.pending_commands set id=id where request_id=:'R1';
rollback to locked;
release locked;
\warn CHECK|L02|gym_command_exec|app.members 실제 행 잠금 후 같은 값 UPDATE도 금지|DENY:42501:new row violates row-level security policy
savepoint locked;
set local role gym_command_exec;
select id from app.members where id=:'N1' for no key update;
update app.members set id=id where id=:'N1';
rollback to locked;
release locked;
\warn CHECK|L03|gym_command_exec|app.centers 실제 행 잠금 후 같은 값 UPDATE도 금지|DENY:42501:new row violates row-level security policy
savepoint locked;
set local role gym_command_exec;
select id from app.centers where id=:'C1' for no key update;
update app.centers set id=id where id=:'C1';
rollback to locked;
release locked;


-- =====================================================================================
\warn SECTION|X|authenticated·gym_op_drain|X7·실행 거래·X8(07:60·61, 05:72-79)
-- =====================================================================================
select pg_temp.gtj7_settle(q) from gtj7_q \g /dev/null
\warn CHECK|X01|N2(S2)|선행 건 대기: 앞선 N1 의 Q(a01)가 남아 있으면 N2 의 X7(a06r) → PENDING, X8 → PENDING|ALLOW:OK:{"state": "PENDING"}|OK:{"state": "PENDING"}
select (select :E from (select pg_temp.gtj7_x7(:'U2', :'S2', pg_temp.q('a06r')) as j) s) || '|' ||
       (select :E from (select pg_temp.gtj7_x8(:'U2', :'S2', 'gtj7_registered', :'R3', :'C1', '{"mode":"ok","tag":"a06r"}') as j) s) as n \gset
\warn ROWS|:n
\warn CHECK|X02|여러 주체|타인 Q 거절: N2 가 N1 의 Q·N1 의 둘째 세션(S1B)·관리자가 회원 Q·없는 Q·관리자 X8 의 다른 C|ALLOW:ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false,ERR:ACCESS_DENIED:false
select string_agg(:E, ',' order by o) as n from (
  select 1 o, pg_temp.gtj7_x7(:'U2', :'S2', pg_temp.q('a01')) j union all
  select 2, pg_temp.gtj7_x7(:'U1', :'S1B', pg_temp.q('a01')) union all
  select 3, pg_temp.gtj7_x7(:'UA', :'SA', pg_temp.q('a01')) union all
  select 4, pg_temp.gtj7_x7(:'U1', :'S1', gen_random_uuid()) union all
  select 5, pg_temp.gtj7_x8(:'UB', :'SB', 'gtj7_admin', :'R4', :'C1', '{"mode":"ok","tag":"a06a"}')) s \gset
\warn ROWS|:n
\warn CHECK|X03|N1(S1)|선두 X7(a01) → DONE {effect_id}, 효과 1·25 OK·Q 제거·센터 기록 = a01 의 t|ALLOW:DONE|true|1|OK|0|true
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('a01')) as captured \gset
select (j->'data'->>'state') || '|' || ((j->'data'->'result'->>'effect_id')::uuid = (select id from gtj7.effects where tag = 'a01')) || '|' ||
       (select count(*) from gtj7.effects where tag = 'a01') || '|' ||
       (select result_code from app.command_results where actor_kind = 'member' and actor_id = :'N1' and operation = 'gtj7_member' and request_id = :'R1') || '|' ||
       (select count(*) from private.pending_commands where id = pg_temp.q('a01')) || '|' ||
       (select last_received_at = (select received_at from gtj7.effects where tag = 'a01') from private.command_center_state where center_id = :'C1') as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
\warn CHECK|X04|N1·N2|선두가 끝난 뒤 X7 이 이미 끝난 Q 를 다시 부르면 ACCESS_DENIED(26 없음), 원 X8 은 DONE 같은 effect|ALLOW:ERR:ACCESS_DENIED:false|DONE|true
select (select :E from (select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('a01')) as j) s) || '|' ||
       (j->'data'->>'state') || '|' || ((j->'data'->'result'->>'effect_id')::uuid = (select id from gtj7.effects where tag = 'a01')) as n
  from (select pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'R1', :'C1', '{"mode":"ok","tag":"a01"}') as j) s \gset
\warn ROWS|:n
\warn CHECK|X05|UA(SA)|관리자 Q(a06a)가 이제 선두 → DONE, 그 뒤 N2 의 a06r → DONE(도착 순)|ALLOW:DONE|DONE|a06a<a06r
select pg_temp.gtj7_x7(:'UA', :'SA', pg_temp.q('a06a')) as captured \gset
select (pg_temp.gtj7_x7(:'U2', :'S2', pg_temp.q('a06r'))->'data'->>'state') as second_state \gset
select (j->'data'->>'state') || '|' || :'second_state' || '|' ||
       (select string_agg(tag, '<' order by at) from gtj7.effects where tag in ('a06a', 'a06r')) as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
\warn CHECK|X06|N1(S1)|같은 R·같은 입력 재접수 → 새 Q, X7 → 저장된 결과 그대로(DONE 같은 effect), 효과 증가 0(중복 효과 0)|ALLOW:ACC|DONE|true|1
select :EA || '|' || (x7->'data'->>'state') || '|' || ((x7->'data'->'result'->>'effect_id')::uuid = (select id from gtj7.effects where tag = 'a01'))
       || '|' || (select count(*) from gtj7.effects where tag = 'a01') as n
  from (select j, pg_temp.gtj7_settle(pg_temp.gtj7_q(j)) as st, pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.gtj7_q(j)) as x7
          from (select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R1', :'C1', '{"mode":"ok","tag":"a01"}') as j) a) s \gset
\warn ROWS|:n
\warn CHECK|X07|N1(S1)|같은 R·다른 입력 재접수 → X7 REQUEST_CONFLICT, X8(다른 입력)도 REQUEST_CONFLICT, 다른 C 의 X8 도 충돌, 효과 0|ALLOW:ERR:REQUEST_CONFLICT:false|ERR:REQUEST_CONFLICT:false|ERR:REQUEST_CONFLICT:false|0
select (select :E from (select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.gtj7_q(j)) as j from (select 1) z where pg_temp.gtj7_settle(pg_temp.gtj7_q(j))) t)
       || '|' || (select :E from (select pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'R1', :'C1', '{"mode":"ok","tag":"other"}') as j) t)
       || '|' || (select :E from (select pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'R1', :'C2', '{"mode":"ok","tag":"a01"}') as j) t)
       || '|' || (select count(*) from gtj7.effects where tag = 'other') as n
  from (select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R1', :'C1', '{"mode":"ok","tag":"other"}') as j) s \gset
\warn ROWS|:n
\warn CHECK|X08|N1(S1)|최종 업무 거절(C2, 마감 지난 대기 BW): X7 STATE_CHANGED, 준비 변경 취소(BW waiting·18 expire 0·21 wait_ended 0)·효과 0·25 코드 저장·Q 제거·X8 도 같은 거절|ALLOW:ERR:STATE_CHANGED:false|waiting|0|0|0|STATE_CHANGED|0|ERR:STATE_CHANGED:false
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.gtj7_q(a)) as captured
          from (select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R5', :'C2', '{"mode":"reject","tag":"x08"}') as a) b
         where pg_temp.gtj7_settle(pg_temp.gtj7_q(a)) \gset
select :E || '|' || (select status from app.bookings where id = :'BW') || '|' ||
       (select count(*) from app.booking_events where booking_id = :'BW') || '|' ||
       (select count(*) from app.notifications where member_id = :'N4' and kind = 'wait_ended') || '|' ||
       (select count(*) from gtj7.effects where tag = 'x08') || '|' ||
       (select result_code from app.command_results where actor_kind = 'member' and actor_id = :'N1' and request_id = :'R5') || '|' ||
       (select count(*) from private.pending_commands where operation = 'gtj7_member' and request_id = :'R5') || '|' ||
       (select :E from (select pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'R5', :'C2', '{"mode":"reject","tag":"x08"}') as j) t) as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
\warn CHECK|X09|N1(S1)|성공 업무(C2): 같은 t 기준 마감 정리가 함께 커밋(BW expired/deadline·closed_at = 대기 Q 의 t·18 expire(system) 1·N4 wait_ended 1)·25 OK|ALLOW:DONE|expired:deadline:true|1:system:expire|1|OK
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.gtj7_q(a)) as captured
          from (select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'R6', :'C2', '{"mode":"ok","tag":"x09"}') as a) b
         where pg_temp.gtj7_settle(pg_temp.gtj7_q(a)) \gset
select (j->'data'->>'state') || '|' ||
       (select b.status || ':' || b.close_reason || ':' || (b.closed_at = (select received_at from gtj7.effects where tag = 'x09')) from app.bookings b where b.id = :'BW') || '|' ||
       (select count(*) || ':' || min(actor_kind) || ':' || min(event_kind) from app.booking_events where booking_id = :'BW') || '|' ||
       (select count(*) from app.notifications where member_id = :'N4' and kind = 'wait_ended') || '|' ||
       (select result_code from app.command_results where actor_kind = 'member' and actor_id = :'N1' and request_id = :'R6') as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
\warn CHECK|X10|N2(S2)|예상 밖 업무 실패(GT599): 오류가 그대로 나가 거래 롤백(저장점), Q·t 유지, 효과 0|DENY:GT599:gtj7 업무 실패
select pg_temp.gtj7_keep('x10', pg_temp.gtj7_submit(:'U2', :'S2', 'gtj7_member', :'R7', :'C1', '{"mode":"fail","tag":"x10"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('x10')) \g /dev/null
savepoint x10;
select pg_temp.gtj7_x7(:'U2', :'S2', pg_temp.q('x10'));
rollback to savepoint x10;
\warn CHECK|X11|postgres|X10 뒤: Q 남음·received_at 그대로·효과 0·25 없음|ALLOW:1|true|0|0
select (select count(*) from private.pending_commands where id = pg_temp.q('x10')) || '|' ||
       (select received_at = (select received_at from private.pending_commands where id = pg_temp.q('x10')) from private.pending_commands where id = pg_temp.q('x10')) || '|' ||
       (select count(*) from gtj7.effects where tag = 'x10') || '|' ||
       (select count(*) from app.command_results where request_id = :'R7') as n \gset
\warn ROWS|:n
-- x10 은 이후 시험을 막지 않도록 배포 정책으로 지운다(실행 실패 건은 운영자 확인 대상: 05:48)
set local role gym_deploy;
create policy gtj7_x_pc_d on private.pending_commands for delete to gym_deploy using (true);
create policy gtj7_x_pc_s on private.pending_commands for select to gym_deploy using (true);
delete from private.pending_commands where id = pg_temp.q('x10');
reset role;
\warn CHECK|X12|N2(S2)·gym_op_drain|인증 상실 폐기: 접수 뒤 세션 종료(미러 삭제) → S1 실행이 효과·25 없이 Q 제거(DISCARDED SESSION_INVALID), X7 은 ACCESS_DENIED|ALLOW:DISCARDED:SESSION_INVALID|0|0|0|ERR:ACCESS_DENIED:false
select pg_temp.gtj7_keep('x12', pg_temp.gtj7_submit(:'U2', :'S2', 'gtj7_member', :'R8', :'C1', '{"mode":"ok","tag":"x12"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('x12')) \g /dev/null
delete from auth.sessions where id = :'S2';
select pg_temp.gtj7_drain() as captured \gset
select (d->>'state') || ':' || (d->>'code') || '|' || (select count(*) from gtj7.effects where tag = 'x12') || '|' ||
       (select count(*) from app.command_results where request_id = :'R8') || '|' ||
       (select count(*) from private.pending_commands where id = pg_temp.q('x12')) || '|' ||
       (select :E from (select pg_temp.gtj7_x7(:'U2', :'S2', pg_temp.q('x12')) as j) t) as n
 from (select :'captured'::jsonb as d) s \gset

\warn ROWS|:n
insert into auth.sessions (id, user_id) values (:'S2', :'U2');
\warn CHECK|X13|UA(SA)|관리자 A 재부여 뒤 X8: A1 에서 완료한 a06a 를 회수·재부여(A1N 새 A) 뒤 같은 R·입력 조회 → UNKNOWN, 실제 효과 1·재접수 0|ALLOW:OK:{"state": "UNKNOWN"}|1|0|true
set local role gym_op_admin;
select private.revoke_admin(:'C1', :'A1') \g /dev/null
select private.grant_admin(:'C1', :'UA', :'A1N') \g /dev/null
reset role;
select :E || '|' || (select count(*) from gtj7.effects where tag = 'a06a') || '|' ||
       (select count(*) from private.pending_commands where request_id=:'R4') || '|' ||
       exists (select 1 from app.command_results where actor_kind = 'admin' and actor_id = :'A1' and request_id = :'R4' and result_code = 'OK') as n
  from (select pg_temp.gtj7_x8(:'UA', :'SA', 'gtj7_admin', :'R4', :'C1', '{"mode":"ok","tag":"a06a"}') as j) s \gset
\warn ROWS|:n
\warn CHECK|X14|UA(SA)·gym_op_drain|실행 전 권한 회수: 새 A 로 접수한 Q 뒤 회수 → S1 이 DISCARDED ACCESS_DENIED, 효과·25 0|ALLOW:DISCARDED:ACCESS_DENIED|0|0
select pg_temp.gtj7_keep('x14', pg_temp.gtj7_submit(:'UA', :'SA', 'gtj7_admin', :'R9', :'C1', '{"mode":"ok","tag":"x14"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('x14')) \g /dev/null
set local role gym_op_admin;
select private.revoke_admin(:'C1', :'A1N') \g /dev/null
reset role;
select pg_temp.gtj7_drain() as captured \gset
select (d->>'state') || ':' || (d->>'code') || '|' || (select count(*) from gtj7.effects where tag = 'x14') || '|' ||
       (select count(*) from app.command_results where request_id = :'R9') as n
 from (select :'captured'::jsonb as d) s \gset

\warn ROWS|:n
\warn CHECK|X15|N1(S1)|X8 형식 거절: C 없음·R 없음·알 수 없는 동작(회원 판정 뒤)·허용 밖 입력|ALLOW:ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false,ERR:INVALID_INPUT:false
select string_agg(:E, ',' order by o) as n from (
  select 1 o, pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'R1', null, '{"mode":"ok","tag":"a01"}') j union all
  select 2, pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', null, :'C1', '{"mode":"ok","tag":"a01"}') union all
  select 3, pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_nope', :'R1', :'C1', '{}') union all
  select 4, pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'R1', :'C1', '{"mode":"ok"}')) s \gset
\warn ROWS|:n
\warn CHECK|X16|N1(S1)|X8 즉시 변경 회귀: update_profile 의 없는 R → UNKNOWN, C 를 넣으면 INVALID_INPUT(작업 2·6 본문 그대로)|ALLOW:OK:{"state": "UNKNOWN"}|ERR:INVALID_INPUT:false
select (select :E from (select pg_temp.gtj7_x8(:'U1', :'S1', 'update_profile', :'RX', null, '{"name":"가람","birth_date":"2000-01-01","gender":"female"}') as j) t) || '|' ||
       (select :E from (select pg_temp.gtj7_x8(:'U1', :'S1', 'update_profile', :'RX', :'C1', '{"name":"가람","birth_date":"2000-01-01","gender":"female"}') as j) t) as n \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|S|gym_op_center_jobs·gym_op_drain|S2 expire_waits(시스템 접수)·S1 drain·탈퇴 장벽
-- =====================================================================================
savepoint before_s2;
set local role gym_deploy;
create policy gtj7_s_bk_i on app.bookings for insert to gym_deploy with check (true);
create policy gtj7_reopen on app.bookings for update to gym_deploy using (true) with check (true);
create policy gtj7_read on app.bookings for select to gym_deploy using (true);

update app.bookings set status='waiting', close_reason=null, closed_at=null where id=:'BW';
reset role;
\warn CHECK|S01|gym_op_center_jobs|선별 함수가 도래한 대기가 있는 C2 를 찾고 expire_waits(C2) → ACCEPTED(시스템, 주체·계정·세션 없음, 서버 R)|ALLOW:true|ACCEPTED|system|true
set local role gym_op_center_jobs;
select private.expire_waits(:'C2') as accepted, (:'C2'::uuid in (select private.expire_waits_centers())) as due \gset
reset role;
select :'due'::boolean || '|' || (j->>'state') || '|' ||
       (select actor_kind || '|' || (actor_id is null and auth_user_id is null and session_id is null and operation = 'expire_waits')
          from private.pending_commands where id = (j->>'command_id')::uuid) as n
 from (select :'accepted'::jsonb j) s \gset
reset role;
\warn ROWS|:n
\warn CHECK|S01a|N1|시스템 Q는 회원 X7로 처리할 수 없음|ALLOW:ERR:ACCESS_DENIED:false
select :E as n from (select pg_temp.gtj7_x7(:'U1',:'S1',(:'accepted'::jsonb->>'command_id')::uuid) as j) s \gset
\warn ROWS|:n
\warn CHECK|S02|gym_op_drain|S1 drain_next → 시스템 Q 실행(DONE·마감 정리 1건), 25 없음(시스템), Q 제거, 다시 S2 → NONE(신규 효과 0)|ALLOW:DONE|1|expired|0|0|NONE
select pg_temp.gtj7_drain() as captured \gset
set local role gym_op_center_jobs;
select private.expire_waits(:'C2') as again \gset
reset role;
select (d->>'state') || '|' || (d->>'prep') || '|' || (select status from app.bookings where id = '00000000-0000-4000-8000-00000079b101') || '|' ||
       (select count(*) from app.command_results where operation = 'expire_waits') || '|' ||
       (select count(*) from private.pending_commands where operation = 'expire_waits') || '|' ||
       (select (x->>'state') from (select :'again'::jsonb as x) z) as n
 from (select :'captured'::jsonb as d) s \gset

\warn ROWS|:n
\warn CHECK|S03|gym_op_drain|빈 큐 → IDLE(관찰·선행 대기 0)|ALLOW:IDLE:0:0
select (d->>'state') || ':' || (d->>'pending') || ':' || (d->>'forward') as n from (select pg_temp.gtj7_drain() as d) s \gset
\warn ROWS|:n
rollback to before_s2;
\warn CHECK|S03a|회원|다른 센터라도 같은 키의 선행 Q 대기 후 충돌, 효과는 원래 센터만|ALLOW:PENDING|DONE|REQUEST_CONFLICT|1
select pg_temp.gtj7_keep('cross1',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C1','{"mode":"ok","tag":"cross"}')) \g /dev/null
select pg_temp.gtj7_keep('cross2',pg_temp.gtj7_submit(:'U1',:'S1','gtj7_member',:'RX',:'C2','{"mode":"ok","tag":"cross"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('cross1')),pg_temp.gtj7_settle(pg_temp.q('cross2')) \g /dev/null
select pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('cross2'))->'data'->>'state' as blocked \gset
select pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('cross1'))->'data'->>'state' as first_result \gset
select pg_temp.gtj7_x7(:'U1',:'S1',pg_temp.q('cross2'))->'error'->>'code' as later_result \gset
select :'blocked'||'|'||:'first_result'||'|'||:'later_result'||'|'||count(*) as n from gtj7.effects where tag='cross' \gset
\warn ROWS|:n
\warn CHECK|S04|여러 주체|전체 탈퇴 장벽(05:74): 앞선 탈퇴 형태 행이 있으면 C1 의 X7 → PENDING, S1 은 탈퇴를 실행하지 않음(IDLE forward 1), 탈퇴 행이 사라지면 DONE|ALLOW:OK:{"state": "PENDING"}|IDLE:1|1|DONE|ACCESS_DENIED|1
set local role gym_deploy;
create policy gtj7_s_pc_i on private.pending_commands for insert to gym_deploy with check (true);
insert into private.pending_commands (id, received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id,
                                      auth_user_id, session_id, reauthenticated_at, operation, request_id, arguments)
values ('00000000-0000-4000-8000-0000007ff001', clock_timestamp(), '1/1', '{}', pg_postmaster_start_time(), 900001, null, 'member', :'N3',
        :'U3', :'S3', now(), 'request_withdrawal', gen_random_uuid(), '{}');
reset role;
select pg_temp.gtj7_x7(:'U3',:'S3','00000000-0000-4000-8000-0000007ff001')->'error'->>'code' as withdrawal_result \gset
select pg_temp.gtj7_keep('s04', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RA', :'C1', '{"mode":"ok","tag":"s04"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('s04')) \g /dev/null
select (select :E from (select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('s04')) as j) t) || '|' ||
       (d->>'state') || ':' || (d->>'forward') || '|' || (d->>'pending') as n
  from (select pg_temp.gtj7_drain() as d) s \gset
select count(*) as barrier from private.pending_commands where id='00000000-0000-4000-8000-0000007ff001' \gset
set local role gym_deploy;
delete from private.pending_commands where id = '00000000-0000-4000-8000-0000007ff001';
reset role;
select :'n' || '|' || (pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('s04'))->'data'->>'state')||'|'||:'withdrawal_result'||'|'||:'barrier' as n \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|H|gym_op_commands·gym_op_drain|멈춤·재개·역전 검출·ORDER_UNCERTAIN(05:83-85, 작업 5 결정 7~10)
-- =====================================================================================
set local role gym_deploy;
create policy gtj7_h_ctl_s on private.command_control for select to gym_deploy using (true);
create policy gtj7_h_ctl_u on private.command_control for update to gym_deploy using (true) with check (true);
create policy gtj7_h_cs_s on private.command_center_state for select to gym_deploy using (true);
create policy gtj7_h_cs_u on private.command_center_state for update to gym_deploy using (true) with check (true);
create policy gtj7_h_pc_u on private.pending_commands for update to gym_deploy using (true) with check (true);
grant update (clock_hwm, clock_hwm_seq, epoch) on private.command_control to gym_deploy;
reset role;
\warn CHECK|H01|gym_op_commands|격리 처분: 회원·관리자·시스템 Q 셋 접수 → 운영자 멈춤(경계 = 셋보다 앞 순번) → 처분 없이 재개 거절 → reject_uncertain 재개 → 3건 처리|ALLOW:REFUSED:suspects_need_disposition:3|RESUMED:3
select pg_temp.gtj7_keep('h1m', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RB', :'C1', '{"mode":"ok","tag":"h1m"}')) \g /dev/null
set local role gym_op_admin;
select private.grant_admin(:'C1', :'UA', '00000000-0000-4000-8000-000000795012') \g /dev/null
reset role;
select pg_temp.gtj7_keep('h1a', pg_temp.gtj7_submit(:'UA', :'SA', 'gtj7_admin', :'RC', :'C1', '{"mode":"ok","tag":"h1a"}')) \g /dev/null
set local role gym_deploy;
create policy gtj7_reopen on app.bookings for update to gym_deploy using (true) with check (true);
create policy gtj7_read on app.bookings for select to gym_deploy using (true);
update app.bookings set status='waiting', close_reason=null, closed_at=null where id=:'BW';

reset role;
set local role gym_op_center_jobs;
select private.expire_waits(:'C2') as system_q \gset
reset role;
select pg_temp.gtj7_keep('h1s',jsonb_build_object('data', :'system_q'::jsonb)) \g /dev/null
reset role;
select min(accept_seq)-1 as boundary from private.pending_commands \gset
set local role gym_op_commands;
select private.halt_commands('operator', :boundary) \g /dev/null
select (r1->>'state') || ':' || (r1->>'why') || ':' || (r1->>'suspects') || '|' || (r2->>'state') || ':' || (r2->>'rejected_uncertain') as n
  from (select private.resume_commands(null) as r1) a, lateral (select private.resume_commands('reject_uncertain') as r2) b \gset
reset role;
\warn ROWS|:n
\warn CHECK|H02|postgres|ORDER_UNCERTAIN 최종 처리: 회원·관리자 25 에 코드(참조 없음), 시스템은 25 없이 제거, 효과·마감 정리 0, Q 3건 제거, 멈춤 풀림|ALLOW:ORDER_UNCERTAIN:-|ORDER_UNCERTAIN:-|0|0|waiting|0|false
select (select result_code || ':' || coalesce(result_ref::text, '-') from app.command_results where actor_kind = 'member' and request_id = :'RB') || '|' ||
       (select result_code || ':' || coalesce(result_ref::text, '-') from app.command_results where actor_kind = 'admin' and request_id = :'RC') || '|' ||
       (select count(*) from app.command_results where operation = 'expire_waits') || '|' ||
       (select count(*) from gtj7.effects where tag in ('h1m', 'h1a')) || '|' ||
       (select status from app.bookings where id = '00000000-0000-4000-8000-00000079b101') || '|' ||
       (select count(*) from private.pending_commands where id in (pg_temp.q('h1m'), pg_temp.q('h1a'), pg_temp.q('h1s'))) || '|' ||
       (select halted from private.command_control) as n \gset
\warn ROWS|:n
\warn CHECK|H03|N1(S1)·UA(SA)|격리 결과 조회: 회원 X8 → ORDER_UNCERTAIN(retryable=false), X7 → ACCESS_DENIED, 관리자 X8 → ORDER_UNCERTAIN|ALLOW:ERR:ORDER_UNCERTAIN:false|ERR:ACCESS_DENIED:false|ERR:ORDER_UNCERTAIN:false
select (select :E from (select pg_temp.gtj7_x8(:'U1', :'S1', 'gtj7_member', :'RB', :'C1', '{"mode":"ok","tag":"h1m"}') as j) t) || '|' ||
       (select :E from (select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('h1m')) as j) t) || '|' ||
       (select :E from (select pg_temp.gtj7_x8(:'UA', :'SA', 'gtj7_admin', :'RC', :'C1', '{"mode":"ok","tag":"h1a"}') as j) t) as n \gset
\warn ROWS|:n
\warn CHECK|H04|gym_op_drain|시계 감시(만든 상태): 기록된 시계 고점을 지금+3초로 → watch_clock 이 clock_regression 멈춤·경계 = 고점 순번, 그 사이 접수는 TEMPORARILY_UNAVAILABLE(26 증가 0)|ALLOW:HALTED:clock_regression|true|ERR:TEMPORARILY_UNAVAILABLE:true|0
select pg_temp.gtj7_keep('h4', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RD', :'C1', '{"mode":"ok","tag":"h4"}')) \g /dev/null
set local role gym_deploy;
update private.command_control set clock_hwm = clock_timestamp() + interval '3 seconds',
       clock_hwm_seq = (select accept_seq - 1 from private.pending_commands where id = pg_temp.q('h4'));
reset role;
set local role gym_op_drain;
select private.watch_clock() as captured \gset
reset role;
select (w->>'state') || ':' || (w->>'reason') || '|' ||
       ((select suspect_after_seq from private.command_control) = (select accept_seq - 1 from private.pending_commands where id = pg_temp.q('h4'))) || '|' ||
       (select :E from (select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RE', :'C1', '{"mode":"ok","tag":"h4b"}') as j) t) || '|' ||
       (select count(*) from private.pending_commands where request_id = :'RE') as n
 from (select :'captured'::jsonb as w) s \gset

reset role;
\warn ROWS|:n
\warn CHECK|H05|gym_op_commands·N1|멈춘 동안 X7 → PENDING, S1 → HALTED, 시계가 고점을 지나기 전 재개 → REFUSED clock_behind_hwm|ALLOW:OK:{"state": "PENDING"}|HALTED|REFUSED:clock_behind_hwm
set local role gym_op_commands;
select private.resume_commands('reject_uncertain') as denied \gset
reset role;
select (select :E from (select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('h4')) as j) t) || '|' || (pg_temp.gtj7_drain()->>'state') || '|' ||
       (r->>'state') || ':' || (r->>'why') as n
  from (select :'denied'::jsonb as r) s \gset
\warn ROWS|:n
\warn CHECK|H06|gym_op_commands|3.2초 뒤 재개(reject_uncertain) → RESUMED, h4 는 ORDER_UNCERTAIN(효과 0)|ALLOW:RESUMED:1|ORDER_UNCERTAIN|0
select pg_sleep(3.2) \g /dev/null
set local role gym_op_commands;
select private.resume_commands('reject_uncertain') as captured \gset
reset role;
select (r->>'state') || ':' || (r->>'rejected_uncertain') || '|' ||
       (select result_code from app.command_results where request_id = :'RD') || '|' || (select count(*) from gtj7.effects where tag = 'h4') as n
 from (select :'captured'::jsonb as r) s \gset

reset role;
\warn ROWS|:n
\warn CHECK|H07|N1(S1)|접수 때 역전 D2(만든 상태): C1 의 마지막 실행 t 를 1시간 뒤로 → 접수 TEMPORARILY_UNAVAILABLE·26 증가 0·멈춤 inversion_at_accept|ALLOW:ERR:TEMPORARILY_UNAVAILABLE:true|0|true:inversion_at_accept
set local role gym_deploy;
update private.command_center_state set last_received_at = clock_timestamp() + interval '1 hour' where center_id = :'C1';
reset role;
select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RF', :'C1', '{"mode":"ok","tag":"h7"}') as captured \gset
select :E || '|' || (select count(*) from private.pending_commands where request_id = :'RF') || '|' ||
       (select halted || ':' || halt_reason from private.command_control) as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
\warn CHECK|H08|gym_op_commands|D2 뒤 재개: 시계가 기록된 C1 t(1시간 뒤)를 지나지 않아 REFUSED, 센터 기록을 되돌리면 RESUMED|ALLOW:REFUSED:clock_behind_hwm|RESUMED:0
set local role gym_op_commands;
select (private.resume_commands(null)->>'state') || ':' || (private.resume_commands(null)->>'why') as n \gset
reset role;
set local role gym_deploy;
update private.command_center_state set last_received_at = clock_timestamp() - interval '1 second' where center_id = :'C1';
update private.command_control set clock_hwm = clock_timestamp() - interval '1 second';
reset role;
set local role gym_op_commands;
select :'n' || '|' || (r->>'state') || ':' || (r->>'rejected_uncertain') as n from (select private.resume_commands(null) as r) s \gset
reset role;
\warn ROWS|:n
\warn CHECK|H09|N1(S1)|실행 때 역전 D1(만든 상태): 접수한 Q 의 t 보다 C1 마지막 실행 기록을 1초 뒤로 → X7 PENDING·멈춤 inversion_at_execute·Q 남음|ALLOW:OK:{"state": "PENDING"}|true:inversion_at_execute|1
select pg_temp.gtj7_keep('h9', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', :'RF', :'C1', '{"mode":"ok","tag":"h9"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('h9')) \g /dev/null
set local role gym_deploy;
update private.command_center_state set last_received_at = (select received_at + interval '1 second' from private.pending_commands where id = pg_temp.q('h9'))
 where center_id = :'C1';
reset role;
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('h9')) as captured \gset
select :E || '|' || (select halted || ':' || halt_reason from private.command_control) || '|' ||
       (select count(*) from private.pending_commands where id = pg_temp.q('h9')) as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
\warn CHECK|H10|gym_op_commands·N1|D1 정리 뒤 재개(경계 없음) → RESUMED, 원 Q(h9) 실행 DONE(효과 1)|ALLOW:RESUMED:0|DONE|1
set local role gym_deploy;
update private.command_center_state set last_received_at = (select received_at - interval '1 second' from private.pending_commands where id = pg_temp.q('h9'))
 where center_id = :'C1';
update private.command_control set clock_hwm = clock_timestamp() - interval '1 second';
reset role;
select pg_sleep(1.1) \g /dev/null
set local role gym_op_commands;
select (r->>'state') || ':' || (r->>'rejected_uncertain') as n from (select private.resume_commands(null) as r) s \gset
reset role;
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('h9')) as run9 \gset
select :'n' || '|' || (:'run9'::jsonb->'data'->>'state') || '|' || (select count(*) from gtj7.effects where tag = 'h9') as n \gset
\warn ROWS|:n
\warn CHECK|H11|N1·gym_op_commands|정렬 쌍 충돌(만든 상태): 같은 (t, vxid) 의 다른 Q 가 있으면 X7 PENDING·멈춤 pair_collision(Q 로 동률을 깨지 않음)|ALLOW:OK:{"state": "PENDING"}|true:pair_collision
select pg_temp.gtj7_keep('h11', pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', gen_random_uuid(), :'C1', '{"mode":"ok","tag":"h11"}')) \g /dev/null
select pg_temp.gtj7_settle(pg_temp.q('h11')) as settled11 \gset
\if :settled11
\echo H11_SETTLED
\else
\echo H11_NOT_SETTLED
\quit 3
\endif
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
select received_at, arrival_vxid, '{}', epoch, 900002, :'C2', 'system', 'expire_waits', gen_random_uuid(), '{}' from private.pending_commands where id = pg_temp.q('h11');
reset role;
select pg_temp.gtj7_x7(:'U1', :'S1', pg_temp.q('h11')) as captured \gset
select :E || '|' || (select halted || ':' || halt_reason from private.command_control) as n
 from (select :'captured'::jsonb as j) s \gset

\warn ROWS|:n
set local role gym_deploy;
delete from private.pending_commands where accept_seq = 900002;
update private.command_control set clock_hwm = clock_timestamp() - interval '1 second';
reset role;
set local role gym_op_commands;
select private.resume_commands(null) \g /dev/null
reset role;
\warn CHECK|H12|N1·gym_op_commands|재시작 검출(만든 상태): 통제 epoch 를 1시간 앞으로 → 접수 TEMPORARILY_UNAVAILABLE·멈춤 restart_detected·상태 epoch 불일치 → 재개 RESUMED 뒤 epoch 일치|ALLOW:ERR:TEMPORARILY_UNAVAILABLE:true|true:restart_detected|false|RESUMED|true
set local role gym_deploy;
update private.command_control set epoch = epoch - interval '1 hour';
reset role;
select pg_temp.gtj7_submit(:'U1', :'S1', 'gtj7_member', gen_random_uuid(), :'C1', '{"mode":"ok","tag":"h12"}') as captured \gset
select :E || '|' || (select halted || ':' || halt_reason from private.command_control) as n
 from (select :'captured'::jsonb as j) s \gset

set local role gym_op_commands;
select private.command_status() as old_status \gset
select private.resume_commands(null) as resumed \gset
reset role;
select :'n' || '|' || (:'old_status'::jsonb->>'epoch_matches') || '|' || (:'resumed'::jsonb->>'state') || '|' ||
       (select (epoch = pg_postmaster_start_time())::text from private.command_control) as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|H13|gym_op_commands|상태 조회는 수·시각·이유만(멈춤 아님, 남은 Q 수)|ALLOW:false|-|true
set local role gym_op_commands;
select (s->>'halted') || '|' || coalesce(s->>'halt_reason', '-') || '|' || ((s->>'pending')::int >= 1) as n from (select private.command_status() as s) z \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|R|gym_op_prune_results|25 정리(사용자 결정 30일, 예외 두 종류)
-- =====================================================================================
set local role gym_deploy;
create policy gtj7_r_cr_i on app.command_results for insert to gym_deploy with check (true);
create policy gtj7_r_cr_s on app.command_results for select to gym_deploy using (true);
create policy gtj7_r_cr_u on app.command_results for update to gym_deploy using (true) with check (true);
grant update (created_at) on app.command_results to gym_deploy;
insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref) values
  ('member', :'N1', 'update_profile', '00000000-0000-4000-8000-0000007fe001', sha256('a'), 'OK', :'N1'),
  ('member', :'N1', 'register_device', '00000000-0000-4000-8000-0000007fe002', sha256('b'), 'OK', gen_random_uuid()),
  ('member', :'N3', 'register_device', '00000000-0000-4000-8000-0000007fe003', sha256('c'), 'OK', gen_random_uuid()),
  ('member', :'N1', 'remove_device', '00000000-0000-4000-8000-0000007fe004', sha256('d'), 'OK', :'S1B'),
  ('member', :'N1', 'remove_device', '00000000-0000-4000-8000-0000007fe005', sha256('e'), 'OK', :'SX'),
  ('member', :'N2', 'update_profile', '00000000-0000-4000-8000-0000007fe006', sha256('f'), 'OK', :'N2');
-- 31일 전(마지막 행만 29일 전). created_at 은 트리거가 고정하므로 시험 거래 안에서 트리거를 끄고 바꾼다
alter table app.command_results disable trigger command_results_set_row_timestamps;
update app.command_results set created_at = clock_timestamp() - interval '31 days'
 where request_id::text like '00000000-0000-4000-8000-0000007fe00%' and request_id <> '00000000-0000-4000-8000-0000007fe006';
update app.command_results set created_at = clock_timestamp() - interval '29 days' where request_id = '00000000-0000-4000-8000-0000007fe006';
alter table app.command_results enable trigger command_results_set_row_timestamps;
reset role;
delete from auth.sessions where id = :'S3';
\warn CHECK|R01|gym_op_prune_results|정리 한 번(한도 100): 30일 지난 update_profile·세션 없는 회원의 register_device·세션이 사라진 remove_device 표식만 삭제(3건), 세션이 남은 회원의 register_device·남은 세션의 종료 표식·29일 행은 유지|ALLOW:3|fe002,fe004,fe006
set local role gym_op_prune_results;
select private.prune_command_results(100) as k \gset
reset role;
select :'k' || '|' || string_agg(right(request_id::text, 5), ',' order by request_id) as n from app.command_results
 where request_id::text like '00000000-0000-4000-8000-0000007fe00%' \gset
\warn ROWS|:n
\warn CHECK|R02|gym_op_prune_results|한도 밖(0) 거절|DENY:22023:1~10000
set local role gym_op_prune_results;
select private.prune_command_results(0);
reset role;
\warn CHECK|R03|gym_result_prune|정리 소유자는 30일 안 행을 볼 수 없다(정책), 한 번 더 정리해도 0건|ALLOW:0|0
set local role gym_result_prune;
select (select count(*) from app.command_results where request_id = '00000000-0000-4000-8000-0000007fe006') || '|' as n \gset
reset role;
set local role gym_op_prune_results;
select :'n' || private.prune_command_results(100) as n \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|K|gym_deploy|26 표 제약(04:662)
-- =====================================================================================
savepoint k;
\warn CHECK|K01|gym_deploy|시스템인데 주체 있음|DENY:23514:pending_commands_actor_check
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 910001, :'C1', 'system', :'N1', 'expire_waits', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K02|gym_deploy|회원인데 세션 없음|DENY:23514:pending_commands_actor_check
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id, auth_user_id, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 910002, :'C1', 'member', :'N1', :'U1', 'gtj7_member', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K03|gym_deploy|탈퇴가 아닌데 센터 없음|DENY:23514:pending_commands_withdrawal_check
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 910003, null, 'system', 'expire_waits', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K04|gym_deploy|탈퇴인데 재인증 시각 없음|DENY:23514:pending_commands_withdrawal_check
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, actor_id, auth_user_id, session_id, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 910004, null, 'member', :'N1', :'U1', :'S1', 'request_withdrawal', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K05|gym_deploy|관찰 목록에 NULL 원소|DENY:23514:pending_commands_observed_vxids_check
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
values (now(), '1/1', array['3/4', null], now(), 910005, :'C1', 'system', 'expire_waits', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K06|gym_deploy|인자가 객체가 아님|DENY:23514:pending_commands_arguments_object
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 910006, :'C1', 'system', 'expire_waits', gen_random_uuid(), '[]');
rollback to savepoint k;
\warn CHECK|K07|gym_deploy|빈 도착 vxid|DENY:23514:pending_commands_arrival_vxid_not_blank
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
values (now(), ' ', '{}', now(), 910007, :'C1', 'system', 'expire_waits', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K08|gym_deploy|접수 순번 중복|DENY:23505:pending_commands_accept_seq_key
set local role gym_deploy;
insert into private.pending_commands (received_at, arrival_vxid, observed_vxids, epoch, accept_seq, center_id, actor_kind, operation, request_id, arguments)
values (now(), '1/1', '{}', now(), 910008, :'C1', 'system', 'expire_waits', gen_random_uuid(), '{}'),
       (now(), '1/2', '{}', now(), 910008, :'C1', 'system', 'expire_waits', gen_random_uuid(), '{}');
rollback to savepoint k;
\warn CHECK|K09|gym_deploy|통제 행 둘째(한 행만)|DENY:23514:command_control_single
set local role gym_deploy;
create policy gtj7_k_ctl_i on private.command_control for insert to gym_deploy with check (true);
insert into private.command_control (id, epoch) values (2, now());
rollback to savepoint k;
\warn CHECK|K10|gym_deploy|센터 상태 표의 없는 센터(FK)|DENY:23503:command_center_state_center_id_fkey
set local role gym_deploy;
create policy gtj7_k_cs_i on private.command_center_state for insert to gym_deploy with check (true);
insert into private.command_center_state (center_id, last_received_at, last_arrival_vxid, last_epoch) values (:'CZ', now(), '1/1', now());
rollback to savepoint k;
release savepoint k;

\warn CHECK|Z01|postgres|거래 안 h11 외 남은 Q 없음, 멈춤 아님|ALLOW:false|1|true
select halted::text || '|' || (select count(*) from private.pending_commands) || '|' || exists(select from private.pending_commands where id=pg_temp.q('h11')) as n from private.command_control \gset
\warn ROWS|:n
rollback;
\echo ROLLED_BACK
\warn SECTION|END|postgres|끝
