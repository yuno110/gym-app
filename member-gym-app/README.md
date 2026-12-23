# 회원 앱 (member-gym-app)

체육관 예약 서비스의 회원용 앱이에요. Expo SDK 58, React Native, TypeScript로 만들고 안드로이드와 아이폰에서 돌아가요. 지금은 켤 때 서버에서 앱 버전을 확인하고, 통과하면 첫 화면 하나를 보여 줘요.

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
| `src/app/index.tsx` | 첫 화면 |
| `src/api/` | 서버 호출. 화면은 SDK를 직접 부르지 않고 여기 함수를 불러요. 스프링으로 치면 외부 API를 감싼 `@Service`예요 |
| `src/startup/` | 앱을 켤 때 하는 버전 확인. 통과해야 화면으로 보내는 점에서 스프링의 `Filter`와 비슷해요 |
| `app.json` | 앱 이름, 화면 방향, 빌드 번호 같은 앱 설정 |
| `metro.config.js` | 앱 폴더 밖의 [회원 SDK](../contracts/generated/member/)를 Metro가 읽게 하는 설정 |
| `.env.example` | 서버 주소 설정의 예시 |
| `package.json`, `package-lock.json` | 의존성과 고정 버전. 저장소 루트의 것과 별개예요 |

`.expo/`와 `node_modules/`는 자동으로 만들어지고 커밋하지 않아요.

## 설치

Node.js 22.13 이상(22.x), 24.3 이상(24.x), 26 이상 중 하나가 필요해요. 이 폴더에서 실행해요.

```bash
npm ci
```

패키지를 추가할 때는 `npm install` 대신 `npx expo install <패키지>`를 써요. Expo SDK에 맞는 버전을 골라 줘요.

## 서버 연결

서버 주소는 `application-local.yml`처럼 PC마다 다른 값이라 Git에 올리지 않는 파일에 둬요.

1. `.env.example`을 `.env.local`로 복사하고 `EXPO_PUBLIC_API_BASE_URL`에 PC의 와이파이 IP를 적어요. IP는 PC에서 `ipconfig`의 IPv4 주소로 확인해요.
2. [백엔드 README](../backend/README.md)대로 DB와 Spring 서버를 켜요.
3. 앱 버전 행을 넣어요. 방법은 [로컬 준비 문서의 "로컬 앱 버전"](../docs/backend/local-setup.md#로컬-골격-실행)에 있어요. 처음에는 명령의 `10,12`를 `1,1`(최소 1, 최신 1)로 바꿔 넣어요. 최신 번호는 나중에 낮출 수 없어요.
4. Metro를 다시 켜요. 주소는 Metro가 켜질 때 읽어요.

앱의 빌드 번호는 `app.json`의 `android.versionCode`와 `ios.buildNumber`예요. 설치 파일로 만든 앱에서는 기기에 설치된 번호를 써요.

| 상황 | 보이는 화면 |
|---|---|
| 내 빌드가 최신 이상 | 첫 화면 |
| 최소 이상, 최신 미만 | "새 버전이 있어요". "나중에 하기"로 계속할 수 있어요 |
| 최소 미만 | "업데이트가 필요해요". 업데이트해야 들어갈 수 있어요 |
| 서버를 켜지 않았거나 버전 행이 없음 | "앱 버전을 확인하지 못했어요"와 "다시 시도" 버튼. 응답이 아예 없으면 10초 뒤에 보여요 |
| `EXPO_PUBLIC_API_BASE_URL`이 없거나 모양이 잘못됨 | 고칠 곳을 알려 주는 개발 오류 화면 |

## 휴대폰에서 열기

1. 휴대폰에 스토어의 **Expo Go**를 설치해요. Expo Go는 SDK 버전이 맞아야 하므로 SDK 58을 지원하는 버전인지 확인해요.
2. 휴대폰과 PC를 같은 와이파이에 연결해요.
3. 아이폰이라면 아래 표의 로그인을 먼저 해요.
4. 이 폴더에서 `npm start`를 실행하면 터미널에 QR 코드가 나와요.
5. 휴대폰으로 QR 코드를 찍어요. 서버까지 연결했다면 "앱이 열렸어요."가 보여요. 서버를 켜지 않았다면 "앱 버전을 확인하지 못했어요"가 보여요.

| | 안드로이드 | 아이폰 |
|---|---|---|
| QR 코드 찍기 | Expo Go 앱 안의 QR 스캔 | 기본 카메라 앱 |
| Expo 계정(무료) | 없어도 돼요 | 필요해요. PC에서 `npx expo login`을 하고, Expo Go 오른쪽 위 계정 아이콘에서도 **같은 계정**으로 로그인해요 |

코드를 저장하면 휴대폰 화면이 바로 바뀌어요. 끝낼 때는 터미널에서 `Ctrl+C`를 눌러요.

열리지 않으면 이렇게 해 봐요.

- Windows 방화벽이 Node.js 연결을 물으면 개인 네트워크를 허용해요.
- 그래도 안 되면 PC에서 `npx expo login`으로 Expo 계정에 먼저 로그인하고 `npx expo start --tunnel`로 켜요. 외부 서버를 거쳐 연결하는 방식이라 조금 느려요.

## 검사

```bash
npm run typecheck            # 타입 검사(시험 파일은 빼요)
npm test                     # 판정 함수 시험(Node 22.18 이상). 스프링의 단위 시험과 같아요
npx expo-doctor              # 설정과 의존성 점검
npx expo install --check     # Expo SDK에 맞는 버전인지 점검
```
