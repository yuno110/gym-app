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

// 확정한 글(flows/temp-phrases.md)을 옮겨 적었다. 코드의 글과 견주면 글이 틀려도 모른다.
const LIMITS = [
  '직원은 조회만 할 수 있어요. 앱 관리자는 평소처럼 조회하고 변경할 수 있어요.',
  '회원은 내 기록 보기, 기존 예약·대기 취소, 센터 연결 끊기, 등록 신청 취소, 거절된 신청 카드 지우기만 할 수 있어요.',
  '이미 잡힌 수업과 예약은 자동으로 취소되지 않아요.',
  '빈자리가 나도 대기자가 자동으로 확정되지 않고, 횟수 차감과 알림도 없어요. 대기 순서는 그대로예요.',
  '정지 중에도 취소 마감이 되면 남은 대기는 끝나고 대기 종료 알림이 가요.',
  '수업 시작 전 알림과 수강권 만료 알림은 그대로 가요.',
  '수강권 기간은 그대로 흘러요. 필요한 회원만 종료일을 늘려 주세요.',
]
const SEARCHED = '회원 앱 검색에는 계속 보이지만 새 등록 신청은 받지 않아요. 회원에게는 “지금은 새 등록을 받지 않아요”라고만 보여요.'
const NOT_SEARCHED = '최고 관리자 계정을 만들기 전이라 회원 앱에서 검색되지 않아요.'

test('정지와 복구의 안내는 확정한 글 그대로이고, 최고 관리자를 발급하기 전이면 검색된다고 하지 않는다', async () => {
  const { suspendLimits, RESUME_EFFECTS } = await load()
  expect(suspendLimits(true)).toEqual([...LIMITS, SEARCHED])
  expect(suspendLimits(false)).toEqual([...LIMITS, NOT_SEARCHED])
  expect(RESUME_EFFECTS).toEqual([
    '정지로 막혔던 일을 다시 할 수 있어요.',
    '취소 마감 전인 수업만 대기자를 기존 순서대로 다시 확인해 확정해요.',
    '확정된 회원에게 알림이 가고, 횟수제는 횟수가 차감돼요. 예약할 수 없게 된 대기는 끝나고 대기 종료 알림이 가요.',
  ])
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
