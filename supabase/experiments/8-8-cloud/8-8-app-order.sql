-- 설계 순서(FK 행 쓰기 → U advisory → 재검사)를 따르는 앱 거래 대역. 교착(40P01) 여부를 본다. 끝에 롤백한다.
\set ON_ERROR_STOP 1
\set VERBOSITY verbose
set application_name = 'gt88_app';
begin;
set local lock_timeout = '20s';
set local role gt88_deploy;
insert into gt88_core.r_fkhold (id) values (:'U');
reset role;
select pg_advisory_xact_lock(hashtextextended(:'U', 88));
select 'APP_DONE';
rollback;
