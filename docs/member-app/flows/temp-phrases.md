# 흐름 시안 임시 문구·핵심 문구

[검토 기록](README.md) · [문구 원문 copy.md](../copy.md)

2026-12-17 문구 확정 1차로 시안의 임시 문구 158개(보이는 글 144개, 밑줄로 표시하지 못하는 글 14개)를 정리했다. 137개 보이는 글과 14개 숨은 글은 [copy.md](../copy.md) 2절에 확정안과 근거를 적어 그 문서를 원문으로 삼았고, 원문 문서에 이미 있던 7개는 밑줄만 뗐다([copy.md 5절](../copy.md#5-원문에-있어-옮기지-않은-글)). 확정 전 목록(144개·14개와 결정 반영으로 바뀐 글, 원문과 다르게 쓴 글)은 main `8eda1db`의 이 파일에 있다.

시안의 표시 규칙은 [검토 기록 문구 규칙](README.md#문구-규칙)에 있다. 2026-12-17 사용자가 핵심 문구 13개를 확정해(K05는 대안 ③ 상황별, 나머지는 확정안 그대로) 검토 대기 표시도 뗐다. 지금 남은 표시는 아래와 같다.

| 표시 | 뜻 | 개수 |
|---|---|---|
| 점선 밑줄(`T()`) | 원문(원문 다섯 문서와 copy.md)에 없는 임시 문구. 2026-12-22 77개를 모두 확정해 뗐고, 그 뒤 새로 생긴 번호 변경의 안내 글 4개도 같은 날 확정해 뗐다([확정 기록](#temp-phone-2026-12-22)) | 0개 |
| 파선 밑줄(`K()`) | copy.md 3절 핵심 문구가 사용자 검토를 기다리는 동안 쓴 표시. 2026-12-17 확정으로 뗐다 | 0개 |

<a id="temp-2026-12-22"></a>
## 2026-12-22 전부 확정

B 카드형 통합과 수업예약 흐름, 정지한 센터 흐름(14), 서버 규칙 맞춤(흐름 1·2·3·7·9의 잠금·발송 제한·시도 초과·10분 지남)에서 생긴 임시 문구 **77개를 2026-12-22 사용자가 모두 추천대로 확정했다**. 글은 [copy.md](../copy.md) 2절로 옮겼고 이제 그 문서가 원문이다. 시안의 점선 밑줄은 뗐다. 이 반영은 **수정 완료, 독립 검증 통과(2026-12-22)**다. 확정 전 목록(표 124행)은 main `d18899d`의 이 파일에 있다.

1~12번은 글이나 쓰는 자리를 골라야 했던 것이고(2번은 그대로), 13~77번은 그대로 확정한 글이다. “확정 전 글”이 “같음”이면 글이 바뀌지 않았다. 상태는 HTML을 렌더링해 모았고, 전체 상태는 copy.md의 그 번호 행에 있다.

| 번호 | 확정 전 글 | 확정 글 | copy.md | 쓰인 상태 |
|---|---|---|---|---|
| 1 | 홀딩 기간 1월 13일 ~ 1월 13일 | 홀딩 기간 {날짜} 하루 (예: 홀딩 기간 1월 13일 하루) | F13-12 | `13#sheet-need-why` `13#book-pass` |
| 2 | 오늘까지 | 오늘까지 (예: 1월 10일 · 오늘까지) | F10-68 | 부품 미리보기 `pass-cards-today` |
| 3 | 같음(흐름 14 `apply-rejected`에만 있던 글을 흐름 4에도 보임) | 신청되지 않았어요 | F4-37 | `4#apply-closed` `4#apply-rejected-closed` `14#apply-rejected` |
| 3 | 같음(흐름 14 `apply-rejected`에만 있던 글을 흐름 4에도 보임) | 센터에 내 정보를 보내지 않았어요. | F4-38 | `4#apply-closed` `4#apply-rejected-closed` `14#apply-rejected` |
| 4 | 예약됐어요 | 예약했어요 | F13-19 | `13#book-done` `13#book-done-late` `13#book-done-two` |
| 4 | 대기 신청됐어요 | 대기를 신청했어요 | F13-35 | `13#wait-done` `13#full-wait-done` |
| 5 | 같은 시간에 다른 예약이 있어요 | 시간이 겹치는 예약이나 대기가 있어요 | F13-25 | `13#book-conflict` |
| 6 | 지금은 차감되지 않아요. 취소 마감 전에 빈자리가 생기면 자동으로 예약되고 그때 1회 차감돼요. 남는 횟수는 예상이며 자동 예약을 보장하지 않아요. | 두 글로 나눔: 지금은 차감되지 않아요. 취소 마감 전에 빈자리가 생기면 자동으로 예약되고 그때 1회 차감돼요. / 예상 값이며 자동 예약을 보장하지 않아요. | F13-23 · F12-14 | `13#book-full` `13#sheet-wait` `13#wait-dialog` `13#wait-busy` `13#wait-checking` `13#full-wait-dialog` `13#full-wait-busy` |
| 7 | 예약되지 않았고 횟수도 차감되지 않았어요. 원하면 대기를 직접 신청해 주세요. | 예약되지 않았고 횟수도 차감되지 않았어요. 원하면 대기 신청을 눌러 주세요. | F13-22 | `13#book-full` |
| 8 | 기간제 수강권이라 횟수가 차감되지 않아요. | {수강권 이름}은 횟수가 차감되지 않아요. (예: 1개월 자유권은 횟수가 차감되지 않아요.) | F13-14 | `13#sheet-two` `13#book-dialog-free` |
| 9 | 그룹 10회권의 취소 가능 횟수가 0회예요. | {수강권 이름}의 취소 가능 횟수가 남지 않았어요. (예: 그룹 10회권의 취소 가능 횟수가 남지 않았어요.) | F13-15 | `13#sheet-limit0` `13#book-dialog-limit0` |
| 10 | 지금은 새 예약을 받지 않아서, 취소하면 다시 예약하지 못할 수 있어요 | 지금은 새 예약을 받지 않아요. 취소하면 다시 예약하지 못할 수 있어요 | F14-15 | `14#cancel-dialog` `14#cancel-busy` |
| 10 | 지금은 새 대기를 받지 않아서, 취소하면 다시 신청하지 못할 수 있어요 | 지금은 새 대기를 받지 않아요. 취소하면 다시 신청하지 못할 수 있어요 | F14-16 | `14#wait-cancel-dialog` `14#wait-cancel-busy` |
| 11 | 12분 뒤에 확인할 수 있어요 | {n}분 뒤에 탈퇴할 수 있어요 (예: 12분 뒤에 탈퇴할 수 있어요) | F9-28 | `9#wd-pw-locked` |
| 12 | 바꿀 수 있는 순서가 없어요. | 바꿀 수 있는 순서가 없어요 | F14-25 | 2026-12-22 서버 규칙 변경으로 쓰지 않음(확정 때 `14#reorder`) |
| 13 | 같음 | 남았어요 | F10-64 | `10#pass-tab` `10#pass-detail-loading` `10#pass-detail` `10#pass-history-error` `10#hold-done` `10#pass-tab-hold` 외 16곳 |
| 14 | 같음 | 전체 | F10-65 | `10#pass-tab` `10#pass-detail-loading` `10#pass-detail` `10#pass-history-error` `10#hold-done` `10#pass-tab-hold` 외 16곳 |
| 15 | 같음 | {날짜}까지 (예: 3월 31일까지) | F10-66 | `10#pass-tab` `10#pass-tab-2` `10#pass-tab-revoked` `10#pass-tab-hold` `10#hold-cancel-dialog` `10#hold-cancel-busy` 외 14곳 |
| 16 | 같음 | {n}일 남음 (예: 80일 남음) | F10-67 | `10#pass-tab` `10#pass-tab-2` `10#pass-tab-revoked` `10#pass-detail-loading` `10#pass-detail` `10#pass-detail-unlimited` 외 20곳 |
| 17 | 같음 | 수업 목록을 불러오는 중 | F13-01 | `13#book-loading` |
| 18 | 같음 | {n}개 수업 (예: 3개 수업) | F13-02 | `13#book-today` `13#pull-refresh` `13#cal-error` `13#offline` `13#day-5` `13#day-7` 외 107곳 |
| 19 | 같음 | 수업 목록을 불러오지 못했어요 | F13-03 | `13#day-error` |
| 20 | 같음 | 달력 표시를 불러오지 못했어요 | F13-04 | `13#cal-error` |
| 21 | 같음 | {날짜} {시각}부터 예약 (예: 1월 12일 (화) 19:00부터 예약) | F13-05 | `13#day-26` `13#month-26` `13#view-notopen` |
| 22 | 같음 | 겹치는 수업 {수업 이름} (예: 겹치는 수업 기초 요가) | F13-06 | `13#book-today` `13#pull-refresh` `13#cal-error` `13#day-12` `13#day-14` `13#week-prev` 외 34곳 |
| 23 | 같음 | 이 수업을 더 볼 수 없어요 | F13-07 | `13#class-gone` |
| 23 | 같음 | 수업 목록을 새로 불러왔어요. | F13-08 | `13#class-gone` |
| 24 | 같음 | 수업 정보를 불러오는 중 | F13-09 | `13#sheet-loading` |
| 25 | 같음 | 수업 정보를 불러오지 못했어요 | F13-10 | `13#sheet-error` |
| 26 | 같음 | 취소 가능 횟수 {n}회 (예: 취소 가능 횟수 2회) | F13-11 | `13#sheet-book` `13#sheet-two` `13#sheet-two-p1` `13#sheet-late` `13#sheet-offline` `13#book-dialog` 외 18곳 |
| 27 | 같음 | 예약이 확정되면 {수강권 이름}에서 1회 차감돼요. (예: 예약이 확정되면 그룹 10회권에서 1회 차감돼요.) | F13-13 | `13#sheet-book` `13#sheet-two-p1` `13#sheet-late` `13#sheet-limit0` `13#sheet-offline` `13#book-dialog` 외 11곳 |
| 28 | 같음 | {수강권 이름}으로 예약하고 횟수는 차감되지 않아요 (예: 1개월 자유권으로 예약하고 횟수는 차감되지 않아요) | F13-16 | `13#book-dialog-free` |
| 29 | 같음 | 쓸 수 있는 수강권이 있으면 예약할 수 있어요 | F13-17 | `13#sheet-need` `13#sheet-need-why` `13#sheet-nopass` `13#book-pass` |
| 30 | 같음 | 연결되면 예약할 수 있어요 | F13-18 | `13#sheet-offline` |
| 31 | 같음 | 예약 완료 · 상태 다시 확인 | F13-20 | `13#book-done-stale` |
| 31 | 같음 | 예약은 완료됐어요. 최신 상태를 불러오지 못했어요. | F13-21 | `13#book-done-stale` |
| 32 | 같음 | 예약 마감이 지났어요 | F13-24 | `13#book-closed` |
| 33 | 같음 | 고른 수강권을 쓸 수 없어요 | F13-26 | `13#book-pass` |
| 34 | 같음 | 예약되지 않았고 횟수도 차감되지 않았어요. | F13-27 | `13#book-closed` `13#book-conflict` `13#book-pass` |
| 35 | 같음 | 이미 예약된 수업이에요 | F13-28 | `13#book-already` |
| 36 | 같음 | 예약하지 못했어요 | F13-29 | `13#book-fail` |
| 37 | 같음 | 예약 결과를 확인하는 중 | F13-30 | `13#book-checking` |
| 38 | 같음 | 예약 결과 확인 중 | F13-31 | `13#book-unknown` `13#day-13-unknown` |
| 38 | 같음 | 예약됐는지 아직 알 수 없어요. 다시 예약하지 말고 결과 확인을 눌러 주세요. | F13-32 | `13#book-unknown` `13#day-13-unknown` |
| 39 | 같음 | 확인 중 | F13-33 | `13#day-13-unknown` `14#my-unknown` |
| 40 | 같음 | 이 예약의 결과를 확인할 수 없어요 | F13-34 | `13#book-denied` |
| 41 | 같음 | 대기 신청 결과를 확인하는 중 | F13-36 | `13#wait-checking` |
| 42 | 같음 | 대기가 마감됐어요 | F13-37 | `13#wait-closed` |
| 42 | 같음 | 대기는 신청되지 않았어요. | F13-38 | `13#wait-closed` |
| 43 | 같음 | 방금 자리가 났어요 | F13-39 | `13#wait-seat` |
| 43 | 같음 | 대기는 신청되지 않았어요. 원하면 예약하기를 눌러 주세요. | F13-40 | `13#wait-seat` |
| 44 | 같음 | 대기 취소 결과를 확인하는 중 | F13-41 | `13#wait-cancel-checking` |
| 45 | 같음 | 예약 취소 결과를 확인하는 중 | F13-42 | `13#cancel-checking` `14#cancel-checking` |
| 46 | 같음 | 예약 취소 결과 확인 중 | F14-01 | `14#cancel-unknown` `14#my-unknown` |
| 46 | 같음 | 취소됐는지 아직 알 수 없어요. 다시 취소하지 말고 결과 확인을 눌러 주세요. | F14-02 | `14#cancel-unknown` |
| 47 | 같음 | 대기가 이미 끝났어요 | F14-03 | `14#wait-cancel-ended` |
| 47 | 같음 | 취소 마감이 지나 대기가 끝났어요. 횟수는 차감되지 않았어요. | F14-04 | `14#wait-cancel-ended` |
| 48 | 같음 | 다음 수업 | F12-24 | `12#my` `12#my-profile-error` `12#my-profile-saved` `12#sheet-b1` `12#cancel-dialog` `12#cancel-busy` 외 33곳 |
| 49 | 같음 | 센터 정보를 확인하는 중 | F14-05 | `14#return-loading` |
| 50 | 같음 | 예약되지 않았어요 | F14-06 | `14#found-change` |
| 50 | 같음 | 횟수는 차감되지 않았어요. | F14-07 | `14#found-change` |
| 51 | 같음 | 지금은 새 예약을 받지 않아요 | F14-08 | `14#found-change` `14#class-tab` `14#class-tab-none` |
| 52 | 같음 | 이미 예약했거나 대기 중인 수업은 그대로 있어요. 마이페이지에서 보고 취소할 수 있어요. | F14-09 | `14#found-change` `14#class-tab` |
| 53 | 같음 | 내 일정 보기 | F14-10 | `14#found-change` `14#class-tab` |
| 54 | 같음 | 궁금한 점은 센터에 문의해 주세요. | F14-11 | `14#found-change` `14#class-tab` `14#class-tab-none` `14#notice-tab` `14#inbox-notice-closed` |
| 55 | 같음 | 센터에 전화 걸기 | F14-12 | `14#found-change` `14#pass-detail` `14#pass-tab-hold` `14#pass-tab-holding` `14#class-tab` `14#class-tab-none` `14#notice-tab` `14#inbox-notice-closed` |
| 56 | 같음 | 지금은 자리가 나도 자동으로 예약되지 않아요 | F14-13 | `14#sheet-b2` `14#wait-cancel-dialog` `14#wait-cancel-busy` |
| 56 | 같음 | 취소 마감까지 예약으로 바뀌지 않으면 대기가 끝나요. | F14-14 | `14#sheet-b2` `14#wait-cancel-dialog` `14#wait-cancel-busy` |
| 57 | 같음 | 확인한 뒤에 예약을 취소할 수 있어요. 다시 시도해 주세요. | F14-17 | `14#unknown` |
| 58 | 같음 | 센터 정보를 확인한 뒤 취소할 수 있어요 | F14-18 | `14#unknown-sheet` |
| 59 | 같음 | 지금은 홀딩을 신청할 수 없어요 | F14-19 | `14#pass-detail` |
| 60 | 같음 | 지금은 홀딩을 취소할 수 없어요 | F14-20 | `14#pass-tab-hold` |
| 61 | 같음 | 지금은 홀딩을 끝낼 수 없어요 | F14-21 | `14#pass-tab-holding` |
| 62 | 같음 | 지금은 새 등록을 받지 않아요. 연결을 끊으면 새 등록을 받을 때까지 다시 신청할 수 없어요 | F14-22 | `14#dc-dialog` `14#dc-busy` |
| 63 | 같음 | 지금은 새 등록을 받지 않아요. 취소하면 새 등록을 받을 때까지 다시 신청할 수 없어요 | F14-23 | `14#req-cancel-dialog` |
| 64 | 같음 | {센터 이름}는 지금 자리를 바꿀 수 없어요. (예: 가상센터는 지금 자리를 바꿀 수 없어요.) | F14-24 | 2026-12-22 서버 규칙 변경으로 쓰지 않음(확정 때 `14#reorder` `14#reorder-3` `14#reorder-3-moved`) |
| 65 | 같음 | 지금은 공지사항을 볼 수 없어요 | F14-26 | `14#notice-tab` |
| 66 | 같음 | 지금은 이 공지를 볼 수 없어요 | F14-27 | `14#inbox-notice-closed` |
| 67 | 같음 | {날짜} {수업 이름} 대기가 끝났어요. (예: 1월 14일 필라테스 대기가 끝났어요.) | F14-28 | `14#inbox-wait-ended` |
| 68 | 같음 | {n}분 뒤에 다시 시도할 수 있어요. 비밀번호가 기억나지 않으면 비밀번호 찾기를 이용해 주세요. (예: 12분 뒤에 다시 시도할 수 있어요. 비밀번호가 기억나지 않으면 비밀번호 찾기를 이용해 주세요.) | F1-32 | `1#login-locked` |
| 69 | 같음 | {n}분 뒤에 로그인할 수 있어요 (예: 12분 뒤에 로그인할 수 있어요) | F1-33 | `1#login-locked` |
| 70 | 같음 | 지금은 인증번호를 보낼 수 없어요 | C-20 | `2#info-limited` `2#otp-limited` `3#phone-limited` `3#otp-limited` `7#phone-new-limited` `7#phone-otp-limited` |
| 70 | 같음 | {n}분 뒤에 다시 받을 수 있어요. (예: 25분 뒤에 다시 받을 수 있어요.) | C-21 | `2#info-limited` `2#otp-limited` `3#phone-limited` `3#otp-limited` `7#phone-new-limited` `7#phone-otp-limited` |
| 71 | 같음 | {n}분 뒤에 인증번호를 받을 수 있어요 (예: 25분 뒤에 인증번호를 받을 수 있어요) | C-22 | `2#info-limited` `3#phone-limited` `7#phone-new-limited` |
| 72 | 같음 | 이 인증번호는 더 쓸 수 없어요 | C-23 | `2#otp-exceeded` `3#otp-exceeded` `7#phone-otp-exceeded` |
| 73 | 같음 | 잠시 비밀번호를 확인할 수 없어요 | C-24 | `7#phone-pw-locked` `9#wd-pw-locked` |
| 73 | 같음 | {n}분 뒤에 다시 시도할 수 있어요. (예: 12분 뒤에 다시 시도할 수 있어요.) | C-25 | `7#phone-pw-locked` `9#wd-pw-locked` |
| 74 | 같음 | {n}분 뒤에 확인할 수 있어요 (예: 12분 뒤에 확인할 수 있어요) | F7-53 | `7#phone-pw-locked` |
| 75 | 같음 | 비밀번호를 확인한 지 10분이 지났어요 | F7-54 | `7#phone-reauth` |
| 75 | 같음 | 번호를 바꾸려면 비밀번호를 다시 입력해 주세요. | F7-55 | `7#phone-reauth` |
| 76 | 같음 | 밝기 | F7-56 | `7#theme-system` `7#theme-light` `7#theme-dark` |
| 76 | 같음 | 색상 | F7-57 | `7#theme-system` `7#theme-light` `7#theme-dark` |
| 77 | 같음 | 청록 | F7-58 | `7#theme-system` `7#theme-light` `7#theme-dark` |
| 77 | 같음 | 데님 | F7-59 | `7#theme-system` `7#theme-light` `7#theme-dark` |
| 77 | 같음 | 핑크 | F7-60 | `7#theme-system` `7#theme-light` `7#theme-dark` |

글과 함께 바뀐 것:

- **1번**: 홀딩 기간이 하루뿐일 때만 “하루”로 쓴다. 홀딩 신청 확인창과 홀딩 내역은 요일을 넣어 “1월 13일 (수) 하루”다. 하루짜리 확인창·내역은 시안에 상태가 없어 규칙만 적었다([copy.md 1.4절](../copy.md#14-숫자날짜시간)).
- **3번**: 동의하고 신청한 사이에 센터가 등록을 닫은 경우를 흐름 4에도 그렸다(`4#apply-closed` 신청 이력 없음, `4#apply-rejected-closed` 거절 이력 있음). 신청을 보내지 않고 그냥 연 상세(`4#detail-closed` `4#detail-rejected-closed`)에는 이 안내가 없다.
- **6번**: 나눈 뒤 글은 “자동 예약되면 남는 횟수” 바로 아래에 둔다.
- **11번**: 버튼이 “탈퇴하기”인 흐름 9만 바꿨다. 버튼이 “확인”인 `7#phone-pw-locked`는 74번 “12분 뒤에 확인할 수 있어요” 그대로다.
- **12번**: 저장 버튼 위 사유 자리로 옮기고, `14#reorder`에서만 “순서를 바꾸면 저장할 수 있어요”를 뺐다. 그 뒤 서버 규칙이 바뀌어(순서 바꾸기는 정지한 센터가 섞여도 제한 없음) 이 상태와 12·64번 글을 쓰지 않는다.

값이 든 글은 `{…}` 자리의 예다. “오늘까지”는 종료일 당일에 “{n}일 남음” 자리에 들어가며, 탭은 “1월 10일 · 오늘까지”, 상세는 “1월 1일 ~ 1월 10일 · 오늘까지”처럼 한 줄로 읽힌다([규칙](../design-system.md#7-부품-상태-규격)의 수강권 카드).

흐름 14는 회원에게 정지·운영 중단이라는 말과 이유, 다시 운영한다는 사실을 알리지 않는다(2026-12-22 사용자 결정, [검토 기록 15.2절](README.md#flow-14)). 할 수 없는 일만 “지금은 ~” 꼴로 적는다. “지금은 새 등록을 받지 않아요”는 [02](../../foundation/02-requirements.md#32-센터-검색과-등록)의 확정 문구라 이 표에 없다.

점선 없이 함께 확인하던 글(흐름 13) 세 개는 모두 이번 확정에 들어 있다: “홀딩 기간 1월 13일 ~ 1월 13일”은 1번(글이 바뀜), “겹치는 수업 {수업 이름}”은 22번, “취소 가능 횟수 2회”는 26번이다. 이번 확정에서 빠진 글은 없다.

<a id="temp-phone-2026-12-22"></a>
### 번호 변경의 새 안내 글 4개(2026-12-22 확정)

77개를 확정한 뒤 [확정 계약 맞춤](README.md#contract-align)에서 새로 생긴 글이다. **2026-12-22 사용자가 4개를 모두 지금 글 그대로 확정했다**. 글은 [copy.md](../copy.md) 2절(F7-61~64)에 있고 그 문서가 원문이다. 시안의 점선 밑줄은 뗐다.

| 번호 | 확정 전 글 | 확정 글 | copy.md | 쓰인 상태 |
|---|---|---|---|---|
| 78 | 같음 | 번호 변경 결과 확인 중 | F7-61 | `7#phone-unknown` |
| 79 | 같음 | 번호가 바뀌었는지 아직 알 수 없어요. 다시 바꾸지 말고 결과 확인을 눌러 주세요. | F7-62 | `7#phone-unknown` |
| 80 | 같음 | 다른 기기에서 번호가 바뀌었어요 | F7-63 | `7#phone-other` |
| 81 | 같음 | 이제 아래 번호로 로그인해요. | F7-64 | `7#phone-other` |

- **78·79번**: 번호 변경(A6)의 응답이 유실되고 내 정보 조회(X2)도 실패해 번호가 바뀌었는지 모를 때의 안내다. 연결 끊기 결과를 모를 때의 글(F8-26·27)과 같은 꼴이다. 버튼은 확정 글 “결과 확인”을 쓴다.
- **80·81번**: X2의 번호가 방금 넣은 번호도 이전 번호도 아니면 까닭 없이 다른 번호만 보이게 되므로, 휴대폰 번호 상세 맨 위에 둔 안내 한 개(제목과 설명)다.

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
