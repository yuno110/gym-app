# 8단계 실험 스크립트 공용 함수 (Windows PowerShell 5.1 기준)
# - 로컬 Supabase 전용. 키·토큰·암호는 메모리에서만 쓰고 화면·파일에 남기지 않는다.
# - 저장소 루트에서 실행한다. CLI 는 .\node_modules\.bin\supabase.cmd 만 쓴다.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Get-Gt8Context {
    param([string]$RepoRoot = (Get-Location).Path)
    $cli = Join-Path $RepoRoot 'node_modules\.bin\supabase.cmd'
    if (-not (Test-Path -LiteralPath $cli)) { throw '고정 CLI(node_modules\.bin\supabase.cmd)가 없음. npm ci 먼저.' }
    $cfg = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $RepoRoot 'supabase\config.jsonc')
    $m = [regex]::Match($cfg, '"project_id"\s*:\s*"([^"]+)"')
    if (-not $m.Success) { throw 'project_id 를 config.jsonc 에서 찾지 못함' }
    $projectId = $m.Groups[1].Value
    $statusJson = & cmd.exe /d /c '.\node_modules\.bin\supabase.cmd status -o json 2>nul' | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'supabase status 실패. 로컬 스택이 떠 있어야 함' }
    $st = $statusJson | ConvertFrom-Json
    [pscustomobject]@{
        Cli         = $cli
        ProjectId   = $projectId
        DbContainer = "supabase_db_$projectId"
        ApiUrl      = 'http://127.0.0.1:54321'
        Publishable = $st.PUBLISHABLE_KEY
        Secret      = $st.SECRET_KEY
    }
}

# psql 스크립트를 DB 컨테이너 안에서 실행한다. stdout 과 stderr 를 따로 돌려준다.
function Invoke-Gt8Psql {
    param(
        [Parameter(Mandatory)] $Ctx,
        [Parameter(Mandatory)] [string]$File,
        [string]$User = 'postgres',
        [hashtable]$Vars = @{}
    )
    $name = [IO.Path]::GetFileName($File)
    docker exec $Ctx.DbContainer mkdir -p /tmp/gt8 | Out-Null
    docker cp $File "$($Ctx.DbContainer):/tmp/gt8/$name" | Out-Null
    $vargs = ($Vars.GetEnumerator() | ForEach-Object {
        if ($_.Value -notmatch '^[0-9A-Za-z_.:-]+$') { throw "psql 변수 값 형식 오류: $($_.Key)" }
        "-v $($_.Key)=$($_.Value)"
    }) -join ' '
    $cmd = "psql -X -U $User -d postgres $vargs -f /tmp/gt8/$name >/tmp/gt8/out.txt 2>/tmp/gt8/err.txt; echo `$?"
    $code = docker exec $Ctx.DbContainer sh -c $cmd
    $out = docker exec $Ctx.DbContainer cat /tmp/gt8/out.txt
    $err = docker exec $Ctx.DbContainer cat /tmp/gt8/err.txt
    docker exec $Ctx.DbContainer rm -rf /tmp/gt8 | Out-Null
    [pscustomobject]@{ ExitCode = [int]($code | Select-Object -Last 1); Out = @($out); Err = @($err) }
}

# \warn CHECK|ID|주체|내용|기대 / \warn ROWS|값 / ERROR / WARNING 줄을 읽어 판정한다.
# 기대 표기
#   ALLOW            오류·경고 없음(값은 보지 않음)
#   ALLOW:<값>       오류·경고 없고 ROWS 값이 정확히 같음
#   DENY:<SQLSTATE>:<메시지 요지>   첫 오류의 SQLSTATE 가 같고 메시지에 요지가 들어 있음
#   WARN:<SQLSTATE>:<메시지 요지>   오류 없이 첫 경고가 위와 같음
#   이유 없는 DENY·WARN 은 판정하지 않고 실패로 본다(거절 이유까지 단정하기 위해).
# SQL 파일은 \set VERBOSITY verbose 여야 한다(ERROR:  42501: ... 형식).
function Test-Gt8Reason {
    param([string]$Kind, [string]$Expect, [string]$Line)
    if ($Expect -notmatch "^${Kind}:([0-9A-Z]{5}):(.+)$") { return $false }
    $state = $Matches[1]; $text = $Matches[2]
    return ($null -ne $Line) -and $Line.StartsWith("${state}: ") -and $Line.Contains($text)
}

function Read-Gt8Checks {
    param([string[]]$Lines)
    $results = New-Object System.Collections.Generic.List[object]
    $cur = $null
    foreach ($line in $Lines) {
        if ($line -match '^CHECK\|([^|]*)\|([^|]*)\|([^|]*)\|(.*)$') {
            if ($cur) { $results.Add($cur) }
            $cur = [pscustomobject]@{ Id = $Matches[1]; Actor = $Matches[2]; What = $Matches[3]; Expect = $Matches[4].Trim();
                                      Errors = @(); Warnings = @(); Rows = $null; Actual = ''; Pass = $false }
            continue
        }
        if (-not $cur) { continue }
        if ($line -match '^SECTION\|') { $results.Add($cur); $cur = $null; continue }
        if ($line -match '^ROWS\|(.*)$') { $cur.Rows = $Matches[1].Trim(); continue }
        if ($line -match 'ERROR:\s+(.*)$') { $cur.Errors += $Matches[1].Trim(); continue }
        if ($line -match 'WARNING:\s+(.*)$') { $cur.Warnings += $Matches[1].Trim(); continue }
    }
    if ($cur) { $results.Add($cur) }
    foreach ($r in $results) {
        $firstErr = @($r.Errors) | Select-Object -First 1
        $firstWarn = @($r.Warnings) | Select-Object -First 1
        if ($r.Errors.Count -gt 0) { $r.Actual = 'DENY' }
        elseif ($r.Warnings.Count -gt 0) { $r.Actual = 'WARN' }
        elseif ($null -ne $r.Rows) { $r.Actual = "ALLOW:$($r.Rows)" }
        else { $r.Actual = 'ALLOW' }
        if ($r.Expect -like 'DENY*') {
            $r.Pass = ($r.Actual -eq 'DENY') -and (Test-Gt8Reason -Kind 'DENY' -Expect $r.Expect -Line $firstErr)
        } elseif ($r.Expect -like 'WARN*') {
            $r.Pass = ($r.Actual -eq 'WARN') -and (Test-Gt8Reason -Kind 'WARN' -Expect $r.Expect -Line $firstWarn)
        } elseif ($r.Expect -eq 'ALLOW') {
            $r.Pass = ($r.Actual -like 'ALLOW*')
        } else {
            $r.Pass = ($r.Actual -eq $r.Expect)
        }
    }
    $results
}

function Write-Gt8Results {
    param($Results)
    foreach ($r in $Results) {
        $flag = if ($r.Pass) { 'PASS' } else { 'FAIL' }
        $detail = if ($r.Errors.Count -gt 0) { @($r.Errors)[0] } elseif ($r.Warnings.Count -gt 0) { @($r.Warnings)[0] } else { $null }
        '{0} {1} [{2}] {3} | 기대 {4} | 실측 {5} {6}' -f $flag, $r.Id, $r.Actor, $r.What, $r.Expect, $r.Actual, $(if ($detail) { "| $detail" } else { '' })
    }
    $all = foreach ($r in $Results) { $r }
    $bad = foreach ($r in $all) { if (-not $r.Pass) { $r } }
    "합계 {0}건, 기대와 다름 {1}건" -f ([object[]]$all).Length, ([object[]]$bad).Length
}

# 실행기 끝에서 부른다. 판정 결과(SQL·HTTP·값 판정 객체) 중 기대와 다른 건이 하나라도 있으면 종료 코드 1,
# 판정 결과가 하나도 없으면 2, 모두 통과면 0 으로 스크립트를 끝낸다.
# (8-9 수정: 이전 실행기는 FAIL 이 있어도 종료 코드 0 이었다. 정리 단계 뒤에 부른다.)
function Exit-Gt8Results {
    # 인자: 판정 결과 묶음 여러 개(배열·List). 예: Exit-Gt8Results $sqlChecks $checks
    $all = @(foreach ($set in $args) { foreach ($r in $set) { if ($null -ne $r -and $r.PSObject.Properties.Name -contains 'Pass') { $r } } })
    $bad = @(foreach ($r in $all) { if (-not $r.Pass) { $r } })
    if ($all.Count -eq 0) { '판정 결과 0건: 종료 코드 2'; exit 2 }
    if ($bad.Count -gt 0) { "판정 {0}건 중 기대와 다름 {1}건({2}): 종료 코드 1" -f $all.Count, $bad.Count, (($bad | ForEach-Object { $_.Id }) -join ','); exit 1 }
    "판정 {0}건 모두 통과: 종료 코드 0" -f $all.Count; exit 0
}
# HTTP 호출. 상태 코드와 JSON 본문만 돌려준다(헤더·키는 남기지 않음).
function Invoke-Gt8Http {
    param(
        [Parameter(Mandatory)] [string]$Method,
        [Parameter(Mandatory)] [string]$Url,
        [hashtable]$Headers = @{},
        $Body = $null
    )
    $p = @{ Method = $Method; Uri = $Url; Headers = $Headers; UseBasicParsing = $true; ContentType = 'application/json' }
    if ($null -ne $Body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Compress -Depth 10)) }
    $sw = [Diagnostics.Stopwatch]::StartNew()
    try {
        $r = Invoke-WebRequest @p
        $status = [int]$r.StatusCode
        $raw = $r.Content
    } catch {
        $resp = $_.Exception.Response
        if ($null -eq $resp) { throw }
        $status = [int]$resp.StatusCode
        $raw = $_.ErrorDetails.Message
        if (-not $raw) {
            try { $raw = (New-Object IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch { $raw = '' }
        }
    }
    $sw.Stop()
    $json = $null
    if ($raw) { try { $json = $raw | ConvertFrom-Json } catch { } }
    [pscustomobject]@{ Status = $status; Json = $json; Raw = $raw; Ms = [int]$sw.ElapsedMilliseconds }
}

function ConvertFrom-Gt8Jwt {
    param([Parameter(Mandatory)] [string]$Token)
    $part = $Token.Split('.')[1].Replace('-', '+').Replace('_', '/')
    switch ($part.Length % 4) { 2 { $part += '==' } 3 { $part += '=' } }
    [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($part)) | ConvertFrom-Json
}

function New-Gt8Password {
    # 01 9장 규칙(8자 이상, 대·소문자·숫자·특수문자)을 만족하는 일회용 값. 기록하지 않는다.
    'Gt8!' + [guid]::NewGuid().ToString('N').Substring(0, 12) + 'aZ9#'
}

# 판정 결과 한 줄을 모으는 도우미(HTTP 시험용)
# 기대는 "상태 코드" 또는 "상태 코드 오류 코드"이며 실측과 정확히 같아야 통과한다(앞부분 일치 아님).
# 오류 코드는 본문의 error_code → code → error 순으로 처음 있는 값이다.
function New-Gt8HttpCheck {
    param([string]$Id, [string]$Actor, [string]$What, [string]$Expect, $Resp, [string]$Note = '')
    $code = ''
    if ($Resp.Json) {
        foreach ($k in 'error_code', 'code', 'error') {
            if ($Resp.Json.PSObject.Properties.Name -contains $k -and $Resp.Json.$k) { $code = [string]$Resp.Json.$k; break }
        }
    }
    $actual = "$($Resp.Status)" + $(if ($code) { " $code" } else { '' })
    [pscustomobject]@{ Id = $Id; Actor = $Actor; What = $What; Expect = $Expect; Actual = $actual; Note = $Note;
                       Pass = ($actual -ceq $Expect) }
}

# 값 대조 한 줄(HTTP 응답에서 뽑은 값이나 관리 조회 결과). 기대와 실측 문자열이 정확히 같아야 통과한다.
function New-Gt8Fact {
    param([string]$Id, [string]$Actor, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '')
    [pscustomobject]@{ Id = $Id; Actor = $Actor; What = $What; Expect = $Expect; Actual = $Actual; Note = $Note; Pass = ($Actual -ceq $Expect) }
}

function Write-Gt8HttpResults {
    param($Results)
    foreach ($r in $Results) {
        $flag = if ($r.Pass) { 'PASS' } else { 'FAIL' }
        '{0} {1} [{2}] {3} | 기대 {4} | 실측 {5} {6}' -f $flag, $r.Id, $r.Actor, $r.What, $r.Expect, $r.Actual, $(if ($r.Note) { "| $($r.Note)" } else { '' })
    }
    $all = foreach ($r in $Results) { $r }
    $bad = foreach ($r in $all) { if (-not $r.Pass) { $r } }
    "합계 {0}건, 기대와 다름 {1}건" -f ([object[]]$all).Length, ([object[]]$bad).Length
}

# 관리 조회 한 문장(supabase_admin). 결과는 -At 형식 줄 배열. 값 삽입은 호출자가 형식을 검증한 값만 쓴다.
function Invoke-Gt8Query {
    param([Parameter(Mandatory)] $Ctx, [Parameter(Mandatory)] [string]$Sql, [string]$User = 'supabase_admin')
    $tmp = Join-Path $env:TEMP ("gt8q-" + [guid]::NewGuid().ToString('N') + '.sql')
    [IO.File]::WriteAllText($tmp, "\set ON_ERROR_STOP 1`n\pset tuples_only on`n\pset format unaligned`n" + $Sql + "`n", (New-Object Text.UTF8Encoding $false))
    try { $r = Invoke-Gt8Psql -Ctx $Ctx -File $tmp -User $User } finally { Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue }
    if ($r.ExitCode -ne 0) { throw ("조회 실패: " + ($r.Err -join ' ')) }
    @($r.Out | Where-Object { $_ -ne '' -and $_ -notmatch '^(Tuples only|Output format)' })
}

function Assert-Gt8Uuid { param([string]$Value) if ($Value -notmatch '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') { throw 'UUID 형식이 아님' }; $Value }