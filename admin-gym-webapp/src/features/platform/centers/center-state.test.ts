import { beforeEach, expect, test, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  vi.stubGlobal('sessionStorage', undefined)
})

const CENTER = { centerId: 'c1', name: '가상 센터 c1', statusVersion: 3 }
const load = async () => ({
  ...(await import('./center-state')),
  ...(await import('@/access/center-selection')),
  ...(await import('@/command/command-target')),
})

test('확인창을 연 때의 버전과 사유를 원 센터로 묻고, 본문에도 그대로 넣는다', async () => {
  const { stateCommand, commandKey } = await load()
  const suspend = stateCommand('suspend', CENTER, '가상 점검')
  expect(suspend).toMatchObject({
    operation: 'suspend_center',
    centerId: 'c1',
    input: { expectedStatusVersion: 3, reason: '가상 점검' },
    confirm: 'x8',
    label: { name: '가상 센터 c1', done: '센터를 정지했어요' },
  })
  const resume = stateCommand('resume', CENTER, '점검 끝')
  expect(resume.operation).toBe('resume_center')
  expect(commandKey(suspend)).not.toBe(commandKey(resume))
})

test('최고 관리자를 발급하기 전이면 검색된다고 하지 않는다', async () => {
  const { suspendLimits } = await load()
  const [issued, unissued] = [suspendLimits(true), suspendLimits(false)]
  expect(issued).toHaveLength(7)
  expect(issued.slice(0, 6)).toEqual(unissued.slice(0, 6))
  expect(issued[6]).toContain('회원 앱 검색에는 계속 보이지만')
  expect(unissued[6]).toBe('최고 관리자 계정을 만들기 전이라 회원 앱에서 검색되지 않아요.')
})

test.each([
  ['그 센터에 들어가 있으면 바뀐다', { centerId: 'c1', statusVersion: 3 }, 'suspended'],
  ['버전을 모르고 들어갔어도 바뀐다', { centerId: 'c1' }, 'suspended'],
  ['이미 더 뒤의 상태를 알면 그대로 둔다', { centerId: 'c1', statusVersion: 5 }, 'active'],
  ['다른 센터면 그대로 둔다', { centerId: 'c2', statusVersion: 1 }, 'active'],
])('끝나면 고른 센터의 정지 표시: %s', async (_, chosen, status) => {
  const { stateCommand, chooseCenter, useCenterSelection } = await load()
  chooseCenter({ name: '가상 센터', centerStatus: 'active', ...chosen })
  const { scopeNo } = useCenterSelection.getState()
  stateCommand('suspend', CENTER, '가상 점검').forget!()
  const now = useCenterSelection.getState()
  expect(now.center?.centerStatus).toBe(status)
  // 센터를 바꾼 것이 아니다. 번호가 오르면 보던 화면의 자료가 사라진다.
  expect(now.scopeNo).toBe(scopeNo)
})
