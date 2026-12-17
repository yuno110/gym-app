-- SQL 경로의 확정 번호 변경(-v U= PH=). 계정 잠금이 쥐어져 있으면 트리거의 lock_timeout 2초로 실패해야 한다.
-- 출력: ERR|SQLSTATE(없으면 ok), ELAPSED|ms. 항상 롤백한다.
\set ON_ERROR_STOP 0
\set VERBOSITY sqlstate
\pset tuples_only on
\pset format unaligned
select extract(epoch from clock_timestamp()) as t0 \gset
begin;
update auth.users set phone = :'PH', phone_confirmed_at = now() where id = :'U';
select 'UPDATED';
rollback;
select 'ELAPSED|' || round((extract(epoch from clock_timestamp()) - :t0) * 1000);
