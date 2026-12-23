import type { BrowserContext, Route } from '@playwright/test'
import type {
  Access,
  AccessSuccess,
  AdminCentersSuccess,
  EmptySuccess,
  FailureSessionInvalid,
  IdentitySuccess,
} from '../../../contracts/generated/admin/types.gen.js'

const EXPIRED: FailureSessionInvalid = {
  ok: false,
  data: null,
  error: { code: 'SESSION_INVALID', retryable: false },
}

/**
 * 한 브라우저의 모든 탭이 함께 쓰는 가짜 로그인 서버. 세션 하나만 다룬다.
 * 갱신이 겹치면 진짜 서버처럼 이미 쓴 쿠키로 보고 세션을 없앤다.
 * 갱신해도 앞서 준 토큰은 진짜 서버처럼 만료될 때까지 받는다.
 */
export async function fakeAuth(context: BrowserContext) {
  const calls: string[] = []
  const holds = new Map<string, { arrive: () => void; released: Promise<void> }>()
  let serial = 0
  let alive = true
  const tokens = new Set<string>()
  let refreshing = false

  function issue(): Access {
    serial += 1
    const accessToken = `fake-token-${serial}`
    tokens.add(accessToken)
    return {
      accessToken,
      accountId: 'fake-account',
      expiresAt: 1_800_000_000,
      passwordChangeRequired: false,
      sessionId: 'fake-session',
    }
  }

  async function reply(route: Route, name: string) {
    if (name === 'refresh') {
      if (refreshing) alive = false
      refreshing = true
    }
    const hold = holds.get(name)
    if (hold) {
      holds.delete(name)
      hold.arrive()
      await hold.released
    }
    if (name === 'refresh') {
      refreshing = false
      if (!alive) return route.fulfill({ status: 401, json: EXPIRED })
      return route.fulfill({ json: { ok: true, data: issue(), error: null } satisfies AccessSuccess })
    }
    const token = route.request().headers().authorization?.replace('Bearer ', '') ?? ''
    if (!alive || !tokens.has(token)) return route.fulfill({ status: 401, json: EXPIRED })
    if (name === 'logout') {
      alive = false
      return route.fulfill({ json: { ok: true, data: {}, error: null } satisfies EmptySuccess })
    }
    if (name === 'me') {
      const data = { accountId: 'fake-account', loginId: 'fake-head', isAppAdmin: false }
      return route.fulfill({ json: { ok: true, data, error: null } satisfies IdentitySuccess })
    }
    return route.fulfill({ json: { ok: true, data: [], error: null } satisfies AdminCentersSuccess })
  }

  await context.route('**/api/v1/admin/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1)!
    calls.push(name)
    return reply(route, name)
  })

  return {
    calls,
    /** 지금까지 준 토큰을 모두 만료시킨다. */
    expireTokens() {
      tokens.clear()
    },
    /** 다음 요청 하나를 붙들어 둔다. */
    hold(name: string) {
      let release = () => {}
      const released = new Promise<void>((resolve) => (release = resolve))
      const arrived = new Promise<void>((arrive) => holds.set(name, { arrive, released }))
      return { arrived, release }
    },
  }
}
