import { expect, test } from 'vitest'
import { msUntilMidnight } from './dashboard-queries'

test.each([
  ['저녁', '2027-01-12', '2027-01-12T10:20:00Z', 4 * 60 + 40],
  ['자정 바로 뒤', '2027-01-12', '2027-01-11T15:00:00Z', 24 * 60],
  ['자정 바로 앞', '2027-01-12', '2027-01-12T14:59:00Z', 1],
  ['해의 마지막 날', '2026-12-31', '2026-12-31T14:00:00Z', 60],
])('%s에 센 것은 한국 자정까지 %s', (_, today, asOf, minutes) => {
  expect(msUntilMidnight({ today, asOf })).toBe(minutes * 60_000)
})
