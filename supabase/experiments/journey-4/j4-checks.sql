-- 작업 4 객체 시험(postgres 로 실행, 마이그레이션 아님). 판정 표기는 ../lib.ps1 의 Read-Gt8Checks.
-- C: 카탈로그(작업 4 까지의 전체 스냅숏)  P: 역할별 허용·거절(자동 커밋, 데이터 없음)
-- O: O2 provision_center·edit_center, O3 grant_admin·revoke_admin 계약과 04→31 RESTRICT(한 거래, 롤백)
-- S: 05 search_centers(S14~S16 은 07:28 커서 규칙의 페이지 경계 모의)  M: 09 list_my_centers
-- A: X3 list_join_requests(A15~A20 은 두 자격 공존과 admin 분기의 25 종료 표식)  B: 04 매핑의 가입·02 차단(T01)
-- O39·S14~S16·A15~A20 은 독립 검증 반영(기록 12절). 권한 최소성 탐침은 j4-privprobe.sql(W)
-- RM·RA: 회원·관리자 조회 정책의 행 경계(요청 문맥을 둔 채 소유자 역할로 직접 전환)  — S~RA 는 한 거래, 롤백
-- 커밋되는 변경은 없다. SET ROLE 을 쓰므로 실행기가 연 시험 도구 SET 창 안에서 돈다.
-- 작업 6(2026-12-18) 최소 수정: 카탈로그 스냅숏 C01·C02·C12 를 작업 4 까지의 gym 역할 21개(OLDROLES)로, C05·C06·C07 을 작업 4 까지의
--   표 18개(OLDTABLES)로, C10 을 작업 4 까지의 함수 이름 59개(OLDFUNCS, check_actor 두 오버로드 포함 60개)로, C11 을 정책 59개(OLDPOLS)로,
--   C04·C07·C10 의 권한 대상(grantee)을 그 21개와 gym 외 역할로 한정했다(이름 한정). C13 은 기대값 변경 한 건: 작업 6 이 21 에
--   (C,pass_id)→14 FK(notifications_pass_fkey, RESTRICT)를 더했다(작업 4 결정 1·인계 8절 2 이행). 검사 수·DENY 판정은 그대로.
--   작업 6 독립 검증 반영(2026-12-18): C13 기대값 변경 한 건 더. 후속 마이그레이션 20261217181423 이 07 에 04:28 의 센터 단일 FK
--   (center_consents_center_id_fkey, RESTRICT)를 더했다(작업 4 첫 판의 누락). 검사 수·DENY 판정은 그대로. 작업 6 기록 13절.
--   대응표: docs/backend/evidence/2026-12-18-journey-6.md. 작업 6 객체의 스냅숏은 journey-6/j6-checks.sql.
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\pset pager off
\ir j4-vars.sql
\set n ''
\set jtxt ''
\set NEWTABLES '{app.center_admins,app.center_consents,app.center_members,app.center_settings,app.centers,app.class_types,app.classes,app.join_requests,app.notifications}'
\set OLDROLES '{gym_actor_check,gym_admin_flag_mirror,gym_admin_grant,gym_admin_read,gym_center_provision,gym_deploy,gym_incomplete_cleanup,gym_member_read,gym_member_write,gym_op_admin,gym_op_center,gym_op_release,gym_op_terms,gym_op_terms_check,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish}'
\set OLDTABLES '{api.app_versions,app.center_admins,app.center_consents,app.center_members,app.center_settings,app.centers,app.class_types,app.classes,app.command_results,app.join_requests,app.members,app.notifications,app.term_acceptances,app.terms,private.account_deletions,private.accounts,private.auth_admin_flag_mirror,private.auth_session_mirror}'
\set OLDFUNCS '{api.complete_signup,api.get_command_result,api.is_registered,api.list_join_requests,api.list_my_centers,api.search_centers,api.signup_status,api.update_profile,core.check_terms,core.update_profile,private.account_lock_key,private.auth_confirmed_phone,private.auth_has_mfa_factor,private.auth_has_other_login,private.auth_phone_confirmed,private.auth_session_amr_within,private.check_actor,private.command_input_hash,private.command_result_data,private.complete_signup_from_session,private.edit_center,private.envelope_fail,private.envelope_ok,private.get_command_result_from_session,private.grant_admin,private.has_member_session,private.is_registered,private.is_session_account,private.is_session_admin,private.is_session_member,private.is_session_registered,private.list_join_requests_from_session,private.list_my_centers_from_session,private.lock_account,private.lock_namespace,private.lock_request_key,private.mirror_admin_flag,private.mirror_session_delete,private.mirror_session_insert,private.mirror_user_delete,private.normalize_command_input,private.normalize_signup_input,private.provision_center,private.publish_terms,private.reconcile_auth_mirrors,private.release_version,private.request_actor,private.request_amr_recent,private.request_lock_key,private.resolve_result,private.revoke_admin,private.search_centers_from_session,private.set_row_timestamps,private.signup_account_check,private.signup_status_from_session,private.sync_confirmed_phone,private.sync_member_phone,private.terms_for_check,private.update_profile_from_session}'
\set OLDPOLS '{app_versions_public_select,app_versions_release_insert,app_versions_release_select,app_versions_release_update,center_admins_actor_check_select,center_admins_grant_insert,center_admins_grant_revoke,center_admins_grant_select,center_consents_admin_read_select,center_members_actor_check_select,center_members_member_read_select,center_settings_provision_insert,center_settings_provision_select,centers_admin_grant_lock,centers_admin_grant_select,centers_member_read_select,centers_provision_insert,centers_provision_select,centers_provision_update,command_results_actor_check_select,command_results_member_read_select,command_results_member_write_insert,command_results_member_write_select,command_results_signup_insert,command_results_signup_select,join_requests_admin_read_select,join_requests_member_read_select,members_actor_check_select,members_admin_grant_select,members_admin_read_select,members_member_write_select,members_member_write_update,members_phone_sync_select,members_phone_sync_update,members_registered_lookup_select,members_signup_insert,notifications_member_read_select,term_acceptances_signup_insert,terms_check_select,terms_publish_insert,terms_publish_select,terms_signup_select,account_deletions_actor_check_select,account_deletions_admin_grant_select,accounts_admin_grant_insert,accounts_admin_grant_select,accounts_signup_insert,accounts_signup_select,admin_flag_actor_check_select,admin_flag_admin_grant_select,admin_flag_session_cleanup_delete,admin_flag_session_cleanup_select,admin_flag_writer_delete,admin_flag_writer_insert,admin_flag_writer_select,session_mirror_actor_check_select,session_mirror_writer_delete,session_mirror_writer_insert,session_mirror_writer_select}'
\set NEWFUNCS '{api.list_join_requests,api.list_my_centers,api.search_centers,private.edit_center,private.grant_admin,private.has_member_session,private.is_session_admin,private.is_session_registered,private.list_join_requests_from_session,private.list_my_centers_from_session,private.provision_center,private.revoke_admin,private.search_centers_from_session}'

-- =====================================================================================
\warn SECTION|C|postgres|카탈로그(작업 4 까지의 역할·스키마·표·열 권한·함수·정책·기본 권한)
-- =====================================================================================
\warn CHECK|C01|postgres|gym 역할 21개 속성(NOLOGIN·NOINHERIT·NOBYPASSRLS 등, 새 역할 5개 포함)|ALLOW:gym_actor_check,gym_admin_flag_mirror,gym_admin_grant,gym_admin_read,gym_center_provision,gym_deploy,gym_incomplete_cleanup,gym_member_read,gym_member_write,gym_op_admin,gym_op_center,gym_op_release,gym_op_terms,gym_op_terms_check,gym_phone_sync,gym_registered_lookup,gym_release_publish,gym_session_mirror,gym_signup,gym_terms_check,gym_terms_publish
select string_agg(rolname, ',' order by rolname collate "C") as n from pg_roles
 where rolname like 'gym\_%' and rolname = any (:'OLDROLES'::text[]) and not (rolcanlogin or rolinherit or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb) \gset
\warn ROWS|:n
\warn CHECK|C02|postgres|postgres 의 gym 역할 ADMIN 구성원 수|ALLOW:21
select count(distinct m.roleid) as n from pg_auth_members m join pg_roles r on r.oid = m.roleid
 where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and r.rolname = any (:'OLDROLES'::text[]) and m.admin_option \gset
\warn ROWS|:n
\warn CHECK|C03|postgres|anon·authenticated·service_role 스키마 USAGE(api·private 진입점만 anon·authenticated, app·core 없음)|ALLOW:api:true:true:false,app:false:false:false,core:false:false:false,private:true:true:false
select string_agg(s || ':' || has_schema_privilege('anon', s, 'usage') || ':' || has_schema_privilege('authenticated', s, 'usage')
                  || ':' || has_schema_privilege('service_role', s, 'usage'), ',' order by s) as n
  from unnest(array['api', 'app', 'private', 'core']) s \gset
\warn ROWS|:n
\warn CHECK|C04|postgres|스키마 USAGE·CREATE 보유 역할(PUBLIC 없음, 임시 CREATE 회수됨)|ALLOW:api=anon:USAGE+authenticated:USAGE+gym_release_publish:USAGE,app=gym_actor_check:USAGE+gym_admin_grant:USAGE+gym_admin_read:USAGE+gym_center_provision:USAGE+gym_member_read:USAGE+gym_member_write:USAGE+gym_phone_sync:USAGE+gym_registered_lookup:USAGE+gym_signup:USAGE+gym_terms_check:USAGE+gym_terms_publish:USAGE,core=gym_member_write:USAGE+gym_signup:USAGE,private=anon:USAGE+authenticated:USAGE+gym_actor_check:USAGE+gym_admin_flag_mirror:USAGE+gym_admin_grant:USAGE+gym_admin_read:USAGE+gym_center_provision:USAGE+gym_incomplete_cleanup:USAGE+gym_member_read:USAGE+gym_member_write:USAGE+gym_op_admin:USAGE+gym_op_center:USAGE+gym_op_release:USAGE+gym_op_terms:USAGE+gym_op_terms_check:USAGE+gym_phone_sync:USAGE+gym_registered_lookup:USAGE+gym_release_publish:USAGE+gym_session_mirror:USAGE+gym_signup:USAGE+gym_terms_check:USAGE+gym_terms_publish:USAGE+postgres:USAGE
select string_agg(nspname || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type)
                    from aclexplode(nspacl) a where a.grantee <> nspowner
                     and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))), '-'), ',' order by nspname) as n
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') \gset
\warn ROWS|:n
\warn CHECK|C05|postgres|우리 표 전체 소유자·ENABLE·FORCE RLS(작업 4 의 9개로 18개)|ALLOW:api.app_versions=gym_deploy/true/true,app.center_admins=gym_deploy/true/true,app.center_consents=gym_deploy/true/true,app.center_members=gym_deploy/true/true,app.center_settings=gym_deploy/true/true,app.centers=gym_deploy/true/true,app.class_types=gym_deploy/true/true,app.classes=gym_deploy/true/true,app.command_results=gym_deploy/true/true,app.join_requests=gym_deploy/true/true,app.members=gym_deploy/true/true,app.notifications=gym_deploy/true/true,app.term_acceptances=gym_deploy/true/true,app.terms=gym_deploy/true/true,private.account_deletions=gym_deploy/true/true,private.accounts=postgres/true/true,private.auth_admin_flag_mirror=gym_deploy/true/true,private.auth_session_mirror=gym_deploy/true/true
select string_agg(c.oid::regclass::text || '=' || pg_get_userbyid(c.relowner) || '/' || c.relrowsecurity || '/' || c.relforcerowsecurity,
                  ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace, 'core'::regnamespace) and c.relkind in ('r', 'p', 'v', 'm')
   and c.oid::regclass::text = any (:'OLDTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C06|postgres|우리 표의 표 단위 권한(소유자 제외 grantee:권한). 새 표 9개는 없음|ALLOW:api.app_versions=-,app.center_admins=-,app.center_consents=-,app.center_members=-,app.center_settings=-,app.centers=-,app.class_types=-,app.classes=-,app.command_results=gym_result_prune:DELETE,app.join_requests=-,app.members=-,app.notifications=-,app.term_acceptances=-,app.terms=-,private.account_deletions=-,private.accounts=-,private.auth_admin_flag_mirror=gym_admin_flag_mirror:DELETE+gym_session_mirror:DELETE+postgres:DELETE+postgres:INSERT+postgres:SELECT,private.auth_session_mirror=gym_session_mirror:DELETE+postgres:DELETE+postgres:INSERT+postgres:SELECT
select string_agg(c.oid::regclass::text || '=' || coalesce((select string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+' order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type)
                    from aclexplode(c.relacl) a where a.grantee <> c.relowner), '-'), ',' order by c.oid::regclass::text collate "C") as n
  from pg_class c where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace, 'api'::regnamespace) and c.relkind = 'r'
   and c.oid::regclass::text = any (:'OLDTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C07|postgres|우리 표의 열 권한 전체(표.열=grantee:권한). 04 granted_at 은 gym_admin_grant INSERT 만(결정 20, D1 회수)|ALLOW:api.app_versions.latest_build=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,api.app_versions.minimum_build=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,api.app_versions.platform=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT,api.app_versions.store_url=anon:SELECT+authenticated:SELECT+gym_release_publish:INSERT+gym_release_publish:SELECT+gym_release_publish:UPDATE,app.center_admins.auth_user_id=gym_actor_check:SELECT+gym_admin_grant:INSERT+gym_admin_grant:SELECT,app.center_admins.center_id=gym_actor_check:SELECT+gym_admin_grant:INSERT+gym_admin_grant:SELECT,app.center_admins.granted_at=gym_admin_grant:INSERT,app.center_admins.id=gym_actor_check:SELECT+gym_admin_grant:INSERT+gym_admin_grant:SELECT,app.center_admins.revoked_at=gym_actor_check:SELECT+gym_admin_grant:SELECT+gym_admin_grant:UPDATE,app.center_consents.center_id=gym_admin_read:SELECT,app.center_consents.request_id=gym_admin_read:SELECT,app.center_consents.subject_id=gym_admin_read:SELECT,app.center_members.center_id=gym_actor_check:SELECT+gym_member_read:SELECT,app.center_members.id=gym_actor_check:SELECT,app.center_members.member_id=gym_actor_check:SELECT+gym_member_read:SELECT,app.center_members.sort_order=gym_member_read:SELECT,app.center_members.status=gym_actor_check:SELECT+gym_member_read:SELECT,app.center_settings.book_before_min=gym_center_provision:INSERT+gym_center_provision:SELECT,app.center_settings.cancel_before_min=gym_center_provision:INSERT+gym_center_provision:SELECT,app.center_settings.center_id=gym_center_provision:INSERT+gym_center_provision:SELECT,app.center_settings.open_before_min=gym_center_provision:INSERT+gym_center_provision:SELECT,app.center_settings.remind_before_min=gym_center_provision:INSERT+gym_center_provision:SELECT,app.center_settings.wait_capacity=gym_center_provision:INSERT+gym_center_provision:SELECT,app.centers.address=gym_center_provision:INSERT+gym_center_provision:SELECT+gym_center_provision:UPDATE+gym_member_read:SELECT,app.centers.description=gym_center_provision:INSERT+gym_center_provision:SELECT+gym_center_provision:UPDATE+gym_member_read:SELECT,app.centers.id=gym_admin_grant:SELECT+gym_admin_grant:UPDATE+gym_center_provision:INSERT+gym_center_provision:SELECT+gym_member_read:SELECT,app.centers.name=gym_center_provision:INSERT+gym_center_provision:SELECT+gym_center_provision:UPDATE+gym_member_read:SELECT,app.centers.opening_hours=gym_center_provision:INSERT+gym_center_provision:SELECT+gym_center_provision:UPDATE+gym_member_read:SELECT,app.centers.phone=gym_center_provision:INSERT+gym_center_provision:SELECT+gym_center_provision:UPDATE+gym_member_read:SELECT,app.command_results.actor_id=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.actor_kind=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.input_hash=gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.operation=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.request_id=gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.result_code=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.command_results.result_ref=gym_actor_check:SELECT+gym_member_read:SELECT+gym_member_write:INSERT+gym_member_write:SELECT+gym_signup:INSERT+gym_signup:SELECT,app.join_requests.center_id=gym_admin_read:SELECT+gym_member_read:SELECT,app.join_requests.created_at=gym_admin_read:SELECT+gym_member_read:SELECT,app.join_requests.id=gym_admin_read:SELECT+gym_member_read:SELECT,app.join_requests.member_id=gym_admin_read:SELECT+gym_member_read:SELECT,app.join_requests.rejection_card_ended_at=gym_member_read:SELECT,app.join_requests.status=gym_admin_read:SELECT+gym_member_read:SELECT,app.members.auth_user_id=gym_actor_check:SELECT+gym_admin_grant:SELECT+gym_phone_sync:SELECT+gym_signup:INSERT,app.members.birth_date=gym_admin_read:SELECT+gym_member_write:UPDATE+gym_signup:INSERT,app.members.gender=gym_admin_read:SELECT+gym_member_write:UPDATE+gym_signup:INSERT,app.members.id=gym_actor_check:SELECT+gym_admin_read:SELECT+gym_member_write:SELECT+gym_signup:INSERT,app.members.name=gym_admin_read:SELECT+gym_member_write:UPDATE+gym_signup:INSERT,app.members.phone=gym_admin_read:SELECT+gym_phone_sync:SELECT+gym_phone_sync:UPDATE+gym_registered_lookup:SELECT+gym_signup:INSERT,app.notifications.center_id=gym_member_read:SELECT,app.notifications.created_at=gym_member_read:SELECT,app.notifications.kind=gym_member_read:SELECT,app.notifications.member_id=gym_member_read:SELECT,app.notifications.read_at=gym_member_read:SELECT,app.term_acceptances.accepted_at=gym_signup:INSERT,app.term_acceptances.subject_id=gym_signup:INSERT,app.term_acceptances.term_id=gym_signup:INSERT,app.terms.document_url=gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.effective_at=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.id=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.is_required=gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.kind=gym_signup:SELECT+gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,app.terms.version=gym_terms_check:SELECT+gym_terms_publish:INSERT+gym_terms_publish:SELECT,private.account_deletions.auth_user_id=gym_actor_check:SELECT+gym_admin_grant:SELECT,private.accounts.auth_user_id=gym_admin_grant:INSERT+gym_admin_grant:SELECT+gym_deploy:REFERENCES+gym_signup:INSERT+gym_signup:SELECT,private.auth_admin_flag_mirror.user_id=gym_actor_check:SELECT+gym_admin_flag_mirror:INSERT+gym_admin_flag_mirror:SELECT+gym_admin_grant:SELECT+gym_session_mirror:SELECT,private.auth_session_mirror.session_id=gym_actor_check:SELECT+gym_session_mirror:INSERT+gym_session_mirror:SELECT,private.auth_session_mirror.user_id=gym_actor_check:SELECT+gym_session_mirror:INSERT+gym_session_mirror:SELECT
select string_agg(x, ',' order by x collate "C") as n from (
  select c.oid::regclass::text || '.' || t.attname || '=' || string_agg(pg_get_userbyid(a.grantee) || ':' || a.privilege_type, '+'
           order by pg_get_userbyid(a.grantee) collate "C", a.privilege_type) as x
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
\warn CHECK|C10|postgres|함수 전체(서명=소유자/DEFINER/휘발성/소유자 외 EXECUTE 대상)|ALLOW:api.complete_signup(text,date,text,uuid[],uuid)=gym_deploy/false/v/authenticated;api.get_command_result(text,uuid,uuid,jsonb)=gym_deploy/false/s/authenticated;api.is_registered(text)=gym_deploy/false/s/anon+authenticated;api.list_join_requests(uuid)=gym_deploy/false/s/authenticated;api.list_my_centers()=gym_deploy/false/s/authenticated;api.search_centers(text)=gym_deploy/false/s/authenticated;api.signup_status()=gym_deploy/false/s/authenticated;api.update_profile(text,date,text,uuid)=gym_deploy/false/v/authenticated;core.check_terms(timestamp with time zone,text[],uuid[])=gym_deploy/false/s/gym_signup;core.update_profile(uuid,text,date,text)=gym_deploy/false/v/gym_member_write;private.account_lock_key(uuid)=gym_deploy/false/i/gym_admin_grant+gym_phone_sync+gym_signup;private.auth_confirmed_phone(uuid)=postgres/true/s/gym_signup;private.auth_has_mfa_factor(uuid)=postgres/true/s/gym_incomplete_cleanup+gym_signup;private.auth_has_other_login(uuid)=postgres/true/s/gym_signup;private.auth_phone_confirmed(uuid)=postgres/true/s/-;private.auth_session_amr_within(uuid,uuid,text,interval)=postgres/true/s/gym_signup;private.check_actor(uuid,uuid,text)=gym_actor_check/true/s/gym_member_read+gym_member_write+gym_signup;private.check_actor(uuid,uuid,text,uuid)=gym_actor_check/true/s/gym_admin_read+gym_member_read;private.command_input_hash(jsonb)=gym_deploy/false/s/gym_member_read+gym_member_write+gym_signup;private.command_result_data(text,uuid)=gym_deploy/false/i/gym_member_read+gym_member_write;private.complete_signup_from_session(text,date,text,uuid[],uuid)=gym_signup/true/v/authenticated;private.edit_center(uuid,text,text,text,text,text)=gym_center_provision/true/v/gym_op_center;private.envelope_fail(text)=gym_deploy/false/i/gym_admin_read+gym_member_read+gym_member_write+gym_registered_lookup+gym_signup;private.envelope_ok(jsonb)=gym_deploy/false/i/gym_admin_read+gym_member_read+gym_member_write+gym_registered_lookup+gym_signup;private.get_command_result_from_session(text,uuid,uuid,jsonb)=gym_member_read/true/s/authenticated;private.grant_admin(uuid,uuid,uuid)=gym_admin_grant/true/v/gym_op_admin;private.has_member_session()=gym_actor_check/true/s/gym_member_read;private.is_registered(text)=gym_registered_lookup/true/s/anon+authenticated;private.is_session_account(uuid)=gym_actor_check/true/s/gym_signup;private.is_session_admin(uuid)=gym_actor_check/true/s/gym_admin_read;private.is_session_member(uuid)=gym_actor_check/true/s/gym_member_read+gym_member_write+gym_signup;private.is_session_registered(uuid)=gym_actor_check/true/s/gym_member_read;private.list_join_requests_from_session(uuid)=gym_admin_read/true/s/authenticated;private.list_my_centers_from_session()=gym_member_read/true/s/authenticated;private.lock_account(uuid)=gym_deploy/false/v/gym_admin_grant+gym_phone_sync+gym_signup;private.lock_namespace(text)=gym_deploy/false/i/gym_admin_grant+gym_phone_sync+gym_signup;private.lock_request_key(text,uuid,text,uuid)=gym_deploy/false/v/gym_member_write;private.mirror_admin_flag()=gym_admin_flag_mirror/true/v/postgres;private.mirror_session_delete()=gym_session_mirror/true/v/postgres;private.mirror_session_insert()=gym_session_mirror/true/v/postgres;private.mirror_user_delete()=gym_session_mirror/true/v/postgres;private.normalize_command_input(text,jsonb)=gym_deploy/false/s/gym_member_read+gym_member_write;private.normalize_signup_input(text,date,text,uuid[])=gym_deploy/false/s/gym_signup;private.provision_center(uuid,text,text,text,text,text,integer,integer,integer,integer,integer)=gym_center_provision/true/v/gym_op_center;private.publish_terms(uuid,text,text,text,timestamp with time zone,boolean)=gym_terms_publish/true/v/gym_op_terms;private.reconcile_auth_mirrors(boolean)=postgres/false/v/-;private.release_version(text,integer,integer,text)=gym_release_publish/true/v/gym_op_release;private.request_actor()=gym_deploy/false/s/gym_actor_check+gym_admin_read+gym_member_read+gym_member_write+gym_signup;private.request_amr_recent(text,interval,timestamp with time zone)=gym_deploy/false/s/gym_signup;private.request_lock_key(text,uuid,text,uuid)=gym_deploy/false/i/gym_member_write;private.resolve_result(text,uuid,text,uuid,bytea)=gym_deploy/false/s/gym_member_read+gym_member_write+gym_signup;private.revoke_admin(uuid,uuid)=gym_admin_grant/true/v/gym_op_admin;private.search_centers_from_session(text)=gym_member_read/true/s/authenticated;private.set_row_timestamps()=gym_deploy/false/v/-;private.signup_account_check(uuid,timestamp with time zone,date,uuid[])=gym_deploy/false/s/gym_signup;private.signup_status_from_session()=gym_member_read/true/s/authenticated;private.sync_confirmed_phone()=gym_phone_sync/true/v/postgres;private.sync_member_phone(text,text,boolean,uuid)=gym_deploy/false/v/gym_phone_sync;private.terms_for_check()=gym_terms_check/true/s/gym_op_terms_check;private.update_profile_from_session(text,date,text,uuid)=gym_member_write/true/v/authenticated
select string_agg(f, ';' order by f collate "C") as n from (
  select p.oid::regprocedure::text || '=' || pg_get_userbyid(p.proowner) || '/' || p.prosecdef || '/' || p.provolatile::text || '/' ||
         coalesce((select string_agg(pg_get_userbyid(a.grantee), '+' order by pg_get_userbyid(a.grantee) collate "C")
                     from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner
                      and (pg_get_userbyid(a.grantee) not like 'gym\_%' or pg_get_userbyid(a.grantee) = any (:'OLDROLES'::text[]))), '-') as f
    from pg_proc p where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
     and p.pronamespace::regnamespace::text || '.' || p.proname = any (:'OLDFUNCS'::text[])) s \gset
\warn ROWS|:n
\warn CHECK|C11|postgres|정책 전체(표:정책:명령:대상)|ALLOW:api.app_versions:app_versions_public_select:r:anon+authenticated,api.app_versions:app_versions_release_insert:a:gym_release_publish,api.app_versions:app_versions_release_select:r:gym_release_publish,api.app_versions:app_versions_release_update:w:gym_release_publish,app.center_admins:center_admins_actor_check_select:r:gym_actor_check,app.center_admins:center_admins_grant_insert:a:gym_admin_grant,app.center_admins:center_admins_grant_revoke:w:gym_admin_grant,app.center_admins:center_admins_grant_select:r:gym_admin_grant,app.center_consents:center_consents_admin_read_select:r:gym_admin_read,app.center_members:center_members_actor_check_select:r:gym_actor_check,app.center_members:center_members_member_read_select:r:gym_member_read,app.center_settings:center_settings_provision_insert:a:gym_center_provision,app.center_settings:center_settings_provision_select:r:gym_center_provision,app.centers:centers_admin_grant_lock:w:gym_admin_grant,app.centers:centers_admin_grant_select:r:gym_admin_grant,app.centers:centers_member_read_select:r:gym_member_read,app.centers:centers_provision_insert:a:gym_center_provision,app.centers:centers_provision_select:r:gym_center_provision,app.centers:centers_provision_update:w:gym_center_provision,app.command_results:command_results_actor_check_select:r:gym_actor_check,app.command_results:command_results_member_read_select:r:gym_member_read,app.command_results:command_results_member_write_insert:a:gym_member_write,app.command_results:command_results_member_write_select:r:gym_member_write,app.command_results:command_results_signup_insert:a:gym_signup,app.command_results:command_results_signup_select:r:gym_signup,app.join_requests:join_requests_admin_read_select:r:gym_admin_read,app.join_requests:join_requests_member_read_select:r:gym_member_read,app.members:members_actor_check_select:r:gym_actor_check,app.members:members_admin_grant_select:r:gym_admin_grant,app.members:members_admin_read_select:r:gym_admin_read,app.members:members_member_write_select:r:gym_member_write,app.members:members_member_write_update:w:gym_member_write,app.members:members_phone_sync_select:r:gym_phone_sync,app.members:members_phone_sync_update:w:gym_phone_sync,app.members:members_registered_lookup_select:r:gym_registered_lookup,app.members:members_signup_insert:a:gym_signup,app.notifications:notifications_member_read_select:r:gym_member_read,app.term_acceptances:term_acceptances_signup_insert:a:gym_signup,app.terms:terms_check_select:r:gym_terms_check,app.terms:terms_publish_insert:a:gym_terms_publish,app.terms:terms_publish_select:r:gym_terms_publish,app.terms:terms_signup_select:r:gym_signup,private.account_deletions:account_deletions_actor_check_select:r:gym_actor_check,private.account_deletions:account_deletions_admin_grant_select:r:gym_admin_grant,private.accounts:accounts_admin_grant_insert:a:gym_admin_grant,private.accounts:accounts_admin_grant_select:r:gym_admin_grant,private.accounts:accounts_signup_insert:a:gym_signup,private.accounts:accounts_signup_select:r:gym_signup,private.auth_admin_flag_mirror:admin_flag_actor_check_select:r:gym_actor_check,private.auth_admin_flag_mirror:admin_flag_admin_grant_select:r:gym_admin_grant,private.auth_admin_flag_mirror:admin_flag_session_cleanup_delete:d:gym_session_mirror,private.auth_admin_flag_mirror:admin_flag_session_cleanup_select:r:gym_session_mirror,private.auth_admin_flag_mirror:admin_flag_writer_delete:d:gym_admin_flag_mirror,private.auth_admin_flag_mirror:admin_flag_writer_insert:a:gym_admin_flag_mirror,private.auth_admin_flag_mirror:admin_flag_writer_select:r:gym_admin_flag_mirror,private.auth_session_mirror:session_mirror_actor_check_select:r:gym_actor_check,private.auth_session_mirror:session_mirror_writer_delete:d:gym_session_mirror,private.auth_session_mirror:session_mirror_writer_insert:a:gym_session_mirror,private.auth_session_mirror:session_mirror_writer_select:r:gym_session_mirror
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
         (select string_agg(pg_get_userbyid(r), '+' order by pg_get_userbyid(r) collate "C") from unnest(p.polroles) r), ','
         order by c.relnamespace::regnamespace::text collate "C", c.relname collate "C", p.polname collate "C") as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polname = any (:'OLDPOLS'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C12|postgres|전역 PUBLIC EXECUTE 회수 기본값을 가진 gym 역할 수(함수 소유자 새 역할 3개로 16개)|ALLOW:16
select count(*) as n from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) like 'gym\_%' and pg_get_userbyid(d.defaclrole) = any (:'OLDROLES'::text[]) and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
   and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0) \gset
\warn ROWS|:n
\warn CHECK|C13|postgres|새 표 제약(표:이름:종류, FK 는 >참조 표/삭제 동작). 21 FK 는 01·05·13·14(14 는 작업 6 에서 추가, 20 은 그 표 생성 때), 04→31 RESTRICT, 07 의 센터 단일 FK(04:28, 작업 6 후속 마이그레이션에서 추가)|ALLOW:app.center_admins:center_admins_auth_user_id_fkey:f>private.accounts/r,app.center_admins:center_admins_center_id_fkey:f>app.centers/r,app.center_admins:center_admins_center_id_id_key:u,app.center_admins:center_admins_pkey:p,app.center_admins:center_admins_revoked_after_granted:c,app.center_admins:center_admins_valid_has_account:c,app.center_consents:center_consents_center_id_fkey:f>app.centers/r,app.center_consents:center_consents_pkey:p,app.center_consents:center_consents_request_fkey:f>app.join_requests/c,app.center_consents:center_consents_term_id_fkey:f>app.terms/r,app.center_members:center_members_center_id_fkey:f>app.centers/r,app.center_members:center_members_center_id_id_key:u,app.center_members:center_members_member_id_fkey:f>app.members/r,app.center_members:center_members_pkey:p,app.center_members:center_members_state_check:c,app.center_members:center_members_status_check:c,app.center_settings:center_settings_center_id_fkey:f>app.centers/r,app.center_settings:center_settings_nonnegative_check:c,app.center_settings:center_settings_open_after_book_check:c,app.center_settings:center_settings_pkey:p,app.center_settings:center_settings_remind_check:c,app.centers:centers_name_not_blank:c,app.centers:centers_pkey:p,app.class_types:class_types_center_id_fkey:f>app.centers/r,app.class_types:class_types_center_id_id_key:u,app.class_types:class_types_name_not_blank:c,app.class_types:class_types_pkey:p,app.classes:classes_capacity_check:c,app.classes:classes_center_id_fkey:f>app.centers/r,app.classes:classes_center_id_id_key:u,app.classes:classes_class_type_fkey:f>app.class_types/r,app.classes:classes_clock_order_check:c,app.classes:classes_pkey:p,app.classes:classes_remind_check:c,app.join_requests:join_requests_admin_fkey:f>app.center_admins/r,app.join_requests:join_requests_card_end_check:c,app.join_requests:join_requests_center_id_fkey:f>app.centers/r,app.join_requests:join_requests_center_id_id_key:u,app.join_requests:join_requests_member_id_fkey:f>app.members/n,app.join_requests:join_requests_pkey:p,app.join_requests:join_requests_state_check:c,app.join_requests:join_requests_status_check:c,app.notifications:notifications_center_id_fkey:f>app.centers/r,app.notifications:notifications_class_fkey:f>app.classes/r,app.notifications:notifications_kind_check:c,app.notifications:notifications_kind_fields_check:c,app.notifications:notifications_member_id_event_key_key:u,app.notifications:notifications_member_id_fkey:f>app.members/c,app.notifications:notifications_member_id_id_key:u,app.notifications:notifications_pass_fkey:f>app.passes/r,app.notifications:notifications_pkey:p,app.notifications:notifications_registration_result_check:c
select string_agg(conrelid::regclass::text || ':' || conname || ':' || contype::text ||
                  case when contype = 'f' then '>' || confrelid::regclass::text || '/' || confdeltype::text else '' end,
                  ',' order by conrelid::regclass::text collate "C", conname collate "C") as n
  from pg_constraint where conrelid::regclass::text = any (:'NEWTABLES'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C14|postgres|새 표 트리거(공통 시각은 변경형 7개만)·updated_at 열이 없는 새 표(추가형 07·12)|ALLOW:app.center_admins.center_admins_set_row_timestamps,app.center_members.center_members_set_row_timestamps,app.center_settings.center_settings_set_row_timestamps,app.centers.centers_set_row_timestamps,app.classes.classes_set_row_timestamps,app.join_requests.join_requests_set_row_timestamps,app.notifications.notifications_set_row_timestamps|app.center_consents,app.class_types
select (select string_agg(tgrelid::regclass::text || '.' || tgname, ',' order by tgrelid::regclass::text collate "C")
          from pg_trigger where not tgisinternal and tgrelid::regclass::text = any (:'NEWTABLES'::text[])) || '|' ||
       (select string_agg(c.oid::regclass::text, ',' order by c.oid::regclass::text collate "C") from pg_class c
         where c.oid::regclass::text = any (:'NEWTABLES'::text[])
           and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'updated_at' and not a.attisdropped)) as n \gset
\warn ROWS|:n
\warn CHECK|C15|postgres|새 표의 제약 밖 인덱스(이름:정의 요지, 작은따옴표는 큰따옴표로)|ALLOW:app.center_admins_auth_user_id_idx:(auth_user_id);app.center_admins_valid_key:(center_id, auth_user_id) WHERE (revoked_at IS NULL);app.center_members_member_id_status_sort_order_idx:(member_id, status, sort_order);app.center_members_member_key:(center_id, member_id) WHERE (member_id IS NOT NULL);app.classes_cancel_closes_at_idx:(cancel_closes_at) WHERE (cancelled_at IS NULL);app.classes_center_id_starts_at_id_idx:(center_id, starts_at, id);app.classes_remind_at_idx:(remind_at) WHERE (cancelled_at IS NULL);app.join_requests_center_id_status_created_at_idx:(center_id, status, created_at);app.join_requests_member_id_center_id_idx:(member_id, center_id);app.join_requests_pending_key:(center_id, member_id) WHERE (status = "pending"::text);app.join_requests_shown_rejected_key:(center_id, member_id) WHERE ((status = "rejected"::text) AND (rejection_card_ended_at IS NULL) AND (member_id IS NOT NULL));app.notifications_created_at_idx:(created_at);app.notifications_member_id_center_id_created_at_idx:(member_id, center_id, created_at DESC, id);app.notifications_member_id_exception_idx:(member_id, created_at DESC) WHERE (kind = ANY (ARRAY["registration"::text, "disconnected"::text]))
select string_agg(i.indexrelid::regclass::text || ':' || translate(regexp_replace(pg_get_indexdef(i.indexrelid), '^.* USING btree ', ''), '''', '"'), ';'
                  order by i.indexrelid::regclass::text collate "C") as n
  from pg_index i where i.indrelid::regclass::text = any (:'NEWTABLES'::text[])
   and not exists (select 1 from pg_constraint k where k.conindid = i.indexrelid) \gset
\warn ROWS|:n
\warn CHECK|C16|postgres|회원·관리자 조회 역할(gym_member_read·gym_admin_read·gym_member_write·PUBLIC) 정책 중 무조건 참 수(06:109)|ALLOW:0
select count(*) as n from pg_policy p
 where p.polroles && array['gym_member_read'::regrole::oid, 'gym_admin_read'::regrole::oid, 'gym_member_write'::regrole::oid, 0::oid]
   and ((p.polcmd <> 'a' and coalesce(pg_get_expr(p.polqual, p.polrelid), 'true') = 'true')
        or (p.polcmd in ('a', 'w', '*') and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid), 'true') = 'true')) \gset
\warn ROWS|:n
\warn CHECK|C17|postgres|작업 4 회원·관리자 조회 정책과 O3 의 04 정책 조건(표:정책:명령:USING:WITH CHECK, 작은따옴표는 큰따옴표로)|ALLOW:app.center_admins:center_admins_grant_insert:a:-:((revoked_at IS NULL) AND (auth_user_id IS NOT NULL));app.center_admins:center_admins_grant_revoke:w:(revoked_at IS NULL):(revoked_at IS NOT NULL);app.center_admins:center_admins_grant_select:r:true:-;app.center_consents:center_consents_admin_read_select:r:private.is_session_admin(center_id):-;app.center_members:center_members_member_read_select:r:((status = "active"::text) AND private.is_session_member(member_id)):-;app.centers:centers_admin_grant_lock:w:true:false;app.centers:centers_admin_grant_select:r:true:-;app.centers:centers_member_read_select:r:private.has_member_session():-;app.join_requests:join_requests_admin_read_select:r:((status = "pending"::text) AND private.is_session_admin(center_id)):-;app.join_requests:join_requests_member_read_select:r:(private.is_session_member(member_id) AND ((status = "pending"::text) OR ((status = "rejected"::text) AND (rejection_card_ended_at IS NULL)))):-;app.members:members_admin_grant_select:r:true:-;app.members:members_admin_read_select:r:(EXISTS ( SELECT 1 FROM app.join_requests j WHERE ((j.member_id = members.id) AND (j.status = "pending"::text) AND private.is_session_admin(j.center_id)))):-;app.notifications:notifications_member_read_select:r:(private.is_session_member(member_id) AND (created_at > (now() - "30 days"::interval)) AND ((kind = ANY (ARRAY["registration"::text, "disconnected"::text])) OR private.is_session_registered(center_id))):-
select string_agg(c.relnamespace::regnamespace::text || '.' || c.relname || ':' || p.polname || ':' || p.polcmd::text || ':' ||
                  translate(regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), '\s+', ' ', 'g'), '''', '"'),
                  ';' order by c.relnamespace::regnamespace::text collate "C", c.relname collate "C", p.polname collate "C") as n
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where p.polroles && array['gym_member_read'::regrole::oid, 'gym_admin_read'::regrole::oid, 'gym_admin_grant'::regrole::oid]
   and c.oid::regclass::text = any (:'NEWTABLES'::text[] || array['app.members']) \gset
\warn ROWS|:n
\warn CHECK|C18|postgres|시드·시험 정책 잔여(seed4_*·gtj4_*)|ALLOW:0
select count(*) as n from pg_policy where polname like 'seed4\_%' or polname like 'gtj4\_%' \gset
\warn ROWS|:n
\warn CHECK|C19|postgres|RPC 계약(인자 이름·형식·반환·DEFINER 여부·휘발성) 05·09·X3 과 진입점(소유·DEFINER·휘발성)|ALLOW:list_join_requests(center_id uuid)jsonb/false/s>gym_admin_read/true/s;list_my_centers()jsonb/false/s>gym_member_read/true/s;search_centers(query text)jsonb/false/s>gym_member_read/true/s
select string_agg(p.proname || '(' || pg_get_function_arguments(p.oid) || ')' || pg_get_function_result(p.oid) || '/' || p.prosecdef || '/' || p.provolatile::text
                  || '>' || (select pg_get_userbyid(q.proowner) || '/' || q.prosecdef || '/' || q.provolatile::text from pg_proc q
                              where q.pronamespace = 'private'::regnamespace and q.proname = p.proname || '_from_session'),
                  ';' order by p.proname) as n
  from pg_proc p where p.pronamespace = 'api'::regnamespace and p.proname in ('search_centers', 'list_my_centers', 'list_join_requests') \gset
\warn ROWS|:n
\warn CHECK|C20|postgres|check_actor 3인자 반환 형식 유지와 4인자 오버로드 반환|ALLOW:TABLE(code text, member_id uuid)|TABLE(code text, member_id uuid, admin_id uuid, center_member_id uuid)
select pg_get_function_result('private.check_actor(uuid,uuid,text)'::regprocedure) || '|' ||
       pg_get_function_result('private.check_actor(uuid,uuid,text,uuid)'::regprocedure) as n \gset
\warn ROWS|:n
\warn CHECK|C21|postgres|새 함수 본문에 auth 스키마 직접 참조·Auth 행 잠금 없음(함수 수/해당 수)|ALLOW:13|0
select count(*) || '|' || count(*) filter (where p.prosrc ~* '(\mauth\.|for\s+(no\s+key\s+)?update\s+of\s+auth|auth\.users)') as n
  from pg_proc p where p.pronamespace::regnamespace::text || '.' || p.proname = any (:'NEWFUNCS'::text[]) \gset
\warn ROWS|:n
\warn CHECK|C22|postgres|grant_admin 본문 순서(05:123): 관리 표시 확인 < 31 쓰기 < 04 삽입 < U 잠금 < 01 재검사 < 05 잠금 < 중복 검사|ALLOW:true
select (strpos(s, 'auth_admin_flag_mirror') < strpos(s, 'insert into private.accounts')
        and strpos(s, 'insert into private.accounts') < strpos(s, 'insert into app.center_admins')
        and strpos(s, 'insert into app.center_admins') < strpos(s, 'lock_account')
        and strpos(s, 'lock_account') < strpos(s, 'from app.members')
        and strpos(s, 'from app.members') < strpos(s, 'for no key update')
        and strpos(s, 'for no key update') < strpos(s, 'count(*)'))::text as n
  from (select prosrc s from pg_proc where oid = 'private.grant_admin(uuid,uuid,uuid)'::regprocedure) x \gset
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|P|역할별|허용·거절(자동 커밋 문장, 시험 데이터 없음)
-- =====================================================================================
\warn CHECK|P01|anon|05 RPC(회원 조회)|DENY:42501:permission denied for function search_centers
set role anon; select api.search_centers(null); reset role;
\warn CHECK|P02|anon|09 RPC|DENY:42501:permission denied for function list_my_centers
set role anon; select api.list_my_centers(); reset role;
\warn CHECK|P03|anon|X3 RPC|DENY:42501:permission denied for function list_join_requests
set role anon; select api.list_join_requests(:'C3'); reset role;
\warn CHECK|P04|anon|05 진입점 직접 호출|DENY:42501:permission denied for function search_centers_from_session
set role anon; select private.search_centers_from_session(null); reset role;
\warn CHECK|P05|authenticated|05 진입점 직접 호출도 같은 세션 검사(요청 문맥 없음)|ALLOW:ERR:SESSION_INVALID:false
set role authenticated; select :E as n from (select private.search_centers_from_session(null) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|P06|authenticated|X3 진입점 직접 호출도 같은 세션 검사(요청 문맥 없음)|ALLOW:ERR:SESSION_INVALID:false
set role authenticated; select :E as n from (select private.list_join_requests_from_session(:'C3') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|P07|authenticated|센터 표 직접 조회|DENY:42501:permission denied for schema app
set role authenticated; select count(*) from app.centers; reset role;
\warn CHECK|P08|authenticated|4인자 check_actor 직접 호출(임의 U·C 판정 금지)|DENY:42501:permission denied for function check_actor
set role authenticated; select * from private.check_actor(:'U1', :'S1', 'admin', :'C3'); reset role;
\warn CHECK|P09|authenticated|정책용 함수 is_session_admin 직접 호출|DENY:42501:permission denied for function is_session_admin
set role authenticated; select private.is_session_admin(:'C3'); reset role;
\warn CHECK|P10|authenticated|O2 provision_center 직접 호출(운영 전용)|DENY:42501:permission denied for function provision_center
set role authenticated; select private.provision_center(:'CX', 'x', 'x', 'x', 'x', 'x', 10, 1, 1, 1, 1); reset role;
\warn CHECK|P11|authenticated|O3 grant_admin 직접 호출(운영 전용)|DENY:42501:permission denied for function grant_admin
set role authenticated; select private.grant_admin(:'CX', :'U1', :'AL'); reset role;
\warn CHECK|P12|gym_op_center|O3 grant_admin(다른 운영 담당 함수)|DENY:42501:permission denied for function grant_admin
set role gym_op_center; select private.grant_admin(:'CX', :'U1', :'AL'); reset role;
\warn CHECK|P13|gym_op_admin|O2 provision_center(다른 운영 담당 함수)|DENY:42501:permission denied for function provision_center
set role gym_op_admin; select private.provision_center(:'CX', 'x', 'x', 'x', 'x', 'x', 10, 1, 1, 1, 1); reset role;
\warn CHECK|P14|gym_op_center|05 표 직접 쓰기(운영 실행 역할은 함수 EXECUTE 만)|DENY:42501:permission denied for schema app
set role gym_op_center; insert into app.centers (name, address, phone, opening_hours, description) values ('x', 'x', 'x', 'x', 'x'); reset role;
\warn CHECK|P15|gym_member_read|04 조회(회원 접근 불가, 06:135)|DENY:42501:permission denied for table center_admins
set role gym_member_read; select count(id) from app.center_admins; reset role;
\warn CHECK|P16|gym_member_read|07 조회(회원 조회 소유자는 동의 읽기 없음)|DENY:42501:permission denied for table center_consents
set role gym_member_read; select count(request_id) from app.center_consents; reset role;
\warn CHECK|P17|gym_member_read|05 의 기본 열 밖(created_at)|DENY:42501:permission denied for table centers
set role gym_member_read; select created_at from app.centers; reset role;
\warn CHECK|P18|gym_member_read|21 본문(title) 조회(09 는 미읽음 판정 열만)|DENY:42501:permission denied for table notifications
set role gym_member_read; select title from app.notifications; reset role;
\warn CHECK|P19|gym_member_read|05 쓰기|DENY:42501:permission denied for table centers
set role gym_member_read; update app.centers set name = 'x' where false; reset role;
\warn CHECK|P20|gym_admin_read|05 조회(X3 는 센터 정보 불필요)|DENY:42501:permission denied for table centers
set role gym_admin_read; select count(id) from app.centers; reset role;
\warn CHECK|P21|gym_admin_read|01 의 계정 열(auth_user_id)|DENY:42501:permission denied for table members
set role gym_admin_read; select auth_user_id from app.members; reset role;
\warn CHECK|P22|gym_admin_read|06 결정 열(admin_id)|DENY:42501:permission denied for table join_requests
set role gym_admin_read; select admin_id from app.join_requests; reset role;
\warn CHECK|P23|gym_admin_read|06 수정(조회 소유자는 읽기 전용)|DENY:42501:permission denied for table join_requests
set role gym_admin_read; update app.join_requests set status = 'approved' where false; reset role;
\warn CHECK|P24|gym_admin_read|21 조회(관리자는 개인 내역 접근 불가, 06:152)|DENY:42501:permission denied for table notifications
set role gym_admin_read; select count(member_id) from app.notifications; reset role;
\warn CHECK|P25|gym_admin_grant|05 기본 정보 수정(잠금 열만)|DENY:42501:permission denied for table centers
set role gym_admin_grant; update app.centers set name = 'x' where false; reset role;
\warn CHECK|P26|gym_admin_grant|04 삭제(회수는 revoked_at 만)|DENY:42501:permission denied for table center_admins
set role gym_admin_grant; delete from app.center_admins where false; reset role;
\warn CHECK|P27|gym_admin_grant|04 의 auth_user_id 수정(FK 해제는 계정 정리 경로)|DENY:42501:permission denied for table center_admins
set role gym_admin_grant; update app.center_admins set auth_user_id = null where false; reset role;
\warn CHECK|P28|gym_center_provision|04 조회(센터 운영 담당은 권한 표 없음)|DENY:42501:permission denied for table center_admins
set role gym_center_provision; select count(id) from app.center_admins; reset role;
\warn CHECK|P29|gym_center_provision|05 삭제(센터 보존)|DENY:42501:permission denied for table centers
set role gym_center_provision; delete from app.centers where false; reset role;
\warn CHECK|P30|gym_signup|auth_phone_confirmed(작업 3 의견: 미사용 EXECUTE 회수)|DENY:42501:permission denied for function auth_phone_confirmed
set role gym_signup; select private.auth_phone_confirmed(:'U1'); reset role;
\warn CHECK|P31|gym_signup|가입이 쓰는 판정 래퍼(auth_has_other_login)는 유지(없는 계정 false)|ALLOW:false
set role gym_signup; select private.auth_has_other_login(:'U1')::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P32|gym_member_read|요청 문맥 없이 정책용 함수 has_member_session(검사 실패는 false)|ALLOW:false
set role gym_member_read; select private.has_member_session()::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P33|gym_admin_read|요청 문맥 없이 정책용 함수 is_session_admin|ALLOW:false
set role gym_admin_read; select private.is_session_admin(:'C3')::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|P34|gym_member_write|05 조회(개인 변경 소유자는 센터 없음)|DENY:42501:permission denied for table centers
set role gym_member_write; select count(id) from app.centers; reset role;
\warn CHECK|P35|gym_member_read|관리자 정책용 함수 is_session_admin(관리자 조회 소유자 전용)|DENY:42501:permission denied for function is_session_admin
set role gym_member_read; select private.is_session_admin(:'C3'); reset role;
\warn CHECK|P36|service_role|05 조회(스키마 권한 없음)|DENY:42501:permission denied for schema app
set role service_role; select count(*) from app.centers; reset role;

-- =====================================================================================
\warn SECTION|O|gym_op_center·gym_op_admin|O2·O3 계약과 04→31 RESTRICT(한 거래, 롤백)
-- =====================================================================================
begin;
insert into auth.users (id, aud, role, phone, phone_confirmed_at, email, email_change, raw_app_meta_data) values
  (:'UA1', 'authenticated', 'authenticated', :'PA1', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'UA3', 'authenticated', 'authenticated', :'PA3', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"]}'),
  (:'UA4', 'authenticated', 'authenticated', :'PA4', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}'),
  (:'UA5', 'authenticated', 'authenticated', :'PA5', pg_catalog.now(), null, '', '{"provider":"phone","providers":["phone"],"gym_admin":true}');
set local role gym_signup;
insert into private.accounts (auth_user_id) values (:'UA4');
reset role;
set local role gym_deploy;
create policy gtj4_o_members_insert on app.members for insert to gym_deploy with check (true);
insert into app.members (id, auth_user_id, phone, name, birth_date, gender) values (:'NA4', :'UA4', :'PA4', '회원관리', '1990-01-01', 'male');
drop policy gtj4_o_members_insert on app.members;
create policy gtj4_o_deletions_insert on private.account_deletions for insert to gym_deploy with check (true);
insert into private.account_deletions (auth_user_id, requested_at, next_retry_at, reason) values (:'UA5', pg_catalog.now(), pg_catalog.now(), 'incomplete');
drop policy gtj4_o_deletions_insert on private.account_deletions;
reset role;

\warn CHECK|O01|gym_op_center|provision_center(새 C, 기본 정보와 설정) → C|ALLOW:00000000-0000-4000-8000-000000494101
set local role gym_op_center; select private.provision_center(:'CO1', 'gtj4 운영', '운영로 1', '02-000-4991', '평일 07~23', '운영 시험', 10080, 60, 180, 120, 5)::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|O02|postgres|05 한 행·11 설정 다섯 값·updated_at = created_at(두 표)|ALLOW:1|10080|60|180|120|5|true|true
select (select count(*) from app.centers where id = :'CO1') || '|' ||
       (select open_before_min || '|' || book_before_min || '|' || cancel_before_min || '|' || remind_before_min || '|' || wait_capacity
          from app.center_settings where center_id = :'CO1') || '|' ||
       (select (updated_at = created_at)::text from app.centers where id = :'CO1') || '|' ||
       (select (updated_at = created_at)::text from app.center_settings where center_id = :'CO1') as n \gset
\warn ROWS|:n
select updated_at::text as co1_upd from app.centers where id = :'CO1' \gset
\warn CHECK|O03|gym_op_center|같은 C·같은 값 재호출은 그대로 C, 행·updated_at 불변|ALLOW:00000000-0000-4000-8000-000000494101|1|true
set local role gym_op_center; select private.provision_center(:'CO1', 'gtj4 운영', '운영로 1', '02-000-4991', '평일 07~23', '운영 시험', 10080, 60, 180, 120, 5)::text as n1 \gset
reset role;
select :'n1' || '|' || (select count(*) from app.centers where id = :'CO1') || '|' || (select (updated_at::text = :'co1_upd')::text from app.centers where id = :'CO1') as n \gset
\warn ROWS|:n
savepoint o4;
\warn CHECK|O04|gym_op_center|같은 C·다른 이름(STATE_CHANGED)|DENY:GT409:STATE_CHANGED
set local role gym_op_center; select private.provision_center(:'CO1', 'gtj4 다른이름', '운영로 1', '02-000-4991', '평일 07~23', '운영 시험', 10080, 60, 180, 120, 5);
rollback to savepoint o4;
\warn CHECK|O05|gym_op_center|같은 C·다른 설정(STATE_CHANGED)|DENY:GT409:STATE_CHANGED
set local role gym_op_center; select private.provision_center(:'CO1', 'gtj4 운영', '운영로 1', '02-000-4991', '평일 07~23', '운영 시험', 10080, 60, 180, 120, 6);
rollback to savepoint o4;
\warn CHECK|O06|gym_op_center|공백 이름(INVALID_INPUT)|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.provision_center(:'CO2', '   ', '운영로 2', '02', '평일', '설명', 10080, 60, 180, 120, 5);
rollback to savepoint o4;
\warn CHECK|O07|gym_op_center|필수 값 NULL(주소)|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.provision_center(:'CO2', 'gtj4 둘', null, '02', '평일', '설명', 10080, 60, 180, 120, 5);
rollback to savepoint o4;
\warn CHECK|O08|gym_op_center|알림 0분(remind_before_min ≥ 1, 07:296 0분 금지)|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.provision_center(:'CO2', 'gtj4 둘', '운영로 2', '02', '평일', '설명', 10080, 60, 180, 0, 5);
rollback to savepoint o4;
\warn CHECK|O09|gym_op_center|오픈 ≤ 예약 마감 분(open_before_min > book_before_min)|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.provision_center(:'CO2', 'gtj4 둘', '운영로 2', '02', '평일', '설명', 60, 60, 180, 120, 5);
rollback to savepoint o4;
\warn CHECK|O10|gym_op_center|음수 대기 정원|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.provision_center(:'CO2', 'gtj4 둘', '운영로 2', '02', '평일', '설명', 10080, 60, 180, 120, -1);
rollback to savepoint o4;
\warn CHECK|O11|postgres|거절 뒤 CO2 의 05·11 행|ALLOW:0|0
select (select count(*) from app.centers where id = :'CO2') || '|' || (select count(*) from app.center_settings where center_id = :'CO2') as n \gset
\warn ROWS|:n
\warn CHECK|O12|gym_op_center|edit_center(기본 정보 교체) → C, 값 반영·updated_at 갱신·설정 불변|ALLOW:00000000-0000-4000-8000-000000494101|true|true|true
set local role gym_op_center; select private.edit_center(:'CO1', 'gtj4 운영2', '운영로 11', '02-000-4992', '주말 10~18', '바뀐 설명')::text as n1 \gset
reset role;
select :'n1' || '|' || (select (name = 'gtj4 운영2' and address = '운영로 11' and phone = '02-000-4992' and opening_hours = '주말 10~18' and description = '바뀐 설명')::text
                          from app.centers where id = :'CO1')
       || '|' || (select (updated_at > created_at)::text from app.centers where id = :'CO1')
       || '|' || (select (remind_before_min = 120 and wait_capacity = 5)::text from app.center_settings where center_id = :'CO1') as n \gset
\warn ROWS|:n
select updated_at::text as co1_upd from app.centers where id = :'CO1' \gset
\warn CHECK|O13|gym_op_center|edit_center 같은 값은 그대로(updated_at 불변)|ALLOW:true
set local role gym_op_center; select private.edit_center(:'CO1', 'gtj4 운영2', '운영로 11', '02-000-4992', '주말 10~18', '바뀐 설명') \g /dev/null
reset role;
select (updated_at::text = :'co1_upd')::text as n from app.centers where id = :'CO1' \gset
\warn ROWS|:n
savepoint o14;
\warn CHECK|O14|gym_op_center|없는 수정 대상(INVALID_INPUT)|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.edit_center(:'CX', 'x', 'x', 'x', 'x', 'x');
rollback to savepoint o14;
\warn CHECK|O15|gym_op_center|edit_center 공백 이름|DENY:GT400:INVALID_INPUT
set local role gym_op_center; select private.edit_center(:'CO1', ' ', 'x', 'x', 'x', 'x');
rollback to savepoint o14;

\warn CHECK|O16|gym_op_admin|grant_admin(관리 표시 있는 계정 UA1, CO1, AO1) → A|ALLOW:00000000-0000-4000-8000-000000495101
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA1', :'AO1')::text as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|O17|postgres|04 한 행(C·U·부여 시각·미회수)·31 행(04 의 Auth FK 대리)·updated_at = created_at|ALLOW:1|1|true
select (select count(*) from app.center_admins where id = :'AO1' and center_id = :'CO1' and auth_user_id = :'UA1' and granted_at is not null and revoked_at is null)
       || '|' || (select count(*) from private.accounts where auth_user_id = :'UA1')
       || '|' || (select (updated_at = created_at)::text from app.center_admins where id = :'AO1') as n \gset
\warn ROWS|:n
\warn CHECK|O18|gym_op_admin|같은 A·같은 (C,U) 재호출은 그대로 A, 04 한 행|ALLOW:00000000-0000-4000-8000-000000495101|1
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA1', :'AO1')::text as n1 \gset
reset role;
select :'n1' || '|' || (select count(*) from app.center_admins where center_id = :'CO1' and auth_user_id = :'UA1') as n \gset
\warn ROWS|:n
savepoint o19;
\warn CHECK|O19|gym_op_admin|같은 C·U 의 중복 유효 부여(새 A, STATE_CHANGED)|DENY:GT409:STATE_CHANGED
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA1', :'AO2');
rollback to savepoint o19;
\warn CHECK|O20|gym_op_admin|같은 U·다른 C(CO3) 부여는 허용|ALLOW:00000000-0000-4000-8000-000000495103
set local role gym_op_center; select private.provision_center(:'CO3', 'gtj4 운영3', '운영로 3', '02', '평일', '설명', 10080, 60, 180, 120, 5) \g /dev/null
reset role;
set local role gym_op_admin; select private.grant_admin(:'CO3', :'UA1', :'AO3')::text as n \gset
reset role;
\warn ROWS|:n
savepoint o21;
\warn CHECK|O21|gym_op_admin|관리 표시 없는 계정(UA3)|DENY:GT409:STATE_CHANGED
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA3', :'AO4');
rollback to savepoint o21;
\warn CHECK|O22|gym_op_admin|회원(01) 계정 UA4(관리 표시 있음, U 잠금 뒤 01 재검사)|DENY:GT409:STATE_CHANGED
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA4', :'AO5');
rollback to savepoint o21;
\warn CHECK|O23|gym_op_admin|27 삭제 대기 계정 UA5|DENY:GT409:STATE_CHANGED
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA5', :'AO6');
rollback to savepoint o21;
\warn CHECK|O24|gym_op_admin|없는 센터(INVALID_INPUT)|DENY:GT400:INVALID_INPUT
set local role gym_op_admin; select private.grant_admin(:'CX', :'UA1', :'AO7');
rollback to savepoint o21;
\warn CHECK|O25|gym_op_admin|NULL 인자|DENY:GT400:INVALID_INPUT
set local role gym_op_admin; select private.grant_admin(:'CO1', null, :'AO7');
rollback to savepoint o21;
\warn CHECK|O26|gym_op_admin|같은 A(AO1)를 다른 C 로(STATE_CHANGED)|DENY:GT409:STATE_CHANGED
set local role gym_op_admin; select private.grant_admin(:'CO3', :'UA1', :'AO1');
rollback to savepoint o21;
\warn CHECK|O27|postgres|거절 뒤 UA3·UA4·UA5 의 04 행과 UA3·UA5 의 31 행(31 쓰기도 되돌림)|ALLOW:0|0|0|0|0
select (select count(*) from app.center_admins where auth_user_id = :'UA3') || '|' || (select count(*) from app.center_admins where auth_user_id = :'UA4')
       || '|' || (select count(*) from app.center_admins where auth_user_id = :'UA5')
       || '|' || (select count(*) from private.accounts where auth_user_id = :'UA3') || '|' || (select count(*) from private.accounts where auth_user_id = :'UA5') as n \gset
\warn ROWS|:n
\warn CHECK|O28|gym_op_admin|revoke_admin(CO1, AO1) → A, revoked_at ≥ granted_at|ALLOW:00000000-0000-4000-8000-000000495101|true
set local role gym_op_admin; select private.revoke_admin(:'CO1', :'AO1')::text as n1 \gset
reset role;
select :'n1' || '|' || (select (revoked_at is not null and revoked_at >= granted_at)::text from app.center_admins where id = :'AO1') as n \gset
\warn ROWS|:n
select revoked_at::text as ao1_rev from app.center_admins where id = :'AO1' \gset
\warn CHECK|O29|gym_op_admin|회수 재호출은 그대로 A(revoked_at 불변)|ALLOW:00000000-0000-4000-8000-000000495101|true
set local role gym_op_admin; select private.revoke_admin(:'CO1', :'AO1')::text as n1 \gset
reset role;
select :'n1' || '|' || (select (revoked_at::text = :'ao1_rev')::text from app.center_admins where id = :'AO1') as n \gset
\warn ROWS|:n
savepoint o30;
\warn CHECK|O30|gym_op_admin|다른 C 로 회수(없는 대상)|DENY:GT400:INVALID_INPUT
set local role gym_op_admin; select private.revoke_admin(:'CO3', :'AO1');
rollback to savepoint o30;
\warn CHECK|O31|gym_op_admin|없는 A 회수|DENY:GT400:INVALID_INPUT
set local role gym_op_admin; select private.revoke_admin(:'CO1', :'AO8');
rollback to savepoint o30;
\warn CHECK|O32|gym_op_admin|회수 뒤 재부여는 새 A(AO8), (CO1,UA1) 행 2·유효 1|ALLOW:00000000-0000-4000-8000-000000495108|2|1
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA1', :'AO8')::text as n1 \gset
reset role;
select :'n1' || '|' || (select count(*) from app.center_admins where center_id = :'CO1' and auth_user_id = :'UA1')
       || '|' || (select count(*) from app.center_admins where center_id = :'CO1' and auth_user_id = :'UA1' and revoked_at is null) as n \gset
\warn ROWS|:n
savepoint o33;
\warn CHECK|O33|gym_op_admin|회수된 옛 A(AO1)로 다시 부여(STATE_CHANGED, 재부여는 새 A)|DENY:GT409:STATE_CHANGED
set local role gym_op_admin; select private.grant_admin(:'CO1', :'UA1', :'AO1');
rollback to savepoint o33;
\warn CHECK|O34|gym_admin_grant|04 회수 취소(revoked_at NULL 로) 직접 시도: 정책 WITH CHECK(회수는 NULL → 값만)|DENY:42501:new row violates row-level security policy
set local role gym_admin_grant; update app.center_admins set revoked_at = null where id = :'AO8';
rollback to savepoint o33;
\warn CHECK|O35|gym_admin_grant|05 잠금 권한으로 값 변경 시도(WITH CHECK false)|DENY:42501:new row violates row-level security policy
set local role gym_admin_grant; update app.centers set id = id where id = :'CO1';
rollback to savepoint o33;
\warn CHECK|O36|gym_admin_grant|05 잠금(FOR NO KEY UPDATE)은 허용|ALLOW:1
set local role gym_admin_grant; select count(*) as n from (select id from app.centers where id = :'CO1' for no key update) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|O37|postgres|04 가 참조하는 계정의 auth.users 삭제(31 CASCADE 가 04 RESTRICT 에 막힘, 08:71)|DENY:23503:center_admins_auth_user_id_fkey
delete from auth.users where id = :'UA1';
rollback to savepoint o33;
\warn CHECK|O38|postgres|삭제 거절 뒤 UA1 계정·31·04 유지|ALLOW:1|1|3
select (select count(*) from auth.users where id = :'UA1') || '|' || (select count(*) from private.accounts where auth_user_id = :'UA1')
       || '|' || (select count(*) from app.center_admins where auth_user_id = :'UA1') as n \gset
\warn ROWS|:n
\warn CHECK|O39|gym_op_admin|D1 회수 뒤(04 granted_at 은 INSERT 만, SELECT 없음)에도 revoke_admin(CO3, AO3)·grant_admin(CO3, UA1, 새 AO9)·revoke_admin(CO3, AO9) 성공(결정 20)|ALLOW:false|true|00000000-0000-4000-8000-000000495103|00000000-0000-4000-8000-000000495109|00000000-0000-4000-8000-000000495109
select has_column_privilege('gym_admin_grant', 'app.center_admins', 'granted_at', 'SELECT')::text as p1,
       has_column_privilege('gym_admin_grant', 'app.center_admins', 'granted_at', 'INSERT')::text as p2 \gset
set local role gym_op_admin;
select private.revoke_admin(:'CO3', :'AO3')::text as n1 \gset
select private.grant_admin(:'CO3', :'UA1', :'AO9')::text as n2 \gset
select private.revoke_admin(:'CO3', :'AO9')::text as n3 \gset
reset role;
select :'p1' || '|' || :'p2' || '|' || :'n1' || '|' || :'n2' || '|' || :'n3' as n \gset
\warn ROWS|:n
rollback;

-- =====================================================================================
\warn SECTION|S|authenticated|05 search_centers 계약(한 거래, 롤백)
-- =====================================================================================
begin;
\ir j4-setup.sql
select pg_temp.gtj4_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
\warn CHECK|S01|authenticated|회원 N1 05(query 생략) = 전체 센터를 name COLLATE "C"·C 순(서버 고정 정렬)|ALLOW:true|true
set local role authenticated; select api.search_centers(null)::text as jtxt \gset
reset role;
select ((select array_agg(e->>'center_id' order by o) from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o))
        = (select array_agg(id::text order by name collate "C", id) from app.centers))::text || '|' || ((:'jtxt')::jsonb->>'ok') as n \gset
\warn ROWS|:n
\warn CHECK|S02|authenticated|N1 05('gtj4'): 대소문자 무시 부분 일치, 대문자 이름 먼저, 같은 이름은 C 순, 상태 active·pending·표시 rejected·none(해제·표시 종료)|ALLOW:4006:none,4004:pending,4005:rejected,4008:active,4009:pending,4003:active,4007:none
set local role authenticated; select api.search_centers('gtj4')::text as jtxt \gset
reset role;
select string_agg(right(e->>'center_id', 4) || ':' || (e->>'status'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|S03|authenticated|N1 05('동명'): 동명 센터는 C 순(T02)|ALLOW:4004:pending,4005:rejected
set local role authenticated; select api.search_centers('동명')::text as jtxt \gset
reset role;
select string_agg(right(e->>'center_id', 4) || ':' || (e->>'status'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|S04|authenticated|앞뒤 공백·대소문자 섞인 검색어(' gTJ4 동명 ')는 S03 과 같음|ALLOW:4004:pending,4005:rejected
set local role authenticated; select api.search_centers(' gTJ4 동명 ')::text as jtxt \gset
reset role;
select string_agg(right(e->>'center_id', 4) || ':' || (e->>'status'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|S05|authenticated|일치 없는 검색어는 빈 성공|ALLOW:OK:[]
set local role authenticated; select :E as n from (select api.search_centers('gtj4-없는-센터') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|S06|authenticated|공백 검색어는 전체(S01 과 같은 목록)|ALLOW:true
set local role authenticated; select api.search_centers('   ')::text as jtxt \gset
reset role;
select ((select array_agg(e->>'center_id' order by o) from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o))
        = (select array_agg(id::text order by name collate "C", id) from app.centers))::text as n \gset
\warn ROWS|:n
\warn CHECK|S07|authenticated|05 항목 키(07:169 Center + status)와 C3 기본 정보 값|ALLOW:address,center_id,description,name,opening_hours,phone,status|gtj4 하늘|시험로 3|02-000-4903|평일 09~21|시험 센터 3
set local role authenticated; select api.search_centers('하늘')::text as jtxt \gset
reset role;
select (select string_agg(k, ',' order by k) from jsonb_object_keys((:'jtxt')::jsonb->'data'->0) k) || '|' ||
       ((:'jtxt')::jsonb->'data'->0->>'name') || '|' || ((:'jtxt')::jsonb->'data'->0->>'address') || '|' ||
       ((:'jtxt')::jsonb->'data'->0->>'phone') || '|' || ((:'jtxt')::jsonb->'data'->0->>'opening_hours') || '|' ||
       ((:'jtxt')::jsonb->'data'->0->>'description') as n \gset
\warn ROWS|:n
-- T02 페이지 경계(의견 O1, 부분 입증): 05 는 아직 초기 전체 목록뿐이라(07:28 페이지 버전 전) 07:28 의 커서 규칙
-- "마지막 (name,C) 초과부터 같은 순으로 다음 페이지"를 05 결과와 같은 정렬 키 (name COLLATE "C", C) 로 모의한다.
\warn CHECK|S14|authenticated|05(query 생략) 전체 목록의 모든 경계 k(첫·끝 포함)에서 커서 (name COLLATE "C", C) 초과로 이어 읽은 나머지 = 목록의 k 뒤 부분(누락·중복 0)|ALLOW:true|0
set local role authenticated; select api.search_centers(null)::text as jtxt \gset
reset role;
with arr as (select e->>'center_id' as cid, e->>'name' as nm, o from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o))
select (count(*) >= 2)::text || '|' ||
       count(*) filter (where (select array_agg(c.id::text order by c.name collate "C", c.id) from app.centers c
                                where (c.name collate "C", c.id) > (a.nm collate "C", a.cid::uuid))
                              is distinct from (select array_agg(b.cid order by b.o) from arr b where b.o > a.o)) as n
  from arr a \gset
\warn ROWS|:n
\warn CHECK|S15|authenticated|05('gtj4') 목록의 모든 경계에서 같은 검색 조건·커서로 이어 읽은 나머지 = 목록의 k 뒤 부분(동명 C4·C5 사이 경계 포함)|ALLOW:7|0
set local role authenticated; select api.search_centers('gtj4')::text as jtxt \gset
reset role;
with arr as (select e->>'center_id' as cid, e->>'name' as nm, o from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o))
select count(*) || '|' ||
       count(*) filter (where (select array_agg(c.id::text order by c.name collate "C", c.id) from app.centers c
                                where strpos(lower(c.name), 'gtj4') > 0 and (c.name collate "C", c.id) > (a.nm collate "C", a.cid::uuid))
                              is distinct from (select array_agg(b.cid order by b.o) from arr b where b.o > a.o)) as n
  from arr a \gset
\warn ROWS|:n
\warn CHECK|S16|authenticated|페이지 크기 2 모의('gtj4'): 첫 페이지(커서 없음)·중간·끝 페이지, 끝 뒤 다음 페이지 0건(다음 커서 null), 첫 경계가 동명 C4·C5 사이, 이어 붙이면 05 전체와 같음|ALLOW:4006,4004/4005,4008/4009,4003/4007|0|4004|4005|true
with recursive src as (select c.id, c.name from app.centers c where strpos(lower(c.name), 'gtj4') > 0),
pg(no, ids, lname, lid) as (
  select 1, f.ids, f.ids_n[array_length(f.ids_n, 1)], f.ids[array_length(f.ids, 1)]
    from (select array_agg(s.id order by s.name collate "C", s.id) as ids, array_agg(s.name order by s.name collate "C", s.id) as ids_n
            from (select * from src order by name collate "C", id limit 2) s) f
  union all
  select pg.no + 1, f.ids, f.ids_n[array_length(f.ids_n, 1)], f.ids[array_length(f.ids, 1)]
    from pg, lateral (select array_agg(s.id order by s.name collate "C", s.id) as ids, array_agg(s.name order by s.name collate "C", s.id) as ids_n
                        from (select * from src s2 where (s2.name collate "C", s2.id) > (pg.lname collate "C", pg.lid)
                               order by s2.name collate "C", s2.id limit 2) s) f
   where f.ids is not null)
select (select string_agg((select string_agg(right(i::text, 4), ',' order by o) from unnest(p.ids) with ordinality u(i, o)), '/' order by p.no) from pg p) || '|' ||
       (select count(*) from src s where (s.name collate "C", s.id) > (select p.lname collate "C", p.lid from pg p order by p.no desc limit 1)) || '|' ||
       (select right(p.lid::text, 4) from pg p where p.no = 1) || '|' || (select right(p.ids[1]::text, 4) from pg p where p.no = 2) || '|' ||
       ((select array_agg(i::text order by p.no, o) from pg p, unnest(p.ids) with ordinality u(i, o))
         = (select array_agg(e->>'center_id' order by o) from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o)))::text as n \gset
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U2', :'S2', 'otp', 5) \g /dev/null
\warn CHECK|S08|authenticated|다른 회원 N2 의 05('gtj4'): N1 의 신청·등록은 보이지 않고 자기 C3 pending 만|ALLOW:4006:none,4004:none,4005:none,4008:none,4009:none,4003:pending,4007:none
set local role authenticated; select api.search_centers('gtj4')::text as jtxt \gset
reset role;
select string_agg(right(e->>'center_id', 4) || ':' || (e->>'status'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U4', :'S4', 'otp', 5) \g /dev/null
\warn CHECK|S09|authenticated|미완료 U4 의 05(T01 검색 거절)|ALLOW:ERR:SIGNUP_INCOMPLETE:false
set local role authenticated; select :E as n from (select api.search_centers(null) j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U5', :'S5', 'otp', 5) \g /dev/null
\warn CHECK|S10|authenticated|관리자 전용 U5(관리 표시·유효 A)의 05|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.search_centers(null) j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U9', :'S9', 'otp', 5) \g /dev/null
\warn CHECK|S11|authenticated|04 매핑만 있는 U9(관리 표시 없음, 유효 A)의 05|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.search_centers(null) j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U1', :'SX', 'otp', 5) \g /dev/null
\warn CHECK|S12|authenticated|없는 세션(SX)의 05|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.search_centers(null) j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(null, null, 'none', 0) \g /dev/null
\warn CHECK|S13|authenticated|요청 문맥 없음의 05|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.search_centers(null) j) x \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|M|authenticated|09 list_my_centers 계약(같은 거래)
-- =====================================================================================
select pg_temp.gtj4_claims(:'U2', :'S2', 'otp', 5) \g /dev/null
\warn CHECK|M01|authenticated|등록 없는 N2 의 09: active 빈 배열, C3 pending 카드 한 장, globalUnread false, today = 서버 한국 날짜|ALLOW:OK:{"active": [], "requests": [{"name": "gtj4 하늘", "status": "pending", "center_id": "00000000-0000-4000-8000-000000494003", "join_request_id": "00000000-0000-4000-8000-000000496021"}], "global_unread": false}|true
set local role authenticated; select api.list_my_centers()::text as jtxt \gset
reset role;
select 'OK:' || (((:'jtxt')::jsonb->'data') - 'today')::text || '|' ||
       (((:'jtxt')::jsonb->'data'->>'today') = to_char((clock_timestamp() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'))::text as n \gset
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
\warn CHECK|M02|authenticated|N1 의 09 active: 표시 순서(C8=1, C3=2), 센터별 30일 미만 일반 미읽음(C3 true, C8 은 읽음·31일·registration 만이라 false)|ALLOW:4008:false,4003:true
set local role authenticated; select api.list_my_centers()::text as jtxt \gset
reset role;
select string_agg(right(e->>'center_id', 4) || ':' || (e->>'has_unread'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data'->'active') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|M03|authenticated|N1 의 09 requests: 신청 최신순·같은 시각은 J 순, pending·표시 중 rejected 만(표시 종료·approved 제외), 카드 이름은 센터명|ALLOW:6002:4005:rejected:gtj4 동명,6001:4004:pending:gtj4 동명,6009:4009:pending:gtj4 아홉
select string_agg(right(e->>'join_request_id', 4) || ':' || right(e->>'center_id', 4) || ':' || (e->>'status') || ':' || (e->>'name'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data'->'requests') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|M04|authenticated|N1 globalUnread(30일 미만 registration 미읽음) true, today 형식과 값|ALLOW:true|true
select ((:'jtxt')::jsonb->'data'->>'global_unread') || '|' ||
       (((:'jtxt')::jsonb->'data'->>'today') = to_char((clock_timestamp() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD')
        and ((:'jtxt')::jsonb->'data'->>'today') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')::text as n \gset
\warn ROWS|:n
\warn CHECK|M05|authenticated|09 키: 최상위·active 항목(Center+hasUnread)·request 카드(Card)|ALLOW:active,global_unread,requests,today|address,center_id,description,has_unread,name,opening_hours,phone|center_id,join_request_id,name,status
select (select string_agg(k, ',' order by k) from jsonb_object_keys((:'jtxt')::jsonb->'data') k) || '|' ||
       (select string_agg(k, ',' order by k) from jsonb_object_keys((:'jtxt')::jsonb->'data'->'active'->0) k) || '|' ||
       (select string_agg(k, ',' order by k) from jsonb_object_keys((:'jtxt')::jsonb->'data'->'requests'->0) k) as n \gset
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U3', :'S3', 'otp', 5) \g /dev/null
\warn CHECK|M06|authenticated|N3 의 09: registration 읽음·31일 지난 disconnected 미읽음은 globalUnread false|ALLOW:OK:{"active": [], "requests": [{"name": "gtj4 하늘", "status": "pending", "center_id": "00000000-0000-4000-8000-000000494003", "join_request_id": "00000000-0000-4000-8000-000000496031"}], "global_unread": false}
set local role authenticated; select 'OK:' || ((api.list_my_centers()->'data') - 'today')::text as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U4', :'S4', 'otp', 5) \g /dev/null
\warn CHECK|M07|authenticated|미완료 U4 의 09|ALLOW:ERR:SIGNUP_INCOMPLETE:false
set local role authenticated; select :E as n from (select api.list_my_centers() j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U5', :'S5', 'otp', 5) \g /dev/null
\warn CHECK|M08|authenticated|관리자 전용 U5 의 09|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_my_centers() j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U8', :'S8', 'otp', 5) \g /dev/null
\warn CHECK|M09|authenticated|회수된 A 매핑만 있는 U8(관리 표시 없음)의 09|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_my_centers() j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U1', :'SX', 'otp', 5) \g /dev/null
\warn CHECK|M10|authenticated|없는 세션의 09|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.list_my_centers() j) x \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|RM|gym_member_read|회원 조회 정책의 행 경계(요청 문맥을 둔 채 소유자 역할로 직접 전환, 같은 거래)
-- =====================================================================================
select pg_temp.gtj4_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
\warn CHECK|RM01|gym_member_read|N1 문맥: 05 는 모든 센터의 기본 열(등록 전에도, 06:118)|ALLOW:true
select count(*) as allc from app.centers \gset
set local role gym_member_read; select (count(id) = :allc)::text as n from app.centers \gset
reset role;
\warn ROWS|:n
\warn CHECK|RM02|gym_member_read|N1 문맥: 06 은 본인 pending·표시 중 rejected 만(표시 종료·approved·타인 제외)|ALLOW:6001,6002,6009
set local role gym_member_read; select string_agg(right(id::text, 4), ',' order by id) as n from app.join_requests \gset
reset role;
\warn ROWS|:n
\warn CHECK|RM03|gym_member_read|N1 문맥: 08 은 본인 active 만(해제 제외)|ALLOW:c3=2,c8=1
set local role gym_member_read; select string_agg('c' || right(center_id::text, 1) || '=' || sort_order, ',' order by center_id) as n from app.center_members \gset
reset role;
\warn ROWS|:n
\warn CHECK|RM04|gym_member_read|N1 문맥: 21 은 본인·30일 미만·(등록 C 또는 registration·disconnected)만(31일·해제 센터 C7·타인 제외, 06:123)|ALLOW:c3=class_cancelled,c8=class_cancelled,c8=registration
set local role gym_member_read; select string_agg('c' || right(center_id::text, 1) || '=' || kind, ',' order by center_id, kind) as n from app.notifications \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(null, null, 'none', 0) \g /dev/null
\warn CHECK|RM05|gym_member_read|요청 문맥 없음: 05·06·08·21 모두 0행|ALLOW:0|0|0|0
set local role gym_member_read;
select (select count(id) from app.centers) || '|' || (select count(id) from app.join_requests) || '|' ||
       (select count(member_id) from app.center_members) || '|' || (select count(member_id) from app.notifications) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U5', :'S5', 'otp', 5) \g /dev/null
\warn CHECK|RM06|gym_member_read|관리자 전용 U5 문맥: 05·06·08·21 모두 0행(회원 아님)|ALLOW:0|0|0|0
set local role gym_member_read;
select (select count(id) from app.centers) || '|' || (select count(id) from app.join_requests) || '|' ||
       (select count(member_id) from app.center_members) || '|' || (select count(member_id) from app.notifications) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U2', :'S2', 'otp', 5) \g /dev/null
\warn CHECK|RM07|gym_member_read|N2 문맥에서 N1 행을 명시 조회(06·08·21): 0행|ALLOW:0|0|0
set local role gym_member_read;
select (select count(id) from app.join_requests where member_id = :'N1') || '|' || (select count(member_id) from app.center_members where member_id = :'N1')
       || '|' || (select count(member_id) from app.notifications where member_id = :'N1') as n \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|A|authenticated|X3 list_join_requests 계약(같은 거래)
-- =====================================================================================
select pg_temp.gtj4_claims(:'U5', :'S5', 'none', 0) \g /dev/null
\warn CHECK|A01|authenticated|C3 유효 A 의 X3(C3): pending 만 신청 시각·J 순, 동의 여부, 현재 프로필·번호|ALLOW:6021:true:나래:1999-02-02:male:821000004902,6031:false:다솜:1998-03-03:female:821000004903
set local role authenticated; select api.list_join_requests(:'C3')::text as jtxt \gset
reset role;
select string_agg(right(e->>'join_request_id', 4) || ':' || (e->>'consented') || ':' || (e->>'name') || ':' || (e->>'birth_date') || ':' ||
                  (e->>'gender') || ':' || (e->>'phone'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|A02|authenticated|profileVersion = SHA-256(C,J,이름,생일,성별,번호) 16진 64자, 항목 키(07:303)|ALLOW:true|true|birth_date,consented,gender,join_request_id,name,phone,profile_version
select bool_and((e->>'profile_version') = encode(sha256(convert_to(jsonb_build_object('center_id', :'C3'::uuid, 'join_request_id', (e->>'join_request_id')::uuid,
          'name', e->>'name', 'birth_date', e->>'birth_date', 'gender', e->>'gender', 'phone', e->>'phone')::text, 'UTF8')), 'hex'))::text || '|' ||
       bool_and((e->>'profile_version') ~ '^[0-9a-f]{64}$')::text || '|' ||
       (select string_agg(k, ',' order by k) from jsonb_object_keys((:'jtxt')::jsonb->'data'->0) k) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') e \gset
\warn ROWS|:n
\warn CHECK|A03|authenticated|C3 의 A 로 타 센터 C4 의 X3(T05 타 센터 A 거절)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C4') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|A04|authenticated|없는 센터의 X3|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'CX') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|A05|authenticated|X3 의 C 누락(NULL)|ALLOW:ERR:INVALID_INPUT:false
set local role authenticated; select :E as n from (select api.list_join_requests(null) j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U6', :'S6', 'none', 0) \g /dev/null
\warn CHECK|A06|authenticated|C4 의 A 로 X3(C4): N1 의 pending(동의 있음)|ALLOW:6001:true:가람:2000-01-01:female:821000004901
set local role authenticated; select api.list_join_requests(:'C4')::text as jtxt \gset
reset role;
select string_agg(right(e->>'join_request_id', 4) || ':' || (e->>'consented') || ':' || (e->>'name') || ':' || (e->>'birth_date') || ':' ||
                  (e->>'gender') || ':' || (e->>'phone'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
\warn CHECK|A07|authenticated|C5 의 A 로 X3(C5): rejected 만 있어 빈 성공|ALLOW:OK:[]
set local role authenticated; select :E as n from (select api.list_join_requests(:'C5') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U7', :'S7', 'none', 0) \g /dev/null
\warn CHECK|A08|authenticated|회수된 A(U7)의 X3(C3)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C3') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U9', :'S9', 'none', 0) \g /dev/null
\warn CHECK|A09|authenticated|관리 표시 없이 유효 A 만 있는 U9 의 X3(C3): 허용(표시가 아니라 04 로 판정, 06:23)|ALLOW:2
set local role authenticated; select jsonb_array_length(api.list_join_requests(:'C3')->'data')::text as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U8', :'S8', 'none', 0) \g /dev/null
\warn CHECK|A10|authenticated|회수된 A 만 있는 U8 의 X3(C3)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C3') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U1', :'S1', 'otp', 5) \g /dev/null
\warn CHECK|A11|authenticated|회원 N1 의 X3(C3)(회원은 관리자 호출 불가)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C3') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U4', :'S4', 'otp', 5) \g /dev/null
\warn CHECK|A12|authenticated|미완료 U4 의 X3(C3)|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C3') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U5', :'SX', 'none', 0) \g /dev/null
\warn CHECK|A13|authenticated|없는 세션의 X3(C3)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C3') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U5', :'S5', 'none', 0) \g /dev/null
\warn CHECK|A14|authenticated|신청자 프로필이 바뀌면 profileVersion 도 바뀜(같은 프로필 재조회는 같음)|ALLOW:same|changed
set local role authenticated; select (api.list_join_requests(:'C3')->'data'->0->>'profile_version') as pv1 \gset
select (api.list_join_requests(:'C3')->'data'->0->>'profile_version') as pv2 \gset
reset role;
savepoint a14;
set local role gym_deploy;
create policy gtj4_a14_members_update on app.members for update to gym_deploy using (true) with check (true);
create policy gtj4_a14_members_select on app.members for select to gym_deploy using (true);
update app.members set name = '나래바뀜' where id = :'N2';
reset role;
set local role authenticated; select (api.list_join_requests(:'C3')->'data'->0->>'profile_version') as pv3 \gset
reset role;
select (case when :'pv1' = :'pv2' then 'same' else 'diff' end) || '|' || (case when :'pv3' <> :'pv1' then 'changed' else 'same' end) as n \gset
rollback to savepoint a14;
\warn ROWS|:n
-- 두 자격 공존(06:23)과 admin 분기의 25 종료 표식(06:22, 의견 O2·결정 21). grant_admin 은 01 있는 계정을 막으므로
-- 회원 N2(U2)에게 C3 의 04 유효 A2X 를 배포 역할의 시험 정책으로 직접 넣는다(이 저장점 안에서만, 끝에 되돌림).
savepoint a15;
insert into auth.sessions (id, user_id) values (:'S2B', :'U2');
set local role gym_deploy;
create policy gtj4_a15_ca_insert on app.center_admins for insert to gym_deploy with check (true);
insert into app.center_admins (id, center_id, auth_user_id, granted_at) values (:'A2X', :'C3', :'U2', pg_catalog.now());
drop policy gtj4_a15_ca_insert on app.center_admins;
reset role;
select pg_temp.gtj4_claims(:'U2', :'S2', 'none', 0) \g /dev/null
\warn CHECK|A15|authenticated|두 자격 공존 U2(회원 N2 + C3 유효 A): 관리자 호출 X3(C3)는 A 로 허용(호출 종류마다 따로 검사, 06:23)|ALLOW:OK:2
set local role authenticated; select 'OK:' || jsonb_array_length(api.list_join_requests(:'C3')->'data') as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|A16|authenticated|같은 U2 의 회원 호출 05('하늘')는 회원 N2 로 허용(본인 C3 pending)|ALLOW:pending
set local role authenticated; select api.search_centers('하늘')->'data'->0->>'status' as n \gset
reset role;
\warn ROWS|:n
set local role gym_deploy;
create policy gtj4_a15_cr_insert on app.command_results for insert to gym_deploy with check (true);
insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
values ('member', :'N2', 'remove_device', :'R5', pg_catalog.sha256('gtj4'::bytea), 'OK', :'S2');
drop policy gtj4_a15_cr_insert on app.command_results;
reset role;
\warn CHECK|A17|authenticated|25 에 N2·S2 의 remove_device 성공 표식이 생긴 뒤 S2 의 X3(C3): admin 분기도 SESSION_INVALID(06:22, 결정 21)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.list_join_requests(:'C3') j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|A18|authenticated|같은 S2 의 회원 호출 05(3인자 member 의 25 검사)|ALLOW:ERR:SESSION_INVALID:false
set local role authenticated; select :E as n from (select api.search_centers(null) j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|A19|gym_admin_read|표식 있는 S2 문맥: 정책용 is_session_admin(C3) false 라 06·07·01 0행|ALLOW:0|0|0
set local role gym_admin_read;
select (select count(id) from app.join_requests) || '|' || (select count(request_id) from app.center_consents) || '|' || (select count(id) from app.members) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U2', :'S2B', 'none', 0) \g /dev/null
\warn CHECK|A20|authenticated|표식이 없는 같은 계정의 다른 세션 S2B: X3(C3) 허용·05 허용(표식은 그 S 만 막음)|ALLOW:OK:2|pending
set local role authenticated;
select 'OK:' || jsonb_array_length(api.list_join_requests(:'C3')->'data') || '|' || (api.search_centers('하늘')->'data'->0->>'status') as n \gset
reset role;
\warn ROWS|:n
rollback to savepoint a15;

-- =====================================================================================
\warn SECTION|RA|gym_admin_read|관리자 조회 정책의 행 경계(같은 거래)
-- =====================================================================================
select pg_temp.gtj4_claims(:'U5', :'S5', 'none', 0) \g /dev/null
\warn CHECK|RA01|gym_admin_read|C3 의 A 문맥: 06 은 C3 pending 만, 07 은 C3 동의만, 01 은 C3 pending 신청자만|ALLOW:6021,6031|6021|2002,2003
set local role gym_admin_read;
select (select string_agg(right(id::text, 4), ',' order by id) from app.join_requests) || '|' ||
       (select string_agg(right(request_id::text, 4), ',' order by request_id) from app.center_consents) || '|' ||
       (select string_agg(right(id::text, 4), ',' order by id) from app.members) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U6', :'S6', 'none', 0) \g /dev/null
\warn CHECK|RA02|gym_admin_read|C4·C5·C6 의 A 문맥: 06·07·01 은 C4 의 N1 pending 관련만|ALLOW:6001|6001|2001
set local role gym_admin_read;
select (select string_agg(right(id::text, 4), ',' order by id) from app.join_requests) || '|' ||
       (select string_agg(right(request_id::text, 4), ',' order by request_id) from app.center_consents) || '|' ||
       (select string_agg(right(id::text, 4), ',' order by id) from app.members) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U7', :'S7', 'none', 0) \g /dev/null
\warn CHECK|RA03|gym_admin_read|회수된 A 문맥: 06·07·01 모두 0행|ALLOW:0|0|0
set local role gym_admin_read;
select (select count(id) from app.join_requests) || '|' || (select count(request_id) from app.center_consents) || '|' || (select count(id) from app.members) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(null, null, 'none', 0) \g /dev/null
\warn CHECK|RA04|gym_admin_read|요청 문맥 없음: 06·07·01 모두 0행|ALLOW:0|0|0
set local role gym_admin_read;
select (select count(id) from app.join_requests) || '|' || (select count(request_id) from app.center_consents) || '|' || (select count(id) from app.members) as n \gset
reset role;
\warn ROWS|:n

-- =====================================================================================
\warn SECTION|B|authenticated|04 매핑의 가입·02 차단(T01 관리자 차단, 결정 4)과 매핑 없는 계정의 정상 가입(같은 거래)
-- =====================================================================================
select pg_temp.gtj4_claims(:'U4', :'S4', 'otp', 5) \g /dev/null
\warn CHECK|B01|authenticated|04 매핑 없는 미완료 U4 의 02(정상)|ALLOW:OK:{"registered": false}
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|B02|authenticated|U4 의 03(현행 시험 약관, otp 5초 전): 정상 가입|ALLOW:OK:MEMBER
set local role authenticated; select :EM as n from (select api.complete_signup('정상', '2000-05-06', 'female', array[:'TS', :'TP']::uuid[], :'R1') j) x \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U5', :'S5', 'otp', 5) \g /dev/null
\warn CHECK|B03|authenticated|관리 표시·유효 A 의 U5: 02·03 ACCESS_DENIED|ALLOW:ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false
set local role authenticated;
select (select :E from (select api.signup_status() j) x) || '|' ||
       (select :EM from (select api.complete_signup('관리', '1990-01-01', 'male', array[:'TS', :'TP']::uuid[], :'R2') j) x) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U9', :'S9', 'otp', 5) \g /dev/null
\warn CHECK|B04|authenticated|관리 표시 없이 유효 A 만 있는 U9: 02·03 ACCESS_DENIED(04 매핑, 06:23)|ALLOW:ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false
set local role authenticated;
select (select :E from (select api.signup_status() j) x) || '|' ||
       (select :EM from (select api.complete_signup('매핑', '1990-01-01', 'male', array[:'TS', :'TP']::uuid[], :'R3') j) x) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U8', :'S8', 'otp', 5) \g /dev/null
\warn CHECK|B05|authenticated|관리 표시 없이 회수된 A 만 있는 U8: 02·03 ACCESS_DENIED(회수 포함 매핑, 결정 4)|ALLOW:ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false
set local role authenticated;
select (select :E from (select api.signup_status() j) x) || '|' ||
       (select :EM from (select api.complete_signup('회수', '1990-01-01', 'male', array[:'TS', :'TP']::uuid[], :'R4') j) x) as n \gset
reset role;
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U7', :'S7', 'otp', 5) \g /dev/null
\warn CHECK|B06|authenticated|관리 표시·회수된 A 의 U7 의 02|ALLOW:ERR:ACCESS_DENIED:false
set local role authenticated; select :E as n from (select api.signup_status() j) x \gset
reset role;
\warn ROWS|:n
\warn CHECK|B07|postgres|가입 결과 행: U4 의 01·03·25 = 1·2·1, 관리자 계정 U5·U7·U8·U9 의 01·25(complete_signup) = 0·0|ALLOW:1|2|1|0|0
select (select count(*) from app.members where auth_user_id = :'U4') || '|' ||
       (select count(*) from app.term_acceptances a join app.members m on m.id = a.subject_id where m.auth_user_id = :'U4') || '|' ||
       (select count(*) from app.command_results r join app.members m on m.id = r.actor_id where m.auth_user_id = :'U4' and r.operation = 'complete_signup') || '|' ||
       (select count(*) from app.members where auth_user_id in (:'U5', :'U7', :'U8', :'U9')) || '|' ||
       (select count(*) from app.command_results where request_id in (:'R2', :'R3', :'R4')) as n \gset
\warn ROWS|:n
\warn CHECK|B08|postgres|관리 표시 미러: U8·U9 는 표시를 지워 0행, U5·U7 은 1행(판정이 매핑만으로 막았음을 보임)|ALLOW:0|2
select (select count(*) from private.auth_admin_flag_mirror where user_id in (:'U8', :'U9')) || '|' ||
       (select count(*) from private.auth_admin_flag_mirror where user_id in (:'U5', :'U7')) as n \gset
\warn ROWS|:n
select pg_temp.gtj4_claims(:'U4', :'S4', 'otp', 5) \g /dev/null
\warn CHECK|B09|authenticated|가입 직후 등록 전 U4 의 09(08:23): active·requests 빈 배열, globalUnread false, today = 서버 한국 날짜|ALLOW:OK:{"active": [], "requests": [], "global_unread": false}|true
set local role authenticated; select api.list_my_centers()::text as jtxt \gset
reset role;
select 'OK:' || (((:'jtxt')::jsonb->'data') - 'today')::text || '|' ||
       (((:'jtxt')::jsonb->'data'->>'today') = to_char((clock_timestamp() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'))::text as n \gset
\warn ROWS|:n
\warn CHECK|B10|authenticated|가입 직후 U4 의 05('gtj4'): 모든 센터 none|ALLOW:4006:none,4004:none,4005:none,4008:none,4009:none,4003:none,4007:none
set local role authenticated; select api.search_centers('gtj4')::text as jtxt \gset
reset role;
select string_agg(right(e->>'center_id', 4) || ':' || (e->>'status'), ',' order by o) as n
  from jsonb_array_elements((:'jtxt')::jsonb->'data') with ordinality x(e, o) \gset
\warn ROWS|:n
rollback;
\warn SECTION|END|postgres|끝
