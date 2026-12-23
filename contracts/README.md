# Spring HTTP 계약과 TypeScript 클라이언트

[8단계 순서 5~7](../docs/plan/stages/08-backend.md)에서 V39까지 구현한 **121개** 호출을 [OpenAPI 3.1.0](openapi.json)으로 고정한다. [07 API](../docs/backend/07-api-specification.md)의 호출 ID는 `x-call-id`, 앱에서 쓰는 함수 이름은 `operationId`, 생성 대상은 `tags`다. 두 앱 모두 X8을 포함한다.

| 생성물 | 호출 | 수 |
|---|---|---:|
| [회원 앱](generated/member/) | X1, X2, 01~32, 34, A1~6, password-check, E1, [E6·E7](#v37-app), X8 | 46 |
| [관리자 웹](generated/admin/) | AM1 6개·AM2·Y3, [앱 관리자 인증 앱 6개](#v35-app), [센터 직원 13개](#staff-accounts), [센터 상세·생성·수정 3개](#v24-app), [정지·복구 2개](#v25-app), [활동 이력 2개](#v27-app), [기본 조회 3개](#v28-app), [출석과 현황 3개](#v29-app), [수업 변경 3개](#v31-app), [대신 홀딩 신청 Y10](#v32-app), [공지 3개](#v33-app), [공지 수정·삭제 2개](#v38-app), [설정과 템플릿 6개](#v34-app), [앱 관리자 본인 기록 2개](#v36-app), X3~6, 35~38, 40·41, 45~52, X8 | 76 |

## 재현

저장소 루트에서 시작한다. [백엔드 사전 요구](../backend/README.md#사전-요구)의 JDK 21과 실행 중인 Docker, Node 24.3 이상 24계열과 npm이 필요하다. 개발 DB나 별도 Spring 서버를 준비할 필요는 없다.

~~~sh
cd contracts
npm ci --ignore-scripts
npm test
~~~

- `npm test`는 백엔드 Gradle의 `contractTest`를 실행한다. 일회용 PostgreSQL 17에서 Flyway V1~39를 적용하고 Spring을 루프백 임의 포트로 기동한다. 현재 명세와 두 SDK를 임시 폴더에서 재생성해 파일 단위로 대조하고 양쪽 코드와 [타입 사례](types.test.ts)를 strict로 컴파일한다. 이어서 [생성 클라이언트 시험](smoke.ts)이 실제 서버를 호출한다. 소스와 Git 관리 산출물은 변경하지 않는다.
- `npm run typecheck`는 저장된 양쪽 SDK와 시험 코드의 타입만 검사한다. Docker 없이 실행할 수 있다.
- 의도한 계약 변경은 `npm run generate`로 반영한 뒤 `npm test`를 실행한다. 생성 폴더의 예상 밖 파일은 자동으로 지우지 않는다. 이전 생성 파일인지 확인하고 정리한다. `git diff -- openapi.json generated`와 `git status --short`로 삭제·추가와 호환 영향을 함께 검토한다. 재생성 검사는 차이를 검출하며 변경의 하위 호환성이나 배포 여부를 판정하지 않는다.
- 변경마다 [기존 백엔드 시험](../backend/README.md#시험)도 별도로 실행한다. Windows는 `backend`에서 `.\gradlew.bat test --rerun --console=plain`, 다른 환경은 `./gradlew test --rerun --console=plain`이다.

[생성 도구](tools/), [의존성 잠금](package-lock.json), 명세와 두 생성 폴더를 함께 Git에 기록한다. 루트와 앱의 의존성은 건드리지 않는다. `node_modules/`, `build/`, `backend/build/contracts/`는 제외한다. Fetch 코드와 함께 [Hey API 라이선스](HEY-API-LICENSE.md)를 보관한다.

## 추출과 변경 지점

1. [전용 Gradle 소스 세트](../backend/build.gradle)에서만 springdoc webmvc-api를 불러온다. [계약 시험](../backend/src/contractTest/java/com/gymapp/auth/OpenApiContractTest.java)은 MockMvc로 내부 명세를 추출하고 전체 MVC 등록 경로·메서드와 대조한다. 일반 HTTP의 보안 필터는 유지한다. `/v3/api-docs`로 익명 접근하면 401이다. 운영 JAR에 springdoc, UI, 시험 세션 발급 기능을 넣지 않는다.
2. [계약 조립](tools/contract.mjs)은 springdoc의 경로·메서드·인자·요청 레코드·필수 키와 응답 레코드를 사용한다. [호출별 정의](tools/operations.mjs)에서 이름·권한·업무 오류를 연결하고 [ErrorCode](../backend/src/main/java/com/gymapp/common/api/ErrorCode.java)에서 상태·재시도 가능 여부를 읽는다. [공개 응답 모델](tools/models.mjs)은 자동 추론할 수 없는 Map과 DB JSON의 필드·배열·null을 정의한다. DB 함수가 JSON을 바꾸면 이 모델과 대응 시험도 바꾼다. 날짜 조회(13·15·16)는 서비스가 필수로 검사하며, 28은 centerId 생략만 전역 조회로 허용한다.
3. [생성기](tools/generate.mjs)는 외부 참조를 허용하지 않는다. 서버 주소·실행 시각을 명세에 넣지 않고 키와 줄바꿈을 고정한다. 각 앱의 경로와 연결된 모델만 독립 복사해 타입과 Fetch 코드를 생성한다. X8은 회원 17개와 관리자 36개 동작을 분리한다. 새 호출을 추가할 때는 대응표, 대상별 호출 수 검사와 [HTTP 검사](tools/verify.ts)를 함께 갱신한다.
4. 응답은 `{ok:true,data:T,error:null}` 또는 `{ok:false,data:null,error:{code,retryable}}`다. OK의 data는 빈 객체다. 예를 들어 06·37의 삭제된 신청 참조는 없어질 수 있고 28의 readAt은 값이 없어도 키와 null을 준다. 일반 입력에서 생략 가능한 값도 X8 원 입력을 대조할 때는 null을 명시한다. 단, 기존 최고 관리자의 51은 대조·경고 키가 없는 원래 입력을 유지한다. 19~25의 X8은 centerId를 생략하거나 null로 보내고 센터 업무는 원래의 centerId를 보낸다. 03과 34는 X8 대상에서 제외된다.

## 앱에 연결할 때

각 앱은 해당 생성 폴더 한 벌을 사용한다. 기본 서버 주소와 토큰 저장 방식은 생성 코드에 넣지 않는다. 아래는 회원 세션이 있는 경우의 예다. 실제 인증 자료, 요청 원문, SDK가 반환한 Request와 Response 전체를 로그에 남기지 않는다.

~~~ts
import { appVersions, signupStatus, listMyCenters } from './generated/member';

async function start(baseUrl: string, auth: string) {
  const version = await appVersions({ baseUrl, path: { platform: 'ios' } });
  if (!version.data) return version;
  // 실제 화면은 최소 빌드 검사와 인증 복구를 마친 뒤 아래 일반 세션 분기로 들어간다.
  const account = await signupStatus({ baseUrl, auth });
  if (!account.data?.data.registered) return account;
  return listMyCenters({ baseUrl, auth });
}
~~~

`auth`에는 접근 토큰 값만 넣는다. SDK가 Bearer 헤더를 만든다. 응답이 있으면 `response.status`, 성공 봉투는 `data`, 거절 봉투는 `error`에서 읽는다. 응답이 없는 통신 실패와 HTTP 거절을 분리한다. 429는 `Retry-After` 초를 확인한다. 앱의 캐시·영속 저장·자동 갱신·재시도와 화면 전환은 후속 단계에서 [07의 복구 규칙](../docs/backend/07-api-specification.md#command)을 적용한다.

### 회원 시작과 복귀 예시

아래는 [시작 화면 대조표](../docs/member-app/startup-api-matrix.md)의 전송 형식을 Spring 기준으로 바꾼 시험 예시다. 서버 날짜는 예시값이며 실제로는 매번 09에서 읽는다.

| 요청 | HTTP | JSON |
|---|---:|---|
| X1 GET `/api/v1/app-versions/ios` | 200 | `{"ok":true,"data":{"platform":"ios","minimumBuild":10,"latestBuild":12,"storeUrl":"https://example.invalid/store"},"error":null}` |
| X1 미게시 플랫폼 | 503 | `{"ok":false,"data":null,"error":{"code":"TEMPORARILY_UNAVAILABLE","retryable":true}}` |
| 02 GET `/api/v1/me/signup-status` 가입 전 | 200 | `{"ok":true,"data":{"registered":false},"error":null}` |
| 02 일반 로그인 또는 갱신 후 | 200 | `{"ok":true,"data":{"registered":true},"error":null}` |
| 09 GET `/api/v1/me/centers` 등록 전 | 200 | `{"ok":true,"data":{"active":[],"requests":[],"globalUnread":false,"today":"2026-12-22"},"error":null}` |
| 09 가입 미완료 | 403 | `{"ok":false,"data":null,"error":{"code":"SIGNUP_INCOMPLETE","retryable":false}}` |
| X2 GET `/api/v1/me` | 200 | `{"ok":true,"data":{"name":"가상 회원","birthDate":"2000-01-01","gender":"female","phone":"821000000001","loginMethod":"phone"},"error":null}` |
| 02 접근 토큰 누락 또는 세션 종료 | 401 | `{"ok":false,"data":null,"error":{"code":"SESSION_INVALID","retryable":false}}` |
| 회원 토큰으로 X3, 관리자 토큰으로 02 또는 타 센터 X3 | 403 | `{"ok":false,"data":null,"error":{"code":"ACCESS_DENIED","retryable":false}}` |

X1 미게시 때는 빌드를 추정하지 않는다. 회원 A3은 전화번호·비밀번호를, A5는 갱신 토큰을 본문에 넣고 Login을 받는다. A1의 sign_in·reset은 공개이며 change_phone은 현재 세션과 최근 비밀번호 확인이 필요하다. A2는 sign_in·reset, 번호 변경은 A6이다. 일반 로그인과 가입 중단은 02가 같아도 복귀점이 다르다. E1의 requestId는 필수이며 해당 세션에 등록된 기기가 있다면 deviceId도 보낸다.

<a id="admin-auth"></a>

### 관리자 인증과 생성 클라이언트

[AM1·AM2·Y3](../docs/backend/07-api-specification.md#admin-auth)는 관리자 SDK 전용이다. 관리자 웹과 API는 동일 사이트에 배포한다. 설정한 정확한 출처에서 브라우저가 Origin을 붙인다. 인증을 변경하는 여섯 호출은 모두 전용 헤더를 함께 보낸다. 아래는 성공 경로 예시다. `baseUrl`·`loginId`·`password`·`nextPassword`는 실행 시 전달받는다.

```ts
import * as admin from './generated/admin';
import { client } from './generated/admin/client.gen';

client.setConfig({ baseUrl, credentials: 'include' });
const headers = { 'X-Admin-Request': '1' } as const;
const response = await admin.adminLogin({ headers, body: { loginId, password }, throwOnError: true });
const session = response.data.data;
if ('step' in session) return; // 앱 관리자는 아래 인증 앱 확인으로 이어 간다.
const auth = session.accessToken;
if (session.passwordChangeRequired) {
  await admin.adminInitialPassword({ auth, headers, body: { password: nextPassword }, throwOnError: true });
  // 새 비밀번호로 로그인한다.
} else {
  const identity = await admin.adminMe({ auth, throwOnError: true });
  const centers = await admin.adminCenters({ auth, throwOnError: true });
}
```

- 일반 로그인은 15분 접근 토큰을 메모리에만 둔다. 30일 갱신 쿠키는 브라우저가 관리한다. 접근 만료 때 `adminRefresh({ headers })`를 한 번만 호출하고 같은 쿠키로 동시 갱신하지 않는다. 갱신에는 별도 auth나 본문을 주지 않는다. 401로 갱신도 실패하면 해당 세션을 정리한다. 갱신은 센터 8시간·앱 1시간 무활동 기한을 연장하지 않는다.
- 필수 변경은 제한 세션 발급 뒤 10분 안에 끝낸다. 이때 허용하는 다른 동작은 `adminLogout`뿐이다. 일반 변경은 `adminPasswordCheck` → 10분 안에 `adminPassword` 순서다. 429는 Retry-After를 따른다.
- [실제 HTTP 시험](smoke.ts)은 격리 DB에서 임시값을 한 번 사용하고 최초 변경과 일반 재로그인을 거친다. Node 시험에서만 Set-Cookie를 읽어 Cookie로 보낸다. 브라우저에서 직접 읽거나 저장하지 않는다. [서버의 허용 출처와 운영 CLI](../backend/README.md#admin-auth)를 함께 본다.

<a id="v35-app"></a>

**앱 관리자 인증 앱(V35)** · `adminLogin`의 결과는 직원이면 `Access`, 앱 관리자면 `{step,challengeId,expiresAt}`다. `'step' in session`으로 구별한다. [규칙과 오류](../docs/backend/07-api-specification.md#app-admin-otp)는 07에 있다.

```ts
// step이 enroll일 때만 QR을 받는다. 번호는 사용자가 인증 앱을 보고 넣는다.
const { data } = await admin.adminOtpEnroll({ headers, body: { challengeId }, throwOnError: true });
const image = 'data:image/png;base64,' + data.data.qrPng;
const access = await admin.adminOtpVerify({ headers, body: { challengeId, code }, throwOnError: true });
```

- 시도 쿠키는 브라우저가 관리한다. 5분이 지나거나 STATE_CHANGED·OTP_EXPIRED를 받으면 비밀번호부터 다시 한다. INVALID_INPUT이면 같은 `challengeId`로 새 번호를 넣는다.
- 교체는 `adminOtpReplace` → QR → `adminOtpReplaceConfirm`이다. 확인 응답을 잃으면 다시 보내지 말고 `adminOtpStatus`를 읽는다.
- `qrPng`와 번호는 저장하거나 기록하지 않는다. 화면을 떠나거나 끝나면 지운다.
- [계약 시험](smoke.ts)은 실제 순서대로 등록한다. 시험용 인증 앱(`backend`의 `OtpApp`)이 응답의 QR을 읽어 번호를 돌려준다. 번호 확인을 건너뛰는 설정은 없다.

<a id="v36-app"></a>

**앱 관리자 본인 기록(V36)** · `listLoginHistory`와 `listActivityHistory`가 더해졌다. 번호 확인을 마친 앱 관리자만 부르고 본인 기록만 받는다. [값의 뜻](../docs/backend/07-api-specification.md#app-admin-history)은 07에 있다.

```ts
const query = { fromDate, untilDate, centerId, operation };
const first = await admin.listActivityHistory({ auth, query, throwOnError: true });
const rows = first.data.data;
// 200건이면 더 있을 수 있다. 같은 조건에 마지막 eventId를 붙인다.
const next = await admin.listActivityHistory({ auth, query: { ...query, beforeEventId: rows.at(-1)!.eventId }, throwOnError: true });
```

- `centerId`가 null이면 센터 없이 보인다. 이름은 `listStaffCenters`의 지금 이름과 맞춘다.
- 두 조회는 기록에 남지 않으므로 새로 고쳐도 목록이 밀리지 않는다. `outcome`은 로그인 이력에서만 거를 수 있다.
- 회원 SDK는 바뀌지 않았다.

<a id="v37-app"></a>

**푸시 설정과 수신(V37)** · 회원 SDK에 `setPushPreferences`, `readPushDelivery`, `listPendingPushDeliveries`가 더해지고 `getProfile`에 `pushEnabled`와 종류 12개의 `items`가 생겼다. [신호의 모양과 순서](../docs/backend/07-api-specification.md#push)는 07에 있다.

```ts
await member.setPushPreferences({ auth, body: { items: [{ kind: 'announcement', enabled: false }], requestId } });
// 신호를 받으면 참조와 32에서 받은 deviceId로 내용을 받는다. 빈 배열이면 아무것도 표시하지 않는다.
const got = await member.readPushDelivery({ auth, query: { reference: signal.data.reference, deviceId }, throwOnError: true });
// 앱으로 돌아오면 registerDevice보다 먼저 부른다.
const missed = await member.listPendingPushDeliveries({ auth, query: { deviceId }, throwOnError: true });
```

- 표시한 `notificationId`를 기기에 남겨 같은 알림을 두 번 보여 주지 않는다. `pushBefore`가 있으면 그 시각부터 표시하지 않는다.
- X8로 31의 결과를 찾을 때는 보내지 않은 `pushEnabled`나 `items`를 null로 적는다.
- 관리자 SDK는 바뀌지 않았다.

<a id="v38-app"></a>

**공지 수정과 삭제(V38)** · 관리자 SDK에 `updateAnnouncement`(호출 ID `54-update`)와 `deleteAnnouncement`(`54-delete`)가 더해졌다. [규칙](../docs/backend/07-api-specification.md#notices)은 07에 있다.

- `updateAnnouncement`는 게시와 같은 본문 `{title, body, isPinned, requestId}`로 세 값을 모두 바꾼다. `deleteAnnouncement`는 DELETE가 아니라 POST `…/delete`이고 본문은 `{requestId}`다. 둘 다 `{announcementId}`를 준다.
- X8은 `update_announcement`의 `input: {announcementId, title, body, isPinned}`, `delete_announcement`의 `input: {announcementId}`다. `ActivityOperation`은 36개다.
- 두 SDK의 27(`getAnnouncement`, `getCenterAnnouncement`)에 409 `ANNOUNCEMENT_DELETED`가 생겼다. 회원 앱은 “삭제된 공지예요”를 보여 준다. 회원 SDK에서 바뀐 것은 이 오류와 27의 설명뿐이다.
- 지운 공지의 활동 이력에는 `targetId`와 `targetLabel`이 없다. 지운 템플릿과 같다.

<a id="staff-accounts"></a>

### 센터 직원 계정

[계약 13개와 권한 조합](../docs/backend/07-api-specification.md#staff-accounts)을 적용한다. 앱 관리자는 `listStaffCenters`에서 기존 센터를 선택해 `issueHead`로 발급한다. `listStaffAccounts`·`getStaffAccount`는 앱 관리자·최고 관리자만 반환하고 `resetHead`는 최고 관리자 전용 초기화다. 최고 관리자는 자기 센터에서 `listCoaches`·`getCoach`·`issueCoach`·`replaceCoachPermissions`·`resetCoach`·`deactivateCoach`·`reactivateCoach`를 사용한다. V23부터 앱 관리자도 고른 센터에서 같은 7개를 쓴다. `listStaffHistory`는 최고 관리자·앱 관리자와 history_read 코치에게 서로 다른 범위를 반환한다.

`adminCenters`의 권한·버전은 요청 시점 기준이다. 권한 저장과 재활성화에는 확인한 전체 목록을 보내고, 기존 대상의 변경에는 직전 조회의 version을 expectedVersion으로 넣는다. 변경 뒤 대상과 목록을 다시 읽는다. 아래는 처리 중에만 원 요청을 유지하는 발급과 유실 확인의 입력 예다.

```ts
const body = { loginId, requestId: crypto.randomUUID() };
const issue = { auth, path: { centerId }, body };
const lookup = { auth, body: { operation: 'issue_head' as const, centerId,
  requestId: body.requestId, input: { loginId: body.loginId } } };
```

`admin.issueHead(issue)`의 성공 data에서 `'temporaryPassword' in data`일 때만 발급 담당자에게 한 번 표시하고 즉시 폐기한다. URL·로그·브라우저 저장소·문의에 남기지 않는다. 수신이 끊기면 `admin.getCommandResult(lookup)`만 호출한다. DONE과 대상 U를 확인한 뒤 새 초기화를 별도로 확인받는다. 중복 성공과 X8에는 임시값이 없다. UNKNOWN은 같은 R·새 R 모두 재전송하지 않는다. [실제 HTTP 예시](smoke.ts)는 격리 DB의 최초 앱 관리자 로그인부터 최고 관리자·코치 발급과 초기화, 권한 회수 및 이력 조회까지 생성 클라이언트를 사용한다.

<a id="staff-business"></a>

### 관리자 업무와 미구현 범위

[업무별 권한과 반환 키](../docs/backend/07-api-specification.md#staff-business)는 각 요청의 현재 A와 소속, 권한을 기준으로 결정한다. 권한이 바뀌면 로그인은 유지하고 Y3를 다시 읽는다. 허용 밖 필드는 응답에서 생략한다.

- 신청 관리자는 `listJoinRequests`의 requestedAt UTC와 profileVersion을 사용한다. 35의 후보는 기존 회원 프로필을 포함하지 않는다.
- `getCenterMember`는 회원 조회만으로 프로필·예약 title·시작과 종료·상태·출석을 준다. passes·passId는 수강권 조회, classId는 일정 조회, bookingId는 예약 관리가 있어야 존재한다. `getClassRoster`는 명단 권한으로 name을 직접 주며 최고 관리자에게도 passId와 이름 외 개인정보를 주지 않는다. 50의 대기 P는 X5에서 확인한다.
- `adminCancelBooking`은 회원 조회와 예약 관리만으로 가능하다. 선택한 확정 건의 cancelReview와 진입·제출 직전 X5의 같은 B·상태·대조값을 확인한다. 경고가 필요하면 확인받고 warningConfirmed에 true, 없으면 false를 보낸다. noteRequired면 공백 아닌 사유가 필수다. 코치의 X8에는 원래의 bookingId·note(생략 시 null)·cancelReview·warningConfirmed를 넣는다. 생성 타입은 대조값과 확인값을 함께 생략한 최고 관리자 입력도 지원한다. [HTTP 예시](smoke.ts)의 `coachPermissions`는 같은 로그인에서 권한 변경, 허용 필드, 대리 취소와 X8 회수를 대조한다.

X3 신청 목록 → 35 후보와 검토값 → 36 승인 → X4 연결 확인 → 40 종류·41 수업 개설 → 45 발급을 [시험 코드](smoke.ts)에서 확인할 수 있다. X8에서 관리자 변경이 UNKNOWN이면 같은 키·새 키 모두 재전송하지 않는다. 시험에서는 AM1로 로그인한 가상 최고 관리자와 코치를 사용한다.

41과 X8 `create_class`의 `startsAt`·`endsAt`은 오프셋을 포함한 RFC 3339 문자열이다. 소수초는 생략하거나 1~6자리로 쓴다. 예를 들어 `2026-12-24T11:00:00.123456+09:00`을 보냈다면 X8의 `input`에도 그 문자열을 그대로 넣는다. 생성된 Fetch 클라이언트는 문자열의 정밀도를 검사하지 않는다. 호출 전에 계약 밖의 입력을 거절하고 Date 변환이나 자릿수 절삭을 하지 않는다.

현재 [41 서비스](../backend/src/main/java/com/gymapp/booking/BookingService.java)는 UTC 마이크로초로 변환하므로 소수초 7~9자리도 뒷자리가 잘린 채 성공할 수 있다. [X8의 입력 검사](../backend/src/main/resources/db/migration/V10__holds_pass_changes_admin_proxy.sql)는 이 원문을 400 `INVALID_INPUT`으로 거절한다. 두 호출의 공통 지원 범위는 최대 6자리다.

X8의 403은 회원에게 `ACCESS_DENIED` 또는 `SIGNUP_INCOMPLETE`, 관리자에게 `ACCESS_DENIED`다. 공용 명세는 두 코드를 포함하고 각 SDK는 해당 역할의 코드만 노출한다.

[관리자 웹 결정](../docs/admin-web/screen-flows.md#premise) 중 U33은 별도 미확인 목록을 제외한다. U34~41은 지점별 계정, 발급·인계·임시 비밀번호와 권한 관리를 정한다. U42~44는 업무별 정보 범위·선행 권한·이력 최소화를 정한다. [Q-53~60의 이행 제안](../docs/admin-web/backend-requests.md#roles)과 현재 API를 구별한다. 38·47~50·52와 해당 X8은 직원 중 최고 관리자만 허용한다. 앱 관리자는 V22부터 아래 18개를 선택한 센터에서 처리한다.

**앱 관리자의 센터 업무(V22)** · `listStaffCenters`에서 고른 `centerId`를 X3·35·X4·X5·X6과 36~38·40·41·45~52에 그대로 넣는다. Y3는 계속 빈 배열이며 센터를 고르는 별도 호출은 없다.

- `adminDisconnect`·`revokePass`·`changePassEnd`는 `reason`이, `adjustUses`는 기존 `note`가 필수다. `adminCancelBooking`은 종료 전에도 `note`·`cancelReview`·`warningConfirmed`가 모두 필수다. X5의 `noteRequired`도 앱 관리자에게는 항상 true다. 나머지 8개 변경은 사유를 받지 않는다. 직원이 `reason`을 보내면 `INVALID_INPUT`이다.
- 본문 타입은 직원 입력(`reason` 없음)과 앱 관리자 입력(`reason` 필수)의 합이다. 타입만으로 현재 처리자를 구별하지 못하므로 화면은 AM2의 `isAppAdmin`으로 입력을 고른다. 51은 두 처리자의 형태가 같아 앱 관리자의 `note` 필수를 타입이 아닌 설명과 서버가 정한다.
- X8에는 `reason`·`note`를 포함한 원 입력을 보낸다. 현재 자격으로 처리한 결과만 DONE이다. 자격이 회수된 뒤 다시 부여되면 이전 결과는 UNKNOWN이며 재전송하지 않는다. 사유·전후 값·처리자는 어떤 응답에도 없다. [HTTP 예시](smoke.ts)의 `appBusiness`가 고른 센터에서 18개와 X8을 부른다.

<a id="v23-app"></a>

**앱 관리자의 직원 관리(V23)** · 같은 `centerId`로 코치 조회·발급·권한 교체·초기화·비활성화·재활성화와 `listStaffHistory`를 부른다. 최고 관리자 발급 전인 센터에서도 된다.

| 호출 | 앱 관리자의 `reason` |
|---|---|
| `resetHead`, `replaceCoachPermissions`, `resetCoach`, `deactivateCoach` | 필수 |
| `reactivateCoach` | 저장된 권한 집합이 달라질 때만 필수. 같으면 키를 보내지 않는다 |
| `issueHead`, `issueCoach` | 받지 않음 |

최고 관리자는 어디에도 `reason`을 보내지 않는다. 어긋나면 `INVALID_INPUT`이다. X8에는 보낸 `reason`을 그대로 넣는다. [HTTP 예시](smoke.ts)의 `appStaff`가 미발급 센터에서 8개와 X8을 부른다.

**V23에서 호환되지 않는 타입 변경**

| 타입 | 바뀐 점 | 옮기는 방법 |
|---|---|---|
| `HeadResetBody`(새 이름) | `resetHead`의 본문이 `StaffVersionBody`에서 바뀌고 `reason`이 필수다 | 최고 관리자 초기화 화면에 사유 칸을 두고 빈 값을 막는다. 응답 유실 확인용 X8 input에도 같은 `reason`을 넣는다 |
| `StaffHistory` | 행이 `StaffEvent` 합 타입이다. `actorRole`이 추가되고 `actorLoginId`는 직원 처리 행에만 있다 | `row.actorRole === 'app_admin'`이면 ‘앱 관리자’로 표시하고 그 밖에서만 `actorLoginId`를 읽는다 |
| `StaffVersionBody`, `CoachPermissionsBody` | 최고 관리자 형태와 `reason`이 있는 앱 관리자 형태의 합이다. 기존 최고 관리자 호출은 그대로 컴파일된다 | AM2의 `isAppAdmin`으로 사유 칸을 보이고 앱 관리자일 때만 `reason`을 넣는다 |
| X8 `reset_head`의 input | `reason`이 있는 형태와 없는 옛 형태의 합이다 | 새 요청은 `reason`을 넣는다. 옛 형태는 V23 전 요청의 확인에만 쓴다 |

<a id="v24-app"></a>

**앱 관리자의 센터 생성·수정(V24)** · `createCenter`·`editCenter`·`getPlatformCenter`를 쓴다. 최고 관리자와 회원에게는 닫혀 있고 회원 SDK에는 없다.

- 생성은 기본 정보와 예약 설정을 함께, 수정은 기본 정보 다섯 값을 모두 보낸다. `reason`·`centerId`(본문)·`expectedVersion`은 받지 않는다. 글자 수 상한과 정수 범위는 생성 타입이 아니라 [명세](openapi.json)의 `maxLength`·`minimum`에 있다.
- `openBeforeMin > bookBeforeMin`은 명세로 표현하지 못해 서버가 400으로 거절한다.
- 생성 응답을 잃으면 X8에 `create_center`, 원 `requestId`, `input`만 보낸다. `centerId`는 보내지 않는다. DONE의 `result.centerId`가 새 센터다. UNKNOWN이면 재전송하지 않는다.
- `searchCenters`에는 `issueHead`가 성공한 센터만 나온다. 응답 형식은 그대로다. 미발급 센터의 `requestJoin`은 403 `ACCESS_DENIED`다.
- [HTTP 예시](smoke.ts)의 `platformCenters`가 생성부터 발급·검색·신청까지 부른다.

기존 호출의 입력과 응답 타입은 그대로다. 관리자 X8의 요청 합에 두 동작이, 결과 합에 `CenterRef`가 더해졌다.

<a id="v25-app"></a>

**센터 정지·복구(V25)** · 관리자 `suspendCenter`·`resumeCenter`를 쓴다. `getPlatformCenter`에서 읽은 `statusVersion`을 `expectedStatusVersion`으로 보내고 `reason`은 필수다. 회원 SDK에는 이 호출도, 상태 값도 없다.

- 관리자 `listStaffCenters`·`getPlatformCenter`·`adminCenters`에 `centerStatus`·`statusVersion`이 더해졌다. 직원은 `centerStatus`가 `suspended`면 조회와 X8만 된다.
- 회원 응답에는 가능 여부만 더해졌다. `searchCenters`의 `canRequestJoin`, `listMyCenters`의 `active[]` 5개와 `requests[]` 3개, `previewDisconnect`의 `canRequestAgain`, `getClassOptions`의 `canCancelBooking`·`canCancelWait`·`canAutoConfirm`이다. [뜻과 조건](../docs/backend/07-api-specification.md#center-status)은 07에 있다.
- 409 `STATE_CHANGED`가 새로 생긴 호출은 회원 13·14·19, 관리자 40·41·45·47·48이다. 이미 이 오류가 있던 06·20~22·24와 직원의 나머지 변경도 정지 중에는 같은 오류다.
- [HTTP 예시](smoke.ts)의 `suspension`이 정지·재전송·X8·막힌 호출·복구를 부른다.

<a id="v26-app"></a>

**내 정보 조회와 번호 변경 결과(V26)** · 회원 `getProfile`(X2)이 더해졌다. 본인의 `name`·`birthDate`·`gender`·`phone`·`loginMethod`만 있고 회원 ID와 알림 설정은 없다. `phone`은 입력과 달리 `8210` 뒤 8자리다.

- `changePhone`에 409 `PHONE_TAKEN`과 `PHONE_UNCHANGED`가 생겼다. 번호 점유는 더 이상 400 `INVALID_INPUT`이 아니다. `INVALID_INPUT`은 인증번호를 다시 입력하거나 새로 받는 경우다.
- `changePhone`의 응답이 유실되면 `getProfile`의 `phone`을 새 번호와 견준다. [결과별 처리와 확인 순서](../docs/backend/07-api-specification.md#phone-change-result)는 07에 있다.
- [HTTP 예시](smoke.ts)의 가입 흐름이 가입 전 거절, 프로필 수정 뒤 조회, 오입력, 변경, 재전송, 로그아웃 뒤 조회를 부른다. 다른 호출의 입력과 응답, 관리자 SDK는 그대로다.

<a id="v27-app"></a>

**센터 활동 이력(V27)** · 관리자 `listActivities`와 `getActivity`가 더해졌다(Y9). 최고 관리자, `history_read` 코치, 센터를 고른 앱 관리자가 부른다. 정지한 센터에서도 된다.

- `fromDate` 이상 `untilDate` 미만의 한국 날짜이고 최대 93일이다. 넘거나 모르는 질의 키, 빈 `operation`, 열리지 않은 동작은 400 `INVALID_INPUT`이다. 결과가 없으면 `[]`다.
- `actorRole`이 `app_admin`인 행에는 `actorLoginId`가 없다. `targetId`·`targetLabel`은 볼 수 없거나 지금 읽을 수 없으면 키가 없다. 코치에게는 직원 계정 대상이 항상 없다.
- 수강권·홀딩·예약 행의 회원 이름은 `memberName`이다. 회원이 대상인 행은 `targetLabel`이 이름이다.
- `reason`·`before`·`after`는 한 건 조회에만 있고 셋이 함께 있거나 함께 없다. `'reason' in detail` 뒤 `operation`으로 좁히면 전후 값의 타입이 정해진다. 코치 응답에는 세 키가 없다.
- 없는 사건과 다른 센터의 사건은 똑같이 403 `ACCESS_DENIED`다. 기존 `listStaffHistory`의 입력과 응답은 그대로다.

<a id="v28-app"></a>

**관리자 웹 기본 조회(V28)** · 관리자 `listClassTypes`(Y6), `queryMembers`(Y1), `listAdminClasses`(Y2)가 더해졌다. 최고 관리자와 센터를 고른 앱 관리자는 모두 부르고, 코치는 차례로 `pass_read`·`pass_manage`·`class_manage` 중 하나, `member_read`, `schedule_read`가 필요하다. 정지한 센터에서도 된다. 페이지 나누기는 없고 결과가 없으면 빈 배열이다.

- `listClassTypes`는 이름이 같은 종류도 모두 준다. `createdAt`으로 구별한다.
- `queryMembers`는 변경이 아니라 조회이며 `requestId`가 없다. 조건은 본문으로만 보낸다. 전부 생략한 `{}`가 전체 목록이고, 함께 보낸 조건은 모두 맞아야 한다. 빈 문자열이나 빈 배열은 400이므로 입력이 비면 키를 뺀다.
- `phoneDigits`는 하이픈 없는 숫자 1~12자리 **문자열**이다. `010…`과 `8210…` 어느 표기로도 찾고 응답 `phone`은 항상 `8210` 뒤 8자리다. 연결이 끝난 회원은 당시 이름과 번호로 찾고 보여 준다.
- `listAdminClasses`는 `fromDate`·`untilDate` 한 쌍(최대 93일) 또는 `classIds`(1~100개) 중 하나만 보낸다. 타입은 셋 다 선택이지만 섞거나 모두 빼면 400이다. 볼 수 없는 수업 ID가 하나라도 있으면 전체가 403이고 어느 ID인지 알리지 않는다.
- `today`와 `asOf`는 수업이 없어도 항상 있다. `waitingCount`는 취소 마감부터 0이고 `confirmedCount`는 대리 예약으로 정원을 넘을 수 있다.

<a id="v29-app"></a>

**출석과 오늘 현황(V29)** · 관리자 `setAttendance`(53), `getTodaySummary`(Y8), `countJoinRequests`(호출 ID `X3-count`)가 더해졌다.

- `setAttendance`의 본문은 처리자마다 다르다. 직원은 `{attendance,requestId}`, 앱 관리자의 첫 입력은 `expectedAttendance:null`을 더하고, 정정은 읽은 값과 `reason`을 더한다. X8의 `set_attendance` 입력도 같은 형태에 `bookingId`를 더한다.
- 시작 전, 확정이 아닌 예약, 폐강, 같은 값, 읽은 값과 다른 현재 값은 409 `STATE_CHANGED`다. X6을 다시 읽고 새로 확인받는다. 확인 전으로 되돌리는 입력은 없다.
- TypeScript 타입은 `reason`을 빠뜨린 정정을 막지 못한다. 이 경우 서버가 400 `INVALID_INPUT`으로 거절한다.
- `getTodaySummary`는 모든 활성 직원이 부른다. `classes.total`은 폐강을 뺀 수이고 `hidden`은 그 안에 든다. `countJoinRequests`는 신청 관리 권한이 없으면 403이므로 권한을 보고 부른다. 숫자에 `asOf`를 붙이지 않는다.
- `ActivityOperation`에 `set_attendance`가 더해졌다. 앱 관리자의 정정 한 건에는 `before.attendance`와 `after.attendance`가 있다.

<a id="v31-app"></a>

**수업 변경(V31)** · 관리자 `updateClass`(42), `changeCapacity`(43), `cancelClass`(44)가 더해졌다. 결과는 모두 `{classId}`다. [규칙](../docs/backend/07-api-specification.md#class-change)은 07에 있다.

- `updateClass`는 바꿀 항목과 `requestId`만 보낸다. 시작 시각과 예약 오픈·예약 마감·취소 마감·알림 시각은 나누어 보낸다. TypeScript 타입은 함께 보내는 것을 막지 못하고 서버가 400 `INVALID_INPUT`으로 거절한다.
- `changeCapacity`는 `capacity`와 `waitCapacity`를 모두 보낸다. 최고 관리자와 앱 관리자만 쓴다.
- `cancelClass`의 본문은 처리자마다 다르다. 직원은 `{requestId}`, 앱 관리자는 읽은 `expectedConfirmedCount`·`expectedWaitingCount`를 더하고 확정이 1명 이상이면 `reason`도 보낸다. 인원이 달라졌으면 409 `STATE_CHANGED`이므로 X6을 다시 읽는다.
- 40·41·42·45의 이름과 설명에 `maxLength`가 생겼다. X8의 40·41·45 입력에는 상한이 없다. 상한 전에 끝난 요청도 확인할 수 있어야 하기 때문이다.
- `ActivityOperation`은 28개다. 앱 관리자가 확정 예약이 있는 수업을 폐강한 한 건에는 전후 `cancelledAt`·`confirmedCount`·`waitingCount`가 있다.
- 회원 SDK는 바뀌지 않았다. `class_cancelled` 알림 종류는 전부터 있었다.

<a id="v32-app"></a>

**대신 홀딩 신청(V32)** · 관리자 `adminCreateHold`(Y10)가 더해졌다. 본문은 회원의 `createHold`와 같은 `{startsOn, requestedEnd, requestId}`이고 결과는 `{holdId}`다. [규칙](../docs/backend/07-api-specification.md#proxy-hold)은 07에 있다.

- 앱 관리자도 `reason`을 보내지 않는다. 연결이 끝난 회원의 권은 409 `STATE_CHANGED`이므로 X5를 다시 읽는다.
- X8은 `operation: 'admin_create_hold'`, `input: {passId, startsOn, requestedEnd}`다. `ActivityOperation`은 29개다.
- `createClass`(41)의 `title`에 공백이 아닌 글자가 있어야 하고 두 정원은 정수만 받는다. X8의 41 입력에는 제목 조건이 없다. 전에 끝난 요청도 확인할 수 있어야 하기 때문이다.
- 회원 SDK는 바뀌지 않았다. 회원에게는 `pass_changed` 알림이 온다.

<a id="v33-app"></a>

**공지와 알림 읽음(V33)** · 두 SDK가 모두 바뀐다. [규칙](../docs/backend/07-api-specification.md#notices)은 07에 있다.

| SDK | 새 함수 |
|---|---|
| 관리자 | `listCenterAnnouncements`(호출 ID `26-admin`), `getCenterAnnouncement`(`27-admin`), `publishAnnouncement`(54) |
| 회원 | `listAnnouncements`(26), `getAnnouncement`(27), `markRead`(29), `markAllRead`(30) |

- 목록은 고정, 게시 최신순, ID순의 전체 배열이고 본문은 상세에만 있다. 두 SDK의 응답 모양이 같고 게시한 사람은 없다.
- `publishAnnouncement`의 본문은 `{title, body, isPinned, requestId}`로 모두 필수다. 상한 100자·5,000자는 [명세](openapi.json)의 `maxLength`에 있고 타입으로는 막지 못한다. X8은 `publish_announcement`다. `ActivityOperation`은 30개다.
- 회원의 26·27은 `canReadAnnouncements`가 false인 센터에서 409 `STATE_CHANGED`다.
- `markRead`·`markAllRead`의 `centerId`는 본문에 넣고 28과 같은 뜻이다. X8에는 `input`이 아니라 바깥 `centerId`로 보내며, 처음에 뺐으면 null이다.

<a id="v34-app"></a>

**센터 설정과 수업 템플릿(V34)** · 관리자 SDK에만 더해졌다. [규칙](../docs/backend/07-api-specification.md#center-settings)은 07에 있다.

| 함수 | 호출 ID | X8 동작 |
|---|---|---|
| `getCenterSettings`, `updateCenterSettings` | Y7, 39 | `update_center_settings` |
| `listClassTemplates` | TM1 | – |
| `createClassTemplate`, `updateClassTemplate`, `deleteClassTemplate` | TM2~4 | `create_class_template`, `update_class_template`, `delete_class_template` |

- `updateCenterSettings`는 다섯 값을 모두 보낸다. `openBeforeMin`이 `bookBeforeMin`보다 커야 하는 조건과 지금 값과 모두 같으면 안 되는 조건은 타입으로 막지 못하고 서버가 400 `INVALID_INPUT`으로 거절한다.
- `updateClassTemplate`은 `createClassTemplate`과 같은 본문으로 전체를 바꾼다. `instructorName`과 `waitCapacity`만 뺄 수 있고 빼면 null이다. X8의 `input`에는 null로 적는다.
- `deleteClassTemplate`은 DELETE가 아니라 POST `…/delete`이고 본문은 `{requestId}`다.
- `ActivityOperation`은 34개, `Activity.targetType`에는 `classTemplate`이 생겼다. 회원 SDK는 설명 한 줄(30)만 바뀌었다.

U45의 읽기 전용 지원, 지원 연결·유지·해제와 전용 이력, 연결·해제 전용 X8은 구현 전에 폐기했다. 일반 변경의 R과 단건 X8은 유지한다. [V20 이후 목표](../docs/backend/07-api-specification.md#app-admin)는 위 18개와 직원 관리를 포함해 앱 관리자가 전체 센터 목록에서 센터를 직접 선택해 최고 관리자와 같은 업무를 조회·변경하는 것이다. 센터 소속이나 A를 만들지 않고 실제 앱 관리자 계정과 당시 자격, 대상 센터를 기록한다. [정지한 센터에서의 접근 제한과 대기 처리](../docs/backend/07-api-specification.md#center-status)는 V25에서 구현했다. 사유와 전후 값을 보여 주는 이력 상세는 [V27](#v27-app)에서 구현했다. 로그인 시 인증 앱 OTP는 V35, 기록 조회는 V36에서 구현했다.

다른 앱 관리자 초기화, Y1~3·Y6~10 외의 Y 요청은 후속이다. 31, E6·7은 최초 계약에 없었고 V37에서 더했다. W 약관 사이트와 운영·정기 작업은 앱 HTTP 범위 밖이다. 별도 33·X7·E2~5는 Spring 전환으로 없어졌다.

## 2026-12-22 작성 단계 시험

- 기준 `7b5a1840cee5ed5c24298193e8399fbabc439dc0`, Windows, JDK 21, Boot 4.2.1, PostgreSQL 17.12, Node 24.20.0, npm 11.19.0, TypeScript 6.0.3. [springdoc 호환표](https://springdoc.org/#what-is-the-compatibility-matrix-of-springdoc-openapi-with-spring-boot)와 실제 추출로 3.3.0을 확인했다.
- [Hey API](https://heyapi.dev/docs/openapi/typescript/get-started) 0.99.0의 [Fetch](https://heyapi.dev/docs/openapi/typescript/clients/fetch)를 고정했다. 로컬 OpenAPI 3.1 최소 예제에서 날짜 문자열과 null, 200·400 봉투를 보존했다. 같은 예제에서 [OpenAPI Generator typescript-fetch](https://openapi-generator.tech/docs/generators/typescript-fetch/) 7.28.0 기본 설정은 날짜를 Date로 바꾸고 Null 모델 누락으로 TS2307이 발생했다.
- 위 설치와 `npm run generate`, `npm run typecheck`, `npm test`를 실행했다. 명세와 32개 생성 파일이 일치했다. 임시 복사본에서 명세·관리자 SDK를 수정하고 회원 index 파일을 빼자 대조가 세 경로를 모두 보고하고 실패했다.
- 생성 클라이언트로 HTTP 112회, 56개 호출별 성공과 400·401·403·409·429·503을 확인했다. JSON 요청 본문과 각 응답을 명세에 대조했다. 정원 1명에서 두 번째 예약의 CLASS_FULL, 대기 뒤 첫 회원 취소와 X8 DONE, 두 번째 회원의 같은 예약 ID 승격, 잔여 3·0회와 취소 가능 0회, 취소·승격 알림 각 한 건도 확인했다.
- 일반 Gradle 회귀 264건에서 실패·오류·건너뜀이 각각 0건이었다. 동시 예약 T06은 기존 회귀에서 확인한다. `bootJar` 안의 springdoc·Swagger·계약 시험 클래스는 0개였다. 모든 오류 조합과 500 강제 주입, Expo 실기기·Vite 브라우저, 실제 SMS·푸시·운영 배포는 이 시험에 포함하지 않았다.

### 같은 날 수정 후 회귀

두 SDK의 HTTP 요청은 총 117회다. [계약 시험](smoke.ts)은 41과 X8에서 시작·종료 시각 각각에 대해 소수초 생략과 1·6자리 허용, 7·9자리 제외를 검사한다. 소수초를 생략한 수업과 6자리인 수업을 실제로 개설하고 원 입력을 그대로 보낸 X8에서 각각 같은 `classId`와 DONE을 확인했다. 회원 가입 미완료와 관리자 타 센터 조회의 403을 대조하고 [타입 시험](types.test.ts)에서 역할별 403 코드 집합을 고정했다.

### 순서 6 관리자 인증 시험 (2026-12-22)

`npm ci --ignore-scripts`, `npm run generate`, `npm run typecheck`, `npm test`를 실행했다. 32개 생성 파일과 명세가 일치했고 회원 38개·관리자 27개(공통 X8 포함)를 사용해 129회 HTTP 요청으로 64개 호출의 성공과 400·401·403·409·429·503을 확인했다. 브라우저의 실제 쿠키 보관과 배포 환경은 12단계에서 확인한다. 기존 잠금 파일 기준 설치에서 npm은 의존성 취약점 6건(보통 1·높음 2·심각 3)을 보고했다. 이번 변경에서 버전은 유지했다.

### 순서 6 센터 직원 계정 (V19)

`npm run generate`, `npm run typecheck`, `npm test`로 OpenAPI와 생성 파일 32개를 대조했다. 회원 38개와 관리자 40개에서 공용 X8을 포함한 전체 77개 호출을 PostgreSQL 17과 Spring에 연결했다. HTTP 157회에서 성공과 400·401·403·409·429·503을 확인했다.

### V20 업무 권한 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`, `npm test`로 양 SDK를 재생성하고 strict 타입과 OpenAPI·생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 회원 38개·관리자 40개(공용 X8 포함)로 HTTP 176회, 총 77개 호출의 성공과 400·401·403·409·429·503을 확인했다.

51 수정 후에는 최고 관리자가 두 키를 생략한 취소의 X8 복구를 추가해 HTTP 177회로 같은 77개 호출을 확인했다. 51과 X8의 요청 명세가 대조·경고 키의 명시적 null 3가지와 숫자·불리언 사유 2가지를 모두 거절하는지도 검사했다.

### V22 앱 관리자 센터 업무 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`, `npm test`로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 259회로 전체 77개 호출의 성공과 400·401·403·409·429·503을 확인했다. 앱 관리자 토큰으로 최고 관리자 미발급 센터의 업무 18개와 변경 13개의 X8, 사유 누락, 센터 불일치, 없는 센터의 거절을 확인했다.

### V23 앱 관리자 직원 관리 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 301회로 전체 77개 호출의 성공과 400·401·403·409·429·503을 확인했다. 앱 관리자 토큰으로 최고 관리자 미발급 센터의 직원 관리 8개와 변경 5개의 X8, 사유 누락과 불필요한 사유, 다른 센터의 코치, 이력의 처리자 표시를 확인했다.

### V24 앱 관리자 센터 생성·수정 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 323회로 전체 80개 호출의 성공과 400·401·403·409·429·503을 확인했다. 센터 생성·재전송·X8·수정, 최고 관리자 발급 전후의 회원 검색과 신청, 최고 관리자의 접근 거절을 확인했다.

### V25 센터 정지·복구 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 341회로 전체 82개 호출의 성공과 400·401·403·409·429·503을 확인했다. 정지·재전송·X8·복구와 정지 중 직원·회원의 거절, 기능별 가능 여부를 확인했고 회원 SDK에 상태 값과 정지 호출이 없음을 생성 때 검사한다.

### V26 내 정보 조회와 번호 변경 결과 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 347회로 전체 83개 호출의 성공과 400·401·403·409·429·503을 확인했다. 관리자 생성 파일은 바뀌지 않았다.

### V27 센터 활동 이력 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 409회로 전체 85개 호출의 성공과 400·401·403·409·429·503을 확인했다. 두 센터의 모든 이력 행을 목록과 한 건으로 읽어 대조했다. 회원 생성 파일은 바뀌지 않았다.

### V28 관리자 웹 기본 조회 시험 (2026-12-22)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 430회로 전체 88개 호출의 성공과 400·401·403·409·429·503을 확인했다. 회원 목록은 X5, 수업 인원은 X6과 대조했다. 회원 생성 파일은 바뀌지 않았다.

### V29 출석과 오늘 현황 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 463회로 전체 91개 호출의 성공과 400·401·403·409·429·503을 확인했다. 오늘 현황은 Y2·X6, 승인 대기 건수는 X3과 대조했다. 회원 생성 파일은 바뀌지 않았다.

### V31 수업 변경 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 487회로 전체 94개 호출의 성공과 400·401·403·409·429·503을 확인했다. 폐강 알림은 회원의 알림 내역으로 확인했다. 회원 생성 파일은 바뀌지 않았다.

### V32 대신 홀딩 신청 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 497회로 전체 95개 호출의 성공과 400·401·403·409·429·503을 확인했다. 대신 신청 알림은 회원의 알림 내역으로 확인했다. 회원 생성 파일은 바뀌지 않았다.

### V33 공지와 알림 읽음 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회로 OpenAPI와 생성 파일 32개를 대조했다. 격리 PostgreSQL 17과 Spring에서 HTTP 519회로 전체 102개 호출의 성공과 400·401·403·409·429·503을 확인했다. 관리자와 회원이 같은 공지를 같은 모양으로 읽는지, 29·30 뒤 28과 09가 맞는지 확인했다.

### V34 센터 설정과 수업 템플릿 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회가 통과했다. 매번 HTTP 552회로 108개 호출의 성공과 400·401·403·409·429·503을 확인했다. `backend`의 전체 시험 657건도 모두 통과했다. 독립 검증 전의 작성 결과다.

### V35 앱 관리자 인증 앱 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회가 통과했다. 매번 HTTP 568회로 114개 호출의 성공과 400·401·403·409·429·503을 확인했다. `backend`의 전체 시험 685건도 모두 통과했다. 독립 검증 전의 작성 결과다.

### V36 앱 관리자 본인 기록 시험 (2026-12-23)

`npm run generate`와 `npm run typecheck`가 통과했다. `npm test`는 첫 회에 새 시험의 건수 가정이 틀려 실패했고, 시험을 고친 뒤 연속 3회 통과했다. 매번 HTTP 582회로 116개 호출의 성공과 400·401·403·409·429·503을 확인했다. `backend`의 전체 시험 701건도 모두 통과했다. 독립 검증 전의 작성 결과다.

### V37 푸시 설정과 수신 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회가 통과했다. 매번 HTTP 590회로 119개 호출의 성공과 400·401·403·409·429·503을 확인했다. 계약 시험의 E6·E7은 빈 배열만 확인하고, 내용이 있는 응답은 `backend`의 `PushReadIntegrationTest`가 확인한다. `backend`의 전체 시험 745건도 모두 통과했다. 독립 검증 전의 작성 결과다.

### V38 공지 수정과 삭제 시험 (2026-12-23)

`npm run generate`, `npm run typecheck`와 `npm test` 연속 3회가 통과했다. 매번 HTTP 608회로 121개 호출의 성공과 400·401·403·409·429·503을 확인했다. `backend`의 전체 시험은 783건 가운데 782건이 통과했다. 실패 한 건은 [8단계 기록](../docs/plan/stages/08-backend.md#v38-app)에 있다. 독립 검증 전의 작성 결과다.

### V39 8단계 마무리 시험 (2026-12-23)

응답과 입력 키는 바뀌지 않았고 AM4·39·44의 설명만 바뀌었다. `npm run generate`, `npm run typecheck`와 `npm test` 연속 3회가 통과했다. 매번 HTTP 608회로 121개 호출의 성공과 400·401·403·409·429·503을 확인했다. `backend`의 전체 시험 790건도 모두 통과했다. 독립 검증 통과(2026-12-23), main 병합 e77b896.
