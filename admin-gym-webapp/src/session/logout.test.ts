import { expect, test } from 'vitest'
import { disconnected, failure, HEAD, lostReply, OTHER, unavailable } from './fake-server'
import { openSignedInTab, setupFakeServer } from './test-tab'

const LOGOUT = 'POST /auth/logout'
const READ = 'GET /platform/centers'
const REFRESH = 'POST /auth/refresh'
const SIGNED_OUT = { phase: 'signed-out', reason: 'none' }
const server = setupFakeServer()

test('로그아웃하면 토큰과 화면 자료를 지우고, 연타해도 한 번만 보낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  tab.queryClient.setQueryData(tab.queryKeys.platform(tab.sessionNo(), 'staffCenters'), ['화면 자료'])

  expect(await Promise.all([tab.logout(), tab.logout()])).toEqual(['signed-out', 'signed-out'])

  expect(tab.view()).toEqual(SIGNED_OUT)
  expect(tab.currentCredential()).toBeNull()
  expect(tab.queryClient.getQueryCache().getAll()).toEqual([])
  expect(server.current.calls).toMatchObject([{ route: LOGOUT, admin: '1', search: '', body: '' }])
})

test('접근 토큰이 만료된 로그아웃은 로그아웃, 갱신, 로그아웃을 한 번씩 보내고 끝난다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()

  expect(await tab.logout()).toBe('signed-out')

  expect(tab.view()).toEqual(SIGNED_OUT)
  expect(server.current.routes()).toEqual([LOGOUT, REFRESH, LOGOUT])
})

test('만료된 로그아웃 중에 다른 탭의 갱신이 잠금을 기다려도 둘 다 끝난다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const other = await openSignedInTab(server.current, HEAD)
  await tab.refreshAccess() // 두 탭이 같은 로그인을 쓴다.
  server.current.calls.length = 0
  server.current.expireTokens()
  const held = server.current.hold(LOGOUT)

  const loggingOut = tab.logout()
  await held.arrived
  const refreshing = other.refreshAccess()
  expect((await navigator.locks.query()).pending).toHaveLength(1)
  held.release()

  expect(await refreshing).toEqual({ kind: 'refreshed' })
  expect(await loggingOut).toBe('signed-out')
  expect(server.current.routes()).toEqual([LOGOUT, REFRESH, REFRESH, LOGOUT])
  expect(await other.read()).toEqual({ kind: 'stale' })
  expect(other.view()).toEqual({ phase: 'signed-out', reason: 'expired' })
})

test('만료된 로그아웃에서 갱신이 401이면 로그아웃을 다시 보내지 않고 끝난다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.endSessions()
  expect(await tab.logout()).toBe('signed-out')
  expect(tab.view()).toEqual(SIGNED_OUT)
  expect(server.current.routes()).toEqual([LOGOUT, REFRESH])
})

test.each([
  ['503', unavailable],
  ['응답 없음', disconnected],
])('만료된 로그아웃에서 갱신이 %s이면 logout-error이고 다시 시도는 처음부터 한다', async (_, responder) => {
  const tab = await openSignedInTab(server.current, HEAD)
  tab.queryClient.setQueryData(tab.queryKeys.platform(tab.sessionNo(), 'staffCenters'), ['화면 자료'])
  server.current.expireTokens()
  server.current.next(REFRESH, responder)

  expect(await tab.logout()).toBe('failed')
  expect(tab.view()).toEqual({ phase: 'logout-failed' })
  expect(tab.currentCredential()).not.toBeNull()
  expect(tab.queryClient.getQueryCache().getAll()).toEqual([])

  server.current.calls.length = 0
  expect(await tab.logout()).toBe('signed-out')
  expect(server.current.routes()).toEqual([LOGOUT, REFRESH, LOGOUT])
})

test('로그아웃의 응답을 잃은 뒤 다시 시도하면 401과 갱신 401을 거쳐 끝난다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(LOGOUT, lostReply)
  expect(await tab.logout()).toBe('failed')
  expect(server.current.routes()).toEqual([LOGOUT])

  expect(await tab.logout()).toBe('signed-out')
  expect(tab.view()).toEqual(SIGNED_OUT)
  expect(server.current.routes()).toEqual([LOGOUT, LOGOUT, REFRESH])
})

test('임시 비밀번호 세션의 로그아웃이 401이면 갱신 없이 끝난다', async () => {
  const tab = await openSignedInTab(server.current, { ...HEAD, restricted: true })
  server.current.expireTokens()
  expect(await tab.logout()).toBe('signed-out')
  expect(tab.view()).toEqual(SIGNED_OUT)
  expect(server.current.routes()).toEqual([LOGOUT])
})

test('갱신이 다른 계정을 가져오면 그 계정을 로그아웃하지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()
  server.current.signIn(OTHER)
  expect(await tab.logout()).toBe('account-changed')
  expect(server.current.routes().filter((route) => route === LOGOUT)).toHaveLength(1)
  await tab.checkEntry()
  expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId })
})

test('진행 중인 갱신이 다른 계정을 가져오면 로그아웃을 보내지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.signIn(OTHER)
  const held = server.current.hold(REFRESH)
  const refreshing = tab.refreshAccess()
  await held.arrived
  const loggingOut = tab.logout()
  held.release()
  expect(await refreshing).toEqual({ kind: 'account-changed' })
  expect(await loggingOut).toBe('account-changed')
  expect(server.current.routes()).not.toContain(LOGOUT)
  await tab.checkEntry()
})

test('로그아웃이 부른 갱신 중에 새 세션이 시작되면 그 세션을 건드리지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()
  const held = server.current.hold(REFRESH)
  const loggingOut = tab.logout()
  await held.arrived
  tab.beginSession(server.current.signIn(OTHER), 'login')

  held.release()

  expect(await loggingOut).toBe('account-changed')
  expect(tab.currentCredential()).toMatchObject({ accountId: OTHER.accountId })
  expect(server.current.routes()).toEqual([LOGOUT, REFRESH])
})

test('진행 중인 갱신이 401이면 로그아웃을 보내지 않아 그사이 로그인한 다른 계정이 남는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.endSessions()
  const held = server.current.hold(REFRESH)
  const reading = tab.read()
  await held.arrived
  const loggingOut = tab.logout()
  // 로그아웃이 나가면 그 응답 전에 다른 탭에서 다른 계정이 로그인한다.
  server.current.next(LOGOUT, (process) => {
    server.current.signIn(OTHER)
    return process().response
  })

  held.release()

  expect(await loggingOut).toBe('signed-out')
  expect(await reading).toEqual({ kind: 'stale' })
  expect(tab.view()).toEqual(SIGNED_OUT)
  expect(server.current.routes()).toEqual(['GET /platform/centers', REFRESH])
})

/** 갱신한 뒤 다시 보낸 조회가 가는 중에, 다른 탭에서 이 로그인이 끝나고 다른 계정이 로그인한다. */
async function openTabWithResentRead() {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(READ, () => failure(401, 'SESSION_INVALID'))
  const resent = server.current.hold(READ)
  const reading = tab.read()
  await resent.arrived
  server.current.endSessions()
  const { accessToken } = server.current.signIn(OTHER)
  return {
    tab,
    /** 다시 보낸 조회가 두 번째 401을 받아 이 탭의 세션을 끝낸다. */
    async endSessionByRead() {
      resent.release()
      expect(await reading).toEqual({ kind: 'stale' })
      expect(tab.currentCredential()).toBeNull()
    },
    async expectOtherSignedIn() {
      const headers = { Authorization: `Bearer ${accessToken}` }
      const me = await server.current.fetch(new Request('http://api.test/api/v1/admin/auth/me', { headers }))
      expect(me.status).toBe(200)
    },
  }
}

test('로그아웃이 갱신을 기다리는 사이 다른 호출이 세션을 끝내면 새로 로그인한 다른 계정이 남는다', async () => {
  const { tab, endSessionByRead, expectOtherSignedIn } = await openTabWithResentRead()
  const refresh = server.current.hold(REFRESH)
  const anotherRead = tab.read()
  await refresh.arrived
  const loggingOut = tab.logout()

  await endSessionByRead()
  refresh.release()

  expect(await loggingOut).toBe('signed-out')
  expect(await anotherRead).toEqual({ kind: 'stale' })
  expect(server.current.routes()).not.toContain(LOGOUT)
  await expectOtherSignedIn()
})

test('로그아웃이 가는 사이 다른 호출이 세션을 끝내면 새로 로그인한 다른 계정이 남는다', async () => {
  const { tab, endSessionByRead, expectOtherSignedIn } = await openTabWithResentRead()
  const held = server.current.hold(LOGOUT)
  const loggingOut = tab.logout()
  await held.arrived

  await endSessionByRead()
  held.release()

  expect(await loggingOut).toBe('signed-out')
  expect(server.current.routes().filter((route) => route === LOGOUT)).toHaveLength(1)
  await expectOtherSignedIn()
})

test('실패한 로그아웃을 다시 시도하면 앞서 시작된 갱신을 기다린 뒤 로그아웃을 보낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(READ, () => failure(401, 'SESSION_INVALID'))
  let failLogout = () => {}
  const failing = new Promise<void>((resolve) => (failLogout = resolve))
  server.current.next(LOGOUT, () => failing.then(unavailable))
  const first = tab.logout()
  const reading = tab.read()
  await expect.poll(async () => (await navigator.locks.query()).pending?.length).toBe(1)
  const refresh = server.current.hold(REFRESH)
  failLogout()
  expect(await first).toBe('failed')
  await refresh.arrived

  const again = tab.logout()
  refresh.release()

  expect(await again).toBe('signed-out')
  expect(await reading).toEqual({ kind: 'stale' })
  expect(server.current.routes().filter((route) => route === LOGOUT)).toHaveLength(2)
})
