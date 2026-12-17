-- 8-8 덤프·복원 시험 준비 (폐기 가능한 시험 객체만, 마이그레이션 아님)
-- 실행: 8-8-dump.ps1 이 postgres 로 실행한다. -v INH=true|false 로 postgres 의 배포 역할 구성원 INHERIT 를 정한다.
-- 시험 객체: 역할 gt88_deploy, 스키마 gt88_core, 고정 ID 시험 계정 1개(auth.users 에 SQL 로 직접 넣음, 번호·이메일 없음)
-- 표:
--   r_moved  : postgres 가 auth.users FK(ON DELETE CASCADE)로 만든 뒤 소유자를 배포 역할로 변경(생성 후 소유자 변경 방안)
--   r_account: postgres 소유 계정 표, auth.users FK(대체안 1)
--   r_member : 배포 역할 소유, r_account FK(대체안 1)
--   r_plain  : 배포 역할 소유, auth FK 없음, 인덱스 1개(대조군: auth FK 와 무관한 사후 단계)
\set ON_ERROR_STOP 1
\pset pager off

\if :{?INH}
\else
  \warn 'INH 변수 없음: 중단'
  \quit
\endif

create role gt88_deploy nologin noinherit nobypassrls;
select format('grant gt88_deploy to postgres with inherit %s, set true', :'INH') \gexec
create schema gt88_core;
revoke all on schema gt88_core from public;
grant usage, create on schema gt88_core to gt88_deploy;

-- 시험 계정(고정 ID). 복원 대상 쪽에서도 8-8-dump-prep.sql 이 같은 ID 로 먼저 만든다(auth 데이터가 먼저 복원된 상태 대역).
insert into auth.users (id, aud, role) values ('00000000-0000-4000-8000-0000000088d1', 'authenticated', 'authenticated');

-- 생성 후 소유자 변경 방안
create table gt88_core.r_moved (id uuid primary key, constraint r_moved_fk foreign key (id) references auth.users (id) on delete cascade);
alter table gt88_core.r_moved owner to gt88_deploy;
-- 대체안 1
create table gt88_core.r_account (id uuid primary key, constraint r_account_fk foreign key (id) references auth.users (id) on delete cascade);
grant references (id) on gt88_core.r_account to gt88_deploy;
set role gt88_deploy;
create table gt88_core.r_member (id uuid primary key, constraint r_member_fk foreign key (id) references gt88_core.r_account (id) on delete cascade);
create table gt88_core.r_plain (id integer primary key, v text);
create index r_plain_v on gt88_core.r_plain (v);
grant select, insert, delete on gt88_core.r_moved, gt88_core.r_member, gt88_core.r_plain to postgres;
insert into gt88_core.r_moved values ('00000000-0000-4000-8000-0000000088d1');
reset role;
insert into gt88_core.r_account values ('00000000-0000-4000-8000-0000000088d1');
set role gt88_deploy;
insert into gt88_core.r_member values ('00000000-0000-4000-8000-0000000088d1');
insert into gt88_core.r_plain values (1, 'a');
reset role;
select 'SETUP_DONE';
