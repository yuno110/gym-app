# 8-8 R-FK 방안의 덤프·복원 시험 (생성 후 소유자 변경 방안과 대체안 1)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\8-8-dump.ps1 -Target local [-Reset]
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\8-8-dump.ps1 -Target cloud -EnvFile .env.cloud
# 각 경우: 정리 → 준비(8-8-dump-setup.sql) → 원본 상태 확인(8-8-dump-verify.sql) → 덤프 → 빈 상태(정리, 로컬 -Reset 이면 첫 경우만 db reset)
#          → 전제 준비(8-8-dump-prep.sql: 역할·시험 계정) → 복원(psql, postgres) → 복원 상태 확인 → 원본과 비교 → 정리
# 판정: 경우마다 (1) 복원 오류의 SQLSTATE 목록, (2) 원본과 값이 달라진 확인 키 목록을 기대값과 대조한다.
# 비밀값: 클라우드 접속 정보는 환경 변수로만 읽는다. 복원 오류는 SQLSTATE 와 메시지만 뽑아 쓰고, 접속 오류 문구는 쓰지 않는다.
# 덤프 파일은 임시 폴더에만 두고 끝에 지운다(시험 표 정의와 고정 시험 ID 만 들어 있음).
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [switch]$Reset,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneX = '821000008809',
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneLocalA = '821000008871'
)
. (Join-Path $PSScriptRoot 'lib88.ps1')
if ($EnvFile) { Import-Gt88EnvFile $EnvFile }
$T = Get-Gt88Target $Target
$dir = $PSScriptRoot
if ($Target -eq 'cloud') { $cleanVars = @{ PA = $T.PhoneA; PB = $T.PhoneB; PX = $PhoneX } } else { $cleanVars = @{ PA = $PhoneLocalA; PB = $T.PhoneA; PX = $PhoneX } }
$work = Join-Path $env:TEMP ('gt88dump-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$checks = New-Object System.Collections.Generic.List[object]
function Add-Fact { param([string]$Id, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '')
    $c = New-Gt8Fact $Id $Target $What $Expect $Actual $Note; $checks.Add($c); Write-Gt8HttpResults @($c) | Select-Object -First 1 }

function Invoke-Clean {
    $c = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-8-cleanup.sql') -Vars $cleanVars
    if ($c.ExitCode -ne 0) { throw '정리 실패' }
    ($c.Out | Where-Object { $_ -like 'LEFT|*' }) -join ' '
}
function Invoke-Step { param([string]$File, [hashtable]$Vars = @{}, [string]$Done)
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir $File) -Vars $Vars
    if ($r.ExitCode -ne 0 -or -not ($r.Out -match $Done)) { throw "$File 실패: $((Get-Gt88ErrLines $r.Err) -join ' / ')" }
}
# psql 오류 출력에서 SQLSTATE·메시지만 뽑는다(접속 오류 줄은 버림).
function Get-Gt88ErrLines { param([string[]]$Lines)
    @($Lines | Where-Object { $_ -match '(ERROR|WARNING):\s+[0-9A-Z]{5}' -and $_ -notmatch 'connection|server at' } |
        ForEach-Object { ($_ -replace '^.*?(ERROR|WARNING):\s+', '$1 ') })
}
# 확인 SQL 결과를 키→값 표로 만든다(FACT 줄과 RT 런타임 SQLSTATE).
function Get-State {
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-8-dump-verify.sql')
    $m = [ordered]@{}
    foreach ($l in $r.Out) { if ($l -match '^FACT\|([a-z_]+)\|(.*)$') { $m[$Matches[1]] = $Matches[2] } }
    $cur = $null
    foreach ($l in $r.Err) {
        if ($l -match '^RT\|(\w+)$') { $cur = $Matches[1]; if ($cur -ne 'end') { $m["rt_$cur"] = 'ok' }; continue }
        if ($cur -and $cur -ne 'end' -and $l -match 'ERROR:\s+([0-9A-Z]{5})') { if ($m["rt_$cur"] -eq 'ok') { $m["rt_$cur"] = $Matches[1] } }
        elseif ($l -match 'ERROR:\s+([0-9A-Z]{5})?') { $m['verify_error'] = (@($m['verify_error'], ($l -replace '^.*?ERROR:\s+', '')) | Where-Object { $_ }) -join ' / ' }
    }
    $m
}
function Restore-Dump { param([string]$Name, $As = $T)
    $r = Invoke-Gt88Psql -T $As -File (Join-Path $work $Name) -Vars @{ VERBOSITY = 'verbose' }
    $e = Get-Gt88ErrLines $r.Err
    [pscustomobject]@{ Exit = $r.ExitCode; Errors = $e }
}
function Get-ErrSummary { param([string[]]$Errors)
    if (-not $Errors) { return '(없음)' }
    (@($Errors | ForEach-Object { ($_ -split ':')[0] -replace '^(ERROR|WARNING) ', '$1 ' } | Group-Object | Sort-Object Name | ForEach-Object { "$($_.Name)x$($_.Count)" })) -join ','
}

$cases = @(
    # Id, 설명, INH(postgres 의 배포 역할 구성원 INHERIT), 덤프 방식, PRE(스키마·권한 먼저 생성), 복원 사용자, 대상 제한
    [pscustomobject]@{ Id = 'X1'; What = 'pg_dump(소유자 포함), INHERIT false, postgres 로 복원'; Inh = 'false'; Dump = 'owner'; Pre = 'false'; As = 'postgres'; Only = '' }
    [pscustomobject]@{ Id = 'X2'; What = 'supabase db dump(스키마+데이터), INHERIT false, postgres 로 복원'; Inh = 'false'; Dump = 'cli'; Pre = 'false'; As = 'postgres'; Only = 'local' }
    [pscustomobject]@{ Id = 'X3'; What = 'pg_dump --no-owner, INHERIT false, postgres 로 복원'; Inh = 'false'; Dump = 'noowner'; Pre = 'false'; As = 'postgres'; Only = '' }
    [pscustomobject]@{ Id = 'X4'; What = 'pg_dump(소유자 포함), INHERIT true, postgres 로 복원'; Inh = 'true'; Dump = 'owner'; Pre = 'false'; As = 'postgres'; Only = '' }
    [pscustomobject]@{ Id = 'X5'; What = 'pg_dump(소유자 포함), INHERIT false, 스키마·권한 먼저 생성, postgres 로 복원'; Inh = 'false'; Dump = 'owner'; Pre = 'true'; As = 'postgres'; Only = '' }
    [pscustomobject]@{ Id = 'X6'; What = 'pg_dump(소유자 포함), INHERIT true, 스키마·권한 먼저 생성, postgres 로 복원'; Inh = 'true'; Dump = 'owner'; Pre = 'true'; As = 'postgres'; Only = '' }
    [pscustomobject]@{ Id = 'X7'; What = 'supabase db dump(스키마+데이터), INHERIT true, 스키마·권한 먼저 생성, postgres 로 복원'; Inh = 'true'; Dump = 'cli'; Pre = 'true'; As = 'postgres'; Only = 'local' }
    [pscustomobject]@{ Id = 'X8'; What = 'pg_dump(소유자 포함), INHERIT false, superuser(supabase_admin)로 복원'; Inh = 'false'; Dump = 'owner'; Pre = 'false'; As = 'supabase_admin'; Only = 'local' }
)
# 기대값(2026-12-17 로컬 1차 실측으로 정함): 복원 오류 SQLSTATE 목록 | 원본과 달라진 확인 키 목록
$lost = 'owner,acl,rt_moved_missing,rt_member_missing'   # 배포 역할 소유 표 3개가 postgres 소유로 복원됨
$expect = @{
    X1 = "ERROR 42501x3|$lost"; X2 = "ERROR 42501x3|$lost"; X3 = "(없음)|$lost"; X4 = "ERROR 42501x3|$lost"
    X5 = 'ERROR 42501x9,ERROR 42P06x1,WARNING 01007x3|fk,index,acl,rows,rt_moved_missing,rt_member_missing'
    X6 = 'ERROR 42P06x1|(없음)'; X7 = '(없음)|(없음)'; X8 = '(없음)|(없음)'
}

"== 대상: $Target"
try {
    $first = $true
    foreach ($k in $cases) {
        if ($k.Only -and $k.Only -ne $Target) { "== $($k.Id) 생략(로컬 전용): $($k.What)"; continue }
        "== $($k.Id). $($k.What)"
        [void](Invoke-Clean)
        Invoke-Step '8-8-dump-setup.sql' @{ INH = $k.Inh } 'SETUP_DONE'
        $base = Get-State
        # 덤프
        $files = @()
        if ($k.Dump -eq 'cli') {
            # 로컬 전용(클라우드는 접속 문자열을 명령줄에 넣어야 해서 쓰지 않음). 출력은 로그 파일로만 받는다.
            cmd /c ".\node_modules\.bin\supabase.cmd db dump -s gt88_core -f `"$work\cli-schema.sql`" > `"$work\cli1.log`" 2>&1"; if ($LASTEXITCODE -ne 0) { throw 'supabase db dump(스키마) 실패' }
            cmd /c ".\node_modules\.bin\supabase.cmd db dump -s gt88_core --data-only -f `"$work\cli-data.sql`" > `"$work\cli2.log`" 2>&1"; if ($LASTEXITCODE -ne 0) { throw 'supabase db dump(데이터) 실패' }
            $files = @('cli-schema.sql', 'cli-data.sql')
        } else {
            $da = @('-n', 'gt88_core'); if ($k.Dump -eq 'noowner') { $da += '--no-owner' }
            $d = Invoke-Gt88PgDump -T $T -OutDir $work -OutName "$($k.Id).sql" -DumpArgs $da
            if ($d.ExitCode -ne 0) { throw "pg_dump 실패(exit $($d.ExitCode)): $((Get-Gt88ErrLines $d.Err) -join ' / ')" }
            $files = @("$($k.Id).sql")
        }
        # 빈 상태
        if ($first -and $Reset -and $Target -eq 'local') {
            cmd /c ".\node_modules\.bin\supabase.cmd db reset > `"$work\reset.log`" 2>&1"; if ($LASTEXITCODE -ne 0) { throw 'supabase db reset 실패' }
            "  빈 상태: supabase db reset(로컬 DB 재생성) 뒤 정리 확인 $(Invoke-Clean)"
        } else {
            "  빈 상태: 정리 $(Invoke-Clean)"
        }
        $first = $false
        Invoke-Step '8-8-dump-prep.sql' @{ INH = $k.Inh; PRE = $k.Pre } 'PREP_DONE'
        # 복원
        $as = $T
        if ($k.As -ne 'postgres') { $as = $T.PsObject.Copy(); $as.PgUser = $k.As }
        $errs = @()
        foreach ($f in $files) { $rr = Restore-Dump $f $as; $errs += $rr.Errors }
        $errSum = Get-ErrSummary $errs
        "  복원 오류: $(if ($errs) { ($errs | Select-Object -Unique) -join ' / ' } else { '없음' })"
        $after = Get-State
        $diff = @()
        foreach ($key in $base.Keys) { if ($base[$key] -ne $after[$key]) { $diff += $key } }
        foreach ($key in $after.Keys) { if (-not $base.Contains($key)) { $diff += $key } }
        foreach ($key in $base.Keys) {
            $same = if ($base[$key] -eq $after[$key]) { '같음' } else { '다름' }
            "  [$same] $key 원본=$($base[$key]) / 복원=$($after[$key])"
        }
        foreach ($key in $after.Keys) { if (-not $base.Contains($key)) { "  [추가] $key 복원=$($after[$key])" } }
        $diffS = if ($diff) { ($diff | Select-Object -Unique) -join ',' } else { '(없음)' }
        Add-Fact $k.Id "$($k.What): 복원 오류 SQLSTATE|원본과 다른 키" $expect[$k.Id] "$errSum|$diffS"
    }
} finally {
    "== 정리: $(Invoke-Clean)"
    Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
'== 요약'
"덤프·복원 판정: " + ((Write-Gt8HttpResults $checks) | Select-Object -Last 1)

Exit-Gt8Results $checks   # 8-9: FAIL 이 있으면 종료 코드 1
