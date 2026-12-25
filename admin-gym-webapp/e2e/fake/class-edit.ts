import { expect, type Page } from '@playwright/test'
import type { AdminClassList, AdminClassListSuccess, ClassResultSuccess, RosterSuccess } from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { TYPES } from './class-new'
import { serveClassTypes } from './class-types'
import { classList, WEEK } from './classes'
import { edit, serveClose } from './close'

type AdminClass = AdminClassList['classes'][number]
type Answer = Parameters<FakeAuth['always']>[1]
type Body = Record<string, unknown>

const CLOCKS = ['opensAt', 'bookingClosesAt', 'cancelClosesAt', 'remindAt'] as const
const KEYS = ['title', 'description', 'instructorName', 'classTypeId', 'isVisible', 'startsAt', 'endsAt', ...CLOCKS]

/**
 * 수업, 명단, 출석, 대리 취소, 폐강에 더해 수업 수정을 진짜 서버(core.update_class)처럼 답한다. 거절하는 차례와 코드도 같다.
 * 시작을 옮기면 네 시각을 같은 간격으로 옮기고 종료는 그대로 둔다. 바꾼 값은 일정과 상세에 나온다.
 */
export function serveEdit(server: FakeAuth, options: NonNullable<Parameters<typeof serveClose>[1]> = {}) {
  const { classes = WEEK } = options
  const fake = serveClose(server, options)
  const types = serveClassTypes(server, TYPES)
  const { now, clock } = fake
  const current = (it: AdminClass): AdminClass => ({ ...it, ...now.get(it.classId) })
  // 시작을 옮긴 수업은 새 날짜의 일정에 나온다.
  fake.answers.list = fake.usual.list = (route) => {
    const query = new URL(route.request().url()).searchParams
    const day = (it: AdminClass) => new Date(Date.parse(it.startsAt) + 9 * 3_600_000).toISOString().slice(0, 10)
    // 취소된 예약(대리 취소, 수강권 회수)만큼 인원이 준다.
    const gone = (id: string) => [...fake.cancelled].filter((bookingId) => bookingId.startsWith(`${id}-b`)).length
    const shown = classes
      .map((it) => ({ ...current(it), confirmedCount: now.get(it.classId)?.confirmedCount ?? it.confirmedCount - gone(it.classId) }))
      .filter((it) => day(it) >= query.get('fromDate')! && day(it) < query.get('untilDate')!)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    return succeed<AdminClassListSuccess>(classList(shown, { asOf: clock.asOf }))(route)
  }
  // 명단의 시각과 종류도 바뀐 수업과 같다. 다르면 화면이 둘을 다시 읽는다.
  fake.answers.roster = fake.usual.roster = edit<RosterSuccess['data']>(fake.usual.roster, (data) => {
    const { startsAt, endsAt, classTypeId } = current(classes.find(({ classId }) => classId === data.classId)!)
    return { ...data, startsAt, endsAt, classTypeId }
  })
  const sent: { classId: string; body: Body }[] = []

  const save: Answer = (route) => {
    const { classId, body } = sent.at(-1)!
    const it = current(classes.find((it) => it.classId === classId)!)
    const { requestId, ...change } = body
    const invalid = reject(400, 'INVALID_INPUT')
    if (typeof requestId !== 'string' || Object.keys(change).length === 0) return invalid(route)
    if (Object.entries(change).some(([key, value]) => !KEYS.includes(key) || value === null)) return invalid(route)
    if ('startsAt' in change && CLOCKS.some((key) => key in change)) return invalid(route)
    if (it.cancelledAt !== null || Date.parse(clock.asOf) >= Date.parse(it.endsAt)) return reject(409, 'STATE_CHANGED')(route)
    const type = types.list.find((type) => type.classTypeId === (change.classTypeId ?? it.classTypeId))
    if (!type) return reject(403, 'ACCESS_DENIED')(route)
    const next = { ...it, ...change, classTypeName: type.name } as AdminClass
    if (typeof change.startsAt === 'string') {
      const by = Date.parse(change.startsAt) - Date.parse(it.startsAt)
      for (const key of CLOCKS) next[key] = new Date(Date.parse(it[key]) + by).toISOString()
    }
    const timed = (['startsAt', 'endsAt', ...CLOCKS] as const).some((key) => Date.parse(next[key]) !== Date.parse(it[key]))
    const locked = timed || next.classTypeId !== it.classTypeId || (it.isVisible && !next.isVisible)
    if (it.confirmedCount + it.waitingCount > 0 && locked) return reject(409, 'STATE_CHANGED')(route)
    const at = (key: 'startsAt' | 'endsAt' | (typeof CLOCKS)[number]) => Date.parse(next[key])
    const inOrder =
      at('opensAt') < at('bookingClosesAt') && at('bookingClosesAt') <= at('startsAt') && at('startsAt') < at('endsAt') &&
      at('cancelClosesAt') <= at('startsAt') && at('remindAt') <= at('startsAt') - 60_000
    if (!inOrder) return invalid(route)
    now.set(classId, { ...now.get(classId), ...change, ...Object.fromEntries(CLOCKS.map((key) => [key, next[key]])), classTypeName: type.name })
    return succeed<ClassResultSuccess>({ classId })(route)
  }
  const editing = Object.assign(fake, {
    types,
    /** 온 수정 */
    edits: sent,
    save,
    /** 수정의 답. 정하지 않으면 저장한다. */
    editReply: null as Answer | null,
    /** 온 본문에서 요청마다 다른 값을 뺀 것 */
    bodies: () => sent.map(({ body }) => Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'requestId'))),
  })
  for (const { classId } of classes) {
    server.always(classId, (route) => {
      sent.push({ classId, body: route.request().postDataJSON() as Body })
      return (editing.editReply ?? save)(route)
    })
  }
  return editing
}

export const form = (page: Page) => page.getByRole('form', { name: '수업 수정' })
export const saveButton = (page: Page) => form(page).getByRole('button', { name: /^저장(하는 중)?$/ })
export const confirm = (page: Page) => page.getByRole('dialog', { name: '바뀐 내용을 저장할까요?' })
export const run = (page: Page) => confirm(page).getByRole('button', { name: '저장', exact: true })
export const radio = (page: Page, name: '노출' | '미노출') => form(page).getByRole('radio', { name: new RegExp(`^${name}`) })

const LABELS = {
  type: '수업 종류',
  title: '제목',
  description: '설명',
  instructor: '강사 이름',
  startDate: '시작 날짜',
  startTime: '시작 시각',
  endDate: '종료 날짜',
  endTime: '종료 시각',
  opens: '예약 오픈',
  bookBy: '예약 마감',
  cancelBy: '취소 마감',
  remind: '시작 전 알림',
}
type Name = keyof typeof LABELS
type Values = Partial<Record<Name, string>>
const entries = (values: Values) => Object.entries(values) as [Name, string][]

export const field = (page: Page, name: Name) => form(page).getByLabel(LABELS[name])

export async function fill(page: Page, values: Values) {
  for (const [name, value] of entries(values)) {
    if (name === 'type') await field(page, name).selectOption(value)
    else await field(page, name).fill(value)
  }
}

export async function expectValues(page: Page, values: Values) {
  for (const [name, value] of entries(values)) {
    if (name === 'type') await expect(field(page, name).locator('option:checked')).toHaveText(value)
    else await expect(field(page, name), name).toHaveValue(value)
  }
}

/** 이 칸들만 막혀 있다. */
export async function expectLocked(page: Page, names: Name[]) {
  for (const name of Object.keys(LABELS) as Name[]) {
    await expect(field(page, name), name).toBeEnabled({ enabled: !names.includes(name) })
  }
}

export const TIMES: Name[] = ['startDate', 'startTime', 'endDate', 'endTime']
export const CLOCK_NAMES: Name[] = ['opens', 'bookBy', 'cancelBy', 'remind']
