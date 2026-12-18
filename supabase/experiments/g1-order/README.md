# G1 접수 순서와 복구 실험

작업 10까지 적용한 **폐기용 로컬 backend-local 전용**이다. 실행마다 로컬 시험 회원과 거래를 커밋하고 각 시나리오 끝에 `db reset --local`로 DB 전체를 초기화한다. 공유 DB나 보존할 자료가 있는 환경에서 실행하지 않는다. 작업 7의 회귀에는 로컬 DB 컨테이너 재시작과 임시 예약도 포함된다. Docker Desktop은 켜 둔다.

## 실행

Windows PowerShell, Python 3, Node와 저장소의 고정 Supabase CLI 3.6.0을 사용한다. 작업 8의 보호 조건 때문에 별도 임시 디렉터리 아래 이름이 `backend-local`인 폴더에 같은 버전의 `supabase`, `terms-site`, `package.json`, `package-lock.json`을 복사한다. 다른 작업 폴더의 환경 파일은 복사하지 않는다. 해당 복사본에서 `npm ci`를 하거나 기존 고정 도구 폴더를 `node_modules` 경로로 참조한다. 이 프로젝트 ID를 쓰는 다른 작업을 모두 끝낸 뒤 루트에서 실행한다.

```powershell
$cli = '.\node_modules\.bin\supabase.cmd'
& $cli --version
& $cli start *> $null
if ($LASTEXITCODE) { throw '로컬 시작 실패' }
try {
    $state = docker exec supabase_db_backend-local psql -U postgres -Atc 'select (select count(*) from auth.users),(select count(*) from private.pending_commands),(select count(*) from app.bookings),(select count(*) from supabase_migrations.schema_migrations)'
    if ($LASTEXITCODE -or $state -ne '0|0|0|17') { throw '폐기용 스택과 이력 확인 필요' }
    & $cli db reset --local
    if ($LASTEXITCODE) { throw '초기화 실패' }
    python -B -X utf8 -u supabase/experiments/g1-order/run.py
    if ($LASTEXITCODE) { throw 'G1 검사 실패' }
} finally {
    & $cli stop
}
```

마지막 인자로 아래 이름을 공백으로 나열하면 해당 시나리오만 다시 실행한다. 각 이름 뒤 숫자가 작업 10 준비를 제외한 검사 수다. `Q|동작|UTC 접수 시각|가상 거래 ID|접수 순번`을 출력한다. 한 시각의 순서는 C 정렬의 가상 거래 ID로 대조한다. 순번은 격리 경계에 사용한다.

| 이름 | 재현 방법과 해석 |
|---|---|
| fixed | 직전 한국 16시를 D로 삼는다. 준비 거래가 남긴 해당 센터의 마지막 처리 기록을 비우고 임시 BEFORE INSERT 트리거로 26의 시각을 덮어쓴다. 22·24 준비 D−4초·D−3초, 타 센터 S2 D−1초, 23과 별도 수업 22 D−0.5초, S2와 마감 수업 22 D다. 타 센터는 미커밋, 23은 INSERT 직전에 각각 7초·5초 멈춘다. 실제 호출과 가상 잠금 관찰, 키·회원 대기, 실행 롤백, 인계, 재전송을 검사한다. DB가 실제로 그 시각에 진입했는지와 트리거 이전의 시각 검사는 이 시험으로 입증할 수 없다. |
| realtime | 클래스 표를 잠근 상태에서 조회 RPC 열 개가 접근 잠금을 기다리는 것을 확인하고 같은 PostgREST에 23을 제출한다. 제출 직전 DB 표본과 실제 진입 t를 비교한다. 별도 롤백 거래에서 마감만 이 t로 맞춰 등호를 확인한 뒤 실제 마감 조건으로 커밋하고 S2를 실행한다. |
| recovery | 별도 거래에서 pg_locks 조회 권한을 회수하고 롤백한다. 실제 23에 살아 있는 다른 거래의 번호를 관찰 목록으로 주입하고 H11의 충돌 쌍도 롤백 거래로 만든다. 중복 23과 대기 취소(25) 요청을 추가해 시계 고점만 앞으로 옮긴 뒤 중단·격리 처분·재개를 대조한다. 호스트 시계는 바꾸지 않는다. |
| scope | 실제 06의 타 센터 동일 키, 34 모양의 시험 행 앞뒤에서 S2와 22, 동시 접수 4개씩 총 12개의 같은 센터 06과 순차 실행을 검사한다. 시험 장벽은 해당 행만 직접 제거한다. 실제 탈퇴 실행은 포함하지 않는다. |

## 관련 회귀

같은 복사본의 초기화 직후, 위 `try` 안에서 아래 명령을 순차 실행한다. 이전 기동 시각이 남아 있으면 먼저 접수가 막혀 H11 이전에 끝날 수 있다. 작업 7 SQL은 `H11_SETTLED`가 없을 때 마지막으로 실행한 CHECK와 psql 오류 위치를 함께 확인한다.

```powershell
foreach ($n in 7,10) {
    powershell -NoProfile -ExecutionPolicy Bypass -File "supabase/experiments/journey-$n/run.ps1" -Target local
    if ($LASTEXITCODE) { throw "SQL $n" }
}
foreach ($name in '7/probe','7/multi','10/probe10','10/multi10','10/gates','10/transition10') {
    python -B -X utf8 "supabase/experiments/journey-$name.py"
    if ($LASTEXITCODE) { throw $name }
}
```

[실측 근거와 미확인 경로](../../../docs/backend/evidence/2026-12-18-g1-order.md)
