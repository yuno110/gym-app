import type { Route } from '@playwright/test'
import type { HoldBody, HoldResultSuccess, PassResultSuccess } from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { AS_OF, rosterOf, WEEK } from './classes'
import { serveClassTypes } from './class-types'
import { serveClose } from './close'
import { monthPass, pass, TODAY } from './members'

type Answer = Parameters<FakeAuth['always']>[1]

const DAY = 24 * 60 * 60_000
const koreanDate = (instant: string) => new Date(Date.parse(instant) + 9 * 60 * 60_000).toISOString().slice(0, 10)

/** 명단의 m6이 앞으로의 수업에 넣은 예약. 모두 p1로 했다. */
const COMING = WEEK.flatMap((it) =>
  Date.parse(it.startsAt) > Date.parse(AS_OF)
    ? rosterOf(it).confirmed.filter(({ centerMemberId }) => centerMemberId === 'm6').map(({ bookingId }) => ({ bookingId, date: koreanDate(it.startsAt) }))
    : [],
)

/**
 * 수업, 명단, 출석, 대리 취소, 폐강에 더해 m6의 수강권 p1의 회수와 대신 홀딩 신청을 진짜 서버처럼 답한다.
 * 회수하면 시작 전인 예약이 취소돼 일정과 명단의 인원도 줄고, 홀딩할 기간에 예약이 남아 있으면 HOLD_CONFLICT다.
 */
export function servePassAndClass(server: FakeAuth, options: Parameters<typeof serveClose>[1] = {}) {
  const fake = serveClose(server, options)
  serveClassTypes(server)
  let own = pass()
  const save = (more: Partial<typeof own>) => {
    own = { ...own, ...more }
    fake.people.set('m6', { passes: [own, monthPass({ classTypeIds: ['t3'] })] })
  }
  save({})
  const revokes: string[] = []
  const holds: HoldBody[] = []
  const revoke: Answer = (route) => {
    if (own.revokedAt !== null) return reject(409, 'STATE_CHANGED')(route)
    for (const { bookingId } of COMING) fake.cancelled.add(bookingId)
    save({ revokedAt: '2027-01-12T10:20:00Z' })
    return succeed<PassResultSuccess>({ passId: 'p1' })(route)
  }
  const hold: Answer = (route) => {
    const { startsOn, requestedEnd } = holds.at(-1)!
    const isBooked = COMING.some(({ bookingId, date }) => !fake.cancelled.has(bookingId) && date >= startsOn && date <= requestedEnd)
    if (own.revokedAt !== null) return reject(409, 'PASS_REVOKED')(route)
    if (isBooked) return reject(409, 'HOLD_CONFLICT')(route)
    const days = (Date.parse(requestedEnd) - Date.parse(startsOn)) / DAY + 1
    save({
      endsOn: new Date(Date.parse(own.endsOn) + days * DAY).toISOString().slice(0, 10),
      holdDaysLeft: own.holdDaysLeft - days,
      holdsLeft: own.holdsLeft - 1,
      holds: [{ holdId: 'h-new', startsOn, requestedEnd, effectiveEnd: requestedEnd, status: startsOn > TODAY ? 'scheduled' : 'ongoing' }],
    })
    return succeed<HoldResultSuccess>({ holdId: 'h-new' })(route)
  }
  const serving = {
    ...fake,
    /** 온 회수의 수강권과 온 홀딩 신청의 본문 */
    revokes,
    holds,
    revoke,
    hold,
    /** 시험이 바꿔 끼운다. */
    passReplies: { revoke, hold },
  }
  server.always('revoke', (route) => {
    revokes.push(new URL(route.request().url()).pathname.split('/').at(-2)!)
    return serving.passReplies.revoke(route)
  })
  server.always('holds', (route) => {
    holds.push(route.request().postDataJSON() as HoldBody)
    return serving.passReplies.hold(route)
  })
  return serving
}

/** 처음 온 조회에는 물은 때의 값을 만들어 두었다가 풀 때 보내고, 그 뒤는 바로 답한다. 변경 전에 읽던 답이 늦게 오는 것과 같다. */
export function lateFirst(usual: Answer) {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let count = 0
  const answer = (async (route: Route) => {
    count += 1
    if (count > 1) return usual(route as Parameters<Answer>[0])
    let kept: Parameters<Route['fulfill']>[0]
    const keep = { ...route, request: () => route.request(), fulfill: async (options: typeof kept) => void (kept = options) }
    await usual(keep as unknown as Parameters<Answer>[0])
    await released
    // 화면이 이미 버린 조회면 답할 곳이 없다.
    await route.fulfill(kept).catch(() => {})
  }) as unknown as Answer
  return { answer, release: () => release(), count: () => count }
}
