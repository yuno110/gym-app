# 작업 7 실행기

저장소 루트의 PowerShell에서 실행한다. 프로젝트 이름이 backend-local인 폐기용 Docker 스택과 Python 3, 프로젝트의 고정 CLI를 쓴다. 다른 실행기는 종료해 두고 차례로 실행한다. 각 실행기는 기대 차이나 실행 오류에 비영 종료한다.

## 로컬

```powershell
.\node_modules\.bin\supabase.cmd start
.\node_modules\.bin\supabase.cmd db reset --local
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/journey-7/run.ps1 -Target local
python -B -X utf8 supabase/experiments/journey-7/probe.py
python -B -X utf8 supabase/experiments/journey-7/multi.py
```

- run.ps1은 전후 역할·잔여·시퀀스와 api 단독 노출을 검사한다. j7-checks.sql은 한 거래에서 카탈로그와 권한, 시험 동작, 거절·격리·재개·결과 보관을 확인하고 롤백한다. 포함 파일 j7-guards.sql은 격리 경계와 결과 보관을 결합한 B01~B08을 저장점으로 분리한다. SQL의 고정값은 가짜 업무 식별자다.
- probe.py는 실행·접수·정리 경로에서 부여자가 권한을 하나씩 회수하고 42501을 대조한 뒤 저장점으로 복구한다. 권한 기준은 실제 호출하는 경로다. 작업 6의 원장 경로는 호출하지 않는다.
- **multi.py는 로컬 시험 데이터를 커밋하며 DB 컨테이너를 정상 재시작하고 강제 종료 후 다시 시작한다.** 전용 gtj7 시험 객체와 테스트 OTP로 연 세션을 사용한다. prune_races는 접수·실행·정리의 커밋 직전 경합을 검사한다. s2_centers는 두 센터의 마감 접수를 센터별로 커밋하고 서로 다른 xmin을 확인한다. cron은 한 센터로 주기를 확인한다. pg_cron 설치와 1초·10초 임시 예약은 이 실행기 한정이다. 마지막에 이 프로젝트의 로컬 DB를 다시 초기화하므로 보존할 데이터가 있는 스택에 쓰지 않는다. 중단되면 해당 로컬 스택 상태를 확인하고 시드 상태로 다시 초기화한 뒤 검사한다.
- 작업 5의 재시작 시험 후에는 이전 epoch를 자동으로 받아들이지 않는다. 이 경우 폐기용 스택 초기화 후 위 순서로 실행한다. 운영 복구 절차는 [작업 7 기록](../../../docs/backend/evidence/2026-12-18-journey-7.md)에 있다.

## 개발 DB

승인된 gym-app-dev와 저장소 루트의 무시된 환경 파일만 대상으로 한다. 실행기에는 연결 정보나 시험 계정 값을 인자로 넣지 않는다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/journey-7/run.ps1 -Target cloud
```

상태 확인은 읽기 전용이다. 실제 SQL 시험은 단일 연결 안에서 SET 권한을 임시로 열고 시퀀스를 거래 안에서 재시작한 뒤 모두 롤백한다. 여러 연결, DB 재시작, Cron, 권한 제거 탐침은 로컬에서만 실행한다.
