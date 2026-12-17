# 8-9 실행기 공용: postgres 의 gym_* 구성원 옵션(INHERIT·SET) 확인과 시험 도구용 SET 창
# 평소 상태는 INHERIT FALSE·SET FALSE(사용자 결정 2026-12-17: SET TRUE 는 배포할 때만). 마이그레이션은 거래 안에서 켰다 끈다.
# 시험 SQL 은 SET ROLE 로 각 소유자 권한을 시험하므로, 실행기가 SET 만 잠시 켜고(INHERIT 는 건드리지 않음)
# 끝나면 켜기 전 값으로 되돌린다. 되돌린 뒤의 상태는 호출자가 Get-Gt89MemberState 로 판정한다.
# lib88.ps1 을 먼저 불러야 한다(Invoke-Gt88Query).

$script:Gt89Roles = @('gym_admin_flag_mirror', 'gym_deploy', 'gym_incomplete_cleanup', 'gym_phone_sync', 'gym_session_mirror', 'gym_signup')
# 평소 상태의 기대값: 역할마다 구성원 행 2개(postgres 가 받은 자동 ADMIN 행 + 마이그레이션이 만든 명시 행), INHERIT·SET 모두 FALSE
$script:Gt89MemberIdle = (($script:Gt89Roles | ForEach-Object { "${_}:rows=2:inherit=false:set=false" }) -join ',')

# 역할별 postgres 구성원 행 수와 INHERIT·SET 이 하나라도 TRUE 인지(행이 없으면 rows=0, 옵션은 none)
function Get-Gt89MemberState {
    param([Parameter(Mandatory)] $T)
    [string]((Invoke-Gt88Query -T $T -Sql @"
select string_agg(x, ',' order by x) from (
  select r.rolname || ':rows=' || count(m.roleid) || ':inherit=' || coalesce(bool_or(m.inherit_option)::text, 'none')
         || ':set=' || coalesce(bool_or(m.set_option)::text, 'none') as x
    from pg_roles r left join pg_auth_members m on m.roleid = r.oid and m.member = 'postgres'::regrole
   where r.rolname = any (array['gym_admin_flag_mirror', 'gym_deploy', 'gym_incomplete_cleanup', 'gym_phone_sync', 'gym_session_mirror', 'gym_signup']) group by r.rolname) s;   -- 작업 2(2026-12-17): 8-9 역할 6개로 한정(뒤 작업의 gym 역할은 각 작업 실행기가 본다)
"@) | Select-Object -First 1)
}

# 명시 구성원 행(grantor postgres, ADMIN 아님)의 역할별 SET 값. 시험 도구 창이 되돌릴 때 쓴다.
function Get-Gt89SetOptions {
    param([Parameter(Mandatory)] $T)
    $h = @{}
    foreach ($l in (Invoke-Gt88Query -T $T -Sql "select r.rolname || '=' || m.set_option from pg_auth_members m join pg_roles r on r.oid = m.roleid where m.member = 'postgres'::regrole and r.rolname like 'gym\_%' and not m.admin_option and m.grantor = 'postgres'::regrole order by 1;")) {
        $k, $v = $l -split '=', 2; $h[$k] = $v
    }
    $h
}

# SET 옵션만 바꾼다(INHERIT 는 그대로). 명시 행이 없는 역할에 GRANT 하면 INHERIT 가 postgres 의 기본값으로 새로 생기므로 그런 경우는 거절한다.
function Set-Gt89SetOption {
    param([Parameter(Mandatory)] $T, [Parameter(Mandatory)] [string[]]$Roles, [Parameter(Mandatory)] [ValidateSet('true', 'false')] [string]$Value)
    $cur = Get-Gt89SetOptions $T
    foreach ($r in $Roles) {
        if ($script:Gt89Roles -notcontains $r) { throw "gym 역할이 아님: $r" }
        if (-not $cur.ContainsKey($r)) { throw "postgres 의 $r 명시 구성원 행이 없음(마이그레이션 상태 확인 필요)" }
    }
    [void](Invoke-Gt88Query -T $T -Sql "grant $($Roles -join ', ') to postgres with set $Value;")
}

# 시험 도구용 SET 창: 6개 역할 SET 을 켜고 켜기 전 값을 돌려준다. 호출자는 try/finally 의 finally 에서 Close 를 부른다.
#   $w = Open-Gt89ToolSet $T; try { ... } finally { Close-Gt89ToolSet $T $w }
function Open-Gt89ToolSet {
    param([Parameter(Mandatory)] $T)
    $prev = Get-Gt89SetOptions $T
    foreach ($r in $script:Gt89Roles) { if (-not $prev.ContainsKey($r)) { throw "postgres 의 $r 명시 구성원 행이 없음(마이그레이션 상태 확인 필요)" } }
    Set-Gt89SetOption $T $script:Gt89Roles 'true'
    $prev
}
# 켜기 전 값으로 역할마다 되돌린다.
function Close-Gt89ToolSet {
    param([Parameter(Mandatory)] $T, [Parameter(Mandatory)] [hashtable]$Prev)
    foreach ($v in 'true', 'false') {
        $rs = @($script:Gt89Roles | Where-Object { $Prev[$_] -eq $v })
        if ($rs) { Set-Gt89SetOption $T $rs $v }
    }
}
