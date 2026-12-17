-- 작업 4 시험 계정·시험 행·시험 객체 정리(postgres, 시험 도구 SET 창 필요). 마이그레이션 객체와 시드는 남긴다.
-- -v PE= PF= PG= : HTTP 시험에 쓴 번호(시험 OTP 번호·관리 API 가짜 번호). 변수가 없으면 아무것도 지우지 않고 멈춘다.
-- SQL 절 고정 UUID(…49xxxx, 롤백되지만 중간에 멈춘 실행에 대비해 함께 확인)와 HTTP 고정 데이터(신청 JE·권한 AG)도 지운다.
-- 쓰기 업무 경로가 없는 표(01·04·05·06·07·08·11~13·21·25·03)는 배포 역할이 이 거래 안에서만 시험 정책을 만들었다 지운다(작업 2·3 과 같음).
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\if :{?PE}
\else
  \warn 'PE 변수 없음: 중단'
  \quit
\endif
-- 중간에 멈춘 실행이 남긴 시험 정책·주입 객체(이름 gtj4_)
set role gym_deploy;
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p
 where p.polname like 'gtj4\_%' and pg_get_userbyid((select relowner from pg_class where oid = p.polrelid)) = 'gym_deploy' \gexec
reset role;
select coalesce(array_agg(u.id)::text, '{}') as tus from auth.users u
 where u.phone in (:'PE', :'PF', :'PG') or u.id::text like '00000000-0000-4000-8000-00000049%' \gset
select coalesce(array_agg(m.id)::text, '{}') as tms from app.members m where m.auth_user_id = any (:'tus'::uuid[]) \gset
select coalesce(array_agg(c.id)::text, '{}') as tcs from app.centers c where c.id::text like '00000000-0000-4000-8000-00000049%' \gset
begin;
set local role gym_deploy;
create policy gtj4_cleanup_nt_s on app.notifications for select to gym_deploy using (true);
create policy gtj4_cleanup_nt_d on app.notifications for delete to gym_deploy using (true);
create policy gtj4_cleanup_cc_s on app.center_consents for select to gym_deploy using (true);
create policy gtj4_cleanup_cc_d on app.center_consents for delete to gym_deploy using (true);
create policy gtj4_cleanup_jr_s on app.join_requests for select to gym_deploy using (true);
create policy gtj4_cleanup_jr_d on app.join_requests for delete to gym_deploy using (true);
create policy gtj4_cleanup_cm_s on app.center_members for select to gym_deploy using (true);
create policy gtj4_cleanup_cm_d on app.center_members for delete to gym_deploy using (true);
create policy gtj4_cleanup_ca_s on app.center_admins for select to gym_deploy using (true);
create policy gtj4_cleanup_ca_d on app.center_admins for delete to gym_deploy using (true);
create policy gtj4_cleanup_cl_s on app.classes for select to gym_deploy using (true);
create policy gtj4_cleanup_cl_d on app.classes for delete to gym_deploy using (true);
create policy gtj4_cleanup_ct_s on app.class_types for select to gym_deploy using (true);
create policy gtj4_cleanup_ct_d on app.class_types for delete to gym_deploy using (true);
create policy gtj4_cleanup_cs_s on app.center_settings for select to gym_deploy using (true);
create policy gtj4_cleanup_cs_d on app.center_settings for delete to gym_deploy using (true);
create policy gtj4_cleanup_ce_s on app.centers for select to gym_deploy using (true);
create policy gtj4_cleanup_ce_d on app.centers for delete to gym_deploy using (true);
create policy gtj4_cleanup_cr_s on app.command_results for select to gym_deploy using (true);
create policy gtj4_cleanup_cr_d on app.command_results for delete to gym_deploy using (true);
create policy gtj4_cleanup_ta_s on app.term_acceptances for select to gym_deploy using (true);
create policy gtj4_cleanup_ta_d on app.term_acceptances for delete to gym_deploy using (true);
create policy gtj4_cleanup_me_s on app.members for select to gym_deploy using (true);
create policy gtj4_cleanup_me_d on app.members for delete to gym_deploy using (true);
delete from app.notifications where member_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.center_consents where subject_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[])
   or request_id::text like '00000000-0000-4000-8000-00000049%';
delete from app.join_requests where member_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[])
   or id::text like '00000000-0000-4000-8000-00000049%';
delete from app.center_members where member_id = any (:'tms'::uuid[]) or center_id = any (:'tcs'::uuid[]);
delete from app.center_admins where auth_user_id = any (:'tus'::uuid[]) or center_id = any (:'tcs'::uuid[])
   or id::text like '00000000-0000-4000-8000-00000049%';
delete from app.classes where center_id = any (:'tcs'::uuid[]);
delete from app.class_types where center_id = any (:'tcs'::uuid[]);
delete from app.center_settings where center_id = any (:'tcs'::uuid[]);
delete from app.centers where id = any (:'tcs'::uuid[]);
delete from app.command_results where actor_kind = 'member' and actor_id = any (:'tms'::uuid[]);
delete from app.term_acceptances where subject_id = any (:'tms'::uuid[]);
delete from app.members where id = any (:'tms'::uuid[]);
select format('drop policy %I on %s', p.polname, p.polrelid::regclass) from pg_policy p where p.polname like 'gtj4\_cleanup\_%' \gexec
commit;
-- 시험 계정(31 은 FK 연쇄, 29·30 은 미러 트리거가 지운다)
delete from auth.users where id = any (:'tus'::uuid[]);
select 'LEFT|users=' || (select count(*) from auth.users where phone in (:'PE', :'PF', :'PG') or id::text like '00000000-0000-4000-8000-00000049%')
    || ' members=' || (select count(*) from app.members m where not exists (select 1 from auth.users u where u.id = m.auth_user_id))
    || ' admins=' || (select count(*) from app.center_admins a where a.auth_user_id is null or not exists (select 1 from auth.users u where u.id = a.auth_user_id)
                         or a.id::text like '00000000-0000-4000-8000-00000049%')
    || ' requests=' || (select count(*) from app.join_requests where id::text like '00000000-0000-4000-8000-00000049%'
                          or member_id is null or not exists (select 1 from app.members m where m.id = member_id))
    || ' consents=' || (select count(*) from app.center_consents c where not exists (select 1 from app.members m where m.id = c.subject_id))
    || ' center_members=' || (select count(*) from app.center_members where member_id is null or not exists (select 1 from app.members m where m.id = member_id))
    || ' notifications=' || (select count(*) from app.notifications n where n.event_key like 'gtj4:%')
    || ' centers=' || (select count(*) from app.centers where id::text like '00000000-0000-4000-8000-00000049%')
    || ' accounts_orphan=' || (select count(*) from private.accounts a where not exists (select 1 from auth.users u where u.id = a.auth_user_id))
    || ' test_objects=' || ((select count(*) from pg_policy where polname like 'gtj4\_%' or polname like 'seed4\_%')
                            + (select count(*) from pg_trigger where tgname like 'gtj4\_%') + (select count(*) from pg_proc where proname like 'gtj4\_%'))
    || ' mirror_diff=' || (select coalesce(string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror), '-') from private.reconcile_auth_mirrors(false));
