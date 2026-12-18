-- 작업 3 객체 시험(postgres 로 실행, 마이그레이션 아님). 판정 표기는 ../lib.ps1 의 Read-Gt8Checks.
-- C: 카탈로그(작업 3 까지의 전체 스냅숏)  P: 역할별 허용·거절(자동 커밋, 데이터 없음)
-- G: 03 complete_signup 의 07 요청·응답·오류 계약과 T01 가입 초기 분기(한 거래, 롤백)
-- GM: 가입 경로 정책의 행 경계(요청 문맥을 둔 채 gym_signup 으로 직접 전환, 같은 거래의 SAVEPOINT 안)
-- 커밋되는 변경은 없다. SET ROLE 을 쓰므로 실행기가 연 시험 도구 SET 창 안에서 돈다.
-- 작업 4(2026-12-17) 최소 수정: 카탈로그 스냅숏 C01·C02·C12 를 작업 3 까지의 gym 역할 16개(OLDROLES)로, C05·C06·C07 을 작업 3 까지의
--   표 9개(OLDTABLES)로, C10 을 작업 3 까지의 함수 46개(OLDFUNCS, 4인자 check_actor 오버로드 제외)로, C11 을 정책 35개(OLDPOLS)로,
--   C04·C07·C10 의 권한 대상(grantee)을 그 16개와 gym 외 역할로 한정했다. C10 은 기대값 변경 한 건: gym_signup 의 auth_phone_confirmed
--   EXECUTE 회수(가입 코드 미사용, 06:46). 대응표: docs/backend/evidence/2026-12-17-journey-4.md. 작업 4 까지의 전체 스냅숏은 journey-4/j4-checks.sql.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j3-vars.sql
\set n ''
\set n1 ''
\set n2 ''
\set OLDROLES '{gym_actor_check,gym_admin_flag_mirror,gym_deploy,gym_incomplete_cleanup,gym_member_read,gym_member_write,gym_op_release,gym_op_terms,gym_op_terms_check,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish}'
\set OLDTABLES '{api.app_versions,app.command_results,app.members,app.term_acceptances,app.terms,private.account_deletions,private.accounts,private.auth_admin_flag_mirror,private.auth_session_mirror}'
\set OLDFUNCS '{api.complete_signup,api.get_command_result,api.is_registered,api.signup_status,api.update_profile,core.check_terms,core.update_profile,private.account_lock_key,private.auth_confirmed_phone,private.auth_has_mfa_factor,private.auth_has_other_login,private.auth_phone_confirmed,private.auth_session_amr_within,private.check_actor,private.command_input_hash,private.command_result_data,private.complete_signup_from_session,private.envelope_fail,private.envelope_ok,private.get_command_result_from_session,private.is_registered,private.is_session_account,private.is_session_member,private.lock_account,private.lock_namespace,private.lock_request_key,private.mirror_admin_flag,private.mirror_session_delete,private.mirror_session_insert,private.mirror_user_delete,private.normalize_command_input,private.normalize_signup_input,private.publish_terms,private.reconcile_auth_mirrors,private.release_version,private.request_actor,private.request_amr_recent,private.request_lock_key,private.resolve_result,private.set_row_timestamps,private.signup_account_check,private.signup_status_from_session,private.sync_confirmed_phone,private.sync_member_phone,private.terms_for_check,private.update_profile_from_session}'
\set OLDPOLS '{app_versions_public_select,app_versions_release_insert,app_versions_release_select,app_versions_release_update,command_results_actor_check_select,command_results_member_read_select,command_results_member_write_insert,command_results_member_write_select,command_results_signup_insert,command_results_signup_select,members_actor_check_select,members_member_write_select,members_member_write_update,members_phone_sync_select,members_phone_sync_update,members_registered_lookup_select,members_signup_insert,term_acceptances_signup_insert,terms_check_select,terms_publish_insert,terms_publish_select,terms_signup_select,account_deletions_actor_check_select,accounts_signup_insert,accounts_signup_select,admin_flag_actor_check_select,admin_flag_session_cleanup_delete,admin_flag_session_cleanup_select,admin_flag_writer_delete,admin_flag_writer_insert,admin_flag_writer_select,session_mirror_actor_check_select,session_mirror_writer_delete,session_mirror_writer_insert,session_mirror_writer_select}'

-- =====================================================================================
\warn SECTION|C|postgres|카탈로그(작업 3 까지의 역할·스키마·표·열 권한·함수·정책·기본 권한)
-- =====================================================================================
\warn CHECK|C01|postgres|gym 역할 16개 속성(새 역할 없음)|ALLOW:gym_actor_check,gym_admin_flag_mirror,gym_deploy,gym_incomplete_cleanup,gym_member_read,gym_member_write,gym_op_release,gym_op_terms,gym_op_terms_check,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish
select string_agg(rolname, ',' order by rolname) as n from pg_roles
 where rolname like 'gym\_%' and rolname = any (:'OLDROLES'::text[])
   and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n
\warn CHECK|C02|postgres|postgres 의 gym 역할 ADMIN 구성원 수|ALLOW:16
select count(distinct m.roleid) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and r.rolname = any (:'OLDROLES'::text[]) and m.admin_option \gset
\warn ROWS|:n
\warn CHECK|C03|postgres|anon·authenticated·service_role 스키마 USAGE(api·private 진입점만 anon·authenticated, core 없음)|ALLOW:api:true:true:false,app:false:false:false,core:false:false:false,private:true:true:false
select string_agg(s || ':' || has_schema_privilege('anon', s, 'usage') || ':' || has_schema_privilege('authenticated', s, 'usage')
                  || ':' || has_schema_privilege('service_role', s, 'usage'), ',' order by s) as n
  from unnest(array['api', 'app', 'private', 'core']) s \gset
\warn ROWS|:n
\warn CHECK|C04|postgres|스키마 USAGE·CREATE 보유 역할(PUBLIC 없음, 임시 CREATE 회수됨)|ALLOW:api=anon:USAGE+authenticated:USAGE+gym_release_publish:USAGE,app=gym_actor_check:USAGE+gym_member_read:USAGE+gym_member_write:USAGE+gym_phone_sync:USAGE+gym_registered_lookup:USAGE+gym_signup:USAGE+gym_terms_check:USAGE+gym_terms_publish:USAGE,core=gym_member_write:USAGE+gym_signup:USAGE,private=anon:USAGE+authenticated:USAGE+gym_actor_check:USAGE+gym_admin_flag_mirror:USAGE+gym_incomplete_cleanup:USAGE+gym_member_read:USAGE+gym_member_write:USAGE+gym_op_release:USAGE+gym_op_terms:USAGE+gym_op_terms_check:USAGE+gym_phone_sync:USAGE+gym_registered_lookup:USAGE+gym_release_publish:USAGE+gym_session_mirror:USAGE+gym_signup:USAGE+gym_terms_check:USAGE+gym_terms_publish:USAGE+postgres:USAGE
select string_agg(nspname || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee), a.privilege_type)
                    from aclexplode(nspacl) a where a.grantee <> nspowner
                     and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))), '-'), ',' order by nspname) as n
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') \gset
\warn ROWS|:n
\warn CHECK|C05|postgres|우리 표 전체 소유자·ENABLE·FORCE RLS(03 추가로 9개)|ALLOW:api.app_versions=gym_deploy/true/true,app.command_results=gym_deploy/true/true,app.members=gym_deploy/true/true,app.term_acceptances=gym_deploy/true/true,app.terms=gym_deploy/true/true,private.account_deletions=gym_deploy/true/true,private.accounts=postgres/true/true,private.auth_admin_flag_mirror=gym_deploy/true/true,private.auth_session_mirror=gym_deploy/true/true
select string_agg(c.oid::regclass::text || '=' || pg_get_userbyid(c.relowner) || '/' || c.relrowsecurity || '/' || c.relforcerowsecurity,
                  ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace, 'core'::regnamespace) and c.relkind in ('r', 'p', 'v', 'm')
   and c.oid::regclass::text = any (:'OLDTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C06|postgres|우리 표의 표 단위 권한(소유자 제외 grantee:권한)|ALLOW:api.app_versions=-,app.command_results=gym_result_prune:DELETE,app.members=-,app.term_acceptances=-,app.terms=-,private.account_deletions=-,private.accounts=-,private.auth_admin_flag_mirror=gym_admin_flag_mirror:DELETE+gym_session_mirror:DELETE+postgres:DELETE+postgres:INSERT+postgres:SELECT,private.auth_session_mirror=gym_session_mirror:DELETE+postgres:DELETE+postgres:INSERT+postgres:SELECT
select string_agg(c.oid::regclass::text || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee), a.privilege_type)
                    from aclexplode(c.relacl) a where a.grantee <> c.relowner), '-'), ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r'
   and c.oid::regclass::text = any (:'OLDTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C07|postgres|우리 표의 열 권한 전체(표.열=grantee:권한). gym_signup 은 01 INSERT 6열·02 SELECT 3열·03 INSERT 3열·25 SELECT·INSERT 7열·31 INSERT·SELECT|ALLOW:api.app_versions.latest_build=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,api.app_versions.minimum_build=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,api.app_versions.platform=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT,api.app_versions.store_url=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,app.command_results.actor_id=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.actor_kind=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.input_hash=gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.operation=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.request_id=gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.result_code=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.result_ref=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.members.auth_user_id=gym_actor_check:SELECT+gym_phone_sync:SELECT+gym_signup:INSERT,app.members.birth_date=gym_member_write:UPDATE+gym_signup:INSERT,app.members.gender=gym_member_write:UPDATE+gym_signup:INSERT,app.members.id=gym_actor_check:SELECT+gym_member_write:SELECT+gym_signup:INSERT,app.members.name=gym_member_write:UPDATE+gym_signup:INSERT,app.members.phone=gym_phone_sync:SELECT+gym_phone_sync:UPDATE+gym_registered_lookup:SELECT+gym_signup:INSERT,app.term_acceptances.accepted_at=gym_signup:INSERT,app.term_acceptances.subject_id=gym_signup:INSERT,app.term_acceptances.term_id=gym_signup:INSERT,app.terms.document_url=gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.effective_at=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.id=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.is_required=gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.kind=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.version=gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,private.account_deletions.auth_user_id=gym_actor_check:SELECT,private.accounts.auth_user_id=gym_deploy:REFERENCES+gym_signup:INSERT+gym_signup:SELECT,private.auth_admin_flag_mirror.user_id=gym_actor_check:SELECT+gym_admin_flag_mirror:INSERT+gym_admin_flag_mirror:SELECT+gym_session_mirror:SELECT,private.auth_session_mirror.session_id=gym_actor_check:SELECT+gym_session_mirror:INSERT+gym_session_mirror:SELECT,private.auth_session_mirror.user_id=gym_actor_check:SELECT+gym_session_mirror:INSERT+gym_session_mirror:SELECT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee), a.privilege_type) as x
    from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
   where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r' and t.attacl is not null
     and c.oid::regclass::text = any (:'OLDTABLES'::text[])
     and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))
   group by c.oid, t.attname) s \gset
\warn ROWS|:n
\warn CHECK|C08|postgres|우리 스키마 함수 중 PUBLIC EXECUTE 수|ALLOW:0
select count(*) as n from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and a.grantee = 0 and a.privilege_type = 'EXECUTE' \gset
\warn ROWS|:n
\warn CHECK|C09|postgres|우리 스키마 함수 중 search_path='' 고정이 없는 것(COMMIT 하는 S1 절차 하나: CREATE PROCEDURE 제약, 이름·연산자 한정)|ALLOW:private.drain_commands(integer,integer):p:false
select string_agg(p.oid::regprocedure::text || ':' || p.prokind::text || ':' || p.prosecdef, ',' order by p.oid::regprocedure::text) as n from pg_proc p
 where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and not coalesce(p.proconfig @> array['search_path=""'], false) \gset
\warn ROWS|:n
\warn CHECK|C10|postgres|함수 전체(스키마.이름=소유자/DEFINER/소유자 외 EXECUTE 대상)|ALLOW:api.complete_signup=gym_deploy/false/authenticated;api.get_command_result=gym_deploy/false/authenticated;api.is_registered=gym_deploy/false/anon+authenticated;api.signup_status=gym_deploy/false/authenticated;api.update_profile=gym_deploy/false/authenticated;core.check_terms=gym_deploy/false/gym_signup;core.update_profile=gym_deploy/false/gym_member_write;private.account_lock_key=gym_deploy/false/gym_phone_sync+gym_signup;private.auth_confirmed_phone=postgres/true/gym_signup;private.auth_has_mfa_factor=postgres/true/gym_incomplete_cleanup+gym_signup;private.auth_has_other_login=postgres/true/gym_signup;private.auth_phone_confirmed=postgres/true/-;private.auth_session_amr_within=postgres/true/gym_signup;private.check_actor=gym_actor_check/true/gym_member_read+gym_member_write+gym_signup;private.command_input_hash=gym_deploy/false/gym_member_read+gym_member_write+gym_signup;private.command_result_data=gym_deploy/false/gym_member_read+gym_member_write;private.complete_signup_from_session=gym_signup/true/authenticated;private.envelope_fail=gym_deploy/false/gym_member_read+gym_member_write+gym_registered_lookup+gym_signup;private.envelope_ok=gym_deploy/false/gym_member_read+gym_member_write+gym_registered_lookup+gym_signup;private.get_command_result_from_session=gym_member_read/true/authenticated;private.is_registered=gym_registered_lookup/true/anon+authenticated;private.is_session_account=gym_actor_check/true/gym_signup;private.is_session_member=gym_actor_check/true/gym_member_read+gym_member_write+gym_signup;private.lock_account=gym_deploy/false/gym_phone_sync+gym_signup;private.lock_namespace=gym_deploy/false/gym_phone_sync+gym_signup;private.lock_request_key=gym_deploy/false/gym_member_write;private.mirror_admin_flag=gym_admin_flag_mirror/true/postgres;private.mirror_session_delete=gym_session_mirror/true/postgres;private.mirror_session_insert=gym_session_mirror/true/postgres;private.mirror_user_delete=gym_session_mirror/true/postgres;private.normalize_command_input=gym_deploy/false/gym_member_read+gym_member_write;private.normalize_signup_input=gym_deploy/false/gym_signup;private.publish_terms=gym_terms_publish/true/gym_op_terms;private.reconcile_auth_mirrors=postgres/false/-;private.release_version=gym_release_publish/true/gym_op_release;private.request_actor=gym_deploy/false/gym_actor_check+gym_member_read+gym_member_write+gym_signup;private.request_amr_recent=gym_deploy/false/gym_signup;private.request_lock_key=gym_deploy/false/gym_member_write;private.resolve_result=gym_deploy/false/gym_member_read+gym_member_write+gym_signup;private.set_row_timestamps=gym_deploy/false/-;private.signup_account_check=gym_deploy/false/gym_signup;private.signup_status_from_session=gym_member_read/true/authenticated;private.sync_confirmed_phone=gym_phone_sync/true/postgres;private.sync_member_phone=gym_deploy/false/gym_phone_sync;private.terms_for_check=gym_terms_check/true/gym_op_terms_check;private.update_profile_from_session=gym_member_write/true/authenticated
select string_agg(f, ';' order by f collate "C") as n from (
  select p.pronamespace::regnamespace::text || '.' || p.proname || '=' || pg_get_userbyid(p.proowner) || '/' || p.prosecdef || '/' ||
         coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee))
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner
                      and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))), '-') as f
    from pg_proc p where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
     and p.pronamespace::regnamespace::text || '.' || p.proname = any (:'OLDFUNCS'::text[])
     and p.oid::regprocedure::text <> 'private.check_actor(uuid,uuid,text,uuid)') s \gset
\warn ROWS|:n
\warn CHECK|C11|postgres|정책 전체(표:정책:명령:대상)|ALLOW:api.app_versions:app_versions_public_select:r:anon+authenticated,api.app_versions:app_versions_release_insert:a:gym_release_publish,api.app_versions:app_versions_release_select:r:gym_release_publish,api.app_versions:app_versions_release_update:w:gym_release_publish,app.command_results:command_results_actor_check_select:r:gym_actor_check,app.command_results:command_results_member_read_select:r:gym_member_read,app.command_results:command_results_member_write_insert:a:gym_member_write,app.command_results:command_results_member_write_select:r:gym_member_write,app.command_results:command_results_signup_insert:a:gym_signup,app.command_results:command_results_signup_select:r:gym_signup,app.members:members_actor_check_select:r:gym_actor_check,app.members:members_member_write_select:r:gym_member_write,app.members:members_member_write_update:w:gym_member_write,app.members:members_phone_sync_select:r:gym_phone_sync,app.members:members_phone_sync_update:w:gym_phone_sync,app.members:members_registered_lookup_select:r:gym_registered_lookup,app.members:members_signup_insert:a:gym_signup,app.term_acceptances:term_acceptances_signup_insert:a:gym_signup,app.terms:terms_check_select:r:gym_terms_check,app.terms:terms_publish_insert:a:gym_terms_publish,app.terms:terms_publish_select:r:gym_terms_publish,app.terms:terms_signup_select:r:gym_signup,private.account_deletions:account_deletions_actor_check_select:r:gym_actor_check,private.accounts:accounts_signup_insert:a:gym_signup,private.accounts:accounts_signup_select:r:gym_signup,private.auth_admin_flag_mirror:admin_flag_actor_check_select:r:gym_actor_check,private.auth_admin_flag_mirror:admin_flag_session_cleanup_delete:d:gym_session_mirror,private.auth_admin_flag_mirror:admin_flag_session_cleanup_select:r:gym_session_mirror,private.auth_admin_flag_mirror:admin_flag_writer_delete:d:gym_admin_flag_mirror,private.auth_admin_flag_mirror:admin_flag_writer_insert:a:gym_admin_flag_mirror,private.auth_admin_flag_mirror:admin_flag_writer_select:r:gym_admin_flag_mirror,private.auth_session_mirror:session_mirror_actor_check_select:r:gym_actor_check,private.auth_session_mirror:session_mirror_writer_delete:d:gym_session_mirror,private.auth_session_mirror:session_mirror_writer_insert:a:gym_session_mirror,private.auth_session_mirror:session_mirror_writer_select:r:gym_session_mirror
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
         (select string_agg(pg_get_userbyid(r), '+' order by 1) from unnest(p.polroles) r), ',' order by c.relnamespace::regnamespace::text collate "C", c.relname, p.polname) as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polname = any (:'OLDPOLS'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C12|postgres|전역 PUBLIC EXECUTE 회수 기본값을 가진 gym 역할 수(새 역할 없음)|ALLOW:13
select count(*) as n from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) like 'gym\_%' and pg_get_userbyid(d.defaclrole) = any (:'OLDROLES'::text[])
   and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
   and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0) \gset
\warn ROWS|:n
\warn CHECK|C13|postgres|03 제약(이름:종류, FK 는 참조 표:삭제 동작)|ALLOW:term_acceptances_pkey:p,term_acceptances_subject_id_term_id_key:u,term_acceptances_term_id_fkey:f>app.terms:r
select string_agg(conname || ':' || contype::text || case when contype = 'f' then '>' || confrelid::regclass::text || ':' || confdeltype::text else '' end,
                  ',' order by conname) as n
  from pg_constraint where conrelid = 'app.term_acceptances'::regclass \gset
\warn ROWS|:n
\warn CHECK|C14|postgres|03 은 추가형이라 공통 시각 트리거·updated_at 없음(트리거 수/updated_at 열 수)|ALLOW:0|0
select (select count(*) from pg_trigger where not tgisinternal and tgrelid = 'app.term_acceptances'::regclass) || '|' ||
       (select count(*) from pg_attribute where attrelid = 'app.term_acceptances'::regclass and attname = 'updated_at' and not attisdropped) as n \gset
\warn ROWS|:n
\warn CHECK|C15|postgres|gym_signup 대상 정책 중 USING 또는 실효 WITH CHECK 가 true·없음인 것(31 의 8-9 정책 두 개만, 06:162)|ALLOW:private.accounts:accounts_signup_insert,private.accounts:accounts_signup_select
select coalesce(string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname, ',' order by c.relname, p.polname), '-') as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polroles && array['gym_signup'::regrole::oid, 0::oid]
   and (case p.polcmd when 'a' then coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'true')
                      when 'r' then coalesce(pg_get_expr(p.polqual, p.polrelid), 'true')
                      else coalesce(pg_get_expr(p.polqual, p.polrelid), 'true') end) = 'true' \gset
\warn ROWS|:n
\warn CHECK|C16|postgres|작업 3 가입 경로 정책 조건(표:정책:명령:USING:WITH CHECK, 작은따옴표는 큰따옴표로)|ALLOW:app.command_results:command_results_signup_insert:a:-:((actor_kind = "member"::text) AND (operation = "complete_signup"::text) AND private.is_session_member(actor_id));app.command_results:command_results_signup_select:r:((actor_kind = "member"::text) AND (operation = "complete_signup"::text) AND private.is_session_member(actor_id)):-;app.members:members_signup_insert:a:-:(private.is_session_account(auth_user_id) AND (phone = private.auth_confirmed_phone(auth_user_id)));app.term_acceptances:term_acceptances_signup_insert:a:-:private.is_session_member(subject_id);app.terms:terms_signup_select:r:(kind = ANY (ARRAY["service"::text, "privacy"::text])):-
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
                  translate(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), '''', '"'),
                  ';' order by c.relnamespace::regnamespace::text collate "C", c.relname, p.polname) as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polname in ('members_signup_insert', 'term_acceptances_signup_insert', 'command_results_signup_select',
                     'command_results_signup_insert', 'terms_signup_select') \gset
\warn ROWS|:n
\warn CHECK|C17|postgres|회원 경로 역할(gym_member_read·gym_member_write·PUBLIC)의 SELECT·UPDATE 정책 중 무조건 참 수(작업 2 D1 회귀)|ALLOW:0
select count(*) as n from pg_policy p
 where p.polroles && array['gym_member_read'::regrole::oid, 'gym_member_write'::regrole::oid, 0::oid]
   and p.polcmd in ('r', 'w', '*')
   and (coalesce(pg_get_expr(p.polqual, p.polrelid), 'true') = 'true'
        or (p.polcmd in ('w', '*')
            and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid), 'true') = 'true')) \gset
\warn ROWS|:n
\warn CHECK|C18|postgres|가입 함수 본문에 Auth 행 잠금(FOR UPDATE·SHARE)·auth 스키마 직접 참조·auth_session_amr_within 사용 없음(함수 수/해당 수)|ALLOW:5|0
select count(*) || '|' || count(*) filter (where p.prosrc ~* '(for\s+(no\s+key\s+)?update|for\s+(key\s+)?share|\mauth\.|auth_session_amr_within)') as n
  from pg_proc p
 where p.oid in ('private.complete_signup_from_session(text,date,text,uuid[],uuid)'::regprocedure,
                 'private.signup_account_check(uuid,timestamptz,date,uuid[])'::regprocedure,
                 'core.check_terms(timestamptz,text[],uuid[])'::regprocedure,
                 'private.normalize_signup_input(text,date,text,uuid[])'::regprocedure,
                 'private.request_amr_recent(text,interval,timestamptz)'::regprocedure) \gset
\warn ROWS|:n
\warn CHECK|C19|postgres|03 RPC 계약(인자 이름·형식, 반환, INVOKER, VOLATILE)과 진입점(DEFINER, 소유 gym_signup)|ALLOW:name text, birth_date date, gender text, term_ids uuid[], request_id uuid|jsonb|false|v|gym_signup/true/v
select pg_get_function_arguments(p.oid) || '|' || pg_get_function_result(p.oid) || '|' || p.prosecdef || '|' || p.provolatile::text || '|' ||
       (select pg_get_userbyid(q.proowner) || '/' || q.prosecdef || '/' || q.provolatile::text from pg_proc q
         where q.oid = 'private.complete_signup_from_session(text,date,text,uuid[],uuid)'::regprocedure) as n
  from pg_proc p where p.oid = 'api.complete_signup(text,date,text,uuid[],uuid)'::regprocedure \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|P|역할별|허용·거절(자동 커밋 문장, 시험 데이터 없음)
-- =====================================================================================
\warn CHECK|P01|anon|03 RPC(가입은 인증 세션만)|DENY:42501:permission denied for function complete_signup
set role anon; select api.complete_signup('x', '2000-01-01', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R1'); reset role;
\warn CHECK|P02|anon|03 진입점 직접 호출|DENY:42501:permission denied for function complete_signup_from_session
set role anon; select private.complete_signup_from_session('x', '2000-01-01', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R1'); reset role;
\warn CHECK|P03|authenticated|03 진입점 직접 호출도 같은 세션 검사(요청 문맥 없음)|ALLOW:ERR:SESSION_INVALID:false
set role authenticated; select :E as n from (select private.complete_signup_from_session('x', '2000-01-01', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|P04|authenticated|03 표 직접 조회|DENY:42501:permission denied for schema app
set role authenticated; select count(*) from app.term_acceptances; reset role;
\warn CHECK|P05|anon|03 표 직접 쓰기|DENY:42501:permission denied for schema app
set role anon; insert into app.term_acceptances (subject_id, term_id, accepted_at) values (:'U1', :'TS_CUR', now()); reset role;
\warn CHECK|P06|authenticated|core.check_terms 직접 호출|DENY:42501:permission denied for schema core
set role authenticated; select core.check_terms(now(), array['service'], array[:'TS_CUR']::uuid[]); reset role;
\warn CHECK|P07|authenticated|가입 계정 판정 직접 호출|DENY:42501:permission denied for function signup_account_check
set role authenticated; select * from private.signup_account_check(:'U1', now(), '2000-01-01', array[:'TS_CUR']::uuid[]); reset role;
\warn CHECK|P08|authenticated|정책용 함수 is_session_account 직접 호출(임의 U 판정 금지)|DENY:42501:permission denied for function is_session_account
set role authenticated; select private.is_session_account(:'U1'); reset role;
\warn CHECK|P09|authenticated|amr 판정 도우미 직접 호출|DENY:42501:permission denied for function request_amr_recent
set role authenticated; select private.request_amr_recent('otp', interval '10 minutes', now()); reset role;
\warn CHECK|P10|gym_signup|03 조회(일반 열람 없음, 06:134)|DENY:42501:permission denied for table term_acceptances
set role gym_signup; select count(subject_id) from app.term_acceptances; reset role;
\warn CHECK|P11|gym_signup|03 수정(추가형)|DENY:42501:permission denied for table term_acceptances
set role gym_signup; update app.term_acceptances set accepted_at = now() where false; reset role;
\warn CHECK|P12|gym_signup|03 삭제|DENY:42501:permission denied for table term_acceptances
set role gym_signup; delete from app.term_acceptances where false; reset role;
\warn CHECK|P13|gym_signup|01 조회(가입은 I 만, 06:132)|DENY:42501:permission denied for table members
set role gym_signup; select id from app.members; reset role;
\warn CHECK|P14|gym_signup|01 수정(덮어쓰기 경로 없음)|DENY:42501:permission denied for table members
set role gym_signup; update app.members set name = 'x' where false; reset role;
\warn CHECK|P15|gym_signup|01 삭제|DENY:42501:permission denied for table members
set role gym_signup; delete from app.members where false; reset role;
\warn CHECK|P16|gym_signup|02 판정 외 열(document_url)|DENY:42501:permission denied for table terms
set role gym_signup; select document_url from app.terms; reset role;
\warn CHECK|P17|gym_signup|02 의 center_share 행은 정책으로 0행(가입용 두 종류만)|ALLOW:0
set role gym_signup; select count(id) as n from app.terms where kind = 'center_share' \gset
reset role;
\warn ROWS|:n
\warn CHECK|P18|gym_signup|25 수정|DENY:42501:permission denied for table command_results
set role gym_signup; update app.command_results set result_code = 'x' where false; reset role;
\warn CHECK|P19|gym_signup|25 삭제|DENY:42501:permission denied for table command_results
set role gym_signup; delete from app.command_results where false; reset role;
\warn CHECK|P20|gym_signup|다른 정의자(04 개인 변경) 직접 호출|DENY:42501:permission denied for function update_profile_from_session
set role gym_signup; select private.update_profile_from_session('x', '2000-01-01', 'male', :'R1'); reset role;
\warn CHECK|P21|gym_member_write|가입 정책용 함수 is_session_account(가입 소유자 전용)|DENY:42501:permission denied for function is_session_account
set role gym_member_write; select private.is_session_account(:'U1'); reset role;
\warn CHECK|P22|gym_member_write|03 쓰기(가입 소유자 전용)|DENY:42501:permission denied for table term_acceptances
set role gym_member_write; insert into app.term_acceptances (subject_id, term_id, accepted_at) values (:'U1', :'TS_CUR', now()); reset role;
\warn CHECK|P23|gym_signup|요청 문맥 없이 정책용 함수 is_session_account(검사 실패는 false)|ALLOW:false
set role gym_signup; select private.is_session_account(:'U1')::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P24|gym_signup|core.check_terms 에 현행 없는 종류(TERMS_CHANGED, GT490)|DENY:GT490:TERMS_CHANGED
set role gym_signup; select core.check_terms(now(), array['service', 'privacy'], array[:'TS_CUR', :'TP_CUR']::uuid[]); reset role;

-- =====================================================================================
\warn SECTION|G|authenticated|03 가입 계약·T01 가입 초기 분기(한 거래, 롤백)
-- =====================================================================================
begin;
\ir j3-setup.sql
select pg_temp.gtj3_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
\warn CHECK|G01|authenticated|가입 전 02(미완료 U1, otp 세션)|ALLOW:OK:{"registered": false}
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G02|authenticated|03 성공(현행 service·privacy 순서, 이름 앞뒤 공백, R1) → N|ALLOW:OK:MEMBER
set local role authenticated; select :EM as n, j->'data'->>'member_id' as n1 from (select api.complete_signup('  가입일 ', '2000-05-06', 'female', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G03|postgres|저장 행: 01(N=응답, 번호=Auth 확정 번호, 이름 공백 제거, 푸시 true, 두 공통 시각 같음) / 03 두 행(현행 두 id, 같은 accepted_at ≤ 01 생성) / 25 한 행(OK·N·R1) / 31 한 행 / 01 한 행|ALLOW:true|true|true|1|1
select coalesce((select (id = :'n1' and phone = :'P1' and name = '가입일' and birth_date = '2000-05-06' and gender = 'female'
                         and push_enabled and created_at = updated_at)::text from app.members where auth_user_id = :'U1'), 'none')
  || '|' || coalesce((select (array_agg(term_id order by term_id) = (select array_agg(x order by x) from unnest(array[:'TS_CUR', :'TP_CUR']::uuid[]) x)
                              and count(distinct accepted_at) = 1
                              and max(accepted_at) <= (select created_at from app.members where auth_user_id = :'U1'))::text
                        from app.term_acceptances where subject_id::text = :'n1'), 'none')
  || '|' || coalesce((select (count(*) = 1 and bool_and(result_code = 'OK' and result_ref::text = :'n1' and request_id = :'R1'))::text
                        from app.command_results where actor_kind = 'member' and actor_id::text = :'n1' and operation = 'complete_signup'), 'none')
  || '|' || (select count(*) from private.accounts where auth_user_id = :'U1')
  || '|' || (select count(*) from app.members where auth_user_id = :'U1') as n \gset
\warn ROWS|:n
select updated_at::text as upd1 from app.members where auth_user_id = :'U1' \gset
\warn CHECK|G04|authenticated|같은 R1·같은 정규화 입력(약관 id 순서만 반대) 재호출은 저장 결과(같은 N)|ALLOW:OK:MEMBER|true
set local role authenticated; select :EM || '|' || ((j->'data'->>'member_id') = :'n1')::text as n from (select api.complete_signup('가입일', '2000-05-06', 'female', array[:'TP_CUR', :'TS_CUR']::uuid[], :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G05|authenticated|같은 R1·다른 입력|ALLOW:ERR:REQUEST_CONFLICT:false
set local role authenticated; select :E as n from (select api.complete_signup('가입일', '2000-05-07', 'female', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R1') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U1', :'S1B', 'otp', 5) \g /dev/null
\warn CHECK|G06|authenticated|같은 계정의 다른 기기(S1B)가 새 R2·다른 프로필로 완료 호출 → 기존 N(덮어쓰지 않음)|ALLOW:OK:MEMBER|true
set local role authenticated; select :EM || '|' || ((j->'data'->>'member_id') = :'n1')::text as n from (select api.complete_signup('다른이름', '1999-01-01', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R2') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G07|postgres|중복 호출 뒤 회원·필수 동의 한 벌(01 1·03 2), 01 값·updated_at 불변, 25 는 R1·R2 두 행|ALLOW:1|2|true|2
select (select count(*) from app.members where auth_user_id = :'U1') || '|' || (select count(*) from app.term_acceptances where subject_id::text = :'n1')
    || '|' || (select (name = '가입일' and birth_date = '2000-05-06' and gender = 'female' and updated_at::text = :'upd1')::text from app.members where auth_user_id = :'U1')
    || '|' || (select count(*) from app.command_results where actor_id::text = :'n1' and operation = 'complete_signup') as n \gset
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U1', :'S1', 'password', 5) \g /dev/null
\warn CHECK|G08|authenticated|완료된 계정은 미완료자 판정을 하지 않는다(비밀번호 세션의 새 R3 도 기존 N, 05:99 "미완료자는")|ALLOW:OK:MEMBER|true
set local role authenticated; select :EM || '|' || ((j->'data'->>'member_id') = :'n1')::text as n from (select api.complete_signup('가입일', '2000-05-06', 'female', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R3') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G09|authenticated|완료 뒤 02(같은 계정 비밀번호 세션)|ALLOW:OK:{"registered": true}
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G10|anon|완료 뒤 01 is_registered(010 형식 입력)|ALLOW:OK:{"registered": true}
set local role anon; select :E as n from (select api.is_registered('010' || substr(:'P1', 5)) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G11|authenticated|X8 은 complete_signup 을 받지 않음(03 유실 복구는 02, 07:65)|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.get_command_result('complete_signup', :'R1', null, '{"name":"가입일","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n

-- 만 14세 경계(한국 날짜 D 기준)
select pg_temp.gtj3_claims(:'U2', :'S2', 'otp', 5) \g /dev/null
\warn CHECK|G12|authenticated|만 14세 당일(생일 = D - 14년) 허용|ALLOW:OK:MEMBER
set local role authenticated; select :EM as n, j->'data'->>'member_id' as n2 from (select api.complete_signup('당일', ((clock_timestamp() at time zone 'Asia/Seoul')::date - interval '14 years')::date, 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R4') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U3', :'S3', 'otp', 5) \g /dev/null
\warn CHECK|G13|authenticated|만 14세 하루 전(생일 = D - 14년 + 1일) 거절|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('전날', ((clock_timestamp() at time zone 'Asia/Seoul')::date - interval '14 years' + interval '1 day')::date, 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R5') j) x \gset
reset role;
\warn ROWS|:n

-- 최근 SMS 근거(결정 4: 토큰 amr 의 otp 시각부터 t 까지 10분 이하)
select pg_temp.gtj3_claims(:'U4', :'S4', 'password', 5) \g /dev/null
\warn CHECK|G14|authenticated|otp 근거 없는 비밀번호 세션 토큰|ALLOW:ERR:REAUTH_REQUIRED:false
set local role authenticated; select :E as n from (select api.complete_signup('비번', '2000-01-04', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R5') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U5', :'S5', 'otp', 660) \g /dev/null
\warn CHECK|G15|authenticated|otp 시각 11분 전 토큰(10분 초과)|ALLOW:ERR:REAUTH_REQUIRED:false
set local role authenticated; select :E as n from (select api.complete_signup('오래', '2000-01-05', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R5') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U5', :'S5', 'none', 0) \g /dev/null
\warn CHECK|G16|authenticated|amr 없는 토큰|ALLOW:ERR:REAUTH_REQUIRED:false
set local role authenticated; select :E as n from (select api.complete_signup('없음', '2000-01-05', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R5') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U5', :'S5', 'otp', 590) \g /dev/null
\warn CHECK|G17|authenticated|otp 시각 9분 50초 전 토큰(10분 이내)은 허용(같은 계정, 앞선 거절은 흔적 없음)|ALLOW:OK:MEMBER
set local role authenticated; select :EM as n from (select api.complete_signup('이내', '2000-01-05', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R5') j) x \gset
reset role;
\warn ROWS|:n

-- 확정 번호
select pg_temp.gtj3_claims(:'U6', :'S6', 'otp', 5) \g /dev/null
\warn CHECK|G18|authenticated|번호 미확정 계정|ALLOW:ERR:REAUTH_REQUIRED:false
set local role authenticated; select :E as n from (select api.complete_signup('미확정', '2000-01-06', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U7', :'S7', 'otp', 5) \g /dev/null
\warn CHECK|G19|authenticated|번호 없는 계정|ALLOW:ERR:REAUTH_REQUIRED:false
set local role authenticated; select :E as n from (select api.complete_signup('번호없음', '2000-01-07', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U8', :'S8', 'otp', 5) \g /dev/null
\warn CHECK|G20|authenticated|국내 형식(8210 뒤 8자리)이 아닌 확정 번호|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('해외', '2000-01-08', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n

-- 다른 로그인 수단·MFA·관리 표시·27
select pg_temp.gtj3_claims(:'U9', :'S9', 'otp', 5) \g /dev/null
\warn CHECK|G21|authenticated|이메일이 붙은 계정|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.complete_signup('이메일', '2000-01-09', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U10', :'S10', 'otp', 5) \g /dev/null
\warn CHECK|G22|authenticated|변경 중 이메일이 있는 계정|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.complete_signup('변경중', '2000-01-10', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U11', :'S11', 'otp', 5) \g /dev/null
\warn CHECK|G23|authenticated|다른 로그인 수단(google identity)이 있는 계정|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.complete_signup('소셜', '2000-01-11', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U12', :'S12', 'otp', 5) \g /dev/null
\warn CHECK|G24|authenticated|MFA 요소가 있는 계정(미확인 TOTP 요소)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.complete_signup('엠에프에이', '2000-01-12', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U13', :'S13', 'otp', 5) \g /dev/null
\warn CHECK|G25|authenticated|관리 표시 계정(관리자 전용, check_actor)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.complete_signup('관리', '2000-01-13', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U14', :'S14', 'otp', 5) \g /dev/null
\warn CHECK|G26|authenticated|27 삭제 대기 계정(세션이 남아도 차단)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.complete_signup('삭제대기', '2000-01-14', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U15', :'S15', 'otp', 5) \g /dev/null
\warn CHECK|G27|authenticated|확정 번호를 다른 회원의 01 이 점유(번호 선점)|ALLOW:ERR:STATE_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('선점', '2000-01-15', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R6') j) x \gset
reset role;
\warn ROWS|:n

-- 세션
select pg_temp.gtj3_claims(:'U17', :'S2', 'otp', 5) \g /dev/null
\warn CHECK|G28|authenticated|다른 계정의 세션 S2 를 단 토큰(U17+S2)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.complete_signup('세션', '2000-01-17', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj3_claims(:'U17', :'SX', 'otp', 5) \g /dev/null
\warn CHECK|G29|authenticated|없는 세션(종료된 세션)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.complete_signup('세션', '2000-01-17', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n

-- 약관(05:105 낡은 버전·누락·타 종류 TERMS_CHANGED, 05:27 집합의 NULL·중복 INVALID_INPUT)
select pg_temp.gtj3_claims(:'U17', :'S17', 'otp', 5) \g /dev/null
\warn CHECK|G30|authenticated|service 낡은 판|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_OLD', :'TP_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G31|authenticated|한 종류 누락(service 만)|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G32|authenticated|타 종류(privacy 대신 center_share)|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_CUR', :'TC_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G33|authenticated|초과(center_share 까지 세 개)|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_CUR', :'TP_CUR', :'TC_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G34|authenticated|아직 시행 전인 미래 판|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_FUT', :'TP_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G35|authenticated|빈 배열(누락)|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[]::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G36|authenticated|없는 id 두 개|ALLOW:ERR:TERMS_CHANGED:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'R8', :'R9']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G37|authenticated|같은 id 중복|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_CUR', :'TS_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G38|authenticated|NULL 원소|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TS_CUR', null]::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G39|authenticated|약관 배열 NULL|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('약관', '2000-01-17', 'male', null, :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G40|authenticated|거절 뒤 같은 계정의 올바른 호출은 성공(거절이 흔적·막힘을 남기지 않음)|ALLOW:OK:MEMBER
set local role authenticated; select :EM as n from (select api.complete_signup('약관', '2000-01-17', 'male', array[:'TP_CUR', :'TS_CUR']::uuid[], :'R7') j) x \gset
reset role;
\warn ROWS|:n

-- 입력 형식
select pg_temp.gtj3_claims(:'U18', :'S18', 'otp', 5) \g /dev/null
\warn CHECK|G41|authenticated|공백뿐인 이름|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('   ', '2000-01-18', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R8') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G42|authenticated|허용 외 성별|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('입력', '2000-01-18', 'other', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R8') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G43|authenticated|요청 키 R NULL|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('입력', '2000-01-18', 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], null) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G44|authenticated|생년월일 NULL|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.complete_signup('입력', null, 'male', array[:'TS_CUR', :'TP_CUR']::uuid[], :'R8') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|G45|authenticated|관리자 전용 계정의 02(작업 2 판정 유지)|ALLOW:ERR:ACCESS_DENIED:false
select pg_temp.gtj3_claims(:'U13', :'S13', 'otp', 5) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n

\warn CHECK|G46|postgres|N 생성 전 거절 계정(U3·U4·U6~U15·U18)의 01·03·25·31 행 수(결과 미기록, 31 쓰기도 되돌림)|ALLOW:0|0|0|0
select (select count(*) from app.members where auth_user_id in (:'U3', :'U4', :'U6', :'U7', :'U8', :'U9', :'U10', :'U11', :'U12', :'U13', :'U14', :'U15', :'U18'))
    || '|' || (select count(*) from app.term_acceptances a where not exists (select 1 from app.members m where m.id = a.subject_id))
    || '|' || (select count(*) from app.command_results r where r.operation = 'complete_signup'
                 and r.actor_id not in (select m.id from app.members m where m.auth_user_id in (:'U1', :'U2', :'U5', :'U17')))
    || '|' || (select count(*) from private.accounts where auth_user_id in (:'U3', :'U4', :'U6', :'U7', :'U8', :'U9', :'U10', :'U11', :'U12', :'U13', :'U14', :'U15', :'U18')) as n \gset
\warn ROWS|:n
\warn CHECK|G47|postgres|성공 계정별 01·03·25 행(U1 1·2·3, U2·U5·U17 각 1·2·1)|ALLOW:m1/1/2/3,m17/1/2/1,m2/1/2/1,m5/1/2/1
select string_agg(k || '/' || (select count(*) from app.members m where m.auth_user_id = u)
                     || '/' || (select count(*) from app.term_acceptances a join app.members m on m.id = a.subject_id where m.auth_user_id = u)
                     || '/' || (select count(*) from app.command_results r join app.members m on m.id = r.actor_id where m.auth_user_id = u and r.operation = 'complete_signup'),
                  ',' order by k) as n
  from (values ('m1', :'U1'::uuid), ('m2', :'U2'::uuid), ('m5', :'U5'::uuid), ('m17', :'U17'::uuid)) v(k, u) \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|GM|gym_signup|가입 경로 정책 행 경계(요청 문맥을 둔 채 gym_signup 으로 직접 전환, SAVEPOINT 안)
-- =====================================================================================
select pg_temp.gtj3_claims(:'U18', :'S18', 'otp', 5) \g /dev/null
\warn CHECK|GM01|gym_signup|U18 문맥: 다른 계정(U3) 의 01 직접 삽입|DENY:42501:new row violates row-level security policy for table "members"
savepoint gm;
set local role gym_signup; insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U3', :'P3', '남', '2000-01-03', 'male');
rollback to savepoint gm;
\warn CHECK|GM02|gym_signup|U18 문맥: 자기 01 을 확정 번호와 다른 번호로 삽입|DENY:42501:new row violates row-level security policy for table "members"
savepoint gm;
set local role gym_signup; insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U18', '821000003999', '남', '2000-01-18', 'male');
rollback to savepoint gm;
\warn CHECK|GM03|gym_signup|U18 문맥: 31 행을 둔 뒤 자기 01 을 확정 번호로 삽입은 정책 통과(정책이 항상 거짓은 아님)|ALLOW
savepoint gm;
set local role gym_signup; insert into private.accounts (auth_user_id) values (:'U18'); insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U18', :'P18', '본인', '2000-01-18', 'male');
rollback to savepoint gm;
\warn CHECK|GM04|gym_signup|U18 문맥: 다른 회원 N(U1)의 03 삽입|DENY:42501:new row violates row-level security policy for table "term_acceptances"
savepoint gm;
set local role gym_signup; insert into app.term_acceptances (subject_id, term_id, accepted_at) values (:'n1', :'TS_CUR', now());
rollback to savepoint gm;
\warn CHECK|GM05|gym_signup|U18 문맥: 다른 회원 N(U1)의 25 가입 결과 삽입|DENY:42501:new row violates row-level security policy for table "command_results"
savepoint gm;
set local role gym_signup; insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
values ('member', :'n1', 'complete_signup', :'R9', sha256('x'::bytea), 'OK', :'n1');
rollback to savepoint gm;
select pg_temp.gtj3_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
\warn CHECK|GM06|gym_signup|U1 문맥: 자기 N 이라도 가입 외 동작(update_profile) 25 삽입|DENY:42501:new row violates row-level security policy for table "command_results"
savepoint gm;
set local role gym_signup; insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
values ('member', :'n1', 'update_profile', :'R9', sha256('x'::bytea), 'OK', :'n1');
rollback to savepoint gm;
\warn CHECK|GM07|gym_signup|U1 문맥: 25 조건 없는 조회는 자기 가입 결과(3행)만|ALLOW:3
savepoint gm;
set local role gym_signup; select count(actor_id) as n from app.command_results \gset
rollback to savepoint gm;
\warn ROWS|:n
\warn CHECK|GM08|gym_signup|U1 문맥: 다른 회원(U2)의 25 직접 조회 0행|ALLOW:0
savepoint gm;
set local role gym_signup; select count(actor_id) as n from app.command_results where actor_id::text = :'n2' \gset
rollback to savepoint gm;
\warn ROWS|:n
select set_config('request.jwt.claims', '', true) \g /dev/null
\warn CHECK|GM09|gym_signup|요청 문맥 없음: 25 조건 없는 조회 0행|ALLOW:0
savepoint gm;
set local role gym_signup; select count(actor_id) as n from app.command_results \gset
rollback to savepoint gm;
\warn ROWS|:n
\warn CHECK|GM10|gym_signup|요청 문맥 없음: 01 삽입 거절|DENY:42501:new row violates row-level security policy for table "members"
savepoint gm;
set local role gym_signup; insert into app.members (auth_user_id, phone, name, birth_date, gender) values (:'U18', :'P18', '본인', '2000-01-18', 'male');
rollback to savepoint gm;
rollback;
\warn SECTION|END|postgres|끝
