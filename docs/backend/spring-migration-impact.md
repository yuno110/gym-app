# Spring Boot + 관리형 PostgreSQL 완전 전환 시 영향 범위 (판단 자료)

> 이 문서는 **판단 자료**다(2026-12-20, main 20f6831 기준). 사용자가 확정한 결정은 [전환 결정 기록](spring-migration-decision.md)에 있다. 아래 "권고" 가운데 확정 결정과 다른 곳에는 **[결정 기록 주석]**을 달았고, 본문 분석은 바꾸지 않았다. 옮기면서 고친 곳은 세 군데다: 5절 D1의 03 원칙 줄 번호(631 → 630), 2.3절 G1 묶음 표에 빠진 행 추가(합계 +15,350에 맞춤), 6절 6-5 목록에 X1 추가(29개에 맞춤). **[이후 변경]** 본문에 나오는 두 브랜치 `yuno110/s8-simplify`와 `yuno110/s8-g1-official-src`는 2026-12-23 사용자 결정으로 지웠고 설계 원문은 [concurrency-simplification.md](concurrency-simplification.md)에 남겼다(본문이 인용한 이 원문의 줄 번호는 맨 위 안내를 붙이기 전 기준이다).

- 작성일: 2026-12-20. **전환 결정 문서가 아니다.** 판단을 위한 영향 범위 정리다.
- 기준: **`main` = `origin/main` = 20f6831e21c840f50be48f9e84cb9f581b79c9ca**를 실제 현재 상태로 본다. 배정 브랜치 `feature/post-migration-docs`(c5872ff)는 main의 조상으로 main보다 **111커밋 뒤처져 있다**(`git merge-base main HEAD` = c5872ff, `git rev-list --count HEAD..main` = 111). 배정 문서의 "이미 확인된 사실"은 c5872ff 기준이라 마이그레이션·실험 수치가 main과 다르다(1절 표).
- 줄 번호 표기 `경로:줄`은 main 20f6831 기준이다. `mig/` = `supabase/migrations/`, `exp/` = `supabase/experiments/`.
- 미병합 브랜치 두 개도 포함했다. `yuno110/s8-g1-official-src`(f624d9c, G1 실측 하니스)와 `yuno110/s8-simplify`(48b5bb9, 동시성 단순화. 2026-12-20 13:11(+0900) 확인: 0b0eb91 위에 WIP 커밋 48b5bb9 "통과 확인 전, 일시 중지"(24파일)가 올라가 main보다 9커밋 앞이고, 워크트리 `C:/Users/yoon/orca/workspaces/gym-app/s8-simplify`는 깨끗하다. 구현은 검증 전 일시 중지 상태다).
- 표시: **(추정)** = 직접 세지 않았거나 판단이 들어간 값. **확인 필요** = 외부 사실(가격·규제·공급자 기능). **확인 못 함** = 저장소에서 찾지 못함.

### 가정 (사용자 지시 전제)

| 항목 | 가정 |
|---|---|
| 서버 | Spring Boot 3.x / Java 21, Spring Security. 참고로 01:347에는 "Spring Boot 4.2.0 (2026-12 기준 최신), JDK 21"이라고 적혀 있어 가정과 다르다. 5절 결정 D13 |
| 인증 | 자체 인증: SMS OTP(인증번호) + 비밀번호 + JWT 접근 토큰 + DB에 저장하는 갱신 토큰(회전, 재사용 감지) + 최근 인증 판정 |
| DB | 관리형 PostgreSQL(공급자 미정: Cloud SQL·RDS·Neon·Supabase를 DB로만 쓰기 등) |
| 앱 서버 | 관리형 컨테이너 서비스(미정: Cloud Run·Fly.io·App Runner 등) |
| 마이그레이션 | Flyway |
| 유지 | 클라이언트(Expo RN 회원 앱, Vite React 관리자 웹)와 UI 설계 |

### 용어 짧게

- **RPC(PostgREST)**: Supabase가 DB 함수를 HTTP로 바로 열어 주는 기능. `POST /rest/v1/rpc/함수명`. Spring에서는 컨트롤러가 이 일을 맡는다.
- **RLS**: 행 단위 보안. 표마다 "이 역할은 이 조건의 행만" 규칙을 DB에 건다. Spring의 `@PreAuthorize`와 소유 검사에 해당한다.
- **Edge Function**: Supabase가 돌려 주는 서버리스 TypeScript 함수. Spring의 일반 컨트롤러·서비스로 바뀐다.
- **pg_cron**: DB 안의 크론 스케줄러. Spring의 `@Scheduled`에 해당한다.
- **Vault**: Supabase DB 안의 비밀 저장소. 클라우드 Secret Manager로 바뀐다.
- **advisory 잠금**: 표 행이 아니라 숫자 키에 거는 PostgreSQL 잠금. 표준 PG 기능이라 공급자와 상관없다.
- **미러·래퍼**: 우리 역할이 Supabase 관리 스키마 `auth`를 직접 읽거나 잠글 수 없어서 만든 우회책. 세션 사본 표(미러), 판정값만 돌려주는 `postgres` 소유 함수(래퍼)가 있다.

---

## 0. 요약

**결론**: 전환하면 **DB 안의 업무 로직(표·제약·업무 함수·RLS 정책)은 대부분 표준 PostgreSQL이라 살릴 수 있다.** 버리는 것은 "Supabase Auth를 쓰기 위한 우회 장치"와 "Supabase 전용 실행 계층(RPC 노출·Edge·pg_cron·Vault·CLI 하니스)"이다. 새로 만드는 것의 중심은 **자체 인증**과 **HTTP API 계층**이다. 아직 앱 코드가 0줄이고 운영 데이터가 없어서 클라이언트 쪽 매몰 비용은 없다.

| 구분 | 무엇 | 규모(main 기준) |
|---|---|---|
| **버리는 것** | 첫 마이그레이션의 auth 우회 절(5~8·10·11절과 9절 번호 동기화) 약 300줄, 이후 마이그레이션의 Supabase 역할·JWT 결합 줄 약 140줄(grep 일치 줄 수 기준, 추정). `supabase/config.jsonc` 527줄, `supabase/types/database.types.ts` 233줄, 루트 `package.json`(CLI 전용) 9줄. Supabase Auth·클라우드 실험 묶음(8-6·8-7·8-8·8-9) 약 4,000줄. **미병합** G1 하니스 브랜치 약 15,350줄(이미 2026-12-20 단순화 결정으로 병합하지 않기로 함). 07의 A·E 호출 13개 설계, auth-constraint-design 결정 1·2·5·7 | 코드·설정 약 5,000줄 + 미병합 약 15,000줄 |
| **고치는 것** | 문서 01·03·05·06·07·local-setup·08단계 계획(주요 개정), 04(29~31 표), 02·10·13·14단계(소폭). 마이그레이션 17개의 권한·주체 전달 부분. 여정 실험 2~10·b1·g1-order의 실행기(약 13,700줄 중 실행기·HTTP 부분) | 문서 약 4,000줄 중 영향 절, 마이그레이션 약 7,600줄 중 수백 줄(추정) |
| **새로 만드는 것** | Spring 앱 전체: 자체 인증(OTP·비밀번호·JWT·갱신 토큰·세션·남용 방지·SMS 연동), REST API(07의 앱 호출 62개 + 인증 6개 + 종료·푸시 대체, 관리자 웹 추가 요청 22개), 예약 작업, 푸시 발송 작업자, 비밀 관리, Flyway 기준선, Docker Compose 로컬 환경, 배포·모니터링, 두 앱의 API 클라이언트(토큰 저장·갱신 인터셉터), OpenAPI 계약과 타입 생성 | 가장 큰 부분 |
| **그대로 쓰는 것** | 02 요구사항(Supabase 언급 7곳만 표현 수정), 회원 앱 문서 106파일(호출 ID 계약을 유지하면 전송 표기만 수정), 관리자 웹 문서 9파일 4,219줄(로그인 구현 방식 질문 몇 개가 쉬워짐), 약관 사이트 `terms-site/`(Supabase와 독립 설계), 시드 2개, 업무 표 29개(표 33개 − 미러 2개 `private.auth_session_mirror`·`private.auth_admin_flag_mirror` − 31 `private.accounts` − 27 `private.account_deletions`)·업무 함수(core·private 상당수)·RLS 정책 183개 중 182개(대상이 우리 `gym_*` 역할. 나머지 1개 X1 공개 앱 버전 조회 정책은 `anon`·`authenticated` 대상이라 Spring 접속 역할 기준으로 다시 써야 한다), 실행 기록 문서(역사 기록으로 보존) | 업무 SQL 약 7,000줄(추정) |

**핵심 쟁점은 하나다**: 업무 로직을 **DB 함수로 남기고 Spring을 얇은 API·인증 계층으로 둘지**(빠름, 검증된 동시성 장치 유지), 아니면 **Java로 옮길지**(사용자에게 익숙함, 재검증 범위가 큼)다. 권고는 "1차 전환은 DB 함수 유지, Java 이전은 기능별 후속"이다(5절 D1).

---

## 1. 현재 상태 스냅샷

### 1.1 브랜치·커밋

| 대상 | 커밋 | main 병합 | 내용 |
|---|---|---|---|
| `main` = `origin/main` | 20f6831 | – | 08단계 여정 2~10·b1 구현, 관리자 웹 기획 문서까지 |
| `feature/post-migration-docs`(배정) | c5872ff | 예(main의 조상) | 8-9 직후 문서 정리. main보다 111커밋 뒤 |
| `feature/journey-10-booking-promotion` | 18c9068 | 예 | 여정 10. 워크트리 `backend-local` |
| `yuno110/admin-planning` | 20f6831 | 예 | 관리자 웹 기획 |
| `yuno110/s8-g1-official-src` | f624d9c | **아니오** | G1 Compose 실측 하니스와 T30 시계 역행 감지. 병합 기준 b1ebf18에서 50커밋 앞, main보다 25커밋 뒤 |
| `yuno110/s8-simplify` | 48b5bb9 | **아니오** | 동시성 단순화(한 거래). main 20f6831에서 9커밋 앞(`git log main..yuno110/s8-simplify --oneline`). 맨 위는 WIP 커밋 48b5bb9 "통과 확인 전, 일시 중지"(24파일). 워크트리는 깨끗함(`git -C <s8-simplify 워크트리> status --porcelain` 0줄, 2026-12-20 13:11 +0900 기준) |
| 그 밖 | – | – | 로컬 브랜치 141개(`git branch | wc -l`, 2026-12-20 13:11 +0900 기준). 대부분 검증·수정 단계별 작업 브랜치 |

### 1.2 단계 진행 위치

- 로드맵 본문(`docs/plan/roadmap.md:3`)은 아직 "8·9단계 병행"이라고 적혀 있다. 실제로는 9단계가 끝났고(인계 메모 기준), 8단계는 여정 작업 2~10과 b1 일정 조회가 main에 들어가 있다(`docs/backend/evidence/2026-12-17-journey-2.md` ~ `2026-12-18-journey-10.md`, `2026-12-18-b1-calendar.md`).
- 08단계 계획의 "T21·T30 입증 전 배포 금지"(`docs/plan/stages/08-backend.md:31`)는 2026-12-20 사용자 결정(단순화 C)으로 대체되는 중이다. 문서 반영은 미병합 브랜치에만 있다(s8-simplify `docs/backend/concurrency-simplification.md:5`).
- 앱 코드는 없다. `member-gym-app/`, `admin-gym-webapp/` 폴더가 없고(`git ls-tree -r --name-only main`), supabase-js 호출은 0건이다. Edge Function 폴더(`supabase/functions/`)도 없고 pg_cron 일정 등록도 0건이다(`mig/` 전체에서 `cron.schedule` 0건, `mig/20261217035041…:278` "일정 등록은 예약 작업을 구현할 때").

### 1.3 수치 (배정 사실과 실측 대조)

| 항목 | 배정 문서(c5872ff 기준) | **main 실측** | 근거 |
|---|---|---|---|
| 마이그레이션 | 1개 471줄 | **18개 8,047줄** | `wc -l mig/*.sql` |
| 표 | 4개(설계 31개 중) | **33개**(app 24, private 8, api 1) | `create table` 고유 이름 |
| 함수 | 16 | **고유 147개**(api 28, core 25, private 94) | `create (or replace) function` 고유 이름 |
| CREATE POLICY | 12 | **183** | 파일별 합 |
| 트리거 | auth.* 6 등 | CREATE TRIGGER **28**(auth.* 대상은 첫 마이그레이션의 6) | 파일별 합 |
| `gym_*` 역할 식별자 | 6 | **48개 식별자**(소유·실행 역할 약 32개 + 운영 키·트리거 이름, 추정) | `grep -o "gym_[a-z_]+"` |
| api(RPC) 함수 | – | **28개** + 공개 표 `api.app_versions` | 위와 같음 |
| 실험 | 35개 | **210파일**(raw 측정 결과 79파일 14,675줄 제외 131파일 17,704줄) | `find exp` |
| 문서(docs) | – | 백엔드 24파일, 회원 앱 106파일, 관리자 웹 9파일, 계획 9파일, 기반 2파일 | `git ls-tree` |
| 실행 기록 | – | 16파일 4,082줄 | `docs/backend/evidence/` |
| 약관 사이트 W | – | `terms-site/` 15파일(Node 로컬 서버·선택 함수·게시 스크립트·시험) | `terms-site/README.md` |

**마이그레이션별 Supabase 결합 정도**(main, `grep -c` 일치 줄 수. "auth 결합" = 미러·래퍼·31·번호 동기화·`request.jwt`·`anon/authenticated/service_role`·amr. 재현 명령: 파일마다 `grep -cE 'mirror|auth\.(users|sessions|uid|jwt)|private\.auth_|private\.accounts|phone_sync|request\.jwt|\b(anon|authenticated|service_role)\b|amr'`. 주석 줄도 세므로 실제 수정 줄과 다르다, 추정)

| 파일 | 줄 | 표 | 함수 | 정책 | auth 결합 줄 |
|---|---|---|---|---|---|
| 20261217035041_first_migration_role_base | 471 | 4 | 16 | 12 | 148(절 단위로는 약 300줄, 2.2절) |
| 20261217061740_journey2_common_contract | 751 | 4 | 22 | 18 | 30 |
| 20261217072838_journey2_member_row_policies | 103 | 0 | 1 | 0 | 2 |
| 20261217094606_journey3_signup | 393 | 1 | 7 | 5 | 22 |
| 20261217110737_journey4_centers_admin | 912 | 9 | 15 | 24 | 25 |
| 20261217124242_journey4_privilege_followup | 105 | 0 | 1 | 0 | 1 |
| 20261217164307_journey6_business_tx | 1,254 | 9 | 10 | 21 | 9 |
| 20261217181423_journey6_center_fk_followup | 57 | 0 | 0 | 0 | 0 |
| 20261217192503_journey7_command_recovery | 1,329 | 4 | 24 | 32 | 18 |
| 20261218034604_journey7_policy_scope | 62 | 0 | 0 | 2 | 3 |
| 20261218035450_journey7_actor_scope | 27 | 0 | 0 | 0 | 0 |
| 20261218043931_journey7_recovery_guards | 231 | 0 | 4 | 0 | 3 |
| 20261218060000_journey8_application_approval | 757 | 2 | 18 | 27 | 9 |
| 20261218062941_journey9_pass_booking_prep | 726 | 0 | 23 | 24 | 12 |
| 20261218064226_journey9_exhaustion_policy | 26 | 0 | 1 | 0 | 0 |
| 20261218071950_journey10_booking_promotion | 650 | 0 | 17 | 13 | 1 |
| 20261218082300_journey10_booking_transition | 68 | 0 | 1 | 1 | 1 |
| 20261218091417_b1_calendar_roster | 125 | 0 | 4 | 4 | 3 |

- 정책 183개 중 182개의 대상은 우리 `gym_*` 역할이다(예: 대상 목록에 `gym_command_exec`가 든 정책 51개, `gym_notify`가 든 정책 13개). 나머지 1개는 X1 공개 앱 버전 조회 정책 `create policy app_versions_public_select on api.app_versions for select to anon, authenticated using (platform in ('ios','android'))`(`mig/20261217061740…:196`)로, Spring 접속 역할 기준으로 다시 써야 한다. 세는 방식: 마이그레이션 18개를 이어 붙이고 `--` 주석을 지운 뒤 `create policy[^;]*;`를 추출(183개), 각 정책의 `to … using|with check` 사이 역할 목록을 쉼표로 나눠 셈. **RLS는 이 1개를 빼면 Supabase에 묶여 있지 않다.**
- 호출 주체는 `private.request_actor()`가 PostgREST가 넣는 `request.jwt.claims` 설정값을 읽어 정한다(`mig/20261217061740…:268-276`). 최근 인증 판정도 같은 값의 amr을 읽는다(`mig/20261217094606…:112-123`). **Supabase 결합의 급소가 이 두 함수다.**
- `anon`·`authenticated`에 주는 GRANT 줄은 38개다(`grant … to …(anon|authenticated)`).

---

## 2. 영향 범위 — 산출물별

처리 기준: **유지**(그대로), **수정**(일부 절만), **재작성**(같은 목적으로 다시 씀), **폐기**(필요 없어짐. 역사 기록은 "보존"으로 남김).

### 2.1 문서

| 경로 | 현재 내용 | 처리 | 바뀌는 절과 이유 | 규모 |
|---|---|---|---|---|
| `docs/foundation/01-tech-stack.md` | 기술 스택. Supabase 언급 104회 | **재작성(절 단위)** | 1장 구성도·표(01:10-36, supabase-js 경로, "Spring 추후" 행), 저장소 구조(01:38-57, `supabase/` 폴더), 3·4장 라이브러리의 `@supabase/supabase-js`(01:99, 01:142, 01:107 "supabase-js만으로 구현"), **6장 전체**(01:187-281: 구성 요소, CLI, API 키, DB 함수 실행 권한, 요금), 7장 계정·비용 Supabase 행(01:322), **8장 규칙 4 "Supabase Auth 유지"(01:345)와 참고 버전(01:347)**, **9장 로그인 방식**(01:351-572: SDK 메서드 표, 설정 키 `auth.sms.*`, Supabase 문서 근거, Send SMS Hook, 테스트 번호), 10장 미정·결정 표(01:573-608) 중 Supabase 전제 행 | 632줄 중 약 400줄(추정) |
| `docs/foundation/02-requirements.md` | 회원 앱 요구사항 | 수정(소폭) | Supabase 언급 7곳(02:164 로그인 실패 오류, 02:171 테스트 번호 설정, 02:847 해시 보관, 02:857·874·889 Supabase Studio로 관리 대행). 요구 자체는 그대로 | 924줄 중 약 10줄 |
| `docs/backend/03-database-design.md` | DB 설계 | 수정 | 1장 호출 경로·스키마 표(03:35-68: `auth` 스키마, `api`를 Data API에 노출, `private` "Supabase 로그인 확인"), 8.2 RLS와 함수 권한(03:516-528), **10장 "Spring Boot로 옮기는 순서"(03:614-633) 재작성**(혼합안 전제), 12장 남은 과제(03:698-) 중 Auth 행. 표 관계·예약 규칙(2~7장)은 유지 | 712줄 중 약 120줄 |
| `docs/backend/04-table-specification.md` | 표 명세 | 수정 | "Supabase 관리 객체와 진입점"(04:39-47) 재작성, **29 세션 미러·30 관리 표시 미러 폐기, 31 자체 계정 표를 실제 계정 표로 재정의**(04:708-757), 01 members의 auth_user_id 의미(04:65-82), 27 account_deletions(04:671-689, Auth 관리 삭제 재시도 → 불필요 또는 축소). 새 표: 세션·갱신 토큰·OTP 시도 | 828줄 중 약 100줄 + 새 표 3~4개 |
| `docs/backend/05-database-functions.md` | 함수 설계 | 수정 | 1장 권한과 경계의 Spring 항목(05:38), **3장 "Auth와 회원 RPC"(05:91-114) 재작성**(Auth 단계·번호 동기화 트리거·auth 래퍼), 8장 "커밋 후 Edge 발송"(05:329-339)을 Spring 작업자로, **9장 예약 작업(05:342-361)**의 Supabase Cron·Auth 관리 삭제 | 441줄 중 약 90줄 |
| `docs/backend/06-security.md` | 권한 설계. 글자 "Supabase"(대소문자 무시) 29회, Supabase 관련 용어(supabase·anon·authenticated·service_role·publishable·`auth.*`·PostgREST·Vault·Edge, `grep -oiE`) 합 101회 | **재작성(절 단위)** | **1장 주체 결정(06:9-37)**: publishable key·anon/authenticated·auth.uid·관리 객체 경계 전부. **2장 배포 기준(06:42-48)**: Data API 노출. **8-9 역할 표(06:51-67)**, **SET 일시 허용(06:70-80)**, **백업 복원(06:83-98)**은 Supabase의 `postgres` 비superuser·`supabase_admin` 전제라 공급자별로 다시 판단. 3장 Auth 번호 동기화(06:272-277), 운영·서버 진입점(06:278-297), 5장 종료(06:323-333), **6장 "서버 비밀과 Spring Boot 이전"(06:347-352, "Auth는 유지한다" 06:351)**. 테이블별 정책 표(06:128-177)는 유지 | 400줄 중 약 200줄 |
| `docs/backend/07-api-specification.md` | API 명세 | **재작성(절 단위)** | **1장 전송 규칙(07:13-29)**: Supabase RPC·`Content-Profile`·publishable key·PostgREST 오류. **"Spring Boot 전환"(07:46-50)**. 2장 공통 오류의 PostgREST·Edge 오류 처리(07:84-87). **3장 Auth 어댑터(07:108-136)와 종료·교체(07:138-164)**: A1~A6, E1~E5, `GET /auth/v1/user`로 세션 소멸 판정, supabase-js 내부 동작 근거. 6장 E6·E7(07:268-269). **8장 서버 경계(07:340-385)**: S1·S4~S11, 탈퇴 복구 서명(Vault), Functions 기본 비밀. 호출 ID·자료형·봉투·오류 코드(2·4·5·7장 대부분)는 **유지** | 511줄 중 약 150줄 |
| `docs/backend/auth-constraint-design.md` | Supabase auth 스키마 제약 대응 결정과 조사 | **폐기(보존)** | 문서 전체가 "우리 역할이 auth 스키마를 못 쓴다"는 제약에 대한 대응. 결정 1~7(auth-constraint-design.md:18-24) 분류는 4절 | 357줄 |
| `docs/backend/local-setup.md` | 로컬 준비(Supabase CLI·Docker·클라우드 차이·복원·재적용) | **재작성** | 전 절. 사전점검(Node·WSL2)의 일부만 재사용. 약관 사이트 W 절(local-setup.md:111-119)은 유지 | 170줄 |
| `docs/backend/terms-site-hosting.md` | W 호스팅 결정 | 유지 | Supabase 언급 45회는 대부분 "Supabase Storage·Edge로는 HTML 서빙 불가" 비교 근거라 역사 기록으로 유효. 결정(정적 호스팅 + 선택 함수)은 그대로 | 289줄 중 0~5줄 |
| `docs/backend/evidence/*.md` | 실행 기록 16개 | 유지(보존) | 수정하지 않는다. Supabase에서 얻은 측정은 새 환경에서 다시 증명해야 하는 항목의 목록으로 쓴다 | 4,082줄 |
| `docs/plan/roadmap.md` | 로드맵 | 수정 | 8단계 이름 "Supabase와 백엔드"(roadmap.md:16)와 다음 작업(roadmap.md:9) | 26줄 중 약 5줄 |
| `docs/plan/stages/08-backend.md` | 8단계 계획 | **재작성** | 제목·첫 마이그레이션 전 준비(08:7-12), 작업 1(08:20 Data API·Auth 실험), auth 후속 8-8·8-9 절 전체(08:33-75), T01의 Auth 분기(08:77-84). 여정 순서(08:18-29)의 업무 내용은 재사용 | 102줄 중 약 80줄 |
| `docs/plan/stages/10·13·14` | 앱 구축·통합·배포 | 수정(소폭) | 10:12 "SDK 호출 분리"는 유지하되 대상이 HTTP 클라이언트로, 13:23·14:5의 "Spring Boot 미도입 시" 문구 | 각 1~3줄 |
| `docs/README.md` | 문서 색인 | 수정 | 8단계 제목(README.md:10), auth 제약 문서 안내(README.md:36) | 2~3줄 |
| `docs/member-app/*` (106파일) | 화면 흐름·상태·문구·시안 | 대부분 유지, 일부 수정 | 호출 ID(A1~A6·E1~E7·X7·X8)를 참조한다: `flows/states.md`(A 74회, E 46회, 접수·X8 60회), `screen-flows.md`, `startup-api-matrix.md`(124줄, 요청·응답 예시의 전송 표기), `copy.md`(A 17·E 11회, `phone_change`·amr 4회). **화면과 문구는 그대로이고 인증·종료 절차의 단계 수가 줄어 상태 표가 단순해진다**(추정) | 상태·대조표 문서 4~5개 |
| `docs/admin-web/*` (9파일) | 관리자 웹 기획 | 유지(일부 질문 답이 달라짐) | Supabase 언급은 적다(최대 6회/파일). 로그인 AM1(아이디+비밀번호, 확정 U8, `screen-flows.md:73`)·AM11 비밀번호 초기화·U16 자동 로그아웃은 Supabase Auth에서는 우회가 필요하지만 자체 인증에서는 직접 구현 대상이 된다. backend-requests.md 4.5절 Q-18~Q-22의 답이 "자체 세션 표" 기준이 된다 | 4,219줄 중 수십 줄(추정) |

### 2.2 마이그레이션 (절 단위)

**첫 마이그레이션 `mig/20261217035041_first_migration_role_base.sql`(471줄)의 절 경계**(파일 안 머리 주석 기준)

| 절 | 줄 | 내용 | 처리 | 이유 |
|---|---|---|---|---|
| 머리 주석 | 1-38 | 이름·SET 규칙 | 수정 | SET 규칙은 Supabase의 `postgres` 비superuser 전제 |
| 1. 역할 | 39-75 | `gym_deploy` 등 6개 생성, `postgres`에 INHERIT FALSE·SET TRUE로 부여, 기본 EXECUTE 회수 | 수정 | 소유자 역할 분리 원칙은 표준 PG로 유지. 미러·번호 동기화 역할 3개(`gym_session_mirror`, `gym_admin_flag_mirror`, `gym_phone_sync`)는 폐기. 공급자의 관리자 역할 이름에 맞게 부여문 수정 |
| 2. 스키마 | 76-93 | api·app·private·core | 수정 | `api`는 "Data API 노출용"이라는 의미가 사라진다. 이름은 둘 수 있다 |
| 3. 공통 시각 트리거 | 94-110 | `private.set_row_timestamps` | **유지** | 순수 PG |
| 4. advisory 잠금 | 111-141 | 이름 공간·키 규약·`lock_account` | **유지** | 순수 PG. 계정 행을 우리가 갖게 되면 행 잠금으로 바꿀 수도 있다(5절 D4) |
| 5. 29·30 미러 표 | 142-198 | 세션 미러, 관리 표시 미러와 정책 | **폐기** | 자체 세션 표·관리자 표가 대신한다 |
| 6. 31 자체 계정 표 | 199-219 | auth.users FK 대리 | **재작성** | 실제 계정 표(전화번호·비밀번호 해시·상태)로 바꾼다 |
| 7. auth 읽기 래퍼 | 220-275 | `private.auth_*` 5개 | **폐기** | auth 스키마가 없다 |
| 8. 정기 대조 | 276-311 | `private.reconcile_auth_mirrors` | **폐기** | 미러가 없다 |
| 9. 01 members | 312-376 | 01 표와 번호 동기화 소유자 권한(342-376) | 수정 | 표는 유지. 번호 동기화 부분(약 35줄)은 폐기 |
| 10. 트리거 함수 | 377-443 | 미러·번호 동기화 트리거 함수 | **폐기** | auth 표 트리거가 없다 |
| 11. auth 트리거 설치·초기 적재 | 444-471 | auth.users·auth.sessions 트리거 | **폐기** | 위와 같음 |

→ **순수 PG로 살릴 부분은 약 170줄(3·4·9절 일부, 1·2절 골격), 폐기·재작성은 약 300줄**(5~8·10·11절 약 265줄 + 9절 번호 동기화 약 35줄). 배정 문서의 추정(150 / 300)과 비슷하다.

**나머지 17개**(7,576줄)

| 대상 | 처리 | 내용 |
|---|---|---|
| `private.request_actor`(`mig/20261217061740…:269-`), `private.request_amr_recent`(`mig/20261217094606…:114-`) | **재작성** | 주체·최근 인증의 출처를 PostgREST의 `request.jwt.claims`에서 "Spring이 거래 안에서 넣는 값"(예: `set_config('app.actor', …, true)`) 또는 명시 인자로 바꾼다. 06:351이 이미 이 방식("전용 연결에서만 설정한 거래 한정 U·S")을 적었다 |
| `private.check_actor` 3판(journey2·4·4followup) | 수정 | 세션 유효성을 미러(29) 대신 자체 세션 표로 본다 |
| `api.complete_signup` 등 가입(journey3, 393줄) | 수정 | auth 래퍼(MFA·다른 로그인 수단·확정 번호) 검사가 빠지고, 계정 생성이 같은 거래로 들어온다. 가입 로직이 단순해진다 |
| `api.*` 28개 | 수정 또는 폐기 | RPC 노출용 얇은 함수. Spring이 private 진입점을 직접 부르면 폐기, 그대로 JDBC로 부르면 GRANT만 수정 |
| `anon`·`authenticated`·`service_role` GRANT·REVOKE 38줄 이상 | 수정 | Spring 접속 역할(예: `gym_app_server`) 하나 또는 조합 역할로 바꾼다 |
| X1 공개 정책 `app_versions_public_select`(`mig/20261217061740…:196`, `api.app_versions`에 `for select to anon, authenticated`) | 수정 | 183개 정책 중 유일하게 Supabase 역할 대상. 대상 역할을 Spring 접속 역할(또는 공개 조회 전용 역할)로 바꾼다. 조건 `platform in ('ios','android')`은 유지 |
| journey4 O2·O3(`provision_center`·`grant_admin` 등) | 수정 | 관리 표시 미러 검사를 관리자 계정 표 검사로 |
| journey6 발송 대기(24)·기기(23) | 유지 | 표준 PG. 발송 주체만 Edge → Spring |
| journey7 접수·복구(1,329줄)와 후속 3개 | **s8-simplify가 대체 중** | 두 단계 접수·VXID 관찰·시계 장치는 Supabase와 무관하게 단순화 결정으로 이미 걷어내는 중이다(s8-simplify `mig/20261220040000_s8_single_transaction.sql` 686줄, 미병합) |
| journey8·9·10·b1 업무 함수와 정책 | **유지** | 업무 판정·잠금·원장·알림. 순수 PG |
| `supabase/seed.sql`(17줄), `seed-centers.sql`(43줄) | 유지(위치 이동) | Flyway 개발 전용 위치(예: `db/dev/`)나 Spring 개발 프로필로 |

미병합 `mig/20261219120000_t30_clock_inversion.sql`(1,035줄, G1 브랜치)은 단순화 결정으로 이미 쓰지 않는다 → 폐기(브랜치 보존).

### 2.3 실험 (묶음 단위)

| 묶음 | 파일·줄(raw 제외) | Supabase 결합 | 처리 |
|---|---|---|---|
| 루트 8-6 권한·8-7 Auth와 `lib.ps1`·README | 9파일 1,486줄 | anon/authenticated 권한, GoTrue Auth HTTP | **폐기(보존)** |
| `8-8-cloud/` 클라우드 대조 | 13파일 1,305줄 | 클라우드 Supabase·Supavisor·auth 트리거 | **폐기(보존)** |
| `8-9/` 첫 마이그레이션 실행기 | 16파일 1,205줄 | 미러·래퍼·번호 동기화·복원 | **폐기(보존)**. 복원 대조 아이디어만 재사용 |
| `journey-2`~`journey-4` | 38파일 4,681줄 | `set local role authenticated` + `request.jwt.claims` 주입으로 DB 함수를 직접 시험, 일부 HTTP(`j4-http-*.sql`) | 수정: SQL 검사(`j*-checks.sql`)는 DB 함수를 유지하면 주체 주입 방식만 바꿔 재사용 가능(추정). `run.ps1`은 Supabase CLI 전제라 재작성 |
| `journey-5`(순서 실험) | 10파일 1,877줄(raw 포함 89파일, raw 14,675줄 별도) | PostgREST 풀 포화·Supavisor 관찰 | **폐기(보존)**. 단순화 결정으로 순서 입증 요구가 없어졌다 |
| `journey-6`~`journey-10`, `b1-calendar` | 43파일 6,755줄 | Python 다중 연결(psql)과 일부 REST(`rest_b1.py`) | 수정: 시나리오(동시 예약·승격·원장)는 그대로 쓰고, 실행기를 JUnit + Testcontainers 또는 HTTP 부하 도구로 옮긴다 |
| `g1-order/` | 2파일 395줄 | Supabase 로컬 | 폐기(단순화로 요구 제거) |
| 전체 | 131파일 17,704줄 | `request.jwt.claims` 사용 15파일, `/rest/v1`·`/auth/v1`·`/functions/v1` 15파일, CLI 직접 호출 17파일 | – |

**G1 동시성 실측 하니스(미병합, `yuno110/s8-g1-official-src` f624d9c)** — 병합 기준 b1ebf18 대비 74파일 +15,350줄

| 묶음 | 파일·추가 줄 | 결합도 | 처리 |
|---|---|---|---|
| `exp/g1-compose/` | 13파일 +4,270 | **전부 Supabase**: 공식 Supabase Docker Compose(db·kong·auth·inbucket·realtime·rest·storage 7개, `g1-compose/README.md` 파일 표), CLI v3.6.0 원본에서 뽑은 초기 SQL·Kong·nginx 템플릿 | 폐기 |
| `exp/g1-isolate/` | 12파일 +2,813 | Supabase CLI 로컬 스택 격리 | 폐기 |
| `exp/g1-vxid/`, `g1-clock/`, `t30-clock/` | 15파일 +4,811 | PG 가상 거래 ID·시계 감시(순수 PG지만 단순화로 요구 제거) | 폐기 |
| journey-7~10·g1-order 수정분 | 15파일 약 +520 | – | 폐기 |
| `docs/backend/clock-inversion-design.md`, 실행 기록 11개 | +1,874 | – | 보존(브랜치) |
| `mig/20261219120000_t30_clock_inversion.sql` | +1,035 | – | 폐기 |
| 03~07 문서 소폭 수정(5파일 +23), `exp/b1-calendar/run.ps1`(+4) | 6파일 +27 | – | 폐기(브랜치 보존) |

(묶음 합: 13 + 12 + 15 + 15 + 12 + 1 + 6 = 74파일, 4,270 + 2,813 + 4,811 + 520 + 1,874 + 1,035 + 27 = +15,350줄. `git diff --numstat b1ebf18 yuno110/s8-g1-official-src`로 확인)

→ 2026-12-20 사용자 결정(단순화 C)으로 이미 "병합하지 않고 보존"이 정해져 있다(s8-simplify `concurrency-simplification.md:5`, 결정 8). **전환 여부와 무관하게 버려질 묶음**이라 전환의 추가 비용은 0이다.

**s8-simplify(미병합, 구현은 검증 전 일시 중지)**: 문서 24개 수정과 새 이관 686줄. 2026-12-20 13:11(+0900) 기준 WIP 커밋 48b5bb9("통과 확인 전, 일시 중지", 24파일)까지 main보다 9커밋 앞, 워크트리는 깨끗하다. 핵심인 "한 호출, 한 거래, 센터 행 잠금 + 다시 세기"는 순수 PG 설계라 **전환 뒤에도 그대로 쓴다.** 다만 이 브랜치가 고친 03~07 줄에 이번 전환 개정이 다시 겹치므로 순서를 정해야 한다(5절 D5).

### 2.4 설정·도구

| 경로 | 현재 | 처리 | 이유 |
|---|---|---|---|
| `supabase/config.jsonc` | 527줄. 노출 스키마 `["api"]`(16), `jwt_expiry` 3600(198), 갱신 토큰 회전·재사용 간격 10초(204-207), 비밀번호 최소 8(216), SMS `max_frequency` 60s(324)·`otp_expiry` 180(327)·`test_otp`(336) | **폐기** | 값은 Spring `application.yml`의 자체 인증 설정으로 옮긴다(OTP 180초, 재요청 60초, 비밀번호 규칙, 토큰 수명) |
| `supabase/types/database.types.ts` | 233줄. `supabase gen types` 출력 | **폐기** | OpenAPI에서 생성한 클라이언트 타입이 대신한다 |
| 루트 `package.json`·`package-lock.json` | Supabase CLI 3.6.0만(`package.json:7`) | **폐기 또는 재정의** | `terms-site/` 스크립트는 Node 내장 기능만 쓰는지 확인 필요(확인 못 함: 외부 의존 여부) |
| `supabase/README.md`, `supabase/.gitignore` | CLI 기본 안내 | 폐기 | – |
| `terms-site/` | W 원본·선택 함수·게시 도구 | 유지 | `scripts/verify.mjs`가 DB 대조에 `private.terms_for_check` 결과 JSON을 쓰는데, 이 함수는 순수 PG라 유지 가능 |
| `.github/` CI | 없음 | 새로 만듦 | 확인 못 함(저장소에 CI 설정 없음) |

---

## 3. 새로 만들어야 하는 것

난이도: **상**(보안·정확성 위험이 크고 설계·시험이 길다), **중**, **하**.

| 구성요소 | 대체 대상(Supabase 기능) | Spring/인프라 대체 | 범위 | 난이도 |
|---|---|---|---|---|
| **인증: OTP** | Auth `signInWithOtp`·`verifyOtp`(A1·A2, 07:114-115), Send SMS Hook(01:518) | OTP 생성(6자리, 서버 난수), **해시로 저장**, 유효 180초, 재요청 60초(01:484, 01:606), 시도 횟수 제한·잠금, 목적 구분(가입·찾기·번호 변경) | OTP 표, 발송·확인 API, 목적별 상태 | 상 |
| **인증: 남용 방지** | Auth 시간당 SMS 한도 30(config.jsonc:238), 미정 결정(01:590) | 번호별·IP별·전역 속도 제한(Bucket4j 또는 DB 계수), 필요 시 CAPTCHA, `is_registered`(01) 번호 열거 제한(06:26) | 정책·저장소·지표 | 상 |
| **인증: SMS 업체** | Twilio 등 기본 업체 또는 Hook(01:516-519), 미정(01:595) | 국내 SMS 업체 API 연동. **국내 발송은 발신번호 사전 등록이 필요**(확인 필요: 등록 절차·서류·기간). 개발용 가짜 발송기(테스트 번호 고정 인증번호, 01:530-534) | 업체 어댑터, 실패 재시도, 비용 지표 | 중(+외부 일정 위험) |
| **인증: 비밀번호** | Auth bcrypt 해시(01:490), 규칙 설정(01:485-486) | Spring Security `PasswordEncoder`(BCrypt 또는 Argon2), 규칙 검사(8자, 대소문자·숫자·특수문자, 허용 특수문자 목록 01:489), 로그인 실패 제한 | 가입·로그인·변경·찾기 | 중 |
| **인증: 토큰·세션** | Auth JWT(`jwt_expiry` 3600), 갱신 토큰 회전·재사용 간격(config.jsonc:198-207), `auth.sessions` + 세션 미러(29) | JWT 접근 토큰(서명 키 쌍, `sub`=U, `sid`=S), **DB 세션 표 + 갱신 토큰 표(해시 저장, 회전, 재사용 감지 시 세션 전체 폐기)**, 요청마다 세션 유효 검사(결정 3 유지), 기기별 다중 로그인(02:845) | 세션 수명주기 전체 | 상 |
| **인증: 최근 인증** | 토큰 amr의 방식별 시각(결정 4, `mig/20261217094606…:112-`) | 세션 표에 "마지막 OTP 확인 시각"·"마지막 비밀번호 확인 시각"을 두고 판정(가입 otp 10분, 탈퇴 password 5분) | 판정 함수 1~2개 | 하 |
| **인증: 종료·탈퇴** | E1~E5 Edge(07:148-153), Auth local logout, Auth 관리 삭제(S5, 07:354), 23503 정리 순서 문제 | 로그아웃 = 세션 폐기 + 기기 정리 한 거래(E1~E4의 "확인증으로 부재 확인" 절차는 Supabase 세션이 우리 DB 밖에 있어서 생긴 것이라 대부분 불필요, 추정). 탈퇴 = 한 거래로 계정·세션 삭제. 미완료 계정 정리도 자체 표 삭제 | 엔드포인트 2~3개, 작업 1개 | 중 |
| **인증: 관리자** | 운영자 대시보드 발급(01:513), 관리 표시 미러(30) | 아이디+비밀번호 로그인(AM1, U8), 관리자 계정 표, 앱 관리자의 비밀번호 초기화(AM11, U17), 자동 로그아웃(U16: 센터 관리자 약 8시간, 앱 관리자 약 1시간, `admin-web/screen-flows.md:81`) — 서버 세션의 마지막 활동 시각으로 판정 | 관리자 인증 흐름 | 중 |
| **API 계층** | PostgREST RPC `POST /rest/v1/rpc/{이름}`(07:17), 직접 표 조회 X1(07:18) | Spring MVC 컨트롤러 + 요청 검증(Bean Validation) + 공통 봉투 `{ok,data,error}`(07:26) 유지 + HTTP 상태 매핑(07:48, 07:74-82 제안 유지) | 아래 3.1 표 | 중(수는 많고 개별은 단순) |
| **권한** | RLS 정책 + `check_actor` + Data API 노출 제한 | Spring Security(인증 필터, 역할), 메서드 보안 `@PreAuthorize`(회원·센터 관리자·앱 관리자), 소유 검사는 DB의 `check_actor` 유지(권고) 또는 Java로 이전. DB 쪽 RLS 이중 방어는 선택(5절 D3) | 필터·역할 3종·센터 범위 검사 | 중 |
| **예약 작업** | pg_cron(01:197, 05:344): S2 마감 대기·수업 알림·만료 알림(한국 10시 + 13·16·19시 보완, journey-6 결정 U3)·소진 재계산, S3 알림·기기 정리, 결과 30일 정리(journey-5 결정 6), S5 미완료 정리 | `@Scheduled` + 다중 인스턴스 중복 방지(ShedLock 등) 또는 공급자 pg_cron 유지(5절 D11). 시간대는 Asia/Seoul 고정 | 작업 6~7개 | 중 |
| **외부 연동·푸시** | Edge S6~S8(claim·prepare·finish, 07:355-357) + pg_cron 5초 + pg_net으로 깨우기(journey-6 결정 U2) | Spring 발송 작업자: push_outbox(24)를 짧은 주기로 점유(`FOR UPDATE SKIP LOCKED`) → Expo Push API 호출(결정 U1 유지) → 결과 반영, 재시도 30초→2분→10분→1시간→6시간(결정 U5 유지), 영수증 확인 작업 | 작업자 1개, 업체 어댑터 | 중 |
| **푸시 수신 조회** | Edge E6·E7(07:268-269), S9 | 일반 GET 엔드포인트 2개 | 2개 | 하 |
| **비밀 관리** | Supabase 키(publishable·secret, 01:244-), Vault(탈퇴 복구 서명 키, 07:368), Functions 기본 비밀(07:364) | 클라우드 Secret Manager(공급자에 따름): DB 자격, JWT 서명 키, SMS 키, Expo 토큰. 탈퇴 복구 서명은 S1 제거(단순화 결정 5)로 불필요 | 키 4~5종, 교체 절차 | 중 |
| **마이그레이션 도구** | Supabase CLI `db reset`·`db push`(01:208-223) | Flyway. 기존 18개(+단순화 1개)를 Supabase 없는 **새 기준선 V1~Vn으로 다시 묶기** 권고(운영 데이터 없음). 소유자 역할 전환(`SET ROLE`)이 공급자의 관리자 역할로 되는지 확인 필요 | 기준선 작성·재적용 시험 | 중 |
| **로컬 환경** | Supabase CLI 로컬 스택(컨테이너 7개 이상, `g1-compose/README.md` 표) | Docker Compose: `postgres:17`(로컬·클라우드 17.12와 같은 주 버전, 01:577) 1개 + Spring `bootRun`, 가짜 SMS·푸시. 통합 시험은 Testcontainers. 메모리가 적게 든다(인계 메모의 메모리 부족 사례 참고, 추정) | compose 파일, 프로필 | 하 |
| **배포·모니터링** | Supabase 클라우드(무료→Pro $25, 01:276-278, 확인 필요) | 컨테이너 이미지 빌드, 관리형 컨테이너 서비스, DB 연결(Hikari, 공급자 커넥터·프록시), Flyway 적용 시점(기동 시 또는 별도 작업), Actuator·Micrometer, 로그 마스킹(06:350의 마스킹 목록 유지), 알림 경보, 관리자 웹 정적 호스팅과 CORS | 환경 2개(개발·운영) | 중 |
| **앱 쪽 API 클라이언트** | `@supabase/supabase-js` 2.120(01:99, 01:142), Auth 저장소·자동 갱신 | 두 앱 각자의 `api/` 모듈(01:343 규칙 2 유지): fetch 기반 클라이언트, **접근 토큰은 메모리, 갱신 토큰은 `expo-secure-store`**(01:581 미정 항목이 쉬워짐), 401 시 갱신을 한 번만 수행하는 인터셉터(동시 요청 직렬화), 갱신 실패 시 로그아웃, TanStack Query(01:154) 유지. 관리자 웹은 갱신 토큰 저장 방식(HttpOnly 쿠키 등) 결정 필요 | 두 앱 각 1모듈 | 중 |
| **API 계약·타입 생성** | `supabase gen types`(01:216) | springdoc-openapi로 OpenAPI 3 문서 생성 → OpenAPI Generator(typescript-fetch 등)로 두 앱 클라이언트·타입 생성, CI에서 계약 변경 검사 | 생성 파이프라인 | 하~중 |

### 3.1 API 계층 매핑 (07 문서에서 센 호출)

07의 호출 ID를 표 행에서 세었다(`grep "^| *(X|A|E|O|S|[0-9]{2})"`).

| 호출군 | 07 위치 | 수 | main 구현 | Spring 대체 |
|---|---|---|---|---|
| 번호 호출 01~54 | 3~7장 | 54 | 22개(01·02·03·04·05·06·09·13~18·22~25·28·32·35·36·45) | REST 엔드포인트 54개(예시 07:48: `GET /api/v1/centers/{centerId}/classes`, `POST /api/v1/bookings`, `POST /api/v1/bookings/{bookingId}/cancel`) |
| X 추가 호출 X1~X8 | 2·3·7장 | 8 | 6개(X3~X8) + X1 공개 표 | X1 → `GET /api/v1/app-versions/{platform}`. X7은 단순화(결정 6 "결과 바로 반환")로 없앨 수 있음(추정). X8 결과 조회는 유지 |
| A Auth 메서드 A1~A6 | 3장(07:114-119) | 6 | SDK라 구현 없음 | 자체 인증 엔드포인트 6개 내외: OTP 발송, OTP 확인(세션 발급), 비밀번호 로그인, 비밀번호 설정, 토큰 갱신·세션 확인, 번호 변경 |
| E Edge E1~E7 | 3·6장(07:148-153, 268-269) | 7 | 없음 | E1~E4 → 로그아웃 1~2개로 축소(추정), E5 → 탈퇴 실행, E6·E7 → 푸시 조회 2개 |
| W 약관 | 3장(07:98) | 1 | `terms-site/` 로컬 | 그대로(Supabase 밖) |
| O 운영 O1~O4 | 8장(07:346-349) | 4 | 함수 있음(journey2·4) | 관리 CLI 또는 앱 관리자 API(AM4·AM5·AM8·AM9로 일부 노출 요청됨) |
| S 서버 S1~S11 | 8장(07:350-360) | 11 | 일부 함수 | S1 폐기(단순화), S2·S3·S5 → 예약 작업, S4 → 탈퇴 서비스, S6~S8 → 발송 작업자, S9 → E6·E7, S10 → 로그아웃, S11("Spring 전용 진입점") → 이 전환 자체 |
| I 내부 I1~I6 | 8장(07:376-385) | 6 | 대부분 구현 | DB 함수로 유지(권고) 또는 Java 서비스 |
| 관리자 웹 추가 요청 | `docs/admin-web/backend-requests.md` 2.2·2.3절 | Y·TM 11 + AM 11 = 22 | 없음 | REST 22개 내외. AM1·AM2·AM7·AM11은 자체 인증과 직결 |

→ 앱이 부르는 업무 호출 **62개(01~54 + X1~X8)** 중 29개가 DB에 구현돼 있다. 인증·종료·푸시 대체 약 10개, 관리자 웹 추가 약 22개를 더하면 **Spring 엔드포인트 약 90개**(추정)다. 회원·관리자 구분: 회원 쪽 01~34·X1·X2·X7·X8, 관리자 쪽 35~54·X3~X6(24개), 26·27은 공용.

---

## 4. 기존 결정에 미치는 영향

분류: **폐기**(전제가 사라짐), **유지**(그대로), **재해석**(목적은 유지하고 구현을 바꿈).

### 4.1 auth-constraint-design 결정 1~7 (auth-constraint-design.md:18-24)

| 번호 | 결정 요지 | 분류 | 이유 |
|---|---|---|---|
| 1 | 매 요청 세션 확인을 세션 미러로(트리거 실패 위험 감수) | **폐기** | 세션이 우리 표에 있으니 미러가 필요 없다. 트리거 실패 위험도 사라진다 |
| 2 | BYPASSRLS 금지의 지정 경로 예외(auth 읽기 래퍼), 관리 표시 미러 | **폐기** | auth 스키마가 없다 |
| 3 | 모든 요청 세션 검사 유지(짧은 JWT + 민감 동작만 검사안 불채택) | **유지(재해석)** | 목적은 같다. 구현은 자체 세션 표 조회(색인 한 번). 성능 때문에 캐시를 쓸지는 D9 |
| 4 | 최근 인증 = amr 시각 기준, 가입 otp 10분, 탈퇴 password 5분 | **유지(재해석)** | 값은 유지. 근거를 JWT amr 대신 세션 표의 인증 시각으로 |
| 5 | 판정 래퍼 불리언 반환, 번호 동기화 트리거 `lock_timeout` 2초(넘으면 HTTP 500) | **폐기** | 번호 변경을 우리 API 한 거래로 처리하므로 트리거와 500 응답 처리(07:136)가 없다 |
| 6 | `auth.users` 행 대신 계정 advisory 잠금 + 잠금 뒤 재확인 | **재해석** | 계정 표를 우리가 가지므로 `SELECT … FOR UPDATE` 행 잠금으로 바꿀 수 있다. advisory 그대로 둬도 동작한다(D4) |
| 7 | R-FK 사실 → 대체안 1(31만 auth.users FK), 복원 방식 (나) | **폐기(복원은 재해석)** | 01·04가 우리 계정 표를 직접 참조한다. 복원 절차는 공급자 권한 모델에 따라 다시 정한다 |

8-8 이후 결정(auth-constraint-design.md:30-35): 문자 재요청 60초 → **유지**(자체 구현). Data API 노출 스키마 api만 → **폐기**. public 기본 권한 차이 → **폐기**. 노출된 개발 클라우드 비밀값 교체 보류 → **재해석**(Supabase 개발 프로젝트를 정리하거나 비밀을 교체, D16).

### 4.2 01 결정·미정 표 (01:573-608)

| 행 | 분류 | 비고 |
|---|---|---|
| 약관 공개 사이트 W 호스팅(01:601) | 유지 | 애초에 Supabase 밖 |
| 최근 인증 허용 시간(01:602) | 유지(재해석) | 4.1의 4 |
| auth 스키마 권한 제약 대응(01:603) | 폐기 | – |
| 8-8 클라우드 대조 뒤 정한 것(01:604: lock_timeout 2초, 복원 INHERIT) | 폐기 / 재해석 | – |
| 8-9 첫 마이그레이션에서 정한 것(01:605: SET은 배포 때만, 역할 이름, 31 FK) | 재해석 | 소유자 역할 분리와 "배포 때만 권한 전환" 원칙은 관리형 PG에도 쓸 수 있다. 공급자 관리자 역할이 superuser가 아닐 수 있어 같은 문제가 다시 생길 수 있음(확인 필요) |
| 인증번호 유효 180초·재요청 60초(01:606) | 유지 | 자체 구현 |
| 푸시 발송 방식(01:580, journey-6 결정 U1 Expo) | 유지 | – |
| 로그인 세션 저장 방식(01:581) | 재해석(쉬워짐) | 갱신 토큰만 보안 저장소에 |
| 관리자 웹 로그인 수단(01:585, 관리자 웹 결정 U8 아이디+비밀번호) | 유지 | Supabase Auth에서는 아이디 로그인을 지원하지 않아 우회가 필요했지만 자체 인증에서는 그대로 구현한다(Supabase Auth 지원 여부는 확인 필요) |
| 미완료 계정 정리(01:587) | 재해석 | Auth 관리 삭제 대신 자체 표 삭제 |
| 인증번호 남용 방지(01:590), 문자 발송 업체(01:595) | 미정 유지 | 중요도가 올라간다(D8·D10) |
| MFA 등록 끄기(01:592) | 폐기 | 해당 기능이 없다 |

01 8장 규칙(01:342-345): 1(핵심 동작은 DB 함수), 2(호출 코드를 한 곳에), 3(강제 업데이트)은 **유지**, 4(Supabase Auth 유지)는 **폐기**. 03 10장(03:614-633), 06 6절(06:349-352), 07 "Spring Boot 전환"(07:46-50)의 **혼합안(Supabase Auth 유지 + Spring 추가)은 폐기**하고 완전 전환으로 다시 쓴다.

### 4.3 06의 역할·SET 결정

| 결정 | 분류 | 비고 |
|---|---|---|
| 8-9 역할 표(06:51-67): `gym_deploy`, `gym_signup` | 재해석 | 소유자·실행 역할 분리 유지 |
| `gym_session_mirror`, `gym_admin_flag_mirror`, `gym_phone_sync` | 폐기 | – |
| `gym_incomplete_cleanup` | 재해석 | 자체 표 정리 작업의 소유자로 |
| 배포 거래의 SET 일시 허용(06:70-80, 사용자 결정 2026-12-17) | 재해석 | Flyway 마이그레이션에서도 같은 켜기→작업→끄기를 쓸 수 있다. 공급자에서 필요한지 먼저 확인 |
| 백업 복원 순서(06:83-98) | 재해석 | 공급자의 백업·PITR 기능과 소유자 보존 동작으로 다시 시험 |
| anon·authenticated·publishable key 전제(06:11, 06:42-48) | 폐기 | Spring 접속 역할 하나(또는 조합 역할)로 |

### 4.4 그 밖의 확정 결정

| 결정 | 출처 | 분류 |
|---|---|---|
| 실행 거래 `lock_timeout` 2초 | journey-5 결정 5(`evidence/2026-12-18-journey-5.md:50`) | 유지 |
| 요청 결과(25) 보관 30일 | journey-5 결정 6 | 유지 |
| 푸시 Expo(U1), 만료 알림 시각(U3), 신호 방식(U4), 재시도·점유 60초(U5) | journey-6(`evidence/2026-12-18-journey-6.md:65-69`) | 유지 |
| pg_cron 5초 + pg_net으로 발송 Edge 깨우기(U2) | journey-6:66 | 재해석(Spring 작업자 주기 폴링) |
| 동시성 단순화 결정 1~9(한 거래, 첫 동작 시각 t, 일시 오류 + 앱 재시도 2회, S1 서명 복구 제거, 결과 바로 반환, G1 보존, 조합 역할 (다)) | s8-simplify `concurrency-simplification.md` 10절(미병합) | 유지. 결정 9의 "조합 역할"은 Spring 접속 역할이 맡으면 자연스럽다(재해석) |
| 관리자 웹 결정 U6~U19(메뉴·아이디 로그인·자동 로그아웃·비밀번호 초기화 등) | `docs/admin-web/screen-flows.md` 2.1절 | 유지 |

---

## 5. 새로 정해야 할 결정

| 번호 | 쟁점 | 선택지 | 영향 | 권고안 |
|---|---|---|---|---|
| D1 | **업무 로직 위치** | (가) DB 함수(core·private) 유지, Spring은 인증·HTTP·작업자 / (나) Java로 전부 이전 / (다) (가)로 시작해 기능별 이전 | (가)는 검증된 잠금·재검사·원장 로직(journey 6~10)을 그대로 씀. (나)는 사용자에게 익숙하지만 업무 SQL 약 7,000줄(추정)과 시험을 다시 만들고 동시성을 다시 증명해야 함 | **(다)**. 1차는 (가). 단순 조회는 Java로 옮겨도 됨. 같은 업무를 두 구현이 동시에 쓰지 않는다(03:630의 원칙 유지) |
| D2 | **데이터 접근 기술** | JdbcTemplate/JdbcClient / jOOQ / MyBatis / JPA(Hibernate) | D1이 (가)면 함수 호출이 중심이라 JPA 이점이 작다. jOOQ는 타입 안전하지만 학습 비용 | (가)라면 **JdbcClient + 필요 시 jOOQ**. JPA는 Java 이전 기능에서만. **[결정 기록 주석]** 사용자는 **JPA(Hibernate)**를 골랐다. 1차의 DB 함수 호출은 네이티브 쿼리 등으로 처리하고, 함수 호출부에 JdbcClient를 함께 쓸지는 미정이다([결정 기록](spring-migration-decision.md) D2) |
| D3 | **RLS 이중 방어 유지** | (가) 유지: Spring 접속 역할은 private 진입점 EXECUTE만, 정책은 그대로 / (나) 제거: Spring 메서드 보안만 | (가)는 Spring 버그가 있어도 DB가 막음. 주체를 거래 설정값으로 넘기는 규약이 필요 | **(가)**. 정책 183개 중 182개가 이미 우리 역할 기준이라 비용이 거의 없음(X1 공개 정책 1개만 대상 역할 수정) |
| D4 | **동시성 처리** | (가) 센터 행 잠금 + 다시 세기 + 제약(단순화안) 유지, 계정은 advisory 유지 / (나) 계정은 행 잠금으로 / (다) Java 낙관적 잠금 | 초과 예약 없음·중복 효과 없음 요구(단순화 3요구) | **(가)**, 계정 잠금은 계정 표 행 잠금으로 바꾸는 것을 검토. **[결정 기록 주석]** 계정 단위 잠금은 **advisory 잠금 유지**로 확정했다([결정 기록](spring-migration-decision.md) D4) |
| D5 | **s8-simplify 브랜치 처리 순서** | (가) 단순화를 먼저 끝내고 main 병합 → 전환 문서 개정 / (나) 단순화 중단, 전환 설계에 흡수 | 단순화는 03~07 줄을 바꿨고 구현은 WIP 커밋 48b5bb9("통과 확인 전, 일시 중지")에서 멈춰 있음(2026-12-20 13:11 +0900 기준, 워크트리 깨끗함). 겹치는 개정 충돌 | **(가)**. 단순화는 전환과 독립이고 전환 뒤에도 필요. **[결정 기록 주석]** 확정은 (나) 쪽이다. 사용자가 2026-12-20 s8-simplify 작업을 중지했고, 브랜치는 병합하지 않고 보존한다. 단순화 결정 1~9만 근거로 Flyway 새 기준선을 처음부터 '한 호출 한 거래'로 쓴다([결정 기록](spring-migration-decision.md) D5) |
| D6 | **DB 공급자** | Cloud SQL / RDS / Neon / Supabase를 DB로만 | pg_cron·확장 지원, 관리자 역할 권한(SET ROLE·소유자 변경), 백업·PITR, 연결 풀, 위치(서울 리전), 비용 — 모두 확인 필요 | 앱 서버 호스팅(D7)과 같은 클라우드로 묶어 정함. 서울 리전과 PG 17 지원을 필수 조건으로. **[결정 기록 주석]** 보류. 후보 조사도 뒤로 미룬다([결정 기록](spring-migration-decision.md) D6) |
| D7 | **앱 서버 호스팅** | Cloud Run / Fly.io / App Runner 등 | 최소 인스턴스(콜드 스타트), 예약 작업 실행 보장, 비밀 관리, 비용(확인 필요) | 예약 작업이 있으므로 **최소 1개 인스턴스 상시** 가능한 곳. **[결정 기록 주석]** 보류([결정 기록](spring-migration-decision.md) D7) |
| D8 | **SMS 업체** | 국내 업체 / 해외 업체(Twilio 등) | 국내 수신 표시, 발신번호 등록, 건당 요금(01:595 미조사, 확인 필요) | 국내 업체. **발신번호 등록을 가장 먼저 시작**(외부 대기 시간 위험). **[결정 기록 주석]** 보류. 개발은 가짜 발송기로 하고 발신번호 등록도 뒤로 미룬다([결정 기록](spring-migration-decision.md) D8) |
| D9 | **토큰 수명·저장** | 접근 토큰 5~15분 / 60분(현 `jwt_expiry` 3600), 갱신 토큰 30~90일, 회전·재사용 감지, 요청마다 세션 표 조회 여부 | 짧을수록 탈취 피해가 작고 갱신 호출이 늘어남. 결정 3(매 요청 세션 검사)을 유지하면 접근 토큰이 길어도 즉시 차단 가능 | 접근 15분 + 매 요청 세션 검사, 갱신 30일 회전·재사용 시 세션 폐기(추정 권고, 운영 시험 후 조정) |
| D10 | **OTP 남용 방지** | 번호·IP 속도 제한만 / + CAPTCHA / + 기기 검증 | 문자 비용·번호 열거 | 속도 제한 + 일일 상한 + 이상 지표로 시작, CAPTCHA는 지표를 보고 |
| D11 | **예약 작업 실행 위치** | Spring `@Scheduled` + ShedLock / 공급자 pg_cron 유지 | pg_cron은 공급자 지원 여부에 묶임. Spring은 배포·인스턴스 수에 묶임 | **Spring**(외부 호출이 있는 발송은 어차피 Spring). DB 안 정리 작업만 pg_cron으로 둘지는 D6 뒤 |
| D12 | **API 규약** | 봉투 `{ok,data,error}` 유지 + HTTP 상태 병행(07:48 제안) / 순수 HTTP 상태 + Problem Details | 회원 앱 문서·상태 표가 봉투·오류 코드를 전제 | **봉투와 오류 코드 유지**, HTTP 상태는 07:74-82 매핑 |
| D13 | **Spring Boot 버전** | 3.x(가정) / 4.x(01:347 "4.2.0 최신") | 지원 기간, 라이브러리 호환(springdoc 등, 확인 필요) | 시작 시점의 최신 안정판 + springdoc 호환을 확인해 정함 |
| D14 | **저장소 구조·빌드** | `backend/` 폴더 추가(모노레포) / 별도 저장소, Gradle / Maven | 01:38-57 저장소 구조, 문서 줄 번호 근거 체계 유지 | 같은 저장소의 `backend/`, Gradle |
| D15 | **Flyway 기준선** | (가) 기존 마이그레이션에서 Supabase 부분을 뺀 새 V1~Vn / (나) 18개를 하나씩 옮김 | 운영 데이터가 없어 (가)가 깔끔. 이력(실행 기록의 이관 이름 인용)은 끊김 | **(가)**, 옛 이관 이름과의 대응표를 남김 |
| D16 | **Supabase 개발 클라우드 정리** | 삭제 / DB만 계속 사용(공급자 후보) / 보존 | 8-8 중 노출된 비밀값(08:69) | 공급자 결정(D6) 뒤 삭제 또는 비밀 교체. **[결정 기록 주석]** D6 뒤로 보류([결정 기록](spring-migration-decision.md) D16) |
| D17 | **관리자 인증 분리** | 회원과 같은 토큰 체계 + 역할 / 별도 발급자·대상(audience) | 관리자 웹은 브라우저라 토큰 저장 위협이 다름(갱신 토큰 HttpOnly 쿠키 검토) | 같은 체계 + 별도 대상 값 + 관리자 웹은 쿠키 저장 검토 |

---

## 6. 작업 순서 제안

기존 로드맵 번호와의 관계: **8단계를 "Spring Boot와 백엔드"로 다시 정의**한다(roadmap.md:16). 이미 끝난 9단계(디자인)는 그대로. 10단계(앱 초기 구축)는 아래 6-7 계약 안정 뒤 시작한다(roadmap.md:18 조건과 같다). 관리자 웹 백엔드는 인계 메모의 "8b" 구상과 같이 6-6으로 둔다. 13·14단계는 그대로.

> **[결정 기록 주석]** 확정된 순서는 이 표와 다르다. 사용자 우선순위는 "로컬에서 띄워 화면·여러 시험을 빨리 진행하는 것"이다. 순서는 결정 기록 → 설계 문서 개정 → 로컬 Spring 골격(Docker Compose PG 17 + Flyway 새 기준선 + 인증) → 첫 업무 흐름 → 계약 고정(10단계 시작 조건)이고, 배포(6-9)·SMS 업체·클라우드는 뒤로 미룬다. 6-1의 s8-simplify 병합은 하지 않는다(D5). 확정 순서는 [결정 기록](spring-migration-decision.md) 5절.

| 순서 | 내용 | 산출물 | 완료 기준 |
|---|---|---|---|
| 6-0 | 결정 확정 | D1·D3·D5·D6·D7·D8·D13·D15 우선 결정 기록 | 사용자 확정 기록. SMS 발신번호 등록 신청 시작(외부 일정) |
| 6-1 | 진행 중 작업 정리 | s8-simplify 구현·검증·main 병합(D5 (가)), G1 브랜치 보존 확인 | 단순화 검증 통과 후 main 병합, 원격 대조 |
| 6-2 | 문서 개정 | 01(6·8·9장), 03(1·10장), 04(29~31·새 인증 표), 05(3·8·9장), 06(1·2·6장), 07(1·3·8장), local-setup 재작성, 08단계 계획 재작성, roadmap, auth-constraint-design에 "폐기·보존" 표시 | 독립 검증 통과. 관리자 웹 문서의 줄 번호 근거가 깨지는 곳 목록을 관리자 웹 트랙에 전달 |
| 6-3 | 골격 | `backend/` Spring 프로젝트, Docker Compose PG 17, Flyway 새 기준선(업무 표·함수·정책, Supabase 부분 제외), Testcontainers, CI(빌드·시험), Actuator | 빈 환경에서 `compose up` → Flyway 적용 → 헬스 체크 성공, 기존 업무 함수의 SQL 회귀(journey 6~10 검사 중 옮긴 것) 통과 |
| 6-4 | 인증 | OTP·비밀번호·JWT·갱신 토큰·세션·최근 인증·로그아웃·탈퇴, 가짜 SMS, 속도 제한, `request_actor` 재작성 | T01 가입 분기(08:79-84의 초기 항목: 만 14세 경계, 중복 가입, 미완료 차단), 토큰 재사용 감지, 세션 폐기 즉시 거절, OTP 시도 제한 시험 통과 |
| 6-5 | 첫 업무 흐름 | 01~06·09·13~18·22~25·28·32·35·36·45·X1·X3~X8을 REST로(이미 DB에 있는 29개부터) | 08단계 "같은 예시를 앱까지"(08:86-92)의 순차 취소·승격, 동시 예약 T06(한 명만 확정)을 HTTP로 재현 |
| 6-6 | 나머지 회원·관리자 API | 남은 33개 업무 호출, 관리자 웹 추가 요청 22개(AM1~AM11 포함) | 07 검증표(07:461-)와 backend-requests.md 질문 답 기록 |
| 6-7 | 계약 고정 | springdoc OpenAPI, 클라이언트 생성 파이프라인 | 생성된 클라이언트로 두 앱 시험 호출 성공 → **10단계 시작 조건** |
| 6-8 | 알림·예약 작업 | 발송 작업자(Expo), S2·S3·S5 작업, 결과 30일 정리 | 발송 대기 중복 0건, 재시도 단계, 작업 다중 인스턴스 중복 실행 0건 |
| 6-9 | 개발 클라우드 배포 | 컨테이너 서비스·관리형 PG·비밀·로그·경보 | 배포본에서 6-4·6-5 시험 재실행, 복원 시험 |

---

## 7. 위험·미확인 사항, 추정과 실측 구분

### 7.1 위험

1. **인증 보안 책임이 우리에게 온다.** OTP 무차별 대입, 토큰 탈취·재사용, 번호 열거, 비밀번호 저장을 직접 설계·시험해야 한다. Supabase Auth가 대신하던 부분이다.
2. **SMS 발신번호 등록 등 외부 일정.** 업체 계약·발신번호 등록이 늦으면 실제 번호 시험(08:11)이 막힌다(확인 필요).
3. **재검증 범위.** Supabase에서 얻은 측정(lock_timeout, 풀 동작, 복원)은 새 공급자에서 다시 해야 한다. 공급자의 관리자 역할도 superuser가 아닐 수 있어 소유자·복원 문제가 다른 모습으로 다시 나올 수 있다(확인 필요).
4. **진행 중인 작업과 겹침.** s8-simplify는 구현이 검증 전 일시 중지 상태(WIP 커밋 48b5bb9, main보다 9커밋 앞, 2026-12-20 13:11 +0900 기준)이고 같은 문서를 고친다. 순서를 어기면 충돌한다.
5. **관리자 웹 문서의 근거 줄 번호.** 관리자 웹 문서는 `07:294` 같은 줄 번호를 근거로 쓴다(`docs/admin-web/backend-requests.md` 1.2절). 07을 다시 쓰면 대량으로 어긋난다.
6. **DB 함수 + Java 혼합 디버깅.** D1 (다)를 고르면 한동안 두 언어로 업무를 본다. 사용자의 PL/pgSQL 이해 부담이 남는다.
7. **장점 쪽 위험 감소**: Supabase 관리 스키마 제약(auth 권한, R-FK, SET·INHERIT, 미러 트리거 실패 위험), PostgREST 스키마 캐시·오류 처리(07:86), supabase-js 내부 동작 의존(07:133), 로컬 스택 메모리 부담이 사라진다.

### 7.2 미확인

- 공급자별 pg_cron·확장·관리자 역할 권한·서울 리전·가격: 확인 필요.
- 국내 SMS 업체 요금·발신번호 등록 절차: 확인 필요.
- Supabase Auth가 아이디(이메일 아닌) 로그인을 지원하는지: 확인 필요(관리자 웹 U8 구현 비교용).
- `terms-site/` 스크립트의 외부 npm 의존 유무: 확인 못 함(루트 package.json에는 CLI만 있음).
- s8-simplify WIP 커밋 48b5bb9(24파일)의 내용: 읽지 않음(커밋 목록과 변경 파일 수만 확인. 워크트리는 2026-12-20 13:11 +0900 기준 깨끗함).
- 회원 앱 문서의 실제 수정 줄 수: 호출 ID 참조 횟수만 셈. 줄 단위 영향은 추정.

### 7.3 실측과 추정

| 구분 | 항목 |
|---|---|
| **실측**(명령으로 셈) | 브랜치 관계·커밋 수, 마이그레이션 18개 8,047줄과 파일별 표·함수·정책·트리거 수, 고유 함수 147(api 28·core 25·private 94), 표 33, 정책 대상 역할(182개 `gym_*`, 1개 `anon`·`authenticated`; `gym_command_exec` 51·`gym_notify` 13), `anon/authenticated` GRANT 38줄, 첫 마이그레이션 절 경계, 실험 묶음별 파일·줄·결합 파일 수, G1 브랜치 74파일 +15,350줄과 묶음별 수, s8-simplify 차이(문서 24, 이관 686줄, main보다 9커밋 앞, WIP 커밋 48b5bb9 24파일, 워크트리 깨끗함), 문서 줄 수와 Supabase 언급 횟수, 로컬 브랜치 141개, 업무 표 29개(33 − 미러 2 − 31 − 27), 07 호출 ID 수(01~54, X8, A6, E7, O4, S11, I6), 구현된 호출 29개 |
| **추정** | 첫 마이그레이션의 순수 PG 약 170줄 / 폐기 약 300줄의 경계 일부(1·2·9절 안 배분), 이후 마이그레이션의 auth 결합 약 140줄(1.3절 grep 패턴의 일치 줄 합 139 기준이라 실제 수정 줄과 다를 수 있음), 업무 SQL 약 7,000줄, 문서별 영향 줄 수, Spring 엔드포인트 약 90개, E1~E4 축소 가능성, X7 제거 가능성, 역할 약 32개, D9 권고 수치 |
