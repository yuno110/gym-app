// 날짜와 시각은 모두 한국 시간이다. PC의 시간대나 시계를 읽지 않으므로 오늘은 부르는 쪽이 준다.
// 날짜는 'YYYY-MM-DD', 시각은 서버가 준 ISO 글자다. 틀린 글자를 주면 예외가 난다.

const KOREA = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

function inKorea(instant: string) {
  const parts = KOREA.formatToParts(new Date(instant))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((it) => it.type === type)!.value
  // 1000년보다 앞이면 네 자리로 채운다. 채우지 않으면 요일을 셈하다 예외가 난다.
  return { date: `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` }
}

/** 그 시각의 한국 날짜: 2027-01-10 */
export const dateOf = (instant: string) => inKorea(instant).date

/** 그 시각의 한국 시각: 18:00 */
export const timeOf = (instant: string) => inKorea(instant).time

/** 수업의 시작과 종료: 18:00~18:50 */
export const timeRange = (startsAt: string, endsAt: string) => `${timeOf(startsAt)}~${timeOf(endsAt)}`

// 날짜끼리의 계산은 UTC 자정으로 한다. 여름 시간이 없어 하루가 늘 24시간이다.
function midnight(date: string) {
  const instant = new Date(`${date}T00:00:00Z`)
  // 2월 30일은 Date가 3월 2일로 넘긴다. 넘겨 읽지 않는다.
  if (instant.toISOString().slice(0, 10) !== date) throw new RangeError('없는 날짜')
  return instant
}

const weekdayOf = (date: string) => midnight(date).getUTCDay()

/** 요일이 붙은 날짜: 2027-01-10(일) */
export const dayLabel = (date: string) => `${date}(${WEEKDAYS[weekdayOf(date)]})`

/** 양끝을 포함하는 기간: 2027-01-01 ~ 2027-01-31 */
export const periodLabel = (from: string, to: string) => `${from} ~ ${to}`

export function addDays(date: string, days: number): string {
  const moved = midnight(date)
  moved.setUTCDate(moved.getUTCDate() + days)
  return moved.toISOString().slice(0, 10)
}

/** 그 날짜가 든 주의 월요일부터 일요일까지 */
export function weekOf(date: string): string[] {
  const monday = addDays(date, -((weekdayOf(date) + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** 분으로 적은 길이: 1시간 30분, 50분 */
export function lengthLabel(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]
  return [hours > 0 && `${hours}시간`, (rest > 0 || hours === 0) && `${rest}분`].filter(Boolean).join(' ')
}

/** 기간 조회의 untilDate. 서버가 끝 날짜를 포함하지 않아 보일 마지막 날의 다음 날을 보낸다. */
export const untilDateOf = (lastDate: string) => addDays(lastDate, 1)

/** 날짜 칸과 시각 칸의 값으로 서버에 보낼 한국 시각을 만든다: 2027-01-10T18:00:00+09:00 */
export function koreanInstant(date: string, time: string): string {
  midnight(date)
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('없는 시각')
  return `${date}T${time}:00+09:00`
}

/** 양끝을 모두 세는 날수. 같은 날이면 1이다. */
export const daysBetween = (from: string, to: string) =>
  (midnight(to).getTime() - midnight(from).getTime()) / (24 * 60 * 60_000) + 1
