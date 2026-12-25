import type { Page } from '@playwright/test'
import type { Coach, CoachesSuccess, CoachIssueBody, StaffIssuedSuccess } from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'
import { button } from './login'
import { drawn } from './press'

// AW-51 코치 목록과 AW-52 코치 생성. 시안(flow-12-staff.html)과 같은 자료다.

const START: Coach['permissions'] = ['schedule_read', 'roster_read', 'attendance_write', 'notice_read']
const coach = (loginId: string, permissions: Coach['permissions'], active = true): Coach => ({
  accountId: `account-${loginId}`,
  loginId,
  active,
  permissions,
  version: 1,
})

export const COACHES: Coach[] = [
  coach('example-coach', [...START, 'member_read']),
  coach('example-coach-2', [...START, 'class_manage']),
  coach('example-coach-3', START, false),
  coach('example-coach-4', [...START, 'member_read', 'application_manage', 'booking_manage', 'pass_read', 'pass_manage', 'history_read']),
]

/** 지어낸 임시 비밀번호. 서버가 주는 것과 길이와 꼴이 같고, 눈으로 헷갈리는 글자가 들어 있다. 만들 때마다 끝의 숫자가 다르다. */
export const passwordOf = (serial: number) => `Aa1!fake-Il1I_O0oO-not-Rea0${serial}`

type Answer = Parameters<FakeAuth['always']>[1]

/** 목록과 생성은 경로가 같다. 메서드로 갈라 답하고, 생성에 성공하면 목록에도 더한다. */
export function serveCoaches(server: FakeAuth, coaches: Coach[] = COACHES) {
  const list = [...coaches]
  let made = 0
  const readList: Answer = (route) => succeed<CoachesSuccess>(list)(route)
  const create: Answer = (route) => {
    const { loginId, permissions } = route.request().postDataJSON() as CoachIssueBody
    made += 1
    const added = coach(loginId, permissions)
    list.push(added)
    list.sort((one, other) => (one.loginId < other.loginId ? -1 : 1))
    return succeed<StaffIssuedSuccess>({
      accountId: added.accountId,
      temporaryPassword: passwordOf(made),
      temporaryUntil: '2027-01-13T10:05:00Z',
    })(route)
  }
  /** 시험이 바꿔 끼운다. usual로 되돌린다. */
  const answers = { list: readList, create }
  server.always('coaches', (route) => (route.request().method() === 'POST' ? answers.create : answers.list)(route))
  return {
    list,
    answers,
    usual: { ...answers },
    /** 생성으로 온 본문 */
    sent: () => server.bodies('coaches').filter((body) => body !== null) as CoachIssueBody[],
    /** 목록을 읽은 횟수 */
    reads: () => server.bodies('coaches').filter((body) => body === null).length,
  }
}

export const COACHES_PATH = '/centers/c1/coaches'
export const NEW_PATH = `${COACHES_PATH}/new`
export const listTitle = (page: Page) => page.getByRole('heading', { name: '코치 목록', level: 1 })
export const newTitle = (page: Page) => page.getByRole('heading', { name: '코치 생성', level: 2 })
export const rows = (page: Page) => page.getByRole('region', { name: '코치 목록' }).getByRole('listitem')
export const form = (page: Page) => page.getByRole('form', { name: '코치 생성' })
export const loginField = (page: Page) => page.getByLabel('아이디')
export const createButton = (page: Page) => form(page).getByRole('button', { name: /^생성(하는 중)?$/ })
export const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true })
export const confirm = (page: Page) => page.getByRole('dialog', { name: '코치 계정을 만들까요?' })
export const secret = (page: Page) => page.getByRole('dialog', { name: '임시 비밀번호를 전달해 주세요' })
export const ack = (page: Page) => secret(page).getByRole('checkbox', { name: '본인에게 전달할 수 있게 옮겨 적었어요' })
export const run = (page: Page, name = '생성') => confirm(page).getByRole('button', { name, exact: true })

/** 아이디를 적어 확인창까지 연다. */
export async function askCoach(page: Page, loginId: string) {
  await loginField(page).fill(loginId)
  await button(page, '생성').click()
  await drawn(confirm(page))
}

/** 확인창의 생성까지 누른다. */
export async function makeCoach(page: Page, loginId: string) {
  await askCoach(page, loginId)
  await run(page).click()
}

/** 옮겨 적었다고 체크하고 닫는다. */
export async function closeSecret(page: Page) {
  await ack(page).check()
  await secret(page).getByRole('button', { name: '닫기' }).click()
}
