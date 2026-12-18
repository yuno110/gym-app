-- 작업 6 객체 시험(postgres 로 실행, 마이그레이션 아님). 판정 표기는 ../lib.ps1 의 Read-Gt8Checks.
-- C: 카탈로그(작업 6 객체와 작업 6 이 바꾼 앞 객체, 노출 경로 없음)   P: 역할별 허용·거절(자동 커밋, 데이터 없음)
-- 한 거래(롤백): j6-setup.sql 시험 데이터 → N core.notify → D 32 register_device(요청 문맥 claims) → X X8
--   → L core.apply_ledger → E core.record_booking_event → W core.expire_due_waits → T 업무 거래의 동시 확정·전체 롤백(하위 거래)
--   → K 표 제약(04 CHECK·FK) → Z 거래 안 잔여
-- 커밋되는 변경은 없다(클라우드도 같은 파일). SET ROLE 을 쓰므로 실행기가 연 시험 도구 SET 창 안에서 돈다.
-- 독립 검증 결함 D1 반영(2026-12-18): C11 에 14~19 의 센터 단일 FK 6개를 더하고(후속 마이그레이션 20261217181423),
--   C24 로 center_id 열이 있는 모든 표의 centers 단일 FK 를 카탈로그로 전수 검사한다(04:28). 기록 13절.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j6-vars.sql
\set n ''
\set NEWTABLES '{app.booking_events,app.bookings,app.notification_preferences,app.pass_class_types,app.pass_holds,app.pass_ledger,app.passes,app.push_devices,app.push_outbox}'
\set NEWROLES '{gym_notify,gym_device_write}'

-- =====================================================================================
\warn SECTION|C|postgres|카탈로그(작업 6 객체·바뀐 앞 객체·노출 경로)
-- =====================================================================================
\warn CHECK|C01|postgres|gym 역할 41개 속성(NOLOGIN·NOINHERIT·NOBYPASSRLS 등, 새 역할 7개 포함)|ALLOW:gym_actor_check,gym_admin_flag_mirror,gym_admin_grant,gym_admin_read,gym_calendar_read,gym_center_provision,gym_class_count,gym_class_read,gym_command_accept,gym_command_exec,gym_deploy,gym_device_write,gym_history_read,gym_inbox_read,gym_incomplete_cleanup,gym_link_read,gym_member_read,gym_member_write,gym_notify,gym_op_admin,gym_op_center,gym_op_center_jobs,gym_op_commands,gym_op_drain,gym_op_prune_results,gym_op_release,gym_op_terms,gym_op_terms_check,gym_order_read,gym_pass_admin,gym_pass_read,gym_past_pass,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_result_prune,gym_roster_read,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish
select string_agg(rolname, ',' order by rolname collate "C") as n from pg_roles
 where rolname like 'gym\_%' and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n
\warn CHECK|C02|postgres|postgres 의 gym 역할 ADMIN 구성원 수|ALLOW:41
select count(distinct m.roleid) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and m.admin_option \gset
\warn ROWS|:n
\warn CHECK|C03|postgres|새 표 9개 소유자·ENABLE·FORCE RLS|ALLOW:app.booking_events=gym_deploy/true/true,app.bookings=gym_deploy/true/true,app.notification_preferences=gym_deploy/true/true,app.pass_class_types=gym_deploy/true/true,app.pass_holds=gym_deploy/true/true,app.pass_ledger=gym_deploy/true/true,app.passes=gym_deploy/true/true,app.push_devices=gym_deploy/true/true,app.push_outbox=gym_deploy/true/true
select string_agg(c.oid::regclass::text || '=' || pg_get_userbyid(c.relowner) || '/' || c.relrowsecurity || '/' || c.relforcerowsecurity,
                  ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.oid::regclass::text = any (:'NEWTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C04|postgres|새 표의 표 단위 권한(소유자 제외, 24 는 FK 연쇄 외 삭제 권한 없음)|ALLOW:app.booking_events=-,app.bookings=-,app.notification_preferences=-,app.pass_class_types=-,app.pass_holds=-,app.pass_ledger=-,app.passes=-,app.push_devices=gym_device_write:DELETE,app.push_outbox=-
select string_agg(c.oid::regclass::text || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type)
                    from aclexplode(c.relacl) a where a.grantee <> c.relowner), '-'), ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.oid::regclass::text = any (:'NEWTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C05|postgres|새 표의 열 권한 전체(표.열=grantee:권한). 작업 8의 수업 조회·집계 포함, 23.token 은 기기 등록 정의자만|ALLOW:app.booking_events.actor_kind=gym_command_exec:INSERT,app.booking_events.admin_id=gym_command_exec:INSERT,app.booking_events.booking_id=gym_command_exec:INSERT+gym_command_exec:SELECT,app.booking_events.center_id=gym_command_exec:INSERT,app.booking_events.center_member_id=gym_command_exec:INSERT,app.booking_events.event_kind=gym_command_exec:INSERT,app.booking_events.event_no=gym_command_exec:INSERT+gym_command_exec:SELECT,app.booking_events.from_status=gym_command_exec:INSERT,app.booking_events.id=gym_command_exec:SELECT,app.booking_events.new_attendance=gym_command_exec:INSERT,app.booking_events.new_pass_id=gym_command_exec:INSERT,app.booking_events.note=gym_command_exec:INSERT,app.booking_events.old_attendance=gym_command_exec:INSERT,app.booking_events.old_pass_id=gym_command_exec:INSERT,app.booking_events.reason_code=gym_command_exec:INSERT,app.booking_events.to_status=gym_command_exec:INSERT,app.bookings.attendance=gym_calendar_read:SELECT+gym_class_read:SELECT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_roster_read:SELECT,app.bookings.center_id=gym_calendar_read:SELECT+gym_class_count:SELECT+gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_past_pass:SELECT+gym_roster_read:SELECT,app.bookings.center_member_id=gym_calendar_read:SELECT+gym_class_count:SELECT+gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_past_pass:SELECT+gym_roster_read:SELECT,app.bookings.checked_at=gym_command_exec:SELECT,app.bookings.checked_by=gym_command_exec:SELECT,app.bookings.class_id=gym_calendar_read:SELECT+gym_class_count:SELECT+gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_past_pass:SELECT+gym_roster_read:SELECT,app.bookings.close_reason=gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.closed_at=gym_command_exec:SELECT+gym_command_exec:UPDATE,app.bookings.confirmed_at=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_notify:SELECT,app.bookings.confirmed_via=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_notify:SELECT,app.bookings.created_at=gym_command_exec:SELECT,app.bookings.id=gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_roster_read:SELECT,app.bookings.pass_id=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_pass_admin:SELECT+gym_past_pass:SELECT+gym_roster_read:SELECT,app.bookings.reminder_created_at=gym_command_exec:SELECT,app.bookings.status=gym_calendar_read:SELECT+gym_class_count:SELECT+gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_roster_read:SELECT,app.bookings.updated_at=gym_command_exec:SELECT,app.bookings.wait_no=gym_class_count:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_roster_read:SELECT,app.bookings.waited_at=gym_command_exec:INSERT+gym_command_exec:SELECT,app.notification_preferences.enabled=gym_notify:SELECT,app.notification_preferences.kind=gym_notify:SELECT,app.notification_preferences.member_id=gym_notify:SELECT,app.pass_class_types.center_id=gym_class_read:SELECT+gym_command_exec:INSERT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_class_types.class_type_id=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_class_types.pass_id=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.cancelled_at=gym_class_read:SELECT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.center_id=gym_class_read:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.effective_end=gym_class_read:SELECT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.ended_early_at=gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.id=gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.pass_id=gym_class_read:SELECT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.requested_end=gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_holds.starts_on=gym_class_read:SELECT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.pass_ledger.actor_kind=gym_command_exec:INSERT,app.pass_ledger.admin_id=gym_command_exec:INSERT,app.pass_ledger.booking_id=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_pass_admin:SELECT,app.pass_ledger.cancels_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.center_id=gym_command_exec:INSERT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT,app.pass_ledger.created_at=gym_class_read:SELECT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_pass_admin:SELECT,app.pass_ledger.entry_no=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_pass_admin:SELECT,app.pass_ledger.hold_days_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.hold_id=gym_command_exec:INSERT,app.pass_ledger.holds_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.id=gym_command_exec:SELECT+gym_notify:SELECT,app.pass_ledger.kind=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT,app.pass_ledger.new_end=gym_command_exec:INSERT,app.pass_ledger.note=gym_command_exec:INSERT,app.pass_ledger.old_end=gym_command_exec:INSERT,app.pass_ledger.pass_id=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT,app.pass_ledger.reason_code=gym_command_exec:INSERT,app.pass_ledger.total_delta=gym_command_exec:INSERT+gym_command_exec:SELECT,app.pass_ledger.uses_delta=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_pass_admin:SELECT,app.passes.cancel_limit=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.cancels_left=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.center_id=gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.center_member_id=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.created_at=gym_command_exec:SELECT,app.passes.ends_on=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.exhausted_on=gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_pass_read:SELECT,app.passes.hold_count_limit=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.hold_days_left=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.hold_days_limit=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.holds_left=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.id=gym_class_read:SELECT+gym_command_exec:SELECT+gym_history_read:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT+gym_past_pass:SELECT,app.passes.issued_by=gym_command_exec:INSERT+gym_command_exec:SELECT,app.passes.kind=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.limit_count=gym_command_exec:SELECT,app.passes.limit_unit=gym_command_exec:SELECT,app.passes.name=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT+gym_past_pass:SELECT,app.passes.remaining_uses=gym_class_read:SELECT+gym_command_accept:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_command_exec:UPDATE+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.revoked_at=gym_class_read:SELECT+gym_command_exec:SELECT+gym_pass_admin:SELECT,app.passes.starts_on=gym_class_read:SELECT+gym_command_exec:INSERT+gym_command_exec:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.total_uses=gym_command_exec:INSERT+gym_command_exec:SELECT+gym_notify:SELECT+gym_pass_admin:SELECT+gym_pass_read:SELECT,app.passes.updated_at=gym_command_exec:SELECT,app.push_devices.id=gym_device_write:SELECT+gym_notify:SELECT,app.push_devices.member_id=gym_device_write:INSERT+gym_device_write:SELECT+gym_notify:SELECT,app.push_devices.platform=gym_device_write:INSERT+gym_device_write:UPDATE,app.push_devices.registered_at=gym_device_write:INSERT+gym_device_write:SELECT+gym_device_write:UPDATE,app.push_devices.session_id=gym_device_write:INSERT+gym_device_write:SELECT+gym_notify:SELECT,app.push_devices.token=gym_device_write:INSERT+gym_device_write:SELECT,app.push_devices.token_kind=gym_device_write:INSERT,app.push_outbox.available_at=gym_notify:INSERT,app.push_outbox.device_id=gym_notify:INSERT,app.push_outbox.member_id=gym_notify:INSERT,app.push_outbox.notification_id=gym_notify:INSERT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type) as x
    from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
   where c.oid::regclass::text = any (:'NEWTABLES'::text[]) and t.attacl is not null
   group by c.oid, t.attname) s \gset
\warn ROWS|:n
\warn CHECK|C06|postgres|새 역할 2개가 앞 표에서 받은 열 권한(표.열=grantee:권한)|ALLOW:app.center_members.center_id=gym_notify:SELECT,app.center_members.id=gym_notify:SELECT,app.center_members.member_id=gym_notify:SELECT,app.center_members.status=gym_notify:SELECT,app.centers.id=gym_notify:SELECT,app.centers.name=gym_notify:SELECT,app.classes.cancelled_at=gym_notify:SELECT,app.classes.center_id=gym_notify:SELECT,app.classes.id=gym_notify:SELECT,app.classes.starts_at=gym_notify:SELECT,app.classes.title=gym_notify:SELECT,app.command_results.actor_id=gym_device_write:INSERT+gym_device_write:SELECT,app.command_results.actor_kind=gym_device_write:INSERT+gym_device_write:SELECT,app.command_results.input_hash=gym_device_write:INSERT+gym_device_write:SELECT,app.command_results.operation=gym_device_write:INSERT+gym_device_write:SELECT,app.command_results.request_id=gym_device_write:INSERT+gym_device_write:SELECT,app.command_results.result_code=gym_device_write:INSERT+gym_device_write:SELECT,app.command_results.result_ref=gym_device_write:INSERT+gym_device_write:SELECT,app.join_requests.center_id=gym_notify:SELECT,app.join_requests.member_id=gym_notify:SELECT,app.join_requests.status=gym_notify:SELECT,app.members.id=gym_device_write:SELECT+gym_device_write:UPDATE+gym_notify:SELECT,app.members.push_enabled=gym_notify:SELECT,app.notifications.body=gym_notify:INSERT,app.notifications.center_id=gym_notify:INSERT,app.notifications.class_date=gym_notify:INSERT,app.notifications.class_id=gym_notify:INSERT,app.notifications.event_key=gym_notify:INSERT+gym_notify:SELECT,app.notifications.id=gym_notify:SELECT,app.notifications.kind=gym_notify:INSERT,app.notifications.member_id=gym_notify:INSERT+gym_notify:SELECT,app.notifications.pass_id=gym_notify:INSERT,app.notifications.registration_result=gym_notify:INSERT,app.notifications.title=gym_notify:INSERT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type) as x
    from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
   where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r'
     and not (c.oid::regclass::text = any (:'NEWTABLES'::text[])) and t.attacl is not null
     and pg_get_userbyid(a.grantee) = any (:'NEWROLES'::text[])
   group by c.oid, t.attname) s \gset
\warn ROWS|:n
\warn CHECK|C07|postgres|작업 6 이 만들거나 본문·EXECUTE 를 바꾼 함수(서명=소유자/DEFINER/휘발성/소유자 외 EXECUTE 대상)|ALLOW:api.register_device(text,text,boolean,uuid)=gym_deploy/false/v/authenticated;core.apply_ledger(text,uuid,text,uuid,uuid,text,text,app.passes,app.passes)=gym_deploy/false/v/gym_command_exec;core.expire_due_waits(uuid,timestamp with time zone,uuid)=gym_deploy/false/v/gym_command_exec;core.notify(uuid,uuid,text,uuid,text,uuid,uuid,uuid)=gym_notify/true/v/gym_command_exec;core.record_booking_event(text,uuid,uuid,text,app.bookings,text)=gym_deploy/false/v/gym_command_exec;private.check_actor(uuid,uuid,text)=gym_actor_check/true/s/gym_class_read+gym_command_accept+gym_command_exec+gym_device_write+gym_inbox_read+gym_member_read+gym_member_write+gym_pass_read+gym_signup;private.command_input_hash(jsonb)=gym_deploy/false/s/gym_command_exec+gym_device_write+gym_member_read+gym_member_write+gym_signup;private.command_result_data(text,uuid)=gym_deploy/false/i/gym_device_write+gym_member_read+gym_member_write;private.envelope_fail(text)=gym_deploy/false/i/gym_admin_read+gym_calendar_read+gym_class_read+gym_command_accept+gym_command_exec+gym_device_write+gym_inbox_read+gym_link_read+gym_member_read+gym_member_write+gym_pass_admin+gym_pass_read+gym_registered_lookup+gym_roster_read+gym_signup;private.envelope_ok(jsonb)=gym_deploy/false/i/gym_admin_read+gym_calendar_read+gym_class_read+gym_command_accept+gym_command_exec+gym_device_write+gym_inbox_read+gym_link_read+gym_member_read+gym_member_write+gym_pass_admin+gym_pass_read+gym_registered_lookup+gym_roster_read+gym_signup;private.get_command_result_from_session(text,uuid,uuid,jsonb)=gym_member_read/true/s/authenticated;private.is_session_member(uuid)=gym_actor_check/true/s/gym_device_write+gym_inbox_read+gym_member_read+gym_member_write+gym_signup;private.lock_request_key(text,uuid,text,uuid)=gym_deploy/false/v/gym_command_exec+gym_device_write+gym_member_write;private.member_session_valid(uuid,uuid)=gym_actor_check/true/s/gym_notify;private.normalize_command_input(text,jsonb)=gym_deploy/false/s/gym_device_write+gym_member_read+gym_member_write;private.register_device_from_session(text,text,boolean,uuid)=gym_device_write/true/v/authenticated;private.request_actor()=gym_deploy/false/s/gym_actor_check+gym_admin_read+gym_calendar_read+gym_class_count+gym_class_read+gym_command_accept+gym_command_exec+gym_device_write+gym_history_read+gym_inbox_read+gym_link_read+gym_member_read+gym_member_write+gym_pass_admin+gym_pass_read+gym_past_pass+gym_roster_read+gym_signup;private.request_lock_key(text,uuid,text,uuid)=gym_deploy/false/i/gym_command_exec+gym_device_write+gym_member_write;private.resolve_result(text,uuid,text,uuid,bytea)=gym_deploy/false/s/gym_command_exec+gym_device_write+gym_member_read+gym_member_write+gym_signup
select string_agg(f, ';' order by f collate "C") as n from (
  select p.oid::regprocedure::text || '=' || pg_get_userbyid(p.proowner) || '/' || p.prosecdef || '/' || p.provolatile::text || '/' ||
         coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee) collate "C")
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '-') as f
    from pg_proc p
   where p.oid::regprocedure::text in ('api.register_device(text,text,boolean,uuid)',
           'core.apply_ledger(text,uuid,text,uuid,uuid,text,text,app.passes,app.passes)',
           'core.expire_due_waits(uuid,timestamp with time zone,uuid)',
           'core.notify(uuid,uuid,text,uuid,text,uuid,uuid,uuid)',
           'core.record_booking_event(text,uuid,uuid,text,app.bookings,text)',
           'private.member_session_valid(uuid,uuid)', 'private.register_device_from_session(text,text,boolean,uuid)',
           'private.get_command_result_from_session(text,uuid,uuid,jsonb)', 'private.normalize_command_input(text,jsonb)',
           'private.command_result_data(text,uuid)', 'private.check_actor(uuid,uuid,text)', 'private.is_session_member(uuid)',
           'private.request_actor()', 'private.envelope_ok(jsonb)', 'private.envelope_fail(text)', 'private.command_input_hash(jsonb)',
           'private.resolve_result(text,uuid,text,uuid,bytea)', 'private.lock_request_key(text,uuid,text,uuid)',
           'private.request_lock_key(text,uuid,text,uuid)')) s \gset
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
\warn CHECK|C10|postgres|작업 6 정책 전체(표:정책:명령:대상:USING:WITH CHECK, 작은따옴표는 큰따옴표로)|ALLOW:app.booking_events:booking_event:a:gym_command_exec:-:((admin_id IS NULL) AND (((actor_kind = "member"::text) AND (event_kind = ANY (ARRAY["create"::text, "cancel"::text]))) OR ((actor_kind = "system"::text) AND (event_kind = "promote"::text))) AND (EXISTS ( SELECT FROM app.bookings b WHERE ((b.id = booking_events.booking_id) AND (b.status = booking_events.to_status)))));app.booking_events:booking_events_exec_insert:a:gym_command_exec:-:((actor_kind = "system"::text) AND (event_kind = "expire"::text) AND (admin_id IS NULL));app.booking_events:booking_events_exec_select:r:gym_command_exec:(EXISTS ( SELECT 1 FROM app.bookings b WHERE (b.id = booking_events.booking_id))):-;app.bookings:accept_booking:r:gym_command_accept:(EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, bookings.center_id) a(code, member_id, admin_id, center_member_id) WHERE ((a.code IS NULL) AND (a.center_member_id = bookings.center_member_id)))):-;app.bookings:admin_booking:r:gym_pass_admin:private.is_session_admin(center_id):-;app.bookings:booking_new:a:gym_command_exec:-:(EXISTS ( SELECT FROM (private.pending_commands q JOIN app.center_members m ON (((m.center_id = q.center_id) AND (m.member_id = q.actor_id)))) WHERE ((q.center_id = bookings.center_id) AND (m.id = bookings.center_member_id) AND (m.status = "active"::text) AND (((q.arguments ->> "class_id"::text))::uuid = bookings.class_id) AND (((q.arguments ->> "pass_id"::text))::uuid = bookings.pass_id) AND (((q.operation = "book_class"::text) AND (bookings.status = "confirmed"::text) AND (bookings.confirmed_via = "member"::text)) OR ((q.operation = "join_waitlist"::text) AND (bookings.status = "waiting"::text))))));app.bookings:booking_scope:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = bookings.center_id) AND (q.operation = ANY (ARRAY["book_class"::text, "join_waitlist"::text, "cancel_booking"::text, "cancel_wait"::text]))))):-;app.bookings:booking_transition:w:gym_command_exec:core.booking_transition(id, status, NULL::app.bookings):core.booking_transition(id, NULL::text, bookings.*);app.bookings:bookings_accept_select:r:gym_command_accept:(status = "waiting"::text):-;app.bookings:bookings_exec_select:r:gym_command_exec:((status = ANY (ARRAY["waiting"::text, "expired"::text])) AND (EXISTS ( SELECT 1 FROM private.pending_commands q WHERE (q.center_id = bookings.center_id)))):-;app.bookings:bookings_notify_select:r:gym_notify:true:-;app.bookings:calendar_booking:r:gym_calendar_read:((EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, bookings.center_id) a(code, member_id, admin_id, center_member_id) WHERE ((a.code IS NULL) AND (a.center_member_id = bookings.center_member_id)))) AND (EXISTS ( SELECT FROM app.classes l WHERE ((l.center_id = bookings.center_id) AND (l.id = bookings.class_id) AND ((bookings.status = "confirmed"::text) OR ((bookings.status = "waiting"::text) AND (statement_timestamp() < l.cancel_closes_at))))))):-;app.bookings:class_aggregate:r:gym_class_count:(EXISTS ( SELECT FROM app.classes l WHERE ((l.center_id = bookings.center_id) AND (l.id = bookings.class_id) AND ((bookings.status = "confirmed"::text) OR ((bookings.status = "waiting"::text) AND (l.cancel_closes_at > statement_timestamp())))))):-;app.bookings:exhaustion_booking:r:gym_command_exec:((status = "confirmed"::text) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = bookings.pass_id) AND (p.center_id = bookings.center_id))))):-;app.bookings:history_booking:r:gym_history_read:((status = ANY (ARRAY["confirmed"::text, "cancelled"::text])) AND (EXISTS ( SELECT FROM app.pass_ledger g WHERE ((g.center_id = bookings.center_id) AND (g.pass_id = bookings.pass_id) AND (g.booking_id = bookings.id) AND (g.kind = ANY (ARRAY["debit"::text, "refund"::text]))))) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = bookings.pass_id) AND (p.center_member_id = bookings.center_member_id))))):-;app.bookings:my_schedule:r:gym_class_read:((EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, bookings.center_id) a(code, member_id, admin_id, center_member_id) WHERE (a.center_member_id = bookings.center_member_id))) AND (EXISTS ( SELECT FROM app.classes l WHERE ((l.center_id = bookings.center_id) AND (l.id = bookings.class_id) AND ((bookings.status = "confirmed"::text) OR ((bookings.status = "waiting"::text) AND (l.cancel_closes_at > statement_timestamp()))))))):-;app.bookings:past_booking:r:gym_past_pass:((status = "confirmed"::text) AND (EXISTS ( SELECT FROM app.classes l WHERE ((l.id = bookings.class_id) AND (l.center_id = bookings.center_id)))) AND (EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, bookings.center_id) a(code, member_id, admin_id, center_member_id) WHERE (a.center_member_id = bookings.center_member_id)))):-;app.bookings:roster_booking:r:gym_roster_read:(EXISTS ( SELECT FROM app.classes l WHERE ((l.center_id = bookings.center_id) AND (l.id = bookings.class_id) AND ((bookings.status = "confirmed"::text) OR ((bookings.status = "waiting"::text) AND (statement_timestamp() < l.cancel_closes_at)))))):-;app.center_members:center_members_notify_select:r:gym_notify:true:-;app.centers:centers_notify_select:r:gym_notify:true:-;app.classes:classes_notify_select:r:gym_notify:true:-;app.command_results:command_results_device_write_insert:a:gym_device_write:-:((actor_kind = "member"::text) AND (operation = "register_device"::text) AND private.is_session_member(actor_id));app.command_results:command_results_device_write_select:r:gym_device_write:((actor_kind = "member"::text) AND (operation = "register_device"::text) AND private.is_session_member(actor_id)):-;app.join_requests:join_requests_notify_select:r:gym_notify:true:-;app.members:members_device_write_lock:w:gym_device_write:private.is_session_member(id):false;app.members:members_device_write_select:r:gym_device_write:private.is_session_member(id):-;app.members:members_notify_select:r:gym_notify:true:-;app.notification_preferences:notification_preferences_notify_select:r:gym_notify:true:-;app.notifications:notifications_notify_insert:a:gym_notify:-:(read_at IS NULL);app.notifications:notifications_notify_select:r:gym_notify:true:-;app.pass_class_types:booking_types:r:gym_command_exec:(EXISTS ( SELECT FROM app.passes WHERE (passes.id = pass_class_types.pass_id))):-;app.pass_class_types:class_eligible:r:gym_class_read:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_class_types.pass_id) AND (p.center_id = pass_class_types.center_id)))):-;app.pass_class_types:issue_types:a:gym_command_exec:-:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_class_types.pass_id) AND (p.center_id = pass_class_types.center_id))));app.pass_class_types:pass_types_read:r:gym_pass_admin+gym_pass_read:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_class_types.pass_id) AND (p.center_id = pass_class_types.center_id)))):-;app.pass_holds:booking_holds:r:gym_command_exec:(EXISTS ( SELECT FROM app.passes WHERE (passes.id = pass_holds.pass_id))):-;app.pass_holds:class_holds:r:gym_class_read:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_holds.pass_id) AND (p.center_id = pass_holds.center_id)))):-;app.pass_holds:pass_holds_read:r:gym_pass_admin+gym_pass_read:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_holds.pass_id) AND (p.center_id = pass_holds.center_id)))):-;app.pass_ledger:booking_entry:a:gym_command_exec:-:((admin_id IS NULL) AND (EXISTS ( SELECT FROM app.bookings b WHERE ((b.id = pass_ledger.booking_id) AND (b.pass_id = pass_ledger.pass_id) AND (((pass_ledger.kind = "debit"::text) AND (b.status = "confirmed"::text) AND (((pass_ledger.actor_kind = "system"::text) AND (b.confirmed_via = "automatic"::text)) OR ((pass_ledger.actor_kind = "member"::text) AND (b.confirmed_via = "member"::text)))) OR ((pass_ledger.kind = ANY (ARRAY["refund"::text, "cancel_use"::text])) AND (pass_ledger.actor_kind = "member"::text) AND (b.status = "cancelled"::text) AND (b.close_reason = "member_cancel"::text)))))));app.pass_ledger:issue_entries:r:gym_command_exec:(EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_ledger.pass_id) AND (p.center_id = pass_ledger.center_id)))):-;app.pass_ledger:issue_entry:a:gym_command_exec:-:((kind = "issue"::text) AND (actor_kind = "admin"::text) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_ledger.pass_id) AND (p.center_id = pass_ledger.center_id) AND (p.issued_by = pass_ledger.admin_id)))));app.pass_ledger:pass_entries:r:gym_history_read+gym_pass_admin:((kind = ANY (ARRAY["debit"::text, "refund"::text, "adjust"::text])) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_ledger.pass_id) AND (p.center_id = pass_ledger.center_id))))):-;app.pass_ledger:pass_ledger_notify_select:r:gym_notify:true:-;app.pass_ledger:zero_event:r:gym_class_read:((kind = ANY (ARRAY["adjust"::text, "debit"::text])) AND (uses_delta < 0) AND (EXISTS ( SELECT FROM app.passes p WHERE ((p.id = pass_ledger.pass_id) AND (p.remaining_uses = 0))))):-;app.passes:accept_zero:r:gym_command_accept:((remaining_uses = 0) AND (exhausted_on IS NULL)):-;app.passes:admin_pass:r:gym_pass_admin:private.is_session_admin(center_id):-;app.passes:booking_balance:w:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (((q.operation = "refresh_exhausted_passes"::text) AND (passes.remaining_uses = 0)) OR (q.operation = "cancel_booking"::text) OR ((q.operation = "book_class"::text) AND (passes.id = ((q.arguments ->> "pass_id"::text))::uuid)))))):-;app.passes:booking_pass:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (((q.operation = "refresh_exhausted_passes"::text) AND (passes.remaining_uses = 0)) OR ((q.operation = ANY (ARRAY["book_class"::text, "join_waitlist"::text, "cancel_booking"::text])) AND ((passes.id = ((q.arguments ->> "pass_id"::text))::uuid) OR (q.operation = "cancel_booking"::text))))))):-;app.passes:class_pass:r:gym_class_read:((revoked_at IS NULL) AND (EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, passes.center_id) a(code, member_id, admin_id, center_member_id) WHERE (a.center_member_id = passes.center_member_id)))):-;app.passes:issue_exhaust:w:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (q.operation = "issue_pass"::text) AND (q.actor_id = passes.issued_by) AND (passes.center_member_id = ((q.arguments ->> "center_member_id"::text))::uuid)))):-;app.passes:issue_insert:a:gym_command_exec:-:(EXISTS ( SELECT FROM (private.pending_commands q JOIN app.center_members m ON ((m.center_id = q.center_id))) WHERE ((q.center_id = passes.center_id) AND (q.operation = "issue_pass"::text) AND (q.actor_id = passes.issued_by) AND (m.id = passes.center_member_id) AND (m.status = "active"::text) AND (m.id = ((q.arguments ->> "center_member_id"::text))::uuid))));app.passes:issue_read:r:gym_command_exec:(EXISTS ( SELECT FROM private.pending_commands q WHERE ((q.center_id = passes.center_id) AND (q.operation = "issue_pass"::text) AND (q.actor_id = passes.issued_by) AND (passes.center_member_id = ((q.arguments ->> "center_member_id"::text))::uuid)))):-;app.passes:owned_pass:r:gym_history_read+gym_pass_read:((revoked_at IS NULL) AND (EXISTS ( SELECT FROM private.request_actor() r(user_id, session_id), LATERAL private.check_actor(r.user_id, r.session_id, "registered"::text, passes.center_id) a(code, member_id, admin_id, center_member_id) WHERE (a.center_member_id = passes.center_member_id)))):-;app.passes:passes_notify_select:r:gym_notify:true:-;app.passes:past_name:r:gym_past_pass:((revoked_at IS NOT NULL) AND (EXISTS ( SELECT FROM app.bookings b WHERE ((b.center_id = passes.center_id) AND (b.center_member_id = passes.center_member_id) AND (b.pass_id = passes.id))))):-;app.push_devices:push_devices_device_write_delete:d:gym_device_write:true:-;app.push_devices:push_devices_device_write_insert:a:gym_device_write:-:(private.is_session_member(member_id) AND (session_id = ( SELECT ra.session_id FROM private.request_actor() ra(user_id, session_id))) AND (token_kind = "expo"::text));app.push_devices:push_devices_device_write_select:r:gym_device_write:true:-;app.push_devices:push_devices_device_write_update:w:gym_device_write:true:(private.is_session_member(member_id) AND (session_id = ( SELECT ra.session_id FROM private.request_actor() ra(user_id, session_id))));app.push_devices:push_devices_notify_select:r:gym_notify:true:-;app.push_outbox:push_outbox_notify_insert:a:gym_notify:-:((status = "pending"::text) AND (attempts = 0) AND (approved_attempt IS NULL) AND (lease_until IS NULL) AND (last_error_code IS NULL))
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
                  (select string_agg(pg_get_userbyid(r), '+' order by pg_get_userbyid(r) collate "C") from unnest(p.polroles) r) || ':' ||
                  translate(regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), '\s+', ' ', 'g'), '''', '"'),
                  ';' order by c.relnamespace::regnamespace::text collate "C", c.relname collate "C", p.polname collate "C") as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where c.oid::regclass::text = any (:'NEWTABLES'::text[])
    or p.polroles && array['gym_notify'::regrole::oid, 'gym_device_write'::regrole::oid] \gset
\warn ROWS|:n
\warn CHECK|C11|postgres|새 표 제약(표:이름:종류, FK 는 >참조 표/삭제 동작). 14~19 의 센터 단일 FK(04:28)는 후속 마이그레이션 20261217181423 이 더함. 21 의 14 FK(20 FK 는 아직 없음)|ALLOW:app.booking_events:booking_events_actor_check:c,app.booking_events:booking_events_admin_fkey:f>app.center_admins/r,app.booking_events:booking_events_attendance_check:c,app.booking_events:booking_events_booking_fkey:f>app.bookings/r,app.booking_events:booking_events_booking_id_event_no_key:u,app.booking_events:booking_events_center_id_fkey:f>app.centers/r,app.booking_events:booking_events_event_kind_check:c,app.booking_events:booking_events_event_no_check:c,app.booking_events:booking_events_new_pass_fkey:f>app.passes/r,app.booking_events:booking_events_old_pass_fkey:f>app.passes/r,app.booking_events:booking_events_pkey:p,app.booking_events:booking_events_reason_check:c,app.booking_events:booking_events_status_check:c,app.booking_events:booking_events_transition_check:c,app.bookings:bookings_attendance_check:c,app.bookings:bookings_attendance_set_check:c,app.bookings:bookings_center_id_center_member_id_id_key:u,app.bookings:bookings_center_id_fkey:f>app.centers/r,app.bookings:bookings_center_id_pass_id_id_key:u,app.bookings:bookings_checked_by_fkey:f>app.center_admins/r,app.bookings:bookings_class_fkey:f>app.classes/r,app.bookings:bookings_close_pair_check:c,app.bookings:bookings_close_reason_check:c,app.bookings:bookings_close_reason_status_check:c,app.bookings:bookings_confirm_pair_check:c,app.bookings:bookings_confirmed_via_check:c,app.bookings:bookings_pass_fkey:f>app.passes/r,app.bookings:bookings_pkey:p,app.bookings:bookings_reminder_check:c,app.bookings:bookings_state_check:c,app.bookings:bookings_status_check:c,app.bookings:bookings_wait_no_check:c,app.bookings:bookings_wait_pair_check:c,app.notification_preferences:notification_preferences_kind_check:c,app.notification_preferences:notification_preferences_member_id_fkey:f>app.members/c,app.notification_preferences:notification_preferences_pkey:p,app.notifications:notifications_center_id_fkey:f>app.centers/r,app.notifications:notifications_class_fkey:f>app.classes/r,app.notifications:notifications_member_id_fkey:f>app.members/c,app.notifications:notifications_pass_fkey:f>app.passes/r,app.pass_class_types:pass_class_types_center_id_fkey:f>app.centers/r,app.pass_class_types:pass_class_types_class_type_fkey:f>app.class_types/r,app.pass_class_types:pass_class_types_pass_fkey:f>app.passes/r,app.pass_class_types:pass_class_types_pkey:p,app.pass_holds:pass_holds_admin_check:c,app.pass_holds:pass_holds_admin_fkey:f>app.center_admins/r,app.pass_holds:pass_holds_center_id_fkey:f>app.centers/r,app.pass_holds:pass_holds_center_id_pass_id_id_key:u,app.pass_holds:pass_holds_effective_end_check:c,app.pass_holds:pass_holds_end_check:c,app.pass_holds:pass_holds_ended_by_check:c,app.pass_holds:pass_holds_pass_fkey:f>app.passes/r,app.pass_holds:pass_holds_period_check:c,app.pass_holds:pass_holds_pkey:p,app.pass_ledger:pass_ledger_actor_check:c,app.pass_ledger:pass_ledger_admin_fkey:f>app.center_admins/r,app.pass_ledger:pass_ledger_booking_fkey:f>app.bookings/r,app.pass_ledger:pass_ledger_cause_check:c,app.pass_ledger:pass_ledger_center_id_fkey:f>app.centers/r,app.pass_ledger:pass_ledger_delta_check:c,app.pass_ledger:pass_ledger_end_check:c,app.pass_ledger:pass_ledger_entry_no_check:c,app.pass_ledger:pass_ledger_hold_fkey:f>app.pass_holds/r,app.pass_ledger:pass_ledger_kind_check:c,app.pass_ledger:pass_ledger_pass_fkey:f>app.passes/r,app.pass_ledger:pass_ledger_pass_id_entry_no_key:u,app.pass_ledger:pass_ledger_pkey:p,app.pass_ledger:pass_ledger_reason_check:c,app.passes:passes_cancels_check:c,app.passes:passes_center_id_center_member_id_id_key:u,app.passes:passes_center_id_fkey:f>app.centers/r,app.passes:passes_center_id_id_key:u,app.passes:passes_exhausted_check:c,app.passes:passes_hold_days_check:c,app.passes:passes_holds_check:c,app.passes:passes_issued_by_fkey:f>app.center_admins/r,app.passes:passes_kind_check:c,app.passes:passes_limit_p0_check:c,app.passes:passes_member_fkey:f>app.center_members/r,app.passes:passes_period_check:c,app.passes:passes_pkey:p,app.passes:passes_uses_check:c,app.push_devices:push_devices_member_id_fkey:f>app.members/c,app.push_devices:push_devices_member_id_id_key:u,app.push_devices:push_devices_member_id_session_id_key:u,app.push_devices:push_devices_pkey:p,app.push_devices:push_devices_platform_check:c,app.push_devices:push_devices_token_key:u,app.push_devices:push_devices_token_kind_check:c,app.push_devices:push_devices_token_not_blank:c,app.push_outbox:push_outbox_approved_check:c,app.push_outbox:push_outbox_attempts_check:c,app.push_outbox:push_outbox_device_fkey:f>app.push_devices/c,app.push_outbox:push_outbox_lease_check:c,app.push_outbox:push_outbox_notification_fkey:f>app.notifications/c,app.push_outbox:push_outbox_notification_id_device_id_key:u,app.push_outbox:push_outbox_pkey:p,app.push_outbox:push_outbox_status_check:c
select string_agg(conrelid::regclass::text || ':' || conname || ':' || contype::text ||
                  case when contype = 'f' then '>' || confrelid::regclass::text || '/' || confdeltype::text else '' end,
                  ',' order by conrelid::regclass::text collate "C", conname collate "C") as n
  from pg_constraint where conrelid::regclass::text = any (:'NEWTABLES'::text[])
    or (conrelid = 'app.notifications'::regclass and contype = 'f') \gset
\warn ROWS|:n
\warn CHECK|C12|postgres|새 표의 제약 밖 인덱스(이름:정의 요지, 작은따옴표는 큰따옴표로)|ALLOW:app.bookings_center_member_id_status_class_id_idx:(center_member_id, status, class_id);app.bookings_class_id_status_wait_no_idx:(class_id, status, wait_no);app.bookings_class_wait_no_key:(class_id, wait_no) WHERE (wait_no IS NOT NULL);app.bookings_member_class_key:(center_member_id, class_id) WHERE (status = ANY (ARRAY["waiting"::text, "confirmed"::text]));app.bookings_pass_id_status_class_id_idx:(pass_id, status, class_id);app.pass_holds_pass_id_effective_end_idx:(pass_id, effective_end) WHERE (cancelled_at IS NULL);app.pass_ledger_booking_kind_key:(booking_id, kind) WHERE (kind = ANY (ARRAY["debit"::text, "refund"::text, "cancel_use"::text]));app.pass_ledger_issue_key:(pass_id) WHERE (kind = "issue"::text);app.passes_center_member_id_ends_on_idx:(center_member_id, ends_on);app.passes_ends_on_idx:(ends_on) WHERE (revoked_at IS NULL);app.push_outbox_device_id_idx:(device_id);app.push_outbox_lease_until_idx:(lease_until) WHERE (status = "sending"::text);app.push_outbox_status_available_at_idx:(status, available_at)
select string_agg(i.indexrelid::regclass::text || ':' || translate(regexp_replace(pg_get_indexdef(i.indexrelid), '^.* USING btree ', ''), '''', '"'), ';'
                  order by i.indexrelid::regclass::text collate "C") as n
  from pg_index i where i.indrelid::regclass::text = any (:'NEWTABLES'::text[])
   and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid) \gset
\warn ROWS|:n
\warn CHECK|C13|postgres|새 표 트리거(공통 시각은 변경형 6개만)·updated_at 이 없는 새 표(추가형 15·18·19)|ALLOW:app.bookings.bookings_set_row_timestamps,app.notification_preferences.notification_preferences_set_row_timestamps,app.pass_holds.pass_holds_set_row_timestamps,app.passes.passes_set_row_timestamps,app.push_devices.push_devices_set_row_timestamps,app.push_outbox.push_outbox_set_row_timestamps|app.booking_events,app.pass_class_types,app.pass_ledger
select (select string_agg(tgrelid::regclass::text || '.' || tgname, ',' order by tgrelid::regclass::text collate "C")
          from pg_trigger where not tgisinternal and tgrelid::regclass::text = any (:'NEWTABLES'::text[])) || '|' ||
       (select string_agg(c.oid::regclass::text, ',' order by c.oid::regclass::text collate "C") from pg_class c
         where c.oid::regclass::text = any (:'NEWTABLES'::text[])
           and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'updated_at' and not a.attisdropped)) as n \gset
\warn ROWS|:n
\warn CHECK|C14|postgres|전역 PUBLIC EXECUTE 회수 기본값을 가진 gym 역할 수(B1 역할 포함 32개)|ALLOW:32
select count(*) as n from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) like 'gym\_%' and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
   and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0) \gset
\warn ROWS|:n
\warn CHECK|C15|postgres|노출 경로 없음: anon·authenticated·service_role 의 새 표 네 동작 권한 수, core 새 함수 EXECUTE 수, 스키마 app·core USAGE|ALLOW:0|0|anon:false:false,authenticated:false:false,service_role:false:false
select (select count(*) from unnest(:'NEWTABLES'::text[]) t, unnest(array['anon', 'authenticated', 'service_role']) r,
               unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) op where has_table_privilege(r, t, op)) || '|' ||
       (select count(*) from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
         where p.pronamespace = 'core'::regnamespace and p.proname in ('notify', 'apply_ledger', 'record_booking_event', 'expire_due_waits')
           and has_function_privilege(r, p.oid, 'EXECUTE')) || '|' ||
       (select string_agg(r || ':' || has_schema_privilege(r, 'app', 'usage') || ':' || has_schema_privilege(r, 'core', 'usage'), ',' order by r)
          from unnest(array['anon', 'authenticated', 'service_role']) r) as n \gset
\warn ROWS|:n
\warn CHECK|C16|postgres|core 새 함수 EXECUTE 를 가진 역할(소유자 외). 작업 7 마감 정리와 작업 9 원장 허용|ALLOW:core.apply_ledger=gym_command_exec,core.expire_due_waits=gym_command_exec,core.notify=gym_command_exec,core.record_booking_event=gym_command_exec
select string_agg(p.oid::regproc::text || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee) collate "C")
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '-'), ',' order by p.proname) as n
  from pg_proc p where p.pronamespace = 'core'::regnamespace and p.proname in ('notify', 'apply_ledger', 'record_booking_event', 'expire_due_waits') \gset
\warn ROWS|:n
\warn CHECK|C17|postgres|api 스키마 함수 목록(작업 6 은 register_device 하나 추가)|ALLOW:approve_join,book_class,cancel_booking,cancel_wait,complete_signup,get_approved_link,get_calendar,get_center_member,get_class_options,get_class_roster,get_command_result,get_pass_history,is_registered,issue_pass,join_waitlist,list_classes,list_join_requests,list_link_candidates,list_my_bookings,list_my_centers,list_notifications,list_passes,process_command,register_device,request_join,search_centers,signup_status,update_profile
select string_agg(proname, ',' order by proname) as n from pg_proc where pronamespace = 'api'::regnamespace \gset
\warn ROWS|:n
\warn CHECK|C18|postgres|우리 스키마 CREATE 보유(소유자 외 0, 임시 CREATE 회수)|ALLOW:api=-,app=-,core=-,private=-
select string_agg(nspname || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee), '+') from aclexplode(nspacl) a
                    where a.privilege_type = 'CREATE' and a.grantee <> nspowner), '-'), ',' order by nspname) as n
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') \gset
\warn ROWS|:n
\warn CHECK|C19|postgres|새 역할의 스키마 USAGE(gym_notify: app·core·private, gym_device_write: app·private)|ALLOW:gym_device_write=app+private,gym_notify=app+core+private
select string_agg(r || '=' || (select string_agg(s, '+' order by s) from unnest(array['api', 'app', 'core', 'private']) s where has_schema_privilege(r, s, 'usage')), ',' order by r) as n
  from unnest(:'NEWROLES'::text[]) r \gset
\warn ROWS|:n
\warn CHECK|C20|postgres|core.notify 본문에 토큰·auth 스키마·점유 열 참조 없음(06:338), register 본문에 auth 직접 참조 없음|ALLOW:false|false|false|false
select (prosrc ~* 'token') || '|' || (prosrc ~* '\mauth\.') || '|' || (prosrc ~* '(lease_until|approved_attempt|attempts\s*=)') || '|' ||
       (select prosrc ~* '\mauth\.' from pg_proc where oid = 'private.register_device_from_session(text,text,boolean,uuid)'::regprocedure) as n
  from pg_proc where oid = 'core.notify(uuid,uuid,text,uuid,text,uuid,uuid,uuid)'::regprocedure \gset
\warn ROWS|:n
\warn CHECK|C21|postgres|register_device 본문 순서(05:290): 요청 키 < 기존 결과 < 01 잠금 < 재검사 < 토큰 잠금(72003) < 23 행 잠금 < 삭제·삽입 < 25|ALLOW:true
select (strpos(s, 'lock_request_key') < strpos(s, 'resolve_result')
        and strpos(s, 'resolve_result') < strpos(s, 'from app.members m where m.id = v_member for no key update')
        and strpos(s, 'for no key update') < strpos(s, 'pg_advisory_xact_lock(72003')
        and strpos(s, 'pg_advisory_xact_lock(72003') < strpos(s, 'order by d.id for update')
        and strpos(s, 'order by d.id for update') < strpos(s, 'delete from app.push_devices')
        and strpos(s, 'delete from app.push_devices') < strpos(s, 'insert into app.command_results'))::text as n
  from (select prosrc s from pg_proc where oid = 'private.register_device_from_session(text,text,boolean,uuid)'::regprocedure) x \gset
\warn ROWS|:n
\warn CHECK|C22|postgres|RPC 계약(인자 이름·형식·반환·DEFINER·휘발성)과 진입점|ALLOW:register_device(token text, platform text, reset boolean, request_id uuid)jsonb/false/v>gym_device_write/true/v
select p.proname || '(' || pg_get_function_arguments(p.oid) || ')' || pg_get_function_result(p.oid) || '/' || p.prosecdef || '/' || p.provolatile::text
       || '>' || (select pg_get_userbyid(q.proowner) || '/' || q.prosecdef || '/' || q.provolatile::text from pg_proc q
                   where q.oid = 'private.register_device_from_session(text,text,boolean,uuid)'::regprocedure) as n
  from pg_proc p where p.oid = 'api.register_device(text,text,boolean,uuid)'::regprocedure \gset
\warn ROWS|:n
\warn CHECK|C23|postgres|시험 객체 잔여(gtj6_* 역할·정책)|ALLOW:0|0
select (select count(*) from pg_roles where rolname like 'gtj6\_%') || '|' || (select count(*) from pg_policy where polname like 'gtj6\_%') as n \gset
\warn ROWS|:n
\warn CHECK|C24|postgres|04:28 전수: 우리 스키마(api·app·core·private)에서 center_id 열을 가진 모든 표(26 pending_commands 는 사본이라 제외)에 centers(id) 단일 FK(ON DELETE RESTRICT·갱신 전파 없음)가 있음. 검사한 표 14개 이상·없는 표 목록|ALLOW:true|-
select ((select count(*) from pg_class c where c.relkind in ('r', 'p')
          and c.relnamespace in ('api'::regnamespace, 'app'::regnamespace, 'core'::regnamespace, 'private'::regnamespace)
          and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'center_id' and not a.attisdropped)) >= 14)::text
       || '|' || coalesce((select string_agg(c.oid::regclass::text, ',' order by c.oid::regclass::text collate "C")
                             from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'center_id' and not a.attisdropped
                            where c.relkind in ('r', 'p')
                              and c.relnamespace in ('api'::regnamespace, 'app'::regnamespace, 'core'::regnamespace, 'private'::regnamespace)
                              and c.oid::regclass::text <> 'private.pending_commands'
                              and not exists (select 1 from pg_constraint k
                                               where k.conrelid = c.oid and k.contype = 'f' and k.confrelid = 'app.centers'::regclass
                                                 and k.conkey = array[a.attnum]::int2[]
                                                 and k.confkey = array[(select attnum from pg_attribute where attrelid = 'app.centers'::regclass and attname = 'id')]::int2[]
                                                 and k.confdeltype = 'r' and k.confupdtype = 'a')), '-') as n \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|P|역할별|허용·거절(자동 커밋 문장, 시험 데이터 없음)
-- =====================================================================================
\warn CHECK|P01|anon|32 RPC(회원 즉시)|DENY:42501:permission denied for function register_device
set role anon; select api.register_device(:'TD1', 'ios', false, :'R1'); reset role;
\warn CHECK|P02|authenticated|32 진입점 직접 호출도 같은 세션 검사(요청 문맥 없음)|ALLOW:ERR:SESSION_INVALID:false
set role authenticated; select :E as n from (select private.register_device_from_session(:'TD1', 'ios', false, :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|P03|authenticated|14 수강권 직접 조회(app 스키마 비노출)|DENY:42501:permission denied for schema app
set role authenticated; select count(*) from app.passes; reset role;
\warn CHECK|P04|authenticated|core.notify 직접 호출|DENY:42501:permission denied for schema core
set role authenticated; select core.notify(:'C1', :'N1', 'booked', :'B1', null, :'L1', null, null); reset role;
\warn CHECK|P05|authenticated|발송 대상 판정 함수 직접 호출|DENY:42501:permission denied for function member_session_valid
set role authenticated; select private.member_session_valid(:'N1', :'S1'); reset role;
\warn CHECK|P06|gym_notify|23 토큰 열 조회(생성 전용은 토큰 금지, 06:338)|DENY:42501:permission denied for table push_devices
set role gym_notify; select token from app.push_devices; reset role;
\warn CHECK|P07|gym_notify|24 갱신(점유·발송 권한 없음)|DENY:42501:permission denied for table push_outbox
set role gym_notify; update app.push_outbox set status = 'sending' where false; reset role;
\warn CHECK|P08|gym_notify|21 본문(title) 조회(생성은 추가만, 읽기는 중복 키 열만)|DENY:42501:permission denied for table notifications
set role gym_notify; select title from app.notifications; reset role;
\warn CHECK|P09|gym_notify|21 삭제|DENY:42501:permission denied for table notifications
set role gym_notify; delete from app.notifications where false; reset role;
\warn CHECK|P10|gym_notify|14 잔여 조회(원인 판정 열 밖)|DENY:42501:permission denied for table passes
set role gym_notify; select remaining_uses from app.passes; reset role;
\warn CHECK|P11|gym_notify|core.apply_ledger 실행(원장은 상속 함수, 실행 권한 없음)|DENY:42501:permission denied for function apply_ledger
set role gym_notify; select core.apply_ledger('system', null, 'debit', null, null, 'debit', null, null::app.passes, null::app.passes); reset role;
\warn CHECK|P12|gym_device_write|24 조회(기기 등록은 발송 대기 직접 접근 없음, FK 연쇄로만 삭제)|DENY:42501:permission denied for table push_outbox
set role gym_device_write; select count(*) from app.push_outbox; reset role;
\warn CHECK|P13|gym_device_write|21 추가|DENY:42501:permission denied for table notifications
set role gym_device_write; insert into app.notifications (member_id, center_id, kind, event_key, title, body) values (:'N1', :'C1', 'disconnected', 'x', 'x', 'x'); reset role;
\warn CHECK|P14|gym_device_write|core.notify 실행|DENY:42501:permission denied for schema core
set role gym_device_write; select core.notify(:'C1', :'N1', 'booked', :'B1', null, :'L1', null, null); reset role;
\warn CHECK|P15|gym_device_write|01 프로필 열(name) 조회|DENY:42501:permission denied for table members
set role gym_device_write; select name from app.members; reset role;
\warn CHECK|P16|gym_member_read|23 조회(본인 조회 소유자는 기기 접근 없음)|DENY:42501:permission denied for table push_devices
set role gym_member_read; select count(id) from app.push_devices; reset role;
\warn CHECK|P17|gym_member_write|23 쓰기(개인 변경 소유자와 기기 등록 소유자 분리)|DENY:42501:permission denied for table push_devices
set role gym_member_write; delete from app.push_devices where false; reset role;
\warn CHECK|P18|gym_actor_check|22 조회(검사 소유자는 설정 접근 없음)|DENY:42501:permission denied for table notification_preferences
set role gym_actor_check; select count(*) from app.notification_preferences; reset role;
\warn CHECK|P19|gym_admin_read|17 예약 조회(관리자 조회 소유자는 예약 권한 없음, 작업 10 전)|DENY:42501:permission denied for table bookings
set role gym_admin_read; select count(id) from app.bookings; reset role;

-- =====================================================================================
\warn SECTION|N|gtj6_exec|core.notify 알림 내역과 적격 기기별 발송 대기(한 거래, 롤백)
-- =====================================================================================
begin;
\ir j6-setup.sql
\warn CHECK|N00|postgres|준비: 발급 원장 9건(issue)·예약 15건·사건 15건·차감 원장(확정 횟수제 8건)|ALLOW:9|15|15|8
select (select count(*) from app.pass_ledger where kind = 'issue' and center_id in (:'C1', :'C2')) || '|' ||
       (select count(*) from app.bookings where center_id = :'C1') || '|' ||
       (select count(*) from app.booking_events where center_id = :'C1' and event_kind = 'create') || '|' ||
       (select count(*) from app.pass_ledger where kind = 'debit' and center_id = :'C1') as n \gset
\warn ROWS|:n
\warn CHECK|N01|gtj6_exec|booked(N1·B1): 21 한 건(종류·키·제목·본문·회차·수업일·권 없음·미읽음)과 적격 기기 V1·V1B 의 24 두 건(pending·0·현재)|ALLOW:true|true|2|V1,V1B|pending:0:true
set local role gtj6_exec; select core.notify(:'C1', :'N1', 'booked', :'B1', null, :'L1', null, null)::text as f1 \gset
reset role;
select (select (kind = 'booked' and event_key = 'booked:' || :'B1' and title = '예약 확정' and body = pg_temp.gtj6_when(:'L1')
                and class_id = :'L1' and class_date = ((select starts_at from app.classes where id = :'L1') at time zone 'Asia/Seoul')::date
                and pass_id is null and registration_result is null and push_before is null and announcement_id is null and read_at is null
                and center_id = :'C1' and updated_at = created_at)::text from app.notifications where id = :'f1') || '|' ||
       (select (count(*) = 1)::text from app.notifications where member_id = :'N1') || '|' ||
       (select count(*) from app.push_outbox where notification_id = :'f1') || '|' ||
       (select string_agg(case device_id when :'V1' then 'V1' when :'V1B' then 'V1B' else 'other' end, ',' order by device_id) from app.push_outbox where notification_id = :'f1') || '|' ||
       (select string_agg(distinct status || ':' || attempts || ':' || (available_at <= clock_timestamp() and approved_attempt is null and lease_until is null and last_error_code is null and member_id = :'N1'), ',')
          from app.push_outbox where notification_id = :'f1') as n \gset
\warn ROWS|:n
\warn CHECK|N02|gtj6_exec|같은 원인 재호출(event_key 중복): 기존 F 만, 21·24 새로 없음|ALLOW:true|1|2
set local role gtj6_exec; select core.notify(:'C1', :'N1', 'booked', :'B1', null, :'L1', null, null)::text as f1b \gset
reset role;
select (:'f1b' = :'f1')::text || '|' || (select count(*) from app.notifications where member_id = :'N1') || '|' ||
       (select count(*) from app.push_outbox where notification_id = :'f1') as n \gset
\warn ROWS|:n
\warn CHECK|N03|gtj6_exec|전체 OFF(N2·push_enabled=false): 21 은 생성, 24 0건(05:327, 02:667)|ALLOW:1|0
set local role gtj6_exec; select core.notify(:'C1', :'N2', 'booked', :'B2', null, :'L1', null, null)::text as f2 \gset
reset role;
select (select count(*) from app.notifications where id = :'f2') || '|' || (select count(*) from app.push_outbox where notification_id = :'f2') as n \gset
\warn ROWS|:n
\warn CHECK|N04|gtj6_exec|종류 OFF(N3·22 booked=false): booked 는 24 0건, 같은 회원의 다른 종류(wait_ended, 22 누락=켜짐)는 24 한 건|ALLOW:0|1
set local role gtj6_exec; select core.notify(:'C1', :'N3', 'booked', :'B3', null, :'L1', null, null)::text as f3 \gset
reset role;
set local role gtj6_exec;
update app.bookings set status = 'cancelled', closed_at = now(), close_reason = 'admin_cancel' where id = :'BC3';
select core.notify(:'C1', :'N3', 'wait_ended', :'BC3', null, :'L3', null, null)::text as f3w \gset
reset role;
select (select count(*) from app.push_outbox where notification_id = :'f3') || '|' || (select count(*) from app.push_outbox where notification_id = :'f3w') as n \gset
\warn ROWS|:n
\warn CHECK|N05|gtj6_exec|미등록(N4, 기기 0대): 21 은 생성, 24 0건(08:25 증거)|ALLOW:1|0|0
set local role gtj6_exec; select core.notify(:'C1', :'N4', 'booked', :'B4', null, :'L1', null, null)::text as f4 \gset
reset role;
select (select count(*) from app.notifications where id = :'f4') || '|' || (select count(*) from app.push_outbox where notification_id = :'f4') || '|' ||
       (select count(*) from app.push_devices where member_id = :'N4') as n \gset
\warn ROWS|:n
\warn CHECK|N06|gtj6_exec|끝난 세션(N5·S5X 미러에 없음)과 25 종료 표식 세션(N6·S6)의 기기: 24 0건|ALLOW:0|0
set local role gtj6_exec;
select core.notify(:'C1', :'N5', 'booked', :'B5', null, :'L1', null, null)::text as f5 \gset
select core.notify(:'C1', :'N6', 'booked', :'B6', null, :'L1', null, null)::text as f6 \gset
reset role;
select (select count(*) from app.push_outbox where notification_id = :'f5') || '|' || (select count(*) from app.push_outbox where notification_id = :'f6') as n \gset
\warn ROWS|:n
\warn CHECK|N07|gtj6_exec|비활성(N7·08 disconnected)의 일반 알림: NULL·21 0건·24 0건(05:312)|ALLOW:null|0
set local role gtj6_exec; select coalesce(core.notify(:'C1', :'N7', 'booked', :'B7', null, :'L1', null, null)::text, 'null') as f7 \gset
reset role;
select :'f7' || '|' || (select count(*) from app.notifications where member_id = :'N7') as n \gset
\warn ROWS|:n
\warn CHECK|N08|gtj6_exec|registration approved(N8, 08 없음 = 연결 예외): 제목·본문(startup-api-matrix.md:115 꼴)·결과·참조 없음|ALLOW:true
set local role gtj6_exec; select core.notify(:'C1', :'N8', 'registration', :'E1', 'approved', null, null, null)::text as f8a \gset
reset role;
select (kind = 'registration' and event_key = 'registration:' || :'E1' and title = '등록 승인' and body = 'gtj6 새벽 등록이 승인됐어요.'
        and registration_result = 'approved' and class_id is null and class_date is null and pass_id is null)::text as n
  from app.notifications where id = :'f8a' \gset
\warn ROWS|:n
\warn CHECK|N09|gtj6_exec|registration rejected(N8·C2): K13 확정 문구(copy.md:569)|ALLOW:등록 거절|gtj6 노을 등록이 거절됐어요.|rejected
set local role gtj6_exec; select core.notify(:'C2', :'N8', 'registration', :'E2', 'rejected', null, null, null)::text as f8r \gset
reset role;
select title || '|' || body || '|' || registration_result as n from app.notifications where id = :'f8r' \gset
\warn ROWS|:n
\warn CHECK|N10|gtj6_exec|registration 의 원인(06 결정) 없음(N1 은 C1 신청 없음)|DENY:GT500:등록 결과의 원인
set local role gtj6_exec; savepoint n10; select core.notify(:'C1', :'N1', 'registration', :'E3', 'approved', null, null, null);
rollback to savepoint n10; reset role;
\warn CHECK|N11|gtj6_exec|disconnected(N7·08 disconnected, 연결 예외): 생성과 임시 문구|ALLOW:연결 해제|gtj6 새벽 연결이 해제됐어요.|0
set local role gtj6_exec; select core.notify(:'C1', :'N7', 'disconnected', :'E3', null, null, null, null)::text as f7d \gset
reset role;
select title || '|' || body || '|' || (select count(*) from app.push_outbox where notification_id = :'f7d') as n from app.notifications where id = :'f7d' \gset
\warn ROWS|:n
\warn CHECK|N12|gtj6_exec|disconnected 원인 없음(N1 은 C1 active)|DENY:GT500:해제 원인
set local role gtj6_exec; savepoint n12; select core.notify(:'C1', :'N1', 'disconnected', :'E3', null, null, null, null);
rollback to savepoint n12; reset role;
\warn CHECK|N13|gtj6_exec|class_cancelled(폐강 L3 의 확정 회원 N1): 21 과 기기 2대 24|ALLOW:수업 폐강|true|2
set local role gtj6_exec; select core.notify(:'C1', :'N1', 'class_cancelled', :'L3', null, :'L3', null, null)::text as f1c \gset
reset role;
select title || '|' || (body = pg_temp.gtj6_when(:'L3') || ' 수업이 폐강됐어요.')::text || '|' || (select count(*) from app.push_outbox where notification_id = :'f1c') as n
  from app.notifications where id = :'f1c' \gset
\warn ROWS|:n
\warn CHECK|N14|gtj6_exec|폐강되지 않은 회차(L1)의 class_cancelled|DENY:GT500:폐강되지 않은 회차
set local role gtj6_exec; savepoint n14; select core.notify(:'C1', :'N1', 'class_cancelled', :'L1', null, :'L1', null, null);
rollback to savepoint n14; reset role;
\warn CHECK|N15|gtj6_exec|폐강 회차에 예약·대기가 없는 회원(N4)의 class_cancelled|DENY:GT500:수신자의 예약·대기가 없음
set local role gtj6_exec; savepoint n15; select core.notify(:'C1', :'N4', 'class_cancelled', :'L3', null, :'L3', null, null);
rollback to savepoint n15; reset role;
select id::text as lp1 from app.pass_ledger where pass_id = :'P1' and kind = 'issue' \gset
select id::text as lp8 from app.pass_ledger where pass_id = :'P8' and kind = 'issue' \gset
select id::text as ld1 from app.pass_ledger where pass_id = :'P1' and kind = 'debit' and booking_id = :'B1' \gset
select ((now() at time zone 'Asia/Seoul')::date-1)::text j9start,((now() at time zone 'Asia/Seoul')::date+30)::text j9end \gset
\warn CHECK|N16|gtj6_exec|pass_issued(N1·P1 발급 원장, 받침 있는 이름): 제목·본문(copy.md:640 꼴)·권 참조·24 두 건|ALLOW:새 수강권|그룹 10회권이 등록됐어요. 횟수권 10회 (:j9start ~ :j9end)|true|2
set local role gtj6_exec; select core.notify(:'C1', :'N1', 'pass_issued', :'lp1', null, null, :'P1', null)::text as f1p \gset
reset role;
select title || '|' || body || '|' || (pass_id = :'P1' and class_id is null and event_key = 'pass_issued:' || :'lp1')::text || '|' ||
       (select count(*) from app.push_outbox where notification_id = :'f1p') as n from app.notifications where id = :'f1p' \gset
\warn ROWS|:n
select ((now() at time zone 'Asia/Seoul')::date-1)::text j9start,((now() at time zone 'Asia/Seoul')::date+30)::text j9end \gset
\warn CHECK|N17|gtj6_exec|pass_issued(받침 없는 이름 "1개월 자유권"): 조사 이|ALLOW:1개월 자유권이 등록됐어요. 기간권 무제한 (:j9start ~ :j9end)
set local role gtj6_exec; select core.notify(:'C1', :'N1', 'pass_issued', :'lp8', null, null, :'P8', null)::text as f1p8 \gset
reset role;
select body as n from app.notifications where id = :'f1p8' \gset
\warn ROWS|:n
\warn CHECK|N18|gtj6_exec|pass_changed 원인이 차감(debit) 원장|DENY:GT500:수강권 원인(19)
set local role gtj6_exec; savepoint n18; select core.notify(:'C1', :'N1', 'pass_changed', :'ld1', null, null, :'P1', null);
rollback to savepoint n18; reset role;
\warn CHECK|N19|gtj6_exec|원인 예약의 회원이 수신자와 다름(B1 은 N1, 수신자 N2)|DENY:GT500:수신자와 다름
set local role gtj6_exec; savepoint n19; select core.notify(:'C1', :'N2', 'booked', :'B1', null, :'L1', null, null);
rollback to savepoint n19; reset role;
\warn CHECK|N20|gtj6_exec|종류와 예약 상태 불일치(B1 은 member 확정인데 promoted)|DENY:GT500:예약 상태가 맞지 않음
set local role gtj6_exec; savepoint n20; select core.notify(:'C1', :'N1', 'promoted', :'B1', null, :'L1', null, null);
rollback to savepoint n20; reset role;
\warn CHECK|N21|gtj6_exec|회차 참조 누락(booked 에 class_id 없음)|DENY:22023:참조 묶음
set local role gtj6_exec; savepoint n21; select core.notify(:'C1', :'N1', 'booked', :'B1', null, null, null, null);
rollback to savepoint n21; reset role;
\warn CHECK|N22|gtj6_exec|이 단계에서 지원하지 않는 종류 class_reminder(S2 전용, 인계)|DENY:22023:지원하지 않는 종류
set local role gtj6_exec; savepoint n22; select core.notify(:'C1', :'N1', 'class_reminder', :'B1', null, :'L1', null, null);
rollback to savepoint n22; reset role;
\warn CHECK|N23|gtj6_exec|지원하지 않는 종류 announcement(20 없음)·pass_expiring(S2 전용)|DENY:22023:지원하지 않는 종류
set local role gtj6_exec; savepoint n23; select core.notify(:'C1', :'N1', 'announcement', :'E1', null, null, null, :'E1');
rollback to savepoint n23; reset role;
\warn CHECK|N24|gtj6_exec|원인 회차가 다름(BC1 의 회차는 L3, 인자 L2. 같은 원인 키의 기존 F 가 없는 원인으로 시험)|DENY:GT500:회차가 다름
set local role gtj6_exec; savepoint n24; select core.notify(:'C1', :'N1', 'booked', :'BC1', null, :'L2', null, null);
rollback to savepoint n24; reset role;
\warn CHECK|N25|gym_notify|21 직접 추가 중 읽음 시각이 있는 새 행(read_at 열 INSERT 권한이 없어 먼저 거절, 정책 WITH CHECK read_at IS NULL 은 이중 방어)|DENY:42501:permission denied for table notifications
savepoint n25; set local role gym_notify;
insert into app.notifications (member_id, center_id, kind, event_key, title, body, read_at) values (:'N1', :'C1', 'disconnected', 'gtj6:x', 'x', 'x', now());
rollback to savepoint n25;
\warn CHECK|N26|gym_notify|24 직접 추가 중 pending 이 아닌 새 행(정책 WITH CHECK)|DENY:42501:permission denied for table push_outbox
savepoint n26; set local role gym_notify;
insert into app.push_outbox (member_id, notification_id, device_id, available_at, status) values (:'N1', :'f1', :'V1', now(), 'sent');
rollback to savepoint n26;
\warn CHECK|N27|gtj6_exec|발송 대기의 수신자·알림·기기 일치(24.member_id = 21.member_id = 23.member_id, 전 행)|ALLOW:0
select count(*) as n from app.push_outbox o join app.notifications f on f.id = o.notification_id join app.push_devices d on d.id = o.device_id
 where not (o.member_id = f.member_id and f.member_id = d.member_id) \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|D|authenticated|32 register_device(요청 문맥 claims, 같은 거래)
-- =====================================================================================
-- N4(기기 없음)의 S4 에서 첫 등록 → 같은 R 재시도 → 정상 갱신 → reset 교체 → 인계 → 거절
select pg_temp.gtj6_claims(:'U4', :'S4') \g /dev/null
\warn CHECK|D01|authenticated|N4·S4 첫 등록(TD1, ios, reset=false) → V|ALLOW:OK:V
set local role authenticated; select :EV as n, j->'data'->>'device_id' as d1 from (select api.register_device(:'TD1', 'ios', false, :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|D02|postgres|23 한 행(N4·S4·TD1·ios·expo·등록 시각)·25 결과(member,N4,register_device,R1,OK,V, 해시 32바이트)|ALLOW:1|true|true
select (select count(*) from app.push_devices where member_id = :'N4') || '|' ||
       (select (id = :'d1' and session_id = :'S4' and token = :'TD1' and platform = 'ios' and token_kind = 'expo' and registered_at is not null)::text
          from app.push_devices where member_id = :'N4') || '|' ||
       (select (result_code = 'OK' and result_ref = :'d1' and octet_length(input_hash) = 32)::text from app.command_results
         where actor_kind = 'member' and actor_id = :'N4' and operation = 'register_device' and request_id = :'R1') as n \gset
\warn ROWS|:n
select registered_at::text as d1_at from app.push_devices where id = :'d1' \gset
\warn CHECK|D03|authenticated|같은 R·같은 입력 재시도: 같은 V, 23 불변(교체·갱신 재실행 없음)|ALLOW:true|true|1
set local role authenticated; select (j->'data'->>'device_id' = :'d1')::text as n1 from (select api.register_device(:'TD1', 'ios', false, :'R1') j) x \gset
reset role;
select :'n1' || '|' || (select (registered_at::text = :'d1_at')::text from app.push_devices where id = :'d1') || '|' ||
       (select count(*) from app.push_devices where member_id = :'N4') as n \gset
\warn ROWS|:n
\warn CHECK|D04|authenticated|같은 R·다른 입력(토큰 TD2): REQUEST_CONFLICT, 23 불변|ALLOW:ERR:REQUEST_CONFLICT:false|true
set local role authenticated; select :E as n1 from (select api.register_device(:'TD2', 'ios', false, :'R1') j) x \gset
reset role;
select :'n1' || '|' || (select (token = :'TD1')::text from app.push_devices where member_id = :'N4') as n \gset
\warn ROWS|:n
-- 24 하나를 만들어 둔다(교체 때 종속 24 삭제·21 유지 확인)
set local role gtj6_exec; select core.notify(:'C1', :'N4', 'pass_issued', id, null, null, :'P4', null)::text as f4p from app.pass_ledger where pass_id = :'P4' and kind = 'issue' \gset
reset role;
\warn CHECK|D05|authenticated|새 R·같은 N·S·토큰·reset=false(정상 갱신): V 유지, platform 갱신, registered_at 이전과 다름, 24 유지|ALLOW:true|android|true|1
set local role authenticated; select (j->'data'->>'device_id' = :'d1')::text as n1 from (select api.register_device(:'TD1', 'android', false, :'R2') j) x \gset
reset role;
select :'n1' || '|' || (select platform || '|' || (registered_at > :'d1_at'::timestamptz)::text from app.push_devices where id = :'d1') || '|' ||
       (select count(*) from app.push_outbox where notification_id = :'f4p' and device_id = :'d1') as n \gset
\warn ROWS|:n
\warn CHECK|D06|authenticated|새 R·reset=true(같은 토큰): 새 V, 옛 V 와 종속 24 삭제, 21 유지(05:290)|ALLOW:OK:V|true|0|0|1|1
set local role authenticated; select :EV as n1, j->'data'->>'device_id' as d2 from (select api.register_device(:'TD1', 'android', true, :'R3') j) x \gset
reset role;
select :'n1' || '|' || (:'d2' <> :'d1')::text || '|' || (select count(*) from app.push_devices where id = :'d1') || '|' ||
       (select count(*) from app.push_outbox where device_id = :'d1') || '|' || (select count(*) from app.notifications where id = :'f4p') || '|' ||
       (select count(*) from app.push_devices where member_id = :'N4') as n \gset
\warn ROWS|:n
\warn CHECK|D07|authenticated|같은 N·S 에서 다른 토큰(TD2): 같은 N·S 의 옛 행 삭제, 새 V 한 건|ALLOW:OK:V|0|1|ExpoPushToken[gtj6-d2]
set local role authenticated; select :EV as n1, j->'data'->>'device_id' as d3 from (select api.register_device(:'TD2', 'ios', false, :'R4') j) x \gset
reset role;
select :'n1' || '|' || (select count(*) from app.push_devices where id = :'d2') || '|' || (select count(*) from app.push_devices where member_id = :'N4') || '|' ||
       (select token from app.push_devices where member_id = :'N4') as n \gset
\warn ROWS|:n
\warn CHECK|D08|authenticated|인계: N1·S1 이 N4 의 토큰(TD2)을 등록 → N4 행과 N1·S1 의 옛 행(V1)이 함께 삭제(합집합 2행), N1·S1 새 V, N1·S1B 의 V1B 유지|ALLOW:OK:V|0|0|0|true|1
select pg_temp.gtj6_claims(:'U1', :'S1') \g /dev/null
set local role authenticated; select :EV as n1, j->'data'->>'device_id' as d4 from (select api.register_device(:'TD2', 'ios', false, :'R5') j) x \gset
reset role;
select :'n1' || '|' || (select count(*) from app.push_devices where member_id = :'N4') || '|' || (select count(*) from app.push_devices where id = :'V1') || '|' ||
       (select count(*) from app.push_outbox where device_id = :'V1') || '|' ||
       (select (member_id = :'N1' and session_id = :'S1' and token = :'TD2')::text from app.push_devices where id = :'d4') || '|' ||
       (select count(*) from app.push_devices where id = :'V1B') as n \gset
\warn ROWS|:n
\warn CHECK|D09|authenticated|잘못된 입력: Expo 형식이 아닌 토큰(demo-token)·공백 토큰·플랫폼 web·reset NULL·R NULL|ALLOW:ERR:INVALID_INPUT:false|ERR:INVALID_INPUT:false|ERR:INVALID_INPUT:false|ERR:INVALID_INPUT:false|ERR:INVALID_INPUT:false
set local role authenticated;
select (select :E from (select api.register_device('demo-token', 'ios', false, :'R6') j) x) || '|' ||
       (select :E from (select api.register_device('   ', 'ios', false, :'R6') j) x) || '|' ||
       (select :E from (select api.register_device(:'TD3', 'web', false, :'R6') j) x) || '|' ||
       (select :E from (select api.register_device(:'TD3', 'ios', null, :'R6') j) x) || '|' ||
       (select :E from (select api.register_device(:'TD3', 'ios', false, null) j) x) as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|D10|postgres|거절된 입력은 23·25 에 남지 않음(R6)|ALLOW:0|0
select (select count(*) from app.push_devices where token = :'TD3') || '|' || (select count(*) from app.command_results where request_id = :'R6') as n \gset
\warn ROWS|:n
\warn CHECK|D11|authenticated|세션 검사: 끝난 세션(U5·S5X)·25 종료 표식(U6·S6)·미완료(U9)·관리자 전용(UA)|ALLOW:ERR:SESSION_INVALID:false|ERR:SESSION_INVALID:false|ERR:SIGNUP_INCOMPLETE:false|ERR:ACCESS_DENIED:false
select pg_temp.gtj6_claims(:'U5', :'S5X') \g /dev/null
set local role authenticated; select :E as e1 from (select api.register_device(:'TD3', 'ios', false, :'R7') j) x \gset
reset role;
select pg_temp.gtj6_claims(:'U6', :'S6') \g /dev/null
set local role authenticated; select :E as e2 from (select api.register_device(:'TD3', 'ios', false, :'R7') j) x \gset
reset role;
select pg_temp.gtj6_claims(:'U9', :'S9') \g /dev/null
set local role authenticated; select :E as e3 from (select api.register_device(:'TD3', 'ios', false, :'R7') j) x \gset
reset role;
select pg_temp.gtj6_claims(:'UA', :'SA') \g /dev/null
set local role authenticated; select :E as e4 from (select api.register_device(:'TD3', 'ios', false, :'R7') j) x \gset
reset role;
select :'e1' || '|' || :'e2' || '|' || :'e3' || '|' || :'e4' as n \gset
\warn ROWS|:n
\warn CHECK|D12|gym_device_write|23 직접 추가 중 다른 세션의 새 행(정책 WITH CHECK 현재 N·S)|DENY:42501:new row violates row-level security policy
select pg_temp.gtj6_claims(:'U1', :'S1') \g /dev/null
savepoint d12; set local role gym_device_write;
insert into app.push_devices (member_id, session_id, token, platform, token_kind, registered_at) values (:'N1', :'S1B', :'TD3', 'ios', 'expo', now());
rollback to savepoint d12;
\warn CHECK|D13|gym_device_write|23 직접 추가 중 다른 회원(N2) 새 행|DENY:42501:new row violates row-level security policy
savepoint d13; set local role gym_device_write;
insert into app.push_devices (member_id, session_id, token, platform, token_kind, registered_at) values (:'N2', :'S1', :'TD3', 'ios', 'expo', now());
rollback to savepoint d13;

-- =====================================================================================
\warn SECTION|X|authenticated|X8 get_command_result(register_device) 원 세션 복구(같은 거래)
-- =====================================================================================
select pg_temp.gtj6_claims(:'U4', :'S4') \g /dev/null
\warn CHECK|X01|authenticated|원 S4 의 X8(register_device,R1,null,{token,platform,reset}) → DONE {device_id: 첫 V}(교체 뒤에도 과거 결과)|ALLOW:DONE|true
set local role authenticated;
select (j->'data'->>'state') || '|' || (j->'data'->'result'->>'device_id' = :'d1')::text as n
  from (select api.get_command_result('register_device', :'R1', null, jsonb_build_object('token', :'TD1', 'platform', 'ios', 'reset', false)) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|X02|authenticated|원 S4 의 X8(R4) → DONE {device_id: d3}|ALLOW:DONE|true
set local role authenticated;
select (j->'data'->>'state') || '|' || (j->'data'->'result'->>'device_id' = :'d3')::text as n
  from (select api.get_command_result('register_device', :'R4', null, jsonb_build_object('token', :'TD2', 'platform', 'ios', 'reset', false)) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|X03|authenticated|같은 R·다른 입력(reset=true)의 X8 → REQUEST_CONFLICT|ALLOW:ERR:REQUEST_CONFLICT:false
set local role authenticated;
select :E as n from (select api.get_command_result('register_device', :'R1', null, jsonb_build_object('token', :'TD1', 'platform', 'ios', 'reset', true)) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|X04|authenticated|없는 R 의 X8 → UNKNOWN, C 를 넣은 X8 → INVALID_INPUT, 형식 밖 입력 → INVALID_INPUT|ALLOW:OK:{"state": "UNKNOWN"}|ERR:INVALID_INPUT:false|ERR:INVALID_INPUT:false
set local role authenticated;
select (select :E from (select api.get_command_result('register_device', :'R9', null, jsonb_build_object('token', :'TD1', 'platform', 'ios', 'reset', false)) j) x) || '|' ||
       (select :E from (select api.get_command_result('register_device', :'R1', :'C1', jsonb_build_object('token', :'TD1', 'platform', 'ios', 'reset', false)) j) x) || '|' ||
       (select :E from (select api.get_command_result('register_device', :'R1', null, jsonb_build_object('token', 'demo-token', 'platform', 'ios', 'reset', false)) j) x) as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|X05|authenticated|같은 회원의 다른 세션(S1B 가 아닌 N4 의 둘째 세션 없음 → N1 의 S1B 로 N1 의 R5) X8 은 검증한 S 가 해시에 들어가 REQUEST_CONFLICT|ALLOW:ERR:REQUEST_CONFLICT:false|DONE
select pg_temp.gtj6_claims(:'U1', :'S1B') \g /dev/null
set local role authenticated;
select :E as x1 from (select api.get_command_result('register_device', :'R5', null, jsonb_build_object('token', :'TD2', 'platform', 'ios', 'reset', false)) j) x \gset
reset role;
select pg_temp.gtj6_claims(:'U1', :'S1') \g /dev/null
set local role authenticated;
select j->'data'->>'state' as x2 from (select api.get_command_result('register_device', :'R5', null, jsonb_build_object('token', :'TD2', 'platform', 'ios', 'reset', false)) j) x \gset
reset role;
select :'x1' || '|' || :'x2' as n \gset
\warn ROWS|:n
\warn CHECK|X06|authenticated|다른 회원(U4·S4)이 N1 의 R5 를 조회 → 키가 달라 UNKNOWN(존재 숨김)|ALLOW:OK:{"state": "UNKNOWN"}
select pg_temp.gtj6_claims(:'U4', :'S4') \g /dev/null
set local role authenticated;
select :E as n from (select api.get_command_result('register_device', :'R5', null, jsonb_build_object('token', :'TD2', 'platform', 'ios', 'reset', false)) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|X07|authenticated|다른 세션(S1B)에서 같은 R5·같은 입력의 32 재전송 → REQUEST_CONFLICT(교체 재실행 없음, 07:284)|ALLOW:ERR:REQUEST_CONFLICT:false|1
select pg_temp.gtj6_claims(:'U1', :'S1B') \g /dev/null
set local role authenticated; select :E as n1 from (select api.register_device(:'TD2', 'ios', false, :'R5') j) x \gset
reset role;
select :'n1' || '|' || (select count(*) from app.push_devices where id = :'V1B') as n \gset
\warn ROWS|:n
\warn CHECK|X08|authenticated|update_profile 의 X8 은 그대로 동작(본문 교체 회귀: 없는 R → UNKNOWN)|ALLOW:OK:{"state": "UNKNOWN"}
set local role authenticated;
select :E as n from (select api.get_command_result('update_profile', :'R9', null, jsonb_build_object('name', '가온', 'birth_date', '2000-01-01', 'gender', 'female')) j) x \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|L|gtj6_exec|core.apply_ledger 잔여 원장(같은 거래)
-- =====================================================================================
select pg_temp.gtj6_issue(:'PL', :'C1', :'M1', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'PLU', :'C1', :'M1', :'A1', 'unlimited', null, 2, 5, 1, :'K1') \g /dev/null
\warn CHECK|L01|postgres|발급 원장(issue): entry 1, 증감 (10,10,3,10,2), new_end 만, admin A1, 14 잔여 = 한도|ALLOW:1:issue:10/10/3/10/2:-:true:admin:true|true
select (select entry_no || ':' || kind || ':' || total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta || ':' ||
               coalesce(old_end::text, '-') || ':' || (new_end = (select ends_on from app.passes where id = :'PL'))::text || ':' || actor_kind || ':' || (admin_id = :'A1')::text
          from app.pass_ledger where pass_id = :'PL') || '|' ||
       (select (total_uses = 10 and remaining_uses = 10 and cancels_left = 3 and hold_days_left = 10 and holds_left = 2)::text from app.passes where id = :'PL') as n \gset
\warn ROWS|:n
\warn CHECK|L02|gtj6_exec|같은 권 두 번째 발급 원장(U(pass_id) WHERE kind=issue)|DENY:23505:pass_ledger_issue_key
savepoint l02; set local role gtj6_exec;
select core.apply_ledger('admin', :'A1', 'issue', null, null, 'issue', null, null::app.passes, p) from app.passes p where id = :'PL';
rollback to savepoint l02;
\warn CHECK|L03|gtj6_exec|확정 예약 BL1 의 차감(debit): 잔여 9, entry 2 (0,-1,0,0,0) booking_id·member 처리자|ALLOW:9|2:debit:0/-1/0/0/0:true:member:debit
select pg_temp.gtj6_book(:'BL1', :'C1', :'M1', :'L5', :'PL', 'confirmed', null) \g /dev/null
select (select remaining_uses from app.passes where id = :'PL') || '|' ||
       (select entry_no || ':' || kind || ':' || total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta || ':' ||
               (booking_id = :'BL1')::text || ':' || actor_kind || ':' || reason_code from app.pass_ledger where pass_id = :'PL' and kind = 'debit') as n \gset
\warn ROWS|:n
\warn CHECK|L04|gtj6_exec|차감 증감이 형식과 다름(잔여 -2)|DENY:GT500:델타 형식과 맞지 않음
savepoint l04; set local role gtj6_exec;
select core.apply_ledger('member', null, 'debit', :'BL1', null, 'debit', null, p, (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, p.remaining_uses - 2, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l04;
\warn CHECK|L05|gtj6_exec|현재 14 가 이전 행과 다름(낡은 이전 행, 잔여 10 으로 표시)|DENY:GT500:현재 14 가 이전 행과 다름
savepoint l05; set local role gtj6_exec;
select core.apply_ledger('member', null, 'debit', :'BL1', null, 'debit', null,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, 10, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, 9, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l05;
\warn CHECK|L06|gtj6_exec|발급 뒤 바꾸지 않는 열(name) 변경|DENY:GT500:발급 뒤 바꾸지 않는 열
savepoint l06; set local role gtj6_exec;
select core.apply_ledger('admin', :'A1', 'adjust', null, null, 'adjust', '정정', p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, '다른 이름', p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses + 1, p.remaining_uses + 1, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l06;
\warn CHECK|L07|gtj6_exec|차감 없는 예약(BL2 대기)의 복구(refund)|DENY:GT500:복구할 차감이 없음
select pg_temp.gtj6_book(:'BL2', :'C1', :'M1', :'L7', :'PL', 'waiting', 1) \g /dev/null
savepoint l07; set local role gtj6_exec;
select core.apply_ledger('member', null, 'refund', :'BL2', null, 'member_cancel', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, p.remaining_uses + 1, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l07;
\warn CHECK|L08|gtj6_exec|BL1 회원 직접 취소 복구(refund q=1): 잔여 10, 취소 잔여 2, (0,+1,-1,0,0) member_cancel|ALLOW:10/2|0/1/-1/0/0:member_cancel
set local role gtj6_exec;
select core.apply_ledger('member', null, 'refund', :'BL1', null, 'member_cancel', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, p.remaining_uses + 1, p.cancel_limit, p.cancels_left - 1, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL' \g /dev/null
reset role;
select (select remaining_uses || '/' || cancels_left from app.passes where id = :'PL') || '|' ||
       (select total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta || ':' || reason_code from app.pass_ledger where pass_id = :'PL' and kind = 'refund') as n \gset
\warn ROWS|:n
\warn CHECK|L09|gtj6_exec|같은 예약의 두 번째 차감(U(booking_id,kind) WHERE debit·refund·cancel_use)|DENY:23505:pass_ledger_booking_kind_key
savepoint l09; set local role gtj6_exec;
select core.apply_ledger('member', null, 'debit', :'BL1', null, 'debit', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, p.remaining_uses - 1, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l09;
\warn CHECK|L10|gtj6_exec|기간제 확정 BL3 의 한도 있는 직접 취소(cancel_use): 취소 잔여 1, (0,0,-1,0,0)|ALLOW:1|0/0/-1/0/0
select pg_temp.gtj6_book(:'BL3', :'C1', :'M1', :'L8', :'PLU', 'confirmed', null) \g /dev/null
set local role gtj6_exec;
select core.apply_ledger('member', null, 'cancel_use', :'BL3', null, 'member_cancel', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses, p.remaining_uses, p.cancel_limit, p.cancels_left - 1, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PLU' \g /dev/null
reset role;
select (select cancels_left from app.passes where id = :'PLU') || '|' ||
       (select total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta from app.pass_ledger where pass_id = :'PLU' and kind = 'cancel_use') as n \gset
\warn ROWS|:n
\warn CHECK|L11|gtj6_exec|기간제의 차감(debit 은 횟수제 전용)|DENY:GT500:델타 형식과 맞지 않음
savepoint l11; set local role gtj6_exec;
select core.apply_ledger('member', null, 'debit', :'BL3', null, 'debit', null, p, p) from app.passes p where id = :'PLU';
rollback to savepoint l11;
\warn CHECK|L12|gtj6_exec|관리자 조정 사유 없음(DB CHECK pass_ledger_delta_check)|DENY:23514:pass_ledger_delta_check
savepoint l12; set local role gtj6_exec;
select core.apply_ledger('admin', :'A1', 'adjust', null, null, 'adjust', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses + 2, p.remaining_uses + 2, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l12;
\warn CHECK|L13|gtj6_exec|관리자 조정 +2(사유 있음): 전체 12·잔여 12, (2,2,0,0,0)|ALLOW:12/12|2/2/0/0/0:admin
set local role gtj6_exec;
select core.apply_ledger('admin', :'A1', 'adjust', null, null, 'adjust', '추가 2회', p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, p.revoked_at, p.total_uses + 2, p.remaining_uses + 2, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL' \g /dev/null
reset role;
select (select total_uses || '/' || remaining_uses from app.passes where id = :'PL') || '|' ||
       (select total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta || ':' || actor_kind from app.pass_ledger where pass_id = :'PL' and kind = 'adjust') as n \gset
\warn ROWS|:n
\warn CHECK|L14|gtj6_exec|홀딩 5일(hold): 종료일 +5, 홀딩 일수 5·횟수 1, (0,0,0,-5,-1)·전후 종료일|ALLOW:5/1/true|0/0/0/-5/-1:true
set local role gtj6_exec;
insert into app.pass_holds (id, center_id, pass_id, starts_on, requested_end, effective_end)
select :'H1', :'C1', :'PL', current_date + 10, current_date + 14, current_date + 14;
select ends_on::text as pl_end0 from app.passes where id = :'PL' \gset
select core.apply_ledger('member', null, 'hold', null, :'H1', 'hold', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on + 5, p.revoked_at, p.total_uses, p.remaining_uses, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left - 5, p.hold_count_limit, p.holds_left - 1, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL' \g /dev/null
reset role;
select (select hold_days_left || '/' || holds_left || '/' || (ends_on = :'pl_end0'::date + 5)::text from app.passes where id = :'PL') || '|' ||
       (select total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta || ':' ||
               (old_end = :'pl_end0'::date and new_end = :'pl_end0'::date + 5 and hold_id = :'H1')::text from app.pass_ledger where pass_id = :'PL' and kind = 'hold') as n \gset
\warn ROWS|:n
\warn CHECK|L15|gtj6_exec|홀딩 원장의 종료일 증가가 일수와 다름(+4)|DENY:GT500:델타 형식과 맞지 않음
savepoint l15; set local role gtj6_exec;
select core.apply_ledger('member', null, 'hold', null, :'H1', 'hold', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on + 4, p.revoked_at, p.total_uses, p.remaining_uses, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left - 5, p.hold_count_limit, p.holds_left - 1, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l15;
\warn CHECK|L16|gtj6_exec|관리자 기간 변경(change_end, 증감 0, 전후 종료일)|ALLOW:0/0/0/0/0:true
set local role gtj6_exec;
select core.apply_ledger('admin', :'A1', 'change_end', null, null, 'change_end', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on + 7, p.revoked_at, p.total_uses, p.remaining_uses, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL' \g /dev/null
reset role;
select total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta || ':' ||
       (old_end = :'pl_end0'::date + 5 and new_end = :'pl_end0'::date + 12)::text as n from app.pass_ledger where pass_id = :'PL' and kind = 'change_end' \gset
\warn ROWS|:n
\warn CHECK|L17|gtj6_exec|회원 처리자의 기간 변경(change_end 는 관리자 전용, DB CHECK)|DENY:23514:pass_ledger_delta_check
savepoint l17; set local role gtj6_exec;
select core.apply_ledger('member', null, 'change_end', null, null, 'change_end', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on + 1, p.revoked_at, p.total_uses, p.remaining_uses, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l17;
\warn CHECK|L18|gtj6_exec|차감 원장인데 종료일도 바뀜(종료일은 change_end·홀딩만)|DENY:GT500:델타 형식과 맞지 않음
savepoint l18; set local role gtj6_exec;
select core.apply_ledger('member', null, 'debit', :'BL3', null, 'debit', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on + 1, p.revoked_at, p.total_uses, p.remaining_uses - 1, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PL';
rollback to savepoint l18;
\warn CHECK|L19|gtj6_exec|관리자 회수(revoke): revoked_at 기록, 증감 0|ALLOW:true|0/0/0/0/0
set local role gtj6_exec;
select core.apply_ledger('admin', :'A1', 'revoke', null, null, 'revoke', null, p,
         (p.id, p.center_id, p.center_member_id, p.issued_by, p.name, p.kind, p.starts_on, p.ends_on, now(), p.total_uses, p.remaining_uses, p.cancel_limit, p.cancels_left, p.hold_days_limit, p.hold_days_left, p.hold_count_limit, p.holds_left, p.exhausted_on, p.limit_unit, p.limit_count, p.created_at, p.updated_at)::app.passes)
  from app.passes p where id = :'PLU' \g /dev/null
reset role;
select (select (revoked_at is not null)::text from app.passes where id = :'PLU') || '|' ||
       (select total_delta || '/' || uses_delta || '/' || cancels_delta || '/' || hold_days_delta || '/' || holds_delta from app.pass_ledger where pass_id = :'PLU' and kind = 'revoke') as n \gset
\warn ROWS|:n
\warn CHECK|L20|gtj6_exec|처리자 문맥 오류(admin 인데 A 없음)|DENY:GT500:처리자 문맥 오류
savepoint l20; set local role gtj6_exec;
select core.apply_ledger('admin', null, 'adjust', null, null, 'adjust', 'x', p, p) from app.passes p where id = :'PL';
rollback to savepoint l20;
\warn CHECK|L21|postgres|검산: 시험 센터 C1 의 모든 권에서 다섯 델타 합 = 14 적용 열(원장 순번은 1부터 빈칸 없음)|ALLOW:0|0
select (select count(*) from app.passes p
          left join lateral (select coalesce(sum(total_delta), 0) t, coalesce(sum(uses_delta), 0) u, coalesce(sum(cancels_delta), 0) cn,
                                    coalesce(sum(hold_days_delta), 0) hd, coalesce(sum(holds_delta), 0) h from app.pass_ledger l where l.pass_id = p.id) s on true
         where p.center_id = :'C1' and not ((p.kind = 'count' and s.t = p.total_uses and s.u = p.remaining_uses or p.kind = 'unlimited' and s.t = 0 and s.u = 0)
                and (p.cancel_limit is null and s.cn = 0 or s.cn = p.cancels_left) and s.hd = p.hold_days_left and s.h = p.holds_left)) || '|' ||
       (select count(*) from (select pass_id, max(entry_no) mx, count(*) c from app.pass_ledger where center_id = :'C1' group by pass_id) x where mx <> c) as n \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|E|gtj6_exec|core.record_booking_event 사건(같은 거래)
-- =====================================================================================
select row_to_json(b)::text as be1_before from app.bookings b where id = :'BE1' \gset
\warn CHECK|E01|gtj6_exec|자동 승격(promote, system): BE1 waiting → confirmed(automatic), event 2, 같은 권, 차감 원장|ALLOW:2:promote:waiting:confirmed:true:system
set local role gtj6_exec;
update app.bookings set status = 'confirmed', confirmed_at = now(), confirmed_via = 'automatic' where id = :'BE1';
select core.record_booking_event('system', null, :'BE1', 'promote', json_populate_record(null::app.bookings, :'be1_before'::json), null) \g /dev/null
reset role;
select event_no || ':' || event_kind || ':' || from_status || ':' || to_status || ':' || (old_pass_id = :'P1' and new_pass_id = :'P1')::text || ':' || actor_kind as n
  from app.booking_events where booking_id = :'BE1' and event_kind = 'promote' \gset
\warn ROWS|:n
\warn CHECK|E02|gtj6_exec|회원 처리자의 승격에서 권 변경(관리자 승격만 가능)|DENY:GT500:전이와 17 전후가 맞지 않음
savepoint e02; set local role gtj6_exec;
update app.bookings set status = 'waiting', confirmed_at = null, confirmed_via = null where id = :'BW3';
select row_to_json(b)::text as bw3_before from app.bookings b where id = :'BW3' \gset
update app.bookings set status = 'confirmed', confirmed_at = now(), confirmed_via = 'automatic', pass_id = :'P8' where id = :'BW3';
select core.record_booking_event('system', null, :'BW3', 'promote', json_populate_record(null::app.bookings, :'bw3_before'::json), null);
rollback to savepoint e02;
select row_to_json(b)::text as be1_c from app.bookings b where id = :'BE1' \gset
\warn CHECK|E03|gtj6_exec|관리자 취소(cancel): confirmed → cancelled, reason admin_cancel·설명 복사, event 3, new_pass NULL|ALLOW:3:cancel:confirmed:cancelled:admin_cancel:지난 수업 정정:true:true
set local role gtj6_exec;
update app.bookings set status = 'cancelled', closed_at = now(), close_reason = 'admin_cancel' where id = :'BE1';
select core.record_booking_event('admin', :'A1', :'BE1', 'cancel', json_populate_record(null::app.bookings, :'be1_c'::json), '지난 수업 정정') \g /dev/null
reset role;
select event_no || ':' || event_kind || ':' || from_status || ':' || to_status || ':' || reason_code || ':' || note || ':' || (new_pass_id is null)::text || ':' || (admin_id = :'A1')::text as n
  from app.booking_events where booking_id = :'BE1' and event_kind = 'cancel' \gset
\warn ROWS|:n
\warn CHECK|E04|gtj6_exec|이전 행이 있는데 create(생성은 이전 행 없음)|DENY:GT500:전이와 17 전후가 맞지 않음
savepoint e04; set local role gtj6_exec;
select core.record_booking_event('system', null, :'BE1', 'create', json_populate_record(null::app.bookings, :'be1_c'::json), null);
rollback to savepoint e04;
select row_to_json(b)::text as b1_before from app.bookings b where id = :'B1' \gset
\warn CHECK|E05|gtj6_exec|관리자 출석(attendance): confirmed 유지, 새 출석 present, 출석 열만|ALLOW:attendance:confirmed:confirmed:-:present
set local role gtj6_exec;
update app.bookings set attendance = 'present', checked_at = now(), checked_by = :'A1' where id = :'B1';
select core.record_booking_event('admin', :'A1', :'B1', 'attendance', json_populate_record(null::app.bookings, :'b1_before'::json), null) \g /dev/null
reset role;
select event_kind || ':' || from_status || ':' || to_status || ':' || coalesce(old_attendance, '-') || ':' || new_attendance as n
  from app.booking_events where booking_id = :'B1' and event_kind = 'attendance' \gset
\warn ROWS|:n
\warn CHECK|E06|gtj6_exec|시스템 처리자의 출석(관리자 전용)|DENY:GT500:전이와 17 전후가 맞지 않음
savepoint e06; set local role gtj6_exec;
select core.record_booking_event('system', null, :'B1', 'attendance', json_populate_record(null::app.bookings, :'b1_before'::json), null);
rollback to savepoint e06;
\warn CHECK|E07|gtj6_exec|18 직접 추가 중 전이 형식 위반(promote 를 confirmed 에서)|DENY:23514:booking_events_transition_check
savepoint e07; set local role gtj6_exec;
insert into app.booking_events (center_id, center_member_id, booking_id, event_no, event_kind, from_status, to_status, old_pass_id, new_pass_id, actor_kind)
values (:'C1', :'M1', :'B1', 99, 'promote', 'confirmed', 'confirmed', :'P1', :'P1', 'system');
rollback to savepoint e07;
\warn CHECK|E08|postgres|사건 순번: 시험 센터 C1 의 모든 예약에서 1부터 빈칸 없음|ALLOW:0
select count(*) as n from (select booking_id, max(event_no) mx, count(*) c from app.booking_events where center_id = :'C1' group by booking_id) x where mx <> c \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|W|gtj6_exec|core.expire_due_waits 마감 대기 정리(같은 거래)
-- =====================================================================================
select now()::text as w_t \gset
\warn CHECK|W01|gtj6_exec|C1 의 t 기준 정리(suppress 없음): 취소 마감 지난 L2·L5 의 대기 4건(BW1·BW2·BW7·BW4)만 expired/deadline, closed_at = t|ALLOW:4|BW1:expired:deadline:true,BW2:expired:deadline:true,BW4:expired:deadline:true,BW7:expired:deadline:true
set local role gtj6_exec; select core.expire_due_waits(:'C1', :'w_t'::timestamptz, null)::text as w1 \gset
reset role;
select :'w1' || '|' || (select string_agg(x, ',' order by x) from (
          select case id when :'BW1' then 'BW1' when :'BW2' then 'BW2' when :'BW4' then 'BW4' when :'BW7' then 'BW7' else id::text end
                 || ':' || status || ':' || close_reason || ':' || (closed_at = :'w_t'::timestamptz)::text as x
            from app.bookings where id in (:'BW1', :'BW2', :'BW4', :'BW7')) s) as n \gset
\warn ROWS|:n
\warn CHECK|W02|postgres|마감 전 대기(L4 의 BW3)·확정 예약은 그대로|ALLOW:waiting|confirmed
select (select status from app.bookings where id = :'BW3') || '|' || (select status from app.bookings where id = :'B2') as n \gset
\warn ROWS|:n
\warn CHECK|W03|postgres|18 expire 사건 4건(system·deadline·waiting→expired·이전 권)|ALLOW:4
select count(*) as n from app.booking_events where booking_id in (:'BW1', :'BW2', :'BW4', :'BW7') and event_kind = 'expire'
   and actor_kind = 'system' and reason_code = 'deadline' and from_status = 'waiting' and to_status = 'expired' and old_pass_id is not null and new_pass_id is null \gset
\warn ROWS|:n
\warn CHECK|W04|postgres|wait_ended 알림: active N1·N3·N4 각 한 건, 해제 N7 0건(비활성), 24 는 적격 기기만(N1 2, N3 1, N4 0)|ALLOW:(N1)=1/1,(N3)=1/1,(N4)=1/0,(N7)=0/0
select string_agg(m || '=' || (select count(*) from app.notifications f where f.member_id = n and f.kind = 'wait_ended' and f.event_key in ('wait_ended:' || :'BW1', 'wait_ended:' || :'BW2', 'wait_ended:' || :'BW4', 'wait_ended:' || :'BW7'))
                  || '/' || (select count(distinct o.notification_id) from app.push_outbox o join app.notifications f on f.id = o.notification_id
                              where f.member_id = n and f.kind = 'wait_ended' and f.event_key in ('wait_ended:' || :'BW1', 'wait_ended:' || :'BW2', 'wait_ended:' || :'BW4', 'wait_ended:' || :'BW7')),
                  ',' order by m) as n
  from (values ('(N1)', :'N1'::uuid), ('(N3)', :'N3'::uuid), ('(N4)', :'N4'::uuid), ('(N7)', :'N7'::uuid)) v(m, n) \gset
\warn ROWS|:n
\warn CHECK|W05|postgres|wait_ended 본문(N1·BW1, L2): "일시 제목"·24 는 N1 의 적격 기기 수|ALLOW:대기 종료|true|true
select title || '|' || (body = pg_temp.gtj6_when(:'L2'))::text || '|' ||
       ((select count(*) from app.push_outbox o where o.notification_id = f.id) = (select count(*) from app.push_devices d join private.auth_session_mirror s on s.session_id = d.session_id and s.user_id = :'U1' where d.member_id = :'N1'))::text as n
  from app.notifications f where f.member_id = :'N1' and f.event_key = 'wait_ended:' || :'BW1' \gset
\warn ROWS|:n
\warn CHECK|W06|gtj6_exec|두 번째 호출 0건(05:349)|ALLOW:0
set local role gtj6_exec; select core.expire_due_waits(:'C1', now(), null)::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|W07|gtj6_exec|해제·탈퇴 사전 정리(suppress = N2): N2 의 마감 지난 대기는 종료·사건만, wait_ended 21 0건(푸시 OFF 와 무관하게 21 자체가 없음)|ALLOW:1|expired|1|0
set local role gtj6_exec;
insert into app.bookings (id, center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at) values (:'BT1', :'C1', :'M2', :'L5', :'P2', 'waiting', 9, now());
reset role;
set local role gtj6_exec; select core.expire_due_waits(:'C1', now(), :'N2')::text as w7 \gset
reset role;
select :'w7' || '|' || (select status from app.bookings where id = :'BT1') || '|' ||
       (select count(*) from app.booking_events where booking_id = :'BT1' and event_kind = 'expire') || '|' ||
       (select count(*) from app.notifications where event_key = 'wait_ended:' || :'BT1') as n \gset
\warn ROWS|:n
\warn CHECK|W08|gtj6_exec|다른 센터(C2)는 정리하지 않음(C 범위)|ALLOW:0
set local role gtj6_exec; select core.expire_due_waits(:'C2', now(), null)::text as n \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|T|gtj6_exec|업무 거래의 동시 확정과 실패 시 전체 롤백(하위 거래, 08:25 증거)
-- =====================================================================================
-- 한 업무 거래 = 17 확정 + 19 차감 + 18 사건 + 21 알림 + 24 발송 대기. 성공은 다섯 표가 함께 보이고,
-- 실패(업무 끝 오류·알림 단계 불변식 오류)는 다섯 표 모두 거래 전 상태로 돌아간다.
create temporary table gtj6_t_counts (tag text, passes_rem integer, bookings bigint, ledger bigint, events bigint, notis bigint, outbox bigint);
create function pg_temp.gtj6_counts(p_tag text) returns void language sql as $$
  insert into gtj6_t_counts select p_tag, (select remaining_uses from app.passes where id = '00000000-0000-4000-8000-00000069a003'),
    (select count(*) from app.bookings where center_id = '00000000-0000-4000-8000-000000694001'),
    (select count(*) from app.pass_ledger where center_id = '00000000-0000-4000-8000-000000694001'),
    (select count(*) from app.booking_events where center_id = '00000000-0000-4000-8000-000000694001'),
    (select count(*) from app.notifications where member_id = '00000000-0000-4000-8000-000000692003'),
    (select count(*) from app.push_outbox where member_id = '00000000-0000-4000-8000-000000692003')
$$;
-- 업무 거래 흉내(작업 10 book_class 의 실행 분기): N3 이 L6 를 P3 로 예약
create function pg_temp.gtj6_book_tx(p_b uuid, p_fail text) returns void language plpgsql as $f$
begin
  perform pg_temp.gtj6_book(p_b, '00000000-0000-4000-8000-000000694001', '00000000-0000-4000-8000-000000697003',
                            '00000000-0000-4000-8000-000000699106', '00000000-0000-4000-8000-00000069a003', 'confirmed', null);
  set local role gtj6_exec;
  if p_fail = 'notify' then   -- 알림 단계 불변식 오류(수신자 다름)
    perform core.notify('00000000-0000-4000-8000-000000694001', '00000000-0000-4000-8000-000000692001', 'booked', p_b, null,
                        '00000000-0000-4000-8000-000000699106', null, null);
  else
    perform core.notify('00000000-0000-4000-8000-000000694001', '00000000-0000-4000-8000-000000692003', 'wait_ended', p_b, null,
                        '00000000-0000-4000-8000-000000699106', null, null) where false;
    perform core.notify('00000000-0000-4000-8000-000000694001', '00000000-0000-4000-8000-000000692003', 'booked', p_b, null,
                        '00000000-0000-4000-8000-000000699106', null, null);
  end if;
  reset role;
  if p_fail = 'end' then
    raise exception 'gtj6: 업무 끝에서 실패 주입' using errcode = 'GT599';
  end if;
end $f$;
select pg_temp.gtj6_counts('before') \g /dev/null
-- N3 의 booked 는 22 OFF 라 24 가 없으므로 이 시험에서는 22 를 지워 켠다(시험 정책)
set local role gym_deploy;
create policy gtj6_t_np_delete on app.notification_preferences for delete to gym_deploy using (true);
create policy gtj6_t_np_select on app.notification_preferences for select to gym_deploy using (true);
delete from app.notification_preferences where member_id = :'N3';
drop policy gtj6_t_np_delete on app.notification_preferences;
drop policy gtj6_t_np_select on app.notification_preferences;
reset role;
\warn CHECK|T01|gtj6_exec|업무 끝 오류 주입: 하위 거래 전체 롤백(17·19·18·21·24 모두 거래 전과 같음)|DENY:GT599:실패 주입
savepoint t01; select pg_temp.gtj6_book_tx(:'BT2', 'end');
rollback to savepoint t01;
select pg_temp.gtj6_counts('after_fail_end') \g /dev/null
\warn CHECK|T02|gtj6_exec|알림 단계 불변식 오류(수신자 다름, GT500): 앞선 확정·차감·사건까지 전체 롤백|DENY:GT500:수신자와 다름
savepoint t02; select pg_temp.gtj6_book_tx(:'BT2', 'notify');
rollback to savepoint t02;
select pg_temp.gtj6_counts('after_fail_notify') \g /dev/null
\warn CHECK|T03|postgres|두 실패 뒤 다섯 표의 수가 거래 전과 같음(잔여·17·19·18·21·24)|ALLOW:true|true
select ((select row(passes_rem, bookings, ledger, events, notis, outbox)::text from gtj6_t_counts where tag = 'after_fail_end') = (select row(passes_rem, bookings, ledger, events, notis, outbox)::text from gtj6_t_counts where tag = 'before'))::text
       || '|' || ((select row(passes_rem, bookings, ledger, events, notis, outbox)::text from gtj6_t_counts where tag = 'after_fail_notify') = (select row(passes_rem, bookings, ledger, events, notis, outbox)::text from gtj6_t_counts where tag = 'before'))::text as n \gset
\warn ROWS|:n
\warn CHECK|T04|gtj6_exec|성공 거래: 잔여 -1, 17 +1, 19 +1(debit), 18 +1(create), 21 +1(booked), 24 +1(N3 의 적격 기기 V3)|ALLOW:-1|1|1|1|1|1
select pg_temp.gtj6_book_tx(:'BT2', 'none') \g /dev/null
select pg_temp.gtj6_counts('after_ok') \g /dev/null
select (a.passes_rem - b.passes_rem) || '|' || (a.bookings - b.bookings) || '|' || (a.ledger - b.ledger) || '|' || (a.events - b.events) || '|' ||
       (a.notis - b.notis) || '|' || (a.outbox - b.outbox) as n
  from gtj6_t_counts a, gtj6_t_counts b where a.tag = 'after_ok' and b.tag = 'before' \gset
\warn ROWS|:n
\warn CHECK|T05|postgres|성공 거래의 다섯 행이 서로 같은 원인을 가리킴(19.booking_id·18.booking_id·21 event_key = BT2, 24 → 21·V3)|ALLOW:true
select (exists (select 1 from app.pass_ledger where booking_id = :'BT2' and kind = 'debit')
        and exists (select 1 from app.booking_events where booking_id = :'BT2' and event_kind = 'create')
        and exists (select 1 from app.push_outbox o join app.notifications f on f.id = o.notification_id
                     where f.event_key = 'booked:' || :'BT2' and f.member_id = :'N3' and o.device_id = :'V3'))::text as n \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|K|gtj6_exec|표 제약(04 CHECK·FK, 같은 거래)
-- =====================================================================================
\warn CHECK|K01|gtj6_exec|17 대기인데 대기 순번 없음(상태표)|DENY:23514:bookings_
savepoint k; set local role gtj6_exec;
insert into app.bookings (center_id, center_member_id, class_id, pass_id, status) values (:'C1', :'M2', :'L4', :'P2', 'waiting');
rollback to savepoint k;
\warn CHECK|K02|gtj6_exec|17 deadline 종료 코드를 cancelled 에(expired 전용)|DENY:23514:bookings_close_reason_status_check
savepoint k; set local role gtj6_exec;
update app.bookings set status = 'cancelled', closed_at = now(), close_reason = 'deadline' where id = :'B2';
rollback to savepoint k;
\warn CHECK|K03|gtj6_exec|17 같은 회원·같은 회차 유효 예약 두 건(부분 U)|DENY:23505:bookings_member_class_key
savepoint k; set local role gtj6_exec;
insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via) values (:'C1', :'M2', :'L1', :'P2', 'confirmed', now(), 'member');
rollback to savepoint k;
\warn CHECK|K04|gtj6_exec|17 다른 회원의 권으로 예약(F(C,M,pass_id))|DENY:23503:bookings_pass_fkey
savepoint k; set local role gtj6_exec;
insert into app.bookings (center_id, center_member_id, class_id, pass_id, status, confirmed_at, confirmed_via) values (:'C1', :'M2', :'L4', :'P1', 'confirmed', now(), 'member');
rollback to savepoint k;
\warn CHECK|K05|gtj6_exec|14 잔여 > 전체|DENY:23514:passes_uses_check
savepoint k; set local role gtj6_exec;
update app.passes set remaining_uses = 11 where id = :'P2';
rollback to savepoint k;
\warn CHECK|K06|gtj6_exec|14 소진일인데 잔여 양수|DENY:23514:passes_exhausted_check
savepoint k; set local role gtj6_exec;
update app.passes set exhausted_on = current_date where id = :'P2';
rollback to savepoint k;
\warn CHECK|K07|gtj6_exec|14 P0 제한 단위 사용|DENY:23514:passes_limit_p0_check
savepoint k; set local role gtj6_exec;
update app.passes set limit_unit = 'week', limit_count = 2 where id = :'P2';
rollback to savepoint k;
\warn CHECK|K08|gtj6_exec|14 다른 센터 관리자가 발급자(F(C,issued_by) → 04)|DENY:23503:passes_issued_by_fkey
savepoint k; set local role gtj6_exec;
update app.passes set issued_by = :'A2' where id = :'P2';
rollback to savepoint k;
\warn CHECK|K09|gtj6_exec|15 다른 센터의 수업 종류(F(C,class_type_id))|DENY:23503:pass_class_types_class_type_fkey
savepoint k; set local role gtj6_exec;
insert into app.pass_class_types (center_id, pass_id, class_type_id) values (:'C1', :'P2', :'K2');
rollback to savepoint k;
\warn CHECK|K10|gtj6_exec|16 관리자 종료인데 A 없음|DENY:23514:pass_holds_admin_check
savepoint k; set local role gtj6_exec;
insert into app.pass_holds (center_id, pass_id, starts_on, requested_end, effective_end, cancelled_at, ended_by) values (:'C1', :'P2', current_date, current_date, current_date, now(), 'admin');
rollback to savepoint k;
\warn CHECK|K11|gtj6_exec|19 원장의 다른 권 예약(F(C,pass_id,booking_id), BW3 은 P1 의 대기)|DENY:23503:pass_ledger_booking_fkey
savepoint k; set local role gtj6_exec;
insert into app.pass_ledger (center_id, pass_id, booking_id, entry_no, kind, total_delta, uses_delta, cancels_delta, hold_days_delta, holds_delta, actor_kind, reason_code)
values (:'C1', :'P2', :'BW3', 99, 'debit', 0, -1, 0, 0, 0, 'system', 'debit');
rollback to savepoint k;
\warn CHECK|K12|postgres|23 Expo 형식이 아닌 토큰(DB CHECK)|DENY:23514:push_devices_token_kind_check
savepoint k; set local role gym_deploy;
create policy gtj6_k_pd on app.push_devices for insert to gym_deploy with check (true);
insert into app.push_devices (member_id, session_id, token, platform, token_kind, registered_at) values (:'N4', :'SX', 'demo-token', 'ios', 'expo', now());
rollback to savepoint k;
\warn CHECK|K13|postgres|24 sending 인데 기한 없음·승인 번호가 시도 수와 다름|DENY:23514:push_outbox_
savepoint k; set local role gym_deploy;
create policy gtj6_k_po_s on app.push_outbox for select to gym_deploy using (true);
create policy gtj6_k_po_u on app.push_outbox for update to gym_deploy using (true) with check (true);
update app.push_outbox set status = 'sending' where notification_id = :'f1';
rollback to savepoint k;
\warn CHECK|K14|postgres|21→14 FK: 없는 권을 가리키는 알림(작업 4 인계 이행)|DENY:23503:notifications_pass_fkey
savepoint k; set local role gym_deploy;
create policy gtj6_k_nt on app.notifications for insert to gym_deploy with check (true);
insert into app.notifications (member_id, center_id, kind, event_key, title, body, pass_id) values (:'N1', :'C1', 'pass_issued', 'gtj6:k14', 'x', 'x', :'E1');
rollback to savepoint k;
\warn CHECK|K15|postgres|회원 삭제 시 21·22·23·24 연쇄(04:542·573·592·614), 08 은 RESTRICT 라 08 을 먼저 지운다|ALLOW:0|0|0|0
savepoint k; set local role gym_deploy;
create policy gtj6_k_me_s on app.members for select to gym_deploy using (true);
create policy gtj6_k_me_d on app.members for delete to gym_deploy using (true);
create policy gtj6_k_cm_s on app.center_members for select to gym_deploy using (true);
create policy gtj6_k_cm_d on app.center_members for delete to gym_deploy using (true);
create policy gtj6_k_tx on app.command_results for select to gym_deploy using (true);
delete from app.center_members where member_id = :'N8';
delete from app.members where id = :'N8';
reset role;
select (select count(*) from app.notifications where member_id = :'N8') || '|' || (select count(*) from app.notification_preferences where member_id = :'N8') || '|' ||
       (select count(*) from app.push_devices where member_id = :'N8') || '|' || (select count(*) from app.push_outbox where member_id = :'N8') as n \gset
rollback to savepoint k;
\warn ROWS|:n

\warn CHECK|Z01|postgres|거래 안 시험 정책 잔여(gtj6_setup_*·gtj6_k_*·gtj6_t_*)|ALLOW:0
select count(*) as n from pg_policy where polname like 'gtj6\_setup\_%' or polname like 'gtj6\_k\_%' or polname like 'gtj6\_t\_%' \gset
\warn ROWS|:n
rollback;
\warn CHECK|Z02|postgres|롤백 뒤 시험 역할·정책·시험 행 0(gtj6_exec, …69xxxx 계정·센터)|ALLOW:0|0|0|0|0
select (select count(*) from pg_roles where rolname like 'gtj6\_%') || '|' || (select count(*) from pg_policy where polname like 'gtj6\_%') || '|' ||
       (select count(*) from auth.users where id::text like '00000000-0000-4000-8000-00000069%') || '|' ||
       (select count(*) from app.centers where id::text like '00000000-0000-4000-8000-00000069%') || '|' ||
       (select count(*) from app.push_devices where token like '%gtj6%') as n \gset
\warn ROWS|:n
