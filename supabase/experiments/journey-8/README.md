# 작업 8 실행기

루트 backend-local에서 고정 CLI와 Python 3, Docker를 사용한다. 같은 스택의 다른 시험은 먼저 끝낸다. 보존할 데이터가 없는 로컬 전용 스택에서만 초기화한다.

```powershell
.\node_modules\.bin\supabase.cmd start
.\node_modules\.bin\supabase.cmd db reset --local
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/journey-8/run.ps1 -Target local
python -B -X utf8 supabase/experiments/journey-8/probe8.py
python -B -X utf8 supabase/experiments/journey-8/multi8.py
```

- run.ps1은 작업 7 시험의 회원·센터 자료와 설정 함수를 읽고 suite.py로 SQL을 임시 폴더에 만든다. 26 순번 재시작, SET, 시험 권한, 장애 주입 트리거와 데이터는 한 거래에서 롤백한다. 예상 오류는 동의·알림·발송 대기 삽입에서 발생하는 GT599 세 건과 09·10의 고유성·참조·값 제약 거절 다섯 건이다. 시작과 종료 시 역할·순번·잔여 및 api 노출을 검사한다.
- probe8.py는 로컬 카탈로그에서 신규 열·함수 권한을 모은다. 저장점에서 부여자가 한 권한씩 회수하고 관련 RPC 중 하나 이상이 42501로 실패해야 한다. 기준 실행은 동일한 suite.py를 쓴다.
- multi8.py는 로컬 시드와 시험 OTP를 쓰며 일시적으로 회원과 기기, 신청·승인 결과를 커밋한다. W를 임시 폴더에 빌드하고 루프백에서만 실행한다. 회원 두 명은 실제 Auth와 Data API를 사용하며 관리자는 시험용 세션으로 authenticated 역할에서 SQL RPC를 부른다. 별도 연결에서 대기·효과와 중복을 확인한다. 종료 시 W를 중지하고 로컬 DB를 초기화한다.
- 개발 DB에서는 승인된 gym-app-dev 신규 이력 적용 후 아래 명령만 사용한다. 클라우드용 SQL은 로컬 시드의 센터와 제공 약관을 같은 거래에서만 재현한다. 운영 DB는 대상에서 제외한다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/journey-8/run.ps1 -Target cloud
```
