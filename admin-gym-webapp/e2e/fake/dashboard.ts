import type { Page, Route } from '@playwright/test'
import type { PendingCountSuccess, TodaySummary, TodaySummarySuccess } from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'

// 대시보드(AW-05)의 가짜 자료와 화면의 자리. 시안의 숫자와 같다.

export const DASHBOARD = '/centers/c1/dashboard'
export const SUMMARY: TodaySummary = {
  today: '2027-01-12',
  asOf: '2027-01-12T19:20:00+09:00',
  classes: { total: 6, hidden: 1, cancelled: 1 },
  bookings: { confirmed: 36, waiting: 2 },
  attendance: { target: 21, present: 13, absent: 3, unchecked: 5 },
}

type Answer = (route: Route) => Promise<void>

/** 두 조회. now와 waiting을 바꾸면 다음에 읽을 때 새 수가 온다. 답을 바꿀 때만 today와 pending을 준다. */
export function serveDashboard(server: FakeAuth) {
  const fake = {
    now: SUMMARY,
    waiting: 3,
    today: null as Answer | null,
    pending: null as Answer | null,
    /** 오늘 현황을 물은 횟수. 대기 건수는 server.pendingCounts로 센다. */
    reads: () => server.calls().filter((name) => name === 'today').length,
  }
  server.always('today', (route) => (fake.today ?? succeed<TodaySummarySuccess>(fake.now))(route))
  server.always('pending-count', (route) => (fake.pending ?? succeed<PendingCountSuccess>({ count: fake.waiting }))(route))
  return fake
}

export const dashboardTitle = (page: Page) => page.getByRole('heading', { name: '대시보드', level: 1 })
export const tile = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
export const tiles = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 })
