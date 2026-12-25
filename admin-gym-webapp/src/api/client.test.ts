import { expect, test, vi } from 'vitest'
import { disconnected, failure, HEAD, lostReply, OTHER, unavailable } from '@/session/fake-server'
import { openSignedInTab, openTab, setupFakeServer } from '@/session/test-tab'

const READ = 'GET /platform/centers'
const REFRESH = 'POST /auth/refresh'
const server = setupFakeServer()

test('동시에 401을 받은 호출 셋이 갱신을 한 번만 부른다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()

  const results = await Promise.all([tab.read(), tab.read(), tab.read()])

  expect(results).toEqual(Array(3).fill({ kind: 'success', data: [] }))
  expect(server.current.routes()).toEqual([READ, READ, READ, REFRESH, READ, READ, READ])
})

test('갱신 401, 503, 응답 없음의 결과가 서로 다르다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)

  server.current.next(REFRESH, unavailable)
  expect(await tab.refreshAccess()).toEqual({ kind: 'failed', reason: 'unavailable' })
  server.current.next(REFRESH, disconnected)
  expect(await tab.refreshAccess()).toEqual({ kind: 'failed', reason: 'no-response' })
  server.current.next(REFRESH, () => failure(500, 'INTERNAL_ERROR'))
  expect(await tab.refreshAccess()).toEqual({ kind: 'failed', reason: 'error' })
  server.current.endSessions()
  expect(await tab.refreshAccess()).toEqual({ kind: 'ended' })
})

test('갱신이 401이면 세션을 끝내고 로그인이 끝났다고 알린다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  tab.queryClient.setQueryData(tab.queryKeys.platform(tab.sessionNo(), 'staffCenters'), ['화면 자료'])
  server.current.endSessions()

  expect(await tab.read()).toEqual({ kind: 'stale' })

  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' })
  expect(tab.currentCredential()).toBeNull()
  expect(tab.queryClient.getQueryCache().getAll()).toEqual([])
  expect(server.current.routes()).toEqual([READ, REFRESH])
})

test.each([
  ['503', unavailable],
  ['응답 없음', disconnected],
])('갱신이 %s이면 세션을 끝내지 않고 원래 호출을 일시 장애로 돌려준다', async (_, responder) => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()
  server.current.next(REFRESH, responder)

  expect(await tab.read()).toMatchObject({ kind: 'rejected', status: 503, retryable: true })

  expect(tab.view().phase).toBe('ready')
  expect(server.current.routes()).toEqual([READ, REFRESH])
  expect(await tab.read()).toEqual({ kind: 'success', data: [] })
})

test('갱신에 성공하면 원래 호출이 새 토큰으로 한 번만 다시 간다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const before = tab.sessionNo()
  server.current.expireTokens()

  expect(await tab.read()).toEqual({ kind: 'success', data: [] })

  const [first, refresh, second, ...rest] = server.current.calls
  expect(rest).toEqual([])
  expect(refresh).toMatchObject({ route: REFRESH, auth: null, admin: '1', search: '', body: '' })
  expect(first?.auth).toMatch(/^Bearer /)
  expect(second?.auth).toMatch(/^Bearer /)
  expect(second?.auth).not.toBe(first?.auth)
  expect(tab.sessionNo()).toBe(before)
})

test('두 번째 401에는 다시 갱신하지 않고 세션을 끝낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(READ, () => failure(401, 'SESSION_INVALID'))
  server.current.next(READ, () => failure(401, 'SESSION_INVALID'))

  expect(await tab.read()).toEqual({ kind: 'stale' })

  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' })
  expect(server.current.routes()).toEqual([READ, REFRESH, READ])
})

test('늦게 온 401이 옛 토큰의 것이면 갱신하지 않고 지금 토큰으로 다시 보낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()
  const late = server.current.hold(READ)
  const waiting = tab.read()
  await late.arrived
  await tab.read()

  late.release()

  expect(await waiting).toEqual({ kind: 'success', data: [] })
  expect(server.current.routes().filter((route) => route === REFRESH)).toHaveLength(1)
})

test('503이나 끊긴 호출은 갱신하거나 다시 보내지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(READ, unavailable)
  expect(await tab.read()).toMatchObject({ kind: 'rejected', status: 503 })
  server.current.next(READ, lostReply)
  expect(await tab.read()).toEqual({ kind: 'no-response', reason: 'network' })
  expect(server.current.routes()).toEqual([READ, READ])
})

test('15초 안에 응답이 없으면 끊는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const held = server.current.hold(READ)
  const waiting = tab.read()
  await held.arrived
  vi.advanceTimersByTime(14_999)
  expect(server.current.calls).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(await waiting).toEqual({ kind: 'no-response', reason: 'timeout' })
})

test('세션 번호가 바뀐 뒤 도착한 응답은 stale이다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(READ)
  const waiting = tab.read()
  await held.arrived
  await tab.enterSession(server.current.signIn(OTHER))

  held.release()

  expect(await waiting).toEqual({ kind: 'stale' })
  expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId })
})

test('갱신 뒤 다시 보낸 호출도 그사이 세션 번호가 바뀌면 stale이다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(READ, () => failure(401, 'SESSION_INVALID'))
  const resent = server.current.hold(READ)
  const waiting = tab.read()
  await resent.arrived
  await tab.enterSession(server.current.signIn(OTHER))

  resent.release()

  expect(await waiting).toEqual({ kind: 'stale' })
})

test('갱신 중에 세션이 바뀌면 앞 갱신의 결과를 버리고 새 세션이 따로 갱신한다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(REFRESH)
  const before = tab.refreshAccess()
  await held.arrived
  tab.beginSession(server.current.signIn(OTHER), 'login')
  const after = tab.refreshAccess()

  held.release()

  expect(await before).toEqual({ kind: 'stale' })
  expect(await after).toEqual({ kind: 'refreshed' })
  expect(server.current.routes()).toEqual([REFRESH, REFRESH])
})

test('다른 탭에서 다른 계정으로 로그인했으면 자료를 비우고 갈래부터 다시 한다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const before = tab.sessionNo()
  tab.queryClient.setQueryData(tab.queryKeys.platform(before, 'staffCenters'), ['앞 계정의 자료'])
  server.current.expireTokens()
  server.current.signIn(OTHER)

  expect(await Promise.all([tab.read(), tab.read()])).toEqual([{ kind: 'stale' }, { kind: 'stale' }])

  await vi.waitFor(() =>
    expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId, home: '/centers/c2/classes' }),
  )
  expect(tab.sessionNo()).toBe(before + 1)
  expect(tab.queryClient.getQueryCache().getAll()).toEqual([])
  expect(server.current.routes()).toEqual([READ, READ, REFRESH, 'GET /auth/me', 'GET /me/centers'])
})

test('토큰 없이 부른 호출의 401은 갱신하지 않고 그대로 돌려준다', async () => {
  const tab = await openTab()
  expect(await tab.read()).toMatchObject({ kind: 'rejected', status: 401 })
  expect(server.current.calls).toMatchObject([{ route: READ, auth: null }])
})

test('임시 비밀번호 세션의 401은 갱신하지 않고 그대로 준다. 끝난 까닭은 화면이 가른다', async () => {
  const tab = await openSignedInTab(server.current, { ...HEAD, restricted: true })
  server.current.expireTokens()
  expect(await tab.read()).toMatchObject({ kind: 'rejected', code: 'SESSION_INVALID' })
  expect(tab.view()).toEqual({ phase: 'restricted' })
  expect(server.current.routes()).toEqual([READ])
})
