# 8단계 여정 작업 4 · 센터·관리자 권한 시험

마이그레이션이 아니다. `supabase/migrations/20261217110737_journey4_centers_admin.sql`과 후속 `20261217124242_journey4_privilege_followup.sql`(검증 반영: 04 granted_at SELECT 회수, 4인자 check_actor admin 분기의 25 종료 표식)이 만든 실제 객체(04·05·06·07·08·11·12·13·21 표, O2 `provision_center`·`edit_center`, O3 `grant_admin`·`revoke_admin`, 05 `search_centers`·09 `list_my_centers`·X3 `list_join_requests`, check_actor 의 04 매핑·관리자 A(C)·등록 M(C) 판정과 정책용 함수)와 로컬 시드(`supabase/seed-centers.sql`)를 로컬과 개발 클라우드에서 시험한다. 결과 기록은 [2026-12-17 작업 4](../../../docs/backend/evidence/2026-12-17-journey-4.md)에 있다.

| 파일 | 내용 |
|---|---|
| `run.ps1` | 실행기. G01 구성원 옵션(21개 역할) → 시험 도구 SET 창 → 정리 → SQL 시험 → 권한 최소성 탐침 → U 잠금 대기 → [로컬] 같은 A 동시 부여 → [로컬] 시드 확인 → Data API(실제 OTP·JWT) → 정리 → SET 창 닫기 → G02 |
| `j4-checks.sql` | C 카탈로그(작업 4 까지의 전체 스냅숏), P 역할별 허용·거절, O O2·O3 계약과 04→31 RESTRICT, S 05, M 09, RM 회원 조회 정책 행 경계, A X3(A15~A20 두 자격 공존·admin 분기 25 종료 표식), RA 관리자 조회 정책 행 경계, B 04 매핑의 가입·02 차단. S14~S16 은 07:28 커서 규칙의 페이지 경계 모의, O39 는 D1 회수 뒤 O3 성공. 시험 데이터는 거래 안에서만 만들고 롤백 |
| `j4-privprobe.sql` | W 권한 최소성 탐침: 작업 4 가 준 열·함수·스키마 권한(115개)을 하나씩 빼고 운영·회원·관리자·배포 다섯 시나리오를 다시 돌려, 빼도 결과가 같은 권한(06:46 위반)이 없는지 본다. 한 거래 롤백(클라우드도 실행). stdout 에 권한별 PROBE 줄 |
| `j4-vars.sql`·`j4-setup.sql` | 고정 UUID(…49xxxx)·가짜 번호, 시험 계정 9개·센터 7곳(O2)·관리 권한(O3)·신청·센터 회원·알림과 거래 안 시험 약관(O1), 요청 문맥 도우미(`pg_temp.gtj4_claims`) |
| `j4-hold.sql`·`j4-lock.sql` | 다른 연결이 계정 잠금(72001)을 쥔 동안 grant_admin 이 기다리고 `lock_timeout` 1초로 끝나면 31·04 쓰기까지 되돌림 |
| `j4-race-setup.sql`·`j4-race-hold.sql`·`j4-race.sql` | (로컬) 같은 (C,U,A) grant_admin 을 두 연결이 겹쳐 부르면 뒤 호출은 GT409 "같은 A 가 동시에 생김", 커밋 뒤 재시도는 A. 계정·센터·04 를 커밋하므로 클라우드에서는 하지 않음 |
| `j4-http-fixture.sql`·`j4-http-admin.sql` | (로컬) 실제 가입한 회원 E 의 시드 센터 pending 신청(시험 정책으로 커밋), 운영 실행 역할의 O3 부여·회수 |
| `j4-cleanup.sql` | 시험 계정·01·04·06·07·08·21·25·03·시험 센터·시험 객체 정리와 남은 수 확인(시드는 남김) |

## 실행(저장소 루트)

```powershell
.\node_modules\.bin\supabase.cmd start
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-4\run.ps1 -Target local
powershell -ExecutionPolicy Bypass -File supabase\experiments\journey-4\run.ps1 -Target cloud -EnvFile .env.cloud
.\node_modules\.bin\supabase.cmd stop
```

- 종료 코드: 기대와 다른 판정이 있으면 1(`../lib.ps1`의 `Exit-Gt8Results`).
- 로컬은 `supabase/config.jsonc`의 시험 OTP 번호 …0005(회원 E)·…0006(미완료 F)을 한 번씩 쓴다(같은 번호 재요청 간격 60초 안에 다시 돌리지 않는다). 관리자 G 는 관리 API 로 만든 비밀번호 계정이다(관리자 로그인 수단 결정이 아님).
- 클라우드는 지울 수 없는 행(05·04 센터 보존, 01·02)을 커밋하지 않는다(오케스트레이터 결정 2026-12-17). SQL 은 거래 안에서만 O2·O3·시험 약관·신청을 만들고 롤백, 실제 JWT 는 행이 필요 없는 경로(미완료·관리자 전용·회원 아닌 X3·종료 세션·노출 스키마)만 한다. 시험 번호는 `.env.cloud`의 두 개(GT88_TEST_PHONE_A·B)만 쓴다.
- 비밀값은 `GT88_*` 환경 변수로만 읽는다. 클라우드 실행 출력은 파일로 받아 `.env.cloud` 값 등장 횟수를 센 뒤 연다.
- 실행기가 강제 종료되어 시험 도구 SET 창이 열린 채 남으면 다음 실행의 G01 이 FAIL 한다. 그때는 `grant <21개 역할> to postgres with inherit false, set false`로 되돌린다. 끝 정리에서 실패해도 SET 창은 닫는다.
- psql 의 `\warn` 기대 문자열 안에서 `:이름`은 psql 변수로 바뀐다. 기대값에 `:n`·`:C3` 같은 변수 이름이 이어지지 않게 구분자를 고른다(예: C13 의 삭제 동작은 `/`).
- 8-9·작업 2·작업 3 실행기도 같은 DB 에서 계속 통과해야 한다. 작업 4 에서 세 실행기의 카탈로그 스냅숏을 앞 작업의 역할·표·함수·정책 이름으로 한정하고, 기존 객체 권한이 바뀐 것(auth_phone_confirmed 회수, 잠금 함수의 새 EXECUTE)은 기대값을 바꿨다(대응표는 실행 기록 5절).
