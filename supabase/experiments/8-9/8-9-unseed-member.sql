-- 시험 계정 U 의 01 행을 지운다(-v U=). 31 행은 Auth 계정 삭제의 FK 연쇄로 지워진다. postgres 로 실행.
-- 01 삭제 업무 함수(탈퇴 정리)는 아직 없으므로 배포 역할이 이 거래 안에서만 시험 정책을 만들었다 지운다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?U}
\else
  \warn 'U 변수 없음: 중단'
  \quit
\endif
begin;
set local role gym_deploy;
create policy gt89_unseed_select on app.members for select to gym_deploy using (true);
create policy gt89_unseed_delete on app.members for delete to gym_deploy using (true);
delete from app.members where auth_user_id = :'U';
drop policy gt89_unseed_select on app.members;
drop policy gt89_unseed_delete on app.members;
commit;
select 'UNSEED_DONE';
