# 07. API 요청·응답 명세

6단계 산출물이다. 회원 앱 P0의 화면은 아래 ID로 동작을 찾고 `api/`의 lowerCamelCase 메서드를 호출한다. 예를 들어 수업 상세는 14 `getClassOptions`, 예약은 22 `bookClass`, 결과 복구는 X8이다. 01~54는 [03 9절의 대표 호출](03-database-design.md)과 [06 3절의 번호](06-security.md)를 따른다. X1~X8은 [05의 추가 호출](05-database-functions.md#contract)이다. 숫자만 쓴 참조는 이 문서의 호출 ID다.

[전송·공통 타입](#wire) · [실행과 오류](#command) · [로그인·종료](#auth) · [센터](#center) · [수업·수강권](#class) · [알림](#push) · [관리자](#admin) · [서버 경계](#server) · [예제](#example) · [검증표](#test)

기준은 [01의 기술 선택과 인증](../foundation/01-tech-stack.md), [02의 화면과 업무 규칙](../foundation/02-requirements.md), [04의 열과 제약](04-table-specification.md), 03·05·06이다. **배포 전 설계**다. SDK 외의 함수·경로·필드 표기·조회 전송 단위·Edge 이름은 구현 설계값이다. 운영 중인 주소나 실측 결과를 뜻하지 않는다.

<a id="wire"></a>

## 1. 화면에서 서버까지

### 전송 규칙

| 표기 | 앱 어댑터가 보내는 요청 | 해석 |
|---|---|---|
| 조회·즉시·접수·후속 | [Supabase RPC](https://supabase.com/docs/reference/javascript/rpc) `supabase.schema('api').rpc(표의_이름, 인자객체)`, POST `/rest/v1/rpc/{이름}` | 조회도 POST다. 26·27은 공개된 열만 읽는 invoker RPC다. 그 외에는 private 세션 진입점이 권한을 확인한다. 즉시는 한 거래, 접수는 2절을 따른다. |
| 직접 X1 | [커스텀 스키마](https://supabase.com/docs/guides/api/using-custom-schemas) api, GET `/rest/v1/app_versions?select=platform,minimum_build,latest_build,store_url&platform=eq.{platform}` | 테이블 직접 조회는 이 네 열만 허용한다. 1행을 객체로 변환한다. |
| A | `supabase.auth`의 3절 메서드와 A5 전용 원문 GET | SDK 인자와 응답을 Auth 모듈에서 변환한다. |
| E | [functions.invoke](https://supabase.com/docs/reference/javascript/functions-invoke)로 POST `/functions/v1/{표의 이름}` | JSON 객체 한 개. 앱 호출 중 E4 외에는 본인 JWT와 DB를 재검사한다. E4는 서명 확인증으로만 인증한다. |
| W | 공개 약관 사이트의 현행 메타데이터와 버전 원문 GET 두 건 | 웹 원문과 게시 메타데이터를 함께 읽는다. terms 테이블은 공개하지 않는다. W는 Supabase 밖의 정적 호스팅과 현행 약관 선택 함수로 운영한다([호스팅 결정](terms-site-hosting.md)). |

- HTTPS와 UTF-8 JSON(W 원문은 HTML)을 사용한다. 앱 SDK는 프로젝트 주소와 publishable key(`apikey`), E4 외 보호 호출에는 `Authorization: Bearer <access_token>`을 사용한다. Data API의 POST는 `Content-Profile: api`, GET은 `Accept-Profile: api`다. 앱·브라우저에 관리 키를 넣지 않는다. W는 Supabase 키와 인증을 보내지 않는다. W 기준 주소는 앱 환경 변수(예: `EXPO_PUBLIC_TERMS_BASE_URL`, 로컬은 PC 내부 주소)로 둔다. current.json은 `application/json`과 `Cache-Control: no-store`, 원문 HTML은 `text/html; charset=utf-8`과 `Cache-Control: public, max-age=31536000, immutable`로 응답한다.
- 공개는 로그인 불필요, 인증은 미완료 포함 본인, 회원은 가입 완료 본인 N, 등록은 해당 C의 active M인 회원, 관리자는 해당 C의 유효 A다. 관리자 전용 계정은 회원 절차에 들어가지 않는다. 일반 보호 호출에서 서버는 서명·발급자·대상·만료와 sub=U, session_id=S, 실재 계정·세션 쌍, 삭제·종료 표식 부재, 최신 역할·소유를 매번 검사한다. 메타데이터·클라이언트 시각·본문 주체를 신뢰하지 않는다.
- 표의 입력은 이름 있는 객체다. X8 input과 PATCH의 키도 같은 변환을 적용한다. `()`는 `{}`, 묶음은 같은 깊이에 펼친다. RPC는 입력과 중첩 키를 snake_case로 바꾸며 별도 접두사는 없다. Edge는 camelCase다. RPC는 [scalar 반환](https://docs.postgrest.org/en/stable/references/api/functions.html)인 단일 `jsonb` 값으로 아래 봉투를 반환하며 필드 키는 snake_case다. 어댑터가 중첩 키까지 camelCase로 바꾼다. 열거값·동작명·불투명 문자열은 바꾸지 않는다. SDK 외부 `{data,error}`의 오류부터 확인한다.
- 성공은 `{ok:true,data:T,error:null}`, 실패는 `{ok:false,data:null,error:{code:s,retryable:b}}`다. 표의 반환은 T다. 단일 별칭은 해당 키 한 개의 객체다. 예를 들어 B는 `{bookingId:u}`, OK는 `{}`다. 고정 결과와 재조회 값은 구분한다. 읽기에는 `[]`와 0도 성공이다. 단건 없음은 권한·대상 은닉 시 ACCESS_DENIED, 확인 가능한 상태 변화면 STATE_CHANGED다. RLS로 가려진 단건도 존재를 추측하지 않는다. 회원 앱은 26의 빈 목록과 27의 ACCESS_DENIED를 표시하기 전에 6절 절차를 따른다.
- 초기 목록은 별도 page·cursor 없이 지정 범위의 전체 배열(17은 두 배열을 담은 객체)다. 서버는 단일 JSON 집계로 반환하고 앱은 완성된 배열을 화면에서 나눠 그린다. 일·주·월 이동은 범위를 새로 요청한다. 잘림·파싱 실패는 성공으로 캐시하지 않는다. [행 제한](https://docs.postgrest.org/en/stable/references/configuration.html#db-max-rows)은 집계 내부 배열의 페이지 크기가 아니다. 응답 바이트·지연·메모리는 따로 시험한다. 기본 오름차순, 동률은 대상 UUID 오름차순이고 별도 순서 없는 집합도 UUID순이다. 빈 목록과 로딩·오류를 분리한다.
- 05는 초기 전체 결과를 name 오름차순(서버의 고정 정렬 규칙), 동명은 C 오름차순으로 준다. 센터 증가로 전체 조회가 부하 시험에서 정한 크기·지연·메모리 예산 중 하나라도 넘기 전에 서버 페이지 버전으로 전환한다. 새 버전은 같은 query에 첫 커서 없이 시작하고 마지막 (name,C) 초과부터 같은 순으로 다음 페이지를 요청한다. 다음 커서가 null이면 끝이다. 검색어 변경·목록 갱신은 처음부터 다시 읽는다. 초기 배열을 조용히 자르지 않는다.
- 화면은 계정·세션·센터·인자별 캐시를 쓴다. 시작·복귀·센터 전환·당겨서 갱신·변경 완료 때 해당 화면과 09·13~18·28 등 영향받은 조회를 갱신한다. 전환 전 응답은 폐기하고 해제·탈퇴·로그아웃 시 해당 범위를 비운다. 키·JWT·OTP·전화번호·프로필·기기 토큰·동의 원문·전체 본문은 로그와 추적 정보에서 제외한다.

### 타입 사전

- `u`는 UUID 문자열, `s`는 문자열, `b`는 boolean, `i`는 int32, `long`은 bigint의 십진 문자열, `d`는 YYYY-MM-DD, `z`는 오프셋 필수 RFC 3339 시각(응답 UTC Z), `T[]`는 배열이다. `a/b`는 둘 중 한 문자열이다. `?` 입력만 생략 또는 null을 허용하고 RPC는 누락 자리에 명시적 null을 채운다. 출력 `?`는 키가 있고 null 가능하다. 별도 ‘선택 키’만 응답에서 빠질 수 있다. 나머지는 필수·비NULL이다. PATCH는 지정 키만 보내고 null·빈 패치는 거절한다. 알 수 없는 키·코드, 잘못된 날짜·범위, 집합의 중복·null 원소는 INVALID_INPUT이다.
- 날짜 기준은 Asia/Seoul, 오늘 D는 서버 판정 시각 t의 한국 날짜다. 권과 홀딩은 양끝 날짜 포함, 수업·조회 시각은 시작 포함 끝 제외다. `Range`는 `fromDate:d,untilDate:d`로 앞 날짜 < 뒤 날짜, 양쪽 한국 자정 기준이다. 수업일은 startsAt 기준이다. 입력 표에서 별칭 뒤 ?도 동일하게 선택값이다. 객체 필드는 쉼표로 구분한다. `d`의 마지막 표현 가능일 `9999-12-31`을 수업 시작일의 **배타 상한**으로 둔다. 한국 시각 `9999-12-31T00:00:00+09:00` 미만만 허용하므로 마지막 수업일 `9999-12-30`도 다음 날 자정까지 조회할 수 있다. 수강권 종료일은 `9999-12-31`까지 **포함**하며 19의 연장 후에도 이 범위여야 한다.
- 아래 별칭은 각각 u다. 배열은 표에 적은 복수형 이름을 사용한다.

| 별칭 | 키 | 별칭 | 키 | 별칭 | 키 |
|---|---|---|---|---|---|
| C | centerId | M | centerMemberId | J | joinRequestId |
| L | classId | K | classTypeId | B | bookingId |
| P | passId | H | holdId | G | announcementId |
| F | notificationId | V | deviceId | N | memberId |
| Q | commandId | R | requestId | A | adminId |
| U | authUserId | S | sessionId | termId | termId |

### Spring Boot 전환

[01 8절](../foundation/01-tech-stack.md)과 [06의 이전 경계](06-security.md#spring)에 따라 화면 메서드·자료형·봉투·오류·정렬·R과 Q의 의미를 유지한다. 예시로 13은 GET `/api/v1/centers/{centerId}/classes?day=…`, 22는 POST `/api/v1/bookings`, 23은 POST `/api/v1/bookings/{bookingId}/cancel`이다. HTTP 어댑터가 URL 키를 본문에서 분리하고 나머지는 camelCase로 보낸다. 서버가 다시 DB 인자로 변환한다. 조회·최종 성공 200, 접수·처리 중 202, 실패는 2절의 분류를 제안한다. 실제 Supabase HTTP 상태와 독립적으로 봉투를 검사한다.

Auth는 유지한다. Spring은 JWT 검증 후 거래마다 서버 전용 private 진입점에 주체를 전달한다. 풀에 주체를 남기지 않는다. 같은 DB의 권한 검사·결과 키·선두 순서·업무 함수를 유지한다. 13·26의 범위부터 비교하고 T19·21·28·30 확인 후 변경을 옮긴다. 동작별 활성 쓰기 경로는 하나다. 복귀해도 원래 Q를 처리하며 구버전·관리자 의존이 끝난 뒤 RPC 권한을 회수한다.

<a id="command"></a>

## 2. 변경 한 번을 끝내는 법

**모든 즉시·접수 행에 마지막 R을 추가한다. 관리자 업무는 첫 인자 C도 추가한다.** 이미 표시한 키는 한 번만 넣는다. 등록 호출에서 입력에 없는 C는 L·P·B·H의 부모에서 찾는다. 앱은 결과 확인용으로 선택 당시 C를 따로 보존한다. 본인 N·A·S, 잔여·차감·판정 시각은 보내지 않는다. 32·33·34·03과 모든 관리자 변경에는 아래 복구 예외를 우선한다.

| ID와 RPC | 허용 주체와 입력 | 성공 data와 다음 호출 |
|---|---|---|
| X7 process_command | 회원·관리자 후속, Q만. 원 세션의 본인 일반 접수 | `{state:PENDING}` 또는 아래 최종형. Q 없음·타인·시스템·탈퇴는 모두 ACCESS_DENIED다. 일반 건은 유실·거절 시 X8로 확인한다. |
| X8 get_command_result | 회원·관리자 후속, `operation:s,R,C?,input:object`. operation은 원 RPC 이름, input은 원 업무 입력에서 R과 최상위 C만 뺀 객체다. 센터 업무는 원 C 필수, 전역은 null이다. | `{state:PENDING}`, `{state:UNKNOWN}` 또는 최종형. 접근 거절 시 중단한다. 탈퇴 제외, 종료는 E2 전용이다. |

1. 의사 한 번에 새 UUID R을 만들고 연타를 막는다. 어댑터가 완료까지 원 U·S와 주체(관리자는 당시 A 포함), operation·R·C·정규화 전 원 입력·받은 Q를 보호한다. 서버 키는 (주체 종류, 주체 ID, operation, R)다. C·대상·옵션·NULL·UUID·날짜·UTC 시각·키 순서를 통일하고 집합은 정렬하되 10의 순열은 보존한다. t·Q·세션·동적 기본값은 해시에서 뺀다. 단, 32와 그 X8은 검증한 S를 서버에서 해시에 포함한다. 같은 키의 다른 내용은 REQUEST_CONFLICT다. 33은 S도 별도로 대조한다.
2. 즉시는 최종 결과까지 한 거래다. 접수는 첫 DB 진입 동작으로 t를 정해 별도 커밋 후 `{state:"ACCEPTED",commandId:u}`를 준다. 예약 성공으로 표시하지 않는다. 34만 E5로, 나머지 접수는 X7로 실행한다. X7·X8은 새 R 없이 호출한다. 후속 최종 성공 data는 `{state:"DONE",result:T}`, 최종 실패는 공통 실패 봉투다. 어댑터는 result를 원 호출의 data로 풀어준다.
3. 유실 시 X8로 확인한다. PENDING은 간격을 늘려 재조회하고 관리자 변경의 UNKNOWN은 재전송을 금지한다. 회원 변경의 UNKNOWN은 원 주체와 현재 권한이 모두 확인될 때만 같은 R·입력으로 재전송한다. 즉시 변경도 유실 시 같은 키로 복구한다. 03 유실은 항상 02부터, 32는 33 전에 원 S에서, 33은 E2로, 34는 E5 절차로만 복구한다. 재접수 Q는 달라질 수 있다. 서버가 먼저 실행해 Q가 사라져도 X8은 저장된 결과를 찾는다. 결과는 코드와 현재 허용된 참조만 고정한다. 삭제된 J 등 참조가 제거된 성공은 `{}`도 허용한다. 현재 상태·잔여는 다시 읽는다.
4. 같은 센터·같은 키·전체 탈퇴의 선행 건은 [05 2절](05-database-functions.md#order) 순서를 지킨다. HTTP 도착·화면 시각이 기준이 아니다. 접수 롤백 확정만 새 t가 되며 실행 롤백은 원 Q·t를 보존한다. 최종 거절은 업무 효과를 롤백하고 일반 결과 기록 대상만 코드로 남긴다. N 생성 전 가입 거절·무권한 폐기는 일반 결과(04 문서의 25)를 쓰지 않는다. 탈퇴와 시스템은 성공·거절 모두 일반 결과를 만들지 않는다. 인증 상실은 효과 없이 폐기한다. 관찰·시계·장애 복구 순서가 불명확하면 실행을 중단한다.

관리자 변경의 X8은 현재 유효 A 범위만 본다. 48이 A1에서 성공한 뒤 응답이 끊기면 원 A를 확인한 직후에도 회수·재부여로 A2가 될 수 있다. 같은 U·C·R이라도 A2에서는 별도 키로 이중 조정된다. 서버가 재접수와 동시에 원 A 일치를 강제할 입력이 없으므로 UNKNOWN은 미실행의 증거가 아니다. 모든 관리자 변경에서 원 A를 따로 확인했어도 같은 R·새 R 모두 재전송하지 않는다. X8 재조회와 허용된 업무 조회(48은 X5의 잔여·이력), 운영 기록으로 원 처리 여부를 수동 확인한다. 확인 불가 시 미결로 둔다.

### 공통 오류와 화면 처리

아래 공통 오류는 모든 관련 호출에 적용한다. 개별 표에서 **상태**는 STATE_CHANGED, **입력**은 INVALID_INPUT, **권한**은 ACCESS_DENIED, **권 오류**는 아래 PASS 계열이다. 업무 거절은 retryable=false다. Auth 어댑터는 잘못된 로그인·문자 코드·번호 점유·암호 규칙 위반을 INVALID_INPUT으로 매핑하고 화면 맥락에 맞게 안내한다. 수정·재확인한 새 동작에만 새 R을 쓴다. 후속 화살표는 현재 주체에게 허용되고 원 요청·화면이나 허용된 조회로 필수 인자를 확보한 경우에만 따른다. 권한 상실 시 해당 범위 조회를 중단한다. 회수·숨김·삭제 등으로 값이 없으면 확인된 오류 코드에 맞는 안내로 끝낸다. 식별자·수치를 추측하거나 다른 역할로 조회하지 않는다.

| 분류와 HTTP 전환 예 | 코드와 판정 | 후속 |
|---|---|---|
| 401·403 | SESSION_INVALID 세션 소멸·차단, SIGNUP_INCOMPLETE 가입 전, ACCESS_DENIED 다른 소유·역할·범위 | 3절의 미결 복구를 우선한다. 일반 세션 소멸 확정 시 해당 S만 정리하고 로그인으로 이동한다. SIGNUP_INCOMPLETE는 회원 업무를 막고 3절의 가입·찾기 목적과 단계에 따라 처리한다. 일반 비밀번호 로그인·복구에서 미완료면 이번 S만 종료하고 E4 확인 후 가입 첫 화면으로 이동한다. 접근 거절 시 회원은 허용된 09 등으로, 관리자는 권한이 남은 센터 화면으로 돌아간다. 서버 작업은 중단한다. |
| 400·409·403 | INVALID_INPUT 형식·제약, TERMS_CHANGED 현행 동의 불일치, REAUTH_REQUIRED 인증 근거 부족 | 필드 수정, W 재표시, 해당 인증 흐름 재개(34·E5는 A3, 서버 작업은 중단·운영 확인) |
| 409 | STATE_CHANGED 선착·상태 변화, REQUEST_CONFLICT 키 재사용 오류 | 원 조회를 갱신하고 키 충돌은 원 요청부터 대조한다. |
| 409 | NOT_OPEN 오픈 전, BOOKING_CLOSED 예약 마감, CLASS_FULL 만석, WAITLIST_CLOSED 대기 불가, TIME_CONFLICT 시간 중복 | 회원은 해당 날짜 13·대상 L의 14, 관리자 50의 시간 충돌은 X5(C,M)·X6(C,L) 재조회, 자동으로 대기나 다른 권을 선택하지 않는다. |
| 409 | PASS_REVOKED 회수, PASS_TYPE_MISMATCH 종류, PASS_EXPIRED 만료, PASS_OUT_OF_PERIOD 수업일 범위, PASS_ON_HOLD 홀딩, PASS_EXHAUSTED 잔여 부족 | 회원 22·24는 14·17, 19~21은 17, 관리자 50은 X5(C,M)·X6(C,L)에서 확인되는 값만 사유와 함께 표시 |
| 409 | CANCEL_CLOSED 취소 마감, CANCEL_LIMIT_EXCEEDED 한도 없음, HOLD_CONFLICT 일정·홀딩 충돌, HOLD_LIMIT_EXCEEDED 일수·횟수 부족 | 회원 23은 해당 L의 14·수업일 16·17, 홀딩 한도는 17, 홀딩 충돌은 5절의 기간별 조회 후 중지 |
| 503 | TEMPORARILY_UNAVAILABLE 통신 단절·시간 초과·잠금·일시 서버 실패 | retryable=true. 재시도 버튼과 지연을 사용한다. 429는 허용 시점까지 기다린다. 변경은 위 결과 확인부터(관리자 UNKNOWN은 조회만), Auth·종료는 3절부터 복구한다. |

HTTP 2xx도 업무 오류일 수 있다. 확인된 만료는 같은 S로 갱신 후 재검사하고, 검증된 인증 거절·권한 거절만 각각 401·403에 대응시킨다. 모르는 전송 오류·잘못된 응답은 성공이나 미가입으로 해석하지 않는다. 결과 불명으로 보류하고 일시 장애만 재시도한다. 스키마 불일치·불변식 오류는 자동 반복 없이 운영 확인한다. DB 번호와 SDK 원문은 화면에 노출하지 않는다.

- 어댑터가 전송 전 타입·필수 키·허용 키·UUID·범위·집합을 검사한다. 잘못된 값은 로컬 INVALID_INPUT(false)이며 전송하지 않는다. 서버도 독립 검증한다. [PostgREST 오류](https://docs.postgrest.org/en/stable/references/errors.html) 중 함수 진입 전 잘못된 JSON·인자 누락/추가·UUID 변환 실패(예를 들어 22P02)가 요청 위반으로 확인되면 같은 입력 오류로 바꾼다. 인자 이름이 맞지 않아도 PGRST202가 날 수 있다. 계약에 맞는 요청에서 함수·시그니처·스키마 캐시가 맞지 않으면 배포 오류로 분리해 운영 확인한다. 함수 진입 전 오류에는 Q·업무 결과가 없다.
- [Edge 오류](https://supabase.com/docs/guides/functions/error-handling)는 비2xx FunctionsHttpError도 error.context.json()에서 유효한 실패 봉투를 읽어 code·retryable을 유지한다. 본문 누락·파싱 실패를 업무 거절로 만들지 않는다. FunctionsFetchError·FunctionsRelayError는 전송·중계 실패로 분리하고 일시 장애만 TEMPORARILY_UNAVAILABLE로 처리한다. 도달 여부가 불명인 변경은 결과 복구가 우선이다.

<a id="auth"></a>

## 3. 시작·인증·프로필·종료

`Profile`은 `name:s,birthDate:d,gender:male/female`다. 공백뿐인 이름은 거절하고 생일은 한국 날짜로 만 14세 당일부터 가능하다. `Phone`은 국내 010 뒤 8자리만 받아 8210 뒤 8자리로 정규화한 문자열이다. 센터 문의 번호는 일반 문자열이다. `Platform`은 ios/android다.

| ID와 이름 | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| X1 app_versions | 공개 직접 (platform:Platform) | platform:Platform,minimumBuild:i,latestBuild:i,storeUrl:s. 최소 미만 차단, 최신 미만 안내, 행 누락은 일시 오류로 재조회 → A5 |
| W terms | 공개 웹 (kind:service/privacy/center_share) | kind:같은 열거,version:s,effectiveAt:z,termId:u,documentUrl:s와 body:s. 적용 중인 최신본 확인 불가 시 동의 중지 → 03·06 |
| 01 is_registered | 공개 조회 (phone:Phone) | registered:b. 완료 계정만 true, 형식 오류는 입력 → A1 또는 A3 |
| 02 signup_status | 인증 조회 () | registered:b만 반환한다. 관리자 전용은 권한 → 신규 SMS·복구 분기는 아래 절차 적용 |
| 03 complete_signup | 인증 즉시 (Profile,termIds:u[]) | N. 최근 SMS amr·확정 번호·가입 동의 두 종류·나이 확인. TERMS_CHANGED, REAUTH_REQUIRED, 번호 선점은 상태 → 성공 09, 유실 02, N 생성 전 거절은 결과 미기록 |
| 04 update_profile | 회원 즉시 (Profile) | N. 세 필드 모두 교체, 나이 위반은 입력. 활성 연결에만 즉시 반영 → X2 |
| X2 get_profile | 회원 조회 () | Profile,phone:Phone,loginMethod:phone,pushEnabled:b,items:Pref[]. Kind 표 순서로 종류별 한 번씩, 누락 설정 true → 04·31·A3 |
| 34 request_withdrawal | 회원 접수 () | 최근 비밀번호 재인증이 없으면 REAUTH_REQUIRED. 성공은 접수 Q까지만 → E5 |

W는 공개 약관 사이트 기준 GET `/terms/{kind}/current.json`으로 시작한다. 웹 서버는 해당 종류 중 effective_at ≤ 서버 현재 시각인 최신 한 건을 application/json `{kind:s,version:s,effective_at:z,term_id:u,document_url:s}`로 준다. document_url은 같은 사이트의 GET `/terms/{kind}/{term_id}.html`에 해당하는 불변 HTTPS 주소다. text/html 원문의 head에 kind·version·effective_at·term_id를 각각 같은 이름의 meta name과 content로 싣는다. 요청 종류·주소·네 값의 일치를 확인하고 effectiveAt·termId·documentUrl로 변환해 원문 HTML을 body로 준다. 누락·불일치·전송 실패면 동의를 막고 현행본부터 다시 읽는다. 03에는 표시한 [service, privacy]의 termId 두 개, 06에는 center_share의 termId만 보낸다. 서버는 t 기준으로 현행 여부를 재판정한다. W의 현행 후보는 버전 목록(manifest)에서 DB 등록을 확인해 확정(`confirmed: true`)했고 철회되지 않은 항목뿐이며, 선택 함수가 요청마다 effective_at ≤ 현재 시각인 최신 건을 고른다. 미래 시행 버전을 미리 게시해 두면 그 시각에 자동으로 현행이 된다. 해당 종류에 현행이 없으면 404 또는 503이고 앱은 동의를 막는다. 게시한 원문 HTML과 manifest 항목은 지우지 않는다. 확정 항목은 바꾸지 않고, 미확정 항목은 철회(`withdrawn_at`)와 확정만 허용한다. W와 DB 서버의 시계 차이로 시행 직후 생기는 짧은 불일치는 앱의 재조회로 해소한다. TERMS_CHANGED에 따른 재조회에는 횟수·간격 제한을 두고(값은 O1 설계 때 정함), 제한에 걸리면 동의를 중단하고 다시 시도하도록 안내한다([호스팅 결정](terms-site-hosting.md) 4.2·4.3).

### Auth 어댑터

A5의 원문 GET 외에는 SDK 메서드다. [공식 Auth 클라이언트 소스](https://github.com/supabase/supabase-js/blob/v2.120.0/packages/core/auth-js/src/GoTrueClient.ts)의 계정 생성 옵션과 번호 변경 OTP 구분을 사용한다. 앱 호출은 순서대로 sendOtp, verifyPhone, login, setPassword, restoreSession, changePhone이다. `Login`은 어댑터 내부의 `U,S,accessToken:s,refreshToken:s,expiresAt:i`(Unix 초)다. SDK의 user·session과 검증된 JWT에서 꺼내고 화면에는 인증 상태만 넘긴다. 신규 기기의 일반 로그인은 Login·02·09·X2에서 N을 받지 않는다. 앱은 U·S로 인증을 구분하며 N 귀속은 서버가 검사한다. 자격 증명은 보안 저장소에 분리한다. 새 비밀번호는 8자 이상 영문 대·소문자·숫자·특수문자를 모두 포함하고 확인 입력과 같아야 한다.

| ID와 메서드 | 주체·SDK 요청 | 어댑터 성공과 실패 분기 |
|---|---|---|
| A1 [signInWithOtp](https://supabase.com/docs/reference/javascript/auth-signinwithotp) | 공개 (phone:Phone,options:{shouldCreateUser:b}) | OK → A2. 가입 true, 찾기 false. 같은 번호 재전송 간격 60초, 발송 제한이면 대기 |
| A2 [verifyOtp](https://supabase.com/docs/reference/javascript/auth-verifyotp) | 문자 수신자 (phone:Phone,token:s,type:sms/phone_change), 변경은 현 세션 필요 | Login → 02 또는 변경 확인. 6자리 문자열, 오입력·만료는 입력 오류로 안내하고 재전송은 A1·A6. 구별 불가 시 설정된 유효시간과 앱 타이머 사용 |
| A3 signInWithPassword | 공개 또는 본인 재인증 (phone:Phone,password:s) | Login → 02 또는 세션 교체. 실패 확정 시 번호·비밀번호 구별 없이 재입력 |
| A4 updateUser | SMS 확인 세션 (password:s) | OK → 03 또는 09. same_password는 미완료 재가입에서만 성공 처리, 찾기에서는 새 값 요구 |
| A5 getSession·refreshSession·전용 GET /auth/v1/user | 저장된 로그인 복구 (), 필요할 때만 같은 세션 갱신 | login:Login? → 전환 중이면 교체 복구, 그 외 목적·단계별 02. 미결 절차가 없고 login이 null이면 로그인, SESSION_INVALID는 아래 일반 세션 소멸 분기로 처리한다. 저장값만으로 권한 부여 금지 |
| A6 updateUser | 재인증 회원 (phone:Phone) | 변경 문자 요청 OK → A2 phone_change. 미완료 계정 포함 번호 점유 시 변경 중지, 미완료 점유는 정리 후 재시도 안내 |

- 가입은 W 두 원문·프로필·암호를 임시 확인하고 01이 false일 때만 A1 → A2 sms → 02다. 01 true면 발송 없이 로그인으로 보낸다. A2 전에 가입 목적을 보안 저장하고 성공한 Login과 함께 U·S별로 목적과 03 미시도 단계를 보존한다. 03 전송 직전에 전송 중으로 기록하고 결과 확정까지 유지한다. 03 미시도 중 02 true면 비밀번호 변경 없이 기가입 안내 후 이번 S만 종료하고 로그인 화면으로, false일 때만 A4 → 03이다. 이메일·변경 중 이메일·타 로그인 수단·MFA·관리 표시·매핑이 있으면 신규 가입을 막는다. 경쟁 시 기존 본인 N을 반환하며 프로필을 덮지 않는다. 중단 뒤 미완료 비밀번호 로그인은 이번 S만 종료하고 약관부터 다시 받는다.
- 찾기는 01 false 또는 A1 중 미가입이 확정되면 “가입된 계정이 없어요” 안내 후 가입으로 이동한다. 새 S가 없으므로 종료하지 않는다. A2 뒤 02 false면 이번 S 종료 후 같은 안내를 한다. true만 A4로 진행하고 성공 시 이 폰 로그인은 유지한다. 관리자 전용 거절은 이번 임시 S만 종료하고 가입·재설정을 모두 막는다. 장애는 미가입으로 바꾸지 않는다. Auth에서 소멸한 다른 세션은 업무 접근도 막는다.
- 찾기 목적은 A2 전에 보안 저장하고, A2 성공 시 Login의 U·S에 묶어 A4 미시도를 기록한다. 전송 **전** 결과 불명으로 바꾸고 성공 응답을 확인해 성공을 기록한 뒤에만 일반 로그인으로 전환한다. 같은 암호 등 명시적 거절은 재입력 단계로 돌린다. 암호·문자 코드는 저장하지 않는다.
- 찾기 중 재시작·응답 유실은 종료·교체 복구 후 A5와 서버에서 같은 U·S의 유효성을 확인하고 02를 다시 읽는다. false·관리자 거절은 위와 같다. true이고 미시도·재입력이면 새 암호 입력 화면(A4)으로, 성공 확인이면 09로 간다. 결과 불명은 유효한 S와 02 true로도 변경 성공을 알 수 없다. A4 자동 반복·09 진입·32 등록을 막고 이번 회원 S만 E1 → 33(유실 시 E2) → E3 → E4 true까지 확인한 뒤 01부터 찾기와 문자 인증을 다시 한다. 세션 귀속·종료 확인이 불가능하면 보류하고 운영 확인한다.
- 일반 로그인은 A3 → 02 true → 09다. 일반 로그인 세션의 재시작은 A5 → 02 true → 09다. 재시작은 전환·종료 복구를 우선하고 A5로 복구한 본인 U·S의 목적과 단계에 따라 02를 확인한다. 가입 A2 직후 02 전이나 A4 뒤라도 03 미시도이고 02 true면 다른 폰에서 가입한 경우를 포함해 기가입 안내 후 이번 S만 종료(E4 확인)하고 로그인 화면으로 보낸다. 가입 복구에서 03 전송 후 응답 유실로 완료를 확인하는 경우에만 02 true로 09에 들어가며 03을 반복하지 않는다. 두 경우 모두 02 false면 임시 입력을 폐기하고 이번 S의 E4 부재 확인 후 약관·입력·SMS부터 다시 시작한다. 목적·전송 여부·인증이 불명확하거나 장애가 있으면 추정하지 않고 복구 전까지 보류한다. 심사는 사전 가입 계정으로 로그인한다.

**일반 세션 소멸**은 종료·교체·탈퇴·가입·찾기·32 결과 확인 등 미결이 없는 일반 로그인에만 적용한다. 다음 보호 요청이나 재시작의 02에서 SESSION_INVALID를 받으면 업무·자동등록·표시를 막고 A5에서 다음과 같이 확인한다.

1. 원 요청에 사용한 U·S와 비어 있지 않은 원 JWT를 메모리에서 함께 고정한다. 프로젝트 Auth에 전용 HTTPS `GET /auth/v1/user`를 한 번 보낸다. `apikey`는 publishable key, `Authorization: Bearer <원 JWT>`, `X-Supabase-Api-Version: 2024-01-01`을 사용한다. 공용 SDK·인증 저장소·이벤트·토큰 교체·자동 갱신·재시도와 분리된 HTTP 요청이다. 현재 토큰으로 대체하거나 JWT를 로그에 남기지 않는다.
2. 이 요청의 Auth 4xx 원문 JSON에서만 [session_not_found와 user_not_found](https://supabase.com/docs/guides/auth/debugging/error-codes)를 확인한다. 응답 API 버전이 2024-01-01 이상이면 `code`, 구형 형식이면 `error_code`가 정확히 session_not_found이면 원 S, user_not_found이면 원 U의 원격 소멸로 판정한다. HTTP 상태나 오류 문구만으로 판정하지 않는다.
3. 응답 적용은 로그인·세션 교체·갱신과 같은 직렬 처리 구간에서 한다. 현재 U·S가 원 요청과 다르거나 미결이 생겼으면 응답을 버린다. 일치하고 소멸이 확정되면 이 구간 안에서 이 기기에서만 그 S의 자동 갱신을 중지하고 로컬 인증·V 연결·캐시·표시된 알림과 로컬 알림 예약을 정리한 뒤 로그인 화면으로 이동한다. A5 → 02를 반복하거나 E1·33·E2~E4를 시작하지 않는다.

supabase-js v2.120.0의 [fetch.ts](https://github.com/supabase/supabase-js/blob/v2.120.0/packages/core/auth-js/src/lib/fetch.ts#L128-L133)는 session_not_found를 [code가 없는 AuthSessionMissingError](https://github.com/supabase/supabase-js/blob/v2.120.0/packages/core/auth-js/src/lib/errors.ts#L125-L129)로 바꾼다. 공용 [getUser(jwt)](https://github.com/supabase/supabase-js/blob/v2.120.0/packages/core/auth-js/src/GoTrueClient.ts#L3128-L3162)는 반환 전에 [저장소 삭제와 SIGNED_OUT 통지](https://github.com/supabase/supabase-js/blob/v2.120.0/packages/core/auth-js/src/GoTrueClient.ts#L5126-L5133)를 할 수 있어 이 확인에 쓰지 않는다.

SESSION_INVALID 단독은 차단도 포함한다. 로컬 세션 부재나 AuthSessionMissingError는 원격 소멸의 증거가 아니다. 원 JWT가 없거나 공백이면 GET을 생략한다. 미결 없이 로컬 로그인도 없으면 로그인 화면으로, 로그인은 있으나 원 JWT를 확인할 수 없으면 접근 보류로 처리한다. 단순 JWT 만료는 2절대로 처리하고, 통신 장애·응답 불명·세션 존재와 업무 거절의 불일치는 자료를 유지한 채 접근을 보류한다. 일시 장애 해소 뒤 다시 확인하고 판정 불가 시 운영 확인한다. 미결 절차는 각 복구 규칙을 우선하며 소멸 응답을 종료·전환·탈퇴 성공으로 간주하지 않는다.
- 번호 변경은 현재 번호 A3 → 교체 확인 → 새 번호 01 false → A6 → A2 phone_change → 교체 확인 → X2다. Auth 확정 변경 트리거만 회원 번호를 갱신한다. A2 phone_change가 HTTP 500 `unexpected_failure`면 번호 동기화 트리거의 계정 잠금 대기가 2초를 넘는 등으로 번호 변경이 롤백된 것이므로 번호가 바뀌지 않은 것으로 보고 재시도를 안내한다([05 번호 동기화](05-database-functions.md#account)). 앱에서의 암호 재확인은 Auth 자체의 강제 여부와 별개다.

### 종료와 교체

[SDK local 종료](https://supabase.com/docs/reference/javascript/auth-signout)는 로컬 자료를 먼저 지울 수 있다. 앱은 종료 전용 Edge를 통해 아래 순서를 지킨다. [세션 ID](https://supabase.com/docs/guides/auth/sessions)는 서버가 검증한다.

E1~E3와 33은 자동 선택되는 현재 로그인 대신 보안 저장소에 따로 보존한 종료 대상(교체 시 직전 S)의 accessToken을 Authorization Bearer로 명시한다. 만료 시 그 인증 자료로만 갱신하고 검증한 U·S가 모두 같을 때만 쓴다. 새 로그인 토큰이나 본문 U·S로 대체하지 않는다.

E3 성공 응답이 유실되고 JWT가 만료·소멸해도 E4를 먼저 호출한다. 앱 호출 중 E4에만 [함수별 게이트웨이 설정](https://supabase.com/docs/guides/functions/function-configuration) `verify_jwt=false`를 적용한다. 사용자 JWT 없이 apikey와 receipt만 전송하며 자동 첨부된 JWT도 권한 근거로 쓰지 않는다. Edge가 E1 발급 서버의 서명·부재 확인 전용 용도·서명된 U와 S의 귀속을 검증한다. 주 DB에서 그 S 한 행만 조회해 없으면 true, 같은 U로 남으면 false다. 위조·다른 용도·소유 불일치는 거절하고 조회 실패는 미완료다. 다른 세션 조회·종료·업무 권한은 없다.

| ID와 경로 | 인증·입력 | 반환과 다음 |
|---|---|---|
| E1 session-receipt | 종료할 유효 JWT () | receipt:s. U·S 귀속 서명 확인증을 보안 저장 → 회원 33, 가입 전·관리자 임시 인증 E3 |
| 33 remove_device | 회원 즉시 (V?) | OK. 32 결과부터 확정하고 실제 미등록만 null. 해당 N·S의 기기 전부와 발송 삭제, 인계된 V 보존, S 차단 표식 동시 커밋 → E3. 유실 → E2 |
| E2 session-removal | 종료 대상 JWT (R,V?) 원본 | removed:b. 같은 U·S·R·V 해시 성공만 true → E3. 미반영·유효 시 같은 33, 다른 S의 R은 REQUEST_CONFLICT로 새 R |
| E3 session-end | 종료 대상 JWT (), 회원은 삭제 성공 검사 | OK는 Auth local 요청 성공. Edge가 해당 JWT로만 POST `/auth/v1/logout?scope=local`. 결과·장애 모두 E4 |
| E4 session-absence | 확인증 전용 (receipt:s), JWT 만료 때도 서명·용도 확인 | absent:b. 주 DB에서 해당 S 부재 확인만 가능. 남아 있으면 같은 S로 회원 삭제 확인 후 E3 재시도, 임시 인증은 E3만 재시도, 소유 불일치·검증 불가는 중단 |
| E5 withdraw | verify_jwt=true, 34 원 JWT와 본인 세션 검증 (Q) | state:PENDING/DONE. 대기 시 같은 Q 확인, 타인·종류 오류·부재는 권한, 재인증 부족은 REAUTH_REQUIRED → A3 |

오프라인에서는 시작하지 않는다. 종료 의사를 저장한 때부터 재시작 후에도 대상 S의 일반 업무·푸시 표시·자동등록을 중지한다. 32 미확정이면 6절의 원 요청 확인을 먼저 끝내고 종료 전용 절차만 진행한다. U·S·V·R·인증·확인증과 진행 단계를 분리 보존한다. 33 실패면 Auth 종료를 미룬다. 커밋 직후부터 옛 JWT와 갱신 JWT 모두 업무·등록·푸시를 막고 종료 확인만 허용한다. E4 true 뒤 해당 로컬 자료를 지운다. S가 남고 인증 복구도 안 되면 미완료로 운영 확인한다. 다른 폰을 종료하지 않는다.

번호 변경·탈퇴 재인증 A3와 A2 phone_change를 호출하기 **전마다** 이미 보낸 32가 있으면 결과를 확정하고 직전 인증과 U·S·V(미등록은 null), 목적·단계·전환 중 상태를 분리해 보안 저장한다. 응답 유실·재시작 시 A5에 직전 S가 남아 있어도 새 S 발급 여부는 미정이다. 저장된 인증과 Auth의 실제 U·S, 인증 결과와 번호 변경 시 확정 번호까지 대조한다. 확인 전에는 임의 종료·최종 로그아웃·32 등록·다음 인증·34를 금지한다. 확인할 수 없으면 차단을 유지하고 운영 복구로 넘긴다.

같은 U에서 동일 S 유지가 확인되면 종료를 생략하고 실패 확정이면 직전 유효 S만 유지한다. S1 → S2 → S3이면 S1과 S2를 각각 새 R로 순서대로 종료한다. 교체 때마다 직전 S의 E4 부재 확인까지 다음 인증·34·등록·최종 로그아웃을 막는다. 중단·취소 뒤에도 전환 및 진행 중 종료를 먼저 복구하고 이미 종료한 세션을 되살리지 않는다. 최종 유효 S만 32를 호출한다.

탈퇴는 안내·확인 → A3 → 교체 확인 → 별도 R로 34 → E5다. 성공·거절 모두 일반 결과를 기록하지 않고 X7·X8을 쓰지 않는다. 접수 커밋 뒤 앱 중단 시 S1이 8절의 서버 전용 withdraw-recovery로 S4에 Q만 전달한다. 접수·실행 불명은 본인 세션과 계정 상태를 대조하고 Q가 확인되면 E5를 재확인한다. Q 부재나 SESSION_INVALID만으로 성공을 표시하지 않는다. 불명확하면 운영 확인한다. 접수 전 중단·롤백·거절 때도 직전 종료는 유지하고 재로그인으로 또 바뀌면 같은 절차를 반복한다. 성공 시 모든 폰 접근이 차단된다. 서버의 기존 U 삭제 재시도와 구별한다.

E5 DONE은 서비스 탈퇴 완료다. S5가 원 U 삭제에 성공하거나 이미 없음을 확인하면 별도 유예 없이 같은 번호로 새 U·N 가입이 가능하다. 대기 중 원 U는 SMS 확인 후에도 02·03을 차단한다. 공개 01은 회원 존재 여부만 반환하며 탈퇴 이력을 노출하지 않는다. 지연 시 일반 재시도·운영 문의를 안내하고 미결은 기존 복구 규칙을 따른다.

<a id="center"></a>

## 4. 센터 선택과 신청

`Center`는 `C,name:s,address:s,phone:s,openingHours:s,description:s`다. `Card`는 `J,C,name:s,status:pending/rejected`, `Slot`은 `B,L,title:s,startsAt:z,endsAt:z,status:confirmed/waiting`이다.

| ID와 RPC | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| 05 search_centers | 회원 조회 (query:s?) | `{Center,status:none/pending/rejected/active}[]`. 센터명 부분 일치, 초기 생략 시 전체(대규모 전환은 1절), name·C순. 상세도 이 값 사용 → W·06 |
| 06 request_join | 회원 접수 (C,termId:u) | J. 현행 center_share 아니면 TERMS_CHANGED, active·pending 중복은 상태. 새 신청 성공 때만 이전 거절 카드 종료 → 09 |
| 07 cancel_join | 회원 접수 (C,J) | OK. 본인 pending만, 승인 선착은 상태 → 09 |
| 08 delete_rejected_join | 회원 접수 (C,J) | OK. 표시 중인 본인 rejected만, 숨긴 건은 상태 → 09 |
| 09 list_my_centers | 회원 조회 () | `active:{Center,hasUnread:b}[],requests:Card[],globalUnread:b,today:d`. today는 이 조회의 D이며 active가 없어도 반환한다. MY-02 진입·복귀 시 갱신 → 16. active 표시 순, 카드는 신청 최신순·J. 첫 active 기본, 없으면 센터 없음 → 05·17·28 |
| 10 reorder_centers | 회원 즉시 (centerIds:u[]) | OK. 현재 active 전체 순열, 누락·추가 승인 시 상태 → 09 |
| 11 preview_disconnect | 등록 조회 (C) | `cancel:Slot[],endWait:Slot[],keep:Slot[],cancelCount:i,waitCount:i,keepCount:i,refundUses:i`. 시작·L순, 각 배열 길이와 횟수제 복구 합 → 확인 후 12 |
| 12 disconnect_center | 등록 접수 (C) | OK. 실행 시 active와 마감 재검사, 종료 경합은 상태 또는 권한 → 캐시 제거·09·28 |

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
| Detail | `ClassCard,asOf:z,bookingClosed:b,cancelClosed:b,selectedPassId:u?,usedPassName:s?,waitingPass:{kind:count/unlimited,remainingUses:i?,cancelLimit:i?,cancelsLeft:i?,afterBooking:i?}?,cancelBlock:s?,canRebook:b`. asOf는 서버 조회 판정 시각이다. 두 마감 값은 각각 asOf ≥ 해당 마감이다. selectedPassId는 선택 기본값 또는 사용 권 ID, 없으면 null. 지난 회수권은 ID 없이 이름만. cancelBlock은 본인 확정 시 cancelClosed이면 CANCEL_CLOSED, 그 외 취소 잔여 0이면 CANCEL_LIMIT_EXCEEDED, 나머지는 null이다. 지난 회수권은 한도를 노출하지 않는다. canRebook은 취소 후 예약 마감 전인지 나타낸다. asOf는 t, 본인 예약의 실제 P는 DB 17, waitingPass의 원값은 그 P의 DB 14에서 가져온다. |
| Hold | `H,startsOn:d,requestedEnd:d,effectiveEnd:d,status:scheduled/ongoing/ended/ended_early/cancelled`. 취소·조기 종료 여부 우선, 나머지는 적용 기간 기준. ended_early도 effectiveEnd 당일까지 제한 |
| PassBase | `P,name:s,kind:count/unlimited,startsOn:d,endsOn:d,totalUses:i?,remainingUses:i?,cancelLimit:i?,cancelsLeft:i?,holdDaysLimit:i,holdDaysLeft:i,holdCountLimit:i,holdsLeft:i,classTypeIds:u[],holds:Hold[]`. 홀딩 시작·H순. 무제한권 전체·잔여 null, 취소 무제한 한도·잔여 null |
| Entry | `kind:debit/refund/adjust,createdAt:z,delta:i,lesson:{title:s,startsAt:z,endsAt:z}?`. 조정은 수업 없이 ‘센터 조정’, 미노출은 수업 null. 관리자 설명·타인 정보 제외 |
| Pass | `PassBase,status:expired/on_hold/upcoming/exhausted/active,history:Entry[]`. 상태는 열거 순 첫 일치 |
| Schedule | `Slot,attendance:present/absent?,period:upcoming/past`. 서버가 16의 t < startsAt이면 upcoming, 시작 정각부터 past로 판정 |

| ID와 RPC | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| 13 list_classes | 등록 조회 (C,day:d) | ClassCard[]. 해당 일 노출 회차 startsAt·L순 → 14 |
| 14 get_class_options | 등록 조회 (L) | Detail. 만석·지난 회차 포함, 미노출은 권한 → 신규 22·24, 본인 확정 23, 유효 대기 25 |
| 15 get_calendar | 등록 조회 (C,Range) | `{day:d,marks:s[]}[]`. 날짜순, 표시 있는 날만 present·absent·confirmed·waiting 순으로 각 한 번, 네 가지면 waiting 제외 → 13·16 |
| 16 list_my_bookings | 등록 조회 (C,Range) | Schedule[]. 본인 확정·유효 대기만 시작·L순, 취소 제외. MY-02는 새 기기 직행을 포함해 진입·복귀마다 먼저 09를 갱신한다. 선택한 active C와 응답의 today를 써서 `fromDate=today,untilDate=9999-12-31`로 요청하고 서버의 period가 upcoming인 항목만 표시한다. 폰 날짜·시각이나 이전 D로 대체하지 않는다. today가 상한이면 조회 없이 예정 없음으로 표시한다. 월말·첫 빈 구간에서 끊지 않는다 → 14 |
| 17 list_passes | 등록 조회 (C) | `{passes:Pass[],manageableHolds:{P,H,startsOn:d,requestedEnd:d,effectiveEnd:d,status:scheduled/ongoing}[]}`. 표시 카드만 사용 중 우선 후 endsOn·P순 → 18·19. 관리용 홀딩은 startsOn·H순 → 20·21 |
| 18 get_pass_history | 등록 조회 (P) | Entry[]. 17의 passes 각 항목의 history와 같이 entry_no 역순. 회수·타인 권한 거절 → 17 |
| 19 create_hold | 등록 접수 (P,startsOn:d,requestedEnd:d) | H. 미취소 effectiveEnd ≥ D이면 HOLD_CONFLICT, 기간 위반·연장 후 종료일 상한 초과는 INVALID_INPUT, HOLD_LIMIT_EXCEEDED → 17, HOLD_CONFLICT → 17·신청 기간 16 후 필요시 L별 14 |
| 20 cancel_hold | 등록 접수 (H) | H. 시작 전만, 이후 상태, 단축 충돌 HOLD_CONFLICT → 17·단축 제외 기간을 알면 16 후 필요시 L별 14 |
| 21 end_hold | 등록 접수 (H) | H. 진행 중 1회만, 당일도 재종료는 상태, 단축 충돌 HOLD_CONFLICT → 17·단축 제외 기간을 알면 16 후 필요시 L별 14 |
| 22 book_class | 등록 접수 (L,P) | B. 신규 확정·차감, CLASS_FULL → 14·16·17 |
| 23 cancel_booking | 등록 접수 (B) | B. 본인 confirmed만, 상태·CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED → 해당 수업일 13·16, 14·17, 복구 성공 시 확인된 미회수 P로 18 |
| 24 join_waitlist | 등록 접수 (L,P) | B. 만석 미만은 상태, 대기 불가 WAITLIST_CLOSED → 14·16 |
| 25 cancel_wait | 등록 접수 (B) | B. 14에서 확인한 본인 유효 waiting만, 17 노출·잔여·취소 한도 무관, 승격 선착은 상태 → 14·16 |

**카드 판정**은 [02 4.4절](../foundation/02-requirements.md)의 첫 일치다. action은 순서대로 cancelled(폐강), 시작한 본인 확정의 present/absent/unchecked, finished(끝난 미예약), confirmed, waiting, not_open, booking_closed, conflict, waitlist_closed(만석이며 대기 불가), need_pass, join_waitlist, book이다. 카드 상세는 항상 열 수 있다. 충돌 제목은 시작·L순이다. 마감 waiting은 인원·순위·충돌에서 제외한다. 순위는 앞선 유효 대기 수+1이다. 타인의 원순번·B·M은 내려주지 않는다.

예약·대기 중에는 choices를 비우고 상세에서 사용 권을 보여준다. 그 외에는 미만료 표시 권을 시작 전까지 포함해 endsOn·P순으로 주고 첫 적격을 선택한다. PASS_ON_HOLD이면 blockedHold에 수업일을 포함하는 미취소 홀딩의 실제 양끝 날짜를 담고 나머지는 null이다. 불가한 권은 선택을 막고 기간·홀딩 구간·잔여 중 해당 부분을 빨간색으로 표시하며 사유를 함께 적는다. PASS_TYPE_MISMATCH는 Choice의 reasons로 판정하고 “이 수업에 쓸 수 없는 수강권이에요” 문구 자체를 빨간색으로 표시한다. 22의 앱 성공에는 B 외에 최신 조회로 확인한 `status:confirmed,remainingUses:i?,cancelsLeft:i?` 세 키를 함께 보충할 수 있다. 세 키는 선택 키이며 재조회 실패·상태 변경 때 B만 유지한다.

- 14는 본인 확정·유효 대기에 choices=[]와 usedPassName을 준다. 미회수권은 selectedPassId에 실제 P를 준다. 본인 확정에서 17의 passes에 표시되는 권은 같은 C·P로 종류·잔여·취소 한도와 잔여를 보충해 취소 마감과 함께 표시한다. 무제한 취소는 ‘제한 없음’이다. 17에서 숨겨져도 14의 본인 일정과 허용된 사용권 이름은 읽을 수 있다. 지난 확정도 동일하며 지난 회수권의 권 정보는 이름만 허용한다(selectedPassId=null, 17·18 보충 금지). 없는 수치를 추정하지 않는다.
- waitingPass는 본인 유효 대기의 미회수 사용 권에만 같은 조회 시점의 값을 담고 그 외에는 null이다. 17에서 숨겨져도 14만으로 사용 권 이름·현재 잔여·승격 후 예상 잔여·취소 잔여와 취소 마감을 표시한다. 횟수제는 remainingUses가 양수면 afterBooking은 1을 뺀 값(0 포함), 잔여 0이면 현재 0회와 예상 ‘해당 없음’(null)을 표시한다. 무제한권은 둘 다 null로 ‘무제한’이다. 취소 한도와 잔여가 모두 null이면 ‘제한 없음’, 숫자 0은 ‘0회’다. 예상값은 승격을 보장하지 않으며 취소 잔여는 25에 쓰지 않는다.
- 제출 직전 14를 갱신하고 B·상태·선택 P 변경 시 다시 확인받는다. 25는 같은 본인 B가 여전히 유효 대기이면 17과 결합 없이 제출한다. 승격되면 14·16을 갱신하고 자동으로 23을 호출하지 않는다. 신규 22·24는 Choice의 afterBooking·cancelsLeft를 보여주며 대기는 즉시 차감하지 않는다. 23의 복구·한도 안내는 표시 권과 대조한다. 신규 선택이나 취소 가능한 확정에서 필요한 권 누락, 공통 값 또는 cancelBlock과 취소 잔여 불일치 시 제출을 멈추고 14·17을 다시 읽는다. 지난 확정의 읽기와 마감 사유 표시는 이 대조를 기다리지 않는다.
- 신규 22·24에서 선택 권의 cancelsLeft=0 또는 cancelClosed=true면 “이 예약은 앱에서 취소할 수 없어요”를 표시한다. 이 경고가 25를 막지는 않는다. 확정은 cancelBlock으로 23을 비활성화하고 이유를 표시한다. bookingClosed이면 canRebook=false다. 폰 시각으로 마감을 계산하지 않으며 최종 판정은 접수 t로 다시 한다.

**예약 검사**는 22·24·50과 자동 승격에 공통이다. active·소유·센터·노출·미폐강을 확인하고 같은 M·L 중복은 상태, 같은 M의 확정·유효 대기와 `기존 시작 < 새 종료 && 새 시작 < 기존 종료`이면 TIME_CONFLICT다. 변경하는 자기 대기는 제외한다. 타 센터·끝점 접촉은 허용한다. 회수·종류·수업일 기간·홀딩·잔여를 검사해 권 오류를 준다. 회원 신규는 opensAt 전 NOT_OPEN, bookingClosesAt 이상 BOOKING_CLOSED다. 확정 수 ≥ 정원이면 만석이다. 대기는 만석이고 취소 마감 전이며 대기 정원이 남아야 한다.

24는 차감·알림 없이 순번을 부여한다. 25는 복구·알림이 없다. 23은 취소 마감 미만이며 취소 잔여가 null 또는 양수여야 한다. 확인창에서 횟수제 1회 복구, 유한 취소 한도 1회 소비, 예약 마감 뒤 재예약 불가를 안내한다. 대기 시 자동 확정과 차감을 안내한다. 취소 후 재신청은 새 B다. 다른 취소 원인은 한도를 쓰지 않는다.

**승격**은 빈자리 발생 거래 안에서만 한다. 일괄 정리는 대상 대기 전체 종료 → 확정 취소·원권 복구 → 시작·L순 승격이다. 별개 요청은 접수순이다. 취소 마감 전이면 예약 마감 뒤에도 가능하다. 폐강·만석이면 멈춘다. 대기 순서대로 자격을 다시 검사해 탈락자는 expired와 wait_ended, 적격자는 같은 B의 confirmed와 차감·promoted를 남긴다. 검사 장애는 거래 전체를 되돌린다.

**권과 홀딩**은 [05 7절](05-database-functions.md#pass)을 따른다. 횟수제만 확정 시 1회 차감한다. 잔여 0이고 미래 확정이 없을 때 0이 된 날과 마지막 유효 확정 시작일 중 늦은 날부터 소진이다. 복구하면 재계산한다. 만료는 종료 다음 날부터, 소진은 소진일부터 30일 경과 시 17의 passes에서 카드를 숨긴다. 기존 확정·대기 상태는 그대로다.

17의 manageableHolds는 카드 노출과 독립적으로 해당 C의 등록 회원 본인 미회수 P에 남은 예정·진행 홀딩만 반환한다. 취소·종료·조기 종료는 제외한다. 새 기기도 수강권 탭의 홀딩 관리에서 이 목록으로 예정이면 20(H), 진행 중이면 21(H)에 진입한다. 카드와 중복된 H는 한 번만 표시한다. 숨긴 카드의 이름·잔여·이력은 보충하지 않고 관리 목록으로 카드나 예약 선택지를 복원하지 않는다. DB 14·16과 조회 D로 판정한다.

19~21 모두 회수 시 PASS_REVOKED다. 19는 max(D,권 시작) ≤ 시작 ≤ 신청 종료 ≤ 연장 전 종료다. 양끝 포함 일수 h를 구해 실행 시 변경 전 `h ≤ 9999-12-31 − 현재 권 종료일`(일수 차)을 검사한다. 초과하면 INVALID_INPUT으로 거절하고 홀딩·권 종료일·잔여 일수와 횟수·이력을 모두 그대로 둔다. 모든 검사에 성공해야 h일과 1회를 사용하고 h일 연장한다. 미취소 홀딩 중 effectiveEnd ≥ D인 건이 하나라도 있거나 해당 구간에 그 권의 확정·유효 대기(오늘 이미 시작한 건 포함)가 있으면 거절한다. 당일 조기 종료도 19는 HOLD_CONFLICT다. 이미 취소·조기 종료한 건의 20·21·49 재처리는 STATE_CHANGED다. 20은 h일·1회, 21은 신청 종료−D일만 복구해 현재 종료일에서 그만큼 뺀다. 조기 종료일도 제한하고 내일부터 이용한다. 새 종료일 밖 예약·대기가 남으면 전부 거절한다.

회원의 HOLD_CONFLICT는 17로 기존 홀딩을 확인한다. 19는 신청 시작부터 신청 종료 다음 날 미만, 20·21은 현재 권 종료일과 복구 일수를 확인할 수 있을 때 새 권 종료일 다음 날부터 기존 종료일 다음 날 미만을 16으로 조회한다. 마지막 포함일이 9999-12-31이면 다음 날을 계산하지 않고 1절 상한에서 자른다. 빈 범위는 조회하지 않는다. 필요한 경우에만 16에서 얻은 L별로 14의 본인 B·selectedPassId를 대조해 같은 P의 충돌 일정에 먼저 취소를 안내한다. 오늘 이미 시작한 수업이면 내일부터 신청하도록 안내한다. 자동 취소하지 않는다. 아래 숨긴 권 안내 외에 기간·L·사용 P를 확인할 수 없으면 해당 조회나 일정 지목 없이 코드만 안내한다.

숨긴 P의 20·21에서 HOLD_CONFLICT가 발생하고 단축 범위를 모르면 “줄어드는 기간의 예약이나 대기를 먼저 취소해 주세요”라고 안내한다. MY-02 전체 예정 목록(16)에서 회원이 고른 수업의 14로 본인 B·selectedPassId와 관리 목록의 P를 대조한다. 같은 권의 유효 대기는 회원이 선택해 25로 취소할 수 있다. 단축 범위가 확인되지 않으면 특정 대기를 충돌 원인으로 단정하지 않는다.

<a id="push"></a>

## 6. 공지·알림·기기

`Notice`는 `G,title:s,isPinned:b,publishedAt:z`다. `Pref`는 `kind:Kind,enabled:b`, `Push`는 `F,C,kind:Kind,title:s,body:s,registrationResult:approved/rejected?,classId:u?,classDate:d?,passId:u?,announcementId:u?`다. 아래 종류별 관련 필드만 채우며 나머지는 null이다. E6·E7 전용 `Delivery`는 `Push,pushBefore:z?`다. 앱은 응답을 요청 당시 U·S·V에 묶어 처리한다. `Notification`은 `Push,createdAt:z,readAt:z?`다. 읽기 전 readAt은 null이다.

| Kind 12종 | 원인과 이동 |
|---|---|
| registration, disconnected | 등록 결과는 registrationResult를 담는다. 승인 시 해당 홈, 거절·관리자 해제는 센터 전환 없이 내역만 연다. disconnected 본문은 실제 취소 일정·복구 횟수, 종료 대기와 마감 후 유지 일정·건수를 분리한다. J·동의·후보 정보 없음 |
| booked, promoted, booking_cancelled, wait_ended, class_cancelled, class_reminder | 직접·대리 확정, 자동 승격, 확정 취소, 대기 종료, 폐강, 시작 전. L·당시 classDate로 13 이동. 과거 대리는 지난 기록임을 표시 |
| pass_issued, pass_changed, pass_expiring | 발급·변경·만료 5일 전. P를 참조하고 17로 이동한다. 회수로 숨겨지면 상세를 열지 않는다. 발급값과 변경별 필수 본문은 7절 참조 |
| announcement | 게시 직후 공지 제목과 요약을 title·body에 담고 G로 27 이동 |

| ID와 이름 | 경로·입력 | 반환·검사 → 다음 |
|---|---|---|
| 26 list_announcements | 등록 또는 관리자 열 조회 (C) | Notice[]. 고정 우선, 게시 최신순·G → 27. 회원의 빈 목록은 아래 02 확인 |
| 27 get_announcement | 등록 또는 관리자 열 조회 (C,G) | `Notice,body:s`. 범위 밖·없음은 ACCESS_DENIED. 회원은 아래 02 확인 |
| 28 list_notifications | 회원 조회 (C?) | Notification[]. createdAt 최신순·F → 29·30 |
| 29 mark_read | 회원 즉시 (C?,F) | F. 범위 밖은 권한, 기존 읽음 시각 보존 → 28·09 |
| 30 mark_all_read | 회원 즉시 (C?) | OK. 같은 범위 미읽음만 → 28·09 |
| 31 set_push_preferences | 회원 즉시 (pushEnabled:b?,items:Pref[]?) | OK. 전체 또는 한 종류 이상 필수, items는 Kind 표 순서로 정규화하는 집합, 중복·미지원은 입력 → X2 |
| 32 register_device | 회원 즉시 (token:s,platform:Platform,reset:b) | V. 공백 토큰은 입력. 로그인·시작·복귀·교체 완료 때 확정된 U·S에 V를 묶어 등록, 유실은 원 S의 X8 → E6·33 |
| E6 push-read | 회원 Edge (reference:s,V) | Delivery[] 0~1건. 불일치·만료·삭제·skipped는 빈 배열 → 표시 전 재검사 |
| E7 push-resume | 회원 Edge (V) | Delivery[] 생성 최신순·F. 같은 등록에서 시도된 적격 건만 → 표시 후 32 |

**회원 앱의 공지 조회**에서 26의 `[]`와 27의 ACCESS_DENIED만으로는 RLS가 행을 숨긴 이유를 알 수 없다. 26·27의 열 권한·반환형은 유지한다. 3절의 미결 절차가 있으면 해당 복구를 우선한다. 일반 로그인에서는 위 두 결과에 한해 표시를 보류하고 원 요청과 같은 U·S로 02를 한 번만 호출한다. U·S가 바뀌면 이전 응답은 버린다.

- 02가 SESSION_INVALID이면 3절의 일반 세션 소멸 확인으로 바로 이어간다. A5 전용 GET에서 원격 소멸 확정 후 같은 U·S와 미결 부재를 재확인할 때만 정리한다. 02나 26·27을 재귀 호출하지 않는다.
- 02가 registered=true이면 09의 active에서 C를 확인한다. C가 있으면 26은 정상 빈 목록, 27은 존재 여부를 숨긴 접근 거절로 표시한다. C가 빠졌으면 해제 등으로 접근을 잃은 센터의 캐시를 지우고 09로 선택을 복구한다. 로그인은 유지한다.
- 02가 false이거나 역할 거절이면 회원 화면 진입을 막는다. 09의 세션 무효도 3절을 따른다. 공지 조회나 확인 중 통신 실패·응답 불명은 로컬 자료를 유지하고 표시를 보류한다. 장애 해소 후 다시 조회하며 실패를 빈 목록·해제·소멸로 간주하지 않는다.

28~30의 C는 현재 선택 범위다. active C의 일반 건과 모든 센터의 registration·disconnected를 합치고 C 생략 시 두 예외만 준다. 생성 후 30일 미만 본인만 해당한다. 09는 센터별 일반 미읽음과 전역 예외를 분리한다. 해제 중 일반 건은 숨기고 재승인 시 유효한 이력만 보인다.

- A센터에서 B센터 일반 푸시를 탭하면 먼저 09로 B의 active를 재확인한다. 허용되면 B를 선택하고 29(B,F,R) → B의 목적지 조회 → 28(B)·09 갱신 순으로 처리한다. 접근 상실 시 일반 건의 읽음·상세 진입을 중단하고 09로 선택을 복구한다. 승인도 현재 active일 때만 해당 홈으로 간다.
- 거절·해제는 기존 센터를 유지한다. 28(현재 C 또는 null)로 내역을 열고 해당 전역 건을 29(null,F,R)로 읽어 28·09를 갱신한다. 승인 후 이미 해제된 경우도 전역 내역만 연다.

전체·종류별 기본값은 true다. 끄거나 OS 권한을 거절해도 이력은 생성한다. DB 21 생성 시 전체와 해당 종류가 모두 ON인 회원의 유효 S에 등록된 기기에만 같은 거래에서 DB 24를 만든다. 기기 0대여도 이력은 남고 이후 ON 전환이나 등록으로 발송을 소급 생성하지 않는다. OS 권한은 앱 첫 실행·로그인 직후에는 묻지 않고 센터 가입 신청 직후 이유를 먼저 안내한 뒤 요청하며, 차단 시 설정으로 안내한다(2026-12-17 결정). 첫 등록은 새 V를 발급한다. 같은 토큰·N·S의 정상 갱신(reset=false)은 V를 유지하고 플랫폼과 등록 시각만 갱신한다. 토큰과 N·S 쌍은 각각 고유하다. 토큰·N·S 변경 또는 reset=true이면 같은 N·S의 기존 등록과 제출 토큰의 기존 등록을 모두 찾아 해당 V와 종속 발송만 삭제하고 한 거래에서 새 V 하나를 발급한다. 인계는 33을 대체하지 않는다.

기기에서 32끼리, 또 인증 전환·종료와 직렬화한다. 전송 전에 원 U·S·R·token·platform·reset을 보호하고 V를 저장할 때까지 전환·33을 보류한다. 유실되면 재시작 후에도 원 S로 X8(register_device,R,null,{token,platform,reset})을 조회한다. DONE은 원 요청 결과다. 아직 미결인 원 U·S·R에만 V를 복구하고 PENDING은 기다린다. 이미 끝난 R의 늦은 결과로 현 V나 표시 기록을 덮어쓰지 않는다. 미결 중 토큰 변경 등으로 재교체가 필요하면 수신을 계속 막고 원 요청 확정 뒤 종료·인증 전환이 없을 때 최신 토큰으로 새 R의 reset=true를 한 번 실행한다. 종료 시작 전 UNKNOWN은 동일 S·R·입력으로만 복구한다. 같은 R에서 token·platform·reset 또는 검증한 S가 다르면 REQUEST_CONFLICT다. 종료 중 새 등록·자동 재전송은 막고 원 요청의 결과 확인만 허용한다. V나 미등록 여부가 불명확하면 null로 대체하지 않고 재조회·운영 확인한다.

업체에는 자동 표시·소리·배지 없는 불투명 참조만 보낸다. 미완료 전환·종료를 먼저 복구한 앱은 신호 수신 시 E6(reference,현재 V), 시작·복귀 시 28을 호출한다. 마지막 토큰·U·S·V 및 표시 기록이 유지된 경우에만 등록 갱신 **전** E7을 호출한다. 서버는 S7에서 대상 S의 유효성과 N 귀속을, E6·E7에서 인증된 U·S의 현재 N을 확인한다. 세 경로 모두 이력·발송·등록의 N 일치, F·V·S·등록 시각, 수명·연결·세션과 전체·종류별 ON을 다시 확인한다. E6는 입력 V가 참조·현 등록·발송의 V와 모두 같고 참조 S와 등록 시각도 현재 인증 세션 및 등록과 일치해야 한다. 불일치는 []다. sending도 허용한다. 앱은 계정·등록 교체와 표시를 직렬화하고 표시 직전 요청 당시와 현재의 U·S·V·토큰 및 표시 이력을 대조해 현재 등록이 유지되고 미표시일 때 F별 한 번만 이력과 동일한 제목·본문으로 표시한다. 이전 표시·예약·늦은 응답은 폐기한다. 이력 조회 자체를 푸시로 표시하지 않는다. [백그라운드 실행 제약](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app) 때문에 T18 실기기 확인 전 전달을 보장하지 않는다. 같은 토큰·U·S·V와 표시 기록(정상적인 빈 기록 포함)이 유지된 복귀는 E7 확인·표시 후 32(reset=false)로 갱신한다. 최초 등록·토큰 또는 U·S 변경·V나 표시 기록 유실은 이전 E7 없이 인증 확정 후 32(reset=true)로 등록한다. 토큰 변경 감지·전환 시작·V 유실 또는 같은 토큰·U·S·V에서 표시 기록만 유실된 순간부터 진행 중 응답을 무효화하고 E6·E7과 표시를 막는다. 미결 32가 있으면 원 입력으로 먼저 복구한다. 정상 갱신 결과만으로 유실된 기록을 빈 기록으로 대체하지 않는다. 교체 결과인 새 V와 빈 표시 기록을 저장하고 해당 R의 미결 상태를 해제하는 작업을 원자적으로 마친 뒤 수신을 재개한다. 정상 갱신에서 서버의 기존 등록이 없어 새 V가 발급돼도 새 기록을 함께 저장한다.

S7·E6·E7의 pushBefore는 class_reminder만 DB 21에 복사한 시작 시각이고 나머지는 null이다. class_reminder는 실제 시각이 이 값 미만일 때만 준비 승인·업체 호출·수신 및 복귀 조회·표시를 허용한다. 정각부터 유효 점유의 미승인 준비는 skipped, 이미 승인했으면 호출을 생략하고 점유 만료 후 재검사한다. 정각부터 해당 건을 E6·E7에서 제외하고 앱도 표시 직전 다시 검사한다. 기존 내역은 유지하고 전송한 신호의 회수는 보장하지 않는다.

<a id="admin"></a>

## 7. 센터 관리자 전용

**아래 전부 관리자 JWT와 첫 입력 C가 필수다. 조회 외에는 접수 RPC이고 마지막 R과 X7·X8 규칙(UNKNOWN 재전송 금지)을 적용한다.** 타 센터 참조·권한 회수는 권한 거절이다. 시스템 관리자 계정 발급·로그인 수단은 이 계약 밖이다. 관리자는 26·27도 사용할 수 있다. 첫 C와 부여 당시 A는 O2·O3의 운영 인계 정보로 식별하고 권한은 서버에서 다시 확인한다. J는 X3, M은 35·X4, P·H는 X5, K·L은 40·41의 생성 결과, B는 X5·X6에서 얻는다. 기존 식별자는 해당 센터의 관리 기록을 사용한다. 이 명세에 관리자용 전체 목록 조회는 없다.

- `Settings`는 `openBeforeMin:i,bookBeforeMin:i,cancelBeforeMin:i,remindBeforeMin:i,waitCapacity:i`다. O2·39 모두 remindBeforeMin ≥ 1, 나머지 ≥ 0, openBeforeMin > bookBeforeMin이다. 0분·센터 OFF는 허용하지 않는다. 120분은 개발용 예시이며 회원 푸시 OFF와 독립이다.
- `NewLesson`은 `K,title:s,description:s,instructorName:s,startsAt:z,endsAt:z,capacity:i,isVisible:b,waitCapacity:i?`다. `Clock`은 `opensAt:z,bookingClosesAt:z,cancelClosesAt:z,remindAt:z`다. 정원 양수, 대기 정원 0 이상, 오픈 < 예약 마감 ≤ 시작 < 종료, 취소 마감 ≤ 시작, remindAt ≤ startsAt − 1분이다. 41 작성과 42 수정은 모두 최종 startsAt을 한국 시각으로 환산해 1절의 배타 상한 이상이면 INVALID_INPUT으로 거절한다.
- `Roster`는 `B,M,P,status:confirmed/waiting,waitNo:long?,attendance:present/absent?`다. 대기 이력이 없으면 waitNo는 null이다. `Use`는 `B,L,P,startsAt:z,endsAt:z,status:confirmed/waiting/cancelled/expired,attendance:present/absent?`다.
- `Issue`는 `M,name:s,kind:count/unlimited,startsOn:d,endsOn:d,totalUses:i?,cancelLimit:i?,holdDaysLimit:i,holdCountLimit:i,classTypeIds:u[]`다.

| ID와 RPC | 입력 | 반환·조건 → 다음 |
|---|---|---|
| X3 list_join_requests | 조회 () | `{J,consented:b,Profile,phone:Phone,profileVersion:s}[]`. pending만 신청 시각·J순 → 35·37 |
| 35 list_link_candidates | 조회 (J) | `profileVersion:s,review:s,mode:new/reconnect/restore,candidates:{M,previousSnapshotId:u,nameMatches:b,birthDateMatches:b}[]`. pending만, M순. mode는 아래 검토 경로 → 36 |
| 36 approve_join | (J,mode:new/reconnect/restore,review:s,M?,previousSnapshotId:u?,confirmed:b) | J. 동의·선택·사본·신청 재검사, 변경 시 상태 → X3·35 재검토 또는 성공 후 X4 |
| 37 reject_join | (J) | J. 동의 일치 pending만, 취소 선착 시 상태. 즉시 프로필 차단 → X3 |
| X4 get_approved_link | 조회 (J) | M. approved와 연결 이력 일치만, 미승인은 권한 → X5 |
| X5 get_center_member | 조회 (M) | `M,today:d,status:active/disconnected/withdrawn,Profile,phone:Phone,passes:{PassBase,revokedAt:z?,history:Entry[]}[],bookings:Use[]`. today는 조회 시점의 서버 한국 날짜 D다. 회원 정보는 active 현재값, 종료 최신 사본. P순·이력 역순·예약 시작과 B순 → 38·45~53 |
| 38 admin_disconnect | (M) | M. active만, 종료 경합은 상태 → X5 |
| 39 update_center_settings | (Settings) | C. 위 범위 밖 입력, 기존 회차 유지 → 41 |
| 40 create_class_type | (name:s) | K. 공백 이름 입력, 동명 허용 → 41·45 |
| 41 create_class | (NewLesson) | L. 시작에서 설정 분을 각각 빼 Clock 생성, 대기 기본값은 Settings. 제약 위반 입력 → X6 |
| 42 update_class | (L,patch:object) | L. NewLesson의 두 정원 제외 필드와 Clock만 부분 허용. 유효 예약·대기 중 시간·종류·Clock·미노출 전환은 상태 → X6. 이동 후에도 최소 1분 전 위반은 INVALID_INPUT이다. |
| 43 change_capacity | (L,capacity:i,waitCapacity:i) | L. 감소하는 쪽이 유효 인원 미만이면 상태. 증가 시 빈자리 승격 → X6 |
| 44 cancel_class | (L) | L. 종료 전 미폐강만, 나머지 상태. 대기 종료·확정 복구·대상별 폐강 알림만 → X6 |
| 45 issue_pass | (Issue) | P. active M, 시작 ≤ 종료 ≤ 9999-12-31, 한도·전체 0 이상, count 전체 필수·unlimited 전체 null, 같은 C의 K 한 개 이상. 위반 입력 → X5 |
| 46 revoke_pass | (P) | P. 재회수 상태. 예정 전체 정리·pass_changed → X5·X6 |
| 47 change_pass_end | (P,endsOn:d) | P. 시작 전 또는 단축 시 오늘 전이면 입력. 연장 시 홀딩 유지, pass_changed → X5 |
| 48 adjust_uses | (P,delta:i,note:s) | P. count만, 0 아닌 증감·공백 아닌 사유·결과 잔여 0 이상, 위반 입력. 전체와 잔여 동시 변경, 기존 예약·대기 유지, pass_changed. 유실 시 X8 → UNKNOWN이면 재전송 없이 X5·운영 기록 수동 확인 |
| 49 admin_cancel_hold | (H) | H. 예정·진행만 전액 복구, 종료 후 상태. 범위 밖 예정 정리·pass_changed → X5·X6 |
| X6 get_class_roster | 조회 (L) | `L,K,startsAt:z,endsAt:z,confirmed:Roster[],waiting:Roster[]`. 확정 B순·유효 대기 waitNo순. 프로필 제외 → X5·50~53 |
| 50 admin_book | (M,L,P) | B. 오픈·마감·정원 면제, 중복은 상태 오류다. 상태·TIME_CONFLICT·권 오류 시 같은 C의 X5(M)·X6(L)만 갱신한다. 회원 13~17은 호출하지 않는다. X6의 유효 대기 P를 기본 선택하고 X5로 확인한다. 대기 시 B 유지·P 교체 가능, 대기 없으면 새 B, 확정은 booked → X6·X5 |
| 51 admin_cancel_booking | (B,note:s?) | B. 직전 X6·X5 대조와 아래 경고 후 제출한다. confirmed만, 아니면 상태. 종료 시점부터 공백 아닌 사유 필수. 마감 후 가능, 한도 소비 없이 복구 → X6·X5 |
| 52 admin_cancel_wait | (B) | B. 유효 대기만, 승격 뒤 상태. wait_ended 생성 → X6 |
| 53 set_attendance | (B,attendance:present/absent) | B. 시작 정각 이후 확정만, 그 외 상태. 정정 이력 유지, 차감 없음 → X6 |
| 54 publish_announcement | (title:s,body:s,isPinned:b) | G. 공백 제목·본문 입력. active별 알림까지 함께 확정 → 26·27 |

X3와 35의 profileVersion은 C·J와 현재 신청자 네 필드(번호 포함)에 묶인 서버의 불투명 비교값이다. 각각 반환 프로필 또는 review와 같은 시점에 계산한다. 다르면 선택·확인을 폐기하고 X3부터 다시 표시한다. 35 뒤 변경은 36의 review 재검사에서 막고 X3·35부터 다시 검토한다.

35는 같은 C·N의 disconnected가 있으면 번호와 무관하게 reconnect 한 건을 강제한다. 없으면 withdrawn M별 최신 사본에서 번호 일치 전부를 찾는다. 이름은 공백 제거, 생일은 날짜로 비교한다. 후보가 있으면 restore 경로에서 한 건 또는 new를 명시 확인하고, 없으면 new다. restore는 후보 선택 뒤 “이 회원에게 예전 기록과 수강권이 보이게 돼요”라고 별도로 확인한다. 취소하면 전송하지 않는다. 36은 해당 확인까지 마친 후 confirmed=true를 보낸다. new는 M·사본 모두 null, 나머지는 선택한 쌍 필수다. review는 서버가 현재 신청·센터·프로필·후보와 사본으로 다시 계산하는 불투명 값이다. 승인 시 새 순서는 전체 active 최대+1이며 인계된 M의 권·출석은 보존하고 이전 계정 알림은 넘기지 않는다.

42의 시작 이동은 Clock도 같은 간격으로 옮긴다. 충돌하는 명시 시각은 별도 수정한다. 46·단축 47은 예정 홀딩 전액 취소, 진행 홀딩은 오늘까지로 끝내고 홀딩 정리로 권 종료일을 바꾸지 않는다. 47은 입력 종료일 밖의 예정 건만, 46은 시작 전 전부를 정리한다. 지난 대리 예약은 현재 만료라도 당시 기간·홀딩을 보고 회수권은 막는다.

51 취소 화면을 열 때와 제출 직전에 X6(C,L)의 확정 B·M·P를 다시 읽고 X5(C,M)의 bookings에서 같은 B·L·P와 confirmed를 확인한다. 같은 응답의 passes에서 해당 P의 endsOn < today이면 만료, revokedAt이 null이 아니면 회수다. 둘 중 하나라도 해당하면 “횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요”라고 알리고 확인을 받는다. 대상·상태 불일치나 조회 실패 시 제출을 보류하고, 경고 조건이 바뀌면 다시 확인받는다. PC 시계와 회원 09·14는 사용하지 않는다.

45는 권 이름·종류·기간·횟수 또는 무제한을 pass_issued 본문에 적는다. 46~49는 처리 거래당 대표 pass_changed 한 건에 해당 권 이름과 변경 내용을 담는다. 46은 회수 전후 상태, 47은 전후 종료일, 48은 전체·잔여 전후 횟수, 49는 취소 구간·전후 종료일과 복구 일수·횟수를 적는다. 관리자 메모는 제외한다. 홀딩 정리가 있으면 예정 취소·진행 단축의 원래 구간과 처리 후 구간 또는 취소 상태, 복구량을 함께 적는다. 이미 조기 종료된 건은 다시 정리하지 않는다. 46·47·49는 취소 확정·복구량, 종료 대기와 유지 예약을 구분하고 5절 일괄 순서를 적용한다. 연결 중인 회원의 개별 booking_cancelled·wait_ended와 승격 알림은 별도다. 해제 중 일반 알림은 생성하지 않는다. 50은 대기에서 바뀌어도 promoted 대신 booked 한 건이다.

<a id="server"></a>

## 8. 서버 전용 및 내부 호출 경계

아래는 **앱·관리자 웹 경로가 없다**. 별도 접속 역할로 private의 허용 함수만 실행한다. 성공은 내부 값이며 SQL 인자·거래·검산은 [05](05-database-functions.md#jobs), 실행 주체와 열 권한은 [06](06-security.md)에 따른다. 서버 인증 실패는 진입 거절, 업무 위반은 변경 없이 종료, 일시 실패는 같은 대상·시도로 복구하되 S6~S8은 아래 점유·유실 규칙을 따른다.

| ID·전용 주체 | 입력 → 출력과 후속 |
|---|---|
| O1 약관 담당 | publish_terms(id:u,kind:W의 종류,version:s,documentUrl:s,effectiveAt:z,isRequired:b) → id:u. 종류별 버전·적용 시각 중복 거절. 세 종류 모두 isRequired=true 필수다. false·누락·null은 INVALID_INPUT이다. 게시는 W 먼저다. (1) 저장소의 약관 원본에 원문 HTML과 `confirmed: false` manifest 항목을 추가해 리뷰하고(id는 원본에서 정함) W에 배포한다. (2) 배포본을 원본과 대조한다. (3) 같은 manifest에서 만든 입력의 미리보기를 대조한 뒤 publish_terms로 02 행을 만든다(02.id = W의 term_id). (4) 02 행·manifest·HTML meta를 최종 대조한다. (5) `confirmed: true`로 W를 배포하고 확인한다. (5)까지 게시 마감(t − 여유)에 끝낸다. t(effectiveAt)는 게시 작업 시각 + 여유로 두고 즉시 시행은 금지하며, 예외는 해당 종류의 manifest 항목과 02 행이 모두 0건인 최초 게시와 배포 대상 설정값이 운영 W 호스트·운영 DB 프로젝트가 아닌 로컬·시험뿐이다(게시 스크립트가 판정). 02 행 생성 전 실패는 미확정이라 W와 DB가 함께 옛 버전을 유지한다. 마감 전이면 다시 시도하고, 내용을 바꾸거나 마감을 넘기면 원 항목 철회 + 새 id·새 t로만 재게시한다. (4) 불일치면 확정하지 않고 새 id·새 t의 정정 항목을 같은 순서로 게시한다. (5) 실패는 t 이후에도 허용하는 확정 재시도로 복구한다. 마감 시각에 예약 점검이 W·DB를 다시 대조하고 통과하지 못하면 O1·운영 담당에게 알린다. 여유·마감 간격 수치, 알림 채널, 담당자, 재시도 간격·횟수, DB 값 오기 때 정정 항목의 t를 정하는 기준은 O1 관리자 약관 게시 기능 설계 때 정한다([호스팅 결정](terms-site-hosting.md) 4.3). 회원은 03에 현행 가입 약관 UUID 두 개, 06에 현행 센터 제공 약관 UUID 한 개를 제출한다. 서버는 각 성공 거래에서 동의를 생성한다. |
| O2 센터 담당 | provision_center(Center,Settings) → C, edit_center(Center) → C. 공백 이름 거절, 생성 때 설정 동시 저장 → 05 |
| O3 권한 담당 | grant_admin(C,U,id:u) → A, revoke_admin(C,A) → A. 관리 표시·계정·삭제 작업·중복 유효 권한 검사. 재부여 새 A → X3 |
| O4 배포 담당 | release_version(X1의 반환 필드) → platform:Platform. 0 ≤ 최소 ≤ 최신, 최신 역행 금지 → X1 |
| S1 예약 실행기 | drain_commands() → 선두 Q별 PENDING 또는 최종 결과. 탈퇴 접수만 복구 전용 서명과 함께 서버 전용 POST `/functions/v1/withdraw-recovery`로 전달 → S4 |
| S2 센터 작업 | expire_waits(C), remind_classes(C), remind_passes(C), refresh_exhausted_passes(C) → 시스템 R로 접수 Q → S1. 각각 마감 대기 종료, 수업·권 알림, 소진 재계산. 재실행 신규 효과 없으면 0건 |
| S3 정리 작업 | prune_notifications(), prune_devices() → 삭제 수 i. 큐 밖에서 30일 경과·S 소멸 재확인, 종속 발송 삭제 |
| S4 탈퇴 Edge | 회원 E5 또는 인증된 S1 복구 요청만 execute_withdrawal(Q) → PENDING/OK. 원 U·S·N·재인증과 전체 선두 확인. 활성만 사본 생성, 연결 종료·pending 삭제·회원 및 종속 데이터 정리·삭제 작업 등록 → S5 |
| S5 미완료 선정 작업 / Auth 삭제 Edge | 선정 역할은 select_incomplete(cutoff:z) → 신규 수 i. 번호 전용만, 관리자·완료 제외. 별도 삭제 역할만 claim_account_deletion(U) → 보류·취소 시 0건 또는 reason:incomplete/withdrawal,attempts:i. 커밋 뒤 삭제 전용 실행 환경에서만 고권한 키로 해당 U를 Auth 관리 삭제. finish_account_deletion(U,attempt:i,result:s) → 반영 수 i. 성공·이미 없음은 완료, 실패는 지연 재시도. 단 관리 삭제가 `500`, 오류 코드 `23503`이면 01·04가 아직 31을 참조하는 정리 순서 문제이므로(계정·31·01 불변, [8-9 기록](evidence/2026-12-17-first-migration.md) 3.6 F02·F03) 단순 지연 재시도가 아니라 같은 U의 01 삭제·04 회수와 FK 해제 상태를 재확인한 뒤 재시도한다 |
| S6 발송 Edge | claim_push(outboxId:u,leaseSeconds:i) → 0건 또는 attempt:i,leaseUntil:z. 도래 pending·점유 만료 sending만 양수 기간 점유, 시도 증가와 승인 번호 초기화 → S7 |
| S7 준비 전용 | prepare_push(outboxId:u,attempt:i) → 0건/skipped 또는 token:s,F,V,S,registeredAt:z,leaseUntil:z,pushBefore:z?,reference:s. 6절의 N 귀속·전체 및 종류별 ON 등 발송 조건을 다시 검사하고 현 시도·미만료·승인 번호 NULL인 sending에서만 수신 거절을 skipped로 바꾼다. 허용은 같은 조건으로 승인 번호를 현 시도로 원자적으로 갱신한 한 건만 반환한다. 중복은 무변경 0건. 커밋 후 기한 내 업체 한 번 호출 → S8 |
| S8 결과 전용 | finish_push(outboxId:u,attempt:i,result:s,errorCode:s?,V,S,registeredAt:z) → 반영 수 i. 현재 점유·시도·승인 번호·기한 불일치 0건. sent, 재시도 pending, 최종 failed. 무효 토큰은 같은 등록만 삭제. S7 확정 롤백은 유효한 같은 점유로 재시도한다. S7 승인 응답 유실은 발송·같은 점유 재준비 없이 만료 후 S6부터, 업체 응답 유실은 S8에서 재시도 pending으로 처리한다. 외부 전달은 중복될 수 있다. |
| S9 수신 Edge | private.read_push(U,S,reference:s,V) → E6, private.resume_push(U,S,V) → E7. 검증한 U·S와 앱의 필수 V를 전달하며 등록 불일치는 [], 토큰 반환 금지 |
| S10 종료 Edge | E1~E4 전용 발급·검사·Auth 종료·부재 확인. 확인증으로 종료 불가 |
| S11 Spring | 전환한 동작의 전용 서버 진입점만 사용한다. 예를 들어 private.book_from_server가 검증 문맥과 22 인자를 받아 같은 Q 절차를 따른다. |

**탈퇴 복구 경계**는 [Supabase Functions 인증](https://supabase.com/docs/guides/functions/auth)을 따른다. 회원 POST `/functions/v1/withdraw`는 `verify_jwt=true`와 함수 내부 회원 JWT·생존 세션·본인 Q 검사를 유지한다. S1(pg_cron)의 별도 POST `/functions/v1/withdraw-recovery`는 해당 함수 설정 `[functions.withdraw-recovery]`에 `verify_jwt=false`를 지정한다. [01의 자격 분리](../foundation/01-tech-stack.md)에 따라 [프로젝트 secret key](https://supabase.com/docs/guides/getting-started/api-keys)를 요구하거나 전송하지 않는다. S1·S4와 S5 선정 작업에는 Auth 관리 삭제 자격을 주지 않는다. S5 두 역할은 서로의 함수 실행 권한이 없다.

**배포 전 자격 격리**. [Functions 기본 비밀](https://supabase.com/docs/guides/functions/secrets#default-secrets)에는 `SUPABASE_SECRET_KEYS`, 기존 `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`이 포함될 수 있다. [Auth 관리 삭제](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser)에 쓰이는 대상 프로젝트의 관리 자격은 S5 삭제 실행 환경에만 허용한다. S4를 비롯한 비삭제 경로와 S5 선정 작업은 해당 자격을 읽거나 직접·간접 사용할 수 없는 별도 실행 환경 또는 동등한 격리가 필요하다. 대상 키가 기본 주입되어 읽히는 환경에서는 함수 이름·서명·SQL 역할 분리나 코드상 미사용만으로 충족되지 않는다. T17에서 격리를 입증하지 못하면 배포를 중단한다. 특정 호스팅 방식이나 요금제는 전제하지 않는다.

서명 대상은 외부 요청의 정확한 POST `/functions/v1/withdraw-recovery`다. 신뢰하는 진입점이 재작성 전 메서드·경로를 대조하고 S4 복구 처리기로만 연결한다. 내부에서 접두사가 제거되면 배포 시 고정한 외부 경로와 내부 라우트의 일대일 대응을 검증한다. 외부 원본을 확인할 수 없거나 별칭·직접 내부 호출·호출자 제공 전달 헤더로 경로를 대체하면 거절한다.

S1은 drain_commands 내부에서만 Vault의 복구 전용 개인 키로 선두 탈퇴 Q를 서명한다. 호출자가 임의 Q를 서명하거나 키를 읽을 수 없다. 요청 헤더 `X-Recovery-Proof`는 서명된 `issuer:S1,audience:S4,purpose:withdraw-recovery,method:POST,path:/functions/v1/withdraw-recovery,commandId:Q,issuedAt:z,expiresAt:z,nonce:u`를 담는다. S4는 배포 환경별로 고정한 복구 공개 키와 서명 방식으로 서명·모든 필드·실제 경로와 본문 Q 일치·발급 시각 ≤ 현재 < 만료(최대 60초)를 확인한다. 만료까지 nonce를 원자적으로 한 번만 수락한다. 누락·변조·재사용·프로젝트 키 단독은 ACCESS_DENIED, 검증 장애는 실행 보류다. 유실·PENDING 후 S1은 같은 Q가 여전히 선두일 때만 새 기한·nonce로 다시 서명한다. 증명은 로그에 남기지 않는다. E4 확인증과 키·용도를 분리하고 상호 대체를 거절한다. 복구 서명은 회원 E5에서도 인증 수단이 아니다.

복구 본문은 `{commandId:Q}` 한 개뿐이다. 새 접수·일반 Q 실행·임의 계정 지정·직접 Auth 삭제는 허용하지 않는다. S4는 두 경로 모두 DB 26에서 탈퇴 종류·원 U·S·N과 접수 t 당시 재인증 근거를 재검사한다. 부재·다른 종류는 ACCESS_DENIED, 근거 부족은 REAUTH_REQUIRED다. 복구 응답은 E5와 같은 state(PENDING이면 같은 Q만 재확인, OK이면 DONE)만 반환한다.

S2의 시작 전 알림은 미폐강·확정·등록 상태에서 확정과 최근 승인 모두 remindAt 이하, remindAt ≤ t < 시작이고 삽입 직전 실제 시각도 시작 미만일 때만 만든다. 예약별 표식을 알림과 함께 기록해 이력 삭제 후에도 반복하지 않는다. 만료 알림은 등록·미회수(소진 포함)이며 D와 삽입 직전 실제 한국 날짜가 모두 종료 5일 전이어야 한다. 같은 P·종료일은 한 번이다. S5 미완료 경계는 문자 유효시간과 가입 허용시간 합보다 긴 유예를 적용한다. 마지막 발송·로그인 중 늦은 활동을 재검사하고 둘 다 없거나 외부 삭제 결과 불명이면 보류한다. 선정 시와 첫 외부 삭제 직전 각각 U 잠금 아래 번호 전용 여부(이메일·변경 중 이메일·다른 로그인 수단·MFA 없음), 가입 부재·관리 표시와 매핑 부재·활동 시각을 재검사한다. 기존 withdrawal은 유지한다. 첫 시도 전 새 활동이면 incomplete 예약을 취소하고 이후 다시 선정한다. 외부 시도 결과 불명은 차단을 유지하며 같은 U·시도만 확인한다. 번호로 새 소유자를 찾지 않는다. 외부 로그인과의 경합 차단은 배포 전 별도 검증한다.

### 내부 전용 색인

다음은 상위 거래의 검증 문맥만 받는다. 외부 입력으로 내부 모드·작업 주체·검사 제외 대상을 지정할 수 없다. 아래 이름과 동명 core 업무 구현은 RPC 목록에서 제외한다.

| ID | 상위 호출과 내부 처리 |
|---|---|
| I1 | 보호 진입점·정책 → private.check_actor, private.can_read_announcement. 13·14 → private.class_counts(숫자만), 지난 상세 → private.past_pass_name(이름만) |
| I2 | 접수·후속 → private.accept, private.execute_command, private.resolve_result. 주체·순서·해시 대조 후 업무 분기 |
| I3 | 03·06 → core.check_terms. Auth 확정 번호 UPDATE → sync_confirmed_phone → private.sync_member_phone. 미확정은 무변경, 충돌은 원거래 롤백 |
| I4 | 36 → private.max_active_order, S4 → private.withdrawal_centers, 07·08·S4 → core.erase_join, 12·38·S4 → core.disconnect. 해제 시 private.skip_disconnected_push로 일반 미발송만 중단 |
| I5 | 13·14·22~25·관리자 변경 → core.check_booking, core.close_bookings, core.promote_waitlist. 상태 전이마다 core.record_booking_event |
| I6 | 권·예약 효과 → core.apply_ledger, core.refresh_exhaustion. 사건별 core.notify는 수신자·원인 키 중복 검사 후 DB 21을 생성하고 생성 당시 전체·종류별 ON인 유효 S 기기에만 같은 거래에서 DB 24 추가. 이후 ON 소급 없음 |

<a id="example"></a>

## 9. 가상 요청과 결과

아래는 연습 센터 C1, 회원 하늘 N1, 관리자 한 명의 가상 사례다. 표 안 C1·J1·R1 등은 서로 다른 UUID의 축약이다. 같은 기호는 같은 값이다. 날짜는 2027년 한국 날짜다. 성공은 봉투 안 data, 실패는 retryable=false인 code로 줄였다. 접수는 22의 예와 같은 X7 단계를 거친다. 실패 분기는 직전 성공을 바꾸지 않는 별도 시도다.

| 순서 | 앱 입력 | 관찰할 결과 |
|---|---|---|
| 가입 | 01(phone="821000000001") → A1·A2 → 02 false → A4 → 03(name="하늘",birthDate="2000-05-06",gender="female",termIds=[T서비스,T개인],R1) | `{memberId:N1}`. 이전 버전이면 TERMS_CHANGED → W부터 다시 동의 |
| 신청 | 06(C1,T제공,R2) → X3(C1) | `{joinRequestId:J1}`, 동의 true. 07 선착 분기에서는 36으로 연결 불가 |
| 인계 | 35(C1,J1) → 36(C1,J1,restore,"rv1",M1,사본1,true,R3) | 동일 번호 두 후보 중 profileVersion 일치 확인 후 M1 선택·기록 공개 재확인. `{joinRequestId:J1}` → X4(C1,J1)은 `{centerMemberId:M1}`. 사본 교체 시 STATE_CHANGED |
| 발급 | 45(C1,M1,"그룹 3회",count,01-01,01-31,3,null,7,2,[K1],R4) | `{passId:P1}`, 17의 passes에서 3/3, manageableHolds=[], 취소 제한 없음. 전체 −1은 INVALID_INPUT |
| 예약 | 01-10 18시 K1 수업 L1의 14에서 cancelClosed=false, P1의 afterBooking=2 확인 후 22(L1,P1,R5) | B1 확정, 잔여 2. 다른 회원이 마지막 자리를 먼저 얻으면 CLASS_FULL, 차감 없음 |
| 마이페이지 | B1을 취소하지 않은 별도 분기에서 폰 날짜가 01-11이어도 09에서 C1 active와 today="2027-01-10" 확인 → 16(C1,2027-01-10,9999-12-31) | 서버 01-10 17시에는 B1이 upcoming으로 보이고 18시 정각에는 past로 제외된다 |
| 대기·취소 | 만석인 L1에 다른 회원이 24(L1,P2,R6) → B2. 하늘은 14의 choices=[]·selectedPassId=P1과 17에서 횟수제 잔여 2·취소 무제한을 확인하고 1회 복구 안내 후 16시 마감 전 23(B1,R7) | B1 취소·P1 잔여 3, B2 그대로 승격·P2 1회 차감. 옛 25(B2,R8)는 STATE_CHANGED. 마감 정각에 23을 처음 접수한 분기는 CANCEL_CLOSED |
| 홀딩 | 19(P1,01-15,01-19,R9) → H1. 01-17에 21(H1,R10) | 종료 02-05 → 02-03, 잔여 4일·1회. 당일 새 19는 HOLD_CONFLICT, 21 재종료는 STATE_CHANGED. 01-18부터 사용. 02-04에 확정이 남는 분기면 HOLD_CONFLICT로 전부 유지 |
| 장기권 경계 | 별도 종료일 9999-12-31인 P3에 한도가 남아 있을 때 19(P3,01-15,01-15,R16) | 연장 결과가 상한을 넘어 INVALID_INPUT. 17·X5에서 종료일과 잔여 한도 불변 |
| 푸시 | 예약 전 32("demo-token",ios,true,R11) → V1. 예약 직후 E6("opaque1",V1) | `[{notificationId:F1,centerId:C1,kind:booked,title:"예약 확정",body:"1월 10일 18시 그룹 수업",classId:L1,classDate:"2027-01-10",registrationResult:null,passId:null,announcementId:null,pushBefore:null}]`. 같은 U·S로 32("demo-token-2",ios,true,R17) → V2 후 E6("opaque1",V2)와 E6("opaque1",V1)은 []이고 같은 등록의 다음 복귀에서 E7(V2)에도 F1 없음 |
| 다른 센터 푸시 | C2에서 F1 탭 → 09에 C1 active → C1 선택 → 29(C1,F1,R12) | 13(C1,01-10)으로 이동. 별도 거절 F2·해제 F3는 C2 내역에서 각각 29(null,F2,R14)·29(null,F3,R15) 후 28·09를 갱신하고 선택 유지 |
| 관리자 조정 | 48(C1,P1,1,"추가",R13) 성공 응답 유실 뒤 원 A 확인 직후 권한 재부여 | 새 A로 X8이 UNKNOWN이어도 재조정 0회, X5와 운영 기록 대조 |
| 공지 | 26(C1)이 빈 목록 → 02 true → 09에 C1 active | 빈 목록 표시. 다른 폰 A4 직후 27(C1,G1)이 ACCESS_DENIED이고 02가 SESSION_INVALID이면 A5에서 원 JWT 전용 GET으로 소멸 확정 후 미결이 없고 같은 U·S일 때만 로그인으로 이동 |

### 22의 전송 예

L1·P1·R5는 다음 세 UUID다. 먼저 앱 입력을 RPC 인자로 변환한다.

```json
{
  "classId": "10000000-0000-4000-8000-000000000001",
  "passId": "20000000-0000-4000-8000-000000000001",
  "requestId": "30000000-0000-4000-8000-000000000005"
}
```

```json
{
  "class_id": "10000000-0000-4000-8000-000000000001",
  "pass_id": "20000000-0000-4000-8000-000000000001",
  "request_id": "30000000-0000-4000-8000-000000000005"
}
```

접수 응답을 변환하고 X7에 commandId만 보낸다. 다음 배열은 순서대로 변환한 접수·후속·화면 성공 예다.

```json
[
  {"ok":true,"data":{"state":"ACCEPTED","commandId":"40000000-0000-4000-8000-000000000001"},"error":null},
  {"ok":true,"data":{"state":"DONE","result":{"bookingId":"50000000-0000-4000-8000-000000000001"}},"error":null},
  {"ok":true,"data":{"bookingId":"50000000-0000-4000-8000-000000000001","status":"confirmed","remainingUses":2,"cancelsLeft":null},"error":null}
]
```

응답 유실 또는 X7의 Q 부재 시 X8의 앱 입력이다. 같은 B1을 확인하며 P만 바꿔 R5를 재사용하면 REQUEST_CONFLICT다.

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

<a id="test"></a>

## 10. 기획 및 검증 대조표

[02 3~4절](../foundation/02-requirements.md)의 P0를 기준으로 한다. 화면 배치·테마·키보드·권한 팝업은 앱 책임이다. P1·P2의 소셜 로그인·결제·통계·이미지·추가 테마 등은 이 계약에 포함하지 않는다.

| 기획 범위 | 호출과 기대 결과 |
|---|---|
| AUTH-01~11, SET-01~03 | W·01~04·A1~A6·X2. 로그인 유지, 가입·복구·번호 변경, 프로필 표시 |
| CTR-01~09, HOME-01~10, SET-09~12 | 05~12·17·28·35~38. 센터 없음, 승인 후 첫 센터와 수강권, 전환·정렬·점 표시 |
| CLS-01~11, BKG-01~16, MY-01~03 | 09·13~16·22~25·X2·39~44·50~53. 오늘 주간 기본, 상세·순위·취소·출석 반영 |
| PASS-01~10 | 17~21·45~49. 카드·내역·홀딩과 차감·복구 표시 |
| ANN-01~05, NTF-01~07, SET-05~06 | 26~32·54·E6~E7. 고정 공지·알림 범위·읽음·설정과 동일 본문 |
| SET-07~08·13~17, APP-01~05 | X1·W·33~34·E1~E5. 시스템 테마 기본, 업데이트 차단, 오류·빈 목록·복귀 갱신, 종료·탈퇴 |

아래는 [05의 재현 조건](05-database-functions.md#tests)을 적용할 후속 계약 시험이다. 실제 서비스에서 실행한 결과는 아니다.

| 사례 | 대상 | 입력 조건과 기대 결과 |
|---|---|---|
| T01 | AUTH 01~03·A1~A5·33·E1~E4·04 | 미가입 찾기 발송 0, 찾기 A2 뒤 미완료는 이번 S 종료, 02 true·동일 유효 S로 재시작 시 A4 미시도는 새 암호 입력 복귀, A4 유실은 09·32·자동 재전송 0회와 이번 S만 종료·E4 true 후 찾기 재개, 성공 확인은 로그인 유지, 관리자 차단, 만 14세 경계와 중복 가입 한 벌. W 두 응답의 버전 불일치 시 동의 중단, 가입 A2 직후 02 전 재시작·타 기기 가입으로 03 미시도에 02 true면 기가입 안내·이번 S만 종료 후 로그인(09·A4·03 0회), 03 유실 뒤 02 true만 09로 복구(03 반복 0회), 가입 A2·A4 뒤 재시작과 03 유실 뒤 false는 E4 후 약관부터 재개, N 생성 전 거절 기록 0건. W 미래 시행 버전의 시각 도달 시 자동 전환, W manifest·HTML meta와 02 행 대조, HTML meta 누락·불일치 시 동의 중단 |
| T02 | CTR 07·36 | 취소·승인 순서 교환, 먼저 확정한 전이 한 번. 05 동명 센터 페이지 경계에서 C순 누락·중복 없음 |
| T03 | SET 03·04·12·36·I3 | 번호 동기화 선착 교환, 사본 불변·재연결 같은 M의 최신 프로필 |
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
| T17 | SET 34·E4·E5·S1·S4·S5 | 직전 S 종료 전 접수 금지, 접수 커밋 직후 앱 중단 시 원 탈퇴 Q에 대한 S1 서명으로만 복구. 회원 JWT·프로젝트 키 단독, 일반 Q, 경로·Q·용도 변조, 만료·nonce 재사용 거절. 선두 유지 시 새 서명으로만 재시도. E4 확인증과 교차 사용·E5에 복구 서명만 사용·S5 선정과 삭제 간 권한 공유 거절. DB 성공 후 외부 실패는 기존 U만 재시도. 탈퇴 일반 결과 0건, 미완료 선정 후 첫 삭제 직전 새 활동은 예약 취소. 배포 전 S4 두 경로·S5 선정 등 모든 비삭제 환경에서 기본 변수·비밀 저장소·DB 연결·대리 호출을 통한 대상 관리 자격 읽기와 사용이 모두 불가능한지 확인한다. 비밀값을 기록하지 않고 격리 시험 환경에서 S5 삭제 역할만 관리 삭제 가능함을 대조한다. 01·04가 남은 U의 관리 삭제는 `500 23503`이고 계정·31·01이 그대로인지, 정리 상태 재확인 뒤 재시도로 완료되는지 확인한다. 외부 경로와 고정 내부 라우트 일치만 허용하고 경로 위조·내부 우회는 거절한다. 미확인·실패 시 배포 중단. 대기 중 원 U 가입 완료 차단·공개 이력 비노출, 삭제 성공 또는 이미 부재 확인 직후 같은 번호로 새 U·N 가입, 원 U 재시도로 새 계정 영향 0건. |
| T18 | NTF 31·32·E6·E7·S6~S9·I6 | DB 21 생성 때 전체 또는 종류 OFF면 이력만 남고 다시 ON이어도 DB 24 0건. 생성 후 OFF면 준비·수신·복구 재검사로 발송·표시 차단. N을 받지 않은 신규 기기는 U·S·V와 표시 이력, 서버는 N 귀속 대조. 인계 전후 늦은 신호·응답·복귀 두 번에 이전 표시 0, 다른 기기 동일 본문, 점유 만료 무변경. 같은 토큰·U·S·V에서 이미 표시한 F의 로컬 표시 기록만 삭제한다. 첫 복귀 E7 없이 reset=true로 32 실행 후 응답 유실·X8·동일 R 재시도에도 V 교체 1회, 옛 24 삭제, 21 유지다. 늦은 E6 응답·옛 신호·두 번째 복귀 E7에서 옛 F 표시 0건, 정상 갱신은 새 V 유지와 새 미표시 F만 한 번 표시한다. 같은 U·S에서 T1/V1로 F 표시 후 기록 유지·유실 각각 T2로 교체한다. 교체 중 조회·표시 차단, V2 확정 후 V1·종속 24 삭제와 21 유지, 옛 신호에 V1·V2 모두 [], 늦은 E6·E7 응답과 두 번의 E7(V2)에서 F 재표시 0건이다. 새 F의 24는 해당 S와 타 기기 각각 한 건이다. 이전 R 재시도·X8·지연 응답에도 V2와 표시 기록 불변, 같은 R의 다른 토큰은 REQUEST_CONFLICT다. 타 센터 일반 건 09 후 대상 C로 29, 거절·해제는 전환 0회. 동일 점유의 동시·순차 S7 승인 합계 1건, 미승인 S8과 재점유 후 옛 S8은 0건이다. 준비 롤백·승인 응답 유실·업체 응답 유실을 각각 주입해 같은 점유 재준비·만료 후 재점유·pending을 구별한다. |
| T19 | BKG 22·48·X5·X7·X8 | 서버 선처리·HTTP 재전송 같은 B, 차감·알림 한 번, 다른 P 충돌. 48 성공 응답 유실 후 원 A 확인 직후 재부여 경합 포함, 관리자 UNKNOWN은 같은 R·새 R 재전송 0회, 조회·수동 확인. +2 조정은 실제 +2만 유지한다. |
| T20 | BKG I5·I6·S1 | 승격 도중 예외 전부 롤백, 원 Q 재개 후 원장 합 일치 |
| T21 | BKG 23·22·S2·I2 | 15:59:59.500 접수 뒤 잠금 지연에도 16시 마감 추월 없음, 오픈 전 거절 |
| T22 | NTF 38·44·48·28·S2 | 해제 중 일반 알림 0, 재승인 후 지나간 기준 소급 없음, 30일 미만만 복원. Pref·reasons·marks 중복 없이 지정 순서. O2·39의 0분·OFF와 42의 정각·59초 전은 INVALID_INPUT이다. 1분 설정으로 41의 19시 수업은 18시 59분 알림이다. 예약 없는 별도 회차의 시작을 19시에서 20시로 이동하면 알림도 19시 59분으로 옮긴다. 원 회차에서 18시 59분 확정은 포함하고 이후 확정은 제외한다. 삽입 직전 19시이거나 직전 검사는 18시 59분 59초에 통과했지만 실제 21.created_at이 19시 정각 또는 이후이면 해당 예약만 신규 21·24·표식 0건이다. 다른 적격 예약의 시작 전 생성 건과 기존 21은 유지하며 정각부터 S7 승인·E6·E7 반환·지연 응답 표시 0건이다. |
| T23 | NTF 45·S2·S3 | 소진 포함 만료 5일 전 한 건, 자정 통과·30일 뒤 지연 복구 생성 0 |
| T24 | CTR 07·S4·I4 | pending과 동의·삭제 증빙 없음, 과거 승인 보존 |
| T25 | CTR 37·06~08 | 재신청 실패 시 옛 거절 유지, 성공 후 새 카드 삭제해도 이전 카드 부활 없음 |
| T26 | BKG 12·I5 | 일괄 빈자리 시작순, 18시를 앞사람이 채우면 뒤 회원은 19시 승격 가능 |
| T27 | BKG 23·I5 | 별개 취소 접수순, 일괄 같은 시작은 작은 L 우선 |
| T28 | APP 02·09·13·26·27·32~34·A2·A3·A4·A5·E1~E4 | RPC·Spring 범위 일치, 단계별 유실·교체 복구, 종료된 JWT 거절·다른 폰 유지. 번호 변경·탈퇴 A3 및 phone_change 응답 유실 후 재시작에서 A5에 옛 S만 남고 전환 미확정이면 임의 종료·32 등록·다음 인증·34 모두 0건, 확인 불가 시 운영 복구. 32 유실 시 원 S의 X8로 V 복구 전 전환 금지, E3 유실·JWT 만료 시 E4만 허용하고 위조 확인증 거절. 다른 폰 A4 후 옛 JWT가 남은 폰의 다음 요청과 A5 → 02 각각에서 서버 S 소멸 확정 시 해당 S만 정리하고 로그인으로 이동한다. 02 재귀·E1 발급 대기·32 등록 0회, 통신 장애·차단만으로는 정리 0회, 미결 종료·전환·탈퇴는 기존 복구 유지. 다른 폰 A4 후 옛 JWT의 첫 요청이 26 빈 목록 또는 27 접근 거절인 두 경우 모두 02 한 번 뒤 A5 소멸 확정 시 같은 처리를 확인한다. 02 true와 09의 active C이면 정상 빈 목록·상세 거절, C 해제면 선택 복구와 로그인 유지다. 02·09 통신 실패 시 표시 보류·정리 0건, S1의 전용 GET 응답 전에 같은 U로 S2 로그인 후 S1의 session_not_found가 늦게 와도 S2 저장소·자동 갱신·V·캐시·알림·화면 유지, SIGNED_OUT 0회다. 원 JWT 부재·공백은 GET 0회, 로컬 세션 부재·코드 없는 SDK 오류·GET 통신 실패는 원격 소멸 처리 0회다. 미결이면 공지용 02 없이 해당 복구만 진행한다. 다른 폰 탈퇴 후 27만 남고 U가 존재하며 GET이 정상이면 접근 보류, S5 삭제 뒤 원 JWT의 정확한 user_not_found이면 미결 없는 동일 U·S의 해당 기기만 정리한다. 다른 U·S의 늦은 응답·장애·탈퇴 미결은 일반 정리 0건이며 탈퇴 성공으로 추정하지 않는다. |
| T29 | BKG 24·23·I5 | 승격 같은 B, 재신청 새 B, 옛 취소 재전송 영향 없음 |
| T30 | APP I2·S1 | 풀 지연 뒤 DB 정각 진입은 마감, 시계·관찰 장애 시 중단 후 누락·중복 검산. RPC 잘못된 UUID·인자와 스키마 불일치 구별, Edge 비2xx 업무 봉투와 통신 장애 구별 |

### 출시 전 확인

보존 기간·동의 문구와 법률 검토, 웹 삭제 요청 방식, SMS 업체·남용 방지, 실제 센터 설정은 운영 결정으로 남긴다. 기술 검증에는 OTP 만료·재인증 허용시간과 미완료 정리 유예, 세션 저장·교체 복구, 키 관리, Auth 트리거 권한, RPC 응답 크기, 순서 관찰과 장애 복구, 배포 Auth의 두 소멸 코드와 원 JWT 격리, S7 승인 경합·유실과 시작 경계의 기기 시계 오차·백그라운드 전달, W의 미래 시행 자동 전환과 W·DB 현행 일치가 포함된다. [06의 구현 후 검증 계획](06-security.md)과 함께 확인하고 T21·T30 입증 전 배포하지 않는다.

> 2026-12-20 백엔드를 Spring Boot + 관리형 PostgreSQL로 전환하기로 결정했다([결정 기록](spring-migration-decision.md)). 이 문서의 Supabase 전제 부분은 개정 예정이다.
