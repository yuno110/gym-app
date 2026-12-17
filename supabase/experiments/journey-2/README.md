# 8단계 여정 작업 2 · 가입 전 공통 계약 시험

마이그레이션이 아니다. `supabase/migrations/20261217061740_journey2_common_contract.sql`과 수정 마이그레이션 `20261217072838_journey2_member_row_policies.sql`(회원 경로 정책·01 열 권한)이 만든 실제 객체와 약관 공개 사이트 W(`terms-site/`)를 로컬과 개발 클라우드에서 시험한다. 결과 기록은 [2026-12-17 작업 2](../../../docs/backend/evidence/2026-12-17-journey-2.md)에 있다.

| 파일 | 내용 |
|---|---|
| `run.ps1` | 실행기. G01 구성원 옵션(16개 역할) → 시험 도구 SET 창 → 정리 → SQL 시험 → 잠금 대기 초과 → [로컬] W 미래 시행 준비 → 게시 순서 DB 쪽 → [로컬] W 시험 → Data API(실제 JWT) → 정리 → SET 창 닫기 → G02 |
| `j2-checks.sql` | C 카탈로그(확장된 전체 스냅숏), P 역할별 허용·거절, O O1·O4, S 세션 판정·01·02, U 04 즉시 변경과 X8, M 회원 경로 RLS 행 경계(요청 문맥을 둔 채 gym_member_read·gym_member_write 로 직접 전환해 01·25 의 타인 행 0행·자기 행만). 시험 데이터는 거래 안에서만 만들고 롤백 |
| `j2-vars.sql`·`j2-setup.sql` | 고정 UUID·가짜 번호, 시험 계정 6개(회원·미완료·관리 표시·27 삭제 대기·remove_device 표식) |
| `j2-hold.sql`·`j2-lock.sql` | 다른 연결이 25 요청 키 잠금을 쥔 동안 `lock_timeout` 1초로 TEMPORARILY_UNAVAILABLE·효과 0건 |
| `j2-terms.sql` | O1 게시 순서의 DB 쪽(실패 주입 → 재시도, DB 값 오기, 미래 시행 전환). `SNAP|이름|JSON`을 stdout 에 내고 거래를 롤백한다. 실행기가 이 스냅숏으로 W 쪽(build·verify)을 단계별로 재현한다 |
| `j2-seed-member.sql`·`j2-cleanup.sql` | Data API 시험 계정의 31·01 행 커밋(시험 정책), 시험 계정·01·25·시험 객체 정리와 남은 수 확인 |

## 실행(저장소 루트)

```powershell
.\node_modules\.bin\supabase.cmd start
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-2\run.ps1 -Target local
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-2\run.ps1 -Target cloud -EnvFile .env.cloud
.\node_modules\.bin\supabase.cmd stop
```

- 종료 코드: 기대와 다른 판정이 있으면 1(`../lib.ps1`의 `Exit-Gt8Results`).
- 로컬은 W 서버를 포트 8790(개발용 배포본)·8791(미래 시행·현행 없음 배포본)에서 잠시 띄웠다 끈다. 두 포트가 비어 있어야 한다.
- 클라우드는 02·28 행을 남기지 않는다(오케스트레이터 결정 2026-12-17). SQL 시험은 모두 롤백 거래이고, X1 은 빈 결과·열 제한 등 행 없이 되는 검사만, W 서버·W·DB 대조는 로컬만 한다. 시험 계정과 그 01·25 행은 끝에서 지우고 0건을 확인한다(Z01·Z02).
- 비밀값은 `GT88_*` 환경 변수로만 읽는다. 클라우드 실행 출력은 파일로 받아 `.env.cloud` 값 등장 횟수를 센 뒤 연다.
- 관리 API 호출은 HttpClient 로 한다. `Invoke-WebRequest`의 기본 User-Agent 는 클라우드 게이트웨이가 브라우저로 보고 secret 키를 401 로 거절했다.
- 잠금 보유 확인은 `pg_locks`(72002 이름 공간)로 한다. 클라우드 풀러를 거치면 `application_name`이 전달되지 않았다.
- 실행기가 강제 종료되어 시험 도구 SET 창이 열린 채 남으면 다음 실행의 G01 이 FAIL 한다. 그때는 `grant <16개 역할> to postgres with inherit false, set false`로 되돌린다.
- 8-9 실행기(`../8-9/run.ps1`)도 같은 DB 에서 계속 통과해야 한다. 작업 2에서 8-9 카탈로그 스냅숏을 8-9 객체 이름으로 한정했다(대응표는 실행 기록 5절).
