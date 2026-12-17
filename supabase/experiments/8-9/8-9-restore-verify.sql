-- 복원 전후 대조용 추가 사실(8-9-catalog.sql 과 함께 쓴다). 01 행 수와 런타임 동작(모두 롤백)을 FACT 로 낸다.
\set ON_ERROR_STOP 0
\set VERBOSITY sqlstate
\pset tuples_only on
\pset format unaligned
\pset pager off
-- 01 행 수: postgres 는 01 권한이 없으므로 번호 동기화 소유자(정책 using auth_user_id is not null)로 센다.
set role gym_phone_sync;
select 'FACT|rows.app.members|' || count(*) from app.members;
reset role;
-- 런타임: 소유자의 FORCE RLS 기본 거절, 31 에 없는 계정의 01, 안전망(01 참조 계정 삭제), 세션 미러 트리거 동작
begin;
set local role gym_deploy;
insert into app.members (auth_user_id, phone, name, birth_date, gender) values ('00000000-0000-4000-8000-000000890101', '821000008982', 'x', '2000-01-01', 'male');
rollback;
\warn RT|owner_force_rls_end
begin;
delete from auth.users where id = '00000000-0000-4000-8000-000000890101';
rollback;
\warn RT|safety_net_end
begin;
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-000000891102', '00000000-0000-4000-8000-000000890101');
select 'FACT|rt.session_trigger|' || count(*) from private.auth_session_mirror where session_id = '00000000-0000-4000-8000-000000891102';
rollback;
