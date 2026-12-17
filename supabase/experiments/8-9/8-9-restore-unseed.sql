-- 복원 시험 계정 R 정리(01 → Auth 계정 삭제, 31·29·30 은 연쇄·트리거). postgres 로 실행.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
begin;
set local role gym_deploy;
create policy gt89_runseed_select on app.members for select to gym_deploy using (true);
create policy gt89_runseed_delete on app.members for delete to gym_deploy using (true);
delete from app.members where auth_user_id = '00000000-0000-4000-8000-000000890101';
drop policy gt89_runseed_select on app.members;
drop policy gt89_runseed_delete on app.members;
commit;
delete from auth.users where id = '00000000-0000-4000-8000-000000890101';
select 'RUNSEED_DONE|users=' || (select count(*) from auth.users where id = '00000000-0000-4000-8000-000000890101')
    || ' accounts=' || (select count(*) from private.accounts where auth_user_id = '00000000-0000-4000-8000-000000890101')
    || ' mirror=' || (select count(*) from private.auth_session_mirror where user_id = '00000000-0000-4000-8000-000000890101')
    || '/' || (select count(*) from private.auth_admin_flag_mirror where user_id = '00000000-0000-4000-8000-000000890101');
