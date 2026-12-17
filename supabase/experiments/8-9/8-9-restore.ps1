# 8-9 백업 복원 순서 시험(결정 7 복원 방식 (나), docs/backend/06-security.md 백업 복원, local-setup.md 복원)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\8-9-restore.ps1 -Target local
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\8-9-restore.ps1 -Target cloud -EnvFile .env.cloud
# 대상: 실제 마이그레이션 객체(api·app·private·core 스키마)와 고정 시험 계정 R 의 29·30·31·01 행.
# 순서: 시험 데이터 → 원본 사실 → (덤프 전제 확인) INHERIT FALSE 로 pg_dump → INHERIT TRUE 로 pg_dump → INHERIT FALSE
#       → 빈 상태(스키마 CASCADE 삭제) → [문서 2] 스키마·배포 역할 스키마 권한 선생성 → [문서 3] INHERIT TRUE → [문서 4] 복원(postgres)
#       → [문서 5] 원본과 대조 → (실측 보완) auth 트리거 재설치·정기 대조 → 다시 대조 → [문서 6] INHERIT FALSE·pg_auth_members 확인
#       → 복원본에서 SQL 시험(8-9-checks.sql) 재실행 → 시험 데이터 정리
# 덤프 파일은 임시 폴더에만 두고 끝에 지운다(시험 계정의 고정 ID·가짜 번호와 함수 정의만 들어 있음).
# 비밀값: 클라우드 접속 정보는 환경 변수로만 읽는다. 복원 오류는 SQLSTATE 와 메시지만 쓴다.
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [switch]$DocOnly   # 문서 절차만(함수 소유자 역할의 private CREATE 임시 부여 없이). 기본은 실측 보완 포함
)
. (Join-Path $PSScriptRoot '..\8-8-cloud\lib88.ps1')
if ($EnvFile) { Import-Gt88EnvFile $EnvFile }
$T = Get-Gt88Target $Target
$dir = $PSScriptRoot
$work = Join-Path $env:TEMP ('gt89rst-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$R = '00000000-0000-4000-8000-000000890101'
$checks = New-Object System.Collections.Generic.List[object]
function Add-Fact { param([string]$Id, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '')
    $c = New-Gt8Fact $Id $Target $What $Expect $Actual $Note; $checks.Add($c); Write-Gt8HttpResults @($c) | Select-Object -First 1 }
function Q1 { param([string]$Sql) [string]((Invoke-Gt88Query -T $T -Sql $Sql) | Select-Object -First 1) }
function Get-ErrLines { param([string[]]$Lines)
    @($Lines | Where-Object { $_ -match '(ERROR|WARNING):\s+[0-9A-Z]{5}' -and $_ -notmatch 'connection|server at' } |
        ForEach-Object { ($_ -replace '^.*?(ERROR|WARNING):\s+', '$1 ') })
}
function Get-ErrSummary { param([string[]]$Errors)
    if (-not $Errors) { return '(없음)' }
    (@($Errors | ForEach-Object { ($_ -split ':')[0] } | Group-Object | Sort-Object Name | ForEach-Object { "$($_.Name)x$($_.Count)" })) -join ','
}
function Invoke-Step { param([string]$File, [hashtable]$Vars = @{}, [string]$Done)
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir $File) -Vars $Vars
    if ($r.ExitCode -ne 0 -or ($Done -and -not ($r.Out -match $Done))) { throw "$File 실패: $((Get-ErrLines $r.Err) -join ' / ')" }
    $r
}
function Get-State {
    $m = [ordered]@{}
    foreach ($f in '8-9-catalog.sql', '8-9-restore-verify.sql') {
        $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir $f)
        foreach ($l in $r.Out) { if ($l -match '^FACT\|([^|]+)\|(.*)$') { $m[$Matches[1]] = $Matches[2] } }
        # 런타임 확인: RT|이름 표시 앞에서 처음 난 오류의 SQLSTATE(없으면 ok)
        $pending = $null
        foreach ($l in $r.Err) {
            if ($l -match 'ERROR:\s+([0-9A-Z]{5})') { if (-not $pending) { $pending = $Matches[1] }; continue }
            if ($l -match '^RT\|(\w+)$') { $m["rt.$($Matches[1])"] = $(if ($pending) { $pending } else { 'ok' }); $pending = $null }
        }
    }
    $m
}
function Compare-State { param($A, $B)
    $d = @()
    foreach ($k in $A.Keys) { if ($A[$k] -ne $B[$k]) { $d += $k } }
    foreach ($k in $B.Keys) { if (-not $A.Contains($k)) { $d += $k } }
    @($d | Select-Object -Unique)
}
function Show-Diff { param($A, $B, [string[]]$Keys)
    foreach ($k in $Keys) { "    [$k] 원본=$($A[$k]) / 복원=$($B[$k])" }
}
function Get-InheritRows { Q1 "select count(*) from pg_auth_members m join pg_roles r on r.oid = m.roleid where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and m.inherit_option" }
function Set-Inherit { param([string]$V, [string]$Roles = 'gym_deploy') [void](Invoke-Gt88Query -T $T -Sql "grant $Roles to postgres with inherit $V, set true;") }
$fnOwners = 'gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync'   # 트리거 함수 소유자(실측 보완 대상)
function Invoke-Dump { param([string]$Name)
    Invoke-Gt88PgDump -T $T -OutDir $work -OutName $Name -DumpArgs @('-n', 'api', '-n', 'app', '-n', 'private', '-n', 'core')
}

"== 대상: $Target"
try {
    '== 0. 전제: postgres 의 gym 역할 구성원 INHERIT TRUE 행 수(평소 0)'
    Add-Fact 'S01' '시작 시 INHERIT TRUE 행 수' '0' (Get-InheritRows)
    [void](Invoke-Gt88Query -T $T -Sql "select 1 from auth.users where id = '$R'")   # 연결 확인
    if ((Q1 "select count(*) from auth.users where id = '$R'") -ne '0') { [void](Invoke-Step '8-9-restore-unseed.sql' @{} 'RUNSEED_DONE') }
    '== 1. 시험 데이터(계정 R: 30 관리 표시, 29 세션, 31, 01)'
    [void](Invoke-Step '8-9-restore-seed.sql' @{} 'RSEED_DONE')
    [void](Invoke-Step '8-9-seed-member.sql' @{ U = $R; PHONE = '821000008981' } 'SEED_DONE')
    $base = Get-State
    Add-Fact 'S02' '원본 29/30/31/01 행 수(시험 계정 포함 전체)' '1/1/1/1' ("$($base['rows.private.auth_session_mirror'])/$($base['rows.private.auth_admin_flag_mirror'])/$($base['rows.private.accounts'])/$($base['rows.app.members'])") '다른 행이 있으면 개수가 커진다'
    "  원본 사실 $($base.Count)개"

    '== 2. 덤프(pg_dump -n api -n app -n private -n core, 소유자 포함, postgres)'
    $d0 = Invoke-Dump 'd-inherit-false.sql'
    $e0 = Get-ErrLines $d0.Err
    Add-Fact 'D01' 'INHERIT FALSE(평소 상태)에서 postgres 의 pg_dump 종료 코드(postgres 가 pg_read_all_data 구성원이라 성공, 8-9 실측)' '0' ([string]$d0.ExitCode) $(if ($e0) { $e0[0] } else { '오류 줄 없음' })
    Set-Inherit 'true'
    $d1 = Invoke-Dump 'dump.sql'
    Set-Inherit 'false'
    Add-Fact 'D02' 'INHERIT TRUE 동안 pg_dump 종료 코드|뒤 INHERIT TRUE 행 수' '0|0' ("$($d1.ExitCode)|$(Get-InheritRows)")
    if ($d1.ExitCode -ne 0) { throw "덤프 실패: $((Get-ErrLines $d1.Err) -join ' / ')" }

    '== 3. 빈 상태: 배포 역할이 우리 스키마 4개를 CASCADE 로 지움(auth 표의 우리 트리거도 함께 지워짐)'
    [void](Invoke-Gt88Query -T $T -Sql "set role gym_deploy; drop schema api, app, private, core cascade; reset role;")
    Add-Fact 'E01' '삭제 뒤 우리 스키마 수|auth 표의 gym 트리거 수' '0|0' ("$(Q1 "select count(*) from pg_namespace where nspname in ('api','app','private','core')")|$(Q1 "select count(*) from pg_trigger where tgname like 'gym\_%' and tgrelid in ('auth.users'::regclass, 'auth.sessions'::regclass)")")

    '== 4. [문서 2] 스키마와 배포 역할의 스키마 권한 선생성 → [문서 3] INHERIT TRUE → [문서 4] 복원'
    [void](Invoke-Gt88Query -T $T -Sql "create schema api authorization gym_deploy; create schema app authorization gym_deploy; create schema private authorization gym_deploy; create schema core authorization gym_deploy;")
    if (-not $DocOnly) {
        # 실측 보완: pg_dump 의 ALTER FUNCTION ... OWNER TO 는 새 소유자에게 스키마 CREATE 를 요구한다. 없으면 트리거 함수가 postgres 소유로 남는다.
        [void](Invoke-Gt88Query -T $T -Sql "set role gym_deploy; grant create on schema private to gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync; reset role;")
        '  (실측 보완) 함수 소유자 역할 3개에 private CREATE 임시 부여'
        Set-Inherit 'true' $fnOwners
        '  (실측 보완) 함수 소유자 역할 3개의 postgres 구성원 INHERIT TRUE(덤프의 함수 REVOKE·GRANT 를 소유자 권한으로)'
    }
    Set-Inherit 'true'
    Add-Fact 'R01' '복원 직전 INHERIT TRUE 행 수(문서: gym_deploy 만, 보완: 함수 소유자 3개 더함)' $(if ($DocOnly) { '1' } else { '4' }) (Get-InheritRows)
    $rr = Invoke-Gt88Psql -T $T -File (Join-Path $work 'dump.sql') -Vars @{ VERBOSITY = 'verbose' }
    $errs = Get-ErrLines $rr.Err
    "  복원 오류: $(if ($errs) { ($errs | Select-Object -Unique) -join ' / ' } else { '없음' })"
    if (-not $DocOnly) {
        [void](Invoke-Gt88Query -T $T -Sql "set role gym_deploy; revoke create on schema private from gym_session_mirror, gym_admin_flag_mirror, gym_phone_sync; reset role;")
        '  (실측 보완) private CREATE 임시 부여 회수'
    }
    Add-Fact 'R02' '복원 오류 SQLSTATE 목록(스키마가 이미 있음 42P06 외 없어야 함)' $(if ($DocOnly) { 'ERROR 42501x5,ERROR 42P06x4' } else { 'ERROR 42P06x4' }) (Get-ErrSummary $errs) $(if ($DocOnly) { '문서 절차만: 함수 소유자 변경 5건 거절(8-9 실측)' } else { '' })

    '== 5. [문서 5] 원본과 대조(소유자·FK·인덱스·ACL·정책·함수·행 수·런타임)'
    $after = Get-State
    $diff = Compare-State $base $after
    Show-Diff $base $after $diff
    # member.* 는 INHERIT TRUE 동안이라 다르며 R06 에서 따로 본다.
    $trgOnly = @($diff | Where-Object { $_ -notlike 'trg.auth.*' -and $_ -notlike 'rt.*' -and $_ -notlike 'member.*' })
    Add-Fact 'R03' '원본과 다른 키 중 auth 트리거·런타임 외' '(없음)' $(if ($trgOnly) { $trgOnly -join ',' } else { '(없음)' })
    Add-Fact 'R04' '복원 직후 auth 표 gym 트리거 수(덤프에 없음)' '0' (Q1 "select count(*) from pg_trigger where tgname like 'gym\_%' and tgrelid in ('auth.users'::regclass, 'auth.sessions'::regclass)")

    '== 6. (실측 보완) auth 트리거 재설치와 정기 대조 → 다시 대조'
    $tr = Invoke-Step '8-9-restore-triggers.sql' @{} 'TRIGGERS_DONE'
    "  $(@($tr.Out | Where-Object { $_ -like 'RECONCILE|*' })[0])"
    $after2 = Get-State
    $diff2 = @(Compare-State $base $after2 | Where-Object { $_ -notlike 'member.*' })
    Show-Diff $base $after2 $diff2
    Add-Fact 'R05' '트리거 재설치 뒤 원본과 다른 키' '(없음)' $(if ($diff2) { $diff2 -join ',' } else { '(없음)' })

    '== 7. [문서 6] INHERIT FALSE 와 pg_auth_members 확인'
    Set-Inherit 'false'
    if (-not $DocOnly) { Set-Inherit 'false' $fnOwners }
    Add-Fact 'R06' 'INHERIT TRUE 행 수|gym_deploy 구성원 옵션' '0|admin=false inherit=false set=true ; admin=true inherit=false set=false' ("$(Get-InheritRows)|$(Q1 "select string_agg('admin=' || m.admin_option || ' inherit=' || m.inherit_option || ' set=' || m.set_option, ' ; ' order by m.admin_option, m.set_option) from pg_auth_members m where m.roleid = 'gym_deploy'::regrole and m.member = 'postgres'::regrole")")

    '== 8. 복원본에서 SQL 시험 재실행(회귀)'
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-9-checks.sql')
    $sqlChecks = Read-Gt8Checks -Lines ($r.Out + $r.Err)
    $bad = @($sqlChecks | Where-Object { -not $_.Pass })
    Write-Gt8Results $bad
    Add-Fact 'R07' '복원본 SQL 시험 기대와 다름 수' '0' ([string]$bad.Count) "전체 $(@($sqlChecks).Count)건"
} finally {
    '== 9. 정리'
    try { if ((Get-InheritRows) -ne '0') { Set-Inherit 'false'; Set-Inherit 'false' $fnOwners; '  INHERIT FALSE 로 되돌림' } } catch { "  INHERIT 확인 실패: $($_.Exception.Message)" }
    try { $u = Invoke-Step '8-9-restore-unseed.sql' @{} 'RUNSEED_DONE'; "  $(@($u.Out | Where-Object { $_ -like 'RUNSEED_DONE*' })[0])" } catch { "  시험 데이터 정리 실패: $($_.Exception.Message)" }
    Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
'== 요약'
"복원 시험 판정: " + ((Write-Gt8HttpResults $checks) | Select-Object -Last 1)
Exit-Gt8Results $checks
