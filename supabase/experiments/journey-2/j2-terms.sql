-- O1 게시 순서 시험의 DB 쪽(postgres, 한 거래, 끝에 롤백. 커밋되는 행 없음). 시험 도구 SET 창 필요.
-- 실행기가 넘기는 변수: WHOST(W 호스트:포트), RUN(실행마다 다른 버전 접미사), F1·F1T, E3·E3T, F2·F2T(UUID·UTC 시각)
-- stdout 에 SNAP|이름|<terms_for_check JSON> 과 DBCUR|시점|<id> 를 쓰고, 판정 줄은 \warn CHECK.
-- 실행기는 SNAP 을 W 쪽(build·verify) 시험의 DB 행 입력으로 쓴다(W 먼저 순서는 실행기가 단계별로 재현).
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\set QUIET 1
\pset pager off
\pset tuples_only on
\pset format unaligned
\set n ''
\set SNAPSQL 'select coalesce(json_agg(json_build_object(''id'', id, ''kind'', kind, ''version'', version, ''document_url'', document_url, ''effective_at'', to_char(effective_at at time zone ''UTC'', ''YYYY-MM-DD"T"HH24:MI:SS"Z"'')) order by kind, effective_at, id)::text, ''[]'') as j from private.terms_for_check()'
begin;
set local role gym_op_terms_check;
:SNAPSQL \gset
\echo SNAP|base|:j
reset role;

-- 시나리오 A: 게시 순서 (3) DB 행 생성 실패 → 재시도 성공, 그리고 DB 값 오기
savepoint a;
savepoint a1;
set local role gym_deploy;
create function private.gtj2_fail_terms() returns trigger language plpgsql set search_path = '' as $f$
begin raise exception 'gtj2 주입 실패(DB 행 생성)' using errcode = 'GTX02'; end $f$;
create trigger gtj2_fail_terms before insert on app.terms for each row execute function private.gtj2_fail_terms();
reset role;
\warn CHECK|TA01|gym_op_terms|DB 행 생성 실패 주입 중 publish_terms(F1)|DENY:GTX02:gtj2
set local role gym_op_terms;
select private.publish_terms(:'F1', 'service', 'gtj2-' || :'RUN' || '-f1', 'http://' || :'WHOST' || '/terms/service/' || :'F1' || '.html', :'F1T', true);
rollback to savepoint a1;
set local role gym_op_terms_check;
:SNAPSQL \gset
\echo SNAP|a_fail|:j
reset role;
\warn CHECK|TA02|gym_op_terms|실패 뒤 같은 id·같은 t 로 재시도(마감 전 재시도)|ALLOW:ok
set local role gym_op_terms;
select case when private.publish_terms(:'F1', 'service', 'gtj2-' || :'RUN' || '-f1', 'http://' || :'WHOST' || '/terms/service/' || :'F1' || '.html', :'F1T', true) = :'F1'::uuid then 'ok' end as n \gset
reset role;
\warn ROWS|:n
set local role gym_op_terms_check;
:SNAPSQL \gset
\echo SNAP|a_pub|:j
reset role;
\warn CHECK|TA03|gym_op_terms|DB 값 오기(W 는 e3, DB 는 e3-typo)로 E3 생성|ALLOW:ok
set local role gym_op_terms;
select case when private.publish_terms(:'E3', 'privacy', 'gtj2-' || :'RUN' || '-e3-typo', 'http://' || :'WHOST' || '/terms/privacy/' || :'E3' || '.html', :'E3T', true) = :'E3'::uuid then 'ok' end as n \gset
reset role;
\warn ROWS|:n
set local role gym_op_terms_check;
:SNAPSQL \gset
\echo SNAP|a_bad|:j
reset role;
rollback to savepoint a;

-- 시나리오 B: 미래 시행 버전 F2(t=F2T). DB 판정(effective_at <= 지금 최신)이 시각 도달 때 바뀌는지
savepoint b;
\warn CHECK|TB01|gym_op_terms|미래 시행 F2 게시|ALLOW:ok
set local role gym_op_terms;
select case when private.publish_terms(:'F2', 'service', 'gtj2-' || :'RUN' || '-f2', 'http://' || :'WHOST' || '/terms/service/' || :'F2' || '.html', :'F2T', true) = :'F2'::uuid then 'ok' end as n \gset
reset role;
\warn ROWS|:n
set local role gym_op_terms_check;
:SNAPSQL \gset
\echo SNAP|b_pub|:j
select 'DBCUR|before|' || coalesce((select id::text from private.terms_for_check() where kind = 'service' and effective_at <= clock_timestamp() order by effective_at desc limit 1), '-');
reset role;
select pg_sleep(greatest(0, extract(epoch from (:'F2T'::timestamptz - clock_timestamp())) + 1.5)) \g /dev/null
set local role gym_op_terms_check;
select 'DBCUR|after|' || coalesce((select id::text from private.terms_for_check() where kind = 'service' and effective_at <= clock_timestamp() order by effective_at desc limit 1), '-');
reset role;
rollback to savepoint b;
rollback;
\warn SECTION|END|postgres|끝
