-- 8-9 카탈로그 사실(FACT|키|값). ACL 이 NULL(기본값)이면 acldefault 로 펼치고 항목을 정렬해 명시 ACL·순서 차이 없이 비교한다. 로컬과 개발 클라우드에서 같은 SQL 로 뽑아 비교한다(결정 A5 기본 권한 회수 대조,
-- 복원 전후 대조). 값에는 비밀·사용자 데이터가 없고, 행 수는 우리 표의 개수만 쓴다. 읽기 전용.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
\pset pager off

-- 환경
select 'FACT|env.server_major|' || current_setting('server_version_num')::int / 10000;
select 'FACT|env.postgres_attr|' || 'super=' || rolsuper || ' bypassrls=' || rolbypassrls || ' createrole=' || rolcreaterole
  from pg_roles where rolname = 'postgres';

-- 역할·구성원(grantor 는 환경마다 다를 수 있어 따로 둔다)
select 'FACT|role.' || rolname || '|login=' || rolcanlogin || ' inherit=' || rolinherit || ' bypassrls=' || rolbypassrls
       || ' createrole=' || rolcreaterole || ' createdb=' || rolcreatedb
  from pg_roles where rolname like 'gym\_%' order by rolname;
select 'FACT|member.' || r.rolname || '.' || u.rolname || '|' ||
       string_agg('admin=' || m.admin_option || ' inherit=' || m.inherit_option || ' set=' || m.set_option, ' ; '
                  order by m.admin_option, m.set_option)
  from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member
 where r.rolname like 'gym\_%' or u.rolname like 'gym\_%'
 group by r.rolname, u.rolname order by 1;
select 'FACT|member_grantor.' || r.rolname || '.' || u.rolname || '|' ||
       string_agg(g.rolname || ':admin=' || m.admin_option, ',' order by g.rolname)
  from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member join pg_roles g on g.oid = m.grantor
 where r.rolname like 'gym\_%'
 group by r.rolname, u.rolname order by 1;

-- 스키마
select 'FACT|nsp.' || nspname || '|owner=' || pg_get_userbyid(nspowner) || ' acl=' || (select string_agg(x::text, ' ' order by x::text) from unnest(coalesce(nspacl, acldefault('n', nspowner))) x)
  from pg_namespace where nspname in ('api', 'app', 'private', 'core') order by nspname;

-- 표·열·제약·인덱스·정책·행 수
select 'FACT|rel.' || c.oid::regclass::text || '|kind=' || c.relkind::text || ' owner=' || pg_get_userbyid(c.relowner)
       || ' rls=' || c.relrowsecurity || '/' || c.relforcerowsecurity || ' acl=' || (select string_agg(x::text, ' ' order by x::text) from unnest(coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner))) x)
  from pg_class c where c.relnamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
   and c.relkind in ('r', 'p', 'v', 'm', 'S') order by 1;
select 'FACT|col.' || c.oid::regclass::text || '.' || a.attname || '|' || (select string_agg(x::text, ' ' order by x::text) from unnest(a.attacl) x)
  from pg_attribute a join pg_class c on c.oid = a.attrelid
 where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace) and a.attacl is not null order by 1;
select 'FACT|con.' || conrelid::regclass::text || '.' || conname || '|' || pg_get_constraintdef(oid) || ' validated=' || convalidated
  from pg_constraint where connamespace in ('app'::regnamespace, 'private'::regnamespace) order by 1;
select 'FACT|idx.' || indexrelid::regclass::text || '|' || pg_get_indexdef(indexrelid)
  from pg_index where indrelid in (select oid from pg_class where relnamespace in ('app'::regnamespace, 'private'::regnamespace)) order by 1;
select 'FACT|pol.' || c.oid::regclass::text || '.' || p.polname || '|cmd=' || p.polcmd::text || ' roles=' ||
       (select string_agg(pg_get_userbyid(r), '+' order by 1) from unnest(p.polroles) r) ||
       ' using=' || coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || ' check=' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-')
  from pg_policy p join pg_class c on c.oid = p.polrelid
 where c.relnamespace in ('app'::regnamespace, 'private'::regnamespace) order by 1;
select 'FACT|rows.private.auth_session_mirror|' || count(*) from private.auth_session_mirror;
select 'FACT|rows.private.auth_admin_flag_mirror|' || count(*) from private.auth_admin_flag_mirror;
select 'FACT|rows.private.accounts|' || count(*) from private.accounts;

-- 함수
select 'FACT|fn.' || p.oid::regprocedure::text || '|owner=' || pg_get_userbyid(p.proowner) || ' definer=' || p.prosecdef
       || ' volatile=' || p.provolatile::text || ' config=' || coalesce(array_to_string(p.proconfig, ';'), '-')
       || ' acl=' || (select string_agg(x::text, ' ' order by x::text) from unnest(coalesce(p.proacl, acldefault('f', p.proowner))) x)
  from pg_proc p where p.pronamespace in ('api'::regnamespace, 'app'::regnamespace, 'private'::regnamespace, 'core'::regnamespace)
 order by 1;
select 'FACT|fnsrc.' || p.oid::regprocedure::text || '|md5=' || md5(p.prosrc)
  from pg_proc p where p.pronamespace in ('private'::regnamespace) order by 1;

-- 트리거(auth 표의 우리 트리거와 우리 표의 트리거)
select 'FACT|trg.' || t.tgrelid::regclass::text || '.' || t.tgname || '|' || pg_get_triggerdef(t.oid) || ' enabled=' || t.tgenabled::text
  from pg_trigger t
 where not t.tgisinternal
   and (t.tgname like 'gym\_%' or t.tgrelid in (select oid from pg_class where relnamespace in ('app'::regnamespace, 'private'::regnamespace)))
 order by 1;

-- 기본 권한: 우리 역할 전부, 그리고 postgres·supabase_admin 의 public 등(결정 5: public 차이는 그대로 두고 대조만)
select 'FACT|defacl.' || pg_get_userbyid(d.defaclrole) || '.' || coalesce(nullif(d.defaclnamespace, 0)::regnamespace::text, '(global)')
       || '.' || d.defaclobjtype::text || '|' || (select string_agg(x::text, ' ' order by x::text) from unnest(d.defaclacl) x)
  from pg_default_acl d
 where pg_get_userbyid(d.defaclrole) like 'gym\_%' or pg_get_userbyid(d.defaclrole) = 'postgres'
    or d.defaclnamespace in ('public'::regnamespace) order by 1;
