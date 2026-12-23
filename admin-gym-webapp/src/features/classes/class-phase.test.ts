import { expect, test } from 'vitest'
import { classTags, coachLabel, endLabel, momentLabel, phaseOf, showsWaiting } from './class-phase'

const time = { startsAt: '2027-01-12T10:00:00Z', endsAt: '2027-01-12T10:50:00Z' }

test.each([
  ['2027-01-12T09:59:59.999Z', 'before'],
  ['2027-01-12T10:00:00Z', 'live'],
  ['2027-01-12T10:49:59.999Z', 'live'],
  ['2027-01-12T10:50:00Z', 'ended'],
  // 같은 시각을 한국 시간으로 적은 글자
  ['2027-01-12T19:00:00+09:00', 'live'],
  ['2027-01-12T19:50:00+09:00', 'ended'],
])('서버의 시각이 %s이면 %s', (asOf, phase) => {
  expect(phaseOf(time, asOf)).toBe(phase)
})

test('상태 표시: 폐강이면 진행 중과 끝남을 붙이지 않고, 미노출은 함께 붙는다', () => {
  const tags = (asOf: string, more: { cancelledAt?: string; isVisible?: boolean } = {}) =>
    classTags({ ...time, cancelledAt: null, isVisible: true, ...more }, asOf).map(({ name }) => name)
  const cancelledAt = '2027-01-11T00:00:00Z'
  expect(tags('2027-01-12T09:00:00Z')).toEqual([])
  expect(tags('2027-01-12T10:00:00Z')).toEqual(['진행 중'])
  expect(tags('2027-01-12T11:00:00Z', { isVisible: false })).toEqual(['끝남', '미노출'])
  expect(tags('2027-01-12T10:00:00Z', { cancelledAt, isVisible: false })).toEqual(['폐강', '미노출'])
})

test('한국 날짜로 자정을 넘겨 끝나면 날짜를 함께 적는다', () => {
  expect(endLabel(time.startsAt, time.endsAt)).toBe('19:50')
  expect(endLabel('2027-01-12T14:30:00Z', '2027-01-12T14:59:00Z')).toBe('23:59')
  expect(endLabel('2027-01-12T14:30:00Z', '2027-01-12T15:30:00Z')).toBe('다음 날 00:30')
  expect(endLabel('2027-01-31T14:30:00Z', '2027-02-02T01:00:00Z')).toBe('2027-02-02 10:00')
})

test('강사 이름, 시각, 대기를 보일지', () => {
  expect([coachLabel('이예시'), coachLabel(''), coachLabel(' ')]).toEqual(['이예시 강사', '강사 미입력', '강사 미입력'])
  expect(momentLabel('2027-01-12T15:00:00Z')).toBe('2027-01-13(수) 00:00')
  expect([showsWaiting(0, 0), showsWaiting(0, 3), showsWaiting(1, 0)]).toEqual([false, true, true])
})
