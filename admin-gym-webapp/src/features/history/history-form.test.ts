import { describe, expect, test } from 'vitest'
import { recentWeek } from '@/forms/period'
import { historySchema, type HistoryForm } from './history-form'

function problems(from: string, to: string) {
  const result = historySchema.safeParse({ from, to, operation: '' } satisfies HistoryForm)
  return result.success ? {} : Object.fromEntries(result.error.issues.map(({ path, message }) => [path.join(), message]))
}
const YEAR = '연도를 네 자리로 적어 주세요. 2000년부터 고를 수 있어요.'
const LONG = '한 번에 93일까지 볼 수 있어요. 기간을 줄여 주세요.'

test('처음 기간은 오늘까지의 이레다', () => {
  expect(recentWeek('2027-01-12')).toEqual({ from: '2027-01-06', to: '2027-01-12' })
  expect(recentWeek('2028-03-03')).toEqual({ from: '2028-02-26', to: '2028-03-03' })
})

describe('기간', () => {
  test.each<[string, string, string, Record<string, string>]>([
    ['하루', '2027-01-12', '2027-01-12', {}],
    ['93일', '2026-10-12', '2027-01-12', {}],
    ['94일', '2026-10-11', '2027-01-12', { to: LONG }],
    ['윤년의 93일', '2028-01-01', '2028-04-02', {}],
    ['윤년의 94일', '2028-01-01', '2028-04-03', { to: LONG }],
    ['거꾸로', '2027-01-12', '2027-01-11', { to: '종료일은 시작일과 같거나 뒤여야 해요.' }],
    ['둘 다 비움', '', '', { from: '시작일을 골라 주세요.', to: '종료일을 골라 주세요.' }],
    ['첫날', '2000-01-01', '2000-01-01', {}],
    ['첫날보다 앞', '1999-12-31', '2000-01-01', { from: YEAR }],
    ['연도를 27로 침', '0027-01-06', '2027-01-12', { from: YEAR }],
    ['마지막 날. 하루를 더해 보내도 네 자리 연도다', '9999-12-30', '9999-12-30', {}],
    ['마지막 날을 넘김', '9999-12-30', '9999-12-31', { to: '9999-12-30까지의 날짜로 골라 주세요.' }],
  ])('%s', (_, from, to, expected) => {
    expect(problems(from, to)).toEqual(expected)
  })
})
