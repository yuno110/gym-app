import { expect, test } from 'vitest'
import { isPickable, readScheduleAddress, scheduleDays, scheduleSearch } from './schedule-address'

const read = (search: string) => readScheduleAddress(new URLSearchParams(search))

test('주소의 날짜와 보기를 읽고, 쓴 주소를 다시 읽으면 같다', () => {
  expect(read('?date=2027-01-15&view=week')).toEqual({ date: '2027-01-15', view: 'week' })
  for (const address of [{ date: '2027-01-15', view: 'week' }, { date: null, view: 'day' }] as const) {
    expect(read(scheduleSearch(address))).toEqual(address)
  }
})

test.each(['', '?date=&view=', '?date=2027-02-30&view=month', '?date=2027-1-5', '?date=0027-01-14', '?date=오늘&view=WEEK', '?date=2027-01-15T00:00'])(
  '틀린 값 "%s"은 오늘과 하루다',
  (search) => {
    expect(read(search)).toEqual({ date: null, view: 'day' })
  },
)

test('한쪽만 틀리면 그쪽만 버린다', () => {
  expect(read('?date=2027-13-01&view=week')).toEqual({ date: null, view: 'week' })
  expect(read('?date=2027-01-15&view=x')).toEqual({ date: '2027-01-15', view: 'day' })
})

test('날짜 칸에 연도를 치는 중간의 값은 고른 날짜가 아니다', () => {
  expect(['0002-01-05', '0020-01-05', '0202-01-05', '2027-01-05'].map(isPickable)).toEqual([false, false, false, true])
  expect(isPickable('9999-12-31')).toBe(false)
})

test('하루는 그날부터 다음 날 앞까지 조회한다', () => {
  expect(scheduleDays({ date: null, view: 'day' }, '2026-12-31')).toEqual({
    date: '2026-12-31',
    days: ['2026-12-31'],
    fromDate: '2026-12-31',
    untilDate: '2027-01-01',
  })
})

test('주는 그 날짜가 든 월요일부터 일요일까지이고, 고른 날짜는 그대로다', () => {
  for (const date of ['2027-01-11', '2027-01-14', '2027-01-17']) {
    const { days, ...rest } = scheduleDays({ date, view: 'week' }, '2027-03-01')
    expect(days).toHaveLength(7)
    expect(rest).toEqual({ date, fromDate: '2027-01-11', untilDate: '2027-01-18' })
  }
})
