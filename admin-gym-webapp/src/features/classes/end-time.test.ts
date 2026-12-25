import { describe, expect, test } from 'vitest'
import { endAfter, followStart, isTooLong, minutesBetween, settleStart, type EndFill, type Times } from './end-time'

const EMPTY: Times = { startDate: '', startTime: '', endDate: '', endTime: '' }
const NONE: EndFill = { minutes: null, fixed: false, settled: { startDate: '', endDate: '' } }
const settled = (startDate: string, endDate: string): EndFill => ({ ...NONE, settled: { startDate, endDate } })
const FIFTY: EndFill = { ...NONE, minutes: 50 }

test('수업 길이를 분으로 센다', () => {
  expect(minutesBetween('2027-01-12T21:00:00+09:00', '2027-01-12T12:50:00Z')).toBe(50)
  expect(minutesBetween('2027-01-12T23:30:00+09:00', '2027-01-14T00:30:00+09:00')).toBe(25 * 60)
})

test.each([
  ['같은 날', '2027-01-19', '19:00', 50, '2027-01-19', '19:50'],
  ['자정에 끝남', '2027-01-19', '23:10', 50, '2027-01-20', '00:00'],
  ['해를 넘김', '2027-12-31', '23:30', 60, '2028-01-01', '00:30'],
  ['윤일', '2028-02-28', '23:30', 60, '2028-02-29', '00:30'],
  ['하루를 넘김', '2027-01-19', '10:00', 1500, '2027-01-20', '11:00'],
  ['받는 마지막 날', '9999-12-31', '23:00', 59, '9999-12-31', '23:59'],
  ['마지막 날을 넘김', '9999-12-31', '23:00', 60, '', ''],
  ['시각을 고르지 않음', '2027-01-19', '', 50, '', ''],
  ['날짜를 고르지 않음', '', '19:00', 50, '', ''],
  ['연도를 치는 중', '0002-01-19', '19:00', 50, '', ''],
])('시작에서 길이만큼 뒤: %s', (_, date, time, minutes, endDate, endTime) => {
  expect(endAfter(date, time, minutes)).toEqual({ endDate, endTime })
})

describe('정해진 길이가 있을 때(복사)', () => {
  test('날짜와 시각이 모두 있으면 종료를 채우고, 하나라도 비면 종료도 비운다', () => {
    const picked = { ...EMPTY, startDate: '2027-01-19' }
    expect(followStart(picked, 'startDate', FIFTY).end).toEqual({ endDate: '', endTime: '' })
    const both = { ...picked, startTime: '23:30' }
    expect(followStart(both, 'startTime', FIFTY).end).toEqual({ endDate: '2027-01-20', endTime: '00:20' })
  })

  test('종료를 직접 고치면 더 따라 바꾸지 않는다', () => {
    const times = { startDate: '2027-01-19', startTime: '19:00', endDate: '2027-01-19', endTime: '20:30' }
    for (const changed of ['endDate', 'endTime'] as const) {
      const { fill, end } = followStart(times, changed, FIFTY)
      expect([fill.fixed, end]).toEqual([true, undefined])
      expect(followStart({ ...times, startTime: '18:00' }, 'startTime', fill).end).toBeUndefined()
      expect(followStart({ ...times, startDate: '2027-01-20' }, 'startDate', fill).end).toBeUndefined()
    }
  })
})

describe('정해진 길이가 없을 때(직접 입력)', () => {
  const pickStart = (times: Times, startDate: string, fill = NONE) => followStart({ ...times, startDate }, 'startDate', fill)

  test('종료 날짜를 시작 날짜와 같게 채우고 시각은 채우지 않는다', () => {
    expect(pickStart(EMPTY, '2027-01-19')).toEqual({ fill: NONE, end: { endDate: '2027-01-19' } })
    expect(followStart({ ...EMPTY, startTime: '19:00' }, 'startTime', NONE).end).toBeUndefined()
  })

  test('하루 뒤로 고친 종료 날짜는 시작을 옮긴 만큼 함께 옮긴다', () => {
    const overnight = { startDate: '2027-01-31', startTime: '23:30', endDate: '2027-02-01', endTime: '00:30' }
    const { fill } = followStart(overnight, 'endDate', NONE)
    expect(fill).toEqual(settled('2027-01-31', '2027-02-01'))
    expect(pickStart(overnight, '2027-02-27', fill).end).toEqual({ endDate: '2027-02-28' })
    expect(pickStart(overnight, '2027-01-01', fill).end).toEqual({ endDate: '2027-01-02' })
    expect(pickStart(overnight, '9999-12-31', fill).end).toEqual({ endDate: '' })
  })

  test('연도를 치는 중간의 값은 따라가지 않아 간격이 남는다', () => {
    const overnight = { ...EMPTY, startDate: '2027-01-19', endDate: '2027-01-20' }
    const fill = settled('2027-01-19', '2027-01-20')
    for (const typing of ['0002-01-19', '0020-01-19', '0202-01-19', '']) {
      expect(pickStart(overnight, typing, fill)).toEqual({ fill })
      // 덜 친 채로 칸을 떠나도 앞의 기준이 남는다.
      expect(settleStart({ ...overnight, startDate: typing }, fill)).toEqual(fill)
    }
    expect(pickStart(overnight, '2028-01-19', fill).end).toEqual({ endDate: '2028-01-20' })
  })

  test('시작이 받지 않는 날짜인 동안 적은 종료 날짜는 시작을 바로잡아도 그대로다', () => {
    for (const startDate of ['0027-01-19', '1999-01-19']) {
      const wrong = { ...EMPTY, startDate, endDate: '2027-01-20' }
      const { fill } = followStart(wrong, 'endDate', NONE)
      expect(pickStart(wrong, '2027-01-19', settleStart(wrong, fill)).end, startDate).toEqual({ endDate: '2027-01-20' })
    }
  })

  // 날짜 칸이 한 글자마다 주는 값. 월과 일의 첫 글자도 있는 날짜다.
  test.each([
    ['종료를 먼저 고름', '', '2027-01-19', ['', '2027-01-01', '2027-01-19'], '2027-01-19'],
    ['종료를 먼저 골랐고 시작이 더 뒤', '', '2027-01-10', ['2027-01-01', '2027-01-19'], '2027-01-19'],
    ['종료를 비움', '', '', ['2027-01-03', '2027-01-31'], '2027-01-31'],
    ['연·월·일을 다시 침', '2027-01-19', '2027-01-20', ['0202-01-19', '2028-01-19', '2028-12-19', '2028-12-03', '2028-12-31'], '2029-01-01'],
    ['잠깐 마지막 날짜를 넘김', '2027-01-01', '2027-01-20', ['9999-12-31', '2027-12-31'], '2028-01-19'],
  ])('시작 날짜를 치는 중간의 월과 일에 흔들리지 않는다: %s', (_, startDate, endDate, typing, expected) => {
    let times: Times = { ...EMPTY, startDate, endDate }
    let fill = settled(startDate, endDate)
    for (const value of typing) {
      const next = followStart({ ...times, startDate: value }, 'startDate', fill)
      times = { ...times, startDate: value, ...next.end }
      fill = next.fill
    }
    expect(times.endDate).toBe(expected)
  })

  test('종료를 먼저 골랐어도 시작 칸을 떠난 뒤에 고친 시작은 옮긴 만큼 따라간다', () => {
    const times = { ...EMPTY, startDate: '2027-01-18', endDate: '2027-01-19' }
    const endFirst = settled('', '2027-01-19')
    expect(pickStart(times, '2027-01-10', endFirst).end).toEqual({ endDate: '2027-01-19' })
    expect(pickStart(times, '2027-01-10', settleStart(times, endFirst)).end).toEqual({ endDate: '2027-01-11' })
  })

  test('종료 날짜를 먼저 골랐으면 시작보다 앞일 때만 바꾼다', () => {
    const endFirst = { ...EMPTY, endDate: '2027-01-20' }
    const { fill } = followStart(endFirst, 'endDate', NONE)
    expect(pickStart(endFirst, '2027-01-19', fill).end).toEqual({ endDate: '2027-01-20' })
    expect(pickStart(endFirst, '2027-01-21', fill).end).toEqual({ endDate: '2027-01-21' })
  })
})

test('24시간까지는 긴 수업이 아니고, 1분이라도 넘으면 알린다. 덜 골랐으면 세지 않는다', () => {
  const from = '2027-01-19T19:00:00+09:00'
  expect(isTooLong(from, '2027-01-20T19:00:00+09:00')).toBe(false)
  expect(isTooLong(from, '2027-01-20T19:01:00+09:00')).toBe(true)
  expect(isTooLong(from, '2028-01-19T20:00:00+09:00')).toBe(true)
  expect(isTooLong(from, '')).toBe(false)
  expect(isTooLong('', from)).toBe(false)
})
