import type { Page } from '@playwright/test'
import type { ClassTypeBody, ClassTypeResultSuccess, ClassTypes, ClassTypesSuccess } from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'
import { button } from './login'
import { drawn } from './press'

// AW-24 수업 종류. 시안(flow-9-templates.html)과 같은 자료다.

const type = (classTypeId: string, name: string, createdAt: string): ClassTypes[number] => ({ classTypeId, name, createdAt })

export const TYPES: ClassTypes = [
  type('t1', '개인 레슨', '2025-02-24T13:05:00+09:00'),
  type('t2', '그룹 필라테스', '2025-02-24T13:06:00+09:00'),
  // UTC로 와도 한국 시각으로 보인다.
  type('t3', '요가', '2025-09-01T01:20:00Z'),
]

type Answer = Parameters<FakeAuth['always']>[1]

/** 목록과 만들기는 경로가 같다. 메서드로 갈라 답하고, 만들기에 성공하면 목록에도 더한다. 첫 번째로 만든 종류의 ID는 made-1이다. */
export function serveClassTypes(server: FakeAuth, types: ClassTypes = TYPES) {
  const list = [...types]
  const readList: Answer = (route) => succeed<ClassTypesSuccess>(list)(route)
  const make: Answer = (route) => {
    const { name } = route.request().postDataJSON() as ClassTypeBody
    const classTypeId = `made-${list.length - types.length + 1}`
    list.push(type(classTypeId, name, '2027-01-12T19:20:00+09:00'))
    return succeed<ClassTypeResultSuccess>({ classTypeId })(route)
  }
  /** 시험이 바꿔 끼운다. usual로 되돌린다. */
  const answers = { list: readList, make }
  server.always('class-types', (route) => (route.request().method() === 'POST' ? answers.make : answers.list)(route))
  return {
    list,
    answers,
    usual: { ...answers },
    /** 만들기로 온 본문 */
    sent: () => server.bodies('class-types').filter((body) => body !== null),
    /** 목록을 읽은 횟수 */
    reads: () => server.bodies('class-types').filter((body) => body === null).length,
  }
}

export const TYPES_PATH = '/centers/c1/class-types'
export const ASK_TYPE = '이 이름으로 수업 종류를 만들까요?'
export const nameField = (page: Page) => page.getByLabel('종류 이름')
/** 화면의 만들기 버튼. 확인창이 열려 있으면 가려져 찾지 못한다. */
export const makeButton = (page: Page) => page.getByRole('form', { name: '수업 종류' }).getByRole('button', { name: /^(만들기|만드는 중)$/ })
export const rows = (page: Page) => page.getByRole('region', { name: '만든 종류' }).getByRole('listitem')
export const confirm = (page: Page) => page.getByRole('dialog', { name: ASK_TYPE })

/** 이름을 적어 확인창까지 연다. */
export async function askType(page: Page, name: string) {
  await nameField(page).fill(name)
  await button(page, '만들기').click()
  await drawn(confirm(page))
}

/** 확인창의 만들기까지 누른다. */
export async function makeType(page: Page, name: string) {
  await askType(page, name)
  await confirm(page).getByRole('button', { name: '만들기' }).click()
}
