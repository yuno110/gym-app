$ErrorActionPreference='Stop'
$stage='guard'
try {
 . "$PSScriptRoot/../8-8-cloud/lib88.ps1"
 Import-Gt88EnvFile .env.cloud
 if (!(Get-Content .env.cloud -Raw).Contains('gym-app-dev') -or $env:GT88_API_URL.TrimEnd('/') -cne "https://$env:GT88_PROJECT_REF.supabase.co" -or $env:GT88_PROJECT_REF -notmatch '^[a-z0-9]{20}$' -or $env:GT88_POOLER_HOST -notmatch '^[a-z0-9.-]+\.pooler\.supabase\.com$'){throw 'target'}
 $T=Get-Gt88Target cloud
 $L=Get-Gt88Target local
 $stage='history'
 $history="select version,md5(regexp_replace(array_to_string(statements,''),'[[:space:];]+','','g')) from supabase_migrations.schema_migrations order by version;"
 $old=@(Invoke-Gt88Query -T $T -Sql $history)
 $local=@(Invoke-Gt88Query -T $L -Sql $history)
 if($local.Count -ne 17 -or $old.Count -ne 17 -or (Compare-Object $old $local[0..($old.Count-1)])){throw 'history'}
 "matched history $($old.Count)"

 $stage='catalog'
 $sql=@"
select 'functions',count(*),md5(string_agg(replace(pg_get_functiondef(p.oid),chr(13)||chr(10),chr(10))||pg_get_userbyid(proowner)||coalesce(proacl::text,''),'|' order by p.oid::regprocedure::text collate "C"))
 from pg_proc p where pronamespace::regnamespace::text in ('api','private','app','core') and prokind in ('f','p');
select 'policies',count(*),md5(string_agg(row(schemaname,tablename,policyname,roles,cmd,qual,with_check)::text,'|' order by schemaname collate "C",tablename collate "C",policyname collate "C"))
 from pg_policies where schemaname in ('api','private','app','core');
select 'columns',count(*),md5(string_agg(g,'|' order by g collate "C")) from (
 select format('%s.%s.%s:%s:%s',n.nspname,c.relname,t.attname,a.grantee::regrole,a.privilege_type) g from pg_attribute t
 join pg_class c on c.oid=t.attrelid join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(t.attacl) a
 where n.nspname in ('api','private','app','core')) s;
select 'roles',count(*),md5(string_agg(row(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls)::text,'|' order by rolname collate "C"))
 from pg_roles where rolname like 'gym\_%';
select 'registry',count(*),md5(string_agg(row(operation,actor_kind,required_role,normalizer::text,handler::text,result_key)::text,'|' order by operation collate "C"))
 from private.command_operations;
select 'rls',count(*),bool_and(relrowsecurity and relforcerowsecurity) from pg_class where relnamespace::regnamespace::text in ('app','private') and relkind='r';
"@
 $a=@(Invoke-Gt88Query -T $L -Sql $sql)
 $b=@(Invoke-Gt88Query -T $T -Sql $sql)
 if($a.Count -ne 6 -or (Compare-Object $a $b) -or $a[-1] -notmatch '\|t$'){throw 'catalog'}
 $a | ForEach-Object {($_ -split '\|')[0..1] -join ' '}
} catch {Write-Host "failed $stage";exit 1}
