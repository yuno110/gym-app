import { expect, test, vi } from 'vitest'
import { center, disconnected, failure, HEAD, OTHER, unavailable, type Account } from './fake-server'
import { openTab, setupFakeServer } from './test-tab'

const REFRESH = 'POST /auth/refresh'
const ME = 'GET /auth/me'
const CENTERS = 'GET /me/centers'
const server = setupFakeServer()

test('시작 함수를 두 번 불러도 갱신은 한 번이다', async () => {
  server.current.signIn(HEAD)
  const tab = await openTab()
  expect(tab.view()).toEqual({ phase: 'starting' })

  await Promise.all([tab.startSession(), tab.startSession()])

  expect(server.current.routes()).toEqual([REFRESH, ME, CENTERS])
  expect(tab.view()).toMatchObject({ phase: 'ready', loginId: HEAD.loginId })
})

test('시작할 때 갱신이 401이면 이유를 말하지 않고 로그인 화면으로 간다', async () => {
  const tab = await openTab()
  await tab.startSession()
  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'none' })
  expect(tab.entryPath(tab.view())).toBe('/login')
  expect(server.current.routes()).toEqual([REFRESH])
})

test.each([
  ['503', unavailable],
  ['응답 없음', disconnected],
])('시작할 때 갱신이 %s이면 로그아웃으로 단정하지 않고 다시 확인할 수 있다', async (_, responder) => {
  server.current.signIn(HEAD)
  server.current.next(REFRESH, responder)
  const tab = await openTab()
  await tab.startSession()
  expect(tab.view()).toEqual({ phase: 'check-failed', origin: 'reload', target: 'account' })

  await tab.checkEntry()
  expect(tab.view()).toMatchObject({ phase: 'ready', home: '/centers/c1/classes' })
})

const staff = (...centers: Account['centers']): Account => ({ ...HEAD, centers })

test.each<[string, Account, string, string[]]>([
  ['임시 비밀번호면 필수 변경으로 가고 다른 조회를 하지 않는다', { ...HEAD, restricted: true }, '/initial-password', []],
  ['앱 관리자면 센터 목록으로 가고 소속을 부르지 않는다', { ...HEAD, isAppAdmin: true, centers: [] }, '/platform/centers', [ME]],
  ['최고 관리자면 수업 일정으로 간다', staff(center('c1', 'head')), '/centers/c1/classes', [ME, CENTERS]],
  ['schedule_read가 있는 코치면 수업 일정으로 간다', staff(center('c1', 'coach', ['schedule_read'])), '/centers/c1/classes', [ME, CENTERS]],
  ['그 밖의 코치면 대시보드로 간다', staff(center('c1', 'coach', ['member_read'])), '/centers/c1/dashboard', [ME, CENTERS]],
  ['소속이 없으면 담당 센터 없음으로 간다', staff(), '/no-center', [ME, CENTERS]],
  ['소속이 둘이면 고르지 않고 담당 센터 없음으로 막는다', staff(center('c1', 'head'), center('c2', 'head')), '/no-center', [ME, CENTERS]],
])('갈래: %s', async (_, account, path, routes) => {
  const tab = await openTab()
  await tab.enterSession(server.current.signIn(account))
  expect(tab.entryPath(tab.view())).toBe(path)
  expect(server.current.routes()).toEqual(routes)
  if (!account.restricted) expect(tab.view()).toMatchObject({ phase: 'ready', centers: account.centers })
})

const ACCOUNT = { target: 'account' } as const
const STAFF_CENTERS = { target: 'centers', loginId: HEAD.loginId } as const

test.each([
  ['adminMe 503', ME, unavailable, ACCOUNT],
  ['adminMe 403', ME, () => failure(403, 'ACCESS_DENIED'), ACCOUNT],
  ['adminMe 응답 없음', ME, disconnected, ACCOUNT],
  ['adminCenters 503', CENTERS, unavailable, STAFF_CENTERS],
  ['adminCenters 응답 없음', CENTERS, disconnected, STAFF_CENTERS],
])('갈래: %s이면 무엇을 확인하지 못했는지와 로그인 직후인지를 구별한다', async (_, route, responder, failed) => {
  const access = server.current.signIn(HEAD)
  server.current.next(route, responder)
  const afterLogin = await openTab()
  await afterLogin.enterSession(access)
  expect(afterLogin.view()).toEqual({ phase: 'check-failed', origin: 'login', ...failed })

  server.current.next(route, responder)
  const afterReload = await openTab()
  await afterReload.startSession()
  expect(afterReload.view()).toEqual({ phase: 'check-failed', origin: 'reload', ...failed })
  expect(afterReload.entryPath(afterReload.view())).toBeNull()

  // 다시 시도는 확인만 한다. 로그인을 다시 보내지 않는다.
  server.current.calls.length = 0
  await afterLogin.checkEntry()
  expect(afterLogin.view()).toMatchObject({ phase: 'ready' })
  expect(server.current.routes()).toEqual([ME, CENTERS])
})

test('본인을 확인한 뒤 소속을 확인하는 동안에는 아이디를 안다', async () => {
  server.current.signIn(HEAD)
  const tab = await openTab()
  const held = server.current.hold(CENTERS)
  const starting = tab.startSession()
  await held.arrived
  expect(tab.view()).toEqual({ phase: 'checking', origin: 'reload', ...STAFF_CENTERS })
  held.release()
  await starting
})

test('소속 다시 확인은 소속만 부르고, 확인하지 못한 화면에서는 확인하는 중으로 바꾼다', async () => {
  server.current.signIn(HEAD)
  server.current.next(CENTERS, unavailable)
  const tab = await openTab()
  await tab.startSession()
  server.current.calls.length = 0

  const held = server.current.hold(CENTERS)
  const checking = tab.recheckCenters()
  await held.arrived
  expect(tab.view()).toMatchObject({ phase: 'checking', target: 'centers' })
  held.release()
  await checking
  expect(tab.view()).toMatchObject({ phase: 'ready', home: '/centers/c1/classes' })
  expect(server.current.routes()).toEqual([CENTERS])
})

test('담당 센터가 없는 화면은 다시 확인하는 동안 그대로이고, 실패하면 없다고 하지 않는다', async () => {
  server.current.signIn(staff())
  const tab = await openTab()
  await tab.startSession()

  const held = server.current.hold(CENTERS)
  const checking = tab.recheckCenters()
  await held.arrived
  expect(tab.view()).toMatchObject({ phase: 'ready', centers: [] })
  held.release()
  await checking
  expect(tab.view()).toMatchObject({ phase: 'ready', centers: [], home: '/no-center' })

  server.current.next(CENTERS, unavailable)
  await tab.recheckCenters()
  expect(tab.view()).toEqual({ phase: 'check-failed', origin: 'reload', ...STAFF_CENTERS })
})

test('앱 관리자에게는 소속을 다시 확인하지 않는다', async () => {
  server.current.signIn({ ...HEAD, isAppAdmin: true, centers: [] })
  const tab = await openTab()
  await tab.startSession()
  const before = tab.view()
  server.current.calls.length = 0
  await tab.recheckCenters()
  expect(server.current.routes()).toEqual([])
  expect(tab.view()).toEqual(before)
})

test('소속이 둘이면 다시 확인하는 동안 확인하는 중이 된다', async () => {
  server.current.signIn(staff(center('c1', 'head'), center('c2', 'head')))
  const tab = await openTab()
  await tab.startSession()
  const held = server.current.hold(CENTERS)
  const checking = tab.recheckCenters()
  await held.arrived
  expect(tab.view()).toMatchObject({ phase: 'checking', target: 'centers' })
  held.release()
  await checking
  expect(tab.view()).toMatchObject({ phase: 'ready', home: '/no-center' })
})

test('계정이 바뀐 신호는 푼 처리기에 가지 않는다', async () => {
  const tab = await openTab()
  await tab.enterSession(server.current.signIn(HEAD))
  const [kept, removed] = [vi.fn(), vi.fn()]
  tab.onAccountChanged(kept)
  tab.onAccountChanged(removed)()
  server.current.signIn(OTHER)
  await tab.refreshAccess()
  expect(kept).toHaveBeenCalledOnce()
  expect(removed).not.toHaveBeenCalled()
})
