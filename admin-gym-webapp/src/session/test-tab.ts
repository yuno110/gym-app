import { afterEach, beforeEach, expect, vi } from 'vitest'
import { createFakeServer, HEAD, PASSWORD, type Account, type FakeServer } from './fake-server'

/** 앱 모듈을 새로 불러온다. 두 번 부르면 서로 다른 변수를 가진 두 탭이 된다. 잠금과 쿠키는 함께 쓴다. */
export async function openTab() {
  vi.resetModules()
  const [client, queries, selection, send, session, refresh, lock, mark, logout, entry, query, commands, sdk] = await Promise.all([
    import('@/api/client'),
    import('@/api/queries'),
    import('@/access/center-selection'),
    import('@/api/send'),
    import('./session'),
    import('./refresh'),
    import('./cookie-lock'),
    import('./login-mark'),
    import('./logout'),
    import('./entry'),
    import('@/lib/query'),
    import('@/command/command-store'),
    import('../../../contracts/generated/admin/sdk.gen.js'),
  ])
  return {
    ...client,
    ...queries,
    ...selection,
    ...send,
    ...session,
    ...refresh,
    ...lock,
    ...mark,
    ...logout,
    ...entry,
    ...query,
    ...commands,
    sdk,
    view: () => session.useSession.getState().view,
    sessionNo: () => session.useSession.getState().sessionNo,
    /** 화면의 조회를 대신하는 호출 */
    read: () => client.callApi((options) => sdk.listStaffCenters(options)),
    /** 센터 화면의 조회를 대신하는 호출 */
    readCenter: (centerId: string) =>
      client.callApi((options) => sdk.listClassTypes({ ...options, path: { centerId } }), { dropOnCenterChange: true }),
  }
}

/** 로그인 화면에서 비밀번호로 로그인하는 탭. 누구인지는 가짜 서버의 loginAs가 정한다. */
export async function logIn(tab: Tab) {
  const reply = await tab.sendLogin(({ signal, keepalive }) =>
    tab.sdk.adminLogin({ signal, keepalive, headers: tab.ADMIN_REQUEST, body: { loginId: HEAD.loginId, password: PASSWORD } }),
  )
  if (reply.kind === 'success' && !('step' in reply.data)) await tab.enterSession(reply.data)
  return reply
}

export type Tab = Awaited<ReturnType<typeof openTab>>

/** 로그인해 첫 화면까지 간 탭. 그때까지의 호출 기록은 지운다. */
export async function openSignedInTab(server: FakeServer, account: Account): Promise<Tab> {
  const tab = await openTab()
  await tab.enterSession(server.signIn(account))
  server.calls.length = 0
  return tab
}

/** 시험마다 새 가짜 서버를 켠다. 끝나면 콘솔에 아무것도 찍히지 않았고 잠금이 남지 않았는지 본다. */
export function setupFakeServer(): { current: FakeServer } {
  const holder = {} as { current: FakeServer }
  const methods = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table'] as const

  beforeEach(() => {
    holder.current = createFakeServer()
    vi.stubGlobal('fetch', holder.current.fetch)
    for (const method of methods) vi.spyOn(console, method)
  })

  afterEach(async () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    const printed = methods.flatMap((method) => vi.mocked(console[method]).mock.calls)
    vi.restoreAllMocks()
    expect(printed).toEqual([])
    expect(await navigator.locks.query()).toEqual({ held: [], pending: [] })
  })
  return holder
}
