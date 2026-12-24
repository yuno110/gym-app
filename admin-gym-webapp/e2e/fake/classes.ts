import type {
  AdminClassList,
  AdminClassListSuccess,
  AttendanceBody,
  BookingResultSuccess,
  Roster,
  RosterEntry,
  RosterSuccess,
} from '../../../contracts/generated/admin/types.gen.js'
import { reject, succeed, type FakeAuth } from './auth'

// 시안(flow-4-classes.html)의 한 주와 같은 자료다. 이름은 모두 지어낸 것이다.
// 서버의 지금은 2027-01-12(화) 19:20이다. 시험을 돌리는 PC의 날짜와 달라 "오늘" 맞추기를 늘 거친다.

type AdminClass = AdminClassList['classes'][number]

export const TODAY = '2027-01-12'
export const AS_OF = '2027-01-12T19:20:00+09:00'

const DAY = 24 * 60
const before = (instant: string, minutes: number) => new Date(Date.parse(instant) - minutes * 60_000).toISOString()

export function adminClass(classId: string, startsAt: string, title: string, more: Partial<AdminClass> = {}): AdminClass {
  const yoga = title.includes('요가') || title.includes('스트레칭') || title.includes('강사')
  return {
    classId,
    title,
    startsAt: before(startsAt, 0),
    endsAt: before(startsAt, -50),
    classTypeId: yoga ? 'type-yoga' : 'type-pilates',
    classTypeName: yoga ? '요가' : '그룹 필라테스',
    instructorName: '박샘플',
    description: '리포머로 균형과 코어를 다지는 수업이에요.',
    capacity: 10,
    waitCapacity: 0,
    confirmedCount: 0,
    waitingCount: 0,
    isVisible: true,
    cancelledAt: null,
    opensAt: before(startsAt, 7 * DAY),
    bookingClosesAt: before(startsAt, 30),
    cancelClosesAt: before(startsAt, 60),
    remindAt: before(startsAt, 60),
    ...more,
  }
}

const at = (day: number, time: string) => `2027-01-${day}T${time}:00+09:00`

export const LIVE = adminClass('k7', at(12, '19:00'), '저녁 리포머 밸런스', { instructorName: '이예시', confirmedCount: 8, capacity: 8, waitCapacity: 3 })
export const FULL = adminClass('k9', at(12, '21:00'), '리커버리 요가', { instructorName: '최보기', confirmedCount: 8, capacity: 8, waitingCount: 2, waitCapacity: 3 })
export const CLOSED = adminClass('k5', at(12, '12:00'), '점심 스트레칭', { instructorName: '최보기', cancelledAt: '2027-01-11T10:00:00+09:00' })
export const HIDDEN = adminClass('k6', at(12, '17:00'), '강사 연습 수업', { instructorName: '최보기', isVisible: false })
export const ENDED = adminClass('k3', at(12, '07:00'), '모닝 리포머', { instructorName: '이예시', confirmedCount: 8, capacity: 8 })
export const BEFORE = adminClass('k8', at(12, '20:00'), '체형 교정을 위한 소도구 필라테스 집중 클래스', { confirmedCount: 7, capacity: 8 })

export const WEEK: AdminClass[] = [
  adminClass('k1', at(11, '10:00'), '매트 베이직', { confirmedCount: 6 }),
  adminClass('k2', at(11, '19:00'), '리커버리 요가', { instructorName: '최보기', confirmedCount: 9, waitCapacity: 3 }),
  ENDED,
  adminClass('k4', at(12, '10:00'), '매트 베이직', { confirmedCount: 5 }),
  CLOSED,
  HIDDEN,
  LIVE,
  BEFORE,
  FULL,
  adminClass('k10', at(13, '10:00'), '매트 베이직', { confirmedCount: 4 }),
  adminClass('k13', at(14, '10:00'), '강사 연습 수업', { instructorName: '최보기', isVisible: false }),
  adminClass('k11', at(14, '19:00'), '저녁 리포머 밸런스', { instructorName: '이예시', confirmedCount: 6, capacity: 8, waitCapacity: 3 }),
  adminClass('k12', at(16, '10:00'), '주말 매트 베이직', { confirmedCount: 6, capacity: 6, waitingCount: 1, waitCapacity: 3 }),
]

export const classList = (classes: AdminClass[], more: Partial<AdminClassList> = {}): AdminClassList => ({
  today: TODAY,
  asOf: AS_OF,
  classes,
  ...more,
})

// members.ts의 회원과 같은 사람이다. 명단과 회원 상세를 오가도 이름이 같다.
const ATTENDEES = [
  ['m7', '이샘플'],
  ['m2', '김가상'],
  ['m1', '강예시'],
  ['m9', '최가상'],
  ['m6', '알렉산드라 마리아 가상로바'],
  ['m3', '김가상'],
  ['m10', '한예제'],
  ['m11', '허보기'],
  ['m12', '노샘플'],
  ['m13', '문가상'],
] as const

const entry = (classId: string, index: number, centerMemberId: string, name: string, more: Partial<RosterEntry> = {}): RosterEntry => ({
  attendance: null,
  bookingId: `${classId}-b${index + 1}`,
  centerMemberId,
  name,
  status: 'confirmed',
  waitNo: null,
  ...more,
})

const MARKS: RosterEntry['attendance'][] = ['present', 'present', 'absent', 'present']

/** 수업의 인원만큼 채운 명단. k7은 네 명을 체크했고 넷째는 대기에서 확정됐다. */
export function rosterOf(it: AdminClass, more: Partial<Roster> = {}): Roster {
  const { classId, classTypeId, startsAt, endsAt, confirmedCount, waitingCount } = it
  const checked = classId === LIVE.classId
  return {
    classId,
    classTypeId,
    startsAt,
    endsAt,
    confirmed: ATTENDEES.slice(0, confirmedCount).map(([id, name], index) =>
      entry(classId, index, id, name, checked ? { attendance: MARKS[index] ?? null, waitNo: index === 3 ? '7' : null } : {}),
    ),
    // 순번과 다른 비교값이다. 화면에 나오면 안 된다.
    waiting: ['윤가상', '조예시']
      .slice(0, waitingCount)
      .map((name, index) => entry(classId, index + 20, `m${index + 21}`, name, { status: 'waiting', waitNo: String(41 + index * 7) })),
    ...more,
  }
}

/**
 * 수업의 두 조회에 진짜 서버처럼 답한다. 기간은 한국 날짜로 거르고, 없는 수업은 403이다.
 * 기간 조회(list), 수업 한 건(info), 명단(roster)의 답은 저마다 바꿀 수 있고, 온 것은 차례로 적힌다.
 */
export function serveClasses(server: FakeAuth, classes = WEEK, more: Partial<AdminClassList> = {}) {
  type Answer = Parameters<FakeAuth['always']>[1]
  const answers: Record<'list' | 'info' | 'roster', Answer> = {
    list: (route) => {
      const query = new URL(route.request().url()).searchParams
      const start = (name: string) => Date.parse(`${query.get(name)}T00:00:00+09:00`)
      const found = classes.filter((it) => Date.parse(it.startsAt) >= start('fromDate') && Date.parse(it.startsAt) < start('untilDate'))
      return succeed<AdminClassListSuccess>(classList(found, more))(route)
    },
    info: (route) => {
      const found = classes.filter(({ classId }) => route.request().url().endsWith(`?classIds=${classId}`))
      return found.length === 1
        ? succeed<AdminClassListSuccess>(classList(found, more))(route)
        : reject(403, 'ACCESS_DENIED')(route)
    },
    roster: (route) => {
      const found = classes.find(({ classId }) => route.request().url().endsWith(`/classes/${classId}/roster`))
      return found ? succeed<RosterSuccess>(rosterOf(found))(route) : reject(403, 'ACCESS_DENIED')(route)
    },
  }
  const usual = { ...answers }
  /** 온 조회. 기간 조회는 "2027-01-12~2027-01-13"처럼 보낸 두 날짜로 적는다. */
  const calls: string[] = []
  server.always('classes', (route) => {
    const query = new URL(route.request().url()).searchParams
    const byId = query.has('classIds')
    calls.push(byId ? 'info' : `${query.get('fromDate')}~${query.get('untilDate')}`)
    return answers[byId ? 'info' : 'list'](route)
  })
  server.always('roster', (route) => {
    calls.push('roster')
    return answers.roster(route)
  })
  return {
    answers,
    usual,
    calls,
    count: (name: string) => calls.filter((call) => call === name).length,
  }
}

/** 풀 때까지 답을 붙들어 둔다. */
export function held(answer: Parameters<FakeAuth['always']>[1]) {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  return { answer: ((route) => released.then(() => answer(route))) as typeof answer, release: () => release() }
}

type Mark = 'present' | 'absent'

/**
 * 수업의 두 조회에 더해 출석을 진짜 서버처럼 저장한다. 저장한 값은 다음 명단에 나온다.
 * answer를 바꾸면 거절하거나 끊을 수 있고, 온 것은 예약과 본문으로 차례로 적힌다.
 */
export function serveAttendance(server: FakeAuth, classes = WEEK) {
  type Answer = Parameters<FakeAuth['always']>[1]
  const marks = new Map<string, Mark>()
  const cancelled = new Set<string>()
  // 일정과 수업 정보의 확정 인원도 취소된 만큼 줄어든다.
  const counted = classes.map((it) => ({
    ...it,
    get confirmedCount() {
      return it.confirmedCount - [...cancelled].filter((id) => id.startsWith(`${it.classId}-b`)).length
    },
  }))
  const fake = serveClasses(server, counted)
  const sent: { bookingId: string; body: AttendanceBody }[] = []
  const rosterNow = (it: AdminClass) => {
    const roster = rosterOf(it)
    const confirmed = roster.confirmed
      .filter(({ bookingId }) => !cancelled.has(bookingId))
      .map((entry) => ({ ...entry, attendance: marks.get(entry.bookingId) ?? entry.attendance }))
    return { ...roster, confirmed }
  }
  fake.answers.roster = fake.usual.roster = (route) => {
    const found = classes.find(({ classId }) => route.request().url().endsWith(`/classes/${classId}/roster`))
    return found ? succeed<RosterSuccess>(rosterNow(found))(route) : reject(403, 'ACCESS_DENIED')(route)
  }
  const save: Answer = (route) => {
    const bookingId = new URL(route.request().url()).pathname.split('/').at(-2)!
    marks.set(bookingId, (route.request().postDataJSON() as AttendanceBody).attendance)
    return succeed<BookingResultSuccess>({ bookingId })(route)
  }
  const attendance = {
    ...fake,
    /** 다른 사람이 체크했거나 예약이 취소된 것처럼 서버의 값을 바꾼다. */
    marks,
    cancelled,
    sent,
    save,
    /** 예약마다의 답. 정하지 않으면 저장한다. */
    replies: new Map<string, Answer>(),
  }
  server.always('attendance', (route) => {
    const bookingId = new URL(route.request().url()).pathname.split('/').at(-2)!
    sent.push({ bookingId, body: route.request().postDataJSON() as AttendanceBody })
    return (attendance.replies.get(bookingId) ?? save)(route)
  })
  return attendance
}

/** 열 명이 모두 확인 전인 진행 중 수업 */
export const TEN = adminClass('k14', at(12, '19:00'), '저녁 매트 베이직', { confirmedCount: 10 })
