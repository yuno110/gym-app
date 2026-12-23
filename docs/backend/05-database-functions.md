# 05. 비즈니스 로직과 DB 함수 상세 설계

회원 앱 P0부터 구현할 때 사용할 4단계 설계안이다. [기술 스택 6·8·9장](../foundation/01-tech-stack.md), [요구사항 3~7장](../foundation/02-requirements.md), [DB 설계](03-database-design.md), [테이블 상세 명세](04-table-specification.md)가 기준이다. 관리자 웹이 없어도 운영 함수로 신청부터 출석까지 재현한다. SQL, RLS 정책 전문, 전송 규격과 실제 DB 시험은 후속 단계다.

| 찾을 업무 | 설계 |
|---|---|
| 공통 권한·자료형·오류 | [호출 계약](#contract) |
| 한 거래 실행, 응답 유실, 재시도 | [요청의 수명](#order) |
| 로그인·약관·프로필·운영 | [계정](#account) |
| 홈·일정·상세·센터별 조회 | [조회](#read) |
| 신청과 인계·해제·탈퇴 | [연결](#link) |
| 수업·예약·출석·승격 | [예약](#booking) |
| 원장·소진·홀딩·일괄 변경 | [수강권](#pass) |
| 공지·알림·기기·외부 발송 | [알림](#notify) |
| 예약 실행·계정 정리 | [작업](#jobs) |
| 업무별 대조·실험·미확정 사항 | [검증 계획](#tests) |

<a id="contract"></a>

## 1. 호출 계약

### 읽는 법

표의 각 행은 한 함수 또는 같은 계약을 공유하는 함수들이다. 입력은 괄호 안 순서로 읽는다. 아래 공통 인자와 각 절의 공통 절차를 합쳐 한 계약으로 쓴다. 함수명과 신규 오류명은 구현 후보이며 기존 이름은 [03 9장](03-database-design.md)과 같다.

- 별칭은 다음 입력명과 타입으로 펼친다. C = center_id, M = center_member_id, J = join_request_id, L = class_id, P = pass_id, H = hold_id, B = booking_id, K = class_type_id, G = announcement_id, F = notification_id, V = device_id, Q = command_id, R = request_id다. 모두 uuid다. N은 member_id, A는 admin_id, U는 auth_user_id, S는 session_id로 서버가 결정하는 uuid다. J가 가리키는 06.id는 07·10의 request_id다. 요청 중복 방지용 R과 구별한다.
- 별칭 외 같은 이름의 열은 [04의 자료형](04-table-specification.md)을 그대로 쓴다. 별도 표기 i는 integer, s는 text, b는 boolean, d는 date, z는 timestamptz, []는 배열이다. ?만 생략 또는 NULL 가능하다. 집합은 NULL 원소·중복을 거절한다. PATCH는 명시한 값만 변경한다. 없는 필드와 알 수 없는 코드, 잘못된 기간, 범위 초과는 INVALID_INPUT이다. ?는 업무 입력의 선택 여부다. SQL 위치 인자에는 DEFAULT를 두지 않고 외부 어댑터와 내부 호출부가 생략한 자리에 타입을 지정한 NULL을 채운다. PATCH 객체 안의 키 누락과는 구분한다.
- 표의 두 자리 번호는 04의 테이블이다. 01~25는 app, 26·27과 31~38 인증 표와 39 직원 이력은 private, 28은 api다(인증 표 배치는 V2·V16·V17에서 확정). ‘조회’는 나열한 범위·열만 반환하고 ‘생성’은 명시한 값 및 04의 기본값·필수 FK·시각을 채운다. 별도 PK가 없으면 새 id를 발급한다. 변경형은 updated_at도 갱신한다. created_at·updated_at은 실제 DB 기록 시각이다. 날짜 D는 판정 시각 t의 한국 날짜, 수업일은 starts_at의 한국 날짜다. 기간은 양끝 포함, 시각 구간은 시작 포함·끝 제외다.
- 호출자는 공개, 인증(가입 전 포함), 회원(본인 N), 등록(본인 active M), 센터 관리자(해당 C의 유효 A), 앱 관리자(37의 유효 자격으로 허용한 업무), 운영자, 서버 작업으로 한정한다. complete_signup을 포함한 회원·관리자 신규 변경 호출은 마지막 R이 필수다. 아래 업무 표의 함수 정의에서는 이 R을 생략했다. 센터 업무 표의 관리자 호출에는 첫 인자 C도 필수다. C가 이미 표시된 경우 한 번만 받는다. 등록 호출은 C가 생략되면 L·P·H·B에서 C를 유일하게 구한다. 임의 C를 덧붙일 수 없다. 관리자 입력 M은 대리 대상이다. 연결된 모든 참조의 C와 M은 실제 부모까지 대조한다. 예를 들어 신규 연결 승인과 전역 읽음은 approve_join(C,J,new,review,NULL,NULL,true,R), mark_read(NULL,F,R)다.
- 반환은 성공 ok=true, data와 error=NULL, 실패 ok=false, data=NULL과 error(code:s,retryable:b)다. Spring은 이 봉투에 HTTP 상태를 함께 붙인다([07 1절](07-api-specification.md#wire), 결정 D12). 조회는 표의 열로 만든 객체 또는 목록(빈 목록 허용), 변경은 OK와 화살표 뒤 대상 uuid 하나 또는 표시한 값이다. 참조 없는 OK도 허용한다. 보충 값은 재조회 결과로 구분한다. 예를 들어 book_class 성공은 bookingId=B1, status=confirmed, remainingUses=2, cancelsLeft=NULL을 함께 보여준다. 재전송 시 고정값은 코드와 보존 중인 참조뿐이다.

### 권한과 경계

DB는 HTTP로 직접 노출하지 않는다. Spring 접속 역할은 허용한 api·private 진입점만 실행한다. V21까지의 실제 허용 범위는 [06 역할 표](06-security.md#roles)에 따른다. 인증 절차 외에 로그인 없이 부를 수 있는 것은 is_registered와 app_versions 네 열뿐이다. 단순 invoker 조회에는 열 권한과 [RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)를 함께 적용한다. 전 표 기본 거절, PUBLIC·Spring 접속 역할과 객체 생성자별 불필요한 기본 실행 권한 회수가 출발점이다. 집계와 쓰기는 api의 얇은 invoker → private의 제한된 진입점 → core 순이다. 예를 들어 api.book_class → private.call_command(조합 역할 소유) → private.run_command → core.book_class이며 한 거래다(동시성 단순화 결정 1·9, 이름은 가칭). 호출 가능한 private 함수도 자체 검증하고 definer는 전용 소유자·빈 search_path·스키마 한정 이름을 쓴다. Spring에는 core 실행과 원본 직접 쓰기를 주지 않는다. 정기 작업용 실행권과 잠금 표 권한은 N12·N13에 따른다.

1. private.check_actor(검증된 U,S,필요 역할:s,C?,M?) → N?,A?,M?는 32 세션의 id=S와 account_id=U, 31 계정의 존재를 대조한다. 회원은 01.auth_user_id, 등록은 08.member_id·status, 관리자는 04.auth_user_id·center_id·revoked_at IS NULL까지 검사한다. V17의 check_actor 관리자 분기는 admin_head로 최고 관리자를 확인한다. V20의 센터 업무는 [업무별 권한](07-api-specification.md#staff-business)을 판정하는 business_actor를 사용한다. V19의 별도 직원 관리·이력은 staff_actor와 해당 진입점에서 역할·권한을 대조한다. 정보가 없거나 다른 소유자면 존재 여부를 숨긴다. 01이 없어도 31.kind=admin이거나 04 매핑이 있으면 관리자 전용으로 분리한다. 센터 계정에는 유효 A의 허용 업무만 열고 회원 가입·비밀번호 재설정 흐름은 ACCESS_DENIED로 중단한다. 그 외 미완료자는 signup_status와 가입 요건을 갖춘 complete_signup만 추가 허용한다. 이 검사를 보호된 조회·RLS·실행 통로·푸시 모두에 적용하고 확인 실패 시 접근을 닫는다. 전환 전의 세션 미러·관리 표시 미러·27 차단 검사는 없어졌다.
2. Spring이 접근 토큰의 서명·발급자·대상(audience)·만료를 검증하고 sub=U·sid=S를 거래 한정 설정값으로 넘긴다(결정 D3·D9). private.request_actor()가 그 값을 읽으며 값이 없으면 거절한다. 요청 본문의 역할·시각은 신뢰하지 않는다. 시스템 작업은 별도 진입점과 동작 허용 목록으로 제한한다. 내부 함수는 별도 표시가 없으면 호출 거래의 검증된 문맥 X=(actor_kind:s,N?,A?,U?,S?,C?,R?,t:z)를 첫 인자로 상속한다. 외부에서 X를 조립할 수 없다.
3. 연결 풀에 주체를 남기지 않도록 설정은 거래 한정으로만 한다. 1차에는 이 문서의 함수를 그대로 쓰고, 업무를 Java로 옮길 때는 기능 하나씩 옮기며 한 동작의 쓰기 경로는 하나만 켠다([03 10장](03-database-design.md#10-spring-boot-전환과-이후-이전-순서)).

### 실패 처리

| 구분 | 판정과 후속 처리 |
|---|---|
| SESSION_INVALID, SIGNUP_INCOMPLETE, ACCESS_DENIED | 정보 반환을 막는다. 가입 전은 가입으로, 권한 없음은 접근 가능한 목록으로 안내한다. SESSION_INVALID는 32 세션이 없거나(로그아웃·재사용 감지·탈퇴) 계정이 다를 때다. 미결 절차를 먼저 복구한다. 앱은 갱신 토큰으로 한 번 갱신을 시도하고([07 3절](07-api-specification.md#auth)), 갱신도 세션 없음으로 거절되면 해당 기기의 그 S를 정리하고 로그인으로 이동한다. 새 S에는 적용하지 않는다. 통신 장애·불명이면 자료를 유지하고 접근을 보류한다. 비밀번호 찾기의 미가입 안내와 관리자 전용 거절은 3절을 따른다. |
| INVALID_INPUT, TERMS_CHANGED, REAUTH_REQUIRED | 필드 수정, 최신 원문 동의, 재인증 후 새 시도로 보낸다. |
| STATE_CHANGED, REQUEST_CONFLICT | 대상이 사라졌거나 기대 상태와 다르면 재조회·재확인한다. 같은 키의 다른 인자는 기존 결과를 보존하고 거절한다. |
| 아래 업무 거절 | retryable=false다. 회원에게 해당 이유를 보여주고 사용자가 새 동작을 선택할 때만 새 R을 만든다. |
| TEMPORARILY_UNAVAILABLE, 응답 유실 | DB 일시 장애·잠금 대기 초과(2초)·교착·직렬화 실패·문장 시간 초과(10초)는 거래 전체를 되돌려 효과가 없다. 이 응답을 받았다면 앱은 같은 R·인자로 최대 2회 자동 재시도하고 재시도는 새 t로 판정한다(동시성 단순화 결정 4). 응답 자체를 받지 못했을 때만 X8로 확인한 뒤 2절의 허용 범위에서만 같은 R로 보낸다. 불변식 파손은 실행을 중단하고 운영자가 원인을 교정한다. |

성공 후 계정·센터별 수업, 일정, 수강권, 알림과 연결 상태를 다시 읽는다. 전환·복귀·당겨서 새로고침도 동일하다. 로그아웃·탈퇴·해제 때 해당 캐시를 지운다.

<a id="order"></a>

## 2. 요청의 수명

### 거래 종류와 호출 흐름

- 조회는 한 읽기 문장 안에서 권한과 결과를 같은 스냅샷으로 계산한다. 직접 변경은 가입·프로필·센터 표시 순서·읽음·설정·기기다. Spring 주입 t를 받아 검증 → 키 → 회원 잠금 → 최신 상태 재검사 → 변경·결과 한 거래로 끝낸다. 표시 순서는 01 잠금만으로 같은 회원의 승인·해제와 직렬화한다. 가입은 3절의 예외를 따른다.
- 신청·연결·탈퇴·센터 설정·수업·수강권·예약·공지 및 센터 예약 작업은 아래 **실행 통로를 거치는 한 거래**다(동시성 단순화 결정 1·2). 성공 응답 data에 최종 결과를 바로 담는다(결정 6). 전환 전의 접수(ACCEPTED) → 후속 실행(X7 process_command) 두 단계, PENDING 응답, 실행기 drain_commands는 없어졌다.
- get_command_result(operation:s,R,C?,input:jsonb) → 최종 결과, 일시 실패 또는 UNKNOWN은 해당 호출자만 사용한다(X8). C는 원 호출의 입력 규칙을 따른다. C를 받는 업무에는 전환 후에도 원래 C를 한 번만 넣는다. input은 같은 동작의 원래 업무 인자다. 25의 키·해시와 현재 접근 범위를 대조하고 결과가 없으면 UNKNOWN이다. 회원은 현재 권한이 유효하고 07의 개별 복구 규칙이 허용할 때만 같은 키로 재전송한다. 모든 관리자 변경은 A 또는 앱 관리자 자격의 재부여 경합 때문에 UNKNOWN이면 같은 R·새 R 모두 재전송 금지다. X8과 허용 조회(X5 등)·운영 기록으로 대조하고 불명은 미결로 남긴다. get_command_result는 기존 시도에 딸린 호출이므로 별도 변경 R을 생성하지 않는다. 탈퇴 결과는 5절처럼 세션·계정 상태로 확인한다. 현재 접근 범위는 동작별로 정한다(사용자 결정 2026-12-21, V9 구현): 06~08은 가입 완료 회원이면 되고 원 C가 필수다. 22~25는 원 호출처럼 C 없이 보내고 L·B의 센터에 현재 active 등록이 있어야 한다(아니면 ACCESS_DENIED). 22·24는 미노출 L과 없는 L 모두 결과 조회 전에 ACCESS_DENIED다. 과거 성공도 예외가 없다. V20의 센터 계정에는 그 C의 현재 유효 A와 원 업무 권한이 필요하고 키의 주체는 현재 A다. 앱 관리자 고유 업무 두 변경은 3절 staff_result가 37의 현재 자격 ID로 대조한다. 12만 예외로, 가입 완료 회원 본인 키의 결과가 있으면 현재 등록이 없어도 DONE `{}`이고 결과가 없을 때만 그 C의 등록을 요구한다(없으면 ACCESS_DENIED). 12의 결과가 있지만 입력 해시가 다르면 현재 등록이 없어도 REQUEST_CONFLICT다(V9 `get_command_result`가 해시 대조를 등록 검사보다 먼저 한다). V10부터 19~21과 46~52도 X8 대상이다(19~21은 22~25처럼 C 없이 P·H의 센터에 현재 등록 필요, 다른 회원의 P·H·B와 없는 대상은 ACCESS_DENIED). 03(07 2절 "03 유실은 항상 02부터")과 34는 X8 대상이 아니라 INVALID_INPUT이다. 10은 C가 null이고 순열 그대로, 32는 검증한 현재 S를 해시에 넣는다.

### 한 거래의 처리 순서

1. api 진입 함수가 private.call_command(operation:s,R,C,arguments:jsonb)를 부른다. 이 함수는 조합 역할(가칭 `gym_command_entry`, NOLOGIN·NOINHERIT·NOBYPASSRLS, 표 권한 없음) 소유다(단순화 결정 9). 판정 시각 t는 Spring이 주입한 `Clock`에서 DB 호출 전에 읽어 call_command 인자로 넘긴다(사용자 결정 2026-12-20, 운영 서버 시계는 NTP로 맞추는 것을 전제). 이 인자를 줄 수 있는 호출자는 EXECUTE를 가진 `gym_app`뿐이다. Spring을 거치지 않는 운영 O2·O3만 첫 동작으로 [clock_timestamp()](https://www.postgresql.org/docs/current/functions-datetime.html)를 한 번 읽어 t로 쓴다. 잠금 대기·거래 시작은 판정 시각이 아니다.
2. 세션과 주체, 센터 및 인자 형태를 확인하고 26에 id=Q, received_at=t, C, actor_kind·actor_id(V20의 일반 업무는 N 또는 A, [V21 내부 명령](#app-admin)은 37의 자격 ID도 포함), U,S, operation,R, arguments를 넣는다. 탈퇴만 C가 없고 reauthenticated_at이 있다. 동작별 최소 인자만 허용하고 25·26·로그에 비밀번호·인증번호·토큰·기기 토큰·프로필·동의 원문·전체 응답을 남기지 않는다. 이어 Q를 거래 한정 설정값(가칭 `gym.command_handoff`)에 두고 private.run_command(Q)(gym_command_exec 소유)를 부른다. run_command는 설정값과 Q를 대조한 뒤 비우고 주체를 다시 확인한다. 전환 전의 가상 ID 관찰과 도착 순서 대조는 없다. 시스템의 26에는 U·S·N·A가 없고 9절의 고정 동작만 허용한다. 25 키·결과 단계를 생략하고 센터 잠금 후 대상만 재검사한다.
3. 25.command_results의 키 (actor_kind,actor_id,operation,R)를 확보한다. 행이 없어도 [거래 단위 advisory lock](https://www.postgresql.org/docs/current/explicit-locking.html)으로 같은 키를 직렬화한다. 잠금용 해시 충돌은 대기만 늘리고 판정은 전체 키로 한다. 계정 잠금은 별도 이름 공간으로 키 다음에 잡는다. advisory 잠금은 두 int4 키 형식 `pg_advisory_xact_lock(이름 공간, 키)`만 쓴다. 이 형식은 pg_locks에서 objsubid=2로 잡혀 단일 bigint 키(objsubid=1)와 공간이 나뉜다. 이름 공간은 72001~72099를 이 앱에 예약했고 `account`=72001, `request_key`=72002다(결정 D4). 계정 키는 UUID 앞 32비트(16진 8자리)를 int4로 바꾼 값으로, 해시 함수 버전에 의존하지 않고 충돌은 대기만 늘린다. 이 규약은 `private.lock_namespace`·`account_lock_key`·`lock_account`(모두 SECURITY INVOKER)로 구현했고, `lock_account(NULL)`은 잠그지 않고 넘어가지 않도록 22004 오류를 낸다(2026-12-17 8-9, [실행 기록](evidence/2026-12-17-first-migration.md) 3.3. 새 환경에서 회귀 시험으로 다시 확인). 회원 N이 아직 없는 가입은 3절 순서(01 삽입 → U 계정 잠금 → 재검사)로 잠근다. 전환 전의 Auth FK 행 쓰기 순서 규칙은 31이 우리 표가 되면서 없어졌다.
4. 필요 회원 01 → 센터 05를 각각 UUID 오름차순 FOR NO KEY UPDATE로 잡는다. 신청·승인·해제는 대상 회원부터, 탈퇴는 본인 잠금 뒤 센터 목록을 구한다. 센터를 잡고 나서 새 회원 쓰기 잠금을 요구하지 않는다. 승격 대상은 센터 안에서 08과 권을 대조한다. 센터별 쓰기가 직렬화되므로 13~19는 같은 센터 잠금 아래 필요한 행만 갱신한다. [VOLATILE 함수의 새 문장](https://www.postgresql.org/docs/current/xfunc-volatility.html)으로 세션·권한·소유·상태·인원·잔여를 재조회한다.
5. private.resolve_result(X,operation:s,input:jsonb) → 기존 결과 또는 신규. C와 대상·선택·명시한 옵션을 포함해 타입과 NULL, UUID, 날짜, UTC 시각, 객체 키 순서를 통일하고 집합은 정렬하되 표시 순열은 보존한다. 서버가 정하는 t·Q·세션과 동적 기본값은 제외한다. 단, register_device와 그 결과 조회는 검증한 S를 token·platform·reset과 함께 해시한다. 정규화 바이트의 SHA-256을 input_hash로 쓴다. 기존 해시가 다르면 REQUEST_CONFLICT, 같으면 기존 result_code와 접근 가능한 result_ref만 반환한다. 중복이면 마감이나 승격도 재실행하지 않는다. 변경으로 없어진 신청은 코드만 준다.
6. 신규 해제·탈퇴는 대상 M에서 본인 N을 먼저 확정해 각 C의 suppress_member_id로 넘긴다. 그 외는 NULL이다. 이 값으로 t 기준 마감 대기를 먼저 정리하고 업무를 처리한다. 최종 업무 거절은 거래 전체를 롤백하므로 이 준비 변경도 함께 되돌아간다. 조회는 이미 마감된 대기를 제외하고 다음 성공 거래나 마감 작업이 정리한다. 성공은 업무·사건·원장·알림·발송 대기와 25를 기록하며 같은 거래에서 26 행을 지운다. 최종 거절은 25를 남기지 않고 26 행까지 모두 롤백하므로 같은 키의 재전송은 새 t로 다시 판정한다(사용자 결정 2026-12-20). 시스템은 25 없이 상태 조건과 사건 키로, 탈퇴는 계정 소멸로 중복을 막는다.
7. 결과 삽입 충돌은 업무까지 전체 롤백 후 앞선 결과를 다시 확인한다.

업무 기준선 1부(V4, 2026-12-20)는 이 순서를 신청·연결 변경(06·07·08·36·37)에 구현했다. 문서와 다른 점은 다음과 같다. ① t는 V2·V3처럼 Spring이 주입한 시각을 call_command 인자로 받는다(운영 O2·O3만 첫 동작의 clock_timestamp()). 사용자 결정 2026-12-20으로 이 방식을 정식 채택해 위 1에 반영했다. ② api 스키마 없이 `gym_app`이 `private.call_command(t,operation,R,C,arguments)`를 직접 부르고, 접수 함수 이름은 `private.accept_command`다. ③ 일시 실패는 저장점으로 받지 않고 오류 그대로 거래 전체를 롤백하며 Spring이 TEMPORARILY_UNAVAILABLE로 바꾼다(26 행 포함 효과 0건은 같다). ④ 최종 거절도 오류로 롤백하고 25에 남기지 않는다(V3 규약과 같음. 사용자 결정 2026-12-20으로 정식 채택해 위 6에 반영했다). ⑤ 6의 마감 대기 정리는 업무 기준선 2부(V5)에서 17과 함께 더했다. V5의 실행 통로 동작(40·41·45·22~25)이 센터 잠금 직후 t 기준으로 정리하고, 17을 바꾸지 않는 V4 동작(06·07·08·36·37)에는 넣지 않았다(조회는 마감 대기를 이미 뺀다). ⑥ 해제·탈퇴의 suppress_member_id는 V6에서 별도 인자 없이 대상 M을 먼저 비활성으로 바꾸는 방식으로 같은 효과를 낸다. 10 reorder_centers는 직접 변경(소유 `gym_center_order`)이다. 22~25는 입력에 C가 없어 접수 함수가 L·B의 C를 찾고(주체의 active 센터 밖이거나 다른 회원의 B면 ACCESS_DENIED), 13·14·16·17·18은 `private.list_classes` 등 조회 함수(소유 `gym_booking_read`)를 `gym_app`이 t와 함께 부른다. 객체별 대응과 이유는 [이관 대응표](../../backend/docs/flyway-migration-map.md) V4·V5 절에 있다.

### 일시 실패와 재시도

call_command에는 예외 블록(저장점)이 없다. 잠금 대기 초과 55P03, 교착 40P01, 직렬화 실패 40001, 문장 시간 초과 57014가 나면 오류가 그대로 Spring까지 올라가 거래 전체가 롤백되므로 26 행을 포함한 효과는 0건이다. DB 함수가 봉투를 반환하지 않으며, Spring의 `SqlStateErrorTranslator`가 이 SQLSTATE를 `TEMPORARILY_UNAVAILABLE`(HTTP 503, retryable=true)로 바꾸고 `GlobalExceptionHandler`가 봉투로 돌려준다. 서버는 자동 재시도하지 않는다. 잠금마다 대기 상한은 2초(`lock_timeout`)이고 한 호출의 대기 폭은 잠금 수 × 2초, 최대 약 8초다. 앱은 같은 R로 최대 2회 자동 재시도하며 재시도는 새 t로 판정한다. 문장 시간 초과 57014도 같다. X8은 응답 자체를 받지 못했을 때 먼저 확인한다. 관리자 UNKNOWN은 재전송하지 않고 회원만 07의 허용 범위에서 같은 R로 보낸다. 예를 들어 15:59:59.500에 진입한 취소가 잠금 대기 1.5초 뒤 실행되면 t 기준으로 허용하지만, 2초를 넘겨 실패한 뒤 16시 이후 재시도하면 마감으로 거절된다([03 6.1절](03-database-design.md#61-트랜잭션과-잠금)의 마감 경계). 같은 순간에 들어온 요청의 처리 순서는 보장하지 않는다. 대기 폭과 시간 초과 값은 새 환경에서 **재검증 필요**다.

<a id="account"></a>

## 3. 계정과 운영

### 자체 인증과 회원 함수 (AUTH·SET)

프로필 묶음은 name:s, birth_date:d, gender:s다. 공백뿐인 이름, male/female 외 성별, 한국 날짜 기준 가입·생일 정정 모두 만 14세 미만은 INVALID_INPUT이다. 번호는 국내 010과 뒤 8자리만 받아 8210과 뒤 8자리로 통일한다.

| 주체·입력 → 결과 | 처리 순서와 예 |
|---|---|
| 공개 is_registered(phone) → b | V16에서 형식과 [36 조회 제한](04-table-specification.md#s36)을 먼저 확인하고 01.phone 존재만 반환한다. 허용한 호출만 36에 한 번 집계하고 34·35와 분리한다. 완료 번호는 true, 미완료는 false, 해외 번호는 INVALID_INPUT이다. |
| 인증 signup_status() → b | 공통 검사에서 세션이 없으면 SESSION_INVALID다. 통과 후 관리자 전용은 ACCESS_DENIED다. 나머지는 U로 01 존재만 확인한다. 신규 인증번호 확인 직후 false, 비밀번호 찾기 중 false면 미가입 처리, 세션 삭제 후 SESSION_INVALID다. |
| 인증 complete_signup(프로필,term_ids:uuid[]) → N | 순서는 U 계정 잠금 → 31·32·01·04 새 문장 재조회 → 아래 검사 → 01 삽입이다(회원 기준선 단계 V3 확정. 전환 전의 "01 먼저 삽입"은 31 FK 행 쓰기였고 31은 A2가 이미 만든다. 이미 회원이면 같은 R·같은 해시는 저장한 N, 새 R은 기존 N과 25 기록, 다른 해시는 REQUEST_CONFLICT. 04 관리 권한 부재 검사는 04를 만든 업무 기준선 1부 V4에서 더했다. 회수된 권한을 포함해 그 U의 04 행이 하나라도 있으면 관리자 전용으로 ACCESS_DENIED이고 signup_status도 같다). 거절 조건이면 거래 전체를 롤백한다. 미완료자는 32의 최근 인증번호 확인(otp_verified_at부터 10분 이내), 31의 확인된 번호와 비밀번호 설정, 관리자 계정·관리 권한 부재, 연령과 가입용 현행 약관을 검사한다. 01(U,phone,프로필,push_enabled=true)과 03(subject_id=N,term_id,accepted_at=t)를 한 번에 생성한다. 두 기기가 경쟁하면 기존 본인 N을 반환하고 덮어쓰지 않는다. 기존 R은 해시 대조, 타 번호 점유는 STATE_CHANGED, 인증 근거 부족은 REAUTH_REQUIRED다. N 생성 전 거절은 25에 가짜 주체를 만들지 않는다. |
| 회원 update_profile(프로필) → N | V15의 `private.update_profile`이 R 잠금과 회원 잠금 후 세션·주체를 재확인하고 01 본인의 세 값과 25를 한 거래로 쓴다. `private.profile_input`이 이름 양끝의 공백(U+00A0 등 유니코드 공백 포함)을 제거하고 빈 이름을 거절한다. 내부 공백은 유지하며 저장·재전송·X8에서 같은 정규화 결과로 입력 해시를 만든다. 개명은 active에 바로 반영되고 09는 불변이다. 만 14세 생일 당일과 이후는 허용하고 하루 전이면 전부 거절한다. |
| 인증 change_phone(new_phone, 인증번호 확인 근거) → OK | 번호 변경은 31과 01.phone을 한 거래에서 바꾼다(이름 `private.change_phone`, 소유 `gym_phone_change`, A6 진입 함수 `private.auth_change_phone`만 부름. 회원 기준선 단계 확정). 새 번호 인증번호 잠금 → 세션과 최근 비밀번호 확인(10분, 없으면 REAUTH_REQUIRED) → 이미 본인 번호면 값 `unchanged`(PHONE_UNCHANGED, [V26](../../backend/src/main/resources/db/migration/V26__my_profile_phone_change_result.sql)) → 인증번호 확인 → U 계정 잠금 → 31·32 재조회와 최근 비밀번호 재확인 → 새 번호의 31·01 점유 검사(GA024 PHONE_TAKEN, V26 전에는 INVALID_INPUT) → 두 표 갱신 순이다. 점유 오류는 인증번호 소진과 시도 횟수까지 되돌리고, 오입력은 값으로 돌려줘 시도 횟수를 커밋한다. 회원 행이 없는 계정은 31만 바꾼다. 형식·고유 충돌은 전체 롤백이다. 전환 전의 `sync_confirmed_phone` 트리거·`sync_member_phone`·동기화 역할 `gym_phone_sync`와 그 잠금 대기 2초 HTTP 500 처리는 폐기했다([전환 결정](spring-migration-decision.md) 6절). |

Spring의 인증 처리는 전용 private 함수(회원 인증 `auth_*`, 가입 여부 조회 `is_registered`, 관리자 인증 `admin_*`와 직원 계정 `staff_*` 등)로만 인증 표 31~38에 접근하며 JPA 엔티티를 두지 않는다. JPA 엔티티는 이후 Java로 옮기는 업무 기능부터 쓴다(결정 D2, 사용자 결정 2026-12-20). 가입은 01을 삽입하기 전에 같은 U 거래 잠금을 먼저 얻고 READ COMMITTED의 새 VOLATILE 문장으로 31·32·01·04를 다시 읽어 검사한 뒤 01을 삽입한다(잠금 → 재조회 → 검사 → 삽입, V3). 번호 변경도 같은 U 잠금을 먼저 잡으므로 가입과 번호 변경이 겹쳐도 한쪽이 끝난 뒤 다른 쪽이 최신 번호를 읽는다. 01·04는 [31 계정](04-table-specification.md#s31)을 참조한다. 탈퇴·미완료 정리는 01 삭제와 04 해제 뒤 같은 거래에서 31을 지운다.

core.check_terms(kinds:s[],term_ids:uuid[]) → 확인된 id[]는 02에서 종류별 effective_at ≤ t 중 최신을 구한다. 가입은 service·privacy, 각 신청은 center_share를 필수로 대조한다. 낡은 버전·누락·타 종류면 TERMS_CHANGED다. 각 버전의 공개 웹 문서(약관 공개 사이트 W)에 kind·version·effective_at·term_id(02.id)를 함께 게시한다. id는 저장소의 약관 원본에서 먼저 정하고 그 값으로 W와 02를 함께 만든다. 게시는 W 먼저(W 미확정 배포 → publish_terms → 대조 → W 확정 배포)이며 effective_at은 미래 시각을 허용한다([07 O1](07-api-specification.md#server), [호스팅 결정](terms-site-hosting.md)). 앱은 표시한 원문에서 두 가입 id를 받아 complete_signup(name,birth_date,gender,[service_id,privacy_id],R), 제공 동의 id로 request_join(C,center_share_id,R)을 호출한다. TERMS_CHANGED면 원문부터 다시 보여준다. 공개 DB 조회는 추가하지 않는다. 약관 URL·버전 교체는 새 행으로만 한다.

**인증 단계**는 Spring의 자체 인증 엔드포인트가 각각 별도 HTTP 호출로 수행한다([07 3절](07-api-specification.md#auth)). 비밀번호·인증번호는 text, 성공 로그인은 접근 토큰·갱신 토큰과 세션 S를 받는다. 인증 표 변경과 같은 거래에서 확정되므로 응답이 불명확하면 세션과 가입 상태부터 다시 읽는다. 아래 세션 종료는 모두 8절의 로그아웃 한 거래를 쓴다.

1. 가입은 앱에서 동의·프로필·나이·비밀번호(8자 이상, 대소문자·숫자·특수문자)를 확인해 임시 보유한다. is_registered가 true면 발송 없이 로그인으로 보낸다. false면 인증번호 발송(A1) → 인증번호 확인·세션 발급(A2) → signup_status 순이다. 확인 성공 때 번호의 31 계정이 없으면 만든다(제안안). 이미 완료됐으면 비밀번호를 바꾸지 않고 기가입 안내 후 해당 세션만 종료해 로그인 화면으로 보낸다. 관리자 전용 거절도 해당 세션만 종료하고 회원 로그인을 중단한다. 미완료만 비밀번호 설정(A4) 후 complete_signup을 부른다. 중단 시 미완료 계정은 약관부터 다시 진행한다.
2. 같은 번호 재발송은 60초 간격, 인증번호 유효 시간은 180초다. 시도 횟수 초과·만료·오입력은 서버가 구분한 오류 코드로 안내한다. 로그인은 비밀번호 로그인(A3) 후 상태 확인, 재시작 시 갱신 토큰으로 세션 복구·검증(A5)이다. 비밀번호 로그인 후 미완료면 해당 S만 종료 후 가입 첫 화면에서 입력·인증번호 확인을 다시 한다. 관리자 전용은 1번처럼 중단한다. 심사 계정은 사전 가입한 별도 계정을 쓴다.
3. 번호 변경은 같은 세션에서 현재 비밀번호를 다시 확인하고(32.password_verified_at, 방식은 사용자 결정 2026-12-20로 확정, 열 이름은 V2로 확정) 기존 번호 점유를 확인한 뒤 새 번호로 인증번호 발송 → 확인과 change_phone(A6)을 한 거래로 처리한다. A6은 비밀번호 확인 뒤 10분 이내여야 하고 지났으면 REAUTH_REQUIRED다(사용자 결정 2026-12-20). 등록 번호는 발송 전에 막고 미완료 점유는 정리 후 재시도한다. 재확인은 같은 세션의 시각 기록이라 세션이 바뀌지 않으므로 전환 전의 S1 → S2 종료 절차가 필요 없다. 탈퇴 전 비밀번호 재확인(SET-17)도 같다. 비밀번호 변경 화면은 P1이다. 로그인 상태의 비밀번호 변경은 같은 세션의 재확인 뒤 10분 안에 비밀번호 설정(A4)을 부르고, 성공하면 같은 거래에서 그 계정의 다른 세션을 모두 지우고 이 세션은 남긴다(사용자 결정 2026-12-20). 비밀번호 로그인과 재확인은 같은 세션에서 연속 5회(로그인은 같은 번호 기준) 틀리면 15분 잠기고 LOGIN_LOCKED다([04 35](04-table-specification.md#s35)). 로그아웃은 8절을 따른다.
4. 비밀번호 찾기는 is_registered(phone)가 false면 인증번호를 보내지 않는다. true면 가입 목적이 아닌 인증번호를 보낸다(계정이 없으면 만들지 않음). 발송 도중 계정이 사라져 미가입 오류가 나면 최초 false와 같이 처리한다. 두 경우 모두 재설정을 멈추고 “가입된 계정이 없어요”라고 안내해 회원가입으로 보낸다. 이때 종료할 새 세션은 없다.
5. 확인 성공으로 얻은 S에서 signup_status가 false면 같은 안내 후 이번 S만 종료하고 회원가입으로 보낸다. 관리자 전용은 ACCESS_DENIED로 이번 S만 종료하고 가입·재설정을 모두 막는다. 통신 장애나 인증 실패를 미가입으로 해석하지 않는다. true일 때만 비밀번호 설정(A4)을 호출한다. 같은 값이면 “예전과 다른 비밀번호를 입력해 주세요”라고 안내해 다시 입력받고, 성공하면 이 폰의 로그인은 유지하고, 같은 거래에서 그 계정의 다른 기기 세션(32 행)은 모두 지운다(사용자 결정 2026-12-20).

<a id="app-admin-otp"></a>

### 앱 관리자 인증 앱 (V35)

[V35](../../backend/src/main/resources/db/migration/V35__app_admin_otp.sql)의 함수다. 비밀번호 비교처럼 짧은 거래에서 예약하고, 거래 밖에서 Spring이 복호화와 번호 비교를 한 뒤, 다른 짧은 거래에서 확정한다. 실패 기록과 후보 폐기는 거절해도 남아야 하므로 예상한 거절은 오류가 아닌 `result`(ok·denied·expired·closed·locked·invalid)로 돌려준다.

| 함수 | 처리 |
|---|---|
| `admin_finish` | 앱 관리자면 S 대신 42를 만든다. 같은 브라우저의 이전 시도를 닫는다. 실패 횟수는 지우지 않고 해당 예약만 푼다 |
| `app_otp_begin` | 42의 브라우저·기한·자격·등록 버전과 아이디·IP 잠금을 확인한다. 번호 확인이면 35를 예약한다 |
| `app_otp_candidate` | enroll의 새 후보를 저장한다. 이전 후보는 덮어쓴다 |
| `app_otp_fail` | 실패를 확정한다. 한도에 닿으면 그 아이디의 시도를 모두 닫는다. 열쇠 문제로 비교하지 못했으면 예약만 푼다 |
| `app_otp_finish` | 예약과 시도를 다시 확인하고 번호 소진, 첫 등록, 실패 해제, S와 갱신 수단 발급, 기록을 한 거래로 끝낸다 |
| `app_replace_begin`·`fail`·`start`·`confirm`·`cancel` | 32의 S 잠금 아래 35의 `otp_replace`를 예약하고 43을 바꾼다. 완료는 41 교체, 버전 증가, 다른 S 삭제, 진행 중인 로그인 시도 폐기를 한 거래로 끝낸다 |
| `app_otp_status` | 본인의 등록과 최신 교체. 비밀값은 주지 않는다 |
| `bootstrap_app_admin` | 넷째 인자가 true면 41의 비밀값, 42·43의 진행 중인 후보, 모든 S를 함께 폐기한다. false면 기존 비밀번호 복구와 같고 등록은 남는다 |

- **잠금 순서** · 31 계정 → 아이디(72009) → IP(72010) → 32 S → 35 → 42·43. 등록·로그인·교체·복구가 모두 계정 행부터 잠그므로 한 번에 하나만 등록을 바꾼다.
- **세션 판정** · `admin_live`는 유효한 37 자격이 있는 계정의 S에 `app_otp_at`이 있는지도 본다. 비밀번호만 맞은 S가 있어도 업무·갱신·X8이 열리지 않는다.

<a id="app-admin-history"></a>

### 앱 관리자 본인 기록 (V36)

| 함수 | 처리 |
|---|---|
| `admin_visit(t)` | 매 요청의 세션 확인. `admin_touch`를 부르고 앱 관리자면 당시 자격 ID를 함께 준다. 직원은 NULL이다 |
| `link_app_activity()` | `center_actions`와 `staff_events`의 앱 관리자 행이 생길 때 트리거가 45에 옮긴다. 사건 ID는 거래 한정 설정 `gym.activity_id`다. 값이 없으면 적지 않는다 |
| `record_app_activity(...)` | 업무 거래가 끝난 뒤 같은 사건 ID로 넣는다. 이미 있으면 그대로 둔다. 목록에 없는 동작은 거절하고 없는 센터는 NULL로 둔다 |
| `list_login_history`·`list_app_activities` | 자격, 조건, 이어 볼 위치 순으로 확인하고 본인 행을 최신순 200건까지 준다 |
| `app_activity_operations()` | 기록하는 동작 목록. Spring의 `AppActivityRoutes`, 공개 명세와 같은지 시험이 대조한다 |

- **거래 경계** · 성공한 변경의 기록은 업무와 한 거래다. 응답을 잃거나 서버가 멈춰도 업무와 함께 남고, 기록할 수 없으면 업무도 확정되지 않는다. 조회·거절·오류·재전송은 업무 거래 밖의 짧은 거래로 저장한다. 업무가 되돌려져도 실패 기록은 남는다.
- **로그인 이력** · `admin_fail`·`admin_finish`·`admin_password`·`admin_logout`에 44 기록을 더했다. 직원에게는 아무것도 남지 않는다.

<a id="push-v37"></a>

### 푸시 설정과 발송 (V37)

위 [8절](#notify)의 규칙을 아래 함수로 만들었다. 작업자 함수는 모두 첫 인자로 시각 t를 받고 `greatest(t, clock_timestamp())`로 판정한다. 회원이나 관리자 문맥에서 부르면 거절한다.

| 함수 | 처리 |
|---|---|
| `set_push_preferences(t,input,R)` | 01 행을 잠그고 보낸 항목만 저장한다. 공통 25 결과를 남기며 X8이 같은 규칙으로 입력을 정규화한다 |
| `create_push_outbox()` | 21 INSERT 문장이 끝날 때 도는 트리거. 알림이 생기는 길이 늘어도 빠지지 않는다. 한 문장의 알림 전체를 한 번에 처리하고 기기를 id 순서로 FOR KEY SHARE 잠근다 |
| `due_push(t,limit)` | 도래한 pending과 점유가 끝난 sending의 id. 잠그지 않는다 |
| `claim_push(t,id,lease_seconds)` | 8절 1번. 이미 6번 시도한 채 점유가 끝난 행은 failed(`lease_expired`)로 끝낸다 |
| `prepare_push(t,id,attempt)` | 8절 2번. `ready`와 발송 값 또는 `skipped`를 준다. 참조는 Spring이 만든다. 알림이 생긴 지 24시간이 지났으면 skipped(`expired`), 그 밖의 불허는 skipped(`not_receivable`)다. V38부터 지운 공지의 알림도 불허다 |
| `finish_push(t,id,attempt,result,error_code,V,S,registered_at,ticket)` | 8절 3번. result는 sent·retry·failed·unregistered다. retry는 다음 간격이 없으면 failed가 된다 |
| `close_push(t,all,limit)` | 켜져 있으면 24시간 넘게 밀린 pending을 skipped(`expired`)로, 꺼져 있으면 남은 pending과 점유가 끝난 sending을 모두 skipped(`disabled`)로 끝낸다 |
| `claim_receipts(t,limit)`·`finish_receipt(t,id,ticket,result,error_code)` | 티켓을 받은 지 15분 뒤부터 15분마다 영수증을 확인한다. 24시간이 지나면 그만둔다. 일시 오류면 다시 pending, 무효 토큰이면 보낼 때와 같은 등록만 지운다 |
| `read_push(t,id,V,S,registered_at,expires_at,current_V)` | 8절 5번. 참조는 Spring이 풀어 값으로 넘긴다 |
| `resume_push(t,V)` | 8절 6번. 시도한 적이 있고 skipped가 아닌 행을 최신순으로 준다. failed도 포함한다 |
| `skip_disconnected_push(C,N)` | `core.disconnect`가 12·38 거래에서 부른다. 그 회원의 23을 id순 FOR KEY SHARE로 잠근 뒤 24를 바꾼다. 34는 계정 삭제 연쇄로 24가 사라진다 |

- **순서** · 23 → 24 순으로 잠근다. 업체를 부르는 동안에는 DB 거래를 열어 두지 않는다. 겹치는 일끼리의 순서는 [아래 표](#push-locks)에 있다.
- **지운 공지(V38)** · 준비, E6, E7이 함께 쓰는 `push_receivable`이 20에 지우지 않은 공지가 있는지 본다. 삭제가 24를 잠그거나 바꾸지 않으므로 잠금 순서는 그대로다. 준비가 삭제보다 먼저 끝난 신호는 나갈 수 있지만 E6·E7이 빈 배열이라 내용이 보이지 않는다.
- **재시도** · 30초 → 2분 → 10분 → 1시간 → 6시간이라 최대 6번 시도한다. 알림이 생긴 지 24시간이 지나면 남은 횟수와 관계없이 끝난다.
- **발송 스위치** · `gym.push.enabled`(기본 꺼짐)를 DB 연결마다 설정값 `gym.push_enabled`로 넘긴다. 꺼져 있으면 24를 만들지 않아 나중에 켜도 밀린 것이 나가지 않는다.
- **작업자** · 발송은 `@Scheduled`가 아니라 자기 스레드 하나로 5초마다 돈다. ShedLock을 쓰지 않고 행 점유로 여러 서버의 중복을 막는다. 한 요청에 최대 100건을 보낸다.

<a id="push-locks"></a>

**23과 24의 잠금 순서** · 알림을 만드는 업무는 그 회원의 23을 KEY SHARE로 잠그고 커밋까지 쥔다. 폐강처럼 여러 회원에게 차례로 알리면 23을 잡는 순서가 회원 순서라 id순이 아니다. 그래서 23을 지우는 쪽이 아래 규칙을 지킨다. 세션까지 지우는 일의 전체 순서는 01 → 32 → 23 → 24다.

| 일 | 잠금 순서 | 교착을 막는 방법 |
|---|---|---|
| 알림 생성 트리거 | 01·21(FK) → 23 KEY SHARE → 24 추가 | 한 문장 안에서는 id순. 문장 사이의 순서는 정해지지 않는다 |
| 연결 해제 12·38 | 01 → 05 → 23 KEY SHARE(id순) → 24 → 이후 알림의 23 | 24보다 23이 먼저다 |
| 기기 등록 32 | 01 → 32 → 23(자기 기기와 같은 토큰의 기기) → 24 연쇄 | `lock_push_devices`. 둘을 한꺼번에 잡지 못하면 모두 놓고 다시 시도한다 |
| 로그아웃 E1 | 01 → 32 → 23 하나 → 24 연쇄 | 갱신 토큰 재사용과 같은 32 → 23 순서다 |
| 다른 세션 종료 A4 | 계정 잠금 → 32(id순) → 23 → 24 연쇄 | `lock_account_sessions`가 32를 잠근 뒤 `lock_push_devices`를 부른다 |
| 갱신 토큰 재사용 | 32 하나 → 23 하나 → 24 연쇄 | 하나씩이라 순서가 뒤집히지 않는다 |
| 탈퇴 34 | 계정 잠금 → 01 → 05 → 32 → 23 → 24·21 | 회원을 지우기 직전에 `lock_account_sessions`를 부른다 |
| 만료 세션 정리 `prune_auth` | 32 → 23 → 24 연쇄 | 32와 23을 기다리지 않는다. 남이 잡은 세션은 다음 정리로 미룬다(`free_push_sessions`). 한 거래에서 5,000개까지만 지운다 |
| 알림 보관 정리 `prune_notifications` | 21 → 24 | 둘 다 기다리지 않는다. 남이 잡은 알림은 다음 정리로 미룬다. 한 거래에서 5,000건까지만 지운다 |
| 점유·끝내기·영수증 고르기 | 24만 | 잡힌 행을 건너뛴다 |
| 준비 S7, 결과 S8, 영수증 결과 | 23 하나 → 24 하나 | 무효 토큰이면 23을 처음부터 FOR UPDATE로 잠근다. 24를 쥔 채 23의 잠금을 올리지 않는다 |

- `lock_push_devices`의 재시도는 10ms마다 하고 2초가 지나면 잠금 대기 초과(55P03)로 끝낸다. 기기가 하나뿐이면 그냥 기다린다.
- 정리에서 미룬 만료 세션은 이미 쓸 수 없고, 미룬 알림은 30일이 지나 목록에 나오지 않는다. 한 시간 뒤 다시 지운다.
- 두 정리의 상한은 정리가 23과 24를 오래 쥐어 32와 연결 해제가 2초 대기 초과로 실패하지 않게 한다. 만료 세션이 상한만큼 있으면 `prune_auth`는 나머지 정리를 하지 않고 바로 끝낸다. 작업은 0건이 될 때까지 새 거래로 이어 부른다.
- 겹치는 자리를 정해 확인하는 시험은 `PushLockIntegrationTest`다.

### 제한된 운영 작업

[관리자 본인 인증](07-api-specification.md#admin-auth)은 [V17·V18 전용 함수](06-security.md#roles)를 쓴다. admin_begin의 예약 뒤 거래 밖에서 BCrypt를 대조하고 admin_fail 또는 admin_finish로 확정한다. 계정 잠금 뒤 상태와 해시를 다시 대조하고 임시값이면 소진과 제한 S 생성을 함께 커밋한다. admin_touch는 만료 시 삭제를 커밋하고 빈 인증을 반환한다. admin_rotate는 재사용 폐기를 커밋하며 무활동 시간을 연장하지 않는다. admin_password는 최근 확인과 해시를 재검사하고 일반 변경은 현재 S만 유지하며 최초 변경은 모든 S를 종료한다.

**[V19 센터 직원 계정](07-api-specification.md#staff-accounts)**. 전용 함수 소유자와 RLS는 [06 역할 표](06-security.md#roles)를 따른다. 인증 표 접근을 위해 26과 run_command 경로에서 분리했다. 25와 공통 요청 키 잠금·정규화 해시·결과 대조 함수는 공유한다.

| private 진입점 | 처리 |
|---|---|
| admin_centers(t) | Y3 한 시점에서 유효한 자기 A·활성 소속과 권한 목록·버전을 읽는다. 최고 관리자는 12종을 계산한다 |
| staff_read(t,scope,C?,U?) | 같은 DB 시점에서 staff_actor가 일반 S를 검사한다. centers·accounts는 앱 관리자, coaches는 해당 최고 관리자, history는 해당 최고 관리자와 이력 권한 코치만 허용한다. 코치에게는 대상 U를 제외한다 |
| staff_command(t,op,C?,R,args,h?) | Spring이 거래 밖에서 임시값과 BCrypt 해시 h를 준비하고 t를 주입한다. staff_request로 접수 검사 후 요청 키 → 발급자와 기존 대상의 U 오름차순 → 발급자 S → 05 센터 순서로 잠근다. 잠금 뒤 주체와 유효 A를 다시 확인한다. 동일 성공은 U만 반환한다. 새 변경은 31·38·04와 필요 시 32·33 폐기, 25·39 추가를 한 거래에 처리한다. 실패 시 전부 롤백한다 |
| staff_result(t,op,C?,R,args) | 공용 X8의 계정 변경 분기다. staff_request가 변경과 같은 역할·대상 검사, 동작별 키 확인, 권한 정렬 및 입력 해시 비교를 한다. 25에서 성공을 확인하면 대상 U만 주고 그 밖에 결과가 없으면 UNKNOWN이다. 임시값·해시는 대조 대상에서 제외한다 |

최고 관리자 초기화의 C는 대상 소속에서 찾고 원 입력에는 null을 쓴다. V17의 issue_center_admin이 새 U·38·A를 만들고 reset_center_admin이 이전 임시값·세션을 없앤다. ST3은 세션을 유지한다. ST5 비활성화는 A를 유지하며 O3 회수와 구별한다. 자격 기간이 바뀌면 rotate_app_qualification 트리거가 U 잠금 뒤 세션을 폐기하고 재부여 때 새 키를 만든다.

**V20 업무별 검사** · business_access(t,C,op)는 허용 목록에 든 조회·변경과 유효한 32·38·04를 대조하고 미구현 동작은 닫는다. business_actor는 staff_actor로 일반 세션을 확인하고 같은 스냅샷에서 현재 A와 권한을 구한다. 조회와 X8은 STABLE이고 응답에서 미허용 키를 생략한다. ST3의 커밋 뒤에는 새 토큰을 발급받을 필요가 없다.

**V30 조회당 한 번의 판정** · [V30](../../backend/src/main/resources/db/migration/V30__roster_member_reads.sql)부터 X5와 X6의 행 정책은 `business_access`를 행마다 부르지 않고 V28의 `reading_center(업무)`를 조회마다 한 번 부른다. 현재 세션이 그 업무로 열 수 있는 센터 하나를 돌려주므로 열리는 행은 V22와 같다. `booking_review(t,C,B[])`는 확정 예약 여러 건의 대조값·경고·사유 필요 여부를 한 번에 계산해 B별로 준다. 한 건이라도 읽지 못하면 전부 거절한다. 두 진입 함수는 `enable_seqscan=off`로 실행해 쌓인 예약 수와 무관하게 인덱스로 찾는다. [정책 목록](06-security.md#v30-app)은 06에 있다.

- accept_command에서 동작 권한과 business_arguments를 확인한다. run_command 진입, R 잠금 직후와 업무별 센터 잠금 뒤 core.recheck_actor가 현재 거래의 26에서 원 동작·U·S·A를 다시 대조한다. 회원 승인 시 기존 N → C 순서를 유지한다. 동일 입력의 성공을 돌려주기 전에도 권한을 확인한다.
- business_arguments는 기존 정규화를 유지하고 새 51의 두 키를 원 입력 해시에 포함한다. get_command_result도 같은 형식을 사용한다. X8은 결과와 현재 권한을 대조하므로 성공 후 바뀐 예약 상태나 경고를 다시 실행 조건으로 쓰지 않는다. 신청 삭제는 25의 request_join·reject_join 참조만 비운다.

아래 O2·O3는 운영자 전용이며 각 행은 독립 거래다. 해당 자연 키나 지정 id를 잠그고 동일 상태는 그대로 반환한다. 중복 생성은 기존 행과 값이 다르면 STATE_CHANGED다. 실패는 전부 롤백하고 원인을 확인한 뒤 같은 대상으로 재시도한다. 설정 묶음은 open_before_min, book_before_min, cancel_before_min, remind_before_min, wait_capacity(모두 i)다. O2와 39 모두 remind_before_min ≥ 1, 나머지 ≥ 0, open_before_min > book_before_min을 강제한다. 범위 위반은 INVALID_INPUT이다.

| 입력 → 결과 | 대상·검사·예 |
|---|---|
| publish_terms(id:uuid,kind,version,document_url,effective_at,is_required) → id | 02 추가. 필수 종류의 새 v2는 가능하고 같은 종류·버전 또는 적용 시각 중복은 거절한다. 세 종류 모두 is_required=true만 허용한다. false·NULL은 INVALID_INPUT이다. 입력은 W의 manifest에서 게시 스크립트가 만들고 호출 전에 미리보기를 manifest와 대조한다. W에 미확정 항목을 배포·대조한 뒤 호출하고, 성공하면 W에서 확정한다([07 O1](07-api-specification.md#server)). effective_at은 미래 시각을 허용하며 시행 여유와 그 예외는 게시 스크립트가 판정한다. |
| provision_center(C,name,address,phone,opening_hours,description,설정) → C, edit_center(C,같은 기본 정보) → C | 05와 11을 동시 생성한다. 수정은 기존 05 기본 정보만 갱신한다. 같은 이름의 다른 C는 가능하고 공백 이름·없는 수정 대상은 거절한다. |
| grant_admin(C,U,id:uuid) → A, revoke_admin(C,A) → A | 부여는 U 잠금 → 31.kind=admin·01 부재 재검사 → 05 잠금 → 04 중복 검사 → 04 삽입, 회수는 U 잠금 → 05 잠금 → 04 검사다. 전환 전의 관리 표시 미러 확인은 31의 계정 종류 확인으로 바뀌었다. 부여는 새 행과 granted_at, 회수는 revoked_at을 쓴다. 재부여는 새 A, 같은 C·U의 중복 유효 부여는 거절한다. 계정 파기 전 회수하고 auth_user_id를 비운다. V17은 소속을 확인한다. 새 센터 계정은 issue_center_admin이 발급 주체 검사·31·38·04·임시 해시를 한 거래로 처리한다. reset_center_admin은 초기화·코치 상태 변경과 모든 세션 폐기를 함께 수행한다. 두 함수는 V19 staff_command에서 사용하는 내부 함수다. |
| release_version(platform,minimum_build,latest_build,store_url) → platform:s | 28 플랫폼별 생성·증가 검증 후 갱신한다. ios/android만, 0 ≤ 최소 ≤ 최신이다. 최신 역행은 거절한다. |

O2·O3는 업무 기준선 1부 V4에서 `private.provision_center`·`edit_center`(소유 `gym_center_provision`, 실행 역할 `gym_op_center`)와 `private.grant_admin`·`revoke_admin`(소유 `gym_admin_grant`, 실행 역할 `gym_op_admin`)으로 만들었다. 없는 수정·회수 대상, 없는 계정·센터, 공백 이름·설정 범위 위반은 INVALID_INPUT, 같은 id의 다른 값·관리자가 아닌 계정·회원 계정·같은 C·U의 유효 권한 중복은 STATE_CHANGED다. 최초 앱 관리자 생성·단독 복구는 gym_op_bootstrap의 bootstrap_app_admin만 사용한다. 센터 계정 발급을 운영 명령에 위임하지 않는다.

<a id="app-admin"></a>

### V21~V24 앱 관리자 명령과 후속 권한 전환

[V20](../../backend/src/main/resources/db/migration/V20__staff_business_permissions.sql)의 `business_access`·`business_actor`와 [V19](../../backend/src/main/resources/db/migration/V19__staff_accounts.sql)의 직원 관리 범위를 유지한다. 처리자 기록은 V21에서, 센터 업무 18개(조회 X3·35·X4·X5·X6, 변경 36~38·40·41·45~52)와 그 X8의 외부 연결은 [V22](../../backend/src/main/resources/db/migration/V22__app_admin_center_business.sql)에서 구현했다. 직원 관리 8개와 그 X8은 [V23](../../backend/src/main/resources/db/migration/V23__app_admin_staff_accounts.sql)에서, 센터 상세·생성·수정과 회원 검색의 발급 기준은 [V24](../../backend/src/main/resources/db/migration/V24__platform_centers.sql)에서, 센터 정지·복구와 정지 중 제한은 [V25](../../backend/src/main/resources/db/migration/V25__center_suspension.sql)에서 구현했다. OTP는 후속이다. V21 당시에는 다음과 같았다. [V21](../../backend/src/main/resources/db/migration/V21__app_admin_actor.sql)의 `private.call_app_command(t,op,R,C,args)`는 소유자 전용이다. 앱 관리자는 이 내부 경로로만 36·37·40·41·45·49·50·52를 실행할 수 있다. `gym_app`에는 실행권을 주지 않으며 Spring의 [기존 HTTP 77개](../../contracts/README.md#staff-business)와 일반 X8의 접근 범위는 그대로였다. V22는 이 내부 전용 진입점을 없애고 직원과 같은 `call_command` 하나로 합쳤다.

**V22 처리 순서**

1. **판정** · `private.center_actor(t,C,op,args)`가 37 행이 있는 계정(회수 포함)은 `app_business_actor`로, 그 밖에는 `business_actor`로만 판정하고 종류·U·S·A 또는 자격 ID·권한 목록을 준다. 한쪽에서 거절된 계정을 다른 쪽으로 넘기지 않는다. 직원에게만 적용할 조건은 직원 분기에 둔다. 조회 5개, `accept_command`, `get_command_result`가 이 함수를 쓴다.
2. **조회 범위** · 앱 관리자이면 확인한 C를 거래 한정 `gym.app_center_id`에 넣고 직원이면 비운다. `private.app_business_reader()`는 유효한 앱 관리자일 때만 그 C와 현재 자격 ID를 돌려주며 RLS가 이 C의 행만 연다. X5는 앱 관리자의 확정 예약에 `note_required=true`를 준다. 나머지 응답은 최고 관리자와 같다.
3. **입력** · `private.app_arguments`를 접수와 X8이 함께 쓴다. 38·46·47은 `reason`, 48·51은 `note`에서 양끝 유니코드 공백을 지우고 비면 INVALID_INPUT이다. 51은 대조값과 경고 확인값도 필수다. 나머지 8개와 직원 입력은 `business_arguments` 그대로이며 `reason`을 거절한다.
4. **실행과 이력** · R → 앱 관리자 U·S → 필요 시 회원 → C 순서와 재검사는 V21 그대로다. 38·46·47·48·51은 대상을 잠근 뒤 이전 값을, 딸린 홀딩·예약 정리와 승격까지 끝난 뒤 다시 읽은 이후 값을 `core.keep_change`로 넘긴다. `run_command`가 사유와 함께 이력 한 행에 쓴다.
5. **X8** · 현재 처리자의 종류와 A 또는 자격 ID로 25를 찾는다. 직원과 앱 관리자의 결과, 재부여 전 자격의 결과는 서로 찾지 못해 UNKNOWN이다. 응답에 사유·전후 값·처리자는 없다.

**V23 직원 관리 처리 순서**

1. **판정** · `private.staff_manager(t,C)`가 37 행이 있는 계정(회수 포함)은 앱 관리자 분기로, 그 밖에는 자기 센터 최고 관리자 분기로만 보낸다. 앱 관리자 자격 조건은 센터 업무와 같은 `app_center_actor`를 쓴다. 최고 관리자가 아직 없는 C에서도 된다. 센터 정지는 이 판정에 넣지 않는다. 조회와 중복 성공까지 막히므로 `staff_command`가 기존 결과를 돌려준 뒤 직원의 새 변경만 막는다(V25). 확인한 C는 V22의 거래 한정 `gym.app_center_id`에 넣고 `staff_app_center()`가 RLS와 발급 재검사에 전달한다.
2. **입력** · `staff_request`가 접수·잠금 뒤 재검사·X8에서 같은 정규화를 한다. 앱 관리자의 reset_head·replace_coach_permissions·reset_coach·deactivate_coach는 `reason`이 필수이고 발급 둘과 최고 관리자의 모든 입력은 `reason`을 거절한다. 공백 처리는 센터 업무와 같은 `app_reason`이다. reactivate_coach는 형식만 확인하고 필요 여부는 4에서 정한다. X8에서만 사유 없는 옛 reset_head 입력을 받는다.
3. **잠금** · R → 관련 U 오름차순 → 발급자 S → C 순서와 잠금 뒤 재검사는 V19 그대로다.
4. **실행과 이력** · 대상의 버전·활성 상태를 먼저 보고 다르면 STATE_CHANGED다. 이어 재활성화의 권한 집합이 저장된 값과 다른데 사유가 없거나, 같은데 사유가 있으면 INVALID_INPUT이다. 변경 전후의 값은 잠근 뒤 서버가 읽어 39 한 행에 사유와 함께 쓴다. 직원 처리에는 쓰지 않는다.
5. **X8** · `staff_result`는 현재 처리자의 종류와 A 또는 자격 ID로만 25를 찾는다. 직원·앱 관리자·재부여 전 자격의 결과는 서로 UNKNOWN이고 같은 키의 다른 C·사유는 REQUEST_CONFLICT다.

**V24 센터 상세·생성·수정 처리 순서**

[V24](../../backend/src/main/resources/db/migration/V24__platform_centers.sql)의 `private.platform_center(t,C)`, `center_command(t,op,C,R,args)`, `center_result(t,op,C,R,args)`를 쓴다. 26과 `call_command`를 거치지 않는다. 센터 업무의 접수는 이미 있는 C를 요구하고 C를 해시에 넣어, C를 서버가 만드는 생성에 맞지 않기 때문이다.

1. **판정** · `app_actor(t)`가 센터 업무와 같은 앱 관리자 자격을 대상 센터 없이 확인한다. 자격이 없으면 C의 존재나 업무 규칙에 맞는지와 관계없이 ACCESS_DENIED다. JSON 형식 오류(NUL이 든 문자열, 정수 자리의 소수)만 그 전에 INVALID_INPUT으로 걸리며 센터나 결과의 존재는 드러나지 않는다. `app_center_actor`는 이 함수에 C 존재 확인을 더한 것이다.
2. **입력** · `center_request`가 접수·잠금 뒤 재검사·X8에서 같은 검사를 한다. 모든 키가 필요하고 `reason` 등 다른 키는 거절한다. 글자 수는 코드 포인트로 세며 상한은 이름 100·주소 200·전화 50·운영 시간 500·소개 2000으로 확정했다(2026-12-22 사용자 결정). 문자열은 보낸 그대로 저장한다. 유니코드 공백뿐인 이름, 범위 밖 설정, 없는 수정 대상은 INVALID_INPUT이다.
3. **잠금** · R → U·S → C 순서다. 잠근 뒤 자격과 기존 결과를 다시 읽는다. 생성은 새 C라 C 잠금 대기가 없다.
4. **실행과 이력** · 생성은 새 C를 정해 `provision_center`로 05와 11을 함께, 수정은 `edit_center`로 05의 기본 정보만 쓴다. 25와 `center_actions` 한 건을 같은 거래에 남긴다. 수정은 버전을 받지 않아 C를 나중에 잠근 저장이 남는다.
5. **X8** · 생성은 C를 받지 않고 현재 자격 ID·동작·R과 C 없는 입력 해시로 찾아 새 C를 돌려준다. 수정은 원 C까지 대조한다. 재부여 전 자격의 결과는 UNKNOWN이다.

<a id="center-status"></a>

**V25 센터 정지·복구 처리 순서**

[V25](../../backend/src/main/resources/db/migration/V25__center_suspension.sql)는 V24의 `center_command`·`center_result`에 `suspend_center`·`resume_center`를 더한다. 없는 C는 INVALID_INPUT이고 X8은 같은 경로로 찾는다.

1. **잠금** · R → U·S → C로 다른 앱 관리자 변경과 같다. 잠근 뒤 자격과 기존 결과를 먼저 보고, 새 실행이면 `set_center_status`가 C를 잠근 다음 문장에서 읽은 버전과 상태를 대조한다. 다르면 STATE_CHANGED다.
2. **정지** · 05의 상태와 버전, 25, 사유와 전후 값이 있는 `center_actions` 한 건만 쓴다. 수업·예약·대기·세션은 그대로다.
3. **복구** · 상태를 바꾼 같은 거래에서 `resume_waitlists(C,t)`가 마감 대기를 끝내고, `t < cancel_closes_at`이며 대기가 남은 미폐강 회차를 `(starts_at,L)` 순으로 `promote_waitlist`에 넘긴다. 하나라도 실패하면 상태·버전부터 결과까지 모두 되돌아간다. 26에는 이 거래 동안만 system 문맥 행을 둔다.
4. **막는 자리** · C를 잠근 뒤 `core.require_active_center(C)`가 새 문장에서 상태를 읽는다. 직원은 `prepare_admin`·`lock_pending_join`·`admin_disconnect`에서 처리자가 A일 때만, 회원은 `request_join`·`book_class`·`member_pass`에서 본다. 직원 관리는 `staff_command`가 기존 결과를 돌려준 뒤 본다. 접수(`accept_command`)와 처리자 판정에는 넣지 않는다. 정지 전에 성공한 요청의 재전송과 X8이 막히지 않게 하기 위해서다.
5. **승격** · `core.promote_waitlist` 첫머리에서 상태를 보고 정지면 0건으로 끝낸다. 여덟 경로가 모두 이 함수를 거친다.
6. **조회** · 13은 정지면 STATE_CHANGED, 14는 본인의 확정이나 유효 대기가 없을 때만 STATE_CHANGED다.

경합은 C 잠금 순서로 정해진다. 예약이 먼저면 예약이 남고, 정지가 먼저면 예약은 거절되며 차감과 결과 기록이 없다.

**V24 회원 검색과 신청** · `private.head_issued(C)`는 38에 최고 관리자 행이 있는지만 본다. 이 행은 지우지 않으므로 첫 로그인 전, 비밀번호 초기화나 04 권한 회수 뒤에도 참이다. 05는 이 조건을 만족하는 센터만 주며 이미 등록·신청한 회원에게도 같다. 06은 N → C를 잠근 뒤 같은 조건을 보고 없는 센터와 같은 ACCESS_DENIED를 준다. 발급도 같은 C를 잠그므로 먼저 잠근 쪽이 확정된다. 이미 등록·대기 중이라는 STATE_CHANGED보다 먼저 판정한다. 09와 07·08·11~25는 그대로다.

아래는 V21에서 정한 접수·잠금·기록 원칙과 남은 후속이다. `call_app_command`·`accept_app_command`는 V21 시점의 이름이다.

1. **접수** · 직원은 `accept_command`에서 기존 A를 확인한다. 앱 관리자 내부 명령은 `accept_app_command`에서 `app_business_actor`로 일반 관리자 S·실제 관리자 U·37의 부여 시각과 미회수 자격·38과 유효 A 부재·C 존재·허용 동작을 검사한다. 요청에는 처리자 키를 받지 않는다. `business_arguments`로 정규화한 뒤 26에 Q·U·S·C·시각·`app_admin`·자격 ID·동작·R·인자를 넣고 기존 인계 절차를 쓴다. 조회 API는 V22에서 확장했다.
2. **잠금과 재검사** · `run_command` 진입 시 `core.recheck_actor`로 확인한다. 앱 관리자는 R → `lock_app_business_actor`의 U·S 순서로 잠근 뒤 같은 거래의 원래 26과 현재 U·S·자격 ID·C·동작을 다시 대조한다. 회수·로그아웃이 먼저 확정되면 중복 성공도 반환하지 않는다. 새 실행은 신청의 N → C 또는 업무의 C를 잠근 뒤 `lock_pending_join`·`prepare_admin`에서 새 문장으로 다시 검사한다. 대상·상태·잔여 조건을 유지한다. 정지 중 제한은 아래 N-17을 따른다.
3. **기록** · 앱 관리자일 때 직원 A는 비워 둔다. `core.app_action`은 같은 거래·C의 앱 관리자 Q를 찾는다. 승인·연결과 발급, 홀딩 취소, `record_booking_event`·`apply_ledger`는 [같은 사건](04-table-specification.md#app-admin)을 참조한다. 회원·시스템과 자동 승격은 기존 주체를 지킨다. 새 직원·앱 관리자 업무 성공 때만 `center_actions` 한 행과 25를 업무·원장·알림과 함께 확정하고 26을 지운다. 실패는 함께 롤백한다. [로그인 실패 기록](06-security.md#app-admin)은 별도다.
4. **직원 계정(V23 구현)** · 26을 거치지 않는 `staff_read`·`staff_request`·`staff_command`, 내부 `check_issuer`와 발급·초기화 함수까지 같은 자격 판정을 적용한다. R → 관련 U 오름차순 → 발급자 S → C 잠금 뒤 발급자와 실제 대상의 센터·역할·유효 A·상태·편집 버전을 동작별로 재검사한다. 기존 `staff_result_scope`와 39의 입력 정책도 앱 관리자의 코치 관리까지 확장한다. 임시값 발급 여부, 세션 폐기와 버전 증가는 신규 성공 때만 적용한다.
5. **중복과 X8** · 센터 업무 13개는 V22에서, 직원 변경 5개(`staff_result`)는 V23에서 구현했다. V21 내부 명령은 같은 자격·동작·R에서 C 포함 입력 해시가 같을 때만 기존 결과를 돌려준다. [CommandResultService](../../backend/src/main/java/com/gymapp/command/CommandResultService.java)는 직원 변경을 별도로 보내며 일반 관리자 업무에는 토큰 대상에 따라 `admin`을 전달한다. 같은 관리자 웹 토큰 대상 안에서 DB가 U·S와 권한을 대조해 실제 처리자 종류와 ID를 결정한다. `staff_result`와 일반 업무 모두 앱 관리자라면 25 키 `(app_admin, qualification_id, operation, R)`와 [원 요청의 C 규칙](07-api-specification.md#app-admin)에 맞춘 정규화 입력 해시를 대조한다. U50의 필수 사유도 원 입력과 함께 대조하되 결과에는 사유·전후 값을 넣지 않는다. 이전 자격의 결과나 같은 C의 타인 결과는 넘기지 않는다. 정지 중에도 기존 결과 조회는 현재 권한을 검사하되 이미 처리한 업무의 실행 조건을 다시 적용하지 않는다.

**앱 관리자 변경 기록(N-16·18)** · 센터 업무 13개 중 해당하는 38·46·47·48·51은 V22에서, 최고 관리자·코치 초기화와 코치 권한 변경·비활성화는 V23에서 기록한다. 나머지와 조회는 후속이다. [U50 지정 변경](../admin-web/screen-flows.md#premise)에만 공백 아닌 사유를 요구하고 실제 변경 전후를 같은 거래에서 기록한다. 수업 취소는 잠금 뒤 예약자 유무, 출석은 최초 입력과 정정 여부를 구분한다. 그 밖에는 실제 처리자·시각·업무와 대상만 기록한다. 등록 거절 사유는 받거나 기록하지 않는다(U28). 인증 정보는 이력에서 제외한다. 직원의 기존 업무별 사유 규칙은 유지한다. 조회 시 [U52의 처리자 표시와 상세 열람 제한](06-security.md#app-admin)을 적용한다.

**회원 검색과 센터 정지·복구(N-17)** · 발급 전 검색 제외·신청 차단과 발급 뒤 자동 노출은 V24에서, 정지·복구는 [V25](#center-status)에서 구현했다. 발급된 센터의 검색·상세는 정지 중에도 유지하고 새 신청·재신청만 막으며 회원에게 정지 사실과 사유를 보내지 않는다.

- 정지한 C의 직원은 기존 권한 안에서 조회만 할 수 있다. 앱 관리자는 평소대로 조회·변경한다. 회원은 위 검색 외에 본인 기록 조회, 본인의 확정 예약 취소(23)·유효 대기 취소(25), 신청 취소(07), 거절 카드 삭제(08), 연결 끊기(11·12)와 표시 순서(10)가 가능하다. 새 신청·예약·대기·홀딩과 일반 수업 탐색은 막는다. 수강권 기간은 정지 중에도 그대로 흐르고 자동으로 늘리지 않는다(2026-12-22 사용자 결정). C가 생략되면 L·B·P·H 등에서 찾는다. 새 변경을 실행하기 직전에 C 잠금 아래에서 검사한다. 접수에서는 검사하지 않는다. 정지 자체로 수업·예약을 취소하지 않는다.
- 정지 중에는 회원 취소·연결 끊기·앱 관리자 대리 취소·정원 증가·일괄 정리 등으로 빈자리가 나도 자동 승격과 그에 따른 차감·`promoted`를 멈춘다. 남은 순서와 빈자리를 유지한다. 23은 기존 취소 마감·한도·원권 복구·알림 규칙을 따르고 25는 차감·복구·한도 사용이 없다. 취소 마감 정각부터 대기는 무효다. [매분 정리](#jobs)와 업무 전 정리가 겹쳐도 마감 종료와 허용된 `wait_ended`는 한 번만 기록한다.
- 복구 거래에서 C를 잠그고 자격과 현재 상태를 확인한 뒤 복구 요청의 판정 시각 t를 기준으로 마감 대기를 정리하고, 취소 마감 전인 미폐강 회차의 빈자리를 [6절의 순서](#booking)로 채운다. 회차별로 기존 `wait_no` 순서대로 자격을 재검사한다. 취소·종료된 대기는 되살리지 않는다. 예약 마감 뒤에도 취소 마감 전이면 가능하다. 복구 중 오류는 상태·승격·원장·알림·이력·결과를 함께 롤백하며 중복 성공·X8은 승격을 반복하지 않는다.

<a id="read"></a>

## 4. 조회와 화면 판정

목록의 동률은 각 표 id 오름차순으로 푼다. 아래에서 본인과 센터 범위를 벗어난 단건은 ACCESS_DENIED, 잘못된 날짜 구간은 INVALID_INPUT이다. 등록이 없으면 회원 범위의 센터 검색·설정·예외 알림을 유지한다. 미노출 회차는 회원 조회에서 제외한다. [정지 중](#app-admin)에는 본인 기록과 취소에 필요한 조회를 유지하고 14는 본인 확정·유효 대기가 있는 회차만 허용한다.

| 주체·호출 | 읽는 열과 반환 예 |
|---|---|
| 공개 app_versions(platform) 단건 조회 | 28의 platform, minimum_build, latest_build, store_url. 최소 미만은 차단, 최신 미만은 업데이트 안내다. 누락은 정상 최신으로 간주하지 않고 재조회한다. |
| 회원 get_profile() | V26은 본인 01의 프로필·phone만 읽고 로그인 수단 휴대폰은 Spring이 붙인다. V37부터 push_enabled와 22의 종류 12개(누락 설정은 true)를 Kind 표 순서로 함께 준다. 테마·시스템 설정 따름은 앱이 처리한다. |
| 관리자 list_activities(C, from, until, 동작?)·get_activity(C, 사건) | [V27](../../backend/src/main/resources/db/migration/V27__center_activity_history.sql). `history_viewer`로 열람 자격을 확인한 뒤 `center_actions`와 39를 센터·기간으로 먼저 좁혀 합치고 대상 종류마다 한 번씩 이름을 붙인다. 기간은 한국 날짜 최대 93일이다. 목록 함수의 소유자는 사유·전후 값을 읽지 못하고 한 건 함수만 읽는다. [노출 규칙](07-api-specification.md#draft-q63)은 07에 있다. |
| 관리자 list_class_types(C)·query_center_members(C, 이름?, 번호?, 상태[]?)·list_center_classes(C, from?, until?, L[]?) | [V28](../../backend/src/main/resources/db/migration/V28__center_basic_reads.sql). 공통 입구 `center_reader`가 `center_actor`로 자격을 확인하고, 행 정책이 같은 센터를 여는지까지 본다. 회원은 등록 중이면 현재 값, 끝났으면 최신 사본을 붙인 뒤 거른다. 수업은 센터와 기간 또는 ID로 먼저 좁히고 예약을 한 번에 센다. 수업 ID가 하나라도 맞지 않으면 전부 GA004다. [조건과 응답](07-api-specification.md#draft-q61)은 07에 있다. |
| 관리자 get_today_summary(C)·count_join_requests(C) | [V29](../../backend/src/main/resources/db/migration/V29__attendance_dashboard.sql). 입구는 V28의 `center_reader`다. 오늘 현황은 그날 수업을 한 번 읽고 예약을 한 번에 센다. 활성 직원이면 권한 없이 부르고, 승인 대기 건수는 `application_manage`가 필요하다. 둘 다 숫자만 준다. [세는 기준](07-api-specification.md#draft-beta-order)은 07에 있다. |
| 회원 search_centers(query:s?) | 05.name 부분 일치, 생략 시 검색 대상 전체를 name,id 순으로 읽는다. [V24](#app-admin)부터 최고 관리자를 발급한 센터만 검색한다. C와 기본 정보, 본인 06·08의 신청·등록 상태를 돌려준다. V25부터 `canRequestJoin`을 더한다. 미가입은 SIGNUP_INCOMPLETE다. |
| 회원 list_my_centers() | C와 기본 정보를 포함한 08.active를 sort_order 순으로 05와 조인하고 06의 pending·표시 중 rejected 카드(J·상태·C·센터명)를 분리한다. 21의 30일 미만 미읽음 여부를 센터별·전역 예외별로 준다. 첫 active가 기본 센터, 0개면 센터 없음이다. 09는 active가 없어도 조회 t의 한국 날짜 D를 today:d로 준다. V25부터 [기능별 가능 여부](07-api-specification.md#center-status)를 더한다. |
| 등록 preview_disconnect(C) | 13·17·14로 아래 5절의 취소 예정 확정·대기, 복구 횟수, 유지 예약을 구별해 건수와 대상 일정을 반환한다. 마감이 지나면 유지 쪽으로 옮겨진다. 실행 보장은 없다. |
| 등록 list_classes(C,day:d), get_class_options(L) | L·K와 12·13의 종류·제목·설명·강사·시각·정원·폐강, 17 집계와 본인 B·상태·순위·출석·충돌 제목, 14~16의 P별 선택 가능 여부와 아래 버튼을 반환한다. 일별 starts_at,id 순이다. 상세는 같은 판정에 권별 사유와 취소 안내를 더한다. 만석이어도 상세가 열린다. 호출 14는 조회 판정 t를 asOf:z로 주고 13의 두 마감과 비교한다. 본인 확정·유효 대기는 choices=[]이며 표 17이 가리키는 미회수 표 14의 실제 P를 selectedPassId로, 권 이름을 usedPassName으로 준다. 지난 회수권은 이름만 주고 ID는 null이다. 본인 유효 대기의 미회수권만 카드 표시와 무관하게 같은 시점의 14에서 종류·잔여·취소 한도와 잔여를 읽어 waitingPass에 담는다. 횟수제 양수면 afterBooking은 잔여−1, 0 또는 무제한이면 null이다. 그 외 waitingPass는 null이다. |
| 등록 get_calendar(C,from_date:d,until_date:d), list_my_bookings(C,from_date:d,until_date:d) | 한국 자정부터 끝 날짜 자정 미만의 주·월 또는 지정 범위다. 13·17에서 본인 confirmed와 유효 waiting만 날짜순으로 준다. 달력은 날짜별 present·absent·예약(미확인 포함)·대기 중 각 한 표시, 네 가지면 대기 제외다. 달력의 날짜별 상세는 일정에서 조회한다. 일정은 예정과 이미 시작한 이력을 구분하고 B,L,시각·제목·상태·출석을 준다. 취소는 제외한다. |
| 등록 list_passes(C), get_pass_history(P) | P와 14의 이름·종류·기간·전체·잔여·취소 및 홀딩 한도와 잔여, 15 허용 K, 16의 H·신청·적용 기간과 상태를 반환한다. 사용 중 우선, 종료일 가까운 순이다. 19.entry_no 역순으로 debit·refund·adjust의 일시·증감·관련 수업을 주고 조정은 ‘센터 조정’으로 표시한다. 관리자 설명·타인 이력은 숨긴다. 호출 17은 표시 카드와 독립적으로 본인 미회수 표 14와 표 16에서 D 기준 예정·진행 중인 manageableHolds(P,H,startsOn,requestedEnd,effectiveEnd,status)를 startsOn·H순으로 준다. 취소·종료·조기 종료는 제외하며 숨긴 카드의 이름·잔여·이력을 보충하지 않는다. |
| 관리자 list_join_requests(), get_approved_link(J) | 신청 관리자가 06.pending만 created_at·J 순으로 J·requestedAt·07 동의 여부·01 프로필과 번호를 준다. 단건은 해당 C의 approved J와 10을 대조해 M만 준다. 타 센터·거절·미승인은 ACCESS_DENIED다. X3의 pending마다 C·J와 01의 현재 이름·생년월일·성별·번호로 만든 불투명 profileVersion:s를 같은 시점에 준다. |
| 관리자 get_center_member(M) | 회원 조회로 같은 C의 08 상태와 M, 현재 01 또는 종료 시 최신 09 프로필·번호와 t의 한국 날짜 today를 준다. 예약 제목·시작과 종료·상태·출석은 기본이다. 수강권 조회는 P·권 전체와 홀딩·이력, 일정 조회는 L, 예약 관리는 B와 확정 건 booking_review의 대조값·경고·사유 필요 여부를 추가한다. V30부터 확정 건 전체를 한 번에 계산한다 |
| 관리자 get_class_roster(L) | 명단 조회로 같은 C의 L·K·시각, 확정 B순·마감 전 유효 대기 순번순으로 B·M·상태·순번·출석과 이름만 준다. 현재 이름, 끊김은 최신 사본, 탈퇴는 “탈퇴 회원”이다. P는 제외한다. 예약 관리가 있으면 확정 건에만 대조값을 추가한다 |

**수업 카드**는 02 4.4 순서로 첫 일치만 쓴다. 폐강 → 시작한 내 확정의 출석·결석·확인 전 → 끝난 미예약 수업의 종료 → 예약중 → 대기중 → 오픈 전 → 예약 마감 → 시간 중복 → 만석이며 대기 불가 → 수강권 필요 → 만석이면 대기 신청 → 예약하기다. 정원 초과도 만석이다. 마감 미정리 waiting은 집계와 충돌에서 뺀다. 순위는 앞선 유효 wait_no 수 + 1이다. 예약·대기 중이면 선택 대신 사용 권을 보여준다.

**권 선택**은 7절 카드에서 미만료인 본인 권만 표시하고 시작 전과 0회도 포함하되 선택은 막는다. 6절 자격 검사로 종류·기간·홀딩·잔여별 불가 사유를 주고 적격 중 종료일이 가장 가까운 권을 미리 고른다. 예상 잔여, cancel_closes_at, cancels_left(NULL은 무제한), 직접 취소 불가 및 예약 마감 후 재예약 불가를 구분한다. 회수권은 회원 목록·선택·이력 단건·홀딩 조회 모두 차단하며 지난 본인 수업 상세의 사용 권 이름만 예외다.

<a id="link"></a>

## 5. 신청과 연결

### 신청별 수명 (CTR·HOME·SET)

| 주체·입력 → 결과 | 검사 → 변경과 예 |
|---|---|
| 회원 reorder_centers(center_ids:uuid[]) → OK | 01 잠금 뒤 08 본인 active 전체와 순열을 비교하고 sort_order를 1부터 다시 쓴다. C2,C1은 C2가 첫 센터, 누락·추가 승인이 있으면 STATE_CHANGED다. |
| 회원 request_join(C,term_id) → J | 05 존재, 08.active와 06.pending 부재, 현행 제공 동의를 검사한다. [전환 후](#app-admin)에는 C를 직접 지정해도 접수 때와 N → C 잠금 뒤에 최고 관리자 발급과 운영 여부를 확인한다. 허용될 때만 기존 표시 거절의 rejection_card_ended_at을 기록하고 새 06(C,N,pending)과 07(J,C,subject_id=N,term_id,accepted_at=t)을 넣는다. 동의 저장 실패 시 기존 카드까지 복구한다. |
| 회원 cancel_join(C,J), delete_rejected_join(C,J) → OK | 각각 본인 pending, 본인 rejected이고 rejection_card_ended_at IS NULL인 한 행만 core.erase_join으로 삭제한다. 승인 선착·숨긴 과거 거절은 STATE_CHANGED다. |
| 관리자 reject_join(J) → J | pending과 07 일치 확인 후 06.status=rejected, resolved_at과 [처리자](04-table-specification.md#app-admin)를 쓰고 registration 거절 알림을 생성한다. 베타 거절 사유는 받거나 저장하지 않는다(U28). 신청 프로필 접근은 즉시 끝난다. 취소 선착이면 변경하지 않는다. |
| 관리자 list_link_candidates(J) → 후보 목록, profileVersion:s, mode:new/reconnect/restore, review:s | pending에 한해 아래 세 갈래와 후보별 M·최신 사본 id·일치 여부를 반환한다. 회원에게는 후보 유무도 공개하지 않는다. 35는 review와 같은 시점에 X3와 동일한 방식으로 profileVersion을 계산한다. 다르면 X3부터 다시 검토한다. 08의 본인 disconnected가 우선이면 reconnect, 아니면 09 최신 사본의 번호 일치 후보가 있으면 restore, 없으면 new다. restore 경로에서도 명시적으로 new를 선택할 수 있다. |
| 관리자 approve_join(J,mode,review:s,M?,previous_snapshot_id?,confirmed:b) → J | 아래 결정을 재계산한다. 승인·연결·이력·registration 승인을 함께 저장한다. 선택한 사본이 바뀌면 STATE_CHANGED로 다시 확인받는다. 승인 후 get_approved_link(C,J)로 M을 얻는다. |

core.erase_join(C,J,N,expected_status:s) → 삭제 수 i는 06 조건부 삭제 한 건과 07 CASCADE 한 건을 확인하고 신청 관련 25.result_ref=J를 NULL로 만든다. 취소·삭제 결과도 참조를 비운다. 삭제 증빙이나 신청 내용을 복원할 로그를 만들지 않는다. 이전 승인·동의·10과 표시 종료된 거절은 그대로다. 예를 들어 A 거절 뒤 B 재신청이 성공하면 B 취소나 B 거절 카드 삭제 후에도 A는 다시 표시되지 않는다. 독립 알림은 자체 수명을 따른다.

**승인 결정**은 06의 N을 잠근 후 05를 잠그고 06.pending, 07.subject_id와 C·J, 01 현재 번호, 08 상태를 다시 읽는다. review는 신청·센터·현재 프로필과 후보별 M·상태·최신 사본 ID를 정렬해 서버가 만든 불투명 검토값이다. 원문 대신 검토값만 접수한다. 값이 달라지거나 필수 선택이 빠지면 멈춘다.

1. 같은 C·N에 disconnected가 있으면 reconnect로 해당 M과 최신 사본만 허용한다. 번호가 바뀌어도 이 경로가 우선이다. active면 중복 승인 거절이다.
2. 없으면 같은 C의 withdrawn마다 09.snapshot_no 최대 한 행을 먼저 고르고 phone이 같은 후보를 모두 보여준다. 이름은 공백 제거 후, 생일은 날짜로 일치를 표시한다. 후보가 있으면 confirmed=true로 new 또는 한 건 restore를 명시한다. 후보가 없으면 new다. new는 M과 사본 입력이 없고 나머지는 두 값이 일치해야 한다.
3. V20은 06을 approved와 resolved_at·A로 바꾸고 08을 생성 또는 재활성화한다. member_id=N, approved_at=이번 승인 판정 시각 t, sort_order=본인 active 최대+1(없으면 1), 두 종료 시각 NULL이다. 10(C,J,M,A,mode,previous_snapshot_id,linked_at)을 추가한다. 신청별 이력 하나, 결정 A와 연결 A, 당시 N 일치를 검산한다. 예전 09·10과 M의 잔여·출석은 보존하고 계정 알림은 인계하지 않는다. [V21 내부 명령](#app-admin)과 X4에서는 A 또는 앱 관리자 사건으로 동일 승인임을 대조한다.

### 해제와 탈퇴

- 등록 disconnect_center(C) → OK, 관리자 admin_disconnect(M) → M은 active에 한한다. core.disconnect(M,reason:s) → 취소·유지 목록은 01의 네 프로필 값(번호 포함)을 09(C,M,captured_at,reason=disconnect,snapshot_no=기존 최대+1)에 복사한 뒤 08을 disconnected로 바꾼다. N 유지, sort_order=NULL, disconnected_at 기록이다. 중복 종료는 STATE_CHANGED다.
- t가 취소 마감 전인 17 확정·대기를 6절의 일괄 정리로 보낸다. 마감 후 확정은 유지하고 마감 대기는 deadline으로 종료하되 사전 정리부터 본인 21·24를 만들지 않는다. 취소 한도 0도 복구하고 한도는 쓰지 않는다. 14 기간·16 홀딩은 계속 흐른다. 본인 건별 알림을 억제하고 관리자 해제만 취소·복구와 유지 예약을 구분한 disconnected 한 건을 남긴다. 다른 회원의 승격은 [센터 상태](#app-admin)에 따른다. 해제 중 지난 remind_at은 재승인 뒤에도 소급하지 않는다. 해제 뒤 관리자는 남은 예약 취소·출석, 기존 권 변경·회수가 가능하다. V6은 이 정리를 공용 `core.close_member_bookings(C,M,reason,t)`로 만들었고, V8의 12·38은 실행 통로 안에서 대상 회원 01 → 센터 05를 잡고 주체를 다시 확인한 뒤 `core.disconnect`로 09 사본·08 disconnected 전환 다음에 reason=disconnect로 부른다. 38의 요약은 그 해제가 만든 09 사본 id를 사건 UUID로 쓴다. 24 발송 중단(`private.skip_disconnected_push`)은 24를 만드는 단계에서 이 해제 분기에 잇고, 탈퇴 34는 V4·V6의 `request_withdrawal`이 08 withdrawn 전환과 `private.close_withdrawn_bookings`를 직접 부른다([대응표](../../backend/docs/flyway-migration-map.md) V8 절).
- 서비스 전체 탈퇴(34) 전에는 같은 세션에서 비밀번호를 다시 확인한다(32.password_verified_at). 탈퇴 호출에는 재확인과 별개의 R을 쓴다. [정지한 센터가 있는 회원의 탈퇴(Q-72)](../admin-web/backend-requests.md#draft-followup)는 센터 연결 해제(12)와 별개로 34도 허용하고 아래 정리를 한 거래로 처리한다(V25). 마감 전 확정만 취소·복구하고 빈자리 승격은 운영 중인 C에서만 처리한다.
- 회원 request_withdrawal() → OK는 한 거래다(동시성 단순화 결정 5). 진입점이 세션과 32의 최근 비밀번호 확인(5분 이내)을 검사하고 26에 근거 시각을 보관한 뒤 같은 거래에서 아래 정리를 실행한다(회원 기준선 단계 V3는 `private.request_withdrawal`, 소유 `gym_withdrawal`(가칭)로 01·25·31 삭제까지 구현했다. 26 보관과 06·08·04 정리는 그 표를 만드는 단계에서 같은 거래에 더한다. 업무 기준선 1부 V4에서 06·08·09 정리를 같은 거래에 더했다. 회원 계정에는 04가 없어(grant_admin이 막음) 04 정리는 없고, 26 근거 시각 보관은 실행 통로로 옮길지 정하지 않아 아직 없다. 01이 없는 계정은 SIGNUP_INCOMPLETE). 근거 부족은 REAUTH_REQUIRED로 정리를 실행하지 않는다. 전환 전의 Edge 실행, pg_cron 이어받기, 서명 복구(withdraw-recovery, Vault 키)는 없어졌다. 응답이 끊겨 같은 요청을 다시 보내면 세션이 이미 없으므로 SESSION_INVALID로 거절되고, 앱은 [07 3절](07-api-specification.md#auth)의 확인 절차로 완료를 판정한다.
- U와 N을 잠그고 06·08·04 관련 모든 C를 정렬해 잠근다. active만 withdrawal 사본을 추가하고 같은 마감 규칙으로 정리한다. 이미 끊긴 M에는 새 사본을 만들지 않는다. 모두 08.withdrawn, withdrawn_at 기록, member_id·sort_order NULL로 바꾸고 기존 해제 시각은 유지한다. 06.pending은 erase_join을 적용하고 다른 신청은 01 삭제 시 member_id만 SET NULL이다. V6에서 같은 거래의 예약·대기 정리를 더했다. 08을 withdrawn으로 바꾼 직후 그때까지 active였던 M마다 `private.close_withdrawn_bookings`(소유 `gym_command_exec`, EXECUTE `gym_withdrawal`만)가 C의 system 문맥 행을 두고 `core.close_member_bookings(…, withdrawal)`를 부른 뒤 그 행을 지운다. 01 잠금은 4의 규약대로 FOR NO KEY UPDATE다.
- N 및 관련 A의 25를 지우고 필요한 04 회수·계정 FK 해제, 01 삭제와 21~24 연쇄 삭제, 31 삭제와 32·33 연쇄 삭제를 함께 커밋한다. 03·보존 07의 subject_id는 사본이다. 이 커밋부터 다른 폰을 포함한 U의 모든 세션이 사라지고 같은 번호의 새 가입이 가능하다.

<a id="booking"></a>

## 6. 수업과 예약 (CLS·BKG·MY)

아래 변경은 모두 2절 한 거래 실행 대상이다. 각 호출은 해당 C 잠금 아래 재판정한다. 13의 네 시각은 opens_at, booking_closes_at, cancel_closes_at, remind_at이다.

### 관리자 회차 관리

| 입력 → 결과 | 읽기와 변경·경계 예 |
|---|---|
| update_center_settings(설정) → C | 11의 다섯 수치를 바꾼다. O2와 같은 범위를 적용한다. 다섯 값이 모두 같으면 INVALID_INPUT, 새 설정은 기존 회차에 전파하지 않는다. 센터 잠금으로 create_class와 순서를 정한다. V34 구현. |
| create_class_template(9값), update_class_template(F,9값) → F (V34) | `core.save_class_template`가 40을 만들거나 아홉 값 전부를 바꾼다. 글자 상한 → 센터 잠금·자격·정지 → 템플릿 → 12 소속 순서로 본다. 이 센터에서 지운 템플릿은 STATE_CHANGED, 타 센터·없는 템플릿과 종류는 ACCESS_DENIED다. |
| delete_class_template(F) → F (V34) | 40의 행을 지운다. 13은 그대로다. 대상 판정은 위와 같다. |
| 관리자 get_center_settings(C), list_class_templates(C) (V34) | 11의 다섯 값과 40의 목록을 준다. 정지한 센터에서도 된다. 11이 없으면 빈 값이 아니라 서버 오류다. |
| create_class_type(name) → K | 12에 C와 공백 아닌 이름을 새로 넣는다. 동명이라도 id가 다르면 별개다. |
| create_class(K,title,description,instructor_name,starts_at,ends_at,capacity,is_visible,wait_capacity?) → L | 12 소속 확인 → 11의 네 분 값을 시작에서 각각 빼고 대기 정원은 입력 또는 기본값을 쓰며 13을 생성한다. 10080분은 정확히 168시간이다. 타 센터 K는 ACCESS_DENIED다. |
| update_class(L,patch:jsonb) → L | 생성 인자 중 정원 두 개를 뺀 필드와 네 시각만 같은 타입으로 부분 허용한다. 시작 이동은 네 시각도 같은 간격으로 옮긴다. 이동과 충돌하는 명시 시각은 별도 수정으로 분리한다. 17 유효 건이 있으면 시간·종류·네 시각·미노출 전환은 STATE_CHANGED다. 제목·설명·강사는 변경 가능하다. |
| change_capacity(L,capacity,wait_capacity) → L | 13·17을 대조해 감소하는 쪽만 현재 유효 인원 이상인지 검사한다. 5명 대기를 4석으로 줄이면 STATE_CHANGED다. 정원 증가 후 빈자리는 [센터 상태](#app-admin)에 따라 승격을 판정한다. |
| cancel_class(L) → L | cancelled_at이 없고 t < ends_at일 때 먼저 cancelled_at을 기록한다. 유효 대기 종료·확정 전원 취소와 복구 후 class_cancelled만 대상별 한 건 보낸다. 이미 시작했어도 종료 전은 허용하고 종료 정각부터 STATE_CHANGED다. |

회차 저장 시 capacity > 0, wait_capacity ≥ 0, opens_at < booking_closes_at ≤ starts_at < ends_at, cancel_closes_at ≤ starts_at, remind_at ≤ starts_at − 1분을 확인한다. 두 마감의 선후는 자유다. 취소 이력만 있으면 유효 예약에 의한 수정 제한은 없다. 오픈·알림의 선행 일수에 30일 상한을 두지 않는다. 예약별 시작 전 알림의 생성 기록은 8절에 따른다.

**V31 구현** · [V31](../../backend/src/main/resources/db/migration/V31__class_changes.sql)의 `core.update_class`·`core.change_capacity`·`core.cancel_class`는 `core.prepare_admin`으로 센터 잠금, 자격 재확인, 지난 대기 정리를 마친 뒤 `core.open_class`에서 같은 C의 미종료·미폐강 L을 확인한다. 잠금 순서는 [기존 명령](#order)과 같고 수강권 행은 센터 잠금 안에서 잠근다. 42의 시작 이동과 네 시각을 함께 보낸 입력은 INVALID_INPUT이다. 44는 앱 관리자의 두 인원을 잠금 뒤 현재 값과 대조한다. 예약 18과 원장 19의 처리자는 system이고 실제 처리자는 `private.center_actions` 한 건에만 남는다. 글자 수는 `core.check_length`가 기존 결과를 찾은 뒤에 검사하므로 재전송과 X8에는 영향이 없다. 자세한 입력은 [07](07-api-specification.md#class-change)에 있다.

**V32 보완** · [V32](../../backend/src/main/resources/db/migration/V32__admin_create_hold.sql)부터 41은 공백뿐인 제목과 정수가 아닌 정원을, 42는 UTC로 서기 1년보다 앞서는 시각을 INVALID_INPUT으로 거절한다. 제목은 글자 수처럼 `core.create_class`가 검사한다. 정원과 시각은 `private.command_arguments`가 V31과 같은 값으로 정규화한 뒤 `invalid` 표시만 붙이고 `run_command`가 기존 결과를 찾지 못했을 때 거절한다. 표시는 입력 해시에 넣지 않는다. 그래서 전에 끝난 요청의 재전송과 X8은 원래 결과를 준다.

### 공통 자격과 변경 함수

core.check_booking(M,L,P,mode:s,exclude_booking_id:uuid?) → 가능 여부와 사유는 08·12~17을 읽는다. mode는 member, wait, admin, automatic 중 내부 호출부가 정한다. 화면 미리보기와 실제 검사에 같은 판정식을 쓴다. 아래 항목은 검사 묶음이다. 실제 신규 처리에서는 소유·권한을 먼저 확인하고 공통 자격(1·3)을 통과한 뒤 경로별 조건(2)을 검사한다.

1. active와 C·M, 노출·미폐강을 확인한다. 17에서 같은 M·L의 유효 중복은 STATE_CHANGED다. 기존 대기를 바꾸는 경우에만 해당 B를 제외한다. 같은 M의 다른 confirmed 또는 마감 전 waiting 중 기존 시작 < 새 종료이고 새 시작 < 기존 종료면 TIME_CONFLICT다. 맞닿는 수업·타 센터는 허용한다.
2. 회원 신규는 t < opens_at이면 NOT_OPEN, t ≥ booking_closes_at이면 BOOKING_CLOSED다. 확정 인원 ≥ capacity일 때 일반 예약은 CLASS_FULL이다. 대기는 만석 미만이면 STATE_CHANGED, t ≥ cancel_closes_at 또는 대기 정원 소진이면 WAITLIST_CLOSED다. 관리자 대리는 오픈·마감·정원만 면제한다. 자동은 아래 승격 시간·좌석 규칙을 쓴다.
3. 14 소유자와 C 불일치는 ACCESS_DENIED다. revoked_at 존재는 PASS_REVOKED, 15에 K 없음은 PASS_TYPE_MISMATCH, 수업일이 starts_on~ends_on 밖이면 PASS_OUT_OF_PERIOD(현재도 만료되어 신규 사용 불가면 PASS_EXPIRED), 16의 미취소 적용 구간에 들면 PASS_ON_HOLD, count의 remaining_uses ≤ 0이면 PASS_EXHAUSTED다. 오늘이 시작일 전이면 수업일이 맞아도 PASS_OUT_OF_PERIOD다. 22·24·50과 자동 승격에 공통이다. 기존 대기는 승격 검사 때 시작 전이면 expired/ineligible로 닫고 이미 확정된 예약은 유지한다. 지난 수업 대리는 현재 만료라도 당시 기간·과거 홀딩을 적용한다. 회수는 예외가 없다.

| 주체·입력 → 결과 | 17 전이와 효과·실패 예 |
|---|---|
| 등록 book_class(L,P) → B | 신규 confirmed, confirmed_via=member와 confirmed_at=t 기록 → 차감 → booked. 마지막 자리를 잃으면 CLASS_FULL이며 대기를 만들지 않는다. |
| 등록 join_waitlist(L,P) → B | 신규 waiting, waited_at=t, wait_no=해당 L의 종료 이력 포함 최대+1(첫 번호 1). 차감·알림 없음. 빈자리가 생겨도 자동으로 신규 예약으로 바꾸지 않는다. |
| 등록 cancel_wait(B) → B | 본인 유효 waiting만 cancelled/member_cancel로 바꾼다. 차감·복구·알림 없음. 이미 승격됐다면 STATE_CHANGED로 확정 상태를 재조회한다. |
| 등록 cancel_booking(B) → B | 본인 confirmed, t < cancel_closes_at, cancels_left가 NULL 또는 양수여야 한다. 아니면 각각 STATE_CHANGED, CANCEL_CLOSED, CANCEL_LIMIT_EXCEEDED다. cancelled/member_cancel로 바꾸고 7절 복구·한도 사용 → booking_cancelled → [센터 상태](#app-admin)에 따라 승격한다. |
| 관리자 admin_book(M,L,P) → B | 현행 HTTP에서는 최고 관리자가 get_class_roster(C,L)의 B·M과 get_center_member(C,M)의 B·L을 대조해 후자에서 P를 골라 admin_book(C,M,L,P,R)을 호출한다. 유효 대기가 있으면 B와 대기 쌍을 보존하고 선택 P로 교체 가능하다. 없으면 새 B다. confirmed/admin, confirmed_at=t·차감·booked를 기록한다. 12/12에서 13/12 가능, 겹침은 거절한다. |
| 관리자 admin_cancel_booking(B,note?,cancelReview,warningConfirmed) → B | 예약 관리자만 confirmed를 cancelled/admin_cancel로 바꾼다. 잠금 뒤 C·B·M·L·P와 경고 여부를 cancel_comparison으로 계산하고 경고 확인값까지 재검사한다. 한국 날짜 기준 만료 또는 회수 시 경고한다. V20 센터 직원은 종료 뒤, [전환 후 앱 관리자](#app-admin)는 항상 공백 아닌 사유가 필요하다. 한도 차감 없이 복구·알림·가능한 승격을 한다. 두 키가 없는 종전 최고 관리자 입력도 허용한다([51과 X8](07-api-specification.md#staff-business)) |
| 관리자 admin_cancel_wait(B) → B | 유효 waiting만 cancelled/admin_cancel과 wait_ended다. 확정 뒤 요청이면 STATE_CHANGED다. |
| 관리자 set_attendance(B,attendance) → B | t ≥ starts_at인 confirmed에 present/absent와 checked_at·checked_by=A를 쓴다. 정정도 이전값을 남기며 차감과 알림은 없다. 시작 전·취소·폐강·같은 값은 STATE_CHANGED다. [V29](../../backend/src/main/resources/db/migration/V29__attendance_dashboard.sql)에서 구현했다. `prepare_admin`(센터 잠금 → 자격 → 정지 → 지난 대기 정리) 뒤 상태를 보고, 앱 관리자면 읽은 출석 값을 대조한 다음 정정일 때만 사유를 요구한다. 처리자는 직원 A 또는 앱 관리자 사건이고 앱 관리자의 정정에만 사유와 전후 `attendance`를 이력에 남긴다. |

**사건 기록**. core.record_booking_event(B,event_kind,이전:17행?,이후:17행,note?) → 18.id는 8절의 reminder_created_at 표식만 갱신하는 경우를 제외하고 17을 바꿀 때마다 C,M,B와 event_no=해당 B 최대+1을 기록한다. create는 이전 상태와 권 없이 waiting 또는 confirmed로, promote는 waiting에서 confirmed로 가며 둘만 new_pass_id를 쓴다. 생성 외에는 from_status·old_pass_id를 채운다. 관리자 promote만 권 교체가 된다. cancel은 waiting/confirmed → cancelled, expire는 waiting → expired다. 두 종료에만 closed_at·close_reason을 17에 쓰고 18.reason_code로 복사한다. attendance만 confirmed 유지와 old_attendance·new_attendance를 기록한다. to_status와 실제 전후를 대조한다. actor_kind는 직접 처리자, 자동 처리는 system이며 admin이면 A, app_admin이면 처리 사건을 참조한다. 종료 후에도 원래 대기·확정·출석 열은 보존하고 집계에서 뺀다. 새 신청은 새 B다.

### 일괄 정리와 승격

core.close_bookings(booking_ids:uuid[],reason:s,suppress_member_id:uuid?) → 취소·종료·복구·승격 건수는 **한 원인 거래** 안에서 실행한다. 17의 현재 상태·정리 조건을 다시 확인한다. 단건 취소도 같은 계산을 공유한다. V6은 연결 종료 분기만 `core.close_member_bookings(C,M,reason,t)`로 만들었다. suppress_member_id를 따로 받지 않고 08을 먼저 비활성으로 바꾼 뒤 부르므로 core.notify가 본인 건을 만들지 않는다(같은 효과). 결과는 취소·종료한 B, 복구 수, 마감 뒤 남긴 확정(kept)이다.

1. 2절 사전 정리부터 suppress_member_id와 같은 N의 연결 종료 관련 개별 21·24를 생략한다. 마감된 대기를 먼저 expired/deadline으로 정리한다. 폐강은 회차를 닫고, 연결 종료는 대상 M을 비활성화하고, 권 변경은 최종 자격을 먼저 정한다. 대상 전체를 정한 뒤 대상 waiting을 모두 종료한다. 회원·관리자 직접 취소만 cancelled, 자동 종료는 expired다. reason은 member_cancel, admin_cancel, class_cancel, disconnect, withdrawal, revoke, shorten, hold_cancel, deadline, ineligible 중 실제 원인이다.
2. 대상 confirmed를 모두 cancelled로 바꾸고 원래 P에 복구한다. 변경마다 18과 필요한 19·21·24를 같은 거래로 쓴다. 폐강은 중복 개별 알림을 대체하고 연결 종료 당사자는 건별 알림·발송을 생략한다. 대기를 먼저 빼야 취소 대상이 다시 승격되지 않는다.
3. 자리가 난 서로 다른 회차를 **(starts_at,id) 오름차순**으로 한 번씩 호출한다. 별개 요청은 먼저 센터 잠금을 얻은 순서다. 대기 신청 시각으로 여러 회차를 섞지 않는다. 예를 들어 잔여 1회로 19시부터 대기했어도 동시에 두 자리가 나면 18시부터 검사한다.
4. core.promote_waitlist(L) → 승격·탈락 B[]는 원인 X.t를 상속한다. [정지 중](#app-admin)이거나 폐강, t ≥ cancel_closes_at, 확정 ≥ 정원이면 즉시 끝낸다. 예약 마감 후라도 취소 마감 전이면 가능하다. wait_no가 작은 유효 대기부터 자기 B를 제외하고 현재 등록·선택 권·충돌을 재검사한다. 업무 자격 탈락은 expired/ineligible과 wait_ended 후 다음 사람으로 간다. 검사 자체 실패는 전체 롤백이다.
5. 적격은 같은 B의 confirmed_via=automatic, confirmed_at=승격 원인 작업의 t·status 변경, 차감·사건·promoted를 확정한다. 매번 인원·잔여를 다시 읽고 자리가 차면 뒤 대기를 유지한다. 13/12 → 12/12에서는 0명, 11/12에서는 최대 1명이다. 18시 앞 순번이 자리를 채우면 뒤 회원의 18시 대기는 그대로이고 19시에서 마지막 1회를 쓸 수 있다.

<a id="pass"></a>

## 7. 수강권과 홀딩 (PASS)

모든 변경은 C별 실행 통로를 거친다. 14의 starts_on·15 허용 종류·취소 및 홀딩 한도는 발급 뒤 바꾸지 않는다. 변경하려면 회수 후 새 권을 발급한다. 회수권은 회원 사용·홀딩 변경·대리 예약을 차단한다. 과거 취소 복구나 이력 정정으로 revoked_at을 비우지 않는다. 6절을 포함해 횟수 차감과 복구는 count에만 적용한다.

| 주체·입력 → 결과 | 선행 검사와 처리 순서·예 |
|---|---|
| 관리자 issue_pass(M,name,kind,starts_on,ends_on,total_uses?,cancel_limit?,hold_days_limit,hold_count_limit,class_type_ids:uuid[]) → P | 소속 등록 M, 시작 ≤ 종료, 같은 C의 12 한 종류 이상, 한도 ≥ 0을 검사한다. count는 전체 필수, unlimited는 전체 NULL이다. 14에 issued_by=A, 각 잔여=한도, 제한 단위·횟수 NULL을 쓰고 15와 issue·소진 판정·pass_issued를 함께 만든다. 전체 0은 가능, 음수는 INVALID_INPUT이다. |
| 관리자 adjust_uses(P,delta:i,note) → P | count·0 아닌 증감·공백 아닌 사유, 결과 잔여 ≥ 0을 확인한다. 전체와 잔여를 똑같이 조정하고 adjust와 소진 판정·pass_changed를 쓴다. 잔여 1에서 -2는 거절하고 기존 대기와 확정은 유지한다. 회수된 권은 PASS_REVOKED다(사용자 결정 2026-12-21, V10). |
| 관리자 change_pass_end(P,ends_on) → P | 시작일 이상, 단축이면 D 이상을 요구한다. 연장은 홀딩 유지, 단축은 아래 자동 정리 후 입력일로 확정한다. change_end와 pass_changed를 쓴다. 오늘보다 앞선 단축은 INVALID_INPUT이다. 회수된 권은 PASS_REVOKED다(사용자 결정 2026-12-21, V10). 현재 종료일과 같은 날짜는 홀딩·예약을 정리하지 않고 change_end(전후 같음)만 남기며 효과가 없으므로 pass_changed를 보내지 않는다(사용자 결정 A(2026-12-21), V10). |
| 관리자 revoke_pass(P) → P | 미회수 조건으로 revoked_at을 쓰고 홀딩과 모든 예정 건 정리 → revoke·pass_changed다. 이미 회수했다면 새 요청은 STATE_CHANGED다. |
| 등록 create_hold(P,starts_on,requested_end) → H | 아래 검사 후 16(C,P,시작,신청 종료,effective_end=신청 종료) 생성 → hold 반영. 5일이면 5일 연장한다. |
| 등록 cancel_hold(H) → H | 시작 전만 cancelled_at·ended_by=member와 hold_cancel을 쓴다. 시작 정각부터 STATE_CHANGED다. |
| 등록 end_hold(H) → H | 진행 중만 ended_early_at·ended_by=member, effective_end=D와 hold_end를 쓴다. 오늘까지 제한하고 내일부터 이용한다. 같은 날 다시 종료하면 STATE_CHANGED다. |
| 관리자 admin_create_hold(P,starts_on,requested_end) → H (V32) | 같은 C의 P인지, 그 회원이 active인지(아니면 STATE_CHANGED), 미회수인지 본 뒤 create_hold와 같은 `core.place_hold`로 판정하고 저장한다. 원장 hold의 처리자만 관리자다. pass_changed를 한 건 보낸다. |
| 관리자 admin_cancel_hold(H) → H | 예정·진행 모두 cancelled_at·ended_by=admin·A와 hold_cancel을 쓴다. 전액 복구 후 범위 밖 예정 건을 자동 정리하고 pass_changed를 보낸다. 이미 끝난 건(회수·단축 자동 정리로 조기 종료된 건 포함)과 회수된 권의 건은 STATE_CHANGED다(사용자 결정 2026-12-21, V10). |

### 홀딩·기간 계산

1. 회원 세 함수는 변경 직전 08.active·14 소유와 revoked_at IS NULL을 다시 본다. 타인·해제는 ACCESS_DENIED, 회수는 PASS_REVOKED로 14·16·19 모두 불변이다. 센터의 대신 신청은 다른 센터·없는 P가 ACCESS_DENIED, 연결이 끝난 회원이 STATE_CHANGED, 회수가 PASS_REVOKED이고 나머지는 회원 신청과 같다. 신청은 max(D,시작일) ≤ 신청 시작 ≤ 신청 종료 ≤ 연장 전 종료일이다. 사유는 받지 않는다. h=종료−시작+1일과 횟수 1이 부족하면 HOLD_LIMIT_EXCEEDED다.
2. 미취소 16 중 effective_end ≥ D인 예정·진행 건, 또는 신청 구간에 이 P의 13·17 유효 확정·대기(오늘 이미 시작한 것도 포함)가 있으면 HOLD_CONFLICT다. 과거 대리 예약도 cancelled_at IS NULL인 starts_on~effective_end를 적용한다. 조기 종료일을 이용 가능일로 앞당기지 않는다.
3. 취소·조기 종료·자동 정리는 cancelled_at과 ended_early_at 모두 NULL인 건만 한 번 처리한다. 취소는 h와 1회, 조기 종료는 requested_end−D일과 0회를 돌린다. 현재 ends_on에서 돌린 일수만 뺀다. 회원 변경으로 새 종료일 밖에 확정·대기가 남으면 HOLD_CONFLICT로 전부 거절한다. 관리자 취소는 그 건을 hold_cancel 원인으로 정리한다.
4. 회수·단축에서는 system이 예정 홀딩은 전액 취소하고 진행 중은 D까지로 조기 종료한다. 이때 홀딩 원장의 전후 종료일은 동일하다. 단축은 change_end에서만 입력일로 바꾸고 새 범위 밖, 회수는 전체 예정(starts_at > t) 확정·대기를 6절로 넘긴다. 시작한 예약은 유지한다. 한 거래의 여러 변동은 대표 변경 알림에 요약한다.
5. 예를 들어 12월 31일 종료에 홀딩 5일과 별도 연장 7일이면 1월 12일이다. 3일째 조기 종료 시 2일만 빼서 1월 10일, 전체 취소면 1월 7일이다. 관리자가 1월 8일로 단축하면 그 날짜가 최종값이다.

### 원장과 소진일

core.apply_ledger(P,kind,B?,H?,reason_code,note?,변경 전후:14행 쌍) → 19.id는 적용 열의 실제 차이와 아래 델타가 일치할 때만 14와 19를 함께 확정한다. 발급 전 수치는 0으로 본다. 순서는 total_delta, uses_delta, cancels_delta, hold_days_delta, holds_delta다. 미적용 값은 0이다. entry_no는 P별 최대+1, actor_kind와 처리자 참조는 18과 같은 규칙이다. reason_code는 kind, 종료 원인 또는 promote다. 기존 원장은 수정하지 않는다.

| kind와 원인 | 델타와 제한 |
|---|---|
| issue | 전체·잔여·취소·홀딩 일수·횟수 초기값(NULL은 델타 0), new_end만 채운다. P당 한 번이다. |
| debit(B) | (0,-1,0,0,0). count 확정 때 remaining_uses > 0 조건으로 한 행만 바뀌어야 한다. |
| refund(B) | (0,+1,-q,0,0). count에서 같은 P·B의 debit이 있고 복구가 없어야 한다. q는 한도가 있는 회원 직접 확정 취소만 1이다. |
| cancel_use(B) | (0,0,-1,0,0). unlimited에서 q=1일 때만 쓴다. q=1이면 cancels_left > 0을 조건부 갱신한다. |
| adjust | (delta,delta,0,0,0)과 A·note 필수다. |
| hold(H), hold_cancel(H), hold_end(H) | 앞 세 값은 0, 뒤는 각각 (-h,-1), (+h,+1), (+미사용,0)이다. old_end·new_end를 채운다. |
| change_end, revoke | 모두 0이다. change_end만 old_end·new_end를 채운다. |

그 밖의 원인 ID와 종료일 열은 NULL이다. 대기·출석·결석은 원장이 없다. B별 debit·refund·cancel_use는 종류별 최대 한 번이고 정정은 별도 조정이다. 복구는 만료·회수여도 원래 P에 한다. 발급부터 다섯 델타 합 중 14에 적용되는 열만 해당 현재 값과 대조한다. unlimited의 전체·잔여, cancel_limit이 NULL인 권의 취소 잔여는 NULL 그대로 두며 해당 델타는 매번 0이다. 기간제는 debit·refund를 생략하고 한도가 있는 회원 직접 확정 취소에만 cancel_use를 쓴다. 적용 열 불일치·미적용 델타 오류·횟수 복구 근거 누락은 저장을 중단한다.

core.refresh_exhaustion(P) → exhausted_on:d?는 발급·확정·취소·조정 직후 실행한다. 조회 시 private.pass_exhausted_on도 마지막 예약 시작을 반영한다. count이고 잔여 0이며 미래 confirmed가 없을 때, 마지막 유효 예약 시작일과 잔여가 0이 된 날 중 늦은 날을 기록한다. 19를 entry_no 순으로 누적해 마지막 양수→0 변동(최초 0회면 issue)의 기록일을 찾는다. 예약이 없으면 그 날짜만 쓴다. 조회일로 바꾸지 않는다. 그 외에는 NULL로 지운다. 잔여가 0인 상태에서 복구할 때는 14의 CHECK를 위해 같은 행 갱신에서 소진일도 비운다.

카드 상태는 홀딩 중 → 시작 전 → 소진 → 사용 중 순이다. 시작 전부터 종료일 당일까지는 0회여도 소진 후 경과일과 관계없이 보인다. 종료일 다음 날부터 잔여와 무관하게 숨긴다. 잔여 0이어도 미래 확정이 있으면 소진이 아니다. 취소로 양수가 되면 다시 계산하며 이력은 지우지 않는다. 카드 숨김은 17의 홀딩 관리 목록과 14의 대기 권 정보에 적용하지 않는다.

<a id="notify"></a>

## 8. 공지와 알림 (ANN·NTF·SET)

### 화면과 기기

| 주체·입력 → 결과 | 처리·예 |
|---|---|
| 관리자 publish_announcement(title,body,is_pinned) → G | 센터 실행 통로로 20(C,A,제목,본문,고정,published_at) 생성 → 08.active별 announcement 생성이다. 공백 제목·본문은 INVALID_INPUT, 알림 생성 실패는 게시도 롤백한다. V33 구현. 상한은 `core.publish_announcement`가 새로 저장할 때만 검사하고, 알림은 `core.notify_announcement`가 한 문장으로 모두 만든다. |
| 관리자 update_announcement(G,title,body,is_pinned) → G, delete_announcement(G) → G (V38) | 글자 상한 → 센터 잠금·자격·정지 → 공지 순서로 본다. 이 센터에서 지운 G는 STATE_CHANGED, 다른 센터의 G와 없는 G는 똑같이 ACCESS_DENIED다. 수정은 세 값을 통째로 바꾸고 나중 저장이 남으며 같은 값도 성공한다. published_at은 그대로다. 삭제는 제목과 본문을 NULL로 비우고 deleted_at을 적는다. 21과 24는 만들지도 고치지도 잠그지도 않는다. |
| 회원 list_announcements(C), get_announcement(C,G), 관리자 list_center_announcements(C), get_center_announcement(C,G) (V33) | 20을 is_pinned 내림차순, published_at 내림차순, id 순으로 읽어 G·제목·고정·게시일을 반환한다. 상세는 본문을 더한다. 타 센터 G는 ACCESS_DENIED다. 회원은 등록을 먼저, 센터 정지를 그다음에 보고 정지면 G와 무관하게 STATE_CHANGED다. V38부터 지운 G는 목록에서 빠지고, 상세는 위 확인을 모두 지난 뒤 ANNOUNCEMENT_DELETED(GA025)다. |
| 회원 list_notifications(C?) | 21 본인의 표시 범위에서 created_at 최신순으로 F·C·종류·제목·본문·시각·read_at·이동 정보를 반환한다. C가 없으면 전역 예외만, 지정 시 현재 active일 때만 그 일반 내역을 더한다. 미등록은 ACCESS_DENIED다. V15의 함수와 RLS가 같은 t에서 세션·본인·30일 미만·등록 조건을 확인한다. 읽음 처리는 하지 않는다. 관리자는 접근할 수 없다. |
| 회원 mark_read(C?,F) → F, mark_all_read(C?) → OK (V33) | 동일 범위의 read_at IS NULL만 현재 시각으로 바꾼다. 이미 읽은 시각은 유지한다. 단건 범위 밖은 ACCESS_DENIED다. 모두 읽음은 다른 센터 일반 건을 보존하고, 잠금을 기다리기 전에 보이던 미읽음만 골라 처리하는 동안 확정된 알림은 그대로 둔다. 본인 01을 잠그고 25에 결과를 남긴다. 센터는 잠그지 않는다. |
| 회원 set_push_preferences(push_enabled?,items:jsonb?) → OK | 적어도 한 변경이 필요하다. 01 전체 값과 22의 (N,kind)별 enabled를 삽입·갱신한다. items는 12종 중 서로 다른 kind:s와 enabled:b의 배열이다. 모르는 종류는 전체 거절한다. 전체 OFF여도 21은 생성한다. |
| 회원 register_device(token,platform,reset:b) → V | 공백 토큰은 거절하고 01이 없으면 SIGNUP_INCOMPLETE다(회원 기준선 단계 V3 구현, 제출 토큰 잠금은 advisory 72007). 요청 키와 본인 01 잠금 후 종료 여부와 25를 재검사한다. 신규 요청만 제출 토큰 단위 거래 잠금(행 부재 포함)을 잡고, 같은 N·S 또는 제출 토큰에 해당하는 23을 id순으로 잠근 뒤 새 문장으로 두 조건과 세션을 재검사한다. 같은 N·S·토큰에 reset=false일 때만 V를 유지하고 platform과 이전과 구별되는 registered_at만 갱신한다. 그 외에는 두 조건의 합집합(0~2행)과 종속 24 전부를 삭제하고 새 V 한 건과 25를 함께 커밋한다. 첫 등록도 이 경로다. 인계는 이전 S 종료를 대신하지 않는다. 같은 R·해시 재시도와 X8은 원 S에 과거 결과만 반환하며 교체를 재실행하지 않는다. 25에 원 S 사본을 저장하고 생성 30일 경과와 원 S 소멸이 모두 충족될 때까지 보존한다. |
| 회원 remove_device(V?) → OK | 로그아웃 한 거래 안에서 호출한다(E1 진입 함수 `private.auth_logout`만 부름, 회원 기준선 단계 V3 구현). 01 잠금 후 자기 N·현재 S의 23을 모두 확인한다. 01이 없는 세션은 기기 처리 없이 넘어간다. V 생략은 미등록일 때만 허용하고 등록이 있으면 STATE_CHANGED다. 지정한 V가 이미 없거나 인계됐다면 그 행은 건드리지 않는다. 해당 N·S의 기기와 종속 24 삭제, 32의 S 삭제를 함께 커밋한다. 실패하면 모두 롤백하고 세션은 유지된다. |

표시 범위는 생성 후 30일 미만이며 선택한 active C의 일반 알림과 모든 C의 registration·disconnected다. 해제 중 일반 건은 숨기고 재승인하면 아직 유효한 기존 건만 복원한다. 해제 중 발생한 사건과 그때 기준 시각이 지난 수업 알림은 소급 생성하지 않는다. 읽을 때 이동 권한을 다시 확인한다. 예약 관련은 당시 class_date, 권은 수강권 탭, 공지는 G 상세, 승인은 해당 홈으로 이동한다. 거절·해제·접근 불가면 센터를 바꾸지 않는다.

기기 등록은 로그인·앱 시작·복귀·세션 변경 때 갱신한다. 단, 번호 변경과 탈퇴 재로그인 중에는 아래 전환 절차가 끝날 때까지 복귀·자동 등록도 보류한다. 최종 유효 S에만 등록하며 탈퇴가 확정되면 등록하지 않는다. OS 권한 거절은 앱 기능을 막지 않는다. 계정 설정은 여러 폰이 공유하며 푸시만 제어한다.

### 로그아웃

1. 오프라인에서는 시작하지 않는다. 회원은 미등록 기기도 로그아웃(E1~E4 대체 엔드포인트)을 호출한다. 3절의 가입 전·관리자 전용 임시 인증에는 회원 기기가 없으므로 세션 삭제만 한다.
2. 서버는 한 거래에서 remove_device와 32의 S 삭제를 처리한다. 33의 갱신 토큰은 연쇄로 사라진다. 커밋 직후부터 이 S의 접근 토큰은 매 요청 세션 검사에서 거절되고 갱신도 불가하다(결정 D9). 전환 전의 25 종료 기록(result_ref=S), 외부 Auth 로그아웃, 세션 미러 부재 확인, 서명 확인증은 필요 없다.
3. 응답이 유실되면 같은 로그아웃을 다시 보낸다. 세션이 이미 없으면 SESSION_INVALID이고, 이 응답은 로그아웃 완료로 본다(인증 단계에서 확정). 그 뒤에만 그 S의 로컬 인증·캐시를 지운다. 다른 폰과 새 로그인은 유지한다.

**재확인 중 세션**. 비밀번호 재확인과 번호 변경 인증은 같은 세션의 시각 기록으로 한다(사용자 결정 2026-12-20, [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)). 그래서 세션 S가 바뀌지 않고, 전환 전의 S1 → S2 → S3 종료 순서, 단계별 R 보존, 전환 미확정 복구 절차는 없어졌다. 회원 앱 문서의 해당 흐름은 이번 개정 범위 밖이므로 [인용 대응표](spring-doc-revision-citations.md)로 추적한다.

### 업무 거래 안의 생성

core.notify(N,kind,source_id:uuid,registration_result?,class_id?,pass_id?,announcement_id?) → F?는 C 잠금 안에서 원인 행과 실제 수신자를 다시 대조한다. 서버가 원인으로 만든 event_key와 N이 같으면 기존 F만 돌려주고 발송을 새로 만들지 않는다. 21에는 N,C,kind,event_key,title,body와 아래 묶음만 쓴다. 그 외 선택 열은 NULL이다. 일반 건은 08.active와 현재 N, 예약·권의 M까지 맞아야 한다. class_reminder는 현재 08.approved_at ≤ 13.remind_at도 필요하다. 비활성은 생성 0건이다. 등록 결과와 관리자 해제만 예외다.

class_reminder는 9절의 remind_classes만 생성한다. C 잠금 후 새 문장에서 B의 17과 수신 조건을 다시 읽는다. reminder_created_at이 있으면 21이 남아 있을 때만 기존 F를 반환하며 삭제됐으면 NULL이다. 둘 다 신규 생성 수는 0이다. 표식이 NULL이면 삽입 직전 실제 시각도 13.starts_at 미만인지 확인한다. 정각 이후는 표식·21·24 신규 0건이다. 적격이면 예약별로 21을 삽입하고 실제 저장된 created_at을 반환받는다. created_at ≥ push_before이면 해당 B의 신규 21·표식·24만 원자적으로 롤백하고 NULL(신규 0건)로 다음 예약을 계속한다. 기존 행과 다른 예약은 유지한다. 미만이면 그 created_at으로 같은 B의 reminder_created_at을 NULL 조건으로 한 번만 갱신한다. 기존 F와 NULL 표식의 불일치, 삽입 충돌, 갱신 수가 1이 아닌 경우는 불변식 오류로 중단한다. 적격 기기의 24 추가까지 같은 실행 거래에서 확정한다. 그 밖의 실패는 표식·21·24 모두 롤백하고 다음 주기에 다시 실행한다. 동시 실행의 후행 작업은 커밋된 표식을 보고 건너뛴다. 표식만으로 18·19를 만들지 않는다. 푸시 OFF·기기 0대도 21 생성 시 표식을 남기고, 발송 실패는 기존 24의 재시도 규칙을 따른다.

| kind | 원인 키 재료와 본문·참조 |
|---|---|
| registration | 승인·거절의 독립 사건 UUID와 registration_result. 신청 ID·동의·프로필을 담지 않는다. |
| disconnected | 관리자 해제 사건 UUID. 복구한 예약과 마감 뒤 남은 예약을 나눠 적는다. |
| booked, promoted | 각각 직접·대리 확정과 자동 승격의 B. 아래 수업 종류들과 함께 L·당시 class_date를 쓴다. |
| booking_cancelled, wait_ended | B. 직접·대리·자동 예약 취소, 마감·탈락·관리자 취소·권 변경 대기 종료다. 연결 종료·탈퇴 본인 건(마감 사전 정리 포함), 회원 대기 신청과 직접 대기 취소는 제외한다. |
| class_cancelled, class_reminder | 폐강은 L이다. 시작 전 알림은 B를 쓰고 13.starts_at을 21.push_before에 복사한다. 17.reminder_created_at으로 21 삭제 후에도 재생성을 막는다. 폐강은 개별 취소 알림을 대체한다. 지난 수업 대리 추가·취소에는 제목으로 과거 기록이라고 표시한다. V31부터 폐강과 대기 종료 본문은 날짜와 수업 이름을 넣은 문장이다. 60자를 넘으면 수업 이름만 줄여 문장 끝을 남긴다. |
| pass_issued, pass_changed | P와 대표 19.id. 발급 또는 회수·기간·횟수 변경·관리자 홀딩 취소의 전후와 정리된 예약·대기 건수를 적는다. V39부터 [확정 문장](07-api-specification.md#notice-text)이다. V32부터 센터의 대신 홀딩 신청도 보낸다. 회원이 직접 신청하면 보내지 않는다. |
| pass_expiring | P와 현재 ends_on 조합. 종료일 변경 뒤에는 새 날짜를 검사한다. C 잠금 후 21 삽입 직전에 권마다 D와 `(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date`가 모두 현재 ends_on−5인지 확인한다. [PostgreSQL 시각 함수](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT)의 now()·CURRENT_TIMESTAMP는 거래 시작 시각이므로 실제 검사 시각으로 쓰지 않는다. 하나라도 다르면 해당 권은 21·24 생성 0건이다. |
| announcement | G. 제목은 “새 공지”, 본문은 공지 제목이다. 60자를 넘으면 앞 59자와 “…”를 쓴다. |

21 신규 생성 직후 01.push_enabled와 22.enabled(누락 true)가 모두 켜진 경우에만 23의 본인 유효 세션 기기별로 24(N,F,V,status=pending,attempts=0,available_at=현재)를 쓴다. (F,V)는 유일하다. 23의 회원·세션 고유 제약으로 한 F에 같은 S의 발송은 최대 한 건이다. 교체와 경합해 부모 FK 충돌로 롤백되면 전체 거래를 재시도한다. 기기 0대도 F는 유지한다. 해제 때 기존 일반 미발송 건은 pending·sending에서 조건부 skipped(기한 NULL)로 정리해 재연결 뒤 지연 발송을 피한다.

### 커밋 후 발송 작업자

서버 전용이며 각 DB 단계는 짧은 별도 거래다. 발송은 Spring의 발송 작업자가 24를 짧은 주기로 훑어 수행한다(전환 전 U2의 pg_cron 5초 + pg_net을 재해석, 주기는 V37에서 다시 5초로 정했다). 업체(Expo) 대기 동안 업무 잠금을 잡지 않는다. read_push와 resume_push는 X 없이 Spring이 검증한 U·S로 check_actor를 다시 거친다. 외부에는 자동 표시·소리·배지 없는 데이터 신호만 보낸다. 난수 기반 불투명 참조(서버만 해석 가능한 인증 암호문에 24.id·V·S·등록 시각·만료를 결합) 외에 제목·본문·계정·센터·이동 정보는 싣지 않는다. 참조 자체로 조회 권한은 생기지 않는다. class_reminder는 준비 승인 직전·업체 호출 직전·수신 및 복귀 조회·앱 표시 직전마다 실제 시각이 21.push_before 미만이어야 한다. 정각부터 미승인 준비는 수신 불허, 호출은 생략하고 조회 결과와 표시에서 제외한다. 이미 승인한 뒤 기한을 넘기면 보내지 않고 점유 만료 후 재검사한다. 기존 내역은 유지한다.

1. claim_push(outbox_id:uuid,lease_seconds:i) → 시도 번호 i와 기한 z. 24의 도래한 pending 또는 lease_until이 지난 sending만 조건부로 sending으로 바꾸고 attempts를 1 늘려 새 기한과 approved_attempt=NULL을 쓴다. 기한은 서버가 정한 양수다. 이미 점유 중이면 0건이다.
2. prepare_push(outbox_id:uuid,attempt:i) → 0건, skipped 또는 (token,F,V,S,registered_at:z,lease_until:z,push_before:z?,신호 참조:s). 23 → 24 순으로 잠그고 새 문장에서 24 존재·sending·같은 attempts·approved_attempt IS NULL·현재 시각 < lease_until을 검사한다. 하나라도 틀리면 무변경 0건이다. 유효 점유에 한해 21 수명·push_before·N, 23의 N·S·V·등록 시각과 유효 세션, 01·22 스위치, 08 연결(두 예외 제외)을 직전 재검사한다. 수신 불허일 때만 같은 점유 조건으로 skipped와 기한 NULL을 쓰고, 조건을 잃으면 0건이다. 허용 시 위 조건으로 approved_attempt=attempts를 원자적으로 갱신한 1건만 커밋 후 신호 한 번을 승인한다. 중복 준비는 0건이다. 확정 롤백이면 유효한 같은 점유로 재시도하고 승인 응답 유실이면 업체 호출·같은 점유 재준비 없이 기한 후 재점유한다. 발송 작업자는 기한이 지났으면 보내지 않고 새 점유부터 시작한다. 인계가 먼저면 이전 V로 승인할 수 없고 승인 직후 인계돼도 이미 나간 신호로 이전 내용을 표시할 수 없다.
3. finish_push(outbox_id:uuid,attempt:i,result:s,error_code:s?,V,S,registered_at:z) → 반영 수 i. prepare가 돌려준 V·S·등록 시각을 그대로 전달한다. 같은 잠금 순서(무효 토큰이면 23을 FOR UPDATE로)에서 24의 대상 V와 sending·시도 번호=approved_attempt=입력 attempt·미만료 기한이 모두 맞아야 하며 어긋나면 기기 삭제까지 무변경 0건이다. 일치하면 성공 sent, 업체 일시 오류·업체 응답 유실 pending과 지연한 available_at, 최종 실패 failed로 바꾼다. lease_until을 비우고 last_error_code만 정규화한다. 무효 토큰은 V·S·registered_at까지 같은 23만 제거한다. 이전 응답이 새 등록이나 다음 시도를 지우면 안 된다.
4. 부모 삭제로 24가 사라지면 늦은 결과는 0건이다. 업체 수락(sent)은 신호 발송 결과다. 외부 응답 유실로 중복될 수 있고 이미 보낸 신호의 회수·정확히 한 번 전달은 보장하지 않는다. 푸시 실패로 예약을 되돌리지 않는다.
5. 신호 수신 시 앱은 현재 세션으로 서버(E6)에 참조와 현재 V를 함께 제시한다. 서버 전용 private.read_push(검증된 U,S,참조:s,V) → 0건 또는 F·title·body·이동 정보·push_before는 필수 입력 V와 참조 V, 현재 23.id와 24.device_id의 일치, 참조의 S·등록 시각과 검증한 S·현 등록의 일치, U의 N과 23·24·21의 N 및 참조 대상 24와 21의 F를 대조하고 2번의 수신 조건을 새로 확인한다. 삭제·skipped·불일치·만료는 모두 0건이다. 업체 응답보다 먼저 수신할 수 있어 sending도 허용한다. 앱은 기기 내 계정·세션 전환, 토큰 교체, V·표시 기록 유실 복구와 표시를 직렬화하고 E6·E7 요청 때의 U·S·V와 토큰이 표시 직전까지 그대로이고 미표시일 때만 F별 한 번 **21과 동일한 제목·본문**으로 OS 알림을 표시한다. 표시 기록이 없거나 등록이 미확정이면 E6·E7과 표시를 막는다. 전환·교체·복구 시작 시 진행 중 응답을 무효화하고 이전 등록의 예약·표시 알림과 캐시를 제거한다. 새 등록 확정 전까지 표시를 재개하지 않는다. 탭하면 접근과 이동 대상을 재검사한다.
6. [Apple의 백그라운드 알림 제약](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app?language=objc)상 실행이 누락되거나 지연될 수 있다. 신호만으로 NTF-06 전달 성공을 판정하지 않는다. 실행 누락·조회 실패 시 앱 시작·복귀 때 APP-05로 내역을 갱신하고, 기기에 보관한 마지막 토큰·U·S·V와 표시 기록이 그대로면 등록 갱신 전 서버 전용 private.resume_push(E7)(검증된 U,S,V)가 현재 23의 N·S·V와 24의 발송 시도 이력(시도 있음, skipped 제외)을 대조해 5번과 같은 수신 검사를 통과한 F·제목·본문·이동 정보·push_before 목록만 반환한다. 서버만 N 귀속을 검사한다. 앱은 해당 U·S·V별 F 표시 기록과 대조해 미표시 건만 5번처럼 표시한다. 같은 등록과 표시 기록이 유지된 복귀는 E7 확인·표시 후 32로 갱신한다. 이때 reset=false다. 최초 등록·V 또는 기록 부재·토큰이나 계정 또는 세션 변경은 이전 발송 복원과 E7 없이 인증 확정 후 reset=true로 32를 호출한다. 같은 토큰·U·S·V에서 표시 이력만 사라진 경우도 포함한다. 새 V와 빈 표시 기록을 함께 저장한 뒤에만 수신을 재개한다. 정상 갱신 결과로 V가 바뀌어도 새 V에 빈 기록을 만든다. 교체 시 이전 V와 24가 사라지므로 두 번째 이후 복귀에도 새 V에서 이전 F를 얻을 수 없다. 21 내역은 그대로다. 모든 적격 기기에 발송하고 실제 백그라운드·종료 상태에서 동일 본문 전달과 T18을 함께 검증한다. 복귀 시 내역 조회만으로 대체하거나 일반 문구를 대신 표시하지 않는다. 두 요건을 충족하지 못하면 해당 전송 방식의 채택을 보류한다.

<a id="jobs"></a>

## 9. 예약 작업과 복구

Spring `@Scheduled`와 ShedLock이 한국 시간으로 [일곱 작업](../../backend/docs/scheduled-jobs.md)을 실행한다. `gym_app`으로 주체 없는 거래에서 `private.due_centers(t,operation)`으로 후보 C만 읽고 같은 t로 C마다 `private.call_system_command(t,operation,C)`를 독립 호출한다. `gym_command_entry`가 `private.accept_system`(소유 `gym_command_accept`)으로 26에 서버 R과 빈 인자를 넣고 Q를 `private.run_command(Q,true)`에 인계한다. 실행 역할은 같은 거래의 system 문맥을 확인하고 센터 잠금 후 다시 검사해 처리 수(없으면 0)를 반환한다. 26은 거래 안에서 삭제하고 25는 쓰지 않는다. 일시 실패는 그 거래를 되돌리고 다음 주기에 다시 선별한다. 허용 목록 밖의 동작은 거절한다. 21과 예약 표식까지 기록하며 설정 22·발송 대기 24 및 Expo는 후속이다.

| 작업·입력 | 선정 → 처리·재실행 예 |
|---|---|
| 매분 expire_waits(C) | 13.cancel_closes_at ≤ t인 17.waiting만 deadline 종료하고 18과 허용된 21을 쓴다. [정지 중](#app-admin)에도 이 마감과 종료 처리를 유지한다. V5 core.expire_waits를 호출한다. 해제·탈퇴의 본인 알림 억제는 2절 방식이다. 두 번째 호출은 0건이다. |
| 30초마다 remind_classes(C) | 13 미폐강, 17.confirmed, reminder_created_at IS NULL, confirmed_at ≤ remind_at ≤ t < starts_at, 08.active와 해당 M의 최근 approved_at ≤ remind_at를 대조해 8절에서 class_reminder와 예약 표식을 함께 기록한다. 알림 기준 뒤 예약은 제외한다. |
| 10·13·16·19시 remind_passes(C) | 14.revoked_at IS NULL, D=ends_on−5, 08.active를 다시 확인한다. t·D는 유지하고 8절의 생성 직전 실제 한국 날짜 조건도 적용한다. 지난 작업은 중복 키가 삭제됐어도 0건으로 마친다. 소진 포함, 회수·해제 제외다. 같은 종료일은 한 번만 생성한다. |
| 매시 05분 prune_notifications(t) | 21.created_at부터 30일 경과한 행만 삭제한다. V37부터 다른 거래가 잡은 21·24는 다음 실행으로 미루고 한 번에 5,000건까지 지운다. 작업은 0건이 될 때까지 이어 부른다. 17 표식은 유지한다. 기기는 32 세션이 사라질 때 23 FK로 연쇄 삭제한다. |
| 매시 10분 prune_auth(t,보관 초) | (V37부터 다른 거래가 잡은 32·23은 다음 실행으로 미루고 32는 한 번에 5,000개까지 지운다. 작업은 0건이 될 때까지 이어 부른다) 32·33 만료 행과 34.sent_at·35.failed_at부터 7일 경과한 행을 탈퇴 회원까지 정리한다. 36.checked_at부터 24시간 경과분은 독립적으로 정리한다. V35부터 41~44도 정리한다. 만료된 후보의 비밀값은 다음 실행에서, 42 행은 만료 24시간 뒤, 43·44는 한국 달력 1년 뒤 지운다. V36부터 45도 같은 1년에 지운다. |
| 매시 15분 prune_command_results(t) | 25 생성 30일 경과 시 요청 키 잠금을 얻고 재검사한다. 잠긴 키는 건너뛴다. 기기 등록은 원 S가 사라져야 한다. 기존 결과는 23으로 원 S를 찾고 불명이면 회원 세션 전체가 사라질 때까지 보존한다. |

전환 전의 drain_commands(26 선두 실행)는 한 거래 실행으로 없어졌다.

### 가입 미완료 계정 정리

1. 10분마다 `incomplete_accounts(cutoff)`로 member 계정 U를 선별하고 `cleanup_incomplete(U,cutoff)`로 건별 처리한다. 31.last_otp_sent_at과 last_sign_in_at 중 늦은 시각부터 1시간 초과(인증번호 유효 시간과 가입 허용 시간의 합보다 긴 유예)만 대상으로 한다. 하나만 있으면 그 값을 쓰고 둘 다 없으면 보류한다.
2. U별 거래에서 가입과 같은 계정 잠금 → 01 부재 → 관리자 계정·04 권한 부재, 마지막 활동을 다시 검사한다. 새 로그인·가입이 먼저면 건너뛴다. 통과하면 같은 거래에서 31을 지워 32·33을 함께 없앤다. 전환 전의 27 작업 생성과 외부 Auth 관리 삭제·재시도(select_incomplete, claim_account_deletion, finish_account_deletion)는 필요 없다.
3. 03·보존 06·07·09·10과 센터 이력은 이 작업에서 파기하지 않는다. 근거·기산일 확정 뒤 공유 부모를 제외하고 자식부터 검토한다. 18·19 이후 17·16·15, 그 뒤 14 순이고 10이 가리키는 사본과 승인 신청, 인계된 현재 M을 함께 지우지 않는다.

<a id="tests"></a>

## 10. 검증 계획

[03의 원 시나리오](03-database-design.md#112-후속-구현에서-확인할-시나리오와-기대-결과)와 [04 검증표](04-table-specification.md#tests)를 함께 적용한다. 아래는 실행할 시험이며 실제 통과 기록이 아니다. 로컬 전용으로 C 두 곳, 각 관리자·회원·다른 세션, K 두 종류, 정원 1, 겹침·맞닿음·반대 마감 회차를 만든다. 발급·예약·공지 등은 실제 함수로 만든다. 독립 연결에서 장벽을 걸어 순서를 바꾸고 제3 연결로 커밋 전후 행·원장 합·알림 수를 비교한다. 장애 주입과 시계 제어는 시험 환경에서만 허용한다.

| 사례 | 함수·주요 표 | 재현과 기대 결과 |
|---|---|---|
| T01 | is_registered, signup_status, complete_signup, search_centers · 01~04,31~34 | 인증번호 확인 후 기가입이면 세션 종료·로그인, 미완료 비밀번호 로그인은 세션 종료·가입 첫 화면, 관리자 전용은 가입 차단과 유효 A 접근을 확인한다. 비밀번호 찾기에서 최초 미가입(발송 0), 발송 중 계정 소멸, 인증 후 false 모두 미가입 안내·가입 이동·암호 변경 0건이다. 앞 둘은 종료 0건, 마지막은 이번 S만 종료한다. 관리자 전용은 가입 이동 없이 거절하고 정상 회원은 같은 암호 재입력 후 변경한다. 찾기 완료 뒤 이번 S는 유지되고 같은 U의 다른 S는 모두 사라져 그 기기의 다음 요청이 SESSION_INVALID다(사용자 결정 2026-12-20). 가입·생일 정정 모두 만 14세 당일 허용·전날 거절이다. 검색·예약 거절, 완료 중복 호출에도 회원과 필수 동의 한 벌이다. 갱신 토큰 재사용 시 세션 전체 폐기, 인증번호 시도 상한·재요청 60초·만료 180초를 함께 확인한다. |
| T02 | approve_join, cancel_join · 06~10 | 두 요청의 잠금 순서를 교환한다. 취소 선착이면 연결 없음, 승인 선착이면 결정 A와 이력 A 일치, 전이 한 번이다. |
| T03 | disconnect_center, update_profile, sync_confirmed_phone, approve_join · 01,08~10 | 가입과 확정 번호 UPDATE 양쪽 선착을 재현해 교착 없이 최신 번호가 일치하는지 본다. 개명·번호 변경 뒤 재승인한다. 끊긴 동안 사본만 보이고 같은 M이 현재 정보를 쓴다. |
| T04 | list_link_candidates, approve_join · 06~10 | 번호 일치 두 후보를 만들고 하나를 선택한다. 승인 J로 같은 C의 관리자만 M을 얻는다. 회원은 후보를 못 보고 선택 M만 당시 N과 연결된다. 사본 교체 후 옛 review는 거절한다. |
| T05 | check_actor, book_class, admin_book, prepare_push · 01,04,08,14,17~19,24 | 타인 권·타 센터 A·끊긴 S로 읽기와 쓰기를 시도한다. 접근 거절, 잔여·이력·신규 발송 불변이다. |
| T06 | book_class · 13,17,26 | 마지막 한 좌석에 두 연결로 신청한다. 하나만 확정, 다른 쪽은 CLASS_FULL과 잔여 유지다. |
| T07 | book_class, apply_ledger · 14,17,19 | 같은 권 마지막 1회를 서로 다른 두 회차에 동시에 쓴다. 한 건만 차감되고 잔여 0이다. |
| T08 | check_booking, join_waitlist · 08,13,17 | 다른 권으로 같은 M의 겹친 수업을 신청하면 TIME_CONFLICT다. 경계 접촉·다른 C는 성공한다. |
| T09 | cancel_booking, promote_waitlist · 13,17,26 | 예약 15시·취소 16시 마감에 15시 30분 신규 거절과 기존 승격을 확인한다. 16시부터 승격 0이다. |
| T10 | admin_cancel_booking, expire_waits, book_class · 13,17 | 16시 취소·18시 30분 예약 마감에 작업을 늦춘다. 16시 관리자 취소는 대기 종료 후 신규 허용, 회원 직접 취소 불가다. |
| T11 | promote_waitlist, book_class · 14,17~19 | 잔여 0인 1번과 유효 2번을 둔다. 취소와 신규가 경합해도 1번 종료 후 2번이 먼저 확정된다. |
| T12 | cancel_wait · 17~19 | 자동 확정 직후 옛 대기 취소를 보낸다. STATE_CHANGED이며 확정·차감 유지다. |
| T13 | admin_book, cancel_booking, change_capacity · 13,17 | 13/12에서 두 번 취소한다. 12/12에는 승격 0, 11/12에서 1명이다. 정원 증가도 실제 빈자리만 채운다. |
| T14 | create_hold, change_pass_end, end_hold · 14,16,17,19 | 5일 홀딩·7일 연장·3일째 종료를 재전송한다. 당일까지 제한·2일만 복구·횟수 유지, 당겨진 구간에 예약이 있으면 전부 불변이다. |
| T15 | revoke_pass, change_pass_end, cancel_hold, end_hold, get_class_options · 14~19 | 예정·진행 홀딩을 각각 정리하고 단축 입력일을 대조한다. 회수 후 세 회원 홀딩 동작 모두 거절, 과거 상세의 이름만 허용한다. |
| T16 | preview_disconnect, disconnect_center · 08,13,17,19,21 | 한도 0과 마감 전후 예약을 둔다. 마감 전만 복구하고 마감 대기 사전 정리부터 본인 건별 알림은 없다. 관리자 해제는 요약 한 건이다. |
| T17 | request_withdrawal · 01,08,19,23~26,31~33 | 비밀번호 재확인 5분 경과·누락이면 REAUTH_REQUIRED로 효과 0이다. 정상 탈퇴는 한 거래로 권한·계정·세션이 사라지고 다른 폰도 즉시 거절된다. 수강권 복구는 한 번뿐이다. 커밋 직후 응답 유실 뒤 같은 요청 재전송은 SESSION_INVALID이고 추가 효과 0이다. 커밋 직후 같은 번호로 새 U·N 가입이 가능하고 원 계정의 흔적이 새 계정에 영향을 주지 않는다. 잠금 대기 초과를 주입하면 효과 0과 TEMPORARILY_UNAVAILABLE이다. |
| T18 | register_device, claim_push, prepare_push, read_push, resume_push, finish_push · 21~24 | 계정 교체를 점유 전·prepare 커밋 직후 업체 호출 전·본문 조회 응답 직전에 각각 끼운다. 이전 대기 삭제, 새 계정의 이전 본문 조회·표시 0건, 늦은 무효 응답에도 새 등록 보존, 타 기기는 동일 본문 수신이다. 같은 N의 S1·V1에서 시도한 미표시 F를 남기고 동일 토큰을 S2로 등록한다. V1·종속 24 삭제와 V2 발급 후 늦은 신호와 첫째·둘째 복귀 모두 이전 F의 read_push·resume_push·표시 0건, 내역은 유지한다. 같은 S2에서 표시 기록을 유지한 정상 갱신은 V2를 유지하고 새 미표시 건만 한 번 복구한다. 표시 기록만 지우고 같은 토큰·U·S로 reset=true를 재시도해도 V 교체는 한 번이고 옛 24는 사라진다. 늦은 E6 응답과 두 번째 복귀 E7에서 과거 F 표시 0건이다. 같은 U·S에서 T1/V1로 F 표시 후 T2로 교체한다. 표시 기록 유지·유실 양쪽에서 교체 중과 직후의 늦은 응답·신호 및 반복 E7은 F 재표시 0건이다. T2가 다른 S에 이미 있는 경우도 양쪽 옛 23·24만 삭제한다. 동시 교체를 두 순서로 실행해 마지막 커밋의 V만 남고 선행 R 재시도에도 불변이며 새 F는 해당 S와 무관한 다른 기기에 각각 24 한 건이다. 만료·다음 시도·상태 불일치는 prepare·finish 무변경 0건, 현 점유 중 수신 거절만 skipped다. 백그라운드 중단·종료·복귀와 중복 신호에서도 전달 여부와 F별 표시 수를 각각 기록한다. |
| T19 | book_class, get_command_result · 17,19,21,25 | 성공 응답 유실 후 HTTP로 같은 R을 전송한다. 같은 B, 차감·알림 각 하나, P 변경은 REQUEST_CONFLICT다. X8은 DONE 결과를 돌려준다. 48의 +2 확정 직후 응답 유실과 A 재부여를 경합시켜 X8 UNKNOWN이면 재전송 0회, 실제 증가는 +2만 확인한다. |
| T20 | close_bookings, promote_waitlist · 14,17~19,21,24~26 | 승격 도중 예외를 낸다. 효과 전체 롤백·26 행 0건, 같은 R 재실행 후 적용 열의 합과 잔여 일치다. |
| T21 | call_command, run_command, expire_waits · 13,17,25,26 | 마감 경계(경계 사례 ④). 15:59:59 무렵 진입한 취소를 시험용 잠금으로 2초 미만 붙잡아 16시를 넘긴 뒤 풀면 t 기준 허용·복구·승격 한 번이다. 마감 정리가 먼저 잠금을 얻으면 생긴 자리는 승격 없이 빈자리다. 16시 정각·이후 진입은 CANCEL_CLOSED, 오픈 전 신청은 NOT_OPEN이다. 붙잡는 시간이 2초를 넘으면 효과 0과 TEMPORARILY_UNAVAILABLE이다. 모든 경우 26 행 0건, 정원 초과·중복 효과 0이다. |
| T22 | admin_disconnect, cancel_class, adjust_uses, list_notifications, remind_classes, prune_notifications · 08,13,17,21,24 | 해제 중 폐강과 권 변경은 알림·발송 0건이다. 확정 유지 건의 remind_at에 해제 상태로 작업을 실행하고 시작 전 재승인 후 remind_classes를 반복해도 0건이다. 기준 정각에 이미 승인된 대조군은 한 건이다. 재승인 후 종전 30일 미만 일반 건과 전역 예외만 보인다. 삽입 직전은 시작 전이나 실제 21.created_at이 시작과 같거나 늦으면 해당 B만 신규 21·표식·24 모두 0건이고 다른 적격 B의 한 건은 유지한다. 아래 장기 예약도 대조한다. |
| T23 | issue_pass, remind_passes, prune_notifications · 08,14,19,21,24,26 | 종료 5일 전 반복한다. 0회 발급 즉시 소진, 활성 미회수 소진권만 한 건이고 해제·회수는 제외한다. 적격 기기 한 대에서 Q1 성공 후 당일 같은 P·종료일로 반복해도 21·24는 각 한 건이다. 별도 Q2는 당일 실행 롤백으로 26에 남긴다. 30일 경과 후 큐 밖 정리로 21·24가 삭제된 뒤 원래 Q2를 복구하면 과거 D가 맞아도 생성·발송 0건으로 Q2가 제거된다. 거래 시작은 당일이고 잠금 대기 후 삽입 직전 한국 자정이 지난 경우도 0건이다. |
| T24 | cancel_join, request_withdrawal, erase_join · 06~10,25 | 재신청 취소·탈퇴 각각 해당 pending과 동의·별도 증빙 0건이다. 재전송에도 복원 없고 예전 승인·연결은 유지한다. |
| T25 | reject_join, request_join, delete_rejected_join · 06,07,21,25 | A 거절 후 프로필 차단, 직접 삭제는 신청·동의 즉시 삭제다. 별도 B 실패 시 A 유지, B 성공 후 취소·거절 카드 삭제 양쪽 모두 A 표시 종료 유지, B 증빙 0건과 독립 알림 유지를 확인한다. |
| T26 | disconnect_center, promote_waitlist · 13,14,17,19,21 | 19시부터 같은 권으로 양쪽 1순위 대기 후 일괄 해제한다. 18시만 차감, 19시 탈락 알림과 다음 승격이다. 앞사람이 18시를 채우면 본인 18시 대기 유지·19시 확정이다. |
| T27 | cancel_booking, close_bookings · 13,17,26 | 별개 19시 우선 취소면 19시가 마지막 1회를 쓴다. 동시 시작 일괄은 서로 다른 회원으로 입력 순서를 바꿔도 작은 L부터 검사한다. |
| T28 | list_classes, list_announcements, remove_device, register_device, check_actor · 01,08,13,20,23,32,33 | 같은 U·S로 회원 조회와 기기 등록이 되는지 확인하고 로그아웃한다. 커밋 뒤 같은 접근 토큰은 조회·변경·재등록·푸시 모두 거절되고 갱신 토큰도 거절된다. 로그아웃 롤백(오류 주입) 시 세션과 기기는 유지된다. 응답 유실 뒤 재전송은 세션 부재로 완료 처리한다. 미등록 기기에서도 반복하고 다른 폰·새 로그인은 접근과 등록을 유지한다. 비밀번호 재확인과 번호 변경 뒤에도 S가 유지되고 다른 S가 생기지 않는지 확인한다. 비밀번호 확인 뒤 10분이 지난 번호 변경은 REAUTH_REQUIRED로 효과 0이다(사용자 결정 2026-12-20). |
| T29 | join_waitlist, promote_waitlist, cancel_booking · 17~19,25 | 승격까지 같은 B, 취소 뒤 재신청은 새 B다. 이전 취소를 재전송해도 새 B와 복구 횟수는 불변이다. |
| T30 | call_command, run_command · 25,26 | HTTP 조기 도착 후 풀 지연으로 DB 정각 진입이면 마감이다. 진입 후 대기는 t 유지다. 잘못된 UUID·인자는 INVALID_INPUT, 스키마 불일치는 배포 오류로 분리한다. 잠금 대기 초과·교착·DB 재시작 중 요청은 효과 0과 TEMPORARILY_UNAVAILABLE이고 재전송 후 누락·중복이 없다. |

**동시성 단순화 시험 N0~N16**(단순화 결정 1~9의 완료 기준). N0~N13의 번호·시나리오·판정은 단순화 원문 7.4절(`git show yuno110/s8-simplify:docs/backend/concurrency-simplification.md`)을 따르고 Supabase 전용 표현(회원 JWT·PostgREST·Supabase 역할)만 Spring 기준으로 바꿨다. N14~N16은 전환 뒤 이 문서에서 더한 시험이다. 모든 시험 뒤에 공통 불변식 N0을 독립 연결로 확인한다. N0-a 커밋된 26 행 0건. N0-b 회원·자동 경로로 확정된 예약 수 ≤ 정원(관리자 대리 확정은 따로 센다). N0-c 수강권마다 발급 값 + 원장 델타 합 = 현재 잔여. N0-d 한 예약당 debit·refund·cancel_use 각 최대 1건, (회원, 수업)당 유효 예약·대기 최대 1건, 25의 키 중복 0. N0-e 알림·발송 대기 수가 실제 확정·취소·승격 수와 일치. 경합 시나리오는 시드를 초기화하며 30회 이상 반복해 모두 통과해야 하고, 서로 다른 HTTP 연결(Spring API)로 동시에 보낸다.

| 시험 | 재현과 기대 결과 |
|---|---|
| N1 | 정원 1 수업에 회원 N명(예: 20명)이 동시에 22 예약. 성공 1, 나머지 CLASS_FULL, 자동 대기 0. 확정 1건, debit 1건, 성공자 잔여만 −1, booked 알림 1. 실패자는 25를 포함해 효과 0이고(최종 거절은 롤백, 사용자 결정 2026-12-20) 같은 R 재전송은 새 t로 다시 판정 |
| N2 | 같은 회원이 같은 권의 마지막 1회로 두 수업(맞닿은 시간)을 동시에 예약. 한 건만 확정·차감, 다른 건은 PASS_EXHAUSTED, 잔여 0 |
| N3 | 정원 1에 A 확정, 대기 없음. A의 23 취소와 B의 22 예약을 동시에. 결과는 둘 중 하나다. 취소가 먼저면 A 취소·복구 + B 확정·차감, 예약이 먼저면 B는 CLASS_FULL + A 취소·복구. 초과 0 |
| N4 | 정원 1에 A 확정, B 대기 1번. A의 23 취소와 B의 대기 취소를 동시에. 취소가 먼저면 B 자동 확정·차감·promoted 알림이고 B의 대기 취소는 STATE_CHANGED다. 대기 취소가 먼저면 B 대기 종료, A 취소 뒤 승격 0. 어느 쪽이든 B 차감은 승격된 경우에만 1회 |
| N5 | 취소 마감 경계(T21과 같은 입력). 취소 마감 T에 대해 (a) T 직전 진입한 취소를 시험용 잠금으로 T 뒤까지 붙잡았다가 풀기(붙잡는 시간은 `lock_timeout` 2초보다 짧게, 예: 1~1.5초), (b) T 정각 진입, (c) T 뒤 진입, (d) 마감 정리 작업이 (a)보다 먼저 잠금을 얻는 순서. (a) 취소 허용, `closed_at`이 진입 시각 t, 대기자가 남아 있으면 승격. 붙잡는 시간이 2초를 넘으면 TEMPORARILY_UNAVAILABLE이 되어 시험 무효로 본다. (b)·(c) CANCEL_CLOSED, 효과 0. (d) 대기는 deadline으로 종료되고 (a)의 승격은 0, 빈자리가 남는 것을 허용(경계 사례 ④) |
| N5-o | 예약 오픈 경계 O. (a) O 직전 진입, (b) O 정각 진입, (c) O 직전 진입한 예약을 시험용 잠금으로 O 뒤까지 붙잡았다가 풀기(2초 미만). (a)·(c) NOT_OPEN, 효과 0(진입 시각 t로 판정하므로 잠금 대기로 O를 넘겨도 열리지 않는다). (b) 성공(정각부터 열림) |
| N5-b | 예약 마감 경계 B. (a) B 직전 진입한 예약을 시험용 잠금으로 B 뒤까지 붙잡았다가 풀기(2초 미만), (b) B 정각 진입, (c) B 뒤 진입. (a) 예약 성공, 기록 시각이 진입 시각. (b)·(c) BOOKING_CLOSED, 효과 0 |
| N6 | 같은 R로 같은 22를 동시에 2~5번, 또 같은 R에 다른 P. 별도로 만석 수업에 22를 보내 CLASS_FULL을 받은 뒤 자리를 하나 비우고 같은 R·같은 P로 다시 보내기. 확정·차감·알림 각 1, 모든 응답이 같은 bookingId(뒤 호출은 저장된 결과). 다른 P는 REQUEST_CONFLICT, 효과 0. 업무 거절은 25에 남지 않으므로(위 6, 사용자 결정 2026-12-20) 자리가 난 뒤 같은 R·같은 P 재전송은 새 t로 다시 판정해 확정·차감 1 |
| N7 | 응답 유실 흉내: 22를 보내고 클라이언트 쪽 연결을 끊음(또는 응답을 버림) → X8 → 필요하면 같은 R 재전송. X8은 DONE 또는 UNKNOWN만(PENDING 없음). UNKNOWN 뒤 같은 R 재전송은 효과 1, DONE 뒤 재전송은 같은 결과에 효과 추가 0 |
| N8 | 잠금 대기 초과. (a) 시험용 연결이 센터 행을 3초 잠근 동안 22. (b) 요청 키 잠금과 센터 잠금을 각각 1.5초씩 차례로 붙잡아 대기 합이 2초를 넘게 하기. (a) TEMPORARILY_UNAVAILABLE(retryable=true), 효과 0, 25 없음, 26 커밋 0. 잠금이 풀린 뒤 같은 R 재전송은 성공. (b) 잠금마다 2초 미만이므로 성공하고, 걸린 시간이 잠금 수 × 2초 안이다 |
| N9 | 대기 정원 1인 만석 수업에 두 명이 동시에 대기 신청. 하나만 waiting, 다른 쪽 WAITLIST_CLOSED. wait_no 고유 |
| N10 | 서로 다른 두 센터에 동시에 예약. 서로 기다리지 않음(한쪽 센터를 시험용으로 잠가도 다른 센터 요청은 정상 완료) |
| N11 | DB 재시작 직전·직후의 요청(로컬 전용). 재시작 중 요청은 오류·유실로 끝나고 효과 0 또는 1(X8로 확인한 결과와 일치). 재시작 뒤 별도 재개 절차 없이 바로 처리 |
| N12 | (a) 주체 없는 `gym_app`으로 call_system_command(t,expire_waits,C) 호출. 마감 시각 이상인 대기만 expired/deadline·wait_ended, 없으면 0건. 25 없음, 26 커밋 0. (b) 같은 C의 22와 동시 실행해 잠금과 N0 확인. (c) 센터 잠금 2초 초과 시 55P03, 효과·26 잔존 0, 다음 실행 성공. (d) U·S 또는 인계 Q가 있는 거래에서 작업 함수 거절(42501). (e) call_command 경로의 시스템 동작명은 INVALID_INPUT. (f) 같은 작업을 두 인스턴스에서 실행해 ShedLock과 DB 재검사로 중복 처리 0 |
| N13 | `gym_app` 작업 추가 허용은 due_centers, call_system_command, prune_notifications, prune_auth, prune_command_results, incomplete_accounts, cleanup_incomplete EXECUTE와 private.shedlock SELECT·INSERT·UPDATE(lock_until, locked_at, locked_by)뿐이다. 원본·31~38 직접 접근, core·run_command·accept_system 실행, 소유자 전환은 거절한다. `gym_command_accept`는 run_command·call_system_command 호출 불가. 조합 역할은 NOLOGIN·NOINHERIT·NOBYPASSRLS, 구성원 SET·INHERIT FALSE. 조합 역할로 인계 누락·다른 Q·앞 거래 Q를 넣은 run_command는 거절, 효과·25 없음. 동일 DB 로그인은 주체 없는 거래에서 작업 진입점도 호출할 수 있다 |
| N14 | 문장 시간 초과 주입(전환 뒤 추가, 단순화 결정 4). HTTP 요청의 문장은 10초, 정기 작업의 문장은 60초다(2026-12-23). 효과 0이고 Spring이 봉투로 TEMPORARILY_UNAVAILABLE을 반환한다. X8이 UNKNOWN이면 재전송이 허용된 회원 변경은 같은 R로 새 t에서 재판정해 효과 1, 관리자 변경은 재전송 0회 |
| N15 | 탈퇴와 예약의 경합(전환 뒤 추가, 단순화 결정 5). 탈퇴가 먼저면 예약은 SESSION_INVALID다. 예약이 세션 확인을 통과한 뒤 탈퇴가 먼저 커밋되는 순서에서는 예약이 회원·등록 재확인에서 ACCESS_DENIED(403)로 거절될 수 있고 효과는 같다(0). 예약이 먼저면 탈퇴가 그 예약까지 정리. 어느 쪽이든 N0 통과 |
| N16 | 승인·해제와 예약의 경합(전환 뒤 추가, 단순화 결정 1의 잠금 순서). 계정 → 회원 → 센터 잠금 순서로 교착 0, N0 통과 |

시험 규모: N11만 컨테이너 재시작을 쓰고 나머지는 로컬 스택 하나에서 수 분 안에 끝나는 크기로 만든다(원문 7.4절).

**T22 장기 예약** · 시작 40일 전 오픈, 35일 전 B1 확정, 31일 전 알림으로 설정한다. 적격 기기 한 대에서 21 삽입 직후와 표식 기록 후 24 삽입 중에 각각 실패시키면 모두 0건이고 표식은 NULL이다. 같은 작업의 재실행과 두 인스턴스 동시 실행을 경합시키면 B1의 생성은 한 번, 24도 한 건이다. 업체 일시 실패는 그 24에서 재시도한다. 생성 후 정확히 30일이 지난 시작 하루 전 21·24를 정리하고 다시 실행해도 B1의 표식은 남고 신규 21·24는 0건이다. 별도 사례에서 B1 취소 후 새 B2는 표식이 NULL이고 원래 알림 시각 뒤 확정이면 제외한다. 유효 예약 없이 회차를 수정해 새 알림 시각 전에 B2를 확정한 경우에는 B2만 한 번 생성하고 취소된 B1의 표식은 유지한다.

### 04 테이블에서 담당 함수 찾기

| 테이블 | 생성·변경 또는 대조에 쓰는 주요 함수와 조회 |
|---|---|
| 01 members | complete_signup, update_profile, change_phone |
| 02 terms | publish_terms, check_terms |
| 03 term_acceptances | complete_signup |
| 04 center_admins | grant_admin, revoke_admin, check_actor |
| 05 centers | provision_center, edit_center, search_centers |
| 06 join_requests | request_join, approve_join, reject_join, erase_join |
| 07 center_consents | request_join, erase_join |
| 08 center_members | approve_join, reorder_centers, disconnect, request_withdrawal |
| 09 member_snapshots | disconnect, request_withdrawal, list_link_candidates |
| 10 membership_links | approve_join, get_approved_link |
| 11 center_settings | provision_center, update_center_settings, create_class |
| 40 class_templates | create_class_template, update_class_template, delete_class_template |
| 12 class_types | create_class_type, check_booking |
| 13 classes | create_class, update_class, change_capacity, cancel_class, visible_class_center, due_centers, remind_classes |
| 14 passes | issue_pass, apply_ledger, refresh_exhaustion, due_centers, remind_passes |
| 15 pass_class_types | issue_pass, check_booking |
| 16 pass_holds | create_hold, cancel_hold, end_hold, admin_create_hold, admin_cancel_hold |
| 17 bookings | book_class, join_waitlist, admin_book, close_bookings, promote_waitlist, set_attendance, due_centers, expire_waits, remind_classes, notify |
| 18 booking_events | record_booking_event |
| 19 pass_ledger | apply_ledger, get_pass_history |
| 20 announcements | publish_announcement, update_announcement, delete_announcement, list_announcements, get_announcement, push_receivable |
| 21 notifications | notify, remind_classes, remind_passes, mark_read, mark_all_read, prune_notifications |
| 22 notification_preferences | set_push_preferences, prepare_push |
| 23 push_devices | register_device, remove_device, 32 삭제 연쇄, prune_command_results의 원 세션 판정 |
| 24 push_outbox | notify, claim_push, prepare_push, finish_push, read_push, resume_push |
| 25 command_results | resolve_result, run_command, get_command_result, prune_command_results, check_actor |
| 26 private.pending_commands | call_command, accept_command, call_system_command, accept_system, run_command |
| 27 private.account_deletions | 축소(새 기준선에서 만들지 않는 안) |
| 28 api.app_versions | release_version, app_versions |
| 31~35 인증 표 | Spring 인증 처리의 전용 함수, check_actor, change_phone, request_withdrawal, incomplete_accounts, cleanup_incomplete, prune_auth |
| 36 가입 여부 조회 | is_registered, prune_auth |
| 37 private.app_admins · 앱 관리자 자격 | bootstrap_app_admin, check_issuer, admin_enabled, admin_live, admin_head, admin_identity, admin_centers |
| 41~44 앱 관리자 인증 앱 | admin_finish, app_otp_begin·candidate·fail·finish·status, app_replace_begin·fail·start·confirm·cancel, bootstrap_app_admin, close_otp_replacement, rotate_app_qualification, admin_password, prune_auth |
| 45 private.app_admin_activities · 활동 기록 | record_app_activity, link_app_activity(트리거), list_app_activities, prune_auth |
| 38 private.admin_memberships · 일반 소속 | issue_center_admin, reset_center_admin, grant_admin, admin_enabled, admin_head, admin_centers |

### 보완 시험과 남은 결정

- 01~05·11~13·28은 관리자 권한 회수 직후 거절, 약관 교체, 만 14세 경계, 설정 변경 후 옛 회차 시각 불변, 미노출 제한, 최소 빌드 경계를 확인한다. 14~19는 기간제와 횟수제 각각 취소 한도 유무에 따른 NULL 유지·델타 0·기간제 debit/refund 부재, 타 관리자 발급 권으로 대기 권 교체와 만료·회수 취소 전 경고, 관리자 홀딩 취소, 출석 정정 후 과거 취소를 대조한다. 20~24는 공지 고정 순서·선택 센터 모두 읽음·푸시 OFF·점유 만료·30일 경과 삭제를 검사한다. 25·26·31~34는 가입과 미완료 정리의 선착 양쪽, 로그아웃한 세션의 요청 거절을 확인한다.
- 전환 전 Supabase에서 확인한 잠금·세션 관련 실측은 새 환경에서 **재검증 필요**하다. 실제 PostgreSQL 버전과 관리형 공급자의 역할·SET ROLE·백업 복원(결정 D6), 잠금 대기·문장 시간 초과 값, 다중 센터 처리량·대기 한계, 발송 작업자와 ShedLock의 다중 인스턴스 동작은 실험 대상이다.
- 최근 인증 허용 시간은 [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)에서 정했다(가입 인증번호 확인 10분, 탈퇴 비밀번호 확인 5분, 번호 변경 비밀번호 확인 10분은 사용자 결정 2026-12-20). 관리자 로그인은 아이디 + 비밀번호다(U8). 앱 관리자는 [V35](#app-admin-otp)부터 인증 앱 번호도 확인한다. 문자와 가입 조회 한도는 V2·V16에서 확정했다. SMS 업체(결정 D8), 푸시 발송 주기, N-20의 1년 보관 외 개인정보의 보관·파기 정책은 미확정이다. 25 보관은 30일이며 기기 등록은 원 세션 소멸 조건도 적용한다. 신청 즉시 삭제 범위는 유지한다.
- 기간제 이용 제한·지난 권 화면·공지 첨부·추가 알림·오인계 복구는 후속 범위다. P0에는 강사 계정·결제·QR 출석을 추가하지 않는다.

> 2026-12-20 Spring Boot 전환 결정과 동시성 단순화 결정 1~9에 맞춰 개정했다([결정 기록](spring-migration-decision.md)). 전환 전 원문은 `git show 51030d8:docs/backend/05-database-functions.md`로 볼 수 있다.
