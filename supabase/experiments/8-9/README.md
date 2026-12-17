# 8-9 첫 마이그레이션 객체 시험

마이그레이션이 아니다. `supabase/migrations/20261217035041_first_migration_role_base.sql`이 만든 실제 객체를 로컬과 개발 클라우드에서 같은 스크립트로 시험한다. 시험 계정·시험 정책은 시작과 끝에 정리하고, 마이그레이션 객체는 남긴다. 결과 기록은 [2026-12-17 첫 마이그레이션](../../../docs/backend/evidence/2026-12-17-first-migration.md)에 있다.

| 파일 | 내용 |
|---|---|
| `run.ps1` | 실행기. G01 구성원 옵션(평소 INHERIT·SET 모두 FALSE) → 카탈로그 사실 → 시험 도구 SET 창 열기 → 정리 → SQL 시험 → Data API 노출·경계 → 관리 API 계정(세션 미러·래퍼·관리 표시 미러·31/01 안전망·번호 동기화·계정 잠금 lock_timeout) → OTP 가입 계정 → 계정 삭제 → 정기 대조 → 정리 → SET 창 닫기 → G02 |
| `lib89.ps1` | `postgres`→`gym_*` 구성원 옵션 확인(`Get-Gt89MemberState`)과 시험 도구용 SET 창(`Open-Gt89ToolSet`·`Close-Gt89ToolSet`: SET만 켜고 켜기 전 값으로 되돌림, INHERIT는 건드리지 않음) |
| `8-9-checks.sql` | 카탈로그·역할별 허용·거절·미러 트리거·31·01·번호 동기화·미러 DELETE 권한/정책 조합·정기 대조(시험 데이터는 한 거래 안에서 만들고 롤백). `SET ROLE`을 쓰므로 실행기가 연 SET 창 안에서 돈다 |
| `8-9-catalog.sql` | `FACT|키|값` 카탈로그 사실(로컬·클라우드 기본 권한 대조, 복원 전후 대조) |
| `8-9-restore.ps1` | 복원 순서 시험(결정 7 방식 (나)). 복원 동안만 복원 대상 역할의 SET·INHERIT를 켜고 [문서 6]에서 함께 끈다. `-DocOnly`면 문서 절차만, 기본은 실측 보완(함수 소유자 역할 private CREATE·INHERIT·SET 임시 부여, auth 트리거 재설치) 포함. `-NoSet`은 SET 없이 복원하는 측정 |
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
- `-DocOnly`·`-NoSet` 복원은 객체를 `postgres` 소유로 남기므로 로컬에서만 돌리고(스크립트가 클라우드를 거절) 끝나면 `db reset`한다.
- SET 옵션은 평소 FALSE다(사용자 결정 2026-12-17). 실행기가 강제 종료되어 시험 도구 SET 창이 열린 채 남으면 다음 실행의 G01이 FAIL한다. 그때는 `grant <6개 역할> to postgres with inherit false, set false`로 되돌린다.
- `run.ps1`은 OTP 요청 1건을 쓴다. 로컬 재요청 간격 60초 안에 다시 돌리지 않는다.
