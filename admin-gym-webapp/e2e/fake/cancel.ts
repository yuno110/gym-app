import type {
  AdminCancelBody,
  BookingResultSuccess,
  Center,
  CenterMember,
  CenterMemberSuccess,
  RosterSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'
import { AS_OF, rosterOf, serveAttendance, WEEK } from './classes'
import { EVERYTHING, pass, PEOPLE, visibleTo } from './members'

type Booking = CenterMember['bookings'][number]
type Options = {
  /** 예약을 늘어놓을 수업 */
  classes?: typeof WEEK
  /** 코치의 권한. 주지 않으면 최고 관리자처럼 모두 준다. */
  permissions?: Center['permissions']
  /** 앱 관리자에게는 사유가 늘 있어야 한다고 답한다. */
  byAppAdmin?: boolean
}

/**
 * 수업, 명단, 출석에 더해 회원 상세와 대리 취소를 진짜 서버처럼 답한다. 명단의 예약과 회원의 예약은 같은 것이다.
 * 취소하면 명단과 일정의 인원에서 빠지고 회원의 예약은 취소됨이 된다. 온 취소는 예약과 본문으로 차례로 적힌다.
 */
export function serveCancel(server: FakeAuth, { classes = WEEK, permissions = EVERYTHING, byAppAdmin = false }: Options = {}) {
  type Answer = Parameters<FakeAuth['always']>[1]
  const fake = serveAttendance(server, classes)
  /** 다른 사람이 바꾼 것처럼 예약마다 서버의 값을 바꾼다. */
  const changes = new Map<string, Partial<Booking>>()
  /** 회원마다 바꾼 값 */
  const people = new Map<string, Partial<CenterMember>>()
  const sent: { bookingId: string; body: AdminCancelBody }[] = []
  const reviewOf = (bookingId: string) => changes.get(bookingId)?.cancelReview ?? `review-${bookingId}`
  const idOf = (url: string) => new URL(url).pathname.split('/').at(-2)!

  const memberNow = (centerMemberId: string): CenterMember => {
    const person = PEOPLE.find((it) => it.centerMemberId === centerMemberId)!
    const bookings = classes.flatMap((it): Booking[] =>
      rosterOf(it)
        .confirmed.filter((entry) => entry.centerMemberId === centerMemberId)
        .map(({ bookingId, attendance }) => ({
          title: it.title,
          startsAt: it.startsAt,
          endsAt: it.endsAt,
          classId: it.classId,
          passId: 'p1',
          bookingId,
          attendance: fake.marks.get(bookingId) ?? attendance,
          status: fake.cancelled.has(bookingId) ? 'cancelled' : 'confirmed',
          warningRequired: false,
          noteRequired: byAppAdmin || Date.parse(AS_OF) >= Date.parse(it.endsAt),
          ...changes.get(bookingId),
          cancelReview: reviewOf(bookingId),
        })),
    )
    return visibleTo({ ...person, passes: [pass()], bookings, ...people.get(centerMemberId) }, permissions)
  }

  const roster = fake.usual.roster
  fake.answers.roster = fake.usual.roster = (route) =>
    roster({
      ...route,
      request: () => route.request(),
      fulfill: (options: { json: RosterSuccess }) => {
        const { data } = options.json
        const confirmed = data.confirmed.map((entry) => ({ ...entry, cancelReview: reviewOf(entry.bookingId) }))
        const shown = permissions.includes('booking_manage') ? confirmed : data.confirmed
        return succeed<RosterSuccess>({ ...data, confirmed: shown })(route)
      },
    } as unknown as Parameters<Answer>[0])

  const member: Answer = (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!
    return succeed<CenterMemberSuccess>(memberNow(id))(route)
  }
  const cancel: Answer = (route) => {
    const bookingId = idOf(route.request().url())
    fake.cancelled.add(bookingId)
    return succeed<BookingResultSuccess>({ bookingId })(route)
  }
  const cancelling = {
    ...fake,
    answers: fake.answers,
    changes,
    people,
    /** 온 대리 취소 */
    cancels: sent,
    cancel,
    /** 예약마다의 취소의 답. 정하지 않으면 취소한다. */
    cancelReplies: new Map<string, Answer>(),
    member,
    /** 회원마다의 조회의 답. 정하지 않으면 지금 값을 준다. */
    memberReplies: new Map<string, Answer>(),
    reviewOf,
    /** 이 회원을 조회한 횟수 */
    reads: (id: string) => server.calls().filter((name) => name === id).length,
  }
  for (const { centerMemberId: id } of PEOPLE) {
    server.always(id, (route) => (cancelling.memberReplies.get(id) ?? member)(route))
  }
  const onCancel: Answer = (route) => {
    const bookingId = idOf(route.request().url())
    sent.push({ bookingId, body: route.request().postDataJSON() as AdminCancelBody })
    return (cancelling.cancelReplies.get(bookingId) ?? cancel)(route)
  }
  server.always('cancel', onCancel)
  return { ...cancelling, onCancel }
}
