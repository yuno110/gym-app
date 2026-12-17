# T21 모형: 마감 직전 취소가 정지·지연·롤백·인계·재전송을 겪어도 마감 작업과 후속 요청이 추월하지 않는지(05:390, 07:498)
# 시간은 축소했다: 기준 B, 마감 D = B+2.5초(16:00 에 해당), 취소 t = B+2.0(15:59:59.500 에 해당)
#   다른 센터 지연  B+1.5 접수, 커밋 전 2초 정지(B+3.5 까지, 15:59:59~16:00:01 에 해당)
#   마감 작업(expire) B+2.7, 오픈 전 신청(book) B+2.8, 같은 R 재전송 B+2.9, S1 실행기 B+2.6 부터
# 결과는 RES 줄과 모형 표로 대조한다.

function Get-J5AcceptSql {
    param([string]$Center, [string]$Op, [string]$Rid, [string]$Member, [string]$JArgs, [string]$Label, [string]$Opts)
    $m = if ($Member) { $Member } else { 'null' }
    "\set aopts '$Opts'`n\set a '{}'`nselect gtj5.accept($Center, '$Op', '$Rid'::uuid, $m, '$JArgs'::jsonb, '$Label', :'aopts'::jsonb)::text as a \gset`n" +
    "\echo RES|accept|:a`nselect coalesce((:'a'::jsonb ->> 'status') = 'ACCEPTED', false) as acc \gset`n" +
    "select coalesce(:'a'::jsonb ->> 'id', '00000000-0000-0000-0000-000000000000') as q \gset`n"
}

function Get-J5ExecSql {
    param([string]$ExecOpts = '{}', [int]$N = 400, [double]$Sleep = 0.02)
    "\set eopts '$ExecOpts'`n\if :acc`n" + (Get-J5PollSql -Call "gtj5.execute(:'q'::uuid, :'eopts'::jsonb)" -N $N -SleepSec $Sleep -SwitchVar 'eopts') +
    "\echo RES|exec|:r`n\endif`n"
}

function Invoke-J5T21 {
    param([string]$Variant, [string]$Observe = 'all', [string]$CancelAcceptOpts = '{}', [string]$CancelExecOpts = '{}',
          [switch]$CancelNoExec, [switch]$Drainer, [switch]$Resend, [switch]$CancelTimeout)
    Reset-J5State
    $B = Get-J5Base 3.0
    Invoke-J5Sql -Strict -Sql ("insert into gtj5.centers (id, closes_at, opens_at) values " +
        "(1, '$B'::timestamptz + interval '2.5 seconds', '$B'::timestamptz + interval '1 day'), " +
        "(2, '$B'::timestamptz + interval '2.5 seconds', null);`n" +
        "insert into gtj5.bookings (id, center_id, member_id, status) values (1, 1, 101, 'confirmed'), (2, 1, 102, 'waiting');`n" +
        "update gtj5.ctl set observe_mode = '$Observe' where id = 1;") | Out-Null
    $r1 = [guid]::NewGuid().ToString(); $r2 = [guid]::NewGuid().ToString(); $r3 = [guid]::NewGuid().ToString(); $r4 = [guid]::NewGuid().ToString()
    $head = "\set VERBOSITY verbose`n"
    $clients = @()
    $clients += Start-J5Client "t21-$Variant-other" ($head + (Get-J5WaitSql $B 1.5) +
        (Get-J5AcceptSql 2 'work' $r4 '' '{}' 'other' '{"stall":"before_commit","stall_ms":2000}') + (Get-J5ExecSql))
    $cancel = $head + (Get-J5WaitSql $B 2.0)
    if ($CancelTimeout) { $cancel += "set statement_timeout = 1000;`n" }
    $cancel += (Get-J5AcceptSql 1 'cancel' $r1 101 '{"booking":1}' 'cancel' $CancelAcceptOpts)
    if ($CancelTimeout) { $cancel += "reset statement_timeout;`n" }
    if (-not $CancelNoExec) { $cancel += (Get-J5ExecSql -ExecOpts $CancelExecOpts) }
    $clients += Start-J5Client "t21-$Variant-cancel" $cancel
    $clients += Start-J5Client "t21-$Variant-expire" ($head + (Get-J5WaitSql $B 2.7) +
        (Get-J5AcceptSql 1 'expire' $r2 '' '{}' 'expire' '{}') + (Get-J5ExecSql))
    $clients += Start-J5Client "t21-$Variant-book" ($head + (Get-J5WaitSql $B 2.8) +
        (Get-J5AcceptSql 1 'book' $r3 103 '{}' 'book' '{}') + (Get-J5ExecSql))
    if ($Resend) {
        $clients += Start-J5Client "t21-$Variant-resend" ($head + (Get-J5WaitSql $B 2.9) +
            (Get-J5AcceptSql 1 'cancel' $r1 101 '{"booking":1}' 'resend' '{}') + (Get-J5ExecSql))
    }
    if ($Drainer) {
        $d = $head + (Get-J5WaitSql $B 2.6)
        for ($i = 0; $i -lt 120; $i++) { $d += "select gtj5.drain_one(1)::text as x \gset`nselect gtj5.drain_one(2)::text as y \gset`n\! sleep 0.05`n" }
        $clients += Start-J5Client "t21-$Variant-s1" $d
    }
    Wait-J5Clients $clients 60
    $all = foreach ($c in $clients) { "## $($c.Name)"; $c.Lines }
    Save-J5Raw "t21-$Variant-clients.txt" $all
    Export-J5Csv "t21-$Variant-results.csv" "select label, op, result_code, dup_of is not null as dup, received_at, arrival_vxid, observed_count, exec_seq, executed_at, (select closes_at from gtj5.centers where id = 1) as d from gtj5.results order by exec_seq" | Out-Null
    [pscustomobject]@{ Variant = $Variant; Clients = $clients; Base = $B }
}

# 정상 변형(관찰 켬)의 기대: 취소가 먼저 실행돼 대기자 승격 한 번, 마감 작업은 0건, 오픈 전 신청 NOT_OPEN
function Get-J5T21Checks {
    param([string]$V, [switch]$Resend, [switch]$Rollback)
    $p = "T21-$V"
    $c = @()
    if ($Rollback) {
        $c += Get-J5CheckSql "$p-01" '모형' '접수 자체 롤백: 취소 결과·접수 행 0' 'ALLOW:0|0' "(select count(*) from gtj5.results where label = 'cancel') || '|' || (select count(*) from gtj5.pending where label = 'cancel')"
        $c += Get-J5CheckSql "$p-03" '모형' '예약 1·대기 2 최종 상태(승격 없음, 마감으로 대기 종료)' 'ALLOW:confirmed|expired' "(select status from gtj5.bookings where id = 1) || '|' || (select status from gtj5.bookings where id = 2)"
        $c += Get-J5CheckSql "$p-04" '모형' '승격·마감 종료 사건 수' 'ALLOW:0|1' "(select count(*) from gtj5.booking_events where kind = 'promoted') || '|' || (select count(*) from gtj5.booking_events where kind = 'expired')"
        $c += Get-J5CheckSql "$p-05" '모형' '마감 작업 결과(대기 1건 종료)' 'ALLOW:OK:1' "select result_code from gtj5.results where label = 'expire'"
    } else {
        $c += Get-J5CheckSql "$p-01" '모형' '취소 결과 코드와 실행 시각이 마감 D 뒤인지(판정은 접수 t)' 'ALLOW:OK|true' "select r.result_code || '|' || (r.executed_at > c.closes_at) from gtj5.results r, gtj5.centers c where r.label = 'cancel' and c.id = 1"
        $c += Get-J5CheckSql "$p-02" '모형' '실행 순서: 취소 < 마감 작업 < 오픈 전 신청' 'ALLOW:true' "select (select exec_seq from gtj5.results where label = 'cancel') < (select exec_seq from gtj5.results where label = 'expire') and (select exec_seq from gtj5.results where label = 'expire') < (select exec_seq from gtj5.results where label = 'book')"
        $c += Get-J5CheckSql "$p-03" '모형' '예약 1·대기 2 최종 상태' 'ALLOW:cancelled|confirmed' "(select status from gtj5.bookings where id = 1) || '|' || (select status from gtj5.bookings where id = 2)"
        $c += Get-J5CheckSql "$p-04" '모형' '승격·마감 종료 사건 수(승격 한 번)' 'ALLOW:1|0' "(select count(*) from gtj5.booking_events where kind = 'promoted') || '|' || (select count(*) from gtj5.booking_events where kind = 'expired')"
        $c += Get-J5CheckSql "$p-05" '모형' '마감 작업 결과(남은 대기 0건)' 'ALLOW:OK:0' "select result_code from gtj5.results where label = 'expire'"
        $c += Get-J5CheckSql "$p-08" '모형' '다른 센터 지연 거래 완료와 마감 작업이 진행 중 거래를 관찰했는지' 'ALLOW:OK|true' "(select result_code from gtj5.results where label = 'other') || '|' || ((select observed_count from gtj5.results where label = 'expire') >= 1)"
    }
    $c += Get-J5CheckSql "$p-06" '모형' '오픈 전 신청 거절' 'ALLOW:NOT_OPEN' "select result_code from gtj5.results where label = 'book'"
    $c += Get-J5CheckSql "$p-07" '모형' '남은 접수·멈춤 사건' 'ALLOW:0|0' "(select count(*) from gtj5.pending) || '|' || (select count(*) from gtj5.events where kind like 'halt:%')"
    $c += Get-J5CheckSql "$p-09" '모형' '접수 t: 취소 < D ≤ 마감 작업' 'ALLOW:true|true' "select coalesce((select (received_at < c.closes_at)::text from gtj5.results r where r.label = 'cancel'), 'none') || '|' || (select (received_at >= c.closes_at)::text from gtj5.results r where r.label = 'expire') from gtj5.centers c where c.id = 1"
    if ($Rollback) {
        $c[-1] = Get-J5CheckSql "$p-09" '모형' '접수 t: 취소 없음, 마감 작업 ≥ D' 'ALLOW:none|true' "select coalesce((select (received_at < c.closes_at)::text from gtj5.results r where r.label = 'cancel'), 'none') || '|' || (select (received_at >= c.closes_at)::text from gtj5.results r where r.label = 'expire') from gtj5.centers c where c.id = 1"
    }
    if ($Resend) {
        $c += Get-J5CheckSql "$p-10" '모형' '같은 R 재전송: 원 결과 코드·dup, 원 효과 한 번(취소 1·승격 1)' 'ALLOW:OK|true|1|1' "(select result_code || '|' || (dup_of = (select command_id from gtj5.results where label = 'cancel'))::text from gtj5.results where label = 'resend') || '|' || (select count(*) from gtj5.effects where kind = 'cancel') || '|' || (select count(*) from gtj5.effects where kind = 'promote')"
    }
    $c
}

# 음성 대조(관찰 끔): 마감 작업이 취소를 추월하고, 역전 검출(D1·D2)이 멈춤을 건다
function Get-J5T21NegChecks {
    param([string]$V, [string]$Reason)
    $p = "T21-$V"
    @(
        (Get-J5CheckSql "$p-01" '모형' '관찰을 끄면 마감 작업이 취소보다 먼저 실행돼 대기가 종료됨(추월 재현)' 'ALLOW:confirmed|expired' "(select status from gtj5.bookings where id = 1) || '|' || (select status from gtj5.bookings where id = 2)"),
        (Get-J5CheckSql "$p-02" '모형' "역전 검출로 멈춤($Reason)" "ALLOW:halt:$Reason" "select kind from gtj5.events where kind like 'halt:%' order by id limit 1"),
        (Get-J5CheckSql "$p-03" '모형' '늦게 보인 취소는 실행되지 않음(효과 0)' 'ALLOW:0' "select count(*) from gtj5.effects where kind in ('cancel', 'promote')")
    )
}

function Invoke-J5T21All {
    $out = @()
    $variants = @(
        @{ V = 'v1-accept-after-t';      P = @{ CancelAcceptOpts = '{"stall":"after_t","stall_ms":2000}' } },
        @{ V = 'v2-accept-before-commit'; P = @{ CancelAcceptOpts = '{"stall":"before_commit","stall_ms":2000}' } },
        @{ V = 'v3-exec-key-lock';       P = @{ CancelExecOpts = '{"stall":"after_key_lock","stall_ms":2000}' } },
        @{ V = 'v4-exec-member-lock';    P = @{ CancelExecOpts = '{"stall":"after_member_lock","stall_ms":2000}' } },
        @{ V = 'v5-exec-rollback';       P = @{ CancelExecOpts = '{"fail":"after_effect"}' } },
        @{ V = 'v6-handover-s1';         P = @{ CancelNoExec = $true; Drainer = $true } },
        @{ V = 'v7-resend';              P = @{ Resend = $true; CancelExecOpts = '{"stall":"after_key_lock","stall_ms":2000}' } },
        @{ V = 'v8-accept-rollback';     P = @{ CancelTimeout = $true; CancelAcceptOpts = '{"stall":"before_commit","stall_ms":2000}' } }
    )
    foreach ($x in $variants) {
        $p = $x.P
        $run = Invoke-J5T21 -Variant $x.V @p
        if ($x.V -eq 'v8-accept-rollback') {
            $out += Invoke-J5Checks (Get-J5T21Checks -V $x.V -Rollback)
            $cl = $run.Clients | Where-Object { $_.Name -like '*-cancel' }
            $out += New-Gt8Fact "T21-$($x.V)-11" '클라이언트' '취소 접수가 statement_timeout 으로 취소됨(57014)' 'true' ([bool]($cl.Lines -match '57014')).ToString().ToLower()
        } else {
            $out += Invoke-J5Checks (Get-J5T21Checks -V $x.V -Resend:([bool]$p.Resend))
        }
        if ($x.V -eq 'v5-exec-rollback') {
            $cl = $run.Clients | Where-Object { $_.Name -like '*-cancel' }
            $out += New-Gt8Fact "T21-$($x.V)-11" '클라이언트' '첫 실행이 주입 실패(GT5F1)로 롤백된 뒤 재시도로 완료' 'true' ([bool](($cl.Lines -match 'GT5F1') -and ((Get-J5Res $cl 'exec') -match '"DONE"'))).ToString().ToLower()
        }
        Write-Host "T21 $($x.V) 끝"
    }
    # 음성 대조: 관찰을 끄면 추월이 생기고 역전 검출이 멈춘다
    $null = Invoke-J5T21 -Variant 'n1-noobs-after-t' -Observe 'none' -CancelAcceptOpts '{"stall":"after_t","stall_ms":2000}'
    $out += Invoke-J5Checks (Get-J5T21NegChecks -V 'n1-noobs-after-t' -Reason 'inversion_at_accept')
    $null = Invoke-J5T21 -Variant 'n2-noobs-before-commit' -Observe 'none' -CancelAcceptOpts '{"stall":"before_commit","stall_ms":2000}'
    $out += Invoke-J5Checks (Get-J5T21NegChecks -V 'n2-noobs-before-commit' -Reason 'inversion_at_execute')
    Write-Host "T21 음성 대조 끝"
    $out
}
