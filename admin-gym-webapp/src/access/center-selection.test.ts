import { QueryObserver } from '@tanstack/react-query'
import { expect, test } from 'vitest'
import { APP_ADMIN, failure, HEAD, OTHER, success, unavailable } from '@/session/fake-server'
import { openSignedInTab, openTab, setupFakeServer, type Tab } from '@/session/test-tab'
import { blockStorage, fillStorage } from '@/test-storage'
import type { ChosenCenter } from './center-selection'

const A: ChosenCenter = { centerId: 'c1', name: '가상 센터 A', centerStatus: 'active' }
const B: ChosenCenter = { centerId: 'c2', name: '가상 센터 B', centerStatus: 'active' }
const READ_A = 'GET /centers/c1/class-types'
const READ_B = 'GET /centers/c2/class-types'
const REFRESH = 'POST /auth/refresh'
const server = setupFakeServer()

const selection = (tab: Tab) => tab.useCenterSelection.getState()
const savedInBrowser = () => sessionStorage.getItem('gym-admin-center')
const NONE = { center: null, savedId: null }

test('고르고, 바꾸고, 같은 센터를 다시 고르고, 나올 때마다 전환 번호가 오른다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  expect(selection(tab)).toMatchObject({ scopeNo: 0, ...NONE })
  for (const [index, center] of [A, B, A, A].entries()) {
    tab.chooseCenter(center)
    expect(selection(tab)).toMatchObject({ scopeNo: index + 1, center, savedId: center.centerId })
    expect(savedInBrowser()).toBe(center.centerId)
  }
  tab.leaveCenter()
  expect(selection(tab)).toMatchObject({ scopeNo: 5, ...NONE })
  expect(savedInBrowser()).toBeNull()
  tab.leaveCenter()
  expect(selection(tab).scopeNo).toBe(5)
})

test('A에서 B로, 다시 A로 돌아와도 첫 A의 늦은 응답은 stale이다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  const firstA = server.current.hold(READ_A)
  const late = tab.readCenter('c1')
  await firstA.arrived

  tab.chooseCenter(B)
  expect(await tab.readCenter('c2')).toEqual({ kind: 'success', data: [] })
  tab.chooseCenter(A)
  expect(await tab.readCenter('c1')).toEqual({ kind: 'success', data: [] })

  firstA.release()
  expect(await late).toEqual({ kind: 'stale' })
})

test('센터를 바꾸면 앞 센터의 조회만 취소하고 지운다. 센터 목록은 남는다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  const list = tab.queryKeys.platform(tab.sessionNo(), 'staffCenters')
  const key = tab.queryKeys.center(tab.sessionNo(), selection(tab).scopeNo, 'c1', 'classTypes')
  tab.queryClient.setQueryData(list, ['센터 목록'])
  const held = server.current.hold(READ_A)
  const observer = new QueryObserver(tab.queryClient, { queryKey: key, queryFn: () => tab.readCenter('c1') })
  const stop = observer.subscribe(() => {})
  await held.arrived

  tab.chooseCenter(B)
  held.release()
  await new Promise((resolve) => setTimeout(resolve))

  expect(tab.queryClient.getQueryCache().getAll().map(({ queryKey }) => queryKey)).toEqual([list])
  expect(observer.getCurrentResult()).toMatchObject({ data: undefined, fetchStatus: 'idle' })
  stop()
})

test('센터를 바꿔도 센터 밖의 조회는 버리지 않는다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  const held = server.current.hold('GET /platform/centers')
  const reading = tab.read()
  await held.arrived
  tab.chooseCenter(A)
  held.release()
  expect(await reading).toEqual({ kind: 'success', data: [] })
})

test('만료된 센터 조회를 갱신하는 사이 센터를 바꾸면 그 조회를 다시 보내지 않는다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  server.current.expireTokens()
  const held = server.current.hold(REFRESH)
  const reading = tab.readCenter('c1')
  await held.arrived
  tab.chooseCenter(B)
  held.release()
  expect(await reading).toEqual({ kind: 'stale' })
  expect(server.current.routes()).toEqual([READ_A, REFRESH])
  expect(tab.view().phase).toBe('ready')
})

test('떠난 센터의 조회는 갱신에 실패해도 stale이다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  server.current.expireTokens()
  server.current.next(REFRESH, async () => {
    tab.chooseCenter(B)
    return unavailable()
  })
  expect(await tab.readCenter('c1')).toEqual({ kind: 'stale' })
  expect(tab.view().phase).toBe('ready')
})

test('갱신한 뒤 다시 보낸 조회도 그사이 센터를 바꾸면 stale이다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  server.current.next(READ_A, () => failure(401, 'SESSION_INVALID'))
  const resent = server.current.hold(READ_A)
  const reading = tab.readCenter('c1')
  await resent.arrived
  tab.chooseCenter(B)
  resent.release()
  expect(await reading).toEqual({ kind: 'stale' })
  expect(server.current.routes()).toEqual([READ_A, REFRESH, READ_A])
})

test('떠난 센터의 조회라도 갱신이 401이면 세션을 끝낸다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  server.current.endSessions()
  const held = server.current.hold(READ_A)
  const reading = tab.readCenter('c1')
  await held.arrived
  tab.chooseCenter(B)
  held.release()
  expect(await reading).toEqual({ kind: 'stale' })
  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' })
  expect(selection(tab)).toMatchObject(NONE)
  expect(savedInBrowser()).toBeNull()
})

test('떠난 센터의 503도 stale이다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(B)
  server.current.next(READ_B, async () => {
    tab.chooseCenter(A)
    return unavailable()
  })
  expect(await tab.readCenter('c2')).toEqual({ kind: 'stale' })
})

test.each([
  ['로그아웃', (tab: Tab) => tab.logout()],
  ['로그아웃 실패', (tab: Tab) => (server.current.next('POST /auth/logout', unavailable), tab.logout())],
  ['다시 로그인', (tab: Tab) => tab.enterSession(server.current.signIn(APP_ADMIN))],
  [
    '다른 탭의 다른 계정',
    async (tab: Tab) => {
      server.current.expireTokens()
      server.current.signIn(OTHER)
      await tab.read()
      await tab.checkEntry()
    },
  ],
])('%s이면 고른 센터와 저장한 ID를 지운다', async (_, act) => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  await act(tab)
  expect(selection(tab)).toMatchObject(NONE)
  expect(savedInBrowser()).toBeNull()
})

test('새로고침하면 저장한 ID만 남고, 확인에 실패했다가 다시 시도해도 남는다', async () => {
  const before = await openSignedInTab(server.current, APP_ADMIN)
  before.chooseCenter(A)
  const tab = await openTab()
  server.current.next(REFRESH, unavailable)
  await tab.startSession()
  expect(tab.view().phase).toBe('check-failed')
  await tab.checkEntry()
  expect(tab.view()).toMatchObject({ phase: 'ready', isAppAdmin: true })
  expect(selection(tab)).toMatchObject({ center: null, savedId: 'c1' })
  expect(savedInBrowser()).toBe('c1')
})

test('저장소가 막혀 있어도 센터를 고르고 나온다', async () => {
  blockStorage()
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  tab.chooseCenter(A)
  expect(selection(tab)).toMatchObject({ scopeNo: 1, center: A, savedId: 'c1' })
  tab.leaveCenter()
  expect(selection(tab)).toMatchObject({ scopeNo: 2, ...NONE })
})

test('저장소가 가득 차서 새 센터를 저장하지 못하면 새로고침한 뒤 앞 센터로 이어 가지 않는다', async () => {
  const before = await openSignedInTab(server.current, APP_ADMIN)
  before.chooseCenter(A)
  fillStorage()
  before.chooseCenter(B)
  expect(selection(before)).toMatchObject({ center: B, savedId: 'c2' })
  const tab = await openTab()
  await tab.startSession()
  expect(tab.view()).toMatchObject({ phase: 'ready', isAppAdmin: true })
  expect(selection(tab)).toMatchObject(NONE)
})

test('새로고침했는데 로그인이 끝나 있으면 저장한 ID를 지운다', async () => {
  const before = await openSignedInTab(server.current, APP_ADMIN)
  before.chooseCenter(A)
  server.current.endSessions()
  const tab = await openTab()
  await tab.startSession()
  expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'none' })
  expect(savedInBrowser()).toBeNull()
})

test('새로고침하는 사이 직원으로 로그인했으면 확인이 끝났을 때 저장한 ID를 지운다', async () => {
  const before = await openSignedInTab(server.current, APP_ADMIN)
  before.chooseCenter(A)
  server.current.signIn(HEAD)
  const tab = await openTab()
  await tab.startSession()
  expect(tab.view()).toMatchObject({ phase: 'ready', isAppAdmin: false })
  expect(selection(tab)).toMatchObject(NONE)
  expect(savedInBrowser()).toBeNull()
})

test('목록을 새로 읽으면 고른 센터의 이름과 정지 여부만 바뀌고 번호는 그대로다', async () => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  const row = { address: '가상시', headIssued: true, statusVersion: 2 }
  tab.updateChosenCenter([{ ...A, ...row }])
  expect(selection(tab).center).toBeNull()
  tab.chooseCenter(A)
  tab.updateChosenCenter([{ ...B, ...row }, { ...A, ...row, centerStatus: 'suspended' }])
  expect(selection(tab)).toMatchObject({ scopeNo: 1, center: { centerId: 'c1', centerStatus: 'suspended' } })
  tab.updateChosenCenter([{ ...B, ...row }])
  expect(selection(tab).center).toMatchObject({ centerId: 'c1' })
})

test('직원의 센터 조회는 센터를 고르지 않아도 그대로 온다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(READ_A, () => success(['종류']))
  expect(await tab.readCenter('c1')).toEqual({ kind: 'success', data: ['종류'] })
  server.current.next(READ_A, () => failure(403, 'ACCESS_DENIED'))
  expect(await tab.readCenter('c1')).toMatchObject({ kind: 'rejected', code: 'ACCESS_DENIED' })
})
