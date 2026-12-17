# P0 흐름 시안 상태 목록

[검토 기록](README.md)

각 흐름 HTML의 상태 정의에서 생성한 목록이다. 상태 id는 주소의 `?s=` 값이다. "호출과 응답"은 [startup-api-matrix.md](../startup-api-matrix.md) 행과 응답 예이고, "사례"는 [07 검증표](../../backend/07-api-specification.md#test)의 계약 시험 번호다. 원문 줄 번호는 모두 현재 원문(원격 `main` `c5872ff`. 이 브랜치의 원문 문서도 같다)의 줄이다. 시안을 처음 그린 기준 커밋 `fdfbf73`과 견주면 screen-flows.md·startup-api-matrix.md·07-api-specification.md는 그 뒤 줄을 제자리에서만 고쳐 줄 번호가 같고("2026-12-17 결정"이 붙은 근거처럼 고친 줄의 글은 현재 원문의 글이다), 01-tech-stack.md·terms-site-hosting.md는 그 뒤 참조한 줄보다 앞에 줄이 더해져 `fdfbf73`의 줄 번호와 다르다.

## 흐름 1 · 시작·버전·로그인·세션

[flow-1-start.html](flow-1-start.html) · 상태 17개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `boot` | 시작·버전 | 시작 · X1 조회 중 | 시작 APP-01 (startup-api-matrix.md:17) X1(ios) 조회 중 |  | screen-flows.md:59-63 시작 흐름 · screen-flows.md:92 X1 플랫폼 행 · startup-api-matrix.md:17 |
| `update-block` | 시작·버전 | 업데이트 차단(빌드 9 < 최소 10) | X1(ios) → 최소 10, 최신 12 · 빌드 9 차단·스토어 (startup-api-matrix.md:17) |  | screen-flows.md:59-60 업데이트만 허용 · screen-flows.md:92 최소 미만이면 스토어 이동과 재조회만, 뒤로 우회 불가 · 02 APP-01 |
| `update-suggest` | 시작·버전 | 업데이트 안내(빌드 10~11) 후 계속 | X1 → 최소 10, 최신 12 · 10~11 업데이트 안내 후 A5 (startup-api-matrix.md:17) |  | screen-flows.md:92 최소 이상 최신 미만은 업데이트 안내 후 계속 |
| `version-error` | 시작·버전 | 버전 오류(행 없음 또는 단절) | 버전 오류 APP-01~03 (startup-api-matrix.md:18) X1(android) → 행 없음 또는 단절 · 일시 오류·재시도 X1 | T30 | screen-flows.md:61-62 누락 또는 장애 → 일시 오류 · 다시 시도 · screen-flows.md:92 행이 없으면 버전을 추측하지 않는다 · 02 APP-02 안내 문구와 다시 시도 버튼 |
| `restore` | 로그인 | 세션 복원 · A5 → 02 확인 중 | A5() → login 확인 (startup-api-matrix.md:19-20), 기존 인증이면 02 | T28 | screen-flows.md:63-65 A5 미결 복구 우선 · 02 AUTH-10 다시 열어도 로그인 유지 |
| `login` | 로그인 | 로그인 입구(A5 login=null) | 로그인 입구 AUTH-01~02·10 (startup-api-matrix.md:19) A5() → login=null · 번호·암호 입력, A3 또는 가입 W·찾기 01 | T01, T28 | screen-flows.md:93 로고·국내 휴대폰 숫자·010 구분 표시·비밀번호 보기·로그인·비밀번호 찾기·"계정이 없으신가요?"와 회원가입 · 02 AUTH-01·02 |
| `login-filled` | 로그인 | 로그인 · 입력 완료 | A3(시험 번호, 암호) 전 (startup-api-matrix.md:20) | T28 | screen-flows.md:93 · startup-api-matrix.md:20 |
| `login-busy` | 로그인 | 로그인 · 처리 중(A3 → 02) | A3 → Login, 02() → true면 09 (startup-api-matrix.md:20) | T28 | design-system.md 7절 버튼 처리 중 · startup-api-matrix.md:20 |
| `login-fail` | 로그인 | 로그인 실패 확정(통합 오류) | A3 실패 확정은 통합 오류 후 재입력 · 번호·암호별 실패 노출 금지 (startup-api-matrix.md:20) | T28 | screen-flows.md:93 A3 실패 시 두 값 중 어느 것이 틀렸는지 구별하지 않는다 |
| `login-offline` | 로그인 | 연결 끊김(오프라인) | 모든 행 공통: 오프라인에서는 보내지 않음 (startup-api-matrix.md:9) | T30 | screen-flows.md:171 오프라인 안내와 다시 시도, 연결 회복 때 자동 제출하지 않음 · 02 APP-02 |
| `login-429` | 로그인 | 요청 제한(429) · 허용 시점까지 대기 | 모든 행 공통: 429는 허용 시점까지 기다린다 (startup-api-matrix.md:9) | T30 | screen-flows.md:171 429는 허용 시점까지 대기 |
| `incomplete` | 세션 복구 | 미완료(02 false) · 이번 세션 종료 확인 중 | 미완료 AUTH-03·08·10 (startup-api-matrix.md:21) 02() → false · 가입 미완료 안내, 임시 종료 후 가입 W | T01, T28 | screen-flows.md:100 일반 A3 또는 복원 A5의 false → 미완료 안내 → 이번 S 종료 확인 → 가입 1 · 01-tech-stack.md:414·416 "가입을 마치지 않았어요", E1 → E3 → E4 |
| `incomplete-ready` | 세션 복구 | 미완료 · 종료 확인 후 가입 처음 | E4 absent=true 확인 뒤 가입 W (startup-api-matrix.md:21) | T01 | screen-flows.md:81-82 이번 세션 종료 확인 후 가입 처음 · startup-api-matrix.md:21 |
| `session-invalid` | 세션 복구 | 세션 차단(SESSION_INVALID) · 확인 중 | 세션 차단 AUTH-10·APP-02 (startup-api-matrix.md:22) 02 등 → SESSION_INVALID · 업무·표시 차단, A5 전용 확인 | T28 | screen-flows.md:173 일반 세션 무효 · startup-api-matrix.md:25 일반 소멸 확인 |
| `session-gone` | 세션 복구 | 소멸 확정 → 해당 기기 정리 후 로그인 | A5 전용 확인 후 소멸 확정만 해당 기기 정리·로그인 (startup-api-matrix.md:22) | T28 | screen-flows.md:173 원격 소멸이 확정되고 미결이 없을 때만 정리하고 로그인으로 |
| `session-hold` | 세션 복구 | 판정 불가 · 접근 보류 | 불명은 자료 유지·복구 대기 (startup-api-matrix.md:22) | T28 | screen-flows.md:89 판정 불가 → 접근 보류 · 확인 재개 · screen-flows.md:173 차단과 소멸을 구분할 수 없으면 보류 |
| `ending-resume` | 세션 복구 | 교체·종료 미결 · 종료 재개(E4 absent=false) | 교체·종료 AUTH-10·SET-15 (startup-api-matrix.md:23) A5와 서버 귀속 비교 또는 E4 → absent=false · 남은 대상 S만 종료 재개 | T28 | screen-flows.md:169 앱 복귀는 미결 복구가 우선 · startup-api-matrix.md:23 |

## 흐름 2 · 가입과 중단 복구

[flow-2-signup.html](flow-2-signup.html) · 상태 27개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `terms-loading` | 가입 1 약관 보기 | W 현행본 조회 중 | 가입 약관 AUTH-05 (startup-api-matrix.md:33) W(service), W(privacy) 조회 중 | T01 | screen-flows.md:94 가입 1에서 W의 현행 이용약관·개인정보 수집 동의 · terms-site-hosting.md 결정 상태(current.json → 버전 HTML) |
| `terms` | 가입 1 약관 보기 | 약관 · 동의 전 | W(service), W(privacy) → T1,T2 · 각 원문 표시·필수 동의 후 입력 (startup-api-matrix.md:33) | T01 | screen-flows.md:94 각각 열고 필수 전체 선택도 제공 · 02 AUTH-05 · startup-api-matrix.md:33 하나라도 누락·불일치 시 진행 금지 |
| `terms-all` | 가입 1 약관 보기 | 약관 · 필수 모두 동의 | T1,T2 동의 보관(03 전송 때 [T1,T2]) (startup-api-matrix.md:33·37) | T01 | screen-flows.md:94 · terms-site-hosting.md R15 앱이 표시한 원문의 term_id를 03으로 |
| `terms-doc` | 가입 1 약관 보기 | 원문 보기(W 버전 HTML) | W 원문(document_url) 표시, kind·version·effective_at·term_id 대조 (startup-api-matrix.md:48) | T01 | screen-flows.md:94 원문은 앱 안에서 W의 약관 웹페이지(버전 HTML)를 열어 보인다(2026-12-17 결정) · screen-flows.md:94 원문에서 돌아오면 선택 유지 · terms-site-hosting.md 257줄 원문 표시 방식 |
| `terms-error` | 가입 1 약관 보기 | W 오류·검증 실패 → 원문 재조회 | W 시각·버전 오류 또는 전송 실패면 동의를 막고 W부터 다시 읽는다 (startup-api-matrix.md:48) | T01, T30 | startup-api-matrix.md:48 · terms-site-hosting.md R6 누락·불일치·전송 실패면 동의를 막고 현행본부터 |
| `terms-mismatch` | 가입 1 약관 보기 | 버전 변경 · 해당 동의 무효화 | W 두 응답 버전 불일치 시 동의 중단 (07 T01), 버전 변경·원문 검증 실패 시 해당 동의 무효화 | T01 | screen-flows.md:94 버전 변경·원문 검증 실패 시 해당 동의를 무효화 · 07-api-specification.md:478 T01 |
| `info` | 가입 2 회원 정보 | 회원 정보 · 빈 입력 | 가입 입력 AUTH-03~06 (startup-api-matrix.md:34) 발송 전 | T01 | screen-flows.md:94 번호, 비밀번호와 확인, 실명, 생년월일 달력, 성별 선택(여성·남성, 2026-12-17 결정) · 02 AUTH-04 · 01-tech-stack.md:485-489 8자·대소문자·숫자·특수문자 |
| `info-filled` | 가입 2 회원 정보 | 회원 정보 · 입력 완료 | 시험 번호·암호 확인·이름·생일·성별 (startup-api-matrix.md:34) | T01 | screen-flows.md:94 항목별 검사 · startup-api-matrix.md:48 국내 010 뒤 8자리를 8210 뒤 8자리로 |
| `info-errors` | 가입 2 회원 정보 | 회원 정보 · 항목 오류(만 14세 미만·미입력·비밀번호 조건) | 만 14세 미만·필수값 오류 제출 금지 (startup-api-matrix.md:34) | T01 | screen-flows.md:94 한국 날짜로 만 14세 미만과 미입력은 발송 전 차단, 항목별 표시 · startup-api-matrix.md:48 나이는 서버 한국 날짜로 14세 당일부터 |
| `info-checking` | 가입 2 회원 정보 | 가입 여부 확인 중(01) | 01(phone) → false 또는 true (startup-api-matrix.md:34) | T01 | 01-tech-stack.md:357 가입 여부 확인 DB 함수 → signInWithOtp |
| `info-registered` | 가입 2 회원 정보 | 이미 가입된 번호(01 true) → 로그인 | true는 기가입 안내·로그인, 기가입 발송 금지 (startup-api-matrix.md:34) | T01 | screen-flows.md:94 01 true면 문자 없이 "이미 가입된 번호예요"와 로그인으로 · 02 AUTH-06 |
| `otp` | 가입 3 문자 확인 | 인증번호 입력 · 다시 받기 대기 | 문자 AUTH-03·07·09 (startup-api-matrix.md:35) A1(가입 true) → OK · 다시 받기까지 남은 초·재발송 | T01 | screen-flows.md:95 6자리 코드와 재전송까지 남은 초(“다시 받기까지 n초”), 유효 3분·재전송 60초 분리, 유효 시간 카운트다운 없음(2026-12-17 결정) · 01-tech-stack.md 9장 인증번호 유효 시간 180초·재요청 간격 60초 · 02 AUTH-07 |
| `otp-wrong` | 가입 3 문자 확인 | 오입력 → 다시 입력 | A2(sms, 6자리) 오류 · 오입력 안내 (startup-api-matrix.md:35) | T01 | screen-flows.md:95 오입력은 다시 입력 · 01-tech-stack.md:488 서버는 틀림·만료를 같은 오류로, 앱 남은 시간으로 구분 |
| `otp-expired` | 가입 3 문자 확인 | 만료(앱이 잰 180초 지남) → 오류 안내·다시 받기 | A2 오류 + 앱 타이머 180초 만료 · 만료 안내 (startup-api-matrix.md:35) | T01 | screen-flows.md:95 만료는 오류 안내 후 다시 받기, 서버가 구별하지 못하면 앱이 잰 180초로 구별(2026-12-17 결정) · 01-tech-stack.md:534 "인증 시간이 지났어요" |
| `otp-verifying` | 가입 3 문자 확인 | A2 확인 중 | A2(sms, 6자리) → Login, 성공 시 02 (startup-api-matrix.md:35) | T01 | screen-flows.md:96 A2 전 목적을 보호하고 성공 시 U·S에 묶는다 |
| `finishing` | 가입 완료 | 가입 마무리 중(02 false → A4 → 03) | 가입 확인 (startup-api-matrix.md:36) 02() → false, A4(입력 암호) → OK · 가입 완료 (startup-api-matrix.md:37) 03(프로필,[T1,T2],R1) | T01 | screen-flows.md:101 A4 후 03 성공 시 로그인 유지 → 09 · 01-tech-stack.md:386-388 5-나 A4, 6 03 · auth-constraint-design.md 결정 4 가입 완료는 otp 10분 |
| `done` | 가입 완료 | 가입 완료 → 09 센터 확인 | 03 → N · 로그인 유지·09 (startup-api-matrix.md:37) | T01 | screen-flows.md:76-77 A4 → 03 완료 → 09 센터 확인 · startup-api-matrix.md:37 |
| `terms-changed` | 가입 완료 | 03 TERMS_CHANGED → W 재동의 | TERMS_CHANGED는 W 재동의, 동의 재사용 금지 (startup-api-matrix.md:37) | T01 | screen-flows.md:106 03의 약관 변경은 W부터 다시 동의 · terms-site-hosting.md 177줄 재조회 횟수·간격 제한(값 미정) |
| `reauth` | 가입 완료 | 03 REAUTH_REQUIRED → 문자 인증부터 재확인 | REAUTH_REQUIRED는 재인증 (startup-api-matrix.md:37) | T01 | screen-flows.md:106 인증 근거가 부족하면 문자 인증부터 재확인 · auth-constraint-design.md 결정 4·01-tech-stack.md:465 otp 로그인 뒤 10분 |
| `state-changed` | 중단 복구 | 번호 선점(03 STATE_CHANGED) → 02 재확인 | 번호 선점 AUTH-03·06 (startup-api-matrix.md:38) 03 → STATE_CHANGED · 같은 S로 02 재확인 | T01 | screen-flows.md:106 번호 선점은 기존 정보를 덮지 않고 같은 S의 02로 재확인 |
| `already-member` | 중단 복구 | 기가입(02 true, 03 미시도) · 이번 세션 종료 확인 중 | 기가입 AUTH-06·10 (startup-api-matrix.md:39) A2 직후 또는 복원 02 → true · 기가입 안내·회원 종료 후 로그인 | T01 | screen-flows.md:101-102 기가입 안내 → 이번 S 종료 확인 → 로그인, A4 금지 · screen-flows.md:79-80 |
| `already-member-ready` | 중단 복구 | 기가입 · 종료 확인 후 로그인 | E4 absent=true 뒤 로그인 (startup-api-matrix.md:39) | T01 | screen-flows.md:79-80 |
| `lost` | 중단 복구 | 가입 유실(03 전송 후 불명) → 02로 확인 | 가입 유실 AUTH-03·10 (startup-api-matrix.md:40) A5→02 → true · 완료 확인·09 | T01 | screen-flows.md:103 03 전송 후 응답 유실: true면 03 반복 없이 09 · startup-api-matrix.md:40 03 반복·X8 대체 금지 |
| `restart` | 중단 복구 | 가입 재개(02 false) · 임시 입력 폐기·종료 확인 중 | 가입 재개 AUTH-03~05·10 (startup-api-matrix.md:41) A5→02 → false · 임시 입력 폐기·임시 종료 후 W→입력→문자 | T01 | screen-flows.md:102 임시 입력 폐기 → 이번 S 종료 확인 → 가입 1부터 문자도 새로 · 01-tech-stack.md:414 "가입을 마치지 않았어요" |
| `restart-ready` | 중단 복구 | 가입 재개 · 약관부터 | E4 확인 후 약관 (startup-api-matrix.md:41) | T01 | screen-flows.md:81-82 이번 세션 종료 확인 후 가입 처음 |
| `admin-denied` | 중단 복구 | 역할 거절(02 ACCESS_DENIED) · 종료 후 로그인 | 역할 거절 AUTH-03·09 (startup-api-matrix.md:42) 02 → ACCESS_DENIED · 가입·찾기 차단, 임시 종료 후 로그인 | T01 | 01-tech-stack.md:387 관리자 전용 거절이면 같은 번호로 회원가입할 수 없다고 안내하고 중단 · screen-flows.md:106 관리자 전용 거절은 이번 임시 S만 종료 |
| `hold` | 중단 복구 | 판정 불명 · 보류 | S 발급 불명은 보류 (startup-api-matrix.md:35), 판정 불명은 보류 (38) | T01, T28 | screen-flows.md:89 접근 보류 · 확인 재개 · screen-flows.md:106 목적·단계·귀속 불명이나 장애는 복구 대기 |

## 흐름 3 · 비밀번호 찾기

[flow-3-reset.html](flow-3-reset.html) · 상태 14개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `phone` | 찾기 번호 | 번호 입력 | 찾기 번호 AUTH-09 (startup-api-matrix.md:43) 발송 전 | T01 | screen-flows.md:71 찾기 → 번호 확인 01 · 01-tech-stack.md:420-423 비밀번호 찾기 1·2 · 02 AUTH-09 |
| `phone-checking` | 찾기 번호 | 가입 여부 확인 중(01 → A1 false) | 01 → true면 A1(false) (startup-api-matrix.md:43) | T01 | startup-api-matrix.md:43 미가입 발송·장애를 미가입 처리 금지 |
| `not-member` | 찾기 번호 | 미가입(01 false) → 가입 1 | 01 false 또는 발송 중 미가입 확정 · 미가입 안내 후 가입 W (startup-api-matrix.md:43) | T01 | screen-flows.md:95 "가입된 계정이 없어요" 후 가입 1로 · 01-tech-stack.md:422 |
| `phone-error` | 찾기 번호 | 확인 장애 → 다시 시도 | 장애를 미가입 처리 금지 (startup-api-matrix.md:43) | T30 | startup-api-matrix.md:43 · 02 APP-02 |
| `otp` | 찾기 문자 | 인증번호 입력 | 문자 AUTH-03·07·09 (startup-api-matrix.md:35) A1(찾기 false) → OK · 다시 받기까지 남은 초·재발송 | T01 | screen-flows.md:95 가입 3과 찾기는 같은 코드·재전송 규칙, 유효 3분·재전송 60초 분리, 유효 시간 카운트다운 없음(2026-12-17 결정) · 01-tech-stack.md 9장 인증번호 유효 시간 180초·재요청 간격 60초 |
| `otp-expired` | 찾기 문자 | 만료(앱이 잰 180초 지남) → 오류 안내·다시 받기 | A2 오류 + 앱 타이머 180초 만료 (startup-api-matrix.md:35) | T01 | screen-flows.md:95 만료는 오류 안내 후 다시 받기(2026-12-17 결정) · 01-tech-stack.md:534 "인증 시간이 지났어요" |
| `otp-verifying` | 찾기 문자 | A2 → 02 확인 중 | A2(sms) → Login, 02 (startup-api-matrix.md:35·44·45) | T01 | screen-flows.md:104 찾기 A2 후 02 |
| `verify-incomplete` | 찾기 인증 | 찾기 인증 02 false · 종료 후 가입 | 찾기 인증 AUTH-09 (startup-api-matrix.md:44) 02 → false · 임시 종료 후 미가입 안내·가입 W | T01 | screen-flows.md:104 false → 이번 S 종료 확인 → 미가입 안내 → 가입 1 · 01-tech-stack.md:424 |
| `new-password` | 새 비밀번호 | 새 비밀번호 입력(A4 미시도·재입력) | 새 암호 AUTH-09·10 (startup-api-matrix.md:45) 02 → true, A4 전 | T01 | screen-flows.md:83 찾기 true 미시도 또는 재입력 → 새 암호 A4 · screen-flows.md:95 새 비밀번호 화면은 가입 2와 같은 비밀번호 조건을 항목별로, 새 비밀번호와 확인 칸 하나(2026-12-17 결정) · 01-tech-stack.md:425 |
| `pw-busy` | 새 비밀번호 | A4 처리 중(전송 전 결과 불명 기록) | A4 → same_password 또는 OK (startup-api-matrix.md:45), 찾기 A4는 전송 전에 결과 불명으로 기록 (48) | T01 | startup-api-matrix.md:48 |
| `same-password` | 새 비밀번호 | 같은 비밀번호(same_password) 거절 | 거절은 다른 암호 입력, 같은 암호 성공 처리 금지 (startup-api-matrix.md:45) | T01 | 01-tech-stack.md:417 "예전과 다른 비밀번호를 입력해 주세요" · screen-flows.md:106 같은 암호는 찾기에서 재입력 |
| `reset-done` | 새 비밀번호 | 성공 기록 → 이 폰 로그인 유지·09 | 성공 기록 후 이 폰 유지·09 (startup-api-matrix.md:45) | T01, T28 | screen-flows.md:84 성공 기록 → 09 · 07-api-specification.md:478 T01 성공 확인은 로그인 유지 |
| `lost` | 찾기 유실 | A4 결과 불명 · 이번 세션 종료 확인 중 | 찾기 유실 AUTH-09·10 (startup-api-matrix.md:46) A5→02 → true · 회원 종료·E4 확인 후 찾기 01부터 문자 재인증 | T01 | screen-flows.md:87-88 찾기 true 결과 불명 → 이번 세션 종료 확인 후 찾기 · screen-flows.md:106 02 true여도 A4 반복·09·32를 막는다 |
| `lost-ready` | 찾기 유실 | 종료 확인 후 찾기 처음 | E4 확인 후 찾기 01 (startup-api-matrix.md:46) | T01 | screen-flows.md:106 이번 회원 S 종료를 끝내고 01부터 다시 찾는다 |

## 흐름 4 · 센터 없음·검색·동의·신청

[flow-4-center.html](flow-4-center.html) · 상태 34개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `loading` | 센터 없음 | 09 첫 조회 중 | 센터 없음 CTR-01·HOME-03 (startup-api-matrix.md:56) 09() 조회 중 | T28 | screen-flows.md:116-120 09 등록 센터와 신청 확인 · screen-flows.md:168 첫 조회는 진행 표시 |
| `error` | 센터 없음 | 09 오류 → 판정 보류·다시 시도 | 조회 오류 APP-02~03 (startup-api-matrix.md:57) 09 → 시간 초과 · 로딩 후 오류·재시도 | T30 | screen-flows.md:116-117 오류 → 판정 보류 · 09 다시 시도 · screen-flows.md:151 09 실패는 재시도만, 빈 성공으로 바꾸지 않는다 |
| `none` | 센터 없음 | 등록 0곳 · 신청 없음 | 09() → active=[],requests=[],globalUnread=false · 탭 없이 설정·알림 28(null)·검색 05 (startup-api-matrix.md:56) | T28 | screen-flows.md:151 설정과 종은 유지하고 하단 탭은 숨김, 그림과 "등록된 센터가 없어요. 다니는 센터를 찾아 등록해 보세요", 검색 버튼 · 02 CTR-01 |
| `offline` | 센터 없음 | 연결 끊김(오프라인) | 모든 행 공통: 오프라인 변경 미전송 (startup-api-matrix.md:9) | T30 | screen-flows.md:171 오프라인 안내와 다시 시도 |
| `search-loading` | 센터 검색 | 05 조회 중 | 검색 CTR-02~04·09 (startup-api-matrix.md:58) 05(null) 조회 중 | T02 | screen-flows.md:152 처음에는 05 전체 이름순 |
| `search` | 센터 검색 | 전체 이름순(05 null) | 05(null) → 전체 · 이름·C순, 선택 시 상세 (startup-api-matrix.md:58·91) | T02 | screen-flows.md:152 · 02 CTR-02 · 07-api-specification.md:479 T02 동명 센터 페이지 경계 C순 누락·중복 없음 |
| `search-query` | 센터 검색 | 부분 일치(05 "가상") | 05(가상) → 부분 일치 (startup-api-matrix.md:58) | T02 | screen-flows.md:152 입력하면 이름 부분 일치, 같은 검색어도 최신 요청만 반영 · 02 CTR-03 |
| `search-empty` | 센터 검색 | 빈 검색 결과 → 검색어 지우기 | 05(검색어) → [] · 빈 성공은 검색어 변경 (startup-api-matrix.md:58) | T02 | screen-flows.md:152 빈 검색 결과는 검색어 지우기 · startup-api-matrix.md:58 빈 결과를 장애로 표시 금지 |
| `search-all-empty` | 센터 검색 | 전체가 빔 → 나중에 갱신 | 05(null) → [] (startup-api-matrix.md:58) | T02 | screen-flows.md:152 전체가 비면 나중에 갱신 |
| `search-error` | 센터 검색 | 05 오류 → 다시 시도 | 조회 오류 (startup-api-matrix.md:57) 05 → 시간 초과 · 오류·재시도 | T30 | screen-flows.md:168 · 02 APP-02 |
| `detail` | 센터 상세 | 상세 · 신청 없음(status none) → 센터 등록 | 상세 CTR-04~06 (startup-api-matrix.md:59) 05 항목 → none · 이름·주소·전화 연결·운영 시간·소개, 등록 선택 시 W | T02 | screen-flows.md:153 05의 이름·주소·전화 앱 연결·운영 시간·소개, 나머지는 센터 등록 · 02 CTR-04·05 |
| `detail-pending` | 센터 상세 | 상세 · 승인 대기 중(pending) | 09.requests → J,pending · 상세 버튼 (startup-api-matrix.md:67) | T02, T24 | screen-flows.md:153 pending이면 "승인 대기 중" · 02 CTR-05 버튼이 "승인 대기 중"으로 바뀐다 |
| `detail-rejected` | 센터 상세 | 상세 · 거절됨 → 다시 신청 | 05 항목 → rejected (startup-api-matrix.md:59), 05→W→새 06 (68) | T25 | screen-flows.md:153 거절이면 다시 신청 · screen-flows.md:156 05 상세 재확인 후 W부터 재신청 |
| `detail-active` | 센터 상세 | 상세 · 등록 완료(중복 신청 금지) | 05 항목 → active (startup-api-matrix.md:59 active 중복 신청 금지) | T02 | screen-flows.md:153 등록 완료면 중복 신청 금지 |
| `detail-gone` | 센터 상세 | 대상 소멸 → 검색으로 | 대상 소멸 시 검색으로 (startup-api-matrix.md:59) | T02 | screen-flows.md:153 대상이 사라지면 검색으로 복귀 |
| `consent` | 정보 제공 동의 | 동의 시트 · 동의 전 | 제공 동의 CTR-05 (startup-api-matrix.md:60) W(center_share) → T3 · 동의 후 06 | T24 | screen-flows.md:154 센터명과 이름·휴대폰 번호·생년월일·성별 제공을 알리고 W 원문을 앱 안 웹페이지로, 매회 새로 동의해야 06 활성화 · screen-flows.md:154 동의 시트가 확인 단계라 06 전 별도 확인창 없음(2026-12-17 결정) · terms-site-hosting.md R14 센터 제공 동의 시트 |
| `consent-checked` | 정보 제공 동의 | 동의 시트 · 동의함 | T3 동의 → 06(C,T3,R2) (startup-api-matrix.md:60-61) | T24 | screen-flows.md:154 동의 시트가 확인 단계라 별도 확인창 없이 06(2026-12-17 결정) · startup-api-matrix.md:60 |
| `consent-error` | 정보 제공 동의 | W 오류 → 원문 재조회 | W 오류 · 원문 재조회 (screen-flows.md:154) | T30 | screen-flows.md:154 W 오류는 원문 재조회 · terms-site-hosting.md R6 |
| `submitting` | 신청 결과 | 06 전송 중(R2 보호·재탭 막음) | 신청 처리 CTR-05·APP-02 (startup-api-matrix.md:61) 06(C,T3,R2) 전송 | T19 | screen-flows.md:177 확정한 동작 하나에 R 하나, 재탭·자동 재시도 모두 막음 · design-system.md 7절 처리 중에는 시트 닫기·뒤로·끌어내리기를 막는다 |
| `processing` | 신청 결과 | 접수됨(ACCEPTED) · 처리 중(X7) | 06 → ACCEPTED(Q) · 처리 중·X7(Q) (startup-api-matrix.md:61) | T19 | screen-flows.md:178 접수 ACCEPTED는 "처리 중"으로 표시하고 Q로 X7 · screen-flows.md:128 접수 → X7 처리 중 |
| `checking` | 신청 결과 | 신청 결과 확인 중(PENDING·유실 → X8) · 결과 확인만 | 결과 확인 CTR-05·APP-05 (startup-api-matrix.md:62) X7 또는 X8 → PENDING · 결과 확인 중·같은 조회를 간격 늘려 반복 | T19 | screen-flows.md:155 06 미결에는 "신청 결과 확인 중"과 결과 확인만, 닫아도 잠금 유지 · screen-flows.md:178 수동 결과 확인도 진행 중 조회와 겹치지 않게 |
| `checking-busy` | 신청 결과 | 결과 확인 조회 진행 중(겹침 막음) | X8(request_join,R2,C,{termId:T3}) 진행 중 (startup-api-matrix.md:62·101) | T19 | screen-flows.md:178 |
| `unknown` | 신청 결과 | 결과 미기록(X8 UNKNOWN) · 보류 | 결과 미기록 CTR-05·APP-02 (startup-api-matrix.md:63) X8 → UNKNOWN · 원 주체·현재 권한 확인 및 복구 허용 시에만 같은 R2·입력으로 06 | T19 | screen-flows.md:179 UNKNOWN은 미실행 증거가 아니다, 허용될 때만 같은 R·원 입력으로 복구, 그 외 보류 · startup-api-matrix.md:102 |
| `access-denied` | 신청 결과 | 접근 거절(X8 ACCESS_DENIED) → 허용된 09로 | 접근 거절 CTR-05~06 (startup-api-matrix.md:64) X8 → ACCESS_DENIED · 확인 중단·허용된 09로 복귀 | T19, T28 | screen-flows.md:179 X8 접근 거절은 확인과 재전송을 중단하고 허용된 09로 · startup-api-matrix.md:103 |
| `terms-changed` | 신청 결과 | 신청 거절 TERMS_CHANGED → 현행본 재동의 | 신청 거절 CTR-05 (startup-api-matrix.md:65) TERMS_CHANGED · W 재동의 | T24 | screen-flows.md:154 TERMS_CHANGED면 선택 해제 후 현행본에 재동의 · startup-api-matrix.md:65 새 의사만 새 R |
| `state-changed` | 신청 결과 | 신청 거절 STATE_CHANGED → 09·05 갱신 | STATE_CHANGED · 09·05 갱신, REQUEST_CONFLICT는 원 요청 대조 (startup-api-matrix.md:65) | T02, T25 | screen-flows.md:155 중복 상태 거절은 09·05 갱신 · startup-api-matrix.md:65 관리자 거절 카드 추정·자동 제출 금지 |
| `done` | 신청 결과 | 신청 완료(DONE) → 05·09 갱신 후 검색 목록 | 신청 완료 CTR-05~06 (startup-api-matrix.md:66) X7 또는 X8 → DONE(result=J) · 05와 09 갱신 후 검색 목록 복귀 | T19 | screen-flows.md:133-137 신청 완료 · 05와 09 갱신 → 검색 목록 복귀 · screen-flows.md:155 · startup-api-matrix.md:104 · screen-flows.md:196 알림 권한 첫 안내는 센터 가입 신청 직후(2026-12-17 결정) |
| `done-refresh-fail` | 신청 결과 | 완료 뒤 05·09 갱신 실패 · 조회만 | 실패는 완료 유지·최신 정보 재조회만 (startup-api-matrix.md:66) | T19 | screen-flows.md:155 완료 뒤 05 또는 09 실패는 "신청 완료 · 상태 다시 확인"으로 조회만 · screen-flows.md:135-136 완료 유지 · 조회만 재시도 |
| `none-pending` | 신청 카드 | 센터 없음 + 승인 대기 카드 | 승인 대기 CTR-05~06·08 (startup-api-matrix.md:67) 09.requests → J,pending · 승인 대기 카드·검색 유지 | T02, T24 | screen-flows.md:139-140 신청 pending → 관리자 승인 대기 카드, 당김·복귀·알림으로 09 · screen-flows.md:151 카드가 있어도 검색 가능 · 02 CTR-08 |
| `pull-refresh` | 신청 카드 | 당겨서 갱신(09·28) · 기존 정보와 갱신 표시 | 당김·복귀 09·28 (startup-api-matrix.md:67), 첫 승인 09 → active=[C,…] (69) | T02, T28 | screen-flows.md:168 새로고침은 기존 정보와 갱신 표시를 함께 · screen-flows.md:158 당겨서 갱신·앱 복귀·승인 알림에서 09 확인 |
| `cancel-dialog` | 신청 카드 | 신청 취소 확인창(07) | 취소 확인 시 07(C,J,R3) (startup-api-matrix.md:67) | T02, T24 | screen-flows.md:156 대기는 확인창을 거쳐 신청 취소 07(2026-12-17 결정) · 02 CTR-08 취소하면 관리자의 신청 목록에서 사라진다 · design-system.md 7절 확인창·위험 버튼 |
| `cancel-busy` | 신청 카드 | 신청 취소 처리 중(07 → 일반 변경 복구) | 07·08은 독립 R로 접수, 일반 변경 복구, 확정 후 09 (startup-api-matrix.md:74) | T02, T24 | screen-flows.md:156 07·08은 일반 변경 복구를 거쳐 확정 후 09 갱신, 취소보다 승인이 앞서면 등록 상태 반영 · 07-api-specification.md:479 T02 |
| `none-rejected` | 신청 카드 | 센터 없음 + 거절됨 카드 · 거절 알림 읽지 않음 | 거절 카드 CTR-07·SET-12 (startup-api-matrix.md:68) 09.requests → J,rejected, global_unread=true (113) · 거절됨·28, 삭제 08(C,J,R4) 또는 05→W→새 06 | T25 | screen-flows.md:142-144 거절됨 카드 → 재신청 또는 08 삭제 · screen-flows.md:156 거절은 확인창 없이 바로 지우기 08(2026-12-17 결정), 새 신청 성공 전 기존 거절을 임의 제거하지 않는다 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면, 센터가 없어도 표시(2026-12-17 결정) · startup-api-matrix.md:113 global_unread true · copy.md 4절 거절 알림 가상 정보(K13) |
| `none-rejected-read` | 신청 카드 | 센터 없음 + 거절됨 카드 · 거절 알림 읽은 뒤 | 거절 카드 CTR-07·SET-12 (startup-api-matrix.md:68) 09.requests → J,rejected · 29 또는 30 뒤 global_unread=false | T25 | screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) · screen-flows.md:198 29·30 뒤 28·09 갱신 · 02 3.4 등록 거절 알림은 이동하지 않아요 |

센터 없음 상태의 종 이동은 종 점(global_unread, 센터가 없어 has_unread 없음)과 맞춘다(결정 #3). 점이 없는 `loading`·`error`·`none`은 흐름 6 `inbox-empty`(닫으면 `none`), 승인 대기 카드인 `none-pending`·`pull-refresh`·`cancel-dialog`·`cancel-busy`는 `inbox-empty-pending`(닫으면 `none-pending`), `offline`은 28을 불러오지 못한 `inbox-error`(닫으면 `offline`)로 간다. 점이 있는 `none-rejected`의 미읽음은 거절 알림이라 종은 거절 알림이 읽지 않음인 흐름 6 `inbox-rejected`(닫으면 `none-rejected`)로 가고, 그 알림을 읽은 뒤의 거절 카드 `none-rejected-read`(점 없음)는 `inbox-rejected-read`(닫으면 `none-rejected-read`)로 간다. 거절 알림 가상 정보와 문구는 [copy.md 4절](../copy.md#4-거절-알림-가상-정보흐름-시안용)이다(2026-12-17 문구 확정 1차).

## 흐름 5 · 첫 승인 홈·센터 전환

[flow-5-home.html](flow-5-home.html) · 상태 12개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `first-home-loading` | 첫 승인 | 첫 승인(09 active) · 17 조회 중 | 첫 승인 CTR-06~07·HOME-01~08·PASS-01 (startup-api-matrix.md:69) 09 → active=[C,…], 기존 선택 없음 · 표시순 첫 C 선택·고정 상단과 네 탭, 수강권 17(C)·알림 28(C) | T04, T28 | screen-flows.md:158 기존 선택 없이 표시순 첫 active의 홈과 17·28 · screen-flows.md:186 상단 왼쪽 센터 선택, 오른쪽 종과 맨 끝 톱니바퀴, 하단 네 탭, 첫 탭은 수강권 · 02 HOME-01~04·07·08 |
| `first-home` | 첫 승인 | 첫 센터 홈 · 수강권 빈 화면 | 17 → passes=[], manageable_holds=[] (startup-api-matrix.md:116) · 빈 권 안내 | T04 | screen-flows.md:272 빈 성공은 "보유한 수강권이 없어요. 센터에 문의해 주세요" · 02 PASS-10 · startup-api-matrix.md:114 global_unread true(승인 알림) · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `pass-error` | 첫 승인 | 17 오류 → 실패한 영역만 다시 시도 | 조회 오류 (startup-api-matrix.md:57) · 로딩 후 오류·재시도 | T30 | screen-flows.md:168 성공한 빈 목록에서만 빈 안내 · 02 APP-02 |
| `menu-one` | 센터 선택 | 센터 선택 목록(한 곳) · 끝에 센터 추가 | 09 · 선택 범위와 공통 설정 (screen-flows.md:24 HOME-01~06) |  | screen-flows.md:186 센터가 하나여도 목록을 열고 끝에 센터 추가 · 02 HOME-01 |
| `home-two` | 센터 전환 | 다른 센터 추가 승인 · 기존 선택 유지 | 전환 HOME-05~09·APP-05 (startup-api-matrix.md:70) 09 → 추가 승인만으로는 기존 선택 유지 | T28 | screen-flows.md:158 다른 센터 이용 중 추가 승인은 선택 유지 · startup-api-matrix.md:70 추가 승인 자동 전환 금지 |
| `menu` | 센터 전환 | 센터 선택 목록(두 곳, 다른 센터 미읽음) | 09 active별 hasUnread, 종의 점은 선택 센터 hasUnread 또는 globalUnread (startup-api-matrix.md:76) |  | screen-flows.md:196 다른 센터는 선택 목록의 해당 행에 점과 읽지 않음 설명 · screen-flows.md:188 드롭다운 취소는 선택 유지 |
| `switching` | 센터 전환 | 전환 직후 · 이름 즉시 변경·이전 내용 비움·새 조회 | 전환 (startup-api-matrix.md:70) 17·28(한빛센터) 조회 중 · 탭·설정 유지 | T28 | screen-flows.md:188 목록을 닫고 이름을 즉시 바꾼다, 현재 탭과 계정 설정 유지, 이전 상세·시트·선택 권과 목록은 비우고 새 센터의 탭 루트와 알림 조회 · 02 HOME-05 |
| `switched` | 센터 전환 | 전환 완료 · 17 두 배열 빈 값 → 빈 권 안내 | 17 → 두 배열 빈 값 · 해당 센터 내용·28 갱신, 빈 권 안내 (startup-api-matrix.md:70) | T28 | startup-api-matrix.md:70 · screen-flows.md:272 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `access-lost` | 센터 전환 | 접근 상실 → 캐시 제거·09로 복구 | 접근 상실 시 캐시 제거·09로 복구 (startup-api-matrix.md:70) | T28 | screen-flows.md:172 즉시 해당 내용과 동작을 가리고 관련 조회 중단, 허용된 09로 선택 복구 · screen-flows.md:188 선택이 사라졌으면 남은 첫 센터 또는 센터 없음 |
| `read-home-loading` | 승인 알림 읽은 뒤 | 알림 내역에서 승인 알림 읽음(29) 뒤 09 active · 17 조회 중 | 전역 내역 (startup-api-matrix.md:71) 29(null,F,R5) → 28·09 → active=[C], has_unread=false, global_unread=false · 해당 홈·17(C)·28(C) | T18, T28 | screen-flows.md:202 등록 결과는 09로 승인 센터가 active인 경우만 해당 홈 · screen-flows.md:198 하나를 누르면 29로 읽고 이동 후 28·09 갱신 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) · startup-api-matrix.md:76 09.globalUnread와 active별 hasUnread를 분리해 받는다 |
| `read-home` | 승인 알림 읽은 뒤 | 첫 센터 홈 · 미읽음 없음(종 점 없음) | 17 → passes=[], manageable_holds=[] (startup-api-matrix.md:116) · 09 → has_unread=false, global_unread=false · 종 점 없음 (startup-api-matrix.md:76) | T04 | screen-flows.md:272 빈 성공은 "보유한 수강권이 없어요. 센터에 문의해 주세요" · 02 PASS-10 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `read-home-center-unread` | 승인 알림 읽은 뒤 | 선택 센터 일반 알림만 미읽음(종 점) | 09 → active=[C(has_unread=true)], global_unread=false · 종의 점은 선택 센터 hasUnread 또는 globalUnread (startup-api-matrix.md:76) |  | screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) · screen-flows.md:198 28은 선택 센터 일반 건과 모든 센터의 승인·거절·관리자 해제를 합친 최근 30일 목록 |

종 이동: 가상센터를 선택하고 승인 알림이 읽지 않음이면 흐름 6 `inbox-center`, 읽었으면 `inbox-center-read`로 간다. 선택 센터 일반 알림만 남은 `read-home-center-unread`와 한빛센터를 선택한 `switching`·`switched`·`access-lost`는 해당 내역의 가상 정보·문구가 없어 범위 밖이라 종을 눌러도 바뀌지 않는다(선택 센터를 바꾸지 않음).

## 흐름 6 · 신청 직후 알림 권한·등록 결과 알림 내역

[flow-6-alerts.html](flow-6-alerts.html) · 상태 19개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `perm-intro` | 센터 신청 직후 권한 안내 | 권한 첫 안내(이유 먼저) · 센터 가입 신청 완료 직후 | 첫 권한 NTF-06~07 (startup-api-matrix.md:72) 회원 S / 센터 가입 신청 직후 첫 안내 · 등록 | T18 | screen-flows.md:196 알림 권한은 앱 첫 실행이나 로그인 직후에 묻지 않고, 첫 안내는 센터 가입 신청 직후 “승인되면 알려 드릴까요?”로 이유를 먼저 설명하고 OS 권한을 요청(2026-12-17 결정) · 02 NTF-07 · screen-flows.md:29 알림 권한 첫 안내(센터 가입 신청 직후)·OS 요청 |
| `perm-os` | 센터 신청 직후 권한 안내 | OS 권한 요청(모의) → 신청 완료 검색 목록 | OS 권한 거절 또는 허용 · 거절해도 이용·이력 유지, 조건 충족 시에만 최초 32(reset=true,R6) (startup-api-matrix.md:72) | T18 | screen-flows.md:196 거부해도 계속 이용하며 설정에서 폰 설정으로 안내 · screen-flows.md:196 권한 허용·토큰 확보·회원 U와 최종 유효 S 확정 시에만 32 · startup-api-matrix.md:77 32 직렬화 |
| `inbox-loading` | 알림 내역(센터 없음) | 28(null) 조회 중 | 전역 내역 CTR-07·HOME-10·NTF-01~05 (startup-api-matrix.md:71) 28(null) 조회 중 | T18 | screen-flows.md:198 무센터는 센터 없이 전역 건만 조회 |
| `inbox-loading-pending` | 알림 내역(센터 없음) | 승인 대기 중 28(null) 조회 중 | 전역 내역 CTR-07·HOME-10·NTF-01~05 (startup-api-matrix.md:71) 09 → requests=[J,pending], global_unread=false (startup-api-matrix.md:112) · 28(null) 조회 중 | T18 | screen-flows.md:198 무센터는 센터 없이 전역 건만 조회 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox` | 알림 내역(센터 없음) | 등록 승인 알림(읽지 않음) | 28(null) → registration (startup-api-matrix.md:71·115) | T18 | screen-flows.md:198 최근 30일, 최신순 제목·본문·시각과 읽음 여부를 글자와 모양으로 · screen-flows.md:202 등록 결과는 09로 승인 센터가 active인 경우만 해당 홈 |
| `inbox-read-busy` | 알림 내역(센터 없음) | 읽음 29 처리 중 → 09로 active 확인 | 전역 읽음 29(null,F,R5) → 28·09 (startup-api-matrix.md:71) | T18 | screen-flows.md:198 하나를 누르면 일반 변경 복구를 따르는 29로 읽고 이동 후 28·09 갱신 · screen-flows.md:158 승인 알림만으로 권한을 주지 않는다 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox-not-active` | 알림 내역(센터 없음) | 승인했지만 이미 해제된 센터 · 전환 없이 내역 | 거절·해제·이미 해제된 승인은 전환 없이 내역 (startup-api-matrix.md:71) | T18 | screen-flows.md:202 거절·해제·이미 해제된 승인은 센터를 바꾸지 않고 28에서 확인 |
| `inbox-all-read` | 알림 내역(센터 없음) | 모두 읽음(30) 후 | 상단 모두 읽음 30은 현재 목록 범위에만 (screen-flows.md:198) | T18 | screen-flows.md:198 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox-empty` | 알림 내역(센터 없음) | 빈 성공 → 갱신 | 28 → [] (screen-flows.md:198) | T18 | screen-flows.md:198 빈 성공은 "최근 알림이 없어요"와 갱신 |
| `inbox-empty-pending` | 알림 내역(센터 없음) | 승인 대기 중 빈 성공 → 갱신 | 09 → requests=[J,pending], global_unread=false (startup-api-matrix.md:112) · 28 → [] (screen-flows.md:198) | T18 | screen-flows.md:198 빈 성공은 "최근 알림이 없어요"와 갱신 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox-error` | 알림 내역(센터 없음) | 오류 → 재조회 | 28 실패 → 재조회 (screen-flows.md:198) | T30 | screen-flows.md:198 실패는 재조회 · 02 APP-02 |
| `inbox-error-none` | 알림 내역(센터 없음) | 신청 없음 중 오류 → 재조회 | 28 실패 → 재조회 (screen-flows.md:198) | T30 | screen-flows.md:198 실패는 재조회 · 02 APP-02 |
| `inbox-rejected` | 알림 내역(센터 없음 · 거절) | 등록 거절 알림(읽지 않음) | 28(null) → registration(rejected) (startup-api-matrix.md:71) · 09 → requests=[J,rejected], global_unread=true (113) · 가상 알림은 copy.md 4절 | T18, T25 | screen-flows.md:198 28은 모든 센터의 승인·거절·관리자 해제를 합친 최근 30일 목록, 제목·본문·시각과 읽음 여부 · screen-flows.md:202 거절은 센터를 바꾸지 않고 28에서 확인 · 02 3.4 등록 거절 알림은 어느 센터를 선택해도 보이고 이동하지 않아요 · copy.md 3절 K13 |
| `inbox-rejected-read-busy` | 알림 내역(센터 없음 · 거절) | 거절 알림 읽음 29 처리 중 | 전역 읽음 29(null,F,R5) → 28·09 (startup-api-matrix.md:71) | T18 | screen-flows.md:198 하나를 누르면 일반 변경 복구를 따르는 29로 읽고 28·09 갱신 · 02 3.4 등록 거절 알림은 이동하지 않아요 |
| `inbox-rejected-read` | 알림 내역(센터 없음 · 거절) | 거절 알림 읽은 뒤 · 내역 유지 | 28(null) → registration(rejected, read_at 있음) · 09 → requests=[J,rejected], global_unread=false | T18, T25 | screen-flows.md:202 거절은 센터를 바꾸지 않고 28에서 확인 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox-rejected-all-read` | 알림 내역(센터 없음 · 거절) | 모두 읽음(30) 후 | 상단 모두 읽음 30은 현재 목록 범위에만 (screen-flows.md:198) · 30 → 28·09 → global_unread=false | T18 | screen-flows.md:198 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox-center` | 알림 내역(센터 있음) | 28(C) · 선택 센터 일반 + 전역 등록 결과 | 28(C) → registration (startup-api-matrix.md:71·76 활성 C 지정은 해당 일반 내역도 포함) | T18 | screen-flows.md:198 28은 선택 센터 일반 건과 모든 센터의 승인·거절·관리자 해제를 합친 최근 30일 목록 · 02 HOME-06 |
| `inbox-center-read` | 알림 내역(센터 있음) | 28(C) · 승인 알림 읽은 뒤 | 28(C) → registration(read_at 있음) · 09 → has_unread=false, global_unread=false (startup-api-matrix.md:71·76) | T18 | screen-flows.md:198 최근 30일, 최신순 제목·본문·시각과 읽음 여부를 글자와 모양으로 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |
| `inbox-center-all-read` | 알림 내역(센터 있음) | 28(C) · 모두 읽음(30) 후 | 상단 모두 읽음 30은 현재 목록 범위에만 (screen-flows.md:198) · 30 → 28·09 → has_unread=false, global_unread=false | T18 | screen-flows.md:198 · screen-flows.md:196 종의 점은 선택 센터 미읽음과 전역 미읽음 중 하나라도 있으면 표시(2026-12-17 결정) |

흐름 6 닫기 대상은 그 내역의 미읽음 맥락(센터 있음·없음, global_unread, 승인 대기 카드, 거절 카드)과 맞춘다(결정 #3). 센터 없음 내역은 연 곳별로 조회 중·오류를 나눴다: 신청 없음 맥락 `inbox-empty`·`inbox-loading`·`inbox-error-none`·`inbox-not-active` → 흐름 4 `none`, 승인 대기 맥락 `inbox-empty-pending`·`inbox-loading-pending` → `none-pending`, 연결 실패 `inbox-error` → `offline`(승인 대기 카드, 점 없음), 거절 맥락 `inbox-rejected` → `none-rejected`(점 있음), `inbox-rejected-read`·`inbox-rejected-all-read` → `none-rejected-read`(점 없음). 등록 거절 알림은 누르면 29로 읽기만 하고 이동하지 않는다(02 3.4). 센터 없음 내역에 등록 승인이 보이면 승인이 반영된 것이라 닫으면 부모 화면이 09를 다시 받아 첫 승인 홈으로 간다: 읽지 않음 `inbox` → 흐름 5 `first-home-loading`(점 있음), 모두 읽음 뒤 `inbox-all-read` → `read-home-loading`(점 없음). 센터 있음 `inbox-center` → `first-home`(점 있음), `inbox-center-read`·`inbox-center-all-read` → `read-home`(점 없음).

합계 123개 상태.
