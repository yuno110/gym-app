import { expect, test } from 'vitest'
import { durationLabel } from './duration'

test.each([
  [0, '0분'],
  [50, '50분'],
  [60, '1시간'],
  [90, '1시간 30분'],
  [1_440, '1일'],
  [1_530, '1일 1시간 30분'],
  [10_080, '7일'],
  [525_600, '365일'],
  [600_000, '416일 16시간'],
  [2_147_483_647, '1,491,308일 2시간 7분'],
])('%i분은 %s이다', (minutes, label) => {
  expect(durationLabel(minutes)).toBe(label)
})
