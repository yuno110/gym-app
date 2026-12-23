import { expect, test, vi } from 'vitest'
import { blockStorage, fillStorage } from '@/test-storage'
import { disconnected, failure, HEAD, lostReply, PASSWORD, unavailable } from './fake-server'
import { openSignedInTab, openTab, setupFakeServer, type Tab } from './test-tab'

const LOGIN = 'POST /auth/login'
const VERIFY = 'POST /auth/otp/verify'
const REFRESH = 'POST /auth/refresh'
const server = setupFakeServer()

const login = (tab: Tab) =>
  tab.sendWithCookieLock(({ signal, keepalive }) =>
    tab.sdk.adminLogin({ signal, keepalive, headers: tab.ADMIN_REQUEST, body: { loginId: HEAD.loginId, password: PASSWORD } }),
  )
const verify = (tab: Tab) =>
  tab.sendWithCookieLock(({ signal, keepalive }) =>
    tab.sdk.adminOtpVerify({ signal, keepalive, headers: tab.ADMIN_REQUEST, body: { challengeId: 'fake', code: '012345' } }),
  )

test.each([
  ['400', () => failure(400, 'INVALID_INPUT')],
  ['401', () => failure(401, 'SESSION_INVALID')],
  ['403', () => failure(403, 'ACCESS_DENIED')],
  ['409', () => failure(409, 'STATE_CHANGED')],
  ['429', () => failure(429, 'LOGIN_LOCKED', { 'Retry-After': '900' })],
  ['500', () => failure(500, 'INTERNAL_ERROR')],
  ['503', unavailable],
  ['응답 없음', disconnected],
])('로그인과 번호 확인은 %s에도 갱신을 부르지 않고 다시 보내지 않는다', async (_, responder) => {
  const tab = await openTab()
  server.current.next(LOGIN, responder)
  server.current.next(VERIFY, responder)
  expect((await login(tab)).kind).not.toBe('success')
  expect((await verify(tab)).kind).not.toBe('success')
  expect(server.current.calls).toMatchObject([
    { route: LOGIN, auth: null, admin: '1' },
    { route: VERIFY, auth: null, admin: '1' },
  ])
})

test('다른 출처인 서버에 쿠키가 오가도록 모든 호출에 credentials를 붙인다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  await login(tab)
  await tab.refreshAccess()
  await tab.read()
  await tab.logout()
  expect(server.current.calls.map(({ route, credentials }) => [route, credentials])).toEqual([
    [LOGIN, 'include'],
    [REFRESH, 'include'],
    ['GET /platform/centers', 'include'],
    ['POST /auth/logout', 'include'],
  ])
})

// 앱의 로그인과 번호 확인이 싣는지는 화면 시험이 본다.
test('화면이 닫혀도 끝까지 가도록 갱신과 로그아웃에 keepalive를 붙이고, 조회에는 붙이지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  await tab.refreshAccess()
  await tab.read()
  await tab.logout()
  expect(server.current.calls.map(({ route, keepalive }) => [route, keepalive])).toEqual([
    [REFRESH, true],
    ['GET /platform/centers', false],
    ['POST /auth/logout', true],
  ])
})

const STARTED = 'gym-admin-cookie-started'

/** 갱신의 응답을 받기 전에 화면을 닫는다. 응답과 새 쿠키는 돌려주는 함수를 부를 때 온다. */
async function closeWhileRefreshing(): Promise<() => Promise<unknown>> {
  const tab = await openTab()
  const held = server.current.hold(REFRESH)
  const refreshing = tab.refreshAccess()
  await held.arrived
  dispatchEvent(new Event('pagehide'))
  return () => {
    held.release()
    return refreshing
  }
}

test('갱신하는 사이 닫힌 화면이 있으면 보낸 때부터 3초를 기다려 새 쿠키로 갱신한다', async () => {
  server.current.signIn(HEAD)
  const arrive = await closeWhileRefreshing()
  await arrive()
  expect(localStorage.getItem(STARTED)).toMatch(/^\d+$/)

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(Number(localStorage.getItem(STARTED)) + 1_000)
  const next = await openTab()
  const refreshing = next.refreshAccess()
  await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1))
  vi.advanceTimersByTime(1_999)
  await Promise.resolve()
  expect(server.current.routes()).toEqual([REFRESH])
  vi.advanceTimersByTime(1)
  expect(await refreshing).toEqual({ kind: 'refreshed' })
  expect(localStorage.getItem(STARTED)).toBeNull()
})

test.each([
  ['3초가 지났으면 바로', -3_000, 0],
  ['시계가 뒤로 갔어도 3초만 기다려', 60_000, 3_000],
  ['알 수 없는 값이면 바로', Number.NaN, 0],
])('닫힌 화면의 시각이 남아 있어도 %s 보낸다', async (_, offset, wait) => {
  server.current.signIn(HEAD)
  const tab = await openTab()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  localStorage.setItem(STARTED, String(Date.now() + offset))
  const refreshing = tab.refreshAccess()
  if (wait) {
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1))
    expect(server.current.routes()).toEqual([])
    vi.advanceTimersByTime(wait)
  }
  expect(await refreshing).toEqual({ kind: 'refreshed' })
  expect(localStorage.getItem(STARTED)).toBeNull()
})

test('화면이 열려 있으면 거절되거나 끊겨도 시각을 남기지 않는다', async () => {
  const tab = await openTab()
  for (const responder of [unavailable, disconnected, lostReply]) {
    server.current.next(REFRESH, responder)
    await tab.refreshAccess()
    expect(localStorage.getItem(STARTED)).toBeNull()
  }
})

test.each([
  ['가득 차도', fillStorage],
  ['막혀 있어도', blockStorage],
])('저장소가 %s 시작, 로그인, 갱신, 로그아웃을 한 번씩 보낸다', async (_, breakStorage) => {
  breakStorage()
  const tab = await openTab()
  await tab.startSession()
  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'none' })
  const reply = await login(tab)
  if (reply.kind !== 'success' || 'step' in reply.data) throw new Error('로그인하지 못했다')
  await tab.enterSession(reply.data)
  expect(tab.view().phase).toBe('ready')
  expect(await tab.refreshAccess()).toEqual({ kind: 'refreshed' })
  expect(await tab.logout()).toBe('signed-out')
  const sent = server.current.routes().filter((route) => route.startsWith('POST'))
  expect(sent).toEqual([REFRESH, LOGIN, REFRESH, 'POST /auth/logout'])
})

test('닫힌 화면의 시각이 남은 저장소가 가득 차도 다음 호출이 그 시각을 기다리지 않게 지운다', async () => {
  server.current.signIn(HEAD)
  const tab = await openTab()
  localStorage.setItem(STARTED, String(Date.now() - 3_000))
  fillStorage()
  expect(await tab.refreshAccess()).toEqual({ kind: 'refreshed' })
  expect(localStorage.getItem(STARTED)).toBeNull()
})

test('두 탭이 함께 갱신해도 하나씩 가고 세션이 끊기지 않는다', async () => {
  const access = server.current.signIn(HEAD)
  const [one, two] = [await openTab(), await openTab()]
  await Promise.all([one.enterSession(access), two.enterSession(access)])
  server.current.expireTokens()
  const held = server.current.hold(REFRESH)
  const first = one.read()
  const second = two.read()
  await held.arrived
  await vi.waitFor(async () => expect((await navigator.locks.query()).pending).toHaveLength(1))
  expect(server.current.routes().filter((route) => route === REFRESH)).toHaveLength(1)
  held.release()
  expect(await Promise.all([first, second])).toEqual(Array(2).fill({ kind: 'success', data: [] }))
})

test('잠금 안의 요청이 시간 제한으로 끝나면 잠금이 풀리고 기다리던 갱신이 이어진다', async () => {
  const tab = await openTab()
  const other = await openSignedInTab(server.current, HEAD)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const held = server.current.hold(LOGIN)
  const loggingIn = login(tab)
  await held.arrived
  const refreshing = other.refreshAccess()
  expect((await navigator.locks.query()).pending).toHaveLength(1)
  expect(server.current.routes()).toEqual([LOGIN])

  vi.advanceTimersByTime(15_000)

  expect(await loggingIn).toEqual({ kind: 'no-response', reason: 'timeout' })
  expect(await refreshing).toEqual({ kind: 'refreshed' })
  expect(server.current.routes()).toEqual([LOGIN, REFRESH])
})

test('토큰, 비밀번호, 응답 원문이 콘솔에 찍히지 않는다', async () => {
  // 감시는 setupFakeServer가 모든 시험에서 한다. 여기서는 비밀값이 지나는 길을 한 번에 지난다.
  const tab = await openTab()
  const reply = await login(tab)
  if (reply.kind !== 'success' || 'step' in reply.data) throw new Error('로그인하지 못했다')
  await tab.enterSession(reply.data)
  server.current.next('GET /platform/centers', () => new Response('<html>secret</html>'))
  expect(await tab.read()).toEqual({ kind: 'unexpected', status: 200 })
  server.current.expireTokens()
  await tab.read()
  server.current.next('POST /auth/logout', lostReply)
  await tab.logout()
  await tab.logout()
  expect(server.current.calls.some((call) => call.body.includes(PASSWORD))).toBe(true)
  expect(JSON.stringify(tab.useSession.getState())).not.toContain('secret')
})
