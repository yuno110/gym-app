# 단계 0 · 준비

[구현계획](../implementation-plan.md) · 다음 [단계 1](stage-1-frame-login.md)

웹앱 코드를 만들기 전에 PC, 서버, DB, 앱 관리자 계정을 준비하고 로그인 쿠키가 동작하는지 먼저 확인한다. PC마다 사정이 다르므로 아래는 "이 상태가 되어야 한다"는 조건과 확인 방법이다. 이미 조건을 만족하면 확인 결과만 보고하고 넘어간다.

## 목표와 결과

- **사용자에게 보이는 결과** · 이 단계만으로 보이는 화면은 없다. 끝나면 로컬 서버가 켜지고, 단계 1의 로그인 화면이 붙을 준비가 된다.
- **시작 조건** · 최신 `main`을 받았다. [구현계획](../implementation-plan.md)은 사용자가 이미 확정했다(2026-12-23).
- **범위** · 프로그램 설치, 서버·DB 켜기, 앱 관리자 생성, 쿠키 확인, 문서의 옛 표시 고치기.
- **제외** · `admin-gym-webapp/` 만들기(단계 1), 인증 앱의 QR 등록(작업 1-6), 센터와 직원 계정 만들기(작업 1-6), `backend/`와 `contracts/` 수정.

## 작업 목록

| 번호 | 작업 | 선행 | 결과물 |
|---|---|---|---|
| [0-1](#t0-1) | 프로그램 준비 | 없음 | 확인 명령의 결과 |
| [0-2](#t0-2) | DB와 서버 켜기 | 0-1 | 헬스 체크 결과, 서버 창 |
| [0-3](#t0-3) | 앱 관리자 만들기 | 0-2 | 로컬 전용 계정 하나 |
| [0-4](#t0-4) | `localhost`에서 Secure 쿠키 확인 | 0-3 | 두 쿠키가 저장되고 다시 전송되는지의 판정 |
| [0-5](#t0-5) | 문서의 옛 "아직" 표시 고치기 | 없음 | 문서 여섯 개의 수정 커밋 |

0-5는 나머지와 나란히 해도 된다. 단계 1의 작업 1-1은 0-1만 끝나면 시작할 수 있고, 작업 1-6에는 0-4까지 필요하다.

<a id="t0-1"></a>

## 0-1 프로그램 준비

| 항목 | 있어야 하는 상태 | 확인 | 맞지 않으면 |
|---|---|---|---|
| Git | 설치됨. `user.name`과 `user.email`이 있음 | `git --version`, `git config user.name`, `git config user.email` | 이름과 이메일은 지어내지 않는다. 공개 저장소에 그대로 남으므로 첫 커밋 전에 사용자에게 확인한다 |
| Node.js, npm | 24.5 이상의 24 계열([이유](../implementation-plan.md#node)) | `node -v`, `npm -v` | 24 계열 최신판을 설치한다 |
| JDK | 21. 서버를 켜는 창에서 21이 잡힘 | `java -version`, `backend/`에서 `.\gradlew.bat -version` | 다른 버전이 기본이면 서버 창에서만 `JAVA_HOME`과 `PATH`를 21로 바꾼다. PC 전체 설정은 바꾸지 않는다 |
| Docker | 최신 Docker Desktop(WSL2 엔진)이 켜져 있고 `docker compose`가 됨 | `docker compose version`, `docker info` | [아래 순서](#docker) |
| 포트 | 55432, 8080, 5173이 비어 있음 | PowerShell `Get-NetTCPConnection -LocalPort 55432,8080,5173 -ErrorAction SilentlyContinue` | 이미 켜 둔 이 저장소의 서버면 그대로 쓴다. 다른 프로그램이면 끄지 말고 보고한다 |

- 자세한 Windows 점검은 [로컬 준비의 사전점검](../../backend/local-setup.md#읽기-전용-사전점검)에 있다. 명령이 실패할 때만 연다.
- 관리자 승인 창이 뜨면 사용자에게 눌러 달라고 한다.

<a id="docker"></a>

**Docker Desktop 준비(Windows)** · Docker Desktop을 쓴다 [확정]([결정 P-3](../implementation-plan.md#decisions)). PC가 요구 버전에 못 미치면 Windows와 WSL을 올린다. WSL 안에 Docker Engine을 따로 넣거나 옛 Docker Desktop을 설치하지 않는다. 이미 Docker Desktop의 엔진으로 `docker info`가 되면(`Operating System`이 `Docker Desktop`) 이 절을 건너뛴다.

요구 버전은 2026-12-23에 [Docker 공식 설치 문서](https://docs.docker.com/desktop/setup/install/windows-install/)에서 확인했다. 바뀔 수 있으니 설치하기 전에 그 문서를 한 번 더 본다.

| 항목 | 요구 | 확인(PowerShell) |
|---|---|---|
| Windows 10 | 64비트 Pro·Enterprise·Education, 22H2(빌드 19045) | `(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').DisplayVersion`, `Get-CimInstance Win32_OperatingSystem \| Select-Object Caption, BuildNumber` |
| Windows 11 | 64비트 Pro·Enterprise·Education, 23H2(빌드 22631) 이상 | 같다 |
| WSL | 2.1.5 이상, WSL 2 기능 켜짐 | `wsl --version`, `wsl --status`. 버전이 나오지 않으면 Windows에 딸린 옛 WSL이라 업데이트해야 한다 |
| 가상화 | BIOS·UEFI에서 켜짐. SLAT를 지원하는 64비트 CPU | `(Get-CimInstance Win32_ComputerSystem).HypervisorPresent`가 `True`. `False`면 작업 관리자의 성능 → CPU에서 "가상화"를 본다 |
| 메모리 | 8GB(이 저장소는 16GB 권장) | `(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB` |
| Server 서비스 | 켜져 있고 시작 유형이 자동 | `Get-Service LanmanServer \| Select-Object Status, StartType` |

위에서부터 차례로 하고, 이미 맞는 단계는 건너뛴다.

1. **확인** · 표의 값을 모두 읽어 무엇을 올려야 하는지와 재시작이 필요할 수 있는 단계를 사용자에게 먼저 알린다.
2. **Windows** · 요구 버전보다 낮으면 Windows 업데이트로 올린다. Windows 10은 22H2까지 올린다. 재시작이 필요하다.
3. **WSL** · 관리자 PowerShell에서 WSL이 없으면 `wsl --install --no-distribution`, 있으면 `wsl --update`를 실행한다. 처음 설치하면 재시작이 필요하고, 업데이트도 재시작하라고 나올 수 있다. 끝나면 `wsl --version`을 다시 본다.
4. **Docker Desktop** · 공식 문서의 최신 설치 파일로 설치하고 WSL 2 엔진을 고른다. 처음 켤 때 나오는 이용 약관은 사용자가 읽고 동의한다. 에이전트가 대신 동의하지 않는다.
5. **확인** · `docker compose version`과 `docker info`가 되고 `docker info`의 `OSType`이 `linux`인지 본다.

- **재시작** · 재시작하면 열린 창과 실행 중인 워커가 모두 끝난다. 에이전트가 스스로 재시작하지 않는다. 먼저 오케스트레이터를 통해 사용자에게 알리고, 저장하지 않은 작업이 없는지 확인받고, 어디까지 했고 다음에 무엇을 할지 보고한 뒤 사용자가 재시작한다.
- Windows를 올릴 수 없거나 가상화를 켤 수 없으면 다른 방법을 고르지 말고 보고한다.
- 설치가 늦어져도 0-5와 작업 1-1~1-5는 할 수 있다.

**완료 기준** · 첫 표 다섯 줄의 확인 결과를 버전과 함께 보고했고 모두 조건을 만족한다. 사용자 이름, 이메일 값, 설치 경로는 보고와 문서에 적지 않는다.

<a id="t0-2"></a>

## 0-2 DB와 서버 켜기

명령의 원본은 [START 5절](../START.md#run)이다. 순서만 적으면 이렇다.

1. 이미 켜져 있는지 먼저 본다. `curl.exe -s http://localhost:8080/actuator/health`의 `status`가 `UP`이면 3으로 간다.
2. `backend/`에서 `docker compose up -d`를 실행하고 `docker compose ps`의 `db`가 `healthy`인지 본다. 서버는 다음 워커도 쓰도록 `orca terminal create --title "gym-server" --keep-open`으로 연 창에서 띄운다.

   ```powershell
   $env:GYM_SERVER_ADDRESS="127.0.0.1"
   .\gradlew.bat --no-daemon bootRun --args='--spring.profiles.active=local'
   ```

3. 기동 로그에서 마지막 마이그레이션이 V39인지 본다. 더 높으면 최신 `main`의 정상 상태다. 낮으면 옛 코드를 켠 것이므로 멈추고 보고한다.

- `GYM_SERVER_ADDRESS`를 빼면 같은 망의 다른 기기에도 열린다. 반드시 넣는다.
- `--no-daemon`도 반드시 넣는다. 빼면 `bootRun`이 다른 창의 `gradlew`가 띄워 둔 Gradle 데몬을 다시 쓸 수 있고, 그러면 그 창이 닫힐 때 서버도 꺼진다. 서버는 전용 창에서 켜고, 켠 워커의 창이 닫힌 뒤 헬스 체크를 다시 본다. 서버가 켜져 있는 동안에는 `gradlew --stop`을 쓰지 않는다.
- `docker compose down -v`는 넣은 자료를 모두 지운다. 사용자가 시키기 전에는 쓰지 않는다.

**완료 기준** · 헬스 체크의 `status`와 `components.db.status`가 모두 `UP`이다. 서버가 `127.0.0.1`에서만 듣는다(`Get-NetTCPConnection -LocalPort 8080 -State Listen`의 `LocalAddress`).

<a id="t0-3"></a>

## 0-3 앱 관리자 만들기

DB에 한 번만 한다. 명령은 [START의 로컬 계정 만들기 1](../START.md#accounts)을 그대로 쓴다. 시험 자료 도구 `seedLocal`보다 먼저 한다. 도구는 이미 있는 앱 관리자를 그대로 쓴다([시험 자료 준비](../implementation-plan.md#testdata)).

1. `backend/`에서 `.\gradlew.bat bootJar`를 실행한다.
2. **직접 입력하는 창에서만 돌아간다.** `orca terminal create`로 연 창에 `orca terminal send`로 입력한다. 일반 명령 실행으로는 되지 않는다.
3. 아이디, DB 비밀번호, 새 비밀번호, 확인을 차례로 넣는다. DB 비밀번호는 [application-local.yml](../../../backend/src/main/resources/application-local.yml)의 `flyway.password` 기본값이다.
4. 아이디는 영문 소문자·숫자·`.`·`_`·`-` 4~30자, 비밀번호는 8자 이상에 대문자·소문자·숫자·특수문자를 모두 넣는다. `local-`로 시작하는 아이디는 시험 자료 도구의 것과 헷갈리거나 겹치므로 쓰지 않는다. 이 PC에서만 쓸 값을 정해 사용자에게 직접 알려 준다. 저장소, 문서, 완료 보고에는 적지 않는다.

이미 앱 관리자가 있으면 `create`가 거절된다. `seedLocal`을 먼저 돌려 `local-app-admin`이 생긴 경우면 이 작업을 건너뛰고 그 계정을 쓴다. 비밀번호는 [backend/README](../../../backend/README.md#seed-local)에 있다. 그 밖의 계정이고 그 비밀번호를 모르면 [서버 운영 명령](../../../backend/README.md#admin-auth)의 `recover`를 쓴다. 인증 앱까지 초기화하는 `recover --reset-otp`는 사용자가 휴대폰을 바꿨을 때만 쓴다.

**완료 기준** · 명령이 성공으로 끝났거나, 이미 있는 앱 관리자를 쓰기로 했다. 로그인은 0-4에서 확인한다.

<a id="t0-4"></a>

## 0-4 localhost에서 Secure 쿠키 확인

관리자 로그인의 쿠키는 둘 다 `Secure`·`HttpOnly`·`SameSite=Strict`다. 로컬은 `http`라서 브라우저가 받는지 확인된 적이 없다. 받지 않으면 앱 관리자는 번호 단계를 통과하지 못하고, 모두가 새로고침마다 로그인이 풀린다. 그래서 화면을 만들기 전에 본다.

| 쿠키 | 언제 오나 | 어디에 쓰나 |
|---|---|---|
| `__Secure-gym-admin-otp` | 앱 관리자의 비밀번호가 맞았을 때(300초) | QR 받기, 번호 확인 |
| `__Secure-gym-admin` | 로그인을 마쳤을 때(30일) | 세션 갱신 |

QR 등록을 하지 않고 확인하는 방법이다. 저장소 밖 임시 폴더에 시험용 HTML 한 장을 두고 `http://localhost:5173`으로 띄운다. 서버가 받는 로컬 출처는 이 주소 하나다.

1. 페이지에서 `credentials: 'include'`, 헤더 `X-Admin-Request: 1`과 `Content-Type: application/json`으로 POST `/api/v1/admin/auth/login`을 부른다. 아이디와 비밀번호는 입력칸에서 받고 파일에 적지 않는다.
2. 응답 `data.step`이 `enroll`인지 본다. 이미 인증 앱을 등록했으면 `verify`다.
3. 바로 이어 `challengeId`로 POST `/api/v1/admin/auth/otp/enrollment`를 부른다.
   - `enroll`인데 200이면 쿠키가 저장되고 다시 전송된 것이다. 403 `ACCESS_DENIED`면 전송되지 않은 것이다.
   - 응답의 `qrPng`는 화면에 그리거나 기록하지 않는다. 상태 코드만 보고한다.
   - `verify`면 이 방법을 쓸 수 없다. 개발자 도구의 요청 헤더에 쿠키가 실렸는지만 본다. 값은 옮기지 않는다.
4. Chrome과 Edge에서 한다. Firefox가 있으면 함께 본다. Safari는 [단계 8](stage-8-final-check.md)의 확인 대상이다.
5. 임시 파일을 지우고 5173을 비운다.

비밀번호를 틀리면 실패로 쌓인다([잠금 피하기](../implementation-plan.md#lock)). 한 번에 맞게 넣는다.

**판정과 다음 행동**

| 결과 | 다음 |
|---|---|
| Chrome과 Edge에서 됨 | 단계 1을 그대로 진행한다 |
| 한쪽만 됨 | 되는 브라우저로 개발하고, 안 되는 브라우저를 [단계 8](stage-8-final-check.md)의 확인 항목에 적는다 |
| 둘 다 안 됨 | 작업을 멈추고 오케스트레이터에게 알린다. 로컬 HTTPS가 필요하다. 서버는 로컬 출처를 `http://localhost:5173`이나 정확한 HTTPS 주소만 받으므로([AdminBrowserFilter](../../../backend/src/main/java/com/gymapp/auth/AdminBrowserFilter.java)) 방법은 백엔드와 함께 정한다 |

`__Secure-gym-admin`은 같은 속성이라 같은 결과로 보되, 실제 확인은 [작업 1-6](stage-1-frame-login.md#t1-6)에서 새로고침으로 한다.

**완료 기준** · 브라우저별 판정을 표로 보고했다. 쿠키 값, 아이디, QR은 보고에 없다.

<a id="t0-5"></a>

## 0-5 문서의 옛 "아직" 표시 고치기

예약 규칙 네 시간 값의 1년 상한(U89)은 서버 V39에 적용됐다. 근거는 [07의 센터 설정 규칙](../../backend/07-api-specification.md#center-settings)과 [센터 생성 규칙](../../backend/07-api-specification.md#platform-centers)이다. 관리자 웹 문서에는 "아직 적용되지 않았다"와 "V38 기준"이 남아 있다. 확정한 최소 Node 버전도 START에 함께 옮긴다.

| 파일 | 고칠 곳 |
|---|---|
| [START.md](../START.md) | 1절의 "서버 계약은 V38 기준", "적용되지 않은 것은 … 하나다". 4절의 Node 24.3(24.5로, [이유](../implementation-plan.md#node)). 9절의 U89 행 |
| [screen-flows.md](../screen-flows.md) | 1절 구현 상태의 V38 표시, 결정표 U89의 "서버에는 아직 적용되지 않았고", F12의 "(서버 미적용)", 7.1절 39행과 7.4절 AM4행의 "서버 미적용" |
| [screen-specs-account-settings.md](../screen-specs-account-settings.md) | 2.3절의 "서버에는 이 상한이 아직 적용되지 않았다" 문단과 ④ 표 아래의 "서버에 적용되기 전까지 화면만 검사한다" |
| [screen-specs-app-admin.md](../screen-specs-app-admin.md) | 3.3절 ④ 표 설정 행, 규칙 글머리의 "서버 미적용 상태", 4.3절 원문 규칙 |
| [flows/README.md](../flows/README.md) | "서버 구현 여부" 절의 V38 표시와 "계약은 있지만 아직 적용되지 않은 것은 하나다" |
| [backend-requests.md](../backend-requests.md) | 머리글 "2026-12-23 현행"의 "1년 상한(U89)이 아직 적용되지 않았고", 39행(예약 규칙 변경)과 AM4행(센터 생성)의 "서버 미적용"과 "적용되면 …" |

- **그대로 두는 것** · 결정의 내용과 화면 동작. 화면이 저장 전에 막는 것, 이미 저장된 1년 초과 값은 바꾸지 않으면 받는 것, 센터 생성은 항상 최대 1년인 것은 바뀌지 않는다. 결정표의 원래 문장은 지우지 않고 "**이후 변경**"을 덧붙이는 이 저장소의 방식을 따른다.
- 고친 뒤 `docs/admin-web/`에서 `미적용`, `아직 적용`, `V38 기준`을 찾아 남은 곳을 보고한다. 공지처럼 "V38에서 구현됐다"는 사실 서술은 고치지 않는다.
- 경미한 문서 변경인지는 오케스트레이터가 배정할 때 정한다([AGENTS.md](../../../AGENTS.md#경미한-문서-변경)).

**완료 기준** · 여섯 파일만 바뀌었다. 상대 링크와 앵커가 모두 살아 있다. 바꾼 문장마다 V39 근거와 맞는다.

## 시험 자료

이 단계에 회원이나 수업 자료는 필요 없다. 시험 자료 도구 `seedLocal`은 여기서 돌리지 않는다. 앱 관리자를 만든 뒤 [작업 1-6](stage-1-frame-login.md#t1-6)에서 처음 돌린다([시험 자료 준비](../implementation-plan.md#testdata)).

## 위험

- **쿠키가 저장되지 않음** · 0-4에서 먼저 드러나게 했다. 나중에 알면 로그인 구조를 다시 짜야 한다.
- **앱 관리자 비밀번호를 잃음** · 0-3에서 정한 값을 사용자에게 알려 두지 않으면 복구 명령을 다시 돌려야 한다.
- **다른 세션의 서버를 끔** · 8080이 쓰이고 있으면 먼저 헬스 체크로 이 저장소의 서버인지 본다.

## 끝났을 때 사용자에게 보여 줄 것

서버가 켜졌다는 것, 앱 관리자 아이디와 비밀번호(직접 전달), 쿠키 확인 결과. 다음 단계에서 휴대폰 인증 앱으로 QR을 한 번 스캔해야 한다는 것을 미리 알린다.
