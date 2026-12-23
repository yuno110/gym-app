# Spring 정기 작업 범위

기준은 V1~V10과 [8단계 순서 7](../../docs/plan/stages/08-backend.md), [로드맵](../../docs/plan/roadmap.md), [전환 결정 D11](../../docs/backend/spring-migration-decision.md)이다. 대상은 [05 9장](../../docs/backend/05-database-functions.md#jobs)과 [07 서버 작업](../../docs/backend/07-api-specification.md#server)의 S2·S3·S5다. 시각은 한국 시간이며 Spring `@Scheduled` + ShedLock으로 실행한다. 주기·유예·보관·접속은 사용자 결정(2026-12-21)으로 확정했다. V11~V14의 이식 위치는 [대응표](flyway-migration-map.md)에 있다.

| 대상 | 근거와 기존 구현 | 주기와 경계·보관 | 진입점과 권한 |
|---|---|---|---|
| S2 마감 대기 | 05 N5(d)·T21, V5 `core.expire_waits`, V6·V8 연결 종료. V10까지의 N5(d)는 내부 함수 직접 호출, V12부터 실제 시스템 진입점 시험 | 매분 정각. 취소 마감 ≤ t인 waiting만 deadline 종료 | `private.call_system_command` → `gym_command_exec`의 `core.expire_waits`. 센터당 한 거래로 17·18·21 기록 |
| S2 수업 시작 전 알림 | 05 8장·T22, V4 21, V5 13·17 | 30초마다. 확정·최근 승인 ≤ 알림 시각 ≤ t < 시작. 실제 삽입 시각도 시작 전 | 같은 진입점 → `gym_notify`의 `core.remind_classes`. 활성 연결의 미폐강 확정만 21과 17 표식 동시 기록 |
| S2 수강권 만료 예고 | [02 알림](../../docs/foundation/02-requirements.md), 05 T23, [journey-6 U3](../../docs/backend/evidence/2026-12-18-journey-6.md), V5 14 | 10·13·16·19시. t와 실제 삽입일이 모두 종료 5일 전 | 같은 진입점 → `gym_notify`의 `core.remind_passes`. 활성 연결·미회수권에 21 추가. 소진 포함, 같은 권·종료일 한 번 |
| S3 알림·기기 | 02 알림 보관, 04 21·23·32, V3 기기 FK | 매시 05분. 생성 30일 경과, 세션 소멸 즉시 기기 연쇄 삭제. 다른 거래가 잡은 알림은 다음 실행, 한 거래에 5,000건씩 0건이 될 때까지(V37) | `gym_notification_prune`의 `prune_notifications`. 17 표식 유지. 23은 32 FK가 처리하므로 별도 스캔 없음 |
| S3 요청 결과 | 04 25, 05 9장, V3 25, V4 `register_device` | 매시 15분. 생성 30일 경과. 기기 등록은 세션이 살아 있는 동안 보존 | `gym_result_prune`의 `prune_command_results`. V13부터 25에 원 세션 ID 사본 보존. 이전 결과는 23으로 원 세션을 찾고 불명이면 회원 세션이 모두 지워질 때까지 보존 |
| S3 인증 | 04 32~36, V2·V3·V16, 로드맵 8단계 | 매시 10분. 32·33 만료 시각 ≤ t(다른 거래가 잡은 세션은 다음 실행, 만료 세션은 한 거래에 5,000개씩 0건이 될 때까지, V37), 34·35 발송·실패 7일 경과(24시간 제한 창 보존), 36 가입 여부 조회는 checked_at부터 24시간 경과. V35부터 42·43의 만료된 비밀값, 42 만료 24시간 경과, 43·44(V36부터 45도) 한국 달력 1년 경과 | `gym_auth_prune`의 `prune_auth`. 탈퇴 회원 포함. 32~35 정리 후 36은 조회와 같은 거래 잠금(72008, 0)을 잡고 두 HMAC 열을 읽지 않고 시각만 검사 |
| S5 미완료 계정 | 04 31, 05 9장, 06 4절, V2~V4 | 10분마다. 마지막 발송·로그인 중 늦은 값부터 1시간 초과. 둘 다 없으면 보류 | `gym_incomplete_cleanup`의 `cleanup_incomplete`. 계정별 거래와 가입 공통 잠금, 관리자·권한 매핑·가입 완료 제외 |
| 발송 | 07 S6~S8, V37 | 5초마다. 도래한 24를 100건씩 점유·준비·발송하고 영수증을 확인한다. 꺼져 있으면 60초마다 남은 24를 끝낸다 | `@Scheduled`와 ShedLock을 쓰지 않는 전용 스레드 `PushWorker`. [05 V37](../../docs/backend/05-database-functions.md#push-v37)의 함수만 부른다 |

[정지한 센터](../../docs/backend/07-api-specification.md#center-status)에도 모든 작업을 그대로 돌린다. 마감 대기 종료와 두 예고 알림은 평소와 같고, 어느 작업도 승격하지 않는다.

[06 역할 표와 서버 작업](../../docs/backend/06-security.md)의 전용 함수 경계를 지킨다. [기존 DB 계정](../README.md)의 `gym_op_center`·`gym_op_admin`은 O2·O3 전용 NOLOGIN이다. API와 정기 작업, ShedLock은 같은 `gym_app` DataSource를 쓴다. `gym_job_scan`의 `private.due_centers`와 `private.incomplete_accounts`가 후보 ID만 넘기며 S2는 센터, S5는 계정 잠금 뒤 다시 검사한다. S3는 항목별 별도 거래로 처리한다. 매시간 실행하는 세 작업은 동시 부하를 분산하기 위해 분을 나누고 만료 세션을 결과보다 먼저 정리한다. 25는 한 번에 1,000건까지 판정하고 잠긴 요청 키는 다음 주기에 다시 본다. 실행 중인 작업은 ShedLock이 DB 시각으로 점유를 연장한다. 프로세스 중단 뒤에도 재선별·조건 재검사로 중복을 막는다. V1~V10의 배포 계정은 런타임 작업에 쓰지 않는다. 전환 전 미러 대조와 별도 큐 실행은 폐기됐으며 동의·센터 이력 파기는 보관 근거와 기산일 확정 전까지 제외한다.
