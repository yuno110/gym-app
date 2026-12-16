-- 8-7 세션 일치 판정: 실제 Auth 계정 두 개(U_A·S_A, U_B·S_B)의 조합을 authenticated 연결에서 시험한다.
-- 실행기가 -v U_A= S_A= U_B= S_B= 로 넘긴다(값은 기록하지 않음).
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\set c_aa '{"role":"authenticated","sub":"' :U_A '","session_id":"' :S_A '"}'
\set c_bb '{"role":"authenticated","sub":"' :U_B '","session_id":"' :S_B '"}'
\set c_ab '{"role":"authenticated","sub":"' :U_A '","session_id":"' :S_B '"}'
\set c_ba '{"role":"authenticated","sub":"' :U_B '","session_id":"' :S_A '"}'
\set c_ax '{"role":"authenticated","sub":"' :U_A '","session_id":"00000000-0000-4000-8000-000000000000"}'
\set c_a0 '{"role":"authenticated","sub":"' :U_A '"}'

\c "host=127.0.0.1 dbname=postgres user=authenticator"
set role authenticated;
\warn SECTION|1|authenticated|U·S 조합
select set_config('request.jwt.claims', :'c_aa', false) is not null as ok \gset
\warn CHECK|V01|authenticated|U_A + S_A (BYPASSRLS 검사 소유자)|ALLOW:t
\set n ''
select gt87_private.session_valid() as n \gset
\warn ROWS|:n
\warn CHECK|V02|authenticated|U_A + S_A (NOBYPASSRLS 검사 소유자: auth 표 RLS 에 막혀 거짓)|ALLOW:f
\set n ''
select gt87_private.session_valid_rls() as n \gset
\warn ROWS|:n
select set_config('request.jwt.claims', :'c_bb', false) is not null as ok \gset
\warn CHECK|V03|authenticated|U_B + S_B|ALLOW:t
\set n ''
select gt87_private.session_valid() as n \gset
\warn ROWS|:n
select set_config('request.jwt.claims', :'c_ab', false) is not null as ok \gset
\warn CHECK|V04|authenticated|U_A + S_B (다른 계정의 세션)|ALLOW:f
\set n ''
select gt87_private.session_valid() as n \gset
\warn ROWS|:n
select set_config('request.jwt.claims', :'c_ba', false) is not null as ok \gset
\warn CHECK|V05|authenticated|U_B + S_A (다른 계정의 세션)|ALLOW:f
\set n ''
select gt87_private.session_valid() as n \gset
\warn ROWS|:n
select set_config('request.jwt.claims', :'c_ax', false) is not null as ok \gset
\warn CHECK|V06|authenticated|U_A + 없는 세션|ALLOW:f
\set n ''
select gt87_private.session_valid() as n \gset
\warn ROWS|:n
select set_config('request.jwt.claims', :'c_a0', false) is not null as ok \gset
\warn CHECK|V07|authenticated|U_A + session_id 누락|ALLOW:f
\set n ''
select gt87_private.session_valid() as n \gset
\warn ROWS|:n
\warn SECTION|END|postgres|끝
