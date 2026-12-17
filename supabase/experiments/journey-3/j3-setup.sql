-- 작업 3 G 절 시험 데이터(열린 거래 안에서 \ir 로 불러 쓴다. 호출 파일이 끝에 롤백한다). postgres 로 실행, 시험 도구 SET 창 필요.
--   U1 정상(확정 번호 P1, 세션 S1·S1B)        U2 정상(P2, 만 14세 당일)      U3 정상(P3, 만 14세 하루 전)
--   U4 정상(P4, 비밀번호 amr 만)             U5 정상(P5, otp 11분 전 → 9분 전)
--   U6 번호 미확정(P6, phone_confirmed_at 없음)  U7 번호 없음                 U8 해외 확정 번호(P8F)
--   U9 이메일 있음   U10 변경 중 이메일   U11 다른 로그인 수단(google identity)   U12 MFA 요소
--   U13 관리 표시(raw_app_meta_data.gym_admin=true → 30 미러 트리거)   U14 27 삭제 대기
--   U15 확정 번호 P15 인데 다른 회원 N16(U16, Auth 번호 P16)의 01.phone 이 P15(번호 점유)
--   U17 약관 사례   U18 입력 사례
-- 거래 안 시험 약관(O1 publish_terms 경유, 운영 실행 역할 gym_op_terms): service 의 낡은 판·현행·미래 시행, privacy·center_share 현행.
-- 27 과 N16 의 01 은 쓰기 업무 경로가 이 범위에 없어(27 은 S5, 다른 회원의 번호 점유는 비정상 상태) 배포 역할이 이 거래 안에서만
-- 시험 정책을 만들었다 지운다(작업 2 시험과 같은 방식).
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data) values
  (:'U1',  'authenticated', 'authenticated', :'P1',  pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U2',  'authenticated', 'authenticated', :'P2',  pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U3',  'authenticated', 'authenticated', :'P3',  pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U4',  'authenticated', 'authenticated', :'P4',  pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U5',  'authenticated', 'authenticated', :'P5',  pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U6',  'authenticated', 'authenticated', :'P6',  null,             null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U7',  'authenticated', 'authenticated', null,   null,             null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U8',  'authenticated', 'authenticated', :'P8F', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U9',  'authenticated', 'authenticated', :'P9',  pg_catalog.now(), 'gtj3-u9@example.invalid', '', '{"provider":"phone","providers":["phone"]}'),
  (:'U10', 'authenticated', 'authenticated', :'P10', pg_catalog.now(), null, 'gtj3-u10@example.invalid', '{"provider":"phone","providers":["phone"]}'),
  (:'U11', 'authenticated', 'authenticated', :'P11', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U12', 'authenticated', 'authenticated', :'P12', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U13', 'authenticated', 'authenticated', :'P13', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U14', 'authenticated', 'authenticated', :'P14', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U15', 'authenticated', 'authenticated', :'P15', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U16', 'authenticated', 'authenticated', :'P16', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U17', 'authenticated', 'authenticated', :'P17', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'U18', 'authenticated', 'authenticated', :'P18', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}');
insert into auth.sessions (id, user_id) values
  (:'S1', :'U1'), (:'S1B', :'U1'), (:'S2', :'U2'), (:'S3', :'U3'), (:'S4', :'U4'), (:'S5', :'U5'), (:'S6', :'U6'), (:'S7', :'U7'),
  (:'S8', :'U8'), (:'S9', :'U9'), (:'S10', :'U10'), (:'S11', :'U11'), (:'S12', :'U12'), (:'S13', :'U13'), (:'S14', :'U14'),
  (:'S15', :'U15'), (:'S16', :'U16'), (:'S17', :'U17'), (:'S18', :'U18');
insert into auth.identities (provider_id, user_id, identity_data, provider) values ('gtj3-u11', :'U11', '{}', 'google');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values (pg_catalog.gen_random_uuid(), :'U12', 'gtj3', 'totp', 'unverified', pg_catalog.now(), pg_catalog.now());

set local role gym_op_terms;
select private.publish_terms(:'TS_OLD', 'service', 'gtj3-old', 'http://127.0.0.1:8790/terms/service/' || :'TS_OLD' || '.html', pg_catalog.now() - interval '2 minutes', true) \g /dev/null
select private.publish_terms(:'TS_CUR', 'service', 'gtj3-cur', 'http://127.0.0.1:8790/terms/service/' || :'TS_CUR' || '.html', pg_catalog.now() - interval '1 minute', true) \g /dev/null
select private.publish_terms(:'TS_FUT', 'service', 'gtj3-fut', 'http://127.0.0.1:8790/terms/service/' || :'TS_FUT' || '.html', pg_catalog.now() + interval '1 hour', true) \g /dev/null
select private.publish_terms(:'TP_CUR', 'privacy', 'gtj3-cur', 'http://127.0.0.1:8790/terms/privacy/' || :'TP_CUR' || '.html', pg_catalog.now() - interval '1 minute', true) \g /dev/null
select private.publish_terms(:'TC_CUR', 'center_share', 'gtj3-cur', 'http://127.0.0.1:8790/terms/center_share/' || :'TC_CUR' || '.html', pg_catalog.now() - interval '1 minute', true) \g /dev/null
reset role;

set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U16');
reset role;
set local role gym_deploy;
create policy gtj3_setup_members_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (id, auth_user_id, phone, name, birth_date, gender) values (:'N16', :'U16', :'P15', '시험점유', '2000-01-16', 'male');
drop policy gtj3_setup_members_insert on app.members;
create policy gtj3_setup_deletions_insert on private.account_deletions for insert to gym_deploy with check (true);
insert into private.account_deletions (auth_user_id, requested_at, next_retry_at, reason)
values (:'U14', pg_catalog.now(), pg_catalog.now(), 'incomplete');
drop policy gtj3_setup_deletions_insert on private.account_deletions;
reset role;

-- 요청 문맥(검증된 JWT 의 claims) 도우미. method 가 'none' 이면 amr 없음. age_s 는 그 인증 방식 시각이 지금보다 몇 초 전인지.
create function pg_temp.gtj3_claims(p_u uuid, p_s uuid, p_method text, p_age_s integer) returns void
  language sql as $$
  select pg_catalog.set_config('request.jwt.claims',
    case when p_method = 'none' then
      pg_catalog.json_build_object('role', 'authenticated', 'sub', p_u, 'session_id', p_s)::text
    else
      pg_catalog.json_build_object('role', 'authenticated', 'sub', p_u, 'session_id', p_s, 'aal', 'aal1',
        'amr', pg_catalog.json_build_array(pg_catalog.json_build_object('method', p_method,
          'timestamp', (extract(epoch from pg_catalog.clock_timestamp()) - p_age_s)::bigint)))::text
    end, true)
$$;
