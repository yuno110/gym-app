import { afterEach, describe, expect, test, vi } from 'vitest'

type Datetime = typeof import('./datetime')

afterEach(() => void vi.unstubAllEnvs())

// 한 번 돌릴 때 PC의 시간대를 모두 바꿔 본다. 분은 2027-01-10 정오(UTC)의 UTC와의 차이다.
describe.each([
  ['UTC', 0],
  ['America/Los_Angeles', 480],
  ['America/New_York', 300],
  ['Asia/Seoul', -540],
])('PC 시간대 %s', (timeZone, offset) => {
  // 날짜 형식기는 모듈을 불러올 때의 시간대로 굳는다. 시간대를 바꾼 뒤 새로 불러와야 한국 PC에서도 결함이 드러난다.
  const inZone = (name: string, check: (datetime: Datetime) => void) =>
    test(name, async () => {
      vi.stubEnv('TZ', timeZone)
      // 시간대가 정말 바뀌었는지부터 본다.
      expect(new Date('2027-01-10T12:00:00Z').getTimezoneOffset()).toBe(offset)
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone)
      vi.resetModules()
      check(await import('./datetime'))
    })

  inZone('자정 앞뒤 1분을 한국 날짜와 24시간제 시각으로 보인다', ({ dateOf, timeOf }) => {
    const shown = ['2027-01-09T14:59:00Z', '2027-01-09T15:00:00Z', '2027-01-09T15:01:00Z'].map((instant) => [
      dateOf(instant),
      timeOf(instant),
    ])
    expect(shown).toEqual([
      ['2027-01-09', '23:59'],
      ['2027-01-10', '00:00'],
      ['2027-01-10', '00:01'],
    ])
  })

  inZone('해가 바뀌는 자정과, 소수 초와 +09:00이 붙은 글자도 같다', ({ dateOf, timeOf }) => {
    expect([dateOf('2026-12-31T14:59:59.999Z'), dateOf('2026-12-31T15:00:00Z')]).toEqual(['2026-12-31', '2027-01-01'])
    expect([dateOf('2027-01-10T00:00:00+09:00'), timeOf('2027-01-10T18:00:00+09:00')]).toEqual(['2027-01-10', '18:00'])
  })

  inZone('1000년보다 앞의 시각도 네 자리 연도로 보이고 예외가 나지 않는다', ({ dateOf, dayLabel }) => {
    expect(dateOf('0027-01-14T10:00:00+09:00')).toBe('0027-01-14')
    expect(dayLabel(dateOf('0002-01-14T10:00:00+09:00'))).toMatch(/^0002-01-14\([일월화수목금토]\)$/)
  })

  inZone('수업 시간은 시작과 종료를 붙인다', ({ timeRange }) => {
    expect(timeRange('2027-01-10T09:00:00Z', '2027-01-10T09:50:00Z')).toBe('18:00~18:50')
  })

  inZone('날짜에 요일을, 기간에 물결을 붙인다', ({ dayLabel, periodLabel }) => {
    expect(['2027-01-09', '2027-01-10', '2027-01-11'].map(dayLabel)).toEqual([
      '2027-01-09(토)',
      '2027-01-10(일)',
      '2027-01-11(월)',
    ])
    expect(periodLabel('2027-01-01', '2027-01-31')).toBe('2027-01-01 ~ 2027-01-31')
  })

  inZone('월말, 연말, 윤년, 미국의 여름 시간이 바뀌는 날에도 하루를 더하고 뺀다', ({ addDays, untilDateOf }) => {
    expect(
      ['2027-01-31', '2026-12-31', '2027-02-28', '2028-02-28', '2027-03-14', '2027-11-07'].map(untilDateOf),
    ).toEqual(['2027-02-01', '2027-01-01', '2027-03-01', '2028-02-29', '2027-03-15', '2027-11-08'])
    expect([addDays('2027-01-01', -1), addDays('2027-01-10', 7), addDays('2027-01-10', 0)]).toEqual([
      '2026-12-31',
      '2027-01-17',
      '2027-01-10',
    ])
  })

  inZone('일요일은 그 주의 마지막 날이고, 월요일은 첫날이다', ({ weekOf }) => {
    const week = ['04', '05', '06', '07', '08', '09', '10'].map((day) => `2027-01-${day}`)
    expect(weekOf('2027-01-10')).toEqual(week)
    expect(weekOf('2027-01-04')).toEqual(week)
    expect(weekOf('2027-01-11')[0]).toBe('2027-01-11')
    expect(weekOf('2027-01-01')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ])
  })

  inZone('날짜 칸과 시각 칸의 값에 초와 +09:00을 붙여 보낼 시각을 만든다', ({ koreanInstant, dateOf, timeOf }) => {
    expect(koreanInstant('2027-01-10', '18:00')).toBe('2027-01-10T18:00:00+09:00')
    expect(koreanInstant('2028-02-29', '00:00')).toBe('2028-02-29T00:00:00+09:00')
    const late = koreanInstant('2027-01-10', '23:59')
    expect([dateOf(late), timeOf(late)]).toEqual(['2027-01-10', '23:59'])
  })
})

test('분으로 적은 길이를 시간과 분으로 보인다', async () => {
  const { lengthLabel } = await import('./datetime')
  expect([50, 60, 90, 1440, 1500].map(lengthLabel)).toEqual(['50분', '1시간', '1시간 30분', '24시간', '25시간'])
})

test.each<[string, (datetime: Datetime) => unknown]>([
  ['dayLabel', ({ dayLabel }) => dayLabel('2027-13-01')],
  ['addDays', ({ addDays }) => addDays('', 1)],
  ['weekOf', ({ weekOf }) => weekOf('2027-02-30')],
  ['dateOf', ({ dateOf }) => dateOf('어제')],
  ['koreanInstant의 날짜', ({ koreanInstant }) => koreanInstant('2027-02-30', '18:00')],
  ['koreanInstant의 빈 시각', ({ koreanInstant }) => koreanInstant('2027-01-10', '')],
  ['koreanInstant의 24시', ({ koreanInstant }) => koreanInstant('2027-01-10', '24:00')],
])('%s: 틀린 글자를 다른 날짜로 바꿔 보이지 않는다', async (_, call) => {
  const datetime = await import('./datetime')
  expect(() => call(datetime)).toThrow(RangeError)
})
