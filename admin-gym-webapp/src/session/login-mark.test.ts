import { expect, test, vi } from 'vitest'
import { blockStorage, fillStorage } from '@/test-storage'
import { failure, HEAD, lostReply, OTHER, success, unavailable, type Account } from './fake-server'
import { logIn, openSignedInTab, openTab, setupFakeServer } from './test-tab'

const LOGIN = 'POST /auth/login'
const REFRESH = 'POST /auth/refresh'
const READ = 'GET /platform/centers'
const FIRST_SCREEN = ['GET /auth/me', 'GET /me/centers']
const server = setupFakeServer()

/** 로그인된 탭을 두고, 로그아웃하지 않은 채 다른 탭에서 로그인한다. 그때까지의 호출 기록은 지운다. */
async function logInElsewhere(account: Account, before: Account = HEAD) {
  const tab = await openSignedInTab(server.current, before)
  const other = await openTab()
  server.current.loginAs(account)
  await logIn(other)
  server.current.calls.length = 0
  return { tab, other }
}

test('다른 탭에서 다른 계정으로 로그인했으면, 만료되지 않은 토큰으로도 보내지 않고 새 계정의 갈래부터 한다', async () => {
  const { tab, other } = await logInElsewhere(OTHER)
  const before = tab.sessionNo()
  tab.queryClient.setQueryData(tab.queryKeys.platform(before, 'staffCenters'), ['앞 계정의 자료'])
  // 저절로 묻지 않는다.
  expect(server.current.routes()).toEqual([])

  expect(await Promise.all([tab.read(), tab.read()])).toEqual([{ kind: 'stale' }, { kind: 'stale' }])

  await vi.waitFor(() =>
    expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId, home: '/centers/c2/classes' }),
  )
  expect(tab.sessionNo()).toBe(before + 1)
  expect(tab.queryClient.getQueryCache().getAll()).toEqual([])
  expect(server.current.routes()).toEqual([REFRESH, ...FIRST_SCREEN])
  // 로그인한 탭은 자기 표시를 안다. 두 탭이 번갈아 갱신해도 세션이 끊기지 않는다.
  server.current.calls.length = 0
  expect(await other.read()).toEqual({ kind: 'success', data: [] })
  expect(server.current.routes()).toEqual([READ])
  expect(await other.refreshAccess()).toEqual({ kind: 'refreshed' })
  expect(await tab.refreshAccess()).toEqual({ kind: 'refreshed' })
})

test('같은 계정으로 다시 로그인했으면 한 번 갱신하고 하던 일을 이어 간다', async () => {
  const { tab } = await logInElsewhere(HEAD)
  const [before, view] = [tab.sessionNo(), tab.view()]
  tab.queryClient.setQueryData(tab.queryKeys.platform(before, 'staffCenters'), ['화면 자료'])

  expect(await Promise.all([tab.read(), tab.read()])).toEqual(Array(2).fill({ kind: 'success', data: [] }))
  expect(await tab.read()).toEqual({ kind: 'success', data: [] })

  expect(server.current.routes()).toEqual([REFRESH, READ, READ, READ])
  expect([tab.sessionNo(), tab.view()]).toEqual([before, view])
  expect(tab.queryClient.getQueryCache().getAll()).toHaveLength(1)
})

test('표시에는 수 하나만 있고 로그인할 때마다 다르다', async () => {
  const { other } = await logInElsewhere(OTHER)
  const first = other.readLoginMark()
  // 0과 1 사이의 수. 아주 작으면 1.5e-7처럼 적힌다. e2e/fake/test.ts도 같은 꼴만 받는다.
  expect(first).toMatch(/^(0(\.\d+)?|\d(\.\d+)?e-[1-9]\d*)$/)
  await logIn(await openTab())
  expect(other.readLoginMark()).not.toBe(first)
})

test.each([
  ['거절되면', () => failure(400, 'INVALID_INPUT')],
  ['일시 장애면', unavailable],
  ['앱 관리자의 번호를 더 받아야 하면', () => success({ step: 'verify', challengeId: 'fake', expiresAt: '2027-01-12T10:05:00Z' })],
])('다른 탭의 로그인이 %s 갱신하지 않고 하던 일을 이어 간다', async (_, responder) => {
  for (const marked of [false, true]) {
    if (marked) await logIn(await openTab())
    const tab = await openTab()
    await tab.startSession()
    if (!marked) await tab.enterSession(server.current.signIn(HEAD))
    server.current.next(LOGIN, responder)
    await logIn(await openTab())
    server.current.calls.length = 0
    expect(await tab.read()).toEqual({ kind: 'success', data: [] })
    expect(server.current.routes()).toEqual([READ])
  }
})

test('로그인의 답을 잃었으면 로그인됐는지 모르므로 다음 요청에서 갱신해 본다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(LOGIN, lostReply)
  await logIn(await openTab())
  server.current.calls.length = 0
  expect(await tab.read()).toEqual({ kind: 'success', data: [] })
  expect(server.current.routes()).toEqual([REFRESH, READ])
})

test('로그인의 답을 받기 전에 화면이 닫혀도 다른 탭이 알 수 있게, 요청이 가는 동안 이미 표시가 바뀌어 있다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(LOGIN)
  const loggingIn = logIn(await openTab())
  await held.arrived
  // 여기서 닫힌 화면은 더 쓰지 못한다.
  const changed = tab.isLoginChanged()
  held.release()
  await loggingIn
  expect(changed).toBe(true)
})

test('먼저 줄 선 갱신이 있으면 표시는 그 갱신이 끝난 뒤에 바뀌어, 갱신한 탭이 그 로그인을 놓치지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const [ahead, other] = [await openTab(), await openTab()]
  const held = server.current.hold(REFRESH)
  const first = ahead.refreshAccess()
  await held.arrived
  const refreshing = tab.refreshAccess()
  server.current.loginAs(OTHER)
  const loggingIn = logIn(other)
  held.release()
  expect(await Promise.all([first, refreshing])).toEqual(Array(2).fill({ kind: 'refreshed' }))
  await loggingIn
  expect(tab.view()).toMatchObject({ loginId: HEAD.loginId })

  expect(await tab.read()).toEqual({ kind: 'stale' })
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId }))
})

test('가던 갱신이 그 로그인보다 먼저 나갔으면 한 번 더 갱신해 본다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(REFRESH)
  const refreshing = tab.refreshAccess()
  await held.arrived
  localStorage.setItem('gym-admin-login', '0.5')
  const reading = tab.read()
  held.release()
  expect(await refreshing).toEqual({ kind: 'refreshed' })
  expect(await reading).toEqual({ kind: 'success', data: [] })
  expect(server.current.routes()).toEqual([REFRESH, REFRESH, READ])
})

test('확인하지 못하면 앞 토큰으로 보내지 않고 일시 장애로 돌려주며, 다음에 다시 확인한다', async () => {
  const { tab } = await logInElsewhere(OTHER)
  const before = tab.view()
  server.current.next(REFRESH, unavailable)
  expect(await tab.read()).toMatchObject({ kind: 'rejected', status: 503, retryable: true })
  expect(tab.view()).toEqual(before)
  expect(server.current.routes()).toEqual([REFRESH])
  expect(await tab.read()).toEqual({ kind: 'stale' })
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ loginId: OTHER.loginId }))
})

test('다른 탭에서 로그인했다가 로그아웃했으면 로그인이 끝났다고 알린다', async () => {
  const { tab, other } = await logInElsewhere(OTHER)
  await other.logout()
  expect(await tab.read()).toEqual({ kind: 'stale' })
  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' })
  expect(server.current.routes()).toEqual(['POST /auth/logout', REFRESH])
})

test('새 비밀번호를 정하는 탭은 갱신할 수 없으므로 확인하지 않는다', async () => {
  const { tab } = await logInElsewhere(OTHER, { ...HEAD, restricted: true })
  expect(await tab.read()).toEqual({ kind: 'success', data: [] })
  expect(tab.view()).toEqual({ phase: 'restricted' })
  expect(server.current.routes()).toEqual([READ])
})

test('되살아난 화면이 확인했으면 다음 요청에서 또 갱신하지 않는다', async () => {
  const { tab } = await logInElsewhere(HEAD)
  expect(await tab.checkRestored()).toBe('same')
  expect(await tab.read()).toEqual({ kind: 'success', data: [] })
  expect(server.current.routes()).toEqual([REFRESH, 'GET /me/centers', READ])
})

test('저장소가 막혀 있으면 앞처럼 보내고, 토큰이 만료되면 안다', async () => {
  blockStorage()
  const { tab } = await logInElsewhere(OTHER)
  expect(await tab.read()).toEqual({ kind: 'success', data: [] })
  expect(server.current.routes()).toEqual([READ])
  server.current.expireTokens()
  expect(await tab.read()).toEqual({ kind: 'stale' })
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId }))
})

test('저장소가 가득 차 표시를 바꾸지 못하면 앞의 표시를 지워 알린다', async () => {
  await logIn(await openTab())
  const tab = await openTab()
  await tab.startSession()
  fillStorage()
  server.current.loginAs(OTHER)
  const other = await openTab()
  await logIn(other)
  expect(other.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId })
  expect(await tab.read()).toEqual({ kind: 'stale' })
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId }))
})
