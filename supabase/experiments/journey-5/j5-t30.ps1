# T30 모형과 환경 확인: 관찰 권한·비용·배경 보유자, 관찰 실패, 장기 거래, 풀 대기(두 경로), 시계 역행, 재시작(정상·비정상)
# (05:399, 07:507, 04:819, 06:391, 03:389~393)

function ConvertTo-J5Bool { param($Value) ([bool]$Value).ToString().ToLower() }

# 0. 환경 사실과 관찰 권한·비용·배경 보유자
function Invoke-J5Env {
    $out = @()
    $facts = Invoke-J5Sql -Sql @"
select 'version|' || version();
select 'setting|' || name || '=' || setting from pg_settings where name in ('max_prepared_transactions','max_connections','default_transaction_isolation','statement_timeout','lock_timeout','idle_in_transaction_session_timeout','TimeZone') order by name;
select 'role_config|' || r.rolname || '|' || array_to_string(s.setconfig, ',') from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname in ('anon','authenticated','authenticator','supabase_auth_admin','postgres','supabase_storage_admin','service_role') order by 1;
select 'pg_lock_status_acl|' || coalesce(proacl::text, 'default(PUBLIC EXECUTE)') from pg_proc where proname = 'pg_lock_status';
select 'gtj5_owner|super=' || rolsuper || ',pg_monitor=' || pg_has_role('gtj5_owner','pg_monitor','member') || ',pg_read_all_stats=' || pg_has_role('gtj5_owner','pg_read_all_stats','member') || ',pg_read_all_data=' || pg_has_role('gtj5_owner','pg_read_all_data','member') from pg_roles where rolname = 'gtj5_owner';
select 'postmaster_start|' || pg_postmaster_start_time();
"@
    $rest = docker inspect "supabase_rest_$($J5.Ctx.ProjectId)" --format '{{.Config.Image}}|{{range .Config.Env}}{{println .}}{{end}}' 2>$null
    $pool = @($rest | Where-Object { $_ -match 'PGRST_DB_POOL' })
    $facts += 'postgrest_image|' + (($rest | Select-Object -First 1) -split '\|')[0]
    $facts += 'postgrest_db_pool_env|' + $(if ($pool.Count) { ($pool -join ',') } else { '미설정(PostgREST 기본값)' })
    Save-J5Raw 'env.txt' $facts

    $out += Invoke-J5Checks @(
        (Get-J5CheckSql 'E01' 'supabase_admin' 'max_prepared_transactions(준비된 거래 불가)' 'ALLOW:0' "select setting from pg_settings where name = 'max_prepared_transactions'"),
        (Get-J5CheckSql 'E02' 'supabase_admin' 'pg_lock_status ACL 이 기본(PUBLIC 실행)' 'ALLOW:default' "select coalesce(proacl::text, 'default') from pg_proc where proname = 'pg_lock_status'"),
        (Get-J5CheckSql 'E03' 'supabase_admin' '관찰 함수 소유자 gtj5_owner: superuser·pg_monitor·pg_read_all_stats 아님' 'ALLOW:false|false|false' "select rolsuper || '|' || pg_has_role('gtj5_owner','pg_monitor','member') || '|' || pg_has_role('gtj5_owner','pg_read_all_stats','member') from pg_roles where rolname = 'gtj5_owner'")
    )

    # 다른 역할(Auth 서비스 역할)의 열린 거래를 gtj5_owner 소유 접수 함수가 관찰하는지
    Reset-J5State "insert into gtj5.centers (id, closes_at) values (1, now() + interval '1 hour');"
    $B = Get-J5Base 2.0
    $bg = Start-J5Client 'env-auth-tx' ("\set VERBOSITY verbose`n" + (Get-J5WaitSql $B 0.0) +
        "begin;`nselect virtualxid from pg_locks where pid = pg_backend_pid() and locktype = 'virtualxid' and mode = 'ExclusiveLock' \gset`n\echo RES|vxid|:virtualxid`n\! sleep 2.5`ncommit;`n") -User 'supabase_auth_admin'
    $ac = Start-J5Client 'env-accept' ("\set VERBOSITY verbose`n" + (Get-J5WaitSql $B 1.0) +
        (Get-J5AcceptSql 1 'work' ([guid]::NewGuid().ToString()) '' '{}' 'vis' '{}'))
    Wait-J5Clients @($bg, $ac) 30
    $vx = Get-J5Res $bg 'vxid'
    $vis = Invoke-J5Scalar "select coalesce((select ('$vx' = any (observed_vxids))::text from gtj5.pending where label = 'vis'), 'none')"
    $out += New-Gt8Fact 'E04' 'gtj5_owner' 'supabase_auth_admin 의 열린 거래(행 쓰기 없음) virtualxid 가 접수 관찰 목록에 있음' 'true' $vis "vxid=$vx"

    # 관찰 조회 비용: 기본 상태와 열린 거래 40개 상태
    $c0 = Invoke-J5Scalar "select gtj5.observe_cost(2000)::text" -User 'postgres'
    $hold = Start-J5Pgbench 'env-hold40' "select pg_sleep(3);`n" @('-c', '40', '-j', '4', '-t', '1')
    Start-Sleep -Milliseconds 1500
    $c40 = Invoke-J5Scalar "select gtj5.observe_cost(2000)::text" -User 'postgres'
    $hold.Proc.WaitForExit(30000) | Out-Null
    Save-J5Raw 'observe-cost.txt' @("idle|$c0", "open40|$c40")
    $j40 = $c40 | ConvertFrom-Json
    $out += New-Gt8Fact 'E05' 'gtj5_owner' '열린 거래 40개일 때 관찰 조회가 그 40개를 모두 보는지(보유자 ≥ 40)' 'true' (ConvertTo-J5Bool ($j40.holders -ge 40)) "기본 $c0 / 40개 $c40"

    # 배경 보유자 표본 20초(20ms 간격): REST·Auth 가벼운 호출을 섞는다
    $samp = Start-J5Client 'env-sample' "call gtj5.sample_holders(1000, 20);`n"
    $api = $J5.Ctx.ApiUrl; $hdr = @{ apikey = $J5.Ctx.Publishable }
    $sw = [Diagnostics.Stopwatch]::StartNew(); $calls = 0
    while (-not $samp.Proc.HasExited -and $sw.Elapsed.TotalSeconds -lt 60) {
        try { Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$api/rest/v1/rpc/gtj5_clock" -Headers $hdr -ContentType 'application/json' -Body '{}' | Out-Null; $calls++ } catch { }
        try { Invoke-WebRequest -UseBasicParsing -Uri "$api/auth/v1/health" -Headers $hdr | Out-Null; $calls++ } catch { }
        Start-Sleep -Milliseconds 100
    }
    Wait-J5Clients @($samp) 90
    Export-J5Csv 'holders-local.csv' "select sample_no, sampled_at, virtualxid, pid, usename, application_name, backend_type, xact_age_ms from gtj5.holder_samples order by sample_no, pid" | Out-Null
    $hs = Invoke-J5Scalar @"
select jsonb_build_object('samples', count(distinct sample_no), 'samples_with_holder', count(distinct sample_no) filter (where pid is not null),
  'max_holders', (select max(c) from (select count(pid) c from gtj5.holder_samples group by sample_no) x),
  'max_age_ms', max(xact_age_ms), 'p99_age_ms', percentile_cont(0.99) within group (order by xact_age_ms),
  'by_app', (select jsonb_object_agg(k, n) from (select coalesce(application_name, '') || '/' || coalesce(backend_type, '') || '/' || coalesce(usename, '') k, count(*) n from gtj5.holder_samples where pid is not null group by 1) y))::text
from gtj5.holder_samples
"@
    Save-J5Raw 'holders-local-summary.json' @($hs, "http_calls=$calls")
    $out += New-Gt8Fact 'E06' 'postgres' '배경 보유자 표본 1000개 수집(요약은 holders-local-summary.json)' '1000' ([string](($hs | ConvertFrom-Json).samples))
    $out
}

# 관찰 실패·자기 값 불명이면 접수를 확정하지 않는다(05:68)
function Invoke-J5ObsFailure {
    Reset-J5State "insert into gtj5.centers (id, closes_at) values (1, now() + interval '1 hour');"
    $r = [guid]::NewGuid().ToString()
    $sql = @"
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\set n ''
update gtj5.ctl set observe_mode = 'fail' where id = 1;
\warn CHECK|O01|postgres|관찰 실패(주입) 때 접수|DENY:GT5O1:관찰 실패
set role postgres; select gtj5.accept(1, 'work', '$r'::uuid, null, '{}', 'obsfail', '{}'); reset role;
\warn CHECK|O02|supabase_admin|관찰 실패 뒤 접수 행 수(미확정)|ALLOW:0
select count(*)::text as n from gtj5.pending \gset
\warn ROWS|:n
update gtj5.ctl set observe_mode = 'noself' where id = 1;
\warn CHECK|O03|postgres|자기 가상 ID 불명(주입) 때 접수|DENY:GT5O2:자기 가상 ID 불명
set role postgres; select gtj5.accept(1, 'work', '$r'::uuid, null, '{}', 'obsfail', '{}'); reset role;
\warn CHECK|O04|supabase_admin|자기 값 불명 뒤 접수 행 수|ALLOW:0
select count(*)::text as n from gtj5.pending \gset
\warn ROWS|:n
update gtj5.ctl set observe_mode = 'all' where id = 1;
\warn CHECK|O05|postgres|관찰 정상 복귀 뒤 같은 R 재전송은 새 접수|ALLOW:ACCEPTED|1
set role postgres;
select gtj5.accept(1, 'work', '$r'::uuid, null, '{}', 'obsfail', '{}') ->> 'status' as st \gset
reset role;
select :'st' || '|' || (select count(*) from gtj5.pending) as n \gset
\warn ROWS|:n
\warn SECTION|END|-|끝
"@
    @(Read-Gt8Checks -Lines (Invoke-J5Sql -Sql $sql))
}

# 무관한 장기 거래까지 기다리는 지연과 idle_in_transaction_session_timeout 의 상한 효과
function Invoke-J5LongTx {
    $out = @()
    foreach ($v in @(@{ N = 'plain'; Pre = '' }, @{ N = 'idle-timeout-1500ms'; Pre = "set idle_in_transaction_session_timeout = '1500ms';`n" })) {
        Reset-J5State "insert into gtj5.centers (id, closes_at) values (1, now() + interval '1 hour');"
        $B = Get-J5Base 2.0
        $l = Start-J5Client "longtx-$($v.N)-holder" ("\set VERBOSITY verbose`n" + $v.Pre + (Get-J5WaitSql $B 0.0) +
            "begin;`nselect 1;`n\! sleep 5`ncommit;`n") -User 'supabase_auth_admin'
        $a = Start-J5Client "longtx-$($v.N)-accept" ("\set VERBOSITY verbose`n" + (Get-J5WaitSql $B 1.0) +
            (Get-J5AcceptSql 1 'deadline' ([guid]::NewGuid().ToString()) '' '{}' 'longwait' '{}') + (Get-J5ExecSql -N 500 -Sleep 0.02))
        Wait-J5Clients @($l, $a) 40
        Save-J5Raw "longtx-$($v.N)-clients.txt" (@('## holder') + $l.Lines + @('## accept') + $a.Lines)
        $e2e = Invoke-J5Scalar "select round(extract(epoch from (executed_at - received_at)) * 1000)::text || '|' || result_code || '|' || observed_count from gtj5.results where label = 'longwait'"
        Save-J5Raw "longtx-$($v.N)-result.txt" @("e2e_ms|code|observed=$e2e")
        $ms = [int]($e2e -split '\|')[0]
        if ($v.N -eq 'plain') {
            $out += New-Gt8Fact 'L01' '모형' '무관한 열린 거래(5초)가 끝날 때까지 실행이 미뤄짐(접수 뒤 대기 ≥ 3.5초, 결과 OK)' 'true|OK' ((ConvertTo-J5Bool ($ms -ge 3500)) + '|' + ($e2e -split '\|')[1]) "e2e_ms|code|observed=$e2e"
        } else {
            $killed = ConvertTo-J5Bool ($l.Lines -match '25P03')
            $out += New-Gt8Fact 'L02' '모형' 'idle_in_transaction_session_timeout 1.5초면 보유 거래가 끊기고(25P03) 대기가 1.5초 안쪽' 'true|true|OK' ($killed + '|' + (ConvertTo-J5Bool ($ms -lt 1500)) + '|' + ($e2e -split '\|')[1]) "e2e_ms|code|observed=$e2e"
        }
    }
    $out
}

# 풀 대기와 진입 뒤 대기의 분리: 경로 1 RPC(PostgREST 기본 풀), 경로 2 직접 연결(클라이언트 쪽 연결 대기 모형)
function Invoke-J5Pool {
    $out = @()
    Reset-J5State
    $B = Get-J5Base 3.0
    # 마감: 경로 1 은 D1 = B+5, 경로 2 는 D2 = B+12
    Invoke-J5Sql -Strict -Sql ("insert into gtj5.centers (id, closes_at) values (1, '$B'::timestamptz + interval '5 seconds'), (2, '$B'::timestamptz + interval '12 seconds');") | Out-Null
    $D1 = Invoke-J5Scalar "select to_char(('$B'::timestamptz + interval '5 seconds') at time zone 'UTC', 'YYYY-MM-DD""T""HH24:MI:SS.MS""Z""')"
    $ctl = Start-J5Client 'pool-gate' ((Get-J5WaitSql $B 2.5) + "select pg_advisory_lock(75001, 11);`n" + (Get-J5WaitSql $B 5.5) + "select pg_advisory_unlock(75001, 11);`n")
    $jsonl = Join-Path $J5.Raw 'pool-rest.jsonl'
    $env:GTJ5_API = $J5.Ctx.ApiUrl; $env:GTJ5_KEY = $J5.Ctx.Publishable
    try {
        $node = Start-Process -FilePath node -ArgumentList @((Join-Path $PSScriptRoot 'j5-pool.mjs'), $jsonl, $D1, '11', '11', '2400') -NoNewWindow -PassThru `
            -RedirectStandardOutput (Join-Path $J5.Work 'node.out') -RedirectStandardError (Join-Path $J5.Work 'node.err')
        if (-not $node.WaitForExit(60000)) { $node.Kill(); throw 'node 시간 초과' }
    } finally { Remove-Item Env:GTJ5_KEY -ErrorAction SilentlyContinue; Remove-Item Env:GTJ5_API -ErrorAction SilentlyContinue }
    Wait-J5Clients @($ctl) 30
    $recs = @(Get-Content -Encoding UTF8 $jsonl | ForEach-Object { $_ | ConvertFrom-Json })
    $D1ms = [DateTimeOffset]::Parse($D1).ToUnixTimeMilliseconds()
    $ms = { param($iso) [DateTimeOffset]::Parse($iso).ToUnixTimeMilliseconds() }
    $pool = $recs | Where-Object { $_.kind -eq 'req' -and $_.label -eq 'rest_pool' }
    $rin = $recs | Where-Object { $_.kind -eq 'req' -and $_.label -eq 'rest_in' }
    $sleeps = @($recs | Where-Object { $_.kind -eq 'req' -and $_.label -like 'sleep*' })
    $poolSent = & $ms $pool.sent_db; $poolT = & $ms $pool.json.t
    $inSent = & $ms $rin.sent_db; $inT = & $ms $rin.json.t; $inRecv = & $ms $rin.recv_db
    $early = @($sleeps | Where-Object { $_.status -eq 200 -and ((& $ms $_.json) - $D1ms) -lt -1000 }).Count
    $summary = [ordered]@{
        D = $D1; rest_in = @{ sent_minus_D_ms = $inSent - $D1ms; t_minus_D_ms = $inT - $D1ms; resp_minus_D_ms = $inRecv - $D1ms; entry_wait_ms = $inT - $inSent }
        rest_pool = @{ sent_minus_D_ms = $poolSent - $D1ms; t_minus_D_ms = $poolT - $D1ms; pool_wait_ms = $poolT - $poolSent }
        sleepers_entered_before_D_minus_1s = $early; sleepers = $sleeps.Count
        sleeper_status = (($sleeps | ForEach-Object { $_.status }) -join ',')
    }
    Save-J5Raw 'pool-rest-summary.json' @(($summary | ConvertTo-Json -Depth 5))
    $out += Invoke-J5Checks @(
        (Get-J5CheckSql 'P01' '모형' 'RPC 진입 뒤 정지 요청(D-2초 진입, 관문 대기 D+0.5): t < D 유지·결과 OK' 'ALLOW:OK|true' "select result_code || '|' || (received_at < (select closes_at from gtj5.centers where id = 1)) from gtj5.results where label = 'rest_in'"),
        (Get-J5CheckSql 'P02' '모형' 'RPC 풀 대기 요청(D-1초 송신): t ≥ D 라 마감(CLOSED)' 'ALLOW:CLOSED|true' "select result_code || '|' || (received_at >= (select closes_at from gtj5.centers where id = 1)) from gtj5.results where label = 'rest_pool'")
    )
    $out += New-Gt8Fact 'P03' 'node' 'RPC 풀 대기 요청의 HTTP 송신은 D 전이고 풀 대기(송신→t) ≥ 1초' 'true|true' ((ConvertTo-J5Bool ($poolSent -lt $D1ms)) + '|' + (ConvertTo-J5Bool (($poolT - $poolSent) -ge 1000))) ("pool_wait_ms={0}" -f ($poolT - $poolSent))
    $out += New-Gt8Fact 'P04' 'node' 'PostgREST 풀 동시 실행 수 실측(D-1초 전에 DB 에 들어간 잠자는 요청 + 정지 요청 1)' '10' ([string]($early + 1)) "sleepers=$($sleeps.Count), status=$($summary.sleeper_status)"

    # 경로 2: 직접 연결. 바쁜 연결 2개(D2-2 ~ D2+0.6)가 끝나야 요청이 연결을 얻는 클라이언트 쪽 대기 모형
    $busy = @()
    foreach ($i in 1, 2) {
        $busy += Start-J5Client "pool-direct-busy$i" ((Get-J5WaitSql $B 10.0) + "select pg_sleep(2.6);`n\! touch /tmp/gtj5/slot$i`n")
    }
    docker exec $J5.C sh -c 'rm -f /tmp/gtj5/slot1 /tmp/gtj5/slot2' | Out-Null
    $g2 = Start-J5Client 'pool-direct-gate' ((Get-J5WaitSql $B 9.5) + "select pg_advisory_lock(75001, 12);`n" + (Get-J5WaitSql $B 12.5) + "select pg_advisory_unlock(75001, 12);`n")
    $inDb = Start-J5Client 'pool-direct-in' ("\set VERBOSITY verbose`n" + (Get-J5WaitSql $B 10.0) +
        (Get-J5AcceptSql 2 'deadline' ([guid]::NewGuid().ToString()) '' '{}' 'direct_in' '{"stall":"before_insert","gate":12}') + (Get-J5ExecSql))
    $pooled = Start-J5Client 'pool-direct-wait' ("\set VERBOSITY verbose`n" + (Get-J5WaitSql $B 11.0) +
        "\! date -u +RES\|created\|%Y-%m-%dT%H:%M:%S.%NZ`n\! while [ ! -f /tmp/gtj5/slot1 ] && [ ! -f /tmp/gtj5/slot2 ]; do sleep 0.01; done`n" +
        (Get-J5AcceptSql 2 'deadline' ([guid]::NewGuid().ToString()) '' '{}' 'direct_pool' '{}') + (Get-J5ExecSql))
    Wait-J5Clients (@($g2, $inDb, $pooled) + $busy) 60
    Save-J5Raw 'pool-direct-clients.txt' (@($g2, $inDb, $pooled) + $busy | ForEach-Object { "## $($_.Name)"; $_.Lines })
    $created = (Get-J5Res $pooled 'created')
    $out += Invoke-J5Checks @(
        (Get-J5CheckSql 'P05' '모형' '직접 연결 진입 뒤 정지 요청(D2-2초 진입): t < D2 유지·결과 OK' 'ALLOW:OK|true' "select result_code || '|' || (received_at < (select closes_at from gtj5.centers where id = 2)) from gtj5.results where label = 'direct_in'"),
        (Get-J5CheckSql 'P06' '모형' "직접 연결 대기 요청(D2-1초 생성, 연결 획득 뒤 진입): 생성 < D2 ≤ t, 마감(CLOSED)" 'ALLOW:true|CLOSED|true' "select ('$created'::timestamptz < c.closes_at)::text || '|' || r.result_code || '|' || (r.received_at >= c.closes_at) from gtj5.results r, gtj5.centers c where r.label = 'direct_pool' and c.id = 2")
    )
    Export-J5Csv 'pool-results.csv' "select label, result_code, received_at, observed_count, executed_at, (select closes_at from gtj5.centers c where c.id = r.center_id) as d from gtj5.results r order by exec_seq" | Out-Null
    $out
}

# 시계 역행: 실행 중 보정값을 -2초로 바꿔 감시·검출·멈춤·격리·재개를 본다(쟁점 3 가)
function Invoke-J5Clock {
    $out = @()
    Reset-J5State "insert into gtj5.centers (id, closes_at, work_ms) values (1, now() + interval '1 hour', 1), (2, now() + interval '1 hour', 1);"
    $wd = Start-J5Client 'clock-watchdog' "call gtj5.watchdog(240, 50);`n"
    $bench = Start-J5Pgbench 'clock-bench' (Get-J5BenchScript -RandomCenter -Polls 600) @('-c', '6', '-j', '3', '-T', '8', '-D', 'k=0', '-D', 'ncenters=2', '-D', 'tag=clock')
    Start-Sleep -Seconds 3
    # 역행 폭 15초: 시험 동안 보정 시계가 기록된 최대 t 를 따라잡지 못하게 해 재개 거절을 확인한다
    $inj = Invoke-J5Scalar "update gtj5.ctl set clock_offset = '-15 seconds' where id = 1 returning clock_timestamp()::text"
    $bench.Proc.WaitForExit(60000) | Out-Null
    $wd.Proc.WaitForExit(60000) | Out-Null
    Wait-J5Clients @($wd) 5
    Save-J5Raw 'clock-bench.txt' (Get-Content -Encoding UTF8 $bench.Out, $bench.Err -ErrorAction SilentlyContinue)
    $state = Invoke-J5Scalar @"
select jsonb_build_object('first_halt', (select kind from gtj5.events where kind like 'halt:%' order by id limit 1),
  'halts', (select count(*) from gtj5.events where kind like 'halt:%'),
  'detect_ms', (select round(extract(epoch from (halted_at - '$inj'::timestamptz)) * 1000) from gtj5.ctl),
  'suspect_after_seq', (select suspect_after_seq from gtj5.ctl),
  'suspects_pending', (select count(*) from gtj5.pending p, gtj5.ctl c where c.suspect_after_seq is not null and p.accept_seq > c.suspect_after_seq),
  'suspects_executed', (select count(*) from gtj5.results r, gtj5.ctl c where c.suspect_after_seq is not null and r.accept_seq > c.suspect_after_seq),
  'pending', (select count(*) from gtj5.pending), 'results', (select count(*) from gtj5.results),
  'ticks', (select jsonb_agg(t) from gtj5.ticks t))::text
"@
    Save-J5Raw 'clock-state.json' @($state, "injected_at=$inj")
    $s = $state | ConvertFrom-Json
    $kinds = Invoke-J5Scalar "select string_agg(distinct kind, ',') from gtj5.events where kind like 'halt:%'"
    $out += New-Gt8Fact 'K01' '모형' '주입 뒤 시계·역전 검출기(감시 clock_regression, 접수 D2·D3, 실행 D1) 중 하나가 멈춤, 감시가 격리 경계를 남김' 'true|true' ((ConvertTo-J5Bool ([string]$s.first_halt -match '^halt:(clock_regression|clock_regression_at_accept|inversion_at_accept|inversion_at_execute)$')) + '|' + (ConvertTo-J5Bool ($null -ne $s.suspect_after_seq))) "first=$($s.first_halt), 검출 종류=$kinds, halts=$($s.halts)"
    $out += New-Gt8Fact 'K02' '모형' '주입부터 멈춤까지 500ms 미만' 'true' (ConvertTo-J5Bool ($null -ne $s.detect_ms -and [double]$s.detect_ms -lt 500)) "detect_ms=$($s.detect_ms)"
    $out += New-Gt8Fact 'K03' '모형' '역행 뒤 접수(격리 대상) 중 멈춤 전에 실행된 건 0' '0' ([string]$s.suspects_executed) "suspects_pending=$($s.suspects_pending)"
    $chk = @"
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\set n ''
\warn CHECK|K04|postgres|멈춘 동안 새 접수는 HALTED|ALLOW:HALTED
set role postgres; select gtj5.accept(1, 'work', gen_random_uuid(), null, '{}', 'k04', '{}') ->> 'status' as n \gset
reset role;
\warn ROWS|:n
\warn CHECK|K05|postgres|멈춘 동안 남은 접수 실행도 HALTED|ALLOW:HALTED
select coalesce((select gtj5.execute(id, '{}') ->> 'status' from gtj5.pending order by received_at limit 1), 'HALTED') as n \gset
\warn ROWS|:n
\warn CHECK|K06|supabase_admin|시계가 기록된 최대 t 를 지나기 전 재개 거절|ALLOW:REFUSED|clock_behind_hwm
select coalesce(r ->> 'status', '') || '|' || coalesce(r ->> 'why', '') as n from gtj5.operator_resume('reject_uncertain') r \gset
\warn ROWS|:n
\warn SECTION|END|-|끝
"@
    $out += @(Read-Gt8Checks -Lines (Invoke-J5Sql -Sql $chk))
    # 운영자는 시계가 기록된 최대 t 를 지날 때까지 기다렸다가 다시 재개를 시도한다(1초 간격)
    $tries = @()
    for ($i = 0; $i -lt 30; $i++) {
        $res = Invoke-J5Scalar "select gtj5.operator_resume('reject_uncertain')::text"
        $tries += $res
        if (($res | ConvertFrom-Json).status -ne 'REFUSED') { break }
        Start-Sleep -Seconds 1
    }
    Save-J5Raw 'clock-resume.json' $tries
    $j = $res | ConvertFrom-Json
    $out += New-Gt8Fact 'K07' '운영자' '시계가 최대 t 를 지난 뒤 재개(격리 대상 ORDER_UNCERTAIN 처리 수 = 남은 격리 대상 수)' "RESUMED|$($s.suspects_pending)" ("{0}|{1}" -f $j.status, $j.rejected_uncertain)
    Invoke-J5DrainAll @(1, 2)
    $out += Invoke-J5Checks @(
        (Get-J5CheckSql 'K08' '모형' '재개 뒤 남은 접수 0, 효과 중복 0, 접수 순번 빈칸 0(누락 없음)' 'ALLOW:0|0|0' "select (select count(*) from gtj5.pending) || '|' || (select count(*) from (select command_id from gtj5.effects group by 1 having count(*) > 1) d) || '|' || ((select max(accept_seq) - min(accept_seq) + 1 from gtj5.results) - (select count(*) from gtj5.results))"),
        (Get-J5CheckSql 'K09' '모형' '격리 대상을 뺀 실행 순서가 센터별 (t, vxid) 순서와 같음(역전 0)' 'ALLOW:0' (Get-J5InversionSql "result_code <> 'ORDER_UNCERTAIN'")),
        (Get-J5CheckSql 'K10' 'postgres' '재개 뒤 새 접수는 ACCEPTED 이고 t 가 기록된 최대 t 보다 늦음' 'ALLOW:ACCEPTED|true' "select (a ->> 'status') || '|' || ((a ->> 't')::timestamptz > (select max(received_at) from gtj5.results)) from (select gtj5.accept(1, 'work', gen_random_uuid(), null, '{}', 'k10', '{}') a) x")
    )
    Export-J5Csv 'clock-results.csv' "select center_id, label, result_code, received_at, arrival_vxid, accept_seq, exec_seq, executed_at from gtj5.results order by exec_seq" | Out-Null
    $out
}

function Invoke-J5DrainAll {
    param([int[]]$Centers)
    foreach ($c in $Centers) {
        for ($i = 0; $i -lt 2000; $i++) {
            $r = Invoke-J5Scalar "select gtj5.drain_one($c) ->> 'status'" -User 'postgres'
            if ($r -eq 'EMPTY') { break }
            if ($r -eq 'HALTED') { throw "drain 중 멈춤(센터 $c)" }
            if ($r -ne 'DONE') { Start-Sleep -Milliseconds 20 }
        }
    }
}

# 센터별 실행 순서가 (t, vxid) 순서와 다른 인접 쌍 수
function Get-J5InversionSql {
    param([string]$Where = 'true')
    "select count(*) from (select center_id, received_at, arrival_vxid, lag(received_at) over w as pt, lag(arrival_vxid) over w as pv from gtj5.results where $Where window w as (partition by center_id order by exec_seq)) x where pt is not null and (received_at < pt or (received_at = pt and arrival_vxid collate ""C"" < pv collate ""C""))"
}

# 재시작(정상 docker restart / 비정상 docker kill + start): 멈춤·가상 ID 재사용·운영자 재개·누락·중복 검사
function Invoke-J5Restart {
    param([ValidateSet('graceful', 'crash')] [string]$Mode)
    $out = @(); $p = if ($Mode -eq 'graceful') { 'R' } else { 'X' }
    Reset-J5State "insert into gtj5.centers (id, closes_at, work_ms) values (1, now() + interval '1 hour', 2), (2, now() + interval '1 hour', 2), (3, now() + interval '1 hour', 0);"
    # 실행하지 않는 접수 하나(재시작을 넘어 남는 확정 접수)
    $keep = Invoke-J5Scalar "select gtj5.accept(3, 'work', gen_random_uuid(), null, '{}', 'kept', '{}') ->> 'status'" -User 'postgres'
    $tag = "rs-$Mode"
    $script = Get-J5BenchScript -RandomCenter -StallPct 30 -Polls 600
    $sf = New-J5File "$tag.pgb" $script
    $env:PGPASSWORD = $J5.PgPassword
    try {
        $bench = Start-Process -FilePath docker -ArgumentList @('run', '--rm', '--network', $J5.Network, '-e', 'PGPASSWORD', '-v', "$($J5.Work):/w",
            '--entrypoint', 'pgbench', $J5.Image, '-h', $J5.C, '-p', '5432', '-U', 'postgres', '-d', 'postgres', '-n', '-c', '8', '-j', '2', '-T', '30',
            '-D', 'k=0', '-D', 'ncenters=2', '-D', "tag=$tag", '-l', "--log-prefix=/w/$tag", '-f', "/w/$tag.pgb") `
            -RedirectStandardOutput (Join-Path $J5.Work "$tag.out") -RedirectStandardError (Join-Path $J5.Work "$tag.err") -NoNewWindow -PassThru
    } finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 3
    # 재시작 직전 가상 ID 표본(새 연결 1000개). 재시작 뒤 같은 방식 표본과 슬롯별로 비교한다
    Invoke-J5Pgbench "$tag-vxpre.pgb" "insert into gtj5.vx_post (v, phase) select virtualxid, 'pre' from pg_locks where pid = pg_backend_pid() and locktype = 'virtualxid' and mode = 'ExclusiveLock';`n" @('-C', '-c', '20', '-j', '4', '-t', '50') | Out-Null
    Start-Sleep -Seconds 2
    $preEpoch = Invoke-J5Scalar "select pg_postmaster_start_time()::text"
    $t0 = Get-Date
    if ($Mode -eq 'graceful') { docker restart -t 10 $J5.C | Out-Null } else { docker kill -s KILL $J5.C | Out-Null; docker start $J5.C | Out-Null }
    $readyMs = Wait-J5DbReady 180
    $downMs = [int]((Get-Date) - $t0).TotalMilliseconds
    $bench.WaitForExit(120000) | Out-Null
    docker exec $J5.C mkdir -p /tmp/gtj5 | Out-Null
    $snap = Invoke-J5Scalar "select jsonb_build_object('epoch_changed', (select epoch from gtj5.ctl) <> pg_postmaster_start_time(), 'pending', (select count(*) from gtj5.pending), 'results', (select count(*) from gtj5.results), 'pending_ids', (select jsonb_agg(id) from gtj5.pending))::text"
    Save-J5Raw "restart-$Mode-snapshot.json" @($snap, "pre_epoch=$preEpoch", "down_ms=$downMs", "ready_ms=$readyMs", "kept_accept=$keep")
    $sj = $snap | ConvertFrom-Json
    $out += New-Gt8Fact "${p}01" '모형' "재시작($Mode) 뒤 epoch 가 바뀌고 확정 접수가 남아 있음(≥1)" 'true|true' ((ConvertTo-J5Bool $sj.epoch_changed) + '|' + (ConvertTo-J5Bool ([int]$sj.pending -ge 1))) "pending=$($sj.pending), results=$($sj.results), 재기동 ${downMs}ms"
    $chk = @"
\set ON_ERROR_STOP 0
\set VERBOSITY verbose
\set n ''
\warn CHECK|${p}02|postgres|재시작 뒤 첫 실행은 멈춤(restart_detected)|ALLOW:HALTED|restart_detected
select (r ->> 'status') || '|' || (r ->> 'reason') as n from (select gtj5.execute((select id from gtj5.pending order by received_at limit 1), '{}') r) x \gset
\warn ROWS|:n
\warn CHECK|${p}03|postgres|멈춘 동안 새 접수는 HALTED|ALLOW:HALTED
select gtj5.accept(1, 'work', gen_random_uuid(), null, '{}', 'during', '{}') ->> 'status' as n \gset
\warn ROWS|:n
\warn SECTION|END|-|끝
"@
    $out += @(Read-Gt8Checks -Lines (Invoke-J5Sql -Sql $chk -User 'postgres'))
    # 가상 ID 재사용: 재시작 뒤 새 거래 2000개의 가상 ID 가 재시작 전 저장값과 겹치는지
    Invoke-J5Pgbench "$tag-vx.pgb" "insert into gtj5.vx_post (v, phase) select virtualxid, 'post' from pg_locks where pid = pg_backend_pid() and locktype = 'virtualxid' and mode = 'ExclusiveLock';`n" @('-C', '-c', '20', '-j', '4', '-t', '50') | Out-Null
    $reuse = Invoke-J5Scalar @"
with pre as (select arrival_vxid v from gtj5.pending union select unnest(observed_vxids) from gtj5.pending union select arrival_vxid from gtj5.results
             union select v from gtj5.vx_post where phase = 'pre'),
 post as (select v from gtj5.vx_post where phase = 'post')
select jsonb_build_object('pre_values', (select count(*) from pre), 'post_values', (select count(distinct v) from post),
  'pre_min_lxid', (select min(split_part(v, '/', 2)::bigint) from pre), 'pre_max_lxid', (select max(split_part(v, '/', 2)::bigint) from pre),
  'post_min_lxid', (select min(split_part(v, '/', 2)::bigint) from post), 'post_max_lxid', (select max(split_part(v, '/', 2)::bigint) from post),
  'reused', (select count(*) from pre where v in (select v from post)), 'examples', (select jsonb_agg(v) from (select v from pre where v in (select v from post) limit 5) e))::text
"@
    # 같은 슬롯(proc 번호)의 거래 번호가 재시작 뒤 작은 값에서 다시 시작하는지(= 재시작을 넘으면 같은 가상 ID 값이 다시 나온다)
    $restartProcs = Invoke-J5Scalar @"
with pp as (select split_part(v, '/', 1) p, max(split_part(v, '/', 2)::bigint) mx from gtj5.vx_post where phase = 'pre' group by 1),
 qq as (select split_part(v, '/', 1) p, min(split_part(v, '/', 2)::bigint) mn from gtj5.vx_post where phase = 'post' group by 1)
select count(*) filter (where qq.mn < pp.mx) || '|' || count(*) from pp join qq using (p)
"@
    Save-J5Raw "restart-$Mode-vxid-reuse.json" @($reuse, "procs_restarted|procs_common=$restartProcs")
    $out += New-Gt8Fact "${p}10" '모형' '재시작 전후 공통 슬롯 중 거래 번호가 재시작 뒤 더 작은 값에서 다시 시작한 슬롯 ≥ 1(재시작을 넘는 가상 ID 재사용 원인)' 'true' (ConvertTo-J5Bool ([int]($restartProcs -split '\|')[0] -ge 1)) "재시작한 슬롯|공통 슬롯=$restartProcs, $reuse"
    $res = Invoke-J5Scalar "select gtj5.operator_resume(null)::text"
    $out += New-Gt8Fact "${p}04" '운영자' '운영자 재개(이전 epoch 관찰 목록은 모두 끝난 것으로 처리)' 'RESUMED|restart_detected' ((($res | ConvertFrom-Json).status) + '|' + (($res | ConvertFrom-Json).prev_reason))
    Invoke-J5DrainAll @(1, 2, 3)
    $ids = @($sj.pending_ids | Where-Object { $_ })
    $idList = if ($ids.Count) { ($ids | ForEach-Object { "'$_'" }) -join ',' } else { "'00000000-0000-0000-0000-000000000000'" }
    $out += Invoke-J5Checks @(
        (Get-J5CheckSql "${p}05" '모형' '재시작 때 남은 확정 접수가 모두 한 번씩 실행됨(결과 없는 것 0)' 'ALLOW:0' "select count(*) from unnest(array[$idList]::uuid[]) i where not exists (select 1 from gtj5.results r where r.command_id = i)"),
        (Get-J5CheckSql "${p}06" '모형' '남은 접수 0, 효과 중복 0' 'ALLOW:0|0' "select (select count(*) from gtj5.pending) || '|' || (select count(*) from (select command_id from gtj5.effects group by 1 having count(*) > 1) d)"),
        (Get-J5CheckSql "${p}07" '모형' '재시작을 넘어 센터별 실행 순서 = (t, vxid) 순서(역전 0)' 'ALLOW:0' (Get-J5InversionSql)),
        (Get-J5CheckSql "${p}08" 'postgres' '재개 뒤 새 접수는 ACCEPTED' 'ALLOW:ACCEPTED' "select gtj5.accept(1, 'work', gen_random_uuid(), null, '{}', 'after', '{}') ->> 'status'")
    )
    # 클라이언트 쪽 대조: pgbench 기록으로 끝난 요청과 진행 중이던 요청의 X8
    $logs = @(Get-ChildItem -LiteralPath $J5.Work -Filter "$tag.*" | Where-Object { $_.Name -match "^$([regex]::Escape($tag))\.\d+" })
    $per = @{}
    foreach ($f in $logs) { foreach ($line in Get-Content -LiteralPath $f.FullName) { $c = [int]($line -split ' ')[0]; if (-not $per.ContainsKey($c)) { $per[$c] = 0 }; $per[$c]++ } }
    $rows = @(); foreach ($c in 0..7) { $n = if ($per.ContainsKey($c)) { $per[$c] } else { 0 }; $rows += "($c,$n)" }
    $x8 = Invoke-J5Scalar @"
with cl(c, n) as (values $($rows -join ',')),
 done_req as (select c, k from cl, generate_series(1, n) k),
 inflight as (select c, n + 1 k from cl)
select jsonb_build_object(
  'completed', (select count(*) from done_req),
  'completed_not_done', (select count(*) from done_req d where gtj5.x8('work', gtj5.rid(d.c, d.k, '$tag')) ->> 'state' <> 'DONE'),
  'inflight_done', (select count(*) from inflight i where gtj5.x8('work', gtj5.rid(i.c, i.k, '$tag')) ->> 'state' = 'DONE'),
  'inflight_unknown', (select count(*) from inflight i where gtj5.x8('work', gtj5.rid(i.c, i.k, '$tag')) ->> 'state' = 'UNKNOWN'),
  'inflight_pending', (select count(*) from inflight i where gtj5.x8('work', gtj5.rid(i.c, i.k, '$tag')) ->> 'state' = 'PENDING'))::text
"@ -User 'postgres'
    Save-J5Raw "restart-$Mode-x8.json" @($x8, ('pgbench_out: ' + ((Get-Content -Encoding UTF8 (Join-Path $J5.Work "$tag.out") -ErrorAction SilentlyContinue) -join ' / ')))
    $xj = $x8 | ConvertFrom-Json
    $out += New-Gt8Fact "${p}09" 'X8 모형' '응답을 받은 요청은 모두 DONE, 진행 중이던 요청은 DONE 또는 UNKNOWN(PENDING 0)' '0|0' ("{0}|{1}" -f $xj.completed_not_done, $xj.inflight_pending) "completed=$($xj.completed), inflight_done=$($xj.inflight_done), inflight_unknown=$($xj.inflight_unknown)"
    Export-J5Csv "restart-$Mode-results.csv" "select center_id, label, result_code, received_at, arrival_vxid, epoch, accept_seq, exec_seq, executed_at from gtj5.results order by exec_seq" | Out-Null
    $out
}

# 가상 ID 재사용: 같은 DB 실행(epoch) 안에서는 슬롯별 거래 번호가 이어져 값이 겹치지 않고, 재시작하면 번호가 다시 시작한다.
# 관찰 목록의 값이 다른 거래에 다시 쓰이면 실행은 그 무관한 거래를 기다릴 뿐(지연, 주입으로 확인), 이전 epoch 목록은 보지 않는다.
function Invoke-J5VxidReuse {
    $out = @()
    Reset-J5State "insert into gtj5.centers (id, closes_at) values (1, now() + interval '1 hour');"
    $e0 = Invoke-J5Scalar "select pg_postmaster_start_time()::text"
    $r = Invoke-J5Pgbench 'vxid-churn.pgb' "insert into gtj5.vx_post (v) select virtualxid from pg_locks where pid = pg_backend_pid() and locktype = 'virtualxid' and mode = 'ExclusiveLock';`n" @('-C', '-c', '4', '-j', '2', '-t', '150')
    $e1 = Invoke-J5Scalar "select pg_postmaster_start_time()::text"
    $d = Invoke-J5Scalar "select jsonb_build_object('values', count(*), 'distinct', count(distinct v), 'dup_values', (select count(*) from (select v from gtj5.vx_post group by v having count(*) > 1) x), 'examples', (select jsonb_agg(v) from (select v from gtj5.vx_post group by v having count(*) > 1 order by count(*) desc limit 5) y))::text from gtj5.vx_post"
    Save-J5Raw 'vxid-reuse-within-epoch.json' @($d, "epoch_before=$e0", "epoch_after=$e1", ($r.Lines -join ' / '))
    $dj = $d | ConvertFrom-Json
    $procs = Invoke-J5Scalar "select count(distinct split_part(v, '/', 1))::text from gtj5.vx_post"
    # 슬롯(proc 번호)은 다시 쓰이지만 거래 번호는 슬롯별로 이어져 같은 epoch 안에서는 값이 겹치지 않는다
    $out += New-Gt8Fact 'V01' '모형' '같은 epoch 안 새 연결 600개: 슬롯은 다시 쓰이나(슬롯 수 < 600) 가상 ID 값 겹침 0, epoch 불변' 'true|0|true' ((ConvertTo-J5Bool ([int]$procs -lt 600)) + '|' + $dj.dup_values + '|' + (ConvertTo-J5Bool ($e0 -eq $e1))) "values=$($dj.values), distinct=$($dj.distinct), 슬롯 수=$procs"

    foreach ($v in @(@{ Id = 'V02'; Old = $false }, @{ Id = 'V03'; Old = $true })) {
        $q = Invoke-J5Scalar "select gtj5.accept(1, 'work', gen_random_uuid(), null, '{}', '$($v.Id)', '{}') ->> 'id'" -User 'postgres'
        $u = Start-J5Client "vxid-$($v.Id)-holder" "begin;`nselect 1;`n\! sleep 3`ncommit;`n" -User 'supabase_auth_admin'
        $vx = $null
        for ($i = 0; $i -lt 40 -and -not $vx; $i++) {
            Start-Sleep -Milliseconds 100
            $vx = Invoke-J5Scalar "select coalesce((select l.virtualxid from pg_locks l join pg_stat_activity a on a.pid = l.pid where a.usename = 'supabase_auth_admin' and a.state = 'idle in transaction' and l.locktype = 'virtualxid' and l.mode = 'ExclusiveLock' limit 1), '')"
        }
        # 재사용 주입: 접수 행의 관찰 목록을 지금 살아 있는 무관한 거래의 값으로 바꾼다(V03 은 이전 epoch 로 표시)
        $epochSql = if ($v.Old) { ", epoch = epoch - interval '1 hour'" } else { '' }
        Invoke-J5Sql -Strict -Sql "update gtj5.pending set observed_vxids = array['$vx']$epochSql where id = '$q';" | Out-Null
        $first = Invoke-J5Scalar "select (r ->> 'status') || '|' || coalesce(r ->> 'why', r ->> 'code', '') from (select gtj5.execute('$q', '{}') r) x" -User 'postgres'
        Wait-J5Clients @($u) 20
        $final = Invoke-J5Scalar "select (r ->> 'status') || '|' || coalesce(r ->> 'code', '') from (select gtj5.execute('$q', '{}') r) x" -User 'postgres'
        if ($v.Old) {
            $out += New-Gt8Fact 'V03' '모형' '이전 epoch 관찰 목록은 보유 여부를 보지 않음: 같은 값의 무관한 거래가 살아 있어도 바로 실행' 'DONE|OK' $first "holder_vxid=$vx"
        } else {
            $out += New-Gt8Fact 'V02' '모형' '같은 epoch 에서 관찰 값이 무관한 살아 있는 거래와 겹치면 그 거래가 끝날 때까지 미룸(지연만), 끝난 뒤 실행' 'PENDING|observed|DONE|OK' "$first|$final" "holder_vxid=$vx"
        }
    }
    $out
}
