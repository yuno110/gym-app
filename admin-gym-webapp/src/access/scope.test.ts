import { afterEach, expect, test } from 'vitest'
import { center } from '@/session/fake-server'
import { endSession, useSession, type SessionView } from '@/session/session'
import { canWrite, centerScope, useChosenCenter, type ChosenCenter } from './scope'

const chosen: ChosenCenter = { centerId: 'c2', name: '가상 센터 c2', centerStatus: 'suspended' }
const signedIn = (isAppAdmin: boolean, centers = [center('c1', 'coach', ['member_read'])]): SessionView => ({
  phase: 'ready',
  loginId: 'fake',
  isAppAdmin,
  centers: isAppAdmin ? [] : centers,
  home: '/',
})

afterEach(() => {
  useChosenCenter.setState({ center: null })
})

test('직원의 센터는 하나뿐인 소속이고 고른 센터를 보지 않는다', () => {
  expect(centerScope(signedIn(false), chosen)).toMatchObject({ centerId: 'c1', role: 'coach', byAppAdmin: false })
})

test('소속이 없거나 둘이면 어느 센터도 열지 않는다', () => {
  expect(centerScope(signedIn(false, []), null)).toBeNull()
  expect(centerScope(signedIn(false, [center('c1', 'head'), center('c2', 'head')]), null)).toBeNull()
})

test('앱 관리자는 고른 센터에서 최고 관리자와 같은 업무를 한다', () => {
  expect(centerScope(signedIn(true), null)).toBeNull()
  expect(centerScope(signedIn(true), chosen)).toMatchObject({ centerId: 'c2', role: 'head', byAppAdmin: true })
})

test('로그인을 확인하지 못했으면 센터가 없다', () => {
  expect(centerScope({ phase: 'check-failed', origin: 'reload', target: 'account' }, chosen)).toBeNull()
})

test('정지 센터의 직원만 바꿀 수 없다', () => {
  expect(canWrite({ centerStatus: 'active', byAppAdmin: false })).toBe(true)
  expect(canWrite({ centerStatus: 'suspended', byAppAdmin: false })).toBe(false)
  expect(canWrite({ centerStatus: 'suspended', byAppAdmin: true })).toBe(true)
})

test('정지 여부를 모르면 직원의 변경을 막는다', () => {
  const unknown = 'closing' as 'active'
  expect(canWrite({ centerStatus: unknown, byAppAdmin: false })).toBe(false)
})

test('세션이 바뀌면 고른 센터를 버린다', () => {
  useChosenCenter.setState({ center: chosen })
  useSession.setState({ view: signedIn(true) })
  expect(useChosenCenter.getState().center).toEqual(chosen)
  endSession('none')
  expect(useChosenCenter.getState().center).toBeNull()
})
