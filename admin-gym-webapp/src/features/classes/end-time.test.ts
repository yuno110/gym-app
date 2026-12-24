import { describe, expect, test } from 'vitest'
import { endAfter, followStart, lengthLabel, minutesBetween, type EndFill, type Times } from './end-time'

const EMPTY: Times = { startDate: '', startTime: '', endDate: '', endTime: '' }
const NONE: EndFill = { minutes: null, fixed: false, startDate: '' }
const FIFTY: EndFill = { ...NONE, minutes: 50 }

test('수업 길이를 분으로 세고 시간과 분으로 적는다', () => {
  expect(minutesBetween('2027-01-12T21:00:00+09:00', '2027-01-12T12:50:00Z')).toBe(50)
  expect(minutesBetween('2027-01-12T23:30:00+09:00', '2027-01-14T00:30:00+09:00')).toBe(25 * 60)
  expect([50, 60, 90, 1500].map(lengthLabel)).toEqual(['50분', '1시간', '1시간 30분', '25시간'])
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
    expect(pickStart(EMPTY, '2027-01-19')).toEqual({
      fill: { ...NONE, startDate: '2027-01-19' },
      end: { endDate: '2027-01-19' },
    })
    expect(followStart({ ...EMPTY, startTime: '19:00' }, 'startTime', NONE).end).toBeUndefined()
  })

  test('하루 뒤로 고친 종료 날짜는 시작을 옮긴 만큼 함께 옮긴다', () => {
    const overnight = { startDate: '2027-01-31', startTime: '23:30', endDate: '2027-02-01', endTime: '00:30' }
    const fill = { ...NONE, startDate: '2027-01-31' }
    expect(followStart(overnight, 'endDate', fill).fill).toEqual(fill)
    expect(pickStart(overnight, '2027-02-27', fill).end).toEqual({ endDate: '2027-02-28' })
    expect(pickStart(overnight, '2027-01-01', fill).end).toEqual({ endDate: '2027-01-02' })
    expect(pickStart(overnight, '9999-12-31', fill).end).toEqual({ endDate: '' })
  })

  test('연도를 치는 중간의 값은 따라가지 않아 간격이 남는다', () => {
    const overnight = { ...EMPTY, startDate: '2027-01-19', endDate: '2027-01-20' }
    let fill: EndFill = { ...NONE, startDate: '2027-01-19' }
    for (const typing of ['0002-01-19', '0020-01-19', '0202-01-19', '']) {
      const next = pickStart(overnight, typing, fill)
      expect(next).toEqual({ fill })
      fill = next.fill
    }
    expect(pickStart(overnight, '2028-01-19', fill).end).toEqual({ endDate: '2028-01-20' })
  })

  test('종료 날짜를 먼저 골랐으면 시작보다 앞일 때만 바꾼다', () => {
    const endFirst = { ...EMPTY, endDate: '2027-01-20' }
    expect(pickStart(endFirst, '2027-01-19').end).toEqual({ endDate: '2027-01-20' })
    expect(pickStart(endFirst, '2027-01-21').end).toEqual({ endDate: '2027-01-21' })
  })
})
