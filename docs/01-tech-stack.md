# 01. 기술 스택

체육관 예약 서비스(회원 앱 + 관리자 웹)에서 쓰는 기술과 버전을 정리한 문서예요.

- **버전 확인일**: 2026-12-12 (npm 레지스트리와 각 공식 문서 기준)
- **원칙**: 여기 적힌 버전은 서로 호환되는 조합으로 확인한 것이에요. 버전을 올릴 때는 [5장 버전 고정 규칙](#5-버전-고정-규칙)을 먼저 보세요.

---

## 1. 전체 구성

```
[회원 앱]  Expo (React Native)          [관리자 웹]  Vite + React
   안드로이드 / 아이폰                      PC 브라우저
        └──────────────┬──────────────────────┘
                       │ supabase-js (HTTPS)
                       ▼
        ┌──────────── Supabase 프로젝트 ────────────┐
        │ Auth (로그인)    자동 REST API   Storage   │
        │        └────> PostgreSQL + RLS            │
        │               ├ DB 함수 (예약·취소·차감)   │
        │               └ pg_cron (만료 알림 등)     │
        │ Edge Functions (푸시·알림톡·결제 알림)     │
        └───────────────────────────────────────────┘
```

| 영역 | 선택 | 한 줄 이유 |
|---|---|---|
| 회원 앱 | Expo SDK 58 + React Native + TypeScript | 코드 한 벌로 안드로이드·아이폰. 맥 없이 EAS 클라우드로 빌드·배포 |
| 관리자 웹 | Vite + React + TypeScript | 로그인 뒤에서만 쓰는 화면이라 서버 렌더링이 필요 없고, 정적 파일로 배포 |
| 백엔드·DB | Supabase (PostgreSQL) | 로그인·DB·파일·권한이 처음부터 제공됨. 표준 PostgreSQL이라 이전이 쉬움 |
| 추후 | Spring Boot 추가 가능 | 앱이 커지면 같은 DB에 스프링을 붙여 기능 단위로 이전 ([8장](#8-스프링-이전을-대비한-규칙)) |

### 저장소 구조 (제안)

```
gym-app/
├─ member-gym-app/      회원 앱 (Expo)
├─ admin-gym-webapp/    관리자 웹 (Vite)
├─ supabase/            마이그레이션 SQL, 시드 데이터, Edge Functions
├─ docs/                문서
└─ package.json         Supabase CLI만 설치 (devDependency)
```

- 두 앱은 **각자 `package.json`과 `node_modules`를 가져요.** npm workspaces로 묶지 않아요. React Native는 React 버전이 하나로 고정되어야 하는데, 묶으면 웹 쪽 React와 섞여 충돌하기 쉬워요.
- 두 앱이 공유하는 것은 DB 타입 파일 하나예요. Supabase CLI가 DB 구조에서 TypeScript 타입을 생성하고, 이 파일을 두 앱에 각각 출력해요.

---

## 2. 개발 환경

| 도구 | 필요 버전 | 현재 PC | 비고 |
|---|---|---|---|
| Node.js | 24.3 이상 (24 계열) | 24.20.0 ✅ | Expo 58은 22.13+ / 24.3+ / 26+만 지원. 홀수 버전(23, 25)은 미지원 |
| npm | - | 11.19.0 ✅ | |
| Git | - | 2.55.0 ✅ | |
| Docker Desktop + WSL2 | - | 29.9.2 ✅ | 로컬 Supabase 실행용 |
| 메모리 | 16GB 권장 | 15.6GB ✅ | 로컬 Supabase가 컨테이너 여러 개를 띄움 |
| JDK | (추후 스프링용) | Temurin 21 ✅ | 지금은 쓰지 않음 |
| Android Studio | 선택 | 미설치 | 에뮬레이터가 필요할 때만 설치. 빌드는 EAS 클라우드로 함 |
| 맥 / Xcode | 불필요 | - | iOS 빌드는 EAS 클라우드가 대신함 |

테스트 기기는 **안드로이드폰 1대와 아이폰 1대**가 필요해요. 윈도우에서는 iOS 시뮬레이터를 쓸 수 없어서 아이폰은 실기기로만 테스트해요.

---

## 3. 회원 앱 (`member-gym-app`)

### 핵심 버전

Expo SDK 58이 고정하는 조합이에요.

| 패키지 | 버전 |
|---|---|
| `expo` | ~58.1.3 |
| `react-native` | 0.88.2 |
| `react` / `react-dom` | 19.3.0 |
| `expo-router` | ~58.1.0 |
| `typescript` | ~6.0.3 |
| `@types/react` | ~19.3.0 |
| `react-native-reanimated` / `react-native-worklets` | 4.7.1 / 0.13.0 |
| `react-native-gesture-handler` | ~3.3.0 |
| `react-native-screens` | ~4.31.0 |
| `react-native-safe-area-context` | ~5.11.1 |

### 기능별 라이브러리

| 용도 | 패키지 | 버전 |
|---|---|---|
| 서버 연동 | `@supabase/supabase-js` | 2.120.x |
| 로그인 토큰 저장 | `expo-secure-store` | ~58.0.4 |
| 일반 저장소 | `@react-native-async-storage/async-storage` | 2.2.0 |
| 푸시 알림 | `expo-notifications` | ~58.1.11 |
| 개발용 빌드 | `expo-dev-client` | ~58.0.23 |
| 심사 없는 업데이트 | `expo-updates` | ~58.0.23 |
| 이미지 | `expo-image` | ~58.0.19 |

인증번호 가입과 비밀번호 로그인은 `@supabase/supabase-js`만으로 구현해요. 소셜 로그인용 라이브러리(`expo-apple-authentication`, `expo-web-browser`, `expo-auth-session`)는 소셜 로그인을 붙일 때 추가해요([9장](#9-로그인-방식)).

### 스타일

React Native 기본 **`StyleSheet`**를 써요. NativeWind는 쓰지 않아요.

- NativeWind 정식판(4.2.7)은 Tailwind CSS 3만 지원하고, Tailwind 4를 지원하는 NativeWind 5는 아직 RC예요.
- 관리자 웹은 Tailwind 4를 쓰므로, NativeWind를 넣으면 한 저장소에 Tailwind 메이저 버전이 두 개가 돼요.

### 지원 OS

| | 최소 버전 | 빌드 기준 |
|---|---|---|
| 안드로이드 | 7 이상 | compileSdk 37, targetSdk 36 |
| iOS | 16.4 이상 | Xcode 26.4 이상 (EAS 클라우드가 제공) |

### 프로젝트 생성

```bash
npx create-expo-app@latest member-gym-app --template default@sdk-58
```

---

## 4. 관리자 웹 (`admin-gym-webapp`)

| 패키지 | 버전 | 비고 |
|---|---|---|
| `vite` | 8.4.x | |
| `@vitejs/plugin-react` | 6.3.x | Vite 8 필요 |
| `react` / `react-dom` | 19.3.x | |
| `react-router` | 8.5.x | React 19.2.7 이상, Node 22.22 이상 필요 |
| `typescript` | ~6.0.3 | 회원 앱과 같은 버전으로 통일 |
| `tailwindcss` + `@tailwindcss/vite` | 4.3.x | |
| shadcn/ui (`shadcn` CLI) | 4.24.x | 표, 폼, 다이얼로그 등 관리자 화면 부품 |
| `@supabase/supabase-js` | 2.120.x | 회원 앱과 같은 버전 |

```bash
npm create vite@latest admin-gym-webapp -- --template react-ts
```

### 두 앱에서 공통으로 쓰는 라이브러리

| 용도 | 패키지 | 버전 |
|---|---|---|
| 서버 데이터 조회·캐시 | `@tanstack/react-query` | 5.108.x |
| 화면 상태 관리 | `zustand` | 5.1.x |
| 폼 | `react-hook-form` | 7.93.x |
| 입력 검증 | `zod` | 4.6.x |
| 폼-검증 연결 | `@hookform/resolvers` | 7.0.x |

---

## 5. 버전 고정 규칙

### npm 최신 버전을 그대로 쓰면 안 되는 것

| 패키지 | npm 최신 | 써야 할 버전 | 이유 |
|---|---|---|---|
| `react-native` | 0.89.0 | 0.88.2 | Expo 58이 0.88에 고정 |
| `react` (회원 앱) | 19.3.1 | 19.3.0 | Expo 58 고정값 |
| `react-native-reanimated` | 4.8.1 | 4.7.1 | 4.8은 worklets 0.14가 필요한데 Expo 58은 0.13 |
| `@react-native-async-storage/async-storage` | 3.1.1 | 2.2.0 | Expo 58 고정값 |
| `typescript` | 7.0.2 | ~6.0.3 | Expo 58 템플릿 기준. typescript-eslint가 6.1 미만만 지원 |
| `@supabase/supabase-js` | 3.0.0-next | 2.x | v3는 프리릴리스 |
| `expo` | 59.0.1 (`next` 태그) | 58 | SDK 59는 정식 출시 전 |

### 지킬 규칙

1. **회원 앱에서는 `npm install` 대신 `npx expo install <패키지>`로 설치해요.** Expo SDK에 맞는 버전을 자동으로 골라줘요.
2. 패키지를 추가하거나 올린 뒤에는 `npx expo-doctor`로 버전 불일치를 확인해요.
3. Expo SDK는 메이저 단위로 올려요(58 → 59). 개별 패키지만 따로 올리지 않아요.
4. 네이티브 라이브러리를 추가하면 Development Build를 다시 만들어야 해요([7장](#7-개발빌드배포-흐름)).

---

## 6. 백엔드 (Supabase)

### 구성 요소

| 기능 | 역할 | 스프링으로 치면 |
|---|---|---|
| PostgreSQL | 데이터 저장 | RDS |
| RLS | 테이블 접근 규칙 (센터별·회원별 데이터 분리) | 서비스 코드의 권한 체크 |
| DB 함수 (RPC) | 예약·취소·차감 같은 핵심 로직 | 서비스 메서드 |
| Auth | 회원가입(인증번호 확인), 비밀번호 로그인, 토큰 발급 | Spring Security + 로그인 API |
| Edge Functions | 푸시·알림톡 발송, 결제 알림 수신 (TypeScript) | 외부 연동용 컨트롤러 |
| pg_cron | 만료 알림, 노쇼 처리 같은 예약 작업 | `@Scheduled` |
| Storage | 파일 업로드 | S3 |

### Supabase CLI

- 버전: **3.6.x**. 저장소 루트의 `package.json`에 devDependency로 설치해요. 전역 설치는 지원하지 않아요.
- v3(2026-11 출시)부터 **모든 명령이 기본으로 로컬을 대상**으로 해요. 클라우드에 반영하려면 `--remote`를 붙여야 하고, 클라우드를 바꾸는 명령은 확인 질문을 해요(기본 답은 "아니오").

```bash
# 처음 한 번
npx supabase init                       # supabase/ 폴더와 설정 파일 생성
npx supabase start                      # 내 PC에 Supabase 전체 실행 (Docker)

# 평소 개발
npx supabase migration new <이름>       # 마이그레이션 SQL 파일 생성
npx supabase db reset                   # 로컬 DB 초기화 + 마이그레이션 + 시드
npx supabase gen types typescript > <출력 경로>   # 로컬 DB에서 타입 생성
npx supabase functions serve            # Edge Functions 로컬 실행
npx supabase stop

# 클라우드에 반영
npx supabase login
npx supabase link --project-ref <프로젝트 ref>
npx supabase db push --remote           # 마이그레이션을 클라우드에 적용
npx supabase functions deploy           # Edge Functions 배포
```

로컬 접속 정보(기본 포트):

| 서비스 | 주소 |
|---|---|
| API | `http://127.0.0.1:54321` |
| DB | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Studio (관리 화면) | `http://127.0.0.1:54323` |
| Mailpit (가짜 메일함) | `http://127.0.0.1:54324` |

> **워크트리 주의**: 기본 포트로는 PC당 로컬 Supabase를 하나만 띄울 수 있어요. 워크트리 여러 개에서 동시에 `start`하면 포트가 충돌해요.

### API 키

기존 `anon` / `service_role` 키는 2027년 초 폐기 예정이라, **처음부터 새 키만 써요.**

| 키 | 형태 | 두는 곳 | 권한 |
|---|---|---|---|
| Publishable key | `sb_publishable_...` | 회원 앱, 관리자 웹 | RLS가 허용하는 범위만 |
| Secret key | `sb_secret_...` | Edge Functions 등 서버에만 | RLS를 무시하고 전체 접근 |

- 환경 변수 이름
  - 회원 앱: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - 관리자 웹: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- **Secret key는 앱·웹 코드와 Git에 절대 넣지 않아요.** 관리자 웹도 브라우저에서 돌아가므로 publishable key만 써요. 관리자 권한은 키가 아니라 로그인한 계정의 역할과 RLS로 구분해요.
- Edge Functions는 플랫폼의 자동 JWT 검사(`verify_jwt`)를 끄고 `@supabase/server` SDK로 호출자를 검증해요.
- pg_cron에서 Edge Function을 부를 때는 secret key를 `apikey` 헤더로 보내고, 키는 Vault에 저장해요.
- `eyJ`로 시작하는 긴 키를 쓰라는 자료는 옛 방식 기준이에요.

### 요금 단계

| 단계 | 환경 | 비용 |
|---|---|---|
| 개발 | 로컬 Supabase (Docker) | 무료 |
| 베타 테스트 | 클라우드 무료 플랜 | 무료 (7일 미사용 시 일시정지) |
| 출시 | 클라우드 Pro | 월 $25 |

---

## 7. 개발·빌드·배포 흐름

### 용어

| 이름 | 정체 |
|---|---|
| Expo | React Native를 쉽게 쓰게 해주는 프레임워크. 내 프로젝트 안에 들어가는 라이브러리 |
| Expo Go | Expo가 스토어에 올려둔 공용 테스트 앱. Expo가 정해둔 기능만 들어 있음 |
| Development Build | 내 프로젝트로 만든 전용 테스트 앱. 내가 고른 네이티브 라이브러리가 들어감 |
| EAS Build | 클라우드에서 안드로이드·iOS 설치 파일을 만들어 주는 서비스 |
| EAS Submit | 만든 파일을 구글 플레이·앱스토어에 올려 주는 서비스 |
| EAS Update | JS 코드만 고친 경우 심사 없이 업데이트를 내보내는 서비스 |

### 빌드 종류

같은 코드에서 용도별로 세 가지를 만들어요. 안드로이드·iOS 모두 같아요.

| 빌드 | 쓰는 사람 | 용도 |
|---|---|---|
| Development Build | 개발자 | 개발 중 테스트. 코드를 저장하면 폰에 바로 반영 |
| Preview 빌드 | 테스터 | 스토어 없이 설치해서 써보기 (안드로이드 APK, iOS Ad Hoc) |
| Production 빌드 | 회원 | 스토어에 올리는 실제 앱 |

### 진행 순서

1. **화면 익히기**: Expo Go로 화면과 화면 이동을 만들어요. 계정도 비용도 필요 없어요.
2. **푸시를 붙이기 전**: 안드로이드 Development Build로 전환해요.
   - 안드로이드 푸시는 Expo Go에서 동작하지 않아요.
   - 인증번호 가입과 비밀번호 로그인은 Expo Go에서도 동작해요. 나중에 소셜 로그인을 붙일 때는 Development Build가 필요해요.
3. **아이폰 테스트**: 애플 개발자 계정을 만들고 iOS Development Build를 추가해요.
4. **베타 테스트**: Preview 빌드를 테스터에게 배포해요.
5. **출시**: Production 빌드를 EAS Submit으로 스토어에 올려요.

Development Build를 다시 만들어야 하는 경우는 **네이티브 라이브러리를 추가했을 때**와 **Expo SDK를 올렸을 때**뿐이에요. JS 코드 수정은 빌드 없이 반영돼요.

### 필요한 계정과 비용

| 계정 | 비용 | 필요한 시점 |
|---|---|---|
| expo.dev | 무료 플랜 | Development Build를 만들 때 |
| Supabase | 무료 → 출시 시 Pro 월 $25 | 클라우드 프로젝트를 만들 때 |
| 문자 발송 업체 | 건당 과금 (업체 미정) | 전화번호 인증을 실제 번호로 테스트할 때 |
| 이메일 발송 서비스 | 업체 미정 | 팀원이 아닌 사람에게 인증 메일을 보낼 때 |
| Apple Developer | 연 $99 | 아이폰에 Development Build를 설치할 때 |
| Google Play Console | $25 (1회) | 스토어 테스트 트랙을 쓸 때 |

EAS 무료 플랜은 **월 안드로이드 15회, iOS 15회 빌드**이고 대기열 우선순위가 낮아요. 한도를 넘으면 다음 달 1일까지 빌드할 수 없어요.

---

## 8. 스프링 이전을 대비한 규칙

DB는 표준 PostgreSQL이라 그대로 옮겨지지만, 앱이 서버를 부르는 코드는 저절로 옮겨지지 않아요. 처음부터 아래를 지켜요.

1. **핵심 동작은 DB 함수로 만들어요.** 예약·취소·차감은 앱이 테이블을 직접 고치지 않고 `book_class(...)` 같은 함수를 호출해요. 나중에 스프링의 `POST /api/v1/bookings`로 1:1 교체할 수 있어요.
2. **서버 호출 코드를 한 곳에 모아요.** 화면 코드에서 `supabase`를 직접 부르지 않고 `api/bookings.ts` 같은 파일을 거쳐요.
3. **강제 업데이트 장치를 첫 버전부터 넣어요.** 서버가 최소 지원 앱 버전을 알려주고, 그보다 낮으면 업데이트를 안내해요.
4. **로그인은 Supabase Auth를 유지해요.** 스프링은 Supabase가 발급한 로그인 토큰(JWT)을 검증만 해요.

스프링을 붙일 때의 참고 버전: Spring Boot 4.2.0 (2026-12 기준 최신), JDK 21.

---

## 9. 로그인 방식

첫 출시는 **전화번호 또는 이메일로 인증번호를 받아 가입하고, 이후에는 비밀번호로 로그인하는 방식**이에요. 인증번호는 가입할 때와 비밀번호를 재설정할 때만 써요. 소셜 로그인은 후순위예요.

| 동작 | 전화번호 가입자 | 이메일 가입자 |
|---|---|---|
| 가입 | `signUp({ phone, password })` → 문자 인증번호 → `verifyOtp({ phone, token, type: 'sms' })` | `signUp({ email, password })` → 메일 인증번호 → `verifyOtp({ email, token, type: 'email' })` |
| 로그인 | `signInWithPassword({ phone, password })` | `signInWithPassword({ email, password })` |
| 비밀번호 재설정 | `signInWithOtp({ phone })`로 인증번호 로그인 → `updateUser({ password })` | `resetPasswordForEmail(email)` → 메일 인증번호 확인 → `updateUser({ password })` |
| 비밀번호 변경 (로그인 상태) | `updateUser({ password, current_password })` | 같음 |

- 스프링에 비유하면 `signUp`은 "가입 요청 + 인증번호 발송", `verifyOtp`는 "인증번호 확인 후 계정 활성화"예요. 인증을 마치지 않은 계정은 로그인할 수 없어요.
- 인증번호는 6자리이고, 같은 번호·주소로는 60초에 한 번만 요청할 수 있어요(기본값).
- 비밀번호가 있는 계정도 인증번호로 로그인할 수 있어요. 비밀번호 재설정은 이 점을 이용해요.
- 비밀번호는 Supabase Auth가 bcrypt 해시로만 저장해요. 최소 길이와 필수 문자 종류는 Auth 설정에서 정해요. 유출된 비밀번호 차단 기능은 Pro 플랜부터 쓸 수 있어요.
- `current_password`는 supabase-js 2.102.0 이상에서 쓸 수 있어요.
- 이메일 비밀번호 재설정에서 인증번호를 확인하는 정확한 호출(`verifyOtp`의 `type`)은 구현할 때 확인해요. 공식 문서는 링크 방식만 예제로 보여줘요.

### 전화번호를 아이디로 쓸 때의 주의점

Supabase 공식 문서는 **전화번호 + 비밀번호 방식을 권장하지 않아요.** 통신사가 해지된 번호를 다른 사람에게 다시 주기 때문이에요. 번호를 새로 받은 사람이 문자 인증번호로 비밀번호를 재설정하면 이전 주인의 계정에 들어갈 수 있어요. 문서가 제시하는 대책은 2단계 인증(MFA)이에요.

- 이 위험은 인증번호만으로 로그인하는 방식에도 똑같이 있어요.
- 첫 출시에서는 2단계 인증을 넣지 않아요. 이 앱의 계정에 든 것은 예약과 수강권 내역이고 결제 수단은 없어요.
- 번호가 바뀐 회원이 프로필에서 전화번호를 바꿀 수 있게 하고(P1), 그 전에는 운영자가 처리해요.

### 전화번호 중복 막기

요구사항은 "전화번호 하나에 계정 하나"예요([02-requirements.md](02-requirements.md) 2.1).

- Supabase Auth가 막아주는 것: 같은 전화번호로 전화번호 가입을 두 번, 같은 이메일로 이메일 가입을 두 번.
- Supabase Auth가 막아주지 않는 것: 전화번호로 가입한 사람이 이메일로 또 가입하는 것. Auth에게는 서로 다른 계정이에요.
- 그래서 **프로필 테이블의 전화번호 컬럼에 유니크 제약**을 걸어요. 전화번호 가입자는 인증한 번호가, 이메일 가입자는 입력한 번호가 들어가요. 번호 형식은 하나로 통일해서 저장해요(예: `+821012345678`).
- 가입 요청 단계에서 미리 거절하는 데에는 **Before User Created Hook**을 쓸 수 있어요. 계정이 만들어지기 직전에 DB 함수가 실행되어 가입을 거절할 수 있는 기능이에요. 구체적인 방법은 DB 설계 문서에서 정해요.

### 전화번호 인증

- **문자 발송 업체가 필요해요.** Supabase가 기본 지원하는 업체는 Twilio, MessageBird, Vonage, TextLocal이에요.
- 국내 문자 업체를 쓰려면 **Send SMS Hook**을 써요. Supabase가 인증번호를 만들어 Edge Function에 넘기면, 그 함수가 국내 업체 API로 문자를 보내는 방식이에요.
- 문자는 건당 비용이 들어요. 가입할 때와 비밀번호를 재설정할 때만 나가요. 프로젝트 전체 발송 한도는 기본 시간당 30건이고 조정할 수 있어요.
- **테스트 전화번호**: 정해둔 번호에 고정 인증번호를 쓰는 기능이에요. 실제 문자가 나가지 않아요. 개발 중에 가입 흐름을 테스트할 때 써요. 클라우드 프로젝트에서는 유효 기한을 정해야 해요.
- **스토어 심사용 계정**은 미리 가입시켜 둔 계정의 아이디와 비밀번호를 전달해요. 로그인에 문자가 필요 없어요.

### 이메일 인증

- 이메일 템플릿에 `{{ .Token }}`을 넣으면 링크 대신 6자리 인증번호가 발송돼요. "Confirm sign up"(가입)과 "Reset password"(비밀번호 재설정) 템플릿을 바꿔요.
- 클라우드 프로젝트는 이메일 확인(Confirm Email)이 기본으로 켜져 있고, 로컬은 기본으로 꺼져 있어요. 로컬 설정 파일에서 켜서 맞춰요.
- **Supabase 기본 메일 발송은 테스트 전용이에요.** 프로젝트 팀원 주소로만 보낼 수 있고 시간당 2통으로 제한돼요.
- 팀원이 아닌 사람이 가입하려면 **커스텀 SMTP**(Resend, AWS SES, Postmark 등)를 연결해야 해요. 베타 테스트 전에 필요해요. 무료 플랜에서도 설정할 수 있어요.

### 개발 중 테스트

| 수단 | 로컬 Supabase | 클라우드 |
|---|---|---|
| 이메일 | 모든 메일이 Mailpit(`http://127.0.0.1:54324`)에 쌓임. 발송 한도 없음 | 커스텀 SMTP 연결 전에는 팀원 주소만, 시간당 2통 |
| 전화번호 | 설정 파일에 테스트 번호와 고정 인증번호 등록. 만료 없음 | 대시보드에서 테스트 번호 등록 (유효 기한 필수) |

### 소셜 로그인을 붙일 때 (후순위)

방식은 나중에 정해요. 조사해 둔 내용만 남겨요.

- 소셜 로그인을 하나라도 넣으면 iOS 앱에는 애플 로그인도 있어야 심사를 통과해요. 소셜 로그인이 없는 지금은 애플 로그인이 필요 없어요.
- 카카오는 Supabase가 지원해요. 웹 OAuth 방식(`signInWithOAuth` + 앱 안 브라우저)은 공식 문서가 있고, 카카오톡 앱으로 넘어가는 네이티브 SDK 방식은 React Native용 공식 가이드가 없어요.
- 애플은 iOS에서 `expo-apple-authentication` + `signInWithIdToken`으로 붙이는 방법이 공식 문서에 있어요. 사용자 이름은 첫 로그인 때만 줘요.
- 네이버는 Supabase 기본 제공 목록에 있는지 확인하지 않았어요.
- 소셜 로그인은 Development Build와 클라우드 프로젝트에서 테스트해야 해요.

---

## 10. 아직 정하지 않았거나 확인하지 못한 것

| 항목 | 상태 |
|---|---|
| Supabase 클라우드의 PostgreSQL 메이저 버전 | 미확인. 프로젝트를 만들 때 확인하고 로컬 설정을 맞춤 |
| `supabase init`이 만드는 설정 파일 형식 (`config.toml` / `config.jsonc`) | 실행 시 확인 |
| SDK 58용 Expo Go의 스토어 출시 여부 | 미확인. 없으면 1단계부터 Development Build로 시작 |
| 문자 발송 업체 | 미정. 해외 업체(Twilio 등)를 쓸지, 국내 업체를 Send SMS Hook으로 붙일지 결정 필요. 국내 수신 시 표시 방식, 발신번호 등록 절차, 건당 요금은 미조사 |
| 이메일 발송 서비스 (커스텀 SMTP) | 미정 |
| 이메일 비밀번호 재설정의 인증번호 확인 호출 | 구현할 때 확인 (9장) |
| 전화번호 중복을 가입 단계에서 막는 방법 | DB 설계 문서에서 결정 (9장) |
| 소셜 로그인 방식 | 후순위. 붙일 때 결정 |
| 알림톡 발송 대행사 (솔라피 등) | 미정 |
| 결제 PG사 (토스페이먼츠, 포트원 등) | 미정 |
| 테스트 도구, 린트 설정 | 미정 |
| 관리자 웹 배포 위치 | 미정 |

---

## 참고 자료

- [Expo SDK 58 버전 문서](https://docs.expo.dev/versions/v58.0.0/)
- [Expo SDK 58 changelog](https://expo.dev/changelog/sdk-58)
- [Expo 요금제](https://docs.expo.dev/billing/plans/)
- [Supabase CLI 시작하기](https://supabase.com/docs/guides/local-development/cli/getting-started)
- [Supabase CLI v3 마이그레이션 가이드](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3)
- [Supabase API 키](https://supabase.com/docs/guides/api/api-keys)
- [Supabase 새 API 키로 이전하기](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)
- [Supabase 비밀번호 로그인 (이메일·전화번호)](https://supabase.com/docs/guides/auth/passwords)
- [Supabase 비밀번호 보안 설정](https://supabase.com/docs/guides/auth/password-security)
- [Supabase 이메일 템플릿](https://supabase.com/docs/guides/auth/auth-email-templates)
- [Supabase Before User Created Hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook)
- [Supabase 전화번호 로그인](https://supabase.com/docs/guides/auth/phone-login)
- [Supabase 이메일 인증번호 로그인](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [Supabase 커스텀 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase Send SMS Hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook)
- [Supabase 인증 흐름 테스트](https://supabase.com/docs/guides/auth/testing-auth-flows)
- [Supabase 인증 발송 한도](https://supabase.com/docs/guides/auth/rate-limits)
- [Supabase 카카오 로그인](https://supabase.com/docs/guides/auth/social-sign-in/auth-kakao)
- [Supabase 애플 로그인](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple)
- [Supabase 네이티브 앱 딥링크](https://supabase.com/docs/guides/auth/native-mobile-deep-linking)
- [Supabase Expo 소셜 로그인 예제](https://supabase.com/docs/guides/auth/quickstarts/with-expo-react-native-social-auth)
