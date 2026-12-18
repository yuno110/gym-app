-- 작업 7 시험 데이터(열린 거래 안에서 \ir 로 불러 쓴다. 호출 파일이 롤백하거나(SQL 시험·탐침) 커밋한다(로컬 여러 연결 시험)).
-- postgres 로 실행, 시험 도구 SET 창 필요(gym_signup·gym_deploy·gym_op_center·gym_op_admin).
--   C1: N1(M1)·N2(M2) active, 관리자 UA 의 A1. 일반 접수·X7·X8·순서 시험용(도래한 대기 없음)
--   C2: N4(M4) active, 관리자 UA 의 A2. 회차 L1(취소 마감 1분 지남)과 N4 의 대기 BW(수강권 P4) → 실행 거래의 마감 정리 대상
--   N3: 01 만(08 없음), U9: 미완료(01 없음), UB: 관리 표시만(04 없음)
-- 쓰기 업무 경로가 이 범위에 없는 표(01·08·12·13·14·17)는 배포 역할이 이 거래 안에서만 시험 정책(gtj7_*)을 만들었다 지운다.
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data) values
  (:'U1', 'authenticated', 'authenticated', :'P_1', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U2', 'authenticated', 'authenticated', :'P_2', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U3', 'authenticated', 'authenticated', :'P_3', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U4', 'authenticated', 'authenticated', :'P_4', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U9', 'authenticated', 'authenticated', :'P_9', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'UA', 'authenticated', 'authenticated', :'P_A', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'UB', 'authenticated', 'authenticated', :'P_B', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
insert into auth.sessions (id, user_id) values
  (:'S1', :'U1'), (:'S1B', :'U1'), (:'S2', :'U2'), (:'S3', :'U3'), (:'S4', :'U4'), (:'S9', :'U9'), (:'SA', :'UA'), (:'SB', :'UB');

set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1'), (:'U2'), (:'U3'), (:'U4');
reset role;
set local role gym_deploy;
create policy gtj7_setup_members_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (id, auth_user_id, phone, name, birth_date, gender, push_enabled) values
  (:'N1', :'U1', :'P_1', '가람', '2000-01-01', 'female', true),
  (:'N2', :'U2', :'P_2', '나래', '1999-02-02', 'male', true),
  (:'N3', :'U3', :'P_3', '다솜', '1998-03-03', 'female', true),
  (:'N4', :'U4', :'P_4', '라온', '1997-04-04', 'male', true);
drop policy gtj7_setup_members_insert on app.members;
reset role;

set local role gym_op_center;
select private.provision_center(:'C1', 'gtj7 아침', '시험로 71', '02-000-7901', '평일 06~22', '시험 센터 71', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C2', 'gtj7 저녁', '시험로 72', '02-000-7902', '평일 06~22', '시험 센터 72', 10080, 60, 180, 120, 5) \g /dev/null
reset role;
set local role gym_op_admin;
select private.grant_admin(:'C1', :'UA', :'A1') \g /dev/null
select private.grant_admin(:'C2', :'UA', :'A2') \g /dev/null
reset role;

set local role gym_deploy;
create policy gtj7_setup_cm_insert on app.center_members for insert to gym_deploy with check (true);
create policy gtj7_setup_types_insert on app.class_types for insert to gym_deploy with check (true);
create policy gtj7_setup_classes_insert on app.classes for insert to gym_deploy with check (true);
create policy gtj7_setup_passes_insert on app.passes for insert to gym_deploy with check (true);
create policy gtj7_setup_bookings_insert on app.bookings for insert to gym_deploy with check (true);
insert into app.center_members (id, center_id, member_id, status, approved_at, sort_order) values
  (:'M1', :'C1', :'N1', 'active', pg_catalog.now() - interval '10 days', 1),
  (:'M2', :'C1', :'N2', 'active', pg_catalog.now() - interval '10 days', 1),
  (:'M4', :'C2', :'N4', 'active', pg_catalog.now() - interval '10 days', 1);
insert into app.class_types (id, center_id, name) values (:'K1', :'C2', '시험 종류 72');
insert into app.classes (id, center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity, wait_capacity,
                         opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
values (:'L1', :'C2', :'K1', '마감 지난 요가', '설명', '강사', pg_catalog.now() + interval '1 hour', pg_catalog.now() + interval '2 hours',
        1, 5, pg_catalog.now() - interval '1 day', pg_catalog.now() + interval '50 minutes', pg_catalog.now() - interval '1 minute',
        pg_catalog.now() + interval '55 minutes', true);
insert into app.passes (id, center_id, center_member_id, issued_by, name, kind, starts_on, ends_on, total_uses, remaining_uses,
                        cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit, holds_left)
values (:'P4', :'C2', :'M4', :'A2', '시험 10회권', 'count', (pg_catalog.now() at time zone 'Asia/Seoul')::date - 1,
        (pg_catalog.now() at time zone 'Asia/Seoul')::date + 30, 10, 10, 3, 3, 0, 0, 0, 0);
insert into app.bookings (id, center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at)
values (:'BW', :'C2', :'M4', :'L1', :'P4', 'waiting', 1, pg_catalog.now() - interval '1 hour');
drop policy gtj7_setup_cm_insert on app.center_members;
drop policy gtj7_setup_types_insert on app.class_types;
drop policy gtj7_setup_classes_insert on app.classes;
drop policy gtj7_setup_passes_insert on app.passes;
drop policy gtj7_setup_bookings_insert on app.bookings;
reset role;
