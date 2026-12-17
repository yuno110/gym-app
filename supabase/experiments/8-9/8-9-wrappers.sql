-- 실제 Auth 계정·세션에 대한 auth 읽기 래퍼 판정(-v U= S= PHONE=). 지정 경로 소유자 gym_signup 으로 호출한다.
-- 출력: WRAP|확정번호|다른수단|MFA|password5분|otp10분|번호원값일치. 번호 원값은 출력하지 않고 일치 여부만 쓴다.
-- 작업 4(2026-12-17) 최소 수정: gym_signup 의 auth_phone_confirmed EXECUTE 를 회수해(가입 코드 미사용) 그 판정만 래퍼 소유자
--   postgres 로 읽는다. 출력 형식·판정 값은 같다. 대응표: docs/backend/evidence/2026-12-17-journey-4.md
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
select private.auth_phone_confirmed(:'U')::text as wrap_confirmed \gset
set role gym_signup;
select 'WRAP|' || :'wrap_confirmed' || '|' || private.auth_has_other_login(:'U') || '|'
       || private.auth_has_mfa_factor(:'U') || '|'
       || private.auth_session_amr_within(:'S', :'U', 'password', interval '5 minutes') || '|'
       || private.auth_session_amr_within(:'S', :'U', 'otp', interval '10 minutes') || '|'
       || coalesce((private.auth_confirmed_phone(:'U') = :'PHONE')::text, 'null');
reset role;
