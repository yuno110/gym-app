-- 계정 U 의 advisory 잠금을 SEC 초 쥐는 거래(탈퇴처럼 U 를 오래 쥔 앱 거래의 대역). 실행기가 -v U= SEC= 로 넘긴다.
\set ON_ERROR_STOP 1
\set VERBOSITY verbose
\pset tuples_only on
\pset format unaligned
set application_name = 'gt88_hold';
begin;
select pg_advisory_xact_lock(hashtextextended(:'U', 88));
select pg_sleep(:SEC);
select 'HOLD_END|' || extract(epoch from clock_timestamp());
commit;
