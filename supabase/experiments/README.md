# 8단계 실험 스크립트

마이그레이션이 아니다. 로컬 Supabase에서 권한·Auth 동작을 확인하려고 폐기 가능한 시험 객체를 만들었다 지운다. 결과 기록은 `docs/backend/evidence/`에 둔다.

| 파일 | 내용 |
|---|---|
| `lib.ps1` | 공용 함수. DB 컨테이너 안 psql 실행, CHECK 판정, HTTP 호출 |
| `8-6-privileges.ps1` | 8-6 DB 권한 모의 시험 실행기 (SQL 판정 + Data API 실제 호출) |
| `8-6-privileges.sql` | 역할·스키마·표·함수 생성과 역할별 새 연결 시험 |
| `8-6-privileges-cleanup.sql` | 8-6 시험 객체 정리 |
| `8-7-auth.ps1` | 8-7 Auth 실험 실행기 (가입·OTP·amr·비밀번호·세션·잠금·번호 동기화) |
| `8-7-auth.sql` | 8-7 DB 쪽 검사·잠금·동기화 객체와 정적 확인 |
| `8-7-auth-session.sql` | 두 계정의 U·S 조합 판정 |
| `8-7-auth-cleanup.sql` | 8-7 시험 객체와 시험 계정 정리 |
| `8-8-cloud/` | 8-8 로컬·개발 클라우드 대조([README](8-8-cloud/README.md)) |
| `8-9/` | 8-9 첫 마이그레이션 실제 객체 시험과 복원 순서 시험([README](8-9/README.md)) |
| `journey-2/` | 8단계 여정 작업 2(가입 전 공통 계약) 실제 객체·약관 공개 사이트 W 시험([README](journey-2/README.md)) |
| `journey-3/` | 8단계 여정 작업 3(가입) 실제 객체·실제 OTP 가입 흐름·별도 연결 동시 실행 시험([README](journey-3/README.md)) |
| `journey-4/` | 8단계 여정 작업 4(센터·관리자 권한) 실제 객체·O2·O3·05·09·X3·04 매핑 가입 차단 시험([README](journey-4/README.md)) |
| `journey-5/` | 8단계 여정 작업 5(신청 전 순서 실험) 시험 전용 모형으로 가상 잠금 관찰·풀 대기 분리·재시작·시계 역행·처리량 시험([README](journey-5/README.md)) |
| `journey-6/` | 8단계 여정 작업 6(업무 거래 기반) 실제 객체·사건과 잔여 원장·알림 내역과 기기별 발송 대기·마감 대기 정리·32 기기 등록·X8·권한 최소성 탐침 시험([README](journey-6/README.md)) |

위 실행기는 끝에서 `lib.ps1`의 `Exit-Gt8Results`를 불러, 기대와 다른 판정이 하나라도 있으면 종료 코드 1로 끝난다(8-9에서 고침. 이전에는 FAIL 이 있어도 0).

[B1 수업 달력과 명단](b1-calendar/README.md)은 15·X6의 로컬 SQL, 열·함수 권한 회수와 실제 회원·관리자 JWT 조회를 검사한다. 전용 실행 순서와 초기화 조건은 링크를 따른다.

## 실행

저장소 루트에서, 이 작업 공간의 로컬 스택이 떠 있을 때만 실행한다. 다른 체크아웃에서 `start`하지 않는다.

```powershell
.\node_modules\.bin\supabase.cmd start --ignore-health-check   # api 스키마가 없으면 상태 검사가 실패하므로
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-6-privileges.ps1
powershell -ExecutionPolicy Bypass -File supabase\experiments\8-7-auth.ps1
.\node_modules\.bin\supabase.cmd stop
```

- 각 실행기는 시작할 때와 끝날 때 정리 스크립트를 돌린다. `-Keep`이면 끝 정리를 건너뛴다.
- 출력은 `PASS/FAIL` 판정 줄이다. 키·토큰·암호·번호·OTP 값과 사용자 ID는 출력하지 않는다. 키는 `supabase status`에서 메모리로만 읽는다.
- SQL 판정 표기: `\warn CHECK|ID|주체|내용|기대` 뒤 문장의 오류·경고·값을 비교한다. 기대는 `ALLOW`, `ALLOW:값`(정확히 같음), `DENY:SQLSTATE:메시지 요지`, `WARN:SQLSTATE:메시지 요지`다. 거절·경고는 첫 오류(경고)의 SQLSTATE와 메시지 요지까지 맞아야 통과하고, 이유 없는 `DENY`·`WARN`은 실패로 본다. 그래서 시험 SQL은 `\set VERBOSITY verbose`로 돌린다.
- HTTP 판정: 기대 `상태 코드` 또는 `상태 코드 오류 코드`가 실측과 정확히 같아야 통과한다(앞부분 일치 아님). 값 대조(`New-Gt8Fact`)도 정확히 같아야 한다.
- 시험 번호는 정리 SQL에 두지 않는다. 8-7은 config의 시험 번호와 `-PhoneB`·`-PhoneX`(기본 가짜 번호), 8-6은 `-Phone`을 psql 변수로 넘기며, 변수가 없으면 정리 SQL은 아무것도 지우기 전에 멈춘다.
- 8-7은 문자 발송 한도(시간당 30건)와 로그인·검증 한도(5분당 30건)를 쓰므로 연속 재실행을 피한다. 60초 재요청 시험 때문에 약 1분 20초 걸린다(8-6은 약 20초).
- 컨테이너 안 127.0.0.1 접속은 trust 인증이라 시험 로그인 역할의 암호 인증은 시험하지 않는다(역할 권한만 시험).
