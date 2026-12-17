# 8-8 로컬·개발 클라우드 대조 스크립트

마이그레이션이 아니다. 로컬 Supabase와 개발 클라우드 프로젝트(무료 플랜)에서 같은 시험을 돌려 권한·Auth 동작 차이를 확인하고, 시험 객체와 시험 계정을 모두 지운다. 결과 기록은 [2026-12-17 클라우드 대조](../../../docs/backend/evidence/2026-12-17-cloud-compare.md)에 둔다. `supabase link`·`db push`는 하지 않는다(마이그레이션은 8-9).

| 파일 | 내용 |
|---|---|
| `lib88.ps1` | 공용 함수. 대상별 접속 정보, Docker 안 psql 실행(전경·배경), 관리 조회. `../lib.ps1`의 판정 함수를 재사용 |
| `run.ps1` | 실행기. 정리 → 카탈로그 → Auth·Data API 기본(노출 스키마 힌트 판정) → 트리거 없는 기준 지연 → 준비·정적 확인 → 세션 미러 → 관리 표시 미러 → 번호 동기화·잠금 대기 → 계정 삭제·R-FK 런타임 → 사용자 경로 번호 변경 → 문자 재요청 간격 → 정리 |
| `8-8-catalog.sql` | 읽기 전용 카탈로그 대조(`FACT|키|값`) |
| `8-8-setup.sql` | 시험 역할·스키마, auth 권한 부여 시도, 트리거 제거 경로, R-FK, 미러 DELETE·INSERT 권한·정책 조합, advisory, phone 유니크, 래퍼, 트리거 설치와 초기 적재 |
| `8-8-hold-advisory.sql` | 계정 advisory 잠금을 정해진 초 동안 쥐는 거래 |
| `8-8-hold-keyshare.sql` | FK 행 쓰기로 auth.users 행에 KEY SHARE 를 쥐는 거래(롤백) |
| `8-8-app-order.sql` | 설계 순서(FK 행 쓰기 → advisory) 앱 거래(교착 확인용, 롤백) |
| `8-8-cleanup.sql` | 트리거 함수 스키마 CASCADE(auth 표의 gt88 트리거 함께 제거) → 시험 스키마 → 시험 계정(덤프 시험의 고정 ID 계정 포함) → 시험 역할 → 잔여 수 출력 |
| `8-8-dump.ps1` | R-FK 두 방안(생성 후 소유자 변경, 대체안 1)의 덤프·복원 실행기. 경우 X1~X8(덤프 방식·`postgres`의 배포 역할 INHERIT·스키마 선생성·복원 사용자)마다 준비 → 원본 확인 → 덤프 → 빈 상태 → 전제 준비 → 복원 → 복원 확인 → 비교 → 정리 |
| `8-8-dump-setup.sql` | 덤프 대상 시험 표(`r_moved`·`r_account`·`r_member`·`r_plain`)와 고정 ID 시험 계정 |
| `8-8-dump-prep.sql` | 빈 복원 대상에 역할·시험 계정(덤프 밖 전제)과, `PRE=true`면 스키마·스키마 권한을 먼저 만든다 |
| `8-8-dump-verify.sql` | 소유자·FK·인덱스·ACL·행 수·런타임 FK 검사(SQLSTATE)·삭제 연쇄를 `FACT` 줄로 출력(원본과 복원 비교용) |

## 비밀값

- 클라우드 접속 정보는 환경 변수로만 읽는다: `GT88_PROJECT_REF`, `GT88_API_URL`, `GT88_PUBLISHABLE_KEY`, `GT88_SECRET_KEY`, `GT88_DB_PASSWORD`, `GT88_POOLER_HOST`, `GT88_TEST_PHONE_A`, `GT88_TEST_PHONE_B`, `GT88_TEST_OTP`.
- `-EnvFile`로 넘긴 파일은 `git check-ignore`로 무시 대상일 때만 읽어 현재 프로세스 환경 변수로 올린다(예: 저장소 루트의 `.env.cloud`, `.gitignore`의 `.env.*`). 이 파일은 커밋하지 않는다.
- DB 비밀번호는 Docker에 `-e PGPASSWORD`(이름만)로 넘겨 명령줄에 값이 남지 않는다. 출력에는 키·토큰·암호·번호·OTP·사용자 ID 값을 쓰지 않는다.
- 클라우드 DB는 세션 풀러(IPv4, 사용자 `postgres.<ref>`)로 접속한다. 직접 연결 주소는 IPv6 전용이다.
- 로컬은 `supabase status`에서 키와 DB 주소를 메모리로만 읽고, 시험 번호·고정 코드는 `config.jsonc`의 `test_otp` 첫 항목을 쓴다.

## 실행

```powershell
# 개발 클라우드
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\run.ps1 -Target cloud -EnvFile .env.cloud
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\8-8-dump.ps1 -Target cloud -EnvFile .env.cloud
# 로컬(이 작업 공간에서만 start/stop)
.\node_modules\.bin\supabase.cmd start --ignore-health-check
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\run.ps1 -Target local
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-8-cloud\8-8-dump.ps1 -Target local -Reset
.\node_modules\.bin\supabase.cmd stop
```

- 시작과 끝에 정리 스크립트를 돌린다. `-Keep`이면 끝 정리를 건너뛴다(그때는 직접 `8-8-cleanup.sql`을 돌린다).
- `run.ps1`은 클라우드 약 7~9분, 로컬 약 8~10분 걸린다(로컬은 문자 재요청 간격 60초를 기다린다). 로그인·검증 한도(5분당 30건)와 문자 발송 한도(시간당 30건)를 쓰므로 연속 재실행은 5분 이상 띄운다.
- 문자 재요청 간격(13절)의 문서 기준은 60초([01 9장](../../../docs/foundation/01-tech-stack.md#9-로그인-방식))다. 판정 기대값은 실측(로컬 60초, 개발 클라우드 5초)이고, 클라우드 값을 60초로 맞추면 `Q03` 기대값을 바꾼다.
- `8-8-dump.ps1`은 Auth 요청을 하지 않는다. `-Reset`(로컬 전용)은 첫 경우의 빈 상태를 `supabase db reset`으로 만든다(로컬 DB 전체를 다시 만든다). 클라우드는 시험 스키마·역할·시험 계정을 지운 상태를 빈 상태로 쓴다. `supabase db dump` 경우(X2·X7)와 superuser 복원(X8)은 로컬 전용이다(클라우드는 접속 문자열을 명령줄에 넣어야 하거나 superuser가 없다). 덤프 파일은 임시 폴더에만 두고 끝에 지운다.
- 클라우드 시험 번호 두 개(`GT88_TEST_PHONE_A`·`_B`)는 대시보드 Phone 공급자의 시험 번호로 등록돼 있어야 한다(유효 기한이 있다). 로컬은 시험 번호가 하나라 사용자 경로 번호 변경(11절)을 건너뛴다.
- 트리거 실패·잠금 대기 시험 중에는 시험 계정의 Auth 요청이 일부러 실패하거나 몇 초 늦어진다. 다른 사용자가 없는 개발 프로젝트에서만 돌린다.
