# 흐름 시안 임시 문구·핵심 문구

[검토 기록](README.md) · [문구 원문 copy.md](../copy.md)

2026-12-17 문구 확정 1차로 시안의 임시 문구 158개(보이는 글 144개, 밑줄로 표시하지 못하는 글 14개)를 정리했다. 137개 보이는 글과 14개 숨은 글은 [copy.md](../copy.md) 2절에 확정안과 근거를 적어 그 문서를 원문으로 삼았고, 원문 문서에 이미 있던 7개는 밑줄만 뗐다([copy.md 5절](../copy.md#5-원문에-있어-옮기지-않은-글)). 확정 전 목록(144개·14개와 결정 반영으로 바뀐 글, 원문과 다르게 쓴 글)은 main `8eda1db`의 이 파일에 있다.

시안의 표시 규칙은 [검토 기록 문구 규칙](README.md#문구-규칙)에 있다. 2026-12-17 사용자가 핵심 문구 13개를 확정해(K05는 대안 ③ 상황별, 나머지는 확정안 그대로) 검토 대기 표시도 뗐다. 지금 남은 표시는 아래와 같다.

| 표시 | 뜻 | 개수 |
|---|---|---|
| 점선 밑줄(`T()`) | 원문(원문 다섯 문서와 copy.md)에 없는 임시 문구 | 흐름 7·10·12·13의 글 58개, 흐름 14의 글 72개와 부품 미리보기의 “오늘까지” 1개([아래 표](#temp-2026-12-22)). 흐름 1~6·8·9·11은 0개 |
| 파선 밑줄(`K()`) | copy.md 3절 핵심 문구가 사용자 검토를 기다리는 동안 쓴 표시. 2026-12-17 확정으로 뗐다 | 0개 |

<a id="temp-2026-12-22"></a>
## 확정 전 임시 문구(2026-12-22)

B 카드형 통합과 수업예약 흐름, 정지한 센터 흐름(14)에서 새로 생긴 글이다. **확정이 아니며** 시안에서 점선 밑줄로 보인다. 확정하면 [copy.md](../copy.md)로 옮기고 표시를 뗀다. 상태 칸은 그 글이 보이는 상태를 HTML에서 모은 것이다.

| 흐름 | 글 | 쓰인 상태 |
|---|---|---|
| 7 | 밝기 | `theme-system` `theme-light` `theme-dark` |
| 7 | 색상 | `theme-system` `theme-light` `theme-dark` |
| 7 | 청록 | `theme-system` `theme-light` `theme-dark` |
| 7 | 데님 | `theme-system` `theme-light` `theme-dark` |
| 7 | 핑크 | `theme-system` `theme-light` `theme-dark` |
| 10 | 남았어요 | `pass-tab` 외 15개 |
| 10 | 전체 | `pass-tab` 외 15개 |
| 10 | 3월 31일까지 | `pass-tab` `hold-cancel-done` `hold-end-conflict-hidden` |
| 10 | 80일 남음 | `pass-tab` `pass-detail-loading` `pass-detail` `pass-history-error` `hold-cancel-done` `hold-end-conflict-hidden` |
| 10 | 1월 31일까지 | `pass-tab-2` `pass-tab-revoked` |
| 10 | 21일 남음 | `pass-tab-2` `pass-tab-revoked` `pass-detail-unlimited` |
| 10 | 85일 남음 | `hold-done` 외 7개 |
| 10 | 4월 5일까지 | `pass-tab-hold` 외 6개 |
| 10 | 4월 3일까지 | `hold-end-done` `hold-state-changed` |
| 10 | 83일 남음 | `hold-end-done` `hold-state-changed` |
| 12 | 다음 수업 | `my` 외 13개 |
| 13 | 수업 목록을 불러오는 중 | `book-loading` |
| 13 | 6개 수업 | `book-today` 외 18개 |
| 13 | 수업 목록을 불러오지 못했어요 | `day-error` |
| 13 | 달력 표시를 불러오지 못했어요 | `cal-error` |
| 13 | 3개 수업 | `offline` 외 44개 |
| 13 | 1개 수업 | `day-5` 외 14개 |
| 13 | 2개 수업 | `day-12` 외 28개 |
| 13 | 1월 12일 (화) 19:00부터 예약 | `day-26` `month-26` `view-notopen` |
| 13 | 수업 정보를 불러오는 중 | `sheet-loading` |
| 13 | 수업 정보를 불러오지 못했어요 | `sheet-error` |
| 13 | 이 수업을 더 볼 수 없어요 | `class-gone` |
| 13 | 수업 목록을 새로 불러왔어요. | `class-gone` |
| 13 | 예약이 확정되면 그룹 10회권에서 1회 차감돼요. | `sheet-book` 외 13개 |
| 13 | 기간제 수강권이라 횟수가 차감되지 않아요. | `sheet-two` `book-dialog-free` |
| 13 | 그룹 10회권의 취소 가능 횟수가 0회예요. | `sheet-limit0` `book-dialog-limit0` |
| 13 | 쓸 수 있는 수강권이 있으면 예약할 수 있어요 | `sheet-need` `sheet-need-why` `sheet-nopass` `book-pass` |
| 13 | 연결되면 예약할 수 있어요 | `sheet-offline` |
| 13 | 1개월 자유권으로 예약하고 횟수는 차감되지 않아요 | `book-dialog-free` |
| 13 | 예약됐어요 | `book-done` `book-done-late` `book-done-two` |
| 13 | 예약 완료 · 상태 다시 확인 | `book-done-stale` |
| 13 | 예약은 완료됐어요. 최신 상태를 불러오지 못했어요. | `book-done-stale` |
| 13 | 예약되지 않았고 횟수도 차감되지 않았어요. 원하면 대기를 직접 신청해 주세요. | `book-full` |
| 13 | 지금은 차감되지 않아요. 취소 마감 전에 빈자리가 생기면 자동으로 예약되고 그때 1회 차감돼요. 남는 횟수는 예상이며 자동 예약을 보장하지 않아요. | `book-full` 외 6개 |
| 13 | 예약 마감이 지났어요 | `book-closed` |
| 13 | 예약되지 않았고 횟수도 차감되지 않았어요. | `book-closed` `book-conflict` `book-pass` |
| 13 | 같은 시간에 다른 예약이 있어요 | `book-conflict` |
| 13 | 고른 수강권을 쓸 수 없어요 | `book-pass` |
| 13 | 이미 예약된 수업이에요 | `book-already` |
| 13 | 예약하지 못했어요 | `book-fail` |
| 13 | 예약 결과를 확인하는 중 | `book-checking` |
| 13 | 예약 결과 확인 중 | `book-unknown` `day-13-unknown` |
| 13 | 예약됐는지 아직 알 수 없어요. 다시 예약하지 말고 결과 확인을 눌러 주세요. | `book-unknown` `day-13-unknown` |
| 13 | 확인 중 | `day-13-unknown` |
| 13 | 이 예약의 결과를 확인할 수 없어요 | `book-denied` |
| 13 | 대기 신청됐어요 | `wait-done` `full-wait-done` |
| 13 | 대기 신청 결과를 확인하는 중 | `wait-checking` |
| 13 | 대기가 마감됐어요 | `wait-closed` |
| 13 | 대기는 신청되지 않았어요. | `wait-closed` |
| 13 | 방금 자리가 났어요 | `wait-seat` |
| 13 | 대기는 신청되지 않았어요. 원하면 예약하기를 눌러 주세요. | `wait-seat` |
| 13 | 대기 취소 결과를 확인하는 중 | `wait-cancel-checking` |
| 13 | 예약 취소 결과를 확인하는 중 | `cancel-checking` |
| 14 | 센터 정보를 확인하는 중 | `return-loading` `resume-loading` |
| 14 | 남았어요 | `return-loading` 외 11개 |
| 14 | 전체 | `return-loading` 외 11개 |
| 14 | 3월 31일까지 | `return-loading` 외 7개 |
| 14 | 80일 남음 | `return-loading` 외 9개 |
| 14 | 가상센터 운영이 중단됐어요 | `found-return` 외 33개 |
| 14 | 운영이 중단된 동안에는 내 기록 보기와 예약·대기 취소만 할 수 있어요. 다른 센터는 평소대로 이용할 수 있어요. | `found-return` |
| 14 | 안내 보기 | `found-return` |
| 14 | 3개 수업 | `book-list` `book-sheet` `book-dialog` `book-busy` `resumed-class` |
| 14 | 예약이 확정되면 그룹 10회권에서 1회 차감돼요. | `book-sheet` `book-dialog` `book-busy` |
| 14 | 예약되지 않았어요 | `found-change` |
| 14 | 그사이 가상센터 운영이 중단됐어요. 횟수는 차감되지 않았어요. | `found-change` |
| 14 | 지금은 수업을 예약할 수 없어요 | `found-change` `class-tab` `class-tab-none` `info-class` |
| 14 | 센터 운영이 중단된 동안에는 수업 목록이 열리지 않아요. 이미 예약했거나 대기 중인 수업은 마이페이지에서 보고 취소할 수 있어요. | `found-change` `class-tab` `info-class` |
| 14 | 내 일정 보기 | `found-change` `class-tab` `info-class` |
| 14 | 내 기록 보기와 예약·대기 취소만 할 수 있어요 | `pass-tab` 외 34개 |
| 14 | 1월 31일까지 | `pass-tab-2` |
| 14 | 21일 남음 | `pass-tab-2` |
| 14 | 센터 운영이 중단된 동안에는 홀딩을 신청할 수 없어요 | `pass-detail` |
| 14 | 4월 5일까지 | `pass-tab-hold` `pass-tab-holding` |
| 14 | 85일 남음 | `pass-tab-hold` `pass-tab-holding` |
| 14 | 센터 운영이 중단된 동안에는 홀딩을 취소할 수 없어요 | `pass-tab-hold` |
| 14 | 센터 운영이 중단된 동안에는 홀딩을 끝낼 수 없어요 | `pass-tab-holding` |
| 14 | 센터 운영이 중단된 동안에는 수업 목록이 열리지 않아요. | `class-tab-none` |
| 14 | 지금은 공지사항을 볼 수 없어요 | `notice-tab` `info-notice` |
| 14 | 센터 운영이 중단된 동안에는 공지사항이 열리지 않아요. | `notice-tab` `info-notice` `inbox-notice-closed` |
| 14 | 다음 수업 | `my` 외 25개 |
| 14 | 센터 운영 중단 안내 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 가상센터가 운영을 중단해 새 예약과 신청을 받지 않아요. 이미 한 예약은 그대로 남아 있어요. | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 지금 할 수 있는 일 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 수강권·사용 내역·내 일정·지난 수업 보기 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 취소 마감 전인 예약 취소 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 대기 취소 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 지금 할 수 없는 일 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 새 예약과 대기 신청 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 홀딩 신청·취소·지금 끝내기 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 수업 목록과 공지사항 보기 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 센터 연결 끊기 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 대기 중인 수업 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 자리가 나도 자동으로 예약되지 않아요. 취소 마감까지 운영이 다시 시작되지 않으면 대기가 끝나요. | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 센터 문의 | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 다른 센터는 평소대로 이용할 수 있어요. | `info-pass` `info-class` `info-notice` `info-my` |
| 14 | 지금은 이 공지를 볼 수 없어요 | `inbox-notice-closed` |
| 14 | 운영이 중단된 센터예요. 예약 취소는 할 수 있어요. | `sheet-b1` `cancel-dialog` `cancel-busy` `cancel-checking` `cancel-unknown` |
| 14 | 센터 운영이 중단된 동안에는 다시 예약할 수 없어요 | `cancel-dialog` `cancel-busy` |
| 14 | 예약 취소 결과를 확인하는 중 | `cancel-checking` |
| 14 | 예약 취소 결과 확인 중 | `cancel-unknown` `my-unknown` |
| 14 | 취소됐는지 아직 알 수 없어요. 다시 취소하지 말고 결과 확인을 눌러 주세요. | `cancel-unknown` `my-unknown` |
| 14 | 확인 중 | `my-unknown` |
| 14 | 지금은 자리가 나도 자동으로 예약되지 않아요 | `sheet-b2` `wait-cancel-dialog` `wait-cancel-busy` |
| 14 | 센터 운영이 중단된 동안에는 대기 순서만 유지돼요. 취소 마감까지 운영이 다시 시작되지 않으면 대기가 끝나요. | `sheet-b2` `wait-cancel-dialog` `wait-cancel-busy` |
| 14 | 센터 운영이 중단된 동안에는 다시 대기를 신청할 수 없어요 | `wait-cancel-dialog` `wait-cancel-busy` |
| 14 | 대기가 이미 끝났어요 | `wait-cancel-ended` |
| 14 | 취소 마감이 지나 대기가 끝났어요. 횟수는 차감되지 않았어요. | `wait-cancel-ended` |
| 14 | 1월 14일 필라테스 대기가 끝났어요. | `inbox-wait-ended` |
| 14 | 운영 중단 | `menu` 외 8개 |
| 14 | 한빛센터 운영이 중단됐어요 | `all-other` |
| 14 | 운영이 중단된 센터예요 | `detail-sus` `detail-mine` |
| 14 | 지금은 센터 등록을 신청할 수 없어요. | `detail-sus` |
| 14 | 운영이 중단된 센터라 지금은 신청할 수 없어요 | `detail-sus` `apply-rejected` |
| 14 | 신청되지 않았어요 | `apply-rejected` |
| 14 | 그사이 센터 운영이 중단됐어요. 지금은 센터 등록을 신청할 수 없어요. | `apply-rejected` |
| 14 | 센터 운영이 중단된 동안에는 연결을 끊을 수 없어요 | `mgmt` |
| 14 | 운영이 중단된 센터예요. 지금은 신청을 취소할 수 없어요 | `mgmt` |
| 14 | 운영이 중단된 센터예요. 지금은 지우거나 다시 신청할 수 없어요 | `mgmt` |
| 14 | 운영이 중단된 센터는 자리를 바꿀 수 없어요. 지금은 바꿀 수 있는 순서가 없어요. | `reorder` |
| 14 | 운영이 중단된 센터는 자리를 바꿀 수 없어요. | `reorder-3` `reorder-3-moved` |
| 14 | 센터 상태를 확인하지 못했어요 | `unknown` |
| 14 | 확인될 때까지 예약과 취소를 할 수 없어요. 연결을 확인한 뒤 다시 시도해 주세요. | `unknown` |
| 14 | 센터 상태를 확인한 뒤 취소할 수 있어요 | `unknown-sheet` |
| 14 | 가상센터 운영이 다시 시작됐어요 | `resumed` |
| 14 | 이제 평소대로 이용할 수 있어요. 대기 중이던 수업은 마이페이지 내 일정에서 확인해 주세요. | `resumed` |
| 부품 | 오늘까지 | `parts-b.html`의 `pass-cards-today` |

"3월 31일까지"·"80일 남음"처럼 값이 든 글은 "{날짜}까지"·"{n}일 남음"·"{n}개 수업"·"{날짜}부터 예약"의 예다. 흐름 10의 카드 글은 [부품 미리보기](parts-b.html?s=pass-cards)에도 있다. "오늘까지"는 종료일 당일에 "{n}일 남음" 자리에 들어가며, 탭은 "1월 10일 · 오늘까지", 상세는 "1월 1일 ~ 1월 10일 · 오늘까지"처럼 한 줄로 읽힌다([규칙](../design-system.md#7-부품-상태-규격)의 수강권 카드). "예약됐어요"·"대기 신청됐어요"부터 "지금은 차감되지 않아요. …"까지 여섯 글은 대표 화면 시안(`mockups/`)에만 있던 글이라 2026-12-22 검증 지적으로 표시를 더했다.

흐름 14는 회원에게 “정지” 대신 “운영 중단”으로 쓴다(02 용어 풀이의 홀딩 “수강권을 일정 기간 정지”와 섞이지 않게, [검토 기록 15.2절](README.md#flow-14)). 흐름 14의 “남았어요”·“전체”·“{날짜}까지”·“{n}일 남음”·“다음 수업”·“{n}개 수업”·“예약이 확정되면 그룹 10회권에서 1회 차감돼요.”·“예약 취소 결과를 확인하는 중”·“확인 중”은 흐름 10·12·13과 같은 글이다. “1월 14일 필라테스 대기가 끝났어요.”는 서버가 저장하는 알림 글의 예라 8단계 서버 알림 글과 맞춘다. “센터 정보를 확인하는 중”은 갱신 표시의 글이다.

점선은 없지만 함께 확인할 글(흐름 13): "겹치는 수업 {이름}"(copy.md의 낭독 이름을 화면 글로 씀), "취소 가능 횟수 2회", "홀딩 기간 1월 13일 ~ 1월 13일".

## 핵심 문구(2026-12-17 사용자 확정)

결정·확정안·대안·선택 이유는 [copy.md 3절](../copy.md#3-핵심-문구2026-12-17-사용자-확정)에 있다. 아래는 시안에 보이는 핵심 12개(K08은 시안 없음)의 확정된 글 31개와 쓰인 상태다(모든 상태를 라이트·기본 글자로 렌더링해 대조). 검토를 기다리는 동안에는 이 글들이 파선 밑줄로 보였고 K05는 한 말(글 2개)이었다. 그때 목록(글 29개)은 main `2e2b759`의 이 파일에 있다.

| 번호 | 글 | 쓰인 상태 |
|---|---|---|
| [K01](../copy.md#k01) | 업데이트가 필요해요 | `1#update-block` |
| [K01](../copy.md#k01) | 지금 버전으로는 이용할 수 없어요 | `1#update-block` |
| [K01](../copy.md#k01) | 스토어에서 최신 버전으로 업데이트해 주세요. | `1#update-block` |
| [K02](../copy.md#k02) | 휴대폰 번호 또는 비밀번호가 맞지 않아요 | `1#login-fail` |
| [K02](../copy.md#k02) | 확인한 뒤 다시 입력해 주세요. | `1#login-fail` |
| [K03](../copy.md#k03) | 인터넷에 연결되어 있지 않아요 | `1#login-offline` `4#offline` |
| [K03](../copy.md#k03) | 연결되면 다시 시도해 주세요. | `1#login-offline` `4#offline` |
| [K03](../copy.md#k03) | 연결되면 로그인할 수 있어요 | `1#login-offline` |
| [K03](../copy.md#k03) | 연결되면 취소할 수 있어요 | `4#offline` |
| [K04](../copy.md#k04) | 잠시 로그인할 수 없어요 | `1#login-429` |
| [K04](../copy.md#k04) | 요청이 많아 30초 뒤에 다시 시도할 수 있어요. | `1#login-429` |
| [K04](../copy.md#k04) | 30초 뒤에 로그인할 수 있어요 | `1#login-429` |
| [K05](../copy.md#k05) | 이 폰의 로그인을 정리하는 중 | `1#incomplete` `1#ending-resume` |
| [K05](../copy.md#k05) | 로그인 정리가 끝나면 이동할 수 있어요 | `1#incomplete` |
| [K05](../copy.md#k05) | 진행 중인 인증을 정리하는 중 | `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` |
| [K05](../copy.md#k05) | 인증 정리가 끝나면 이동할 수 있어요 | `2#already-member` `2#restart` `2#admin-denied` `3#verify-incomplete` `3#lost` |
| [K06](../copy.md#k06) | 신청이 처리됐는지 아직 알 수 없어요. 다시 신청하지 말고 결과 확인을 눌러 주세요. | `4#unknown` |
| [K07](../copy.md#k07) | 새 인증번호를 받아 주세요 | `2#otp-expired` `2#reauth` `3#otp-expired` |
| [K07](../copy.md#k07) | 인증한 지 10분이 지났어요 | `2#reauth` |
| [K07](../copy.md#k07) | 가입을 마치려면 새 인증번호를 받아 주세요. | `2#reauth` |
| [K09](../copy.md#k09) | 비밀번호 변경을 확인하지 못했어요 | `3#lost` `3#lost-ready` |
| [K09](../copy.md#k09) | 안전을 위해 진행 중인 인증을 정리한 뒤 비밀번호 찾기를 처음부터 다시 해요. | `3#lost` `3#lost-ready` |
| [K10](../copy.md#k10) | 약관이 바뀌었어요 | `2#terms-mismatch` `2#terms-changed` `4#terms-changed` |
| [K10](../copy.md#k10) | 바뀐 약관을 확인하고 다시 동의해 주세요. | `2#terms-mismatch` `2#terms-changed` `4#terms-changed` |
| [K11](../copy.md#k11) | 가상센터 신청을 취소할까요? | `4#cancel-dialog` |
| [K11](../copy.md#k11) | 취소하면 센터에 보낸 신청이 사라져요. | `4#cancel-dialog` |
| [K12](../copy.md#k12) | 센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요. | `6#perm-intro` `6#perm-os` |
| [K12](../copy.md#k12) | 허용하지 않아도 앱을 그대로 쓸 수 있고, 나중에 폰 설정에서 바꿀 수 있어요. | `6#perm-intro` |
| [K12](../copy.md#k12) | 계속 | `6#perm-intro` |
| [K13](../copy.md#k13) | 등록 거절 | `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` |
| [K13](../copy.md#k13) | 가상센터 등록이 거절됐어요. | `6#inbox-rejected` `6#inbox-rejected-read-busy` `6#inbox-rejected-read` `6#inbox-rejected-all-read` |

밑줄로 표시하지 못하는 글(낭독 이름·낭독 전용 글·입력칸 안내문) 중 임시 문구와 핵심 문구는 없다.

## 흐름 7~12 핵심 문구(K14~K25, 2026-12-17 사용자 확정)

범위 밖이던 P0 11행을 그리기 전에 결정 목록으로 올려 2026-12-17 사용자가 확정한 핵심 12개(“전부 권고대로”, [README 8.3절](README.md#83-결정-결과))의 확정된 글 64개와 쓰인 상태다. 확정 뒤 시안에 넣어 검토 대기 표시(파선)는 처음부터 없다. 2026-12-17 독립 검증 뒤 K16 소제목 “탈퇴하면 이렇게 돼요”를 빼고(65개 → 64개) K19 기간 줄·오늘 시작 경고를 결정 목록 ①과 같게 되돌렸으며, 시안 없음이던 K22 세 글은 흐름 10 `hold-started-today`·`hold-end-conflict-hidden`에 그렸다. 쓰인 상태는 copy.md 2.9~2.15절 위치 열과 같다(홀딩 충돌에서 연 흐름 12 시트는 뒤 배경인 홀딩 신청 화면의 글도 셈). 결정·확정안·대안·선택 이유는 [copy.md 3절](../copy.md#3-핵심-문구2026-12-17-사용자-확정)에 있다. 첫 결과물 때 시안이 없던 K08(번호 변경 실패)은 흐름 7 `7#phone-fail`에 그렸다.

| 번호 | 글 | 쓰인 상태 |
|---|---|---|
| [K14](../copy.md#k14) | 로그아웃할까요? | `9#logout-dialog` |
| [K14](../copy.md#k14) | 이 폰에서만 로그아웃돼요. 다른 폰은 그대로예요. | `9#logout-dialog` |
| [K14](../copy.md#k14) | 로그아웃 | `7#set-home` `7#set-home-none` `9#logout-dialog` `9#logout-offline` |
| [K15](../copy.md#k15) | {센터 이름} 연결을 끊을까요? (예: 가상센터 연결을 끊을까요?) | `8#dc-busy` `8#dc-dialog` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-loading` `8#dc-none-busy` `8#dc-none-dialog` `8#dc-preview-error` |
| [K15](../copy.md#k15) | 취소 마감 전인 예약 {n}건과 대기 {n}건이 취소되고 횟수 {n}회가 복구돼요 (예: 취소 마감 전인 예약 2건과 대기 1건이 취소되고 횟수 2회가 복구돼요) | `8#dc-busy` `8#dc-dialog` |
| [K15](../copy.md#k15) | 취소 마감이 지난 예약 {n}건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요 (예: 취소 마감이 지난 예약 1건은 그대로 남아요. 수업에 오지 않으면 결석으로 기록돼요) | `8#dc-busy` `8#dc-dialog` |
| [K15](../copy.md#k15) | 취소 가능 횟수는 줄지 않아요 | `8#dc-busy` `8#dc-dialog` |
| [K15](../copy.md#k15) | 예정되거나 진행 중인 홀딩과 수강권 기간은 그대로 흘러요. 환불은 센터에 문의해 주세요 | `8#dc-busy` `8#dc-dialog` `8#dc-last-busy` `8#dc-last-dialog` `8#dc-none-busy` `8#dc-none-dialog` |
| [K15](../copy.md#k15) | 취소되거나 남는 예약·대기가 없어요. | `8#dc-last-busy` `8#dc-last-dialog` `8#dc-none-busy` `8#dc-none-dialog` |
| [K16](../copy.md#k16) | 모든 폰에서 로그인이 끝나요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 알림 내역과 앱 설정, 승인 대기 중인 센터 신청이 지워져요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 취소 마감 전인 예약과 대기는 취소되고 횟수가 복구돼요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 취소 마감이 지난 예약은 남아요. 수업에 오지 않으면 결석으로 기록돼요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 남은 수강권은 센터에 보관되지만 탈퇴한 동안에는 쓸 수 없어요. 기간과 홀딩은 그대로 흘러요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 환불은 센터에 문의해 주세요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 센터에는 회원 기록과 이용 기록이 남아요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 다시 가입해도 예전 기록은 센터가 확인한 뒤에 이어져요. | `9#wd-detail` |
| [K16](../copy.md#k16) | 탈퇴 | `9#wd-detail` |
| [K17](../copy.md#k17) | 이미 가입된 번호예요. 다른 번호를 입력해 주세요 | `7#phone-new-registered` |
| [K17](../copy.md#k17) | 지금은 이 번호로 바꿀 수 없어요 | `7#phone-new-incomplete` |
| [K18](../copy.md#k18) | 비밀번호가 맞지 않아요. 다시 입력해 주세요 | `7#phone-pw-wrong` `9#wd-pw-wrong` |
| [K18](../copy.md#k18) | 비밀번호를 확인한 지 5분이 지났어요 | `9#wd-reauth` |
| [K18](../copy.md#k18) | 탈퇴하려면 비밀번호를 다시 입력해 주세요. | `9#wd-reauth` |
| [K19](../copy.md#k19) | 홀딩하면 | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` |
| [K19](../copy.md#k19) | 홀딩 횟수 | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` |
| [K19](../copy.md#k19) | 홀딩 일수 | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` |
| [K19](../copy.md#k19) | 홀딩 기간에는 이 수강권으로 예약할 수 없어요. | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-ready` `10#hold-ready18` |
| [K19](../copy.md#k19) | {수강권 이름}을 홀딩할까요? (예: 그룹 10회권을 홀딩할까요?) | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` |
| [K19](../copy.md#k19) | {시작일} ~ {종료일} (예: 1월 25일 (월) ~ 1월 29일 (금)) | `10#hold-busy` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` |
| [K19](../copy.md#k19) | 오늘 시작하는 홀딩은 취소할 수 없어요. 지금 끝내도 홀딩 횟수는 돌아오지 않아요 | `10#hold-dialog-today` |
| [K20](../copy.md#k20) | 지금 끝내기 | `10#hold-end-busy` `10#hold-end-conflict` `10#hold-end-conflict-hidden` `10#hold-end-dialog` `10#pass-tab-ongoing` |
| [K20](../copy.md#k20) | 홀딩을 오늘 끝낼까요? | `10#hold-end-busy` `10#hold-end-dialog` |
| [K20](../copy.md#k20) | 오늘({날짜})까지 쉰 것으로 계산해요 (예: 오늘(1월 10일)까지 쉰 것으로 계산해요) | `10#hold-end-busy` `10#hold-end-dialog` |
| [K20](../copy.md#k20) | 쓰지 않은 {n}일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요 (예: 쓰지 않은 2일은 돌려받고, 홀딩 횟수 1회는 돌아오지 않아요) | `10#hold-end-busy` `10#hold-end-dialog` |
| [K20](../copy.md#k20) | 내일부터 예약할 수 있어요 | `10#hold-end-busy` `10#hold-end-dialog` |
| [K21](../copy.md#k21) | 홀딩 취소 | `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-done` `10#pass-tab-hold` |
| [K21](../copy.md#k21) | 예정된 홀딩을 취소할까요? | `10#hold-cancel-busy` `10#hold-cancel-dialog` |
| [K21](../copy.md#k21) | 홀딩 횟수 {n}회와 {n}일이 돌아와요 (예: 홀딩 횟수 1회와 5일이 돌아와요) | `10#hold-cancel-busy` `10#hold-cancel-dialog` |
| [K21](../copy.md#k21) | 종료일 | `10#hold-busy` `10#hold-cal-end` `10#hold-cal-end18` `10#hold-cal-start` `10#hold-cancel-busy` `10#hold-cancel-dialog` `10#hold-conflict` `10#hold-conflict-today` `10#hold-dialog` `10#hold-dialog-today` `10#hold-dialog18` `10#hold-end-busy` `10#hold-end-dialog` `10#hold-form` `10#hold-limit` `10#hold-ready` `10#hold-ready18` `10#hold-start-picked` `10#hold-start18` `10#hold-started-today` `10#hold-today-blocked` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` |
| [K22](../copy.md#k22) | 이 기간에 예약한 수업이 있어요 | `10#hold-conflict` `10#hold-conflict-today` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` |
| [K22](../copy.md#k22) | 아래 수업을 먼저 취소한 뒤 다시 신청해 주세요. | `10#hold-conflict` `10#hold-conflict-today` `12#cancel-b3-busy` `12#cancel-b3-dialog` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` `12#sheet-b3` |
| [K22](../copy.md#k22) | 겹치는 수업을 취소하면 신청할 수 있어요 | `10#hold-conflict-today` `12#sheet-b0-hold` `12#sheet-b1-hold` `12#sheet-b2-hold` |
| [K22](../copy.md#k22) | 줄어드는 기간에 예약한 수업이 있어요 | `10#hold-end-conflict` `10#hold-end-conflict-hidden` |
| [K22](../copy.md#k22) | 아래 수업을 먼저 취소해 주세요. | `10#hold-end-conflict` |
| [K22](../copy.md#k22) | 줄어드는 기간의 예약이나 대기를 먼저 취소해 주세요. | `10#hold-end-conflict-hidden` |
| [K22](../copy.md#k22) | 오늘은 새 홀딩을 신청할 수 없어요 | `10#hold-today-blocked` |
| [K22](../copy.md#k22) | 오늘 끝낸 홀딩이 있어요. 내일 다시 신청해 주세요. | `10#hold-today-blocked` |
| [K22](../copy.md#k22) | 내일부터 신청할 수 있어요 | `10#hold-started-today` `10#hold-today-blocked` |
| [K22](../copy.md#k22) | 오늘부터는 홀딩할 수 없어요 | `10#hold-started-today` |
| [K22](../copy.md#k22) | 오늘 시작한 수업이 있어요. 내일부터 신청해 주세요. | `10#hold-started-today` |
| [K23](../copy.md#k23) | 이 공지를 볼 수 없어요 | `11#notice-denied` |
| [K23](../copy.md#k23) | 공지 목록을 새로 불러왔어요. | `11#notice-denied` |
| [K24](../copy.md#k24) | 이 폰에서는 알림이 꺼져 있어요 | `7#noti-os-denied` |
| [K24](../copy.md#k24) | 폰 설정에서 알림을 허용하면 받을 수 있어요. | `7#noti-os-denied` |
| [K24](../copy.md#k24) | 폰 설정 열기 | `7#noti-os-denied` |
| [K24](../copy.md#k24) | 이 폰에서 알림을 아직 허용하지 않았어요 | `7#noti-os-undetermined` |
| [K24](../copy.md#k24) | 허용하면 등록 결과와 예약 소식을 바로 알려 드려요. | `7#noti-os-undetermined` |
| [K24](../copy.md#k24) | 알림 허용 | `7#noti-os-undetermined` |
| [K25](../copy.md#k25) | 탈퇴를 처리하는 중 | `9#wd-processing` |
| [K25](../copy.md#k25) | 탈퇴가 처리됐는지 아직 알 수 없어요 | `9#wd-unknown` `9#wd-unknown-repeat` |
| [K25](../copy.md#k25) | 다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요. | `9#wd-unknown` |
| [K25](../copy.md#k25) | 다시 탈퇴하지 말고 잠시 뒤에 다시 확인해 주세요. 계속되면 운영팀에 문의해 주세요. | `9#wd-unknown-repeat` |
| [K25](../copy.md#k25) | 탈퇴가 완료됐어요 | `9#wd-done` |
| [K25](../copy.md#k25) | 모든 폰에서 로그인이 끝났어요. | `9#wd-done` |
