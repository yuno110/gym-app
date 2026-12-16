# 2026-12-17 · DB 권한 모의 시험과 Auth 실험 (8-6 · 8-7)

[기록 목록](README.md) · [로컬 준비](../local-setup.md) · [8단계 작업 순서](../../plan/stages/08-backend.md) · [06 역할과 권한](../06-security.md) · [01 개발 환경](../../foundation/01-tech-stack.md) · [1차 기록](2026-12-17-local-init.md)

| 항목 | 값 |
|---|---|
| 실행일 | 2026-12-17 |
| 기준 커밋 | `8ab3b80` (main, 원격 main과 같음을 시작 때 확인) |
| 작업 브랜치 | `feature/backend-auth-rls-tests` |
| 실행 위치 | 8단계 로컬 Supabase 전용 작업 공간 한 곳 |
| CLI | 루트 개발 의존성 `supabase` 3.6.0, `.\node_modules\.bin\supabase.cmd`로만 실행 |
| 엔진 | PostgreSQL 17.12, Auth(gotrue) v2.199.0, PostgREST 16.7 |
| 실험 스크립트 | `supabase/experiments/` (마이그레이션 아님, 재실행 가능, 시작·끝에 시험 객체 정리) |
| 결론 | 8-6 SQL 74건·Data API 14건, 8-7 SQL 25건·Auth/HTTP 43건이 최종 실행에서 모두 기대와 같음. 설계와 어긋나는 플랫폼 제약 4건(아래 3.4·4.9)은 결정이 필요함. analytics를 끈 뒤 Vector 재시작 문제는 사라짐 |

모든 시험은 폐기 가능한 시험 객체(`api`·`gt8_*`·`gt87_*`)와 시험 계정으로만 했고, 실행기 끝에서 정리 스크립트로 지웠다(정리 뒤 시험 역할·스키마·시험 계정 0개). 실제 마이그레이션은 만들지 않았다. 아래 "첫 실행 결함"은 스크립트 오류로 기대와 달랐던 실행이며, 원인과 수정 뒤 재실행 결과를 함께 적는다.

## 1. 시작 상태

| 항목 | 결과 |
|---|---|
| 시작 HEAD·브랜치 | `8ab3b80`, `feature/backend-local-init`, 작업 트리 깨끗함 |
| 원격 main | `8ab3b80` (배정과 일치) |
| 작업 브랜치 | `8ab3b80`에서 `feature/backend-auth-rls-tests` 생성 |
| Docker 엔진 | 29.9.2 linux, 조회 종료 코드 0 (이미 실행 중) |
| CLI 버전 | 3.6.0 |

## 2. 로컬 analytics 끄기와 기동 결과 (Vector 재시작 처리)

1차 기록의 Vector(로그 수집) 재시작은 Docker 엔진 API를 TCP 2375로 찾다가 생긴 것이었다. 2375 노출은 보안상 하지 않기로 했으므로 로컬 설정에서 analytics를 껐다.

| 설정 | 변경 전 | 변경 후 |
|---|---|---|
| `analytics.enabled` (`supabase/config.jsonc`) | `true` | `false` (이유를 주석으로 남김) |

| 순서 | 상황 | 명령 | 결과 |
|---|---|---|---|
| 1 | `api` 스키마 없음 | `start` (상태 검사 켬) | 약 60초 뒤 종료 코드 1. REST 상태 검사 503(`schema "api" does not exist`), CLI가 컨테이너를 정리함. 1차와 같은 원인이며 analytics와 무관 |
| 2 | `api` 스키마 없음 | `start --ignore-health-check` | 약 44초, 종료 코드 0. 컨테이너 10개(DB·Kong·Auth·REST·Realtime·Storage·pg-meta·Studio·Mailpit·Edge). **analytics·vector 컨테이너는 만들어지지 않음** |
| 3 | 2와 같음 | 게이트웨이 경유 REST 조회 | 503 `PGRST002`(스키마 캐시를 못 읽음) |
| 4 | 8-6 시험 객체를 남겨 `api` 스키마가 있는 상태 | `stop` 후 `start` (상태 검사 켬) | 약 15초, **종료 코드 0**. 10개 모두 실행, REST 조회 200 |
| 5 | 시험 정리 뒤 `api` 없음 | (상태 검사를 켠 `start`는 1과 같이 실패하므로 이후 실험은 `--ignore-health-check`로 기동) | - |

포트(127.0.0.1 TCP 연결 시험, 순서 2 직후): 54321·54322·54323·54324만 열림, **54327(analytics)은 닫힘**, 54320·54325·54326·54328·54329 닫힘.

판정: Vector 재시작 문제는 analytics를 꺼서 해소됨(일치). 상태 검사를 켠 `start`의 성공 조건은 `api` 스키마 존재뿐임을 확인했다(순서 1·4). 첫 마이그레이션이 `api` 스키마를 만들면 통과할 것으로 본다.

## 3. 8-6 DB 권한 모의 시험

기준: [로컬 준비](../local-setup.md)의 "배포 역할과 런타임 역할", "초기 모의 권한 시험" 행, [06](../06-security.md) 2·3절. 스크립트: `supabase/experiments/8-6-privileges.{ps1,sql}`, 정리 `8-6-privileges-cleanup.sql`.

### 3.1 시험 구성

| 구분 | 시험 객체 | 06의 대응 |
|---|---|---|
| 관리 계정 | `postgres`(로컬, superuser 아님·CREATEROLE·BYPASSRLS). 클라우드에서 마이그레이션을 돌리는 계정과 같은 수준 | 배포 경로 시작점 |
| 배포 전용 소유자 | `gt8_deployer` NOLOGIN·NOINHERIT·NOBYPASSRLS. 스키마·표·api 함수 소유 | 배포 전용 NOLOGIN 역할 |
| 배포 로그인 | `gt8_deploy_login` LOGIN. `gt8_deployer`에 SET만 허용, 상속 끔 | 배포 계정만 필요한 역할로 전환 |
| 함수 소유자 | `gt8_reader_owner`(회원 조회 진입점), `gt8_task_owner`(서버 작업) NOLOGIN·NOBYPASSRLS | 용도별 함수 소유자 |
| 런타임 | `gt8_runtime` LOGIN, 어떤 역할의 구성원도 아님. `gt8_private` USAGE와 `server_task` EXECUTE만 | Edge 등 서버 전용 연결(흉내) |
| 앱 역할 | `anon`, `authenticated`. PostgREST와 같게 `authenticator`로 접속한 뒤 SET ROLE, 토큰 클레임은 `request.jwt.claims`로 설정 | 공개·로그인 사용자 |
| 스키마 | `api`(노출 대상 이름, 임시), `gt8_private`(비노출 진입점), `gt8_core`(원표) | api / private / core |
| 표 | `gt8_core.items` (회원 두 명 U_A 2행·U_B 1행). ENABLE 후 FORCE RLS. 함수 소유자별 SELECT 정책만 | 원표, 기본 거절 |
| 함수 | api: `gt8_public_ping`, `gt8_my_items`(invoker → private), `gt8_not_granted`, `gt8_legacy`(기본값 회수 전 생성), `gt8_probe_extra` / private: `my_items`(definer, 토큰 sub의 행만), `server_task`·`other_task`(definer) | api invoker, private definer + 빈 search_path |

각 CHECK는 지정 주체의 **새 연결**(`\c`)에서 실행했다. Data API 시험은 게이트웨이(54321)로 publishable key와 실제 로그인 토큰을 써서 호출했다. 로그인 토큰은 관리 API로 번호 확정 시험 계정을 만들고 비밀번호 로그인으로 받았다(문자 발송 없음, 끝에 삭제).

### 3.2 역할별 허용·거절표 (최종 실행)

앱 역할과 런타임 (선별 부여 = 5단계에서 배포 역할·소유자가 부여한 뒤):

| 확인 | anon | authenticated | 런타임 | 근거 ID |
|---|---|---|---|---|
| core 원표 SELECT | 거절 | 거절 | 거절 | N01·N15 / A04·A14 / R04 |
| core 원표 직접 쓰기 (INSERT·UPDATE·DELETE) | 거절 | 거절 | 미시험(SELECT부터 거절) | N02·N16 / A15·A16 |
| 선별 부여 전 api 함수(`gt8_public_ping`, `gt8_my_items`) | 거절 | 거절 | 거절(api USAGE 없음) | N03·N06 / A01·A02 / R05 |
| 부여하지 않은 api 함수 `gt8_not_granted` | 거절 | 거절 | - | N05 / A17 |
| 기본값 회수 **전**에 만든 기존 함수 `gt8_legacy` | **허용**(PUBLIC 실행 권한이 남아 있음을 확인) | - | - | N04 |
| 같은 함수, PUBLIC 개별 회수 뒤 | 거절 | 거절 | - | N12 / A19 |
| 선별 부여 후 `gt8_public_ping` (anon·authenticated에 부여) | 허용 | 허용 | 거절 | N11 / A11 / R05 |
| 선별 부여 후 `gt8_my_items` (authenticated에만 부여) | 거절 | 허용, **본인 행만** (U_A 2행, U_B 1행, sub 없는 토큰 0행) | - | N13 / A12·B11·B12 |
| private 진입점 직접 호출 `gt8_private.my_items` | 거절 | 허용, api 경유와 같은 결과(2행) | 거절 | N07·N14 / A03·A13 / R03 |
| 서버 함수 `server_task` | - | 거절 | 허용(전체 3행 집계) | A18 / R01 |
| 다른 서버 함수 `other_task` | - | - | 거절. 자기에게 EXECUTE 부여 시도도 거절, 그 뒤에도 거절 | R02·R12·R13 |
| 배포 역할·함수 소유자로 SET ROLE | 미시험 | 거절 | 거절 | A20 / R06·R07 |
| DDL (api 함수, public 표, core 표, private 함수 생성) | 미시험 | 거절 | 거절 | A21·A22 / R08·R09·R10 |
| 담당 함수 소유자 변경 | - | - | 거절 | R11 |
| `auth.users` 직접 SELECT·UPDATE | - | 거절 | 거절 | A23·A24 / R14 |
| PUBLIC EXECUTE는 있으나 스키마 USAGE가 없는 함수 | 거절 | - | - | N09 |

배포·소유자 경로:

| 확인 | 결과 | 근거 ID |
|---|---|---|
| 배포 로그인이 전환 없이 스키마 생성 | 거절(상속 없음) | D01 |
| 배포 로그인 → `SET ROLE gt8_deployer` | 허용 | D02 |
| 배포 역할로 스키마·표·함수 생성, 기존 자동 권한 회수 | 허용 | D03 |
| 함수 소유자 변경, 새 소유자에게 스키마 CREATE 없음 | **거절** | D04 |
| 새 소유자에게 CREATE를 잠시 준 뒤 변경·즉시 회수 | 허용 | D05 |
| 배포 역할(소유자 아님)이 private 함수 EXECUTE 부여 | 거절 | G02 |
| 배포 로그인이 배포 역할을 거쳐 함수 소유자로 전환해 부여 | 허용 | G03 |
| 표 소유자, ENABLE만 켠 상태의 원표 SELECT | 허용 3행(소유자는 RLS 예외) | O01 |
| 표 소유자, FORCE 뒤 원표 SELECT | 허용 **0행**(소유자용 정책 없음 = 기본 거절) | O02 |
| 표 소유자, FORCE 뒤 INSERT | 거절(RLS 위반) | O03 |

카탈로그 대조:

| 확인 | 결과 | 근거 ID |
|---|---|---|
| `gt8_core.items` ENABLE·FORCE RLS | 둘 다 켜짐 | K10 |
| api 함수 5개 SECURITY INVOKER + `search_path` 빈 값 | 5개 | K11 |
| private 함수 3개 SECURITY DEFINER + `search_path` 빈 값 + 소유자 NOLOGIN·NOBYPASSRLS | 3개 | K12 |
| 시험 역할 중 BYPASSRLS·SUPERUSER·CREATEROLE·CREATEDB | 0개 | K13 |
| 런타임이 구성원인 역할 수 | 0개 | K14 |
| 배포 역할의 전역 함수 기본 권한 회수 기록 | 있음 | K15 |
| 기본값 회수 전 함수의 PUBLIC EXECUTE | 있음 | K01 |
| **스키마 단위 회수만** 한 뒤 만든 함수의 PUBLIC EXECUTE | **있음**(전역 기본값이 그대로 적용) | K02 |
| 전역 회수 뒤 만든 함수, 스키마에 anon 추가 기본 부여가 있을 때 | PUBLIC 없음, **anon만 EXECUTE**(스키마 추가 부여가 따로 남음) | K03 |

Data API 실제 호출(publishable key, 로그인 토큰):

| ID | 주체 | 요청 | 결과 |
|---|---|---|---|
| H01 | anon | `rpc/gt8_public_ping` | 200 |
| H02 | anon | `rpc/gt8_my_items` | 401 `42501` |
| H03 | anon | `rpc/gt8_not_granted` | 401 `42501` |
| H04 | anon | `rpc/gt8_legacy` (PUBLIC 회수 뒤) | 401 `42501` |
| H05 | anon | 원표 GET, `Accept-Profile: gt8_core` | 406 `PGRST106` (노출 스키마 아님) |
| H06 | anon | private 함수 RPC, `Content-Profile: gt8_private` | 406 `PGRST106` |
| H11 | authenticated | `rpc/gt8_public_ping` | 200 |
| H12 | authenticated | `rpc/gt8_my_items` | 200, 본인 행 2개만 |
| H13 | authenticated | `rpc/gt8_legacy` | 403 `42501` |
| H14 | authenticated | `rpc/gt8_not_granted` | 403 `42501` |
| H15 | authenticated | api에 없는 원표 GET | 404 `PGRST205` |
| H16 | authenticated | 원표 직접 쓰기, `Content-Profile: gt8_core` | 406 `PGRST106` |
| H17 | authenticated | 서버 전용 private 함수 RPC | 406 `PGRST106` |
| H18 | authenticated | `auth.users` GET, `Accept-Profile: auth` | 406 `PGRST106` |

참고 시험(public 스키마 자동 권한): 관리 계정이 `public`에 만든 새 표에는 기본 권한으로 anon·authenticated 권한이 자동으로 붙었고(X01), anon이 RLS 없는 그 표에 바로 INSERT할 수 있었다(X02). `api.auto_expose_new_tables`를 설정하지 않은 상태(생성 기본: 켬)다. 시험 표는 바로 지웠다.

### 3.3 첫 실행 결함과 재실행

| 실행 | 기대와 다름 | 원인 | 조치 |
|---|---|---|---|
| 1회차 | SQL 6건(G03 → A12·A13·B11·B12·R01), HTTP 1건(H12) | 스크립트 결함. 함수 소유자에게 자기 스키마(`gt8_private`) USAGE가 없어 소유자로 전환해도 EXECUTE를 부여하지 못함(`permission denied for schema`). 그 뒤 부여에 기대던 6건이 연쇄로 거절 | 소유자에게 `gt8_private` USAGE 부여를 추가 |
| 1회차 | A24가 권한 오류가 아닌 `UPDATE requires a WHERE clause`로 거절 | 로컬 DB의 WHERE 없는 UPDATE 차단(safeupdate로 보임)이 권한 검사보다 먼저 걸림 | 조건을 붙여 권한 오류(`permission denied for table users`)를 확인 |
| 2회차 이후 | 없음 (SQL 74/74, HTTP 14/14) | - | 이후 실행기 대기 조건을 "시험 함수가 스키마 캐시에 보일 때"로 바꾼 최종본도 다시 실행해 같은 결과 |

### 3.4 확인한 사실과 설계 영향

| 번호 | 사실 | 근거 | 06·문서와의 관계 |
|---|---|---|---|
| 8-6-a | 함수의 전역 PUBLIC EXECUTE 기본값은 **스키마 단위 회수로 지워지지 않는다**. 역할별 전역 회수가 따로 필요하고, 회수 전에 있던 함수는 개별 REVOKE가 필요하다 | K01·K02·N04·N12 | 06 2절 2항과 일치. 마이그레이션에 전역 회수 + 기존 객체 회수 둘 다 넣어야 함 |
| 8-6-b | 스키마별 **추가** 기본 부여는 전역 회수 뒤에도 따로 적용된다 | K03 | 06 2절 2항 "각 스키마의 추가 기본 부여도 제거"와 일치 |
| 8-6-c | 함수 소유자를 바꾸려면 새 소유자가 그 스키마의 **CREATE** 권한을 가져야 한다. 소유자가 EXECUTE를 부여하려면 그 스키마 **USAGE**가 필요하다. 소유자가 아닌 배포 역할은 부여하지 못한다 | D04·D05·G02·G03·3.3 | 06은 "소유자는 실제 사용하는 열·함수만"이라 함. 배포 거래 안에서 CREATE를 잠시 주고 회수하는 순서가 필요(결정·문서 반영 필요) |
| 8-6-d | FORCE RLS에서는 표 소유자도 정책이 없으면 0행·쓰기 거절 | O01~O03 | 06 2절 4항과 일치 |
| 8-6-e | 관리 계정 `postgres`는 `auth` 스키마 USAGE를 다른 역할에 부여할 수 없다(GRANT OPTION 없음). 따라서 전용 함수 소유자는 `auth.uid()`를 부를 수 없다. 시험 함수는 `request.jwt.claims`의 sub를 직접 읽었다 | K16 | 06 3절의 check_actor·정책 함수 구현 방식에 영향(4.9의 결정과 함께) |
| 8-6-f | `postgres`가 `public`에 만든 새 표·함수·시퀀스에는 anon·authenticated 권한이 기본으로 붙는다 | X01·X02, 기본 권한 카탈로그 | 앱 객체를 public에 두지 않으면 직접 영향은 없음. `api.auto_expose_new_tables` 값은 첫 마이그레이션 전에 결정 필요 |
| 8-6-g | `postgres`가 만든 역할에는 ADMIN 자격만 자동으로 생기고 SET·상속은 없다(PG 16 이후 동작, `createrole_self_grant` 빈 값) | 카탈로그의 구성원 표 | 소유자 전환이 필요한 배포 절차는 SET 자격을 명시적으로 줘야 함(4.9 C06에서 재확인) |

미확인·범위 밖: 컨테이너 안 루프백 접속은 trust 인증이라 시험 로그인 역할의 암호 인증은 시험하지 않았다. 실제 Edge Function의 DB 연결은 시험하지 않았다(런타임 LOGIN 역할로 흉내만 냄). 실제 28개 테이블과 54개 호출의 회귀는 구현 후 범위다. 개발 클라우드 대조는 프로젝트가 없어 미확인이다.

## 4. 8-7 Auth 실험

같은 브랜치의 다음 커밋에서 추가한다. 실행은 마쳤고 결과는 그 커밋의 기록에 적는다.
