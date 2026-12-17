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
| 스크립트 | `supabase/experiments/8-8-cloud/` (마이그레이션 아님. 같은 스크립트를 `-Target local`·`-Target cloud`로 실행, 시작·끝에 정리) |
| 결론 | 최종 실행에서 로컬 SQL 30건·HTTP/값 46건, 클라우드 SQL 30건·HTTP/값 50건이 모두 기대와 같음. 8-8 항목 1~9 중 대부분이 양쪽에서 통과했고, 미입증은 Auth 자체 세션 정리, 비밀번호 찾기 경로, MFA 요소가 있는 계정의 래퍼 판정, Edge 전용 연결이다(7절). R-FK는 "배포 역할이 직접 만들 수 없음"이 사실로 확인됐고, `postgres`가 만든 뒤 소유자를 바꾸는 방안과 대체안 1이 모두 런타임까지 동작했다(4절). 클라우드 설정 차이 3건(노출 스키마, 문자 재요청 간격, public 기본 권한)은 6절에 있다 |

모든 시험은 폐기 가능한 시험 객체(`gt88_*` 스키마·역할, auth 표의 `gt88_*` 트리거)와 시험 계정(시험 번호 2개, 가짜 번호 2개)으로 했고, 실행기 끝에서 지웠다(9절). 판정 표기는 [8-6·8-7 기록](2026-12-17-privileges-auth.md)과 같다. SQL은 SQLSTATE와 메시지 요지, HTTP는 상태 코드와 오류 코드를 정확히 대조했다.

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
| 문자 재요청 간격 | 60초("클라우드 기본 60초") | **실측 5초**(같은 시험 번호에 즉시 재요청 시 "after 4 seconds", 2초 뒤 "after 2 seconds", 7초 뒤 200). 대시보드 Auth 화면에서 이 항목을 찾지 못함 | 60초(즉시 재요청 시 "after 59 seconds") | **차이 → 6절** |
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
| 8 | R-FK | R01~R08, D01·D04 | 아래 4.3 | R-FK 사실 확인. 대안 두 가지 모두 동작 |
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

`lock_timeout` 결정에 쓸 사실:

- 시간을 넘기면 Auth 응답은 `lock_timeout` 값보다 약 50~120ms 뒤에 HTTP 500 `unexpected_failure`로 끝나고 번호는 바뀌지 않는다(2초 설정에서 2046~2123ms).
- 기다리는 동안 Auth 거래가 그 사용자의 `auth.users` 행을 쥐고 있어, 같은 사용자의 다른 Auth 요청(로그인 등)도 그 거래가 끝날 때까지 늦어진다(P03·P05·P06의 동시 로그인). 그러니 `lock_timeout`은 "그 사용자의 Auth 요청이 최대로 늦어지는 시간"의 상한이기도 하다.
- 잠금이 풀리면 대기 중이던 트리거는 5~10ms 안에 이어서 실행됐다. Auth 서버 쪽 시간 초과는 4.4초 대기까지 보지 못했다. 더 긴 대기의 Auth 동작은 시험하지 않았다.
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

정리: **R-FK는 사실이다.** 배포 역할은 auth.users FK를 직접 만들거나 새로 추가할 수 없고, `postgres`도 그 권한을 넘겨줄 수 없다. 다만 결정 문서에 없던 방안인 **"`postgres`가 FK 표를 만든 뒤 소유자를 배포 역할로 바꾸기"**는 FK 유지·런타임 검사·삭제 연쇄·빈 표 VALIDATE까지 동작했다. 이 방안에서는 그 FK를 지우고 다시 만들거나 새로 추가하는 마이그레이션은 매번 `postgres`가 해야 한다(R06). 키 열 타입 변경처럼 FK를 다시 검사하는 다른 ALTER는 시험하지 않았다. 대체안 1(추천안)도 동작했다. 어느 쪽을 택할지는 결정 7에 따라 사용자 결정이며, 이 기록은 결정 문서를 고치지 않는다.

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
| Data API 노출 스키마 | `api`만(config) | `public, graphql_public`(대시보드 기본값) | 문서 기준은 api만이다. api 스키마를 만든 뒤(8-9) 클라우드의 Data API 설정을 api만으로 바꿔야 한다. 이번에는 대시보드 추가 변경을 하지 않았다 |
| 문자 재요청 간격 | 60초 | **5초**(실측). Auth 대시보드 화면에서 해당 항목을 찾지 못함 | 01 9장의 "클라우드 기본 60초"와 다르다. 60초로 맞출 방법(Management API·`config push` 등)과 적용 여부는 사용자 결정이 필요하다. 그 전까지 클라우드는 같은 번호에 5초마다 문자를 요청할 수 있다(문자 업체 연결 전에는 시험 번호 외 발송 불가) |
| public 기본 권한 | anon·authenticated·service_role에 표 전체 권한·시퀀스·함수 실행(8-6-f) | 표에 `Dxtm`(TRUNCATE·REFERENCES·TRIGGER·MAINTAIN)만, 시퀀스·함수 부여 없음 | 우리 설계는 public을 쓰지 않고 기본 권한 회수를 마이그레이션에서 한다. 같은 회수 SQL이 양쪽에서 같은 결과가 되도록 8-9에서 양쪽을 따로 확인한다 |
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
| 4.4초를 넘는 대기에서 Auth 서버 시간 초과 | 측정하지 않음 | `lock_timeout`을 그보다 짧게 정하면 불필요 |
| 트리거 설치 거래가 진행 중인 로그인을 얼마나 막는지 | 설치 순간의 동시 로그인을 재지 않음(CREATE TRIGGER가 표 잠금을 잡으므로 짧게 막힐 수 있음) | 8-9 적용 시 관찰 |
| Edge 전용 연결 | 함수 배포를 하지 않음(범위 밖) | Edge 함수 작업 때 |
| 소유자 변경 방안에서 FK 재검사가 따르는 ALTER(키 열 타입 변경 등) | 시험하지 않음 | 방안 채택 시 8-9에서 확인 |

## 8. 결정 문서와 어긋나거나 새로 알게 된 점 (문서는 고치지 않음)

1. **트리거 제거 권한**: 결정 문서와 8-7은 "설치자는 `postgres`만"을 다뤘다. 클라우드와 로컬 모두 `postgres`가 자기가 만든 auth 표 트리거를 `DROP TRIGGER`로 지울 수 있었고, 트리거 함수 CASCADE 삭제로도 지워졌다. 8-9의 되돌리기·정리 절차에 쓸 수 있다.
2. **트리거 예외가 클라이언트에 노출됨**: 미러 트리거가 예외를 내면 Auth가 HTTP 500에 SQLSTATE(`P0001`)와 예외 문구를 그대로 담아 돌려준다. 트리거 예외 문구에 계정·번호 같은 값을 넣지 않아야 한다. `lock_timeout` 초과는 일반 오류 코드 `unexpected_failure`로 돌아왔다.
3. **잠금 대기열**: 3.3·4.2-6은 "대기 중 같은 사용자의 다른 Auth 요청이 밀린다"고 봤고 실측도 같았다. 덧붙여, KEY SHARE와 충돌하지 않는 로그인 갱신도 그 행에서 먼저 기다리는 번호 변경 뒤에 줄을 섰다(P06). 앱 거래가 FK 행 쓰기를 오래 쥐면 그 사용자의 번호 변경과 그 뒤의 Auth 요청이 함께 늦어진다. 교착은 없었다.
4. **R-FK**: 4.3대로 사실이며, 결정 문서에 없는 "생성 후 소유자 변경" 방안이 동작했다. 결정 7의 선택지에 더할지는 사용자 결정이다.
5. **문자 재요청 간격**: 클라우드 실측 5초로 01 9장의 "클라우드 기본 60초"와 다르다(6절).

## 9. 정리와 남은 상태

| 확인 | 로컬 | 클라우드 |
|---|---|---|
| 정리 뒤 `gt88_*` 역할·스키마·auth 표 트리거 | 0·0·0 | 0·0·0 |
| 시험 계정(사용한 번호 4개) / 전체 auth.users | 0 / 0 | 0 / 0 |
| 재요청 간격 확인용으로 만든 계정 | 삭제 뒤 auth.users 0 | 삭제 뒤 auth.users 0 |
| 로컬 스택 | 끝에 `stop` | - |

- 개발 클라우드 프로젝트는 지우지 않고 유지한다(8-9에서 사용). 대시보드 설정은 2절 그대로다.
- **무료 플랜은 7일 동안 사용이 없으면 프로젝트가 일시정지된다**([01 6장](../../foundation/01-tech-stack.md)). 8-9를 시작하기 전에 대시보드에서 상태를 확인하고, 멈춰 있으면 재개한다.
- 시험 번호의 유효 기한은 2026-12-31이다. 그 뒤 클라우드 시험에는 대시보드에서 기한을 늘리거나 새로 등록해야 한다.

## 10. 비식별·비밀값

- 저장소와 이 기록에는 DB 비밀번호, publishable·secret 키, 접속 문자열, 전체 프로젝트 ref, 시험 번호·OTP, 사용자 ID를 쓰지 않았다. 커밋 전 `git grep`으로 ref·키 접두어·풀러 주소·시험 번호가 없음을 확인했다.
- 스크립트는 비밀값을 환경 변수로만 읽고, DB 비밀번호는 Docker에 변수 이름으로만 넘긴다.
- 작업 중 한 번, 워커의 일회성 확인 명령이 PowerShell 변수 이름 충돌(대소문자 무시)로 대상 정보 객체 전체를 워커 터미널 출력에 표시했다. 여기에는 클라우드 DB 비밀번호와 secret 키가 들어 있었다. 저장소·파일·이 기록에는 남지 않았다. 교체(DB 비밀번호 재설정, secret 키 재발급) 여부는 사용자가 정한다. 실행기 `run.ps1`에는 같은 문제가 없다.

## 11. 실행 이력

| 회차 | 대상 | 결과 |
|---|---|---|
| 준비 확인 | 클라우드 | `8-8-setup.sql` 30건 중 2건이 기대와 다름. D01은 기대(DROP TRIGGER 거절)가 틀려 실측(허용)으로 고침. W02는 `gt88_deploy`에 시험 스키마 USAGE가 없어 함수보다 스키마에서 먼저 거절돼 USAGE를 줘서 함수 단계 거절을 보도록 고침 |
| 1차 | 클라우드 | SQL 30/30, HTTP·값 48건 중 F01 1건 다름(기대 `unexpected_failure`, 실측 `P0001`). 실측으로 기대를 고침. 노출 스키마 조회가 루트 경로라 401이 나와 표 경로로 고침. app_metadata 집계 출력 오류(단일 값의 첫 글자를 읽음)를 고침. 잠금 해제 시각(DB 시계) 측정과 P05b·P06b를 추가 |
| 최종 | 로컬 | SQL 30/30, HTTP·값 46/46 |
| 최종 | 클라우드 | SQL 30/30, HTTP·값 50/50 |
| 추가 | 양쪽 | 문자 재요청 간격 확인(시험 번호, 각각 계정 삭제까지) |
