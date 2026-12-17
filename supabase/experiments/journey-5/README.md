# 8단계 여정 작업 5 · 신청 전 순서 실험

마이그레이션이 아니다. [05 2절](../../../docs/backend/05-database-functions.md#order)의 접수·실행 거래(:65~79)와 순서가 불명확할 때의 처리(:83~85)를 그대로 본뜬 **시험 전용 모형**으로, 첫 DB 진입 전 풀 대기와 진입 뒤 정지의 분리, 행을 쓰기 전 선행 거래의 가상 잠금(virtualxid) 관찰, 재시작·시계 역행 때 멈춤과 누락 없는 재개, 센터별 처리량·잠금 대기를 로컬에서 시험한다. 모형 객체(역할 `gtj5_owner`, 스키마 `gtj5`, 임시 진입 함수 `api.gtj5_*`)는 실행 처음과 끝에 지우고 잔여 0 을 판정한다(Z01~Z05). 영구 마이그레이션·`config.jsonc`·시드는 바꾸지 않는다. 결과 기록은 [2026-12-18 작업 5](../../../docs/backend/evidence/2026-12-18-journey-5.md)에 있다.

| 파일 | 내용 |
|---|---|
| `run.ps1` | 로컬 실행기. 정리 → 모형 설치 → 시나리오(`-Only` 로 고를 수 있음) → 원자료 저장 → 정리·잔여 확인. 기대와 다른 판정이 있으면 종료 코드 1 |
| `j5-setup.sql`·`j5-cleanup.sql` | 모형 설치(supabase_admin)와 정리·잔여 판정 |
| `j5-lib.ps1` | 여러 psql 연결을 별도 프로세스로 띄우는 도우미. 예정 시각까지는 클라이언트 쪽(`\! sleep`)에서 기다린다(DB 안에서 기다리면 그 연결이 virtualxid 를 쥐어 관찰 대상이 된다) |
| `j5-t21.ps1` | T21 모형: 마감 직전 취소의 접수·실행 정지(기록 전·커밋 전·키·회원 잠금), 실행 롤백, S1 인계, 같은 R 재전송, 접수 자체 롤백 8 변형과 관찰 끔 음성 대조 2 변형 |
| `j5-t30.ps1` | 환경·관찰 권한·비용·배경 보유자(env), 관찰 실패(obs), 가상 ID 재사용(vxid), 장기 거래(longtx), 풀 대기 두 경로(pool), 시계 역행(clock), 재시작 정상·비정상(restart·crash) |
| `j5-load.ps1` | 대량 경합 순서 불변식과 음성 대조(burst), 센터별 처리량·잠금 대기와 RPC 동시 접수(load), 25 보관 비용(retention, 실제 표에 넣고 롤백) |
| `j5-pool.mjs` | Node. RPC(PostgREST) 경로의 풀 대기·진입 뒤 대기 분리와 동시 접수(`--burst`) |
| `j5-cloud.ps1` | 개발 클라우드 읽기 전용 확인 1회(오케스트레이터 승인 범위: 동시 연결 2개 이하, 10분 이내, 커밋·스키마·역할 변경 없음, postgres 비superuser 조회만) |
| `raw/` | 마지막 실행의 원자료(CSV·JSON·출력). `checks.txt`가 판정 목록, `run-output.txt`가 실행 출력, `cloud-*`가 클라우드 확인 결과(비밀값 대조 0 확인 뒤 저장) |

## 실행(저장소 루트)

```powershell
.\node_modules\.bin\supabase.cmd start
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-5\run.ps1                 # 전체, 약 5~6분
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-5\run.ps1 -Only t21,clock   # 일부
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-5\j5-cloud.ps1 -EnvFile .env.cloud > <출력 파일>
.\node_modules\.bin\supabase.cmd stop
```

- 이 작업 공간의 로컬 스택에서만 돌린다. `restart`·`crash` 시나리오는 **이 작업 공간 DB 컨테이너만** `docker restart`·`docker kill -s KILL` 뒤 `start` 한다. 재시작 직후 Auth 의 첫 요청 하나가 끊긴 풀 연결 때문에 500(57P01)일 수 있으니 다른 실행기는 잠시 뒤에 돌린다(기록 7절).
- 재시작 시나리오의 부하 클라이언트는 DB 컨테이너가 재시작돼도 살아 있도록 같은 이미지의 별도 컨테이너(`docker run --network …`)에서 pgbench 로 돈다. 로컬 DB 비밀번호는 `supabase status` 에서 메모리로만 읽어 `-e PGPASSWORD` 이름으로 넘긴다.
- 시계 역행은 실제 OS 시계를 바꾸지 않고 모형의 시험 전용 시계(`gtj5.now_t()` = `clock_timestamp()` + 보정값)에 음수 보정을 넣는다(05:366, 쟁점 3).
- PC 메모리를 고려해 동시 연결은 최대 40(+잠깐 동안의 새 연결 반복)으로 잡았다. 헤드리스 브라우저는 쓰지 않는다.
- 클라우드 스크립트의 출력은 파일로 받아 `.env.cloud` 값 등장 수를 센 뒤 연다. 스크립트도 저장 전에 값을 세고 있으면 가린다(C09).
