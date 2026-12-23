import { expect, test, vi } from 'vitest'
import { disconnected, failure, HEAD, lostReply, PASSWORD, unavailable } from './fake-server'
import { openSignedInTab, openTab, setupFakeServer, type Tab } from './test-tab'

const LOGIN = 'POST /auth/login'
const VERIFY = 'POST /auth/otp/verify'
const REFRESH = 'POST /auth/refresh'
const server = setupFakeServer()

const login = (tab: Tab) =>
  tab.sendWithCookieLock(({ signal }) =>
    tab.sdk.adminLogin({ signal, headers: tab.ADMIN_REQUEST, body: { loginId: HEAD.loginId, password: PASSWORD } }),
  )
const verify = (tab: Tab) =>
  tab.sendWithCookieLock(({ signal }) =>
    tab.sdk.adminOtpVerify({ signal, headers: tab.ADMIN_REQUEST, body: { challengeId: 'fake', code: '012345' } }),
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
