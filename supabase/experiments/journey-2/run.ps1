# 8단계 여정 작업 2(가입 전 공통 계약) 실행기(로컬·개발 클라우드)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-2\run.ps1 -Target local
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-2\run.ps1 -Target cloud -EnvFile .env.cloud
# 순서: G01 구성원 옵션(16개 역할, 평소 INHERIT·SET FALSE) → 시험 도구 SET 창 열기 → 정리 → SQL 시험(j2-checks.sql)
#       → 잠금 대기 초과(j2-hold·j2-lock) → [로컬] W 미래 시행 준비 → 게시 순서 DB 쪽(j2-terms.sql, 롤백) → [로컬] W 시험
#       → Data API(X1·01·02·04·X8, 실제 JWT) → 정리 → SET 창 닫기 → G02
# 클라우드: 02·28 행을 남기지 않는다(오케스트레이터 결정 2026-12-17). SQL 은 모두 롤백 거래, Data API 의 X1 은 빈 결과 등 행 불요 검사만,
#   W·DB 대조와 W 서버 시험은 로컬만 한다. 시험 계정·01·25 시험 행은 끝에서 지우고 0건을 확인한다.
# 출력: PASS/FAIL 판정 줄. 키·토큰·암호·번호·OTP 값은 출력하지 않는다(사용자 ID 는 시험용 고정·생성 UUID 만).
# 종료 코드: 기대와 다른 판정이 있으면 1(lib.ps1 Exit-Gt8Results).
# 작업 4(2026-12-17) 최소 수정: G01·G02 의 구성원 상태를 이 실행기의 16개 역할로 한정했다(작업 4 의 새 역할 5개가 생김).
#   21개 전체는 journey-4/run.ps1 의 G01·G02 가 본다. 대응표: docs/backend/evidence/2026-12-17-journey-4.md
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [string]$Exposed = 'api',
    [switch]$Keep,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneA = '821000002911',   # 회원 A(관리 API 생성, 발송 없음)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneB = '821000002912',   # 회원 B
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneC = '821000002913',   # 관리 표시만 있는 계정
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneD = '821000002914',   # 미완료(01 없음)
    [int]$WPort = 8790,
    [int]$WPortSwitch = 8791
)
. (Join-Path $PSScriptRoot '..\8-8-cloud\lib88.ps1')
if ($EnvFile) { Import-Gt88EnvFile $EnvFile }
$T = Get-Gt88Target $Target
if (-not $T.Secret) { throw 'secret 키가 없음(GT88_SECRET_KEY 또는 로컬 status)' }
$dir = $PSScriptRoot
$repo = (Resolve-Path (Join-Path $dir '..\..\..')).Path
$api = $T.ApiUrl
$pub = @{ apikey = $T.Publishable }
$adm = @{ apikey = $T.Secret }
$cleanVars = @{ PA = $PhoneA; PB = $PhoneB; PC = $PhoneC; PD = $PhoneD }
$work = Join-Path $env:TEMP ('gtj2-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $work | Out-Null

$sqlChecks = New-Object System.Collections.Generic.List[object]
$checks = New-Object System.Collections.Generic.List[object]
function Add-Check { param($c) $checks.Add($c); Write-Gt8HttpResults @($c) | Select-Object -First 1 }
function Add-Fact { param([string]$Id, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '') Add-Check (New-Gt8Fact $Id $Target $What $Expect $Actual $Note) }
function Add-Http { param([string]$Id, [string]$What, [string]$Expect, $Resp, [string]$Note = '') Add-Check (New-Gt8HttpCheck $Id $Target $What $Expect $Resp $Note) }
function Q { param([string]$Sql) Invoke-Gt88Query -T $T -Sql $Sql }
function Q1 { param([string]$Sql) [string]((Q $Sql) | Select-Object -First 1) }
function Uuid { param([string]$V) Assert-Gt8Uuid $V }
function Invoke-Sql { param([string]$File, [hashtable]$Vars = @{}, [string]$Done)
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir $File) -Vars $Vars
    if ($r.ExitCode -ne 0 -or ($Done -and -not ($r.Out -match $Done))) { throw "$File 실패: $((@($r.Err) | Where-Object { $_ -match 'ERROR' } | ForEach-Object { $_ -replace '^.*?ERROR:\s+', '' }) -join ' / ')" }
    $r
}
function Add-SqlResults { param($R)
    $res = Read-Gt8Checks -Lines $R.Err
    foreach ($x in $res) { $sqlChecks.Add($x) }
    Write-Gt8Results $res
}
# 봉투 요약: OK:<data JSON> 또는 ERR:<code>:<retryable>
function Env-Of { param($R)
    if ($null -eq $R.Json -or $null -eq $R.Json.ok) { return "HTTP:$($R.Status)" }
    if ($R.Json.ok) { return 'OK:' + ($R.Json.data | ConvertTo-Json -Compress -Depth 10) }
    'ERR:' + $R.Json.error.code + ':' + ([string]$R.Json.error.retryable).ToLower()
}
function Rpc { param([string]$Name, $Body, [string]$Token)
    $h = $pub + @{ 'Content-Profile' = 'api' }
    if ($Token) { $h.Authorization = "Bearer $Token" }
    Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/$Name" -Headers $h -Body $Body
}
# 관리 API 호출은 HttpClient 로 한다. Invoke-WebRequest 의 기본 User-Agent(Mozilla…)는 클라우드 게이트웨이가 브라우저로 보고
# secret 키 사용을 401 "Forbidden use of secret API key in browser" 로 거절한다(작업 2 실측, 8-9 실행기도 HttpClient 사용).
Add-Type -AssemblyName System.Net.Http
$script:http = New-Object System.Net.Http.HttpClient
$script:http.Timeout = [TimeSpan]::FromSeconds(90)
function Invoke-Adm { param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null)
    $req = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod $Method), $Url)
    foreach ($k in $Headers.Keys) { [void]$req.Headers.TryAddWithoutValidation($k, [string]$Headers[$k]) }
    if ($null -ne $Body) { $req.Content = New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Compress -Depth 10), [Text.Encoding]::UTF8, 'application/json') }
    $resp = $script:http.SendAsync($req).Result
    $raw = $resp.Content.ReadAsStringAsync().Result; $json = $null; try { $json = $raw | ConvertFrom-Json } catch { }
    [pscustomobject]@{ Status = [int]$resp.StatusCode; Json = $json; Raw = $raw; Ms = 0 }
}
# PowerShell 5.1 의 ConvertFrom-Json 은 파이프라인에서 JSON 배열을 객체 하나로 내보내므로 변수로 받아 배열로 돌려준다
function JArr { param([string]$S) $r = ConvertFrom-Json -InputObject $S; return ,@($r) }
function Iso { param([datetime]$D) $D.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') }

# ---- 구성원 옵션(16개 역할). 평소 상태: 역할마다 행 2개(자동 ADMIN 행 + 명시 행), INHERIT·SET 모두 FALSE
$roles = @('gym_actor_check', 'gym_admin_flag_mirror', 'gym_deploy', 'gym_incomplete_cleanup', 'gym_member_read', 'gym_member_write',
           'gym_op_release', 'gym_op_terms', 'gym_op_terms_check', 'gym_phone_sync', 'gym_registered_lookup', 'gym_release_publish',
           'gym_session_mirror', 'gym_signup', 'gym_terms_check', 'gym_terms_publish')
function Get-MemberState {
    [string]((Q @"
select string_agg(x, ',' order by x collate "C") from (
  select r.rolname || ':rows=' || count(m.roleid) || ':inherit=' || coalesce(bool_or(m.inherit_option)::text, 'none')
         || ':set=' || coalesce(bool_or(m.set_option)::text, 'none') as x
    from pg_roles r left join pg_auth_members m on m.roleid = r.oid and m.member = 'postgres'::regrole
   where r.rolname like 'gym\_%' and r.rolname = any (array['$($roles -join "', '")']) group by r.rolname) s;
"@) | Select-Object -First 1)
}
function Get-SetOptions {
    $h = @{}
    foreach ($l in (Q "select r.rolname || '=' || m.set_option from pg_auth_members m join pg_roles r on r.oid = m.roleid where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and not m.admin_option and m.grantor = 'postgres'::regrole order by 1;")) {
        $k, $v = $l -split '=', 2; $h[$k] = $v
    }
    $h
}
function Set-SetOption { param([string[]]$Rs, [string]$Value)
    foreach ($r in $Rs) { if ($roles -notcontains $r) { throw "gym 역할이 아님: $r" } }
    [void](Q "grant $($Rs -join ', ') to postgres with set $Value;")
}
$memberIdleSorted = (Get-MemberState)   # 판정은 아래 G01
$memberIdle = ((($roles | ForEach-Object { "${_}:rows=2:inherit=false:set=false" }) | Sort-Object -CaseSensitive { [string]$_ }) -join ',')
# 정렬 규칙 차이를 피하려고 집합으로도 비교한다
function Same-Set { param([string]$A, [string]$B) ((($A -split ',') | Sort-Object) -join ',') -ceq ((($B -split ',') | Sort-Object) -join ',') }

Add-Fact 'G01' 'postgres→gym_* 16개 구성원(역할:행 수:INHERIT·SET 하나라도 TRUE). 평소 모두 FALSE' 'idle' $(if (Same-Set $memberIdleSorted $memberIdle) { 'idle' } else { $memberIdleSorted })

$prev = Get-SetOptions
foreach ($r in $roles) { if (-not $prev.ContainsKey($r)) { throw "postgres 의 $r 명시 구성원 행이 없음(마이그레이션 상태 확인 필요)" } }
$wProcs = @()
try {
    Set-SetOption $roles 'true'
    $c0 = Invoke-Sql 'j2-cleanup.sql' $cleanVars 'LEFT\|'
    Add-Fact 'Z00' '시작 정리 뒤 남은 시험 계정·행·객체' 'LEFT|users=0 members=0 results=0 deletions=0 accounts_orphan=0 test_objects=0 mirror_diff=admin_flag:0:0,session:0:0' (($c0.Out | Where-Object { $_ -match '^LEFT\|' }) | Select-Object -First 1)

    # ---- SQL 시험
    "== SQL 시험(j2-checks.sql)"
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j2-checks.sql')
    Add-SqlResults $r

    # ---- 잠금 대기 초과
    "== 잠금 대기 초과(j2-hold.sql + j2-lock.sql)"
    $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j2-hold.sql') -Vars @{ SEC = $(if ($Target -eq 'cloud') { '30' } else { '8' }) } -AppName 'gtj2_hold'
    $held = $false
    $hsw = [Diagnostics.Stopwatch]::StartNew()
    while ($hsw.Elapsed.TotalSeconds -lt 20) {
        # 풀러를 거치는 클라우드는 application_name 이 전달되지 않을 수 있어 잠금 자체(72002 이름 공간의 두 int4 키, objsubid=2)를 본다
        if ((Q1 "select count(*) from pg_locks where locktype = 'advisory' and classid = 72002 and objsubid = 2 and granted") -eq '1') { $held = $true; break }
        Start-Sleep -Milliseconds 200
    }
    Add-Fact 'L00' '보유 연결이 요청 키 잠금을 쥐고 대기 중' 'true' ([string]$held).ToLower()
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j2-lock.sql')
    Add-SqlResults $r
    $h = Wait-Gt88Bg $bg
    Add-Fact 'L04' '보유 연결 정상 종료(종료 코드 0)' '0' ([string]$h.ExitCode)

    # ---- 게시 순서·미래 시행: 시각과 id 준비
    $run = (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss')
    $now = (Get-Date).ToUniversalTime()
    $F1 = [guid]::NewGuid().ToString(); $E3 = [guid]::NewGuid().ToString(); $F2 = [guid]::NewGuid().ToString(); $W2 = [guid]::NewGuid().ToString()
    $F1T = Iso $now.AddHours(2); $E3T = Iso $now.AddHours(3); $W2T = Iso $now.AddHours(4)
    $F2T = Iso $now.AddSeconds($(if ($Target -eq 'local') { 40 } else { 12 }))
    $wBase = "http://127.0.0.1:$WPort"
    $node = (Get-Command node -ErrorAction Stop).Source
    $ts = Join-Path $repo 'terms-site'
    function Node-Run { param([string[]]$A) $o = & $node @A 2>&1 | ForEach-Object { "$_" }; [pscustomobject]@{ Code = $LASTEXITCODE; Out = @($o) } }
    # 인자 오류처럼 stderr 로 끝나는 호출(PowerShell 5.1 은 Stop 에서 네이티브 stderr 를 예외로 바꾼다)
    function Node-RunErr { param([string[]]$A)
        $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try { $o = & $node @A 2>&1 | ForEach-Object { "$_" }; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $eap }
        [pscustomobject]@{ Code = $code; Out = @($o) } }
    function Start-W { param([string]$Root, [int]$Port, [string]$Base)
        $lo = Join-Path $work "w-$Port.log"
        $p = Start-Process -FilePath $node -ArgumentList @((Join-Path $ts 'server.mjs'), '--root', $Root, '--port', "$Port", '--base', $Base) `
             -PassThru -WindowStyle Hidden -RedirectStandardOutput $lo -RedirectStandardError "$lo.err"
        for ($i = 0; $i -lt 50; $i++) {
            try { $x = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/manifest.json" -TimeoutSec 2; if ($x.StatusCode -eq 200) { break } } catch { }
            Start-Sleep -Milliseconds 200
        }
        $p
    }
    function Copy-Src { param([string]$To)
        New-Item -ItemType Directory -Path $To | Out-Null
        Copy-Item -LiteralPath (Join-Path $ts 'manifest.json') -Destination $To
        Copy-Item -LiteralPath (Join-Path $ts 'content') -Destination $To -Recurse
    }
    function Get-Current { param([int]$Port, [string]$Kind)
        $x = Invoke-Gt8Http -Method GET -Url "http://127.0.0.1:$Port/terms/$Kind/current.json"
        if ($x.Status -eq 200) { [string]$x.Json.term_id } else { "HTTP:$($x.Status)" }
    }
    $seedService = $null
    if ($Target -eq 'local') {
        $seedService = [string]((Get-Content -Raw -Encoding UTF8 (Join-Path $ts 'manifest.json') | ConvertFrom-Json) | Where-Object { $_.kind -eq 'service' -and $_.confirmed } | Select-Object -First 1).id
        # 미래 시행 F2 를 확정 상태로 담은 배포본(시각 도달 때 자동 전환 확인용, 실제 시각 서버)
        Copy-Src (Join-Path $work 'src-f2')
        $e = Node-Run @((Join-Path $ts 'scripts\manifest-edit.mjs'), 'add', '--src', (Join-Path $work 'src-f2'), '--kind', 'service', '--version', "gtj2-$run-f2", '--effective-at', $F2T, '--id', $F2)
        $e2 = Node-Run @((Join-Path $ts 'scripts\manifest-edit.mjs'), 'confirm', '--src', (Join-Path $work 'src-f2'), '--id', $F2)
        $b = Node-Run @((Join-Path $ts 'scripts\build.mjs'), '--src', (Join-Path $work 'src-f2'), '--out', (Join-Path $work 'deploy-f2'), '--base', "http://127.0.0.1:$WPortSwitch")
        Add-Fact 'WS01' '미래 시행 F2(확정) 배포본 생성' 'BUILD_OK|entries=4' (($b.Out | Where-Object { $_ -match '^BUILD' }) -join ';')
        $wProcs += Start-W (Join-Path $work 'deploy-f2') $WPortSwitch $wBase
        Add-Fact 'WS02' 'F2 시각 전 W current.json(service)은 옛 확정본' $seedService (Get-Current $WPortSwitch 'service')
    }

    "== 게시 순서 DB 쪽(j2-terms.sql, 롤백)"
    $whost = "127.0.0.1:$WPort"   # 시드 행과 같은 document_url 기준
    $tr = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j2-terms.sql') -Vars @{ WHOST = $whost; RUN = $run; F1 = $F1; F1T = $F1T; E3 = $E3; E3T = $E3T; F2 = $F2; F2T = $F2T }
    Add-SqlResults $tr
    $snap = @{}
    foreach ($l in $tr.Out) { if ($l -match '^SNAP\|([a-z_]+)\|(.*)$') { $snap[$Matches[1]] = $Matches[2] } }
    $dbcur = @{}
    foreach ($l in $tr.Out) { if ($l -match '^DBCUR\|([a-z]+)\|(.*)$') { $dbcur[$Matches[1]] = $Matches[2] } }
    $baseCount = (JArr $snap['base']).Count
    $baseSvc = '-'
    foreach ($x in (JArr $snap['base'])) { if ($x.kind -eq 'service' -and [datetime]::Parse($x.effective_at).ToUniversalTime() -le (Get-Date).ToUniversalTime()) { $baseSvc = [string]$x.id } }
    Add-Fact 'TD01' '스냅숏 5개(base·a_fail·a_pub·a_bad·b_pub) 수집' 'a_bad,a_fail,a_pub,b_pub,base' ((($snap.Keys | Sort-Object) -join ','))
    Add-Fact 'TD02' '실패 주입 뒤 DB 행 수는 실패 전과 같음(DB 옛 버전 유지)' "$baseCount" ([string](JArr $snap['a_fail']).Count)
    Add-Fact 'TD03' '재시도 성공 뒤 DB 행 수 +1' "$($baseCount + 1)" ([string](JArr $snap['a_pub']).Count)
    Add-Fact 'TD04' 'F2 시각 전 DB 판정(service 현행)은 옛 버전' $baseSvc $dbcur['before']
    Add-Fact 'TD05' 'F2 시각 뒤 DB 판정(service 현행)은 F2(자동 전환)' $F2 $dbcur['after']
    Add-Fact 'TD06' '거래 롤백 뒤 시험 버전(gtj2-) 02 행 수' '0' (Q1 "select count(*) from app.terms where version like 'gtj2-%';")
    if ($Target -eq 'local') {
        Add-Fact 'TD07' '로컬 base 스냅숏은 시드 3종(W manifest 확정 항목 수와 같음)' '3' "$baseCount"
    } else {
        Add-Fact 'TD07' '클라우드 base 스냅숏은 0행(02 행을 남기지 않음)' '0' "$baseCount"
    }

    if ($Target -eq 'local') {
        "== W 시험(로컬)"
        foreach ($k in $snap.Keys) { [IO.File]::WriteAllText((Join-Path $work "$k.json"), $snap[$k], (New-Object Text.UTF8Encoding $false)) }
        Add-Fact 'WS03' 'F2 시각 뒤 W current.json(service)은 F2(재배포 없이 자동 전환)' $F2 (Get-Current $WPortSwitch 'service')
        $v = Node-Run @((Join-Path $ts 'scripts\verify.mjs'), '--url', "http://127.0.0.1:$WPortSwitch", '--db-rows', (Join-Path $work 'b_pub.json'), '--base', $wBase)
        Add-Fact 'WS04' 'F2 시각 뒤 실행 중 W 와 DB(b_pub) 대조(현행·meta·헤더)' '0' "$($v.Code)" (($v.Out | Where-Object { $_ -match 'FAIL' }) -join ' ')
        $v = Node-Run @((Join-Path $ts 'scripts\verify.mjs'), '--deployed', (Join-Path $work 'deploy-f2'), '--db-rows', (Join-Path $work 'b_pub.json'), '--base', $wBase, '--now', (Iso ([datetime]::Parse($F2T).ToUniversalTime().AddSeconds(-5))))
        Add-Fact 'WS05' 'F2 시각 5초 전 기준 배포본·DB 대조(둘 다 옛 버전)' '0' "$($v.Code)"
        foreach ($p in $wProcs) { try { Stop-Process -Id $p.Id -Force } catch { } }; $wProcs = @()

        $u = Node-Run @('--test', (Join-Path $ts 'test\select.test.mjs'), (Join-Path $ts 'test\publish-input.test.mjs'))
        Add-Fact 'WU01' 'W 선택 함수·게시 판정 단위 시험(node --test, 두 파일)' '0' "$($u.Code)" (($u.Out | Where-Object { $_ -match '^ℹ (pass|fail) ' }) -join ' ')

        # 개발용 W(저장소 manifest) 배포본과 시드 DB 대조, 응답 형식
        $b = Node-Run @((Join-Path $ts 'scripts\build.mjs'), '--src', $ts, '--out', (Join-Path $work 'deploy-base'), '--base', $wBase)
        Add-Fact 'WB01' '저장소 원본으로 배포본 생성' 'BUILD_OK|entries=3' (($b.Out | Where-Object { $_ -match '^BUILD' }) -join ';')
        $wProcs += Start-W (Join-Path $work 'deploy-base') $WPort $wBase
        $v = Node-Run @((Join-Path $ts 'scripts\verify.mjs'), '--url', $wBase, '--db-rows', (Join-Path $work 'base.json'))
        Add-Fact 'WB02' '실행 중 W(시드 원본)와 DB 시드 행 대조: 종류별 현행·HTML meta·헤더·DB 행 일치' '0' "$($v.Code)" (($v.Out | Where-Object { $_ -match 'FAIL' }) -join ' ')
        Add-Fact 'WB03' '대조 OK 줄 수(meta 3 + DB 행 3 + 현행 3 + current.json 3)' '12' ([string]@($v.Out | Where-Object { $_ -match '^VERIFY\|OK\|' }).Count)
        $c = Invoke-WebRequest -UseBasicParsing -Uri "$wBase/terms/service/current.json"
        Add-Fact 'WB04' 'current.json Content-Type·Cache-Control' 'application/json|no-store' "$($c.Headers['Content-Type'])|$($c.Headers['Cache-Control'])"
        $j = $c.Content | ConvertFrom-Json
        Add-Fact 'WB05' 'current.json 키(07 W: kind,version,effective_at,term_id,document_url)' 'kind,version,effective_at,term_id,document_url' (($j.PSObject.Properties.Name) -join ',')
        Add-Fact 'WB06' 'document_url 은 같은 사이트의 /terms/{kind}/{term_id}.html' "$wBase/terms/service/$($j.term_id).html" ([string]$j.document_url)
        $hh = Invoke-WebRequest -UseBasicParsing -Uri ([string]$j.document_url)
        Add-Fact 'WB07' '원문 HTML Content-Type·Cache-Control' 'text/html; charset=utf-8|public, max-age=31536000, immutable' "$($hh.Headers['Content-Type'])|$($hh.Headers['Cache-Control'])"
        $metaOk = ([regex]::Matches($hh.Content, '<meta name="(kind|version|effective_at|term_id)" content="([^"]*)"') | ForEach-Object { "$($_.Groups[1].Value)=$($_.Groups[2].Value)" }) -join ','
        Add-Fact 'WB08' 'HTML meta 네 값 = current.json 네 값' "kind=$($j.kind),version=$($j.version),effective_at=$($j.effective_at),term_id=$($j.term_id)" $metaOk
        Add-Http 'WB09' '알 수 없는 종류의 current.json' '404 unknown_kind' (Invoke-Gt8Http -Method GET -Url "$wBase/terms/marketing/current.json")
        Add-Http 'WB10' 'POST 거절' '405 method_not_allowed' (Invoke-Gt8Http -Method POST -Url "$wBase/terms/service/current.json" -Body @{})
        Add-Http 'WB11' '없는 원문' '404 not_found' (Invoke-Gt8Http -Method GET -Url "$wBase/terms/service/$([guid]::NewGuid()).html")
        foreach ($p in $wProcs) { try { Stop-Process -Id $p.Id -Force } catch { } }; $wProcs = @()
        # 현행이 없는 종류: 확정 항목이 없는 배포본
        Copy-Src (Join-Path $work 'src-none')
        [IO.File]::WriteAllText((Join-Path $work 'src-none\manifest.json'), ((Get-Content -Raw -Encoding UTF8 (Join-Path $work 'src-none\manifest.json')) -replace '"confirmed": true', '"confirmed": false'), (New-Object Text.UTF8Encoding $false))
        $b = Node-Run @((Join-Path $ts 'scripts\build.mjs'), '--src', (Join-Path $work 'src-none'), '--out', (Join-Path $work 'deploy-none'))
        $wProcs += Start-W (Join-Path $work 'deploy-none') $WPortSwitch $wBase
        Add-Http 'WB12' '확정 항목이 없는 종류의 current.json(앱은 동의를 막는다)' '404 no_current_terms' (Invoke-Gt8Http -Method GET -Url "http://127.0.0.1:$WPortSwitch/terms/service/current.json")
        foreach ($p in $wProcs) { try { Stop-Process -Id $p.Id -Force } catch { } }; $wProcs = @()

        # 게시 순서 A(W 먼저)와 실패 처리. DB 쪽 행은 j2-terms.sql 의 스냅숏(같은 id·t·주소)
        $src = Join-Path $work 'src-flow'; Copy-Src $src
        $me = Join-Path $ts 'scripts\manifest-edit.mjs'; $bu = Join-Path $ts 'scripts\build.mjs'; $vf = Join-Path $ts 'scripts\verify.mjs'; $pi = Join-Path $ts 'scripts\publish-input.mjs'
        $sw = $wBase   # j2-terms.sql 의 document_url 기준(WHOST)과 시드 기준이 같다
        # publish_terms 를 부를 DB 접속 설정(시행 여유 예외의 DB 쪽 판정 근거, 호스팅 결정 4.3 (나)).
        # 로컬은 이 작업 공간 스택의 supabase status DB_URL(루프백)에서 비밀번호를 뺀 값, 비로컬 사례는 가짜 호스트를 쓴다.
        $du = [Uri]((((& cmd.exe /d /c '.\node_modules\.bin\supabase.cmd status -o json 2>nul') | Out-String) | ConvertFrom-Json).DB_URL)
        $dbLocal = "postgresql://$($du.UserInfo.Split(':')[0])@$($du.Host):$($du.Port)$($du.AbsolutePath)"
        $dbRemote = 'postgresql://postgres@db.example.invalid:5432/postgres'
        Add-Fact 'WF00' '로컬 DB 접속 설정의 호스트·포트(실행기가 쓰는 스택과 같은 포트)' "127.0.0.1:$($T.PgPort)" "$($du.Host):$($du.Port)"
        [void](Node-Run @($bu, '--src', $ts, '--out', (Join-Path $work 'd0'), '--base', $sw))
        $a1 = Node-Run @($me, 'add', '--src', $src, '--kind', 'service', '--version', "gtj2-$run-f1", '--effective-at', $F1T, '--id', $F1)
        $a2 = Node-Run @($me, 'add', '--src', $src, '--kind', 'privacy', '--version', "gtj2-$run-w2", '--effective-at', $W2T, '--id', $W2)
        $a3 = Node-Run @($me, 'add', '--src', $src, '--kind', 'privacy', '--version', "gtj2-$run-e3", '--effective-at', $E3T, '--id', $E3)
        $b = Node-Run @($bu, '--src', $src, '--out', (Join-Path $work 'd1'), '--prev', (Join-Path $work 'd0'), '--base', $sw)
        Add-Fact 'WF01' '(1) 원문·confirmed:false 항목 3개 추가 후 W 배포(직전 배포본 대조 통과)' 'BUILD_OK|entries=6' (($b.Out | Where-Object { $_ -match '^BUILD' }) -join ';')
        $after = Iso ([datetime]::Parse($F1T).ToUniversalTime().AddMinutes(1))
        $v = Node-Run @($vf, '--deployed', (Join-Path $work 'd1'), '--db-rows', (Join-Path $work 'a_fail.json'), '--base', $sw)
        Add-Fact 'WF02' '(3) DB 행 생성 실패 뒤 W·DB 대조(지금)' '0' "$($v.Code)" (($v.Out | Where-Object { $_ -match 'FAIL' }) -join ' ')
        $v = Node-Run @($vf, '--deployed', (Join-Path $work 'd1'), '--db-rows', (Join-Path $work 'a_fail.json'), '--base', $sw, '--now', $after)
        Add-Fact 'WF03' 'DB 행 생성 실패 상태로 t 가 지나도 W·DB 모두 옛 버전(자동 차단)' "0|current|service|$seedService" "$($v.Code)|$((($v.Out | Where-Object { $_ -match '\|current\|service\|' }) -replace '^VERIFY\|OK\|', ''))"
        $p = Node-Run @($pi, '--src', $src, '--id', $F1, '--base', $sw, '--db-url', $dbLocal, '--db-rows', (Join-Path $work 'a_fail.json'))
        $prev1 = ((($p.Out | Where-Object { $_ -match '^PREVIEW\|' }) -split '\|')[1]) | ConvertFrom-Json
        $row1 = (JArr $snap['a_pub']) | Where-Object { $_.id -eq $F1 }
        Add-Fact 'WF04' '(3) manifest 로 만든 publish_terms 입력 미리보기 = DB 에 생긴 행(id·kind·version·document_url·effective_at)' 'same' $(if ($row1 -and $prev1.id -eq $row1.id -and $prev1.kind -eq $row1.kind -and $prev1.version -eq $row1.version -and $prev1.document_url -eq $row1.document_url -and ([datetime]::Parse($prev1.effective_at) -eq [datetime]::Parse($row1.effective_at))) { 'same' } else { 'diff' })
        Add-Fact 'WF05' '시행 여유 판정(F1 은 t = 지금+2시간 ≥ 여유 60분, 예외 불필요)' 'exception=none' ((($p.Out | Where-Object { $_ -match '^PREVIEW\|' }) -split '\|')[2])
        $v = Node-Run @($vf, '--deployed', (Join-Path $work 'd1'), '--db-rows', (Join-Path $work 'a_pub.json'), '--base', $sw)
        Add-Fact 'WF06' '(4) 최종 대조(지금): DB 행 있는 미확정 F1 은 확정 대기, 현행 일치' "0|PENDING" "$($v.Code)|$(if ($v.Out -match "PENDING\|db-row-unconfirmed\|$F1") { 'PENDING' } else { '-' })"
        $v = Node-Run @($vf, '--deployed', (Join-Path $work 'd1'), '--db-rows', (Join-Path $work 'a_pub.json'), '--base', $sw, '--now', $after)
        Add-Fact 'WF07' '(5) 확정 배포가 t 까지 실패한 상태: t 뒤 W 옛 버전·DB 새 버전 불일치를 대조가 잡음' "1|current|service|w=$seedService|db=$F1" "$($v.Code)|$((($v.Out | Where-Object { $_ -match '\|current\|service\|' }) -replace '^VERIFY\|FAIL\|', ''))"
        [void](Node-Run @($me, 'confirm', '--src', $src, '--id', $F1))
        $b = Node-Run @($bu, '--src', $src, '--out', (Join-Path $work 'd2'), '--prev', (Join-Path $work 'd1'), '--db-rows', (Join-Path $work 'a_pub.json'), '--base', $sw)
        Add-Fact 'WF08' '(5) 확정 재시도(t 이후에도 허용): DB 행과 일치하는 미확정 → confirmed:true 배포' 'BUILD_OK|entries=6' (($b.Out | Where-Object { $_ -match '^BUILD' }) -join ';')
        $v = Node-Run @($vf, '--deployed', (Join-Path $work 'd2'), '--db-rows', (Join-Path $work 'a_pub.json'), '--base', $sw, '--now', $after)
        Add-Fact 'WF09' '확정 재시도 뒤 t 이후 W·DB 현행 일치(F1)' "0|current|service|$F1" "$($v.Code)|$((($v.Out | Where-Object { $_ -match '\|current\|service\|' }) -replace '^VERIFY\|OK\|', ''))"
        [void](Node-Run @($me, 'withdraw', '--src', $src, '--id', $W2))
        $b = Node-Run @($bu, '--src', $src, '--out', (Join-Path $work 'd3'), '--prev', (Join-Path $work 'd2'), '--db-rows', (Join-Path $work 'a_pub.json'), '--base', $sw)
        Add-Fact 'WF10' 'DB 행 없는 미확정 W2 철회(withdrawn_at 추가, 파일 보존)' 'BUILD_OK|entries=6' (($b.Out | Where-Object { $_ -match '^BUILD' }) -join ';')
        Add-Fact 'WF11' '철회 W2 의 원문은 배포본에 남음' 'True' ([string](Test-Path (Join-Path $work "d3\terms\privacy\$W2.html")))
        # 거절 사례(복사본에서)
        function Try-Build { param([string]$Id, [string]$What, [scriptblock]$Mutate, [string]$Prev, [string]$Rows, [string]$Expect)
            $s2 = Join-Path $work ("neg-" + $Id); Copy-Item -LiteralPath $src -Destination $s2 -Recurse
            & $Mutate $s2
            $args2 = @($bu, '--src', $s2, '--out', (Join-Path $work ("negout-" + $Id)), '--prev', (Join-Path $work $Prev), '--base', $sw)
            if ($Rows) { $args2 += @('--db-rows', (Join-Path $work $Rows)) }
            $x = Node-Run $args2
            Add-Fact $Id $What "1|$Expect" "$($x.Code)|$(if (($x.Out -join ' ') -match [regex]::Escape($Expect)) { $Expect } else { ($x.Out -join ' ') })"
        }
        Try-Build 'WF12' 'DB 행이 있는 미확정(E3, DB 값 오기) 철회 거절' { param($s) & $node $me withdraw --src $s --id $E3 | Out-Null } 'd3' 'a_bad.json' 'DB 행이 있는 미확정 항목은 철회 금지'
        Try-Build 'WF13' 'DB 값이 다른 미확정 E3 확정 거절' { param($s) & $node $me confirm --src $s --id $E3 | Out-Null } 'd3' 'a_bad.json' 'DB 행과 일치하지 않는 항목은 확정 금지'
        Try-Build 'WF14' '확정 항목(F1)의 필드 변경 거절' { param($s) $f = Join-Path $s 'manifest.json'; $m = Get-Content -Raw -Encoding UTF8 $f | ConvertFrom-Json; ($m | Where-Object { $_.id -eq $F1 }).version = 'changed'; [IO.File]::WriteAllText($f, ($m | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false)) } 'd3' 'a_pub.json' '원문·필드 변경 금지'
        Try-Build 'WF15' '항목 삭제 거절' { param($s) $f = Join-Path $s 'manifest.json'; $m = @((JArr (Get-Content -Raw -Encoding UTF8 $f)) | Where-Object { $_.id -ne $W2 }); [IO.File]::WriteAllText($f, (ConvertTo-Json -InputObject $m -Depth 5), (New-Object Text.UTF8Encoding $false)) } 'd3' 'a_pub.json' '삭제 금지'
        Try-Build 'WF16' '새 항목을 바로 confirmed:true 로 추가 거절' { param($s) $id = [guid]::NewGuid().ToString(); & $node $me add --src $s --kind center_share --version "gtj2-neg" --effective-at $W2T --id $id | Out-Null; & $node $me confirm --src $s --id $id | Out-Null } 'd3' 'a_pub.json' '새 항목은 confirmed: false 로만 추가'
        Try-Build 'WF17' '확정 항목 원문(HTML) 수정 거절' { param($s) $f = Join-Path $s "content\service\$F1.html"; [IO.File]::WriteAllText($f, ((Get-Content -Raw -Encoding UTF8 $f) + '<!-- x -->'), (New-Object Text.UTF8Encoding $false)) } 'd3' 'a_pub.json' '원문·필드 변경 금지'
        Try-Build 'WF18' 'HTML meta 와 manifest 불일치 거절' { param($s) $f = Join-Path $s "content\privacy\$E3.html"; [IO.File]::WriteAllText($f, ((Get-Content -Raw -Encoding UTF8 $f) -replace "content=`"gtj2-$run-e3`"", 'content="other"'), (New-Object Text.UTF8Encoding $false)) } 'd3' 'a_pub.json' "HTML meta 불일치: $E3"
        Try-Build 'WF19' '철회에 DB 행 확인 입력이 없으면 거절' { param($s) & $node $me withdraw --src $s --id $E3 | Out-Null } 'd3' '' '철회는 DB 행 부재 확인이 필요함'
        $v = Node-Run @($vf, '--deployed', (Join-Path $work 'd3'), '--db-rows', (Join-Path $work 'a_bad.json'), '--base', $sw)
        Add-Fact 'WF20' 'DB 값 오기(E3) 상태의 대조는 불일치(확정하지 않고 정정 항목으로)' "1|db-row-mismatch|$E3" "$($v.Code)|$((($v.Out | Where-Object { $_ -match 'db-row-mismatch' }) -replace '^VERIFY\|FAIL\|', ''))"
        # 시행 여유 규칙의 예외 판정
        $s4 = Join-Path $work 'src-early'; Copy-Item -LiteralPath $src -Destination $s4 -Recurse
        $early = [guid]::NewGuid().ToString()
        [void](Node-Run @($me, 'add', '--src', $s4, '--kind', 'center_share', '--version', "gtj2-$run-early", '--effective-at', (Iso $now.AddMinutes(5)), '--id', $early))
        $p = Node-Run @($pi, '--src', $s4, '--id', $early, '--base', 'https://w.example.org', '--db-url', $dbRemote, '--db-rows', (Join-Path $work 'base.json'))
        Add-Fact 'WF21' '운영 후보 대상(비로컬 W 호스트·비로컬 DB 호스트)에서 여유 미달 게시 거절' '1|PUBLISH_REFUSED|target=w:remote,db:remote' "$($p.Code)|$((($p.Out | Where-Object { $_ -match '^PUBLISH_REFUSED' }) -split '\|')[0])|$((($p.Out | Where-Object { $_ -match '^PUBLISH_REFUSED' }) -split '\|')[-1])"
        $p = Node-Run @($pi, '--src', $s4, '--id', $early, '--base', $sw, '--db-url', $dbLocal, '--db-rows', (Join-Path $work 'base.json'))
        Add-Fact 'WF22' '로컬 대상(127.0.0.1 W + 로컬 스택 DB 접속 설정)은 즉시 시행 예외' '0|exception=local|target=w:local,db:local' "$($p.Code)|$((($p.Out | Where-Object { $_ -match '^PREVIEW\|' }) -split '\|')[2])|$((($p.Out | Where-Object { $_ -match '^PREVIEW\|' }) -split '\|')[3])"
        $p = Node-Run @($pi, '--src', $s4, '--id', $early, '--base', $sw, '--db-url', $dbRemote, '--db-rows', (Join-Path $work 'base.json'))
        Add-Fact 'WF24' '로컬 W + 비로컬 DB 접속 설정은 예외 아님(여유 미달 거절)' '1|PUBLISH_REFUSED|target=w:local,db:remote' "$($p.Code)|$((($p.Out | Where-Object { $_ -match '^PUBLISH_REFUSED' }) -split '\|')[0])|$((($p.Out | Where-Object { $_ -match '^PUBLISH_REFUSED' }) -split '\|')[-1])"
        $p = Node-Run @($pi, '--src', $s4, '--id', $early, '--base', 'https://w.example.org', '--db-url', $dbLocal, '--db-rows', (Join-Path $work 'base.json'))
        Add-Fact 'WF25' '비로컬 W + 로컬 DB 접속 설정은 예외 아님(여유 미달 거절)' '1|PUBLISH_REFUSED|target=w:remote,db:local' "$($p.Code)|$((($p.Out | Where-Object { $_ -match '^PUBLISH_REFUSED' }) -split '\|')[0])|$((($p.Out | Where-Object { $_ -match '^PUBLISH_REFUSED' }) -split '\|')[-1])"
        $p = Node-RunErr @($pi, '--src', $s4, '--id', $early, '--base', $sw, '--db-target', 'local', '--db-rows', (Join-Path $work 'base.json'))
        Add-Fact 'WF26' '사람이 붙이는 환경 표시(--db-target local)만으로는 판정하지 않음(인자 오류)' '2|--db-target 는 받지 않음' "$($p.Code)|$(if (($p.Out -join ' ') -match '--db-target 는 받지 않음') { '--db-target 는 받지 않음' } else { ($p.Out -join ' ') })"
        $s5 = Join-Path $work 'src-first'; New-Item -ItemType Directory -Path $s5 | Out-Null; [IO.File]::WriteAllText((Join-Path $s5 'manifest.json'), '[]', (New-Object Text.UTF8Encoding $false))
        $first = [guid]::NewGuid().ToString()
        [void](Node-Run @($me, 'add', '--src', $s5, '--kind', 'service', '--version', 'v1', '--effective-at', (Iso $now), '--id', $first))
        [IO.File]::WriteAllText((Join-Path $work 'empty.json'), '[]', (New-Object Text.UTF8Encoding $false))
        $p = Node-Run @($pi, '--src', $s5, '--id', $first, '--base', 'https://w.example.org', '--db-url', $dbRemote, '--db-rows', (Join-Path $work 'empty.json'))
        Add-Fact 'WF23' '최초 게시(manifest·DB 모두 해당 종류 0건)는 즉시 시행 예외' '0|exception=first' "$($p.Code)|$((($p.Out | Where-Object { $_ -match '^PREVIEW\|' }) -split '\|')[2])"
    }

    # ---- Data API(실제 JWT)
    "== Data API"
    $xh = $pub + @{ 'Accept-Profile' = 'api' }
    $x = Invoke-Gt8Http -Method GET -Url "$api/rest/v1/app_versions?select=platform,minimum_build,latest_build,store_url&platform=eq.ios" -Headers $xh
    $x1Expect = if ($Target -eq 'local') { '200|[{"platform":"ios","minimum_build":10,"latest_build":12,"store_url":"https://example.invalid/store/ios"}]' } else { '200|[]' }
    Add-Fact 'R01' 'X1 GET app_versions 네 열(로컬 시드 1행, 클라우드는 행 없음 → 앱은 일시 오류로 재조회)' $x1Expect "$($x.Status)|$(($x.Raw -replace '\s', ''))"
    Add-Http 'R02' 'X1 공개 외 열(created_at)' '401 42501' (Invoke-Gt8Http -Method GET -Url "$api/rest/v1/app_versions?select=created_at" -Headers $xh)
    Add-Http 'R03' 'X1 직접 쓰기(POST)' '401 42501' (Invoke-Gt8Http -Method POST -Url "$api/rest/v1/app_versions" -Headers ($pub + @{ 'Content-Profile' = 'api' }) -Body @{ platform = 'ios'; minimum_build = 0; latest_build = 0; store_url = 'x' })
    $x = Invoke-Gt8Http -Method GET -Url "$api/rest/v1/app_versions?select=platform" -Headers ($pub + @{ 'Accept-Profile' = 'public' })
    Add-Fact 'R04' "노출 스키마 힌트(api 외 프로필 요청)" "406|PGRST106|Only the following schemas are exposed: $Exposed" "$($x.Status)|$($x.Json.code)|$($x.Json.hint)"
    Add-Fact 'R05' '01 is_registered 미가입 번호(anon)' 'OK:{"registered":false}' (Env-Of (Rpc 'is_registered' @{ phone = '821000002999' }))
    Add-Fact 'R06' '01 is_registered 형식 오류(anon)' 'ERR:INVALID_INPUT:false' (Env-Of (Rpc 'is_registered' @{ phone = '01012' }))
    Add-Http 'R07' '02 signup_status 토큰 없음(anon)' '401 42501' (Rpc 'signup_status' @{})
    Add-Http 'R08' '04 RPC 인자 누락(request_id 없음): 함수 진입 전 거절' '404 PGRST202' (Rpc 'update_profile' @{ name = 'x'; birth_date = '2000-01-01'; gender = 'male' } $null)

    $users = @{}
    foreach ($k in 'A', 'B', 'C', 'D') {
        $ph = (Get-Variable "Phone$k").Value
        $pw = New-Gt8Password
        $body = @{ phone = $ph; password = $pw; phone_confirm = $true }
        if ($k -eq 'C') { $body.app_metadata = @{ gym_admin = $true } }
        $x = Invoke-Adm -Method POST -Url "$api/auth/v1/admin/users" -Headers $adm -Body $body
        Add-Http "R1$k" "관리 API 시험 계정 $k 생성" '200' $x
        $users[$k] = [pscustomobject]@{ U = (Uuid ([string]$x.Json.id)); Phone = $ph; Pw = $pw; Token = $null; N = $null }
    }
    foreach ($k in 'A', 'B') {
        [void](Invoke-Sql 'j2-seed-member.sql' @{ U = $users[$k].U; PHONE = $users[$k].Phone; NAME = "gtj2$k" } 'SEED_DONE')
        $users[$k].N = Uuid (Q1 "select id from app.members where auth_user_id = '$($users[$k].U)';")
    }
    foreach ($k in 'A', 'B', 'C', 'D') {
        $x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $users[$k].Phone; password = $users[$k].Pw }
        Add-Http "R2$k" "계정 $k 비밀번호 로그인" '200' $x
        $users[$k].Token = [string]$x.Json.access_token
    }
    $tA = $users['A'].Token; $tB = $users['B'].Token; $tC = $users['C'].Token; $tD = $users['D'].Token
    Add-Fact 'R30' '02 회원 A' 'OK:{"registered":true}' (Env-Of (Rpc 'signup_status' @{} $tA))
    Add-Fact 'R31' '02 미완료 D' 'OK:{"registered":false}' (Env-Of (Rpc 'signup_status' @{} $tD))
    Add-Fact 'R32' '02 관리 표시 계정 C(관리자 전용 거절)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'signup_status' @{} $tC))
    Add-Fact 'R33' '01 is_registered 회원 A 번호(010 형식 입력)' 'OK:{"registered":true}' (Env-Of (Rpc 'is_registered' @{ phone = ('010' + $PhoneA.Substring(4)) }))
    $RA1 = [guid]::NewGuid().ToString()
    $inA = @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female'; request_id = $RA1 }
    $NA = $users['A'].N
    Add-Fact 'R34' '04 회원 A update_profile(R1)' "OK:{`"member_id`":`"$NA`"}" (Env-Of (Rpc 'update_profile' $inA $tA))
    $upd1 = Q1 "select updated_at::text from app.members where id = '$NA';"
    Add-Fact 'R35' '04 같은 R1 재호출(응답 유실 뒤 재전송)은 저장 결과' "OK:{`"member_id`":`"$NA`"}" (Env-Of (Rpc 'update_profile' $inA $tA))
    Add-Fact 'R36' '재호출 뒤 효과 한 번(01 updated_at 불변·25 한 행·01 값)' "true|1|하늘|2000-05-06|female" "$(([string]((Q1 "select updated_at::text from app.members where id = '$NA';") -eq $upd1)).ToLower())|$(Q1 "select count(*) from app.command_results where request_id = '$RA1';")|$(Q1 "select name || '|' || birth_date || '|' || gender from app.members where id = '$NA';")"
    Add-Fact 'R37' '04 같은 R1·다른 입력' 'ERR:REQUEST_CONFLICT:false' (Env-Of (Rpc 'update_profile' @{ name = '하늘'; birth_date = '2000-05-07'; gender = 'female'; request_id = $RA1 } $tA))
    $x8 = @{ operation = 'update_profile'; request_id = $RA1; center_id = $null; input = @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female' } }
    Add-Fact 'R38' 'X8 회원 A(응답 유실 뒤 최종 결과)' "OK:{`"state`":`"DONE`",`"result`":{`"member_id`":`"$NA`"}}" (Env-Of (Rpc 'get_command_result' $x8 $tA))
    Add-Fact 'R39' 'X8 다른 입력' 'ERR:REQUEST_CONFLICT:false' (Env-Of (Rpc 'get_command_result' @{ operation = 'update_profile'; request_id = $RA1; center_id = $null; input = @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'male' } } $tA))
    Add-Fact 'R40' 'X8 미기록 R(UNKNOWN)' 'OK:{"state":"UNKNOWN"}' (Env-Of (Rpc 'get_command_result' @{ operation = 'update_profile'; request_id = [guid]::NewGuid().ToString(); center_id = $null; input = @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female' } } $tA))
    Add-Fact 'R41' 'X8 다른 회원 B 가 A 의 R1 조회(타인 결과 비노출)' 'OK:{"state":"UNKNOWN"}' (Env-Of (Rpc 'get_command_result' $x8 $tB))
    Add-Fact 'R42' 'X8 미완료 D' 'ERR:SIGNUP_INCOMPLETE:false' (Env-Of (Rpc 'get_command_result' $x8 $tD))
    Add-Fact 'R43' 'X8 관리자 전용 C' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'get_command_result' $x8 $tC))
    Add-Fact 'R44' '04 미완료 D' 'ERR:SIGNUP_INCOMPLETE:false' (Env-Of (Rpc 'update_profile' @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $tD))
    Add-Fact 'R45' '04 관리자 전용 C' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'update_profile' @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $tC))
    Add-Fact 'R46' '거절된 D·C 호출과 다른 회원 B 조회 뒤 25 행(A 의 R1 한 행만)' '1' (Q1 "select count(*) from app.command_results r where r.actor_id in ('$NA', '$($users['B'].N)');")
    Add-Http 'R47' '04 날짜 형식 오류(함수 진입 전, 어댑터가 INVALID_INPUT 으로 변환)' '400 22008' (Rpc 'update_profile' @{ name = '하늘'; birth_date = '2000-13-40'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $tA)
    Add-Fact 'R48' '04 공백 이름' 'ERR:INVALID_INPUT:false' (Env-Of (Rpc 'update_profile' @{ name = ' '; birth_date = '2000-05-06'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $tA))
    $x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers ($pub + @{ Authorization = "Bearer $tA" })
    Add-Http 'R49' '회원 A 로그아웃(local)' '204' $x
    Add-Fact 'R50' '로그아웃 뒤 A 세션 미러 행' '0' (Q1 "select count(*) from private.auth_session_mirror where user_id = '$($users['A'].U)';")
    Add-Fact 'R51' '로그아웃 뒤 옛 JWT 의 02(서명 유효, 세션 소멸)' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'signup_status' @{} $tA))
    Add-Fact 'R52' '로그아웃 뒤 옛 JWT 의 X8' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'get_command_result' $x8 $tA))
    Add-Fact 'R53' '로그아웃 뒤 옛 JWT 의 04' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'update_profile' $inA $tA))
    Add-Fact 'R54' '다른 계정 B 의 세션은 유지' 'OK:{"registered":true}' (Env-Of (Rpc 'signup_status' @{} $tB))
} finally {
    foreach ($p in $wProcs) { try { Stop-Process -Id $p.Id -Force } catch { } }
    if (-not $Keep) {
        try {
            $c1 = Invoke-Sql 'j2-cleanup.sql' $cleanVars 'LEFT\|'
            Add-Fact 'Z01' '끝 정리 뒤 남은 시험 계정·01·25·27·시험 객체' 'LEFT|users=0 members=0 results=0 deletions=0 accounts_orphan=0 test_objects=0 mirror_diff=admin_flag:0:0,session:0:0' (($c1.Out | Where-Object { $_ -match '^LEFT\|' }) | Select-Object -First 1)
        } catch { Add-Fact 'Z01' '끝 정리' 'ok' "실패: $($_.Exception.Message)" }
        if ($Target -eq 'cloud') {
            Add-Fact 'Z02' '클라우드 02·28 행 수(남기지 않음)' '0|0' "$(Q1 'select count(*) from app.terms;')|$(Q1 'select count(*) from api.app_versions;')"
        }
    }
    foreach ($v in 'true', 'false') {
        $rs = @($roles | Where-Object { $prev[$_] -eq $v })
        if ($rs) { Set-SetOption $rs $v }
    }
    Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
$after = Get-MemberState
Add-Fact 'G02' 'SET 창을 닫은 뒤 postgres→gym_* 16개 구성원(G01 과 같아야 함)' 'idle' $(if (Same-Set $after $memberIdle) { 'idle' } else { $after })
"== 요약"
Write-Gt8Results $sqlChecks | Select-Object -Last 1
Write-Gt8HttpResults $checks | Select-Object -Last 1
Exit-Gt8Results $sqlChecks $checks
