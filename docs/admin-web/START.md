# 관리자 웹앱 개발 시작 안내

사용자가 "관리자 웹앱 개발 시작하자"라고 하면 이 문서부터 읽는다. 이전 대화를 볼 수 없는 새 세션이 저장소만으로 시작할 수 있게 적었다. 자세한 내용은 연결된 원본에 있고, 이 문서와 원본이 다르면 원본이 맞다. 2026-12-26 기준이다. 무엇을 어떤 순서로 만들지는 [구현계획](implementation-plan.md)에 있다.

[1 지금 상태](#state) · [2 가장 먼저 할 일](#first) · [3 읽을 순서](#read) · [4 PC 준비](#pc) · [5 서버와 DB 켜기](#run) · [6 개발 순서](#order) · [7 역할과 요청](#roles) · [8 일하는 방식](#work) · [9 남은 일](#left)

<a id="state"></a>

## 1. 지금 상태

- 기획, 화면 명세, 눌러 보는 HTML 시안은 끝났다. 웹앱은 저장소 루트의 `admin-gym-webapp/`에 있다. **단계 1(로그인, 화면 틀, 센터 목록)과 단계 2(회원과 수업 조회)가 끝났다. 단계 3(등록 승인, 수업 개설, 수강권 등록)도 실제 서버로 확인해 `main`에 올렸고(feacb86), 사용자의 화면 확인과 앱 관리자 확인(3-6)이 남았다. 단계 4(출석, 대리 취소, 폐강, 공지)도 실제 서버로 확인해 `main`에 올렸고(6d8b5fe), 앱 관리자와 실제 휴대폰으로 보는 것은 사용자가 나중에 한다. 단계 5(수강권 상세, 수업 수정, 템플릿)도 실제 서버로 확인해 `main`에 올렸다(65bea41). 그동안 나온 수업 수정(5-3)과 공지 수정(4-5)의 경미한 지적을 고친 것은 가짜 응답의 전체 화면 시험을 포함한 마지막 검증을 통과했다. 실제 서버로는 다시 보지 않았다. 앱 관리자의 회수는 사용자가 나중에 한다. 단계 6(직원, 예약 규칙, 대시보드, 처리 이력)도 실제 서버로 확인해 `main`에 올렸다(6115639). 전체 검증의 경미한 지적을 고친 것은 가짜 응답의 전체 화면 시험을 포함한 마지막 검증을 통과했다. 실제 서버로는 다시 보지 않았다. 사유와 전후 값의 표시, 앱 관리자, 실제 휴대폰은 사용자가 나중에 본다. 단계 7(앱 관리자 업무와 계정)도 가짜 응답의 전체 화면 시험을 포함한 검증을 통과해 `main`에 올렸다(6916ad8). 실제 서버로는 코치의 비밀번호 변경과 역할별 차단만 확인했고, 그 뒤에 고친 것은 실제 서버로 다시 보지 않았다. 앱 관리자와 최고 관리자가 하는 일, 인증 앱 다시 등록, 실제 휴대폰은 사용자가 나중에 본다. 단계 8(전체 점검)도 점검과 고침을 마치고 가짜 응답의 전체 화면 시험을 포함한 검증을 통과해 `main`에 올렸다(6dce1be). 앱 관리자로 하는 확인, 회원 앱 화면, 실제 휴대폰과 Safari는 아직 확인하지 않았다.** 켜는 법은 [그 폴더의 README](../../admin-gym-webapp/README.md), 진행 상태는 [구현계획 2절](implementation-plan.md#stages)에 있다.
- 화면 결정은 U1~U199, 서버 계약은 V40 기준이다. 베타 화면에 필요한 서버 기능은 모두 구현돼 있고, 예약 규칙의 1년 상한(U89)도 V39에서 적용됐다. 회원 번호는 V40부터 국가 번호 없이 `010` 뒤 8자리로 저장하고 응답한다.
- [로드맵](../plan/roadmap.md)이나 [12단계 계획](../plan/stages/12-admin-web.md)에는 서버 기능이 덜 된 때의 설명이 남아 있다. 구현 여부는 [07 API 명세](../backend/07-api-specification.md)와 [openapi.json](../../contracts/openapi.json)으로 본다.

<a id="first"></a>

## 2. 가장 먼저 할 일

1. [AGENTS.md](../../AGENTS.md)를 읽는다. 이 저장소의 작업 규칙이다.
2. 최신 `main`을 받아 작업 폴더를 그 상태로 옮긴다. 먼저 받아서 상태를 본다. 작업 트리에 변경이 있으면 지우지 말고 사용자에게 알린다.

   ```sh
   git fetch origin main
   git status -sb
   git log -1 --oneline origin/main
   ```

   `git fetch`만으로는 폴더의 파일이 바뀌지 않는다. 변경이 없으면 둘 중 하나를 한다.

   ```sh
   # main을 체크아웃한 폴더
   git merge --ff-only origin/main

   # 작업용 워크트리: 최신 main에서 피처 브랜치를 만든다
   git switch --no-track -c <브랜치> origin/main
   ```

3. **[구현계획](implementation-plan.md#stages)의 단계 상태를 본다.** 계획은 사용자가 확정했다(2026-12-23). [단계 0](implementation/stage-0-prepare.md)부터 차례로 하고, 이미 시작했으면 끝나지 않은 단계부터 잇는다([6절](#order)). 로컬 시험 자료는 `seedLocal` 명령으로 넣는다([시험 자료 넣기](../../backend/README.md#seed-local)). 앱 관리자를 먼저 만들고 그 뒤에 돌린다. 순서는 [5절의 로컬 계정 만들기](#accounts)에 있다. `supabase/` 폴더의 옛 시드는 이 도구가 아니다.
4. Orca를 쓴다. [AGENTS.md](../../AGENTS.md)의 워커 규칙을 그대로 따른다.

<a id="read"></a>

## 3. 읽을 순서

한꺼번에 다 읽지 않는다. 1~4를 먼저 읽고, 나머지는 만들 화면에 해당하는 곳만 읽는다.

| 순서 | 문서 | 볼 것 |
|---|---|---|
| 1 | [화면 흐름](screen-flows.md) | 표시 읽는 법([1절](screen-flows.md#scope)), 결정표 U1~U199([2.1절](screen-flows.md#premise)), [화면 목록](screen-flows.md#screens) |
| 2 | [기술 스택](../foundation/01-tech-stack.md#4-관리자-웹-admin-gym-webapp) 4절 | Vite·React·TypeScript와 라이브러리 버전. [5절 버전 고정 규칙](../foundation/01-tech-stack.md#5-버전-고정-규칙)도 본다. **이미 확정됐으니 다시 묻지 않는다** |
| 3 | [공통 명세](screen-specs-common.md) | 화면 틀, [폭별 배치](screen-specs-common.md#responsive), 확인창, [오류 처리](screen-specs-common.md#errors) |
| 4 | [시안 안내](flows/README.md) | 여는 법, 화면과 파일, 파일 구조, 상태 목록 |
| 5 | 화면별 명세 | [로그인·계정·예약 규칙](screen-specs-account-settings.md), [회원·수강권](screen-specs-members.md), [수업](screen-specs-classes.md), [수업 템플릿](screen-specs-class-templates.md), [공지](screen-specs-announcements.md), [직원](screen-specs-staff.md), [앱 관리자](screen-specs-app-admin.md) |
| 6 | [시안 문구 목록](flows/temp-phrases.md) | 파일 이름은 임시지만 문구는 모두 확정됐다 |
| 7 | 서버 계약 | [07 7절 관리자 웹](../backend/07-api-specification.md#admin), [openapi.json](../../contracts/openapi.json), [생성 코드 쓰는 법](../../contracts/README.md#admin-auth) |

- **시안 여는 법** · [flow-1-login.html](flows/flow-1-login.html)이나 [flow-5-dashboard.html](flows/flow-5-dashboard.html)을 브라우저로 연다. 설치할 것은 없다. 왼쪽 어두운 부분은 폭·역할·상태를 바꾸는 조작판이고 제품 화면이 아니다. `proto/` 폴더도 제품으로 옮기지 않는다.
- 시안과 명세가 다르면 명세가 맞다. 명세의 [확정]은 그대로 따르고, [제안]은 특별한 이유가 없으면 따른다.

<a id="pc"></a>

## 4. PC 준비

운영체제를 먼저 확인하고, 없는 것만 에이전트가 직접 설치한다. 관리자 암호나 로그인처럼 사용자만 할 수 있는 것만 부탁한다.

| 프로그램 | 버전 | 확인 |
|---|---|---|
| Git | 정해진 버전 없음 | `git --version` |
| Node.js와 npm | Node 24.5 이상의 24 계열([이유](implementation-plan.md#node)) | `node -v` |
| JDK | 21 | `java -version` |
| Docker | Docker Desktop. Windows는 WSL2 엔진. `docker compose` 포함 | `docker compose version`, `docker info` |

- Gradle은 따로 설치하지 않는다. `backend/`의 래퍼가 알맞은 버전을 받는다. 메모리는 16GB를 권장한다.
- Windows의 자세한 점검은 [로컬 준비의 사전점검](../backend/local-setup.md#읽기-전용-사전점검)을 따른다. 다른 운영체제에서 켜 본 기록은 없다.
- 커밋에 쓸 이름과 이메일(`git config user.name`, `git config user.email`)이 없으면 지어내지 말고 사용자에게 묻는다. 공개 저장소라 커밋에 적힌 값이 그대로 공개된다.

<a id="run"></a>

## 5. 서버와 DB 켜기

아래는 저장소의 설정과 문서를 대조해 옮긴 명령이다. 이 안내를 쓰며 다시 실행해 보지는 않았다. 막히면 [backend/README의 로컬 실행](../../backend/README.md#로컬-실행)을 본다.

1. Docker를 켜고 DB를 띄운다. 포트 55432와 8080이 비어 있어야 한다.

   ```sh
   cd backend
   docker compose up -d
   docker compose ps
   ```

2. `db`가 `healthy`면 같은 폴더에서 서버를 띄운다. 이 창은 켜 둔다. DB 표는 서버가 시작할 때 자동으로 만들어진다.

   ```powershell
   # Windows PowerShell
   $env:GYM_SERVER_ADDRESS="127.0.0.1"
   .\gradlew.bat --no-daemon bootRun --args='--spring.profiles.active=local'
   ```

   ```sh
   # macOS, Linux, Git Bash
   GYM_SERVER_ADDRESS=127.0.0.1 ./gradlew --no-daemon bootRun --args='--spring.profiles.active=local'
   ```

   `GYM_SERVER_ADDRESS`는 이 PC에서만 접속되게 한다. 빼면 같은 와이파이의 다른 기기에도 열린다.

   워커가 `orca terminal create`로 연 창은 그 워커의 창이 닫힐 때 함께 닫힌다. 다음 워커도 서버를 쓰도록 `orca terminal create --title "gym-server" --keep-open`으로 서버 전용 창을 열고 그 창에서 위 명령을 실행한다. 새로 띄우기 전에 3의 확인으로 이미 켜져 있는지 본다.

   `--no-daemon`을 빼면 `bootRun`이 다른 창의 `gradlew`가 띄워 둔 Gradle 데몬을 다시 쓸 수 있고, 그러면 그 창이 닫힐 때 서버도 꺼진다. 서버를 켠 워커의 창이 닫힌 뒤 3의 확인을 한 번 더 한다. 서버가 켜져 있는 동안에는 `gradlew --stop`을 쓰지 않는다.
3. 다른 창에서 `curl http://localhost:8080/actuator/health`의 `status`가 `UP`인지 본다. PowerShell에서는 `curl.exe`로 적는다.
4. 로그인할 계정이 없으면 아래 [로컬 계정 만들기](#accounts)를 한 번 한다. 센터, 직원, 회원, 수업 같은 시험 자료는 앱 관리자를 만든 뒤 `backend/`에서 아래 명령으로 넣는다. 서버는 켜 두어도 된다. 다시 돌리면 있는 자료는 두고 수업이 없는 날만 채운다. 들어가는 자료와 로그인 정보는 [시험 자료 넣기](../../backend/README.md#seed-local), 도구에 없어 손으로 더할 것은 [구현계획 6.4절](implementation-plan.md#testdata)에 있다.

   ```powershell
   .\gradlew.bat seedLocal
   ```

5. 끝낼 때는 서버 창에서 `Ctrl+C`를 누른다. DB만 멈추려면 `docker compose stop`이다. `docker compose down -v`는 넣은 자료를 모두 지운다.

<a id="accounts"></a>

**로컬 계정 만들기** · DB에 한 번만 하면 된다. 명령의 원본은 [관리자 인증 실행](../../backend/README.md#admin-auth)이고, 아래 명령과 서버 호출의 순서는 2026-12-23에 Windows의 빈 임시 DB에서 웹 화면 없이 확인했다. `seedLocal`은 그 뒤에 더해져 이 확인에 들어 있지 않다. 첫 QR은 웹 로그인 화면에서 보므로 2부터는 [웹앱을 켜고](../../admin-gym-webapp/README.md) 한다. `seedLocal`을 먼저 돌려 앱 관리자 `local-app-admin`이 이미 생겼으면 1을 건너뛰고 그 계정으로 2부터 한다.

1. **앱 관리자** · 서버를 한 번 띄워 DB 표가 만들어진 뒤, 다른 PowerShell 창의 `backend/`에서 실행한다. 로컬에서는 DB 배포 계정 `postgres`를 운영 접속 계정으로 쓴다.

   ```powershell
   .\gradlew.bat bootJar
   $env:GYM_OPERATOR_DB_URL="jdbc:postgresql://127.0.0.1:55432/gym"
   $env:GYM_OPERATOR_DB_USER="postgres"
   java -jar build/libs/gym-backend-0.0.1-SNAPSHOT.jar admin-bootstrap create
   ```

   아이디, DB 비밀번호, 새 비밀번호, 확인을 차례로 묻는다. DB 비밀번호는 [application-local.yml](../../backend/src/main/resources/application-local.yml)의 `flyway.password` 기본값이다. 아이디는 영문·숫자·점·밑줄·하이픈 4~30자, 비밀번호는 8자 이상에 영문 대문자·소문자·숫자·특수문자를 모두 넣는다. **직접 입력하는 창에서만 돌아간다.** 에이전트는 일반 명령 실행 대신 `orca terminal create`로 연 창에 `orca terminal send`로 입력하고, 이 PC에서만 쓸 아이디와 비밀번호를 정해 사용자에게 알려 준다.
2. **첫 로그인** · 로그인 화면에서 앱 관리자로 로그인하면 비밀번호 다음에 QR이 나온다. 사용자가 휴대폰의 인증 앱으로 스캔하고 6자리를 넣는다. 등록은 처음 한 번이다. QR은 화면에만 보여 주고 [파일로 저장하거나 기록하지 않는다](../../contracts/README.md#v35-app). 다시 등록하려면 위 명령의 끝을 `admin-bootstrap recover --reset-otp`로 바꾼다.
3. **센터와 직원** · `seedLocal`을 돌리면 센터 둘과 최고 관리자 둘, 코치 하나가 생긴다. 1의 앱 관리자와 2의 인증 앱 등록은 그대로다. 도구의 최고 관리자는 임시 비밀번호가 아니므로, 임시 비밀번호로 처음 로그인하는 화면을 보려면 센터와 최고 관리자를 하나 더 만든다. 인증 앱 등록을 마친 뒤 아래 스크립트에서 앱 관리자로 로그인해 [센터 생성 AM4](../backend/07-api-specification.md#platform-centers), [최고 관리자 발급 AM-head](../backend/07-api-specification.md#staff-accounts)를 차례로 부른다. 발급 응답에 한 번만 나오는 임시 비밀번호로 로그인해 새 비밀번호로 바꾸고 다시 로그인하면 된다. 코치를 더할 때는 최고 관리자가 ST2로 발급한다.

센터와 직원 계정을 만드는 화면은 나중에 만든다. 그 전에 도구에 없는 계정을 더할 때는 [생성 클라이언트](../../contracts/README.md#admin-auth)를 부르는 작은 스크립트를 커밋하지 않고 쓴다. 브라우저 밖에서는 `Origin: http://localhost:5173`과 `X-Admin-Request: 1` 헤더를 직접 넣고, 로그인 응답의 쿠키를 번호 확인 호출에 이어 보낸다. QR 등록은 2에서 끝났으므로 스크립트에서 하지 않는다. 앱 관리자 로그인의 6자리는 사용자에게 받는다.

**비밀값** · 로컬은 저장소에 있는 개발용 기본값으로 켜지므로 만들 것이 없다. 이 값은 운영에 쓰지 않는다. 바꿔야 하면 `backend/.env`나 환경 변수에만 두고 문서·커밋·대화에 값을 적지 않는다. 이름은 [설정과 비밀값](../../backend/README.md#설정과-비밀값), 인증 앱 열쇠를 만드는 법은 [인증 앱의 열쇠](../../backend/README.md#admin-otp-keys)에 있다.

**웹앱을 서버에 붙일 때**

- 로컬 서버는 `http://localhost:5173`에서 온 관리자 요청만 받는다. 웹앱은 Vite 기본 포트 5173으로 띄우고 주소창에도 `127.0.0.1`이 아니라 `localhost`를 쓴다. 서버 주소는 `http://localhost:8080`이다.
- 로그인 유지 쿠키는 HTTPS용(`Secure`)으로 온다. Chrome과 Edge가 `localhost`에서 이 쿠키를 받고 다시 보내는 것은 확인했다.
- 호출 코드는 [contracts/generated/admin](../../contracts/generated/admin/index.ts)을 가져다 쓰고 손으로 고치지 않는다. 접근 토큰은 메모리에만 둔다. 순서와 예시는 [관리자 인증과 생성 클라이언트](../../contracts/README.md#admin-auth)에 있다.
- 앱 관리자는 로그인할 때 인증 앱의 6자리 번호가 필요하고 끄는 설정은 없다. [로컬에서 로그인하기](../../backend/README.md#admin-otp-keys)를 따른다.

<a id="order"></a>

## 6. 개발 순서

[12단계 계획의 개발과 인수 순서](../plan/stages/12-admin-web.md#개발과-인수-순서)를 바탕으로 [구현계획](implementation-plan.md#stages)이 단계를 나눴다. 단계와 순서는 사용자가 정했다(2026-12-23). 단계마다 할 일, 시험 자료, 완료 기준은 연결된 문서에 있다.

0. **[준비](implementation/stage-0-prepare.md)** · PC, 서버, 앱 관리자 계정, 쿠키 확인
1. **[기본 틀·로그인·센터 확인](implementation/stage-1-frame-login.md)** · 프로젝트를 만들고 TypeScript를 `~6.0.3`으로 맞춘 뒤 빌드를 확인하고, 로그인과 센터 확인을 붙인다
2. **[조회 화면](implementation/stage-2-lookup.md)** · 회원 목록·상세, 수업 일정, 수업 상세·명단을 보기만
3. **[등록 승인 → 수업 종류와 수업 개설 → 수강권 등록](implementation/stage-3-join-class-pass.md)**
4. **[출석·대리 취소·폐강·공지](implementation/stage-4-attendance-notice.md)**
5. **[수강권 상세·수업 수정·템플릿](implementation/stage-5-class-pass-more.md)**
6. **[직원·예약 규칙·대시보드·이력](implementation/stage-6-staff-status.md)**
7. **[앱 관리자 업무와 계정](implementation/stage-7-platform-account.md)**
8. **[전체 점검](implementation/stage-8-final-check.md)**

한 번에 한 단계씩 구현과 검증을 끝내고 다음으로 간다 [제안]. 사용자의 화면 확인은 기다리지 않고, 확인할 것을 모아 두었다가 나중에 본다(사용자가 2026-12-24에 정했다). [구현계획](implementation-plan.md)은 사용자가 확정했고(2026-12-23), 지금 어느 단계인지는 [2절의 표](implementation-plan.md#stages)에 있다. 단계 1은 빌드가 되고, 앱 관리자와 최고 관리자가 로컬 서버에 로그인해 각자의 센터 확인까지 가면 끝난 것으로 본다.

회원 앱에서 예약까지 확인하는 단계는 회원 앱이 준비된 뒤에 한다. 그 전에는 관리자 화면과 서버 응답으로 확인한다.

<a id="roles"></a>

## 7. 역할과 백엔드에 요청하는 법

- 이 PC의 세션은 **관리자 웹만** 고친다. 폴더는 `admin-gym-webapp/`과 `docs/admin-web/`이고, 백엔드에 보내는 요청 파일은 `docs/requests/`에 둔다.
- 백엔드 코드와 `contracts/`는 다른 PC의 백엔드 세션만 고친다. 여기서는 `main`을 받아 실행만 한다. 서버와 DB는 PC마다 따로 켜므로 자료도 서로 다르다.
- PC가 달라 세션끼리 메시지가 닿지 않는다. 확정된 계약은 `main`의 `docs/backend/`와 `contracts/`로 받는다.
- 서버에 필요한 것이 생기면 [요청 문서 안내](../requests/README.md)를 읽고 `docs/requests/`에 요청 파일을 하나 만들어 `main`에 올린다. 사용자에게 백엔드 세션에 "요청 확인해줘"라고 말해 달라고 알린다. 답변은 같은 파일에 온다. 확인해 문제가 없으면 그 파일을 지워 올린다. [이전 요청 Q-1~Q-80](backend-requests.md)은 기록이므로 새 요청을 적지 않는다.
- 사용자가 새로 정한 것은 [결정표](screen-flows.md#premise)에 **U200부터** 적고 해당 화면 명세도 고친다. 번호를 쓰기 전에 최신 `main`의 마지막 번호를 확인한다.

<a id="work"></a>

## 8. 일하는 방식

- 답변, 보고, 질문은 한국어로 한다. 내부 용어나 번호 대신 사용자에게 실제로 무슨 일이 생기는지 설명한다.
- 결정을 묻기 전에 이미 정한 기록이 있는지 결정표와 명세에서 찾는다.
- 드문 장애까지 막는 방어적 설계보다 단순한 방식을 고른다. 목록을 보고 다시 하면 되는 일은 막지 않는다.
- 조사 메모나 초안 같은 중간 자료는 검증을 되풀이하지 않는다. 결과물의 검증과 수정 뒤 재검증은 [AGENTS.md](../../AGENTS.md)의 작업 순서를 따른다.
- 프로그램 설치와 서버·Docker 실행은 에이전트가 직접 한다.
- `main`만 푸시한다. **병합하지 않은 작업은 다른 PC에서 보이지 않는다.** 하루를 마치거나 PC를 옮기기 전에 병합하지 않은 것이 있으면 사용자에게 알린다.
- 병합이 끝난 브랜치와 워크트리는 AGENTS.md의 절차로 정리한다.
- 저장소가 공개다. 개인 정보, PC 경로, 비밀값, 실제 회원 자료를 커밋하지 않는다.
- 나머지는 [AGENTS.md](../../AGENTS.md)를 따른다.

<a id="left"></a>

## 9. 남은 일

| 언제까지 | 할 일 |
|---|---|
| 실제 센터 시험 전 | 배포 공급자와 실제 주소 결정 |
| 출시 전 | 화면에 넣을 운영 연락처 결정, 기록 보관 기간의 법적 확인 |
| 웹앱을 만든 뒤 | 실제 휴대폰, Safari, 화면 읽기 프로그램 확인. 안드로이드는 [USB로 이어 본다](../../admin-gym-webapp/README.md#휴대폰으로-보기). 아이폰은 [같은 와이파이에서 HTTPS로 연다](../../admin-gym-webapp/README.md#아이폰). 둘 다 실제 기기로는 아직 확인하지 않았다 |
| 베타 이후 | 처리된 신청 이력(AW-14), 정원 변경(AW-25), 대리 예약(AW-26), 센터 수강권 목록(AW-32). 시안도 아직 없다 |
