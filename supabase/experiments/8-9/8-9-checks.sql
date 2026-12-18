-- 8-9 실제 마이그레이션 객체 대상 권한·RLS·미러·래퍼·잠금 규약 시험(postgres 로 실행, 마이그레이션 아님)
-- 작업 2(2026-12-17) 최소 수정: 카탈로그 스냅숏(C01·C03·C06·C10·C13·C15)을 8-9 가 만든 객체 이름으로 한정했고,
--   C05·P01·P03 은 06 배포 기준 3 의 private 진입점 USAGE(anon·authenticated)에 맞춰 기대값만 바꿨다(거절 판정 유지).
--   대응표: docs/backend/evidence/2026-12-17-journey-2.md. 뒤 작업 객체의 전체 스냅숏은 journey-2/j2-checks.sql 이 본다.
-- 작업 3(2026-12-17) 최소 수정: C12(FK 목록)를 8-9 FK 이름 두 개로 한정했다(03 의 term_id FK 가 생겨 FAIL). 판정 의미는 같다.
--   대응표: docs/backend/evidence/2026-12-17-journey-3.md. 작업 3 까지의 전체 스냅숏은 journey-3/j3-checks.sql 이 본다.
-- 작업 4(2026-12-17) 최소 수정: C14(31 열 권한)를 8-9 역할(gym_deploy·gym_signup)로 한정했다(04 부여 소유자 gym_admin_grant 가 생김).
--   C10 은 기대값 변경: gym_signup 의 auth_phone_confirmed EXECUTE 회수(가입 코드 미사용, 06:46)와 잠금 함수 세 개에 gym_admin_grant 추가
--   (근거 05:123 부여·회수의 U 잠금, 05:75 잠금 규약은 INVOKER 함수 세 개이고 부여 04 도 U 계정 잠금. 06:256 은 EXECUTE 대상을
--   gym_phone_sync·gym_signup 만으로 적어 근거가 아니라 바꿀 줄이다: 기록 9절 반영점, 12절 M2). P09 는 같은 판정(가입 소유자의 불리언 래퍼 호출 허용)을 아직 EXECUTE 가 있는
--   auth_has_other_login 으로 본다. 대응표: docs/backend/evidence/2026-12-17-journey-4.md. 작업 4 까지의 전체 스냅숏은 journey-4/j4-checks.sql.
-- 표기: \warn CHECK|ID|주체|내용|기대 뒤 문장의 오류·경고·값을 ../lib.ps1 의 Read-Gt8Checks 로 판정한다.
-- 시험 데이터(고정 UUID 의 auth.users·auth.sessions 행, 31·01 행, 시험 정책)는 T 절의 한 거래 안에서만 만들고 끝에 롤백한다.
-- 정책·권한을 빼 보는 M 절도 같은 거래의 SAVEPOINT 안에서 하고 되돌린다. 커밋되는 변경은 없다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\set U1 '00000000-0000-4000-8000-000000890001'
\set U2 '00000000-0000-4000-8000-000000890002'
\set U9 '00000000-0000-4000-8000-000000890009'
\set S1 '00000000-0000-4000-8000-000000891001'
\set S2 '00000000-0000-4000-8000-000000891002'
\set S9 '00000000-0000-4000-8000-000000891009'
\set n ''

-- =====================================================================================
\warn SECTION|C|postgres|카탈로그(역할·구성원·스키마·RLS·소유자·EXECUTE·트리거·FK·기본 권한)
-- =====================================================================================
\warn CHECK|C01|postgres|6개 역할 속성(LOGIN·INHERIT·BYPASSRLS·SUPERUSER·CREATEROLE·CREATEDB 모두 없음)|ALLOW:gym_admin_flag_mirror,gym_deploy,gym_incomplete_cleanup,gym_phone_sync,gym_session_mirror,gym_signup
select string_agg(rolname, ',' order by rolname) as n from pg_roles
 where rolname = any (array['gym_admin_flag_mirror', 'gym_deploy', 'gym_incomplete_cleanup', 'gym_phone_sync', 'gym_session_mirror', 'gym_signup']) and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n
\warn CHECK|C02|postgres|postgres 의 gym 역할 구성원 행 중 INHERIT TRUE 수(평소 FALSE, 배포 기준 3)|ALLOW:0
select count(*) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and m.inherit_option \gset
\warn ROWS|:n
-- SET 옵션은 평소 FALSE 이고 이 파일은 실행기가 연 시험 도구용 SET 창 안에서 돈다. 평소 상태 판정은 run.ps1 의 G01·G02 가 한다.
-- 여기서는 상태와 무관한 근거만 본다: postgres 가 6개 역할의 ADMIN 을 가져 배포·복원 때 스스로 SET 을 켜고 끌 수 있다.
\warn CHECK|C03|postgres|postgres 의 gym 역할 ADMIN 구성원 수(배포·복원 때 SET 을 스스로 켜는 근거)|ALLOW:6
select count(distinct m.roleid) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname = any (array['gym_admin_flag_mirror', 'gym_deploy', 'gym_incomplete_cleanup', 'gym_phone_sync', 'gym_session_mirror', 'gym_signup']) and m.admin_option \gset
\warn ROWS|:n
\warn CHECK|C04|postgres|스키마 소유자와 PUBLIC 권한 수|ALLOW:api=gym_deploy/0,app=gym_deploy/0,core=gym_deploy/0,private=gym_deploy/0
select string_agg(nspname || '=' || pg_get_userbyid(nspowner) || '/' ||
         (select count(*) from aclexplode(coalesce(nspacl, acldefault('n', nspowner))) a where a.grantee = 0), ',' order by nspname) as n
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') \gset
\warn ROWS|:n
\warn CHECK|C05|postgres|anon·authenticated·service_role 스키마 USAGE(api 와 작업 2 의 private 진입점만 anon·authenticated)|ALLOW:api:true:true:false,app:false:false:false,core:false:false:false,private:true:true:false
select string_agg(s || ':' || has_schema_privilege('anon', s, 'usage') || ':' || has_schema_privilege('authenticated', s, 'usage')
                  || ':' || has_schema_privilege('service_role', s, 'usage'), ',' order by s) as n
  from unnest(array['api', 'app', 'private', 'core']) s \gset
\warn ROWS|:n
\warn CHECK|C06|postgres|표 소유자·ENABLE·FORCE RLS|ALLOW:app.members=gym_deploy/true/true,private.accounts=postgres/true/true,private.auth_admin_flag_mirror=gym_deploy/true/true,private.auth_session_mirror=gym_deploy/true/true
select string_agg(c.oid::regclass::text || '=' || pg_get_userbyid(c.relowner) || '/' || c.relrowsecurity || '/' || c.relforcerowsecurity,
                  ',' order by c.oid::regclass::text) as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace, 'core'::regnamespace) and c.relkind in ('r', 'p', 'v', 'm')
   and c.oid::regclass::text = any (array['app.members', 'private.accounts', 'private.auth_admin_flag_mirror', 'private.auth_session_mirror']) \gset
\warn ROWS|:n
\warn CHECK|C07|postgres|anon·authenticated·service_role 의 표 권한(아무 권한) 보유 수|ALLOW:0
select count(*) as n from pg_class c cross join unnest(array['anon', 'authenticated', 'service_role']) r
 where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace) and c.relkind = 'r'
   and has_table_privilege(r, c.oid, 'select,insert,update,delete,truncate,references,trigger') \gset
\warn ROWS|:n
\warn CHECK|C08|postgres|우리 스키마 함수 중 PUBLIC EXECUTE 가 있는 수|ALLOW:0
select count(*) as n from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and a.grantee = 0 and a.privilege_type = 'EXECUTE' \gset
\warn ROWS|:n
\warn CHECK|C09|postgres|우리 스키마 함수 중 search_path='' 고정이 없는 것(COMMIT 하는 S1 절차 하나: CREATE PROCEDURE 제약, 이름·연산자 한정)|ALLOW:private.drain_commands(integer,integer):p:false
select string_agg(p.oid::regprocedure::text || ':' || p.prokind::text || ':' || p.prosecdef, ',' order by p.oid::regprocedure::text) as n from pg_proc p
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and not coalesce(p.proconfig @> array['search_path=""'], false) \gset
\warn ROWS|:n
\warn CHECK|C10|postgres|함수 소유자·DEFINER·소유자 외 EXECUTE 대상|ALLOW:account_lock_key=gym_deploy/false/gym_admin_grant+gym_command_exec+gym_phone_sync+gym_signup;auth_confirmed_phone=postgres/true/gym_signup;auth_has_mfa_factor=postgres/true/gym_incomplete_cleanup+gym_signup;auth_has_other_login=postgres/true/gym_signup;auth_phone_confirmed=postgres/true/-;auth_session_amr_within=postgres/true/gym_signup;lock_account=gym_deploy/false/gym_admin_grant+gym_command_exec+gym_phone_sync+gym_signup;lock_namespace=gym_deploy/false/gym_admin_grant+gym_command_exec+gym_phone_sync+gym_signup;mirror_admin_flag=gym_admin_flag_mirror/true/postgres;mirror_session_delete=gym_session_mirror/true/postgres;mirror_session_insert=gym_session_mirror/true/postgres;mirror_user_delete=gym_session_mirror/true/postgres;reconcile_auth_mirrors=postgres/false/-;set_row_timestamps=gym_deploy/false/-;sync_confirmed_phone=gym_phone_sync/true/postgres;sync_member_phone=gym_deploy/false/gym_phone_sync
select string_agg(f, ';' order by f) as n from (
  select p.proname || '=' || pg_get_userbyid(p.proowner) || '/' || p.prosecdef || '/' ||
         coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee))
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '-') as f
    from pg_proc p where p.pronamespace = 'private'::regnamespace
     and p.proname = any (array['account_lock_key', 'auth_confirmed_phone', 'auth_has_mfa_factor', 'auth_has_other_login', 'auth_phone_confirmed', 'auth_session_amr_within', 'lock_account', 'lock_namespace', 'mirror_admin_flag', 'mirror_session_delete', 'mirror_session_insert', 'mirror_user_delete', 'reconcile_auth_mirrors', 'set_row_timestamps', 'sync_confirmed_phone', 'sync_member_phone'])) x \gset
\warn ROWS|:n
\warn CHECK|C11|postgres|auth 표의 우리 트리거(표.이름:함수:시점·사건)|ALLOW:auth.sessions.gym_session_mirror_delete:mirror_session_delete:AFTER DELETE,auth.sessions.gym_session_mirror_insert:mirror_session_insert:AFTER INSERT,auth.users.gym_admin_flag_insert:mirror_admin_flag:AFTER INSERT,auth.users.gym_admin_flag_update:mirror_admin_flag:AFTER UPDATE,auth.users.gym_sync_confirmed_phone:sync_confirmed_phone:AFTER UPDATE,auth.users.gym_user_mirror_delete:mirror_user_delete:AFTER DELETE
select string_agg(t.tgrelid::regclass::text || '.' || t.tgname || ':' || p.proname || ':' ||
         case when t.tgtype & 2 = 2 then 'BEFORE' else 'AFTER' end || ' ' ||
         case when t.tgtype & 4 = 4 then 'INSERT' when t.tgtype & 8 = 8 then 'DELETE' when t.tgtype & 16 = 16 then 'UPDATE' else '?' end,
         ',' order by t.tgrelid::regclass::text, t.tgname) as n
  from pg_trigger t join pg_proc p on p.oid = t.tgfoid
 where not t.tgisinternal and t.tgrelid in ('auth.users'::regclass, 'auth.sessions'::regclass) and t.tgname like 'gym\_%' \gset
\warn ROWS|:n
\warn CHECK|C12|postgres|FK(이름>참조 표:삭제 동작)|ALLOW:accounts_auth_user_id_fkey>auth.users:c,members_auth_user_id_fkey>private.accounts:r
select string_agg(conname || '>' || confrelid::regclass::text || ':' || confdeltype::text, ',' order by conname) as n
  from pg_constraint where contype = 'f' and connamespace in ('app'::regnamespace, 'private'::regnamespace)
   and conname = any (array['accounts_auth_user_id_fkey', 'members_auth_user_id_fkey']) \gset
\warn ROWS|:n
\warn CHECK|C13|postgres|gym 역할의 전역 함수 기본 권한(PUBLIC 회수) 행 수|ALLOW:6
select count(*) as n from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) = any (array['gym_admin_flag_mirror', 'gym_deploy', 'gym_incomplete_cleanup', 'gym_phone_sync', 'gym_session_mirror', 'gym_signup']) and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
   and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0) \gset
\warn ROWS|:n
\warn CHECK|C14|postgres|31 열 권한(배포 역할 REFERENCES, 가입 소유자 INSERT·SELECT)|ALLOW:gym_deploy:REFERENCES,gym_signup:INSERT,gym_signup:SELECT
select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, ',' order by 1) as n
  from pg_attribute t, aclexplode(t.attacl) a
 where t.attrelid = 'private.accounts'::regclass and t.attname = 'auth_user_id' and t.attacl is not null
   and pg_get_userbyid(a.grantee) in ('gym_deploy', 'gym_signup') \gset
\warn ROWS|:n
\warn CHECK|C15|postgres|정책 이름(표:정책:명령:대상)|ALLOW:accounts:accounts_signup_insert:a:gym_signup,accounts:accounts_signup_select:r:gym_signup,auth_admin_flag_mirror:admin_flag_session_cleanup_delete:d:gym_session_mirror,auth_admin_flag_mirror:admin_flag_session_cleanup_select:r:gym_session_mirror,auth_admin_flag_mirror:admin_flag_writer_delete:d:gym_admin_flag_mirror,auth_admin_flag_mirror:admin_flag_writer_insert:a:gym_admin_flag_mirror,auth_admin_flag_mirror:admin_flag_writer_select:r:gym_admin_flag_mirror,auth_session_mirror:session_mirror_writer_delete:d:gym_session_mirror,auth_session_mirror:session_mirror_writer_insert:a:gym_session_mirror,auth_session_mirror:session_mirror_writer_select:r:gym_session_mirror,members:members_phone_sync_select:r:gym_phone_sync,members:members_phone_sync_update:w:gym_phone_sync
select string_agg(c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
         (select string_agg(pg_get_userbyid(r), '+' order by 1) from unnest(p.polroles) r), ',' order by c.relname, p.polname) as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace)
   and p.polname = any (array['accounts_signup_insert', 'accounts_signup_select', 'admin_flag_session_cleanup_delete', 'admin_flag_session_cleanup_select', 'admin_flag_writer_delete', 'admin_flag_writer_insert', 'admin_flag_writer_select', 'members_phone_sync_select', 'members_phone_sync_update', 'session_mirror_writer_delete', 'session_mirror_writer_insert', 'session_mirror_writer_select']) \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|P|역할별|허용·거절(자동 커밋 문장 하나씩, 시험 데이터 없음)
-- =====================================================================================
\warn CHECK|P01|anon|31 직접 SELECT(작업 2 부터 private USAGE 가 있어 표 권한에서 거절)|DENY:42501:permission denied for table accounts
set role anon; select count(*) from private.accounts; reset role;
\warn CHECK|P02|authenticated|01 직접 SELECT|DENY:42501:permission denied for schema app
set role authenticated; select count(*) from app.members; reset role;
\warn CHECK|P03|authenticated|auth 읽기 래퍼 직접 호출(작업 2 부터 private USAGE 가 있어 함수 권한에서 거절)|DENY:42501:permission denied for function auth_phone_confirmed
set role authenticated; select private.auth_phone_confirmed(:'U1'); reset role;
\warn CHECK|P04|service_role|29 세션 미러 SELECT(BYPASSRLS 라도 스키마 권한 없음)|DENY:42501:permission denied for schema private
set role service_role; select count(*) from private.auth_session_mirror; reset role;
-- SET ROLE 허용은 현재 역할이 아니라 세션 사용자(postgres) 기준이라 SET ROLE 로는 시험할 수 없어 구성원 여부로 본다.
\warn CHECK|P05|catalog|런타임 역할이 gym 역할로 전환·상속 가능(MEMBER) 여부|ALLOW:anon:false,authenticated:false,authenticator:false,service_role:false
select string_agg(r || ':' || m, ',' order by r) as n from (
  select r, bool_or(pg_has_role(r, g, 'MEMBER'))::text as m
    from unnest(array['anon', 'authenticated', 'authenticator', 'service_role']) r
   cross join (select rolname g from pg_roles where rolname like 'gym\_%') x group by r) y \gset
\warn ROWS|:n
\warn CHECK|P06|gym_phone_sync|01 의 허용 외 열(name) SELECT|DENY:42501:permission denied for table members
set role gym_phone_sync; select name from app.members; reset role;
\warn CHECK|P07|gym_phone_sync|01 의 허용 외 열(name) UPDATE|DENY:42501:permission denied for table members
set role gym_phone_sync; update app.members set name = 'x' where false; reset role;
\warn CHECK|P08|gym_phone_sync|app 에 표 생성(DDL)|DENY:42501:permission denied for schema app
set role gym_phone_sync; create table app.gt89_x (i int); reset role;
\warn CHECK|P09|gym_signup|판정 래퍼 호출(없는 계정, 불리언만)|ALLOW:f
set role gym_signup; select private.auth_has_other_login(:'U9') as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P10|gym_incomplete_cleanup|EXECUTE 없는 판정 래퍼(확정 번호)|DENY:42501:permission denied for function auth_phone_confirmed
set role gym_incomplete_cleanup; select private.auth_phone_confirmed(:'U9'); reset role;
\warn CHECK|P11|gym_incomplete_cleanup|MFA 판정 래퍼(없는 계정)|ALLOW:f
set role gym_incomplete_cleanup; select private.auth_has_mfa_factor(:'U9') as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P12|gym_deploy|번호 원값 래퍼(complete_signup 소유자 전용)|DENY:42501:permission denied for function auth_confirmed_phone
set role gym_deploy; select private.auth_confirmed_phone(:'U9'); reset role;
\warn CHECK|P13|gym_signup|번호 동기화 함수 직접 호출|DENY:42501:permission denied for function sync_member_phone
set role gym_signup; select private.sync_member_phone(null, null, false, :'U9'); reset role;
\warn CHECK|P14|gym_deploy|31 SELECT(REFERENCES 만 받음)|DENY:42501:permission denied for table accounts
set role gym_deploy; select count(*) from private.accounts; reset role;
\warn CHECK|P15|gym_session_mirror|01 SELECT|DENY:42501:permission denied for schema app
set role gym_session_mirror; select count(*) from app.members; reset role;
\warn CHECK|P16|gym_signup|31 DELETE(삭제 경로는 FK 연쇄뿐)|DENY:42501:permission denied for table accounts
set role gym_signup; delete from private.accounts where auth_user_id = :'U9'; reset role;
\warn CHECK|P17|gym_signup|lock_account(NULL) 은 잠그지 않고 오류|DENY:22004:lock_account
set role gym_signup; select private.lock_account(null); reset role;
\warn CHECK|P18|gym_deploy|정기 대조 함수 호출(postgres 전용)|DENY:42501:permission denied for function reconcile_auth_mirrors
set role gym_deploy; select * from private.reconcile_auth_mirrors(false); reset role;
\warn CHECK|P19|gym_phone_sync|계정 잠금(NOLOGIN·NOBYPASSRLS, 두 int4 키)|ALLOW
set role gym_phone_sync; select private.lock_account(:'U1'); reset role;
\warn CHECK|P20|gym_signup|키 규약: 앞 32비트(ffffffff→-1, 7fffffff→2147483647)와 이름 공간|ALLOW:-1/2147483647/72001/72002
set role gym_signup;
select private.account_lock_key('ffffffff-0000-4000-8000-000000000000') || '/' ||
       private.account_lock_key('7fffffff-ffff-4fff-bfff-ffffffffffff') || '/' ||
       private.lock_namespace('account') || '/' || private.lock_namespace('request_key') as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P21|gym_signup|이름 공간에 없는 이름은 NULL(잠금 함수가 쓰지 않음)|ALLOW:(null)
set role gym_signup; select coalesce(private.lock_namespace('nope')::text, '(null)') as n \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|T|postgres|미러 트리거·31·01·번호 동기화·정기 대조(한 거래, 끝에 롤백)
-- =====================================================================================
begin;
insert into auth.users (id, aud, role, raw_app_meta_data) values
  (:'U1', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'U2', 'authenticated', 'authenticated', '{"provider":"phone","providers":["phone"]}');
\warn CHECK|T01|postgres|관리 표시 미러 AFTER INSERT(U1 표시 true, U2 없음): 30 행 수 U1/U2|ALLOW:1/0
select (select count(*) from private.auth_admin_flag_mirror where user_id = :'U1') || '/' ||
       (select count(*) from private.auth_admin_flag_mirror where user_id = :'U2') as n \gset
\warn ROWS|:n
insert into auth.sessions (id, user_id) values (:'S1', :'U1'), (:'S2', :'U1');
\warn CHECK|T02|postgres|세션 미러 AFTER INSERT: 29 의 U1 행 수|ALLOW:2
select count(*) as n from private.auth_session_mirror where user_id = :'U1' \gset
\warn ROWS|:n
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"gym_admin":false}' where id = :'U1';
\warn CHECK|T03|postgres|관리 표시 false 로 갱신: 30 의 U1 행 수|ALLOW:0
select count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"gym_admin":"true"}' where id = :'U1';
\warn CHECK|T04|postgres|문자열 "true" 는 표시 아님(JSON true 만): 30 의 U1 행 수|ALLOW:0
select count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"gym_admin":true}' where id = :'U1';
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"provider":"gt89"}' where id = :'U1';
\warn CHECK|T05|postgres|true 로 갱신 뒤 다른 키만 변경: 30 의 U1 행 수|ALLOW:1
select count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
delete from auth.sessions where id = :'S2';
\warn CHECK|T06|postgres|세션 미러 AFTER DELETE: 29 의 U1 행 수|ALLOW:1
select count(*) as n from private.auth_session_mirror where user_id = :'U1' \gset
\warn ROWS|:n

\warn CHECK|T07|gym_signup|31 행 생성 두 번(ON CONFLICT DO NOTHING): 31 의 U1 행 수|ALLOW:1
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1') on conflict (auth_user_id) do nothing;
insert into private.accounts (auth_user_id) values (:'U1') on conflict (auth_user_id) do nothing;
reset role;
select count(*) as n from private.accounts where auth_user_id = :'U1' \gset
\warn ROWS|:n
savepoint sp;
\warn CHECK|T08|gym_signup|31 에 없는 Auth 계정 행 생성|DENY:23503:accounts_auth_user_id_fkey
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U9');
rollback to savepoint sp;
savepoint sp;
\warn CHECK|T09|gym_signup|ON CONFLICT 판정용 SELECT 를 뺀 31 행 생성(SELECT 권한 필요 여부)|DENY:42501:permission denied for table accounts
revoke select (auth_user_id) on private.accounts from gym_signup;
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1') on conflict (auth_user_id) do nothing;
rollback to savepoint sp;
savepoint sp;
\warn CHECK|T10|gym_signup|SELECT 정책을 뺀 31 중복 생성(ON CONFLICT DO NOTHING 도 기존 행에 SELECT 정책 필요, 8-9 실측)|DENY:42501:new row violates row-level security policy for table "accounts"
drop policy accounts_signup_select on private.accounts;
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'U1') on conflict (auth_user_id) do nothing;
rollback to savepoint sp;

savepoint sp;
\warn CHECK|T11|postgres|01 없는 계정 삭제(31 CASCADE·29·30 교차 DELETE): 29/30/31 의 U1 행 수|ALLOW:0/0/0
delete from auth.users where id = :'U1';
select (select count(*) from private.auth_session_mirror where user_id = :'U1') || '/' ||
       (select count(*) from private.auth_admin_flag_mirror where user_id = :'U1') || '/' ||
       (select count(*) from private.accounts where auth_user_id = :'U1') as n \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|T12|postgres|NO ACTION 비교안: 31 행만 있는 계정 삭제|DENY:23503:accounts_auth_user_id_fkey
alter table private.accounts drop constraint accounts_auth_user_id_fkey;
alter table private.accounts add constraint accounts_auth_user_id_fkey foreign key (auth_user_id) references auth.users (id) on delete no action;
delete from auth.users where id = :'U1';
rollback to savepoint sp;

-- 01 시험 행: 배포 역할(소유자)도 FORCE RLS 로 정책이 없으면 쓸 수 없다. 시험용 정책은 이 거래 안에서만 만든다.
savepoint sp;
\warn CHECK|T13|gym_deploy|소유자의 01 INSERT(FORCE RLS, 정책 없음)|DENY:42501:new row violates row-level security policy for table "members"
set local role gym_deploy;
insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U1', '821000008901', '시험', '2000-01-01', 'female');
rollback to savepoint sp;
set local role gym_deploy;
create policy gt89_test_all on app.members for all to gym_deploy using (true) with check (true);
insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U1', '821000008901', '시험', '2000-01-01', 'female');
reset role;
\warn CHECK|T14|gym_deploy|01 INSERT 의 공통 시각(created_at = updated_at)|ALLOW:t
set local role gym_deploy;
select created_at = updated_at as n from app.members where auth_user_id = :'U1' \gset
reset role;
\warn ROWS|:n
savepoint sp;
\warn CHECK|T15|gym_deploy|31 에 없는 계정의 01 INSERT|DENY:23503:members_auth_user_id_fkey
set local role gym_deploy;
insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U2', '821000008902', '시험', '2000-01-01', 'male');
rollback to savepoint sp;
savepoint sp;
\warn CHECK|T16|postgres|01 이 31 을 참조하는 계정 삭제(안전망, CASCADE 가 01 의 RESTRICT 에 막힘)|DENY:23503:members_auth_user_id_fkey
delete from auth.users where id = :'U1';
rollback to savepoint sp;
savepoint sp;
\warn CHECK|T17|postgres|NO ACTION 비교안에서도 01 참조 계정 삭제 거절|DENY:23503:accounts_auth_user_id_fkey
alter table private.accounts drop constraint accounts_auth_user_id_fkey;
alter table private.accounts add constraint accounts_auth_user_id_fkey foreign key (auth_user_id) references auth.users (id) on delete no action;
delete from auth.users where id = :'U1';
rollback to savepoint sp;

-- 번호 동기화(트리거 → private.sync_member_phone, 실행 소유자 gym_phone_sync)
update auth.users set phone = '821000008902', phone_confirmed_at = now() where id = :'U1';
\warn CHECK|T18|postgres|확정 번호 변경 → 01.phone 동기화와 updated_at 갱신|ALLOW:821000008902/true
set local role gym_deploy;
select phone || '/' || (updated_at > created_at) as n from app.members where auth_user_id = :'U1' \gset
reset role;
\warn ROWS|:n
update auth.users set phone = '821000008903', phone_confirmed_at = null where id = :'U1';
\warn CHECK|T19|postgres|미확정(임시) 번호 변경은 반영 안 함|ALLOW:821000008902
set local role gym_deploy;
select phone as n from app.members where auth_user_id = :'U1' \gset
reset role;
\warn ROWS|:n
update auth.users set phone_confirmed_at = now() where id = :'U1';
\warn CHECK|T20|postgres|확정 상태만 바뀜(같은 번호) → 반영|ALLOW:821000008903
set local role gym_deploy;
select phone as n from app.members where auth_user_id = :'U1' \gset
reset role;
\warn ROWS|:n
savepoint sp;
\warn CHECK|T21|postgres|확정 번호가 국내 형식 아님 → Auth 거래까지 거절|DENY:42501:new row violates row-level security policy for table "members"
update auth.users set phone = '11234567890', phone_confirmed_at = now() where id = :'U1';
rollback to savepoint sp;
\warn CHECK|T22|postgres|01 없는 계정(U2)의 확정 번호 변경은 0건(오류 없음)|ALLOW
update auth.users set phone = '821000008904', phone_confirmed_at = now() where id = :'U2';

-- 미러 DELETE 의 SELECT 권한·RLS 정책 실측(08 8-9 항목 6). 실제 실행 소유자 역할로 같은 DELETE 문을 실행한다.
-- 삭제 수 = 실행 전 행 수 - 실행 뒤 행 수(postgres 가 셈). 각 경우는 SAVEPOINT 로 되돌린다.
insert into auth.sessions (id, user_id) values (:'S2', :'U1');
savepoint sp;
\warn CHECK|M01|gym_session_mirror|29 DELETE, 정해진 권한·정책 전부(삭제 수)|ALLOW:1
set local role gym_session_mirror; delete from private.auth_session_mirror where session_id = :'S2'; reset role;
select 1 - count(*) as n from private.auth_session_mirror where session_id = :'S2' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M02|gym_session_mirror|29 DELETE, 조건 열 SELECT 권한 뺌|DENY:42501:permission denied for table auth_session_mirror
set local role gym_deploy; revoke select (session_id, user_id) on private.auth_session_mirror from gym_session_mirror;
set local role gym_session_mirror; delete from private.auth_session_mirror where session_id = :'S2';
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M03|gym_session_mirror|29 DELETE, SELECT 정책 뺌(삭제 수)|ALLOW:0
set local role gym_deploy; drop policy session_mirror_writer_select on private.auth_session_mirror;
set local role gym_session_mirror; delete from private.auth_session_mirror where session_id = :'S2'; reset role;
select 1 - count(*) as n from private.auth_session_mirror where session_id = :'S2' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M04|gym_session_mirror|29 DELETE, DELETE 정책 뺌(삭제 수)|ALLOW:0
set local role gym_deploy; drop policy session_mirror_writer_delete on private.auth_session_mirror;
set local role gym_session_mirror; delete from private.auth_session_mirror where session_id = :'S2'; reset role;
select 1 - count(*) as n from private.auth_session_mirror where session_id = :'S2' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M05|gym_session_mirror|29 INSERT, INSERT 정책 뺌|DENY:42501:new row violates row-level security policy for table "auth_session_mirror"
set local role gym_deploy; drop policy session_mirror_writer_insert on private.auth_session_mirror;
set local role gym_session_mirror; insert into private.auth_session_mirror (session_id, user_id) values (:'S9', :'U2');
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M06|gym_session_mirror|30 교차 DELETE(29 소유자가 30 의 U1 삭제), 정해진 권한·정책 전부(삭제 수)|ALLOW:1
set local role gym_session_mirror; delete from private.auth_admin_flag_mirror where user_id = :'U1'; reset role;
select 1 - count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M07|gym_session_mirror|30 교차 DELETE, 조건 열 SELECT 권한 뺌|DENY:42501:permission denied for table auth_admin_flag_mirror
set local role gym_deploy; revoke select (user_id) on private.auth_admin_flag_mirror from gym_session_mirror;
set local role gym_session_mirror; delete from private.auth_admin_flag_mirror where user_id = :'U1';
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M08|gym_session_mirror|30 교차 DELETE, SELECT 정책 뺌(삭제 수)|ALLOW:0
set local role gym_deploy; drop policy admin_flag_session_cleanup_select on private.auth_admin_flag_mirror;
set local role gym_session_mirror; delete from private.auth_admin_flag_mirror where user_id = :'U1'; reset role;
select 1 - count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M09|gym_session_mirror|30 교차 DELETE, DELETE 정책 뺌(삭제 수)|ALLOW:0
set local role gym_deploy; drop policy admin_flag_session_cleanup_delete on private.auth_admin_flag_mirror;
set local role gym_session_mirror; delete from private.auth_admin_flag_mirror where user_id = :'U1'; reset role;
select 1 - count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
rollback to savepoint sp;
\warn CHECK|M10|gym_session_mirror|30 INSERT(삭제만 받음)|DENY:42501:permission denied for table auth_admin_flag_mirror
savepoint sp;
set local role gym_session_mirror; insert into private.auth_admin_flag_mirror (user_id) values (:'U2');
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M11|gym_admin_flag_mirror|30 DELETE, 정해진 권한·정책 전부(삭제 수)|ALLOW:1
set local role gym_admin_flag_mirror; delete from private.auth_admin_flag_mirror where user_id = :'U1'; reset role;
select 1 - count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M12|gym_admin_flag_mirror|30 DELETE, SELECT 정책 뺌(삭제 수)|ALLOW:0
set local role gym_deploy; drop policy admin_flag_writer_select on private.auth_admin_flag_mirror;
set local role gym_admin_flag_mirror; delete from private.auth_admin_flag_mirror where user_id = :'U1'; reset role;
select 1 - count(*) as n from private.auth_admin_flag_mirror where user_id = :'U1' \gset
\warn ROWS|:n
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M13|gym_admin_flag_mirror|29 DELETE(권한 없음)|DENY:42501:permission denied for table auth_session_mirror
set local role gym_admin_flag_mirror; delete from private.auth_session_mirror where session_id = :'S2';
rollback to savepoint sp;
savepoint sp;
\warn CHECK|M14|postgres|실제 트리거 경로: 01 을 지운 뒤 계정 삭제 → 29/30/31 의 U1 행 수(교차 DELETE 포함)|ALLOW:0/0/0
set local role gym_deploy; delete from app.members where auth_user_id = :'U1'; reset role;
delete from auth.users where id = :'U1';
select (select count(*) from private.auth_session_mirror where user_id = :'U1') || '/' ||
       (select count(*) from private.auth_admin_flag_mirror where user_id = :'U1') || '/' ||
       (select count(*) from private.accounts where auth_user_id = :'U1') as n \gset
\warn ROWS|:n
rollback to savepoint sp;

-- 정기 대조(postgres): 미러에서 한 행을 지우고 다른 계정의 가짜 행을 넣어 차이를 만든 뒤 맞춘다.
delete from private.auth_session_mirror where session_id = :'S1';
insert into private.auth_session_mirror (session_id, user_id) values (:'S9', :'U2');
delete from private.auth_admin_flag_mirror where user_id = :'U1';
\warn CHECK|R01|postgres|정기 대조(적용 없음): 종류:누락:초과|ALLOW:admin_flag:1:0,session:1:1
select string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror) as n from private.reconcile_auth_mirrors(false) \gset
\warn ROWS|:n
\warn CHECK|R02|postgres|정기 대조(적용) 뒤 다시 대조|ALLOW:admin_flag:0:0,session:0:0
select count(*) from private.reconcile_auth_mirrors(true);
select string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror) as n from private.reconcile_auth_mirrors(false) \gset
\warn ROWS|:n
rollback;

-- 01 행은 31 FK(RESTRICT) 때문에 31 행 없이 남을 수 없으므로 31 잔여 0 으로 함께 확인한다.
\warn CHECK|Z01|postgres|롤백 뒤 시험 계정·31·시험 정책 잔여(계정/31/정책)|ALLOW:0/0/0
select (select count(*) from auth.users where id in (:'U1', :'U2', :'U9')) || '/' ||
       (select count(*) from private.accounts where auth_user_id in (:'U1', :'U2')) || '/' ||
       (select count(*) from pg_policy where polname like 'gt89\_%') as n \gset
\warn ROWS|:n
\warn SECTION|END|postgres|끝
