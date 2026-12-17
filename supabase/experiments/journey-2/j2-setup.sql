-- 작업 2 시험 데이터(열린 거래 안에서 \ir 로 불러 쓴다. 호출 파일이 끝에 롤백한다). postgres 로 실행, 시험 도구 SET 창 필요.
-- 01·25·27 쓰기 업무 경로가 이번 범위에 없거나(01 생성은 작업 3, 27 은 S5) 시험용 표식(25 remove_device)이라
-- 배포 역할이 이 거래 안에서만 시험 정책을 만들었다 지운다(8-9 시험과 같은 방식).
--   U1 회원 N1(세션 S1·S1B)   U2 회원 N2(S2)        U3 미완료(01 없음, S3)
--   U4 관리 표시만(S4)         U5 회원 N5 + 27 삭제 대기(S5)
--   U6 회원 N6(S6·S6B), 25 에 S6 의 remove_device 성공 표식
insert into auth.users (id, aud, role, raw_app_meta_data) values
  (:'U1', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"]}'),
  (:'U2', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"]}'),
  (:'U3', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"]}'),
  (:'U4', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U5', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"]}'),
  (:'U6', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"]}');
insert into auth.sessions (id, user_id) values
  (:'S1', :'U1'), (:'S1B', :'U1'), (:'S2', :'U2'), (:'S3', :'U3'), (:'S4', :'U4'), (:'S5', :'U5'), (:'S6', :'U6'), (:'S6B', :'U6');
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1'), (:'U2'), (:'U5'), (:'U6');
reset role;
set local role gym_deploy;
create policy gtj2_setup_members_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (id, auth_user_id, phone, name, birth_date, gender) values
  (:'N1', :'U1', :'P1', '시험일', '2000-01-01', 'female'),
  (:'N2', :'U2', :'P2', '시험이', '2000-01-02', 'male'),
  (:'N5', :'U5', :'P5', '시험오', '2000-01-05', 'female'),
  (:'N6', :'U6', :'P6', '시험육', '2000-01-06', 'male');
drop policy gtj2_setup_members_insert on app.members;
create policy gtj2_setup_deletions_insert on private.account_deletions for insert to gym_deploy with check (true);
insert into private.account_deletions (auth_user_id, requested_at, next_retry_at, reason)
values (:'U5', pg_catalog.now(), pg_catalog.now(), 'withdrawal');
drop policy gtj2_setup_deletions_insert on private.account_deletions;
create policy gtj2_setup_results_insert on app.command_results for insert to gym_deploy with check (true);
insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
values ('member', :'N6', 'remove_device', :'RX', pg_catalog.sha256('gtj2'::bytea), 'OK', :'S6');
drop policy gtj2_setup_results_insert on app.command_results;
reset role;
