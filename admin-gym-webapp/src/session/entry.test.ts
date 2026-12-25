import { expect, test, vi } from 'vitest'
import { APP_ADMIN, center, disconnected, failure, HEAD, OTHER, success, unavailable, type Account } from './fake-server'
import { openSignedInTab, openTab, setupFakeServer } from './test-tab'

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
  tab.onEntryRestart(kept)
  tab.onEntryRestart(removed)()
  server.current.signIn(OTHER)
  await tab.refreshAccess()
  expect(kept).toHaveBeenCalledOnce()
  expect(removed).not.toHaveBeenCalled()
})

/** 다른 탭에서 바꾼 뒤 되살아난 화면이 확인한다. 앞에 받은 토큰은 아직 만료되지 않았다. */
async function restore(before: Account, change: () => void = () => {}) {
  const tab = await openSignedInTab(server.current, before)
  const { view, sessionNo } = { view: tab.view(), sessionNo: tab.sessionNo() }
  change()
  return { tab, view, sessionNo, result: await tab.checkRestored() }
}

test('되살아난 화면: 같은 계정과 센터면 화면을 내리지 않고, 정지 여부는 새로 읽은 것에 맞춘다', async () => {
  const { tab, view, sessionNo, result } = await restore(HEAD)
  expect(result).toBe('same')
  expect(tab.view()).toEqual(view)
  expect(tab.sessionNo()).toBe(sessionNo)
  expect(server.current.routes()).toEqual([REFRESH, CENTERS])

  const suspended = { ...center('c1', 'head'), centerStatus: 'suspended' as const, statusVersion: 2 }
  server.current.next(CENTERS, () => success([suspended]))
  expect(await tab.checkRestored()).toBe('same')
  expect(tab.view()).toEqual({ ...view, centers: [suspended] })
})

test('되살아난 화면: 앱 관리자는 소속을 묻지 않고, 고른 센터가 그대로다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter({ centerId: 'c1', name: '가상 센터 c1', centerStatus: 'active' })
  expect(await tab.checkRestored()).toBe('same')
  expect(server.current.routes()).toEqual([REFRESH])
  expect(tab.useCenterSelection.getState().center?.centerId).toBe('c1')
})

test('되살아난 화면: 다른 탭에서 계정이 바뀌었으면 앞 자료를 지우고 새 계정으로 다시 연다', async () => {
  const { tab, sessionNo, result } = await restore(HEAD, () => server.current.signIn(OTHER))
  expect(result).toBe('left')
  expect(tab.sessionNo()).toBe(sessionNo + 1)
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId, home: '/centers/c2/classes' }))
})

test('되살아난 화면: 떠나기 전에 보낸 갱신의 답을 믿지 않고 새로 묻는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(REFRESH)
  const before = tab.refreshAccess()
  await held.arrived
  const checking = tab.checkRestored()
  held.release()
  await before
  expect(await checking).toBe('same')
  expect(server.current.routes()).toEqual([REFRESH, REFRESH, CENTERS])
})

test.each<[string, Account['centers']]>([
  ['센터', [center('c2', 'head')]],
  ['역할', [center('c1', 'coach')]],
  ['없어진 소속', []],
])('되살아난 화면: 같은 계정이라도 %s이 달라졌으면 갈래부터 다시 한다', async (_, centers) => {
  const tab = await openSignedInTab(server.current, HEAD)
  const restarted = vi.fn()
  tab.onEntryRestart(restarted)
  tab.queryClient.setQueryData(['center', tab.sessionNo(), 0, 'c1', 'activity', 'e1'], { reason: '앞 내용' })
  for (let time = 0; time < 2; time++) server.current.next(CENTERS, () => success(centers))
  expect(await tab.checkRestored()).toBe('left')
  expect(restarted).toHaveBeenCalledOnce()
  expect(tab.view().phase).toBe('checking')
  expect(tab.queryClient.getQueryCache().getAll()).toEqual([])
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', centers }))
})

test('되살아난 화면: 권한의 차례만 다르면 같은 것이고, 하나라도 다르면 갈래부터 다시 한다', async () => {
  const coach = staff(center('c1', 'coach', ['member_read', 'schedule_read']))
  const tab = await openSignedInTab(server.current, coach)
  server.current.next(CENTERS, () => success([center('c1', 'coach', ['schedule_read', 'member_read'])]))
  expect(await tab.checkRestored()).toBe('same')
  const less = [center('c1', 'coach', ['schedule_read'])]
  for (let time = 0; time < 2; time++) server.current.next(CENTERS, () => success(less))
  expect(await tab.checkRestored()).toBe('left')
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', centers: less }))
})

test('되살아난 화면: 로그인이 끝났으면 로그인 화면으로 간다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(REFRESH, () => failure(401, 'SESSION_INVALID'))
  expect(await tab.checkRestored()).toBe('left')
  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' })
})

test.each([
  ['갱신 503', REFRESH, unavailable],
  ['갱신 응답 없음', REFRESH, disconnected],
  ['소속 503', CENTERS, unavailable],
  ['소속 응답 없음', CENTERS, disconnected],
])('되살아난 화면: %s이면 모른다고 하고 화면은 내리지 않으며, 다시 확인할 수 있다', async (_, route, responder) => {
  const tab = await openSignedInTab(server.current, HEAD)
  const before = tab.view()
  server.current.next(route, responder)
  expect(await tab.checkRestored()).toBe('failed')
  expect(tab.view()).toEqual(before)
  expect(await tab.checkRestored()).toBe('same')
  expect(tab.view()).toEqual(before)
})
