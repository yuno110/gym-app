-- 8-8 카탈로그 대조 (읽기 전용). 로컬과 개발 클라우드에 같은 파일을 postgres 로 실행한다.
-- 출력: FACT|키|값 한 줄씩. 사용자 ID·번호·키 같은 값은 출력하지 않는다.
\set ON_ERROR_STOP 0
\pset tuples_only on
\pset format unaligned
\pset pager off

select 'FACT|server_version|' || current_setting('server_version');
select 'FACT|current_user|' || current_user;
select 'FACT|lock_timeout|' || current_setting('lock_timeout');
select 'FACT|statement_timeout(postgres 세션)|' || current_setting('statement_timeout');
select 'FACT|idle_in_transaction_session_timeout|' || current_setting('idle_in_transaction_session_timeout');
select 'FACT|shared_preload_libraries|' || coalesce(current_setting('shared_preload_libraries', true), '(읽기 불가)');

-- 역할 속성 (pg_ 내장 역할 제외)
select 'FACT|role|' || rolname || '|super=' || rolsuper || ' bypassrls=' || rolbypassrls || ' login=' || rolcanlogin
       || ' createrole=' || rolcreaterole || ' createdb=' || rolcreatedb || ' repl=' || rolreplication || ' inherit=' || rolinherit
  from pg_roles where rolname !~ '^pg_' order by rolname;

-- postgres 가 구성원인 역할(PG16+ 옵션 포함)
select 'FACT|postgres_member_of|' || coalesce(string_agg(r.rolname || '(admin=' || m.admin_option || ',inherit=' || m.inherit_option || ',set=' || m.set_option || ')', ', ' order by r.rolname), '(없음)')
  from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member where u.rolname = 'postgres';
-- postgres 를 구성원으로 가진 역할
select 'FACT|members_of_postgres|' || coalesce(string_agg(u.rolname, ', ' order by u.rolname), '(없음)')
  from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member where r.rolname = 'postgres';

-- 역할 설정(rolconfig): Auth 역할의 session_replication_role 등
select 'FACT|rolconfig|' || rolname || '|' || coalesce(array_to_string(rolconfig, '; '), '(없음)')
  from pg_roles where rolname in ('supabase_auth_admin', 'authenticator', 'anon', 'authenticated', 'service_role', 'postgres') order by rolname;

-- auth 스키마 소유자와 postgres 의 스키마 권한(GRANT OPTION 포함)
select 'FACT|auth_schema_owner|' || pg_get_userbyid(nspowner) from pg_namespace where nspname = 'auth';
select 'FACT|auth_schema_acl_postgres|' || coalesce(string_agg(a.privilege_type || '(grantable=' || a.is_grantable || ')', ', ' order by a.privilege_type), '(없음)')
  from pg_namespace n, aclexplode(n.nspacl) a where n.nspname = 'auth' and a.grantee = 'postgres'::regrole;
select 'FACT|auth_schema_usage_grantees|' || coalesce(string_agg(distinct pg_get_userbyid(a.grantee), ', '), '(없음)')
  from pg_namespace n, aclexplode(n.nspacl) a where n.nspname = 'auth' and a.privilege_type = 'USAGE' and a.grantee <> 0;

-- auth 주요 표: 소유자, RLS, 정책 수, postgres 의 권한(GRANT OPTION)
select 'FACT|auth_table|' || c.relname || '|owner=' || pg_get_userbyid(c.relowner) || ' rls=' || c.relrowsecurity || ' force=' || c.relforcerowsecurity
       || ' policies=' || (select count(*) from pg_policies p where p.schemaname = 'auth' and p.tablename = c.relname)
       || ' postgres_privs=' || coalesce((select string_agg(a.privilege_type || case when a.is_grantable then '*' else '' end, ',' order by a.privilege_type)
                                            from aclexplode(c.relacl) a where a.grantee = 'postgres'::regrole), '(없음)')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'auth' and c.relname in ('users', 'sessions', 'identities', 'refresh_tokens', 'mfa_factors', 'mfa_challenges', 'mfa_amr_claims', 'one_time_tokens')
 order by c.relname;

-- auth.users 주요 열 존재(관리 표시·번호·삭제 표식)
select 'FACT|auth_users_columns|' || string_agg(column_name, ',' order by column_name)
  from information_schema.columns where table_schema = 'auth' and table_name = 'users'
   and column_name in ('id', 'phone', 'phone_confirmed_at', 'phone_change', 'phone_change_token', 'raw_app_meta_data', 'raw_user_meta_data',
                       'deleted_at', 'is_anonymous', 'is_sso_user', 'banned_until', 'last_sign_in_at', 'encrypted_password', 'email');
select 'FACT|auth_users_app_meta_type|' || format_type(atttypid, atttypmod) from pg_attribute where attrelid = 'auth.users'::regclass and attname = 'raw_app_meta_data';

-- auth.users 의 phone 을 포함한 유니크 인덱스
select 'FACT|auth_users_phone_unique|' || coalesce(string_agg(pg_get_indexdef(i.indexrelid), ' ; '), '(없음)')
  from pg_index i where i.indrelid = 'auth.users'::regclass and i.indisunique
   and exists (select 1 from pg_attribute a where a.attrelid = i.indrelid and a.attnum = any (i.indkey) and a.attname = 'phone');
select 'FACT|auth_users_unique_indexes|' || string_agg(c.relname, ',' order by c.relname)
  from pg_index i join pg_class c on c.oid = i.indexrelid where i.indrelid = 'auth.users'::regclass and i.indisunique;

-- auth.sessions 열과 FK(삭제 동작)
select 'FACT|auth_sessions_columns|' || string_agg(column_name, ',' order by ordinal_position)
  from information_schema.columns where table_schema = 'auth' and table_name = 'sessions';
select 'FACT|auth_fk_to_users|' || string_agg(conrelid::regclass::text || '(' || confdeltype::text || ')', ',' order by conrelid::regclass::text)
  from pg_constraint where confrelid = 'auth.users'::regclass and contype = 'f';

-- MFA·amr 원천 표 열
select 'FACT|auth_mfa_factors_columns|' || coalesce(string_agg(column_name, ',' order by ordinal_position), '(표 없음)')
  from information_schema.columns where table_schema = 'auth' and table_name = 'mfa_factors';
select 'FACT|auth_mfa_amr_claims_columns|' || coalesce(string_agg(column_name, ',' order by ordinal_position), '(표 없음)')
  from information_schema.columns where table_schema = 'auth' and table_name = 'mfa_amr_claims';

-- auth 표에 이미 걸린 사용자 트리거
select 'FACT|auth_user_triggers|' || coalesce(string_agg(tgrelid::regclass || ':' || tgname, ',' order by tgname), '(없음)')
  from pg_trigger where not tgisinternal and tgrelid in (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'auth');

-- Auth 마이그레이션 버전(Auth 판 추정 보조)
select 'FACT|auth_schema_migrations_max|' || max(version) || '|count=' || count(*) from auth.schema_migrations;

-- advisory 잠금 함수 실행 권한(proacl 이 비면 PUBLIC 실행)
select 'FACT|pg_advisory_xact_lock_acl|' || coalesce(proacl::text, '(기본: PUBLIC EXECUTE)')
  from pg_proc where proname = 'pg_advisory_xact_lock' and pg_get_function_identity_arguments(oid) = 'bigint';

-- 스키마 목록과 public 기본 권한(8-6-f 대조용)
select 'FACT|schemas|' || string_agg(nspname, ',' order by nspname) from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema';
select 'FACT|default_acl|' || pg_get_userbyid(d.defaclrole) || '|' || coalesce(n.nspname, '(전역)') || '|' || d.defaclobjtype::text || '|' || d.defaclacl::text
  from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace order by 1;

-- 확장
select 'FACT|extensions|' || string_agg(extname || ' ' || extversion, ', ' order by extname) from pg_extension;

-- 이벤트 트리거(관리 플랫폼 훅)
select 'FACT|event_triggers|' || coalesce(string_agg(evtname || '(' || evtevent || ',' || pg_get_userbyid(evtowner) || ')', ', ' order by evtname), '(없음)') from pg_event_trigger;
