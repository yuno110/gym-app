# 작업 9 발급과 예약 준비 시험

저장소 루트 backend-local에서 Docker와 고정 CLI 3.6.0을 쓴다. 다른 작업이 같은 스택을 사용하지 않는지 확인하고 폐기 가능한 로컬에서만 초기화한다. 접수가 관찰한 타 거래가 끝날 때까지 실행이 보류될 수 있어 시험은 순서대로 실행한다.

```powershell
.\node_modules\.bin\supabase.cmd start
.\node_modules\.bin\supabase.cmd db reset --local
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/journey-9/run.ps1 -Target local
python -B -X utf8 supabase/experiments/journey-9/probe9.py
python -B -X utf8 supabase/experiments/journey-9/multi9.py
```

- suite9.py는 작업 8의 두 회원 승인까지 같은 거래에서 실행한다. 이후 45 접수와 X7·X8, 거절·복구, 원장, 알림과 기기별 발송 대기, 실제 조회를 대조한다. 의도한 오류는 앞 단계 세 건과 발급 네 건의 GT599, 타인·타 센터를 연결한 두 건의 외래 키 위반이다. 26 순번과 시험 권한·시드·상태 조성 행 모두 롤백한다.
- probe9.py는 로컬 카탈로그에서 신규 권한을 열거한다. 한 번에 한 권한씩 부여자로 회수해 관련 호출에서 42501이 발생하는지 확인하고 저장점으로 되돌린다. 지난 권 이름 함수 소유자는 배포 뒤 private USAGE도 없으므로 해당 함수의 EXECUTE를 회수할 때만 시험 거래 안에서 부여자에게 스키마 접근을 열어 준다. 알림 역할의 새 네 열은 작업 6의 기존 발급 알림 탐침이 담당한다.
- multi9.py는 작업 8의 실제 로컬 회원 JWT 두 개와 시험 관리자 SQL 문맥을 이어받는다. 작업 8과 마찬가지로 W 서버를 루프백에 열고 종료 시 중지한 뒤 로컬 DB를 초기화한다. 같은 R의 45를 동시 접수한 뒤 S1 또는 X7으로 선두를 처리하고 X8로 복구한다. 중복 Q와 커밋 결과는 별도 연결에서 확인한다.
- 승인된 gym-app-dev에 신규 마이그레이션만 적용한 뒤 개발 DB에서는 아래 롤백 시험만 실행한다. 설정 파일의 값과 오류 원문을 출력하지 않는다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/journey-9/run.ps1 -Target cloud
```
