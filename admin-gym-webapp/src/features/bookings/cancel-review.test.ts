import { expect, test } from 'vitest'
import type { CenterMember } from '../../../../contracts/generated/admin/types.gen.js'
import {
  cancelBooking,
  cancelEffects,
  compareReview,
  findReview,
  vacancyOf,
  warningOf,
  type ClassTimes,
  type Review,
} from './cancel-review'

type Booking = CenterMember['bookings'][number]
const booking = (more: Partial<Booking> = {}): Booking => ({
  title: '리커버리 요가',
  startsAt: '2027-01-12T12:00:00Z',
  endsAt: '2027-01-12T12:50:00Z',
  status: 'confirmed',
  attendance: null,
  passId: 'p1',
  bookingId: 'b1',
  cancelReview: 'review-1',
  warningRequired: false,
  noteRequired: false,
  ...more,
})
const member = (bookings: Booking[], more: Partial<CenterMember> = {}) => ({ status: 'active', bookings, ...more }) as CenterMember
const review = (more: Partial<Review> = {}): Review => ({ ...findReview(member([booking()]), 'b1')!, ...more })

test('같은 예약이 확정일 때만 찾고, 대조 값과 경고와 사유는 서버가 준 그대로다', () => {
  const found = findReview(member([booking({ bookingId: 'b0' }), booking({ warningRequired: true })]), 'b1')
  expect(found).toMatchObject({ cancelReview: 'review-1', warningRequired: true, noteRequired: false })
  expect(found?.booking.bookingId).toBe('b1')
})

test.each([
  ['없는 예약', booking({ bookingId: 'b2' })],
  ['취소된 예약', booking({ status: 'cancelled' })],
  ['대기', booking({ status: 'waiting' })],
  ['대조 값이 오지 않음', booking({ cancelReview: undefined })],
])('취소할 수 없는 예약: %s', (_, it) => {
  expect(findReview(member([it]), 'b1')).toBeNull()
})

test.each([
  ['모두 같음', {}, review(), '', 'same'],
  ['확정이 아니게 됨', {}, null, '', 'changed'],
  ['대조 값이 바뀜', {}, review({ cancelReview: 'review-2' }), '', 'changed'],
  // 경고가 바뀌면 서버의 대조 값도 바뀐다. 바뀐 예약이라고 말하지 않고 다시 확인받는다.
  ['경고가 생김', {}, review({ cancelReview: 'review-2', warningRequired: true }), '', 'warning'],
  ['경고가 없어짐', { warningRequired: true }, review({ cancelReview: 'review-2' }), '', 'warning'],
  ['사유가 필요해졌는데 비었음', {}, review({ noteRequired: true }), '', 'note'],
  ['사유가 필요해졌고 적었음', {}, review({ noteRequired: true }), '몸이 아파요', 'same'],
] as const)('보내기 직전의 대조: %s', (_, seen, now, note, result) => {
  expect(compareReview(review(seen), now, note)).toBe(result)
})

const times = (asOf: string): ClassTimes => ({
  asOf,
  cancelClosesAt: '2027-01-12T20:00:00+09:00',
  endsAt: '2027-01-12T21:50:00+09:00',
})

test.each([
  ['마감 전', times('2027-01-12T10:59:59.999Z'), 'passes'],
  ['마감 정각', times('2027-01-12T11:00:00Z'), 'stays'],
  ['마감 뒤', times('2027-01-12T21:00:00+09:00'), 'stays'],
  ['수업을 읽지 못함', null, 'unknown'],
] as const)('빈자리 안내: %s', (_, it, result) => {
  expect(vacancyOf(it)).toBe(result)
})

test('정지 중에는 빈자리 안내 대신 자동 확정이 멈춘다고 알린다', () => {
  const lines = cancelEffects(review(), { times: times('2027-01-12T10:00:00Z'), suspended: true, byAppAdmin: true })
  expect(lines).toHaveLength(7)
  expect(lines.slice(4)).toEqual([
    '센터 정지 중에는 빈자리가 나도 대기자가 자동으로 확정되지 않아요. 대기 순서는 그대로예요.',
    '정지 중에도 취소 마감이 되면 남은 대기는 끝나고 대기 종료 알림이 가요.',
    '복구하면 취소 마감 전인 수업만 기존 순서대로 다시 확인해 확정해요.',
  ])
  expect(lines.join()).not.toMatch(/대기 1순위/)
})

const effects = (it: Review, asOf: string | null, byAppAdmin = false) =>
  cancelEffects(it, { times: asOf === null ? null : times(asOf), suspended: false, byAppAdmin })
const LIVE = '2027-01-12T21:49:59+09:00'
const ENDED = '2027-01-12T21:50:00+09:00'
const PAST = '회원에게 지난 기록을 취소했다는 알림이 가요.'
const NOTIFIED = '회원에게 수업 취소 알림이 가요.'

test.each([
  ['직원, 끝나기 전', review(), LIVE, false, NOTIFIED],
  // 직원은 서버가 사유를 요구하면 끝난 수업이다. 일정을 볼 수 없어도 안다.
  ['직원, 끝난 뒤', review({ noteRequired: true }), null, false, PAST],
  // 앱 관리자는 늘 사유가 있어야 해서 그것으로 끝났다고 보지 않는다.
  ['앱 관리자, 끝나기 전', review({ noteRequired: true }), LIVE, true, NOTIFIED],
  ['앱 관리자, 종료 정각', review({ noteRequired: true }), ENDED, true, PAST],
  // 끝났는지 모르면 어느 알림인지 말하지 않는다.
  ['앱 관리자, 수업을 읽지 못함', review({ noteRequired: true }), null, true, '회원에게 알림이 가요.'],
  ['연결이 끊긴 회원', review({ member: member([], { status: 'disconnected' }) }), LIVE, false, '연결이 끊긴 회원에게는 알림이 가지 않아요.'],
  ['탈퇴한 회원', review({ member: member([], { status: 'withdrawn' }) }), LIVE, false, '탈퇴한 회원에게는 알림이 가지 않아요.'],
])('알림 안내: %s', (_, it, asOf, byAppAdmin, line) => {
  expect(effects(it, asOf, byAppAdmin)[2]).toBe(line)
})

test('기간제는 횟수가 바뀌지 않는다고 하고, 예약에 쓴 수강권만 본다', () => {
  const passes = [{ passId: 'p1', kind: 'count' }, { passId: 'p2', kind: 'unlimited' }] as CenterMember['passes']
  const it = (passId: string) => review({ member: member([], { passes }), booking: booking({ passId }) })
  expect(effects(it('p1'), null)[0]).toBe('예약이 취소되고 횟수가 1회 복구돼요.')
  expect(effects(it('p2'), null)[0]).toBe('예약이 취소돼요. 기간제 수강권은 횟수가 바뀌지 않아요.')
})

test('수강권을 볼 수 없으면 기간제인지 몰라 두 경우를 모두 적는다', () => {
  expect(effects(review(), null)[0]).toBe('예약이 취소되고 횟수가 1회 복구돼요. 기간제 수강권은 횟수가 바뀌지 않아요.')
})

test('쓸 수 없는 수강권의 경고는 횟수제인 것을 알 때만 횟수를 말한다', () => {
  const passes = [{ passId: 'p1', kind: 'count' }, { passId: 'p2', kind: 'unlimited' }] as CenterMember['passes']
  const it = (passId: string) => review({ member: member([], { passes }), booking: booking({ passId }) })
  expect(warningOf(it('p1'))).toBe('횟수가 복구돼도 이 수강권은 지금 쓸 수 없어요')
  expect(warningOf(it('p2'))).toBe('이 수강권은 지금 쓸 수 없어요')
  // 수강권을 볼 수 없으면 어느 쪽인지 모른다.
  expect(warningOf(review())).toBe('이 수강권은 지금 쓸 수 없어요')
})

test('네 값을 늘 보낸다. 사유를 비우면 null이고, 결과를 묻는 입력도 같다', () => {
  const target = { bookingId: 'b1', name: '강예시' }
  const plain = cancelBooking('c1', target, review(), '')
  expect(plain.input).toStrictEqual({ bookingId: 'b1', note: null, cancelReview: 'review-1', warningConfirmed: false })
  const warned = cancelBooking('c1', target, review({ warningRequired: true, cancelReview: 'review-2' }), '전화로 요청')
  expect(warned.input).toStrictEqual({ bookingId: 'b1', note: '전화로 요청', cancelReview: 'review-2', warningConfirmed: true })
  expect(plain.rereads).toEqual(['member', 'class', 'classRoster', 'classes'])
})
