-- 작업 6 시험 데이터(열린 거래 안에서 \ir 로 불러 쓴다. 호출 파일이 끝에 롤백한다). postgres 로 실행, 시험 도구 SET 창 필요.
-- 회원(C1 은 시험 센터, C2 는 다른 센터)
--   N1: C1·C2 active(M1·M1C2), 세션 S1·S1B 둘 다 유효, 기기 V1(S1)·V1B(S1B)   → 적격 기기 2대
--   N2: C1 active(M2), push_enabled=false, 기기 V2                              → 전체 OFF
--   N3: C1 active(M3), 22 booked=false, 기기 V3                                 → 종류 OFF(booked 만)
--   N4: C1 active(M4), 기기 없음                                                → 미등록
--   N5: C1 active(M5), 기기 V5 의 세션 S5X 는 미러에 없음(끝난 세션)            → 무효 세션
--   N6: C1 active(M6), 기기 V6 의 세션 S6 에 25 remove_device 종료 표식          → 종료 표식
--   N7: C1 disconnected(M7)                                                     → 비활성(일반 알림 0건)
--   N8: 08 없음, C1 신청 approved(J8A)·C2 신청 rejected(J8R)                    → 등록 결과(연결 예외)
--   U9: 01 없음(미완료), UA: 관리자 전용(관리 표시, C1·C2 유효 A1·A2)
-- 회차(C1): L1 일반 미래, L2 취소 마감 지남(대기 정리 대상), L3 폐강, L4 마감 전, L5 취소 마감 지남(해제 사전 정리 시험), L6 사건 시험,
--   L7·L8 원장 시험
-- 쓰기 업무 경로가 이 범위에 없는 표(01·06·08·12·13·22·23·25)는 배포 역할이 이 거래 안에서만 시험 정책(gtj6_*)을 만들었다 지운다.
-- 14~19 의 발급·예약은 작업 7~10 의 실행 소유자를 흉내 내는 시험 전용 실행 역할 gtj6_exec(이 거래 안에서만 생성)가
-- 작업 6 의 core 함수(apply_ledger·record_booking_event·expire_due_waits·notify)로 쓴다.
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data) values
  (:'U1', 'authenticated', 'authenticated', :'P_1', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U2', 'authenticated', 'authenticated', :'P_2', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U3', 'authenticated', 'authenticated', :'P_3', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U4', 'authenticated', 'authenticated', :'P_4', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U5', 'authenticated', 'authenticated', :'P_5', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U6', 'authenticated', 'authenticated', :'P_6', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U7', 'authenticated', 'authenticated', :'P_7', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U8', 'authenticated', 'authenticated', :'P_8', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U9', 'authenticated', 'authenticated', :'P_9', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'UA', 'authenticated', 'authenticated', :'P_A', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
insert into auth.sessions (id, user_id) values
  (:'S1', :'U1'), (:'S1B', :'U1'), (:'S2', :'U2'), (:'S3', :'U3'), (:'S4', :'U4'), (:'S5', :'U5'), (:'S6', :'U6'),
  (:'S7', :'U7'), (:'S8', :'U8'), (:'S9', :'U9'), (:'SA', :'UA');

-- 01 회원 여덟 명(31 은 가입 소유자 경로, 01 은 시험 정책)
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1'), (:'U2'), (:'U3'), (:'U4'), (:'U5'), (:'U6'), (:'U7'), (:'U8');
reset role;
set local role gym_deploy;
create policy gtj6_setup_members_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (id, auth_user_id, phone, name, birth_date, gender, push_enabled) values
  (:'N1', :'U1', :'P_1', '가온', '2000-01-01', 'female', true),
  (:'N2', :'U2', :'P_2', '나린', '1999-02-02', 'male', false),
  (:'N3', :'U3', :'P_3', '다온', '1998-03-03', 'female', true),
  (:'N4', :'U4', :'P_4', '라온', '1997-04-04', 'male', true),
  (:'N5', :'U5', :'P_5', '마루', '1996-05-05', 'female', true),
  (:'N6', :'U6', :'P_6', '바름', '1995-06-06', 'male', true),
  (:'N7', :'U7', :'P_7', '사랑', '1994-07-07', 'female', true),
  (:'N8', :'U8', :'P_8', '아라', '1993-08-08', 'male', true);
drop policy gtj6_setup_members_insert on app.members;
reset role;

-- 05·11 시험 센터(O2)와 04 관리 권한(O3)
set local role gym_op_center;
select private.provision_center(:'C1', 'gtj6 새벽', '시험로 61', '02-000-6901', '평일 06~22', '시험 센터 61', 10080, 60, 180, 120, 5) \g /dev/null
select private.provision_center(:'C2', 'gtj6 노을', '시험로 62', '02-000-6902', '평일 06~22', '시험 센터 62', 10080, 60, 180, 120, 5) \g /dev/null
reset role;
set local role gym_op_admin;
select private.grant_admin(:'C1', :'UA', :'A1') \g /dev/null
select private.grant_admin(:'C2', :'UA', :'A2') \g /dev/null
reset role;

-- 12·13·08·06·22·23·25(시험 정책, 이 거래 안에서만)
set local role gym_deploy;
create policy gtj6_setup_types_insert on app.class_types for insert to gym_deploy with check (true);
create policy gtj6_setup_classes_insert on app.classes for insert to gym_deploy with check (true);
create policy gtj6_setup_cm_insert on app.center_members for insert to gym_deploy with check (true);
create policy gtj6_setup_jr_insert on app.join_requests for insert to gym_deploy with check (true);
create policy gtj6_setup_np_insert on app.notification_preferences for insert to gym_deploy with check (true);
create policy gtj6_setup_pd_insert on app.push_devices for insert to gym_deploy with check (true);
create policy gtj6_setup_cr_insert on app.command_results for insert to gym_deploy with check (true);
insert into app.class_types (id, center_id, name) values (:'K1', :'C1', '시험 종류 61'), (:'K2', :'C2', '시험 종류 62');
-- 시각은 now() 기준 상대값(한 거래 안이라 고정). 한국 날짜·시각 문구는 판정 쪽에서 같은 식으로 계산한다.
insert into app.classes (id, center_id, class_type_id, title, description, instructor_name, starts_at, ends_at, capacity, wait_capacity,
                         opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible, cancelled_at)
select l, c, k, t, '설명', '강사', pg_catalog.now() + st, pg_catalog.now() + st + interval '1 hour', 5, 5,
       pg_catalog.now() - interval '1 day', pg_catalog.now() + st - interval '10 minutes', pg_catalog.now() + cc,
       pg_catalog.now() + st - interval '5 minutes', true, ca
  from (values (:'L1'::uuid, :'C1'::uuid, :'K1'::uuid, '기초 요가', interval '2 days', interval '1 day', null::timestamptz),
               (:'L2'::uuid, :'C1'::uuid, :'K1'::uuid, '저녁 요가', interval '1 hour', interval '-1 minute', null::timestamptz),
               (:'L3'::uuid, :'C1'::uuid, :'K1'::uuid, '필라테스', interval '3 days', interval '2 days', pg_catalog.now()),
               (:'L4'::uuid, :'C1'::uuid, :'K1'::uuid, '아침 요가', interval '4 days', interval '3 days', null::timestamptz),
               (:'L5'::uuid, :'C1'::uuid, :'K1'::uuid, '근력 운동', interval '2 hours', interval '-2 minutes', null::timestamptz),
               (:'L6'::uuid, :'C1'::uuid, :'K1'::uuid, '스트레칭', interval '5 days', interval '4 days', null::timestamptz),
               (:'L7'::uuid, :'C1'::uuid, :'K1'::uuid, '원장 시험 1', interval '6 days', interval '5 days', null::timestamptz),
               (:'L8'::uuid, :'C1'::uuid, :'K1'::uuid, '원장 시험 2', interval '7 days', interval '6 days', null::timestamptz),
               (:'LC2'::uuid, :'C2'::uuid, :'K2'::uuid, '노을 요가', interval '2 days', interval '1 day', null::timestamptz)) v(l, c, k, t, st, cc, ca);
insert into app.center_members (id, center_id, member_id, status, approved_at, sort_order, disconnected_at) values
  (:'M1', :'C1', :'N1', 'active', pg_catalog.now() - interval '10 days', 1, null),
  (:'M1C2', :'C2', :'N1', 'active', pg_catalog.now() - interval '9 days', 2, null),
  (:'M2', :'C1', :'N2', 'active', pg_catalog.now() - interval '10 days', 1, null),
  (:'M3', :'C1', :'N3', 'active', pg_catalog.now() - interval '10 days', 1, null),
  (:'M4', :'C1', :'N4', 'active', pg_catalog.now() - interval '10 days', 1, null),
  (:'M5', :'C1', :'N5', 'active', pg_catalog.now() - interval '10 days', 1, null),
  (:'M6', :'C1', :'N6', 'active', pg_catalog.now() - interval '10 days', 1, null),
  (:'M7', :'C1', :'N7', 'disconnected', pg_catalog.now() - interval '10 days', null, pg_catalog.now() - interval '1 day');
insert into app.join_requests (id, center_id, member_id, status, resolved_at, admin_id) values
  (:'J8A', :'C1', :'N8', 'approved', pg_catalog.now() - interval '1 minute', :'A1'),
  (:'J8R', :'C2', :'N8', 'rejected', pg_catalog.now() - interval '1 minute', :'A2');
insert into app.notification_preferences (member_id, kind, enabled) values (:'N3', 'booked', false);
insert into app.push_devices (id, member_id, session_id, token, platform, token_kind, registered_at) values
  (:'V1', :'N1', :'S1', :'T1', 'ios', 'expo', pg_catalog.now() - interval '1 hour'),
  (:'V1B', :'N1', :'S1B', :'T1B', 'android', 'expo', pg_catalog.now() - interval '1 hour'),
  (:'V2', :'N2', :'S2', :'T2', 'ios', 'expo', pg_catalog.now() - interval '1 hour'),
  (:'V3', :'N3', :'S3', :'T3', 'android', 'expo', pg_catalog.now() - interval '1 hour'),
  (:'V5', :'N5', :'S5X', :'T5', 'ios', 'expo', pg_catalog.now() - interval '1 hour'),
  (:'V6', :'N6', :'S6', :'T6', 'ios', 'expo', pg_catalog.now() - interval '1 hour');
insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
values ('member', :'N6', 'remove_device', :'RX', pg_catalog.sha256('gtj6'::bytea), 'OK', :'S6');
drop policy gtj6_setup_types_insert on app.class_types;
drop policy gtj6_setup_classes_insert on app.classes;
drop policy gtj6_setup_cm_insert on app.center_members;
drop policy gtj6_setup_jr_insert on app.join_requests;
drop policy gtj6_setup_np_insert on app.notification_preferences;
drop policy gtj6_setup_pd_insert on app.push_devices;
drop policy gtj6_setup_cr_insert on app.command_results;
reset role;

-- 시험 전용 실행 역할(작업 7 의 실행 소유자 자리). 이 거래 안에서만 만들고 롤백한다. 받는 권한은 core 함수 네 개 EXECUTE 와
-- 14~19·13·08 의 업무 열(시험 정책 gtj6_exec_*, 조건 true). 실제 실행 소유자의 정책·열은 작업 7 에서 정한다(기록 인계).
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

-- 요청 문맥(검증된 JWT 의 claims) 도우미
create function pg_temp.gtj6_claims(p_u uuid, p_s uuid) returns void
  language sql as $$
  select pg_catalog.set_config('request.jwt.claims',
    case when p_u is null then ''
         else pg_catalog.json_build_object('role', 'authenticated', 'sub', p_u, 'session_id', p_s, 'aal', 'aal1')::text end, true)
$$;

-- 발급(작업 9 issue_pass 의 14 생성 + core.apply_ledger(issue) 흉내). gtj6_exec 로 실행
create function pg_temp.gtj6_issue(p_id uuid, p_c uuid, p_m uuid, p_a uuid, p_kind text, p_total integer, p_cancel integer,
                                   p_hold_days integer, p_holds integer, p_k uuid) returns uuid
  language plpgsql as $f$
declare a app.passes;
begin
  set local role gtj6_exec;
  insert into app.passes (id, center_id, center_member_id, issued_by, name, kind, starts_on, ends_on, total_uses, remaining_uses,
                          cancel_limit, cancels_left, hold_days_limit, hold_days_left, hold_count_limit, holds_left)
  values (p_id, p_c, p_m, p_a, case p_kind when 'count' then '그룹 ' || p_total || '회권' else '1개월 자유권' end, p_kind,
          (pg_catalog.now() at time zone 'Asia/Seoul')::date - 1, (pg_catalog.now() at time zone 'Asia/Seoul')::date + 30,
          p_total, p_total, p_cancel, p_cancel, p_hold_days, p_hold_days, p_holds, p_holds)
  returning * into a;
  insert into app.pass_class_types (center_id, pass_id, class_type_id) values (p_c, p_id, p_k);
  perform core.apply_ledger('admin', p_a, 'issue', null, null, 'issue', null, null::app.passes, a);
  reset role;
  return p_id;
end $f$;

-- 예약 생성(작업 10 book_class·join_waitlist 흉내): 17 삽입 → 18 create → 횟수제 확정이면 19 debit. gtj6_exec 로 실행
create function pg_temp.gtj6_book(p_b uuid, p_c uuid, p_m uuid, p_l uuid, p_p uuid, p_status text, p_wait_no bigint) returns uuid
  language plpgsql as $f$
declare b app.bookings; p0 app.passes; p1 app.passes;
begin
  set local role gtj6_exec;
  insert into app.bookings (id, center_id, center_member_id, class_id, pass_id, status, wait_no, waited_at, confirmed_at, confirmed_via)
  values (p_b, p_c, p_m, p_l, p_p, p_status,
          case when p_status = 'waiting' then p_wait_no end, case when p_status = 'waiting' then pg_catalog.now() end,
          case when p_status = 'confirmed' then pg_catalog.now() end, case when p_status = 'confirmed' then 'member' end);
  perform core.record_booking_event('member', null, p_b, 'create', null::app.bookings, null);
  select * into p0 from app.passes where id = p_p;
  if p_status = 'confirmed' and p0.kind = 'count' then
    p1 := p0; p1.remaining_uses := p0.remaining_uses - 1;
    perform core.apply_ledger('member', null, 'debit', p_b, null, 'debit', null, p0, p1);
  end if;
  reset role;
  return p_b;
end $f$;

-- 회차 문구(core.notify 와 같은 식): "M월 D일 (요일) HH:MM 제목"
create function pg_temp.gtj6_when(p_l uuid) returns text language sql as $$
  select pg_catalog.to_char(x.starts_at at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') || ' ('
         || (array['일', '월', '화', '수', '목', '금', '토'])[pg_catalog.date_part('dow', x.starts_at at time zone 'Asia/Seoul')::integer + 1]
         || ') ' || pg_catalog.to_char(x.starts_at at time zone 'Asia/Seoul', 'HH24:MI') || ' ' || x.title
    from app.classes x where x.id = p_l
$$;

-- 수강권 발급(14·15·19 issue)
select pg_temp.gtj6_issue(:'P1', :'C1', :'M1', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P2', :'C1', :'M2', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P3', :'C1', :'M3', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P4', :'C1', :'M4', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P5', :'C1', :'M5', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P6', :'C1', :'M6', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P7', :'C1', :'M7', :'A1', 'count', 10, 3, 10, 2, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P8', :'C1', :'M1', :'A1', 'unlimited', null, 2, 0, 0, :'K1') \g /dev/null
select pg_temp.gtj6_issue(:'P1C2', :'C2', :'M1C2', :'A2', 'count', 5, null, 0, 0, :'K2') \g /dev/null
-- 예약: L1 확정(B1~B6, M7 은 해제 뒤 남은 확정 B7 을 시험 정책 없이 실행 역할로 넣음), L2 대기(BW1 N1·BW2 N3·BW7 N7),
--       L4 마감 전 대기(BW3 N1), L5 대기(BW4 N4), L3 폐강 회차의 확정·대기(BC1 N1·BC3 N3), L6 사건 시험용 대기(BE1 N1)
select pg_temp.gtj6_book(:'B1', :'C1', :'M1', :'L1', :'P1', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'B2', :'C1', :'M2', :'L1', :'P2', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'B3', :'C1', :'M3', :'L1', :'P3', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'B4', :'C1', :'M4', :'L1', :'P4', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'B5', :'C1', :'M5', :'L1', :'P5', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'B6', :'C1', :'M6', :'L1', :'P6', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'B7', :'C1', :'M7', :'L1', :'P7', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'BW1', :'C1', :'M1', :'L2', :'P1', 'waiting', 1) \g /dev/null
select pg_temp.gtj6_book(:'BW2', :'C1', :'M3', :'L2', :'P3', 'waiting', 2) \g /dev/null
select pg_temp.gtj6_book(:'BW7', :'C1', :'M7', :'L2', :'P7', 'waiting', 3) \g /dev/null
select pg_temp.gtj6_book(:'BW3', :'C1', :'M1', :'L4', :'P1', 'waiting', 1) \g /dev/null
select pg_temp.gtj6_book(:'BW4', :'C1', :'M4', :'L5', :'P4', 'waiting', 1) \g /dev/null
select pg_temp.gtj6_book(:'BC1', :'C1', :'M1', :'L3', :'P1', 'confirmed', null) \g /dev/null
select pg_temp.gtj6_book(:'BC3', :'C1', :'M3', :'L3', :'P3', 'waiting', 1) \g /dev/null
select pg_temp.gtj6_book(:'BE1', :'C1', :'M1', :'L6', :'P1', 'waiting', 1) \g /dev/null
