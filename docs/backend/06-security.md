# 06. RLS와 접근 권한 상세 설계

회원 앱 P0를 먼저 연다. 관리자 웹 전에도 같은 권한의 시험 계정과 운영 함수로 승인·발급·출석을 재현한다. [01 기술 스택 6·8·9장](../foundation/01-tech-stack.md), [02 요구사항 3~7장](../foundation/02-requirements.md), [03 권한과 대표 호출](03-database-design.md), [04 테이블 번호·제약](04-table-specification.md), [05 함수와 거래](05-database-functions.md#contract)를 함께 적용한다. 이 문서는 정책 설계와 시험 계획이다. 역할명과 권한 분할은 구현 후보다. 다만 8-9 첫 마이그레이션(2026-12-17)에서 만든 역할·스키마·29~31·01과 auth 트리거·래퍼는 확정 이름과 실제 권한으로 적었고, 로컬과 개발 클라우드에 적용해 시험했다([8-9 실행 기록](evidence/2026-12-17-first-migration.md), [역할 표](#roles)). 나머지는 실제 배포 상태를 확인하지 않았다.

구현할 때는 [주체](#actor) → [객체 권한](#rows) → [호출 경로](#calls) → [권한이 바뀌는 시점](#change) 순으로 대조한다. [검증표](#tests)는 각 기능 시험에 추가할 접근 경계다.

<a id="actor"></a>

## 1. 요청마다 누구인지 결정한다

앱·웹의 publishable key는 프로젝트 접근용이다. 로그인 전 DB 역할은 anon, 로그인 후 authenticated다. 두 역할에 직접 접속 자격이나 임의 SQL 실행 수단을 주지 않는다. 프로젝트의 검증 계층에서 JWT 서명·허용 발급자·대상·만료·역할을 확인한다. Supabase 경로는 auth.uid()와 검증된 sub가 같은 U, session_id가 S다. 누락·잘못된 형식·다른 프로젝트·익명 사용자 세션은 보호 경로에서 제외한다. 본문의 계정·역할·시각, user_metadata, 오래된 JWT 안의 센터 목록은 근거로 쓰지 않는다. [Supabase 키](https://supabase.com/docs/guides/api/api-keys)와 [세션 식별자](https://supabase.com/docs/guides/auth/sessions)를 참고한다.

| 기호 | DB에서 확인할 조건 | 범위 |
|---|---|---|
| 공개 | 세션 불필요 | 버전 네 열, 정규화한 번호의 가입 여부 |
| 인증 | auth.users.id=U, auth.sessions의 id=S와 user_id=U 동시 일치, 27에 U 없음, 아래 종료 표식 없음 | 관리자 전용을 제외한 본인 가입 상태, 미완료자의 조건부 가입 |
| 회원 N | 인증과 01.auth_user_id=U | 본인 계정·신청·설정·예외 알림, 센터 검색 |
| 등록 M(C) | 회원 N과 08.id=M, center_id=C, member_id=N, status=active | 해당 센터 노출 자료와 이 M의 권·예약 |
| 관리자 A(C) | 유효 세션과 04.id=A, auth_user_id=U, center_id=C, revoked_at IS NULL | 해당 센터의 명시된 관리자 호출만 |
| 운영·작업 | 각 전용 접속 역할과 허용 함수, 서버 간 호출 인증 | 배포·운영, 예약 실행, 발송, 종료, 삭제, 약관 W·DB 대조(terms 읽기 전용)를 분리 |

- private.check_actor가 요구 역할마다 위 관계를 확인한다. N이 있으면 25에서 member·N·remove_device·OK·result_ref=S 하나라도 있으면 차단한다. S가 없는 작업은 저장된 원요청의 U·S를 대조하거나 별도 시스템 동작으로만 실행한다. 제한·정지 도입 시 유효 조건에 추가한다. 검사 장애·모호한 매핑·NULL은 허용으로 해석하지 않는다. 위 표의 Auth 조건(U 존재와 S·U 일치)은 auth 표를 직접 읽지 않고 [세션 미러](auth-constraint-design.md#session-mirror) 표의 (S,U)로 판정한다.
- 01이 없고 운영자가 관리하는 app_metadata 표시 또는 04 매핑이 있으면 관리자 전용이다. app_metadata 표시는 auth.users를 직접 읽지 않고 [관리 표시 미러](auth-constraint-design.md#auth-read) 표로 확인한다. 가입·회원 비밀번호 찾기를 차단하고 유효 A만 연다. 표시만으로 A를 주지 않는다. [02의 관리자 계정](../foundation/02-requirements.md)은 운영자가 별도 발급한다. 예외적으로 두 자격이 함께 있는 데이터를 만나면 방어적으로 호출 종류마다 따로 검사한다. 대리 대상 M으로 로그인 주체를 바꾸지 않는다.
- 가입 미완료자의 보호된 호출은 signup_status와 complete_signup뿐이다. 최근 SMS 인증 근거(amr의 otp 시각부터 10분 이내, [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)), 확정 국내 번호, 다른 로그인 수단·이메일·변경 중 이메일·MFA·관리 표시·매핑 부재, 만 14세 이상과 현행 service·privacy 두 버전을 확인한다. 가입 경쟁에서 완료된 본인 N만 재사용하고 덮어쓰지 않는다. 공개 약관 웹 문서는 버전과 id를 싣고 DB 원문 조회를 열지 않는다. 이 문서를 내보내는 약관 공개 사이트 W는 Supabase 밖 정적 호스팅이며 Supabase 키·DB 자격을 갖지 않는다([호스팅 결정](terms-site-hosting.md)).
- is_registered는 010 번호를 8210 형식으로 통일해 01.phone 존재 여부만 반환한다. 이 기능 자체에 번호 열거 위험이 남는다. 요청 빈도 제한·이상 탐지와 직접 RPC 우회 여부를 시험하고 번호는 로그에서 제외한다. 미가입이면 비밀번호 찾기 SMS 발송을 생략한다. 발송 중 소멸 또는 인증 후 미가입도 암호 변경 없이 가입으로 보낸다. 인증 후에만 이번 S를 종료한다. 장애를 미가입으로 바꾸지 않는다.
- signInWithOtp, verifyOtp, signInWithPassword, updateUser, signOut과 토큰 갱신은 Auth 경로다. 비밀번호 찾기는 shouldCreateUser=false와 본인 가입 확인 후에만 변경한다. 앱의 번호 변경 전 비밀번호 재입력과 관리자용 화면 차단은 Auth 직접 호출까지 강제하지 못한다. Auth 설정·계정 분리·직접 호출 위험을 별도로 시험한다. 관리자 로그인 수단은 미정이다.

### 관리 객체 경계

[Supabase 관리 스키마](https://supabase.com/docs/guides/auth/managing-user-data)의 소유자·RLS·기본 권한은 앱 마이그레이션으로 바꾸지 않는다. 플랫폼이 허용한 auth.users·auth.sessions 트리거만 `postgres`가 설치한다. 우리 역할에는 auth 스키마 USAGE와 auth 표 열 권한을 줄 수 없다([실행 기록](evidence/2026-12-17-privileges-auth.md) 4.9의 8-7-a·b, [Supabase 안내](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema)). 그래서 auth 읽기는 두 수단으로만 한다. 세션 존재와 관리 표시는 트리거가 OLD/NEW로 채운 앱 소유 미러 표(세션 미러, 관리 표시 미러)에서 판정한다. 미러로 만들 수 없는 MFA·amr 등은 지정 경로의 `postgres` 소유 읽기 전용 래퍼로만 읽고, 해당 소유자에게는 래퍼 EXECUTE만 준다(2절 배포 기준 4의 예외). 미러 표는 비노출 스키마에 두고 ENABLE·FORCE RLS와 지정 소유자 선별 권한을 적용한다. 근거와 범위는 [auth 제약 설계 결정](auth-constraint-design.md#decision)을 따른다. 앱·웹·운영자·작업 로그인·Spring은 아래 객체 모두 직접 SELECT/INSERT/UPDATE/DELETE 금지다.

| 객체 | 함수 내부 SELECT | INSERT·UPDATE·DELETE |
|---|---|---|
| auth.users | id만 FK 대상. 이 FK는 `postgres` 소유 [31 자체 계정 표](04-table-specification.md#s31) 하나만 갖고 01·04는 31을 참조한다(2절 배포 기준 1). U 존재는 세션 미러, 관리 표시는 관리 표시 미러로 판정한다. 가입·정리용 확정 번호와 확인 상태, 이메일·변경 중 이메일, 수단·MFA 여부, confirmation_sent_at·last_sign_in_at은 지정 경로 래퍼로만 용도별 확인 | Auth만 수행. 앱은 행을 잠그지 않고 FK 행 쓰기와 계정 단위 advisory로 직렬화한다(4절). 확정 번호 변경 트리거와 미러 트리거는 재조회 없이 OLD/NEW만 써서 01.phone 또는 미러 표만 갱신 |
| auth.sessions | 직접 읽지 않는다. INSERT·DELETE 트리거가 OLD/NEW의 id·user_id로 세션 미러를 갱신하고, 검사는 미러의 id와 user_id 짝으로 한다. 종료 확인은 해당 S 부재, 기기 정리는 저장 S 소멸을 미러로 검사 | Auth만 수행. 앱 FK 없음. 미러 트리거가 실패하면 해당 Auth 동작도 실패한다 |
| Auth 로그인 수단·MFA 관리 객체 | 가입·정리(필요 시 탈퇴 amr) 전용 래퍼에서 해당 U의 존재 여부만 산출 | Auth만 수행. 내부 구조 의존과 접근 가능성 검증 전 기능 개방 금지 |

<a id="rows"></a>

## 2. 스키마와 테이블 권한

### 배포 기준

1. [Data API 노출 설정](https://supabase.com/docs/guides/api/securing-your-api)은 api만 둔다. public·app·private·core·auth와 내부 뷰·다른 API·Realtime으로 같은 자료를 우회 공개하지 않는다. api에는 28과 허용한 invoker만 둔다. 런타임에는 CREATE·소유권·역할 전환·TRUNCATE·REFERENCES·TRIGGER·GRANT OPTION을 주지 않는다. 테이블과 스키마는 배포 전용 NOLOGIN 역할 `gym_deploy` 소유다([역할 표](#roles)). 이 역할 소유 표는 auth.users FK를 만들거나 추가할 수 없고 `postgres`도 그 권한을 넘겨줄 수 없음을 8-8에서 확인했다([R-FK 기록](evidence/2026-12-17-cloud-compare.md) 4.3). 그래서 `postgres` 소유 [31 자체 계정 표](04-table-specification.md#s31) 하나만 auth.users FK를 갖고 01·04는 31을 참조하며, 이 한 표만 소유자 예외로 둔다(2026-12-17 [결정 7](auth-constraint-design.md#decision), 대체안 1). 31(`private.accounts`)에도 ENABLE·FORCE RLS와 지정 소유자 선별 권한을 적용하고, 배포 역할에는 31의 참조 열 REFERENCES만 준다. 클라우드 프로젝트의 노출 스키마는 대시보드 기본값이 `public, graphql_public`이었고, 8-9 첫 마이그레이션으로 api 스키마를 만든 직후 api만으로 바꿨다(2026-12-17. REST는 406 `PGRST106` "Only the following schemas are exposed: api", [8-9 기록](evidence/2026-12-17-first-migration.md) 6절). 새 클라우드 프로젝트도 같은 순서로 바꾼다. api가 없을 때 먼저 바꾸면 REST가 503 `PGRST002`가 된다([8-8 기록](evidence/2026-12-17-cloud-compare.md) 6절).
2. 앱 객체의 PUBLIC·anon·authenticated·기타 자동 부여된 역할에서 기존 테이블·열·시퀀스·함수·스키마 권한을 먼저 회수한다. 실제 생성 역할별로 전역 기본 PUBLIC EXECUTE를 회수하고 각 스키마의 추가 기본 부여도 제거한다. 기존 객체는 별도 처리하고 생성·회수·선별 부여를 같은 거래로 묶는다. [기본 권한은 기존 객체에 소급되지 않으며 전역 부여는 스키마별 회수로 취소되지 않는다](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html). 전역 회수는 함수를 만드는 `gym_*` 역할 6개마다 배포 거래 안에서 `SET ROLE` 뒤 `ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`으로 한다. `postgres`가 `FOR ROLE`로 대신 실행하면 그 역할의 권한 상속(INHERIT)이 필요해 `42501 permission denied to change default privileges`로 거절된다(8-9 실측). `postgres`의 전역 기본값은 바꾸지 않는다. 바꾸면 Supabase가 관리하는 public 객체에도 걸려 아래 public 기본 권한 차이를 그대로 두는 결정([결정 5](auth-constraint-design.md#after-cloud-compare))과 부딪치기 때문이다. 대신 `postgres` 소유 함수(auth 읽기 래퍼, 정기 대조)는 함수마다 PUBLIC·anon·authenticated·service_role에서 회수한다. 로컬과 개발 클라우드는 `postgres`가 만드는 public 객체의 기본 권한이 서로 다르다(8-8). 이 차이는 그대로 두고 같은 회수 SQL을 양쪽에서 실행해 대조했다. 우리 객체는 같음 118개였고, 다름 3개는 이 public 기본 권한 차이 그대로다. 우리 마이그레이션은 public에 객체를 만들지 않는다(2026-12-17, [8-9 기록](evidence/2026-12-17-first-migration.md) 3.4·7절).
3. anon과 authenticated는 api와 필요한 private 진입점의 스키마 USAGE, authenticated만 공지 열을 위한 app USAGE를 받는다. 둘 다 core 사용 금지다. 서버 로그인은 private USAGE와 담당 함수 EXECUTE만 받는다. 소유자는 참조 스키마 USAGE와 실제 사용하는 열·함수만 받는다. 권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다. `postgres`(auth 읽기 래퍼와 31의 소유자)도 `gym_*` 역할 6개의 구성원 INHERIT와 SET을 평소 모두 FALSE로 둔다. `gym_*` 역할끼리는 구성원 관계가 없어 서로 `SET ROLE`할 수 없다. 예외는 두 가지다. 배포(마이그레이션) 거래 안에서는 `SET ROLE`로 소유자를 정하는 구간 동안만 SET을 켜고([배포 거래의 SET](#deploy-set)), 백업 복원 작업 동안은 복원 대상 역할의 INHERIT·SET을 일시 완화한다([백업 복원](#restore)). 어느 쪽이든 끝나면 `pg_auth_members`에서 INHERIT·SET이 모두 FALSE인지 확인한다(사용자 결정 2026-12-17: 배포 때만 SET TRUE). INHERIT FALSE가 막는 것은 배포 역할 소유 객체의 소유자 권한(DDL·소유자 변경·권한 부여)과 쓰기 권한이다. 읽기는 막지 않는다. `postgres`는 `pg_read_all_data`의 INHERIT 구성원이라 INHERIT FALSE여도 우리 표를 모두 읽고, 그래서 덤프에는 INHERIT·SET 전환이 필요 없다([8-9 기록](evidence/2026-12-17-first-migration.md) 5절 D01).
4. 31개(01~28, [Auth 미러](04-table-specification.md#s29) 29·30, [자체 계정 표](04-table-specification.md#s31) 31) 전부 ENABLE 및 FORCE ROW LEVEL SECURITY를 적용한다. 객체 소유자에게 실행 계정을 겸하게 하지 않는다. superuser·BYPASSRLS·서비스 키는 정책을 우회할 수 있어 요청 처리에 사용하지 않는다. 예외는 auth 관리 객체 읽기 전용 래퍼뿐이다. `postgres`가 29·30을 직접 읽고 쓰는 초기 적재와 정기 대조(`private.reconcile_auth_mirrors`)는 요청 처리가 아니라 배포·운영 작업이므로 이 금지의 대상이 아니며, 요청 경로에서는 부르지 않는다(아래 적용표 29·30 행). 가입 상태·가입 완료의 MFA·amr(1절), 미완료 정리의 MFA, 필요 시 탈퇴 amr 확인에 한해 `postgres` 소유 래퍼를 비노출 private에 빈 search_path와 정적 SQL로 둔다. 판정 래퍼(`private.auth_phone_confirmed`·`auth_has_other_login`·`auth_has_mfa_factor`·`auth_session_amr_within`)는 불리언만 반환하고 확정 번호 원값은 complete_signup 소유자(`gym_signup`)만 EXECUTE하는 별도 래퍼 `private.auth_confirmed_phone` 하나만 반환한다. 판정 래퍼 EXECUTE는 `gym_signup`이 모두, `gym_incomplete_cleanup`이 `auth_has_mfa_factor`만 받는다. 탈퇴 amr 확인은 Edge 판정 여부가 정해지지 않아 아직 EXECUTE를 주지 않았다([8-9 기록](evidence/2026-12-17-first-migration.md) 3.2). EXECUTE는 지정 소유자에게만 주고 check_actor 등 매 요청 경로와 관리자 부여에는 쓰지 않는다([래퍼 범위](auth-constraint-design.md#auth-read)). [행 보안과 소유자 예외](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)를 따른다.

<a id="roles"></a>

### 8-9에서 만든 역할

8-9 첫 마이그레이션(`supabase/migrations/20261217035041_first_migration_role_base.sql`)에서 만든 역할이다. 모두 NOLOGIN·NOINHERIT·NOBYPASSRLS이고, 이미 있으면 속성을 확인해 다르면 배포를 중단한다. 아래 권한 외에는 받지 않는다([8-9 기록](evidence/2026-12-17-first-migration.md) 2·3절). 이후 업무 함수의 전용 역할은 각 기능을 만들 때 같은 원칙으로 더한다.

| 역할 | 용도 | 소유 객체 | 받은 권한 |
|---|---|---|---|
| `gym_deploy` | 배포 전용 소유자 | 스키마 `api`·`app`·`private`·`core`, 29 `private.auth_session_mirror`, 30 `private.auth_admin_flag_mirror`, 01 `app.members`, `private.set_row_timestamps`, 잠금 함수 `private.lock_namespace`·`account_lock_key`·`lock_account`, `private.sync_member_phone` | 31의 `auth_user_id` REFERENCES |
| `gym_session_mirror` | 세션 미러 트리거 실행 소유자 | `private.mirror_session_insert`·`mirror_session_delete`·`mirror_user_delete` | private USAGE. 29 INSERT(session_id,user_id)·DELETE·SELECT(session_id,user_id). 30 DELETE·SELECT(user_id) |
| `gym_admin_flag_mirror` | 관리 표시 미러 트리거 실행 소유자 | `private.mirror_admin_flag` | private USAGE. 30 INSERT(user_id)·DELETE·SELECT(user_id) |
| `gym_phone_sync` | 번호 동기화 트리거 실행 소유자 | `private.sync_confirmed_phone` | private·app USAGE. `sync_member_phone`과 잠금 함수 세 개 EXECUTE. 01 SELECT(auth_user_id,phone)·UPDATE(phone) |
| `gym_signup` | complete_signup 소유자(함수는 08 작업 3) | 아직 없음 | private USAGE. auth 읽기 래퍼 다섯 개와 잠금 함수 세 개 EXECUTE. 31 INSERT(auth_user_id)·SELECT(auth_user_id) |
| `gym_incomplete_cleanup` | 미완료 정리 선정 소유자(함수는 정리 기준 결정 뒤) | 아직 없음 | private USAGE. `private.auth_has_mfa_factor` EXECUTE |
| `postgres`(관리 역할, 소유자 예외) | 31·래퍼 소유, auth 트리거 설치, 초기 적재·정기 대조 | 31 `private.accounts`, auth 읽기 래퍼 다섯 개, `private.reconcile_auth_mirrors` | private USAGE. 29·30 SELECT·INSERT·DELETE(BYPASSRLS라 정책 없음). 트리거 함수 다섯 개 EXECUTE(설치용) |

- anon·authenticated는 api USAGE만 받았다. private 진입점·app(공지 열)·core 권한은 해당 기능을 만들 때 정한다. 그때 anon·authenticated에 private USAGE가 생기더라도 29~31은 표 권한이 없고 FORCE RLS가 걸려 있어 막혀야 하므로 회귀 시험으로 다시 본다(같은 기록 3.1).
- `postgres`의 `gym_*` 구성원은 명시 행(INHERIT FALSE·SET FALSE, grantor `postgres`)과 역할 생성 때 자동으로 받은 ADMIN 행(INHERIT FALSE·SET FALSE, grantor `supabase_admin`) 두 개다. ADMIN 행이 있어 `postgres`가 SET·INHERIT를 스스로 켜고 끈다. 로컬과 개발 클라우드가 같다(같은 기록 3.9·7절).

<a id="deploy-set"></a>

### 배포 거래의 SET 일시 허용

`postgres`의 `gym_*` 구성원 SET이 FALSE면 `SET ROLE`은 `42501 permission denied to set role`, `CREATE SCHEMA … AUTHORIZATION`과 `ALTER … OWNER TO`는 `42501 must be able to SET ROLE`로 거절된다(8-9 실측). 그래서 소유자를 정해 객체를 만드는 배포에는 SET이 필요하고, 사용자 결정(2026-12-17)에 따라 **배포 거래 안에서만** 켠다. 모든 마이그레이션은 다음 규칙을 지킨다([로컬 준비의 작성 규칙](local-setup.md#migration-rules)).

1. 켜기: `SET ROLE`이 필요한 구간 바로 앞에서 `grant <쓸 gym 역할> to postgres with inherit false, set true`.
2. 작업: `SET ROLE`로 소유자를 정해 객체를 만들고 기본 권한을 바꾼다. 구간 끝은 `reset role`.
3. 끄기: 같은 마이그레이션 파일(같은 거래) 안에서 `grant <같은 역할> to postgres with inherit false, set false`. 중간에 실패하면 켜기·끄기가 함께 롤백된다. 켜기·끄기는 같은 거래 안에서 바로 반영되고, 끈 뒤에도 이미 만든 객체의 소유자와 역할별 기본 권한은 그대로다.
4. 확인: 배포 뒤 `pg_auth_members`에서 `postgres`→`gym_*` 각 역할의 행이 두 개이고 INHERIT·SET이 모두 FALSE인지 시험한다(8-9 실행기 G01·G02). 끄기를 뺀 사본을 적용하면 이 시험이 실패함을 확인했다(같은 기록 3.9 음성 시험).

auth 표 트리거 설치와 초기 적재는 `postgres` 자신으로 실행하므로 SET이 필요 없다. 이 구간 밖에서 SET을 켜 두지 않는다.

<a id="restore"></a>

### 백업 복원과 배포 기준 3의 일시 완화

8-8 덤프·복원 시험([기록](evidence/2026-12-17-cloud-compare.md) 4.3 X1~X8)에서 superuser가 아닌 `postgres`로 그대로 복원하면 배포 역할 소유 표가 모두 소유자를 잃었다. auth FK 유무와 무관하다. 보존된 경우는 스키마와 배포 역할의 스키마 권한을 먼저 만들고 `postgres`가 배포 역할을 INHERIT TRUE로 가진 상태(X6·X7)와 superuser 복원(X8, 클라우드에는 superuser가 없음)뿐이었다. 스키마만 먼저 만들고 INHERIT가 FALSE면 데이터·PK·인덱스·FK가 빠졌다(X5). 그래서 복원은 2026-12-17 [결정 7](auth-constraint-design.md#decision)의 (나) 방식으로 한다. 8-9에서 실제 마이그레이션 객체로 이 순서를 시험했다([8-9 기록](evidence/2026-12-17-first-migration.md) 5절). 켜고 끄는 순서 자체는 맞았지만, 배포 역할 외에 함수 소유자 역할이 있으면 처음 절차(배포 역할의 INHERIT만 켬)로는 트리거 함수 다섯 개가 `postgres` 소유 SECURITY DEFINER로 남고 ACL을 잃었다. 아래는 실측 보완을 더한 절차이며, 이 절차로 로컬과 개발 클라우드 모두 원본과 같게 복원됐다.

복원 대상 역할은 배포 역할 `gym_deploy`와 함수 소유자 역할 `gym_session_mirror`·`gym_admin_flag_mirror`·`gym_phone_sync`다([역할 표](#roles)).

1. 평소에는 `postgres`의 `gym_*` 구성원 INHERIT·SET을 모두 FALSE로 둔다(배포 기준 3 유지). 덤프는 이 상태로 만든다(`pg_read_all_data`, 배포 기준 3).
2. 복원 작업 때만 복원 대상 역할의 SET을 TRUE로 켠다. SET이 없으면 다음 단계의 스키마 선생성과 덤프의 소유자 변경 17건이 `42501 must be able to SET ROLE`로 거절되어 스키마·표·함수가 모두 `postgres` 소유로 남는다(같은 기록 5절 `-NoSet`).
3. 대상 스키마와 배포 역할의 스키마 권한을 먼저 만들고, 함수 소유자 역할 세 개에 private CREATE를 임시로 준다. 덤프의 `ALTER FUNCTION … OWNER TO`는 새 소유자에게 스키마 CREATE를 요구한다.
4. 복원 대상 역할의 INHERIT를 TRUE로 켜고 소유자를 포함한 덤프로 복원한다. 함수 소유자의 INHERIT도 켜야 덤프의 함수 `REVOKE … FROM PUBLIC`·`GRANT … TO postgres`가 소유자 권한으로 실행된다. 켜지 않으면 경고만 남고 트리거 함수에 PUBLIC EXECUTE가 남는다. 복원 뒤 3의 private CREATE를 회수한다.
5. auth 표 트리거는 `auth` 스키마 표에 속해 우리 스키마 덤프에 들어가지 않는다. 마이그레이션과 같은 문장으로 다시 설치하고 정기 대조(`private.reconcile_auth_mirrors(true)`)로 미러를 맞춘다.
6. 원본과 복원본의 소유자·FK·인덱스·ACL·정책·함수 정의·트리거·행 수를 대조한다.
7. INHERIT·SET을 함께 FALSE로 되돌리고 `pg_auth_members`에서 둘 다 FALSE인지 확인한다.

**2~7을 진행하는 동안은 배포 기준 3("권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다")이 일시적으로 완화된다.** 완화 범위는 복원 대상 역할 네 개이고, 내용은 INHERIT와 SET이다. 그동안 auth 읽기 래퍼와 31의 소유자인 `postgres`가 이 역할들 소유 객체의 소유자 권한을 상속하고 그 역할로 전환할 수 있다. 3의 private CREATE 임시 부여도 같은 동안 "소유자는 실제 사용하는 열·함수만 받는다"를 일시 완화한다. 마이그레이션도 배포 거래 안에서 같은 임시 부여·회수를 한다. 켜기를 빠뜨리면 X5처럼 자료가 빠지거나 소유자를 잃고, 끄기를 빠뜨리면 완화가 상시가 되므로 7의 확인을 생략하지 않는다. 오류는 모두 모으고 스키마가 이미 있다는 `42P06` 외에는 실패로 본다. 문서 절차만 쓴 복원에서 나온 `42501`을 무시하면 `postgres`(BYPASSRLS)가 정의자인 트리거 함수가 남아 권한 경계가 넓어진다. SET 옵션은 평소 FALSE이고, 배포 거래 안에서만 켰다 끄며([배포 거래의 SET](#deploy-set)), 복원 동안은 INHERIT와 함께 복원 대상 역할만 켠다(사용자 결정 2026-12-17). 클라우드 복원 시험은 처음 판(SET 상시 TRUE)으로 통과했고, SET을 평소 FALSE로 바꾼 판의 복원 시험은 로컬에서만 했다(클라우드는 미입증). 로컬 실행 방법은 [로컬 준비](local-setup.md#restore)에 있다.

### 표를 정책으로 옮기는 방법

**직접 권한**은 28 공개 SELECT와 20의 authenticated 열 SELECT만 예외다. 그 외 모든 표에서 공개·미완료·회원·등록·관리자·운영·작업·Spring의 직접 네 동작은 모두 거절한다. 20도 Data API에서 원표 경로는 없다. 공개 및 로그인 후 모두 직접 쓰기 금지다. PUBLIC 자체에 부여하지 않는다.

- 28은 anon·authenticated의 SELECT USING을 platform이 ios 또는 android인 행으로 제한하고 platform, minimum_build, latest_build, store_url만 준다. 추가 열과 공통 시각은 숨긴다.
- 20은 authenticated의 SELECT USING을 비노출 판정 함수 private.can_read_announcement(center_id)가 참일 때로 둔다. 함수는 토큰에서 읽은 현재 세션으로 등록 M(C) 또는 A(C)인지 확인해 참·거짓만 준다. 별도 주체 인자를 받지 않는다. id, center_id, title, body, is_pinned, published_at만 허용한다. 목록은 body도 뺀다. 본문은 같은 범위의 상세에서만 반환한다. 열 권한만으로 본문과 목록을 구분할 수 없으므로 api 반환형도 고정한다.
- **함수 내부 표기**에서 R/I/U/D는 각각 SELECT/INSERT/UPDATE/DELETE다. ‘등록’은 회원 권한도 포함한다. 각 칸은 해당 주체의 허용 호출이 일으킬 수 있는 효과의 상한이다. 빈 권한은 –로 쓴다. 관리자 R도 호출별 반환 열을 합쳐 공개하지 않는다. R에는 내부 판정·집계가 포함되며 클라이언트 반환은 3절로 좁힌다. 공통 검사·잠금·접수·후속 처리와 자동 부수 효과는 마지막 칸을 합쳐 읽는다. 운영·서버도 마지막 칸의 지정 경로에만 해당한다. 연쇄 삭제·SET NULL은 FK 효과로만 허용하며 자식에 독립 변경 권한을 추가하지 않는다. 탈퇴 센터 선별과 신청 삭제 검산의 R은 각각 06·07의 지정 키만 내부에서 읽는 권한이다.
- **공통 시각**은 [04의 구분](04-table-specification.md#rules)과 [05의 기록 시각](05-database-functions.md#contract)을 따른다. 모든 INSERT에서 created_at은 DB 기본값 clock_timestamp()로 채운다. 변경형(01·04~06·08·11·13·14·16·17·21~25·27·28)에만 비노출 SECURITY INVOKER 행 트리거 함수를 둔다. BEFORE INSERT는 NEW.updated_at을 NEW.created_at과 같게, BEFORE UPDATE는 created_at을 보존하고 NEW.updated_at을 clock_timestamp()로 설정해 NEW를 반환한다. 별도 테이블 쓰기 없이 WITH CHECK 전에 적용한다. [PostgreSQL 행 트리거](https://www.postgresql.org/docs/current/trigger-definition.html)와 [Supabase 트리거](https://supabase.com/docs/guides/database/postgres/triggers)를 따른다.
- 아래 ‘열만’은 업무 열 기준이다. 직접 쓰는 함수 소유자도 두 공통 시각의 INSERT·UPDATE 열 권한 없이 기록하며 클라이언트 지정은 거절한다. 추가형에는 updated_at이 없고 잠금 전용·변경 0건에는 시각 갱신도 없다. 시각을 읽는 권한은 필요한 경로에만 별도로 준다.
- **내부 RLS**는 용도별 NOLOGIN·NOBYPASSRLS 함수 소유자를 대상으로 아래 동작만 연다. 사용자 토큰을 쓰는 20 정책과 별개다. SELECT·DELETE는 USING으로 기존 행, INSERT는 WITH CHECK로 새 행, UPDATE는 USING과 WITH CHECK 양쪽을 검사한다. [UPDATE 조건·식에서 읽는 열](https://www.postgresql.org/docs/current/sql-update.html)과 DELETE의 참조 열에는 SELECT가 필요하다. [CREATE POLICY의 UPDATE 행과 각주 (a)](https://www.postgresql.org/docs/current/sql-createpolicy.html)에 따라 기존 값이나 새 값을 읽는 UPDATE는 SELECT USING으로 기존 행을 거르고 새 행도 검사한다. WHERE가 기존 열을 읽으면 RETURNING을 생략해도 같다. [Supabase의 UPDATE 정책](https://supabase.com/docs/guides/database/postgres/row-level-security)도 함께 대조한다. 명시하지 않은 동작은 정책과 GRANT 모두 없다. [PostgreSQL CREATE POLICY](https://www.postgresql.org/docs/current/sql-createpolicy.html)의 허용 정책 OR 결합을 고려해 역할별·동작별로 분리하고 공통 조건을 각 분기 안에 넣는다.
- 내부 정책에서 정적으로 검사 가능한 상태·종류·필수값은 아래 조건을 적용한다. 예를 들어 승인용 06 변경은 기존 pending에서 새 approved와 결정 A 필수, 정리용 21 삭제는 30일 경과, 18·19는 추가만 가능하다. 일반 회원 조회와 회원용 집계에는 무조건 참인 정책을 두지 않는다. 검사·시스템 처리 등에서 정책만으로 대상을 정할 수 없는 내부 동작은 해당 전용 역할에 한해 USING 또는 WITH CHECK가 true일 수 있다. **이 경우 RLS 자체는 그 역할의 센터 간 접근을 막지 못한다.** 행별 U·S·C·N·M·A·원인·기존값 비교는 검증된 함수 인자와 명시적 조회·변경 조건으로 강제한다. 원행 잠금 뒤 새 값의 부모·소유·상태까지 확인하고 기대 건수와 다르면 중단한다. 클라이언트가 바꿀 수 있는 세션 변수로 정책을 열지 않는다.
- 잠금 SELECT도 [열 하나 이상의 UPDATE 권한](https://www.postgresql.org/docs/current/sql-select.html)이 필요하다. 01·05·26 등에서 단순 잠금만 필요한 경우 비노출 잠금 함수 소유자에게만 최소 열 UPDATE와 대상 SELECT·UPDATE USING을 허용하고 일반 변경 WITH CHECK는 false로 닫는다. 실제 잠금과 변경 거절을 따로 시험한다. auth.users 행은 최소 권한으로 잠글 수 없어([실행 기록](evidence/2026-12-17-privileges-auth.md) 4.9의 8-7-c) 앱이 잠그지 않는다. 가입·부여·번호 변경 경합은 Supabase 권고대로 계정 단위 advisory 잠금과 잠금 뒤 재확인으로 직렬화한다(4절, [순서 규칙](auth-constraint-design.md#lock-order)).

### 회원 조회의 SELECT USING

[02의 접근 범위](../foundation/02-requirements.md)와 [03의 일반 조회](03-database-design.md)에 따라 조회 함수 안에서도 RLS가 행을 거른다. 각 분기는 1절의 유효 U·S와 현재 N을 필수로 검사한다. 등록 조건은 **그 행의 C**에 대한 active M(C)이며 소유 조건이 있으면 **그 M의 id**까지 일치해야 한다. 요청한 C·기간·단건 id는 함수가 추가로 좁힌다. 권한이 다른 분기는 조회 소유자와 SELECT 정책을 분리한다.

| 조회 경로 | RLS에서 허용할 행 |
|---|---|
| 계정·검색·센터 목록 | 01.id=N, 22.member_id=N. 05 검색은 등록 전에도 기본 열만, 내 목록은 본인 06의 pending·표시 중 rejected와 본인 08.active에 연결된 센터만. 06·08 자체도 이 본인·상태 조건 적용 |
| 수업·공지 | 12·13은 등록 C의 종류와 노출 회차만. 20 회원 분기는 등록 C만, 관리자 분기는 별도 A(C) 검사 |
| 일정·해제 미리보기·내 예약 | 17은 등록 C·본인 M의 confirmed 또는 마감 전 유효 waiting만. 연결된 13도 같은 C의 노출 L만 |
| 권·홀딩·이력 | 14는 등록 C·본인 M의 미회수 P만. 15·16·19도 같은 C와 이 P를 통해 소유를 확인하고 19는 debit·refund·adjust만. 회수권 이름은 아래 별도 경로만 허용 |
| 이력의 관련 수업 전용 | 등록 C·본인 M의 미회수 P에 속한 19.debit·refund의 (C,pass_id,booking_id)와 (C,P,B)가 일치하는 같은 M의 17.confirmed·cancelled만. 13은 그 17의 (C,class_id)와 일치하고 is_visible인 L만 |
| 알림·미읽음 | 21은 본인 N·30일 미만이면서 등록 C 또는 registration·disconnected. 요청 C 생략과 선택 범위는 5절 적용 |
| 인원·순위 전용 | 등록 C·노출 L에 속한 17의 confirmed·유효 waiting만 타 M까지 허용한다. 별도 집계 함수만 읽고 내 순위의 기준은 본인 유효 B에서 구한다 |

정책의 세션·소유 판정은 [비노출 definer](https://supabase.com/docs/guides/database/postgres/row-level-security)로 격리한다. 01·08 정책 → 검사 소유자의 check_actor → 검사 전용 기초 정책으로 끝낸다. 하위 행에서 부모를 검사할 때도 19·16·15 → 14 → 등록 검사, 집계 17 → 13 → 등록 검사처럼 한 방향만 허용한다. 이력 전용 SELECT USING은 13 → 17 → 19 → 14 → 등록 검사 순으로만 참조한다. 이때 17에서 13을 다시 검사하지 않고, 19에서도 17을 역조회하지 않는다. 일정·집계 정책과 합치지 않는다. 검사 역할은 일반 조회 역할을 상속하지 않는다. 공개 번호 존재·가입 전 자기 상태·종료 확인은 각 전용 경로에만 두고 일반 조회 정책에 OR로 더하지 않는다.

### 테이블별 적용표

| 04 객체 | 회원·등록 | 관리자 | 운영·서버·공통 효과와 행·열 경계 |
|---|---|---|---|
| 01 members | RU 본인 | R 신청·연결 | 공개 R 번호 존재만, 인증 R 본인·I 가입, 검사 R, 확정 번호 트리거 R auth_user_id·phone 및 U phone, 생성·prepare_push·read_push·resume_push 각각 대상 N의 id·push_enabled만 R, 탈퇴 D. 본인 수정은 이름·생일·성별과 별도 전체 푸시 설정뿐 |
| 02 terms | R 신청 | – | 가입 R, 운영 RI 새 버전만, 약관 대조 작업 R(W·DB 대조와 게시 마감 점검). 종류별 적용 시각이 지난 최신 id 검사 |
| 03 term_acceptances | – | – | 가입 I 본인 N과 필수 약관, 동의 시각. subject_id 보존, 일반 열람 없음 |
| 04 center_admins | – | R 자기 A | 검사·정리 R, 운영 RIU 부여·회수·FK 해제, 탈퇴 RU 관련 A만 |
| 05 centers | R 검색 | R 소속 | 운영 RIU 개설·기본 정보. 검색은 C·이름·주소·전화·영업시간·소개만, 잠금은 대상 C |
| 06 join_requests | RIUD 본인 | RU 해당 C | 알림 생성 R 신청 결정·수신자. 탈퇴 센터 선별 R 본인 모든 상태의 member_id·center_id만, 탈퇴 정리 RD 본인 pending만, 나머지 FK NULL. 신규 pending, 표시 거절 종료, 결정·삭제 조건은 4절 |
| 07 center_consents | I 신청 | R 동의 확인 | 신청 시 C·J·당시 N·center_share 일치, 관리자에게 동의 여부만. 취소·표시 거절 삭제·탈퇴 pending 정리 시 검산 R center_id·request_id·subject_id만. D 권한 없이 06 삭제에 따른 연쇄만 허용 |
| 08 center_members | RU 본인 | RIU 해당 C | 검사·작업·알림 생성 R, 준비·수신·복구 R 대상 N·C·status, 승인 순서 전용 R 해당 N의 전체 active 최대 순서만, 탈퇴 RU 관련 M. 회원은 active 표시 순서·해제만, 승인만 생성·재연결 |
| 09 member_snapshots | RI 해제 순번·추가 | RI 종료·후보 | 탈퇴 RI 활성 종료. C·M별 마지막 사본, 네 프로필 값만 복사 |
| 10 membership_links | – | RI 승인 | C·J·M·A와 당시 대상 일치, 신규·재연결·인계별 이전 사본 검사. 승인 J로 M만 반환 |
| 11 center_settings | – | RU 해당 C | 운영 RI 개설 시 기본값과 중복 대조, 회차 생성 R, 기존 회차 소급 변경 없음 |
| 12 class_types | R 등록 | RI 해당 C | 자격 판정 R. 같은 C의 K와 이름만, 종류 추가만 |
| 13 classes | R 등록 | RIU 해당 C | 정리·작업·알림 생성 R, 명단 R 소속 L·K·시각. 회원은 is_visible만, 이력 전용은 연결된 C·L·노출 판정과 제목·시각만 R, 관리자 설정·정원·폐강은 05의 변경 가능 상태와 열만 |
| 14 passes | R 등록 | RIU 해당 C | 알림 생성 R 원인 P, 원장·소진 RU. 회원 일반 조회는 미회수만, 지난 본인 확정 B의 회수 P 이름만 별도 R. M 소유, 발급은 active, 회수·기간 변경·조정과 잔여 반영 분리 |
| 15 pass_class_types | R 등록 | RI 발급 | 자격 R, P와 K의 C 동일. 발급 때만 추가 |
| 16 pass_holds | RIU 등록 | RU 해당 C | 자격·알림 원인 R, 단축·회수 RU 자동 정리. P 소유와 미취소 기간 확인 |
| 17 bookings | RIU 등록 | RIU 해당 C | 정리·승격 RU, 알림 생성 R 원인·U 수업 알림 표식만, 명단 R 확정·유효 대기의 B·M·P·상태·순번·출석. C·M·L·P 일치, 집계 외 회원은 자기 B만, 이력 전용은 원장과 연결된 본인 B의 C·M·P·B·L·status만 R. 알림 표식 변경 시 updated_at 자동 기록 |
| 18 booking_events | – | R 이용 이력 | 사건 RI 순번 확인·추가. 해당 B 전후와 원인만, 알림 표식 단독 변경 제외 |
| 19 pass_ledger | R 등록 | R 해당 C | 원장 RI 해당 P 순번·증감, 소진·알림 원인 R. 회원은 debit·refund·adjust의 표시값만 반환, 이력 전용 R에 C·P·booking_id·kind·entry_no 포함, note 비공개 |
| 20 announcements | R 등록 | RI 해당 C | 생성 전용 R 해당 G의 id·C·제목·본문 요약용 원문, 회원·관리자 조회는 위 열 정책, 게시 시 C·현재 A 고정. 수정·삭제 없음 |
| 21 notifications | RU 본인 | – | 생성 RI 수신자·사건 키와 생성 시각 확인, 해제 R N·F·C·종류, 준비 R 관계·종류·수명·push_before, 수신·복구 R 여기에 제목·본문·이동 정보 추가, 정리 RD, 탈퇴 연쇄. 읽음 변경은 미읽음의 read_at만 |
| 22 notification_preferences | RIU 본인 | – | 생성·준비·수신·복구 R 대상 N·kind·enabled, 탈퇴 연쇄. N·종류 고정, enabled만 변경 |
| 23 push_devices | RIUD 기기 등록·종료 | – | 생성 R member_id·session_id·id만, 준비·결과·수신·복구 R 대상 N·S·V·등록 시각, 준비만 추가 R token, 결과 D 확정 무효만, 정리 RD, 탈퇴 연쇄. 등록 시 R은 같은 N·S 또는 제출 토큰 일치 행, D는 그중 교체·인계 대상만 허용, 토큰 반환은 발송 준비 전용 |
| 24 push_outbox | – | – | 생성 I, 해제 전용 R 일반 pending·sending과 중단 결과, U 미발송 중단만, 점유·발송 RU, 수신·복구 R 발송 관계·상태와 복구용 시도 수. N·F·V 일치, 21·23 연쇄만 삭제. 점유만 승인 번호 초기화, 준비만 번호 기록, 결과는 번호 대조만 |
| 25 command_results | – | – | 공통 RI 주체·동작·R별, 시스템·탈퇴·N 생성 전 가입 거절·무권한 폐기 I 금지, 종료 검사 R, 신청 삭제 U 참조 제거, 탈퇴 D 관련 N·A만 |
| 26 private.pending_commands | – | – | 접수 I, 선두·결과 조회 R, 실행 RD 해당 Q. 재시도 중 인자·시각 불변 |
| 27 private.account_deletions | – | – | 검사 R, 탈퇴·미완료 선정 I, 삭제 작업 RUD 해당 U·시도만 |
| 28 api.app_versions | R 공개 | R 공개 | 운영 RIU 플랫폼별 빌드·URL, 최소 이상 최신·역행 금지 |
| 29 세션 미러(private.auth_session_mirror) | – | – | 비노출 스키마, ENABLE·FORCE RLS. 쓰기는 세션 미러 트리거 실행 소유자(`gym_session_mirror`)의 I·D만: auth.sessions AFTER INSERT의 S·U 추가, auth.sessions AFTER DELETE의 해당 S와 auth.users AFTER DELETE의 해당 U 행 삭제. 이 역할은 I·D와 삭제 조건 열(session_id·user_id)의 SELECT, 이 역할 대상 정책 INSERT WITH CHECK·DELETE USING·SELECT USING을 받는다(SELECT는 삭제 대상 판정용). 같은 실행 소유자가 auth.users AFTER DELETE에서 30의 해당 U 행도 D. U 없음. 조회 목적의 읽기는 check_actor 검사 소유자와 종료 확인·기기 정리 경로 소유자의 R만. 설치자 `postgres`는 초기 적재와 정기 대조(적용)용 R·I·D를 가진다(BYPASSRLS라 정책 없음). 요청 경로에는 쓰지 않는다(배포 기준 4). 클라이언트·Spring 접근 없음 |
| 30 관리 표시 미러(private.auth_admin_flag_mirror) | – | – | 비노출 스키마, ENABLE·FORCE RLS. 쓰기는 관리 표시 미러 트리거 실행 소유자(`gym_admin_flag_mirror`)의 I·D와 29 세션 미러 트리거 실행 소유자의 D만: auth.users AFTER INSERT와 관리 표시 키 `WHEN` 조건 AFTER UPDATE에서 표시가 생기면 추가·사라지면 삭제, 계정 삭제 시 29의 auth.users AFTER DELETE 트리거가 그 실행 소유자 권한으로 함께 삭제. 두 역할 모두 삭제 조건 열 user_id의 SELECT와 이 역할 대상 정책 DELETE USING·SELECT USING을 받고, 관리 표시 미러 트리거 실행 소유자는 INSERT WITH CHECK도 받는다(SELECT는 삭제 대상 판정용). U 없음. 조회 목적의 읽기는 관리자 전용 판정의 check_actor 검사 소유자와 grant_admin 1차 확인·U 잠금 뒤 재검사 소유자의 R만. 설치자 `postgres`는 초기 적재와 정기 대조(적용)용 R·I·D를 가진다(BYPASSRLS라 정책 없음). 요청 경로에는 쓰지 않는다(배포 기준 4). 클라이언트·Spring 접근 없음 |
| 31 자체 계정 표(private.accounts) | – | – | `postgres` 소유(배포 기준 1의 유일한 소유자 예외), 비노출 스키마, ENABLE·FORCE RLS. auth.users FK(ON DELETE CASCADE)를 가진 유일한 표이고 01·04가 FK(RESTRICT)로 참조한다. 배포 역할은 참조 열 REFERENCES만 받는다. 행 생성은 가입 소유자(`gym_signup`)의 I(auth_user_id)·R(auth_user_id)과 정책 `accounts_signup_insert`(WITH CHECK true)·`accounts_signup_select`(USING true)뿐이다. `INSERT … ON CONFLICT DO NOTHING`이 열 SELECT 권한과 SELECT 정책을 모두 요구한다(8-9 T09·T10). 04 부여 경로 소유자는 04를 만들 때 같은 방식으로 더한다. 행 삭제는 Auth 계정 삭제의 FK 연쇄뿐이고 앱 역할에는 D가 없다. 01·04가 참조하는 동안 Auth 삭제는 01·04의 RESTRICT가 연쇄를 막아 실패한다(관리 API는 HTTP 500, 오류 코드 `23503`). U 없음. 클라이언트·운영자·Spring 직접 접근 없음([8-9 기록](evidence/2026-12-17-first-migration.md) 3.6) |

### 내부 정책의 동작별 조건

아래는 앞 표의 허용 동작에만 적용한다. R은 해당 목적에 필요한 행, D는 명시된 삭제 대상만 USING에 넣는다. I는 새 행, U는 전이 전과 후를 나눠 검사한다. 모든 저장에는 [04의 필수값·FK·CHECK](04-table-specification.md#rules)가 함께 적용된다. 한 역할이 여러 전이를 담당하면 가능한 전이의 합집합까지가 정책 범위다. 어느 기존 행과 새 행의 조합이 허용되는지는 함수에서 별도로 제한한다.

| 대상 | 기존 행 조건 | 저장 조건과 변경 제한 |
|---|---|---|
| 01~05 | 검사 역할은 식별·상태 열만, 권한 회수는 유효 A, 회원 삭제는 탈퇴 경로만 | 번호 동기화는 아래 트리거 정책 적용. 가입은 U·확정 번호 고정, 수정은 용도별 열만. 약관과 가입 동의는 추가만. 새 A는 미회수, 회수 뒤에만 계정 FK 해제. 센터 id 유지 |
| 06~10 | 06 탈퇴 선별 SELECT USING은 member_id=N만, 탈퇴 DELETE USING은 member_id=N AND status='pending'. 결정·취소는 pending, 거절 카드 종료·회원 삭제는 표시 중 rejected. 07 검산 SELECT USING은 보존한 (C,J,N)과 세 키가 모두 일치할 때만. 연결 종료는 active, 탈퇴는 disconnected도 포함 | 새 신청은 pending, 결정 시 A와 시각 필수. 08은 승인 시 active, 해제 시 disconnected, 탈퇴 시 withdrawn의 N·순서·시각 조합 강제. 동의·사본·이력은 추가만 |
| 11~13 | 현재 C의 설정과 종류, 폐강은 미폐강만 | 설정·회차 허용 열 분리, 정원과 시각 순서 검사, 종류 추가만. C 이동 불가 |
| 14~16 | 등록 회원 조회·홀딩은 미회수 권, 취소·종료는 미취소 홀딩. 지난 상세 전용 R은 등록 C·본인 M·지난 노출 L의 confirmed B가 사용한 같은 C·M의 회수 P만 허용하며 이름만 반환. 복구·관리 조회는 회수 상태도 필요 | 발급 때 M과 허용 K 고정, 잔여·기간·홀딩 전후는 원장과 일치. 회원 홀딩 변경으로 P·소유자 교체 불가 |
| 17~20 | 승격은 waiting, 출석·수업 알림 표식은 confirmed, 취소는 대상 상태 일치 | 생성은 waiting 또는 confirmed, 승격은 confirmed, 취소·종료는 cancelled 또는 expired. C·M·L 고정. 사건·원장·공지는 추가만 |
| 21~24 | 읽음은 30일 미만 미읽음, 정리는 만료 건. 기기 삭제는 본인 S 종료·제출 토큰 인계·본인 N·S의 토큰 변경 또는 reset=true 교체·소멸·확정 무효만. 해제 UPDATE USING은 21로 같은 N·F·C 일반 건을 확인한 pending·sending만. 해제 SELECT USING에는 같은 관계의 skipped·기한 NULL도 포함. 점유와 발송은 5절 상태별 제한 | 새 알림 미읽음, 읽음 후 시각 필수. 기기 삽입은 검증한 N·S와 제출 토큰만, 갱신은 동일 N·S·토큰의 reset=false에서 플랫폼·등록 시각만. 발송 생성 pending, 점유 sending에만 기한 필수, 해제 WITH CHECK는 같은 일반 건의 skipped와 lease_until NULL만, 종료 시 기한 제거. 준비 승인은 sending에서 NULL → 현 시도 번호만 허용 |
| 25~28 | 참조 제거는 해당 신청 결과, 삭제는 탈퇴 관련 결과와 처리 대상 Q·삭제 작업만. 빌드 수정은 같은 플랫폼 | 결과 변경은 해당 참조 NULL만, updated_at은 자동 기록, 접수 수정 금지. 27은 U·사유 고정과 시도·재시도 시각만 갱신. 빌드는 0 이상 최소 ≤ 최신 |

<a id="calls"></a>

## 3. 호출별 EXECUTE와 소유자

### 경로 규칙

- api 함수 소유자는 테이블 권한이 없는 배포 전용 역할이다. 모두 SECURITY INVOKER다. **열 조회**는 20의 RLS와 열 권한을 그대로 쓴다. private.can_read_announcement는 authenticated에만 EXECUTE를 주는 검사 전용 SECURITY DEFINER다. 비공개 check_actor는 검사 소유자로 01·04·08·25·27과 세션 미러·관리 표시 미러의 최소 식별·상태·종료 판정 열만 읽는다. auth 표는 읽지 않는다. 이 역할의 SELECT 정책에는 다시 검사 함수를 넣지 않는다. 자기 참조 재귀와 임의 U·S 조회를 막는다. 회원 조회 소유자는 정책 평가에 필요한 private USAGE와 현재 세션 판정 함수 EXECUTE만 검사 경로에서 받는다. 정책용 함수는 행의 식별자를 받아 검증된 토큰으로 check_actor를 호출하고 일치 여부만 반환한다.
- **조회·즉시·접수·후속**은 api의 얇은 invoker와 대응하는 private 세션 진입점 양쪽의 정확한 서명에 EXECUTE가 필요하다. 공개는 anon·authenticated, 나머지는 authenticated만 부여한다. 가입 여부·회원·관리자 구분은 동일 DB 역할 안에서 진입점이 강제한다. 예를 들어 api.book_class → private.book_from_session이며 직접 후자를 불러도 같은 검사를 거친다. 시각·역할·주체를 인자로 받지 않는다.
- private 진입점은 원본·민감 열과 변경 권한을 호출자에게 주지 않기 위해 SECURITY DEFINER로 둔다. 소유자는 공개 번호 검사, 본인 조회, 등록 집계, 관리자 조회, 가입, 개인 변경, 접수, 실행, 각 서버 작업별로 분리한다. 공개용은 01.phone 존재 검사만 가능하다. 조회용은 읽기 전용이다. 접수용은 검사와 26 추가만 가능하고 실행 권한을 갖지 않는다. 실행은 아래 내부 함수에만 위임한다.
- 내부 private·core는 상위 전용 소유자가 이미 필요한 권한을 가진 경우 invoker, 검사·업무별 권한을 분리할 때만 별도 소유자의 definer로 둔다. 아래 표에서 ‘전용’은 그 기능의 역할이 소유하는 definer, ‘상속’은 실행 문맥을 유지하는 invoker다. 상속 함수의 정의 소유자도 배포 전용이다. definer 안에서는 current_user가 소유자이므로 사용자 식별에 쓰지 않는다. 역할별 테이블 권한은 2절과 담당 함수의 실제 참조 교집합만 준다. 권 이력·발송 준비·신호 수신·복구·승인 순서·인원 집계·지난 권 이름·번호 동기화·알림 생성·해제 중단은 서로 다른 전용 역할이다. 05에 없는 전용 함수 이름은 구현 후보로 둔다.
- 전 함수에 빈 search_path를 고정하고 스키마를 붙여 테이블·함수·타입을 참조한다. 신뢰한 내장 연산만 사용한다. 동적 객체명·사용자 지정 정렬식·임의 SQL·예상 밖 오버로드와 기본 인자를 막는다. 입력은 [05의 필수 타입·허용 키](05-database-functions.md#contract)로 한정하고 출력은 명시 열만 조립한다. [Supabase 함수 권한](https://supabase.com/docs/guides/database/functions)과 [PostgreSQL 함수 보안](https://www.postgresql.org/docs/current/sql-createfunction.html)을 따른다.

### 03 9.1의 대표 호출 54개

같은 행의 호출은 같은 주체와 경로다. 번호는 대조 순서다. 즉시는 한 거래, 접수는 26 저장 후 별도 실행이다. 변경은 원래 요청 키 R이 필수다. 관리자 업무는 C가 필수이며 다른 호출도 경로상 생략된 C를 실제 부모에서 결정한다.

| 번호 | 호출 | 주체·경로 | 추가 제한 |
|---|---|---|---|
| 01 | is_registered | 공개 조회 | 형식 검사 후 참·거짓만 |
| 02 | signup_status | 인증 조회 | 자기 01 존재만 |
| 03 | complete_signup | 인증 즉시 | 1절 가입 조건, 완료 중복은 신규 생성 금지 |
| 04 | update_profile | 회원 즉시 | 프로필 세 값만, 생일 정정도 나이 확인 |
| 05 | search_centers | 회원 조회 | 기본 정보와 내 신청·등록 상태 |
| 06~08 | request_join, cancel_join, delete_rejected_join | 회원 접수 | 본인 C·신청 J와 해당 상태 |
| 09 | list_my_centers | 회원 조회 | active와 pending·표시 거절 카드, 본인 30일 미만 미읽음 여부를 active 센터별 일반 알림과 전역 예외로 나눠 집계. active가 없어도 서버 D(today) 포함 |
| 10 | reorder_centers | 회원 즉시 | 본인 active 전체의 순열 |
| 11 | preview_disconnect | 등록 조회 | 본인 취소·복구·유지 예상만 |
| 12 | disconnect_center | 등록 접수 | 자기 M만 |
| 13~14 | list_classes, get_class_options | 등록 조회 | 노출 L, 인원·내 순위 숫자만, 내 권별 사유. 지난 상세만 회수권 이름 예외. 14는 asOf·본인 미회수 실사용 P와 유효 대기의 waitingPass만 추가 |
| 15~16 | get_calendar, list_my_bookings | 등록 조회 | 본인 확정·유효 대기와 출석, 취소 제외 |
| 17~18 | list_passes, get_pass_history | 등록 조회 | 회수권 제외, 타인·관리자 설명 차단. 이력 전용 소유자만 아래 관련 수업 연결 허용. 17은 카드와 별도로 본인 미회수 P의 예정·진행 manageableHolds만 제공 |
| 19~21 | create_hold, cancel_hold, end_hold | 등록 접수 | 본인 미회수 P·해당 H의 상태 |
| 22~23 | book_class, cancel_booking | 등록 접수 | 자기 권 신규·자기 확정만 취소 |
| 24~25 | join_waitlist, cancel_wait | 등록 접수 | 만석·대기 가능, 자기 유효 대기만 취소 |
| 26~27 | list_announcements, get_announcement | 등록 또는 관리자 열 조회 | C 일치, 상세 G 일치 |
| 28 | list_notifications | 회원 조회 | 5절 표시 범위 |
| 29~30 | mark_read, mark_all_read | 회원 즉시 | 같은 표시 범위, 기존 읽음 유지 |
| 31 | set_push_preferences | 회원 즉시 | 전체와 허용 종류별 설정만 |
| 32~33 | register_device, remove_device | 회원 즉시 | 서버가 결정한 N·S, 종료 예외는 5절 |
| 34 | request_withdrawal | 회원 접수 | 최근 비밀번호 재인증, 실행은 탈퇴 Edge만 |
| 35 | list_link_candidates | 관리자 조회 | 해당 C의 pending J, 선택용 정보만. 후보 경로 mode와 X3와 같은 불투명 profileVersion 포함 |
| 36~38 | approve_join, reject_join, admin_disconnect | 관리자 접수 | 해당 신청과 동의, 해제는 active M |
| 39~42 | update_center_settings, create_class_type, create_class, update_class | 관리자 접수 | 소속 C·K·L, 정원 변경 분리. 39·41·42는 O2와 같이 알림 최소 1분 전 강제 |
| 43~44 | change_capacity, cancel_class | 관리자 접수 | 유효 인원·폐강 가능 시각 재검사 |
| 45~49 | issue_pass, revoke_pass, change_pass_end, adjust_uses, admin_cancel_hold | 관리자 접수 | C·M·P·H 확인, 발급 A가 달라도 같은 C의 권만 |
| 50~53 | admin_book, admin_cancel_booking, admin_cancel_wait, set_attendance | 관리자 접수 | 대리 대상과 L·B·P 검증, 출석은 시작한 확정만 |
| 54 | publish_announcement | 관리자 접수 | 해당 C의 게시와 active 수신자만 |

[PASS-09](../foundation/02-requirements.md)의 사용·복구 이력은 get_pass_history와 list_passes의 이력 반환 부분에만 2절의 전용 정책을 적용한다. 요청 P(목록은 해당 C의 허용 P별)에서 19를 entry_no 역순으로 읽고 debit·refund만 17의 연결·상태 열을 거쳐 13의 제목·시작·종료 시각을 붙인다. 17의 취소 사유·출석·순번은 읽지 않는다. 미노출 L이면 원장 일시·증감만 유지한다. adjust는 예약 연결 없이 ‘센터 조정’으로 표시한다. 일정·내 예약에는 취소 B를 넣지 않는다.

### 05 추가 호출

| 호출 | 주체·경로 | 허용 범위 |
|---|---|---|
| app_versions | 공개 테이블 SELECT | 28의 플랫폼별 네 열. 함수 EXECUTE 없음 |
| get_profile | 회원 조회 | 프로필·번호·로그인 수단과 전체·종류별 설정 |
| list_join_requests, get_approved_link | 관리자 조회 | pending의 J·동의 여부·현재 프로필과 번호, approved J는 이력 대조 후 M만. pending만 profileVersion 포함 |
| get_center_member | 관리자 조회 | 소속 M 상태·현재 또는 종료 프로필과 권·이용 내역. 서버 D(today) 포함 |
| get_class_roster | 관리자 조회 | A(C)와 13의 C 일치. 해당 L·K·시각과 17의 확정·유효 대기별 B·M·선택 P·상태·순번·출석만. 이름·전화번호·프로필·사본 제외 |
| process_command | 회원 또는 관리자 후속 | 본인 Q·원 세션·현재 권한, 시스템·탈퇴 제외 |
| get_command_result | 회원 또는 관리자 후속 | 현재 권한과 주체·동작·R·원 C·인자 해시 대조. 탈퇴 제외 |

### 내부 실행 목록

아래 함수에는 앱·웹·일반 서버 로그인의 EXECUTE가 없다. 트리거 설치와 정책 평가를 제외하고 호출자 열의 상위 함수 소유자에게만 부여한다. 내부 X는 검증한 주체 종류·N·A·U·S·C·R·t다. core.book_class 등 동명 업무 함수도 해당 즉시 처리 또는 실행 분기만 호출하며 사용자가 인증 주체·시스템 플래그를 선택하지 못한다. core.check_booking의 판정 mode와 제외 B는 내부에서만 정한다. approve_join의 mode는 관리자가 4절의 허용 선택지에서 제출하고 서버가 다시 대조한다.

| 함수 | 호출자·실행 권한 | 경계 |
|---|---|---|
| private.check_actor | 정책 판정 함수·보호 진입점·실행·수신 판정, 검사 전용 | 1절 판정. 외부에는 검사 자료 미반환 |
| private.class_counts | 등록 수업 조회·화면 판정, 인원 집계 전용 | 2절 집계 정책과 요청 L을 함께 검사. 13의 C·L·노출·마감과 17의 C·L·M·상태·wait_no 등 계산 열만 읽어 확정 수·유효 대기 수·내 순위만 반환. 타인 B·M·P와 원순번 미반환 |
| private.past_pass_name | get_class_options의 지난 상세 분기, 이름 전용 | 13·17의 등록·노출·시각·본인 확정 검사 후 B에서 P를 결정. 14 SELECT USING도 같은 관계를 검사하며 조인·회수 판정 열과 name만 읽음 |
| private.max_active_order | approve_join 실행 분기, 순서 전용 | 01 잠금 후 신청에서 확정한 N만 인자로 받음. 08의 member_id·status·sort_order만 SELECT, USING은 active, 고정 쿼리는 member_id=N의 전 센터 최대값 하나만 반환 |
| private.accept | 접수 진입점·허용된 시스템 접수, 상속 | 고정 동작·허용 인자만 저장 |
| private.execute_command | 본인 후속·작업 복구·탈퇴 전용 진입점, 실행 전용 | Q 원주체 재검증, 탈퇴는 별도 진입으로만 분기 가능 |
| private.withdrawal_centers | 탈퇴 실행 분기만, 선별 전용 | U·01 잠금 뒤 검증된 N으로 06의 member_id·center_id만 SELECT. 상태·카드 표시 여부와 무관하게 본인 C의 중복을 제거해 내부에만 전달. 변경 권한 없음 |
| private.resolve_result | 즉시·실행·결과 조회, 상속 | 주체별 키와 해시 조회, 이전 결과는 현재 보이는 참조만 |
| private.sync_confirmed_phone | auth.users 트리거 `gym_sync_confirmed_phone`(AFTER UPDATE OF phone, phone_confirmed_at FOR EACH ROW, `WHEN` 번호 또는 확정 여부가 바뀜), 번호 동기화 전용 SECURITY DEFINER, 소유 `gym_phone_sync` | OLD.phone·NEW.phone·NEW 확정 여부·NEW.id만 다음 함수에 전달하고 NEW 반환. 소유자는 NOLOGIN·NOBYPASSRLS이고 auth 권한이 없으며 auth를 재조회하지 않는다. X·일반 RPC 없음 |
| private.sync_member_phone | 위 트리거 함수 소유자만 EXECUTE, SECURITY INVOKER, 소유 `gym_deploy`, 함수 설정 `lock_timeout = '2s'` | 같은 실행 권한으로 확정 상태일 때만 U 계정 잠금(lock_timeout 2초, 아래 Auth 번호 동기화)을 잡은 뒤 확정 번호 변경만 동기화하고 변경 수 반환. 임시·미확정 번호는 0건. X 없음 |
| private.lock_namespace, private.account_lock_key, private.lock_account | `gym_phone_sync`(sync_member_phone 경유)·`gym_signup`(complete_signup의 계정 잠금, 작업 3)만 EXECUTE, SECURITY INVOKER, 소유 `gym_deploy` | [05 계정 잠금 규약](05-database-functions.md#order)의 이름 공간·키 계산과 `pg_advisory_xact_lock`만. `lock_account(NULL)`은 잠그지 않고 넘어가지 않도록 22004 오류. X 없음 |
| 세션 미러 트리거 함수 private.mirror_session_insert·mirror_session_delete·mirror_user_delete | auth.sessions 트리거 `gym_session_mirror_insert`(AFTER INSERT)·`gym_session_mirror_delete`(AFTER DELETE)와 auth.users 트리거 `gym_user_mirror_delete`(AFTER DELETE) FOR EACH ROW, 세션 미러 쓰기와 30 계정 삭제 정리 전용 SECURITY DEFINER, 소유 `gym_session_mirror` | OLD/NEW의 세션 id·user_id만으로 세션 미러 행을 넣고 지운다. auth.users AFTER DELETE에서는 OLD.id로 관리 표시 미러(30)의 해당 U 행도 지운다. auth 재조회·advisory 잠금 없음. X·일반 RPC 없음 |
| 관리 표시 미러 트리거 함수 private.mirror_admin_flag | auth.users 트리거 `gym_admin_flag_insert`(AFTER INSERT, `WHEN` 표시가 JSON true)와 `gym_admin_flag_update`(AFTER UPDATE OF raw_app_meta_data, `WHEN` 관리 표시 키 값이 바뀜)가 같은 함수를 쓴다. 관리 표시 전용 SECURITY DEFINER, 소유 `gym_admin_flag_mirror` | NEW.id와 관리 표시(`raw_app_meta_data`의 `gym_admin`이 JSON `true`)만으로 관리 표시 미러 행을 넣고 지운다. 계정 삭제 시 행은 세션 미러의 auth.users AFTER DELETE 트리거가 함께 지운다. X·일반 RPC 없음 |
| auth 읽기 래퍼 private.auth_phone_confirmed·auth_has_other_login·auth_has_mfa_factor·auth_session_amr_within·auth_confirmed_phone | 2절 배포 기준 4의 지정 경로 소유자만 EXECUTE(`gym_signup` 다섯 개, `gym_incomplete_cleanup`은 auth_has_mfa_factor만), `postgres` 소유 SECURITY DEFINER | 읽기 전용·정적 SQL·`search_path=''`. 판정 래퍼 네 개는 불리언만, 확정 번호 원값은 complete_signup 소유자 전용 `auth_confirmed_phone` 하나만 반환. `auth_session_amr_within`은 `auth.mfa_amr_claims.updated_at` 기준 보조 수단이며 가입 완료의 최근 인증은 결정 4대로 토큰 amr로 판정한다. X 없음 |
| private.reconcile_auth_mirrors(apply) | `postgres` 전용, SECURITY INVOKER | 29·30과 auth 원천의 차이 수를 반환하고 apply=true면 맞춘다. 요청 경로가 아닌 운영 작업. pg_cron 일정은 예약 작업 구현 때 등록 |
| core.check_terms | 가입·신청, 상속 | 동의 종류·적용 버전 확인 |
| core.erase_join | cancel_join·delete_rejected_join·탈퇴 pending 정리, 상속 | 실행 역할이 06의 C·J·N·예상 상태와 거절 표시 조건을 재검사하고 07의 같은 세 키만 삭제 전후에 읽는다. 내부 삭제 수만 반환 |
| core.disconnect | 해제·탈퇴, 상속 | 대상 N과 M 일치, 본인 알림 억제 |
| core.check_booking | 화면 판정·예약·승격, 상속 | 읽기만, 호출부가 mode와 제외 B 확정 |
| core.close_bookings, core.promote_waitlist | 취소·일괄 정리·정원 변경 등 05 허용 분기, 상속 | 원인 거래 안에서만 자동 처리 |
| core.record_booking_event, core.apply_ledger, core.refresh_exhaustion | 해당 예약·권 변경과 소진 작업, 상속 | 전후 값·델타·순번 검사, 임의 보정 금지 |
| core.notify | 업무·예약 작업의 생성 분기, 생성 전용 | 5절 원인·수신자·설정·기기·중복 검사, 21·24 추가와 수업 알림 표식만. 토큰 접근 금지 |
| private.skip_disconnected_push | 회원·관리자 core.disconnect의 해제 분기, 중단 전용 | 5절의 21 대조와 24 전후 행 SELECT와 조건부 중단만. 점유·준비·결과·삭제 불가 |

선별·검산 정책은 함수 인자를 직접 볼 수 없으므로 [함수 SET과 SET LOCAL](https://www.postgresql.org/docs/current/sql-createfunction.html)을 쓰는 방안을 둔다. private.withdrawal_centers와 core.erase_join은 각자 전용 설정을 진입 시 빈 값으로 덮고, 검증 뒤 각각 N 또는 (원동작,C,J,N)을 함수 안에서만 SET LOCAL로 고정한다. 외부 설정을 신뢰하지 않으며 빈 값·누락·형식 오류는 차단한다. 각 조회 직전에 설정과 함수 지역 변수의 일치를 확인하고 다르면 거래를 중단한다. SELECT USING과 고정 조회 조건에 같은 키를 적용한다. 06 DELETE USING도 고정한 C·J·N과 원동작을 검사해 탈퇴·취소는 pending, delete_rejected_join만 표시 중 rejected를 허용한다. 07 검산 중에는 다른 SELECT 정책이 OR로 범위를 열지 않도록 관리자 동의 확인 역할을 분리한다. 호출 중 외부 SQL 실행을 막고 종료 시 설정을 복원한다.

### Auth 번호 동기화

- [트리거 설치자](https://www.postgresql.org/docs/current/sql-createtrigger.html)에게는 설치 시 auth 표 TRIGGER와 외부 트리거 함수의 스키마 USAGE·EXECUTE가 필요하다. 최소 권한 역할에는 auth 표 TRIGGER를 줄 수 없으므로 설치자는 `postgres`다([실행 기록](evidence/2026-12-17-privileges-auth.md) C05). 실행 소유자가 설치자에게 해당 트리거 함수의 EXECUTE만 부여하고(같은 기록 O02) 배포 시점에만 설치한다. 설치 자격으로 helper 호출을 허용하지 않는다. [실행 시에는 외부 함수 소유자 권한](https://www.postgresql.org/docs/current/trigger-definition.html)을 쓰므로 설치자와 실행 소유자를 분리한다. Auth 갱신 역할에 앱 쓰기 권한을 추가하지 않는다. 세션 미러 트리거 세 개와 관리 표시 미러 트리거 두 개도 같은 원칙이다.
- 실행 소유자(`gym_phone_sync`)에게 private·app USAGE, private.sync_member_phone의 정확한 서명 EXECUTE, 잠금 함수 private.lock_account·lock_namespace·account_lock_key의 EXECUTE, 01의 auth_user_id·phone SELECT와 phone UPDATE만 준다. 잠금 함수 EXECUTE는 sync_member_phone과 그 안에서 부르는 잠금 함수가 모두 SECURITY INVOKER라 호출자 권한으로 실행되기 때문에 필요하다. 같은 이유로 complete_signup 소유자(`gym_signup`, 작업 3)도 계정 잠금용으로 이 세 함수의 EXECUTE를 받는다. auth 스키마 USAGE와 auth 표 SELECT는 주지 않는다(부여 불가, 8-7-b). 세션 미러·관리 표시 미러 트리거의 실행 소유자도 auth 권한 없이 OLD/NEW만 쓰고 각 미러 표의 최소 권한·정책만 받는다. 곧 INSERT·DELETE, 삭제 조건 열(29는 session_id·user_id, 30은 user_id)의 SELECT, 이 역할 대상 RLS 정책(INSERT WITH CHECK, DELETE USING, SELECT USING)이다. [DELETE는 WHERE가 읽는 열의 SELECT 권한](https://www.postgresql.org/docs/current/sql-delete.html)을 요구하고 그때 [SELECT 정책이 DELETE 정책과 함께 적용](https://www.postgresql.org/docs/current/sql-createpolicy.html)되며, FORCE RLS에서 정책이 없으면 행이 보이지 않아 0행 삭제로 끝나기 때문이다. 이 SELECT는 삭제 대상 판정에만 쓰며 미러의 조회 경로는 위 적용표의 지정 소유자로 유지한다. UPDATE는 받지 않는다. 세션 미러 트리거 실행 소유자는 auth.users AFTER DELETE의 계정 삭제 정리를 위해 관리 표시 미러(30)의 DELETE, user_id의 SELECT, 이 역할 대상 DELETE USING·SELECT USING 정책도 받는다. 30의 INSERT는 받지 않는다. 정책은 8-9에서 다음 이름으로 확정했다. 29는 `session_mirror_writer_insert`(WITH CHECK true)·`session_mirror_writer_delete`·`session_mirror_writer_select`(USING true), 30은 `admin_flag_writer_insert/delete/select`(대상 `gym_admin_flag_mirror`)와 `admin_flag_session_cleanup_delete/select`(대상 `gym_session_mirror`), 01은 `members_phone_sync_select/update`다. 행별 대상은 트리거 함수가 OLD/NEW 키로 고정하므로 미러 정책의 조건은 true다. 실측에서 정해진 권한·정책이 모두 있으면 1행이 지워졌고, 조건 열 SELECT 권한을 빼면 42501이었다. **SELECT 정책이나 DELETE 정책 중 하나라도 빠지면 오류 없이 0행**이었다. 그러면 끊긴 세션이 유효로 남는 허용 쪽 오류가 되므로 회귀 시험에 M03·M04·M08·M09·M12를 둔다([8-9 기록](evidence/2026-12-17-first-migration.md) 3.5, 4절 M01~M14). 01.updated_at은 2절의 BEFORE 트리거가 기록한다. 01의 이 역할 전용 SELECT·UPDATE USING은 계정 연결 행(`auth_user_id IS NOT NULL`), WITH CHECK는 계정 연결과 정규화 번호 형식(`^8210[0-9]{8}$`)을 요구한다. 형식이 아닌 확정 번호는 이 WITH CHECK에서 42501로 Auth 거래까지 실패한다(같은 기록 3.8). 열 권한으로 U 교체를 막고 함수가 NEW.id=U로 조회·갱신 대상을 고정한다.
- Auth 거래가 그 auth.users 행을 잡고 있으므로 NEW가 최신 값이다. 확정 번호·확정 상태가 바뀐 경우에만 같은 U 계정 잠금을 lock_timeout 2초로 얻는다(2026-12-17 [결정 5](auth-constraint-design.md#decision)). 시간을 넘기면 Auth가 번호 변경을 HTTP 500 `unexpected_failure`로 실패시키고 롤백하며(번호·01 불변), 앱은 재시도 안내로 처리한다. 대기하는 동안 Auth 거래가 그 auth.users 행을 쥐고 있어 같은 사용자의 다른 Auth 요청도 함께 늦어지므로 2초는 그 지연의 상한이기도 하다([8-8 기록](evidence/2026-12-17-cloud-compare.md) 4.2). 잠금 뒤 VOLATILE 함수의 READ COMMITTED 새 문장에서 01만 다시 읽고 NEW 값으로 갱신한다. auth 표는 재조회하지 않는다([순서 규칙](auth-constraint-design.md#lock-order)). 임시 번호·미완료·관리자 전용은 0건, 형식 오류·고유 충돌은 Auth 거래까지 롤백한다. [Supabase의 Auth 트리거 주의사항](https://supabase.com/docs/guides/auth/managing-user-data)에 따라 설치·실행 권한과 실패 영향을 배포 전에 확인한다.

### 운영과 서버 진입점

각 행은 별도 역할이 private의 명시된 전용 definer만 실행한다. 역할 간 EXECUTE 공유를 금지한다. 서버에서 후보를 찾아야 할 때도 같은 작업 전용 선별 함수로 도래한 식별자만 넘긴다. pg_cron 실행 계정과 Edge 연결 역할은 런타임 소유자와 분리하고 임의 SQL 예약·작업 편집 권한은 배포 경로에만 둔다.

| 실행 주체 | 함수 또는 전용 동작 | 제한 |
|---|---|---|
| 약관·센터·배포 운영 담당별 | publish_terms / provision_center, edit_center / release_version | 각 담당 묶음만, 센터 생성은 설정과 동시, 버전은 플랫폼별 확인. 약관 공개 사이트 W의 배포 권한도 약관 운영 담당(O1)만 가진다. W 게시 파일은 삭제하지 않고 새 항목은 `confirmed: false`로만 추가하며 확정 항목은 수정하지 않는다. 미확정 항목은 철회(DB 행이 없을 때)와 확정(DB 행과 일치할 때)만 허용한다. 배포 직전에 직전 배포본과 manifest·HTML의 sha256을 대조해 위반이면 배포를 막는다([호스팅 결정](terms-site-hosting.md) 4.2) |
| 약관 대조 작업(CI) | 02의 대조 열만 반환하는 terms 읽기 전용 함수(이름 미정) | W·DB 대조와 게시 마감 점검에만 쓴다. 02의 id·kind·version·document_url·effective_at 읽기 외 권한이 없다. secret key·쓰기·다른 표 접근 없음 |
| 권한 운영 담당 | grant_admin, revoke_admin | 관리 표시·대상 U·해당 C와 부여 기간 확인. 센터 관리자에게 위임 금지 |
| 예약 실행기 | drain_commands | 선두 Q만 재개. 탈퇴는 서버 인증으로 Edge에 전달 |
| 센터 예약 작업 | expire_waits, remind_classes, remind_passes, refresh_exhausted_passes | C별 시스템 접수. 마감·알림·소진만, 회원·관리자 대리 인자 없음 |
| 정리 작업 | prune_notifications, prune_devices | 큐 밖에서 30일 경과 또는 S 소멸만 재확인 후 삭제 |
| 탈퇴 Edge | execute_withdrawal | 본인 JWT 또는 인증된 복구 요청, 26의 원래 재인증·주체 확인 |
| 미완료 선정 작업 | select_incomplete | 운영 경계와 관리 계정 제외 확인 |
| Auth 삭제 Edge | claim_account_deletion, finish_account_deletion | 27의 U·시도 일치, 관리 API 삭제는 거래 밖 |
| 발송 Edge | claim_push, prepare_push, finish_push | 점유·준비·결과별 소유자 분리. 준비만 대상 01.id·push_enabled와 23.token 읽기, 21 본문 금지 |
| 수신 Edge | private.read_push, private.resume_push | 검증한 U·S와 앱의 필수 V를 현 등록과 대조하고 read_push는 참조의 V도 대조한 후 각각 대상 01.id·push_enabled, 23 비토큰 열과 21 표시 정보 등 5절의 최소 열만 조회, X 직접 입력 없음 |
| 종료 Edge | 확인증 발급·삭제 결과 확인·local 종료·S 부재 확인 | 5절만. 업무 재개·기기 추가·타 세션 조회 금지 |
| Spring 전용 역할 | 전환된 동작별 private 서버 진입점 | 예를 들어 private.book_from_server만 허용. 6절 적용 |

<a id="change"></a>

## 4. 권한 변경과 거래 경계

### 재검사와 실패

1. 조회는 주 DB의 같은 문장 스냅샷에서 권한과 결과를 계산한다. 회수 커밋 뒤 시작한 요청에는 새 권한이 적용된다. 이미 반환한 정보나 먼저 시작한 조회를 소급 취소할 수 없으므로 계정·센터·세션이 바뀌면 진행 중 응답을 버리고 해당 캐시를 지운다.
2. 변경 진입 첫 동작에서 DB 시각 t를 잡는다. 얇은 래퍼에서 인가 조회를 선행하지 않는다. 직접 호출 가능한 private 경로도 자체적으로 시각을 잡는다. 접수는 주체·대상·형태를 검사한 뒤 Q와 원래 U·S·N 또는 A·C·R·최소 인자를 저장한다. 호출자가 시각을 주입할 수 없다. 시스템은 고정 작업명과 서버 R만 사용한다. t는 마감 기준이며 권한을 예약하지 않는다.
3. [05 실행 순서](05-database-functions.md#order)대로 Q 선두 확인·잠금 → 원주체 대조 → 요청 키 → U(계정 advisory) → 관련 01 → 05 순으로 잠근다. Auth 행은 잠그지 않는다. Auth FK 행(01·04)을 새로 쓰는 경로는 그 행을 먼저 쓴 뒤 U를 잡고 재검사하며, U를 잡은 뒤에는 Auth FK 행을 새로 쓰지 않는다([순서 규칙](auth-constraint-design.md#lock-order)). 같은 종류는 UUID 순이다. 가입은 N이 없어 01 삽입과 U부터, 즉시 변경은 큐 없이 해당 잠금만 쓴다. 05 이후 새 회원 쓰기 잠금을 잡지 않는다. READ COMMITTED 새 문장으로 세션·25 종료·27·유효 A·연결·부모와 가변 상태를 재검사한다. 시각이 오래된 스냅샷을 재사용하지 않는다. 외부 Auth 종료와 DB 커밋은 단일 거래가 아니므로 진행 중 변경의 마지막 검사와 외부 종료 사이 경합도 시험한다.
4. 회수는 U·05를 같은 순서로 잡고 해당 A에 revoked_at을 기록한다. 회수가 먼저면 기존 JWT와 미처리 Q 모두 그 C의 관리자 권한을 잃는다. 재부여는 새 A라 옛 Q·결과를 가져오지 못한다. 다른 C의 유효 권한과 독립 회원 자격은 유지한다. 행위자 이력은 지우지 않는다.
5. 권한이 없으면 상태·FK·충돌 상세를 먼저 노출하지 않는다. 세션 무효는 SESSION_INVALID, 가입 전은 SIGNUP_INCOMPLETE, 범위 밖 단건은 ACCESS_DENIED, 목록은 범위 밖 행 제외다. 타인·없는 Q·금지 Q는 같은 거절이다. 인증 무효가 확정된 Q는 선두에서 효과와 25 생성 없이 폐기한다. 확인 장애는 확정 무효로 보지 않는다.
6. 유효 주체의 같은 키·다른 입력은 REQUEST_CONFLICT, 같은 입력은 기존 코드와 현재 허용 참조만 반환한다. 최종 업무 거절은 사전 정리까지 되돌린다. 25 기록 대상인 회원·관리자 변경만 거절 코드를 남기고 접수 건이면 Q를 제거한다. 시스템은 상태·사건 키·원장으로, 탈퇴는 27과 계정 소멸로 중복을 막으며 성공·거절 모두 25를 새로 만들지 않는다. N 생성 전 가입 거절과 무권한 폐기에도 25를 만들지 않는다. 일시 오류·교착·결과 충돌은 거래 전체 롤백 후 같은 키로 확인한다. 실행 실패 시 Q·t 유지, 접수 자체 롤백만 새 t다. 순서 관찰 불완전·장애 전환·시계 역행은 영향 범위를 중단하고 입증 전 재개하지 않는다. 작업자에게 광범위한 모니터링 권한을 주어 해결하지 않는다.

### 센터와 자료의 수명

- 신청자는 C와 현재 제공 동의를 함께 등록한다. 거절 즉시 관리자 신청 프로필 접근을 닫는다. 회원은 본인의 pending만 취소하고 delete_rejected_join으로 본인의 표시 중 rejected만 삭제한다. 탈퇴는 본인 pending만 삭제한다. 복원용 증빙을 복제하지 않는다. 재신청 성공 시 이전 거절 카드 표시를 끝내고 새 신청이 사라져도 되살리지 않는다.
- 세 경로 모두 잠금 뒤 core.erase_join에서 06 한 건을 검증하고 C·J·N을 고정한다. [07의 PK와 FK](04-table-specification.md#s7)는 동의 누락을 막지 못한다. (center_id,request_id,subject_id)=(C,J,N)인 07 한 건 확인 → 같은 조건과 상태·표시 요건으로 06 한 건 삭제 → [FK 연쇄 삭제](https://www.postgresql.org/docs/current/ddl-constraints.html) 후 새 문장으로 같은 07 범위가 0건인지 확인 → 25의 신청 참조를 비운다. 사후에도 고정한 키를 대조하고 06을 다시 참조하지 않는다. 범위 유실·건수 불일치는 전체 거래를 되돌린다. 07 직접 삭제와 검산 자료 외부 반환은 금지한다.
- 승인 직전에 C·J·N·동의·현재 프로필·후보와 최신 사본 id로 불투명 review를 재계산한다. 같은 C·N의 disconnected면 번호와 무관하게 그 M에 reconnect한다. 없으면 withdrawn M별 최대 snapshot_no 한 건에서만 번호를 대조한다. 후보별 M·사본 id·공백 제거 이름과 생일의 일치 여부만 표시한다. 후보가 있으면 명시 확인 후 new 또는 한 건 restore, 없으면 new다. 변경된 후보는 STATE_CHANGED다. 해당 N의 01과 대상 05를 순서대로 잠근 뒤 재검사를 마치고 08을 쓰기 직전 private.max_active_order를 호출한다. new·reconnect·restore 모두 전체 active 최대+1(없으면 1)을 쓴다. 관리자에게 최대값·타 센터 행·순서를 반환하지 않으며 소속 C 밖의 변경 권한도 없다. 승인·연결·이력·알림은 함께 커밋한다. 전화번호만으로 자동 연결하지 않는다.
- active면 관리자는 01 현재값을 보고 종료 뒤에는 09 최신 사본만 본다. 회원에게 후보 존재와 사본을 숨긴다. 해제 시 N을 유지하고 active 접근은 즉시 닫는다. 관리자에게 기존 권 변경·회수, 남은 예약 취소·출석은 허용한다. 신규 발급·대리 예약은 등록이 필요하다. 해제·탈퇴는 마감 전 취소·복구, 마감 뒤 확정 유지와 대기 종료를 적용한다. 본인의 건별 알림은 사전 정리부터 억제하며 관리자 해제만 요약을 보낸다.
- 인계 후 권·출석 등은 M을 따라가고 03·07의 당시 subject_id, 이전 09·10은 바꾸지 않는다. 이전 계정의 21~25는 인계하지 않는다. 권 회수 뒤 회원에게는 현재 등록 C·M에서 지난 노출 회차의 본인 confirmed B가 사용한 같은 C·M의 P 이름만 상세에서 허용한다. 본인 수업 시간 충돌에는 자기 일정 제목만 준다. 대리 예약은 오픈·마감·정원만 예외다. 같은 C·M·노출·미폐강·충돌·권 종류·기간·홀딩·잔여를 재검사한다. 과거 대리는 당시 기간을 적용하고 종료 후 취소는 사유가 필수다.
- 탈퇴 접수에는 비밀번호 재로그인과 해당 S의 최근 amr 근거(password 시각부터 5분 이내, [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기))가 필요하다. Edge가 본인 Q 또는 서버 인증 복구를 확인하고 저장된 U·S·N과 t 당시 재인증을 재검사한다. 전체 선두에서 U와 본인 01을 잠근 뒤 private.withdrawal_centers가 찾은 06의 모든 C와 관련 08·04의 C를 합쳐 중복 없이 UUID 오름차순으로 05를 잠근다. active에만 사본을 추가하고 끊긴 M까지 withdrawn으로 바꾸며 N·순서를 비운다. pending마다 위 삭제 검산을 거치고 approved와 모든 rejected는 01 삭제로 회원 FK만 해제한다. 관련 A 회수·계정 FK 해제, N·관련 A의 25 삭제, 01과 종속 21~24 삭제, 27 추가가 한 거래다. 이 커밋부터 모든 폰을 막는다. 결과 조회 대신 계정·세션으로 확인한다.
- 미완료 선정은 인증번호 유효 시간과 가입 허용 시간의 합보다 긴 유예를 적용한다. 마지막 발송·로그인 중 확인되는 늦은 시각이 기준이며 둘 다 없으면 보류한다. U 잠금 후 번호 전용 계정·가입 부재·관리 표시와 매핑 부재·활동을 재검사한다. 삭제 직전도 확인하고 첫 외부 시도 전 새 활동이면 미완료 예약을 취소한다. 27의 기존 탈퇴를 덮지 않는다. 외부 시도 불명은 차단을 유지한다. 같은 U·시도만 완료 처리하고 새 번호 소유자에게 삭제를 재시도하지 않는다.

<a id="session"></a>

## 5. 종료와 발송

### 세션 교체와 로그아웃

[Auth local 종료](https://supabase.com/docs/guides/auth/signout)는 대상 로그인만 종료한다. 서명 유효기간이 남은 토큰의 업무 접근은 DB에서 별도로 차단한다.

1. 온라인에서 대상 U·S·V·R과 인증 자료를 보안 저장소에 분리하고 Edge에서 해당 U·S의 소멸 여부 확인에만 쓸 서명 확인증을 먼저 받는다. 가입 전·관리자 전용 임시 로그인은 회원 기기 처리 없이 Auth 종료로 간다.
2. 회원은 01 잠금 후 해당 N·S의 기기 전부와 종속 발송을 삭제한다. 미등록만 V=NULL을 허용하고 인계된 V는 건드리지 않는다. 같은 거래의 25에 remove_device 성공과 해당 S를 기록한다. 이 커밋부터 그 S의 옛 JWT와 갱신 JWT는 조회·변경·재등록·푸시 모두 거절한다. S가 남아 있는 동안 표식을 보존한다. 실패하면 롤백하고 Auth 종료를 미룬다.
3. 종료 전용 Edge만 차단 중에도 검증한 동일 U·S·R·V 해시의 성공 확인과 종료·부재 확인을 수행한다. 다른 S에 같은 R을 적용하면 충돌이다. 응답 유실 시 미반영이고 유효하면 같은 요청을 복구한다. 해당 JWT로만 local 종료하고 주 DB의 S 부재 확인 후에만 로컬 자료를 지운다. S가 남으면 같은 S로 재시도한다. 만료 시 같은 S로만 갱신한다. 확인증만으로는 종료·업무를 실행할 수 없다. 확인 불가·소유 불일치·인증 복구 실패는 미완료다.
4. 번호 변경의 비밀번호 재로그인과 phone_change, 탈퇴 재로그인 각각에서 같은 U의 실제 S 교체를 확인한다. S1 → S2 → S3라면 S1과 S2에 별도 R을 쓴다. 교체만으로 옛 S가 폐기되지 않는다. 직전 S 종료 확인 전 다음 인증·탈퇴 접수·등록·최종 로그아웃을 막는다. 동일 S면 종료하지 않는다. 실패 확정 시 직전 유효 S만 유지한다. 응답 유실은 전환 결과부터 복구하고 이전에 종료한 S를 되살리지 않는다. 다른 폰은 유지한다. 비밀번호 변경·찾기 후 Auth에서 사라진 다른 세션은 즉시 거절한다.

### 알림과 푸시

- 21은 생성 후 30일 미만 본인 건 중 선택한 active C 일반 건과 모든 C의 registration·disconnected만 허용한다. list_notifications에서 C 생략 시 전역 예외만 반환한다. 모두 읽음도 동일하다. list_my_centers는 C 없이도 센터별 일반·전역 예외의 미읽음 여부만 집계한다. 재승인 후 유효한 기존 내역만 다시 보인다. 관리자에게 회원 알림·설정·토큰을 공개하지 않는다.
- 회원·관리자 해제 거래 안에서 중단 전용 역할이 21의 N·F·C·kind와 24의 N·F·status·lease_until을 대조한다. 해제 함수가 검증한 N·C를 고정해 21의 해당 일반 건만 읽고 registration·disconnected는 제외한다. 같은 N·F로 이 21과 연결된 24에 한해 중단 전용 SELECT USING은 pending·sending 또는 (skipped AND lease_until IS NULL)을 허용한다. UPDATE USING과 WHERE는 pending·sending만, WITH CHECK는 같은 관계의 skipped AND lease_until IS NULL만 허용한다. RETURNING 없이 status·lease_until만 쓰고 updated_at은 자동 기록한다. 해제 직후 active가 없어도 이 정리를 수행한다. 재연결로 24를 재생성하거나 재점유하지 않으며 늦은 발송 결과도 skipped를 덮지 못한다.
- 생성 전용 역할은 C 잠금 아래 사건별로 06 결정·08 연결과 수신자, 13 회차·17 예약, 14 권·16 홀딩·19 원장, 20 해당 G의 제목·요약에 필요한 본문 등 [05의 원인](05-database-functions.md#notify)에 필요한 식별·상태·본문 구성 열만 읽는다. 일반 건은 active와 현재 N, 해당 시 M까지 확인하고 승인·거절과 관리자 해제만 연결 예외다. 21에서 N·event_key 중복이면 기존 F만 반환한다. 기기 선정은 01.id·push_enabled, 22의 N·kind·enabled, 23의 N·S·V만 읽고 검사 전용 함수로 해당 N의 S 유효성을 확인한다. 23.token 조회·점유·발송·정리 권한은 없다.
- 21 생성과 24 추가는 업무 거래 안에서 처리한다. 전체와 종류별 설정(누락 true)이 모두 켜진 유효 S의 기기만 대상이다. OFF도 21은 남긴다. 수업 알림은 미폐강·확정·confirmed_at과 현재 approved_at 모두 remind_at 이하·시작 전을 확인한다. 시작 시각을 21.push_before에 복사한다. 삽입 직전 실제 시각과 DB 기본값으로 저장된 21.created_at 모두 push_before 미만이어야 한다. 저장 시각이 경계 이상이면 해당 B의 신규 21·표식·24만 원자적으로 롤백하고 0건 처리한다. 별도 삭제 권한은 주지 않는다. 생성 전용 역할은 해당 confirmed B의 NULL인 17.reminder_created_at만 새 21.created_at으로 한 번 갱신한다. 17.updated_at은 자동 기록하고 21 삭제 뒤에도 표식을 유지한다. 권 만료 알림은 active·미회수·종료 5일 전을 t와 삽입 직전 한국 날짜 양쪽에서 검사한다.
- [01의 기기당 토큰 한 건](../foundation/01-tech-stack.md)을 [05의 등록 절차](05-database-functions.md#notify)로 구체화한다. 토큰과 N·S 쌍은 각각 고유하다. 토큰·N·S 변경이나 reset=true이면 같은 N·S 또는 제출 토큰에 해당하는 이전 V와 24만 모두 삭제하고 한 거래에서 새 V 하나를 발급한다. 표시 이력만 유실돼도 reset=true다. 32와 X8은 검증한 S와 token·platform·reset을 함께 해시하고 유효 S의 25를 보존해 늦은 재시도로 인계를 되돌리지 않는다. 같은 토큰·N·S에서 기록이 유지된 정상 갱신(reset=false)만 V를 유지하고 등록 시각을 구별한다. 원문 토큰은 서버 발송 준비 외에 반환하지 않는다. 토큰 제출만으로 사용자 신원을 인정하지 않는다.
- prepare_push·private.read_push·private.resume_push의 각 소유자는 매 호출마다 24의 대상 N·F·V에 연결된 21의 N·F·C·kind·created_at(30일 미만)·push_before과 23의 N·S·V·registered_at을 대조한다. 검사 함수로 현재 S와 N의 유효성을 확인하고 일반 건은 08의 같은 N·C·active를 확인한다. 각자 이 N의 01.id·push_enabled와 해당 22의 N·kind·enabled만 읽어 전체 ON과 종류별 ON(22 누락만 ON)을 다시 요구한다. 생성 당시 판정을 재사용하지 않는다. 준비 단계에서만 수신 허용 시 23.token을 읽어 반환하고, 수신·복구만 검증된 U·S의 현재 N과 일치할 때 21의 title·body와 이동에 필요한 관련 참조·날짜를 추가로 읽는다. 수신·복구에는 토큰 권한이 없다.
- 점유는 도래 pending 또는 기한 지난 sending만 허용한다. 준비와 결과는 23 → 24 잠금 뒤 현 sending·시도 번호·미만료 기한을 확인한다. 불일치는 무변경이다. 점유마다 approved_attempt를 NULL로 초기화한다. 준비는 NULL인 경우만 허용하며 수신 허용 시 같은 조건으로 현 시도 번호를 원자적으로 기록한 한 건만 승인한다. 결과는 같은 승인 번호까지 필수다. 준비 시 N·F·V·S·등록 시각·세션·수명·연결·설정을 다시 보고 유효 점유 중 수신 불허만 skipped로 바꾼다. 24의 점유·승인·중단·결과 전이마다 updated_at은 자동 기록한다. 무효 토큰 응답은 같은 V·S·등록 시각만 삭제한다.
- 커밋 후 업체에는 자동 표시 없는 불투명 신호만 보낸다. 참조는 발송 id·V·S·등록 시각·만료에 묶는다. read_push는 앱이 제출한 현재 V가 참조·활성 등록·발송의 V와 모두 같고 검증한 U·S와 등록의 귀속, 참조의 S·등록 시각, 본문 관계 및 수신 조건이 모두 맞아야 한다. 불일치는 0건이다. sending도 가능하나 삭제·만료·skipped는 제외한다. resume_push는 같은 S·V에서 등록 갱신 전에 시도 이력이 있는 적격 건만 복구한다. 앱은 계정·세션 전환, 토큰 교체, V·표시 이력 유실 복구와 표시를 직렬화하고 이전 응답·캐시·표시를 폐기한다. 전환·교체·복구 중 E6·E7과 표시를 막고 새 V와 빈 표시 기록을 함께 확정한다. 표시 직전 요청 당시 U·S·V와 토큰이 현재와 같고 미표시일 때만 F별 한 번 동일 본문을 표시한다. 탭 시 목적지 권한도 재검사한다. 업체 수락만으로 실제 표시를 보장하지 않는다. 수업 시작 알림은 준비·업체 호출·수신·복귀 조회와 표시 직전마다 push_before 미만만 허용한다. 기존 내역은 유지하고 이미 보낸 신호 회수는 보장하지 않는다.

<a id="spring"></a>

## 6. 서버 비밀과 Spring Boot 이전

- 비노출 함수는 Data API RPC로 부르지 않는다. Edge·Spring은 서버 전용 연결로 역할을 분리한다. DB 자격·Auth 관리 키·업체 키·신호 암호화와 확인증 서명 키는 서버 비밀 저장소에 용도별로 격리하고 교체·폐기 경로를 시험한다. [Auth 관리 삭제](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser)에 필요한 고권한 키는 삭제 전용 실행 환경에서만 사용한다. 일반 사용자 쿼리와 공유하지 않는다.
- 앱·웹·Git·URL·예약 명령·오류에 비밀을 남기지 않는다. 로그는 동작·결과 코드·비식별 상관값과 처리 건수 위주로 제한한다. 본문·파라미터·JWT·인증번호·번호·이름·생일·성별·사본·동의 원문·토큰·인계 검토 원문·기기 참조는 DB 오류와 외부 추적 도구까지 마스킹한다. 25·26에는 05가 정한 해시·참조·실행 최소 인자만 둔다. 운영 조회도 담당 범위로 제한한다.
- Auth는 유지한다. Spring은 요청마다 JWT를 검증하고 검증한 U·S와 필요한 인증 근거만 서버 진입점에 넘긴다. DB가 check_actor로 재검사한다. JDBC 풀에 주체나 역할 상태를 남기지 않는다. HTTP 본문의 주체를 전달하지 않는다. 공지처럼 기존 invoker에 의존한 조회도 서버 함수에서 같은 조건과 열을 직접 적용한다. 이전한 회원 조회도 2절의 동일한 SELECT USING을 유지한다. 서버 전용 정책 판정 함수는 전용 연결에서만 설정한 거래 한정 U·S를 읽어 재검사한다. 앱 역할에서 이 문맥을 사용할 수 없도록 정책 대상과 진입점을 분리하고 문맥 누락 시 거절한다.
- 공지·수업 조회부터 범위·정렬·한국 날짜 경계·오류를 비교한다. T19·T21·T28·T30 확인 뒤 변경을 옮긴다. 구버전도 같은 키·본문 정규화·Q·업무 함수·결과를 사용한다. 쓰기 실행 경로는 동작별 하나만 활성화하고 전환·복귀 중 기존 Q를 이어받는다. Cron과 Edge도 실행 주체를 하나씩 교체한다. 구버전과 관리자 의존이 끝나면 이전 EXECUTE와 열 권한을 회수한다.

<a id="tests"></a>

## 7. 구현 후 검증 계획

[04 검증표](04-table-specification.md#tests)와 [05의 재현 순서](05-database-functions.md#tests)를 유지한다. 두 센터와 각 관리자·등록 회원·타 회원·미완료 계정·다른 폰을 준비한다. 권한 있는 대조군과 한 조건만 바꾼 거절군을 별도 연결에서 실행한다. 제3 연결로 커밋 전후 대상 행·이력·원장·알림·발송·25~27을 비교한다. 아래 ‘불변’은 업무 데이터 기준이다. 거절 코드 저장과 Q 처리는 4절을 따르며 조회는 모두 변경 0건이다.

| 사례 | 주체와 조건 | 허용 결과와 거절 시 확인 |
|---|---|---|
| T01 | SMS 미완료·회원·관리 전용, 나이 경계 | 만 14세 가입·동의 한 벌, 전날·관리 전용·낡은 약관은 생성 0. 미완료 검색·예약 거절, 찾기 중 미가입은 암호 불변. N 생성 전 거절은 25도 0. |
| T02 | 본인 취소와 같은 C 관리자 승인 경합 | 먼저 확정된 전이 한 번, 취소 선착은 연결 0, 승인 선착은 이력 한 건. 타 C 승인 불변. 타 센터 순서 7이 최대면 승인 순서는 8, 등록이 없으면 1. 타 센터 행·최대값 반환 0. |
| T03 | 본인 번호 확정·개명과 해제·재승인 | 확정 번호만 동기화, 종료 중 관리자는 사본만, 재승인 후 같은 M의 현재값. 타인 수정 불변. 설치자(`postgres`)·실행 소유자 분리, 가입·번호 변경 경합 양 순서와 확정 상태만 바뀐 경우의 최신값 일치, 교착 0건, U 잠금 대기 시간 초과 시 번호 변경 실패, 번호 충돌 시 Auth 롤백 확인. 세션 미러가 로그인·로그아웃·비밀번호 변경·계정 삭제를 반영하는지와 미러 트리거 실패 시 해당 Auth 동작이 실패하는지 확인. 가입 시 두 공통 시각 일치, 동기화 시 phone과 자동 updated_at 외 불변, 잠금만으로 시각 변경 0. |
| T04 | 관리자에게 번호 일치 후보 둘 | 재확인한 한 M만 연결, 회원·타 C는 후보 비공개, 옛 review로 변경 0 |
| T05 | 등록 회원·관리자·종료 S | 자기 권과 소속 대리만 허용. 타인 P·타 C·구 JWT는 읽기·쓰기·신규 발송 0. 조회 역할에서 함수의 대상 필터 없이도 RLS가 타 N·타 M·등록이 필요한 자료의 미등록 C와 종료 S를 차단하고 정상 본인·검색·예외 알림은 재귀 없이 허용. |
| T06 | 두 등록 회원의 마지막 좌석 | 확정 하나, 다른 쪽 CLASS_FULL·잔여 불변. 타인 B 비공개. 집계 전용 경로만 타인 포함 인원·내 순위 계산. |
| T07 | 본인의 마지막 1회로 두 회차 경합 | 차감 한 번, 잔여 0. 다른 M으로 바꾼 권은 불변 |
| T08 | 같은 M의 다른 권과 겹친 시간 | 경계 접촉·타 C의 별도 적격 등록은 허용, 겹침은 TIME_CONFLICT·추가 0 |
| T09 | 회원 예약 마감 뒤 취소 마감 전 | 기존 대기 승격 가능, 신규 거절. 취소 마감부터 승격 0 |
| T10 | 취소 마감 뒤 예약 마감 전 회원과 관리자 | 소속 관리자 취소·대기 종료 뒤 신규 가능, 회원 직접 취소 불변 |
| T11 | 자동 승격 첫 후보 잔여 0 | 첫 대기 종료 후 다음 적격자 확정, 신규 추월·첫 후보 차감 0 |
| T12 | 회원이 승격 직후 옛 대기 취소 | 유효 대기만 취소, 승격 건은 STATE_CHANGED·확정과 차감 유지 |
| T13 | 소속 관리자 초과 예약과 두 취소 | 13/12에서 12/12는 승격 0, 11/12는 한 명. 타 C 정원 변경 불변. 소속 명단은 L·K·시각과 확정·유효 대기별 B·M·P·상태·순번·출석만, 타 C와 개인정보 노출 0. |
| T14 | 회원 5일 홀딩·관리자 연장·3일째 종료 | 미사용 2일만 복구, 재전송 중복 0. 충돌 예약이 있으면 전부 불변 |
| T15 | 관리자 회수·단축과 회원 홀딩 | 해당 기간 정리, 회수 후 회원 세 변경 모두 불변. 지난 상세의 이름 외 권 조회 거절. 같은 C·M의 지난 확정 B만 허용하고 타 M·미래·취소·대기·다른 P·이력·홀딩은 예외 0. |
| T16 | 회원·관리자 해제, 한도 0과 마감 양쪽 | 마감 전만 복구, 본인 건별 알림 0, 관리자 해제만 요약 하나. 해제 뒤 일반 조회 거절. 두 해제 모두 같은 N·C 일반 pending·sending만 skipped와 기한 NULL, 타 N·C·예외·완료 건 불변. RETURNING 없는 조건부 UPDATE 성공과 중단 전용 SELECT의 결과 행 가시성, 무관한 행 조회 0·skipped 재수정 0 확인. |
| T17 | 회원 재로그인·탈퇴와 외부 삭제 실패 | 직전 S 종료 전 접수 0, 일반 실행·Cron 직접 실행 불가. Edge 성공은 한 번 정리·전 폰 차단, 원 U만 재시도. 탈퇴 결과 25 신규 0, 기존 관련 결과 삭제. 04·08 없이 거절 신청만 남은 C도 잠그고 표시 중·종료된 거절과 동의 모두 보존. 타 N의 신청만 있는 C는 선별 제외. 대기 중 원 U 가입 완료 차단·공개 이력 비노출, 삭제 성공 또는 이미 부재 확인 직후 같은 번호로 새 U·N 가입, 원 U 재시도로 새 계정 영향 0건. |
| T18 | 계정·S 교체와 점유·신호·응답 경합 | 현 등록만 동일 본문 표시, 옛 V 복구·표시 0. 늦은 실패는 새 등록 불변, 다른 폰 유지. 같은 토큰·U·S의 표시 기록만 유실 시 reset=true로 기존 V·24를 폐기하고 늦은 E6와 두 번째 복귀 E7 모두 이전 표시 0건. 같은 U·S에서 T1/V1로 F 표시 후 T2로 교체하면 V1·종속 24만 사라지고 새 F의 해당 S 발송은 한 건이다. 교체 전에도 다른 V를 넣은 read_push는 0건이고 교체 후 옛 참조에 V1·V2 어느 쪽을 넣어도 0건이다. 교체 중·후 지연 응답과 반복 E7에서 F 재표시 0건, 타 기기 등록 삭제 거절을 확인한다. 24 생성 뒤 전체 OFF면 유효 점유 준비는 skipped·기한 NULL과 신호 0, 준비 승인 뒤 OFF면 read_push·resume_push 모두 0건. 21 유지, 계정 교체 뒤 옛 참조·V로 본문 0. 준비의 본문·수신과 복구의 토큰 조회 거절 |
| T19 | 회원이 같은 R로 RPC·HTTP 재시도 | 원 B와 차감·알림 한 번. 타인 Q와 사라진 Q는 동일 거절, 인자 변경은 충돌·불변 |
| T20 | 실행기가 승격 중 예외 발생 | 전체 롤백·Q 유지, 재실행 후 원장 합 일치. 앱의 내부 함수 직접 실행 불변 |
| T21 | 마감 직전 취소와 후속 작업 지연 | 원 t로 복구·승격 한 번, 오픈 전 신청과 추월 거절. 접수 자체 롤백이면 효과 0 |
| T22 | 해제 중 관리자 변경·수업 알림 작업 | 일반 생성·발송 0, 기준 시각 승인 대조군만 한 건. 직전 검사 통과 후 실제 created_at이 시작 정각 또는 이후이면 해당 예약의 신규 21·표식·24만 0건. 재승인 후 유효 내역·예외만 조회. 재연결 뒤 옛 중단 건 재생성·재점유·지연 표시와 늦은 결과 반영 0. 공지 G 검증 후 설정 OFF·무효 S는 24 생성 0, 유효 기기만 한 건씩. 생성 역할로 토큰 조회·발송 불가. 17 표식과 24 상태 전이는 허용 업무 열과 자동 updated_at만 변경. |
| T23 | 만료 예고 작업 반복·지연 | 적격 소진권 포함 한 번, 회수·해제·삽입 전 자정 경과·30일 뒤 복구는 생성 0. 시스템 작업 25 생성 0. |
| T24 | 본인 취소·표시 거절 삭제·탈퇴 pending 정리 | 각각 07 한 건 → 06 한 건 삭제 → 07 0건, 관련 25 참조·별도 증빙 없음. 이전 승인 보존. 타인·숨긴 거절·탈퇴 중 거절 삭제 불가. 동의 누락·키 불일치·삭제 후 잔존·범위 유실 시 전체 롤백. 외부 설정 주입으로 범위 확장 불가, 07 직접 삭제·검산 키 반환 불가 |
| T25 | 관리자 거절 후 회원 재신청 | 거절 즉시 프로필 차단, 새 신청 실패는 옛 카드 유지. 성공 뒤 삭제해도 옛 카드 복원 0, 독립 알림 유지 |
| T26 | 일괄 해제 뒤 경쟁 대기 | 먼저 확보한 회차 한 번만 차감, 다음 부적격 대기는 종료·다음 후보 승격. 앞사람이 차지하면 뒤 회차 확정 가능 |
| T27 | 개별 취소와 같은 시각 일괄 처리 | 개별 선착 우선, 일괄 동률은 작은 L부터. 입력 순서 조작으로 우선순위 변경 0 |
| T28 | 회원의 RPC·Spring 조회와 S1→S2→S3, 종료 중 단절 | 동일 범위, 삭제 롤백은 종료 0. 각 종료 커밋 뒤 구 JWT 조회·변경·등록·푸시 0, 동일 S 오종료 0. 다른 폰 유지 |
| T29 | 회원 승격·취소·재신청과 옛 취소 재전송 | 승격은 같은 B, 재신청은 새 B. 옛 요청으로 새 B 변경·추가 복구 0. 본인 미회수 P의 옛 B 차감·복구에 같은 노출 수업이 재귀 없이 표시되고 일정에는 취소 0. 타 C·M·P·무관 B·미노출 L의 수업 정보와 adjust의 예약 연결 0 |
| T30 | 풀 지연·잠금 관찰 불명·장애 전환 | DB 진입 시각으로 마감, 불확실 범위 실행 중단. 입증 후 확정 건만 누락·중복 없이 복구 |

### 실제 환경에서 별도로 확인할 항목

- 변경형 전체에서 INSERT 시 created_at=updated_at, UPDATE 시 created_at 유지와 DB 기록 시각 반영을 확인한다. 21 읽음·25 참조 제거도 포함한다. 추가형의 updated_at 부재, 공통 시각 임의 지정 거절과 잠금·0건 처리의 시각 불변을 확인한다.
- 역할별 실제 ACL·기본 ACL·소유자·상속·BYPASSRLS·FORCE·정책·함수 서명과 search_path를 카탈로그와 대조한다. 04의 31개(01~28, 세션 미러·관리 표시 미러 29·30, `postgres` 소유 자체 계정 표 31)마다 네 동작을 직접 시도하고 허용 열 외 SELECT, RETURNING, upsert, 조인, 원표·뷰·private 직접 호출과 다른 스키마 경로를 검사한다. RLS가 행을 숨기는 경우와 권한 오류를 구별한다. 대체 객체·임시 테이블·오버로드로 실행 대상을 바꿀 수 없어야 한다.
- 54개와 추가 호출을 역할별로 반복한다. C1·C2 동시 권한 중 C1만 회수하고 접수 직후·잠금 대기·재부여 후 각각 C1 옛 A 거절과 C2 유지를 확인한다. 운영 기준은 관리자 전용 계정이다. 별도 방어 시험에서만 두 자격을 겹쳐 놓고 회원 자격과 관리자 권한이 섞이지 않는지 본다. 미노출 수업·공지 본문·모두 읽음·타인 집계·토큰·로그까지 비교한다.
- Supabase 실제 버전에서 auth 읽기 래퍼·세션 미러와 관리 표시 미러 트리거·advisory 순서·세션 소멸·amr과 암호 설정 성공 확인, 미완료 정리와 외부 로그인 경합, Edge 비공개 DB 연결과 종료 복구를 시험한다. 기존 미확정 동작을 권한 확대나 세션 검사 생략으로 대체하지 않는다. 허용한 예외는 2026-12-17 결정으로 승인한 지정 경로 래퍼, 31 자체 계정 표의 `postgres` 소유, 배포 거래 안의 SET 일시 허용([배포 거래의 SET](#deploy-set)), 복원 작업 동안의 INHERIT·SET 일시 완화([백업 복원](#restore))뿐이다([결정 상태](auth-constraint-design.md#decision)).
- T21·T30 잠금 관찰의 완전성·부하·중단과 재개를 입증하기 전 접수 경로를 배포하지 않는다. T18은 백그라운드·종료·복귀 실기기에서 동일 본문 전달과 계정 격리를 모두 확인한다. 실패하면 해당 전송 방식 채택을 보류한다.
- 최근 인증 허용 시간은 [01 9장](../foundation/01-tech-stack.md#비밀번호-다시-확인하기)에서 정했다. 미완료 정리 경계·관리자 로그인 수단·번호 조회 남용 방지·발송 주기와 재시도 한도·25 및 개인정보 보관과 파기·오인계 복구는 미정이다. 즉시 삭제 대상과 30일 알림 수명은 유지한다. 보존 자료는 기산일과 근거가 확정되기 전 일반 삭제 권한을 열지 않는다.

> 2026-12-20 백엔드를 Spring Boot + 관리형 PostgreSQL로 전환하기로 결정했다([결정 기록](spring-migration-decision.md)). 이 문서의 Supabase 전제 부분은 개정 예정이다.
