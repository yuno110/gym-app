-- K 절 시험 계정(확정 번호의 미완료 계정 6개와 세션)을 커밋한다. postgres 로 실행. 끝 정리는 j3-cleanup.sql.
--   UK1 두 기기 동시 가입(세션 SK1A·SK1B)  UK2 잠금 중 관리 표시  UK3 잠금 중 이메일  UK4 번호 변경 선착(가)
--   UK5 가입 선착 뒤 번호 변경(나)        UK6 가입 거래 중 Auth 비키 갱신
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\ir j3-k-vars.sql
begin;
insert into auth.users (id, aud, role, phone, phone_confirmed_at, raw_app_meta_data) values
  (:'UK1', 'authenticated', 'authenticated', :'PK1', now(), '{"provider":"phone","providers":["phone"]}'),
  (:'UK2', 'authenticated', 'authenticated', :'PK2', now(), '{"provider":"phone","providers":["phone"]}'),
  (:'UK3', 'authenticated', 'authenticated', :'PK3', now(), '{"provider":"phone","providers":["phone"]}'),
  (:'UK4', 'authenticated', 'authenticated', :'PK4', now(), '{"provider":"phone","providers":["phone"]}'),
  (:'UK5', 'authenticated', 'authenticated', :'PK5', now(), '{"provider":"phone","providers":["phone"]}'),
  (:'UK6', 'authenticated', 'authenticated', :'PK6', now(), '{"provider":"phone","providers":["phone"]}');
insert into auth.sessions (id, user_id) values
  (:'SK1A', :'UK1'), (:'SK1B', :'UK1'), (:'SK2', :'UK2'), (:'SK3', :'UK3'), (:'SK4', :'UK4'), (:'SK5', :'UK5'), (:'SK6', :'UK6');
commit;
select 'FIXTURE_DONE|' || (select count(*) from private.auth_session_mirror where user_id::text like '003900%');
