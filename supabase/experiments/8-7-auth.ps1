# 8-7 Auth 실험 실행기 (로컬 전용)
# 사용: 저장소 루트에서 로컬 스택을 띄운 뒤
#   powershell -ExecutionPolicy Bypass -File supabase\experiments\8-7-auth.ps1 [-Keep] [-LogDir <경로>] [-PhoneB <가짜 번호>] [-PhoneX <가짜 번호>]
# 순서: 정리 → DB 준비·정적 확인 → 공개 가입 → A1·A2·갱신·A4·A3 → 세션 조합 → 원행 잠금 경합
#       → 60초 재요청 → 비밀번호 변경과 옛 세션 → 번호 변경 동기화 → 로그아웃·삭제 → 정리
# 출력: PASS/FAIL 판정과 amr 종류·경과 초. 키·토큰·암호·번호·OTP 값과 사용자 ID 는 출력하지 않는다.
# 주의: 문자 발송 한도(시간당 30건)와 로그인·검증 한도(5분당 30건)를 쓰므로 연속 재실행은 피한다.
param(
    [switch]$Keep,
    [string]$LogDir = (Join-Path $env:TEMP 'gt8-logs'),
    # 관리 API 로 만드는 두 번째 계정의 가짜 번호, 번호 변경 시험용 가짜 번호. 정리 스크립트에도 넘긴다.
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneB = '821000000087',
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneX = '821000000088'
)
. (Join-Path $PSScriptRoot 'lib.ps1')
$ctx = Get-Gt8Context
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$api = $ctx.ApiUrl
$pub = @{ apikey = $ctx.Publishable }
$adm = @{ apikey = $ctx.Secret }
$ver = @{ 'X-Supabase-Api-Version' = '2024-01-01' }

$cfg = Get-Content -Raw -Encoding UTF8 -LiteralPath 'supabase\config.jsonc'
$tm = [regex]::Match($cfg, '"test_otp"\s*:\s*\{\s*"(\d+)"\s*:\s*"(\d+)"')
if (-not $tm.Success) { throw 'config.jsonc 에서 test_otp 첫 항목을 찾지 못함' }
$T = $tm.Groups[1].Value          # 시험 번호(고정 코드 대상, config.jsonc 에서 읽음)
$CODE = $tm.Groups[2].Value       # 고정 코드
if ($T -notmatch '^8210[0-9]{8}$') { throw 'config.jsonc 의 시험 번호 형식이 예상과 다름' }
$PB = $PhoneB
$PX = $PhoneX
$cleanVars = @{ T = $T; PB = $PB; PX = $PX }
$E1 = 'gt87-signup@example.invalid'
$E2 = 'gt87-otp@example.invalid'

$checks = New-Object System.Collections.Generic.List[object]
function Add-Check { param($c) $checks.Add($c); Write-Gt8HttpResults @($c) | Select-Object -First 1 }
function Add-Fact {
    param([string]$Id, [string]$Actor, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '')
    Add-Check (New-Gt8Fact $Id $Actor $What $Expect $Actual $Note)
}
function Get-Count { param([string]$Sql) [int]((Invoke-Gt8Query -Ctx $ctx -Sql $Sql) | Select-Object -First 1) }
function Show-Token {
    param([string]$Label, [string]$Token, [string]$ExpectUid)
    $c = ConvertFrom-Gt8Jwt $Token
    $methods = (@($c.amr) | ForEach-Object { $_.method }) -join ','
    $amrTs = (@($c.amr) | ForEach-Object { [int64]$_.timestamp } | Measure-Object -Maximum).Maximum
    $o = [pscustomobject]@{
        Label = $Label; Methods = $methods; IatMinusAmr = ([int64]$c.iat - $amrTs); ExpMinusIat = ([int64]$c.exp - [int64]$c.iat)
        Aal = $c.aal; SubMatches = ($c.sub -eq $ExpectUid); SessionId = $c.session_id; Iat = [int64]$c.iat; AmrTs = $amrTs; IsAnon = $c.is_anonymous
    }
    "  토큰[{0}] amr={1} aal={2} 발급-인증 경과={3}s 유효기간={4}s sub 일치={5}" -f $o.Label, $o.Methods, $o.Aal, $o.IatMinusAmr, $o.ExpMinusIat, $o.SubMatches
    $script:tok[$Label] = $o
}
$tok = @{}

'== 0. 정리'
$c = Invoke-Gt8Psql -Ctx $ctx -File (Join-Path $PSScriptRoot '8-7-auth-cleanup.sql') -User supabase_admin -Vars $cleanVars
if ($c.ExitCode -ne 0) { $c.Err; throw '정리 실패' }

'== 1. Auth 실효 설정(컨테이너 환경 변수 중 지정 항목만)'
$env87 = (docker inspect "supabase_auth_$($ctx.ProjectId)" --format '{{json .Config.Env}}' | ConvertFrom-Json)
$want = 'GOTRUE_SMS_OTP_EXP', 'GOTRUE_SMS_OTP_LENGTH', 'GOTRUE_SMS_MAX_FREQUENCY', 'GOTRUE_EXTERNAL_PHONE_ENABLED', 'GOTRUE_SMS_AUTOCONFIRM',
        'GOTRUE_EXTERNAL_EMAIL_ENABLED', 'GOTRUE_DISABLE_SIGNUP', 'GOTRUE_JWT_EXP', 'GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD',
        'GOTRUE_PASSWORD_MIN_LENGTH', 'GOTRUE_RATE_LIMIT_SMS_SENT', 'GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED', 'GOTRUE_SMS_PROVIDER'
foreach ($e in $env87) {
    $k, $v = $e.Split('=', 2)
    if ($want -contains $k) { "  $k=$v" }
    if ($k -eq 'GOTRUE_SMS_TEST_OTP') { "  GOTRUE_SMS_TEST_OTP 항목 수=$(@($v.Split(',') | Where-Object { $_ }).Count) (값은 출력하지 않음)" }
}
$h = Invoke-Gt8Http -Method GET -Url "$api/auth/v1/health" -Headers $pub
"  Auth 버전=$($h.Json.version)"

'== 2. DB 준비와 정적 확인'
$r = Invoke-Gt8Psql -Ctx $ctx -File (Join-Path $PSScriptRoot '8-7-auth.sql') -User postgres
$r.Err | Set-Content -Encoding UTF8 (Join-Path $LogDir '8-7-sql-stderr.txt')
$sql1 = Read-Gt8Checks -Lines $r.Err
Write-Gt8Results $sql1
# 스키마 캐시가 새 함수를 읽을 때까지 대기(없으면 404, 읽으면 anon 은 401)
for ($i = 0; $i -lt 45; $i++) { if ((Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/gt8_auth_whoami" -Headers $pub -Body @{}).Status -eq 401) { break }; Start-Sleep 2 }

'== 3. 공개 가입 (publishable key 로 Auth 직접 호출)'
$pw0 = New-Gt8Password
$n0 = Get-Count "select count(*) from auth.users where email = '$E1';"
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/signup" -Headers ($pub + $ver) -Body @{ email = $E1; password = $pw0 }
Add-Check (New-Gt8HttpCheck 'E01' 'anon' "이메일 signUp (전후 계정 수 $n0→$(Get-Count "select count(*) from auth.users where email = '$E1';"))" '400 email_provider_disabled' $x)
$n0 = Get-Count "select count(*) from auth.users where email = '$E2';"
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers ($pub + $ver) -Body @{ email = $E2; create_user = $true }
Add-Check (New-Gt8HttpCheck 'E02' 'anon' "이메일 OTP 자동 생성 허용 요청 (전후 계정 수 $n0→$(Get-Count "select count(*) from auth.users where email = '$E2';"))" '422 email_provider_disabled' $x)
Add-Fact 'E03' 'admin' '두 이메일의 Auth 계정 합계(요청 후)' '0' "$(Get-Count "select count(*) from auth.users where email in ('$E1','$E2');")"

'== 4. A1 → A2 (시험 번호, 고정 코드)'
Add-Fact 'P01' 'admin' 'A1 전 시험 번호 계정 수' '0' "$(Get-Count "select count(*) from auth.users where phone = '$T';")"
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $T; create_user = $true }
$t0 = Get-Date
Add-Check (New-Gt8HttpCheck 'P02' 'anon' 'A1 signInWithOtp(shouldCreateUser=true)' '200' $x)
Add-Fact 'P03' 'admin' 'A1 직후 시험 번호 계정 수 / 번호 확정 여부' '1/f' "$(Get-Count "select count(*) from auth.users where phone = '$T';")/$((Invoke-Gt8Query -Ctx $ctx -Sql "select (phone_confirmed_at is not null) from auth.users where phone = '$T';") -join '')"
Add-Fact 'P04' 'admin' 'A1 직후 암호 열에 값 존재(서버 임시값 여부)' 't' "$((Invoke-Gt8Query -Ctx $ctx -Sql "select coalesce(encrypted_password,'') <> '' from auth.users where phone = '$T';") -join '')"
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $T; create_user = $true }
Add-Check (New-Gt8HttpCheck 'P05' 'anon' 'A1 즉시 재요청(60초 안)' '429 over_sms_send_rate_limit' $x "본문 메시지: $($x.Json.msg)")
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $T; token = '000000'; type = 'sms' }
Add-Check (New-Gt8HttpCheck 'P06' 'anon' 'A2 오입력' '403 otp_expired' $x)
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $T; token = $CODE; type = 'sms' }
Add-Check (New-Gt8HttpCheck 'P07' 'anon' 'A2 고정 코드' '200' $x)
$UA = Assert-Gt8Uuid $x.Json.user.id
$A_s1 = $x.Json
Show-Token 'A2' $A_s1.access_token $UA
$S1 = Assert-Gt8Uuid $tok['A2'].SessionId
Add-Fact 'P08' 'admin' 'A2 뒤 계정 수/번호 확정/이메일 없음/로그인 수단' '1/true/true/phone' ("{0}/{1}" -f (Get-Count "select count(*) from auth.users where phone = '$T';"),
    ((Invoke-Gt8Query -Ctx $ctx -Sql "select (u.phone_confirmed_at is not null)::text || '/' || (u.email is null)::text || '/' || (select string_agg(provider, ',' order by provider) from auth.identities i where i.user_id = u.id) from auth.users u where u.id = '$UA';") -join ''))
Add-Fact 'P09' 'admin' 'A2 토큰의 session_id 가 auth.sessions 에 같은 user_id 로 존재' '1' "$(Get-Count "select count(*) from auth.sessions where id = '$S1' and user_id = '$UA';")"

'== 5. 같은 세션 갱신 (5초 뒤)'
Start-Sleep -Seconds 5
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=refresh_token" -Headers $pub -Body @{ refresh_token = $A_s1.refresh_token }
Add-Check (New-Gt8HttpCheck 'R01' 'A(S1)' '갱신 refreshSession' '200' $x)
$A_s1r = $x.Json
Show-Token 'refresh' $A_s1r.access_token $UA
Add-Fact 'R02' 'A(S1)' '갱신 토큰의 session_id 가 S1 과 같음' 'True' "$($tok['refresh'].SessionId -eq $S1)"
Add-Fact 'R03' 'A(S1)' '갱신 토큰의 amr timestamp 가 A2 때와 같음(인증 시각 유지)' 'True' "$($tok['refresh'].AmrTs -eq $tok['A2'].AmrTs)" "발급 시각 차 $($tok['refresh'].Iat - $tok['A2'].Iat)s"

'== 6. 비밀번호 저장 확인 (A4 전후 별도 A3 대조)'
$P = New-Gt8Password
$authS1 = $pub + @{ Authorization = "Bearer $($A_s1r.access_token)" }
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $T; password = $P }
Add-Check (New-Gt8HttpCheck 'W01' 'anon' 'A4 전 새 암호로 A3' '400 invalid_credentials' $x)
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers $authS1 -Body @{ password = 'abcdefgh' }
Add-Check (New-Gt8HttpCheck 'W02' 'A(S1)' 'A4 규칙 위반 암호(소문자만 8자)' '422 weak_password' $x)
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers $authS1 -Body @{ password = $P }
Add-Check (New-Gt8HttpCheck 'W03' 'A(S1)' 'A4 새 암호 저장(SMS 세션, 현재 암호 없이)' '200' $x)
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers $authS1 -Body @{ password = $P }
Add-Check (New-Gt8HttpCheck 'W04' 'A(S1)' 'A4 같은 암호 재입력' '422 same_password' $x)
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $T; password = $P }
Add-Check (New-Gt8HttpCheck 'W05' 'anon' 'A4 뒤 같은 암호로 별도 A3' '200' $x)
$A_s2 = $x.Json
Show-Token 'A3' $A_s2.access_token $UA
$S2 = Assert-Gt8Uuid $tok['A3'].SessionId
Add-Fact 'W06' 'A' 'A3 는 새 세션(S2≠S1), S1 도 유지' 'True/1' ("{0}/{1}" -f ($S2 -ne $S1), (Get-Count "select count(*) from auth.sessions where id = '$S1';"))

'== 7. 두 번째 계정과 세션 조합 판정'
$PWB = New-Gt8Password
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/admin/users" -Headers $adm -Body @{ phone = $PB; password = $PWB; phone_confirm = $true }
$UB = Assert-Gt8Uuid $x.Json.id
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $PB; password = $PWB }
$B_s = $x.Json
Show-Token 'B' $B_s.access_token $UB
$SB = Assert-Gt8Uuid $tok['B'].SessionId
$r = Invoke-Gt8Psql -Ctx $ctx -File (Join-Path $PSScriptRoot '8-7-auth-session.sql') -User postgres -Vars @{ U_A = $UA; S_A = $S1; U_B = $UB; S_B = $SB }
$sql2 = Read-Gt8Checks -Lines $r.Err
Write-Gt8Results $sql2
foreach ($pair in @(@('A(S1 갱신 토큰)', $A_s1r.access_token), @('A(S2)', $A_s2.access_token), @('B', $B_s.access_token))) {
    $x = Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/gt8_auth_whoami" -Headers ($pub + @{ Authorization = "Bearer $($pair[1])" }) -Body @{}
    "  whoami[{0}] HTTP {1} session_valid={2} session_valid_rls={3} amr={4} 인증 후 경과={5}s" -f $pair[0], $x.Status, $x.Json.session_valid, $x.Json.session_valid_rls, ((@($x.Json.amr) | ForEach-Object { $_.method }) -join ','), $x.Json.auth_age_sec
}

'== 8. 원행 잠금 경합 (관리 계정 함수로 8초 잠금, 그동안 두 경로가 대기하는지)'
$job = Start-Job -ScriptBlock {
    param($container, $uid)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    docker exec $container psql -X -q -U postgres -d postgres -c "begin; select gt87_private.lock_user_admin('$uid'); select pg_sleep(8); commit;" | Out-Null
    [int]$sw.Elapsed.TotalMilliseconds
} -ArgumentList $ctx.DbContainer, $UA
Start-Sleep -Seconds 2
$ltFile = Join-Path $env:TEMP 'gt87-lt.sql'
[IO.File]::WriteAllText($ltFile, "\set VERBOSITY verbose`nset lock_timeout = '1500ms';`nupdate auth.users set raw_app_meta_data = raw_app_meta_data where id = '$UA';`n")
$ltErr = (Invoke-Gt8Psql -Ctx $ctx -User postgres -File $ltFile).Err -join ' '
Remove-Item -LiteralPath $ltFile
Add-Fact 'L02' 'postgres(별도 연결)' '잠금 중 같은 행 UPDATE (lock_timeout 1.5초)' '55P03 lock timeout' $(if ($ltErr -match 'ERROR:\s+55P03: canceling statement due to lock timeout') { '55P03 lock timeout' } else { "그 외: $ltErr" })
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers ($pub + @{ Authorization = "Bearer $($A_s2.access_token)" }) -Body @{ data = @{ gt87 = 'lock-test' } }
Add-Check (New-Gt8HttpCheck 'L03' 'A(S2)' '잠금 중 Auth 사용자 정보 변경(PUT /user) — 잠금 해제까지 대기 후 성공' '200' $x "응답까지 $($x.Ms)ms")
$lockMs = Receive-Job -Job $job -Wait -AutoRemoveJob
"  잠금 연결 전체 시간 ${lockMs}ms"

'== 9. A1 60초 경과 뒤 재요청과 두 번째 SMS 로그인'
$wait = 61 - [int]((Get-Date) - $t0).TotalSeconds
if ($wait -gt 0) { "  $wait 초 대기"; Start-Sleep -Seconds $wait }
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/otp" -Headers $pub -Body @{ phone = $T; create_user = $true }
Add-Check (New-Gt8HttpCheck 'P10' 'anon' "A1 첫 요청 $([int]((Get-Date) - $t0).TotalSeconds)초 뒤 재요청" '200' $x)
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $pub -Body @{ phone = $T; token = $CODE; type = 'sms' }
Add-Check (New-Gt8HttpCheck 'P11' 'anon' '기존 계정의 SMS 로그인 A2' '200' $x)
$A_s3 = $x.Json
Show-Token 'A2-again' $A_s3.access_token $UA
$S3 = Assert-Gt8Uuid $tok['A2-again'].SessionId

'== 10. 비밀번호 세션에서 변경과 다른 세션 소멸'
$authS2 = $pub + @{ Authorization = "Bearer $($A_s2.access_token)" }
$P2 = New-Gt8Password
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers $authS2 -Body @{ password = $P2 }
Add-Check (New-Gt8HttpCheck 'W07' 'A(S2 비밀번호 세션)' 'A4 현재 암호 없이 변경' '400 current_password_required' $x)
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers $authS2 -Body @{ password = $P2; current_password = $P }
Add-Check (New-Gt8HttpCheck 'W08' 'A(S2 비밀번호 세션)' 'A4 현재 암호와 함께 변경' '200' $x)
Add-Fact 'W09' 'admin' '변경 뒤 세션 S1/S2/S3 존재' '0/1/0' ("{0}/{1}/{2}" -f (Get-Count "select count(*) from auth.sessions where id = '$S1';"), (Get-Count "select count(*) from auth.sessions where id = '$S2';"), (Get-Count "select count(*) from auth.sessions where id = '$S3';"))
$x = Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/gt8_auth_whoami" -Headers ($pub + @{ Authorization = "Bearer $($A_s1r.access_token)" }) -Body @{}
Add-Fact 'W10' 'A(S1 옛 토큰)' 'Data API 는 서명으로 통과, DB 세션 검사는 거짓' '200/False' "$($x.Status)/$($x.Json.session_valid)"
$x = Invoke-Gt8Http -Method GET -Url "$api/auth/v1/user" -Headers ($pub + $ver + @{ Authorization = "Bearer $($A_s3.access_token)" })
Add-Check (New-Gt8HttpCheck 'W11' 'A(S3 옛 토큰)' '전용 GET /auth/v1/user (API 버전 2024-01-01)' '403 session_not_found' $x)
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $T; password = $P }
Add-Check (New-Gt8HttpCheck 'W12' 'anon' '바뀌기 전 암호로 A3' '400 invalid_credentials' $x)

'== 11. 확정 번호 변경만 동기화하는 트리거'
Invoke-Gt8Query -Ctx $ctx -User postgres -Sql "insert into gt87_core.members values ('$UA', '$T'), ('$UB', '$PB');" | Out-Null
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/admin/users/$UA" -Headers $adm -Body @{ phone = $PX; phone_confirm = $true }
Add-Check (New-Gt8HttpCheck 'Y01' 'admin' '관리 API 로 A 번호를 확정 변경' '200' $x)
Add-Fact 'Y02' 'admin' 'A 회원 표 번호가 새 확정 번호로 동기화' 'True' "$((Invoke-Gt8Query -Ctx $ctx -Sql "select phone from gt87_core.members where auth_user_id = '$UA';") -join '' -eq $PX)"
$authB = $pub + @{ Authorization = "Bearer $($B_s.access_token)" }
$x = Invoke-Gt8Http -Method PUT -Url "$api/auth/v1/user" -Headers $authB -Body @{ phone = $T }
Add-Check (New-Gt8HttpCheck 'Y03' 'B' 'A6 번호 변경 요청(시험 번호로, 고정 코드 대상)' '200' $x)
Add-Fact 'Y04' 'admin' '확인 전: B 의 auth 번호 불변 / 변경 대기 열 설정 / 회원 표 불변' 'True/True/True' ("{0}/{1}/{2}" -f
    ((Invoke-Gt8Query -Ctx $ctx -Sql "select phone from auth.users where id = '$UB';") -join '' -eq $PB),
    ((Invoke-Gt8Query -Ctx $ctx -Sql "select phone_change from auth.users where id = '$UB';") -join '' -eq $T),
    ((Invoke-Gt8Query -Ctx $ctx -Sql "select phone from gt87_core.members where auth_user_id = '$UB';") -join '' -eq $PB))
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/verify" -Headers $authB -Body @{ phone = $T; token = $CODE; type = 'phone_change' }
Add-Check (New-Gt8HttpCheck 'Y05' 'B' 'A2 phone_change 고정 코드 확인' '200' $x)
if ($x.Json.access_token) { Show-Token 'phone_change' $x.Json.access_token $UB }
Add-Fact 'Y06' 'admin' '확인 뒤: B 의 auth 번호 변경 / 회원 표 동기화' 'True/True' ("{0}/{1}" -f
    ((Invoke-Gt8Query -Ctx $ctx -Sql "select phone from auth.users where id = '$UB';") -join '' -eq $T),
    ((Invoke-Gt8Query -Ctx $ctx -Sql "select phone from gt87_core.members where auth_user_id = '$UB';") -join '' -eq $T))

'== 12. 로그아웃(local)과 계정 삭제 뒤 옛 토큰'
$x = Invoke-Gt8Http -Method POST -Url "$api/auth/v1/logout?scope=local" -Headers $authB
Add-Check (New-Gt8HttpCheck 'Z01' 'B' 'local 로그아웃' '204' $x)
$x = Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/gt8_auth_whoami" -Headers $authB -Body @{}
Add-Fact 'Z02' 'B(옛 토큰)' 'Data API 통과, DB 세션 검사 거짓' '200/False' "$($x.Status)/$($x.Json.session_valid)"
$x = Invoke-Gt8Http -Method GET -Url "$api/auth/v1/user" -Headers ($authB + $ver)
Add-Check (New-Gt8HttpCheck 'Z03' 'B(옛 토큰)' '전용 GET /auth/v1/user' '403 session_not_found' $x)
$x = Invoke-Gt8Http -Method DELETE -Url "$api/auth/v1/admin/users/$UA" -Headers $adm
Add-Check (New-Gt8HttpCheck 'Z04' 'admin' 'A 계정 삭제(관리 API)' '200' $x)
$x = Invoke-Gt8Http -Method POST -Url "$api/rest/v1/rpc/gt8_auth_whoami" -Headers $authS2 -Body @{}
Add-Fact 'Z05' 'A(S2 옛 토큰)' '삭제 뒤 Data API 통과, DB 세션 검사 거짓' '200/False' "$($x.Status)/$($x.Json.session_valid)"
$x = Invoke-Gt8Http -Method GET -Url "$api/auth/v1/user" -Headers ($authS2 + $ver)
Add-Check (New-Gt8HttpCheck 'Z06' 'A(S2 옛 토큰)' '삭제 뒤 전용 GET /auth/v1/user' '403 user_not_found' $x)

'== 요약'
Write-Gt8HttpResults $checks | Select-Object -Last 1
$sqlAll = foreach ($s in @($sql1) + @($sql2)) { $s }
$sqlBad = foreach ($s in $sqlAll) { if (-not $s.Pass) { $s } }
"SQL 판정: 전체 {0}건, 기대와 다름 {1}건" -f ([object[]]$sqlAll).Length, ([object[]]$sqlBad).Length

if (-not $Keep) {
    '== 정리'
    $c = Invoke-Gt8Psql -Ctx $ctx -File (Join-Path $PSScriptRoot '8-7-auth-cleanup.sql') -User supabase_admin -Vars $cleanVars
    $c.Out
    if ($c.ExitCode -ne 0) { $c.Err; throw '정리 실패' }
}

Exit-Gt8Results $sql1 $sql2 $checks   # 8-9: FAIL 이 있으면 종료 코드 1
