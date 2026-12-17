# 8-8 로컬·개발 클라우드 대조 실행기
# 사용(저장소 루트):
#   클라우드: . 없이 실행. 비밀값은 환경 변수(GT88_*)로만 읽는다. -EnvFile 로 git 무시 대상 파일을 환경 변수로 읽을 수 있다.
#     powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\run.ps1 -Target cloud -EnvFile .env.cloud
#   로컬: 이 작업 공간의 로컬 스택을 띄운 뒤(키는 supabase status 에서 메모리로만 읽음)
#     powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\run.ps1 -Target local
# 순서: 정리 → 카탈로그 → (트리거 없이) 기준 로그인 지연 → 준비·정적 확인(트리거 설치·초기 적재 포함)
#       → 세션 미러 → 관리 표시 미러 → 번호 동기화·잠금 대기 → 계정 삭제·R-FK 런타임 → 사용자 경로 번호 변경
#       → 문자 재요청 간격 → 정리
# 출력: PASS/FAIL 판정과 지연 시간(ms). 키·토큰·암호·번호·OTP 값과 사용자 ID 는 출력하지 않는다.
# 주의: 로그인·검증 한도(5분당 30건)와 문자 재요청 간격(문서 기준 01 9장 60초. 실측은 로컬 60초, 개발 클라우드 5초 — 13절이 다시 잰다)
#       때문에 연속 재실행은 피한다. 클라우드 약 7~9분, 로컬은 재요청 간격 대기(약 1분)가 더해져 약 8~10분 걸린다.
param(
    [Parameter(Mandatory)] [ValidateSet('local', 'cloud')] [string]$Target,
    [string]$EnvFile,
    [switch]$Keep,
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneX = '821000008809',      # 관리 API 번호 변경용 가짜 번호(발송 없음)
    [ValidatePattern('^8210[0-9]{8}$')] [string]$PhoneLocalA = '821000008871'  # 로컬 A 계정 가짜 번호(관리 API 생성)
)
. (Join-Path $PSScriptRoot 'lib88.ps1')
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

# 대상별 번호 배정(로컬은 config 의 시험 번호가 하나뿐)
if ($Target -eq 'cloud') { $PA = $T.PhoneA; $PB = $T.PhoneB; $PU1 = $T.PhoneA } else { $PA = $PhoneLocalA; $PB = $T.PhoneA; $PU1 = $null }
$OTP = $T.Otp
$cleanVars = @{ PA = $PA; PB = $PB; PX = $PhoneX }

$checks = New-Object System.Collections.Generic.List[object]
function Add-Check { param($c) $checks.Add($c); Write-Gt8HttpResults @($c) | Select-Object -First 1 }
function Add-Fact { param([string]$Id, [string]$What, [string]$Expect, [string]$Actual, [string]$Note = '') Add-Check (New-Gt8Fact $Id $Target $What $Expect $Actual $Note) }
function Add-Http { param([string]$Id, [string]$What, [string]$Expect, $Resp, [string]$Note = '') Add-Check (New-Gt8HttpCheck $Id $Target $What $Expect $Resp $Note) }
function Q { param([string]$Sql) Invoke-Gt88Query -T $T -Sql $Sql }
function Q1 { param([string]$Sql) [string]((Q $Sql) | Select-Object -First 1) }
function Uuid { param([string]$V) Assert-Gt8Uuid $V }
function Get-Median { param([int[]]$Xs) $s = $Xs | Sort-Object; if ($s.Count % 2) { $s[[int][math]::Floor($s.Count / 2)] } else { [int](($s[$s.Count / 2 - 1] + $s[$s.Count / 2]) / 2) } }
function Get-Ev { param([string]$Ev, [string]$Uid, [int]$After = 0) [int](Q1 "select count(*) from gt88_core.ev where ev = '$Ev' and id > $After$(if ($Uid) { " and uid = '$Uid'" })") }
function Get-EvMax { [int](Q1 'select coalesce(max(id), 0) from gt88_core.ev') }
function Get-MirrorGap { param([string]$Uid)
    [int](Q1 "select (select count(*) from auth.sessions where user_id = '$Uid') - (select count(*) from gt88_core.s_mirror where user_id = '$Uid')")
}
function Get-SessCount { param([string]$Uid) [int](Q1 "select count(*) from auth.sessions where user_id = '$Uid'") }

# 동시 HTTP: 시작해 두고 Wait-Gt88HttpAll 이 20ms 간격으로 완료 시각을 잰다.
function Start-Gt88Http {
    param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null)
    $req = New-Object System.Net.Http.HttpRequestMessage((New-Object System.Net.Http.HttpMethod $Method), $Url)
    foreach ($k in $Headers.Keys) { [void]$req.Headers.TryAddWithoutValidation($k, [string]$Headers[$k]) }
    if ($null -ne $Body) { $req.Content = New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Compress -Depth 10), [Text.Encoding]::UTF8, 'application/json') }
    [pscustomobject]@{ Task = $http.SendAsync($req); Sw = [Diagnostics.Stopwatch]::StartNew(); Ms = $null }
}
function Wait-Gt88HttpAll {
    param([object[]]$Hs)
    while (@($Hs | Where-Object { $null -eq $_.Ms }).Count -gt 0) {
        foreach ($h in $Hs) { if ($null -eq $h.Ms -and $h.Task.IsCompleted) { $h.Ms = [int]$h.Sw.ElapsedMilliseconds } }
        Start-Sleep -Milliseconds 20
    }
    foreach ($h in $Hs) {
        $status = 0; $raw = ''; $json = $null
        if ($h.Task.IsFaulted) { $raw = $h.Task.Exception.InnerException.Message } else {
            $resp = $h.Task.Result; $status = [int]$resp.StatusCode; $raw = $resp.Content.ReadAsStringAsync().Result
            try { $json = $raw | ConvertFrom-Json } catch { }
        }
        [pscustomobject]@{ Status = $status; Json = $json; Raw = $raw; Ms = $h.Ms }
    }
}
function Invoke-Http { param([string]$Method, [string]$Url, [hashtable]$Headers, $Body = $null) (Wait-Gt88HttpAll @(Start-Gt88Http $Method $Url $Headers $Body))[0] }
function Get-ErrCode { param($R) if ($R.Json) { foreach ($k in 'error_code', 'code', 'error') { if ($R.Json.PSObject.Properties.Name -contains $k -and $R.Json.$k) { return [string]$R.Json.$k } } }; '' }
function Wait-Hold {
    param([string]$App = 'gt88_hold', [string]$Event = 'PgSleep')
    for ($i = 0; $i -lt 20; $i++) {
        if ((Q1 "select count(*) from pg_stat_activity where application_name = '$App' and wait_event = '$Event'") -eq '1') { return }
        Start-Sleep -Milliseconds 300
    }
    throw "잠금 유지 세션($App) 시작을 확인하지 못함"
}
# 유지 거래가 잠금을 놓기 직전의 DB 시각(epoch 초)과, 그 뒤 Auth 거래가 남긴 이벤트 시각의 차이(ms, DB 시계 기준)
function Get-HoldEnd { param($Hold) $l = @($Hold.Out | Where-Object { $_ -like 'HOLD_END|*' }) | Select-Object -First 1; if ($l) { $l.Split('|')[1] } else { $null } }
function Get-EvAfterHoldMs { param([string]$Ev, [string]$Uid, [int]$After, $Hold, [string]$Extra = '')
    $he = Get-HoldEnd $Hold; if (-not $he) { return '(유지 종료 시각 없음)' }
    Q1 "select coalesce(string_agg(round((extract(epoch from at) - $he) * 1000)::text, ','), '(없음)') from gt88_core.ev where ev = '$Ev' and uid = '$Uid' and id > $After $Extra"
}
function Login-Password { param([string]$Phone, [string]$Pw) Invoke-Http POST "$api/auth/v1/token?grant_type=password" $pub @{ phone = $Phone; password = $Pw } }
function Auth-H { param([string]$Token) $pub + @{ Authorization = "Bearer $Token" } }
function Set-PhoneLockTimeout { param([string]$V)
    $f = Join-Path $env:TEMP ('gt88lt-' + [guid]::NewGuid().ToString('N') + '.sql')
    [IO.File]::WriteAllText($f, "\set ON_ERROR_STOP 1`nset role gt88_sync;`nalter function gt88_private.f_phone_sync() set lock_timeout = '$V';`n", (New-Object Text.UTF8Encoding $false))
    try { $r = Invoke-Gt88Psql -T $T -File $f; if ($r.ExitCode -ne 0) { throw ($r.Err -join ' ') } } finally { Remove-Item $f -ErrorAction SilentlyContinue }
}

"== 대상: $Target"
'== 0. 정리'
$c = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-8-cleanup.sql') -Vars $cleanVars
if ($c.ExitCode -ne 0) { $c.Err; throw '정리 실패' }

'== 1. 카탈로그'
$cat = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-8-catalog.sql')
$cat.Out | Where-Object { $_ -like 'FACT|*' }
$cat.Err | Where-Object { $_ -match 'ERROR' }

'== 2. Auth·Data API 기본'
$h = Invoke-Http GET "$api/auth/v1/health" $pub
"  Auth 버전: $($h.Json.version)  (health $($h.Status), $($h.Ms)ms)"
$x = Invoke-Http GET "$api/rest/v1/gt88_none" ($pub + @{ 'Accept-Profile' = 'gt88_none' })
"  노출 스키마 조회(없는 스키마 요청): $($x.Status) $(Get-ErrCode $x) | message: $($x.Json.message) | hint: $($x.Json.hint)"
# 노출 스키마 목록은 PGRST106 힌트에만 나온다. 로컬은 config 의 api 스키마가 아직 없어 스키마 캐시를 못 읽는다(8-6 기록과 같음).
$exposeExpect = if ($Target -eq 'cloud') { '406 PGRST106 | Only the following schemas are exposed: public, graphql_public' } else { '503 PGRST002 | ' }
Add-Fact 'C01' 'Data API 노출 스키마(없는 스키마 요청의 상태 오류코드 | 힌트)' $exposeExpect ("$($x.Status) $(Get-ErrCode $x) | $($x.Json.hint)")
$s = Invoke-Http GET "$api/auth/v1/settings" $pub
"  Auth 설정(공개): phone=$($s.Json.external.phone) email=$($s.Json.external.email) disable_signup=$($s.Json.disable_signup) mailer_autoconfirm=$($s.Json.mailer_autoconfirm) phone_autoconfirm=$($s.Json.phone_autoconfirm) sms_provider=$($s.Json.sms_provider)"

'== 3. 기준 지연(트리거 없음): 관리 API 로 A 생성 후 비밀번호 로그인 5회'
$PwA = New-Gt8Password
$x = Invoke-Http POST "$api/auth/v1/admin/users" $adm @{ phone = $PA; password = $PwA; phone_confirm = $true }
Add-Http 'B01' '관리 API 로 번호 확정 계정 A 생성' '200' $x
$UA = Uuid $x.Json.id
$base = @(); $keepTok = $null
for ($i = 0; $i -lt 5; $i++) {
    $r = Login-Password $PA $PwA; $base += $r.Ms
    if ($i -lt 4) { [void](Invoke-Http POST "$api/auth/v1/logout?scope=local" (Auth-H $r.Json.access_token)) } else { $keepTok = $r.Json.access_token }
}
"  기준 로그인 지연 ms: $($base -join ', ') (중앙값 $(Get-Median $base))"
Add-Fact 'B02' '트리거 설치 전 A 의 살아 있는 세션 수(초기 적재 대상)' '1' ([string](Get-SessCount $UA))

'== 4. 준비·정적 확인(트리거 설치와 초기 적재 포함)'
$r = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-8-setup.sql')
$sqlChecks = Read-Gt8Checks -Lines ($r.Out + $r.Err)
Write-Gt8Results $sqlChecks
Add-Fact 'T04' '초기 적재 뒤 A 의 미러 누락(auth.sessions - 미러)' '0' ([string](Get-MirrorGap $UA))

'== 5. 세션 미러(트리거 실행 범위)'
$e0 = Get-EvMax
$withT = @(); $toks = @()
for ($i = 0; $i -lt 5; $i++) { $r = Login-Password $PA $PwA; $withT += $r.Ms; $toks += $r.Json.access_token }
"  트리거 설치 후 로그인 지연 ms: $($withT -join ', ') (중앙값 $(Get-Median $withT), 기준 $(Get-Median $base))"
Add-Fact 'S01' '로그인 5회의 sess_ins 실행 수' '5' ([string](Get-Ev 'sess_ins' $UA $e0))
Add-Fact 'S02' '로그인 뒤 미러 누락' '0' ([string](Get-MirrorGap $UA))
$up = Q1 "select count(*) || '|' || count(*) filter (where (info->>'app_meta_changed')::boolean) || '|' || coalesce(string_agg(distinct (info->'app_meta_keys')::text, ' '), '') || '|' || count(*) filter (where (info->>'last_sign_in_changed')::boolean) from gt88_core.ev where ev = 'users_upd' and id > $e0 and uid = '$UA'"
$upP = $up.Split('|')
"  로그인 5회 중 auth.users UPDATE $($upP[0])회, 그중 app_metadata 변경 $($upP[1])회(바뀐 키 $($upP[2])), last_sign_in_at 변경 $($upP[3])회"
Add-Fact 'S03' '로그인 5회 동안 관리 표시 WHEN 트리거(admin_upd) 실행 수' '0' ([string](Get-Ev 'admin_upd' $UA $e0))

$e1 = Get-EvMax
$x = Invoke-Http POST "$api/auth/v1/logout?scope=local" (Auth-H $toks[0])
Add-Http 'S04' '로그아웃(local)' '204' $x
Add-Fact 'S05' '로그아웃의 sess_del 실행 수' '1' ([string](Get-Ev 'sess_del' $UA $e1))
Add-Fact 'S06' '로그아웃 뒤 미러 누락(남은 행 포함 차이)' '0' ([string](Get-MirrorGap $UA))

$e2 = Get-EvMax
$before = Get-SessCount $UA
$PwA2 = New-Gt8Password
$x = Invoke-Http PUT "$api/auth/v1/user" (Auth-H $toks[1]) @{ password = $PwA2; current_password = $PwA }
Add-Http 'S07' '비밀번호 변경(현재 비밀번호 포함)' '200' $x
$after = Get-SessCount $UA
"  비밀번호 변경: 세션 $before → $after, sess_del $(Get-Ev 'sess_del' $UA $e2)회"
Add-Fact 'S08' '비밀번호 변경 뒤 미러 누락' '0' ([string](Get-MirrorGap $UA))
Add-Fact 'S09' '비밀번호 변경으로 지워진 세션 수 = sess_del 수' ([string]($before - $after)) ([string](Get-Ev 'sess_del' $UA $e2))

$e3 = Get-EvMax
$before = Get-SessCount $UA
$x = Invoke-Http POST "$api/auth/v1/logout?scope=global" (Auth-H $toks[1])
Add-Http 'S10' '전체 로그아웃(global)' '204' $x
Add-Fact 'S11' '전체 로그아웃 뒤 A 세션·미러 수' '0|0' ("$(Get-SessCount $UA)|$(Q1 "select count(*) from gt88_core.s_mirror where user_id = '$UA'")")
Add-Fact 'S12' '전체 로그아웃의 sess_del 수 = 지워진 세션 수' ([string]$before) ([string](Get-Ev 'sess_del' $UA $e3))

'== 6. 공개 OTP 가입(B, 시험 번호)과 래퍼 판정'
$e4 = Get-EvMax
$x = Invoke-Http POST "$api/auth/v1/otp" $pub @{ phone = $PB; create_user = $true }
Add-Http 'G01' 'B 시험 번호 OTP 요청(A1)' '200' $x
$x = Invoke-Http POST "$api/auth/v1/verify" $pub @{ phone = $PB; token = $OTP; type = 'sms' }
Add-Http 'G02' 'B 시험 번호 OTP 확인(A2)' '200' $x "$($x.Ms)ms"
$UB = Uuid $x.Json.user.id
$tokB = $x.Json.access_token
$SB = Uuid (ConvertFrom-Gt8Jwt $tokB).session_id
Add-Fact 'G03' 'B 가입의 users_ins·sess_ins 실행 수' '1|1' ("$(Get-Ev 'users_ins' $UB $e4)|$(Get-Ev 'sess_ins' $UB $e4)")
Add-Fact 'G04' 'B 미러 누락' '0' ([string](Get-MirrorGap $UB))
$amrM = (Q "select coalesce(string_agg(authentication_method, ',' order by authentication_method), '(없음)') from auth.mfa_amr_claims where session_id = '$SB'") -join ''
"  B 세션의 auth.mfa_amr_claims.authentication_method: $amrM / 토큰 amr: $(((ConvertFrom-Gt8Jwt $tokB).amr | ForEach-Object { $_.method }) -join ',')"
$w = Q1 "set role gt88_mirror; select gt88_private.w_user_exists('$UB') || '|' || gt88_private.w_session_ok('$SB', '$UB') || '|' || gt88_private.w_session_ok('$SB', '$UA') || '|' || gt88_private.w_has_factor('$UB') || '|' || gt88_private.w_amr_has('$SB', 'otp') || '|' || gt88_private.w_user_exists('$UA')"
Add-Fact 'W03' '래퍼 판정 B 존재|B의 S·B|B의 S·A|B MFA 요소|B의 S amr otp|A 존재' 'true|true|false|false|true|true' $w

'== 7. 트리거 실패 시 Auth 응답'
[void](Q "insert into gt88_core.ctl values ('fail_sess_ins')")
$before = Get-SessCount $UA
$x = Login-Password $PA $PwA2
Add-Fact 'F01' '세션 INSERT 트리거가 예외일 때 로그인 응답(상태 오류코드, 1차 실행에서 SQLSTATE 가 그대로 노출됨을 확인)' '500 P0001' ("$($x.Status) $(Get-ErrCode $x)") "$($x.Ms)ms"
"  실패 응답 본문 키: $(if ($x.Json) { ($x.Json.PSObject.Properties.Name) -join ',' }) / 메시지에 트리거 예외 문구 포함: $($x.Raw -like '*gt88 forced trigger failure*')"
Add-Fact 'F02' '실패한 로그인 뒤 A 세션 수 변화(롤백)' '0' ([string]((Get-SessCount $UA) - $before))
[void](Q "delete from gt88_core.ctl where k = 'fail_sess_ins'")
$x = Login-Password $PA $PwA2
Add-Http 'F03' '실패 플래그 해제 뒤 로그인' '200' $x
$tokA = $x.Json.access_token

'== 8. 관리 표시 미러(WHEN 조건)'
$e5 = Get-EvMax
$x = Invoke-Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ app_metadata = @{ gym_admin = $true } }
Add-Http 'A01' '관리 API 로 관리 표시 키 설정' '200' $x
Add-Fact 'A02' '관리 표시 설정의 admin_upd 수|미러 행 수' '1|1' ("$(Get-Ev 'admin_upd' $UB $e5)|$(Q1 "select count(*) from gt88_core.a_mirror where user_id = '$UB'")")
$e6 = Get-EvMax
$x = Invoke-Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ app_metadata = @{ gt88_other = 'x' } }
Add-Http 'A03' '관리 API 로 다른 키만 변경' '200' $x
Add-Fact 'A04' '다른 키 변경의 admin_upd 수|users_upd 중 app_metadata 변경 수' '0|1' ("$(Get-Ev 'admin_upd' $UB $e6)|$(Q1 "select count(*) from gt88_core.ev where ev = 'users_upd' and id > $e6 and uid = '$UB' and (info->>'app_meta_changed')::boolean")")
$keys = Q1 "select coalesce(raw_app_meta_data ? 'gym_admin', false) || '|' || coalesce(raw_app_meta_data ? 'gt88_other', false) || '|' || coalesce(raw_app_meta_data ? 'provider', false) from auth.users where id = '$UB'"
"  B app_metadata 키 보유(gym_admin|gt88_other|provider): $keys (관리 API 갱신이 병합인지 확인)"
$e7 = Get-EvMax
$x = Invoke-Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ app_metadata = @{ gym_admin = $false } }
Add-Fact 'A05' '관리 표시 해제의 admin_upd 수|미러 행 수' '1|0' ("$(Get-Ev 'admin_upd' $UB $e7)|$(Q1 "select count(*) from gt88_core.a_mirror where user_id = '$UB'")")
$e8 = Get-EvMax
$PwB = New-Gt8Password
$x = Invoke-Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ password = $PwB }
Add-Http 'A06' 'B 비밀번호 설정(관리 API)' '200' $x
$r1 = Login-Password $PB $PwB
Add-Fact 'A07' 'B 비밀번호 로그인의 admin_upd 수|users_upd 중 app_metadata 변경 수' '0|0' ("$(Get-Ev 'admin_upd' $UB $e8)|$(Q1 "select count(*) from gt88_core.ev where ev = 'users_upd' and id > $e8 and uid = '$UB' and (info->>'app_meta_changed')::boolean")")

'== 9. 번호 동기화와 잠금 대기(B, 관리 API 번호 변경)'
[void](Q "insert into gt88_core.p_member values ('$UB', '$PB')")
$e9 = Get-EvMax
$x = Invoke-Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ phone = $PhoneX; phone_confirm = $true }
Add-Http 'P01' '대기 없는 확정 번호 변경' '200' $x "$($x.Ms)ms"
Add-Fact 'P02' '번호 동기화 실행 수|회원 표 번호 일치' '1|t' ("$(Get-Ev 'phone_sync' $UB $e9)|$(Q1 "select (select phone from gt88_core.p_member where id = '$UB') = (select phone from auth.users where id = '$UB')")")
"  phone_sync 정보: $(Q1 "select info::text from gt88_core.ev where ev = 'phone_sync' and id > $e9")"

# P1: U advisory 를 오래 쥔 거래가 있을 때, lock_timeout 2s 트리거
$bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-8-hold-advisory.sql') -Vars @{ U = $UB; SEC = '10' }
Wait-Hold
$e10 = Get-EvMax
$hs = @(Start-Gt88Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ phone = $PB; phone_confirm = $true })
Start-Sleep -Milliseconds 500
$hs += Start-Gt88Http POST "$api/auth/v1/token?grant_type=password" $pub @{ phone = $PhoneX; password = $PwB }
$res = Wait-Gt88HttpAll $hs
$hold = Wait-Gt88Bg $bg
Add-Fact 'P03' 'advisory 10s 유지 중 번호 변경(트리거 lock_timeout 2s) 응답' '500 unexpected_failure' ("$($res[0].Status) $(Get-ErrCode $res[0])") "$($res[0].Ms)ms"
"  같은 사용자 비밀번호 로그인(0.5s 뒤 시작): $($res[1].Status) $(Get-ErrCode $res[1]) $($res[1].Ms)ms, 번호 변경 응답보다 $($res[1].Ms + 500 - $res[0].Ms)ms 뒤 완료 / 유지 거래 $($hold.Ms)ms exit $($hold.ExitCode)"
Add-Fact 'P04' '실패 뒤 auth 번호 불변|회원 표 불변|동기화 기록 0' "t|t|0" ("$(Q1 "select phone = '$PhoneX' from auth.users where id = '$UB'")|$(Q1 "select phone = '$PhoneX' from gt88_core.p_member where id = '$UB'")|$(Get-Ev 'phone_sync' $UB $e10)")

# P2: 같은 유지(6s), lock_timeout 15s → 대기 후 성공, 그동안 같은 사용자 로그인 지연
Set-PhoneLockTimeout '15s'
$bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-8-hold-advisory.sql') -Vars @{ U = $UB; SEC = '6' }
Wait-Hold
$e11 = Get-EvMax
$hs = @(Start-Gt88Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ phone = $PB; phone_confirm = $true })
Start-Sleep -Milliseconds 500
$hs += Start-Gt88Http POST "$api/auth/v1/token?grant_type=password" $pub @{ phone = $PhoneX; password = $PwB }
$res = Wait-Gt88HttpAll $hs
$hold = Wait-Gt88Bg $bg
Add-Http 'P05' 'advisory 6s 유지 중 번호 변경(lock_timeout 15s) 응답' '200' $res[0] "$($res[0].Ms)ms"
Add-Fact 'P05b' '대기 뒤 성공한 번호 변경의 동기화 수|회원 표 일치' '1|t' ("$(Get-Ev 'phone_sync' $UB $e11)|$(Q1 "select (select phone from gt88_core.p_member where id = '$UB') = (select phone from auth.users where id = '$UB')")")
"  phone_sync 대기: $(Q1 "select info->>'wait_ms' from gt88_core.ev where ev = 'phone_sync' and id > $e11") ms, 유지 해제 뒤 동기화까지 $(Get-EvAfterHoldMs 'phone_sync' $UB $e11 $hold) ms(DB 시계) / 같은 사용자 로그인(옛 번호, 0.5s 뒤): $($res[1].Status) $(Get-ErrCode $res[1]) $($res[1].Ms)ms, 번호 변경 응답보다 $($res[1].Ms + 500 - $res[0].Ms)ms 뒤 완료 / 유지 거래 $($hold.Ms)ms"

# P3: FK 행 쓰기(KEY SHARE)를 4s 쥔 동안 번호 변경(FOR UPDATE) 대기, 같은 사용자 로그인(키 아닌 갱신)은 대기 없음
$bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-8-hold-keyshare.sql') -Vars @{ U = $UB; SEC = '5' }
Wait-Hold
$e12 = Get-EvMax
$hs = @(Start-Gt88Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ phone = $PhoneX; phone_confirm = $true })
Start-Sleep -Milliseconds 500
$hs += Start-Gt88Http POST "$api/auth/v1/token?grant_type=password" $pub @{ phone = $PB; password = $PwB }
$res = Wait-Gt88HttpAll $hs
$hold = Wait-Gt88Bg $bg
Add-Http 'P06' 'FK 행 쓰기(KEY SHARE) 5s 유지 중 번호 변경 응답' '200' $res[0] "$($res[0].Ms)ms"
"  phone_sync 대기: $(Q1 "select info->>'wait_ms' from gt88_core.ev where ev = 'phone_sync' and id > $e12") ms, 유지 해제 뒤 번호 UPDATE 까지 $(Get-EvAfterHoldMs 'users_upd' $UB $e12 $hold "and (info->>'phone_changed')::boolean") ms(DB 시계) / 같은 사용자 로그인(0.5s 뒤): $($res[1].Status) $(Get-ErrCode $res[1]) $($res[1].Ms)ms, 번호 변경 응답보다 $($res[1].Ms + 500 - $res[0].Ms)ms 뒤 완료 / 유지 거래 $($hold.Ms)ms exit $($hold.ExitCode)"

# P3b: 같은 KEY SHARE 유지 중 번호 변경 없이 로그인만(키 아닌 갱신이 KEY SHARE 와 충돌하는지 분리)
$bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-8-hold-keyshare.sql') -Vars @{ U = $UB; SEC = '5' }
Wait-Hold
$e12b = Get-EvMax
$x = Login-Password $PhoneX $PwB
$hold = Wait-Gt88Bg $bg
Add-Http 'P06b' 'KEY SHARE 유지 중 번호 변경 없이 같은 사용자 로그인' '200' $x "$($x.Ms)ms"
"  로그인의 auth.users UPDATE 가 유지 해제보다 먼저 끝났는지(음수면 대기 없음): $(Get-EvAfterHoldMs 'users_upd' $UB $e12b $hold) ms(DB 시계)"

# P4: 교착 확인 — U advisory 유지(6s) → Auth 번호 변경(행 잠금 후 advisory 대기) → 설계 순서 앱 거래(FK 행 쓰기 → advisory)
$bg = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-8-hold-advisory.sql') -Vars @{ U = $UB; SEC = '6' }
Wait-Hold
$e13 = Get-EvMax
$hs = @(Start-Gt88Http PUT "$api/auth/v1/admin/users/$UB" $adm @{ phone = $PB; phone_confirm = $true })
Start-Sleep -Milliseconds 800
$app = Start-Gt88PsqlBg -T $T -File (Join-Path $dir '8-8-app-order.sql') -Vars @{ U = $UB } -AppName 'gt88_app'
$res = Wait-Gt88HttpAll $hs
$hold = Wait-Gt88Bg $bg
$appR = Wait-Gt88Bg $app
$dead = @($appR.Err + $hold.Err | Where-Object { $_ -match '40P01|deadlock' }).Count
Add-Http 'P07' '교착 시험: 유지 중 번호 변경 응답' '200' $res[0] "$($res[0].Ms)ms"
Add-Fact 'P08' '교착 시험: 앱 거래 완료|교착 오류 수' 'True|0' ("$([bool]($appR.Out -match 'APP_DONE'))|$dead") "앱 거래 $($appR.Ms)ms, 유지 $($hold.Ms)ms"
Set-PhoneLockTimeout '2s'

'== 10. 계정 삭제와 R-FK 런타임'
[void](Q "set role gt88_deploy; insert into gt88_core.r_moved values ('$UA'); insert into gt88_core.r_nv values ('$UA');")
[void](Q "insert into gt88_core.r_account values ('$UA')")
[void](Q "set role gt88_deploy; insert into gt88_core.r_member values ('$UA');")
Add-Fact 'D01' '배포 역할 소유 FK 표·대체안 1 표에 A 행 삽입(실제 계정)' '1|1|1|1' ("$(Q1 "select count(*) from gt88_core.r_moved where id = '$UA'")|$(Q1 "select count(*) from gt88_core.r_nv where id = '$UA'")|$(Q1 "select count(*) from gt88_core.r_account where id = '$UA'")|$(Q1 "select count(*) from gt88_core.r_member where id = '$UA'")")
$e14 = Get-EvMax
$sessA = Get-SessCount $UA
$x = Invoke-Http DELETE "$api/auth/v1/admin/users/$UA" $adm
Add-Http 'D02' '관리 API 로 A 계정 삭제' '200' $x "$($x.Ms)ms"
Add-Fact 'D03' '삭제의 users_del 수|연쇄 sess_del 수(삭제 전 세션 수와 같아야 함)' "1|$sessA" ("$(Get-Ev 'users_del' $UA $e14)|$(Get-Ev 'sess_del' $UA $e14)")
Add-Fact 'D04' '삭제 뒤 A 의 FK 표 행(r_moved|r_nv|r_account|r_member)과 미러 행' '0|0|0|0|0' ("$(Q1 "select count(*) from gt88_core.r_moved where id = '$UA'")|$(Q1 "select count(*) from gt88_core.r_nv where id = '$UA'")|$(Q1 "select count(*) from gt88_core.r_account where id = '$UA'")|$(Q1 "select count(*) from gt88_core.r_member where id = '$UA'")|$(Q1 "select count(*) from gt88_core.s_mirror where user_id = '$UA'")")

'== 11. 사용자 경로 확정 번호 변경(B → 시험 번호, 문자 없음)'
if ($PU1) {
    $tb = (Login-Password $PB $PwB).Json.access_token
    $e15 = Get-EvMax
    $x = Invoke-Http PUT "$api/auth/v1/user" (Auth-H $tb) @{ phone = $PU1 }
    Add-Http 'U01' '번호 변경 요청(확인 전)' '200' $x
    Add-Fact 'U02' '확인 전 phone_sync 수|auth 번호 불변' '0|t' ("$(Get-Ev 'phone_sync' $UB $e15)|$(Q1 "select phone = '$PB' from auth.users where id = '$UB'")")
    $x = Invoke-Http POST "$api/auth/v1/verify" (Auth-H $tb) @{ phone = $PU1; token = $OTP; type = 'phone_change' }
    Add-Http 'U03' '번호 변경 OTP 확인(phone_change)' '200' $x "$($x.Ms)ms"
    Add-Fact 'U04' '확인 뒤 phone_sync 수|회원 표 번호 일치' '1|t' ("$(Get-Ev 'phone_sync' $UB $e15)|$(Q1 "select (select phone from gt88_core.p_member where id = '$UB') = (select phone from auth.users where id = '$UB')")")
} else { '  로컬은 시험 번호가 하나라 생략(관리 API 경로만 시험)' }

'== 12. 관찰 합계'
"  전체 sess_truncate 실행 수: $(Q1 "select count(*) from gt88_core.ev where ev = 'sess_truncate'")"
"  이벤트 수: $((Q "select ev || '=' || count(*) from gt88_core.ev group by ev order by ev") -join ', ')"
$x = Invoke-Http DELETE "$api/auth/v1/admin/users/$UB" $adm
Add-Http 'D05' '관리 API 로 B 계정 삭제' '200' $x
Add-Fact 'D06' 'B 삭제의 users_del 수' '1' ([string](Get-Ev 'users_del' $UB 0))

'== 13. 문자 재요청 간격(시험 번호로 새 계정 OTP 요청, 끝 정리에서 삭제)'
# 같은 번호에 즉시 재요청 → 남은 초, 2초 뒤 재요청 → 남은 초, 그 남은 초 + 1초 뒤 재요청 → 200. 간격 = 즉시 재요청의 남은 초 + 1.
function Get-RetryAfter { param($R) $m = [regex]::Match([string]$R.Raw, 'after (\d+) seconds?'); if ($m.Success) { [int]$m.Groups[1].Value } else { -1 } }
$x = Invoke-Http POST "$api/auth/v1/otp" $pub @{ phone = $PB; create_user = $true }
Add-Http 'Q01' '재요청 간격 측정용 첫 OTP 요청' '200' $x
$r1 = Invoke-Http POST "$api/auth/v1/otp" $pub @{ phone = $PB; create_user = $true }
$n1 = Get-RetryAfter $r1
Start-Sleep -Seconds 2
$r2 = Invoke-Http POST "$api/auth/v1/otp" $pub @{ phone = $PB; create_user = $true }
$n2 = Get-RetryAfter $r2
"  즉시 재요청: $($r1.Status) $(Get-ErrCode $r1) after $n1 s / 2초 뒤: $($r2.Status) $(Get-ErrCode $r2) after $n2 s"
Add-Fact 'Q02' '즉시 재요청|2초 뒤 재요청(상태 오류코드)' '429 over_sms_send_rate_limit|429 over_sms_send_rate_limit' ("$($r1.Status) $(Get-ErrCode $r1)|$($r2.Status) $(Get-ErrCode $r2)")
$gapExpect = if ($Target -eq 'cloud') { '5' } else { '60' }
Add-Fact 'Q03' '문자 재요청 간격(초, 즉시 재요청의 남은 초 + 1). 문서 기준 60' $gapExpect ([string]($n1 + 1)) "2초 뒤 남은 초 $n2"
if ($n2 -ge 0) { Start-Sleep -Seconds ($n2 + 1) }
$r3 = Invoke-Http POST "$api/auth/v1/otp" $pub @{ phone = $PB; create_user = $true }
Add-Http 'Q04' '남은 초가 지난 뒤 재요청' '200' $r3 "2초 뒤 남은 초 + 1초($($n2 + 1)s) 대기"

'== 14. 정리'
if (-not $Keep) {
    $c = Invoke-Gt88Psql -T $T -File (Join-Path $dir '8-8-cleanup.sql') -Vars $cleanVars
    if ($c.ExitCode -ne 0) { $c.Err; throw '정리 실패' }
    $c.Out | Where-Object { $_ -like 'LEFT|*' }
}
'== 요약'
"SQL 판정: " + ((Write-Gt8Results $sqlChecks) | Select-Object -Last 1)
"HTTP·값 판정: " + ((Write-Gt8HttpResults $checks) | Select-Object -Last 1)
$http.Dispose()

Exit-Gt8Results $sqlChecks $checks   # 8-9: FAIL 이 있으면 종료 코드 1
