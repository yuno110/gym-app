import type { Page } from '@playwright/test'
import type {
  Center,
  CenterMember,
  CenterMemberSuccess,
  PassResultSuccess,
  RevokeBody,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { AS_OF } from './classes'
import { serveClassTypes } from './class-types'
import { EVERYTHING, monthPass, pass, PEOPLE, useMembers as serveMembers, visibleTo } from './members'

// AW-31 수강권 상세와 회수. 시안(flow-7-passes.html)의 상세와 같은 자료다. 서버의 지금은 2027-01-12 19:20이다.

type Pass = NonNullable<CenterMember['passes']>[number]
type Answer = Parameters<FakeAuth['always']>[1]

const lessonOf = ({ title, startsAt, endsAt }: CenterMember['bookings'][number]) => ({ title, startsAt, endsAt })

/** 시안의 회원에 사용 이력과 홀딩을 더한 것 */
const DETAILED: CenterMember[] = PEOPLE.map((person): CenterMember => {
  if (person.centerMemberId === 'm6') {
    const used = person.bookings.filter(({ status }) => status === 'confirmed').reverse()
    const history: Pass['history'] = [
      { kind: 'adjust', delta: 1, lesson: null, createdAt: '2027-01-12T02:30:00Z' },
      // 회원에게 보이지 않게 바꾼 수업의 이력에는 수업이 없다.
      { kind: 'refund', delta: 1, lesson: null, createdAt: '2027-01-11T02:00:00Z' },
      ...used.map((it, at): Pass['history'][number] => ({
        kind: 'debit',
        delta: -1,
        lesson: lessonOf(it),
        createdAt: `2027-01-0${9 - at}T00:45:00Z`,
      })),
    ]
    return { ...person, passes: [pass({ history }), monthPass({ classTypeIds: ['t3'], cancelLimit: null, cancelsLeft: null })] }
  }
  if (person.centerMemberId === 'm4') {
    const ended = { holdId: 'h4', startsOn: '2026-10-30', requestedEnd: '2026-11-05', effectiveEnd: '2026-11-05', status: 'ended' } as const
    return { ...person, passes: person.passes!.map((it) => ({ ...it, passId: 'p3', holds: [ended], holdDaysLeft: 7, holdsLeft: 1 })) }
  }
  return person
})

type Options = { people?: CenterMember[]; permissions?: Center['permissions'] }

/** 회원 상세, 수업 종류, 회수를 진짜 서버처럼 답한다. 회수하면 다시 읽은 회원에 그대로 나온다. */
export function serveRevoke(server: FakeAuth, { people = DETAILED, permissions = EVERYTHING }: Options = {}) {
  let now = people
  serveMembers(server, now, permissions)
  const types = serveClassTypes(server)
  const sent: { passId: string; body: RevokeBody }[] = []
  const passIdOf = (url: string) => new URL(url).pathname.split('/').at(-2)!

  function change(passId: string, more: (it: Pass) => Partial<Pass>) {
    now = now.map((person) => ({
      ...person,
      passes: person.passes?.map((it) => (it.passId === passId ? { ...it, ...more(it) } : it)),
    }))
  }
  /** 다른 사람이 한 것처럼 서버의 값만 바꾼다. 화면은 다시 읽어야 안다. */
  function revokeNow(passId: string, revokedAt = '2027-01-12T10:20:00Z') {
    change(passId, ({ holds }) => ({
      revokedAt,
      holds: holds.map((it) => (it.status === 'ongoing' ? { ...it, effectiveEnd: '2027-01-12', status: 'ended_early' } : it)),
    }))
    now = now.map((person) => ({
      ...person,
      bookings: person.bookings.map((it) => {
        if (it.passId !== passId || Date.parse(it.startsAt) <= Date.parse(AS_OF)) return it
        if (it.status === 'confirmed') return { ...it, status: 'cancelled' }
        return it.status === 'waiting' ? { ...it, status: 'expired' } : it
      }),
    }))
  }
  const member: Answer = (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!
    const found = now.find(({ centerMemberId }) => centerMemberId === id)!
    return succeed<CenterMemberSuccess>(visibleTo(found, permissions))(route)
  }
  const make: Answer = (route) => {
    const passId = passIdOf(route.request().url())
    const isRevoked = now.some(({ passes }) => passes?.some((it) => it.passId === passId && it.revokedAt !== null))
    if (isRevoked) return reject(409, 'STATE_CHANGED')(route)
    revokeNow(passId)
    return succeed<PassResultSuccess>({ passId })(route)
  }
  /** 시험이 바꿔 끼운다. */
  const answers = { member, revoke: make }
  for (const { centerMemberId } of people) server.always(centerMemberId, (route) => answers.member(route))
  server.always('revoke', (route) => {
    sent.push({ passId: passIdOf(route.request().url()), body: route.request().postDataJSON() as RevokeBody })
    return answers.revoke(route)
  })
  return {
    answers,
    member,
    make,
    types,
    change,
    revokeNow,
    /** 온 회수 */
    sent,
    /** 이 회원을 읽은 횟수 */
    reads: (id: string) => server.calls().filter((name) => name === id).length,
  }
}

export const passPath = (memberId: string, passId: string) => `/centers/c1/members/${memberId}/passes/${passId}`

export const parts = (page: Page) => {
  const detail = page.getByRole('region', { name: '수강권 상세' })
  const region = (name: string) => detail.getByRole('region', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: '수강권을 회수할까요?' })
  return {
    detail,
    /** 왼쪽의 그 회원의 수강권 목록. PC에서만 보인다. */
    rows: page.getByRole('main').locator('section').first().getByRole('listitem'),
    title: detail.getByRole('heading', { level: 2 }),
    facts: region('기본 정보').locator('dl'),
    holds: region('홀딩'),
    history: region('사용 이력'),
    bookings: region('이 수강권의 예약'),
    tab: (name: string) => detail.getByRole('group', { name: '보는 내용' }).getByRole('button', { name, exact: true }),
    reload: detail.getByRole('button', { name: '수강권 다시 읽기' }),
    /** 폭마다 하나만 보인다. */
    opener: detail.getByRole('button', { name: /^(수강권 회수|회수하는 중)$/ }),
    dialog,
    run: dialog.getByRole('button', { name: '회수', exact: true }),
    alert: dialog.getByRole('alert'),
    effects: dialog.getByRole('listitem'),
    reason: dialog.getByRole('textbox', { name: /^사유/ }),
    back: dialog.getByRole('button', { name: '돌아가기' }),
    toast: page.getByRole('status').filter({ hasText: '수강권을 회수했어요' }),
  }
}
