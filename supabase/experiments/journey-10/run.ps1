param([ValidateSet('local','cloud')]$Target='local')
$ErrorActionPreference='Stop'
$stage='target'
try {
    . "$PSScriptRoot/../8-8-cloud/lib88.ps1"
    if ($Target -eq 'cloud') {
        Import-Gt88EnvFile .env.cloud
        if (!(Get-Content .env.cloud -Raw).Contains('gym-app-dev') -or
            $env:GT88_API_URL.TrimEnd('/') -cne "https://$env:GT88_PROJECT_REF.supabase.co") {throw 'target'}
    }
    $T=Get-Gt88Target $Target
    function Get-JourneyTenState {
        $sql=@"
select count(*)=41 and bool_and(n=2 and disabled) from (
 select r.rolname,count(m.roleid) n,bool_and(not m.inherit_option and not m.set_option) disabled
 from pg_roles r left join pg_auth_members m on m.roleid=r.oid and m.member='postgres'::regrole
 where r.rolname like 'gym\_%' group by r.rolname) x;
select not exists(select from auth.users where id::text like '00000000-0000-4000-8000-000000790%')
 and not exists(select from private.pending_commands)
 and not exists(select from app.join_requests where center_id='00000000-0000-4000-8000-00000c000001')
 and not exists(select from app.command_results where operation in ('request_join','approve_join','issue_pass'))
 and not exists(select from pg_policy where polname like 'gtj7%')
 and not exists(select from app.passes where center_id='00000000-0000-4000-8000-00000c000001')
 and not exists(select from pg_trigger where tgname in ('broken','gt10'))
 and not exists(select from app.bookings where center_id='00000000-0000-4000-8000-00000c000001')
 and not exists(select from app.booking_events where center_id='00000000-0000-4000-8000-00000c000001')
 and not exists(select from app.notifications where center_id='00000000-0000-4000-8000-00000c000001')
 and not exists(select from app.command_results where operation in ('book_class','cancel_booking','join_waitlist','cancel_wait'))
 and (select count(*)=9 from private.command_operations)
 and (select count(*)=18 and max(version)='20261218091417' from supabase_migrations.schema_migrations);
select last_value,is_called from private.command_accept_seq;
select (select count(*) from app.passes),(select count(*) from app.pass_ledger),
 (select count(*) from app.bookings),(select count(*) from app.pass_class_types),(select count(*) from app.pass_holds),
 (select count(*) from app.classes),(select count(*) from app.centers),(select count(*) from app.terms),
 (select count(*) from app.membership_links),(select count(*) from app.member_snapshots),
 (select count(*) from app.notifications),(select count(*) from app.push_outbox);
"@
        $a=@(Invoke-Gt88Query -T $T -Sql $sql)
        if ($a.Count -ne 4 -or $a[0] -ne 't' -or $a[1] -ne 't') { throw 'state' }
        $a -join '|'
    }
    $stage='before'
    $before=Get-JourneyTenState
    $stage='api'
    $resp=Invoke-Gt8Http -Method GET -Url "$($T.ApiUrl)/rest/v1/membership_links?select=id" -Headers @{apikey=$T.Publishable;'Accept-Profile'='app'}
    if ($resp.Status -ne 406 -or $resp.Json.code -ne 'PGRST106' -or $resp.Json.hint -cne 'Only the following schemas are exposed: api') {throw 'exposure'}
    $stage='generate'
    $dir=Join-Path $env:TEMP ('journey10-'+[guid]::NewGuid().ToString('N'))
    $null=New-Item -ItemType Directory -Path $dir
    $f=Join-Path $dir 'suite.sql'
    try {
        $options=@()
        if ($Target -eq 'cloud') {$options=@('--cloud')}
        python -B -X utf8 "$PSScriptRoot/suite10.py" $f @options
        if ($LASTEXITCODE) {throw 'suite'}
        $stage='SQL'
        $r=Invoke-Gt88Psql -T $T -File $f
    } finally {
        if (Test-Path -LiteralPath $f) {Remove-Item -LiteralPath $f}
        Remove-Item -LiteralPath $dir
    }
    $ok=@($r.Err -match 'NOTICE:\s+OK ')
    $injected=@($r.Err -match 'ERROR:\s+injected')
    $errors=@($r.Err -match 'ERROR:')
    Write-Host "$Target SQL $($ok.Count), injected $($injected.Count), errors $($errors.Count)"
    if ($r.ExitCode -or $ok.Count -ne 293 -or $injected.Count -ne 8 -or $errors.Count -ne 8 -or !($r.Out -contains 'ROLLED_BACK')) {
        if ($Target -eq 'local') {$errors | Select-Object -Last 2}
        throw 'SQL'
    }
    $stage='after'
    if ((Get-JourneyTenState) -cne $before) {throw 'residue'}
    Write-Host 'API only, roles, rollback, sequence, residue OK'
} catch {
    Write-Host "failed $stage"
    exit 1
}
