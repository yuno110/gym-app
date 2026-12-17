# 8단계 여정 작업 3 · 가입 시험

마이그레이션이 아니다. `supabase/migrations/20261217094606_journey3_signup.sql`이 만든 실제 객체(03 `app.term_acceptances`, `core.check_terms`, 03 `complete_signup`과 가입 판정 도우미·정책용 함수)를 로컬과 개발 클라우드에서 시험한다. 결과 기록은 [2026-12-17 작업 3](../../../docs/backend/evidence/2026-12-17-journey-3.md)에 있다.

| 파일 | 내용 |
|---|---|
| `run.ps1` | 실행기. G01 구성원 옵션(16개 역할) → 시험 도구 SET 창 → 정리 → SQL 시험 → 잠금 대기 초과 → 별도 연결 동시 실행(K) → Data API(실제 OTP·JWT 가입 흐름) → 정리 → SET 창 닫기 → G02 |
| `j3-checks.sql` | C 카탈로그(작업 3 까지의 전체 스냅숏), P 역할별 허용·거절, G 03 계약·T01 가입 초기 분기(만 14세 경계, otp 10분, 확정 번호, 다른 로그인 수단·MFA·관리 표시·27, 번호 점유, 세션, 약관, 입력), GM 가입 경로 정책의 행 경계. 시험 데이터·시험 약관은 거래 안에서만 만들고 롤백 |
| `j3-vars.sql`·`j3-setup.sql` | 고정 UUID·가짜 번호, 시험 계정 18개와 거래 안 시험 약관(O1 경유), 요청 문맥 도우미(`pg_temp.gtj3_claims`) |
| `j3-hold.sql`·`j3-lock.sql` | 다른 연결이 계정 잠금(72001)을 쥔 동안 `lock_timeout` 1초로 TEMPORARILY_UNAVAILABLE·효과 0건(31 쓰기 포함) |
| `j3-k-*.sql` | K 절: 커밋한 시험 계정(`j3-k-fixture.sql`)으로 두 연결을 동시에 돌린다. 두 기기 동시 가입, 잠금 대기 중 관리 표시·이메일, 번호 변경 선착(가)·가입 선착(나), 가입 거래 중 Auth 비키 갱신 |
| `j3-inject.sql` | (로컬) HTTP 응답 유실 시험용 03 삽입 실패 주입 트리거 켜기·끄기 |
| `j3-cleanup.sql` | 시험 계정·01·03·25 시험 행·시험 객체 정리와 남은 수 확인 |

## 실행(저장소 루트)

```powershell
.\node_modules\.bin\supabase.cmd start
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-3\run.ps1 -Target local
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-3\run.ps1 -Target cloud -EnvFile .env.cloud
.\node_modules\.bin\supabase.cmd stop
```

- 종료 코드: 기대와 다른 판정이 있으면 1(`../lib.ps1`의 `Exit-Gt8Results`).
- 로컬은 `supabase/config.jsonc`의 시험 OTP 번호 …0002·…0003·…0004 를 한 번씩 쓴다(같은 번호 재요청 간격 60초 안에 다시 돌리지 않는다). 약관 공개 사이트 W 를 포트 8790 에서 잠시 띄워 현행 term_id 를 받는다.
- 클라우드는 02 행을 만들지 않는다(오케스트레이터 결정 2026-12-17). SQL 은 거래 안에서만 시험 약관을 게시하고 롤백, 실제 JWT 가입 흐름은 TERMS_CHANGED 까지다. 두 회원 유효 세션·03 유실 뒤 02, K 절의 동시 가입·가입 선착 번호 변경은 커밋된 약관이 필요해 로컬만 한다. 시험 번호는 `.env.cloud`의 두 개(GT88_TEST_PHONE_A·B)만 쓴다.
- 비밀값은 `GT88_*` 환경 변수로만 읽는다. 클라우드 실행 출력은 파일로 받아 `.env.cloud` 값 등장 횟수를 센 뒤 연다.
- 실행기가 강제 종료되어 시험 도구 SET 창이 열린 채 남으면 다음 실행의 G01 이 FAIL 한다. 그때는 `grant <16개 역할> to postgres with inherit false, set false`로 되돌린다. 주입 트리거(`gtj3_fail_insert`)가 남으면 `j3-cleanup.sql`이 지운다.
- 8-9 실행기(`../8-9/run.ps1`)와 작업 2 실행기(`../journey-2/run.ps1`)도 같은 DB 에서 계속 통과해야 한다. 작업 3 에서 두 실행기의 카탈로그 스냅숏을 앞 객체 이름으로 한정하고, 기존 객체에 늘어난 권한은 기대값을 바꿨다(대응표는 실행 기록).
