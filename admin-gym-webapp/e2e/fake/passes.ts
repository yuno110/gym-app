import { expect, type Page } from '@playwright/test'
import type { IssueBody, PassResultSuccess } from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'
import { serveClassTypes } from './class-types'
import { button } from './login'
import { pass, PEOPLE, useMembers as serveMembers } from './members'
import { drawn } from './press'

// AW-30 수강권 등록. 시안(flow-7-passes.html)의 new로 시작하는 상태와 같은 자료다.

type Answer = Parameters<FakeAuth['always']>[1]

/** 회원, 수업 종류, 등록에 답한다. 등록에 성공하면 그 회원의 수강권에 더해 다시 읽은 상세에 보인다. */
export function servePasses(server: FakeAuth, people = PEOPLE) {
  let now = people
  serveMembers(server, now)
  const types = serveClassTypes(server)
  const add = ({ centerMemberId, ...body }: IssueBody) => {
    const { name, kind, startsOn, endsOn, holdDaysLimit, holdCountLimit, classTypeIds } = body
    const [totalUses, cancelLimit] = [body.totalUses ?? null, body.cancelLimit ?? null]
    now = now.map((it) => {
      if (it.centerMemberId !== centerMemberId) return it
      const made = pass({
        ...{ passId: `made-${it.passes!.length + 1}`, name, kind, startsOn, endsOn, classTypeIds, totalUses, cancelLimit },
        ...{ remainingUses: totalUses, cancelsLeft: cancelLimit },
        ...{ holdDaysLimit, holdDaysLeft: holdDaysLimit, holdCountLimit, holdsLeft: holdCountLimit },
      })
      return { ...it, passes: [...it.passes!, made] }
    })
    serveMembers(server, now)
  }
  const make: Answer = (route) => {
    add(route.request().postDataJSON() as IssueBody)
    return succeed<PassResultSuccess>({ passId: 'made' })(route)
  }
  /** 시험이 바꿔 끼운다. */
  const answers = { make }
  server.always('passes', (route) => answers.make(route))
  return {
    answers,
    make,
    types,
    sent: () => server.bodies('passes') as IssueBody[],
    /** 회원의 상태를 바꾼다. 다시 읽어야 보인다. */
    change(id: string, status: (typeof PEOPLE)[number]['status']) {
      now = now.map((it) => (it.centerMemberId === id ? { ...it, status } : it))
      serveMembers(server, now)
    },
  }
}

export const passNew = (id: string) => `/centers/c1/members/${id}/passes/new`
export const ASK = '수강권을 등록할까요?'

export const form = (page: Page) => {
  const it = page.getByRole('form', { name: '수강권 등록' })
  const field = (name: string) => it.getByRole('textbox', { name: new RegExp(`^${name}`) })
  return {
    form: it,
    name: field('수강권 이름'),
    kind: (name: '횟수제' | '기간제') => it.getByRole('radio', { name }),
    from: it.getByLabel(/^시작일/),
    to: it.getByLabel(/^종료일/),
    total: field('전체 횟수'),
    cancel: field('취소 가능 횟수'),
    noCancel: it.getByRole('checkbox', { name: '제한 없음' }),
    days: field('홀딩 가능 일수'),
    count: field('홀딩 가능 횟수'),
    type: (name: string) => it.getByRole('checkbox', { name }),
    /** 화면의 등록 버튼. 확인창이 열려 있으면 가려져 찾지 못한다. */
    submit: it.getByRole('button', { name: /^(등록|등록하는 중)$/ }),
    cancelLink: it.getByRole('link', { name: '취소' }),
  }
}

export const confirm = (page: Page) => page.getByRole('dialog', { name: ASK })
export const run = (page: Page, name = '등록') => confirm(page).getByRole('button', { name, exact: true })

/** 시안의 FILLED. PC 폭에서 부른다. */
export async function fillPass(page: Page, name = '그룹 20회권') {
  const it = form(page)
  await it.name.fill(name)
  await it.kind('횟수제').check()
  await it.from.fill('2027-01-12')
  await it.to.fill('2027-06-11')
  await it.total.fill('20')
  await it.cancel.fill('10')
  await it.days.fill('14')
  await it.count.fill('2')
  await it.type('그룹 필라테스').check()
  await it.type('요가').check()
}

export const FILLED_BODY = {
  name: '그룹 20회권',
  kind: 'count',
  startsOn: '2027-01-12',
  endsOn: '2027-06-11',
  totalUses: 20,
  cancelLimit: 10,
  holdDaysLimit: 14,
  holdCountLimit: 2,
  classTypeIds: ['t2', 't3'],
  requestId: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
}

/** 채워서 확인창까지 연다. */
export async function askPass(page: Page, name?: string) {
  await fillPass(page, name)
  await button(page, '등록').click()
  await drawn(confirm(page))
}
