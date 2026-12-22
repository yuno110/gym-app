# P0 흐름 시안 상태 목록

[검토 기록](README.md)

각 흐름 HTML의 상태 정의에서 생성한 목록이다. 상태 id는 주소의 `?s=` 값이다. "호출과 응답"은 [startup-api-matrix.md](../startup-api-matrix.md) 행과 응답 예이고, "사례"는 [07 검증표](../../backend/07-api-specification.md#test)의 계약 시험 번호다. 원문 줄 번호는 모두 현재 원문(원격 `main` `c5872ff`. 이 브랜치의 원문 문서도 같다)의 줄이다. 시안을 처음 그린 기준 커밋 `fdfbf73`과 견주면 screen-flows.md·startup-api-matrix.md·07-api-specification.md는 그 뒤 줄을 제자리에서만 고쳐 줄 번호가 같고("2026-12-17 결정"이 붙은 근거처럼 고친 줄의 글은 현재 원문의 글이다), 01-tech-stack.md·terms-site-hosting.md는 그 뒤 참조한 줄보다 앞에 줄이 더해져 `fdfbf73`의 줄 번호와 다르다. 흐름 7~12(범위 밖이던 P0 11행, 2026-12-17)의 "호출과 응답"은 07 기준 요청·응답이며 괄호 안은 [07 대조표](p0-rest-api-check.md)의 행 번호다. 그 원문 줄 번호는 기준 커밋 `d1953fd`의 줄이다(이 브랜치에서 줄 수가 바뀐 원문은 design-system.md뿐이고 흐름 7~12는 그 문서를 절 이름으로만 가리킨다).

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
| `incomplete` | 세션 복구 | 미완료(02 false) · 이번 세션 종료 확인 중 | 미완료 AUTH-03·08·10 (startup-api-matrix.md:21) 02() → false · 가입 미완료 안내, 임시 종료 후 가입 W | T01, T28 | screen-flows.md:100 일반 A3 또는 복원 A5의 false → 미완료 안내 → 이번 S 종료 확인 → 가입 1 · 01-tech-stack.md:401·403 "가입을 마치지 않았어요", E1 → E3 → E4 |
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
| `info` | 가입 2 회원 정보 | 회원 정보 · 빈 입력 | 가입 입력 AUTH-03~06 (startup-api-matrix.md:34) 발송 전 | T01 | screen-flows.md:94 번호, 비밀번호와 확인, 실명, 생년월일 달력, 성별 선택(여성·남성, 2026-12-17 결정) · 02 AUTH-04 · 01-tech-stack.md:473·474·482 8자·대소문자·숫자·특수문자 |
| `info-filled` | 가입 2 회원 정보 | 회원 정보 · 입력 완료 | 시험 번호·암호 확인·이름·생일·성별 (startup-api-matrix.md:34) | T01 | screen-flows.md:94 항목별 검사 · startup-api-matrix.md:48 국내 010 뒤 8자리를 8210 뒤 8자리로 |
| `info-errors` | 가입 2 회원 정보 | 회원 정보 · 항목 오류(만 14세 미만·미입력·비밀번호 조건) | 만 14세 미만·필수값 오류 제출 금지 (startup-api-matrix.md:34) | T01 | screen-flows.md:94 한국 날짜로 만 14세 미만과 미입력은 발송 전 차단, 항목별 표시 · startup-api-matrix.md:48 나이는 서버 한국 날짜로 14세 당일부터 |
| `info-checking` | 가입 2 회원 정보 | 가입 여부 확인 중(01) | 01(phone) → false 또는 true (startup-api-matrix.md:34) | T01 | 01-tech-stack.md:347 가입 여부 확인(01) → 인증번호 발송 |
| `info-registered` | 가입 2 회원 정보 | 이미 가입된 번호(01 true) → 로그인 | true는 기가입 안내·로그인, 기가입 발송 금지 (startup-api-matrix.md:34) | T01 | screen-flows.md:94 01 true면 문자 없이 "이미 가입된 번호예요"와 로그인으로 · 02 AUTH-06 |
| `otp` | 가입 3 문자 확인 | 인증번호 입력 · 다시 받기 대기 | 문자 AUTH-03·07·09 (startup-api-matrix.md:35) A1(가입 true) → OK · 다시 받기까지 남은 초·재발송 | T01 | screen-flows.md:95 6자리 코드와 재전송까지 남은 초(“다시 받기까지 n초”), 유효 3분·재전송 60초 분리, 유효 시간 카운트다운 없음(2026-12-17 결정) · 01-tech-stack.md 9장 인증번호 유효 시간 180초·재요청 간격 60초 · 02 AUTH-07 |
| `otp-wrong` | 가입 3 문자 확인 | 오입력 → 다시 입력 | A2(sms, 6자리) 오류 · 오입력 안내 (startup-api-matrix.md:35) | T01 | screen-flows.md:95 오입력은 다시 입력 · 01-tech-stack.md:470·479 만료는 앱이 잰 180초로 판정하고 서버도 틀림과 만료를 나눠 돌려준다 |
| `otp-expired` | 가입 3 문자 확인 | 만료(앱이 잰 180초 지남) → 오류 안내·다시 받기 | A2 오류 + 앱 타이머 180초 만료 · 만료 안내 (startup-api-matrix.md:35) | T01 | screen-flows.md:95 만료는 오류 안내 후 다시 받기, 서버가 구별하지 못하면 앱이 잰 180초로 구별(2026-12-17 결정) · 02-requirements.md:164 "인증 시간이 지났어요" |
| `otp-verifying` | 가입 3 문자 확인 | A2 확인 중 | A2(sms, 6자리) → Login, 성공 시 02 (startup-api-matrix.md:35) | T01 | screen-flows.md:96 A2 전 목적을 보호하고 성공 시 U·S에 묶는다 |
| `finishing` | 가입 완료 | 가입 마무리 중(02 false → A4 → 03) | 가입 확인 (startup-api-matrix.md:36) 02() → false, A4(입력 암호) → OK · 가입 완료 (startup-api-matrix.md:37) 03(프로필,[T1,T2],R1) | T01 | screen-flows.md:101 A4 후 03 성공 시 로그인 유지 → 09 · 01-tech-stack.md:376-378 5-나 A4, 6 03 · auth-constraint-design.md 결정 4 가입 완료는 otp 10분 |
| `done` | 가입 완료 | 가입 완료 → 09 센터 확인 | 03 → N · 로그인 유지·09 (startup-api-matrix.md:37) | T01 | screen-flows.md:76-77 A4 → 03 완료 → 09 센터 확인 · startup-api-matrix.md:37 |
| `terms-changed` | 가입 완료 | 03 TERMS_CHANGED → W 재동의 | TERMS_CHANGED는 W 재동의, 동의 재사용 금지 (startup-api-matrix.md:37) | T01 | screen-flows.md:106 03의 약관 변경은 W부터 다시 동의 · terms-site-hosting.md 177줄 재조회 횟수·간격 제한(값 미정) |
| `reauth` | 가입 완료 | 03 REAUTH_REQUIRED → 문자 인증부터 재확인 | REAUTH_REQUIRED는 재인증 (startup-api-matrix.md:37) | T01 | screen-flows.md:106 인증 근거가 부족하면 문자 인증부터 재확인 · auth-constraint-design.md 결정 4·01-tech-stack.md:449 otp 로그인 뒤 10분 |
| `state-changed` | 중단 복구 | 번호 선점(03 STATE_CHANGED) → 02 재확인 | 번호 선점 AUTH-03·06 (startup-api-matrix.md:38) 03 → STATE_CHANGED · 같은 S로 02 재확인 | T01 | screen-flows.md:106 번호 선점은 기존 정보를 덮지 않고 같은 S의 02로 재확인 |
| `already-member` | 중단 복구 | 기가입(02 true, 03 미시도) · 이번 세션 종료 확인 중 | 기가입 AUTH-06·10 (startup-api-matrix.md:39) A2 직후 또는 복원 02 → true · 기가입 안내·회원 종료 후 로그인 | T01 | screen-flows.md:101-102 기가입 안내 → 이번 S 종료 확인 → 로그인, A4 금지 · screen-flows.md:79-80 |
| `already-member-ready` | 중단 복구 | 기가입 · 종료 확인 후 로그인 | E4 absent=true 뒤 로그인 (startup-api-matrix.md:39) | T01 | screen-flows.md:79-80 |
| `lost` | 중단 복구 | 가입 유실(03 전송 후 불명) → 02로 확인 | 가입 유실 AUTH-03·10 (startup-api-matrix.md:40) A5→02 → true · 완료 확인·09 | T01 | screen-flows.md:103 03 전송 후 응답 유실: true면 03 반복 없이 09 · startup-api-matrix.md:40 03 반복·X8 대체 금지 |
| `restart` | 중단 복구 | 가입 재개(02 false) · 임시 입력 폐기·종료 확인 중 | 가입 재개 AUTH-03~05·10 (startup-api-matrix.md:41) A5→02 → false · 임시 입력 폐기·임시 종료 후 W→입력→문자 | T01 | screen-flows.md:102 임시 입력 폐기 → 이번 S 종료 확인 → 가입 1부터 문자도 새로 · 01-tech-stack.md:401 "가입을 마치지 않았어요" |
| `restart-ready` | 중단 복구 | 가입 재개 · 약관부터 | E4 확인 후 약관 (startup-api-matrix.md:41) | T01 | screen-flows.md:81-82 이번 세션 종료 확인 후 가입 처음 |
| `admin-denied` | 중단 복구 | 역할 거절(02 ACCESS_DENIED) · 종료 후 로그인 | 역할 거절 AUTH-03·09 (startup-api-matrix.md:42) 02 → ACCESS_DENIED · 가입·찾기 차단, 임시 종료 후 로그인 | T01 | 01-tech-stack.md:377 관리자 전용 거절이면 같은 번호로 회원가입할 수 없다고 안내하고 중단 · screen-flows.md:106 관리자 전용 거절은 이번 임시 S만 종료 |
| `hold` | 중단 복구 | 판정 불명 · 보류 | S 발급 불명은 보류 (startup-api-matrix.md:35), 판정 불명은 보류 (38) | T01, T28 | screen-flows.md:89 접근 보류 · 확인 재개 · screen-flows.md:106 목적·단계·귀속 불명이나 장애는 복구 대기 |

## 흐름 3 · 비밀번호 찾기

[flow-3-reset.html](flow-3-reset.html) · 상태 14개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `phone` | 찾기 번호 | 번호 입력 | 찾기 번호 AUTH-09 (startup-api-matrix.md:43) 발송 전 | T01 | screen-flows.md:71 찾기 → 번호 확인 01 · 01-tech-stack.md:407-410 비밀번호 찾기 1·2 · 02 AUTH-09 |
| `phone-checking` | 찾기 번호 | 가입 여부 확인 중(01 → A1 false) | 01 → true면 A1(false) (startup-api-matrix.md:43) | T01 | startup-api-matrix.md:43 미가입 발송·장애를 미가입 처리 금지 |
| `not-member` | 찾기 번호 | 미가입(01 false) → 가입 1 | 01 false 또는 발송 중 미가입 확정 · 미가입 안내 후 가입 W (startup-api-matrix.md:43) | T01 | screen-flows.md:95 "가입된 계정이 없어요" 후 가입 1로 · 01-tech-stack.md:409 |
| `phone-error` | 찾기 번호 | 확인 장애 → 다시 시도 | 장애를 미가입 처리 금지 (startup-api-matrix.md:43) | T30 | startup-api-matrix.md:43 · 02 APP-02 |
| `otp` | 찾기 문자 | 인증번호 입력 | 문자 AUTH-03·07·09 (startup-api-matrix.md:35) A1(찾기 false) → OK · 다시 받기까지 남은 초·재발송 | T01 | screen-flows.md:95 가입 3과 찾기는 같은 코드·재전송 규칙, 유효 3분·재전송 60초 분리, 유효 시간 카운트다운 없음(2026-12-17 결정) · 01-tech-stack.md 9장 인증번호 유효 시간 180초·재요청 간격 60초 |
| `otp-expired` | 찾기 문자 | 만료(앱이 잰 180초 지남) → 오류 안내·다시 받기 | A2 오류 + 앱 타이머 180초 만료 (startup-api-matrix.md:35) | T01 | screen-flows.md:95 만료는 오류 안내 후 다시 받기(2026-12-17 결정) · 02-requirements.md:164 "인증 시간이 지났어요" |
| `otp-verifying` | 찾기 문자 | A2 → 02 확인 중 | A2(sms) → Login, 02 (startup-api-matrix.md:35·44·45) | T01 | screen-flows.md:104 찾기 A2 후 02 |
| `verify-incomplete` | 찾기 인증 | 찾기 인증 02 false · 종료 후 가입 | 찾기 인증 AUTH-09 (startup-api-matrix.md:44) 02 → false · 임시 종료 후 미가입 안내·가입 W | T01 | screen-flows.md:104 false → 이번 S 종료 확인 → 미가입 안내 → 가입 1 · 01-tech-stack.md:411 |
| `new-password` | 새 비밀번호 | 새 비밀번호 입력(A4 미시도·재입력) | 새 암호 AUTH-09·10 (startup-api-matrix.md:45) 02 → true, A4 전 | T01 | screen-flows.md:83 찾기 true 미시도 또는 재입력 → 새 암호 A4 · screen-flows.md:95 새 비밀번호 화면은 가입 2와 같은 비밀번호 조건을 항목별로, 새 비밀번호와 확인 칸 하나(2026-12-17 결정) · 01-tech-stack.md:412 |
| `pw-busy` | 새 비밀번호 | A4 처리 중(전송 전 결과 불명 기록) | A4 → same_password 또는 OK (startup-api-matrix.md:45), 찾기 A4는 전송 전에 결과 불명으로 기록 (48) | T01 | startup-api-matrix.md:48 |
| `same-password` | 새 비밀번호 | 같은 비밀번호(same_password) 거절 | 거절은 다른 암호 입력, 같은 암호 성공 처리 금지 (startup-api-matrix.md:45) | T01 | 01-tech-stack.md:404 "예전과 다른 비밀번호를 입력해 주세요" · screen-flows.md:106 같은 암호는 찾기에서 재입력 |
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
| `search-error` | 센터 검색 | 05 오류 → 다시 시도 | 조회 오류 (startup-api-matrix.md:57) 05 → 시간 초과 · 오류·재시도 | T30 | screen-flows.md:171 · 02 APP-02 |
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

## 흐름 7 · 설정·로그인 정보·알림·화면·앱 정보

[flow-7-settings.html](flow-7-settings.html) · 상태 44개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `set-home` | 설정 목록 | 설정 목록(센터 있음, 톱니바퀴에서) | 호출 없음(메뉴 목록). 하위 화면이 각자 조회한다 (p0-rest-api-check.md 1행) |  | 02 3.5 설정 메뉴 순서(02-requirements.md:262) · screen-flows.md:215 톱니바퀴에서 등록 여부와 무관하게 연다, 닫으면 기존 탭 또는 센터 없음 · 02-requirements.md:117 설정은 앱 전체에 대한 것 |
| `set-home-none` | 설정 목록 | 설정 목록(센터 없음에서) | 호출 없음. 센터 관리는 신청 카드만 (p0-rest-api-check.md 1행) |  | screen-flows.md:215 등록 여부와 무관하게 연다 · screen-flows.md:151 등록 0곳도 설정과 종은 유지 |
| `account-loading` | 로그인 정보 | 로그인 정보 · X2 조회 중 | X2 get_profile() 조회 중 (p0-rest-api-check.md 2행) | T03 | screen-flows.md:219 로그인 정보는 X2 · 07-api-specification.md:103 X2 반환 · screen-flows.md:168 첫 조회는 진행 표시 |
| `account` | 로그인 정보 | 로그인 정보 · 프로필·휴대폰 번호·로그인 수단 | X2 → Profile(name,birthDate,gender), phone, loginMethod:phone (p0-rest-api-check.md 2행) | T03 | 02 SET-01~03(02-requirements.md:266~268) · screen-flows.md:219 로그인 수단은 휴대폰으로 표시만 · 07-api-specification.md:93 Profile·Phone |
| `account-error` | 로그인 정보 | X2 실패 → 다시 시도 | X2 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 2행) | T30 | screen-flows.md:171 일시 오류는 다시 시도 · 07-api-specification.md:82 |
| `profile-edit` | 프로필 수정 | 프로필 수정 · 입력 | 04 update_profile(Profile) 전 · 세 필드 모두 보냄 (p0-rest-api-check.md 3행) | T01 | 02 SET-01(02-requirements.md:266·285) 이름·생년월일·성별 수정, 만 14세 미만 변경 불가 · screen-flows.md:219 실명·생년월일·성별 필수 · 02-requirements.md:827 센터는 회원의 현재 정보를 본다 |
| `profile-errors` | 프로필 수정 | 항목 오류(실명 빈칸·만 14세 미만) | 앱 검사로 04 전송 전 차단. 서버도 나이 위반은 INVALID_INPUT (p0-rest-api-check.md 3행) | T01 | 02-requirements.md:285 만 14세 미만이 되는 생년월일로는 바꿀 수 없고 서버도 검사 · screen-flows.md:219 입력 거절은 해당 칸 수정 |
| `profile-saving` | 프로필 수정 | 04 처리 중 | 04(Profile, R) 즉시 변경 · 유실은 같은 R로 X8 (p0-rest-api-check.md 3행) | T19 | 07-api-specification.md:102 04 · screen-flows.md:177 처리 중 재탭 막음 · 07-api-specification.md:65 즉시 변경도 유실 시 같은 키로 복구 |
| `profile-done` | 프로필 수정 | 저장 완료 → X2 다시 읽음 | 04 → N, X2 갱신 (p0-rest-api-check.md 3행) |  | screen-flows.md:219 04 후 X2로 공유 프로필 확인 · 07-api-specification.md:102 활성 연결에만 즉시 반영 |
| `profile-refresh-fail` | 프로필 수정 | 저장 완료 · X2 실패 → 조회만 | 04 DONE 뒤 X2 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 3행) |  | screen-flows.md:180 DONE 뒤 조회 실패는 완료 유지·조회만 · screen-flows.md:219 저장 뒤 오류는 X2만 재시도 |
| `profile-edit-my` | 프로필 수정 | 프로필 수정 · 마이페이지에서 연 경우(뒤로 → 마이페이지) | 04 update_profile(Profile) 전 · 세 필드 모두 보냄 (p0-rest-api-check.md 3행) | T01 | screen-flows.md:215 하위 화면 취소는 설정으로, 마이페이지에서 연 수정은 마이페이지로 돌아간다 · screen-flows.md:321 마이페이지 X2 이름·번호 → 설정과 같은 프로필 수정, 수정 후 X2 · README 8.3 문서 근거 확정 (1) |
| `profile-saving-my` | 프로필 수정 | 04 처리 중(마이페이지에서 연 경우) | 04(Profile, R) 즉시 변경 → X2 (p0-rest-api-check.md 3행) | T19 | 07-api-specification.md:102 04 · screen-flows.md:215 마이페이지에서 연 수정은 마이페이지로 |
| `phone-detail` | 휴대폰 번호 | 휴대폰 번호 상세 | X2 phone 표시 (p0-rest-api-check.md 4행) |  | 02 SET-02(02-requirements.md:267·286) 휴대폰 번호는 로그인 아이디, 상세 화면에서 바꿈 · screen-flows.md:220 새 번호가 로그인 ID임을 알린다 |
| `phone-pw` | 휴대폰 번호 | 번호 변경 1 · 지금 비밀번호 확인(A3) | A3 signInWithPassword(지금 번호, 비밀번호) 재인증 전 · 그 전에 보낸 32 결과부터 확정 (p0-rest-api-check.md 4행) | T28 | 02-requirements.md:286 바꾸는 순서는 현재 비밀번호 확인 → 새 번호 입력 → 문자 인증번호 확인 · 07-api-specification.md:136·157 번호 변경 순서와 재인증 전 32 확정 · 01-tech-stack.md:444 번호 변경 전 비밀번호 다시 확인 |
| `phone-pw-wrong` | 휴대폰 번호 | 비밀번호 틀림(K18) | A3 → INVALID_INPUT(잘못된 로그인) (p0-rest-api-check.md 4행) | T28 | 07-api-specification.md:72 Auth 어댑터는 잘못된 로그인을 INVALID_INPUT으로 · copy.md K18 번호를 입력받지 않는 재확인 화면은 비밀번호라고 밝힌다 |
| `phone-switching` | 휴대폰 번호 | 재인증으로 로그인이 바뀜 → 이전 로그인 정리(E1~E4) | 직전 S 종료: E1 → 33 → E3 → E4 absent=true (p0-rest-api-check.md 4행) | T28 | 07-api-specification.md:159 교체 때마다 직전 S의 E4 부재 확인까지 다음 인증을 막는다 · 01-tech-stack.md 전환 전 판(51030d8) 464줄. 현재 판 439줄은 같은 세션에 확인 시각만 기록 · 같은 U에서 S가 바뀌면 직전 S만 종료, 그대로면 종료하지 않음 · screen-flows.md:232 |
| `phone-new` | 휴대폰 번호 | 번호 변경 2 · 새 번호 입력(01 → A6) | 01 is_registered(새 번호) → false만 A6 updateUser(phone) (p0-rest-api-check.md 4행) | T03 | 07-api-specification.md:136 새 번호 01 false → A6 · 07-api-specification.md:119 A6 미완료 계정 포함 번호 점유 시 변경 중지 · 02-requirements.md:286 다른 계정이 쓰는 번호는 보내기 전에 알림 |
| `phone-new-registered` | 휴대폰 번호 | 새 번호가 이미 가입된 번호(01 true, K17) | 01 → registered=true · 문자 보내지 않음 (p0-rest-api-check.md 4행) | T03 | 02-requirements.md:286 이미 다른 계정이 쓰는 번호로는 바꿀 수 없고 보내기 전에 알림 · 01-tech-stack.md:501 가입 여부는 숨기지 않는다 · copy.md K17 |
| `phone-new-incomplete` | 휴대폰 번호 | 가입을 끝내지 않은 계정이 쓰는 번호(A6 거절, K17) | A6 → INVALID_INPUT(번호 점유, 미완료 계정) (p0-rest-api-check.md 4행) | T03 | 02-requirements.md:286 그 시도가 지워질 때까지 바꿀 수 없고 "잠시 뒤에 다시 시도해 주세요" · 07-api-specification.md:119 미완료 점유는 정리 후 재시도 안내 · copy.md K17 |
| `phone-otp` | 휴대폰 번호 | 번호 변경 3 · 문자 확인(A2 phone_change) | A2 verifyOtp(새 번호, token, phone_change) 전 · 재전송은 A6 (p0-rest-api-check.md 4행) | T03, T28 | 07-api-specification.md:115 A2 phone_change, 재전송은 A6 · screen-flows.md:95 6자리·다시 받기까지 n초·만료는 오류 안내 후 다시 받기 · 07-api-specification.md:157 A2 phone_change 전에도 32 확정과 직전 인증 보존 |
| `phone-otp-wrong` | 휴대폰 번호 | 인증번호 오입력 | A2 → INVALID_INPUT(코드 틀림) (p0-rest-api-check.md 4행) | T03 | screen-flows.md:95 오입력은 다시 입력 · 07-api-specification.md:115 오입력·만료는 입력 오류로 안내 |
| `phone-otp-expired` | 휴대폰 번호 | 인증번호 만료 → 다시 받기(A6) | A2 오류 + 앱 타이머 180초 만료 · 재전송 A6 (p0-rest-api-check.md 4행) | T03 | screen-flows.md:95 만료는 오류 안내 후 다시 받기 · 02-requirements.md:164 "인증 시간이 지났어요" · copy.md K07 새 인증번호를 받아 주세요 |
| `phone-fail` | 휴대폰 번호 | 번호 변경 실패(HTTP 500 unexpected_failure, K08) | A2 phone_change → HTTP 500 unexpected_failure · 롤백(번호 그대로) (p0-rest-api-check.md 4행) | T03 | 07-api-specification.md:136 번호 동기화 잠금 대기 2초 초과면 롤백, 번호가 바뀌지 않은 것으로 보고 재시도 안내 · 01-tech-stack.md:581 lock_timeout 2초 · copy.md K08 |
| `phone-switching2` | 휴대폰 번호 | 번호 변경 4 · A2로 로그인이 바뀜 → 이전 로그인 정리(두 번째 교체 확인) | A2 phone_change 성공 → 교체 확인: S가 바뀌었으면 직전 S 종료 E1 → 33 → E3 → E4 absent=true → X2 (p0-rest-api-check.md 4행) | T03, T28 | 07-api-specification.md:136 A2 phone_change → 교체 확인 → X2 · 07-api-specification.md:159 교체 때마다 직전 S의 E4 부재 확인까지 다음 인증·등록·최종 로그아웃을 막는다 · 01-tech-stack.md 전환 전 판(51030d8) 464줄. 현재 판 439줄은 같은 세션에 확인 시각만 기록 · 같은 U에서 S가 실제로 바뀌면 직전 S만 종료, 그대로면 종료하지 않음 |
| `phone-done` | 휴대폰 번호 | 번호 변경 완료 → X2 | A2 → 확정 번호 변경, 교체 확인 → X2 phone=새 번호 (p0-rest-api-check.md 4행) | T03 | 07-api-specification.md:136 Auth 확정 변경 트리거만 회원 번호 갱신 → X2 · 02-requirements.md:286 바꾼 뒤에는 새 번호로 로그인 · 02-requirements.md:827 센터에도 바뀐 번호 |
| `noti-loading` | 알림 설정 | 알림 설정 · X2 조회 중 | X2 → pushEnabled, items(Kind 표 순서) 조회 중 · 이 폰 OS 권한 확인 (p0-rest-api-check.md 5행) | T18 | screen-flows.md:221 X2의 전체와 12종 세로 스위치 · 07-api-specification.md:103 items는 Kind 표 순서·누락 true |
| `noti` | 알림 설정 | 알림 설정 · 전체와 12종(모두 켬) | X2 → pushEnabled=true, items 12종 true (p0-rest-api-check.md 5행) | T18, T22 | 02 SET-05·06(02-requirements.md:270·271·289·290) 기본 모두 켬, 끌 수 없는 알림 없음, 내역은 계속 쌓임, 모든 폰에 적용 · 02-requirements.md:652~663 알림 종류 이름 · 07-api-specification.md:252~257 Kind 표 순서(02 4.9 표 순서와 다름, X2 순서로 그림) |
| `noti-saving` | 알림 설정 | 31 처리 중(공지사항 등록 끄기) | 31 set_push_preferences(items=[{announcement,false}], R) 즉시 (p0-rest-api-check.md 5행) | T22 | 07-api-specification.md:266 31 전체 또는 한 종류 이상 · screen-flows.md:177 처리 중 중복 제출 막음 |
| `noti-saved` | 알림 설정 | 저장 완료(공지사항 등록 끔) | 31 → OK → X2 (p0-rest-api-check.md 5행) |  | screen-flows.md:221 31 후 X2, 같은 계정의 모든 폰에 적용 |
| `noti-save-fail` | 알림 설정 | 저장 실패 → 실제 값 다시 확인 | 31 → TEMPORARILY_UNAVAILABLE → X2로 실제 값 확인(켬 그대로) (p0-rest-api-check.md 5행) |  | screen-flows.md:221 저장 실패 때 실제 값을 다시 확인한다 · 07-api-specification.md:82 |
| `noti-all-off` | 알림 설정 | 전체 알림 끔 → 종류 스위치 비활성(값 유지) | 31(pushEnabled=false, R) → OK → X2 (p0-rest-api-check.md 5행) | T22 | 02-requirements.md:290 전체 스위치를 끄거나 종류별로 끈다 · screen-flows.md:221 전체와 종류 모두 켜진 경우만 발송 · 결정 D05 종류 값은 그대로 두고 비활성 |
| `noti-os-denied` | 알림 설정 | 이 폰 알림 권한 거부 → 폰 설정 안내(K24) | X2 성공 · OS 권한 거부 · 스위치는 계정 값 그대로 (p0-rest-api-check.md 5행) | T18 | 02-requirements.md:289 폰 설정에서 막혀 있으면 폰 설정으로 안내 · screen-flows.md:196·221 거부해도 이용, OS 차단이면 폰 설정으로 이동하고 복귀 때 다시 검사 · 결정 D07 |
| `noti-os-undetermined` | 알림 설정 | 이 폰 알림 권한 아직 묻지 않음 → 알림 허용(K24) | X2 성공 · OS 권한 미요청(센터 신청 전) (p0-rest-api-check.md 5행) | T18 | screen-flows.md:196 첫 안내는 센터 가입 신청 직후(2026-12-17 결정) · 결정 D07 회원이 직접 누르면 설정에서 OS 권한을 묻는다 |
| `noti-os-prompt` | 알림 설정 | OS 권한 요청(모의) | OS 권한 허용 또는 거절 · 허용·토큰·최종 유효 S 확정 때만 32(reset=true) (p0-rest-api-check.md 5행) | T18 | screen-flows.md:196 권한 허용·토큰 확보·회원 U와 최종 유효 S 확정 시에만 32 · startup-api-matrix.md:77 32 직렬화 |
| `noti-error` | 알림 설정 | X2 실패 → 다시 시도 | X2 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 5행) | T30 | screen-flows.md:171 일시 오류는 다시 시도 |
| `theme-system` | 화면 | 화면 테마 · 시스템 설정 따름(기본) | 호출 없음 · 이 폰에 저장 (p0-rest-api-check.md 6행) |  | 02 SET-07·08(02-requirements.md:272·273) 라이트·다크, 시스템 설정 따름이 기본 · screen-flows.md:342 바로 반영하고 폰별로 저장, 뒤로는 설정 · 01-tech-stack.md:556 AsyncStorage에 폰마다 저장 |
| `theme-light` | 화면 | 화면 테마 · 라이트 | 호출 없음 · 이 폰에 저장 (p0-rest-api-check.md 6행) |  | 02-requirements.md:272 라이트와 다크 · 02-requirements.md:294 폰마다 따로 저장 |
| `theme-dark` | 화면 | 화면 테마 · 다크 | 호출 없음 · 이 폰에 저장 (p0-rest-api-check.md 6행) |  | 02-requirements.md:272 라이트와 다크 · 02 APP-04(02-requirements.md:453) 어느 테마에서도 정상 |
| `app-info-loading` | 앱 정보 | 앱 정보 · X1 조회 중 | X1 app_versions(platform) 조회 중 (p0-rest-api-check.md 7행) | T30 | screen-flows.md:223 현재 버전과 X1 최신 여부 · 07-api-specification.md:97 X1 |
| `app-info` | 앱 정보 | 앱 정보 · 최신 버전 | X1 → minimumBuild 10, latestBuild 12 · 이 폰 빌드 12 (p0-rest-api-check.md 7행) |  | 02 SET-13·14(02-requirements.md:278·279) · screen-flows.md:223 이용약관·개인정보처리방침 원문 보기 · 결정 D10 개인정보처리방침은 W 밖 별도 웹 주소, D11 빌드 번호 표시 |
| `app-info-old` | 앱 정보 | 앱 정보 · 최신 아님 → 스토어 버튼 | X1 → latestBuild 12 · 이 폰 빌드 11(최소 10 이상) (p0-rest-api-check.md 7행) |  | 02 SET-14 최신 버전이 아니면 스토어로 가는 업데이트 버튼 · screen-flows.md:223 스토어 복귀 때 X1 재검사 |
| `app-info-error` | 앱 정보 | X1 실패 → 최신이라 단정하지 않음 | X1 → 행 없음 또는 단절 (p0-rest-api-check.md 7행) | T30 | screen-flows.md:223 불명은 최신이라고 단정하지 않는다 · screen-flows.md:92 행이 없으면 버전을 추측하지 않는다 |
| `app-terms` | 앱 정보 | 이용약관 원문(W service 웹페이지) | W(service) → documentUrl HTML (p0-rest-api-check.md 7행) | T01 | screen-flows.md:223 W 원문 보기, 원문 재조회 · 07-api-specification.md:98·106 W · flows/README.md 5절 #5 앱 안 웹페이지 |
| `app-privacy` | 앱 정보 | 개인정보처리방침(W 밖 별도 웹 주소, 결정 D10) | W 밖 고정 웹 주소(스토어 준비 때 정함) · 07 호출 없음 (p0-rest-api-check.md 7행) |  | 02-requirements.md:279·853 개인정보처리방침, 스토어 심사에 URL · screen-flows.md:94 W privacy는 가입의 개인정보 수집 동의(이름 차이, README 8절) · 결정 D10 |

## 흐름 8 · 센터 관리·순서 변경·연결 끊기

[flow-8-centers.html](flow-8-centers.html) · 상태 29개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `mgmt-loading` | 센터 관리 | 센터 관리 · 09 조회 중 | 09 list_my_centers() 조회 중 (p0-rest-api-check.md 8행) | T28 | screen-flows.md:157 09 등록 카드·순서 변경과 센터 추가·아래 신청 카드 · screen-flows.md:168 첫 조회는 진행 표시 |
| `mgmt` | 센터 관리 | 센터 관리 · 등록 카드 두 곳·신청 카드(승인 대기·거절됨) | 09 → active=[가상센터,한빛센터], requests=[새봄센터 pending, 푸른센터 rejected] (p0-rest-api-check.md 8행) | T02, T25 | 02 SET-09·10·12(02-requirements.md:274·275·277) · screen-flows.md:147 등록된 회원에게는 설정의 센터 관리에 신청 카드 · screen-flows.md:156 대기는 확인창을 거쳐 07, 거절은 확인창 없이 08 · 결정 D09 카드에 이름·주소·운영 시간·전화 걸기 |
| `mgmt-error` | 센터 관리 | 09 실패 → 다시 시도 | 09 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 8행) | T30 | screen-flows.md:151 09 실패는 재시도만, 빈 성공으로 바꾸지 않는다 |
| `mgmt-none` | 센터 관리 | 센터 없음에서 연 센터 관리(신청 카드만) | 09 → active=[], requests=[새봄센터 pending, 푸른센터 rejected] (p0-rest-api-check.md 8행) | T25 | screen-flows.md:147 active가 0곳이면 카드는 센터 없음에도 보인다 · 02 SET-12 |
| `reorder` | 순서 바꾸기 | 순서 바꾸기 · 편집 모드 | 10 전 · 현재 active 전체 순서를 편집 (p0-rest-api-check.md 8행) |  | 02 SET-10 상단 바 드롭다운의 센터 순서 · screen-flows.md:157 순서 저장 10 후 09, 편집 취소 시 원래 순서 · 결정 D08 편집 모드와 위·아래 버튼 |
| `reorder-moved` | 순서 바꾸기 | 한빛센터를 위로 옮김 | 10 전 · 새 순서 [한빛센터, 가상센터] (p0-rest-api-check.md 8행) |  | 07-api-specification.md:178 10 centerIds는 현재 active 전체 순열 |
| `reorder-saving` | 순서 바꾸기 | 10 처리 중 | 10 reorder_centers(centerIds=[한빛,가상], R) 즉시 (p0-rest-api-check.md 8행) |  | 07-api-specification.md:178 누락·추가 승인 시 상태 → 09 · screen-flows.md:177 처리 중 중복 제출 막음 |
| `reorder-done` | 순서 바꾸기 | 저장 완료 → 09 다시 읽음 | 10 → OK → 09 active 표시 순 [한빛센터, 가상센터] (p0-rest-api-check.md 8행) |  | screen-flows.md:157 순서 저장 10 후 09 재조회 |
| `reorder-changed` | 순서 바꾸기 | STATE_CHANGED → 최신 목록에서 다시 편집 | 10 → STATE_CHANGED → 09 다시 (p0-rest-api-check.md 8행) |  | screen-flows.md:157 도중 추가 승인·해제 시 최신 전체 목록에서 재편집 · 07-api-specification.md:78 원 조회를 갱신 |
| `req-cancel-dialog` | 신청 카드 | 승인 대기 신청 취소 확인창(07) | 07 cancel_join(C,J) 전 (p0-rest-api-check.md 8행) | T02, T24 | screen-flows.md:156 대기는 확인창을 거쳐 신청 취소 07 · copy.md K11 확인창 글 |
| `req-cancel-busy` | 신청 카드 | 07 처리 중 → 09 | 07(C,J,R) 접수 → X7 · 승인 선착은 STATE_CHANGED → 09 (p0-rest-api-check.md 8행) | T02 | 07-api-specification.md:175 본인 pending만, 승인 선착은 상태 · screen-flows.md:156 확정 후 09 갱신 |
| `req-cancel-done` | 신청 카드 | 신청 취소 완료(새봄센터 카드 사라짐) | 07 DONE → 09 requests=[푸른센터 rejected] (p0-rest-api-check.md 8행) | T24 | 07-api-specification.md:182 07·08은 해당 신청과 동의를 지운다 |
| `req-cancel-changed` | 신청 카드 | 07 STATE_CHANGED(취소보다 승인이 먼저) → 09 갱신 | 07 → STATE_CHANGED → 09 active=[가상센터,한빛센터,새봄센터], requests=[푸른센터 rejected] (p0-rest-api-check.md 8행) | T02 | 07-api-specification.md:175 본인 pending만, 승인 선착은 상태 → 09 · 07-api-specification.md:78 STATE_CHANGED는 원 조회를 갱신 · screen-flows.md:156 취소보다 승인이 앞서면 등록 상태 반영 |
| `rej-delete-busy` | 신청 카드 | 거절 카드 지우기 08 처리 중(확인창 없음) | 08 delete_rejected_join(C,J,R) 접수 → X7 (p0-rest-api-check.md 8행) | T25 | screen-flows.md:156 거절은 확인창 없이 바로 지우기 08(2026-12-17 결정) · 07-api-specification.md:176 |
| `rej-delete-done` | 신청 카드 | 거절 카드 지움(푸른센터 카드 사라짐) | 08 DONE → 09 requests=[새봄센터 pending] (p0-rest-api-check.md 8행) | T25 | screen-flows.md:156 삭제해도 별개 알림은 유지 |
| `rej-delete-changed` | 신청 카드 | 08 STATE_CHANGED(이미 지운 신청) → 09 갱신 | 08 → STATE_CHANGED(숨긴 건) → 09 requests=[새봄센터 pending] (p0-rest-api-check.md 8행) | T25 | 07-api-specification.md:176 표시 중인 본인 rejected만, 숨긴 건은 상태 → 09 · 07-api-specification.md:78 STATE_CHANGED는 원 조회를 갱신 |
| `dc-loading` | 연결 끊기 | 연결 끊기 · 11 미리보기 조회 중 | 11 preview_disconnect(C=가상센터) 조회 중 (p0-rest-api-check.md 9행) | T16 | 02 SET-11(02-requirements.md:276) 연결 끊기 버튼 → 확인 팝업 · screen-flows.md:224 11 예상 일정과 건수를 나눠 보여준다 |
| `dc-dialog` | 연결 끊기 | 연결 끊기 확인창 · 취소·종료·남는 일정(K15) | 11 → cancel 2·endWait 1·keep 1, refundUses 2 (p0-rest-api-check.md 9행) | T16 | 02-requirements.md:684~688 끊을 때 처리와 확인 팝업 예시 · screen-flows.md:224 취소 한도 미소비, 권 기간·홀딩 지속과 환불은 센터 문의 · 07-api-specification.md:182 확인창은 취소·대기 종료·복구 횟수와 유지 일정·미참석 결석·기간과 홀딩 지속을 구분 · copy.md K15 |
| `dc-none-dialog` | 연결 끊기 | 연결 끊기 확인창 · 바뀌는 일정 없음(한빛센터) | 11(한빛센터) → 배열 모두 빈 값, 건수 0 (p0-rest-api-check.md 9행) | T16 | 07-api-specification.md:179 11 반환 · 02-requirements.md:683 예약이 없어도 끊을 수 있다 |
| `dc-none-busy` | 연결 끊기 | 한빛센터 12 처리 중 | 12 disconnect_center(C=한빛센터, R) 접수 → X7 (p0-rest-api-check.md 9행) | T16 | 07-api-specification.md:180 12 |
| `dc-none-done` | 연결 끊기 | 한빛센터 연결 끊음(가상센터만 남음) | 12 DONE → 캐시 제거·09 active=[가상센터]·28 (p0-rest-api-check.md 9행) | T16 | screen-flows.md:224 완료 후 캐시 제거와 09·28 |
| `dc-preview-error` | 연결 끊기 | 11 실패 → 다시 조회 | 11 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 9행) | T30 | screen-flows.md:224 미리보기 실패는 11 재조회 |
| `dc-busy` | 연결 끊기 | 12 처리 중(접수 → X7) | 12 disconnect_center(C=가상센터, R) 접수 → ACCEPTED(Q) → X7 (p0-rest-api-check.md 9행) | T16, T19 | 07-api-specification.md:180 실행 시 active와 마감 재검사 · screen-flows.md:177 보내는 순간부터 결과 확인 중까지 중복 제출 막음 |
| `dc-checking` | 연결 끊기 | 결과 확인 중(X7·X8 PENDING) | X7(Q) 또는 X8(disconnect_center,R,C,{}) → PENDING · 간격을 늘려 재조회 (p0-rest-api-check.md 9행) | T19 | screen-flows.md:178 PENDING은 간격을 늘려 같은 조회 반복 · 07-api-specification.md:60·61 |
| `dc-unknown` | 연결 끊기 | 결과 미기록(X8 UNKNOWN) → 다시 보내지 않고 확인만 | X8 → UNKNOWN · 원 주체·현재 권한 확인과 개별 계약 허용 때만 같은 R로 복구 (p0-rest-api-check.md 9행) | T19 | screen-flows.md:179 UNKNOWN은 미실행 증거가 아니다 · 07-api-specification.md:65 |
| `dc-done` | 연결 끊기 | 가상센터 연결 끊음 → 선택 센터가 한빛센터로 | X7 DONE → 캐시 제거·09 active=[한빛센터]·28 (p0-rest-api-check.md 9행) | T16 | screen-flows.md:224 완료 후 캐시 제거와 09·28 · screen-flows.md:188 선택이 사라졌으면 남은 첫 센터 · 02-requirements.md:687 센터 선택 목록과 센터 관리 목록에서 사라진다 |
| `dc-gone` | 연결 끊기 | 이미 해제됨(STATE_CHANGED·ACCESS_DENIED) → 09 갱신 | 12 → STATE_CHANGED 또는 ACCESS_DENIED(종료 경합) → 09 (p0-rest-api-check.md 9행) | T16 | 07-api-specification.md:180 종료 경합은 상태 또는 권한 · screen-flows.md:224 선행 해제는 접근 복구 |
| `dc-last-dialog` | 연결 끊기 | 마지막 센터(한빛센터) 연결 끊기 확인창 | 11(한빛센터) → 빈 값 (p0-rest-api-check.md 9행) | T16 | 02-requirements.md:687 마지막 센터의 연결을 끊으면 센터 없음 화면으로 |
| `dc-last-busy` | 연결 끊기 | 마지막 센터 12 처리 중 → 센터 없음 | 12 → DONE → 캐시 제거·09 active=[]·28 → 센터 없음 (p0-rest-api-check.md 9행) | T16 | 02-requirements.md:687 · screen-flows.md:224 마지막 센터면 센터 없음 |

## 흐름 9 · 로그아웃·서비스 탈퇴

[flow-9-exit.html](flow-9-exit.html) · 상태 12개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `logout-dialog` | 로그아웃 | 로그아웃 확인창(K14) | 호출 없음(확인 전) (p0-rest-api-check.md 10행) | T28 | 02 SET-15(02-requirements.md:280) 팝업에서 확인하면 로그아웃되고 로그인 화면으로 · screen-flows.md:230 취소하면 설정, 온라인 확인 시 이번 폰의 세션만 종료 · copy.md K14(원문 "로그아웃 하시겠습니까"를 해요체로, 결정 A로 copy.md가 기준) |
| `logout-offline` | 로그아웃 | 오프라인 → 로그아웃·탈퇴 막음 | 보내지 않음(오프라인에서는 종료를 시작하지 않음) (p0-rest-api-check.md 10행) | T28 | 02-requirements.md:848 로그아웃은 온라인에서만 · 07-api-specification.md:155 오프라인에서는 시작하지 않는다 · screen-flows.md:171 종료를 보내거나 연결 회복 때 자동 제출하지 않는다 |
| `logout-ending` | 로그아웃 | 이번 폰 로그아웃 진행(32 확정 → E1 → 33 → E3 → E4) | 32 결과 확정 → E1 → 33(V) → E3 → E4 absent=true (p0-rest-api-check.md 10행) | T28 | screen-flows.md:230·231 종료 의사 저장 후 업무·푸시·자동등록 중지, E1 → 33 → E3 → E4 · 07-api-specification.md:146~152 E1~E4 · 02-requirements.md:848 한 폰에서 로그아웃해도 다른 폰은 유지 |
| `wd-detail` | 서비스 탈퇴 | 탈퇴 상세(K16) · 계속 이용하기·탈퇴 | 호출 없음(안내) (p0-rest-api-check.md 11행) | T17 | 02 SET-16(02-requirements.md:281) 탈퇴 상세 화면에서 안내하고 계속 이용하기와 탈퇴 중 고른다 · 02 4.11(02-requirements.md:716~740) 탈퇴하면, 센터에는 이용 기록이 남는다·다시 가입해도 센터가 확인한 뒤 이어진다 · screen-flows.md:233 미정 보관 기간은 약속하지 않는다 · copy.md K16 |
| `wd-pw` | 서비스 탈퇴 | 탈퇴 · 비밀번호 다시 확인(A3) | A3 signInWithPassword(지금 번호, 비밀번호) · 그 전에 보낸 32 결과부터 확정 (p0-rest-api-check.md 11행) | T17, T28 | 02 SET-17(02-requirements.md:282) 탈퇴를 누르면 비밀번호를 한 번 더 확인 · 07-api-specification.md:161 안내·확인 → A3 → 교체 확인 → 34 → E5 · 01-tech-stack.md:443 탈퇴는 비밀번호 로그인 시각이 5분 이내인지 검사 |
| `wd-pw-wrong` | 서비스 탈퇴 | 비밀번호 틀림(K18) | A3 → INVALID_INPUT(잘못된 로그인) (p0-rest-api-check.md 11행) | T28 | 07-api-specification.md:72 · copy.md K18 |
| `wd-switching` | 서비스 탈퇴 | 재인증으로 로그인이 바뀜 → 이전 로그인 정리 뒤 34 | 직전 S 종료 E1 → 33 → E3 → E4 → 별도 R로 34 (p0-rest-api-check.md 11행) | T17, T28 | 07-api-specification.md:159 교체 때마다 직전 S의 E4 부재 확인까지 34를 막는다 · 07-api-specification.md:161 |
| `wd-processing` | 서비스 탈퇴 | 34 접수 → E5 PENDING(처리 중) | 34 request_withdrawal(R) → ACCEPTED(Q) → E5 withdraw(Q) → PENDING (p0-rest-api-check.md 11행) | T17 | 07-api-specification.md:104·153 34는 접수 Q까지, E5 PENDING/DONE · 07-api-specification.md:161 대기는 같은 Q로 확인, X7·X8을 쓰지 않음 · copy.md K25 |
| `wd-reauth` | 서비스 탈퇴 | 비밀번호 확인 5분 지남(REAUTH_REQUIRED) → 다시 확인 | 34 또는 E5 → REAUTH_REQUIRED → A3 (p0-rest-api-check.md 11행) | T17 | 07-api-specification.md:77·153 재인증 부족은 REAUTH_REQUIRED → A3 · 01-tech-stack.md:449 탈퇴는 비밀번호 로그인 뒤 5분 · copy.md K18 |
| `wd-unknown` | 서비스 탈퇴 | 결과 불명 → 다시 탈퇴하지 않고 같은 Q로 확인(K25) | 34·E5 응답 유실 → 본인 세션·계정·접수 여부 대조, Q가 확인되면 E5(Q) (p0-rest-api-check.md 11행) | T17 | 07-api-specification.md:161 Q 부재나 SESSION_INVALID만으로 성공을 표시하지 않는다 · screen-flows.md:234 응답 유실은 본인 세션·계정·접수 여부부터 대조 · copy.md K25 |
| `wd-unknown-repeat` | 서비스 탈퇴 | 다시 확인도 실패 → 운영 문의 안내 | E5(Q) → TEMPORARILY_UNAVAILABLE 반복 · 불명확하면 운영 확인 (p0-rest-api-check.md 11행) | T17 | 07-api-specification.md:161 불명확하면 운영 확인한다 · copy.md K25 |
| `wd-done` | 서비스 탈퇴 | 탈퇴 완료(E5 DONE) → 로그인 화면 | E5 → DONE · 모든 폰 접근 차단, 이 폰의 로컬 자료 정리 (p0-rest-api-check.md 11행) | T17 | 07-api-specification.md:163 E5 DONE은 서비스 탈퇴 완료 · screen-flows.md:234 DONE만 완료로 안내 · 결정 D12 완료 화면 → 확인 → 로그인 화면 |

## 흐름 10 · 수강권 상세·사용 내역·홀딩

[flow-10-passes.html](flow-10-passes.html) · 상태 39개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `pass-tab` | 수강권 탭 | 수강권 탭 · 카드 1/2(그룹 10회권) | 17 list_passes(C) → passes=[P1,P2], manageableHolds=[] (p0-rest-api-check.md 12행) | T12 | 02 PASS-01·07(02-requirements.md:303·309) 카드에 이름·남은 횟수·기간·상태, 가로로 넘김 · screen-flows.md:272 사용 중 우선·종료일 가까운 순 · design-system.md 5절 글자 크기: 카드 하나가 화면 폭, 이전·다음 버튼 · 결정 D15 홀딩 관리 건이 없으면 영역 숨김 |
| `pass-tab-2` | 수강권 탭 | 수강권 탭 · 카드 2/2(1개월 자유권) | 17 passes[1] = P2 unlimited (p0-rest-api-check.md 12행) | T12 | 02-requirements.md:328 기간제는 남은 횟수 대신 "무제한" |
| `pass-tab-revoked` | 수강권 탭 | 수강권 탭 · 회수 뒤 17 다시(남은 카드 1/1, 1개월 자유권) | 17 다시 → passes=[P2], manageableHolds=[] · 회수된 P1과 그 홀딩이 빠짐 (p0-rest-api-check.md 12·13·14행) | T15 | 02-requirements.md:788 회수한 수강권은 수강권 탭에서 보이지 않음 · 07-api-specification.md:212 18 회수 거절 → 17 · 07-api-specification.md:80 PASS_REVOKED 등은 19~21이면 17 · 07-api-specification.md:238 manageableHolds는 미회수 P에 남은 홀딩만 · design-system.md 7절 수강권 카드 넘기기: 첫 카드의 이전, 마지막 카드의 다음은 비활성 |
| `pass-detail-loading` | 권 상세 | 권 상세 · 17 값 표시 + 18로 사용 내역 갱신 중 | 17 passes[P1] 표시, 18 get_pass_history(P1) 조회 중 (p0-rest-api-check.md 12행) | T12, T15 | 02 PASS-02(02-requirements.md:304) 카드를 누르면 상세 화면 · 07-api-specification.md:211·212 17 history와 18은 같은 순서 · 결정 D13 상세와 사용 내역 한 화면 · screen-flows.md:168 새로고침은 기존 정보와 갱신 표시를 함께 |
| `pass-detail` | 권 상세 | 권 상세 · 횟수제(기간·전체·남은·취소 가능·홀딩)와 사용 내역 | 18 → Entry[] 8건(debit 7·refund 1, entry_no 역순) (p0-rest-api-check.md 12행) | T12 | 02 PASS-03·04·09(02-requirements.md:305·306·311) · 02-requirements.md:320~328 숫자 뜻(전체·남은·취소 가능) · screen-flows.md:276 18 최신순 차감·복구·센터 조정과 허용된 수업 정보 · 07-api-specification.md:201 Entry |
| `pass-detail-unlimited` | 권 상세 | 권 상세 · 기간제(무제한·제한 없음·홀딩 영역 숨김) | 17 P2 → remainingUses·totalUses null, cancelLimit null, holdDaysLimit 0·holdCountLimit 0, history [] (p0-rest-api-check.md 12행) | T12 | 02-requirements.md:328 기간제 "무제한", 취소 횟수를 정하지 않으면 "제한 없음" · 02-requirements.md:630 홀딩 일수와 횟수가 모두 0이면 홀딩 영역을 보이지 않음 · screen-flows.md:276 이력이 없으면 사용 내역 없음 |
| `pass-history-error` | 권 상세 | 18 실패 → 사용 내역만 다시 시도 | 18 → TEMPORARILY_UNAVAILABLE · 17 값은 유지 (p0-rest-api-check.md 12행) | T30 | screen-flows.md:276 일시 실패는 해당 조회만 |
| `pass-denied` | 권 상세 | 회수·접근 거절(18 ACCESS_DENIED) → 17로 | 18 → ACCESS_DENIED(회수) → 17 다시 (p0-rest-api-check.md 12행) | T15 | screen-flows.md:276 회수·접근 거절은 허용된 17로 · 07-api-specification.md:212 회수·타인 권한 거절 → 17 · 02-requirements.md:788 회수한 수강권은 수강권 탭에서 보이지 않음 |
| `hold-form` | 홀딩 신청 | 홀딩 신청 · 시작일·종료일 칸(사유 칸 없음) | 19 전 · 17의 holdDaysLeft 10·holdsLeft 2 (p0-rest-api-check.md 13행) | T14 | 02 PASS-05(02-requirements.md:307) 시작일과 종료일을 각각 입력 칸으로, 누르면 달력 바텀시트 · 02-requirements.md:329 홀딩 사유는 받지 않음 · screen-flows.md:277 시작·종료 칸별 달력 |
| `hold-cal-start` | 홀딩 신청 | 시작일 달력 시트(오늘·권 시작 중 늦은 날부터) | 앱 계산: max(오늘 1월 10일, 권 시작 1월 1일) ~ 연장 전 종료 3월 31일 (p0-rest-api-check.md 13행) | T14 | screen-flows.md:277 오늘과 권 시작 중 늦은 날부터 연장 전 종료일까지 양끝 포함 · 02-requirements.md:618 지난 날짜는 고를 수 없음 · 07-api-specification.md:240 |
| `hold-start-picked` | 홀딩 신청 | 시작일 1월 25일 고름 → 종료일 칸 열림 | 19 전 (p0-rest-api-check.md 13행) | T14 | screen-flows.md:277 닫으면 기존 값 유지 |
| `hold-cal-end` | 홀딩 신청 | 종료일 달력 시트(시작일부터) | 앱 계산: 시작 1월 25일 ~ min(시작+남은 10일−1, 3월 31일) (p0-rest-api-check.md 13행) | T14 | 02 PASS-06(02-requirements.md:308) 남은 홀딩 일수를 넘는 기간은 고를 수 없다 · 02-requirements.md:618 기준은 연장 전 종료일 |
| `hold-ready` | 홀딩 신청 | 1월 25일~29일 · "홀딩하면" 요약 | 19 전 · 앱 예상: 5일·1회 사용, 종료 3월 31일 → 4월 5일 (p0-rest-api-check.md 13행) | T14 | 02-requirements.md:619·620 홀딩 횟수 1회와 일수 차감, 종료일 연장 · 02-requirements.md:621 홀딩 기간에는 그 수강권으로 예약할 수 없음 · 결정 D14 요약 + 확인창 |
| `hold-dialog` | 홀딩 신청 | 홀딩 신청 확인창(K19) | 19 전 (p0-rest-api-check.md 13행) | T14 | copy.md K19 · design-system.md 7절 확인창(돌아가기 초점) |
| `hold-dialog-today` | 홀딩 신청 | 시작일이 오늘일 때 확인창(취소할 수 없음 안내) | 19 전 · 시작 1월 10일(오늘) ~ 1월 14일 (p0-rest-api-check.md 13행) | T14 | 02-requirements.md:623 시작일 전에만 취소 · 02-requirements.md:627 조기 종료 시 홀딩 횟수 1회는 돌려주지 않음 · copy.md K19 |
| `hold-conflict-today` | 홀딩 신청 | 오늘 시작 홀딩 · 이 기간 예약·대기와 겹침(HOLD_CONFLICT, K22) | 19 → HOLD_CONFLICT → 17 → 16(C, 1월 10일~15일) → L별 14로 같은 P1 확인 → 1월 10일 저녁 요가·1월 12일 기초 요가(확정), 1월 14일 필라테스(대기) (p0-rest-api-check.md 13행) | T14 | 07-api-specification.md:240 해당 구간에 그 권의 확정·유효 대기(오늘 이미 시작한 건 포함)가 있으면 거절 · 07-api-specification.md:242 L별 14로 같은 P의 충돌 일정에 먼저 취소 안내 · copy.md 7절 16 가상 응답(B0·B1·B2 모두 그룹 10회권) · copy.md K22 |
| `hold-started-today` | 홀딩 신청 | 오늘 시작 홀딩 · 오늘 이미 시작한 수업(HOLD_CONFLICT, K22) | 19(P1, 2027-01-10, 2027-01-11) → HOLD_CONFLICT → 17 → 16(C, 1월 10일~12일) → L별 14로 같은 P1의 오늘 시작한 수업 확인 (p0-rest-api-check.md 13행) | T14 | 07-api-specification.md:240 해당 구간에 그 권의 확정·유효 대기(오늘 이미 시작한 건 포함)가 있으면 거절 · 07-api-specification.md:242 오늘 이미 시작한 수업이면 내일부터 신청하도록 안내 · 02-requirements.md:622 오늘 시작했으면 내일부터 가능 · copy.md K22 |
| `hold-busy` | 홀딩 신청 | 19 처리 중(접수 → X7) | 19 create_hold(P1, 2027-01-25, 2027-01-29, R) → ACCEPTED(Q) → X7 (p0-rest-api-check.md 13행) | T14, T19 | 07-api-specification.md:213 19 · screen-flows.md:177 결과 확인 중까지 중복 제출 막음 |
| `hold-done` | 홀딩 신청 | 홀딩 신청 완료 → 17 다시(종료 4월 5일, 예정 홀딩) | X7 DONE → H, 17 → endsOn 4월 5일·holdDaysLeft 5·holdsLeft 1, holds=[scheduled] (p0-rest-api-check.md 13행) | T14 | screen-flows.md:277 19 확정 시 별도 승인 없이 한 번과 일수를 쓰고 종료일 연장, 17로 한도와 기간 갱신 · 02-requirements.md:628 예정·진행 홀딩은 하나만 |
| `hold-limit` | 홀딩 신청 | HOLD_LIMIT_EXCEEDED → 17 다시(남은 한도 부족) | 19 → HOLD_LIMIT_EXCEEDED → 17 (p0-rest-api-check.md 13행) | T14 | 07-api-specification.md:81·213 홀딩 한도는 17 · 02-requirements.md:615·616 일수·횟수 제한 |
| `hold-revoked` | 홀딩 신청 | 19 중 회수(PASS_REVOKED) → 17로 | 19 → PASS_REVOKED → 17 다시 (p0-rest-api-check.md 13행) | T15 | 07-api-specification.md:240 19~21 모두 회수 시 PASS_REVOKED · 07-api-specification.md:80 PASS_REVOKED 등은 19~21이면 17 · 02-requirements.md:788 회수한 수강권은 수강권 탭에서 보이지 않음 · pass-denied(18 회수)와 같은 안내 |
| `hold-start18` | 홀딩 충돌 | 시작일 1월 18일 고름 | 19 전 (p0-rest-api-check.md 13행) | T14 | screen-flows.md:277 |
| `hold-cal-end18` | 홀딩 충돌 | 종료일 달력 · 남은 10일 밖(1월 28일부터) 막힘 | 앱 계산: 1월 18일 + 10일 − 1 = 1월 27일까지 (p0-rest-api-check.md 13행) | T14 | 02 PASS-06 남은 홀딩 일수를 넘는 기간은 고를 수 없다 · 07-api-specification.md:240 양끝 포함 일수 h |
| `hold-ready18` | 홀딩 충돌 | 1월 18일~22일 · 요약 | 19 전 · 앱은 예약 겹침을 미리 알 수 없음(서버 판정) (p0-rest-api-check.md 13행) | T14 | 07-api-specification.md:240 해당 구간에 그 권의 확정·유효 대기가 있으면 거절 |
| `hold-dialog18` | 홀딩 충돌 | 확인창(1월 18일~22일) | 19 전 (p0-rest-api-check.md 13행) | T14 | copy.md K19 |
| `hold-conflict` | 홀딩 충돌 | HOLD_CONFLICT · 이 기간 예약 → 겹치는 수업 먼저 취소(K22) | 19 → HOLD_CONFLICT → 17 → 16(C, 1월 18일~23일) → L별 14로 같은 P1 확인 (p0-rest-api-check.md 13행) | T14 | 07-api-specification.md:242 19는 신청 시작부터 신청 종료 다음 날 미만을 16으로 조회, 14로 같은 P의 충돌 일정에 먼저 취소 안내, 자동 취소 없음 · 02-requirements.md:622 신청 기간에 그 수강권으로 한 예약이나 대기가 있으면 신청할 수 없음 · copy.md K22 |
| `pass-tab-hold` | 홀딩 관리 | 수강권 탭 · 홀딩 관리(예정 홀딩 1건) | 17 → manageableHolds=[{P1,H,1월 25일~29일,scheduled}] (p0-rest-api-check.md 14행) | T14 | 02 PASS-08(02-requirements.md:310) 시작 전 홀딩은 취소 · screen-flows.md:278 17 관리 목록에서 같은 홀딩은 한 번만, 관리 건 없음과 카드 없음은 독립 · 07-api-specification.md:238 |
| `hold-cancel-dialog` | 홀딩 관리 | 예정 홀딩 취소 확인창(20, K21) | 20 전 (p0-rest-api-check.md 14행) | T14 | 02-requirements.md:623 시작일 전에는 취소, 홀딩 횟수와 일수 복구, 종료일 당겨짐 · screen-flows.md:278 기간 단축을 안내하고 확인한다 · copy.md K21 |
| `hold-cancel-busy` | 홀딩 관리 | 20 처리 중 | 20 cancel_hold(H, R) → ACCEPTED(Q) → X7 (p0-rest-api-check.md 14행) | T14 | 07-api-specification.md:214 시작 전만, 단축 충돌 HOLD_CONFLICT |
| `hold-cancel-done` | 홀딩 관리 | 홀딩 취소 완료 → 17(관리 영역 사라짐) | X7 DONE → 17 manageableHolds=[], endsOn 3월 31일 (p0-rest-api-check.md 14행) | T14 | screen-flows.md:278 완료 후 17 |
| `hold-manage-revoked` | 홀딩 관리 | 20·21 중 회수(PASS_REVOKED) → 17로 | 20 cancel_hold 또는 21 end_hold → PASS_REVOKED → 17 다시 (p0-rest-api-check.md 14행) | T15 | 07-api-specification.md:240 19~21 모두 회수 시 PASS_REVOKED · 07-api-specification.md:80 PASS_REVOKED 등은 19~21이면 17 · 02-requirements.md:788 회수한 수강권은 수강권 탭에서 보이지 않음 · pass-denied(18 회수)와 같은 안내 |
| `pass-tab-ongoing` | 진행 중 홀딩 | 수강권 탭 · 진행 중 홀딩(별도 가정: 1월 8일~12일) | 17 → manageableHolds=[{P1,H,1월 8일~12일,ongoing}], endsOn 4월 5일 (p0-rest-api-check.md 14행) | T14 | 02 PASS-08 진행 중인 홀딩은 "지금 끝내기" · screen-flows.md:278 진행 중 지금 끝내기 21은 오늘까지 적용하고 남은 일수만 반환 |
| `hold-end-dialog` | 진행 중 홀딩 | 지금 끝내기 확인창(21, K20) | 21 전 (p0-rest-api-check.md 14행) | T14 | 02-requirements.md:625~627 끝낸 날까지만 쉰 것으로 계산, 남은 일수 반환, 홀딩 횟수 1회는 돌려주지 않음 · 07-api-specification.md:240 조기 종료일도 제한하고 내일부터 이용 · copy.md K20 |
| `hold-end-busy` | 진행 중 홀딩 | 21 처리 중 | 21 end_hold(H, R) → ACCEPTED(Q) → X7 (p0-rest-api-check.md 14행) | T14 | 07-api-specification.md:215 진행 중 1회만, 재종료는 상태, 단축 충돌 HOLD_CONFLICT |
| `hold-end-done` | 진행 중 홀딩 | 지금 끝내기 완료 → 17(관리 영역 사라짐) | X7 DONE → 17 manageableHolds=[], endsOn 4월 3일 (p0-rest-api-check.md 14행) | T14 | 02-requirements.md:632 조기 종료 예 · screen-flows.md:280 오늘 21로 끝내 관리 목록에서 사라져도 오늘은 새 홀딩이 HOLD_CONFLICT |
| `hold-end-conflict` | 진행 중 홀딩 | 단축 HOLD_CONFLICT · 줄어드는 기간 예약(K22) | 20·21 → HOLD_CONFLICT → 17 → 16(새 종료 다음 날 ~ 기존 종료 다음 날 미만) → L별 14 (p0-rest-api-check.md 14행) | T14 | 07-api-specification.md:242 20·21은 새 권 종료일 다음 날부터 기존 종료일 다음 날 미만을 16으로 · 02-requirements.md:625 줄어드는 기간에 예약이나 대기가 있으면 먼저 취소 · copy.md K22 |
| `hold-end-conflict-hidden` | 진행 중 홀딩 | 숨긴 권의 단축 HOLD_CONFLICT · 줄어드는 기간을 모름(K22) | 21(숨긴 권 P3의 H) → HOLD_CONFLICT → 17(P3 카드 없음: 현재 권 종료일·복구 일수를 모름) · 16·14 조회 없이 안내 (p0-rest-api-check.md 14행) | T14 | 07-api-specification.md:238 관리 목록은 카드 노출과 독립, 숨긴 카드의 이름·잔여·이력은 보충하지 않음 · 07-api-specification.md:242 기간·L·사용 P를 확인할 수 없으면 조회나 일정 지목 없이 안내 · 07-api-specification.md:244 숨긴 P의 20·21에서 단축 범위를 모르면 줄어드는 기간의 예약이나 대기를 먼저 취소하라고 안내 · copy.md K22 |
| `hold-today-blocked` | 진행 중 홀딩 | 오늘 끝낸 홀딩 → 오늘은 새 홀딩 HOLD_CONFLICT(K22) | 19 → HOLD_CONFLICT(미취소 홀딩 effectiveEnd ≥ 오늘) (p0-rest-api-check.md 13행) | T14 | screen-flows.md:280 오늘 21로 조기 종료해 관리 목록에서 사라져도 오늘은 HOLD_CONFLICT, 내일 다시 확인해 신청 · 07-api-specification.md:240 당일 조기 종료도 19는 HOLD_CONFLICT · copy.md K22 |
| `hold-state-changed` | 진행 중 홀딩 | STATE_CHANGED(이미 끝났거나 취소된 홀딩) → 17 | 21 → STATE_CHANGED → 17 (p0-rest-api-check.md 14행) | T14 | 07-api-specification.md:240 이미 취소·조기 종료한 건의 20·21 재처리는 STATE_CHANGED · screen-flows.md:278 이미 종료·회수는 재실행 없이 갱신 |

## 흐름 11 · 공지사항·알림 종류별 이동

[flow-11-notices.html](flow-11-notices.html) · 상태 16개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `notice-loading` | 공지사항 탭 | 공지사항 · 26 조회 중 | 26 list_announcements(C=가상센터) 조회 중 (p0-rest-api-check.md 15행) | T28 | 02 ANN-01(02-requirements.md:426) 선택한 센터의 공지 · screen-flows.md:320 다시 열 때 목록 갱신 · screen-flows.md:168 첫 조회는 진행 표시 |
| `notice-list` | 공지사항 탭 | 공지 목록 · 고정 먼저·최신순, 제목·등록일 | 26 → Notice[] 3건(G1 isPinned, G2, G3) (p0-rest-api-check.md 15행) | T28 | 02 ANN-03·04(02-requirements.md:428·429) 제목과 등록일·최신순, 고정 공지는 맨 위 · screen-flows.md:320 26 고정 우선·최신순 → 27 본문, 뒤로 목록 위치 복원 · copy.md 1.4 날짜는 M월 D일, 올해가 아니면 YYYY년 M월 D일 |
| `notice-detail-loading` | 공지사항 탭 | 공지 상세 · 27 조회 중 | 27 get_announcement(C, G1) 조회 중 (p0-rest-api-check.md 15행) | T28 | 02 ANN-02(02-requirements.md:427) |
| `notice-detail` | 공지사항 탭 | 공지 상세 · 본문 | 27 → Notice + body (p0-rest-api-check.md 15행) | T28 | 02 ANN-02 상세 화면에서 내용 · 07-api-specification.md:262 Notice,body · 02-requirements.md:431 이미지는 P1(첫 출시 글만) |
| `notice-empty-checking` | 공지 확인 절차 | 26 빈 목록 → 표시 보류, 02 한 번 → 09 확인 | 26 → [] · 같은 U·S로 02 한 번 → registered=true → 09 active에서 C 확인 (p0-rest-api-check.md 15행) | T28 | 07-api-specification.md:271·274 26의 []만으로는 숨긴 이유를 알 수 없어 표시를 보류하고 02를 한 번, true면 09에서 C 확인 · screen-flows.md:325 공지 예외는 미결 복구 우선, 02를 한 번만 · 07-api-specification.md:275 02가 false이면 회원 화면 진입을 막음 |
| `notice-empty` | 공지 확인 절차 | 등록된 공지 없음(빈 성공) | 02 true · 09 active에 C 있음 → 26 빈 목록 그대로 (p0-rest-api-check.md 15행) | T28 | 02 ANN-05(02-requirements.md:430) 공지가 없으면 안내 문구 · screen-flows.md:325 "등록된 공지가 없어요" · design-system.md 7절 빈 화면 그림 |
| `notice-denied-checking` | 공지 확인 절차 | 27 ACCESS_DENIED → 표시 보류, 02 → 09 확인 | 27 → ACCESS_DENIED · 02 한 번 → 09 (p0-rest-api-check.md 15행) | T28 | 07-api-specification.md:271·274 27의 ACCESS_DENIED만으로는 이유를 알 수 없다 · 07-api-specification.md:275 02가 false이면 회원 화면 진입을 막음 |
| `notice-denied` | 공지 확인 절차 | 존재를 밝히지 않는 접근 불가(K23) | 02 true · 09에 C 있음 → 27 접근 거절 그대로 (p0-rest-api-check.md 15행) | T28 | screen-flows.md:325 27은 존재 여부를 밝히지 않는 접근 불가 · 07-api-specification.md:274 · copy.md K23 |
| `notice-center-lost` | 공지 확인 절차 | 09에서 센터가 빠짐 → 캐시 정리·선택 복구 | 02 true · 09 active에 C 없음 → 해당 센터 캐시 삭제, 09로 선택 복구, 로그인 유지 (p0-rest-api-check.md 15행) | T28 | 07-api-specification.md:274 C가 빠졌으면 캐시를 지우고 09로 선택을 복구, 로그인은 유지 · screen-flows.md:172 접근 상실은 즉시 가림 |
| `notice-hold` | 공지 확인 절차 | 확인 장애 → 표시 보류·다시 시도 | 02 또는 09 → TEMPORARILY_UNAVAILABLE · 로컬 자료 유지, 빈 목록·해제·소멸로 보지 않음 (p0-rest-api-check.md 15행) | T28 | 07-api-specification.md:275 통신 실패·응답 불명은 로컬 자료를 유지하고 표시를 보류 · screen-flows.md:325 확인 장애는 표시 보류 후 재조회 |
| `notice-error` | 공지 확인 절차 | 26 실패 → 다시 시도 | 26 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 15행) | T30 | screen-flows.md:171 일시 오류는 다시 시도, 빈 성공으로 바꾸지 않음 |
| `inbox-notice` | 알림에서 이동 | 알림 내역(가상센터) · 공지 등록·새 수강권 읽지 않음 | 28 list_notifications(C=가상센터) → announcement(G1)·pass_issued(P2) 읽지 않음 (p0-rest-api-check.md 16행) | T18 | screen-flows.md:198 28 선택 센터 일반 건과 전역 건, 최신순·읽음 여부 · screen-flows.md:204·205 새 권은 17로, 공지 등록은 해당 27로 · 02-requirements.md:257 공지사항 알림은 그 공지의 상세, 수강권 알림은 수강권 탭 |
| `notice-read-busy` | 알림에서 이동 | 공지 알림 → 29 읽음 처리 중 | 29 mark_read(C, F, R) 즉시 → 28·09 갱신 → 27(C, G1) (p0-rest-api-check.md 16행) | T18 | screen-flows.md:198 하나를 누르면 29로 읽고 이동 후 28·09를 갱신 · 07-api-specification.md:257 G로 27 이동 |
| `notice-from-inbox` | 알림에서 이동 | 알림에서 연 공지 상세 · 뒤로는 내역 | 27 → Notice + body (p0-rest-api-check.md 16행) | T18 | screen-flows.md:207 내역에서 연 상세는 뒤로 내역 · 07-api-specification.md:271 27의 ACCESS_DENIED면 공지 확인 절차(notice-denied-checking) |
| `inbox-notice-read` | 알림에서 이동 | 알림 내역 · 공지 알림 읽음(수강권 알림만 읽지 않음) | 28 → announcement 읽음, pass_issued 읽지 않음 (p0-rest-api-check.md 16행) | T18 | screen-flows.md:198 |
| `pass-read-busy` | 알림에서 이동 | 새 수강권 알림 → 29 → 17(수강권 탭) | 29(C, F, R) → 28·09 → 17(C) (p0-rest-api-check.md 16행) | T18 | screen-flows.md:204 새 권은 17로 이동, 회수·숨김이면 상세를 강제로 열지 않음 · 07-api-specification.md:256 P를 참조하고 17로 이동 |

## 흐름 12 · 마이페이지·내 일정·지난 수업·수업 시트

[flow-12-my.html](flow-12-my.html) · 상태 28개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `my-loading` | 마이페이지 | 마이페이지 · X2·09 → 16 조회 중 | X2, 09 → today=2027-01-10 → 16(C, 2027-01-10, 9999-12-31) 조회 중 (p0-rest-api-check.md 17행) | T13 | 07-api-specification.md:210 MY-02는 진입·복귀마다 먼저 09, 응답 today로 16 · screen-flows.md:322 새 기기 직행·복귀마다 09의 오늘과 선택 센터를 새로 확인 · screen-flows.md:168 |
| `my` | 마이페이지 | 마이페이지 · 프로필·내 일정(예정 확정·대기 날짜순)·지난 수업 | X2 → 하늘·010-0000-0001, 16 → upcoming 4건(B0·B1·B3 confirmed, B2 waiting) (p0-rest-api-check.md 17행) | T13 | 02 MY-01·02(02-requirements.md:439·440) · 02-requirements.md:435 예약을 한눈에 모아 보는 곳 · screen-flows.md:321 X2 이름·번호 → 프로필 수정, 아래 내 일정과 지난 수업 · 결정 D16 |
| `my-empty` | 마이페이지 | 내 일정 빈 성공 → 수업예약 안내 | 16 → [] (p0-rest-api-check.md 17행) | T13 | screen-flows.md:322 빈 성공은 수업예약으로 안내한다 · 07-api-specification.md:210 today가 상한이면 조회 없이 예정 없음 |
| `my-schedule-error` | 마이페이지 | 16 실패 → 내 일정 영역만 다시 시도 | 16 → TEMPORARILY_UNAVAILABLE · X2 결과는 유지 (p0-rest-api-check.md 17행) | T30 | screen-flows.md:321 실패한 영역만 재조회 |
| `my-profile-error` | 마이페이지 | X2 실패 → 프로필 영역만 다시 시도 | X2 → TEMPORARILY_UNAVAILABLE · 16 결과는 유지 (p0-rest-api-check.md 17행) | T30 | screen-flows.md:321 실패한 영역만 재조회 |
| `my-profile-saved` | 마이페이지 | 마이페이지에서 연 프로필 수정 저장 → 마이페이지(X2 갱신) | 04 → N → X2 → 하늘·010-0000-0001 (p0-rest-api-check.md 3·17행) | T01 | screen-flows.md:215 마이페이지에서 연 수정은 마이페이지로 돌아간다 · screen-flows.md:321 수정 후 X2 |
| `sheet-b1` | 수업 시트 · 예약중 | 14 시트 · 예약중(1월 12일 기초 요가) · 예약취소 | 14 get_class_options(L) → Mine confirmed, choices=[], usedPassName, cancelBlock null · 같은 C·P의 17로 잔여·취소 가능 (p0-rest-api-check.md 18행) | T09, T12 | 02 MY-02 누르면 수업 바텀시트 · screen-flows.md:304 예약중은 선택 박스 대신 사용 권, 14와 같은 센터·권의 17로 잔여와 한도 · 02-requirements.md:406 예약중 시트에는 그 예약에 쓴 수강권 · 02 BKG-03(02-requirements.md:381) 예약중 → 예약취소 |
| `cancel-dialog` | 수업 시트 · 예약중 | 예약 취소 확인창(23) | 23 전 · 제출 직전 14 갱신 (p0-rest-api-check.md 18행) | T09 | 02-requirements.md:400 예약취소를 누르면 한 번 더 확인, "횟수 1회가 복구돼요"·"취소 가능 횟수가 1회 줄어요", 예약 마감이 지났으면 "취소하면 다시 예약할 수 없어요" · screen-flows.md:304 해당할 때만 표시 · design-system.md 7절 예약 취소 확인창은 위험 버튼 |
| `cancel-busy` | 수업 시트 · 예약중 | 23 처리 중 | 23 cancel_booking(B1, R) → ACCEPTED(Q) → X7 (p0-rest-api-check.md 18행) | T09, T19 | 07-api-specification.md:217 23 본인 confirmed만, CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED → 13·16, 14·17 · design-system.md 7절 처리 중에는 시트 닫기·뒤로 막음 |
| `cancel-done` | 수업 시트 · 예약중 | 예약 취소 완료 → 시트 닫힘·09·16 갱신 | X7 DONE → B · 09·16(·13·14·15·17·18·28) 갱신 (p0-rest-api-check.md 18행) | T09 | screen-flows.md:311 확정 결과 후 시트를 닫고 13~17·18·28·09 갱신, 재조회 실패는 완료를 보존 · screen-flows.md:322 닫으면 09·16 갱신 |
| `cancel-limit` | 수업 시트 · 예약중 | CANCEL_LIMIT_EXCEEDED → 14·17 다시, 예약취소 비활성 | 23 → CANCEL_LIMIT_EXCEEDED → 14(cancelBlock=CANCEL_LIMIT_EXCEEDED)·17(cancelsLeft 0) (p0-rest-api-check.md 18행) | T09 | 02 BKG-13(02-requirements.md:391) 취소 가능 횟수가 0이면 취소 버튼 비활성과 이유 · screen-flows.md:312 23 한도 거절은 13·14·16·17로 이유 갱신 · screen-flows.md:303 "이 예약은 앱에서 취소할 수 없어요" |
| `sheet-b0` | 수업 시트 · 예약중 | 14 시트 · 취소 마감 지남(CANCEL_CLOSED) · 예약취소 비활성 | 14 → cancelClosed=true, cancelBlock=CANCEL_CLOSED (p0-rest-api-check.md 18행) | T09, T10 | 02 BKG-13 취소 마감이 지났으면 취소 버튼 비활성과 이유 · 07-api-specification.md:198·228 cancelBlock으로 23 비활성·이유 표시, 폰 시각으로 마감을 계산하지 않음 · 02-requirements.md:560 마감 뒤에는 앱에서 취소할 수 없고 오지 않으면 결석 |
| `sheet-b0-hold` | 수업 시트 · 예약중 | 홀딩 충돌에서 연 같은 시트(닫으면 흐름 10) | 14 → cancelBlock=CANCEL_CLOSED (p0-rest-api-check.md 18행) | T14 | 07-api-specification.md:242 L별 14로 같은 P의 충돌 일정에 먼저 취소 안내 · screen-flows.md:169 시트는 연 화면 위에 열리고 닫으면 연 화면으로 |
| `sheet-b1-hold` | 수업 시트 · 예약중 | 홀딩 충돌에서 연 시트(1월 12일 기초 요가) | 14(L of B1) → Mine confirmed, selectedPassId=P1, cancelBlock null (p0-rest-api-check.md 18행) | T14 | 07-api-specification.md:242 L별 14로 같은 P의 충돌 일정에 먼저 취소 안내 · screen-flows.md:304 예약중 시트 |
| `sheet-b3` | 수업 시트 · 예약중 | 홀딩 충돌에서 연 시트(1월 19일 기초 요가) | 14(L of B3) → Mine confirmed, selectedPassId=P1 (p0-rest-api-check.md 18행) | T14 | 07-api-specification.md:242 14의 본인 B·selectedPassId를 대조해 같은 P의 충돌 일정에 먼저 취소를 안내 · screen-flows.md:169 시트는 연 화면 위에 열리고 닫으면 연 화면으로 |
| `cancel-b3-dialog` | 수업 시트 · 예약중 | 예약 취소 확인창(1월 19일) | 23 전 (p0-rest-api-check.md 18행) | T09 | 02-requirements.md:400 |
| `cancel-b3-busy` | 수업 시트 · 예약중 | 23 처리 중 → 흐름 10 홀딩 신청으로 | 23(B3, R) → X7 DONE → 16·17 갱신 (p0-rest-api-check.md 18행) | T09, T14 | 02-requirements.md:622 먼저 취소하라고 안내 · 07-api-specification.md:242 자동 취소하지 않는다(회원이 직접 취소) |
| `sheet-b2` | 수업 시트 · 대기중 | 14 시트 · 대기중(내 대기 1번) · 대기 취소 | 14 → Mine waiting rank 1, waitingPass{count, remainingUses 4, afterBooking 3, cancelsLeft 2} (p0-rest-api-check.md 18행) | T12 | screen-flows.md:305 대기중은 순번·취소 마감·권 이름과 현재 잔여·승격 후 예상 잔여·취소 가능 잔여, 예상은 승격 보장이 아님 · 02 BKG-06(02-requirements.md:384) 대기중 → 대기 취소 · design-system.md 7절 "자동 예약되면 남는 횟수" |
| `wait-cancel-dialog` | 수업 시트 · 대기중 | 대기 취소 확인창(25) | 25 전 · 같은 B가 여전히 유효 대기인지 14로 확인 (p0-rest-api-check.md 18행) | T12 | screen-flows.md:305 25는 취소 한도·잔여와 무관하고 복구·한도 소비·취소 알림이 없다 · 02-requirements.md:599 뒤 순번이 한 칸씩 당겨짐 · README 5절 2차 워커 결정: 대기 순번을 잃으니 확인창을 둔다 |
| `wait-cancel-busy` | 수업 시트 · 대기중 | 25 처리 중 | 25 cancel_wait(B2, R) → ACCEPTED(Q) → X7 (p0-rest-api-check.md 18행) | T12, T29 | 07-api-specification.md:219 25 본인 유효 waiting만, 승격 선착은 상태 → 14·16 |
| `wait-cancel-done` | 수업 시트 · 대기중 | 대기 취소 완료 → 09·16 갱신 | X7 DONE → B · 14·16 갱신 (p0-rest-api-check.md 18행) | T12 | screen-flows.md:322 닫으면 09·16 갱신 |
| `wait-promoted` | 수업 시트 · 대기중 | 승격이 먼저(STATE_CHANGED) → 예약중으로, 23 자동 호출 없음 | 25 → STATE_CHANGED → 14(Mine confirmed, 같은 B)·16 (p0-rest-api-check.md 18행) | T29 | screen-flows.md:307 승격이 먼저면 14·16을 갱신하고 자동으로 23을 보내지 않는다 · 07-api-specification.md:227 · screen-flows.md:310 승격은 같은 예약 ID로 확정·1회 차감 |
| `sheet-b2-hold` | 수업 시트 · 대기중 | 홀딩 충돌에서 연 시트(1월 14일 필라테스 대기) | 14(L of B2) → Mine waiting rank 1, selectedPassId=P1 (p0-rest-api-check.md 18행) | T14 | 07-api-specification.md:242 L별 14로 같은 P의 충돌 일정에 먼저 취소 안내 · 07-api-specification.md:244 같은 권의 유효 대기는 회원이 선택해 25로 취소할 수 있다 |
| `past` | 지난 수업 | 지난 수업 · 2027년 1월(출석·결석·확인 전) | 16(C, 2027-01-01, 2027-01-11) → past 3건(취소 제외) (p0-rest-api-check.md 19행) | T13 | 02 MY-03(02-requirements.md:441) 출석·결석·확인 전, 취소된 예약은 나오지 않음 · screen-flows.md:323 기록 없음과 조회 실패 구분, 날짜 변경·복귀 시 해당 범위 재조회 · 결정 D17 한 달씩 |
| `past-dec` | 지난 수업 | 지난 수업 · 2026년 12월 | 16(C, 2026-12-01, 2027-01-01) → 1건 (p0-rest-api-check.md 19행) | T13 | 07-api-specification.md:27 일·주·월 이동은 범위를 새로 요청 |
| `past-nov` | 지난 수업 | 지난 수업 · 기록 없음(2026년 11월) | 16(C, 2026-11-01, 2026-12-01) → [] (p0-rest-api-check.md 19행) | T13 | screen-flows.md:323 기록 없음과 조회 실패를 구분한다 |
| `past-error` | 지난 수업 | 16 실패 → 다시 시도 | 16 → TEMPORARILY_UNAVAILABLE (p0-rest-api-check.md 19행) | T30 | screen-flows.md:323 기록 없음과 조회 실패를 구분 |
| `past-sheet` | 지난 수업 | 지난 수업 14 열람(출석, 쓴 수강권) | 14 → 지난 확정, attendance present, usedPassName (p0-rest-api-check.md 19행) | T15 | screen-flows.md:323 지난 수업도 14 열람 · 02-requirements.md:372 내 예약이 있던 지난 수업이면 그 예약에 쓴 수강권 · 07-api-specification.md:225 지난 확정도 동일, 회수권은 이름만 |

## 흐름 13 · 수업예약

[flow-13-booking.html](flow-13-booking.html) · 상태 116개

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `book-loading` | 처음 열기·조회 | 수업예약 탭 처음 열기 · 13·15 조회 중 | 09 → today 2027-01-10 → 13(C, 2027-01-10)·15(C, 2027-01-10~01-17) 조회 중 | - | 02 CLS-10(02-requirements.md:346) 처음 열면 오늘이 선택돼 있고 주 단위 · screen-flows.md:168 첫 조회는 진행 표시 · 07-api-specification.md:247·249 13·15 |
| `book-today` | 처음 열기·조회 | 오늘(1월 10일) · 주 달력 · 수업 6개 | 13(C, 2027-01-10) | T13, T21 | 02 CLS-01~08(02-requirements.md:337~344) · 02-requirements.md:520~535 버튼 상태를 위에서부터 판정 · 02-requirements.md:547 끝과 시작이 같으면 겹치지 않는다(18:00~19:00 필라테스와 19:00 저녁 요가) · screen-flows.md:288·290 |
| `pull-refresh` | 처음 열기·조회 | 당겨서 새로고침 · 13·15 다시 | 13·15 다시 | - | 02 CLS-09(02-requirements.md:345) 목록을 당겨서 새로고침 · screen-flows.md:168 새로고침은 기존 정보와 갱신 표시를 함께 |
| `day-error` | 처음 열기·조회 | 13 실패 → 목록만 다시 시도 | 13 → TEMPORARILY_UNAVAILABLE · 15 결과는 유지 | T30 | screen-flows.md:288 오류는 실패한 영역 재시도 · 07-api-specification.md:142 503 |
| `cal-error` | 처음 열기·조회 | 15 실패 → 달력 표시만 다시 시도 | 15 → TEMPORARILY_UNAVAILABLE · 13 결과는 유지 | T30 | screen-flows.md:288 오류는 실패한 영역 재시도 · screen-flows.md:286 표시 없는 날짜도 13을 연다 |
| `offline` | 처음 열기·조회 | 오프라인 · 읽어 둔 정보와 안내 | 연결 없음 · 변경은 보내지 않는다 | T30 | screen-flows.md:171 오프라인 안내와 다시 시도, 예약·대기·취소를 보내거나 연결 회복 때 자동 제출하지 않는다 |
| `access-lost` | 처음 열기·조회 | 접근 거절(ACCESS_DENIED) → 09로 센터 다시 확인 | 13·14·15·22~25 → ACCESS_DENIED(센터 연결 끊김) → 09 | T05, T28 | screen-flows.md:172 즉시 내용과 동작을 가리고 관련 조회 중단, 허용된 09로 선택 복구 · 흐름 5 access-lost와 같은 안내 |
| `day-5` | 수업 목록 | 1월 5일 · 출석한 수업 | 13(C, 2027-01-05) → action present | - | 02 CLS-03(02-requirements.md:339) 지난 날짜도 볼 수 있다 · 02-requirements.md:525 |
| `day-7` | 수업 목록 | 1월 7일 · 결석한 수업 | 13(C, 2027-01-07) → action absent | - | 02-requirements.md:525 |
| `day-9` | 수업 목록 | 1월 9일 · 출석 확인 전 | 13(C, 2027-01-09) → action unchecked | - | 02-requirements.md:364 아직 체크하지 않은 지난 예약은 예약 표시 ○ |
| `day-11` | 수업 목록 | 1월 11일 · 수업 없음 | 13(C, 2027-01-11) → [] | - | 02 CLS-04(02-requirements.md:340) "예정된 수업이 없습니다" 문구와 아이콘 |
| `day-12` | 수업 목록 | 1월 12일 · 예약중 · 시간 중복 | 13(C, 2027-01-12) | T08 | 02 BKG-04(02-requirements.md:382) 관리자가 대신 예약해도 예약중 · 02 BKG-16(02-requirements.md:394) |
| `day-13` | 수업 목록 | 1월 13일 · 예약하기 · 대기 신청 | 13(C, 2027-01-13) | T06, T08 | 02 CLS-06·08(02-requirements.md:342·344) 정원과 예약 인원, 만석이면 대기 인원 · 02 BKG-05(02-requirements.md:383) 정원이 차면 대기 신청 |
| `day-14` | 수업 목록 | 1월 14일 · 대기중(내 대기 1번) · 시간 중복 | 13(C, 2027-01-14) | T08 | 02 CLS-08(02-requirements.md:344) 내가 대기 중이면 순번도 · screen-flows.md:290 중복은 겹치는 제목 |
| `day-15` | 수업 목록 | 1월 15일 · 폐강 · 수강권 필요 | 13(C, 2027-01-15) | - | 02 BKG-07·10(02-requirements.md:385·388) 수강권 필요도 누를 수 있다 · 02-requirements.md:524 폐강 |
| `day-16` | 수업 목록 | 1월 16일 · 센터가 미노출로 둔 날 | 13(C, 2027-01-16) → [](노출 회차만) | - | 02 CLS-04(02-requirements.md:340) 미노출도 같은 문구 |
| `day-19` | 수업 목록 | 1월 19일 · 다음 주 예약중 | 13(C, 2027-01-19) | - | 02 CLS-02(02-requirements.md:338) |
| `day-26` | 수업 목록 | 1월 26일 · 오픈 전 | 13(C, 2027-01-26) | T21 | 02-requirements.md:529 카드에 오픈 일시 표시 · screen-flows.md:290 오픈 전은 일시 |
| `week-prev` | 주·월 이동 | 이전 주(1월 3일~9일) · 고른 날은 그대로 | 15(C, 2027-01-03~01-10) | - | 07-api-specification.md:27 일·주·월 이동은 범위를 새로 요청 · 02 CLS-02·03(02-requirements.md:338·339) |
| `week-next` | 주·월 이동 | 다음 주(1월 17일~23일) | 15(C, 2027-01-17~01-24) | - | 07-api-specification.md:27 |
| `week-next2` | 주·월 이동 | 그다음 주(1월 24일~30일) | 15(C, 2027-01-24~01-31) | - | 07-api-specification.md:27 |
| `month` | 주·월 이동 | 월 달력 · 1월 10일 (일) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-10) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-5` | 주·월 이동 | 월 달력 · 1월 5일 (화) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-05) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-7` | 주·월 이동 | 월 달력 · 1월 7일 (목) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-07) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-9` | 주·월 이동 | 월 달력 · 1월 9일 (토) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-09) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-11` | 주·월 이동 | 월 달력 · 1월 11일 (월) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-11) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-12` | 주·월 이동 | 월 달력 · 1월 12일 (화) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-12) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-13` | 주·월 이동 | 월 달력 · 1월 13일 (수) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-13) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-14` | 주·월 이동 | 월 달력 · 1월 14일 (목) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-14) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-15` | 주·월 이동 | 월 달력 · 1월 15일 (금) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-15) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-16` | 주·월 이동 | 월 달력 · 1월 16일 (토) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-16) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-19` | 주·월 이동 | 월 달력 · 1월 19일 (화) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-19) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-26` | 주·월 이동 | 월 달력 · 1월 26일 (화) | 15(C, 2027-01-01~02-01)·13(C, 2027-01-26) | - | 02 CLS-01·02·03(02-requirements.md:337~339) · screen-flows.md:286 주·월 전환과 지난 날짜 선택 |
| `month-marks` | 주·월 이동 | 월 달력 · 하루에 기록이 여럿(별도 가정) | 15 → 5일 [present, absent], 7일 [present, absent, confirmed], 10일 [present, confirmed, waiting], 12일 [confirmed, waiting] | T22 | 02-requirements.md:361 종류별 하나씩 최대 3개, 네 종류면 대기를 뺀다 · 07-api-specification.md:249 present·absent·confirmed·waiting 순 |
| `month-dec` | 주·월 이동 | 이전 달(2026년 12월) | 15(C, 2026-12-01~2027-01-01) → 29일 present | - | 02 CLS-03(02-requirements.md:339) · copy.md 1.4절 올해가 아니면 연도를 붙인다 |
| `month-feb` | 주·월 이동 | 다음 달(2월) · 기록 없음 | 15(C, 2027-02-01~03-01) → [] | - | screen-flows.md:286 표시 없는 날짜도 13을 연다 |
| `sheet-loading` | 수업 상세 · 예약 | 14·17 조회 중 | 14(L)·17(C) 조회 중 | - | screen-flows.md:168 필요한 값이 없으면 제출을 막는다 · 07-api-specification.md:248 14 |
| `sheet-error` | 수업 상세 · 예약 | 14 실패 → 다시 시도 | 14 → TEMPORARILY_UNAVAILABLE | T30 | screen-flows.md:171 다시 시도 · 07-api-specification.md:142 |
| `class-gone` | 수업 상세 · 예약 | 14 미노출 거절 → 목록으로 | 14(L) → ACCESS_DENIED(미노출) → 09에 C 있음 → 13 다시 | T28 | screen-flows.md:298 미노출 거절은 허용된 목록으로 · 07-api-specification.md:248 미노출은 권한 · copy.md F4-19와 같은 꼴 |
| `sheet-book` | 수업 상세 · 예약 | 예약하기 · 두 권 중 한 권만 쓸 수 있음 | 14(L) → action book, choices[P2 eligible=false PASS_TYPE_MISMATCH, P1 eligible=true afterBooking 3·cancelsLeft 2], selectedPassId P1 | T09 | 02 BKG-01·09·11·12(02-requirements.md:379·387·389·390) · 02-requirements.md:398~417 바텀시트 내용과 선택 박스 · screen-flows.md:302 종료일순, 첫 적격 권 기본 선택 · 09-member-design.md 예약 시안 질문 1 |
| `sheet-two` | 수업 상세 · 예약 | 두 권 모두 쓸 수 있음 · 종료일이 가까운 기간제가 기본 | 14(L) → choices[P2 eligible, P1 eligible], selectedPassId P2 | T09 | 02-requirements.md:416 여러 개면 종료일이 가장 가까운 수강권이 미리 선택 · 02-requirements.md:402 제한 없음 · 02-requirements.md:567 기간제는 차감과 복구가 없다 |
| `sheet-two-p1` | 수업 상세 · 예약 | 다른 권(그룹 10회권)으로 바꿈 | 14의 choices로 다시 계산(호출 없음) | T09 | design-system.md 7절 수강권 행 · 권을 바꾸면 예상 결과를 바로 다시 보인다 |
| `sheet-late` | 수업 상세 · 예약 | 취소 마감이 지난 새 예약 경고(1월 10일 18:00) | 14(L) → action book, cancelClosed=true, bookingClosed=false | T10 | 02-requirements.md:586 취소 마감이 이미 지난 수업을 예약할 때도 같은 안내 · 07-api-specification.md:268 · 09-member-design.md 예약 시안 질문 3 |
| `sheet-limit0` | 수업 상세 · 예약 | 취소 가능 횟수 0회 권으로 새 예약(별도 가정) | 14(L) → P1 eligible, cancelsLeft 0 | T10 | 02-requirements.md:586 취소 가능 횟수가 0인 수강권으로 예약하거나 대기 신청할 때 안내 · screen-flows.md:302 0회는 "⚠ 0회" · design-system.md 7절 예상 결과 상자 |
| `sheet-need` | 수업 상세 · 예약 | 수강권 필요 · 쓸 수 있는 권이 하나도 없음 | 14(L) → action need_pass, choices 모두 eligible=false PASS_TYPE_MISMATCH, selectedPassId null | T05 | 02 BKG-07·10(02-requirements.md:385·388) · 02-requirements.md:417 모두 고를 수 없고 맨 아래 버튼도 비활성 · screen-flows.md:302 |
| `sheet-need-why` | 수업 상세 · 예약 | 수강권 필요 · 네 가지 사유(별도 가정) | 14(L) → PASS_TYPE_MISMATCH·PASS_EXHAUSTED·PASS_ON_HOLD(blockedHold)·PASS_OUT_OF_PERIOD | T07, T10 | 02-requirements.md:408~414 사유별로 빨간색 부분과 문구 · 02 BKG-08(02-requirements.md:386) 기간 밖도 수강권 필요 · 07-api-specification.md:263 시작 전·홀딩 구간 |
| `sheet-nopass` | 수업 상세 · 예약 | 수강권 필요 · 보유한 수강권이 없음(별도 가정) | 14(L) → action need_pass, choices [] | - | 02-requirements.md:419 선택 박스 자리에 "보유한 수강권이 없어요" |
| `sheet-offline` | 수업 상세 · 예약 | 시트를 연 채 연결이 끊김 · 제출 막음 | 연결 없음 · 22를 보내지 않는다 | T30 | screen-flows.md:171 예약·대기·취소를 보내거나 연결 회복 때 자동 제출하지 않는다 · copy.md 1.5절 비활성 사유 |
| `book-dialog` | 예약 확정(22) | 예약 확인창 · 차감·취소 가능 횟수·취소 마감 | 제출 직전 14 갱신 → 22 전 | T09 | screen-flows.md:302 확인창은 차감 다음 줄에 취소 가능 횟수 · design-system.md 7절 확인창 예약 영향 목록 · 07-api-specification.md:267 제출 직전 14를 갱신 |
| `book-dialog-late` | 예약 확정(22) | 예약 확인창 · 취소할 수 없는 예약(마감 지남) | 22 전 · cancelClosed=true | T10 | design-system.md 7절 취소 불가면 경고 줄이 맨 앞 · 02-requirements.md:586 |
| `book-dialog-limit0` | 예약 확정(22) | 예약 확인창 · 취소 가능 0회(별도 가정) | 22 전 · cancelsLeft 0 | T10 | screen-flows.md:302 0회는 "⚠ 0회" · design-system.md 7절 |
| `book-dialog-free` | 예약 확정(22) | 예약 확인창 · 기간제(차감 없음) | 22(L, P2) 전 | T09 | screen-flows.md:302 횟수제만 1회 차감 · 02-requirements.md:402·567 |
| `book-dialog-p1` | 예약 확정(22) | 예약 확인창 · 바꾼 권(그룹 10회권) | 22(L, P1) 전 | T09 | design-system.md 7절 선택한 권 기준 |
| `book-busy` | 예약 확정(22) | 22 처리 중 | 22 book_class(L, P1, R) → 결과를 바로 받는다. TEMPORARILY_UNAVAILABLE이면 같은 R로 최대 2회 자동 재시도 | T06, T07, T19 | 07-api-specification.md:119·120 결과 즉시 반환과 자동 재시도 · 07-api-specification.md:256 22 · screen-flows.md:177 결과까지 중복 제출을 막음 · design-system.md 7절 처리 중에는 닫기·뒤로 막음 |
| `book-done` | 예약 확정(22) | 예약 완료 → 시트 닫힘, 목록·달력 갱신 | 22 → B · 13·14·15·16·17·18·28·09 갱신 → 8/8명 예약중, 13일 confirmed | T06 | 02 BKG-02·15(02-requirements.md:380·393) · screen-flows.md:311 시트를 닫고 목록 버튼을 최신 상태로 |
| `book-done-stale` | 예약 확정(22) | 예약은 완료, 다시 읽기 실패 → 조회만 | 22 → B · 13·15 → TEMPORARILY_UNAVAILABLE | T30 | screen-flows.md:180 완료를 유지하고 조회만 제공 · copy.md 1.7절·F4-33 "신청 완료 · 상태 다시 확인"과 같은 꼴 |
| `book-done-late` | 예약 확정(22) | 예약 완료 · 취소할 수 없는 예약(1월 10일 18:00) | 22 → B · 13·14·15·16·17·18·28·09 갱신 → 18:00 필라테스 confirmed | T10 | 02 BKG-02(02-requirements.md:380) · screen-flows.md:311 |
| `book-done-two` | 예약 확정(22) | 예약 완료 · 1월 13일 18:00 기초 요가 | 22(L, 고른 권) → B · 13·14·15·16·17·18·28·09 갱신 → 18:00 기초 요가 confirmed | T09 | 02 BKG-02(02-requirements.md:380) · screen-flows.md:311 |
| `sheet-booked-new` | 예약 확정(22) | 방금 예약한 수업의 상세 · 예약중 | 14(L) → Mine confirmed, usedPassName · 17 → 남은 3회 | T09 | screen-flows.md:304 |
| `book-full` | 예약 확정(22) | 마지막 자리를 놓침(CLASS_FULL) → 대기는 직접 선택 | 22 → CLASS_FULL → 13·14·16·17 갱신 → action join_waitlist | T06 | screen-flows.md:312 차감 없이 갱신 후 회원이 직접 대기를 선택 · 07-api-specification.md:138·256 · 09-member-design.md 예약 시안 질문 2 |
| `day-13-full` | 예약 확정(22) | 만석 안내를 닫은 목록 | 13 갱신 → 8/8명 join_waitlist | T06 | screen-flows.md:312 |
| `book-closed` | 예약 확정(22) | 그사이 예약 마감(BOOKING_CLOSED) | 22 → BOOKING_CLOSED → 13·14 갱신 → action booking_closed | T21, T30 | 07-api-specification.md:138 해당 날짜 13·대상 14 재조회 · screen-flows.md:180 확정 거절은 사유와 최신 상태를 보인다 |
| `book-conflict` | 예약 확정(22) | 그사이 겹치는 예약이 생김(TIME_CONFLICT) | 22 → TIME_CONFLICT → 13·14 갱신 → conflictTitles [기초 요가] | T08 | 02 BKG-16(02-requirements.md:394) · 07-api-specification.md:138·270 |
| `book-pass` | 예약 확정(22) | 고른 권을 쓸 수 없게 됨(PASS_ON_HOLD) → 다시 확인 | 22 → PASS_ON_HOLD → 14·17 갱신 → action need_pass | T07, T10 | screen-flows.md:312 권 오류는 14·17에서 다시 확인하고 임의로 권을 바꾸지 않는다 · 07-api-specification.md:139 |
| `book-already` | 예약 확정(22) | 이미 예약된 수업(STATE_CHANGED) → 예약중으로 | 22 → STATE_CHANGED → 13·14·16 갱신 → Mine confirmed | T05 | 07-api-specification.md:137 원 조회를 갱신 · 07-api-specification.md:270 같은 수업 중복은 상태 · 02 BKG-04(02-requirements.md:382) |
| `book-fail` | 예약 확정(22) | 일시 오류가 이어짐 → 다시 시도 | 22 → TEMPORARILY_UNAVAILABLE(자동 재시도 2회 포함, 효과 없음) | T30 | 07-api-specification.md:120 효과가 없다, 최대 2회 자동 재시도 · 07-api-specification.md:142 그 뒤 재시도 버튼과 지연 |
| `book-checking` | 예약 결과 확인(X8) | 응답 유실 → X8로 결과 확인 중 | X8 get_command_result(book_class, R, null, {L, P1}) | T19 | 07-api-specification.md:120 응답 유실은 X8로 먼저 확인, 회원의 UNKNOWN은 원 주체와 권한이 확인될 때만 같은 R로 · 07-api-specification.md:112 X8 · screen-flows.md:177 결과 확인 중까지 중복 제출 막음 |
| `book-unknown` | 예약 결과 확인(X8) | 결과를 아직 모름 → 결과 확인만 | X8 → 응답 없음 · 간격을 늘려 같은 조회 반복 | T19 | screen-flows.md:178·179 X8 유실은 X8로 확인, 알 수 없는 결과는 보류 · copy.md F4-28·F8-27과 같은 꼴 |
| `day-13-unknown` | 예약 결과 확인(X8) | 결과를 모른 채 시트를 닫은 목록 · 그 수업 잠금 | R 보관 · 22 재전송 없음 | T19 | screen-flows.md:177 다른 입구·재탭·화면 복귀 모두 중복 제출을 막는다, 창을 닫아도 취소로 간주하지 않는다 |
| `book-denied` | 예약 결과 확인(X8) | X8 접근 거절 → 확인 중단, 09로 | X8 → ACCESS_DENIED · 확인과 재전송 중단 → 09 | T19, T28 | screen-flows.md:179 접근 거절은 확인과 재전송을 중단하고 허용된 09로 · 07-api-specification.md:125 22~25는 현재 등록이 있어야 한다 · copy.md F4-29·30과 같은 꼴 |
| `sheet-wait` | 대기 신청(24) | 대기 신청 시트 · 지금은 차감 없음 | 14(L) → action join_waitlist, waitingCount 2, choices[P2 불가, P1] | T08 | 02 BKG-05(02-requirements.md:383) · 02-requirements.md:401 자리가 나면 자동으로 예약되고 횟수가 차감된다 · screen-flows.md:302 24는 지금 차감 없이 빈자리 발생 시 자동 확정 |
| `wait-dialog` | 대기 신청(24) | 대기 확인창 | 제출 직전 14 갱신 → 24 전 | T08 | design-system.md 7절 확인창 대기 신청 영향 목록 · 07-api-specification.md:272 대기 시 자동 확정과 차감을 안내 |
| `wait-busy` | 대기 신청(24) | 24 처리 중 | 24 join_waitlist(L, P1, R) → 결과를 바로 받는다 | T08, T19 | 07-api-specification.md:258 24 |
| `wait-done` | 대기 신청(24) | 대기 신청 완료 → 대기중과 내 순번 | 24 → B(waiting) · 13·14·15·16 갱신 → 13일 waiting | T08 | 02 BKG-06(02-requirements.md:384) 버튼이 대기중으로 · 07-api-specification.md:272 차감·알림 없이 순번을 부여 |
| `wait-checking` | 대기 신청(24) | 응답 유실 → X8로 결과 확인 중 | X8(join_waitlist, R, null, {L, P1}) | T19 | 07-api-specification.md:120 |
| `full-wait-dialog` | 대기 신청(24) | 대기 확인창 · 마지막 자리를 놓친 수업 | 제출 직전 14 갱신 → 24 전 | T08 | design-system.md 7절 확인창 대기 신청 영향 목록 · 07-api-specification.md:272 대기 시 자동 확정과 차감을 안내 |
| `full-wait-busy` | 대기 신청(24) | 24 처리 중 · 마지막 자리를 놓친 수업 | 24 join_waitlist(L, P1, R) → 결과를 바로 받는다 | T08, T19 | 07-api-specification.md:258 24 |
| `full-wait-done` | 대기 신청(24) | 대기 신청 완료 → 대기중과 내 순번 · 마지막 자리를 놓친 수업 | 24 → B(waiting) · 13·14·15·16 갱신 → 13일 waiting | T08 | 02 BKG-06(02-requirements.md:384) 버튼이 대기중으로 · 07-api-specification.md:272 차감·알림 없이 순번을 부여 |
| `sheet-waiting-new` | 대기 신청(24) | 방금 신청한 대기의 상세 · 내 대기 3번 | 14(L) → Mine waiting rank 3, waitingPass | T12 | screen-flows.md:305 |
| `wait-new-dialog` | 대기 신청(24) | 방금 신청한 대기 취소 확인창 | 25 전 · 14로 같은 대기인지 확인 | T12 | screen-flows.md:305 25는 취소 한도와 무관하고 복구가 없다 |
| `wait-new-done` | 대기 신청(24) | 방금 신청한 대기 취소 완료 → 처음 목록 | 25 → B · 13·14·15·16 갱신 → 13일 표시 없음 | T12 | screen-flows.md:311 |
| `wait-closed` | 대기 신청(24) | 그사이 대기가 마감됨(WAITLIST_CLOSED) | 24 → WAITLIST_CLOSED → 13·14·16 갱신 → action waitlist_closed | T21 | screen-flows.md:312 24 거절은 13·14·16으로 빈자리와 대기 마감을 확인 · 02-requirements.md:540 대기 정원이 찼거나 취소 마감이 지남 |
| `wait-seat` | 대기 신청(24) | 그사이 자리가 남(STATE_CHANGED) → 예약은 직접 선택 | 24 → STATE_CHANGED(만석 미만) → 13·14·16 갱신 → action book | T08 | 07-api-specification.md:258 만석 미만은 상태 · 07-api-specification.md:138 자동으로 대기나 다른 권을 선택하지 않는다 |
| `sheet-waiting` | 대기중(25) | 대기중 상세 · 내 대기 1번 | 14(L) → Mine waiting rank 1, waitingPass{remainingUses 4, afterBooking 3, cancelsLeft 2} | T12 | 02 BKG-06(02-requirements.md:384) · screen-flows.md:305 순번·취소 마감·권 이름과 잔여·예상 잔여 · 07-api-specification.md:266 |
| `wait-cancel-dialog` | 대기중(25) | 대기 취소 확인창 | 25 전 · 14로 같은 대기인지 확인 | T12 | screen-flows.md:305 25는 취소 한도와 무관하고 복구가 없다 · 02-requirements.md:599 뒤 순번이 당겨짐 |
| `wait-cancel-busy` | 대기중(25) | 25 처리 중 | 25 cancel_wait(B, R) | T12, T29 | 07-api-specification.md:259 승격 선착은 상태 |
| `wait-cancel-done` | 대기중(25) | 대기 취소 완료 → 겹치던 수업도 풀림 | 25 → B · 13·14·15·16 갱신 → 14일 표시 없음 | T12 | screen-flows.md:311 · 02-requirements.md:541 먼저 잡아 둔 예약이나 대기를 취소하면 다른 수업을 할 수 있다 |
| `wait-cancel-checking` | 대기중(25) | 응답 유실 → X8로 결과 확인 중 | X8(cancel_wait, R, null, {B}) | T19 | 07-api-specification.md:120 |
| `wait-promoted` | 대기중(25) | 승격이 먼저(STATE_CHANGED) → 예약중, 23 자동 호출 없음 | 25 → STATE_CHANGED → 14(Mine confirmed, 같은 B)·16 갱신 | T29 | screen-flows.md:307 승격이 먼저면 14·16을 갱신하고 자동으로 23을 보내지 않는다 · 07-api-specification.md:267 |
| `promoted` | 대기중(25) | 새로고침에서 자동 예약 확인 · 대기중 → 예약중 | 앞사람 23 → 승격(같은 B, 차감 1회) → 13·15 다시 → 14일 confirmed | T09, T27, T29 | 02 BKG-14(02-requirements.md:392) · screen-flows.md:310 같은 예약 ID로 확정 · 09-member-design.md 예약 시안 질문 4 |
| `wait-ended` | 대기중(25) | 취소 마감까지 자리가 없음 → 대기 종료(오늘이 1월 14일인 별도 가정) | 1월 14일 16:00 대기 종료(expired) → 13·15 다시 → action waitlist_closed, 14일 표시 없음 | T21 | 02-requirements.md:598 취소 마감 시각이 되면 남은 대기는 모두 끝나고 알림이 간다 · 02-requirements.md:540 취소 마감이 지나 대기할 수 없으면 대기 마감 · screen-flows.md:309 취소 마감이 먼저면 대기는 종료 · 09-member-design.md 예약 시안 질문 3 |
| `sheet-promoted` | 대기중(25) | 자동 예약된 수업의 상세 · 남은 3회 | 14(L) → Mine confirmed · 17 → 남은 3회·취소 가능 2회 | T29 | 02-requirements.md:597 자동 예약 후는 일반 예약과 같다 |
| `sheet-booked` | 예약중(23) | 예약중 상세 · 예약취소 | 14(L) → Mine confirmed, choices [], usedPassName, cancelBlock null · 17 → 남은 4회·취소 가능 2회 | T09 | 02 BKG-03(02-requirements.md:381) · screen-flows.md:304 선택 박스 대신 사용 권, 17로 잔여와 한도 · 07-api-specification.md:265 |
| `sheet-booked-19` | 예약중(23) | 예약중 상세(1월 19일) | 14(L) → Mine confirmed | T09 | screen-flows.md:304 |
| `sheet-booked-closed` | 예약중(23) | 취소할 수 없는 예약 · 취소 마감 지남 | 14(L) → cancelClosed=true, cancelBlock CANCEL_CLOSED | T09, T21 | 02 BKG-13(02-requirements.md:391) · 07-api-specification.md:268 cancelBlock으로 23을 비활성화하고 이유를 표시 |
| `cancel-dialog` | 예약중(23) | 예약 취소 확인창 · 복구와 취소 가능 횟수 | 제출 직전 14 갱신 → 23 전 | T09 | 02-requirements.md:400 "횟수 1회가 복구돼요"·"취소 가능 횟수가 1회 줄어요" · design-system.md 7절 취소 확정은 위험 버튼 |
| `cancel-new-dialog` | 예약중(23) | 방금 한 예약의 취소 확인창 · 3회 → 4회 | 23 전 · 14 갱신 | T09 | design-system.md 7절 확인창 예약 취소 영향 목록 |
| `cancel-new-done` | 예약중(23) | 방금 한 예약 취소 완료 → 처음 목록 | 23 → B · 13·14·15·16·17·18·28·09 갱신 → 7/8명 book, 13일 표시 없음 | T09 | screen-flows.md:311 |
| `cancel-norebook` | 예약중(23) | 예약 취소 확인창 · 예약 마감이 지나 다시 예약할 수 없음(별도 가정) | 14(L) → bookingClosed=true, cancelClosed=false, canRebook=false | T09 | 02-requirements.md:400 예약 마감이 이미 지난 수업이면 "취소하면 다시 예약할 수 없어요" · 02-requirements.md:604 예약 마감이 취소 마감보다 이른 센터 · 09-member-design.md 예약 시안 질문 3 |
| `cancel-busy` | 예약중(23) | 23 처리 중 | 23 cancel_booking(B1, R) | T09, T21 | 07-api-specification.md:257 23 · 07-api-specification.md:272 취소 마감 미만이며 취소 잔여가 있어야 한다 |
| `cancel-done` | 예약중(23) | 예약 취소 완료 → 예약하기로, 12일 표시 없음 | 23 → B1 · 13·14·15·16·17·18·28·09 갱신 → 6/8명, 남은 5회·취소 가능 1회 | T09 | 02 BKG-03·15(02-requirements.md:381·393) · screen-flows.md:311 |
| `cancel-done-full` | 예약중(23) | 취소 뒤 자리가 대기자에게 넘어감 → 대기 신청(별도 가정) | 23 → 승격 → 13 갱신 → 8/8명 join_waitlist | T09, T27 | 02 BKG-03(02-requirements.md:381) 정원이 다시 차면 대기 신청 · screen-flows.md:311 |
| `cancel-limit` | 예약중(23) | 취소 가능 횟수가 남지 않음(CANCEL_LIMIT_EXCEEDED) | 23 → CANCEL_LIMIT_EXCEEDED → 13·14·16·17 → cancelBlock CANCEL_LIMIT_EXCEEDED | T09 | 02 BKG-13(02-requirements.md:391) · screen-flows.md:312 이유를 갱신 |
| `cancel-closed` | 예약중(23) | 그사이 취소 마감이 지남(CANCEL_CLOSED) | 23 → CANCEL_CLOSED → 13·14·16·17 → cancelBlock CANCEL_CLOSED | T21 | 07-api-specification.md:140·257 · 02-requirements.md:560 |
| `cancel-checking` | 예약중(23) | 응답 유실 → X8로 결과 확인 중 | X8(cancel_booking, R, null, {B1}) | T19 | 07-api-specification.md:120 |
| `sheet-present` | 수업 상세 · 읽기 전용 | 출석한 수업 | 14(L) → 지난 본인 확정, attendance present, usedPassName | T15 | 02-requirements.md:372 내 예약이 있던 지난 수업이면 그 예약에 쓴 수강권도 함께 · 02-requirements.md:525 시작한 내 예약은 출석·결석·확인 전 · 07-api-specification.md:265 지난 회수권은 이름만 |
| `sheet-absent` | 수업 상세 · 읽기 전용 | 결석한 수업 | 14(L) → 지난 본인 확정, attendance absent, usedPassName | T15 | 02-requirements.md:372 내 예약이 있던 지난 수업이면 그 예약에 쓴 수강권도 함께 · 02-requirements.md:525 시작한 내 예약은 출석·결석·확인 전 · 07-api-specification.md:265 지난 회수권은 이름만 |
| `sheet-unchecked` | 수업 상세 · 읽기 전용 | 출석 확인 전 | 14(L) → 지난 본인 확정, attendance null, usedPassName | T15 | 02-requirements.md:372 내 예약이 있던 지난 수업이면 그 예약에 쓴 수강권도 함께 · 02-requirements.md:525 시작한 내 예약은 출석·결석·확인 전 · 07-api-specification.md:265 지난 회수권은 이름만 |
| `view-finished` | 수업 상세 · 읽기 전용 | 종료(내 예약 없음) | 14(L) → action finished, choices는 있어도 신청하지 않음 | - | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:526 |
| `view-closed` | 수업 상세 · 읽기 전용 | 예약 마감 | 14(L) → action booking_closed, choices는 있어도 신청하지 않음 | - | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:530 |
| `view-conflict` | 수업 상세 · 읽기 전용 | 시간 중복(저녁 요가) | 14(L) → action conflict, choices는 있어도 신청하지 않음 | T08 | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:531 겹치는 수업 이름 |
| `view-waitclosed` | 수업 상세 · 읽기 전용 | 대기 마감 | 14(L) → action waitlist_closed, choices는 있어도 신청하지 않음 | - | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:532·540 |
| `view-conflict-12` | 수업 상세 · 읽기 전용 | 시간 중복(기초 요가) | 14(L) → action conflict, choices는 있어도 신청하지 않음 | T08 | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 |
| `view-conflict-14` | 수업 상세 · 읽기 전용 | 시간 중복(대기 중인 필라테스) | 14(L) → action conflict, choices는 있어도 신청하지 않음 | T08 | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:548 예약과 대기 사이도 겹칠 수 없다 |
| `view-cancelled` | 수업 상세 · 읽기 전용 | 폐강 | 14(L) → action cancelled, choices는 있어도 신청하지 않음 | - | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:524 · screen-flows.md:298 폐강·지난 상태를 구분 |
| `view-notopen` | 수업 상세 · 읽기 전용 | 오픈 전 | 14(L) → action not_open, choices는 있어도 신청하지 않음 | T21 | 02 CLS-11(02-requirements.md:347·371) 누를 수 없는 표시가 나온 수업도 상세를 볼 수 있고 예약 버튼은 없다 · 07-api-specification.md:261 카드 판정 순서, 카드 상세는 항상 열 수 있다 · 02-requirements.md:529 · 02-requirements.md:371 다음 주에 열리는 수업의 설명을 미리 읽을 수 있다 |

## 흐름 14 · 정지한 센터

[flow-14-suspended.html](flow-14-suspended.html) · 상태 78개 · **작성 완료, 독립 검증 전**(2026-12-22)

호출과 응답은 [07 11.1절](../../backend/07-api-specification.md#suspended-center)과 [12.2절(Q-62)](../../backend/07-api-specification.md#draft-q62)의 **구현 전 초안**에 [2026-12-22 사용자 결정](../../foundation/02-requirements.md#suspended-center)을 더한 기대값이다. 초안이 바뀌면 이 표도 다시 맞춘다. 문서 근거의 줄 번호는 main `c847559`를 합친 뒤 이 브랜치의 줄이다(07은 `c847559`와 같다). 계약 시험 번호는 가까운 기존 사례이며, 정지 전용 사례 번호는 아직 없다.

| 상태 id | 묶음 | 상태 | 호출과 응답 | 사례 | 문서 근거 |
|---|---|---|---|---|---|
| `return-loading` | 허용 동작이 바뀜 | 앱 복귀·당겨서 새로 읽기 · 09로 허용 동작 다시 확인 중 | 09 list_my_centers 다시 → 응답 대기 · 보던 화면(17)은 읽어 둔 값 | T28 | 02 APP-05(02-requirements.md:454·458) 정지됐거나 다시 운영한다는 사실은 알리지 않고 할 수 없는 일을 기능별로 안내한다. 다른 센터는 평소대로 · 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 · 07-api-specification.md:653 복귀·센터 전환 시 회원은 허용 동작을 다시 읽고 서버는 요청마다 대상 C를 확인한다 |
| `book-list` | 허용 동작이 바뀜 | 정지되기 전에 읽어 둔 수업예약 화면(1월 13일) | 13·15는 정지 전 응답 · 09 canBook=true(읽어 둔 값) | - | 07-api-specification.md:778 원래 가능한 동작을 정지로 막을 때는 409 STATE_CHANGED, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 혼동하지 않는다 · 흐름 13 day-13과 같은 값 |
| `book-sheet` | 허용 동작이 바뀜 | 예약 상세 시트(정지 전 14 응답) | 14(L)·17(C) 정지 전 응답 → action book, P1 eligible | - | 흐름 13 sheet-book과 같은 시트 |
| `book-dialog` | 허용 동작이 바뀜 | 예약 확인창 | 22 전 · 제출 직전 14 갱신(가정: 갱신이 정지보다 먼저 끝남) | - | 흐름 13 book-dialog와 같은 확인창 · 07-api-specification.md:778 원래 가능한 동작을 정지로 막을 때는 409 STATE_CHANGED, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 혼동하지 않는다 |
| `book-busy` | 허용 동작이 바뀜 | 22 처리 중 | 22 book_class(L, P1, R) → 응답 대기 | T19 | 07-api-specification.md:778 원래 가능한 동작을 정지로 막을 때는 409 STATE_CHANGED, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 혼동하지 않는다 · 07-api-specification.md:778 조회와 변경 접수 때, 같은 C 잠금 후 실행 직전에 다시 검사한다 |
| `found-change` | 허용 동작이 바뀜 | 예약(22)이 STATE_CHANGED로 거절됨 → 09를 다시 읽고 수업예약이 닫힘 | 22 → 409 STATE_CHANGED → 09 → canBrowseClasses=false, canBook=false → 13·15 중단, 16·17 다시 | T19 | 07-api-specification.md:778 원래 가능한 동작을 정지로 막을 때는 409 STATE_CHANGED, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 혼동하지 않는다 · 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 · 07-api-specification.md:778 정지가 먼저 확정되면 후속 금지 업무의 효과·성공 기록은 없다 |
| `pass-tab` | 탭별 모습 | 수강권 탭 · 본인 수강권은 평소와 같음 | 09 → 가상센터 canManageHolds=false 등 · 17 list_passes(C) → passes=[P1,P2] | T12 | 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 07-api-specification.md:657 회원은 본인 기록 조회와 23·25 허용, 06·22·24 등은 차단(11.1절) · 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 흐름 10 pass-tab과 같은 카드 |
| `pass-tab-2` | 탭별 모습 | 수강권 탭 · 카드 2/2(1개월 자유권) | 17 → P2 unlimited | T12 | 07-api-specification.md:657 회원은 본인 기록 조회와 23·25 허용, 06·22·24 등은 차단(11.1절) · 흐름 10 pass-tab-2와 같은 카드 |
| `pass-detail` | 탭별 모습 | 수강권 상세 · 사용 내역은 보이고 홀딩 신청은 막힘 | 17·18 get_pass_history(P1) → 그대로 · canManageHolds=false → 19 create_hold는 보내지 않는다 | T12 | 07-api-specification.md:776 U51 권한표 회원 행: 새 등록·예약·대기·홀딩과 일반 수업 탐색 차단 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 흐름 10 pass-detail과 같은 화면 |
| `pass-tab-hold` | 탭별 모습 | 예정된 홀딩이 있음 · 홀딩 취소 막힘(별도 가정) | 17 → P1 endsOn 2027-04-05, holds [scheduled 2027-01-25~2027-01-29], manageableHolds 1건 · canManageHolds=false → 20 cancel_hold는 보내지 않는다 | T14 | 07-api-specification.md:776 U51 권한표 회원 행: 새 등록·예약·대기·홀딩과 일반 수업 탐색 차단 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 흐름 10 pass-tab-hold와 같은 카드 |
| `pass-tab-holding` | 탭별 모습 | 진행 중인 홀딩이 있음 · 지금 끝내기 막힘(별도 가정) | 17 → P1 status 홀딩 중, holds [active 2027-01-08~2027-01-12] · canManageHolds=false → 21 end_hold는 보내지 않는다 | T14 | 07-api-specification.md:776 U51 권한표 회원 행: 새 등록·예약·대기·홀딩과 일반 수업 탐색 차단 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 흐름 10 hold-active와 같은 카드 |
| `class-tab` | 탭별 모습 | 수업예약 탭 · 새 예약을 받지 않음, 이미 한 예약은 마이페이지로 | 09 → canBrowseClasses=false, canBook=false → 13·15는 부르지 않는다 · 16 upcoming 4건 → 마이페이지 안내 | T13 | 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 |
| `class-tab-none` | 탭별 모습 | 수업예약 탭 · 예정된 예약·대기가 없음 | 09 → canBrowseClasses=false → 13은 부르지 않는다 · 16 upcoming → [] | T13 | 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 |
| `notice-tab` | 탭별 모습 | 공지사항 탭 · 닫힘 | 09 → canReadAnnouncements=false → 26 list_announcements·27은 부르지 않는다 | T28 | 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 · screen-flows.md:205 09에서 공지 열람을 허용할 때만 27로 |
| `my` | 탭별 모습 | 마이페이지 · 본인 일정과 지난 수업은 그대로 | X2, 09 → today=2027-01-10 → 16(C, 2027-01-10, 9999-12-31) → upcoming 4건 | T13 | 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 07-api-specification.md:657 회원은 본인 기록 조회와 23·25 허용, 06·22·24 등은 차단(11.1절) · 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 흐름 12 my와 같은 화면 |
| `past` | 탭별 모습 | 지난 수업 · 2027년 1월 | 16(C, 2027-01-01, 2027-01-11) → past 3건 | T13 | 07-api-specification.md:657 회원은 본인 기록 조회와 23·25 허용, 06·22·24 등은 차단(11.1절) · 02 MY-03(02-requirements.md:441) · 흐름 12 past와 같은 화면 |
| `past-sheet` | 탭별 모습 | 지난 수업 14 열람(출석, 쓴 수강권) | 14(L) → 지난 본인 확정, attendance present, usedPassName, canCancelBooking=false | T15 | 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false · 흐름 12 past-sheet와 같은 시트 |
| `inbox` | 탭별 모습 | 알림 내역 · 28은 그대로 | 28 list_notifications(C=가상센터) → announcement(G1)·pass_issued(P2) 읽지 않음 | T18 | 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false · 흐름 11 inbox-notice와 같은 목록 |
| `inbox-notice-closed` | 탭별 모습 | 공지 알림을 눌렀지만 공지는 닫힘 | 09 → canReadAnnouncements=false → 27 get_announcement(G1)는 부르지 않는다 · 읽음 처리 없음(가정) | T18 | 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 · screen-flows.md:205 공지 등록 알림은 09에서 공지 열람을 허용할 때만 해당 27로 |
| `set-home` | 탭별 모습 | 설정 · 계정 설정은 평소와 같고 센터 관리만 이 흐름으로 | 새 조회 없음 | - | 07-api-specification.md:807 정지 중에도 서비스 전체 탈퇴는 허용한다(제안) · 흐름 7 set-home과 같은 목록 |
| `sheet-b1` | 본인 예약 취소(23) | 14 시트 · 예약중(1월 12일 기초 요가) · 예약취소는 열림 | 14 get_class_options(L) → Mine confirmed, canCancelBooking=true, choices=[], canRebook=false, cancelBlock null · 17로 잔여·취소 가능 | T09, T12 | 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false · 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 흐름 12 sheet-b1과 같은 시트 |
| `cancel-dialog` | 본인 예약 취소(23) | 예약 취소 확인창 · 다시 예약할 수 없음을 알림 | 23 전 · 제출 직전 14 갱신 → canCancelBooking=true, canRebook=false | T09 | 02-requirements.md:400 "횟수 1회가 복구돼요"·"취소 가능 횟수가 1회 줄어요" · 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false · design-system.md 7절 예약 취소 확인창은 위험 버튼 |
| `cancel-busy` | 본인 예약 취소(23) | 23 처리 중 | 23 cancel_booking(B1, R) → 결과를 바로 받는다 | T09, T19, T21 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · design-system.md 7절 처리 중에는 시트 닫기·뒤로 막음 |
| `cancel-done` | 본인 예약 취소(23) | 예약 취소 완료 → 시트 닫힘, 09·16·17 갱신 | 23 → B1 · 09·16·17 갱신(14는 권한이 사라져 다시 부르지 않는다) → 남은 5회·취소 가능 1회 | T09 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 07-api-specification.md:781 취소 후 권한이 사라진 14를 재호출해 성공을 판정하지 않는다 · 07-api-specification.md:812 정지 중 취소로 난 빈자리는 승격하지 않고 보존 |
| `sheet-b0` | 본인 예약 취소(23) | 취소 마감 지남 · 예약취소 비활성 | 14 → cancelClosed=true, cancelBlock=CANCEL_CLOSED, canCancelBooking=false | T09, T21 | 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false · 02 BKG-13(02-requirements.md:391) · 흐름 12 sheet-b0와 같은 시트 |
| `cancel-closed` | 본인 예약 취소(23) | 그사이 취소 마감이 지남(CANCEL_CLOSED) | 23 → CANCEL_CLOSED → 09·16·17·14 → cancelBlock CANCEL_CLOSED | T21 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 흐름 13 cancel-closed와 같은 시트 |
| `cancel-limit` | 본인 예약 취소(23) | 취소 가능 횟수 소진(CANCEL_LIMIT_EXCEEDED) | 23 → CANCEL_LIMIT_EXCEEDED → 14(cancelBlock=CANCEL_LIMIT_EXCEEDED, canCancelBooking=false)·17(cancelsLeft 0) | T09 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 02 BKG-13(02-requirements.md:391) · 흐름 12 cancel-limit과 같은 시트 |
| `cancel-checking` | 본인 예약 취소(23) | 응답 유실 → X8로 결과 확인 중 | X8(cancel_booking, R, null, {B1}) · 정지 중에도 허용된 본인 X8 | T19 | 07-api-specification.md:947 정지 중에도 결과 확인은 조회다. 회원 X8은 23·25에 C 생략, input {bookingId} · 흐름 13 cancel-checking과 같은 시트 |
| `cancel-unknown` | 본인 예약 취소(23) | 결과를 아직 모름 → 결과 확인만 | X8 → 응답 없음 · 간격을 늘려 같은 조회 반복 · 23 재전송 없음 | T19 | screen-flows.md:178·179 X8 유실은 X8로 확인, 알 수 없는 결과는 보류 · 흐름 13 book-unknown과 같은 꼴 |
| `my-unknown` | 본인 예약 취소(23) | 결과를 모른 채 시트를 닫은 마이페이지 · 그 일정 잠금 | R 보관 · 23 재전송 없음 | T19 | screen-flows.md:177 다른 입구·재탭·화면 복귀 모두 중복 제출을 막는다, 창을 닫아도 취소로 간주하지 않는다 · 흐름 13 day-13-unknown과 같은 꼴 |
| `sheet-b2` | 본인 대기 취소(25) | 14 시트 · 대기중(내 대기 1번) · 지금은 자동 예약되지 않음을 알림 | 14 → Mine waiting rank 1, canCancelWait=true, waitingPass{remainingUses 4, afterBooking 3, cancelsLeft 2} · 09 canBook=false | T12 | 02-requirements.md:907 빈자리가 나도 대기 순서를 유지하고 자동 예약이 없다. 자동 예약되지 않는다는 점과 취소 마감에 끝난다는 점을 이유 없이 알린다 · 07-api-specification.md:812~814 정지 중 승격 0건, 취소 마감 정각부터 대기 종료, 복구 거래에서 취소 마감 전 회차만 순서대로 재검사 · 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false · 02-requirements.md:599 회원은 센터 정지 중에도 아직 마감되지 않은 본인 대기를 취소할 수 있다 · 흐름 12 sheet-b2와 같은 시트 |
| `wait-cancel-dialog` | 본인 대기 취소(25) | 대기 취소 확인창 | 25 전 · 14로 같은 대기인지 확인 → canCancelWait=true | T12 | screen-flows.md:305 25는 취소 한도·잔여와 무관하고 복구·한도 소비·취소 알림이 없다 · 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 |
| `wait-cancel-busy` | 본인 대기 취소(25) | 25 처리 중 | 25 cancel_wait(B2, R) → 결과를 바로 받는다 | T12, T29 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 07-api-specification.md:781 이미 승격·종료 등 상태가 달라지면 STATE_CHANGED |
| `wait-cancel-done` | 본인 대기 취소(25) | 대기 취소 완료 → 09·16 갱신 | 25 → B2 · 09·16·17 갱신 · 차감·복구·한도 사용 없음 | T12 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 02-requirements.md:599 뒤 순번이 한 칸씩 당겨짐 |
| `wait-cancel-ended` | 본인 대기 취소(25) | 취소하려는 사이 취소 마감으로 대기가 끝남(STATE_CHANGED) | 25 → STATE_CHANGED → 09·16 → B2 없음(expired/deadline), upcoming=[B3] | T21, T29 | 07-api-specification.md:781 23·25 재사용: CANCEL_CLOSED·CANCEL_LIMIT_EXCEEDED, 상태가 달라지면 STATE_CHANGED. 성공·경합 뒤 09·16·17 갱신 · 07-api-specification.md:812~814 정지 중 승격 0건, 취소 마감 정각부터 대기 종료, 복구 거래에서 취소 마감 전 회차만 순서대로 재검사 · 02-requirements.md:907 빈자리가 나도 대기 순서를 유지하고 자동 예약이 없다. 자동 예약되지 않는다는 점과 취소 마감에 끝난다는 점을 이유 없이 알린다 |
| `wait-ended` | 본인 대기 취소(25) | 정지 중 취소 마감이 됨 → 대기 종료(오늘이 1월 14일 16:00 뒤인 별도 가정) | S2 마감 정리 → B2 expired/deadline·wait_ended 1건 → 복귀 때 09·16 다시 → upcoming=[B3] | T21 | 02-requirements.md:907 빈자리가 나도 대기 순서를 유지하고 자동 예약이 없다. 자동 예약되지 않는다는 점과 취소 마감에 끝난다는 점을 이유 없이 알린다 · 07-api-specification.md:812~814 정지 중 승격 0건, 취소 마감 정각부터 대기 종료, 복구 거래에서 취소 마감 전 회차만 순서대로 재검사 · 02-requirements.md:598 취소 마감 시각이 되면 남은 대기는 모두 끝나고 알림이 간다 |
| `inbox-wait-ended` | 본인 대기 취소(25) | 알림 내역 · 대기 종료 알림(별도 가정) | 28 → wait_ended(B2)·announcement(G1)·pass_issued(P2) 읽지 않음 | T18, T21 | 02-requirements.md:907 빈자리가 나도 대기 순서를 유지하고 자동 예약이 없다. 자동 예약되지 않는다는 점과 취소 마감에 끝난다는 점을 이유 없이 알린다 · screen-flows.md:203 09에서 수업 탐색이 제한되면 본인 일정 16으로 이동한다 |
| `menu` | 센터 전환 | 센터 선택 목록 · 두 센터가 똑같이 보임 | 09 active 행(허용 동작은 목록에 표시하지 않는다) | T28 | 07-api-specification.md:800 09 active 행의 canBrowseClasses·canReadAnnouncements·canBook·canManageHolds·canDisconnect, requests 행의 canCancelRequest·canDeleteRequest(제안). 정지라는 표현·사유·CenterState를 넣지 않는다 · 02-requirements.md:905 회원에게 정지 표현·사유, 다시 운영한다는 사실은 보내지 않고 할 수 없는 일을 그 자리에서 기능별로 안내한다 · 흐름 5 menu와 같은 목록 |
| `other-loading` | 센터 전환 | 한빛센터로 전환 직후 · 허용 동작과 17 다시 읽기 | 09 → 한빛센터 모두 허용 · 17·28(한빛센터) 조회 중 | T28 | 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 · screen-flows.md:188 이름을 즉시 바꾸고 이전 내용은 비운다 · 흐름 5 switching과 같은 화면 |
| `other-home` | 센터 전환 | 한빛센터 · 평소대로 이용 | 17(한빛센터) → 두 배열 빈 값 | T28 | 02 APP-05(02-requirements.md:454·458) 정지됐거나 다시 운영한다는 사실은 알리지 않고 할 수 없는 일을 기능별로 안내한다. 다른 센터는 평소대로 · 흐름 5 switched와 같은 화면 |
| `menu-other` | 센터 전환 | 한빛센터에서 연 센터 선택 목록 | 09 active 행 | T28 | 07-api-specification.md:780 13·26·27은 닫고 14는 본인 확정·유효 대기가 있는 L만, canCancelBooking·canCancelWait, choices=[]·canRebook=false |
| `switch-back` | 센터 전환 | 정지한 센터로 전환 직후 · 허용 동작과 17 다시 읽기 | 09 → 가상센터 허용 동작 다시 · 17·28(가상센터) 조회 중 | T28 | 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 |
| `search` | 센터 검색·신청 | 센터 검색 · 정지한 센터도 똑같이 보임 | 05 search_centers(null) → 각 행에 canRequestJoin · 도담센터 false, 가상센터(active) false, 한빛센터(active) false | T02 | 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · 02-requirements.md:213 정지한 센터도 검색과 상세에 남긴다 · 흐름 4 search와 같은 화면 |
| `detail-sus` | 센터 검색·신청 | 새 등록을 받지 않는 센터 상세(신청 없음) · 센터 등록 막힘 | 05 항목 → status none, canRequestJoin=false · 06은 보내지 않는다 | T02 | 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · 02-requirements.md:213 지금은 새 등록을 받지 않아요(확정 문구) · 흐름 4 detail과 같은 화면 |
| `detail-mine` | 센터 검색·신청 | 등록한 센터 상세 · 이미 등록됨 | 05 항목 → status active, canRequestJoin=false | T02 | 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · 흐름 4 detail-active와 같은 화면 |
| `detail-rejected` | 센터 검색·신청 | 거절된 센터 상세 · 새 등록을 받지 않음(푸른센터도 정지인 별도 가정) | 05 항목 → status rejected, canRequestJoin=false · 06은 보내지 않는다 | T25 | 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · screen-flows.md:156 재신청은 05 상세에서 가능 여부를 확인한다 · 흐름 4 detail-rejected와 같은 화면 |
| `apply-detail` | 센터 검색·신청 | 신청이 열려 있던 때 읽어 둔 도담센터 상세(별도 가정) | 05 항목 → status none, canRequestJoin=true(읽어 둔 값) | - | 흐름 4 detail과 같은 화면 |
| `apply-consent` | 센터 검색·신청 | 정보 제공 동의 시트 · 동의함 | T3 동의 → 06 전 | T24 | 흐름 4 consent-checked와 같은 시트 |
| `apply-busy` | 센터 검색·신청 | 06 처리 중 | 06 request_join(C, T3, R) → 응답 대기 | T19 | 07-api-specification.md:778 원래 가능한 동작을 정지로 막을 때는 409 STATE_CHANGED, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 혼동하지 않는다 |
| `apply-rejected` | 센터 검색·신청 | 등록 신청이 STATE_CHANGED로 거절됨 → 05·09 다시 읽음 | 06 → 409 STATE_CHANGED → 05·09 → 도담센터 status none, canRequestJoin=false | T02, T19 | 07-api-specification.md:778 원래 가능한 동작을 정지로 막을 때는 409 STATE_CHANGED, 회원은 09·05로 허용 동작을 다시 읽는다. 권한 상실과 혼동하지 않는다 · 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · screen-flows.md:154 도중에 신청이 막히면 05·09를 갱신하고 동의 선택을 지운다. 자동 제출하지 않는다 |
| `mgmt` | 센터 관리 | 센터 관리 · 연결 끊기·신청 취소·지우기는 평소대로(새봄·푸른센터도 정지인 별도 가정) | 09 → active=[가상센터 canDisconnect=true, 한빛센터], requests=[새봄센터 pending canCancelRequest=true, 푸른센터 rejected canDeleteRequest=true] | T02, T25 | 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · 흐름 8 mgmt와 같은 화면 |
| `reorder` | 센터 관리 | 순서 바꾸기 · 가상센터 자리는 그대로(두 곳이라 바꿀 순서 없음) | 10 전 · 09 active 순서 [가상센터(정지됨), 한빛센터] | - | 07-api-specification.md:779 전체 센터 순서(10)처럼 여러 C가 섞이는 입력은 정지 C의 위치를 바꾸지 않는 범위만 허용하는 안이다 · 흐름 8 reorder와 같은 화면 |
| `reorder-3` | 센터 관리 | 순서 바꾸기 · 등록 센터 세 곳(별도 가정) · 나머지끼리만 바꿈 | 10 전 · 09 active 순서 [가상센터(정지됨), 한빛센터, 새봄센터] | - | 07-api-specification.md:779 전체 센터 순서(10)처럼 여러 C가 섞이는 입력은 정지 C의 위치를 바꾸지 않는 범위만 허용하는 안이다 |
| `reorder-3-moved` | 센터 관리 | 새봄센터를 위로 옮김 · 저장할 수 있음 | 10 reorder_centers 전 · 새 순서 [가상센터, 새봄센터, 한빛센터](정지 C는 1번 그대로) | - | 07-api-specification.md:779 전체 센터 순서(10)처럼 여러 C가 섞이는 입력은 정지 C의 위치를 바꾸지 않는 범위만 허용하는 안이다 · 흐름 8 reorder-moved와 같은 화면 |
| `dc-loading` | 센터 연결 끊기(11·12) | 연결 끊기 · 11 미리보기 조회 중 | 11 preview_disconnect(C=가상센터) 조회 중 | T16 | 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · 흐름 8 dc-loading과 같은 확인창 |
| `dc-dialog` | 센터 연결 끊기(11·12) | 연결 끊기 확인창 · 다시 신청할 수 없음을 먼저 알림 | 11 → cancel 2·endWait 1·keep 1, refundUses 2 · canRequestAgain=false(초안에 없는 우리 제안) | T16 | 02-requirements.md:683~688 끊을 때 처리와 확인 팝업 · 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · 07-api-specification.md:219 11 반환 · 흐름 8 dc-dialog와 같은 글 |
| `dc-busy` | 센터 연결 끊기(11·12) | 12 처리 중 | 12 disconnect_center(C=가상센터, R) → 응답 대기 | T16, T19 | 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · 07-api-specification.md:220 실행 시 active와 마감 재검사 · 02-requirements.md:907 연결 끊기로 빈자리가 나도 자동 예약(승격)은 없다 |
| `dc-checking` | 센터 연결 끊기(11·12) | 응답 유실 → X8로 결과 확인 중 | X8(disconnect_center, R, C, {}) → 응답 대기 | T19 | 07-api-specification.md:220 유실은 X8로 확인하고 결과가 있으면 등록 없이 DONE · screen-flows.md:178 응답 유실은 X8에서 먼저 원 동작·R을 대조 · 흐름 8 dc-checking과 같은 화면 |
| `dc-unknown` | 센터 연결 끊기(11·12) | 결과를 아직 모름 → 다시 보내지 않고 확인만 | X8 → UNKNOWN · 12 재전송 없음 | T19 | screen-flows.md:179 UNKNOWN은 미실행 증거가 아니다 · 흐름 8 dc-unknown과 같은 화면 |
| `dc-done` | 센터 연결 끊기(11·12) | 가상센터 연결 끊음 → 선택 센터가 한빛센터로 | 12 OK → 캐시 제거 · 09 active=[한빛센터] · 28 | T16 | 02-requirements.md:687 센터 선택 목록과 센터 관리 목록에서 사라진다 · screen-flows.md:224 완료 후 캐시 제거와 09·28 · 흐름 8 dc-done과 같은 화면 |
| `set-left` | 센터 연결 끊기(11·12) | 연결을 끊은 뒤의 설정 | 새 조회 없음 | - | 07-api-specification.md:807 정지 중에도 서비스 전체 탈퇴는 허용한다(제안) · 흐름 7 set-home과 같은 목록 |
| `other-left` | 센터 연결 끊기(11·12) | 연결을 끊은 뒤의 홈 · 한빛센터만 남음 | 09 active=[한빛센터] → 17·28(한빛센터) | T16 | screen-flows.md:188 선택이 사라졌으면 남은 첫 센터 |
| `search-left` | 센터 연결 끊기(11·12) | 연결을 끊은 뒤의 센터 검색 · 가상센터는 그대로 나옴 | 05 search_centers(null) → 가상센터 status none, canRequestJoin=false | T02 | 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · 02-requirements.md:213 정지한 센터도 검색과 상세에 남긴다 · 흐름 4 search와 같은 화면 |
| `detail-left` | 센터 연결 끊기(11·12) | 연결을 끊은 가상센터 상세 · 새 등록을 받지 않음 | 05 항목 → status none, canRequestJoin=false · 06은 보내지 않는다 | T02, T16 | 07-api-specification.md:796·798 05 행의 canRequestJoin=false면 "지금은 새 등록을 받지 않아요", 동의·신청·재신청을 열지 않는다. active·pending 표시가 먼저다 · 02-requirements.md:213 지금은 새 등록을 받지 않아요(확정 문구) |
| `req-cancel-dialog` | 신청 카드(07·08) | 승인 대기 신청 취소 확인창(07) | 07 cancel_join(C,J) 전 · 09 canCancelRequest=true, canRequestAgain=false(초안에 없는 우리 제안) | T02, T24 | 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · 02 CTR-08(02-requirements.md:193) · 흐름 8 req-cancel-dialog와 같은 확인창 |
| `req-cancel-busy` | 신청 카드(07·08) | 07 처리 중 | 07(C,J,R) → 응답 대기 | T02 | 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · 07-api-specification.md:215 본인 pending만, 승인 선착은 상태 · 흐름 8 req-cancel-busy와 같은 화면 |
| `req-cancel-done` | 신청 카드(07·08) | 신청 취소 완료(새봄센터 카드 사라짐) | 07 OK → 09 requests=[푸른센터 rejected] | T24 | 07-api-specification.md:222 07·08은 해당 신청과 동의를 지운다 |
| `rej-delete-busy` | 신청 카드(07·08) | 거절 카드 지우기 08 처리 중(확인창 없음) | 08 delete_rejected_join(C,J,R) → 응답 대기 · 09 canDeleteRequest=true | T25 | 02-requirements.md:906 회원은 본인 기록 조회, 확정 예약·유효 대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절 카드 지우기를 할 수 있다. 새 등록·재신청·예약·대기·홀딩, 수업 목록과 공지는 할 수 없다 · 2026-12-22 사용자 결정으로 허용. 07-api-specification.md:776·800 초안은 아직 차단(false)이라 백엔드에 변경을 요청한다 · screen-flows.md:156 거절은 확인창 없이 바로 지운다(08) · 흐름 8 rej-delete-busy와 같은 화면 |
| `rej-delete-done` | 신청 카드(07·08) | 거절 카드 지움(푸른센터 카드 사라짐) | 08 OK → 09 requests=[새봄센터 pending] | T25 | screen-flows.md:156 삭제해도 별개 알림은 유지한다 |
| `unknown` | 정보를 모름·오프라인 | 허용 동작을 확인하지 못함 → 변경 보류 | 09 → TEMPORARILY_UNAVAILABLE · 16은 읽어 둔 값 · 23·25는 보내지 않는다 | T30 | 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 · screen-flows.md:151 09 실패는 재시도만, 빈 성공으로 바꾸지 않는다 |
| `unknown-sheet` | 정보를 모름·오프라인 | 확인하지 못한 동안의 수업 시트 · 예약취소 보류 | 14는 읽어 둔 값 · 23 보류 | T30 | 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 |
| `offline` | 정보를 모름·오프라인 | 오프라인 · 읽어 둔 본인 기록과 안내 | 연결 없음 · 변경은 보내지 않는다 · 연결되면 09부터 다시 | T30 | screen-flows.md:171 오프라인 안내와 다시 시도, 예약·대기·취소를 보내거나 연결 회복 때 자동 제출하지 않는다 · 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 |
| `offline-sheet` | 정보를 모름·오프라인 | 오프라인에서 연 수업 시트 · 예약취소 막음 | 14는 읽어 둔 값 · 23을 보내지 않는다 | T30 | screen-flows.md:171 · 흐름 13 sheet-offline과 같은 꼴 |
| `resumed-class` | 복구된 뒤 | 수업예약이 다시 열림 · 막혔던 예약은 그대로 예약 전 | 13(C, 2027-01-13)·15 다시 → 10:00 필라테스 7/8명 action book(found-change에서 거절된 22는 다시 보내지 않았다) | - | 07-api-specification.md:782 진입·전환·복귀 때 허용 동작과 목록을 다시 읽는다. 허용 여부를 모르면 변경을 보류한다. 막혔던 요청을 자동 실행하지 않는다 · screen-flows.md:177 확정한 동작 하나에 R 하나 |
| `resumed-wait-promoted` | 복구된 뒤 | 대기가 예약으로 바뀜(복구 때 빈자리를 채움) | 복구 거래에서 B2 승격(같은 B, 차감 1회, promoted 1건) → 09·16 → B2 confirmed · 17 → 남은 3회 | T27, T29 | 02-requirements.md:908 복구하면 취소 마감 전인 수업만 남은 대기 순서대로 자격을 다시 확인해 빈자리를 채운다 · 07-api-specification.md:812~814 정지 중 승격 0건, 취소 마감 정각부터 대기 종료, 복구 거래에서 취소 마감 전 회차만 순서대로 재검사 · 02-requirements.md:597 자동 예약 후는 일반 예약과 같다 |
| `resumed-promoted-sheet` | 복구된 뒤 | 자동 예약된 수업의 시트 · 남은 3회 | 14(L) → Mine confirmed · 17 → 남은 3회·취소 가능 2회 | T29 | 02-requirements.md:908 복구하면 취소 마감 전인 수업만 남은 대기 순서대로 자격을 다시 확인해 빈자리를 채운다 · 흐름 13 sheet-promoted와 같은 시트 |
| `resumed-wait-ended` | 복구된 뒤 | 대기가 끝남(복구 때 자격을 다시 확인해 탈락 또는 취소 마감 지남) | 복구 거래 → B2 expired(ineligible 또는 deadline)·wait_ended 1건 → 09·16 → upcoming에 B2 없음 | T21, T27 | 02-requirements.md:908 복구하면 취소 마감 전인 수업만 남은 대기 순서대로 자격을 다시 확인해 빈자리를 채운다 · 07-api-specification.md:812~814 정지 중 승격 0건, 취소 마감 정각부터 대기 종료, 복구 거래에서 취소 마감 전 회차만 순서대로 재검사 · 02-requirements.md:596 자격 재확인에서 탈락하면 대기 종료 알림 |
| `resumed-wait-kept` | 복구된 뒤 | 대기가 그대로임(빈자리 없음) · 자동 예약이 다시 이어짐 | 복구 거래 → 빈자리 없음 → B2 waiting rank 1 그대로 → 09·16 | T12 | 02-requirements.md:908 복구하면 취소 마감 전인 수업만 남은 대기 순서대로 자격을 다시 확인해 빈자리를 채운다 · 07-api-specification.md:812~814 정지 중 승격 0건, 취소 마감 정각부터 대기 종료, 복구 거래에서 취소 마감 전 회차만 순서대로 재검사 |

합계 485개 상태(흐름 1~6 123개, 흐름 7~12 168개, 흐름 13 116개, 흐름 14 78개).
