-- 작업 2 객체 시험(postgres 로 실행, 마이그레이션 아님). 판정 표기는 ../lib.ps1 의 Read-Gt8Checks.
-- C: 카탈로그(확장된 전체 스냅숏)  P: 역할별 허용·거절(자동 커밋, 데이터 없음)
-- O: O1·O4(한 거래, 롤백)  S·U: 세션 판정·01·02·04 즉시 변경·X8(같은 거래, 롤백)
-- M: 회원 경로 RLS 행 경계(D1, 요청 문맥을 둔 채 내부 역할로 직접 전환, 한 거래, 롤백)
-- 커밋되는 변경은 없다. SET ROLE 을 쓰므로 실행기가 연 시험 도구 SET 창 안에서 돈다.
-- 작업 3(2026-12-17) 최소 수정: C05·C06·C07·C10·C11 을 작업 2 까지의 표 8개·함수 39개·정책 30개 이름으로 한정했고,
--   C04·C07·C10 은 작업 3 이 기존 객체(app·core 스키마, 01·02·25 열, 작업 2 함수 7개)에 gym_signup 권한을 더한 만큼 기대값을 바꿨다.
--   대응표: docs/backend/evidence/2026-12-17-journey-3.md. 작업 3 까지의 전체 스냅숏은 journey-3/j3-checks.sql 이 본다.
-- 작업 4(2026-12-17) 최소 수정: C01·C02·C12 를 작업 3 까지의 gym 역할 16개(OLDROLES)로, C04·C07·C10 의 권한 대상(grantee)을
--   그 16개와 gym 외 역할로, C10 의 함수를 작업 2 의 서명(4인자 check_actor 오버로드 제외)으로, C18 을 작업 2 회원 경로 정책 5개로 한정했다.
--   C10 은 기대값 변경 한 건: gym_signup 의 auth_phone_confirmed EXECUTE 회수(가입 코드 미사용, 06:46).
--   대응표: docs/backend/evidence/2026-12-17-journey-4.md. 작업 4 까지의 전체 스냅숏은 journey-4/j4-checks.sql 이 본다.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j2-vars.sql
\set n ''
\set OLDROLES '{gym_actor_check,gym_admin_flag_mirror,gym_deploy,gym_incomplete_cleanup,gym_member_read,gym_member_write,gym_op_release,gym_op_terms,gym_op_terms_check,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish}'

-- =====================================================================================
\warn SECTION|C|postgres|카탈로그(역할·스키마·표·열 권한·함수·정책·기본 권한)
-- =====================================================================================
\warn CHECK|C01|postgres|gym 역할 16개 속성(LOGIN·INHERIT·BYPASSRLS·SUPERUSER·CREATEROLE·CREATEDB 모두 없음)|ALLOW:gym_actor_check,gym_admin_flag_mirror,gym_deploy,gym_incomplete_cleanup,gym_member_read,gym_member_write,gym_op_release,gym_op_terms,gym_op_terms_check,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish
select string_agg(rolname, ',' order by rolname) as n from pg_roles
 where rolname like 'gym\_%' and rolname = any (:'OLDROLES'::text[])
   and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n
\warn CHECK|C02|postgres|postgres 의 gym 역할 ADMIN 구성원 수(배포 때 SET 을 스스로 켜는 근거)|ALLOW:16
select count(distinct m.roleid) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and r.rolname = any (:'OLDROLES'::text[]) and m.admin_option \gset
\warn ROWS|:n
\warn CHECK|C03|postgres|anon·authenticated·service_role 스키마 USAGE(api·private 진입점만 anon·authenticated)|ALLOW:api:true:true:false,app:false:false:false,core:false:false:false,private:true:true:false
select string_agg(s || ':' || has_schema_privilege('anon', s, 'usage') || ':' || has_schema_privilege('authenticated', s, 'usage')
                  || ':' || has_schema_privilege('service_role', s, 'usage'), ',' order by s) as n
  from unnest(array['api', 'app', 'private', 'core']) s \gset
\warn ROWS|:n
\warn CHECK|C04|postgres|스키마 USAGE·CREATE 보유 역할(PUBLIC 없음)|ALLOW:api=anon:USAGE+authenticated:USAGE+gym_release_publish:USAGE,app=gym_actor_check:USAGE+gym_member_read:USAGE+gym_member_write:USAGE+gym_phone_sync:USAGE+gym_registered_lookup:USAGE+gym_signup:USAGE+gym_terms_check:USAGE+gym_terms_publish:USAGE,core=gym_member_write:USAGE+gym_signup:USAGE,private=anon:USAGE+authenticated:USAGE+gym_actor_check:USAGE+gym_admin_flag_mirror:USAGE+gym_incomplete_cleanup:USAGE+gym_member_read:USAGE+gym_member_write:USAGE+gym_op_release:USAGE+gym_op_terms:USAGE+gym_op_terms_check:USAGE+gym_phone_sync:USAGE+gym_registered_lookup:USAGE+gym_release_publish:USAGE+gym_session_mirror:USAGE+gym_signup:USAGE+gym_terms_check:USAGE+gym_terms_publish:USAGE+postgres:USAGE
select string_agg(nspname || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee), a.privilege_type)
                    from aclexplode(nspacl) a where a.grantee <> nspowner
                     and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))), '-'), ',' order by nspname) as n
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') \gset
\warn ROWS|:n
\warn CHECK|C05|postgres|우리 표 전체 소유자·ENABLE·FORCE RLS|ALLOW:api.app_versions=gym_deploy/true/true,app.command_results=gym_deploy/true/true,app.members=gym_deploy/true/true,app.terms=gym_deploy/true/true,private.account_deletions=gym_deploy/true/true,private.accounts=postgres/true/true,private.auth_admin_flag_mirror=gym_deploy/true/true,private.auth_session_mirror=gym_deploy/true/true
select string_agg(c.oid::regclass::text || '=' || pg_get_userbyid(c.relowner) || '/' || c.relrowsecurity || '/' || c.relforcerowsecurity,
                  ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace, 'core'::regnamespace) and c.relkind in ('r', 'p', 'v', 'm')
   and c.oid::regclass::text = any (array['api.app_versions', 'app.command_results', 'app.members', 'app.terms', 'private.account_deletions', 'private.accounts', 'private.auth_admin_flag_mirror', 'private.auth_session_mirror']) \gset
\warn ROWS|:n
\warn CHECK|C06|postgres|우리 표의 표 단위 권한(소유자 제외 grantee:권한)|ALLOW:api.app_versions=-,app.command_results=gym_result_prune:DELETE,app.members=-,app.terms=-,private.account_deletions=-,private.accounts=-,private.auth_admin_flag_mirror=gym_admin_flag_mirror:DELETE+gym_session_mirror:DELETE+postgres:DELETE+postgres:INSERT+postgres:SELECT,private.auth_session_mirror=gym_session_mirror:DELETE+postgres:DELETE+postgres:INSERT+postgres:SELECT
select string_agg(c.oid::regclass::text || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee), a.privilege_type)
                    from aclexplode(c.relacl) a where a.grantee <> c.relowner), '-'), ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r'
   and c.oid::regclass::text = any (array['api.app_versions', 'app.command_results', 'app.members', 'app.terms', 'private.account_deletions', 'private.accounts', 'private.auth_admin_flag_mirror', 'private.auth_session_mirror']) \gset
\warn ROWS|:n
\warn CHECK|C07|postgres|우리 표의 열 권한(표.열=grantee:권한)|ALLOW:api.app_versions.latest_build=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,api.app_versions.minimum_build=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,api.app_versions.platform=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT,api.app_versions.store_url=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,app.command_results.actor_id=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.actor_kind=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.input_hash=gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.operation=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.request_id=gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.result_code=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.result_ref=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.members.auth_user_id=gym_actor_check:SELECT+gym_phone_sync:SELECT+gym_signup:INSERT,app.members.birth_date=gym_member_write:UPDATE+gym_signup:INSERT,app.members.gender=gym_member_write:UPDATE+gym_signup:INSERT,app.members.id=gym_actor_check:SELECT+gym_member_write:SELECT+gym_signup:INSERT,app.members.name=gym_member_write:UPDATE+gym_signup:INSERT,app.members.phone=gym_phone_sync:SELECT+gym_phone_sync:UPDATE+gym_registered_lookup:SELECT+gym_signup:INSERT,app.terms.document_url=gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.effective_at=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.id=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.is_required=gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.kind=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.version=gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,private.account_deletions.auth_user_id=gym_actor_check:SELECT,private.accounts.auth_user_id=gym_deploy:REFERENCES+gym_signup:INSERT+gym_signup:SELECT,private.auth_admin_flag_mirror.user_id=gym_actor_check:SELECT+gym_admin_flag_mirror:INSERT+gym_admin_flag_mirror:SELECT+gym_session_mirror:SELECT,private.auth_session_mirror.session_id=gym_actor_check:SELECT+gym_session_mirror:INSERT+gym_session_mirror:SELECT,private.auth_session_mirror.user_id=gym_actor_check:SELECT+gym_session_mirror:INSERT+gym_session_mirror:SELECT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee), a.privilege_type) as x
    from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
   where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r' and t.attacl is not null
     and c.oid::regclass::text = any (array['api.app_versions', 'app.command_results', 'app.members', 'app.terms', 'private.account_deletions', 'private.accounts', 'private.auth_admin_flag_mirror', 'private.auth_session_mirror'])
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
\warn CHECK|C10|postgres|함수 전체(스키마.이름=소유자/DEFINER/소유자 외 EXECUTE 대상)|ALLOW:api.get_command_result=gym_deploy/false/authenticated;api.is_registered=gym_deploy/false/anon+authenticated;api.signup_status=gym_deploy/false/authenticated;api.update_profile=gym_deploy/false/authenticated;core.update_profile=gym_deploy/false/gym_member_write;private.account_lock_key=gym_deploy/false/gym_phone_sync+gym_signup;private.auth_confirmed_phone=postgres/true/gym_signup;private.auth_has_mfa_factor=postgres/true/gym_incomplete_cleanup+gym_signup;private.auth_has_other_login=postgres/true/gym_signup;private.auth_phone_confirmed=postgres/true/-;private.auth_session_amr_within=postgres/true/gym_signup;private.check_actor=gym_actor_check/true/gym_member_read+gym_member_write+gym_signup;private.command_input_hash=gym_deploy/false/gym_member_read+gym_member_write+gym_signup;private.command_result_data=gym_deploy/false/gym_member_read+gym_member_write;private.envelope_fail=gym_deploy/false/gym_member_read+gym_member_write+gym_registered_lookup+gym_signup;private.envelope_ok=gym_deploy/false/gym_member_read+gym_member_write+gym_registered_lookup+gym_signup;private.get_command_result_from_session=gym_member_read/true/authenticated;private.is_registered=gym_registered_lookup/true/anon+authenticated;private.is_session_member=gym_actor_check/true/gym_member_read+gym_member_write+gym_signup;private.lock_account=gym_deploy/false/gym_phone_sync+gym_signup;private.lock_namespace=gym_deploy/false/gym_phone_sync+gym_signup;private.lock_request_key=gym_deploy/false/gym_member_write;private.mirror_admin_flag=gym_admin_flag_mirror/true/postgres;private.mirror_session_delete=gym_session_mirror/true/postgres;private.mirror_session_insert=gym_session_mirror/true/postgres;private.mirror_user_delete=gym_session_mirror/true/postgres;private.normalize_command_input=gym_deploy/false/gym_member_read+gym_member_write;private.publish_terms=gym_terms_publish/true/gym_op_terms;private.reconcile_auth_mirrors=postgres/false/-;private.release_version=gym_release_publish/true/gym_op_release;private.request_actor=gym_deploy/false/gym_actor_check+gym_member_read+gym_member_write+gym_signup;private.request_lock_key=gym_deploy/false/gym_member_write;private.resolve_result=gym_deploy/false/gym_member_read+gym_member_write+gym_signup;private.set_row_timestamps=gym_deploy/false/-;private.signup_status_from_session=gym_member_read/true/authenticated;private.sync_confirmed_phone=gym_phone_sync/true/postgres;private.sync_member_phone=gym_deploy/false/gym_phone_sync;private.terms_for_check=gym_terms_check/true/gym_op_terms_check;private.update_profile_from_session=gym_member_write/true/authenticated
select string_agg(f, ';' order by f collate "C") as n from (
  select p.pronamespace::regnamespace::text || '.' || p.proname || '=' || pg_get_userbyid(p.proowner) || '/' || p.prosecdef || '/' ||
         coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee))
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner
                      and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))), '-') as f
    from pg_proc p where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
     and p.pronamespace::regnamespace::text || '.' || p.proname = any (array['api.get_command_result', 'api.is_registered', 'api.signup_status', 'api.update_profile', 'core.update_profile', 'private.account_lock_key', 'private.auth_confirmed_phone', 'private.auth_has_mfa_factor', 'private.auth_has_other_login', 'private.auth_phone_confirmed', 'private.auth_session_amr_within', 'private.check_actor', 'private.command_input_hash', 'private.command_result_data', 'private.envelope_fail', 'private.envelope_ok', 'private.get_command_result_from_session', 'private.is_registered', 'private.is_session_member', 'private.lock_account', 'private.lock_namespace', 'private.lock_request_key', 'private.mirror_admin_flag', 'private.mirror_session_delete', 'private.mirror_session_insert', 'private.mirror_user_delete', 'private.normalize_command_input', 'private.publish_terms', 'private.reconcile_auth_mirrors', 'private.release_version', 'private.request_actor', 'private.request_lock_key', 'private.resolve_result', 'private.set_row_timestamps', 'private.signup_status_from_session', 'private.sync_confirmed_phone', 'private.sync_member_phone', 'private.terms_for_check', 'private.update_profile_from_session'])
     and p.oid::regprocedure::text <> 'private.check_actor(uuid,uuid,text,uuid)') s \gset
\warn ROWS|:n
\warn CHECK|C11|postgres|정책 전체(표:정책:명령:대상)|ALLOW:api.app_versions:app_versions_public_select:r:anon+authenticated,api.app_versions:app_versions_release_insert:a:gym_release_publish,api.app_versions:app_versions_release_select:r:gym_release_publish,api.app_versions:app_versions_release_update:w:gym_release_publish,app.command_results:command_results_actor_check_select:r:gym_actor_check,app.command_results:command_results_member_read_select:r:gym_member_read,app.command_results:command_results_member_write_insert:a:gym_member_write,app.command_results:command_results_member_write_select:r:gym_member_write,app.members:members_actor_check_select:r:gym_actor_check,app.members:members_member_write_select:r:gym_member_write,app.members:members_member_write_update:w:gym_member_write,app.members:members_phone_sync_select:r:gym_phone_sync,app.members:members_phone_sync_update:w:gym_phone_sync,app.members:members_registered_lookup_select:r:gym_registered_lookup,app.terms:terms_check_select:r:gym_terms_check,app.terms:terms_publish_insert:a:gym_terms_publish,app.terms:terms_publish_select:r:gym_terms_publish,private.account_deletions:account_deletions_actor_check_select:r:gym_actor_check,private.accounts:accounts_signup_insert:a:gym_signup,private.accounts:accounts_signup_select:r:gym_signup,private.auth_admin_flag_mirror:admin_flag_actor_check_select:r:gym_actor_check,private.auth_admin_flag_mirror:admin_flag_session_cleanup_delete:d:gym_session_mirror,private.auth_admin_flag_mirror:admin_flag_session_cleanup_select:r:gym_session_mirror,private.auth_admin_flag_mirror:admin_flag_writer_delete:d:gym_admin_flag_mirror,private.auth_admin_flag_mirror:admin_flag_writer_insert:a:gym_admin_flag_mirror,private.auth_admin_flag_mirror:admin_flag_writer_select:r:gym_admin_flag_mirror,private.auth_session_mirror:session_mirror_actor_check_select:r:gym_actor_check,private.auth_session_mirror:session_mirror_writer_delete:d:gym_session_mirror,private.auth_session_mirror:session_mirror_writer_insert:a:gym_session_mirror,private.auth_session_mirror:session_mirror_writer_select:r:gym_session_mirror
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
         (select string_agg(pg_get_userbyid(r), '+' order by 1) from unnest(p.polroles) r), ',' order by c.relnamespace::regnamespace::text collate "C", c.relname, p.polname) as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polname = any (array['app_versions_public_select', 'app_versions_release_insert', 'app_versions_release_select', 'app_versions_release_update', 'command_results_actor_check_select', 'command_results_member_read_select', 'command_results_member_write_insert', 'command_results_member_write_select', 'members_actor_check_select', 'members_member_write_select', 'members_member_write_update', 'members_phone_sync_select', 'members_phone_sync_update', 'members_registered_lookup_select', 'terms_check_select', 'terms_publish_insert', 'terms_publish_select', 'account_deletions_actor_check_select', 'accounts_signup_insert', 'accounts_signup_select', 'admin_flag_actor_check_select', 'admin_flag_session_cleanup_delete', 'admin_flag_session_cleanup_select', 'admin_flag_writer_delete', 'admin_flag_writer_insert', 'admin_flag_writer_select', 'session_mirror_actor_check_select', 'session_mirror_writer_delete', 'session_mirror_writer_insert', 'session_mirror_writer_select']) \gset
\warn ROWS|:n
\warn CHECK|C12|postgres|전역 PUBLIC EXECUTE 회수 기본값을 가진 gym 역할 수(함수 만드는 역할 13개)|ALLOW:13
select count(*) as n from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) like 'gym\_%' and pg_get_userbyid(d.defaclrole) = any (:'OLDROLES'::text[])
   and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
   and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0) \gset
\warn ROWS|:n
\warn CHECK|C13|postgres|새 표 제약 이름|ALLOW:api.app_versions:app_versions_build_check:c,api.app_versions:app_versions_pkey:p,api.app_versions:app_versions_platform_check:c,api.app_versions:app_versions_store_url_not_blank:c,app.command_results:command_results_actor_kind_check:c,app.command_results:command_results_input_hash_len:c,app.command_results:command_results_operation_not_blank:c,app.command_results:command_results_pkey:p,app.command_results:command_results_result_code_not_blank:c,app.terms:terms_document_url_not_blank:c,app.terms:terms_is_required_check:c,app.terms:terms_kind_check:c,app.terms:terms_kind_effective_at_key:u,app.terms:terms_kind_version_key:u,app.terms:terms_pkey:p,app.terms:terms_version_not_blank:c,private.account_deletions:account_deletions_attempts_check:c,private.account_deletions:account_deletions_pkey:p,private.account_deletions:account_deletions_reason_check:c
select string_agg(conrelid::regclass::text || ':' || conname || ':' || contype::text, ',' order by conrelid::regclass::text collate "C", conname) as n
  from pg_constraint where conrelid in ('app.terms'::regclass, 'app.command_results'::regclass, 'private.account_deletions'::regclass, 'api.app_versions'::regclass) \gset
\warn ROWS|:n
\warn CHECK|C14|postgres|새 표 트리거(공통 시각, 변경형만)|ALLOW:api.app_versions.app_versions_set_row_timestamps,app.command_results.command_results_set_row_timestamps,private.account_deletions.account_deletions_set_row_timestamps
select string_agg(tgrelid::regclass::text || '.' || tgname, ',' order by tgrelid::regclass::text || '.' || tgname collate "C") as n from pg_trigger
 where not tgisinternal and tgrelid in ('app.terms'::regclass, 'app.command_results'::regclass, 'private.account_deletions'::regclass, 'api.app_versions'::regclass) \gset
\warn ROWS|:n
\warn CHECK|C15|gym_phone_sync|25 요청 키 이름 공간: lock_namespace('request_key') 가 request_lock 의 고정값 72002 와 같음|ALLOW:72002
set role gym_phone_sync; select private.lock_namespace('request_key') as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|C16|gym_member_write|요청 키 잠금 키 함수와 실행기 보유 스크립트의 같은 식(SHA-256 앞 32비트)|ALLOW:true
set role gym_member_write;
select (private.request_lock_key('member', :'N1', 'update_profile', :'RL')
        = ('x' || left(encode(sha256(convert_to('member|' || :'N1' || '|update_profile|' || :'RL', 'UTF8')), 'hex'), 8))::bit(32)::integer)::text as n \gset
reset role;
\warn ROWS|:n
-- D1(수정 마이그레이션 20261217072838): 회원 경로 정책에 무조건 참이 없어야 한다(06-security.md:109)
\warn CHECK|C17|postgres|회원 경로 역할(gym_member_read·gym_member_write·PUBLIC)에 붙은 SELECT·UPDATE 정책 중 USING 또는 실효 WITH CHECK 가 true·없음인 수|ALLOW:0
select count(*) as n from pg_policy p
 where p.polroles && array['gym_member_read'::regrole::oid, 'gym_member_write'::regrole::oid, 0::oid]
   and p.polcmd in ('r', 'w', '*')
   and (coalesce(pg_get_expr(p.polqual, p.polrelid), 'true') = 'true'
        or (p.polcmd in ('w', '*')
            and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid), 'true') = 'true')) \gset
\warn ROWS|:n
\warn CHECK|C18|postgres|회원 경로 정책 조건(표:정책:명령:USING:WITH CHECK, 작은따옴표는 큰따옴표로 표기). 01·25 는 현재 세션 N 의 행만(06:114·118·126·184)|ALLOW:app.command_results:command_results_member_read_select:r:((actor_kind = "member"::text) AND private.is_session_member(actor_id)):-;app.command_results:command_results_member_write_insert:a:-:(actor_kind = "member"::text);app.command_results:command_results_member_write_select:r:((actor_kind = "member"::text) AND private.is_session_member(actor_id)):-;app.members:members_member_write_select:r:private.is_session_member(id):-;app.members:members_member_write_update:w:private.is_session_member(id):private.is_session_member(id)
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
                  translate(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), '''', '"'),
                  ';' order by c.relnamespace::regnamespace::text collate "C", c.relname, p.polname) as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polroles && array['gym_member_read'::regrole::oid, 'gym_member_write'::regrole::oid, 0::oid]
   and p.polname = any (array['command_results_member_read_select', 'command_results_member_write_insert',
                              'command_results_member_write_select', 'members_member_write_select', 'members_member_write_update']) \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|P|역할별|허용·거절(자동 커밋 문장, 시험 데이터 없음)
-- =====================================================================================
\warn CHECK|P01|anon|31 직접 SELECT(private USAGE 가 생긴 뒤에도 표 권한 없음)|DENY:42501:permission denied for table accounts
set role anon; select count(*) from private.accounts; reset role;
\warn CHECK|P02|authenticated|29 세션 미러 SELECT|DENY:42501:permission denied for table auth_session_mirror
set role authenticated; select count(*) from private.auth_session_mirror; reset role;
\warn CHECK|P03|authenticated|30 관리 표시 미러 SELECT|DENY:42501:permission denied for table auth_admin_flag_mirror
set role authenticated; select count(*) from private.auth_admin_flag_mirror; reset role;
\warn CHECK|P04|anon|27 SELECT|DENY:42501:permission denied for table account_deletions
set role anon; select count(*) from private.account_deletions; reset role;
\warn CHECK|P05|authenticated|auth 읽기 래퍼 직접 호출|DENY:42501:permission denied for function auth_phone_confirmed
set role authenticated; select private.auth_phone_confirmed(:'U1'); reset role;
\warn CHECK|P06|anon|02 terms 직접 SELECT(공개 DB 조회 없음)|DENY:42501:permission denied for schema app
set role anon; select count(*) from app.terms; reset role;
\warn CHECK|P07|authenticated|25 직접 SELECT|DENY:42501:permission denied for schema app
set role authenticated; select count(*) from app.command_results; reset role;
\warn CHECK|P08|anon|28 공개 외 열(created_at) SELECT|DENY:42501:permission denied for table app_versions
set role anon; select created_at from api.app_versions; reset role;
\warn CHECK|P09|anon|28 직접 INSERT|DENY:42501:permission denied for table app_versions
set role anon; insert into api.app_versions (platform, minimum_build, latest_build, store_url) values ('ios', 0, 0, 'x'); reset role;
\warn CHECK|P10|authenticated|28 직접 UPDATE|DENY:42501:permission denied for table app_versions
set role authenticated; update api.app_versions set latest_build = 0 where false; reset role;
\warn CHECK|P11|anon|28 네 열 SELECT(공개)|ALLOW
set role anon; select platform, minimum_build, latest_build, store_url from api.app_versions; reset role;
\warn CHECK|P12|service_role|28 SELECT(서비스 키로도 노출 경로 없음)|DENY:42501:permission denied for schema api
set role service_role; select platform from api.app_versions; reset role;
\warn CHECK|P13|authenticated|O1 publish_terms 직접 호출|DENY:42501:permission denied for function publish_terms
set role authenticated; select private.publish_terms(gen_random_uuid(), 'service', 'x', 'x', now(), true); reset role;
\warn CHECK|P14|anon|O4 release_version 직접 호출|DENY:42501:permission denied for function release_version
set role anon; select private.release_version('ios', 0, 0, 'x'); reset role;
\warn CHECK|P15|authenticated|check_actor 직접 호출(임의 U·S 판정 금지)|DENY:42501:permission denied for function check_actor
set role authenticated; select * from private.check_actor(:'U1', :'S1', 'auth'); reset role;
\warn CHECK|P16|anon|signup_status(인증 전용)|DENY:42501:permission denied for function signup_status
set role anon; select api.signup_status(); reset role;
\warn CHECK|P17|anon|update_profile(인증 전용)|DENY:42501:permission denied for function update_profile
set role anon; select api.update_profile('x', '2000-01-01', 'male', gen_random_uuid()); reset role;
\warn CHECK|P18|anon|get_command_result(인증 전용)|DENY:42501:permission denied for function get_command_result
set role anon; select api.get_command_result('update_profile', gen_random_uuid(), null, '{}'); reset role;
\warn CHECK|P19|authenticated|core 업무 함수 직접 호출|DENY:42501:permission denied for schema core
set role authenticated; select core.update_profile(:'N1', 'x', '2000-01-01', 'male'); reset role;
\warn CHECK|P20|gym_op_terms|다른 운영 함수(release_version) 호출|DENY:42501:permission denied for function release_version
set role gym_op_terms; select private.release_version('ios', 0, 0, 'x'); reset role;
\warn CHECK|P21|gym_op_release|다른 운영 함수(publish_terms) 호출|DENY:42501:permission denied for function publish_terms
set role gym_op_release; select private.publish_terms(gen_random_uuid(), 'service', 'x', 'x', now(), true); reset role;
\warn CHECK|P22|gym_op_terms|02 직접 INSERT(정의자만 씀)|DENY:42501:permission denied for schema app
set role gym_op_terms; insert into app.terms (kind, version, document_url, effective_at, is_required) values ('service', 'x', 'x', now(), true); reset role;
\warn CHECK|P23|gym_op_terms_check|약관 대조 외 함수(publish_terms) 호출|DENY:42501:permission denied for function publish_terms
set role gym_op_terms_check; select private.publish_terms(gen_random_uuid(), 'service', 'x', 'x', now(), true); reset role;
\warn CHECK|P24|gym_terms_publish|02 UPDATE(추가형: 수정 경로 없음)|DENY:42501:permission denied for table terms
set role gym_terms_publish; update app.terms set version = 'x' where false; reset role;
\warn CHECK|P25|gym_terms_publish|02 DELETE(삭제 경로 없음)|DENY:42501:permission denied for table terms
set role gym_terms_publish; delete from app.terms where false; reset role;
\warn CHECK|P26|gym_terms_check|02 is_required 열 SELECT(대조 열 외)|DENY:42501:permission denied for table terms
set role gym_terms_check; select is_required from app.terms; reset role;
\warn CHECK|P27|gym_member_write|01 phone UPDATE(프로필 세 열 외)|DENY:42501:permission denied for table members
set role gym_member_write; update app.members set phone = '821000000000' where false; reset role;
\warn CHECK|P28|gym_member_write|01 push_enabled SELECT|DENY:42501:permission denied for table members
set role gym_member_write; select push_enabled from app.members; reset role;
\warn CHECK|P29|gym_registered_lookup|01 name SELECT(번호 외)|DENY:42501:permission denied for table members
set role gym_registered_lookup; select name from app.members; reset role;
\warn CHECK|P30|gym_actor_check|01 phone SELECT(판정 열 외)|DENY:42501:permission denied for table members
set role gym_actor_check; select phone from app.members; reset role;
\warn CHECK|P31|gym_member_read|25 직접 INSERT(조회 전용)|DENY:42501:permission denied for table command_results
set role gym_member_read; insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code) values ('member', gen_random_uuid(), 'x', gen_random_uuid(), sha256('x'), 'OK'); reset role;
\warn CHECK|P32|gym_member_write|25 UPDATE·DELETE 경로 없음(UPDATE)|DENY:42501:permission denied for table command_results
set role gym_member_write; update app.command_results set result_code = 'x' where false; reset role;
\warn CHECK|P33|gym_member_write|27 SELECT(검사 정의자 외)|DENY:42501:permission denied for table account_deletions
set role gym_member_write; select auth_user_id from private.account_deletions; reset role;
\warn CHECK|P34|catalog|런타임 역할이 gym 역할로 전환·상속 가능(MEMBER) 여부|ALLOW:anon:false,authenticated:false,authenticator:false,service_role:false
select string_agg(r || ':' || m, ',' order by r) as n from (
  select r, bool_or(pg_has_role(r, g, 'MEMBER'))::text as m
    from unnest(array['anon', 'authenticated', 'authenticator', 'service_role']) r
   cross join (select rolname g from pg_roles where rolname like 'gym\_%') x group by r) y \gset
\warn ROWS|:n
\warn CHECK|P35|authenticated|JWT 없는 signup_status(인증 정보 없음)|ALLOW:ERR:SESSION_INVALID:false
set role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|P36|anon|01 is_registered 형식 오류(해외 번호)|ALLOW:ERR:INVALID_INPUT:false
set role anon; select :E as n from (select api.is_registered('+15550001111') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|P37|anon|01 is_registered NULL|ALLOW:ERR:INVALID_INPUT:false
set role anon; select :E as n from (select api.is_registered(null) j) x \gset
reset role;
\warn ROWS|:n
-- O2(수정 마이그레이션): 개인 변경 정의자의 01 SELECT 는 id 만(06-security.md:46 "실제 사용하는 열만")
\warn CHECK|P38|gym_member_write|01 name SELECT(프로필 열은 UPDATE 만, 읽지 않음)|DENY:42501:permission denied for table members
set role gym_member_write; select name from app.members; reset role;
\warn CHECK|P39|gym_member_write|01 auth_user_id SELECT(판정은 check_actor 소유자만)|DENY:42501:permission denied for table members
set role gym_member_write; select auth_user_id from app.members; reset role;
\warn CHECK|P40|authenticated|정책용 함수 is_session_member 직접 호출(임의 N 판정 금지)|DENY:42501:permission denied for function is_session_member
set role authenticated; select private.is_session_member(:'N1'); reset role;

-- =====================================================================================
\warn SECTION|O|운영 실행 역할|O1 publish_terms·O4 release_version·약관 대조(한 거래, 끝에 롤백)
-- =====================================================================================
begin;
\set T1 '00000000-0000-4000-8000-000000294001'
\set T2 '00000000-0000-4000-8000-000000294002'
\set TU 'http://127.0.0.1:8790/terms/service/00000000-0000-4000-8000-000000294001.html'
\warn CHECK|O01|gym_op_terms|publish_terms 새 버전(미래 시각 허용)|ALLOW:00000000-0000-4000-8000-000000294001
set local role gym_op_terms;
select private.publish_terms(:'T1', 'service', 'gtj2-o01', :'TU', '2090-01-01T00:00:00Z', true) as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|O02|gym_op_terms|같은 id·같은 값 재호출은 그대로 id|ALLOW:00000000-0000-4000-8000-000000294001
set local role gym_op_terms;
select private.publish_terms(:'T1', 'service', 'gtj2-o01', :'TU', '2090-01-01T00:00:00Z', true) as n \gset
reset role;
\warn ROWS|:n
savepoint sp;
\warn CHECK|O03|gym_op_terms|같은 id 다른 버전|DENY:GT409:STATE_CHANGED
set local role gym_op_terms; select private.publish_terms(:'T1', 'service', 'gtj2-o03', :'TU', '2090-01-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O04|gym_op_terms|다른 id 같은 종류·버전|DENY:GT409:STATE_CHANGED
set local role gym_op_terms; select private.publish_terms(:'T2', 'service', 'gtj2-o01', 'http://127.0.0.1:8790/terms/service/00000000-0000-4000-8000-000000294002.html', '2090-02-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O05|gym_op_terms|다른 id 같은 종류·적용 시각|DENY:GT409:STATE_CHANGED
set local role gym_op_terms; select private.publish_terms(:'T2', 'service', 'gtj2-o05', 'http://127.0.0.1:8790/terms/service/00000000-0000-4000-8000-000000294002.html', '2090-01-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O06|gym_op_terms|is_required=false|DENY:GT400:INVALID_INPUT
set local role gym_op_terms; select private.publish_terms(:'T2', 'privacy', 'gtj2-o06', 'http://127.0.0.1:8790/terms/privacy/00000000-0000-4000-8000-000000294002.html', '2090-01-01T00:00:00Z', false);
rollback to savepoint sp;
\warn CHECK|O07|gym_op_terms|is_required=NULL|DENY:GT400:INVALID_INPUT
set local role gym_op_terms; select private.publish_terms(:'T2', 'privacy', 'gtj2-o07', 'http://127.0.0.1:8790/terms/privacy/00000000-0000-4000-8000-000000294002.html', '2090-01-01T00:00:00Z', null);
rollback to savepoint sp;
\warn CHECK|O08|gym_op_terms|알 수 없는 종류|DENY:GT400:INVALID_INPUT
set local role gym_op_terms; select private.publish_terms(:'T2', 'marketing', 'gtj2-o08', 'http://127.0.0.1:8790/terms/marketing/00000000-0000-4000-8000-000000294002.html', '2090-01-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O09|gym_op_terms|원문 주소가 /terms/{kind}/{id}.html 이 아님|DENY:GT400:INVALID_INPUT
set local role gym_op_terms; select private.publish_terms(:'T2', 'privacy', 'gtj2-o09', 'https://example.org/terms/v1', '2090-01-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O10|gym_op_terms|원문 주소의 id 가 다른 항목|DENY:GT400:INVALID_INPUT
set local role gym_op_terms; select private.publish_terms(:'T2', 'service', 'gtj2-o10', :'TU', '2090-03-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O11|gym_op_terms|버전 공백|DENY:GT400:INVALID_INPUT
set local role gym_op_terms; select private.publish_terms(:'T2', 'privacy', '  ', 'http://127.0.0.1:8790/terms/privacy/00000000-0000-4000-8000-000000294002.html', '2090-01-01T00:00:00Z', true);
rollback to savepoint sp;
\warn CHECK|O12|gym_op_terms_check|terms_for_check 가 새 행의 대조 열을 돌려줌|ALLOW:service|gtj2-o01|2090-01-01 00:00:00+00
set local role gym_op_terms_check;
select kind || '|' || version || '|' || (effective_at at time zone 'UTC')::text || '+00' as n from private.terms_for_check() where id = :'T1' \gset
reset role;
\warn ROWS|:n
\warn CHECK|O13|gym_op_release|release_version 갱신(최소 20, 최신 25)|ALLOW:ios
set local role gym_op_release; select private.release_version('ios', 20, 25, 'https://example.invalid/store/ios') as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|O14|anon|갱신 뒤 공개 네 열|ALLOW:ios|20|25|https://example.invalid/store/ios
set local role anon; select platform || '|' || minimum_build || '|' || latest_build || '|' || store_url as n from api.app_versions where platform = 'ios' \gset
reset role;
\warn ROWS|:n
\warn CHECK|O15|gym_op_release|같은 값 재호출은 그대로|ALLOW:ios
set local role gym_op_release; select private.release_version('ios', 20, 25, 'https://example.invalid/store/ios') as n \gset
reset role;
\warn ROWS|:n
savepoint sp;
\warn CHECK|O16|gym_op_release|최신 빌드 역행|DENY:GT409:STATE_CHANGED
set local role gym_op_release; select private.release_version('ios', 20, 24, 'https://example.invalid/store/ios');
rollback to savepoint sp;
\warn CHECK|O17|gym_op_release|최소 > 최신|DENY:GT400:INVALID_INPUT
set local role gym_op_release; select private.release_version('ios', 30, 26, 'https://example.invalid/store/ios');
rollback to savepoint sp;
\warn CHECK|O18|gym_op_release|최소 음수|DENY:GT400:INVALID_INPUT
set local role gym_op_release; select private.release_version('android', -1, 26, 'https://example.invalid/store/android');
rollback to savepoint sp;
\warn CHECK|O19|gym_op_release|알 수 없는 플랫폼|DENY:GT400:INVALID_INPUT
set local role gym_op_release; select private.release_version('web', 1, 2, 'https://example.invalid/store/web');
rollback to savepoint sp;
\warn CHECK|O20|gym_op_release|스토어 주소 공백|DENY:GT400:INVALID_INPUT
set local role gym_op_release; select private.release_version('android', 1, 2, ' ');
rollback to savepoint sp;
\warn CHECK|O21|gym_op_release|최소만 낮춤(최신 유지)은 허용|ALLOW:ios|5|25
set local role gym_op_release; select private.release_version('ios', 5, 25, 'https://example.invalid/store/ios');
reset role;
set local role anon; select platform || '|' || minimum_build || '|' || latest_build as n from api.app_versions where platform = 'ios' \gset
reset role;
\warn ROWS|:n
rollback;

-- =====================================================================================
\warn SECTION|S|authenticated|세션 판정·01·02(시험 계정, 한 거래, 끝에 롤백)
-- =====================================================================================
begin;
\ir j2-setup.sql
\warn CHECK|S01|authenticated|회원 U1·S1 signup_status|ALLOW:OK:{"registered": true}
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S02|authenticated|미완료 U3 signup_status|ALLOW:OK:{"registered": false}
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U3', 'session_id', :'S3')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S03|authenticated|관리 표시만 있는 U4 signup_status(관리자 전용 거절)|ALLOW:ERR:ACCESS_DENIED:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U4', 'session_id', :'S4')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S04|authenticated|U1 에 다른 계정의 세션 S2 조합|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S2')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S05|authenticated|없는 세션 S9|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S9')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S06|authenticated|27 삭제 대기 계정 U5(세션이 남아도 차단)|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U5', 'session_id', :'S5')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S07|authenticated|25 remove_device 성공 표식이 있는 S6(세션 행이 남아도 차단)|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U6', 'session_id', :'S6')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S08|authenticated|같은 U6 의 다른 세션 S6B 는 유지|ALLOW:OK:{"registered": true}
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U6', 'session_id', :'S6B')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S09|authenticated|익명 사용자 토큰(is_anonymous true)|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1', 'is_anonymous', true)::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S10|authenticated|role 이 anon 인 토큰 문맥|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'anon', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S11|authenticated|sub 형식 오류|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', 'not-a-uuid', 'session_id', :'S1')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S12|anon|is_registered 가입 완료 번호(8210 형식)|ALLOW:OK:{"registered": true}
set local role anon; select :E as n from (select api.is_registered(:'P1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S13|anon|is_registered 가입 완료 번호(010 형식 → 8210 정규화)|ALLOW:OK:{"registered": true}
set local role anon; select :E as n from (select api.is_registered('010' || substr(:'P1', 5)) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S14|anon|is_registered 미완료 계정 번호는 false(01 없음)|ALLOW:OK:{"registered": false}
set local role anon; select :E as n from (select api.is_registered('821000002903') j) x \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|U|authenticated|04 즉시 변경(R·정규화·키 잠금·25 단일 거래)과 X8 본인 조회(같은 거래)
-- =====================================================================================
\warn CHECK|U01|authenticated|미완료 U3 update_profile|ALLOW:ERR:SIGNUP_INCOMPLETE:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U3', 'session_id', :'S3')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'female', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U02|authenticated|관리자 전용 U4 update_profile|ALLOW:ERR:ACCESS_DENIED:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U4', 'session_id', :'S4')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'female', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U03|postgres|거절된 두 호출의 25 행 수(N 생성 전·무권한 결과 미기록)|ALLOW:0
select count(*) as n from app.command_results where request_id = :'R1' \gset
\warn ROWS|:n
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
\warn CHECK|U04|authenticated|U1 R1 update_profile(앞뒤 공백 이름)|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292001"}
set local role authenticated; select :E as n from (select api.update_profile('  하늘  ', '2000-05-06', 'female', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U05|postgres|01 갱신 값(이름 앞뒤 공백 정규화)과 25 행 수|ALLOW:하늘|2000-05-06|female|1
select m.name || '|' || m.birth_date || '|' || m.gender || '|' || (select count(*) from app.command_results r where r.request_id = :'R1') as n
  from app.members m where m.id = :'N1' \gset
\warn ROWS|:n
select updated_at::text as u05_updated from app.members where id = :'N1' \gset
\warn CHECK|U06|authenticated|같은 R1·같은 정규화 입력(공백 없는 이름) 재호출은 저장 결과|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292001"}
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'female', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U07|postgres|재호출 뒤 효과 한 번(01 updated_at 불변, 25 한 행)|ALLOW:true|1
select ((select updated_at::text from app.members where id = :'N1') = :'u05_updated')::text || '|' ||
       (select count(*) from app.command_results where request_id = :'R1') as n \gset
\warn ROWS|:n
\warn CHECK|U08|authenticated|같은 R1·다른 입력은 REQUEST_CONFLICT|ALLOW:ERR:REQUEST_CONFLICT:false
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-07', 'female', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U09|postgres|충돌 뒤 01 불변·25 한 행|ALLOW:2000-05-06|1
select (select birth_date::text from app.members where id = :'N1') || '|' || (select count(*) from app.command_results where request_id = :'R1') as n \gset
\warn ROWS|:n
\warn CHECK|U10|authenticated|응답 유실 뒤 X8(같은 원 입력)은 DONE·N|ALLOW:OK:{"state": "DONE", "result": {"member_id": "00000000-0000-4000-8000-000000292001"}}
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"  하늘  ","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U11|authenticated|X8 다른 입력은 REQUEST_CONFLICT|ALLOW:ERR:REQUEST_CONFLICT:false
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"male"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U12|authenticated|X8 미기록 R(UNKNOWN)|ALLOW:OK:{"state": "UNKNOWN"}
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R8', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U13|authenticated|X8 전역 동작에 C 지정|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', :'N2', '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U14|authenticated|X8 알 수 없는 동작|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.get_command_result('book_class', :'R1', null, '{}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U15|authenticated|X8 입력에 허용 외 키(request_id)|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female","request_id":"x"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U16|authenticated|X8 입력 키 누락|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U17|authenticated|같은 U1 의 다른 세션 S1B 의 X8 도 DONE|ALLOW:OK:{"state": "DONE", "result": {"member_id": "00000000-0000-4000-8000-000000292001"}}
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1B')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U18|authenticated|다른 회원 U2 가 U1 의 R1 을 X8(타인 결과 비노출)|ALLOW:OK:{"state": "UNKNOWN"}
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U2', 'session_id', :'S2')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U19|authenticated|다른 회원 U2 가 같은 R1 으로 자기 변경(키에 주체 포함, 별도 결과)|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292002"}
set local role authenticated; select :E as n from (select api.update_profile('바다', '2001-01-01', 'male', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U20|authenticated|미완료 U3 의 X8|ALLOW:ERR:SIGNUP_INCOMPLETE:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U3', 'session_id', :'S3')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U21|authenticated|관리자 전용 U4 의 X8|ALLOW:ERR:ACCESS_DENIED:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U4', 'session_id', :'S4')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U22|authenticated|차단 세션 S6(remove_device 표식)의 X8|ALLOW:ERR:SESSION_INVALID:false
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U6', 'session_id', :'S6')::text, true) \g /dev/null
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
\warn CHECK|U23|authenticated|공백 이름|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.update_profile('   ', '2000-05-06', 'female', :'R2') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U24|authenticated|허용 외 성별|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'other', :'R2') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U25|authenticated|R 누락(NULL)|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'female', null) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U26|authenticated|생일 NULL|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.update_profile('하늘', null, 'female', :'R2') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U27|postgres|입력 거절 뒤 R2 의 25 행 수(결과 미기록)와 X8 은 UNKNOWN|ALLOW:0
select count(*) as n from app.command_results where request_id = :'R2' \gset
\warn ROWS|:n
-- 나이: 서버 한국 날짜 D 기준 만 14세 당일 허용, 하루 전 거절(07 3절 Profile)
select to_char(((clock_timestamp() at time zone 'Asia/Seoul')::date - interval '14 years')::date, 'YYYY-MM-DD') as b14,
       to_char(((clock_timestamp() at time zone 'Asia/Seoul')::date - interval '14 years' + interval '1 day')::date, 'YYYY-MM-DD') as b13 \gset
\warn CHECK|U28|authenticated|만 14세 당일(생일 = D − 14년)|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292001"}
set local role authenticated; select :E as n from (select api.update_profile('하늘', :'b14', 'female', :'R3') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U29|authenticated|만 14세 전날(생일 = D − 14년 + 1일)|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.update_profile('하늘', :'b13', 'female', :'R4') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U30|postgres|만 14세 전날 거절 뒤 01 생일은 당일 값 그대로|ALLOW:true
select ((select birth_date from app.members where id = :'N1') = :'b14'::date)::text as n \gset
\warn ROWS|:n
-- 롤백 주입 1: 25 삽입 실패(배포 역할이 이 거래 안에서만 실패 트리거를 둔다) → 업무 효과와 결과 0건
savepoint inj;
set local role gym_deploy;
create function private.gtj2_fail_insert() returns trigger language plpgsql set search_path = '' as $f$
begin raise exception 'gtj2 주입 실패' using errcode = 'GTX01'; end $f$;
create trigger gtj2_fail_insert before insert on app.command_results for each row execute function private.gtj2_fail_insert();
reset role;
savepoint call;
\warn CHECK|U31|authenticated|25 삽입 실패 주입 중 update_profile(R5)|DENY:GTX01:gtj2
set local role authenticated; select api.update_profile('파랑', '1999-09-09', 'male', :'R5');
rollback to savepoint call;
\warn CHECK|U32|postgres|실패 뒤 01 불변(이름·생일)과 R5 의 25 행 수|ALLOW:하늘|0
select (select name from app.members where id = :'N1') || '|' || (select count(*) from app.command_results where request_id = :'R5') as n \gset
\warn ROWS|:n
rollback to savepoint inj;
-- 롤백 주입 2: 호출 거래 자체가 롤백(응답 전 연결 단절 등) → 효과와 결과 0건, X8 은 UNKNOWN
savepoint call2;
set local role authenticated; select api.update_profile('초록', '1998-08-08', 'male', :'R6') \g /dev/null
reset role;
rollback to savepoint call2;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
\warn CHECK|U33|postgres|호출 거래 롤백 뒤 01 이름과 R6 의 25 행 수|ALLOW:하늘|0
select (select name from app.members where id = :'N1') || '|' || (select count(*) from app.command_results where request_id = :'R6') as n \gset
\warn ROWS|:n
\warn CHECK|U34|authenticated|롤백된 R6 의 X8 은 미기록 UNKNOWN|ALLOW:OK:{"state": "UNKNOWN"}
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R6', null, '{"name":"초록","birth_date":"1998-08-08","gender":"male"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U35|authenticated|UNKNOWN 뒤 같은 R6·같은 입력 재전송(회원 복구 허용)은 한 번 반영|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292001"}
set local role authenticated; select :E as n from (select api.update_profile('초록', '1998-08-08', 'male', :'R6') j) x \gset
reset role;
\warn ROWS|:n
-- 세션 종료 뒤: Auth 세션 삭제 → 미러 트리거가 지움 → 같은 JWT 의 X8·변경 차단
delete from auth.sessions where id = :'S1';
\warn CHECK|U36|authenticated|세션 S1 삭제 뒤 같은 토큰 문맥의 X8|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.get_command_result('update_profile', :'R1', null, '{"name":"하늘","birth_date":"2000-05-06","gender":"female"}') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U37|authenticated|세션 S1 삭제 뒤 update_profile(R7)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'female', :'R7') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|U38|postgres|25 에 member 외 주체·관리자 결과 없음(이번 작업은 회원 즉시 변경만)|ALLOW:0
select count(*) as n from app.command_results where actor_kind <> 'member' \gset
\warn ROWS|:n
rollback;

-- =====================================================================================
\warn SECTION|M|gym_member_read·gym_member_write|회원 경로 RLS 행 경계(D1: 01·25 는 현재 세션 N 의 행만, 한 거래, 끝에 롤백)
-- =====================================================================================
-- 요청 문맥(request.jwt.claims)을 둔 채 내부 역할로 직접 전환해, 함수의 명시 조건 없이 정책만으로 보이는·바뀌는 행을 센다.
-- 회원 A = U1(N1, 세션 S1·S1B), 회원 B = U2(N2, S2). 25 행은 실제 경로(04 update_profile)로 만든다.
begin;
\ir j2-setup.sql
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U2', 'session_id', :'S2')::text, true) \g /dev/null
\warn CHECK|M01|authenticated|준비: 회원 B update_profile(R1)|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292002"}
set local role authenticated; select :E as n from (select api.update_profile('바다', '2001-01-01', 'male', :'R1') j) x \gset
reset role;
\warn ROWS|:n
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1')::text, true) \g /dev/null
\warn CHECK|M02|authenticated|준비: 회원 A update_profile(R1, 정책 변경 뒤에도 즉시 변경 성공)|ALLOW:OK:{"member_id": "00000000-0000-4000-8000-000000292001"}
set local role authenticated; select :E as n from (select api.update_profile('하늘', '2000-05-06', 'female', :'R1') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|M03|postgres|준비 확인: R1 의 25 행 주체(A·B 각 1)|ALLOW:00000000-0000-4000-8000-000000292001,00000000-0000-4000-8000-000000292002
select string_agg(actor_id::text, ',' order by actor_id) as n from app.command_results where request_id = :'R1' \gset
\warn ROWS|:n
-- A 문맥(U1·S1)
\warn CHECK|M04|gym_member_read|A 문맥: 25 의 B 행(actor_id=N2) 직접 SELECT|ALLOW:0
set local role gym_member_read; select count(*) as n from app.command_results where actor_id = :'N2' \gset
reset role;
\warn ROWS|:n
\warn CHECK|M05|gym_member_read|A 문맥: 25 의 다른 회원 표식(N6 remove_device) 직접 SELECT|ALLOW:0
set local role gym_member_read; select count(*) as n from app.command_results where actor_id = :'N6' \gset
reset role;
\warn ROWS|:n
\warn CHECK|M06|gym_member_read|A 문맥: 25 전체 SELECT(조건 없음)는 A 자신의 행만(주체:행 수)|ALLOW:00000000-0000-4000-8000-000000292001:1
set local role gym_member_read; select string_agg(actor_id::text || ':' || c, ',' order by actor_id) as n from (select actor_id, count(*) c from app.command_results group by actor_id) s \gset
reset role;
\warn ROWS|:n
\warn CHECK|M07|gym_member_write|A 문맥: 25 의 B 행 직접 SELECT|ALLOW:0
set local role gym_member_write; select count(*) as n from app.command_results where actor_id = :'N2' \gset
reset role;
\warn ROWS|:n
\warn CHECK|M08|gym_member_write|A 문맥: 25 전체 SELECT(조건 없음)는 A 자신의 행만(주체:행 수)|ALLOW:00000000-0000-4000-8000-000000292001:1
set local role gym_member_write; select string_agg(actor_id::text || ':' || c, ',' order by actor_id) as n from (select actor_id, count(*) c from app.command_results group by actor_id) s \gset
reset role;
\warn ROWS|:n
\warn CHECK|M09|gym_member_write|A 문맥: 01 의 B 행(id=N2) 직접 SELECT|ALLOW:0
set local role gym_member_write; select count(*) as n from app.members where id = :'N2' \gset
reset role;
\warn ROWS|:n
\warn CHECK|M10|gym_member_write|A 문맥: 01 전체 SELECT(조건 없음)는 A 자신의 행만|ALLOW:00000000-0000-4000-8000-000000292001
set local role gym_member_write; select string_agg(id::text, ',' order by id) as n from app.members \gset
reset role;
\warn ROWS|:n
\warn CHECK|M11|gym_member_write|A 문맥: 01 의 B 행 직접 UPDATE(정책상 0행)|ALLOW:0
set local role gym_member_write; update app.members set name = 'gtj2-m11' where id = :'N2';
\set n :ROW_COUNT
reset role;
\warn ROWS|:n
\warn CHECK|M12|gym_member_write|A 문맥: 01 전체 직접 UPDATE(조건 없음)도 A 자신의 행만(1행)|ALLOW:1
set local role gym_member_write; update app.members set name = 'gtj2-m12';
\set n :ROW_COUNT
reset role;
\warn ROWS|:n
\warn CHECK|M13|postgres|직접 UPDATE 뒤 01 이름(N1·N2·N5·N6 순: A 만 바뀜)|ALLOW:gtj2-m12,바다,시험오,시험육
select string_agg(name, ',' order by id) as n from app.members where id in (:'N1', :'N2', :'N5', :'N6') \gset
\warn ROWS|:n
\warn CHECK|M14|gym_member_read|정책용 함수 값: A 문맥에서 N1·N2·NULL|ALLOW:true|false|false
set local role gym_member_read; select private.is_session_member(:'N1')::text || '|' || private.is_session_member(:'N2')::text || '|' || private.is_session_member(null)::text as n \gset
reset role;
\warn ROWS|:n
-- 같은 U1 의 다른 세션 S1B: 판정 단위는 N 이므로 자기 행이 보인다
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S1B')::text, true) \g /dev/null
\warn CHECK|M15|gym_member_read|같은 U1 의 다른 세션 S1B: 25 자기 행(R1)|ALLOW:1
set local role gym_member_read; select count(*) as n from app.command_results where request_id = :'R1' \gset
reset role;
\warn ROWS|:n
-- 유효 U·S 가 아니면 자기 행도 보이지 않는다(06:114)
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U1', 'session_id', :'S2')::text, true) \g /dev/null
\warn CHECK|M16|gym_member_write|U1 에 다른 계정 세션 S2 조합: 01 자기 행(N1) SELECT|ALLOW:0
set local role gym_member_write; select count(*) as n from app.members where id = :'N1' \gset
reset role;
\warn ROWS|:n
\warn CHECK|M17|gym_member_read|U1 에 다른 계정 세션 S2 조합: 25 자기 행 SELECT|ALLOW:0
set local role gym_member_read; select count(*) as n from app.command_results where actor_id = :'N1' \gset
reset role;
\warn ROWS|:n
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U6', 'session_id', :'S6')::text, true) \g /dev/null
\warn CHECK|M18|gym_member_write|차단 세션 S6(remove_device 표식): 01 자기 행(N6) SELECT|ALLOW:0
set local role gym_member_write; select count(*) as n from app.members where id = :'N6' \gset
reset role;
\warn ROWS|:n
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', :'U5', 'session_id', :'S5')::text, true) \g /dev/null
\warn CHECK|M19|gym_member_write|27 삭제 대기 U5: 01 자기 행(N5) SELECT|ALLOW:0
set local role gym_member_write; select count(*) as n from app.members where id = :'N5' \gset
reset role;
\warn ROWS|:n
select set_config('request.jwt.claims', '', true) \g /dev/null
\warn CHECK|M20|gym_member_read|요청 문맥(JWT) 없음: 25 전체 SELECT|ALLOW:0
set local role gym_member_read; select count(*) as n from app.command_results \gset
reset role;
\warn ROWS|:n
\warn CHECK|M21|gym_member_write|요청 문맥(JWT) 없음: 01 전체 직접 UPDATE|ALLOW:0
set local role gym_member_write; update app.members set name = 'gtj2-m21';
\set n :ROW_COUNT
reset role;
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
