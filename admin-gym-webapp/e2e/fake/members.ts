import type { Page } from '@playwright/test'
import type {
  Center,
  CenterMember,
  CenterMemberSuccess,
  MemberList,
  MemberListSuccess,
  MemberQueryBody,
} from '../../../contracts/generated/admin/types.gen.js'
import { succeed, type FakeAuth } from './auth'

// 시안(flow-3-members.html)의 회원과 예약. 사람과 번호는 모두 지어낸 것이다.

export const TODAY = '2027-01-12'

type Person = CenterMember
type Booking = CenterMember['bookings'][number]
type Pass = NonNullable<CenterMember['passes']>[number]

const person = (
  centerMemberId: string,
  name: string,
  last: string,
  birthDate: string,
  gender: Person['gender'],
  status: Person['status'] = 'active',
): Person => ({
  centerMemberId,
  name,
  phone: `82100000${last}`,
  birthDate,
  gender,
  status,
  today: TODAY,
  passes: [],
  bookings: [],
})

/** 쓰고 있는 횟수제 수강권. 기간은 2027-01-04 ~ 2027-04-03 */
export const pass = (more: Partial<Pass> = {}): Pass => ({
  passId: 'p1',
  name: '그룹 10회권',
  kind: 'count',
  startsOn: '2027-01-04',
  endsOn: '2027-04-03',
  remainingUses: 2,
  totalUses: 10,
  revokedAt: null,
  classTypeIds: ['t2', 't3'],
  cancelLimit: 5,
  cancelsLeft: 5,
  holdCountLimit: 2,
  holdsLeft: 2,
  holdDaysLimit: 14,
  holdDaysLeft: 14,
  holds: [],
  history: [],
  ...more,
})

export const monthPass = (more: Partial<Pass> = {}) =>
  pass({
    passId: 'p2',
    name: '요가 1개월권',
    kind: 'unlimited',
    startsOn: '2026-12-01',
    endsOn: '2026-12-31',
    remainingUses: null,
    totalUses: null,
    ...more,
  })

/** 한국 시각으로 적은 50분 수업의 예약. 서버처럼 UTC로 바꿔 준다. */
export function booking(classId: string, date: string, start: string, title: string, more: Partial<Booking> = {}): Booking {
  const startsAt = new Date(`${date}T${start}:00+09:00`)
  return {
    title,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 50 * 60_000).toISOString(),
    status: 'confirmed',
    attendance: null,
    classId,
    passId: 'p1',
    bookingId: `b-${classId}`,
    cancelReview: '0'.repeat(64),
    warningRequired: false,
    noteRequired: false,
    ...more,
  }
}

const present = { attendance: 'present' } as const
const week = [
  booking('k1', '2027-01-11', '10:00', '매트 베이직', present),
  booking('k2', '2027-01-11', '19:00', '리커버리 요가', present),
  booking('k3', '2027-01-12', '07:00', '모닝 리포머', present),
  booking('k4', '2027-01-12', '10:00', '매트 베이직', present),
  booking('k7', '2027-01-12', '19:00', '저녁 리포머 밸런스', { attendance: 'absent' }),
  booking('k8', '2027-01-12', '20:00', '체형 교정을 위한 소도구 필라테스 집중 클래스'),
  booking('k9', '2027-01-12', '21:00', '리커버리 요가'),
  booking('k10', '2027-01-13', '10:00', '매트 베이직'),
  booking('k11', '2027-01-14', '19:00', '저녁 리포머 밸런스'),
  booking('k12', '2027-01-16', '10:00', '주말 매트 베이직'),
]

/** 시안의 회원 열셋. 서버처럼 이름순이다. */
export const PEOPLE: Person[] = [
  { ...person('m1', '강예시', '0101', '1990-01-15', 'female'), passes: [pass({ remainingUses: 0 })], bookings: week },
  person('m2', '김가상', '0102', '1988-03-12', 'male'),
  person('m3', '김가상', '0103', '1995-07-02', 'female'),
  {
    ...person('m4', '노샘플', '0104', '1994-11-30', 'male', 'disconnected'),
    passes: [pass({ startsOn: '2026-09-01', endsOn: '2026-12-07', revokedAt: '2026-11-12T05:20:00Z' })],
  },
  person('m13', '문예제', '0108', '1979-05-19', 'female', 'withdrawn'),
  {
    ...person('m5', '서보기', '0105', '1985-05-21', 'female'),
    passes: [
      pass({
        endsOn: '2027-04-10',
        remainingUses: 9,
        holds: [
          { holdId: 'h1', startsOn: TODAY, requestedEnd: '2027-01-18', effectiveEnd: '2027-01-18', status: 'ongoing' },
        ],
      }),
    ],
    bookings: [booking('k1', '2027-01-11', '10:00', '매트 베이직', present)],
  },
  {
    ...person('m6', '알렉산드라 마리아 가상로바', '0106', '1993-09-08', 'female'),
    passes: [pass(), monthPass()],
    bookings: [
      booking('k1', '2027-01-11', '10:00', '매트 베이직', present),
      booking('k3', '2027-01-12', '07:00', '모닝 리포머', present),
      booking('k4', '2027-01-12', '10:00', '매트 베이직', { attendance: 'absent' }),
      booking('k7', '2027-01-12', '19:00', '저녁 리포머 밸런스'),
      booking('k8', '2027-01-12', '20:00', '체형 교정을 위한 소도구 필라테스 집중 클래스'),
      booking('k9', '2027-01-12', '21:00', '리커버리 요가'),
      booking('k11', '2027-01-14', '19:00', '저녁 리포머 밸런스'),
      booking('k12', '2027-01-16', '10:00', '주말 매트 베이직', { status: 'waiting' }),
    ],
  },
  person('m7', '이샘플', '0107', '1997-02-14', 'female'),
  {
    ...person('m8', '정보기', '0108', '1989-12-03', 'male', 'withdrawn'),
    passes: [monthPass({ startsOn: '2026-08-01', endsOn: '2026-08-31' })],
  },
  person('m9', '최가상', '0109', '2000-06-25', 'male'),
  person('m10', '한예제', '0110', '1991-08-17', 'female'),
  person('m11', '허보기', '0111', '1986-04-09', 'male'),
  person('m12', '황보샘플', '0112', '1998-10-28', 'female'),
]

export const personOf = (id: string) => PEOPLE.find(({ centerMemberId }) => centerMemberId === id)!

/** 등록된 회원 여럿. n1부터 이름순이다. */
export const crowd = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    person(`n${index + 1}`, `이가상 ${index + 1}`, String(index + 1).padStart(4, '0'), '1990-01-15', 'female'),
  )

/** 서버가 받는 가장 긴 이름(100자). 띄어 쓴 것과 붙여 쓴 것 */
export const LONG_NAMES = { spaced: '가나다라 '.repeat(20).trim() + '마', joined: '가나다라마'.repeat(20) }

/** 서버의 조건: 이름은 대소문자를 가리지 않는 일부, 번호는 저장한 꼴과 010 꼴의 일부 */
function search(people: Person[], { name, phoneDigits, statuses }: MemberQueryBody): MemberList {
  return people
    .filter(
      (it) =>
        (!name || it.name.toLowerCase().includes(name.toLowerCase())) &&
        (!phoneDigits || [it.phone, it.phone.replace(/^82/, '0')].some((phone) => phone.includes(phoneDigits))) &&
        (!statuses || statuses.includes(it.status)),
    )
    .map(({ centerMemberId, name, phone, birthDate, status }) => ({ centerMemberId, name, phone, birthDate, status }))
}

/** 권한이 없는 키를 서버처럼 아예 뺀다. */
function visibleTo(member: Person, permissions: Center['permissions']): Person {
  const has = (permission: Center['permissions'][number]) => permissions.includes(permission)
  const { passes, ...rest } = member
  return {
    ...rest,
    ...(has('pass_read') && { passes }),
    bookings: member.bookings.map(
      ({ classId, passId, bookingId, cancelReview, warningRequired, noteRequired, ...booking }) => ({
        ...booking,
        ...(has('schedule_read') && { classId }),
        ...(has('pass_read') && { passId }),
        ...(has('booking_manage') && { bookingId }),
        ...(has('booking_manage') && booking.status === 'confirmed' && { cancelReview, warningRequired, noteRequired }),
      }),
    ),
  }
}

const EVERYTHING: Center['permissions'] = ['member_read', 'pass_read', 'schedule_read', 'booking_manage']

/** 회원 목록과 상세의 조회에 이 사람들로 답한다. permissions는 코치의 것이고, 주지 않으면 최고 관리자처럼 모두 준다. */
export function useMembers(server: FakeAuth, people = PEOPLE, permissions = EVERYTHING) {
  server.always('query', (route) =>
    succeed<MemberListSuccess>(search(people, route.request().postDataJSON() as MemberQueryBody))(route),
  )
  for (const member of people) {
    server.always(member.centerMemberId, succeed<CenterMemberSuccess>(visibleTo(member, permissions)))
  }
}

export const parts = (page: Page) => {
  const list = page.getByRole('region', { name: '회원 목록' })
  const detail = page.getByRole('region', { name: '회원 상세' })
  return {
    main: page.getByRole('main'),
    list,
    detail,
    rows: list.getByRole('listitem'),
    title: page.getByRole('heading', { name: '회원 목록', level: 1 }),
    /** 회원의 이름. 읽는 동안에는 "회원 상세"다. */
    name: detail.getByRole('heading', { level: 2 }),
    count: list.getByText(/^\d+명$/),
    nameField: page.getByRole('searchbox', { name: '이름으로 찾기' }),
    phoneField: page.getByRole('searchbox', { name: '휴대폰 번호로 찾기' }),
    oneField: page.getByRole('searchbox', { name: '이름이나 번호로 찾기' }),
    status: (name: string) => list.getByRole('checkbox', { name, exact: true }),
    passes: detail.getByRole('region', { name: '수강권' }),
    bookings: detail.getByRole('listitem'),
  }
}
