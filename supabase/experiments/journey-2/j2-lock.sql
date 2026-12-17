-- 잠금 대기 초과 시 TEMPORARILY_UNAVAILABLE 과 효과·결과 0건(postgres, 한 거래 롤백). j2-hold.sql 이 키를 쥔 동안 실행한다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j2-vars.sql
\set n ''
begin;
\ir j2-setup.sql
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
set local lock_timeout = '1s';
\warn CHECK|L01|authenticated|다른 연결이 같은 요청 키를 쥔 동안 update_profile(RL), lock_timeout 1초|ALLOW:ERR:TEMPORARILY_UNAVAILABLE:true
set local role authenticated; select :E as n from (select api.update_profile('잠금', '1990-01-01', 'male', :'RL') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|L02|postgres|잠금 실패 뒤 01 불변(이름)과 RL 의 25 행 수|ALLOW:시험일|0
select (select name from app.members where id = :'N1') || '|' || (select count(*) from app.command_results where request_id = :'RL') as n \gset
\warn ROWS|:n
\warn CHECK|L03|authenticated|잠금 실패 뒤 X8 은 UNKNOWN(재전송 판단은 07 2절 3)|ALLOW:OK:{"state": "UNKNOWN"}
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'RL', null, '{"name":"잠금","birth_date":"1990-01-01","gender":"male"}') j) x \gset
reset role;
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
