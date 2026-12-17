# 8단계 여정 작업 5 · 신청 전 순서 실험 실행기(로컬 전용, 저장소 루트에서 실행)
#   powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-5\run.ps1 [-Only t21,obs,...] [-Keep]
# 순서: 정리 → 모형 설치 → 시나리오 → 원자료 저장 → 정리 → 잔여 0 확인. 기대와 다른 판정이 있으면 종료 코드 1.
param(
    [string[]]$Only = @(),
    [switch]$Keep,
    [string]$RawDir = ''
)
. (Join-Path $PSScriptRoot 'j5-lib.ps1')
. (Join-Path $PSScriptRoot 'j5-t21.ps1')
. (Join-Path $PSScriptRoot 'j5-t30.ps1')
. (Join-Path $PSScriptRoot 'j5-load.ps1')

$Only = @($Only | ForEach-Object { $_ -split ',' } | Where-Object { $_ })   # -File 로 부르면 쉼표 목록이 한 문자열로 온다
if (-not $RawDir) { $RawDir = Join-Path $PSScriptRoot 'raw' }
$null = Initialize-J5 -RawDir $RawDir
$checks = New-Object System.Collections.Generic.List[object]
function Add-J5Checks { param($Set) foreach ($r in $Set) { if ($null -ne $r) { $checks.Add($r) } } }
function Test-J5Run { param([string]$Name) ($Only.Count -eq 0) -or ($Only -contains $Name) }
$sw = [Diagnostics.Stopwatch]::StartNew()
"== 여정 작업 5 실행 $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') 대상 local, 원자료 $RawDir"

# 0. 정리와 설치
$cleanSql = Copy-J5File (Join-Path $PSScriptRoot 'j5-cleanup.sql')
$setupSql = Copy-J5File (Join-Path $PSScriptRoot 'j5-setup.sql')
Invoke-J5PsqlFile -Remote $cleanSql | Out-Null
$setup = Invoke-J5PsqlFile -Remote $setupSql -Strict
if (-not ($setup -match 'gtj5 setup done')) { $setup | Select-Object -Last 10; throw '모형 설치 실패' }
"모형 설치 완료"

try {
    if (Test-J5Run 'env') { Add-J5Checks (Invoke-J5Env) }
    if (Test-J5Run 't21') { Add-J5Checks (Invoke-J5T21All) }
    if (Test-J5Run 'obs') { Add-J5Checks (Invoke-J5ObsFailure) }
    if (Test-J5Run 'vxid') { Add-J5Checks (Invoke-J5VxidReuse) }
    if (Test-J5Run 'longtx') { Add-J5Checks (Invoke-J5LongTx) }
    if (Test-J5Run 'pool') { Add-J5Checks (Invoke-J5Pool) }
    if (Test-J5Run 'burst') { Add-J5Checks (Invoke-J5BurstOrder) }
    if (Test-J5Run 'load') { Add-J5Checks (Invoke-J5Load) }
    if (Test-J5Run 'clock') { Add-J5Checks (Invoke-J5Clock) }
    if (Test-J5Run 'restart') { Add-J5Checks (Invoke-J5Restart -Mode 'graceful') }
    if (Test-J5Run 'crash') { Add-J5Checks (Invoke-J5Restart -Mode 'crash') }
    if (Test-J5Run 'retention') { Add-J5Checks (Invoke-J5Retention) }
}
finally {
    if (-not $Keep) {
        $cleanSql = Copy-J5File (Join-Path $PSScriptRoot 'j5-cleanup.sql')   # 재시작 시나리오 뒤에는 컨테이너 /tmp 가 비어 있을 수 있다
        $z = Invoke-J5PsqlFile -Remote $cleanSql
        $zc = @(Read-Gt8Checks -Lines $z)
        Add-J5Checks $zc
    }
    Remove-Item -Recurse -Force -LiteralPath $J5.Work -ErrorAction SilentlyContinue
}
Write-Gt8HttpResults $checks
"소요 {0:N0}초" -f $sw.Elapsed.TotalSeconds
Save-J5Raw 'checks.txt' @(Write-Gt8HttpResults $checks)
Exit-Gt8Results $checks
