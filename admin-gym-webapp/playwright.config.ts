import { defineConfig } from '@playwright/test'

const FAKE_URL = 'http://localhost:5174'
const LIVE_URL = 'http://localhost:5173'

export default defineConfig({
  forbidOnly: !!process.env.CI,
  // 응답은 가짜이거나 이 PC의 서버가 준다. 멈춘 시험이 전체를 붙잡지 않게 짧게 끊는다.
  timeout: 20_000,
  workers: '75%',
  reporter: 'list',
  use: {
    // 브라우저를 따로 받지 않고 PC에 설치된 Chrome을 쓴다.
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    locale: 'ko-KR',
    actionTimeout: 5_000,
  },
  projects: [
    {
      // 가짜 응답 화면 시험. API 주소도 같은 출처로 두어 실제 서버로 나가지 않는다.
      name: 'fake',
      testDir: './e2e',
      testIgnore: 'live/**',
      fullyParallel: true,
      use: { baseURL: FAKE_URL },
      webServer: {
        command: 'npx vite --mode e2e --port 5174',
        url: FAKE_URL,
        env: { VITE_API_BASE_URL: FAKE_URL },
        reuseExistingServer: false,
      },
    },
    {
      // 실제 로컬 서버에 붙는 시험. 같은 DB와 로그인을 쓰므로 하나씩 돌린다.
      name: 'live',
      testDir: './e2e/live',
      workers: 1,
      use: { baseURL: LIVE_URL },
      webServer: {
        command: 'npm run dev',
        url: LIVE_URL,
        reuseExistingServer: true,
      },
    },
  ],
})
