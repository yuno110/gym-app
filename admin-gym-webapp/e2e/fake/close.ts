import type {
  AdminClassList,
  AdminClassListSuccess,
  ClassCancelBody,
  ClassResultSuccess,
  RosterSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'
import { serveCancel } from './cancel'
import { AS_OF, rosterOf, WEEK } from './classes'

type AdminClass = AdminClassList['classes'][number]
type Answer = Parameters<FakeAuth['always']>[1]

/** 앞의 답이 준 자료를 고쳐 답한다. */
export const edit =
  <T>(answer: Answer, change: (data: T) => T): Answer =>
  (route) =>
    answer({
      ...route,
      request: () => route.request(),
      fulfill: (options: { json: { data: T | null } }) => {
        const { data } = options.json
        return route.fulfill({ ...options, json: { ...options.json, data: data && change(data) } })
      },
    } as unknown as Parameters<Answer>[0])

/**
 * 수업, 명단, 출석, 대리 취소에 더해 폐강을 진짜 서버처럼 답한다. 역할에 맞지 않는 본문은 INVALID_INPUT, 이미 폐강했거나 끝난 수업과
 * 앱 관리자가 본 인원이 다르면 STATE_CHANGED다. 폐강하면 일정, 상세, 명단, 회원의 예약이 함께 바뀐다.
 */
export function serveClose(server: FakeAuth, options: NonNullable<Parameters<typeof serveCancel>[1]> = {}) {
  const { classes = WEEK, byAppAdmin = false } = options
  const fake = serveCancel(server, options)
  /** 다른 사람이 바꾼 것처럼 수업마다 서버의 값을 바꾼다. 인원을 바꾸면 명단도 그만큼이다. */
  const now = new Map<string, Partial<AdminClass>>()
  const clock = { asOf: AS_OF }
  const closes: { classId: string; body: ClassCancelBody }[] = []

  const withNow = ({ classes, ...data }: AdminClassListSuccess['data']) => ({
    ...data,
    asOf: clock.asOf,
    classes: classes.map((it) => ({ ...it, ...now.get(it.classId) })),
  })
  fake.answers.list = fake.usual.list = edit(fake.usual.list, withNow)
  fake.answers.info = fake.usual.info = edit(fake.usual.info, withNow)
  fake.answers.roster = fake.usual.roster = edit<RosterSuccess['data']>(fake.usual.roster, (data) => {
    const change = now.get(data.classId)
    if (!change) return data
    const { confirmed, waiting } = rosterOf({ ...classes.find((it) => it.classId === data.classId)!, ...change })
    return {
      ...data,
      confirmed: change.confirmedCount === undefined ? data.confirmed : confirmed,
      waiting: change.waitingCount === undefined ? data.waiting : waiting,
    }
  })

  const close: Answer = (route) => {
    const { classId, body } = closes.at(-1)!
    const it = { ...classes.find((it) => it.classId === classId)!, ...now.get(classId) }
    const gone = [...fake.cancelled].filter((id) => id.startsWith(`${classId}-b`)).length
    const confirmed = now.get(classId)?.confirmedCount ?? it.confirmedCount - gone
    const counts = 'expectedConfirmedCount' in body ? body : null
    const wrongKeys = byAppAdmin ? !counts || 'reason' in body !== counts.expectedConfirmedCount! > 0 : Object.keys(body).length !== 1
    if (wrongKeys) return reject(400, 'INVALID_INPUT')(route)
    if (it.cancelledAt !== null || Date.parse(clock.asOf) >= Date.parse(it.endsAt)) return reject(409, 'STATE_CHANGED')(route)
    if (counts && (counts.expectedConfirmedCount !== confirmed || counts.expectedWaitingCount !== it.waitingCount)) {
      return reject(409, 'STATE_CHANGED')(route)
    }
    for (const { bookingId } of rosterOf(classes.find((it) => it.classId === classId)!).confirmed) fake.cancelled.add(bookingId)
    now.set(classId, { cancelledAt: clock.asOf, confirmedCount: 0, waitingCount: 0 })
    return succeed<ClassResultSuccess>({ classId })(route)
  }
  const closing = {
    ...fake,
    answers: fake.answers,
    now,
    clock,
    /** 온 폐강 */
    closes,
    close,
    /** 폐강의 답. 정하지 않으면 폐강한다. */
    closeReply: null as Answer | null,
  }
  server.always('cancel', (route) => {
    const [, classId] = /\/classes\/([^/]+)\/cancel$/.exec(new URL(route.request().url()).pathname) ?? []
    if (!classId) return fake.onCancel(route)
    closes.push({ classId, body: route.request().postDataJSON() as ClassCancelBody })
    return (closing.closeReply ?? close)(route)
  })
  return closing
}
