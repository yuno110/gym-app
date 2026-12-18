# B1 수업 달력과 명단

기준은 작업 10의 `18c9068628234176e865e96d3eba1cf72e80f42c`다. [07](../../../docs/backend/07-api-specification.md)의 15·X6과 [06](../../../docs/backend/06-security.md)의 표 13·17을 따른다. 새 마이그레이션은 `20261218091417_b1_calendar_roster.sql` 한 개다. G1 위에 통합한 18판의 [로컬 실행 기록](../../../docs/backend/evidence/2026-12-18-b1-calendar.md)을 참고한다.

- 15는 16과 같은 등록 확인과 한국 날짜 반개방 구간을 쓴다. 미노출 수업과 타인의 예약은 RLS에서 걸러진다. 지난 미확인 확정도 confirmed다. 출석 확인 후에는 해당 출석 표시만 남긴다.
- X6은 관리자 소속 C와 L을 함께 검사한다. 확정은 B순, 대기는 원래 bigint 순번순이다. 응답의 `wait_no`는 승격 이력도 보존하는 십진 문자열이며 대기 이력이 없으면 null이다. 객체 전체를 대조해 추가 프로필 키도 검출한다.
- 두 경로 모두 취소 마감 정각부터 대기를 제외한다. 예약 마감만 지난 대기는 유지한다. 시작 정각에도 확정은 남고 16은 past로 바뀐다. 시험 함수는 한 문장의 시각에 맞춰 ±1μs와 정각을 만든다.
- 작업 9의 두 권 발급까지 재사용한다. 이후 합성한 출석과 대기 조합은 읽기 전용 경계 시험용이며 실제 출석·예약 쓰기 증거에 포함하지 않는다. 새 접수 등록이나 공통 함수 변경은 없다.

## 연결 없는 검사

저장소 루트에서 `python -B -X utf8 supabase/experiments/b1-calendar/test_b1.py -v`를 실행한다. 역할별 SELECT 목록과 단일 열 회수 탐침의 일치, 쓰기·노출 범위, 로컬·개발용 SQL 생성 및 롤백 구조를 확인한다.

## 폐기용 로컬에서 실행

[G1 준비 절차](../g1-order/README.md)에 따라 별도 임시 폴더의 `backend-local`에 저장소의 시험 파일과 고정 CLI 3.6.0을 준비한다. 초기화하면 DB 전체가 지워진다. 같은 프로젝트를 쓰는 작업이 없고 기존 회원·대기 명령·예약이 없는 폐기용 스택에서만 실행한다. 시작 뒤 아래 명령을 순서대로 실행하고 각 종료 코드가 0인지 확인한다. 마지막에 같은 CLI로 `stop`한다.

```powershell
.\node_modules\.bin\supabase.cmd db reset --local
node --test terms-site/test/*.test.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File supabase/experiments/b1-calendar/run.ps1
python -B -X utf8 supabase/experiments/b1-calendar/probe_b1.py
python -B -X utf8 supabase/experiments/b1-calendar/rest_b1.py
```

- run.ps1은 api 단독 노출과 18판, 41역할, 9등록, 시퀀스와 잔여를 대조한다. SQL 169건에 열별 회수 23건이 포함된다. 주입 예외 7건과 열 회수 42501만 허용한다.
- probe_b1.py는 부여자가 두 조회 역할의 함수 권한 11개를 하나씩 회수해 42501을 확인한다. 작업 4의 다섯 시나리오와 구분한다. 두 SQL 시험 모두 저장점과 최종 롤백을 쓴다.
- rest_b1.py는 작업 10의 W·가입·승인·발급 준비를 재사용한다. 로컬 시험 번호 네 개로 회원 둘과 두 센터의 관리자 둘을 인증한다. 관리자 표시는 시험 계정에만 설정하고 실제 부여·회수 함수를 호출한다. 합성 예약을 커밋해 PostgREST로 조회하며 종료 시 로컬 DB를 초기화한다. 정각과 ±1μs는 단일 SQL 문장에서 확인한다.
- 개발 대조는 별도 단계다. 이력과 체크섬, 신규분, 적용 뒤 정의·소유자·ACL·강제 RLS·등록부를 확인한다. 개발용 SQL 생성 옵션 `--cloud`는 시드 준비만 추가한다. 로컬 전용 실행기는 개발 환경에서 실행하지 않는다.
