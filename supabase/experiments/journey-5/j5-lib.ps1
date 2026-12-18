# 여정 작업 5 실행기 공용 함수 (Windows PowerShell 5.1, 로컬 전용)
# - 여러 psql 연결을 별도 프로세스로 동시에 띄우고, 각 연결은 DB 시계 기준 예정 시각까지 클라이언트 쪽에서 기다린다(\! sleep).
#   DB 안에서 기다리면 그 연결이 virtualxid 를 쥐어 관찰 대상이 되므로 쓰지 않는다.
# - 키·비밀번호는 출력하지 않는다. 로컬 DB 비밀번호는 supabase status 의 DB_URL 에서 메모리로만 읽는다.

. (Join-Path $PSScriptRoot '..\lib.ps1')
$ErrorActionPreference = 'Stop'
$script:Utf8 = New-Object Text.UTF8Encoding $false

function Initialize-J5 {
    param([string]$RawDir)
    $ctx = Get-Gt8Context
    $work = Join-Path $env:TEMP ('gtj5-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    New-Item -ItemType Directory -Force -Path $RawDir | Out-Null
    docker exec $ctx.DbContainer mkdir -p /tmp/gtj5 | Out-Null
    $st = (& cmd.exe /d /c '.\node_modules\.bin\supabase.cmd status -o json 2>nul' | Out-String) | ConvertFrom-Json
    $u = [Uri]$st.DB_URL
    $script:J5 = [pscustomobject]@{
        Ctx = $ctx; C = $ctx.DbContainer; Work = $work; Raw = $RawDir
        Network = "supabase_network_$($ctx.ProjectId)"
        PgPassword = [Uri]::UnescapeDataString($u.UserInfo.Split(':')[1])
        Image = 'public.ecr.aws/supabase/postgres:17.12.0.006'
    }
    $script:J5
}

function Copy-J5File {
    param([string]$Path)
    docker cp $Path "$($script:J5.C):/tmp/gtj5/$([IO.Path]::GetFileName($Path))" | Out-Null
    "/tmp/gtj5/$([IO.Path]::GetFileName($Path))"
}

function New-J5File {
    param([string]$Name, [string]$Text)
    $p = Join-Path $script:J5.Work $Name
    [IO.File]::WriteAllText($p, $Text, $script:Utf8)
    $p
}

# 컨테이너 안 파일을 psql 로 실행. stderr 는 컨테이너 안에서 stdout 으로 합친다(PowerShell 5.1 이 stderr 를 오류로 바꾸지 않게)
function Invoke-J5PsqlFile {
    param([string]$Remote, [string]$User = 'supabase_admin', [switch]$Strict)
    $stop = if ($Strict) { 1 } else { 0 }
    $out = docker exec $script:J5.C sh -c "psql -X -At -q -v ON_ERROR_STOP=$stop -h 127.0.0.1 -U $User -d postgres -f $Remote 2>&1; echo J5EXIT:`$?" | ForEach-Object { "$_" }
    $code = 0
    $last = @($out | Where-Object { $_ -like 'J5EXIT:*' } | Select-Object -Last 1)
    if ($last.Count -gt 0) { $code = [int]$last[0].Substring(7) }
    $lines = @($out | Where-Object { $_ -notlike 'J5EXIT:*' })
    if ($Strict -and $code -ne 0) { throw ("SQL 실패: " + ($lines -join ' / ')) }
    $lines
}

# 동기 실행. stdout·stderr 를 합쳐 줄 배열로 돌려준다.
function Invoke-J5Sql {
    param([Parameter(Mandatory)] [string]$Sql, [string]$User = 'supabase_admin', [switch]$Strict)
    $f = New-J5File ("s-" + [guid]::NewGuid().ToString('N').Substring(0, 10) + '.sql') $Sql
    $remote = Copy-J5File $f
    @(Invoke-J5PsqlFile -Remote $remote -User $User -Strict:$Strict)
}

function Invoke-J5Scalar {
    param([string]$Sql, [string]$User = 'supabase_admin')
    $r = Invoke-J5Sql -Sql $Sql -User $User -Strict
    ($r | Where-Object { $_ -ne '' } | Select-Object -Last 1)
}

# 비동기 클라이언트(psql 한 연결). 출력은 작업 폴더 파일
function Start-J5Client {
    param([Parameter(Mandatory)] [string]$Name, [Parameter(Mandatory)] [string]$Sql, [string]$User = 'postgres')
    $f = New-J5File "$Name.sql" $Sql
    $remote = Copy-J5File $f
    $out = Join-Path $script:J5.Work "$Name.out"; $err = Join-Path $script:J5.Work "$Name.err"
    $p = Start-Process -FilePath docker -ArgumentList @('exec', $script:J5.C, 'psql', '-X', '-At', '-q', '-v', 'ON_ERROR_STOP=0',
        '-h', '127.0.0.1', '-U', $User, '-d', 'postgres', '-f', $remote) -RedirectStandardOutput $out -RedirectStandardError $err -NoNewWindow -PassThru
    [pscustomobject]@{ Name = $Name; Proc = $p; Out = $out; Err = $err }
}

function Wait-J5Clients {
    param([object[]]$Clients, [int]$TimeoutSec = 60)
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    foreach ($c in $Clients) {
        $left = [int][Math]::Max(1, ($deadline - (Get-Date)).TotalSeconds)
        if (-not $c.Proc.WaitForExit($left * 1000)) { try { $c.Proc.Kill() } catch { }; throw "클라이언트 시간 초과: $($c.Name)" }
    }
    foreach ($c in $Clients) {
        $c | Add-Member -Force NoteProperty Lines @((Get-Content -Encoding UTF8 -LiteralPath $c.Out -ErrorAction SilentlyContinue) +
                                                  (Get-Content -Encoding UTF8 -LiteralPath $c.Err -ErrorAction SilentlyContinue))
    }
}

# 클라이언트 출력의 RES|이름|json 줄
function Get-J5Res {
    param($Client, [string]$Key)
    $l = @($Client.Lines | Where-Object { $_ -like "RES|$Key|*" } | Select-Object -Last 1)
    if ($l.Count -eq 0 -or -not $l[0]) { return $null }
    $l[0].Substring(("RES|$Key|").Length)
}

# DB 시계 기준 예정 시각까지 클라이언트 쪽에서 기다리는 psql 조각
function Get-J5WaitSql {
    param([string]$Base, [double]$OffsetSec)
    $o = $OffsetSec.ToString('0.000', [Globalization.CultureInfo]::InvariantCulture)
    # \! 는 psql 변수를 치환하지 않으므로 \setenv 로 넘기고 셸이 펼친다
    "select greatest(0, extract(epoch from (('$Base'::timestamptz + interval '$o seconds') - clock_timestamp())))::numeric(10,3) as w \gset`n\setenv GTJ5_W :w`n\! sleep `$GTJ5_W`n"
}

# 응답이 끝 상태가 될 때까지 같은 호출을 반복하는 psql 조각(펼친 반복, 사이 대기는 클라이언트 쪽).
# 호출이 오류면 :ERROR 가 참이 되고, -SwitchVar 가 있으면 그 변수를 '{}' 로 바꾼다(한 번만 주입하는 실패용).
function Get-J5PollSql {
    param([string]$Call, [int]$N = 200, [double]$SleepSec = 0.02, [string]$SwitchVar = '')
    $s = $SleepSec.ToString('0.000', [Globalization.CultureInfo]::InvariantCulture)
    $sb = New-Object Text.StringBuilder
    $one = "select ($Call)::text as r \gset`n"
    if ($SwitchVar) { $one += "\if :ERROR`n\set $SwitchVar '{}'`n\endif`n" }
    $one += "select coalesce((:'r'::jsonb ->> 'status') in ('DONE', 'GONE', 'HALTED', 'EMPTY'), false) as done \gset`n"
    [void]$sb.Append("\set r '{}'`n\set done false`n")
    [void]$sb.Append($one)
    for ($i = 0; $i -lt $N; $i++) {
        [void]$sb.Append("\if :done`n\else`n\! sleep $s`n")
        [void]$sb.Append($one)
        [void]$sb.Append("\endif`n")
    }
    $sb.ToString()
}

# CHECK 줄 생성 도우미(lib.ps1 의 Read-Gt8Checks 형식). $Sql 은 한 값(text)을 n 으로 내는 SELECT
function Get-J5CheckSql {
    param([string]$Id, [string]$Actor, [string]$What, [string]$Expect, [string]$Sql)
    "\warn CHECK|$Id|$Actor|$What|$Expect`nselect ($Sql)::text as n \gset`n\warn ROWS|:n`n"
}

function Invoke-J5Checks {
    param([string[]]$CheckSql, [string]$User = 'supabase_admin')
    $sql = "\set ON_ERROR_STOP 0`n\set VERBOSITY verbose`n\pset pager off`n\set n ''`n" + ($CheckSql -join '') + "\warn SECTION|END|-|끝`n"
    $lines = Invoke-J5Sql -Sql $sql -User $User
    @(Read-Gt8Checks -Lines $lines)
}

function Save-J5Raw {
    param([string]$Name, [string[]]$Lines)
    [IO.File]::WriteAllLines((Join-Path $script:J5.Raw $Name), [string[]]$Lines, $script:Utf8)
}

# 조회 결과를 CSV 로 원자료 폴더에 저장
function Export-J5Csv {
    param([string]$Name, [string]$Query)
    $lines = Invoke-J5Sql -Sql "\copy ($Query) to stdout with (format csv, header)" -Strict
    Save-J5Raw $Name $lines
    $lines.Count - 1
}

# 모형 상태 초기화(표 비우기, 제어 행 원위치)
function Reset-J5State {
    param([string]$CentersSql = '')
    Invoke-J5Sql -Strict -Sql (@"
truncate gtj5.pending, gtj5.results, gtj5.effects, gtj5.events, gtj5.booking_events, gtj5.bookings, gtj5.members, gtj5.ticks, gtj5.vx_post;
delete from gtj5.centers;
update gtj5.ctl set clock_offset = '0', observe_mode = 'all', halted = false, halt_reason = null, halted_at = null,
       suspect_after_seq = null, epoch = pg_catalog.pg_postmaster_start_time() where id = 1;
$CentersSql
"@) | Out-Null
}

function Get-J5Base {
    param([double]$LeadSec = 3.0)
    $l = $LeadSec.ToString('0.000', [Globalization.CultureInfo]::InvariantCulture)
    Invoke-J5Scalar "select (date_trunc('milliseconds', clock_timestamp()) + interval '$l seconds')::text"
}

# pgbench(DB 컨테이너 안). 출력 줄과 종료 코드
function Invoke-J5Pgbench {
    param([string]$ScriptName, [string]$ScriptText, [string[]]$PgArgs)
    $f = New-J5File $ScriptName $ScriptText
    $remote = Copy-J5File $f
    $out = docker exec $script:J5.C pgbench -U postgres -d postgres -n @PgArgs -f $remote 2>&1 | ForEach-Object { "$_" }
    [pscustomobject]@{ Code = $LASTEXITCODE; Lines = @($out) }
}

function Start-J5Pgbench {
    param([string]$Name, [string]$ScriptText, [string[]]$PgArgs)
    $f = New-J5File "$Name.pgb" $ScriptText
    $remote = Copy-J5File $f
    $out = Join-Path $script:J5.Work "$Name.out"; $err = Join-Path $script:J5.Work "$Name.err"
    $p = Start-Process -FilePath docker -ArgumentList (@('exec', $script:J5.C, 'pgbench', '-U', 'postgres', '-d', 'postgres', '-n') + $PgArgs +
        @('-f', $remote)) -RedirectStandardOutput $out -RedirectStandardError $err -NoNewWindow -PassThru
    [pscustomobject]@{ Name = $Name; Proc = $p; Out = $out; Err = $err }
}

# DB 컨테이너가 다시 접속을 받을 때까지 기다린다
function Wait-J5DbReady {
    param([int]$TimeoutSec = 120)
    $ErrorActionPreference = 'Continue'   # 재시작 중 docker 의 stderr 를 오류로 바꾸지 않는다
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $TimeoutSec) {
        $q = docker exec $script:J5.C sh -c "psql -X -At -U supabase_admin -d postgres -c 'select 1' 2>&1" 2>$null
        if ($LASTEXITCODE -eq 0 -and ($q -contains '1')) { return [int]$sw.Elapsed.TotalMilliseconds }
        Start-Sleep -Milliseconds 500
    }
    throw 'DB 가 다시 뜨지 않음'
}
