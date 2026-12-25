import type { Page, Route } from '@playwright/test'
import type {
  Coach,
  CoachesSuccess,
  CoachIssueBody,
  CoachSuccess,
  StaffIssuedSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { button } from './login'
import { drawn } from './press'

// AW-51 코치 목록, AW-52 코치 생성, AW-53 코치 상세. 시안(flow-12-staff.html)과 같은 자료다.

const START: Coach['permissions'] = ['schedule_read', 'roster_read', 'attendance_write', 'notice_read']
export const coachOf = (loginId: string, permissions: Coach['permissions'] = START, active = true): Coach => ({
  accountId: `account-${loginId}`,
  loginId,
  active,
  permissions,
  version: 1,
})

export const COACHES: Coach[] = [
  coachOf('example-coach', [...START, 'member_read']),
  coachOf('example-coach-2', [...START, 'class_manage']),
  coachOf('example-coach-3', START, false),
  coachOf('example-coach-4', [...START, 'member_read', 'application_manage', 'booking_manage', 'pass_read', 'pass_manage', 'history_read']),
]

/** 지어낸 임시 비밀번호. 서버가 주는 것과 길이와 꼴이 같고, 눈으로 헷갈리는 글자가 들어 있다. 만들 때마다 끝의 숫자가 다르다. */
export const passwordOf = (serial: number) => `Aa1!fake-Il1I_O0oO-not-Rea0${serial}`

type Answer = Parameters<FakeAuth['always']>[1]

/** 코치 상세의 네 동작. 경로의 마지막 조각과 같다. */
export type Deed = 'permissions' | 'reset' | 'deactivate' | 'reactivate'
const DEEDS: readonly Deed[] = ['permissions', 'reset', 'deactivate', 'reactivate']
export type DeedBody = { expectedVersion: number; permissions?: Coach['permissions']; reason?: string; requestId: string }

type Options = {
  /** 앱 관리자가 하는 시험. 사유를 받는 규칙이 다르다. */
  byAppAdmin?: boolean
}

/**
 * 목록과 생성은 경로가 같다. 메서드로 갈라 답하고, 생성에 성공하면 목록에도 더한다.
 * 상세와 네 동작은 backend처럼 사유, 버전, 활성 여부를 보고 답하고, 성공할 때마다 버전을 올린다.
 */
export function serveCoaches(server: FakeAuth, coaches: Coach[] = COACHES, { byAppAdmin = false }: Options = {}) {
  const list = coaches.map((it) => ({ ...it }))
  let made = 0
  const issued = (accountId: string) => {
    made += 1
    return succeed<StaffIssuedSuccess>({ accountId, temporaryPassword: passwordOf(made), temporaryUntil: '2027-01-13T10:05:00Z' })
  }
  const readList: Answer = (route) => succeed<CoachesSuccess>(list)(route)
  const readOne: Answer = (route) => {
    const found = list.find(({ accountId }) => route.request().url().endsWith(`/${accountId}`))
    return (found ? succeed<CoachSuccess>(found) : reject(403, 'ACCESS_DENIED'))(route)
  }
  /** 상세를 열 수 있게 한다. 요청의 이름은 경로의 마지막 조각, 곧 계정 ID다. */
  const open = ({ accountId }: Coach) => server.always(accountId, (route) => answers.detail(route))
  const add = (added: Coach) => {
    list.push(added)
    list.sort((one, other) => (one.loginId < other.loginId ? -1 : 1))
    open(added)
  }
  const create: Answer = (route) => {
    const { loginId, permissions } = route.request().postDataJSON() as CoachIssueBody
    const added = coachOf(loginId, permissions)
    add(added)
    return issued(added.accountId)(route)
  }
  const act = (deed: Deed) => (route: Route) => {
    const { expectedVersion, permissions, reason } = route.request().postDataJSON() as DeedBody
    const found = list.find(({ accountId }) => route.request().url().includes(`/${accountId}/`))
    if (!found) return reject(403, 'ACCESS_DENIED')(route)
    const wantsReason = byAppAdmin && deed !== 'reactivate'
    if (wantsReason ? !reason?.trim() : !byAppAdmin && reason !== undefined) return reject(400, 'INVALID_INPUT')(route)
    if (found.version !== expectedVersion || found.active !== (deed !== 'reactivate')) return reject(409, 'STATE_CHANGED')(route)
    const isChanged = permissions?.toSorted().join() !== found.permissions.toSorted().join()
    if (byAppAdmin && deed === 'reactivate' && isChanged !== (reason !== undefined)) return reject(400, 'INVALID_INPUT')(route)
    found.version += 1
    found.active = deed !== 'deactivate'
    if (permissions) found.permissions = permissions.toSorted()
    if (deed === 'reset' || deed === 'reactivate') return issued(found.accountId)(route)
    return succeed<StaffIssuedSuccess>({ accountId: found.accountId })(route)
  }
  /** 시험이 바꿔 끼운다. usual로 되돌린다. */
  const answers = {
    list: readList,
    create,
    detail: readOne,
    permissions: act('permissions') as Answer,
    reset: act('reset') as Answer,
    deactivate: act('deactivate') as Answer,
    reactivate: act('reactivate') as Answer,
  }
  server.always('coaches', (route) => (route.request().method() === 'POST' ? answers.create : answers.list)(route))
  for (const deed of DEEDS) server.always(deed, (route) => answers[deed](route))
  list.forEach(open)
  return {
    list,
    /** 다른 관리자가 만들었거나, 만들었지만 응답이 오지 않은 코치 */
    add,
    answers,
    usual: { ...answers },
    /** 생성으로 온 본문 */
    sent: () => server.bodies('coaches').filter((body) => body !== null) as CoachIssueBody[],
    /** 네 동작으로 온 본문 */
    did: (deed: Deed) => server.bodies(deed) as DeedBody[],
    /** 다른 관리자가 바꾼 것처럼 바꾼다. */
    change: (loginId: string, change: Partial<Coach>) => {
      const found = list.find((it) => it.loginId === loginId)!
      Object.assign(found, change, { version: found.version + 1 })
    },
    /** 목록을 읽은 횟수 */
    reads: () => server.bodies('coaches').filter((body) => body === null).length,
  }
}

export const COACHES_PATH = '/centers/c1/coaches'
export const NEW_PATH = `${COACHES_PATH}/new`
export const detailPath = (loginId: string) => `${COACHES_PATH}/account-${loginId}`
/** 상세의 제목은 그 코치의 아이디다. */
export const detailTitle = (page: Page, loginId: string) => page.getByRole('heading', { name: loginId, level: 2, exact: true })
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

/** AW-53 코치 상세의 부분들 */
export function detailParts(page: Page) {
  const form = page.getByRole('form', { name: '코치 권한' })
  const dialog = (name: string) => page.getByRole('dialog', { name })
  return {
    form,
    /** 활성이면 권한 저장, 비활성이면 재활성화다. */
    submit: form.locator('button[type=submit]'),
    undo: form.getByRole('button', { name: '되돌리기' }),
    reset: page.getByRole('region', { name: '비밀번호', exact: true }).getByRole('button'),
    off: page.getByRole('button', { name: /^(계정 비활성화|비활성화하는 중)$/ }),
    reread: page.getByRole('button', { name: '코치 상세 다시 읽기' }),
    saving: dialog('코치 권한을 저장할까요?'),
    resetting: dialog('비밀번호를 초기화할까요?'),
    offing: dialog('코치 계정을 비활성화할까요?'),
    onning: dialog('코치 계정을 재활성화할까요?'),
  }
}
