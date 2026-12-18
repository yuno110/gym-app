param([ValidateSet('local','cloud')]$Target='local')
. "$PSScriptRoot/../8-8-cloud/lib88.ps1"
if ($Target -eq 'cloud') {
    Import-Gt88EnvFile .env.cloud
    if (!(Get-Content .env.cloud -Raw).Contains('gym-app-dev') -or $env:GT88_API_URL.TrimEnd('/') -cne "https://$env:GT88_PROJECT_REF.supabase.co") {throw 'target'}
}
$T=Get-Gt88Target $Target
function Test-J7State {
    $sql=@"
select count(*)=39 and bool_and(n=2 and disabled) from (
 select r.rolname,count(m.roleid) n,bool_and(not m.inherit_option and not m.set_option) disabled
 from pg_roles r left join pg_auth_members m on m.roleid=r.oid and m.member='postgres'::regrole
 where r.rolname like 'gym\_%' group by r.rolname) x;
select to_regnamespace('gtj7') is null
 and not exists(select from pg_proc where proname like 'gtj7%')
 and not exists(select from pg_policy where polname like 'gtj7%')
 and not exists(select from auth.users where id::text like '00000000-0000-4000-8000-000000790%')
 and not exists(select from private.pending_commands)
 and not exists(select from app.command_results where operation like 'gtj7%')
 and not exists(select from private.command_operations where operation not in ('expire_waits','request_join','approve_join','issue_pass','book_class','join_waitlist','cancel_booking','cancel_wait','refresh_exhausted_passes'));
select last_value,is_called from private.command_accept_seq;
"@
    try { $a=@(Invoke-Gt88Query -T $T -Sql $sql) } catch { throw 'state query failed' }
    if ($a.Count -ne 3 -or $a[0] -ne 't' -or $a[1] -ne 't') {throw 'roles or residue'}
    $a[2]
}
$before=Test-J7State
$resp=Invoke-Gt8Http -Method GET -Url "$($T.ApiUrl)/rest/v1/passes?select=id" -Headers @{apikey=$T.Publishable;'Accept-Profile'='app'}
if ($resp.Status -ne 406 -or $resp.Json.code -ne 'PGRST106' -or $resp.Json.hint -cne 'Only the following schemas are exposed: api') {throw 'exposed schemas'}
$r=Invoke-Gt88Psql -T $T -File "$PSScriptRoot/j7-checks.sql"
if ($Target -eq 'cloud') {
    $outText=($r.Out+$r.Err) -join [Environment]::NewLine
    foreach ($v in (Get-ChildItem Env: | Where-Object Name -like 'GT88_*')) {
        if ($v.Value -and $outText.Contains($v.Value)) {throw 'sensitive output'}
    }
}
$rows=@(Read-Gt8Checks $r.Err)
Write-Host "H11 settled=$($r.Out -contains 'H11_SETTLED') actual=$(($rows | Where-Object Id -eq 'H11').Actual)"
if (!($r.Out -contains 'H11_SETTLED')) {throw 'H11 observation'}
$bad=@($rows | Where-Object {!$_.Pass -or $_.Errors.Count -gt 1})
Write-Host "$Target SQL $($rows.Count) failed $($bad.Count)"
foreach ($failure in $bad) {
    Write-Host $failure.Id
    if ($Target -eq 'local') {Write-Host $failure.Errors}
}
if ($before -ne (Test-J7State)) {throw 'sequence changed'}
if ($r.ExitCode -or $bad.Count -or $rows.Count -ne 121 -or !($r.Err -match '^SECTION\|END') -or
    !($r.Out -contains 'ROLLED_BACK') -or @($r.Err -match 'ERROR:').Count -ne @($rows | Where-Object Expect -like 'DENY:*').Count) {throw 'SQL checks'}
Write-Host 'before/after roles and residue, sequence, API OK'
