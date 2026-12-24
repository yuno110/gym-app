# 04. 테이블 상세 명세

회원 앱 P0와 운영에 필요한 관리자 기능을 위한 3단계 설계안이다. [기술 스택 6·8·9장](../foundation/01-tech-stack.md), [요구사항 3~7장](../foundation/02-requirements.md), [확정 설계와 ERD](03-database-design.md)를 기준으로 한다. 아래는 구현 계약의 후보이며 실제 배포나 DB 시험 결과는 아니다.

| 영역 | 테이블 또는 절 |
|---|---|
| 읽는 법 | [공통 규칙](#rules) · [인증과 진입점](#auth) · [한 호출 한 거래](#order) |
| 가입과 권한 | [members](#s1) · [terms](#s2) · [term_acceptances](#s3) · [center_admins](#s4) |
| 센터 연결 | [centers](#s5) · [join_requests](#s6) · [center_consents](#s7) · [center_members](#s8) · [member_snapshots](#s9) · [membership_links](#s10) |
| 수업 | [center_settings](#s11) · [class_types](#s12) · [classes](#s13) · [class_templates](#s40) |
| 수강권과 예약 | [passes](#s14) · [pass_class_types](#s15) · [pass_holds](#s16) · [bookings](#s17) · [booking_events](#s18) · [pass_ledger](#s19) |
| 공지와 발송 | [announcements](#s20) · [notifications](#s21) · [notification_preferences](#s22) · [push_devices](#s23) · [push_outbox](#s24) |
| 실행과 운영 | [command_results](#s25) · [private.pending_commands](#s26) · [private.account_deletions(축소)](#s27) · [api.app_versions](#s28) |
| 인증 표 | [폐기된 미러 29·30](#s29) · [계정](#s31) · [세션](#s32) · [갱신 토큰](#s33) · [인증번호 시도](#s34) · [비밀번호 실패](#s35) · [가입 여부 조회](#s36) · [앱 관리자 자격](#s37) · [센터 소속](#s38) · [계정 변경 이력](#s39) · [앱 관리자 인증 앱 41~44](#s41) · [앱 관리자 활동 기록](#s45) |
| 검산 | [앱 관리자 처리자 전환](#app-admin) · [관계와 삭제](#relations) · [T01~T30](#tests) · [후속 확인](#later) |

<a id="rules"></a>

## 공통 규칙

**범위** · 01~25와 40(V34)은 `app`, 26~27은 `private`, 28은 `api`에 두고, 31~38 인증 표와 39 계정 이력은 비노출 스키마 `private`에 둔다(31~35는 인증 단계 V2, 36은 V16, 37·38은 V17 및 V19, 39는 V19, 01·02·03·23·25는 회원 기준선 단계 V3, 04~11·21·26은 업무 기준선 1부 V4, 12~19는 업무 기준선 2부 V5에서 이 배치로 만들었다. 나머지 표는 해당 단계에서 같은 배치로 만든다. V4의 21은 열과 종류별 CHECK를 모두 두고, 13·14를 가리키는 FK는 V5에서 더했으며 20 FK는 20을 만드는 단계에서 더한다. 21을 쓰는 경로는 registration(V4)과 booked·promoted·booking_cancelled·wait_ended·pass_issued(V5)다. 16은 V5에서 표만 만들고 홀딩 쓰기는 다음 단계다. 26은 신청·연결 변경과 예약·관리자 40·41·45의 실행 통로가 쓴다. 탈퇴는 실행 통로를 거치지 않고, V6의 예약·대기 정리 동안만 센터마다 system 문맥 행(operation `withdrawal_cleanup`)을 같은 거래에서 넣고 지운다. [이관 대응표](../../backend/docs/flyway-migration-map.md) V4~V6 절). 29·30 Auth 미러 표는 2026-12-20 Spring Boot 전환으로 폐기했다([전환 결정](spring-migration-decision.md) 6절). 모든 표는 배포 전용 역할 소유다([06 배포 기준](06-security.md#rows)). 전환 전에는 31만 `auth.users` FK 때문에 `postgres` 소유였으나 자체 인증에서는 그 이유가 없다. 번호는 문서 내 참조용이다. 생성 순서는 FK 부모부터 정한다. `core`는 검증된 주체와 대상, 서버 시각을 받는 업무 함수 전용이다. 각 절의 **DB**는 선언적 제약, **처리**는 권한을 제한한 함수가 한 트랜잭션에서 보장할 사항이다. **조회**는 추가 B-tree 후보로, 적힌 순서대로 기본 오름차순·전체 행에 적용하고 내림차순과 조건만 별도 표시한다.

| 반복 표기 | 실제 적용 |
|---|---|
| 기본 PK | 별도 PK가 없으면 `id uuid NOT NULL DEFAULT gen_random_uuid()`. 행의 불변 식별자다. 별도 PK에는 id를 추가하지 않는다. |
| 공통 시각 | 37~39를 제외한 모든 표에 `created_at timestamptz NOT NULL DEFAULT clock_timestamp()`(저장 시각). **변경형**은 `updated_at timestamptz NOT NULL`도 두고 쓰기 함수가 최초 created_at과 같게, 변경마다 실제 DB 시각으로 기록한다. **추가형**은 수정하지 않는다. |
| 열 표 | `?`만 NULL 허용, 최초 값은 별도 입력이 없으면 NULL이다. 나머지는 NOT NULL이다. `기본` 표시 외에는 DB 기본값 없이 표에 적은 주체가 값을 준다. 한 줄에 나열한 열에는 같은 타입을 각각 적용한다. 모든 FK 열은 uuid다. 입력 주체가 열 표에 생략된 경우 해당 절의 생성·변경 주체를 따른다. |
| C · M · A | 각각 실제 열 `center_id`, `center_member_id`, `admin_id`의 약칭이다. C가 있으면 항상 `center_id → centers(id)`를 둔다. 단 26의 대상은 사본이다. 센터 직원을 가리키는 A·issued_by·checked_by는 `(C, 해당 열) → center_admins(center_id,id)`다. |
| U · F | U는 UNIQUE, 조건이 있으면 부분 고유 인덱스다. F는 FK다. `F(C,x) → 표`는 부모 `(center_id,id)`, `F(x) → 표`는 부모 `(id)`다. 긴 키는 부모 열도 명시한다. FK는 별도 표시 외 ON DELETE RESTRICT, 참조 키 변경 전파 없음이다. |
| CHECK | 코드 목록은 허용값 전체다. 한 쌍·한 묶음은 전부 NULL 또는 전부 존재를 검사한다. 필수 분기는 IS NOT NULL까지 명시하고 조건 전체가 TRUE일 때만 통과시킨다. 선택 복합 FK는 MATCH SIMPLE로 끝의 선택 ID가 없을 때만 참조가 생략되게 하고 나머지 열은 필수로 둔다. |
| 예 | 인공 데이터의 일부 열만 표시한다. U1(계정), N1(회원), C1(센터), A1(관리자), M1(센터 회원) 등은 UUID 별칭이다. 날짜와 시각은 별도 언급이 없으면 2026년 12월 한국 시각이다. 각 예는 독립적인 시점이다. |

PK와 U의 인덱스를 같은 순서로 다시 만들지 않는다. 전역 id가 있어도 자식의 센터·소유자까지 대조하는 FK에는 해당 조합의 일반 U를 둔다. 부분 U는 FK 대상으로 쓰지 않는다. 자식 쪽 추가 인덱스는 실제 조회와 삭제 비용을 보고 선정한다. 다른 행의 상태·합계·현재 시각은 CHECK나 시간에 따라 바뀌는 부분 인덱스로 검사하지 않는다. [PostgreSQL 제약과 NULL](https://www.postgresql.org/docs/current/ddl-constraints.html) · [부분 인덱스](https://www.postgresql.org/docs/current/indexes-partial.html)

**시간** · 날짜는 Asia/Seoul, 수업일은 `(starts_at AT TIME ZONE 'Asia/Seoul')::date`다. 일·월 검색은 한국 자정부터 다음 경계 미만, 기간·홀딩은 양 끝 날짜 포함이다. 아래 t는 효과를 낸 호출의 판정 시각(Spring이 주입한 `Clock` 시각, 사용자 결정 2026-12-20)이고, ‘기록 시각’은 실제 저장 시각이다. 업무 판정과 이력 순서에 created_at만 쓰지 않는다. 시각을 줄여 적은 예도 실제 열에는 시간대가 있는 값을 쓴다.

**권한과 수명** · 각 절의 회원은 유효한 본인 세션과 가입 완료, ‘등록’은 해당 센터 active까지 요구한다. 센터 관리자는 해당 센터의 유효 권한이 필요하다. 앱 관리자에게는 37의 유효 자격으로 [고유 업무](07-api-specification.md#staff-accounts)와 V22부터 선택한 센터의 [업무 18개](06-security.md#v22-app), V23부터 그 센터의 [직원 관리 8개](06-security.md#v23-app)를 연다. 각 표와 관계 검산의 04 참조는 센터 직원용이다. 앱 관리자 업무는 [V21의 처리 사건](#app-admin)을 참조한다. 명시하지 않은 접근은 거절한다. 시스템은 적힌 함수·작업 범위에서만 읽고 쓴다. 인증되지 않은 변경은 받지 않으며 회원 id와 관리자 권한은 세션에서 구한다. 관리자가 지정할 수 있는 것은 대리 처리 대상이다. ‘센터 보존’은 연결 해제·탈퇴에도 유지하며 별도 파기 정책 확정 전 일반 삭제를 제공하지 않는다는 뜻이다. 회원·관리자의 변경은 모두 함수 경유다.

<a id="auth"></a>

## 인증과 진입점

- 계정·세션·갱신 토큰·인증번호 시도·비밀번호 실패·가입 여부 조회 집계·앱 관리자 자격·일반 소속은 우리 표 [31~38](#auth-tables)에 둔다. 전환 전의 `auth.users`·`auth.sessions`(Supabase 관리)와 그 사본 29·30, 읽기 래퍼, 번호 동기화 트리거는 없다([전환 결정](spring-migration-decision.md) 6절). 01·04는 31을 참조한다.
- Spring이 접근 토큰의 서명·발급자·대상·만료를 검증하고, 거래를 열어 계정 U와 세션 S를 거래 한정 설정값으로 넘긴다(결정 D3·D9). 진입점은 그 값을 읽어 32의 S가 살아 있고 U의 세션인지 매 요청 확인한다. 예를 들어 U1의 S1이 로그아웃으로 삭제되면 접근 토큰 유효 기간(15분)이 남아도 조회·변경·푸시를 막는다. 제한·정지를 도입하면 별도 조건도 확인한다.
- DB는 HTTP로 직접 노출하지 않는다. Spring 접속 역할은 [06 역할 표](06-security.md#roles)의 허용 진입점만 실행한다. 직접 표 권한은 `private.shedlock`의 허용 열과 V15의 `api.app_versions` 공개 네 열 SELECT로 제한한다. 전 표 RLS 기본 거절, PUBLIC·Spring 접속 역할의 불필요한 권한과 소유자별 기본 함수 실행 권한을 회수한다. 인증 절차 외에 로그인 없이 부를 수 있는 것은 28과 `is_registered`뿐이다. invoker 조회는 허용 열과 RLS를 함께 사용한다. 집계·변경은 비노출 private 진입점 자체에서 재검사한다. definer는 전용 소유자, 빈 search_path, 스키마를 명시한 객체명을 쓴다. 소유자의 RLS 우회 여부와 재귀를 시험한다. Spring에 core 실행·업무 표 직접 쓰기를 주지 않는다. [PostgreSQL 행 단위 보안](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- 연결 풀에 이전 주체를 남기지 않도록 주체 설정은 거래 한정으로만 한다. 1차에는 업무 규칙을 DB 함수로 두고, 같은 업무를 DB 함수와 Java가 동시에 갱신하지 않는다(결정 D1).

<a id="order"></a>

## 한 호출 한 거래

[03 6장](03-database-design.md#6-동시에-들어오는-요청)의 **구현 전 후보**다(동시성 단순화 결정 1~4). 예약·수강권·정원·연결에 영향을 주는 변경과 마감 작업은 모두 한 실행 통로를 거치며 한 호출이 한 거래다. 읽기와 단순 개인 설정에는 센터 쓰기 잠금을 요구하지 않는다. 같은 순간에 들어온 요청 사이의 처리 순서는 보장하지 않는다.

1. 판정 시각 t는 Spring이 주입한 `Clock`에서 DB 호출 전에 읽은 시각이고 DB 함수 인자로 넘긴다(사용자 결정 2026-12-20. 운영 서버 시계는 NTP로 맞추는 것을 전제한다). 세션 확인·업무 잠금 전이므로 잠금 대기로 늦어져도 t는 바뀌지 않는다. Spring을 거치지 않는 운영 O2·O3만 첫 동작의 `clock_timestamp()`를 쓴다. 주체·권한·입력을 확인하고 26에 문맥 행을 넣는다.
2. 같은 거래의 실행 통로에서 25 요청 키 잠금 → 기존 결과 확인 → 계정 단위 잠금 → 필요한 회원 행 → 센터 행 순으로 잠근다. 신청·승인·연결 변경은 대상 회원부터, 탈퇴는 회원 잠금 후 목록을 구해 센터 UUID 오름차순으로 잠근다. 회원과 센터는 FOR NO KEY UPDATE를 쓰며 센터 잠금 뒤 회원 잠금을 새로 요구하지 않는다. VOLATILE 함수의 다음 SQL 문으로 권한·현재 상태·인원·잔여를 다시 읽는다.
3. t 기준 취소 마감된 대기를 먼저 종료한다. 업무 변경·이력·알림·발송 대기·결과 저장·26 행 삭제는 한 번에 커밋한다. 최종 거절은 결과(25)를 남기지 않고 업무 효과와 26 행까지 모두 롤백한다. 그래서 같은 요청 키의 재전송은 기존 결과 없이 새 t로 다시 판정한다(사용자 결정 2026-12-20). 잠금 대기 초과(2초)·교착·직렬화 실패는 효과 없이 `TEMPORARILY_UNAVAILABLE`로 끝나고, 앱이 같은 요청 키로 다시 보내면 새 t로 판정한다. 외부 발송은 커밋 후다.

[시계 함수](https://www.postgresql.org/docs/current/functions-datetime.html) · [행 잠금](https://www.postgresql.org/docs/current/explicit-locking.html) · [격리 수준](https://www.postgresql.org/docs/current/transaction-iso.html) · [함수별 스냅샷](https://www.postgresql.org/docs/current/xfunc-volatility.html)

## 가입과 권한

<a id="s1"></a>

### 01. members · 서비스 회원

가입을 마친 한 사람의 현재 프로필이다. 계정 ID와 독립된 id로 번호 변경을 견딘다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `auth_user_id` | `uuid` | 31 계정 id. 열 이름은 전환 전 그대로 둔다(회원 기준선 단계 확정) |
| `phone` | `text` | 31에서 확인한 번호. 010 뒤 8자리(V40) |
| `name` | `text` | 회원 입력 실명 |
| `birth_date` | `date` | 회원 입력 생년월일 |
| `gender` | `text` | 회원 선택 male / female |
| `push_enabled` | `boolean` | 전체 푸시, 기본 true. V37의 31이 저장하고 X2가 돌려준다 |

- **DB** · F(auth_user_id) → 31 계정(id). U(auth_user_id), U(phone). 번호는 `^010[0-9]{8}$`, 이름은 공백 제거 후 비어 있지 않아야 한다.
- **조회** · 두 U로 signup_status의 계정 확인과 is_registered의 번호 존재 확인을 처리한다.
- **처리** · complete_signup은 계정 단위 잠금으로 미완료 정리와 직렬화한다. 32의 최근 인증번호 확인 시각·31의 확인된 번호·관리자 계정 여부와 관리자 권한의 부재·만 14세 이상·현행 필수 동의를 확인하고 03과 함께 생성한다. 재시도는 덮어쓰지 않는다. update_profile도 연령을 검사한다. 번호 변경은 31과 phone을 같은 거래에서 함께 바꾸며 회원 없는 계정은 31만 바꾼다. 회원은 본인만, 관리자는 신청 대기·등록 중인 대상의 이름·번호·생일·성별만 본다. 탈퇴 정리 후 삭제한다.
- **예** · N1, U1, 01000000001, 한가람, 2000-05-10, female, true.

<a id="s2"></a>

### 02. terms · 약관 원문 버전

약관 종류별 한 버전이다. 원문 변경은 새 행으로 남긴다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `kind` | `text` | 운영자 분류 service / privacy / center_share |
| `version` | `text` | 운영자 버전 표기 |
| `document_url` | `text` | 변경되지 않는 공개 원문 주소(약관 공개 사이트 W의 `/terms/{kind}/{id}.html`) |
| `effective_at` | `timestamptz` | 운영자가 지정한 적용 시각 |
| `is_required` | `boolean` | 현 세 종류 모두 true 고정 |

- **DB** · U(kind,version), U(kind,effective_at). 버전과 주소는 공백 불가. CHECK (is_required IS TRUE).
- **조회** · 두 번째 U를 역방향으로 읽어 종류별 적용 시각 이하 최신 한 건을 구한다.
- **처리** · 운영자가 [W 먼저인 게시 순서](07-api-specification.md#server)(W 미확정 배포 → publish_terms → 대조 → W 확정 배포)로 게시하고 회원·가입자는 약관 공개 사이트 W의 원문을 본다. effective_at은 미래 시각을 허용한다. 게시 작업 시각 + 여유 규칙과 최초 게시·로컬·시험 예외는 게시 스크립트가 판정하며, DB CHECK로도 강제할지는 O1 설계 때 정한다(강제하면 두 예외를 막는다). 추가형이라 DB 행은 시행 전에도 철회·정정할 수 없으므로, DB 행 값이 W와 다르면 W 항목을 확정하지 않고 새 id·새 effective_at의 정정 항목을 게시한다. DB에 시행 전 철회 기능을 둘지는 별도 결정이 필요하며, 지금 설계는 두지 않는 전제다([호스팅 결정](terms-site-hosting.md) 4.3). 센터 관리자에게 편집 권한이 없다. 가입·신청 때 종류별 현행 버전을 다시 확인한다. 이용약관·개인정보 수집은 가입, center_share는 센터별 신청에 필수다. 동의가 참조하는 원문을 보존한다.
- **예** · D1, service, v1, https://example.org/terms/service/D1.html(W 기준 주소 + `/terms/{kind}/{id}.html`), 01일 00시, true.

<a id="s3"></a>

### 03. term_acceptances · 가입 동의

가입 시 한 회원이 한 버전에 동의한 기록이다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `subject_id` | `uuid` | 완료 함수가 복사한 회원 id, FK 없음 |
| `term_id` | `uuid` | 확인한 가입 약관 |
| `accepted_at` | `timestamptz` | 서버가 동의를 접수한 때 |

- **DB** · F(term_id) → terms, U(subject_id,term_id).
- **조회** · U로 회원별 버전과 재시도 중복을 확인한다.
- **처리** · complete_signup이 01과 원자적으로 기록한다. 회원은 자기 동의 제출만, 관리자는 접근 불가다. 시스템은 가입용 종류를 대조한다. 센터 신청 삭제·탈퇴와 분리해 정책에 따라 파기한다.
- **예** · N1, D1, 02일 09시.

<a id="s4"></a>

### 04. center_admins · 센터 관리 권한

한 계정에 부여한 한 센터의 권한 한 기간이다. 재부여는 새 행이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id` | `uuid` | 센터 계정 소속 C |
| `auth_user_id` | `uuid?` | 소속 발급으로 연결한 계정, 삭제 전에 해제 |
| `granted_at` | `timestamptz` | 서버 부여 시각 |
| `revoked_at` | `timestamptz?` | 서버 회수 시각 |

- **DB** · U(C,id), F(auth_user_id) → 31 자체 계정 표(auth_user_id). U(C,auth_user_id) WHERE revoked_at IS NULL. 유효하면 계정 필수, 회수 시각 ≥ 부여 시각.
- **조회** · 유효 U로 센터 권한 확인, (auth_user_id)로 계정 정리 전 모든 매핑을 찾는다.
- **처리** · V17부터 센터 계정 발급 거래에서 부여한다. O3 재부여는 38의 같은 활성 C에서 새 A만 가능하다. 회원 접근 불가, 관리자는 본인 유효 센터만 확인한다. V19는 발급 담당 범위에서 대상의 유효 A도 검사한다. 계정 삭제 전 회수와 FK 해제를 함께 수행한다. 과거 처리자 id는 센터 보존한다.
- **예** · A1, C1, U2, 01일 09시, NULL.

## 센터 연결

<a id="s5"></a>

### 05. centers · 센터

검색 결과와 센터 단위 쓰기 잠금의 기준 한 곳이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `name` | `text` | 센터명 |
| `address` | `text` | 위치 |
| `phone` | `text` | 문의용 번호 |
| `opening_hours` | `text` | 운영 시간 안내 |
| `description` | `text` | 소개 |
| `status` | `text` | V25. 운영 중 active, 정지 suspended. 기본 active. 앱 관리자의 정지·복구만 바꾼다 |
| `status_version` | `integer` | V25. 상태 전환마다 1씩 오르는 1 이상의 버전. 기본 1. 기본 정보 수정과 무관 |

- **DB** · 이름 공백 불가, 이름 중복 허용. 추가 FK·U 없음.
- **조회** · 센터가 적을 때 이름 부분 일치는 순차 검색하고 (name,id) 순으로 정렬한다. 실행 계획 확인 후 검색 인덱스를 검토한다.
- **처리** · 운영 경로(O2)와 [V24](../../backend/src/main/resources/db/migration/V24__platform_centers.sql)의 앱 관리자 호출(AM4·AM5)이 11과 함께 개설하고 기본 정보를 수정한다. 두 경로 모두 같은 운영 함수로 쓴다. AM4·AM5는 이름 100자·주소 200자·전화 50자·운영 시간 500자·소개 2000자까지 받는다(2026-12-22 사용자 결정으로 확정). 이 상한은 호출에서만 검사하며 표 제약은 없다. 상한보다 긴 기존 값은 그대로 남고, 그 센터를 수정할 때 줄여야 한다. V24부터 [38](#s38)에 최고 관리자 행이 있는 센터만 회원 `search_centers`에 나온다. AM3의 `headIssued`와 같은 기준이다. 센터는 이력의 부모로 보존한다.
- **예** · C1, 새봄, 예시로 1, 02-000-0000, 평일 09~21시, 소그룹 운동.

<a id="s6"></a>

### 06. join_requests · 등록 신청

회원이 한 센터에 낸 신청 한 번이다. 현재 카드와 승인 근거를 구분한다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id` | `uuid` | 신청 대상 |
| `member_id` | `uuid?` | 본인 회원, 탈퇴 시 해제 |
| `status` | `text` | 기본 pending, 관리자 처리로 approved / rejected |
| `resolved_at` | `timestamptz?` | 처리 함수가 기록한 결정 시각 |
| `admin_id`, `app_action_id` | `uuid?` | 결정한 직원 A 또는 [앱 관리자 사건](#app-admin) |
| `rejection_card_ended_at` | `timestamptz?` | 재신청 성립 시 서버가 기록한 표시 종료 |

- **DB** · U(C,id), F(member_id) → members ON DELETE SET NULL. pending은 회원 필수·결정 시각과 처리자 없음, 나머지는 시각과 처리자 한 명 필수. 표시 종료는 rejected에서만 가능하고 결정 이후(같은 시각 포함)다. U(C,member_id) WHERE status=pending, 별도 U(C,member_id) WHERE status=rejected AND rejection_card_ended_at IS NULL AND member_id IS NOT NULL.
- **조회** · (C,status,created_at)로 관리자 대기열, (member_id,C)로 본인 카드와 탈퇴 대상 조회.
- **처리** · request_join은 등록 중이면 거절한다. V24부터 미발급 센터, V25부터 정지 중인 센터에는 [직접 신청·재신청도 거절](05-database-functions.md#app-admin)하며 카드와 동의를 그대로 둔다. 신청을 받을 때는 기존 거절 카드 표시를 종료하고 새 행과 07을 함께 쓴다. 실패하면 전부 복원한다. approve_join·reject_join은 pending 조건으로 한 번만 처리한다. 관리자는 대기 동안만 신청자 프로필을 본다. 회원은 변경이 허용될 때 cancel_join으로 본인의 pending 신청만, delete_rejected_join으로 본인의 표시 중인 거절 신청(`status = rejected AND rejection_card_ended_at IS NULL`)만 즉시 삭제한다. 탈퇴도 대기 건을 먼저 삭제한다. 승인 및 종료된 거절은 보존하며 후속 신청 삭제로 과거 카드를 되살리지 않는다.
- **예** · J1, C1, N1, approved, 03일 10시, A1, NULL.

<a id="s7"></a>

### 07. center_consents · 센터 제공 동의

신청 한 건에 대응하는 정보 제공 동의 한 건이다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `request_id` | `uuid` | 신청 함수가 만든 신청 id |
| `center_id` | `uuid` | 신청 센터 |
| `subject_id` | `uuid` | 신청 회원 id 사본, FK 없음 |
| `term_id` | `uuid` | 동의한 제공 문구 |
| `accepted_at` | `timestamptz` | 서버 접수 시각 |

- **DB** · PK(request_id), F(C,request_id) → join_requests ON DELETE CASCADE, F(term_id) → terms.
- **조회** · 신청 id인 PK로 동의를 한 번에 찾는다. 별도 회원 역검색을 두지 않는다.
- **처리** · request_join이 동일 신청자·센터와 최신 center_share를 검사하고 두 행의 동시 생성을 강제한다. 회원은 제출, 관리자는 해당 신청 처리에 필요한 동의 여부만 확인한다. 신청을 지우면 동의도 즉시 사라지며 별도 증빙을 남기지 않는다. 승인분은 센터 보존한다.
- **예** · J1, C1, N1, D3, 02일 10시.

<a id="s8"></a>

### 08. center_members · 센터 회원

센터가 관리하는 한 사람의 지속적인 이용 기록이다. 재승인해도 같은 id를 쓴다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id` | `uuid` | 승인 센터 |
| `member_id` | `uuid?` | 연결된 회원 |
| `status` | `text` | 승인·해제·탈퇴 함수의 active / disconnected / withdrawn |
| `approved_at` | `timestamptz` | 최근 승인 시각 |
| `sort_order` | `integer?` | 시스템이 배정한 계정 내 표시 순서 |
| `disconnected_at` | `timestamptz?` | 연결 해제 시각 |
| `withdrawn_at` | `timestamptz?` | 탈퇴 시각 |

- **DB** · U(C,id), F(member_id) → members. U(C,member_id) WHERE member_id IS NOT NULL. active는 회원·양의 순서 필수, 종료 시각 둘 다 없음. disconnected는 회원·해제 시각만, withdrawn은 탈퇴 시각 필수·회원과 순서 없음, 이전 해제 시각 유지 가능.
- **조회** · (member_id,status,sort_order)로 list_my_centers와 첫 센터를 찾는다.
- **처리** · approve_join이 10과 함께 생성 또는 재활성화한다. 새 승인은 맨 뒤로, 종료 시각은 초기화한다. reorder_centers는 회원 잠금 아래 본인 active 전체의 중복 없는 순열만 반영한다. 회원은 자신의 등록 목록과 preview_disconnect·disconnect_center, 관리자는 소속 기록과 admin_disconnect만 허용한다. 해제·탈퇴는 아래 정리 절차를 따른다. 센터 보존한다.
- **예** · M1, C1, N1, active, 03일 10시, 1.

<a id="s9"></a>

### 09. member_snapshots · 종료 시점 사본

센터 회원과 계정의 연결이 끝날 때 복사한 프로필 한 벌이다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `center_member_id` | `uuid` | 종료 함수가 확인한 소속과 대상 |
| `name`, `phone` | `text` | 당시 실명과 확정 번호 |
| `birth_date` | `date` | 당시 생년월일 |
| `gender` | `text` | 당시 male / female |
| `captured_at` | `timestamptz` | 서버 복사 시각 |
| `reason` | `text` | 종료 함수의 disconnect / withdrawal |
| `snapshot_no` | `bigint` | 해당 센터 회원 안에서 부여한 증가 번호 |

- **DB** · F(C,M) → center_members, U(C,M,id), U(M,snapshot_no), snapshot_no 양수, 이름·전화 형식은 01과 같다.
- **조회** · U(M,snapshot_no)를 역순으로 읽어 각 M의 최신 사본부터 정한 다음 번호를 비교한다. 03의 captured_at 후보 대신 잠금 내 순번으로 동률·시계 역행을 피한다.
- **처리** · 활성 연결 종료 때만 추가한다. 이미 끊긴 회원의 탈퇴에는 추가하지 않는다. 회원은 열람 불가, 관리자는 끊김·탈퇴의 최신 정보와 list_link_candidates 범위만 본다. 시스템이 이전 사본을 인계 근거로 센터 보존한다.
- **예** · S9, C1, M1, 한가람, 01000000001, 2000-05-10, female, 10일 09시, disconnect, 1.

<a id="s10"></a>

### 10. membership_links · 승인 이력

한 승인 신청을 어느 센터 회원에게 누가 연결했는지 남긴다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `request_id` | `uuid` | 승인 센터와 신청 |
| `center_member_id`, `admin_id`, `app_action_id` | `uuid`, `uuid?`, `uuid?` | 연결 대상과 06의 승인자 한 명 |
| `mode` | `text` | 승인 함수의 new / reconnect / restore |
| `previous_snapshot_id` | `uuid?` | 직전 사본 |
| `linked_at` | `timestamptz` | 서버 승인 시각 |

- **DB** · U(request_id), F(C,request_id) → join_requests, F(C,M) → center_members, F(C,M,previous_snapshot_id) → member_snapshots(C,M,id). new일 때만 사본 없음.
- **조회** · (M,linked_at DESC)로 재승인 내역을 찾는다.
- **처리** · approve_join은 신청이 approved인지, 신청의 결정 관리자와 승인 이력의 관리자가 같은지, 신청 회원과 승인 당시 M에 연결한 회원이 같은지 확인한다. 이후 인계로 연결 회원이 바뀌어도 과거 승인은 당시 연결을 기준으로 한다. 같은 계정의 끊긴 M이 최우선이다. 없으면 같은 센터 탈퇴자의 최신 사본 중 번호 일치 후보와 공백 제외 이름·생일 일치 여부를 관리자에게만 보인다. 후보가 없으면 새 M을 만든다. 후보가 있으면 신규 또는 한 건 인계를 명시적으로 재확인한다. 잠금 후 번호·후보·상태·사본이 바뀌면 선택을 다시 받는다. 신청 승인·연결·이력·알림을 함께 확정한다. 거절도 결정과 알림을 함께 쓰고 신청 프로필 접근을 즉시 닫는다. 회원에게 후보나 이력을 공개하지 않는다. 센터 보존한다.
- **예** · C1, J2, M1, A1, reconnect, S9, 12일 09시.

## 수업

<a id="s11"></a>

### 11. center_settings · 센터 기본값

한 센터의 회차 생성용 설정 한 벌이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id` | `uuid` | 개설 센터 |
| `open_before_min`, `book_before_min` | `integer` | 시작 전 오픈·예약 마감 분 |
| `cancel_before_min`, `remind_before_min` | `integer` | 시작 전 취소 마감·알림 분 |
| `wait_capacity` | `integer` | 기본 대기 정원 |

- **DB** · PK(center_id), remind_before_min ≥ 1, 나머지 수치 ≥ 0, open_before_min > book_before_min. 네 시간 값의 상한 525,600분(V39)은 전에 저장된 큰 값을 남기려고 CHECK가 아니라 39와 AM4의 함수에서 검사한다.
- **조회** · 센터 PK로 한 행을 읽는다.
- **처리** · 운영자가 센터와 동시 생성하고 최고 관리자나 앱 관리자가 update_center_settings로 다섯 값을 한꺼번에 바꾼다(V34). 시스템은 신규 회차에만 복사한다. 회원은 회차의 적용값만 본다. 센터와 함께 유지한다.
- **예** · C1, 10080, 60, 180, 120, 5. 120분은 임시 예시다.

<a id="s12"></a>

### 12. class_types · 수업 종류

센터가 분류한 수업 유형 하나다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id` | `uuid` | 관리자 소속 |
| `name` | `text` | 관리자 입력 명칭 |

- **DB** · U(C,id), 이름 공백 불가.
- **조회** · U의 C 선두로 센터별 목록을 읽는다.
- **처리** · create_class_type으로 관리자가 생성하고(V31부터 이름 50자 이하) 시스템은 13·15 양쪽에서 같은 id를 대조한다. 등록 회원은 관련 종류를 본다. 표시 이름으로 합치지 않고 센터 보존한다.
- **예** · K1, C1, 매트.

<a id="s13"></a>

### 13. classes · 수업 회차

한 번 열리는 수업이다. 센터 기본값이 바뀌어도 기존 회차의 시각은 독립적이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `class_type_id` | `uuid` | 관리자 소속과 선택 종류 |
| `title`, `description`, `instructor_name` | `text` | 관리자 입력 제목·설명·강사명 |
| `starts_at`, `ends_at` | `timestamptz` | 관리자 지정 시작·종료 |
| `capacity` | `integer` | 관리자 지정 정원 |
| `wait_capacity` | `integer` | 설정 복사 또는 관리자 지정 대기 정원 |
| `opens_at`, `booking_closes_at` | `timestamptz` | 설정에서 계산한 예약 오픈·마감 |
| `cancel_closes_at`, `remind_at` | `timestamptz` | 설정에서 계산한 취소 마감·알림 |
| `is_visible` | `boolean` | 관리자 지정 노출 여부 |
| `cancelled_at` | `timestamptz?` | 폐강 함수의 처리 시각 |

- **DB** · U(C,id), F(C,class_type_id) → class_types. capacity > 0, wait_capacity ≥ 0. opens_at < booking_closes_at ≤ starts_at < ends_at, cancel_closes_at ≤ starts_at, remind_at ≤ starts_at − 1분.
- **조회** · (C,starts_at,id)로 일·월 범위와 일괄 순서를 읽는다. (cancel_closes_at), (remind_at)는 각각 WHERE cancelled_at IS NULL로 종료·알림 작업 범위를 좁힌다.
- **처리** · 관리자 create_class는 시작에서 설정 분을 뺀다. update_class는 시작 이동분을 네 시각에 반영한다. 유효 예약·대기가 있으면 시간·종류·네 시각·미노출 전환을 막고 제목·설명·강사는 허용한다. change_capacity는 감소 시 각 현재 인원 이상을 요구하고 정원 증가 시 승격한다. cancel_class는 종료 전 한 번만 폐강한다. 세 동작은 [V31](../../backend/src/main/resources/db/migration/V31__class_changes.sql)에서 구현했고 실제 처리자는 `private.center_actions`에만 남는다. 제목 100자, 설명 2,000자, 강사 50자는 표 제약이 아니라 새로 저장할 때 함수에서 검사한다. list_classes는 등록 회원에게 노출 회차만 폐강 표시까지 제공한다. 센터 보존한다.
- **예** · L1, C1, K1, 기초, 호흡 연습, 김예시, 20일 19~20시, 12명, 대기 5명, 13일 19시 오픈, 20일 18시 예약 마감·16시 취소 마감·17시 알림, true.

## 수강권과 예약

<a id="s14"></a>

### 14. passes · 발급 수강권

센터 회원에게 발급한 한 장이다. 현재 값은 읽기에 쓰고 19의 증감 합으로 검산한다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `center_member_id` | `uuid` | 발급 센터와 소유자 |
| `issued_by`, `app_action_id` | `uuid?` | 발급 직원 A 또는 [앱 관리자 사건](#app-admin) 중 하나 필수 |
| `name`, `kind` | `text` | 관리자 입력 명칭과 count / unlimited |
| `starts_on`, `ends_on` | `date` | 관리자 지정 유효기간 |
| `revoked_at` | `timestamptz?` | 회수 처리 시각 |
| `total_uses`, `remaining_uses` | `integer?` | 횟수제 전체·잔여 |
| `cancel_limit`, `cancels_left` | `integer?` | 직접 취소 한도·잔여 |
| `hold_days_limit`, `hold_days_left` | `integer` | 홀딩 일수 한도·잔여 |
| `hold_count_limit`, `holds_left` | `integer` | 홀딩 횟수 한도·잔여 |
| `exhausted_on` | `date?` | 횟수제 잔여가 0이고 예정 예약이 없을 때의 소진일(한국 날짜) |
| `limit_unit` | `text?` | P1 기간제 제한 단위 |
| `limit_count` | `integer?` | P1 단위당 허용 횟수 |

- **DB** · F(C,M) → center_members, U(C,id), U(C,M,id). starts_on ≤ ends_on. count는 전체·잔여 필수, unlimited는 둘 다 없음. 취소는 쌍으로 비면 무제한이다. 존재하는 모든 쌍은 0 ≤ 잔여 ≤ 전체 또는 한도다. 소진일이 있으면 count이고 잔여 0이다. P0 제한 단위·횟수는 둘 다 NULL로 강제한다.
- **조회** · (M,ends_on)로 본인 카드, (ends_on) WHERE revoked_at IS NULL로 만료 예고 대상을 찾는다.
- **처리** · 관리자 issue_pass가 한도를 주고 잔여를 같은 값으로 초기화해 15·19와 함께 생성한다. 발급 시에도 아래 소진일 규칙을 적용한다. change_pass_end·adjust_uses·revoke_pass는 아래 절차를 거친다. 시작일·허용 종류·홀딩 및 취소 한도 변경은 회수 후 재발급한다. 관리자 이력은 센터 보존한다. 등록 회원은 list_passes·get_class_options로 본인의 미회수권을 시작 전부터 종료일 당일까지 본다. 회수권은 지난 상세의 이름만 허용한다.
- **예** · P1, C1, M1, A1, 매트 10회, count, 01~31일, 전체/잔여 10/9, 취소 3/3, 홀딩 10/10일·2/2회.

<a id="s15"></a>

### 15. pass_class_types · 허용 수업 종류

수강권 한 장에 허용한 종류 하나다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id` | `uuid` | 발급 센터 |
| `pass_id`, `class_type_id` | `uuid` | 발급 함수가 연결한 수강권과 종류 |

- **DB** · PK(pass_id,class_type_id), F(C,pass_id) → passes, F(C,class_type_id) → class_types.
- **조회** · PK 선두로 권별 목록, 전체 키로 예약 가능 여부를 확인한다.
- **처리** · issue_pass가 관리자 선택을 최소 한 건 저장한다. 등록 회원은 본인 허용 목록만, 관리자는 소속 발급 내역을 본다. 시스템은 대리·승격도 검사한다. 발급 뒤 개별 변경 없이 센터 보존한다.
- **예** · C1, P1, K1.

<a id="s16"></a>

### 16. pass_holds · 홀딩

수강권을 쉬기로 한 한 번의 신청과 실제 적용 구간이다. 사유는 받지 않는다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `pass_id` | `uuid` | 홀딩할 소속 수강권 |
| `starts_on`, `requested_end` | `date` | 신청 시작·종료 |
| `effective_end` | `date` | 신청 종료로 초기화, 조기 종료 시 변경 |
| `cancelled_at`, `ended_early_at` | `timestamptz?` | 취소 또는 조기 종료 처리 시각 |
| `ended_by` | `text?` | 종료 처리자 member / admin / app_admin / system |
| `admin_id`, `app_action_id` | `uuid?` | 종료 직원 A 또는 앱 관리자 사건 |

- **DB** · F(C,pass_id) → passes, U(C,pass_id,id). starts_on ≤ effective_end ≤ requested_end. 두 처리 시각은 최대 하나, 하나가 있을 때만 ended_by 필수다. admin만 A, app_admin만 [앱 관리자 사건](#app-admin)이 필수다. 나머지 참조는 NULL이다. 조기 종료 외에는 effective_end=requested_end다.
- **조회** · (pass_id,effective_end) WHERE cancelled_at IS NULL로 수업일 포함 여부와 예정·진행 홀딩을 조회한다. 조기 종료 당일도 starts_on부터 effective_end까지의 이용 제한에 포함한다. 취소 포함 이력은 19와 대조한다.
- **처리** · 등록 회원은 본인의 홀딩 내역을 본다. create_hold·cancel_hold·end_hold는 센터 잠금 후 변경 직전에 등록 상태·소유권·미회수(`revoked_at IS NULL`)를 다시 확인한다. 관리자는 소속 조회와 admin_create_hold(V32)·admin_cancel_hold를 사용한다. 이 표의 처리자 열은 종료한 사람만 가리키므로 센터가 대신 신청한 사람은 19의 hold 항목과 `private.center_actions`에 남는다. 시스템은 14·19와 함께 아래 한도·기간 계산을 적용한다. 취소도 지우지 않고 과거 대리 예약에는 취소되지 않은 당시 구간을 적용한다. 센터 보존한다.
- **예** · H1, C1, P1, 10~14일 신청, 12일 실제 종료, 12일 11시 조기 종료, member.

<a id="s17"></a>

### 17. bookings · 예약과 대기

센터 회원의 한 회차 참여 시도 한 번이다. 승격은 같은 행, 취소 후 신청은 새 행이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `center_member_id` | `uuid` | 검증한 소속과 대상 |
| `class_id`, `pass_id` | `uuid` | 신청 회차와 선택 수강권 |
| `status` | `text` | 처리 함수가 정한 waiting / confirmed / cancelled / expired |
| `wait_no` | `bigint?` | 잠금 안에서 발급하는 회차별 증가 순번 |
| `waited_at` | `timestamptz?` | 대기 요청의 판정 시각 t |
| `confirmed_at` | `timestamptz?` | 확정 처리 시각 |
| `confirmed_via` | `text?` | 확정 경로 member / automatic / admin |
| `reminder_created_at` | `timestamptz?` | 기본 NULL. 시스템 remind_classes가 이 예약의 class_reminder를 처음 생성한 21.created_at 사본이다. 업체 수락·발송 성공과 무관하다. |
| `closed_at` | `timestamptz?` | 취소·종료 시각 |
| `close_reason` | `text?` | 처리 함수의 종료 원인 |
| `attendance` | `text?` | 관리자 판정 present / absent |
| `checked_at` | `timestamptz?` | 출석 확인 시각 |
| `checked_by`, `app_action_id` | `uuid?` | 출석 확인 직원 A 또는 앱 관리자 사건 |

- **DB** · F(C,class_id) → classes, F(C,M,pass_id) → passes(C,M,id)로 M까지 확인한다. U(C,M,id), U(C,pass_id,id)는 18·19용이다. U(M,class_id) WHERE status IN (waiting,confirmed), U(class_id,wait_no) WHERE wait_no IS NOT NULL. 아래 상태표를 강제한다. reminder_created_at이 있으면 confirmed_at이 있고 상태는 confirmed 또는 cancelled여야 한다.
- **조회** · (class_id,status,wait_no)로 인원·후보, (M,status,class_id)로 내 일정·충돌, (pass_id,status,class_id)로 홀딩·회수를 찾는다. 순번 U는 종료된 행까지 번호 재사용을 막는다.
- **처리** · 등록 회원의 book_class·join_waitlist·cancel_booking·cancel_wait 및 get_calendar·list_my_bookings는 본인만 허용한다. 타인은 숫자 집계만 제공한다. 관리자는 admin_book·admin_cancel_booking·admin_cancel_wait·set_attendance를 쓴다. 시스템은 조건부 전이와 18 기록을 묶는다. 마감 후 대기를 종료한 뒤 대리로 새로 예약하면 새 행이다. 센터 보존한다.
- **시작 전 알림** · 센터 잠금 아래 유효 확정과 수신 조건을 재검사하고 21 신규 생성·적격 기기의 24 추가와 같은 거래에서만 reminder_created_at을 NULL에서 한 번 채운다. 취소·출석 정정·21 및 24 삭제 후에도 예약과 함께 보존한다. 재예약은 새 id에 NULL로 시작한다. 표식만 기록할 때는 상태·출석·수강권 변동이 없어 18·19를 추가하지 않는다.
- **예** · B1, C1, M1, L1, P1, confirmed, 2번, 15일 09시 대기, 16일 10시 automatic.

대기 쌍(wait_no·waited_at), 확정 쌍(confirmed_at·confirmed_via), 종료 쌍(closed_at·close_reason), 출석 묶음(attendance·checked_at·처리자 한 명)은 각각 모두 존재하거나 모두 비어야 한다. 순번은 양수다. automatic은 대기 필수, member 확정은 대기 없음, admin은 둘 다 가능하다.

| 상태 | 대기 | 확정 | 종료 | 출석 |
|---|---|---|---|---|
| waiting | 필수 | 없음 | 없음 | 없음 |
| confirmed | 승격이면 보존 | 필수 | 없음 | 선택 |
| cancelled | 원래 값 유지 | 원래 값 유지, 미확정이면 대기 필수 | 필수 | 확정된 적이 있을 때만 과거 값 허용 |
| expired | 필수 | 없음 | 필수 | 없음 |

종료 코드는 `member_cancel / admin_cancel / class_cancel / disconnect / withdrawal / revoke / shorten / hold_cancel / deadline / ineligible`이다. deadline·ineligible은 expired 전용이다. 대기 직접·대리 취소는 cancelled, 마감·자격 상실 등 자동 대기 종료는 expired다. 폐강 시 확정 건은 cancelled다.

<a id="s18"></a>

### 18. booking_events · 예약 사건

한 시도의 생성 또는 상태·출석 변경 한 건이다. 이전 값을 보존한다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `center_member_id`, `booking_id` | `uuid` | 변경한 예약에서 확인한 소속·주인·시도 |
| `event_no` | `bigint` | 서버가 잠금 내 발급한 시도별 순번 |
| `event_kind` | `text` | 서버 분류 create / promote / cancel / expire / attendance |
| `from_status` | `text?` | 생성 전에는 없음 |
| `to_status` | `text` | 변경 후 상태 |
| `old_pass_id` | `uuid?` | 이전 수강권 |
| `new_pass_id` | `uuid?` | 변경 후 수강권 |
| `old_attendance`, `new_attendance` | `text?` | 변경 전·후 출석 |
| `actor_kind` | `text` | 검증한 member / admin / app_admin / system |
| `admin_id`, `app_action_id` | `uuid?` | 처리 직원 A 또는 앱 관리자 사건 |
| `reason_code`, `note` | `text?` | 종료 코드·관리자 설명 |

- **DB** · F(C,M,booking_id) → bookings(C,M,id), F(C,M,old_pass_id) → passes(C,M,id), F(C,M,new_pass_id) → passes(C,M,id). U(booking_id,event_no), 순번 양수. admin만 A, app_admin만 [앱 관리자 사건](#app-admin)이 필수다. 나머지 참조는 NULL이다. 상태·출석 코드는 17과 같다. 아래 전이별 필수값을 검사한다.
- **조회** · U로 시도별 최초부터 최종 사건을 재생한다.
- **처리** · 17의 생성·상태 전이·출석 처리 함수가 빠짐없이 추가한다. 실제 이전 상태·수강권·출석과 대조한다. 관리자만 소속 처리 이력을 확인하고 등록 회원은 본인 일정·출석 결과만 본다. 시작 후 confirmed에만 출석과 정정을 허용한다. 지난 수업 관리자 취소는 설명 필수다. 취소 후 출석 집계에서 제외해도 사건은 센터 보존한다.
- **예** · C1, M1, B1, 2, promote, waiting → confirmed, P1 → P1, system.

- create는 from_status·old_pass_id 없이 waiting 또는 confirmed로 시작한다. 이후 두 열은 필수다. new_pass_id는 생성·승격에 필수, 그 밖에는 NULL로 두고 이전 권을 유지한다. 변경은 관리자 승격만 가능하다.
- promote는 waiting → confirmed, cancel은 waiting 또는 confirmed → cancelled, expire는 waiting → expired다. cancel·expire에만 17의 종료 코드가 필수다. attendance는 confirmed → confirmed이며 관리자 한 명과 새 출석이 필수다. 출석 사건 외에는 두 출석 열을 비운다.

<a id="s19"></a>

### 19. pass_ledger · 수강권 변동 원장

발급부터 한 장에 발생한 한 번의 증감 또는 조건 변경이다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `pass_id` | `uuid` | 처리한 소속 수강권 |
| `booking_id`, `hold_id` | `uuid?` | 원인이 된 예약 또는 홀딩 |
| `entry_no` | `bigint` | 수강권별 서버 발급 순번 |
| `kind` | `text` | 처리 종류, 아래 표 |
| `total_delta`, `uses_delta` | `integer` | 전체·잔여 횟수 증감 |
| `cancels_delta` | `integer` | 취소 잔여 증감 |
| `hold_days_delta`, `holds_delta` | `integer` | 홀딩 잔여 일수·횟수 증감 |
| `old_end`, `new_end` | `date?` | 변경 전·후 종료일 |
| `actor_kind` | `text` | 검증한 member / admin / app_admin / system |
| `admin_id`, `app_action_id` | `uuid?` | 처리 직원 A 또는 앱 관리자 사건 |
| `reason_code` | `text` | 시스템이 정한 원인 코드 |
| `note` | `text?` | 관리자 설명 |

- **DB** · F(C,pass_id) → passes, F(C,pass_id,booking_id) → bookings(C,pass_id,id), F(C,pass_id,hold_id) → pass_holds(C,pass_id,id). U(pass_id,entry_no), 순번 양수. U(booking_id,kind) WHERE kind IN (debit,refund,cancel_use), U(pass_id) WHERE kind=issue. admin만 A, app_admin만 [앱 관리자 사건](#app-admin)이 필수다. 나머지 참조는 NULL이다. 아래 원인과 증감 형식을 검사한다.
- **조회** · 순번 U 역순으로 get_pass_history를 읽는다. 같은 거래의 동시각 변동도 정렬되므로 별도 created_at 후보를 생략한다.
- **처리** · 14·16·17 변경 함수가 실제 전후 차를 계산하고 원장과 함께 확정한다. 복구 전 같은 권·예약의 차감 존재를 확인한다. 정정은 원본을 수정하지 않고 조정으로 추가한다. 관리자는 센터 내역, 등록 회원은 본인 사용·복구·센터 조정만 필요한 열로 본다. 센터 보존한다.
- **예** · C1, P1, B1, 2, debit, 증감 (0,-1,0,0,0), system, promote.

원장의 증감은 전체·잔여·취소·홀딩 일수·홀딩 횟수 순이다. 미적용 값은 0이다. reason_code는 kind 또는 17의 종료 코드·`promote` 중 실제 원인이다. 아래 지정된 원인 ID만 필수이고 다른 ID는 NULL이다. 종료일은 issue에서 new_end만, change_end와 홀딩에서 전후 한 쌍, 그 밖에는 둘 다 비운다.

| kind | 원인 ID | DB 형식과 처리 시 대조 |
|---|---|---|
| issue | 없음 | 관리자, 최초 한도와 전체·잔여를 양수 또는 0으로 기록한다. 무제한 항목의 원장 증감은 0이다. 횟수제 0회 발급도 소진일을 계산한다. |
| debit | booking_id | (0,-1,0,0,0), 횟수제 확정에만 쓴다. |
| refund | booking_id | (0,+1,0 또는 -1,0,0), 한도가 있는 회원 직접 취소만 -1이다. |
| cancel_use | booking_id | (0,0,-1,0,0), 기간제의 한도 있는 회원 직접 취소다. |
| adjust | 없음 | 관리자·공백 아닌 note 필수, 전체와 잔여에 같은 0 아닌 증감, 나머지 0이다. |
| hold / hold_cancel / hold_end | hold_id | 앞 세 값 0, 신청은 (-일수,-1), 취소는 (+전일수,+1), 조기 종료는 (미사용 일수,0)이다. |
| change_end / revoke | 없음 | 관리자, 모든 증감 0이다. change_end는 전후 종료일을 남긴다. |

### 기간과 잔여를 함께 갱신하는 절차

1. 센터 쓰기 순서에 따라 잠근 뒤 회원의 홀딩 신청·취소·조기 종료 직전에 해당 센터 등록과 수강권 소유권, `revoked_at IS NULL`을 재검사한다. 센터의 대신 신청(V32)도 같은 센터의 등록 회원 수강권인지와 미회수를 재검사하고 아래 조건을 똑같이 적용한다. 하나라도 실패하면 홀딩·기간·한도·원장을 변경하지 않는다. 홀딩 신청은 연장 전 기간 안에서 오늘 이후(오늘 포함), 양 끝 포함 일수와 횟수 여유를 확인한다. 취소되지 않은 예정·진행 건이 하나라도 있거나 같은 권의 유효 예약·대기가 해당 날짜에 있으면 거절한다. 오늘 이미 시작한 예약도 포함한다.
2. 신청은 일수만큼 종료일을 늘린다. 회원 취소는 시작 전에만 일수와 횟수를 모두 복구한다. 진행 중 조기 종료는 오늘까지 이용을 제한하고 미사용 일수만 복구한다. 취소·조기 종료·자동 정리는 `cancelled_at IS NULL AND ended_early_at IS NULL`인 건만 처리해 당일에도 중복 복구를 막는다. 복구 일수만 현재 종료일에서 빼서 별도 연장을 보존한다. 줄어든 범위에 예약·대기가 있으면 회원 변경 전부를 거절한다. 관리자 취소는 예정·진행 모두 전액 복구하고 범위 밖 건을 자동 정리한다.
3. 회원 요청과 별도로 회수·단축 처리 중 시스템이 예정 홀딩 전부 취소, 진행 중은 오늘까지로 정리한다. 단축은 오늘·시작일 이상인 입력일을 최종값으로 쓴다. 이 경우 홀딩 원장의 전후 종료일을 동일하게 두고 change_end에만 변경을 반영해 이중 차감을 막는다. 회수는 모든 예정 건, 단축은 새 범위 밖 예정 건만 취소한다. 시작한 예약은 유지한다.
4. 횟수제 확정은 remaining_uses > 0 조건으로 한 행 변경을 확인한다. 직접 취소는 한도가 있으면 양수일 때만 1을 쓴다. 대기·관리자·자동 취소는 한도를 쓰지 않는다. 만료·회수권도 원래 권에 복구하되 회수를 풀지 않는다. 대기·출석·결석은 원장을 만들지 않는다. 발급부터 다섯 증감의 합을 적용 가능한 현재 값과 각각 대조한다.
5. 발급·예약·취소·횟수 조정 직후 `exhausted_on`을 계산한다. 횟수제 잔여가 0이고 미래 확정 예약이 없으면 마지막 예약 시작일과 0이 된 날 중 늦은 날을 소진일로 쓴다. 예약이 없으면 0이 된 날을 쓴다. 따라서 예정 예약 없이 전체·잔여 0회로 발급하면 발급일이 소진일이다. 저장값이 없으면 조회 때도 위 규칙으로 소진일을 계산한다. 기간제이거나 미래 확정 예약이 있거나 잔여가 양수로 복구되면 소진일을 비운다. 홀딩 중 → 시작 전 → 소진 → 사용 중 순으로 표시한다. 시작 전과 0회 카드도 종료일까지 보인다. 종료일 다음 날부터 카드를 숨기고 이력은 유지한다.

### 예약 판정과 승격

- 등록·노출·미폐강·동일 센터와 소유자·미회수·허용 종류·수업일 유효기간 및 홀딩 제외·횟수제 잔여를 확인한다. 오늘이 시작일 전이면 수업일과 무관하게 신규 사용을 막는다. 기존 대기는 실제 승격 시점에 검사하며 이미 확정된 예약은 유지한다. 같은 M의 다른 유효 예약·대기에 `기존 시작 < 새 종료 AND 새 시작 < 기존 종료`이면 거절한다. 다른 센터와 맞닿은 구간은 허용한다. 승격 대상 자신의 행은 제외한다.
- 회원 예약은 `opens_at ≤ t < booking_closes_at`에 빈자리 필요, 가득 차면 CLASS_FULL만 반환한다. 대기는 같은 구간이면서 취소 마감 전, 만석 이상·대기 여유가 필요하다. 센터 잠금 안에서 기존 최대 순번 다음 값을 배정한다. 현재 순위는 앞선 유효 대기 수 + 1이다. 조회는 마감된 미정리 행을 제외한다.
- 관리자 대리는 오픈·마감·정원 제한만 면제한다. 끝난 수업도 당시 유효한 권이면 가능하다. 유효 대기가 있으면 같은 행에서 선택 권을 변경할 수 있다. 대기 취소는 취소 마감 전 유효한 waiting, 예약 취소는 confirmed 조건으로 **요청한 예약 id만** 갱신한다. 관리자는 마감·수업 종료 뒤에도 확정 예약을 취소할 수 있다. 회원 예약 취소는 t가 취소 마감 전이어야 한다. 승격 뒤 대기 취소에는 상태 변경을 알린다. 직접 예약·대기 요청을 서로 자동 변환하지 않는다.
- 폐강은 먼저 회차를 닫고 전원 복구·대기 종료 후 승격하지 않는다. 대량 변경은 최종 자격과 전체 정리 대상을 먼저 정한다. 대상 대기 종료 → 예약 취소·복구 → 빈자리가 난 회차별 한 번씩 `core.promote_waitlist` 순이다. **한 일괄 변경 안에서만 (starts_at,id) 오름차순**, 독립 요청은 먼저 센터 잠금을 얻은 순서다.
- 승격은 원인 요청의 t가 취소 마감 전이면 예약 마감 뒤에도 가능하다. 미폐강·정원 미만인 동안 wait_no 순으로 등록·권 소유·센터·종류·미회수·수업일 기간·홀딩·잔여를 다시 본다. 탈락자는 종료하고 다음 사람을 검사한다. 자격이 있으면 같은 행 확정·차감·이력·알림을 함께 쓴다. 좌석이 차면 뒤 순번은 건드리지 않는다. [정지 중에는 자동 승격을 보류하고 복구 시 취소 마감 전인 수업만 다시 검사한다](#app-admin).

## 공지와 발송

<a id="s20"></a>

### 20. announcements · 공지

한 센터에 게시한 글 하나다. **변경형**(V38부터). 지운 글은 제목과 본문 없이 행만 남는다.

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `center_id`, `admin_id` | `uuid` | 작성 센터와 관리자 |
| `title`, `body` | `text?` | 입력한 제목과 본문의 지금 값. 지운 글만 둘 다 NULL이다 |
| `is_pinned` | `boolean` | 고정 여부의 지금 값 |
| `published_at` | `timestamptz` | 서버 게시 시각. 고쳐도 그대로다 |
| `deleted_at` | `timestamptz?` | 지운 시각(V38). NULL이면 게시 중이다 |

- **DB** · U(C,id), 제목·본문 공백 불가와 상한 100자·5,000자. V33부터 `admin_id`와 `app_action_id` 중 정확히 하나가 있다. 직원은 (C,admin_id) → 04, 앱 관리자는 `private.center_actions`의 같은 `publish_announcement` 사건을 가리킨다. 고치거나 지워도 이 두 열은 처음 올린 사람 그대로다. `announcements_deleted_check`가 제목·본문의 유무를 `deleted_at`과 맞춘다.
- **조회** · (C,is_pinned DESC,published_at DESC,id)로 고정 우선 최신순과 같은 시각의 순서를 정한다. 목록은 페이지 없이 지우지 않은 글 전체를 준다.
- **처리** · 관리자 publish_announcement가 등록 회원 대상 알림과 함께 생성한다. list_announcements·get_announcement는 등록 센터와 해당 관리자에게만 제공한다. V38부터 update_announcement가 제목·본문·고정을 바꾸고 delete_announcement가 지운다. 21의 외래 키와 이력이 이 행을 가리키고 27이 지워진 공지를 알려야 해서 행은 남긴다. 되돌리는 기능이 없으므로 글은 남기지 않는다.
- **예** · G1, C1, A1, 휴관 안내, 25일은 쉽니다, true, 15일 12시.

<a id="s21"></a>

### 21. notifications · 개인 알림

회원 한 명에게 생성한 한 사건의 앱 내 메시지다. 기기가 없어도 독립적으로 남는다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `member_id`, `center_id` | `uuid` | 수신 계정의 회원과 발생 센터 |
| `kind` | `text` | 서버의 아래 12종 |
| `event_key` | `text` | 시스템이 종류와 원인으로 만든 중복 방지 키 |
| `title`, `body` | `text` | 서버가 만든 제목과 당시 요약 |
| `registration_result` | `text?` | 승인·거절 결과 approved / rejected |
| `class_id` | `uuid?` | 관련 회차 |
| `class_date` | `date?` | 당시 수업일 |
| `push_before` | `timestamptz?` | class_reminder에만 필수인 당시 시작 시각. 다른 종류는 NULL |
| `pass_id` | `uuid?` | 관련 권 |
| `announcement_id` | `uuid?` | 관련 공지 |
| `read_at` | `timestamptz?` | 최초 읽음 처리 시각 |

- **DB** · F(member_id) → members ON DELETE CASCADE, U(member_id,event_key), U(member_id,id). F(C,class_id) → classes, F(C,pass_id) → passes, F(C,announcement_id) → announcements. 아래 종류별 필수 묶음 외 참조·결과·수업일은 NULL이다.
- **조회** · (member_id,C,created_at DESC,id)로 센터 목록, (member_id,created_at DESC) WHERE kind IN (registration,disconnected)로 전역 예외, (created_at)로 30일 정리.
- **처리** · 시스템이 아래 규칙으로 생성한다. 관리자는 개인 내역에 접근하지 못한다. 본인의 list_notifications·mark_read·mark_all_read는 선택한 등록 센터와 모든 센터 예외만 대상으로 한다. 해제 중 일반 알림은 숨기고 같은 계정 재승인 시 30일 미만만 복원한다. 30일 경과 또는 탈퇴 시 삭제하며 인계하지 않는다.
- **예** · N1, C1, promoted, promoted:B1, 대기 예약 확정, 20일 기초 수업, L1, 2026-12-20.

| kind | 필수 묶음과 원인 키 재료 | 발생 조건 |
|---|---|---|
| registration | registration_result, 독립 사건 UUID | 승인·거절. 신청 FK와 동의·신청 내용 없이 카드 삭제 후에도 유지 |
| disconnected | 별도 참조 없음, 해제 사건 UUID(V8은 그 해제가 만든 09 사본 id) | 관리자 해제만 취소·복구된 예약과 마감 후 유지된 예약을 구별해 한 건 |
| booked / promoted | class_id·class_date, 예약 id | 직접·대리 확정(대기자 대리 포함) / 자동 승격 |
| booking_cancelled / wait_ended | class_id·class_date, 예약 id | 직접·대리·권 변경 예약 취소 / 마감·자격 상실·대리 취소·권 변경 대기 종료 |
| class_cancelled | class_id·class_date, 회차 id | 폐강 당시 예약·대기 회원마다 한 건만 |
| class_reminder | class_id·class_date·push_before, 예약 id | 17.reminder_created_at IS NULL인 유효 확정이며 confirmed_at ≤ remind_at ≤ t < starts_at. 삽입 직전 실제 시각과 공통 기본값 clock_timestamp()으로 기록한 21.created_at 모두 push_before(시작 시각) 미만이어야 한다. 저장 시각이 경계 이상이면 해당 예약의 신규 21·표식·24만 원자적으로 취소하고 0건 처리 |
| pass_expiring | pass_id, 권 id와 현재 ends_on | 한국 날짜가 종료 5일 전인 미회수권, 소진 포함 |
| pass_issued / pass_changed | pass_id, 발급 또는 변경 대표 원장 id | 발급 / 관리자 회수·기간·횟수 변경·홀딩 취소, 센터의 대신 홀딩 신청(V32). 본문은 전후 값과 정리된 예약·대기 건수([문구](07-api-specification.md#notice-text)) |
| announcement | announcement_id, 공지 id | 게시 즉시(V33). 제목 “새 공지”, 본문은 게시할 때의 공지 제목. 공지를 고치거나 지워도 그대로 남는다(V38) |

발생 센터 잠금 아래 일반 알림 생성 직전에 active와 현재 소유자를 다시 확인한다. 수강권은 M의 현재 회원, 예약은 해당 신청의 M과 대조한다. 예약 작업도 같은 검사와 종료일 재검사를 거친다. 위 첫 두 종류만 연결 예외다. 회원의 대기 신청·직접 대기 취소, 연결 종료·탈퇴의 본인 건별 알림은 없다. 해제 중 사건은 소급하지 않는다. 폐강은 개별 취소·종료 알림을 대체한다. 지난 회차 대리는 과거 기록임을 문구에 밝힌다. 열 때 접근을 다시 확인하고 거절·해제는 이동하지 않는다. push_before부터 발송 준비·수신·복귀 표시를 생략하며 기존 내역은 유지한다.

<a id="s22"></a>

### 22. notification_preferences · 종류별 푸시 설정

한 회원이 한 종류에 적용한 기기 공통 설정이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `member_id` | `uuid` | 본인 |
| `kind` | `text` | 회원이 고른 21의 12종 중 하나 |
| `enabled` | `boolean` | 기본 true, 회원 변경 |

- **DB** · PK(member_id,kind), F(member_id) → members ON DELETE CASCADE.
- **조회** · PK로 전체 목록과 한 종류를 모두 조회한다.
- **처리** · 회원 set_push_preferences가 삽입·수정한다. 관리자는 접근 불가다. 시스템은 누락을 켜짐으로 보고 01 전체 스위치와 AND로 발송만 제어한다. 탈퇴 시 삭제한다.
- **예** · N1, promoted, false.
- **구현** · [V37](../../backend/src/main/resources/db/migration/V37__push_preferences_and_delivery.sql). 행이 없으면 켜짐이라 기존 회원의 행을 미리 만들지 않는다.

<a id="s23"></a>

### 23. push_devices · 기기 등록

하나의 푸시 토큰과 현재 수신 회원·세션 연결이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `member_id` | `uuid` | 본인 |
| `session_id` | `uuid` | 등록한 32 세션(회원 기준선 단계에서 FK로 확정) |
| `token` | `text` | 앱이 등록한 기기 토큰 |
| `platform` | `text` | 앱 플랫폼 ios / android |
| `registered_at` | `timestamptz` | 서버의 최근 등록 시각 |

- **DB** · F(member_id) → members ON DELETE CASCADE, F(session_id) → 32(id) ON DELETE CASCADE, U(token), U(member_id,session_id), U(member_id,id), 토큰 공백 불가(앱 입력 4096자 이하).
- **조회** · 회원·세션 U로 발송 대상과 현 등록을, 토큰 U로 인계 대상을 찾는다.
- **처리** · 회원 register_device가 로그인·복귀 시 갱신한다. 같은 토큰·회원·세션에 표시 이력이 유지된 정상 갱신만 기존 id를 유지한다. 첫 등록은 새 id를 발급한다. 토큰·회원·세션 변경 또는 reset=true(V·표시 기록 유실 포함)이면 같은 회원·세션 또는 제출 토큰과 일치하는 기존 행 전체(최대 두 건)와 종속 24를 삭제하고 같은 거래에서 새 id 한 건을 등록한다. 다른 등록과 21은 유지한다. remove_device 성공 후 해당 세션만 로그아웃한다. 삭제 실패 시 로그아웃을 멈춘다. 시스템은 사라진 세션·무효 토큰을 정리하며 과거 응답으로 재등록을 지우지 않게 id·세션·등록 시각을 비교한다. 관리자와 일반 조회에 원문을 숨긴다. 탈퇴 시 삭제한다.
- **예** · V1, N1, S1, demo-token, ios, 15일 10시.

<a id="s24"></a>

### 24. push_outbox · 기기별 발송 대기

알림 하나를 수신 기기 한 곳에 보내는 작업이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `member_id` | `uuid` | 알림에서 복사한 수신자 |
| `notification_id`, `device_id` | `uuid` | 발송 함수가 고른 알림과 기기 |
| `status` | `text` | 기본 pending, sending / sent / skipped / failed |
| `attempts` | `integer` | 기본 0, 작업자가 점유할 때 증가 |
| `approved_attempt` | `integer?` | 기본 NULL. 현 점유에서 발송을 승인한 시도 번호 |
| `available_at` | `timestamptz` | 서버가 정한 최초·재시도 가능 시각 |
| `lease_until` | `timestamptz?` | 작업 점유 만료 |
| `last_error_code` | `text?` | 발송기가 정규화한 오류 코드(영문 소문자와 밑줄) |
| `ticket_id` | `text?` | 업체가 신호를 받고 준 번호. 영수증을 확인하면 지운다 |
| `ticket_at` | `timestamptz?` | 번호를 받은 시각. 하루가 지나면 확인을 그만둔다 |
| `ticket_registered_at` | `timestamptz?` | 보낼 때의 23 등록 시각. 늦은 영수증이 새 등록을 지우지 않게 대조한다 |
| `receipt_due_at` | `timestamptz?` | 다음에 영수증을 물을 시각 |

- **DB** · U(notification_id,device_id), F(member_id,notification_id) → notifications(member_id,id), F(member_id,device_id) → push_devices(member_id,id), 둘 다 ON DELETE CASCADE. attempts ≥ 0, sending일 때만 lease_until 필수다. approved_attempt는 NULL 또는 attempts와 같은 양수다.
- **조회** · (status,available_at)로 준비 건, (lease_until) WHERE status=sending으로 점유 만료, (device_id)로 기기 삭제 시 자식을 찾는다.
- **처리** · 회원·관리자 접근 불가다. 생성 당시 발송 가능한 기기만 추가한다. 커밋 후 전용 작업자가 조건부 점유하고 직전 소유·세션·두 설정·현재 센터 연결(등록 결과와 관리자 해제 요약은 제외)를 재검사한다. 불허는 skipped, 성공 sent, 재시도는 pending, 최종 실패 failed다. 만료 점유를 회수하고 시도 번호까지 맞을 때만 결과를 반영한다. 등록 교체·표시 이력 유실 복구 등으로 부모 기기를 삭제하면 모든 상태의 발송 행도 제거한다. 새 기기에 이전 발송을 복사하지 않는다. 외부 응답 유실에 따른 중복은 알림 id로 구별한다. S6는 재점유를 포함해 승인 번호를 NULL로 초기화한다. S7은 유효 점유와 NULL을 조건으로 허용 시 attempts를 approved_attempt에 원자적으로 기록한 한 건만 반환한다. 중복은 무변경 0건이며 S8은 같은 승인 번호도 확인한다. 준비 거래의 롤백이 확정된 경우에만 유효한 같은 점유로 준비를 재시도한다. 승인 응답 유실은 발송 없이 만료 후 재점유하고 업체 응답 유실은 S8에서 재시도 대기로 돌려 외부 중복이 가능하다.
- **예** · N1, 알림 F1, V1, pending, 0, 16일 10시.
- **구현** · [V37](../../backend/src/main/resources/db/migration/V37__push_preferences_and_delivery.sql). 티켓 열 네 개는 업체의 영수증 확인에 필요해 더했다. 네 열은 함께 있거나 함께 NULL이고 sent에만 있다. V37 전에 쌓인 21에는 24를 만들지 않는다. 30일이 지난 21과 함께 연쇄로 지워진다.

## 실행과 운영

<a id="s25"></a>

### 25. command_results · 요청 결과

한 처리자의 한 동작과 요청 UUID에 대한 최종 결과다. 업무 행 삭제를 방해하지 않는다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `actor_kind` | `text` | 진입점이 확인한 member / admin / app_admin |
| `actor_id` | `uuid` | 회원 N, 센터 관리자 A 또는 당시 37의 qualification_id 사본 |
| `operation` | `text` | 서버가 정한 변경 동작명 |
| `request_id` | `uuid` | 클라이언트가 한 시도에 부여한 값 |
| `input_hash` | `bytea` | 서버의 정규화 인자 SHA-256 |
| `result_code` | `text` | 처리 함수의 성공 코드. 최종 거절은 롤백되어 남지 않는다(사용자 결정 2026-12-20) |
| `result_ref` | `uuid?` | 결과 대상 id 사본. V19의 계정 변경은 대상 U만 저장 |
| `device_session_id` | `uuid?` | 기기 등록 결과의 원 세션 ID 사본. 세션 삭제 후에도 최소 보관 기간을 지키므로 FK 없음 |

- **DB** · PK(actor_kind,actor_id,operation,request_id). FK 없음. 해시 32바이트, 동작·결과 공백 불가.
- **조회** · PK로 선행 결과와 계정별 정리 대상을 찾는다. (result_ref) WHERE result_ref IS NOT NULL로 신청 삭제 시 동작 종류와 함께 참조를 비운다. V20은 request_join·reject_join만 비우고 같은 UUID인 다른 동작의 결과는 보존한다.
- **처리** · 시스템 전용이다. 실행 시 키 단위 직렬화 후 회원·관리자 권한을 확인한 호출에만 기존 코드와 남은 대상 id를 반환한다. 다른 인자면 REQUEST_CONFLICT다. 잔여 등은 재조회한다. 신청 삭제 때 result_ref를 비우고 복원하지 않는다. 탈퇴 시 계정 종속 결과를 지운다. 기기 등록은 검증한 세션도 입력 해시에 포함하며 늦은 재시도를 막도록 해당 세션이 유효한 동안 결과를 보존한다. 생성 30일 경과 시 정리한다. 기기 등록은 추가로 원 세션 소멸이 필요하다. V13에서 기존 결과는 23으로 확인 가능한 원 세션을 복사하고, 불명이면 회원의 세션이 모두 사라진 뒤 정리한다.
- **예** · member, N1, book_class, R1, 32바이트 요약, OK, B1.

<a id="s26"></a>

### 26. private.pending_commands · 거래 안 문맥 행

검사를 마친 변경 요청 하나의 실행 문맥이다. 같은 거래 안에서만 존재하며 행 단위 보안의 근거로 쓰고 거래가 끝나기 전에 지운다. 커밋된 행은 항상 0건이다(동시성 단순화 결정 1·2, 시험 N0-a). 재전송도 별도 id를 갖는다. **추가형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `received_at` | `timestamptz` | 판정 시각 t(Spring 주입 `Clock` 시각, 사용자 결정 2026-12-20) |
| `center_id` | `uuid?` | 검증 대상 센터 사본, 전체 탈퇴만 NULL |
| `actor_kind` | `text` | 검증한 member / admin / app_admin / system |
| `actor_id` | `uuid?` | 회원 N, 센터 직원 A 또는 당시 37의 qualification_id 사본 |
| `auth_user_id`, `session_id` | `uuid?` | 검증한 계정·세션 사본 |
| `reauthenticated_at` | `timestamptz?` | 탈퇴용 검증된 최근 비밀번호 확인 시각 |
| `operation` | `text` | 진입점이 정한 변경·예약 작업명 |
| `request_id` | `uuid` | 호출자 요청 키 또는 시스템 작업 UUID |
| `arguments` | `jsonb` | 실행에 필요한 최소 업무 인자 객체 |

- **DB** · 기본 id만 PK다. 업무·세션 FK와 요청 키 U 없음. system은 actor_id·계정·세션 없음, 나머지는 모두 필수다. request_withdrawal만 member·재인증 필수·센터 없음이며 다른 동작은 재인증 없음·센터 필수다. arguments는 객체다. 전환 전의 `arrival_vxid`·`observed_vxids`와 그 정렬 색인은 도착 순서 보장을 요구에서 빼면서 없앴다.
- **조회** · PK 단건 조회 외 추가 인덱스 없음. 실행 통로가 같은 거래에서 받은 접수 id로 찾는다.
- **처리** · 조합 함수가 검사 뒤 추가하고 실행 통로가 같은 거래 안에서 지운다. 회원과 관리자는 자기 기능을 통해서만 간접으로 쓴다. 일시 실패는 저장점 없이 오류로 거래 전체가 롤백되므로 행도 함께 사라진다.
- **예** · Q1, 16일 15:59:59.500, C1, member, N1, U1, S1, cancel_booking, R2, `{"booking_id":"B1"}`.

25·26에는 비밀번호·인증번호·토큰·프로필 원문·동의 원문·전체 응답을 남기지 않는다. 신청과 동의를 재구성할 별도 로그를 만들지 않는다. 26의 인자는 동작별 허용 목록으로 검증한다. 같은 요청 키의 동시 재전송은 25 요청 키 잠금으로 직렬화한다. 탈퇴는 25에 회원 결과를 새로 남기지 않고, 같은 거래에서 계정과 세션을 지우므로 재전송은 세션 부재로 거절된다. 최종 결과 삽입이 충돌하면 업무 효과까지 롤백한 뒤 기존 결과를 다시 읽는다. 시스템 작업은 25 대신 상태 조건과 원장·사건 중복 방지를 사용한다.

<a id="s27"></a>

### 27. private.account_deletions · 축소(새 기준선에서 만들지 않는 안)

전환 전에는 DB 정리를 확정한 뒤 Supabase Auth 계정 삭제가 끝나지 않은 작업을 재시도하는 표였다. 자체 인증에서는 탈퇴와 가입 미완료 정리가 회원 정리와 31~33 삭제를 한 거래에서 끝내므로(동시성 단순화 결정 5) 외부 삭제 재시도가 없다. 제안안은 새 기준선에서 이 표를 만들지 않는 것이다. 정리 작업의 중복 실행은 31 행의 존재와 계정 단위 잠금으로 막는다. 확정은 골격 단계에서 한다. 전환 전 열 정의는 `git show 51030d8:docs/backend/04-table-specification.md`의 27절에 있다.

<a id="s28"></a>

### 28. api.app_versions · 최소 지원 빌드

플랫폼 하나의 공개 업데이트 안내다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `platform` | `text` | 운영자가 지정한 ios / android |
| `minimum_build` | `integer` | 최소 지원 빌드 |
| `latest_build` | `integer` | 최신 빌드 |
| `store_url` | `text` | 스토어 이동 주소 |

- **DB** · PK(platform), 0 ≤ minimum_build ≤ latest_build, 주소 공백 불가. FK 없음.
- **조회** · 플랫폼 PK 단건 조회 외 추가 인덱스 없음.
- **처리** · V15의 O4 `private.release_version`이 플랫폼별로 생성하고 기존 최신 빌드보다 낮은 값은 거절한다. 로그인 전·회원·관리자 모두 이 네 열만 읽는다. 시스템은 최소 미만 강제 업데이트, 최신 미만 안내에 사용한다. 지원 중 행은 유지한다.
- **예** · android, 100, 104, https://example.org/store/android.

<a id="auth-tables"></a>

## 인증 표

자체 인증의 계정·세션·갱신 토큰·인증번호 시도·비밀번호 실패·가입 여부 조회 집계·앱 관리자 자격·일반 소속 표다(결정 D9·D10·D17, 35는 사용자 결정 2026-12-20). 모두 비노출 스키마에 두고 ENABLE·FORCE RLS를 적용한다. 앱·관리자 웹은 직접 읽거나 쓰지 않는다. Spring의 인증 처리는 전용 함수(소유 `gym_auth`, 36의 조회 집계는 `gym_registered_lookup`, SECURITY DEFINER)로만 접근하고 JPA 엔티티를 두지 않는다(결정 D2, 사용자 결정 2026-12-20). `gym_app`에는 인증 표 권한이 없다(인증 단계 V2에서 확정, [06](06-security.md#roles)). 비밀번호·인증번호·토큰 원문은 어디에도 저장하지 않고 해시만 둔다. V13의 33 만료 시각 인덱스와 V17의 관리자 확장 외에 31~35의 열 이름·타입·인덱스는 V2(`backend/src/main/resources/db/migration/V2__auth_tables_functions.sql`)로 확정했다. 31~35는 모두 공통 규칙의 created_at·updated_at을 둔다. 회원 발송 수·실패 수를 세는 창은 판정 시각(서버 주입 Clock) 이하의 행만 센다.

<a id="s29"></a>

### 29. 세션 미러 · 폐기

전환 전 `private.auth_session_mirror`는 우리 역할이 `auth.sessions`를 읽을 수 없어 Auth 트리거가 채우던 사본이었다. 세션이 [32](#s32)에 직접 있으므로 표·트리거·정책(`session_mirror_writer_*`, `admin_flag_session_cleanup_*`)·실행 소유자 `gym_session_mirror`·정기 대조 `private.reconcile_auth_mirrors`를 모두 폐기한다([전환 결정](spring-migration-decision.md) 6절). 전환 전 명세와 8-9 실측은 `git show 51030d8:docs/backend/04-table-specification.md`와 [8-9 기록](evidence/2026-12-17-first-migration.md)에 남아 있다.

<a id="s30"></a>

### 30. 관리 표시 미러 · 폐기

전환 전 `private.auth_admin_flag_mirror`는 `auth.users.raw_app_meta_data`의 관리 표시를 옮긴 사본이었다. 관리자 전용 계정 여부는 [31](#s31)의 열로 직접 둔다. 표·트리거(`gym_admin_flag_*`)·함수 `private.mirror_admin_flag`·실행 소유자 `gym_admin_flag_mirror`를 폐기한다.

<a id="s31"></a>

### 31. private.accounts · 계정

로그인 계정 하나다. 전환 전에는 `auth.users` FK를 대신 받는 열 하나짜리 표였으나, 자체 인증에서는 이 표가 실제 계정이다(결정 D9). 회원 계정은 번호로, 관리자 계정은 아이디로 로그인한다(관리자 웹 U8). **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `kind` | `text` | 서버가 정한 member / admin. 최초 앱 관리자는 운영 CLI로, 센터 관리자는 내부 발급 함수로 만든다 |
| `phone` | `text?` | 인증번호로 확인한 번호. 010 뒤 8자리(V40). member만 |
| `login_id` | `text?` | 관리자 전역 고유. 신규 값은 양끝 공백 제거·소문자화한 영문, 숫자, 점, 밑줄, 하이픈 4~30자 |
| `temporary_hash` | `text?` | 센터 발급·재발급용 BCrypt. 설정된 동안 password_hash는 직전 본 값의 재사용 대조에만 사용 |
| `temporary_until`, `temporary_used_at` | `timestamptz?` | 임시 해시와 함께 발급 후 24시간 기한을 기록하고 첫 인증 성공 때 사용 시각을 기록한다 |
| `password_hash` | `text?` | 비밀번호 해시(BCrypt, 강도 12, 인증 단계 확정). 설정 전 NULL |
| `password_changed_at` | `timestamptz?` | 마지막 비밀번호 설정 시각 |
| `last_sign_in_at` | `timestamptz?` | 마지막 로그인 시각 |
| `last_otp_sent_at` | `timestamptz?` | 마지막 인증번호 발송 시각, 미완료 정리 기준 |

- **DB** · 기본 PK(id). 01·04의 auth_user_id가 이 id를 참조한다(공통 규칙의 RESTRICT). U(phone) WHERE phone IS NOT NULL, U(login_id) WHERE login_id IS NOT NULL. member는 phone 필수·login_id 없음, admin은 login_id 필수·phone 없음. 번호 형식은 01과 같다. password_hash와 password_changed_at은 함께 NULL이거나 함께 값이 있다.
- **조회** · 두 부분 U로 로그인·가입 분기와 번호 변경 충돌을 찾는다. (last_otp_sent_at) WHERE kind=member로 미완료 정리 후보를 찾는다.
- **처리** · 인증번호 확인에 성공한 번호에 계정이 없으면 이때 member 계정을 만든다(인증 단계 확정, [01 9장](../foundation/01-tech-stack.md#가입-절차)). 비밀번호 설정은 password_hash와 password_changed_at을 함께 쓴다. 번호 변경은 계정 단위 잠금 아래 31·01의 phone을 함께 바꾼다. 탈퇴·미완료 정리는 01 삭제와 04 계정 FK 해제 뒤 같은 거래에서 31 행을 지우며 32·33이 함께 사라진다. 관리자 계정은 kind=admin이다. 센터 초기화·코치 재활성화는 임시값을 교체하고 모든 32를 지운다. 코치 비활성화는 모든 32와 임시값을 폐기한다. 최초 변경 성공은 임시 관련 열을 비우고 제한 S를 종료한다. 앱 관리자 단독 복구는 본 비밀번호 해시를 바꾸고 모든 S를 삭제한다.
- **예** · U1, member, 01000000001, NULL, 해시, 01일 10:02, 01일 10:02, 01일 10:00.

<a id="s32"></a>

### 32. private.auth_sessions · 세션

한 기기(또는 브라우저)의 로그인 한 번이다. 접근 토큰의 `sid`가 이 행의 id다. 행이 없으면 세션이 끝난 것이다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `account_id` | `uuid` | 로그인한 31 계정 |
| `audience` | `text` | member_app / admin_web. 접근 토큰 대상 값과 같다(결정 D17) |
| `otp_purpose` | `text?` | 이 세션을 연 인증번호의 목적 sign_in / reset. 인증번호 확인으로 만든 세션만 값이 있다. A4가 찾기에서만 같은 비밀번호를 거절하는 데 쓴다(인증 단계 추가) |
| `otp_verified_at` | `timestamptz?` | 이 세션에서 마지막 인증번호 확인 시각 |
| `password_verified_at` | `timestamptz?` | 이 세션에서 마지막 비밀번호 확인 시각 |
| `last_active_at` | `timestamptz` | 마지막 활동 시각(관리자 자동 갱신 제외). 관리자 자동 로그아웃(U16) 판정에 쓴다 |
| `initial_only` | `boolean` | 기본 false. true는 관리자 첫 인증 뒤 10분만 유효한 제한 S로, 33을 만들지 않는다 |
| `app_otp_at` | `timestamptz?` | V35. 앱 관리자가 인증 앱 번호를 확인한 시각. 앱 관리자 S에만 필수이고 값이 없는 앱 관리자 S는 무효다. 다른 S는 NULL |
| `expires_at` | `timestamptz` | 일반 세션은 갱신 토큰 수명(30일)에 맞춘 최대 만료 시각, 제한 세션은 발급 후 10분 |

- **DB** · 기본 PK(id). F(account_id) → 31(id) ON DELETE CASCADE. otp_purpose와 otp_verified_at은 함께 NULL이거나 함께 값이 있다.
- **조회** · PK로 매 요청 세션 확인, (account_id)로 계정의 전체 세션을 찾는다. (expires_at)로 만료 정리 대상을 찾는다.
- **처리** · 로그인 성공 시 만든다. 회원 비밀번호 설정(A4)은 이 세션의 otp_verified_at 10분(가입·찾기) 또는 password_verified_at 10분(로그인 상태 변경, 사용자 결정 2026-12-20) 안에만 허용한다. 회원 비밀번호 로그인과 재확인이 password_verified_at을 쓴다. 로그아웃·갱신 토큰 재사용 감지는 그 세션 행을, 관리자 비밀번호 초기화(U17)와 탈퇴는 그 계정의 모든 세션 행을 지운다. 관리자 일반 변경은 로그인과 별도로 같은 S의 재확인 뒤 10분 안에만 허용하고 근거를 소진한다. 회원 A4와 관리자 일반 변경 완료는 같은 거래에서 그 계정의 다른 세션 행을 모두 지우고 이번 세션만 남기며, 비밀번호 찾기 완료도 같다(사용자 결정 2026-12-20). 최근 인증 판정은 가입 완료에 otp_verified_at 10분, 휴대폰 번호 변경에 password_verified_at 10분(사용자 결정 2026-12-20), 탈퇴에 password_verified_at 5분을 쓴다([auth 제약 설계](auth-constraint-design.md) 결정 4 유지). 비밀번호 재확인은 같은 세션의 password_verified_at만 갱신하는 방식으로 확정했다(사용자 결정 2026-12-20, 열 이름은 V2로 확정, [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)). 만료 행은 매시간 인증 정리 작업이 지운다. 기기 행 23의 session_id는 이 표를 참조하는 FK(ON DELETE CASCADE)라 세션 행을 지우는 모든 경로(로그아웃·재사용 감지·A4의 다른 세션 종료·탈퇴)에서 같은 거래에 해당 기기 행이 지워진다(회원 기준선 단계 확정).
- **예** · S1, U1, member_app, 01일 10:01, NULL, 01일 10:05, 31일 10:01.

<a id="s33"></a>

### 33. private.auth_refresh_tokens · 갱신 토큰

한 세션에 발급한 갱신 토큰 하나다. 회전할 때마다 새 행이 생긴다. **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `session_id` | `uuid` | 발급 대상 32 세션 |
| `token_hash` | `bytea` | 토큰 원문의 SHA-256 |
| `expires_at` | `timestamptz` | 발급 시각 + 30일 |
| `used_at` | `timestamptz?` | 회전에 쓰인 시각 |

- **DB** · 기본 PK(id). U(token_hash). F(session_id) → 32(id) ON DELETE CASCADE. 해시 32바이트.
- **조회** · U로 제시된 토큰을 찾고 (session_id)로 세션의 토큰을 찾는다. (expires_at)로 만료 정리 대상을 찾는다.
- **처리** · 갱신 요청에서 used_at이 NULL이고 만료 전이면 used_at을 쓰고 새 토큰 행을 만든다. 이미 쓰인 토큰이 다시 오면 재사용으로 보고 그 세션을 지워 모든 토큰을 무효로 한다(결정 D9). 회전 직후 응답 유실을 위한 허용 간격은 두지 않는다(인증 단계 확정. 응답이 끊겨 옛 토큰을 다시 보내면 세션이 끝나고 다시 로그인한다). 회전할 때 32의 expires_at을 새 토큰 만료로 늦춘다. 관리자 웹의 갱신 토큰은 HttpOnly 쿠키로 전달한다(결정 D17).
- **예** · RT1, S1, 32바이트 요약, 31일 10:01, NULL.

<a id="s34"></a>

### 34. private.otp_challenges · 인증번호 시도

한 번호에 보낸 인증번호 한 건과 그 확인 시도다. 속도 제한과 일일 상한의 근거로도 쓴다(결정 D10). **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `phone` | `text` | 정규화한 대상 번호 |
| `purpose` | `text` | sign_in(가입) / reset(비밀번호 찾기) / change_phone(번호 변경). 다른 목적의 확인에 쓸 수 없다 |
| `outcome` | `text` | sent(발송함, 기본값) / not_registered(찾기 대상 계정이 없어 발송하지 않은 거절 기록). 거절도 제한에 세기 위한 행 종류(인증 단계 추가, 검증 지적 반영) |
| `code_hash` | `bytea?` | 인증번호와 비밀 값을 섞은 해시(HMAC-SHA256, 목적·번호·인증번호를 섞음). not_registered 행은 NULL |
| `client_ip_hash` | `bytea?` | 요청 IP의 해시(같은 비밀의 HMAC-SHA256), IP별 제한용 |
| `sent_at` | `timestamptz` | 발송 판정 시각. 재요청 간격·발송 수·만료의 기준(인증 단계 추가) |
| `expires_at` | `timestamptz` | 발송 시각 + 180초 |
| `attempts` | `integer` | 기본 0, 확인 시도마다 증가 |
| `consumed_at` | `timestamptz?` | 확인 성공 시각 |

- **DB** · 기본 PK(id). FK 없음(가입 전 번호도 대상). attempts ≥ 0. outcome은 sent·not_registered이고 not_registered는 purpose=reset만. sent는 해시 32바이트 필수, not_registered는 해시 NULL. expires_at > sent_at.
- **조회** · (phone, sent_at DESC)로 최신 건과 번호별 발송 수, (client_ip_hash, sent_at)로 IP별 발송 수, (sent_at)로 전체 발송 수와 정리 대상을 찾는다.
- **처리** · 재요청은 같은 번호·같은 목적의 마지막 요청 뒤 60초부터 허용한다(01 9장 기준). 번호별·IP별·전체 요청 수와 일일 상한은 application.yml 값으로 검사한다. 같은 번호(advisory 72003) → 같은 IP(72006) 순서로 잠근 뒤 검사하고, 판정 시각은 잠금을 잡은 뒤 서버 주입 시각과 그 번호·IP의 기존 행 최대 sent_at(서버 시각 + 5분 이하인 행만) 중 늦은 값으로 올려 판정과 sent_at 기록에 쓴다. 그래서 늦게 잠금을 얻은 요청의 시각이 먼저 기록된 행보다 일러도 그 행을 빠뜨리지 않아 동시 요청도 재요청 간격·번호별·IP별 창·번호별 일일 상한을 넘지 않는다(전체 상한은 잠금으로 묶이지 않아 동시 요청 수만큼 넘칠 수 있다. 서버 시각 + 5분보다 먼 미래 시각의 행은 세지 않으므로 그런 행이 있으면 Retry-After가 실제보다 최대 5분 짧을 수 있다. 방식과 이유는 [이관 대응표](../../backend/docs/flyway-migration-map.md) V2 절, 미래 행 한계는 V3 절). 제한 검사는 가입 여부 판정보다 먼저 하고, 찾기(reset) 대상 회원 계정이 없거나 가입(01)을 마치지 않았으면 발송하지 않고 not_registered 행을 남긴 뒤 NOT_REGISTERED로 응답한다(가입 완료 확인은 회원 기준선 단계 V3에서 더함). 거절 행도 재요청 간격·번호별·IP별·전체·일일 제한에 똑같이 센다(같은 IP의 미가입 찾기 반복은 IP 상한에서 OTP_RATE_LIMITED). 시도 횟수가 상한(5회)에 닿거나 만료되면 그 건은 더 확인하지 않는다. 확인은 그 번호·목적의 가장 최근 sent 건만 본다. 성공하면 consumed_at을 쓰고 같은 거래에서 31 계정과 32 세션을 처리한다. 지난 행은 정리 작업이 지운다. 번호 평문을 담은 이 표의 행은 발송 시각(sent_at)부터 7일이 지나면 탈퇴 회원까지 매시간 정리한다(사용자 결정 2026-12-21, 제한 창 24시간 보존). 속도 제한은 모두 이 표로 센다(인증 단계 확정, 메모리 계수기 없음. 서버가 여러 대여도 같은 기준). 개발 환경은 가짜 발송기를 쓴다(결정 D8).
- **예** · O1, 01000000001, sign_in, sent, 해시, 해시, 01일 10:03, 1, 01일 10:00:40.

<a id="s35"></a>

### 35. private.password_failures · 비밀번호 실패

회원 로그인(A3), 관리자 로그인(AM1-login) 또는 회원·관리자 본인 재확인(password-check)의 비밀번호 비교 시도 한 건이다. 확정된 실패와 결과 미정 예약만 남는다(맞은 시도는 지운다). 실패 제한의 근거다(사용자 결정 2026-12-20, 인증 단계 추가, V17·V18 관리자 확장). **변경형**

| 열 | PostgreSQL | 의미와 값의 출처 |
|---|---|---|
| `kind` | `text` | login(회원 로그인) / admin_login(관리자 로그인. V35부터 앱 관리자의 인증 앱 번호 포함) / password_check(회원·관리자 재확인) / otp_replace(V35, 앱 관리자의 기기 교체. 비밀번호와 번호를 함께 센다) |
| `phone` | `text?` | login의 번호. 계정이 없는 번호도 같은 방식으로 기록한다. 형식이 틀린 입력이면 NULL |
| `session_id` | `uuid?` | password_check의 32 세션 |
| `client_ip_hash` | `bytea?` | login·admin_login의 요청 IP 해시(34와 같은 HMAC-SHA256). 회원과 관리자의 IP별 실패 수는 따로 센다 |
| `status` | `text` | pending(기본값, 비교 전 예약, 결과 미정) / failed(틀린 비밀번호로 확정). 둘 다 실패로 센다 |
| `failed_at` | `timestamptz` | 시도(예약) 판정 시각(서버 주입 Clock) |
| `cleared_at` | `timestamptz?` | 연속 실패 수를 0으로 되돌린 시각(성공, 또는 잠금이 끝난 뒤의 첫 시도) |
| `login_id` | `text?` | admin_login의 정규화 아이디. 계정이 없어도 기록하며 형식 오류는 NULL |

- **DB** · 기본 PK(id). phone과 login_id는 31을 참조하지 않는다. F(session_id) → 32(id) ON DELETE CASCADE. login은 login_id와 session_id가 NULL이다. admin_login은 phone과 session_id가 NULL이고 client_ip_hash가 필수다. login_id가 있으면 `[a-z0-9._-]` 4~30자다. password_check는 session_id가 필수이고 phone·login_id·client_ip_hash가 NULL이다. status는 pending·failed. 번호 형식은 31과 같다. 해시 32바이트. cleared_at ≥ failed_at.
- **조회** · (phone, failed_at) WHERE kind=login AND phone IS NOT NULL AND cleared_at IS NULL로 회원 번호별 연속 실패를, (login_id, failed_at) WHERE kind=admin_login AND cleared_at IS NULL로 관리자 아이디별 연속 실패를 찾는다. (session_id) WHERE session_id IS NOT NULL은 재확인 실패, (client_ip_hash, failed_at) WHERE client_ip_hash IS NOT NULL은 IP별 실패, (failed_at)은 정리 대상 조회에 쓴다.
- **처리** · 다음은 회원 예약 → 비교 → 확정 순서다. ① 비밀번호를 비교하기 **전에** 짧은 거래에서 잠금을 판정하고 pending 행을 넣는다(예약). login은 같은 번호(advisory 72004) → 같은 IP(72005) 순서로, password_check는 그 세션의 32 행 잠금으로 직렬화한다. ② 거래 밖에서 Spring이 비밀번호 해시를 비교한다(잠금·연결을 쥔 채 비교하지 않는다). ③ 틀리면 failed로 확정하고, 맞으면 그 예약을 지우고 같은 거래에서 그 번호 또는 그 세션의 미해제 failed 행에 cleared_at을 쓴다(세션 발급 또는 확인 시각 기록과 함께). 같은 거래에서 판정 시각보다 1분 넘게 이른 pending(확정 전에 끊긴 예약)도 해제하고, 1분 안의 pending은 비교 중인 동시 요청일 수 있어 해제하지 않고 결과대로 센다(회원 기준선 단계 V3 보완). 같은 번호·같은 세션의 미해제 행(pending 포함)이 5건이면 마지막 행 뒤 15분 동안 잠근다(LOGIN_LOCKED 429, Retry-After). login은 같은 IP의 1시간 창 행이 20건이어도 창이 빌 때까지 잠근다(해제와 무관하게 센다). 잠금 중에는 비밀번호를 보지 않고 기록도 하지 않는다. 판정·예약 시각(failed_at)은 ①의 잠금을 잡은 뒤 서버 주입 시각과 그 번호·IP·세션의 기존 행 최대 failed_at(서버 시각 + 5분 이하인 행만) 중 늦은 값이라 키별로 줄지 않는다. 5분보다 먼 미래 시각의 행은 세지 않으므로 그런 행이 있으면 Retry-After가 실제보다 최대 5분 짧을 수 있다(안전 쪽 오차, [이관 대응표](../../backend/docs/flyway-migration-map.md) V3 절). 예약도 실패로 세고 먼저 예약된 행을 시각 때문에 빠뜨리지 않으므로 **동시에 들어와도 15분 안의(성공 뒤로는 새로 센) 비밀번호 비교는 번호별·세션별 5회, IP별 1시간 20회를 넘지 않는다.** 확정 전에 프로세스가 죽어 남은 pending은 실패로 센다(보수적. 잠금이 끝나거나 그 뒤 성공하면 다른 행과 함께 해제된다). 값은 application.yml(`gym.auth.password.lockout`)에 둔다. 번호 평문을 담은 행은 실패 시각(failed_at)부터 7일이 지나면 탈퇴 회원까지 34와 함께 매시간 정리한다(사용자 결정 2026-12-21).
- **AM1** · 관리자 로그인은 정규화 아이디가 있으면 72009 아이디 → 72010 IP, 없으면 72010 IP 잠금 아래, 재확인은 해당 세션 잠금 아래 예약한다. 비교 결과가 미정인 예약도 실패로 센다. 성공 시 해당 예약을 지우고 같은 아이디·세션의 확정 실패를 해제한다. 관리자 IP 창에는 해제 여부와 무관하게 관리자 로그인 실패만 센다. [잠금과 거절](07-api-specification.md#admin-auth)은 회원과 같은 수치다. 35의 기존 7일 정리에 포함한다.
- **예** · F1, login, 01000000001, NULL, 해시, failed, 01일 10:10, NULL, NULL. F2, admin_login, NULL, NULL, 해시, pending, 01일 10:11, NULL, head01.

<a id="s36"></a>

### 36. private.phone_status_lookups · 공개 가입 여부 조회 집계

허용된 조회 한 번에 한 행이다. **추가형**(V16, 사용자 결정 2026-12-21)

| 열 | PostgreSQL | 의미 |
|---|---|---|
| `phone_hash` | `bytea` | 번호의 조회 전용 HMAC-SHA256 |
| `client_ip_hash` | `bytea` | 요청 IP의 조회 전용 HMAC-SHA256 |
| `checked_at` | `timestamptz` | 잠금 후 정한 조회 판정 시각 |

- **DB** · 기본 PK와 created_at. 두 해시 각 32바이트, FK 없음. 번호·IP 원문이나 가입 여부는 저장하지 않는다.
- **조회** · checked_at 내림차순 인덱스로 최근 24시간 집계와 정리 대상을 찾는다.
- **처리** · `private.is_registered`가 전용 거래 잠금(72008, 0)을 잡고 주입 시각과 먼저 기록된 최대 checked_at 중 늦은 값을 쓴다. 주입 시각보다 5분 넘게 미래인 행은 34와 같이 제외한다. 번호별 1시간 5건·24시간 10건, IP별 1시간 20건, 전체 1분 60건·24시간 5000건이 기본이다. 각 한도만큼 최근 행을 골라 가장 오래된 행이 해당 시간 범위를 벗어날 때까지 기다린다. 제한된 요청은 가입 여부를 확인하지 않고 집계에도 넣지 않는다. 34의 발송 제한과 별개다. 매시 10분 `prune_auth`도 36 삭제 직전에 같은 잠금을 잡는다. 먼저 대기 중인 조회가 집계할 경계 행을 보존하고, 정리 작업의 주입 시각과 DB 문장 시각 모두에서 24시간 지난 행만 지운다.

<a id="s37"></a>

### 37. private.app_admins · 앱 관리자 자격

계정 `account_id uuid`는 31을 참조하는 PK다(ON DELETE NO ACTION). `granted_at timestamptz`는 필수, `revoked_at timestamptz`는 부여 이후의 회수 시각 또는 NULL이다. 최초 앱 관리자 생성은 운영 CLI만 허용한다. 미회수 자격을 요청마다 읽고 센터 소속과 구분한다. V19의 `qualification_id uuid`는 필수 고유값이다. 신규 자격에 무작위 UUID를 부여하고 재부여 시 새 ID로 교체한다. 회수·재부여 시 32와 종속 갱신 수단을 모두 폐기한다. 이전 ID는 25·39와 [V21 센터 업무 이력](#app-admin)에서 당시 자격을 구별한다.

37에 전체 행 수나 유효 자격 수를 하나로 제한하는 제약은 두지 않는다. V17 `bootstrap_app_admin`이 37에 기존 행이 없을 때만 최초 생성하고 유효 자격이 하나일 때만 단독 복구하는 조건은 이 운영 명령의 범위다. [한 명으로 시작하는 운영 정책](../foundation/02-requirements.md#app-admin)과 구별한다.

<a id="s38"></a>

### 38. private.admin_memberships · 센터별 일반 소속

31을 참조하는 PK `account_id uuid`, 05의 `center_id uuid`, `role text`(head 또는 coach), `active boolean`(기본 true)은 필수다. 두 FK는 ON DELETE NO ACTION이다. 센터별 head 부분 고유 인덱스를 두고 비활성은 coach에만 허용한다. 발급 때 새 U에 37과 38 중 하나만 만든다. 비활성·04 회수에도 소속은 유지한다. 기존 미분류 31·04와 과거 처리자 참조는 보존하되 자동 분류하지 않는다. 31 아이디 제약은 NOT VALID로 기존 행을 보존하고 신규 발급은 기존 아이디와의 정규화 중복도 거절한다.

V19의 `version integer`는 1에서 시작한다. 초기화·권한 교체·상태 변경마다 증가한다. `permissions text[]`는 기본 빈 배열이다. 최고 관리자는 빈 배열만 저장하고 Y3에서 전체 권한을 계산한다. 코치는 직접 확인한 전체 선택을 정렬해 저장한다. [U43 조합](07-api-specification.md#staff-accounts)과 중복·미등록·NULL 항목 금지를 CHECK와 변경 함수가 함께 보장한다.

V20은 이 표의 구조와 저장값을 유지한다. [업무별 권한](07-api-specification.md#staff-business)은 일반 세션과 활성 소속, 현재 04의 A, 38의 역할·권한으로 계산한다. 변경은 요청 키 및 센터 잠금 뒤에도 확인한다. 51의 대조값과 경고 확인은 26의 거래 중 인자와 25의 원 입력 해시에 반영하며 별도 보관 표는 만들지 않는다.

<a id="s39"></a>

### 39. private.staff_events · 센터 계정 변경 이력

V19 이후 [직원 계정 변경 7종](07-api-specification.md#staff-accounts)의 성공만 같은 거래에서 한 행씩 기록한다. **추가형**이며 25의 30일 정리와 독립이다. `gym_deploy`가 소유하고 ENABLE·FORCE RLS를 적용한다. `staff_id`와 V23의 세 열 외에는 모두 필수다.

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| id | bigint | 자동 증가 PK |
| event_id | uuid | [V27](../../backend/src/main/resources/db/migration/V27__center_activity_history.sql) 추가. 자동 생성·고유. Y9의 `eventId`로만 쓰고 숫자 `id`는 응답에 내보내지 않는다. 기존 행도 이관 때 채웠다 |
| occurred_at, center_id | timestamptz, uuid | 판정 시각 t와 05 센터 FK |
| `actor_kind`, `actor_account_id`, `actor_id`, `staff_id` | `text`, `uuid`, `uuid`, `uuid?` | 처리자 종류·31 FK·당시 37 자격 ID 또는 04 A 사본. 직원만 A를 생성 열 `staff_id`로도 참조한다 |
| operation | text | 최고 관리자 발급·초기화와 코치 발급·권한 교체·초기화·비활성화·재활성화 |
| target_id, version | uuid, integer | 대상 38 FK와 변경 직후 양의 버전. 두 열 조합 고유 |
| `reason`, `before_value`, `after_value` | `text?`, `jsonb?`, `jsonb?` | [V23](../../backend/src/main/resources/db/migration/V23__app_admin_staff_accounts.sql) 추가. 앱 관리자의 초기화 둘·권한 교체·비활성화는 셋 다 필수, 재활성화는 권한 집합이 바뀐 때만 필수다. 발급 둘과 직원 처리는 셋 다 NULL이다. 객체 키는 초기화 `version,password_change_required`, 비활성화 `version,active`, 권한 교체·재활성화 `version,permissions`로 CHECK에서 고정하고 전 버전은 `version-1`이다. V22까지의 사유 없는 reset_head는 NULL로 보존한다. `gym_auth`는 이 세 열에 쓰기만 한다. V27부터 `gym_activity_detail`이 최고 관리자와 앱 관리자의 한 건 조회에만 읽는다 |

센터별 발생 시각·id 내림차순 인덱스를 둔다. V22까지 ST-history는 31에서 처리자 아이디를 읽어 앱 관리자 처리 건에도 반환했다. V23부터 해당 건에는 `actorRole=app_admin`만 주고 아이디를 뺀다. 아이디 사본·요청 원문·비밀번호·해시·토큰을 저장하지 않는다. 권한 전후 값은 위 앱 관리자 변경에만 남긴다. 재조회·중복 반환·거절·로그인은 기록하지 않는다. 비활성화와 A 회수 시 과거 기록을 유지한다.

<a id="s40"></a>

### 40. class_templates · 수업 템플릿

수업 개설 화면을 채우려고 저장해 두는 값 한 벌이다. **변경형**이며 [V34](../../backend/src/main/resources/db/migration/V34__center_settings_and_class_templates.sql)에서 만들었다. `gym_deploy`가 소유하고 ENABLE·FORCE RLS를 적용한다.

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| `center_id` | `uuid` | 05 센터 FK |
| `class_type_id` | `uuid` | (C,K) → 12. RESTRICT라 템플릿이 쓰는 종류는 지울 수 없다 |
| `name`, `title` | `text` | 템플릿 이름과 수업 제목. 공백 불가, 각 100자 |
| `description` | `text` | 2,000자. 빈 글 허용 |
| `instructor_name` | `text?` | 50자. 미입력은 NULL 하나로 저장한다 |
| `duration_minutes` | `integer` | 1~1440 |
| `capacity`, `wait_capacity` | `integer`, `integer?` | 1 이상, 0 이상. NULL이면 개설할 때 11의 기본값 |
| `is_visible` | `boolean` | 회원 노출 |

- **조회** · (C,name COLLATE "C",id)로 목록 순서를 정한다. 이름은 겹칠 수 있다.
- **처리** · TM2~4가 센터 잠금 아래 만들고 고치고 지운다. 13은 이 표를 가리키지 않는다. 삭제는 행을 없애고 되살리지 않는다. 지운 사실은 `private.center_actions`의 `delete_class_template` 사건으로 남으며, 이미 지운 템플릿인지도 그 사건으로 가린다.
- **예** · C1, K1, 평일 저녁반, 저녁 매트, 빈 설명, NULL, 50, 8, NULL, true.

<a id="s41"></a>

### 41. private.admin_otp · 앱 관리자 인증 앱 등록

41~44는 [V35](../../backend/src/main/resources/db/migration/V35__app_admin_otp.sql)에서 만들었다. 모두 `gym_deploy` 소유이고 ENABLE·FORCE RLS다. `gym_app`은 표를 직접 읽거나 쓰지 못한다. 계정마다 한 행인 **변경형**이다.

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| `account_id` | `uuid` | 기본 키. 31 계정 |
| `version` | `integer` | 1부터. 다시 등록, 교체, 서버 초기화마다 1 증가하고 줄지 않는다 |
| `secret`, `key_no` | `bytea?`, `integer?` | AES-256-GCM 암호문 48바이트(nonce 12 + 암호문 20 + 인증값 16)와 암호화한 열쇠 번호. 열쇠는 DB에 없다. 계정 ID와 열쇠 번호를 함께 인증해 다른 계정의 행으로 옮기면 풀리지 않는다 |
| `last_step` | `bigint?` | 마지막으로 쓴 번호의 30초 구간. 이보다 크지 않은 구간의 번호는 거절한다 |
| `registered_at` | `timestamptz?` | 지금 기기의 등록 시각 |

- **DB** · 뒤의 네 값은 함께 있거나 함께 NULL이다. 서버 초기화는 네 값을 지운다. 행이 없거나 값이 NULL이면 미등록이다.

<a id="s42"></a>

### 42. private.admin_otp_challenges · 앱 관리자 로그인 시도

비밀번호를 통과하고 번호 확인을 기다리는 시도다. 업무 세션이 아니다. **변경형**

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| `account_id`, `qualification_id` | `uuid` | 31 계정과 당시 37 자격 ID |
| `step` | `text` | enroll / verify |
| `version` | `integer` | 발급 때의 41 버전. 등록이 없었으면 0. 확인할 때 41과 다르면 끝난 시도다 |
| `browser_hash` | `bytea` | 시도 쿠키 값의 해시 32바이트 |
| `state` | `text` | open / closed. 성공·대체·잠금·자격 회수·비밀번호 변경·만료 정리 때 closed가 되고 되돌리지 않는다 |
| `secret`, `key_no` | `bytea?`, `integer?` | enroll의 확인 전 후보. 41과 같은 암호문. closed가 되면 지운다 |
| `expires_at` | `timestamptz` | 발급부터 5분. 정각부터 무효 |

- **정리** · 매시 `prune_auth`가 만료된 후보의 비밀값을 지우고 만료 24시간 뒤 행을 지운다.

<a id="s43"></a>

### 43. private.admin_otp_replacements · 인증 앱 기기 교체

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| `seq` | `bigint` | 생성 번호. 상태 조회가 가장 최근 교체를 고르는 순서 |
| `account_id`, `qualification_id`, `session_id` | `uuid` | 계정, 당시 자격, 시작한 S. 그 S만 확인·취소한다. 결과가 S보다 오래 남아 S에는 FK를 두지 않는다 |
| `version` | `integer` | 시작할 때의 41 버전. 완료하면 41은 이 값 + 1이다 |
| `state` | `text` | pending / completed / cancelled / expired. 계정마다 pending은 하나뿐이다 |
| `secret`, `key_no` | `bytea?`, `integer?` | 새 기기의 후보. pending일 때만 있다 |
| `expires_at` | `timestamptz` | 발급부터 5분. 정각부터 무효 |

- **DB** · S가 삭제되면 트리거가 그 S의 pending을 cancelled로 닫고 비밀값을 지운다. **변경형**
- **정리** · 매시 만료된 pending을 expired로 닫는다. 행은 만료 1년 뒤 지운다.

<a id="s44"></a>

### 44. private.admin_security_events · 앱 관리자 보안 기록

앱 관리자의 로그인·등록·교체·서버 복구와 본인 비밀번호 확인·변경, 로그아웃의 성공과 실패 한 건이다. **추가형**

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| `occurred_at` | `timestamptz` | 발생 시각 |
| `account_id`, `qualification_id` | `uuid` | 계정과 당시 자격. 없는 아이디와 직원의 시도는 남기지 않는다 |
| `operation` | `text` | `login_password`, `otp_qr`, `otp_enroll`, `login_otp`, `login_lock`, `replace_start`, `replace_confirm`, `replace_cancel`, `replace_lock`, `server_recover`, `server_reset_otp`. V36부터 `password_check`, `password_check_lock`, `password_change`, `logout` |
| `outcome` | `text` | success / failure |

- **제외** · 아이디·IP·번호·비밀값·QR·시도 ID·세션 ID를 두지 않는다. V36부터 `gym_platform_read`의 [본인 조회](07-api-specification.md#app-admin-history)만 이 표를 읽는다. (계정, 시각, ID) 내림차순 색인을 쓴다.
- **정리** · 매시 `prune_auth`가 한국 달력으로 1년이 된 정각부터 지운다.

<a id="s45"></a>

### 45. private.app_admin_activities · 앱 관리자 활동 기록

[V36](../../backend/src/main/resources/db/migration/V36__app_admin_history.sql)에서 만들었다. 앱 관리자의 요청 한 번이 한 행이다. `gym_deploy` 소유이고 ENABLE·FORCE RLS다. `gym_app`은 직접 읽거나 쓰지 못한다. **추가형**

| 열 | PostgreSQL | 의미와 제약 |
|---|---|---|
| `id` | `uuid` | 서버가 요청마다 하나 만든 사건 ID. 두 번 적어도 한 행이다 |
| `occurred_at` | `timestamptz` | 요청 시각. 이어진 원 이력이 있으면 그 처리 시각 |
| `account_id`, `qualification_id` | `uuid` | 31의 계정과 당시 37 자격. 조회는 계정으로 묶는다 |
| `operation` | `text` | `private.app_activity_operations()`의 59개. 변경 36개는 Y9와 같다 |
| `outcome` | `text` | success / failure |
| `center_id` | `uuid?` | 05. 센터를 고르지 않았거나 없는 센터면 NULL |
| `center_action_id`, `staff_event_id` | `uuid?` | 성공한 변경의 원 이력. 둘 중 하나만, 각각 고유하다. 변경의 성공인데 둘 다 없으면 재전송이다 |

- **제외** · 검색어·본문·대상 ID·개인정보·사유·전후 값·IP·기기를 두지 않는다. 열이 없다.
- **정리** · 매시 `prune_auth`가 44와 같은 한국 달력 1년에 지운다. 원 이력은 그대로다.

<a id="app-admin"></a>

### V21 센터 업무 처리자와 이력

**목표와 현행 제약** · 앱 관리자 처리에는 31의 실제 계정 U, 당시 유효한 37의 `qualification_id`, 대상 센터 C와 처리자 종류 `app_admin`이 필요하다. 선택을 소속으로 저장하거나 가짜 04·38을 만들지 않는다. 기존 최고 관리자의 A를 빌려 쓰거나 A 자리에 자격 ID를 넣어도 안 된다. [V4](../../backend/src/main/resources/db/migration/V4__centers_join_requests.sql)·[V5](../../backend/src/main/resources/db/migration/V5__classes_passes_bookings.sql)의 다음 일곱 곳은 모두 `(center_id, 처리자 열) → app.center_admins(center_id, id)` 복합 FK다.

| 표와 열 | 전환 후에도 지킬 조건 |
|---|---|
| 06 `join_requests.admin_id` | 대기 중에는 결정자가 없고 승인·거절에는 정확히 한 명이다 |
| 10 `membership_links.admin_id` | 승인당 한 행이고 06과 같은 센터·신청·결정자다. X4의 두 처리자 비교도 바꾼다 |
| 14 `passes.issued_by` | 발급자가 필수이며 발급 원장과 일치한다 |
| 16 `pass_holds.admin_id` | 관리자 종료에만 처리자를 둔다. 홀딩의 신청자와 종료자를 구분한다 |
| 17 `bookings.checked_by` | 출석 값·확인 시각·확인자가 함께 있고 정정은 사건에도 남긴다 |
| 18 `booking_events.admin_id` | 대리·출석 등 관리자 사건의 처리자와 상태 전이를 대조하고 회원·자동 승격 사건을 구별한다 |
| 19 `pass_ledger.admin_id` | 관리자 원장의 처리자와 동작별 증감·사유 조건을 지킨다. 회원·시스템 원장과 섞지 않는다 |

**[V21 이관](../../backend/src/main/resources/db/migration/V21__app_admin_actor.sql)** · 직원은 기존 A와 복합 FK를 쓴다. 앱 관리자는 위 일곱 표에서 `app_action_id`를 쓰며, 처리자가 필요한 상태에서만 둘 중 정확히 하나를 요구한다. 새 복합 FK는 `(center_id, app_action_id, app_operation, 대상 ID)`로 `private.center_actions`의 앱 관리자 사건만 참조한다. 동작과 대상은 행의 상태·사건·원인에서 정한다. 업무 후 대상 ID가 정해지므로 같은 거래의 커밋 때 검사한다. 06의 승인과 10의 연결, 14와 19의 발급은 직원·앱 관리자 양쪽 모두 같은 처리자를 강제한다. 16의 종료와 18의 대리 사건도 관련 19가 같은 앱 관리자 사건을 참조한다. 17의 앱 관리자 출석은 18의 같은 B·사건·출석 값이 필요하다. 53 실행은 [V29](../../backend/src/main/resources/db/migration/V29__attendance_dashboard.sql)에서 구현했다.

- **25·26** · 26의 `app_admin`은 계정 U·일반 S·C·미회수 자격 ID·동작·R이 필수다. 25는 자격 ID를 키에, 원 C를 정규화 입력 해시에 넣는다. [내부 명령](05-database-functions.md#app-admin)도 거절 신청 삭제 시 25의 참조만 비우고 프로필을 닫는다. 새 이력의 대상 ID로 삭제된 신청을 복원하지 않는다. V22부터 공개 접수도 앱 관리자를 `app_admin`과 자격 ID로 기록하고 X8은 현재 자격 ID의 결과만 찾는다.
- **V22 사유와 전후 값** · [V22](../../backend/src/main/resources/db/migration/V22__app_admin_center_business.sql)는 `private.center_actions`에 `reason text`, `before_value jsonb`, `after_value jsonb`를 더한다. 앱 관리자의 38·46·47·48·51만 셋 다 필수이고 그 밖의 앱 관리자 처리와 모든 직원 처리는 셋 다 NULL이다. 객체 키는 38 `status`, 46 `revoked_at,remaining_uses`, 47 `ends_on`, 48 `total_uses,remaining_uses`, 51 `status,remaining_uses`로 CHECK에서 고정한다. 48·51의 사유는 기존 `note` 값이다. V21까지의 행에는 값을 만들지 않는다.
- **V24 센터 생성·수정 이력** · [V24](../../backend/src/main/resources/db/migration/V24__platform_centers.sql)는 `private.center_actions`의 동작에 `create_center`·`edit_center`를 더한다. 앱 관리자만 남길 수 있고 `target_id`는 `center_id`와 같아야 한다. 사유와 전후 값은 NULL이다. 26을 거치지 않고 25와 같은 거래에서 한 건을 쓴다. 생성의 25는 C 없이 만든 입력 해시와 새 C를 `result_ref`로 가진다.
- **V31 수업 변경 이력** · [V31](../../backend/src/main/resources/db/migration/V31__class_changes.sql)은 동작에 `update_class`·`change_capacity`·`cancel_class`를 더한다. 대상은 수업이다. 앱 관리자가 확정 예약이 있는 수업을 폐강할 때만 사유와 전후 값이 모두 있고 키는 `cancelled_at,confirmed_count,waiting_count`다. 그 밖에는 셋 다 NULL이다.
- **V32 대신 홀딩 신청** · [V32](../../backend/src/main/resources/db/migration/V32__admin_create_hold.sql)은 동작에 `admin_create_hold`를 더한다. 대상은 홀딩이고 사유와 전후 값은 늘 NULL이다. 19의 앱 관리자 사건은 hold에서 `admin_create_hold`, hold_cancel에서 `admin_cancel_hold`를 가리킨다. 16의 `app_action_id`는 종료한 사건이라 신청 원장과 맞지 않으므로, 두 표의 사건이 같은지는 hold_cancel에만 값이 있는 생성 열 `cancelled_hold_id`로 대조한다.
- **V33 공지 이력** · [V33](../../backend/src/main/resources/db/migration/V33__announcements_and_read_state.sql)은 동작에 `publish_announcement`를 더한다. 대상은 공지이고 사유와 전후 값은 늘 NULL이다.
- **V38 공지 수정·삭제 이력** · [V38](../../backend/src/main/resources/db/migration/V38__announcement_edit_delete.sql)은 동작에 `update_announcement`·`delete_announcement`를 더한다. 대상은 공지이고 사유와 전후 값은 늘 NULL이다.
- **V34 설정과 템플릿 이력** · [V34](../../backend/src/main/resources/db/migration/V34__center_settings_and_class_templates.sql)는 동작에 `update_center_settings`·`create_class_template`·`update_class_template`·`delete_class_template`를 더한다. 39의 대상은 센터, 나머지는 템플릿이다. 사유와 전후 값은 늘 NULL이다.
- **V25 정지·복구 이력** · [V25](../../backend/src/main/resources/db/migration/V25__center_suspension.sql)는 같은 표에 `suspend_center`·`resume_center`를 더한다. 앱 관리자만 남길 수 있고 `target_id`는 `center_id`와 같다. 사유와 전후 값 `{center_status,status_version}`이 필수이며, 동작에 맞는 방향과 버전 1 증가를 CHECK로 확인한다.
- **V27 조회** · Y9는 이 표와 39를 시각·사건 ID 순으로 합쳐 읽는다. 이 표의 사건 ID는 기본 키 Q다. 표의 구조와 값은 바꾸지 않았고 지우는 작업도 없다.
- **39** · 기존 7종은 최고 관리자 발급·초기화이면 `app_admin`, 코치 변경이면 `admin`으로 한 번만 분류한다. V23부터 코치 변경도 처리자에 따라 `app_admin` 또는 `admin`이다. 새 행은 `staff_command`가 판정한 `actor_kind`를 `actor_account_id`·당시 `actor_id`와 함께 쓴다. 직원은 `staff_id`로 같은 C의 A를 참조한다. 대상·버전 고유성, 비활성·회수 후 이력, 코치의 열 제한을 유지한다.
- **센터 상태와 발급 여부(N-17)** · V24부터 첫 최고 관리자 계정 발급 전까지 회원 검색에서 숨기고 신청을 받지 않으며 발급 뒤 자동 노출한다. 발급은 별도 열 없이 38로 판정한다. V25부터 05의 `status`가 정지 상태를 가진다. 정지하면 신청·재신청을 막되 기존 06·07 신청과 동의, 08 연결, 13 수업과 17 예약은 유지한다. 본인 예약·대기 취소, 연결 끊기, 신청 취소, 거절 카드 지우기와 마감 정리는 계속한다. 수강권 기간도 그대로 흐른다. 빈자리가 나도 남은 `wait_no` 순서를 보존하고 승격 사건·차감 원장·승격 알림은 만들지 않는다. [복구 거래](05-database-functions.md#app-admin)에서 취소 마감 전인 수업만 다시 검사한다.
- **변경 이력(N-16·18)** · V21의 `private.center_actions`에는 직원 또는 앱 관리자의 센터 업무 변경이 성공할 때만 39와 중복 없이 한 건을 남긴다. Q를 기본 키로 C·처리 시각·동작·대상·처리자 종류·실제 U·당시 A 또는 자격 ID를 기록한다. 센터별 시각·ID 내림차순으로 색인한다. 직원은 `staff_id`로 04를 참조하고 앱 관리자의 당시 자격은 재부여로 바뀌는 37과 독립 보존한다. [성공 이력(D-15)](admin-web-request-answers.md#app-admin)은 25의 정리와 무관하며 과거 사건을 소급 생성하지 않는다. 후속 이관에서 [U50 지정 변경](../foundation/02-requirements.md#admin-changes)에만 앱 관리자의 사유·전후 값을 함께 남긴다. 과거 미수집 값은 만들지 않고 등록 거절 사유와 인증 정보는 저장하지 않는다. 이력 자체로는 접근권을 주지 않는다. [U52 정정](06-security.md#app-admin)에 따라 해당 C를 선택한 앱 관리자와 그 센터 최고 관리자만 이력 상세에서 사유와 전후 값을 읽는다.
- **로그인·활동 기록(N-20)** · V21의 [35](#s35)는 비밀번호 실패 횟수를 제한하는 데 쓴다. 관리자 로그인 성공(앱 관리자는 번호 확인까지) 시 해당 `pending` 행만 삭제하고 같은 아이디의 미해제 `failed` 행에는 `cleared_at`을 기록한다. 관리자 로그인 행은 해제 여부와 무관하게 `failed_at`부터 7일 이상 지나면 [매시 10분 정리 작업](../../backend/docs/scheduled-jobs.md)에서 삭제한다. 출시 전 목표는 앱 관리자의 로그인 성공·실패와 활동 기록을 1년 보관하고 [앱 관리자 화면에서 조회](06-security.md#app-admin)하는 것이다. 로그인·등록·교체·복구는 V35부터 [44](#s44)에 1년 보관한다. 활동 기록은 V36부터 [45](#s45)에 1년 보관하고 두 기록 모두 [본인만 조회](07-api-specification.md#app-admin-history)한다. 법정 보관 기간은 출시 전 확인한다. [기기 교체](06-security.md#app-admin) 때 새 앱의 6자리 번호 확인 전에는 기존 등록을 유지한다. 센터 업무 원장의 별도 파기 기준은 후속 설계다.

<a id="relations"></a>

## 관계와 삭제 순서 검산

| 03 ERD 및 본문 경로 | DB가 차단하는 오류 | 함수가 커밋 전에 대조할 사항 |
|---|---|---|
| 31 → 01·04·32 → 33, 02 → 03·07 | 계정당 회원 둘, 없는 약관과 중복 가입 동의, 01·04가 참조하는 계정의 삭제 | 01은 가입 완료 때만 존재, 31 삭제 전 01 삭제·04 해제, 가입·센터 동의 종류와 버전 일치 |
| 05 → 06 → 07·10, 04 → 06·10 | 타 센터 신청·관리자, 신청당 동의나 승인 둘 | 신청마다 동의 정확히 하나, approved만 이력 정확히 하나, 승인 시 06과 10의 [처리자](#app-admin) 일치, 06과 당시 08의 member_id 일치 |
| 01·05 → 08 → 09·10 | 끊긴 계정 중복, 다른 M의 사본 | 08마다 10 하나 이상, 이전 소유자와 새 계정이 달라질 수 있어 과거 신청자와 현재 회원을 영구 FK로 묶지 않음 |
| 05 → 11·12 → 13, 04·08 → 14 → 15 ← 12 | 센터별 설정 중복, 타 센터 종류·발급자 | 개설 시 설정 정확히 하나, 발급마다 허용 종류와 최초 원장 필수, 예정 예약 없는 0회권은 발급일을 소진일로 기록하고 종료일 다음 날부터 카드 숨김 |
| 14 → 16·17, 13 → 17 → 18, 04 → 16~19 | 타인 권 사용, 중복 유효 예약, 변경 전후 다른 소유자 | 회원 홀딩 변경 직전 등록·소유·미회수 확인, 첫 사건과 전이 연속성, 시간 충돌·정원·출석·관리자 유효성 |
| 14·16·17 → 19 | 다른 권의 예약·홀딩을 원장에 연결, 이중 차감·복구 | 대리 권 교체는 차감 전 대기에서만, 차감 후 권 고정, 원장 합과 잔여 일치 |
| 04·05 → 20, 01·05·13·14·20 → 21 | 발신 센터 혼합, 같은 사건 중복 | 일반 알림은 현재 수신자·연결 확인, 예외는 21 참조 |
| 01 → 22·23, 21·23 → 24 | 다른 사람의 기기에 발송 작업 연결 | 세션·설정·발송 직전 권한, 계정 교체 시 기존 작업 제거 |
| 본문 25~28 | 중복 최종 결과·플랫폼 | 결과는 업무 변경과 함께 확정, 26 행은 커밋 전 삭제, 전체 탈퇴는 한 거래 |
| 34(FK 없음) | 만료·소진 건의 재사용 | 시도 상한·만료·속도 제한, 성공 시 계정·세션 처리와 함께 커밋. 찾기 미가입 거절도 제한 검사 뒤 기록 |
| 32 → 35(재확인만 FK, login·admin_login은 FK 없음) | 없는 세션의 재확인 실패 기록 | 비교 전 예약 거래에서 회원 번호·관리자 아이디·세션별 연속 실패와 회원·관리자별로 분리한 IP 실패(예약 포함)로 잠금 판정, 성공 시 예약 삭제·해제와 세션 발급·확인 시각 기록을 함께 커밋 |
| 36(FK 없음) | 인증번호 발송과 조회 집계 혼용 | 조회 한도 확인 뒤 집계와 01.phone 존재 검사를 같은 거래로 수행 |
| 31 → 37·38, 05 → 38 | 없는 계정·센터 참조, 한 계정의 중복 소속, 한 센터의 최고 관리자 중복 | 발급 때 새 관리자 계정에 37 또는 38 한쪽만 생성. 04 부여는 38의 활성 소속과 같은 센터만 허용 |
| 31·05·38 → 39 | 없는 처리자·센터·대상, 같은 대상·버전 중복 | 25와 한 거래로 당시 주체와 대상 소속·버전을 대조해 추가 |

**연결 해제와 탈퇴** · t 기준 취소 마감 전 예약·대기를 한 센터 또는 전 센터에서 정리한다. 취소 한도 0도 허용하고 한도는 쓰지 않는다. 마감 후 확정은 유지하고 마감 대기는 일반 종료 원칙을 따른다. 홀딩과 권 기간은 계속 흐른다. 연결이 끊겨도 변경 권한이 있는 관리자는 남은 예약의 출석 처리·취소와 기존 수강권 변경·회수를 할 수 있다. 해제·탈퇴로 정리할 때 당사자 건별 알림은 없고 다른 승격자는 현 연결을 확인한다. 구현(V6)은 공용 정리 `core.close_member_bookings`가 08을 먼저 비활성으로 바꾼 M에 대해 마감 대기 정리 → 본인 대기 expired → 마감 전 확정 cancelled와 횟수권 복구 → 자리 난 회차 승격 순으로 처리한다. 원인 코드는 withdrawal·disconnect, 18·19 처리자는 system이다. V6에서 탈퇴(34)에, V8에서 해제(12·38)에 연결했다. 정지 중에도 회원의 연결 해제(12)와 계정 전체 탈퇴(34)를 허용하며 정지한 센터에서는 승격하지 않는다([05의 해제와 탈퇴](05-database-functions.md#link)). 36의 restore·reconnect는 08만 되돌리므로 정리된 예약·대기는 되살아나지 않는다.

1. 탈퇴는 비밀번호 재확인 후 request_withdrawal 한 호출로 처리한다. 진입점이 세션과 32의 최근 비밀번호 확인 시각을 확인하고 아래 2·3을 같은 거래에서 끝낸다(동시성 단순화 결정 5).
2. 활성 센터에만 09를 추가한다. 해제는 08의 회원을 유지하고 탈퇴는 이미 끊긴 센터까지 withdrawn과 회원 NULL을 함께 쓴다. 탈퇴의 pending 신청과 그 동의는 즉시 제거한다. 남은 신청의 회원 FK만 SET NULL이 가능하다.
3. 계정 종속 25를 정리한다. 01 삭제로 21·22·23과 양쪽에 딸린 24가 사라진다. 03·07의 subject_id는 사본이다. 04의 계정 FK는 필요 시 회수·해제한다. 그 뒤 31 행을 지우면 32·33이 함께 사라지고, 같은 번호의 새 가입은 커밋 직후부터 가능하다. 가입 미완료 정리는 번호 계정의 마지막 인증번호 발송·로그인 중 늦은 값부터 1시간 초과 여부와 관리자 계정 여부·권한을 확인하고 가입 완료 여부를 직전 재검사한다.
4. 이후 별도 파기 시 보존 대상과 공유하는 부모는 삭제하지 않는다. 예를 들어 19·18 이후 17·16·15, 그 뒤 14 순이다. 10이 가리키는 09·06과 21이 참조하는 부모도 자식부터 검토한다. 인계된 현재 08 전체를 과거 사본의 기한으로 삭제하지 않는다. 자료별 근거·기산일·파기 순서는 미확정이다.

<a id="tests"></a>

## T01~T30 후속 검증표

[03의 원 시험 입력과 기대 결과](03-database-design.md#112-후속-구현에서-확인할-시나리오와-기대-결과)를 유지한다. 번호는 위 표 번호다. 실제 앱 역할·분리된 DB 연결과 두 센터 시드로 실행할 항목이다.

| 사례 | 대상 | 확인할 제약·처리 결과 |
|---|---|---|
| T01 | 01~04·31~34 | 미완료 접근 거절, 가입 재시도에도 회원·동의 한 벌 |
| T02 | 06~10 | 승인·취소 선착 한 번, 취소 우선이면 연결 없음, 승인 우선이면 결정 관리자와 승인 이력 관리자 일치 |
| T03 | 08~10 | 끊긴 동안 사본 유지, 같은 계정 재승인은 동일 M |
| T04 | 08~10 | 동일 번호 두 후보 중 관리자 선택 한 건만 인계, 새 신청 회원과 인계 당시 연결 회원 일치 |
| T05 | 04·14·17·24·32 | 타인 권·타 센터 관리자·끊긴 세션 거절, 부작용 없음 |
| T06 | 13·17·26 | 마지막 좌석 동시 일반 예약 한 건만 성공 |
| T07 | 14·17·19 | 두 회차 경합에도 마지막 1회 차감 한 건 |
| T08 | 13·17 | 같은 M의 겹침만 거절, 경계 접촉·다른 센터 허용 |
| T09 | 13·17·26 | 15시 예약 마감 뒤 15시 30분 승격, 16시 취소 마감부터 금지 |
| T10 | 13·17·26 | 취소 마감이 먼저면 마감 정각 대기 종료 후 신규 예약 허용 |
| T11 | 14·17·19 | 0회 1번 종료, 신규보다 유효 2번 먼저 확정 |
| T12 | 17·18 | 승격 후 대기 취소로 복구 불가 |
| T13 | 13·17 | 13/12 → 12/12 승격 없음, 11/12에서 한 명만 |
| T14 | 14·16·19 | 5일 홀딩과 7일 연장 후 3일째 종료는 당일까지 이용 제한·2일만 한 번 복구·횟수 유지, 범위 충돌 시 전부 거절 |
| T15 | 14~19 | 회수·단축에 홀딩 정리, 입력 종료일 유지, 회수권 과거 상세만 허용하고 회원 홀딩 변경 거절 |
| T16 | 08·17·19·21 | 한도 0 해제도 마감 전만 복구, 당사자 건별 알림 없음 |
| T17 | 01·08·31~33 | 탈퇴 한 거래로 권한·계정·세션 소멸, 재전송은 세션 부재로 거절되고 복구 중복 없음. 커밋 직후 같은 번호로 새 계정 가입 |
| T18 | 21~24 | 계정 인계·동일 회원과 세션의 토큰 교체·표시 기록 유실 시 두 고유 키의 충돌 행과 종속 24만 제거. 동시 교체 후 등록 한 건, 새 F의 해당 세션 24 한 건, 이전 21과 타 기기 유지 |
| T19 | 17·19·21·25 | 응답 유실 뒤 같은 요청 ID로 HTTP 재전송은 같은 예약·단일 차감 및 알림, 인자 변경 거절 |
| T20 | 14·17~19·21·24~26 | 승격 중 오류 시 전부 롤백, 재실행 후 원장 합 일치 |
| T21 | 13·17·25·26 | 마감 경계(단순화 경계 사례 ④): 15:59:59 무렵 진입한 취소가 잠금 대기로 16시를 넘겨도 t 기준 허용, 마감 정리가 먼저면 승격 없음, 정각·이후 진입은 거절. 커밋 뒤 26 행 0건 |
| T22 | 08·21·24 | 해제 중 일반 사건 0건, 재승인 시 종전 30일 미만과 예외만 |
| T23 | 08·14·21 | 종료 5일 전 반복 실행 시 활성·미회수 소진권만 한 건, 예정 예약 없는 0회 발급도 소진에 포함 |
| T24 | 06~10·25 | 재신청 취소·탈퇴 시 해당 신청·동의·별도 증빙 0건, 기존 승인 유지 |
| T25 | 06·07·21·25 | A 직접 삭제, B 실패 시 A 유지, B 성공 뒤 취소·거절 삭제 모두 A 카드 미복원, 독립 알림 유지 |
| T26 | 13·14·17·19·21 | 일괄 18시 우선 차감 후 19시 탈락·다음 승격, 앞 순번이 18시를 채우면 본인 대기 유지·19시 승격 |
| T27 | 13·17·26 | 별개 19시 우선 접수는 그대로, 일괄 동시각은 작은 회차 UUID 우선 |
| T28 | 01·08·13·20·32 | 같은 접근 토큰으로 로그아웃 전 조회 성공, 로그아웃 후 조회·변경 거절 |
| T29 | 17~19·25 | 승격 동일 id, 재신청 새 id, 과거 취소 재전송 무효과 |
| T30 | 25·26 | 풀 지연 후 정각 진입은 마감, 진입 후 대기는 t 유지. 잠금 대기 초과·교착·재시작은 효과 없이 TEMPORARILY_UNAVAILABLE, 재전송 후 누락·중복 없음 |

<a id="later"></a>

## 후속 확인

- 전환 전 로컬과 개발 클라우드의 대조(8-8)와 첫 마이그레이션 시험(8-9)은 Supabase 기준이라 새 환경에서 **재검증 필요**하다([8-8 기록](evidence/2026-12-17-cloud-compare.md) · [8-9 기록](evidence/2026-12-17-first-migration.md)). 기본 권한 회수, 소유자 분리, 복원 순서는 관리형 PostgreSQL이 정해진 뒤 다시 확인한다(결정 D6, [06 백업 복원](06-security.md#restore)).
- 인증 표의 열·해시 방식·허용 간격, 관리자 계정 표 배치, 문자·가입 조회 남용 방지 값은 V2·V16~18에서 확정했다. 최근 인증 허용 시간은 [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)의 결정을 따른다.
- HTTP·풀 대기와 진입 뒤 지연, 센터별 처리량·잠금 대기 초과 빈도, 장애 복구를 측정한다(시험 N0~N16, [05 10장](05-database-functions.md#tests)). 푸시 발송 주기, 그 밖의 개인정보 보관 근거와 기간은 [03의 후속 과제](03-database-design.md#12-운영-정책과-후속-과제)로 남긴다.
- P1은 기간제 제한(day / week와 양의 횟수 쌍), 지난 수강권, 공지 첨부, 추가 알림, 오인계 복구 방안이다. 제한 열은 도입 시 CHECK를 교체한다. 오인계 중 예약·차감 귀속은 미정이다. 강사 계정·결제·회원 QR 출석은 이 명세에 추가하지 않는다.

> 2026-12-20 Spring Boot 전환 결정과 동시성 단순화 결정 1~9에 맞춰 개정했다([결정 기록](spring-migration-decision.md)). 전환 전 원문은 `git show 51030d8:docs/backend/04-table-specification.md`로 볼 수 있다.
