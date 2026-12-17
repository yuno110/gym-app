-- K 절 가입 거래(앞 연결·뒤 연결 공용). -v U= S= R= TXT=0|1 SEC=<호출 뒤 쥐는 초> COMMIT=0|1 PH=<01.phone 대조 번호>
-- 출력(stdout, 번호·ID 값 없음): SIGNUP|<봉투 요약>|<경과 ms> / ROWS|01|03|25|31|<01.phone 이 PH 인지> / MEMBER|<N 해시 앞 8자리> / END
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\ir j3-k-vars.sql
\set E '(case when (j->>''ok'')::boolean then ''OK:''||(case when j->''data'' ? ''member_id'' then ''MEMBER'' else (j->''data'')::text end) else ''ERR:''||(j->''error''->>''code'')||'':''||(j->''error''->>''retryable'') end)'
begin;
\ir j3-k-terms.sql
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U', 'session_id', :'S', 'aal', 'aal1',
         'amr', json_build_array(json_build_object('method', 'otp', 'timestamp', extract(epoch from clock_timestamp())::bigint - 5)))::text, true) \g /dev/null
select extract(epoch from clock_timestamp()) as t0 \gset
set local role authenticated;
select :E as res, coalesce(j->'data'->>'member_id', '') as mid from (select api.complete_signup('동시', '2000-02-02', 'female', array[:'tsvc', :'tprv']::uuid[], :'R') j) x \gset
reset role;
select 'SIGNUP|' || :'res' || '|' || round((extract(epoch from clock_timestamp()) - :t0) * 1000);
select 'ROWS|' || (select count(*) from app.members where auth_user_id = :'U')
    || '|' || (select count(*) from app.term_acceptances a join app.members m on m.id = a.subject_id where m.auth_user_id = :'U')
    || '|' || (select count(*) from app.command_results r join app.members m on m.id = r.actor_id where m.auth_user_id = :'U' and r.operation = 'complete_signup')
    || '|' || (select count(*) from private.accounts where auth_user_id = :'U')
    || '|' || coalesce((select (phone = :'PH')::text from app.members where auth_user_id = :'U'), 'none');
select 'MEMBER|' || coalesce(left(encode(sha256(convert_to(nullif(:'mid', ''), 'UTF8')), 'hex'), 8), '-');
select pg_sleep(:SEC);
\if :COMMIT
commit;
\else
rollback;
\endif
select 'END';
