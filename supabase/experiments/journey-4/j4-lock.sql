-- O3 grant_admin 이 U 계정 잠금을 잡는지(05:123 "04 삽입 → U 잠금")와 대기 초과 시 31·04 쓰기까지 되돌리는지(postgres, 한 거래 롤백).
-- j4-hold.sql 이 UL 의 계정 잠금을 쥔 동안 실행한다. 운영 함수는 예외로 끝나므로 SAVEPOINT 로 감싼다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j4-vars.sql
\set n ''
begin;
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data)
values (:'UL', 'authenticated', 'authenticated', :'PL', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
set local role gym_op_center;
select private.provision_center(:'CL', 'gtj4 잠금', '잠금로 1', '02', '평일', '설명', 10080, 60, 180, 120, 5) \g /dev/null
reset role;
set local lock_timeout = '1s';
savepoint l1;
\warn CHECK|L01|gym_op_admin|다른 연결이 UL 계정 잠금을 쥔 동안 grant_admin, lock_timeout 1초|DENY:55P03:lock timeout
set local role gym_op_admin; select private.grant_admin(:'CL', :'UL', :'AL');
rollback to savepoint l1;
\warn CHECK|L02|postgres|대기 초과 뒤 UL 의 04·31 행(잠금 전에 쓴 31·04 도 되돌림)|ALLOW:0|0
select (select count(*) from app.center_admins where auth_user_id = :'UL') || '|' || (select count(*) from private.accounts where auth_user_id = :'UL') as n \gset
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
