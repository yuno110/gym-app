# 여정 작업 5 · 개발 클라우드 읽기 전용 확인 1회(오케스트레이터 승인 2026-12-17 쟁점 2 나)
#   powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-5\j5-cloud.ps1 -EnvFile .env.cloud > <출력 파일>
# 조건: 연결 동시 2개 이하, 10분 이내, 부하·풀 포화 없음, 커밋하는 행·스키마·역할 변경 없음, SET 창 없음, postgres(비superuser) 조회만.
# 비밀값은 GT88_* 환경 변수로만 읽고 화면에 내지 않는다. 원자료는 .env.cloud 값 등장 0 을 확인(있으면 가림)한 뒤 저장한다.
param([Parameter(Mandatory)] [string]$EnvFile, [string]$RawDir = '')
. (Join-Path $PSScriptRoot '..\8-8-cloud\lib88.ps1')
if (-not $RawDir) { $RawDir = Join-Path $PSScriptRoot 'raw' }
New-Item -ItemType Directory -Force -Path $RawDir | Out-Null
Import-Gt88EnvFile -Path $EnvFile
$T = Get-Gt88Target -Target cloud
$T6543 = $T.PsObject.Copy(); $T6543.PgPort = '6543'
$work = Join-Path $env:TEMP ('gtj5c-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $work | Out-Null
$utf8 = New-Object Text.UTF8Encoding $false
$log = New-Object System.Collections.Generic.List[string]
function Write-J5CFile { param([string]$Name, [string]$Text) $p = Join-Path $work $Name; [IO.File]::WriteAllText($p, "\set QUIET 1`n\pset tuples_only on`n\pset format unaligned`n\pset pager off`n" + $Text, $utf8); $p }
function Add-J5CLog { param([string]$Step, [string]$Port, [string]$What) $log.Add(('{0}|{1}|{2}|{3}' -f (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'), $Step, $Port, $What)) }

$obsSql = "select coalesce(array_agg(l.virtualxid order by l.virtualxid), '{}') from pg_locks l where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid is distinct from pg_backend_pid()"
$info = Write-J5CFile 'info.sql' @"
select 'who|' || current_user || '|super=' || (select rolsuper from pg_roles where rolname = current_user) || '|pg_monitor=' || pg_has_role(current_user, 'pg_monitor', 'member') || '|pg_read_all_stats=' || pg_has_role(current_user, 'pg_read_all_stats', 'member');
select 'version|' || version();
select 'setting|' || name || '=' || setting from pg_settings where name in ('max_prepared_transactions', 'max_connections', 'default_transaction_isolation', 'statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout') order by name;
select 'role_timeout|' || r.rolname || '|' || coalesce((select string_agg(c, ',') from unnest(s.setconfig) c where c ~ '^(statement_timeout|lock_timeout|idle_in_transaction_session_timeout)='), '')
  from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname in ('anon', 'authenticated', 'authenticator', 'supabase_auth_admin', 'postgres', 'supabase_storage_admin', 'service_role') order by r.rolname;
select 'pg_lock_status_acl|' || coalesce(proacl::text, 'default') from pg_proc where proname = 'pg_lock_status';
select 'gym_deploy|exec=' || has_function_privilege('gym_deploy', 'pg_catalog.pg_lock_status()', 'execute') || '|pg_monitor=' || pg_has_role('gym_deploy', 'pg_monitor', 'member') || '|pg_read_all_stats=' || pg_has_role('gym_deploy', 'pg_read_all_stats', 'member');
select 'epoch|' || pg_postmaster_start_time() || '|in_recovery=' || pg_is_in_recovery();
do `$`$ declare t0 timestamptz := clock_timestamp(); v text[]; i int; begin
  for i in 1 .. 2000 loop $obsSql into v; end loop;
  raise notice 'observe_cost|avg_us=%|holders=%|backends=%', round((extract(epoch from (clock_timestamp() - t0)) * 1000000 / 2000)::numeric, 1), cardinality(v), (select count(*) from pg_stat_activity);
end `$`$;
"@
$holdA = Write-J5CFile 'holdA.sql' "begin;`nselect 'A|vxid|' || virtualxid from pg_locks where pid = pg_backend_pid() and locktype = 'virtualxid' and mode = 'ExclusiveLock';`n\! sleep 4`ncommit;`n"
$obsB = Write-J5CFile 'obsB.sql' "\! sleep 1.5`nselect 'B|holder|' || l.virtualxid || '|' || coalesce(a.usename::text, '') || '|' || coalesce(a.backend_type, '') || '|' || coalesce(round(extract(epoch from (clock_timestamp() - a.xact_start)) * 1000)::text, '') from pg_locks l left join pg_stat_activity a on a.pid = l.pid where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid <> pg_backend_pid();`n"
$tx = Write-J5CFile 'txmode.sql' ((1..3 | ForEach-Object { "begin;`nselect 'T|$_|' || virtualxid || '|' || pg_backend_pid() from pg_locks where pid = pg_backend_pid() and locktype = 'virtualxid' and mode = 'ExclusiveLock';`ncommit;`n" }) -join '')
$sb = New-Object Text.StringBuilder
for ($i = 1; $i -le 300; $i++) {
    [void]$sb.Append("\echo S|$i|mark`nselect 'S|$i|' || l.virtualxid || '|' || coalesce(a.usename::text, '') || '|' || coalesce(a.application_name, '') || '|' || coalesce(a.backend_type, '') || '|' || coalesce(round(extract(epoch from (clock_timestamp() - a.xact_start)) * 1000)::text, '') from pg_locks l left join pg_stat_activity a on a.pid = l.pid where l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' and l.granted and l.pid <> pg_backend_pid();`n\! sleep 0.2`n")
}
$sample = Write-J5CFile 'sample.sql' $sb.ToString()

$sw = [Diagnostics.Stopwatch]::StartNew()
$res = @{}
Add-J5CLog 'C1' '5432' '역할·설정·pg_lock_status ACL·gym_deploy 권한·epoch 조회, 관찰 문장 2000회(DO, 객체 생성 없음)'
$res.info = Invoke-Gt88Psql -T $T -File $info -AppName 'gtj5_info'
foreach ($pair in @(@{ K = 's'; TA = $T; P = '5432' }, @{ K = 'x'; TA = $T6543; P = '6543' })) {
    Add-J5CLog 'C2' $pair.P "연결 A($($pair.P)) 열린 거래 4초(행 쓰기 없음) + 연결 B(5432) 1.5초 뒤 virtualxid 보유자 조회"
    $a = Start-Gt88PsqlBg -T $pair.TA -File $holdA -AppName 'gtj5_holdA'
    $b = Start-Gt88PsqlBg -T $T -File $obsB -AppName 'gtj5_obsB'
    $res["A$($pair.K)"] = Wait-Gt88Bg $a
    $res["B$($pair.K)"] = Wait-Gt88Bg $b
}
Add-J5CLog 'C3' '6543' '거래 모드 풀러로 거래 3개를 차례로 열고 닫으며 각 거래의 virtualxid·백엔드 확인'
$res.tx = Invoke-Gt88Psql -T $T6543 -File $tx -AppName 'gtj5_tx'
Add-J5CLog 'C4' '5432' '배경 virtualxid 보유자 표본 300회(0.2초 간격, 약 60초)'
$res.sample = Invoke-Gt88Psql -T $T -File $sample -AppName 'gtj5_sample'
Add-J5CLog 'END' '-' ("총 {0:N1}초" -f $sw.Elapsed.TotalSeconds)
Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue

# 비밀값 대조: GT88_* 값이 출력에 몇 번 나오는지 세고, 있으면 가린다(값은 출력하지 않음)
$secrets = @(Get-ChildItem Env: | Where-Object { $_.Name -like 'GT88_*' -and $_.Value } | ForEach-Object { $_.Value })
$hits = 0
$clean = @{}
foreach ($k in $res.Keys) {
    $lines = @($res[$k].Out) + @($res[$k].Err | ForEach-Object { "ERR|$_" })
    $masked = foreach ($l in $lines) {
        $m = [string]$l
        foreach ($s in $secrets) {
            $pat = if ($s.Length -lt 8) { '(?<![0-9A-Za-z])' + [regex]::Escape($s) + '(?![0-9A-Za-z])' } else { [regex]::Escape($s) }
            $c = [regex]::Matches($m, $pat).Count
            if ($c) { $hits += $c; $m = [regex]::Replace($m, $pat, '<가림>') }
        }
        $m
    }
    $clean[$k] = @($masked)
}
$after = 0
foreach ($k in $clean.Keys) { foreach ($l in $clean[$k]) { foreach ($s in $secrets) { if ($s.Length -ge 8 -and $l.Contains($s)) { $after++ } } } }

# 판정(로컬 실행기와 같은 형식)
$checks = New-Object System.Collections.Generic.List[object]
$infoL = $clean.info
$who = ($infoL | Where-Object { $_ -like 'who|*' } | Select-Object -First 1)
$checks.Add((New-Gt8Fact 'C01' 'postgres(클라우드)' '조회 역할이 postgres 이고 superuser 아님' 'postgres|false' ((($who -split '\|')[1]) + '|' + (($who -split '\|')[2] -replace 'super=', '')) $who))
$acl = ($infoL | Where-Object { $_ -like 'pg_lock_status_acl|*' } | Select-Object -First 1)
$checks.Add((New-Gt8Fact 'C02' 'postgres(클라우드)' 'pg_lock_status ACL 이 기본(PUBLIC 실행)' 'default' (($acl -split '\|')[1])))
$gd = ($infoL | Where-Object { $_ -like 'gym_deploy|*' } | Select-Object -First 1)
$checks.Add((New-Gt8Fact 'C03' 'postgres(클라우드)' 'gym_deploy: pg_lock_status 실행 가능, pg_monitor·pg_read_all_stats 아님' 'exec=true|pg_monitor=false|pg_read_all_stats=false' (($gd -split '\|', 2)[1])))
$mpt = ($infoL | Where-Object { $_ -like 'setting|max_prepared_transactions=*' } | Select-Object -First 1)
$checks.Add((New-Gt8Fact 'C04' 'postgres(클라우드)' 'max_prepared_transactions(준비된 거래 불가)' '0' (($mpt -split '=')[1])))
foreach ($k in 's', 'x') {
    $av = (($clean["A$k"] | Where-Object { $_ -like 'A|vxid|*' } | Select-Object -First 1) -split '\|')[2]
    $seen = @($clean["B$k"] | Where-Object { $_ -like "B|holder|$av|*" }).Count -ge 1
    $port = if ($k -eq 's') { '5432 세션' } else { '6543 거래' }
    $id = if ($k -eq 's') { 'C05' } else { 'C06' }
    $checks.Add((New-Gt8Fact $id 'postgres(클라우드)' "연결 A($port 모드)의 열린 거래 virtualxid 를 다른 연결이 pg_locks 로 봄" 'true' ([bool]($av -and $seen)).ToString().ToLower() ("B 가 본 보유자 수=" + @($clean["B$k"] | Where-Object { $_ -like 'B|holder|*' }).Count)))
}
$txv = @($clean.tx | Where-Object { $_ -like 'T|*' })
$checks.Add((New-Gt8Fact 'C07' 'postgres(클라우드)' '거래 모드 풀러에서 거래 3개 모두 자기 virtualxid 를 가짐' '3' ([string]$txv.Count)))
$samp = @($clean.sample | Where-Object { $_ -like 'S|*' -and $_ -notlike 'S|*|mark' })
$marks = @($clean.sample | Where-Object { $_ -like 'S|*|mark' }).Count
$checks.Add((New-Gt8Fact 'C08' 'postgres(클라우드)' '배경 보유자 표본 300회 수집' '300' ([string]$marks)))
$checks.Add((New-Gt8Fact 'C09' '실행기' '출력의 .env.cloud 값 등장(가림 뒤 남은 수)' '0' ([string]$after) "가린 수=$hits"))

# 원자료 저장(가린 뒤)
[IO.File]::WriteAllLines((Join-Path $RawDir 'cloud-run-log.txt'), [string[]]$log, $utf8)
$all = foreach ($k in 'info', 'As', 'Bs', 'Ax', 'Bx', 'tx', 'sample') { "## $k"; $clean[$k] }
[IO.File]::WriteAllLines((Join-Path $RawDir 'cloud-raw.txt'), [string[]]$all, $utf8)
# 표본 요약: 보유자가 있던 표본 수, 보유자 최대 거래 나이, 종류별 등장 수
$byKind = @{}; $withHolder = @{}; $maxAge = 0
foreach ($l in $samp) {
    $f = $l -split '\|'
    $withHolder[$f[1]] = 1
    $kind = "$($f[3])/$($f[4])/$($f[5])"
    if (-not $byKind.ContainsKey($kind)) { $byKind[$kind] = 0 }; $byKind[$kind]++
    if ($f[6] -match '^\d+$' -and [int]$f[6] -gt $maxAge) { $maxAge = [int]$f[6] }
}
$summary = [ordered]@{ samples = $marks; samples_with_holder = $withHolder.Count; holder_rows = $samp.Count; max_xact_age_ms = $maxAge; by_kind = $byKind }
[IO.File]::WriteAllLines((Join-Path $RawDir 'cloud-holders-summary.json'), [string[]]@(($summary | ConvertTo-Json -Depth 4)), $utf8)
Write-Gt8HttpResults $checks
[IO.File]::WriteAllLines((Join-Path $RawDir 'cloud-checks.txt'), [string[]]@(Write-Gt8HttpResults $checks), $utf8)
Exit-Gt8Results $checks
