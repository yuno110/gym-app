# 흐름 시안 임시 문구

[검토 기록](README.md)

문서(screen-flows.md·startup-api-matrix.md·01-tech-stack.md·02-requirements.md·design-system.md)에 문구가 없어 시안에서 정한 글이다. 시안 화면에서는 점선 밑줄로 표시하며(조작판 "임시 문구에 점선 밑줄"), 각 상태의 조작판에도 목록이 나온다. 문구 확정은 문구 결정 때 한다. 아래는 모든 상태를 라이트·기본 글자로 렌더링해 모은 목록이다.

- 원문 다섯 문서에 글자 그대로 있는 글만 표시 없이 썼다. 그 밖의 보이는 글은 모두 점선 밑줄로 표시해 아래 표에 모았다. 대조 방법과 결과는 [검토 기록 4절](README.md#4-자체-점검-결과)의 "문구 원문 대조"에 있다.
- 원문에 비슷한 글이 있으나 글자를 바꿔 쓴 임시 문구의 근거는 [원문과 다르게 쓴 글](#원문과-다르게-쓴-글)에, 속성 값이나 낭독 전용이라 밑줄을 달 수 없는 글은 [밑줄로 표시하지 못하는 글](#밑줄로-표시하지-못하는-글)에 따로 모았다.
- 가상 정보(가상센터·시험로 1·문의 예시·09:00~18:00·하늘·2000-05-06 등)는 startup-api-matrix.md의 시험 자료다. 010-0000-0001은 같은 문서 86줄 시험 번호 821000000001을 국내 표기로 쓴 것이고, 버전 9·10은 85줄과 17줄, 인증번호 123456은 02-requirements.md 171줄의 고정 인증번호다. 한빛센터는 screen-flows.md 333줄의 비교용 가상 이름으로, 흐름 4 검색 목록(`search`·`done`·`done-refresh-fail`)의 이름순 예시와 흐름 5 센터 전환에 썼다. "주소 예시"(한빛센터 주소)와 검색어 "요가", 생년월일 2013-03-02, 오입력 예 123465, 다시 받기까지 남은 초 42는 시안에서 정한 값이다. 숫자·기호만인 값은 문구가 아니라 표에 넣지 않았다.

## 화면에 보이는 임시 문구

| 임시 문구 | 쓰인 상태 |
|---|---|
| "gym-app"에서 알림을 보내도록 허용할까요? | `flow-6-alerts#perm-os` |
| + 센터 추가 | `flow-5-home#menu-one` `flow-5-home#menu` |
| 010-0000-0001로 보낸 인증번호 6자리를 입력해 주세요. | `flow-2-signup#otp` `flow-2-signup#otp-wrong` `flow-2-signup#otp-expired` `flow-2-signup#otp-verifying` `flow-2-signup#reauth` `flow-3-reset#otp` `flow-3-reset#otp-expired` `flow-3-reset#otp-verifying` |
| 1월 10일 10:00 | `flow-6-alerts#inbox` `flow-6-alerts#inbox-read-busy` `flow-6-alerts#inbox-not-active` `flow-6-alerts#inbox-all-read` `flow-6-alerts#inbox-center` `flow-6-alerts#inbox-center-read` `flow-6-alerts#inbox-center-all-read` |
| 30초 뒤 다시 시도할 수 있어요 | `flow-1-start#login-429` |
| 30초 뒤 다시 시도할 수 있어요. | `flow-1-start#login-429` |
| 가상센터 신청을 취소할까요? | `flow-4-center#cancel-dialog` |
| 가상센터 알림과 모든 센터의 등록 결과 | `flow-6-alerts#inbox-center` `flow-6-alerts#inbox-center-read` `flow-6-alerts#inbox-center-all-read` |
| 가상센터에 아래 정보를 제공해요. | `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#submitting` `flow-4-center#terms-changed` |
| 가입 결과 확인 중 | `flow-2-signup#lost` |
| 가입 상태 확인 중 | `flow-2-signup#state-changed` |
| 가입 상태를 확인하지 못했어요 | `flow-2-signup#hold` |
| 가입을 마무리하는 중 | `flow-2-signup#finishing` |
| 가입이 완료됐어요 | `flow-2-signup#done` |
| 가입한 휴대폰 번호로 인증번호를 보내요. | `flow-3-reset#phone` `flow-3-reset#phone-checking` `flow-3-reset#not-member` `flow-3-reset#phone-error` |
| 검색 결과가 없어요 | `flow-4-center#search-empty` |
| 검색 결과를 새로 불러왔어요. | `flow-4-center#detail-gone` |
| 결과를 아직 알 수 없어요. 새로 신청하지 말고 결과를 확인해 주세요. | `flow-4-center#unknown` |
| 계속 | `flow-1-start#update-suggest` `flow-6-alerts#perm-intro` |
| 관리자가 승인하면 이용할 수 있어요 | `flow-4-center#detail-pending` `flow-4-center#state-changed` |
| 관리자가 승인하면 이용할 수 있어요. | `flow-4-center#offline` `flow-4-center#none-pending` `flow-4-center#pull-refresh` `flow-4-center#cancel-dialog` `flow-4-center#cancel-busy` |
| 끝나면 로그인 화면으로 이동해요. | `flow-1-start#ending-resume` |
| 나중에 다시 확인해 주세요. | `flow-4-center#search-all-empty` |
| 내 센터 목록을 확인해 주세요. | `flow-6-alerts#inbox-not-active` |
| 내 센터 정보를 다시 불러오고 있어요. | `flow-5-home#access-lost` |
| 내 센터 정보를 다시 불러올게요. | `flow-4-center#access-denied` |
| 내 신청 | `flow-4-center#offline` `flow-4-center#none-pending` `flow-4-center#pull-refresh` `flow-4-center#cancel-dialog` `flow-4-center#cancel-busy` `flow-4-center#none-rejected` |
| 다른 이름으로 찾아보세요. | `flow-4-center#search-empty` |
| 다시 로그인해 주세요 | `flow-1-start#session-gone` |
| 다시 불러오기 | `flow-2-signup#terms-error` `flow-4-center#consent-error` |
| 다시 신청할 수 있어요. | `flow-4-center#detail-rejected` |
| 다시 확인 | `flow-1-start#update-block` |
| 다음 | `flow-2-signup#terms-loading` `flow-2-signup#terms` `flow-2-signup#terms-all` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` |
| 달력 | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` |
| 동의하고 신청 | `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#terms-changed` |
| 동의하려면 약관을 다시 불러와 주세요. | `flow-2-signup#terms-error` `flow-4-center#consent-error` |
| 등록된 센터 확인 중 | `flow-2-signup#done` `flow-3-reset#reset-done` `flow-4-center#loading` |
| 로그인 상태 확인 | `flow-1-start#session-invalid` |
| 로그인 상태를 확인하는 중 | `flow-1-start#session-invalid` |
| 로그인 상태를 확인하지 못했어요 | `flow-1-start#session-hold` |
| 로그인 확인 중 | `flow-1-start#restore` |
| 만 14세 미만은 가입할 수 없어요 | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-2-signup#info-checking` `flow-2-signup#info-registered` |
| 모두 읽음으로 표시했어요 | `flow-6-alerts#inbox-all-read` `flow-6-alerts#inbox-center-all-read` |
| 모든 항목을 입력해 주세요 | `flow-2-signup#info` |
| 문자 인증을 다시 해 주세요 | `flow-2-signup#reauth` |
| 바뀐 약관을 확인하고 다시 동의해 주세요. | `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` `flow-4-center#terms-changed` |
| 버전 확인 중 | `flow-1-start#boot` |
| 번호 바꾸기 | `flow-2-signup#otp` `flow-2-signup#otp-wrong` `flow-2-signup#otp-expired` `flow-2-signup#otp-verifying` `flow-2-signup#reauth` |
| 번호를 확인하지 못했어요 | `flow-3-reset#phone-error` |
| 비밀번호 변경 | `flow-3-reset#new-password` `flow-3-reset#same-password` |
| 비밀번호 변경 결과를 확인하지 못했어요 | `flow-3-reset#lost` `flow-3-reset#lost-ready` |
| 비밀번호 일치 | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-2-signup#info-checking` `flow-2-signup#info-registered` `flow-3-reset#new-password` `flow-3-reset#pw-busy` `flow-3-reset#same-password` |
| 비밀번호 찾기 다시 | `flow-3-reset#lost` `flow-3-reset#lost-ready` |
| 비밀번호가 일치하지 않아요 | `flow-2-signup#info-errors` |
| 비밀번호를 바꿨어요 | `flow-3-reset#reset-done` |
| 새 버전이 있어요 | `flow-1-start#update-suggest` |
| 새 비밀번호 정하기 | `flow-3-reset#new-password` `flow-3-reset#pw-busy` `flow-3-reset#same-password` |
| 새로 확인하는 중 | `flow-4-center#pull-refresh` |
| 새로고침 | `flow-4-center#search-all-empty` |
| 세션 종료를 확인한 뒤 이동할 수 있어요 | `flow-1-start#incomplete` `flow-2-signup#already-member` `flow-2-signup#restart` `flow-2-signup#admin-denied` `flow-3-reset#verify-incomplete` `flow-3-reset#lost` |
| 센터 목록을 불러오지 못했어요 | `flow-4-center#search-error` |
| 센터 선택 | `flow-5-home#menu-one` `flow-5-home#menu` |
| 센터 이름 | `flow-4-center#search-loading` `flow-4-center#search` `flow-4-center#search-query` `flow-4-center#search-empty` `flow-4-center#search-all-empty` `flow-4-center#search-error` `flow-4-center#detail-gone` `flow-4-center#done` `flow-4-center#done-refresh-fail` |
| 센터 정보를 확인하지 못했어요 | `flow-4-center#error` |
| 센터 확인 중 | `flow-5-home#access-lost` |
| 센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요. | `flow-6-alerts#perm-intro` `flow-6-alerts#perm-os` |
| 센터를 찾는 중 | `flow-4-center#search-loading` |
| 수강권을 불러오는 중 | `flow-5-home#first-home-loading` `flow-5-home#switching` `flow-5-home#read-home-loading` |
| 수강권을 불러오지 못했어요 | `flow-5-home#pass-error` |
| 스토어로 이동 | `flow-1-start#update-block` `flow-1-start#update-suggest` |
| 스토어에서 최신 버전으로 업데이트한 뒤 다시 열어 주세요. | `flow-1-start#update-block` |
| 신청 상태가 바뀌었어요 | `flow-4-center#state-changed` |
| 신청은 완료됐어요. 최신 상태를 불러오지 못했어요. | `flow-4-center#done-refresh-fail` |
| 신청을 접수했어요. 결과를 확인하고 있어요. | `flow-4-center#processing` |
| 실명을 입력해 주세요 | `flow-2-signup#info-errors` |
| 안전을 위해 이 로그인을 끝내고 비밀번호 찾기를 처음부터 다시 해요. | `flow-3-reset#lost` `flow-3-reset#lost-ready` |
| 알림을 불러오는 중 | `flow-6-alerts#inbox-loading` `flow-6-alerts#inbox-loading-pending` |
| 알림을 불러오지 못했어요 | `flow-6-alerts#inbox-error` `flow-6-alerts#inbox-error-none` |
| 앱 정보를 확인하지 못했어요 | `flow-1-start#version-error` |
| 앱에 등록된 센터가 아직 없어요 | `flow-4-center#search-all-empty` |
| 약관 원문(W의 버전 HTML)을 앱 안 웹페이지로 이 자리에 열어요. 원문 문구는 아직 정하지 않았어요. | `flow-2-signup#terms-doc` |
| 약관부터 다시 | `flow-2-signup#restart` `flow-2-signup#restart-ready` |
| 약관을 불러오는 중 | `flow-2-signup#terms-loading` |
| 약관을 불러오지 못했어요 | `flow-2-signup#terms-error` `flow-4-center#consent-error` |
| 약관이 바뀌었어요 | `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` `flow-4-center#terms-changed` |
| 업데이트가 필요해요 | `flow-1-start#update-block` |
| 업데이트하면 최신 기능을 쓸 수 있어요 | `flow-1-start#update-suggest` |
| 연결된 뒤 로그인할 수 있어요 | `flow-1-start#login-offline` |
| 연결된 뒤 취소할 수 있어요 | `flow-4-center#offline` |
| 연결을 확인한 뒤 다시 시도해 주세요. | `flow-1-start#version-error` `flow-3-reset#phone-error` `flow-4-center#error` `flow-4-center#search-error` `flow-5-home#pass-error` `flow-6-alerts#inbox-error` `flow-6-alerts#inbox-error-none` |
| 연결을 확인한 뒤 다시 확인해 주세요. | `flow-2-signup#hold` |
| 연결한 뒤 다시 시도해 주세요. | `flow-1-start#login-offline` `flow-4-center#offline` |
| 영문 대문자 | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-2-signup#info-checking` `flow-2-signup#info-registered` `flow-3-reset#new-password` `flow-3-reset#pw-busy` `flow-3-reset#same-password` |
| 영문 소문자 | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-2-signup#info-checking` `flow-2-signup#info-registered` `flow-3-reset#new-password` `flow-3-reset#pw-busy` `flow-3-reset#same-password` |
| 요청이 많아 잠시 기다려야 해요 | `flow-1-start#login-429` |
| 원문 보기 | `flow-2-signup#terms` `flow-2-signup#terms-all` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#submitting` `flow-4-center#terms-changed` |
| 원문을 불러온 뒤 동의할 수 있어요 | `flow-4-center#consent-error` |
| 위 정보 제공에 동의해요 | `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#submitting` `flow-4-center#terms-changed` |
| 이 번호로 로그인해 주세요. | `flow-2-signup#info-registered` |
| 이 번호로 회원가입할 수 있어요. | `flow-3-reset#not-member` `flow-3-reset#verify-incomplete` |
| 이 번호로는 회원가입할 수 없어요 | `flow-2-signup#admin-denied` |
| 이 번호의 계정으로 로그인해 주세요. | `flow-2-signup#already-member` `flow-2-signup#already-member-ready` |
| 이 센터 정보를 더 볼 수 없어요 | `flow-4-center#detail-gone` |
| 이 센터는 지금 이용할 수 없어요 | `flow-6-alerts#inbox-not-active` |
| 이 센터를 이용할 수 없어요 | `flow-5-home#access-lost` |
| 이 신청의 결과를 확인할 수 없어요 | `flow-4-center#access-denied` |
| 이 폰의 로그인이 끝났어요. | `flow-1-start#session-gone` |
| 이미 등록된 센터예요 | `flow-4-center#detail-active` |
| 이번 세션 종료 확인 중 | `flow-1-start#incomplete` `flow-1-start#ending-resume` `flow-2-signup#already-member` `flow-2-signup#restart` `flow-2-signup#admin-denied` `flow-3-reset#verify-incomplete` `flow-3-reset#lost` |
| 이용하려면 아래 약관에 동의해 주세요. | `flow-2-signup#terms` `flow-2-signup#terms-all` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` |
| 이전 단계 | `flow-2-signup#info` `flow-2-signup#info-filled` |
| 이전 로그인 정리 중 | `flow-1-start#ending-resume` |
| 이전 신청이 거절됐어요 | `flow-4-center#detail-rejected` |
| 인증번호 받기 | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-3-reset#phone` |
| 인증번호가 맞지 않아요. 다시 입력해 주세요 | `flow-2-signup#otp-wrong` |
| 인증번호를 다시 받아 주세요 | `flow-2-signup#otp-expired` `flow-2-signup#reauth` `flow-3-reset#otp-expired` |
| 인증한 지 10분이 지나 가입을 마칠 수 없어요. | `flow-2-signup#reauth` |
| 인터넷에 연결되어 있지 않아요 | `flow-1-start#login-offline` `flow-4-center#offline` |
| 읽음 | `flow-6-alerts#inbox-not-active` `flow-6-alerts#inbox-all-read` `flow-6-alerts#inbox-center-read` `flow-6-alerts#inbox-center-all-read` |
| 읽지 않음 | `flow-5-home#menu` `flow-6-alerts#inbox` `flow-6-alerts#inbox-center` |
| 입력한 정보를 지우고 약관 동의부터 다시 진행해요. | `flow-2-signup#restart` `flow-2-signup#restart-ready` |
| 잠시 뒤 다시 확인해요. | `flow-4-center#checking` |
| 저장된 정보는 그대로 두었어요. 연결을 확인한 뒤 다시 확인해 주세요. | `flow-1-start#session-hold` |
| 전화 걸기 | `flow-4-center#detail` `flow-4-center#detail-pending` `flow-4-center#detail-rejected` `flow-4-center#detail-active` `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#submitting` `flow-4-center#processing` `flow-4-center#checking` `flow-4-center#checking-busy` `flow-4-center#unknown` `flow-4-center#terms-changed` `flow-4-center#state-changed` |
| 정보 제공에 동의해야 신청할 수 있어요 | `flow-4-center#consent` `flow-4-center#terms-changed` |
| 주소 예시 | `flow-4-center#search` `flow-4-center#done` `flow-4-center#done-refresh-fail` |
| 지금 버전 | `flow-1-start#update-block` |
| 지금 버전으로는 이용할 수 없어요 | `flow-1-start#update-block` |
| 지금 버전으로도 계속 이용할 수 있어요. | `flow-1-start#update-suggest` |
| 최소 지원 버전 | `flow-1-start#update-block` |
| 최신 상태로 다시 보여 드려요. | `flow-4-center#state-changed` |
| 취소하면 관리자의 신청 목록에서 사라져요. | `flow-4-center#cancel-dialog` |
| 표시된 항목을 고쳐 주세요 | `flow-2-signup#info-errors` |
| 필수 | `flow-2-signup#terms` `flow-2-signup#terms-all` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#submitting` `flow-4-center#terms-changed` |
| 필수 약관에 모두 동의해야 다음으로 갈 수 있어요 | `flow-2-signup#terms-loading` `flow-2-signup#terms` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` |
| 허용 | `flow-6-alerts#perm-os` |
| 허용 안 함 | `flow-6-alerts#perm-os` |
| 허용하지 않아도 앱을 그대로 쓸 수 있고, 나중에 폰 설정에서 바꿀 수 있어요. | `flow-6-alerts#perm-intro` |
| 확인 | `flow-2-signup#otp` `flow-2-signup#otp-wrong` `flow-2-signup#otp-expired` `flow-2-signup#reauth` `flow-3-reset#otp` `flow-3-reset#otp-expired` `flow-4-center#access-denied` |
| 회원가입 처음부터 | `flow-1-start#incomplete` `flow-1-start#incomplete-ready` |
| 회원가입을 약관 동의부터 다시 진행해 주세요. | `flow-1-start#incomplete` `flow-1-start#incomplete-ready` |
| 휴대폰 번호 또는 비밀번호를 확인해 주세요 | `flow-1-start#login-fail` |
| 휴대폰 번호와 비밀번호를 입력해 주세요 | `flow-1-start#login` `flow-1-start#session-gone` |
| OS 권한 창(모의) | `flow-6-alerts#perm-os` |

합계 144개.

## 결정 반영으로 바뀐 글(2026-12-17)

[검토 기록 5절](README.md#5-결정-결과)의 사용자 결정을 반영하며 아래 글을 바꿨다. 원문에 들어간 글은 점선 밑줄을 뗐고, 원문에 없는 새 글은 위 표에 더했다. 줄 번호는 결정 반영 뒤 문서다(screen-flows.md는 줄 수가 같다).

| 글 | 바뀐 내용 | 근거 |
|---|---|---|
| 여성 · 남성 | 임시 표시 해제(원문) | 결정 #8. screen-flows.md 94줄 "성별 선택(여성·남성, 2026-12-17 결정)" |
| 새 비밀번호 | 임시 표시 해제(원문) | 결정 #7. screen-flows.md 95줄 "새 비밀번호와 확인 칸 하나" |
| 42초 뒤 다시 받을 수 있어요 | 삭제. 원문 "다시 받기까지 n초"에 따라 "다시 받기까지 42초"로 표시(밑줄 없음) | 결정 #6. screen-flows.md 95줄. 유효시간 0:42·0:00 표시도 없앴다 |
| 알림을 받아 보세요 | 삭제. 제목을 원문 "승인되면 알려 드릴까요?"로 표시(밑줄 없음) | 결정 #4. screen-flows.md 196줄 |
| 예약 결과와 변경 사항을 바로 알려 드려요. | 삭제. 새 임시 문구 "센터가 신청을 승인하거나 거절하면 바로 알려 드려요. 예약 결과와 변경 사항도 알려 드려요."로 바꿈 | 결정 #4. 안내 시점이 센터 가입 신청 직후로 바뀌어 등록 결과를 먼저 적었다 |
| 약관 원문(W의 버전 HTML)이 이 자리에 표시돼요. 원문 문구와 표시 방식은 아직 정하지 않았어요. | 새 임시 문구 "약관 원문(W의 버전 HTML)을 앱 안 웹페이지로 이 자리에 열어요. 원문 문구는 아직 정하지 않았어요."로 바꿈 | 결정 #5. 표시 방식은 앱 안 웹페이지로 정했고 원문 문구는 미정 |
| 비밀번호 조건(낭독 이름) | 밑줄로 표시하지 못하는 글에서 뺌(원문) | screen-flows.md 95줄 "비밀번호 조건" |

## 원문과 다르게 쓴 글

원문에 가까운 글이 있으나 화면 표시상 그대로 쓰지 못해 바꾼 글이다. 위 표에도 들어 있다. 줄 번호는 기준 커밋 fdfbf73의 문서다.

| 임시 문구 | 원문 위치 | 차이 |
|---|---|---|
| 이번 세션 종료 확인 중 | screen-flows.md 79·81·87줄 "이번 세션 종료 확인 후 로그인"·"… 후 가입 처음"·"… 후 찾기" | 원문은 종료 확인 뒤의 이동을 적는다. 화면은 확인을 기다리는 동안의 진행 표시라 "후 …"를 "중"으로 바꿨다 |
| 1월 10일 10:00 | startup-api-matrix.md 115줄 알림 `created_at` "2027-01-10T01:00:00Z" | 원문은 UTC 시각 값이다. 한국 시각으로 바꾼 표시 형식은 문서에 없다 |

## 밑줄로 표시하지 못하는 글

속성 값이거나 낭독기에만 읽혀 점선 밑줄을 달 수 없는 글 중 원문 다섯 문서에 글자 그대로 없는 것 전부다. 모두 임시 문구로 본다. "읽지 않은 알림이 없어요"는 모두 읽음 버튼이 비활성일 때 사유를 낭독으로만 알리는 글이다. 시안에서 T()로 감쌌지만 화면에 보이지 않아 이 절에 둔다.

| 글 | 종류 | 쓰인 상태 |
|---|---|---|
| 개인정보 수집 동의 원문 보기 | 낭독 이름(aria-label) | `flow-2-signup#terms` `flow-2-signup#terms-all` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` |
| 센터 선택, 현재 가상센터 | 낭독 이름(aria-label) | `flow-5-home#first-home-loading` `flow-5-home#first-home` `flow-5-home#pass-error` `flow-5-home#menu-one` `flow-5-home#home-two` `flow-5-home#menu` `flow-5-home#read-home-loading` `flow-5-home#read-home` `flow-5-home#read-home-center-unread` |
| 센터 선택, 현재 한빛센터 | 낭독 이름(aria-label) | `flow-5-home#switching` `flow-5-home#switched` `flow-5-home#access-lost` |
| 이용약관 원문 보기 | 낭독 이름(aria-label) | `flow-2-signup#terms` `flow-2-signup#terms-all` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` |
| 정보 제공 동의 원문 보기 | 낭독 이름(aria-label) | `flow-4-center#consent` `flow-4-center#consent-checked` `flow-4-center#consent-error` `flow-4-center#submitting` `flow-4-center#terms-changed` |
| 경고: | 낭독 전용 글(화면에 안 보임) | `flow-1-start#update-block` `flow-1-start#login-fail` `flow-1-start#login-offline` `flow-1-start#session-hold` `flow-2-signup#terms-error` `flow-2-signup#terms-mismatch` `flow-2-signup#terms-changed` `flow-2-signup#reauth` `flow-2-signup#hold` `flow-3-reset#phone-error` `flow-4-center#offline` `flow-4-center#consent-error` `flow-4-center#unknown` `flow-4-center#access-denied` `flow-4-center#terms-changed` `flow-4-center#done-refresh-fail` `flow-5-home#access-lost` |
| 미충족 | 낭독 전용 글(화면에 안 보임) | `flow-2-signup#info` `flow-2-signup#info-errors` |
| 안내: | 낭독 전용 글(화면에 안 보임) | `flow-1-start#update-suggest` `flow-1-start#login-429` `flow-1-start#session-gone` `flow-2-signup#info-registered` `flow-3-reset#not-member` `flow-4-center#detail-rejected` `flow-4-center#detail-gone` `flow-4-center#processing` `flow-4-center#checking` `flow-4-center#checking-busy` `flow-4-center#state-changed` `flow-6-alerts#inbox-not-active` |
| 완료: | 낭독 전용 글(화면에 안 보임) | `flow-2-signup#done` `flow-3-reset#reset-done` |
| 읽지 않은 알림이 없어요 | 낭독 전용 글(화면에 안 보임) | `flow-6-alerts#inbox-read-busy` `flow-6-alerts#inbox-not-active` `flow-6-alerts#inbox-all-read` `flow-6-alerts#inbox-center-read` `flow-6-alerts#inbox-center-all-read` |
| 000000 | 입력칸 안내문(placeholder, 빈 칸에서 보임) | `flow-2-signup#otp` `flow-2-signup#otp-wrong` `flow-2-signup#otp-expired` `flow-2-signup#otp-verifying` `flow-2-signup#reauth` `flow-3-reset#otp` `flow-3-reset#otp-expired` `flow-3-reset#otp-verifying` |
| 010-0000-0000 | 입력칸 안내문(placeholder, 빈 칸에서 보임) | `flow-1-start#login` `flow-1-start#login-filled` `flow-1-start#login-busy` `flow-1-start#login-fail` `flow-1-start#login-offline` `flow-1-start#login-429` `flow-1-start#session-gone` `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-2-signup#info-checking` `flow-2-signup#info-registered` `flow-3-reset#phone` `flow-3-reset#phone-checking` `flow-3-reset#not-member` `flow-3-reset#phone-error` |
| 센터 이름으로 찾기 | 입력칸 안내문(placeholder, 빈 칸에서 보임) | `flow-4-center#search-loading` `flow-4-center#search` `flow-4-center#search-query` `flow-4-center#search-empty` `flow-4-center#search-all-empty` `flow-4-center#search-error` `flow-4-center#detail-gone` `flow-4-center#done` `flow-4-center#done-refresh-fail` |
| YYYY-MM-DD | 입력칸 안내문(placeholder, 빈 칸에서 보임) | `flow-2-signup#info` `flow-2-signup#info-filled` `flow-2-signup#info-errors` `flow-2-signup#info-checking` `flow-2-signup#info-registered` |

합계 14개.
