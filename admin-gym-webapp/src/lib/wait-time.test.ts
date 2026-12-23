import { expect, test } from 'vitest'
import { formatWait, secondsUntil } from './wait-time'

test.each([
  [870, '14분 30초'],
  [900, '15분'],
  [61, '1분 1초'],
  [59, '59초'],
  [1, '1초'],
  [0, '0초'],
  [3600, '60분'],
])('잠금 시간 %i초는 "%s"', (seconds, expected) => {
  expect(formatWait(seconds)).toBe(expected)
})

test('남은 초는 올려서 세고 지나면 0이다', () => {
  expect(secondsUntil(10_000, 0)).toBe(10)
  expect(secondsUntil(10_000, 9_001)).toBe(1)
  expect(secondsUntil(10_000, 10_000)).toBe(0)
  expect(secondsUntil(10_000, 99_000)).toBe(0)
})
