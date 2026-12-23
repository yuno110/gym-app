import { expect, test } from 'vitest'
import type { Hold } from '../../../../contracts/generated/admin/types.gen.js'
import { passMark } from './pass-status'

const TODAY = '2027-01-12'
const hold = (status: Hold['status']): Hold => ({
  holdId: 'h1',
  startsOn: TODAY,
  requestedEnd: TODAY,
  effectiveEnd: TODAY,
  status,
})
const pass = { revokedAt: null, startsOn: '2027-01-04', endsOn: '2027-04-03', holds: [] }

test.each([
  ['쓰고 있음', {}, null],
  ['오늘 끝남', { endsOn: TODAY }, null],
  ['어제 끝남', { endsOn: '2027-01-11' }, '만료'],
  ['작년에 끝남', { startsOn: '2026-12-01', endsOn: '2026-12-31' }, '만료'],
  ['오늘 시작', { startsOn: TODAY }, null],
  ['오늘 하루짜리', { startsOn: TODAY, endsOn: TODAY }, null],
  ['내일 시작', { startsOn: '2027-01-13' }, '시작 전'],
  ['진행 중인 홀딩', { holds: [hold('ended'), hold('ongoing')] }, '홀딩 중'],
  ['회수', { revokedAt: '2027-01-10T05:20:00Z' }, '회수됨'],
  ['회수한 뒤 기간도 끝남', { revokedAt: '2026-11-12T05:20:00Z', endsOn: '2026-12-07' }, '회수됨'],
  ['회수했는데 홀딩이 남음', { revokedAt: '2027-01-10T05:20:00Z', holds: [hold('ongoing')] }, '회수됨'],
] as const)('%s', (_, more, mark) => {
  expect(passMark({ ...pass, ...more, holds: [...('holds' in more ? more.holds : [])] }, TODAY)).toBe(mark)
})

test.each(['scheduled', 'ended', 'ended_early', 'cancelled'] as const)('홀딩이 %s이면 표시하지 않는다', (status) => {
  expect(passMark({ ...pass, holds: [hold(status)] }, TODAY)).toBeNull()
})
