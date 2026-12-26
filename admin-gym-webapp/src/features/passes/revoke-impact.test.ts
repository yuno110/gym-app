import { afterEach, expect, test, vi } from 'vitest'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import { queryClient, queryKeys, rereadQueries, type QueryName } from '@/lib/query'
import type { PassTarget } from './pass-facts'
import { revoke, revokeEffects, revokeFacts, upcomingBookings } from './revoke-impact'

const sent = vi.hoisted(() => vi.fn())
vi.mock('../../../../contracts/generated/admin/sdk.gen.js', () => ({ revokePass: sent }))
afterEach(() => sent.mockReset())

type Booking = CenterMember['bookings'][number]
type Pass = PassTarget['pass']

/** 한국 시각으로 적은 예약 */
const booking = (startsAt: string, more: Partial<Booking> = {}): Booking => ({
  title: '매트 베이직',
  startsAt: new Date(`${startsAt}:00+09:00`).toISOString(),
  endsAt: new Date(`${startsAt}:00+09:00`).toISOString(),
  status: 'confirmed',
  attendance: null,
  passId: 'p1',
  ...more,
})
const target = (bookings: Booking[], member: Partial<CenterMember> = {}, pass: Partial<Pass> = {}) =>
  ({
    member: { name: '알렉산드라', phone: '01000000106', status: 'active', today: '2027-01-12', bookings, ...member },
    pass: { passId: 'p1', name: '그룹 10회권', kind: 'count', startsOn: '2027-01-04', endsOn: '2027-04-03', ...pass },
  }) as PassTarget

test.each([
  ['어제 23:59', '2027-01-11T23:59', {}, [0, 0, 0]],
  ['오늘 00:00', '2027-01-12T00:00', {}, [1, 0, 1]],
  ['오늘 23:59', '2027-01-12T23:59', {}, [1, 0, 1]],
  ['내일 00:00', '2027-01-13T00:00', {}, [1, 0, 0]],
  ['오늘 대기', '2027-01-12T20:00', { status: 'waiting' }, [0, 1, 1]],
  ['내일 대기', '2027-01-13T20:00', { status: 'waiting' }, [0, 1, 0]],
  ['오늘 이미 시작해 출석까지 체크함', '2027-01-12T07:00', { attendance: 'present' }, [1, 0, 1]],
  ['취소된 예약', '2027-01-13T10:00', { status: 'cancelled' }, [0, 0, 0]],
  ['끝난 대기', '2027-01-13T10:00', { status: 'expired' }, [0, 0, 0]],
  ['다른 수강권', '2027-01-13T10:00', { passId: 'p2' }, [0, 0, 0]],
  ['수강권을 모르는 예약', '2027-01-13T10:00', { passId: undefined }, [0, 0, 0]],
] as [string, string, Partial<Booking>, number[]][])('참고 건수: %s', (_, startsAt, more, counts) => {
  const { confirmed, waiting, todays } = upcomingBookings(target([booking(startsAt, more)]))
  expect([confirmed, waiting, todays.length]).toEqual(counts)
})

test('오늘은 PC의 날짜가 아니라 서버가 준 날짜다', () => {
  const later = [booking('2027-01-12T10:00'), booking('2027-01-20T10:00')]
  expect(upcomingBookings(target(later, { today: '2027-01-20' }))).toMatchObject({ confirmed: 1, todays: [later[1]] })
})

test('누구의 어느 수강권인지와 오늘 수업의 시작 시각을 보인다', () => {
  const bookings = [
    booking('2027-01-12T07:00', { title: '모닝 리포머' }),
    booking('2027-01-14T19:00'),
    booking('2027-01-16T10:00', { status: 'waiting' }),
  ]
  expect(revokeFacts(target(bookings))).toEqual([
    { name: '회원', lines: ['알렉산드라', '010-0000-0106'] },
    { name: '수강권', lines: ['그룹 10회권', '2027-01-04 ~ 2027-04-03'] },
    { name: '오늘 이후 예약', lines: ['예약 2건 · 대기 1건', '오늘 07:00 모닝 리포머'] },
  ])
})

test('회수하면 생기는 일: 횟수제이고 오늘 수업이 있을 때', () => {
  expect(revokeEffects(target([booking('2027-01-12T07:00')]))).toEqual([
    '시작 전인 예약과 대기가 모두 취소돼요. 취소된 예약의 횟수는 기록에 복구로 남아요.',
    '오늘 이미 시작한 수업의 예약은 취소되지 않아요.',
    '예정된 홀딩은 취소되고, 진행 중인 홀딩은 오늘로 끝나요.',
    '회원 앱의 수강권 목록에서 사라져요.',
    '회원에게 수강권 변경 알림이 가요. 취소되는 예약이나 대기가 있으면 그 알림도 가요.',
    '되돌릴 수 없어요. 다시 쓰게 하려면 새로 등록해야 해요.',
  ])
})

test('기간제는 횟수가 복구된다고 하지 않고, 오늘 수업이 없으면 이미 시작한 수업을 말하지 않는다', () => {
  const lines = revokeEffects(target([booking('2027-01-13T07:00')], {}, { kind: 'unlimited' }))
  expect(lines[0]).toBe('시작 전인 예약과 대기가 모두 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요.')
  expect(lines[1]).toBe('예정된 홀딩은 취소되고, 진행 중인 홀딩은 오늘로 끝나요.')
})

const [CONFIRMED, WAITING] = [booking('2027-01-13T10:00'), booking('2027-01-13T10:00', { status: 'waiting' })]
const [TODAY, WAITS_TODAY] = [booking('2027-01-12T07:00'), booking('2027-01-12T07:00', { status: 'waiting' })]
const MAYBE = '회원에게 수강권 변경 알림이 가요. 취소되는 예약이나 대기가 있으면 그 알림도 가요.'
test.each([
  ['예약도 대기도 없음', [], 'active', '회원에게 수강권 변경 알림이 가요.'],
  ['예약만', [CONFIRMED], 'active', '회원에게 수강권 변경과 예약 취소 알림이 가요.'],
  ['대기만', [WAITING], 'active', '회원에게 수강권 변경과 대기 종료 알림이 가요.'],
  ['둘 다', [CONFIRMED, WAITING], 'active', '회원에게 수강권 변경, 예약 취소, 대기 종료 알림이 가요.'],
  ['예약이 오늘 것만 남음', [TODAY], 'active', MAYBE],
  ['대기가 오늘 것만 남음', [WAITS_TODAY], 'active', MAYBE],
  ['예약은 오늘 것만, 대기는 내일 것', [TODAY, WAITING], 'active', MAYBE],
  ['예약은 내일 것, 대기는 오늘 것만', [CONFIRMED, WAITS_TODAY], 'active', MAYBE],
  ['오늘과 내일의 예약', [TODAY, CONFIRMED], 'active', '회원에게 수강권 변경과 예약 취소 알림이 가요.'],
  ['오늘과 내일의 예약과 대기', [TODAY, CONFIRMED, WAITS_TODAY, WAITING], 'active', '회원에게 수강권 변경, 예약 취소, 대기 종료 알림이 가요.'],
  ['연결 끊김, 오늘 예약', [TODAY], 'disconnected', '등록된 회원이 아니어서 알림은 가지 않아요.'],
  ['연결 끊김', [CONFIRMED], 'disconnected', '등록된 회원이 아니어서 알림은 가지 않아요.'],
  ['탈퇴', [], 'withdrawn', '등록된 회원이 아니어서 알림은 가지 않아요.'],
] as [string, Booking[], CenterMember['status'], string][])('알림: %s', (_, bookings, status, line) => {
  expect(revokeEffects(target(bookings, { status })).at(-2)).toBe(line)
})

test('직원의 본문에는 reason이라는 키가 없고, 앱 관리자의 것에는 있다', () => {
  const [byStaff, byAppAdmin] = [revoke('c1', target([])), revoke('c1', target([]), '환불 요청')]
  expect(byStaff.input).toStrictEqual({ passId: 'p1' })
  expect(byAppAdmin.input).toStrictEqual({ passId: 'p1', reason: '환불 요청' })
  for (const command of [byStaff, byAppAdmin]) void command.send({} as Parameters<typeof command.send>[0], 'r1')
  expect(sent.mock.calls.map(([options]) => options)).toStrictEqual([
    { path: { centerId: 'c1', passId: 'p1' }, body: { requestId: 'r1' } },
    { path: { centerId: 'c1', passId: 'p1' }, body: { reason: '환불 요청', requestId: 'r1' } },
  ])
})

test('끝나면 회원과 수업, 명단을 다시 읽고, 늦게 알면 누구의 어느 수강권인지 말한다', () => {
  expect(revoke('c1', target([]))).toMatchObject({
    operation: 'revoke_pass',
    confirm: 'x8',
    rereads: ['member', 'classes', 'class', 'classRoster'],
    label: { name: '알렉산드라 그룹 10회권', done: '수강권을 회수했어요' },
  })
})

test('회수한 뒤 다시 읽는 것: 읽어 둔 그 센터의 회원, 일정, 수업, 명단이 모두 옛것이 되고 나머지는 그대로다', () => {
  const keyOf = (name: QueryName, centerId = 'c1') => queryKeys.center(1, 1, centerId, name, 'x')
  const names: QueryName[] = ['member', 'classes', 'class', 'classRoster', 'classTypes', 'notices']
  for (const name of names) queryClient.setQueryData(keyOf(name), '회수하기 전')
  queryClient.setQueryData(keyOf('classes', 'c2'), '다른 센터')
  rereadQueries('c1', revoke('c1', target([])).rereads)
  const isOld = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated
  expect(names.filter((name) => isOld(keyOf(name)))).toEqual(['member', 'classes', 'class', 'classRoster'])
  expect(isOld(keyOf('classes', 'c2'))).toBe(false)
  queryClient.clear()
})
