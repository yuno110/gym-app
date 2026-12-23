# 06. RLS와 접근 권한 상세 설계

회원 앱 P0를 먼저 연다. 관리자 웹 전에도 같은 권한의 시험 계정과 운영 함수로 승인·발급·출석을 재현한다. [01 기술 스택 6·8·9장](../foundation/01-tech-stack.md), [02 요구사항 3~7장](../foundation/02-requirements.md), [03 권한과 대표 호출](03-database-design.md), [04 테이블 번호·제약](04-table-specification.md), [05 함수와 거래](05-database-functions.md#contract)를 함께 적용한다. 이 문서는 정책 설계와 시험 계획이다. 역할명과 권한 분할은 구현 후보다. 2026-12-20 Spring Boot 전환([결정 기록](spring-migration-decision.md))으로 Supabase Auth에 맞춘 미러·래퍼·번호 동기화 트리거와 그 역할은 폐기했다. 8-9 첫 마이그레이션(2026-12-17)에서 확정한 역할·잠금 함수·실측은 그대로 쓰는 부분만 남기고 출처로 적었다([8-9 실행 기록](evidence/2026-12-17-first-migration.md)). 관리형 PostgreSQL 공급자가 정해지면(결정 D6) 공급자 기준으로 다시 확인한다.

구현할 때는 [주체](#actor) → [객체 권한](#rows) → [호출 경로](#calls) → [권한이 바뀌는 시점](#change) 순으로 대조한다. [검증표](#tests)는 각 기능 시험에 추가할 접근 경계다.

<a id="actor"></a>

## 1. 요청마다 누구인지 결정한다

회원 앱은 Spring이 발급한 접근 토큰(15분)과 갱신 토큰(30일 회전)을 쓴다(결정 D9). 관리자도 [전용 로그인과 회전 쿠키](07-api-specification.md#admin-auth)를 사용한다. 일반 세션은 무활동을 추가로 검사하고 임시 로그인은 10분 제한 세션만 발급한다. DB에는 앱이 직접 접속하지 않는다. Spring Security가 접근 토큰의 서명·발급자·대상(audience: 회원 앱 / 관리자 웹)·만료를 확인하고, 토큰의 sub가 U, sid가 S다. 누락·잘못된 형식·다른 대상의 토큰은 보호 경로에서 제외한다. Spring은 거래를 열 때 검증한 U·S를 거래 한정 설정값으로 넘기고 DB 함수가 그 값을 읽는다(결정 D3). 본문의 계정·역할·시각, 오래된 토큰 안의 센터 목록은 근거로 쓰지 않는다.

| 기호 | DB에서 확인할 조건 | 범위 |
|---|---|---|
| 공개 | 세션 불필요 | 버전 네 열, 정규화한 번호의 가입 여부 |
| 인증 | 31 계정 id=U, 32 세션의 id=S와 account_id=U 동시 일치 | 관리자 전용을 제외한 본인 가입 상태, 미완료자의 조건부 가입 |
| 회원 N | 인증과 01.auth_user_id=U | 본인 계정·신청·설정·예외 알림, 센터 검색 |
| 등록 M(C) | 회원 N과 08.id=M, center_id=C, member_id=N, status=active | 해당 센터 노출 자료와 이 M의 권·예약 |
| 앱 관리자 | 일반 S, 37의 U와 미회수 자격 | 본인 확인·전체 센터 목록·최고 관리자 및 앱 관리자 계정 조회·최고 관리자 발급과 초기화 및 해당 X8. [V22](#v22-app)부터 선택한 C의 센터 업무 18개와 그 X8. [V23](#v23-app)부터 선택한 C의 직원 관리 8개와 그 X8. [V24](#v24-app)부터 센터 상세·생성·기본 정보 수정과 그 X8 |
| 센터 코치 | 일반 S, 38의 활성 코치, 해당 C의 본인 미회수 04 | [업무별 권한표](07-api-specification.md#staff-business)에 따른 요청과 응답만 허용한다. V21까지 `history_read`는 계정 변경 시각·처리자 아이디·행위만 제공한다. [U52 적용 후](#app-admin)에는 앱 관리자 아이디를 뺀다 |
| 관리자 A(C) | 일반 S, 38의 활성 최고 관리자와 04.id=A, auth_user_id=U, center_id=C, revoked_at IS NULL | 해당 센터의 명시된 관리자 호출만 |
| 운영·작업 | Spring 안의 각 작업과 허용 함수, 운영 CLI | 배포·운영, 예약 작업, 발송, 정리, 약관 W·DB 대조(terms 읽기 전용)를 분리 |

- 회원 업무는 private.check_actor, 센터 업무는 private.center_actor(직원 business_actor·앱 관리자 app_business_actor), 직원 계정은 private.staff_actor와 staff_read·staff_request가 요구 역할마다 위 관계를 32·31에서 직접 확인한다. 로그아웃·갱신 토큰 재사용 감지·탈퇴는 32 행을 지우므로 그 즉시 S의 모든 요청이 거절된다. S가 없는 작업은 별도 시스템 동작으로만 실행한다. 제한·정지 도입 시 유효 조건에 추가한다. 검사 장애·모호한 매핑·NULL은 허용으로 해석하지 않는다.
- 01이 없고 31.kind=admin이거나 04 매핑이 있으면 관리자 전용이다. 가입·회원 비밀번호 찾기를 차단한다. 관리자 계정이라는 사실만으로 A를 주지 않는다. V20에서는 앱 관리자가 센터 최고 관리자에게, 최고 관리자가 같은 센터 코치에게 발급한다. 최초 앱 관리자는 운영 CLI로만 만든다. 예외적으로 두 자격이 함께 있는 데이터를 만나면 방어적으로 호출 종류마다 따로 검사한다. 대리 대상 M으로 로그인 주체를 바꾸지 않는다.
- 가입 미완료자의 보호된 호출은 signup_status와 complete_signup뿐이다. 32의 최근 인증번호 확인(10분 이내, [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)), 31의 확인된 국내 번호와 비밀번호 설정, 관리자 계정·매핑 부재, 만 14세 이상과 현행 service·privacy 두 버전을 확인한다. 가입 경쟁에서 완료된 본인 N만 재사용하고 덮어쓰지 않는다. 공개 약관 웹 문서는 버전과 id를 싣고 DB 원문 조회를 열지 않는다. 이 문서를 내보내는 약관 공개 사이트 W는 앱 서버 밖 정적 호스팅이며 DB 자격을 갖지 않는다([호스팅 결정](terms-site-hosting.md)).
- is_registered는 010 번호를 8210 형식으로 통일해 01.phone 존재 여부만 반환한다. 이 기능 자체에 번호 열거 위험이 남는다. 가입 판정 전에 [36](04-table-specification.md#s36)으로 번호별·IP별·전체 속도 제한과 일일 상한을 검사한다. 발송과 별도 집계하고 번호·IP 원문은 남기지 않는다. 미가입이면 비밀번호 찾기 인증번호 발송을 생략한다. 발송 중 소멸 또는 인증 후 미가입도 암호 변경 없이 가입으로 보낸다. 인증 후에만 이번 S를 종료한다. 장애를 미가입으로 바꾸지 않는다.
- 인증번호 발송·확인, 비밀번호 로그인·설정, 토큰 갱신, 번호 변경, 로그아웃은 Spring의 자체 인증 엔드포인트다([07 3절](07-api-specification.md#auth)). 번호 변경 전 비밀번호 재확인과 관리자 화면 차단도 서버가 강제한다. V21까지 관리자 웹은 아이디 + 비밀번호 로그인(U8)과 갱신 토큰용 HttpOnly 쿠키를 쓴다. 출시 전 [앱 관리자 로그인과 인증 앱 등록·교체](#app-admin)에 OTP를 적용한다. 관리자 웹과 API는 동일 사이트에 둔다. 관리자 경로와 공용 X8에 정확한 출처만 허용하며 관리자 인증 POST·PUT은 Origin과 X-Admin-Request 값 1을 함께 검사한다. [인증 계약](07-api-specification.md#admin-auth)과 [브라우저 설정](../../backend/README.md#admin-auth)을 따른다. [관리자 웹 요청](../admin-web/backend-requests.md#roles)의 코치별 권한 저장과 계정 이력 제한은 V19에 반영했다. V20은 구현된 업무별 권한을 검사한다. U45 지원 정책은 [새 결정](admin-web-request-answers.md#app-admin)으로 폐기했다.

### 인증 표 경계

31~38 인증 표([04](04-table-specification.md#auth-tables))는 비노출 스키마에 두고 ENABLE·FORCE RLS를 적용한다. 비밀번호·인증번호·토큰 원문은 저장하지 않고 해시만 둔다. 앱·웹·운영자 SQL은 직접 읽거나 쓰지 않는다. Spring의 인증 처리는 전용 함수로만 접근한다(인증 단계 V2에서 확정). 인증 진입 함수는 `gym_auth`(36 조회 집계는 `gym_registered_lookup`) 소유 SECURITY DEFINER이고 `gym_app`은 그 EXECUTE만 받으며 31~38 표 권한은 없다. 인증 표에는 JPA 엔티티를 두지 않는다(결정 D2, 사용자 결정 2026-12-20). 전환 전의 Supabase 관리 객체 경계(`auth.users`·`auth.sessions` 읽기 금지, 미러·래퍼)는 해당 스키마가 없어져 폐기했다.

<a id="rows"></a>

## 2. 스키마와 테이블 권한

### 배포 기준

1. DB를 HTTP로 직접 노출하지 않는다. Spring 접속 역할(`gym_app`, 로그인 가능·NOINHERIT·NOBYPASSRLS)은 api 진입 함수와 28 조회, 허용된 private 진입점 EXECUTE와 아래 잠금 표 권한만 받는다. 런타임에는 CREATE·소유권·역할 전환·TRUNCATE·REFERENCES·TRIGGER·GRANT OPTION을 주지 않는다. 테이블과 스키마는 배포 전용 NOLOGIN 역할 `gym_deploy` 소유다([역할 표](#roles)). 전환 전에는 `auth.users` FK 때문에 31만 `postgres` 소유 예외였으나 31이 우리 계정 표가 되면서 이 예외는 없다. 31~38도 `gym_deploy` 소유와 ENABLE·FORCE RLS를 적용한다.
2. 앱 객체의 PUBLIC·Spring 접속 역할·기타 자동 부여된 역할에서 기존 테이블·열·시퀀스·함수·스키마 권한을 먼저 회수한다. 실제 생성 역할별로 전역 기본 PUBLIC EXECUTE를 회수하고 각 스키마의 추가 기본 부여도 제거한다. 기존 객체는 별도 처리하고 생성·회수·선별 부여를 같은 거래로 묶는다. [기본 권한은 기존 객체에 소급되지 않으며 전역 부여는 스키마별 회수로 취소되지 않는다](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html). 전역 회수는 함수를 만드는 `gym_*` 역할마다 배포 거래 안에서 `SET ROLE` 뒤 `ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`으로 한다. 관리 역할이 `FOR ROLE`로 대신 실행하면 그 역할의 권한 상속(INHERIT)이 필요해 `42501 permission denied to change default privileges`로 거절된 실측이 있다(8-9, Supabase `postgres` 기준). 관리형 공급자의 관리 역할에서 같은지는 **D6 뒤 재확인**한다. 우리 마이그레이션은 public에 객체를 만들지 않는다.
3. Spring 접속 역할은 api와 필요한 private 진입점의 스키마 USAGE, app USAGE는 받지 않는다. 공지도 V33의 진입 함수로 읽는다. core 사용 금지다. 소유자는 참조 스키마 USAGE와 실제 사용하는 열·함수만 받는다. 권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다. 관리 역할도 `gym_*` 역할의 구성원 INHERIT와 SET을 평소 모두 FALSE로 둔다. `gym_*` 역할끼리는 구성원 관계가 없어 서로 `SET ROLE`할 수 없다. 예외는 두 가지다. 배포(마이그레이션) 거래 안에서는 `SET ROLE`로 소유자를 정하는 구간 동안만 SET을 켜고([배포 거래의 SET](#deploy-set)), 백업 복원 작업 동안은 복원 대상 역할의 INHERIT·SET을 일시 완화한다([백업 복원](#restore)). 어느 쪽이든 끝나면 `pg_auth_members`에서 INHERIT·SET이 모두 FALSE인지 확인한다(사용자 결정 2026-12-17: 배포 때만 SET TRUE). 두 예외의 구체 방식은 관리형 공급자에서 **D6 뒤 재확인**한다.
4. 표 전부(01~28, 31~39) ENABLE 및 FORCE ROW LEVEL SECURITY를 적용한다. 객체 소유자에게 실행 계정을 겸하게 하지 않는다. superuser·BYPASSRLS 역할은 정책을 우회할 수 있어 요청 처리에 사용하지 않는다. 전환 전의 예외(auth 관리 객체 읽기 래퍼, 미러 정기 대조)는 폐기했다. [행 보안과 소유자 예외](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)를 따른다.

<a id="roles"></a>

### 역할

8-9 첫 마이그레이션에서 만든 역할 가운데 유지할 것과 전환으로 더하거나 폐기할 것이다. 모두 NOLOGIN·NOINHERIT·NOBYPASSRLS이고(Spring 접속 역할만 LOGIN), 이미 있으면 속성을 확인해 다르면 배포를 중단한다([전환 결정](spring-migration-decision.md) 6절). 이후 업무 함수의 전용 역할은 각 기능을 만들 때 같은 원칙으로 더한다. `gym_app`(V1)과 `gym_auth`(V2), `gym_phone_change`·`gym_device_write`(V3)는 확정했고 나머지 새 이름은 가칭이다.

| 역할 | 상태 | 용도 | 소유 객체와 받는 권한 |
|---|---|---|---|
| `gym_deploy` | 유지 | 배포 전용 소유자 | 스키마 `api`·`app`·`private`·`core`, 업무 표와 private.shedlock, 31~39, `private.set_row_timestamps`, 잠금 함수 `private.lock_namespace`·`account_lock_key`·`lock_account` |
| `gym_signup` | 유지 | complete_signup·signup_status 소유자(V3) | private·app·core USAGE, 잠금 함수 세 개·`request_actor`·가입 도우미·`core.check_terms` EXECUTE, 01·03 가입 경로와 31·32의 가입 판정 열, 02 읽기, 25 가입 결과만 |
| `gym_phone_change` | 추가(V3) | change_phone 소유자 | private·app USAGE, 잠금 함수 세 개·`request_actor` EXECUTE, 31·01의 phone과 식별 열 SELECT·UPDATE, 32 판정 열 읽기. EXECUTE는 `gym_auth`만 |
| `gym_withdrawal` | 추가(V3, 가칭) | request_withdrawal 소유자 | private·app USAGE, 잠금 함수 세 개·`request_actor` EXECUTE, 32 판정 열 읽기, 01 잠금·삭제, 31 삭제, 주체 회원의 25 삭제. V6부터 예약 정리 연결 `private.close_withdrawn_bookings` EXECUTE만 더했다(17~19 표 권한 없음). 실행 통로(`gym_command_exec`)로 옮길지는 아직 정하지 않았다 |
| `gym_device_write` | 유지(V3) | register_device·remove_device 소유자 | private·app USAGE, 잠금 함수·`hash_lock_key`·`request_actor`·요청 키 도우미 EXECUTE, 01 잠금, 23 RIUD, 25 기기 결과, 32 판정 열 읽기. remove_device EXECUTE는 `gym_auth`만 |
| `gym_incomplete_cleanup` | 재해석 | 미완료 정리 소유자 | 전환 전 MFA 래퍼 권한은 없어지고 31·01·04의 정리 판정 열과 31 삭제만 |
| `gym_command_exec` | 유지 | 실행 통로 run_command와 실행 함수 소유자 | 업무 표의 실행 경로 권한. 전환 전 내부 정책 대상 51개를 그대로 쓴다. V4는 신청·연결 변경, V5는 예약·대기·취소·승격과 관리자 40·41·45에 필요한 정책만 두고 대상을 같은 거래의 26 행(센터·주체·인자)으로 좁혔다. V8부터 12·38 해제용으로 01 SELECT·잠금 정책(38 대상 M의 N), 08 active→disconnected UPDATE 정책(12 주체 N·38 인자 M), 09 INSERT 열 권한(center_id·center_member_id·name·phone·birth_date·gender·captured_at·reason·snapshot_no)과 reason=disconnect 추가 정책을 더하고, 공용 해제 `core.disconnect`와 `core.disconnect_center`·`core.admin_disconnect`를 소유한다(PUBLIC EXECUTE 회수, 다른 역할 EXECUTE 없음). `core.notify_disconnected` EXECUTE를 받는다. V10부터 홀딩·수강권 변경·관리자 대리(19~21·46~52)용으로 14 UPDATE 열 total_uses·ends_on·revoked_at·hold_days_left·holds_left(정책은 V5 그대로), 16 SELECT requested_end·ended_early_at·ended_by·admin_id와 INSERT center_id·pass_id·starts_on·requested_end·effective_end·UPDATE effective_end·cancelled_at·ended_early_at·ended_by·admin_id, 16 정책 두 개(INSERT는 create_hold 26 행의 주체 본인 active M 권만, UPDATE는 미취소·미종료 행을 cancel_hold·end_hold·admin_cancel_hold·revoke_pass·change_pass_end 26 행 센터에서만), 17 UPDATE pass_id와 confirmed/admin INSERT 정책(admin_book 26 행 인자 M이 active), 18 INSERT admin_id·note와 관리자 사건 정책(50~52 26 행의 주체 A만), 19 INSERT hold_id·old_end·note를 더하고 `core.create_hold`·`change_own_hold`·`revoke_pass`·`change_pass_end`·`adjust_uses`·`admin_cancel_hold`·`admin_book`·`admin_cancel`과 도우미(`apply_ledger` 9인자·`record_booking_event` 6인자·`close_pass_bookings`·`close_pass_holds`·`member_pass`·`admin_pass`·`bookings_after`·`pass_change_body`·`send_pass_changed`)를 INVOKER로 소유한다(PUBLIC EXECUTE 회수, 다른 역할 EXECUTE 없음). `core.notify_pass_changed` EXECUTE를 받는다 |
| `gym_command_accept` | 유지 | 접수 함수 소유자(V4는 회원·관리자 접수 `private.accept_command`, V12부터 시스템 `private.accept_system`) | 검사와 26 추가만 |
| `gym_actor_check` | 추가(V4, 가칭) | `private.check_actor` 소유자, V5부터 22~25의 C 찾기 `private.command_center` 소유자 | 32·31·01·04·08의 판정 열과 주체 행 정책만, V5부터 주체 active 센터의 13(id·C)과 주체 본인의 17(id·C·M). EXECUTE는 조회·접수·실행·표시 순서 소유자, V9부터 `check_actor`·`command_center` 둘 다 `gym_result_read`에도. V10부터 19~21의 C 찾기용으로 주체 본인 active M의 14(id·C·M, 회수 포함)와 그 권의 16(id·C·P) SELECT와 정책 |
| `gym_member_read`·`gym_admin_read`·`gym_link_read` | 추가(V4, 가칭) | 05·09, X3, 35·X4 조회 소유자. V9~19에서 `gym_admin_read`가 X5 `private.get_center_member`·X6 `private.get_class_roster` 소유. V20 변경은 아래 표 참조 | 본인 또는 유효 권한 센터의 05~10·21 판정 열과 신청 프로필(pending만). V9부터 `gym_admin_read`에 유효 A 센터로 좁힌 SELECT 열 권한과 정책을 더함: 08 id·center_id·member_id·status, 01 해당 센터 active M의 회원(열은 V4 그대로), 09 center_id·center_member_id·snapshot_no·name·phone·birth_date·gender, 13 id·center_id·class_type_id·title·starts_at·ends_at·cancel_closes_at·is_visible, 14 회수 포함 표시 열(id·center_id·center_member_id·name·kind·starts_on·ends_on·revoked_at·전체·잔여·취소·홀딩 한도와 잔여), 15 center_id·pass_id·class_type_id, 16 id·center_id·pass_id·starts_on·requested_end·effective_end·cancelled_at·ended_early_at, 19 center_id·pass_id·booking_id·entry_no·kind·uses_delta·created_at, 17 id·center_id·center_member_id·class_id·pass_id·status·wait_no·attendance. `private.utc_text`·`private.pass_entries` EXECUTE |
| `gym_order_read` | 추가(V4, 가칭) | `private.max_active_order` 소유자 | 08의 member_id·status·sort_order만, active |
| `gym_notify` | 추가(V4, 가칭) | `core.notify` 소유자 | 같은 거래의 26 센터로 좁힌 05 이름·06 결정(id·센터·회원·상태, 원인 J 대조) 읽기와 21 추가(V4는 registration만). V5부터 같은 26 센터의 08·13·14·17·19 판정 열 읽기와 예약·발급 다섯 종류(booked·promoted·booking_cancelled·wait_ended·pass_issued) 추가. V8부터 09 id·center_id·center_member_id·captured_at·reason SELECT와 같은 26 센터 읽기 정책, 08 disconnected_at·17 pass_id·closed_at·close_reason SELECT, 같은 26 센터의 21 disconnected 추가 정책을 더하고 38 요약 알림 `core.notify_disconnected`를 소유한다(EXECUTE는 `gym_command_exec`만). V10부터 같은 26 센터의 21 pass_changed 추가 정책과 46~49 대표 알림 `core.notify_pass_changed`(19 항목 종류·권·수신 M 대조, DEFINER) 소유(EXECUTE는 `gym_command_exec`만) |
| `gym_center_order` | 추가(V4, 가칭) | 10 reorder_centers 소유자 | 본인 01 잠금, 본인 active 08 순서, 본인 25 |
| `gym_center_provision`·`gym_admin_grant` | 추가(V4, 가칭) | O2·O3 소유자 | 05·11 기본 정보, 04 부여·회수와 31 종류·01 부재 판정·05 잠금 |
| `gym_op_center`·`gym_op_admin` | 추가(V4, 가칭) | O2·O3 운영 실행 역할 | 해당 함수 EXECUTE만. NOLOGIN이며 로컬에서는 배포 계정의 SET LOCAL ROLE 사용. Spring 작업 실행권 없음 |
| `gym_booking_read` | 추가(V5, 가칭) | 회원 조회 13·14·16·17·18 소유자 | 본인 01, 본인 active 08, 그 센터의 12·13, 본인 미회수 14와 15·16·19, 본인 17. 전환 전 `gym_class_read`·`gym_pass_read`·`gym_past_pass`·`gym_history_read`를 합쳤다. 인원·순위는 `private.class_counts`로만. V8부터 11 `private.preview_disconnect` 소유(표 권한 추가 없음, EXECUTE는 `gym_app`만). V9부터 15 `private.get_calendar` 소유(표 권한 추가 없음, EXECUTE는 `gym_app`만)와 `private.pass_entries` EXECUTE를 `gym_admin_read`에 줌. V10에서 14 `get_class_options`·15 `get_calendar`·16 `list_my_bookings`를 다시 정의하고(표 권한 추가 없음) `private.past_pass_name` EXECUTE를 받는다. 회수권 이름은 이 역할이 읽지 않고 아래 `gym_past_pass`만 읽는다 |
| `gym_past_pass` | 추가(V10, 전환 전 이름 재사용) | 지난 상세의 회수권 이름 `private.past_pass_name` 소유자(DEFINER) | app·private USAGE, `request_actor` EXECUTE. 본인 계정의 01(id·auth_user_id), 본인 active 08(id·C·N·상태), 그 M의 confirmed 17(id·M·L·P·상태), 그 17의 13(id·starts_at·is_visible), 그 17의 14 중 회수된 것(id·name·revoked_at) SELECT와 같은 관계 정책만. 쓰기 권한 없음. EXECUTE는 `gym_booking_read`만. `gym_booking_read`는 미회수 14만 읽으므로 회수권 이름 전용 경로를 따로 둔다 |
| `gym_class_count` | 추가(V5, 전환 전 이름 유지) | 인원·순위 집계 `private.class_counts` 소유자 | 같은 센터 17의 id·C·L·상태·wait_no만. EXECUTE는 조회·실행 소유자 |
| `gym_result_read` | 추가(V9, 가칭) | X8 `private.get_command_result` 소유자 | private·app USAGE, 25 actor_kind·actor_id·operation·request_id·input_hash·result_code·result_ref SELECT와 현재 주체 정책(회원은 본인 계정의 01 N, 관리자는 본인 계정의 미회수 04 A의 행), 정책용 01 id·auth_user_id(본인)·04 id·auth_user_id·revoked_at(본인) SELECT. `request_actor`·`check_actor`·`command_center`·`command_arguments`·`json_integer`·`utc_text`·`command_input_hash`·`resolve_result` EXECUTE. EXECUTE는 `gym_app`만. 접수 소유자는 "검사와 26 추가만"이라 결과 읽기를 더하지 않고 따로 둠 |
| `gym_command_entry` | 추가 | 조합 함수 call_command·call_system_command 소유자(단순화 결정 9) | 표 권한 없음. 접수 함수와 run_command와 작업 문맥 검사 EXECUTE만 |
| `gym_auth` | 추가 | 인증 진입 함수 소유자(V2) | private USAGE, 31~35의 동작별 열 권한과 정책, 잠금 함수 세 개와 `private.request_actor` EXECUTE. 진입 함수 15개(`private.auth_*`, V3에서 A6 `auth_change_phone` 추가·`auth_logout` 인자 변경)를 SECURITY DEFINER로 소유. V3부터 01 `auth_user_id` 읽기(찾기 발송의 가입 완료 확인)와 change_phone·remove_device EXECUTE |
| `gym_app` | 추가(확정) | Spring 접속 역할(LOGIN) | api USAGE·EXECUTE, 28 SELECT, 허용 진입점 EXECUTE. V2부터 private USAGE와 인증 진입 함수 EXECUTE(V3 기준 15개), V3부터 signup_status·complete_signup·request_withdrawal·register_device EXECUTE, V4부터 센터·신청 진입 7개, V5부터 회원 조회 13·14·16·17·18 진입 5개 EXECUTE(변경은 V4의 call_command), V8부터 11 `private.preview_disconnect` EXECUTE(12·38 변경은 V4의 call_command), V9부터 15 `private.get_calendar`·X5 `private.get_center_member`·X6 `private.get_class_roster`·X8 `private.get_command_result` EXECUTE, V10은 추가 없음(19~21·46~52 변경은 V4의 call_command). 31~39과 업무 표(01~26) 권한, app·core USAGE 없음. 역할은 V1이 NOLOGIN으로 만들고 LOGIN·암호는 환경 준비 단계가 준다(로컬은 `backend/docker/initdb`가 DB를 처음 만들 때 생성). V12·13 공통 작업과 V15~20의 추가 권한은 아래 표 참조 |
| `gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync` | 폐기 | 전환 전 미러·번호 동기화 트리거 소유자 | 해당 표·트리거와 함께 없앤다 |
| `gym_op_drain`·`gym_op_commands` | 폐기 | 전환 전 실행기·정지 제어 | 한 거래 실행으로 필요 없다(동시성 단순화) |

#### V11~V14 역할별 변경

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

#### V15 프로필·알림·앱 버전 권한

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

#### V16 공개 가입 여부 조회 권한

V16은 조회 집계와 OTP를 분리한다. 배포 거래에서만 배포 계정에 `gym_deploy`·`gym_registered_lookup`·`gym_auth_prune` SET을 허용한다(INHERIT FALSE). 두 함수 소유자의 private CREATE는 같은 거래에서 회수한다. 새 소유자의 기본 PUBLIC EXECUTE와 새 함수의 PUBLIC EXECUTE도 회수한다.

| 역할 | V16에서 갖는 권한과 정책 |
|---|---|
| `gym_app` | `private.is_registered` EXECUTE만 추가. 36의 직접 권한 없음 |
| `gym_deploy` | `private.phone_status_lookups`(36) 소유. ENABLE·FORCE RLS, PUBLIC 권한 없음. 기존 `lock_namespace`에 phone_status=72008 추가 |
| `gym_registered_lookup` | NOLOGIN·NOINHERIT·NOBYPASSRLS, private·app USAGE. DEFINER `is_registered` 소유, `lock_namespace` EXECUTE. 01 phone만 SELECT(`members_registered_lookup_select`, 전체). 36 phone_hash·client_ip_hash·checked_at만 SELECT·INSERT(`phone_status_lookup_read`·`phone_status_lookup_insert`, 전체) |
| `gym_auth_prune` | 기존 DEFINER `prune_auth` 교체, `gym_app` EXECUTE 유지. `lock_namespace` EXECUTE로 36 삭제 직전 조회와 같은 거래 잠금(72008, 0)을 잡는다. 36 checked_at만 SELECT와 행 DELETE(`phone_status_prune_read`·`phone_status_prune_delete`, DB 문장 시각에서 24시간 경과). 두 해시 열 읽기 불가 |

- V2에서 `gym_app`에 private USAGE를 부여했다. N13 회귀 시험 [AuthDatabaseIntegrationTest](../../backend/src/test/java/com/gymapp/auth/AuthDatabaseIntegrationTest.java)는 31~39의 ENABLE·FORCE RLS와 `gym_app`의 표·열 권한 부재를 카탈로그에서 확인한다. 같은 역할로 31~39에 SELECT·DELETE를, 31·37·38에 INSERT를, 37·38에 UPDATE를 직접 실행해 모두 42501로 거절되는지 확인한다. V3의 `MemberDatabaseIntegrationTest.java`는 01·02·03·23·25와 내부 함수(change_phone·remove_device·도우미·core.check_terms)의 직접 접근 거절을 확인한다.
- 전환 전 `postgres`의 `gym_*` 구성원(명시 행과 ADMIN 행)에 관한 실측은 Supabase 기준이다. 관리형 공급자의 관리 역할로 같은 구성을 만들 수 있는지는 **D6 뒤 재확인**한다.

#### V17·V18 관리자 인증 권한

기존 `gym_app` 공통 로그인·Flyway 배포 계정 분리를 유지한다. 배포 시 `gym_deploy`·`gym_auth`·`gym_admin_grant`·`gym_actor_check` 중 해당 이관에서 필요한 역할에만 SET을 임시 허용하고 같은 거래에서 SET과 private CREATE를 회수한다. 새 운영 역할 및 함수 소유자는 NOLOGIN·NOINHERIT·NOBYPASSRLS다. 새 함수는 빈 search_path로 실행하고 PUBLIC EXECUTE를 주지 않는다.

| 역할 | 변경 권한과 정책 |
|---|---|
| `gym_deploy` | private 37 `app_admins`·38 `admin_memberships` 소유, ENABLE·FORCE RLS. 31 임시값 해시·기한·사용 시각, 32 initial_only, 35 login_id와 admin_login 추가. 잠금 72009 아이디·72010 관리자 IP·72011 최초 생성/단독 복구 |
| `gym_app` | 추가 EXECUTE는 `private.admin_begin`·`admin_fail`·`admin_finish`·`admin_touch`·`admin_rotate`·`admin_password_state`·`admin_password`·`admin_logout`·`admin_identity`·`admin_centers` 10개뿐이다. 31~38 표 권한과 초기 발급·재발급·비활성화 실행권 없음 |
| `gym_op_bootstrap` | private USAGE와 `bootstrap_app_admin` EXECUTE만. 별도 운영 접속 계정에서 SET LOCAL ROLE. HTTP·예약 작업·표 직접 권한 없음 |
| `gym_auth` | 위 11개 DEFINER 소유, 회원 전용 `auth_current_session`·`auth_rotate_refresh` 교체. 31 관리자 INSERT(login_id·해시·시각)·UPDATE(해시·시각), 32 admin_web INSERT(initial_only 포함), 35 login_id INSERT. 기존 SELECT와 32·33·35의 회전·폐기·예약 정책 유지. 37 SELECT·INSERT(계정·부여), 38 SELECT·INSERT(계정·센터·역할)·UPDATE(코치 active만). 04 본인 미회수 id·center_id·auth_user_id·revoked_at, 해당 05 id·name SELECT. `grant_admin` EXECUTE 추가. `new_admin_account`·`check_issuer`·`issue_center_admin`·`reset_center_admin`·`admin_enabled`·`admin_live`·`admin_actor`·`admin_retry`는 내부 invoker |
| `gym_admin_grant` | 38 활성 소속의 account_id·center_id·active SELECT. O3 부여도 해당 U의 단일 C만 허용. `gym_op_admin`의 부여·회수 EXECUTE는 유지 |
| `gym_actor_check`·`gym_admin_read`·`gym_link_read`·`gym_result_read` | `gym_auth` 소유 DEFINER `admin_head` EXECUTE. `check_actor`의 관리자 분기와 조회 역할 3개의 04 제한 정책에서 활성 최고 관리자·같은 C·일반 세션을 강제한다. 04 유효 A를 별도로 확인한다. V17~19에서는 코치·앱 관리자·미분류가 기존 센터 업무와 그 X8에 접근할 수 없다. V20부터 코치의 업무별 권한은 아래 V20 표를 따른다 |

#### V19 센터 직원 계정 권한

V17의 발급·초기화 내부 함수는 V19의 변경 함수에서만 호출한다. `gym_app`은 여전히 내부 함수를 직접 실행할 수 없다. 새 역할은 없다. `gym_deploy`·`gym_auth`의 배포용 SET과 `gym_auth`의 private CREATE, 트리거 설치에 쓰는 `gym_deploy`의 함수 실행권은 같은 거래에서 회수한다. 모든 함수의 search_path는 비어 있고 PUBLIC EXECUTE는 없다.

| 역할 | 추가 권한과 정책 |
|---|---|
| `gym_app` | private의 `staff_read`·`staff_command`·`staff_result` EXECUTE만 추가한다. Y3 `admin_centers`는 반환 형식을 교체하고 다시 EXECUTE를 준다. 04·05·25·31~39 표와 열에 직접 권한이 없다 |
| `gym_deploy` | 37 자격 ID, 38 권한·버전, 25 주체 종류를 추가한다. 39 `private.staff_events` 소유, ENABLE·FORCE RLS. `staff_permissions`·`valid_staff_permissions`는 내부 invoker |
| `gym_auth` | 위 진입점과 `rotate_app_qualification` 트리거 함수의 DEFINER 소유자다. 37 회수 시 기존 32 삭제, 재부여 시 자격 ID 교체. 기존 37·38 SELECT, 38 UPDATE(version·permissions) 추가, 코치와 앱 관리자의 최고 관리자 버전 변경을 구분한다. 04 미회수 대상 A 조회는 앱 관리자에게 최고 관리자, 최고 관리자에게 자기 센터 코치만 추가한다. 05 주소 SELECT와 앱 관리자 전체 센터 조회, 앱 관리자·해당 최고 관리자 잠금용 UPDATE(id)는 WITH CHECK(false)다 |
| `gym_auth` 결과와 기록 | 25의 주체 종류·ID·동작·R·입력 해시·결과 코드·참조 SELECT·INSERT는 해당 주체의 계정 관리 동작만 허용한다. 39 SELECT는 유효 A와 활성 소속 및 최고 관리자 또는 이력 권한이 필요하다. INSERT는 발생 시각·센터·처리 계정·당시 자격 또는 A·동작·대상·버전만 허용하고 주체와 대상 소속·버전을 확인한다. 25·39 UPDATE·DELETE 권한은 없다 |
| `gym_auth` 내부 호출 | `staff_permissions`·`valid_staff_permissions`·`request_lock_key`·`lock_request_key`·`command_input_hash`·`resolve_result` EXECUTE를 추가한다. `staff_actor`·`staff_result_scope`·`staff_request`는 내부 invoker다. O2·O3 운영 역할과 기존 업무 조회 역할은 그대로 둔다 |

#### V20 센터 업무 권한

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

[답변서](admin-web-request-answers.md#admin-auth-implementation) D-1(5절, Q-7)의 회수 후 ACCESS_DENIED(403)는 유효한 세션으로 앱 관리자 전용 업무를 요청할 때의 권한 판정이다. [현재 인증 경로](07-api-specification.md#admin-auth)에서는 세션부터 확인한다. 앱 관리자의 유일한 자격(37)이 회수되면 V19의 자격 변경 트리거가 세션을 모두 폐기하므로 AM2와 AM1-refresh는 SESSION_INVALID(401)다. 38의 활성 소속을 유지한 채 04의 A만 회수하면 세션은 유효하고 Y3는 빈 배열, 해당 센터 업무와 관리자 X8은 ACCESS_DENIED(403)다. [AdminAuthIntegrationTest](../../backend/src/test/java/com/gymapp/auth/AdminAuthIntegrationTest.java)가 두 회수 사례를 구분해 검사한다.

<a id="app-admin"></a>

#### V21 앱 관리자 내부 권한과 후속 보호 조치

**인가 기준** · [앱 관리자 정책](../foundation/02-requirements.md#app-admin)은 센터 선택을 권한 부여로 취급하지 않는다. 요청마다 유효한 `admin_web` 일반 S, 31의 관리자 U, 미회수 37의 실제 자격 ID, 요청한 C와 동작을 확인한다. C의 자료만 읽고 쓰며 하위 대상과 부모 C를 모두 대조한다. 전체 센터 조회와 센터 생성처럼 C가 없는 고유 업무는 별도 허용 목록을 쓴다. 자격·소속이 모호하거나 제한 세션이면 거절한다. 계정·역할·A·자격 ID를 요청 값으로 대신하지 않는다. [잠금 후 재검사](05-database-functions.md#app-admin)는 이전 성공 반환에도 필요하다. [V21](#v21-actor)은 내부 실행 경계, [V22](#v22-app)는 센터 업무 18개의 외부 조회·변경·X8, [V23](#v23-app)은 직원 관리 8개와 ST-history의 처리자 표시까지 적용한 내용이다. 로그인 보호는 [V35](#v35-app)에서 적용했다.

**센터 정지와 검색(N-17)** · [V25](#v25-app)에서 구현했다. 요청마다 실제 C와 권한·상태를 확인한다. 운영·정지 여부와 관계없이 첫 최고 관리자 계정을 발급한 뒤부터 회원 검색·상세에 자동 노출한다. 정지 중에는 신규 신청·재신청을 막고 회원에게 이용 가능한 동작만 알린다. 회원 응답·오류·알림에 정지 사실과 사유를 넣지 않는다. 회원에게는 검색·기본 정보 외에 해당 C의 본인 기록 조회와 [본인 확정 예약·유효 대기 취소](05-database-functions.md#app-admin), 센터 연결 끊기(12), 등록 신청 취소(07), 거절 카드 지우기(08)를 허용한다. 최고 관리자와 코치는 권한 안에서 조회만 가능하며 코치 계정 변경도 막는다. 앱 관리자의 조회·변경, 직원·회원 본인의 로그인·비밀번호 변경·로그아웃 등 계정 업무와 다른 센터 이용은 그대로다. [서비스 전체 탈퇴](05-database-functions.md#link)도 허용한다.

| 바꿀 경계 | 유지할 제한과 검사 |
|---|---|
| Spring과 DB | 단일 `gym_app` 로그인과 풀, 거래 한정 U·S를 유지한다. 연결 재사용 시 이전 주체·센터가 남지 않아야 한다. 앱 관리자 전용 고권한 접속, 운영 CLI 역할 위임, 원본 직접 쓰기나 `core` 실행 권한을 추가하지 않는다 |
| 조회 | `gym_auth`의 자격 판정과 `gym_admin_read`·`gym_link_read`·`gym_roster_read`의 열 권한·RLS를 함께 바꾼다. 기존 04를 경유하는 정책마다 앱 관리자 분기는 해당 요청 C·업무로 한정한다. 37 자격만으로 모든 행을 허용하지 않는다. 명단의 개인정보는 이름만 허용한다. 회원 검색을 위해 38의 계정 열을 회원에게 공개하지 않는다 |
| 변경과 결과 | `gym_command_accept`·`gym_command_exec`의 26 삽입·조회·삭제, 업무 표의 USING·WITH CHECK, 25 저장과 `gym_result_read`의 단건 조회를 함께 대조한다. 거래 안의 원 처리자·동작·대상 C·R과 일치해야 한다. 직원 변경은 `gym_auth`의 별도 25·38·39 및 대상 A·센터 정책도 갱신한다 |
| 기록 | [처리자 제약](04-table-specification.md#app-admin)과 추가형 이력에 ENABLE·FORCE RLS, 최소 열·함수 권한을 적용한다. 담당 함수 외 수정·삭제를 허용하지 않는다. 센터 이력은 해당 C로 한정하고 로그인·복구 등 보안 기록은 분리한다 |

**센터 이력과 회원 표시(N-16·18)** · [U50 지정 앱 관리자 변경](../foundation/02-requirements.md#admin-changes)에만 사유와 전후 값을 필수로 남긴다. 그 밖에는 누가 언제 무엇을 처리했는지만 기록한다. 실제 계정과 당시 자격은 내부에서 보존한다. V21의 ST-history가 주는 `actorLoginId`는 전환 후 앱 관리자 처리 건에서 빼고, 센터에는 계정·자격 ID 없이 ‘앱 관리자’로만 표시한다. [U52 정정](../admin-web/backend-requests.md#draft-followup)에 따라 **해당 C를 선택한 앱 관리자와 그 센터 최고 관리자만** 이력 상세([Y9 초안](07-api-specification.md#draft-q63))에서 `reason`·`before`·`after`를 읽는다. 본인 처리 건에 한정하지 않는다. 목록·ST-history·X8과 코치·회원 응답에는 세 키를 넣지 않는다. 이력 권한 코치에게도 대상 계정 ID·표시명을 주지 않는다. 검색·필터·건수와 원장 조회로도 우회 노출하지 않는다. 회원 기록·알림은 일반 센터 처리와 같다.

**출시 전 필수(U53·56, N-20)** · V21까지 관리자 인증은 아이디·비밀번호, 본인 비밀번호 변경용 재확인과 [단독 복구 CLI](../../backend/README.md#admin-auth)를 지원한다. OTP 등록·교체·초기화는 [V35](#v35-app), 활동 기록과 두 기록의 조회는 [V36](#v36-app)에서 구현했다. 아래는 출시 목표다. 센터 전환으로 재로그인하거나 세션을 연장하지 않는다. 기존 무활동 만료(직원 8시간·앱 관리자 1시간)와 갱신·쿠키 보호를 유지한다.

- **로그인** · 평소에는 앱 관리자 로그인 때만 아이디·비밀번호에 이어 인증 앱 OTP를 확인한다. 완료 전에는 일반 세션 발급·갱신과 업무·결과 조회를 막는다. 오입력·만료·재사용·직접 진입을 시험한다. 문자 OTP·중요 작업 재인증·복구 코드는 제외한다. 직원 로그인과 관리자 본인 비밀번호 변경(D-4)은 유지한다. 본인 변경은 같은 세션에서 현재 비밀번호 확인 후 10분 안에 마치고 다른 세션을 종료한다.
- **OTP 등록과 복구** · 최초 등록은 인증 앱으로 관리자 웹의 QR을 스캔한다. [교체·분실 시(U56)](../admin-web/screen-flows.md#premise)에는 로그인한 관리자 웹에서 **현재 비밀번호 확인 → 관리자 웹 QR 스캔 → 새 인증 앱의 6자리 번호 한 번 확인**을 마쳐야 교체된다. 마지막 확인은 등록 절차에 속한다. 이전 기기 번호는 요구하지 않으며 오입력·만료·취소 시 기존 등록을 유지한다. 로그인 전 비밀번호만으로는 재등록할 수 없다. 로그인할 수 없으면 U19·D-2에 따라 서버에서 직접 OTP 등록을 초기화하고 다음 로그인 때 관리자 웹 QR로 다시 등록한 뒤 OTP를 확인한다. 서버 초기화 후 이전 세션·갱신 수단과 기존 OTP가 무효인지, 교체 완료 뒤 이전 기기 번호가 거절되는지 시험한다.
- **기록** · 앱 관리자의 로그인 성공·실패 및 활동 기록을 1년 보관하고 앱 관리자 화면에서 조회한다. 로그인 실패도 남기며 센터별 조회·변경과 복구 이력을 확인한다. 법정 보관 기간은 출시 전 확인한다. 이 기록에 센터 이력의 사유와 전후 값을 복사하지 않는다. 로그인·등록·교체·복구는 [V35](#v35-app), 활동 기록의 저장과 두 기록의 조회는 [V36](#v36-app)에서 구현했다. 본인만 볼 수 있다.
- **노출 금지** · 불필요한 연락처·생년월일을 제외한다(U44). U28의 등록 거절 사유, 비밀번호·임시값·해시·OTP 및 등록용 QR의 비밀값·토큰과 요청 원문을 기록하지 않는다. 인증 정보 열람은 금지한다. U41의 발급 시점 1회 전달은 [기존 계약](07-api-specification.md#staff-accounts)을 따른다.

<a id="deploy-set"></a>

### 배포 거래의 SET 일시 허용

> 아래 절차와 실측은 Supabase의 `postgres` 기준이다. 사용자 결정(배포 때만 SET TRUE)은 유지하고, 관리형 공급자의 관리 역할에서 같은 방식이 되는지는 **D6 뒤 재확인**한다.

`postgres`의 `gym_*` 구성원 SET이 FALSE면 `SET ROLE`은 `42501 permission denied to set role`, `CREATE SCHEMA … AUTHORIZATION`과 `ALTER … OWNER TO`는 `42501 must be able to SET ROLE`로 거절된다(8-9 실측). 그래서 소유자를 정해 객체를 만드는 배포에는 SET이 필요하고, 사용자 결정(2026-12-17)에 따라 **배포 거래 안에서만** 켠다. 모든 마이그레이션은 다음 규칙을 지킨다([로컬 준비의 작성 규칙](local-setup.md#migration-rules)).

1. 켜기: `SET ROLE`이 필요한 구간 바로 앞에서 `grant <쓸 gym 역할> to postgres with inherit false, set true`.
2. 작업: `SET ROLE`로 소유자를 정해 객체를 만들고 기본 권한을 바꾼다. 구간 끝은 `reset role`.
3. 끄기: 같은 마이그레이션 파일(같은 거래) 안에서 `grant <같은 역할> to postgres with inherit false, set false`. 중간에 실패하면 켜기·끄기가 함께 롤백된다. 켜기·끄기는 같은 거래 안에서 바로 반영되고, 끈 뒤에도 이미 만든 객체의 소유자와 역할별 기본 권한은 그대로다.
4. 확인: 배포 뒤 `pg_auth_members`에서 `postgres`→`gym_*` 각 역할의 행이 두 개이고 INHERIT·SET이 모두 FALSE인지 시험한다(8-9 실행기 G01·G02). 끄기를 뺀 사본을 적용하면 이 시험이 실패함을 확인했다(같은 기록 3.9 음성 시험).

이 구간 밖에서 SET을 켜 두지 않는다.

<a id="restore"></a>

### 백업 복원과 배포 기준 3의 일시 완화

> 아래 X1~X8 실측과 절차는 Supabase 개발 클라우드·로컬 기준이다. 관리형 공급자의 백업·복원 방식은 **D6 뒤 재확인**하고 그 결과로 이 절을 다시 쓴다.

8-8 덤프·복원 시험([기록](evidence/2026-12-17-cloud-compare.md) 4.3 X1~X8)에서 superuser가 아닌 관리 역할로 그대로 복원하면 배포 역할 소유 표가 모두 소유자를 잃었다. 보존된 경우는 스키마와 배포 역할의 스키마 권한을 먼저 만들고 관리 역할이 배포 역할을 INHERIT TRUE로 가진 상태(X6·X7)와 superuser 복원(X8)뿐이었다. 스키마만 먼저 만들고 INHERIT가 FALSE면 데이터·PK·인덱스·FK가 빠졌다(X5). 8-9에서 실제 마이그레이션 객체로 이 순서를 시험했고([8-9 기록](evidence/2026-12-17-first-migration.md) 5절), 배포 역할 외에 함수 소유자 역할이 있으면 그 역할의 INHERIT도 켜야 ACL을 잃지 않았다. 아래는 그 보완을 더한 절차다.

복원 대상 역할은 배포 역할 `gym_deploy`와 함수 소유자 역할(`gym_signup`, `gym_command_exec` 등 [역할 표](#roles)의 유지·추가 역할)이다.

1. 평소에는 `postgres`의 `gym_*` 구성원 INHERIT·SET을 모두 FALSE로 둔다(배포 기준 3 유지). 덤프는 이 상태로 만든다(`pg_read_all_data`, 배포 기준 3).
2. 복원 작업 때만 복원 대상 역할의 SET을 TRUE로 켠다. SET이 없으면 다음 단계의 스키마 선생성과 덤프의 소유자 변경 17건이 `42501 must be able to SET ROLE`로 거절되어 스키마·표·함수가 모두 `postgres` 소유로 남는다(같은 기록 5절 `-NoSet`).
3. 대상 스키마와 배포 역할의 스키마 권한을 먼저 만들고, 함수 소유자 역할 세 개에 private CREATE를 임시로 준다. 덤프의 `ALTER FUNCTION … OWNER TO`는 새 소유자에게 스키마 CREATE를 요구한다.
4. 복원 대상 역할의 INHERIT를 TRUE로 켜고 소유자를 포함한 덤프로 복원한다. 함수 소유자의 INHERIT도 켜야 덤프의 함수 `REVOKE … FROM PUBLIC`·`GRANT … TO postgres`가 소유자 권한으로 실행된다. 켜지 않으면 경고만 남고 트리거 함수에 PUBLIC EXECUTE가 남는다. 복원 뒤 3의 private CREATE를 회수한다.
5. 전환 전의 auth 표 트리거 재설치와 미러 정기 대조 단계는 폐기했다.
6. 원본과 복원본의 소유자·FK·인덱스·ACL·정책·함수 정의·트리거·행 수를 대조한다.
7. INHERIT·SET을 함께 FALSE로 되돌리고 `pg_auth_members`에서 둘 다 FALSE인지 확인한다.

**2~7을 진행하는 동안은 배포 기준 3("권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다")이 일시적으로 완화된다.** 완화 범위는 복원 대상 역할이고, 내용은 INHERIT와 SET이다. 3의 private CREATE 임시 부여도 같은 동안 "소유자는 실제 사용하는 열·함수만 받는다"를 일시 완화한다. 켜기를 빠뜨리면 X5처럼 자료가 빠지거나 소유자를 잃고, 끄기를 빠뜨리면 완화가 상시가 되므로 7의 확인을 생략하지 않는다. 오류는 모두 모으고 스키마가 이미 있다는 `42P06` 외에는 실패로 본다. SET 옵션은 평소 FALSE이고, 배포 거래 안에서만 켰다 끄며([배포 거래의 SET](#deploy-set)), 복원 동안은 INHERIT와 함께 복원 대상 역할만 켠다(사용자 결정 2026-12-17). 로컬 실행 방법은 [로컬 준비](local-setup.md#restore)에 있다.

### 표를 정책으로 옮기는 방법

**직접 권한**은 `private.shedlock`의 위 열·동작과 V15의 28 공개 네 열 SELECT만 허용한다. 추후 20의 Spring 접속 역할 열 SELECT를 추가한다. 그 외 모든 표에서 공개·미완료·회원·등록·관리자·운영·작업·Spring의 직접 네 동작은 모두 거절한다. 20도 원표 직접 경로는 없다. 업무 표는 공개 및 로그인 후 모두 직접 쓰기 금지다. PUBLIC 자체에 부여하지 않는다.

- 28은 Spring 접속 역할의 SELECT USING을 platform이 ios 또는 android인 행으로 제한하고 platform, minimum_build, latest_build, store_url만 준다. 추가 열과 공통 시각은 숨긴다. 전환 전 정책 `app_versions_public_select`의 대상 역할(anon, authenticated)만 Spring 접속 역할로 바꾸고 조건은 그대로 둔다(결정 D3).
- **V33 구현은 이 설계와 다르다.** Spring 접속 역할에 20의 권한을 주지 않고 회원용·관리자용 진입 함수로 읽는다([V33](#v33-app)). 아래는 이전 설계다.
- 20은 Spring 접속 역할의 SELECT USING을 비노출 판정 함수 private.can_read_announcement(center_id)가 참일 때로 둔다. 함수는 거래 한정 설정값의 현재 세션으로 등록 M(C) 또는 A(C)인지 확인해 참·거짓만 준다. 별도 주체 인자를 받지 않는다. id, center_id, title, body, is_pinned, published_at만 허용한다. 목록은 body도 뺀다. 본문은 같은 범위의 상세에서만 반환한다. 열 권한만으로 본문과 목록을 구분할 수 없으므로 api 반환형도 고정한다.
- **함수 내부 표기**에서 R/I/U/D는 각각 SELECT/INSERT/UPDATE/DELETE다. ‘등록’은 회원 권한도 포함한다. 각 칸은 해당 주체의 허용 호출이 일으킬 수 있는 효과의 상한이다. 빈 권한은 –로 쓴다. 관리자 R도 호출별 반환 열을 합쳐 공개하지 않는다. R에는 내부 판정·집계가 포함되며 클라이언트 반환은 3절로 좁힌다. 공통 검사·잠금·접수·후속 처리와 자동 부수 효과는 마지막 칸을 합쳐 읽는다. 운영·서버도 마지막 칸의 지정 경로에만 해당한다. 연쇄 삭제·SET NULL은 FK 효과로만 허용하며 자식에 독립 변경 권한을 추가하지 않는다. 탈퇴 센터 선별과 신청 삭제 검산의 R은 각각 06·07의 지정 키만 내부에서 읽는 권한이다.
- **공통 시각**은 [04의 구분](04-table-specification.md#rules)과 [05의 기록 시각](05-database-functions.md#contract)을 따른다. 37·38에는 공통 시각 열이 없다. 나머지 표는 INSERT 시 created_at을 DB 기본값 clock_timestamp()로 채운다. 변경형(01·04~06·08·11·13·14·16·17·20(V38부터)·21~25·28·31~35)에만 비노출 SECURITY INVOKER 행 트리거 함수를 둔다. BEFORE INSERT는 NEW.updated_at을 NEW.created_at과 같게, BEFORE UPDATE는 created_at을 보존하고 NEW.updated_at을 clock_timestamp()로 설정해 NEW를 반환한다. 별도 테이블 쓰기 없이 WITH CHECK 전에 적용한다. [PostgreSQL 행 트리거](https://www.postgresql.org/docs/current/trigger-definition.html)를 따른다.
- 아래 ‘열만’은 업무 열 기준이다. 직접 쓰는 함수 소유자도 두 공통 시각의 INSERT·UPDATE 열 권한 없이 기록하며 클라이언트 지정은 거절한다. 추가형에는 updated_at이 없고 잠금 전용·변경 0건에는 시각 갱신도 없다. 시각을 읽는 권한은 필요한 경로에만 별도로 준다.
- **내부 RLS**는 용도별 NOLOGIN·NOBYPASSRLS 함수 소유자를 대상으로 아래 동작만 연다. Spring 접속 역할 대상의 20·28 정책과 별개다. SELECT·DELETE는 USING으로 기존 행, INSERT는 WITH CHECK로 새 행, UPDATE는 USING과 WITH CHECK 양쪽을 검사한다. [UPDATE 조건·식에서 읽는 열](https://www.postgresql.org/docs/current/sql-update.html)과 DELETE의 참조 열에는 SELECT가 필요하다. [CREATE POLICY의 UPDATE 행과 각주 (a)](https://www.postgresql.org/docs/current/sql-createpolicy.html)에 따라 기존 값이나 새 값을 읽는 UPDATE는 SELECT USING으로 기존 행을 거르고 새 행도 검사한다. WHERE가 기존 열을 읽으면 RETURNING을 생략해도 같다. 명시하지 않은 동작은 정책과 GRANT 모두 없다. [PostgreSQL CREATE POLICY](https://www.postgresql.org/docs/current/sql-createpolicy.html)의 허용 정책 OR 결합을 고려해 역할별·동작별로 분리하고 공통 조건을 각 분기 안에 넣는다. 전환 전 마이그레이션의 정책 183개 중 182개는 이 원칙의 `gym_*` 대상 정책이라 그대로 유지한다(결정 D3).
- 내부 정책에서 정적으로 검사 가능한 상태·종류·필수값은 아래 조건을 적용한다. 예를 들어 승인용 06 변경은 기존 pending에서 새 approved와 결정 A 필수, 정리용 21 삭제는 30일 경과, 18·19는 추가만 가능하다. 일반 회원 조회와 회원용 집계에는 무조건 참인 정책을 두지 않는다. 검사·시스템 처리 등에서 정책만으로 대상을 정할 수 없는 내부 동작은 해당 전용 역할에 한해 USING 또는 WITH CHECK가 true일 수 있다. **이 경우 RLS 자체는 그 역할의 센터 간 접근을 막지 못한다.** 행별 U·S·C·N·M·A·원인·기존값 비교는 검증된 함수 인자와 명시적 조회·변경 조건으로 강제한다. 원행 잠금 뒤 새 값의 부모·소유·상태까지 확인하고 기대 건수와 다르면 중단한다. 클라이언트가 바꿀 수 있는 세션 변수로 정책을 열지 않는다.
- 잠금 SELECT도 [열 하나 이상의 UPDATE 권한](https://www.postgresql.org/docs/current/sql-select.html)이 필요하다. 01·05 등에서 단순 잠금만 필요한 경우 비노출 잠금 함수 소유자에게만 최소 열 UPDATE와 대상 SELECT·UPDATE USING을 허용하고 일반 변경 WITH CHECK는 false로 닫는다. 실제 잠금과 변경 거절을 따로 시험한다. 가입·부여·번호 변경 경합은 계정 단위 advisory 잠금과 잠금 뒤 재확인으로 직렬화한다(4절, 결정 D4).

### 회원 조회의 SELECT USING

[02의 접근 범위](../foundation/02-requirements.md)와 [03의 일반 조회](03-database-design.md)에 따라 조회 함수 안에서도 RLS가 행을 거른다. 각 분기는 1절의 유효 U·S와 현재 N을 필수로 검사한다. 등록 조건은 **그 행의 C**에 대한 active M(C)이며 소유 조건이 있으면 **그 M의 id**까지 일치해야 한다. 요청한 C·기간·단건 id는 함수가 추가로 좁힌다. 권한이 다른 분기는 조회 소유자와 SELECT 정책을 분리한다.

| 조회 경로 | RLS에서 허용할 행 |
|---|---|
| 계정·검색·센터 목록 | 01.id=N, 22.member_id=N. 05 검색은 등록 전에도 기본 열만 허용하며 [U54·55 적용 후](#app-admin)에는 최고 관리자 발급 센터로 한정한다. 내 목록은 본인 06의 pending·표시 중 rejected와 본인 08.active에 연결된 센터만. 06·08 자체도 이 본인·상태 조건 적용 |
| 수업·공지 | 12·13은 등록 C의 종류와 노출 회차만. 20 회원 분기는 등록 C만, 관리자 분기는 별도 A(C) 검사 |
| 일정·해제 미리보기·내 예약 | 17은 등록 C·본인 M의 confirmed 또는 마감 전 유효 waiting만. 연결된 13도 같은 C의 노출 L만 |
| 권·홀딩·이력 | 14는 등록 C·본인 M의 미회수 P만. 15·16·19도 같은 C와 이 P를 통해 소유를 확인하고 19는 debit·refund·adjust만. 회수권 이름은 아래 별도 경로만 허용 |
| 이력의 관련 수업 전용 | 등록 C·본인 M의 미회수 P에 속한 19.debit·refund의 (C,pass_id,booking_id)와 (C,P,B)가 일치하는 같은 M의 17.confirmed·cancelled만. 13은 그 17의 (C,class_id)와 일치하고 is_visible인 L만 |
| 알림·미읽음 | 21은 본인 N·30일 미만이면서 등록 C 또는 registration·disconnected. 요청 C 생략과 선택 범위는 5절 적용. 28의 `list_notifications`는 집계 직전에 거래 한정 `gym.inbox_at`을 Spring의 t로 덮어써 RLS와 공유하고 집계 후 복원한다. `gym_inbox_read`로 직접 읽으면 이 설정을 무시하고 DB 문장 시각으로 검사한다 |
| 인원·순위 전용 | 등록 C·노출 L에 속한 17의 confirmed·유효 waiting만 타 M까지 허용한다. 별도 집계 함수만 읽고 내 순위의 기준은 본인 유효 B에서 구한다 |

정책의 세션·소유 판정은 비노출 definer로 격리한다. 01·08 정책 → 검사 소유자의 check_actor → 검사 전용 기초 정책으로 끝낸다. 하위 행에서 부모를 검사할 때도 19·16·15 → 14 → 등록 검사, 집계 17 → 13 → 등록 검사처럼 한 방향만 허용한다. 이력 전용 SELECT USING은 13 → 17 → 19 → 14 → 등록 검사 순으로만 참조한다. 이때 17에서 13을 다시 검사하지 않고, 19에서도 17을 역조회하지 않는다. 일정·집계 정책과 합치지 않는다. 검사 역할은 일반 조회 역할을 상속하지 않는다. 공개 번호 존재·가입 전 자기 상태는 각 전용 경로에만 두고 일반 조회 정책에 OR로 더하지 않는다.

### 테이블별 적용표

관리자 열은 해당 센터에서 가능한 작업의 상한이다. 실제 접근은 위 V20 표의 업무별 권한과 행·열 정책을 함께 적용한다. 앱 관리자는 [V22](#v22-app)에서 연 18개 업무에 한해 선택한 C의 같은 상한을 쓴다.

| 04 객체 | 회원·등록 | 관리자 | 운영·서버·공통 효과와 행·열 경계 |
|---|---|---|---|
| 01 members | RU 본인 | R 신청·연결 | 공개 R 번호 존재만, 인증 R 본인·I 가입, 검사 R, 번호 변경 R auth_user_id·phone 및 U phone, 생성·prepare_push·read_push·resume_push 각각 대상 N의 id·push_enabled만 R, 탈퇴 D. 본인 수정은 이름·생일·성별과 별도 전체 푸시 설정뿐 |
| 02 terms | R 신청 | – | 가입 R, 운영 RI 새 버전만, 약관 대조 작업 R(W·DB 대조와 게시 마감 점검). 종류별 적용 시각이 지난 최신 id 검사 |
| 03 term_acceptances | – | – | 가입 I 본인 N과 필수 약관, 동의 시각. subject_id 보존, 일반 열람 없음 |
| 04 center_admins | – | R 자기 A | 검사·정리 R, V19 발급 주체별 미회수 대상 A 대조 R, 운영 RIU 부여·회수·FK 해제, 탈퇴 RU 관련 A만 |
| 05 centers | R 검색 | R 소속, 앱 관리자 목록(식별자·이름·주소·최고 관리자 발급 여부) | 운영 RIU 개설·기본 정보. 검색은 C·이름·주소·전화·영업시간·소개만, 잠금은 대상 C |
| 06 join_requests | RIUD 본인 | RU 해당 C | 알림 생성 R 신청 결정·수신자. 탈퇴 센터 선별 R 본인 모든 상태의 member_id·center_id만, 탈퇴 정리 RD 본인 pending만, 나머지 FK NULL. 신규 pending, 표시 거절 종료, 결정·삭제 조건은 4절 |
| 07 center_consents | I 신청 | R 동의 확인 | 신청 시 C·J·당시 N·center_share 일치, 관리자에게 동의 여부만. 취소·표시 거절 삭제·탈퇴 pending 정리 시 검산 R center_id·request_id·subject_id만. D 권한 없이 06 삭제에 따른 연쇄만 허용 |
| 08 center_members | RU 본인 | RIU 해당 C | 검사·작업·알림 생성 R, 준비·수신·복구 R 대상 N·C·status, 승인 순서 전용 R 해당 N의 전체 active 최대 순서만, 탈퇴 RU 관련 M. 회원은 active 표시 순서·해제만, 승인만 생성·재연결 |
| 09 member_snapshots | RI 해제 순번·추가 | RI 종료·후보 | 탈퇴 RI 활성 종료. C·M별 마지막 사본, 네 프로필 값만 복사 |
| 10 membership_links | – | RI 승인 | C·J·M·A와 당시 대상 일치, 신규·재연결·인계별 이전 사본 검사. 승인 J로 M만 반환 |
| 11 center_settings | – | RU 해당 C. V34부터 최고 관리자·앱 관리자만 | 운영 RI 개설 시 기본값과 중복 대조, 회차 생성 R, 기존 회차 소급 변경 없음 |
| 12 class_types | R 등록 | RI 해당 C | 자격 판정 R. 같은 C의 K와 이름만, 종류 추가만 |
| 13 classes | R 등록 | RIU 해당 C | 정리·작업·알림 생성 R, 명단 R 소속 L·K·시각. 회원은 is_visible만, 이력 전용은 연결된 C·L·노출 판정과 제목·시각만 R, 관리자 설정·정원·폐강은 05의 변경 가능 상태와 열만 |
| 14 passes | R 등록 | RIU 해당 C | 알림 생성 R 원인 P, 원장·소진 RU. 17 목록은 시작 전부터 종료일까지 미회수만(소진 포함), 지난 본인 확정 B의 회수 P 이름만 별도 R. M 소유, 발급은 active, 회수·기간 변경·조정과 잔여 반영 분리 |
| 15 pass_class_types | R 등록 | RI 발급 | 자격 R, P와 K의 C 동일. 발급 때만 추가 |
| 16 pass_holds | RIU 등록 | RIU 해당 C(V32부터 대신 신청 I) | 자격·알림 원인 R, 단축·회수 RU 자동 정리. P 소유와 미취소 기간 확인 |
| 17 bookings | RIU 등록 | RIU 해당 C | 정리·승격 RU, 알림 생성 R 원인·U 수업 알림 표식만, 명단 응답은 확정·유효 대기의 B·M·이름·상태·순번·출석과 예약 관리가 허용된 확정 건의 대조값만 제공한다. P는 내부 대조용이다. C·M·L·P 일치, 집계 외 회원은 자기 B만, 이력 전용은 원장과 연결된 본인 B의 C·M·P·B·L·status만 R. 알림 표식 변경 시 updated_at 자동 기록 |
| 18 booking_events | – | R 이용 이력 | 사건 RI 순번 확인·추가. 해당 B 전후와 원인만, 알림 표식 단독 변경 제외 |
| 19 pass_ledger | R 등록 | R 해당 C | 원장 RI 해당 P 순번·증감, 소진·알림 원인 R. 회원은 debit·refund·adjust의 표시값만 반환, 이력 전용 R에 C·P·booking_id·kind·entry_no 포함, note 비공개 |
| 20 announcements | R 등록 | RI 해당 C | 생성 전용 R 해당 G의 id·C·제목·본문 요약용 원문, 회원·관리자 조회는 위 열 정책, 게시 시 C와 실제 처리자(센터 A 또는 앱 관리자 처리 기록) 고정. [V38](#v38-app)부터 접수한 공지 하나의 제목·본문·고정과 삭제 표시만 U. 행 삭제 없음 |
| 21 notifications | RU 본인 | – | 생성 RI 수신자·사건 키와 생성 시각 확인, 해제 R N·F·C·종류, 준비 R 관계·종류·수명·push_before, 수신·복구 R 여기에 제목·본문·이동 정보 추가, 정리 RD, 탈퇴 연쇄. 읽음 변경은 미읽음의 read_at만 |
| 22 notification_preferences | RIU 본인 | – | 생성·준비·수신·복구 R 대상 N·kind·enabled, 탈퇴 연쇄. N·종류 고정, enabled만 변경 |
| 23 push_devices | RIUD 기기 등록·종료 | – | 생성 R member_id·session_id·id만, 준비·결과·수신·복구 R 대상 N·S·V·등록 시각, 준비만 추가 R token, 결과 D 확정 무효만, 결과 보존 판정 R, 세션 삭제·탈퇴 연쇄. 등록 시 R은 같은 N·S 또는 제출 토큰 일치 행, D는 그중 교체·인계 대상만 허용, 토큰 반환은 발송 준비 전용 |
| 24 push_outbox | – | – | 생성 I, 해제 전용 R 일반 pending·sending과 중단 결과, U 미발송 중단만, 점유·발송 RU, 수신·복구 R 발송 관계·상태와 복구용 시도 수. N·F·V 일치, 21·23 연쇄만 삭제. 점유만 승인 번호 초기화, 준비만 번호 기록, 결과는 번호 대조만 |
| 25 command_results | – | – | V19 직원 결과 포함 공통 RI 주체·동작·R별, 시스템·탈퇴·N 생성 전 가입 거절·무권한 폐기 I 금지, 종료 검사 R, 신청 삭제 U 참조 제거, 탈퇴 D 관련 N·A만, 정리 RD 생성 30일 경과와 기기 원 세션 보존 조건 |
| 26 private.pending_commands | – | – | 조합 함수의 접수 I, 실행 통로 RD 같은 거래의 해당 Q. 커밋 시 행 0건 |
| 27 private.account_deletions | – | – | 축소(새 기준선에서 만들지 않는 안, [04](04-table-specification.md#s27)) |
| 28 api.app_versions | R 공개 | R 공개 | 운영 RIU 플랫폼별 빌드·URL, 최소 이상 최신·역행 금지 |
| 29·30 미러 | – | – | 폐기([04](04-table-specification.md#s29)) |
| 31 private.accounts | – | – | `gym_deploy` 소유, 비노출, ENABLE·FORCE RLS. 인증 처리 RIU(로그인·비밀번호·번호 변경), 가입 R, 검사 R 식별·종류, 인증 함수 I 관리자 계정·U 임시값·비밀번호 초기화, 탈퇴·미완료 정리 D. 비밀번호 해시는 인증 처리만 R. 클라이언트·운영 SQL 직접 접근 없음 |
| 32 private.auth_sessions | – | – | 인증 처리 RIUD(로그인·재확인 시각·마지막 활동·로그아웃·재사용 폐기), 검사 R 매 요청, 기기 정리 R, 31 삭제 연쇄, 만료 정리 RD·결과 보존 판정 R |
| 33 private.auth_refresh_tokens | – | – | 인증 처리 RIU(발급·회전), 재사용 감지 시 32 삭제 연쇄, 만료 정리 RD, 원문 없음 |
| 34 private.otp_challenges | – | – | 인증 처리 RIU(발송·찾기 미가입 거절 기록·시도·성공), 발송 7일 경과 정리 RD. 속도 제한 집계 R |
| 35 private.password_failures | – | – | 인증 처리 RIUD(비교 전 예약 I, 실패 확정 status와 성공 시 cleared_at만 U, 맞은 예약 D), 실패 7일 경과 정리 RD. 실패 제한 집계 R(예약 포함). 계정 존재와 무관하게 회원 번호·관리자 아이디로 별도 기록 |
| 36 private.phone_status_lookups | – | – | 공개 가입 여부 검사 시 전용 집계 RI. 매시 10분 24시간 경과분만 RD |
| 37 private.app_admins | – | – | 인증 함수 RI, 최초 발급과 자격 확인·부여 기간별 키 |
| 38 private.admin_memberships | – | – | 인증 함수 RIU, O3 활성 소속 R |
| 39 private.staff_events | – | R 허용 범위 | V19 계정 변경 성공만 인증 함수 RI. 이력 권한 코치에게는 대상 미표시. V27 활동 이력 조회 역할 2개의 R은 [아래](#v27-app) |
| 40 class_templates | – | RIUD 해당 C, 수업 관리 | [V34](#v34-app). 수정·삭제는 접수한 템플릿 하나만, 활동 이력은 이름만 R |

### 내부 정책의 동작별 조건

아래는 앞 표의 허용 동작에만 적용한다. R은 해당 목적에 필요한 행, D는 명시된 삭제 대상만 USING에 넣는다. I는 새 행, U는 전이 전과 후를 나눠 검사한다. 모든 저장에는 [04의 필수값·FK·CHECK](04-table-specification.md#rules)가 함께 적용된다. 한 역할이 여러 전이를 담당하면 가능한 전이의 합집합까지가 정책 범위다. 어느 기존 행과 새 행의 조합이 허용되는지는 함수에서 별도로 제한한다.

| 대상 | 기존 행 조건 | 저장 조건과 변경 제한 |
|---|---|---|
| 01~05 | 검사 역할은 식별·상태 열만, 권한 회수는 유효 A, 회원 삭제는 탈퇴 경로만 | 번호 변경은 change_phone 경로만. 가입은 U·확정 번호 고정, 수정은 용도별 열만. 약관과 가입 동의는 추가만. 새 A는 미회수, 회수 뒤에만 계정 FK 해제. 센터 id 유지 |
| 06~10 | 06 탈퇴 선별 SELECT USING은 member_id=N만, 탈퇴 DELETE USING은 member_id=N AND status='pending'. 결정·취소는 pending, 거절 카드 종료·회원 삭제는 표시 중 rejected. 07 검산 SELECT USING은 보존한 (C,J,N)과 세 키가 모두 일치할 때만. 연결 종료는 active, 탈퇴는 disconnected도 포함 | 새 신청은 pending, 결정 시 A와 시각 필수. 08은 승인 시 active, 해제 시 disconnected, 탈퇴 시 withdrawn의 N·순서·시각 조합 강제. 동의·사본·이력은 추가만 |
| 11~13 | 현재 C의 설정과 종류, 폐강은 미폐강만 | 설정·회차 허용 열 분리, 정원과 시각 순서 검사, 종류 추가만. C 이동 불가 |
| 14~16 | 등록 회원 조회·홀딩은 미회수 권, 취소·종료는 미취소 홀딩. 지난 상세 전용 R은 등록 C·본인 M·지난 노출 L의 confirmed B가 사용한 같은 C·M의 회수 P만 허용하며 이름만 반환. 복구·관리 조회는 회수 상태도 필요 | 발급 때 M과 허용 K 고정, 잔여·기간·홀딩 전후는 원장과 일치. 회원 홀딩 변경으로 P·소유자 교체 불가 |
| 17~20 | 승격은 waiting, 출석·수업 알림 표식은 confirmed, 취소는 대상 상태 일치 | 생성은 waiting 또는 confirmed, 승격은 confirmed, 취소·종료는 cancelled 또는 expired. C·M·L 고정. 사건·원장은 추가만. 20은 V38부터 접수한 공지 하나만 고치고, 지운 행은 다시 고치지 못한다 |
| 21~24 | 읽음은 30일 미만 미읽음, 정리는 만료 건. 기기 삭제는 본인 S 종료·제출 토큰 인계·본인 N·S의 토큰 변경 또는 reset=true 교체·소멸·확정 무효만. 해제 UPDATE USING은 21로 같은 N·F·C 일반 건을 확인한 pending·sending만. 해제 SELECT USING에는 같은 관계의 skipped·기한 NULL도 포함. 점유와 발송은 5절 상태별 제한 | 새 알림 미읽음, 읽음 후 시각 필수. 기기 삽입은 검증한 N·S와 제출 토큰만, 갱신은 동일 N·S·토큰의 reset=false에서 플랫폼·등록 시각만. 발송 생성 pending, 점유 sending에만 기한 필수, 해제 WITH CHECK는 같은 일반 건의 skipped와 lease_until NULL만, 종료 시 기한 제거. 준비 승인은 sending에서 NULL → 현 시도 번호만 허용 |
| 25~28, 31~35 | 참조 제거는 해당 신청 결과, 삭제는 탈퇴 관련 결과와 같은 거래의 Q만. 빌드 수정은 같은 플랫폼. 32·33 삭제는 해당 세션·계정만 | 결과 변경은 해당 참조 NULL만, updated_at은 자동 기록, 26 수정 금지. 빌드는 0 이상 최소 ≤ 최신. 33 회전은 used_at NULL → 시각만, 35 해제는 cleared_at NULL → 시각만 |
| 36 | 24시간 경과한 조회 행만 정리 | UPDATE 금지. 가입 여부와 전화번호·IP 원문을 넣을 열이 없다 |
| 37·38 | `gym_auth`는 자격과 소속을 조회하고 `gym_admin_grant`는 활성 소속만 조회한다 | 37은 미회수 자격만, 38은 활성 소속만 삽입한다. 38은 코치 active·permissions와 양쪽 역할의 version을 변경한다 |
| 39 | 해당 C의 활성 소속과 유효 A에 더해 최고 관리자 또는 history_read 검사 | 발급 주체·대상 소속·버전이 확인된 성공 한 건만 추가 |

<a id="calls"></a>

## 3. 호출별 EXECUTE와 소유자

### 경로 규칙

- api 함수 소유자는 테이블 권한이 없는 배포 전용 역할이다. 모두 SECURITY INVOKER다. 20의 열 조회와 private.can_read_announcement는 만들지 않았다([V33](#v33-app)). 비공개 check_actor는 검사 소유자로 01·04·08과 31·32의 최소 식별·상태 판정 열만 읽는다. 이 역할의 SELECT 정책에는 다시 검사 함수를 넣지 않는다. 자기 참조 재귀와 임의 U·S 조회를 막는다. 회원 조회 소유자는 정책 평가에 필요한 private USAGE와 현재 세션 판정 함수 EXECUTE만 검사 경로에서 받는다. 정책용 함수는 행의 식별자를 받아 거래 한정 설정값의 주체로 check_actor를 호출하고 일치 여부만 반환한다.
- **조회·즉시·변경**은 api의 얇은 invoker와 대응하는 private 진입점 양쪽의 정확한 서명에 EXECUTE가 필요하다. 모두 Spring 접속 역할에만 부여한다. 공개·회원·관리자 구분은 Spring의 엔드포인트 보호와 진입점이 함께 강제한다. 예를 들어 api.book_class → private.call_command이며 직접 후자를 불러도 같은 검사를 거친다. 시각·역할·주체를 인자로 받지 않는다. V19 직원 계정은 별도 api 래퍼 없이 위 전용 private 진입점만 호출한다.
- private 진입점은 원본·민감 열과 변경 권한을 호출자에게 주지 않기 위해 SECURITY DEFINER로 둔다. 소유자는 공개 번호 검사, 본인 조회, 등록 집계, 관리자 조회, 가입, 개인 변경, 조합, 접수, 실행, 각 서버 작업별로 분리한다. 공개용은 01.phone 존재 검사와 36 전용 집계만 가능하다. 조회용은 읽기 전용이다. 접수용은 검사와 26 추가만 가능하고 실행 권한을 갖지 않는다(원칙 유지). 조합 함수 소유자(`gym_command_entry`)는 표 권한 없이 접수 함수와 run_command만 부른다. run_command는 거래 한정 handoff 값과 Q가 맞을 때만 실행한다(동시성 단순화 결정 9).
- 내부 private·core는 상위 전용 소유자가 이미 필요한 권한을 가진 경우 invoker, 검사·업무별 권한을 분리할 때만 별도 소유자의 definer로 둔다. 아래 표에서 ‘전용’은 그 기능의 역할이 소유하는 definer, ‘상속’은 실행 문맥을 유지하는 invoker다. 상속 함수의 정의 소유자도 배포 전용이다. definer 안에서는 current_user가 소유자이므로 사용자 식별에 쓰지 않는다. 역할별 테이블 권한은 2절과 담당 함수의 실제 참조 교집합만 준다. 권 이력·발송 준비·신호 수신·복구·승인 순서·인원 집계·지난 권 이름·알림 생성·해제 중단은 서로 다른 전용 역할이다. 05에 없는 전용 함수 이름은 구현 후보로 둔다.
- 전 함수에 빈 search_path를 고정하고 스키마를 붙여 테이블·함수·타입을 참조한다. 신뢰한 내장 연산만 사용한다. 동적 객체명·사용자 지정 정렬식·임의 SQL·예상 밖 오버로드와 기본 인자를 막는다. 입력은 [05의 필수 타입·허용 키](05-database-functions.md#contract)로 한정하고 출력은 명시 열만 조립한다. [PostgreSQL 함수 보안](https://www.postgresql.org/docs/current/sql-createfunction.html)을 따른다.

### 03 9.1의 대표 호출 54개

같은 행의 호출은 같은 주체와 경로다. 번호는 대조 순서다. 즉시와 변경 모두 한 거래이고, 변경은 실행 통로를 거친다(전환 전의 ‘접수’). 변경은 원래 요청 키 R이 필수다. 관리자 센터 업무는 C가 필수이며 다른 호출도 경로상 생략된 C를 실제 부모에서 결정한다. [센터 정지 중](#app-admin)(V25)에는 아래 일반 권한을 해당 C의 허용 범위로 좁힌다.

| 번호 | 호출 | 주체·경로 | 추가 제한 |
|---|---|---|---|
| 01 | is_registered | 공개 조회 | 형식·조회 한도 검사 후 참·거짓만. 거절 시 PHONE_STATUS_RATE_LIMITED |
| 02 | signup_status | 인증 조회 | 자기 01 존재만 |
| 03 | complete_signup | 인증 즉시 | 1절 가입 조건, 완료 중복은 신규 생성 금지 |
| 04 | update_profile | 회원 즉시 | 프로필 세 값만, 생일 정정도 나이 확인 |
| 05 | search_centers | 회원 조회 | 최고 관리자를 발급한 센터의 기본 정보와 내 신청·등록 상태 |
| 06~08 | request_join, cancel_join, delete_rejected_join | 회원 접수 | 본인 C·신청 J와 해당 상태 |
| 09 | list_my_centers | 회원 조회 | active와 pending·표시 거절 카드, 본인 30일 미만 미읽음 여부를 active 센터별 일반 알림과 전역 예외로 나눠 집계. active가 없어도 서버 D(today) 포함 |
| 10 | reorder_centers | 회원 즉시 | 본인 active 전체의 순열 |
| 11 | preview_disconnect | 등록 조회 | 본인 취소·복구·유지 예상만 |
| 12 | disconnect_center | 등록 접수 | 자기 M만 |
| 13~14 | list_classes, get_class_options | 등록 조회 | 노출 L, 인원·내 순위 숫자만, 내 권별 사유. 지난 상세만 회수권 이름 예외. 14는 asOf·본인 미회수 실사용 P와 유효 대기의 waitingPass만 추가 |
| 15~16 | get_calendar, list_my_bookings | 등록 조회 | 본인 확정·유효 대기와 출석, 취소 제외 |
| 17~18 | list_passes, get_pass_history | 등록 조회 | 회수권 제외, 타인·관리자 설명 차단. 이력 전용 소유자만 아래 관련 수업 연결 허용. 17은 카드와 별도로 본인 미회수 P의 예정·진행 manageableHolds만 제공 |
| 19~21 | create_hold, cancel_hold, end_hold | 등록 접수 | 본인 미회수 P·해당 H의 상태 |
| 22~23 | book_class, cancel_booking | 등록 접수 | 자기 권 신규·자기 확정만 취소 |
| 24~25 | join_waitlist, cancel_wait | 등록 접수 | 만석·대기 가능, 자기 유효 대기만 취소 |
| 26~27 | list_announcements, get_announcement / list_center_announcements, get_center_announcement | 등록 조회 / 관리자 조회([V33](#v33-app)) | C 일치, 상세 G 일치. 회원은 운영 중인 C만 |
| 28 | list_notifications | 회원 조회 | 5절 표시 범위 |
| 29~30 | mark_read, mark_all_read | 회원 즉시 | 같은 표시 범위, 기존 읽음 유지 |
| 31 | set_push_preferences | 회원 즉시 | 전체와 허용 종류별 설정만 |
| 32~33 | register_device, remove_device | 회원 즉시 | 서버가 결정한 N·S, 종료 예외는 5절. 33 remove_device는 앱이 따로 부르지 않고 E1(로그아웃)이 같은 거래에서 실행한다([07 대응표](07-api-specification.md)) |
| 34 | request_withdrawal | 회원 접수 | 같은 세션의 최근 비밀번호 확인, 한 거래로 정리와 계정·세션 삭제 |
| 35 | list_link_candidates | 관리자 조회 | 해당 C의 pending J, 선택용 정보만. 후보 경로 mode와 X3와 같은 불투명 profileVersion 포함 |
| 36~38 | approve_join, reject_join, admin_disconnect | 관리자 접수 | 36·37 신청 관리와 해당 신청·동의, 38 최고 관리자와 active M |
| 39~42, TM2~4 | update_center_settings, create_class_type, create_class, update_class, create·update·delete_class_template | 관리자 접수 | 39 최고 관리자, 40·41·TM2~4 수업 관리와 소속 C·K·L, 정원 변경 분리. 39·41·42는 O2와 같이 알림 최소 1분 전 강제 |
| 43~44 | change_capacity, cancel_class | 관리자 접수 | 43 최고 관리자, 44 수업 관리. 유효 인원·폐강 가능 시각 재검사 |
| 45~49 | issue_pass, revoke_pass, change_pass_end, adjust_uses, admin_cancel_hold | 관리자 접수 | 45·46 수강권 관리, 47~49 최고 관리자. C·M·P·H 확인, 발급 A가 달라도 같은 C의 권만 |
| Y10 | admin_create_hold | 관리자 접수 | 수강권 관리([V32](#v32-app)). 같은 C의 권·active 회원·미회수 확인 뒤 19와 같은 판정 |
| 50~53 | admin_book, admin_cancel_booking, admin_cancel_wait, set_attendance | 관리자 접수 | 50·52 최고 관리자, 51 예약 관리와 확정 대상·경고·사유 재검사. 53은 출석 체크 권한([V29](#v29-app)) |
| 54, 공지 수정·삭제 | publish_announcement, update_announcement, delete_announcement([V38](#v38-app)) | 관리자 접수 | 해당 C의 게시와 active 수신자만. 수정·삭제는 해당 C의 G 하나만이고 21은 건드리지 않는다 |

[PASS-09](../foundation/02-requirements.md)의 사용·복구 이력은 get_pass_history와 list_passes의 이력 반환 부분에만 2절의 전용 정책을 적용한다. 요청 P(목록은 해당 C의 허용 P별)에서 19를 entry_no 역순으로 읽고 debit·refund만 17의 연결·상태 열을 거쳐 13의 제목·시작·종료 시각을 붙인다. 17의 취소 사유·출석·순번은 읽지 않는다. 미노출 L이면 원장 일시·증감만 유지한다. adjust는 예약 연결 없이 ‘센터 조정’으로 표시한다. 일정·내 예약에는 취소 B를 넣지 않는다.

### 05 추가 호출

| 호출 | 주체·경로 | 허용 범위 |
|---|---|---|
| app_versions | 공개 테이블 SELECT | 28의 플랫폼별 네 열. 함수 EXECUTE 없음 |
| get_profile | 회원 조회 | 본인 프로필·번호·로그인 수단([V26](#v26-app)). 전체·종류별 설정은 31과 함께 더한다 |
| list_join_requests, get_approved_link | 신청 관리 | pending의 J·requestedAt·동의 여부·현재 프로필과 번호·profileVersion, approved J는 이력 대조 후 M만 |
| get_center_member | 회원 조회 | 현재 또는 종료 프로필·today·예약 제목과 일시·상태·출석. 수강권 조회에 passes와 P, 일정 조회에 L, 예약 관리에 B와 확정 대조·경고·사유 조건을 추가한다 |
| get_class_roster | 명단 조회 | 해당 C·L·K·시각과 확정·유효 대기 B·M·이름·상태·순번·출석. 예약 관리가 허용된 확정 건에만 대조값을 추가한다. P·연락처·생년월일 제외 |
| get_command_result | 회원 또는 관리자 결과 확인(X8) | 현재 권한과 주체·동작·R·원 C·인자 해시 대조. 06~08은 가입 회원, 22~25는 현재 등록, 센터 관리자는 현재 A와 원 업무 권한, 12만 결과가 있으면 등록 없이 확인(사용자 결정 2026-12-21). 03·탈퇴 제외. 전환 전의 process_command(X7)는 폐기 |
| staff_read, admin_centers | V19 일반 관리자 조회 | 본인 Y3, 앱 관리자 고유 조회, 소속 최고 관리자 코치 조회와 이력 권한별 열 제한은 [직원 계약](07-api-specification.md#staff-accounts)을 따른다 |
| staff_command, staff_result | V19 계정 관리 변경과 X8 | 37 자격 ID 또는 자기 C의 현재 A, 허용된 대상과 입력을 대조한다. 임시값은 발급·초기화·재활성화의 최초 성공 응답에서만 제공하고 중복 반환·X8은 대상 U만 준다 |

### 내부 실행 목록

아래 함수에는 앱·웹·일반 서버 로그인의 EXECUTE가 없다. 트리거 설치와 정책 평가를 제외하고 호출자 열의 상위 함수 소유자에게만 부여한다. 내부 X는 검증한 주체 종류·N·A·U·S·C·R·t다. core.book_class 등 동명 업무 함수도 해당 즉시 처리 또는 실행 분기만 호출하며 사용자가 인증 주체·시스템 플래그를 선택하지 못한다. core.check_booking의 판정 mode와 제외 B는 내부에서만 정한다. approve_join의 mode는 관리자가 4절의 허용 선택지에서 제출하고 서버가 다시 대조한다.

| 함수 | 호출자·실행 권한 | 경계 |
|---|---|---|
| private.check_actor | 정책 판정 함수·보호 진입점·실행·수신 판정, 검사 전용 | 1절 판정. 외부에는 검사 자료 미반환 |
| private.class_counts | 등록 수업 조회·화면 판정, 인원 집계 전용 | 2절 집계 정책과 요청 L을 함께 검사. 13의 C·L·노출·마감과 17의 C·L·M·상태·wait_no 등 계산 열만 읽어 확정 수·유효 대기 수·내 순위만 반환. 타인 B·M·P와 원순번 미반환 |
| private.past_pass_name | get_class_options의 지난 상세 분기, 이름 전용 | 13·17의 등록·노출·시각·본인 확정 검사 후 B에서 P를 결정. 14 SELECT USING도 같은 관계를 검사하며 조인·회수 판정 열과 name만 읽음 |
| private.max_active_order | approve_join 실행 분기, 순서 전용 | 01 잠금 후 신청에서 확정한 N만 인자로 받음. 08의 member_id·status·sort_order만 SELECT, USING은 active, 고정 쿼리는 member_id=N의 전 센터 최대값 하나만 반환 |
| private.call_command, private.call_system_command | 변경 진입점·예약 작업 진입점, 조합 전용(`gym_command_entry`) | Spring 주입 t를 인자로 받음(사용자 결정 2026-12-20), 접수 함수와 run_command만 호출, 일시 실패는 저장점 없이 오류로 거래 전체 롤백(Spring이 TEMPORARILY_UNAVAILABLE 봉투로 변환) |
| private.accept_command, private.accept_system | 조합 함수, 접수 전용 | 고정 동작·허용 인자만 26에 저장 |
| private.run_command | 조합 함수만, 실행 전용(`gym_command_exec`) | handoff 값과 Q 대조 후 비움, 주체 재검증 또는 system 분기 대조, 같은 거래에서 실행과 26 삭제 |
| private.withdrawal_centers | 탈퇴 실행 분기만, 선별 전용 | U·01 잠금 뒤 검증된 N으로 06의 member_id·center_id만 SELECT. 상태·카드 표시 여부와 무관하게 본인 C의 중복을 제거해 내부에만 전달. 변경 권한 없음 |
| private.resolve_result | 즉시·실행·결과 조회, 상속 | 주체별 키와 해시 조회, 이전 결과는 현재 보이는 참조만 |
| private.lock_namespace, private.account_lock_key, private.lock_account, private.hash_lock_key | 계정 잠금이 필요한 소유자(`gym_signup`, `gym_command_exec`, 번호 변경·정리 소유자)와 인증 함수 소유자 `gym_auth`(번호·IP 잠금, `hash_lock_key`는 IP 해시 앞 4바이트 키)만 EXECUTE, SECURITY INVOKER, 소유 `gym_deploy` | [05 계정 잠금 규약](05-database-functions.md#order)의 이름 공간·키 계산과 `pg_advisory_xact_lock`만. `lock_account(NULL)`은 잠그지 않고 넘어가지 않도록 22004 오류. X 없음 |
| private.request_actor | 진입점, 상속 | 거래 한정 설정값에서 U·S를 읽고 형식을 검사. 값이 없으면 거절(결정 D3). 전환 전의 `request.jwt` 읽기를 대체 |
| core.check_terms | 가입·신청, 상속 | 동의 종류·적용 버전 확인 |
| core.erase_join | cancel_join·delete_rejected_join·탈퇴 pending 정리, 상속 | 실행 역할이 06의 C·J·N·예상 상태와 거절 표시 조건을 재검사하고 07의 같은 세 키만 삭제 전후에 읽는다. 내부 삭제 수만 반환 |
| core.disconnect | 해제·탈퇴, 상속 | 대상 N과 M 일치, 본인 알림 억제. V8은 해제 12·38만 부르고 탈퇴 34는 `request_withdrawal`이 같은 정리(`core.close_member_bookings`)를 직접 부른다 |
| core.close_member_bookings | 해제·탈퇴의 예약·대기 정리(V6), 상속 | 08이 이미 끝난 M만. 같은 거래 26 행의 C 범위에서 마감 대기·본인 대기·마감 전 확정을 정리하고 원래 권에 복구한다. 빈자리 승격은 [센터 상태](05-database-functions.md#app-admin)에 따른다 |
| private.close_withdrawn_bookings | 탈퇴 34만(EXECUTE `gym_withdrawal`), 실행 전용(`gym_command_exec`) 정의자 | 같은 거래에 다른 26 행이 없을 때만(V7부터 현재 거래가 만든 행만 대조해, 다른 거래가 남긴 행은 막지 않음) C의 system 문맥 행(`withdrawal_cleanup`)을 넣고 위 정리 뒤 지운다. 25 없음 |
| core.check_booking | 화면 판정·예약·승격, 상속 | 읽기만, 호출부가 mode와 제외 B 확정 |
| core.close_bookings, core.promote_waitlist | 취소·일괄 정리·정원 변경 등 05 허용 분기, 상속 | 원인 거래 안에서만 자동 처리. [정지 중](#app-admin) 마감 정리는 유지하고 자동 승격은 중단 |
| core.record_booking_event, core.apply_ledger, core.refresh_exhaustion | 해당 예약·권 변경, 상속 | 전후 값·델타·순번 검사, 임의 보정 금지 |
| core.notify, core.remind_classes, core.remind_passes | 업무·예약 작업의 알림 생성 전용 | 5절의 원인·수신자·중복 검사, 21과 수업 알림 표식만. 토큰 접근 금지. 24는 V37의 21 트리거가 `gym_push_create`로 만든다 |
| private.skip_disconnected_push | 회원·관리자 core.disconnect의 해제 분기, 중단 전용 | 5절의 21 대조, 23 잠금, 24 전후 행 SELECT와 조건부 중단만. 점유·준비·결과·삭제 불가. V37에서 만들어 해제 분기에 이었다 |

선별·검산 정책은 함수 인자를 직접 볼 수 없으므로 [함수 SET과 SET LOCAL](https://www.postgresql.org/docs/current/sql-createfunction.html)을 쓰는 방안을 둔다. private.withdrawal_centers와 core.erase_join은 각자 전용 설정을 진입 시 빈 값으로 덮고, 검증 뒤 각각 N 또는 (원동작,C,J,N)을 함수 안에서만 SET LOCAL로 고정한다. 외부 설정을 신뢰하지 않으며 빈 값·누락·형식 오류는 차단한다. 각 조회 직전에 설정과 함수 지역 변수의 일치를 확인하고 다르면 거래를 중단한다. SELECT USING과 고정 조회 조건에 같은 키를 적용한다. 06 DELETE USING도 고정한 C·J·N과 원동작을 검사해 탈퇴·취소는 pending, delete_rejected_join만 표시 중 rejected를 허용한다. 07 검산 중에는 다른 SELECT 정책이 OR로 범위를 열지 않도록 관리자 동의 확인 역할을 분리한다. 호출 중 외부 SQL 실행을 막고 종료 시 설정을 복원한다.

### 번호 변경

- 전환 전에는 Supabase Auth의 확정 번호를 01에 옮기려고 auth.users 트리거(`sync_confirmed_phone`)와 실행 소유자 `gym_phone_sync`, 잠금 대기 2초 실패 처리를 두었다. 31이 우리 표가 되면서 이 트리거·역할·정책(`members_phone_sync_*`)은 폐기했다([전환 결정](spring-migration-decision.md) 6절).
- 번호 변경은 change_phone 소유자(`gym_phone_change`, V3)가 A6 진입 함수(`gym_auth`의 `private.auth_change_phone`)의 인증번호 확인과 같은 거래에서 U 계정 잠금 → 31·32·01 재조회와 최근 비밀번호 확인(10분) → 새 번호 점유 검사 → 31.phone과 01.phone 갱신 순으로 처리한다. 점유는 인증번호가 맞은 요청에만 알리고, 틀린 인증번호의 응답은 점유 여부와 무관하게 같다([V26](#v26-app)). 소유자는 31·01의 phone과 식별 열만 SELECT·UPDATE하고, 01 정책은 계정 연결 행과 정규화 번호 형식(`^8210[0-9]{8}$`)을 WITH CHECK로 요구한다. 형식·고유 충돌은 전체 롤백이다.

### 운영과 서버 진입점

운영 담당별로 표의 전용 진입점만 허용한다. S2·S3·S5는 위 역할 표의 `gym_app`과 기능별 제한된 소유자를 사용한다. 선별 함수는 후보 식별자만 넘긴다. 발송 작업자의 실행 권한은 [V37](#v37-app)에 있다.

| 실행 주체 | 함수 또는 전용 동작 | 제한 |
|---|---|---|
| 약관·센터·배포 운영 담당별 | publish_terms / provision_center, edit_center / release_version | 각 담당 묶음만, 센터 생성은 설정과 동시, 버전은 플랫폼별 확인. 약관 공개 사이트 W의 배포 권한도 약관 운영 담당(O1)만 가진다. W 게시 파일은 삭제하지 않고 새 항목은 `confirmed: false`로만 추가하며 확정 항목은 수정하지 않는다. 미확정 항목은 철회(DB 행이 없을 때)와 확정(DB 행과 일치할 때)만 허용한다. 배포 직전에 직전 배포본과 manifest·HTML의 sha256을 대조해 위반이면 배포를 막는다([호스팅 결정](terms-site-hosting.md) 4.2) |
| 약관 대조 작업(CI) | 02의 대조 열만 반환하는 terms 읽기 전용 함수(이름 미정) | W·DB 대조와 게시 마감 점검에만 쓴다. 02의 id·kind·version·document_url·effective_at 읽기 외 권한이 없다. 쓰기·다른 표 접근 없음 |
| 권한 운영 담당 | grant_admin, revoke_admin | 동일 소속 O3. 운영 역할은 웹 사용자에게 위임하지 않는다. 앱 관리자 최초 생성·단독 복구는 gym_op_bootstrap만, 센터 계정 발급·초기화는 웹 전용 staff_command에서만 내부 함수 호출 |
| 센터 예약 작업(@Scheduled + ShedLock) | due_centers, call_system_command(t, expire_waits / remind_classes / remind_passes, C) | C별 한 거래. 마감·예고만, 회원·관리자 대리 인자 없음 |
| 정리 작업 | prune_notifications, prune_command_results, prune_auth | 실행 통로 밖에서 보관 기한과 원 세션 소멸 재검사. 기기는 세션 삭제 시 연쇄 삭제 |
| 미완료 정리 작업 | incomplete_accounts, cleanup_incomplete | 운영 경계와 관리자 계정 제외 확인, 같은 거래에서 31 삭제 |
| 발송 작업자 | claim_push, prepare_push, finish_push | 점유·준비·결과별 소유자 분리. 준비만 대상 01.id·push_enabled와 23.token 읽기, 21 본문 금지 |
| 수신 경로(E6·E7) | private.read_push, private.resume_push | Spring이 검증한 U·S와 앱의 필수 V를 현 등록과 대조하고 read_push는 참조의 V도 대조한 후 각각 대상 01.id·push_enabled, 23 비토큰 열과 21 표시 정보 등 5절의 최소 열만 조회, X 직접 입력 없음 |

전환 전의 예약 실행기(drain_commands), 탈퇴 Edge(execute_withdrawal), Auth 삭제 Edge(claim·finish_account_deletion), 종료 Edge(확인증·local 종료·S 부재 확인), Spring 전용 서버 진입점(book_from_server)은 모두 폐기했다. 탈퇴와 로그아웃은 회원 요청 한 거래로 처리하고, Spring은 이제 유일한 서버다.

<a id="change"></a>

## 4. 권한 변경과 거래 경계

### 재검사와 실패

1. 조회는 주 DB의 같은 문장 스냅샷에서 권한과 결과를 계산한다. 회수 커밋 뒤 시작한 요청에는 새 권한이 적용된다. 이미 반환한 정보나 먼저 시작한 조회를 소급 취소할 수 없으므로 계정·센터·세션이 바뀌면 진행 중 응답을 버리고 해당 캐시를 지운다.
2. 판정 시각 t는 Spring이 주입한 `Clock`에서 DB 호출 전에 읽어 변경 진입점 인자로 넘긴다(사용자 결정 2026-12-20, 운영 서버 시계는 NTP로 맞추는 것을 전제). 이 인자를 줄 수 있는 호출자는 EXECUTE를 가진 `gym_app`(Spring)뿐이고, Spring을 거치지 않는 운영 O2·O3만 첫 동작에서 DB 시각을 잡는다. 얇은 래퍼에서 인가 조회를 선행하지 않는다. 실행 통로의 진입점은 주체·대상·형태를 검사한 뒤 26 문맥 행에 Q와 U·S·N 또는 A(앱 관리자 전환 후에는 37의 자격 ID도 포함)·C·R·최소 인자를 넣는다. 앱·관리자 웹은 시각을 보낼 수 없다. 시스템은 고정 작업명과 서버 R만 사용한다. t는 마감 기준이며 권한을 예약하지 않는다.
3. [05 실행 순서](05-database-functions.md#order)대로 같은 거래에서 요청 키 → U(계정 advisory) → 관련 01 → 05 순으로 잠근다. 같은 종류는 UUID 순이다. 가입은 N이 없어 01 삽입과 U부터, 즉시 변경은 실행 통로 없이 해당 잠금만 쓴다. 05 이후 새 회원 쓰기 잠금을 잡지 않는다. READ COMMITTED 새 문장으로 세션·현재 권한(센터 A 또는 앱 관리자 자격)·연결·부모와 가변 상태를 재검사한다. 시각이 오래된 스냅샷을 재사용하지 않는다. 로그아웃·탈퇴도 같은 DB 거래라 외부 종료와의 경합은 없다. V19의 직원 변경도 26 없이 요청 키, 기존 U 오름차순, 발급자 S, C를 잠그고 재검사한다.
4. 회수는 U·05를 같은 순서로 잡고 해당 A에 revoked_at을 기록한다. 회수가 먼저면 기존 접근 토큰도 그 C의 관리자 권한을 잃는다. 재부여는 새 A라 옛 결과를 가져오지 못한다. 회수는 다른 C의 권한 행과 독립 회원 자격에 영향을 주지 않는다. V17부터 일반 소속은 U당 한 센터다. 행위자 이력은 지우지 않는다.
5. 권한이 없으면 상태·FK·충돌 상세를 먼저 노출하지 않는다. 세션 무효는 SESSION_INVALID, 가입 전은 SIGNUP_INCOMPLETE, 범위 밖 단건은 ACCESS_DENIED, 목록은 범위 밖 행 제외다. 확인 장애는 확정 무효로 보지 않는다. X8 22·24는 미노출과 없는 회차 모두 과거 결과와 무관하게 ACCESS_DENIED다.
6. 유효 주체의 같은 키·다른 입력은 REQUEST_CONFLICT, 같은 입력은 기존 코드와 현재 허용 참조만 반환한다. 최종 업무 거절은 사전 정리와 26 행을 포함해 거래 전체를 롤백하고 25에 거절 코드를 남기지 않는다. 그래서 같은 키의 재전송은 기존 결과 없이 새 t로 다시 판정한다(사용자 결정 2026-12-20). 성공한 회원·관리자 변경만 25를 기록하고 26 행은 같은 거래에서 지운다. 시스템은 상태·사건 키·원장으로, 탈퇴는 계정 소멸로 중복을 막으며 성공·거절 모두 25를 새로 만들지 않는다. N 생성 전 가입 거절에도 25를 만들지 않는다. 잠금 대기 초과·교착·직렬화 실패는 저장점 없이 오류 그대로 거래 전체를 롤백해 효과가 없고, Spring이 TEMPORARILY_UNAVAILABLE로 바꿔 반환한다. 서버는 자동 재시도하지 않으며 앱이 같은 키로 재시도하면 새 t로 판정한다(동시성 단순화 결정 4). 작업자에게 광범위한 모니터링 권한을 주어 해결하지 않는다.

### 센터와 자료의 수명

- 신청자는 C와 현재 제공 동의를 함께 등록한다. 거절 즉시 관리자 신청 프로필 접근을 닫는다. 회원은 본인의 pending만 취소하고 delete_rejected_join으로 본인의 표시 중 rejected만 삭제한다. 탈퇴는 본인 pending만 삭제한다. 복원용 증빙을 복제하지 않는다. 재신청 성공 시 이전 거절 카드 표시를 끝내고 새 신청이 사라져도 되살리지 않는다.
- 세 경로 모두 잠금 뒤 core.erase_join에서 06 한 건을 검증하고 C·J·N을 고정한다. [07의 PK와 FK](04-table-specification.md#s7)는 동의 누락을 막지 못한다. (center_id,request_id,subject_id)=(C,J,N)인 07 한 건 확인 → 같은 조건과 상태·표시 요건으로 06 한 건 삭제 → [FK 연쇄 삭제](https://www.postgresql.org/docs/current/ddl-constraints.html) 후 새 문장으로 같은 07 범위가 0건인지 확인 → 25의 신청 참조를 비운다. 사후에도 고정한 키를 대조하고 06을 다시 참조하지 않는다. 범위 유실·건수 불일치는 전체 거래를 되돌린다. 07 직접 삭제와 검산 자료 외부 반환은 금지한다.
- 승인 직전에 C·J·N·동의·현재 프로필·후보와 최신 사본 id로 불투명 review를 재계산한다. 같은 C·N의 disconnected면 번호와 무관하게 그 M에 reconnect한다. 없으면 withdrawn M별 최대 snapshot_no 한 건에서만 번호를 대조한다. 후보별 M·사본 id·공백 제거 이름과 생일의 일치 여부만 표시한다. 후보가 있으면 명시 확인 후 new 또는 한 건 restore, 없으면 new다. 변경된 후보는 STATE_CHANGED다. 해당 N의 01과 대상 05를 순서대로 잠근 뒤 재검사를 마치고 08을 쓰기 직전 private.max_active_order를 호출한다. new·reconnect·restore 모두 전체 active 최대+1(없으면 1)을 쓴다. 관리자에게 최대값·타 센터 행·순서를 반환하지 않으며 소속 C 밖의 변경 권한도 없다. 승인·연결·이력·알림은 함께 커밋한다. 전화번호만으로 자동 연결하지 않는다.
- active면 관리자는 01 현재값을 보고 종료 뒤에는 09 최신 사본만 본다. 회원에게 후보 존재와 사본을 숨긴다. 해제 시 N을 유지하고 active 접근은 즉시 닫는다. 관리자에게 기존 권 변경·회수, 남은 예약 취소·출석은 허용한다. 신규 발급·대리 예약은 등록이 필요하다. 해제·탈퇴는 마감 전 취소·복구, 마감 뒤 확정 유지와 대기 종료를 적용한다. 본인의 건별 알림은 사전 정리부터 억제하며 관리자 해제만 요약을 보낸다.
- 인계 후 권·출석 등은 M을 따라가고 03·07의 당시 subject_id, 이전 09·10은 바꾸지 않는다. 이전 계정의 21~25는 인계하지 않는다. 권 회수 뒤 회원에게는 현재 등록 C·M에서 지난 노출 회차의 본인 confirmed B가 사용한 같은 C·M의 P 이름만 상세에서 허용한다. 본인 수업 시간 충돌에는 자기 일정 제목만 준다. 대리 예약은 오픈·마감·정원만 예외다. 같은 C·M·노출·미폐강·충돌·권 종류·기간·홀딩·잔여를 재검사한다. 과거 대리는 당시 기간을 적용한다. 센터 직원의 예약 대리 취소는 수업 종료 시점부터, [앱 관리자의 대리 취소](#app-admin)는 항상 사유가 필수다.
- 탈퇴에는 같은 세션의 최근 비밀번호 확인(5분 이내, [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기))이 필요하다. 한 거래에서 U와 본인 01을 잠근 뒤 private.withdrawal_centers가 찾은 06의 모든 C와 관련 08·04의 C를 합쳐 중복 없이 UUID 오름차순으로 05를 잠근다. active에만 사본을 추가하고 끊긴 M까지 withdrawn으로 바꾸며 N·순서를 비운다. pending마다 위 삭제 검산을 거치고 approved와 모든 rejected는 01 삭제로 회원 FK만 해제한다. 관련 A 회수·계정 FK 해제, N·관련 A의 25 삭제, 01과 종속 21~24 삭제, 31 삭제와 32·33 연쇄가 한 거래다(동시성 단순화 결정 5). 이 커밋부터 모든 폰을 막는다. 결과 조회 대신 계정·세션으로 확인한다.
- 미완료 정리는 인증번호 유효 시간과 가입 허용 시간의 합보다 긴 1시간 유예(초과 시 대상)를 적용한다. 마지막 발송·로그인 중 확인되는 늦은 시각이 기준이며 둘 다 없으면 보류한다. U 잠금 후 member 계정·가입 부재·관리자 계정과 매핑 부재·활동을 재검사하고 같은 거래에서 31을 지운다. 새 번호 소유자를 대상으로 삼지 않는다.

<a id="session"></a>

## 5. 종료와 발송

### 로그아웃과 세션 폐기

세션은 32 행이고 접근 토큰은 매 요청 그 행을 확인하므로, 행을 지우는 순간 남은 유효 기간과 상관없이 업무 접근이 막힌다(결정 D9).

1. 로그아웃은 한 거래에서 해당 N·S의 기기 전부와 종속 발송을 삭제하고 32의 S를 지운다(V3 `private.auth_logout`이 `private.remove_device`를 부른 뒤 세션 삭제. 23의 세션 FK가 연쇄 삭제라 아래 2의 세션 삭제도 그 세션의 기기를 같은 거래에서 지운다). 33은 연쇄로 사라진다. 미등록만 V=NULL을 허용하고 인계된 V는 건드리지 않는다. 실패하면 롤백하고 세션은 유지된다. 가입 전·관리자 전용 임시 로그인은 기기 처리 없이 세션만 지운다.
2. 갱신 토큰 재사용이 감지되면 그 세션을 지운다. 비밀번호 초기화(U17)는 그 계정의 세션을 모두 지운다. 회원 비밀번호 찾기 완료는 그 계정의 다른 세션을 모두 지우고 찾기를 한 세션만 남긴다(사용자 결정 2026-12-20). 탈퇴는 계정과 함께 모든 세션을 지운다.
3. 관리자 무활동은 32.last_active_at에서 센터 8시간·앱 1시간이다. 기한에 도달하면 세션을 삭제한다. 갱신 요청은 시각을 늘리지 않는다. 최초 변경은 제한 S를 종료하며 일반 본인 변경은 확인을 마친 S만 남긴다.
4. 비밀번호 재확인과 번호 변경은 같은 세션의 시각 기록으로 하므로(사용자 결정 2026-12-20) 세션이 바뀌지 않는다. 번호 변경은 비밀번호 확인 뒤 10분, 탈퇴는 5분 안에 해야 한다. 전환 전의 S1 → S2 → S3 교체 확인, 확인증, 외부 local 종료와 S 부재 확인 절차는 필요 없다. 다른 폰은 유지한다.

### 알림과 푸시

- 21은 생성 후 30일 미만 본인 건 중 선택한 active C 일반 건과 모든 C의 registration·disconnected만 허용한다. list_notifications에서 C 생략 시 전역 예외만 반환하고, 지정 시 active가 없으면 ACCESS_DENIED다. 모두 읽음도 동일하다. list_my_centers는 C 없이도 센터별 일반·전역 예외의 미읽음 여부만 집계한다. 재승인 후 유효한 기존 내역만 다시 보인다. 관리자에게 회원 알림·설정·토큰을 공개하지 않는다.
- 회원·관리자 해제 거래 안에서 중단 전용 역할이 21의 N·F·C·kind와 24의 N·F·status·lease_until을 대조한다. 해제 함수가 검증한 N·C를 고정해 21의 해당 일반 건만 읽고 registration·disconnected는 제외한다. 같은 N·F로 이 21과 연결된 24에 한해 중단 전용 SELECT USING은 pending·sending 또는 (skipped AND lease_until IS NULL)을 허용한다. UPDATE USING과 WHERE는 pending·sending만, WITH CHECK는 같은 관계의 skipped AND lease_until IS NULL만 허용한다. RETURNING 없이 status·lease_until만 쓰고 updated_at은 자동 기록한다. 해제 직후 active가 없어도 이 정리를 수행한다. 재연결로 24를 재생성하거나 재점유하지 않으며 늦은 발송 결과도 skipped를 덮지 못한다.
- 생성 전용 역할은 C 잠금 아래 사건별로 06 결정·08 연결과 수신자, 13 회차·17 예약, 14 권·16 홀딩·19 원장, 20 해당 G의 제목·요약에 필요한 본문 등 [05의 원인](05-database-functions.md#notify)에 필요한 식별·상태·본문 구성 열만 읽는다. 일반 건은 active와 현재 N, 해당 시 M까지 확인하고 승인·거절과 관리자 해제만 연결 예외다. 21에서 N·event_key 중복이면 기존 F만 반환한다. 기기 선정은 01.id·push_enabled, 22의 N·kind·enabled, 23의 N·S·V만 읽고 검사 전용 함수로 해당 N의 S 유효성을 확인한다. 23.token 조회·점유·발송·정리 권한은 없다.
- 21 생성과 24 추가는 업무 거래 안에서 처리한다. 전체와 종류별 설정(누락 true)이 모두 켜진 유효 S의 기기만 대상이다. OFF도 21은 남긴다. 수업 알림은 미폐강·확정·confirmed_at과 현재 approved_at 모두 remind_at 이하·시작 전을 확인한다. 시작 시각을 21.push_before에 복사한다. 삽입 직전 실제 시각과 DB 기본값으로 저장된 21.created_at 모두 push_before 미만이어야 한다. 저장 시각이 경계 이상이면 해당 B의 신규 21·표식·24만 원자적으로 롤백하고 0건 처리한다. 별도 삭제 권한은 주지 않는다. 생성 전용 역할은 해당 confirmed B의 NULL인 17.reminder_created_at만 새 21.created_at으로 한 번 갱신한다. 17.updated_at은 자동 기록하고 21 삭제 뒤에도 표식을 유지한다. 권 만료 알림은 active·미회수·종료 5일 전을 t와 삽입 직전 한국 날짜 양쪽에서 검사한다.
- [01의 기기당 토큰 한 건](../foundation/01-tech-stack.md)을 [05의 등록 절차](05-database-functions.md#notify)로 구체화한다. 토큰과 N·S 쌍은 각각 고유하다. 토큰·N·S 변경이나 reset=true이면 같은 N·S 또는 제출 토큰에 해당하는 이전 V와 24만 모두 삭제하고 한 거래에서 새 V 하나를 발급한다. 표시 이력만 유실돼도 reset=true다. 32와 X8은 검증한 S와 token·platform·reset을 함께 해시하고 유효 S의 25를 보존해 늦은 재시도로 인계를 되돌리지 않는다. 같은 토큰·N·S에서 기록이 유지된 정상 갱신(reset=false)만 V를 유지하고 등록 시각을 구별한다. 원문 토큰은 서버 발송 준비 외에 반환하지 않는다. 토큰 제출만으로 사용자 신원을 인정하지 않는다.
- prepare_push·private.read_push·private.resume_push의 각 소유자는 매 호출마다 24의 대상 N·F·V에 연결된 21의 N·F·C·kind·created_at(30일 미만)·push_before과 23의 N·S·V·registered_at을 대조한다. 검사 함수로 현재 S와 N의 유효성을 확인하고 일반 건은 08의 같은 N·C·active를 확인한다. 각자 이 N의 01.id·push_enabled와 해당 22의 N·kind·enabled만 읽어 전체 ON과 종류별 ON(22 누락만 ON)을 다시 요구한다. 생성 당시 판정을 재사용하지 않는다. 준비 단계에서만 수신 허용 시 23.token을 읽어 반환하고, 수신·복구만 검증된 U·S의 현재 N과 일치할 때 21의 title·body와 이동에 필요한 관련 참조·날짜를 추가로 읽는다. 수신·복구에는 토큰 권한이 없다.
- 점유는 도래 pending 또는 기한 지난 sending만 허용한다. 준비와 결과는 23 → 24 잠금 뒤 현 sending·시도 번호·미만료 기한을 확인한다. 불일치는 무변경이다. 점유마다 approved_attempt를 NULL로 초기화한다. 준비는 NULL인 경우만 허용하며 수신 허용 시 같은 조건으로 현 시도 번호를 원자적으로 기록한 한 건만 승인한다. 결과는 같은 승인 번호까지 필수다. 준비 시 N·F·V·S·등록 시각·세션·수명·연결·설정을 다시 보고 유효 점유 중 수신 불허만 skipped로 바꾼다. 24의 점유·승인·중단·결과 전이마다 updated_at은 자동 기록한다. 무효 토큰 응답은 같은 V·S·등록 시각만 삭제한다.
- 커밋 후 업체에는 자동 표시 없는 불투명 신호만 보낸다. 참조는 발송 id·V·S·등록 시각·만료에 묶는다. read_push는 앱이 제출한 현재 V가 참조·활성 등록·발송의 V와 모두 같고 검증한 U·S와 등록의 귀속, 참조의 S·등록 시각, 본문 관계 및 수신 조건이 모두 맞아야 한다. 불일치는 0건이다. sending도 가능하나 삭제·만료·skipped는 제외한다. resume_push는 같은 S·V에서 등록 갱신 전에 시도 이력이 있는 적격 건만 복구한다. 앱은 계정·세션 전환, 토큰 교체, V·표시 이력 유실 복구와 표시를 직렬화하고 이전 응답·캐시·표시를 폐기한다. 전환·교체·복구 중 E6·E7과 표시를 막고 새 V와 빈 표시 기록을 함께 확정한다. 표시 직전 요청 당시 U·S·V와 토큰이 현재와 같고 미표시일 때만 F별 한 번 동일 본문을 표시한다. 탭 시 목적지 권한도 재검사한다. 업체 수락만으로 실제 표시를 보장하지 않는다. 수업 시작 알림은 준비·업체 호출·수신·복귀 조회와 표시 직전마다 push_before 미만만 허용한다. 기존 내역은 유지하고 이미 보낸 신호 회수는 보장하지 않는다.

<a id="spring"></a>

## 6. 서버 비밀과 Spring Boot 이전

- 비노출 함수는 HTTP로 노출하지 않는다. Spring만 DB에 접속하고 작업별 함수 EXECUTE로 범위를 나눈다. DB 자격·접근 토큰 서명 키·인증번호 해시 비밀(IP 해시 겸용)·SMS 업체 키·푸시 업체 키·신호 암호화 키는 서버 비밀 저장소에 용도별로 격리하고 교체·폐기 경로를 시험한다. 로컬은 `.env`, 클라우드 비밀 저장소는 호스팅을 정할 때 확정한다(결정 D7).
- 갱신 토큰은 키 없는 SHA-256으로 해시하므로 따로 둘 비밀이 없다. 토큰 원문이 256비트 난수라 키 없이도 해시에서 원문을 찾을 수 없다(04 33).
- 앱·웹·Git·URL·예약 명령·오류에 비밀을 남기지 않는다. 로그는 동작·결과 코드·비식별 상관값과 처리 건수 위주로 제한한다. 본문·파라미터·토큰·인증번호·번호·이름·생일·성별·사본·동의 원문·기기 토큰·인계 검토 원문·기기 참조는 DB 오류와 외부 추적 도구까지 마스킹한다. 예외는 `local`·`test` 프로필의 가짜 SMS 발송기 하나로, 문자를 보내지 않는 대신 인증번호와 번호 뒤 4자리를 로그에 찍는다. 이 발송기는 그 두 프로필에서 설정을 켰을 때만 만들어지고 `prod`가 함께 켜지면 기동을 거부한다([01 9장](../foundation/01-tech-stack.md#개발-중-테스트)). 25·26에는 05가 정한 해시·참조·실행 최소 인자만 둔다. 운영 조회도 담당 범위로 제한한다.
- Spring Security는 요청마다 접근 토큰을 검증하고, 거래를 열어 검증한 U·S만 거래 한정 설정값으로 넘긴다(`set_config(…, true)`). DB는 회원 업무에 check_actor, 센터 업무에 business_actor, 직원 계정 관리에 staff_actor를 사용해 세션 표를 재검사한다. 연결 풀에 주체나 역할 상태를 남기지 않으며 값이 없으면 진입점이 거절한다. HTTP 본문의 주체를 전달하지 않는다. 공지도 V33부터 진입 함수가 같은 검사를 한다.
- 업무 로직을 Java로 옮길 때는 기능 하나씩 옮기고 같은 업무를 DB 함수와 Java가 동시에 갱신하지 않는다(결정 D1). 옮길 때마다 같은 요청 키·결과·오류 코드를 유지하고 4절의 거래 경계와 7절 시험을 다시 통과한다. 옮긴 기능의 이전 EXECUTE와 열 권한은 회수한다.

<a id="tests"></a>

## 7. 구현 후 검증 계획

[04 검증표](04-table-specification.md#tests)와 [05의 재현 순서](05-database-functions.md#tests)를 유지한다. 두 센터와 각 관리자·등록 회원·타 회원·미완료 계정·다른 폰을 준비한다. 권한 있는 대조군과 한 조건만 바꾼 거절군을 별도 연결에서 실행한다. 제3 연결로 커밋 전후 대상 행·이력·원장·알림·발송·25·26·31~39을 비교한다. 아래 ‘불변’은 업무 데이터 기준이다. 최종 거절은 4절대로 25를 포함해 효과 0건이며 조회는 모두 변경 0건이다. 권한 탐침은 실제 Spring 접속 역할과 실제 토큰으로 한다.

| 사례 | 주체와 조건 | 허용 결과와 거절 시 확인 |
|---|---|---|
| T01 | 인증번호 확인 미완료·회원·관리 전용, 나이 경계 | 만 14세 가입·동의 한 벌, 전날·관리 전용·낡은 약관은 생성 0. 미완료 검색·예약 거절, 찾기 중 미가입은 암호 불변. N 생성 전 거절은 25도 0. 갱신 토큰 재사용 시 세션 폐기, 인증번호 시도 상한 |
| T02 | 본인 취소와 같은 C 관리자 승인 경합 | 먼저 확정된 전이 한 번, 취소 선착은 연결 0, 승인 선착은 이력 한 건. 타 C 승인 불변. 타 센터 순서 7이 최대면 승인 순서는 8, 등록이 없으면 1. 타 센터 행·최대값 반환 0. |
| T03 | 본인 번호 변경·개명과 해제·재승인 | 31과 01의 번호가 함께 바뀜, 종료 중 관리자는 사본만, 재승인 후 같은 M의 현재값. 타인 수정 불변. 가입·번호 변경 경합 양 순서의 최신값 일치, 교착 0건, U 잠금 대기 초과 시 효과 0, 번호 충돌 시 롤백. 가입 시 두 공통 시각 일치, 번호 변경 시 phone과 자동 updated_at 외 불변, 잠금만으로 시각 변경 0. |
| T04 | 관리자에게 번호 일치 후보 둘 | 재확인한 한 M만 연결, 회원·타 C는 후보 비공개, 옛 review로 변경 0 |
| T05 | 등록 회원·관리자·종료 S | 자기 권과 소속 대리만 허용. 타인 P·타 C·로그아웃한 세션의 접근 토큰은 읽기·쓰기·신규 발송 0. 조회 역할에서 함수의 대상 필터 없이도 RLS가 타 N·타 M·등록이 필요한 자료의 미등록 C와 종료 S를 차단하고 정상 본인·검색·예외 알림은 재귀 없이 허용. |
| T06 | 두 등록 회원의 마지막 좌석 | 확정 하나, 다른 쪽 CLASS_FULL·잔여 불변. 타인 B 비공개. 집계 전용 경로만 타인 포함 인원·내 순위 계산. |
| T07 | 본인의 마지막 1회로 두 회차 경합 | 차감 한 번, 잔여 0. 다른 M으로 바꾼 권은 불변 |
| T08 | 같은 M의 다른 권과 겹친 시간 | 경계 접촉·타 C의 별도 적격 등록은 허용, 겹침은 TIME_CONFLICT·추가 0 |
| T09 | 회원 예약 마감 뒤 취소 마감 전 | 기존 대기 승격 가능, 신규 거절. 취소 마감부터 승격 0 |
| T10 | 취소 마감 뒤 예약 마감 전 회원과 관리자 | 소속 관리자 취소·대기 종료 뒤 신규 가능, 회원 직접 취소 불변 |
| T11 | 자동 승격 첫 후보 잔여 0 | 첫 대기 종료 후 다음 적격자 확정, 신규 추월·첫 후보 차감 0 |
| T12 | 회원이 승격 직후 옛 대기 취소 | 유효 대기만 취소, 승격 건은 STATE_CHANGED·확정과 차감 유지 |
| T13 | 소속 관리자 초과 예약과 두 취소 | 13/12에서 12/12는 승격 0, 11/12는 한 명. 타 C 정원 변경 불변. 소속 명단은 L·K·시각과 확정·유효 대기별 B·M·이름·상태·순번·출석을 반환한다. 예약 관리가 허용된 확정 건에만 대조값을 추가한다. 최고 관리자를 포함해 타 C·P·연락처·생년월일 노출 0. |
| T14 | 회원 5일 홀딩·관리자 연장·3일째 종료 | 미사용 2일만 복구, 재전송 중복 0. 충돌 예약이 있으면 전부 불변 |
| T15 | 관리자 회수·단축과 회원 홀딩 | 해당 기간 정리, 회수 후 회원 세 변경 모두 불변. 지난 상세의 이름 외 권 조회 거절. 같은 C·M의 지난 확정 B만 허용하고 타 M·미래·취소·대기·다른 P·이력·홀딩은 예외 0. |
| T16 | 회원·관리자 해제, 한도 0과 마감 양쪽 | 마감 전만 복구, 본인 건별 알림 0, 관리자 해제만 요약 하나. 해제 뒤 일반 조회 거절. 두 해제 모두 같은 N·C 일반 pending·sending만 skipped와 기한 NULL, 타 N·C·예외·완료 건 불변. RETURNING 없는 조건부 UPDATE 성공과 중단 전용 SELECT의 결과 행 가시성, 무관한 행 조회 0·skipped 재수정 0 확인. |
| T17 | 회원 비밀번호 재확인·탈퇴 | 재확인 5분 경과면 효과 0. 정상 탈퇴는 한 거래로 정리·전 폰 차단·계정 삭제. 탈퇴 결과 25 신규 0, 기존 관련 결과 삭제. 04·08 없이 거절 신청만 남은 C도 잠그고 표시 중·종료된 거절과 동의 모두 보존. 타 N의 신청만 있는 C는 선별 제외. 재전송은 SESSION_INVALID, 커밋 직후 같은 번호로 새 U·N 가입, 원 계정 영향 0건. |
| T18 | 계정·S 교체와 점유·신호·응답 경합 | 현 등록만 동일 본문 표시, 옛 V 복구·표시 0. 늦은 실패는 새 등록 불변, 다른 폰 유지. 같은 토큰·U·S의 표시 기록만 유실 시 reset=true로 기존 V·24를 폐기하고 늦은 E6와 두 번째 복귀 E7 모두 이전 표시 0건. 같은 U·S에서 T1/V1로 F 표시 후 T2로 교체하면 V1·종속 24만 사라지고 새 F의 해당 S 발송은 한 건이다. 교체 전에도 다른 V를 넣은 read_push는 0건이고 교체 후 옛 참조에 V1·V2 어느 쪽을 넣어도 0건이다. 교체 중·후 지연 응답과 반복 E7에서 F 재표시 0건, 타 기기 등록 삭제 거절을 확인한다. 24 생성 뒤 전체 OFF면 유효 점유 준비는 skipped·기한 NULL과 신호 0, 준비 승인 뒤 OFF면 read_push·resume_push 모두 0건. 21 유지, 계정 교체 뒤 옛 참조·V로 본문 0. 준비의 본문·수신과 복구의 토큰 조회 거절 |
| T19 | 회원이 같은 R로 HTTP 재시도 | 원 B와 차감·알림 한 번. 인자 변경은 충돌·불변 |
| T20 | 승격 중 예외 발생 | 전체 롤백·26 행 0건, 재실행 후 원장 합 일치. Spring 접속 역할의 내부 함수 직접 실행 불가 |
| T21 | 마감 직전 취소가 잠금 대기로 마감을 넘김 | t 기준 복구·승격 한 번, 마감 정리가 먼저면 승격 0, 정각·이후 진입과 오픈 전 신청 거절 |
| T22 | 해제 중 관리자 변경·수업 알림 작업 | 일반 생성·발송 0, 기준 시각 승인 대조군만 한 건. 직전 검사 통과 후 실제 created_at이 시작 정각 또는 이후이면 해당 예약의 신규 21·표식·24만 0건. 재승인 후 유효 내역·예외만 조회. 재연결 뒤 옛 중단 건 재생성·재점유·지연 표시와 늦은 결과 반영 0. 공지 G 검증 후 설정 OFF·무효 S는 24 생성 0, 유효 기기만 한 건씩. 생성 역할로 토큰 조회·발송 불가. 17 표식과 24 상태 전이는 허용 업무 열과 자동 updated_at만 변경. |
| T23 | 만료 예고 작업 반복·지연 | 적격 소진권 포함 한 번, 회수·해제·삽입 전 자정 경과·30일 뒤 복구는 생성 0. 시스템 작업 25 생성 0. |
| T24 | 본인 취소·표시 거절 삭제·탈퇴 pending 정리 | 각각 07 한 건 → 06 한 건 삭제 → 07 0건, 관련 25 참조·별도 증빙 없음. 이전 승인 보존. 타인·숨긴 거절·탈퇴 중 거절 삭제 불가. 동의 누락·키 불일치·삭제 후 잔존·범위 유실 시 전체 롤백. 외부 설정 주입으로 범위 확장 불가, 07 직접 삭제·검산 키 반환 불가 |
| T25 | 관리자 거절 후 회원 재신청 | 거절 즉시 프로필 차단, 새 신청 실패는 옛 카드 유지. 성공 뒤 삭제해도 옛 카드 복원 0, 독립 알림 유지 |
| T26 | 일괄 해제 뒤 경쟁 대기 | 먼저 확보한 회차 한 번만 차감, 다음 부적격 대기는 종료·다음 후보 승격. 앞사람이 차지하면 뒤 회차 확정 가능 |
| T27 | 개별 취소와 같은 시각 일괄 처리 | 개별 선착 우선, 일괄 동률은 작은 L부터. 입력 순서 조작으로 우선순위 변경 0 |
| T28 | 회원 조회 후 로그아웃, 같은 접근 토큰 재사용 | 로그아웃 커밋 뒤 조회·변경·등록·푸시·갱신 0, 롤백이면 세션 유지. 다른 폰 유지 |
| T29 | 회원 승격·취소·재신청과 옛 취소 재전송 | 승격은 같은 B, 재신청은 새 B. 옛 요청으로 새 B 변경·추가 복구 0. 본인 미회수 P의 옛 B 차감·복구에 같은 노출 수업이 재귀 없이 표시되고 일정에는 취소 0. 타 C·M·P·무관 B·미노출 L의 수업 정보와 adjust의 예약 연결 0 |
| T30 | 풀 지연·잠금 대기 초과·DB 재시작 | DB 진입 시각으로 마감, 진입 뒤 대기는 t 유지. 일시 실패는 효과 0, 재전송 후 누락·중복 0 |
| N12·N13 | `gym_app` 무주체 거래와 사용자 거래, 조합 역할 대조 | [05 허용표](05-database-functions.md#tests)대로 작업 진입점·선별·잠금 외 권한 확장 없음. 원본·31~39 직접 접근, run_command 직접 호출, 인계 위조, core 실행 모두 거절 |

### 실제 환경에서 별도로 확인할 항목

- 변경형 전체에서 INSERT 시 created_at=updated_at, UPDATE 시 created_at 유지와 DB 기록 시각 반영을 확인한다. 21 읽음·25 참조 제거도 포함한다. 추가형의 updated_at 부재, 공통 시각 임의 지정 거절과 잠금·0건 처리의 시각 불변을 확인한다.
- 역할별 실제 ACL·기본 ACL·소유자·상속·BYPASSRLS·FORCE·정책·함수 서명과 search_path를 카탈로그와 대조한다. 04의 표(01~28, 31~39)마다 네 동작을 직접 시도하고 허용 열 외 SELECT, RETURNING, upsert, 조인, 원표·뷰·private 직접 호출과 다른 스키마 경로를 검사한다. RLS가 행을 숨기는 경우와 권한 오류를 구별한다. 대체 객체·임시 테이블·오버로드로 실행 대상을 바꿀 수 없어야 한다.
- 3절의 대표 호출 54개와 추가 호출을 역할별로 반복한다. V17부터 센터마다 별도 관리자 계정을 사용한다. C1의 A만 회수하고 접수 직후·잠금 대기·재부여 후 각각 C1의 옛 A 거절과 C2의 권한 유지를 확인한다. 한 U에 C1·C2의 04 행이 함께 있는 경우는 기존 데이터에 대한 방어 시험으로만 다룬다. 38의 활성 소속과 다른 센터의 A로는 업무를 허용하지 않는다. 회원 자격과 관리자 권한이 겹친 데이터도 별도 방어 시험에서만 사용해 두 권한이 섞이지 않는지 본다. 미노출 수업·공지 본문·모두 읽음·타인 집계·토큰·로그까지 비교한다.
- 관리형 PostgreSQL이 정해지면(결정 D6) 그 환경에서 배포 거래의 SET 일시 허용, 백업 복원, 기본 권한 회수, advisory 순서, 잠금 대기·문장 시간 초과 값을 다시 시험한다(**D6 뒤 재확인**, Supabase 실측은 재검증 필요). 기존 미확정 동작을 권한 확대나 세션 검사 생략으로 대체하지 않는다. 허용한 예외는 배포 거래 안의 SET 일시 허용([배포 거래의 SET](#deploy-set))과 복원 작업 동안의 INHERIT·SET 일시 완화([백업 복원](#restore))뿐이다.
- 동시성은 N0~N16([05 10장](05-database-functions.md#tests))으로 확인한다. T18은 백그라운드·종료·복귀 실기기에서 동일 본문 전달과 계정 격리를 모두 확인한다. 실패하면 해당 전송 방식 채택을 보류한다.
- 최근 인증 허용 시간은 [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)에서 정했다. V21까지 관리자 로그인은 아이디 + 비밀번호다(U8). 앱 관리자의 [출시 전 인증과 기록](#app-admin)은 V35·36에서 구현했다. 번호 조회 제한은 V16에서 확정했다. N-20의 1년 보관 외 개인정보 보관과 파기·오인계 복구는 미정이다. 25 보관 최소 30일(기기 등록은 원 세션 소멸까지), 즉시 삭제 대상과 30일 알림 수명은 유지한다. 보존 자료는 기산일과 근거가 확정되기 전 일반 삭제 권한을 열지 않는다.

> 2026-12-20 Spring Boot 전환 결정과 동시성 단순화 결정 1~9에 맞춰 개정했다([결정 기록](spring-migration-decision.md)). 전환 전 원문은 `git show 51030d8:docs/backend/06-security.md`로 볼 수 있다.

<a id="v21-actor"></a>

### V21 앱 관리자 처리자와 센터 업무 이력

V21 시점의 기록이다. 이후 변경은 [V22](#v22-app)를 따른다. 당시 HTTP 77개와 일반 X8은 V20 범위였다. 내부 명령은 승인·거절, 수업 종류·회차 생성, 수강권 발급, 홀딩 취소, 대리 예약·대기 취소(36·37·40·41·45·49·50·52)만 허용한다. 별도 소속이나 04를 만들지 않는다. 사유·전후 값이 필요한 변경, 출석 실행, 이력 조회 확장과 외부 API 연결은 후속이다.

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

<a id="v22-app"></a>

### V22 앱 관리자의 센터 업무 18개와 X8

[V22](../../backend/src/main/resources/db/migration/V22__app_admin_center_business.sql)는 조회 X3·35·X4·X5·X6, 변경 36~38·40·41·45~52와 그 결과 확인을 연다. HTTP 경로와 호출 수 77개는 그대로다.

| 역할 | V22 권한·정책·함수 |
|---|---|
| `gym_auth` | STABLE DEFINER `center_actor(t,C,op,args)` EXECUTE는 `gym_admin_read`·`gym_link_read`·`gym_roster_read`·`gym_result_read`·`gym_command_accept`만, `app_business_reader()`는 앞의 조회 역할 4개만 받는다. 이 다섯 역할의 `business_actor` EXECUTE는 회수했다. `app_business_actor`의 허용 목록은 조회 5개와 변경 13개다 |
| `gym_admin_read` | 06(대기)·07~09·13~17·19에 `app_business_read` 추가. 행의 C가 `app_business_reader()`의 C와 같을 때만 연다. V20의 제한 정책에도 같은 조건을 더했다. 01은 기존처럼 06·08을 거친다. 열 권한은 그대로다 |
| `gym_link_read` | 06(대기·승인)·08·09·10에 같은 C 조건의 `app_business_link` 추가 |
| `gym_roster_read` | 13·17·08·14 정책에 같은 C 조건 추가. 이름 외 개인정보 열은 계속 없다 |
| `gym_result_read` | 25에서 현재 자격 ID의 `app_admin` 결과 중 변경 13개만 읽는다 |
| `gym_command_accept` | `accept_command`가 종류를 정해 26을 쓴다. `app_business_accept` 재검사는 유지한다. `accept_app_command` 삭제 |
| `gym_command_entry` | `call_app_command` 삭제. 변경 진입점은 `call_command` 하나다 |
| `gym_command_exec` | 01·08·09의 38 정책과 18의 51 정책에 앱 관리자 추가. `center_actions`에 INSERT(reason,before_value,after_value) 추가. 새 INVOKER `core.keep_change`는 소유자 전용이다 |
| `gym_deploy` | `center_action_add`가 사유와 26의 인자 일치까지 검사한다. IMMUTABLE INVOKER `app_arguments` EXECUTE는 `gym_command_accept`·`gym_result_read`만 받는다. `center_actions`의 읽기 정책은 여전히 없다 |

`gym.app_center_id`는 권한이 아니라 확인한 C의 전달값이다. 비어 있거나 현재 주체가 유효한 앱 관리자가 아니면 정책은 0행이다. 거래 한정이므로 커밋·롤백 뒤 같은 연결에 남지 않는다. 새 역할과 `gym_app`의 새 권한은 없다. 이관 거래에서만 `gym_deploy`를 포함한 9개 역할의 SET과 필요한 CREATE를 허용하고 회수한다.

<a id="v23-app"></a>

### V23 앱 관리자의 직원 관리 8개와 X8

[V23](../../backend/src/main/resources/db/migration/V23__app_admin_staff_accounts.sql)은 ST1-list·ST1-detail·ST2·ST3·ST4·ST5 두 개·ST-history와 변경 5개의 결과 확인을 선택한 C에서 연다. HTTP 경로와 호출 수 77개는 그대로다.

| 역할 | V23 권한·정책·함수 |
|---|---|
| `gym_auth` 함수 | 새 INVOKER `app_center_actor(t,C)`·`staff_manager(t,C)`·`staff_app_center()`와 인자가 늘어난 `staff_request`는 소유자 전용이다. `staff_result_scope`는 앱 관리자의 코치 변경 5개를, `check_issuer`는 선택한 C의 코치 처리를 더한다. `staff_read`·`staff_result`·`staff_command`의 인자와 `gym_app` EXECUTE는 그대로다 |
| `gym_auth` 열 | 39의 표 단위 SELECT를 회수하고 기존 9개 열만 다시 준다. `reason`·`before_value`·`after_value`는 INSERT만 있다. 이력 상세 조회를 만들기 전에는 어떤 앱 경로도 읽지 못한다 |
| `gym_auth` 행 | 04 `staff_target_grant`에 선택한 C의 코치를 더한다. 39에 선택한 C만 여는 `staff_event_app_read`를 추가하고 `staff_event_add`는 앱 관리자의 코치 변경을 선택한 C로 제한한다 |
| `gym_deploy` | 새 IMMUTABLE INVOKER `app_reason(jsonb)` EXECUTE는 `gym_auth`·`gym_command_accept`·`gym_result_read`만 받는다. V22의 `app_arguments`도 이 함수를 쓴다 |

`staff_app_center()`는 현재 주체가 미회수 앱 관리자이고 38 소속이 없을 때만 값을 준다. 직원이 설정값을 흉내 내도 열리지 않는다. 새 역할과 `gym_app`의 새 권한, PUBLIC EXECUTE는 없다. 이관 거래에서만 `gym_deploy`·`gym_auth`의 SET과 `gym_auth`의 private CREATE를 허용하고 회수한다.

<a id="v24-app"></a>

### V24 앱 관리자의 센터 생성·수정과 회원 검색 기준

[V24](../../backend/src/main/resources/db/migration/V24__platform_centers.sql)는 센터 상세·생성·기본 정보 수정과 변경 2개의 결과 확인을 연다. HTTP 호출은 77개에서 80개가 된다.

| 역할 | V24 권한·정책·함수 |
|---|---|
| `gym_app` | `platform_center`·`center_result`·`center_command` EXECUTE만 더한다. 05·11·이력의 표 권한과 `head_issued`·운영 함수 실행권은 없다 |
| `gym_auth` 함수 | 위 세 함수와 `head_issued(C)`의 DEFINER 소유자다. 새 INVOKER `app_actor(t)`·`center_request`는 소유자 전용이다. `staff_result_scope`에 두 동작을 더해 25를 현재 자격으로만 읽고 쓴다 |
| `gym_auth` 표 | 05의 phone·opening_hours·description SELECT를 더한다. `center_actions`에는 사유와 전후 값을 뺀 8개 열의 INSERT만 있고 `platform_action_add`가 현재 계정·자격과 두 동작으로 제한한다. 읽기 권한은 없다 |
| `gym_center_provision` | 소유는 그대로다. `provision_center`·`edit_center` EXECUTE를 `gym_op_center`에 더해 `gym_auth`에도 준다. 05·11의 쓰기 권한은 넓히지 않는다 |
| `gym_member_read`·`gym_command_exec` | `head_issued(C)` EXECUTE만 더한다. 참·거짓만 받으며 38은 읽지 못한다 |

직원과 회원은 자격이 없어 세 호출 모두 `ACCESS_DENIED`다. 센터·회원 응답에는 앱 관리자 아이디·ID와 발급 여부를 넣지 않는다. 미발급 센터에 대한 06은 없는 센터와 같은 응답이다. 새 역할과 PUBLIC EXECUTE는 없다. 이관 거래에서만 `gym_deploy`를 포함한 5개 역할의 SET과 필요한 CREATE를 허용하고 회수한다.

<a id="v25-app"></a>

### V25 센터 정지·복구

[V25](../../backend/src/main/resources/db/migration/V25__center_suspension.sql)는 정지·복구 2개와 결과 확인을 연다. HTTP 호출은 80개에서 82개가 된다.

| 역할 | V25 권한·정책·함수 |
|---|---|
| `gym_app` | 새 진입 함수는 없다. 반환 열이 늘어 새로 만든 `admin_centers`의 EXECUTE만 다시 준다. 05의 상태 열은 읽지 못한다 |
| `gym_center_provision` | 05의 `status`·`status_version` SELECT·UPDATE와 DEFINER `set_center_status`를 갖는다. 실행권은 `gym_auth`에만 준다 |
| `gym_auth` | 05의 두 열 SELECT, `center_actions`의 사유·전후 값 INSERT를 더한다. `platform_action_add`와 `staff_result_scope`에 두 동작을 더한다 |
| `gym_command_exec` | 05의 `status` SELECT만 더한다. 기존 정책대로 26의 C만 보인다. 내부 `core.center_active`·`core.require_active_center`와 DEFINER `resume_waitlists`를 갖고, 뒤의 실행권은 `gym_auth`에만 준다. 26의 system 행 정책은 `withdrawal_cleanup`과 `resume_center`만 받는다 |
| `gym_member_read`·`gym_booking_read` | 05의 `status` SELECT. 뒤 역할은 본인이 등록된 C만 보는 정책과 `head_issued` EXECUTE를 함께 더한다 |

상태를 읽지 못하면 통과시키지 않고 오류로 끝낸다. 회원 응답·오류·알림에는 상태 값과 까닭이 없고 막힌 동작은 공통 `STATE_CHANGED`다. 새 역할과 PUBLIC EXECUTE는 없다. 이관 거래에서만 6개 역할의 SET과 필요한 CREATE를 허용하고 회수한다.

<a id="v26-app"></a>

### V26 내 정보 조회와 번호 변경 결과

[V26](../../backend/src/main/resources/db/migration/V26__my_profile_phone_change_result.sql)은 X2를 열고 A6의 거절을 나눈다. HTTP 호출은 82개에서 83개가 된다. 새 역할·표·정책은 없다.

| 역할 | V26 권한·함수 |
|---|---|
| `gym_app` | `private.get_profile` EXECUTE만 더한다. 01은 여전히 직접 읽지 못한다 |
| `gym_member_read` | 01의 `name`·`birth_date`·`gender`·`phone` SELECT를 더하고 DEFINER `get_profile`을 갖는다. 행은 V4의 본인 행 정책 그대로다. 함수는 `check_actor`로 회원 앱 세션과 가입 완료를 확인한다 |
| `gym_phone_change`·`gym_auth` | `change_phone`·`auth_change_phone` 본문만 바꾼다. 소유자·EXECUTE·열 권한은 V3 그대로다 |

- **점유 노출** · 01은 완료 회원만, A1은 로그인하고 비밀번호를 확인한 회원에게 점유(미완료 포함)를 이미 알린다. A6의 PHONE_TAKEN은 그 번호의 문자를 읽은 사람에게만 나오고 완료 여부를 구별하지 않는다. 이미 쓴 인증번호는 맞더라도 점유를 답하지 않는다. 시도 횟수를 셀 수 없는 자리라 코드를 맞혀 볼 수 있기 때문이다.
- **본인 번호** · PHONE_UNCHANGED는 인증번호와 무관하다. 같은 세션이 X2로 읽을 수 있는 값이다.
- **로그** · 결과 이름만 남기고 번호·인증번호·프로필은 남기지 않는다.

<a id="v27-app"></a>

### V27 센터 활동 이력 조회

[V27](../../backend/src/main/resources/db/migration/V27__center_activity_history.sql)은 Y9 목록과 한 건을 연다. HTTP 호출은 83개에서 85개가 된다. 새 NOLOGIN·NOINHERIT·NOBYPASSRLS 역할이 둘이다.

| 역할 | V27 권한·함수 |
|---|---|
| `gym_app` | `private.list_activities`·`private.get_activity` EXECUTE만 더한다. 두 이력 표는 여전히 직접 읽지 못한다 |
| `gym_activity_read` | 두 이력 표에서 사유·전후 값을 **뺀** 열과 표시에 쓰는 이름·제목·아이디 열의 SELECT. 전화번호·생년월일·성별 열은 읽지 못한다. DEFINER `list_activities`와 내부 `activity_rows`를 갖는다 |
| `gym_activity_detail` | 두 이력 표의 사건 ID·센터·동작과 사유·전후 값 SELECT. DEFINER `get_activity`를 갖는다 |
| `gym_auth` | 열람자 판정 DEFINER `history_viewer`(ST-history와 공용)와 RLS용 `activity_center`를 갖는다. 실행권은 위 두 역할에만 준다 |
| `gym_deploy` | 동작 목록 `activity_operations`와 전후 값 키 표 `activity_change`(IMMUTABLE INVOKER) |

- **행** · 모든 정책이 `activity_center()`가 현재 세션에서 확인한 센터 하나만 연다. 직원은 활성 소속과 회수되지 않은 권한, 앱 관리자는 같은 거래에서 고른 센터와 현재 자격이 필요하다. 상세 역할의 정책은 코치에게 닫힌다.
- **앱 관리자의 아이디** · 계정 표 정책이 그 센터에 소속이 있는 계정만 열어, 목록 역할은 앱 관리자의 아이디를 읽을 수 없다. 응답에는 역할만 있다.
- **정하지 않은 값** · 동작 목록이나 전후 값 키 표에 없는 값이 나오면 일부만 내보내지 않고 서버 오류로 끝낸다.
- **보관** · 센터 이력을 지우는 작업과 DELETE 권한은 없다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v28-app"></a>

### V28 관리자 웹 기본 조회

[V28](../../backend/src/main/resources/db/migration/V28__center_basic_reads.sql)은 Y6·Y1·Y2를 연다. HTTP 호출은 85개에서 88개가 된다. 새 NOLOGIN·NOINHERIT·NOBYPASSRLS 역할이 둘이다.

| 역할 | V28 권한·함수 |
|---|---|
| `gym_app` | `private.list_class_types`·`private.query_center_members`·`private.list_center_classes` EXECUTE만 더한다. 표는 여전히 직접 읽지 못한다 |
| `gym_member_list` | 08의 C·M·N·상태, 01과 09의 이름·번호·생년월일 SELECT. 성별과 로그인 계정 열은 읽지 못한다. DEFINER `query_center_members`를 갖는다 |
| `gym_class_list` | 12와 13의 표시 열, 17의 C·L·상태 SELECT. 예약자와 수강권 열은 읽지 못한다. DEFINER `list_class_types`·`list_center_classes`를 갖는다 |
| `gym_auth` | `business_access`·`app_business_actor`의 허용 업무에 세 조회를 더했다. 공통 입구 `center_reader`와 RLS용 `reading_center`를 갖고 실행권은 위 두 역할에만 준다 |

- **행** · 모든 정책이 `reading_center(업무)`가 현재 세션에서 확인한 센터 하나만 연다. 직원은 활성 소속과 그 업무 권한, 앱 관리자는 같은 거래에서 고른 센터와 현재 자격이 필요하다. 01은 그 센터에 등록 중인 회원의 행만 열어, 연결이 끝난 회원의 현재 이름과 번호는 읽을 수도 검색할 수도 없다.
- **검색 값** · 이름과 번호는 본문으로만 받는다. 앱 로그와 오류 응답에 넣지 않는다.
- **변경 없음** · 표·인덱스·자료는 그대로다. 새 PUBLIC EXECUTE와 쓰기 권한은 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v29-app"></a>

### V29 출석과 오늘 현황

[V29](../../backend/src/main/resources/db/migration/V29__attendance_dashboard.sql)는 53, Y8, 승인 대기 건수를 연다. HTTP 호출은 88개에서 91개가 된다. 새 NOLOGIN·NOINHERIT·NOBYPASSRLS 역할이 하나다.

| 역할 | V29 권한·함수 |
|---|---|
| `gym_app` | `private.get_today_summary`·`private.count_join_requests` EXECUTE만 더한다. 53은 기존 `call_command`로 들어온다 |
| `gym_command_exec` | 17의 `attendance`·`checked_at`·`checked_by`·`app_action_id` UPDATE와 18의 `old_attendance`·`new_attendance` INSERT. `core.set_attendance`를 갖는다. 18과 이력의 INSERT 정책은 이번 거래의 접수와 처리자·센터·사유가 같은 행만 받는다 |
| `gym_dashboard` | 13의 시작·취소 마감·노출·폐강, 17의 C·L·상태·출석, 06의 C·상태 SELECT. 회원·예약 식별 값과 신청자는 읽지 못한다. 두 조회 함수를 갖는다 |
| `gym_auth` | `business_access`·`app_business_actor`의 허용 업무에 `set_attendance`(출석 체크), `get_today_summary`(모든 활성 직원), `count_join_requests`(신청 관리)를 더했다 |

- **이력 제약** · 앱 관리자의 출석 이력은 사유와 전후 값이 모두 없거나(첫 입력), 공백이 아닌 사유와 서로 다른 `present`·`absent` 전후 값이 모두 있어야 한다(정정). 직원 이력에는 셋 다 없다.
- **행** · 13·17은 `reading_center('get_today_summary')`, 06은 `reading_center('count_join_requests')`가 연 센터 하나의 확정·대기와 pending 행만 보인다.
- **변경 없음** · 표의 열·인덱스·자료는 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v30-app"></a>

### V30 명단과 회원 상세의 읽는 방법

[V30](../../backend/src/main/resources/db/migration/V30__roster_member_reads.sql)은 X5와 X6이 예약이 쌓일수록 느려지던 문제를 고친다. **누가 어떤 행과 열을 볼 수 있는지는 그대로다.** HTTP 호출은 91개, 역할과 열 권한도 그대로다.

| 역할 | 바꾼 정책 | 열리는 행(V22와 같음) |
|---|---|---|
| `gym_roster_read` | `roster_classes`, `roster_bookings` | 13은 명단 조회 또는 예약 관리의 C. 17은 명단 조회면 확정·대기, 예약 관리면 확정만 |
| `gym_roster_read` | `roster_members`, `roster_names`, `roster_snapshots` | 명단 조회의 C에서 위 17이 있는 08, 그중 등록 중인 01의 이름과 끝난 회원의 09 이름 |
| `gym_roster_read` | `roster_warnings` | 예약 관리의 C에서 확정 17이 있는 14 |
| `gym_admin_read` | 01의 `members_admin_read_select`·`members_admin_read_center_select` | 볼 수 있는 pending 신청자와 등록 회원 |
| `gym_admin_read` | 14·15·16·19의 `admin_reads_pass` | 수강권 조회의 C |

- **판정 횟수** · 행마다 부르던 `business_access`를 `(select private.reading_center('업무'))`로 바꿨다. 명단 조회와 예약 관리는 계속 따로 판정한다. `reading_center` 실행권은 두 역할에 더했다.
- **읽는 범위** · 바깥 행과 이어지지 않아 모든 센터를 읽던 `in (select …)`을 이어진 `exists`로 바꿨다. 두 진입 함수의 `enable_seqscan=off`는 계획 선택만 바꾸고 권한에는 영향이 없다.
- **함수** · `booking_review`는 예약 ID 배열을 받는다. 소유자는 `gym_roster_read`, 외부 EXECUTE는 `gym_admin_read`만으로 전과 같다.
- **변경 없음** · 강제 RLS, 표·열·인덱스·자료, `gym_app`의 권한은 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v31-app"></a>

### V31 수업 수정·정원 변경·폐강

[V31](../../backend/src/main/resources/db/migration/V31__class_changes.sql)은 42·43·44를 연다. HTTP 호출은 91개에서 94개가 된다. 새 역할은 없고 `gym_app`의 권한도 그대로다. 세 동작은 기존 `call_command`로 들어온다.

| 역할 | V31 권한·함수 |
|---|---|
| `gym_command_exec` | 13의 수업 종류, 제목·설명·강사, 시각, 노출, 두 정원, `cancelled_at`의 UPDATE. 정책 `classes_exec_update`는 이번 거래의 요청이 가리킨 그 센터의 그 수업 한 행만 연다. `core.update_class`·`core.change_capacity`·`core.cancel_class`와 내부 함수를 갖는다 |
| `gym_notify` | 17의 `closed_at,close_reason`과 13의 `ends_at` SELECT. 21의 정책에 `class_cancelled`를 더했다 |
| `gym_auth` | `business_access`에서 42·44는 수업 관리, 43은 최고 관리자만 연다. `app_business_actor`에는 셋을 모두 더했다 |

- **이력 제약** · 앱 관리자의 폐강은 사유와 전후 값이 모두 없거나(확정 예약 없음) 모두 있어야 한다. 나머지 두 동작과 직원 이력에는 셋 다 없다. 코치와 다른 센터에는 사유와 전후 값이 나가지 않는다.
- **변경 없음** · 표의 열·인덱스·자료는 그대로다. 상한보다 긴 기존 글자도 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v32-app"></a>

### V32 대신 홀딩 신청

[V32](../../backend/src/main/resources/db/migration/V32__admin_create_hold.sql)는 Y10을 연다. HTTP 호출은 94개에서 95개가 된다. 새 역할은 없고 `gym_app`의 권한도 그대로다.

| 역할 | V32 권한·함수 |
|---|---|
| `gym_command_exec` | 16의 INSERT 정책 `pass_holds_exec_admin_insert`. 이번 거래의 `admin_create_hold`가 가리킨 그 센터의 권이고 회원이 active일 때만 연다. 처리자·종료 열이 비어 있어야 한다. 19의 관리자 INSERT 정책에 같은 동작을 더했다. `core.place_hold`·`core.admin_create_hold`·`core.hold_notice`를 갖는다 |
| `gym_notify` | 19의 `actor_kind` SELECT. hold 항목은 관리자가 신청한 것만 알림의 원인으로 받는다 |
| `gym_auth` | `business_access`와 `app_business_actor`에 수강권 관리 업무로 더했다 |

- **노출** · 센터 직원에게는 앱 관리자의 역할만 보이고 회원에게는 신청한 사람이 보이지 않는다. 사유와 전후 값은 없다.
- **자료** · 19의 생성 열 `app_operation`의 식을 고치고 생성 열 `cancelled_hold_id`를 더한다. 이관하는 동안 19가 잠기고 표를 다시 쓴다. 기존 행의 값은 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v33-app"></a>

### V33 공지와 알림 읽음

[V33](../../backend/src/main/resources/db/migration/V33__announcements_and_read_state.sql)은 54, 회원·관리자의 26·27, 29·30을 연다. HTTP 호출은 95개에서 102개가 된다. 새 표 20 `app.announcements`는 `gym_deploy` 소유이고 ENABLE·FORCE RLS다. `gym_app`은 새 진입 함수 여섯 개의 EXECUTE만 더 받는다.

| 역할 | V33 권한·함수 |
|---|---|
| `gym_notice_read`(새 역할) | 관리자 26·27 `list_center_announcements`·`get_center_announcement`. 20의 `id,center_id,title,body,is_pinned,published_at` SELECT. 정책은 `reading_center('list_announcements')`가 확인한 센터 하나 |
| `gym_inbox_write`(새 역할) | 29·30 `mark_read`·`mark_all_read`. 21의 `read_at` UPDATE와 판정 열 SELECT, 본인 01 잠금, 본인 `mark_read`·`mark_all_read`의 25 SELECT·INSERT |
| `gym_booking_read` | 회원 26·27. 20의 같은 여섯 열 SELECT. 정책은 본인이 active이고 운영 중인 센터 |
| `gym_command_exec` | 20의 INSERT와 `id,center_id` SELECT. 정책은 이번 거래의 `publish_announcement` 센터와 처리자. 본문은 다시 읽지 못한다. `core.publish_announcement`를 갖는다 |
| `gym_notify` | 20의 `id,center_id,title` SELECT와 21의 announcement INSERT. 이번 거래의 게시 센터만. `core.notify_announcement`를 갖는다 |
| `gym_activity_read` | Y9 표시용 20의 `id,center_id,title` SELECT |
| `gym_auth` | `business_access`와 `app_business_actor`에 `list_announcements`(`notice_read`)와 `publish_announcement`(`notice_manage`)를 더했다 |
| `gym_result_read` | X8에 세 동작을 더했다. 04의 제한 정책 `admin_reads_results`에 공지 관리를 더해, 회원 조회나 수업 관리 권한이 없는 코치도 자기 게시 결과를 찾는다 |

- **변경 불가** · V37까지 20을 UPDATE·DELETE할 수 있는 실행 역할이 없었다. V38부터 `gym_command_exec`가 네 열만 고친다. 처리자 열 `admin_id`·`app_action_id`를 읽는 실행 역할도 없다.
- **잠금** · 54는 다른 관리자 변경처럼 센터를 잠그고 한 거래로 끝난다. 29·30은 센터를 잠그지 않고 본인 01만 잠근다. 두 경로 모두 `lock_timeout`은 2초다.
- **자료** · 기존 행은 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v34-app"></a>

### V34 센터 설정과 수업 템플릿

[V34](../../backend/src/main/resources/db/migration/V34__center_settings_and_class_templates.sql)는 Y7·39와 TM1~4를 연다. HTTP 호출은 102개에서 108개가 된다. 새 표 40 `app.class_templates`는 `gym_deploy` 소유이고 ENABLE·FORCE RLS다. 새 역할은 없다. `gym_app`은 새 조회 함수 두 개의 EXECUTE만 더 받고 변경은 기존 `call_command`를 쓴다.

| 역할 | V34 권한·함수 |
|---|---|
| `gym_class_list` | Y7 `get_center_settings`, TM1 `list_class_templates`. 11의 C와 다섯 값, 40의 시각을 뺀 열 SELECT. 정책은 `reading_center`가 그 조회로 확인한 센터 하나 |
| `gym_command_exec` | 11의 다섯 값 UPDATE, 40의 INSERT·UPDATE·DELETE와 `id,center_id` SELECT. 정책은 이번 거래의 동작과 센터이고 수정·삭제는 접수한 템플릿 하나다. 지운 템플릿을 가리려고 `private.center_actions`의 `center_id,operation,target_id`를 읽되 이번 센터의 `delete_class_template` 사건만 보인다 |
| `gym_activity_read` | Y9 표시용 40의 `id,center_id,name` SELECT |
| `gym_auth` | `business_access`에서 Y7·39는 최고 관리자, TM1~4는 `class_manage`다. `app_business_actor`에도 여섯 동작을 더했다 |
| `gym_result_read` | X8에 네 동작을 더했다 |

- **출석 담당 코치의 X8** · 04의 제한 정책 `admin_reads_results`에 `set_attendance`를 더했다. 그 전에는 회원 조회·수업 관리·공지 관리가 모두 없는 출석 담당 코치가 자기 53의 결과를 X8로 확인하지 못하고 UNKNOWN을 받았다. 시험이 허용되는 권한 조합 441개에서 코치의 모든 동작을 확인한다.
- **입력** · 새 네 동작의 입력은 `private.business_arguments`가 접수와 X8에서 똑같이 정규화한다.
- **자료** · 기존 행은 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v35-app"></a>

### V35 앱 관리자 인증 앱(OTP) 로그인

[V35](../../backend/src/main/resources/db/migration/V35__app_admin_otp.sql)는 앱 관리자의 로그인에 인증 앱 확인을 더한다. HTTP 호출은 108개에서 114개가 된다. 새 표 41~44는 `gym_deploy` 소유이고 ENABLE·FORCE RLS다. 새 역할은 없다.

| 역할 | V35 권한·함수 |
|---|---|
| `gym_auth` | 41 SELECT·INSERT·UPDATE, 42·43 SELECT·INSERT와 `state,secret,key_no` UPDATE, 44 INSERT만. 32 `app_otp_at` INSERT. 진입 함수 11개와 내부 함수를 갖는다. 44는 당시 유효한 자격으로만 넣는다 |
| `gym_app` | 진입 함수 11개(`admin_finish`, `app_otp_*` 5개, `app_replace_*` 5개)의 EXECUTE만. 표 권한은 없다 |
| `gym_auth_prune` | 42·43의 ID·상태·기한과 44의 ID·시각 SELECT, 만료된 후보의 비밀값 지우기, 기한이 지난 행 DELETE. 암호문은 읽지 못한다 |
| `gym_op_bootstrap` | `bootstrap_app_admin`의 새 서명 EXECUTE. 이전 서명은 없앴다 |

- **비밀값** · 인증 앱의 비밀값 20바이트를 서버가 만들고 AES-256-GCM으로 암호화해 저장한다. 열쇠는 환경 변수 `GYM_ADMIN_OTP_KEYS`에만 있다. 계정 ID와 열쇠 번호를 함께 인증하므로 암호문을 다른 계정의 행으로 옮기거나 열쇠 번호를 바꾸면 풀리지 않는다. 원문은 등록·교체의 QR 그림으로만 한 번 나간다. 링크·문자 키·복사 기능은 없다.
- **열쇠가 없거나 틀릴 때** · 서버는 기동하고 회원과 직원은 그대로 쓴다. 앱 관리자 로그인만 503으로 닫히며 원인은 서버 로그에 열쇠 번호까지만 남는다. 번호 확인을 끄는 설정은 없다.
- **중간 단계** · 비밀번호만 맞으면 `challengeId`와 HttpOnly 쿠키만 받는다. 이 값은 세션이 아니라서 업무·X8·갱신에 쓸 수 없다. 브라우저·계정·자격·등록 버전·단계에 묶이고 5분 뒤나 한 번 성공하면 끝난다.
- **재사용** · 마지막으로 쓴 구간을 41에 남기고 같거나 이른 구간의 번호를 거절한다. 교체를 마친 번호도 로그인에 다시 쓸 수 없다.
- **앱 관리자 S** · 32의 추가 정책이 앱 관리자에게는 `app_otp_at`이 있는 S만, 다른 계정에는 없는 S만 허용한다. 이관은 앱 관리자의 기존 S와 갱신 수단을 지운다. 계정·비밀번호·자격과 다른 사람의 S는 그대로다.
- **남기지 않는 것** · 비밀값·번호·QR·쿠키·`challengeId`를 로그, 예외, 44에 남기지 않는다.
- **자료** · 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v36-app"></a>

### V36 앱 관리자 본인의 로그인 이력과 활동 기록

[V36](../../backend/src/main/resources/db/migration/V36__app_admin_history.sql)는 두 조회와 활동 기록 저장을 더한다. HTTP 호출은 114개에서 116개가 된다. 새 표 45는 `gym_deploy` 소유이고 ENABLE·FORCE RLS다.

| 역할 | V36 권한·함수 |
|---|---|
| `gym_platform_log` 신규 | NOLOGIN·NOINHERIT·NOBYPASSRLS. 45 INSERT만, 37의 계정과 05의 ID SELECT. DEFINER `record_app_activity`와 트리거 함수 `link_app_activity`를 소유한다. 45를 읽거나 고치거나 지우지 못한다 |
| `gym_platform_read` 신규 | 같은 속성. 44·45의 응답에 쓰는 열만 SELECT. RLS가 지금 세션의 앱 관리자 본인 계정 행만 보인다. DEFINER 조회 두 개를 소유한다 |
| `gym_auth` | `admin_visit`, 내부 판정 `platform_reader`·`platform_self`를 갖는다. 표 권한은 늘지 않았다 |
| `gym_auth_prune` | 45의 ID·시각 SELECT와 1년이 지난 행 DELETE |
| `gym_app` | `admin_visit`, `record_app_activity`, 조회 두 개의 EXECUTE만. 44·45를 직접 읽거나 고치거나 지울 수 없다 |

- **본인만** · 계정은 요청에서 받지 않고 세션에서 정한다. 자격을 잃으면 닫히고, 다시 받으면 같은 계정의 이전 기록이 다시 보인다.
- **저장하지 않는 것** · 요청에서 남기는 값은 동작 이름과 센터 ID뿐이다. IP와 기기 정보도 남기지 않는다. 저장에 실패했을 때의 로그에도 사건 ID·시각·계정 ID·경로 틀·결과·센터 ID만 적는다.
- **믿는 범위** · `record_app_activity`는 Spring이 확인한 계정과 결과를 받는다. 앱 관리자였던 적이 없는 계정의 행은 RLS가 막는다.
- **자료** · 기존 행은 그대로이고 V36 전의 활동은 만들지 않는다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v37-app"></a>

### V37 푸시 설정과 발송

[V37](../../backend/src/main/resources/db/migration/V37__push_preferences_and_delivery.sql)은 표 22·24와 발송 역할 7개를 더한다. 역할은 모두 NOLOGIN·NOINHERIT·NOBYPASSRLS이고 각자 DEFINER 함수만 소유한다. 두 표는 `gym_deploy` 소유이고 ENABLE·FORCE RLS다.

| 역할 | 함수 | 표 권한 |
|---|---|---|
| `gym_push_create` | `create_push_outbox`(트리거) | 01 스위치·22·23 식별 열·32 유효성 읽기, 24 INSERT. 기기 행 잠금에 필요한 23 `id` UPDATE. 21의 제목과 본문, 토큰은 못 읽는다 |
| `gym_push_claim` | `due_push`·`claim_push`·`close_push` | 24의 상태 열만 |
| `gym_push_prepare` | `prepare_push` | 24와 수신 조건. **토큰을 읽는 유일한 발송 역할**이고 제목과 본문은 못 읽는다 |
| `gym_push_finish` | `finish_push`·`claim_receipts`·`finish_receipt` | 24의 결과·티켓 열, 23의 등록 대조와 DELETE. 토큰은 못 읽는다 |
| `gym_push_read` | `read_push`(E6) | 24의 관계와 21의 내용 읽기만. 토큰은 못 읽는다 |
| `gym_push_resume` | `resume_push`(E7) | 위와 같다 |
| `gym_push_stop` | `skip_disconnected_push`, 잠금 전용 `lock_push_devices`·`free_push_sessions` | 21의 센터·종류, 24의 중단, 23의 id·회원·세션 읽기와 잠금만(`id` UPDATE, WITH CHECK false). 토큰은 못 읽고 23을 고치거나 지우지 못한다. `gym_app`은 부를 수 없다 |

- **`gym_app`** · 두 표의 직접 권한이 없고 진입 함수 EXECUTE만 있다. 작업자 함수는 `require_job_context`가 회원·관리자 요청에서의 호출을 막는다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.
- **기존 역할에 더한 잠금 권한** · [23과 24의 잠금 순서](05-database-functions.md#push-locks)를 지키는 데만 쓴다. 모두 `id` UPDATE와 WITH CHECK false라 값을 바꾸지 못한다. `gym_notification_prune`은 30일 지난 21과 24(`notification_id` 읽기 포함), `gym_auth_prune`은 만료된 32다. 소유자와 `gym_app`의 EXECUTE는 그대로다.
- **잠금 함수의 EXECUTE** · `lock_push_devices`는 `gym_auth`·`gym_device_write`, `free_push_sessions`는 `gym_auth_prune`, `gym_auth` 소유 `lock_account_sessions`는 `gym_withdrawal`만 받는다. 값을 돌려주지 않거나 받은 세션 id 가운데 일부만 돌려준다.
- **알림 생성 역할은 그대로다** · `gym_notify`에 24 권한을 더하지 않고 트리거의 소유 역할을 나눴다.
- **참조** · 발송 id·V·S·등록 시각·만료를 AES-256-GCM으로 묶는다. 키는 `GYM_PUSH_REFERENCE_KEYS`로만 받고 겹쳐 두고 교체할 수 있다. 업체와 앱은 내용을 알 수 없다.
- **남기지 않는 것** · 기기 토큰, 참조, Expo 접근 토큰, 업체의 오류 문장을 로그와 24에 남기지 않는다. 오류는 정해 둔 코드로만 적는다.
- **자료** · 기존 행은 그대로이고 V37 전의 알림에는 24를 만들지 않는다.

<a id="v38-app"></a>

### V38 공지 수정과 삭제

[V38](../../backend/src/main/resources/db/migration/V38__announcement_edit_delete.sql)은 게시한 공지의 수정과 삭제를 연다. HTTP 호출은 119개에서 121개가 된다. 새 표와 새 역할은 없다. `gym_app`이 새로 받는 함수는 없고 변경은 기존 `call_command`를 쓴다.

| 역할 | V38 권한·함수 |
|---|---|
| `gym_command_exec` | 20의 `title,body,is_pinned,deleted_at` UPDATE와 `deleted_at` SELECT. 제목과 본문은 여전히 읽지 못한다. 정책은 이번 거래가 접수한 센터의 공지 하나이고, 지운 행은 다시 고치지 못하며, 삭제 표시는 `delete_announcement`에서만 남길 수 있다. `core.update_announcement`·`core.delete_announcement`·`core.require_announcement`를 갖는다 |
| `gym_notice_read`, `gym_booking_read` | 27이 지워진 공지를 구별하도록 20의 `deleted_at` SELECT |
| `gym_activity_read` | 정책이 지운 공지를 뺀다. 그래서 게시·수정·삭제 기록에 공지 ID와 제목이 나오지 않는다 |
| `gym_push_prepare`, `gym_push_read`, `gym_push_resume` | 지우지 않은 20의 `id` SELECT. 준비 역할은 21의 `announcement_id`도 읽는다. 제목과 본문은 못 읽는다 |
| `gym_auth` | `business_access`와 `app_business_actor`에 두 동작을 `notice_manage`로 더했다 |
| `gym_result_read` | X8에 두 동작을 더했다 |

- **지워진 공지의 구별** · 27은 등록, 센터 정지, 권한을 먼저 확인한다. 등록이 없는 회원, 다른 센터, 없는 공지에는 지웠다는 사실을 알리지 않는다.
- **남기는 것** · 행에는 센터, 처리자, 고정 여부, 게시·삭제 시각만 남는다. 제목과 본문은 삭제 거래에서 지운다. 회원이 이미 받은 21에는 게시할 때의 제목이 60자까지 남아 있고 30일 뒤 사라진다.
- **자료** · 기존 공지의 `updated_at`은 `created_at`으로 채우고 다른 값은 그대로다. 새 PUBLIC EXECUTE는 없다. 이관 거래에서만 SET과 CREATE를 허용하고 회수한다.

<a id="v39-app"></a>

### V39 8단계 마무리

[V39](../../backend/src/main/resources/db/migration/V39__stage8_finish.sql)는 역할, 표 권한, 정책을 바꾸지 않는다. 다시 만든 함수의 소유자와 실행 권한도 같다.

- **새 함수** · 문구를 만드는 `core.particle`·`core.notice_day`·`core.fit_name`·`core.class_notice`는 `gym_notify`가, `core.pass_notice`는 `gym_command_exec`가 소유한다. 앞의 셋만 `gym_command_exec`에 EXECUTE를 준다. `gym_app`과 PUBLIC은 실행하지 못한다.
- **NUL 입력** · JSON 본문의 NUL은 서버가 DB에 보내기 전에 거절한다. 그래서 PostgreSQL 오류 기록의 문맥에 입력이 남지 않는다. UTF-16으로 보낸 본문은 이 검사가 찾지 못하고 DB가 거절한다.
