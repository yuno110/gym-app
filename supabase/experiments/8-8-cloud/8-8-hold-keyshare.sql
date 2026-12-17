-- 배포 역할 소유 FK 표에 U 행을 쓰고(FK 검사가 auth.users U 행에 FOR KEY SHARE) SEC 초 쥔 뒤 롤백한다.
\set ON_ERROR_STOP 1
\set VERBOSITY verbose
\pset tuples_only on
\pset format unaligned
set application_name = 'gt88_hold';
begin;
set local role gt88_deploy;
insert into gt88_core.r_fkhold (id) values (:'U');
select pg_sleep(:SEC);
select 'HOLD_END|' || extract(epoch from clock_timestamp());
rollback;
