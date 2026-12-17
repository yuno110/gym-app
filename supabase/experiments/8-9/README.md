# 8-9 첫 마이그레이션 객체 시험

마이그레이션이 아니다. `supabase/migrations/20261217035041_first_migration_role_base.sql`이 만든 실제 객체를 로컬과 개발 클라우드에서 같은 스크립트로 시험한다. 시험 계정·시험 정책은 시작과 끝에 정리하고, 마이그레이션 객체는 남긴다. 결과 기록은 [2026-12-17 첫 마이그레이션](../../../docs/backend/evidence/2026-12-17-first-migration.md)에 있다.

| 파일 | 내용 |
|---|---|
| `run.ps1` | 실행기. 정리 → 카탈로그 사실 → SQL 시험 → Data API 노출·경계 → 관리 API 계정(세션 미러·래퍼·관리 표시 미러·31/01 안전망·번호 동기화·계정 잠금 lock_timeout) → OTP 가입 계정 → 계정 삭제 → 정기 대조 → 정리 |
| `8-9-checks.sql` | 카탈로그·역할별 허용·거절·미러 트리거·31·01·번호 동기화·미러 DELETE 권한/정책 조합·정기 대조(시험 데이터는 한 거래 안에서 만들고 롤백) |
| `8-9-catalog.sql` | `FACT|키|값` 카탈로그 사실(로컬·클라우드 기본 권한 대조, 복원 전후 대조) |
| `8-9-restore.ps1` | 복원 순서 시험(결정 7 방식 (나)). `-DocOnly`면 문서 절차만, 기본은 실측 보완(함수 소유자 역할 private CREATE·INHERIT 임시 부여, auth 트리거 재설치) 포함 |
| `8-9-restore-seed.sql`·`-verify.sql`·`-unseed.sql`·`-triggers.sql` | 복원 시험 데이터, 추가 사실·런타임, 정리, auth 트리거 재설치(마이그레이션 11절과 같은 문장) |
| `8-9-seed-member.sql`·`8-9-unseed-member.sql` | 시험 계정의 31·01 행(01 쓰기 업무 함수가 아직 없어 거래 안에서만 시험 정책 사용) |
| `8-9-wrappers.sql`, `8-9-hold-account.sql`, `8-9-phone-update.sql`, `8-9-cleanup.sql` | 래퍼 판정, 계정 잠금 유지, SQL 경로 번호 변경, 정리 |

## 실행(저장소 루트)

```powershell
.\node_modules\.bin\supabase.cmd start
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\run.ps1 -Target local -FactsOut <임시 파일>
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\8-9-restore.ps1 -Target local      # 끝나면 db reset 권장
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\run.ps1 -Target cloud -EnvFile .env.cloud -FactsOut <임시 파일>
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-9\8-9-restore.ps1 -Target cloud -EnvFile .env.cloud
.\node_modules\.bin\supabase.cmd stop
```

- 종료 코드: 기대와 다른 판정이 있으면 1(`../lib.ps1`의 `Exit-Gt8Results`).
- 비밀값은 `GT88_*` 환경 변수로만 읽는다(`../8-8-cloud/README.md`). 클라우드 실행 출력은 파일로 받아 `.env.cloud` 값 등장 횟수를 센 뒤 연다.
- `-DocOnly` 복원은 트리거 함수를 `postgres` 소유로 남기므로 로컬에서만 돌리고 끝나면 `db reset`한다.
- `run.ps1`은 OTP 요청 1건을 쓴다. 로컬 재요청 간격 60초 안에 다시 돌리지 않는다.
