# 단계 3 · 등록 승인, 수업 개설, 수강권 등록

[구현계획](../implementation-plan.md) · 앞 [단계 2](stage-2-lookup.md) · 다음 [단계 4](stage-4-attendance-notice.md)

회원이 앱에서 예약할 수 있게 되기까지 센터가 하는 세 가지 일을 만든다. 순서는 [START 6절](../START.md#order)의 **등록 승인 → 수업 종류와 수업 개설 → 수강권 등록**이다. 이 일을 시작하는 회원 목록·상세와 수업 일정은 [단계 2](stage-2-lookup.md)에서 만들었고, 여기서 그 화면에 버튼을 붙인다. 서버 자료를 바꾸는 첫 단계이므로 모든 변경 화면이 함께 쓰는 부품부터 만든다.

## 목표와 결과

- **사용자에게 보이는 결과** · 등록 신청을 보고 승인하거나 거절한다. 수업 종류를 만들고 수업을 한 회차씩 개설해 일정에서 확인한다. 회원 상세에서 수강권을 등록한다.
- **시작 조건** · 단계 2가 끝났고 사용자가 화면을 봤다. 3-6에는 [시험 자료](#testdata)가 필요하다.
- **완성하는 화면** · AW-10, AW-11, AW-21, AW-24, AW-30. 단계 2의 AW-13에 수강권 등록 버튼을, AW-20에 수업 개설 버튼을, AW-22에 "이 수업으로 새로 개설"을 붙인다.
- **제외** · 출석·대리 취소·폐강(단계 4), 수업 수정·템플릿·수강권 상세(단계 5), 여러 날짜 한 번에 개설, 연결 해제(38).

## 작업 목록

| 번호 | 작업 | 선행 | 화면 |
|---|---|---|---|
| [3-1](#t3-1) | 변경 처리와 입력 공통 부품 | 2-4 | 없음 |
| [3-2](#t3-2) | 등록 신청 목록, 신청 검토, 대기 건수 | 3-1, 2-2 | AW-10, AW-11 |
| [3-3](#t3-3) | 수업 종류 | 3-1 | AW-24 |
| [3-4](#t3-4) | 수업 개설(직접 입력, 복사) | 3-3, 2-3 | AW-21, AW-20·22의 진입 |
| [3-5](#t3-5) | 수강권 등록 | 3-3, 2-2 | AW-30, AW-13의 진입 |
| [3-6](#t3-6) | 실제 서버로 처음부터 끝까지 | 3-2~3-5 | 위 전부 |

3-1이 병합된 뒤 3-2는 3-3~3-5와 나란히 할 수 있고, 3-3이 병합된 뒤 3-4와 3-5는 서로 나란히 할 수 있다([나란히 하는 규칙](../implementation-plan.md#parallel)).

<a id="t3-1"></a>

## 3-1 변경 처리와 입력 공통 부품

뒤의 모든 변경 화면이 쓴다. 여기서 잘못되면 모든 화면이 두 번 처리되거나 결과를 잘못 알린다. 설계는 [변경 처리](../implementation-plan.md#command)와 [폼](../implementation-plan.md#forms)에 있다.

**만들 파일**

| 파일 | 하는 일 |
|---|---|
| `src/command/run-command.ts` | R 만들기, 503 자동 재시도, 결과 확인(X8), 결과 네 갈래 |
| `src/command/command-store.ts` | 처리 중과 결과 모름을 화면 밖에서 들고 있기, 같은 대상의 같은 동작 막기 |
| `src/command/use-command.ts` | 화면이 쓰는 훅. 끝난 뒤 화면이 넘어갈 때까지 막기, 늦게 안 완료 알리기 |
| `src/command/repeat-press.ts` | 끝난 뒤 똑같은 것을 거듭 누르는지, 보내는 내용으로 가르기 |
| `src/access/check-suspended.ts`, `suspended-notice.ts` | 변경이 409로 거절된 뒤 센터가 정지됐는지 확인하기와 그 안내. 3-2와 3-3부터 쓴다 |
| `src/ui/SmallDialog.tsx` | 휴대폰에서도 가운데에 뜨는 작은 창의 틀 |
| `src/ui/ConfirmDialog.tsx` | 요약, 생기는 일, 미리 알릴 말, 처리 중, 일시 장애, 그사이 바뀜, 결과 모름. 휴대폰에서 화면 전체이고, `small`을 주면 `SmallDialog`의 틀을 쓴다([쓰는 창](../implementation-plan.md#layout)) |
| `src/ui/ReasonField.tsx` | 앱 관리자 사유 칸 |
| `src/forms/` | 칸 부품(글자, 여러 줄, 숫자, 날짜, 시각, 하나 고르기, 여러 개 고르기), 글자 수, 오류 요약(`ErrorSummary`), 아래 고정 실행 줄(`FormBar`) |
| `src/forms/use-leave-guard.ts`(`useLeaveGuard`), `LeaveDialog.tsx` | 저장 전 나가기, 처리 중 나가기 확인. 창은 `SmallDialog`를 쓴다 |
| `src/lib/text.ts` | 코드 포인트 글자 수, 앞뒤 공백 빼기 |
| `src/lib/datetime.ts`(2-1의 파일에 더하기) | 날짜 칸과 시각 칸의 값으로 보낼 시각 만들기(`+09:00`) |

**부를 API** · `getCommandResult` POST `/api/v1/command-results/query`(앞에 `/admin`이 없다). 본문은 `{operation, requestId, centerId, input}`이고 `{state: 'DONE', result}` 또는 `{state: 'UNKNOWN'}`을 받는다. `input`은 원 요청의 경로 대상과 본문에서 `requestId`와 최상위 `centerId`만 뺀 것이다. 계약의 입력 타입이 null을 받는 칸만 `null`로 적고, 타입에 없거나 `?`인 키는 넣지 않는다.

**막을 대상** · 결과를 모를 때 무엇을 막을지는 [동작별 `target` 표](../implementation-plan.md#command-target)로 정해져 있다. 표를 `command`의 함수 하나로 옮기고 화면은 그 함수를 부른다.

**앞 단계에서 미룬 것** · 센터 전환과 로그아웃에서 나가기와 처리 중을 묻는 것을 1-3, 1-5의 함수에 잇는다.

**시험할 화면** · 이 부품을 쓰는 화면이 아직 없다. 입력 칸 하나와 확인창 둘을 둔 시험용 화면을 `import.meta.env.DEV`일 때만 주소에 올려 Playwright로 본다. 빌드 결과에는 들어가지 않는다 [제안].

**시안** · 확인창과 상태는 [flow-7-passes.html](../flows/flow-7-passes.html)의 `new-ask`, `new-unknown`, `new-leave`, [flow-8-class-new.html](../flows/flow-8-class-new.html)의 `edit-busy-leave`, `edit-error`가 본보기다. 입력 부품의 뜻은 [시안 안내의 입력 화면 부품](../flows/README.md#입력-화면-부품), 문구는 [여러 화면에서 함께 쓰는 문구](../flows/temp-phrases.md#여러-화면에서-함께-쓰는-문구)에 있다. 늦게 안 완료와 정지 확인의 문구는 [변경 처리의 안내](../flows/temp-phrases.md#변경-처리의-안내) [확정 U102]다.

**완료 기준(시험으로 확인)**

- 확인창의 실행을 연달아 눌러도 요청은 한 번이고 R은 하나다. 답이 온 뒤 화면이 넘어가거나 창이 닫힐 때까지 계속 눌러도 같다.
- 확인창 없이 저장하고 머무는 화면에서도 완료, 거절, 결과 모름 뒤에 똑같은 것을 이어 누르면 나가지 않는다. 마우스, Enter, 스페이스, 손가락이 같다. 대상이나 값이 다르면 바로 나가고, 출석, 결석, 출석처럼 되돌리는 것도 나간다.
- 409 뒤 정지됐는지 확인하지 못하면 안내에서 다시 확인할 수 있고, 답을 받을 때까지 창을 닫아도 실행이 다시 열리지 않는다.
- 늦게 안 완료가 여럿이면 하나씩 차례로 알린다.
- 503이면 같은 R과 입력으로 두 번까지만 다시 간다. 세 번째도 503이면 "다시 시도"를 보이고, 사용자가 누르면 같은 R을 쓴다.
- 응답 없음과 500이면 변경을 다시 보내지 않고 X8을 부른다. DONE이면 완료, UNKNOWN이면 결과 모름이다. X8이 403이나 400이면 거기서 멈추고 결과 모름으로 둔다.
- 401이면 갱신한 뒤 같은 R로 한 번 다시 보낸다.
- 결과 모름인 대상은 같은 동작의 버튼만 막히고, 다른 대상과 다른 동작은 막히지 않는다. 만들기는 표의 값이 같은 동안만 막히고 값을 바꾸면 풀린다. 센터 A에서 막힌 이름을 센터 B에서는 쓸 수 있다.
- 센터를 바꾼 뒤에도 X8은 원래 센터 ID로 간다. 결과는 새 센터 화면에 나오지 않는다.
- 로그아웃하거나 세션이 끝난 뒤 같은 계정으로 다시 로그인하면 남은 건을 X8로 한 번 확인한다. 다른 계정이면 버린다. 새로고침하면 사라진다.
- 처리 중에 로그아웃을 누르면 [계정 메뉴](../flows/temp-phrases.md#계정-메뉴-aw-04)의 `logout` 확인창이 나온다(단계 1에서 미룬 부분).
- 360px에서 확인창은 화면 전체이고 나가기 확인과 `small`인 확인창은 가운데 작은 창이다.
- 오류 요약을 누르면 그 칸으로 초점이 간다. 처리 중인 확인창은 Esc로 닫히지 않는다.
- 이모지와 한글을 섞은 100자, 101자 글의 세기가 서버와 같다(`[...글].length`).
- 저장 전 나가기는 메뉴, 센터 전환, 뒤로 가기, 로그아웃에서 묻는다. 새로고침과 탭 닫기는 브라우저 기본 확인을 쓴다.

<a id="t3-2"></a>

## 3-2 AW-10 등록 신청 목록, AW-11 신청 검토

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-6-requests.html](../flows/flow-6-requests.html) 전체([상태 목록](../flows/README.md#6-등록-신청)) | 상태 24개 |
| 문구 | [AW-10](../flows/temp-phrases.md#등록-신청-목록-aw-10), [AW-11](../flows/temp-phrases.md#신청-검토-aw-11) | |
| 명세 | [MB 3절](../screen-specs-members.md#aw-11) | 승인 경로별 보내는 값 |

**만들 파일** · `src/features/requests/RequestsPage.tsx`, `RequestReview.tsx`, `LinkChoice.tsx`, `CandidateDetail.tsx`, `request-form.ts`, `requests-queries.ts`, `src/frame/pending-count.ts`

**부를 API** · 권한은 모두 회원 등록 신청 관리(`application_manage`)다. `getCenterMember`만 회원 조회(`member_read`)이고 신청 관리를 고르면 함께 선택된다.

| 함수 | 메서드와 경로 | 보내는 값 | 받는 값과 주의 |
|---|---|---|---|
| `listJoinRequests` | GET `…/join-requests` | 없음 | `joinRequestId`, `requestedAt`, `consented`, 이름·번호·생년월일·성별, `profileVersion`. 대기 중만, 신청 시각순 |
| `countJoinRequests` | GET `…/join-requests/pending-count` | 없음 | `count`. 날짜 제한 없음 |
| `listLinkCandidates` | GET `…/join-requests/{joinRequestId}/link-candidates` | 없음 | `mode`(`new`/`reconnect`/`restore`), `review`, `profileVersion`, `candidates[]`(`centerMemberId`, `previousSnapshotId`, `nameMatches`, `birthDateMatches`) |
| `getCenterMember` | GET `…/members/{centerMemberId}` | 없음 | 펼친 후보의 예전 정보. 펼칠 때만 부른다 |
| `approveJoin` | POST `…/join-requests/{joinRequestId}/approve` | 아래 표 | `joinRequestId` |
| `rejectJoin` | POST `…/join-requests/{joinRequestId}/reject` | `requestId`만 | `joinRequestId`. 사유는 누구에게도 받지 않는다 |
| `getApprovedLink` | GET `…/join-requests/{joinRequestId}/link` | 없음 | `centerMemberId`. 승인된 신청만 |

| 서버의 `mode`와 고른 것 | 보내는 `mode` | `centerMemberId`, `previousSnapshotId` | 두 번째 확인 |
|---|---|---|---|
| `new` | `new` | 둘 다 null | 없음 |
| `reconnect` | `reconnect` | 받은 후보의 쌍 | 없음 |
| `restore`에서 후보 | `restore` | 고른 후보의 쌍 | 있음 |
| `restore`에서 새 회원 | `new` | 둘 다 null | 없음 |

`review`는 받은 값 그대로, `confirmed`는 확인을 모두 마친 뒤 `true`다.

**동작**

- 목록은 받은 배열 안에서 이름과 번호로 거른다. `consented`가 false면 "동의 확인 안 됨"을 보인다.
- 검토를 열면 `listLinkCandidates`를 부르고 목록의 `profileVersion`과 다르면 선택을 버리고 목록부터 다시 읽는다. 주소로 바로 들어온 때도 목록을 먼저 읽는다.
- `restore`는 미리 골라 두지 않는다. 후보는 "예전 기록 1"처럼 번호로 부르고 이름·생년월일이 같은지만 보인다. 펼쳐야 예전 정보를 읽고, 펼쳤다고 선택되지 않는다.
- 승인이 끝나면 `getApprovedLink`로 회원을 받아 "회원 상세로 가기"를 보인다. 목록과 대기 건수를 다시 읽는다.
- 거절이 끝나면 화면과 캐시의 신청자 정보를 지우고 목록으로 간다.
- 예전 기록을 이을 때의 두 번째 확인은 `repeat-press.ts`의 `holdUntilShown`으로 "다음"을 이어 누른 것을 막는다. 화면이 멈췄다 한꺼번에 처리해도, 둘째 창이 나온 지 1초가 지나고 손도 1초 멈춘 뒤에 누른 것만 보낸다 [제안 간격].
- 이 탭에서 승인하거나 거절한 신청을 다시 열면 "처리를 마친 신청이에요"라고 한다([문구](../flows/temp-phrases.md#여기서-처리를-마친-신청을-다시-엶-aw-11)) [제안]. 신청의 ID만 메모리에 두므로 새로고침한 뒤에는 `gone`의 문구다.
- 처리하지 못했거나 돌아왔을 때, 늦게 끝난 것을 알았을 때의 [문구](../flows/temp-phrases.md#등록-신청의-처리와-돌아옴-aw-10-aw-11)는 [확정 U103]이다.
- 대기 건수는 PC의 `회원` 아이콘과 `등록 신청`, 휴대폰의 `등록 신청` 탭에 같은 값으로 보인다. 센터가 정해졌을 때, 목록을 읽을 때, 승인·거절 뒤에 다시 센다. 주기적으로 읽지 않는다. 0이면 숫자를 숨기고, 실패하면 숫자만 지운다. 권한이 없으면 부르지 않는다.

**오류**

| 호출 | 코드 | 처리 |
|---|---|---|
| 후보 조회 | `ACCESS_DENIED` | 대기 중이 아닌 신청도 이 코드다. `gone` 상태를 보이고 권한을 다시 확인한 뒤 목록으로 |
| 승인 | `STATE_CHANGED` | 신청·동의·후보가 바뀌었거나 정지 센터의 직원이다. 정지부터 확인하고, 아니면 고른 것을 버리고 목록과 후보를 다시 읽는다(`approve-changed`) |
| 거절 | `STATE_CHANGED` | 정지부터 확인하고 목록을 다시 읽는다. 아직 있으면 다시 검토한다 |
| 승인한 회원 찾기 | `ACCESS_DENIED` | 승인을 취소로 보지 않는다. 목록으로 가고 회원은 회원 목록에서 찾게 한다 |
| 승인·거절 | 결과 모름 | 목록에서 사라졌다는 것만으로 성공이라고 말하지 않는다 |

X8의 `operation`은 `approve_join`, `reject_join`이다. `input`에는 `joinRequestId`를 넣고, 승인은 `mode`, `review`, `centerMemberId`, `previousSnapshotId`, `confirmed`까지 넣는다.

**역할과 정지** · 앱 관리자도 같은 값을 보낸다. 사유는 없다. 정지 센터의 직원에게는 승인과 거절을 막는다.

**폭** · PC는 목록 옆에 검토를 나란히, 태블릿과 휴대폰은 한 화면씩. 휴대폰의 승인·거절은 아래에 고정한다.

**완료 기준** · 상태 목록 24개가 나온다. 네 가지 승인 경로의 요청 본문이 위 표와 같다. 두 번째 확인을 닫으면 아무것도 가지 않는다. 화면이 1초 멈춘 사이 "다음"을 두 번 눌러도 가지 않는다. 거절 뒤 뒤로 가기를 눌러도 신청자 정보가 보이지 않는다. 이름과 번호가 주소에 없다.

**시험** · Vitest: 경로별 본문 만들기. Playwright: 네 경로, 그사이 바뀜, 결과 모름, 권한 없는 코치, 360과 1440.

<a id="t3-3"></a>

## 3-3 AW-24 수업 종류

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-9-templates.html](../flows/flow-9-templates.html)의 `types`로 시작하는 상태([목록](../flows/README.md#9-수업-템플릿종류)) |
| 문구 | [AW-24](../flows/temp-phrases.md#수업-종류-aw-24), [수업 개설과 종류](../flows/temp-phrases.md#수업-개설과-종류) |
| 명세 | [CL 6절](../screen-specs-classes.md#aw-24) |

**만들 파일** · `src/features/class-types/ClassTypesPage.tsx`, `class-types-queries.ts`, `class-type-form.ts`

**부를 API**

| 함수 | 메서드와 경로 | 권한 | 값 |
|---|---|---|---|
| `listClassTypes` | GET `…/class-types` | 수강권 조회, 수강권 관리, 수업 관리 중 하나 | `classTypeId`, `name`, `createdAt`. 이름순 |
| `createClassType` | POST `…/class-types` | 수업 관리(`class_manage`) | `name`, `requestId` → `classTypeId` |

**동작**

- 이름은 앞뒤 공백을 뺀 값으로 비교하고, 확인창에 보이고, 50자를 세고, 보낸다. 가운데 공백은 그대로 둔다. 서버는 다듬지 않는다.
- 같은 이름이 있으면 알리기만 한다. 목록에서 같은 이름은 만든 시각으로 구별한다.
- 만들기는 늘 확인창을 거친다. 3-1의 확인창을 `small`로 열어 휴대폰에서도 가운데 작은 창이다. 취소하면 입력이 남고 초점이 돌아온다.
- 수업 개설에서 왔으면 만든 뒤 돌아가 그 종류를 골라 둔다. 개설 화면에 적던 내용은 잃지 않는다. 개설 화면이 주소로 `classTypeId`만 받고, 적던 값은 메모리에 잠시 둔다 [제안].
- 개설 화면은 `…/class-types?from=class-new`로 보내고 자기 주소의 `date`, `copy`, `template`을 그대로 붙인다. 만들면 `…/classes/new`에 그 셋과 `type=<만든 종류의 ID>`를 붙여 돌아가고, 만들지 않고 돌아가면 `type`이 없다. `from`이 `class-new`가 아니면 개설에서 온 것으로 보지 않는다. 돌아갈 주소 자체는 주소로 받지 않는다 [제안].
- 이름 바꾸기, 지우기, 숨기기는 없다.

**오류** · `INVALID_INPUT`은 칸에 안내하고 결과 모름의 안내에는 "다시 읽기"를 둔다([문구](../flows/temp-phrases.md#수업-종류를-만들지-못함-aw-24)) [확정 U104]. `STATE_CHANGED`는 정지 센터의 직원이다. 목록을 읽지 못해도 만들 수 있고, 만든 종류는 이번 화면에서만 고를 수 있다. 결과 모름이면 **다듬은 이름이 같은 만들기만** 막고 다른 이름은 만들 수 있다. 이름이 같은 종류가 늘었는지 관리자가 보게 하고 화면이 단정하지 않는다. X8의 `operation`은 `create_class_type`, `input`은 `{name}`이다.

**역할·정지·폭** · 앱 관리자도 `reason` 없이 같은 값을 보낸다. 정지 센터의 직원은 목록만 본다. PC는 위에 이름 칸과 만들기, 아래에 목록이고 휴대폰은 같은 순서의 한 열에 카드, 만들기 버튼은 아래 고정이다.

**완료 기준** · `types`, `types-from`, `types-empty`, `types-error`, `types-same`, `types-invalid`, `types-ask`, `types-ask-same`, `types-unknown`, `types-suspended`가 나온다. "  그룹  수업 "을 넣으면 `그룹  수업`이 간다. 결과 모름 뒤 같은 이름은 막히고 다른 이름은 만들어진다.

**시험** · Vitest: 이름 다듬기와 50자 경계. Playwright: 같은 이름, 확인창 취소, 개설에서 온 것으로 열어 만들면 돌아가는 주소에 만든 종류의 ID가 있음(개설 화면에서 그 종류가 골라지는지는 3-4에서 본다), 360과 1440.

<a id="t3-4"></a>

## 3-4 AW-21 수업 개설

| 볼 것 | 위치 | 왜 여나 |
|---|---|---|
| 시안 | [flow-8-class-new.html](../flows/flow-8-class-new.html)의 `new`, `new-date`, `new-copy`, `new-filled`, `new-end`, `new-invalid`, `new-types`, `new-types-empty`, `new-leave`, `ask`, `ask-past`, `ask-invalid`, `ask-unknown`, `new-suspended`, `new-denied`([목록](../flows/README.md#8-수업-개설수정)), [flow-4-classes.html](../flows/flow-4-classes.html)의 `home`, `noclass`, `more` | 진입 버튼의 자리. 템플릿 상태는 단계 5 |
| 문구 | [AW-21](../flows/temp-phrases.md#수업-개설-aw-21), [수업 개설과 종류](../flows/temp-phrases.md#수업-개설과-종류) | |
| 명세 | [CL 3절](../screen-specs-classes.md#aw-21) | 칸마다의 검사와 보내는 값 |

**만들 파일** · `src/features/classes/ClassNewPage.tsx`, `ClassFields.tsx`(템플릿과 수정이 함께 쓴다), `ClassNewLink.tsx`(진입 버튼), `class-form.ts`, `class-new-address.ts`, `end-time.ts`, `src/forms/class-draft.ts`(종류를 만드는 동안 적던 값을 맡아 둔다). 고칠 파일 `SchedulePage.tsx`, `ClassDetail.tsx`, `ClassInfo.tsx`, `src/features/class-types/ClassTypesPage.tsx`(만든 종류의 ID와 이름을 적던 값과 함께 둔다)

**부를 API** · `createClass` POST `…/classes`, 수업 관리. 종류는 `listClassTypes`, 복사는 `listAdminClasses`의 `classIds` 한 건.

| 칸 | 키 | 화면 검사 | 보낼 때 |
|---|---|---|---|
| 수업 종류 | `classTypeId` | 하나 고름 | |
| 제목 | `title` | 비었거나 공백뿐, 100자 | 그대로 |
| 설명 | `description` | 2,000자 | 비우면 `""`. 키는 늘 보낸다 |
| 강사 이름 | `instructorName` | 50자 | 비우면 `""`. null은 안 된다 |
| 시작, 종료 | `startsAt`, `endsAt` | 시작 < 종료, 시작 날짜 9999-12-30까지 | `2027-01-10T18:00:00+09:00` 꼴. 초를 꼭 넣는다 |
| 정원 | `capacity` | 1~2,147,483,647 정수 | 숫자로 보낸다. 문자열은 거절된다 |
| 대기 정원 | `waitCapacity` | 비우거나 0 이상 정수 | 비우면 null |
| 노출 여부 | `isVisible` | 직접 고름. 미리 골라 두지 않는다 | |

**동작**

- 예약 오픈·예약 마감·취소 마감·알림 시각은 입력받지 않고 서버가 정한다는 안내만 둔다. 센터 설정의 현재값은 보이지 않는다([확정 U12]).
- **진입 버튼을 붙인다** · 수업 관리(`class_manage`)가 있을 때만 일정 위와 수업이 없는 날에 "수업 개설", 수업 상세에 "이 수업으로 새로 개설"을 둔다. 1280px보다 좁으면 수업 상세의 버튼은 더보기 안에 둔다. 더보기의 폐강과 수정은 아직 없다(작업 4-3, 5-3). 정지 센터의 직원에게는 막힌 채로 보이고 이유를 잇는다. 수업이 없는 날의 버튼은 정지 센터의 직원에게 두지 않는다.
- 일정의 하루 보기에서 왔으면 그 날짜를 채운다.
- 정해진 길이가 없으면 종료 날짜를 시작 날짜와 같게 채운다. 관리자가 종료 날짜를 하루 뒤로 고쳤으면 시작 날짜를 옮긴 만큼 함께 옮긴다. 종료 날짜를 먼저 골랐으면 시작 날짜보다 앞일 때만 바꾼다 [제안].
- 복사로 왔으면 종류·제목·설명·강사·정원·대기 정원·노출을 채우고 날짜와 시작은 비운다. 시작을 고르면 원래 길이로 종료를 채운다. 관리자가 종료를 직접 고치면 더는 따라 바꾸지 않는다.
- 시작이 지금(화면 시계, 한국 시간)보다 앞이면 확인창에서 알리기만 하고 막지 않는다.
- 끝나면 받은 `classId`로 수업 상세를 연다. 일정도 다시 읽는다. 개설 주소를 상세의 주소로 바꿔, 뒤로 가도 이미 개설한 입력이 나오지 않는다 [제안].
- 복사할 수업을 볼 수 없으면(없거나 다른 센터의 수업) 복사하지 않고 일정으로 돌아가 수업 상세와 같은 문구로 알린다 [제안].
- "템플릿 불러오기" 버튼은 단계 5에서 켠다.

**수업 종류를 만들고 올 때** · 주소의 모양은 [3-3의 동작](#t3-3)에 있다.

- 주소로 받은 `date`, `copy`, `template`, `type`은 형식을 확인하고 틀리면 버린다. 수업 종류 화면은 이 값을 검사하지 않는다.
- 적던 값은 주소가 아니라 메모리에 둔다. 만든 뒤 개설에서 뒤로 가면 `type`이 없는 앞의 개설 주소가 열린다.
- 종류를 만들러 보낼 때는 적던 값을 메모리에 둔 뒤 나가기 확인 없이(`leaveNow`) 옮긴다.
- 종류 목록을 읽지 못했으면 방금 만든 종류의 이름을 메모리에서 보인다. 종류를 만들 때 ID와 이름을 적던 값과 함께 둔다. 새로고침해 이름을 잃었으면 "수업 종류를 불러오지 못했어요"로 둔다.
- 맡아 둔 값은 같은 주소의 개설 화면이 한 번 채우고 비운다. 종류 화면에서 개설이 아닌 곳으로 가면 나가기를 묻고, 나가면 비운다. 세션이나 센터가 바뀌거나 수업 관리 권한을 잃어도 비운다 [제안].

**오류** · `ACCESS_DENIED`는 다른 센터의 종류도 이 코드다. 권한을 확인한 뒤 종류를 다시 읽는다. 확인하는 동안 화면이 내려가므로 적던 값을 맡겼다가 다시 채우고, 고른 종류가 목록에 없으면 고르지 않은 것으로 둔다 [제안]. `STATE_CHANGED`는 정지 센터의 직원이다. 결과 모름이면 **시작 시각과 제목이 같은 개설만** 막고 다른 수업은 개설할 수 있다. 일정에서 같은 시각과 제목을 관리자가 보게 한다. X8의 `operation`은 `create_class`이고 보낸 시각 문자열을 **그대로** 넣는다.

**역할·정지·폭** · 앱 관리자도 `reason` 없이 같은 값을 보낸다. 정지 센터의 직원에게는 개설을 막고 이유를 보인다(`new-suspended`). PC는 두 열(왼쪽 종류·제목·설명·강사, 오른쪽 일시·정원·노출), 휴대폰은 한 열이다.

**완료 기준** · 위 상태가 나온다. 자정을 넘는 수업, 하루를 넘는 종료 날짜, 화면 시간대가 다른 PC에서 보내는 시각이 맞다. 본문에 `reason`이나 원래 수업의 ID가 없다. 결과 모름 뒤 같은 시작과 제목은 막히고 제목이나 시작을 바꾸면 개설된다. 수업 관리가 없는 코치에게는 진입 버튼이 하나도 없다.

**시험** · Vitest: 시각 문자열, 종료 채우기, 본문 만들기. Playwright: 복사, 종류 만들고 돌아오기, 결과 모름, 360의 아래 고정 버튼.

<a id="t3-5"></a>

## 3-5 AW-30 수강권 등록

| 볼 것 | 위치 |
|---|---|
| 시안 | [flow-7-passes.html](../flows/flow-7-passes.html)의 `new`로 시작하는 9개([목록](../flows/README.md#7-수강권)) |
| 문구 | [AW-30](../flows/temp-phrases.md#수강권-등록-aw-30) |
| 명세 | [MB 6절](../screen-specs-members.md#aw-30) |

**만들 파일** · `src/features/passes/PassNewPage.tsx`, `pass-form.ts`. 고칠 파일 `MemberDetail.tsx`, `PassList.tsx`

**부를 API** · `issuePass` POST `…/passes`, 수강권 관리(`pass_manage`). 화면을 열 때 `getCenterMember`로 회원 이름·상태·`today`를, `listClassTypes`로 종류를 읽는다.

| 칸 | 키 | 화면 검사 | 보낼 때 |
|---|---|---|---|
| 수강권 이름 | `name` | 공백뿐, 100자 | 그대로 |
| 종류 | `kind` | 하나 고름 | `count` 횟수제 / `unlimited` 기간제 |
| 시작일, 종료일 | `startsOn`, `endsOn` | 시작 ≤ 종료 ≤ 9999-12-31. 지난 날짜도 막지 않는다 | `YYYY-MM-DD` |
| 전체 횟수 | `totalUses` | 횟수제만 필수, 0 이상 | 기간제는 null |
| 취소 가능 횟수 | `cancelLimit` | "제한 없음"이거나 0 이상 | 제한 없음은 null. `0`과 다르다 |
| 홀딩 일수, 횟수 | `holdDaysLimit`, `holdCountLimit` | 필수, 0 이상 | |
| 예약 가능한 종류 | `classTypeIds` | 한 개 이상 | 중복 없음 |
| 회원 | `centerMemberId` | 칸 없음 | |

- **진입 버튼을 붙인다** · 회원 상세의 수강권 제목 옆에 "수강권 등록"을 둔다. 수강권 관리(`pass_manage`)가 있을 때만 보인다. 회원이 `active`가 아니거나 정지 센터의 직원이면 막고 이유를 보인다([MB 5절](../screen-specs-members.md#aw-13)).
- 종류를 바꾸면 전체 횟수 칸을 켜고 끈다. 이름으로 횟수를 채워 주지 않는다.
- 회원이 `active`가 아니거나 종류를 읽지 못했으면 등록을 막고 이유를 보인다.
- 확인창에 요약과 "수업 종류, 홀딩 한도, 취소 가능 횟수가 틀리면 회수하고 다시 등록해야 한다"는 뜻을 보인다.
- 끝나면 회원 상세로 돌아가 다시 읽는다. 회원에게 알림이 갔다는 말을 함께 보인다.

**오류** · `ACCESS_DENIED`에는 등록되지 않은 회원과 다른 센터의 종류도 들어 있다. 권한을 확인한 뒤 회원과 종류를 다시 읽는다. `STATE_CHANGED`는 정지 센터의 직원이다. 결과 모름이면 **그 회원의** 등록을 다시 하지 못하게 막는다. 다른 회원에게는 등록할 수 있다. **돈을 받은 횟수가 두 번 들어갈 수 있어 가장 조심할 자리다.** X8의 `operation`은 `issue_pass`이고 `totalUses`와 `cancelLimit`은 null이라도 넣는다.

**역할·정지·폭** · 앱 관리자도 `reason` 없이 같은 값을 보낸다. 정지 센터의 직원에게는 등록을 막는다. PC는 두 열(왼쪽 이름·종류·기간·횟수, 오른쪽 한도·수업 종류), 휴대폰은 한 열이고 종류는 눌러서 펴는 여러 개 고르기다.

**완료 기준** · 아홉 상태가 나온다. 횟수제와 기간제의 본문이 표와 같다. 결과 모름 뒤 창을 닫아도 그 회원의 등록 버튼이 막혀 있고 이유가 보인다.

**시험** · Vitest: 종류별 본문, 0과 제한 없음의 구별, 100자와 int32 경계. Playwright: 종류 읽기 실패, 결과 모름 뒤 막힘, 나가기.

<a id="t3-6"></a>

## 3-6 실제 서버로 처음부터 끝까지

구현을 고치지 않고 확인만 한다. 자료는 [아래](#testdata)로 만든다.

1. 최고 관리자로 새 회원 신청 하나를 승인하고 회원 상세로 간다. 다른 신청 하나를 거절한다. 메뉴의 대기 건수가 줄어드는지 본다.
2. 승인한 회원이 회원 목록에 나오는지 본다.
3. 수업 종류를 만들고 오늘 수업과 다음 주 수업을 개설한다. 개설한 수업을 복사해 하나 더 만든다.
4. 승인한 회원에게 횟수제와 기간제를 하나씩 등록한다.
5. 초기 권한만 있는 코치, 신청 관리를 더한 코치로 로그인해 보이는 메뉴와 버튼을 본다. 허용되지 않은 주소도 넣어 본다.
6. 앱 관리자로 같은 센터를 골라 1과 4를 한 번씩 한다. 센터 B로 바꿨을 때 A의 자료가 없는지 본다.
7. 회원의 화면에서 볼 결과는 회원 앱이 준비되기 전에는 서버 응답으로 본다([회원 앱 확인](../implementation-plan.md#member-app)). 만든 회원의 토큰으로 `listClasses`와 `listPasses`(회원 SDK)를 불러 새 수업과 수강권이 보이는지 확인한다.

**완료 기준** · 1~7의 결과를 표로 보고했다. 이름, 번호, 아이디는 시험용이어도 보고에 옮기지 않는다.

<a id="testdata"></a>

## 시험 자료

3-6을 시작할 때 `seedLocal`을 한 번 더 돌린다([시험 자료 준비](../implementation-plan.md#testdata)).

| 자료 | 쓰는 작업 | `seedLocal`이 주는 것 | 더할 것 |
|---|---|---|---|
| 승인 대기 신청 3건 이상(승인용, 거절용, 앱 관리자용) | 3-2, 3-6 | 한 건(010-0000-0013) | 새 회원 둘을 [단계 2의 시험 자료](stage-2-lookup.md#testdata)의 1~3(약관 ID, 가입, 등록 신청)까지만 넣는다. 승인은 화면으로 한다 |
| 등록된 회원 2명 이상 | 3-5 | 010-0000-0011과 0012 | 없음. 단계 2에서 더한 수강권 없는 회원도 쓴다 |
| 끊긴 회원의 재신청, 같은 번호로 다시 가입한 탈퇴 회원 | `reconnect`, `restore` | 없다 | 만들기가 번거로워 화면은 가짜 응답으로 보고, 실제 서버는 [단계 8](stage-8-final-check.md)에서 한 번 본다 |
| 코치 2명(초기 권한, 신청 관리 추가) | 3-6 | 초기 권한 코치 `local-coach` | 신청 관리를 더한 코치를 같은 표의 9처럼 `issueCoach`로 만든다. 초기 권한 넷(`schedule_read`, `roster_read`, `attendance_write`, `notice_read`)에 `member_read`와 `application_manage`를 더한다 |

도구의 승인 대기는 한 번 처리하면 다시 생기지 않는다. 다시 확인할 때는 새 회원으로 신청을 더한다.

## 위험

- **결과 모름의 처리가 화면마다 달라짐** · 3-1의 훅을 쓰지 않고 화면이 직접 변경을 보내면 불통과로 본다.
- **개인정보가 남음** · 거절, 센터 전환, 로그아웃 뒤 캐시에 신청자 정보가 없는지 시험한다.
- **나가기 확인을 뒤늦게 붙임** · 입력 화면마다 나가기를 묻는지 3-1의 훅으로 확인한다. 화면이 따로 만들지 않는다.

## 끝났을 때 사용자에게 보여 줄 것

신청 승인 → 회원 상세 → 수강권 등록, 수업 종류 → 개설 → 일정 확인의 두 흐름을 PC와 휴대폰 폭으로 직접 눌러 보게 한다. 단계 4의 범위를 함께 확인한다.
