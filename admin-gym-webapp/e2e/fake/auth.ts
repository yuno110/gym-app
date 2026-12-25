import type { BrowserContext, Route } from '@playwright/test'
import type {
  Access,
  AccessSuccess,
  AdminCreateHoldError,
  AdminClassListSuccess,
  AdminCentersSuccess,
  AdminInitialPasswordError,
  AdminLoginError,
  AdminOtpEnrollError,
  AdminOtpVerifyError,
  AdminPasswordError,
  Center,
  ClassTypesSuccess,
  EmptySuccess,
  GetCenterAnnouncementError,
  Identity,
  IdentitySuccess,
  ListStaffCentersError,
  LoginStepSuccess,
  MemberListSuccess,
  OtpChallenge,
  OtpEnrollmentSuccess,
  PendingCountSuccess,
  StaffCenters,
  StaffCentersSuccess,
  TodaySummarySuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { staffCenter } from './centers'
import { FAKE_QR_PNG } from './qr'

type FailureBody =
  | AdminLoginError
  | ListStaffCentersError
  | AdminOtpEnrollError
  | AdminOtpVerifyError
  | AdminInitialPasswordError
  | AdminPasswordError
  | GetCenterAnnouncementError
  | AdminCreateHoldError
export type Code = FailureBody['error']['code']

type Answer = (route: Route) => Promise<void>
/** login은 비밀번호가 맞은 뒤의 갈래다. 직원의 일반과 임시 비밀번호, 앱 관리자의 첫 등록과 번호 확인. */
export type Account = Identity & { centers: Center[]; login: 'access' | 'temporary' | OtpChallenge['step'] }

export function center(role: Center['role'], permissions: Center['permissions'] = [], centerId = 'c1'): Center {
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

const staff = (name: string, centers: Center[]): Account => ({
  accountId: `account-${name}`,
  loginId: `example-${name}`,
  isAppAdmin: false,
  centers,
  login: 'access',
})

export const HEAD = staff('head', [center('head')])
export const COACH = staff('coach', [center('coach', ['schedule_read'])])
export const COACH_WITHOUT_SCHEDULE = staff('coach', [center('coach', ['member_read'])])
export const NO_CENTER = staff('none', [])
export const TWO_CENTERS = staff('two', [center('head'), center('head', [], 'c2')])
export const TEMPORARY: Account = { ...HEAD, login: 'temporary' }
export const APP_ADMIN: Account = {
  accountId: 'account-admin',
  loginId: 'example-admin',
  isAppAdmin: true,
  centers: [],
  login: 'verify',
}
export const NEW_APP_ADMIN: Account = { ...APP_ADMIN, login: 'enroll' }

/** 서버가 약속된 봉투로 거절한다. */
export function reject(status: number, code: Code, headers?: Record<string, string>): Answer {
  const json = { ok: false, data: null, error: { code, retryable: status === 429 || status === 503 } }
  return (route) => route.fulfill({ status, headers, json: json as FailureBody })
}

/** 서버가 약속된 봉투로 답한다. T는 생성 타입의 성공 봉투다: succeed<MembersSuccess>([...]) */
export const succeed =
  <T extends { data: unknown }>(data: T['data']): Answer =>
  (route) =>
    route.fulfill({ json: { ok: true, data, error: null } })

/** 응답 없이 끊긴다. */
export const disconnect: Answer = (route) => route.abort('connectionreset')

/** 우리 서버의 봉투가 아닌 응답 */
export const notOurs: Answer = (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<p>502</p>' })

/**
 * 한 브라우저의 모든 탭이 함께 쓰는 가짜 로그인 서버. 세션 하나만 다룬다.
 * 요청의 이름은 경로의 마지막 조각이다. 다른 것과 겹치는 둘만 따로 부른다. 앱 관리자의 센터 목록은 platformCenters,
 * 변경의 결과를 묻는 호출(X8)은 commandResult다. 바꾸는 요청에는 always나 next로 답을 정한다.
 * 갱신이 겹치면 진짜 서버처럼 이미 쓴 쿠키로 보고 세션을 없앤다.
 * 갱신해도 앞서 준 토큰은 진짜 서버처럼 만료될 때까지 받는다.
 * 회원 목록과 기간의 수업, 대시보드의 오늘 현황은 따로 정하지 않으면 비어 있다. 다른 업무의 화면을 지나가는 시험이 그 자료까지 알 필요가 없다.
 * 등록 신청의 대기 건수는 센터에 들어갈 때마다 틀이 묻는다. 0건이라고 답하고 requests에 넣지 않으며 pendingCounts로만 센다.
 * 그 밖에 답을 정하지 않은 이름은 500으로 거절하고 unknown에 적는다. test.ts가 시험 끝에 비었는지 본다.
 */
export async function fakeAuth(context: BrowserContext) {
  const requests: { name: string; body: unknown; adminHeader?: string; withToken: boolean }[] = []
  const holds = new Map<string, { arrive: () => void; released: Promise<void> }>()
  const planned = new Map<string, Answer[]>()
  const usual = new Map<string, Answer>()
  const tokens = new Set<string>()
  const unknown: string[] = []
  let account: Account = HEAD
  let staffCenters: StaffCenters = [staffCenter('c1'), staffCenter('c2')]
  let alive = false
  let refreshing = false
  let serial = 0
  let pendingCounts = 0

  function issue(): Access {
    serial += 1
    const accessToken = `fake-token-${serial}`
    tokens.add(accessToken)
    return {
      accessToken,
      accountId: account.accountId,
      expiresAt: 1_800_000_000,
      passwordChangeRequired: account.login === 'temporary',
      sessionId: 'fake-session',
    }
  }

  function answer(route: Route, name: string, centerId?: string) {
    const ok = <T extends { data: unknown }>(data: T['data']) => succeed<T>(data)(route)
    const expired = reject(401, 'SESSION_INVALID')

    switch (name) {
      case 'refresh':
        if (!alive || account.login === 'temporary') return expired(route)
        return ok<AccessSuccess>(issue())
      case 'login': {
        const { login } = account
        if (login === 'enroll' || login === 'verify') {
          return ok<LoginStepSuccess>({
            step: login,
            challengeId: 'fake-challenge',
            expiresAt: '2027-01-12T10:05:00Z',
          })
        }
        alive = true
        return ok<LoginStepSuccess>(issue())
      }
      case 'enrollment':
        return ok<OtpEnrollmentSuccess>({ qrPng: FAKE_QR_PNG, expiresAt: '2027-01-12T10:05:00Z' })
      case 'verify':
        alive = true
        return ok<AccessSuccess>(issue())
    }

    const token = route.request().headers().authorization?.replace('Bearer ', '') ?? ''
    if (!alive || !tokens.has(token)) return expired(route)
    const given = usual.get(name)
    if (given) return given(route)
    switch (name) {
      case 'logout':
      case 'initial-password':
        alive = false
        return ok<EmptySuccess>({})
      case 'me': {
        const { accountId, loginId, isAppAdmin } = account
        return ok<IdentitySuccess>({ accountId, loginId, isAppAdmin })
      }
      case 'platformCenters':
        return account.isAppAdmin
          ? ok<StaffCentersSuccess>(staffCenters)
          : reject(403, 'ACCESS_DENIED')(route)
      case 'class-types':
        // 어느 요청의 응답인지 알 수 있게 센터와 차례를 이름에 넣는다.
        serial += 1
        return ok<ClassTypesSuccess>([
          { classTypeId: `type-${serial}`, name: `${centerId}의 응답 ${serial}`, createdAt: '2027-01-10T10:00:00Z' },
        ])
      case 'centers':
        return ok<AdminCentersSuccess>(account.centers)
      case 'query':
        return ok<MemberListSuccess>([])
      case 'pending-count':
        return ok<PendingCountSuccess>({ count: 0 })
      case 'today':
        return ok<TodaySummarySuccess>({
          today: '2027-01-12',
          asOf: '2027-01-12T19:20:00+09:00',
          classes: { total: 0, hidden: 0, cancelled: 0 },
          bookings: { confirmed: 0, waiting: 0 },
          attendance: { target: 0, present: 0, absent: 0, unchecked: 0 },
        })
      case 'classes': {
        // 물은 첫날을 오늘이라고 한다. 처음 여는 일정이 PC의 오늘을 물으므로 날짜를 바꿔 다시 읽지 않는다.
        const today = new URL(route.request().url()).searchParams.get('fromDate')
        if (today) return ok<AdminClassListSuccess>({ today, asOf: new Date().toISOString(), classes: [] })
      }
    }
    const { pathname, search } = new URL(route.request().url())
    unknown.push(`${route.request().method()} ${pathname}${search}`)
    return reject(500, 'INTERNAL_ERROR')(route)
  }

  await context.route(/\/api\/v1\/(admin|command-results)\//, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const name = pathname.endsWith('/platform/centers')
      ? 'platformCenters'
      : pathname.endsWith('/command-results/query')
        ? 'commandResult'
        : pathname.split('/').at(-1)!
    const centerId = /\/centers\/([^/]+)\//.exec(pathname)?.[1]
    const headers = request.headers()
    if (name === 'pending-count') pendingCounts += 1
    else {
      requests.push({
        name,
        body: request.postDataJSON(),
        adminHeader: headers['x-admin-request'],
        withToken: 'authorization' in headers,
      })
    }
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
    if (name === 'refresh') refreshing = false
    return (planned.get(name)?.shift() ?? ((it: Route) => answer(it, name, centerId)))(route)
  })

  return {
    requests,
    /** 답을 정하지 않은 요청. always나 next로 정해야 한다. */
    unknown,
    calls: () => requests.map(({ name }) => name),
    /** 이 이름으로 온 요청의 본문 */
    bodies: (name: string) => requests.filter((request) => request.name === name).map(({ body }) => body),
    /** 등록 신청의 대기 건수를 물은 횟수 */
    pendingCounts: () => pendingCounts,
    forget() {
      requests.length = 0
      pendingCounts = 0
    },
    /** 다음에 로그인할 계정 */
    use(next: Account) {
      account = next
    },
    /** 이 브라우저에 로그인이 남아 있다. */
    signIn(next: Account = HEAD) {
      account = next
      alive = true
    },
    /** 앱 관리자가 보는 전체 센터 */
    useCenters(next: StaffCenters) {
      staffCenters = next
    },
    endSession() {
      alive = false
    },
    /** 지금까지 준 토큰을 모두 만료시킨다. */
    expireTokens() {
      tokens.clear()
    },
    /** 로그인된 요청에 이 이름은 늘 이렇게 답한다. 화면마다의 조회는 이것으로 자기 가짜 자료를 준다. */
    always(name: string, answer: Answer) {
      usual.set(name, answer)
    },
    /** 이 이름의 다음 응답을 차례로 바꾼다. */
    next(name: string, ...answers: Answer[]) {
      planned.set(name, [...(planned.get(name) ?? []), ...answers])
    },
    /** 다음 요청 하나를 붙들어 둔다. */
    hold(name: string) {
      let release = () => {}
      const released = new Promise<void>((resolve) => (release = resolve))
      const arrived = new Promise<void>((arrive) => holds.set(name, { arrive, released }))
      return {
        /** 요청이 오기를 기다린다. 오지 않으면 시험의 제한 시간까지 멈추지 않고 5초 뒤에 까닭을 알린다. */
        get arrived() {
          return arrivesInTime(name, arrived)
        },
        release,
      }
    },
  }
}

async function arrivesInTime(name: string, arrived: Promise<void>) {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`붙들어 둔 요청 ${name}이 5초 안에 오지 않았다`)), 5_000)
  })
  await Promise.race([arrived, late]).finally(() => clearTimeout(timer))
}

export type FakeAuth = Awaited<ReturnType<typeof fakeAuth>>
