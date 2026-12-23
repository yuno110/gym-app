# 단계 4 · 출석, 대리 취소, 폐강, 공지

[구현계획](../implementation-plan.md) · 앞 [단계 3](stage-3-join-class-pass.md) · 다음 [단계 5](stage-5-class-pass-more.md)

수업이 있는 날 센터가 하는 일과 공지를 만든다. 이 단계까지가 [12단계 계획의 베타 최소 범위](../../plan/stages/12-admin-web.md#개발과-인수-순서)다.

## 목표와 결과

- **사용자에게 보이는 결과** · 휴대폰으로 명단에서 출석과 결석을 한 번에 누른다. 회원 대신 예약을 취소하고 수업을 폐강한다. 공지를 올리고, 고치고, 지운다.
- **시작 조건** · 단계 3이 끝났고 사용자가 화면을 봤다. 실제 서버 확인에는 [시험 자료](#testdata)의 "시작했지만 끝나지 않은 수업"이 필요하다.
- **완성하는 화면** · AW-22, AW-27, AW-40, AW-41, AW-42
- **제외** · 일괄 출석(보류), 정원 변경·대리 예약·대기 대리 취소(베타 이후), 공지 이미지와 예약 게시.

## 작업 목록

| 번호 | 작업 | 선행 | 화면 |
|---|---|---|---|
| [4-1](#t4-1) | 출석 체크와 정정 | 2-3, 3-1 | AW-22 |
| [4-2](#t4-2) | 대리 취소 | 4-1, 2-2 | AW-27, AW-13·22의 진입 |
| [4-3](#t4-3) | 폐강 | 4-1, 3-4 | AW-22 |
| [4-4](#t4-4) | 공지 목록, 상세, 게시 | 3-1 | AW-40, AW-41, AW-42 |
| [4-5](#t4-5) | 공지 수정과 삭제 | 4-4 | AW-41, AW-42 |
| [4-6](#t4-6) | 실제 서버로 처음부터 끝까지 | 4-1~4-5 | 위 전부 |

수업(4-1~4-3)과 공지(4-4~4-5)는 서로 다른 폴더라 나란히 할 수 있다. 4-2와 4-3은 같은 화면(AW-22)을 고치므로 차례로 한다.

앱 관리자와 직원이 보내는 값이 다르다. 전체 표는 [입력 차이표](../screen-specs-staff.md#app-admin-inputs)에 있고, 이 단계에 필요한 것은 아래 작업마다 다시 적었다. **필요 없는 `reason`이나 대조 값을 보내면 `INVALID_INPUT`이다.**

<a id="t4-1"></a>

## 4-1 AW-22 출석 체크와 정정

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-4-classes.html](../flows/flow-4-classes.html)의 `live`, `before`, `ended`, `closed`, `open`, `saving`, `save-fail`, `save-changed`, `save-taken`, `save-refix`, `save-unknown`, `fix` | 휴대폰 폭(`w=360`)을 먼저 본다 |
| 문구 | [4 수업 일정·상세](../flows/temp-phrases.md#4-수업-일정상세), [수업 상세·명단](../flows/temp-phrases.md#수업-상세명단-aw-22) | |
| 명세 | [CL 4절](../screen-specs-classes.md#aw-22) | 누를 수 있는 때와 오류 갈래 |

**고칠 파일** · `src/features/classes/RosterList.tsx`. 단계 2에서 글자로만 보이던 출석 자리를 버튼으로 바꾼다. 새 파일 `AttendanceButtons.tsx`, `use-attendance.ts`, `attendance-body.ts`

**부를 API** · `setAttendance` PUT `…/bookings/{bookingId}/attendance`, 출석 체크(`attendance_write`)

| 누가, 무엇을 | 본문 |
|---|---|
| 직원, 모든 경우 | `attendance`(`present`/`absent`), `requestId` |
| 앱 관리자, 처음 체크 | 위에 `expectedAttendance: null`. 사유 키 없음 |
| 앱 관리자, 정정 | 위에 `expectedAttendance`(지금 보이는 값), `reason` |

**동작**

- 이름 옆 두 버튼을 한 번 누르면 **확인창 없이** 바로 보낸다. 지금 값과 같은 버튼은 누를 수 없다. "확인 전"으로 되돌리는 버튼은 없다.
- 앱 관리자의 정정만 사유 창(`fix`)을 거친다. 휴대폰에서도 화면 전체가 아니라 가운데 작은 창(`SmallDialog`)이다.
- 누를 수 있는 때는 `asOf` ≥ 시작 시각이다. 그 전이면 이유와 다시 읽기를 보인다. 일정 조회가 실패해 `asOf`가 없으면 버튼을 켜 두고 서버 응답으로 안내한다. 끝난 수업도 체크할 수 있다. 폐강 수업은 명단이 비어 있다.
- 저장 중에는 **그 줄만** 막는다. 다른 줄은 계속 누를 수 있다. 하나라도 저장 중이면 대리 취소와 폐강을 막는다.
- 성공하면 명단을 다시 읽어 그 줄을 보인다. 응답에는 값이 없다. 여러 줄을 이어서 누를 때 먼저 끝난 명단 조회가 뒤의 값을 덮지 않게 마지막 조회만 쓴다.
- 횟수와 예약 상태는 바뀌지 않고 회원 알림도 없다.

**오류**

| 코드 | 처리 |
|---|---|
| `STATE_CHANGED` | 시작 전, 확정이 아님, 폐강, 같은 값, 정지 센터의 직원, 앱 관리자가 본 값과 다름이 모두 이 코드다. 정지부터 확인하고 명단을 다시 읽는다. 앱 관리자의 첫 체크가 정정으로 바뀌었으면 사유부터 새로 받는다. 앞 요청에 사유만 붙여 다시 보내지 않는다 |
| `INVALID_INPUT` | 앱 관리자의 사유가 비었다. 사유 칸으로 돌아간다 |
| `ACCESS_DENIED` | 없는 예약과 다른 센터도 이 코드다. 권한을 다시 확인한다 |
| 결과 모름 | 그 줄의 두 버튼을 모두 막고 명단을 다시 읽게 한다 |

X8의 `operation`은 `set_attendance`, `input`은 `bookingId`와 보낸 값 그대로다.

**폭** · 휴대폰은 참석자 한 명이 짧은 카드 한 장이고 버튼은 44px 이상이다. 수업 정보는 접힌 머리 한 줄로 줄인다.

**역할·정지·폭** · 정지 센터의 직원에게는 두 버튼을 막고 앱 관리자는 그대로 쓴다. 명단 조회만 있고 출석 체크가 없는 코치에게는 상태만 보이고 버튼이 없다.

**완료 기준** · 위 상태가 나온다. 360px에서 열 명을 이어 눌러 요청이 정확히 열 번이고 마지막 화면이 서버 값과 같다. 역할과 경우별 본문 네 가지가 표와 같다. 화면을 읽어 주는 이름에 회원 이름과 출석 상태가 들어 있다.

**시험** · Vitest: 역할과 경우별 본문, 시작 정각의 경계. Playwright: 이어 누르기 열 번, 늦은 명단 응답, 첫 체크가 정정으로 바뀜, 360.

<a id="t4-2"></a>

## 4-2 AW-27 대리 취소

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-4-classes.html](../flows/flow-4-classes.html)의 `cancel`로 시작하는 10개와 `suspended-cancel`, [flow-3-members.html](../flows/flow-3-members.html)의 `cancel`, `cancel-unknown` | |
| 문구 | [함께 쓰는 문구](../flows/temp-phrases.md#여러-흐름에서-함께-쓰는-문구), [4 수업 일정·상세](../flows/temp-phrases.md#4-수업-일정상세) | |
| 명세 | [CL 7절](../screen-specs-classes.md#aw-27) | "취소하면 생기는 일"의 조건별 안내 |

**만들 파일** · `src/features/bookings/CancelBookingDialog.tsx`, `cancel-review.ts`. 고칠 파일 `src/features/members/MemberDetail.tsx`, `BookingList.tsx`, `src/features/classes/RosterList.tsx`

**부를 API** · 예약 관리(`booking_manage`)와 함께 선택되는 회원 조회. 마지막 줄은 일정 조회가 있을 때만

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `getCenterMember` | GET `…/members/{centerMemberId}` | 같은 `bookingId`가 `confirmed`인지, `cancelReview`가 같은지, `warningRequired`, `noteRequired` |
| `adminCancelBooking` | POST `…/bookings/{bookingId}/cancel` | `note`, `cancelReview`, `warningConfirmed`, `requestId`. 네 값을 늘 보낸다 |
| `listAdminClasses` | GET `…/classes?classIds={classId}` | 수업 일정 조회(`schedule_read`)가 있을 때만. 한 건의 `cancelClosesAt`과 응답의 `asOf`. `classId`는 명단의 수업이나 회원 상세 예약의 `classId`(일정 조회가 있을 때만 온다) |

**동작**

1. 명단의 확정 줄이나 회원 상세의 `confirmed` 예약에서 연다. 예약 관리가 있으면 일정, 명단, 수강권 조회가 없어도 회원 상세에서 연다.
2. 창을 열 때 회원을 다시 읽어 견준다(`cancel-checking`). 대조가 끝나기 전에는 실행할 수 없다.
3. `warningRequired`면 "횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요"를 보이고 확인을 받는다. 만료를 화면이 계산하지 않는다. 확인했으면 `warningConfirmed: true`, 경고가 없으면 `false`다.
4. 사유 칸은 늘 보인다. `noteRequired`면 필수다. 앱 관리자는 늘 true로 온다. 비우면 `note: null`이다. 앱 관리자도 `reason`이 아니라 `note`에 쓴다.
5. 실행을 누르면 보내기 직전에 회원을 **한 번 더** 읽어 견준다. 다르거나 읽지 못하면 보내지 않는다(`cancel-stale`, `cancel-error`). 경고가 새로 생겼으면 다시 확인받는다.
6. 빈자리가 대기자에게 넘어가는지의 안내는 일정 조회가 있을 때 창을 열며 `listAdminClasses`로 그 수업 한 건을 읽어 `cancelClosesAt`과 `asOf`로 하나만 적는다. 회원 상세에서 열 때는 화면에 이 값이 없으므로 꼭 따로 읽는다. 권한이 없거나 이 조회가 실패하면 두 경우를 모두 적는다. 안내에만 쓰므로 실패해도 취소를 막지 않는다. 정지 중이면 자동 승급이 멈춘다고 알린다.
7. 끝나면 허용된 예약과 명단만 다시 읽고 들어온 화면으로 돌아간다.

**오류** · `STATE_CHANGED`는 예약 상태, 대조 값, 경고 확인이 달라졌거나 정지 센터의 직원이다. `INVALID_INPUT`은 종료 뒤나 앱 관리자의 빈 사유다. 결과 모름이면 그 예약의 버튼만 막는다. X8의 `operation`은 `admin_cancel_booking`, `input`은 `bookingId`, `note`(없으면 null), `cancelReview`, `warningConfirmed`다.

**폭** · PC와 태블릿은 띄우는 창, 휴대폰은 화면 전체에 실행 버튼을 아래 고정하고 닫기와 떨어뜨린다.

**역할·정지·폭** · 앱 관리자는 늘 사유가 필수이고 직원은 끝난 수업부터다. 정지 센터의 직원에게는 버튼을 막는다. 앱 관리자는 취소할 수 있고 자동 승급이 멈춘다는 안내를 본다(`suspended-cancel`).

**완료 기준** · 상태 13개가 나온다. 회원 조회와 예약 관리만 있는 코치가 회원 상세에서 끝까지 취소한다. 회원 조회가 여는 때와 보내기 직전에 각각 한 번이다. 일정 조회가 없으면 `listAdminClasses`를 부르지 않는다. `cancelReview`를 화면이 만들지 않는다.

**시험** · Vitest: 대조 판정(상태, 대조 값, 경고 바뀜), 빈자리 안내의 세 갈래(마감 전, 마감 뒤, 모름), 본문. Playwright: 명단 진입과 회원 상세 진입, 보내기 직전에 바뀜, 권한이 가장 적은 코치.

<a id="t4-3"></a>

## 4-3 AW-22 폐강

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-4-classes.html](../flows/flow-4-classes.html)의 `close`, `close-empty`, `close-changed`, `close-unknown`, `ended`, `closed`, `more` |
| 문구 | [4 수업 일정·상세](../flows/temp-phrases.md#4-수업-일정상세) |
| 명세 | [CL 4절 폐강 확인창](../screen-specs-classes.md#aw-22) |

**만들 파일** · `src/features/classes/CloseClassDialog.tsx`, `close-body.ts`. 고칠 파일 `ClassDetail.tsx`, `ClassInfo.tsx`

**부를 API** · `cancelClass` POST `…/classes/{classId}/cancel`, 수업 관리(`class_manage`)

| 누가 | 본문 |
|---|---|
| 직원 | `requestId`만 |
| 앱 관리자, 확정 0명 | `expectedConfirmedCount: 0`, `expectedWaitingCount`, `requestId`. 사유 키 없음 |
| 앱 관리자, 확정 1명 이상 | 위와 같고 실제 인원과 `reason` |

**동작**

- 확인창을 열 때 일정 한 건과 명단을 다시 읽어 인원을 센다. 명단 권한이 없으면 `confirmedCount`·`waitingCount`를 쓴다. "확인창을 열 때 기준"이라고 적는다.
- 되돌릴 수 없음, 확정 예약이 모두 취소되고 횟수가 복구됨(출석을 체크한 예약도), 대기가 끝남, 회원 알림, 취소 가능 횟수는 줄지 않음을 알린다.
- 폐강됐거나 `asOf` ≥ 종료면 막는다. 끝난 수업에는 정해진 안내를 보인다. `asOf`가 없으면 켜 두고 서버 응답으로 안내한다.
- 폐강 버튼은 수정·복사와 떨어뜨린다. 1280px 미만에서는 작업 3-4가 만든 더보기 안에 둔다. 수업 관리(`class_manage`)가 있을 때만 보인다.

**오류** · `STATE_CHANGED`면 폐강되지 않은 것이다. 정지부터 확인하고 두 조회를 다시 읽어 새 인원으로 처음부터 확인받는다. 확정이 0명에서 1명으로 바뀌었으면 사유도 새로 받는다. 결과 모름이면 `cancelledAt`으로 본다. X8의 `operation`은 `cancel_class`, `input`은 `classId`와 보낸 값이다.

**역할·정지·폭** · 정지 센터의 직원에게는 버튼을 막는다. 휴대폰은 확인창이 화면 전체다.

**완료 기준** · 상태 일곱이 나온다. 세 본문이 표와 같다. 폐강 뒤 일정의 줄과 상세가 함께 바뀐다.

**시험** · Vitest: 세 본문. Playwright: 대기만 있는 수업(사유 없음), 인원이 달라진 뒤 다시 확인, 명단 권한 없는 코치, 끝난 수업.

<a id="t4-4"></a>

## 4-4 AW-40 공지 목록, AW-42 상세, AW-41 게시

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-10-notices.html](../flows/flow-10-notices.html)의 `list`, `detail`, `write`로 시작하는 상태([목록](../flows/README.md#10-공지)). 수정·삭제 상태는 4-5 | |
| 문구 | 2차 [목록](../flows/temp-phrases.md#공지-목록-aw-40)·[작성](../flows/temp-phrases.md#공지-작성-aw-41)·[상세](../flows/temp-phrases.md#공지-상세-aw-42), 4차 [목록](../flows/temp-phrases.md#공지-목록-aw-40-1)·[작성·수정](../flows/temp-phrases.md#공지-작성수정-aw-41) | 겹치면 4차를 쓴다 |
| 명세 | [AN 2절](../screen-specs-announcements.md#aw-40), [AN 3절](../screen-specs-announcements.md#aw-41) | 결과를 모를 때의 규칙이 다른 변경과 다르다 |

**만들 파일** · `src/features/notices/NoticesPage.tsx`, `NoticeDetail.tsx`, `NoticeFormPage.tsx`, `NoticePreview.tsx`, `notice-draft.ts`, `notices-queries.ts`

**부를 API**

| 함수 | 메서드와 경로 | 권한 | 값 |
|---|---|---|---|
| `listCenterAnnouncements` | GET `…/announcements` | 공지 조회 | `announcementId`, `title`, `isPinned`, `publishedAt`. 고정 먼저, 최신순. 본문은 없다 |
| `getCenterAnnouncement` | GET `…/announcements/{announcementId}` | 공지 조회 | 위에 `body` |
| `publishAnnouncement` | POST `…/announcements` | 공지 관리 | `title`(100자), `body`(5,000자), `isPinned`, `requestId`. 앱 관리자도 `reason`을 보내지 않는다 |

**동작**

- 목록은 제목으로 거른다. 빈 배열은 "공지 없음"이고 권한을 더 확인하지 않는다.
- 본문은 줄바꿈을 살린 글자로만 보인다. HTML이나 링크로 해석하지 않는다.
- 공지는 앞뒤 공백을 지우지 않고 그대로 보낸다. 공백뿐인지만 검사한다. 고정은 "고정 안 함"이 기본이다.
- 게시는 확인창을 거친다. 회원 알림이 한 번 간다고 알린다. 받을 회원 수는 보이지 않는다.
- 끝나면 상세를 연다. 공지 조회 권한이 없으면 상세를 부르지 않고 성공만 알린다.

**응답을 받지 못했을 때(공지만 다르다)** · X8을 부르지 않고 다음 공지를 막지 않는다. 500도 같다. 503 응답은 다른 변경처럼 두 번까지 다시 보낸다.

1. 목록으로 가서 다시 읽고 위쪽에 "올라갔는지 확인하지 못했어요. 목록에서 확인해 주세요."와 `목록에 있어요`, `쓰던 내용 열기`를 둔다.
2. 쓰던 제목, 본문, 고정 여부는 `notice-draft.ts`의 메모리에만 둔다. 다른 화면을 보고 와도 남고, 새로고침하면 사라진다. 브라우저에 저장하지 않는다.
3. 다시 연 글을 게시하지 않고 나가면 한 번 묻고 버린다. 목록 위 안내도 끝난다.
4. 다시 올릴 때는 확인창부터 새로 거치고 새 R을 쓴다. 화면이 같은 공지라고 대신 판정하지 않는다.
5. 센터를 바꾸거나 로그아웃하면 이 메모리도 지운다.
6. **메뉴에서 공지 작성으로 바로 들어와도** 남은 글을 채운다. "쓰던 내용을 다시 채웠어요"와 목록에 없을 때만 다시 게시하라는 안내, `비우고 새로 쓰기`를 둔다(`write-again`). 정지 센터의 직원에게는 다시 게시하라는 문장을 뺀다.
7. `비우고 새로 쓰기`를 누르면 남은 글을 지우고 빈 입력으로 시작한다. 메뉴로 들어와 채운 글도 3과 같이 게시하지 않고 나가면 한 번 묻고 버린다.

**오류** · `STATE_CHANGED`는 정지 센터의 직원이다. 게시하지 않았다고 알리고 입력을 남긴다(시안에 없는 상태다. [그리지 않은 상태](../flows/README.md#화면과-파일)). 상세의 409 `ANNOUNCEMENT_DELETED`는 "이미 삭제된 공지예요."를 알리고 목록으로, 403은 "이 공지를 볼 수 없어요"로 가른다.

**폭** · PC는 목록 옆에 상세, 작성은 왼쪽 입력과 오른쪽 미리 보기. 휴대폰은 카드, 미리 보기는 펴서 본다.

**역할·정지·폭** · 공지 관리가 없는 코치는 목록과 상세만 본다(`list-coach`, `detail-coach`). 정지 센터의 직원에게는 게시를 막고 `쓰던 내용 열기`와 다시 게시하라는 문장도 두지 않는다. 앱 관리자는 게시할 수 있다.

**완료 기준** · 해당 상태가 모두 나온다. 응답을 끊은 시험에서 `command-results`로 가는 요청이 없다. `<script>`가 든 본문이 글자로 보인다.

**시험** · Vitest: 쓰던 글을 남기고 버리는 규칙. Playwright: 응답 끊김 → 목록 → 다시 열기 → 나가기, 응답 끊김 → 메뉴의 공지 작성 → 채워짐 → 비우고 새로 쓰기, 503 두 번 뒤 성공, 지운 공지 열기, 긴 제목의 360.

<a id="t4-5"></a>

## 4-5 AW-41 공지 수정, AW-42 삭제

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-10-notices.html](../flows/flow-10-notices.html)의 `edit`, `delete`로 시작하는 상태와 `detail-unknown-in`, `detail-unknown-out`, `list-gone`, `list-delete-in`, `list-delete-out` |
| 문구 | 4차 [작성·수정](../flows/temp-phrases.md#공지-작성수정-aw-41), [상세](../flows/temp-phrases.md#공지-상세-aw-42-1) |
| 명세 | [수정에서 다른 점](../screen-specs-announcements.md#aw-41-edit), [AN 4절](../screen-specs-announcements.md#aw-42) |

**부를 API** · 공지 관리(`notice_manage`)

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `updateAnnouncement` | PUT `…/announcements/{announcementId}` | 게시와 같은 세 값을 **모두**, `requestId` |
| `deleteAnnouncement` | POST `…/announcements/{announcementId}/delete` | `requestId`만. DELETE 메서드가 아니다 |

**동작**

- 수정은 상세를 새로 읽어 채운다. 읽지 못하면 입력을 열지 않는다. 확인창 없이 저장하고, 바꾼 것이 없으면 막는다.
- 삭제 버튼은 본문 아래에 떨어뜨리고 확인창을 거친다. 이 확인창은 `small`로 열어 휴대폰에서도 가운데 작은 창이다 [확정 U94]. 사유는 받지 않는다.
- 두 버튼은 공지 관리가 없으면 숨기고, 정지 센터의 직원에게는 막힌 채로 보인다.
- 응답을 받지 못하면 X8 없이 수정은 상세, 삭제는 목록을 다시 읽어 지금 상태를 보인다. 다시 누르는 것을 막지 않는다. 고치던 내용은 메모리에 남겨 `수정`을 누르면 다시 채운다.
- `STATE_CHANGED`면 상세를 다시 읽어 가른다. `ANNOUNCEMENT_DELETED`면 이미 지워진 것이고, 읽히면 센터가 정지된 것이다. 지워졌으면 고치던 내용을 버리고, 정지면 남긴다.

**역할·정지·폭** · 앱 관리자는 정지 중에도 고치고 지운다. PC에서 수정은 상세 자리에 작성 화면을 열고, 휴대폰은 새 화면에 저장 버튼을 아래 고정한다.

**완료 기준** · 해당 상태가 모두 나온다. 삭제 확인창이 360px에서 화면 전체가 아니다. 고정만 바꿔 저장해도 제목과 본문이 함께 간다. 수정 뒤 목록의 순서가 새로 읽은 순서다.

**시험** · Playwright: 다른 창에서 먼저 지움, 저장하는 사이 정지, 응답 끊김 뒤 저장돼 있는 경우와 아닌 경우, 바꾼 것이 없을 때.

<a id="t4-6"></a>

## 4-6 실제 서버로 처음부터 끝까지

1. 휴대폰 폭으로 오늘 수업을 열어 출석과 결석을 체크하고 정정한다. 앱 관리자로 정정할 때 사유를 묻는지 본다.
2. 시작 전 수업은 체크할 수 없는지 본다.
3. 명단과 회원 상세 양쪽에서 대리 취소를 한 번씩 한다. 끝난 수업의 예약도 취소해 사유가 필수인지 본다. 수강권 횟수가 1회 돌아왔는지 회원 상세에서 본다.
4. 정원이 찬 수업의 예약을 취소해 대기 1순위가 확정되는지 명단에서 본다.
5. 확정과 대기가 있는 수업을 폐강한다. 횟수 복구와 폐강 표시를 본다.
6. 공지를 게시하고, 고정을 바꾸고, 지운다. 다른 창에서 먼저 지운 공지를 열어 본다.
7. 두 창에서 같은 수업을 열고 한쪽에서 폐강한 뒤 다른 쪽에서 출석을 누른다. 다시 읽어 바로잡히는지 본다.
8. 회원에게 간 알림과 공지는 [회원 앱 확인](../implementation-plan.md#member-app)의 방법으로 회원 토큰의 응답에서 본다.

**완료 기준** · 결과를 표로 보고했다. 1은 실제 휴대폰이 아니라 폭만 줄인 확인임을 적는다.

<a id="testdata"></a>

## 시험 자료

| 자료 | 만드는 방법(도구가 없을 때) |
|---|---|
| 시작했지만 끝나지 않은 수업과 확정 예약 | 최고 관리자 토큰으로 시작이 5분 전, 종료가 2시간 뒤인 수업을 **노출로** `createClass`로 만든다. 미노출 수업에는 대리 예약을 넣을 수 없다. 예약 오픈과 마감이 지났으므로 회원 예약은 되지 않는다. 대신 `adminBook`(POST `…/bookings`, 최고 관리자 전용)으로 넣는다. 화면은 베타 이후지만 서버 호출은 있다 |
| 정원이 찬 수업과 대기 | [단계 2의 시험 자료](stage-2-lookup.md#testdata)의 "정원 참"과 같다. 정원 1인 수업을 노출로 만들고 회원 한 명이 예약한 뒤 다른 회원이 대기를 건다. 예약이 열린 때이고 취소 마감 전이어야 한다 |
| 끝난 수업의 확정 예약 | 시작과 종료가 모두 지난 수업에 `adminBook`으로 넣는다 |
| 만료된 수강권으로 한 예약 | 화면(`cancel-warning`)은 가짜 응답으로 본다. 실제 서버는 지난 기간의 수강권으로 지난 수업에 넣어 본다. 서버가 거절하면 그 사실만 적는다 |
| 공지 | 화면으로 만든다 |

스크립트의 순서와 값은 [단계 2의 시험 자료](stage-2-lookup.md#testdata)와 같다. 그때 넣은 진행 중 수업은 이미 끝났으므로 새로 만든다. 도구가 있으면 도구의 수업과 예약을 먼저 쓴다. "지금 진행 중"인 수업은 도구에도 없을 수 있으니 위 방법을 함께 쓴다.

## 위험

- **앱 관리자와 직원의 본문이 다르다.** 본문 만들기를 함수 하나로 모으고 경우마다 시험한다.
- **이어서 누른 출석이 늦은 조회에 덮인다.** 4-1의 열 명 시험을 빼지 않는다.
- **공지에 공통 결과 확인을 그대로 붙인다.** 공지 셋은 X8을 쓰지 않는다.

## 끝났을 때 사용자에게 보여 줄 것

휴대폰 폭에서 출석 체크, 대리 취소, 폐강, 공지 올리고 고치고 지우기. 베타에 꼭 필요한 업무가 모두 열렸다는 것과, 다음은 [단계 5](stage-5-class-pass-more.md)라는 것을 알린다.
