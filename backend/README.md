# gym-app 백엔드 (Spring Boot)

회원 앱·관리자 웹의 앱 서버다. 저장소 안의 **독립 Gradle 프로젝트**이며 저장소 루트에는 빌드 파일을 두지 않는다(결정 D14). 설계 근거는 [전환 결정](../docs/backend/spring-migration-decision.md), [로컬 준비](../docs/backend/local-setup.md), [8단계 계획](../docs/plan/stages/08-backend.md)이다.

현재 구현된 HTTP 호출 121개는 [OpenAPI 계약](../contracts/README.md)으로 관리한다. Flyway 기준선은 V1(역할·스키마·공통 시각 트리거·advisory 잠금 함수), V2(인증 표 31~35, 주체 전달 함수, 인증 진입 함수), V3(회원 01·약관 02·가입 동의 03·기기 23·요청 결과 25, 가입 완료·가입 상태·번호 변경·탈퇴·기기 등록·로그아웃 기기 정리), V4(센터 05·관리 권한 04·센터 기본값 11·신청 06·제공 동의 07·센터 회원 08·종료 사본 09·승인 이력 10·개인 알림 21·거래 안 문맥 행 26, 실행 통로, 운영 O2·O3, 센터 검색·신청·취소·거절 카드 삭제·내 센터·표시 순서, 관리자 신청 목록·연결 후보·승인·거절·승인 연결, 탈퇴의 센터 정리, V3 이월 보완), V5(수업 종류 12·수업 회차 13·수강권 14·허용 종류 15·홀딩 16(표만)·예약과 대기 17·예약 사건 18·수강권 원장 19, 관리자 40·41·45, 회원 조회 13·14·16·17·18과 예약 22·취소 23·대기 24·대기 취소 25, 승격·마감 대기 정리·원장·소진·알림), V6(탈퇴·연결 종료 회원의 예약·대기 정리 `core.close_member_bookings`, 탈퇴 34에 연결), V7(탈퇴 정리의 26 문맥 행 검사를 현재 거래 행으로 좁힘), V8(센터 연결 끊기: 회원 미리보기 11·해제 12, 관리자 해제 38과 요약 알림 disconnected, 공용 `core.disconnect`), V9(회원 달력 15, 관리자 회원 상세 X5·수업 명단 X6, 회원·관리자 결과 확인 X8과 새 소유자 `gym_result_read`), V10(회원 홀딩 19·20·21, 관리자 수강권 회수 46·종료일 변경 47·횟수 조정 48·홀딩 취소 49, 관리자 대리 예약 50·취소 51·대기 취소 52, pass_changed 알림, 지난 상세의 회수권 이름과 새 소유자 `gym_past_pass`, 15·16 날짜 상한 검사), V11(X8 회차 노출 검사), V12(마감 대기·수업 및 수강권 예고), V13(알림·결과·인증·미완료 정리), V14(수강권 표시·사용 기간), V15(04 프로필·28 알림 내역·X1 앱 버전과 O4), V16(01 공개 가입 여부와 전용 집계 36), V17(관리자 계정·소속·발급), V18(관리자 로그인·세션), V19(센터 직원 계정·권한·결과·성공 이력), V20(코치의 업무별 접근과 응답 제한), V21(앱 관리자 내부 명령·처리자 참조와 센터 업무 이력), V22(앱 관리자의 센터 업무 18개와 X8), V23(앱 관리자의 직원 관리 8개와 X8, 직원 이력의 사유·전후 값), V24(앱 관리자의 센터 상세·생성·수정과 X8, 최고 관리자 발급 기준의 회원 검색·신청), V25(센터 정지·복구와 정지 중 제한·승격 중지), V26(회원 내 정보 조회 X2와 번호 변경 A6의 결과 구별), V27(센터 활동 이력 Y9 목록과 한 건), V28(관리자 웹 기본 조회 Y6·Y1·Y2), V29(출석 입력·정정 53, 오늘 현황 Y8, 승인 대기 건수), V30(명단 X6·회원 상세 X5의 읽기 속도), V31(수업 수정 42·정원 변경 43·폐강 44, 글자 수 상한, 확정 알림 문구), V32(대신 홀딩 신청 Y10, 41·42 입력 검사), V33(공지 20과 게시 54, 관리자·회원의 공지 조회 26·27, 알림 읽음 29·30), V34(센터 설정 조회 Y7과 변경 39, 수업 템플릿 40과 TM1~4), V35(앱 관리자 인증 앱 41~44와 로그인 확인), V36(앱 관리자 본인의 로그인 이력과 활동 기록 45), V37(푸시 설정 22와 31·X2, 발송 대기 24와 작업자 함수, 수신 E6·E7), V38(공지 수정·삭제와 지워진 공지의 구별), V39(확정 알림 문구, 센터 시간 값의 1년 상한, 대기 정리와 겹침 검사의 조회 범위), V40(회원 번호를 010 뒤 8자리 그대로 저장)까지 있다([대응표](docs/flyway-migration-map.md)).

## 구성

| 항목 | 값 |
|---|---|
| JDK | 21 (Gradle toolchain) |
| 빌드 | Gradle Wrapper 9.9.4 (`gradlew`, `gradlew.bat`. 전역 Gradle을 쓰지 않는다) |
| Spring Boot | 4.2.1 |
| DB | Docker Compose `postgres:17` 서비스 `db`, DB `gym`, 호스트 포트 `127.0.0.1:55432` |
| 앱 포트 | 8080 (`GYM_SERVER_PORT`로 변경) |
| 시간대 | Asia/Seoul (JVM·Jackson·DB 세션) |
| 패키지 루트 | `com.gymapp` (단일 모듈. 하위 패키지 `common.api` 봉투·오류 코드, `common.db` 주체 전달 거래·SQLSTATE 변환, `common.config` 보안·시계, `auth` 자체 인증, `member` 가입·기기·탈퇴) |
| DB 접근 | 엔티티는 JPA, DB 함수 호출은 JdbcClient(결정 D2 메모, 사용자 결정 2026-12-20). 인증 표(31~38)는 DB 함수로만 접근하고 JPA 엔티티를 쓰지 않는다. JPA 엔티티는 이후 Java로 옮기는 업무 기능부터 쓴다(결정 D2, 사용자 결정 2026-12-20) |
| 프로필 | `local`(로컬 개발 기본값), `test`(시험) |

### DB 계정

| 계정 | 쓰는 곳 | 비고 |
|---|---|---|
| `postgres` (로컬 superuser) | Flyway 마이그레이션(배포 계정) | 로컬 컨테이너에서만 superuser. 관리형 DB의 관리 역할은 D6 뒤 재검증 |
| `gym_app` | Spring 앱 접속 역할 | LOGIN·NOINHERIT·NOBYPASSRLS. 첫 기동 때 `docker/initdb/10-create-app-role.sh`가 만든다. 권한은 Flyway가 정한다(V1 api USAGE, V2 private USAGE와 인증 진입 함수 EXECUTE, V3 회원 진입 함수 EXECUTE, V4 센터·신청 진입 함수 7개, V5 회원 조회 진입 함수 5개, V8 해제 미리보기 `private.preview_disconnect` EXECUTE, V9 15 `private.get_calendar`·X5 `private.get_center_member`·X6 `private.get_class_roster`·X8 `private.get_command_result` EXECUTE, V10 추가 없음(19~21·46~52는 `call_command`). V12·13과 V15~20 추가 권한은 아래 표 참조. 업무 표는 28의 네 열만 직접 읽음) |
| `gym_deploy`, `gym_signup` | NOLOGIN 소유자 | Flyway V1이 만든다(06 역할 표) |
| `gym_auth` | NOLOGIN 인증 함수 소유자 | Flyway V2가 만든다. 31~35와 V17의 37·38, V19의 39에 동작별 권한을 가진다 |
| `gym_phone_change`, `gym_withdrawal`(가칭), `gym_device_write` | NOLOGIN 번호 변경·탈퇴·기기 함수 소유자 | Flyway V3가 만든다(06 역할 표) |
| `gym_actor_check`, `gym_member_read`, `gym_admin_read`, `gym_link_read`, `gym_order_read`, `gym_notify`, `gym_center_order`, `gym_center_provision`, `gym_admin_grant`, `gym_command_entry`, `gym_command_accept`, `gym_command_exec` | NOLOGIN 센터·신청 함수 소유자(가칭 포함) | Flyway V4가 만든다(06 역할 표). V9~19에서 `gym_admin_read`가 X5·X6을 소유하고 V20에서 X6을 분리한다. V9에서 유효 A 센터의 08·01·09·13~17·19 읽기 열 권한·정책과 `utc_text`·`pass_entries` EXECUTE를 받는다. `gym_actor_check`는 `check_actor`·`command_center` EXECUTE를 `gym_result_read`에도 준다. V10부터 `gym_actor_check`가 본인 active M의 14·16(C 찾기 열)을 읽고, `gym_command_exec`가 14·16·17·18·19의 홀딩·변경·대리 열 권한과 정책을 받아 19~21·46~52 실행 함수를 소유하며, `gym_notify`가 pass_changed 추가 정책과 `core.notify_pass_changed`를 소유한다 |
| `gym_op_center`, `gym_op_admin` | NOLOGIN 운영 실행 역할(O2·O3 EXECUTE만) | Flyway V4가 만든다. 로컬은 배포 계정에서 `set local role`로 쓴다 |
| `gym_booking_read`(가칭), `gym_class_count` | NOLOGIN 회원 수업·수강권 조회와 인원 집계 함수 소유자 | Flyway V5가 만든다(06 역할 표). V9부터 `gym_booking_read`가 15 `get_calendar`를 소유하고 `pass_entries` EXECUTE를 `gym_admin_read`에 준다. V10부터 `gym_booking_read`가 `past_pass_name` EXECUTE를 받는다 |
| `gym_result_read`(가칭) | NOLOGIN X8 결과 확인 함수 소유자 | Flyway V9가 만든다(06 역할 표). 현재 주체의 25만 읽고 `check_actor`·`command_center`·`command_arguments`·해시 도우미 EXECUTE를 받는다 |
| `gym_past_pass` | NOLOGIN 회수권 이름 함수 소유자 | Flyway V10이 만든다(06 역할 표). 본인 확정 17이 쓴 회수권의 이름만 읽고 `private.past_pass_name`을 소유한다. EXECUTE는 `gym_booking_read`만 |

Flyway 이력 표는 전용 스키마 `flyway`(`flyway.flyway_schema_history`)에 둔다. 업무 스키마는 `api`·`app`·`private`·`core`(모두 `gym_deploy` 소유)이고 `public`에는 객체를 만들지 않는다.

### 정기 작업과 V11~V14 권한

사용자 결정(2026-12-21)에 따라 일반 API·정기 작업·ShedLock이 Spring의 `gym_app` 로그인과 DataSource 하나를 쓴다. 별도 작업 로그인·비밀값·풀이 없으며 Flyway 배포 계정과 O2·O3 운영 역할은 작업에 쓰지 않는다. 공개 HTTP나 `call_command`로 시스템 동작을 선택할 수 없다. 주체 U·S 또는 인계 Q가 설정된 거래의 작업 호출을 거절한다. 이 검사는 오호출 방지용이다. 같은 DB 로그인은 주체 없는 거래에서 작업 진입점을 직접 부를 수 있어 자격 증명 수준의 격리는 없다. 서버만 작업명·시각과 고정 SQL을 정한다.

함수 소유자는 NOLOGIN·NOINHERIT·NOBYPASSRLS이고 `gym_app`은 소유자로 전환할 수 없다. 새 소유자의 기본 PUBLIC EXECUTE와 새 함수의 PUBLIC EXECUTE를 회수한다. 이관 때만 배포 계정의 해당 역할 SET과 소유 스키마의 필요한 CREATE를 허용하고 같은 이관에서 회수한다. 임시 CREATE 대상은 private의 V11 `gym_actor_check`·`gym_result_read`, V12 `gym_job_scan`·`gym_command_accept`·`gym_command_exec`·`gym_command_entry`, V13 네 정리 소유자와 `gym_device_write`, V14 `gym_booking_read`다. core는 V12 `gym_notify`, V14 `gym_command_exec`에만 일시 허용한다. 배포 계정은 각 버전의 이 역할들과 `gym_deploy`에 대해 INHERIT FALSE를 유지하고 SET을 이관 종료 전에 FALSE로 되돌린다.

| 역할 | 상태 | 용도 | 소유 객체와 받는 권한 |
|---|---|---|---|
| `gym_actor_check` | V11 | X8 22·24 | 13 is_visible SELECT 추가. 기존 active 센터 정책에서 노출만 반환하는 `private.visible_class_center` 소유. EXECUTE는 `gym_result_read`만 |
| `gym_deploy` | V12·13 | 문맥·잠금 | `private.require_job_context`(INVOKER) 소유. EXECUTE는 `gym_command_entry`·`gym_job_scan`·아래 정리 소유자 4개만. `private.shedlock` 소유. V13에서 23 SELECT 및 기기 등록 25 SELECT·UPDATE 정책은 세션 사본 이관 직후 제거 |
| `gym_app` | V12·13 | 공통 LOGIN | private의 `due_centers`, `call_system_command`, `prune_notifications`, `prune_auth`, `prune_command_results`, `incomplete_accounts`, `cleanup_incomplete` EXECUTE 추가. 직접 표 권한은 `private.shedlock` SELECT·INSERT, UPDATE(lock_until, locked_at, locked_by)뿐. 고정 작업명 7개 CHECK, ENABLE·FORCE RLS, SELECT·INSERT·UPDATE 정책 및 주체·인계 없는 거래로 한정하는 RESTRICTIVE 정책 |
| `gym_job_scan` | V12 | 센터 선별 | private·app USAGE, `private.due_centers` 소유. SELECT 정책은 13 전체(id·center_id·cancel_closes_at·remind_at·starts_at·cancelled_at), 17 waiting·confirmed(class_id·status·confirmed_at·reminder_created_at), 14 미회수(center_id·ends_on·revoked_at) |
| `gym_command_accept` | V12 | 시스템 접수 | `private.accept_system` 소유. 26 INSERT 정책에 system의 세 동작과 빈 인자만 추가. 회원·관리자 주체 검사는 유지 |
| `gym_command_entry` | V12 | 시스템 진입 | `private.call_system_command` 소유. `private.accept_system`·`private.run_command(uuid,boolean)` EXECUTE는 이 역할만. 표 권한 없음 |
| `gym_command_exec` | V12·14 | 실행 | `private.run_command` 두 형식과 `core.check_booking` 소유. `core.remind_classes`·`core.remind_passes` EXECUTE는 이 역할만. 기존 `core.expire_waits` 사용 |
| `gym_notify` | V12 | 예고 | 두 core 예고 함수 소유. SELECT 추가는 26 actor_kind·operation·xmin, 08 approved_at, 13 cancelled_at·remind_at, 14 revoked_at, 17 reminder_created_at, 21 created_at. 17 UPDATE(reminder_created_at)는 같은 거래의 26 수업 예고 센터에서 확정의 빈 표식만 채운다. 21 INSERT(push_before) 추가, 같은 거래 system의 센터·동작과 맞는 두 예고만 추가 허용 |
| `gym_device_write` | V13 | 기기 등록 | 25 INSERT(device_session_id) 추가. 기기 결과 INSERT 정책에 본인 N 및 현재 S 사본 검사. `private.register_device` 실행권 유지 |
| `gym_notification_prune` | V13 | 알림 정리 | private·app USAGE, `private.prune_notifications` 소유. 21 생성 30일 경과만 SELECT(id·created_at)·DELETE |
| `gym_result_prune` | V13 | 결과 정리 | private·app USAGE, `private.prune_command_results` 소유. `private.lock_namespace`·`request_lock_key` EXECUTE. 25 생성 30일 경과만 DELETE, SELECT(actor_kind·actor_id·operation·request_id·result_ref·device_session_id·created_at)는 원 세션 보존 조건도 적용. 대조용 전체 행 SELECT는 01 id·auth_user_id, 23 id·member_id·session_id, 32 id·account_id만 |
| `gym_auth_prune` | V13 | 인증 정리 | private USAGE, `private.prune_auth` 소유. 32·33은 만료, 34·35는 발송·실패 7일 경과만 SELECT(id와 각각 expires_at·sent_at·failed_at)·DELETE. 번호·IP·해시 접근 없음 |
| `gym_incomplete_cleanup` | V13 | 미완료 정리 | private·app USAGE, `private.incomplete_accounts`·`cleanup_incomplete` 소유. `private.lock_namespace`·`account_lock_key`·`lock_account` EXECUTE. 01 전체·04 매핑의 auth_user_id만 SELECT. 31은 member이면서 마지막 발송·로그인 중 늦은 값부터 1시간 초과만 SELECT(id·kind·last_otp_sent_at·last_sign_in_at), 01·04가 없을 때만 DELETE |
| `gym_booking_read` | V14 | 회원 조회 | `private.class_card`·`list_passes` 교체. 열·정책·실행권 추가 없음 |

[작업별 근거·주기·보관 기간과 선행 기능](docs/scheduled-jobs.md)대로 `gym.jobs.enabled=true`에서 `@Scheduled` 7개를 한국 시각으로 실행한다. 인증 보관 `auth-retention=7d`, 미완료 유예 `incomplete-grace=1h`이며 더 짧은 설정은 기동 시 거절한다. 세 센터 작업은 `expire_waits`·`remind_classes`·`remind_passes`만 허용한다. ShedLock은 PostgreSQL 시각으로 최소 10초, 최대 2분씩 잠그고 장시간 실행 시 별도 스레드로 연장한다. 시험 프로필은 자동 실행을 끄고 기동 시험에서만 켠다.

### V15 프로필·알림·앱 버전 권한

V15에서 `gym_member_write`·`gym_inbox_read`·`gym_release_publish`·`gym_op_release`를 NOLOGIN·NOINHERIT·NOBYPASSRLS로 만들었다. 모든 새 역할은 private USAGE만 공통으로 받는다. 함수 소유자 세 역할의 기본 PUBLIC EXECUTE와 새 함수의 PUBLIC EXECUTE를 회수한다. 이관 거래에서만 배포 계정에 `gym_deploy`·`gym_actor_check`·`gym_result_read`와 세 소유자 SET을 허용한다(INHERIT FALSE). 세 소유자와 `gym_result_read`의 private CREATE도 같은 거래에서 회수한다.

| 역할 | V15에서 갖는 권한과 정책 |
|---|---|
| `gym_app` | `private.update_profile`·`private.list_notifications` EXECUTE 추가. `api.app_versions`의 platform·minimum_build·latest_build·store_url만 SELECT. `app_versions_public_select`는 ios·android만 허용한다. 공통 시각과 O4 접근 금지 |
| `gym_deploy` | `api.app_versions` 소유(ENABLE·FORCE RLS, PUBLIC 권한 없음, `set_row_timestamps` 트리거). INVOKER `private.profile_input`·`private.can_read_notification` 소유. `profile_input`·`normalize_signup_input` EXECUTE는 `gym_member_write`·`gym_result_read`에, `can_read_notification` EXECUTE는 `gym_inbox_read`에만 부여 |
| `gym_result_read` | X8 `get_command_result` 교체. `profile_input`으로 04와 같은 정규화·해시를 적용한다. 기존 진입 권한과 표 정책 유지 |
| `gym_member_write`·`gym_inbox_read` | app USAGE, `check_actor` EXECUTE. `request_actor` EXECUTE와 01 id·auth_user_id SELECT(`members_profile_read`, 본인)는 `gym_member_write`만 받는다 |
| `gym_member_write` | DEFINER `update_profile` 소유. `lock_namespace`·`request_lock_key`·`lock_request_key`·`command_input_hash`·`resolve_result` EXECUTE. 01 name·birth_date·gender UPDATE(`members_profile_update`, 본인). 25 actor_kind·actor_id·operation·request_id·input_hash·result_code·result_ref SELECT·INSERT(`command_results_profile_read`·`command_results_profile_insert`, 본인 member의 update_profile, INSERT는 OK와 본인 N 참조만) |
| `gym_inbox_read` | DEFINER `list_notifications` 소유. 21 id·member_id·center_id·kind·title·body·registration_result·class_id·class_date·pass_id·announcement_id·created_at·read_at SELECT. `notifications_inbox_read`는 `can_read_notification`과 검사 전용 DEFINER `check_actor`로 유효 세션·본인·30일 미만을 확인한다. 일반 건은 해당 센터 active까지 요구하며 registration·disconnected는 등록 조건만 면제한다. 01·08·31·32 직접 권한 없음 |
| `gym_release_publish` | api USAGE, DEFINER `release_version` 소유. 28 공개 네 열 SELECT·INSERT와 platform 외 세 열 UPDATE(`app_versions_release_select`·`app_versions_release_insert`·`app_versions_release_update`, 전체 행). 역행은 함수에서 거절 |
| `gym_op_release` | O4 운영 실행 역할. `private.release_version` EXECUTE만 추가. 표 권한 없음 |

### V16 가입 여부 조회 권한

V16은 조회 집계와 OTP를 분리한다. 배포 거래에서만 배포 계정에 `gym_deploy`·`gym_registered_lookup`·`gym_auth_prune` SET을 허용한다(INHERIT FALSE). 두 함수 소유자의 private CREATE는 같은 거래에서 회수한다. 새 소유자의 기본 PUBLIC EXECUTE와 새 함수의 PUBLIC EXECUTE도 회수한다.

| 역할 | V16에서 갖는 권한과 정책 |
|---|---|
| `gym_app` | `private.is_registered` EXECUTE만 추가. 36의 직접 권한 없음 |
| `gym_deploy` | `private.phone_status_lookups`(36) 소유. ENABLE·FORCE RLS, PUBLIC 권한 없음. 기존 `lock_namespace`에 phone_status=72008 추가 |
| `gym_registered_lookup` | NOLOGIN·NOINHERIT·NOBYPASSRLS, private·app USAGE. DEFINER `is_registered` 소유, `lock_namespace` EXECUTE. 01 phone만 SELECT(`members_registered_lookup_select`, 전체). 36 phone_hash·client_ip_hash·checked_at만 SELECT·INSERT(`phone_status_lookup_read`·`phone_status_lookup_insert`, 전체) |
| `gym_auth_prune` | 기존 DEFINER `prune_auth` 교체, `gym_app` EXECUTE 유지. `lock_namespace` EXECUTE로 36 삭제 직전 조회와 같은 거래 잠금(72008, 0)을 잡는다. 36 checked_at만 SELECT와 행 DELETE(`phone_status_prune_read`·`phone_status_prune_delete`, DB 문장 시각에서 24시간 경과). 두 해시 열 읽기 불가 |

### V17·V18 관리자 인증 권한

기존 `gym_app` 공통 로그인·Flyway 배포 계정 분리를 유지한다. 배포 시 `gym_deploy`·`gym_auth`·`gym_admin_grant`·`gym_actor_check` 중 해당 이관에서 필요한 역할에만 SET을 임시 허용하고 같은 거래에서 SET과 private CREATE를 회수한다. 새 운영 역할 및 함수 소유자는 NOLOGIN·NOINHERIT·NOBYPASSRLS다. 새 함수는 빈 search_path로 실행하고 PUBLIC EXECUTE를 주지 않는다.

| 역할 | 변경 권한과 정책 |
|---|---|
| `gym_deploy` | private 37 `app_admins`·38 `admin_memberships` 소유, ENABLE·FORCE RLS. 31 임시값 해시·기한·사용 시각, 32 initial_only, 35 login_id와 admin_login 추가. 잠금 72009 아이디·72010 관리자 IP·72011 최초 생성/단독 복구 |
| `gym_app` | 추가 EXECUTE는 `private.admin_begin`·`admin_fail`·`admin_finish`·`admin_touch`·`admin_rotate`·`admin_password_state`·`admin_password`·`admin_logout`·`admin_identity`·`admin_centers` 10개뿐이다. 31~38 표 권한과 초기 발급·재발급·비활성화 실행권 없음 |
| `gym_op_bootstrap` | private USAGE와 `bootstrap_app_admin` EXECUTE만. 별도 운영 접속 계정에서 SET LOCAL ROLE. HTTP·예약 작업·표 직접 권한 없음 |
| `gym_auth` | 위 11개 DEFINER 소유, 회원 전용 `auth_current_session`·`auth_rotate_refresh` 교체. 31 관리자 INSERT(login_id·해시·시각)·UPDATE(해시·시각), 32 admin_web INSERT(initial_only 포함), 35 login_id INSERT. 기존 SELECT와 32·33·35의 회전·폐기·예약 정책 유지. 37 SELECT·INSERT(계정·부여), 38 SELECT·INSERT(계정·센터·역할)·UPDATE(코치 active만). 04 본인 미회수 id·center_id·auth_user_id·revoked_at, 해당 05 id·name SELECT. `grant_admin` EXECUTE 추가. `new_admin_account`·`check_issuer`·`issue_center_admin`·`reset_center_admin`·`admin_enabled`·`admin_live`·`admin_actor`·`admin_retry`는 내부 invoker |
| `gym_admin_grant` | 38 활성 소속의 account_id·center_id·active SELECT. O3 부여도 해당 U의 단일 C만 허용. `gym_op_admin`의 부여·회수 EXECUTE는 유지 |
| `gym_actor_check`·`gym_admin_read`·`gym_link_read`·`gym_result_read` | `gym_auth` 소유 DEFINER `admin_head` EXECUTE. `check_actor`의 관리자 분기와 조회 역할 3개의 04 제한 정책에서 활성 최고 관리자·같은 C·일반 세션을 강제한다. 04 유효 A를 별도로 확인한다. V17~19에서는 코치·앱 관리자·미분류가 기존 업무와 관리자 X8에 접근할 수 없다. V20부터 코치의 업무별 권한은 아래 V20 표를 따른다 |

### V19 센터 직원 계정 권한

V17의 발급·초기화 내부 함수는 V19의 변경 함수에서만 호출한다. `gym_app`은 여전히 내부 함수를 직접 실행할 수 없다. 새 역할은 없다. `gym_deploy`·`gym_auth`의 배포용 SET과 `gym_auth`의 private CREATE, 트리거 설치에 쓰는 `gym_deploy`의 함수 실행권은 같은 거래에서 회수한다. 모든 함수의 search_path는 비어 있고 PUBLIC EXECUTE는 없다.

| 역할 | 추가 권한과 정책 |
|---|---|
| `gym_app` | private의 `staff_read`·`staff_command`·`staff_result` EXECUTE만 추가한다. Y3 `admin_centers`는 반환 형식을 교체하고 다시 EXECUTE를 준다. 04·05·25·31~39 표와 열에 직접 권한이 없다 |
| `gym_deploy` | 37 자격 ID, 38 권한·버전, 25 주체 종류를 추가한다. 39 `private.staff_events` 소유, ENABLE·FORCE RLS. `staff_permissions`·`valid_staff_permissions`는 내부 invoker |
| `gym_auth` | 위 진입점과 `rotate_app_qualification` 트리거 함수의 DEFINER 소유자다. 37 회수 시 기존 32 삭제, 재부여 시 자격 ID 교체. 기존 37·38 SELECT, 38 UPDATE(version·permissions) 추가, 코치와 앱 관리자의 최고 관리자 버전 변경을 구분한다. 04 미회수 대상 A 조회는 앱 관리자에게 최고 관리자, 최고 관리자에게 자기 센터 코치만 추가한다. 05 주소 SELECT와 앱 관리자 전체 센터 조회, 앱 관리자·해당 최고 관리자 잠금용 UPDATE(id)는 WITH CHECK(false)다 |
| `gym_auth` 결과와 기록 | 25의 주체 종류·ID·동작·R·입력 해시·결과 코드·참조 SELECT·INSERT는 해당 주체의 계정 관리 동작만 허용한다. 39 SELECT는 유효 A와 활성 소속 및 최고 관리자 또는 이력 권한이 필요하다. [V23](../docs/backend/06-security.md#v23-app)부터 앱 관리자는 선택한 센터만 읽고 사유·전후 값 열은 쓰기만 한다. INSERT는 발생 시각·센터·처리 계정·당시 자격 또는 A·동작·대상·버전만 허용하고 주체와 대상 소속·버전을 확인한다. 25·39 UPDATE·DELETE 권한은 없다 |
| `gym_auth` 내부 호출 | `staff_permissions`·`valid_staff_permissions`·`request_lock_key`·`lock_request_key`·`command_input_hash`·`resolve_result` EXECUTE를 추가한다. `staff_actor`·`staff_result_scope`·`staff_request`는 내부 invoker다. O2·O3 운영 역할과 기존 업무 조회 역할은 그대로 둔다 |

[센터 직원 13개 경로](../docs/backend/07-api-specification.md#staff-accounts)는 [AM4](../docs/backend/07-api-specification.md#platform-centers)나 O2로 개설한 센터를 사용한다. 앱 관리자가 최고 관리자를, 해당 최고 관리자 또는 센터를 고른 앱 관리자(V23)가 코치를 발급·초기화한다. 시스템 임시값은 최초 성공 응답에만 포함하므로 담당자가 직접 전달한다. 단건 X8으로 처리 여부를 확인해도 값이 다시 나오지 않는다. 읽기 전용 지원 접속 계획은 폐기했다. [V20 이후 목표](../docs/backend/07-api-specification.md#app-admin)는 앱 관리자가 전체 센터 목록에서 직접 선택한 센터의 업무를 조회·변경하는 것이다. 센터 소속을 만들지 않고 실제 앱 관리자 계정을 처리자로 기록한다.

ST5로 코치를 비활성화해도 자격 A가 유지되어 재활성화할 수 있다. 재활성화할 예정이면 비활성 상태에서 O3로 A를 따로 회수하지 않는다. 현재 O3 재부여에는 활성 소속이, ST5 재활성화에는 유효한 A가 필요하므로 회수하면 어느 쪽으로도 복구할 수 없다.

### V20 센터 업무 권한

V17~19의 역할 표 중 아래 항목을 교체한다. 로그인은 단일 `gym_app`을 유지한다. X6의 서명과 EXECUTE 대상은 그대로 두고 소유자만 교체한다. Spring 접속 역할의 업무 표·내부 함수 접근은 추가하지 않는다. 강제 RLS, 빈 search_path와 PUBLIC EXECUTE 회수를 유지한다.

| 역할 | V20 권한·정책·함수 |
|---|---|
| `gym_auth` | STABLE DEFINER `business_access(t,C,op)`는 일반 세션·비활성 여부·앱 관리자 제외·소속·현재 A·업무를 대조해 허용된 A만 반환한다. `business_actor(t,C,op,args)`는 현재 U·S·A·권한을 반환하고 코치 51 대조 키를 요구한다. 두 함수 EXECUTE는 `gym_admin_read`·`gym_link_read`·`gym_roster_read`·`gym_result_read`에 부여하고, `business_actor`만 `gym_command_accept`·`gym_command_exec`에도 준다. 37~39 직접 접근을 위임하지 않는다 |
| `gym_actor_check`·`gym_auth` | `check_actor` EXECUTE는 `gym_admin_read`·`gym_link_read`에서, `admin_head` EXECUTE는 두 역할과 `gym_result_read`에서 회수한다. 기존 `check_actor`의 admin과 직원 계정 관리의 최고 관리자 판정은 그대로다 |
| `gym_admin_read` | X3·X5 소유. 본인 04는 회원 조회(신청 관리의 선행), 06·07은 신청 관리, 14·15·16·19는 수강권 조회로 제한한다. 13 class_type_id·cancel_closes_at과 17 wait_no SELECT 회수. `booking_review` EXECUTE로만 수강권 조회 없는 예약 관리자의 경고를 구한다 |
| `gym_link_read` | 35·X4 소유. 본인 04에 신청 관리 제한을 적용해 그 센터의 후보·승인만 대조한다 |
| `gym_roster_read` | 신규 NOLOGIN·NOINHERIT·NOBYPASSRLS. app·private USAGE와 `utc_text` EXECUTE. X6 `get_class_roster`와 내부 `booking_review`의 STABLE DEFINER 소유자다. 후자의 외부 EXECUTE는 `gym_admin_read`만 받는다 |
| `gym_roster_read` 열 SELECT와 RLS | 명단·예약 관리의 해당 C에서 13 id·center_id·class_type_id·starts_at·ends_at·cancel_closes_at, 17 id·center_id·center_member_id·class_id·pass_id·status·wait_no·attendance. 예약 관리만으로는 확정 건만, 명단은 대기도 허용하며 X6에서 마감 대기를 제외한다. 명단 권한으로 17 대상의 08 id·center_id·member_id·status, 활성 회원 01 id·name, 종료 회원 09 center_id·center_member_id·snapshot_no·name만 읽는다. 예약 관리가 있어야 확정 건의 14 id·center_id·center_member_id·ends_on·revoked_at을 읽는다. 17 pass_id는 대조에만 사용한다 |
| `gym_deploy` | IMMUTABLE INVOKER `business_arguments` EXECUTE는 `gym_command_accept`·`gym_result_read`, `cancel_comparison` EXECUTE는 `gym_roster_read`·`gym_command_exec`만 받는다 |
| `gym_command_accept`·`gym_command_exec` | 접수·재검사·실행·51 함수를 교체한다. 26의 해당 거래 문맥에서 원 동작·U·S·A를 확인한다. 25 SELECT는 문맥의 주체·동작·R 일치 또는 신청 참조 정리에 필요한 행으로 제한한다. UPDATE는 해당 신청 J를 가리키는 request_join·reject_join의 result_ref를 NULL로만 바꾼다 |
| `gym_result_read` | 04 center_id SELECT 추가. 본인 미회수 A에 회원 조회 또는 수업 관리가 있어야 하며 25의 관리자 행은 동작별 권한을 다시 확인한다. X8의 회원 분기와 V19 직원 경로는 유지한다 |

배포 계정의 SET은 위 9개 역할에서 이관 거래 동안만 허용하고 INHERIT FALSE를 유지한다. private CREATE는 이 중 `gym_deploy`·`gym_actor_check`를 제외한 7개 역할, core CREATE는 `gym_command_exec`에만 일시 부여한다. 이관 끝에 SET과 임시 CREATE를 회수한다.

### V21 앱 관리자 처리자와 센터 업무 이력

V21 시점의 기록이다. [V22](../docs/backend/06-security.md#v22-app)에서 앱 관리자의 센터 업무 18개와 그 X8을 HTTP로 열고 아래 `call_app_command`·`accept_app_command`를 없앴다. 당시 HTTP 77개와 일반 X8은 V20 범위였다. 내부 명령은 승인·거절, 수업 종류·회차 생성, 수강권 발급, 홀딩 취소, 대리 예약·대기 취소(36·37·40·41·45·49·50·52)만 허용한다. 별도 소속이나 04를 만들지 않는다. 사유·전후 값이 필요한 변경, 출석 실행, 이력 조회 확장과 외부 API 연결은 후속이다.

| 역할 | V21 권한·정책·함수 |
|---|---|
| `gym_app`·`gym_result_read` | 로그인·풀·진입점·X8·표 권한 변경 없음. `gym_app`은 새 함수·이력을 직접 실행하거나 읽고 쓸 수 없다 |
| `gym_deploy` | `private.center_actions` 소유. ENABLE·FORCE RLS, PUBLIC 권한 없음. `center_action_add`는 같은 거래 26의 Q·C·종류·U·당시 A 또는 자격 ID·동작·시각과 요청 U·S가 일치해야 한다. 읽기·수정·삭제 정책 없음 |
| `gym_auth` | STABLE DEFINER `app_business_actor(t,C,op)` EXECUTE는 `gym_command_accept`·`gym_command_exec`, VOLATILE DEFINER `lock_app_business_actor(t)`는 `gym_command_exec`만 받는다. 39에 INSERT(actor_kind) 추가. 기존 SELECT 유지. `staff_command`의 명시적 종류를 `staff_event_add`가 발급자·대상 역할·C·버전·`staff_result_scope`와 대조한다 |
| `gym_command_accept` | DEFINER `accept_app_command(t,op,R,C,args)` 소유. EXECUTE는 `gym_command_entry`만 받는다. 기존 26 INSERT 열을 쓴다. `app_business_accept`는 일반 S·실제 U·현재 37 자격·C·허용 동작을 다시 검사한다 |
| `gym_command_entry` | DEFINER `call_app_command` 소유. 다른 역할에 EXECUTE를 부여하지 않는다. 표 권한 없이 Q만 인계한다 |
| `gym_command_exec` | 기존 DEFINER `run_command`, INVOKER `core.recheck_actor`와 업무 함수 교체. 새 INVOKER `core.app_action`은 소유자 전용이다. 26의 `app_business_context`는 앱 관리자 행을 같은 거래·요청 U·S로 제한한다. 25의 결과 키·신청 참조 정리 정책 유지 |
| `gym_command_exec` 열·행 | `app_action_id`는 06·16 UPDATE, 10·14·18·19 INSERT 추가. 14·17은 기존 표 SELECT 유지. 17 출석 UPDATE 없음. 01은 신청자 조회·잠금, 06은 결정·재신청, 10·12~19는 각 업무의 기존 C 범위와 신규 처리자 조건을 적용한다. 18의 회원·시스템 정책을 분리한다. `center_actions`에는 INSERT(id,center_id,actor_kind,actor_account_id,actor_id,operation,target_id,occurred_at)만 부여한다 |
| `gym_link_read` | 06·10의 SELECT(app_action_id) 추가. X4가 같은 C·신청과 두 처리자 열을 함께 대조한다. 기존 직원 접근 조건과 응답 M 유지 |

새 역할은 없다. 배포 계정은 `gym_deploy`·`gym_auth`·`gym_link_read`·`gym_command_accept`·`gym_command_entry`·`gym_command_exec`에 INHERIT FALSE를 유지한다. 이관 거래 안에서만 이 여섯 역할의 SET, 소유자 `gym_deploy`를 제외한 다섯 역할의 private CREATE, `gym_command_exec`의 core CREATE를 허용하고 회수한다. 함수의 search_path는 비우고 PUBLIC EXECUTE는 허용하지 않는다.

<a id="deploy-checklist"></a>

### 배포 전 확인 목록

클라우드에 처음 올리거나 이관할 때 이 순서로 확인한다. 자세한 내용은 연결된 절에 있다. 값은 비밀 저장소에만 넣는다.

1. **접속과 비밀값** · `GYM_DB_URL`, `GYM_APP_DB_USER`, `GYM_APP_DB_PASSWORD`, `GYM_DB_DEPLOY_USER`, `GYM_DB_DEPLOY_PASSWORD`, `GYM_JWT_SECRET`, `GYM_OTP_HASH_SECRET`, `GYM_ADMIN_OTP_KEYS`, `GYM_ADMIN_ORIGINS`를 준비한다. `local`·`test` 프로필을 켜지 않는다([설정과 비밀값](#설정과-비밀값), [인증 앱의 열쇠](#admin-otp-keys)).
2. **최고 관리자가 없는 센터** · V24 전의 자료가 있으면 AM3에서 `headIssued=false`인 센터를 찾는다([V24 배포 전 확인](#v24-deploy)).
3. **옛 서버를 먼저 내린다** · V35 전의 서버는 이관 뒤 관리자 로그인이 실패한다. 옛 서버와 새 서버를 함께 띄우지 않는다([관리자 로그인 배포 주의](#admin-deploy)).
4. **이관 중의 잠금** · 자료가 있는 DB에 V27~V40을 적용하는 동안 아래 표가 잠긴다. "쓰기만"이라고 적은 표는 읽을 수 있다. 자료가 많으면 이용이 적은 시간에 한다. 자세한 내용은 [버전별 설명](#v24-deploy)에 있다.
   - V27: `private.staff_events`(열을 채우는 동안), `private`의 `center_actions`·`admin_memberships`·`accounts`, `app`의 `centers`·`membership_links`·`center_members`·`members`·`member_snapshots`·`passes`·`class_types`·`pass_holds`·`classes`·`bookings`
   - V28: `app`의 `center_members`·`members`·`member_snapshots`·`class_types`·`classes`·`bookings`
   - V29: `private.center_actions`, `app`의 `command_results`·`booking_events`·`classes`·`bookings`·`join_requests`
   - V30: `app`의 `classes`·`bookings`·`center_members`·`members`·`member_snapshots`·`passes`·`pass_class_types`·`pass_holds`·`pass_ledger`
   - V31: `private.center_actions`, `app`의 `command_results`·`classes`·`notifications`
   - V32: `app.pass_ledger`(다시 쓰는 동안), `private.center_actions`, `app.command_results`, `app.pass_holds`
   - V33: `private.center_actions`, `app`의 `notifications`·`command_results`·`center_admins`·`members`·`center_members`. `app.centers`는 쓰기만 기다린다
   - V34: `private.center_actions`, `app.command_results`, `app.center_admins`, `app.center_settings`. `app.centers`와 `app.class_types`는 쓰기만 기다린다
   - V35: `private.auth_sessions`, `private.password_failures`. `private.accounts`는 쓰기만 기다린다
   - V36: `private.app_admins`, `private.admin_security_events`, `app.centers`. `private`의 `accounts`·`center_actions`·`staff_events`는 쓰기만 기다린다
   - V37: `private.auth_sessions`, `app`의 `members`·`push_devices`·`center_members`·`notifications`·`command_results`
   - V38: `app.announcements`(다시 쓰는 동안), `private.center_actions`, `app.command_results`
   - V39: `app.bookings`의 쓰기(색인을 만드는 동안. 예약 18만 건에서 0.1초 안이었다)
   - V40: `private`의 `accounts`·`otp_challenges`·`password_failures`, `app`의 `members`·`member_snapshots`(다시 쓰는 동안). 옛 서버와 새 서버를 함께 띄우지 않는다. 번호 형식이 달라 서로의 요청이 실패한다
5. **앞단 프록시** · 서버는 접속한 상대의 IP로 로그인과 인증번호를 제한한다. 신뢰할 프록시가 넘긴 실제 IP만 쓰게 설정한다([관리자 로그인 배포 주의](#admin-deploy)).
6. **접근 기록** · E6·E7은 푸시 참조를 주소의 조회 문자열로 받는다. 프록시와 서버의 접근 기록에 조회 문자열을 남기지 않는다.
7. **연결 중계기** · 거래 단위로 연결을 나눠 쓰는 중계기(PgBouncer transaction 모드 등)를 두면 푸시 켜짐 여부가 사라질 수 있다([푸시 발송 운영](#push-delivery)). 직접 연결을 기본으로 한다.
8. **시각 동기화** · 예약 마감과 인증 앱 번호는 서버 시계로 판정한다. NTP를 켠다.
9. **약관과 문자** · 현행 약관 세 종류의 행이 있어야 가입과 신청이 된다. 문자 업체를 연동하기 전에는 인증번호를 보낼 수 없다.
10. **앱 버전** · 운영 O4 `private.release_version`으로 ios와 android 행을 실제 스토어 주소와 함께 넣는다. 행이 없으면 [X1](#공개-앱-버전-x1)이 503이라 회원 앱이 시작하지 못한다. 최신 빌드는 다시 낮출 수 없다.
11. **첫 앱 관리자** · 처음 배포할 때 `admin-bootstrap create`로 한 명을 만든다([관리자 인증 실행](#admin-auth)). 센터와 최고 관리자는 이 계정으로 만든다.
12. **푸시는 마지막에 켠다** · 먼저 꺼진 채로 배포한다. `GYM_PUSH_REFERENCE_KEYS`와 필요하면 `GYM_EXPO_ACCESS_TOKEN`을 모든 서버에 넣고, 실제 휴대폰으로 확인할 준비가 되면 모든 서버를 `GYM_PUSH_ENABLED=true`로 다시 시작한다. 꺼진 동안의 알림은 켠 뒤에도 보내지 않는다.

**DB 문장 시간 제한** · `application.yml`의 `gym.db.request-statement-timeout`(10초)은 HTTP 요청에, `gym.jobs.statement-timeout`(60초)은 정기 작업에 건다. 넘은 요청은 되돌리고 503이며 로그에 `sqlState=57014`가 남는다. 넘은 작업은 다음 주기에 다시 한다. Flyway, 운영 명령, 푸시 발송에는 걸지 않는다. 대기가 1만 건을 넘는 센터의 복구(AM8)가 503이면 요청 제한을 잠시 늘린다.

<a id="v24-deploy"></a>

### V24 배포 전 확인

V24부터 최고 관리자 소속(38)이 없는 센터는 회원 검색에서 사라지고 새 신청을 받지 않는다. 이관은 기존 자료를 고치지 않는다. V17 전에 O3만으로 관리자를 둔 센터가 여기에 해당할 수 있다. 적용 전에 앱 관리자로 `GET /api/v1/admin/platform/centers`(AM3)를 불러 `headIssued=false`인 센터를 찾는다. 배포 계정으로는 다음 조회가 같은 결과를 준다.

~~~sql
select c.id, c.name from app.centers c
 where not exists (select 1 from private.admin_memberships m where m.center_id = c.id and m.role = 'head')
 order by c.name, c.id;
~~~

나온 센터가 실제 운영 중이면 적용 전에 AM-head로 최고 관리자를 발급한다. 준비 중인 센터면 그대로 둔다. 이미 등록·신청한 회원의 내 센터·예약·신청 취소는 발급 여부와 관계없이 계속된다.

기본 정보의 글자 수 상한(이름 100·주소 200·전화 50·운영 시간 500·소개 2000)은 호출에서만 검사한다. 이보다 긴 값이 이미 있는 센터는 조회와 검색은 되지만, 긴 값을 줄이기 전에는 이름만 바꾸는 수정도 400 `INVALID_INPUT`이다. 해당 센터는 다음으로 찾는다.

~~~sql
select id, name from app.centers
 where char_length(name) > 100 or char_length(address) > 200 or char_length(phone) > 50
    or char_length(opening_hours) > 500 or char_length(description) > 2000
 order by name, id;
~~~

V25는 모든 기존 센터를 운영 중·상태 버전 1로 시작하고 다른 값은 바꾸지 않는다. 배포 전 확인이나 자료 수정은 필요 없다. V26은 함수와 열 권한만 바꾸고 표와 자료는 그대로 둔다. V27은 `private.staff_events`에 사건 ID 열을 더하며 기존 행을 모두 채운다. 이 열을 더하는 동안 그 표가 잠긴다. 자료 수정은 필요 없다. V28은 조회 함수·역할·열 권한만 더하고 표와 자료는 그대로 둔다. V29는 함수·역할·권한·정책을 더하고 `private.center_actions`의 검사 제약 하나를 바꾼다. 기존 행은 모두 새 제약을 통과하며 자료 수정은 필요 없다. V30은 조회 정책과 함수만 바꾸고 표와 자료는 그대로 둔다. V31은 함수·열 권한·정책과 `private.center_actions`의 검사 제약 둘을 바꾼다. 기존 행은 모두 새 제약을 통과한다. 상한보다 긴 기존 글자는 그대로 두므로 자료 수정은 필요 없다. V32는 `app.pass_ledger`의 생성 열 하나의 식을 고치고 생성 열과 외래 키를 더한다. `private.center_actions`의 동작 검사 제약과 `app.command_results`·`app.pass_holds`의 정책도 바꾼다. 이관하는 동안 네 표가 모두 잠기고 `app.pass_ledger`는 다시 쓰인다. 기존 행의 값은 그대로이고 자료 수정은 필요 없다. 빈 제목으로 만든 수업도 그대로 둔다. V33은 빈 공지 표와 역할 둘을 만들고 `app.notifications`에 외래 키를, `private.center_actions`의 동작 검사 제약에 새 동작을 더한다. `app.command_results`와 `app.center_admins`의 정책도 바꾼다. 이관하는 동안 네 표가 모두 잠긴다. 기존 행의 값은 그대로이고 자료 수정은 필요 없다. V34는 빈 템플릿 표를 만들고 `private.center_actions`의 동작 검사 제약과 `app.command_results`·`app.center_admins`·`app.center_settings`의 정책을 바꾼다. 이 네 표가 잠기고, 새 외래 키가 가리키는 `app.centers`·`app.class_types`는 쓰기만 기다린다. 기존 행의 값은 그대로이고 자료 수정은 필요 없다. V38은 `app.announcements`에 열 둘을 더하고 그 표를 한 번 다시 쓴다. 이관하는 동안 이 표와 `private.center_actions`가 잠긴다. 기존 공지와 알림의 값은 그대로이고 자료 수정은 필요 없다. V37 서버로도 업무는 그대로 되지만, 지운 공지를 여는 조회에 전용 오류 대신 500을 준다. V39는 함수를 다시 만들고 `app.bookings`에 색인 하나를 더한다. 색인을 만드는 동안 이 표의 쓰기가 기다린다. 기존 알림의 글과 센터 설정은 그대로이고 자료 수정은 필요 없다. V40은 다섯 표의 회원 번호를 `010` 뒤 8자리로 바꾸며 그 표를 다시 쓴다. 번호 밖의 값은 그대로이고 자료 수정은 필요 없다. 받아 둔 인증번호는 틀린 것으로 처리되므로 다시 받는다. 01의 번호별 조회 횟수는 새로 세고 IP별·전체 횟수는 이어진다.

<a id="admin-auth"></a>

### 관리자 인증 실행

[AM1·AM2·Y3 계약](../docs/backend/07-api-specification.md#admin-auth)은 8개 경로이고 [앱 관리자 인증 앱](../docs/backend/07-api-specification.md#app-admin-otp)이 6개다. 브라우저와 API를 동일 사이트에 두고 `GYM_ADMIN_ORIGINS`에 허용할 정확한 HTTPS 출처를 쉼표로 구분한다. 운영 기본값은 빈 목록이다. local과 test는 `http://localhost:5173`을 사용한다. 허용 범위는 관리자 경로와 공용 X8이다. 관리자 인증 변경은 Origin과 `X-Admin-Request: 1`을 함께 검사한다. [SDK 예시](../contracts/README.md#admin-auth)처럼 credentials를 include로 설정한다. 접근 토큰은 메모리에만 두고 갱신 토큰은 브라우저의 `__Secure-gym-admin` 쿠키로만 주고받는다(HttpOnly, Secure, SameSite=Strict, Domain 미지정, Path=/api/v1/admin/auth).

**서버 운영 명령**은 배포된 V35 이상의 DB와 `gym_op_bootstrap`으로 SET LOCAL ROLE 할 수 있는 전용 운영 접속 계정이 필요하다. 운영 접속 계정 발급은 배포 환경에서 분리한다. `GYM_OPERATOR_DB_URL`에는 자격 정보 없는 JDBC URL, `GYM_OPERATOR_DB_USER`에는 그 접속 계정 이름만 넣는다. 일반 서버와 별도 프로세스로 실행한다. backend에서 `gradlew.bat bootJar`로 빌드한 뒤 대화형 콘솔에서 필요한 한 명령을 선택한다.

| 목적 | 명령 |
|---|---|
| 첫 앱 관리자 생성 | `java -jar build/libs/gym-backend-0.0.1-SNAPSHOT.jar admin-bootstrap create` |
| 유효 앱 관리자가 한 명뿐일 때 본인 복구 | `java -jar build/libs/gym-backend-0.0.1-SNAPSHOT.jar admin-bootstrap recover` |
| 위 복구와 함께 인증 앱 등록도 초기화(휴대폰 분실) | `java -jar build/libs/gym-backend-0.0.1-SNAPSHOT.jar admin-bootstrap recover --reset-otp` |

아이디를 입력하고 DB 비밀번호, 새 관리자 비밀번호와 확인 값을 비공개 프롬프트에 입력한다. 서버·작업·Flyway를 띄우지 않고 Spring JDBC 전용 함수만 실행한다. 최초 생성은 37에 이력이 있으면 거절한다. 복구는 현재 유일한 앱 관리자 아이디가 일치해야 하며 해당 계정의 모든 세션을 폐기한다. 실 운영 계정 생성은 시험에 포함되지 않는다. `AdminAuthIntegrationTest`는 격리 PostgreSQL 17의 운영 실행 역할로 같은 실행 함수와 관리자 HTTP를 시험한다.

`recover`는 비밀번호만 바꾸고 인증 앱 등록은 남긴다. 휴대폰을 잃어 번호를 볼 수 없으면 `recover --reset-otp`를 쓴다. 성공하면 콘솔에 `ENROLL_REQUIRED`가 나온다. 다음 로그인에서 새 비밀번호 → QR → 6자리 순으로 다시 등록한다. 이전 휴대폰의 번호와 열린 세션은 모두 무효다. 정한 세 형태가 아닌 인자는 거절한다. 중간에 실패하면 아무것도 바뀌지 않는다. 결과를 못 봤으면 다시 실행하기 전에 새 비밀번호로 로그인해 등록 화면이 나오는지 확인한다.

<a id="admin-otp-keys"></a>

### 앱 관리자 인증 앱의 열쇠

인증 앱의 비밀값은 AES-256-GCM으로 암호화해 DB에 둔다. 열쇠는 DB와 저장소 밖에 있어야 한다.

| 환경 변수 | 값 |
|---|---|
| `GYM_ADMIN_OTP_KEYS` | `번호:Base64 32바이트`. 여러 개면 쉼표로 잇고 **맨 앞이 지금 쓰는 열쇠**다. 번호는 1 이상의 정수다 |
| `GYM_ADMIN_OTP_ISSUER` | 인증 앱에 보이는 서비스 이름. 기본값 `gym-app` |

**만들기** · PowerShell에서 아래 한 줄이 새 열쇠를 출력한다. 출력값은 운영 비밀 저장소에만 넣고 문서·대화·저장소에 남기지 않는다.

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

**바꾸기**

1. 새 열쇠를 만들어 맨 앞에 둔다. 예: `2:새열쇠,1:옛열쇠`. 서버가 여러 대면 먼저 모든 서버에 `1:옛열쇠,2:새열쇠`를 배포한 뒤 순서를 바꾼다.
2. 서버를 다시 시작한다. 앱 관리자가 다음에 로그인할 때 그 등록이 새 열쇠로 다시 암호화된다.
3. **배포 계정**으로 아래를 그대로 실행한다. 결과가 0이 되고 5분이 지나면 옛 열쇠를 뺀다.

```sql
begin;
grant gym_auth to current_user with inherit false, set true;
set local role gym_auth;
select count(*) from private.admin_otp where key_no = 1;
rollback;
```

`gym_deploy`로 바꿔 조회하면 안 된다. 이 표는 소유자에게도 RLS를 강제하므로 옛 열쇠를 쓰는 등록이 남아 있어도 0이 나온다. 마지막 `rollback`이 임시 권한을 되돌린다.

옛 열쇠가 유출됐으면 암호화를 바꾸는 것만으로는 부족하다. 새 열쇠로 바꾼 뒤 앱 관리자가 인증 앱을 다시 등록한다(관리자 웹의 기기 교체 또는 `recover --reset-otp`). 열쇠를 잃으면 등록을 풀 수 없으므로 새 열쇠를 넣고 `recover --reset-otp`로 다시 등록한다.

**설정이 없거나 틀리면** 서버는 기동하지만 앱 관리자 로그인이 503으로 닫힌다. 기동 로그의 `앱 관리자 로그인을 열 수 없음: GYM_ADMIN_OTP_KEYS …`에 원인이 나온다. 등록에 쓴 열쇠가 빠졌으면 로그인할 때 열쇠 번호가 로그에 남는다. 회원과 직원의 로그인은 그대로다. 번호 확인을 끄는 설정은 없다. 서버 시각이 30초 넘게 어긋나면 맞는 번호도 거절되므로 시각 동기화를 켠다.

**로컬에서 로그인하기** · `application-local.yml`의 로컬 전용 열쇠를 쓴다. 관리자 웹에서 비밀번호를 넣고 QR을 실제 인증 앱으로 스캔한 뒤 6자리를 넣는다. 처음 한 번만 등록한다. 시험은 [OtpApp](src/test/java/com/gymapp/auth/OtpApp.java)이 응답의 QR을 읽어 번호를 만들고, 계약 시험도 이 도우미로 같은 순서를 밟는다.

<a id="admin-deploy"></a>

### 관리자 로그인 배포 주의

- **옛 서버와 새 서버를 섞지 않는다** · V35는 관리자 로그인 함수의 모양을 바꾼다. 이관이 끝난 뒤 남은 V34 이하의 서버에서는 직원을 포함한 관리자 로그인이 실패한다. 옛 서버를 모두 내리고 이관한 뒤 새 서버를 띄운다. V36만 더할 때는 V35 서버의 로그인과 업무가 그대로 되지만, 그 서버로 들어온 앱 관리자의 요청은 활동 기록에 남지 않는다.
- **프록시 뒤의 IP** · 서버는 접속한 상대의 IP만 본다. 프록시나 로드 밸런서 뒤에 두면 모든 사용자가 한 IP로 묶여, 관리자 로그인 실패 20회로 전체가 막힐 수 있다. 배포 구성에서 신뢰할 프록시를 정하고 그 프록시가 넘긴 주소만 쓰게 설정한 뒤 연다. 아무 `X-Forwarded-For`나 믿으면 제한을 피할 수 있다.

<a id="app-activity"></a>

### 앱 관리자 활동 기록 운영

앱 관리자의 요청은 [한 번에 한 행](../docs/backend/07-api-specification.md#app-admin-history)으로 남고 1년 뒤 매시 정리에서 지운다. 따로 켤 설정은 없다.

- **저장 실패** · 조회·거절·오류·재전송의 기록을 저장하지 못하면 응답은 그대로 나가고 `활동 기록 저장 실패` ERROR 로그와 측정값 `gym.app_activity.unrecorded`가 는다. 로그에 사건 ID·시각·계정 ID·경로·결과·센터 ID가 있다. 0보다 커지면 원인을 확인한다.
- **남는 틈** · 조회·거절·오류가 끝난 직후 서버가 멈추면 그 한 건은 로그도 없이 빠질 수 있다. 성공한 변경은 업무와 한 거래라 빠지지 않는다.
- **새 관리자 호출** · `AppActivityRoutes`에 기록할지 정하지 않으면 `PlatformHistoryIntegrationTest`가 실패한다. 기록하면 DB의 `app_activity_operations()`와 계약의 `AppActivityOperation`에도 더한다.
- **HTTP 측정값** · 주소 틀의 상한은 `management.metrics.web.server.max-uri-tags` 300이다. 기본값 100은 지금 주소 수보다 작아 뒤에 부른 주소의 측정값이 버려진다. 주소에는 ID가 아닌 틀만 남는다.

<a id="push-delivery"></a>

### 푸시 발송 운영

알림을 휴대폰으로 보내는 작업자다. **기본은 꺼짐**이고 서버 안에서 스레드 하나로 돈다. 규칙은 [05 V37](../docs/backend/05-database-functions.md#push-v37)에 있다.

| 환경 변수 | 뜻 |
|---|---|
| `GYM_PUSH_ENABLED` | `true`면 발송한다. 기본 `false` |
| `GYM_PUSH_REFERENCE_KEYS` | 신호의 참조를 잠그는 열쇠. `번호:Base64 32바이트`이고 만드는 방법은 [인증 앱의 열쇠](#admin-otp-keys)와 같다. 그 열쇠와 같은 값을 쓰지 않는다. 켰는데 없거나 틀리면 서버가 기동하지 않는다 |
| `GYM_EXPO_ACCESS_TOKEN` | Expo 접근 토큰. Expo 프로젝트에서 푸시 보안 강화를 켜면 필요하다. 없거나 틀리면 `unauthorized`로 재시도한다 |

- **켜고 끄기** · 모든 서버에 같은 값을 주고 다시 시작한다. 꺼진 동안의 알림은 내역에만 남고 나중에 켜도 보내지 않는다. 끌 때 남아 있던 대기는 1분 안에 `disabled`로 끝난다.
- **DB 연결** · 켜짐 여부를 연결마다 설정값으로 넘긴다. 거래 단위로 연결을 나눠 쓰는 중계기(PgBouncer transaction 모드 등)를 두면 이 값이 사라질 수 있으므로 쓰기 전에 확인한다.
- **열쇠 교체** · 새 열쇠를 앞에 두고 쉼표로 옛 열쇠를 잇는다. 하루가 지나면 옛 열쇠를 뺀다.
- **지켜볼 값** · `gym.push`(결과와 오류 코드별 건수). `unauthorized`나 `invalid_credentials`가 늘면 Expo 자격을 확인한다. 로그에 기기 토큰과 접근 토큰은 남지 않는다.
- **시험** · 시험은 로컬 가짜 서버만 쓴다. `LocalOnlyNetwork`가 시험 JVM의 java.net HTTP 요청이 외부 주소로 나가면 실패시킨다.

### 설정과 비밀값

- `application.yml`에는 비밀값이 없다. 접속 정보는 환경 변수 `GYM_DB_URL`, `GYM_APP_DB_USER`(기본 `gym_app`), `GYM_APP_DB_PASSWORD`, `GYM_DB_DEPLOY_USER`, `GYM_DB_DEPLOY_PASSWORD`로 받는다. 프로필 없이 실행하면 이 값이 없어서 기동이 실패한다.
- `application-local.yml`과 `compose.yaml`에는 **로컬 개발용 기본값만** 있다(`gym_local_admin`, `gym_app_local`). 운영·클라우드에서 쓰지 않는다. 바꾸려면 같은 이름의 환경 변수를 주거나 `backend/.env`(Git 제외)에 적는다. Compose와 Spring 양쪽에 같은 값을 줘야 한다.
- 로그인 역할의 암호는 마이그레이션에 넣지 않는다(Flyway 파일·이력에 남지 않게).
- 앱 관리자 인증 앱의 암호화 열쇠는 [`GYM_ADMIN_OTP_KEYS`](#admin-otp-keys)로 받는다.
- 인증 비밀값은 `GYM_JWT_SECRET`(접근 토큰 HS256 서명 키), `GYM_OTP_HASH_SECRET`(인증번호·IP 해시 HMAC 키)로 받는다. 둘 다 Base64, 디코드 32바이트 이상이어야 기동한다. `application-local.yml`의 값은 **로컬 전용**이고 운영에서 쓰지 않는다.
- 가짜 SMS 발송기는 `local`·`test` 프로필에서 `gym.auth.sms.fake.enabled=true`일 때만 생기고 `prod`가 함께 켜지면 기동을 거부한다. 인증번호를 로그에 찍는 것은 이 가짜 발송기의 local·test 출력뿐이다(06 6절의 로그 금지 규칙의 유일한 예외, 번호는 뒤 4자리만). 그 밖의 프로필에는 발송기가 설정되지 않아 A1이 TEMPORARILY_UNAVAILABLE을 돌려준다(실제 SMS 업체는 결정 D8 보류).

## 사전 요구

- JDK 21 (`java -version`이 21). Gradle은 설치하지 않아도 된다(Wrapper가 내려받는다).
- Docker Desktop(WSL2 엔진)과 `docker compose`. 시험(Testcontainers)도 Docker가 필요하다.
- 포트 55432(DB)와 8080(앱)이 비어 있어야 한다. 다른 워크트리에서 이미 띄웠다면 동시에 띄우지 않거나 `GYM_DB_PORT`·`GYM_SERVER_PORT`와 Compose 프로젝트 이름(`docker compose -p <이름>`)을 바꾼다.

## 로컬 실행

명령은 모두 `backend/` 폴더에서 실행한다.

### PowerShell

~~~powershell
cd backend
docker compose up -d                       # PostgreSQL 17 시작(첫 기동이면 gym_app 역할 생성)
docker compose ps                          # STATUS 가 (healthy) 인지 확인
docker compose exec db psql -U postgres -d gym -tAc "show server_version"   # 17.x

.\gradlew.bat bootRun --args='--spring.profiles.active=local'
# 기동 로그에 "Successfully applied N migrations"(N은 이번에 적용한 이관 수) 또는 "Schema ... is up to date", "Started GymBackendApplication"

# 다른 PowerShell 창에서
curl.exe -s http://localhost:8080/actuator/health
# {"components":{"db":{"status":"UP"},...},"status":"UP"}
~~~

앱 종료는 bootRun 창에서 `Ctrl+C`.

> **같은 망에 열린다**: local 프로필은 실기기(같은 와이파이의 휴대폰) 접속을 위해 앱 포트를 모든 주소(`0.0.0.0`)에 연다. 가짜 SMS와 공개된 local 키를 쓰므로 **공용 와이파이에서는 띄우지 말 것**. 이 PC에서만 열려면 `GYM_SERVER_ADDRESS=127.0.0.1`을 준다(PowerShell `$env:GYM_SERVER_ADDRESS="127.0.0.1"`, Git Bash `GYM_SERVER_ADDRESS=127.0.0.1 ./gradlew bootRun ...`). DB 포트는 항상 `127.0.0.1`에만 열린다.

<a id="seed-local"></a>

### 시험 자료 넣기

DB를 켠 뒤 `backend/`에서 한 번 실행한다. 서버를 한 번도 띄우지 않았다면 표도 이때 만들어진다. 8080 서버는 켜 두어도 된다.

~~~powershell
.\gradlew.bat seedLocal
~~~

끝나면 로그인 정보가 화면에 나온다. **비밀번호는 모두 `Local123!`**이다. 공개 저장소에 있는 로컬 전용 값이므로 운영에서 쓰지 않는다.

| 쓰는 곳 | 번호 또는 아이디 | 누구 |
|---|---|---|
| 회원 앱 | 010-0000-0011 | 두 센터에 등록된 회원. 센터마다 수강권이 다르다(기간권, 횟수권) |
| 회원 앱 | 010-0000-0012 | 한강 필라테스에만 등록된 회원. 횟수권 |
| 회원 앱 | 010-0000-0013 | 한강 필라테스의 등록 승인을 기다리는 회원 |
| 회원 앱 | 010-0000-0014 | 가입만 하고 등록한 센터가 없는 회원 |
| 회원 앱 | 010-0000-0001 | 비워 둔 번호. 가입 화면을 시험할 때 쓴다. 인증번호는 늘 `123456` |
| 관리자 웹 | `local-head-1` | 한강 필라테스 최고 관리자 |
| 관리자 웹 | `local-head-2` | 남산 피트니스 최고 관리자 |
| 관리자 웹 | `local-coach` | 한강 필라테스 코치(일정, 명단, 출석, 공지 보기) |
| 관리자 웹 | `local-app-admin` | 앱 관리자. 첫 로그인 때 [인증 앱](#admin-otp-keys)으로 QR을 등록한다 |

- **함께 들어가는 자료** · 앞으로 14일의 수업(8일째부터는 아직 예약이 열리지 않았다), 정원이 찬 수업 둘(하나는 대기자가 있다), 지난 수업과 출석, 오늘 수업, 예약·대기·취소, 공지 셋과 알림, 약관 세 종류, 앱 버전(두 플랫폼 모두 최소 1, 최신 1)이다.
- **다시 실행해도 된다** · 이미 있는 자료는 그대로 두고, 수업이 하나도 없는 날만 앞으로 14일까지 채운다. 며칠 지나 수업이 모두 지났으면 다시 실행한다. 직접 만든 센터, 회원, 약관, 앱 버전은 바꾸거나 지우지 않는다.
- **앱 관리자가 이미 있으면** 새로 만들지 않고 그 계정을 그대로 쓴다. 이 도구로 만들었다면 `admin-bootstrap create`는 하지 않는다.
- **로컬에서만 돈다** · `local` 프로필이 아니거나 DB 주소가 `127.0.0.1`·`localhost`가 아니면 아무것도 쓰지 않고 멈춘다. 배포용 jar에는 들어가지 않는다.
- **약관 글을 화면에서 보려면** 저장소 루트에서 [약관 사이트](../terms-site/README.md#로컬-실행저장소-루트)를 띄운다. 넣은 약관의 ID와 주소(`http://127.0.0.1:8790/terms/…`)가 그 기본 주소와 같다. USB로 연결한 안드로이드 휴대폰은 `adb reverse tcp:8790 tcp:8790`을 하면 같은 주소로 열 수 있다.

**처음 상태로 되돌리기** · DB를 비우고 다시 넣는다. **직접 만든 자료까지 로컬 DB의 모든 것이 지워진다.** 먼저 서버 창에서 `Ctrl+C`로 서버를 끈다. 도구가 중간에 멈췄다고 할 때도 이렇게 한다.

~~~powershell
docker compose down -v
docker compose up -d
docker compose ps          # (healthy)가 될 때까지 기다린다
.\gradlew.bat seedLocal
~~~

### Git Bash

~~~bash
cd backend
docker compose up -d
docker compose ps
docker compose exec -T db psql -U postgres -d gym -tAc "show server_version"

./gradlew bootRun --args='--spring.profiles.active=local'

# 다른 터미널에서
curl -s http://localhost:8080/actuator/health
~~~

### 헬스 체크

- Actuator는 `GET /actuator/health`만 공개다. 구성 요소 상태(`db` 포함)는 보이고 세부 값(DB 제품명·접속 정보)은 숨긴다.
- 공개 조회·인증·회원·관리자 경로는 아래와 같다. 그 밖의 경로는 모두 거절한다(401 또는 403).

### 공개 앱 버전 (X1)

`GET /api/v1/app-versions/{platform}`은 ios·android만 받고 `platform,minimumBuild,latestBuild,storeUrl`을 반환한다. 다른 플랫폼·추가 질의는 INVALID_INPUT이다. 행이 없으면 503 TEMPORARILY_UNAVAILABLE이다. 앱은 설치 빌드가 최소 미만이면 차단하고, 최소 이상 최신 미만이면 업데이트를 안내한다. 운영용 기본값은 없다. [로컬 준비](../docs/backend/local-setup.md)의 O4 예시로 두 플랫폼을 각각 설정한다.

### 공개 가입 여부 (01)

`POST /api/v1/auth/phone-status`는 본문 `{"phone":"01000000001"}`만 받는다. 가입을 마친 번호에만 `data.registered=true`를 반환한다. 미가입·미완료는 false이고 형식 오류는 400 INVALID_INPUT이다. 02는 유효 세션의 본인 가입 상태만 읽는다. 01은 SMS를 보내거나 세션을 바꾸지 않는다.

- `gym.auth.phone-status`의 기본값은 번호별 1시간 5건·24시간 10건, IP별 1시간 20건, 전체 1분 60건·24시간 5000건이다. 01 전용 거래 잠금(72008, 0)에서 가입 여부 검사 전에 모두 판정한다. 가장 늦게 풀리는 창까지 올림한 초를 `Retry-After`로 보내고 429 PHONE_STATUS_RATE_LIMITED와 retryable=true로 응답한다. A1의 60초 재요청 제한은 적용하지 않는다.
- 허용마다 36에 한 건만 넣고 429는 추가하지 않는다. `GYM_OTP_HASH_SECRET`으로 번호와 요청 IP를 용도별로 구분해 HMAC-SHA256 처리한다. 원문·가입 여부는 기록하지 않는다. 매시 10분 `prune_auth`도 36을 지우기 직전에 같은 잠금을 잡아 먼저 대기한 조회가 집계를 끝낸 뒤 24시간 경과분을 지운다. 지표는 `gym.auth.phone.status`와 result 태그(ok, rate_limited, failed)다.

### 회원 인증 API (07 3장)

| 메서드·경로 | ID | 인증 | 주요 오류 코드 |
|---|---|---|---|
| POST `/api/v1/auth/otp` | A1 | 공개(change_phone만 접근 토큰과 10분 안 password-check) | INVALID_INPUT, NOT_REGISTERED(409, 제한 검사 뒤 판정·제한에 셈), OTP_RATE_LIMITED(429, Retry-After), REAUTH_REQUIRED, SESSION_INVALID, TEMPORARILY_UNAVAILABLE |
| POST `/api/v1/auth/otp/verify` | A2 | 공개 | INVALID_INPUT, OTP_EXPIRED, OTP_ATTEMPTS_EXCEEDED |
| POST `/api/v1/auth/login` | A3 | 공개 | INVALID_INPUT(번호·비밀번호 구별 없음), LOGIN_LOCKED(429, Retry-After. 같은 번호 연속 5회 실패 뒤 15분, 같은 IP 1시간 20회 실패. 가입 여부와 무관하게 같은 응답. 비교 전에 시도를 예약해 세고 판정 시각을 잠금 뒤 먼저 예약된 행의 시각 이상으로 올리므로 동시 요청도 상한을 넘겨 비교하지 않는다) |
| PUT `/api/v1/auth/password` | A4 | 접근 토큰, 이 세션의 10분 안 인증번호 확인 또는 10분 안 비밀번호 확인(password-check·비밀번호 로그인) | INVALID_INPUT, PASSWORD_REUSED, REAUTH_REQUIRED, STATE_CHANGED, SESSION_INVALID |
| POST `/api/v1/auth/password-check` | – | 접근 토큰 | INVALID_INPUT, LOGIN_LOCKED(429, 같은 세션 연속 5회 실패 뒤 15분. 동시 요청도 같은 상한, 판정 시각 방식도 A3와 같음), SESSION_INVALID |
| POST `/api/v1/auth/refresh` | A5 | 갱신 토큰(본문) | SESSION_INVALID(재사용이면 세션 폐기) |
| POST `/api/v1/auth/phone-change` | A6 | 접근 토큰, 이 세션의 10분 안 비밀번호 확인, 본문 `phone`·`code`(A1 change_phone으로 받은 새 번호의 인증번호) | INVALID_INPUT(오입력, 받은 인증번호 없음·이미 씀), PHONE_TAKEN(409, 인증번호는 맞지만 다른 계정이 쓰는 번호), PHONE_UNCHANGED(409, 이미 본인 번호), OTP_EXPIRED, OTP_ATTEMPTS_EXCEEDED, REAUTH_REQUIRED, SESSION_INVALID |
| POST `/api/v1/auth/logout` | E1 | 접근 토큰, 본문 `requestId` 필수·`deviceId` 선택 | INVALID_INPUT, STATE_CHANGED(등록된 기기가 있는데 `deviceId` 생략), SESSION_INVALID(이미 끝난 세션) |

### 회원 API (07 2장·3장·6장)

| 메서드·경로 | ID | 인증 | 주요 오류 코드 |
|---|---|---|---|
| GET `/api/v1/me` | X2 | 가입 완료 회원. 본인 `name`·`birthDate`·`gender`·`phone`(010 뒤 8자리)·`loginMethod`. 센터 등록과 무관하다. A6 응답 유실도 이 조회로 [확인](../docs/backend/07-api-specification.md#phone-change-result)한다 | SIGNUP_INCOMPLETE, ACCESS_DENIED(관리자), SESSION_INVALID |
| GET `/api/v1/me/signup-status` | 02 | 접근 토큰 | SESSION_INVALID, ACCESS_DENIED(관리자 전용 계정) |
| POST `/api/v1/me/signup` | 03 | 접근 토큰, 이 세션의 10분 안 인증번호 확인과 비밀번호 설정. 본문 `name`·`birthDate`·`gender`·`termIds`(service·privacy 현행본)·`requestId` | INVALID_INPUT(이름·성별·만 14세), TERMS_CHANGED(409), REAUTH_REQUIRED, REQUEST_CONFLICT(409), STATE_CHANGED(번호 선점), ACCESS_DENIED, SESSION_INVALID |
| PUT `/api/v1/me/profile` | 04 | 가입 완료 회원. 본문 `name`·`birthDate`·`gender`·`requestId` 필수. 양끝 유니코드 공백을 제거하고 내부 공백은 보존한다. 본인 세 필드를 교체하고 `memberId`를 돌려준다. X8은 `update_profile`, C 생략, 같은 세 필드로 해시를 대조한다. 두 호출 모두 R은 8-4-4-4-12 형식 UUID 문자열만 받는다 | INVALID_INPUT(공백 이름·만 14세 미만 포함), REQUEST_CONFLICT, SIGNUP_INCOMPLETE, SESSION_INVALID, ACCESS_DENIED |
| GET `/api/v1/me/notifications` | 28 | 가입 완료 회원. `centerId` 생략 시 전역 승인·거절·해제만, 지정 시 active 센터 일반 내역 포함. 본인 30일 미만 전체를 createdAt 내림차순·notificationId 오름차순으로 반환. 읽음 상태 유지 | INVALID_INPUT, ACCESS_DENIED(비활성 포함), SIGNUP_INCOMPLETE, SESSION_INVALID |
| PUT `/api/v1/me/devices` | 32 | 접근 토큰, 가입 완료 회원. 본문 `token`·`platform`(ios·android)·`reset`·`requestId` | INVALID_INPUT, SIGNUP_INCOMPLETE, REQUEST_CONFLICT, SESSION_INVALID |
| DELETE `/api/v1/me` | 34 | 접근 토큰, 이 세션의 5분 안 비밀번호 확인. 본문 `requestId` | REAUTH_REQUIRED, SIGNUP_INCOMPLETE, SESSION_INVALID(이미 탈퇴) |

### 센터·신청 API (07 4장·7장, V4)

센터 업무 변경 호출은 본문 `requestId`(R)가 필수이고 같은 R·같은 입력의 재전송은 저장된 성공 참조만 준다. 직원 계정 발급의 임시값은 다시 반환하지 않는다. 조회·변경 모두 DB 함수(JdbcClient)로만 하며 JPA를 쓰지 않는다(05·06이 조회마다 권한과 결과를 한 문장으로 계산하고 표에는 소유자별 열 권한·RLS만 두도록 요구하므로). 관리자 경로는 대상 `admin_web` 접근 토큰만 받는다. [로그인·소속 확인](#admin-auth) 후 해당 최고 관리자와 [현재 업무 권한이 있는 코치](../docs/backend/07-api-specification.md#staff-business)에게 허용한다.

| 메서드·경로 | ID | 인증 | 주요 오류 코드 |
|---|---|---|---|
| GET `/api/v1/centers?query=` | 05 | 회원 접근 토큰, 가입 완료 | SIGNUP_INCOMPLETE, ACCESS_DENIED(관리자 전용), SESSION_INVALID |
| POST `/api/v1/centers/{centerId}/join-requests` | 06 | 회원. 본문 `termId`(center_share 현행본)·`requestId` | TERMS_CHANGED, STATE_CHANGED(등록 중·대기 중), ACCESS_DENIED(없는 센터), REQUEST_CONFLICT, INVALID_INPUT |
| POST `/api/v1/centers/{centerId}/join-requests/{joinRequestId}/cancel` | 07 | 회원. 본문 `requestId` | STATE_CHANGED(이미 결정), ACCESS_DENIED(본인 것 아님·없음), REQUEST_CONFLICT |
| DELETE `/api/v1/centers/{centerId}/join-requests/{joinRequestId}` | 08 | 회원. 본문 `requestId` | STATE_CHANGED(표시 중인 거절 아님), ACCESS_DENIED, REQUEST_CONFLICT |
| GET `/api/v1/me/centers` | 09 | 회원 | SIGNUP_INCOMPLETE, SESSION_INVALID |
| PUT `/api/v1/me/centers/order` | 10 | 회원. 본문 `centerIds`·`requestId` | STATE_CHANGED(현재 active 전체 순열 아님), INVALID_INPUT(중복), REQUEST_CONFLICT |
| GET `/api/v1/admin/centers/{centerId}/join-requests` | X3 | 관리자 접근 토큰, 그 센터의 신청 관리. 대기 건마다 requestedAt UTC 반환 | ACCESS_DENIED(다른 센터·회수), SESSION_INVALID |
| GET `…/join-requests/{joinRequestId}/link-candidates` | 35 | 신청 관리 | ACCESS_DENIED(대기 중 신청 아님) |
| POST `…/join-requests/{joinRequestId}/approve` | 36 | 신청 관리. 본문 `mode`·`review`·`centerMemberId`?·`previousSnapshotId`?·`confirmed`(true)·`requestId` | STATE_CHANGED(취소·결정 선착, 검토 이후 변화, 이미 등록), INVALID_INPUT(조합), ACCESS_DENIED, REQUEST_CONFLICT |
| POST `…/join-requests/{joinRequestId}/reject` | 37 | 신청 관리. 본문 `requestId` | STATE_CHANGED, ACCESS_DENIED, REQUEST_CONFLICT |
| GET `…/join-requests/{joinRequestId}/link` | X4 | 신청 관리 | ACCESS_DENIED(승인 이력 없음) |

### 수업·예약·수강권 API (07 5장·7장, V5)

규칙은 위 센터·신청 API와 같다. 22~25는 본문에 C가 없고 서버가 L·B의 센터를 찾는다(주체의 active 센터 밖이거나 다른 회원의 B면 ACCESS_DENIED로 존재를 숨긴다). 최종 업무 거절(409)은 결과를 남기지 않아 같은 R 재전송은 새 판정 시각으로 다시 판정한다. 관리자 경로는 위와 같이 `admin_web` 접근 토큰만 받는다.

| 메서드·경로 | ID | 인증 | 주요 오류 코드 |
|---|---|---|---|
| GET `/api/v1/centers/{centerId}/classes?day=` | 13 | 회원, 그 센터 active 등록 | INVALID_INPUT(day 누락), ACCESS_DENIED(미등록), SESSION_INVALID |
| GET `/api/v1/classes/{classId}` | 14 | 회원 | ACCESS_DENIED(다른 센터·미노출·없음) |
| GET `/api/v1/centers/{centerId}/my-bookings?fromDate=&untilDate=` | 16 | 회원 | INVALID_INPUT(from ≥ until) |
| GET `/api/v1/centers/{centerId}/passes` | 17 | 회원 | ACCESS_DENIED |
| GET `/api/v1/passes/{passId}/history` | 18 | 회원 | ACCESS_DENIED(다른 회원·회수·없음) |
| POST `/api/v1/bookings` | 22 | 회원. 본문 `classId`·`passId`·`requestId` | NOT_OPEN, BOOKING_CLOSED, CLASS_FULL, TIME_CONFLICT, PASS_*(6종), STATE_CHANGED(같은 회차 중복·폐강), ACCESS_DENIED, REQUEST_CONFLICT |
| POST `/api/v1/bookings/{bookingId}/cancel` | 23 | 회원. 본문 `requestId` | CANCEL_CLOSED, CANCEL_LIMIT_EXCEEDED, STATE_CHANGED(확정 아님), ACCESS_DENIED |
| POST `/api/v1/waitlist` | 24 | 회원. 본문 `classId`·`passId`·`requestId` | WAITLIST_CLOSED, STATE_CHANGED(만석 아님), 그 밖 22와 같음 |
| POST `/api/v1/waitlist/{bookingId}/cancel` | 25 | 회원. 본문 `requestId` | STATE_CHANGED(승격 선착·대기 아님), ACCESS_DENIED |
| GET `/api/v1/admin/centers/{centerId}/class-types` | Y6 | 수강권 조회·수강권 관리·수업 관리 중 하나 | ACCESS_DENIED |
| POST `/api/v1/admin/centers/{centerId}/members/query` | Y1 | 회원 조회. 본문 `name`·`phoneDigits`·`statuses`(모두 선택). 읽기 전용 | INVALID_INPUT(빈 조건·숫자 외 번호·질의 문자열), ACCESS_DENIED |
| GET `/api/v1/admin/centers/{centerId}/classes?fromDate=&untilDate=` 또는 `?classIds=` | Y2 | 일정 조회 | INVALID_INPUT(섞음·누락·93일 또는 100개 초과·중복), ACCESS_DENIED(볼 수 없는 수업이 하나라도 있음) |
| POST `/api/v1/admin/centers/{centerId}/class-types` | 40 | 수업 관리. 본문 `name`·`requestId` | INVALID_INPUT(공백), ACCESS_DENIED, REQUEST_CONFLICT |
| POST `/api/v1/admin/centers/{centerId}/classes` | 41 | 수업 관리. 본문 NewLesson(07 7장)·`requestId`. 시각은 오프셋 포함 ISO-8601 | INVALID_INPUT(제약·시각 상한), ACCESS_DENIED(다른 센터 K) |
| POST `/api/v1/admin/centers/{centerId}/passes` | 45 | 수강권 관리. 본문 Issue(07 7장)·`requestId` | INVALID_INPUT(종류별 전체·기간·종류 집합), ACCESS_DENIED(다른 센터 M·K, 비활성 M) |

가입 완료에는 02 terms 행이 있어야 한다. 로컬은 배포 계정으로 직접 넣는다([로컬 준비](../docs/backend/local-setup.md)의 "로컬 약관 행").

로컬에서 테스트 번호로 확인하는 예(Git Bash):

~~~bash
B=http://localhost:8080/api/v1/auth
curl -s -H 'Content-Type: application/json' -d '{"phone":"01000000001","purpose":"sign_in"}' $B/otp
curl -s -H 'Content-Type: application/json' -d '{"phone":"01000000001","code":"123456","purpose":"sign_in"}' $B/otp/verify
# 응답의 accessToken 으로 보호 경로를 부른다
curl -s -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer $AT" -d '{"password":"Passw0rd!x"}' $B/password
~~~

## 시험

[OpenAPI 계약 시험](../contracts/README.md)은 별도 명령이다. `contracts/`에서 `npm ci --ignore-scripts` 후 `npm test`를 실행한다. `contractTest` 전용으로 springdoc을 불러오고 MockMvc로 전체 108개 호출을 추출한다. 일반 `test`와 운영 앱에는 springdoc이나 Node 의존성이 없다. 명세를 갱신할 때는 같은 폴더에서 `npm run generate` 후 `npm test`를 실행한다.

~~~powershell
.\gradlew.bat test          # PowerShell
~~~

~~~bash
./gradlew test              # Git Bash
~~~

- Testcontainers가 개발용 Compose 컨테이너와 별개인 일회용 `postgres:17` 컨테이너를 띄우고(같은 initdb 스크립트·시간대), Flyway를 배포 계정으로 적용한 뒤 앱을 `gym_app`으로 띄운다. 개발용 DB가 꺼져 있어도 된다.
- `SkeletonIntegrationTest`: 헬스 UP(db 포함, 세부 값 없음), 나머지 경로 거절, Flyway V1~V40 적용·PG 17·시간대, 역할 속성·스키마 소유·함수 실행 권한·기본 권한 회수·구성원 SET/INHERIT FALSE, 시각 트리거, 잠금 키 규약, `lock_account`의 거래 한정 잠금(다른 연결이 같은 키를 못 잡고 커밋 뒤 풀림), NULL 거절(22004), `gym_app`의 잠금 함수 호출 거절(42501).
- `auth.StaffAccountIntegrationTest`는 격리 PostgreSQL 17에서 직원 계정 HTTP, U43 의존 조합, 처리 중 X8과 롤백, 중복과 경합, 자격·A 회수, 이력 열람 및 실행 권한을 확인한다.
- `auth.StaffBusinessIntegrationTest`는 코치별 DB 권한·HTTP 응답과 변경·X8, 51의 경고 변경·마감 조건, 요청 키·센터 잠금 대기 중 회수와 재부여, 이종 결과 참조 보호를 확인한다.
- `auth.PhoneStatusIntegrationTest`, `auth.PhoneStatusGlobalLimitIntegrationTest`는 01·02의 분리, 가입 전후와 탈퇴, 등록·미등록의 동일한 제한, 동시 요청·창 경계·OTP 독립성, HMAC 열과 권한, 24시간 정리를 확인한다.
- `auth.FirstFlowBoundaryIntegrationTest`는 번호별 24시간 한도가 풀리기 1ms 전의 11번째 조회와 정리를 같은 잠금에 순서대로 대기시켜 429와 Retry-After 1, 정리 후 재조회 성공을 확인한다. 28의 1일·31일 전 알림과 로그아웃 후 결과는 HTTP와 역할의 직접 SELECT로 대조하고 열·함수 권한도 확인한다.
- `auth.ProfileIntegrationTest`, `auth.NotificationListIntegrationTest`, `auth.AppVersionIntegrationTest`는 04·28·X1의 실제 HTTP, 유니코드 공백 정규화·R 형식·X8 경합과 잠금 초과·재시도, 승인 검토와 사본, 30일 경계·재승인·미읽음 유지, O4 빌드와 권한을 확인한다. `auth.FirstFlowUpgradeTest`는 별도 DB에 V14와 기존 회원을 준비하고 이관·validate·재실행을 확인한다.
- `auth.AuthFlowIntegrationTest`: 발송→확인→토큰, 오입력·시도 초과·180초 만료·60초 재요청·번호별 제한, 미가입 찾기 거절의 기록·제한 집계, 목적 혼용 거절, 비밀번호 규칙, 로그인 실패 응답 동일성, 로그인 5회 실패 잠금·15분 뒤 해제·성공 시 초기화·잠금 중 인증번호 로그인, 있는 번호·없는 번호의 잠금 응답 동일성, password-check 세션별 잠금, password-check 뒤 10분 안 비밀번호 변경(초과·재확인 없음은 REAUTH_REQUIRED, 변경 뒤 다른 세션 401), 갱신 회전·재사용 시 세션 폐기, 로그아웃 뒤 401, 찾기 완료 시 다른 세션 401·이 세션 유지, password-check 시각 기록, 번호 변경 발송 조건, Micrometer `gym.auth.*` 계수기 증가. 시계는 시험용 `MutableClock`으로 움직인다.
- `auth.AuthIpLimitIntegrationTest`, `auth.AuthGlobalLimitIntegrationTest`: 상한을 낮춘 별도 앱 문맥에서 HTTP로 IP별 발송 제한(같은 IP의 미가입 찾기 반복 → 429), IP별 로그인 실패 제한, 같은 IP·다른 번호 15개 동시 로그인(비교 ≤ IP 상한)·동시 발송(발송 ≤ IP 상한), 요청마다 시각을 0~50ms 흔든 시험 시계로 30개 동시 로그인·발송(각 2회), 전체 1분·전체 24시간·번호별 24시간 발송 제한. 시험마다 시험 시계를 먼 미래의 빈 구간으로 옮겨 다른 시험의 행과 섞이지 않게 한다.
- `auth.AuthConcurrencyIntegrationTest`: 실제 스레드 동시 요청(CountDownLatch, 각 3회 반복). 같은 번호 틀린 비밀번호 15개 동시 → 35 행(=비교 횟수) 정확히 5·나머지 LOGIN_LOCKED·뒤의 맞는 비밀번호 거절, 15개 묶음 12번째에 맞는 비밀번호 → 5칸 안이면 성공 1건(그 전 실패 4건 이하)·밖이면 성공 없음, 같은 세션 password-check 12개 동시 → 비교 5. 같은 세 시험을 요청마다 시각을 0~50ms 앞당기는 흔들린 시험 시계(`MutableClock.jitter`)로도 반복한다(성공이 끼면 성공 전 해제 4건 이하·성공 뒤 미해제 5건 이하).
- `auth.AuthDatabaseIntegrationTest`: `request_actor`의 거래 한정 값, `gym_app`의 인증 표 31~38 직접 접근 거절(42501)·표와 열 권한 없음·FORCE RLS·회원 인증 함수 속성(`auth_*` 진입 15개·내부 4개), 잠금 이름 공간 72001~72008·IP 해시 키, IP별·전체·일일 발송 제한, 미가입 찾기 거절 행과 제한 우선 순서, 확정 전에 남은 비밀번호 시도 예약의 실패 집계, 1ms씩 줄어드는·뒤섞인 판정 시각으로 차례로 부른 로그인 예약(번호별 5·IP별 20)·password-check 예약(세션별 5)·발송(IP별 4·번호별 1시간 3·번호별 24시간 2·60초 재요청 1)이 상한을 넘지 않음(함수 직접).
- `auth.AdminAuthIntegrationTest`는 최초 앱 관리자 생성·복구, 임시 비밀번호와 제한 세션, 쿠키 회전·무활동 만료, 로그인 잠금, 코치 비활성화, 앱 관리자 자격 회수 후 세션 폐기(401), 센터 권한 회수 후 빈 Y3와 관리자 X8 거절(403), 관리자 진입 함수 10개와 내부 함수의 실행 권한을 확인한다.
- `auth.AppAdminOtpIntegrationTest`는 앱 관리자의 등록·번호 확인·재사용·잠금·기기 교체·서버 초기화와 각 경합, 비밀값 미노출을 본다. `auth.TotpTest`는 RFC 6238의 SHA-1 시험 값과 대조한다. 일부러 내는 DB 오류는 `aFailureInTheMiddleOfConfirmationRollsEverythingBack`의 `otp event stop`(P0001) 하나다.
- `auth.AppAdminActorIntegrationTest`는 V21 처리자 기록을 공용 `call_command`로 확인한다. 센터 분리, 7개 처리자 참조, 중복·회수·재부여·잠금 경합, 회원·시스템 처리를 본다. `auth.AppAdminCenterBusinessIntegrationTest`는 V22의 업무 18개와 X8을 실제 HTTP로 부르고 조회 비교, 사유·전후 값과 비노출, 센터 격리, 권한 거절, 동시 요청을 확인한다. `auth.AppAdminStaffIntegrationTest`는 V23의 직원 관리 8개와 X8, AM11-head 사유, ST-history의 세 시점, 센터 격리와 권한 거절, 회수·로그아웃·같은 키·버전 경합, DB 권한을 확인한다. `auth.FirstFlowUpgradeTest`는 V20 업무·계정 이력, V21 이력·결과, V22의 사유 없는 최고 관리자 초기화 보존, V23 자료의 모든 행이 V24 뒤에도, V24 자료의 모든 행이 V25 뒤에도 같은지와 Flyway 검증·재실행을 확인한다. `auth.PlatformCenterIntegrationTest`는 V24의 상세·생성·수정과 X8, 입력 경계, 권한 거절, 같은 키·회수·로그아웃·발급 경합, 재부여, 발급 전후의 회원 검색과 신청, 생성부터 예약까지의 흐름, DB 권한을 확인한다. `auth.CenterSuspensionIntegrationTest`는 V25의 정지·복구와 X8, 정지 중 회원·직원·앱 관리자의 호출별 결과, 여덟 경로의 승격 0건, 복구의 마감·자격·순서·롤백, 정기 작업, DB 권한을 확인한다. `auth.CenterSuspensionConcurrencyIntegrationTest`는 정지·복구와 다른 업무의 경합을 양쪽 순서로 재현한다. 환경 변수 `GYM_RESUME_CLASSES=20,100,300`을 주면 그 수업 수로 복구 시간을 잰다(수업마다 대기 10건, 기본 20).
- `auth.MemberFlowIntegrationTest`(V3, HTTP): 가입 흐름(A1 sign_in → A2 → A4 → 03 → 02), 같은 R·새 R·다른 입력(REQUEST_CONFLICT), 비밀번호 없음·인증번호 10분 초과·비밀번호 로그인 세션의 REAUTH_REQUIRED, 이름·성별·날짜·R 누락·추가 필드 거절, 약관 누락·옛 버전·다른 종류·없는 id의 TERMS_CHANGED, 만 14세 전날 거절·당일 허용, 거절 뒤 회원·결과 0건, 두 기기 동시 가입 10건 → 회원 1·동의 2, 미완료 계정의 찾기 발송 거절(제한에 셈)·완료 뒤 발송, 번호 변경(성공·새 번호 로그인·옛 번호 실패·10분 초과 REAUTH·그사이 점유된 번호 거절·동시 변경 1건만 성공), 탈퇴(5분 안 성공·모든 세션·갱신 401·01·31·23·25 삭제·03 유지·같은 번호 재가입 새 U·N, 가입 세션·5분 초과 REAUTH, 미완료 SIGNUP_INCOMPLETE), 기기 등록(유지·reset·교체·다른 세션·다른 회원 인계·재전송·충돌·입력 오류·미완료), E1 기기 정리(V 생략 STATE_CHANGED·자기 기기만·인계된 V 보존·미완료 세션), 재사용 감지·A4의 세션 삭제에 따른 기기 연쇄 삭제.
- `auth.MemberDatabaseIntegrationTest`(V3): `gym_app`의 01·02·03·23·25 직접 접근과 내부 함수(change_phone·remove_device·actor_session·도우미·core.check_terms) 거절(42501), 표 소유·FORCE RLS, 새 소유자 속성·private CREATE 회수, 진입 함수 definer·빈 search_path·EXECUTE 범위, PUBLIC EXECUTE 0, 23 FK 연쇄, 72007, 번호 변경 함수의 비밀번호 재판정, 미완료 계정 찾기의 제한 우선 순서, V2 이월 보완 (a) 로그인·password-check 성공 시 1분 넘게 이른 pending 해제(1분 안은 유지).
- `auth.CenterFlowIntegrationTest`(V4, HTTP): 검색 → 신청 → X3 → 35 → 승인 → X4 → 09·알림, 같은 R 재전송·다른 입력, 검토값 불일치·조합 오류, 거절 → 카드 표시·새 신청이 카드 종료·카드 삭제, 취소 뒤 늦은 승인·거절 STATE_CHANGED와 비워진 결과 참조, 표시 순서(순열·누락·중복·새 승인 맨 뒤), 다른 회원·다른 센터 관리자·토큰 대상·회수된 권한·세션 삭제의 거절(IDOR), 탈퇴의 08·09·06 정리와 같은 번호 재가입의 restore 승인, O2·O3 입력 검사와 재호출.
- `auth.CenterConcurrencyIntegrationTest`(V4): 실제 스레드로 같은 회원·센터 신청 8개(1건), 같은 R 8개(같은 J), 승인×취소(6회), 최고 관리자 한 명의 네 세션에서 동시 승인·거절(1건·알림 1건), 다섯 센터 동시 승인(순서 1~5), 표시 순서×승인(순서 중복 없음), 탈퇴×승인(활성 연결 0).
- `auth.CenterDatabaseIntegrationTest`(V4): 새 표 소유·FORCE RLS·`gym_app`과 PUBLIC 권한 0, 정책 대상, 새 역할 속성·CREATE 회수, `gym_app` EXECUTE는 진입점 7개뿐, 정의자의 빈 search_path, 내부 함수(run_command·accept_command·check_actor·O2·O3) 직접 호출 거절, 인계 값 없는 run_command 거절, 알 수 없는 동작·인자 형태 GA002.
- `auth.BookingFlowIntegrationTest`(V5, HTTP): 40·41(11 설정에서 네 시각·대기 기본값)·45(발급 원장·pass_issued·0회 발급 소진), 관리자 입력 오류·다른 센터 K·M, 13·14 카드와 선택지 → 22 → 원장·사건·booked → 같은 R 재전송·다른 P → 14·16 → 23(복구·한도 사용·booking_cancelled) → 18·17 → 재예약 새 B·CANCEL_LIMIT_EXCEEDED, 기간권의 cancel_use, 업무 거절 코드(NOT_OPEN·BOOKING_CLOSED·CANCEL_CLOSED 정각, TIME_CONFLICT·맞닿음 허용, PASS_* 네 종류)와 효과 0, 거절 뒤 같은 R 재판정, 대기 순번·WAITLIST_CLOSED·25·탈락(ineligible)과 승격(automatic), 마감 대기의 deadline 정리, 미노출 회차.
- `auth.BookingConcurrencyIntegrationTest`(V5): 실제 스레드로 05 10장 N1(정원 1에 20명, 흔들린 시계로 정원 3에 10명), N2, N3, N4, N5(a)(b)(c)(d), N5-o(c), N5-b(a), N6, N8(a)(b), N9, N10. N5(d)는 마감 정리 작업(V12의 `gym_app` → `private.call_system_command`)과 T 뒤 진입한 다른 회원의 22가 각각 먼저 센터를 잡는 두 순서를, N8(b)는 요청 키(72002)와 센터 잠금을 시작 시각 기준 1.5초·3초에 놓도록 차례로 붙잡는 순서를 시험 연결의 잠금으로 결정적으로 재현한다. 매 시험 뒤 N0 불변식(26 0건, 정원, 잔여 = 원장 합, 확정마다 차감 1, 회원 취소 복구 1, 알림 수).
- `auth.BookingDatabaseIntegrationTest`(V5): `gym_app`의 12~19 직접 접근과 core·내부 함수 거절(42501), 새 역할 속성·FORCE RLS·`gym_app` EXECUTE는 조회 5개뿐·SET 해제, 다른 센터·다른 회원의 L·P·B와 없는 대상의 ACCESS_DENIED(IDOR), 타인 예약 비노출.
- `auth.WithdrawalBookingIntegrationTest`(V6): 탈퇴 정리(두 센터 모두, 마감 전 확정 취소·한도 0이어도 복구·대기 expired/withdrawal, 마감 뒤 확정 유지·마감 대기 deadline, 다른 회원 승격·다른 회원 예약 불변), 승격 연쇄(18시 차감·19시 ineligible·다음 승격), restore 뒤 옛 예약·대기 미부활과 탈퇴 회원 대기의 승격 제외, 해제 정리(공용 함수 직접 호출, 한 센터 범위·두 번째 호출 빈 결과·본인 알림 0·reconnect 뒤 미부활), 정리 함수 소유·EXECUTE 범위, V7 문맥 행 검사(같은 거래의 다른 26 행은 42501, 다른 거래가 남긴 커밋된 26 행이 있어도 탈퇴 정상 처리), 실제 스레드 N15(탈퇴×본인 예약 4회, 센터 행을 붙잡아 예약 선착을 결정적으로 재현한 1회)·탈퇴×다른 회원 취소(4회).
- `auth.DisconnectIntegrationTest`(V8, HTTP): 11 미리보기의 cancel·endWait·keep 나눔(지난 수업·마감 대기 제외, 횟수권만 refundUses)과 무효과, 12·38의 정리(마감 전 확정 취소·한도 0이어도 복구·대기 expired/disconnect, 마감 뒤 확정 유지·마감 대기 deadline, 다른 회원 승격·다른 회원과 다른 센터 불변)·09 사본·08 disconnected, 38만 요약 한 건(제목·본문의 취소·복구·끝난 대기·유지 순서, 건별 알림 0), 같은 R 재전송(38 같은 M·효과 0, 12 성공 뒤 ACCESS_DENIED)·다른 입력 REQUEST_CONFLICT, 거절(미등록·다른 센터·관리자 토큰·회원 토큰·회수된 권한·다른 센터 M(IDOR)·탈퇴 M STATE_CHANGED), reconnect 뒤 미부활·사본 번호 2, 함수 소유·EXECUTE 범위, 실제 스레드 N16(해제×본인 예약 4회, 예약 선착 결정 재현 1회)·38×다른 회원 취소·12×38·같은 R 동시 재전송(각 4회).
- `auth.CalendarRosterResultIntegrationTest`(V9, HTTP): 15 달력의 한국 자정·월 경계, 표시 순서(present·absent·confirmed·waiting)와 네 가지일 때 waiting 제외, 취소 제외, 취소 마감 지난 대기 제외, 빈 결과, 범위 거절(from ≥ until·누락·형식)과 권한(미등록·다른 센터·관리자 토큰), X6 명단(확정 B 순·유효 대기 waitNo 문자열 순·이름 이외 개인정보와 P 제외·빈 명단·다른 센터 L·다른 센터 관리자·회원 토큰·회수된 권한), X5 회원 상세(active 현재 프로필·번호, 회수 포함 권 P 순·허용 K·홀딩·이력 역순·예약 시작 순, 12 해제 뒤 disconnected·해제 사본, 탈퇴 뒤 withdrawn·탈퇴 사본, IDOR·권한 거절), X8(22·23 DONE·다른 P REQUEST_CONFLICT·최종 거절 UNKNOWN·타인 키 UNKNOWN·해제 뒤 ACCESS_DENIED, 12 성공 뒤 등록 없이 DONE {}·결과 없음+등록 없음 ACCESS_DENIED·38 뒤, 06·07·10·32(검증한 S 해시)·03·34 거절, 관리자 40·41(+09:00 ↔ Z)·45(K 순서 무관)·회수 ACCESS_DENIED·재부여 새 A UNKNOWN·토큰 대상과 동작 불일치), 실제 스레드 N7(센터 잠금 대기 중 X8 UNKNOWN → DONE, 22와 X8 동시 출발 시 DONE 또는 UNKNOWN만, 기본 3회), 함수 소유·EXECUTE·SET·CREATE 회수.
- `auth.HoldIntegrationTest`(V10, HTTP): 19 성공(h일 연장·한도·hold 원장 전후 종료일)·20 시작 전 전액 복구·21 진행 중 남은 일수만 복구, 다시 취소·종료 STATE_CHANGED, 당일 조기 종료 뒤 같은 날 19 HOLD_CONFLICT, 기간·형식 INVALID_INPUT, HOLD_LIMIT_EXCEEDED, 9999-12-31 상한과 다섯 자리 연도, 그 권의 확정·대기(오늘 시작한 수업 포함)와의 HOLD_CONFLICT·다른 권 무관, 20의 새 종료일 밖 예약 HOLD_CONFLICT와 효과 0, 권한(다른 회원 P·H, 없는 대상, 관리자 토큰, 해제 회원 ACCESS_DENIED, 회수권 PASS_REVOKED), 같은 R 재전송·REQUEST_CONFLICT·X8(DONE {holdId}, 다른 입력, 다른 회원·없는 대상 ACCESS_DENIED, C 전송 INVALID_INPUT, UNKNOWN, 해제 뒤 ACCESS_DENIED).
- `auth.AdminPassIntegrationTest`(V10, HTTP): 46 회수(시작 전 확정 revoke 취소·원래 P 복구·대기 expired, 다른 회원 승격, 진행 중 홀딩 system 조기 종료, revoke 원장, pass_changed 한 건과 본문 요약, 재전송·STATE_CHANGED, 회수권의 19·47·48·50 PASS_REVOKED(사용자 결정 2026-12-21)), 지난 상세의 회수권 usedPassName과 다른 회원 비노출·11 refundUses, 47 연장(홀딩 유지)·단축(예정 홀딩 system 취소·shorten 정리)·INVALID_INPUT·9999-12-31, 48 증감·사유·소진 재판정·INVALID_INPUT·재전송·X8, 49 전액 복구·hold_cancel 정리·STATE_CHANGED·다른 센터 ACCESS_DENIED, 권한(회원 토큰·다른 센터·없는 P·회수된 A), V10 함수 소유·EXECUTE·`gym_past_pass` 속성과 열 범위·SET·CREATE 회수.
- `auth.AdminProxyIntegrationTest`(V10, HTTP): 50 만석 무시 confirmed/admin·admin 차감·18 create(A)·booked, 중복 STATE_CHANGED·TIME_CONFLICT·PASS_TYPE_MISMATCH·PASS_ON_HOLD·다른 센터·다른 회원 P·해제 M ACCESS_DENIED·X8, 대기 → 같은 B 확정과 P 교체(promote admin, booked 한 건, promoted 없음), 지난 수업의 당시 기간 판정과 PASS_EXPIRED, 51 마감 뒤 한도 사용 없는 복구·승격·대기 STATE_CHANGED·해제 회원의 남은 확정 취소(알림 없음)·수업 종료 뒤 사유 필수, 52 대기 취소·wait_ended, 권한, V9 경미 지적 7(X8 23·25의 다른 회원 B·없는 B ACCESS_DENIED, 본인 DONE)·9(15·16의 +10000-01-01 INVALID_INPUT, 9999-12-31 허용).
- `auth.HoldPassConcurrencyIntegrationTest`(V10): 실제 스레드로 19×22(같은 권, 한쪽만 성공), 46×22(유효 예약 0·복구), 같은 M·L의 50 두 건(한 건), 49×21(원장 한 건), 같은 권의 19 두 건(한 건). 각 기본 5회, 매 시험 뒤 원장 합·예약당 원장 1·회원 확정 ≤ 정원·회수권 미래 예약 0·홀딩 구간 예약 0·26 0건.
- `auth.CalendarRosterResultIntegrationTest`는 22·24 X8의 미노출·없는 회차 응답 일치와 과거 성공을, `auth.MemberPassPeriodIntegrationTest`는 시작 전·종료일·0회 표시와 예약·승격 경계를 HTTP로 확인한다.
- `auth.ScheduledCenterIntegrationTest`·`auth.ScheduledCleanupIntegrationTest`는 실제 권한, 마감·예고·보관·미완료 경계, 잠금과 재실행을 검사한다. `auth.SpringScheduledIntegrationTest`는 실제 Spring cron과 두 JDBC 잠금 제공자의 경합을 확인한다.
- `auth.MyProfilePhoneChangeIntegrationTest`(V26): X2의 본인 값과 키, 04·A6 직후 값, 가입 미완료·탈퇴·만료·로그아웃·관리자, 센터 없음·정지, 함수 권한. A6 결과별 인증번호 소진·시도·번호, 점유와 오입력의 응답 비교, 두 계정·가입·같은 요청의 동시 경합, 응답을 읽지 않고 끊은 요청의 X2 확인, 로그의 번호 부재.
- `auth.ActivityHistoryIntegrationTest`(V27): 24개 동작을 HTTP로 만들고 재전송·X8 뒤에도 한 번씩 나오는지, 최고 관리자·앱 관리자·추가 권한이 다른 이력 코치별 행 전체, 한 건의 사유·전후 값, 조회 조건과 한국 날짜 경계, 회원 이름과 표시 규칙, 거절·자격 회수·정지 센터, 두 역할의 열 권한과 행 정책, 93일 1만 건의 표 읽기 횟수.
- `auth.CenterBasicReadsIntegrationTest`(V28·V40): 수업 종류·회원 검색·수업 일정의 응답 행 전체를 최고 관리자·앱 관리자·권한이 다른 코치별로 비교한다. 번호의 일부, 이름의 특수 문자, 연결 종료·탈퇴 회원, 검색 값 비노출, 한국 날짜 경계와 93일·100개 상한, 정원 초과와 취소 마감 전후의 인원, 섞인 수업 ID의 전체 거절, 자격 회수와 정지 센터, 두 역할의 열 권한과 행 정책, 회원 2,000명·수업 500개의 표 읽기 횟수.
- `auth.AttendanceDashboardIntegrationTest`(V29): 시작 1초 전과 정각, 첫 입력·양방향 정정·같은 값, 취소·대기·폐강·다른 센터·없는 예약, 출석 외 자료의 전후 비교, 앱 관리자의 대조값과 사유 조건, X8과 Y9의 열람자별 키, 같은 키 재전송, 동시 정정, 대리 취소와의 경합, 정지와 자격 회수, Y8과 X6·Y2의 대조와 한국 자정 경계, 승인 대기 건수, 역할의 열 권한과 행 정책, 하루 수업 50개·확정 1,000건의 표 읽기 횟수.
- `auth.RosterScaleIntegrationTest`(V30): 예약을 2천 건에서 1만 2천 건으로 늘려 X5·X6 한 번이 읽은 예약 행과 권한 판정 횟수를 최고 관리자·앱 관리자·코치별로 확인한다. 시간은 재지 않는다. 방금 예약한 회원, 20명 명단, 예약 300건인 회원, 예약마다 붙는 대조값, 권한별로 명단 소유자에게 열리는 행을 본다. 넣은 대량 자료는 끝에 지운다.
- `auth.ClassChangeIntegrationTest`(V31): 42의 항목별 수정과 예약자 유무별 허용·거절, 시각 규칙, 43의 승격·감소·정원 초과, 44의 회원별 횟수·원장·예약·사건·알림 전체 비교, 알림의 정확한 문장, 글자 수 경계와 기존 긴 값, 재전송·X8, 앱 관리자의 인원 대조와 사유, 정지 센터와 권한, 중간 실패의 전체 롤백(P0001 네 건은 이 시험이 일부러 낸다), 역할과 정책.
- `auth.ClassChangeConcurrencyIntegrationTest`(V31): 폐강·정원 변경·수정과 예약·취소·대리 예약·출석·수강권 회수·연결 해제·탈퇴를 두 순서로 겹친 조합, 같은 키와 같은 수업의 동시 폐강, 순서를 정하지 않은 혼합 10회(약 7초), 확정 100명·대기 50명의 폐강과 승격 50명이 읽은 행 수. 넣은 대량 자료는 끝에 지운다.
- `auth.ProxyHoldIntegrationTest`(V32): 같은 자료로 회원 신청(19)과 대신 신청(Y10)을 나란히 부른 결과·거절 이유, 한국 자정 경계, 신청 뒤 20·21·46·47·49, 재전송·X8, 단계별 실패의 되돌림(일부러 내는 오류는 P0001), 자격·정지·연결 끝난 회원, 이력과 처리자 비노출, 알림 문장, 41·42 입력 검사와 이전 요청의 결과, DB 권한.
- `auth.ProxyHoldConcurrencyIntegrationTest`(V32): 대신 신청과 회원 신청·예약·대기·대리 예약·취소·회수·종료일 변경·연결 해제·탈퇴·정지를 두 순서로 겹친 조합, 같은 키의 동시 신청, 순서를 정하지 않은 혼합 12회.
- `auth.Stage8FinishIntegrationTest`(V39): 알림 종류별 확정 문장과 긴 이름·조사·기간권·정리 건수, 요청의 문장 시간 제한과 되돌림, NUL 입력의 거절을 본다.
- `auth.NoticeIntegrationTest`(V33): 고정·일반이 섞인 목록의 순서와 같은 시각, 글자 상한·이모지·줄바꿈·HTML 모양 글, 잘못된 입력, 등록 중 회원마다 한 건인 알림, 회원의 접근과 정지·복구, 관리자 권한 조합과 처리자 비노출, 재전송·X8, 중간 실패의 되돌림(일부러 내는 오류는 P0001), Y9 표시, DB 권한과 행 정책.
- `auth.NotificationReadIntegrationTest`(V33): 29·30의 범위와 처음 읽은 시각, 28·09와의 일치, 재전송·X8, 정지한 센터, 정기 정리와 탈퇴.
- `auth.NoticeConcurrencyIntegrationTest`(V33): 게시와 승인·연결 끊기·해제·탈퇴·정지를 두 순서로 겹친 조합, 같은 키의 동시 게시, 모두 읽는 동안 온 알림, 순서를 정하지 않은 혼합 8회.
- `auth.NoticeScaleIntegrationTest`(V33): 회원 2,000명 게시, 공지 1,000건 목록, 알림 5,000건의 30과 09에서 읽은 행 수와 시간. V38부터 공지 1만 건 목록을 지운 공지 조건이 없던 본문과 견준다. 자기 자료는 끝나면 지운다.
- `auth.AnnouncementEditIntegrationTest`(V38): 세 값 수정과 목록 순서, 잘못된 입력, 재전송·X8, 삭제 뒤의 목록·상세·알림·읽음, 지워진 공지를 알려 주는 범위, 권한과 정지, 대기 중이거나 보낸 푸시, 이력과 활동 기록, DB 권한과 정책.
- `auth.AnnouncementEditConcurrencyIntegrationTest`(V38): 수정·삭제를 두 순서로 겹친 조합, 정지·권한 회수와의 순서, 게시 직후 발송과 삭제, 순서를 정하지 않은 혼합 8회.
- `auth.CenterSettingsIntegrationTest`(V34): Y7·39의 범위 경계와 잘못된 입력, 39 앞뒤에 개설한 수업의 예약·대기·취소 비교, 코치·다른 센터·정지·회수된 자격, 처리자 비노출, 재전송·X8, 실패의 되돌림(일부러 내는 오류는 P0001과 설정 행을 지운 센터의 500), DB 권한과 행 정책.
- `auth.ClassTemplateIntegrationTest`(V34): 목록 순서, 상한·이모지·빈 강사, 잘못된 입력, 지운·다른 센터·없는 대상, 템플릿으로 개설한 수업의 불변, 권한과 정지, 재전송·X8, 되돌림(일부러 내는 오류는 P0001), Y9 표시.
- `auth.SettingsTemplateConcurrencyIntegrationTest`(V34): 39와 41, 같은 템플릿의 수정·삭제, 정지와 네 변경을 두 순서로 겹친 조합, 같은 키의 동시 요청, 순서를 정하지 않은 혼합 8회.
- `auth.CommandResultPermissionIntegrationTest`(V34): 허용되는 코치 권한 조합 441개마다 코치에게 열린 17개 동작의 X8이 권한대로 DONE 또는 거절인지 HTTP로 확인한다(약 20초).
- `auth.MemberCarryoverIntegrationTest`(V3 이월): 04 매핑(회수 포함) 계정의 02·03 ACCESS_DENIED, A6 OTP_EXPIRED·OTP_ATTEMPTS_EXCEEDED, 가입×번호 변경 경합(T03) 뒤 31·01 번호 일치, 탈퇴×기기 등록 경합의 SESSION_INVALID, 기기 등록×갱신 토큰 재사용·로그아웃 경합의 교착 없음.
- `seed.LocalSeedTest`: [시험 자료 도구](#seed-local)의 로그인·조회·예약, 두 번 실행, 사용자 자료 보존, 다른 프로필과 원격 DB의 거절.
- `auth.RequestBodyLimitIntegrationTest`: 요청 본문 1MB 상한. 길이를 알린 요청과 알리지 않은 요청을 다 받기 전에 거절한다.
- `auth.SmsProfileTest`, `auth.AuthRulesTest`: 운영 프로필의 가짜 발송기 비활성, 비밀번호·번호·최근 인증 규칙.
- **경합 시험 반복 횟수**: `BookingConcurrencyIntegrationTest`의 N2(기본 3회)·N3(5회)·N4(6회)·N9(4회)와 `WithdrawalBookingIntegrationTest`의 N15·탈퇴×다른 회원 취소(각 4회), `DisconnectIntegrationTest`의 경합 네 시험(각 4회), `CalendarRosterResultIntegrationTest`의 N7(3회), `HoldPassConcurrencyIntegrationTest`의 다섯 시험(각 5회)은 Gradle 속성 `concurrencyRounds`(시스템 속성 `gym.test.concurrencyRounds`, 1~5000)를 주면 모두 그 횟수로 반복한다. 없으면 위 기본값이다. 05 10장의 "30회 이상 반복"은 예를 들어 `./gradlew test --rerun -PconcurrencyRounds=30 --tests "com.gymapp.auth.BookingConcurrencyIntegrationTest" --tests "com.gymapp.auth.WithdrawalBookingIntegrationTest" --tests "com.gymapp.auth.DisconnectIntegrationTest" --tests "com.gymapp.auth.CalendarRosterResultIntegrationTest" --tests "com.gymapp.auth.HoldPassConcurrencyIntegrationTest"`(PowerShell은 `.\gradlew.bat`, 같은 인자)로 돌린다. N1의 동시 인원(20명)은 반복 횟수가 아니라 바꾸지 않는다.
- 결과 보고서: `build/reports/tests/test/index.html`.

## 정리

~~~bash
# 앱: bootRun 창에서 Ctrl+C
docker compose stop          # DB 컨테이너만 멈춤(데이터 유지)
docker compose down          # 컨테이너·네트워크 삭제(볼륨 gym-db-data 는 유지)
docker compose down -v       # 볼륨까지 삭제: 로컬 데이터가 모두 지워진다. 폐기해도 되는 데이터일 때만
~~~

- `docker/initdb`의 스크립트는 **빈 볼륨의 첫 기동에서만** 실행된다. 역할 암호를 바꿨거나 기준선을 처음부터 다시 적용하려면 `down -v` 뒤 다시 `up -d`한다.
- 이미 적용한 V 파일은 고치지 않고 새 V 파일을 더한다(local-setup 작성 규칙). 골격 단계처럼 폐기 가능한 로컬 DB만 `down -v`로 초기화한다.

## 버전과 호환 확인 (결정 D13, 2026-12-20)

| 구성 요소 | 선택 | 확인 근거 |
|---|---|---|
| Spring Boot | 4.2.1 | Maven Central `spring-boot` 최신 release 4.2.1(2026-12-17 게시). start.spring.io 기본 버전도 4.2.1 |
| Gradle | 9.9.4 | services.gradle.org `versions/current` = 9.9.4. Wrapper jar SHA-256이 공식 값과 같고, 배포본 SHA-256을 `gradle-wrapper.properties`에 고정 |
| JDK | 21 (Temurin 21.0.12.1) | 결정 D13 |
| Flyway | 12.11.0 (Boot 관리 버전) | Boot 4.2.1 BOM `flyway.version`. Maven Central 최신은 13.15.0이지만 Boot 자동 설정과 맞춘 BOM 값을 쓴다. 실측으로 PostgreSQL 17.12에 경고 없이 V1·V2·V3 적용 |
| Spring Security JOSE | 7.2.1 (Nimbus JOSE+JWT 10.9.1) | Boot BOM. 접근 토큰 HS256 서명·검증에 쓴다(인증 단계 추가) |
| PostgreSQL JDBC | 42.7.15 | Boot BOM 값이 Maven Central 최신과 같음 |
| Hibernate | 7.4.18.Final | Boot BOM |
| Testcontainers | 2.0.5 | Boot BOM 값이 Maven Central 최신과 같음. Docker Engine 29.9.2에서 동작 확인 |
| PostgreSQL 이미지 | `postgres:17` (실측 17.12) | 01 6장. 부 버전은 공급자(D6)와 함께 맞춘다 |
| ZXing core | 3.5.4 | Apache-2.0, 딸린 의존성 없음. 인증 앱 등록 QR을 서버가 외부 서비스 없이 그리는 데 쓴다. JDK에 QR 기능이 없다 |
| springdoc-openapi | 3.3.0 | [공식 호환표](https://springdoc.org/#what-is-the-compatibility-matrix-of-springdoc-openapi-with-spring-boot)의 Boot 4.2.x 범위. 2026-12-22 Boot 4.2.1에서 계약 시험 전용 webmvc-api로 OpenAPI 3.1 추출 확인 |
