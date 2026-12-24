# 회원 앱 시작부터 첫 센터까지 · 화면별 요청·응답 대조표

> **2026-12-22 계약 인계** · 아래 표는 현행 계약으로 고쳤다. “전환 전” 기록 문단과 일부 JSON 예시의 RPC 이름만 전환 전 것이다. 실제 호출에는 [생성한 회원 클라이언트와 HTTP 예시](../../contracts/README.md)와 [07의 전송 규칙](../backend/07-api-specification.md#wire)을 적용한다. X1 뒤 저장된 갱신 토큰이 있을 때만 A5를 호출하며, 로그인·갱신 성공 뒤 02의 `registered`와 09의 `active`·`requests`·`globalUnread`·`today`를 읽는다. 로그아웃은 E1 한 번이며 신청·취소·삭제(06~08)는 결과를 바로 돌려준다. 이 세 변경의 응답 유실은 X8로 확인한다. [계정 전체 탈퇴 34](screen-flows.md#exit)는 X8을 쓰지 않는다. Q·X7·PENDING, E2~5, 별도 33과 옛 인증 서버 GET은 사용하지 않는다. 읽음 29·30과 X2(알림 설정 값 포함)·31은 구현됐다. 생성 클라이언트의 서버 시험과 아래 화면 실측은 구분한다.

[02 요구사항](../foundation/02-requirements.md) · [01 인증](../foundation/01-tech-stack.md) · [07 전송 규칙](../backend/07-api-specification.md#wire) · [8단계](../plan/stages/08-backend.md) · [9단계](../plan/stages/09-member-design.md)

**설계 초안**이다. 아래 행의 응답·표시·다음 행동은 모두 기대값이다. 실측 열의 ‘전’은 API와 화면 모두 미실측이라는 뜻이다. [회원 앱 화면과 이동 흐름](screen-flows.md)과 문서상 대조를 마쳤으며 디자인 방향은 아직 정하지 않았다. 뒤로 가기는 미결 절차를 보존하도록 제안한 화면 동작이다.

- 공개는 로그인 전, 임시는 인증 후 가입 판정 전 또는 미완료, 회원은 완료된 본인이다. S는 해당 계정 U의 검증된 세션이다. ‘없음’은 선택 센터 없음, C는 검색·신청 대상, 활성 C는 등록 확인 후 선택한 센터다. N(회원 귀속)은 서버가 확인한다.
- 표는 앱 표기로 성공 data를 축약한다. R은 의사마다 다른 UUID, J는 신청 ID, F는 알림 ID다. 전송 전 목적·단계와 원 U·S를 보호하고 변경에는 원 입력·동작·C·R을 보존한다. 비밀번호와 OTP는 저장하지 않는다.
- 모든 행에서 로딩과 빈 성공을 구분한다. APP-02·03·05에 따라 일시 장애는 재시도를 안내하고 429는 허용 시점까지 기다린다. 오프라인에서는 변경을 보내거나 재연결 시 자동 제출하지 않는다. 전송 뒤 유실은 아래 복구가 우선이다. 앱 복귀는 미결 복구가 우선이다. 로그인 전에는 OS 권한창·설정에서 돌아와도 09·28·32 등 회원 호출을 하지 않는다. 미결 해소와 회원 확인 후 허용된 09·28과 보던 화면의 원 조회를 갱신한다. 당김에도 갱신한다. U·S·센터·화면·인자가 바뀌거나 같은 조건이라도 최신 요청이 아닌 과거 결과는 버린다.

## 시작과 로그인

[07 인증·종료](../backend/07-api-specification.md#auth)의 세션 복구가 일반 화면 이동보다 우선한다. 아래 표는 현행 [세션 확인](screen-flows.md#state)과 [로그아웃 E1](screen-flows.md#exit)을 따른다. 표의 임시 종료·회원 종료는 모두 이번 세션의 E1 한 번이며 회원은 32 결과부터 확정한다. 토큰 없는 A5, 전용 GET, 세션 교체와 E2~4는 표 아래 **전환 전 기록**에만 남긴다.

| 화면·요구 ID | 계정·세션·센터 / 목적·단계 | 입력 → 응답 예 | 예상 표시·다음 화면과 호출 | 금지 | 뒤로·복귀 | 실측 |
|---|---|---|---|---|---|---|
| 시작 APP-01·SET-13~14 | 전체·S 미확인·없음 / 기동 | X1(ios) → 최소 10, 최신 12 | 빌드 9 차단·스토어, 10~11 업데이트 안내 후, 12 이상은 바로 세션 복원(갱신 토큰이 있을 때만 A5) | 미달 시 진입 | 뒤로 우회 차단, 복귀 X1 | 전 |
| 버전 오류 APP-01~03 | 전체·S 미확인·없음 / 조회 중 | X1(android) → 행 없음 또는 단절 | 일시 오류·재시도 X1 | 최소값 추정·A5 진행 | 시작 유지, 연결 후 재조회 | 전 |
| 로그인 입구 AUTH-01~02·10 | 공개·S 없음·없음 / 미결 없음 | 저장된 갱신 토큰 없음 → 호출 없음 | 번호·암호 입력, A3 또는 가입 W·찾기 01 | 자동 회원 진입 | 뒤로 앱 이탈, 재기동 X1 | 전 |
| 로그인 AUTH-08·10~11 | 일반·기존 또는 새 S·없음 / 심사 계정 포함 | A3(시험 번호,암호) 또는 저장된 갱신 토큰으로 A5 → Login, 02() → true | 09로 센터 판정. A3 실패 확정은 통합 오류 후 재입력, LOGIN_LOCKED는 남은 시간 대기 또는 비밀번호 찾기 | 번호·암호별 실패 노출, 저장값만으로 허용 | 입력 취소는 로그인, 재시작 A5→02 | 전 |
| 미완료 AUTH-03·08·10 | 미완료·S·없음 / 일반 로그인·복원 | 02() → false 또는 SIGNUP_INCOMPLETE 확인 | 가입 미완료 안내, 임시 종료 후 가입 W | 03 직행·09·32 | 종료 의사 보존, E1 완료 후 약관 | 전 |
| 세션 차단 AUTH-10·APP-02 | 일반 회원·원 S·전체 / 미결 없음 | 02 등 → SESSION_INVALID | 업무·표시 차단, A5로 한 번 갱신해 그 결과도 SESSION_INVALID이고 같은 U·S일 때만 해당 기기 정리·로그인 | 02 반복·자동 32·종료 호출 | 뒤로 차단, 불명은 자료 유지·복구 대기 | 전 |
| 교체·종료 AUTH-10·SET-15 | 본인·직전 S·전체 / 미결 | 저장한 종료 의사로 E1 재전송 → OK 또는 SESSION_INVALID | E1 완료 뒤 로컬 정리·로그인 | 다른 S 종료·E1 완료 전 다음 인증 | 취소·재시작도 기존 절차 우선 | 전 |

**전환 전 소멸 확인 기록** · 일반 소멸 확인은 원 JWT가 있을 때만 격리된 A5 GET을 한 번 보낸다. Auth 4xx 원문에서 버전에 맞는 code 또는 error_code가 session_not_found 또는 user_not_found이고 적용 직전에도 같은 U·S와 미결 부재가 확인돼야 정리한다. 원 JWT 없이 로컬 로그인만 있거나 서버 판정이 다르면 보류한다. 단순 만료는 같은 S로 갱신 후 재검사한다. 전환 중에는 직전 인증과 실제 U·S를 비교하고 동일 S 유지가 확인되면 종료를 생략한다. 귀속 불명은 운영 확인으로 넘긴다.

## 가입과 비밀번호 찾기

**전환 전 종료 기록** · **임시 종료**는 미완료·관리자 임시 S의 E1 → E3 → E4다. **회원 종료**는 원 S의 32 결과부터 확정하고 E1 → 33(V 또는 실제 미등록 null, 별도 R) → E3 → E4다. 33 유실은 종료 대상 JWT와 원 R·V로 E2를 확인한다. removed=true면 E3, 미반영이고 S가 유효하면 같은 R·V로 33을 재시도한다. 다른 S의 R 충돌(REQUEST_CONFLICT)일 때만 새 R로 33을 보낸다. 삭제 성공 전에는 E3를 미룬다. E3 유실도 E4에서 서명 확인증으로 absent=true를 확인한 뒤에만 해당 로컬 자료를 지운다. false면 같은 S로 삭제 여부를 확인하고 E3를 재시도한다. 오프라인·귀속 불명·검증 실패는 보류한다. 다른 폰을 종료하지 않는다.

| 화면·요구 ID | 계정·세션·센터 / 목적·단계 | 입력 → 응답 예 | 예상 표시·다음 화면과 호출 | 금지 | 뒤로·복귀 | 실측 |
|---|---|---|---|---|---|---|
| 가입 약관 AUTH-05 | 공개·무세션·없음 / 가입 전 | W(service), W(privacy) → T1,T2 | 각 원문을 앱 안 웹페이지(W HTML)로 표시·필수 동의 후 입력 | 하나라도 누락·불일치 시 진행 | 로그인으로, 재개 시 현행 W | 전 |
| 가입 입력 AUTH-03~06 | 공개·무세션·없음 / 발송 전 | 시험 번호·암호 확인·이름·생일·성별, 01(phone) → false 또는 true | false만 A1(sign_in), true는 기가입 안내·로그인 | 만 14세 미만·필수값 오류 제출, 기가입 발송 | 약관으로, 재시작 W | 전 |
| 문자 AUTH-03·07·09 | 공개→임시 S·없음 / 가입 또는 찾기 | A1(가입 sign_in, 찾기 reset) → OK, A2(6자리,같은 목적) → Login | 다시 받기까지 남은 초·재발송(유효 3분·재요청 60초 분리, 유효 시간 카운트다운 없음), 성공 시 02. 오류는 오입력·만료·시도 초과(새 인증번호)·발송 제한(허용 시점까지 대기) 안내 | 60초 내 재발송·오류 시 A4 | 인증 전 취소는 입력, 재시작은 목적별 첫 단계. S 발급 불명은 보류 | 전 |
| 가입 확인 AUTH-03~06 | 임시 S·없음 / A2 직후 정상 진행 | 02() → false, A4(입력 암호) → OK | 03 전송. 미완료 재가입만 같은 비밀번호도 성공 처리(PASSWORD_REUSED 없음) | 02 실패를 false로 간주 | 중단 시 아래 복구, 암호 폐기 | 전 |
| 가입 완료 AUTH-03~05 | 임시 S·없음 / A4 확인 후 | 03(프로필,[T1,T2],R1) → N | 로그인 유지·09. TERMS_CHANGED는 W 재동의, REAUTH_REQUIRED는 재인증 | 동의 재사용·같은 R에 다른 입력 | 확정 후 09, 유실은 02 | 전 |
| 번호 선점 AUTH-03·06 | 가입 S·없음 / 03 거절 | 03 → STATE_CHANGED | 같은 S로 02 재확인. 복귀안은 true면 기가입 안내·회원 종료 후 로그인, false면 임시 입력 폐기·임시 종료 후 W부터 | 기존 정보 덮어쓰기·A4·03 반복·09 직행 | 판정 불명은 보류, 종료 중 복귀는 E1 완료까지 | 전 |
| 기가입 AUTH-06·10 | 회원 S·없음 / 가입 03 미시도 | A2 직후 또는 복원 02 → true | 기가입 안내·회원 종료 후 로그인 | A4·03·09·32 | 뒤로 우회 금지, 복귀 E1 완료까지 | 전 |
| 가입 유실 AUTH-03·10 | 회원 S·없음 / 03 전송 후 불명 | A5→02 → true | 완료 확인·09 | 03 반복·X8 대체 | 뒤로도 전송 기록 유지, 복귀 02 | 전 |
| 가입 재개 AUTH-03~05·10 | 미완료 S·없음 / 03 전 또는 유실 뒤 재시작 | A5→02 → false | 임시 입력 폐기·임시 종료 후 W→입력→문자 | A4·03 자동 반복 | E1 완료까지 대기, 약관부터 | 전 |
| 역할 거절 AUTH-03·09 | 관리자 임시 S·없음 / 인증 직후 | 02 → ACCESS_DENIED | 가입·찾기 차단, 임시 종료 후 로그인 | 33·A4·03·회원 진입 | 종료 확인까지 유지 | 전 |
| 찾기 번호 AUTH-09 | 공개·무세션·없음 / 발송 전·중 | 01 → true면 A1(reset), 01 false 또는 발송 중 미가입 확정 | 성공은 문자로, 미가입 안내 후 가입 W | 미가입 발송·없는 S 종료·장애를 미가입 처리 | 로그인으로, 다시 01 | 전 |
| 찾기 인증 AUTH-09 | 임시 S·없음 / A2 뒤 | 02 → false | 임시 종료 후 미가입 안내·가입 W | A4·09 | E1 완료 후 이동 | 전 |
| 새 암호 AUTH-09·10 | 회원 S·없음 / A4 미시도·재입력 | 02 → true, A4 → PASSWORD_REUSED 또는 OK | 거절은 다른 암호 입력, 성공 기록 후 이 폰 유지·09 | 같은 암호 성공 처리 | 복원 A5→02 true면 미시도·재입력은 입력으로, 성공 확인은 09 | 전 |
| 찾기 유실 AUTH-09·10 | 회원 S·없음 / A4 결과 불명 | A5→02 → true | E1 완료 후 찾기 01부터 문자 재인증 | A4 자동 반복·09·32 | 뒤로도 미결 유지, 복귀 종료 우선 | 전 |

가입·찾기 목적을 A2 전에 보호하고 성공한 U·S에 묶는다. 가입 03은 전송 직전에 전송 중으로, 찾기 A4는 전송 전에 결과 불명으로 기록한다. 목적·단계·세션을 검증하지 못하면 보류한다. 01은 하이픈 없이 010 뒤 8자리를 보내고 서버도 같은 꼴로 저장하고 응답한다. 암호는 8자 이상 대·소문자·숫자·특수문자와 확인 일치, 나이는 서버 한국 날짜로 14세 당일부터 허용한다. W는 종류별 current.json과 같은 사이트의 버전 HTML을 읽어 주소·kind·version·effective_at·term_id를 대조한다. 시각·버전 오류 또는 전송 실패면 동의를 막고 W부터 다시 읽는다.

## 센터 검색과 신청 결과

[센터 계약](../backend/07-api-specification.md#center) · [접수·오류](../backend/07-api-specification.md#command) · [알림·기기](../backend/07-api-specification.md#push)

**CTR-02~05** · [검색·신청 계약](../backend/07-api-specification.md#draft-discovery)의 필드·오류는 구현됐다(V24 발급 기준 검색과 미발급 센터 신청 거절, V25 `canRequestJoin`과 정지). 아래 검색·상세는 최고 관리자 발급 뒤 자동 노출을 적용한다. 09의 신청 취소·카드 삭제는 신청 상태가 맞으면 정지한 센터에서도 연다(2026-12-22 사용자 결정). 회원 응답·오류·화면에 운영 정지 표현과 사유를 싣지 않는다.

| 화면·요구 ID | 계정·세션·센터 / 목적·단계 | 입력 → 응답 예 | 예상 표시·다음 화면과 호출 | 금지 | 뒤로·복귀 | 실측 |
|---|---|---|---|---|---|---|
| 센터 없음 CTR-01·HOME-03 | 회원 S·없음 / 첫 조회 | 09() → active=[],requests=[],globalUnread=false,today=한국 날짜 | 탭 없이 설정·알림 28(null)·검색 05 | 승인 전 13·17·26 | 뒤로 앱 이탈, 복귀 09·28 | 전 |
| 조회 오류 APP-02~03 | 회원 S·없음 / 목록 대기 | 09 또는 05 → 시간 초과 | 로딩 후 오류·재시도, ACCESS_DENIED는 허용 범위만 | 빈 성공 처리·권한 우회 | 이전 허용 화면, 복귀 시 허용 조회만 | 전 |
| 검색 CTR-02~04·09 | 회원 S·없음 또는 활성 C / 조회 | 05 전체·부분 일치 → 발급 전 제외, 발급 후 정지해도 포함 | 이름·C순, 빈 성공은 검색어 변경, 선택 시 상세 | 빈 결과를 장애로 표시·이전 검색 덮어쓰기 | 닫기는 원 입구로, 복귀 09·28·05 후 첫 승인 반영 | 전 |
| 상세 CTR-04~06 | 회원 S·대상 C / 선택 | 05 항목 → none 또는 rejected, canRequestJoin=true | 이름·주소·전화 연결·운영 시간·소개, 등록 선택 시 W | active·pending 중복 신청·비공개 수업 표시 | 목록으로, 복귀 09·28·05, 대상 소멸 시 검색으로 | 전 |
| 등록 불가 CTR-02~05 | 회원 S·대상 C / 상세·동의 중 변경 | 05의 none·rejected, canRequestJoin=false 또는 06에서 미발급 ACCESS_DENIED·등록 제한 STATE_CHANGED 뒤 05·09 갱신 | 기본 정보와 “지금은 새 등록을 받지 않아요”. 미발급·사라진 C는 상세 닫기 | 동의·신청·재신청, 기존 카드 삭제 추정 | 05·09 재조회, 허용되면 다시 선택·동의 | 전 |
| 제공 동의 CTR-05 | 회원 S·대상 C / 신청 전 | W(center_share) → T3 | C에 이름·전화번호·생일·성별 제공 동의 후 06(동의 시트가 확인 단계, 별도 확인창 없음) | 미동의·원문 불일치 제출 | 상세로, 재신청도 W부터 | 전 |
| 신청 처리 CTR-05·APP-02 | 회원 원 S·대상 C / 전송 | 신청 가능 확인 후 06(C,T3,R2) → J | 성공 후 05·09 갱신, 응답 유실은 X8 | 승인 추정·연타·새 R | 원 요청 결과부터 확인 | 전 |
| 결과 확인 CTR-05·APP-05 | 회원 원 S·대상 C / 응답 유실 | X8(request_join,R2,C,{termId:T3}) | 성공 참조와 현재 05·09를 구분해 대조한다 | 등록 제한 안내만으로 이전 신청 실패 추정·06 중복 제출 | 복귀 후 원 요청 확인 | 전 |
| 결과 미기록 CTR-05·APP-02 | 회원 S·대상 C / 원 요청 확인 | X8(request_join,R2,C,{termId:T3}) → UNKNOWN | 원 주체·현재 권한 확인 및 복구 허용 시에만 누른 지 10분 안에 같은 R2·입력으로 06, 지났으면 기록을 지우고 05·09, 등록 제한 시 자동 제출 금지 | 새 R·다른 입력·관리자 UNKNOWN 재전송 | 불명은 보류, 복귀 원 요청 대조 | 전 |
| 접근 거절 CTR-05~06 | 회원 S·대상 C / 결과 확인 | X8 → ACCESS_DENIED | 확인 중단·허용된 09로 복귀 | X8 반복·다른 계정 조회·재전송 | 해당 범위 닫기, 복귀 권한 재판정 | 전 |
| 신청 거절 CTR-05 | 회원 S·대상 C / 업무 실패 | TERMS_CHANGED 또는 STATE_CHANGED | W 재동의 또는 09·05 갱신, REQUEST_CONFLICT는 원 요청 대조 | 관리자 거절 카드 추정·자동 제출 | 상세로, 새 의사만 새 R | 전 |
| 신청 완료 CTR-05~06 | 회원 S·대상 C / 실행 확정 | 06 → J 또는 X8 → DONE(result=J) | 신청 완료·05와 09 갱신 후 검색 목록 복귀, 실패는 완료 유지·최신 정보 재조회만 | 승인 추정·06 반복 | 목록으로, 복귀 조회만 | 전 |
| 승인 대기 CTR-05~06·08 | 회원 S·대상 C / 업무 저장 뒤 | 09.requests → J,pending | 승인 대기 카드·상세 버튼, 검색 유지, 취소가 허용되고 확인한 경우에만 07(C,J,R3) | 06 반복·승인 전 해당 C 업무 | 신청 카드로, 당김·복귀 09·28, 취소 경합도 09 | 전 |
| 거절 카드 CTR-07·SET-12 | 회원 S·대상 C / 관리자 거절 | 09.requests → J,rejected | 거절됨·28, 허용된 삭제 08(C,J,R4) 또는 05에서 신청 가능 확인 후 W→새 06 | 재신청 성공 전 기존 카드 임의 종료 | active가 있으면 기존 선택 유지·센터 관리 카드로, 0곳만 센터 없음 카드로. 복귀 09·28 | 전 |
| 첫 승인 CTR-06~07·HOME-01~08·PASS-01 | 회원 S·첫 활성 C / 당김·복귀 | 09 → active=[C,…], 기존 선택 없음 | 표시순 첫 C 선택·고정 상단과 네 탭, 수강권 17(C)·알림 28(C) | 푸시만으로 진입·발급 추정 | 탭 복귀 09·17·28 | 전 |
| 전환 HOME-05~09·APP-05 | 회원 S·활성 C→다른 활성 센터 / 변경 | 09 → 직접 선택 가능, 추가 승인만으로는 기존 선택 유지, 17 → 두 배열 빈 값 | 탭·설정 유지, 해당 센터 내용·28 갱신, 빈 권 안내 | 이전 센터 응답 적용·추가 승인 자동 전환 | 접근 상실 시 캐시 제거·09로 복구 | 전 |
| 전역 내역 CTR-07·HOME-10·NTF-01~05 | 회원 S·없음 또는 활성 C / 내역 탭 | 28(null 또는 C) → registration·disconnected | 승인 알림을 직접 열고 09로 해당 C가 active임을 확인한 경우만 해당 홈·17·28, 거절·해제·이미 해제된 승인은 전환 없이 내역, 전역 읽음은 29(null,F,R5)→28·09이며 실패·유실해도 X8로 확인하지 않는다 | 알림으로 권한 부여·내역을 푸시로 재표시 | 이전 허용 화면, 복귀 09·28 | 전 |
| 첫 권한 NTF-06~07 | 회원 S·전체 / 센터 가입 신청 직후 첫 안내(첫 실행·로그인 직후에는 묻지 않음)·등록 | OS 권한 거절 또는 허용 | 거절해도 이용·이력 유지, 미결 해소 후 권한 허용·회원 U·최종 유효 S 확정·토큰 확보 시에만 최초 32(reset=true,R6) | 인증 미결 등록·수신 보장 | 설정 안내, 로그인 전 복귀는 회원 호출 금지, 회원 복귀는 09·28 후 등록 조건 확인 | 전 |

- 07(`cancel_join`)·08(`delete_rejected_join`)은 각각 별도 R로 보내고 성공 시 `{}`를 바로 받는다. 유실 시 [일반 변경 복구](screen-flows.md#state)에 따라 X8에 원 동작·R·C와 `input:{joinRequestId:J}`를 보낸다. 직접 성공 또는 X8의 `DONE` 확인 후 09를 다시 읽는다. 삭제로 J 참조가 사라진 06의 성공도 `result={}`일 수 있다. 읽음(29·30)은 이 복구를 쓰지 않고, 결과와 상관없이 끝나면 28·09를 갱신한다.
- [관리자](../backend/07-api-specification.md#admin)는 별도 계정·유효 권한으로 X3·35를 확인하고 36(C,J,new,review,null,null,true,별도 R) 또는 37(C,J,별도 R)을 실행한다. 승인 후 X4(C,J)와 회원 09를 대조한다. 회원 앱은 관리자 호출을 하지 않는다.
- 28은 생성 후 30일 미만 본인 건이다. C 생략(RPC null)은 모든 센터의 전역 내역만, 활성 C 지정은 해당 일반 내역도 포함한다. 09.globalUnread와 active별 hasUnread를 분리해 받고, 상단 종의 점은 선택 센터 hasUnread와 globalUnread 중 하나라도 참이면 표시한다(2026-12-17 결정).
- 위 등록 조건 아래 32끼리 및 인증 전환·종료와 직렬화한다. 32 유실은 원 S의 X8(register_device,R6,null,{token,platform,reset})부터 확인한다. 종료 중 재등록을 막는다. 동일 토큰·U·S·기기 ID와 표시 기록이 남은 복귀만 E7 후 32(reset=false), 변경·유실 시 이전 E7 없이 32(reset=true)로 새 등록한다.

## 복사해 대조할 가상 JSON

아래 배열은 시험 자료다. 각 항목의 input과 response만 분리해서 비교한다. X1·01·06·28과 X8은 Spring REST 메서드·경로와 응답이다. 나머지는 전환 전 api RPC 이름·POST 인자·단일 jsonb 예시이며 실제 전송은 [07의 REST 대응표](../backend/07-api-specification.md#id-map)를 따른다. SDK 바깥 data/error, 헤더와 인증 자료는 생략했다. 앱에서는 중첩 키까지 camelCase로 바꾸고 열거값과 operation은 유지한다. 03은 평평한 프로필과 service·privacy 순서의 ID, 06은 별개 R과 center_share ID를 쓴다. X8은 원 R과 C를 `input` 바깥에 한 번씩 쓴다.

```json
[
  {"get":"/api/v1/app-versions/ios","input":{},"response":{"ok":true,"data":{"platform":"ios","minimumBuild":10,"latestBuild":12,"storeUrl":"https://example.invalid/store/ios"},"error":null}},
  {"post":"/api/v1/auth/phone-status","input":{"phone":"01000000001"},"response":{"ok":true,"data":{"registered":false},"error":null}},
  {"rpc":"signup_status","input":{},"response":{"ok":true,"data":{"registered":false},"error":null}},
  {"rpc":"complete_signup","input":{"name":"하늘","birth_date":"2000-05-06","gender":"female","term_ids":["00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002"],"request_id":"00000000-0000-4000-8000-000000000041"},"response":{"ok":true,"data":{"member_id":"00000000-0000-4000-8000-000000000005"},"error":null}},
  {"rpc":"signup_status","input":{},"response":{"ok":true,"data":{"registered":true},"error":null}},
  {"rpc":"list_my_centers","input":{},"response":{"ok":true,"data":{"active":[],"requests":[],"global_unread":false,"today":"2027-01-10"},"error":null}},
  {"rpc":"search_centers","input":{"query":null},"response":{"ok":true,"data":[{"center_id":"00000000-0000-4000-8000-000000000010","name":"가상센터","address":"시험로 1","phone":"문의 예시","opening_hours":"09:00~18:00","description":"시험용","status":"none"}],"error":null}}
]
```

**06과 X8의 현행 예시** · 06은 성공 시 J(`joinRequestId`)를 바로 반환한다. 전환 전의 ACCEPTED와 Q(`command_id`), X7(`process_command`), PENDING은 폐기해 예시에서 뺐다. 처음 셋은 06의 성공·약관 변경·상태 변경이고, 뒤 셋은 응답 유실 때 보낸 X8의 UNKNOWN·접근 거절·DONE이다. 위 표에서 각각 대조한다.

```json
[
  {"post":"/api/v1/centers/00000000-0000-4000-8000-000000000010/join-requests","input":{"termId":"00000000-0000-4000-8000-000000000003","requestId":"00000000-0000-4000-8000-000000000042"},"response":{"ok":true,"data":{"joinRequestId":"00000000-0000-4000-8000-000000000020"},"error":null}},
  {"post":"/api/v1/centers/00000000-0000-4000-8000-000000000010/join-requests","input":{"termId":"00000000-0000-4000-8000-000000000003","requestId":"00000000-0000-4000-8000-000000000042"},"response":{"ok":false,"data":null,"error":{"code":"TERMS_CHANGED","retryable":false}}},
  {"post":"/api/v1/centers/00000000-0000-4000-8000-000000000010/join-requests","input":{"termId":"00000000-0000-4000-8000-000000000003","requestId":"00000000-0000-4000-8000-000000000042"},"response":{"ok":false,"data":null,"error":{"code":"STATE_CHANGED","retryable":false}}},
  {"post":"/api/v1/command-results/query","input":{"operation":"request_join","requestId":"00000000-0000-4000-8000-000000000042","centerId":"00000000-0000-4000-8000-000000000010","input":{"termId":"00000000-0000-4000-8000-000000000003"}},"response":{"ok":true,"data":{"state":"UNKNOWN"},"error":null}},
  {"post":"/api/v1/command-results/query","input":{"operation":"request_join","requestId":"00000000-0000-4000-8000-000000000042","centerId":"00000000-0000-4000-8000-000000000010","input":{"termId":"00000000-0000-4000-8000-000000000003"}},"response":{"ok":false,"data":null,"error":{"code":"ACCESS_DENIED","retryable":false}}},
  {"post":"/api/v1/command-results/query","input":{"operation":"request_join","requestId":"00000000-0000-4000-8000-000000000042","centerId":"00000000-0000-4000-8000-000000000010","input":{"termId":"00000000-0000-4000-8000-000000000003"}},"response":{"ok":true,"data":{"state":"DONE","result":{"joinRequestId":"00000000-0000-4000-8000-000000000020"}},"error":null}}
]
```

09 대기 뒤에는 거절 또는 승인을 각각 시험한다. 아래 28은 승인 직후 전역 범위 예다. 앱에서 X8 성공은 data.result.joinRequestId로 풀고, 09는 data.active와 data.requests를 다시 읽는다.

```json
[
  {"rpc":"list_my_centers","input":{},"response":{"ok":true,"data":{"active":[],"requests":[{"join_request_id":"00000000-0000-4000-8000-000000000020","center_id":"00000000-0000-4000-8000-000000000010","name":"가상센터","status":"pending"}],"global_unread":false,"today":"2027-01-10"},"error":null}},
  {"rpc":"list_my_centers","input":{},"response":{"ok":true,"data":{"active":[],"requests":[{"join_request_id":"00000000-0000-4000-8000-000000000020","center_id":"00000000-0000-4000-8000-000000000010","name":"가상센터","status":"rejected"}],"global_unread":true,"today":"2027-01-10"},"error":null}},
  {"rpc":"list_my_centers","input":{},"response":{"ok":true,"data":{"active":[{"center_id":"00000000-0000-4000-8000-000000000010","name":"가상센터","address":"시험로 1","phone":"문의 예시","opening_hours":"09:00~18:00","description":"시험용","has_unread":false}],"requests":[],"global_unread":true,"today":"2027-01-10"},"error":null}},
  {"get":"/api/v1/me/notifications","input":{},"response":{"ok":true,"data":[{"notificationId":"00000000-0000-4000-8000-000000000055","centerId":"00000000-0000-4000-8000-000000000010","kind":"registration","title":"등록 승인","body":"가상센터 등록이 승인됐어요.","registrationResult":"approved","classId":null,"classDate":null,"passId":null,"announcementId":null,"createdAt":"2027-01-10T01:00:00Z","readAt":null}],"error":null}},
  {"rpc":"list_passes","input":{"center_id":"00000000-0000-4000-8000-000000000010"},"response":{"ok":true,"data":{"passes":[],"manageable_holds":[]},"error":null}}
]
```

## 실측 인계

[07 검증표](../backend/07-api-specification.md#test)의 T01~04·18·19·28·30 관련 분기를 [로컬 준비](../backend/local-setup.md) 뒤 재현한다. 각 행에 서버·앱 버전, OS, 시험 주체 별칭, 전송 차단·유실 시점, 호출 순서와 금지 호출 횟수(기대 0), 화면·복귀점, 커밋 뒤 저장 개수와 차이를 기록한다. 실제 키·번호·프로필·토큰·전체 본문은 남기지 않는다.

[10단계](../plan/stages/10-member-setup.md)에서 두 OS의 시작과 복구, [11단계](../plan/stages/11-member-features.md)에서 두 회원의 승인과 수강권, [12단계](../plan/stages/12-admin-web.md)에서 관리자 결과를 연결한다. [13단계](../plan/stages/13-integration.md)의 동일 출시 후보 회귀와 실제 푸시 수신은 별도 검증이다.
