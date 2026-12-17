-- 작업 6 로컬 HTTP·커밋 시험 데이터(로컬 전용, 커밋). postgres 로 실행, 시험 도구 SET 창 필요. 끝 정리는 j6-cleanup.sql.
-- -v NH= NK= : HTTP 로 가입한 회원 H·K 의 N. 시험 센터 CF·관리 계정 UAF·회차 LF1~LF3(업무 거래마다 한 회차)·수강권 PFH·PFK 를 만들고
--   H·K 를 CF 에 active 로 둔다.
-- 14 발급은 시험 전용 실행 역할 gtj6_exec(작업 7 실행 소유자 자리, 커밋)가 core.apply_ledger(issue)로 한다.
\set ON_ERROR_STOP 1
\set CF  '00000000-0000-4000-8000-00000069f001'
\set UAF '00000000-0000-4000-8000-00000069f011'
\set PAF '821000006991'
\set AF  '00000000-0000-4000-8000-00000069f021'
\set KF  '00000000-0000-4000-8000-00000069f031'
\set LF1 '00000000-0000-4000-8000-00000069f041'
\set LF2 '00000000-0000-4000-8000-00000069f042'
\set LF3 '00000000-0000-4000-8000-00000069f043'
\set MH  '00000000-0000-4000-8000-00000069f051'
\set MK  '00000000-0000-4000-8000-00000069f052'
\set PFH '00000000-0000-4000-8000-00000069f061'
\set PFK '00000000-0000-4000-8000-00000069f062'
begin;
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data)
values (:'UAF', 'authenticated', 'authenticated', :'PAF', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
set local role gym_op_center;
select private.provision_center(:'CF', 'gtj6 커밋', '시험로 69', '02-000-6999', '평일 06~22', '커밋 시험 센터', 10080, 60, 180, 120, 5) \g /dev/null
reset role;
set local role gym_op_admin;
select private.grant_admin(:'CF', :'UAF', :'AF') \g /dev/null
reset role;
set local role gym_deploy;
create policy gtj6_fx_types_insert on app.class_types for insert to gym_deploy with check (true);
create policy gtj6_fx_classes_insert on app.classes for insert to gym_deploy with check (true);
create policy gtj6_fx_cm_insert on app.center_members for insert to gym_deploy with check (true);
insert into app.class_types (id, center_id, name) values (:'KF', :'CF', '커밋 시험 종류');
insert into app.classes (id, center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity, wait_capacity,
                         opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
select l, :'CF', :'KF', t, '설명', '강사', pg_catalog.now() + st, pg_catalog.now() + st + interval '1 hour', 10, 5,
       pg_catalog.now() - interval '1 day', pg_catalog.now() + st - interval '10 minutes', pg_catalog.now() + interval '1 day',
       pg_catalog.now() + st - interval '5 minutes', true
  from (values (:'LF1'::uuid, '커밋 요가 1', interval '2 days'), (:'LF2'::uuid, '커밋 요가 2', interval '3 days'),
               (:'LF3'::uuid, '커밋 요가 3', interval '4 days')) v(l, t, st);
insert into app.center_members (id, center_id, member_id, status, approved_at, sort_order) values
  (:'MH', :'CF', :'NH', 'active', pg_catalog.now(), 1), (:'MK', :'CF', :'NK', 'active', pg_catalog.now(), 1);
drop policy gtj6_fx_types_insert on app.class_types;
drop policy gtj6_fx_classes_insert on app.classes;
drop policy gtj6_fx_cm_insert on app.center_members;
reset role;
-- 시험 전용 실행 역할(커밋, 끝 정리에서 정책·권한과 함께 지움)
create role gtj6_exec nologin noinherit nobypassrls;
grant gtj6_exec to postgres with inherit false, set true;   -- 만든 역할에 postgres 가 SET ROLE 하려면 명시 구성원 행이 필요(ADMIN 행만으로는 거절)
set local role gym_deploy;
grant usage on schema app, core to gtj6_exec;
grant select, insert, update on app.passes, app.bookings, app.pass_holds to gtj6_exec;
grant select, insert on app.pass_class_types, app.booking_events, app.pass_ledger to gtj6_exec;
grant select on app.classes, app.center_members to gtj6_exec;
create policy gtj6_exec_passes on app.passes for all to gtj6_exec using (true) with check (true);
create policy gtj6_exec_bookings on app.bookings for all to gtj6_exec using (true) with check (true);
create policy gtj6_exec_holds on app.pass_holds for all to gtj6_exec using (true) with check (true);
create policy gtj6_exec_pct on app.pass_class_types for all to gtj6_exec using (true) with check (true);
create policy gtj6_exec_events on app.booking_events for all to gtj6_exec using (true) with check (true);
create policy gtj6_exec_ledger on app.pass_ledger for all to gtj6_exec using (true) with check (true);
create policy gtj6_exec_classes on app.classes for select to gtj6_exec using (true);
create policy gtj6_exec_cm on app.center_members for select to gtj6_exec using (true);
grant execute on function core.record_booking_event(text, uuid, uuid, text, app.bookings, text),
  core.apply_ledger(text, uuid, text, uuid, uuid, text, text, app.passes, app.passes),
  core.expire_due_waits(uuid, timestamptz, uuid) to gtj6_exec;
reset role;
set local role gym_notify;
grant execute on function core.notify(uuid, uuid, text, uuid, text, uuid, uuid, uuid) to gtj6_exec;
reset role;
-- 14·15·19 발급(issue)
set local role gtj6_exec;
insert into app.passes (id, center_id, center_member_id, issued_by, name, kind, starts_on, ends_on, total_uses, remaining_uses,
                        cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit, holds_left) values
  (:'PFH', :'CF', :'MH', :'AF', '커밋 10회권', 'count', (pg_catalog.now() at time zone 'Asia/Seoul')::date, (pg_catalog.now() at time zone 'Asia/Seoul')::date + 30, 10, 10, 3, 3, 0, 0, 0, 0),
  (:'PFK', :'CF', :'MK', :'AF', '커밋 10회권', 'count', (pg_catalog.now() at time zone 'Asia/Seoul')::date, (pg_catalog.now() at time zone 'Asia/Seoul')::date + 30, 10, 10, 3, 3, 0, 0, 0, 0);
insert into app.pass_class_types (center_id, pass_id, class_type_id) values (:'CF', :'PFH', :'KF'), (:'CF', :'PFK', :'KF');
select core.apply_ledger('admin', :'AF', 'issue', null, null, 'issue', null, null::app.passes, p) from app.passes p where id in (:'PFH', :'PFK') \g /dev/null
reset role;
commit;
\echo FIXTURE_DONE
