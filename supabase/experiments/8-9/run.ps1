# 8-9 첫 마이그레이션 객체 시험 실행기(로컬·개발 클라우드)
# 사용(저장소 루트):
#   로컬:     powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\run.ps1 -Target local -FactsOut <파일>
#   클라우드: powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\run.ps1 -Target cloud -EnvFile .env.cloud -FactsOut <파일> [-Exposed 'public, graphql_public']
# 순서: G01 구성원 옵션(마이그레이션이 남긴 평소 상태: INHERIT·SET 모두 FALSE, 아무것도 바꾸기 전) → 카탈로그 사실(-FactsOut 파일)
#       → 시험 도구용 SET 창 열기 → 정리 → SQL 시험(8-9-checks.sql) → Data API 노출·경계 → 관리 API 계정 A(세션 미러·래퍼·관리 표시 미러·
#       31/01 안전망·번호 동기화·계정 잠금 lock_timeout 2초) → OTP 가입 계정 B(세션 미러·otp amr 래퍼) → 계정 삭제(31 연쇄·미러 정리) → 정기 대조 → 정리
#       → SET 창 닫기(켜기 전 값으로) → G02 구성원 옵션 다시 확인
# SET 창: 시험 SQL 이 SET ROLE 로 소유자 권한을 시험하므로 SET 만 잠시 켠다(lib89.ps1). 실패해도 finally 에서 되돌린다.
# 출력: PASS/FAIL 판정과 지연 시간(ms). 키·토큰·암호·번호·OTP 값과 사용자 ID 는 출력하지 않는다.
# 종료 코드: 기대와 다른 판정이 있으면 1(lib.ps1 Exit-Gt8Results).
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [string]$FactsOut,
    [string]$Exposed = 'api',                                                  # 기대하는 Data API 노출 스키마 목록(힌트 문구 그대로)
    [switch]$Keep,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneA = '821000008971',      # 관리 API 계정 A(발송 없음)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneX = '821000008909'       # 관리 API 번호 변경 대상(발송 없음)
)
. (Join-Path $PSScriptRoot '..\8-8-cloud\lib88.ps1')
. (Join-Path $PSScriptRoot 'lib89.ps1')
if ($EnvFile) { Import-Gt88EnvFile $EnvFile }
$T = Get-Gt88Target $Target
if (-not $T.Secret) { throw 'secret 키가 없음(GT88_SECRET_KEY 또는 로컬 status)' }
Add-Type -AssemblyName System.Net.Http
$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromSeconds(90)
$dir = $PSScriptRoot
$api = $T.ApiUrl
$pub = @{ apikey = $T.Publishable }
$adm = @{ apikey = $T.Secret }
$PT = $T.PhoneA          # 시험 OTP 번호(로컬 config test_otp 첫 항목, 클라우드 등록 시험 번호 A)
$OTP = $T.Otp
$cleanVars = @{ PA = $PhoneA; PX = $PhoneX; PT = $PT }

$checks = New-Object System.Collections.Generic.List[object]
function Add-Check { param($c) $checks.Add($c); Write-Gt8HttpResults @($c) | Select-Object -First 1 }
function Add-Fact { param([string]$Id, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '') Add-Check (New-Gt8Fact $Id $Target $What $Expect $Actual $Note) }
function Add-Http { param([string]$Id, [string]$What, [string]$Expect, $Resp, [string]$Note = '') Add-Check (New-Gt8HttpCheck $Id $Target $What $Expect $Resp $Note) }
function Q { param([string]$Sql) Invoke-Gt88Query -T $T -Sql $Sql }
function Q1 { param([string]$Sql) [string]((Q $Sql) | Select-Object -First 1) }
function Uuid { param([string]$V) Assert-Gt8Uuid $V }
function Start-Gt89Http {
    param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null)
    $req = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod $Method), $Url)
    foreach ($k in $Headers.Keys) { [void]$req.Headers.TryAddWithoutValidation($k, [string]$Headers[$k]) }
    if ($null -ne $Body) { $req.Content = New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Compress -Depth 10), [Text.Encoding]::UTF8, 'application/json') }
    [pscustomobject]@{ Task = $http.SendAsync($req); Sw = [Diagnostics.Stopwatch]::StartNew(); Ms = $null }
}
function Wait-Gt89Http {
    param($H)
    while (-not $H.Task.IsCompleted) { Start-Sleep -Milliseconds 20 }
    $H.Ms = [int]$H.Sw.ElapsedMilliseconds
    $status = 0; $raw = ''; $json = $null
    if ($H.Task.IsFaulted) { $raw = $H.Task.Exception.InnerException.Message } else {
        $resp = $H.Task.Result; $status = [int]$resp.StatusCode; $raw = $resp.Content.ReadAsStringAsync().Result
        try { $json = $raw | ConvertFrom-Json } catch { }
    }
    [pscustomobject]@{ Status = $status; Json = $json; Raw = $raw; Ms = $H.Ms }
}
function Invoke-Http { param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null) Wait-Gt89Http (Start-Gt89Http $Method $Url $Headers $Body) }
function Get-ErrCode { param($R) if ($R.Json) { foreach ($k in 'error_code', 'code', 'error') { if ($R.Json.PSObject.Properties.Name -contains $k -and $R.Json.$k) { return [string]$R.Json.$k } } }; '' }
function Auth-H { param([string]$Token) $pub + @{ Authorization = "Bearer $Token" } }
function Get-Sid { param([string]$Token) Uuid (ConvertFrom-Gt8Jwt $Token).session_id }
function Invoke-Sql { param([string]$File, [hashtable]$Vars, [string]$Done)
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir $File) -Vars $Vars
    if ($r.ExitCode -ne 0 -or ($Done -and -not ($r.Out -match $Done))) { throw "$File 실패: $((@($r.Err) | Where-Object { $_ -match 'ERROR' } | ForEach-Object { $_ -replace '^.*?ERROR:\s+', '' }) -join ' / ')" }
    $r
}
function Wait-Hold {
    for ($i = 0; $i -lt 30; $i++) {
        if ((Q1 "select count(*) from pg_stat_activity where application_name = 'gt89_hold' and wait_event = 'PgSleep'") -eq '1') { return }
        Start-Sleep -Milliseconds 300
    }
    throw '잠금 유지 세션 시작을 확인하지 못함'
}
# 01 의 번호 일치 여부(번호 동기화 소유자 권한으로 읽는다. 값은 출력하지 않음)
function Get-MemberPhoneIs { param([string]$U, [string]$Phone)
    Q1 "set role gym_phone_sync; select coalesce((select (phone = '$Phone')::text from app.members where auth_user_id = '$U'), 'none');"
}
function Get-Counts { param([string]$U)   # 29/30/31 행 수
    Q1 "select (select count(*) from private.auth_session_mirror where user_id = '$U') || '/' || (select count(*) from private.auth_admin_flag_mirror where user_id = '$U') || '/' || (select count(*) from private.accounts where auth_user_id = '$U');"
}

"== 대상: $Target"
'== 0. 마이그레이션이 남긴 postgres 구성원 옵션(아무것도 바꾸기 전)'
Add-Fact 'G01' 'postgres→gym_* 6개 구성원(역할:행 수:INHERIT 하나라도 TRUE:SET 하나라도 TRUE). 평소 INHERIT·SET 모두 FALSE(사용자 결정 2026-12-17)' $Gt89MemberIdle (Get-Gt89MemberState $T)

'== 1. 카탈로그 사실(SET 창을 열기 전)'
$cat = Invoke-Sql '8-9-catalog.sql' @{} 'FACT\|'
$facts = @($cat.Out | Where-Object { $_ -like 'FACT|*' })
if ($FactsOut) { [IO.File]::WriteAllLines($FactsOut, $facts, (New-Object Text.UTF8Encoding $false)); "  사실 $($facts.Count)줄 → 파일" }
$facts | Where-Object { $_ -like 'FACT|env.*' }
Add-Fact 'V01' '마이그레이션 이력(supabase_migrations)' '20261217035041' (Q1 "select string_agg(version, ',' order by version) from supabase_migrations.schema_migrations where version <= '20261217035041'")   # 작업 2: 8-9 까지의 이력으로 한정

'== 시험 도구용 SET 창 열기(6개 역할 SET TRUE, INHERIT 는 그대로)'
$toolSet = Open-Gt89ToolSet $T
try {
    '== 1-1. 정리'
    $c = Invoke-Sql '8-9-cleanup.sql' $cleanVars 'LEFT\|'
    $c.Out | Where-Object { $_ -like 'LEFT|*' }

    '== 2. SQL 시험(8-9-checks.sql)'
    $r = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-9-checks.sql')
    $sqlChecks = Read-Gt8Checks -Lines ($r.Out + $r.Err)
    Write-Gt8Results $sqlChecks

    '== 3. Data API 노출·경계'
    $x = Invoke-Http GET "$api/rest/v1/gt89_none" ($pub + @{ 'Accept-Profile' = 'gt89_none' })
    Add-Fact 'D01' 'Data API 노출 스키마(없는 스키마 요청의 상태 오류코드 | 힌트)' "406 PGRST106 | Only the following schemas are exposed: $Exposed" ("$($x.Status) $(Get-ErrCode $x) | $($x.Json.hint)")
    $x = Invoke-Http GET "$api/rest/v1/members?select=id" ($pub + @{ 'Accept-Profile' = 'app' })
    Add-Http 'D02' 'anon 이 app.members 를 Accept-Profile app 으로 조회' '406 PGRST106' $x
    $x = Invoke-Http POST "$api/rest/v1/rpc/auth_phone_confirmed" ($pub + @{ 'Content-Profile' = 'private' }) @{ p_user_id = '00000000-0000-4000-8000-000000890009' }
    Add-Http 'D03' 'anon 이 private 래퍼를 Content-Profile private 로 RPC' '406 PGRST106' $x
    $x = Invoke-Http GET "$api/rest/v1/accounts?select=auth_user_id" $adm
    Add-Http 'D04' 'secret 키로 기본 노출 스키마에서 accounts 조회(표 없음)' '404 PGRST205' $x

    '== 4. 관리 API 계정 A'
    $PwA = New-Gt8Password
    $x = Invoke-Http POST "$api/auth/v1/admin/users" $adm @{ phone = $PhoneA; password = $PwA; phone_confirm = $true }
    Add-Http 'A01' '관리 API 로 번호 확정 계정 A 생성' '200' $x
    $UA = Uuid $x.Json.id
    Add-Fact 'A02' '생성 직후 29/30/31(관리 표시 없음, 31 은 가입 경로 전)' '0/0/0' (Get-Counts $UA)
    $x = Invoke-Http POST "$api/auth/v1/token?grant_type=password" $pub @{ phone = $PhoneA; password = $PwA }
    Add-Http 'A03' 'A 비밀번호 로그인' '200' $x "$($x.Ms)ms"
    $tokA = $x.Json.access_token; $SA = Get-Sid $tokA
    Add-Fact 'A04' '로그인 뒤 세션 미러에 (S,U) 행|auth.sessions 와 미러 차이' '1|0' ("$(Q1 "select count(*) from private.auth_session_mirror where session_id = '$SA' and user_id = '$UA'")|$(Q1 "select (select count(*) from auth.sessions where user_id = '$UA') - (select count(*) from private.auth_session_mirror where user_id = '$UA')")")
    $w = Invoke-Sql '8-9-wrappers.sql' @{ U = $UA; S = $SA; PHONE = $PhoneA } 'WRAP\|'
    Add-Fact 'A05' '래퍼(gym_signup): 확정번호|다른수단|MFA|password 5분|otp 10분|번호원값 일치' 'WRAP|true|false|false|true|false|true' ([string](@($w.Out | Where-Object { $_ -like 'WRAP|*' })[0]))
    $x = Invoke-Http POST "$api/auth/v1/logout?scope=local" (Auth-H $tokA)
    Add-Http 'A06' 'A 로그아웃(local)' '204' $x
    Add-Fact 'A07' '로그아웃 뒤 해당 S 의 세션 미러 행|auth.sessions 행' '0|0' ("$(Q1 "select count(*) from private.auth_session_mirror where session_id = '$SA'")|$(Q1 "select count(*) from auth.sessions where id = '$SA'")")

    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ app_metadata = @{ gym_admin = $true } }
    Add-Http 'A08' '관리 API 로 app_metadata.gym_admin=true' '200' $x
    Add-Fact 'A09' '관리 표시 미러 행(표시 켬)' '1' (Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$UA'")
    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ app_metadata = @{ gt89_other = 'x' } }
    Add-Fact 'A10' '다른 키만 갱신 뒤 관리 표시 미러 행(병합되어 표시 유지)|gym_admin 보존' '1|true' ("$(Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$UA'")|$(Q1 "select (raw_app_meta_data -> 'gym_admin' = 'true'::jsonb)::text from auth.users where id = '$UA'")")
    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ app_metadata = @{ gym_admin = 'true' } }
    Add-Fact 'A11' '문자열 "true" 로 갱신 뒤 관리 표시 미러 행(JSON true 만 표시)' '0' (Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$UA'")
    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ app_metadata = @{ gym_admin = $false } }
    Add-Fact 'A12' 'false 로 갱신 뒤 관리 표시 미러 행' '0' (Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$UA'")
    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ app_metadata = @{ gym_admin = $true } }
    Add-Fact 'A13' '다시 true(계정 삭제 시 30 교차 DELETE 확인용)' '1' (Q1 "select count(*) from private.auth_admin_flag_mirror where user_id = '$UA'")

    '== 5. 31·01 안전망과 번호 동기화'
    [void](Invoke-Sql '8-9-seed-member.sql' @{ U = $UA; PHONE = $PhoneA } 'SEED_DONE')
    Add-Fact 'F01' '31 행|01 번호 일치' '1|true' ("$(Q1 "select count(*) from private.accounts where auth_user_id = '$UA'")|$(Get-MemberPhoneIs $UA $PhoneA)")
    $x = Invoke-Http DELETE "$api/auth/v1/admin/users/$UA" $adm
    Add-Http 'F02' '01 이 참조하는 계정의 관리 API 삭제(안전망: 31 CASCADE 가 01 RESTRICT 에 막힘)' '500 23503' $x
    Add-Fact 'F03' '삭제 실패 뒤 계정|31|01 유지' '1|1|true' ("$(Q1 "select count(*) from auth.users where id = '$UA'")|$(Q1 "select count(*) from private.accounts where auth_user_id = '$UA'")|$(Get-MemberPhoneIs $UA $PhoneA)")

    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ phone = $PhoneX; phone_confirm = $true }
    Add-Http 'N01' '관리 API 확정 번호 변경(잠금 없음)' '200' $x "$($x.Ms)ms"
    Add-Fact 'N02' '번호 동기화 뒤 01 번호가 새 번호' 'true' (Get-MemberPhoneIs $UA $PhoneX)

    # 계정 잠금을 8초 쥔 거래가 있을 때(탈퇴 대역) → 트리거의 lock_timeout 2초로 번호 변경 실패·롤백
    $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-9-hold-account.sql') -Vars @{ U = $UA; SEC = '8' } -AppName 'gt89_hold'
    Wait-Hold
    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ phone = $PhoneA; phone_confirm = $true }
    $hold = Wait-Gt88Bg $bg
    Add-Fact 'N03' '계정 잠금 유지 중 관리 API 번호 변경 응답' '500 unexpected_failure' ("$($x.Status) $(Get-ErrCode $x)") "$($x.Ms)ms, 유지 거래 $($hold.Ms)ms exit $($hold.ExitCode)"
    Add-Fact 'N04' '실패 뒤 auth 번호 불변|01 번호 불변' 'true|true' ("$(Q1 "select (phone = '$PhoneX')::text from auth.users where id = '$UA'")|$(Get-MemberPhoneIs $UA $PhoneX)")
    $nMs = $x.Ms
    Add-Fact 'N05' '실패 응답 시간이 lock_timeout 2초 근처(1.8~4.5초)' 'true' (([string]($nMs -ge 1800 -and $nMs -le 4500)).ToLower()) "$($nMs)ms"

    # SQL 경로: 같은 유지 중 postgres 의 확정 번호 UPDATE → 55P03
    $bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-9-hold-account.sql') -Vars @{ U = $UA; SEC = '6' } -AppName 'gt89_hold'
    Wait-Hold
    $pu = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-9-phone-update.sql') -Vars @{ U = $UA; PH = $PhoneA }
    $hold = Wait-Gt88Bg $bg
    $errState = (@($pu.Err | ForEach-Object { if ($_ -match 'ERROR:\s+([0-9A-Z]{5})') { $Matches[1] } }) | Select-Object -First 1)
    $elapsed = (@($pu.Out | Where-Object { $_ -like 'ELAPSED|*' }) | Select-Object -First 1) -replace '^ELAPSED\|', ''
    Add-Fact 'N06' 'SQL 경로 확정 번호 UPDATE(잠금 유지 중)의 SQLSTATE' '55P03' ([string]$errState) "$($elapsed)ms"
    Add-Fact 'N07' 'SQL 경로 실패까지 시간이 1.8~4.5초' 'true' (([string]([int]$elapsed -ge 1800 -and [int]$elapsed -le 4500)).ToLower()) "$($elapsed)ms"

    $x = Invoke-Http PUT "$api/auth/v1/admin/users/$UA" $adm @{ phone = $PhoneA; phone_confirm = $true }
    Add-Http 'N08' '잠금 해제 뒤 번호 변경 재시도' '200' $x
    Add-Fact 'N09' '재시도 뒤 01 번호 동기화' 'true' (Get-MemberPhoneIs $UA $PhoneA)

    '== 6. OTP 가입 계정 B(시험 번호)'
    $x = Invoke-Http POST "$api/auth/v1/otp" $pub @{ phone = $PT; create_user = $true }
    Add-Http 'B01' '시험 번호 OTP 요청' '200' $x
    $x = Invoke-Http POST "$api/auth/v1/verify" $pub @{ phone = $PT; token = $OTP; type = 'sms' }
    Add-Http 'B02' '시험 번호 OTP 확인(sms)' '200' $x "$($x.Ms)ms"
    $tokB = $x.Json.access_token; $UB = Uuid $x.Json.user.id; $SB = Get-Sid $tokB
    Add-Fact 'B03' 'B 세션 미러 (S,U) 행' '1' (Q1 "select count(*) from private.auth_session_mirror where session_id = '$SB' and user_id = '$UB'")
    $w = Invoke-Sql '8-9-wrappers.sql' @{ U = $UB; S = $SB; PHONE = $PT } 'WRAP\|'
    Add-Fact 'B04' '래퍼(gym_signup): 확정번호|다른수단|MFA|password 5분|otp 10분|번호원값 일치' 'WRAP|true|false|false|false|true|true' ([string](@($w.Out | Where-Object { $_ -like 'WRAP|*' })[0]))
    $x = Invoke-Http POST "$api/auth/v1/logout?scope=global" (Auth-H $tokB)
    Add-Http 'B05' 'B 로그아웃(global)' '204' $x
    Add-Fact 'B06' 'B 의 세션 미러 행|auth.sessions 행' '0|0' ("$(Q1 "select count(*) from private.auth_session_mirror where user_id = '$UB'")|$(Q1 "select count(*) from auth.sessions where user_id = '$UB'")")

    '== 7. 계정 삭제(01 정리 뒤)와 미러·31 정리'
    $x = Invoke-Http POST "$api/auth/v1/token?grant_type=password" $pub @{ phone = $PhoneA; password = $PwA }
    Add-Http 'E01' 'A 다시 로그인(삭제 시 세션 미러 정리 확인용)' '200' $x
    [void](Invoke-Sql '8-9-unseed-member.sql' @{ U = $UA } 'UNSEED_DONE')
    Add-Fact 'E02' '01 정리 뒤 A 의 29/30/31' '1/1/1' (Get-Counts $UA)
    $x = Invoke-Http DELETE "$api/auth/v1/admin/users/$UA" $adm
    Add-Http 'E03' 'A 관리 API 삭제(01 없음)' '200' $x
    Add-Fact 'E04' '삭제 뒤 A 의 29/30/31(세션·관리 표시 미러 교차 DELETE, 31 CASCADE)' '0/0/0' (Get-Counts $UA)
    $x = Invoke-Http DELETE "$api/auth/v1/admin/users/$UB" $adm
    Add-Http 'E05' 'B 관리 API 삭제' '200' $x
    Add-Fact 'E06' '삭제 뒤 B 의 29/30/31' '0/0/0' (Get-Counts $UB)
    Add-Fact 'E07' '정기 대조(적용 없음): 종류:누락:초과' 'admin_flag:0:0,session:0:0' (Q1 "select string_agg(mirror || ':' || missing || ':' || extra, ',' order by mirror) from private.reconcile_auth_mirrors(false)")

    '== 8. 정리'
    if (-not $Keep) {
        $c = Invoke-Sql '8-9-cleanup.sql' $cleanVars 'LEFT\|'
        $left = [string](@($c.Out | Where-Object { $_ -like 'LEFT|*' })[0])
        Add-Fact 'Z01' '정리 뒤 시험 계정·고아 31·시험 정책·미러 차이' 'LEFT|users=0 accounts_orphan=0 test_policies=0 mirror_diff=admin_flag:0:0,session:0:0' $left
    }
} finally {
    '== SET 창 닫기(켜기 전 값으로)'
    Close-Gt89ToolSet $T $toolSet
}
Add-Fact 'G02' 'SET 창을 닫은 뒤 postgres→gym_* 6개 구성원(G01 과 같아야 함)' $Gt89MemberIdle (Get-Gt89MemberState $T)
'== 요약'
"SQL 판정: " + ((Write-Gt8Results $sqlChecks) | Select-Object -Last 1)
"HTTP·값 판정: " + ((Write-Gt8HttpResults $checks) | Select-Object -Last 1)
$http.Dispose()
Exit-Gt8Results $sqlChecks $checks
