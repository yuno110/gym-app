# 단계 5 · 수강권 상세, 수업 수정, 템플릿

[구현계획](../implementation-plan.md) · 앞 [단계 4](stage-4-attendance-notice.md) · 다음 [단계 6](stage-6-staff-status.md)

단계 5~7의 순서는 [확정]이다([결정 P-2](../implementation-plan.md#decisions)). 단계 2~4에서 만든 화면을 가장 자주 이어 쓰는 업무라서 먼저 둔다. 환불한 수강권 회수, 홀딩 신청, 강사 변경은 문을 연 센터에서 바로 생기고, 템플릿은 매주 수업을 여는 손을 줄인다.

## 목표와 결과

- **사용자에게 보이는 결과** · 수강권의 남은 횟수와 이력을 보고, 회수하고, 회원 대신 홀딩을 신청한다. 개설한 수업을 고친다. 자주 여는 수업을 템플릿으로 저장해 불러온다.
- **시작 조건** · 단계 4의 구현과 검증이 끝났다. 사용자의 화면 확인은 기다리지 않고, 확인할 것을 모아 두었다가 나중에 본다.
- **완성하는 화면** · AW-31, AW-23, AW-28, AW-29. AW-21에 "템플릿 불러오기"를 더하고, AW-13의 수강권 이름을 눌러 상세를 열게 하고, AW-22에 수정 버튼을 붙인다.
- **제외** · 종료일 변경(47), 횟수 조정(48), 홀딩 취소(49), 정원 변경(43). 서버에는 있지만 베타 이후 화면이라 버튼도 자리도 두지 않는다.

## 작업 목록

| 번호 | 작업 | 선행 | 화면 |
|---|---|---|---|
| [5-1](#t5-1) | 수강권 상세와 회수 | 3-5 | AW-31 |
| [5-2](#t5-2) | 회원 대신 홀딩 신청 | 5-1 | AW-31 |
| [5-3](#t5-3) | 수업 수정 | 3-4, 4-3 | AW-23 |
| [5-4](#t5-4) | 수업 템플릿 목록, 등록, 수정, 삭제 | 3-4 | AW-28, AW-29 |
| [5-5](#t5-5) | 개설에 템플릿 불러오기 | 5-4 | AW-21 |
| [5-6](#t5-6) | 실제 서버로 처음부터 끝까지 | 5-1~5-5 | 위 전부 |

수강권(5-1, 5-2)과 수업(5-3~5-5)은 나란히 할 수 있다. 5-3과 5-4는 `ClassFields.tsx`를 함께 쓰므로 차례로 한다.

<a id="t5-1"></a>

## 5-1 AW-31 수강권 상세와 회수

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-7-passes.html](../flows/flow-7-passes.html)의 `detail`, `history`, `bookings`, `unlimited`, `holding`, `revoked`, `loading`, `error`, `missing`, `types-error`, `suspended`, `denied-coach`, `revoke`로 시작하는 셋([목록](../flows/README.md#7-수강권)) | |
| 문구 | [AW-31](../flows/temp-phrases.md#수강권-상세-aw-31) | |
| 명세 | [MB 7절](../screen-specs-members.md#aw-31) | 회수 확인창의 다섯 가지 안내 |

**만들 파일** · `src/features/passes/PassDetail.tsx`, `HoldList.tsx`, `PassHistory.tsx`, `RevokePassDialog.tsx`, `revoke-impact.ts`. 고칠 파일 `src/features/members/PassList.tsx`(이름을 상세로 가는 링크로)

**부를 API**

| 함수 | 메서드와 경로 | 권한 | 값 |
|---|---|---|---|
| `getCenterMember` | GET `…/members/{centerMemberId}` | 회원 조회 + 수강권 조회 | 수강권 한 건만 읽는 조회는 없다. `passes[]`에서 `passId`로 찾는다 |
| `listClassTypes` | GET `…/class-types` | 수강권 조회 | `classTypeIds`의 이름. 실패하면 "종류 N개" |
| `revokePass` | POST `…/passes/{passId}/revoke` | 수강권 관리 | 직원은 `requestId`만, 앱 관리자는 `reason`도 필수 |

**주의할 필드** · `cancelLimit`과 `cancelsLeft`의 null은 "제한 없음", `totalUses`와 `remainingUses`의 null은 "무제한". `holds[]`는 `startsOn`, `requestedEnd`(신청 종료), `effectiveEnd`(실제 종료), `status` 다섯 가지([상태 이름](../screen-specs-common.md#format)). `history[]`는 `kind`(`debit` 차감, `refund` 복구, `adjust` 센터 조정), `delta`, `lesson`(없을 수 있음).

**동작**

- 회원 상세의 수강권 줄에서 연다. 응답에 그 수강권이 없으면 `missing`을 보이고 회원 상세로 간다. 비슷한 것을 찾지 않는다.
- PC는 왼쪽에 그 회원의 수강권 목록, 오른쪽에 상세. 홀딩, 이력, 예약은 단추로 바꿔 본다. 휴대폰은 한 줄로 이어진다.
- 회수는 `active`가 아닌 회원의 수강권도 된다. 이미 회수된 것은 막는다.
- 확인창의 참고 건수는 같은 `passId`이고 `confirmed`·`waiting`이며 시작의 한국 날짜가 `today` 이후인 예약이다. 오늘 이미 시작한 수업은 취소되지 않으므로 "n건이 취소된다"고 단정하지 않는다.
- 회수 버튼은 다른 버튼과 떨어뜨린다. 휴대폰에서는 맨 아래다.
- 끝나면 회원을 다시 읽어 "회수됨"을 보인다.

**오류** · `STATE_CHANGED`는 이미 회수됐거나 정지 센터의 직원이다. 결과 모름이면 `revokedAt`이 생겼는지 관리자가 보게 한다. X8의 `operation`은 `revoke_pass`, `input`은 `passId`와 앱 관리자의 `reason`이다.

**역할·정지·폭** · 앱 관리자는 사유가 필수다. 정지 센터의 직원에게는 회수와 홀딩 버튼을 막는다. 수강권 조회만 있는 코치에게는 두 버튼이 없다.

**완료 기준** · 상태 15개가 나온다. 직원의 본문에 `reason`이 없고 앱 관리자의 빈 사유는 막힌다. 참고 건수의 경계(오늘, 어제, 취소된 예약)를 시험했다.

**시험** · Vitest: 참고 건수, 상태와 null 표시, 본문. Playwright: 수강권 없음, 종류 이름 실패, 이미 회수됨, 360의 버튼 자리.

<a id="t5-2"></a>

## 5-2 AW-31 회원 대신 홀딩 신청

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-7-passes.html](../flows/flow-7-passes.html)의 `hold`와, `hold-`로 시작하는 여섯 | |
| 명세 | [MB 7.1절](../screen-specs-members.md#hold-request) | 거절 코드가 가장 많은 화면이다 |

**만들 파일** · `src/features/passes/HoldForm.tsx`, `hold-form.ts`

**부를 API** · `adminCreateHold` POST `…/passes/{passId}/holds`, 수강권 관리. 본문은 `startsOn`, `requestedEnd`, `requestId`. 앱 관리자도 `reason`을 보내지 않는다.

**화면 검사** · 시작 ≤ 종료, `today`와 수강권 시작일 중 늦은 날 ≤ 시작, 종료 ≤ 수강권 종료일, 일수(양끝 포함) ≤ `holdDaysLeft`, `holdsLeft` ≥ 1. 예정이거나 진행 중인 홀딩이 있으면 버튼을 막고 이유를 보인다.

| 코드 | 처리 |
|---|---|
| `INVALID_INPUT` | 기간을 고치게 한다 |
| `HOLD_LIMIT_EXCEEDED` | 남은 일수나 횟수가 줄었다. 회원을 다시 읽는다 |
| `HOLD_CONFLICT` | 그 기간에 예약·대기나 다른 홀딩이 있다. 자동으로 취소하지 않는다. 오늘 끝낸 홀딩이 있으면 내일부터 된다 |
| `PASS_REVOKED` | 그사이 회수됐다 |
| `STATE_CHANGED` | 정지 센터의 직원이거나 회원의 연결이 끝났다. 정지부터 확인한다 |

오류는 한 번에 하나만 온다. 고친 뒤 다른 이유로 다시 거절될 수 있으니 "모두 확인했다"고 말하지 않는다.

**결과** · 끝나면 회원을 다시 읽어 종료일, 남은 일수와 횟수, 홀딩 목록을 보인다. 결과 모름이면 처리 이력(단계 6)으로 확인하도록 안내하고 같은 기간의 홀딩이 보여도 성공이라고 말하지 않는다. X8의 `operation`은 `admin_create_hold`, `input`은 `passId`, `startsOn`, `requestedEnd`다.

**폭** · 휴대폰은 신청을 연 동안에만 신청 버튼을 아래에 고정한다.

**역할·정지·폭** · 최고 관리자, 수강권 관리 코치, 앱 관리자가 쓴다. 정지 센터의 직원은 막고 앱 관리자는 된다. `active`가 아닌 회원에게는 열지 않는다.

**완료 기준** · 일곱 상태와 다섯 거절이 나온다. 하루짜리 홀딩, 수강권 마지막 날까지의 홀딩의 일수 계산이 맞다.

**시험** · Vitest: 일수 계산과 화면 검사의 경계. Playwright: 거절 다섯 가지, 결과 모름, 입력하다 나가기.

<a id="t5-3"></a>

## 5-3 AW-23 수업 수정

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-8-class-new.html](../flows/flow-8-class-new.html)의 `edit`로 시작하는 16개([목록](../flows/README.md#8-수업-개설수정)) | |
| 문구 | [AW-23](../flows/temp-phrases.md#수업-수정-aw-23) | |
| 명세 | [CL 5절](../screen-specs-classes.md#aw-23) | 바꾼 것별로 보낼 키 |

**만들 파일** · `src/features/classes/ClassEditPage.tsx`, `class-patch.ts`. 고칠 파일 `ClassDetail.tsx`, `ClassInfo.tsx`(수정 버튼. 수업 관리가 있고 폐강·종료되지 않은 수업에만. 좁은 화면은 더보기 안)

**부를 API** · `updateClass` PATCH `…/classes/{classId}`, 수업 관리. 현재값은 `listAdminClasses`의 `classIds` 한 건, 종류는 `listClassTypes`.

**보내는 규칙**

- **바꾼 칸만** 보낸다. null, 정원, 대기 정원, 바꾸지 않은 칸은 넣지 않는다. 바꾼 것이 없으면 저장을 막는다.
- **시작을 옮기면** 화면이 종료를 같은 길이로 다시 채우고 관리자가 고칠 수 있다. 서버는 종료를 옮기지 않으므로 종료가 바뀌었으면 `startsAt`과 `endsAt`을 함께 보낸다. 관리자가 종료를 원래 값으로 되돌려 두었으면 바꾼 칸이 아니므로 `startsAt`만 보낸다.
- **시작과 네 시각(`opensAt`, `bookingClosesAt`, `cancelClosesAt`, `remindAt`)을 한 번에 보내면 거절된다.** 시작을 옮기는 동안 네 칸을 잠그고 "옮겨질 값"을 계산해 보인다. 생성된 타입만으로는 막히지 않으니 본문 만들기에서 막고 시험한다.
- 검사는 바꾼 값과 현재값을 합친 최종값으로 한다. 오픈 < 예약 마감 ≤ 시작 < 종료, 취소 마감 ≤ 시작, 알림 ≤ 시작 1분 전. 제목 검사는 제목을 바꿨을 때만 한다.

**잠금** · `confirmedCount`나 `waitingCount`가 0보다 크면 종류, 시작·종료, 네 시각, 미노출로 바꾸기를 잠그고 이유를 보인다. 제목, 설명, 강사, 노출로 바꾸기는 된다. 폐강됐거나 `asOf` ≥ 종료면 화면을 열지 않는다. 현재값을 읽지 못해도 열지 않는다.

**확인창** · 시각 변경이나 미노출 전환이 있을 때만. 제목·설명·강사만 바꾸면 바로 저장한다.

**오류** · `STATE_CHANGED`는 네 경우다. 정지 → 폐강 → 종료 → 예약 생김 순으로 다시 읽어 가른다. 예약이 생긴 경우만 제목·설명·강사 입력을 남긴다. `ACCESS_DENIED`는 다른 센터의 종류도 포함한다. X8의 `operation`은 `update_class`, `input`은 `classId`와 보낸 키 그대로다.

**역할·정지·폭** · 앱 관리자도 `reason`을 보내지 않는다. 정지 센터의 직원에게는 저장을 막는다. PC는 수업 상세 자리에 바꿔 열고 위에 기본 정보, 아래에 시각을 둔다. 휴대폰은 같은 순서의 한 열이다.

**완료 기준** · 상태 16개가 나온다. [명세의 경로별 표](../screen-specs-classes.md#aw-23)의 모든 행이 Vitest에 있다. 자정을 넘는 수업의 시작을 옮겨도 길이가 같다. 시작만 바꾸고 종료를 원래대로 둔 본문에 `endsAt`이 없다.

**시험** · Vitest: 경로별 본문, 시작과 네 시각의 동시 전송 막기, 옮겨질 값. Playwright: 잠긴 수업, 네 가지 `STATE_CHANGED`, 저장 중 나가기.

<a id="t5-4"></a>

## 5-4 AW-28 템플릿 목록, AW-29 등록·수정·삭제

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-9-templates.html](../flows/flow-9-templates.html)의 `list`, `new`, `edit`, `delete`로 시작하는 상태([목록](../flows/README.md#9-수업-템플릿종류)) |
| 문구 | [AW-28](../flows/temp-phrases.md#수업-템플릿-목록-aw-28), [AW-29](../flows/temp-phrases.md#수업-템플릿-등록수정-aw-29) |
| 명세 | [TT 4.1절](../screen-specs-class-templates.md#aw-28), [TT 4.2절](../screen-specs-class-templates.md#aw-29) |

**만들 파일** · `src/features/class-templates/TemplatesPage.tsx`, `TemplateFormPage.tsx`, `template-form.ts`, `templates-queries.ts`

**부를 API** · 모두 수업 관리(`class_manage`). 정지 센터에서도 조회는 된다.

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `listClassTemplates` | GET `…/class-templates` | 아홉 값과 `classTemplateId`, `classTypeName`. 한 건 조회는 없다 |
| `createClassTemplate` | POST `…/class-templates` | 아홉 값, `requestId` |
| `updateClassTemplate` | PUT `…/class-templates/{classTemplateId}` | 아홉 값 **전부**, `requestId` |
| `deleteClassTemplate` | POST `…/class-templates/{classTemplateId}/delete` | `requestId` |

아홉 값은 `name`(100자), `classTypeId`, `title`(100자), `description`(2,000자, 비우면 `""`), `instructorName`(50자, 비우거나 공백뿐이면 null), `durationMinutes`(1~1,440), `capacity`(1 이상), `waitCapacity`(비우면 null), `isVisible`이다.

**동작**

- 수업 개설과 강사의 처리가 다르다. 템플릿은 null, 개설은 `""`다.
- 소요 시간은 시간과 분을 따로 받아 분으로 합친다.
- 수정은 목록을 새로 읽어 같은 ID로 채운다. 없으면 이미 지워졌다고 알리고 목록으로 간다. 목록을 읽지 못하면 열지 않는다.
- 종류 목록을 읽지 못하면 수정은 종류만 잠그고 `classTypeName`을 보인다. 등록은 막는다.
- 같은 이름은 알리기만 한다. 수정일 때 자기 자신은 뺀다.
- 수정에서 바꾼 칸이 없으면 저장을 막는다. 서버는 값이 모두 같은 저장도 받아 이력을 남기기 때문이다.
- 저장은 확인창이 없고 삭제만 거친다. 삭제 버튼은 수정 화면 아래에만 둔다.

**오류** · `STATE_CHANGED`는 정지 센터의 직원이거나 그사이 지워진 템플릿이다. 정지부터 확인한다. 등록의 결과를 모르면 **템플릿 이름이 같은 등록만** 막고 다른 이름은 등록할 수 있다. X8의 `operation`은 `create_class_template`, `update_class_template`, `delete_class_template`이다. `input`에는 비운 강사와 대기 정원을 null로 적는다.

**역할·정지·폭** · 앱 관리자도 `reason`을 보내지 않는다. 정지 센터의 직원은 목록만 보고 등록·수정·삭제·개설 버튼이 막힌다. 입력은 PC에서 두 열, 휴대폰에서 한 열에 저장 버튼을 아래 고정하고 삭제는 맨 아래에 둔다.

**완료 기준** · 해당 상태가 모두 나온다. 바꾸지 않은 값까지 아홉 값이 간다. 바꾼 칸이 없으면 저장이 막히고 되돌리면 다시 막힌다. PC는 표, 휴대폰은 카드다.

**시험** · Vitest: 비운 값의 본문, 소요 시간 합치기(0분, 1,440분, 1,441분). Playwright: 이미 지워진 템플릿, 종류 읽기 실패, 결과 모름 셋.

<a id="t5-5"></a>

## 5-5 AW-21에 템플릿 불러오기

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-8-class-new.html](../flows/flow-8-class-new.html)의 `new-template`, `new-types-template`, `new-gone`, `pick`, `pick-empty`, `pick-error`, `pick-over` |
| 명세 | [TT 5절](../screen-specs-class-templates.md#load) |

**고칠 파일** · `ClassNewPage.tsx`, 새 파일 `TemplatePicker.tsx`

- 고르기 창에서 한 줄을 누르면 바로 채운다. 이미 입력한 값이 있을 때만 바꿀지 묻는다. 날짜와 시작 시각은 그대로 둔다.
- 템플릿 목록의 "이 템플릿으로 개설"은 주소로 템플릿 ID를 넘기고, 개설 화면이 목록을 다시 읽어 찾는다. 없으면 빈 화면과 안내다.
- 종료는 시작 + 소요 시간이다. 직접 고친 뒤에는 다시 계산하지 않는다. 다른 템플릿을 불러오면 다시 계산한다.
- 종류 목록을 읽지 못해도 템플릿의 종류로 개설할 수 있다. 이때 종류는 바꿀 수 없다.
- `createClass`에는 화면의 최종값만 보낸다. 템플릿 ID를 보내지 않고, 고친 값을 템플릿에 되돌려 저장하지 않는다.

**역할·정지·폭** · 수업 관리가 있는 사람만 본다. 정지 센터의 직원은 개설이 막혀 있으므로 버튼도 막는다. 고르기 창은 휴대폰에서 화면 전체다.

**완료 기준** · 일곱 상태가 나온다. 템플릿을 두 번 불러온 뒤의 본문이 마지막 템플릿 값과 그 뒤에 고친 값이다. 강사가 null인 템플릿으로 개설하면 `""`가 간다.

**시험** · Vitest: 종료 다시 계산하기의 갈래. Playwright: 일곱 상태, 날짜를 고르고 불러오기.

<a id="t5-6"></a>

## 5-6 실제 서버로 처음부터 끝까지

1. 수강권을 회수해 예정된 예약이 취소되고 회원 상세에 회수됨이 보이는지 본다. 앱 관리자로도 한 번 한다.
2. 홀딩을 신청해 종료일이 일수만큼 늘었는지 본다. 예약이 있는 기간으로 신청해 거절을 본다.
3. 예약이 없는 수업의 시작을 옮겨 네 시각이 함께 옮겨졌는지, 예약이 있는 수업의 강사만 바꿀 수 있는지 본다.
4. 템플릿을 만들어 개설하고, 템플릿을 고치고 지운 뒤 개설한 수업이 그대로인지 본다.
5. 수업 관리만 있는 코치(명단 조회 없음)로 수정과 폐강을 끝까지 해 본다.

## 시험 자료

단계 2~4의 회원, 수강권, 수업을 이어 쓴다. 5-6을 시작할 때 `seedLocal`을 한 번 더 돌린다([시험 자료 준비](../implementation-plan.md#testdata)).

| 자료 | `seedLocal`이 주는 것 | 더할 것 |
|---|---|---|
| 예약이 없는 다음 주 수업 둘 | 앞으로 14일의 수업. 대부분 예약이 없다 | 없음 |
| 예약이 있는 앞으로의 수업 | 처음 돌린 날에서 며칠 안의 것뿐이다. 이때는 대개 지났다 | [단계 2의 시험 자료](stage-2-lookup.md#testdata)의 8처럼 회원이 도구의 수업에 예약한다 |
| 홀딩할 수 있는 수강권 둘(성공, 거절) | 있지만 쓰지 않는다. 홀딩한 기간에는 뒤 단계에서 그 회원을 `adminBook`으로 넣을 때 `PASS_ON_HOLD`로 거절된다 | [작업 3-6](stage-3-join-class-pass.md#t3-6)의 4에서 등록한 회원의 횟수제와 기간제를 쓴다. 기간이 남고 남은 홀딩 일수와 횟수가 1 이상이어야 한다. 맞는 것이 없으면 그 회원에게 화면으로 새로 등록한다. 하나에는 그 수강권으로 앞으로의 예약을 넣고 그 날짜가 든 기간으로 신청해 거절을 본다. 다른 하나로 성공을 본다 |
| 회수할 수강권 둘(최고 관리자, 앱 관리자) | 있지만 회수하면 다시 생기지 않아 뒤의 확인에 쓸 수 없다 | 화면으로 새로 등록하고, 하나에는 그 수강권으로 앞으로의 예약을 넣은 뒤 회수한다 |
| 수업 관리만 더한 코치 | 없다 | `issueCoach`로 만든다 |

## 위험

- **홀딩과 회수는 되돌리는 화면이 없다.** 홀딩은 손으로 더한 회원의 수강권에만, 회수는 이 시험을 위해 새로 등록한 수강권에만 한다.
- **시각 넷과 시작을 함께 보냄** · 타입이 막지 못한다. 본문 시험이 유일한 방어선이다.

## 끝났을 때 사용자에게 보여 줄 것

수강권 상세에서 회수와 홀딩 신청, 수업의 시작을 옮길 때 함께 바뀌는 시각, 템플릿으로 수업 열기.
