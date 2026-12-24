import { expect, type Page } from '@playwright/test'
import type { ClassResultSuccess, ClassTypes, NewLessonBody } from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'
import { serveClassTypes } from './class-types'
import { adminClass, AS_OF, serveClasses, WEEK } from './classes'
import { button } from './login'
import { drawn } from './press'

// AW-21 수업 개설. 종류의 ID는 classes.ts의 수업이 쓰는 것과 같다.

export const TYPES: ClassTypes = [
  { classTypeId: 'type-personal', name: '개인 레슨', createdAt: '2025-02-24T13:05:00+09:00' },
  { classTypeId: 'type-pilates', name: '그룹 필라테스', createdAt: '2025-02-24T13:06:00+09:00' },
  { classTypeId: 'type-yoga', name: '요가', createdAt: '2025-09-01T10:20:00+09:00' },
]

type Answer = Parameters<FakeAuth['always']>[1]

/** 수업의 조회와 개설은 경로가 같아 메서드로 가른다. 개설하면 그 수업이 일정과 상세에도 나온다. ID는 made-class-1부터다. */
export function serveClassNew(server: FakeAuth, types = TYPES) {
  const classes = [...WEEK]
  let read: Answer
  const lists = serveClasses(
    {
      ...server,
      always: (name, answer) => {
        if (name === 'classes') read = answer
        else server.always(name, answer)
      },
    },
    classes,
  )
  const made = serveClassTypes(server, types)
  const open: Answer = (route) => {
    const { startsAt, title, requestId: _, waitCapacity, ...body } = route.request().postDataJSON() as NewLessonBody
    const classId = `made-class-${classes.length - WEEK.length + 1}`
    const type = made.list.find(({ classTypeId }) => classTypeId === body.classTypeId)
    const named = type && { classTypeName: type.name }
    classes.push(adminClass(classId, startsAt, title, { ...body, ...named, waitCapacity: waitCapacity ?? 3 }))
    return succeed<ClassResultSuccess>({ classId })(route)
  }
  /** 시험이 바꿔 끼운다. */
  const answers = { open }
  server.always('classes', (route) => (route.request().method() === 'POST' ? answers.open : read)(route))
  return {
    lists,
    types: made,
    answers,
    usual: { ...answers },
    /** 개설로 온 본문 */
    sent: () => server.bodies('classes').filter((body) => body !== null) as NewLessonBody[],
  }
}

export const CLASS_NEW = '/centers/c1/classes/new'

/** 화면의 시계를 시안의 지금(2027-01-12 19:20)에 둔다. 화면을 열기 전에 부른다. 타이머는 그대로 흐른다. */
export const setNow = (page: Page) => page.clock.setFixedTime(new Date(AS_OF))

export const form = (page: Page) => page.getByRole('form', { name: '수업 개설' })
export const field = (page: Page, name: string) => form(page).getByLabel(name)
export const openButton = (page: Page) => form(page).getByRole('button', { name: /^개설(하는 중)?$/ })
export const confirm = (page: Page) => page.getByRole('dialog', { name: '수업을 개설할까요?' })
export const run = (page: Page) => confirm(page).getByRole('button', { name: '개설', exact: true })

const LABELS = {
  type: '수업 종류',
  title: '제목',
  description: '설명',
  instructor: '강사 이름',
  startDate: '시작 날짜',
  startTime: '시작 시각',
  endDate: '종료 날짜',
  endTime: '종료 시각',
  capacity: /^정원/,
  wait: '대기 정원',
}
type Values = Partial<Record<keyof typeof LABELS, string>>

const input = (page: Page, name: keyof typeof LABELS) => form(page).getByLabel(LABELS[name])

/** 칸을 적힌 차례대로 채운다. 종류는 이름으로 고른다. */
export async function fill(page: Page, values: Values) {
  for (const [name, value] of Object.entries(values) as [keyof typeof LABELS, string][]) {
    if (name === 'type') await input(page, name).selectOption(value)
    else await input(page, name).fill(value)
  }
}

export async function expectValues(page: Page, values: Values) {
  for (const [name, value] of Object.entries(values) as [keyof typeof LABELS, string][]) {
    if (name === 'type') await expect(input(page, name).locator('option:checked')).toHaveText(value)
    else await expect(input(page, name), name).toHaveValue(value)
  }
}

export const pickVisibility = (page: Page, name: '노출' | '미노출') =>
  form(page).getByRole('radio', { name: new RegExp(`^${name}`) }).check()

/** 시안의 new-filled와 같은 값 */
export const FILLED = {
  type: '요가',
  title: '리커버리 요가',
  instructor: '최보기',
  startDate: '2027-01-19',
  startTime: '19:00',
  endTime: '20:00',
  capacity: '8',
} satisfies Values

/** 모든 칸을 채우고 확인창까지 연다. */
export async function ask(page: Page, values: Values = {}, visibility: '노출' | '미노출' = '노출') {
  await fill(page, { ...FILLED, ...values })
  await pickVisibility(page, visibility)
  await button(page, '개설').click()
  await drawn(confirm(page))
}
