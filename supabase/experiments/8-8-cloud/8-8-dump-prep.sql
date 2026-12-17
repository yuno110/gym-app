-- 8-8 덤프·복원: 빈 복원 대상에 덤프 밖의 전제를 만든다(postgres 로 실행).
-- pg_dump 는 역할과 auth 데이터를 담지 않으므로, 역할(마이그레이션·역할 덤프 대역)과 시험 계정(auth 데이터 복원 대역)을 먼저 만든다.
-- -v INH=true|false 는 덤프 전과 같은 값을 쓴다. -v PRE=true 이면 스키마와 배포 역할의 스키마 권한도 먼저 만든다
-- (마이그레이션이 스키마를 먼저 만든 뒤 덤프를 복원하는 경우의 대역. pg_dump 는 스키마 권한을 맨 끝에 쓰기 때문).
\set ON_ERROR_STOP 1
\pset pager off
\if :{?INH}
\else
  \warn 'INH 변수 없음: 중단'
  \quit
\endif
\if :{?PRE}
\else
  \set PRE false
\endif
create role gt88_deploy nologin noinherit nobypassrls;
select format('grant gt88_deploy to postgres with inherit %s, set true', :'INH') \gexec
\if :PRE
create schema gt88_core;
revoke all on schema gt88_core from public;
grant usage, create on schema gt88_core to gt88_deploy;
\endif
insert into auth.users (id, aud, role) values ('00000000-0000-4000-8000-0000000088d1', 'authenticated', 'authenticated');
select 'PREP_DONE';
