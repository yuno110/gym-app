-- (로컬 HTTP 시험) 실제 가입한 회원 E 의 시드 센터 C1 pending 신청과 제공 동의를 커밋한다(-v N= C= T= J=).
-- 신청 쓰기 경로(06 request_join)는 작업 8 이라 배포 역할이 이 거래 안에서만 시험 정책(gtj4_*)을 만들었다 지운다. 끝 정리가 지운다.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
begin;
set local role gym_deploy;
create policy gtj4_http_jr_insert on app.join_requests for insert to gym_deploy with check (true);
create policy gtj4_http_cc_insert on app.center_consents for insert to gym_deploy with check (true);
insert into app.join_requests (id, center_id, member_id, status) values (:'J', :'C', :'N', 'pending');
insert into app.center_consents (request_id, center_id, subject_id, term_id, accepted_at) values (:'J', :'C', :'N', :'T', pg_catalog.now());
drop policy gtj4_http_jr_insert on app.join_requests;
drop policy gtj4_http_cc_insert on app.center_consents;
reset role;
commit;
select 'FIXTURE_DONE';
