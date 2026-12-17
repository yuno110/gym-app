# 8단계 여정 작업 6(업무 거래 기반) 실행기(로컬·개발 클라우드)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-6\run.ps1 -Target local
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-6\run.ps1 -Target cloud -EnvFile .env.cloud
# 순서: G01 구성원 옵션(23개 역할, 평소 INHERIT·SET FALSE) → 시험 도구 SET 창 열기 → 정리 → 확장 상태(읽기 전용, 기록용 INFO)
#       → SQL 시험(j6-checks.sql: C·P·N·D·X·L·E·W·T·K, 한 거래 롤백) → 권한 최소성 탐침(j6-privprobe.sql: WP)
#       → [로컬] 두 회원 가입·32 등록·커밋 업무 거래(동시 확정·실패 롤백)·X8 원 세션 복구(실제 OTP·JWT) → Data API 거절 경로
#       → 정리 → SET 창 닫기 → G02
# 클라우드: 지울 수 없는 행을 커밋하지 않는다(오케스트레이터 결정 2026-12-18 쟁점 5, 작업 4 결정 3 과 같음).
#   SQL 은 모두 롤백 거래(시험 전용 실행 역할 gtj6_exec 도 거래 안에서만), 실제 JWT 는 행이 필요 없는 경로만(미완료 회원의 32·X8,
#   토큰 없음, 노출 스키마). 두 회원의 실제 HTTP 32 등록과 커밋 업무 거래는 로컬만. 끝에 새 표 행 수·gtj6 역할 0 을 확인한다.
# 출력: PASS/FAIL 판정 줄. 키·토큰·암호·번호·OTP 값과 사용자 ID 는 출력하지 않는다(INFO 줄은 확장 이름·버전·시간대만).
# 종료 코드: 기대와 다른 판정이 있으면 1(lib.ps1 Exit-Gt8Results).
# 로컬 시험 OTP 번호(config.jsonc test_otp 의 …0007·…0008)는 실행마다 한 번씩 발송하므로 60초 안에 다시 돌리지 않는다.
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [string]$Exposed = 'api',
    [switch]$Keep,
    [switch]$SkipProbe,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneH = '821000000007',   # 로컬 회원 H(시험 OTP)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$LocalPhoneK = '821000000008'    # 로컬 회원 K(시험 OTP)
)
. (Join-Path $PSScriptRoot '..\8-8-cloud\lib88.ps1')
if ($EnvFile) { Import-Gt88EnvFile $EnvFile }
$T = Get-Gt88Target $Target
$dir = $PSScriptRoot
$repo = (Resolve-Path (Join-Path $dir '..\..\..')).Path
$api = $T.ApiUrl
$pub = @{ apikey = $T.Publishable }
$isCloud = ($Target -eq 'cloud')
if (-not $isCloud) {
    $cfg = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repo 'supabase\config.jsonc')
    $otp = @{}
    foreach ($m in [regex]::Matches(([regex]::Match($cfg, '"test_otp"\s*:\s*\{([^}]*)\}').Groups[1].Value), '"(\d+)"\s*:\s*"(\d+)"')) { $otp[$m.Groups[1].Value] = $m.Groups[2].Value }
    foreach ($p in $LocalPhoneH, $LocalPhoneK) { if (-not $otp.ContainsKey($p)) { throw 'config.jsonc test_otp 에 로컬 시험 번호가 없음' } }
    $PH = $LocalPhoneH; $PK = $LocalPhoneK
} else {
    $otp = @{ $T.PhoneA = $T.Otp; $T.PhoneB = $T.Otp }
    $PH = $T.PhoneA; $PK = $T.PhoneB   # 클라우드: A 는 미완료(01 없음)로만 쓴다
}
$cleanVars = @{ PH = $PH; PK = $PK }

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
function Auth-H { param([string]$Token) $pub + @{ Authorization = "Bearer $Token" } }
function Line-Of { param($R, [string]$Prefix) [string](($R.Out | Where-Object { $_ -like "$Prefix|*" }) | Select-Object -First 1) }

# ---- 구성원 옵션(23개 역할). 평소 상태: 역할마다 행 2개(자동 ADMIN 행 + 명시 행), INHERIT·SET 모두 FALSE
$roles = @('gym_actor_check', 'gym_admin_flag_mirror', 'gym_admin_grant', 'gym_admin_read', 'gym_center_provision', 'gym_deploy',
           'gym_device_write', 'gym_incomplete_cleanup', 'gym_member_read', 'gym_member_write', 'gym_notify', 'gym_op_admin', 'gym_op_center',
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
Add-Fact 'G01' 'postgres→gym_* 23개 구성원(평소 모두 FALSE, 배포 뒤 pg_auth_members)' 'idle' $(if (Same-Set $before $memberIdle) { 'idle' } else { $before })

$prev = Get-SetOptions
foreach ($r in $roles) { if (-not $prev.ContainsKey($r)) { throw "postgres 의 $r 명시 구성원 행이 없음(마이그레이션 상태 확인 필요)" } }
$leftExpect = 'LEFT|users=0 members=0 centers=0 passes=0 bookings=0 devices=0 outbox_orphan=0 notifications_orphan=0 accounts_orphan=0 test_objects=0 mirror_diff=admin_flag:0:0,session:0:0'
try {
    Set-SetOption $roles 'true'
    $cln0 = Invoke-Sql 'j6-cleanup.sql' $cleanVars 'LEFT\|'
    Add-Fact 'Z00' '시작 정리 뒤 남은 시험 계정·01·05·14·17·23·24·21·시험 객체' $leftExpect (Line-Of $cln0 'LEFT')

    # ---- 확장 상태(읽기 전용, 결정 2·3 인계용. 판정 아님)
    "== 확장 상태(읽기 전용)"
    foreach ($l in (Q "select 'INFO|ext|' || name || '|installed=' || coalesce(installed_version, '-') || '|default=' || default_version from pg_available_extensions where name in ('pg_cron', 'pg_net') order by name;")) { $l }
    "INFO|cron.timezone|" + (Q1 "select coalesce(current_setting('cron.timezone', true), '(설정 없음)');")
    "INFO|preload_pg_cron|" + (Q1 "select (current_setting('shared_preload_libraries') ~ 'pg_cron')::text;")

    # ---- SQL 시험
    "== SQL 시험(j6-checks.sql: C·P·N·D·X·L·E·W·T·K)"
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j6-checks.sql')
    Add-SqlResults $r
    if (-not $SkipProbe) {
        "== 권한 최소성 탐침(j6-privprobe.sql)"
        $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j6-privprobe.sql')
        Add-SqlResults $r
        $script:probeLines = @($r.Out | Where-Object { $_ -like 'PROBE|*' })
    }

    # ---- Data API(행이 필요 없는 경로: 양쪽)
    "== Data API"
    $rid = [guid]::NewGuid().ToString()
    Add-Http 'R01' '32 토큰 없음(anon)' '401 42501' (Rpc 'register_device' @{ token = 'ExponentPushToken[gtj6-anon]'; platform = 'ios'; reset = $false; request_id = $rid })
    Add-Http 'R02' '32 인자 누락(reset 없음): 함수 진입 전 거절' '404 PGRST202' (Rpc 'register_device' @{ token = 'ExponentPushToken[gtj6-anon]'; platform = 'ios'; request_id = $rid })
    $x = Invoke-Gt8Http -Method GET -Url "$api/rest/v1/passes?select=id" -Headers ($pub + @{ 'Accept-Profile' = 'app' })
    Add-Fact 'R03' '14~24 가 있는 app 스키마 직접 요청(노출 스키마 api 만)' "406|PGRST106|Only the following schemas are exposed: $Exposed" "$($x.Status)|$($x.Json.code)|$($x.Json.hint)"
    $x = Invoke-Gt8Http -Method GET -Url "$api/rest/v1/push_devices?select=token" -Headers $pub
    Add-Fact 'R04' 'api 스키마에 23 이 없음(표 경로 404 또는 42P01 계열)' 'true' ([string]($x.Status -ge 400)).ToLower() "HTTP $($x.Status)"

    function Otp-Session { param([string]$Id, [string]$Phone, [string]$Who)
        Add-Http "${Id}a" "$Who A1 signInWithOtp(create_user=true)" '200' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $Phone; create_user = $true })
        $v = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $Phone; token = $otp[$Phone]; type = 'sms' }
        Add-Http "${Id}b" "$Who A2 verifyOtp(sms) → 세션" '200' $v
        $tok = [string]$v.Json.access_token
        $c = ConvertFrom-Gt8Jwt $tok
        [pscustomobject]@{ Token = $tok; U = (Uuid ([string]$c.sub)); S = (Uuid ([string]$c.session_id)) }
    }

    if (-not $isCloud) {
        # ---- 두 회원 H·K: A1 → A2 → A4 → 03(현행 시드 약관)
        $TS = Uuid (Q1 "select id from app.terms where kind = 'service' and effective_at <= now() order by effective_at desc limit 1;")
        $TP = Uuid (Q1 "select id from app.terms where kind = 'privacy' and effective_at <= now() order by effective_at desc limit 1;")
        $mem = @{}
        foreach ($w in @(@('H', $PH), @('K', $PK))) {
            $s = Otp-Session "RS$($w[0])0" $w[1] "회원 $($w[0])"
            $pw = New-Gt8Password
            Add-Http "RS$($w[0])1" "회원 $($w[0]) A4 updateUser(password)" '200' (Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers (Auth-H $s.Token) -Body @{ password = $pw })
            $x = Rpc 'complete_signup' @{ name = "회원$($w[0])"; birth_date = '2001-05-05'; gender = 'female'; term_ids = @($TS, $TP); request_id = [guid]::NewGuid().ToString() } $s.Token
            Add-Fact "RS$($w[0])2" "회원 $($w[0]) 03 가입(N)" 'OK' (Env-Of $x)
            $s | Add-Member -NotePropertyName N -NotePropertyValue (Uuid ([string]$x.Json.data.member_id))
            $s | Add-Member -NotePropertyName Pw -NotePropertyValue $pw
            $mem[$w[0]] = $s
        }
        $H = $mem['H']; $K = $mem['K']
        [void](Invoke-Sql 'j6-http-fixture.sql' @{ NH = $H.N; NK = $K.N } 'FIXTURE_DONE')
        $CF = '00000000-0000-4000-8000-00000069f001'
        function Counts { param([string]$N)
            Q1 @"
select (select remaining_uses from app.passes p join app.center_members m on m.center_id = p.center_id and m.id = p.center_member_id where p.center_id = '$CF' and m.member_id = '$N')
  || '|' || (select count(*) from app.bookings b join app.center_members m on m.center_id = b.center_id and m.id = b.center_member_id where b.center_id = '$CF' and m.member_id = '$N')
  || '|' || (select count(*) from app.pass_ledger l join app.passes p on p.id = l.pass_id join app.center_members m on m.center_id = p.center_id and m.id = p.center_member_id where l.center_id = '$CF' and m.member_id = '$N' and l.kind = 'debit')
  || '|' || (select count(*) from app.booking_events e join app.center_members m on m.center_id = e.center_id and m.id = e.center_member_id where e.center_id = '$CF' and m.member_id = '$N')
  || '|' || (select count(*) from app.notifications where member_id = '$N' and center_id = '$CF')
  || '|' || (select count(*) from app.push_outbox where member_id = '$N');
"@
        }
        Add-Fact 'RT0' '준비(커밋): H·K 각 권 잔여 10·예약 0·차감 0·사건 0·21 0·24 0' '10|0|0|0|0|0 / 10|0|0|0|0|0' "$(Counts $H.N) / $(Counts $K.N)"

        # ---- 미등록 시 발송 대기 0건(08:25): H 가 기기 등록 전 예약 → 21 한 건, 24 0건
        $BH1 = '00000000-0000-4000-8000-00000069f101'
        [void](Invoke-Sql 'j6-tx.sql' @{ NS = $H.N; BS = $BH1; L = '00000000-0000-4000-8000-00000069f041'; FAIL = '0' } 'TX_DONE')
        Add-Fact 'RT1' 'H 의 기기 등록 전 업무 거래(별도 연결 커밋, 또 다른 연결에서 읽음): 잔여 9·예약 1·차감 1·사건 1·21 1·24 0(미등록 0건)' '9|1|1|1|1|0' (Counts $H.N)

        # ---- 32: 두 회원이 각자 유효 세션에서 등록(07:267)
        $RH1 = [guid]::NewGuid().ToString(); $RK1 = [guid]::NewGuid().ToString()
        $TH = 'ExponentPushToken[gtj6-http-h]'; $TK = 'ExpoPushToken[gtj6-http-k]'
        $x = Rpc 'register_device' @{ token = $TH; platform = 'ios'; reset = $false; request_id = $RH1 } $H.Token
        Add-Fact 'RD1' 'H 32(ios, reset=false) → V(UUID)' 'OK|true' "$(Env-Of $x)|$(([string]([string]$x.Json.data.device_id -match '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')).ToLower())"
        $VH = Uuid ([string]$x.Json.data.device_id)
        $x = Rpc 'register_device' @{ token = $TK; platform = 'android'; reset = $false; request_id = $RK1 } $K.Token
        Add-Fact 'RD2' 'K 32(android, reset=false) → V' 'OK' (Env-Of $x)
        $VK = Uuid ([string]$x.Json.data.device_id)
        Add-Fact 'RD3' '23 한 행씩: 각 회원의 JWT session_id·토큰 종류 expo·플랫폼(서버가 N·S 를 결정)' 'H:true:expo:ios|K:true:expo:android' "H:$(Q1 "select (member_id = '$($H.N)' and session_id = '$($H.S)')::text || ':' || token_kind || ':' || platform from app.push_devices where id = '$VH';")|K:$(Q1 "select (member_id = '$($K.N)' and session_id = '$($K.S)')::text || ':' || token_kind || ':' || platform from app.push_devices where id = '$VK';")"
        Add-Fact 'RD4' '25 결과(register_device·OK·result_ref = V, 해시 32바이트)' 'true|true' "$(Q1 "select (result_code = 'OK' and result_ref = '$VH' and octet_length(input_hash) = 32)::text from app.command_results where actor_kind = 'member' and actor_id = '$($H.N)' and operation = 'register_device' and request_id = '$RH1';")|$(Q1 "select (result_code = 'OK' and result_ref = '$VK')::text from app.command_results where actor_kind = 'member' and actor_id = '$($K.N)' and operation = 'register_device' and request_id = '$RK1';")"

        # ---- 업무 거래 동시 커밋(두 회원 한 거래): 원장·사건·내역·발송 대기가 함께 보이고 적격 기기당 24 한 건
        $BH2 = '00000000-0000-4000-8000-00000069f102'; $BK2 = '00000000-0000-4000-8000-00000069f202'
        [void](Invoke-Sql 'j6-tx.sql' @{ NS = "$($H.N):$($K.N)"; BS = "${BH2}:${BK2}"; L = '00000000-0000-4000-8000-00000069f042'; FAIL = '0' } 'TX_DONE')
        Add-Fact 'RT2' '두 회원 업무 거래 커밋 뒤(별도 연결에서 읽음): H 잔여 8·예약 2·차감 2·사건 2·21 2·24 1 / K 잔여 9·예약 1·차감 1·사건 1·21 1·24 1' '8|2|2|2|2|1 / 9|1|1|1|1|1' "$(Counts $H.N) / $(Counts $K.N)"
        Add-Fact 'RT3' '적격 기기당 한 건: 새 booked 21 마다 24 한 건, 기기는 각자 V(pending·시도 0)' "H:1:true|K:1:true" "H:$(Q1 "select count(*) || ':' || bool_and(o.device_id = '$VH' and o.status = 'pending' and o.attempts = 0)::text from app.push_outbox o join app.notifications f on f.id = o.notification_id where f.event_key = 'booked:$BH2';")|K:$(Q1 "select count(*) || ':' || bool_and(o.device_id = '$VK' and o.status = 'pending' and o.attempts = 0)::text from app.push_outbox o join app.notifications f on f.id = o.notification_id where f.event_key = 'booked:$BK2';")"
        $BH3 = '00000000-0000-4000-8000-00000069f103'; $BK3 = '00000000-0000-4000-8000-00000069f203'
        $fx = Invoke-Gt88Psql -T $T -File (Join-Path $dir 'j6-tx.sql') -Vars @{ NS = "$($H.N):$($K.N)"; BS = "${BH3}:${BK3}"; L = '00000000-0000-4000-8000-00000069f043'; FAIL = '1' }
        $hasGt = [bool](@($fx.Err) | Where-Object { $_ -match 'GT599' })
        Add-Fact 'RT4' '실패 주입 업무 거래(업무 끝 오류): psql 종료 코드 3·GT599, TX_DONE 없음' "3|true|false" "$($fx.ExitCode)|$(([string]$hasGt).ToLower())|$(([string](@($fx.Out) -contains 'TX_DONE')).ToLower())"
        Add-Fact 'RT5' '실패 뒤(별도 연결): 두 회원의 잔여·예약·차감·사건·21·24 모두 RT2 와 같음, 실패 거래의 예약 행 0' '8|2|2|2|2|1 / 9|1|1|1|1|1|0' "$(Counts $H.N) / $(Counts $K.N)|$(Q1 "select count(*) from app.bookings where id in ('$BH3', '$BK3');")"

        # ---- X8 원 세션 복구(07:65·284): 원 S 의 X8 은 DONE V, 같은 회원의 다른 S 는 REQUEST_CONFLICT
        $in = @{ token = $TH; platform = 'ios'; reset = $false }
        $x = Rpc 'get_command_result' @{ operation = 'register_device'; request_id = $RH1; center_id = $null; input = $in } $H.Token
        Add-Fact 'RX1' 'H 원 세션 X8(register_device,R,null,{token,platform,reset}) → DONE {device_id: V}(값은 등록 V 와 같은지만)' 'OK|DONE|true' "$(Env-Of $x)|$($x.Json.data.state)|$(([string]([string]$x.Json.data.result.device_id -ceq $VH)).ToLower())"
        $x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $PH; password = $H.Pw }
        Add-Http 'RX2' 'H A3 비밀번호 로그인(둘째 세션)' '200' $x
        $H2tok = [string]$x.Json.access_token
        $H2S = Uuid ([string](ConvertFrom-Gt8Jwt $H2tok).session_id)
        Add-Fact 'RX3' '둘째 세션은 원 세션과 다름' 'true' ([string]($H2S -ne $H.S)).ToLower()
        Add-Fact 'RX4' '다른 세션의 같은 R·입력 X8 → REQUEST_CONFLICT(검증한 S 가 해시에 들어감)' 'ERR:REQUEST_CONFLICT:false' (Env-Of (Rpc 'get_command_result' @{ operation = 'register_device'; request_id = $RH1; center_id = $null; input = $in } $H2tok))
        Add-Fact 'RX5' '다른 세션의 같은 R·입력 32 재전송 → REQUEST_CONFLICT, 23 그대로' 'ERR:REQUEST_CONFLICT:false|1' "$(Env-Of (Rpc 'register_device' @{ token = $TH; platform = 'ios'; reset = $false; request_id = $RH1 } $H2tok))|$(Q1 "select count(*) from app.push_devices where member_id = '$($H.N)';")"
        $at0 = Q1 "select registered_at::text from app.push_devices where id = '$VH';"
        $x = Rpc 'register_device' @{ token = $TH; platform = 'ios'; reset = $false; request_id = $RH1 } $H.Token
        Add-Fact 'RX6' '원 세션의 같은 R·입력 32 재전송 → 같은 V, 등록 시각 그대로(교체 재실행 없음)' 'OK|true|true' "$(Env-Of $x)|$(([string]([string]$x.Json.data.device_id -ceq $VH)).ToLower())|$(([string]((Q1 "select registered_at::text from app.push_devices where id = '$VH';") -ceq $at0)).ToLower())"

        # ---- 교체와 인계(05:290): reset=true 는 새 V·옛 V 와 종속 24 삭제·21 유지, 다른 회원의 같은 토큰 등록은 인계
        $x = Rpc 'register_device' @{ token = $TH; platform = 'ios'; reset = $true; request_id = [guid]::NewGuid().ToString() } $H.Token
        $VH2 = Uuid ([string]$x.Json.data.device_id)
        Add-Fact 'RX7' 'H 원 세션 reset=true → 새 V, 옛 V·종속 24 삭제, 21 유지' "OK|true|0|0|2" "$(Env-Of $x)|$(([string]($VH2 -ne $VH)).ToLower())|$(Q1 "select count(*) from app.push_devices where id = '$VH';")|$(Q1 "select count(*) from app.push_outbox where device_id = '$VH';")|$(Q1 "select count(*) from app.notifications where member_id = '$($H.N)' and center_id = '$CF';")"
        $x = Rpc 'register_device' @{ token = $TH; platform = 'android'; reset = $false; request_id = [guid]::NewGuid().ToString() } $K.Token
        $VK2 = Uuid ([string]$x.Json.data.device_id)
        Add-Fact 'RX8' 'K 가 H 의 토큰 등록(인계): H 의 행과 K 의 옛 행(같은 N·S) 삭제, K 에 새 V 한 건, K 의 옛 24 삭제' "OK|0|1|true|0" "$(Env-Of $x)|$(Q1 "select count(*) from app.push_devices where member_id = '$($H.N)';")|$(Q1 "select count(*) from app.push_devices where member_id = '$($K.N)';")|$(Q1 "select (token = '$TH' and session_id = '$($K.S)')::text from app.push_devices where id = '$VK2';")|$(Q1 "select count(*) from app.push_outbox where device_id = '$VK';")"
        Add-Fact 'RX9' 'Expo 형식이 아닌 토큰(demo-token) → INVALID_INPUT' 'ERR:INVALID_INPUT:false' (Env-Of (Rpc 'register_device' @{ token = 'demo-token'; platform = 'ios'; reset = $false; request_id = [guid]::NewGuid().ToString() } $H.Token))
        Add-Http 'RXA' 'K 로그아웃(local)' '204' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers (Auth-H $K.Token))
        Add-Fact 'RXB' '종료된 세션의 옛 JWT 로 32 → SESSION_INVALID, 그 세션의 기기는 발송 대상 아님' 'ERR:SESSION_INVALID:false|false' "$(Env-Of (Rpc 'register_device' @{ token = $TK; platform = 'ios'; reset = $false; request_id = [guid]::NewGuid().ToString() } $K.Token))|$(Q1 "set role gym_actor_check; select private.member_session_valid('$($K.N)', '$($K.S)')::text;")"
    } else {
        # ---- 클라우드 A(미완료, 01 없음): 32·X8 은 SIGNUP_INCOMPLETE, 행 없음
        $a = Otp-Session 'RC0' $PH '시험 번호 A(미완료)'
        Add-Fact 'RC1' '미완료 A 의 32·X8(register_device) → SIGNUP_INCOMPLETE' 'ERR:SIGNUP_INCOMPLETE:false|ERR:SIGNUP_INCOMPLETE:false' "$(Env-Of (Rpc 'register_device' @{ token = 'ExponentPushToken[gtj6-cloud]'; platform = 'ios'; reset = $false; request_id = $rid } $a.Token))|$(Env-Of (Rpc 'get_command_result' @{ operation = 'register_device'; request_id = $rid; center_id = $null; input = @{ token = 'ExponentPushToken[gtj6-cloud]'; platform = 'ios'; reset = $false } } $a.Token))"
        Add-Http 'RC2' 'A 로그아웃(local)' '204' (Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers (Auth-H $a.Token))
        Add-Fact 'RC3' '종료된 세션의 옛 JWT 로 32 → SESSION_INVALID' 'ERR:SESSION_INVALID:false' (Env-Of (Rpc 'register_device' @{ token = 'ExponentPushToken[gtj6-cloud]'; platform = 'ios'; reset = $false; request_id = $rid } $a.Token))
    }
} finally {
    if (-not $Keep) {
        try {
            $cln1 = Invoke-Sql 'j6-cleanup.sql' $cleanVars 'LEFT\|'
            Add-Fact 'Z01' '끝 정리 뒤 남은 시험 계정·01·05·14·17·23·24·21·시험 객체' $leftExpect (Line-Of $cln1 'LEFT')
        } catch { Add-Fact 'Z01' '끝 정리' 'ok' "실패: $($_.Exception.Message)" }
        try {
            $rows = Q1 @"
select (select count(*) from app.passes) || '|' || (select count(*) from app.pass_class_types) || '|' || (select count(*) from app.pass_holds) || '|' ||
       (select count(*) from app.bookings) || '|' || (select count(*) from app.booking_events) || '|' || (select count(*) from app.pass_ledger) || '|' ||
       (select count(*) from app.notification_preferences) || '|' || (select count(*) from app.push_devices) || '|' || (select count(*) from app.push_outbox) || '|' ||
       (select count(*) from pg_roles where rolname like 'gtj6\_%');
"@
            Add-Fact 'Z02' '새 표 9개 행 수와 시험 역할 gtj6_* 수(남기지 않음)' '0|0|0|0|0|0|0|0|0|0' $rows
        } catch { Add-Fact 'Z02' '끝 행 수 확인' 'ok' "실패: $($_.Exception.Message)" }
    }
    foreach ($v in 'true', 'false') {
        $rs = @($roles | Where-Object { $prev[$_] -eq $v })
        if ($rs) { Set-SetOption $rs $v }
    }
}
$after = Get-MemberState
Add-Fact 'G02' 'SET 창을 닫은 뒤 postgres→gym_* 23개 구성원(G01 과 같아야 함)' 'idle' $(if (Same-Set $after $memberIdle) { 'idle' } else { $after })
"== 요약"
Write-Gt8Results $sqlChecks | Select-Object -Last 1
Write-Gt8HttpResults $checks | Select-Object -Last 1
if ($script:probeLines) { "== 탐침 상세"; $script:probeLines }
Exit-Gt8Results $sqlChecks $checks
