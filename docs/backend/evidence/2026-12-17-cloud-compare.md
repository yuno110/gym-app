# 2026-12-17 · 개발 클라우드 프로젝트 생성과 로컬 대조 (8-8)

[기록 목록](README.md) · [로컬 준비](../local-setup.md) · [8단계 작업 순서](../../plan/stages/08-backend.md#auth-constraint-follow-up) · [auth 제약 설계 결정](../auth-constraint-design.md#decision) · [06 역할과 권한](../06-security.md) · [01 로그인 방식](../../foundation/01-tech-stack.md#9-로그인-방식) · [8-6·8-7 기록](2026-12-17-privileges-auth.md)

| 항목 | 값 |
|---|---|
| 실행일 | 2026-12-17 |
| 기준 커밋 | `fdfbf73` (main, 원격 main과 같음을 시작 때 확인) |
| 작업 브랜치 | `feature/backend-cloud-compare` (`fdfbf73`에서 생성) |
| 실행 위치 | 8단계 로컬 Supabase 전용 작업 공간 한 곳 |
| 개발 클라우드 | 무료 조직 `gym-app` 안의 프로젝트 `gym-app-dev`, Free 플랜, 지역 Northeast Asia (Seoul) `ap-northeast-2`, Nano, Postgres 기본형. 프로젝트 ref는 `kizl…`(앞 4자만) |
| 엔진(양쪽 같음) | PostgreSQL 17.12, Auth v2.199.0, auth 스키마 마이그레이션 최대 `20261116120000`(85건) |
| 로컬 | CLI 3.6.0(`.\node_modules\.bin\supabase.cmd`), 이 작업 공간에서만 `start`·`stop` |
| 보완 실행 | 같은 날 `31678e5` 위에서 검증 지적을 보완(덤프·복원 시험 추가, 문자 재요청 간격·노출 스키마 힌트 판정 추가)하고 전체를 다시 실행 |
| 스크립트 | `supabase/experiments/8-8-cloud/` (마이그레이션 아님. 같은 스크립트를 `-Target local`·`-Target cloud`로 실행, 시작·끝에 정리). `run.ps1`(대조 전체), `8-8-dump.ps1`(덤프·복원) |
| 결론 | 보완 뒤 최종 실행에서 `run.ps1`은 로컬 SQL 30건·HTTP/값 51건, 클라우드 SQL 30건·HTTP/값 55건, `8-8-dump.ps1`은 로컬 8건·클라우드 5건이 모두 기대와 같음. 8-8 항목 1~9 중 대부분이 양쪽에서 통과했고, 미입증은 Auth 자체 세션 정리, 비밀번호 찾기 경로, MFA 요소가 있는 계정의 래퍼 판정, Edge 전용 연결이다(7절). R-FK는 "배포 역할이 직접 만들 수 없음"이 사실로 확인됐고, `postgres`가 만든 뒤 소유자를 바꾸는 방안과 대체안 1이 모두 런타임까지 동작했다(4절). 덤프·복원에서는 두 방안의 차이가 없었고, `postgres`로 복원하면 배포 역할 소유 표 전체가 소유자를 잃었다. 스키마·권한을 먼저 만들고 `postgres`가 배포 역할을 INHERIT TRUE로 가질 때만 보존됐다(4.3). 클라우드 설정 차이 3건(노출 스키마, 문자 재요청 간격, public 기본 권한)은 6절, 사용자 결정 6건은 9절에 있다 |

모든 시험은 폐기 가능한 시험 객체(`gt88_*` 스키마·역할, auth 표의 `gt88_*` 트리거)와 시험 계정(시험 번호 2개, 가짜 번호 2개)으로 했고, 실행기 끝에서 지웠다(10절). 판정 표기는 [8-6·8-7 기록](2026-12-17-privileges-auth.md)과 같다. SQL은 SQLSTATE와 메시지 요지, HTTP는 상태 코드와 오류 코드를 정확히 대조했다.

## 1. 시작 상태

| 항목 | 결과 |
|---|---|
| 시작 HEAD·브랜치 | `a868b36`, `feature/backend-auth-rls-tests`, 작업 트리 깨끗함 |
| 원격 main | `git fetch origin` 뒤 `git ls-remote origin refs/heads/main` = `fdfbf73` (배정과 일치) |
| 작업 브랜치 | `fdfbf73`에서 `feature/backend-cloud-compare` 생성 |
| 비밀값 보관 | 작업 공간 루트 `.env.cloud`(`.gitignore`의 `.env.*`로 무시됨을 `git check-ignore -v`로 확인). DB 비밀번호와 secret 키는 사용자가 직접 넣었다 |

## 2. 개발 프로젝트 생성과 Auth 설정

Chrome에서 이미 로그인돼 있던 사용자 계정으로 진행했다(사용자가 본인 계정임을 확인). 결제 수단·유료 플랜·애드온은 건드리지 않았다.

1. 조직이 없어 무료 조직 `gym-app`(Free)을 먼저 만들고, 그 안에 프로젝트를 만들었다.
2. 프로젝트 생성 양식: Data API 켬, "새 표에 API 권한 자동 부여" 끔, "새 표에 RLS 자동 적용" 끔(모두 기본값 그대로).
3. DB 비밀번호는 대시보드의 생성 버튼 값으로 만들었다. 브라우저 확장이 그 값을 가려 에이전트가 읽을 수 없었고, 에이전트는 비밀번호 입력란에 값을 직접 넣지 않는다. 그래서 사용자가 비밀번호를 재설정하고 `.env.cloud`에 넣었다. secret 키도 사용자가 넣었다.

### 2.1 Auth 설정 대조 (기준: [01 9장](../../foundation/01-tech-stack.md#9-로그인-방식), [로컬 준비](../local-setup.md))

| 항목 | 문서 기준 | 개발 클라우드(설정 후) | 로컬 실효값([8-7 4.1](2026-12-17-privileges-auth.md)) | 판정 |
|---|---|---|---|---|
| 전체 가입 허용 | 켬 | 켬(`disable_signup=false`) | 켬 | 일치 |
| Email 공급자 | 끔 | 끔(`external.email=false`) | 끔 | 일치 |
| Phone 공급자 | 켬 | 켬. SMS 공급자 Twilio에 가짜 값 `placeholder`(실제 자격 아님) | 켬, 가짜 Twilio 값 | 일치 |
| 번호 확인(enable_confirmations) | 켬 | 켬(`phone_autoconfirm=false`) | 켬 | 일치 |
| 시험 번호 | 클라우드는 만료가 있는 시험 번호만 | 시험 번호 2개와 고정 코드, 유효 기한 2026-12-31 | config의 시험 번호 1개 | 일치(값은 기록하지 않음) |
| OTP 자릿수 | 6 | 6 | 6 | 일치 |
| OTP 유효 시간 | 서버 기본 60초, 앱 표시와 맞춤 | 60초(대시보드 값) | 6000초(CLI 고정값) | 차이 유지(8-7 4.6과 같음) |
| 문자 재요청 간격 | 60초("클라우드 기본 60초") | **실측 5초**(같은 시험 번호에 즉시 재요청 시 "after 4 seconds", 2초 뒤 "after 2 seconds", 7초 뒤 200). 보완 재실행(`run.ps1` `Q01`~`Q04`)도 같음. 대시보드 Auth 화면에서 이 항목을 찾지 못함 | 60초(즉시 재요청 시 "after 59 seconds", 2초 뒤 "after 57 seconds", 58초 대기 뒤 200) | **차이 → 6절, 9절 결정 3** |
| 문자 발송 한도 | 시간당 30건(기본) | 30/h | 30/h | 일치 |
| 로그인·가입 한도, OTP 검증 한도 | - | 각각 5분당 30건, 토큰 갱신 5분당 150건 | - | 기록 |
| MFA 등록(TOTP) | 끔 | 생성 시 Enabled였고 Disabled로 저장 | 끔 | 일치(설정 후) |
| MFA 등록(Phone) | 끔 | Disabled(Pro 전용 항목이라 변경 불가) | 끔 | 일치 |
| AAL1 세션 기간 제한(Enhanced MFA Security) | 문서에 없음 | 켜짐(기본값, 변경 안 함) | 미확인 | 기록. MFA 요소가 없는 계정에는 영향 없을 것으로 보이나 미확인 |
| 비밀번호 최소 길이 | 8 | 6 → 8 | 8 | 일치(설정 후) |
| 비밀번호 필수 문자 | 소·대문자·숫자·특수문자 | "Lowercase, uppercase letters, digits and symbols" | 같음 | 일치(설정 후) |
| 비밀번호 변경 시 현재 비밀번호 요구 | 켬 | 끔 → 켬 | 켬 | 일치(설정 후) |
| 유출 비밀번호 차단 | Pro부터 | 끔(Pro 전용) | - | 일치 |
| JWT 유효 시간·갱신 토큰 회전 | - | 3600초, 재사용 감지 켬(재사용 간격 10초) | 3600, 켬 | 일치 |
| 세션 시간 제한·비활성 제한 | 쓰지 않음(01: 쓰면 검사 함수도 같은 조건) | 0(Pro 전용 항목) | 0 | 일치 |
| 익명 로그인·수동 연결·Captcha | - | 모두 끔 | - | 기록 |

## 3. 카탈로그 대조

같은 `8-8-catalog.sql`을 `postgres`로 양쪽에 실행했다.

| 항목 | 로컬 | 클라우드 | 판정 |
|---|---|---|---|
| `SHOW server_version` | 17.12 | 17.12 | 일치 |
| `postgres` 속성 | superuser 아님, BYPASSRLS, CREATEROLE, CREATEDB, LOGIN | 같음 | 일치 |
| `postgres`가 구성원인 역할 | anon·authenticated·authenticator·service_role·pg_read_all_data 등(ADMIN), supabase_privileged_role, **supabase_functions_admin** | supabase_functions_admin만 없음(그 역할·`supabase_functions` 스키마·`_realtime` 스키마가 클라우드에 없음) | 차이(우리 설계와 무관) |
| `postgres` 기본 search_path | `"$user", public, extensions` | `public, extensions` | 차이(스크립트는 모두 스키마를 명시) |
| `postgres` 세션 statement_timeout | 0 | 2min | 차이. 긴 관리 작업·초기 적재는 클라우드에서 2분 안에 끝나야 함 |
| 역할 설정 | anon 3s, authenticated 8s, authenticator 8s·lock_timeout 8s·supautils 미리 적재, supabase_auth_admin `search_path=auth`·idle_in_transaction 60s | 같음 | 일치. supabase_auth_admin에 `session_replication_role` 설정 없음 |
| auth 스키마 | 소유자 supabase_admin, `postgres`는 USAGE(GRANT OPTION 없음) | 같음 | 일치 |
| auth 주요 표 8개(users·sessions·identities·refresh_tokens·mfa_*·one_time_tokens) | 소유자 supabase_auth_admin, RLS 켬·FORCE 끔·정책 0, `postgres` 권한 DELETE·INSERT·MAINTAIN·REFERENCES·SELECT(GRANT OPTION)·TRIGGER·TRUNCATE·UPDATE | 같음 | 일치 |
| auth.users 열 | `raw_app_meta_data`(jsonb), phone, phone_confirmed_at, phone_change, deleted_at 등 존재 | 같음 | 일치 |
| auth.users.phone 유니크 | `users_phone_key` UNIQUE btree (phone) | 같음 | 일치 |
| auth.users를 참조하는 FK | sessions·identities·mfa_factors 등 CASCADE, scim_users SET NULL | 같음 | 일치 |
| MFA·amr 원천 표 | `auth.mfa_factors`(user_id, factor_type, status …), `auth.mfa_amr_claims`(session_id, authentication_method …) | 같음 | 일치 |
| auth 표의 기존 사용자 트리거 | 없음 | 없음 | 일치 |
| `pg_advisory_xact_lock(bigint)` 실행 권한 | 기본(PUBLIC EXECUTE) | 같음 | 일치 |
| public 기본 권한(`postgres`가 만드는 표) | anon·authenticated·service_role에 `arwdDxtm`, 시퀀스 `rwU`, 함수 `X` | anon·authenticated·service_role에 `Dxtm`만, 시퀀스·함수 부여 없음 | **차이 → 6절**(생성 양식의 "새 표에 API 권한 자동 부여" 끔 효과로 보임) |
| 이벤트 트리거 | pgrst·pg_graphql·pg_net·pg_cron 관련 6개(supabase_admin 소유) | 같음 | 일치 |
| Data API 노출 스키마 | config `["api"]`(api 스키마가 아직 없어 REST 503 `PGRST002`, 8-6 기록과 같음) | 없는 스키마 요청에 406 `PGRST106`, 힌트 "Only the following schemas are exposed: public, graphql_public" | **차이 → 6절** |

## 4. 8-8 항목별 결과

항목 번호는 [8단계 작업 순서](../../plan/stages/08-backend.md#auth-constraint-follow-up)의 8-8 목록(= [결정 문서 4.4](../auth-constraint-design.md#next-steps))이다. "양쪽"은 로컬과 클라우드에서 같은 결과라는 뜻이다.

| 번호 | 확인 | 시험 ID | 결과(양쪽) | 판정 |
|---|---|---|---|---|
| 1 | `postgres` 소유 SECURITY DEFINER 래퍼(정적 SQL, `search_path=''`, PUBLIC EXECUTE 회수)의 auth.users·auth.sessions·MFA 판정과 원천 표 이름 | W01·W02·W03 | EXECUTE 받은 NOBYPASSRLS 역할이 호출하면 실제 계정·세션으로 B 존재 true, B의 S·B true, B의 S·A false, MFA 요소 false, B 세션의 amr `otp` true, A 존재 true. 받지 않은 역할은 `42501 permission denied for function`. 원천 표는 `auth.mfa_factors`·`auth.mfa_amr_claims`(열 `authentication_method`, OTP 가입 세션 값 `otp`, 토큰 amr과 같음) | 통과. MFA 요소가 **있는** 계정의 true 판정은 MFA 등록을 꺼서 미입증 |
| 2 | 우리 역할에 auth 스키마 USAGE 부여가 효과 없는지 | A01·A02 | 경고 `01007 no privileges were granted for "auth"`, 부여 뒤에도 USAGE false | 통과(효과 없음) |
| 3 | `postgres`의 auth.users·auth.sessions 트리거 설치 | A03·T01·T02, D01~D03 | 우리 역할에 TRIGGER 부여는 `01007`(설치자 분리 불가). `postgres`가 auth.sessions AFTER INSERT·DELETE·TRUNCATE, auth.users AFTER INSERT·UPDATE(WHEN)·UPDATE·DELETE·번호 동기화 8개를 설치. 실행 함수 소유자가 설치자에게 EXECUTE를 준 뒤 설치(8-7 O02와 같음). **`postgres`는 표 소유자가 아닌데도 자기가 만든 auth 표 트리거를 `DROP TRIGGER`로 지울 수 있었고**, 트리거 함수 `DROP FUNCTION … CASCADE`로도 지워졌다 | 통과 |
| 4 | 세션 미러: 로그인·로그아웃·비밀번호 변경·계정 삭제·Auth 자체 정리 때 트리거 실행, TRUNCATE·`session_replication_role`, 로그인 지연, 트리거 실패 시 Auth 응답, 초기 적재 | S01~S12, G03·G04, F01~F03, D03, T01·T03·T04 | 아래 4.1 | 통과(로그인·OTP 가입·로그아웃 local/global·비밀번호 변경·관리 API 계정 삭제·초기 적재·실패 응답). **미입증**: Auth 자체 세션 정리(만료·시간 제한), 비밀번호 찾기 경로 |
| 5 | auth.users.phone 유니크 인덱스 존재, 확정 번호 변경 시 FOR UPDATE·KEY SHARE 대기 | P01(SQL), P06·P06b | 유니크 인덱스 있음. FK 행 쓰기(KEY SHARE)를 쥔 거래가 있으면 Auth의 확정 번호 변경이 그 거래 종료까지 기다렸고, 해제 뒤 번호 UPDATE까지 DB 시계로 로컬 4ms·클라우드 10ms. 번호 변경 없이 같은 사용자가 로그인만 하면 대기 없음(로그인 UPDATE가 해제보다 로컬 1984ms·클라우드 3319ms 먼저 끝남) | 통과. 아래 4.2의 "대기열" 사실 참고 |
| 6 | 최소 권한 트리거 소유자의 `pg_advisory_xact_lock` | L01·L02, P02·P05 | NOLOGIN·NOBYPASSRLS `gt88_sync`가 EXECUTE 권한 있음, 직접 실행 허용. Auth 거래 안의 트리거(소유자 `gt88_sync`)에서도 실행됐다(대기 없을 때 1~4ms) | 통과 |
| 7 | 트리거가 계정 advisory에서 기다릴 때 Auth 응답 지연·시간 초과(탈퇴 거래가 U를 쥔 동안의 번호 변경) | P03~P05b, P07·P08 | 아래 4.2 | 통과(측정값 확보, `lock_timeout` 값 결정은 사용자 몫) |
| 8 | R-FK(생성 후 소유자 변경 방안의 FK 유지·재검증·덤프 복원 포함) | R01~R08, D01·D04, X1~X8 | 아래 4.3 | R-FK 사실 확인. 대안 두 가지 모두 런타임 동작. 덤프·복원은 두 방안 같은 결과이며 보존에 조건이 있음 |
| 9 | 관리 표시 미러: app_metadata 실제 열, `WHEN` 조건, 로그인 시 app_metadata 갱신 빈도 | 카탈로그, S03, A01~A07 | 열은 `auth.users.raw_app_meta_data`(jsonb). `WHEN (old.raw_app_meta_data -> 'gym_admin' IS DISTINCT FROM new.raw_app_meta_data -> 'gym_admin')`인 `AFTER UPDATE OF raw_app_meta_data` 트리거는 관리 표시 키를 켜고 끌 때 각 1회 실행, 다른 키만 바꾸면 0회(그때 app_metadata 자체는 바뀜). 비밀번호 로그인 5회(A)·1회(B)에서 auth.users UPDATE는 로그인마다 1회였지만 app_metadata 변경은 0회(바뀐 것은 last_sign_in_at). 관리 API의 app_metadata 갱신은 기존 키(provider 등)를 지우지 않고 병합 | 통과 |

08-backend 10줄의 대조 항목 중 "역할 생성·전환"은 클라우드에서도 `postgres`가 NOLOGIN 역할을 만들고 `SET ROLE`로 전환해 객체를 만들 수 있었다(8-8-setup 전체). BYPASSRLS NOLOGIN 역할 생성(차선 ①의 전제)도 양쪽에서 허용(A05). "Edge 전용 연결"은 함수 배포를 하지 않아 미시험이다(7절).

### 4.1 세션 미러 (항목 4)

시험 구성: 세션 미러 표(29 대역)와 관리 표시 미러 표(30 대역)는 배포 역할 대역 `gt88_deploy` 소유, ENABLE·FORCE RLS. 미러 트리거 실행 소유자 `gt88_mirror`(NOLOGIN·NOBYPASSRLS)에게는 [04 29·30 처리](../04-table-specification.md#s29) 문단의 최소 권한(INSERT·DELETE, 조건 열 SELECT, INSERT WITH CHECK·DELETE USING·SELECT USING 정책)만 줬다. 트리거 함수는 OLD/NEW만 쓴다.

| 동작 | 결과(로컬 / 클라우드) | 판정 |
|---|---|---|
| 초기 적재 | 한 거래에서 미러 표 잠금 → 트리거 8개 설치 → `postgres`가 `auth.sessions`를 미러 표에 복사. 미리 살아 있던 세션 1개 포함 누락 0(T03·T04) | 통과 |
| 비밀번호 로그인 5회 | sess_ins 5회, 누락 0 | 통과 |
| OTP 가입(A1·A2, 시험 번호) | users_ins 1회·sess_ins 1회, 누락 0 | 통과 |
| 로그아웃 local | sess_del 1회, 누락 0 | 통과 |
| 비밀번호 변경(현재 비밀번호 포함) | 세션 5 → 1, 지워진 4개마다 sess_del 4회, 누락 0 | 통과 |
| 로그아웃 global | 남은 세션 1개 삭제, sess_del 1회, 세션·미러 모두 0 | 통과 |
| 관리 API 계정 삭제 | users_del 1회, 연쇄 삭제된 세션마다 sess_del(삭제 전 세션 수와 같음), 미러 행 0 | 통과 |
| TRUNCATE | 전체 실행 동안 auth.sessions TRUNCATE 트리거 0회 | 관찰 범위에서 사용 없음 |
| `session_replication_role` | supabase_auth_admin 역할 설정에 없음. 위 모든 동작에서 트리거가 빠짐없이 실행됨 | 관찰 범위에서 replica 사용 없음 |
| 트리거 실패 시 Auth 응답 | 세션 INSERT 트리거가 예외를 내면 로그인이 **HTTP 500, 오류 코드 `P0001`(트리거 예외의 SQLSTATE)** 로 실패하고, 응답 본문(`code`, `message`)에 **트리거 예외 문구가 그대로 담겼다**. 세션은 생기지 않음(롤백). 플래그를 끄면 바로 200 | 통과. 트리거 예외 문구에 민감 정보를 넣으면 안 됨(8절) |
| 로그인 지연(비밀번호 로그인, 각 5회 중앙값) | 로컬 트리거 없음 64ms → 있음 66ms. 클라우드 1차 149 → 162ms, 2차 148 → 149ms | 차이는 측정 잡음 수준 |
| Auth 자체 세션 정리 | 만료·시간 제한 세션을 Auth가 지우는 경로는 이번 실행 시간 안에 일어나지 않았고, 시간 제한 설정은 Pro 전용 | 미입증 |
| 비밀번호 찾기 | OTP 로그인 뒤 새 비밀번호를 설정하는 경로는 따로 실행하지 않음(같은 PUT /user이나 현재 비밀번호 없는 경우는 미시험) | 미입증 |

### 4.2 번호 동기화와 잠금 대기 (항목 5·7, 결정 5·4.2-6의 `lock_timeout`)

시험 구성: `auth.users` `AFTER UPDATE OF phone, phone_confirmed_at` 트리거. 실행 소유자 `gt88_sync`(NOLOGIN·NOBYPASSRLS)는 확정 번호가 바뀐 경우에만 `pg_advisory_xact_lock(hashtextextended(U, 88))`을 잡고 회원 표 대역의 번호를 갱신한다. `lock_timeout`은 함수 속성(`SET lock_timeout`)으로 줬다. 대기 유발 거래는 별도 연결에서 잠금을 정해진 초 동안 쥐었다. "해제 뒤"는 유지 거래가 잠금을 놓기 직전 시각과 Auth 거래 안 트리거 실행 시각의 차이(같은 DB 시계)다. 번호 변경은 관리 API로 했고, 클라우드는 시험 번호로 사용자 경로(번호 변경 요청 → `phone_change` OTP 확인)도 한 번 했다.

| ID | 상황 | 로컬 | 클라우드(최종) | 판정 |
|---|---|---|---|---|
| P01·P02 | 대기 없는 확정 번호 변경 | 200, 28ms, advisory 대기 1ms, 회원 표 일치 | 200, 82ms(1차 76ms), 대기 4ms, 회원 표 일치 | 통과 |
| U01~U04 | 사용자 경로 번호 변경(확인 전 → 확인 뒤) | 미시험(시험 번호 1개) | 확인 전 동기화 0회·auth 번호 불변, `phone_change` 확인 200(107ms) 뒤 동기화 1회·일치 | 통과(확정 변경만 동기화) |
| P03·P04 | U advisory를 10초 쥔 거래가 있을 때(트리거 `lock_timeout` 2s) | **HTTP 500 `unexpected_failure`, 2046ms**. auth 번호·회원 표 불변, 동기화 0 | **HTTP 500 `unexpected_failure`, 2071ms**(1차 2123ms). 불변 | 시간 초과 시 번호 변경 실패·롤백 확인 |
| P03(동시) | 위 대기 중 0.5초 뒤 같은 사용자의 비밀번호 로그인 | 200, 1539ms. 번호 변경 실패 응답과 거의 같은 때(-7ms) 완료 | 200, 1559ms(-12ms) | 대기 중인 Auth 거래가 같은 사용자의 다른 Auth 요청도 붙잡음 |
| P05·P05b | U advisory를 6초 쥔 거래(`lock_timeout` 15s) | 200, 4385ms. advisory 대기 4336ms, 해제 뒤 5ms에 동기화. 회원 표 일치 | 200, 3156ms. 대기 3070ms, 해제 뒤 7ms. 일치(1차 4404ms) | 대기 뒤 성공. Auth 쪽 시간 초과는 4.4초까지 관찰되지 않음 |
| P05(동시) | 위 대기 중 같은 사용자 로그인 | 200, 3881ms(번호 변경 응답과 -4ms) | 200, 2657ms(+1ms) | 같은 사용자 로그인이 번호 변경 거래 끝까지 대기 |
| P06 | FK 행 쓰기(KEY SHARE)를 5초 쥔 거래가 있을 때 번호 변경 | 200, 3361ms. 해제 뒤 4ms에 번호 UPDATE | 200, 2159ms. 해제 뒤 10ms | phone이 유니크 키 열이라 FOR UPDATE가 KEY SHARE를 기다림 |
| P06(동시) | 위 대기 중 같은 사용자 로그인 | 200, 2855ms(-6ms) | 200, 1655ms(-4ms) | **로그인 갱신(키 아닌 열)도 먼저 기다리는 번호 변경 뒤에 줄을 섬** |
| P06b | KEY SHARE 유지 중 번호 변경 없이 로그인만 | 200, 93ms(해제보다 1984ms 먼저 UPDATE) | 200, 144ms(3319ms 먼저) | 로그인 자체는 KEY SHARE와 충돌하지 않음 |
| P07·P08 | 교착: U advisory 유지(6s) → Auth 번호 변경(행 잠금 후 advisory 대기) → 0.8초 뒤 설계 순서 앱 거래(FK 행 쓰기 → U advisory) | 번호 변경 200(3023ms), 앱 거래 완료(2425ms), 교착 오류 0 | 200(4441ms), 완료(3879ms), 교착 0 | 통과(교착 0건) |

보완 뒤 재실행(같은 스크립트)의 값: 로컬 P01 40ms, P03 500 `unexpected_failure` 2024ms, P05 200 4467ms(대기 4451ms, 해제 뒤 3ms), P06 200 2203ms(해제 뒤 2ms), P06b 83ms, P07 200 4347ms·P08 앱 거래 완료·교착 0. 클라우드 P01 130ms, P03 500 `unexpected_failure` 2056ms, P05 200 4574ms(대기 4493ms, 해제 뒤 8ms), P06 200 3494ms(해제 뒤 8ms), P06b 143ms, U03 200 64ms, P07 200 3198ms·P08 완료·교착 0. 판정과 아래 사실은 위 표와 같다.

`lock_timeout` 결정에 쓸 사실:

- 시간을 넘기면 Auth 응답은 `lock_timeout` 값보다 약 20~120ms 뒤에 HTTP 500 `unexpected_failure`로 끝나고 번호는 바뀌지 않는다(2초 설정에서 2024~2123ms. 로컬 2046·보완 2024ms, 클라우드 2071·1차 2123·보완 2056ms).
- 기다리는 동안 Auth 거래가 그 사용자의 `auth.users` 행을 쥐고 있어, 같은 사용자의 다른 Auth 요청(로그인 등)도 그 거래가 끝날 때까지 늦어진다(P03·P05·P06의 동시 로그인). 그러니 `lock_timeout`은 "그 사용자의 Auth 요청이 최대로 늦어지는 시간"의 상한이기도 하다.
- 잠금이 풀리면 대기 중이던 트리거는 2~10ms 안에 이어서 실행됐다. Auth 서버 쪽 시간 초과는 4.5초 대기(보완 재실행 클라우드 P05 대기 4493ms, 응답 4574ms)까지 보지 못했다. 더 긴 대기의 Auth 동작은 시험하지 않았다.
- 대기 없는 번호 변경의 트리거 advisory 대기는 1~4ms였다.

### 4.3 R-FK (항목 8, 결정 7)

| ID | 시험 | 결과(양쪽) |
|---|---|---|
| R01 | 배포 역할 대역(`gt88_deploy`, NOLOGIN·NOBYPASSRLS)이 auth.users FK가 있는 표를 직접 생성 | **거절** `42501 permission denied for schema auth` |
| A04 | `postgres`가 배포 역할에 auth.users(id) REFERENCES 부여 | 경고 `01007`(GRANT OPTION 없음, 부여 안 됨) |
| R02·R03·R04 | `postgres`가 FK(ON DELETE CASCADE) 표를 만든 뒤 소유자를 배포 역할로 변경 | 허용. 소유자 변경 뒤에도 FK 1개가 검증된 상태로 남음 |
| R05 | 새 소유자로 없는 계정 ID 삽입 | `23503 … violates foreign key constraint "r_moved_fk"`(런타임 FK 검사가 auth 권한 없는 소유자에게도 실행됨) |
| D01 | 새 소유자로 실제 계정 ID 삽입 | 허용 |
| D02~D04 | 관리 API로 그 계정 삭제 | 삭제 200, FK 표의 행이 CASCADE로 지워짐(새 소유자 표에서도 연쇄 동작) |
| R06 | 새 소유자가 같은 표에 auth.users FK를 새로 추가(NOT VALID 포함) | **거절** `42501 permission denied for schema auth` |
| R07 | `postgres`가 NOT VALID로 만든 FK를 새 소유자가 VALIDATE | 허용(빈 표에서). 이후 실제 계정 행 삽입·삭제 연쇄도 통과 |
| R08·D01~D04 | 대체안 1: `postgres` 소유 계정 표(auth.users FK, CASCADE)를 배포 역할 소유 표가 FK로 참조(`postgres`가 REFERENCES(id) 부여) | 생성 허용, 두 표에 실제 계정 행 삽입 허용, 계정 삭제 시 두 표 모두 연쇄 삭제 |

정리: **R-FK는 사실이다.** 배포 역할은 auth.users FK를 직접 만들거나 새로 추가할 수 없고, `postgres`도 그 권한을 넘겨줄 수 없다. 다만 결정 문서에 없던 방안인 **"`postgres`가 FK 표를 만든 뒤 소유자를 배포 역할로 바꾸기"**는 FK 유지·런타임 검사·삭제 연쇄·빈 표 VALIDATE까지 동작했다. 이 방안에서는 그 FK를 지우고 다시 만들거나 새로 추가하는 마이그레이션을 배포 역할이 할 수 없다(R06). 키 열 타입 변경처럼 FK를 다시 검사하는 다른 ALTER는 시험하지 않았다. 대체안 1(추천안)도 동작했다. 덤프·복원 결과는 바로 아래에 있다. 어느 쪽을 택할지는 결정 7에 따라 사용자 결정이며(9절 결정 2), 이 기록은 결정 문서를 고치지 않는다.

#### 4.3의 덤프·복원 시험 (결정 문서 3.3 "재검증·덤프 복원 가능 여부")

시험 구성(`8-8-dump.ps1`): 시험 표 4개를 만들고 고정 ID 시험 계정 1개(auth.users에 SQL로 직접 넣음, 번호 없음)를 각 표에 1행씩 넣었다.

- `r_moved`: `postgres`가 auth.users FK(ON DELETE CASCADE)로 만든 뒤 소유자를 배포 역할 대역 `gt88_deploy`로 바꾼 표(생성 후 소유자 변경 방안)
- `r_account`·`r_member`: 대체안 1. `postgres` 소유 계정 표가 auth.users를 참조하고, `gt88_deploy` 소유 표가 계정 표를 참조
- `r_plain`: `gt88_deploy` 소유, auth FK 없음, 보조 인덱스 1개(대조군)

`pg_dump -n gt88_core`(스키마+데이터, 평문)로 덤프하고 빈 상태에 psql로 복원했다. pg_dump는 역할과 auth 데이터를 담지 않으므로, 복원 전에 역할과 시험 계정을 먼저 만들었다(역할 덤프·auth 데이터 복원의 대역). 빈 상태는 로컬 첫 경우가 `supabase db reset`(로컬 DB 재생성), 나머지와 클라우드는 시험 스키마·역할·계정을 지운 상태다. 클라우드도 설정 변경 없이 세션 풀러로 읽기 덤프를 하고 같은 이름의 시험 스키마로 복원했다. 복원은 `ON_ERROR_STOP`을 끄고 모든 오류를 모았다(켜면 첫 오류에서 멈춘다). 복원 뒤 같은 확인 SQL로 소유자, FK(대상·CASCADE·검증 여부), 인덱스, ACL, 행 수, 배포 역할의 없는 계정 ID 삽입(원본은 `23503`), 계정 삭제 연쇄를 원본과 비교했다.

| 경우 | 덤프 | `postgres`의 배포 역할 구성원 INHERIT | 스키마·권한 먼저 생성 | 복원 사용자 | 복원 오류 | 원본과 달라진 것 | 로컬 | 클라우드 |
|---|---|---|---|---|---|---|---|---|
| X1 | pg_dump(소유자 포함) | false | 아니오 | `postgres` | `42501 permission denied for schema gt88_core` 3건(배포 역할 소유 표의 `ALTER TABLE … OWNER TO gt88_deploy`) | `gt88_deploy` 소유 표 3개(`r_moved`·`r_member`·`r_plain`)가 `postgres` 소유로 남음. 그 ACL도 `postgres` 기준. 배포 역할의 삽입이 `23503` 대신 `42501`(권한 없음). FK·데이터·삭제 연쇄·`r_account`는 유지 | 확인 | 확인 |
| X2 | `supabase db dump`(스키마, `--data-only` 데이터) | false | 아니오 | `postgres` | X1과 같음 | X1과 같음 | 확인 | 로컬만 |
| X3 | pg_dump `--no-owner` | false | 아니오 | `postgres` | 없음 | X1과 같음(오류 없이 소유자를 잃음) | 확인 | 확인 |
| X4 | pg_dump(소유자 포함) | **true** | 아니오 | `postgres` | X1과 같음 | X1과 같음 | 확인 | 확인 |
| X5 | pg_dump(소유자 포함) | false | **예** | `postgres` | `42P06`(스키마 있음) 1건, `42501` 9건(배포 역할 소유 표 3개의 데이터 COPY `permission denied for table`, PK·인덱스·FK 추가 `must be owner of table`), `01007` 3건(권한 부여 안 됨) | 소유자는 유지되지만 그 표 3개의 **데이터·PK·인덱스·FK(`r_moved_fk`·`r_member_fk`)가 빠짐**. 배포 역할의 없는 ID 삽입이 성공(FK 없음). `r_account`만 온전 | 확인 | 확인 |
| X6 | pg_dump(소유자 포함) | **true** | **예** | `postgres` | `42P06` 1건만 | **없음**(소유자·FK·인덱스·ACL·데이터·`23503`·삭제 연쇄 모두 같음) | 확인 | 확인 |
| X7 | `supabase db dump` | **true** | **예** | `postgres` | 없음(CLI 덤프는 `CREATE SCHEMA IF NOT EXISTS`) | 없음 | 확인 | 로컬만 |
| X8 | pg_dump(소유자 포함) | false | 아니오 | superuser(`supabase_admin`) | 없음 | 없음 | 확인 | 로컬만(클라우드에 superuser 없음) |

덤프·복원에서 알게 된 점:

1. **두 방안(생성 후 소유자 변경, 대체안 1)의 차이는 없었다.** 결과를 가른 것은 auth FK가 아니라 "배포 역할 소유 표를 `postgres`(superuser 아님)가 복원할 수 있는가"였다. 대체안 1의 `r_member`와 auth FK가 없는 `r_plain`도 똑같이 영향을 받았다.
2. **`postgres`로 그대로 복원하면 배포 역할 소유가 모두 사라진다**(X1~X4). pg_dump는 스키마 권한(GRANT)을 맨 끝에 쓰는데, 비 superuser가 소유자를 바꾸려면 새 소유자에게 그 스키마의 CREATE 권한이 먼저 있어야 하기 때문이다. Supabase CLI의 덤프(`supabase db dump`, X2)도 같은 순서다. INHERIT만 바꿔서는 해결되지 않았다(X4).
3. **보존되는 조건**: 복원 전에 스키마와 배포 역할의 스키마 권한을 만들고, `postgres`가 배포 역할을 INHERIT TRUE로 가진 상태(X6·X7). 또는 superuser 복원(X8, 로컬만). 스키마만 먼저 만들고 INHERIT가 false면 데이터·키·FK가 빠져 가장 나쁘다(X5).
4. **재검증**: X6에서 `postgres`는 배포 역할 소유 `r_moved`에 auth.users FK를 소유자 변경 없이 다시 추가했고, 이미 들어 있던 행 검증도 통과했다(소유자 검사는 INHERIT로 통과하고, 참조 대상 권한은 `postgres` 자신의 것으로 검사됨). 즉 `postgres`가 배포 역할을 INHERIT TRUE로 가지면 "생성 후 소유자 변경" 없이도 배포 역할 소유 표에 auth FK를 추가할 수 있다. 배포 역할로 전환해서는 여전히 안 된다(R06). 빈 표의 NOT VALID FK를 새 소유자가 VALIDATE하는 경우는 R07에서 허용됐다.
5. 지금 설계 문서는 `postgres`와 배포 역할의 구성원 관계(INHERIT·SET)와 복원 절차를 정하지 않았다. 이 시험의 `INHERIT false, SET true`는 8-8 시험 대역일 뿐이다(9절 결정 2).

## 5. 미러 DELETE·INSERT의 SELECT 권한·RLS 정책 (8-9 항목 6 사전 실측)

`gt88_deploy` 소유 FORCE RLS 표에 대해 `gt88_mirror` 소유 SECURITY DEFINER 함수로 삭제·삽입했다(양쪽 같음).

| ID | 권한·정책 상태 | 결과 |
|---|---|---|
| M01 | DELETE 권한, DELETE 정책. 조건 열 SELECT 권한 없음 | `42501 permission denied for table m_s` |
| M02 | 조건 열 SELECT 권한 추가, SELECT 정책 없음 | 오류 없이 **0행** 삭제 |
| M03 | SELECT USING 정책 추가(DELETE·SELECT 정책 모두) | 1행 삭제 |
| M04 | DELETE 정책 제거(SELECT 정책만) | 오류 없이 0행 |
| M05 | INSERT 권한, INSERT WITH CHECK 정책 없음 | `42501 new row violates row-level security policy for table "m_s"` |
| M06 | INSERT WITH CHECK 정책 추가 | 1행 삽입 |

04 29·30 처리 문단의 최소 권한 목록(조건 열 SELECT와 INSERT WITH CHECK·DELETE USING·SELECT USING 정책)이 모두 필요함을 확인했다. 실제 트리거(4.1)도 이 구성으로 Auth 거래 안에서 동작했다. 정책 이름·SQL 확정은 8-9다.

## 6. 로컬과 클라우드의 차이 (후속 조치 필요)

| 차이 | 로컬 | 클라우드 | 영향과 후속 |
|---|---|---|---|
| Data API 노출 스키마 | `api`만(config) | `public, graphql_public`(대시보드 기본값) | 문서 기준은 api만이다. api 스키마를 만든 뒤(8-9) 클라우드의 Data API 설정을 api만으로 바꿔야 한다(9절 결정 4). 이번에는 대시보드 추가 변경을 하지 않았다. 실행기 `C01`이 힌트의 노출 스키마 목록까지 판정한다 |
| 문자 재요청 간격 | 60초 | **5초**(실측). Auth 대시보드 화면에서 해당 항목을 찾지 못함 | 01 9장의 "클라우드 기본 60초"와 다르다. 60초로 맞출 방법(Management API·`config push` 등)과 적용 여부는 사용자 결정이 필요하다(9절 결정 3). 실행기 `Q01`~`Q04`가 간격을 다시 잰다. 그 전까지 클라우드는 같은 번호에 5초마다 문자를 요청할 수 있다(문자 업체 연결 전에는 시험 번호 외 발송 불가) |
| public 기본 권한 | anon·authenticated·service_role에 표 전체 권한·시퀀스·함수 실행(8-6-f) | 표에 `Dxtm`(TRUNCATE·REFERENCES·TRIGGER·MAINTAIN)만, 시퀀스·함수 부여 없음 | 우리 설계는 public을 쓰지 않고 기본 권한 회수를 마이그레이션에서 한다. 같은 회수 SQL이 양쪽에서 같은 결과가 되도록 8-9에서 양쪽을 따로 확인한다(9절 결정 5) |
| OTP 유효 시간 | 6000초(CLI 고정) | 60초 | 8-7 4.6과 같은 차이. 일반 OTP 서버 만료 시험은 문자 업체 결정 뒤 |
| `postgres` statement_timeout | 0 | 2분 | 초기 적재·긴 관리 작업은 클라우드에서 2분 안에 끝나야 한다 |
| `mailer_autoconfirm` | true | false | Email 공급자를 끈 상태라 현재 영향 없음 |
| 지연 | 로그인 약 64ms | 약 150ms | 네트워크 차이. 트리거 추가분은 두 환경 모두 잡음 수준 |

## 7. 미입증·미시험 범위

| 항목 | 이유 | 후속 |
|---|---|---|
| Auth 자체 세션 정리(만료·시간 제한 세션 삭제) 때 미러 트리거 실행 | 실행 중 일어나지 않았고, 세션 시간 제한 설정은 Pro 전용 | 정기 대조 작업으로 불일치를 맞춘다는 04 29 설계 유지. 필요하면 만료 세션이 생긴 뒤 관찰 |
| 비밀번호 찾기 경로(OTP 세션에서 새 비밀번호 설정) 때 다른 세션 삭제와 미러 | 따로 실행하지 않음 | T01 후속 시험에서 확인 |
| MFA 요소가 있는 계정의 래퍼 true 판정 | MFA 등록을 꺼서 요소를 만들 수 없음 | 판정 SQL은 원천 표·열 이름까지 확인함 |
| 4.5초를 넘는 대기에서 Auth 서버 시간 초과 | 측정하지 않음 | `lock_timeout`을 그보다 짧게 정하면 불필요 |
| 트리거 설치 거래가 진행 중인 로그인을 얼마나 막는지 | 설치 순간의 동시 로그인을 재지 않음(CREATE TRIGGER가 표 잠금을 잡으므로 짧게 막힐 수 있음) | 8-9 적용 시 관찰 |
| Edge 전용 연결 | 함수 배포를 하지 않음(범위 밖) | Edge 함수 작업 때 |
| 소유자 변경 방안에서 FK 재검사가 따르는 ALTER(키 열 타입 변경 등) | 시험하지 않음 | 방안 채택 시 8-9에서 확인 |
| 덤프·복원: 클라우드 플랫폼 백업에서의 복원 | Supabase가 수행하는 복원이라 직접 시험할 수 없고, 프로젝트 복원은 설정 변경이라 하지 않음. superuser 복원(X8)은 로컬에서만 보존을 확인 | 필요하면 백업 정책을 정할 때 Supabase 문서로 확인 |
| 덤프·복원: 클라우드에서 `supabase db dump`(X2·X7)와 superuser 복원(X8) | CLI 원격 덤프는 접속 문자열(비밀번호 포함)을 명령줄에 넣어야 해서 쓰지 않았다(CLI 덤프는 dry-run으로 같은 pg_dump에 `--role postgres`와 `sed` 치환을 더한 것임을 확인). 클라우드에는 superuser가 없다 | 클라우드는 같은 이미지의 pg_dump로 X1·X3~X6을 확인함 |
| 덤프·복원: 다른 프로젝트로 옮기는 전체 절차(역할 덤프·auth 데이터 복원 포함) | 역할과 시험 계정은 스크립트로 먼저 만든 대역이다. 역할 덤프(`--role-only`)가 구성원 INHERIT·SET 옵션을 보존하는지, auth 데이터 복원 순서는 시험하지 않음 | 복원 절차를 정할 때(9절 결정 2) |

## 8. 결정 문서와 어긋나거나 새로 알게 된 점 (문서는 고치지 않음)

1. **트리거 제거 권한**: 결정 문서와 8-7은 "설치자는 `postgres`만"을 다뤘다. 클라우드와 로컬 모두 `postgres`가 자기가 만든 auth 표 트리거를 `DROP TRIGGER`로 지울 수 있었고, 트리거 함수 CASCADE 삭제로도 지워졌다. 8-9의 되돌리기·정리 절차에 쓸 수 있다.
2. **트리거 예외가 클라이언트에 노출됨**: 미러 트리거가 예외를 내면 Auth가 HTTP 500에 SQLSTATE(`P0001`)와 예외 문구를 그대로 담아 돌려준다. 트리거 예외 문구에 계정·번호 같은 값을 넣지 않아야 한다. `lock_timeout` 초과는 일반 오류 코드 `unexpected_failure`로 돌아왔다.
3. **잠금 대기열**: 3.3·4.2-6은 "대기 중 같은 사용자의 다른 Auth 요청이 밀린다"고 봤고 실측도 같았다. 덧붙여, KEY SHARE와 충돌하지 않는 로그인 갱신도 그 행에서 먼저 기다리는 번호 변경 뒤에 줄을 섰다(P06). 앱 거래가 FK 행 쓰기를 오래 쥐면 그 사용자의 번호 변경과 그 뒤의 Auth 요청이 함께 늦어진다. 교착은 없었다.
4. **R-FK**: 4.3대로 사실이며, 결정 문서에 없는 "생성 후 소유자 변경" 방안이 동작했다. 결정 7의 선택지에 더할지는 사용자 결정이다(9절 결정 2).
5. **문자 재요청 간격**: 클라우드 실측 5초로 01 9장의 "클라우드 기본 60초"와 다르다(6절, 9절 결정 3).
6. **덤프·복원**: 결정 문서 3.3은 소유자 변경 방안의 덤프 복원만 확인 대상으로 적었지만, 실측에서는 auth FK와 무관하게 **배포 역할 소유 표 전체**가 `postgres`(superuser 아님) 복원에서 소유자를 잃었다(4.3 X1~X4). 대체안 1도 같다. `postgres` 복원에서 보존된 조건은 스키마·권한 선생성과 `postgres`의 배포 역할 INHERIT TRUE(X6·X7)뿐이다. 그런데 06:46은 "소유자는 참조 스키마 USAGE와 실제 사용하는 열·함수만 받는다. 권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다."이고, `postgres`는 06:47의 "`postgres` 소유 래퍼"(auth 읽기 SECURITY DEFINER 래퍼)의 소유자이며 대체안 1이면 계정 표 소유자도 된다. 따라서 INHERIT TRUE를 상시로 두면 그 래퍼·계정 표 소유자가 배포 역할 소유 표 전체의 소유자 권한을 늘 상속하게 되어 06:46과 충돌하거나 예외가 필요하다. 06:44의 "배포 전용 NOLOGIN 역할 소유" 원칙과 06:46을 함께 지키려면 복원 작업 때만 INHERIT TRUE를 켜는 식의 복원 절차를 따로 정해야 한다(9절 결정 2). 시험 대역의 SET TRUE(`postgres`가 배포 역할로 SET ROLE 가능)도 같은 06:46 관점에서 정해지지 않았다.

## 9. 결정 필요 사항

8-8에서 사용자 결정이 필요한 항목을 모았다. 권고안은 이 기록의 실측에 근거한 제안이며, 정하는 것은 사용자다.

| 번호 | 결정할 것 | 선택지 | 영향 | 권고안 | 근거 |
|---|---|---|---|---|---|
| 1 | 번호 동기화 트리거의 `lock_timeout` 값(결정 5·4.2-6) | ① 짧게(약 2초): 넘으면 번호 변경 실패 ② 길게(15초 이상): 기다린 뒤 성공 ③ 두지 않음(무제한 대기) | ① 탈퇴처럼 U advisory를 오래 쥔 거래와 겹치면 번호 변경이 HTTP 500 `unexpected_failure`로 실패하고 롤백돼 앱이 다시 시도해야 한다. 같은 사용자의 다른 Auth 요청 지연도 약 2초로 묶인다. ② 번호 변경은 성공하지만 그동안 같은 사용자의 로그인 등 Auth 요청이 모두 함께 늦어진다. ③ 상한이 없고, 4.5초를 넘는 대기에서 Auth 서버가 어떻게 끝내는지는 측정하지 않았다 | ① 2초. 앱은 `unexpected_failure`를 재시도 안내로 처리 | 4.2(P03·P04: 보완 재실행 포함 2024~2123ms에 실패·불변, P03·P05·P06 동시 로그인: 같은 사용자 Auth 요청이 함께 대기, 대기 해제 뒤 2~10ms에 재개(보완 재실행 2·3·8ms 포함)), 7절(4.5초 초과 미측정) |
| 2 | R-FK 방안(결정 7)과 함께 정할 `postgres`의 배포 역할 구성원(INHERIT)·복원 절차 | **R-FK 방안**: ① 대체안 1(`postgres` 소유 계정 표) ② 생성 후 소유자 변경 ③ 대체안 2·3(결정 문서 3.3). **복원 방식**: (가) `postgres`에 배포 역할을 상시 INHERIT TRUE로 줌 (나) 평소 INHERIT FALSE, 복원 작업 때만 INHERIT TRUE로 켰다가 복원·대조 뒤 끄는 절차 (다) superuser로 복원 (라) `--no-owner`로 `postgres` 소유로 복원한 뒤 소유자를 배포 역할로 다시 바꾸고 권한을 다시 부여 | **R-FK 방안**: ①·② 모두 런타임(FK 검사·삭제 연쇄)과 덤프·복원 결과가 같다. ②는 auth FK를 추가·재생성하는 마이그레이션을 배포 역할이 할 수 없다(R06). `postgres`가 직접 추가하는 길(4.3 덤프·복원 4)은 INHERIT TRUE일 때만 확인됐다. ①은 06:44의 `postgres` 소유 예외가 한 표 생기고 계정 표 행의 생성·삭제 경로가 는다. 어느 방안이든 `postgres`로 그대로 복원하면 배포 역할 소유가 사라진다(X1~X4). **복원 방식**: 06:46은 "권한 상속·SET ROLE로 다른 소유자가 되지 못하게 한다"이고, `postgres`는 06:47의 auth 읽기 SECURITY DEFINER 래퍼 소유자이며 ①이면 계정 표 소유자다. (가) 근거 X6·X7(소유자·FK·인덱스·ACL·데이터·`23503`·삭제 연쇄 모두 보존). 상시 INHERIT TRUE면 그 래퍼·계정 표 소유자가 배포 역할 소유 표 전체의 소유자 권한을 늘 상속하므로 06:46에 예외를 두어야 한다. 래퍼 결함이 앱 표 전체로 번질 수 있는 범위가 생긴다. (나) 근거 X6·X7(켠 상태의 복원 결과), X5(선생성만 하고 INHERIT FALSE면 데이터·PK·인덱스·FK가 빠지고 배포 역할의 없는 ID 삽입이 성공), X4(INHERIT만 켜고 선생성을 빼면 소유자 상실). 평소에는 06:46을 유지한다. 켜기를 빠뜨리면 X5, 끄기를 빠뜨리면 (가)가 되므로 운영 절차와 복원 뒤 대조·구성원 옵션 확인이 필요하다. `postgres`가 `GRANT … WITH INHERIT true/false`를 직접 실행할 수 있음은 양쪽 시험 준비에서 확인했지만, 같은 구성원의 값을 켰다 끄는 순서 자체는 시험하지 않았다. (다) 근거 X8(보존, 로컬만). 클라우드에는 superuser가 없고(3절) 플랫폼 백업 복원은 시험하지 못해(7절) 클라우드에서 쓸 경로는 미입증이다. (라) 근거 X3(오류 없이 `postgres` 소유로 복원, ACL도 `postgres` 기준)과 R02~R04(`postgres`가 소유자를 배포 역할로 바꿔도 FK 유지). 복원 뒤 소유자 재변경·권한 재부여를 이어서 한 시험은 없고 표마다 손으로 해야 해 누락 위험이 크다. 생성 후 소유자 변경(②)과 (라)는 `postgres`가 배포 역할로 SET ROLE할 수 있어야 하므로(시험 대역 SET TRUE) SET 옵션도 06:46 관점에서 함께 정해야 한다 | ① 대체안 1 유지(결정 문서의 추천 후보). 복원은 (나): 평소 `postgres`의 배포 역할 INHERIT FALSE로 06:46을 지키고, 복원 작업 때만 스키마·스키마 권한을 먼저 만들고 INHERIT TRUE로 켠 뒤 복원하며, 원본과 소유자·FK·인덱스·ACL·행 수를 대조한 다음 INHERIT FALSE로 되돌리고 `pg_auth_members`로 확인하는 절차로 정함. 켜고 끄는 순서는 8-9에서 시험. (가)는 06:46 예외가 필요하고 (다)는 클라우드 미입증, (라)는 실측 근거가 부분적이라 고르지 않음 | 06-security.md:46·47(`321eabb`), 4.3(R01~R08, D01~D04), 4.3 덤프·복원(X3·X4·X5·X6·X7·X8: 두 방안 차이 없음, `postgres` 복원에서는 선생성+INHERIT TRUE인 X6·X7만 보존), 3절(클라우드 superuser 없음), 7절(플랫폼 백업 복원 미시험) |
| 3 | 클라우드 문자 재요청 간격을 60초로 맞출지 | ① 60초로 맞춤(01 9장 기준 유지) ② 5초 그대로 두고 01 9장을 실측에 맞춰 고침 ③ 문자 업체 연결 때까지 보류 | ① 로컬·문서와 같아지고 같은 번호로의 문자 반복 발송이 줄어든다. 적용 방법(Management API·`config push` 등)은 확인하지 않았고, 설정 변경이 필요하다. ② 같은 번호에 5초마다 문자 요청이 가능해 비용·남용 위험이 크고 앱의 재요청 표시와 어긋난다. ③ 지금은 문자 업체가 없어 시험 번호 외 발송이 불가해 당장 피해는 없다 | ① 60초로 맞춤. 적용은 문자 업체 연결 전까지 | 2.1, 6절, 실행기 `Q03`(로컬 60·클라우드 5) |
| 4 | 8-9 뒤 클라우드 Data API 노출 스키마를 api로 바꿀지 | ① 8-9에서 api 스키마를 만든 직후 노출 스키마를 api만으로 변경 ② `public, graphql_public` 유지에 api 추가 ③ 시점 연기 | ① 문서 기준과 같아지고 public에 생긴 객체가 API로 노출될 경로가 닫힌다. api 스키마가 없을 때 바꾸면 로컬처럼 REST가 503 `PGRST002`가 되므로 순서가 중요하다. ② public 노출이 남아 기본 권한 차이(결정 5)와 겹친다 | ① 8-9에서 api 생성 직후 api만으로 변경 | 3절 카탈로그, 6절, 실행기 `C01`(클라우드 406 `PGRST106` 힌트 "Only the following schemas are exposed: public, graphql_public", 로컬 503 `PGRST002`) |
| 5 | public 기본 권한 차이 처리 | ① 그대로 두고 8-9 마이그레이션의 기본 권한 회수 SQL을 양쪽에서 실행해 결과를 대조 ② 클라우드 기본 권한을 로컬과 같게 맞춤 ③ 로컬을 클라우드와 같게 맞춤 | ① 설계(public 미사용, 마이그레이션에서 회수)를 바꾸지 않는다. 회수 SQL이 양쪽에서 같은 결과가 되는지 8-9에서 따로 확인해야 한다. ②는 권한을 넓히는 쪽이라 불필요하다. ③은 로컬 설정 방법이 확인되지 않았다 | ① 그대로 두고 8-9에서 양쪽 대조 | 3절(로컬 `arwdDxtm`·시퀀스 `rwU`·함수 `X`, 클라우드 `Dxtm`만), 6절 |
| 6 | 노출된 클라우드 비밀값의 교체 여부 | ① 지금 교체(DB 비밀번호 재설정, secret 키 재발급) ② 교체하지 않음 ③ 8-9 시작 전 교체 | ① 워커 터미널에 표시된 값이 무효가 된다. `.env.cloud`를 사용자가 다시 넣어야 하고, 대시보드 작업이 필요하다. ② 개발 프로젝트라 실데이터는 없지만, 터미널 출력이 세션 기록에 남아 있으면 그 값으로 DB 전체 접근과 Auth 관리 API 호출이 가능하다. ③ ①과 같되 그때까지 노출 상태가 이어진다 | ① 지금 교체 | 11절 |

## 10. 정리와 남은 상태

| 확인 | 로컬 | 클라우드 |
|---|---|---|
| 정리 뒤 `gt88_*` 역할·스키마·auth 표 트리거 | 0·0·0 | 0·0·0 |
| 시험 계정(사용한 번호 4개) / 전체 auth.users | 0 / 0 | 0 / 0 |
| 재요청 간격 확인용으로 만든 계정 | 삭제 뒤 auth.users 0 | 삭제 뒤 auth.users 0 |
| 보완 재실행(`run.ps1` 13절 재요청 간격 계정 포함, `8-8-dump.ps1` 고정 ID 시험 계정) 뒤 `gt88_*` 역할·스키마·트리거 / 시험 계정 / 전체 auth.users | 0·0·0 / 0 / 0 | 0·0·0 / 0 / 0 |
| 덤프 파일 | 임시 폴더에만 두고 실행 끝에 삭제 | 같음 |
| 로컬 스택 | 끝에 `stop` | - |

- 개발 클라우드 프로젝트는 지우지 않고 유지한다(8-9에서 사용). 대시보드 설정은 2절 그대로다.
- **무료 플랜은 7일 동안 사용이 없으면 프로젝트가 일시정지된다**([01 6장](../../foundation/01-tech-stack.md)). 8-9를 시작하기 전에 대시보드에서 상태를 확인하고, 멈춰 있으면 재개한다.
- 시험 번호의 유효 기한은 2026-12-31이다. 그 뒤 클라우드 시험에는 대시보드에서 기한을 늘리거나 새로 등록해야 한다.

## 11. 비식별·비밀값

- 저장소와 이 기록에는 DB 비밀번호, publishable·secret 키, 접속 문자열, 전체 프로젝트 ref, 시험 번호·OTP, 사용자 ID를 쓰지 않았다. 커밋 전 `git grep`으로 ref·키 접두어·풀러 주소·시험 번호가 없음을 확인했다.
- 스크립트는 비밀값을 환경 변수로만 읽고, DB 비밀번호는 Docker에 변수 이름으로만 넘긴다. `8-8-dump.ps1`의 pg_dump도 같은 방식이며, 복원 오류는 SQLSTATE·메시지만 뽑고 접속 오류 줄은 버린다.
- 보완 실행의 모든 출력은 파일로 받은 뒤 `.env.cloud`의 각 값과 문자열 대조를 해 모두 0건이었다. 다만 로컬 `run.ps1` 최종 출력 1개는 대조 명령의 인자 오류로 대조가 실패한 상태에서 요약을 먼저 열었고, 곧바로 다시 대조해 0건을 확인했다(로컬 실행은 `.env.cloud`를 읽지 않는다).
- 작업 중 한 번, 워커의 일회성 확인 명령이 PowerShell 변수 이름 충돌(대소문자 무시)로 대상 정보 객체 전체를 워커 터미널 출력에 표시했다. 여기에는 클라우드 DB 비밀번호와 secret 키가 들어 있었다. 저장소·파일·이 기록에는 남지 않았다. 교체(DB 비밀번호 재설정, secret 키 재발급) 여부는 사용자가 정한다. 실행기 `run.ps1`에는 같은 문제가 없다.

## 12. 실행 이력

| 회차 | 대상 | 결과 |
|---|---|---|
| 준비 확인 | 클라우드 | `8-8-setup.sql` 30건 중 2건이 기대와 다름. D01은 기대(DROP TRIGGER 거절)가 틀려 실측(허용)으로 고침. W02는 `gt88_deploy`에 시험 스키마 USAGE가 없어 함수보다 스키마에서 먼저 거절돼 USAGE를 줘서 함수 단계 거절을 보도록 고침 |
| 1차 | 클라우드 | SQL 30/30, HTTP·값 48건 중 F01 1건 다름(기대 `unexpected_failure`, 실측 `P0001`). 실측으로 기대를 고침. 노출 스키마 조회가 루트 경로라 401이 나와 표 경로로 고침. app_metadata 집계 출력 오류(단일 값의 첫 글자를 읽음)를 고침. 잠금 해제 시각(DB 시계) 측정과 P05b·P06b를 추가 |
| 최종 | 로컬 | SQL 30/30, HTTP·값 46/46 |
| 최종 | 클라우드 | SQL 30/30, HTTP·값 50/50 |
| 추가 | 양쪽 | 문자 재요청 간격 확인(시험 번호, 각각 계정 삭제까지) |
| 보완 1차 | 로컬 | `8-8-dump.ps1` 탐색 실행. 확인 SQL의 형 변환 오류를 고치고, `postgres`가 자기 소유 표에 준 권한이 ACL 비교를 흐려 그 부여를 뺌. 소유자 변경 실패가 스키마 권한 순서 때문임을 보고 스키마 선생성 경우(X5~X7)를 더함. 실측으로 기대값을 정함 |
| 보완 | 클라우드 | `8-8-dump.ps1` X1·X3~X6 5/5(로컬 기대값과 같음) |
| 보완 | 로컬 | `run.ps1` SQL 30/30, HTTP·값 51/51(C01·재요청 간격 4건 추가). 재요청 간격 판정 ID가 SQL R-FK ID와 겹쳐 `Q01`~`Q04`로 바꾼 뒤 아래 최종 실행 |
| 보완 최종 | 로컬 | `run.ps1` SQL 30/30, HTTP·값 51/51. `8-8-dump.ps1 -Reset` 8/8(X1의 빈 상태는 `supabase db reset`) |
| 보완 최종 | 클라우드 | `run.ps1` SQL 30/30, HTTP·값 55/55(재요청 간격 5초: 즉시 after 4s, 2초 뒤 after 2s, 3초 대기 뒤 200) |
