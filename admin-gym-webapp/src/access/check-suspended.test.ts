import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import { APP_ADMIN, center, disconnected, failure, HEAD, lostReply, OTHER, success, unavailable } from '@/session/fake-server'
import { openSignedInTab, setupFakeServer } from '@/session/test-tab'

const MINE = 'GET /me/centers'
const PLATFORM = 'GET /platform/centers/c1'
const server = setupFakeServer()

const HEAD_CENTER = center('c1', 'head')
const suspended = { ...HEAD_CENTER, centerStatus: 'suspended' as const, statusVersion: 2 }
const platformCenter = (centerStatus: 'active' | 'suspended') => ({
  centerId: 'c1',
  name: '가상 센터 c1',
  address: '가상시 예시로 1',
  phone: '',
  openingHours: '',
  description: '',
  headIssued: true,
  centerStatus,
  statusVersion: 2,
})

async function openStaff() {
  const tab = await openSignedInTab(server.current, HEAD)
  const { checkSuspended } = await import('./check-suspended')
  /** 화면이 내려가는 상태를 거쳤는지 본다. */
  const phases: string[] = []
  tab.useSession.subscribe(({ view }) => phases.push(view.phase))
  return { tab, phases, check: () => checkSuspended({ centerId: 'c1', byAppAdmin: false }) }
}

async function openAppAdmin() {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  const { checkSuspended } = await import('./check-suspended')
  tab.chooseCenter({ centerId: 'c1', name: '가상 센터 c1', centerStatus: 'active' })
  return { tab, check: () => checkSuspended({ centerId: 'c1', byAppAdmin: true }) }
}

test('직원: 정지됐으면 화면을 내리지 않고 소속의 정지 여부만 바꾼다', async () => {
  const { tab, phases, check } = await openStaff()
  const before = tab.view()
  // 권한까지 함께 바꾸면 보던 화면이 막혀 적던 입력이 사라진다.
  server.current.next(MINE, () => success([{ ...suspended, role: 'coach', permissions: [] }]))
  expect(await check()).toBe('suspended')
  expect(tab.view()).toEqual({ ...before, centers: [suspended] })
  expect(phases).toEqual(['ready'])
  expect(server.current.routes()).toEqual([MINE])
})

test('직원: 정지가 아니면 active다. 앞서 정지였으면 풀린 것으로 바꾼다', async () => {
  const { tab, check } = await openStaff()
  server.current.next(MINE, () => success([suspended]))
  await check()
  expect(await check()).toBe('active')
  expect(tab.view()).toMatchObject({ phase: 'ready', centers: [{ centerStatus: 'active' }] })
})

test.each([
  ['503', unavailable],
  ['500', () => failure(500, 'INTERNAL_ERROR')],
  ['응답 없음', disconnected],
  ['봉투가 아닌 응답', () => new Response('<p>502</p>', { status: 502 })],
])('직원: %s이면 unknown이고 아무것도 바꾸지 않는다', async (_, responder) => {
  const { tab, phases, check } = await openStaff()
  const before = tab.view()
  server.current.next(MINE, responder)
  expect(await check()).toBe('unknown')
  expect(tab.view()).toBe(before)
  expect(phases).toEqual([])
})

test.each([
  ['403', () => failure(403, 'ACCESS_DENIED')],
  ['소속이 사라짐', () => success([])],
  ['소속이 다른 센터로 바뀜', () => success([center('c2', 'head')])],
  ['소속이 둘이 됨', () => success([HEAD_CENTER, center('c2', 'head')])],
])('직원: %s이면 갈래부터 다시 하고 left다', async (_, responder) => {
  const { phases, check } = await openStaff()
  server.current.next(MINE, responder)
  expect(await check()).toBe('left')
  expect(phases[0]).toBe('checking')
})

test('기다리는 사이 로그아웃하거나 다른 계정이 로그인하면 left이고 새 세션을 건드리지 않는다', async () => {
  const { tab, check } = await openStaff()
  const held = server.current.hold(MINE)
  const result = check()
  await held.arrived
  await tab.logout()
  await tab.enterSession(server.current.signIn(OTHER))
  held.release()
  expect(await result).toBe('left')
  expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId, centers: OTHER.centers })
})

test('앱 관리자: 고른 센터의 정지 여부를 맞추고, 정지여도 바꿀 수 있으므로 active다', async () => {
  const { tab, check } = await openAppAdmin()
  const { scopeNo } = tab.useCenterSelection.getState()
  server.current.next(PLATFORM, () => success(platformCenter('suspended')))
  expect(await check()).toBe('active')
  // 전환 번호가 오르면 화면이 새로 그려진다.
  expect(tab.useCenterSelection.getState()).toMatchObject({ scopeNo, center: { centerId: 'c1', centerStatus: 'suspended' } })
  expect(server.current.routes()).toEqual([PLATFORM])
})

test('앱 관리자: 답을 받지 못하면 unknown, 기다리는 사이 센터를 바꾸면 left다', async () => {
  const { tab, check } = await openAppAdmin()
  server.current.next(PLATFORM, lostReply)
  expect(await check()).toBe('unknown')
  const held = server.current.hold(PLATFORM)
  const result = check()
  await held.arrived
  tab.chooseCenter({ centerId: 'c2', name: '다른 센터', centerStatus: 'active' })
  held.release()
  expect(await result).toBe('left')
  expect(tab.useCenterSelection.getState().center).toMatchObject({ centerId: 'c2' })
})

test('센터 밖 화면에서 쓰면 묻지 않고 active다. 막아 두지 않는다', async () => {
  const { useSuspendedCheck } = await import('./check-suspended')
  const state = { kind: 'rejected', code: 'STATE_CHANGED' } as const
  let check: ReturnType<typeof useSuspendedCheck> | undefined
  function Screen() {
    check = useSuspendedCheck(state)
    return null
  }
  renderToString(createElement(Screen))
  expect(check).toMatchObject({ result: 'active', blocks: false })
  expect(server.current.routes()).toEqual([])
})
