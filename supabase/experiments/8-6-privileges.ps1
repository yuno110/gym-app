# 8-6 DB 권한 모의 시험 실행기
# 사용: 저장소 루트에서 로컬 스택을 띄운 뒤(상태 검사 무시 기동도 가능)
#   powershell -ExecutionPolicy Bypass -File supabase\experiments\8-6-privileges.ps1 [-Keep] [-LogDir <경로>] [-Phone <가짜 번호>]
# 순서: 정리 → SQL 시험(역할별 새 연결) → Data API 실제 호출 → 정리(-Keep 이면 남김)
# 남기는 것: PASS/FAIL 판정 줄. 키·토큰·암호·번호는 출력하지 않는다.
param(
    [switch]$Keep,
    [string]$LogDir = (Join-Path $env:TEMP 'gt8-logs'),
    # Data API 시험 계정의 가짜 번호. 정리 스크립트에도 이 값을 넘긴다.
    [ValidatePattern('^8210[0-9]{8}$')] [string]$Phone = '821000000086'
)
. (Join-Path $PSScriptRoot 'lib.ps1')
$ctx = Get-Gt8Context
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$cleanup = Join-Path $PSScriptRoot '8-6-privileges-cleanup.sql'
$main = Join-Path $PSScriptRoot '8-6-privileges.sql'

'== 1. 이전 시험 객체 정리'
$c = Invoke-Gt8Psql -Ctx $ctx -File $cleanup -User supabase_admin -Vars @{ PHONE = $Phone }
if ($c.ExitCode -ne 0) { $c.Err; throw '정리 실패' }

'== 2. SQL 시험 (관리 계정 postgres 로 시작, CHECK 마다 지정 주체의 새 연결)'
$r = Invoke-Gt8Psql -Ctx $ctx -File $main -User postgres
$r.Out | Set-Content -Encoding UTF8 (Join-Path $LogDir '8-6-sql-stdout.txt')
$r.Err | Set-Content -Encoding UTF8 (Join-Path $LogDir '8-6-sql-stderr.txt')
$sql = Read-Gt8Checks -Lines $r.Err
Write-Gt8Results $sql

'== 3. Data API 실제 호출'
$pub = @{ apikey = $ctx.Publishable }
$adm = @{ apikey = $ctx.Secret }
# REST 스키마 캐시가 시험 함수를 읽을 때까지 대기(재시도 간격 때문에 최대 90초)
$ready = $false
for ($i = 0; $i -lt 45; $i++) {
    $h = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_public_ping" -Headers $pub -Body @{}
    if ($h.Status -eq 200) { $ready = $true; break }
    Start-Sleep -Seconds 2
}
"REST 준비: $ready"

# 실제 authenticated 토큰: 관리 API 로 번호 확정 계정을 만들고 비밀번호 로그인(문자 발송 없음)
$pw = New-Gt8Password
$u = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/auth/v1/admin/users" -Headers $adm -Body @{ phone = $phone; password = $pw; phone_confirm = $true }
"시험 계정 생성: $($u.Status)"
$uid = $u.Json.id
$login = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/auth/v1/token?grant_type=password" -Headers $pub -Body @{ phone = $phone; password = $pw }
"비밀번호 로그인: $($login.Status)"
$tok = $login.Json.access_token
$claims = ConvertFrom-Gt8Jwt $tok
"토큰 role=$($claims.role), sub 일치=$($claims.sub -eq $uid)"

# 이 계정 소유 행 2개를 넣는다(관리 계정)
$seed = Join-Path $LogDir 'gt8-seed.sql'
"insert into gt8_core.items values (11, '$uid', 'h-1', 'x'), (12, '$uid', 'h-2', 'x');" | Set-Content -Encoding ASCII $seed
$s = Invoke-Gt8Psql -Ctx $ctx -File $seed -User supabase_admin
Remove-Item $seed

$auth = @{ apikey = $ctx.Publishable; Authorization = "Bearer $tok" }
$http = @()
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_public_ping" -Headers $pub -Body @{}
$http += New-Gt8HttpCheck 'H01' 'anon' 'rpc gt8_public_ping' '200' $x "본문 $($x.Raw)"
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_my_items" -Headers $pub -Body @{}
$http += New-Gt8HttpCheck 'H02' 'anon' 'rpc gt8_my_items (authenticated 전용)' '401 42501' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_not_granted" -Headers $pub -Body @{}
$http += New-Gt8HttpCheck 'H03' 'anon' 'rpc gt8_not_granted' '401 42501' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_legacy" -Headers $pub -Body @{}
$http += New-Gt8HttpCheck 'H04' 'anon' 'rpc gt8_legacy (PUBLIC 회수 뒤)' '401 42501' $x
$x = Invoke-Gt8Http -Method GET -Url "$($ctx.ApiUrl)/rest/v1/items?select=id" -Headers ($pub + @{ 'Accept-Profile' = 'gt8_core' })
$http += New-Gt8HttpCheck 'H05' 'anon' 'core 원표 GET (Accept-Profile gt8_core)' '406 PGRST106' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/my_items" -Headers ($pub + @{ 'Content-Profile' = 'gt8_private' }) -Body @{}
$http += New-Gt8HttpCheck 'H06' 'anon' 'private 함수 직접 RPC (Content-Profile gt8_private)' '406 PGRST106' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_public_ping" -Headers $auth -Body @{}
$http += New-Gt8HttpCheck 'H11' 'authenticated' 'rpc gt8_public_ping' '200' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_my_items" -Headers $auth -Body @{}
$n = if ($x.Json) { @($x.Json).Count } else { 0 }
$ids = (@($x.Json) | ForEach-Object { $_.id } | Sort-Object) -join ','
# 시드 2행(11·12)만 이 계정 소유. 상태 코드·행 수·행 ID 를 모두 단정한다.
$http += New-Gt8Fact 'H12' 'authenticated' 'rpc gt8_my_items → 본인 2행만 (상태/행 수/id)' '200/2/11,12' "$($x.Status)/$n/$ids"
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_legacy" -Headers $auth -Body @{}
$http += New-Gt8HttpCheck 'H13' 'authenticated' 'rpc gt8_legacy (PUBLIC 회수 뒤)' '403 42501' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/gt8_not_granted" -Headers $auth -Body @{}
$http += New-Gt8HttpCheck 'H14' 'authenticated' 'rpc gt8_not_granted' '403 42501' $x
$x = Invoke-Gt8Http -Method GET -Url "$($ctx.ApiUrl)/rest/v1/items?select=id" -Headers $auth
$http += New-Gt8HttpCheck 'H15' 'authenticated' 'api 에 없는 원표 GET' '404 PGRST205' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/items" -Headers ($auth + @{ 'Content-Profile' = 'gt8_core' }) -Body @{ id = 95; owner_uid = $uid; title = 't'; secret = 's' }
$http += New-Gt8HttpCheck 'H16' 'authenticated' 'core 원표 직접 쓰기 (Content-Profile gt8_core)' '406 PGRST106' $x
$x = Invoke-Gt8Http -Method POST -Url "$($ctx.ApiUrl)/rest/v1/rpc/server_task" -Headers ($auth + @{ 'Content-Profile' = 'gt8_private' }) -Body @{}
$http += New-Gt8HttpCheck 'H17' 'authenticated' '서버 전용 private 함수 RPC' '406 PGRST106' $x
$x = Invoke-Gt8Http -Method GET -Url "$($ctx.ApiUrl)/rest/v1/users?select=id" -Headers ($auth + @{ 'Accept-Profile' = 'auth' })
$http += New-Gt8HttpCheck 'H18' 'authenticated' 'auth.users GET (Accept-Profile auth)' '406 PGRST106' $x
Write-Gt8HttpResults $http

if ($uid) {
    $d = Invoke-Gt8Http -Method DELETE -Url "$($ctx.ApiUrl)/auth/v1/admin/users/$uid" -Headers $adm
    "시험 계정 삭제: $($d.Status)"
}

if (-not $Keep) {
    '== 4. 정리'
    $c = Invoke-Gt8Psql -Ctx $ctx -File $cleanup -User supabase_admin -Vars @{ PHONE = $Phone }
    $c.Out
    if ($c.ExitCode -ne 0) { $c.Err; throw '정리 실패' }
} else {
    '== 4. -Keep: 시험 객체를 남김(끝나면 8-6-privileges-cleanup.sql 또는 db reset)'
}

Exit-Gt8Results $sql $http   # 8-9: FAIL 이 있으면 종료 코드 1
