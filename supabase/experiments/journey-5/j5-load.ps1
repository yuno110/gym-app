# 부하: 대량 경합에서 순서 불변식(관찰 켬/끔), 센터별 처리량·잠금 대기, 25 보관 비용
# (08:31, 03:392, 04:827, 05:439, 04:639, 03:705)

# pgbench 한 거래 = 접수 1 + 끝 상태까지 X7 모형 반복(사이 2ms). 변수 k 는 클라이언트별로 유지된다.
function Get-J5BenchScript {
    param([switch]$RandomCenter, [int]$StallPct = 0, [int]$StallMinMs = 1, [int]$StallMaxMs = 30, [int]$Polls = 600, [int]$SleepMs = 2)
    $sb = New-Object Text.StringBuilder
    [void]$sb.Append("\set k :k + 1`n\set st random(1, 100)`n\set sms random($StallMinMs, $StallMaxMs)`n")
    if ($RandomCenter) { [void]$sb.Append("\set c random(1, :ncenters)`n") }
    [void]$sb.Append("select coalesce(gtj5.accept(:c, 'work', gtj5.rid(:client_id, :k, ':tag'), null, '{}'::jsonb, ':tag', " +
        "case when :st <= $StallPct then jsonb_build_object('stall', case when :st % 2 = 0 then 'after_t' else 'before_commit' end, 'stall_ms', :sms) else '{}'::jsonb end) ->> 'id', '') as q \gset`n")
    [void]$sb.Append("\set done 0`n")
    for ($i = 0; $i -lt $Polls; $i++) {
        [void]$sb.Append("\if :done = 0`nselect (coalesce(gtj5.execute(nullif(':q', '')::uuid, '{}'::jsonb) ->> 'status', 'GONE') in ('DONE', 'GONE', 'HALTED'))::int as done \gset`n\if :done = 0`n\sleep $SleepMs ms`n\endif`n\endif`n")
    }
    $sb.ToString()
}

# 한 실행의 센터별 요약(처리량·접수 뒤 대기·센터 잠금 대기·관찰 수·허용 대기 후보 초과 건수)
function Get-J5LoadSummary {
    param([string]$Label, [int]$Clients, [int]$WorkMs, [string]$Mode)
    Invoke-J5Scalar @"
select coalesce(jsonb_agg(s order by s.center_id), '[]')::text from (
  select '$Label' as label, '$Mode' as mode, $Clients as clients, $WorkMs as work_ms, center_id, count(*) as n,
    round(extract(epoch from (max(executed_at) - min(received_at)))::numeric, 3) as span_s,
    round(count(*) / nullif(extract(epoch from (max(executed_at) - min(received_at))), 0)::numeric, 1) as per_s,
    round(percentile_cont(0.5) within group (order by e2e)::numeric, 1) as e2e_p50_ms,
    round(percentile_cont(0.95) within group (order by e2e)::numeric, 1) as e2e_p95_ms,
    round(percentile_cont(0.99) within group (order by e2e)::numeric, 1) as e2e_p99_ms,
    round(max(e2e)::numeric, 1) as e2e_max_ms,
    round(percentile_cont(0.5) within group (order by lw)::numeric, 2) as lock_p50_ms,
    round(percentile_cont(0.95) within group (order by lw)::numeric, 2) as lock_p95_ms,
    round(max(lw)::numeric, 2) as lock_max_ms,
    round(avg(observed_count)::numeric, 1) as observed_avg,
    count(*) filter (where e2e > 2000) as over_2s, count(*) filter (where e2e > 5000) as over_5s, count(*) filter (where e2e > 8000) as over_8s
  from (select center_id, observed_count, received_at, executed_at, extract(epoch from (executed_at - received_at)) * 1000 as e2e,
               extract(epoch from (lock_acquired_at - exec_started_at)) * 1000 as lw from gtj5.results) r
  group by center_id) s
"@
}

# 대량 경합에서 순서 불변식: 관찰 켬이면 역전 0·멈춤 0, 끔(음성 대조)이면 역전 검출로 멈춤
function Invoke-J5BurstOrder {
    $out = @()
    # 20연결(깊은 대기열)·30% 정지 1~30ms 와, 역전이 실제로 생기는 얕은 대기열(6연결)·50% 정지 20~80ms 를 관찰 켬/끔으로
    $runs = @(
        @{ N = 'c20-all'; Mode = 'all'; C = 20; Pct = 30; Min = 1; Max = 30 },
        @{ N = 'c6-all'; Mode = 'all'; C = 6; Pct = 50; Min = 20; Max = 80 },
        @{ N = 'c6-none'; Mode = 'none'; C = 6; Pct = 50; Min = 20; Max = 80 }
    )
    $i = 0
    foreach ($x in $runs) {
        $i++
        Reset-J5State "insert into gtj5.centers (id, closes_at, work_ms) values (1, now() + interval '1 hour', 1);"
        Invoke-J5Sql -Strict -Sql "update gtj5.ctl set observe_mode = '$($x.Mode)' where id = 1;" | Out-Null
        $r = Invoke-J5Pgbench "burst-$($x.N).pgb" (Get-J5BenchScript -StallPct $x.Pct -StallMinMs $x.Min -StallMaxMs $x.Max -Polls 600) @('-c', [string]$x.C, '-j', '3', '-T', '6', '-D', 'k=0', '-D', 'c=1', '-D', "tag=burst-$($x.N)")
        Save-J5Raw "burst-$($x.N)-pgbench.txt" $r.Lines
        $what = "$($x.C)연결·$($x.Pct)% 접수 정지 $($x.Min)~$($x.Max)ms"
        if ($x.Mode -eq 'all') {
            Invoke-J5DrainAll @(1)
            $out += Invoke-J5Checks @(
                (Get-J5CheckSql "B0${i}a" '모형' "관찰 켬, ${what}: 멈춤 0, 실행 순서 역전 0" 'ALLOW:0|0' ("select (select count(*) from gtj5.events where kind like 'halt:%') || '|' || (" + (Get-J5InversionSql) + ")")),
                (Get-J5CheckSql "B0${i}b" '모형' "관찰 켬, ${what}: 남은 접수 0, 효과 중복 0, 접수 순번 빈칸 0(누락 없음)" 'ALLOW:0|0|0' "select (select count(*) from gtj5.pending) || '|' || (select count(*) from (select command_id from gtj5.effects group by 1 having count(*) > 1) d) || '|' || ((select max(accept_seq) - min(accept_seq) + 1 from gtj5.results) - (select count(*) from gtj5.results))")
            )
            $n = Invoke-J5Scalar "select count(*)::text || '|' || round(avg(observed_count), 1)::text || '|' || count(*) filter (where observed_count > 0) from gtj5.results"
            $out += New-Gt8Fact "B0${i}c" '모형' "관찰 켬 실행 건수 > 0 (건수|평균 관찰 수|관찰 1개 이상 건수)" 'true' (ConvertTo-J5Bool ([int]($n -split '\|')[0] -gt 0)) $n
        } else {
            $h = Invoke-J5Scalar "select coalesce((select kind from gtj5.events where kind like 'halt:%' order by id limit 1), 'none') || '|' || (select count(*) from gtj5.results)"
            $out += New-Gt8Fact "B0${i}a" '모형' "관찰 끔(음성 대조), ${what}: 역전 검출(D1·D2)로 멈춤" 'true' (ConvertTo-J5Bool ($h -like 'halt:inversion*')) $h
        }
        Export-J5Csv "burst-$($x.N)-results.csv" "select center_id, label, result_code, received_at, arrival_vxid, observed_count, accept_seq, exec_seq, inserted_at, executed_at from gtj5.results order by exec_seq" | Out-Null
    }
    $out
}

# 센터별 처리량·잠금 대기 측정(X7 모형: 각 클라이언트가 자기 접수를 끝 상태까지 실행)
function Invoke-J5Load {
    $out = @(); $sum = @()
    $runs = @(
        @{ L = 'c1-w2'; C = 1; W = 2; T = 6 }, @{ L = 'c5-w2'; C = 5; W = 2; T = 6 }, @{ L = 'c10-w2'; C = 10; W = 2; T = 6 },
        @{ L = 'c20-w2'; C = 20; W = 2; T = 6 }, @{ L = 'c40-w2'; C = 40; W = 2; T = 6 }, @{ L = 'c20-w20'; C = 20; W = 20; T = 6 },
        @{ L = 'burst40-w2'; C = 40; W = 2; Tx = 1 }, @{ L = 'burst40-w20'; C = 40; W = 20; Tx = 1 }
    )
    foreach ($x in $runs) {
        Reset-J5State "insert into gtj5.centers (id, closes_at, work_ms) values (1, now() + interval '1 hour', $($x.W));"
        $len = if ($x.Tx) { @('-t', [string]$x.Tx) } else { @('-T', [string]$x.T) }
        $r = Invoke-J5Pgbench "load-$($x.L).pgb" (Get-J5BenchScript -Polls 1500) (@('-c', [string]$x.C, '-j', '4', '-D', 'k=0', '-D', 'c=1', '-D', "tag=load-$($x.L)") + $len)
        Save-J5Raw "load-$($x.L)-pgbench.txt" $r.Lines
        Invoke-J5DrainAll @(1)
        $sum += Get-J5LoadSummary $x.L $x.C $x.W 'x7'
        Export-J5Csv "load-$($x.L)-results.csv" "select center_id, round(extract(epoch from (executed_at - received_at)) * 1000, 2) as e2e_ms, round(extract(epoch from (lock_acquired_at - exec_started_at)) * 1000, 3) as lock_ms, observed_count, received_at from gtj5.results order by exec_seq" | Out-Null
        Write-Host "부하 $($x.L) 끝"
    }
    # 다른 센터 영향: 센터 1 에 20연결이 몰릴 때 센터 2(5연결)의 대기
    Reset-J5State "insert into gtj5.centers (id, closes_at, work_ms) values (1, now() + interval '1 hour', 2), (2, now() + interval '1 hour', 2);"
    $a = Start-J5Pgbench 'load-cross-c1' (Get-J5BenchScript -Polls 1500) @('-c', '20', '-j', '4', '-T', '6', '-D', 'k=0', '-D', 'c=1', '-D', 'tag=cross1')
    $b = Start-J5Pgbench 'load-cross-c2' (Get-J5BenchScript -Polls 1500) @('-c', '5', '-j', '2', '-T', '6', '-D', 'k=0', '-D', 'c=2', '-D', 'tag=cross2')
    $a.Proc.WaitForExit(120000) | Out-Null; $b.Proc.WaitForExit(120000) | Out-Null
    Invoke-J5DrainAll @(1, 2)
    $sum += Get-J5LoadSummary 'cross-c1x20-c2x5' 25 2 'x7'
    Export-J5Csv 'load-cross-results.csv' "select center_id, round(extract(epoch from (executed_at - received_at)) * 1000, 2) as e2e_ms, round(extract(epoch from (lock_acquired_at - exec_started_at)) * 1000, 3) as lock_ms, observed_count, received_at from gtj5.results order by exec_seq" | Out-Null
    # 실제 앱 경로(RPC, PostgREST 기본 풀 10): 40명이 동시에 접수하고 50ms 간격으로 X7 을 재조회, 업무 20ms
    Reset-J5State "insert into gtj5.centers (id, closes_at, work_ms) values (1, now() + interval '1 hour', 20);"
    $jsonl = Join-Path $J5.Raw 'load-rpc-burst40-w20.jsonl'
    $env:GTJ5_API = $J5.Ctx.ApiUrl; $env:GTJ5_KEY = $J5.Ctx.Publishable
    try {
        $node = Start-Process -FilePath node -ArgumentList @((Join-Path $PSScriptRoot 'j5-pool.mjs'), '--burst', $jsonl, '40', '50') -NoNewWindow -PassThru `
            -RedirectStandardOutput (Join-Path $J5.Work 'node-burst.out') -RedirectStandardError (Join-Path $J5.Work 'node-burst.err')
        if (-not $node.WaitForExit(120000)) { $node.Kill(); throw 'node 동시 접수 시간 초과' }
    } finally { Remove-Item Env:GTJ5_KEY -ErrorAction SilentlyContinue; Remove-Item Env:GTJ5_API -ErrorAction SilentlyContinue }
    Invoke-J5DrainAll @(1)
    $sum += Get-J5LoadSummary 'rpc-burst40-w20' 40 20 'rpc'
    Export-J5Csv 'load-rpc-burst40-w20-results.csv' "select center_id, round(extract(epoch from (executed_at - received_at)) * 1000, 2) as e2e_ms, round(extract(epoch from (lock_acquired_at - exec_started_at)) * 1000, 3) as lock_ms, observed_count, received_at from gtj5.results order by exec_seq" | Out-Null
    $rb = @(Get-Content -Encoding UTF8 $jsonl | ForEach-Object { $_ | ConvertFrom-Json })
    $rbDone = @($rb | Where-Object { $_.final -and $_.final.status -eq 'DONE' }).Count
    $rbErr = @($rb | Where-Object { $_.errors.Count -gt 0 }).Count
    $rbMax = ($rb | Measure-Object -Property client_total_ms -Maximum).Maximum
    $out += New-Gt8Fact 'M03' 'node' 'RPC 동시 접수 40건: 모두 DONE, HTTP 오류 0 (클라이언트 최대 소요는 참고)' '40|0' ("{0}|{1}" -f $rbDone, $rbErr) "client_max_ms=$rbMax"
    # PowerShell 5.1 의 ConvertFrom-Json 은 JSON 배열을 한 객체로 내므로 원소를 풀어 담는다
    $flat = @(); foreach ($s in $sum) { $arr = $s | ConvertFrom-Json; foreach ($e in $arr) { $flat += $e } }
    Save-J5Raw 'load-summary.json' @(($flat | ConvertTo-Json -Depth 4))
    $lines = @('label,mode,clients,work_ms,center_id,n,span_s,per_s,e2e_p50_ms,e2e_p95_ms,e2e_p99_ms,e2e_max_ms,lock_p50_ms,lock_p95_ms,lock_max_ms,observed_avg,over_2s,over_5s,over_8s')
    foreach ($f in $flat) { $lines += (@($f.label, $f.mode, $f.clients, $f.work_ms, $f.center_id, $f.n, $f.span_s, $f.per_s, $f.e2e_p50_ms, $f.e2e_p95_ms, $f.e2e_p99_ms, $f.e2e_max_ms, $f.lock_p50_ms, $f.lock_p95_ms, $f.lock_max_ms, $f.observed_avg, $f.over_2s, $f.over_5s, $f.over_8s) -join ',') }
    Save-J5Raw 'load-summary.csv' $lines
    $all = @($flat | Where-Object { $_.n -gt 0 })
    $out += New-Gt8Fact 'M01' '모형' '부하 실행 10개(센터 11행) 요약 수집(load-summary.csv)' '11' ([string]$all.Count)
    $out += Invoke-J5Checks @((Get-J5CheckSql 'M02' '모형' '마지막(RPC 동시 접수) 실행의 역전 0·멈춤 0' 'ALLOW:0|0' ("select (" + (Get-J5InversionSql) + ") || '|' || (select count(*) from gtj5.events where kind like 'halt:%')")))
    $out
}

# 25 command_results 보관 비용: 실제 표에 100만 행을 넣고 크기·PK 조회 시간을 잰 뒤 롤백. 기간별 정리 비용은 시험 사본에서
function Invoke-J5Retention {
    $out = @()
    $before = Invoke-J5Scalar "select count(*)::text from app.command_results"
    $m = Invoke-J5Scalar @"
begin;
insert into app.command_results (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref)
select 'member', gen_random_uuid(), (array['book_class','cancel_booking','join_waitlist','request_join','mark_read'])[1 + (g % 5)], gen_random_uuid(),
       sha256(g::text::bytea), (array['OK','CLASS_FULL','STATE_CHANGED'])[1 + (g % 3)], case when g % 4 = 0 then null else gen_random_uuid() end
  from generate_series(1, 1000000) g;
create temp table gtj5_keys on commit drop as select actor_kind, actor_id, operation, request_id from app.command_results order by random() limit 2000;
create or replace function pg_temp.gtj5_lookup() returns numeric language plpgsql as `$f`$
declare t0 timestamptz := clock_timestamp(); k record; n int := 0; c text;
begin
  for k in select * from gtj5_keys loop
    select result_code into c from app.command_results r where r.actor_kind = k.actor_kind and r.actor_id = k.actor_id and r.operation = k.operation and r.request_id = k.request_id;
    n := n + 1;
  end loop;
  return round(extract(epoch from (clock_timestamp() - t0)) * 1000000 / n, 1);
end `$f`$;
select jsonb_build_object('rows', (select count(*) from app.command_results),
  'table_bytes', pg_relation_size('app.command_results'), 'index_bytes', pg_indexes_size('app.command_results'),
  'total_bytes', pg_total_relation_size('app.command_results'),
  'bytes_per_row', round(pg_total_relation_size('app.command_results')::numeric / (select count(*) from app.command_results), 1),
  'pk_lookup_avg_us', pg_temp.gtj5_lookup())::text;
rollback;
"@
    $after = Invoke-J5Scalar "select count(*)::text from app.command_results"
    # 정리(보관 기간 경과분 삭제) 비용: 시험 사본 100만 행 중 10만 행을 created_at 범위로 삭제, 색인 없음/있음
    $prune = Invoke-J5Scalar @"
create table gtj5.cr_copy (like app.command_results including defaults including constraints including indexes);
insert into gtj5.cr_copy (actor_kind, actor_id, operation, request_id, input_hash, result_code, result_ref, created_at, updated_at)
select 'member', gen_random_uuid(), 'book_class', gen_random_uuid(), sha256(g::text::bytea), 'OK', gen_random_uuid(),
       now() - make_interval(secs => g * 2.592), now() - make_interval(secs => g * 2.592) from generate_series(1, 1000000) g;
analyze gtj5.cr_copy;
create temp table j5t (k text, ms numeric);
do `$d`$ declare t0 timestamptz; begin
  t0 := clock_timestamp();
  delete from gtj5.cr_copy where created_at < now() - interval '27 days';
  insert into j5t values ('noindex_delete_100k_ms', round(extract(epoch from (clock_timestamp() - t0)) * 1000));
end `$d`$;
create index cr_copy_created_idx on gtj5.cr_copy (created_at);
do `$d`$ declare t0 timestamptz; begin
  t0 := clock_timestamp();
  delete from gtj5.cr_copy where created_at < now() - interval '24 days';
  insert into j5t values ('index_delete_100k_ms', round(extract(epoch from (clock_timestamp() - t0)) * 1000));
end `$d`$;
select jsonb_object_agg(k, ms)::text from j5t;
drop table gtj5.cr_copy;
"@
    Save-J5Raw 'retention-measure.json' @($m, $prune, "rows_before=$before", "rows_after=$after")
    $mj = $m | ConvertFrom-Json
    $out += New-Gt8Fact 'N01' 'supabase_admin' '25 에 100만 행을 넣고 잰 뒤 롤백: 측정 행 수와 롤백 뒤 행 수 불변' "1000000|$before" ("{0}|{1}" -f ([int]$mj.rows - [int]$before), $after) "bytes_per_row=$($mj.bytes_per_row), pk_lookup_avg_us=$($mj.pk_lookup_avg_us)"
    $out += New-Gt8Fact 'N02' 'supabase_admin' '정리 비용 측정 완료(retention-measure.json)' 'true' (ConvertTo-J5Bool ($prune -match 'index_delete_100k_ms')) $prune
    $out
}
