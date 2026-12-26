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

### 휴대폰으로 보기

안드로이드는 USB로, 아이폰은 같은 와이파이로 본다. 둘 다 아직 실제 기기로 확인하지 않은 순서다.

#### 안드로이드

PC에 켜 둔 화면을 USB로 이은 휴대폰의 Chrome으로 연다.

1. PC에서 백엔드 서버(8080)와 `npm run dev`를 켠다.
2. 휴대폰의 개발자 옵션(설정에서 빌드 번호를 일곱 번 누르면 나온다)에서 USB 디버깅을 켜고, USB로 잇고, 휴대폰에 뜨는 물음에 허용을 누른다.
3. PC의 Chrome에서 `chrome://inspect#devices`를 열고 Port forwarding에 `5173`은 `localhost:5173`, `8080`은 `localhost:8080`을 적고 켠다. 화면이 서버를 8080으로 바로 부르므로 **둘 다** 있어야 한다. 보는 동안 이 탭을 열어 둔다.
4. 휴대폰의 Chrome에서 `http://localhost:5173`을 열고 로그인한다. `localhost` 대신 PC의 IP 주소를 적으면 화면부터 열리지 않는다. 개발 서버가 이 PC의 `localhost`로 온 것만 받는다.
5. 다 보면 포트 전달과 USB 디버깅을 끈다.

화면은 나오는데 로그인이 안 되면 8080 줄부터 본다.

#### 아이폰

아이폰은 PC의 `localhost`를 열 수 없고, 로그인 쿠키와 출석 저장은 HTTPS에서만 된다. 그래서 PC에서 만든 인증서를 아이폰에 넣고 `https://PC이름.local:5443`으로 연다. Git for Windows에 든 openssl을 쓴다. PC가 공유기에 유선으로 이어져 있어도 된다. 관리자 웹을 켜 본 폴더라면 `npm ci`는 다시 하지 않는다.

**집처럼 믿는 와이파이에서만 켠다.** 같은 와이파이의 다른 기기도 이 화면과 관리자 API를 열 수 있다. 시험용 계정의 비밀번호는 공개돼 있어 다른 사람이 로그인해 시험 자료를 보거나 바꿀 수 있다. 인터넷에 여는 터널은 쓰지 않는다.

1. 되돌릴 때 견주도록 지금 상태를 봐 둔다. "Windows 방화벽에서 앱 허용"(PC마다 이름이 조금 다를 수 있다)의 목록에 "Node.js JavaScript Runtime"이 있는지와 "개인", "공용"의 체크, 그리고 PC의 네트워크가 "개인"인지 "공용"인지다.
2. `npm run phone:cert` · 14일 동안 쓸 인증서를 저장소 밖 `~/gym-local-tools/phone-cert`에 만든다. 서명에 쓴 루트의 열쇠는 바로 지운다.
3. `npm run phone:send` · 10분 동안 루트 인증서 파일 하나만 http로 내려받게 한다. Windows 방화벽이 Node.js를 물으면 개인 네트워크만 허용한다. 아이폰의 Safari로 화면에 나온 주소를 열어 받고, 8분 안에 설정 앱에서 "프로필이 다운로드됨"을 눌러 설치한다. 이어 설정 > 일반 > 정보 > 인증서 신뢰 설정에서 켠다.
4. `npm run dev:phone` · 화면을 빌드해 5443에 HTTPS로 연다. 주소마다 서버에 물어 받는 주소와 거절하는 주소를 갈라 보이고, 서버를 다시 켤 때 넣을 줄을 보인다. 5173의 `npm run dev`와 함께 켜도 된다. 코드를 고치면 껐다가 다시 켠다. 서버가 꺼져 있으면 이 창에 "서버가 꺼져 있어 답을 받지 못했어요. 서버를 켜 주세요."라고 나온다.
5. 서버를 끄고, 새 창에 4에서 나온 줄을 **모두** 복사해 넣어 다시 켠다. `GYM_ADMIN_ORIGINS`에 아이폰의 주소를 더하는 것이고 파일은 고치지 않는다. 켜지면 4를 껐다가 다시 켜 "로그인할 수 있는 주소예요"를 본다.
6. 아이폰의 Safari로 그 주소를 연다.

**끝난 뒤 되돌리기**

1. 아이폰의 설정 > 일반 > VPN 및 기기 관리에서 프로필을 지운다.
2. `dev:phone`을 끄고, 서버 창도 끄고 닫은 뒤 새 창에서 평소대로 켠다.
3. "Windows 방화벽에서 앱 허용"에서 "Node.js JavaScript Runtime"을 1에서 본 상태로 되돌린다. 목록에 없었으면 체크를 끄고, 전부터 켜져 있었으면 둔다. 이 허용은 두 포트만이 아니라 Node.js 전체에 남는다.
4. 네트워크를 "공용"에서 "개인"으로 바꿨으면 되돌린다.
5. `~/gym-local-tools/phone-cert` 폴더를 지운다.

**알아 둘 것**

- 빌드한 화면과 관리자 웹이 부르는 API(`/api/v1/admin/`, `/api/v1/command-results/query`)만 열린다. 소스, 회원 앱의 API, `/actuator`는 열리지 않는다. Origin은 바꾸지 않고 서버로 넘긴다.
- 이름으로 열면 공유기가 PC의 IP를 바꿔도 된다. IP 주소는 이름이 안 될 때 쓰고, IP가 바뀌면 인증서부터 다시 만든다.
- PC의 주소가 여럿이면 VPN과 가상 장치로 보이는 것을 뒤로 미루고, 고른 주소와 까닭을 보인다.
- `Cannot find package`나 `Cannot find module`처럼 설치된 것이 없거나 망가졌다는 오류가 나올 때만 `npm ci`를 한다. **켜 둔 관리자 웹(`npm run dev`, `dev:phone`, 화면 시험)을 먼저 모두 끈다.** 켠 채로 하면 `node_modules`가 반쯤 지워진다. 그랬으면 끄고 다시 한다.
- 인증서의 조건은 [Apple의 안내](https://support.apple.com/en-us/103769)(2048비트, SHA-256, SAN, 서버 인증 용도, 825일 이하)를 따른다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 5173에서 개발 서버 |
| `npm run phone:cert`, `phone:send`, `dev:phone` | [아이폰으로 보기](#아이폰). 인증서 만들기, 아이폰에 옮기기, 5443에서 HTTPS로 열기 |
| `npm run check` | 타입 검사, 린트, 로직 시험, 빌드. 하나씩은 `typecheck`, `lint`, `test`, `build` |
| `npm run e2e` | 가짜 응답 화면 시험(`e2e/`). 5174에서 따로 띄워 켜 둔 개발 서버와 실제 서버를 건드리지 않는다. 다른 워크트리와 함께 돌릴 때는 환경 변수 `E2E_PORT`로 포트를 바꾼다 |
| `npm run e2e:live` | 실제 로컬 서버에 붙는 시험(`e2e/live/`). 5173을 쓰고, 켜 둔 개발 서버가 있으면 그것을 쓴다 |

화면 시험은 PC에 설치된 Chrome으로 돈다. 브라우저를 따로 받지 않는다.

## 환경 변수

| 이름 | 값 |
|---|---|
| `VITE_API_BASE_URL` | Spring 서버 주소. `http://localhost:8080`처럼 포트까지만 적는다. 없거나 모양이 틀리면 앱이 시작할 때 콘솔에 오류를 내고 멈춘다. 화면에는 10초 뒤 "화면을 열지 못했어요"가 나온다 |

`.env`는 커밋하지 않는다. `VITE_`로 시작하는 값은 앱 안에 그대로 들어가므로 비밀값을 넣지 않는다.

## 배포할 서버에 필요한 설정

어디에 올릴지는 정하지 않았다([미정](../docs/admin-web/implementation-plan.md#decisions)). 어디에 올리든 아래가 있어야 한다.

- **없는 경로는 `index.html`을 돌려준다.** 화면의 주소는 서버에 파일로 있지 않다. 이 설정이 없으면 주소를 바로 열거나 새로고침할 때 404가 나온다. 주소는 `/`부터 시작한다고 보고 만들었으므로 하위 폴더에 올리지 않는다.
- **`/assets/`의 없는 파일은 404로 답한다.** 여기까지 `index.html`을 돌려주면 JS 자리에 HTML이 와 앱이 시작하지 못하고, 10초 뒤 "화면을 열지 못했어요"가 나온다.
- **`dist`를 통째로 올린다.** 글꼴의 라이선스가 든 `licenses` 폴더도 함께 간다.
- **서버 주소는 빌드할 때 정해진다.** `VITE_API_BASE_URL`에 실제 서버 주소를 주고 빌드한다. HTTPS로 열고, 그 주소를 백엔드의 허용 출처에 넣는다.
- **CSP를 쓰면 `index.html`의 인라인 스타일을 허용한다.** 막으면 앱을 읽는 동안 "화면을 열지 못했어요"가 바로 보인다. 앱은 열린다.

`vite preview`는 없는 경로를 `index.html`로 돌려주므로 첫째 설정이 빠진 것을 알려 주지 않는다.

## 서버 호출과 세션

| 할 일 | 쓰는 함수 |
|---|---|
| 화면의 조회 | 아래 [조회와 센터 전환](#조회와-센터-전환)의 훅 |
| 그 밖의 서버 호출 | `callApi((options) => 생성함수({ ...options, path, body }))`. 토큰, 시간 제한, 갱신을 맡고 결과를 `kind`로 준다. `stale`이면 화면에 그리지 않는다 |
| 로그인, 번호 확인 | `sendLogin(({ signal, keepalive }) => adminLogin({ signal, keepalive, headers: ADMIN_REQUEST, body }))`. 성공해 `Access`를 받으면 `enterSession(access)` |
| 앱이 열릴 때 | `startSession()`. 확인에 실패한 뒤의 "다시 시도"는 `checkEntry()`, 직원의 소속만 다시 확인할 때는 `recheckCenters()` |
| 로그아웃, 그 "다시 시도" | `logout()` |
| 화면이 볼 상태 | `useSession((state) => state.view)`. 갈 주소는 `entryPath(view)` |
| 세션을 끝내며 로그인 화면에 이유 보이기 | `endSession(이유)`. 안내 문구는 `PasswordStep.tsx`가 이유마다 갖는다 |

- 접근 토큰은 `src/session/session.ts`의 변수에만 있다. 저장소, 주소, 로그, React 상태에 옮기지 않는다.
- `stale`인 조회는 버린다. `stale`인 변경은 처리됐는지 모를 수 있어 `command`가 들고 있는다. 그래서 변경은 `callApi`로 직접 보내지 않고 아래 [변경](#변경)의 훅으로 보낸다.
- `sendWithCookieLock` 안에서는 요청 하나만 보낸다. 그 안에서 `callApi`나 `refreshAccess`를 부르면 멈춘다.
- `sendWithCookieLock`이 준 `keepalive`는 꼭 SDK에 넘긴다. 빼면 보내는 사이 새로고침했을 때 로그인이 풀린다. 보내는 동안에는 시작 시각을 `localStorage`에 두고, 앞 화면이 응답을 받기 전에 닫혔으면 보낸 때부터 3초가 될 때까지 기다렸다가 보낸다. 저장소나 잠금을 쓸 수 없으면 기다리지 않고 보낸다. 까닭은 [구현계획 4.4절](../docs/admin-web/implementation-plan.md#cut-off)에 있다.
- 조회가 403으로 거절되면 화면 자료를 지우고 `restartEntry()`로 본인 확인부터 다시 해 첫 화면으로 간다. 조회에 `returnTo`를 주었고 그 업무의 권한이 남아 있으면 첫 화면 대신 그 화면으로 간다. 같은 조회가 또 거절되면 되풀이하지 않고 오류로 보인다. 조회 훅이 맡으므로 화면은 따로 하지 않는다.
- `restartEntry`를 부르면 `SessionGate`가 그 주소의 화면을 다시 열지 않는다. 확인이 새 주소를 그리기 전에 끝나도 확인하는 중으로 둔다. 그래서 떠나며 맡긴 값은 돌아온 화면이 처음 받는다. 받는 화면은 `useState`의 첫 값으로 읽고 `useEffect`에서 비운다(`pass-draft.ts`, `class-draft.ts`, `refused-input.ts`). 자료를 읽은 뒤에 나오는 폼이 아니라 바로 열리는 화면에서 한다. 폼에서 하면 읽지 못한 채 떠났을 때 비우지 못해, 나중에 다시 열면 적던 것이 말없이 채워진다. 결과를 모르는 공지의 글만 예외다. 목록과 상세가 알리고 있으므로 폼이 채울 때까지 남긴다(`NoticeEditPage.tsx`). 떠난 주소를 적어 두지 않고 옮기는 동안만 켜지는 `useTransition`의 값으로 막으므로, 나중에 뒤로 가기로 그 주소에 돌아오면 화면이 열린다. 이 차례의 시험은 `e2e/fake/frame.ts`의 `checkBeforeAddress`로 만든다. 메뉴를 눌렀지만 새 화면을 아직 그리지 않은 때는 돌려받은 함수에 `now`를 주어 만든다.
- 다른 사이트로 갔다 뒤로 와 브라우저가 되살린 화면은 `src/app/RestoredCheck.tsx`가 `checkRestored()`로 계정을 확인할 때까지 숨긴다. 화면은 할 일이 없다. 숨기기만 하므로 자료는 DOM에 남아 있다. 화면 시험은 `e2e/fake/restored.ts`의 `leaveSite`와 `comeBack`으로 만들고, 보이는지는 `toBeVisible`이나 `innerText`로 본다. 까닭은 [구현계획 4.4절](../docs/admin-web/implementation-plan.md#restored)에 있다.
- `localStorage`와 `sessionStorage`는 직접 부르지 않고 `src/lib/browser-storage.ts`의 함수로만 쓴다. 가득 찼거나 막혀 있어도 예외가 나지 않는다. 없어도 앱이 도는 값만 둔다.
- 로직 시험은 `src/session/test-tab.ts`와 `fake-server.ts`의 가짜 서버를 함께 쓴다. 시험이 끝날 때마다 콘솔에 찍힌 것과 남은 잠금이 없는지 본다.

## 조회와 센터 전환

조회는 화면과 같은 폴더의 `*-queries.ts`에 훅으로 두고 화면은 그 훅만 부른다. 둘 이상의 업무가 쓰는 조회(`useMember`, `useClassTypes`, `useTemplates`)는 `src/api/shared-queries.ts`에 둔다. 업무 폴더끼리 가져다 쓰거나 같은 조회를 다시 적지 않는다. 이름은 `src/lib/query.ts`의 `QueryName`에 한 줄 더한다.

```ts
// 센터 밖에서 앱 관리자가 하는 조회
export const useStaffCenters = () => usePlatformQuery('staffCenters', [], (options) => listStaffCenters(options))

// 센터 화면의 조회. 두 번째는 조건이고, 서버에 보내는 값은 모두 여기에 넣는다.
export const useMember = (memberId: string) =>
  useCenterQuery('member', [memberId], (options, centerId) => getMember({ ...options, path: { centerId, memberId } }))
```

돌려주는 것은 TanStack Query의 결과 그대로다. `CentersPage.tsx`가 본보기다.

| 때 | 조건 | 화면 |
|---|---|---|
| 처음 읽는 중 | `!data && !failed` | `StateBlock loading` |
| 읽지 못함 | `!data && failed` | `StateBlock error` |
| 다시 읽지 못함 | `data && failed` | `StateBlock stale`. 내용은 두고 그 내용을 근거로 하는 버튼을 막는다 |
| 다시 읽는 중 | `data && isFetching` | 내용을 흐리게 하고 `inert`로 막는다. 출석처럼 저장한 뒤에도 옆의 줄을 이어서 누르는 화면은 저장 뒤의 다시 읽기만 막지 않는다(`useClassDetail`) |

- 권한이 없거나 조건이 틀려 보내지 않을 조회는 `useCenterQuery`의 마지막에 `{ enabled: false }`를 준다. 그때 `refetch`를 부르면 나가므로 부르지 않는다.
- `failed`는 `isError && !isFetching`이다. 다시 읽는 동안에는 앞의 실패를 보이지 않는다.
- 다시 읽기는 `refetch({ cancelRefetch: false })`로 부른다. 연타해도 요청이 하나다.
- 변경이 끝난 뒤의 다시 읽기는 변경의 `rereads`에 이름을 적는다. 변경 말고 화면이 부를 때는 `src/lib/query.ts`의 `rereadQueries`를 쓰고 `invalidateQueries`를 직접 부르지 않는다. 읽던 중이면 그 답은 변경 전의 것일 수 있어 버리고 새로 읽는다. `invalidateQueries`만으로는 처음 읽던 조회가 앞의 답을 새것으로 남긴다. 화면에는 줄곧 읽는 중으로 보이고, 가던 답을 기다리던 쪽은 새 답을 받는다. 일정(`classes`)이나 명단(`classRoster`)의 이름이 있으면 대시보드의 오늘 현황도 함께 읽으므로 따로 적지 않는다. 화면을 떠난 조회는 다음에 열 때 읽으므로, 보는 화면 없이 `fetchQuery`로 처음 읽는 것을 기다리면 취소로 실패한다. 지금은 그렇게 쓰는 곳이 없다.
- 앱 관리자가 고른 센터는 `src/access/center-selection.ts`에 있다. 센터에 들어가거나 바꿀 때는 `src/access/use-enter-center.ts`의 `useEnterCenter()`를 쓴다. 적던 내용이나 처리 중인 일이 있으면 센터를 고르기 전에 묻는다. 나오는 일은 센터 목록 화면이 열릴 때 스스로 한다.
- 센터를 바꾸면 전환 번호(`scopeNo`)가 오르고, 앞 센터의 조회가 지워지고, 늦게 온 응답이 버려지고, 센터 화면이 새로 그려져 화면의 상태가 비워진다. 화면 밖(`zustand` 등)에 센터의 자료를 두면 이 번호를 보고 직접 비워야 한다.
- 조회가 403이면 훅이 본인과 소속을 다시 확인하고 첫 화면으로 보낸다. 상세처럼 자기 목록으로 가야 하는 조회는 `useCenterQuery`의 마지막에 `{ returnTo: { path: 'members', need: 'member_read', notice: '…' } }`를 준다. `path`는 `/centers/{centerId}` 아래의 주소이고, 다시 확인한 뒤 `need` 권한이 없으면 첫 화면으로 간다. `notice`는 `path`로 갔을 때만 결과 알림으로 보이고, 센터를 바꾸거나 다시 거절되면 거둔다. 그 업무 가운데 한 권한만 잃었을 때 열 화면이 따로 있으면 `lost: { need, path }`를 더한다. 알림 없이 그 화면으로 간다. 확인하는 사이 계정이 바뀌면 `returnTo`는 버려지고 새 계정의 첫 화면이 열린다. `useMember`와 `useClassDetail`이 본보기다. 조건이 주소의 ID뿐인 조회에는 `byId: true`도 준다. ID의 모양이 틀리면 서버가 403이 아니라 `INVALID_INPUT`으로 거절하는데, 다시 시도해도 같으므로 403처럼 `returnTo`로 보낸다. 날짜나 검색어가 든 조회에는 주지 않는다. 그 자리에서 볼 수 없다고 알리는 화면은 `src/api/errors.ts`의 `isMissingTarget`으로 가른다. 그 조회를 보는 화면이 남아 있을 때만 하고, 함께 거절된 조회들은 한 번으로 합친다. 떠난 화면의 늦은 403은 그 자료만 지우므로 지금 화면과 적던 입력은 그대로다.
- `callApi`로 센터를 직접 조회할 때는 `{ dropOnCenterChange: true }`를 준다. 변경에는 주지 않는다. 주면 처리된 결과를 잃는다.
- `sessionStorage`에는 고른 센터의 ID 하나만 둔다. 새로고침하면 `RestoreCenter`가 목록을 읽어 그 센터를 다시 찾는다.

## 변경

R(`requestId`)이 있는 변경은 모두 `useCommand`로 보낸다. 재시도, 결과 확인(X8), 같은 대상 막기를 맡는다. 규칙은 [구현계획 4.10절](../docs/admin-web/implementation-plan.md#command)에 있다. 개발 서버의 `/centers/{centerId}/try`(`src/dev/`)가 본보기다. 이 화면은 빌드에 들어가지 않는다. 실제 서버에 붙여 누르면 실제로 보낸다.

```ts
// 화면 폴더의 *-form.ts. input은 X8에 보낼 원 입력이고 계약의 타입이 모양을 본다.
export const revoke = (centerId: string, passId: string, passName: string): Command<PassResult> => ({
  operation: 'revoke_pass',
  centerId,
  input: { passId },
  confirm: 'x8',
  rereads: ['member'], // 끝난 뒤 다시 읽을 조회의 이름. 처리 이력은 적지 않아도 늘 다시 읽는다
  label: { name: passName, done: '수강권을 회수했어요' }, // 끝난 것을 나중에 알았을 때 "이름 · 완료 문구"로 알린다
  send: (options, requestId) => revokePass({ ...options, path: { centerId, passId }, body: { requestId } }),
})

// 화면. 첫째는 끝났을 때 할 일, 둘째는 사용자가 적고 고른 값이다. 적는 것이 없으면 null을 준다.
// 둘째에 Set이나 Map을 넣지 않는다. 무엇이 들었든 늘 같다고 보아 고친 것을 알아채지 못한다. 배열로 준다.
const command = useCommand<PassResult>(() => {
  setAsking(false)
  showToast('수강권을 회수했어요')
}, null)
const block = useCommandBlock({ operation: 'revoke_pass', centerId, input: { passId } })
```

| 할 일 | 쓰는 것 |
|---|---|
| 확인창 | `ConfirmDialog`에 `command`, `words={commandWords('회수')}`, `onRun={() => command.run(revoke(…))}`. 끝났을 때 창을 닫거나 다른 화면으로 옮기는 것은 화면이 한다. 창은 그때까지 처리 중으로 남고, 닫으면 다시 쓸 수 있다 |
| 확인창 없이 저장 | `command.run(…)`을 바로 부르고 `CommandNotice`를 화면 위쪽에 둔다. 끝난 뒤 다른 화면으로 옮기면 더 할 일이 없다. 그 화면에 머물면 `useCommand((_, { stay }) => { stay(); … }, form)`처럼 `stay()`를 부른다. 부르지 않으면 버튼이 처리 중으로 남는다 |
| 여는 버튼을 막을지 | `useCommandBlock`이 `unknown`이면 막고 이유를 `aria-describedby`로 잇는다. 위쪽 안내는 버튼까지 내려온 화면에서 보이지 않으므로 같은 이유를 `FormBar`의 `note`에도 준다. 창이 열려 있으면 주지 않는다. `note`가 있는 동안 실행 줄은 어느 폭에서나 화면에 붙어 있으므로 화면이 따로 스크롤하지 않는다. `running`이면 처리 중이다. 만들기는 입력 칸의 지금 값을 넣는다 |
| 서버의 거절 | `command.state`가 `rejected`이면 `code`로 갈라 `rejected`에 안내를 준다. 403이면 화면이 `restartEntry`를 부른다. 앱 관리자가 센터에 들어가지 않고 하는 변경은 `features/platform/centers`의 `restartFromList(알림)`을 부른다 |
| 409 `STATE_CHANGED` | 센터 화면에서는 `const check = useSuspendedCheck(command.state)`가 정지부터 확인한다. 센터 밖 화면(센터 정지·복구, 최고 관리자 발급)은 자기 조회로 확인한다. 거기서 쓰면 묻지 않고 `active`다. `rejected`에는 `suspendedNotice(check, 말, 그 화면의 까닭)`을 준다. 확인하는 중, 확인 실패와 "다시 확인", 정지의 문구가 들어 있다. 적은 것이 없는 화면(삭제, 회수)은 `{ noInput: true }`를 더한다. `check.result`가 `active`면 정해진 조회를 다시 읽는다. 여는 버튼과 같은 화면의 변경 버튼은 `check.blocks`와 `!canWrite(center)`로 막는다. 확인하지 못한 채 창을 닫을 수 있으므로 창 밖에도 같은 안내를 `CommandNotice`로 보이고, `check.blocks`이면 `noticeLine(안내)`를 `FormBar`의 `note`에 준다. 본보기는 시험용 화면의 `IssueForm`이다. 적던 입력은 그대로 있고 `canWrite`와 상단 안내가 함께 바뀐다 |
| 끝난 뒤 남기지 않을 자료 | 변경의 `forget`. 끝난 것을 알면 화면을 떠났어도 `rereads`보다 먼저 불린다. 거절한 신청자의 정보처럼 더 볼 수 없는 것을 캐시에서 지운다. `label.name`에도 그 사람의 이름을 넣지 않는다. 본보기는 `features/requests` |
| 센터 밖에서 하는 변경 | 앱 관리자의 센터 생성·수정·정지·복구와 최고 관리자 발급·초기화다. `command-target.ts`의 `FROM_OUTSIDE`에 있으면 처리 중에 다른 센터로 들어가도 결과를 받는다. 고른 센터의 이름이나 정지가 바뀌면 `forget`에서 `changeChosenCenter`로 상단 바를 맞춘다. 앱 관리자가 운영자라 결과를 모를 때 운영자에게 묻게 하지 않는다. `lastResort`에 `center-text.ts`의 `CHECK_RECORDS`를 준다 |
| 앱 관리자 사유 | `ConfirmDialog`의 `needsReason`. `onRun`이 다듬은 사유를 받는다. 직원도 적는 창은 `staffReason`을 준다. 앱 관리자용 안내가 빠지고, `needsReason`이 아니면 비워도 된다 |
| 창을 연 뒤에 읽는 내용 | `ConfirmDialog`의 `reading`. 주는 동안 읽는 중이나 읽지 못함만 보이고 실행 버튼이 없다. 폼을 다시 받을 때마다 `stage`를 다른 값으로 준다. 늦은 답을 기다리며 거듭 누른 것이 방금 나온 실행 버튼을 누르지 않는다. 내용과 생기는 일 사이에 둘 것은 `children`, 그것 때문에 실행을 막으면 까닭의 id를 `blockedBy`에 준다. 본보기는 `features/bookings` |

- 화면이 R을 만들거나 다시 보내지 않는다. `useCommand`는 화면을 떠난 뒤 `onDone`을 부르지 않지만 처리와 `rereads`는 이어진다. 그때 같은 대상을 `useCommandBlock`으로 보는 화면에 있으면 끝난 것을 결과 알림으로 알린다. 센터를 나갔다 같은 센터로 돌아왔거나 같은 계정으로 다시 로그인한 때도 같다. 다른 센터나 다른 계정에서는 알리지 않는다.
- 답이 온 뒤에도 거듭 누르는 것은 훅이 막는다(`src/command/repeat-press.ts`). 방금 결과가 나온 것과 동작, 센터, `input`이 똑같으면 결과가 나온 지 1초가 지나고 손도 1초 멈출 때까지 `run`이 받지 않는다. 완료, 거절, 결과 모름이 모두 같다. 하나라도 다르거나 그사이 다른 것을 보냈으면 바로 받으므로 출석을 여러 줄 이어 누르거나 출석, 결석, 출석으로 되돌려도 된다. `expected…`로 시작하는 대조 값은 다시 읽으면 저절로 바뀌므로 견주지 않는다.
- 여는 버튼을 두 번 누른 것이 창의 버튼을 누르지 않게 하는 것은 창의 틀(`DialogFrame`)이 한다(`src/ui/opening-press.ts`). `ConfirmDialog`를 쓰는 화면은 할 일이 없다. 창 크기에 따라 두 버튼이 같은 자리에 온다. 창이 화면에 나오기 전에 누르기 시작한 것은 받지 않는다. 나온 뒤에는 같은 자리(키보드는 같은 키)를 0.5초 쉬지 않고 다시 누른 것만 받지 않고, 다른 자리를 누른 것은 바로 받는다. 창이 나온 지 1초가 지나면 같은 자리를 이어 누른 것도 받는다. 한 번 받은 뒤에는 가르지 않는다. 창의 바깥을 눌러 닫는 것도 같은 규칙으로 가른다. `MouseEvent.detail`은 쓰지 않는다. 스페이스, Enter, 화면 읽기 프로그램은 늘 0이고, 화면이 멈춘 사이 천천히 두 번 누른 것은 1이라 가르지 못한다.
- 확인을 거치지 않고 닫히며 입력 화면을 드러내는 창은 반대쪽도 막아야 한다. 줄을 누르자마자 창이 닫히면 이어 누른 것이 그 밑의 칸이나 버튼에 닿는다. `src/ui/use-closed-press.ts`의 `useClosedPress`에 창을 닫은 횟수를 주면 같은 규칙으로 가린다. 본보기는 `ClassNewPage.tsx`의 템플릿 고르기 창이다. 창 안에서 단계를 되돌리는 창은 `onClose({ byX })`로 위쪽의 닫기(X)와 Esc를 가른다. 시험은 `e2e/class-new-template.spec.ts`다.
- 창의 내용이 넘치면 창의 틀(`DialogFrame`)이 내용을 Tab의 차례에 더해 화살표, PageDown, End로 끝까지 읽게 한다. 화면은 할 일이 없다. 열릴 때의 첫 초점은 바뀌지 않는다. 넘치지 않으면 더하지 않는다. 시험은 `e2e/dialog-scroll.spec.ts`다.
- 확인창 없이 바로 보내거나 버리는 버튼은 앞 화면의 버튼과 같은 자리에 올 수 있다. `src/ui/use-opening-press.ts`가 같은 규칙으로 가른다. 본보기는 `NoticeEditPage.tsx`의 저장과 `DropButton.tsx`다. 거절되며 화면이 고친 값의 일부를 버리는 저장도 그렇다. 남은 것은 앞의 것과 달라 이어 누른 것이 그대로 나간다. `ClassEditPage.tsx`는 거절 안내가 나온 때부터 다시 가른다. 시험은 `pressSettles`로 1초를 넘게 쉰 뒤 누른다. 그러지 않으면 똑같은 것을 다시 보내지 않는 규칙이 먼저 막아 이 규칙이 빠져도 알지 못한다.
- 여러 대상의 버튼이 늘어선 화면에서 확인창 없이 바로 보내면 반대쪽도 막아야 한다. 창이 닫히거나 화면이 새로 나오면 그 자리에 버튼이 드러나, 앞의 것을 거듭 누른 것이 그 버튼을 누른다. 지금은 출석 명단만 그렇고 `src/features/classes/steady-press.ts`의 `useSteadyPress`가 막는다. 명단이 드러난 때(처음 나옴, 다시 열림, 덮던 창이나 메뉴가 닫힘)부터 0.5초가 지나기 전에 누르기 시작한 것은 자리와 상관없이 받지 않고, 그 뒤 1초까지는 `isOpeningPress`로 같은 자리를 이어 누른 것을 받지 않는다. 확인창을 거치거나, 바꾼 것이 없으면 막혀 있는 저장 버튼은 이 규칙이 필요 없다. 공지 수정은 남겨 둔 글을 채워 열면 저장이 처음부터 열려 있어 바로 위의 `useOpeningPress`를 쓴다.
- 명단의 버튼을 누르는 화면 시험은 명단이 드러난 뒤 0.5초를 넘긴다. 화면을 연 뒤에는 `attendance.spec.ts`의 `rosterSettles`를, 창을 닫거나 창의 크기를 바꾼(`look`) 뒤에는 `rowsSettle`을 부른다. 여러 줄을 쉬지 않고 누르는데 누르는 자리가 40px 안에서 겹칠 수 있으면 `passSecond`로 1초를 넘긴다. 가짜 서버의 수업이 시작하거나 끝나게 하려면 수업을 고치지 말고 `serveClose`의 `clock.asOf`를 바꾼다. 수업 정보와 명단이 함께 바뀐다.
- 화면 시험에서 창을 열자마자 `page.mouse`나 `page.keyboard`로 누르면 창이 나오기 전이라 받지 않을 수 있다. `element.click()`을 부르는 스크립트도 같다. 창이 보이는지만 보지 말고 창의 틀이 나온 때를 적을 때까지 기다리는 `e2e/fake/press.ts`의 `drawn(창)`을 먼저 부른다. `locator.click()`은 두 번 그릴 때까지 스스로 기다려 괜찮지만, 보통 시계에서만 그렇다. `page.clock`은 `setFixedTime`만 써도, `resume()` 뒤에도 화면의 `requestAnimationFrame`을 가짜로 바꿔 두므로 누르기와 창이 나온 때의 차례가 정해지지 않는다. 시계를 바꾼 시험은 창을 열 때마다 `drawn`을 부르고, `holdClock`으로 붙들기 전에도 부른다. 붙든 요청은 `held.arrived`로 기다린다. 오지 않으면 5초 뒤에 어느 요청인지 알리고 실패한다. 앞에 누른 것과 자리가 겹치면 두 번 누른 것이 되므로 `drawn` 다음에 `handStops`를 부르고, 시계를 붙든 채 창을 열었으면 `page.clock.runFor(100)`으로 창이 나오게 한다.
- 나가기를 누른 뒤 `move`로 다시 옮기는 시험은 `e2e/fake/frame.ts`의 `leaveTo(page, 새 화면의 제목)`으로 누른다. 주소는 새 화면을 그리기 전에 바뀌고 앞 화면의 나가기 확인은 그린 뒤에 내려가, `toHaveURL`만 기다리면 바쁜 PC에서 한 번 더 묻고 옮겨지지 않는다.
- trace를 켜고(`--trace=on` 등) 돌리면 `requests.spec.ts`에서 화면을 멈추는 `approve-history` 시험 넷("…ms 멈춘 사이" 셋과 "새 창을 그리는 사이에만" 하나)이 실패한다. 둘째 누름이 멈춤이 풀릴 때까지 늦어지기 때문이고 제품의 결함이 아니다. `npm run e2e`는 trace를 켜지 않는다.
- 확인창 둘을 이어 여는 화면은 둘째 창을 열 때 `repeat-press.ts`의 `holdUntilShown(보낼 변경)`을 부른다. 첫 창의 버튼을 두 번 누른 것이 둘째 창의 실행이 되지 않는다. 둘째 창이 화면에 나온 지 1초가 지나고 손도 1초 멈춘 뒤에 누른 것만 `run`이 받는다. 화면이 스스로 시간을 재지 않는다. 화면이 멈췄다 풀리면 처리한 때는 누른 때와 다르다. 본보기는 `RequestReview.tsx`다.
- 저장한 뒤 칸을 비우고 머무는 화면은 빈 값을 보내지 않게 검사한다. 비운 값은 앞의 것과 달라 이어 누른 것이 그대로 나간다. 한 버튼이 누를 때마다 반대 값을 보내는 화면도 만들지 않는다. 값마다 버튼을 따로 둔다.
- 결과를 모르던 건이 끝난 것을 나중에 알았을 때, 창이 결과 모름인 채 열려 있고 입력이 그대로면 `onDone`이 불린다. 안내를 거뒀거나 둘째로 준 값이 달라졌으면 부르지 않고 "앞서 보낸 것이 처리됐어요"와 `label`로 알린다. 둘째 값을 빠뜨리면 지금 적던 것을 저장된 것으로 잘못 안다. 문구는 `command-words.ts`의 `lateDone` 한 곳에 있다. 여럿이면 하나씩 차례로 4초 동안 보인다. 떠 있는 다른 알림을 밀어내지 않고, 다른 알림에 밀리면 그 뒤에 다시 보인다.
- 막을 대상은 `src/command/command-target.ts`의 표가 정한다. 표에 없는 동작은 타입 검사에서 막힌다. 최고 관리자 초기화 버튼은 `reset_head`와 그 센터의 `issue_head`를 함께 봐야 한다.
- 공지 셋은 `confirm: 'reread'`를 준다. X8을 묻지 않고 막아 두지도 않는다. 결과를 모르면 화면에 알리기 전에 변경의 `lost`를 부른다. 화면을 떠났어도 부르므로 쓰거나 고치던 공지와 지우려던 공지를 여기서 맡긴다(`features/notices/notice-draft.ts`). `confirm`이 `x8`인 변경에는 부르지 않는다. 센터나 세션이 바뀌어 맡길 수 없으면 `label`의 `unsure`를 결과 알림으로 보인다. 같은 계정으로 같은 센터에 돌아와 막힌 버튼을 보고 있을 때만이다.
- 방금 결과가 나온 것과 똑같은 것을 다시 보내는 화면 시험은 다시 누르기 바로 전에 `e2e/fake/press.ts`의 `pressSettles`를 부른다. 사이의 다른 검사가 1초 넘게 걸리는 것에 기대지 않는다.
- 결과를 모르는 건은 메모리에만 있다. 같은 계정으로 다시 로그인하면 한 번 더 묻고, 새로고침하면 사라진다.
- 읽은 버전을 함께 보내는 변경은, 다시 읽은 버전이 보낸 버전보다 올랐으면 앞의 것이 더는 처리될 수 없다. `useVersionedBlock`이 이때 `'over'`를 주고, 이때만 `dropUnknown`으로 막힌 것을 풀고 다시 보낸다(`features/staff/use-coach-actions.ts`). 다른 변경이 끝나 앞의 것이 처리될 수 없게 됐으면 보낸 입력의 버전으로 갈라 버린다(`coach-body.ts`의 `dropPast`, `accounts-queries.ts`의 `resetHeadOf`).

**입력 화면** · `useForm`에 `zodResolver(스키마)`, `defaultValues`, `shouldFocusError: false`를 준다. 거절된 까닭을 화면에 남기는 폼은 `handleSubmit`의 둘째 값으로 그 까닭을 거두는 함수를 주어, 틀린 칸이 있을 때 앞의 거절과 "고칠 곳이 있어요"가 함께 나오지 않게 한다. 규칙은 `*-form.ts`에 두고 `src/forms/rules.ts`의 `textProblem`, `numberProblem`, `dateProblem`으로 적는다. 날짜 칸에 연도를 27로만 치면 0027년이 오므로 `dateProblem`이 2000년보다 앞을 막는다. 날짜와 시각이 한 칸인 값도 날짜를 떼어 `dateProblem`으로 본다. 값은 모두 글자이고 보낼 때 `toInteger`와 `koreanInstant`로 바꾼다.

- 뼈대는 `FormPane` 안에 제목, 안내, `FormBody`이고, `FormBody` 안에 `ErrorSummary`, `FormColumns`, `FormBar`를 차례로 둔다. 폼 대신 읽는 중이나 오류를 보일 때는 `StateBlock`을 `Plate`로 감싼다. `FormPane`은 안에 폼이 있을 때만 폭을 줄인다. 오류 요약의 순서는 `defaultValues`에 적은 차례다. 여러 칸의 말이 같아 요약만 보고 어느 칸인지 모르면 `ErrorSummary`에 `lineOf`를 주어 요약에서만 칸 이름을 붙인다.
- 예약 규칙 다섯 칸은 `src/features/settings`의 `RuleFields`와 `rules-form.ts`다. 센터 생성(AW-71)은 저장된 값이 없으므로 같은 파일의 `NewRuleFields`를 쓰고 `rulesSchema`를 `now` 없이 부른다.
- 다른 칸에 따라 검사가 달라지는 칸은 그 다른 칸의 `deps`에 이름을 적는다. 적지 않으면 고쳐도 앞의 오류가 남는다.
- `useLeaveGuard(formState.isDirty, command.state.kind === 'running')`을 두면 메뉴, 센터 전환, 뒤로 가기, 로그아웃, 새로고침에서 묻는다. 저장이 끝나 다른 화면으로 옮길 때는 `leaveNow(() => void navigate(주소))`를 쓴다. 그냥 옮기면 저장한 뒤에도 묻는다. 입력을 맡아 두어 어떤 주소로 가면 그대로 남는다면 셋째 값으로 그 주소인지 답하는 함수를 준다(수업 종류 화면의 `useClassDraftGuard`). 주소는 `pathname`과 `search`를 함께 견준다.
- 저장을 누르고 답을 기다렸다가 확인창을 여는 화면은 기다리기 전에 `watchOpened()`(`src/ui/opened-windows.ts`)를 부르고, 그사이 나가기를 묻는 창이나 계정 메뉴, 메뉴 서랍 같은 다른 창이 열렸으면 확인창을 열지 않는다. 창의 틀(`DialogFrame`, `MenuPanel`, `Drawer`)이 열린 것을 세므로 창마다 할 일은 없다. 본보기는 `BookingRulesPage.tsx`다. 누르자마자 창을 열고 그 안에서 읽는 화면(`ConfirmDialog`의 `reading`)은 할 일이 없다.
- 비밀번호나 인증번호를 받는 폼은 `useWipe`(`src/features/account/account-dialog.ts`)로 폼이 사라지거나 창이 닫힐 때 칸을 비우고, 인증 앱의 QR은 `QrImage`(`src/features/auth`)로 그린다. 화면에서 사라진 칸과 그림도 마지막 누름과 함께 메모리에 한동안 남기 때문이다. 시험은 `e2e/fake/heap.ts`의 `inHeap`으로 메모리를 뒤지고, 업무 화면이 있어야 남는 것이 드러나므로 `workScreens: true`로 연다.
- 임시 비밀번호는 `TemporaryPasswordDialog`(`src/ui`)로만 보인다. 값은 창을 띄우는 화면의 `useState`에만 두고 `onClose`에서 비운다. 묶음을 버릴 때 `password`도 빈 글자로 바꾸고, 다른 부품에는 묶음이 아니라 여는 함수만 넘긴다. 앞서 그린 화면의 함수가 묶음을 붙들면 메모리에 남는다. 변경의 `done`, 조회 캐시, 알림, 저장소, 주소에 넣지 않는다. 체크해야 닫히고, 체크하기 전에 나가면 창이 스스로 묻는다(`useSecretGuard`). 주소가 바뀌어도 남는 화면이면 띄운 주소를 떠날 때도 비운다(`src/ui/use-issued-password.ts`). 체크하기 전에 창이 말없이 사라지면 `onLost`를 부르니 비우고 알릴 것을 남긴다. 비밀번호 글자는 I와 l이 갈리는 `font-gym-secret`으로 그린다. 화면이 떠나 보이지 못한 때는 값을 버리고 만들어졌다는 것과 초기화가 필요하다는 것만 알린다. 시험은 `e2e/temporary-password.spec.ts`와 `e2e/head-password.spec.ts`다.
- 계정 메뉴에서 여는 창(`src/features/account`)은 비밀번호와 QR을 창의 폼과 상태에만 둔다. `useCloseOnLeave`가 화면을 떠날 때 창을 닫고 `useWipe`가 닫히는 순간 칸과 폼을 비운다. 첫 비밀번호 화면(`InitialPasswordPage`)도 폼이 사라질 때 `useWipe`로 비운다. 같은 창에 단계가 여럿이면 누르는 버튼과 폼을 내는 버튼의 `key`를 다르게 준다. 같으면 단계를 넘긴 누름이 새 폼을 바로 낸다. 시험은 `e2e/password-change.spec.ts`와 `e2e/otp-replace.spec.ts`다.
- 닫히면 안 되는 창은 `DialogFrame`에 `onStay`를 준다. Esc에 닫는 대신 부르고 휴대폰 위쪽의 닫기를 없앤다.
- `FormBar`는 휴대폰에서 늘 아래에 고정되고, 600px부터는 폼의 끝에 있다가 `note`가 있는 동안만 화면에 붙는다. 자료를 읽는 중이라는 이유에는 `reading: true`를 준다. 글은 보이지만 줄을 붙이지 않아, 화면을 열 때 붙었다 사라지지 않는다. 폼이 흰 판(`Panel`) 안에 있으면 `inPanel`을 주어 붙은 줄의 바탕을 판과 맞춘다. 폼(1024px부터는 스크롤하는 구역)의 바로 아래 자식으로 둔다. 그 밖으로는 따라오지 않는다. 붙은 줄에 가리지 않게 Tab으로 옮긴 칸을 더 스크롤하는 여백은 `theme.css`에 있다.
- 막힌 이유가 화면 안에 있는지는 화면 시험에서 `SIZES`의 네 크기와 `expectReasonInView`로 본다. 버튼뿐 아니라 입력 칸에서 Enter로 낸 때도 본다. `expectReasonStays`는 여러 스크롤 자리에서 이유가 보이고, 막힌 버튼을 눌러도 화면이 움직이지 않는지 본다. 폼 대신 보이는 안내의 판과 폭은 `expectOnPlate`, 상세 대신 보이는 안내의 자리는 `expectDetailState`로 본다. 붙은 줄에 가린 칸은 `expectTabUncovered`, 읽는 동안 붙었다 사라지는지는 `watchBarSticking`으로 본다.
- 처리 중에 나가는 물음은 `useCommand`만 써도 나온다.

## 화면과 시험

**새 화면을 넣는 법**

1. `src/app/routes.tsx`에서 그 주소의 `notOpen(...)`을 화면으로 바꾼다. 로그인, 역할, 센터, 권한은 이미 막혀 있어 화면이 따로 보지 않는다. 막힌 화면은 그려지지 않으므로 조회도 나가지 않는다. 필요한 권한은 `need([...], [...])`로 묶는다. 같은 권한을 라우트의 `handle`에도 적어 두므로, 볼 수 없는 화면에서는 메뉴가 그 업무를 강조하지 않는다(`use-menu.ts`).
2. 메뉴에 있는 화면이면 `src/frame/menu.ts`에서 그 줄의 `ready`를 켠다. PC 메뉴, 하위 메뉴, 옆 메뉴, 탭, `전체`가 모두 이 표에서 나온다.
3. 화면은 본문만 그린다. 상단 바와 메뉴는 `AppFrame`이 그린다. 한 열 화면은 `FullPane`으로 감싸면 폭마다 여백이 맞는다. 제목은 `ScreenTitle`로 쓰고 `useScreenTitle`이 준 ref를 준다. 이 제목의 글이 문서 제목("수업 일정 · 관리자 웹")도 되므로 회원이나 센터의 이름을 넣지 않는다. 목록과 상세를 함께 그리는 화면은 상세일 때 false를 넘긴다. 목록으로 돌아오면 보던 자리 그대로 제목이 초점을 받는다. 날짜나 검색 칸처럼 목록에서 쓰던 것이 그대로 보이면 초점을 옮기지 않는다.

| 할 일 | 쓰는 것 |
|---|---|
| 지금 센터 | `useCenterScope()`. 센터 화면 안에서는 늘 있다 |
| 버튼을 보일지 | `allows(center, 'pass_manage')`. 최고 관리자 전용은 `'head'` |
| 변경 버튼을 막을지 | `canWrite(center)`. 정지 센터의 직원이면 false. 변경이 409로 거절된 뒤에는 `useSuspendedCheck`가 이 값을 새로 맞춘다 |
| 읽는 중, 빈 결과, 오류, 다시 읽기 실패 | `StateBlock`의 `kind`. 이미 흰 판 안에 두면 `inPanel`을 준다 |
| 결과 알림 | `showToast(글)`. 앞의 알림을 바로 바꾸고 4초 뒤나 센터를 바꿀 때 사라진다. 창이 열려 있으면 그 위에 뜬다. 600px 아래에서는 화면 아래에 고정된 버튼 줄 바로 위로 올라간다(U111). `FormBar`와 창의 버튼 줄은 이미 그렇고, 고정 줄을 새로 만들면 `data-bottom-bar`를 붙인다. 차례로 보이는 `queueToast`는 훅만 쓴다 |
| 목록과 상세 | `SplitView`. 1024px부터 나란히, 그보다 좁으면 하나만 보인다. 목록과 상세의 주소가 같은 화면을 그리고 상세의 주소에서만 `detailOpen`을 준다. `routes.tsx`의 두 줄에 같은 컴포넌트를 `key` 없이 두어야 돌아왔을 때 목록의 검색어와 스크롤 자리가 남는다 |
| 상세의 제목 | `DetailTitle`. 목록 옆에 있으면 h2, 상세만 보이는 좁은 화면에서는 h1이 된다. 이름을 보여도 된다. 상세의 문서 제목은 `SplitView`의 `detailLabel`이므로 여기에는 이름을 넣지 않는다 |
| 상세의 뒤로 가기 | `<DetailBack to={목록 주소} label="회원 목록으로" />`를 상세일 때만 그린다. 상단 바 왼쪽에 들어가고 1024px부터는 보이지 않는다. 휴대폰에서 하단 탭을 숨기는 수업 상세만 `hideTabs`를 준다 |
| 목록의 한 줄 | `ListRow` 안에 `RowLink` 하나. 휴대폰은 카드, 600px부터는 구분선 있는 줄이고 줄 어디를 눌러도 열린다 |
| 긴 목록 | `Paged`. `resetKey`에 조회 조건을 이어 준다. 조건이 바뀌면 처음 수로 돌아가고, 다시 읽기만 하면 펼친 만큼 남는다. 뒤로 왔을 때 보던 수를 되돌리려면 `onShow`로 받아 두었다가 `start`로 준다(`features/history`). 받은 배열과 보일 수가 그대로면 같은 배열을 주므로 줄을 `memo`로 그릴 수 있다 |
| 서버가 나눠 주는 목록 | `usePlatformPages`. 처음부터 읽을 때마다 새 번호를 준다. 이어 보기와 처음부터 다시 읽기, 실패를 따로 알려 준다(`features/account`). `rows`는 읽은 것이 바뀔 때만 새 배열이라, 줄이 많으면 그것으로 `useMemo`나 `memo`를 쓴다 |
| 기간과 조건 고르기 | `PeriodFilter` 안에 `FilterSlot`. 기간의 검사는 `src/forms/period.ts`의 `addPeriodProblems`다. 처리 이력과 로그인 및 활동 기록이 함께 쓴다 |
| 상세와 폼의 구역 | `Panel`. 판 없이 제목만 두면 `SectionTitle`이다. 단계는 스스로 정하므로 h2나 h3를 직접 쓰지 않는다. 예약이나 명단처럼 줄이 이어지면 `rows`를 준다. 휴대폰에서 그 줄들은 카드다 |
| 휴대폰 카드를 펼치는 이름 | `ExpandButton`. 600px부터는 보이지 않으므로 이름을 글자로 따로 둔다 |
| 날짜와 시각 | `src/lib/datetime.ts`. 한국 시간으로 보이고 계산한다. PC 시계는 읽지 않으므로 오늘은 서버의 `today`를 준다. 응답에 `today`가 없는 처리 이력과 로그인 및 활동 기록만 `useKoreanToday`로 PC 시계의 한국 날짜를 쓴다. 없는 날짜를 주면 예외가 나므로 주소에서 읽은 날짜는 먼저 확인한다 |
| 번호 | `phoneLabel` |
| 목록의 머리 | `ListHead`. 제목, 건수, 버튼, 그 아래에 검색 칸과 `StateBlock stale` |
| 받은 목록에서 찾기 | `useListSearch(목록, 찾을 글자)`가 준 `search`를 `SearchField`에 넘기고 `found`를 그린다. 건수도 `found`로 센다. 한글을 조합하는 중에 결과가 없으면 앞의 결과를 두었다가, 완성된 글자에서 0.3초 멈추면 없다고 한다. 끝 글자가 낱자음이나 낱모음이면 멈춰도 앞의 결과를 둔다(`src/lib/typing.ts`). 검색어를 주소나 저장소에 넣지 않는다 |
| 서버에 묻는 검색 | `SearchField`에 `Search` 꼴의 값을 직접 만들어 넘긴다. `onChange`의 `composing`이 true면 아직 조합하는 중이다. 조합하는 중에도 0.3초 멈추면 보내고 읽는 동안에는 앞의 결과를 둔다. 결과가 없으면 끝 글자가 낱자음이나 낱모음이거나 그사이 더 적고 있을 때만 앞의 결과를 두고, 아니면 바로 없다고 한다. 회원 목록의 `useMemberSearch`와 `useMemberSearchResult`가 본보기다 |
| 짧은 상태 표시 | `Chip` |
| 이름과 값의 짝 | `FactGrid`. 확인창의 `facts`와 같은 모양이다. 값 아래의 흐린 설명은 `help`로 준다. 이름이 길어 줄이 바뀌면 `fit`을 준다. 값을 눌러 다른 화면으로 가면 `to`에 주소를 준다 |

- 버튼은 `ActionButton`, 버튼처럼 보이는 링크는 `ActionLink`, 아이콘만 있는 버튼은 `IconButton`, 안내 상자는 `Notice`, 펼침 메뉴는 `MenuPanel`, 창은 `PageDialog`, 휴대폰에서도 작은 창은 `SmallDialog`를 쓴다. 시안의 크기와 누를 수 없는 모양이 들어 있다. 연타를 막을 때는 `useOneAtATime`, 화면이 바뀌어 제목에 초점을 둘 때는 `useScreenTitle`, 틀의 메뉴(옆 메뉴, 계정, 센터 전환)를 여닫을 때는 `useMenuOpen`(`src/frame/use-menu-open.ts`)을 쓴다. `useMenuOpen`은 연 채로 주소가 바뀌면 메뉴를 닫고, 다른 화면으로 옮겨 갔으면 초점을 새 화면에 맡긴다.
- 화면 시험은 `e2e/fake/test.ts`의 `test`로 쓴다. 가짜 로그인 서버(`server`)가 함께 켜지고, 끝날 때 콘솔과 브라우저 저장소에 남은 것이 없는지 본다(센터 주소에서의 고른 센터 ID와, 수업 일정·상세·수정 주소의 `date`(YYYY-MM-DD)·`view`(`day`, `week`)는 뺀다). `look(page)`은 폭마다 넘침(따로 스크롤하는 자리의 안쪽까지), 누르는 영역 44px, axe를 본다.
- 로그인된 화면은 `e2e/fake/session.ts`의 `openAsHead`, `openAsCoach`, `openAsAppAdmin`, `openAsAppAdminInCenter`로 연다. 소속 확인이 끝나 화면이 열릴 때까지 기다려 준다. `openAsAppAdminInCenter`는 센터 목록에서 c1을 눌러 들어간다. `openAllMenus(page)`를 먼저 부르면 아직 만들지 않은 메뉴까지 모두 켜진다.
- 화면을 그리다 멈추면 `src/app/StoppedPage.tsx`가 나온다. 화면은 할 일이 없다. `AppFrame` 바로 안에 줄을 더하면 `errorElement: <ScreenStopped />`를 주어 메뉴를 남긴다. 멈추는 시험은 `e2e/fake/stop.ts`의 `canStop`과 `stop`으로 하고, 콘솔에 나와야 하는 것은 `test.use({ expectedLogs })`에 적는다. 제품 코드에 일부러 멈추는 길을 두지 않는다.
- 업무 화면(`features/업무/이름Page.tsx`)의 시험은 파일 위쪽에 `test.use({ workScreens: true })`를 둔다. 두지 않으면 그 자리에 "아직 열지 않은 메뉴예요"가 나온다. 로그인, 틀, 접근, 센터 전환의 시험이 업무 화면에 매이지 않게 한 것이다.
- 화면의 조회에는 `server.always(이름, succeed<생성 타입>(자료))`로 답을 정해 둔다. 자료는 업무마다 `e2e/fake/`에 파일을 따로 둔다. 정하지 않으면 회원 목록과 기간의 수업은 비어 있고, 그 밖의 조회는 500으로 거절되며 시험 끝에 그 주소를 적고 실패한다. 등록 신청의 대기 건수(`pending-count`)는 센터에 들어갈 때마다 틀이 물으므로 0건이라고 답하고 `calls()`에 넣지 않는다. 물은 횟수는 `server.pendingCounts()`로 본다.
- 다음 응답만 `server.next(이름, reject(...))`로 바꾸고 `server.hold(이름)`으로 붙들었다 푼다. 이름은 경로의 마지막 조각이고(회원 상세면 그 회원의 ID, 회원 검색이면 `query`), 앱 관리자의 센터 목록은 `platformCenters`, 변경의 결과를 묻는 호출(X8)은 `commandResult`다. 그 목록은 `server.useCenters([...])`로 바꾼다.

## 모양

- 값은 `src/styles/tokens.css`, Tailwind 이름은 `src/styles/theme.css`에 있다. 화면 코드는 `bg-gym-accent`, `text-gym-body-15`, `p-gym-16`, `rounded-gym-full`처럼 `gym-`이 붙은 이름을 쓴다.
- 이름처럼 사람이 적은 글에는 `whitespace-nowrap`을 주지 않는다. 띄어쓰기 없이 길면 화면을 옆으로 민다. 짧을 때 줄 가운데에서 끊기지 않게 하려면 `inline-block max-w-full`을 준다. 시험은 `e2e/long-names.spec.ts`다.
- 폭 기준은 `sm` 600px, `lg` 1024px, `xl` 1280px 셋뿐이다. `md`와 `2xl`은 없어서 써도 아무 일도 일어나지 않는다.
- shadcn 부품은 `npx shadcn add <이름>`으로 `src/ui/shadcn/`에 넣는다. 넣은 파일은 고치지 않는다.
- 글꼴 Gothic A1의 라이선스 `public/licenses/GothicA1-OFL.txt`는 빌드 결과물에 함께 실어야 하므로 지우지 않는다.
- 부품의 `import { cn } from "cn"`은 별칭으로 `src/lib/utils.ts`에 이어진다. 패키지의 `cn`은 토큰 이름을 몰라 `text-gym-body-15`와 `text-gym-muted`를 함께 쓰면 하나를 지운다.
