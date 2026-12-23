# 관리자 웹앱

센터 직원과 앱 관리자가 쓰는 웹앱이다. 무엇을 어떤 순서로 만드는지는 [구현계획](../docs/admin-web/implementation-plan.md)에 있다.

## 켜는 법

Node 24.5 이상의 24 계열과 설치된 Chrome이 필요하다. 이 폴더에서 실행한다.

```sh
npm ci
cp .env.example .env
npm run dev
```

`http://localhost:5173`을 연다. 서버가 이 주소의 요청만 받으므로 5173이 쓰이고 있으면 다른 포트로 옮기지 않고 실패한다. 먼저 켠 것을 끄고 다시 켠다. 다만 다른 프로그램이 5173을 IPv4(`127.0.0.1`)나 IPv6(`::1`) 한쪽으로만 쥐고 있으면 실패하지 않고 켜질 수 있다. 화면이 이상하면 `netstat -ano | findstr :5173`(맥은 `lsof -i :5173`)에서 LISTENING인 프로세스가 하나인지 본다. 로그인하려면 [백엔드](../backend/README.md)도 켜져 있어야 한다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 5173에서 개발 서버 |
| `npm run check` | 타입 검사, 린트, 로직 시험, 빌드. 하나씩은 `typecheck`, `lint`, `test`, `build` |
| `npm run e2e` | 가짜 응답 화면 시험(`e2e/`). 5174에서 따로 띄워 켜 둔 개발 서버와 실제 서버를 건드리지 않는다 |
| `npm run e2e:live` | 실제 로컬 서버에 붙는 시험(`e2e/live/`). 5173을 쓰고, 켜 둔 개발 서버가 있으면 그것을 쓴다 |

화면 시험은 PC에 설치된 Chrome으로 돈다. 브라우저를 따로 받지 않는다.

## 환경 변수

| 이름 | 값 |
|---|---|
| `VITE_API_BASE_URL` | Spring 서버 주소. `http://localhost:8080`처럼 포트까지만 적는다. 없거나 모양이 틀리면 앱이 시작할 때 콘솔에 오류를 내고 멈춘다 |

`.env`는 커밋하지 않는다. `VITE_`로 시작하는 값은 앱 안에 그대로 들어가므로 비밀값을 넣지 않는다.

## 서버 호출과 세션

| 할 일 | 쓰는 함수 |
|---|---|
| 서버 부르기 | `callApi((options) => 생성함수({ ...options, path, body }))`. 토큰, 시간 제한, 갱신을 맡고 결과를 `kind`로 준다. `stale`이면 화면에 그리지 않는다 |
| 로그인, 번호 확인 | `sendWithCookieLock(({ signal }) => adminLogin({ signal, headers: ADMIN_REQUEST, body }))`. 성공해 `Access`를 받으면 `enterSession(access)` |
| 앱이 열릴 때 | `startSession()`. 확인에 실패한 뒤의 "다시 시도"는 `checkEntry()`, 직원의 소속만 다시 확인할 때는 `recheckCenters()` |
| 로그아웃, 그 "다시 시도" | `logout()` |
| 화면이 볼 상태 | `useSession((state) => state.view)`. 갈 주소는 `entryPath(view)` |
| 세션을 끝내며 로그인 화면에 이유 보이기 | `endSession(이유)`. 안내 문구는 `PasswordStep.tsx`가 이유마다 갖는다 |

- 접근 토큰은 `src/session/session.ts`의 변수에만 있다. 저장소, 주소, 로그, React 상태에 옮기지 않는다.
- `stale`인 조회는 버린다. `stale`인 변경은 처리됐는지 모르므로 버리지 않고 [구현계획 4.10절](../docs/admin-web/implementation-plan.md#command)대로 `command`가 들고 있어야 한다.
- `sendWithCookieLock` 안에서는 요청 하나만 보낸다. 그 안에서 `callApi`나 `refreshAccess`를 부르면 멈춘다.
- 로직 시험은 `src/session/test-tab.ts`와 `fake-server.ts`의 가짜 서버를 함께 쓴다. 시험이 끝날 때마다 콘솔에 찍힌 것과 남은 잠금이 없는지 본다.

## 화면과 시험

**새 화면을 넣는 법**

1. `src/app/routes.tsx`에서 그 주소의 `notOpen(...)`을 화면으로 바꾼다. 로그인, 역할, 센터, 권한은 이미 막혀 있어 화면이 따로 보지 않는다. 막힌 화면은 그려지지 않으므로 조회도 나가지 않는다.
2. 메뉴에 있는 화면이면 `src/frame/menu.ts`에서 그 줄의 `ready`를 켜고 `early`가 있으면 지운다. PC 메뉴, 하위 메뉴, 옆 메뉴, 탭, `전체`가 모두 이 표에서 나온다.
3. 화면은 본문만 그린다. 상단 바와 메뉴는 `AppFrame`이 그린다. 한 열 화면은 `FullPane`으로 감싸면 폭마다 여백이 맞는다. 제목(h1)에는 `useScreenTitle`을 준다.

| 할 일 | 쓰는 것 |
|---|---|
| 지금 센터 | `useCenterScope()`. 센터 화면 안에서는 늘 있다 |
| 버튼을 보일지 | `allows(center, 'pass_manage')`. 최고 관리자 전용은 `'head'` |
| 변경 버튼을 막을지 | `canWrite(center)`. 정지 센터의 직원이면 false |
| 읽는 중, 빈 결과, 오류, 다시 읽기 실패 | `StateBlock`의 `kind`. 이미 흰 판 안에 두면 `inPanel`을 준다 |
| 결과 알림 | `showToast(글)`. 4초 뒤 사라진다 |

- 버튼은 `ActionButton`, 버튼처럼 보이는 링크는 `ActionLink`, 아이콘만 있는 버튼은 `IconButton`, 안내 상자는 `Notice`, 펼침 메뉴는 `MenuPanel`, 창은 `PageDialog`를 쓴다. 시안의 크기와 누를 수 없는 모양이 들어 있다. 연타를 막을 때는 `useOneAtATime`, 화면이 바뀌어 제목에 초점을 둘 때는 `useScreenTitle`을 쓴다.
- 화면 시험은 `e2e/fake/test.ts`의 `test`로 쓴다. 가짜 로그인 서버(`server`)가 함께 켜지고, 끝날 때 콘솔과 브라우저 저장소에 남은 것이 없는지 본다. `look(page)`은 폭마다 넘침, 누르는 영역 44px, axe를 본다.
- 로그인된 화면은 `e2e/fake/session.ts`의 `openAsHead`, `openAsCoach`, `openAsAppAdmin`, `openAsAppAdminInCenter`로 연다. 소속 확인이 끝나 화면이 열릴 때까지 기다려 준다. `openAllMenus(page)`를 먼저 부르면 아직 만들지 않은 메뉴까지 모두 켜진다.
- 응답은 `server.next(이름, reject(...))`로 바꾸고 `server.hold(이름)`으로 붙들었다 푼다. 이름은 경로의 마지막 조각이다.

## 모양

- 값은 `src/styles/tokens.css`, Tailwind 이름은 `src/styles/theme.css`에 있다. 화면 코드는 `bg-gym-accent`, `text-gym-body-15`, `p-gym-16`, `rounded-gym-full`처럼 `gym-`이 붙은 이름을 쓴다.
- 폭 기준은 `sm` 600px, `lg` 1024px, `xl` 1280px 셋뿐이다. `md`와 `2xl`은 없어서 써도 아무 일도 일어나지 않는다.
- shadcn 부품은 `npx shadcn add <이름>`으로 `src/ui/shadcn/`에 넣는다. 넣은 파일은 고치지 않는다.
- 글꼴 Gothic A1의 라이선스 `public/licenses/GothicA1-OFL.txt`는 빌드 결과물에 함께 실어야 하므로 지우지 않는다.
- 부품의 `import { cn } from "cn"`은 별칭으로 `src/lib/utils.ts`에 이어진다. 패키지의 `cn`은 토큰 이름을 몰라 `text-gym-body-15`와 `text-gym-muted`를 함께 쓰면 하나를 지운다.
