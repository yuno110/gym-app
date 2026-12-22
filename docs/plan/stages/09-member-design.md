# 9단계 · 회원 앱 UI/UX 설계

[로드맵](../roadmap.md) · 계획 | [02 화면·요구사항](../../foundation/02-requirements.md) · [07 화면별 계약](../../backend/07-api-specification.md#test)

[8](08-backend.md)의 로컬 환경·인증·권한 준비와 동시에 화면 목록·흐름·공통 상태와 디자인 방향을 정리한다. 회원이 지금 어느 센터에서 어떤 수강권으로 무엇을 할 수 있는지, 요청 결과가 불명확하면 어디서 확인하는지 보여주는 것이 목표다. 첫 출시는 한국어·세로 휴대폰의 P0로 한정한다. 관리자 화면과 P1 기능은 분리한다.

<a id="visual-b"></a>
## 시각 디자인 교체(2026-12-22)

흐름 시안의 형식·이동·상태·문구·근거는 유지하고 휴대폰 틀 안의 디자인만 **B 카드형**으로 바꾼다. 첫 출시에 밝기(시스템 설정 따름·라이트·다크)와 색상(청록 기본·데님·핑크)을 고를 수 있게 한다([02](../../foundation/02-requirements.md) SET-07·08·18). 색상 테마를 출시 뒤에 추가하기로 했던 앞 결정을 2026-12-22 사용자 결정으로 바꿨고, 오렌지는 뺐다. 휴대폰 글자 크기 설정은 120%까지만 따른다(더 크게 설정해도 120%). 기준은 [디자인 시스템](../../member-app/design-system.md)이다.

1. [흐름 10](../../member-app/flows/flow-10-passes.html)에 먼저 적용했고 2026-12-22 사용자가 승인했다. 그 뒤 수강권 카드 모양과 색을 사용자 결정으로 다시 바꿨다.
2. 나머지 11개 흐름에도 적용했다. **수정 완료, 독립 검증 통과(2026-12-22)**다([바뀐 점과 점검](../../member-app/flows/README.md#flows-7-13), [검증 지적 반영](../../member-app/flows/README.md#verify-fix)). 흐름 7 설정 > 화면에는 밝기 아래에 색상 고르기를 더했다. 그 뒤 같은 날 흐름 1~13을 현행 서버 계약에 다시 맞춰 상태가 407 → 418개가 됐다(흐름 14 포함 496개. 새 상태 15개와 새 임시 문구 22개, **수정 완료, 독립 검증 통과(2026-12-22)**, [바뀐 점](../../member-app/flows/README.md#server-sync)).
3. [흐름 13 수업예약](../../member-app/flows/flow-13-booking.html)을 새로 그렸다(상태 116개, **수정 완료, 독립 검증 통과(2026-12-22)**). 새로 생긴 글은 2026-12-22 확정했다([확정 기록](../../member-app/flows/temp-phrases.md#temp-2026-12-22)).
4. [흐름 14 정지한 센터](../../member-app/flows/flow-14-suspended.html)를 새로 그렸다(상태 78개, **수정 완료, 독립 검증 통과(2026-12-22)**). [07 12.2절](../../backend/07-api-specification.md#draft-q62)의 당시 초안에 같은 날 사용자 결정을 더했고, 뒤에 확정 계약에 맞췄다(6번). 회원에게는 정지했다는 사실과 이유를 알리지 않고 할 수 없는 일만 기능별로 안내하며, 센터 연결 끊기·등록 신청 취소·거절 카드 지우기는 허용한다([바뀐 점과 점검](../../member-app/flows/README.md#flow-14)). 남은 일은 실기기 확인이다.
5. 2026-12-22 사용자가 흐름 1~14의 임시 문구 77개를 모두 추천대로 확정했다. 글을 [문구 원문](../../member-app/copy.md)으로 옮기고 시안의 점선 표시를 뗐으며, 동의하고 신청한 사이에 센터가 등록을 닫은 상태 2개를 흐름 4에 더했다(흐름 1~13 420개, 흐름 14 포함 498개). **수정 완료, 독립 검증 통과(2026-12-22)**다([바뀐 점과 점검](../../member-app/flows/README.md#phrases-final)).
6. 흐름 14와 흐름 7의 번호 변경, 흐름 4의 검색·등록 불가를 서버에 구현된 확정 계약(V24~V26)에 맞췄다(흐름 7 47 → 51개, 흐름 14 78 → 75개, 전체 498 → 499개). 새로 생긴 안내 글 4개는 2026-12-22 사용자가 그대로 확정했다([확정 기록](../../member-app/flows/temp-phrases.md#temp-phone-2026-12-22)). **수정 완료, 독립 검증 통과(2026-12-22)**다([바뀐 점과 점검](../../member-app/flows/README.md#contract-align)).

## 10에 먼저 넘길 설계

1. 시작 시 X1 최소 버전 미달은 차단하고 행 누락은 일시 오류로 재조회한다. 로그인·가입·비밀번호 찾기는 [인증 복구 계약](../../backend/07-api-specification.md#auth)에 따라 목적과 전송 단계별로 복귀점을 그린다. 가입은 현행 약관 동의·프로필 입력부터 문자 인증·비밀번호 설정·가입 완료까지 연결하고 중단 후 02 false면 이번 세션 종료 확인 뒤 약관부터 다시 받는다. 같은 02 true라도 일반 로그인은 09로, 가입 03 미시도는 이번 세션 종료 확인 후 로그인으로, 03 유실은 반복 없이 09로 간다. 찾기 A4 유실은 09·32 진입 없이 이번 세션 종료 확인 후 찾기부터 재개한다.
2. 09의 등록 센터가 없으면 탭 없이 설정·알림·검색을 유지하고 신청 없음·승인 대기·거절 카드를 구분한다. [검색 05](../../backend/07-api-specification.md#draft-discovery)는 최고 관리자 발급 전에는 숨기고 발급 후에는 별도 공개 조작 없이 표시한다. 그 뒤 정지한 센터도 검색·상세를 유지한다. 신청이 막힌 경우 “지금은 새 등록을 받지 않아요”라고 안내하고 정지 표시·사유는 숨긴다. 신청·재신청이 가능할 때만 상세 → 현행 정보 제공 동의 W → 신청 06을 연결한다. 미동의 시 제출을 막고 약관 변경 시 다시 동의받는다. 신청 성공 후 09의 pending은 관리자 승인 대기다. 당겨서 갱신하거나 앱에 복귀하면 09로 승인을 확인하고 첫 등록 센터의 수강권 탭을 연다.
3. 고정 상단 바와 수강권·수업예약·공지사항·마이페이지를 배치한다. 센터 전환 시 현재 탭과 설정은 유지하고 센터별 내용만 바꾼다. 28의 승인·거절·연결 해제 내역은 센터가 없어도 공통으로 보인다. 푸시 권한은 센터 가입 신청 직후에 처음 묻고(앱 첫 실행·로그인 직후에는 묻지 않음, 2026-12-17 결정) 거부해도 이용할 수 있게 한다. 종 아이콘의 미읽음 점은 선택 센터 미읽음(has_unread)과 전역 미읽음(global_unread) 중 하나라도 있으면 표시하고 센터가 없어도 전역 미읽음이면 표시한다(2026-12-17 결정, [화면 흐름 196줄](../../member-app/screen-flows.md#alerts)).
4. 역할별 색·글자 크기·터치 영역과 입력·버튼·확인창·바텀시트 상태를 정리한다. 시안 도구·표현 방식은 착수 시, 브랜드 적용은 시각 방향 검토 시, 부품 라이브러리는 SDK 호환 시험 후 판단한다.

**첫 공동 결과물**은 P0 화면 대응표 중 위 시작·버전부터 인증·가입과 복귀, 센터 없음·검색·동의·신청·승인 상태까지의 화면별 요청·응답 대조표다. 한 행에 요구 ID, 계정·세션·센터와 목적·전송 단계, 입력·응답 예, 표시와 다음 호출, 금지 행동, 뒤로 가기·복귀, 기대값과 실측 여부를 연결한다. 07 기반 예시와 8의 실측을 구분하고 같은 조건에서 양쪽의 상태·다음 화면·재조회·금지 호출 판정이 일치해야 합의한다.

- 로딩, 빈 성공, 권한 거절, 오프라인을 구분한다. 빈 목록에는 가능한 다음 행동을 보이고 권한 거절 시 허용 범위로 돌아간다. 오프라인에서는 예약·취소를 전송하지 않는다. 계정·세션·센터 변경 전의 늦은 응답은 새 화면에 적용하지 않는다.
- 06 센터 신청·22 예약·23 취소 등에서 응답 유실·처리 중·결과 확인 중에는 수동 재탭과 자동 중복 제출을 모두 막고 새 요청 키(R)로 재접수하지 않는다. 결과 조회·복구를 우선한다. [일반 변경](../../backend/07-api-specification.md#command)은 한 거래에서 최종 결과를 돌려준다. 응답 유실 시 원 입력과 R로 X8을 호출하고 접근 거절이면 중단한다. 일반 회원의 UNKNOWN은 원 주체와 현재 권한을 모두 확인하고 07의 개별 복구 규칙이 허용할 때만 같은 R·원 입력으로 복구한다. 03·32·34는 전용 절차를 따르고 기기 정리 33은 E1에 포함한다. DONE 뒤 조회 실패는 완료를 유지하고 조회만 다시 한다.

**[10단계](10-member-setup.md) 착수**는 시작·홈·이동·공통 상태와 X1·02·09·오류 계약이 안정되면 [Spring HTTP 예시와 생성 코드](../../../contracts/README.md)로 가능하다. 완료에는 Android·iPhone 실기기에서 실제 API로 시작·로그인·재시작·센터 전환·연결 장애 복귀를 확인한 기록이 필요하다.

## 예약 시안으로 확인할 질문

| 상황 | 시안에서 수행할 행동과 판정 |
|---|---|
| 두 권 중 한 권만 사용 가능 | 상세에서 선택 불가 이유를 글로 읽고, 가능한 권의 예상 잔여와 취소 마감·한도를 확인한다. 사용 가능한 권이 없어도 상세는 열린다. 시안: [sheet-book](../../member-app/flows/flow-13-booking.html?s=sheet-book)·[sheet-need](../../member-app/flows/flow-13-booking.html?s=sheet-need)·[sheet-need-why](../../member-app/flows/flow-13-booking.html?s=sheet-need-why). |
| 두 회원이 마지막 한 자리에 동시 22 | 한 명만 확정된다. CLASS_FULL인 회원은 차감 없이 13·14·16·17을 갱신한 뒤 직접 대기를 선택한다. 시안: [book-full](../../member-app/flows/flow-13-booking.html?s=book-full) → [full-wait-dialog](../../member-app/flows/flow-13-booking.html?s=full-wait-dialog)(자리를 놓친 회원 쪽만 있다). |
| 취소 마감과 예약 마감 순서가 다름 | 신규 예약 경고, 취소 불가 사유, 대기 종료를 구별한다. 취소 뒤 다시 예약할 수 없는 경우를 안내한다. 시안: [sheet-late](../../member-app/flows/flow-13-booking.html?s=sheet-late)·[book-dialog-late](../../member-app/flows/flow-13-booking.html?s=book-dialog-late)·[sheet-booked-closed](../../member-app/flows/flow-13-booking.html?s=sheet-booked-closed)·[cancel-norebook](../../member-app/flows/flow-13-booking.html?s=cancel-norebook)·[wait-ended](../../member-app/flows/flow-13-booking.html?s=wait-ended). |
| 22 → 24 → 23 순차 취소·승격 | 첫 회원의 취소 결과 확인 후 잔여 3회·취소 가능 0회, 둘째의 대기 중 잔여 1회와 같은 ID로 승격 후 잔여 0회를 내 일정·권 내역·알림과 맞춰 본다. 시안: [promoted](../../member-app/flows/flow-13-booking.html?s=promoted)·[sheet-promoted](../../member-app/flows/flow-13-booking.html?s=sheet-promoted). 일부만 있다. 시안 수치는 4회 → 3회이고 두 회원의 잔여를 맞춰 보는 화면은 없다. |
| [센터 정지·복구](../../foundation/02-requirements.md#suspended-center) | 회원에게는 허용 동작만 알린다. 검색·기본 정보 외에 본인 기록, 기존 예약·대기 취소, 센터 연결 끊기, 등록 신청 취소와 거절 카드 지우기만 열고(2026-12-22 사용자 결정) 정지 중 대기 유지와 마감 종료를 구분한다. 복구 후 순위·확정 여부를 다시 읽고 다른 센터는 그대로 이용한다. 시안: [class-tab](../../member-app/flows/flow-14-suspended.html?s=class-tab)·[sheet-b1](../../member-app/flows/flow-14-suspended.html?s=sheet-b1)·[sheet-b2](../../member-app/flows/flow-14-suspended.html?s=sheet-b2)·[wait-ended](../../member-app/flows/flow-14-suspended.html?s=wait-ended)·[dc-dialog](../../member-app/flows/flow-14-suspended.html?s=dc-dialog)·[other-home](../../member-app/flows/flow-14-suspended.html?s=other-home)·[resumed-wait-promoted](../../member-app/flows/flow-14-suspended.html?s=resumed-wait-promoted)·[resumed-wait-ended](../../member-app/flows/flow-14-suspended.html?s=resumed-wait-ended)·[resumed-wait-kept](../../member-app/flows/flow-14-suspended.html?s=resumed-wait-kept). |

[11](11-member-features.md)에는 10의 실행 기반 위에서 8의 실제 호출과 상태 설계가 준비된 기능부터 넘긴다. 첫 여정에는 순차 승격·동시 예약과 내 일정·권 내역·알림의 조회·복귀 상태를 포함하고 이후 홀딩·내역·달력, 공지·알림 진입, 연결 해제·탈퇴의 영향과 복구까지 확장한다. 각 화면에 요구 ID, 호출, 정상·예외 상태, 뒤로 가기와 복귀 동작을 연결한다. 실제 응답과 차이가 나면 해당 화면 구현 전에 8과 판정 근거를 맞춘다.

**완료 근거**는 P0별 화면 대응표와 시나리오별 시안 검토 기록이다. 라이트·다크·시스템 설정, 색만 바꿔 끼우는 구조, 44pt 이상 터치 영역, 색 없이 읽히는 상태를 점검하고 실기기에서 확인할 항목은 10·11에 넘긴다.
