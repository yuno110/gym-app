# 단계 7 · 앱 관리자 고유 업무와 계정

[구현계획](../implementation-plan.md) · 앞 [단계 6](stage-6-staff-status.md) · 다음 [단계 8](stage-8-final-check.md)

앱 관리자 한 명만 쓰는 화면과, 로그인한 본인의 비밀번호·인증 앱·기록을 만든다. 쓰는 사람이 적고 그동안 스크립트로 대신할 수 있어 뒤에 둔다. 순서는 [확정]이다([결정 P-2](../implementation-plan.md#decisions)). 새 센터를 화면으로 여는 것은 이 단계부터 된다.

## 목표와 결과

- **사용자에게 보이는 결과** · 센터를 만들고, 최고 관리자 계정을 발급하고, 기본 정보를 고치고, 센터를 정지·복구한다. 누구나 자기 비밀번호를 바꾼다. 앱 관리자는 휴대폰을 바꿨을 때 인증 앱을 다시 등록하고 자기 기록을 본다.
- **시작 조건** · 단계 6의 구현과 검증이 끝났다. 사용자의 화면 확인은 기다리지 않고, 확인할 것을 모아 두었다가 나중에 본다. 임시 비밀번호 창(6-1), 예약 규칙 다섯 칸(6-3), 행위 이름표(6-5)를 다시 쓴다.
- **완성하는 화면** · AW-71, AW-72, AW-73, AW-74, AW-75, AW-76, AW-04의 나머지
- **제외** · 앱 관리자 추가와 다른 앱 관리자 초기화, 센터 삭제, 약관 게시와 앱 버전의 실제 기능(자리만, 작업 1-4).

## 작업 목록

| 번호 | 작업 | 선행 | 화면 |
|---|---|---|---|
| [7-1](#t7-1) | 센터 상세, 정지와 복구 | 1-5, 3-1 | AW-72 |
| [7-2](#t7-2) | 센터 생성과 기본 정보 수정 | 7-1, 6-3 | AW-71, AW-73 |
| [7-3](#t7-3) | 관리자 계정 목록·상세, 발급, 초기화 | 7-1, 6-1 | AW-74, AW-75, AW-76 |
| [7-4](#t7-4) | 비밀번호 변경 | 1-4, 3-1 | AW-04 |
| [7-5](#t7-5) | 인증 앱 다시 등록 | 7-4 | AW-04 |
| [7-6](#t7-6) | 로그인 및 활동 기록 | 6-5, 1-5 | AW-04 |
| [7-7](#t7-7) | 실제 서버로 처음부터 끝까지 | 7-1~7-6 | 위 전부 |

센터·계정(7-1~7-3)과 내 계정(7-4~7-6)은 나란히 할 수 있다.

7-1~7-3의 변경은 모두 앱 관리자만 부른다. 공통 오류의 뜻은 [AP 2.3절](../screen-specs-app-admin.md#admin-errors)에 있고 아래에 필요한 것을 옮겼다.

<a id="t7-1"></a>

## 7-1 AW-72 센터 상세, 정지와 복구

**상태** · 구현했다(2026-12-25). 독립 검증과 실제 서버 확인(7-7)이 남았다.

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-2-centers.html](../flows/flow-2-centers.html)의 `detail`로 시작하는 셋, `unissued`, `suspended`, `suspend`와 `suspend-`로 시작하는 다섯, `resume`, `resume-unknown`([목록](../flows/README.md#2-센터-목록상세)) | |
| 문구 | [2 센터 목록·상세](../flows/temp-phrases.md#2-센터-목록상세) | |
| 명세 | [AP 3.2절](../screen-specs-app-admin.md#aw-72) | 정지 확인창이 알릴 것이 길다 |

**만들 파일** · `src/features/platform/centers/CenterDetail.tsx`, `CenterStateDialog.tsx`

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `getPlatformCenter` | GET `/platform/centers/{centerId}` | 기본 정보 다섯, `headIssued`, `centerStatus`, `statusVersion` |
| `listStaffAccounts` | GET `/platform/accounts` | 이 센터의 최고 관리자(`role: 'head'`, 같은 `centerId`) 찾기 |
| `suspendCenter` | POST `/platform/centers/{centerId}/suspend` | `expectedStatusVersion`, `reason`, `requestId` → `centerId` |
| `resumeCenter` | POST `/platform/centers/{centerId}/resume` | 같음 |

- 목록에서 받은 값을 믿지 않고 상세로 다시 그린다. PC는 목록 옆, 휴대폰은 새 화면이다.
- `headIssued`와 계정 목록이 서로 맞을 때만 최고 관리자 줄을 계정 상세로 잇는다. 어긋나거나 한쪽을 읽지 못하면 그 항목만 다시 읽기를 두고 발급과 초기화로 가지 않게 한다.
- 정지 확인창은 직원은 조회만, 회원이 할 수 있는 일과 없는 일, 대기의 처리, 수강권 기간, 앱 관리자는 그대로라는 것을 알린다. 최고 관리자 발급 전 센터면 검색 안내를 뺀다(`suspend-unissued`). 회원에게 정지라는 말과 이유는 가지 않는다.
- `STATE_CHANGED`는 다른 곳에서 먼저 바꿨거나 이미 그 상태다. 상세를 다시 읽고 새로 확인받는다. 결과 모름이면 다시 보내지 않고 상세로 지금 상태만 보인다.
- X8의 `operation`은 `suspend_center`, `resume_center`, `centerId`는 원 센터, `input`은 `expectedStatusVersion`, `reason`이다.
- 끝나면 센터 목록과 상세, 상단 바의 정지 표시를 함께 갱신한다. 단계 1에서 비워 둔 상세 자리를 채운다.

**역할·정지·폭** · 앱 관리자만 쓴다. 휴대폰은 한 열이고 확인창은 화면 전체다.

**완료 기준** · 상태 13개가 나온다. 빈 사유와 공백 사유가 막힌다. 선택 중인 센터를 정지하면 상단 바 표시가 바로 바뀐다.

**시험** · Vitest: 발급 여부와 계정 목록의 대조. Playwright: 미발급 센터, 이미 정지됨, 결과 모름, 지금 고른 센터의 정지.

**구현하며 정한 것** · 문구는 [temp-phrases](../flows/temp-phrases.md#센터-상세와-정지복구에서-읽지-못했거나-처리하지-못함-aw-72)에 있다.

- 정지와 복구의 결과를 모르면 그 동작을 막는다. 다시 읽은 `statusVersion`이 보낸 것보다 오르면 앞에 보낸 것은 더는 처리될 수 없으므로 지금 상태에서 할 수 있는 일을 연다. 그대로면 계속 막는다.
- 센터 밖에서 하는 변경(생성, 수정, 정지, 복구, 최고 관리자 발급·초기화)은 고른 센터와 상관없으므로, 처리 중에 다른 센터로 들어가거나 나가도 끝난 것을 알아듣는다. 공통 부품 `command-store`의 `sameScope`가 이 여섯을 가른다.
- 끝나면 고른 센터일 때만 상단 바의 정지 표시를 바꾼다. 버전을 함께 적어 두어, 늦게 안 결과가 그 뒤의 상태를 되돌리지 않는다. 보는 화면이 없는 센터 목록은 지워, 전환 목록을 열 때 앞의 상태가 되살아나지 않게 한다.
- 정지하는 중에 상태가 먼저 바뀌어 보이면 복구도 막고 까닭을 적는다 [제안].
- `headIssued`와 계정 목록이 어긋나면 머리의 "최고 관리자 발급됨"도 감춘다. 어느 쪽이 맞는지 모르기 때문이다 [제안].
- 최고 관리자 아이디의 링크와 "최고 관리자 계정 생성" 버튼은 `menu.ts`에서 계정 목록과 최고 관리자 계정 생성을 켜면(7-3) 저절로 나온다. 그 전에는 글만 보인다. 발급 화면에는 `?centerId=`로 센터를 준다.
- 빈 기본 정보는 "비어 있어요"라고 적는다 [제안]. 서버는 이름 말고는 빈 글을 받는다.
- 창을 닫은 뒤 초점은, 처리했거나 거절되거나 결과를 모를 때 상세의 제목으로 간다. 여는 버튼이 다른 버튼으로 바뀌거나 막히기 때문이다. 그냥 닫으면 여는 버튼으로 간다.
- 권한으로 거절되면 본인부터 다시 확인하고 센터 목록에서 처리하지 않았다고 알린다. 앱 관리자가 아니게 됐으면 그 계정의 첫 화면으로 간다.

**사용자에게 물을 것** · 정지 확인창의 문구는 서버가 하는 일과 한 줄씩 견줘 모두 맞았다. 다만 말하지 않는 것이 셋 있다. 문구는 바꾸지 않았다. ① 정지 중에도 이미 잡힌 수업의 시작 전 알림은 회원에게 간다. ② 복구할 때 조건이 맞지 않게 된 대기는 끝나고 대기 종료 알림이 간다. ③ 복구로 확정된 대기자는 횟수가 차감되고 알림을 받는다. 권하는 글은 정지에 "이미 잡힌 수업의 시작 전 알림은 그대로 가요.", 복구에 "확정된 회원은 횟수가 차감되고 알림을 받아요. 예약할 수 없게 된 대기는 끝나고 대기 종료 알림이 가요."다 [제안].

<a id="t7-2"></a>

## 7-2 AW-71 센터 생성, AW-73 기본 정보 수정

**상태** · 구현했다(2026-12-25). 독립 검증과 실제 서버 확인(7-7)이 남았다.

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-14-center-form.html](../flows/flow-14-center-form.html)([목록](../flows/README.md#14-센터-생성수정)) |
| 문구 | [AW-71](../flows/temp-phrases.md#센터-생성-aw-71), [AW-73](../flows/temp-phrases.md#센터-기본-정보-수정-aw-73), [예약 규칙과 센터 생성](../flows/temp-phrases.md#예약-규칙과-센터-생성) |
| 명세 | [AP 3.3절](../screen-specs-app-admin.md#aw-71), [AP 3.4절](../screen-specs-app-admin.md#aw-73) |

**만들 파일** · `src/features/platform/centers/CenterNewPage.tsx`, `CenterEditPage.tsx`, `center-form.ts`

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `createCenter` | POST `/platform/centers` | 기본 정보 다섯, 예약 규칙 다섯, `requestId` → `centerId` |
| `editCenter` | PUT `/platform/centers/{centerId}` | 기본 정보 다섯 **모두**, `requestId` → `centerId` |

| 칸 | 키 | 상한 |
|---|---|---|
| 센터 이름 | `name` | 100자. 공백뿐이면 서버도 거절 |
| 주소 | `address` | 200자 |
| 전화 | `phone` | 50자. 꼴은 검사하지 않는다 |
| 운영 시간 | `openingHours` | 500자 |
| 소개 | `description` | 2,000자 |

- **다섯 칸은 모두 필수다.** 하나라도 비었으면 막고 그 칸에 알린다. 서버는 이름 말고는 빈 글을 받으므로 화면이 막지 않으면 주소나 전화가 빈 센터가 생긴다. 이름은 공백뿐이어도 막는다. 앞뒤 공백은 지우지 않고 보낸다.
- 예약 규칙 다섯 칸은 6-3의 `RuleFields`를 쓴다. 미리 채우지 않는다. 생성은 **예외 없이** 최대 1년이다.
- 같은 이름의 센터가 있으면 칸을 벗어날 때 알리기만 한다.
- 수정에서 바꾼 칸이 없으면 저장을 막는다.
- 수정은 확인창을 열 때 상세를 다시 읽어 그사이 바뀌었으면 알리고 고친 값은 남긴다(`edit-drift`). 고치지 않은 칸이라도 상한을 넘으면 저장을 막고 그 칸에 알린다.
- 둘 다 사유와 버전을 보내지 않는다. 보내면 `INVALID_INPUT`이다. 없는 센터도 `INVALID_INPUT`이다. 원인을 단정하지 않고 다시 읽는다. 이 두 호출에는 `STATE_CHANGED`가 없다.
- **생성의 결과 확인** · X8에 `create_center`를 `centerId: null`로, 원 입력 열 값을 넣어 묻는다. DONE이면 받은 `centerId`로 상세를 연다. UNKNOWN이면 다시 만들지 않는다. **이름이 같은 생성만** 막고 다른 이름의 센터는 만들 수 있다. 같은 이름과 주소가 목록에 보여도 성공이라고 말하지 않는다. 수정은 `edit_center`, 원 센터, 다섯 값이다.
- 생성이 끝나면 상세로 가서 다음 할 일(최고 관리자 발급)을 보인다.

**역할·정지·폭** · 앱 관리자만 쓴다. 정지한 센터도 고칠 수 있다. 생성은 PC에서 기본 정보와 예약 규칙을 두 열로, 휴대폰에서 한 열로 두고 버튼을 아래 고정한다.

**완료 기준** · 상태 16개가 나온다. 결과 모름 뒤 같은 이름의 생성은 막혀 있고 이름을 바꾸면 풀린다. 다섯 칸을 하나씩 비운 다섯 경우가 모두 막힌다. 수정에서 바꾼 칸이 없으면 저장이 막힌다. 서버의 상한과 화면의 상한이 같다(각 상한과 상한+1).

**시험** · Vitest: 상한 경계, 코드 포인트, 본문. Playwright: 같은 이름, 그사이 바뀜, 상한을 넘은 기존 값, X8로 받은 센터 열기.

**구현하며 정한 것** · 문구는 [temp-phrases](../flows/temp-phrases.md#센터를-만들거나-고치지-못함-aw-71-aw-73)에 있다.

- 생성의 결과를 모르면 앞뒤 공백을 뺀 이름이 같은 생성을 막는다. 주소를 바꾸거나 나갔다 와도 막혀 있고, 새로고침하면 풀린다. 목록에 같은 이름이 보여도 만들어졌다고 하지 않는다.
- 결과를 모르던 생성이 끝난 것을 나중에 알면 결과 알림으로 알리고 막힘이 풀린다. 이때 같은 이름의 센터가 목록에 있으므로 이름 칸 아래에 같은 이름 알림이 나온다. 적던 것은 그대로 둔다.
- 같은 이름은 칸을 한 번 벗어난 뒤부터 알리고, 그 뒤에는 고치는 대로 따라간다. 센터 목록을 읽지 못했으면 알리지 않을 뿐 만들 수 있다.
- 생성의 예약 규칙은 저장된 값이 없으므로 줄마다 현재값을 두는 `RuleFields` 대신 같은 파일의 `NewRuleFields`가 다른 칸과 같은 모양으로 그린다. 이름, 뜻, 검사, 풀이는 `rules-form.ts`의 것 그대로다.
- 수정의 칸은 화면을 열고 새로 읽은 값으로만 연다. 현재값이 바뀌면 고친 칸은 남기고 고치지 않은 칸은 새 현재값을 따른다. 저장하는 중에 나갔다 돌아오면 그 저장이 끝난 뒤에 읽은 값으로 연다. 예약 규칙(6-3)과 같다.
- 저장된 줄바꿈이 `\r\n`이면 칸에서는 `\n`이 된다. 줄바꿈의 꼴만 다른 것은 바꾼 것으로 보지 않고 저장된 그대로 보낸다.
- 확인창을 연 뒤에 다른 관리자가 바꾼 것은 서버가 막아 주지 않는다. 예약 규칙과 같은 말로 지금 저장하는 다섯 값이 남는다고 알린다 [제안].
- 적은 값이 새 현재값과 같아져 저장할 것이 없으면 "바꾼 내용이 없어요."라고 한다 [제안].
- 수정의 결과를 모르면 저장을 막고 고친 값을 남긴다. 버전이 없어 다시 읽어도 처리됐는지 가릴 수 없으므로 새로고침할 때까지 막는다. 이때의 다시 읽기는 묻지 않고 현재값만 새로 읽는다.
- 저장이 끝나면 저장한 값을 바로 현재값으로 삼고 다시 읽는다. 고른 센터면 상단 바의 이름도 바로 바꾼다.

<a id="t7-3"></a>

## 7-3 AW-74 목록, AW-75 발급, AW-76 상세와 초기화

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-15-accounts.html](../flows/flow-15-accounts.html)([목록](../flows/README.md#15-관리자-계정)) |
| 문구 | [AW-74](../flows/temp-phrases.md#관리자-계정-목록-aw-74), [AW-75](../flows/temp-phrases.md#최고-관리자-계정-생성-aw-75), [AW-76](../flows/temp-phrases.md#계정-상세-aw-76) |
| 명세 | [AP 3.5절](../screen-specs-app-admin.md#aw-74), [3.6절](../screen-specs-app-admin.md#aw-76), [3.7절](../screen-specs-app-admin.md#aw-75) |

**만들 파일** · `src/features/platform/accounts/AccountsPage.tsx`, `AccountDetail.tsx`, `HeadNewPage.tsx`, `accounts-queries.ts`

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `listStaffAccounts` | GET `/platform/accounts` | `accountId`, `loginId`, `role`(`head`/`app_admin`), `centerId`, `version`. 앱 관리자는 뒤의 둘이 null. 코치는 없다 |
| `getStaffAccount` | GET `/platform/accounts/{accountId}` | 같은 값 한 건 |
| `issueHead` | POST `/platform/centers/{centerId}/head` | `loginId`, `requestId`. 사유 없음 |
| `resetHead` | POST `/platform/accounts/{accountId}/reset` | `expectedVersion`, `reason`, `requestId` |

- 목록에는 센터 이름이 없다. `listStaffCenters`와 `centerId`로 맞춘다. 못 맞추면 이름을 확인하지 못했다고 한다.
- 내 계정은 `adminMe`의 `accountId`로 가른다. 내 계정과 앱 관리자 계정에는 초기화 버튼이 없다. 본인 확인을 하지 못했으면 초기화를 막는다.
- 발급은 `headIssued`가 false인 센터만 고른다. 확인창에서 센터와 다듬은 아이디를 보이고, 발급하면 회원 앱 검색에 보이기 시작한다고 알린다.
- 발급과 초기화의 임시 비밀번호는 6-1의 창을 쓴다. 닫은 뒤 센터·계정 목록을 다시 읽어 센터, 계정, 아이디가 맞는지 본다.
- 발급의 `STATE_CHANGED`는 아이디 중복이거나 이미 최고 관리자가 있는 것이다. 센터와 계정 목록을 다시 읽어 `new-taken`과 `new-issued`로 가른다. 초기화의 `STATE_CHANGED`는 버전이 달라진 것이다. 코치나 없는 계정, 자기 자신은 `INVALID_INPUT`이다.
- 발급 결과를 모르는 동안 그 센터의 최고 관리자 계정은 초기화도 막는다(`detail-issue-unknown`).
- X8은 `issue_head`가 원 센터와 `{loginId}`, `reset_head`가 `centerId: null`과 `{accountId, expectedVersion, reason}`이다. DONE이어도 임시 비밀번호는 오지 않는다.

**역할·정지·폭** · 앱 관리자만 쓴다. PC는 목록 옆에 상세, 휴대폰은 카드와 새 화면이다. 생성은 가운데 한 덩어리이고 휴대폰은 버튼을 아래 고정한다.

**완료 기준** · 상태 25개가 나온다. 임시 비밀번호의 보관 시험(6-1)을 이 화면에서도 돌린다.

**시험** · Vitest: 이름 맞추기, 중복과 이미 발급의 구별. Playwright: 센터 상세에서 들어오기, 내 계정, 빈 사유, 모든 센터가 발급됨.

<a id="t7-4"></a>

## 7-4 AW-04 비밀번호 변경

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-5-dashboard.html](../flows/flow-5-dashboard.html)의 `password`로 시작하는 다섯. `forgot`은 [작업 1-4](stage-1-frame-login.md#t1-4)에서 만든 것이다 |
| 문구 | [AW-04](../flows/temp-phrases.md#계정-메뉴-aw-04) |
| 명세 | [AS 2.2절](../screen-specs-account-settings.md#aw-04) |

**만들 파일** · `src/features/account/PasswordDialog.tsx`

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `adminPasswordCheck` | POST `/auth/password-check` | 지금 비밀번호 |
| `adminPassword` | PUT `/auth/password` | 새 비밀번호. 확인한 뒤 10분 안 |

- 한 번 누르면 두 호출을 차례로 보낸다. 첫 호출이 실패하면 둘째를 보내지 않는다. 둘 다 자동으로 다시 보내지 않고 X8도 없다.
- 새 비밀번호 규칙은 1-3의 `password-rule.ts`를 쓴다. 지금 비밀번호와 같으면 화면이 막는다.
- 지금 비밀번호가 틀리면 그 칸만 비운다. 세션마다 5회면 `LOGIN_LOCKED`다. 로그인의 실패와 따로 센다. `REAUTH_REQUIRED`면 지금 비밀번호부터 다시 받는다. `PASSWORD_REUSED`면 다른 비밀번호를 받는다.
- 성공하면 지금 세션만 남고 다른 기기는 로그아웃된다.
- 둘째 호출의 응답을 받지 못하면 바뀌었다고도 아니라고도 말하지 않는다(`password-unknown`).
- 입력하다 닫아도 묻지 않고 지운다. 처리 중에는 닫지 않는다. 정지 센터에서도 된다.
- PC는 가운데 창, 휴대폰은 화면 전체다.

**역할·정지·폭** · 직원과 앱 관리자가 같다.

**완료 기준** · 다섯 상태가 나온다. 비밀번호가 캐시와 로그에 없다.

**시험** · Vitest: 두 호출의 갈래. Playwright: 틀림, 잠김, 재확인 만료, 응답 끊김, 닫으면 값이 지워짐.

<a id="t7-5"></a>

## 7-5 AW-04 인증 앱 다시 등록(앱 관리자만)

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-5-dashboard.html](../flows/flow-5-dashboard.html)의 `otp`로 시작하는 여덟 | |
| 명세 | [AS 2.2절의 OTP 다시 등록 창](../screen-specs-account-settings.md#aw-04), [잠금과 대기](../screen-specs-account-settings.md#otp-lock) | 완료 응답을 잃었을 때의 판정 |

**만들 파일** · `src/features/account/OtpReplaceDialog.tsx`, `otp-replace-state.ts`

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `adminOtpReplace` | POST `/auth/otp/replacements` | `password` → `replacementId`, `qrPng`, `expiresAt`, `version` |
| `adminOtpReplaceConfirm` | POST `/auth/otp/replacements/confirm` | `replacementId`, `expectedVersion`(받은 `version`), `code` → `state: 'completed'`, `version` |
| `adminOtpReplaceCancel` | POST `/auth/otp/replacements/cancel` | `replacementId` |
| `adminOtpStatus` | GET `/auth/otp/status` | `registered`, `version`, `replacementId`, `state`, `expiresAt` |

- 순서는 지금 비밀번호 → QR → 새 번호 → 완료다. 이전 기기의 번호는 묻지 않는다.
- 아무 호출도 자동으로 다시 보내지 않는다. 창을 닫으면 취소를 한 번 보내고, 실패해도 되풀이하지 않는다(5분 뒤 저절로 무효).
- **확인의 응답을 잃거나 503·500이면** 번호를 다시 보내지 않고 상태를 읽는다. 같은 `replacementId`가 `completed`이고 `version`이 1 늘었을 때만 완료다. `pending`이면 아직이다. 같은 후보가 `cancelled`나 `expired`면 새로 시작할 수 있다. 그 밖에는 단정하지 않는다.
- 상태의 `state`는 가장 최근 교체의 결과라 `completed`만 보고 이번 것이 끝났다고 말하지 않는다. 상태 조회도 활동으로 세므로 되풀이해 읽지 않는다.
- 만료된 후보는 `OTP_EXPIRED`가 아니라 `STATE_CHANGED`다. 상태를 읽어 이미 완료된 후보인지부터 본다.
- 완료되면 지금 세션은 남고 다른 세션은 끝난다. 앞서 한 비밀번호 확인은 지워진다.
- 남은 시간을 세어 보이지 않는다. 시안의 "5분 동안 쓸 수 있어요."만 두고 만료는 서버 응답으로 판정한다 [확정 U99].
- QR, 비밀번호, 번호는 창의 메모리에만 둔다.

**역할·정지·폭** · 앱 관리자만 본다. 창은 휴대폰에서 화면 전체다. 휴대폰에서 열었을 때의 QR 안내는 로그인과 같다.

**완료 기준** · 여덟 상태가 나온다. 판정 함수의 시험에 위 갈래가 모두 있다.

**시험** · Vitest: 상태 판정. Playwright: 틀린 번호, 잠김, 만료, 확인 응답 끊김 뒤 완료와 미완료, 창 닫기.

<a id="t7-6"></a>

## 7-6 AW-04 로그인 및 활동 기록(앱 관리자만)

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-5-dashboard.html](../flows/flow-5-dashboard.html)의 `logs`로 시작하는 다섯 | |
| 문구 | [로그인 및 활동 기록](../flows/temp-phrases.md#로그인-및-활동-기록), [로그인 15가지](../flows/temp-phrases.md#로그인-기록의-이름-15가지), [조회 23가지](../flows/temp-phrases.md#활동-기록에서-조회의-이름-23가지) | 이름표 |
| 명세 | [AS 2.2절](../screen-specs-account-settings.md#aw-04)의 "로그인 및 활동 기록", [이름표](../screen-specs-account-settings.md#log-names) | 센터 칸이 비는 경우 |

**만들 파일** · `src/features/account/RecordsPage.tsx`, `records-queries.ts`, `login-operations.ts`. 이름표는 6-5의 `operations.ts`에 조회 23개를 더한다.

| 함수 | 메서드와 경로 | 조건 |
|---|---|---|
| `listLoginHistory` | GET `/platform/login-history` | `fromDate`, `untilDate`, `outcome?`, `beforeEventId?` |
| `listActivityHistory` | GET `/platform/activity-history` | `fromDate`, `untilDate`, `centerId?`, `operation?`, `beforeEventId?` |

- 처음 기간은 최근 7일이고 "기록 보기"를 눌러 읽는다. 종료일에는 하루를 더해 보낸다. 기간 상한은 없다. 고르지 않은 조건은 키를 뺀다.
- 200건이 오면 "이전 기록 더 보기"를 두고 마지막 `eventId`를 `beforeEventId`로 보낸다. 조건을 바꾸면 처음부터다. 전체 건수를 말하지 않는다.
- 이어 보기의 `INVALID_INPUT`은 이어 볼 위치가 사라진 것일 수 있으니 처음부터 다시 읽게 한다(시안에 없는 상태). 503이면 이미 보인 줄을 남긴다.
- 활동 기록의 "성공"은 처리됐다는 뜻이지 바뀌었다는 뜻이 아니다. "변경 완료" 같은 말로 바꾸지 않는다. 같은 줄이 이어져도 묶지 않는다.
- 센터 이름은 `listStaffCenters`로 맞춘다. `centerId`가 null이면 비운다.
- 자동으로 다시 읽지 않는다. 앱 관리자가 아니면 메뉴도 없다.

**역할·정지·폭** · 앱 관리자만 본다. 센터를 고르기 전과 뒤 모두 계정 메뉴에서 연다. 휴대폰은 한 줄이 카드 한 장이다.

**완료 기준** · 다섯 상태와 이어 보기 거절이 나온다. 59개 활동과 15개 로그인 이름이 `Record` 타입으로 빠짐없이 있다. 200건, 199건, 정확히 400건의 이어 보기를 시험했다.

**시험** · Vitest: 기간 계산, 이어 보기 끝 판정, 이름표. Playwright: 두 기록 바꾸기, 이어 보기 실패와 거절, 센터 이름을 못 맞춤.

<a id="t7-7"></a>

## 7-7 실제 서버로 처음부터 끝까지

1. 센터를 만들고 최고 관리자를 발급해 그 계정으로 로그인까지 간다([F14](../screen-flows.md#flows)).
2. 기본 정보를 고친다.
3. 센터를 정지한다. 최고 관리자 창에서 조회만 되고 변경이 막히는지, 앱 관리자는 그대로 되는지 본다. 직원이 막힌 뒤 화면이 정지 안내로 바뀌는지 본다. 복구한다.
4. 최고 관리자의 비밀번호를 초기화한다. 열려 있던 창이 로그인으로 가는지 본다.
5. 직원과 앱 관리자로 비밀번호를 바꾼다. 다른 브라우저의 같은 계정이 로그아웃되는지 본다.
6. **인증 앱 다시 등록** · 사용자의 휴대폰이 필요하다. 하기 전에 알리고, 새 등록을 마친 뒤 옛 항목을 지우게 한다. 새 번호로 다시 로그인되는지 본다.
7. 기록 화면에서 위의 일이 남았는지 본다.

## 시험 자료

- **`seedLocal`이 주는 것** · 센터 A와 B, 최고 관리자 둘. 목록과 상세를 볼 때 쓴다. 정지 센터는 없다.
- **더할 것** · 7-7의 1에서 화면으로 만드는 센터와 최고 관리자. 기본 정보 수정, 정지와 복구, 초기화, 직원의 비밀번호 변경은 이 센터나 단계 1의 센터 C로 한다. 정지는 끝나면 복구한다.
- **하지 않는 것** · 센터 A와 B를 정지하거나 `local-head-1`, `local-head-2`의 비밀번호를 바꾸지 않는다. 바꾸면 도구가 수업을 더 채우지 못한다([시험 자료 준비](../implementation-plan.md#testdata)).
- 6번에는 사용자의 휴대폰이 필요하다.

## 위험

- **인증 앱 교체가 중간에 끊김** · 로그인할 수 없게 되면 `admin-bootstrap recover --reset-otp`로 되돌린다([서버 운영 명령](../../../backend/README.md#admin-auth)). 7-7 전에 이 방법이 되는 창을 준비해 둔다.
- **센터 생성은 되돌릴 수 없다.** 결과 모름에서 다시 만들면 같은 센터가 둘이 된다.

## 끝났을 때 사용자에게 보여 줄 것

새 센터를 만들어 최고 관리자에게 넘기는 전체 흐름, 정지했을 때 양쪽 화면의 차이, 비밀번호 변경과 기록.
