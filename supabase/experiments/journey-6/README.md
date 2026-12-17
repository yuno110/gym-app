# 8단계 여정 작업 6 · 업무 거래 기반 실험

마이그레이션 `supabase/migrations/20261217164307_journey6_business_tx.sql`과 후속 `20261217181423_journey6_center_fk_followup.sql`(센터 단일 FK, 독립 검증 결함 D1)의 실제 객체를 시험한다. 결과 기록은 [docs/backend/evidence/2026-12-18-journey-6.md](../../../docs/backend/evidence/2026-12-18-journey-6.md).

| 파일 | 내용 |
|---|---|
| `run.ps1` | 실행기. `-Target local`·`-Target cloud -EnvFile .env.cloud`. `-SkipProbe` 면 권한 탐침을 건너뛴다 |
| `j6-vars.sql` | 시험 고정 UUID·가짜 번호·시험 토큰(…69xxxx) |
| `j6-setup.sql` | 거래 안 시험 데이터와 시험 전용 실행 역할 `gtj6_exec`(작업 7 의 실행 소유자 자리, 롤백) |
| `j6-checks.sql` | 판정 C·P·N·D·X·L·E·W·T·K(한 거래 롤백, 로컬·클라우드 같은 파일) |
| `j6-privprobe.sql` | 권한 최소성 탐침 WP(작업 6 이 준 권한을 하나씩 빼고 시나리오 재실행, 한 거래 롤백. j6-checks 의 마감 대기 정리 W 와 구분) |
| `j6-http-fixture.sql` | 로컬 전용 커밋 시험 데이터(시험 센터·관리 계정·회차·수강권·커밋 역할 `gtj6_exec`) |
| `j6-tx.sql` | 로컬 전용 업무 거래 한 건(별도 연결 커밋, `-v FAIL=1` 이면 업무 끝 실패 주입) |
| `j6-cleanup.sql` | 시험 계정·시험 행·시험 정책·`gtj6_exec` 정리. 남은 수를 `LEFT|` 줄로 낸다 |

- 로컬 시험 OTP 번호는 `config.jsonc` `test_otp`의 …0007(회원 H)·…0008(회원 K)이다. 같은 번호 재요청 간격 60초 때문에 60초 안에 다시 돌리지 않는다.
- 클라우드는 지울 수 없는 행을 커밋하지 않는다. SQL 은 모두 롤백 거래이고, 실제 JWT 는 미완료 회원의 거절 경로만 쓴다. 두 회원의 실제 HTTP 32 등록과 커밋 업무 거래는 로컬만이다.
- 출력은 `PASS/FAIL` 판정 줄과 확장 상태 `INFO|` 줄이다. 키·토큰·암호·번호·OTP·사용자 ID 는 내지 않는다.
- psql 메타 명령(`\warn`)은 `:이름` 꼴을 변수로 펼친다. 기대값에 `:N1` 같은 변수 이름을 쓰지 않는다(j6-checks 의 W04 는 `(N1)` 꼴).
