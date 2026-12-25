# 단계 6 · 직원, 예약 규칙, 대시보드, 처리 이력

[구현계획](../implementation-plan.md) · 앞 [단계 5](stage-5-class-pass-more.md) · 다음 [단계 7](stage-7-platform-account.md)

최고 관리자가 센터를 스스로 꾸리는 데 필요한 화면이다. 코치 계정을 화면에서 만들 수 있게 되므로, 일정 권한이 없는 코치의 첫 화면인 대시보드도 이 단계에 둔다. 코치가 생기면 "누가 했는지"를 보는 처리 이력도 함께 필요하다. 순서는 [확정]이다([결정 P-2](../implementation-plan.md#decisions)).

## 목표와 결과

- **사용자에게 보이는 결과** · 코치 계정을 만들고 맡길 업무를 고른다. 비밀번호를 초기화하고 계정을 끄고 켠다. 예약 규칙을 바꾼다. 오늘 현황과 처리 이력을 본다.
- **시작 조건** · 단계 5의 구현과 검증이 끝났다. 사용자의 화면 확인은 기다리지 않고, 확인할 것을 모아 두었다가 나중에 본다.
- **완성하는 화면** · AW-51, AW-52, AW-53, AW-50, AW-05, AW-60
- **제외** · 기간별 통계, 역할 템플릿, 코치 승격, 이력에서 되돌리기.

## 작업 목록

| 번호 | 작업 | 선행 | 화면 |
|---|---|---|---|
| [6-1](#t6-1) | 코치 목록, 코치 생성, 임시 비밀번호 창 | 3-1 | AW-51, AW-52 |
| [6-2](#t6-2) | 코치 상세와 권한, 초기화, 비활성화, 재활성화 | 6-1 | AW-53 |
| [6-3](#t6-3) | 예약 규칙 설정 | 3-1 | AW-50 |
| [6-4](#t6-4) | 대시보드 | 3-2 | AW-05 |
| [6-5](#t6-5) | 처리 이력 | 6-2, 4-5, 5-4 | AW-60 |
| [6-6](#t6-6) | 실제 서버로 처음부터 끝까지 | 6-1~6-5 | 위 전부 |

6-1~6-2, 6-3, 6-4는 나란히 할 수 있다. 6-5는 수업·코치·공지·템플릿 화면으로 가는 버튼이 있어 뒤에 둔다.

<a id="t6-1"></a>

## 6-1 AW-51 코치 목록, AW-52 코치 생성

**상태** · 구현했다(2026-12-25). 독립 검증과 실제 서버 확인(6-6)이 남았다.

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-12-staff.html](../flows/flow-12-staff.html)의 `list`, `new`로 시작하는 상태와 `created`([목록](../flows/README.md#12-직원-관리)) | 권한 네 묶음의 배치 |
| 문구 | [AW-51](../flows/temp-phrases.md#코치-목록-aw-51), [AW-52](../flows/temp-phrases.md#코치-생성-aw-52), [임시 비밀번호 창](../flows/temp-phrases.md#임시-비밀번호-창), [함께 쓰는 문구](../flows/temp-phrases.md#여러-화면에서-함께-쓰는-문구) | |
| 명세 | [ST 1절](../screen-specs-staff.md#permissions), [임시 비밀번호 창](../screen-specs-staff.md#temporary-password) | 선행 권한 규칙 |

**만들 파일** · `src/features/staff/CoachesPage.tsx`, `CoachNewPage.tsx`, `PermissionPicker.tsx`, `staff-queries.ts`, `src/access/permission-rules.ts`, `src/ui/TemporaryPasswordDialog.tsx`, `src/forms/LoginIdField.tsx`

**부를 API** · 최고 관리자와 센터를 고른 앱 관리자만. 코치는 권한 12개를 모두 가져도 거절된다.

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `listCoaches` | GET `…/coaches` | `accountId`, `loginId`, `active`, `permissions`, `version`. 비활성 포함 |
| `issueCoach` | POST `…/coaches` | `loginId`, `permissions`, `requestId` → `accountId`, 처음 성공에만 `temporaryPassword`, `temporaryUntil` |

**권한 고르기**

| 권한 | 서버 값 | 처음 | 함께 고를 것 |
|---|---|---|---|
| 수업 일정 조회 | `schedule_read` | 고름 | |
| 수업 참석자 명단 조회 | `roster_read` | 고름 | `schedule_read` |
| 출석 체크 | `attendance_write` | 고름 | `schedule_read`, `roster_read` |
| 수업 관리 | `class_manage` | | `schedule_read` |
| 회원 조회 | `member_read` | | |
| 회원 등록 신청 관리 | `application_manage` | | `member_read` |
| 예약 관리 | `booking_manage` | | `member_read` |
| 수강권 조회 | `pass_read` | | `member_read` |
| 수강권 관리 | `pass_manage` | | `member_read`, `pass_read` |
| 관리자 활동 이력 조회 | `history_read` | | `member_read`, `pass_read` |
| 공지 조회 | `notice_read` | 고름 | |
| 공지 관리 | `notice_manage` | | `notice_read` |

- 고르면 선행 권한을 함께 고르고 이유를 보인다. 풀면 함께 풀릴 업무를 간접 영향까지 나열해 확인받고, 취소하면 그대로 둔다. 이 확인(`cut`)은 휴대폰에서도 가운데 작은 창(`SmallDialog`)이다. 모두 풀 수도 있다.
- 규칙은 `permission-rules.ts` 한 곳에 둔다. 메뉴 판정(`permissions.ts`)과 섞지 않는다.

**임시 비밀번호 창** · 단계 7의 최고 관리자 발급과 초기화도 이 창을 쓴다.

- 값은 창의 메모리에만 두고 닫으면 지운다. 캐시, 변경 저장소(`command-store`), 주소, 저장소, 로그에 넣지 않는다. 변경 처리 훅이 결과를 저장할 때 이 필드를 빼는지 시험한다.
- 오른쪽에 "복사"를 둔다. 실패하면 직접 옮겨 적으라고 알린다. 복사해도 체크는 저절로 되지 않는다. 체크해야 닫히고 Esc로 닫히지 않는다.
- 결과를 X8로 확인하면 임시 비밀번호가 오지 않는다. 성공은 알리되 값은 다시 볼 수 없다고 하고, 대상을 확인한 뒤 별도로 초기화하게 한다.

**오류** · `STATE_CHANGED`는 이미 쓰는 아이디나 정지 센터의 직원이다. 정지부터 확인하고, 아니면 아이디를 고치게 한다(`new-taken`). 아이디는 전체 서비스에서 하나다. 결과를 모르면 **다듬은 아이디가 같은 생성만** 막고 다른 아이디는 만들 수 있다. X8의 `operation`은 `issue_coach`, `input`은 `loginId`, `permissions`다. 아이디는 다듬은 값으로 보내고 같은 값을 X8에 쓴다.

**역할·정지·폭** · 코치에게는 메뉴가 없고 주소로 들어오면 막힌다. 정지 센터의 최고 관리자는 목록만 본다. 앱 관리자는 최고 관리자 발급 전인 센터에서도 코치를 만들 수 있고 사유가 없다. PC는 목록 옆에 생성 화면, 휴대폰은 새 화면이다.

**완료 기준** · 해당 상태가 모두 나온다. 규칙 9개를 고르고 푸는 시험이 표와 맞는다. 임시 비밀번호가 창을 닫은 뒤 메모리의 캐시와 저장소에 없다.

**시험** · Vitest: 권한 규칙, 아이디 다듬기, 임시 비밀번호가 저장소에 없음. Playwright: 복사 성공과 실패, 체크 전 닫기, 결과를 X8로 확인한 성공.

**구현하며 정한 것** · 문구는 [temp-phrases](../flows/temp-phrases.md#코치를-만들지-못함과-임시-비밀번호를-보이지-못함-aw-51-aw-52)에 있다.

- `LoginIdField`는 `src/ui`가 아니라 `src/forms`에 둔다. 폼의 칸이고 `ui`는 `forms`의 칸 부품을 부르지 않는다. 적는 동안 글자를 바꾸지 않고 보낼 때와 확인창에서 다듬는다.
- 임시 비밀번호는 `CoachesPage`가 쓰는 `use-issued-password.ts`의 `useState` 하나에만 있다. 생성 화면은 성공하면 그 코치의 상세로 옮기고(`replace`) 창은 상세가 띄운다. 뒤로 가면 이미 보낸 입력이 아니라 목록이 나온다.
- 목록, 생성, 상세는 주소가 달라도 같은 화면이 그린다. 그래서 화면이 사라지는 것만 믿지 않고, 창을 띄운 주소를 떠나면 값과 창을 함께 버린다. 창을 닫으면 그 화면의 제목이, 떠났으면 새 화면의 제목이 초점을 받는다.
- 임시 비밀번호의 글자에만 I·l·1과 O·0이 갈리는 고정폭 글꼴을 쓴다 [제안]. 시안의 글꼴은 I와 l이 같은 막대라, 서버가 만드는 값의 절반쯤은 옮겨 적다 틀릴 수 있다. 글꼴은 받지 않고 기기에 있는 것을 `theme.css`의 `--font-gym-secret`에 차례로 적었다. 한글 윈도우의 기본 고정폭 글꼴(`monospace`)도 I와 l이 같아 이름을 먼저 적어야 한다.
- 비밀번호를 보이지 못한 계정은 아이디만 `unseen-password.ts`에 두고 목록 위에 알린다. "확인했어요"를 누를 때까지 남고, 새로고침하거나 다른 계정이 로그인하면 사라진다. 만드는 중에 화면을 떠났거나 센터를 바꾼 뒤 답이 온 때, 응답이 끊겨 X8로 성공을 안 때, 체크하기 전에 창이 말없이 사라진 때(아래 둘)다. 비밀번호 값은 버린다. 다른 화면이나 다른 센터에는 알리지 않는다(U106).
- 창이 열린 채 체크하지 않고 뒤로 가거나 로그아웃하면 묻고, 새로고침과 탭 닫기는 브라우저가 묻는다(`useSecretGuard`). 체크했으면 묻지 않는다.
- 창이 열린 채 다시 읽은 조회가 권한 거절이면 권한을 다시 확인하느라 창과 값이 함께 사라진다. 묻지 않고, 목록에서 보여 드리지 못했다고 알린다. 로그인이 끝난 때(만료, 다른 탭의 로그아웃)는 창과 값만 사라지고 알리지 않는다.
- 다른 사이트로 가면 브라우저가 화면을 멈춰 두었다가 뒤로 올 때 그대로 되살린다. 화면이 숨을 때(`pagehide`) 값을 비워 창이 되살아나지 않게 하고, 돌아온 화면에서 보여 드리지 못했다고 알린다. 체크했으면 알리지 않는다.
- 이미 쓴다고 답한 아이디는 다듬은 값이 같으면 다시 보내지 않고 칸에서 막는다. 화면을 나가면 잊는다.
- 정지 센터의 최고 관리자가 생성 주소로 바로 들어오면 칸은 두고 생성 버튼만 막는다. 시안은 칸도 잠그지만 다른 생성 화면(AW-24, AW-28)과 같게 했다.

<a id="t6-2"></a>

## 6-2 AW-53 코치 상세와 권한

**상태** · 구현했다(2026-12-25). 독립 검증과 실제 서버 확인(6-6)이 남았다.

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-12-staff.html](../flows/flow-12-staff.html)의 `detail`로 시작하는 넷, `edited`, `cut`, `save`로 시작하는 셋, `reset`, `reset-unknown`, `off`, `inactive`, `on`, `suspended`, `list-coach` |
| 문구 | [AW-53](../flows/temp-phrases.md#코치-상세권한-aw-53) |
| 명세 | [ST 2절](../screen-specs-staff.md#staff) |

**만들 파일** · `src/features/staff/CoachDetail.tsx`, `CoachActions.tsx`, `coach-body.ts`

**부를 API**

| 함수 | 메서드와 경로 | 최고 관리자 | 앱 관리자가 더 보내는 것 |
|---|---|---|---|
| `getCoach` | GET `…/coaches/{accountId}` | | |
| `replaceCoachPermissions` | PUT `…/coaches/{accountId}/permissions` | `expectedVersion`, `permissions` | `reason` |
| `resetCoach` | POST `…/coaches/{accountId}/reset` | `expectedVersion` | `reason` |
| `deactivateCoach` | POST `…/coaches/{accountId}/deactivate` | `expectedVersion` | `reason` |
| `reactivateCoach` | POST `…/coaches/{accountId}/reactivate` | `expectedVersion`, `permissions` | 권한 조합이 바뀔 때만 `reason` |

모두 `requestId`를 붙인다. `expectedVersion`은 방금 읽은 `version`이다.

- 권한 저장은 코치를 로그아웃시키지 않고 다음 조작부터 적용된다. 비활성화는 바로 로그아웃된다. 확인창이 이 차이를 알린다.
- 초기화와 재활성화는 임시 비밀번호 창으로 이어진다.
- 비활성 코치는 권한을 다시 확인해야 재활성화할 수 있다. 권한을 바꾸지 않아도 된다.
- `STATE_CHANGED`는 버전이나 활성 상태가 달라졌거나, 아이디가 겹치거나, 정지 센터의 직원이다. 정지부터 확인하고 코치를 다시 읽어 새로 확인받는다.
- 결과 모름이면 버전과 권한, 활성 상태를 다시 읽어 관리자가 보게 한다. 초기화의 결과 모름은 다시 초기화하지 않게 막는다.
- X8의 `operation`은 `replace_coach_permissions`, `reset_coach`, `deactivate_coach`, `reactivate_coach`이고 `input`에 `accountId`를 넣는다.

**역할·정지·폭** · 정지 센터의 최고 관리자는 보기만 한다. PC는 목록 옆, 휴대폰은 새 화면이고 비활성화 버튼은 저장과 떨어뜨린다.

**완료 기준** · 해당 상태가 모두 나온다. 역할 둘과 동작 넷의 본문이 표와 같다. 재활성화에서 권한을 바꿨다가 되돌리면 앱 관리자에게도 사유를 묻지 않는다.

**시험** · Vitest: 동작별 본문, 사유 필요 판정. Playwright: 버전이 달라짐, 초기화 결과 모름, 비활성 코치의 재활성화.

**구현하며 정한 것** · 문구는 [temp-phrases](../flows/temp-phrases.md#코치-상세에서-끝났거나-처리하지-못함-aw-53)에 있다.

- 확인창을 연 때의 코치와 고른 권한을 얼려 두고 그 버전을 보낸다. 창이 열린 사이 뒤에서 다시 읽어도 창의 내용과 보내는 값은 바뀌지 않고, 그사이 바뀌었으면 서버가 거절한다.
- 고르던 권한은 다시 읽어도 남는다. 다른 관리자가 그 코치의 권한이나 활성 여부를 바꿨을 때만 되돌리고 알린다 [제안]. 앞의 확인이 새 권한 위에 얹히지 않게 하려는 것이다. 비밀번호 초기화처럼 버전만 오른 변경은 고른 것을 되돌리지 않는다.
- 네 동작은 한 번에 하나만 한다. 하나가 처리 중이면 떠났다 돌아와도 나머지를 누르지 못한다. 결과를 모를 때는 그 동작만 막는다.
- 결과를 모르던 것은 다시 읽은 버전이 보낸 버전보다 오르면 풀린다. 늦게 처리될 수 있는 요청도 버전이 맞지 않아 거절되기 때문이다. 버전이 그대로면 다시 읽어도 막혀 있다. 초기화는 버전이 올라도 그것이 초기화인지 알 수 없어, 풀면서 옆의 글로 코치에게 먼저 확인하라고 한다 [제안].
- 비밀번호 초기화는 고르던 권한과 관계없어 묻지 않는다. 비활성화는 고르던 것이 사라지므로 나가기를 묻는 창으로 먼저 묻는다.
- 초기화와 재활성화의 임시 비밀번호는 6-1의 규칙 그대로다. 보이지 못했으면 "한 번 더 초기화"하라고 하고, 그 코치의 새 임시 비밀번호를 보이거나 비활성화하면 안내를 거둔다.
- 없는 계정, 다른 센터의 코치, 최고 관리자, 자기 자신의 주소는 서버가 똑같이 403으로 답한다. 권한을 다시 확인해도 그대로면 "이 코치를 볼 수 없어요"다. 계정 ID의 모양이 아닌 주소(400)도 같다.

<a id="t6-3"></a>

## 6-3 AW-50 예약 규칙 설정

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-11-settings.html](../flows/flow-11-settings.html)([목록](../flows/README.md#11-예약-규칙-설정)) |
| 문구 | [AW-50](../flows/temp-phrases.md#예약-규칙-설정-aw-50), [예약 규칙과 센터 생성](../flows/temp-phrases.md#예약-규칙과-센터-생성) |
| 명세 | [AS 2.3절](../screen-specs-account-settings.md#aw-50) |

**만들 파일** · `src/features/settings/BookingRulesPage.tsx`, `RuleFields.tsx`(센터 생성이 함께 쓴다), `rules-form.ts`, `src/lib/duration.ts`

**부를 API** · 최고 관리자와 센터를 고른 앱 관리자만

| 함수 | 메서드와 경로 | 값 |
|---|---|---|
| `getCenterSettings` | GET `…/settings` | 다섯 값 |
| `updateCenterSettings` | PUT `…/settings` | 다섯 값 **모두**, `requestId` → `centerId`. 앱 관리자도 `reason`을 보내지 않는다 |

| 칸 | 키 | 범위 |
|---|---|---|
| 예약 오픈 | `openBeforeMin` | 0~525,600, 예약 마감보다 큼 |
| 예약 마감 | `bookBeforeMin` | 0~525,600 |
| 취소 마감 | `cancelBeforeMin` | 0~525,600 |
| 수업 시작 전 알림 | `remindBeforeMin` | 1~525,600 |
| 대기 정원 | `waitCapacity` | 0~2,147,483,647 |

- 분으로 입력받고 "수업 시작 7일 전"처럼 풀어 보인다. 바꾼 칸에 표시한다.
- 1년을 넘는 **새 값**만 막는다. 이미 저장된 더 큰 값을 그대로 두고 다른 칸을 고치는 것은 막지 않는다. 서버도 같다(V39). 위쪽 오류 요약에는 칸 이름을 앞에 붙이고 칸 아래에는 붙이지 않는다.
- 다섯 값이 모두 지금과 같으면 저장을 막는다.
- 확인창을 열 때 한 번 더 읽어, 처음 읽은 값과 다르면 확인창 대신 바뀌었다고 알리고 고친 값은 남긴다(`drift`). 다시 읽지 못하면 저장하지 않는다.
- 바꾼 값은 **그 뒤에 개설하는 수업부터** 적용된다는 안내를 늘 보인다. 끝나면 다시 읽는다.
- `INTERNAL_ERROR`는 설정이 없는 센터도 이 코드다. 빈 값으로 보이지 않는다. `STATE_CHANGED`는 정지 센터의 최고 관리자다. X8의 `operation`은 `update_center_settings`, `input`은 다섯 값이다.

**역할·정지·폭** · 정지 센터의 최고 관리자는 값만 본다(`suspended`). 코치가 주소로 들어오면 막고 조회를 보내지 않는다(`coach`). PC는 규칙마다 한 줄(현재값, 입력, 풀이), 휴대폰은 카드 한 장씩이고 저장은 아래 고정이다.

**완료 기준** · 상태 12개가 나온다. 525,600과 525,601, 기존 값이 600,000인 센터에서 다른 칸 저장을 시험했다.

**시험** · Vitest: 범위와 순서, 1년 경계, 기존 초과 값, 분 풀이(0분, 90분, 7일). Playwright: 그사이 바뀜, 되돌리기, 나가기.

<a id="t6-4"></a>

## 6-4 AW-05 대시보드

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-5-dashboard.html](../flows/flow-5-dashboard.html)의 `home`, `loading`, `part-error`, `error`, `quiet`, `limited`, `suspended` |
| 문구 | [AW-05](../flows/temp-phrases.md#대시보드-aw-05), [함께 쓰는 문구](../flows/temp-phrases.md#여러-화면에서-함께-쓰는-문구) |
| 명세 | [CM 2.5절](../screen-specs-common.md#aw-05) |

**만들 파일** · `src/features/dashboard/DashboardPage.tsx`, `dashboard-queries.ts`

| 함수 | 메서드와 경로 | 권한 | 값 |
|---|---|---|---|
| `getTodaySummary` | GET `…/dashboard/today` | 모든 직원, 센터를 고른 앱 관리자 | `today`, `asOf`, `classes`(`total`, `hidden`, `cancelled`), `bookings`(`confirmed`, `waiting`), `attendance`(`target`, `present`, `absent`, `unchecked`) |
| `countJoinRequests` | GET `…/join-requests/pending-count` | 회원 등록 신청 관리 | `count`. 없으면 부르지 않고 칸도 숨긴다 |

- 오늘 수업 → 확정 예약 → 출석 미체크 → 등록 승인 대기 순이다. `total`은 폐강을 뺀 수다. 승인 대기에는 `asOf`를 붙이지 않는다.
- 두 조회는 따로 실패한다. 실패한 칸만 오류로 두고 0으로 바꾸지 않는다.
- 일정 조회가 있으면 앞의 셋을 눌러 오늘 일정으로, 신청 관리가 있으면 넷째를 눌러 등록 신청으로 간다. 없으면 숫자만 보인다.
- 단계 1에서 둔 안내를 이 화면으로 바꾼다. 일정 조회가 없는 코치의 첫 화면이다.

**역할·정지·폭** · 정지 센터에서도 조회된다. PC는 네 칸(또는 세 칸)을 나란히 둔다.

**완료 기준** · 일곱 상태가 나온다. 권한 없는 코치에게서 승인 대기 요청이 가지 않는다. 휴대폰은 이름과 값을 한 줄씩 보인다.

**시험** · Playwright: 한쪽만 실패, 0건, 일정 권한 없는 코치, 신청 관리 없는 코치, 네 폭.

<a id="t6-5"></a>

## 6-5 AW-60 처리 이력

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-13-history.html](../flows/flow-13-history.html)([목록](../flows/README.md#13-처리-이력)) | |
| 문구 | [AW-60](../flows/temp-phrases.md#처리-이력-aw-60), [처리 이력과 활동 기록](../flows/temp-phrases.md#처리-이력과-활동-기록) | |
| 명세 | [대상 표시](../screen-specs-common.md#aw-60-target), [행위 고르기](../screen-specs-common.md#aw-60-operations), [07 행위표](../../backend/07-api-specification.md#draft-y9-operations) | 36개 행위의 이름과 묶음, 대상 이름 |

**만들 파일** · `src/features/history/HistoryPage.tsx`, `HistoryRow.tsx`, `HistoryDetail.tsx`, `operations.ts`(행위 이름표. 단계 7의 활동 기록이 함께 쓴다), `history-queries.ts`

| 함수 | 메서드와 경로 | 권한 | 값 |
|---|---|---|---|
| `listActivities` | GET `…/activities` | 관리자 활동 이력 조회 | `fromDate`, `untilDate`(그날 제외), `operation?` |
| `getActivity` | GET `…/activities/{eventId}` | 같음 | 목록의 값과, 최고 관리자·앱 관리자에게만 `reason`, `before`, `after` |

- 처음 기간은 최근 7일이다. 화면의 종료일은 그날까지 포함하고 보낼 때 하루를 더한다. 93일을 넘으면 보내지 않는다. 고르지 않은 행위는 키를 뺀다.
- 받은 배열을 20건씩 더 보인다. 한 건은 **누른 줄 아래로 펼치고** 그때 `getActivity`를 부른다. PC와 휴대폰이 같다.
- `actorRole`이 `app_admin`이면 "앱 관리자"만 보인다. 직원은 `actorLoginId`다. 없을 수도 있다.
- `targetLabel`과 `targetId`는 볼 수 있을 때만 온다. 없으면 대상 종류 이름만 쓰고 다른 목록에서 채우지 않는다. `memberName`은 따로 보인다.
- `reason`, `before`, `after`가 없으면 칸을 그리지 않는다. 전후 값의 모양은 행위마다 다르다([07의 표](../../backend/07-api-specification.md#draft-q63)).
- 이동 버튼은 수업, 코치, 공지, 템플릿에만 있다. `targetId`가 있고 그 화면의 권한이 있을 때만 보인다. 지운 공지를 열면 목록으로 가서 알린다.
- 모르는 행위가 오면 줄을 숨기지 않고 이름만 확인하지 못했다고 보인다 [제안].
- 권한을 잃거나 센터를 바꾸면 펼친 내용까지 지운다.

**오류** · `INVALID_INPUT`은 조건을 남긴다. 한 건의 `ACCESS_DENIED`는 없는 기록과 다른 센터를 가르지 않는다. X8은 쓰지 않는다.

**역할·정지·폭** · 최고 관리자와 앱 관리자는 사유와 전후 값을 보고 이력 조회 코치는 보지 못한다. 정지 센터에서도 조회된다. PC는 표, 휴대폰은 카드다.

**완료 기준** · 상태 19개가 나온다. `ActivityOperation`의 36개가 이름표에 모두 있다는 것을 타입으로 막는다(`Record<ActivityOperation, …>`). 코치 응답에 사유 칸이 없다.

**시험** · Vitest: 기간 계산(하루 더하기, 93일과 94일), 이름표, 전후 값 모양. Playwright: 펼치기 실패, 대상 이름 없음, 이동 버튼의 권한, 지운 공지.

<a id="t6-6"></a>

## 6-6 실제 서버로 처음부터 끝까지

1. 코치를 만들고 임시 비밀번호로 로그인해 바꾼다. 권한을 하나 거두고, 코치 창에서 다음 조작에 메뉴와 자료가 사라지는지 본다.
2. 코치 비밀번호를 초기화하고 비활성화한다. 열려 있던 코치 창이 로그인 화면으로 가는지 본다. 재활성화한다.
3. 예약 규칙을 바꾸고 새 수업을 개설해 수업 상세의 네 시각이 새 규칙과 맞는지 본다. 먼저 있던 수업은 그대로인지 본다.
4. 대시보드의 숫자를 일정과 명단에서 센 값과 견준다.
5. 단계 3~6에서 한 일이 처리 이력에 있는지, 앱 관리자가 한 일의 사유가 최고 관리자와 앱 관리자에게만 보이고 이력 조회 코치에게는 보이지 않는지 본다.

## 시험 자료

단계 2~5의 자료를 쓴다. 6-6을 시작할 때 `seedLocal`을 한 번 더 돌린다([시험 자료 준비](../implementation-plan.md#testdata)).

- **도구가 주는 것** · 센터 A와 B, 최고 관리자, 앞으로의 수업. 센터 A의 오늘 수업은 대개 예약이 없는 10시와 19시뿐이라 대시보드에서 볼 출석과 진행 중인 수업은 [단계 4](stage-4-attendance-notice.md#testdata)처럼 더한다.
- **더할 것** · 권한 회수, 초기화, 비활성화에 쓸 코치 하나와 이력 조회 코치 하나를 코치 생성 화면으로 만든다. `local-coach`는 다른 확인에 다시 쓰므로 초기화하거나 비활성화하지 않는다.
- **예약 규칙** · 확인이 끝나면 원래 값으로 되돌린다. 바꾼 채로 두면 도구가 다음에 채우는 수업에도 그 규칙이 적용된다.

이력은 앞에서 한 일로 쌓인다. 1년을 넘는 예약 규칙은 서버가 새로 받지 않으므로 가짜 응답으로만 본다.

## 위험

- **임시 비밀번호가 남음** · 공통 변경 훅은 결과를 저장한다. 이 필드만 빼는 처리를 빠뜨리기 쉽다.
- **권한 회수의 늦은 반영** · 코치의 화면은 다음 요청의 거절로 안다. 실시간으로 바뀌지 않는 것이 정상이다.

## 끝났을 때 사용자에게 보여 줄 것

코치 만들기와 권한 고르기, 코치로 로그인했을 때의 차이, 예약 규칙 바꾸기, 대시보드와 이력.
