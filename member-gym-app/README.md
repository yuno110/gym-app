# 회원 앱 (member-gym-app)

체육관 예약 서비스의 회원용 앱이에요. Expo SDK 58, React Native, TypeScript로 만들고 안드로이드와 아이폰에서 돌아가요. 지금은 앱이 열리는지 확인하는 첫 화면 하나만 있어요.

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
| `app.json` | 앱 이름, 화면 방향, 대상 OS 같은 앱 설정 |
| `package.json`, `package-lock.json` | 의존성과 고정 버전. 저장소 루트의 것과 별개예요 |

`.expo/`와 `node_modules/`는 자동으로 만들어지고 커밋하지 않아요.

## 설치

Node.js 22.13 이상(22.x), 24.3 이상(24.x), 26 이상 중 하나가 필요해요. 이 폴더에서 실행해요.

```bash
npm ci
```

패키지를 추가할 때는 `npm install` 대신 `npx expo install <패키지>`를 써요. Expo SDK에 맞는 버전을 골라 줘요.

## 휴대폰에서 열기

1. 휴대폰에 스토어의 **Expo Go**를 설치해요. Expo Go는 SDK 버전이 맞아야 하므로 SDK 58을 지원하는 버전인지 확인해요.
2. 휴대폰과 PC를 같은 와이파이에 연결해요.
3. 아이폰이라면 아래 표의 로그인을 먼저 해요.
4. 이 폴더에서 `npm start`를 실행하면 터미널에 QR 코드가 나와요.
5. 휴대폰으로 QR 코드를 찍어요. "gym-app"과 "앱이 열렸어요."가 보이면 성공이에요.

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
npm run typecheck            # 타입 검사
npx expo-doctor              # 설정과 의존성 점검
npx expo install --check     # Expo SDK에 맞는 버전인지 점검
```
