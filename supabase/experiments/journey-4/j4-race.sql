-- (로컬 X 절) 둘째 연결: 첫 연결(j4-race-hold.sql)이 같은 (CR, UR, AR) 부여를 커밋하기 전에 같은 grant_admin 을 부른다.
-- 같은 A 재호출 확인(SELECT)은 커밋 전 행을 보지 못해 통과하고, 31·04 삽입이 첫 연결의 커밋을 기다린 뒤 04 PK 위반으로
-- GT409 "같은 A 가 동시에 생김"이 된다. 그 뒤 재시도는 커밋된 같은 (C,U) 유효 A 라 그대로 A 를 돌려준다(05:117).
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j4-vars.sql
\set n ''
set lock_timeout = '30s';
select extract(epoch from clock_timestamp()) as t0 \gset
\warn CHECK|X01|gym_op_admin|첫 연결이 같은 (CR, UR, AR) 부여를 커밋하기 전에 같은 grant_admin(결정 22)|DENY:GT409:같은 A 가 동시에 생김
set role gym_op_admin; select private.grant_admin(:'CR', :'UR', :'AR'); reset role;
\warn CHECK|X02|postgres|X01 이 첫 연결의 커밋을 1초 넘게 기다렸다가 끝남(두 연결이 실제로 겹침)|ALLOW:true
select (extract(epoch from clock_timestamp()) - :t0 >= 1)::text as n \gset
\warn ROWS|:n
\warn CHECK|X03|gym_op_admin|커밋 뒤 같은 (CR, UR, AR) 재시도는 그대로 A(05:117 동일 상태)|ALLOW:00000000-0000-4000-8000-000000495141
set role gym_op_admin; select private.grant_admin(:'CR', :'UR', :'AR')::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|X04|postgres|(CR, UR) 의 04 행 1개·유효 1개, UR 의 31 행 1개(중복 없음)|ALLOW:1|1|1
select (select count(*) from app.center_admins where center_id = :'CR' and auth_user_id = :'UR') || '|' ||
       (select count(*) from app.center_admins where center_id = :'CR' and auth_user_id = :'UR' and revoked_at is null) || '|' ||
       (select count(*) from private.accounts where auth_user_id = :'UR') as n \gset
\warn ROWS|:n
\warn SECTION|END|postgres|끝
