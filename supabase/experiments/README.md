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
- SQL 판정 표기: `\warn CHECK|ID|주체|내용|기대` 뒤 문장의 오류(DENY)·경고(WARN)·값(ALLOW:값)을 비교한다.
- 8-7은 문자 발송 한도(시간당 30건)와 로그인·검증 한도(5분당 30건)를 쓰므로 연속 재실행을 피한다. 60초 재요청 시험 때문에 약 1분 30초 걸린다.
- 컨테이너 안 127.0.0.1 접속은 trust 인증이라 시험 로그인 역할의 암호 인증은 시험하지 않는다(역할 권한만 시험).
