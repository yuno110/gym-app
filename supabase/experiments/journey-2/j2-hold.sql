-- 다른 연결이 25 요청 키 잠금(72002, (member|N1|update_profile|RL) 의 SHA-256 앞 32비트)을 쥔 상태를 만든다.
-- 키 식은 private.request_lock_key 와 같다(j2-checks.sql C16 이 같음을 시험). -v SEC= 초 동안 쥐고 끝낸다.
\set ON_ERROR_STOP 1
\ir j2-vars.sql
select pg_advisory_lock(72002, ('x' || left(encode(sha256(convert_to('member|' || :'N1' || '|update_profile|' || :'RL', 'UTF8')), 'hex'), 8))::bit(32)::integer);
select pg_sleep(:SEC);
select 'HOLD_DONE';
