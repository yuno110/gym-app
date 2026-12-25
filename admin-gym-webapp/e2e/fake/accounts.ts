import type { Page, Route } from '@playwright/test'
import type {
  HeadIssueBody,
  StaffAccount,
  StaffAccountSuccess,
  StaffIssuedSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { APP_ACCOUNT, headOf, serveCenters } from './center-detail'
import { MOCKUP_CENTERS, type StaffCenter } from './centers'
import { button } from './login'
import { drawn } from './press'
import { passwordOf } from './staff'

// 관리자 계정 목록(AW-74), 최고 관리자 계정 생성(AW-75), 계정 상세와 초기화(AW-76). 시안(flow-15-accounts.html)과 같은 센터를 쓴다.

type Answer = (route: Route) => Promise<void>
export type ResetBody = { expectedVersion: number; reason: string; requestId: string }

export const OTHER_ADMIN: StaffAccount = { ...APP_ACCOUNT, accountId: 'account-admin-2', loginId: 'example-admin-2' }

/**
 * 센터(serveCenters)에 계정 상세, 생성, 초기화를 더한다. backend처럼 센터마다 최고 관리자가 하나이고, 초기화할 때마다 버전이 오른다.
 * coaches는 목록에 없지만 이미 쓰는 아이디다.
 */
export function serveAccounts(
  server: FakeAuth,
  { centers = MOCKUP_CENTERS, coaches = ['example-coach'] }: { centers?: readonly StaffCenter[]; coaches?: string[] } = {},
) {
  const fake = serveCenters(server, centers)
  let made = 0
  const issued = (accountId: string) => {
    made += 1
    return succeed<StaffIssuedSuccess>({ accountId, temporaryPassword: passwordOf(made), temporaryUntil: '2027-01-13T10:05:00Z' })
  }
  const find = (accountId: string) => fake.accounts.find((it) => it.accountId === accountId)
  const readOne: Answer = (route) => {
    const found = find(new URL(route.request().url()).pathname.split('/').at(-1)!)
    return (found ? succeed<StaffAccountSuccess>(found) : reject(400, 'INVALID_INPUT'))(route)
  }
  const open = (accountId: string) => server.always(accountId, (route) => answers.detail(route))
  /** 최고 관리자를 만든다. 다른 관리자가 만들었거나, 만들었지만 응답을 잃은 척할 때도 부른다. */
  function issue(centerId: string, loginId: string) {
    const account: StaffAccount = { ...headOf({ centerId }), loginId }
    fake.accounts = [...fake.accounts, account].sort((one, other) => (one.loginId < other.loginId ? -1 : 1))
    fake.change(centerId, { headIssued: true })
    open(account.accountId)
    return account.accountId
  }
  const create: Answer = (route) => {
    const centerId = /\/centers\/([^/]+)\/head$/.exec(new URL(route.request().url()).pathname)![1]!
    const { loginId } = route.request().postDataJSON() as HeadIssueBody
    const isTaken = coaches.includes(loginId) || fake.accounts.some((it) => it.loginId === loginId)
    if (isTaken || fake.now(centerId).headIssued) return reject(409, 'STATE_CHANGED')(route)
    return issued(issue(centerId, loginId))(route)
  }
  /** 비밀번호를 초기화한다. 다른 관리자가 했거나 응답을 잃은 척할 때도 부른다. */
  function renew(accountId: string) {
    fake.accounts = fake.accounts.map((it) => (it.accountId === accountId && it.role === 'head' ? { ...it, version: it.version + 1 } : it))
  }
  const reset: Answer = (route) => {
    const accountId = /\/accounts\/([^/]+)\/reset$/.exec(new URL(route.request().url()).pathname)![1]!
    const { expectedVersion, reason } = route.request().postDataJSON() as ResetBody
    const found = find(accountId)
    if (found?.role !== 'head' || !reason?.trim()) return reject(400, 'INVALID_INPUT')(route)
    if (found.version !== expectedVersion) return reject(409, 'STATE_CHANGED')(route)
    renew(accountId)
    return issued(accountId)(route)
  }
  /** 시험이 바꿔 끼운다. usual로 되돌린다. */
  const answers = { detail: readOne, create, reset }
  server.always('head', (route) => answers.create(route))
  server.always('reset', (route) => answers.reset(route))
  fake.accounts = [...fake.accounts, OTHER_ADMIN].sort((one, other) => (one.loginId < other.loginId ? -1 : 1))
  for (const { accountId } of fake.accounts) open(accountId)
  return Object.assign(fake, {
    answers,
    usual: { ...answers },
    issue,
    renew,
    versionOf: (accountId: string) => find(accountId)?.version,
    /** 생성과 초기화로 온 본문 */
    issues: () => server.bodies('head') as HeadIssueBody[],
    resets: () => server.bodies('reset') as ResetBody[],
  })
}

export const ACCOUNTS_PATH = '/platform/accounts'
export const HEAD_NEW = `${ACCOUNTS_PATH}/new`
/** 그 센터의 최고 관리자 계정 상세 */
export const headPath = (centerId: string) => `${ACCOUNTS_PATH}/account-head-${centerId}`
export const headId = (centerId: string) => `example-head-${centerId}`

export const listTitle = (page: Page) => page.getByRole('heading', { name: '관리자 계정 목록', level: 1 })
export const newTitle = (page: Page) => page.getByRole('heading', { name: '최고 관리자 계정 생성', level: 1 })
export const accountTitle = (page: Page, loginId: string) => page.getByRole('heading', { name: loginId, level: 2, exact: true })
export const accountRows = (page: Page) => page.getByRole('region', { name: '관리자 계정 목록' }).getByRole('listitem')

/** 계정 상세의 부분들 */
export function accountParts(page: Page) {
  const detail = page.getByRole('region', { name: '계정 상세' })
  const password = detail.getByRole('region', { name: '비밀번호', exact: true })
  return {
    detail,
    info: detail.getByRole('region', { name: '계정 정보' }),
    password,
    reset: password.getByRole('button'),
    resetting: page.getByRole('dialog', { name: '비밀번호를 초기화할까요?' }),
    reread: button(page, '계정 상세 다시 읽기'),
  }
}

/** 생성 화면의 부분들 */
export function headParts(page: Page) {
  const form = page.getByRole('form', { name: '최고 관리자 계정 생성' })
  return {
    form,
    center: form.getByLabel(/^센터/),
    loginId: form.getByLabel(/^아이디/),
    submit: form.locator('button[type=submit]'),
    asks: page.getByRole('dialog', { name: '최고 관리자 계정을 만들까요?' }),
  }
}

/** 초기화 확인창에 사유를 적고 초기화까지 누른다. */
export async function resetHead(page: Page, reason = '비밀번호를 잊었어요') {
  const { reset, resetting } = accountParts(page)
  await reset.click()
  await drawn(resetting)
  await resetting.getByLabel('사유').fill(reason)
  await resetting.getByRole('button', { name: '초기화', exact: true }).click()
}

/** 센터를 고르고 아이디를 적어 확인창까지 연다. */
export async function askHead(page: Page, centerId: string, loginId: string) {
  const { center, loginId: field, submit, asks } = headParts(page)
  await center.selectOption(centerId)
  await field.fill(loginId)
  await submit.click()
  await drawn(asks)
  return asks
}

/** 확인창의 생성까지 누른다. */
export async function makeHead(page: Page, centerId = 'c6', loginId = headId(centerId)) {
  const asks = await askHead(page, centerId, loginId)
  await asks.getByRole('button', { name: '생성', exact: true }).click()
}
