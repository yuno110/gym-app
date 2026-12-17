-- 복원 시험용 고정 시험 계정 R(관리 표시 true)과 세션 하나를 커밋한다. 29·30 행은 미러 트리거가 만든다(postgres).
-- 31·01 행은 8-9-seed-member.sql 로 이어서 만든다. 정리는 8-9-restore-unseed.sql.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
insert into auth.users (id, aud, role, raw_app_meta_data)
values ('00000000-0000-4000-8000-000000890101', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-000000891101', '00000000-0000-4000-8000-000000890101');
select 'RSEED_DONE';
