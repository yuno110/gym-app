import { expect, test, vi } from 'vitest'
import type { Coach, StaffIssued } from '../../../../contracts/generated/admin/types.gen.js'
import type { Permission } from '@/access/permissions'
import type { Outcome } from '@/command/run-command'
import { HEAD, lostReply, success } from '@/session/fake-server'
import { openSignedInTab, setupFakeServer } from '@/session/test-tab'
import { isSamePick, needsReason, permissionChanges, type CoachAction } from './coach-body'

const server = setupFakeServer()
const R = '11111111-1111-4111-8111-111111111111'
const ASK = 'POST /api/v1/command-results/query'
const COACH: Coach = {
  accountId: 'a1',
  loginId: 'example-coach-1',
  active: true,
  version: 7,
  // 서버는 화면의 차례로 주지 않는다.
  permissions: ['roster_read', 'schedule_read'],
}
const SAME: Permission[] = ['schedule_read', 'roster_read']
const MORE: Permission[] = [...SAME, 'notice_read']
const ROUTES: Record<CoachAction, [string, string]> = {
  save: ['PUT /centers/c1/coaches/a1/permissions', 'replace_coach_permissions'],
  reset: ['POST /centers/c1/coaches/a1/reset', 'reset_coach'],
  deactivate: ['POST /centers/c1/coaches/a1/deactivate', 'deactivate_coach'],
  reactivate: ['POST /centers/c1/coaches/a1/reactivate', 'reactivate_coach'],
}

const bodyOf = (route: string) =>
  JSON.parse(server.current.calls.find((call) => call.route === route)!.body!) as Record<string, unknown>

for (const action of ['save', 'reset', 'deactivate', 'reactivate'] as const) {
  for (const reason of [undefined, '업무가 바뀌었어요']) {
    test(`${action}, 사유 ${reason ? '있음' : '없음'}: 읽은 버전을 보내고, 결과를 물을 때도 같은 값이다`, async () => {
      const tab = await openSignedInTab(server.current, HEAD)
      const { coachCommand } = await import('./coach-body')
      const [route, operation] = ROUTES[action]
      server.current.next(route, lostReply)
      server.current.next(ASK, () => success({ state: 'DONE', result: { accountId: 'a1' } }))
      const outcomes: Outcome<StaffIssued>[] = []
      tab.startCommand(coachCommand('c1', action, { coach: COACH, picked: MORE, reason }), R, (it) => outcomes.push(it))
      await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'done', result: { accountId: 'a1' }, confirmed: 'x8' }]))
      const sent = {
        expectedVersion: 7,
        // 사유가 없으면 키도 없다. 직원이 보내면 서버가 받지 않는다.
        ...(reason && { reason }),
        ...((action === 'save' || action === 'reactivate') && { permissions: MORE }),
      }
      expect(bodyOf(route)).toEqual({ ...sent, requestId: R })
      expect(bodyOf(ASK)).toEqual({ operation, centerId: 'c1', input: { accountId: 'a1', ...sent }, requestId: R })
    })
  }
}

test.each([
  ['save', '코치 권한을 저장했어요'],
  ['reset', '비밀번호를 초기화했어요'],
  ['deactivate', '코치 계정을 비활성화했어요'],
  ['reactivate', '코치 계정을 재활성화했어요'],
] as const)('%s가 끝난 알림: %s', async (action, done) => {
  const { coachCommand } = await import('./coach-body')
  expect(coachCommand('c1', action, { coach: COACH, picked: MORE }).label).toEqual({ name: 'example-coach-1', done })
})

test('임시 비밀번호가 생기는 둘은 보이지 못한 것으로 적고, 비활성화는 앞의 것을 거둔다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const { coachCommand } = await import('./coach-body')
  const { useUnseen } = await import('@/ui/unseen-password')
  const kept = () => useUnseen.getState().list.map(({ how }) => how)
  const run = async (action: CoachAction) => {
    server.current.next(ROUTES[action][0], () => success({ accountId: 'a1', temporaryPassword: 'Aa1!fake-Value_not-Real-0001', temporaryUntil: '2027-01-13T10:05:00Z' }))
    const outcomes: Outcome<StaffIssued>[] = []
    tab.startCommand(coachCommand('c1', action, { coach: COACH, picked: MORE }), crypto.randomUUID(), (it) => outcomes.push(it))
    await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  }
  await run('save')
  expect(kept()).toEqual([])
  await run('reset')
  expect(kept()).toEqual(['reset'])
  await run('reactivate')
  expect(kept()).toEqual(['reactivated'])
  await run('deactivate')
  expect(kept()).toEqual([])
})

for (const [action, sentAt] of [['save', 6], ...(['reset', 'deactivate', 'reactivate'] as const).flatMap((it) => [[it, 6], [it, 7], [it, 8]] as const)] as const) {
  // 방금 끝난 것은 버전 7로 보냈다. 같은 버전으로 보낸 것도 이제 처리될 수 없고, 뒤의 버전은 아직 처리될 수 있다.
  const drops = action !== 'save' && sentAt <= 7
  test(`${action}: 결과를 모르던 버전 ${sentAt}의 초기화, 재활성화, 비활성화를 ${drops ? '버린다' : '버리지 않는다'}`, async () => {
    const tab = await openSignedInTab(server.current, HEAD)
    const { coachCommand } = await import('./coach-body')
    const { createCoach } = await import('./staff-queries')
    const of = (action: CoachAction, version: number, accountId = 'a1') =>
      coachCommand('c1', action, { coach: { ...COACH, version, accountId }, picked: MORE })
    const lost = {
      reset: of('reset', sentAt),
      reactivate: of('reactivate', sentAt),
      deactivate: of('deactivate', sentAt),
      other: of('reset', 6, 'a2'),
      save: of('save', 6),
      // 생성은 버전이 없다. 그 아이디의 계정이 이미 있으므로 늘 버린다.
      issue: createCoach('c1', COACH.loginId, []),
    }
    for (const [requestId, command] of Object.entries(lost)) {
      server.current.next(ROUTES.save[0], lostReply)
      server.current.next(ASK, () => success({ state: 'UNKNOWN' }))
      tab.startCommand({ ...command, send: of('save', 1).send }, requestId, () => {})
      const phase = () => tab.useCommands.getState().entries.find((it) => it.requestId === requestId)?.phase
      await vi.waitFor(() => expect(phase()).toBe('unknown'))
    }
    // 끝난 것을 안 때 부르는 것이다.
    of(action, 7).forget?.()
    const left = tab.useCommands.getState().entries.map(({ requestId }) => requestId)
    expect(left).toEqual(drops ? ['other', 'save'] : Object.keys(lost).filter((it) => action === 'save' || it !== 'issue'))
  })
}

test('사유는 앱 관리자에게만 받고, 재활성화는 권한 조합이 달라진 때만 받는다', () => {
  for (const action of ['save', 'reset', 'deactivate', 'reactivate'] as const) {
    expect(needsReason(action, false, COACH, MORE), action).toBe(false)
    expect(needsReason(action, true, COACH, MORE), action).toBe(true)
    // 바꿨다가 되돌렸거나 차례만 다르다.
    expect(needsReason(action, true, COACH, SAME), action).toBe(action !== 'reactivate')
  }
})

test('차례가 달라도 같은 조합이고, 달라진 업무는 이름으로 가른다', () => {
  expect(isSamePick(COACH.permissions, SAME)).toBe(true)
  expect(isSamePick(COACH.permissions, MORE)).toBe(false)
  expect(isSamePick([], [])).toBe(true)
  expect(permissionChanges(COACH.permissions, ['schedule_read', 'notice_read'])).toEqual({
    added: ['공지 조회'],
    removed: ['수업 참석자 명단 조회'],
  })
})

test('결과를 모르던 것을 버리면 같은 코치의 같은 동작만 다시 할 수 있다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const { coachCommand } = await import('./coach-body')
  const { dropUnknown } = await import('@/command/command-store')
  for (const action of ['reset', 'deactivate'] as const) {
    server.current.next(ROUTES[action][0], lostReply)
    server.current.next(ASK, lostReply)
    tab.startCommand(coachCommand('c1', action, { coach: COACH, picked: MORE }), crypto.randomUUID(), () => {})
    await vi.waitFor(() => expect(tab.useCommands.getState().entries.at(-1)?.phase).toBe('unknown'), 5_000)
  }
  dropUnknown({ operation: 'reset_coach', centerId: 'c1', input: { accountId: 'a1' } })
  expect(tab.useCommands.getState().entries.map(({ command }) => command.operation)).toEqual(['deactivate_coach'])
})
