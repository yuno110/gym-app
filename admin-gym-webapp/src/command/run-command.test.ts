import { expect, test, vi } from 'vitest'
import { APP_ADMIN, disconnected, failure, HEAD, lostReply, OTHER, success, unavailable } from '@/session/fake-server'
import { logIn, openSignedInTab, openTab, setupFakeServer, type Tab } from '@/session/test-tab'
import { commandKey } from './command-target'
import type { Command, Outcome } from './run-command'

const SAVE = 'POST /centers/c1/class-types'
const ASK = 'POST /api/v1/command-results/query'
const REFRESH = 'POST /auth/refresh'
const R = '11111111-1111-4111-8111-111111111111'
const server = setupFakeServer()

type Made = { classTypeId: string }

const createType = (tab: Tab, name = '요가', confirm: 'x8' | 'reread' = 'x8', centerId = 'c1'): Command<Made> => ({
  operation: 'create_class_type',
  centerId,
  input: { name },
  confirm,
  rereads: ['classTypes'],
  label: { name, done: '수업 종류를 만들었어요' },
  send: (options, requestId) =>
    tab.sdk.createClassType({ ...options, path: { centerId }, body: { name, requestId } }),
})

/** 변경을 누르고 화면이 받은 결과를 차례로 적는다. */
function press(tab: Tab, command = createType(tab), requestId = R) {
  const outcomes: Outcome<Made>[] = []
  const started = tab.startCommand(command, requestId, (outcome) => outcomes.push(outcome))
  return { outcomes, started }
}

const made = () => success({ classTypeId: 'made' })
const done = () => success({ state: 'DONE', result: { classTypeId: 'made' } })
const notFound = () => success({ state: 'UNKNOWN' })
const phases = (tab: Tab) => tab.useCommands.getState().entries.map(({ phase }) => phase)
const bodies = (route: string) =>
  server.current.calls.filter((call) => call.route === route).map(({ body }) => JSON.parse(body) as unknown)

/** 다시 보내기까지 기다리는 시간만 흘려보낸다. 요청의 시간 제한도 같은 시계로 간다. */
const useClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
/** 시계를 움직이지 않고, 이미 온 응답의 처리가 끝날 때까지 기다린다. */
const flush = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
async function settled() {
  for (let round = 0; round < 10; round += 1) await flush()
}
async function pass(ms: number) {
  await settled()
  vi.advanceTimersByTime(ms)
  await settled()
}

test('성공하면 받은 값으로 끝나고 남는 것이 없다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, made)
  const { outcomes } = press(tab)
  expect(phases(tab)).toEqual(['running'])
  await vi.waitFor(() =>
    expect(outcomes).toEqual([{ kind: 'done', result: { classTypeId: 'made' }, confirmed: 'response' }]),
  )
  expect(phases(tab)).toEqual([])
  expect(server.current.routes()).toEqual([SAVE])
})

test('연달아 시작해도 요청은 한 번이고 R은 하나다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(SAVE)
  expect(press(tab).started).toBe(true)
  // 다른 R로 눌러도 같은 대상의 같은 동작이면 나가지 않는다.
  expect(press(tab, createType(tab, ' 요가 '), 'other-request').started).toBe(false)
  await held.arrived
  held.release()
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  expect(bodies(SAVE)).toEqual([{ name: '요가', requestId: R }])
})

test('503이면 1초, 2초 뒤 같은 R과 입력으로 두 번까지만 다시 보내고, 세 번째도 503이면 효과가 없다고 알린다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  for (let count = 0; count < 3; count += 1) server.current.next(SAVE, unavailable)
  const { outcomes } = press(tab)
  await pass(999)
  expect(bodies(SAVE)).toHaveLength(1)
  await pass(1)
  expect(bodies(SAVE)).toHaveLength(2)
  await pass(1_999)
  expect(bodies(SAVE)).toHaveLength(2)
  expect(outcomes).toEqual([])
  await pass(1)
  expect(outcomes).toEqual([{ kind: 'busy' }])
  await pass(60_000)
  expect(bodies(SAVE)).toEqual(Array(3).fill({ name: '요가', requestId: R }))
  expect(server.current.routes()).not.toContain(ASK)
  // 효과가 없으므로 막아 두지 않는다. 다시 시도할 수 있다.
  expect(phases(tab)).toEqual([])
})

test.each([
  ['응답 없음', lostReply],
  ['처리 전에 끊김', disconnected],
  ['500', () => failure(500, 'INTERNAL_ERROR')],
  ['봉투가 아닌 응답', () => new Response('<p>502</p>', { status: 502 })],
])('%s이면 변경을 다시 보내지 않고 X8로 묻는다. DONE이면 완료다', async (_, responder) => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, responder)
  server.current.next(ASK, done)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'done', result: { classTypeId: 'made' }, confirmed: 'x8' }]))
  expect(server.current.routes()).toEqual([SAVE, ASK])
  // 원 요청에서 requestId와 최상위 centerId만 뺀 것이 input이다.
  expect(bodies(ASK)).toEqual([
    { operation: 'create_class_type', centerId: 'c1', input: { name: '요가' }, requestId: R },
  ])
  expect(phases(tab)).toEqual([])
})

test('503 뒤에 응답이 끊겨도 거기서 멈추고 X8로 묻는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, unavailable)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await pass(1_000)
  expect(outcomes).toEqual([{ kind: 'unknown' }])
  await pass(60_000)
  expect(server.current.routes()).toEqual([SAVE, SAVE, ASK])
})

test('X8이 UNKNOWN이면 결과 모름이고, 같은 대상은 같은 R로도 새 R로도 나가지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'unknown' }]))
  expect(phases(tab)).toEqual(['unknown'])
  server.current.calls.length = 0
  expect(press(tab).started).toBe(false)
  expect(press(tab, createType(tab), 'new-request').started).toBe(false)
  expect(server.current.calls).toEqual([])
})

test('결과 모름이 막는 것은 같은 대상의 같은 동작뿐이다. 이름을 바꾸거나 다른 센터면 나간다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  expect(press(tab, createType(tab, '필라테스'), 'r2').started).toBe(true)
  expect(press(tab, createType(tab, '요가', 'x8', 'c2'), 'r3').started).toBe(true)
  await vi.waitFor(() => expect(phases(tab)).toEqual(['unknown']))
})

test.each([
  [400, 'INVALID_INPUT'],
  [403, 'ACCESS_DENIED'],
  [409, 'REQUEST_CONFLICT'],
])('X8이 %i로 거절되면 거기서 멈추고 결과 모름이다. 원 변경의 실패로 보지 않는다', async (status, code) => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, () => failure(status, code))
  const { outcomes } = press(tab)
  await pass(60_000)
  expect(outcomes).toEqual([{ kind: 'unknown' }])
  expect(server.current.routes()).toEqual([SAVE, ASK])
})

test('X8이 503이거나 끊기면 변경은 두고 X8만 2초 간격으로 다섯 번까지 다시 묻는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, lostReply)
  for (const responder of [unavailable, disconnected, unavailable, disconnected, unavailable]) {
    server.current.next(ASK, responder)
  }
  server.current.next(ASK, done)
  const { outcomes } = press(tab)
  await settled()
  for (let asked = 1; asked <= 5; asked += 1) {
    expect(bodies(ASK)).toHaveLength(asked)
    expect(phases(tab)).toEqual(['running'])
    await pass(1_999)
    expect(bodies(ASK)).toHaveLength(asked)
    await pass(1)
  }
  expect(outcomes).toMatchObject([{ kind: 'done', confirmed: 'x8' }])
  expect(bodies(SAVE)).toHaveLength(1)
})

test('끝내 묻지 못하면 결과 모름이고, 네트워크가 돌아오면 한 번 더 물어 완료를 알린다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, lostReply)
  for (let count = 0; count < 7; count += 1) server.current.next(ASK, disconnected)
  const { outcomes } = press(tab)
  for (let count = 0; count < 6; count += 1) await pass(2_000)
  expect(outcomes).toMatchObject([{ kind: 'unknown' }])
  expect(bodies(ASK)).toHaveLength(6)
  await pass(60_000)
  expect(bodies(ASK)).toHaveLength(6)

  dispatchEvent(new Event('online'))
  await pass(60_000)
  expect(bodies(ASK)).toHaveLength(7)
  expect(phases(tab)).toEqual(['unknown'])

  server.current.next(ASK, done)
  dispatchEvent(new Event('online'))
  await settled()
  expect(outcomes.at(-1)).toMatchObject({ kind: 'done', confirmed: 'x8' })
  expect(phases(tab)).toEqual([])
  expect(bodies(SAVE)).toHaveLength(1)
})

test('마지막 X8이 가는 중에 네트워크가 돌아오면, 그 X8이 끊긴 뒤 한 번만 더 묻는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, lostReply)
  for (let count = 0; count < 5; count += 1) server.current.next(ASK, disconnected)
  let cut = () => {}
  server.current.next(ASK, () => new Promise((_, reject) => (cut = () => reject(new TypeError('Failed to fetch')))))
  const { outcomes } = press(tab)
  for (let count = 0; count < 5; count += 1) await pass(2_000)
  expect(bodies(ASK)).toHaveLength(6)
  dispatchEvent(new Event('online'))
  await settled()
  expect(bodies(ASK)).toHaveLength(6)
  server.current.next(ASK, disconnected)
  cut()
  await pass(60_000)
  expect(bodies(ASK)).toHaveLength(7)
  expect(outcomes).toMatchObject([{ kind: 'unknown' }])
  expect(phases(tab)).toEqual(['unknown'])
})

test('X8이 UNKNOWN이라고 답한 건은 네트워크가 돌아와도 다시 묻지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  dispatchEvent(new Event('online'))
  await settled()
  expect(bodies(ASK)).toHaveLength(1)
})

test('서버가 거절하면 코드를 알리고 다시 보내거나 묻지 않으며, 막아 두지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, () => failure(409, 'STATE_CHANGED'))
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'rejected', code: 'STATE_CHANGED' }]))
  expect(phases(tab)).toEqual([])
  expect(server.current.routes()).toEqual([SAVE])
})

test('401이면 갱신한 뒤 같은 R로 한 번 다시 보낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.expireTokens()
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toMatchObject([{ kind: 'done' }]))
  expect(server.current.routes()).toEqual([SAVE, REFRESH, SAVE])
  expect(bodies(SAVE)).toEqual(Array(2).fill({ name: '요가', requestId: R }))
})

test('401 뒤의 갱신이 실패하면 효과가 없는 503처럼 같은 R로 다시 보낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.expireTokens()
  server.current.next(REFRESH, disconnected)
  const { outcomes } = press(tab)
  await pass(1_000)
  expect(outcomes).toMatchObject([{ kind: 'done', confirmed: 'response' }])
  expect(server.current.routes()).toEqual([SAVE, REFRESH, SAVE, REFRESH, SAVE])
  expect(bodies(SAVE)).toEqual(Array(3).fill({ name: '요가', requestId: R }))
})

test('reread는 응답을 받지 못해도 X8을 부르지 않고 막아 두지도 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  const { outcomes } = press(tab, createType(tab, '요가', 'reread'))
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'unknown' }]))
  expect(server.current.routes()).toEqual([SAVE])
  expect(phases(tab)).toEqual([])
})

test.each([
  ['결과를 모르면', lostReply, 1],
  ['끝나면', made, 0],
  ['거절되면', () => failure(400, 'INVALID_INPUT'), 0],
] as const)('%s reread가 부르는 lost. 화면을 떠났어도 같다', async (_, answer, times) => {
  const tab = await openSignedInTab(server.current, HEAD)
  const lost = vi.fn()
  server.current.next(SAVE, answer)
  press(tab, { ...createType(tab, '요가', 'reread'), lost })
  tab.leaveCommand(R)
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  expect(lost).toHaveBeenCalledTimes(times)
})

test('reread는 처리하는 사이 로그아웃했다가 같은 계정으로 다시 로그인해도 X8을 부르지 않고 버린다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  server.current.next(SAVE, () => released.then(made))
  press(tab, createType(tab, '요가', 'reread'))
  await tab.logout()
  release()
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  await tab.enterSession(server.current.signIn(HEAD))
  await settled()
  expect(bodies(ASK)).toEqual([])
})

test('화면을 떠나면 처리와 결과 확인은 이어지고 화면에는 알리지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const held = server.current.hold(SAVE)
  const { outcomes } = press(tab)
  await held.arrived
  tab.leaveCommand(R)
  held.release()
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  expect(outcomes).toEqual([])
})

test.each([
  ['끝나면', made, notFound],
  ['결과를 모르면', lostReply, notFound],
])('%s 그 센터의 정한 조회만 낡은 것으로 만든다', async (_, save, answer) => {
  const tab = await openSignedInTab(server.current, HEAD)
  const key = (centerId: string, name: 'classTypes' | 'members') => tab.queryKeys.center(tab.sessionNo(), 0, centerId, name)
  const keys = [key('c1', 'classTypes'), key('c1', 'members'), key('c2', 'classTypes')]
  for (const it of keys) tab.queryClient.setQueryData(it, ['앞서 읽은 것'])
  server.current.next(SAVE, save)
  server.current.next(ASK, answer)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  expect(keys.map((it) => tab.queryClient.getQueryState(it)?.isInvalidated)).toEqual([true, false, false])
})

test('센터를 바꾼 뒤에도 X8은 원래 센터로 가고, 결과를 새 센터의 화면에 알리지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  const held = server.current.hold(ASK)
  const { outcomes } = press(tab)
  tab.chooseCenter({ centerId: 'c2', name: '다른 센터', centerStatus: 'active' })
  await held.arrived
  expect(bodies(ASK)).toMatchObject([{ centerId: 'c1', requestId: R }])
  held.release()
  await vi.waitFor(() => expect(phases(tab)).toEqual(['unknown']))
  expect(outcomes).toEqual([])
})

test('로그아웃한 뒤 온 성공은 버리지 않고 들고 있다가, 같은 계정으로 다시 로그인하면 X8로 한 번 확인한다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  server.current.next(SAVE, () => released.then(made))
  const { outcomes } = press(tab)
  await tab.logout()
  release()
  await settled()
  expect(phases(tab)).toEqual(['running'])
  expect(bodies(ASK)).toEqual([])

  server.current.next(ASK, done)
  await tab.enterSession(server.current.signIn(HEAD))
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  expect(bodies(ASK)).toEqual([
    { operation: 'create_class_type', centerId: 'c1', input: { name: '요가' }, requestId: R },
  ])
  expect(outcomes).toEqual([])
  expect(bodies(SAVE)).toHaveLength(1)
})

test('다시 로그인했는데 아직 응답이 오지 않았으면, 온 뒤에 X8로 확인한다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  server.current.next(SAVE, () => released.then(made))
  press(tab)
  await tab.logout()
  await tab.enterSession(server.current.signIn(HEAD))
  await settled()
  // 서버가 처리하기 전에 물으면 UNKNOWN이 온다.
  expect(bodies(ASK)).toEqual([])
  server.current.next(ASK, done)
  release()
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  expect(bodies(ASK)).toHaveLength(1)
})

test('결과 모름인 건도 다시 로그인하면 X8로 한 번 확인하고, 그래도 모르면 계속 막는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  await tab.logout()
  server.current.next(ASK, notFound)
  await tab.enterSession(server.current.signIn(HEAD))
  await vi.waitFor(() => expect(bodies(ASK)).toHaveLength(2))
  await settled()
  expect(phases(tab)).toEqual(['unknown'])
  expect(bodies(ASK)).toHaveLength(2)
  expect(press(tab, createType(tab), 'r2').started).toBe(false)
})

test('다른 계정으로 로그인하면 남은 건을 버리고 묻지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  await tab.logout()
  await tab.enterSession(server.current.signIn(OTHER))
  await settled()
  expect(phases(tab)).toEqual([])
  await tab.logout()
  await tab.enterSession(server.current.signIn(HEAD))
  await settled()
  expect(bodies(ASK)).toHaveLength(1)
})

test('503 뒤에 기다리는 사이 다른 계정이 로그인하면 그 계정의 토큰으로 보내지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, unavailable)
  press(tab)
  await settled()
  await tab.enterSession(server.current.signIn(OTHER))
  await pass(60_000)
  expect(bodies(SAVE)).toHaveLength(1)
  expect(server.current.routes()).not.toContain(ASK)
})

test('X8을 기다리는 사이 다른 계정이 로그인하면 그 계정으로 묻지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  useClock()
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, unavailable)
  press(tab)
  await settled()
  await tab.enterSession(server.current.signIn(OTHER))
  await pass(60_000)
  expect(bodies(ASK)).toHaveLength(1)
  expect(phases(tab)).toEqual([])
})

test('세션이 끝나 401로 거절된 변경은 효과가 없으므로 남겨 두지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.endSessions()
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' }))
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  await tab.enterSession(server.current.signIn(HEAD))
  await settled()
  expect(server.current.routes()).not.toContain(ASK)
  expect(outcomes).toEqual([])
})

test('저장하기 전에 다른 탭에서 다른 계정으로 로그인했으면 어느 계정으로도 보내지 않고 버린다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const other = await openTab()
  server.current.loginAs(OTHER)
  await logIn(other)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(tab.view()).toMatchObject({ phase: 'ready', loginId: OTHER.loginId }))
  await settled()
  expect(bodies(SAVE)).toEqual([])
  expect(server.current.routes()).not.toContain(ASK)
  expect(phases(tab)).toEqual([])
  expect(outcomes).toEqual([])
})

test('저장하기 전에 다른 탭에서 같은 계정으로 로그인했으면 갱신한 뒤 한 번 보낸다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const other = await openTab()
  await logIn(other)
  server.current.calls.length = 0
  server.current.next(SAVE, made)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toEqual([{ kind: 'done', result: { classTypeId: 'made' }, confirmed: 'response' }]))
  expect(server.current.routes()).toEqual([REFRESH, SAVE])
})

test('결과를 기다리는 사이 다른 탭에서 다른 계정으로 로그인하면, 다시 보내지도 그 계정으로 묻지도 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const other = await openTab()
  useClock()
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, unavailable)
  press(tab)
  await settled()
  server.current.loginAs(OTHER)
  await logIn(other)
  await pass(60_000)
  expect(bodies(SAVE)).toHaveLength(1)
  expect(bodies(ASK)).toHaveLength(1)
  expect(phases(tab)).toEqual([])
  expect(tab.view()).toMatchObject({ loginId: OTHER.loginId })
})

test('보내기 전의 갱신에서 로그인이 끝난 것을 알면, 보내지 않은 변경을 결과 모름으로 남기지 않는다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const other = await openTab()
  await logIn(other)
  await other.logout()
  press(tab)
  await vi.waitFor(() => expect(tab.view()).toEqual({ phase: 'signed-out', reason: 'expired' }))
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  await logIn(tab)
  await settled()
  expect(bodies(SAVE)).toEqual([])
  expect(server.current.routes()).not.toContain(ASK)
})

test('새로고침하면 사라진다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  server.current.next(SAVE, lostReply)
  server.current.next(ASK, notFound)
  const { outcomes } = press(tab)
  await vi.waitFor(() => expect(outcomes).toHaveLength(1))
  const reloaded = await openSignedInTab(server.current, HEAD)
  expect(phases(reloaded)).toEqual([])
})

test('차례를 기다리던 알림: 센터를 바꾸거나 로그아웃하면 보이지 않고, 센터 밖에서 하는 변경은 로그아웃만 본다', async () => {
  const tab = await openSignedInTab(server.current, HEAD)
  const { sameScope } = await import('./command-store')
  const inCenter = sameScope(createType(tab))
  const outside = sameScope({ operation: 'create_center', centerId: null, input: { name: '새 센터' } })
  // 앱 관리자가 센터 밖에서 하는 정지는 센터 ID가 있어도 고른 센터와 상관없다.
  const suspending = sameScope({ operation: 'suspend_center', centerId: 'c1', input: {} })
  expect([inCenter(), outside(), suspending()]).toEqual([true, true, true])
  tab.chooseCenter({ centerId: 'c2', name: '다른 센터', centerStatus: 'active' })
  expect([inCenter(), outside(), suspending()]).toEqual([false, true, true])
  await tab.logout()
  expect([outside(), suspending()]).toEqual([false, false])
})

const enter = (tab: Tab, centerId: string) =>
  tab.chooseCenter({ centerId, name: `가상 센터 ${centerId}`, centerStatus: 'active' })
const signInTo = async (tab: Tab, centerId: string, accountId = APP_ADMIN.accountId) => {
  await tab.enterSession(server.current.signIn({ ...APP_ADMIN, accountId }))
  enter(tab, centerId)
}

test.each<[string, (tab: Tab) => unknown, boolean]>([
  ['그대로 있으면 보인다', () => {}, true],
  ['다른 센터로 옮기면 버린다', (tab) => enter(tab, 'c2'), false],
  ['같은 계정이 다시 로그인해 다른 센터로 가면 버린다', (tab) => signInTo(tab, 'c2'), false],
  ['다른 계정이 로그인하면 같은 센터여도 버린다', (tab) => signInTo(tab, 'c1', 'account-other'), false],
  ['같은 계정이 다시 로그인해 같은 센터로 오면 보인다', (tab) => signInTo(tab, 'c1'), true],
])('차례를 기다리던 늦은 알림: %s', async (_, move, told) => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  const { showToast, useToast } = await import('@/ui/show-toast')
  const shown = () => useToast.getState().toast?.text
  enter(tab, 'c1')
  useClock()
  showToast('앞의 알림')
  // 누른 화면을 떠나 같은 대상을 보는 다른 화면에 있다.
  tab.watchTarget(commandKey(createType(tab)))
  server.current.next(SAVE, made)
  press(tab)
  tab.leaveCommand(R)
  await settled()
  expect(phases(tab)).toEqual([])
  expect(shown()).toBe('앞의 알림')

  await move(tab)
  await pass(4_000)
  expect(shown()).toBe(told ? '요가 · 수업 종류를 만들었어요' : undefined)
})

test.each<[string, (tab: Tab) => unknown, string | undefined]>([
  ['그대로 있으면 맡겨 두므로 따로 알리지 않는다', () => {}, undefined],
  ['센터를 나갔다 같은 센터로 돌아왔으면 알린다', (tab) => (enter(tab, 'c2'), enter(tab, 'c1')), '확인하지 못했어요'],
  ['같은 계정이 다시 로그인해 같은 센터로 왔으면 알린다', (tab) => signInTo(tab, 'c1'), '확인하지 못했어요'],
  ['다른 센터에 있으면 알리지 않는다', (tab) => enter(tab, 'c2'), undefined],
  ['다른 계정이면 알리지 않는다', (tab) => signInTo(tab, 'c1', 'account-other'), undefined],
])('막힘을 보는 동안 떠난 화면의 reread가 결과를 모르게 됨: %s', async (_, move, told) => {
  const tab = await openSignedInTab(server.current, APP_ADMIN)
  const { useToast } = await import('@/ui/show-toast')
  enter(tab, 'c1')
  const command = createType(tab, '요가', 'reread')
  tab.watchTarget(commandKey(command))
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  server.current.next(SAVE, () => released.then(disconnected))
  press(tab, { ...command, label: { ...command.label, unsure: '확인하지 못했어요' } })
  tab.leaveCommand(R)
  await move(tab)
  release()
  await vi.waitFor(() => expect(phases(tab)).toEqual([]))
  await settled()
  expect(useToast.getState().toast?.title).toBe(told)
})
