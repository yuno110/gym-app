# 8단계 여정 작업 4(센터·관리자 권한) 실행기(로컬·개발 클라우드)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-4\run.ps1 -Target local
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-4\run.ps1 -Target cloud -EnvFile .env.cloud
# 순서: G01 구성원 옵션(21개 역할, 평소 INHERIT·SET FALSE) → 시험 도구 SET 창 열기 → 정리 → SQL 시험(j4-checks.sql: C·P·O·S·M·RM·A·RA·B)
#       → 권한 최소성 탐침(j4-privprobe.sql: W) → U 잠금 대기(j4-hold·j4-lock) → [로컬] 같은 A 동시 부여(j4-race*: X)
#       → [로컬] 시드 확인 → Data API(실제 OTP·JWT) → 정리 → SET 창 닫기 → G02
# 클라우드: 지울 수 없는 행(05·04 센터 보존, 01·02)을 커밋하지 않는다(오케스트레이터 결정 2026-12-17 3(가), 작업 2 결정 5·작업 3 결정 4).
#   SQL 은 모두 롤백 거래(거래 안에서만 O2·O3·시험 약관·신청을 만든다), 실제 JWT 는 행이 필요 없는 경로만(미완료·관리자 전용·회원 아닌 X3·
#   종료 세션·노출 스키마). 회원 JWT 의 05·09 성공, 실제 관리자 JWT 의 X3 성공, Auth 관리 삭제 500 23503 은 로컬만.
# 출력: PASS/FAIL 판정 줄. 키·토큰·암호·번호·OTP 값과 사용자 ID 는 출력하지 않는다.
# 종료 코드: 기대와 다른 판정이 있으면 1(lib.ps1 Exit-Gt8Results).
# 로컬 시험 OTP 번호(config.jsonc test_otp 의 …0005·…0006)는 실행마다 한 번씩 발송하므로 60초 안에 다시 돌리지 않는다.
# 작업 6(2026-12-18) 최소 수정: G01·G02 구성원 상태를 이 실행기의 21개 역할로 한정(이름 한정, 작업 6 역할 2개 제외).
#   대응표: docs/backend/evidence/2026-12-18-journey-6.md
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [string]$Exposed = 'api',
    [switch]$Keep,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneE = '821000000005',   # 로컬 회원 E(시험 OTP)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneF = '821000000006',   # 로컬 미완료 F(시험 OTP)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneG = '821000004991'         # 로컬 관리자 G(관리 API, 발송 없음)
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
$isCloud = ($Target -eq 'cloud')
if (-not $isCloud) {
    $cfg = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repo 'supabase\config.jsonc')
    $otp = @{}
    foreach ($m in [regex]::Matches(([regex]::Match($cfg, '"test_otp"\s*:\s*\{([^}]*)\}').Groups[1].Value), '"(\d+)"\s*:\s*"(\d+)"')) { $otp[$m.Groups[1].Value] = $m.Groups[2].Value }
    foreach ($p in $LocalPhoneE, $LocalPhoneF) { if (-not $otp.ContainsKey($p)) { throw 'config.jsonc test_otp 에 로컬 시험 번호가 없음' } }
    $PE = $LocalPhoneE; $PF = $LocalPhoneF; $PG = $PhoneG
} else {
    $otp = @{ $T.PhoneA = $T.Otp; $T.PhoneB = $T.Otp }
    $PE = $T.PhoneB; $PF = $T.PhoneA; $PG = $PhoneG   # 클라우드: A 는 미완료, B 는 인증 뒤 관리 표시(관리자 전용)
}
$cleanVars = @{ PE = $PE; PF = $PF; PG = $PG }
$C1 = '00000000-0000-4000-8000-00000c000001'; $C2 = '00000000-0000-4000-8000-00000c000002'   # 로컬 시드 센터
$JE = '00000000-0000-4000-8000-0000004960e1'; $AG = '00000000-0000-4000-8000-0000004950e1'   # 로컬 HTTP 고정 신청·권한

$sqlChecks = New-Object System.Collections.Generic.List[object]
$checks = New-Object System.Collections.Generic.List[object]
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
# 봉투 요약: 실패는 ERR:<code>:<retryable>, 성공은 OK(값은 따로 대조)
function Env-Of { param($R)
    if ($null -eq $R.Json -or $null -eq $R.Json.ok) { return "HTTP:$($R.Status)" }
    if ($R.Json.ok) { return 'OK' }
    'ERR:' + $R.Json.error.code + ':' + ([string]$R.Json.error.retryable).ToLower()
}
function Rpc { param([string]$Name, $Body, [string]$Token)
    $h = $pub + @{ 'Content-Profile' = 'api' }
    if ($Token) { $h.Authorization = "Bearer $Token" }
    Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/$Name" -Headers $h -Body $Body
}
function Keys-Of { param($O) if ($null -eq $O) { return '-' } ((@($O.PSObject.Properties.Name) | Sort-Object -CaseSensitive { [string]$_ }) -join ',') }
# 관리 API 는 HttpClient(작업 2 실측: Invoke-WebRequest 의 기본 User-Agent 는 클라우드 게이트웨이가 secret 키를 거절)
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
function Auth-H { param([string]$Token) $pub + @{ Authorization = "Bearer $Token" } }
function Line-Of { param($R, [string]$Prefix) [string](($R.Out | Where-Object { $_ -like "$Prefix|*" }) | Select-Object -First 1) }
function Kst-Today { (Get-Date).ToUniversalTime().AddHours(9).ToString('yyyy-MM-dd') }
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

# ---- 구성원 옵션(21개 역할). 평소 상태: 역할마다 행 2개(자동 ADMIN 행 + 명시 행), INHERIT·SET 모두 FALSE
$roles = @('gym_actor_check', 'gym_admin_flag_mirror', 'gym_admin_grant', 'gym_admin_read', 'gym_center_provision', 'gym_deploy',
           'gym_incomplete_cleanup', 'gym_member_read', 'gym_member_write', 'gym_op_admin', 'gym_op_center', 'gym_op_release', 'gym_op_terms',
           'gym_op_terms_check', 'gym_phone_sync', 'gym_registered_lookup', 'gym_release_publish', 'gym_session_mirror', 'gym_signup',
           'gym_terms_check', 'gym_terms_publish')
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
Add-Fact 'G01' 'postgres→gym_* 21개 구성원(평소 모두 FALSE, 배포 뒤 pg_auth_members)' 'idle' $(if (Same-Set $before $memberIdle) { 'idle' } else { $before })

$prev = Get-SetOptions
foreach ($r in $roles) { if (-not $prev.ContainsKey($r)) { throw "postgres 의 $r 명시 구성원 행이 없음(마이그레이션 상태 확인 필요)" } }
$leftExpect = 'LEFT|users=0 members=0 admins=0 requests=0 consents=0 center_members=0 notifications=0 centers=0 accounts_orphan=0 test_objects=0 mirror_diff=admin_flag:0:0,session:0:0'
try {
    Set-SetOption $roles 'true'
    $cln0 = Invoke-Sql 'j4-cleanup.sql' $cleanVars 'LEFT\|'
    Add-Fact 'Z00' '시작 정리 뒤 남은 시험 계정·01·04·06·07·08·21·시험 센터·시험 객체' $leftExpect (Line-Of $cln0 'LEFT')

    # ---- SQL 시험
    "== SQL 시험(j4-checks.sql: C·P·O·S·M·RM·A·RA·B)"
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j4-checks.sql')
    Add-SqlResults $r

    # ---- 권한 최소성 탐침(W, 결정 20): 작업 4 가 준 권한을 하나씩 빼고 다섯 시나리오 재실행(한 거래 롤백)
    "== 권한 최소성 탐침(j4-privprobe.sql)"
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j4-privprobe.sql')
    Add-SqlResults $r

    # ---- U 잠금 대기(L): grant_admin 이 U 계정 잠금(72001)을 기다리고, 대기 초과 시 31·04 쓰기까지 되돌림
    "== U 잠금 대기(j4-hold.sql + j4-lock.sql)"
    $UL = '00000000-0000-4000-8000-000000490021'
    $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j4-hold.sql') -Vars @{ U = $UL; SEC = $(if ($isCloud) { '30' } else { '10' }) } -AppName 'gtj4_hold'
    Add-Fact 'L00' '보유 연결이 UL 계정 잠금(72001)을 쥐고 대기 중' 'true' ([string](Wait-AccountLock $UL)).ToLower()
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j4-lock.sql')
    Add-SqlResults $r
    $h = Wait-Gt88Bg $bg
    Add-Fact 'L03' '보유 연결 정상 종료(종료 코드 0)' '0' ([string]$h.ExitCode)

    if (-not $isCloud) {
        # ---- 같은 (C,U,A) grant_admin 동시 호출(X, 결정 22, 로컬만): 첫 연결이 부여 뒤 커밋 전에 쥐고, 둘째 연결이 같은 호출
        "== 같은 A 동시 부여(j4-race-setup·j4-race-hold·j4-race, 로컬만)"
        $UR = '00000000-0000-4000-8000-000000490041'
        [void](Invoke-Sql 'j4-race-setup.sql' @{} 'RACE_SETUP')
        $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir 'j4-race-hold.sql') -Vars @{ SEC = '10' } -AppName 'gtj4_race'
        Add-Fact 'X00' '첫 연결이 grant_admin(CR, UR, AR) 뒤 커밋 전 거래로 UR 계정 잠금(72001)을 쥠' 'true' ([string](Wait-AccountLock $UR)).ToLower()
        $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j4-race.sql')
        Add-SqlResults $r
        $h = Wait-Gt88Bg $bg
        Add-Fact 'X05' '첫 연결 정상 종료(부여 커밋, 종료 코드 0)·출력' "0|HOLD_GRANT|00000000-0000-4000-8000-000000495141|HOLD_DONE" "$($h.ExitCode)|$((@($h.Out) | Where-Object { $_ -match '^HOLD_' }) -join '|')"
    }

    if (-not $isCloud) {
        # ---- 로컬 시드(supabase/seed-centers.sql, 08:23): 두 센터와 설정, 두 수업 종류, 실행일(서버 한국 날짜) 다음 날 노출 회차
        "== 로컬 시드"
        Add-Fact 'SD01' '시드 센터 2곳(O2 로 05·11 동시 생성)·이름·설정' '바람 센터:10080/60/180/120/3,새봄 센터:10080/60/180/120/5' (Q1 @"
select string_agg(c.name || ':' || s.open_before_min || '/' || s.book_before_min || '/' || s.cancel_before_min || '/' || s.remind_before_min || '/' || s.wait_capacity,
                  ',' order by c.name collate "C") from app.centers c join app.center_settings s on s.center_id = c.id
 where c.id in ('$C1', '$C2');
"@)
        Add-Fact 'SD02' '시드 수업 종류 2개(C1)·회차 2개(노출, C1 설정으로 네 시각 계산)' '2|2|true' (Q1 @"
select (select count(*) from app.class_types where center_id = '$C1') || '|' ||
       (select count(*) from app.classes where center_id = '$C1' and is_visible) || '|' ||
       (select bool_and(opens_at = starts_at - interval '10080 minutes' and booking_closes_at = starts_at - interval '60 minutes'
                        and cancel_closes_at = starts_at - interval '180 minutes' and remind_at = starts_at - interval '120 minutes'
                        and wait_capacity = 5)::text from app.classes where center_id = '$C1');
"@)
        $tomorrow = (Get-Date).ToUniversalTime().AddHours(9).Date.AddDays(1).ToString('yyyy-MM-dd')
        $dbDay = Q1 "select ((now() at time zone 'Asia/Seoul')::date + 1)::text;"
        Add-Fact 'SD03' '시드 회차 시작 = db reset 실행일(서버 한국 날짜) 다음 날 19·20시(한국)' "$dbDay 19:00,$dbDay 20:00" (Q1 "select string_agg(to_char(starts_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'), ',' order by starts_at) from app.classes where center_id = '$C1';") "오늘 실행이면 $tomorrow"
        Add-Fact 'SD04' '시드 시험 정책(seed4_*) 잔여' '0' (Q1 "select count(*) from pg_policy where polname like 'seed4\_%';")
    }

    # ---- Data API
    "== Data API"
    $rid = [guid]::NewGuid().ToString()
    Add-Http 'R01' '05 토큰 없음(anon)' '401 42501' (Rpc 'search_centers' @{ query = $null })
    Add-Http 'R02' '09 토큰 없음(anon)' '401 42501' (Rpc 'list_my_centers' @{})
    Add-Http 'R03' 'X3 토큰 없음(anon)' '401 42501' (Rpc 'list_join_requests' @{ center_id = $rid })
    Add-Http 'R04' 'X3 인자 누락(center_id 없음): 함수 진입 전 거절' '404 PGRST202' (Rpc 'list_join_requests' @{})
    $x = Invoke-Gt8Http -Method GET -Url "$api/rest/v1/app_versions?select=platform" -Headers ($pub + @{ 'Accept-Profile' = 'public' })
    Add-Fact 'R05' '노출 스키마 힌트(api 외 프로필 요청)' "406|PGRST106|Only the following schemas are exposed: $Exposed" "$($x.Status)|$($x.Json.code)|$($x.Json.hint)"

    function Otp-Session { param([string]$Id, [string]$Phone, [string]$Who)
        Add-Http "${Id}a" "$Who A1 signInWithOtp(create_user=true)" '200' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $Phone; create_user = $true })
        $v = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $Phone; token = $otp[$Phone]; type = 'sms' }
        Add-Http "${Id}b" "$Who A2 verifyOtp(sms) → 세션" '200' $v
        $tok = [string]$v.Json.access_token
        [pscustomobject]@{ Token = $tok; U = (Uuid ([string](ConvertFrom-Gt8Jwt $tok).sub)) }
    }
    function Pw-Login { param([string]$Id, [string]$Phone, [string]$Pw, [string]$Who)
        $x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $Phone; password = $Pw }
        Add-Http $Id "$Who A3 비밀번호 로그인" '200' $x
        [string]$x.Json.access_token
    }
    function Status-List { param($R) ((@($R.Json.data) | ForEach-Object { "$($_.center_id.Substring(32)):$($_.status)" }) -join ',') }

    if (-not $isCloud) {
        # ---- 회원 E: A1 → A2 → A4 → 03(현행 시드 약관) → 등록 전 09·05(시드 센터)
        $e = Otp-Session 'RE0' $PE '회원 E'
        Add-Http 'RE0c' '회원 E A4 updateUser(password)' '200' (Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers (Auth-H $e.Token) -Body @{ password = (New-Gt8Password) })
        $TS = Uuid (Q1 "select id from app.terms where kind = 'service' and effective_at <= now() order by effective_at desc limit 1;")
        $TP = Uuid (Q1 "select id from app.terms where kind = 'privacy' and effective_at <= now() order by effective_at desc limit 1;")
        $TC = Uuid (Q1 "select id from app.terms where kind = 'center_share' and effective_at <= now() order by effective_at desc limit 1;")
        $x = Rpc 'complete_signup' @{ name = '이음'; birth_date = '2001-04-04'; gender = 'female'; term_ids = @($TS, $TP); request_id = [guid]::NewGuid().ToString() } $e.Token
        Add-Fact 'RE0d' '회원 E 03 가입(N)' 'OK' (Env-Of $x)
        $NE = Uuid ([string]$x.Json.data.member_id)
        $x = Rpc 'list_my_centers' @{} $e.Token
        Add-Fact 'RE1' '등록 전 E 의 09(08:23): active·requests 빈 배열, globalUnread false, today = 서버 한국 날짜' "OK|0|0|False|$(Kst-Today)" "$(Env-Of $x)|$(@($x.Json.data.active).Count)|$(@($x.Json.data.requests).Count)|$($x.Json.data.global_unread)|$($x.Json.data.today)"
        Add-Fact 'RE2' '09 최상위 키(startup-api-matrix.md:90)' 'active,global_unread,requests,today' (Keys-Of $x.Json.data)
        $x = Rpc 'search_centers' @{ query = $null } $e.Token
        $dbOrder = Q1 "select string_agg(right(id::text, 4) || ':none', ',' order by name collate ""C"", id) from app.centers;"
        Add-Fact 'RE3' 'E 의 05(query 생략): DB 전체 센터를 name COLLATE "C"·C 순, 모두 none' "OK|$dbOrder" "$(Env-Of $x)|$(Status-List $x)"
        $x = Rpc 'search_centers' @{ query = '새봄' } $e.Token
        $i0 = @($x.Json.data)[0]
        Add-Fact 'RE4' 'E 의 05(새봄): 시드 C1 한 건과 기본 정보·키(matrix:91)' "1|$C1|새봄 센터|시험로 1|02-000-0001|평일 06:00~22:00|시드 센터 1(로컬 시험용)|none|address,center_id,description,name,opening_hours,phone,status" "$(@($x.Json.data).Count)|$($i0.center_id)|$($i0.name)|$($i0.address)|$($i0.phone)|$($i0.opening_hours)|$($i0.description)|$($i0.status)|$(Keys-Of $i0)"
        $x = Rpc 'search_centers' @{ query = '없는센터-gtj4' } $e.Token
        Add-Fact 'RE5' 'E 의 05(일치 없음): 빈 성공' 'OK|0' "$(Env-Of $x)|$(@($x.Json.data).Count)"

        # ---- E 의 C1 pending 신청(시험 정책으로 커밋, 신청 함수는 작업 8) → 09 카드·05 상태
        [void](Invoke-Sql 'j4-http-fixture.sql' @{ N = $NE; C = $C1; T = $TC; J = $JE } 'FIXTURE_DONE')
        $x = Rpc 'list_my_centers' @{} $e.Token
        $card = @($x.Json.data.requests)[0]
        Add-Fact 'RE6' '신청 뒤 E 의 09: active 0, requests 카드(J·C·센터명·pending), 카드 키' "OK|0|1|$JE|$C1|새봄 센터|pending|center_id,join_request_id,name,status" "$(Env-Of $x)|$(@($x.Json.data.active).Count)|$(@($x.Json.data.requests).Count)|$($card.join_request_id)|$($card.center_id)|$($card.name)|$($card.status)|$(Keys-Of $card)"
        Add-Fact 'RE7' '신청 뒤 E 의 05(새봄) 상태 pending' 'pending' ([string](@((Rpc 'search_centers' @{ query = '새봄' } $e.Token).Json.data)[0].status))

        # ---- 관리자 G(관리 API 계정, 관리 표시): 부여 전 거절 → O3 부여 → X3 허용·타 센터 거절 → 표시 제거 → 회수 → Auth 삭제 거절
        $pwG = New-Gt8Password
        $x = Invoke-Adm -Method POST -Url "$api/auth/v1/admin/users" -Headers $adm -Body @{ phone = $PG; password = $pwG; phone_confirm = $true; app_metadata = @{ gym_admin = $true } }
        Add-Http 'RG0' '관리 API 관리자 계정 G 생성(관리 표시)' '200' $x
        $UG = Uuid ([string]$x.Json.id)
        $tG = Pw-Login 'RG1' $PG $pwG '관리자 G'
        Add-Fact 'RG2' '부여 전 G 의 X3(C1)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $C1 } $tG))
        $g = Invoke-Sql 'j4-http-admin.sql' @{ GRANT = '1'; C = $C1; U = $UG; A = $AG } 'ADMIN\|'
        Add-Fact 'RG3' 'O3 grant_admin(C1, G, AG) 커밋 → A' "ADMIN|$AG" (Line-Of $g 'ADMIN')
        $x = Rpc 'list_join_requests' @{ center_id = $C1 } $tG
        $it = @($x.Json.data)[0]
        $pvDb = Q1 "select encode(sha256(convert_to(jsonb_build_object('center_id', '$C1'::uuid, 'join_request_id', '$JE'::uuid, 'name', m.name, 'birth_date', to_char(m.birth_date, 'YYYY-MM-DD'), 'gender', m.gender, 'phone', m.phone)::text, 'UTF8')), 'hex') from app.members m where m.id = '$NE';"
        Add-Fact 'RG4' '부여 뒤 G 의 X3(C1): E 의 pending 한 건(동의 true·현재 프로필·번호)·profileVersion(서버 계산과 같음)·키' "OK|1|$JE|True|이음|2001-04-04|female|$PE|true|birth_date,consented,gender,join_request_id,name,phone,profile_version" "$(Env-Of $x)|$(@($x.Json.data).Count)|$($it.join_request_id)|$($it.consented)|$($it.name)|$($it.birth_date)|$($it.gender)|$($it.phone)|$(([string]($it.profile_version -ceq $pvDb)).ToLower())|$(Keys-Of $it)"
        Add-Fact 'RG5' 'G 의 X3(타 센터 C2, T05)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $C2 } $tG))
        Add-Fact 'RG6' 'G 의 X3(C NULL)' 'ERR:INVALID_INPUT:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $null } $tG))
        Add-Fact 'RG7' '관리자 전용 G 의 02·03(T01 관리자 가입 차단)' 'ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false' "$(Env-Of (Rpc 'signup_status' @{} $tG))|$(Env-Of (Rpc 'complete_signup' @{ name = '관리'; birth_date = '1990-01-01'; gender = 'male'; term_ids = @($TS, $TP); request_id = [guid]::NewGuid().ToString() } $tG))"
        Add-Fact 'RG8' '관리자 전용 G 의 05·09(회원 호출 거절)' 'ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false' "$(Env-Of (Rpc 'search_centers' @{ query = $null } $tG))|$(Env-Of (Rpc 'list_my_centers' @{} $tG))"
        Add-Http 'RG9' '관리 API 로 G 의 관리 표시 제거(app_metadata.gym_admin=false)' '200' (Invoke-Adm -Method PUT -Url "$api/auth/v1/admin/users/$UG" -Headers $adm -Body @{ app_metadata = @{ gym_admin = $false } })
        Add-Fact 'RGA' '표시 제거 뒤 관리 표시 미러 0행, 02 는 04 매핑으로 ACCESS_DENIED, X3(C1) 는 유효 A 로 허용' '0|ERR:ACCESS_DENIED:false|OK|1' "$(Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$UG';")|$(Env-Of (Rpc 'signup_status' @{} $tG))|$(Env-Of (Rpc 'list_join_requests' @{ center_id = $C1 } $tG))|$(@((Rpc 'list_join_requests' @{ center_id = $C1 } $tG).Json.data).Count)"
        $g = Invoke-Sql 'j4-http-admin.sql' @{ GRANT = '0'; C = $C1; U = $UG; A = $AG } 'ADMIN\|'
        Add-Fact 'RGB' 'O3 revoke_admin(C1, AG) 커밋 → A' "ADMIN|$AG" (Line-Of $g 'ADMIN')
        Add-Fact 'RGC' '회수 뒤 G(관리 표시 없음, 회수된 매핑만): X3(C1) ACCESS_DENIED, 02 ACCESS_DENIED(결정 4)' 'ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false' "$(Env-Of (Rpc 'list_join_requests' @{ center_id = $C1 } $tG))|$(Env-Of (Rpc 'signup_status' @{} $tG))"
        Add-Http 'RGD' '04 가 참조하는 계정 G 의 관리 API 삭제(31 CASCADE 가 04 RESTRICT 에 막힘, 08:71)' '500 23503' (Invoke-Adm -Method DELETE -Url "$api/auth/v1/admin/users/$UG" -Headers $adm)
        Add-Fact 'RGE' '삭제 실패 뒤 G 의 계정·31·04 유지' '1|1|1' "$(Q1 "select count(*) from auth.users where id = '$UG';")|$(Q1 "select count(*) from private.accounts where auth_user_id = '$UG';")|$(Q1 "select count(*) from app.center_admins where auth_user_id = '$UG';")"

        # ---- 미완료 F: 05·09 SIGNUP_INCOMPLETE, X3 ACCESS_DENIED, 02 false(매핑 없음 → 정상)
        $f = Otp-Session 'RF0' $PF '미완료 F'
        Add-Fact 'RF1' '미완료 F 의 05·09(T01 검색 거절)' 'ERR:SIGNUP_INCOMPLETE:false|ERR:SIGNUP_INCOMPLETE:false' "$(Env-Of (Rpc 'search_centers' @{ query = $null } $f.Token))|$(Env-Of (Rpc 'list_my_centers' @{} $f.Token))"
        Add-Fact 'RF2' '미완료 F 의 X3(C1)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $C1 } $f.Token))
        Add-Fact 'RF3' '04 매핑 없는 미완료 F 의 02(정상 false)' 'false' ([string]((Rpc 'signup_status' @{} $f.Token).Json.data.registered)).ToLower()
        Add-Fact 'RF4' '회원 E 의 X3(C1)(회원은 관리자 호출 불가)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $C1 } $e.Token))
        # ---- 종료 세션
        Add-Http 'RE8' '회원 E 로그아웃(local)' '204' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers (Auth-H $e.Token))
        Add-Fact 'RE9' '종료된 세션의 옛 JWT 로 05·09' 'ERR:SESSION_INVALID:false|ERR:SESSION_INVALID:false' "$(Env-Of (Rpc 'search_centers' @{ query = $null } $e.Token))|$(Env-Of (Rpc 'list_my_centers' @{} $e.Token))"
    } else {
        # ---- 클라우드 A(미완료): 05·09 SIGNUP_INCOMPLETE, X3 ACCESS_DENIED, 02 false
        $f = Otp-Session 'RF0' $PF '시험 번호 A(미완료)'
        Add-Fact 'RF1' '미완료 A 의 05·09(T01 검색 거절)' 'ERR:SIGNUP_INCOMPLETE:false|ERR:SIGNUP_INCOMPLETE:false' "$(Env-Of (Rpc 'search_centers' @{ query = $null } $f.Token))|$(Env-Of (Rpc 'list_my_centers' @{} $f.Token))"
        Add-Fact 'RF2' '미완료 A 의 X3(임의 C)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $rid } $f.Token))
        Add-Fact 'RF3' '04 매핑 없는 미완료 A 의 02(정상 false)' 'false' ([string]((Rpc 'signup_status' @{} $f.Token).Json.data.registered)).ToLower()
        # ---- 클라우드 B: 인증 뒤 관리 표시(관리자 전용)의 05·09·02·03·X3
        $b = Otp-Session 'RB0' $PE '시험 번호 B'
        Add-Http 'RB1' '관리 API 로 B 에 관리 표시(app_metadata.gym_admin=true)' '200' (Invoke-Adm -Method PUT -Url "$api/auth/v1/admin/users/$($b.U)" -Headers $adm -Body @{ app_metadata = @{ gym_admin = $true } })
        Add-Fact 'RB2' '관리자 전용 B 의 05·09' 'ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false' "$(Env-Of (Rpc 'search_centers' @{ query = $null } $b.Token))|$(Env-Of (Rpc 'list_my_centers' @{} $b.Token))"
        Add-Fact 'RB3' '관리자 전용 B 의 02·03(T01 관리자 가입 차단)' 'ERR:ACCESS_DENIED:false|ERR:ACCESS_DENIED:false' "$(Env-Of (Rpc 'signup_status' @{} $b.Token))|$(Env-Of (Rpc 'complete_signup' @{ name = '관리'; birth_date = '1990-01-01'; gender = 'male'; term_ids = @([guid]::NewGuid().ToString(), [guid]::NewGuid().ToString()); request_id = [guid]::NewGuid().ToString() } $b.Token))"
        Add-Fact 'RB4' '04 없는 관리자 전용 B 의 X3(임의 C)' 'ERR:ACCESS_DENIED:false' (Env-Of (Rpc 'list_join_requests' @{ center_id = $rid } $b.Token))
        Add-Http 'RF4' 'A 로그아웃(local)' '204' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers (Auth-H $f.Token))
        Add-Fact 'RF5' '종료된 세션의 옛 JWT 로 05·09' 'ERR:SESSION_INVALID:false|ERR:SESSION_INVALID:false' "$(Env-Of (Rpc 'search_centers' @{ query = $null } $f.Token))|$(Env-Of (Rpc 'list_my_centers' @{} $f.Token))"
    }
} finally {
    if (-not $Keep) {
        try {
            $cln1 = Invoke-Sql 'j4-cleanup.sql' $cleanVars 'LEFT\|'
            Add-Fact 'Z01' '끝 정리 뒤 남은 시험 계정·01·04·06·07·08·21·시험 센터·시험 객체' $leftExpect (Line-Of $cln1 'LEFT')
        } catch { Add-Fact 'Z01' '끝 정리' 'ok' "실패: $($_.Exception.Message)" }
        try { if ($isCloud) {
            Add-Fact 'Z02' '클라우드 05·04·11·12·13·06·07·08·21·01·02·03·25 행 수(남기지 않음)' '0|0|0|0|0|0|0|0|0|0|0|0|0' (Q1 @"
select (select count(*) from app.centers) || '|' || (select count(*) from app.center_admins) || '|' || (select count(*) from app.center_settings) || '|' ||
       (select count(*) from app.class_types) || '|' || (select count(*) from app.classes) || '|' || (select count(*) from app.join_requests) || '|' ||
       (select count(*) from app.center_consents) || '|' || (select count(*) from app.center_members) || '|' || (select count(*) from app.notifications) || '|' ||
       (select count(*) from app.members) || '|' || (select count(*) from app.terms) || '|' || (select count(*) from app.term_acceptances) || '|' ||
       (select count(*) from app.command_results);
"@)
        } else {
            Add-Fact 'Z02' '로컬 시드 센터·설정·종류·회차 유지(정리가 시드를 지우지 않음)' '2|2|2|2' "$(Q1 "select count(*) from app.centers where id in ('$C1', '$C2');")|$(Q1 "select count(*) from app.center_settings where center_id in ('$C1', '$C2');")|$(Q1 "select count(*) from app.class_types where center_id = '$C1';")|$(Q1 "select count(*) from app.classes where center_id = '$C1';")"
        } } catch { Add-Fact 'Z02' '끝 행 수 확인' 'ok' "실패: $($_.Exception.Message)" }
    }
    foreach ($v in 'true', 'false') {
        $rs = @($roles | Where-Object { $prev[$_] -eq $v })
        if ($rs) { Set-SetOption $rs $v }
    }
}
$after = Get-MemberState
Add-Fact 'G02' 'SET 창을 닫은 뒤 postgres→gym_* 21개 구성원(G01 과 같아야 함)' 'idle' $(if (Same-Set $after $memberIdle) { 'idle' } else { $after })
"== 요약"
Write-Gt8Results $sqlChecks | Select-Object -Last 1
Write-Gt8HttpResults $checks | Select-Object -Last 1
Exit-Gt8Results $sqlChecks $checks
