-- 작업 6 시험 계정·시험 행·시험 객체 정리(postgres, 시험 도구 SET 창 필요). 마이그레이션 객체와 시드는 남긴다.
-- -v PH= PK= : HTTP 시험에 쓴 번호(로컬 시험 OTP 번호, 클라우드는 .env.cloud 의 두 시험 번호). 변수가 없으면 아무것도 지우지 않고 멈춘다.
-- SQL 절 고정 UUID(…69xxxx, 롤백되지만 중간에 멈춘 실행에 대비해 함께 확인)와 로컬 HTTP·커밋 시험 데이터(…69f0xx 센터 등)도 지운다.
-- 쓰기 업무 경로가 없는 표는 배포 역할이 이 거래 안에서만 시험 정책을 만들었다 지운다(작업 2~4 와 같음).
-- 시험 전용 실행 역할 gtj6_exec(로컬 커밋 시험에서만 커밋됨)과 그 정책·권한도 지운다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?PH}
\else
  \warn 'PH 변수 없음: 중단'
  \quit
\endif
-- 중간에 멈춘 실행이 남긴 시험 정책(이름 gtj6_)
set role gym_deploy;
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p
 where p.polname like 'gtj6\_%' and pg_get_userbyid((select relowner from pg_class where oid = p.polrelid)) = 'gym_deploy' \gexec
reset role;
select coalesce(array_agg(u.id)::text, '{}') as tus from auth.users u
 where u.phone in (:'PH', :'PK') or u.id::text like '00000000-0000-4000-8000-00000069%' \gset
select coalesce(array_agg(m.id)::text, '{}') as tms from app.members m where m.auth_user_id = any (:'tus'::uuid[]) \gset
select coalesce(array_agg(c.id)::text, '{}') as tcs from app.centers c where c.id::text like '00000000-0000-4000-8000-00000069%' \gset
begin;
set local role gym_deploy;
create policy gtj6_cleanup_po_s on app.push_outbox for select to gym_deploy using (true);
create policy gtj6_cleanup_po_d on app.push_outbox for delete to gym_deploy using (true);
create policy gtj6_cleanup_pd_s on app.push_devices for select to gym_deploy using (true);
create policy gtj6_cleanup_pd_d on app.push_devices for delete to gym_deploy using (true);
create policy gtj6_cleanup_np_s on app.notification_preferences for select to gym_deploy using (true);
create policy gtj6_cleanup_np_d on app.notification_preferences for delete to gym_deploy using (true);
create policy gtj6_cleanup_nt_s on app.notifications for select to gym_deploy using (true);
create policy gtj6_cleanup_nt_d on app.notifications for delete to gym_deploy using (true);
create policy gtj6_cleanup_pl_s on app.pass_ledger for select to gym_deploy using (true);
create policy gtj6_cleanup_pl_d on app.pass_ledger for delete to gym_deploy using (true);
create policy gtj6_cleanup_be_s on app.booking_events for select to gym_deploy using (true);
create policy gtj6_cleanup_be_d on app.booking_events for delete to gym_deploy using (true);
create policy gtj6_cleanup_bk_s on app.bookings for select to gym_deploy using (true);
create policy gtj6_cleanup_bk_d on app.bookings for delete to gym_deploy using (true);
create policy gtj6_cleanup_ph_s on app.pass_holds for select to gym_deploy using (true);
create policy gtj6_cleanup_ph_d on app.pass_holds for delete to gym_deploy using (true);
create policy gtj6_cleanup_pc_s on app.pass_class_types for select to gym_deploy using (true);
create policy gtj6_cleanup_pc_d on app.pass_class_types for delete to gym_deploy using (true);
create policy gtj6_cleanup_pa_s on app.passes for select to gym_deploy using (true);
create policy gtj6_cleanup_pa_d on app.passes for delete to gym_deploy using (true);
create policy gtj6_cleanup_cc_s on app.center_consents for select to gym_deploy using (true);
create policy gtj6_cleanup_cc_d on app.center_consents for delete to gym_deploy using (true);
create policy gtj6_cleanup_jr_s on app.join_requests for select to gym_deploy using (true);
create policy gtj6_cleanup_jr_d on app.join_requests for delete to gym_deploy using (true);
create policy gtj6_cleanup_cm_s on app.center_members for select to gym_deploy using (true);
create policy gtj6_cleanup_cm_d on app.center_members for delete to gym_deploy using (true);
create policy gtj6_cleanup_ca_s on app.center_admins for select to gym_deploy using (true);
create policy gtj6_cleanup_ca_d on app.center_admins for delete to gym_deploy using (true);
create policy gtj6_cleanup_cl_s on app.classes for select to gym_deploy using (true);
create policy gtj6_cleanup_cl_d on app.classes for delete to gym_deploy using (true);
create policy gtj6_cleanup_ct_s on app.class_types for select to gym_deploy using (true);
create policy gtj6_cleanup_ct_d on app.class_types for delete to gym_deploy using (true);
create policy gtj6_cleanup_cs_s on app.center_settings for select to gym_deploy using (true);
create policy gtj6_cleanup_cs_d on app.center_settings for delete to gym_deploy using (true);
create policy gtj6_cleanup_ce_s on app.centers for select to gym_deploy using (true);
create policy gtj6_cleanup_ce_d on app.centers for delete to gym_deploy using (true);
create policy gtj6_cleanup_cr_s on app.command_results for select to gym_deploy using (true);
create policy gtj6_cleanup_cr_d on app.command_results for delete to gym_deploy using (true);
create policy gtj6_cleanup_ta_s on app.term_acceptances for select to gym_deploy using (true);
create policy gtj6_cleanup_ta_d on app.term_acceptances for delete to gym_deploy using (true);
create policy gtj6_cleanup_me_s on app.members for select to gym_deploy using (true);
create policy gtj6_cleanup_me_d on app.members for delete to gym_deploy using (true);
delete from app.push_outbox where member_id = any (:'tms'::uuid[]);
delete from app.push_devices where member_id = any (:'tms'::uuid[]) or token like '%gtj6%';
delete from app.notification_preferences where member_id = any (:'tms'::uuid[]);
delete from app.notifications where member_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.pass_ledger where center_id = any (:'tcs'::uuid[]);
delete from app.booking_events where center_id = any (:'tcs'::uuid[]);
delete from app.bookings where center_id = any (:'tcs'::uuid[]);
delete from app.pass_holds where center_id = any (:'tcs'::uuid[]);
delete from app.pass_class_types where center_id = any (:'tcs'::uuid[]);
delete from app.passes where center_id = any (:'tcs'::uuid[]);
delete from app.center_consents where subject_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.join_requests where member_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.center_members where member_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.center_admins where auth_user_id = any (:'tus'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.classes where center_id = any (:'tcs'::uuid[]);
delete from app.class_types where center_id = any (:'tcs'::uuid[]);
delete from app.center_settings where center_id = any (:'tcs'::uuid[]);
delete from app.centers where id = any (:'tcs'::uuid[]);
delete from app.command_results where actor_kind = 'member' and actor_id = any (:'tms'::uuid[]);
delete from app.term_acceptances where subject_id = any (:'tms'::uuid[]);
delete from app.members where id = any (:'tms'::uuid[]);
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p where p.polname like 'gtj6\_cleanup\_%' \gexec
reset role;
commit;
-- 시험 전용 실행 역할(로컬 커밋 시험에서만 있음): 정책은 위에서 지웠고, 남은 권한을 소유자들이 거둔 뒤 역할을 지운다
select count(*) > 0 as has_exec from pg_roles where rolname = 'gtj6_exec' \gset
\if :has_exec
set role gym_deploy;
revoke all on app.passes, app.bookings, app.pass_holds, app.pass_class_types, app.booking_events, app.pass_ledger,
  app.classes, app.center_members from gtj6_exec;
revoke usage on schema app, core from gtj6_exec;
revoke all on function core.record_booking_event(text, uuid, uuid, text, app.bookings, text),
  core.apply_ledger(text, uuid, text, uuid, uuid, text, text, app.passes, app.passes),
  core.expire_due_waits(uuid, timestamptz, uuid) from gtj6_exec;
reset role;
set role gym_notify;
revoke all on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) from gtj6_exec;
reset role;
drop role gtj6_exec;
\endif
-- 시험 계정(31 은 FK 연쇄, 29·30 은 미러 트리거가 지운다)
delete from auth.users where id = any (:'tus'::uuid[]);
select 'LEFT|users=' || (select count(*) from auth.users where phone in (:'PH', :'PK') or id::text like '00000000-0000-4000-8000-00000069%')
    || ' members=' || (select count(*) from app.members m where not exists (select 1 from auth.users u where u.id = m.auth_user_id))
    || ' centers=' || (select count(*) from app.centers where id::text like '00000000-0000-4000-8000-00000069%')
    || ' passes=' || (select count(*) from app.passes where id::text like '00000000-0000-4000-8000-00000069%')
    || ' bookings=' || (select count(*) from app.bookings where id::text like '00000000-0000-4000-8000-00000069%')
    || ' devices=' || (select count(*) from app.push_devices where token like '%gtj6%')
    || ' outbox_orphan=' || (select count(*) from app.push_outbox o where not exists (select 1 from app.members m where m.id = o.member_id))
    || ' notifications_orphan=' || (select count(*) from app.notifications n where not exists (select 1 from app.members m where m.id = n.member_id))
    || ' accounts_orphan=' || (select count(*) from private.accounts a where not exists (select 1 from auth.users u where u.id = a.auth_user_id))
    || ' test_objects=' || ((select count(*) from pg_policy where polname like 'gtj6\_%') + (select count(*) from pg_roles where rolname like 'gtj6\_%')
                            + (select count(*) from pg_proc where proname like 'gtj6\_%'))
    || ' mirror_diff=' || (select coalesce(string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror), '-') from private.reconcile_auth_mirrors(false));
