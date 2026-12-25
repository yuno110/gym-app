import { expect, test, vi } from 'vitest'
import type { StaffIssued } from '../../../../contracts/generated/admin/types.gen.js'
import type { Outcome } from '@/command/run-command'
import { HEAD, lostReply, OTHER, success } from '@/session/fake-server'
import { openSignedInTab, setupFakeServer, type Tab } from '@/session/test-tab'

const ISSUE = 'POST /centers/c1/coaches'
const ASK = 'POST /api/v1/command-results/query'
const R = '11111111-1111-4111-8111-111111111111'
// 지어낸 값이다.
const PASSWORD = 'Aa1!fake-Value_not-Real-0001'
const server = setupFakeServer()

const issued = () =>
  success({ accountId: 'made', temporaryPassword: PASSWORD, temporaryUntil: '2027-01-13T10:05:00Z' })
const foundLater = () => success({ state: 'DONE', result: { accountId: 'made' } })
const bodiesOf = (route: string) =>
  server.current.calls.filter((call) => call.route === route).map(({ body }) => JSON.parse(body) as unknown)

/** 화면이 onDone에서 하는 것까지 흉내 낸다. 화면이 받은 결과를 적어 준다. */
async function press(tab: Tab, loginId = ' Example-Coach-5 ') {
  const { createCoach } = await import('./staff-queries')
  const outcomes: Outcome<StaffIssued>[] = []
  tab.startCommand(createCoach('c1', loginId, ['notice_read']), R, (outcome) => outcomes.push(outcome))
  return outcomes
}

/** 알림을 보이는 훅은 화면이 있어야 하므로 저장소의 글자로 본다. */
async function everythingKept(tab: Tab) {
  const { queryClient } = await import('@/lib/query')
  const { useToast } = await import('@/ui/show-toast')
  return JSON.stringify([
    tab.useCommands.getState(),
    queryClient.getQueryCache().getAll().map(({ queryKey, state }) => [queryKey, state]),
    queryClient.getMutationCache().getAll().map(({ state }) => state),
    useToast.getState(),
    tab.useSession.getState(),
  ])
}

test('아이디를 다듬어 보내고, 결과를 물을 때도 같은 값으로 묻는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(ISSUE, lostReply)
  server.current.next(ASK, foundLater)
  const outcomes = await press(tab)
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'done', result: { accountId: 'made' }, confirmed: 'x8' }]))
  const input = { loginId: 'example-coach-5', permissions: ['notice_read'] }
  expect(bodiesOf(ISSUE)).toEqual([{ ...input, requestId: R }])
  expect(bodiesOf(ASK)).toEqual([{ operation: 'issue_coach', centerId: 'c1', input, requestId: R }])
})

test('임시 비밀번호는 누른 화면에만 가고 변경 저장소, 조회 캐시, 알림에 남지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(ISSUE, issued)
  const outcomes = await press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  expect(outcomes[0]).toMatchObject({ kind: 'done', result: { temporaryPassword: PASSWORD } })
  expect(await everythingKept(tab)).not.toContain(PASSWORD)
})

test('누른 화면을 떠났으면 임시 비밀번호는 어디에도 가지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const { useUnseen } = await import('@/ui/unseen-password')
  const held = server.current.hold(ISSUE)
  server.current.next(ISSUE, issued)
  const outcomes = await press(tab)
  await held.arrived
  tab.leaveCommand(R)
  held.release()
  await vi.waitFor(() => expect(tab.useCommands.getState().entries).toEqual([]))
  expect(outcomes).toEqual([])
  expect(await everythingKept(tab)).not.toContain(PASSWORD)
  // 만들어졌지만 비밀번호를 보이지 못했다는 것만 아이디로 남는다.
  expect(useUnseen.getState().list).toEqual([{ by: HEAD.accountId, centerId: 'c1', loginId: 'example-coach-5', how: 'issued' }])
})

test('보이지 못한 계정은 비밀번호를 보였거나 다른 계정이 로그인하면 없앤다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const { dropUnseen, keepUnseen, useUnseen } = await import('@/ui/unseen-password')
  const names = () => useUnseen.getState().list.map(({ loginId }) => loginId)
  const late = keepUnseen('c1', 'late', 'issued')
  keepUnseen('c1', 'one', 'issued')()
  keepUnseen('c1', 'one', 'issued')()
  keepUnseen('c2', 'one', 'issued')()
  expect(names()).toEqual(['one', 'one'])
  dropUnseen('c1', 'one')
  expect(useUnseen.getState().list).toEqual([{ by: HEAD.accountId, centerId: 'c2', loginId: 'one', how: 'issued' }])
  await tab.enterSession(server.current.signIn(OTHER))
  expect(names()).toEqual([])
  // 앞 계정이 누른 것을 늦게 알아도 지금 계정에 알리지 않는다.
  late()
  expect(names()).toEqual([])
})
