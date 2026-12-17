-- (로컬 X 절) 첫 연결: grant_admin(CR, UR, AR) 을 거래 안에서 끝낸 뒤 SEC 초 동안 커밋하지 않고 쥔다(-v SEC=).
-- 이 동안 04 의 AR 행·31 의 UR 행은 커밋 전이고 UR 계정 잠금(72001)도 이 거래가 쥔다. 끝에 커밋한다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\ir j4-vars.sql
begin;
set local role gym_op_admin;
select 'HOLD_GRANT|' || private.grant_admin(:'CR', :'UR', :'AR');
select pg_sleep(:SEC);
commit;
select 'HOLD_DONE';
