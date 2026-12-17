-- K 절 계정 변경 거래(앞 연결). -v U= MODE=admin|email|phone|meta PH=<phone 모드의 새 번호> LOCK=0|1 SEC=<변경 뒤 쥐는 초>
--   admin: raw_app_meta_data 에 gym_admin=true(관리 표시 미러 트리거가 30 추가). 관리자 부여처럼 U 계정 잠금을 먼저 쥔다(LOCK=1)
--   email: 이메일 추가(다른 로그인 수단). LOCK=1 이면 U 를 먼저 쥔다
--   phone: 확정 번호 변경(Auth 번호 변경 대역). 번호 동기화 트리거가 U 계정 잠금을 잡는다(LOCK=0)
--   meta : raw_user_meta_data 만 바꾼다(키가 아닌 갱신)
-- 출력: ACCT|<경과 ms> / END
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
select extract(epoch from clock_timestamp()) as t0 \gset
begin;
\if :LOCK
select pg_advisory_xact_lock(72001, ('x' || left(replace(:'U', '-', ''), 8))::bit(32)::integer);
\endif
select (:'MODE' = 'admin') as m_admin, (:'MODE' = 'email') as m_email, (:'MODE' = 'phone') as m_phone, (:'MODE' = 'meta') as m_meta \gset
\if :m_admin
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"gym_admin": true}'::jsonb where id = :'U';
\endif
\if :m_email
update auth.users set email = 'gtj3-k-' || left(:'U', 8) || '@example.invalid' where id = :'U';
\endif
\if :m_phone
update auth.users set phone = :'PH', phone_confirmed_at = now() where id = :'U';
\endif
\if :m_meta
update auth.users set raw_user_meta_data = '{"gtj3": 1}'::jsonb where id = :'U';
\endif
select 'ACCT|' || round((extract(epoch from clock_timestamp()) - :t0) * 1000);
select pg_sleep(:SEC);
commit;
select 'END';
