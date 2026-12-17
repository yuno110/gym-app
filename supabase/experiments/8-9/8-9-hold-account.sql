-- 계정 U 의 계정 잠금(이름 공간 72001, 키 = UUID 앞 32비트)을 SEC 초 쥐는 거래(탈퇴처럼 U 를 오래 쥔 앱 거래 대역).
-- 키는 private.account_lock_key 를 부르지 않고 규약대로 따로 계산한다(트리거가 이 잠금에서 기다리면 규약이 같다는 뜻).
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set application_name = 'gt89_hold';
begin;
select pg_advisory_xact_lock(72001, ('x' || left(replace(:'U', '-', ''), 8))::bit(32)::integer);
select pg_sleep(:SEC);
select 'HOLD_END|' || extract(epoch from clock_timestamp());
commit;
