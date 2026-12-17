-- (로컬 X 절) 같은 (C,U,A) grant_admin 동시 호출 시험의 준비(postgres, 커밋). 결정 22(독립 검증 의견 O3).
-- 관리 표시가 있는 시험 계정 UR 과 시험 센터 CR(O2)을 커밋한다. 둘 다 …49xxxx 라 j4-cleanup.sql 이 지운다.
-- 클라우드에서는 돌리지 않는다(지울 수 없는 05·04 행을 커밋하지 않음, 결정 3).
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\ir j4-vars.sql
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data)
values (:'UR', 'authenticated', 'authenticated', :'PR', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
set role gym_op_center;
select private.provision_center(:'CR', 'gtj4 동시', '동시로 1', '02-000-4941', '평일', '동시 부여 시험', 10080, 60, 180, 120, 5) \g /dev/null
reset role;
select 'RACE_SETUP';
