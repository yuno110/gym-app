import { expect, test } from 'vitest'
import type { AdminClassList, Roster } from '../../../../contracts/generated/admin/types.gen.js'
import { closeClass, closeInput, closeTarget, needsCloseReason, whyNotClose } from './close-body'
import type { AdminClass } from './class-phase'

const cls = (more: Partial<AdminClass> = {}) =>
  ({
    classId: 'k9',
    classTypeId: 't1',
    title: '리커버리 요가',
    startsAt: '2027-01-12T12:00:00Z',
    endsAt: '2027-01-12T12:50:00Z',
    cancelledAt: null,
    confirmedCount: 5,
    waitingCount: 1,
    ...more,
  }) as AdminClass
const BEFORE_END = '2027-01-12T21:49:59.999+09:00'
const END = '2027-01-12T21:50:00+09:00'
const info = (more: Partial<AdminClass> = {}, asOf = BEFORE_END) => ({ asOf, classes: [cls(more)] }) as AdminClassList
const roster = (confirmed: number, waiting: number, more: Partial<Roster> = {}) =>
  ({
    classId: 'k9',
    classTypeId: 't1',
    startsAt: '2027-01-12T21:00:00+09:00',
    endsAt: '2027-01-12T21:50:00+09:00',
    confirmed: Array(confirmed).fill({}),
    waiting: Array(waiting).fill({}),
    ...more,
  }) as Roster

test('인원은 명단에서 세고, 명단이 없으면 수업 정보의 인원을 쓴다', () => {
  expect(closeTarget(info(), roster(8, 2))).toMatchObject({ classId: 'k9', title: '리커버리 요가', confirmed: 8, waiting: 2 })
  expect(closeTarget(info(), null)).toMatchObject({ confirmed: 5, waiting: 1 })
})

test('수업 정보를 읽지 못해도 명단으로 시각과 인원을 안다. 이름은 모른다', () => {
  const target = closeTarget(null, roster(3, 0))
  expect(target).toMatchObject({ startsAt: '2027-01-12T21:00:00+09:00', confirmed: 3, waiting: 0 })
  expect(target).toHaveProperty('title', undefined)
})

test.each([
  ['둘 다 읽지 못함', null, null],
  ['두 조회 사이에 시각이 바뀜', info(), roster(8, 2, { startsAt: '2027-01-12T20:00:00+09:00' })],
])('폐강할 것을 정하지 못한다: %s', (_, one, other) => {
  expect(closeTarget(one, other)).toBeNull()
})

test.each([
  ['이미 폐강', info({ cancelledAt: '2027-01-12T01:00:00Z' }), 'changed'],
  ['종료 정각', info({}, END), 'changed'],
  ['종료 바로 앞', info(), 'k9'],
])('그사이 바뀜: %s', (_, one, result) => {
  const target = closeTarget(one, roster(0, 0))
  expect(target === 'changed' ? target : target?.classId).toBe(result)
})

const people = (confirmed: number, waiting: number) => ({ classId: 'k9', title: '리커버리 요가', startsAt: END, endsAt: END, confirmed, waiting })

test.each([
  ['직원', false, people(8, 2), {}],
  // 0명이면 사유를 적었어도 키를 보내지 않는다.
  ['앱 관리자, 대기만 있음', true, people(0, 1), { expectedConfirmedCount: 0, expectedWaitingCount: 1 }],
  ['앱 관리자, 확정이 있음', true, people(1, 0), { expectedConfirmedCount: 1, expectedWaitingCount: 0, reason: '강사 사정' }],
])('보내는 값: %s', (_, byAppAdmin, target, input) => {
  expect(closeInput(byAppAdmin, target, '강사 사정')).toStrictEqual(input)
  // 결과를 묻는 입력도 보낸 것과 같다.
  expect(closeClass('c1', target, closeInput(byAppAdmin, target, '강사 사정')).input).toStrictEqual({ classId: 'k9', ...input })
  expect(needsCloseReason(byAppAdmin, target)).toBe('reason' in input)
})

const ENDED = '끝난 수업은 폐강할 수 없어요. 예약을 하나씩 대리 취소해 주세요.'
const LOST = '폐강됐는지 확인하지 못했어요. 다시 폐강하지 마세요.'
const ALREADY = '이미 폐강한 수업이에요.'
const cancelledAt = '2027-01-12T01:00:00Z'

test.each([
  ['끝나기 전', cls(), BEFORE_END, false, null],
  ['종료 정각', cls(), END, false, ENDED],
  ['폐강', cls({ cancelledAt }), BEFORE_END, false, ALREADY],
  ['폐강하고 끝난 때', cls({ cancelledAt }), END, false, ALREADY],
  ['결과 모름', cls(), BEFORE_END, true, LOST],
  ['결과를 모르다 다시 읽으니 폐강돼 있음', cls({ cancelledAt }), BEFORE_END, true, ALREADY],
  ['수업 정보를 모름', undefined, undefined, false, null],
  ['수업 정보도 결과도 모름', undefined, undefined, true, LOST],
])('막힌 까닭: %s', (_, it, asOf, isLost, why) => {
  expect(whyNotClose(it, asOf, isLost)).toBe(why)
})
