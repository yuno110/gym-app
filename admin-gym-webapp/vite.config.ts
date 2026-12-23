import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const src = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${src}/` },
      // shadcn CLI가 넣는 부품은 cn을 "cn"에서 바로 가져온다. 토큰 이름을 아는 우리 cn으로 잇는다.
      { find: /^cn$/, replacement: `${src}/lib/utils.ts` },
    ],
  },
  // 화면 시험 서버가 켜 둔 개발 서버의 캐시를 건드리지 않게 나눈다.
  cacheDir: mode === 'e2e' ? 'node_modules/.vite-e2e' : 'node_modules/.vite',
  server: {
    // 서버가 받는 로컬 출처가 정확히 http://localhost:5173 하나라서 포트가 밀리면 안 된다.
    port: 5173,
    strictPort: true,
    fs: { allow: ['.', '../contracts/generated'] },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // 로직 시험은 작업 1-2부터 생긴다. 첫 시험을 넣을 때 이 줄을 지운다.
    passWithNoTests: true,
  },
}))
