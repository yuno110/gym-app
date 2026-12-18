# 8-8 로컬·개발 클라우드 대조 공용 함수 (Windows PowerShell 5.1 기준)
# - 비밀값(DB 비밀번호, 키)은 환경 변수로만 읽고 화면·파일·명령줄에 남기지 않는다.
# - psql 은 Docker 의 Supabase Postgres 이미지 안의 psql 을 쓴다(호스트에 psql 이 없어도 됨).
# - 저장소 루트에서 실행한다. 로컬 CLI 는 .\node_modules\.bin\supabase.cmd 만 쓴다.

. (Join-Path $PSScriptRoot '..\lib.ps1')   # Read-Gt8Checks, Write-Gt8Results, Invoke-Gt8Http 등 재사용

$script:Gt88PsqlImage = 'public.ecr.aws/supabase/postgres:17.12.0.006'

# KEY=VALUE 파일을 현재 프로세스 환경 변수로만 읽는다(값은 출력하지 않음). 파일은 git 무시 대상이어야 한다.
function Import-Gt88EnvFile {
    param([Parameter(Mandatory)] [string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { throw "환경 파일 없음: $Path" }
    $ign = git check-ignore -q -- $Path; if ($LASTEXITCODE -ne 0) { throw "git 무시 대상이 아닌 환경 파일은 읽지 않음: $Path" }
    foreach ($line in [IO.File]::ReadAllLines((Resolve-Path -LiteralPath $Path))) {
        if ($line -match '^\s*#' -or $line -notmatch '^\s*(GT88_[A-Z0-9_]+)\s*=(.*)$') { continue }
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim(), 'Process')
    }
}

# 대상별 접속 정보. 값은 메모리에만 둔다.
function Get-Gt88Target {
    param([Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target)
    if ($Target -eq 'cloud') {
        foreach ($n in 'GT88_PROJECT_REF', 'GT88_API_URL', 'GT88_PUBLISHABLE_KEY', 'GT88_DB_PASSWORD', 'GT88_POOLER_HOST',
                       'GT88_TEST_PHONE_A', 'GT88_TEST_PHONE_B', 'GT88_TEST_OTP') {
            if (-not [Environment]::GetEnvironmentVariable($n)) { throw "환경 변수 $n 가 비어 있음" }
        }
        return [pscustomobject]@{
            Name = 'cloud'; ApiUrl = $env:GT88_API_URL; Publishable = $env:GT88_PUBLISHABLE_KEY; Secret = $env:GT88_SECRET_KEY
            PgHost = $env:GT88_POOLER_HOST; PgPort = '5432'; PgUser = "postgres.$($env:GT88_PROJECT_REF)"; PgPassword = $env:GT88_DB_PASSWORD
            PgSslMode = 'require'; PhoneA = $env:GT88_TEST_PHONE_A; PhoneB = $env:GT88_TEST_PHONE_B; Otp = $env:GT88_TEST_OTP
        }
    }
    $cli = '.\node_modules\.bin\supabase.cmd'
    if (-not (Test-Path -LiteralPath $cli)) { throw '고정 CLI(node_modules\.bin\supabase.cmd)가 없음. npm ci 먼저.' }
    $st = (& cmd.exe /d /c '.\node_modules\.bin\supabase.cmd status -o json 2>nul' | Out-String) | ConvertFrom-Json
    if (-not $st.DB_URL) { throw 'supabase status 실패. 이 작업 공간의 로컬 스택이 떠 있어야 함' }
    $u = [Uri]$st.DB_URL
    $cfg = Get-Content -Raw -Encoding UTF8 -LiteralPath 'supabase\config.jsonc'
    $tm = [regex]::Match($cfg, '"test_otp"\s*:\s*\{\s*"(\d+)"\s*:\s*"(\d+)"')
    if (-not $tm.Success) { throw 'config.jsonc 에서 test_otp 첫 항목을 찾지 못함' }
    [pscustomobject]@{
        Name = 'local'; ApiUrl = 'http://127.0.0.1:54321'; Publishable = $st.PUBLISHABLE_KEY; Secret = $st.SECRET_KEY
        PgHost = 'host.docker.internal'; PgPort = [string]$u.Port; PgUser = $u.UserInfo.Split(':')[0]
        PgPassword = [Uri]::UnescapeDataString($u.UserInfo.Split(':')[1]); PgSslMode = 'disable'
        PhoneA = $tm.Groups[1].Value; PhoneB = $null; Otp = $tm.Groups[2].Value
    }
}

function Set-Gt88PgEnv {
    param($T, [string]$AppName = 'gt88')
    $env:PGHOST = $T.PgHost; $env:PGPORT = $T.PgPort; $env:PGUSER = $T.PgUser; $env:PGPASSWORD = $T.PgPassword
    $env:PGDATABASE = 'postgres'; $env:PGSSLMODE = $T.PgSslMode; $env:PGAPPNAME = $AppName
}
function Clear-Gt88PgEnv { foreach ($n in 'PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSSLMODE', 'PGAPPNAME') { Remove-Item "Env:$n" -ErrorAction SilentlyContinue } }

# psql 실행 인자. 스크립트 폴더를 읽기 전용으로 붙인다. 비밀번호는 -e 이름만 넘겨 명령줄에 값이 없다.
function Get-Gt88DockerArgs {
    param([string]$File, [hashtable]$Vars)
    $dir = Split-Path -Parent (Resolve-Path -LiteralPath $File)
    $name = Split-Path -Leaf $File
    $a = @('run', '--rm', '-i', '--add-host=host.docker.internal:host-gateway',
           '-e', 'PGHOST', '-e', 'PGPORT', '-e', 'PGUSER', '-e', 'PGPASSWORD', '-e', 'PGDATABASE', '-e', 'PGSSLMODE', '-e', 'PGAPPNAME',
           '-v', "${dir}:/w:ro", '--entrypoint', 'psql', $script:Gt88PsqlImage, '-X')
    foreach ($k in $Vars.Keys) {
        $v = [string]$Vars[$k]
        if ($v -notmatch '^[0-9A-Za-z_.:-]*$') { throw "psql 변수 값 형식 오류: $k" }
        $a += @('-v', "$k=$v")
    }
    $a + @('-f', "/w/$name")
}

# psql 스크립트를 실행하고 stdout·stderr 를 따로 돌려준다.
function Invoke-Gt88Psql {
    param([Parameter(Mandatory)] $T, [Parameter(Mandatory)] [string]$File, [hashtable]$Vars = @{}, [string]$AppName = 'gt88')
    $out = [IO.Path]::GetTempFileName(); $err = [IO.Path]::GetTempFileName()
    try {
        Set-Gt88PgEnv $T $AppName
        $p = Start-Process -FilePath docker -ArgumentList (Get-Gt88DockerArgs $File $Vars) -NoNewWindow -Wait -PassThru `
            -RedirectStandardOutput $out -RedirectStandardError $err
        [pscustomobject]@{ ExitCode = $p.ExitCode; Out = @(Get-Content -Encoding UTF8 -LiteralPath $out); Err = @(Get-Content -Encoding UTF8 -LiteralPath $err) }
    } finally { Clear-Gt88PgEnv; Remove-Item -LiteralPath $out, $err -ErrorAction SilentlyContinue }
}

# 백그라운드 psql(잠금 유지용). 끝나면 Wait-Gt88Bg 로 결과를 받는다.
function Start-Gt88PsqlBg {
    param([Parameter(Mandatory)] $T, [Parameter(Mandatory)] [string]$File, [hashtable]$Vars = @{}, [string]$AppName = 'gt88_hold')
    $out = [IO.Path]::GetTempFileName(); $err = [IO.Path]::GetTempFileName()
    try {
        Set-Gt88PgEnv $T $AppName
        $p = Start-Process -FilePath docker -ArgumentList (Get-Gt88DockerArgs $File $Vars) -NoNewWindow -PassThru `
            -RedirectStandardOutput $out -RedirectStandardError $err
        # PowerShell 5.1: -Wait 없는 Start-Process 는 프로세스 핸들을 열어 두지 않아 끝난 뒤 ExitCode 가 비어 나온다.
        # 시작 직후 Handle 을 한 번 읽어 핸들을 붙잡아 두면 Wait-Gt88Bg 에서 종료 코드를 받을 수 있다.
        $null = $p.Handle
    } finally { Clear-Gt88PgEnv }
    [pscustomobject]@{ Proc = $p; Out = $out; Err = $err; Sw = [Diagnostics.Stopwatch]::StartNew() }
}
function Wait-Gt88Bg {
    param($Bg)
    $Bg.Proc.WaitForExit()
    $r = [pscustomobject]@{ ExitCode = $Bg.Proc.ExitCode; Out = @(Get-Content -Encoding UTF8 -LiteralPath $Bg.Out); Err = @(Get-Content -Encoding UTF8 -LiteralPath $Bg.Err); Ms = [int]$Bg.Sw.ElapsedMilliseconds }
    Remove-Item -LiteralPath $Bg.Out, $Bg.Err -ErrorAction SilentlyContinue
    $r
}

# pg_dump(같은 이미지). 결과 파일은 $OutDir 에 쓴다(그 폴더만 쓰기 가능하게 붙임). 비밀번호는 -e 이름만 넘긴다.
# 오류 출력은 접속 주소가 섞일 수 있으므로 호출자가 화면에 그대로 내지 않는다(종료 코드와 SQLSTATE 만 쓴다).
function Invoke-Gt88PgDump {
    param([Parameter(Mandatory)] $T, [Parameter(Mandatory)] [string]$OutDir, [Parameter(Mandatory)] [string]$OutName, [string[]]$DumpArgs = @())
    if ($OutName -notmatch '^[0-9A-Za-z_.-]+$') { throw "덤프 파일 이름 형식 오류: $OutName" }
    foreach ($x in $DumpArgs) { if ($x -notmatch '^[0-9A-Za-z_.=-]+$') { throw "pg_dump 인자 형식 오류: $x" } }
    $out = [IO.Path]::GetTempFileName(); $err = [IO.Path]::GetTempFileName()
    $a = @('run', '--rm', '--add-host=host.docker.internal:host-gateway',
           '-e', 'PGHOST', '-e', 'PGPORT', '-e', 'PGUSER', '-e', 'PGPASSWORD', '-e', 'PGDATABASE', '-e', 'PGSSLMODE', '-e', 'PGAPPNAME',
           '-v', "${OutDir}:/out", '--entrypoint', 'pg_dump', $script:Gt88PsqlImage) + $DumpArgs + @('-f', "/out/$OutName")
    try {
        Set-Gt88PgEnv $T 'gt88_dump'
        $p = Start-Process -FilePath docker -ArgumentList $a -NoNewWindow -Wait -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
        [pscustomobject]@{ ExitCode = $p.ExitCode; Err = @(Get-Content -Encoding UTF8 -LiteralPath $err) }
    } finally { Clear-Gt88PgEnv; Remove-Item -LiteralPath $out, $err -ErrorAction SilentlyContinue }
}

# 관리 조회 한 문장(postgres). 결과는 -At 형식 줄 배열. 값 삽입은 호출자가 형식을 검증한 값만 쓴다.
function Invoke-Gt88Query {
    param([Parameter(Mandatory)] $T, [Parameter(Mandatory)] [string]$Sql)
    $dir = Join-Path $env:TEMP ('gt88q-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $dir | Out-Null
    $f = Join-Path $dir 'q.sql'
    [IO.File]::WriteAllText($f, "\set QUIET 1`n\set ON_ERROR_STOP 1`n\pset tuples_only on`n\pset format unaligned`n\pset pager off`n" + $Sql + "`n", (New-Object Text.UTF8Encoding $false))
    try { $r = Invoke-Gt88Psql -T $T -File $f } finally { Remove-Item -Recurse -Force -LiteralPath $dir -ErrorAction SilentlyContinue }
    if ($r.ExitCode -ne 0) { throw ("조회 실패: " + (($r.Err | Where-Object { $_ }) -join ' ')) }
    @($r.Out | Where-Object { $_ -ne '' -and $_ -notmatch '^(Tuples only|Output format|Pager usage)' })
}
