import { expect, test } from 'vitest'
import { isSameClass, latestToday } from './classes-queries'

const response = (today: string, asOf: string) => ({ today, asOf, classes: [] })

test('오늘 맞추기: 서버의 오늘을 배우고, 가장 늦게 조회한 응답을 따른다', () => {
  expect(latestToday(null, undefined)).toBeNull()
  const first = latestToday(null, response('2027-01-12', '2027-01-12T14:59:59Z'))
  expect(first).toEqual({ today: '2027-01-12', asOf: '2027-01-12T14:59:59Z' })
  expect(latestToday(first, response('2027-01-13', '2027-01-12T15:00:00.1Z'))?.today).toBe('2027-01-13')
})

test('오늘 맞추기: 남아 있던 옛 응답이나 같은 응답은 그대로 두어 다시 그리지 않는다', () => {
  const known = { today: '2027-01-13', asOf: '2027-01-12T15:00:00Z' }
  expect(latestToday(known, response('2027-01-12', '2027-01-12T14:00:00Z'))).toBe(known)
  expect(latestToday(known, response('2027-01-13', '2027-01-13T00:00:00+09:00'))).toBe(known)
  expect(latestToday(known, undefined)).toBe(known)
})

test('두 응답 맞추기: 시작, 종료, 종류를 견주고, 같은 때를 다르게 적은 글자는 같다', () => {
  const one = { startsAt: '2027-01-12T10:00:00Z', endsAt: '2027-01-12T10:50:00Z', classTypeId: 't1' }
  expect(isSameClass(one, { ...one, startsAt: '2027-01-12T19:00:00+09:00' })).toBe(true)
  expect(isSameClass(one, { ...one, startsAt: '2027-01-12T10:10:00Z' })).toBe(false)
  expect(isSameClass(one, { ...one, endsAt: '2027-01-12T11:00:00Z' })).toBe(false)
  expect(isSameClass(one, { ...one, classTypeId: 't2' })).toBe(false)
})
