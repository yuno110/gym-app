-- 로컬 db reset 전용 센터 시드(여정 작업 4, 08-backend.md:23 "두 센터와 설정, 두 수업 종류, 실행일 기준 노출 회차를 시드로 둔다").
-- 클라우드에는 시드를 올리지 않는다(오케스트레이터 결정 2026-12-17). supabase/seed.sql(약관·앱 버전, 생성 파일) 다음에 실행한다
-- (config.jsonc db.seed.sql_paths). 실행 기록: docs/backend/evidence/2026-12-17-journey-4.md
--   05·11: O2 provision_center 를 운영 실행 역할 gym_op_center 로 부른다(seed.sql 의 O1·O4 와 같은 방식).
--   12·13: 쓰기 함수(40 create_class_type·41 create_class)가 작업 7 접수 뒤라 08:100 의 시드 직접 삽입으로 넣는다.
--          배포 역할이 이 거래 안에서만 시험 정책(seed4_*)을 만들고 같은 거래에서 지운다. 남지 않았는지는 작업 4 실행기가 본다.
--   회차 시각: 실행일(서버 한국 날짜 D) 다음 날 19:00·20:00 한국 시각. 네 시각은 C1 설정(오픈 10080·예약 마감 60·취소 마감 180·
--          알림 120분 전)으로 계산한다(04:314 create_class 와 같은 규칙). 대기 정원은 설정값 5.
-- SET 은 이 거래 안에서만 켰다 끈다(06 배포 거래의 SET 과 같은 규칙).
begin;
grant gym_op_center, gym_deploy to postgres with inherit false, set true;

set role gym_op_center;
select private.provision_center('00000000-0000-4000-8000-00000c000001'::uuid, '새봄 센터', '시험로 1', '02-000-0001',
                                '평일 06:00~22:00', '시드 센터 1(로컬 시험용)', 10080, 60, 180, 120, 5);
select private.provision_center('00000000-0000-4000-8000-00000c000002'::uuid, '바람 센터', '시험로 2', '02-000-0002',
                                '평일 09:00~21:00', '시드 센터 2(로컬 시험용)', 10080, 60, 180, 120, 3);
reset role;

set role gym_deploy;
create policy seed4_class_types_insert on app.class_types for insert to gym_deploy with check (true);
create policy seed4_classes_insert on app.classes for insert to gym_deploy with check (true);
insert into app.class_types (id, center_id, name) values
  ('00000000-0000-4000-8000-00000c100001', '00000000-0000-4000-8000-00000c000001', '매트'),
  ('00000000-0000-4000-8000-00000c100002', '00000000-0000-4000-8000-00000c000001', '기구');
insert into app.classes (id, center_id, class_type_id, title, description, instructor_name, starts_at, ends_at,
                         capacity, wait_capacity, opens_at, booking_closes_at, cancel_closes_at, remind_at, is_visible)
select v.id::uuid, '00000000-0000-4000-8000-00000c000001'::uuid, v.k::uuid, v.title, v.descr, v.inst,
       x.starts_at, x.starts_at + interval '1 hour', v.cap, 5,
       x.starts_at - interval '10080 minutes', x.starts_at - interval '60 minutes',
       x.starts_at - interval '180 minutes', x.starts_at - interval '120 minutes', true
  from (values ('00000000-0000-4000-8000-00000c200001', '00000000-0000-4000-8000-00000c100001', '기초 매트', '호흡 연습', '김예시', 19, 12),
               ('00000000-0000-4000-8000-00000c200002', '00000000-0000-4000-8000-00000c100002', '기구 입문', '기구 사용법', '이예시', 20, 6))
       as v(id, k, title, descr, inst, hh, cap)
 cross join lateral (
   select (((pg_catalog.now() at time zone 'Asia/Seoul')::date + 1)::timestamp + pg_catalog.make_interval(hours => v.hh))
            at time zone 'Asia/Seoul' as starts_at) x;
drop policy seed4_class_types_insert on app.class_types;
drop policy seed4_classes_insert on app.classes;
reset role;

grant gym_op_center, gym_deploy to postgres with inherit false, set false;
commit;
