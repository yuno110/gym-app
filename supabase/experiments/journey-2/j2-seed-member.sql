-- Data API 시험 계정 U 의 31 행(가입 소유자 경로)과 01 행을 커밋한다(-v U= PHONE= NAME=). postgres 로 실행, 시험 도구 SET 창 필요.
-- 01 생성 업무 함수(complete_signup)는 작업 3 이라 배포 역할이 이 거래 안에서만 시험 정책을 만들었다 지운다(8-9 와 같은 방식).
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?U}
\else
  \warn 'U 변수 없음: 중단'
  \quit
\endif
begin;
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U') on conflict (auth_user_id) do nothing;
set local role gym_deploy;
create policy gtj2_seed_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U', :'PHONE', :'NAME', '2000-01-01', 'female');
drop policy gtj2_seed_insert on app.members;
commit;
select 'SEED_DONE';
