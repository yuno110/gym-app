import { expect, test, vi } from 'vitest'
import type { StaffIssued } from '../../../../../contracts/generated/admin/types.gen.js'
import type { Command, Outcome } from '@/command/run-command'
import { APP_ADMIN, lostReply, success } from '@/session/fake-server'
import { openSignedInTab, setupFakeServer } from '@/session/test-tab'
import type { HeadAccount } from './accounts-queries'

const server = setupFakeServer()
const R = '11111111-1111-4111-8111-111111111111'
const ASK = 'POST /api/v1/command-results/query'
const ISSUE = 'POST /platform/centers/c6/head'
const RESET = 'POST /platform/accounts/a6/reset'
const PASSWORD = 'Aa1!fake-Value_not-Real-0001'
const HEAD: HeadAccount = { accountId: 'a6', loginId: 'example-head-c6', role: 'head', centerId: 'c6', version: 3 }
const ISSUED_ONCE = () => success({ accountId: 'a6', temporaryPassword: PASSWORD, temporaryUntil: '2027-01-13T10:05:00Z' })
const bodyOf = (route: string) => JSON.parse(server.current.calls.find((call) => call.route === route)!.body!) as object

async function open() {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  const queries = await import('./accounts-queries')
  const { useUnseen } = await import('@/ui/unseen-password')
  const press = (command: Command<StaffIssued>, requestId: string = R) => {
    const outcomes: Outcome<StaffIssued>[] = []
    tab.startCommand(command, requestId, (it) => outcomes.push(it))
    return outcomes
  }
  return { tab, ...queries, press, unseen: () => useUnseen.getState().list }
}

test('생성은 원 센터와 다듬은 아이디로 묻고, 사유와 만든 뒤의 값은 보내지 않는다', async () => {
  const { issueHeadOf, press, unseen } = await open()
  server.current.next(ISSUE, lostReply)
  server.current.next(ASK, () => success({ state: 'DONE', result: { accountId: 'a6' } }))
  const outcomes = press(issueHeadOf('c6', '  Example-Head-C6 '))
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'done', result: { accountId: 'a6' }, confirmed: 'x8' }]))
  expect(bodyOf(ISSUE)).toEqual({ loginId: 'example-head-c6', requestId: R })
  expect(bodyOf(ASK)).toEqual({ operation: 'issue_head', centerId: 'c6', input: { loginId: 'example-head-c6' }, requestId: R })
  // 코치의 센터 화면에는 나오지 않게 센터를 적지 않는다.
  expect(unseen()).toEqual([{ by: APP_ADMIN.accountId, centerId: null, loginId: 'example-head-c6', how: 'issued' }])
})

test('초기화는 읽은 버전과 사유를 보내고, 물을 때는 센터 없이 계정까지 같은 값이다', async () => {
  const { resetHeadOf, press, unseen } = await open()
  server.current.next(RESET, lostReply)
  server.current.next(ASK, () => success({ state: 'DONE', result: { accountId: 'a6' } }))
  const outcomes = press(resetHeadOf(HEAD, '잊었어요'))
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  const sent = { expectedVersion: 3, reason: '잊었어요' }
  expect(bodyOf(RESET)).toEqual({ ...sent, requestId: R })
  expect(bodyOf(ASK)).toEqual({ operation: 'reset_head', centerId: null, input: { accountId: 'a6', ...sent }, requestId: R })
  expect(unseen()).toMatchObject([{ centerId: null, how: 'reset' }])
})

for (const [sentAt, drops] of [[2, true], [3, true], [4, false]] as const) {
  test(`초기화가 끝나면 결과를 모르던 버전 ${sentAt}의 초기화를 ${drops ? '버린다' : '버리지 않는다'}`, async () => {
    const { tab, resetHeadOf, press } = await open()
    for (const [requestId, account] of [['same', { ...HEAD, version: sentAt }], ['other', { ...HEAD, accountId: 'a7', version: 1 }]] as const) {
      server.current.next(`POST /platform/accounts/${account.accountId}/reset`, lostReply)
      server.current.next(ASK, () => success({ state: 'UNKNOWN' }))
      press(resetHeadOf(account, '잊었어요'), requestId)
      await vi.waitFor(() => expect(tab.useCommands.getState().entries.find((it) => it.requestId === requestId)?.phase).toBe('unknown'))
    }
    // 끝난 것을 안 때 부르는 것이다.
    resetHeadOf(HEAD, '잊었어요').forget?.()
    expect(tab.useCommands.getState().entries.map(({ requestId }) => requestId)).toEqual(drops ? ['other'] : ['same', 'other'])
  })
}

test('임시 비밀번호는 누른 화면에만 가고, 떠났으면 아이디만 남는다', async () => {
  const { tab, issueHeadOf, resetHeadOf, press, unseen } = await open()
  const { useToast } = await import('@/ui/show-toast')
  const { queryClient } = await import('@/lib/query')
  const kept = () =>
    JSON.stringify([tab.useCommands.getState(), useToast.getState(), unseen(), queryClient.getQueryCache().getAll().map(({ state }) => state)])
  server.current.next(ISSUE, ISSUED_ONCE)
  const outcomes = press(issueHeadOf('c6', HEAD.loginId))
  await vi.waitFor(() => expect(outcomes).toMatchObject([{ kind: 'done', result: { temporaryPassword: PASSWORD } }]))
  expect(kept()).not.toContain(PASSWORD)

  const held = server.current.hold(RESET)
  server.current.next(RESET, ISSUED_ONCE)
  const late = press(resetHeadOf(HEAD, '잊었어요'), 'late')
  await held.arrived
  tab.leaveCommand('late')
  held.release()
  await vi.waitFor(() => expect(unseen()).toMatchObject([{ loginId: HEAD.loginId, how: 'reset' }]))
  expect(late).toEqual([])
  expect(kept()).not.toContain(PASSWORD)
})
