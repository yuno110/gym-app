-- 작업 4 S·M·A·B·RM·RA 절 시험 데이터(열린 거래 안에서 \ir 로 불러 쓴다. 호출 파일이 끝에 롤백한다). postgres 로 실행, 시험 도구 SET 창 필요.
--   U1 회원 N1: C3·C8 active(C8 이 표시 순서 1), C7 해제, C4·C9 pending(같은 신청 시각), C5 표시 중 rejected, C6 표시 종료 rejected,
--      C3 approved(과거). 알림: C3 일반 미읽음, C8 일반 읽음·31일 지난 미읽음, registration 미읽음, C7(해제 센터) 일반 미읽음
--   U2 회원 N2: 연결·신청 없음(05 는 모두 none, 09 는 빈 목록), C3 pending(동의 있음)
--   U3 회원 N3: C3 pending(동의 없음 → consented false), 알림 registration 읽음·31일 지난 disconnected 미읽음(globalUnread false)
--   U4 미완료(01 없음, 04 매핑 없음): 가입 정상 경로
--   U5 관리자 전용(관리 표시, C3 유효 A5)   U6 관리자 전용(관리 표시, C4·C5·C6 유효 A)
--   U7 관리자 전용(관리 표시, C3 의 A7 회수)
--   U8 매핑만(관리 표시를 지운 뒤 C3 의 A8 회수)   U9 매핑만(관리 표시를 지움, C3 유효 A9)
-- 센터·04 는 운영 함수(O2·O3)를 운영 실행 역할로 부른다. 01·08·06·07·12·13·21 은 쓰기 업무 경로가 이 범위에 없어(가입은 작업 3 실행기,
-- 신청·승인은 작업 8, 알림은 작업 6) 배포 역할이 이 거래 안에서만 시험 정책(gtj4_*)을 만들었다 지운다(작업 2·3 시험과 같은 방식).
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data) values
  (:'U1', 'authenticated', 'authenticated', :'P1', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U2', 'authenticated', 'authenticated', :'P2', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U3', 'authenticated', 'authenticated', :'P3', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U4', 'authenticated', 'authenticated', :'P4', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U5', 'authenticated', 'authenticated', :'P5', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U6', 'authenticated', 'authenticated', :'P6', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U7', 'authenticated', 'authenticated', :'P7', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U8', 'authenticated', 'authenticated', :'P8', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U9', 'authenticated', 'authenticated', :'P9', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
insert into auth.sessions (id, user_id) values
  (:'S1', :'U1'), (:'S2', :'U2'), (:'S3', :'U3'), (:'S4', :'U4'), (:'S5', :'U5'), (:'S6', :'U6'), (:'S7', :'U7'),
  (:'S8', :'U8'), (:'S9', :'U9');

-- 거래 안 시험 약관(O1 publish_terms 경유, 운영 실행 역할): 07 의 center_share, B 절 가입의 service·privacy
set local role gym_op_terms;
select private.publish_terms(:'TS', 'service', 'gtj4-cur', 'http://127.0.0.1:8790/terms/service/' || :'TS' || '.html', pg_catalog.now() - interval '1 minute', true) \g /dev/null
select private.publish_terms(:'TP', 'privacy', 'gtj4-cur', 'http://127.0.0.1:8790/terms/privacy/' || :'TP' || '.html', pg_catalog.now() - interval '1 minute', true) \g /dev/null
select private.publish_terms(:'TC', 'center_share', 'gtj4-cur', 'http://127.0.0.1:8790/terms/center_share/' || :'TC' || '.html', pg_catalog.now() - interval '1 minute', true) \g /dev/null
reset role;

-- 01 회원 세 명(31 은 가입 소유자 경로, 01 은 시험 정책)
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1'), (:'U2'), (:'U3');
reset role;
set local role gym_deploy;
create policy gtj4_setup_members_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (id, auth_user_id, phone, name, birth_date, gender) values
  (:'N1', :'U1', :'P1', '가람', '2000-01-01', 'female'),
  (:'N2', :'U2', :'P2', '나래', '1999-02-02', 'male'),
  (:'N3', :'U3', :'P3', '다솜', '1998-03-03', 'female');
drop policy gtj4_setup_members_insert on app.members;
reset role;

-- 05·11 시험 센터(O2)
set local role gym_op_center;
select private.provision_center(:'C3', 'gtj4 하늘', '시험로 3', '02-000-4903', '평일 09~21', '시험 센터 3', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C4', 'gtj4 동명', '시험로 4', '02-000-4904', '평일 09~21', '시험 센터 4', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C5', 'gtj4 동명', '시험로 5', '02-000-4905', '평일 09~21', '시험 센터 5', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C6', 'GTJ4 Mixed', '시험로 6', '02-000-4906', '평일 09~21', '시험 센터 6', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C7', 'gtj4 해제', '시험로 7', '02-000-4907', '평일 09~21', '시험 센터 7', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C8', 'gtj4 바다', '시험로 8', '02-000-4908', '평일 09~21', '시험 센터 8', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C9', 'gtj4 아홉', '시험로 9', '02-000-4909', '평일 09~21', '시험 센터 9', 10080, 60, 180, 120, 5) \g /dev/null
reset role;

-- 04 관리 권한(O3). U8·U9 는 부여 뒤 관리 표시를 지우고(30 미러 트리거가 행 삭제), U7·U8 은 회수
set local role gym_op_admin;
select private.grant_admin(:'C3', :'U5', :'A5') \g /dev/null
select private.grant_admin(:'C4', :'U6', :'A6') \g /dev/null
select private.grant_admin(:'C5', :'U6', :'A6C5') \g /dev/null
select private.grant_admin(:'C6', :'U6', :'A6C6') \g /dev/null
select private.grant_admin(:'C3', :'U7', :'A7') \g /dev/null
select private.grant_admin(:'C3', :'U8', :'A8') \g /dev/null
select private.grant_admin(:'C3', :'U9', :'A9') \g /dev/null
select private.revoke_admin(:'C3', :'A7') \g /dev/null
reset role;
update auth.users set raw_app_meta_data = '{"provider":"phone","providers":["phone"]}' where id in (:'U8', :'U9');
set local role gym_op_admin;
select private.revoke_admin(:'C3', :'A8') \g /dev/null
reset role;

-- 12·13·08·06·07·21(시험 정책, 이 거래 안에서만)
set local role gym_deploy;
create policy gtj4_setup_types_insert on app.class_types for insert to gym_deploy with check (true);
create policy gtj4_setup_classes_insert on app.classes for insert to gym_deploy with check (true);
create policy gtj4_setup_cm_insert on app.center_members for insert to gym_deploy with check (true);
create policy gtj4_setup_jr_insert on app.join_requests for insert to gym_deploy with check (true);
create policy gtj4_setup_cc_insert on app.center_consents for insert to gym_deploy with check (true);
create policy gtj4_setup_nt_insert on app.notifications for insert to gym_deploy with check (true);
insert into app.class_types (id, center_id, name) values (:'K3', :'C3', '시험 종류 3'), (:'K7', :'C7', '시험 종류 7'), (:'K8', :'C8', '시험 종류 8');
insert into app.classes (id, center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity, wait_capacity,
                         opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
select l, c, k, '시험 회차', '설명', '강사', pg_catalog.now() + interval '2 days', pg_catalog.now() + interval '2 days 1 hour', 5, 1,
       pg_catalog.now() - interval '1 day', pg_catalog.now() + interval '2 days' - interval '1 hour',
       pg_catalog.now() + interval '2 days' - interval '3 hours', pg_catalog.now() + interval '2 days' - interval '2 hours', true
  from (values (:'L3'::uuid, :'C3'::uuid, :'K3'::uuid), (:'L7'::uuid, :'C7'::uuid, :'K7'::uuid), (:'L8'::uuid, :'C8'::uuid, :'K8'::uuid)) v(l, c, k);
insert into app.center_members (id, center_id, member_id, status, approved_at, sort_order, disconnected_at) values
  (:'M1C3', :'C3', :'N1', 'active', pg_catalog.now() - interval '10 days', 2, null),
  (:'M1C8', :'C8', :'N1', 'active', pg_catalog.now() - interval '9 days', 1, null),
  (:'M1C7', :'C7', :'N1', 'disconnected', pg_catalog.now() - interval '20 days', null, pg_catalog.now() - interval '5 days');
insert into app.join_requests (id, center_id, member_id, status, resolved_at, admin_id, rejection_card_ended_at, created_at) values
  (:'J1C4', :'C4', :'N1', 'pending', null, null, null, date_trunc('second', pg_catalog.now()) - interval '2 hours'),
  (:'J1C9', :'C9', :'N1', 'pending', null, null, null, date_trunc('second', pg_catalog.now()) - interval '2 hours'),
  (:'J1C5', :'C5', :'N1', 'rejected', pg_catalog.now() - interval '50 minutes', :'A6C5', null, pg_catalog.now() - interval '1 hour'),
  (:'J1C6', :'C6', :'N1', 'rejected', pg_catalog.now() - interval '5 hours', :'A6C6', pg_catalog.now() - interval '4 hours', pg_catalog.now() - interval '6 hours'),
  (:'J1C3', :'C3', :'N1', 'approved', pg_catalog.now() - interval '10 days', :'A5', null, pg_catalog.now() - interval '11 days'),
  (:'J2C3', :'C3', :'N2', 'pending', null, null, null, pg_catalog.now() - interval '3 hours'),
  (:'J3C3', :'C3', :'N3', 'pending', null, null, null, pg_catalog.now() - interval '2 hours');
insert into app.center_consents (request_id, center_id, subject_id, term_id, accepted_at) values
  (:'J1C4', :'C4', :'N1', :'TC', pg_catalog.now() - interval '2 hours'),
  (:'J1C9', :'C9', :'N1', :'TC', pg_catalog.now() - interval '2 hours'),
  (:'J2C3', :'C3', :'N2', :'TC', pg_catalog.now() - interval '3 hours');
insert into app.notifications (id, member_id, center_id, kind, event_key, title, body, registration_result, class_id, class_date,
                               read_at, created_at) values
  (:'F1', :'N1', :'C3', 'class_cancelled', 'gtj4:F1', '폐강', '시험', null, :'L3', current_date + 2, null, pg_catalog.now() - interval '1 day'),
  (:'F2', :'N1', :'C8', 'class_cancelled', 'gtj4:F2', '폐강', '시험', null, :'L8', current_date + 2, pg_catalog.now() - interval '1 hour', pg_catalog.now() - interval '2 hours'),
  (:'F3', :'N1', :'C8', 'class_cancelled', 'gtj4:F3', '폐강', '시험', null, :'L8', current_date + 2, null, pg_catalog.now() - interval '31 days'),
  (:'F4', :'N1', :'C8', 'registration', 'gtj4:F4', '등록 승인', '시험', 'approved', null, null, null, pg_catalog.now() - interval '1 hour'),
  (:'F5', :'N1', :'C7', 'class_cancelled', 'gtj4:F5', '폐강', '시험', null, :'L7', current_date + 2, null, pg_catalog.now() - interval '1 hour'),
  (:'F6', :'N3', :'C3', 'registration', 'gtj4:F6', '등록 거절', '시험', 'rejected', null, null, pg_catalog.now() - interval '10 minutes', pg_catalog.now() - interval '1 hour'),
  (:'F7', :'N3', :'C3', 'disconnected', 'gtj4:F7', '연결 해제', '시험', null, null, null, null, pg_catalog.now() - interval '31 days');
drop policy gtj4_setup_types_insert on app.class_types;
drop policy gtj4_setup_classes_insert on app.classes;
drop policy gtj4_setup_cm_insert on app.center_members;
drop policy gtj4_setup_jr_insert on app.join_requests;
drop policy gtj4_setup_cc_insert on app.center_consents;
drop policy gtj4_setup_nt_insert on app.notifications;
reset role;

-- 요청 문맥(검증된 JWT 의 claims) 도우미. method 가 'none' 이면 amr 없음. age_s 는 그 인증 방식 시각이 지금보다 몇 초 전인지.
create function pg_temp.gtj4_claims(p_u uuid, p_s uuid, p_method text, p_age_s integer) returns void
  language sql as $$
  select pg_catalog.set_config('request.jwt.claims',
    case when p_u is null then ''
         when p_method = 'none' then
      pg_catalog.json_build_object('role', 'authenticated', 'sub', p_u, 'session_id', p_s)::text
    else
      pg_catalog.json_build_object('role', 'authenticated', 'sub', p_u, 'session_id', p_s, 'aal', 'aal1',
        'amr', pg_catalog.json_build_array(pg_catalog.json_build_object('method', p_method,
          'timestamp', (extract(epoch from pg_catalog.clock_timestamp()) - p_age_s)::bigint)))::text
    end, true)
$$;
