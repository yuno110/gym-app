import { expect, test, type BrowserContext } from '@playwright/test'
import { fakeAuth } from './fake/auth'
import { expectNothingStored, hideWorkScreens, watchConsole } from './fake/test'

// 화면의 버튼으로는 갱신을 따로 부를 수 없어 개발 서버가 내주는 앱 모듈을 직접 부른다.
type Entry = typeof import('../src/session/entry')
type Refresh = typeof import('../src/session/refresh')
type Logout = typeof import('../src/session/logout')
type Session = typeof import('../src/session/session')

async function openTab(context: BrowserContext) {
  const page = await context.newPage()
  const problems = watchConsole(page)
  await page.goto('/')

  return {
    page,
    problems,
    start: () =>
      page.evaluate(async (path) => ((await import(path)) as Entry).startSession(), '/src/session/entry.ts'),
    refresh: () =>
      page.evaluate(async (path) => ((await import(path)) as Refresh).refreshAccess(), '/src/session/refresh.ts'),
    logout: () =>
      page.evaluate(async (path) => ((await import(path)) as Logout).logout(), '/src/session/logout.ts'),
    phase: () =>
      page.evaluate(
        async (path) => ((await import(path)) as Session).useSession.getState().view.phase,
        '/src/session/session.ts',
      ),
    waitingLocks: () => page.evaluate(async () => (await navigator.locks.query()).pending?.length),
  }
}

test('두 탭에서 만료된 로그아웃과 갱신이 겹쳐도 멈추지 않는다', async ({ context }) => {
  const server = await fakeAuth(context)
  await hideWorkScreens(context)
  server.signIn()
  const [one, two] = [await openTab(context), await openTab(context)]
  await Promise.all([one.start(), two.start()])
  expect([await one.phase(), await two.phase()]).toEqual(['ready', 'ready'])

  server.expireTokens()
  server.forget()
  const held = server.hold('logout')
  const loggingOut = one.logout()
  await held.arrived
  const refreshing = two.refresh()
  await expect.poll(two.waitingLocks).toBe(1)
  expect(server.calls()).toEqual(['logout'])
  held.release()

  expect(await refreshing).toEqual({ kind: 'refreshed' })
  expect(await loggingOut).toBe('signed-out')
  expect(server.calls()).toEqual(['logout', 'refresh', 'refresh', 'logout'])
  expect(await one.phase()).toBe('signed-out')

  for (const { page, problems } of [one, two]) {
    await expectNothingStored(page)
    expect(problems).toEqual([])
  }
})
