# 07. API 요청·응답 명세

6단계 산출물이다. 회원 앱 P0의 화면은 아래 ID로 동작을 찾고 `api/`의 lowerCamelCase 메서드를 호출한다. 예를 들어 수업 상세는 14 `getClassOptions`, 예약은 22 `bookClass`, 결과 복구는 X8이다. 01~54는 [03 9절의 대표 호출](03-database-design.md)과 [06 3절의 번호](06-security.md)를 따른다. X1~X8은 [05의 추가 호출](05-database-functions.md#contract)이다. 숫자만 쓴 참조는 이 문서의 호출 ID다. 2026-12-20 Spring Boot 전환([결정 기록](spring-migration-decision.md))으로 전송은 Spring의 REST가 되었고, 호출 ID는 그대로 두되 바뀌거나 없어진 ID는 [1절의 대응표](#id-map)에 모았다.

[전송·공통 타입](#wire) · [실행과 오류](#command) · [로그인·종료](#auth) · [센터](#center) · [수업·수강권](#class) · [알림](#push) · [관리자](#admin) · [서버 경계](#server) · [예제](#example) · [검증표](#test) · [앱 관리자 전환](#app-admin)

기준은 [01의 기술 선택과 인증](../foundation/01-tech-stack.md), [02의 화면과 업무 규칙](../foundation/02-requirements.md), [04의 열과 제약](04-table-specification.md), 03·05·06이다. **배포 전 설계**다. 현재 구현한 121개 호출(회원 46개·관리자 76개, 공용 X8은 한 번만 집계)의 HTTP 계약은 [OpenAPI 3.1](../../contracts/openapi.json)과 [앱별 생성·시험 기록](../../contracts/README.md)에 있다(2026-12-23). 아래 표의 나머지 호출은 설계 범위다. 운영 중인 주소나 실측 결과를 뜻하지 않는다.

<a id="wire"></a>

## 1. 화면에서 서버까지

### 전송 규칙

| 표기 | 앱 어댑터가 보내는 요청 | 해석 |
|---|---|---|
| 조회·즉시·변경 | Spring REST `/api/v1/...`([대응표](#id-map)의 경로), 조회는 GET, 변경은 POST·PUT·PATCH·DELETE | Spring이 토큰·입력을 검사하고 거래를 열어 api 진입 함수를 부른다. 모든 조회와 변경은 private 진입점이 권한을 확인한다. 26·27도 V33부터 회원용과 관리자용 진입점이 따로 있다(D-13). 즉시와 변경 모두 한 거래이고 결과를 바로 돌려준다(2절). |
| X1 | 공개 GET `/api/v1/app-versions/{platform}` | 28의 네 열만 반환한다. |
| A·E | Spring의 자체 인증·로그아웃·푸시 수신 엔드포인트(3절·6절) | 접근 토큰과 갱신 토큰을 발급·회전하고 세션 표를 바꾼다. |
| W | 공개 약관 사이트의 현행 메타데이터와 버전 원문 GET 두 건 | 웹 원문과 게시 메타데이터를 함께 읽는다. terms 테이블은 공개하지 않는다. W는 앱 서버 밖의 정적 호스팅과 현행 약관 선택 함수로 운영한다([호스팅 결정](terms-site-hosting.md)). |

- HTTPS와 UTF-8 JSON(W 원문은 HTML)을 사용한다. 보호 호출에는 `Authorization: Bearer <access_token>`을 쓴다. 회원 앱의 갱신 토큰은 기기 보안 저장소(expo-secure-store)에 두고 A5 본문으로 보낸다. 관리자 웹의 갱신 토큰은 HttpOnly 쿠키로만 주고받으며, 그래서 CORS 허용 출처와 CSRF 대책을 함께 둔다(결정 D17, [관리자 본인 인증](#admin-auth)에서 확정). 앱·브라우저에 DB 자격이나 서버 비밀을 넣지 않는다. W는 인증을 보내지 않는다. W 기준 주소는 앱 환경 변수(예: `EXPO_PUBLIC_TERMS_BASE_URL`, 로컬은 PC 내부 주소)로 둔다. current.json은 `application/json`과 `Cache-Control: no-store`, 원문 HTML은 `text/html; charset=utf-8`과 `Cache-Control: public, max-age=31536000, immutable`로 응답한다.
- 공개는 로그인 불필요, 인증은 미완료 포함 본인, 회원은 가입 완료 본인 N, 등록은 해당 C의 active M인 회원, [V20 센터 업무](#staff-business)는 해당 C의 활성 소속·유효 A와 업무별 권한이 필요하다. 앱 관리자 고유 업무는 37의 자격을 확인한다. [센터 업무 18개](#app-admin)는 V22부터, [직원 관리 8개](#staff-accounts)는 V23부터 소속 없이 같은 자격으로 연다. [센터 생성·수정·상세](#platform-centers)와 [정지·복구](#center-status)는 앱 관리자 고유 업무다. 정지한 센터에서는 같은 권한이라도 [되는 업무가 줄어든다](#center-status). 관리자 전용 계정은 회원 절차에 들어가지 않는다. 일반 보호 호출에서 서버는 서명·발급자·대상(audience)·만료와 sub=U, sid=S, 세션 표의 계정·세션 쌍, 최신 역할·소유를 매번 검사한다. 클라이언트 시각·본문 주체를 신뢰하지 않는다.
- 표의 입력은 이름 있는 객체다. X8 input과 PATCH의 키도 같은 규칙을 적용한다. `()`는 `{}`, 묶음은 같은 깊이에 펼친다. 경로에 들어가는 키(예: centerId, bookingId)는 URL로, 나머지는 camelCase JSON 본문이나 쿼리로 보낸다. Spring이 DB 인자(snake_case)로 바꾸고 응답 키를 camelCase로 돌려준다. 열거값·동작명·불투명 문자열은 바꾸지 않는다. 전화번호·토큰처럼 로그에 남으면 안 되는 값은 URL에 넣지 않는다.
- 성공은 `{ok:true,data:T,error:null}`, 실패는 `{ok:false,data:null,error:{code:s,retryable:b}}`다(결정 D12, HTTP 상태는 2절 표). 표의 반환은 T다. 단일 별칭은 해당 키 한 개의 객체다. 예를 들어 B는 `{bookingId:u}`, OK는 `{}`다. 고정 결과와 재조회 값은 구분한다. 읽기에는 `[]`와 0도 성공이다. 단건 없음은 권한·대상 은닉 시 ACCESS_DENIED, 확인 가능한 상태 변화면 STATE_CHANGED다. RLS로 가려진 단건도 존재를 추측하지 않는다. 회원 앱은 26의 빈 목록과 27의 ACCESS_DENIED를 표시하기 전에 6절 절차를 따른다.
- 초기 목록은 별도 page·cursor 없이 지정 범위의 전체 배열(17은 두 배열을 담은 객체)다. 서버는 단일 JSON 집계로 반환하고 앱은 완성된 배열을 화면에서 나눠 그린다. 일·주·월 이동은 범위를 새로 요청한다. 잘림·파싱 실패는 성공으로 캐시하지 않는다. 응답 바이트·지연·메모리는 따로 시험한다. 기본 오름차순, 동률은 대상 UUID 오름차순이고 별도 순서 없는 집합도 UUID순이다. 빈 목록과 로딩·오류를 분리한다.
- 05는 초기 전체 결과를 name 오름차순(서버의 고정 정렬 규칙), 동명은 C 오름차순으로 준다. 센터 증가로 전체 조회가 부하 시험에서 정한 크기·지연·메모리 예산 중 하나라도 넘기 전에 서버 페이지 버전으로 전환한다. 새 버전은 같은 query에 첫 커서 없이 시작하고 마지막 (name,C) 초과부터 같은 순으로 다음 페이지를 요청한다. 다음 커서가 null이면 끝이다. 검색어 변경·목록 갱신은 처음부터 다시 읽는다. 초기 배열을 조용히 자르지 않는다.
- 화면은 계정·세션·센터·인자별 캐시를 쓴다. 시작·복귀·센터 전환·당겨서 갱신·변경 완료 때 해당 화면과 09·13~18·28 등 영향받은 조회를 갱신한다. 전환 전 응답은 폐기하고 해제·탈퇴·로그아웃 시 해당 범위를 비운다. 토큰·인증번호·전화번호·프로필·기기 토큰·동의 원문·전체 본문은 로그와 추적 정보에서 제외한다. 클라이언트 타입은 Spring의 OpenAPI 문서(springdoc)에서 생성한다(결정 기록 5절 순서 5).

### 타입 사전

- `u`는 UUID 문자열, `s`는 문자열, `b`는 boolean, `i`는 int32, `long`은 bigint의 십진 문자열, `d`는 YYYY-MM-DD, `z`는 오프셋 필수 RFC 3339 시각(응답 UTC Z), `T[]`는 배열이다. `a/b`는 둘 중 한 문자열이다. `?` 입력만 생략 또는 null을 허용하고 서버는 누락 자리에 명시적 null을 채운다. 출력 `?`는 키가 있고 null 가능하다. 별도 ‘선택 키’만 응답에서 빠질 수 있다. 나머지는 필수·비NULL이다. PATCH는 지정 키만 보내고 null·빈 패치는 거절한다. 알 수 없는 키·코드, 잘못된 날짜·범위, 집합의 중복·null 원소는 INVALID_INPUT이다.
- 날짜 기준은 Asia/Seoul, 오늘 D는 서버 판정 시각 t의 한국 날짜다. 권과 홀딩은 양끝 날짜 포함, 수업·조회 시각은 시작 포함 끝 제외다. `Range`는 `fromDate:d,untilDate:d`로 앞 날짜 < 뒤 날짜, 양쪽 한국 자정 기준이다. 수업일은 startsAt 기준이다. 입력 표에서 별칭 뒤 ?도 동일하게 선택값이다. 객체 필드는 쉼표로 구분한다. `d`의 마지막 표현 가능일 `9999-12-31`을 수업 시작일의 **배타 상한**으로 둔다. 한국 시각 `9999-12-31T00:00:00+09:00` 미만만 허용하므로 마지막 수업일 `9999-12-30`도 다음 날 자정까지 조회할 수 있다. 수강권 종료일은 `9999-12-31`까지 **포함**하며 19의 연장 후에도 이 범위여야 한다.
- 아래 별칭은 각각 u다. 배열은 표에 적은 복수형 이름을 사용한다.

| 별칭 | 키 | 별칭 | 키 | 별칭 | 키 |
|---|---|---|---|---|---|
| C | centerId | M | centerMemberId | J | joinRequestId |
| L | classId | K | classTypeId | B | bookingId |
| P | passId | H | holdId | G | announcementId |
| F | notificationId | V | deviceId | N | memberId |
| Q | commandId(서버 내부, 앱에 노출하지 않음) | R | requestId | A | adminId |
| U | authUserId | S | sessionId | termId | termId |

<a id="id-map"></a>

### REST 경로와 호출 ID 대응

전환 전의 혼합안(Supabase Auth 유지 + RPC와 HTTP 병행 + 조회부터 Spring 이전)은 폐기했다([전환 결정](spring-migration-decision.md) 2절). 화면 메서드·자료형·봉투·오류·정렬·R의 의미는 유지한다. 아래 표에서 회원 01~30·32·34·X1·X2, 관리자 AM1·AM2·Y3·[센터 직원 13개](#staff-accounts)·[센터 상세·생성·수정 3개](#platform-centers)·[정지·복구 2개](#center-status)·26·27·35~54·X3~X6과 승인 대기 건수, [Y1·Y2](#draft-q61)·[Y6·Y8](#draft-beta-order)·[Y9](#draft-q63)·[Y10](#proxy-hold), [Y7·39와 수업 템플릿 TM1~4](#center-settings), [앱 관리자 인증 앱 6개](#app-admin-otp), [앱 관리자 본인 기록 2개](#app-admin-history), 공통 X8을 구현했다. 이 밖의 경로는 제안이다. 접두 `/api/v1`과 3절의 인증 경로는 인증 단계(2026-12-20)에서, 02·03·32·34 경로와 A6은 회원 기준선 단계(2026-12-20)에서, 05~10과 X3·35·36·37·X4는 업무 기준선 1부 단계(2026-12-20)에서, 13·14·16·17·18·22~25와 40·41·45는 업무 기준선 2부 단계(2026-12-20)에서 아래 표의 경로 그대로 확정했다. 2026-12-21 V15에서 04·28·X1, V16에서 01 경로를, 2026-12-22 V26에서 X2 경로를, 2026-12-23 V31에서 42~44, V33에서 26·27·29·30·54, V34에서 39 경로를 표대로 확정했다. Y7과 TM1~4 경로는 V34, 앱 관리자 인증 앱 경로는 V35, 본인 기록 경로는 V36에서 새로 정했다. 13은 `day`, 16은 `fromDate`·`untilDate` 질의 값(YYYY-MM-DD)을 받는다. 변경 호출의 R은 본문 `requestId`이고 관리자 업무는 대상이 관리자 웹인 접근 토큰만 받는다. 센터 업무 호출은 `/api/v1/admin/centers/{centerId}` 아래에 둔다(아래 표의 `…`).

| ID | 경로 | ID | 경로 |
|---|---|---|---|
| X1 | GET `/api/v1/app-versions/{platform}` | 01 | POST `/api/v1/auth/phone-status` (번호는 본문) |
| 02 | GET `/api/v1/me/signup-status` | 03 | POST `/api/v1/me/signup` |
| 04 | PUT `/api/v1/me/profile` | X2 | GET `/api/v1/me` |
| 05 | GET `/api/v1/centers?query=` | 06 | POST `/api/v1/centers/{centerId}/join-requests` |
| 07 | POST `/api/v1/centers/{centerId}/join-requests/{joinRequestId}/cancel` | 08 | DELETE `/api/v1/centers/{centerId}/join-requests/{joinRequestId}` |
| 09 | GET `/api/v1/me/centers` | 10 | PUT `/api/v1/me/centers/order` |
| 11 | GET `/api/v1/centers/{centerId}/disconnect-preview` | 12 | POST `/api/v1/centers/{centerId}/disconnect` |
| 13 | GET `/api/v1/centers/{centerId}/classes?day=` | 14 | GET `/api/v1/classes/{classId}` |
| 15 | GET `/api/v1/centers/{centerId}/calendar?fromDate=&untilDate=` | 16 | GET `/api/v1/centers/{centerId}/my-bookings?fromDate=&untilDate=` |
| 17 | GET `/api/v1/centers/{centerId}/passes` | 18 | GET `/api/v1/passes/{passId}/history` |
| 19 | POST `/api/v1/passes/{passId}/holds` | 20 | POST `/api/v1/holds/{holdId}/cancel` |
| 21 | POST `/api/v1/holds/{holdId}/end` | 22 | POST `/api/v1/bookings` |
| 23 | POST `/api/v1/bookings/{bookingId}/cancel` | 24 | POST `/api/v1/waitlist` |
| 25 | POST `/api/v1/waitlist/{bookingId}/cancel` | 26 | GET `/api/v1/centers/{centerId}/announcements` |
| 27 | GET `/api/v1/centers/{centerId}/announcements/{announcementId}` | 28 | GET `/api/v1/me/notifications?centerId=` |
| 29 | POST `/api/v1/me/notifications/{notificationId}/read` | 30 | POST `/api/v1/me/notifications/read-all` |
| 31 | PUT `/api/v1/me/push-preferences` | 32 | PUT `/api/v1/me/devices` |
| 34 | DELETE `/api/v1/me` | X8 | POST `/api/v1/command-results/query` |
| X3 | GET `…/join-requests` | 35 | GET `…/join-requests/{joinRequestId}/link-candidates` |
| 36 | POST `…/join-requests/{joinRequestId}/approve` | 37 | POST `…/join-requests/{joinRequestId}/reject` |
| X4 | GET `…/join-requests/{joinRequestId}/link` | X5 | GET `…/members/{centerMemberId}` |
| 38 | POST `…/members/{centerMemberId}/disconnect` | 39 | PUT `…/settings` |
| 40 | POST `…/class-types` | 41 | POST `…/classes` |
| 42 | PATCH `…/classes/{classId}` | 43 | PUT `…/classes/{classId}/capacity` |
| 44 | POST `…/classes/{classId}/cancel` | X6 | GET `…/classes/{classId}/roster` |
| 45 | POST `…/passes` | 46 | POST `…/passes/{passId}/revoke` |
| 47 | PUT `…/passes/{passId}/end-date` | 48 | POST `…/passes/{passId}/use-adjustments` |
| 49 | POST `…/holds/{holdId}/cancel` | 50 | POST `…/bookings` |
| Y10 | POST `…/passes/{passId}/holds` | | |
| 51 | POST `…/bookings/{bookingId}/cancel` | 52 | POST `…/waitlist/{bookingId}/cancel` |
| 53 | PUT `…/bookings/{bookingId}/attendance` | 54 | POST `…/announcements` |
| 관리자 26 | GET `…/announcements` | 관리자 27 | GET `…/announcements/{announcementId}` |
| Y7 | GET `…/settings` | TM1 | GET `…/class-templates` |
| TM2 | POST `…/class-templates` | TM3 | PUT `…/class-templates/{classTemplateId}` |
| TM4 | POST `…/class-templates/{classTemplateId}/delete` | 공지 수정 | PUT `…/announcements/{announcementId}` |
| 공지 삭제 | POST `…/announcements/{announcementId}/delete` | | |

**바뀐·없어진 ID**. 아래 외의 ID는 의미가 그대로다.

| 전환 전 ID | 전환 후 | 근거 |
|---|---|---|
| A1~A6 (Supabase Auth SDK 메서드) | 같은 ID의 자체 인증 엔드포인트(3절) | 결정 D9·D10 |
| E1~E4 (종료 전용 Edge: 확인증·삭제 확인·local 종료·부재 확인) | **E1 로그아웃** 하나로 합침. E2~E4는 없어짐 | 로그아웃이 한 DB 거래다(결정 D9) |
| 33 remove_device | 앱이 따로 부르지 않음. E1이 같은 거래에서 실행 | 위와 같음 |
| E5 withdraw (탈퇴 Edge 실행) | 없어짐. 34가 한 거래로 탈퇴를 끝냄 | 동시성 단순화 결정 5 |
| E6·E7 (푸시 수신 Edge) | 같은 ID의 GET 엔드포인트(6절) | 결정 D1 |
| X7 process_command | 없어짐. 변경은 결과를 바로 반환 | 동시성 단순화 결정 1·2·6 |
| S1 예약 실행기, S4 탈퇴 Edge, S10 종료 Edge, S11 Spring 전용 진입점 | 없어짐 | 한 거래 실행, 완전 전환 |
| S2·S3·S5 | Spring `@Scheduled` + ShedLock 작업 | 결정 D11 |
| S6~S8 | Spring 발송 작업자 | 결정 D1·D11 |
| S9 | E6·E7이 부르는 서버 함수 | – |
| AM1·AM2·Y3 | [관리자 인증 8개 경로](#admin-auth), V35부터 [앱 관리자 인증 앱 6개](#app-admin-otp), V36부터 [본인 기록 2개](#app-admin-history) | 본인 인증·소속·기록 |
| AM3·AM6·AM-head·AM11-head·ST | [센터 직원 계정 13개 경로](#staff-accounts) | 계정·권한·이력 |
| AM3 상세·AM4·AM5 | [센터 상세·생성·수정 3개 경로](#platform-centers) | 앱 관리자 전용 |
| 센터 정지·복구 | [2개 경로](#center-status) | 앱 관리자 전용 |
| O1~O4 | 운영 전용. 웹에서는 위 센터 호출을 쓴다 | – |

화면 문서의 옛 줄 인용 대응은 [인용 대응표](spring-doc-revision-citations.md)에 있다.

<a id="command"></a>

## 2. 변경 한 번을 끝내는 법

**모든 즉시·변경 행에 마지막 R을 추가한다. 관리자의 센터 업무는 첫 인자 C도 추가한다.** 본인 인증과 고유 업무는 [개별 계약](#admin-auth)을 따른다. 이미 표시한 키는 한 번만 넣는다. 등록 호출에서 입력에 없는 C는 L·P·B·H의 부모에서 찾는다. 앱은 결과 확인용으로 선택 당시 C를 따로 보존한다. 본인 N·A·S, 잔여·차감·판정 시각은 보내지 않는다. 32·34·03과 모든 관리자 변경에는 아래 복구 예외를 우선한다.

| ID와 경로 | 허용 주체와 입력 | 성공 data와 다음 호출 |
|---|---|---|
| X8 get_command_result / [staff_result](#staff-accounts) | 회원·관리자, `operation:s,R,C?,input:object`. operation은 원 호출의 동작명, input은 원 업무 입력에서 R과 최상위 C만 뺀 객체다. 센터 업무는 원 C 필수, 전역은 null이다. | `{state:DONE,result:T}`, 공통 실패 봉투 또는 `{state:UNKNOWN}`. 접근 거절 시 중단한다. 탈퇴 제외 |

**요청 본문 크기** · 모든 호출의 본문은 1MB(1,048,576바이트)까지다. 넘으면 끝까지 받지 않고 400 INVALID_INPUT이다. 훨씬 큰 본문은 서버가 연결을 먼저 닫아 응답을 읽지 못할 수 있다.

04·센터 직원 변경과 X8의 `requestId`는 8-4-4-4-12 자리의 16진 UUID 문자열로 받는다. 대소문자를 구분하지 않으며 Base64·축약형·양끝 공백이 있는 값은 INVALID_INPUT이다.

X8의 403은 회원 동작에서 가입 미완료면 SIGNUP_INCOMPLETE, 권한이 없으면 ACCESS_DENIED다. 관리자 동작의 403은 ACCESS_DENIED만 반환한다.

1. 의사 한 번에 새 UUID R을 만들고 연타를 막는다. 어댑터가 완료까지 원 U·S와 주체(센터 직원은 당시 A 포함, 앱 관리자 자격 ID는 서버에서 확인), operation·R·C·정규화 전 원 입력을 보호한다. 서버 키는 (주체 종류, 주체 ID, operation, R)다. C·대상·옵션·NULL·UUID·날짜·UTC 시각·키 순서를 통일하고 집합은 정렬하되 10의 순열은 보존한다. t·세션·동적 기본값은 해시에서 뺀다. 단, 32와 그 X8은 검증한 S를 서버에서 해시에 포함한다. 같은 키의 다른 내용은 REQUEST_CONFLICT다.
2. 즉시와 변경 모두 최종 결과까지 한 거래이고 성공 data에 원 호출의 결과를 바로 담는다(동시성 단순화 결정 1·2·6). 전환 전의 ACCEPTED(Q) 응답과 X7 후속 실행, PENDING 상태는 없다. 판정 시각 t는 Spring이 주입한 `Clock`에서 DB 호출 전에 읽은 시각이다(사용자 결정 2026-12-20, 운영 서버 시계는 NTP로 맞추는 것을 전제). 잠금 대기로 처리가 늦어져도 t는 바뀌지 않는다.
3. `TEMPORARILY_UNAVAILABLE`(잠금 대기 초과·교착·직렬화 실패, V39 단계부터 요청의 DB 문장 10초 초과)은 효과가 없다. 이 응답을 받았다면 원인과 관계없이 거래가 되돌려진 것이므로, 앱은 같은 R·입력으로 짧은 간격을 두고 최대 2회 자동 재시도하며 재시도는 새 t로 판정된다(단순화 결정 4). 응답 자체를 받지 못했을 때만 X8로 먼저 확인한다. DONE이면 그 결과를 쓰고, 관리자 변경의 UNKNOWN은 재전송을 금지한다. 회원 변경의 UNKNOWN은 원 주체와 현재 권한이 모두 확인될 때만 같은 R·입력으로 재전송한다. 03 유실은 항상 02부터, 32는 원 S에서 X8로, 34는 3절 탈퇴 절차로만 복구한다. 결과는 코드와 현재 허용된 참조만 고정한다. 삭제된 J 등 참조가 제거된 성공은 `{}`도 허용한다. 현재 상태·잔여는 다시 읽는다.
4. 같은 센터의 요청은 센터 잠금을 먼저 얻은 순서로 처리되고 같은 순간에 들어온 요청의 순서는 보장하지 않는다([05 2절](05-database-functions.md#order)). HTTP 도착·화면 시각이 기준이 아니다. 최종 거절은 업무 효과를 롤백하고 일반 결과(04 문서의 25)도 남기지 않는다(사용자 결정 2026-12-20). 그래서 같은 R의 재전송은 기존 결과 없이 새 t로 다시 판정되고, 최종 거절된 호출의 X8은 UNKNOWN이다. 탈퇴와 시스템은 성공도 일반 결과를 만들지 않는다.

센터 관리자 변경의 X8은 현재 유효 A 범위만 본다. [앱 관리자 고유 업무](#staff-accounts)는 현재 37 자격 ID로 구분한다. 자격 재부여로 이 ID가 바뀌면 옛 결과를 승계하지 않는다. 48이 A1에서 성공한 뒤 응답이 끊기면 원 A를 확인한 직후에도 회수·재부여로 A2가 될 수 있다. 같은 U·C·R이라도 A2에서는 별도 키로 이중 조정된다. 서버가 재전송과 동시에 원 A 일치를 강제할 입력이 없으므로 UNKNOWN은 미실행의 증거가 아니다. 모든 관리자 변경에서 원 A를 따로 확인했어도 같은 R·새 R 모두 재전송하지 않는다. X8 재조회와 허용된 업무 조회(48은 X5의 잔여·이력), 운영 기록으로 원 처리 여부를 수동 확인한다. 확인 불가 시 미결로 둔다.

X8의 현재 접근 범위(사용자 결정 2026-12-21, V9 구현): V15의 04는 회원 본인의 전역 동작이다. `update_profile`과 원 R, C 생략 또는 null, `input:{name,birthDate,gender}`로 확인한다. 성공 결과는 `{memberId}`이며 승인·등록 여부와 무관하다. 06~08은 가입 완료 회원이면 되고 원 C가 필수다. 22~25는 원 호출처럼 C를 null로 보내고 L·B의 센터에 현재 등록이 있어야 한다. V11부터 22·24의 미노출 L은 과거 성공이 있어도 없는 L과 동일하게 ACCESS_DENIED다. 센터 계정의 동작에는 그 C의 현재 유효 A와 [원 업무 권한](#staff-business)이 필요하다. 12만 예외로 본인 키의 결과가 있으면 현재 등록이 없어도 `{state:DONE,result:{}}`이고, 결과가 없고 등록도 없으면 ACCESS_DENIED다. 그래서 12 성공 뒤 응답이 끊기면 X8 한 번으로 완료를 확정한다. 12의 결과가 있지만 입력이 다르면(해시 불일치) 현재 등록이 없어도 REQUEST_CONFLICT다. V10부터 19~21은 22~25처럼 C를 null로 보내고 P·H의 센터에 현재 등록이 있어야 하며(결과 `{holdId}`), 46~52는 관리자 동작 규칙을 따른다(42~44 `{classId}`, 46~48 `{passId}`, 49 `{holdId}`, 50~52 `{bookingId}`). 22~25·19~21에서 다른 회원의 B·P·H와 없는 대상은 모두 ACCESS_DENIED다. 참조는 이 범위 안에서만 나간다. 03·34와 모르는 동작은 INVALID_INPUT, 접근 토큰 대상(회원 앱·관리자 웹)과 동작의 주체 종류가 다르면 ACCESS_DENIED다. input 키는 camelCase이고 경로에 있던 키(예: bookingId, joinRequestId, centerMemberId)도 input에 넣는다. 결과 data는 원 호출의 성공 data(예: 22 `{bookingId}`, 10·12 `{}`, 32 `{deviceId}`)다.

### 공통 오류와 화면 처리

아래 공통 오류는 모든 관련 호출에 적용한다. 개별 표에서 **상태**는 STATE_CHANGED, **입력**은 INVALID_INPUT, **권한**은 ACCESS_DENIED, **권 오류**는 아래 PASS 계열이다. 업무 거절은 retryable=false다. 인증 엔드포인트는 잘못된 로그인·인증번호·발송(A1) 전 번호 점유·암호 규칙 위반을 INVALID_INPUT으로, 번호 변경(A6)의 점유와 이미 본인 번호인 경우, 인증번호 만료·시도 초과·발송 제한은 각각 구분되는 코드로 돌려준다(코드 이름은 아래 표의 인증 행, 인증 단계에서 확정). 수정·재확인한 새 동작에만 새 R을 쓴다. 후속 화살표는 현재 주체에게 허용되고 원 요청·화면이나 허용된 조회로 필수 인자를 확보한 경우에만 따른다. 권한 상실 시 해당 범위 조회를 중단한다. 회수·숨김·삭제 등으로 값이 없으면 확인된 오류 코드에 맞는 안내로 끝낸다. 식별자·수치를 추측하거나 다른 역할로 조회하지 않는다.

| HTTP 상태(결정 D12) | 코드와 판정 | 후속 |
|---|---|---|
| 401·403 | SESSION_INVALID 세션 없음(로그아웃·재사용 감지·탈퇴), SIGNUP_INCOMPLETE 가입 전, ACCESS_DENIED 다른 소유·역할·범위 | 3절의 미결 복구를 우선한다. 접근 토큰 만료면 A5로 한 번 갱신하고, 갱신도 세션 없음이면 해당 S만 정리하고 로그인으로 이동한다. SIGNUP_INCOMPLETE는 회원 업무를 막고 3절의 가입·찾기 목적과 단계에 따라 처리한다. 일반 비밀번호 로그인·복구에서 미완료면 이번 S만 종료(E1)하고 가입 첫 화면으로 이동한다. 접근 거절 시 회원은 허용된 09 등으로, 관리자는 권한이 남은 센터 화면으로 돌아간다. 서버 작업은 중단한다. |
| 400·409·403 | INVALID_INPUT 형식·제약(400), TERMS_CHANGED 현행 동의 불일치(409), REAUTH_REQUIRED 인증 근거 부족(403) | 필드 수정, W 재표시, 해당 인증 흐름 재개(34는 비밀번호 재확인, 서버 작업은 중단·운영 확인) |
| 429 | PHONE_STATUS_RATE_LIMITED 공개 가입 여부 조회(01) 전용 제한. retryable=true와 `Retry-After` 초를 반환한다 | 허용 시점까지 기다린다. 가입 여부를 추정하거나 발송을 자동으로 시도하지 않는다 |
| 400·409·429 | 인증: OTP_EXPIRED 인증번호 만료, OTP_ATTEMPTS_EXCEEDED 시도 초과(그 인증번호 무효), PASSWORD_REUSED 찾기에서 예전과 같은 비밀번호(400). NOT_REGISTERED 찾기 대상 계정 없음(409, 발송하지 않음. 발송 제한 검사를 통과한 요청에만 판정하고 거절도 제한에 센다). OTP_RATE_LIMITED 재전송 간격·번호별·IP별·전체 제한과 일일 상한(429, retryable=true, `Retry-After` 초). LOGIN_LOCKED 비밀번호 로그인(A3) 같은 번호 연속 5회 실패 뒤 15분·같은 IP 1시간 20회 실패, password-check 같은 세션 연속 5회 실패 뒤 15분(429, retryable=true, `Retry-After` 초. 번호의 가입 여부와 무관하게 같은 응답, 사용자 결정 2026-12-20) | 만료·시도 초과는 A1부터 다시, 같은 비밀번호는 다른 비밀번호 입력, 미가입은 가입 안내, 발송 제한은 허용 시점까지 대기. 로그인 잠금은 허용 시점까지 대기하거나 인증번호 로그인·비밀번호 찾기로 안내(잠금 중에도 가능) |
| 409 | PHONE_TAKEN 번호 변경(A6)의 인증번호는 맞지만 다른 계정이 그 번호를 쓰고 있음, PHONE_UNCHANGED 그 번호가 이미 본인 번호임(V26, retryable=false) | [번호 변경 결과](#phone-change-result)를 따른다 |
| 409 | STATE_CHANGED 선착·상태 변화, REQUEST_CONFLICT 키 재사용 오류(같은 R에 다른 입력) | 원 조회를 갱신하고 키 충돌은 원 요청부터 대조한다. |
| 409 | ANNOUNCEMENT_DELETED 센터가 지운 공지(27만, V38, retryable=false) | “삭제된 공지예요”를 보여 주고 26을 갱신한다. 알림 내역은 그대로 둔다 |
| 409 | NOT_OPEN 오픈 전, BOOKING_CLOSED 예약 마감, CLASS_FULL 만석, WAITLIST_CLOSED 대기 불가, TIME_CONFLICT 시간 중복 | 회원은 해당 날짜 13·대상 L의 14, 관리자 50의 시간 충돌은 X5(C,M)·X6(C,L) 재조회, 자동으로 대기나 다른 권을 선택하지 않는다. |
| 409 | PASS_REVOKED 회수, PASS_TYPE_MISMATCH 종류, PASS_EXPIRED 만료, PASS_OUT_OF_PERIOD 수업일 범위, PASS_ON_HOLD 홀딩, PASS_EXHAUSTED 잔여 부족 | 회원 22·24는 14·17, 19~21은 17, 관리자 50은 X5(C,M)·X6(C,L)에서 확인되는 값만 사유와 함께 표시 |
| 409 | CANCEL_CLOSED 취소 마감, CANCEL_LIMIT_EXCEEDED 한도 없음, HOLD_CONFLICT 일정·홀딩 충돌, HOLD_LIMIT_EXCEEDED 일수·횟수 부족 | 회원 23은 해당 L의 14·수업일 16·17, 홀딩 한도는 17, 홀딩 충돌은 5절의 기간별 조회 후 중지 |
| 500 | INTERNAL_ERROR 분류되지 않은 서버 오류(권한 오류 42501 포함. retryable=false) | 자동 반복 없이 운영 확인. 인증 단계에서 추가한 코드 |
| 503 | TEMPORARILY_UNAVAILABLE 통신 단절·시간 초과·잠금 대기 초과·일시 서버 실패 | retryable=true. 변경은 위 2절의 자동 재시도(최대 2회) 뒤 재시도 버튼과 지연을 사용한다. 429(속도 제한)는 허용 시점까지 기다린다. 응답 유실은 결과 확인부터(관리자 UNKNOWN은 조회만), 인증·로그아웃은 3절부터 복구한다. |

HTTP 2xx만 성공으로 보고 봉투의 ok도 함께 확인한다. 비2xx 응답도 본문에 유효한 실패 봉투가 있으면 그 code·retryable을 쓴다. 본문 누락·파싱 실패는 업무 거절로 만들지 않고 결과 불명으로 보류하며 일시 장애만 재시도한다. 모르는 전송 오류·잘못된 응답은 성공이나 미가입으로 해석하지 않는다. 스키마 불일치·불변식 오류는 자동 반복 없이 운영 확인한다. DB 오류 번호와 서버 예외 원문은 화면에 노출하지 않는다.

- 어댑터가 전송 전 타입·필수 키·허용 키·UUID·범위·집합을 검사한다. 잘못된 값은 로컬 INVALID_INPUT(false)이며 전송하지 않는다. 서버도 Bean Validation과 DB 함수에서 독립 검증한다. 잘못된 JSON·인자 누락/추가·UUID 변환 실패는 400 INVALID_INPUT이고 함수 진입 전이라 업무 결과가 없다. 계약에 맞는 요청에서 함수·시그니처가 맞지 않으면 배포 오류로 분리해 운영 확인한다.
- 전환 전의 PostgREST·Edge 오류 해석(PGRST202, FunctionsHttpError 등)은 없어졌다.
- 위 409의 수업·권·취소 코드 13개(NOT_OPEN~CANCEL_LIMIT_EXCEEDED)는 DB 함수가 전용 SQLSTATE(GA009~GA021, [이관 대응표](../../backend/docs/flyway-migration-map.md) V5 절)로 내고 Spring이 같은 이름의 코드와 HTTP 409로 바꾼다(업무 기준선 2부 V5). HOLD_CONFLICT·HOLD_LIMIT_EXCEEDED는 홀딩 쓰기 단계(V10)에서 GA022·GA023으로 더했고 둘 다 409다. ANNOUNCEMENT_DELETED는 V38의 GA025이고 409다.

<a id="auth"></a>

## 3. 시작·인증·프로필·종료

`Profile`은 `name:s,birthDate:d,gender:male/female`다. 공백뿐인 이름은 거절하고 생일은 한국 날짜로 만 14세 당일부터 가능하다. `Phone`의 HTTP 입력은 하이픈 없는 국내 010 뒤 8자리 문자열이다. 서버가 8210 뒤 8자리로 정규화하며 DB 저장과 프로필 번호 출력에는 이 형식을 쓴다. 센터 문의 번호는 일반 문자열이다. `Platform`은 ios/android다.

| ID와 이름 | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| X1 app_versions | 공개 직접 (platform:Platform) | platform:Platform,minimumBuild:i,latestBuild:i,storeUrl:s. 서버 입력은 플랫폼만 받는다. 앱이 최소 미만 차단, 최소 이상 최신 미만 안내, 최신 이상 진행을 판정한다. 행 누락은 503 TEMPORARILY_UNAVAILABLE로 재조회 → A5 |
| W terms | 공개 웹 (kind:service/privacy/center_share) | kind:같은 열거,version:s,effectiveAt:z,termId:u,documentUrl:s와 body:s. 적용 중인 최신본 확인 불가 시 동의 중지 → 03·06 |
| 01 is_registered | 공개 조회 (phone:Phone) | registered:b. 완료 계정만 true, 형식 오류는 입력. 번호별·IP별·전체 조회 제한 → A1 또는 A3 |
| 02 signup_status | 인증 조회 () | 번호 입력 없이 현재 세션 본인의 registered:b만 반환한다. 관리자 전용은 권한 → 신규 인증번호 확인·복구 분기는 아래 절차 적용 |
| 03 complete_signup | 인증 즉시 (Profile,termIds:u[],R) | N. 이 세션의 최근 인증번호 확인(10분)·확인된 번호·비밀번호 설정·가입 동의 두 종류·나이 확인(만 14세, 한국 날짜 기준 당일 허용). TERMS_CHANGED(409), REAUTH_REQUIRED, 번호 선점은 상태. 이미 가입한 계정은 같은 R·같은 입력이면 저장한 N, 새 R이면 기존 N(프로필을 덮지 않음), 같은 R에 다른 입력이면 REQUEST_CONFLICT → 성공 09, 유실 02, N 생성 전 거절은 결과 미기록 |
| 04 update_profile | 회원 즉시 (Profile) | N. R 필수, 세 필드 모두 교체. 이름 양끝 공백(U+00A0 등 유니코드 공백 포함)을 제거하고 내부 공백은 보존한다. 재전송·X8도 동일하게 정규화한다. 공백뿐인 이름·나이 위반은 입력. 활성 연결에만 즉시 반영 → X2 |
| X2 get_profile | 회원 조회 () | V26 구현. Profile,phone:Phone,loginMethod:phone. 본인의 현재 값만 준다. phone은 8210 뒤 8자리이고 loginMethod는 항상 phone이다. 센터 등록이 없거나 정지한 센터만 있어도 된다. 가입 전은 SIGNUP_INCOMPLETE, 관리자 토큰은 권한. V37부터 알림 설정 `pushEnabled:b,items:Pref[]`(Kind 표 순서로 종류별 한 번씩, 누락 설정 true)를 함께 준다 → 04·A3 |
| 34 request_withdrawal | 회원 변경 (R) | OK. 같은 세션의 최근 비밀번호 확인(5분)이 없으면 REAUTH_REQUIRED, 가입 미완료 계정은 SIGNUP_INCOMPLETE. R은 형식만 검사하고 기록하지 않는다(아래 탈퇴 절). 한 거래로 정리(등록 센터의 취소 마감 전 예약·대기 취소와 횟수 복구 포함, V6)와 계정·세션 삭제까지 끝낸다 → 로컬 정리·로그인 화면 |

W는 공개 약관 사이트 기준 GET `/terms/{kind}/current.json`으로 시작한다. 웹 서버는 해당 종류 중 effective_at ≤ 서버 현재 시각인 최신 한 건을 application/json `{kind:s,version:s,effective_at:z,term_id:u,document_url:s}`로 준다. document_url은 같은 사이트의 GET `/terms/{kind}/{term_id}.html`에 해당하는 불변 HTTPS 주소다. text/html 원문의 head에 kind·version·effective_at·term_id를 각각 같은 이름의 meta name과 content로 싣는다. 요청 종류·주소·네 값의 일치를 확인하고 effectiveAt·termId·documentUrl로 변환해 원문 HTML을 body로 준다. 누락·불일치·전송 실패면 동의를 막고 현행본부터 다시 읽는다. 03에는 표시한 [service, privacy]의 termId 두 개, 06에는 center_share의 termId만 보낸다. 서버는 t 기준으로 현행 여부를 재판정한다. W의 현행 후보는 버전 목록(manifest)에서 DB 등록을 확인해 확정(`confirmed: true`)했고 철회되지 않은 항목뿐이며, 선택 함수가 요청마다 effective_at ≤ 현재 시각인 최신 건을 고른다. 미래 시행 버전을 미리 게시해 두면 그 시각에 자동으로 현행이 된다. 해당 종류에 현행이 없으면 404 또는 503이고 앱은 동의를 막는다. 게시한 원문 HTML과 manifest 항목은 지우지 않는다. 확정 항목은 바꾸지 않고, 미확정 항목은 철회(`withdrawn_at`)와 확정만 허용한다. W와 DB 서버의 시계 차이로 시행 직후 생기는 짧은 불일치는 앱의 재조회로 해소한다. TERMS_CHANGED에 따른 재조회에는 횟수·간격 제한을 두고(값은 O1 설계 때 정함), 제한에 걸리면 동의를 중단하고 다시 시도하도록 안내한다([호스팅 결정](terms-site-hosting.md) 4.2·4.3).

**01의 공개 조회 제한(사용자 결정 2026-12-21)**. POST 본문으로 `{"phone":"01000000001"}`만 보낸다. 서버는 가입 여부를 판정하기 전에 번호별 1시간 5건·24시간 10건, IP별 1시간 20건, 전체 1분 60건·24시간 5000건을 검사한다(`gym.auth.phone-status` 기본값). 한도에 걸리면 가장 늦게 풀리는 창까지 남은 초를 올림해 429로 응답한다. 허용 건만 [36](04-table-specification.md#s36)에 집계한다. A1의 60초 간격은 적용하지 않으며 발송·로그인·세션에 영향을 주지 않는다.

### 회원 자체 인증 엔드포인트

A1~A6은 Spring의 자체 인증 엔드포인트다(결정 D9·D10, [01 9장](../foundation/01-tech-stack.md#가입-절차)). A1~A5·password-check 경로는 인증 단계(2026-12-20)에서, A6 경로는 회원 기준선 단계(2026-12-20)에서 아래 표대로 확정했다. 성공한 로그인의 `Login`은 `U,S,accessToken:s,refreshToken:s,expiresAt`(만료 시각은 Unix 초를 담은 JSON 정수 int64)다. 접근 토큰은 15분, 갱신 토큰은 30일이며 쓸 때마다 새 것으로 바뀐다. 신규 기기의 일반 로그인은 Login·02·09·X2에서 N을 받지 않는다. 앱은 U·S로 인증을 구분하며 N 귀속은 서버가 검사한다. 자격 증명은 보안 저장소에 분리한다. 새 비밀번호는 8자 이상 영문 대·소문자·숫자·특수문자를 모두 포함하고 확인 입력과 같아야 한다.

| ID와 경로 | 주체·입력 | 성공과 실패 분기 |
|---|---|---|
| A1 POST `/api/v1/auth/otp` | 공개 (phone:Phone,purpose:sign_in/reset/change_phone) | OK → A2. 가입은 sign_in, 찾기는 reset(계정이 없으면 발송하지 않음), 번호 변경은 현 세션 필요. 같은 번호 재전송 간격 60초, 유효 180초, 번호별·IP별·전체 제한과 일일 상한(결정 D10)에 걸리면 대기 |
| A2 POST `/api/v1/auth/otp/verify` | 인증번호 수신자 (phone:Phone,code:s,purpose) | sign_in·reset은 Login → 02. 확인 성공 때 번호의 계정이 없으면 만든다(인증 단계 확정). 6자리 문자열, 오입력·만료·시도 초과는 각 코드로 안내하고 재전송은 A1 |
| A3 POST `/api/v1/auth/login` | 공개 (phone:Phone,password:s) | Login → 02. 실패 확정 시 번호·비밀번호 구별 없이 재입력(INVALID_INPUT). 같은 번호로 연속 5회 실패하면 15분, 같은 IP의 실패가 1시간 20회면 창이 빌 때까지 LOGIN_LOCKED이고 잠금 중에는 맞는 비밀번호도 거절한다. 없는 번호도 같은 방식으로 세어 응답이 같다. 성공하면 그 번호의 연속 실패 수가 0이 된다(사용자 결정 2026-12-20). 서버는 비밀번호 비교 전에 시도를 예약해 실패로 세고, 판정 시각을 잠금을 잡은 뒤 먼저 예약된 행의 시각보다 이르지 않게 올리므로 동시에 보낸 요청도 15분 안의 비교가 번호별 5회, IP별 1시간 20회를 넘지 않는다(password-check도 세션별 5회, A1의 번호별·IP별 발송 제한도 같은 방식, [04 34·35](04-table-specification.md#s35)). password-check도 같은 세션에서 연속 5회 틀리면 15분 동안 그 세션만 LOGIN_LOCKED다. 본인 재확인(번호 변경·탈퇴 전)은 같은 세션의 POST `/api/v1/auth/password-check`(password:s) → OK로 하며 세션이 바뀌지 않는다(방식은 사용자 결정 2026-12-20, 경로는 인증 단계에서 확정). 번호 변경(A6)은 확인 뒤 10분, 탈퇴(34)는 5분 안에 해야 한다 |
| A4 PUT `/api/v1/auth/password` | 인증번호 확인 또는 재확인 세션 (password:s) | OK → 03 또는 09. 이 세션의 인증번호 확인 10분 안(가입·찾기) 또는 비밀번호 확인 10분 안(로그인 상태 변경: password-check 또는 비밀번호 로그인 뒤, 사용자 결정 2026-12-20)이어야 하고 둘 다 아니면 REAUTH_REQUIRED. 같은 비밀번호는 찾기 인증번호 근거일 때만 PASSWORD_REUSED로 거절하고 미완료 재가입·로그인 상태 변경에서는 성공 처리. 성공하면 같은 거래에서 그 계정의 다른 세션을 모두 지우고 이 세션은 유지한다 |
| A5 POST `/api/v1/auth/refresh` | 회원 앱 갱신 토큰 (refreshToken:s, 관리자 쿠키는 AM1-refresh 전용) | Login. 쓰인 토큰이 다시 오면 재사용으로 보고 그 세션을 지운 뒤 SESSION_INVALID. 앱 재시작·토큰 만료 때 이 호출로 세션을 복구·확인한다. 저장값만으로 권한 부여 금지 |
| A6 POST `/api/v1/auth/phone-change` | 재확인한 회원 (phone:Phone,code:s) | OK. A1(change_phone)으로 받은 새 번호의 인증번호를 확인하고 같은 거래에서 계정과 회원 번호를 바꾼다. 인증번호가 맞았는데 다른 계정(미완료 포함)이 그 번호를 쓰면 변경 중지(PHONE_TAKEN, 인증번호는 소진되지 않고 시도 횟수도 되돌림), 미완료 점유는 정리 후 재시도 안내. 이미 본인 번호면 인증번호를 보지 않고 PHONE_UNCHANGED. 비밀번호 확인 뒤 10분이 지났으면 REAUTH_REQUIRED(사용자 결정 2026-12-20, 인증번호 시도를 쓰지 않음). 인증번호 오입력·만료·시도 초과는 A2와 같은 코드. R은 받지 않고 응답 유실은 X2로 확인한다([결과별 처리](#phone-change-result)) |

- 가입은 W 두 원문·프로필·암호를 임시 확인하고 01이 false일 때만 A1 → A2 → 02다. 01 true면 발송 없이 로그인으로 보낸다. A2 전에 가입 목적을 보안 저장하고 성공한 Login과 함께 U·S별로 목적과 03 미시도 단계를 보존한다. 03 전송 직전에 전송 중으로 기록하고 결과 확정까지 유지한다. 03 미시도 중 02 true면 비밀번호 변경 없이 기가입 안내 후 이번 S만 종료(E1)하고 로그인 화면으로, false일 때만 A4 → 03이다. 관리자 계정·매핑이 있으면 신규 가입을 막는다. 경쟁 시 기존 본인 N을 반환하며 프로필을 덮지 않는다. 중단 뒤 미완료 비밀번호 로그인은 이번 S만 종료하고 약관부터 다시 받는다.
- 찾기는 01 false 또는 A1 중 미가입이 확정되면 “가입된 계정이 없어요” 안내 후 가입으로 이동한다. 새 S가 없으므로 종료하지 않는다. A2 뒤 02 false면 이번 S 종료 후 같은 안내를 한다. true만 A4로 진행하고 성공 시 이 폰 로그인은 유지한다. 같은 거래에서 그 계정의 다른 기기 세션은 모두 종료한다(사용자 결정 2026-12-20). 관리자 전용 거절은 이번 임시 S만 종료하고 가입·재설정을 모두 막는다. 장애는 미가입으로 바꾸지 않는다.
- 찾기 중 재시작·응답 유실은 A5로 같은 U·S의 유효성을 확인하고 02를 다시 읽는다. A5는 비밀번호 설정 시각이나 A4의 성공 여부를 반환하지 않는다. 유실 시 복구 경로는 9단계의 종료 후 찾기 재개 절차를 참고한다. 확인 전에는 A4 자동 반복·09 진입·32 등록을 막는다. 암호·인증번호는 저장하지 않는다.
- 일반 로그인은 A3 → 02 true → 09다. 일반 로그인 세션의 재시작은 A5 → 02 true → 09다. 가입 A2 직후 02 전이나 A4 뒤라도 03 미시도이고 02 true면 다른 폰에서 가입한 경우를 포함해 기가입 안내 후 이번 S만 종료하고 로그인 화면으로 보낸다. 가입 복구에서 03 전송 후 응답 유실로 완료를 확인하는 경우에만 02 true로 09에 들어가며 03을 반복하지 않는다. 두 경우 모두 02 false면 임시 입력을 폐기하고 이번 S를 종료한 뒤 약관·입력·인증번호부터 다시 시작한다. 목적·전송 여부·인증이 불명확하거나 장애가 있으면 추정하지 않고 복구 전까지 보류한다. 심사는 사전 가입 계정으로 로그인한다.
- 로그인 상태의 비밀번호 변경은 password-check(같은 세션) → 10분 안에 A4다. 성공하면 이 폰 로그인은 유지되고 같은 계정의 다른 폰은 다음 요청에서 SESSION_INVALID다(사용자 결정 2026-12-20).
- 번호 변경은 password-check(같은 세션) → 새 번호 01 false → A1(change_phone) → A6 → X2다. 세션이 바뀌지 않으므로 전환 전의 세션 교체 확인과 직전 S 종료가 필요 없다(사용자 결정 2026-12-20). 잠금 대기 초과는 TEMPORARILY_UNAVAILABLE이고 번호는 바뀌지 않았다. 전환 전의 번호 동기화 트리거와 HTTP 500 `unexpected_failure` 처리는 폐기했다.

<a id="phone-change-result"></a>

**번호 변경 결과와 앱의 처리(V26)**. 판정 순서는 세션 → 형식 → 최근 비밀번호 확인 → 이미 본인 번호 → 인증번호 → 점유다. 점유는 인증번호가 맞은 뒤에만 알린다. 완료 회원과 가입 미완료 계정의 점유는 구별하지 않는다.

| A6 결과 | 뜻 | 인증번호와 번호 | 앱의 처리 |
|---|---|---|---|
| 200 | 바뀜 | 소진, 변경 | X2로 새 번호를 보인다 |
| 400 INVALID_INPUT | 인증번호가 틀림. 받은 인증번호가 없거나 이미 쓴 것도 같다 | 쓸 수 있는 건이면 시도 +1. 번호 그대로 | 다시 입력하거나 새로 받는다 |
| 400 OTP_EXPIRED·OTP_ATTEMPTS_EXCEEDED | 만료, 시도 초과 | 그대로 | A1부터 다시 |
| 409 PHONE_TAKEN | 인증번호는 맞지만 다른 계정이 쓰는 번호 | 그대로(소진·시도 모두 되돌림) | 오입력으로 안내하지 않는다. 새 번호 입력으로 돌아가 나중에 다시 시도하거나 다른 번호를 쓰게 한다 |
| 409 PHONE_UNCHANGED | 이미 본인 번호 | 그대로 | 앞서 보낸 요청의 응답을 받지 못했다면 완료다. X2로 확인한다 |

이미 쓴 인증번호에 점유나 사용 사실을 답하면 시도 횟수를 세지 않는 자리에서 코드를 맞혀 볼 수 있다. 그래서 받은 것이 없는 경우와 같은 INVALID_INPUT을 쓴다. 같은 이유로 두 계정이 같은 인증번호를 동시에 보내면 한쪽만 바뀌고 다른 쪽은 INVALID_INPUT이다. 이때 다시 받기(A1)는 점유로 거절된다.

A6의 응답이 유실되면 다음 순서로 확인한다.

1. 새 번호와 인증번호를 메모리에 둔 채 X2를 부른다. 접근 토큰이 만료됐으면 A5로 갱신한 뒤 다시 부른다. A1이나 01로 판정하지 않는다. 둘 다 본인의 새 번호도 이미 쓰는 번호로 답한다.
2. X2의 phone이 새 번호(010을 8210으로 바꾼 값)와 같으면 완료다.
3. 이전 번호면 아직 처리 중이거나 도착하지 않은 것이다. 같은 번호와 인증번호로 A6을 다시 보낸다. 200과 PHONE_UNCHANGED는 완료이고 나머지는 위 표를 따른다. REAUTH_REQUIRED면 X2를 한 번 더 읽고, 그래도 이전 번호면 비밀번호부터 다시 확인한다.
4. 새 번호도 이전 번호도 아니면 다른 기기에서 또 바꾼 것이다. X2의 번호를 보이고 A6을 다시 보내지 않는다.
5. X2도 실패하면 결과를 단정하지 않고 X2만 다시 시도한다.

**세션 소멸**. 보호 요청의 401 SESSION_INVALID는 세션 소멸 외에도 접근 토큰 누락·만료·검증 실패 때 발생한다. 유효한 다른 앱의 토큰으로 보호 경로를 호출하면 403 ACCESS_DENIED다. 앱은 미결 절차(가입·찾기·탈퇴·32 결과 확인)를 먼저 복구하고, 미결이 없으면 원 요청의 U·S와 현재 U·S가 같을 때만 그 S의 로컬 인증·V 연결·캐시·표시된 알림과 로컬 알림 예약을 정리하고 로그인 화면으로 이동한다. 다르면 응답을 버린다. 접근 토큰 만료는 401로 오므로 A5로 한 번 갱신한 뒤 재시도한다. 통신 장애·응답 불명은 자료를 유지한 채 접근을 보류한다. 전환 전의 원 JWT 전용 `GET /auth/v1/user`와 `session_not_found`·`user_not_found` 판정, supabase-js 내부 동작 주의는 없어졌다.

### 로그아웃

| ID와 경로 | 인증·입력 | 반환과 다음 |
|---|---|---|
| E1 POST `/api/v1/auth/logout` | 종료할 세션의 접근 토큰 (V?,R) | OK. 회원은 같은 거래에서 33 remove_device(해당 N·S의 기기 전부와 발송 삭제, 인계된 V 보존, 실제 미등록만 V=null)와 세션 삭제를 커밋한다. 갱신 토큰도 함께 무효가 된다. 응답 유실 뒤 재전송이 SESSION_INVALID이면 완료로 본다(인증 단계 확정) → 로컬 정리·로그인 화면. 본문은 `{requestId:R,deviceId?:V}`이고, 그 세션에 등록된 기기가 있는데 V를 생략하면 STATE_CHANGED로 세션·기기를 모두 그대로 둔다(회원 기준선 단계 확정). 기기 처리는 회원 기준선 단계(V3)에서 같은 거래에 더했다. 로그아웃이 아닌 세션 삭제(갱신 토큰 재사용 감지·A4의 다른 세션 종료·탈퇴)도 그 세션의 기기를 같은 거래에서 지운다([04 23](04-table-specification.md)의 세션 FK). 기기 ID를 잃은 앱은 기기 등록(32)을 다시 호출해 ID를 받은 뒤 로그아웃한다 |

오프라인에서는 시작하지 않는다. 종료 의사를 저장한 때부터 재시작 후에도 대상 S의 일반 업무·푸시 표시·자동등록을 중지한다. 32 미확정이면 6절의 원 요청 확인을 먼저 끝낸다. E1 커밋 직후부터 그 S의 접근 토큰은 업무·등록·푸시가 모두 거절되고 갱신도 안 된다. 그 뒤에만 로컬 자료를 지운다. 다른 폰을 종료하지 않는다. 가입 전·관리자 전용 임시 로그인은 기기 처리 없이 세션만 지운다. 전환 전의 E1 확인증·E2 삭제 확인·E3 Auth local 종료·E4 부재 확인과 세션 교체(S1 → S2 → S3) 종료 절차는 없어졌다.

### 탈퇴

탈퇴는 안내·확인 → password-check(같은 세션) → 별도 R로 34다. 34는 한 거래에서 회원 정리와 계정·세션 삭제를 끝낸다(동시성 단순화 결정 5). 성공·거절 모두 일반 결과를 기록하지 않고 X8을 쓰지 않는다. 응답이 끊기면 같은 요청을 다시 보낸다. 이미 끝났으면 세션이 없어 SESSION_INVALID이고, 이때 앱은 01(번호)이 false인지 확인해 탈퇴 완료로 판정한다(제안안. 01의 429나 장애는 false로 간주하지 않는다). 불명확하면 운영 확인한다. 성공 시 모든 폰 접근이 차단되고 커밋 직후부터 같은 번호로 새 U·N 가입이 가능하다. 같은 거래에서 등록 중이던 센터마다 취소 마감 전 예약은 취소·횟수 복구, 대기는 종료하고 빈자리는 다음 대기자에게 넘긴다. 취소 마감이 지난 예약은 남는다([05 5절](05-database-functions.md#link) 해제와 탈퇴). 공개 01은 회원 존재 여부만 반환하며 탈퇴 이력을 노출하지 않는다. 전환 전의 E5 실행, S1 서명 복구(withdraw-recovery), S5 Auth 삭제 재시도와 그동안의 가입 차단은 없어졌다.

<a id="center"></a>

## 4. 센터 선택과 신청

`Center`는 `C,name:s,address:s,phone:s,openingHours:s,description:s`다. `Card`는 `J,C,name:s,status:pending/rejected`, `Slot`은 `B,L,title:s,startsAt:z,endsAt:z,status:confirmed/waiting`이다. 정지한 센터의 동작은 [V25](#center-status)를 따른다.

| ID와 함수 | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| 05 search_centers | 회원 조회 (query:s?) | `{Center,status:none/pending/rejected/active,canRequestJoin:b}[]`. V24부터 최고 관리자를 한 번이라도 발급한 센터만. 센터명 부분 일치, 초기 생략 시 전체(대규모 전환은 1절), name·C순. 상세도 이 값 사용 → W·06 |
| 06 request_join | 회원 변경 (C,termId:u) | J. V24부터 최고 관리자 미발급 C는 없는 센터와 같은 ACCESS_DENIED. V25부터 정지 C는 STATE_CHANGED. 현행 center_share 아니면 TERMS_CHANGED, active·pending 중복은 상태. 새 신청 성공 때만 이전 거절 카드 종료 → 09 |
| 07 cancel_join | 회원 변경 (C,J) | OK. 본인 pending만, 승인 선착은 상태 → 09 |
| 08 delete_rejected_join | 회원 변경 (C,J) | OK. 표시 중인 본인 rejected만, 숨긴 건은 상태 → 09 |
| 09 list_my_centers | 회원 조회 () | `active:{Center,hasUnread:b,canBrowseClasses:b,canReadAnnouncements:b,canBook:b,canManageHolds:b,canDisconnect:b}[],requests:{Card,canCancelRequest:b,canDeleteRequest:b,canRequestAgain:b}[],globalUnread:b,today:d`. today는 이 조회의 D이며 active가 없어도 반환한다. MY-02 진입·복귀 시 갱신 → 16. active 표시 순, 카드는 신청 최신순·J. 첫 active 기본, 없으면 센터 없음 → 05·17·28 |
| 10 reorder_centers | 회원 즉시 (centerIds:u[]) | OK. 현재 active 전체 순열, 누락·추가 승인 시 상태 → 09 |
| 11 preview_disconnect | 등록 조회 (C) | `cancel:Slot[],endWait:Slot[],keep:Slot[],cancelCount:i,waitCount:i,keepCount:i,refundUses:i,canRequestAgain:b`. 시작·L순, 각 배열 길이와 횟수제 복구 합 → 확인 후 12 |
| 12 disconnect_center | 등록 변경 (C) | OK. 실행 시 active와 마감 재검사, 종료 경합은 상태 또는 권한. 유실은 X8(disconnect_center,R,C,{})로 확인하고 결과가 있으면 등록 없이 DONE(2절, 사용자 결정 2026-12-21) → 캐시 제거·09·28 |

07·08은 해당 신청과 동의 및 결과 참조를 지운다. 과거 승인·표시 종료 거절은 복원하지 않으며 독립 알림은 유지한다. 11은 예상치다. keep은 t < startsAt이고 t ≥ cancelClosesAt인 남은 확정만 집계한다. 시작한 과거 기록은 유지하되 건수에서 뺀다. 확인창은 취소·대기 종료·복구 횟수와 유지 일정·미참석 시 결석·기간과 홀딩 지속을 구분한다. 12·38·탈퇴는 마감 전 확정만 한도 소비 없이 복구하고 유효 대기는 종료한다. 마감 후 확정은 유지하고 마감 대기는 정리한다. 기간·홀딩은 계속 흐른다. 해제 당사자 건별 알림을 억제하고 38만 요약 한 건을 보낸다.

<a id="class"></a>

## 5. 수업·예약·수강권

### 응답 자료형

아래 행의 이름은 객체 타입이다. 다른 타입 이름을 그대로 쓰면 그 필드를 펼친다.

| 이름 | 필드 |
|---|---|
| Lesson | `L,K,classTypeName:s,title:s,description:s,instructorName:s,startsAt:z,endsAt:z,capacity:i,waitCapacity:i,opensAt:z,bookingClosesAt:z,cancelClosesAt:z,remindAt:z,cancelledAt:z?` |
| Mine | `B,status:confirmed/waiting,rank:i?,attendance:present/absent?`. 순위는 유효 대기만, 출석 null은 확인 전 |
| Choice | `P,name:s,startsOn:d,endsOn:d,remainingUses:i?,cancelsLeft:i?,eligible:b,reasons:s[],blockedHold:{startsOn:d,effectiveEnd:d}?,afterBooking:i?`. 사유는 2절 PASS 열거 순으로 중복 없는 권 오류 코드, 예상 잔여는 적격 횟수제 확정 때만 숫자 |
| ClassCard | `Lesson,confirmedCount:i,waitingCount:i,mine:Mine?,conflictTitles:s[],action:s,choices:Choice[]` |
| Detail | `ClassCard,asOf:z,bookingClosed:b,cancelClosed:b,selectedPassId:u?,usedPassName:s?,waitingPass:{kind:count/unlimited,remainingUses:i?,cancelLimit:i?,cancelsLeft:i?,afterBooking:i?}?,cancelBlock:s?,canRebook:b`. asOf는 서버 조회 판정 시각이다. 두 마감 값은 각각 asOf ≥ 해당 마감이다. selectedPassId는 선택 기본값 또는 사용 권 ID, 없으면 null. 지난 회수권은 ID 없이 이름만. cancelBlock은 본인 확정 시 cancelClosed이면 CANCEL_CLOSED, 그 외 취소 잔여 0이면 CANCEL_LIMIT_EXCEEDED, 나머지는 null이다. 지난 회수권은 한도를 노출하지 않는다. canRebook은 취소 후 예약 마감 전인지 나타낸다. asOf는 t, 본인 예약의 실제 P는 DB 17, waitingPass의 원값은 그 P의 DB 14에서 가져온다. V25부터 `canCancelBooking:b,canCancelWait:b,canAutoConfirm:b`도 준다([참인 조건](#center-status)). |
| Hold | `H,startsOn:d,requestedEnd:d,effectiveEnd:d,status:scheduled/ongoing/ended/ended_early/cancelled`. 취소·조기 종료 여부 우선, 나머지는 적용 기간 기준. ended_early도 effectiveEnd 당일까지 제한 |
| PassBase | `P,name:s,kind:count/unlimited,startsOn:d,endsOn:d,totalUses:i?,remainingUses:i?,cancelLimit:i?,cancelsLeft:i?,holdDaysLimit:i,holdDaysLeft:i,holdCountLimit:i,holdsLeft:i,classTypeIds:u[],holds:Hold[]`. 홀딩 시작·H순. 무제한권 전체·잔여 null, 취소 무제한 한도·잔여 null |
| Entry | `kind:debit/refund/adjust,createdAt:z,delta:i,lesson:{title:s,startsAt:z,endsAt:z}?`. 조정은 수업 없이 ‘센터 조정’, 미노출은 수업 null. 관리자 설명·타인 정보 제외 |
| Pass | `PassBase,status:on_hold/upcoming/exhausted/active,history:Entry[]`. 상태는 열거 순 첫 일치 |
| Schedule | `Slot,attendance:present/absent?,period:upcoming/past`. 서버가 16의 t < startsAt이면 upcoming, 시작 정각부터 past로 판정 |

| ID와 함수 | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| 13 list_classes | 등록 조회 (C,day:d) | ClassCard[]. 해당 일 노출 회차 startsAt·L순 → 14 |
| 14 get_class_options | 등록 조회 (L) | Detail. 만석·지난 회차 포함, 미노출은 권한 → 신규 22·24, 본인 확정 23, 유효 대기 25 |
| 15 get_calendar | 등록 조회 (C,Range) | `{day:d,marks:s[]}[]`. 날짜순, 표시 있는 날만 present·absent·confirmed·waiting 순으로 각 한 번, 네 가지면 waiting 제외 → 13·16 |
| 16 list_my_bookings | 등록 조회 (C,Range) | Schedule[]. 본인 확정·유효 대기만 시작·L순, 취소 제외. MY-02는 새 기기 직행을 포함해 진입·복귀마다 먼저 09를 갱신한다. 선택한 active C와 응답의 today를 써서 `fromDate=today,untilDate=9999-12-31`로 요청하고 서버의 period가 upcoming인 항목만 표시한다. 폰 날짜·시각이나 이전 D로 대체하지 않는다. today가 상한이면 조회 없이 예정 없음으로 표시한다. 월말·첫 빈 구간에서 끊지 않는다 → 14 |
| 17 list_passes | 등록 조회 (C) | `{passes:Pass[],manageableHolds:{P,H,startsOn:d,requestedEnd:d,effectiveEnd:d,status:scheduled/ongoing}[]}`. 표시 카드만 사용 중 우선 후 endsOn·P순 → 18·19. 관리용 홀딩은 startsOn·H순 → 20·21 |
| 18 get_pass_history | 등록 조회 (P) | Entry[]. 17의 passes 각 항목의 history와 같이 entry_no 역순. 회수·타인 권한 거절 → 17 |
| 19 create_hold | 등록 변경 (P,startsOn:d,requestedEnd:d) | H. 미취소 effectiveEnd ≥ D이면 HOLD_CONFLICT, 기간 위반·연장 후 종료일 상한 초과는 INVALID_INPUT, HOLD_LIMIT_EXCEEDED → 17, HOLD_CONFLICT → 17·신청 기간 16 후 필요시 L별 14 |
| 20 cancel_hold | 등록 변경 (H) | H. 시작 전만, 이후 상태, 단축 충돌 HOLD_CONFLICT → 17·단축 제외 기간을 알면 16 후 필요시 L별 14 |
| 21 end_hold | 등록 변경 (H) | H. 진행 중 1회만, 당일도 재종료는 상태, 단축 충돌 HOLD_CONFLICT → 17·단축 제외 기간을 알면 16 후 필요시 L별 14 |
| 22 book_class | 등록 변경 (L,P) | B. 신규 확정·차감, CLASS_FULL → 14·16·17 |
| 23 cancel_booking | 등록 변경 (B) | B. 본인 confirmed만, 상태·CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED → 해당 수업일 13·16, 14·17, 복구 성공 시 확인된 미회수 P로 18 |
| 24 join_waitlist | 등록 변경 (L,P) | B. 만석 미만은 상태, 대기 불가 WAITLIST_CLOSED → 14·16 |
| 25 cancel_wait | 등록 변경 (B) | B. 14에서 확인한 본인 유효 waiting만, 17 노출·잔여·취소 한도 무관, 승격 선착은 상태 → 14·16 |

**카드 판정**은 [02 4.4절](../foundation/02-requirements.md)의 첫 일치다. action은 순서대로 cancelled(폐강), 시작한 본인 확정의 present/absent/unchecked, finished(끝난 미예약), confirmed, waiting, not_open, booking_closed, conflict, waitlist_closed(만석이며 대기 불가), need_pass, join_waitlist, book이다. 카드 상세는 항상 열 수 있다. 충돌 제목은 시작·L순이다. 마감 waiting은 인원·순위·충돌에서 제외한다. 순위는 앞선 유효 대기 수+1이다. 타인의 원순번·B·M은 내려주지 않는다.

예약·대기 중에는 choices를 비우고 상세에서 사용 권을 보여준다. 그 외에는 미만료 표시 권을 시작 전까지 포함해 endsOn·P순으로 주고 첫 적격을 선택한다. 시작 전에는 수업일이 사용기간 안이어도 PASS_OUT_OF_PERIOD로 선택을 막는다. PASS_ON_HOLD이면 blockedHold에 수업일을 포함하는 미취소 홀딩의 실제 양끝 날짜를 담고 나머지는 null이다. 불가한 권은 선택을 막고 기간·홀딩 구간·잔여 중 해당 부분을 빨간색으로 표시하며 사유를 함께 적는다. PASS_TYPE_MISMATCH는 Choice의 reasons로 판정하고 “이 수업에 쓸 수 없는 수강권이에요” 문구 자체를 빨간색으로 표시한다. 22의 앱 성공에는 B 외에 최신 조회로 확인한 `status:confirmed,remainingUses:i?,cancelsLeft:i?` 세 키를 함께 보충할 수 있다. 세 키는 선택 키이며 재조회 실패·상태 변경 때 B만 유지한다.

- 14는 본인 확정·유효 대기에 choices=[]와 usedPassName을 준다. 미회수권은 selectedPassId에 실제 P를 준다. 본인 확정에서 17의 passes에 표시되는 권은 같은 C·P로 종류·잔여·취소 한도와 잔여를 보충해 취소 마감과 함께 표시한다. 무제한 취소는 ‘제한 없음’이다. 17에서 숨겨져도 14의 본인 일정과 허용된 사용권 이름은 읽을 수 있다. 지난 확정도 동일하며 지난 회수권의 권 정보는 이름만 허용한다(selectedPassId=null, 17·18 보충 금지). 없는 수치를 추정하지 않는다.
- waitingPass는 본인 유효 대기의 미회수 사용 권에만 같은 조회 시점의 값을 담고 그 외에는 null이다. 17에서 숨겨져도 14만으로 사용 권 이름·현재 잔여·승격 후 예상 잔여·취소 잔여와 취소 마감을 표시한다. 횟수제는 remainingUses가 양수면 afterBooking은 1을 뺀 값(0 포함), 잔여 0이면 현재 0회와 예상 ‘해당 없음’(null)을 표시한다. 무제한권은 둘 다 null로 ‘무제한’이다. 취소 한도와 잔여가 모두 null이면 ‘제한 없음’, 숫자 0은 ‘0회’다. 예상값은 승격을 보장하지 않으며 취소 잔여는 25에 쓰지 않는다.
- 제출 직전 14를 갱신하고 B·상태·선택 P 변경 시 다시 확인받는다. 25는 같은 본인 B가 여전히 유효 대기이면 17과 결합 없이 제출한다. 승격되면 14·16을 갱신하고 자동으로 23을 호출하지 않는다. 신규 22·24는 Choice의 afterBooking·cancelsLeft를 보여주며 대기는 즉시 차감하지 않는다. 23의 복구·한도 안내는 표시 권과 대조한다. 신규 선택이나 취소 가능한 확정에서 필요한 권 누락, 공통 값 또는 cancelBlock과 취소 잔여 불일치 시 제출을 멈추고 14·17을 다시 읽는다. 지난 확정의 읽기와 마감 사유 표시는 이 대조를 기다리지 않는다.
- 신규 22·24에서 선택 권의 cancelsLeft=0 또는 cancelClosed=true면 “이 예약은 앱에서 취소할 수 없어요”를 표시한다. 이 경고가 25를 막지는 않는다. 확정은 cancelBlock으로 23을 비활성화하고 이유를 표시한다. bookingClosed이면 canRebook=false다. 폰 시각으로 마감을 계산하지 않으며 최종 판정은 서버 판정 시각 t로 다시 한다.

**예약 검사**는 22·24·50과 자동 승격에 공통이다. active·소유·센터·노출·미폐강을 확인하고 같은 M·L 중복은 상태, 같은 M의 확정·유효 대기와 `기존 시작 < 새 종료 && 새 시작 < 기존 종료`이면 TIME_CONFLICT다. 변경하는 자기 대기는 제외한다. 타 센터·끝점 접촉은 허용한다. 회수·종류·수업일 기간·홀딩·잔여를 검사해 권 오류를 준다. 오늘이 시작일 전이면 PASS_OUT_OF_PERIOD다. 기존 대기는 승격 시 이 조건을 검사해 부적격이면 expired/ineligible로 종료한다. 확정 건은 소급 취소하지 않는다. 회원 신규는 opensAt 전 NOT_OPEN, bookingClosesAt 이상 BOOKING_CLOSED다. 확정 수 ≥ 정원이면 만석이다. 대기는 만석이고 취소 마감 전이며 대기 정원이 남아야 한다.

24는 차감·알림 없이 순번을 부여한다. 25는 복구·알림이 없다. 23은 취소 마감 미만이며 취소 잔여가 null 또는 양수여야 한다. 확인창에서 횟수제 1회 복구, 유한 취소 한도 1회 소비, 예약 마감 뒤 재예약 불가를 안내한다. 대기 시 자동 확정과 차감을 안내한다. 취소 후 재신청은 새 B다. 다른 취소 원인은 한도를 쓰지 않는다.

**자동 승격**은 빈자리 발생 거래와 센터 복구 거래 안에서만 한다. V25부터 [정지 중](#center-status)에는 승격을 멈춘다. 일괄 정리는 대상 대기 전체 종료 → 확정 취소·원권 복구 → 시작·L순 승격이다. 별개 요청은 먼저 센터 잠금을 얻은 순이다. 취소 마감 전이면 예약 마감 뒤에도 가능하다. 폐강·만석이면 멈춘다. 대기 순서대로 자격을 다시 검사해 탈락자는 expired와 wait_ended, 적격자는 같은 B의 confirmed와 차감·promoted를 남긴다. 검사 장애는 거래 전체를 되돌린다.

**권과 홀딩**은 [05 7절](05-database-functions.md#pass)을 따른다. 횟수제만 확정 시 1회 차감한다. 잔여 0이고 미래 확정이 없을 때 0이 된 날과 마지막 유효 확정 시작일 중 늦은 날부터 소진이다. 복구하면 재계산한다. 17의 passes는 시작 전부터 종료일 당일까지 소진 후 경과일과 무관하게 표시한다. 종료일 다음 날부터는 잔여가 있어도 숨긴다. 기존 확정·대기 상태는 그대로다.

17의 manageableHolds는 카드 노출과 독립적으로 해당 C의 등록 회원 본인 미회수 P에 남은 예정·진행 홀딩만 반환한다. 취소·종료·조기 종료는 제외한다. 새 기기도 수강권 탭의 홀딩 관리에서 이 목록으로 예정이면 20(H), 진행 중이면 21(H)에 진입한다. 카드와 중복된 H는 한 번만 표시한다. 숨긴 카드의 이름·잔여·이력은 보충하지 않고 관리 목록으로 카드나 예약 선택지를 복원하지 않는다. DB 14·16과 조회 D로 판정한다.

19~21 모두 회수 시 PASS_REVOKED다. 19는 max(D,권 시작) ≤ 시작 ≤ 신청 종료 ≤ 연장 전 종료다. 양끝 포함 일수 h를 구해 실행 시 변경 전 `h ≤ 9999-12-31 − 현재 권 종료일`(일수 차)을 검사한다. 초과하면 INVALID_INPUT으로 거절하고 홀딩·권 종료일·잔여 일수와 횟수·이력을 모두 그대로 둔다. 모든 검사에 성공해야 h일과 1회를 사용하고 h일 연장한다. 미취소 홀딩 중 effectiveEnd ≥ D인 건이 하나라도 있거나 해당 구간에 그 권의 확정·유효 대기(오늘 이미 시작한 건 포함)가 있으면 거절한다. 당일 조기 종료도 19는 HOLD_CONFLICT다. 이미 취소·조기 종료한 건의 20·21·49 재처리는 STATE_CHANGED다. 20은 h일·1회, 21은 신청 종료−D일만 복구해 현재 종료일에서 그만큼 뺀다. 조기 종료일도 제한하고 내일부터 이용한다. 새 종료일 밖 예약·대기가 남으면 전부 거절한다.

회원의 HOLD_CONFLICT는 17로 기존 홀딩을 확인한다. 19는 신청 시작부터 신청 종료 다음 날 미만, 20·21은 현재 권 종료일과 복구 일수를 확인할 수 있을 때 새 권 종료일 다음 날부터 기존 종료일 다음 날 미만을 16으로 조회한다. 마지막 포함일이 9999-12-31이면 다음 날을 계산하지 않고 1절 상한에서 자른다. 빈 범위는 조회하지 않는다. 필요한 경우에만 16에서 얻은 L별로 14의 본인 B·selectedPassId를 대조해 같은 P의 충돌 일정에 먼저 취소를 안내한다. 오늘 이미 시작한 수업이면 내일부터 신청하도록 안내한다. 자동 취소하지 않는다. 아래 숨긴 권 안내 외에 기간·L·사용 P를 확인할 수 없으면 해당 조회나 일정 지목 없이 코드만 안내한다.

숨긴 P의 20·21에서 HOLD_CONFLICT가 발생하고 단축 범위를 모르면 “줄어드는 기간의 예약이나 대기를 먼저 취소해 주세요”라고 안내한다. MY-02 전체 예정 목록(16)에서 회원이 고른 수업의 14로 본인 B·selectedPassId와 관리 목록의 P를 대조한다. 같은 권의 유효 대기는 회원이 선택해 25로 취소할 수 있다. 단축 범위가 확인되지 않으면 특정 대기를 충돌 원인으로 단정하지 않는다.

<a id="push"></a>

## 6. 공지·알림·기기

<a id="notice-text"></a>

**알림 문구(2026-12-23 확정, V39 구현)** · 이미 저장된 알림의 글은 고치지 않는다. 앱은 저장된 제목과 본문을 그대로 보여 준다. 푸시도 같은 행을 읽는다.

| 종류 | 제목 | 본문 예 |
|---|---|---|
| booked | 예약 확정 | 1월 14일 (목) 19:00 필라테스 예약이 확정됐어요. |
| promoted | 대기 예약 확정 | 1월 14일 (목) 19:00 필라테스 대기가 예약으로 바뀌었어요. |
| booking_cancelled | 예약 취소 | 1월 14일 (목) 19:00 필라테스 예약이 취소됐어요. |
| class_reminder | 수업 시작 전 알림 | 1월 14일 (목) 19:00 필라테스 수업이 있어요. |
| pass_expiring | 수강권 만료 임박 | 10회권은 3월 31일까지 쓸 수 있어요. |
| pass_issued | 새 수강권 | 10회권이 등록됐어요. 1월 14일~3월 31일(10회) |
| pass_issued(기간권) | 새 수강권 | 1개월 자유권이 등록됐어요. 1월 14일~2월 13일(횟수 제한 없음) |
| pass_changed(회수) | 수강권 변경 | 10회권이 회수됐어요. 예약 1건 취소, 대기 1건 종료 |
| pass_changed(종료일) | 수강권 변경 | 10회권 종료일이 바뀌었어요. 3월 31일 → 4월 5일 |
| pass_changed(횟수) | 수강권 변경 | 10회권 횟수가 바뀌었어요. 남은 횟수 5회 → 7회 |
| pass_changed(홀딩 취소) | 수강권 변경 | 10회권 홀딩이 취소됐어요. 종료일 4월 5일 → 3월 31일 |

- **정리 내용** · 종료일 변경이나 홀딩 취소로 예약·대기가 정리되면 끝에 “, 예약 1건 취소, 대기 1건 종료”를 붙인다. 0건은 쓰지 않는다. 정리된 홀딩, 복구 횟수, 남은 예약 수는 쓰지 않으며 17의 홀딩·잔여와 16의 예약에서 본다.
- **날짜** · 수강권의 날짜는 올해가 아닐 때만 연도를 쓰고, 뒤 날짜는 앞 날짜와 연도가 다를 때만 쓴다. 예: “12월 30일 → 2028년 1월 3일”. 수업 알림은 요일이 있어 연도를 쓰지 않는다. 시작일과 종료일이 같은 수강권은 “1월 14일 하루(1회)”로 쓴다.
- **조사** · 이름의 끝 글자 받침에 맞춘다. 숫자나 영문으로 끝나면 “이(가)”, “은(는)”이다.
- **길이** · 60자를 넘으면 이름만 “…”로 줄여 날짜와 결과를 남긴다. 이름은 줄임표를 포함해 일곱 글자까지 남기므로 연도가 여러 번 나오면 60자를 넘을 수 있다.

`Notice`는 `G,title:s,isPinned:b,publishedAt:z`다. `Pref`는 `kind:Kind,enabled:b`, `Push`는 `F,C,kind:Kind,title:s,body:s,registrationResult:approved/rejected?,classId:u?,classDate:d?,passId:u?,announcementId:u?`다. 아래 종류별 관련 필드만 채우며 나머지는 null이다. E6·E7 전용 `Delivery`는 `Push,pushBefore:z?`다. 앱은 응답을 요청 당시 U·S·V에 묶어 처리한다. `Notification`은 `Push,createdAt:z,readAt:z?`다. 읽기 전 readAt은 null이다.

| Kind 12종 | 원인과 이동 |
|---|---|
| registration, disconnected | 등록 결과는 registrationResult를 담는다. 승인 시 해당 홈, 거절·관리자 해제는 센터 전환 없이 내역만 연다. disconnected 본문은 실제 취소 일정·복구 횟수, 종료 대기와 마감 후 유지 일정·건수를 분리한다. J·동의·후보 정보 없음 |
| booked, promoted, booking_cancelled, wait_ended, class_cancelled, class_reminder | 직접·대리 확정, 자동 승격, 확정 취소, 대기 종료, 폐강, 시작 전. L·당시 classDate로 13 이동. V31부터 폐강은 제목 “수업 폐강”, 본문 “1월 14일 필라테스 수업이 폐강됐어요.”이고 대기 종료는 제목 “대기 종료”, 본문 “1월 14일 필라테스 대기가 끝났어요.”다. 나머지는 [V39의 문장](#notice-text)이다. 끝난 수업의 대리 예약·취소는 제목이 “지난 수업 기록이 추가됐어요”, “지난 수업 기록이 취소됐어요”다. 이미 보낸 알림은 바꾸지 않는다 |
| pass_issued, pass_changed, pass_expiring | 발급·변경·만료 5일 전. P를 참조하고 17로 이동한다. 회수로 숨겨지면 상세를 열지 않는다. 본문은 [아래](#notice-text)에 있다 |
| announcement | 게시할 때 등록 중 회원에게 한 건. V33부터 제목 “새 공지”, 본문은 공지 제목이다. 60자를 넘으면 앞 59자와 “…”만 쓴다. 공지를 고치거나 지워도 받은 알림은 그대로다(V38). G로 27 이동하고, 지워진 공지면 ANNOUNCEMENT_DELETED다 |

| ID와 이름 | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| 26 list_announcements (V33 구현) | 회원 조회 (C), 관리자 조회 (C) | Notice[]. 고정 우선, 게시 최신순·G → 27. 페이지 없이 전체 배열 |
| 27 get_announcement (V33 구현) | 회원 조회 (C,G), 관리자 조회 (C,G) | `Notice,body:s`. 범위 밖·없음은 똑같이 ACCESS_DENIED. 볼 수 있는 센터에서 지워진 공지는 ANNOUNCEMENT_DELETED(V38) |
| 28 list_notifications | 회원 조회 (C?) | Notification[]. createdAt 최신순·F → 29·30 |
| 29 mark_read (V33 구현) | 회원 변경 (C?,F,R) | F. 범위 밖은 권한, 기존 읽음 시각 보존 → 28·09 |
| 30 mark_all_read (V33 구현) | 회원 변경 (C?,R) | OK. 같은 범위 미읽음만 → 28·09 |
| 31 set_push_preferences | 회원 즉시 (pushEnabled:b?,items:Pref[]?) | OK. 전체 또는 한 종류 이상 필수, items는 Kind 표 순서로 정규화하는 집합, 중복·미지원은 입력. V37 구현. null과 빈 배열은 없는 것으로 본다. 가입 미완료는 SIGNUP_INCOMPLETE → X2 |
| 32 register_device | 회원 즉시 (token:s,platform:Platform,reset:b,R) | V. 공백 토큰은 입력, 가입 미완료는 SIGNUP_INCOMPLETE. 같은 N·S·토큰의 reset=false는 V 유지, 그 밖에는 같은 N·S 또는 같은 토큰의 행을 지우고 새 V(회원 기준선 단계 구현). 로그인·시작·복귀 때 확정된 U·S에 V를 묶어 등록, 유실은 원 S의 X8 → E6·E1 |
| E6 push-read | 회원 GET `/api/v1/me/push/deliveries?reference=&deviceId=` (reference:s,V) | Delivery[] 0~1건. 불일치·만료·삭제·skipped는 빈 배열. V37 구현. 두 값 모두 필수이고 다른 키는 입력 → 표시 전 재검사 |
| E7 push-resume | 회원 GET `/api/v1/me/push/pending?deviceId=` (V) | Delivery[] 생성 최신순·F. 같은 등록에서 시도된 적격 건만. V37 구현 → 표시 후 32 |

<a id="notices"></a>

**26·27·54 공지(V33 구현)** · [V33](../../backend/src/main/resources/db/migration/V33__announcements_and_read_state.sql)에서 구현했다.

- **회원** · 등록 중인 센터만 읽는다. 등록이 없으면 ACCESS_DENIED다. 등록했지만 [정지한 센터](#center-status)면 목록과 상세 모두 STATE_CHANGED이고, 공지가 있는지 없는지는 알리지 않는다. 09의 `canReadAnnouncements`와 같다.
- **관리자** · `notice_read` 코치, 최고 관리자, 센터를 고른 앱 관리자가 읽는다. 정지한 센터에서도 된다. 빈 목록은 늘 공지가 없다는 뜻이다.
- **게시(54)** · POST `…/announcements` `{title:s,body:s,isPinned:b,R}` → `{announcementId}`. `notice_manage` 코치, 최고 관리자, 센터를 고른 앱 관리자가 쓴다. 세 값 모두 필수다. 공백뿐인 제목·본문과 [상한](#text-limits)을 넘는 글은 INVALID_INPUT이다. 앞뒤 공백, 줄바꿈, 주소, HTML처럼 보이는 글은 저장한 그대로 돌려준다. 화면은 서식 없는 글자로 보여 준다. `reason`은 받지 않는다.
- **고정** · 고정한 공지가 위에 오고 고정끼리도 게시 최신순이다. 게시한 뒤에는 수정으로 바꾼다.
- **수정(V38 구현)** · PUT `…/announcements/{announcementId}` `{title:s,body:s,isPinned:b,R}` → `{announcementId}`. 자격, 필수 값, 공백과 상한 규칙이 게시와 같다. 세 값을 통째로 바꾸며 게시 시각은 그대로라 목록에서는 고정 여부만 자리를 바꾼다. 값이 모두 같아도 성공한다. 두 사람이 함께 고치면 나중 저장이 남고 화면이 읽은 버전은 보내지 않는다. 회원은 고친 사실을 따로 받지 않는다.
- **삭제(V38 구현)** · POST `…/announcements/{announcementId}/delete` `{R}` → `{announcementId}`. 자격은 게시와 같다. 관리자와 회원의 26에서 사라지고 되돌릴 수 없다. 제목과 본문은 서버에서도 지운다.
- **지워진 공지** · 27은 ANNOUNCEMENT_DELETED(409)다. 지금 등록 중이고 운영 중인 센터의 회원과 그 센터 공지를 읽을 수 있는 관리자에게만 준다. 등록이 없으면 ACCESS_DENIED, 정지한 센터의 회원이면 STATE_CHANGED로 전과 같다. 새 R로 다시 지우거나 고치면 STATE_CHANGED이고 같은 R의 재전송과 X8은 첫 결과를 준다. 다른 센터의 공지와 없는 공지는 똑같이 ACCESS_DENIED다.
- **수정·삭제와 알림** · 새 알림도, 고친 알림도 보내지 않는다. 28의 줄, 제목, 읽음과 09의 미읽음 표시는 그대로다. 아직 보내지 않은 푸시는 지운 공지면 보내지 않고, 고친 공지면 게시할 때의 제목으로 보낸다. 지운 공지의 E6·E7은 빈 배열이다.
- **알림** · 게시와 같은 거래에서 그때 등록 중인 회원마다 한 건을 만든다. 실패하면 게시도 되돌린다. 나중에 등록한 회원은 공지는 보지만 지난 알림은 받지 않는다. 정지한 센터에 앱 관리자가 올려도 알림은 평소처럼 가고, 내용은 복구한 뒤에 열린다.
- **처리자** · 26·27 응답에는 누가 올렸는지 없다. 센터 쪽은 [Y9](#draft-q63)에서 보고 앱 관리자는 역할만 보인다. 회원에게는 앱 관리자가 올린 공지도 센터 공지와 같다.

**29·30 읽음(V33 구현)** · 본문은 29·30 모두 `{centerId:u?,requestId:u}`다. 결과는 29가 `{notificationId}`, 30이 `{}`다. 정지한 센터에서도 된다.

- 범위는 28과 같다. `centerId`를 빼면 등록 결과(registration·disconnected)만, 넣으면 그 등록 센터의 일반 알림까지다. 남의 알림, 범위 밖, 30일이 지난 알림은 없는 알림과 똑같이 ACCESS_DENIED다.
- 이미 읽은 알림을 다시 읽어도 성공하고 처음 읽은 시각이 남는다. 새 R로 다시 불러도 같다.
- 30은 서버가 처리를 시작할 때 있던 알림만 바꾼다. 그 뒤에 생긴 알림은 안 읽음으로 남는다. 앱이 요청을 보낸 뒤라도 서버가 처리를 시작하기 전에 온 알림은 함께 읽음이 된다. 같은 R의 재전송은 처음 결과만 돌려주므로 그사이 온 알림은 안 읽음으로 남는다. 28을 받은 뒤 30을 보내기 전에 온 알림은 함께 읽음이 된다.
- X8은 원 호출의 `centerId`(없었으면 null)와 29는 `{notificationId}`, 30은 `{}`를 보낸다. 센터를 넣었으면 지금도 그 센터에 등록돼 있어야 한다.

**회원 앱의 공지 조회 복구** · V33부터 서버가 등록과 정지를 먼저 확인하므로 26의 `[]`는 늘 공지가 없다는 뜻이다. 아래 확인 순서는 27의 ACCESS_DENIED에만 쓴다. 3절의 미결 절차가 있으면 해당 복구를 우선한다. 일반 로그인에서는 이 결과에 한해 표시를 보류하고 원 요청과 같은 U·S로 02를 한 번만 호출한다. U·S가 바뀌면 이전 응답은 버린다.

- 02가 SESSION_INVALID이면 3절의 세션 소멸 처리로 바로 이어간다. 02나 26·27을 재귀 호출하지 않는다.
- ANNOUNCEMENT_DELETED는 접근을 잃은 것이 아니다. 아래 확인 없이 지워진 공지라고 보여 준다.
- 02가 registered=true이면 09의 active에서 C를 확인한다. C가 있으면 27은 존재 여부를 숨긴 접근 거절로 표시한다. C가 빠졌으면 해제 등으로 접근을 잃은 센터의 캐시를 지우고 09로 선택을 복구한다. 로그인은 유지한다.
- 02가 false이거나 역할 거절이면 회원 화면 진입을 막는다. 09의 세션 무효도 3절을 따른다. 공지 조회나 확인 중 통신 실패·응답 불명은 로컬 자료를 유지하고 표시를 보류한다. 장애 해소 후 다시 조회하며 실패를 빈 목록·해제·소멸로 간주하지 않는다.

28~30의 C는 현재 선택 범위다. 28에서 C를 지정하면 active 등록이 필수다. 미등록·해제·없는 C는 모두 ACCESS_DENIED다. 빈 값·중복·추가 질의는 INVALID_INPUT이다. 28은 읽음 처리를 하지 않는다. active C의 일반 건과 모든 센터의 registration·disconnected를 합치고 C 생략 시 두 예외만 준다. 생성 후 30일 미만 본인만 해당한다. 09는 센터별 일반 미읽음과 전역 예외를 분리한다. 해제 중 일반 건은 숨기고 재승인 시 유효한 이력만 보인다.

- A센터에서 B센터 일반 푸시를 탭하면 먼저 09로 B의 active를 재확인한다. 허용되면 B를 선택하고 29(B,F,R) → B의 목적지 조회 → 28(B)·09 갱신 순으로 처리한다. 접근 상실 시 일반 건의 읽음·상세 진입을 중단하고 09로 선택을 복구한다. 승인도 현재 active일 때만 해당 홈으로 간다.
- 거절·해제는 기존 센터를 유지한다. 28(현재 C 또는 null)로 내역을 열고 해당 전역 건을 29(null,F,R)로 읽어 28·09를 갱신한다. 승인 후 이미 해제된 경우도 전역 내역만 연다.

전체·종류별 기본값은 true다. 끄거나 OS 권한을 거절해도 이력은 생성한다. DB 21 생성 시 전체와 해당 종류가 모두 ON인 회원의 유효 S에 등록된 기기에만 같은 거래에서 DB 24를 만든다. 기기 0대여도 이력은 남고 이후 ON 전환이나 등록으로 발송을 소급 생성하지 않는다. OS 권한은 앱 첫 실행·로그인 직후에는 묻지 않고 센터 가입 신청 직후 이유를 먼저 안내한 뒤 요청하며, 차단 시 설정으로 안내한다(2026-12-17 결정). 첫 등록은 새 V를 발급한다. 같은 토큰·N·S의 정상 갱신(reset=false)은 V를 유지하고 플랫폼과 등록 시각만 갱신한다. 토큰과 N·S 쌍은 각각 고유하다. 토큰·N·S 변경 또는 reset=true이면 같은 N·S의 기존 등록과 제출 토큰의 기존 등록을 모두 찾아 해당 V와 종속 발송만 삭제하고 한 거래에서 새 V 하나를 발급한다. 인계는 E1을 대체하지 않는다.

기기에서 32끼리, 또 인증·로그아웃과 직렬화한다. 전송 전에 원 U·S·R·token·platform·reset을 보호하고 V를 저장할 때까지 E1을 보류한다. 유실되면 재시작 후에도 원 S로 X8(register_device,R,null,{token,platform,reset})을 조회한다. DONE은 원 요청 결과다. 아직 미결인 원 U·S·R에만 V를 복구한다. 이미 끝난 R의 늦은 결과로 현 V나 표시 기록을 덮어쓰지 않는다. 미결 중 토큰 변경 등으로 재교체가 필요하면 수신을 계속 막고 원 요청 확정 뒤 최신 토큰으로 새 R의 reset=true를 한 번 실행한다. 종료 시작 전 UNKNOWN은 동일 S·R·입력으로만 복구한다. 같은 R에서 token·platform·reset 또는 검증한 S가 다르면 REQUEST_CONFLICT다. 종료 중 새 등록·자동 재전송은 막고 원 요청의 결과 확인만 허용한다. V나 미등록 여부가 불명확하면 null로 대체하지 않고 재조회·운영 확인한다.

업체(Expo)에는 자동 표시·소리·배지 없는 불투명 참조만 보낸다. 미완료 로그아웃을 먼저 복구한 앱은 신호 수신 시 E6(reference,현재 V), 시작·복귀 시 28을 호출한다. 마지막 토큰·U·S·V 및 표시 기록이 유지된 경우에만 등록 갱신 **전** E7을 호출한다. 서버는 S7에서 대상 S의 유효성과 N 귀속을, E6·E7에서 인증된 U·S의 현재 N을 확인한다. 세 경로 모두 이력·발송·등록의 N 일치, F·V·S·등록 시각, 수명·연결·세션과 전체·종류별 ON을 다시 확인한다. E6는 입력 V가 참조·현 등록·발송의 V와 모두 같고 참조 S와 등록 시각도 현재 인증 세션 및 등록과 일치해야 한다. 불일치는 []다. sending도 허용한다. 앱은 계정·등록 교체와 표시를 직렬화하고 표시 직전 요청 당시와 현재의 U·S·V·토큰 및 표시 이력을 대조해 현재 등록이 유지되고 미표시일 때 F별 한 번만 이력과 동일한 제목·본문으로 표시한다. 이전 표시·예약·늦은 응답은 폐기한다. 이력 조회 자체를 푸시로 표시하지 않는다. [백그라운드 실행 제약](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app) 때문에 T18 실기기 확인 전 전달을 보장하지 않는다. 같은 토큰·U·S·V와 표시 기록(정상적인 빈 기록 포함)이 유지된 복귀는 E7 확인·표시 후 32(reset=false)로 갱신한다. 최초 등록·토큰 또는 U·S 변경·V나 표시 기록 유실은 이전 E7 없이 인증 확정 후 32(reset=true)로 등록한다. 토큰 변경 감지·로그인 전환 시작·V 유실 또는 같은 토큰·U·S·V에서 표시 기록만 유실된 순간부터 진행 중 응답을 무효화하고 E6·E7과 표시를 막는다. 미결 32가 있으면 원 입력으로 먼저 복구한다. 정상 갱신 결과만으로 유실된 기록을 빈 기록으로 대체하지 않는다. 교체 결과인 새 V와 빈 표시 기록을 저장하고 해당 R의 미결 상태를 해제하는 작업을 원자적으로 마친 뒤 수신을 재개한다. 정상 갱신에서 서버의 기존 등록이 없어 새 V가 발급돼도 새 기록을 함께 저장한다.

<a id="push-signal"></a>

**V37의 신호** · 업체로 가는 값은 `to`, `data:{reference}`, `contentAvailable:true`, `priority`, `ttl`뿐이다. `priority`는 안드로이드가 `"high"`, iOS가 `"normal"`이다. 앱은 `data.reference`를 E6의 `reference`에 그대로 넣는다. 참조는 보낼 때부터 24시간(수업 시작 전 알림은 시작까지) 유효하고 보낼 때마다 다르다. 같은 알림인지는 E6·E7의 `notificationId`로 판정한다. 알림이 생긴 지 24시간이 지나면 새로 보내지 않는다. 32의 정상 갱신(reset=false)도 등록 시각을 바꿔 그전에 보낸 참조의 E6은 `[]`가 된다. 그래서 복귀 때 E7을 32보다 먼저 부른다.

S7·E6·E7의 pushBefore는 class_reminder만 DB 21에 복사한 시작 시각이고 나머지는 null이다. class_reminder는 실제 시각이 이 값 미만일 때만 준비 승인·업체 호출·수신 및 복귀 조회·표시를 허용한다. 정각부터 유효 점유의 미승인 준비는 skipped, 이미 승인했으면 호출을 생략하고 점유 만료 후 재검사한다. 정각부터 해당 건을 E6·E7에서 제외하고 앱도 표시 직전 다시 검사한다. 기존 내역은 유지하고 전송한 신호의 회수는 보장하지 않는다.

<a id="admin"></a>

## 7. 관리자 웹

<a id="admin-auth"></a>

### 관리자 본인 인증과 소속 (AM1·AM2·Y3, V17~19)

2026-12-22에 확정한 [센터별 독립 계정과 권한](../admin-web/screen-flows.md#premise) 및 [순서 6 첫 묶음](admin-web-request-answers.md#admin-auth-implementation)이다. **여덟 호출 모두 R·X8과 첫 입력 C가 없다.** 아래 경로는 `/api/v1/admin` 기준이다. POST·PUT은 허용한 Origin과 `X-Admin-Request: 1`이 필수다. 로그인·갱신 외에는 명시적인 `admin_web` Bearer를 보낸다. 회원의 A1~A6·E1과 토큰을 교환하지 않는다.

| 호출 | 메서드와 경로 | 입력과 성공 결과 |
|---|---|---|
| AM1-login | POST `/auth/login` | `{loginId,password}` → Access. 관리자 전체에서 양끝 공백 제거 후 영문 소문자로 맞춘 4~30자 영문·숫자·점·밑줄·하이픈 아이디가 고유하다. 비활성·없는 아이디·만료 또는 사용된 임시값·불일치는 모두 INVALID_INPUT. V35부터 앱 관리자만 Access 대신 `{step,challengeId,expiresAt}`를 받는다([인증 앱](#app-admin-otp)) |
| AM1-refresh | POST `/auth/refresh` | 본문 없이 HttpOnly 갱신 쿠키로 Access와 새 쿠키를 받는다. 이미 쓴 토큰은 해당 S를 폐기한다. 갱신은 활동 시간을 늘리지 않는다 |
| AM1-check | POST `/auth/password-check` | 일반 S에서 `{password}` 확인 → OK. 로그인 자체는 재확인 근거가 아니다 |
| AM1-password | PUT `/auth/password` | 같은 S의 확인 후 10분 미만에 `{password}` → OK. 재확인 근거를 지우고 이 S만 유지한다. 근거가 없으면 REAUTH_REQUIRED |
| AM1-initial | PUT `/auth/initial-password` | 제한 S에서 새 `{password}` → OK. 임시값을 다시 보내지 않는다. S가 끝나며 새 비밀번호로 다시 로그인한다 |
| AM1-logout | POST `/auth/logout` | 일반 또는 제한 S, 본문 없음 → OK. 이 S와 갱신 수단을 폐기하고 브라우저 쿠키를 지운다 |
| AM2 | GET `/auth/me` | `{accountId,loginId,isAppAdmin}` 한 건. 37 자격으로 앱 관리자 여부를 읽는다 |
| Y3 | GET `/me/centers` | `[{centerId,centerName,adminId,role,permissions,version,centerStatus,statusVersion}]`. 끝의 두 키는 [V25](#center-status)부터다. 유효 A가 있는 활성 소속 한 건(head 최고 관리자 또는 coach 코치). 미배정·회수·앱 관리자는 빈 배열 |

Access는 `{accountId,sessionId,accessToken,expiresAt,passwordChangeRequired}`다. expiresAt은 Unix 초다. 일반 접근 토큰은 메모리에 15분, 갱신 토큰은 30일 회전 쿠키로만 둔다. 갱신은 접근 만료 시 한 번만 직렬화한다. 센터 8시간·앱 1시간 무활동 정각부터 세션이 무효다. 비활성·폐기·만료는 SESSION_INVALID(401), 자격·단계 위반은 ACCESS_DENIED(403)다.

센터 계정은 시스템에서 발급한 임시값으로 24시간 미만에 첫 인증을 마쳐야 한다. 성공과 동시에 소진한다. passwordChangeRequired=true이면 고정 10분 제한 S와 접근 토큰만 발급하고 이전 쿠키는 삭제한다. 최초 변경·로그아웃 외에는 업무·X8·일반 비밀번호 확인·갱신을 허용하지 않는다. 제한 S를 잃으면 재발급한다. 재발급 시 기존 S와 이전 임시값은 폐기된다. 두 변경 모두 회원과 같은 규칙(UTF-8 72바이트 이하)을 적용한다. 직전 본 비밀번호와 현재 임시값은 PASSWORD_REUSED다. 오류 시 유효한 제한 S에서 입력을 고칠 수 있다.

로그인은 없는 아이디까지 아이디별 연속 5회 실패 시 15분, 관리자 IP별 1시간 20회 제한을 적용한다. 회원과 별도 집계한다. 재확인은 S별 연속 5회 실패 시 15분이다. 잠금 응답은 LOGIN_LOCKED(429)와 Retry-After 초다. [브라우저 설정과 CLI](../../backend/README.md#admin-auth)를 함께 본다.

<a id="app-admin-otp"></a>

### 앱 관리자 인증 앱(OTP) 로그인 (V35)

[V35](../../backend/src/main/resources/db/migration/V35__app_admin_otp.sql)에서 [12.5절](#draft-q65)을 구현했다. 앱 관리자만 비밀번호 다음에 인증 앱의 6자리를 확인한다. 직원의 요청·응답·동작은 그대로다. 아래 여섯 호출도 R·X8과 C가 없고 POST에는 Origin과 `X-Admin-Request: 1`이 필수다. 모든 응답은 `no-store`다.

| 호출 | 메서드와 경로 | 인증 | 입력과 성공 결과 |
|---|---|---|---|
| AM1-otp-enroll | POST `/auth/otp/enrollment` | 시도 쿠키 | `{challengeId}` → `{qrPng,expiresAt}`. enroll 단계만 |
| AM1-otp-verify | POST `/auth/otp/verify` | 시도 쿠키 | `{challengeId,code}` → Access와 갱신 쿠키 |
| AM1-otp-replace | POST `/auth/otp/replacements` | 앱 관리자 Bearer | `{password}` → `{replacementId,qrPng,expiresAt,version}` |
| AM1-otp-confirm | POST `/auth/otp/replacements/confirm` | 앱 관리자 Bearer | `{replacementId,expectedVersion,code}` → `{replacementId,state,version}`. state는 completed |
| AM1-otp-cancel | POST `/auth/otp/replacements/cancel` | 앱 관리자 Bearer | `{replacementId}` → `{replacementId,state,version}`. state는 cancelled |
| AM1-otp-status | GET `/auth/otp/status` | 앱 관리자 Bearer | `{registered,version,replacementId,state,expiresAt}`. 교체 이력이 없으면 state는 none이고 ID와 시각은 null이다 |

- **로그인 첫 응답** · `step`은 enroll(등록 필요) 또는 verify(번호 확인)다. 이때 이전 갱신 쿠키를 지우고 시도 쿠키 `__Secure-gym-admin-otp`를 준다(HttpOnly·Secure·SameSite=Strict, Path `/api/v1/admin/auth`, 300초). `challengeId`는 이 쿠키를 가진 브라우저에서만 쓸 수 있다. 화면은 응답에 `step`이 있는지로 직원과 앱 관리자를 구별한다. enroll과 verify의 차이는 비밀번호가 맞은 뒤에만 알 수 있다.
- **번호** · 숫자 6자리 문자열이다. TOTP(RFC 6238) SHA-1·30초이고 앞뒤 한 구간(±30초)까지 받는다. 한 번 쓴 번호와 그보다 앞선 구간의 번호는 INVALID_INPUT이며 실패로 센다.
- **기한** · 로그인 시도와 교체 후보는 각각 발급부터 5분이고 정각부터 쓸 수 없다. 로그인 시도의 만료는 OTP_EXPIRED, 교체 후보의 만료는 STATE_CHANGED다. QR을 다시 받아도 시도의 기한은 늘지 않는다.
- **오류와 잠금** · [12.5절의 표](#draft-otp-errors)대로다. 비밀번호와 번호의 실패를 같은 아이디로 합쳐 5번째부터 15분, IP별 1시간 20회다. 교체의 비밀번호와 번호는 세션별로 따로 합쳐 5번째부터 15분이다.
- **기존 앱 관리자** · V35를 적용하면 앱 관리자의 열린 세션과 갱신 수단이 모두 끝난다. 계정과 비밀번호는 그대로이고 다음 로그인에서 QR을 등록한다.
- **열쇠 문제** · 서버의 암호화 열쇠가 없거나 틀리면 앱 관리자 로그인만 503 TEMPORARILY_UNAVAILABLE이다. 번호 확인 없이 통과시키지 않고, 비교하지 못한 확인은 실패로 세지 않는다. [열쇠 준비](../../backend/README.md#admin-otp-keys)를 본다.

<a id="app-admin-history"></a>

### 앱 관리자 본인의 로그인 이력과 활동 기록 (V36)

[V36](../../backend/src/main/resources/db/migration/V36__app_admin_history.sql)에서 [12.5절](#draft-q65)의 두 조회와 활동 기록 저장을 구현했다. 번호 확인을 마친 앱 관리자가 **본인 계정의 기록만** 본다. 다른 앱 관리자의 기록을 보는 방법은 없다. 최고 관리자·코치·회원은 ACCESS_DENIED다.

| 호출 | 질의 | 성공 data |
|---|---|---|
| Q65-login GET `/platform/login-history` | `fromDate`, `untilDate`, `outcome?`, `beforeEventId?` | `{eventId,occurredAt,operation,outcome}[]` |
| Q65-activity GET `/platform/activity-history` | `fromDate`, `untilDate`, `centerId?`, `operation?`, `beforeEventId?` | `{eventId,occurredAt,operation,outcome,centerId}[]`. centerId는 null일 수 있다 |

- **기간** · 한국 날짜 `fromDate` 이상 `untilDate` 미만이다. 상한은 없다. 1년이 지난 행은 정리 전이라도 나오지 않는다.
- **순서와 이어 보기** · 시각·사건 ID 내림차순으로 한 번에 최대 200건이다. 200건을 받으면 마지막 행의 `eventId`를 `beforeEventId`로 보내 다음 행을 받는다. 같은 시각의 행도 빠지거나 겹치지 않는다. 조회도 기록하므로 하루 수백 건이 될 수 있어 V36에서 더했다.
- **거절** · 기간 누락·역전, 빈 값, 중복, 모르는 키·값, 본인 기록이 아니거나 같은 조건에 없는 `beforeEventId`는 INVALID_INPUT이다.
- **outcome** · success / failure. 활동 기록은 HTTP 200대면 success다. 업무를 확정한 뒤 응답을 잃어도 success다.
- **로그인 이력의 operation** · `login_password` 비밀번호, `otp_qr` 등록 QR 발급, `otp_enroll` 첫 등록 확인, `login_otp` 번호 확인, `login_lock` 로그인 잠금, `replace_start`·`replace_confirm`·`replace_cancel`·`replace_lock` 기기 교체의 시작·완료·취소·잠금, `password_check`·`password_check_lock` 본인 비밀번호 확인과 잠금, `password_change` 본인 비밀번호 변경, `logout` 로그아웃, `server_recover` 서버 복구, `server_reset_otp` 서버의 인증 앱 초기화다. V36 전의 비밀번호 확인·변경과 로그아웃은 없다.
- **활동 기록의 operation** · 변경 36개는 [Y9](#draft-q63)와 같은 이름이다. 조회 23개는 [명세](../../contracts/openapi.json)의 `AppActivityOperation`에 있다.

**한 요청이 한 행이다.** 앱 관리자가 부른 센터 업무와 고유 업무의 조회·변경, 거절, 오류를 모두 남긴다. 같은 요청의 재전송도 한 행씩이다. 성공한 변경만 원래 센터 이력과 이어지고, 재전송은 이어지지 않는다.

| 남기지 않는 요청 | 이유 |
|---|---|
| AM1·AM2와 인증 앱 호출 | 본인 인증이다. 로그인 이력이 맡는다 |
| Y3 | 앱 관리자에게는 늘 빈 목록이다 |
| X8 | 앞선 변경의 결과를 다시 묻는 호출이다. 원 요청이 이미 남아 있다 |
| 위 두 조회 | 볼 때마다 목록이 밀린다 |
| 세션이 무효이거나 출처 검사에서 막힌 요청 | 누구의 요청인지 확인되지 않았다 |

- **centerId** · 경로에 적힌 센터다. 성공한 변경은 원 이력의 센터를 쓰므로 센터 생성과 최고 관리자 초기화에도 값이 있다. 센터를 고르지 않은 조회, 실패하거나 재전송한 센터 생성·최고 관리자 초기화, 없는 센터로 보낸 요청은 null이다. 이름은 주지 않는다. 화면은 AM3의 목록과 맞춰 지금 이름을 보인다.
- **저장하지 않는 것** · 검색어, 본문, 대상 ID, 이름·전화번호, 사유, 전후 값, IP, 기기, 토큰이다. 모르는 경로 값도 남기지 않는다.
- **저장 시점** · 성공한 변경은 업무와 같은 거래에서 남는다. 둘은 함께 확정되거나 함께 되돌려진다. 나머지는 업무 거래가 끝난 뒤 응답을 마치기 전에 따로 저장한다. 이 저장이 실패해도 응답은 그대로이고 서버 로그와 측정값에 남는다([운영](../../backend/README.md#app-activity)).

<a id="staff-accounts"></a>

### 센터 직원 계정과 이력 (V19)

[2026-12-22 결정](admin-web-request-answers.md#staff-implementation)과 [생성 SDK](../../contracts/README.md#staff-accounts) 기준이다. 아래 13개 경로는 `/api/v1/admin` 뒤에 붙인다. 모두 일반 관리자 Bearer가 필요하다. C는 `centerId`, U는 대상 `accountId`다. 조회는 본문 없이 호출하고 목록은 빈 배열을 허용한다. 아이디는 AM1과 같은 전역 고유 규칙을 쓴다.

| ID | 경로 | 입력과 결과 |
|---|---|---|
| AM3 | GET `/platform/centers` | 앱 관리자가 AM4·O2로 개설된 센터를 이름·C순으로 읽는다. `{centerId,name,address,headIssued,centerStatus,statusVersion}[]`의 발급 여부는 38의 최고 관리자 존재 기준이고 끝의 두 키는 [V25](#center-status)부터다 |
| AM6-list | GET `/platform/accounts` | 앱 관리자가 최고 관리자와 유효 앱 관리자를 아이디·U순으로 읽는다. `{accountId,loginId,role,centerId,version}[]`. head는 C와 버전이 있고 app_admin은 두 값이 null이다. 코치·회원·미분류 제외 |
| AM6-detail | GET `/platform/accounts/{accountId}` | AM6-list 범위의 한 건 |
| AM-head | POST `/platform/centers/{centerId}/head` | `issue_head(loginId,R)`. 앱 관리자가 해당 C의 최고 관리자 U·소속·A와 임시값을 한 거래에 발급한다 |
| AM11-head | POST `/platform/accounts/{accountId}/reset` | `reset_head(expectedVersion,reason,R)`. 앱 관리자가 최고 관리자만 초기화한다. C 입력 없음. V23부터 `reason` 필수 |
| ST1-list | GET `/centers/{centerId}/coaches` | 해당 센터 최고 관리자와 C를 고른 앱 관리자(V23)만 활성·비활성 코치를 아이디·U순으로 읽는다. `{accountId,loginId,active,permissions,version}[]` |
| ST1-detail | GET `/centers/{centerId}/coaches/{accountId}` | ST1-list 범위의 한 건 |
| ST2 | POST `/centers/{centerId}/coaches` | `issue_coach(loginId,permissions,R)`. 새 코치 U·소속·A·권한·임시값 동시 발급 |
| ST3 | PUT `/centers/{centerId}/coaches/{accountId}/permissions` | `replace_coach_permissions(expectedVersion,permissions,R)`. 활성 코치의 전체 권한 교체. 세션을 유지하며 다음 요청부터 적용 |
| ST4 | POST `/centers/{centerId}/coaches/{accountId}/reset` | `reset_coach(expectedVersion,R)`. 활성 코치 초기화 |
| ST5-deactivate | POST `/centers/{centerId}/coaches/{accountId}/deactivate` | `deactivate_coach(expectedVersion,R)`. 모든 S·갱신 수단·임시값 폐기. U·소속·A·이력 보존 |
| ST5-reactivate | POST `/centers/{centerId}/coaches/{accountId}/reactivate` | `reactivate_coach(expectedVersion,permissions,R)`. 비활성 코치 권한 재확인과 임시값 재발급. 상태와 버전이 맞은 뒤에 앱 관리자의 사유 필요 여부를 판정한다. 옛 비밀번호·S는 복구하지 않는다 |
| ST-history | GET `/centers/{centerId}/staff-history` | 해당 C의 계정 변경 성공만 발생 시각·기록 번호 내림차순으로 준다. V23부터 `{occurredAt,operation,actorRole}[]`에 선택 키를 더한다. `actorRole`은 head/coach/app_admin이고 지금 직원 처리 행은 모두 head다. `actorLoginId`는 직원 처리 행에만, 대상 `accountId`는 최고 관리자와 앱 관리자에게만 준다. 사유와 전후 값은 없다 |

**변경과 인계** ST2~5는 자기 센터의 유효 A를 가진 최고 관리자와, V23부터 C를 고른 앱 관리자가 호출한다. 앱 관리자는 최고 관리자 발급 전인 C에서도 된다. 표의 입력은 최고 관리자 기준이며 앱 관리자는 ST3·ST4·ST5-deactivate에 `reason`이 필수다. ST5-reactivate는 저장된 권한 집합이 달라질 때만 필수이고 같으면 받지 않는다. ST2와 AM-head, 최고 관리자의 모든 ST 입력에 있는 `reason`은 INVALID_INPUT이다. R은 본문의 필수 UUID `requestId`다. 성공 결과는 `{accountId}`다. AM-head·AM11-head·ST2·ST4·ST5-reactivate의 최초 성공에만 `temporaryPassword`와 UTC `temporaryUntil`이 추가된다. 발급자는 본인 확인 후 직접 전달한다. 자동 발송하지 않는다. 평문·해시·토큰을 URL·로그·결과·이력·브라우저 저장소에 남기지 않는다. 인증 영역에는 검증용 해시만 넣는다. 24시간 미만·첫 인증 즉시 소진·필수 변경은 [AM1](#admin-auth)을 따른다. 초기화는 이전 임시값과 모든 S를 폐기한다.

**편집과 권한** version은 1에서 시작한다. 기존 대상 변경은 양의 정수 expectedVersion을 대조하고 성공마다 1 증가시킨다. 다시 읽고 변경 차이를 확인한다. Y3의 최고 관리자는 12종 모두와 별도 전용 업무, 코치는 저장한 조합만 가진다. [U43 표](../admin-web/screen-specs-staff.md#permissions) 순서로 초기 선택 4개는 `schedule_read, roster_read, attendance_write, notice_read`, 미선택 8개는 `member_read, application_manage, pass_read, pass_manage, class_manage, booking_manage, notice_manage, history_read`다. 화면은 선행 항목과 이유를 표시하고 해제 영향 확인 후 전체 목록을 보낸다. 빈 배열도 가능하다. 서버는 누락·중복·미등록·전용 항목과 선행 조건 위반을 거절한다.

| 선택 | 반드시 포함할 권한 |
|---|---|
| pass_read, booking_manage, application_manage 각각 | member_read |
| pass_manage, history_read 각각 | member_read 및 pass_read |
| roster_read, class_manage 각각 | schedule_read |
| attendance_write | schedule_read 및 roster_read |
| notice_manage | notice_read |

예약 관리에 명단을, 신청 관리에 수강권 조회를 더하지 않는다. 권한 저장으로 미구현 업무를 열지 않는다. 현재 허용하는 코치 업무는 [V20 표](#staff-business)를 따른다. 전체 Y9와 정상 인계의 기술 절차는 후속이다. 다른 앱 관리자 초기화는 V20과 초기 한 명 운영 범위에 없다.

**단건 X8** operation은 표의 동작명이다. 앱 관리자는 현재 37 자격 ID, 최고 관리자는 현재 A로만 확인하며 서로의 결과와 재부여 전 자격의 결과는 UNKNOWN이다. 앱 관리자는 보낸 `reason`도 input에 넣는다. V23 전에 사유 없이 처리한 reset_head는 `reason` 없는 옛 input으로만 대조한다. AM11-head는 C 생략 또는 null, 나머지는 원 C 필수다. input에는 경로의 대상 accountId까지 넣고 R과 최상위 C만 뺀다. 아이디·UUID와 권한 순서를 정규화한다. 기존 결과를 돌려줄 때도 현재 역할·소속·발급자와 대상의 유효 A를 확인한다. 초기화처럼 상태가 달라진 뒤에도 같은 키와 원 입력이면 효과를 반복하지 않는다. 중복 성공과 DONE의 result는 `{accountId}`만 준다. 응답 유실 시 X8을 먼저 확인한다. 임시값 유실은 성공·대상 확인 뒤에만 별도 초기화를 새로 확인받는다. UNKNOWN에서 같은 R과 새 R 모두 재전송하지 않는다. 처리 중인 원 요청만 확인하며 Y11은 없다.

**실패 처리** 필수 입력·버전 형식·권한 조합 오류, AM6·AM11-head의 범위 밖 대상(코치 포함), 자기 초기화와 없는 발급 센터는 INVALID_INPUT이다. 타 센터·타 역할·A 회수는 ACCESS_DENIED, 세션 폐기는 SESSION_INVALID다. O3로 A를 회수한 대상은 재부여 전까지 변경을 차단한다. 아이디·센터 최고 관리자 중복, 활성 상태·버전 경합은 STATE_CHANGED, 같은 결과 키의 다른 입력은 REQUEST_CONFLICT다. 효과 없는 일시 실패와 응답 유실을 [변경 규칙](#command)대로 구분한다.

<a id="platform-centers"></a>

### 앱 관리자의 센터 상세·생성·수정(V24)

앱 관리자만 호출한다. 직원과 회원은 ACCESS_DENIED다. 경로는 `/api/v1/admin` 뒤에 붙인다.

| ID | 경로 | 입력과 결과 |
|---|---|---|
| AM3 상세 | GET `/platform/centers/{centerId}` | `{centerId,name,address,phone,openingHours,description,headIssued,centerStatus,statusVersion}`. 상태 두 키는 V25부터다. 예약 설정은 [Y7](#center-settings)로 읽는다 |
| AM4 `create_center` | POST `/platform/centers` | `{Basic,Settings,R}` → `{centerId}`. 서버가 C를 만들고 05와 11을 함께 저장한다. 최고 관리자 발급은 AM-head로 따로 한다 |
| AM5 `edit_center` | PUT `/platform/centers/{centerId}` | `{Basic,R}` → `{centerId}`. 기본 정보 다섯 값을 모두 교체한다. 설정·직원·회원 자료는 바꾸지 않는다 |

- **Basic** · `name`(100자)·`address`(200자)·`phone`(50자)·`openingHours`(500자)·`description`(2000자). 다섯 키 모두 필수이고 글자 수는 코드 포인트 기준이다. 이 상한은 2026-12-22 사용자 결정으로 확정했다. 상한보다 긴 값이 이미 저장된 센터는 이름만 바꾸려 해도 INVALID_INPUT이므로 긴 값을 함께 줄여야 한다. 조회와 검색은 그대로 된다. 공백뿐인 이름은 거절하고 나머지는 빈 문자열을 받는다. 앞뒤 공백을 지우지 않는다. 동명은 허용한다.
- **Settings** · `openBeforeMin`·`bookBeforeMin`·`cancelBeforeMin`·`waitCapacity`는 0 이상, `remindBeforeMin`은 1 이상의 정수다. 오픈 분은 예약 마감 분보다 커야 한다. V39부터 네 시간 값의 상한은 1년(525,600분)이고 넘으면 INVALID_INPUT이다. `waitCapacity`의 상한은 int32다. 상한 전에 끝난 요청의 재전송과 X8은 원래 결과를 준다.
- **사유와 버전** · 둘 다 받지 않는다. `reason`이나 `expectedVersion`을 보내면 INVALID_INPUT이다. 수정은 나중 저장이 남는다.
- **오류** · 입력 오류와 없는 C는 INVALID_INPUT, 같은 R의 다른 입력은 REQUEST_CONFLICT다.
- **X8** · AM4는 `centerId`를 생략하거나 null로 보내고 AM5는 원 C를 보낸다. `input`은 R을 뺀 본문이다. DONE의 result는 `{centerId}`다. 생성 응답을 잃으면 X8로 확인하며 UNKNOWN이면 재전송하지 않는다.

<a id="center-status"></a>

### 센터 정지·복구(V25)

V25 구현이다. [정책](../foundation/02-requirements.md#suspended-center)과 [처리 순서](05-database-functions.md#center-status)를 따른다. 앱 관리자만 호출하고 직원과 회원은 ACCESS_DENIED다.

| 동작 | 경로 | 입력과 결과 |
|---|---|---|
| `suspend_center` | POST `/api/v1/admin/platform/centers/{centerId}/suspend` | `{expectedStatusVersion:i,reason:s,R}` → `{centerId}`. 운영 중일 때만 |
| `resume_center` | POST `/api/v1/admin/platform/centers/{centerId}/resume` | 위와 같다. 정지 중일 때만. 대기 승격까지 한 거래로 끝낸다 |

- **상태** · 관리자 AM3 목록·상세와 직원 Y3에 `centerStatus:active/suspended,statusVersion:i`가 있다. 기존 센터와 새 센터는 `active`·1이고 전환 성공마다 1씩 오른다. AM5는 이 버전을 바꾸지 않는다.
- **오류** · 버전이 다르거나 이미 목표 상태이면 STATE_CHANGED, 입력 오류·없는 C·빈 사유는 INVALID_INPUT, 같은 R의 다른 입력은 REQUEST_CONFLICT다. 사유는 앞뒤 유니코드 공백을 뺀 값으로 저장하고 견준다. 재인증은 없다.
- **X8** · 원 C와 `{expectedStatusVersion,reason}`을 보낸다. 현재 자격 ID로만 찾는다. UNKNOWN이면 재전송하지 않고 상태를 다시 읽는다.
- **표시** · 응답에 처리자와 사유가 없다. 사유와 전후 상태는 이력에만 남는다. 정지·복구 알림은 만들지 않는다.

**정지 중 결과** · 권한이 없으면 지금처럼 ACCESS_DENIED가 먼저다. 막힌 호출은 STATE_CHANGED이고 효과가 없다.

| 주체 | 되는 것 | 막는 것 |
|---|---|---|
| 회원 | 05·09·11·15~18·28~30, 신청 취소·카드 삭제(07·08), 표시 순서(10), 연결 끊기(12), 예약·대기 취소(23·25), 탈퇴(34), 계정·기기 업무, X8. 14는 본인의 확정(지난 것 포함) 또는 유효 대기가 있는 회차만 | 06, 13, 그 밖의 14, 19~21, 22·24, 26·27 |
| 최고 관리자·코치 | 기존 권한의 조회와 X8, 본인 계정 업무 | 변경 30개(36~54·Y10 20개, 공지 수정·삭제 2개, TM2~4 3개, ST2~ST5 5개) |
| 앱 관리자 | 평소와 같다 | – |

- 정지 전에 성공한 요청을 같은 R로 다시 보내면 정지 중에도 원래 성공 결과를 준다.
- 자리가 나는 여덟 경로(12·23·34·38·46·47·49·51) 모두 승격하지 않는다. 취소 마감 정각의 대기 종료, 수업 전 알림과 만료 예고는 평소대로다.
- 정지 중에도 수강권 기간은 그대로 흐른다. 자동으로 늘리지 않고 필요한 회원만 관리자가 47로 종료일을 바꾼다(2026-12-22 사용자 결정).

**회원에게 주는 값** · 정지 여부, 까닭, 상태 값은 어디에도 없다.

| 자리 | 값 | 참인 조건 |
|---|---|---|
| 05 각 행 | `canRequestJoin` | 관계가 none·rejected이고 운영 중 |
| 09 `active[]` | `canBrowseClasses`·`canReadAnnouncements`·`canBook`·`canManageHolds` | 운영 중. 각 업무의 자격은 따로 검사한다 |
| 09 `active[]` | `canDisconnect` | 항상 |
| 09 `requests[]` | `canCancelRequest`, `canDeleteRequest` | 각각 pending, rejected. 운영 상태와 무관 |
| 09 `requests[]`, 11 | `canRequestAgain` | 발급됐고 운영 중. 신청을 거두거나 연결을 끊은 뒤 지금 다시 신청할 수 있다는 뜻 |
| 14 | `canCancelBooking` | 본인 확정이고 `cancelBlock`이 null |
| 14 | `canCancelWait` | 본인의 유효 대기 |
| 14 | `canAutoConfirm` | 본인의 유효 대기이고 운영 중이며 폐강 전. 수강권 자격은 승격할 때 다시 검사하므로 이 값에 넣지 않는다 |

정지 중 14의 `choices`는 `[]`, `canRebook`은 false다.

<a id="staff-business"></a>

### 센터 관리자 업무

V20은 [확정한 다섯 가지 계약](admin-web-request-answers.md#staff-business)과 [U43의 9개 조합](#staff-accounts)을 적용한다. 등록자·강사 이름과 무관하게 자기 센터 전체에 적용한다. 모든 체크를 해제해도 AM2·Y3는 유지한다. 대시보드 집계와 승인 대기 수는 V29의 [전용 조회](#draft-beta-order)로 받으며 X3·X6으로 대체하지 않는다. 활성 직원은 업무 권한이 하나도 없어도 집계를 본다. 아래 표는 직원 기준이다. V22부터 앱 관리자는 선택한 C에서 같은 업무를 최고 관리자 범위로 처리한다. 다른 입력(38·46·47의 `reason`, 48·51)은 [U50 표](#draft-q63)를 따른다.

| 권한 | 구현한 호출과 추가 필드 | 후속 또는 제한 |
|---|---|---|
| schedule_read | X5 예약의 L. X5 진입에는 회원 조회 필요. V28부터 [Y2](#draft-q61) | – |
| roster_read | X6. 서버가 C·L·M을 대조해 이름만 제공 | 출석 입력은 별도 |
| attendance_write | X6 출석 상태는 명단 권한으로 조회. V29부터 53 입력·정정 | – |
| notice_read / notice_manage | V33부터 [관리자 26·27 / 54](#notices), V38부터 공지 수정·삭제도 notice_manage | – |
| member_read | X5 프로필과 예약 제목·시각·상태·출석. V28부터 [Y1](#draft-q61) | – |
| application_manage | X3·35·36·37·X4, V29부터 승인 대기 건수 | – |
| pass_read | X5의 passes 전체와 예약 P. V28부터 [Y6](#draft-beta-order) | – |
| pass_manage | 45·46, V28부터 Y6, V32부터 [Y10](#proxy-hold) | – |
| class_manage | 40·41, V28부터 Y6, V31부터 42·44, V34부터 [TM1~4](#center-settings) | – |
| booking_manage | X5의 B와 확정 예약 대조·경고·사유 조건, 51. X6 허용 시 확정 건 대조값 | 대리 예약·대기 취소 제외 |
| history_read | ST-history의 시각·행위·처리자 역할과 직원 처리 행의 처리자 아이디. V27부터 [Y9](#draft-q63) 목록과 한 건(사유·전후 값과 직원 계정 대상 제외) | – |
| 최고 관리자 전용 | ST1~5와 38·47~50·52, V31부터 43, V34부터 [Y7·39](#center-settings). 12종을 모두 선택한 코치도 거절 | – |

현재 소속과 A, 역할·업무를 조회·접수·잠금 후 실행·중복 결과·단건 X8에서 확인한다. ST3 변경은 로그인한 채 다음 요청부터 적용한다. Y3의 버전은 유지하고 모든 응답에 버전을 붙이는 방안은 후속이다. 화면은 변경을 감지하면 이미 받은 자료와 늦은 응답을 폐기한다. A를 새로 부여해도 이전 A의 결과는 넘기지 않는다. 권한 부족은 ACCESS_DENIED, 폐기한 세션은 SESSION_INVALID다.

**아래 전부 관리자 접근 토큰(대상 값이 관리자 웹)과 첫 입력 C가 필수다. 조회 외에는 변경 호출이고 마지막 R과 X8 규칙(UNKNOWN 재전송 금지)을 적용한다.** 타 센터 참조·권한 회수는 권한 거절이다. 일반 세션에서 활성 최고 관리자는 해당 센터의 구현된 업무 전체를, 코치는 위 표의 범위만 사용한다. 앱 관리자는 고른 센터에서 최고 관리자와 같은 업무를 쓴다([V22·V23](#app-admin)). 센터 계정의 첫 C와 부여 당시 A는 Y3로 식별하고 권한은 서버에서 다시 확인한다. J는 X3, M은 35·X4, P·H는 X5, K·L은 40·41의 생성 결과, B는 X5·X6에서 얻는다. 기존 식별자는 해당 센터의 관리 기록을 사용한다. Y4·Y5는 후속이다. Y7은 V34에서 [아래](#center-settings)대로 구현했다. Y9는 V27에서 [12.3절](#draft-q63)대로, Y1·Y2는 V28에서 [12.1절](#draft-q61)대로, Y6은 V28에서 [순서 6](#draft-beta-order)대로, Y8과 승인 대기 건수는 V29에서 [순서 6](#draft-beta-order)대로, 42·43·44는 V31에서 [아래 절](#class-change)대로, Y10은 V32에서 [아래 절](#proxy-hold)대로, 관리자 26·27과 54는 V33에서 [6절](#notices)대로 구현했다.

- `Settings`는 `openBeforeMin:i,bookBeforeMin:i,cancelBeforeMin:i,remindBeforeMin:i,waitCapacity:i`다. O2·39 모두 remindBeforeMin ≥ 1, 나머지 ≥ 0, openBeforeMin > bookBeforeMin이다. 0분·센터 OFF는 허용하지 않는다. 120분은 개발용 예시이며 회원 푸시 OFF와 독립이다.
- `NewLesson`은 `K,title:s,description:s,instructorName:s,startsAt:z,endsAt:z,capacity:i,isVisible:b,waitCapacity:i?`다. `Clock`은 `opensAt:z,bookingClosesAt:z,cancelClosesAt:z,remindAt:z`다. 정원 양수, 대기 정원 0 이상, 오픈 < 예약 마감 ≤ 시작 < 종료, 취소 마감 ≤ 시작, remindAt ≤ startsAt − 1분이다. 41 작성과 42 수정은 모두 최종 startsAt을 한국 시각으로 환산해 1절의 배타 상한 이상이면 INVALID_INPUT으로 거절한다.
- 41과 X8 `create_class`에서 `startsAt`·`endsAt`은 소수초를 생략하거나 1~6자리로 쓴다. 41에 보낸 문자열을 X8에도 그대로 넣는다. 현재 41은 소수초 7~9자리도 마이크로초까지만 반영해 성공할 수 있으나 X8은 원본을 INVALID_INPUT으로 거절하므로 6자리를 초과하는 값은 지원하지 않는다.
- `Roster`는 `B,M,name:s,status:confirmed/waiting,waitNo:long?,attendance:present/absent?`다. 대기 이력이 없으면 waitNo는 null이다. 현재 이름, 연결 끊김은 최신 사본 이름, 탈퇴는 “탈퇴 회원”으로 표시한다. 최고 관리자도 명단으로 P·전화번호·생일·성별을 받지 않는다. 예약 관리 권한이 있으면 확정 건에만 cancelReview를 추가한다.
- `Use`의 필수 키는 `title:s,startsAt:z,endsAt:z,status:confirmed/waiting/cancelled/expired,attendance:present/absent?`다. 일정 조회에 L, 수강권 조회에 P, 예약 관리에 B를 각각 더한다. 예약 관리의 확정 건은 `cancelReview:s,warningRequired:b,noteRequired:b`도 포함한다. 추가 필드는 미허용 시 키 자체가 없다.
- `Issue`는 `M,name:s,kind:count/unlimited,startsOn:d,endsOn:d,totalUses:i?,cancelLimit:i?,holdDaysLimit:i,holdCountLimit:i,classTypeIds:u[]`다.

| ID와 함수 | 입력 | 반환·조건 → 다음 |
|---|---|---|
| X3 list_join_requests | 조회 () | `{J,requestedAt:z,consented:b,Profile,phone:Phone,profileVersion:s}[]`. pending만 신청 저장 시각(created_at, UTC)·J순 → 35·37 |
| 35 list_link_candidates | 조회 (J) | `profileVersion:s,review:s,mode:new/reconnect/restore,candidates:{M,previousSnapshotId:u,nameMatches:b,birthDateMatches:b}[]`. pending만, M순. mode는 아래 검토 경로 → 36 |
| 36 approve_join | (J,mode:new/reconnect/restore,review:s,M?,previousSnapshotId:u?,confirmed:b) | J. 동의·선택·사본·신청 재검사, 변경 시 상태 → X3·35 재검토 또는 성공 후 X4 |
| 37 reject_join | (J) | J. 동의 일치 pending만, 취소 선착 시 상태. 베타에는 거절 사유 입력·저장 없음(U28). 즉시 프로필 차단 → X3 |
| X4 get_approved_link | 조회 (J) | M. approved와 연결 이력 일치만, 미승인은 권한 → X5 |
| X5 get_center_member | 조회 (M) | `M,today:d,status:active/disconnected/withdrawn,Profile,phone:Phone,passes:{PassBase,revokedAt:z?,history:Entry[]}[],bookings:Use[]`. passes는 수강권 조회에만 포함하고, 발급 기록이 없으면 빈 배열이다. today는 조회 시점의 서버 한국 날짜 D다. 회원 정보는 active 현재값, 종료 최신 사본. P순·이력 역순·예약 시작과 B순 → 허용된 업무만 |
| 38 admin_disconnect | (M) | M. active만, 종료 경합은 상태 → X5 |
| 39 update_center_settings (V34 구현) | (Settings) | C. 위 범위 밖이거나 다섯 값이 모두 지금과 같으면 입력. 기존 회차 유지. [규칙](#center-settings) → Y7·41 |
| 40 create_class_type | (name:s) | K. 공백 이름·50자 초과 입력, 동명 허용 → 41·45 |
| 41 create_class | (NewLesson) | L. 시작에서 설정 분을 각각 빼 Clock 생성, 대기 기본값은 Settings. 제약 위반과 [글자 수 상한](#text-limits) 초과는 입력 → 명단 권한이 있을 때만 X6 |
| 42 update_class (V31 구현) | (L,patch:object) | L. NewLesson의 두 정원 제외 필드와 Clock만 부분 허용. 유효 예약·대기 중 시간·종류·Clock·미노출 전환은 상태 → X6. 이동 후에도 최소 1분 전 위반은 INVALID_INPUT이다. 끝났거나 폐강한 수업은 모든 수정이 상태다(D-12) |
| 43 change_capacity (V31 구현) | (L,capacity:i,waitCapacity:i) | L. 감소하는 쪽이 유효 인원 미만이면 상태. 증가 시 빈자리 승격, 정지 센터는 승격 없음. 끝났거나 폐강한 수업은 상태 → X6 |
| 44 cancel_class (V31 구현) | (L). 앱 관리자 입력은 [U50 표](#draft-q63) | L. 종료 전 미폐강만, 나머지 상태. 대기 종료·확정 복구·대상별 폐강 알림만 → X6 |
| 45 issue_pass | (Issue) | P. active M, 시작 ≤ 종료 ≤ 9999-12-31, 한도·전체 0 이상, count 전체 필수·unlimited 전체 null, 같은 C의 K 한 개 이상, 이름 100자 이하. 위반 입력 → X5 |
| 46 revoke_pass | (P) | P. 재회수 상태. 예정 전체 정리·pass_changed → X5, 명단 권한이 있을 때만 X6 |
| 47 change_pass_end | (P,endsOn:d) | P. 시작 전 또는 단축 시 오늘 전이면 입력. 회수권은 PASS_REVOKED(사용자 결정 2026-12-21). 연장 시 홀딩 유지, pass_changed(현재와 같은 종료일이면 성공·change_end만 남기고 미발송, 사용자 결정 A 2026-12-21) → X5 |
| 48 adjust_uses | (P,delta:i,note:s) | P. count만, 0 아닌 증감·공백 아닌 사유·결과 잔여 0 이상, 위반 입력. 회수권은 PASS_REVOKED(사용자 결정 2026-12-21). 전체와 잔여 동시 변경, 기존 예약·대기 유지, pass_changed. 유실 시 X8 → UNKNOWN이면 재전송 없이 X5·운영 기록 수동 확인 |
| Y10 admin_create_hold (V32 구현) | (P,startsOn:d,requestedEnd:d) | H. 19와 같은 기간·한도·충돌 판정. 연결이 끝난 회원은 상태, 회수권은 PASS_REVOKED. pass_changed → X5 |
| 49 admin_cancel_hold | (H) | H. 예정·진행만 전액 복구, 종료 후 상태. 범위 밖 예정 정리·pass_changed → X5·X6 |
| X6 get_class_roster | 조회 (L) | `L,K,startsAt:z,endsAt:z,confirmed:Roster[],waiting:Roster[]`. 확정 B순·유효 대기 waitNo순. 참석자 개인정보는 이름만. 회원 조회 권한이 있어야 X5로 이동 |
| 50 admin_book | (M,L,P) | B. 오픈·마감·정원 면제, 중복은 상태 오류다. 상태·TIME_CONFLICT·권 오류 시 같은 C의 X5(M)·X6(L)만 갱신한다. 회원 13~17은 호출하지 않는다. X6의 유효 대기 B·M을 X5의 B·L과 맞춰 X5의 P를 기본 선택한다. 대기 시 B 유지·P 교체 가능, 대기 없으면 새 B, 확정은 booked → X6·X5 |
| 51 admin_cancel_booking | (B,note:s?,cancelReview:s,warningConfirmed:b) | B. 직전 X5 대조와 아래 경고 후 제출한다. confirmed만, 아니면 상태. 종료 시점부터 공백 아닌 사유 필수. 마감 후 가능, 한도 소비 없이 복구 → X5, 허용된 경우 X6 |
| 52 admin_cancel_wait | (B) | B. 유효 대기만, 승격 뒤 상태. wait_ended 생성 → X6 |
| 53 set_attendance (V29 구현) | (B,attendance:present/absent) | B. 시작 정각 이후 확정만, 그 외·같은 값·폐강은 상태. 확인 전으로 되돌리지 않는다. 정정 이력 유지, 차감·알림 없음 → X6. 앱 관리자 입력은 [U50 표](#draft-q63) |
| 54 publish_announcement (V33 구현) | (title:s,body:s,isPinned:b) | G. 공백 제목·본문과 상한 초과는 입력. [규칙](#notices). active별 알림까지 함께 확정 → 26·27 |
| 공지 수정 update_announcement, 공지 삭제 delete_announcement (V38 구현) | 수정 (G,title:s,body:s,isPinned:b), 삭제 (G) | G. 알림은 만들지도 고치지도 않는다. 지운 공지는 STATE_CHANGED. [규칙](#notices) → 26·27 |

X3와 35의 profileVersion은 C·J와 현재 신청자 네 필드(번호 포함)에 묶인 서버의 불투명 비교값이다. 각각 반환 프로필 또는 review와 같은 시점에 계산한다. 다르면 선택·확인을 폐기하고 X3부터 다시 표시한다. 35 뒤 변경은 36의 review 재검사에서 막고 X3·35부터 다시 검토한다.

35는 같은 C·N의 disconnected가 있으면 번호와 무관하게 reconnect 한 건을 강제한다. 없으면 withdrawn M별 최신 사본에서 번호 일치 전부를 찾는다. 이름은 공백 제거, 생일은 날짜로 비교한다. 후보가 있으면 restore 경로에서 한 건 또는 new를 명시 확인하고, 없으면 new다. restore는 후보 선택 뒤 “이 회원에게 예전 기록과 수강권이 보이게 돼요”라고 별도로 확인한다. 취소하면 전송하지 않는다. 36은 해당 확인까지 마친 후 confirmed=true를 보낸다. new는 M·사본 모두 null, 나머지는 선택한 쌍 필수다. review는 서버가 현재 신청·센터·프로필·후보와 사본으로 다시 계산하는 불투명 값이다. 승인 시 새 순서는 전체 active 최대+1이며 인계된 M의 권·출석은 보존하고 이전 계정 알림은 넘기지 않는다.

42의 시작 이동은 Clock도 같은 간격으로 옮긴다. 충돌하는 명시 시각은 별도 수정한다. 46·단축 47은 예정 홀딩 전액 취소, 진행 홀딩은 오늘까지로 끝내고 홀딩 정리로 권 종료일을 바꾸지 않는다. 47은 입력 종료일 밖의 예정 건만, 46은 시작 전 전부를 정리한다. 지난 대리 예약은 현재 만료라도 당시 기간·홀딩을 보고 회수권은 막는다.

<a id="class-change"></a>

**42·43·44 수업 변경(V31 구현)**

[V31](../../backend/src/main/resources/db/migration/V31__class_changes.sql)에서 구현했다. 세 호출 모두 결과는 `{classId}`이고 없는 수업과 다른 센터의 수업은 똑같이 ACCESS_DENIED다. 42·44는 `class_manage` 코치·최고 관리자·앱 관리자, 43은 최고 관리자·앱 관리자가 쓴다. 판정은 종료 시각을 기준으로 한다. 시작한 뒤라도 끝나기 전이면 처리하고 종료 정각부터 STATE_CHANGED다. [정지한 센터](#center-status)에서는 앱 관리자만 처리한다.

| 호출 | 본문 | 규칙 |
|---|---|---|
| 42 | `{classTypeId?,title?,description?,instructorName?,startsAt?,endsAt?,isVisible?,opensAt?,bookingClosesAt?,cancelClosesAt?,remindAt?,requestId}` | 바꿀 항목만 보내며 하나 이상 필요하다. null과 모르는 키, 두 정원은 INVALID_INPUT이다 |
| 43 | `{capacity:i,waitCapacity:i,requestId}` | 두 값 모두 필수다. 문자열과 소수는 INVALID_INPUT이다 |
| 44 | 직원 `{requestId}`, 앱 관리자 `{expectedConfirmedCount:i,expectedWaitingCount:i,reason?,requestId}` | 직원이 대조값이나 사유를 보내면 INVALID_INPUT이다 |

- **42의 시각** · `startsAt`만 바꾸면 예약 오픈·예약 마감·취소 마감·알림 시각이 같은 간격으로 움직인다. `endsAt`은 따로 보내야 바뀐다. `startsAt`과 네 시각 중 하나를 한 요청에 함께 보내면 INVALID_INPUT이다. 시작을 옮긴 뒤 네 시각을 다른 요청으로 고친다. 최종 값이 41의 시각 순서를 어겨도 INVALID_INPUT이다.
- **42와 예약자** · 유효한 예약이나 대기가 있으면 수업 종류, 시작·종료, 네 시각, 미노출 전환은 STATE_CHANGED다. 저장된 값과 같은 값은 변경으로 보지 않는다. 제목·설명·강사와 노출 전환은 가능하고 알림을 보내지 않는다. 취소 이력만 있는 수업에는 이 제한이 없다.
- **42의 글자** · 공백뿐인 제목은 INVALID_INPUT이다(D-11). 설명과 강사는 빈 값을 받는다. V32부터 41도 같다. 전에 만든 빈 제목 수업은 그대로 두며 조회·예약·폐강과 다른 칸의 수정을 막지 않는다.
- **41·42의 숫자와 시각(V32)** · 41의 두 정원도 43처럼 정수만 받는다. 소수와 숫자 문자열은 INVALID_INPUT이다. `3.0`은 3이다. 42의 시각이 UTC로 서기 1년보다 앞서면 INVALID_INPUT이다. 이 규칙이 생기기 전에 끝난 요청의 재전송과 X8은 원래 결과를 돌려준다.
- **43** · 줄이는 쪽만 현재 유효 인원과 비교한다. 대리 예약으로 확정이 정원을 넘은 수업도 정원을 그대로 두거나 늘릴 수 있다. 늘리면 대기 순서대로 확정하고 차감·알림은 기존 [승격](05-database-functions.md#order)과 같다. 취소 마감이 지난 대기는 승격하지 않는다.
- **44** · 확정은 원래 수강권에 1회씩 복구하고 직접 취소 한도는 쓰지 않는다. 회수했거나 기간이 끝난 수강권에도 복구한다. 대기는 차감이 없어 복구도 없다. 빈자리 승격은 하지 않는다. 확정·대기자 가운데 등록 중인 회원마다 폐강 알림 한 건을 보내고 개별 취소·대기 종료 알림은 만들지 않는다. 취소 마감이 이미 지난 대기는 폐강보다 먼저 대기 종료로 정리된다. 되돌릴 수 없다.
- **44의 대조(앱 관리자)** · 두 인원은 X6이나 Y2에서 읽은 값이다. 잠금 뒤 현재 인원과 다르면 사유와 무관하게 STATE_CHANGED다. 확정이 1명 이상이면 `reason`이 필수이고, 0명이면 `reason`을 보낼 수 없다.
- **변화 없는 요청** · 값이 모두 같은 42와 같은 정원의 43도 성공이며 활동 이력에 남는다.

<a id="proxy-hold"></a>

**Y10 대신 홀딩 신청(V32 구현)**

[V32](../../backend/src/main/resources/db/migration/V32__admin_create_hold.sql)에서 구현했다. POST `…/passes/{passId}/holds`, 본문 `{startsOn:d,requestedEnd:d,requestId}` → `{holdId}`다. `pass_manage` 코치·최고 관리자·센터를 고른 앱 관리자가 쓴다. 사유는 받지 않으며 `reason`을 보내면 INVALID_INPUT이다.

- **판정** · 회원의 19와 같은 함수가 기간, 연장 뒤 종료일 상한, 남은 일수와 횟수, 다른 홀딩·예약·대기를 같은 순서로 본다. 한도를 넘기는 예외는 없다. 성공하면 종료일이 홀딩 일수만큼 늦어지고 남은 일수와 횟수 1회가 준다.
- **거절** · 다른 센터의 권과 없는 권은 똑같이 ACCESS_DENIED다. 연결을 끊었거나 탈퇴한 회원의 권은 STATE_CHANGED, 회수권은 PASS_REVOKED다. 그다음 기간은 INVALID_INPUT, 한도는 HOLD_LIMIT_EXCEEDED, 충돌은 HOLD_CONFLICT다. [정지한 센터](#center-status)에서 직원은 STATE_CHANGED이고 앱 관리자는 된다.
- **신청 뒤** · 회원의 20·21과 관리자의 47·49가 회원이 직접 신청한 홀딩과 똑같이 처리한다. 17과 X5에 신청한 사람은 나오지 않는다. 신청한 사람은 [Y9](#draft-q63)에서 본다.
- **알림** · 회원에게 pass_changed 한 건을 보낸다. 제목은 “수강권 변경”, 본문은 “10회권 홀딩이 신청됐어요. 1월 25일~29일(5일, 1회 사용), 종료일 3월 31일 → 4월 5일”이다. 끝나는 달이 다르면 “1월 30일~2월 3일”, 하루면 “1월 25일 하루(1일, 1회 사용)”로 쓴다. 연도는 올해가 아닐 때만 쓰고 바로 앞 날짜와 같으면 줄인다. 60자를 넘으면 수강권 이름을 줄이되 일곱 글자(줄임표 포함)는 남긴다. 달이나 해가 바뀌면 60자를 넘을 수 있다. 19는 전과 같이 알림이 없다.

<a id="center-settings"></a>

**센터 설정과 수업 템플릿(V34 구현)** · [V34](../../backend/src/main/resources/db/migration/V34__center_settings_and_class_templates.sql)에서 구현했다. 모두 관리자 호출이다.

| ID | 경로 | 입력 → 결과 |
|---|---|---|
| Y7 | GET `…/settings` | `{Settings}`. 다섯 값뿐이다 |
| 39 | PUT `…/settings` | `{Settings,R}` → `{centerId}` |
| TM1 | GET `…/class-templates` | `{classTemplateId:u,classTypeName:s,Template}[]`. 이름(코드 포인트 순)·ID 오름차순의 전체 배열. 없으면 `[]` |
| TM2 | POST `…/class-templates` | `{Template,R}` → `{classTemplateId}` |
| TM3 | PUT `…/class-templates/{classTemplateId}` | `{Template,R}` → `{classTemplateId}` |
| TM4 | POST `…/class-templates/{classTemplateId}/delete` | `{R}` → `{classTemplateId}` |

`Template`은 `name:s,classTypeId:u,title:s,description:s,instructorName:s?,durationMinutes:i(1~1440),capacity:i(1 이상),waitCapacity:i?(0 이상),isVisible:b`다.

- **자격** · Y7·39는 최고 관리자와 센터를 고른 앱 관리자만 쓴다. 코치는 12종을 모두 가져도 ACCESS_DENIED다. TM1~4는 `class_manage` 코치도 쓴다. 정지한 센터에서 조회는 되고 직원의 변경은 STATE_CHANGED이며 앱 관리자는 변경할 수 있다. 중요 변경(U50)이 아니어서 앱 관리자도 `reason`을 보내지 않는다. 센터 쪽 이력에는 앱 관리자의 역할만 보인다.
- **39의 적용** · 바꾼 뒤에 개설하는 수업부터다. 이미 개설한 수업은 예약 오픈·마감·취소 마감·알림 시각과 대기 정원이 그대로이고, 42로 시작을 옮겨도 자기 간격을 지킨다. 개설(41)과 겹치면 먼저 처리된 쪽을 따라 한 벌의 값만 쓴다. 회원 앱의 09와 지금 있는 수업의 13·14는 달라지지 않는다.
- **39의 입력** · 다섯 값을 늘 모두 보낸다. V39부터 네 시간 값의 상한은 1년(525,600분)이고 넘으면 INVALID_INPUT이다. 전에 저장된 1년 넘는 값은 같은 값으로 다시 보내면 받으므로 다른 칸의 저장을 막지 않는다. 그 칸을 바꿀 때는 1년 이하여야 한다. 저장된 값과 견주는 검사라 상한을 넘겨 거절된 요청의 X8은 UNKNOWN이다. `waitCapacity`의 상한은 int32다. 다섯 값이 모두 지금과 같으면 INVALID_INPUT이다. 설정이 없는 센터는 빈 값이 아니라 INTERNAL_ERROR다.
- **템플릿과 수업** · 템플릿은 개설 화면을 채우는 값이다. 개설(41)에는 템플릿 ID를 보내지 않으며, 템플릿을 고치거나 지워도 개설한 수업은 그대로다. `waitCapacity`의 null은 개설할 때 센터 기본값을 쓴다는 뜻이다.
- **템플릿 입력** · 이름은 겹칠 수 있다. 공백뿐인 이름·제목과 [상한](#text-limits)을 넘는 글은 INVALID_INPUT이다. 설명은 빈 글을 허용하지만 빼거나 null로 보낼 수 없다. 강사는 생략, null, 공백이 모두 미입력이고 null로 저장한다. 다른 센터의 종류와 없는 종류는 똑같이 ACCESS_DENIED다. 그 밖의 글은 저장한 그대로 돌려준다.
- **TM3** · 아홉 값 전부를 바꾼다. 생략한 강사와 대기 정원은 null이 된다. 값이 모두 같아도 42처럼 성공하고 이력 한 건이 남는다.
- **TM4** · 되돌릴 수 없다. 이 센터에서 지운 템플릿을 새 R로 고치거나 지우면 STATE_CHANGED, 다른 센터의 템플릿과 없는 템플릿은 똑같이 ACCESS_DENIED다. 같은 R의 재전송과 X8은 첫 결과를 준다.
- **함께 고칠 때** · 39와 TM3은 기대 버전을 받지 않고 나중 저장이 통째로 남는다(D-10). 두 사람의 값이 섞이지는 않는다.
- **수업 종류** · 종류의 이름 변경과 삭제 호출은 없다. 템플릿이 쓰는 종류의 행은 DB가 삭제를 막는다.

<a id="text-limits"></a>

**글자 수 상한(2026-12-22 확정)**

| 칸 | 상한 | 적용 |
|---|---:|---|
| 수업 제목 | 100 | 41·42 |
| 수업 설명 | 2,000 | 41·42 |
| 강사 이름 | 50 | 41·42 |
| 수업 종류 이름 | 50 | 40 |
| 수강권 이름 | 100 | 45 |
| 템플릿 이름 / 제목 | 100 / 100 | TM2·TM3 |
| 템플릿 설명 / 강사 이름 | 2,000 / 50 | TM2·TM3 |
| 공지 제목 / 본문 | 100 / 5,000 | 54, 공지 수정 |

[센터 정보](#platform-centers)와 같이 코드 포인트로 센다. 이모지 하나가 둘 이상으로 세어질 수 있다. 넘으면 INVALID_INPUT이다. 이미 저장된 더 긴 값은 그대로 두고 조회·예약·폐강을 막지 않는다. 42는 실제로 바뀌는 칸만 검사하므로 긴 옛 값을 그대로 다시 보내도 된다. 상한을 적용하기 전에 끝난 요청의 재전송과 X8은 원래 결과를 돌려준다.

**51 대리 취소와 단건 X8**

1. 회원 상세에서 예약을 고르면 명단·일정·수강권 조회 없이 진행한다. 명단에서 고르면 확정 B·M·cancelReview를 사용한다. 취소 화면 진입과 제출 직전 각각 X5(C,M)에서 같은 B의 confirmed 상태와 선택한 cancelReview를 대조한다. 대조값은 C·B·M·L·P와 경고 여부에 대응하는 불투명한 64자리 소문자 16진 문자열이다. 화면에서 생성하거나 P를 추정하지 않는다.
2. warningRequired는 원 수강권의 endsOn이 서버 한국 날짜보다 앞서거나 revokedAt이 있을 때 true다. 오늘까지 유효하면 false다. true이면 “횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요”를 알리고 직접 확인받는다. noteRequired는 수업 종료 정각부터 true다. 대조 실패나 상태·경고 변경 시 제출을 멈추고 다시 확인한다. PC 시각이나 회원 09·14는 사용하지 않는다.
3. 본문은 `{requestId,note?,cancelReview,warningConfirmed}`다. 경고를 보고 확인했으면 true, 없으면 false를 보낸다. 서버가 잠금 뒤 확정 상태·대상·경고와 사유 조건을 다시 확인한다. 대조값 또는 확인 불일치와 상태 변경은 STATE_CHANGED, 두 키 누락·형식 오류나 종료 뒤 공백 사유는 INVALID_INPUT이다. 최고 관리자의 기존 입력은 두 키를 모두 생략할 수 있다.
4. X8은 원 C·R, operation `admin_cancel_booking`, input `{bookingId,note,cancelReview,warningConfirmed}`를 사용한다. 사유가 없으면 note는 null이다. 기존 최고 관리자 입력은 두 키를 모두 뺀 원래 형식으로만 대조한다. 성공 뒤 확정 상태가 바뀌어도 같은 입력이면 DONE과 B를 반환한다. 현재 업무 권한은 매번 검사한다. UNKNOWN에서 원 변경은 재전송하지 않는다.

45는 권 이름·종류·기간·횟수 또는 무제한을 pass_issued 본문에 적는다. 46~49와 Y10은 처리 거래당 대표 pass_changed 한 건에 해당 권 이름과 변경 내용을 담는다. 예외로 47이 현재와 같은 종료일이면 효과가 0이라 성공 처리하고 change_end 기록만 남기며 pass_changed는 보내지 않는다(사용자 결정 A, 2026-12-21). 46은 회수 전후 상태, 47은 전후 종료일, 48은 전체·잔여 전후 횟수, 49는 취소 구간·전후 종료일과 복구 일수·횟수를 적는다. 관리자 메모는 제외한다. 홀딩 정리가 있으면 예정 취소·진행 단축의 원래 구간과 처리 후 구간 또는 취소 상태, 복구량을 함께 적는다. 이미 조기 종료된 건은 다시 정리하지 않는다. 46·47·49는 취소 확정·복구량, 종료 대기와 유지 예약을 구분하고 5절 일괄 순서를 적용한다. 연결 중인 회원의 개별 booking_cancelled·wait_ended와 승격 알림은 별도다. 해제 중 일반 알림은 생성하지 않는다. 50은 대기에서 바뀌어도 promoted 대신 booked 한 건이다.

<a id="server"></a>

## 8. 서버 전용 및 내부 호출 경계

아래는 현재 서버 전용이다. 최초 앱 관리자 생성과 단독 복구는 운영 CLI에서만 실행한다. [센터 직원 발급·초기화](#staff-accounts)는 별도 진입점이고 웹에서는 [센터 개설·기본 정보 수정](#platform-centers)을 쓰며 예약 설정은 [39](#center-settings)로 바꾼다. Spring 안의 예약 작업·발송 작업자와 운영 CLI가 private의 허용 함수만 실행한다. 성공은 내부 값이며 SQL 인자·거래·검산은 [05](05-database-functions.md#jobs), 실행 주체와 열 권한은 [06](06-security.md)에 따른다. 서버 인증 실패는 진입 거절, 업무 위반은 변경 없이 종료, 일시 실패는 다음 주기에 같은 대상으로 다시 실행하되 S6~S8은 아래 점유·유실 규칙을 따른다.

| ID·전용 주체 | 입력 → 출력과 후속 |
|---|---|
| O1 약관 담당 | publish_terms(id:u,kind:W의 종류,version:s,documentUrl:s,effectiveAt:z,isRequired:b) → id:u. 종류별 버전·적용 시각 중복 거절. 세 종류 모두 isRequired=true 필수다. false·누락·null은 INVALID_INPUT이다. 게시는 W 먼저다. (1) 저장소의 약관 원본에 원문 HTML과 `confirmed: false` manifest 항목을 추가해 리뷰하고(id는 원본에서 정함) W에 배포한다. (2) 배포본을 원본과 대조한다. (3) 같은 manifest에서 만든 입력의 미리보기를 대조한 뒤 publish_terms로 02 행을 만든다(02.id = W의 term_id). (4) 02 행·manifest·HTML meta를 최종 대조한다. (5) `confirmed: true`로 W를 배포하고 확인한다. (5)까지 게시 마감(t − 여유)에 끝낸다. t(effectiveAt)는 게시 작업 시각 + 여유로 두고 즉시 시행은 금지하며, 예외는 해당 종류의 manifest 항목과 02 행이 모두 0건인 최초 게시와 배포 대상 설정값이 운영 W 호스트·운영 DB 프로젝트가 아닌 로컬·시험뿐이다(게시 스크립트가 판정). 02 행 생성 전 실패는 미확정이라 W와 DB가 함께 옛 버전을 유지한다. 마감 전이면 다시 시도하고, 내용을 바꾸거나 마감을 넘기면 원 항목 철회 + 새 id·새 t로만 재게시한다. (4) 불일치면 확정하지 않고 새 id·새 t의 정정 항목을 같은 순서로 게시한다. (5) 실패는 t 이후에도 허용하는 확정 재시도로 복구한다. 마감 시각에 예약 점검이 W·DB를 다시 대조하고 통과하지 못하면 O1·운영 담당에게 알린다. 여유·마감 간격 수치, 알림 채널, 담당자, 재시도 간격·횟수, DB 값 오기 때 정정 항목의 t를 정하는 기준은 O1 관리자 약관 게시 기능 설계 때 정한다([호스팅 결정](terms-site-hosting.md) 4.3). 회원은 03에 현행 가입 약관 UUID 두 개, 06에 현행 센터 제공 약관 UUID 한 개를 제출한다. 서버는 각 성공 거래에서 동의를 생성한다. |
| O2 센터 담당 | provision_center(Center,Settings) → C, edit_center(Center) → C. 공백 이름 거절, 생성 때 설정 동시 저장 → 05 |
| O3 권한 담당 | grant_admin(C,U,id:u) → A, revoke_admin(C,A) → A. 활성 단일 소속과 같은 C만 부여한다. id는 새 A다. 이미 회수된 같은 A는 그대로 반환한다. 재부여 후 X8은 새 A의 결과만 읽는다 |
| O4 배포 담당 | release_version(X1의 반환 필드) → platform:Platform. 0 ≤ 최소 ≤ 최신, 최신 역행 금지 → X1 |
| S2 센터 작업(@Scheduled + ShedLock) | due_centers(t,operation) → C 목록. call_system_command(t,operation,C) → 처리 수 i. 매분 expire_waits, 30초마다 remind_classes, 한국시간 10·13·16·19시 remind_passes. 센터별 한 거래로 마감 대기를 종료하거나 21과 해당 표식을 기록한다. 재실행 신규 효과가 없으면 0건 |
| S3 정리 작업 | 매시간 prune_notifications(t), prune_auth(t,보관 초), prune_command_results(t) → 삭제 수 i. 21·25 생성 30일 경과(기기 등록은 원 세션 종료도 필요), 32·33 만료와 34·35 발송·실패 7일 경과 재검사. 23은 32 삭제 때 연쇄 삭제 |
| S5 미완료 정리 작업 | 10분마다 incomplete_accounts(cutoff:z)로 U를 선별하고 cleanup_incomplete(U,cutoff:z) → 정리 수 i. member 계정만, 관리자·완료 제외. U 잠금 아래 재검사 후 같은 거래에서 계정과 세션을 지운다 |
| S6 발송 작업자 | V37 구현([인자와 결과](05-database-functions.md#push-v37)). claim_push(outboxId:u,leaseSeconds:i) → 0건 또는 attempt:i,leaseUntil:z. 도래 pending·점유 만료 sending만 양수 기간 점유, 시도 증가와 승인 번호 초기화 → S7 |
| S7 준비 전용 | prepare_push(outboxId:u,attempt:i) → 0건/skipped 또는 token:s,F,V,S,registeredAt:z,leaseUntil:z,pushBefore:z?,reference:s. 6절의 N 귀속·전체 및 종류별 ON 등 발송 조건을 다시 검사하고 현 시도·미만료·승인 번호 NULL인 sending에서만 수신 거절을 skipped로 바꾼다. 허용은 같은 조건으로 승인 번호를 현 시도로 원자적으로 갱신한 한 건만 반환한다. 중복은 무변경 0건. 커밋 후 기한 내 업체 한 번 호출 → S8 |
| S8 결과 전용 | finish_push(outboxId:u,attempt:i,result:s,errorCode:s?,V,S,registeredAt:z) → 반영 수 i. 현재 점유·시도·승인 번호·기한 불일치 0건. sent, 재시도 pending, 최종 failed. 무효 토큰은 같은 등록만 삭제. S7 확정 롤백은 유효한 같은 점유로 재시도한다. S7 승인 응답 유실은 발송·같은 점유 재준비 없이 만료 후 S6부터, 업체 응답 유실은 S8에서 재시도 pending으로 처리한다. 외부 전달은 중복될 수 있다. 재시도 간격 30초 → 2분 → 10분 → 1시간 → 6시간, 점유 60초는 기존 결정대로 |
| S9 수신 함수 | private.read_push(U,S,reference:s,V) → E6, private.resume_push(U,S,V) → E7. Spring이 검증한 U·S와 앱의 필수 V를 전달하며 등록 불일치는 [], 토큰 반환 금지 |

S1(예약 실행기), S4(탈퇴 Edge), S10(종료 Edge), S11(Spring 전용 진입점)은 [1절 대응표](#id-map)대로 없어졌다.

**서버 비밀**. 접근 토큰 서명 키, 갱신 토큰·인증번호 해시 비밀, SMS·푸시 업체 키, DB 자격은 Spring의 서버 비밀로만 두고 앱·웹·로그에 남기지 않는다([06 6절](06-security.md#spring)). 전환 전의 탈퇴 복구 서명(`X-Recovery-Proof`, Vault 개인 키), Functions 기본 비밀 격리, Auth 관리 삭제 자격 분리는 해당 경로가 없어져 폐기했다.

S2의 시작 전 알림은 미폐강·확정·등록 상태에서 확정과 최근 승인 모두 remindAt 이하, remindAt ≤ t < 시작이고 삽입 직전과 실제 저장 시각도 시작 미만일 때만 만든다. 예약별 표식을 알림과 함께 기록해 이력 삭제 후에도 반복하지 않는다. 만료 알림은 등록·미회수(소진 포함)이며 D와 삽입 직전·저장 시 한국 날짜가 모두 종료 5일 전이어야 한다. 같은 P·종료일은 한 번이다. S5 미완료 경계는 마지막 활동부터 1시간 초과다. 마지막 발송·로그인 중 늦은 활동을 재검사하고 둘 다 없으면 보류한다. U 잠금 아래 member 계정 여부, 가입 부재·관리자 계정과 매핑 부재·활동 시각을 재검사한다. 번호로 새 소유자를 찾지 않는다.

### 내부 전용 색인

다음은 상위 거래의 검증 문맥만 받는다. 외부 입력으로 내부 모드·작업 주체·검사 제외 대상을 지정할 수 없다. 아래 이름과 동명 core 업무 구현은 외부 호출 목록에서 제외한다.

| ID | 상위 호출과 내부 처리 |
|---|---|
| I1 | 보호 진입점·정책 → private.check_actor. 13·14 → private.class_counts(숫자만), 지난 상세 → private.past_pass_name(이름만) |
| I2 | 변경 → private.call_command, private.run_command, private.resolve_result. 판정 시각·주체·해시 대조 후 업무 분기, 일시 실패는 저장점 없이 오류로 거래 전체 롤백(Spring이 TEMPORARILY_UNAVAILABLE로 변환) |
| I3 | 03·06 → core.check_terms. A6 → change_phone(계정과 01.phone 동시 변경). 충돌은 거래 롤백 |
| I4 | 36 → private.max_active_order, 34 → private.withdrawal_centers, 07·08·34 → core.erase_join, 12·38·34 → core.disconnect. 해제 시 private.skip_disconnected_push로 일반 미발송만 중단. V8: 12·38만 core.disconnect를 부른다(34는 같은 정리 함수를 직접). V37에서 발송 중단을 이었고 34는 연쇄 삭제로 24가 사라진다 |
| I5 | 13·14·22~25·관리자 변경 → core.check_booking, core.close_bookings, core.promote_waitlist. 상태 전이마다 core.record_booking_event |
| I6 | 권·예약 효과 → core.apply_ledger, core.refresh_exhaustion. 사건별 core.notify는 수신자·원인 키 중복 검사 후 DB 21을 생성하고 생성 당시 전체·종류별 ON인 유효 S 기기에만 같은 거래에서 DB 24 추가. 이후 ON 소급 없음 |

<a id="example"></a>

## 9. 가상 요청과 결과

아래는 연습 센터 C1, 회원 하늘 N1, 관리자 한 명의 가상 사례다. 표 안 C1·J1·R1 등은 서로 다른 UUID의 축약이다. 같은 기호는 같은 값이다. 날짜는 2027년 한국 날짜다. 성공은 봉투 안 data, 실패는 retryable=false인 code로 줄였다. 변경은 22의 예처럼 한 번의 요청으로 결과를 받는다. 실패 분기는 직전 성공을 바꾸지 않는 별도 시도다.

| 순서 | 앱 입력 | 관찰할 결과 |
|---|---|---|
| 가입 | 01(phone="01000000001") → A1·A2 → 02 false → A4 → 03(name="하늘",birthDate="2000-05-06",gender="female",termIds=[T서비스,T개인],R1) | `{memberId:N1}`. 이전 버전이면 TERMS_CHANGED → W부터 다시 동의 |
| 신청 | 06(C1,T제공,R2) → X3(C1) | `{joinRequestId:J1}`, 동의 true. 07 선착 분기에서는 36으로 연결 불가 |
| 인계 | 35(C1,J1) → 36(C1,J1,restore,"rv1",M1,사본1,true,R3) | 동일 번호 두 후보 중 profileVersion 일치 확인 후 M1 선택·기록 공개 재확인. `{joinRequestId:J1}` → X4(C1,J1)은 `{centerMemberId:M1}`. 사본 교체 시 STATE_CHANGED |
| 발급 | 45(C1,M1,"그룹 3회",count,01-01,01-31,3,null,7,2,[K1],R4) | `{passId:P1}`, 17의 passes에서 3/3, manageableHolds=[], 취소 제한 없음. 전체 −1은 INVALID_INPUT |
| 예약 | 01-10 18시 K1 수업 L1의 14에서 cancelClosed=false, P1의 afterBooking=2 확인 후 22(L1,P1,R5) | B1 확정, 잔여 2. 다른 회원이 마지막 자리를 먼저 얻으면 CLASS_FULL, 차감 없음 |
| 마이페이지 | B1을 취소하지 않은 별도 분기에서 폰 날짜가 01-11이어도 09에서 C1 active와 today="2027-01-10" 확인 → 16(C1,2027-01-10,9999-12-31) | 서버 01-10 17시에는 B1이 upcoming으로 보이고 18시 정각에는 past로 제외된다 |
| 대기·취소 | 만석인 L1에 다른 회원이 24(L1,P2,R6) → B2. 하늘은 14의 choices=[]·selectedPassId=P1과 17에서 횟수제 잔여 2·취소 무제한을 확인하고 1회 복구 안내 후 16시 마감 전 23(B1,R7) | B1 취소·P1 잔여 3, B2 그대로 승격·P2 1회 차감. 옛 25(B2,R8)는 STATE_CHANGED. 마감 정각에 23을 처음 보낸 분기는 CANCEL_CLOSED |
| 홀딩 | 19(P1,01-15,01-19,R9) → H1. 01-17에 21(H1,R10) | 종료 02-05 → 02-03, 잔여 4일·1회. 당일 새 19는 HOLD_CONFLICT, 21 재종료는 STATE_CHANGED. 01-18부터 사용. 02-04에 확정이 남는 분기면 HOLD_CONFLICT로 전부 유지 |
| 장기권 경계 | 별도 종료일 9999-12-31인 P3에 한도가 남아 있을 때 19(P3,01-15,01-15,R16) | 연장 결과가 상한을 넘어 INVALID_INPUT. 17·X5에서 종료일과 잔여 한도 불변 |
| 푸시 | 예약 전 32("demo-token",ios,true,R11) → V1. 예약 직후 E6("opaque1",V1) | `[{notificationId:F1,centerId:C1,kind:booked,title:"예약 확정",body:"1월 10일 18시 그룹 수업",classId:L1,classDate:"2027-01-10",registrationResult:null,passId:null,announcementId:null,pushBefore:null}]`. 같은 U·S로 32("demo-token-2",ios,true,R17) → V2 후 E6("opaque1",V2)와 E6("opaque1",V1)은 []이고 같은 등록의 다음 복귀에서 E7(V2)에도 F1 없음 |
| 다른 센터 푸시 | C2에서 F1 탭 → 09에 C1 active → C1 선택 → 29(C1,F1,R12) | 13(C1,01-10)으로 이동. 별도 거절 F2·해제 F3는 C2 내역에서 각각 29(null,F2,R14)·29(null,F3,R15) 후 28·09를 갱신하고 선택 유지 |
| 관리자 조정 | 48(C1,P1,1,"추가",R13) 성공 응답 유실 뒤 원 A 확인 직후 권한 재부여 | 새 A로 X8이 UNKNOWN이어도 재조정 0회, X5와 운영 기록 대조 |
| 공지 | 26(C1)이 빈 목록 → 02 true → 09에 C1 active | 빈 목록 표시. 다른 폰에서 로그아웃(E1)한 세션으로 27(C1,G1)을 부르면 SESSION_INVALID이고, 미결이 없고 같은 U·S일 때만 로컬 정리 후 로그인으로 이동 |

### 22의 전송 예

L1·P1·R5는 다음 세 UUID다. 앱 입력을 HTTP 요청으로 보낸다(경로는 업무 기준선 2부에서 확정).

```http
POST /api/v1/bookings
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "classId": "10000000-0000-4000-8000-000000000001",
  "passId": "20000000-0000-4000-8000-000000000001",
  "requestId": "30000000-0000-4000-8000-000000000005"
}
```

Spring이 DB 인자 `class_id`·`pass_id`·`request_id`로 바꿔 한 거래로 실행한다. 다음 배열은 순서대로 서버 성공 응답(HTTP 200)과 화면이 재조회 값을 보충한 성공 예다.

```json
[
  {"ok":true,"data":{"bookingId":"50000000-0000-4000-8000-000000000001"},"error":null},
  {"ok":true,"data":{"bookingId":"50000000-0000-4000-8000-000000000001","status":"confirmed","remainingUses":2,"cancelsLeft":null},"error":null}
]
```

응답 유실 시 X8의 앱 입력이다. 결과가 있으면 `{"state":"DONE","result":{"bookingId":…}}`로 같은 B1을 확인하며 P만 바꿔 R5를 재사용하면 REQUEST_CONFLICT다.

```json
{
  "operation":"book_class",
  "requestId":"30000000-0000-4000-8000-000000000005",
  "centerId":"60000000-0000-4000-8000-000000000001",
  "input":{"classId":"10000000-0000-4000-8000-000000000001","passId":"20000000-0000-4000-8000-000000000001"}
}
```

만석 거절과 통신 실패는 화면에서 다음처럼 구별한다.

```json
[
  {"ok":false,"data":null,"error":{"code":"CLASS_FULL","retryable":false}},
  {"ok":false,"data":null,"error":{"code":"TEMPORARILY_UNAVAILABLE","retryable":true}}
]
```

앞의 것은 HTTP 409, 뒤의 것은 HTTP 503이다. 뒤의 것이 잠금 대기 초과라면 앱은 같은 R5로 최대 2회 자동 재시도한다.

<a id="test"></a>

## 10. 기획 및 검증 대조표

[02 3~4절](../foundation/02-requirements.md)의 P0를 기준으로 한다. 화면 배치·테마·키보드·권한 팝업은 앱 책임이다. P1·P2의 소셜 로그인·결제·통계·이미지·추가 테마 등은 이 계약에 포함하지 않는다.

| 기획 범위 | 호출과 기대 결과 |
|---|---|
| AUTH-01~11, SET-01~03 | W·01~04·A1~A6·X2. 로그인 유지, 가입·복구·번호 변경, 프로필 표시 |
| CTR-01~09, HOME-01~10, SET-09~12 | 05~12·17·28·35~38. 센터 없음, 승인 후 첫 센터와 수강권, 전환·정렬·점 표시 |
| CLS-01~11, BKG-01~16, MY-01~03 | 09·13~16·22~25·X2·39~44·50~53. 오늘 주간 기본, 상세·순위·취소·출석 반영 |
| PASS-01~10 | 17~21·45~49. 카드·내역·홀딩과 차감·복구 표시 |
| ANN-01~05, NTF-01~07, SET-05~06 | 26~32·54·공지 수정·삭제·E6~E7. 고정 공지·알림 범위·읽음·설정과 동일 본문 |
| SET-07~08·13~17, APP-01~05 | X1·W·34·E1. 시스템 테마 기본, 업데이트 차단, 오류·빈 목록·복귀 갱신, 로그아웃·탈퇴 |

아래는 [05의 재현 조건](05-database-functions.md#tests)을 적용할 후속 계약 시험이다. 실제 서비스에서 실행한 결과는 아니다.

| 사례 | 대상 | 입력 조건과 기대 결과 |
|---|---|---|
| T01 | AUTH 01~03·A1~A5·E1·04 | 미가입 찾기 발송 0, 찾기 A2 뒤 미완료는 이번 S 종료, 02 true·동일 유효 S로 재시작 시 A4 미시도는 새 암호 입력 복귀, A4 유실은 09·32·자동 재전송 0회와 서버 상태 확인 뒤 재개, 성공 확인은 이 S의 로그인 유지와 같은 U의 다른 S 종료(그 기기의 다음 요청은 SESSION_INVALID, 사용자 결정 2026-12-20), 관리자 차단, 만 14세 경계와 중복 가입 한 벌. W 두 응답의 버전 불일치 시 동의 중단, 가입 A2 직후 02 전 재시작·타 기기 가입으로 03 미시도에 02 true면 기가입 안내·이번 S만 종료 후 로그인(09·A4·03 0회), 03 유실 뒤 02 true만 09로 복구(03 반복 0회), 가입 A2·A4 뒤 재시작과 03 유실 뒤 false는 세션 종료 후 약관부터 재개, N 생성 전 거절 기록 0건. 인증번호 재요청 60초·만료 180초·시도 상한, 갱신 토큰 회전과 재사용 시 세션 폐기, 속도 제한 429. W 미래 시행 버전의 시각 도달 시 자동 전환, W manifest·HTML meta와 02 행 대조, HTML meta 누락·불일치 시 동의 중단 |
| T02 | CTR 07·36 | 취소·승인 순서 교환, 먼저 확정한 전이 한 번. 05 동명 센터 페이지 경계에서 C순 누락·중복 없음 |
| T03 | SET 03·04·12·36·A6·I3 | 번호 변경과 가입 경합 순서 교환, 계정과 회원 번호 동시 변경, 사본 불변·재연결 같은 M의 최신 프로필 |
| T04 | CTR 35·36·X4 | 두 후보 중 한 건만 연결, 옛 review 거절. X3 뒤 번호 변경은 버전 불일치로 재조회, restore 경고 취소 시 36 미호출 |
| T05 | BKG 22·50·I1·S7 | 타인 권·다른 센터·종료 세션 거절, 차감·발송 없음 |
| T06 | BKG 22 | 마지막 좌석 동시 신청 한 건만 확정 |
| T07 | PASS 22·I6 | 다른 수업에서 마지막 1회 동시 사용, 차감 한 번 |
| T08 | BKG 22·24 | 같은 M 겹침 거절, 맞닿음·다른 C 허용 |
| T09 | BKG 22·23·I5 | 예약 15시·취소 16시 마감, 15시 반 승격만 가능. 23의 14·17 사용 P 불일치 시 재조회, 일치 시 복구·재예약 불가 안내 |
| T10 | BKG X5·X6·51·22·S2 | 취소 마감이 먼저면 정각 대기 종료 후 예약 마감 전 신규 허용. 14의 cancelClosed=true 또는 취소 잔여 0이면 신규 경고, PASS_ON_HOLD 구간 표시. 51 화면에서 endsOn=today인 미회수권은 경고 없음. 한국 자정 직후 PC 날짜가 전날이어도 제출 직전 X5의 today가 종료일 다음 날이면 만료 경고 확인 전 51은 0회다. 기간 내 회수권도 경고하며 회원 09·14 호출은 0회다. |
| T11 | BKG 23·I5 | 잔여 없는 선두 종료, 차순위가 신규보다 먼저 확정 |
| T12 | BKG 14·17·25·48 | 40일 뒤 수업 대기 직후 48로 잔여 0, 미래 확정 없이 30일 뒤 새 기기에서 17의 passes에 P가 없고 14의 choices=[]여도 waitingPass로 현재 0회·예상 해당 없음·취소 잔여와 마감을 표시한다. 잔여 1회면 예상 0회, 무제한권은 무제한, 취소 0회와 제한 없음은 구별한다. 지난 회수권은 이름만 남고 waitingPass·selectedPassId는 null이다. 17 없이 14의 본인 유효 B로 25 성공, 복구·알림 0건. 승격 후 대기 취소는 상태 거절, 확정 유지 |
| T13 | CLS 09·16·41·42·50·23·43 | 13/12 → 12/12 승격 없음, 11/12 한 명, 증원도 빈자리만. 50 대기 P 기본·교체 모두 같은 B와 booked 한 건. 50 시간 중복·권 오류는 X5·X6만 조회, 회원 조회 0회. 41·42 모두 한국 시각 9999-12-30 23:59 시작은 허용하고 다음 자정 시작(UTC 9999-12-30 15:00)은 입력 거절한다. 긴 빈 기간 뒤 마지막 수업일의 확정과 유효 대기를 각각 16의 `[D,9999-12-31)`에서 누락·중복 없이 한 번씩 확인한다. 새 기기 MY-02 직행과 한국 자정 후 복귀를 폰 날짜 D±1일 각각에서 검사한다. 매번 09의 today=D로 16을 시작해 오늘 남은 확정·유효 대기는 모두 표시하고 시작 정각부터 서버 past는 제외한다. D가 상한이면 16은 0회다. |
| T14 | PASS X5·14·16·17·19~21·25·47·48 | 5일 홀딩·7일 연장 후 3일째 종료, 2일만 복구, 충돌 시 불변. 당일 새 홀딩 충돌·재종료 상태 거절. 19 일정 충돌은 17·신청 기간 16 후 확보한 L만 14, 회수로 값이 없으면 코드 안내. 별도 장기 횟수권에 40일 뒤부터 5일 홀딩 후 48로 잔여 0, 미래 확정 없이 30일 뒤 새 기기에서 카드 없이 17의 관리 목록으로 20 성공, 취소하지 않은 분기는 40일째 21 성공. 처리 뒤 관리 목록에서 제외. 별도 숨긴 P의 단축 구간에 유효 대기가 남으면 20·21 거절, 일반 안내 뒤 16 → 14 → 회원 선택 25로 취소하고 재시도한다. 충돌 없이 한도가 남은 장기권에 하루를 신청한다. 종료일 9999-12-30이면 연장 후 17·X5에서 9999-12-31과 1일·1회 차감을 확인한다. 기존 종료일 9999-12-31이면 10000-01-01로 넘어가므로 INVALID_INPUT, 홀딩·종료일·잔여 일수와 횟수·이력 변경 0건이다. |
| T15 | PASS 46·47·19~21·14 | 홀딩 정리·단축 입력일 유지, 17에서 숨은 지난 확정도 14 읽기 허용, 회수권은 이름만. 49 전액 복구와 범위 밖 정리, 46~49 전후·홀딩 요약 확인 |
| T16 | SET 11·12·38 | 취소 한도 0도 마감 전만 복구, 관리자 해제만 요약. 지난 건은 keep 제외, 취소 복구·유지 일정 본문 대조 |
| T17 | SET 34 | 비밀번호 재확인 5분 경과면 REAUTH_REQUIRED·효과 0. 정상 탈퇴는 한 거래로 정리·전 폰 차단·계정 삭제. 탈퇴 일반 결과 0건. 커밋 직후 응답 유실 뒤 재전송은 SESSION_INVALID·추가 효과 0, 01 false로 완료 판정. 커밋 직후 같은 번호로 새 U·N 가입, 원 계정 영향 0건. 잠금 대기 초과 주입 시 효과 0과 TEMPORARILY_UNAVAILABLE |
| T18 | NTF 31·32·E6·E7·S6~S9·I6 | DB 21 생성 때 전체 또는 종류 OFF면 이력만 남고 다시 ON이어도 DB 24 0건. 생성 후 OFF면 준비·수신·복구 재검사로 발송·표시 차단. N을 받지 않은 신규 기기는 U·S·V와 표시 이력, 서버는 N 귀속 대조. 인계 전후 늦은 신호·응답·복귀 두 번에 이전 표시 0, 다른 기기 동일 본문, 점유 만료 무변경. 같은 토큰·U·S·V에서 이미 표시한 F의 로컬 표시 기록만 삭제한다. 첫 복귀 E7 없이 reset=true로 32 실행 후 응답 유실·X8·동일 R 재시도에도 V 교체 1회, 옛 24 삭제, 21 유지다. 늦은 E6 응답·옛 신호·두 번째 복귀 E7에서 옛 F 표시 0건, 정상 갱신은 새 V 유지와 새 미표시 F만 한 번 표시한다. 같은 U·S에서 T1/V1로 F 표시 후 기록 유지·유실 각각 T2로 교체한다. 교체 중 조회·표시 차단, V2 확정 후 V1·종속 24 삭제와 21 유지, 옛 신호에 V1·V2 모두 [], 늦은 E6·E7 응답과 두 번의 E7(V2)에서 F 재표시 0건이다. 새 F의 24는 해당 S와 타 기기 각각 한 건이다. 이전 R 재시도·X8·지연 응답에도 V2와 표시 기록 불변, 같은 R의 다른 토큰은 REQUEST_CONFLICT다. 타 센터 일반 건 09 후 대상 C로 29, 거절·해제는 전환 0회. 동일 점유의 동시·순차 S7 승인 합계 1건, 미승인 S8과 재점유 후 옛 S8은 0건이다. 준비 롤백·승인 응답 유실·업체 응답 유실을 각각 주입해 같은 점유 재준비·만료 후 재점유·pending을 구별한다. |
| T19 | BKG 22·48·X5·X8 | 성공 응답 유실 뒤 HTTP 재전송은 같은 B, 차감·알림 한 번, 다른 P 충돌. X8은 DONE. 48 성공 응답 유실 후 원 A 확인 직후 재부여 경합 포함, 관리자 UNKNOWN은 같은 R·새 R 재전송 0회, 조회·수동 확인. +2 조정은 실제 +2만 유지한다. |
| T20 | BKG I5·I6 | 승격 도중 예외 전부 롤백, 같은 R 재실행 후 원장 합 일치 |
| T21 | BKG 23·22·S2·I2 | 마감 경계(경계 사례 ④): 15:59:59 무렵 진입한 취소가 잠금 대기로 16시를 넘겨도 t 기준 허용, 마감 정리가 먼저면 승격 없음, 정각·이후 진입은 CANCEL_CLOSED, 오픈 전 거절 |
| T22 | NTF 38·44·48·28·S2 | 해제 중 일반 알림 0, 재승인 후 지나간 기준 소급 없음, 30일 미만만 복원. Pref·reasons·marks 중복 없이 지정 순서. O2·39의 0분·OFF와 42의 정각·59초 전은 INVALID_INPUT이다. 1분 설정으로 41의 19시 수업은 18시 59분 알림이다. 예약 없는 별도 회차의 시작을 19시에서 20시로 이동하면 알림도 19시 59분으로 옮긴다. 원 회차에서 18시 59분 확정은 포함하고 이후 확정은 제외한다. 삽입 직전 19시이거나 직전 검사는 18시 59분 59초에 통과했지만 실제 21.created_at이 19시 정각 또는 이후이면 해당 예약만 신규 21·24·표식 0건이다. 다른 적격 예약의 시작 전 생성 건과 기존 21은 유지하며 정각부터 S7 승인·E6·E7 반환·지연 응답 표시 0건이다. |
| T23 | NTF 45·S2·S3 | 소진 포함 만료 5일 전 한 건, 자정 통과·30일 뒤 지연 복구 생성 0 |
| T24 | CTR 07·34·I4 | pending과 동의·삭제 증빙 없음, 과거 승인 보존 |
| T25 | CTR 37·06~08 | 재신청 실패 시 옛 거절 유지, 성공 후 새 카드 삭제해도 이전 카드 부활 없음 |
| T26 | BKG 12·I5 | 일괄 빈자리 시작순, 18시를 앞사람이 채우면 뒤 회원은 19시 승격 가능 |
| T27 | BKG 23·I5 | 별개 취소는 센터 잠금을 먼저 얻은 순, 일괄 같은 시작은 작은 L 우선 |
| T28 | APP 02·09·13·26·27·32·34·A2·A3·A4·A5·E1 | 로그아웃 커밋 뒤 같은 접근 토큰의 조회·변경·등록·푸시·갱신 거절, 다른 폰 유지. 32 유실 시 원 S의 X8로 V 복구 전 E1 보류. 번호 변경·탈퇴 재확인 뒤에도 S 유지. 다른 폰에서 비밀번호를 찾으면 이 폰의 세션은 종료되므로(사용자 결정 2026-12-20) 다음 요청의 SESSION_INVALID 처리와 로컬 정리를 확인한다. 번호 변경은 비밀번호 확인 뒤 10분이 지나면 REAUTH_REQUIRED다. 통신 장애만으로는 정리 0회, 같은 U로 S2 로그인 후 S1의 늦은 SESSION_INVALID는 S2 저장소·V·캐시·화면 유지. 26 빈 목록·27 접근 거절 뒤 02 한 번으로 정상 빈 목록·상세 거절과 세션 소멸을 구분한다. |
| T29 | BKG 24·23·I5 | 승격 같은 B, 재신청 새 B, 옛 취소 재전송 영향 없음 |
| T30 | APP I2 | 풀 지연 뒤 DB 정각 진입은 마감, 진입 뒤 대기는 t 유지. 잘못된 UUID·인자는 400 INVALID_INPUT, 스키마 불일치는 배포 오류로 구별, 비2xx 업무 봉투와 통신 장애 구별, DB 재시작 중 요청은 효과 0과 503 |

### 출시 전 확인

보존 기간·동의 문구와 법률 검토, 웹 삭제 요청 방식, SMS 업체(결정 D8)·운영 한도 조정, 실제 센터 설정은 운영 결정으로 남긴다. 기술 검증에는 인증번호 만료·재인증 허용시간과 미완료 정리의 1시간 경계, 갱신 토큰 회전·재사용 감지, 관리자 쿠키의 CORS·CSRF, 키 관리, 응답 크기, 잠금 대기 초과 빈도와 장애 복구(N0~N16), S7 승인 경합·유실과 시작 경계의 기기 시계 오차·백그라운드 전달, W의 미래 시행 자동 전환과 W·DB 현행 일치가 포함된다. [06의 구현 후 검증 계획](06-security.md)과 함께 확인한다. [앱 관리자 로그인 시 인증 앱 OTP·복구·로그인 및 활동 기록](06-security.md#app-admin)도 출시 전에 확인한다.

> 2026-12-20 Spring Boot 전환 결정과 동시성 단순화 결정 1~9에 맞춰 개정했다([결정 기록](spring-migration-decision.md)). 전환 전 원문은 `git show 51030d8:docs/backend/07-api-specification.md`로 볼 수 있다.

<a id="app-admin"></a>

## 11. 앱 관리자 정책 전환

**적용 기준** · `983ac13` 당시에는 V20까지 구현했다. 이후 [V21](../plan/stages/08-backend.md#v21-actor)에서 앱 관리자 내부 명령 8종과 처리자 참조 7곳을 추가했다. [V22](../plan/stages/08-backend.md#v22-app)는 선택한 센터의 업무 18개(X3·35·X4·X5·X6, 36~38·40·41·45~52)와 그 X8을 앱 관리자에게 열었다. [V23](../plan/stages/08-backend.md#v23-app)은 직원 관리 8개와 그 X8, AM11-head의 사유, ST-history의 처리자 표시를 구현했다. 여기까지 [외부 HTTP 호출](../../contracts/README.md#staff-business)은 77개였다. [V24](../plan/stages/08-backend.md#v24-app)는 [센터 상세·생성·수정](#platform-centers) 3개와 그 X8, 회원 검색·신청의 발급 기준을 더해 80개가 됐다. [V25](../plan/stages/08-backend.md#v25-app)는 [센터 정지·복구](#center-status) 2개와 그 X8, 정지 중 제한을 더해 82개가 됐다. [7절](#admin)의 V17~20 표에서 “최고 관리자만”은 해당 버전의 제한이다. 앱 관리자 업무를 확장할 때는 [2026-12-22 확정 목표](../foundation/02-requirements.md#app-admin)를 이전 제안보다 우선한다. [V26](../plan/stages/08-backend.md#v26-app)은 회원의 X2를 더하고 A6의 결과를 나눠 83개가 됐다. [V27](../plan/stages/08-backend.md#v27-app)은 [센터 활동 이력](#draft-q63) 목록과 한 건을 더해 85개가 됐다. [V28](../plan/stages/08-backend.md#v28-app)은 [회원 목록·수업 일정](#draft-q61)과 [수업 종류](#draft-beta-order) 조회를 더해 88개가 됐다. [V29](../plan/stages/08-backend.md#v29-app)는 출석 입력·정정(53)과 [오늘 현황·승인 대기 건수](#draft-beta-order)를 더해 91개가 됐다. [V30](../plan/stages/08-backend.md#v30-app)은 X5와 X6의 읽는 방법만 바꿨고 호출 수와 입출력은 그대로다. [V31](../plan/stages/08-backend.md#v31-app)은 [수업 수정·정원 변경·폐강](#class-change)을 더해 94개, [V32](../plan/stages/08-backend.md#v32-app)는 [대신 홀딩 신청](#proxy-hold)을 더해 95개, [V33](../plan/stages/08-backend.md#v33-app)은 [공지와 알림 읽음](#notices)을 더해 102개, [V34](../plan/stages/08-backend.md#v34-app)는 [센터 설정과 수업 템플릿](#center-settings)을 더해 108개, [V35](../plan/stages/08-backend.md#v35-app)는 [앱 관리자 인증 앱](#app-admin-otp)을 더해 114개, [V36](../plan/stages/08-backend.md#v36-app)은 [앱 관리자 본인의 두 기록](#app-admin-history)을 더해 116개, [V37](../plan/stages/08-backend.md#v37-app)은 푸시 설정과 수신을 더해 119개, [V38](../plan/stages/08-backend.md#v38-app)은 [공지 수정과 삭제](#notices)를 더해 **121개**가 됐다.

| 업무 | V20에서 앱 관리자가 할 수 있는 일 | 확정 목표와 후속 범위 |
|---|---|---|
| 본인과 센터 선택 | AM2의 `isAppAdmin` 확인 후 AM3로 **전체 센터** 조회. Y3는 `[]` | AW-70에서 C 하나를 선택해 최고 관리자 화면을 사용한다. 센터 전환·목록 복귀는 화면 이동이며 권한을 부여·회수하지 않는다. 앱 관리자의 Y3는 계속 빈 배열이다 |
| 계정 관리 | AM6 목록·상세는 최고 관리자와 앱 관리자만. AM-head로 기존 C에 최고 관리자 최초 발급, AM11-head로 초기화 | 기존 고유 업무 유지. 선택한 C에서 ST1~5의 코치 조회·발급·권한 변경·초기화·비활성·재활성 및 ST-history를 연다. 코치는 센터 안에서 관리한다. 일반 AM6에 합치지 않는다. **V23 구현** |
| 센터 업무 | 앱 관리자는 [V20 업무](#staff-business)와 그 X8, ST와 그 X8에 접근할 수 없다. **V22 구현**: X3~6, 35~38, 40·41, 45~52와 그 X8. **V23 구현**: ST와 그 X8 | 선택한 C에서 최고 관리자와 같은 조회·변경. X3~6, 35~38, 40·41, 45~52뿐 아니라 향후 설정·수업 변경·출석·공지·집계·이력·템플릿 등에도 적용한다. 코치 권한과 회원 본인 범위를 유지하고 아래 정지·이력 규칙을 적용한다 |
| 센터 운영 | AM3에서 기존 센터를 찾는다. O2·O3는 [운영 전용](#server)이다 | AM4 생성·AM5 기본 정보 수정과 센터 정지·복구는 앱 관리자 고유 업무다. 센터 설정 39와 구분한다. [정지·복구 시 동작](#suspended-center)은 확정했다. [회원 검색](#draft-discovery)은 최고 관리자 발급 후 자동 노출하며 정지 중에도 유지한다. **V24 구현**: AM3 상세·AM4·AM5와 회원 검색 기준. **V25 구현**: 정지·복구 |
| 지원 관련 요청 | AM8·AM9·AM10은 미구현이다. 최고 관리자 최초 발급은 AM-head로 통합했다 | AM8·AM9의 지원 연결·해제와 해당 X8, AM10의 지원 목록·이력은 구현하지 않는다. 일반 04의 권한 이력과 운영 O3는 유지한다. AM10에서 일반 이력을 제공할지는 별도 검토한다. [폐기한 요청과 유지할 예외](admin-web-request-answers.md#app-admin)를 따른다 |

<a id="suspended-center"></a>

### 11.1 센터 정지와 복구(N-17)

[회원 앱 요구사항](../foundation/02-requirements.md#suspended-center)에 맞춘 제한이다. V25에서 구현했고 호출별 결과와 필드는 [7절](#center-status)에 있다. 신청 상태나 소속으로 정지를 추정하지 않는다. [회원 검색과 등록](../foundation/02-requirements.md#32-센터-검색과-등록)은 최고 관리자 발급 전에는 정지 여부에 관계없이 숨기고 발급 후 별도 공개 조작 없이 검색에 표시한다. 정지 중에도 발급된 센터의 검색·기본 정보는 유지하고 새 신청을 차단한다. 회원에게는 이용 가능한 동작만 안내하고 운영 정지 여부·사유를 공개하지 않는다. 복귀·센터 전환 시 회원은 허용 동작을, 관리자는 상태를 다시 읽고 서버는 요청마다 대상 C를 확인한다.

| 대상 | 정지 중 해당 C에서 허용할 범위 |
|---|---|
| 회원 | 발급된 센터의 검색·기본 정보 외에 본인 기록 조회, 본인 확정 예약 취소(23)·유효 대기 취소(25), 센터 연결 끊기(11·12), 등록 신청 취소(07), 거절 카드 지우기(08)를 허용한다. 09의 본인 센터, 14·16의 본인 일정, 17·18의 본인 수강권 등 취소에 필요한 조회를 유지한다. 14는 본인 예약·대기에 한정한다. 23의 마감·한도·복구와 25의 무차감·무복구 규칙은 유지한다. 표시 순서(10)와 계정 업무, 탈퇴(34)도 그대로다. 새 등록·재신청(06), 수업 목록(13), 홀딩(19~21), 예약(22), 대기 신청(24)은 차단한다 |
| 최고 관리자·코치 | 기존 권한 안에서 조회만 허용한다. 센터 업무와 직원 관리 변경을 거절한다 |
| 앱 관리자 | 선택한 센터 업무와 고유 업무를 정상 조회·변경한다. 정지 자체로 기존 수업과 예약을 자동 취소하지 않는다 |

정지 중에는 확정 예약 취소, 연결 끊기, 정원 증가 등으로 자리가 나도 남은 대기 순서를 유지한다. 자동 승격과 이에 따른 차감·`promoted`는 없다. 기존 [S2](#server)의 매분 마감 정리와 업무 전 정리는 유지한다. 취소 마감 정각부터 대기는 무효이며 `expired/deadline`과 허용된 `wait_ended`를 한 번만 남긴다. 센터 복구 시 **취소 마감 전**인 수업만 기존 순서로 [자격을 재검사하고 빈자리를 채운다](05-database-functions.md#app-admin). 예약 마감이 먼저 지났어도 가능하다. 취소·종료된 대기는 복원하지 않는다.

### 11.2 앱 관리자 변경과 이력(N-16·18)

앱 관리자에게만 적용할 **사유 필수·전후 이력** 대상은 센터 정지·복구, 최고 관리자·코치 비밀번호 초기화, 코치 비활성화·권한 변경, 수강권 회수·조정, 회원 센터 연결 해제, 예약 대리 취소, 출석 정정, 예약자가 있는 수업 취소로 한정한다. 51은 수업 종료 전에도 적용한다. 최초 출석 입력과 예약자가 없는 수업 취소 등 나머지 변경은 누가 언제 무엇을 처리했는지만 남긴다. 등록 거절(37)은 사유를 받거나 저장하지 않는다(U28). 인증 정보는 사유·전후 값·결과 이력에 남기지 않는다.

내부에는 실제 계정과 당시 자격을 기록한다. 센터 이력에는 처리자를 ‘앱 관리자’로만 표시한다. V22까지의 ST-history는 모든 행에 처리자 아이디(`actorLoginId`)를 반환했다. V23부터 앱 관리자 처리 건에는 이 키가 없고 `actorRole`만 있다. **[U52 정정](../foundation/02-requirements.md#admin-changes)**에 따라 해당 센터를 선택한 앱 관리자와 그 센터 최고 관리자는 이력 상세에서 지정 변경의 사유와 전후 값을 열람할 수 있다. 코치와 회원에게는 세 항목 모두 숨긴다. 이력 조회 코치에게는 대상 계정도 주지 않는다. 회원 기록·알림은 일반 센터 처리와 동일하다.

### 11.3 앱 관리자 로그인과 기록(N-20)

[V35](#app-admin-otp)부터 앱 관리자의 로그인에 인증 앱 OTP를 확인하고 완료 전에는 일반 업무를 허용하지 않는다. 중요 작업 재인증과 복구 코드는 제외한다. 직원 로그인과 본인 비밀번호 변경 전 AM1-check(D-4)는 유지한다.

최초 등록 시 인증 앱으로 관리자 웹의 QR을 스캔한다. 기기 교체·분실 시 로그인된 관리자 웹에서 현재 비밀번호를 확인하고 QR을 스캔한 뒤 **새 인증 앱의 6자리 번호를 한 번 확인해야** 교체된다. 이는 등록 절차이며 이전 기기 번호는 요구하지 않는다. 오입력·만료 시 기존 등록을 유지한다. 로그인 불가 시 기존 U19·D-2 절차로 서버에서 직접 OTP 등록을 초기화한다. 다음 로그인 때 인증 앱으로 관리자 웹의 QR을 스캔해 다시 등록한다. 로그인 전 비밀번호만으로 재등록할 수 없다. 앱 관리자의 로그인 성공·실패와 활동 기록은 1년 보관하고 앱 관리자 화면에서 조회한다. 법정 기간은 출시 전 확인한다. 인증·복구와 로그인·교체의 보안 기록은 V35에서 구현했다. [활동 기록 저장과 두 기록의 조회](#app-admin-history)는 V36에서 구현했다.

### 11.4 변경 결과 확인

일반 변경의 R과 공용 X8은 유지한다. 목록 조회·선택·전환·복귀에는 R·X8을 만들지 않는다. 앱 관리자의 센터 업무 변경 명령에는 원 C를 넣고 서버가 [당시 자격과 현재 접근 범위](05-database-functions.md#app-admin)를 대조한다. N-16의 필수 사유는 원 요청과 결과 확인 양쪽에서 같은 규칙으로 정규화해 대조하며 응답에 되돌려주지 않는다. 기존 직원 입력과의 호환성을 시험한다. AM-head는 원 C, AM11-head는 C 생략 또는 null이다. AM4는 서버가 만든 C를 응답 유실 시 원 주체·동작·R로 찾고 원 입력까지 검증하는 안을 제안한다. 복구 계약 확정 전에는 현재 화면의 C나 추측값으로 대체하지 않는다.

응답 유실 시 원 요청 한 건만 자동 확인한다(U31). DONE도 임시값을 다시 주지 않는다. 접근 거절이면 중단하고 UNKNOWN이면 같은 R·새 R 모두 재전송하지 않는다. [공통 오류와 복구](#command)를 따르며 Y11은 만들지 않는다(U33).

<a id="admin-contract-draft"></a>

## 12. 관리자 웹 Q-61~65 API: 구현한 계약과 남은 초안

[원문 10.2절](../admin-web/backend-requests.md#platform) · [번호별 답변](admin-web-request-answers.md#answers-q61) · [센터 선택](#draft-q61) · [센터 운영](#draft-q62) · [변경 사유와 이력](#draft-q63) · [X8](#draft-q64) · [로그인과 기록](#draft-q65)

**기준 `983ac13`에서 시작한 절이며 구현한 계약과 아직 초안인 것이 섞여 있다.** 문단이나 표에 **구현**과 V 번호가 적힌 것은 배포 계약이고 그 표시가 없는 경로·필드·오류·저장 방식은 초안이다. 12.1절의 Y1·Y2, 12.3절의 U50 표와 Y9, 39를 뺀 12.4절의 X8은 구현했다. 순서 6에서는 Y6·Y8·승인 대기 건수를 구현했다. 그 뒤 수업 변경 42~44(V31), 대신 홀딩 Y10(V32), 공지 26·27·54(V33, 수정·삭제는 V38), 설정 Y7·39와 템플릿 TM1~4(V34), 앱 관리자 인증 앱(V35), 12.5절의 본인 기록(V36)을 구현했다. Y4·Y5는 베타 뒤다. AM3 상세·AM4·AM5와 회원 검색의 발급 기준은 [V24](#platform-centers)로, 정지·복구는 [V25](#center-status)로 구현했고 그 절이 우선한다. 초안은 [11절](#app-admin)의 확정 목표를 구현하기 위한 제안이다. [V20의 77개 호출](../../contracts/README.md#staff-business)에서 바꿀 점과 새 호출을 구별한다. 기존 호출은 [경로표](#id-map)와 [7절](#admin)의 메서드·입출력·업무 오류를 유지하고, 이 절의 변경분을 적용한다. 아직 없는 업무는 해당 계약과 인가·기록·결과 확인이 함께 준비될 때 연다.

- [1절](#wire)의 성공·실패 봉투와 타입을 쓴다. 표는 성공 `data` 기준이다. 관리자 경로는 `/api/v1/admin` 아래, `…`는 그 아래 `/centers/{centerId}`다. 경로의 C·대상 ID는 필수 UUID이며 본문에 중복하지 않는다. 계정 대상은 `accountId:u`다. GET은 본문 없이 호출한다. 업무 변경은 본문에 `requestId:u`(R)가 필수다. 일반 조회와 인증은 R·X8을 쓰지 않는다. X8 자체는 원 R만 받는다.
- 별칭은 같은 깊이로 펼친다. 별도 표시가 없으면 키 필수·null 금지다. `?`는 입력 생략 또는 null, 응답 필수 키에 null 허용이다. **제외**한 키는 서버가 응답에서 빼고 입력에서도 받지 않는다. 집합은 중복·null 원소를 거절한다. 목록은 지정 범위 전체 배열이며 빈 결과는 `[]`다. Y2처럼 `data`가 객체이면 목록 필드만 `[]`로 두고 나머지 필수 키도 반환한다. 조건 밖 추가 키·형식 오류는 400 `INVALID_INPUT`이다.
- 각 호출에서 [2절](#command)의 오류와 [단건 복구](#draft-q64)를 적용한다. 401 `SESSION_INVALID`는 단순 접근 만료일 때만 AM1-refresh 한 번, 세션 무효면 해당 자료를 비우고 AW-01로 간다. 403 `ACCESS_DENIED`는 대상 존재를 밝히지 않고 중단한다. 409 `STATE_CHANGED`는 최신 조회와 재확인, `REQUEST_CONFLICT`는 원 입력 대조가 필요하다. 500 `INTERNAL_ERROR`는 운영 확인, 일시적인 조회 실패는 조회만 다시 한다. 실패·불완전한 응답을 빈 목록이나 변경 거절로 간주하지 않는다.

<a id="draft-q61"></a>

### 12.1 Q-61 · 전체 목록에서 고른 센터의 업무

**현행과 전환** · [AM2·Y3](#admin-auth)와 [AM3·AM6](#staff-accounts)는 구현됐다. [V20](../../backend/src/main/resources/db/migration/V20__staff_business_permissions.sql)의 `business_access`는 앱 관리자를 제외하고 [V19](../../backend/src/main/resources/db/migration/V19__staff_accounts.sql)의 `staff_read`도 코치·이력을 센터 계정에만 연다. 아래는 두 경로와 변경·X8을 함께 바꾼 뒤의 흐름이다.

| 화면 | 호출과 입력 | 반환·처리 |
|---|---|---|
| AW-01·02 본인 | GET `/auth/me`, 입력 없음 | `{accountId:u,loginId:s,isAppAdmin:b}`. 일반 세션에서 true면 AW-70, 실패하면 진입 보류. 임시 로그인은 AW-04 필수 변경·로그아웃만 가능 |
| 직원 소속 Y3 | GET `/me/centers`, 입력 없음 | `{C,centerName:s,A,role:head/coach,permissions:s[],version:i,centerStatus:active/suspended,statusVersion:i}[]`. 상태 두 키는 [V25 구현](#center-status). 활성 소속과 유효 A가 있으면 한 건, 미배정·회수·앱 관리자는 `[]`. 빈 배열로 앱 관리자 여부를 판정하지 않는다 |
| 앱 관리자 AW-70 | GET `/platform/centers`, 입력 없음 | [AM3](#draft-q62)에서 전체 목록을 읽고 C 하나를 선택한다. 최고 관리자 미발급도 목록에 포함한다. 선택·전환·복귀는 화면 이동이다. 소속·권한·새 세션을 만들지 않는다 |
| AW-74~76 | GET `/platform/accounts` 또는 GET `/platform/accounts/{accountId}` | [AM6](#staff-accounts)의 `{accountId:u,loginId:s,role:head/app_admin,C?,version:i?}` 배열 또는 한 건. head는 C·버전 필수, 앱 관리자는 둘 다 null. 코치 제외. 본인 대조는 AM2, 최고 관리자 발급·초기화는 [12.3절](#draft-q63) |

**서버 판정** · [03의 관계](03-database-design.md#app-admin)와 [06의 역할·열 제한](06-security.md#app-admin)을 따르되, 회원 검색 노출과 이력 상세의 열람 범위는 [추가 확정 사항](admin-web-request-answers.md#answer-followup)과 [U52 정정](#draft-q63)을 우선한다. 화면 표시나 본문이 지정한 처리자를 권한 근거로 쓰지 않는다.

1. 매번 `admin_web` 일반 S와 계정 U를 확인한다. 앱 관리자는 37의 현재 미회수 자격 ID로 판정한다. 자격을 회수하면 진행 중인 세션에서도 즉시 접근을 차단한다. 센터 직원은 38의 같은 C 활성 소속·역할과 04의 유효 A·해당 업무 권한을 확인한다. 모호한 자격·제한 세션·미허용 업무는 거절한다. 최고 관리자 A를 빌리거나 자격 ID를 A에 넣지 않는다.
2. 선택한 C의 존재·상태와 요청한 동작, J·M·K·L·B·P·H·공지·대상 계정 등 모든 참조의 부모 C와 상호 관계를 대조한다. 조회는 같은 문장에서 행과 반환 키를 제한한다. C 없는 본인·플랫폼 호출은 위 표와 개별 계약에서만 열고 계정 초기화는 대상에서 실제 C를 구한다.
3. [05의 접수·잠금·실행](05-database-functions.md#app-admin)에서 실제 처리자 종류와 당시 자격 또는 A를 고정한다. R 잠금 후와 대상 잠금 후 새 문장으로 U·S·동일 자격·C·업무를 재검사한다. 회수·종료와 쓰기를 직렬화한다. 일반 변경은 U·S 이후 해당되는 N → C 순서, 직원 관리는 관련 U 오름차순 → 발급자 S → C 순서다. RLS와 함수의 열 권한, 중복 반환과 X8에도 같은 범위를 적용한다.
4. 웹은 AW-02에 앱 관리자 모드·센터명·정지 여부를 고정 표시한다. 요청마다 U·S·모드·C·화면 전환 순번·조건을 붙여 메모리에서 대조한다. 전환·AW-70 복귀·권한 상실 때 이전 자료·입력·펼침을 지우고 늦은 응답을 버린다. 같은 C로 돌아와도 전환 순번이 다르면 폐기한다. 진행 중인 변경은 [원 요청 한 건](#draft-q64)으로만 분리한다. 거절 뒤에는 AM2와 허용된 AM3 또는 Y3를 새로 읽고, 역할이나 상태가 불명확하면 진입을 보류한다.

#### 최고 관리자 화면에서 재사용할 호출

앱 관리자와 최고 관리자의 센터 업무 범위는 같다. [직원 권한 12종과 선행 조합 9개](#staff-accounts), [코치별 입력과 응답 제한](#staff-business)을 유지한다. 정지 중에는 [12.2절](#draft-q62), 사유·이력은 [12.3절](#draft-q63)이 우선한다.

| 업무 | V20 호출 재사용과 추가 제안 | 입력·반환과 재검사 |
|---|---|---|
| 신청·회원 | X3·35~38·X4·X5 재사용, Y1(V28 구현) | X3·35의 `profileVersion`, 36의 `review`·동의·본인 및 사본·확인, X4의 동일 승인, 38의 active를 유지한다. 37은 C·J 경로와 본문 `{R}`만 받는다. 신청 처리 뒤 신청자 프로필을 닫는다 |
| 수강권·홀딩 | 45~49 재사용 | [Issue와 P·H별 명령](#staff-business)을 유지한다. K·M·기간·횟수·회수·홀딩·예약 정리·원장과 알림을 대조한다. 47·48의 `PASS_REVOKED` 포함. 성공 뒤 X5와 허용된 X6를 다시 읽는다 |
| 예약·명단 | X6·50~52 재사용 | 50의 동일 C·M·L·P, 충돌·잔여·기간·대기 B 유지, 51의 확정 B·경고, 52의 유효 대기를 검사한다. 관리자 대리 업무에서 회원 13~17을 부르지 않는다 |
| 수업·출석 | 40·41 재사용. 53은 V29, 42~44는 V31 구현([7절](#class-change)) | K·시간·정원·Clock·예약 상태 검사 유지. 42는 종료·폐강 후 어떤 수정도 `STATE_CHANGED`(D-12). 44·53의 실행 직전 대조는 [사유 표](#draft-q63)를 따른다 |
| 코치 | [ST1~5](#staff-accounts)의 경로와 타입 재사용 | ST1은 해당 C의 활성·비활성 코치만. ST2는 전역 고유 아이디, ST3~5는 경로 계정과 양의 `expectedVersion:i`, 대상 역할·유효 A·활성 상태를 검사한다. ST2·3·재활성화는 전체 `permissions:s[]`와 선행 조합을 검사한다. 성공마다 기존 대상 버전 +1, ST3은 다음 요청부터, 비활성화는 즉시 세션 폐기. ST1 목록·단건 갱신 |
| 공지 | 관리자 26·27과 54. V33 구현([6절](#notices)) | GET `…/announcements` → `Notice[]`, GET `…/announcements/{announcementId}` → `{Notice,body:s}`. [6절](#push) 정렬과 필드 유지. POST `…/announcements` `{title:s,body:s,isPinned:b,R}` → G. 공백 제목·본문 거절, active별 알림 동시 확정. V38부터 PUT `…/announcements/{announcementId}`와 POST `…/announcements/{announcementId}/delete`도 있다. 코치는 조회에 `notice_read`, 게시·수정·삭제에 `notice_manage`가 필요하다 |
| 설정 | Y7·39. V34 구현([규칙](#center-settings)) | GET `…/settings` → `{Settings}`, PUT `…/settings` `{Settings,R}` → C. 둘 다 최고 관리자·앱 관리자만. [AW-50](../admin-web/screen-specs-account-settings.md#aw-50)에서 저장 직전·직후 Y7을 다시 읽는다. 설정 누락은 오류다. 다섯 값이 전부 같으면 `INVALID_INPUT`, 기존 회차는 유지한다 |

- **Y1(V28 구현)** · [AW-12](../admin-web/screen-specs-members.md#requests)에서 개인정보가 URL에 남지 않도록 POST `…/members/query`를 읽기 전용으로 쓴다. 본문 `{name:s?,phoneDigits:s?,statuses:s[]?}`. 이름 부분 일치·번호 숫자 부분 일치·상태 집합을 함께 적용한다. 생략 시 전체, 빈 검색어·숫자 외 문자(번호)·빈 상태 집합·미지원 상태는 입력 오류다. `{M,status:active/disconnected/withdrawn,name:s,phone:Phone,birthDate:d}[]`를 이름·M순으로 준다. 전체 번호와 생년월일을 포함하고 성별은 뺀다. active는 현재값, 종료는 최신 사본이다. 명단을 채우려고 Y1을 부르지 않는다.
  - **번호 대조(V28 구현)** · [Spring의 번호 정규화](../../backend/src/main/java/com/gymapp/auth/PhoneNumbers.java)와 [3절 Phone](#auth)을 유지한다. `phoneDigits`는 전체 번호 입력과 구별해 앞의 0을 유지한 ASCII 숫자 1~12자리 문자열만 받는다. 서버는 같은 C에서 열람 가능한 현재값 또는 종료 사본의 `8210` 뒤 8자리 번호와, 맨 앞 `82`만 `0`으로 바꾼 국내 표기 양쪽에 연속 부분 일치를 적용한다. 어느 쪽이든 맞으면 M당 한 번만 반환한다. 예를 들어 `821012345678`은 `010`·`0101234`·`3456`·`82101234`로 찾을 수 있다. DB와 반환 `phone`은 `8210` 형식 그대로다. 하이픈·공백을 포함하거나 길이를 벗어나면 400 `INVALID_INPUT`이다. 검색값은 로그·분석에 남기지 않는다.
  - **V28에서 정한 세부** · 이름은 앞뒤 공백을 빼고 영문 대소문자를 가리지 않으며 `%`·`_`·`\`도 글자 그대로 찾는다. 공백뿐인 이름(V29부터 탭·전각 공백만 있는 이름도), 문자열이 아닌 값, 모르는 키, 질의 문자열이 붙은 요청은 `INVALID_INPUT`이다. 키가 null이면 생략과 같다. 연결이 끝난 회원의 현재 이름·번호로는 찾을 수 없다. 페이지 나누기는 없다.
- **X5와 X6** · [AW-13](../admin-web/screen-specs-members.md#aw-13)은 `{M,today:d,status,Profile,phone:Phone,passes,bookings}`로 성별까지 본다. `passes`와 예약의 P, L, B 및 확정 건의 `cancelReview:s,warningRequired:b,noteRequired:b`는 [7절](#staff-business)의 권한별 키를 따른다. 앱 관리자는 전부 받으며 확정 건 `noteRequired=true`다. 코치는 회원 조회만으로도 예약 제목·시각·상태·출석을 읽는다. X6의 `confirmed`·`waiting`에는 B·M·이름·상태·순번·출석과 허용된 확정 건 대조값만 준다. 개인정보는 이름만이며 P·전화·생일·성별을 제외한다. 이력은 [U44·52](#draft-q63)로 다시 제한한다.
- **수업 일정 조회(V28 구현)** · [Y2](../admin-web/screen-specs-classes.md#requests)는 GET `…/classes`에 `Range` 또는 비어 있지 않은 반복 질의 `classIds:u[]` 중 하나를 받는다. 두 경우 모두 성공 `data`는 `{today:d,asOf:z,classes:{Lesson,isVisible:b,confirmedCount:i,waitingCount:i}[]}`다. 세 키는 필수·null 금지다. `classes`는 미노출·폐강을 포함해 시작 시각·L순으로 정렬한다. 각 행은 [Lesson](#class)에 노출 여부와 확정·유효 대기 수를 더한다. 코치는 `schedule_read`가 필요하다. Y1·X5는 `member_read`, X6은 `roster_read`가 필요하다.
  - **ID 집합(V28 구현)** · [AW-22·23·27](../admin-web/screen-specs-classes.md#requests)의 한 건 조회도 같은 규칙이다. 기간과 ID 동시 지정·둘 다 생략·불완전한 기간·빈 값·UUID 형식 오류·중복은 400 `INVALID_INPUT`이다. 서버는 C·업무 권한 확인 뒤 같은 조회 시점에 해당 C에서 읽을 수 있는 L 집합과 요청 집합의 일치를 검사한다. 타 센터·없는 수업·열람 불가 수업이 한 건이라도 섞이면 전부 403 `ACCESS_DENIED`다. 어느 ID가 원인인지, 일치 건수나 일부 행은 주지 않는다. 화면은 변경을 보류하고 C·권한 확인 후 허용된 기간으로 다시 읽는다. ID를 쪼개 재시도하지 않는다. 정상 기간 조회의 빈 결과는 성공이다.
  - **V28에서 정한 세부** · 기간은 한 번에 최대 93일, `classIds`는 1~100개이며 넘으면 `INVALID_INPUT`이다. 대소문자만 다른 같은 UUID도 중복이다. 쉼표로 이은 값과 모르는 질의 키는 거절한다. `confirmedCount`는 정원을 넘을 수 있고, `waitingCount`는 X6처럼 `asOf`가 취소 마감 전일 때만 센다. 폐강 여부는 `cancelledAt`으로 본다.
- **조회 시각과 오늘** · 서버 판정 시각 `asOf`(RFC 3339, UTC Z)와 그 시각의 한국 날짜 `today`(Asia/Seoul, YYYY-MM-DD)는 응답 전체에 한 번씩 준다. 모든 행의 유효 대기와 진행·종료 표시는 같은 `asOf`를 기준으로 한다. [AW-20](../admin-web/screen-specs-classes.md#aw-20)은 처음 열 때 PC 날짜로 하루를 조회한다. PC 날짜와 `today`가 다르면 `classes=[]`여도 같은 C에서 `today`의 한국 자정부터 다음 날 자정 전까지 다시 조회한다. 그 결과로 일정이나 수업이 없다는 안내를 표시한다. 사용자가 직접 고른 날짜·기간은 보정하지 않는다.
- Y7을 별도 조회로 두는 이유는 앱 관리자의 Y3가 비고 로그인마다 설정이 필요하지 않기 때문이다(N-3, V34 구현). Y4·5 등 [별도 요청](../admin-web/backend-requests.md#requests)은 여는 시점에 같은 C·처리자 기준을 적용한다.

<a id="draft-beta-order"></a>

#### 순서 6의 다음 계약

이번 보완 뒤 아래 순서로 베타 계약을 각각 작성할 예정이다. [화면별 요청](../admin-web/screen-flows.md#premise)과 [직원 권한표](../admin-web/screen-specs-staff.md#permissions)를 기준으로 한다. V20에는 아래 호출이 없다. 1번은 V28, 2번은 V29에서 구현했고([42~44](#class-change)는 V31, 3번은 V32) 나머지는 이 절에서 경로와 입출력을 확정하지 않는다.

1. Y6 수업 종류 목록은 수강권 조회·관리와 수업 관리에서 허용된 K와 이름을 고를 수 있게 한다. **V28 구현** · GET `…/class-types` → `{classTypeId:u,name:s,createdAt:z}[]`. 그 센터의 모든 종류를 이름·ID순으로 준다. 이름은 겹칠 수 있어 만든 시각을 함께 준다. `pass_read`·`pass_manage`·`class_manage` 중 하나가 있는 코치, 최고 관리자, 센터를 고른 앱 관리자가 부르며 정지한 센터에서도 된다.
2. [AW-05](../admin-web/screen-specs-common.md#aw-05)의 Y8 오늘 수업·예약·출석 집계(D-14)와 날짜 제한 없는 승인 대기 건수는 분리한다. 대시보드 기본 권한에는 집계만 준다. X3·X6의 개인정보나 개별 행을 집계용으로 내려주지 않는다. **V29 구현**
   - **Y8** · GET `…/dashboard/today` → `{today:d,asOf:z,classes:{total:i,hidden:i,cancelled:i},bookings:{confirmed:i,waiting:i},attendance:{target:i,present:i,absent:i,unchecked:i}}`. 모든 활성 직원과 센터를 고른 앱 관리자가 부른다. 시작 시각의 한국 날짜가 오늘인 수업만 센다. `total`은 폐강을 뺀 수이고 `hidden`은 그중 미노출이다. 예약과 출석은 폐강을 뺀 수업의 연인원이다. `waiting`은 X6·Y2와 같이 취소 마감 전의 대기만, `target`은 시작한 수업의 확정 예약만 센다. `unchecked`는 `target-present-absent`다. 자료가 없으면 모두 0이다.
   - **승인 대기 건수** · GET `…/join-requests/pending-count` → `{count:i}`. `application_manage` 직원과 센터를 고른 앱 관리자가 부른다. X3의 행 수와 같고 날짜 제한이 없다. Y8과 다른 시각에 읽히므로 `asOf`를 붙이지 않는다.
   - 두 조회 모두 이름·번호·예약 ID를 주지 않고 정지한 센터에서도 된다. 입력은 C뿐이다.
3. [AW-31](../admin-web/screen-specs-members.md#aw-31)의 Y10 대신 홀딩 신청은 관리자 변경이다. 회원 19와 같은 제한, 비활성 회원 거절(D-18), 성공 알림 한 건(D-17), R·X8과 Y9를 함께 다룬다. **[V32 구현](#proxy-hold)**
4. [수업 템플릿](../admin-web/screen-specs-class-templates.md#requests)은 TM1 조회·TM2 등록·TM3 수정·TM4 삭제를 처음부터 함께 연다(2026-12-22 확정). **[V34 구현](#center-settings)**

<a id="draft-q62"></a>

### 12.2 Q-62 · 센터 생성·수정·정지·복구와 회원 앱

**앱 관리자 전용** · [AW-70~73](../admin-web/screen-specs-app-admin.md#aw-70)에서 AM3 목록을 확장하고 상세·변경을 추가한다. [O2·O3](#server)는 서버 전용으로 유지한다. 웹은 운영 역할을 직접 호출하지 않는다.

| 이름 | 필수 필드와 제약 |
|---|---|
| Basic | `name:s,address:s,phone:s,openingHours:s,description:s`. 다섯 키 모두 필요하다. 공백뿐인 이름은 금지하고 동명은 허용한다. 전화는 문의용 문자열이다. 나머지 빈 문자열을 화면에서 막는 안과 D-11의 서버 길이 상한을 구분한다. 상한 초과는 입력 오류이며 칸별 수치는 [V24](#platform-centers)와 같이 확정했다(2026-12-22 사용자 결정) |
| Settings | `openBeforeMin:i,bookBeforeMin:i,cancelBeforeMin:i,remindBeforeMin:i,waitCapacity:i`. 알림은 1 이상, 나머지 0 이상, 오픈 분 > 예약 마감 분. 취소 마감과 예약 마감의 선후는 제한하지 않는다 |
| CenterState | `centerStatus:active/suspended,statusVersion:i`. V25 구현. 기존·신규 센터는 운영 중(active)·버전 1에서 시작한다. 상태 전환 성공마다 1을 더하고 기본 정보·설정·직원 편집 버전과 분리한다. `headIssued:b`는 38의 최고 관리자 존재 여부일 뿐이다 |

| 호출 | 메서드와 경로 | 입력 → 성공 data와 다음 조회 |
|---|---|---|
| AM3 확장(V25 구현) | GET `/platform/centers` | 없음 → `{C,name:s,address:s,headIssued:b,CenterState}[]`. 이름·C순. 정지·미발급 포함 |
| AM3 상세(V24 구현, CenterState는 V25) | GET `/platform/centers/{centerId}` | C → `{C,Basic,headIssued:b,CenterState}`. AW-72·73에서 사용한다. 설정은 Y7에서 읽는다 |
| AM4 `create_center`(V24 구현) | POST `/platform/centers` | `{Basic,Settings,R}` → C. 서버가 C를 만들고 05와 11을 동시에 생성한다. 발급은 별도 AM-head다. AM3·상세 갱신 |
| AM5 `edit_center`(V24 구현) | PUT `/platform/centers/{centerId}` | C와 `{Basic,R}` → C. 기본 정보만 전체 교체하고 AM3·상세 갱신 |
| `suspend_center`(V25 구현) | POST `/platform/centers/{centerId}/suspend` | C와 `{expectedStatusVersion:i,reason:s,R}` → C. active에서만 정지. AM3·상세 갱신 |
| `resume_center`(V25 구현) | POST `/platform/centers/{centerId}/resume` | C와 `{expectedStatusVersion:i,reason:s,R}` → C. suspended에서만 복구. 대기 처리까지 완료한 뒤 AM3·상세·영향받은 업무 갱신 |

**동시 수정** · [D-10과 D-11](../admin-web/screen-flows.md#premise)의 적용 범위를 구분한다. AM5는 확인창을 열 때 상세를, 39는 Y7을 다시 읽어 차이를 알린다. 재조회 실패 시 중단한다. 두 호출은 기대 버전을 받지 않으며 재확인 뒤의 경합은 나중 저장값이 남는다. 39의 같은 값 거절도 유지한다. 정지·복구는 AW-72에서 C·이름·주소·현재 상태·영향을 다시 확인한다. 양의 `expectedStatusVersion`과 잠금 뒤 상태를 대조해 다른 버전·이미 목표 상태이면 `STATE_CHANGED`로 재조회한다. 같은 성공의 중복은 [X8과 같은 대조](#draft-q64)를 먼저 한다. 허용된 플랫폼 호출에서 없는 C·잘못된 값·사유 누락은 `INVALID_INPUT`이다. O2의 같은 C 다른 값 생성 충돌은 `STATE_CHANGED`이며 웹은 새 C를 지정할 수 없다.

#### U51 권한표와 상태 전달

| 대상 | 운영 중 | 정지 중 같은 C에서 허용 | 정지 중 차단 |
|---|---|---|---|
| 앱 관리자 | 고유 업무와 선택한 C의 최고 관리자 업무 | 동일한 조회·변경과 결과 확인, 복구. 직접 대리 취소도 가능 | 다른 C의 대상을 섞는 등 평소의 금지 사항 유지 |
| 최고 관리자 | 자기 C의 업무와 코치 관리 | 기존 조회·ST1·허용된 이력·본인 X8 | 설정·코치 발급·초기화 등 모든 센터 변경 |
| 코치 | 현재 역할과 선행 권한 조합 안의 업무 | 기존 조회·허용된 열·본인 X8 | 권한이 있는 업무도 변경 불가 |
| 회원 | 본인·현재 등록과 업무별 조건 적용 | 발급 후 검색·기본 정보, 해당 C의 본인 기록 조회, 본인 확정 예약 취소(23)와 유효 대기 취소(25), 센터 연결 끊기(11·12), 신청 취소(07), 거절 카드 지우기(08), 허용된 본인 X8 | 새 등록·예약·대기·홀딩과 타인·일반 수업 탐색 |

- 먼저 주체와 실제 C의 접근 권한을 검사한다. 경로에 C가 없어도 L·B·P·H에서 찾는다. 권한 밖은 `ACCESS_DENIED`다. 대상이 그 C나 본인의 것인지는 정지 검사 뒤에 본다. 그래서 정지 중에 남의 대상을 지정한 변경은 `ACCESS_DENIED`가 아니라 `STATE_CHANGED`일 수 있다. 원래 가능한 동작을 정지로 막을 때는 공통 409 `STATE_CHANGED`로 거절하고 관리자는 AM3 상세·Y3로 상태를, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 정지를 혼동하지 않는다. 운영 상태는 C를 잠근 뒤 새 실행만 지나는 자리에서 검사한다. 접수에서 막으면 정지 전에 성공한 요청의 재전송까지 거절되기 때문이다. 조회는 회원의 13·14·26·27에서만 검사한다. 정지가 먼저 확정되면 후속 금지 업무의 효과·성공 기록은 없다. 먼저 완료한 수업·예약·대기와 소속·세션은 정지만으로 취소하거나 지우지 않는다.
- AW-02는 직원 Y3에 추가한 `CenterState`로 정지를 알리고 변경 버튼을 닫는다. 앱 관리자 모드는 상태를 표시하면서 변경을 유지한다. 직원 본인 로그인·필수 변경·비밀번호 변경·로그아웃 등 인증 업무, 다른 C의 업무는 그대로다. 전체 센터 순서(10)는 회원 개인의 표시 순서라 정지 C가 섞여도 제한하지 않는다.
- [회원 05·06·09](#draft-discovery)는 아래처럼 허용 동작을 전달한다. 09·15·16·17·18·28에서 허용된 본인 기록을 유지하고 정지 C의 일반 수업 탐색(13)과 공지 열람(26·27)은 닫는다. [14](#class)는 본인의 확정(지난 것 포함) 또는 유효 대기가 있는 L만 열고 `Detail`에 `canCancelBooking:b,canCancelWait:b,canAutoConfirm:b`를 추가했다. 정지 시 `choices=[]`, `canRebook=false`로 신규 동작을 막는다. `canCancelBooking`은 `mine.status=confirmed`이고 `cancelBlock=null`일 때만 true, `canCancelWait`는 본인의 유효한 `waiting`일 때만 true다. 다른 회원 정보와 신규 선택지는 주지 않는다.
- **회원 변경 재사용** · 16에서 본인 일정을 고르고 14를 갱신한다. POST `/api/v1/bookings/{bookingId}/cancel`(23)과 POST `/api/v1/waitlist/{bookingId}/cancel`(25)은 각각 `{R}` → B다. 23은 confirmed·`t < cancelClosesAt`·한도 확인 후 원권 복구와 한도 사용, 마감·한도 오류는 `CANCEL_CLOSED`·`CANCEL_LIMIT_EXCEEDED`다. 25는 유효 waiting만 허용하고 차감·복구·한도 사용이 없다. 이미 승격·종료 등 상태가 달라지면 `STATE_CHANGED`다. 성공·경합 뒤 09·16·17과 아직 열 수 있는 14·18을 갱신한다. 취소 후 권한이 사라진 14를 재호출해 성공을 판정하지 않는다.
- 진입·전환·복귀·제한 감지·복구 때 허용 동작과 해당 목록·상세·명단·수강권을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 복구 뒤에는 남은 권한과 재조회 결과로 버튼을 연다. 막혔던 요청을 자동 실행하지 않는다.

<a id="draft-discovery"></a>

#### 회원 검색·신청과 관리자 표시의 구분

**현행** · [Spring 05·06](../../backend/src/main/java/com/gymapp/center/CenterController.java)과 [V4](../../backend/src/main/resources/db/migration/V4__centers_join_requests.sql)의 `private.search_centers`·`core.request_join`은 V23까지 최고 관리자 발급 여부를 검사하지 않아 생성 직후 05에서 검색됐다. [V24](../../backend/src/main/resources/db/migration/V24__platform_centers.sql)부터 발급된 센터만 검색하고 미발급 C의 06은 아래 표대로 거절한다. [V25](../../backend/src/main/resources/db/migration/V25__center_suspension.sql)부터 운영 정지도 아래 표대로 검사한다. [V19의 AM3](../../backend/src/main/resources/db/migration/V19__staff_accounts.sql)는 이미 38의 최고 관리자 존재 여부를 `headIssued`로 읽는다.

**확정 목표** · [CTR-02~05](../foundation/02-requirements.md#32-센터-검색과-등록)에 따라 AM4·O2로 센터를 생성한 것만으로는 검색에 나오지 않는다. AM-head 발급 거래가 성공하면 다음 조회부터 자동 노출한다. 공개 버튼은 두지 않는다. 첫 로그인·임시 비밀번호 변경은 노출 조건이 아니며 비밀번호 초기화 뒤에도 노출을 유지한다. 아래 표의 미발급 행은 V24에서, `canRequestJoin`과 정지 행은 V25에서 구현했다.

| 서버가 확인한 자격·상태 | 회원 05 목록·이름 검색·상세 | 회원 06 새 신청·재신청 |
|---|---|---|
| 최고 관리자 미발급, 운영 또는 정지 | 검색·건수에서 제외, 상세에 쓸 행도 없음 | C를 직접 지정해도 없는 센터와 같은 403 `ACCESS_DENIED` |
| 발급 후 운영 | 기본 정보·본인 상태 표시, none·rejected만 `canRequestJoin=true` | 기존 현행 약관·동의·중복 검사 후 신청 가능 |
| 발급 후 정지 | 검색·상세 유지, `canRequestJoin=false` | 409 `STATE_CHANGED`. 신청·새 동의·거절 카드 종료 없음 |

- GET `/api/v1/centers`(05)의 기존 각 행에 `canRequestJoin:b`만 추가했다. `status`는 회원과 센터의 관계다. 발급 여부는 AM3와 같은 기준으로 서버가 먼저 걸러 이름 부분 일치·이름과 C 순 정렬을 적용한다. 가입 완료 회원이라는 이유만으로 38의 계정 정보를 읽을 수는 없다. [회원 상세](../member-app/screen-flows.md#center)에서 active·pending은 기존 등록·승인 대기 표시를 우선한다. 그 밖에 false면 “지금은 새 등록을 받지 않아요”라고 안내하고 동의·신청·재신청을 열지 않는다. 승인 대기·거절 등 기존 기록은 보존한다.
- POST `/api/v1/centers/{centerId}/join-requests`(06)의 `{termId:u,R}` → J는 유지한다. `headIssued`와 상태를 클라이언트 입력으로 받지 않는다. 새 실행은 N → C 잠금 뒤에 검사한다. 동의 도중 제한되면 저장 전에 거절한다. [단건 결과](#command)로 확인하는 기존 성공은 다시 실행하지 않는다. 거절 뒤 05·09를 갱신하고 사라진 대상은 닫는다. 복구 후에도 자동 제출하지 않는다.
- 09의 `active[]`에는 `canBrowseClasses:b,canReadAnnouncements:b,canBook:b,canManageHolds:b,canDisconnect:b`, `requests[]`에는 `canCancelRequest:b,canDeleteRequest:b,canRequestAgain:b`를, 11에는 `canRequestAgain:b`를 추가했다. 정지 C는 `active[]`의 앞 네 값과 `canRequestAgain`만 false다. `canDisconnect`는 항상 true다. 신청 카드는 정지와 관계없이 pending에서 취소만, rejected에서 삭제만 허용한다. 각 업무의 상태·권한 검사도 유지한다. 기존 예약·대기 취소는 14로 따로 판단한다. 회원 응답·오류·알림·화면에는 **정지라는 표현, 사유, `CenterState` 두 키, `headIssued`를 넣지 않는다**. 관리자 AM3·Y3의 운영 표시와 [Y9 상세](#draft-q63)의 사유 노출은 각 권한을 따른다.

<a id="draft-withdrawal"></a>

#### 정지한 센터가 있는 회원의 서비스 전체 탈퇴(34)

- **현행** · [34](#auth)는 [회원 계정 단위 DELETE `/api/v1/me`](../../backend/src/main/java/com/gymapp/member/MemberController.java)다. [V6](../../backend/src/main/resources/db/migration/V6__withdrawal_booking_cleanup.sql)의 `private.request_withdrawal`은 관련 C를 UUID순으로 잠그고, [V7](../../backend/src/main/resources/db/migration/V7__withdrawal_cleanup_context_scope.sql)의 `private.close_withdrawn_bookings`를 거쳐 `core.close_member_bookings`에서 빈자리에 `core.promote_waitlist`를 호출한다. V25부터 `core.promote_waitlist`가 정지 C의 승격만 건너뛴다.
- **V25 구현** · 정지 중에도 [서비스 전체 탈퇴](../foundation/02-requirements.md#411-서비스-탈퇴)는 허용한다. 센터별 연결 해제(12)도 허용하지만 34는 등록된 모든 센터를 한 번에 정리하는 별개 동작이다. 같은 S의 최근 비밀번호 확인(5분), R 형식 검사와 X8 제외, 한 거래에서 대기 중인 신청·동의 정리, 등록 중이던 M의 사본 보존, 계정·세션 삭제를 유지한다. 어느 한 센터의 처리라도 실패하면 전체를 롤백한다.
- 처리 시각 t와 잠금 뒤 C별 상태로 판정한다. 등록 중이던 센터마다 마감 대기를 정리하고 탈퇴자 본인의 유효 대기를 종료한 뒤 취소 마감 전 확정만 취소한다. 횟수권은 원권에 복구하며 취소 한도를 쓰지 않는다. 마감 정각부터 확정 예약은 유지한다. 정지 C에서는 빈자리가 나도 아래 승격 중지를 적용한다. 다른 운영 C는 종전대로 승격한다. 정지 C의 남은 대기는 복구 시 마감·자격을 다시 검사한다.

#### 대기 처리 순서

1. [05의 마감·승격](05-database-functions.md#app-admin)과 같이 Spring에서 한 번 정한 t를 잠금 대기 후에도 유지한다. 정지 중 12·23·51·정원 증가·회수·일괄 정리 등 모든 빈자리에서 자동 승격을 멈춘다. 취소 자체의 복구·알림은 유지하되 남은 `wait_no` 순서와 빈자리를 보존한다. 승격에 따른 확정·차감·`promoted`는 모두 0건이다.
2. 정지 중에도 S2 매분 정리와 업무 전 마감 정리를 유지한다. **취소 마감 정각부터** 유효 대기에서 제외한다. `t >= cancelClosesAt`인 waiting만 `expired/deadline`으로 바꾸고 종료 사건과 허용된 `wait_ended`를 한 번 남긴다. 회원이 먼저 취소한 대기와 종료된 행은 다시 처리하지 않는다.
3. 복구 거래에서 C 잠금·자격·버전 확인 후 마감분을 먼저 정리한다. 운영 상태로 바꾸고 `t < cancelClosesAt`인 미폐강 회차만 `(startsAt,L)` 오름차순, 빈자리마다 기존 `wait_no`순으로 검사한다. 예약 마감만 지난 회차도 대상이다. 현재 등록·소유·종류·기간·회수·홀딩·잔여와 자기 B를 제외한 충돌을 다시 본다. 부적격은 `expired/ineligible`과 허용된 종료 알림 후 다음 사람으로, 적격은 같은 B를 확정하고 규칙에 따른 원장·차감과 `promoted`를 한 번 기록한다. 정원이 차면 멈춘다.
4. 검사 장애는 상태·버전·대기·원장·알림·이력·결과를 함께 롤백한다. S2·취소·복구 경합은 같은 C 잠금과 전이 전 상태로 직렬화한다. 중복 성공·X8은 승격을 반복하지 않고 다른 R의 중복 복구는 상태·버전으로 막는다.

<a id="draft-q63"></a>

### 12.3 Q-63 · 누가 무엇을 변경했고 누가 이력을 볼 수 있나

**기록 단위** · [D-15](admin-web-request-answers.md#app-admin)와 [U48·50·52](admin-web-request-answers.md#answer-q63)에 따라 앱 관리자 고유 업무와 센터 업무, 직원 업무의 성공마다 실제 C·대상·행위·시각·처리자 종류·계정 U·당시 37 자격 ID 또는 A를 추가형 이력에 한 번 남긴다. 최고 관리자 초기화도 서버가 대상 소속에서 C를 찾는다. [04의 처리자 제약](04-table-specification.md#app-admin)을 적용해 같은 거래에서 업무·원장·알림·성공 이력·결과 25를 확정한다. 실패는 함께 롤백하고, 조회·거절된 명령·중복 성공·X8은 변경 사건을 추가하지 않는다. 37의 **거절 처리 성공**은 사건으로 남긴다. 앱 관리자 로그인 실패와 조회 활동은 [별도 기록](#draft-q65)이다.

#### U50 대상과 입력 변경

앱 관리자가 아래 조건을 충족할 때만 **사유 한 칸과 실제 전후 값**이 필수다. 기존 [7절](#admin)의 입력·출력에 표의 차이만 적용한다. 전후 값은 서버가 잠금 뒤 읽고 성공 직후 계산한 `before`·`after` 객체다. 두 객체는 행마다 같은 타입이고 기존 값이 없는 경우만 해당 필드에 null을 쓴다. 클라이언트가 보낸 전후 값은 받지 않는다. 38·46·47·48·51은 [V22](../plan/stages/08-backend.md#v22-app)에서, 최고 관리자·코치 초기화와 코치 권한 변경·비활성화는 [V23](../plan/stages/08-backend.md#v23-app)에서, 정지·복구는 [V25](../plan/stages/08-backend.md#v25-app)에서 아래 본문대로 구현했고 DB에는 같은 이름의 snake_case 키로 저장한다. 이력 상세 조회는 [V27](../plan/stages/08-backend.md#v27-app)에서, 출석 정정은 [V29](../plan/stages/08-backend.md#v29-app)에서 구현했다. 폐강 행은 후속이다.

| 대상 | 변경 본문·판정 | 전후 각각의 필수 필드 제안 |
|---|---|---|
| 정지·복구 | [12.2절](#draft-q62)의 `reason:s` | `CenterState` |
| 최고 관리자·코치 비밀번호 초기화 | POST `/platform/accounts/{accountId}/reset`(AM11-head)와 POST `…/coaches/{accountId}/reset`(ST4)에서 앱 관리자는 `{expectedVersion:i,reason:s,R}` → `accountId`와 최초 성공 시 임시값. V22까지는 AM11-head에 사유가 없었다 | `version:i,passwordChangeRequired:b`. 변경 전후의 대상 버전·필수 변경 여부만 남긴다 |
| 코치 권한 변경·비활성화 | ST3 `{expectedVersion:i,permissions:s[],reason:s,R}`, ST5-deactivate `{expectedVersion:i,reason:s,R}` → `{accountId:u}` | 권한 변경은 `version:i,permissions:s[]`, 비활성화는 `version:i,active:b` |
| 수강권 회수·조정 | 46 `{reason:s,R}`, 47 `{endsOn:d,reason:s,R}`, 48 `{delta:i,note:s,R}` → P. 48은 기존 `note` 하나만 쓴다 | 46 `revokedAt:z?,remainingUses:i?`, 47 `endsOn:d`, 48 `totalUses:i,remainingUses:i` |
| 회원 센터 연결 해제 | 38 `{reason:s,R}` → M | `status:active/disconnected` |
| 확정 예약 대리 취소 | 51 `{note:s,cancelReview:s,warningConfirmed:b,R}` → B. 종료 전에도 `note` 필수. 별도 `reason` 금지 | `status:confirmed/cancelled,remainingUses:i?` |
| 출석 정정(V29 구현) | PUT `…/bookings/{bookingId}/attendance`(53) `{attendance:present/absent,expectedAttendance,R}` → B. `expectedAttendance`는 키 필수, 미체크 null 또는 present/absent. 기존 값이 있고 다른 값으로 바꿀 때만 `reason:s` 추가 | `attendance:present/absent` |
| 예약자가 있는 수업 폐강(V31 구현) | POST `…/classes/{classId}/cancel`(44) `{expectedConfirmedCount:i,expectedWaitingCount:i,R}` → L. X6에서 읽은 두 건수는 0 이상, 확정 예약이 있으면 `reason:s` 추가. 확정이 없으면 사유와 전후 값을 남기지 않는다 | `cancelledAt:z?,confirmedCount:i,waitingCount:i` |

- **범위 해석 제안** · [회원 화면](../admin-web/screen-specs-members.md#aw-31)과 [기능 구분](../admin-web/screen-flows.md#premise)에 맞춰 수강권 조정은 기간·횟수 변경(47·48), 예약자는 확정 예약자로 매핑했다. 49 홀딩 취소·52 대기 대리 취소와 대기만 있는 폐강은 각각 별개로 보았다. 이는 U50 문구를 호출에 대응한 초안이다. 베타 이후인 38·43·47~50·52의 화면 일정은 그대로다.
- 최초 출석·예약자 없는 폐강·최고 관리자 최초 발급(POST `/platform/centers/{centerId}/head` `{loginId:s,R}`)·코치 최초 발급·단순 재활성화 등 나머지는 기본 사건만 남기고 사유 키는 받지 않는다. ST5-reactivate의 권한 재확인 때 **기존 집합까지 변경**하면 권한 변경 부분만 ST3과 같은 `reason`·전후 권한을 적용한다(V23 구현). 버전과 저장된 집합을 대조한다. 임시값을 발급한다는 이유만으로 초기화로 분류하지 않는다. 등록 거절(37)은 어떤 역할에도 사유 입력·저장·표시가 없다(U28).
- **상태와 입력 오류 구분** · [AW-22](../admin-web/screen-specs-classes.md#aw-22)는 53 전에 X6의 확정 B·기존 출석을, 44 확인창에서 Y2·X6의 종료·폐강 여부와 확정·유효 대기 건수를 읽는다. 서버는 형식·접근 검사 뒤 잠금과 마감 정리를 거쳐 상태를 다시 판정한다. 다른 기존 값·같은 값 재체크·건수 차이·이미 종료된 폐강 대상 등은 `STATE_CHANGED`다. 최초 입력이 정정으로 바뀌거나 예약자가 생기거나 사라져도 기존 요청에 사유를 덧붙여 실행하지 않는다. 재조회·영향 재확인 후 새 의사로 처리한다. 상태가 맞을 때 필수 사유 누락·공백 또는 불필요한 사유 키는 `INVALID_INPUT`으로 입력 화면에 돌려보낸다.
- **51과 직원 호환** · [AW-27](../admin-web/screen-specs-classes.md#aw-27) 진입·제출 직전 X5에서 B·대조값·경고를 확인한다. [기존 51](#staff-business)의 `cancelReview`와 `warningConfirmed`를 앱 관리자도 반드시 보낸다. 직원 51은 종료 정각부터만 `note` 필수이며 기존 최고 관리자의 두 대조 키 동시 생략 입력과 X8을 유지한다. 직원 48의 `note`도 유지한다. 직원 ST·44·53 등에는 앱 관리자 전용 사유나 대조 키를 요구하지 않는다. 53은 직원이 `expectedAttendance`나 `reason`을 보내면 38·46·47처럼 `INVALID_INPUT`으로 거절한다(V29).
- 사유 칸에 해당 센터를 선택한 앱 관리자와 그 센터 최고 관리자가 볼 수 있음을 알리고 개인정보·인증정보를 쓰지 않도록 안내한다. 앱 관리자 `reason`과 48·51 `note`는 같은 규칙으로 양끝 유니코드 공백만 제거하고 내부 공백을 보존한다. 빈 문자열은 거절한다. 원장·사건에서 업무상 필요한 기존 `note`와 이력을 같은 사건으로 연결하고 중복 입력을 요구하지 않는다. 비밀번호·임시값·해시·OTP·토큰·QR·요청 원문은 전후 값과 이력에 넣지 않는다.

#### AW-60과 계정 이력

| 호출 | 입력 | 성공 data |
|---|---|---|
| ST-history 변경(V23 구현) | GET `…/staff-history`, C만 | 계정 변경 성공 7종의 `StaffEvent[]`. `{occurredAt:z,operation:s,actorRole:head/coach/app_admin}`에 아래 권한별 선택 키를 더한다. 필수였던 `actorLoginId:s`는 직원 처리 건의 조건부 키로 바꿨다 |
| Y9 목록(V27 구현) | GET `…/activities`, C와 질의 `{Range,operation:s?}`. Range는 최대 93일 | `{eventId:u,occurredAt:z,operation:s,actorRole:head/coach/app_admin,targetType:s}[]`와 허용된 선택 키. 해당 C의 고유·일반 업무 성공을 발생 시각·사건 ID 내림차순으로 준다 |
| Y9 한 건(V27 구현) | GET `…/activities/{eventId}`, C·사건 UUID | 위 행 한 건과 아래에서 허용한 상세 키. 범위 밖 또는 없는 사건은 `ACCESS_DENIED` |

- `operation`은 아래 [행위표](#draft-y9-operations)의 동작명이고 `targetType`은 같은 행의 대상 유형이다. ST-history는 [7절의 계정 동작과 정렬](#staff-accounts)을 유지한다. 직원 이력 표 39와 신규 이력에서 같은 사건은 한 번만 보인다. 표 39의 기존 7종은 최고 관리자 발급·초기화이면 앱 관리자, 코치 변경이면 최고 관리자로 분류한다. 전환 후에는 실제 처리자 종류를 명시한다. 과거에 없던 사유나 전후 값은 만들지 않는다.
- **모든 센터 이력** · 앱 관리자 처리 행은 `actorRole=app_admin`으로만 표시한다. 해당 행에서 `actorLoginId`·처리자 계정 ID·자격 ID를 응답에서 빼고 ‘앱 관리자’로 그린다. 직원 처리 건에만 `actorLoginId:s`를 준다. 역할은 처리 당시 기준이다. `accountId:u`는 ST-history의 **대상** 계정 키로 해당 센터를 선택한 앱 관리자와 그 센터 최고 관리자에게만 준다. Y9 대상은 허용된 경우에만 `targetId:u`로 표시한다. 거절 신청 프로필과 삭제되어 볼 수 없는 참조는 복원하지 않는다.
- **현재 열람자별 선택 키** · 최고 관리자와 해당 C를 선택한 앱 관리자는 Y9에서 현재 열람 가능한 대상의 `targetId:u`와 [아래 표시명](#draft-y9-labels)을 받는다. `history_read` 코치는 대상 계정 ID·표시명·권한 차이를 받지 않는다. 다른 대상도 현재 업무별 열람 범위 안에서만 식별한다. 예약 행의 `targetId`는 이력 권한만으로 주지만 취소 권한을 뜻하지 않으며, 취소 같은 변경 때는 서버가 `booking_manage`를 따로 검사한다. 이력 권한 없는 코치와 회원은 Y9·ST-history를 열 수 없다.
- **[U52 정정 확정](../foundation/02-requirements.md#admin-changes)** · 해당 C를 선택한 앱 관리자와 해당 센터 최고 관리자는 **Y9 상세**에서 U50 사건의 `reason:s,before:object,after:object`를 위 표의 형태로 읽는다. 본인 처리 건으로 한정하지 않는다. 48·51도 사유 키는 `reason` 하나다. U50 이외 사건·과거 미수집 건, 코치·회원 응답, Y9 목록·ST-history·보안 기록·X8에는 이 세 키를 넣지 않는다. 직원 48·51의 기존 사유는 이 초안으로 공개하지 않는다. 회원 기록·알림·X5·원장 조회로도 우회 노출하지 않는다.
- 기간은 한국 날짜 `fromDate` 포함·`untilDate` 제외다. 서버는 허용한 행·키로만 목록·상세·검색·필터·건수를 계산한다. 화면은 내려받은 범위 안에서만 나눠 표시한다. 실패 시 조건을 유지하고 조회만 재시도하되 권한 상실·전환 시 펼친 자료까지 지운다. 한 번에 최대 93일이며 넘으면 `INVALID_INPUT`이다. 더 오래된 기록은 기간을 옮겨 본다. 센터 이력을 지우는 작업은 없다.
- **AM10 검토** · 지원 목록과 전용 이력은 폐기했다. 일반 이력은 04의 권한 이력을 보존하고 Y9·ST-history와 [앱 관리자 기록](#draft-q65)으로 목적과 권한을 나눈다. 별도 AM10에 다시 합치면 센터별 공개 범위와 계정 보안 기록이 섞이므로 이 초안에는 추가하지 않는다.

<a id="draft-y9-labels"></a>

#### AW-60 대상 표시

[U44와 AW-60](../admin-web/screen-specs-common.md#aw-60)에 따라 Y9 목록·상세의 `targetLabel:s`는 서버가 해당 C에서 **조회 시점에** 허용된 값만 조합하는 선택 키다. 아래 조건은 이력 권한에 더해 검사한다. 항목을 읽을 수 없거나 삭제됐으면 `targetId`·`targetLabel`을 모두 생략하고 유형과 행위만 표시한다. 표시명만 안전하게 만들 수 없으면 그 키만 뺀다. 현재 이름이나 시각을 처리 당시 값으로 표시하지 않는다.

| `targetType` | `targetLabel` 허용값 | 대상·코치의 추가 제한 |
|---|---|---|
| `center` | 센터명 | 현재 C만 |
| `account` | 해당 센터의 대상 최고 관리자·코치 로그인 아이디 | 대상은 발급·변경된 계정이다. 최고 관리자와 해당 C를 선택한 앱 관리자만 허용한다. 코치는 항상 두 키를 뺀다 |
| `application` | 없음 | 승인 건은 X4로 읽을 수 있는 J만 허용한다. 코치는 `application_manage`도 필요하다. 거절 건은 J와 신청자 정보를 모두 뺀다 |
| `member` | 회원 이름 | `member_read`와 X5 범위의 M. 등록 중 현재값, 종료 시 최신 사본 |
| `pass`·`hold` | 수강권명 | `pass_read`와 X5에서 볼 수 있는 P 또는 H. 홀딩은 원권의 이름만 쓴다 |
| `classType` | 수업 종류명 | 이력 권한이면 충분하다 |
| `class` | 수업 제목과 시작 일시 | 코치는 `schedule_read`도 필요하다. 예시는 ‘아침 요가 · 2026-12-22 09:00’(한국 시각)이다 |
| `booking` | 연결된 수업 제목과 시작 일시 | 이력 권한에 딸린 `member_read`로 X5가 예약 수업명을 주므로 추가 권한이 없다(U42). 명단·수강권 정보를 합치지 않는다. 회원 이름은 `memberName`에 따로 준다 |
| `announcement` | 공지의 지금 제목 | `notice_read`와 관리자 26·27의 G. 본문 제외. 삭제한 공지는 게시·수정·삭제 기록 모두 유형·행위만 남긴다(V38) |
| `classTemplate` | 수업 템플릿 이름 | `class_manage`와 TM1에서 조회 가능한 템플릿 UUID만 허용한다. 삭제한 템플릿은 등록·수정 기록까지 유형·행위만 남긴다 |

전화번호·생년월일·성별·주소·자유 입력 사유·인증정보·앱 관리자 아이디를 표시명으로 쓰지 않는다. 서버는 위 표의 열만 조합한다. 직원이 제목·이름에 직접 적은 금지 정보까지 찾아내지는 않는다. 화면은 누락된 값을 다른 목록·캐시·요청 본문에서 보충하지 않는다. 대상 화면은 이동할 때 다시 인가한다.

**V27 구현 형태** · 목록과 한 건의 키는 `eventId`·`occurredAt`(UTC, 소수 6자리)·`operation`·`targetType`·`actorRole`과 선택 키 `actorLoginId`(직원 처리만)·`targetId`·`targetLabel`·`memberName`이다. 한 건에는 최고 관리자와 앱 관리자에게만, 사유가 저장된 앱 관리자 변경에 한해 `reason`·`before`·`after`가 함께 붙는다. 승인 신청은 `targetId`만 있다. 정렬은 시각, 같으면 사건 ID 내림차순이다. 정지한 센터에서도 조회된다. V20까지의 센터 업무는 기록이 없어 나오지 않는다. 형식이 틀린 사건 ID는 `INVALID_INPUT`이고 다른 센터의 사건과 없는 사건은 똑같이 `ACCESS_DENIED`다.

**회원 이름(Q-66, 2026-12-22 사용자 결정)** · 대상이 수강권·홀딩·예약인 행에는 그 회원의 이름을 별도 키 `memberName:s`로 준다. 목록과 한 건 모두이고 최고 관리자·앱 관리자·`history_read` 코치에게 같다. `targetLabel`에는 섞지 않는다. 등록 중이면 현재 이름, 연결이 끝났으면 최신 사본이고 읽을 수 없으면 키가 없다. 회원이 대상인 행은 `targetLabel`이 이름이라 이 키가 없고, 거절한 신청에도 없다.

<a id="draft-y9-operations"></a>

#### Y9 행위·필터

[AW-60](../admin-web/screen-specs-common.md#aw-60)의 한글 표시는 웹에서 아래 표로 변환한다. 서버 필터는 필수 `Range`에 **선택한 동작명 하나**를 `operation=admin_cancel_booking`처럼 붙여 정확히 일치하는 사건만 조회한다. 전체는 키를 생략한다. 빈 값·중복 지정·한글 이름·미지원 코드·잘못된 기간·숨긴 키의 검색이나 필터는 400 `INVALID_INPUT`이다. 허용된 조건의 결과 없음은 `[]`다. 이력 권한은 같은 C의 다른 처리자 행까지 허용하며 대상 열람 제한은 필터 유무와 관계없이 같다.

‘현행’은 [V19 계정 7종](../../backend/src/main/resources/db/migration/V19__staff_accounts.sql)과 [V20까지의 센터 업무 13종](../../backend/src/main/resources/db/migration/V20__staff_business_permissions.sql)에 **변경 호출이 있다**는 뜻이다. Y9는 V27에서 ‘현행’과 V24·V25 구현 행 24개로 열었고 V29에서 53, V31에서 42·43·44, V32에서 Y10, V33에서 54, V34에서 39와 TM2~4, V38에서 공지 수정·삭제를 더해 **36개**다. 모르는 질의 키도 거절한다. 설계·후속 행은 해당 변경을 열 때 `private.activity_operations`와 계약의 `ActivityOperation`에 함께 추가하며 그 전에는 필터에서 거절한다. 사유와 전후 값이 있는 동작이면 전후 값의 키 표 `private.activity_change`도 함께 고친다. 하나라도 빠뜨리면 그 기록이 든 기간의 이력 조회가 500이 된다. 백엔드 시험은 이력을 쓸 수 있는 동작과 두 목록이 다르면 실패한다. 조회·로그인·본인 인증·배치·회원 동작·실패·X8·철회한 지원 연결은 제외한다.

| 변경 | `operation` | 한글 표시명 | `targetType` | 변경 호출 |
|---|---|---|---|---|
| AM4 | `create_center` | 센터 생성 | `center` | V24 구현 |
| AM5 | `edit_center` | 센터 기본 정보 수정 | `center` | V24 구현 |
| 정지 | `suspend_center` | 센터 정지 | `center` | V25 구현 |
| 복구 | `resume_center` | 센터 복구 | `center` | V25 구현 |
| AM-head | `issue_head` | 최고 관리자 최초 발급 | `account` | 현행 |
| AM11-head | `reset_head` | 최고 관리자 비밀번호 초기화 | `account` | 현행 |
| ST2 | `issue_coach` | 코치 계정 발급 | `account` | 현행 |
| ST3 | `replace_coach_permissions` | 코치 권한 변경 | `account` | 현행 |
| ST4 | `reset_coach` | 코치 비밀번호 초기화 | `account` | 현행 |
| ST5 비활성화 | `deactivate_coach` | 코치 비활성화 | `account` | 현행 |
| ST5 재활성화 | `reactivate_coach` | 코치 재활성화 | `account` | 현행 |
| 36 | `approve_join` | 등록 신청 승인 | `application` | 현행 |
| 37 | `reject_join` | 등록 신청 거절 | `application` | 현행 |
| 38 | `admin_disconnect` | 회원 센터 연결 해제 | `member` | 현행 |
| 39 | `update_center_settings` | 예약 규칙 변경 | `center` | V34 구현 |
| 40 | `create_class_type` | 수업 종류 등록 | `classType` | 현행 |
| 41 | `create_class` | 수업 개설 | `class` | 현행 |
| 42 | `update_class` | 수업 수정 | `class` | V31 구현 |
| 43 | `change_capacity` | 수업 정원 변경 | `class` | V31 구현 |
| 44 | `cancel_class` | 수업 폐강 | `class` | V31 구현 |
| 45 | `issue_pass` | 수강권 등록 | `pass` | 현행 |
| 46 | `revoke_pass` | 수강권 회수 | `pass` | 현행 |
| 47 | `change_pass_end` | 수강권 종료일 변경 | `pass` | 현행 |
| 48 | `adjust_uses` | 수강권 횟수 조정 | `pass` | 현행 |
| 49 | `admin_cancel_hold` | 홀딩 대리 취소 | `hold` | 현행 |
| 50 | `admin_book` | 대리 예약 | `booking` | 현행 |
| 51 | `admin_cancel_booking` | 예약 대리 취소 | `booking` | 현행 |
| 52 | `admin_cancel_wait` | 대기 대리 취소 | `booking` | 현행 |
| 53 | `set_attendance` | 출석 입력·정정 | `booking` | V29 구현 |
| 54 | `publish_announcement` | 공지 등록 | `announcement` | V33 구현 |
| 공지 수정 | `update_announcement` | 공지 수정 | `announcement` | V38 구현 |
| 공지 삭제 | `delete_announcement` | 공지 삭제 | `announcement` | V38 구현 |
| Y10 | `admin_create_hold` | 대신 홀딩 신청 | `hold` | V32 구현 |
| TM2 | `create_class_template` | 수업 템플릿 등록 | `classTemplate` | V34 구현 |
| TM3 | `update_class_template` | 수업 템플릿 수정 | `classTemplate` | V34 구현 |
| TM4 | `delete_class_template` | 수업 템플릿 삭제 | `classTemplate` | V34 구현 |

53의 최초 입력·정정은 동일 동작이다. ST5 재활성화와 함께 권한이 바뀌어도 한 사건으로 센다. [템플릿](../admin-web/screen-specs-class-templates.md#requests)은 실제 회차 L과 분리한다. TM1 조회는 제외하고 템플릿을 불러오거나 복사해 개설한 회차는 41 한 건으로 남긴다.

<a id="draft-q64"></a>

### 12.4 Q-64 · 공용 X8으로 원 요청 한 건 확인

[현행 공용 X8](#command)의 POST `/api/v1/command-results/query`를 확장한다. 일반 관리자 Bearer와 `{operation:s,requestId:u,centerId:u?,input:object}`를 보낸다. `requestId`는 원 R이다. `input`은 원 경로의 대상 키와 본문에서 **최상위 C와 R만 뺀** camelCase 객체다. 새 X8용 R은 없다. 원 입력과 결과의 키·타입은 각 명령을 따른다.

| 원 동작 `operation` | X8의 `centerId` | `input` → `DONE.result` |
|---|---|---|
| AM4 `create_center`(V24 구현) | 생략 또는 null | `{Basic,Settings}` → `{centerId:u}`. 성공 거래에서 새 C를 25의 결과 참조에 연결한다. 원 자격·동작·R로 찾고 C 없는 원 입력을 대조한 뒤 생성한 C의 현재 열람 가능 여부까지 확인한다 |
| AM5 `edit_center`(V24 구현), 39 `update_center_settings`(V34 구현) | 원 C 필수 | 각각 `{Basic}`, `{Settings}` → C |
| TM2 `create_class_template`, TM3 `update_class_template`, TM4 `delete_class_template`(V34 구현) | 원 C 필수 | 각각 `{Template}`, `{classTemplateId,Template}`, `{classTemplateId}` → `{classTemplateId}`. 빼고 보낸 강사와 대기 정원은 null로 대조한다 |
| `update_announcement`, `delete_announcement`(V38 구현) | 원 C 필수 | 각각 `{announcementId,title,body,isPinned}`, `{announcementId}` → `{announcementId}` |
| `suspend_center`·`resume_center`(V25 구현) | 원 C 필수 | `{expectedStatusVersion:i,reason:s}` → C. 현재 상태·버전은 AM3 상세에서 다시 읽는다 |
| AM-head `issue_head` | 원 C 필수 | `{loginId:s}` → `{accountId:u}` |
| AM11-head `reset_head` | 생략 또는 null | `{accountId:u,expectedVersion:i,reason:s}` → `{accountId:u}`. 대상 최고 관리자의 C와 당시 결과의 실제 C를 서버가 대조한다 |
| ST2~5 | 원 C 필수 | [7절 명령명](#staff-accounts)과 각 본문에서 R을 빼고 기존 대상이면 `accountId:u`를 더한다. 앱 관리자의 [사유 조건](#draft-q63) 포함 → `{accountId:u}` |
| 51 `admin_cancel_booking` | 원 C 필수 | 앱 관리자는 `{bookingId:u,note:s,cancelReview:s,warningConfirmed:b}` → B. 직원은 [기존 형식](#staff-business) 그대로 |
| 36~38·40~50·52~54 등 센터 변경 | 원 C 필수 | [7절의 동작명·경로 대상·입력](#staff-business)과 [12.3절](#draft-q63)의 추가 필드 → 원 성공 참조. 예를 들어 `revoke_pass`는 `{passId:u,reason:s}` → P, `set_attendance`는 `{bookingId:u,attendance,expectedAttendance}`에 정정일 때만 `reason` 추가 → B. 직원은 `{bookingId:u,attendance}`(V29 구현) |

1. [Spring의 기존 분기](../../backend/src/main/java/com/gymapp/command/CommandResultService.java)는 직원 계정 변경을 `staff_result`에 보내고 일반 업무는 토큰 대상에 따라 `admin` 또는 `member`로 전달한다. 전환 후 두 관리자 경로 모두 DB가 일반 S·실제 U로 처리자 종류를 결정한다. `app_admin`은 현재 37의 미회수 `qualification_id`, 직원 `admin`은 원 C의 현재 A다. 본문에 요청자·자격·A를 받지 않는다.
2. **권한을 먼저 검사한다.** 원 동작과 실제 C·대상 범위, 현재 역할·업무·세션을 검사하고 25의 `(actor_kind,actor_id,operation,R)`에서 본인 건만 대조한다. AM4·AM11-head처럼 요청에 C가 없는 경우 위 표대로 처리한다. 대상 직원의 역할·소속·유효 A도 유지한다. 타인·타 센터 참조, 회수·역할 상실은 `ACCESS_DENIED`, 세션 폐기는 `SESSION_INVALID`다. 자격이나 A가 재부여되면 같은 U라도 새 키다. 옛 키를 탐색하거나 결과를 넘기지 않는다. 유효한 새 범위에 본인 결과가 없으면 `UNKNOWN`이다.
3. **입력 전체를 대조한다.** [정규화 규칙](#command)에 따라 C·동작별 대상·옵션·기대 버전·확인값·사유까지 원 변경과 같은 방식으로 해시를 계산한다. UUID·로그인 ID·날짜·시각·권한 집합과 생략 가능 키의 null 처리는 해당 명령과 같다. 44·53은 원 건수·기존 출석·조건부 사유, 48·51은 단일 `note`를 대조한다. 실행 후 현황으로 사유 필요 여부를 다시 정하지 않는다. 허용되지 않는 형태는 `INVALID_INPUT`, 같은 키에서 허용된 다른 C·입력·사유는 `REQUEST_CONFLICT`다. 기존 V20의 사유 없는 `reset_head`는 옛 성공 대조에만 종전 형식을 허용하고 새 변경에 쓰지 않는다.
4. **정지 중에도 결과 확인은 조회다.** 원 C의 조회 권한과 원 업무 권한이 남아 있으면 정지 전 직원 변경과 정지·복구 결과를 확인할 수 있다. 이미 바뀐 상태·버전·잔여·마감 등 실행 조건을 재적용하지 않는다. 중복 성공도 같은 자격·C·입력과 현재 허용된 참조만 확인한다. 새 실행은 정지 검사를 거친다. 회원 X8은 [2절](#command)대로 23·25에 C 생략 또는 null, `input:{bookingId:u}`로 본인 등록·B를 검사한다. 12·07·08도 정지 중에 실행할 수 있으므로 같은 X8로 결과를 확인한다. 정지로 금지된 회원 동작을 결과 조회로 실행할 수 없다.
5. 성공 응답은 `{state:"DONE",result:T}` 또는 `{state:"UNKNOWN"}`다. `T`는 고정 참조만 주며 2절의 삭제된 참조는 `{}`도 가능하다. 사유·전후 값·처리자·비밀값은 반환하지 않는다. 변경의 중복 성공도 같은 참조만 준다. `DONE`이면 현재 허용된 자료만 다시 읽는다. 이력은 [U52](#draft-q63)를 다시 적용한다. AM4는 반환한 C로 상세를 연다. 임시값 유실은 성공과 대상을 확인한 뒤 별도 초기화를 새로 확인받아야 한다.

**웹 복구** · U31·33에 따라 원 U·S·모드·C·동작·R·입력을 처리 중에만 메모리에 분리한다. 전환·목록 복귀 후에도 원 C로 자동 확인하고 현재 화면의 C로 바꾸지 않는다. 다른 센터 화면에는 결과·늦은 응답을 표시하지 않는다. 원 입력이나 주체를 잃으면 확인을 멈춘다. 브라우저 장기 저장·공유·Y11·지원 전용 X8은 없다.

| 상황 | 재시도와 화면 처리 |
|---|---|
| 503 `TEMPORARILY_UNAVAILABLE` 응답을 받음(문장 시간 초과 포함) | 되돌려져 효과가 없다. 원 주체와 입력이 유지될 때만 같은 R·같은 입력으로 최대 두 번 자동 재시도한다. 응답 유실에는 적용하지 않는다 |
| 응답 유실·해석 불가 | 변경을 보류하고 X8부터 호출한다. X8 일시 실패는 조회만 재시도한다. 400·401·403·409는 해당 입력·세션·권한·충돌을 처리하고 원 변경의 거절로 단정하지 않는다 |
| 관리자 `UNKNOWN` | **같은 R과 새 R 모두 재전송 금지**. 미실행 증거가 아니다. X8 재조회·허용된 현황·운영 기록으로 확인하고 끝내 불명일 때만 운영자 문의를 안내한다. 상태 일치·이름·주소·목록 누락으로 성공을 추정하거나 AM4를 다시 보내지 않는다 |

<a id="draft-q65"></a>

### 12.5 Q-65 · 출시 전 앱 관리자 로그인과 보안 기록

> 로그인·등록·교체·복구는 [V35](#app-admin-otp)에서 아래 내용대로 구현했다. 이 절의 ‘제안’과 ‘신규’는 구현 전 표현이다. 활동 기록의 저장과 두 기록의 조회는 [V36](#app-admin-history)에서 구현했다.

[U53·N-20](06-security.md#app-admin)과 [교체 등록에 대한 추가 결정](../foundation/02-requirements.md#admin-changes)을 함께 적용한다. 직원은 [AM1-login](#admin-auth)의 비밀번호 확인만으로 Access를 받는다. 앱 관리자의 평소 OTP 확인은 로그인 때만 한다. **추가 확정** · 기기 교체의 마지막 6자리 확인은 새 인증 앱 등록 절차에 포함한다. 문자 OTP·복구 코드·중요 작업 재인증은 두지 않는다. 인증 호출은 R·X8 대상에서 제외한다. 관리자 인증 POST·PUT은 허용 Origin과 `X-Admin-Request: 1`을 검사한다. QR·번호·비밀번호·토큰은 웹 주소·로그·분석·이력·브라우저 저장소에 남기지 않는다. 인증 응답은 `Cache-Control: no-store`다.

#### AW-01 · 최초 등록, 서버 초기화 직후와 일반 로그인

| 호출 | 권한과 입력 | 성공 data와 화면 |
|---|---|---|
| AM1-login 변경 | POST `/auth/login` `{loginId:s,password:s}`. 로그인 전 | 직원은 기존 `Access`. 앱 관리자는 `{step:enroll/verify,challengeId:u,expiresAt:z}`. 첫 등록·서버 초기화 직후만 enroll, 이미 등록했으면 verify. 이 단계에서 이전 브라우저 갱신 쿠키를 지우고 Access·일반 S·새 갱신 쿠키는 발급하지 않는다 |
| 등록 QR 신규 | POST `/auth/otp/enrollment` `{challengeId:u}`. 유효한 enroll 단계만 | `{qrPng:s,expiresAt:z}`. `qrPng`는 등록용 PNG의 Base64 본문이다. [AW-01](../admin-web/screen-specs-account-settings.md#aw-01)에서 인증 앱으로 스캔한다. QR 생성에 외부 서비스를 쓰지 않는다 |
| 로그인 완료 신규 | POST `/auth/otp/verify` `{challengeId:u,code:s}`. enroll의 새 QR 또는 verify의 등록된 인증 앱 | `code`는 앞자리 0을 보존하는 숫자 6자리 문자열 제안이다. 성공 시 `Access`와 회전용 갱신 쿠키 발급 후 AM2 → AM3. enroll은 확인한 기기만 등록한다 |

- `Access`는 [7절](#admin-auth)의 `{accountId:u,sessionId:u,accessToken:s,expiresAt:Unix초 정수,passwordChangeRequired:b}`다. 로그인 첫 응답은 `step`이 있는 미완료 객체와 기존 Access 중 하나다. 회원 인증번호 API와 섞지 않는다. 미완료 단계의 `expiresAt`은 UTC 시각이다.
- 서버는 일회용 `challengeId`를 해당 로그인 시도·브라우저·U·당시 자격·등록 버전에 묶고 전용 HttpOnly·Secure·SameSite=Strict 쿠키와 함께 검사한다. 유효기간은 발급 시점부터 5분으로 제안한다. 이 값으로 AM2·Y3·AM3·업무·X8·토큰 갱신은 불가하다. 앱 관리자 일반 S는 OTP 완료와 현재 자격을 확인해야 발급·갱신한다. 전환 전 OTP 미확인 세션으로 우회하지 못하게 한다.
- 기등록자는 비밀번호만으로 enroll을 요청하거나 새 QR을 받을 수 없다. 등록 전 QR을 읽지 못하면 같은 `challengeId`의 유효기간 안에 명시적으로 다시 발급받고 이전 후보는 폐기한다. 로그인 성공 시 `challengeId` 소진·번호 재사용 방지·등록 확정·세션 발급·성공 기록을 한 거래로 처리한다. 실패·만료·회수·버전 경합 시 일반 세션을 열지 않는다. 첫 등록 실패는 미등록 상태를 유지한다.

<a id="draft-otp-qr"></a>

**같은 휴대폰에서 등록하는 경우(제안)** · 최초 등록·서버 초기화 후 등록·교체 모두 `qrPng`만 제공한다. [Google Authenticator의 URI 형식](https://github.com/google/google-authenticator/wiki/Key-Uri-Format)에서 `otpauth` 링크는 등록 비밀값을 포함한다. [Android의 링크 처리 방식](https://developer.android.com/training/app-links/create-deeplinks)상 여러 앱이 같은 링크를 받을 수 있어 웹이 전달 대상을 보장하기 어렵다. 보조 링크·원문 키·복사·다운로드 기능을 제공하지 않는다. QR 자체도 비밀값으로 다룬다. 제3자 스크립트·분석·화면 수집을 배제하고 이탈·완료·만료 시 화면과 메모리에서 지운다.

“컴퓨터나 다른 기기에서 관리자 웹을 열고 이 휴대폰의 인증 앱으로 QR을 스캔해 주세요.”라고 안내한다. 다른 기기에는 QR·링크를 전송하지 않는다. 첫 등록은 그 기기에서 새 로그인부터, 교체는 OTP를 마친 유효한 관리자 웹 세션에서 시작한다. 교체할 수 있는 세션도 기존 기기도 없으면 서버 직접 복구로 안내한다.

#### AW-04 · 휴대폰 교체·분실 시 로그인한 웹에서 다시 등록

**추가 확정** · 로그인한 앱 관리자 본인이 현재 비밀번호를 확인한 뒤 관리자 웹의 QR을 새 인증 앱으로 스캔한다. **새 앱의 6자리 번호 확인에 한 번 성공해야** 교체한다. 이전 기기의 OTP는 요구하지 않는다. 이 확인 결과를 다른 업무나 D-4의 비밀번호 변경 근거로 사용하지 않는다. [AW-04](../admin-web/screen-specs-account-settings.md#aw-04)의 경로와 처리는 아래와 같다.

| 신규 호출 | 입력 | 성공 data와 처리 |
|---|---|---|
| POST `/auth/otp/replacements` | `{password:s}` | `{replacementId:u,qrPng:s,expiresAt:z,version:i}`. 후보 하나를 U·자격·S·현재 등록 버전에 묶고 5분 미만 유효하게 둔다. 기존 등록 유지 |
| POST `/auth/otp/replacements/confirm` | `{replacementId:u,expectedVersion:i,code:s}` | `code`는 앞의 0을 보존한 새 인증 앱의 ASCII 숫자 6자리다. 확인 성공 시에만 `{replacementId:u,state:completed,version:i}`. 잠금 뒤 본인·세션·버전·기한과 후보의 번호를 확인하고 한 거래로 번호 소진·등록 교체·버전 +1·세션 정리·성공 기록을 확정한다 |
| POST `/auth/otp/replacements/cancel` | `{replacementId:u}` | `{replacementId:u,state:cancelled,version:i}`. 미완료 후보만 폐기하고 기존 등록을 유지한다 |
| GET `/auth/otp/status` | 본문 없음, 본인 일반 S | `{registered:b,version:i,replacementId:u?,state:none/pending/completed/cancelled/expired,expiresAt:z?}`. 본인 최신 교체의 ID와 상태, 진행 중일 때만 만료 시각을 제공한다. 교체 이력이 없으면 ID와 시각은 null이다. QR이나 비밀값을 다시 주지 않는다 |

- 위 호출은 모두 OTP를 마친 앱 관리자 본인의 일반 Bearer가 필수다. `expectedVersion`은 QR 발급 때 받은 양의 등록 버전이다. 비밀번호가 맞아도 새 앱 번호를 확인하기 전에는 새 등록을 로그인에 쓰지 못한다. 오입력·취소·만료·실패 시 기존 등록과 버전을 유지한다. 재발급은 현재 비밀번호부터 다시 확인하고, 새 후보 발급 성공과 함께 이전 미완료 후보를 폐기한다. 상세한 실패 처리는 [오류표](#draft-otp-errors)를 따른다.
- **완료 응답 유실** · 번호와 확인 요청을 재전송하지 않는다. 본인 일반 S에서 상태만 읽고 원 `replacementId` 일치·`state=completed`·`version=expectedVersion+1`을 모두 만족해야 성공으로 표시한다. `pending`이면 상태만 다시 읽는다. 같은 후보의 취소·만료가 확인되면 다시 시작할 수 있다. ID·버전 불일치, 조회 불가·세션 소멸은 성공이나 실패로 단정하지 않는다. 재로그인할 수 있으면 같은 본인으로 상태를 확인하고, 불가능하면 운영 확인·직접 복구로 안내한다. 기존 OTP 복원·QR 재표시는 없다.

<a id="draft-otp-sessions"></a>

**교체 성공 후 세션 제안** · [D-4](#admin-auth)처럼 교체한 현재 S는 유지한다. 그래야 응답을 잃어도 같은 S에서 상태를 확인할 수 있다. 현재 S의 접근 만료·갱신 쿠키 회전·무활동 만료 규칙을 유지하고 교체로 새 토큰이나 추가 수명을 부여하지 않는다. 기존 비밀번호 확인 근거는 지운다. 같은 S를 공유하는 탭도 같은 세션이다. 다음 로그인부터 새 기기 번호를 쓴다.

기기를 잃어버린 경우에 대비해 해당 U의 **다른 모든 S와 그 갱신 수단**을 교체 거래 안에서 폐기한다. 폐기된 S의 접근 토큰도 다음 요청부터 401 `SESSION_INVALID`다. 기존 OTP·미완료 후보·진행 중 로그인 시도도 무효화한다. 동시 갱신·로그인 완료·교체는 U 잠금 뒤 생존 세션과 등록 버전을 재검사한다. 실패·취소만으로 다른 세션을 종료하지 않는다. 서버 직접 초기화는 현재 S도 포함해 전부 폐기한다.

#### 로그인 불가 시 서버 직접 복구와 오류

- **현행** · [운영 CLI](../../backend/README.md#admin-auth)의 `admin-bootstrap create`는 최초 생성, `admin-bootstrap recover`는 유효한 앱 관리자가 한 명이고 아이디가 일치할 때 비밀번호 복구와 세션 폐기를 한다. `recover`만으로는 인증 앱 등록을 지우지 않는다. 초기 운영자 한 명은 DB의 인원 제한이 아니다.
- **OTP 초기화(V35)** · U19·D-2의 전용 운영 역할과 본인 확인 절차에서만 `admin-bootstrap recover --reset-otp`를 쓴다. 공개 HTTP 경로는 없다. 기존 대화형 아이디·운영 인증·새 비밀번호와 확인 입력을 사용한다. 일치·단독 조건을 잠금 뒤 재검사하고 이전 OTP·등록 후보·진행 중인 로그인 시도·모든 세션과 갱신 수단을 무효화한다. 다음 로그인 상태를 enroll로 바꾸고 서버 복구 사건을 기록한다. 콘솔에는 성공 시 `ENROLL_REQUIRED`, 조건 불일치·실패 시 실패와 비정상 종료만 남긴다. 실패는 전체 롤백한다. 결과 유실 시 운영 기록과 등록 상태를 먼저 확인한다. 다음 AW-01에서 비밀번호 → QR → OTP를 모두 거친다.
- **유지** · 직원은 AM1과 U41을 유지한다. 정상 인계는 [U40의 당사자 직접 인계](../foundation/02-requirements.md#app-admin)를 따르며 별도 기능을 만들지 않는다. D-4는 본인 비밀번호 변경에만 `POST /auth/password-check` `{password:s}` → `{}` 뒤 같은 S에서 10분 미만에 `PUT /auth/password` `{password:s}` → `{}`를 사용한다. 성공하면 해당 S만 유지하고 확인 근거를 지운다. 근거 누락은 `REAUTH_REQUIRED`다. 세션별 5회 실패 시 15분 잠금, D-5 무활동 만료(앱 관리자 1시간·직원 8시간), 접근 만료 시 한 번의 직렬 갱신과 쿠키 보호는 유지한다.

<a id="draft-otp-errors"></a>

#### OTP 오류와 잠금 제안

**현행 기준** · [AdminAuthService](../../backend/src/main/java/com/gymapp/auth/AdminAuthService.java)와 [V18](../../backend/src/main/resources/db/migration/V18__admin_web_sessions.sql)의 `admin_begin`·`admin_fail`·`admin_finish`는 비밀번호 비교 전에 시도를 예약한다. [설정값](../../backend/src/main/resources/application.yml)은 D-3 아이디별 연속 5회 실패 시 15분, IP별 1시간 20회, D-4 비밀번호 확인은 S별 5회 실패 시 15분이다. [오류 처리](../../backend/src/main/java/com/gymapp/common/api/GlobalExceptionHandler.java)와 [브라우저 헤더](../../backend/src/main/java/com/gymapp/auth/AdminBrowserFilter.java)는 이미 `Retry-After`를 지원한다. V35부터 앱 관리자는 비밀번호가 맞아도 세션을 만들지 않고 실패 횟수도 지우지 않는다. 번호 확인을 마쳐야 둘 다 처리한다.

**추가 규칙(V35)** · [OTP 재사용 방지와 실패 제한](https://pages.nist.gov/800-63-4/sp800-63b.html)에 맞춰 확인을 직렬화한다. 아래 시간·횟수는 프로젝트 제안이다. [공통 실패 봉투](#wire)는 유지하고 남은 시도 횟수·계정 존재·어느 제한인지·비밀값을 돌려주지 않는다.

| 단계와 조건 | HTTP·코드 | 서버 처리와 다음 행동 |
|---|---|---|
| AW-01 아이디·비밀번호 불일치 | 400 `INVALID_INPUT` | 없는 아이디도 동일하게 센다. 비밀번호를 지우고 직접 재입력한다. 한도 도달 시 아래 429가 우선한다 |
| AW-01 유효한 `challengeId`에서 번호 불일치·허용 시간 밖의 번호·사용한 번호 | 400 `INVALID_INPUT` | 비교 실패 1회. 한도 미만이면 같은 시도와 등록 후보를 유지한다. 번호를 지우고 인증 앱에 새 번호가 나오면 직접 입력한다. 등록 QR을 다시 받을 필요는 없다 |
| AW-01 시도 만료, 소진·교체, 다른 주체·브라우저·단계 | 만료 400 `OTP_EXPIRED`, 소진·버전 경합 409 `STATE_CHANGED`, 접근 위반 403 `ACCESS_DENIED`. 같은 브라우저에서 새로 로그인하면 쿠키도 새 시도의 것으로 바뀌므로, 이전 탭이 옛 `challengeId`를 보내면 409가 아니라 403이다 | 번호 비교 없이 거절한다. 화면에서 시도·후보·입력을 지우고 로그인부터 다시 시작한다. 다른 주체의 후보는 조작하지 않는다 |
| AW-04 교체 시작 시 현재 비밀번호 오류 | 400 `INVALID_INPUT` | 교체 전용 S 실패 1회. 새 후보·QR·확인 근거를 발급하지 않는다. 비밀번호를 비우고 재입력한다. 한도 미만이면 기존 유효 후보와 등록은 그대로다 |
| AW-04 유효 후보의 새 번호 불일치·허용 시간 밖의 번호·재사용 | 400 `INVALID_INPUT` | 같은 교체 전용 S 실패 1회. 기존 등록 유지. 한도 미만이면 같은 후보의 남은 시간 안에 새 번호를 직접 입력한다 |
| AW-04 취소·만료·소진된 후보 또는 버전 경합 | 409 `STATE_CHANGED` | 교체하지 않고 상태를 읽는다. 만료·무효 후보의 비밀값을 폐기한다. 완료 건은 결과만 대조한다 |
| 공통 형식 오류, 유효하지 않은 세션·권한 | 400 `INVALID_INPUT`, 401 `SESSION_INVALID`, 403 `ACCESS_DENIED` | 필수 키 누락·잘못된 UUID·6자리 형식 오류는 비교 전에 거절해 횟수에 넣지 않는다. 형식을 고치거나 세션·권한 상실 시 해당 화면을 닫는다 |
| 로그인 또는 교체 제한 도달·잠금 중 | 429 `LOGIN_LOCKED` | `retryable=true`와 `Retry-After` 초를 준다. 입력과 해당 시도·후보를 폐기한다. 대기 후 AW-01은 새 로그인, AW-04는 현재 비밀번호부터 직접 다시 시작한다 |
| QR 생성·저장 장애, 응답 유실 | 503 `TEMPORARILY_UNAVAILABLE`, 500 `INTERNAL_ERROR` 또는 결과 불명 | 저장 실패 시 변경을 롤백한다. 응답 유실은 결과 불명이다. 비밀번호·번호·QR 발급·교체 확인을 자동 재시도하지 않는다. AW-01 완료 유실은 아래 절차를, AW-04는 [상태 조회](#draft-otp-sessions)를 따른다 |

- **AW-01** · 같은 정규화 아이디의 비밀번호·OTP 비교 실패를 합산한다. 첫 4회까지 별도 서버 대기 없이 직접 재입력할 수 있다. 연속 5번째 실패부터 마지막 실패 뒤 15분간 잠근다. IP별로는 최근 1시간에 실패 20건이 되면 20건 미만이 될 때까지 막는다. 각 비교 전 아이디·IP 한도를 함께 검사하고 자리를 예약해 동시 요청도 한도를 지킨다. 비교 성공은 해당 예약만 해제하며, 연속 실패는 로그인 **완료** 또는 잠금 기한 경과 때만 지운다. IP 집계는 성공으로 지우지 않는다. 새 시도·QR 재발급으로 초기화하지 않는다.
- **AW-04** · 교체 시작의 비밀번호와 새 앱 번호 비교 실패를 같은 S에서 합산해 5회째부터 15분간 교체 시작·확인만 잠근다. 잠금 전에는 별도 서버 대기가 없다. 성공적으로 교체하거나 잠금이 끝나면 초기화한다. 취소·후보 재발급으로 초기화하지 않는다. D-3·D-4의 실패 수와 분리한다. 상태 조회·로그아웃은 가능하다.
- **대기** · 한도에 닿은 요청부터 429다. 잠금 중에는 비교·추가 차감·시간 연장을 하지 않는다. 동시에 걸린 제한 중 가장 늦은 해제까지의 초를 올림해 최소 1로 보낸다. 화면은 해당 시간 동안 제출을 막고 남은 시간을 표시한다. 헤더 누락·오류 시 시간을 추정하거나 자동 제출하지 않는다. 회원 문자용 A1·A2의 재전송·횟수 오류를 쓰지 않는다.
- **폐기** · `challengeId`와 교체 후보는 각각 발급부터 5분, 만료 정각부터 사용 불가다. 등록 QR 재발급은 같은 시도의 기한을 늘리지 않는다. 새 로그인은 같은 브라우저의 이전 시도와 미확정 등록 후보를 대체한다. 로그인 잠금 시 해당 시도(아이디 잠금이면 그 아이디의 모든 시도), 교체 잠금 시 해당 S의 후보를 무효화한다. 취소·만료·재발급·자격 회수·관련 S 종료 시 해당 미완료 후보의 비밀값을 지운다. 성공한 번호는 유효 구간 안에 다시 받지 않는다. QR을 잃으면 최초 등록은 유효 시도 안에서 명시적으로 재발급하고 교체는 상태 확인과 미완료 후보 취소 후 다시 시작한다.

**AW-01 로그인 완료 응답 유실** · `/auth/otp/verify`의 응답이 끊겨 결과를 알 수 없으면 원 시도의 성공·실패를 단정하지 않는다. AM1-refresh의 `Access`와 AM2에는 원 `challengeId`가 없다. 같은 계정으로 다른 탭에서 로그인해도 원 시도와 발급 세션을 연결할 수 없다.

1. 해당 탭은 원 `challengeId`와 입력을 버리고 늦은 응답을 무시한다. 원 요청을 재전송하지 않고 결과 확인용 AM1-refresh·AM2도 호출하지 않는다. 응답 유실만으로 다른 세션을 로그아웃하지 않는다. 일반 세션의 갱신은 접근 토큰 만료 시에만 한 번 직렬로 처리한다.
2. 사용자가 AW-01에서 아이디·비밀번호로 AM1-login을 새로 시작한다. 서버는 현재 등록 상태를 다시 확인하고 새 `challengeId`를 발급한다. 최초 등록·서버 초기화 후 재등록이 미완료이면 `enroll`에서 새 QR을 스캔하고 OTP를 입력한다. 직전 시도에서 등록이 완료됐거나 이미 등록한 계정이면 `verify`에서 등록된 기기의 새 번호만 입력한다. 기등록자에게 비밀번호만으로 새 QR을 주지 않는다.
3. 이 탭의 새 시도에서 OTP 확인 성공 응답을 직접 받은 뒤에만 그 `Access`로 AM2 → AM3를 진행한다. 새 로그인 성공으로 원 시도의 결과를 확정하지 않는다.

#### 로그인·활동 기록 조회

> [V36](#app-admin-history)에서 구현했다. 양이 많아 한 번에 200건씩 주고 `beforeEventId`로 이어 보는 방식을 더했다. 서버 복구(`server_recover`·`server_reset_otp`)는 로그인 이력에만 있다.

**출시 조건** · 앱 관리자 로그인 성공·실패와 활동 기록을 **1년간 보관**하고 앱 관리자 화면에서 조회한다. [35의 실패 제한 자료와 39의 계정 성공 이력](04-table-specification.md#app-admin)은 일부만 포함한다. 별도 보안 기록에는 로그인 성공·실패·잠금, OTP 등록·교체·서버 복구, 앱 관리자 고유 업무와 센터별 조회·변경의 시각·주체·행위·결과·대상 C를 남긴다. 실패는 업무 롤백과 분리해 보존한다. 성공 변경은 원 사건과 연결해 중복을 막는다. 사유·전후 값·인증정보·요청 본문을 복사하지 않는다. 미등록 아이디 시도를 특정 앱 관리자에게 귀속하지 않는다.

| 신규 호출 | 권한·질의 | 성공 data |
|---|---|---|
| GET `/platform/login-history` | OTP 완료 앱 관리자 일반 S, `{Range,outcome:success/failure?}` | `{eventId:u,occurredAt:z,operation:s,outcome:success/failure}[]`. 비밀번호·등록·번호 확인 등 로그인 단계와 결과만 제공한다 |
| GET `/platform/activity-history` | 같은 자격, `{Range,centerId:u?,operation:s?}` | `{eventId:u,occurredAt:z,operation:s,outcome:success/failure,centerId:u?}[]`. 고유·센터 업무와 복구를 구분하고 전역 건은 C가 null이다 |

조회는 **현재 본인 계정의 앱 관리자 기록만** 보여 준다(2026-12-22 확정). U와 현재 자격은 서버에서 확인하고 요청으로 타인 계정을 받지 않는다. C 필터는 해당 센터의 본인 활동에만 적용한다. 직원·회원과 센터 이력 API에는 제공하지 않는다. 앱 관리자끼리도 서로의 기록을 볼 수 없다. 한국 날짜 범위 안에서 보관 중인 행만 시각·사건 ID 내림차순으로 읽는다. 조회 실패와 빈 결과를 구분한다. 잘못된 기간·필터는 `INVALID_INPUT`, 자격 상실은 `ACCESS_DENIED`로 즉시 화면을 비우고, 일시 실패는 조회만 다시 한다. **출시 전 법정 보관 기간을 별도로 확인**한다. 1년은 제품 요구사항이며 센터 원장·Y9·결과 25·제한 기록 35의 수명을 일괄 변경하지 않는다.

<a id="admin-draft-tests"></a>

### 12.6 구현 시 대조할 사례

[8단계 검증 계획](../plan/stages/08-backend.md#app-admin)에 아래 사례를 더한다. 모두 후속 구현의 기대 결과다. V20의 Spring·OpenAPI·양 SDK 77개 호출을 기준으로 기존 직원 입력을 유지하고, 필수 응답 키가 달라지는 ST-history·AM1 등은 화면과 생성 타입을 함께 전환한다. 새 경로와 기존 경로의 변경을 분리해 실제 HTTP와 대조한다.

| 대상 | 재현 조건 | 기대 결과 |
|---|---|---|
| Q-61 | 같은 세션에서 C1 → C2 → C1로 전환한다. C2 대상 ID와 C1 경로를 섞고 전환 전 응답을 늦게 도착시킨다 | 다른 C의 참조는 거절한다. 늦은 응답은 폐기한다. 새 소속·A는 0건이다. X5 전체 번호와 X6의 이름만 있는 개인정보를 대조한다 |
| Q-61 · Y2 | AW-20 첫 조회에서 PC 날짜 2026-12-21의 수업이 없다. 성공 `data`는 `{"today":"2026-12-22","asOf":"2026-12-21T15:05:00Z","classes":[]}`다 | 빈 화면을 확정하기 전에 `fromDate=2026-12-22&untilDate=2026-12-23`으로 다시 조회한다. 수업이 있으면 아래 예처럼 행에 날짜·판정 시각을 반복하지 않는다 |
| Q-61 · Y1과 Y2 | 같은 회원의 `010`·`8210`·중간 숫자를 검색하고 C1 수업과 C2 또는 없는 수업을 한 번에 조회한다 | 검색 결과는 M당 한 건, 응답은 `8210`이다. Y2 혼합은 원인 구별·부분 성공 없이 403, 중복은 400이다 |
| Q-62 · 05·06 | 운영·정지 각각 발급 전후에 빈 검색어·이름 일부와 C 직접 제출을 대조하고 동의 중 정지시킨다 | 미발급은 행 없음·직접 신청 거절, 발급 후 두 상태 모두 자동 노출이다. 정지하면 새 신청·동의 저장은 0건이다. 관리자만 상태를 보고 회원은 등록 불가 안내만 본다 |
| Q-62 · 34 | 운영 C와 정지 C에 마감 전·정각 확정과 유효 대기를 둔 회원이 서비스에서 탈퇴한다 | 두 C 모두 마감 전 확정만 한도 소모 없이 복구한다. 본인 유효 대기는 종료하며 빈자리 승격은 운영 C에서만 일어난다 |
| Q-62 | 예약 마감 15시·취소 마감 16시인 수업에 정지 중 23·25·51을 각각 실행한다. 별도 조건에서 15시 30분·16시 정각에 복구하고 S2 순서를 바꾼다 | 정지 중 승격 0건. 15시 30분에는 남은 대기 중 적격자부터 빈자리를 채운다. 16시에는 승격 0건이며 남은 대기별 마감 종료와 허용된 종료 알림이 각 1건이다 |
| Q-63 | 최초 출석과 정정, 예약자 0명과 1명인 폐강, 확인 뒤 건수 변경을 비교한다. 같은 사건을 세 관리자 역할과 회원으로 조회한다 | 사유 누락과 상태 경합을 구별한다. 변경·전후 이력은 함께 반영한다. 앱 관리자 처리자 ID는 센터 응답에 없고 사유·전후 값은 해당 C를 선택한 앱 관리자와 그 센터 최고 관리자의 Y9 상세에만 있다 |
| Q-63 · Y9 | 같은 C의 7종 계정 이력과 수업·회원·삭제한 템플릿 사건을 목록·상세·행위 필터에서 비교한다 | 이력 조회 코치에게 대상 계정 표시명·ID는 없다. 필터로 숨긴 정보를 찾을 수 없다. 중복 사건·전화·생일은 없다. 53 입력·정정은 같은 필터로 찾는다 |
| Q-64 | AM4 응답 유실, 51 사유 변경, 자격 회수·재부여, 직원의 기존 두 형태의 51과 X8을 대조한다 | 원 AM4만 생성 C를 돌려준다. 같은 키의 다른 유효 사유는 충돌한다. 이전 자격 결과 노출·중복 효과·임시값 재표시·관리자 UNKNOWN 재전송은 0건이다 |
| Q-65 | OTP 전 직접 진입·갱신, 번호 재사용, QR 교체 취소·완료, 서버 복구 뒤 옛 기기와 세션 사용을 시도한다 | 미완료·재사용·폐기된 수단은 거절한다. 취소 시 기존 등록을 유지한다. 성공·실패·복구 기록의 1년 조회 범위와 인증정보 미노출을 확인한다 |
| Q-65 · 제한 | 같은 아이디의 비밀번호 2회·번호 3회 실패, IP 20번째 실패와 교체 전용 S 5번째 실패, 5분 만료 정각을 각각 비교한다 | 한도 도달부터 429와 `Retry-After` 초를 반환한다. 잠금·만료 후보로는 완료 불가다. QR 재발급·비밀번호 단계 성공으로 제한을 풀지 않는다 |
| Q-65 · 교체 | S1에서 현재 비밀번호 → QR → 새 앱 번호 순으로 진행한다. 오입력·후보 만료·정상 완료와 S2 동시 갱신을 대조한다 | 성공 전 등록은 유지한다. 성공하면 S1만 남고 S2 접근·갱신과 이전 기기 OTP를 거절한다. QR 외 보조 링크·키 원문은 없다 |
| Q-65 · 시험 | 위 두 행과 아래 응답 유실 행 | [AppAdminOtpIntegrationTest](../../backend/src/test/java/com/gymapp/auth/AppAdminOtpIntegrationTest.java)가 HTTP와 DB로 확인한다. 1년 기록의 저장·조회는 [PlatformHistoryIntegrationTest](../../backend/src/test/java/com/gymapp/auth/PlatformHistoryIntegrationTest.java)가 확인한다 |
| Q-65 · 응답 유실 | 탭 A에서 최초·서버 초기화 후 등록 또는 기등록 로그인 완료 응답을 잃고 탭 B에서 같은 계정으로 로그인한다. 별도로 AW-04 교체 완료 응답을 잃는다 | A는 원 요청 재전송·갱신·업무 진입 없이 새 로그인부터 시작한다. B의 성공을 A의 성공으로 표시하지 않는다. AW-04는 원 교체 ID·완료 상태·증가한 버전을 대조한다 |

**Y2 보정 조회 성공 `data` 예시**

```json
{
  "today": "2026-12-22",
  "asOf": "2026-12-21T15:05:01Z",
  "classes": [
    {
      "classId": "da52c5da-7880-47a1-be6d-1c519b5984ce",
      "classTypeId": "ba497a48-7933-41a0-a941-5aa653b26422",
      "classTypeName": "요가", "title": "아침 요가", "description": "기초반", "instructorName": "김하늘",
      "startsAt": "2026-12-22T00:00:00Z", "endsAt": "2026-12-22T01:00:00Z",
      "capacity": 10, "waitCapacity": 3,
      "opensAt": "2026-12-15T00:00:00Z", "bookingClosesAt": "2026-12-21T23:30:00Z",
      "cancelClosesAt": "2026-12-21T23:00:00Z", "remindAt": "2026-12-21T22:00:00Z",
      "cancelledAt": null, "isVisible": true, "confirmedCount": 10, "waitingCount": 1
    }
  ]
}
```
