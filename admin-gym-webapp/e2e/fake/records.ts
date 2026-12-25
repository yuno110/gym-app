import type { Page } from '@playwright/test'
import type {
  ActivityHistory,
  ActivityHistorySuccess,
  LoginHistory,
  LoginHistorySuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'

// AW-04 로그인 및 활동 기록. 서버처럼 한국 날짜로 거르고 최신순으로 200건씩 준다. 자료는 모두 지어낸 것이다.

type LoginRow = LoginHistory[number]
type ActivityRow = ActivityHistory[number]
type Answer = Parameters<FakeAuth['always']>[1]

const MINUTE = 60_000
const koreanInstant = (time: string) => Date.parse(`${time.replace(' ', 'T')}:00+09:00`)

let serial = 0
const base = (time: string | number) => {
  serial += 1
  return { eventId: `record-${serial}`, occurredAt: new Date(typeof time === 'number' ? time : koreanInstant(time)).toISOString() }
}
export const login = (time: string | number, operation: LoginRow['operation'], outcome: LoginRow['outcome'] = 'success'): LoginRow => ({
  ...base(time),
  operation,
  outcome,
})
export const activity = (
  time: string | number,
  operation: ActivityRow['operation'],
  centerId: string | null = null,
  outcome: ActivityRow['outcome'] = 'success',
): ActivityRow => ({ ...base(time), operation, centerId, outcome })

export const LOGINS: LoginRow[] = [
  login('2027-01-12 19:03', 'login_otp'),
  login('2027-01-12 19:02', 'login_password'),
  login('2027-01-11 18:38', 'login_otp', 'failure'),
  login('2027-01-11 18:38', 'login_password'),
  login('2027-01-07 10:46', 'password_change'),
  login('2027-01-07 10:45', 'password_check', 'failure'),
  login('2027-01-06 00:00', 'logout'),
  // 처음 기간의 1분 앞이다.
  login('2027-01-05 23:59', 'login_password', 'failure'),
]
export const ACTIVITIES: ActivityRow[] = [
  activity('2027-01-12 19:16', 'list_staff_centers'),
  activity('2027-01-12 11:20', 'reset_coach', 'c1'),
  activity('2027-01-12 11:05', 'get_center_member', 'c1'),
  activity('2027-01-12 11:05', 'get_center_member', 'c1'),
  activity('2027-01-11 09:40', 'list_link_candidates', 'c3', 'failure'),
  activity('2027-01-06 14:01', 'create_center', null, 'failure'),
]

/** 1분씩 앞서는 줄. 처음 기간 안에 든다. */
export const many = (count: number) =>
  Array.from({ length: count }, (_, index) => activity(koreanInstant('2027-01-12 19:00') - index * MINUTE, 'list_admin_classes', 'c1'))

/** 두 기록의 조회. asked에는 보낸 조회 문자열이 온 차례대로 쌓인다. */
export function serveRecords(server: FakeAuth, { logins = LOGINS, activities = ACTIVITIES }: { logins?: LoginRow[]; activities?: ActivityRow[] } = {}) {
  const fake = {
    asked: { login: [] as string[], activity: [] as string[] },
    logins: [...logins],
    activities: [...activities],
    /** 이어 보기만 다르게 답할 때 준다. */
    next: null as Answer | null,
  }
  const answer = <T extends LoginRow | ActivityRow>(
    kind: 'login' | 'activity',
    rowsOf: () => T[],
    fits: (row: T, conditions: URLSearchParams) => boolean,
  ): Answer => (route) => {
    const { search, searchParams } = new URL(route.request().url())
    fake.asked[kind].push(search.slice(1))
    const [from, until] = ['fromDate', 'untilDate'].map((name) => Date.parse(`${searchParams.get(name)}T00:00:00+09:00`)) as [number, number]
    if (!(from < until) || [...searchParams.values()].includes('')) return reject(400, 'INVALID_INPUT')(route)
    const found = rowsOf().filter(
      (row) => Date.parse(row.occurredAt) >= from && Date.parse(row.occurredAt) < until && fits(row, searchParams),
    )
    const after = searchParams.get('beforeEventId')
    if (after !== null && fake.next) return fake.next(route)
    const place = after === null ? 0 : found.findIndex(({ eventId }) => eventId === after) + 1
    // 이어 볼 자리가 같은 조건에서 보이지 않는다.
    if (after !== null && place === 0) return reject(400, 'INVALID_INPUT')(route)
    return succeed<LoginHistorySuccess | ActivityHistorySuccess>(found.slice(place, place + 200) as LoginHistory & ActivityHistory)(route)
  }
  const same = (value: unknown, asked: string | null) => asked === null || value === asked
  server.always('login-history', answer('login', () => fake.logins, (row, asked) => same(row.outcome, asked.get('outcome'))))
  server.always(
    'activity-history',
    answer(
      'activity',
      () => fake.activities,
      (row, asked) => same(row.centerId, asked.get('centerId')) && same(row.operation, asked.get('operation')),
    ),
  )
  return fake
}

export const RECORDS = '/account/records'
/** 처음 기간의 조회 */
export const WEEK = 'fromDate=2027-01-06&untilDate=2027-01-13'

export function recordParts(page: Page) {
  const main = page.getByRole('main')
  const form = page.getByRole('form', { name: '기록 고르기' })
  const kinds = page.getByRole('group', { name: '기록 종류' })
  const list = page.getByRole('region', { name: /^(로그인|활동) 기록$/ })
  return {
    main,
    title: main.getByRole('heading', { name: '로그인 및 활동 기록', level: 1 }),
    login: kinds.getByRole('button', { name: '로그인 기록' }),
    activity: kinds.getByRole('button', { name: '활동 기록' }),
    form,
    from: form.getByLabel(/^시작일/),
    to: form.getByLabel(/^종료일/),
    outcome: form.getByLabel('결과'),
    center: form.getByLabel('센터'),
    operation: form.getByLabel('한 일'),
    submit: form.getByRole('button', { name: '기록 보기' }),
    reload: page.getByRole('button', { name: '기록 다시 읽기', exact: true }),
    list,
    rows: list.getByRole('listitem'),
    /** 줄의 시각. 이어 본 첫 줄이 초점을 받는다. */
    times: list.locator('[data-time]'),
    more: list.getByRole('button', { name: /^(이전 기록 더 보기|불러오는 중)$/ }),
  }
}
