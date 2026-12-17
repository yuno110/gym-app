# 8단계 여정 작업 3(가입) 실행기(로컬·개발 클라우드)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-3\run.ps1 -Target local
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-3\run.ps1 -Target cloud -EnvFile .env.cloud
# 순서: G01 구성원 옵션(16개 역할, 평소 INHERIT·SET FALSE) → 시험 도구 SET 창 열기 → 정리 → SQL 시험(j3-checks.sql: C·P·G·GM)
#       → 잠금 대기 초과(j3-hold·j3-lock) → 별도 연결 동시 실행(K: 시험 계정 커밋) → Data API(실제 OTP·JWT 가입 흐름) → 정리
#       → SET 창 닫기 → G02
# 클라우드: 02 행을 만들지 않는다(오케스트레이터 결정 2026-12-17 4(나), 작업 2 결정 5). SQL 은 거래 안에서만 시험 약관을 게시하고 롤백,
#   실제 JWT 가입 흐름은 TERMS_CHANGED 까지(그 앞 세션·재인증·관리자 판정 포함). 두 회원 유효 세션·03 유실 뒤 02 는 로컬만.
#   K 절 중 커밋된 약관이 필요한 동시 가입·가입 선착 번호 변경은 로컬만.
# 출력: PASS/FAIL 판정 줄. 키·토큰·암호·번호·OTP 값과 사용자 ID 는 출력하지 않는다.
# 종료 코드: 기대와 다른 판정이 있으면 1(lib.ps1 Exit-Gt8Results).
# 로컬 시험 OTP 번호(config.jsonc test_otp 의 …0002·…0003·…0004)는 실행마다 한 번씩 발송하므로 60초 안에 다시 돌리지 않는다.
# 작업 4(2026-12-17) 최소 수정: G01·G02 의 구성원 상태를 이 실행기의 16개 역할로 한정했다(작업 4 의 새 역할 5개가 생김).
#   21개 전체는 journey-4/run.ps1 의 G01·G02 가 본다. 대응표: docs/backend/evidence/2026-12-17-journey-4.md
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [string]$Exposed = 'api',
    [switch]$Keep,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneA = '821000000002',   # 로컬 회원 A(시험 OTP)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneB = '821000000003',   # 로컬 회원 B(시험 OTP)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneC = '821000000004',   # 로컬 미완료 C(시험 OTP)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneD = '821000003991',        # 관리자 전용 D(관리 API, 발송 없음)
    [int]$WPort = 8790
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
if ($Target -eq 'local') {
    $cfg = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repo 'supabase\config.jsonc')
    $otp = @{}
    foreach ($m in [regex]::Matches(([regex]::Match($cfg, '"test_otp"\s*:\s*\{([^}]*)\}').Groups[1].Value), '"(\d+)"\s*:\s*"(\d+)"')) { $otp[$m.Groups[1].Value] = $m.Groups[2].Value }
    foreach ($p in $LocalPhoneA, $LocalPhoneB, $LocalPhoneC) { if (-not $otp.ContainsKey($p)) { throw 'config.jsonc test_otp 에 로컬 시험 번호가 없음' } }
    $PA = $LocalPhoneA; $PB = $LocalPhoneB; $PC = $LocalPhoneC
} else {
    $otp = @{ $T.PhoneA = $T.Otp; $T.PhoneB = $T.Otp }
    $PA = $T.PhoneA; $PB = $T.PhoneB; $PC = '821000003992'   # 클라우드는 C 흐름 없음(정리 변수 자리만)
}
$cleanVars = @{ PA = $PA; PB = $PB; PC = $PC; PD = $PhoneD }
$work = Join-Path $env:TEMP ('gtj3-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $work | Out-Null
$isCloud = ($Target -eq 'cloud')
$txt = if ($isCloud) { '1' } else { '0' }

$sqlChecks = New-Object System.Collections.Generic.List[object]
$checks = New-Object System.Collections.Generic.List[object]
# 판정 줄은 Write-Host 로 낸다(흐름 함수의 반환값에 섞이지 않게). 실행기 출력을 *> 로 받으면 함께 담긴다.
function Add-Check { param($c) $checks.Add($c); Write-Host (Write-Gt8HttpResults @($c) | Select-Object -First 1) }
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
# 봉투 요약: OK:<data JSON> 또는 ERR:<code>:<retryable>. 가입 성공은 OK:MEMBER(값은 따로 대조)
function Env-Of { param($R)
    if ($null -eq $R.Json -or $null -eq $R.Json.ok) { return "HTTP:$($R.Status)" }
    if ($R.Json.ok) { return 'OK:' + ($R.Json.data | ConvertTo-Json -Compress -Depth 10) }
    'ERR:' + $R.Json.error.code + ':' + ([string]$R.Json.error.retryable).ToLower()
}
function Env-Signup { param($R) if ($R.Json -and $R.Json.ok -and $R.Json.data.member_id) { 'OK:MEMBER' } else { Env-Of $R } }
function Rpc { param([string]$Name, $Body, [string]$Token)
    $h = $pub + @{ 'Content-Profile' = 'api' }
    if ($Token) { $h.Authorization = "Bearer $Token" }
    Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/$Name" -Headers $h -Body $Body
}
# 관리 API·비동기 호출은 HttpClient(작업 2 실측: Invoke-WebRequest 의 기본 User-Agent 는 클라우드 게이트웨이가 secret 키를 거절)
Add-Type -AssemblyName System.Net.Http
$script:http = New-Object System.Net.Http.HttpClient
$script:http.Timeout = [TimeSpan]::FromSeconds(90)
function Start-Req { param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null)
    $req = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod $Method), $Url)
    foreach ($k in $Headers.Keys) { [void]$req.Headers.TryAddWithoutValidation($k, [string]$Headers[$k]) }
    if ($null -ne $Body) { $req.Content = New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Compress -Depth 10), [Text.Encoding]::UTF8, 'application/json') }
    $script:http.SendAsync($req)
}
function Invoke-Adm { param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null)
    $resp = (Start-Req $Method $Url $Headers $Body).Result
    $raw = $resp.Content.ReadAsStringAsync().Result; $json = $null; try { $json = $raw | ConvertFrom-Json } catch { }
    [pscustomobject]@{ Status = [int]$resp.StatusCode; Json = $json; Raw = $raw; Ms = 0 }
}
function Auth-H { param([string]$Token) $pub + @{ Authorization = "Bearer $Token" } }
function Amr-Of { param([string]$Token) ((ConvertFrom-Gt8Jwt $Token).amr | ForEach-Object { $_.method }) -join ',' }
# 계정 U 의 계정 잠금(72001)이 다른 연결에 잡혀 있는지(pg_locks 의 objid 는 부호 없는 32비트)
function Wait-AccountLock { param([string]$U)
    $key = [Convert]::ToInt64((Uuid $U).Replace('-', '').Substring(0, 8), 16)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt 25) {
        if ((Q1 "select count(*) from pg_locks where locktype = 'advisory' and classid = 72001 and objsubid = 2 and granted and objid::text::bigint = $key") -ne '0') { return $true }
        Start-Sleep -Milliseconds 200
    }
    $false
}
function Rows-Of { param([string]$U)
    $U = Uuid $U
    Q1 @"
select (select count(*) from app.members where auth_user_id = '$U') || '|' ||
       (select count(*) from app.term_acceptances a join app.members m on m.id = a.subject_id where m.auth_user_id = '$U') || '|' ||
       (select count(*) from app.command_results r join app.members m on m.id = r.actor_id where m.auth_user_id = '$U' and r.operation = 'complete_signup') || '|' ||
       (select count(*) from private.accounts where auth_user_id = '$U');
"@
}
function Line-Of { param($R, [string]$Prefix) [string](($R.Out | Where-Object { $_ -like "$Prefix|*" }) | Select-Object -First 1) }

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
$memberIdle = ((($roles | ForEach-Object { "${_}:rows=2:inherit=false:set=false" }) | Sort-Object -CaseSensitive { [string]$_ }) -join ',')
function Same-Set { param([string]$A, [string]$B) ((($A -split ',') | Sort-Object) -join ',') -ceq ((($B -split ',') | Sort-Object) -join ',') }
$before = Get-MemberState
Add-Fact 'G01' 'postgres→gym_* 16개 구성원(평소 모두 FALSE, 배포 뒤 pg_auth_members)' 'idle' $(if (Same-Set $before $memberIdle) { 'idle' } else { $before })

$prev = Get-SetOptions
foreach ($r in $roles) { if (-not $prev.ContainsKey($r)) { throw "postgres 의 $r 명시 구성원 행이 없음(마이그레이션 상태 확인 필요)" } }
$wProc = $null
$injected = $false
$leftExpect = 'LEFT|users=0 members=0 acceptances_orphan=0 results_orphan=0 deletions=0 accounts_orphan=0 test_terms=0 test_objects=0 mirror_diff=admin_flag:0:0,session:0:0'
try {
    Set-SetOption $roles 'true'
    $c0 = Invoke-Sql 'j3-cleanup.sql' $cleanVars 'LEFT\|'
    Add-Fact 'Z00' '시작 정리 뒤 남은 시험 계정·01·03·25·27·31·시험 약관·시험 객체' $leftExpect (Line-Of $c0 'LEFT')

    # ---- SQL 시험
    "== SQL 시험(j3-checks.sql: C·P·G·GM)"
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j3-checks.sql')
    Add-SqlResults $r

    # ---- 잠금 대기 초과(L)
    "== 잠금 대기 초과(j3-hold.sql + j3-lock.sql)"
    $U1 = '00000000-0000-4000-8000-000000390001'
    $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j3-hold.sql') -Vars @{ U = $U1; SEC = $(if ($isCloud) { '30' } else { '10' }) } -AppName 'gtj3_hold'
    Add-Fact 'L00' '보유 연결이 U1 계정 잠금(72001)을 쥐고 대기 중' 'true' ([string](Wait-AccountLock $U1)).ToLower()
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j3-lock.sql')
    Add-SqlResults $r
    $h = Wait-Gt88Bg $bg
    Add-Fact 'L04' '보유 연결 정상 종료(종료 코드 0)' '0' ([string]$h.ExitCode)

    # ---- 별도 연결 동시 실행(K). 시험 계정을 커밋하고 끝 정리에서 지운다
    "== 별도 연결 동시 실행(K)"
    $f = Invoke-Sql 'j3-k-fixture.sql' @{} 'FIXTURE_DONE'
    Add-Fact 'K00' 'K 시험 계정 6개·세션 7개 커밋(세션 미러 7행)' 'FIXTURE_DONE|7' (Line-Of $f 'FIXTURE_DONE')
    $UK = @{}; foreach ($i in 1..6) { $UK[$i] = "0039000$i-0000-4000-8000-00000039700$i" }
    $SK = @{ '1A' = '00390001-0000-4000-8000-000000398001'; '1B' = '00390001-0000-4000-8000-000000398011'; 2 = '00390002-0000-4000-8000-000000398002';
             3 = '00390003-0000-4000-8000-000000398003'; 4 = '00390004-0000-4000-8000-000000398004'; 5 = '00390005-0000-4000-8000-000000398005';
             6 = '00390006-0000-4000-8000-000000398006' }
    $holdSec = if ($isCloud) { '12' } else { '6' }
    function K-Signup { param([string]$U, [string]$S, [string]$Sec, [string]$Commit, [string]$Ph, [switch]$Bg)
        $v = @{ U = $U; S = $S; R = [guid]::NewGuid().ToString(); TXT = $txt; SEC = $Sec; COMMIT = $Commit; PH = $Ph }
        if ($Bg) { Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j3-k-signup.sql') -Vars $v -AppName 'gtj3_k' } else { Invoke-Sql 'j3-k-signup.sql' $v 'END' }
    }
    function K-Acct { param([string]$U, [string]$Mode, [string]$Lock, [string]$Sec, [string]$Ph = '821000000000', [switch]$Bg)
        $v = @{ U = $U; MODE = $Mode; LOCK = $Lock; SEC = $Sec; PH = $Ph }
        if ($Bg) { Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j3-k-acct.sql') -Vars $v -AppName 'gtj3_k' } else { Invoke-Sql 'j3-k-acct.sql' $v 'END' }
    }
    function Ms-Of { param([string]$Line) [int](($Line -split '\|')[-1]) }

    if (-not $isCloud) {
        # K01~K05: 두 기기 동시 가입(같은 U, 다른 S·R). 앞 거래가 U 를 쥔 동안 뒤 거래는 31 쓰기에서 기다렸다가 기존 N 을 받는다
        $bg = K-Signup $UK[1] $SK['1A'] $holdSec '1' '-' -Bg
        Add-Fact 'K01' '앞 연결(S1A)의 가입 거래가 U 계정 잠금을 쥔 채 대기' 'true' ([string](Wait-AccountLock $UK[1])).ToLower()
        $fg = K-Signup $UK[1] $SK['1B'] '0' '1' '-'
        $hb = Wait-Gt88Bg $bg
        $bgS = Line-Of $hb 'SIGNUP'; $fgS = Line-Of $fg 'SIGNUP'
        Add-Fact 'K02' '앞 연결 가입 결과·거래 안 행(01·03·25·31)' 'OK:MEMBER|ROWS|1|2|1|1|none' "$(($bgS -split '\|')[1])|$((Line-Of $hb 'ROWS') -replace '\|false$|\|true$', '|none')"
        Add-Fact 'K03' '뒤 연결(S1B, 새 R) 결과는 기존 N(같은 N 해시), 앞 거래 커밋까지 기다림(≥1000ms)' 'OK:MEMBER|same|waited' "$(($fgS -split '\|')[1])|$(if ((Line-Of $hb 'MEMBER') -eq (Line-Of $fg 'MEMBER') -and (Line-Of $fg 'MEMBER') -ne 'MEMBER|-') { 'same' } else { 'diff' })|$(if ((Ms-Of $fgS) -ge 1000) { 'waited' } else { "$(Ms-Of $fgS)ms" })"
        Add-Fact 'K04' '동시 가입 뒤 회원·필수 동의 한 벌(01·03·25·31 = 1·2·2·1)' '1|2|2|1' (Rows-Of $UK[1])
        Add-Fact 'K05' '두 연결 정상 종료' '0' ([string]$hb.ExitCode)
    }

    # K06~K08: 1차 판정 통과 뒤 U 잠금 대기 중 관리 표시가 생김(관리자 부여 대역) → 잠금 뒤 재조회로 ACCESS_DENIED, 31 까지 되돌림
    $bg = K-Acct $UK[2] 'admin' '1' $holdSec -Bg
    Add-Fact 'K06' '앞 연결이 U 계정 잠금을 쥐고 관리 표시 추가(미커밋)' 'true' ([string](Wait-AccountLock $UK[2])).ToLower()
    $fg = K-Signup $UK[2] $SK[2] '0' '0' '-'
    $hb = Wait-Gt88Bg $bg
    $fgS = Line-Of $fg 'SIGNUP'
    Add-Fact 'K07' '뒤 연결 가입: 잠금 뒤 재조회 ACCESS_DENIED, 기다림, 거래 안 01·03·25·31 0행' 'ERR:ACCESS_DENIED:false|waited|ROWS|0|0|0|0|none' "$(($fgS -split '\|')[1])|$(if ((Ms-Of $fgS) -ge 1000) { 'waited' } else { "$(Ms-Of $fgS)ms" })|$(Line-Of $fg 'ROWS')"
    Add-Fact 'K08' '앞 연결 정상 종료, 관리 표시 미러 반영' '0|1' "$($hb.ExitCode)|$(Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$($UK[2])';")"

    # K09~K11: 잠금 대기 중 이메일이 붙음 → 재조회 ACCESS_DENIED
    $bg = K-Acct $UK[3] 'email' '1' $holdSec -Bg
    Add-Fact 'K09' '앞 연결이 U 계정 잠금을 쥐고 이메일 추가(미커밋)' 'true' ([string](Wait-AccountLock $UK[3])).ToLower()
    $fg = K-Signup $UK[3] $SK[3] '0' '0' '-'
    $hb = Wait-Gt88Bg $bg
    $fgS = Line-Of $fg 'SIGNUP'
    Add-Fact 'K10' '뒤 연결 가입: 재조회 ACCESS_DENIED, 기다림, 거래 안 01·03·25·31 0행' 'ERR:ACCESS_DENIED:false|waited|ROWS|0|0|0|0|none' "$(($fgS -split '\|')[1])|$(if ((Ms-Of $fgS) -ge 1000) { 'waited' } else { "$(Ms-Of $fgS)ms" })|$(Line-Of $fg 'ROWS')"
    Add-Fact 'K11' '앞 연결 정상 종료' '0' ([string]$hb.ExitCode)

    # K12~K14: 번호 변경 Auth 거래가 먼저 행·U 를 잡음((가), 05:103) → 가입은 기다린 뒤 새 확정 번호로 01 생성
    $PK4N = '821000003984'
    $bg = K-Acct $UK[4] 'phone' '0' $holdSec $PK4N -Bg
    Add-Fact 'K12' '앞 연결의 확정 번호 변경(미커밋), 번호 동기화 트리거가 U 계정 잠금을 쥠' 'true' ([string](Wait-AccountLock $UK[4])).ToLower()
    $fg = K-Signup $UK[4] $SK[4] '0' '0' $PK4N
    $hb = Wait-Gt88Bg $bg
    $fgS = Line-Of $fg 'SIGNUP'
    Add-Fact 'K13' '뒤 연결 가입 성공, 기다림, 01.phone = 새 확정 번호(1차 판정 때의 옛 번호 아님)' 'OK:MEMBER|waited|ROWS|1|2|1|1|true' "$(($fgS -split '\|')[1])|$(if ((Ms-Of $fgS) -ge 1000) { 'waited' } else { "$(Ms-Of $fgS)ms" })|$(Line-Of $fg 'ROWS')"
    Add-Fact 'K14' '앞 연결 정상 종료(번호 변경 커밋)' '0' ([string]$hb.ExitCode)

    if (-not $isCloud) {
        # K15~K17: 가입이 먼저 U 와 31 FK 검사 잠금을 쥠((나)) → 번호 변경은 가입 커밋까지 기다린 뒤 트리거가 커밋된 01 을 새 번호로
        $PK5N = '821000003985'
        $bg = K-Signup $UK[5] $SK[5] $holdSec '1' '821000003975' -Bg
        Add-Fact 'K15' '앞 연결의 가입 거래가 U 계정 잠금을 쥔 채 대기' 'true' ([string](Wait-AccountLock $UK[5])).ToLower()
        $fg = K-Acct $UK[5] 'phone' '0' '0' $PK5N
        $hb = Wait-Gt88Bg $bg
        Add-Fact 'K16' '앞 연결 가입 성공(옛 번호로 01), 뒤 연결 번호 변경은 가입 커밋까지 기다림' 'OK:MEMBER|ROWS|1|2|1|1|true|waited' "$(((Line-Of $hb 'SIGNUP') -split '\|')[1])|$(Line-Of $hb 'ROWS')|$(if ((Ms-Of (Line-Of $fg 'ACCT')) -ge 1000) { 'waited' } else { "$(Ms-Of (Line-Of $fg 'ACCT'))ms" })"
        Add-Fact 'K17' '번호 변경 뒤 01.phone = 새 확정 번호(트리거 후행 갱신, 교착 없음)' 'true' (Q1 "select (phone = '$PK5N')::text from app.members where auth_user_id = '$($UK[5])';")
    }

    # K18~K20: 가입 거래가 열려 있는 동안 Auth 의 비키 갱신(raw_user_meta_data)은 기다리지 않는다(Auth 행을 잠그지 않음, 31 FK 는 KEY SHARE)
    $bg = K-Signup $UK[6] $SK[6] $holdSec '0' '-' -Bg
    Add-Fact 'K18' '앞 연결의 가입 거래가 U 계정 잠금을 쥔 채 대기(끝에 롤백)' 'true' ([string](Wait-AccountLock $UK[6])).ToLower()
    $fg = K-Acct $UK[6] 'meta' '0' '0'
    $stillHeld = -not $bg.Proc.HasExited
    $hb = Wait-Gt88Bg $bg
    Add-Fact 'K19' '같은 계정의 Auth 비키 갱신은 즉시(<1000ms), 그동안 가입 거래는 열려 있음' 'fast|true' "$(if ((Ms-Of (Line-Of $fg 'ACCT')) -lt 1000) { 'fast' } else { "$(Ms-Of (Line-Of $fg 'ACCT'))ms" })|$(([string]$stillHeld).ToLower())"
    Add-Fact 'K20' '앞 연결 가입 결과(성공 후 롤백)·정상 종료' 'OK:MEMBER|0' "$(((Line-Of $hb 'SIGNUP') -split '\|')[1])|$($hb.ExitCode)"

    # ---- Data API(실제 OTP·JWT)
    "== Data API"
    Add-Http 'R01' '03 토큰 없음(anon)' '401 42501' (Rpc 'complete_signup' @{ name = 'x'; birth_date = '2000-01-01'; gender = 'male'; term_ids = @([guid]::NewGuid().ToString(), [guid]::NewGuid().ToString()); request_id = [guid]::NewGuid().ToString() })
    Add-Http 'R02' '03 인자 누락(request_id 없음): 함수 진입 전 거절' '404 PGRST202' (Rpc 'complete_signup' @{ name = 'x'; birth_date = '2000-01-01'; gender = 'male'; term_ids = @([guid]::NewGuid().ToString()) })
    $x = Invoke-Gt8Http -Method GET -Url "$api/rest/v1/app_versions?select=platform" -Headers ($pub + @{ 'Accept-Profile' = 'public' })
    Add-Fact 'R03' '노출 스키마 힌트(api 외 프로필 요청)' "406|PGRST106|Only the following schemas are exposed: $Exposed" "$($x.Status)|$($x.Json.code)|$($x.Json.hint)"

    $wIds = $null
    if (-not $isCloud) {
        # W(로컬): 저장소 원본 배포본을 띄워 앱처럼 현행 service·privacy 의 term_id 를 받는다(07 W, 가입 약관 AUTH-05)
        $node = (Get-Command node -ErrorAction Stop).Source
        $ts = Join-Path $repo 'terms-site'
        $wBase = "http://127.0.0.1:$WPort"
        $b = & $node (Join-Path $ts 'scripts\build.mjs') --src $ts --out (Join-Path $work 'deploy') --base $wBase 2>&1 | ForEach-Object { "$_" }
        $lo = Join-Path $work 'w.log'
        $wProc = Start-Process -FilePath $node -ArgumentList @((Join-Path $ts 'server.mjs'), '--root', (Join-Path $work 'deploy'), '--port', "$WPort", '--base', $wBase) -PassThru -WindowStyle Hidden -RedirectStandardOutput $lo -RedirectStandardError "$lo.err"
        for ($i = 0; $i -lt 50; $i++) { try { $y = Invoke-WebRequest -UseBasicParsing -Uri "$wBase/manifest.json" -TimeoutSec 2; if ($y.StatusCode -eq 200) { break } } catch { }; Start-Sleep -Milliseconds 200 }
        $wIds = @{}
        foreach ($k in 'service', 'privacy', 'center_share') {
            $cj = Invoke-Gt8Http -Method GET -Url "$wBase/terms/$k/current.json"
            $html = Invoke-WebRequest -UseBasicParsing -Uri ([string]$cj.Json.document_url)
            $meta = [regex]::Match($html.Content, '<meta name="term_id" content="([^"]*)"').Groups[1].Value
            $wIds[$k] = if ($cj.Status -eq 200 -and $meta -eq [string]$cj.Json.term_id) { Uuid ([string]$cj.Json.term_id) } else { 'mismatch' }
        }
        $dbCur = Q1 "select string_agg(k || '=' || (select id from app.terms t where t.kind = k and t.effective_at <= now() order by t.effective_at desc limit 1), ',' order by k) from unnest(array['center_share', 'privacy', 'service']) k;"
        Add-Fact 'R04' 'W current.json·HTML meta 의 현행 term_id 세 종류 = DB 종류별 현행(가입은 앞 두 종류)' $dbCur ("center_share=$($wIds['center_share']),privacy=$($wIds['privacy']),service=$($wIds['service'])")
        try { Stop-Process -Id $wProc.Id -Force } catch { }; $wProc = $null
    }

    function Signup-Body { param([string]$Name, [string]$Birth, [string]$Gender, [string[]]$Terms, [string]$R) @{ name = $Name; birth_date = $Birth; gender = $Gender; term_ids = $Terms; request_id = $R } }
    function Otp-Login { param([string]$Id, [string]$Phone, [string]$Who)
        Add-Fact "${Id}a" "$Who 01 is_registered(가입 전, 발송 전 확인)" 'OK:{"registered":false}' (Env-Of (Rpc 'is_registered' @{ phone = $Phone }))
        Add-Http "${Id}b" "$Who A1 signInWithOtp(가입, create_user=true)" '200' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $Phone; create_user = $true })
        $v = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $Phone; token = $otp[$Phone]; type = 'sms' }
        Add-Http "${Id}c" "$Who A2 verifyOtp(sms) → 세션" '200' $v
        $tok = [string]$v.Json.access_token
        Add-Fact "${Id}d" "$Who 토큰 amr(인증번호 로그인 기록)" 'otp' (Amr-Of $tok)
        Add-Fact "${Id}e" "$Who A2 직후 02(미완료)" 'OK:{"registered":false}' (Env-Of (Rpc 'signup_status' @{} $tok))
        $pw = New-Gt8Password
        Add-Http "${Id}f" "$Who A4 updateUser(password, SMS 세션)" '200' (Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers (Auth-H $tok) -Body @{ password = $pw })
        [pscustomobject]@{ Token = $tok; Pw = $pw; U = (Uuid ([string](ConvertFrom-Gt8Jwt $tok).sub)) }
    }
    function Pw-Login { param([string]$Id, [string]$Phone, [string]$Pw, [string]$Who)
        $x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $Phone; password = $Pw }
        Add-Http $Id "$Who A3 비밀번호 로그인" '200' $x
        $t2 = [string]$x.Json.access_token
        Add-Fact "${Id}a" "$Who 비밀번호 세션 토큰 amr" 'password' (Amr-Of $t2)
        $t2
    }
    function Lost-Signup { param([string]$U, $Body, [string]$Token, [int]$GiveUpMs)
        # 다른 연결이 U 계정 잠금을 쥔 동안 03 을 보내고 GiveUpMs 뒤 응답을 기다리지 않는다(응답 유실). 잠금이 풀리면 서버는 계속 처리한다.
        $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j3-hold.sql') -Vars @{ U = $U; SEC = '4' } -AppName 'gtj3_hold'
        $held = Wait-AccountLock $U
        $task = Start-Req 'POST' "$api/rest/v1/rpc/complete_signup" ($pub + @{ 'Content-Profile' = 'api'; Authorization = "Bearer $Token" }) $Body
        Start-Sleep -Milliseconds $GiveUpMs
        $pending = -not $task.IsCompleted
        $hb = Wait-Gt88Bg $bg
        [void]$task.Wait(20000)   # 서버 처리가 끝날 때까지만 기다리고 응답 본문은 읽지 않는다
        [pscustomobject]@{ Held = $held; Pending = $pending; BgExit = $hb.ExitCode; Done = $task.IsCompleted }
    }

    if (-not $isCloud) {
        $T2 = @($wIds['service'], $wIds['privacy'])
        # ---- 회원 A: A1 → A2 → 02 → A4 → 03 → 02 true, 중복 03 은 한 벌, A3 비밀번호 로그인
        $a = Otp-Login 'RA0' $PA '회원 A'
        $RA1 = [guid]::NewGuid().ToString()
        $x = Rpc 'complete_signup' (Signup-Body '  하늘 ' '2000-05-06' 'female' $T2 $RA1) $a.Token
        Add-Fact 'RA1' '회원 A 03(W 의 service·privacy id, 이름 앞뒤 공백, R1) → N' 'OK:MEMBER' (Env-Signup $x)
        $NA = Uuid ([string]$x.Json.data.member_id)
        Add-Fact 'RA2' '저장 행: 01(N 일치·번호=Auth 확정 번호·이름 공백 제거·푸시 true·두 시각 같음)·03 의 두 id = W id·25 한 행' 'true|true|1' (Q1 @"
select (select (id = '$NA' and phone = '$PA' and name = '하늘' and birth_date = '2000-05-06' and gender = 'female' and push_enabled and created_at = updated_at)::text from app.members where auth_user_id = '$($a.U)')
    || '|' || (select (array_agg(term_id order by term_id) = (select array_agg(x order by x) from unnest(array['$($T2[0])', '$($T2[1])']::uuid[]) x))::text from app.term_acceptances where subject_id = '$NA')
    || '|' || (select count(*) from app.command_results where actor_id = '$NA' and operation = 'complete_signup');
"@)
        $updA = Q1 "select updated_at::text from app.members where id = '$NA';"
        Add-Fact 'RA3' '회원 A 03 뒤 02' 'OK:{"registered":true}' (Env-Of (Rpc 'signup_status' @{} $a.Token))
        Add-Fact 'RA4' '01 is_registered(010 형식 입력) 가입 뒤 true' 'OK:{"registered":true}' (Env-Of (Rpc 'is_registered' @{ phone = ('010' + $PA.Substring(4)) }))
        $x = Rpc 'complete_signup' (Signup-Body '하늘' '2000-05-06' 'female' @($T2[1], $T2[0]) $RA1) $a.Token
        Add-Fact 'RA5' '같은 R1·같은 정규화 입력(약관 순서만 반대) 재호출은 저장 결과(같은 N)' 'OK:MEMBER|true' "$(Env-Signup $x)|$(([string]([string]$x.Json.data.member_id -eq $NA)).ToLower())"
        $x = Rpc 'complete_signup' (Signup-Body '다른이름' '1999-09-09' 'male' $T2 ([guid]::NewGuid().ToString())) $a.Token
        Add-Fact 'RA6' '새 R2·다른 프로필의 완료 호출은 기존 N(덮어쓰지 않음)' 'OK:MEMBER|true' "$(Env-Signup $x)|$(([string]([string]$x.Json.data.member_id -eq $NA)).ToLower())"
        Add-Fact 'RA7' '중복 호출 뒤 회원·필수 동의 한 벌(01·03·25·31 = 1·2·2·1), 01 값·updated_at 불변' '1|2|2|1|true' "$(Rows-Of $a.U)|$(Q1 "select (name = '하늘' and birth_date = '2000-05-06' and updated_at::text = '$updA')::text from app.members where id = '$NA';")"
        Add-Fact 'RA8' '같은 R1·다른 입력' 'ERR:REQUEST_CONFLICT:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '하늘' '2000-05-07' 'female' $T2 $RA1) $a.Token))
        $tA2 = Pw-Login 'RA9' $PA $a.Pw '회원 A'
        Add-Fact 'RAA' '회원 A 비밀번호 세션의 02' 'OK:{"registered":true}' (Env-Of (Rpc 'signup_status' @{} $tA2))
        $x = Rpc 'update_profile' @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $tA2
        Add-Fact 'RAB' '회원 A 비밀번호 세션의 04 update_profile(가입 뒤 회원 업무, 같은 N)' 'OK:MEMBER|true' "$(Env-Signup $x)|$(([string]([string]$x.Json.data.member_id -eq $NA)).ToLower())"

        # ---- 회원 B: 비밀번호 세션의 03 은 REAUTH_REQUIRED, otp 세션의 03 응답 유실(서버는 커밋) → 02 true 로 복구, 03 반복 0회
        $bb = Otp-Login 'RB0' $PB '회원 B'
        $tB2 = Pw-Login 'RB1' $PB $bb.Pw '회원 B'
        Add-Fact 'RB2' '회원 B 비밀번호 세션 토큰(otp 근거 없음)의 03' 'ERR:REAUTH_REQUIRED:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '바다' '2001-01-01' 'male' $T2 ([guid]::NewGuid().ToString())) $tB2))
        Add-Fact 'RB3' 'N 생성 전 거절 뒤 B 의 01·03·25·31' '0|0|0|0' (Rows-Of $bb.U)
        $lost = Lost-Signup $bb.U (Signup-Body '바다' '2001-01-01' 'male' $T2 ([guid]::NewGuid().ToString())) $bb.Token 1500
        Add-Fact 'RB4' '03 전송 뒤 1.5초에 응답을 버림(잠금 보유 중이라 미완료), 보유 연결 정상 종료' 'true|true|0|true' "$(([string]$lost.Held).ToLower())|$(([string]$lost.Pending).ToLower())|$($lost.BgExit)|$(([string]$lost.Done).ToLower())"
        Add-Fact 'RB5' '03 유실 뒤 같은 S 의 02 는 true(완료 확인, 03 반복 없이 09 로)' 'OK:{"registered":true}' (Env-Of (Rpc 'signup_status' @{} $bb.Token))
        Add-Fact 'RB6' '유실된 한 번의 03 으로 회원·필수 동의 한 벌(01·03·25·31 = 1·2·1·1)' '1|2|1|1' (Rows-Of $bb.U)
        Add-Fact 'RB7' '두 회원의 유효 세션: A(otp·비밀번호)와 B(otp·비밀번호) 세션 모두 02 true' 'true|true|true|true' ((@($a.Token, $tA2, $bb.Token, $tB2) | ForEach-Object { ([string]((Env-Of (Rpc 'signup_status' @{} $_)) -eq 'OK:{"registered":true}')).ToLower() }) -join '|')

        # ---- 미완료 C: 약관·나이 거절, 응답 유실(서버 실패·롤백) → 02 false, 미완료 세션의 회원 호출 차단, 종료 세션 차단
        $cc = Otp-Login 'RC0' $PC '미완료 C'
        Add-Fact 'RC1' '미완료 C 03(privacy 대신 center_share id)' 'ERR:TERMS_CHANGED:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '구름' '2002-02-02' 'female' @($wIds['service'], $wIds['center_share']) ([guid]::NewGuid().ToString())) $cc.Token))
        $young = ((Get-Date).ToUniversalTime().AddHours(9).Date.AddYears(-14).AddDays(1)).ToString('yyyy-MM-dd')
        Add-Fact 'RC2' '미완료 C 03(만 14세 하루 전 생일)' 'ERR:INVALID_INPUT:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '구름' $young 'female' $T2 ([guid]::NewGuid().ToString())) $cc.Token))
        [void](Invoke-Sql 'j3-inject.sql' @{ ON = '1' } 'INJECT\|on'); $injected = $true
        $lost = Lost-Signup $cc.U (Signup-Body '구름' '2002-02-02' 'female' $T2 ([guid]::NewGuid().ToString())) $cc.Token 1000
        [void](Invoke-Sql 'j3-inject.sql' @{ ON = '0' } 'INJECT\|off'); $injected = $false
        Add-Fact 'RC3' '03 전송 뒤 1초에 응답을 버림, 잠금 해제 뒤 서버는 03 삽입 실패(주입)로 롤백' 'true|true|0|true' "$(([string]$lost.Held).ToLower())|$(([string]$lost.Pending).ToLower())|$($lost.BgExit)|$(([string]$lost.Done).ToLower())"
        Add-Fact 'RC4' '03 유실 뒤 같은 S 의 02 는 false(임시 입력 폐기·E4 후 약관부터)' 'OK:{"registered":false}' (Env-Of (Rpc 'signup_status' @{} $cc.Token))
        Add-Fact 'RC5' '거절·실패 뒤 C 의 01·03·25·31(31 쓰기도 되돌림)' '0|0|0|0' (Rows-Of $cc.U)
        Add-Fact 'RC6' '미완료 세션의 04 update_profile' 'ERR:SIGNUP_INCOMPLETE:false' (Env-Of (Rpc 'update_profile' @{ name = '구름'; birth_date = '2002-02-02'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $cc.Token))
        Add-Fact 'RC7' '미완료 세션의 X8' 'ERR:SIGNUP_INCOMPLETE:false' (Env-Of (Rpc 'get_command_result' @{ operation = 'update_profile'; request_id = [guid]::NewGuid().ToString(); center_id = $null; input = @{ name = '구름'; birth_date = '2002-02-02'; gender = 'female' } } $cc.Token))
        Add-Http 'RC8' '03 날짜 형식 오류(함수 진입 전)' '400 22008' (Rpc 'complete_signup' (Signup-Body '구름' '2002-13-40' 'female' $T2 ([guid]::NewGuid().ToString())) $cc.Token)
        Add-Http 'RC9' '03 약관 id 형식 오류(함수 진입 전)' '400 22P02' (Rpc 'complete_signup' (Signup-Body '구름' '2002-02-02' 'female' @('x', 'y') ([guid]::NewGuid().ToString())) $cc.Token)
        Add-Http 'RCA' '미완료 C 로그아웃(local)' '204' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers (Auth-H $cc.Token))
        Add-Fact 'RCB' '종료된 세션의 옛 JWT 로 03(서명 유효, 세션 소멸)' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '구름' '2002-02-02' 'female' $T2 ([guid]::NewGuid().ToString())) $cc.Token))
        Add-Fact 'RCC' '종료된 세션의 옛 JWT 로 02' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'signup_status' @{} $cc.Token))
        Add-Fact 'RCD' '종료 세션 시도 뒤에도 C 의 01·03·25·31' '0|0|0|0' (Rows-Of $cc.U)

        # ---- 관리자 전용 D(관리 API 계정, 관리 표시): 03·02 ACCESS_DENIED
        $pwD = New-Gt8Password
        $x = Invoke-Adm -Method POST -Url "$api/auth/v1/admin/users" -Headers $adm -Body @{ phone = $PhoneD; password = $pwD; phone_confirm = $true; app_metadata = @{ gym_admin = $true } }
        Add-Http 'RD0' '관리 API 관리자 전용 계정 D 생성(관리 표시)' '200' $x
        $UD = Uuid ([string]$x.Json.id)
        $tD = Pw-Login 'RD1' $PhoneD $pwD '관리자 D'
        Add-Fact 'RD2' '관리자 전용 D 의 03' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '관리' '1990-01-01' 'male' $T2 ([guid]::NewGuid().ToString())) $tD))
        Add-Fact 'RD3' '관리자 전용 D 의 02' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'signup_status' @{} $tD))
        Add-Fact 'RD4' 'D 의 01·03·25·31' '0|0|0|0' (Rows-Of $UD)
    } else {
        # ---- 클라우드 A: 02 가 0행이라 실제 JWT 의 03 은 TERMS_CHANGED 까지(앞 단계 판정 포함)
        $a = Otp-Login 'RA0' $PA '시험 번호 A'
        $fake = @([guid]::NewGuid().ToString(), [guid]::NewGuid().ToString())
        Add-Fact 'RA1' '클라우드 03(현행 약관 없음 → 제출 id 불일치)' 'ERR:TERMS_CHANGED:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '하늘' '2000-05-06' 'female' $fake ([guid]::NewGuid().ToString())) $a.Token))
        $young = ((Get-Date).ToUniversalTime().AddHours(9).Date.AddYears(-14).AddDays(1)).ToString('yyyy-MM-dd')
        Add-Fact 'RA2' '클라우드 03(만 14세 하루 전 생일, 약관 판정 전 거절)' 'ERR:INVALID_INPUT:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '하늘' $young 'female' $fake ([guid]::NewGuid().ToString())) $a.Token))
        Add-Fact 'RA3' 'N 생성 전 거절 뒤 A 의 01·03·25·31' '0|0|0|0' (Rows-Of $a.U)
        $tA2 = Pw-Login 'RA4' $PA $a.Pw '시험 번호 A'
        Add-Fact 'RA5' '비밀번호 세션 토큰(otp 근거 없음)의 03' 'ERR:REAUTH_REQUIRED:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '하늘' '2000-05-06' 'female' $fake ([guid]::NewGuid().ToString())) $tA2))
        Add-Fact 'RA6' '미완료 세션의 04 update_profile' 'ERR:SIGNUP_INCOMPLETE:false' (Env-Of (Rpc 'update_profile' @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female'; request_id = [guid]::NewGuid().ToString() } $a.Token))
        Add-Fact 'RA7' '미완료 세션의 X8' 'ERR:SIGNUP_INCOMPLETE:false' (Env-Of (Rpc 'get_command_result' @{ operation = 'update_profile'; request_id = [guid]::NewGuid().ToString(); center_id = $null; input = @{ name = '하늘'; birth_date = '2000-05-06'; gender = 'female' } } $a.Token))
        Add-Http 'RA8' '03 날짜 형식 오류(함수 진입 전)' '400 22008' (Rpc 'complete_signup' (Signup-Body '하늘' '2000-13-40' 'female' $fake ([guid]::NewGuid().ToString())) $a.Token)
        Add-Http 'RA9' '03 약관 id 형식 오류(함수 진입 전)' '400 22P02' (Rpc 'complete_signup' (Signup-Body '하늘' '2000-05-06' 'female' @('x', 'y') ([guid]::NewGuid().ToString())) $a.Token)
        Add-Http 'RAA' 'A 의 otp 세션 로그아웃(local)' '204' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers (Auth-H $a.Token))
        Add-Fact 'RAB' '종료된 세션의 옛 JWT 로 03' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '하늘' '2000-05-06' 'female' $fake ([guid]::NewGuid().ToString())) $a.Token))
        Add-Fact 'RAC' '종료된 세션의 옛 JWT 로 02, 같은 계정의 비밀번호 세션 02 는 유지(false)' 'ERR:SESSION_INVALID:false|OK:{"registered":false}' "$(Env-Of (Rpc 'signup_status' @{} $a.Token))|$(Env-Of (Rpc 'signup_status' @{} $tA2))"
        # ---- 클라우드 B: 인증 뒤 관리 표시가 붙은 계정(관리자 전용)의 03·02
        $v = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $PB; create_user = $true }
        Add-Http 'RB0' '시험 번호 B A1' '200' $v
        $v = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $PB; token = $otp[$PB]; type = 'sms' }
        Add-Http 'RB1' '시험 번호 B A2' '200' $v
        $tB = [string]$v.Json.access_token; $UB = Uuid ([string](ConvertFrom-Gt8Jwt $tB).sub)
        Add-Http 'RB2' '관리 API 로 B 에 관리 표시(app_metadata.gym_admin=true)' '200' (Invoke-Adm -Method PUT -Url "$api/auth/v1/admin/users/$UB" -Headers $adm -Body @{ app_metadata = @{ gym_admin = $true } })
        Add-Fact 'RB3' '관리자 전용 B 의 03' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'complete_signup' (Signup-Body '바다' '2001-01-01' 'male' $fake ([guid]::NewGuid().ToString())) $tB))
        Add-Fact 'RB4' '관리자 전용 B 의 02' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'signup_status' @{} $tB))
        Add-Fact 'RB5' 'B 의 01·03·25·31' '0|0|0|0' (Rows-Of $UB)
    }
} finally {
    if ($wProc) { try { Stop-Process -Id $wProc.Id -Force } catch { } }
    if ($injected) { try { [void](Invoke-Sql 'j3-inject.sql' @{ ON = '0' } 'INJECT\|off') } catch { } }
    if (-not $Keep) {
        try {
            $c1 = Invoke-Sql 'j3-cleanup.sql' $cleanVars 'LEFT\|'
            Add-Fact 'Z01' '끝 정리 뒤 남은 시험 계정·01·03·25·27·31·시험 약관·시험 객체' $leftExpect (Line-Of $c1 'LEFT')
        } catch { Add-Fact 'Z01' '끝 정리' 'ok' "실패: $($_.Exception.Message)" }
        if ($isCloud) {
            Add-Fact 'Z02' '클라우드 02·28·03·01·25 행 수(남기지 않음)' '0|0|0|0|0' "$(Q1 'select count(*) from app.terms;')|$(Q1 'select count(*) from api.app_versions;')|$(Q1 'select count(*) from app.term_acceptances;')|$(Q1 'select count(*) from app.members;')|$(Q1 'select count(*) from app.command_results;')"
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
