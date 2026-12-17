-- 잠금 대기 초과 시 TEMPORARILY_UNAVAILABLE 과 효과·결과 0건(postgres, 한 거래 롤백). j3-hold.sql 이 U1 의 계정 잠금을 쥔 동안 실행한다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j3-vars.sql
\set n ''
begin;
\ir j3-setup.sql
select pg_temp.gtj3_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
set local lock_timeout = '1s';
\warn CHECK|L01|authenticated|다른 연결이 U1 계정 잠금을 쥔 동안 03, lock_timeout 1초|ALLOW:ERR:TEMPORARILY_UNAVAILABLE:true
set local role authenticated; select :E as n from (select api.complete_signup('잠금', '2000-01-01', 'female', array[:'TS_CUR', :'TP_CUR']::uuid[], :'RL') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|L02|postgres|잠금 실패 뒤 U1 의 01·03·25·31 행(잠금 전에 쓴 31 도 되돌림)|ALLOW:0|0|0|0
select (select count(*) from app.members where auth_user_id = :'U1')
    || '|' || (select count(*) from app.term_acceptances a where not exists (select 1 from app.members m where m.id = a.subject_id))
    || '|' || (select count(*) from app.command_results where request_id = :'RL')
    || '|' || (select count(*) from private.accounts where auth_user_id = :'U1') as n \gset
\warn ROWS|:n
\warn CHECK|L03|authenticated|잠금 실패 뒤 02 는 false(미완료 유지, 03 유실 복구는 02 로 판단)|ALLOW:OK:{"registered": false}
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
