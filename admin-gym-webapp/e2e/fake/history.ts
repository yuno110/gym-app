import type { Page } from '@playwright/test'
import type { Activity, ActivityDetail, ActivitiesSuccess, ActivityDetailSuccess } from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'

// AW-60 처리 이력. 시안(flow-13-history.html)과 같은 날짜와 일이다. 이름과 아이디는 모두 지어낸 것이다.

type Answer = Parameters<FakeAuth['always']>[1]
/** 최고 관리자가 받는 한 건. 사유와 전후 값은 앱 관리자가 한 일에만 있다. */
export type Row = Activity & { reason?: string; before?: unknown; after?: unknown }

/** 한국 시각으로 적은 때. 서버는 UTC로 준다. */
const at = (time: string) => new Date(`${time.replace(' ', 'T')}:00+09:00`).toISOString().replace('Z', '000Z')

let serial = 0
type More = Partial<Pick<Row, 'targetId' | 'targetLabel' | 'memberName' | 'reason' | 'before' | 'after'>>
type By = { actorRole: 'head' | 'coach'; actorLoginId: string } | { actorRole: 'app_admin' }

export function row(by: By, time: string, operation: Activity['operation'], targetType: Activity['targetType'], more: More = {}): Row {
  serial += 1
  return { ...by, eventId: `event-${serial}`, occurredAt: at(time), operation, targetType, ...more } as Row
}
export const byHead: By = { actorRole: 'head', actorLoginId: 'example-head' }
export const byApp: By = { actorRole: 'app_admin' }
export const byCoach = (actorLoginId = 'example-coach'): By => ({ actorRole: 'coach', actorLoginId })

const RESET = {
  reason: '비밀번호를 잊었다고 전화로 요청함',
  before: { passwordChangeRequired: false, version: 3 },
  after: { passwordChangeRequired: true, version: 4 },
}
const LIVE = '저녁 리포머 밸런스 · 2027-01-12 19:00'

/** 1월 12일의 출석. 두 쪽을 넘게 채운다. */
const checks = Array.from({ length: 24 }, (_, index) =>
  row(byCoach(), `2027-01-12 07:${String(50 - index).padStart(2, '0')}`, 'set_attendance', 'booking', {
    targetId: `b${index}`,
    targetLabel: '모닝 리포머 · 2027-01-12 07:00',
    memberName: `가상${index + 1}`,
  }),
)

export const ROWS = {
  attendance: row(byCoach(), '2027-01-12 19:05', 'set_attendance', 'booking', { targetId: 'b1', targetLabel: LIVE, memberName: '최가상' }),
  reset: row(byApp, '2027-01-12 11:20', 'reset_coach', 'account', { targetId: 'account-example-coach-2', targetLabel: 'example-coach-2', ...RESET }),
  approve: row(byCoach('example-coach-4'), '2027-01-12 10:05', 'approve_join', 'application', { targetId: 'j1' }),
  noticeGone: row(byApp, '2027-01-12 09:53', 'delete_announcement', 'announcement'),
  class: row(byHead, '2027-01-10 20:12', 'update_class', 'class', { targetId: 'k13', targetLabel: '강사 연습 수업 · 2027-01-14 10:00' }),
  closed: row(byHead, '2027-01-11 16:30', 'cancel_class', 'class', { targetId: 'k5', targetLabel: '점심 스트레칭 · 2027-01-12 12:00' }),
  notice: row(byHead, '2027-01-11 11:30', 'publish_announcement', 'announcement', { targetId: 'n2', targetLabel: '설 연휴 휴무 안내' }),
  template: row(byCoach('example-coach-2'), '2027-01-10 21:30', 'update_class_template', 'classTemplate', { targetId: 'g5', targetLabel: '주말 매트' }),
  off: row(byHead, '2027-01-08 18:00', 'deactivate_coach', 'account', { targetId: 'account-example-coach-3', targetLabel: 'example-coach-3' }),
  issueHead: row(byApp, '2027-01-07 11:00', 'issue_head', 'account', { targetId: 'account-head', targetLabel: 'example-head' }),
  pass: row(byHead, '2027-01-06 00:00', 'issue_pass', 'pass', { targetId: 'p1', targetLabel: '10회권', memberName: '강예시' }),
  /** 처음 기간의 바로 앞 */
  old: row(byHead, '2027-01-05 23:59', 'create_class_type', 'classType', { targetId: 't1', targetLabel: '매트' }),
}

type Viewer = { coach?: boolean; permissions?: string[] }

/** 코치에게는 계정의 이름과 ID, 사유와 전후 값이 없고, 권한이 없는 대상의 이름과 ID도 없다. */
function seenBy({ coach, permissions = [] }: Viewer, it: Row): Row {
  if (!coach) return it
  const { reason: _, before: __, after: ___, targetId, targetLabel, ...rest } = it
  const need = { application: 'application_manage', class: 'schedule_read', announcement: 'notice_read', classTemplate: 'class_manage' }[
    it.targetType as string
  ]
  const hidden = it.targetType === 'account' || (need !== undefined && !permissions.includes(need))
  return { ...rest, ...(!hidden && targetId && { targetId }), ...(!hidden && targetLabel && { targetLabel }) } as Row
}

/**
 * 목록과 한 건에 진짜 서버처럼 답한다. 기간은 한국 날짜로 거르고 끝 날짜는 빼며, 최신순이다.
 * 한 건의 요청 이름은 eventId다. 목록의 행에는 사유와 전후 값이 없다. 온 조건과 펼친 건은 차례로 적힌다.
 */
export function serveHistory(server: FakeAuth, start: Row[] = [...Object.values(ROWS), ...checks], viewer: Viewer = {}) {
  const rows: Row[] = []
  const asked: string[] = []
  const opened: string[] = []
  const fake = {
    viewer,
    asked,
    opened,
    /** 답을 바꿀 때만 준다. */
    list: null as Answer | null,
    one: null as Answer | null,
    /** 다른 사람이나 다른 화면이 한 일을 더한다. */
    add(...added: Row[]) {
      for (const it of added) {
        rows.push(it)
        server.always(it.eventId, (route) => {
          opened.push(it.eventId)
          return (fake.one ?? succeed<ActivityDetailSuccess>(seenBy(fake.viewer, it) as ActivityDetail))(route)
        })
      }
      rows.sort((one, other) => Date.parse(other.occurredAt) - Date.parse(one.occurredAt))
    },
  }
  fake.add(...start)
  server.always('activities', (route) => {
    const { search, searchParams } = new URL(route.request().url())
    asked.push(search.slice(1))
    if (fake.list) return fake.list(route)
    const [from, until] = ['fromDate', 'untilDate'].map((name) => Date.parse(`${searchParams.get(name)}T00:00:00+09:00`)) as [number, number]
    if (!(from < until) || until - from > 93 * 24 * 60 * 60_000) return reject(400, 'INVALID_INPUT')(route)
    const operation = searchParams.get('operation')
    const found = rows.filter(
      (it) => Date.parse(it.occurredAt) >= from && Date.parse(it.occurredAt) < until && (operation === null || it.operation === operation),
    )
    return succeed<ActivitiesSuccess>(
      found.map((it) => {
        const { reason: _, before: __, after: ___, ...rest } = seenBy(fake.viewer, it)
        return rest as Activity
      }),
    )(route)
  })
  return fake
}

export const HISTORY = '/centers/c1/history'
/** 처음 기간의 조회 */
export const WEEK = 'fromDate=2027-01-06&untilDate=2027-01-13'

export const parts = (page: Page) => {
  const main = page.getByRole('main')
  const form = page.getByRole('form', { name: '이력 고르기' })
  const list = page.getByRole('region', { name: '처리 이력 목록' })
  const openers = list.locator('button[aria-expanded]')
  return {
    main,
    title: main.getByRole('heading', { name: '처리 이력', level: 1 }),
    form,
    from: form.getByLabel(/^시작일/),
    to: form.getByLabel(/^종료일/),
    operation: form.getByLabel('한 일'),
    submit: form.getByRole('button', { name: '이력 보기' }),
    reload: page.getByRole('button', { name: '처리 이력 다시 읽기' }),
    list,
    openers,
    more: list.getByRole('button', { name: /건 더 보기$/ }),
    /** 이 건의 줄을 펼치는 버튼 */
    opener: ({ eventId }: Row) => list.locator(`button[data-event="${eventId}"]`),
    /** 펼친 곳 */
    detail: list.locator('tr[id]'),
    facts: list.locator('tr[id] dl > div'),
  }
}
