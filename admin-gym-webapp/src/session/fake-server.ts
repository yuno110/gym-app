import type { Access, Center, Identity } from '../../../contracts/generated/admin/types.gen.js'

/**
 * 로직 시험이 함께 쓰는 가짜 서버. 세션과 갱신 쿠키를 진짜 서버처럼 다룬다.
 * 이미 쓴 갱신 쿠키가 다시 오면 세션을 없애므로, 갱신이 겹치면 시험이 깨진다.
 * 앱 코드는 가져오지 않는다.
 */
export type Account = Identity & { centers: Center[]; restricted?: boolean }

type Reply = { response: Response; cookie?: string | null }
type Responder = (process: () => Reply) => Response | Promise<Response>
type Session = { account: Account; alive: boolean }
export type Call = {
  route: string
  auth: string | null
  admin: string | null
  credentials: RequestCredentials
  keepalive: boolean
  search: string
  body: string
}

export function center(centerId: string, role: Center['role'], permissions: Center['permissions'] = []): Center {
  return {
    adminId: `admin-${centerId}`,
    centerId,
    centerName: `가상 센터 ${centerId}`,
    centerStatus: 'active',
    permissions,
    role,
    statusVersion: 1,
    version: 1,
  }
}

export const HEAD: Account = {
  accountId: 'account-head',
  loginId: 'fake-head',
  isAppAdmin: false,
  centers: [center('c1', 'head')],
}
export const OTHER: Account = {
  accountId: 'account-other',
  loginId: 'fake-other',
  isAppAdmin: false,
  centers: [center('c2', 'head')],
}

export const APP_ADMIN: Account = {
  accountId: 'account-admin',
  loginId: 'fake-admin',
  isAppAdmin: true,
  centers: [],
}

export const PASSWORD = 'secret-password'
const API = '/api/v1/admin'

export function createFakeServer() {
  const calls: Call[] = []
  const planned = new Map<string, Responder[]>()
  const tokens = new Map<string, { session: Session; expired: boolean }>()
  const cookies = new Map<string, { session: Session; used: boolean }>()
  /** 브라우저가 가진 갱신 쿠키. 탭이 함께 쓴다. */
  let jar: string | null = null
  let loginAccount = HEAD
  let serial = 0

  function issue(session: Session): { access: Access; cookie: string | null } {
    serial += 1
    const accessToken = `secret-token-${serial}`
    tokens.set(accessToken, { session, expired: false })
    const restricted = session.account.restricted ?? false
    const cookie = restricted ? null : `secret-cookie-${serial}`
    if (cookie) cookies.set(cookie, { session, used: false })
    return {
      access: {
        accessToken,
        accountId: session.account.accountId,
        expiresAt: 1_800_000_000 + serial,
        passwordChangeRequired: restricted,
        sessionId: `session-${serial}`,
      },
      cookie,
    }
  }

  function refresh(): Reply {
    const found = jar === null ? undefined : cookies.get(jar)
    if (!found || found.used || !found.session.alive) {
      if (found) found.session.alive = false
      return { response: failure(401, 'SESSION_INVALID'), cookie: null }
    }
    found.used = true
    const { access, cookie } = issue(found.session)
    return { response: success(access), cookie }
  }

  function process(route: string, auth: string | null): Reply {
    if (route === 'POST /auth/refresh') return refresh()
    if (route === 'POST /auth/login') {
      const { access, cookie } = issue({ account: loginAccount, alive: true })
      return { response: success(access), cookie }
    }
    const token = tokens.get(auth?.replace('Bearer ', '') ?? '')
    if (!token || token.expired || !token.session.alive) {
      return { response: failure(401, 'SESSION_INVALID') }
    }
    const { centers, accountId, loginId, isAppAdmin } = token.session.account
    switch (route) {
      case 'POST /auth/logout':
        token.session.alive = false
        return { response: success({}), cookie: null }
      case 'GET /auth/me':
        return { response: success({ accountId, loginId, isAppAdmin }) }
      case 'GET /me/centers':
        return { response: success(centers) }
      default:
        return { response: success([]) }
    }
  }

  async function handle(input: RequestInfo | URL): Promise<Response> {
    const request = input as Request
    const url = new URL(request.url)
    const route = `${request.method} ${url.pathname.replace(API, '')}`
    const auth = request.headers.get('Authorization')
    const body = await request.clone().text()
    const { credentials, keepalive } = request
    calls.push({ route, auth, admin: request.headers.get('X-Admin-Request'), credentials, keepalive, search: url.search, body })

    let reply: Reply | undefined
    const processOnce = () => (reply ??= process(route, auth))
    const responder = planned.get(route)?.shift()
    const response = await (responder ? responder(processOnce) : processOnce().response)
    // 응답을 받은 때에만 브라우저의 쿠키가 바뀐다.
    if (reply?.cookie !== undefined) jar = reply.cookie
    return response
  }

  /** 끊긴 요청은 진짜 fetch처럼 바로 실패한다. */
  function fetch(input: RequestInfo | URL): Promise<Response> {
    const { signal } = input as Request
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    })
    return Promise.race([handle(input), aborted])
  }

  /** 이 호출의 다음 응답 하나를 바꾼다. process를 부르면 서버가 처리한 것이 된다. */
  function next(route: string, responder: Responder) {
    planned.set(route, [...(planned.get(route) ?? []), responder])
  }

  return {
    fetch,
    calls,
    next,
    routes: () => calls.map((call) => call.route),
    /** 다음 요청 하나를 붙들어 둔다. arrived는 요청이 온 때 끝나고, release를 불러야 응답이 간다. */
    hold(route: string) {
      let release = () => {}
      const released = new Promise<void>((resolve) => (release = resolve))
      const arrived = new Promise<void>((resolve) =>
        next(route, async (process) => {
          resolve()
          await released
          return process().response
        }),
      )
      return { arrived, release }
    },
    /** 이 브라우저에 이미 로그인된 세션을 만든다. 쿠키가 바뀌고 토큰을 돌려준다. */
    signIn(account: Account): Access {
      const { access, cookie } = issue({ account, alive: true })
      jar = cookie
      return access
    },
    loginAs(account: Account) {
      loginAccount = account
    },
    expireTokens() {
      for (const token of tokens.values()) token.expired = true
    },
    endSessions() {
      for (const { session } of tokens.values()) session.alive = false
    },
  }
}

export type FakeServer = ReturnType<typeof createFakeServer>

export function success(data: unknown): Response {
  return Response.json({ ok: true, data, error: null })
}

export function failure(status: number, code: string, headers?: HeadersInit): Response {
  const error = { code, retryable: status === 429 || status === 503 }
  return Response.json({ ok: false, data: null, error }, { status, headers })
}

export const unavailable = () => failure(503, 'TEMPORARILY_UNAVAILABLE')

/** 서버가 처리하기 전에 끊긴다. */
export const disconnected = () => Promise.reject(new TypeError('Failed to fetch'))

/** 서버는 처리했는데 응답만 잃는다. */
export const lostReply: Responder = (process) => {
  process()
  return disconnected()
}
