# 회원 앱 (member-gym-app)

체육관 예약 서비스의 회원용 앱이에요. Expo SDK 58, React Native, TypeScript로 만들고 안드로이드와 아이폰에서 돌아가요. 지금은 켤 때 서버에서 앱 버전과 로그인을 확인하고, 로그인한 회원에게 하단 네 탭을 보여 줘요. 회원은 센터를 바꿔 가며 센터별 수강권과 날짜별 수업을 보고 예약하거나 취소하고, 마이페이지에서 내 일정과 지난 수업을 보고 프로필을 고쳐요. 등록된 센터가 없으면 탭 대신 센터를 찾아 등록을 신청하고 그 상태를 봐요. 공지사항 탭에서는 고른 센터의 공지를 읽고, 위쪽 종을 누르면 알림 내역을 봐요. 설정에서 밝기와 색상을 고르거나 로그아웃할 수 있어요. 로그인 화면에서 회원가입하거나 비밀번호를 다시 정할 수 있어요.

버전을 정한 이유와 배포 흐름은 [기술 스택 문서](../docs/foundation/01-tech-stack.md)에 있어요.

## 먼저 알아둘 말

- **React Native**: React 코드로 휴대폰의 진짜 화면 부품을 그리는 도구예요. HTML 태그 대신 `View`(상자)와 `Text`(글자)를 써요.
- **Expo**: React Native 앱을 만들고 실행하고 빌드하는 일을 쉽게 해 주는 프레임워크예요.
- **Expo Go**: Expo가 스토어에 올려 둔 시험용 앱이에요. 우리 앱을 설치 파일로 만들지 않아도 이 앱 안에서 열어 볼 수 있어요.
- **Metro**: PC에서 켜 두는 개발 서버예요. 앱 코드를 하나로 묶어(번들) 휴대폰에 보내 줘요.
- **Expo Router**: 파일 위치가 곧 화면 주소가 되는 화면 이동 도구예요. `src/app/index.tsx`가 `/` 화면이에요.

## 폴더와 파일

| 위치 | 역할 |
|---|---|
| `src/app/` | 화면. 여기에 둔 파일이 화면 하나가 돼요. 화면이 아닌 코드는 `src/` 아래 다른 폴더에 둬요 |
| `src/app/_layout.tsx` | 모든 화면을 감싸는 공통 틀 |
| `src/app/(tabs)/` | 하단 네 탭. 괄호 폴더는 묶기만 하고 주소에는 나오지 않아요. `index.tsx`가 첫 탭인 수강권이에요 |
| `src/app/settings/` | 설정 화면들. `parts.tsx`는 개발 중에만 열리는 부품 보기 화면이에요 |
| `src/components/` | 버튼·카드·시트처럼 여러 화면이 함께 쓰는 부품. 타임리프의 공통 조각(fragment)과 비슷해요 |
| `src/theme/` | 색·글자·간격 값과 밝기·색상 설정. 웹의 `:root` CSS 변수 파일과 같은 역할이에요 |
| `src/dates/` | 달력의 날짜 계산. 한국 날짜를 `LocalDate`처럼 시각 없이 다뤄요 |
| `src/api/` | 서버 호출. 화면은 SDK를 직접 부르지 않고 여기 함수를 불러요. 스프링으로 치면 외부 API를 감싼 `@Service`예요 |
| `src/startup/` | 앱을 켤 때 하는 버전 확인. 통과해야 화면으로 보내는 점에서 스프링의 `Filter`와 비슷해요. 앱 정보의 최신 버전 조회(`version-query.ts`)도 여기 있어요 |
| `src/session/` | 로그인, 로그인 유지, 로그아웃. 아래 "로그인과 세션"에 설명이 있어요 |
| `src/signup/`, `src/reset/` | 회원가입과 비밀번호 찾기 화면. 아래 "회원가입"과 "비밀번호 찾기"에 설명이 있어요 |
| `src/otp/`, `src/password/` | 가입과 찾기가 함께 쓰는 문자 인증, 새 비밀번호 칸과 조건 검사. 문자 인증은 번호 변경도 써요 |
| `src/account/` | 비밀번호 다시 확인, 번호 변경, 탈퇴. 아래 "번호 변경과 탈퇴"에 설명이 있어요 |
| `src/queries/` | 서버 조회 결과의 보관과 다시 읽기. 아래 "조회와 센터"에 설명이 있어요 |
| `src/centers/` | 지금 센터 고르기, 센터 선택 메뉴, 센터가 없을 때의 화면, 등록 신청, 센터 관리, 네 탭의 공통 틀(`TabScreen`) |
| `src/commands/` | 신청·취소처럼 서버의 자료를 바꾸는 요청. 아래 "변경 요청"에 설명이 있어요 |
| `src/terms/` | 가입과 센터 신청이 함께 쓰는 약관 원문 화면과 동의 기록. `terms-reader.tsx`는 앱 정보에서 원문만 볼 때 써요. 개인정보처리방침의 주소는 `privacy-policy.ts` 한 곳에 있고, 출시 전에 바꿔야 해요 |
| `src/passes/` | 수강권 카드 |
| `src/classes/` | 수업예약 탭. `class-browser.tsx`가 고른 날짜와 달력, 목록, 시트를 묶어요. `class-view.ts`는 상태 글과 달력 범위, `class-detail-view.ts`는 상세의 수강권과 안내 글을 정하는 함수예요. 예약·취소·대기는 `class-sheet.tsx`가 보내고, 확인창의 내용과 결과 안내는 `class-offer.ts`가 정해요. `use-class-sheet.tsx`는 시트를 여닫고 결과를 알리는 일을 묶은 것으로, 마이페이지와 지난 수업도 함께 써요 |
| `src/notices/` | 공지사항 탭의 목록, 상세의 상태를 정하는 함수(`notice-view.ts`), 센터가 공지를 닫았을 때의 안내. 상세 화면은 `src/app/notices/[announcementId].tsx`이고 센터 ID와 공지 ID로 열어요. 뒤로 가면 연 화면으로 돌아가요 |
| `src/inbox/` | 알림 내역의 줄, 알림을 누르면 갈 곳과 종의 빨간 점을 정하는 함수(`inbox-view.ts`), 읽음 보내기(`send-read.ts`). 화면은 `src/app/inbox.tsx`예요 |
| `src/my/` | 마이페이지. 아래 "마이페이지"에 설명이 있어요 |
| `scripts/` | Node로 시험할 때만 쓰는 코드. 앱에는 들어가지 않아요 |
| `licenses/` | 앱에 싣는 글꼴 Gothic A1의 라이선스(SIL OFL 1.1). 지우지 않아요 |
| `app.json` | 앱 이름, 화면 방향, 빌드 번호 같은 앱 설정 |
| `metro.config.js` | 앱 폴더 밖의 [회원 SDK](../contracts/generated/member/)를 Metro가 읽게 하는 설정 |
| `.env.example` | 서버와 약관 사이트 주소 설정의 예시 |
| `package.json`, `package-lock.json` | 의존성과 고정 버전. 저장소 루트의 것과 별개예요 |

`.expo/`와 `node_modules/`는 자동으로 만들어지고 커밋하지 않아요.

## 설치

Node.js 22.13 이상(22.x), 24.3 이상(24.x), 26 이상 중 하나가 필요해요. 이 폴더에서 실행해요.

```bash
npm ci
```

패키지를 추가할 때는 `npm install` 대신 `npx expo install <패키지>`를 써요. Expo SDK에 맞는 버전을 골라 줘요.

## 화면 만들기

**색과 글자**는 값이 아니라 이름으로 써요. CSS의 `var(--accent)`와 같은 방식이라 밝기나 색상을 바꾸면 모든 화면이 함께 바뀌어요.

```tsx
const { colors } = useTheme();
<View style={{ backgroundColor: colors.surface, padding: space.s18 }}>
  <Text variant="heading17" color="accentText">카드 제목</Text>
</View>
```

- 색 이름은 `src/theme/colors.ts`, 글자 크기는 `typography.ts`, 간격과 모서리는 `sizes.ts`에 있어요. 값의 기준은 [디자인 시스템](../docs/member-app/design-system.md)이고, `npm test`가 시안의 값과 같은지 대조해요.
- 글자는 React Native의 `Text` 대신 `src/components/text.tsx`의 `Text`를 써요. 글꼴과 "글자 크기 120%까지" 규칙이 그 안에 있어요.
- 크기는 `height` 대신 `minHeight`로 줘요. 글자가 커져도 잘리지 않아요.

**새 화면**은 이렇게 더해요. `Screen`은 웹의 공통 레이아웃처럼 상단 바, 제목, 스크롤, 하단 버튼 자리를 맡아요.

1. `src/app/` 아래에 파일을 만들어요. `src/app/settings/account.tsx`의 주소는 `/settings/account`예요.
2. 화면 함수를 `export default`로 내보내고 `Screen` 안에 내용을 넣어요. 하단 탭 화면은 `TabScreen`을 써요.
3. 다른 화면에서 `router.push('/settings/account')`로 열어요. 스프링의 `@GetMapping` 주소로 이동하는 것과 비슷해요.

```tsx
export default function AccountScreen() {
  const router = useRouter();
  return (
    <Screen title="로그인 정보" bar={<BackBar onPress={() => router.back()} />}>
      <Card>…</Card>
    </Screen>
  );
}
```

부품의 모양과 상태는 휴대폰에서 설정(오른쪽 위 조절 아이콘) → "부품 보기 (개발용)"에서 볼 수 있어요. 시트 위에 띄우는 확인창은 `BottomSheet` 안에 넣어야 아이폰에서도 떠요.

## 서버 연결

서버 주소는 `application-local.yml`처럼 PC마다 다른 값이라 Git에 올리지 않는 파일에 둬요.

1. `.env.example`을 `.env.local`로 복사하고 두 주소에 PC의 와이파이 IP를 적어요. IP는 PC에서 `ipconfig`의 IPv4 주소로 확인해요.
2. [백엔드 README](../backend/README.md)대로 DB와 Spring 서버를 켜요.
3. 앱 버전 행을 넣어요. 방법은 [로컬 준비 문서의 "로컬 앱 버전"](../docs/backend/local-setup.md#로컬-골격-실행)에 있어요. 처음에는 명령의 `10,12`를 `1,1`(최소 1, 최신 1)로 바꿔 넣어요. 최신 번호는 나중에 낮출 수 없어요.
4. Metro를 다시 켜요. 주소는 Metro가 켜질 때 읽어요.

앱의 빌드 번호는 `app.json`의 `android.versionCode`와 `ios.buildNumber`예요. 설치 파일로 만든 앱에서는 기기에 설치된 번호를 써요.

| 상황 | 보이는 화면 |
|---|---|
| 내 빌드가 최신 이상 | 로그인 화면. 로그인돼 있으면 수강권 탭 |
| 최소 이상, 최신 미만 | "새 버전이 있어요". "나중에 하기"로 계속할 수 있어요 |
| 최소 미만 | "업데이트가 필요해요". 업데이트해야 들어갈 수 있어요 |
| 서버를 켜지 않았거나 버전 행이 없음 | "앱 버전을 확인하지 못했어요"와 "다시 시도" 버튼. 응답이 아예 없으면 15초 뒤에 보여요 |
| `EXPO_PUBLIC_API_BASE_URL`이나 `EXPO_PUBLIC_TERMS_BASE_URL`이 없거나 모양이 잘못됨 | 고칠 곳을 알려 주는 개발 오류 화면 |

## 로그인과 세션

접근 토큰(15분)은 메모리에, 갱신 토큰(30일)은 휴대폰이 암호화하는 저장소(`expo-secure-store`)에 둬요. 비밀번호는 저장하지 않아요.

| 파일 | 역할 |
|---|---|
| `src/api/auth.ts` | 로그인(A3), 갱신(A5), 로그아웃(E1)과 가입·찾기에 쓰는 호출(01, A1, A2, 02, A4, 03), 비밀번호 확인, 번호 변경(A6), 탈퇴(34) |
| `src/api/auth-tokens.ts` | 토큰 보관과 401 처리. 여러 요청이 함께 만료돼도 A5는 한 번만 보내고 각자 한 번만 다시 보내요 |
| `src/session/session.ts` | 켤 때, 로그인, 로그아웃의 순서와 지금 상태. 화면을 모르는 일반 함수라 Node로 시험해요 |
| `src/session/session-gate.tsx` | 상태에 맞는 화면. 로그인한 회원에게만 탭을 그려서 스프링 시큐리티의 필터와 같은 자리예요 |
| `src/session/login-form.ts`, `login-screen.tsx` | 로그인 화면의 안내·버튼 판정과 화면 |
| `src/session/secure-session-store.ts` | 보호 저장소 읽기와 쓰기 |
| `src/session/current-session.ts` | 앱이 쓰는 세션 하나. `useSessionState()`로 지금 계정과 세션을 읽어요 |

- 로그인이 필요한 API는 `session.call`로 불러요. 결과가 `dropped`면 로그인이 바뀌었거나 끝난 것이니 아무것도 하지 않아요.

  ```ts
  const result = await session.call((auth) => callApi((signal) => listMyCenters({ auth, signal })));
  ```

- 통신 실패로는 로그아웃하지 않아요. 서버가 A5에서 `SESSION_INVALID`라고 답할 때만 로그인 자료를 지워요.
- 로그아웃은 요청 키를 저장하고 시작해요. 도중에 앱이 꺼져도 다음에 켤 때 이어서 끝내요.
- 안드로이드 백업에서 로그인 자료를 빼는 설정은 `app.json`의 `expo-secure-store` 플러그인이 넣어요. 설치 파일을 만들 때 적용되므로 Expo Go에서는 확인할 수 없어요.

### 실제 서버로 시험하기

앱의 호출과 세션 코드를 휴대폰 없이 로컬 서버에 연결해 로그인부터 로그아웃까지 확인해요. 쓰던 DB를 건드리지 않게 다른 이름과 포트로 띄워요. Git Bash에서 실행해요.

```bash
# 1. backend/에서: 시험용 DB와 서버. 만료를 보려고 접근 토큰 수명을 5초로 줄여요
export GYM_DB_PORT=55442 GYM_SERVER_PORT=18080 GYM_SERVER_ADDRESS=127.0.0.1
docker compose -p gym-member-test up -d --wait
./gradlew bootRun --args='--spring.profiles.active=local --gym.auth.jwt.access-token-ttl=5s'

# 2. 새 창의 member-gym-app/에서: 앱 버전 행과 약관 행을 넣은 뒤 실행해요
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18080 npm run check:server

# 3. 서버를 Ctrl+C로 끄고 backend/에서: 시험용 DB를 지워요
docker compose -p gym-member-test down -v
```

앱 버전 행(`1,1`)과 약관 행의 SQL은 [로컬 준비 문서](../docs/backend/local-setup.md#로컬-골격-실행)에 있어요. 거기 나온 `docker compose exec`에도 `-p gym-member-test`를 붙여요. 비밀번호를 일부러 틀리는 시험이 있어서 한 시간에 세 번 넘게 돌리면 서버가 로그인을 잠가요.

## 회원가입

약관 → 회원 정보 → 문자 확인 순서로 받고, 인증번호를 확인한 뒤 가입 상태(02) → 비밀번호(A4) → 회원 정보와 동의(03)를 차례로 보내요. 끝나면 로그인한 채로 센터 확인으로 가요.

| 파일 | 역할 |
|---|---|
| `src/signup/signup-flow.tsx` | 화면 순서와 입력 보관. 입력은 메모리에만 있어요 |
| `src/signup/terms-step.tsx`, `info-step.tsx` | 약관 동의, 회원 정보 화면 |
| `src/signup/signup-form.ts`, `src/password/password-rules.ts` | 입력 검사. 화면과 떨어진 함수라 Node로 시험해요. 스프링의 `Validator`와 같은 자리예요 |
| `src/otp/` | 문자 확인 화면과 인증번호의 유효 시간(180초)·다시 받기(60초). 01과 A1도 여기서 보내요 |
| `src/api/terms.ts` | 약관 사이트의 현행 정보와 원문을 읽어 종류·버전·시행 시각·ID를 대조해요. 어긋나면 동의를 막아요 |
| `src/session/session.ts` | 인증번호를 확인한 뒤의 순서와 끊겼을 때의 판정 |

**도중 기록**은 로그인 자료에 함께 저장하는 `pending` 값 하나예요. 가입과 비밀번호 찾기가 함께 써요. 비밀번호와 인증번호는 저장하지 않아요.

| `pending` | 뜻 | 앱을 다시 켜면(02의 답) |
|---|---|---|
| `signup-verified` | 가입 인증번호를 확인함. 03은 아직 | 회원이면 "이미 가입된 번호예요", 아니면 약관부터 다시 |
| `signup-submitting` | 03을 보냄. 보내기 **전에** 적어요 | 회원이면 가입 완료, 아니면 약관부터 다시 |
| `reset-verified` | 찾기 인증번호를 확인함. A4는 아직 | 회원이면 새 비밀번호 화면, 아니면 가입으로 |
| `reset-submitting` | 찾기의 A4를 보냄. 보내기 **전에** 적어요 | 회원이면 이 로그인을 끝내고 처음부터 다시 찾기, 아니면 가입으로 |
| 없음 | 일반 로그인 | 회원이면 들어가고, 아니면 약관부터 다시 |

인증번호 발송, 비밀번호 설정과 03은 답이 없어도 저절로 다시 보내지 않아요. 03의 답을 잃으면 02로 결과를 확인해요. 약관은 조회라서 통신 실패에서 스스로 회복해요.

### 비밀번호 찾기

번호(01 → A1) → 문자 확인(A2 → 02) → 새 비밀번호(A4) 순서예요. 바꾸면 이 폰은 로그인한 채로 센터 확인으로 가고, 같은 계정의 다른 폰은 다음 요청에서 로그인이 끝나요.

- 화면은 `src/reset/`에 있어요. `reset-flow.tsx`가 순서를, `src/session/session.ts`의 `verifyReset`과 `resetPassword`가 인증 뒤의 판정을 맡아요.
- 예전과 같은 비밀번호(`PASSWORD_REUSED`)는 그 자리에서 다시 정해요.
- A4의 답을 잃으면 바뀌었는지 짐작하지 않아요. 02를 확인하고 이번 로그인을 끝낸 뒤 처음부터 다시 찾게 해요.

가입과 찾기를 마친 알림(토스트)은 `src/centers/centers-provider.tsx`가 센터 목록을 읽은 뒤 한 번만 띄워요. 생년월일 달력은 `DatePickerSheet`에 `yearRange`를 주면 연도부터 골라요. 홀딩처럼 `range`만 주면 달 화살표만 있어요.

### 가입 시험하기

약관은 Spring이 아니라 따로 뜨는 [약관 사이트](../terms-site/README.md)에서 읽어요. 저장소 루트에서 켜요.

```bash
node terms-site/scripts/build.mjs --out terms-site/dist/current
node terms-site/server.mjs --root terms-site/dist/current --host <PC의 IP>
```

- `<PC의 IP>`는 `.env.local`의 `EXPO_PUBLIC_TERMS_BASE_URL`에 적은 것과 같아야 해요. 앱은 원문 주소가 이 주소로 시작하는지도 대조해요.
- DB의 약관은 `seedLocal`이 이 사이트와 같은 것으로 넣어요. 둘이 다르면 가입 마지막에 "약관이 바뀌었어요"가 나와요.
- 인증번호 `123456`은 010-0000-0001에만 정해져 있어요. 다른 번호의 인증번호는 Spring 창의 `[가짜 SMS…]` 줄에 나와요.

## 번호 변경과 탈퇴

| 파일 | 역할 |
|---|---|
| `src/app/settings/account.tsx`, `phone.tsx` | 로그인 정보(X2)와 휴대폰 번호 상세. 바꾼 결과도 여기서 알려요 |
| `src/account/password-screen.tsx`, `password-view.ts` | 지금 비밀번호를 다시 확인하는 화면과 그 안내. 번호 변경과 탈퇴가 함께 써요 |
| `src/account/phone-change-flow.tsx`, `new-phone-step.tsx` | 비밀번호 → 새 번호 → 문자 확인의 순서 |
| `src/account/phone-change.ts` | 번호가 바뀌었는지 판정하는 함수. Node로 시험해요 |
| `src/app/settings/withdraw.tsx`, `withdraw-password.tsx` | 탈퇴 안내와 비밀번호 확인 |
| `src/account/withdrawal-gate.tsx` | 탈퇴를 보낸 뒤의 화면. 회원 화면 밖에서 그려서 뒤로 가도 옛 화면이 열리지 않아요 |
| `src/session/session.ts` | 탈퇴(34)의 순서와 판정 |

- **번호 변경**: 답을 잃거나 500·503이면 X2로 지금 번호를 읽어 판정해요. 새 번호면 완료, 답을 잃었는데 이전 번호면 같은 인증번호로 한 번 다시 보내고, 둘 다 아니면 다른 기기에서 바꾼 거예요. X2도 읽지 못하면 "결과 확인"을 보여요.
- **탈퇴**: 보내기 전에 요청 키, 내 번호, 시각을 보호 저장소에 적어요. 답을 잃으면 같은 키로 다시 보내고, 로그인이 없어졌으면 01이 가입되지 않은 번호라고 할 때만 완료예요. 앱을 껐다 켜도 이어서 확인해요. 누른 지 10분이 지나면 다시 보내지 않고 로그인이 살아 있는지만 봐요. 끝나면 적어 둔 것과 받아 둔 자료를 지워요. 밝기와 색상은 회원의 것이 아니라 이 폰의 설정이라 남겨요.
- 연결이 돌아오면 두 경우 모두 저절로 한 번 확인해요.

## 조회와 센터

서버에서 읽은 내용은 `@tanstack/react-query`가 메모리에 보관해요. 스프링의 `@Cacheable`처럼 키로 찾아요.

| 조회 | 키 |
|---|---|
| 내 센터(09) | `[계정 ID, 세션 ID, 'my-centers']` |
| 센터 검색(05) | `[계정 ID, 세션 ID, 'search', 검색어]` |
| 수강권(17) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'passes']` |
| 수강권 사용 내역(18) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'history', 수강권 ID]` |
| 날짜별 수업(13) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'classes', 날짜]` |
| 달력 표시(15) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'calendar', 첫날, 끝 다음 날]` |
| 수업 상세(14) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'class', 수업 ID]` |
| 내 일정(16) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'upcoming']` |
| 지난 수업(16) | `[계정 ID, 세션 ID, 'center', 센터 ID, 'past', 달, 끝 다음 날]` |
| 공지 목록(26) | `[계정 ID, 세션 ID, 'notices', 센터 ID, 'list']` |
| 공지 상세(27) | `[계정 ID, 세션 ID, 'notices', 센터 ID, 'detail', 공지 ID]` |
| 알림 내역(28) | `[계정 ID, 세션 ID, 'inbox', 센터 ID 또는 null]`. 등록된 센터가 없으면 null이에요 |
| 프로필(X2) | `[계정 ID, 세션 ID, 'profile']` |
| 앱 정보의 최신 버전(X1) | `['app-version']`. 화면을 닫으면 버려요 |
| 약관 원문(W) | `['terms', 종류]`. 회원의 것이 아니라서 로그아웃해도 남아요 |
| 연결 끊기 미리보기(11) | `[계정 ID, 세션 ID, 'disconnect-preview', 센터 ID]`. 확인창을 닫으면 버리고 열 때마다 새로 읽어요 |

- **키가 섞임을 막아요.** 센터나 계정이 다르면 다른 칸이라, 늦게 온 이전 센터의 응답이 지금 화면에 들어오지 않아요. 로그아웃하거나 세션이 끝나면 모두 비워요.
- **센터 고르기**는 `src/centers/center-view.ts`의 `chooseCenter`가 해요. 고른 센터가 내 센터 목록에 있으면 그대로, 없으면 첫 센터예요. 고른 값은 메모리에만 있어서 앱을 다시 켜면 첫 센터부터 보여요. 화면에서는 `useCenters()`로 읽어요.
- **다시 읽는 때**는 앱으로 돌아왔을 때, 연결된 망이 바뀌었을 때(끊김 → 휴대폰 데이터 → 와이파이), 화면을 당겼을 때예요. 모두 `readAgain`이 해요. 기다리던 조회를 버리고 내 센터와 지금 보이는 탭을 처음부터 읽어요. 실패해도 보이던 내용은 남겨요.
- **통신이 안 될 때**는 사용자가 누르지 않아도 스스로 회복해요. 끊긴 조회는 1초 간격으로 다섯 번 더 보낸 뒤에, 15초를 다 기다린 조회는 바로 실패를 보여요. 실패 안내가 떠 있는 동안에도 3초마다 조용히 다시 읽어서 서버에 닿으면 안내가 사라져요. 휴대폰이 끊겨 있거나 앱이 뒤에 있거나 서버가 거절했으면 되풀이하지 않아요.
- **변경 요청과 토큰 갱신**은 위의 재시도로 되풀이하지 않아요. 토큰 갱신(A5)의 답을 잃으면, 조회는 사용자가 새로고침하거나 망이 바뀌거나 앱으로 돌아올 때만 다시 보내요. 서버가 이미 쓴 갱신 토큰을 또 받으면 로그인을 끝내기 때문이에요. 조회를 버려도 진행 중인 토큰 갱신은 끝까지 두고, 새 조회가 그 결과를 함께 써요.
- **실패를 보일지**는 `isError` 대신 `hasFailed`로, **갱신 표시를 보일지**는 `isFetching` 대신 `isRefreshing`으로 판정해요. 그래야 조용히 다시 읽는 동안 안내가 깜빡이지 않아요.
- **센터 안의 새 조회**는 `src/queries/member-queries.ts`에 `passes`처럼 더해요. `readInCenter`로 부르면 센터를 이용할 수 없게 됐을 때(`ACCESS_DENIED`) 내용을 지우고 내 센터부터 다시 읽어요.

## 변경 요청

신청, 취소, 지우기처럼 서버의 자료를 바꾸는 요청은 모두 `commands.run`으로 보내요. 답을 잃어도 두 번 처리되지 않게 하는 공통 방법이고, 예약과 홀딩도 이어서 써요.

```ts
const outcome = await commands.run(owner, {
  operation: 'cancel_join',
  centerId,
  input: { joinRequestId },
});
if (outcome.kind === 'done') showToast('신청을 취소했어요');
```

1. 한 동작에 **요청 키**(`requestId`, 문서의 R)를 하나 붙이고, 보내기 전에 보호 저장소에 적어요. 서버는 키를 기억해서 같은 키를 두 번 처리하지 않아요. 결제의 멱등 키와 같아요.
2. 성공이나 분명한 거절이면 끝이에요. 서버가 아무 일도 하지 않았다는 일시 오류(`TEMPORARILY_UNAVAILABLE`)만 같은 키로 두 번 더 보내요.
3. 답이 없거나 알 수 없는 답이면 다시 보내지 않고 **결과부터 물어요**(X8). 처리됐으면 완료예요. 기록이 없다고 하면(`UNKNOWN`) 지금도 할 수 있는 일인지 확인하고 같은 키로 다시 보내요. 다시 보내는 것은 **누른 지 10분 안에만** 해요. 10분이 지났으면 기록을 지우고 끝내며(`expired`), 회원이 다시 누르면 새 요청이에요. 시간은 폰 시계로 재고, 시계가 뒤로 갔으면 지난 것으로 봐요. 연결 끊기(12)는 `ACCESS_DENIED`도 이렇게 물어요. 통신 라이브러리가 답을 잃은 요청을 스스로 다시 보내면, 이미 끊긴 센터라 성공 대신 이 거절이 오기 때문이에요.
4. X8의 답도 없으면 3초마다, 결과를 모르면 10초마다 다시 확인해요. 끊겨 있거나 앱이 뒤에 있으면 쉬고, 돌아오면 바로 해요. 앱을 껐다 켜도 같은 로그인이면 이어서 확인해요.
5. 확인하다가 접근 토큰이 만료됐으면 **토큰 갱신(A5)도 다시 보내요.** 조회와 달리 회원이 누른 일을 끝맺어야 하기 때문이에요. 답을 잃은 A5를 서버가 이미 처리했다면 그 로그인은 되살릴 수 없어서 로그인 화면으로 가요.

- `run`은 결과가 분명해질 때까지 끝나지 않아요. 그동안의 모습은 `usePendingCommand(centerId)`로 읽어요. 같은 센터에는 결과를 알 때까지 다른 변경을 보내지 않아요(예약과 대기는 같은 수업에만, 홀딩은 같은 수강권에만).
- 결과를 알면 관련 조회(09, 05)를 다시 읽은 뒤에 끝나요. 다시 읽지 못했으면 `refreshed`가 `false`예요.
- **새 변경을 더할 때**는 `src/commands/commands.ts`의 `Command`에 동작 이름을, `src/api/commands.ts`에 보내는 법을 더해요. 센터가 아닌 것이 대상이면 `targetOf`를(순서 저장은 대상 센터가 없어 `null`이에요), 끝난 뒤 지우거나 다시 읽을 조회가 다르면 `current-commands.ts`의 `refresh`를 함께 고쳐요(연결 끊기는 그 센터의 내용을 먼저 지워요). 다시 보내기 전에 살펴볼 것이 있으면 `checkResend`에 더해요.

### 예약과 대기

예약(22), 예약 취소(23), 대기 신청(24), 대기 취소(25)는 모두 수업 상세 시트에서 보내요.

| 파일 | 역할 |
|---|---|
| `src/classes/class-sheet.tsx` | 하단 버튼 → 확인창 → 보내기. 보내기 직전에 상세(14)를 새로 읽어 확인창의 내용과 같을 때만 보내요. 예약 취소는 돌아올 횟수가 있는 수강권(17)도 함께 읽어요 |
| `src/classes/class-offer.ts` | 확인창의 내용(`Offer`), 달라졌는지(`isSameOffer`), 결과 안내를 정하는 함수. 화면과 떨어져 있어 Node로 시험해요 |
| `src/classes/use-class-sheet.tsx` | 시트를 닫았거나 앱을 다시 켰을 때 목록 위에서 결과를 알려요 |

- 이 요청들의 입력에는 센터가 없어서, 어느 센터의 어느 수업인지를 `run`의 `lesson`으로 함께 줘요. 폰에만 적고 서버에는 보내지 않아요. 결과를 모르는 동안 **그 수업만** 막고 다른 수업은 막지 않아요.
- `lesson.warned`는 회원이 확인창에서 취소 불가나 재예약 불가 안내를 보았는지예요. 답을 잃어 다시 보내기 전에 이 안내가 새로 생겼으면 보내지 않고 다시 확인받아요. 횟수나 마감이 달라진 것은 서버가 판정해요.
- 끝나면 `memberQueries.refreshClass`가 09·13·14·15·16·17을 다시 읽어요. 수강권 탭이 가려져 있어도 남은 횟수가 바로 맞아요. 열어 둔 수강권 상세의 사용 내역(18)도 다시 읽어요.

### 수강권 상세와 홀딩

홀딩 신청(19), 취소(20), 지금 끝내기(21)도 `commands.run`으로 보내요.

| 파일 | 역할 |
|---|---|
| `src/app/passes/[passId]/index.tsx`, `src/passes/hold-card.tsx`, `pass-history.tsx` | 수강권 상세(17). 사용 내역(18)은 따로 읽어서 실패하면 그 부분만 다시 시도해요 |
| `src/app/passes/[passId]/hold.tsx` | 홀딩 신청. 시작일과 종료일은 달력에서 골라요 |
| `src/passes/my-passes.tsx` | 수강권 탭의 카드와 홀딩 관리. 기간이 끝나 카드가 사라진 수강권의 홀딩도 여기서 취소하고 끝내요 |
| `src/passes/hold-offer.ts` | 고를 수 있는 날짜, 확인창의 내용, 막는 이유, 결과 안내를 정하는 함수. Node로 시험해요 |
| `src/passes/send-hold.ts` | 보내기 직전에 09와 17을 다시 읽어 확인창의 내용과 같을 때만 보내요 |
| `src/passes/use-hold-changes.tsx`, `use-hold-status.tsx` | 취소와 끝내기의 확인창, 결과를 모를 때의 안내. 상세와 수강권 탭이 함께 써요 |
| `src/passes/use-hold-conflicts.tsx` | 예약과 겹쳐 거절됐을 때 같은 수강권의 수업(16, 필요하면 14)을 보여 줘요. 취소는 회원이 직접 해요 |

- 날짜 범위는 서버의 오늘로 정해요. 폰의 날짜는 쓰지 않아요.
- 어느 센터의 어느 수강권인지는 `run`의 `hold`로 함께 줘요. `lesson`처럼 폰에만 적어요. `hold.warned`는 "오늘 시작하는 홀딩은 취소할 수 없어요"를 보았는지예요. 다시 보내기 전에 날이 바뀌어 이 경고가 새로 생겼으면 보내지 않아요.
- 끝나면 `memberQueries.refreshHold`가 09·13·14·15·16·17·18을 다시 읽어요.

### 마이페이지

| 파일 | 역할 |
|---|---|
| `src/app/(tabs)/my.tsx`, `src/my/profile-head.tsx`, `my-schedule.tsx` | 마이페이지 탭. 프로필과 일정은 따로 읽어서, 하나가 실패하면 그 부분만 다시 시도해요 |
| `src/my/next-class.tsx`, `schedule-row.tsx` | 다음 수업 카드와 일정 한 줄 |
| `src/my/schedule-view.ts` | 16의 답을 화면의 글로 바꾸는 함수. Node로 시험해요 |
| `src/app/past-classes.tsx` | 지난 수업. 한 달씩 보여요 |
| `src/app/profile.tsx`, `src/my/profile-form.ts` | 프로필 수정(04). 입력 칸(`src/signup/personal-fields.tsx`)과 검사는 회원가입과 함께 써요 |

- **오늘은 서버의 날짜예요.** 내 일정은 09로 센터의 오늘을 먼저 확인한 뒤 그날부터 16을 읽어요. 폰의 날짜는 쓰지 않아요.
- 수업을 누르면 수업예약과 같은 상세 시트가 열려요. 정지한 센터에서도 본인 예약과 대기를 취소할 수 있어요.

### 센터 등록 신청

| 파일 | 역할 |
|---|---|
| `src/app/centers/index.tsx` | 센터 검색(05). 0.3초 동안 글자를 치지 않으면 찾아요 |
| `src/app/centers/[centerId].tsx` | 센터 상세와 신청(06). 신청 결과에 따라 다음 화면을 정해요 |
| `src/centers/consent-sheet.tsx` | 정보 제공 동의. 신청할 때마다 새로 받아요 |
| `src/centers/request-card.tsx` | 신청 카드. 취소(07), 지우기(08), 다시 신청. 센터 관리 화면에서도 쓸 수 있게 따로 뒀어요 |
| `src/centers/join-view.ts` | 버튼과 안내의 판정. 화면과 떨어진 함수라 Node로 시험해요 |

첫 센터가 승인된 것을 알게 되면 어느 화면에 있든 수강권 탭으로 가요(`centers-provider.tsx`). 이미 센터가 있으면 고른 센터를 그대로 둬요.

### 센터 관리

| 파일 | 하는 일 |
|---|---|
| `src/app/settings/centers/index.tsx` | 등록한 센터와 신청 카드. 연결 끊기(12)를 보내고 결과를 알려요 |
| `src/app/settings/centers/reorder.tsx` | 위·아래 버튼으로 순서 바꾸기(10). 그사이 센터가 바뀌었으면 최신 목록에서 다시 정해요 |
| `src/centers/center-card.tsx` | 등록한 센터 카드 |
| `src/centers/disconnect-dialog.tsx` | 연결 끊기 확인창. 취소되거나 남는 예약(11)을 읽은 뒤에만 끊을 수 있어요 |
| `src/centers/manage-view.ts` | 순서 옮기기, 확인창과 안내의 글. 화면과 떨어진 함수라 Node로 시험해요 |
- **공지 상세(27)의 `ACCESS_DENIED`** 만으로는 까닭을 알 수 없어요. 내용을 가리고 아직 회원인지(02, `session.confirmMember`)와 내 센터(09)를 한 번씩 확인해, 이 공지만 볼 수 없는지 센터를 떠났는지 정해요. 지워진 공지(`ANNOUNCEMENT_DELETED`)는 이 확인 없이 바로 알려요.
- **알림 읽음(29, 30)** 은 `commands.run`으로 보내지 않아요. 답을 잃어도 다시 누르면 되는 일이라 가려던 화면을 막지 않아요. 읽었는지는 끝난 뒤 다시 읽은 알림 내역으로만 보여요.

연결을 끊은 센터가 고른 센터였으면 남은 첫 센터로, 마지막 센터였으면 센터가 없을 때의 화면으로 바뀌어요.

## 시험 자료로 보기

서버의 DB에 [시험 자료](../backend/README.md#seed-local)를 넣으면 앱 버전 행까지 함께 들어가요. `backend/`에서 `.\gradlew.bat seedLocal`을 실행하고 앱에서 아래 번호로 로그인해요. 비밀번호는 위 문서에 있어요. DB 포트를 바꿔 띄웠다면 `seedLocal`에도 같은 `GYM_DB_PORT`를 줘요.

| 번호 | 보이는 것 |
|---|---|
| 010-0000-0011 | 두 센터. 위의 센터 이름을 눌러 바꾸면 수강권도 바뀌어요 |
| 010-0000-0012 | 한 센터 |
| 010-0000-0013 | 센터 없음, 승인을 기다리는 신청 |
| 010-0000-0014 | 센터 없음, 신청 없음 |

## 휴대폰에서 열기

1. 휴대폰에 스토어의 **Expo Go**를 설치해요. Expo Go는 SDK 버전이 맞아야 하므로 SDK 58을 지원하는 버전인지 확인해요.
2. 휴대폰과 PC를 같은 와이파이에 연결해요.
3. 아이폰이라면 아래 표의 로그인을 먼저 해요.
4. 이 폴더에서 `npm start`를 실행하면 터미널에 QR 코드가 나와요.
5. 휴대폰으로 QR 코드를 찍어요. 서버까지 연결했다면 로그인 화면이 보여요. 서버를 켜지 않았다면 "앱 버전을 확인하지 못했어요"가 보여요.

| | 안드로이드 | 아이폰 |
|---|---|---|
| QR 코드 찍기 | Expo Go 앱 안의 QR 스캔 | 기본 카메라 앱 |
| Expo 계정(무료) | 없어도 돼요 | 필요해요. PC에서 `npx expo login`을 하고, Expo Go 오른쪽 위 계정 아이콘에서도 **같은 계정**으로 로그인해요 |

코드를 저장하면 휴대폰 화면이 바로 바뀌어요. 끝낼 때는 터미널에서 `Ctrl+C`를 눌러요.

열리지 않으면 이렇게 해 봐요.

- Windows 방화벽이 Node.js 연결을 물으면 개인 네트워크를 허용해요.
- 그래도 안 되면 PC에서 `npx expo login`으로 Expo 계정에 먼저 로그인하고 `npx expo start --tunnel`로 켜요. 외부 서버를 거쳐 연결하는 방식이라 조금 느려요.

### 에뮬레이터로 열기

휴대폰이 없으면 PC 안의 가상 안드로이드 폰으로 봐요.

Android Studio 없이 Android SDK의 명령줄 도구만 써요. 메모리를 많이 쓰니 한 대만 켜고, 다 보면 꺼요. PowerShell에서 실행해요.

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
& "$sdk\emulator\emulator.exe" -list-avds              # 만들어 둔 가상 폰의 이름
& "$sdk\emulator\emulator.exe" -avd <이름> -memory 1536 # 켜기. 이 창은 켜 둬요
& "$sdk\platform-tools\adb.exe" emu kill               # 새 창에서 끄기
```

가상 폰이 켜지면 `npm start`를 켠 터미널에서 `a`를 눌러요. Expo Go가 없으면 설치한 뒤 앱을 열어요.

`.env.local`의 주소는 휴대폰에서 쓰던 PC의 와이파이 IP 그대로 두면 돼요.

## 검사

```bash
npm run typecheck            # 타입 검사(시험 파일은 빼요)
npm test                     # 판정 함수 시험(Node 22.18 이상). 스프링의 단위 시험과 같아요
npx expo-doctor              # 설정과 의존성 점검
npx expo install --check     # Expo SDK에 맞는 버전인지 점검
```

윈도우에서 Metro를 켠 채 화면 파일을 더하거나 고치면, 자동으로 만들어지는 `.expo/types/router.d.ts`에 주소가 `/centers` 대신 `/centers/index`로 적혀 맞는 코드도 타입 검사에서 틀렸다고 나올 수 있어요. 그때는 `npx expo customize tsconfig.json`으로 그 파일을 다시 만든 뒤 바로 검사해요. Metro는 끄지 않아도 돼요.
