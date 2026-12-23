# 관리자 웹앱

센터 직원과 앱 관리자가 쓰는 웹앱이다. 무엇을 어떤 순서로 만드는지는 [구현계획](../docs/admin-web/implementation-plan.md)에 있다.

## 켜는 법

Node 24.5 이상의 24 계열과 설치된 Chrome이 필요하다. 이 폴더에서 실행한다.

```sh
npm ci
cp .env.example .env
npm run dev
```

`http://localhost:5173`을 연다. 서버가 이 주소의 요청만 받으므로 5173이 쓰이고 있으면 다른 포트로 옮기지 않고 실패한다. 먼저 켠 것을 끄고 다시 켠다. 로그인하려면 [백엔드](../backend/README.md)도 켜져 있어야 한다.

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

## 모양

- 값은 `src/styles/tokens.css`, Tailwind 이름은 `src/styles/theme.css`에 있다. 화면 코드는 `bg-gym-accent`, `text-gym-body-15`, `p-gym-16`, `rounded-gym-full`처럼 `gym-`이 붙은 이름을 쓴다.
- 폭 기준은 `sm` 600px, `lg` 1024px, `xl` 1280px 셋뿐이다. `md`와 `2xl`은 없어서 써도 아무 일도 일어나지 않는다.
- shadcn 부품은 `npx shadcn add <이름>`으로 `src/ui/shadcn/`에 넣는다. 넣은 파일은 고치지 않는다.
- 부품의 `import { cn } from "cn"`은 별칭으로 `src/lib/utils.ts`에 이어진다. 패키지의 `cn`은 토큰 이름을 몰라 `text-gym-body-15`와 `text-gym-muted`를 함께 쓰면 하나를 지운다.
