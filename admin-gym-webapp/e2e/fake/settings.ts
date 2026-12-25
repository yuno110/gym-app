import type { Page, Route } from '@playwright/test'
import type {
  CenterRefSuccess,
  CenterSettings,
  CenterSettingsSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'
import { button } from './login'

// 예약 규칙(AW-50)의 가짜 자료와 화면의 자리

export const RULES_PATH = '/centers/c1/settings'
export const RULES: CenterSettings = {
  openBeforeMin: 10_080,
  bookBeforeMin: 30,
  cancelBeforeMin: 60,
  remindBeforeMin: 60,
  waitCapacity: 3,
}

type Answer = (route: Route) => Promise<void>

/** 센터 하나의 예약 규칙. 저장하면 다음 조회부터 저장한 값이 온다. now를 바꾸면 다른 관리자가 바꾼 것이다. */
export function serveSettings(server: FakeAuth, first: CenterSettings = RULES) {
  const fake = {
    now: first,
    reads: 0,
    /** 저장으로 온 본문 */
    saved: [] as unknown[],
    /** 답을 바꿀 때 준다. 비우면 평소의 답이다. */
    read: null as Answer | null,
    save: null as Answer | null,
  }
  server.always('settings', (route) => {
    if (route.request().method() === 'GET') {
      fake.reads += 1
      return (fake.read ?? succeed<CenterSettingsSuccess>(fake.now))(route)
    }
    const body = route.request().postDataJSON() as CenterSettings & { requestId: string }
    fake.saved.push(body)
    if (fake.save) return fake.save(route)
    const { requestId: _, ...settings } = body
    fake.now = settings
    return succeed<CenterRefSuccess>({ centerId: 'c1' })(route)
  })
  return fake
}

export const rulesTitle = (page: Page) => page.getByRole('heading', { name: '예약 규칙 설정', level: 1 })

export function rulesParts(page: Page) {
  const form = page.getByRole('form', { name: '예약 규칙' })
  const field = (name: string) => form.getByLabel(name, { exact: true })
  return {
    form,
    open: field('예약 오픈'),
    book: field('예약 마감'),
    cancel: field('취소 마감'),
    remind: field('수업 시작 전 알림'),
    wait: field('대기 정원'),
    submit: form.locator('button[type=submit]'),
    undo: form.getByRole('button', { name: '되돌리기' }),
    reread: button(page, '예약 규칙 다시 읽기'),
    ask: page.getByRole('dialog', { name: '예약 규칙을 저장할까요?' }),
  }
}
