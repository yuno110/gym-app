-- 다른 연결이 계정 U 의 계정 잠금(이름 공간 72001, 키 = UUID 앞 32비트)을 SEC 초 쥔다(-v U= SEC=).
-- 키는 private.account_lock_key 를 부르지 않고 규약대로 따로 계산한다(가입이 이 잠금에서 기다리면 규약이 같다는 뜻).
-- 세션 단위 잠금이라 연결이 끝나면 풀린다. L 절(잠금 대기 초과)과 HTTP 응답 유실 시험에 쓴다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
select pg_advisory_lock(72001, ('x' || left(replace(:'U', '-', ''), 8))::bit(32)::integer);
select 'HOLD_START';
select pg_sleep(:SEC);
select 'HOLD_DONE';
