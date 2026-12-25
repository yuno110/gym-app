import { addDays, dateOf, koreanInstant, timeOf } from '@/lib/datetime'
import { FIRST_DATE, LAST_DATE } from '@/forms/rules'

// 시작을 고르면 종료를 채운다. 날짜와 시각은 칸의 글자(YYYY-MM-DD, HH:MM)이고 덜 고른 것은 빈 글자다.

export type Times = { startDate: string; startTime: string; endDate: string; endTime: string }

export type EndFill = {
  /** 수업 길이(분). 복사한 수업처럼 정해진 길이가 있을 때만 있다. */
  minutes: number | null
  /** 종료를 직접 고쳤다. 시작을 바꿔도 따라 바꾸지 않는다. */
  fixed: boolean
  /**
   * 길이가 없을 때 종료 날짜를 셈하는 기준. 시작 날짜 칸을 떠났거나 종료를 고쳤을 때의 값이다.
   * 키보드로 치면 19일의 1에서 잠깐 1일이 된다. 다 고른 날짜와 구별할 수 없으므로, 바로 앞의 값이 아니라 늘 이 기준에서 셈한다.
   */
  settled: Pick<Times, 'startDate' | 'endDate'>
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** 다 고른 날짜인지. 연도를 치는 중간의 0002년처럼 칸의 검사가 받지 않는 날짜는 아직 고르지 않은 것이다. */
export const isPicked = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= FIRST_DATE

/** 시작부터 종료까지의 분 */
export const minutesBetween = (startsAt: string, endsAt: string) =>
  Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE)

/** 1시간 30분, 50분 */
export function lengthLabel(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]
  return [hours > 0 && `${hours}시간`, (rest > 0 || hours === 0) && `${rest}분`].filter(Boolean).join(' ')
}

/** 시작에서 minutes 뒤. 시작을 덜 골랐거나 날짜 칸이 받는 마지막 날짜를 넘으면 비운다. */
export function endAfter(startDate: string, startTime: string, minutes: number): Pick<Times, 'endDate' | 'endTime'> {
  const none = { endDate: '', endTime: '' }
  if (!isPicked(startDate) || !startTime) return none
  const end = Date.parse(koreanInstant(startDate, startTime)) + minutes * MINUTE
  if (end >= Date.parse(koreanInstant(LAST_DATE, '00:00')) + DAY) return none
  const instant = new Date(end).toISOString()
  return { endDate: dateOf(instant), endTime: timeOf(instant) }
}

/**
 * 시작이나 종료 칸 하나를 고친 뒤 바꿀 것. times는 고친 뒤의 값이고, 돌려준 end가 있으면 종료 칸에 채운다.
 * 정해진 길이가 있으면 시작에서 그만큼 뒤로, 없으면 종료 날짜만 시작 날짜와 같게 둔다.
 */
export function followStart(
  times: Times,
  changed: keyof Times,
  fill: EndFill,
): { fill: EndFill; end?: Partial<Pick<Times, 'endDate' | 'endTime'>> } {
  const { startDate, startTime } = times
  if (changed === 'endDate' || changed === 'endTime') {
    return { fill: fill.minutes === null ? { ...fill, settled: settle(times) } : { ...fill, fixed: true } }
  }
  if (fill.minutes !== null) {
    return fill.fixed ? { fill } : { fill, end: endAfter(startDate, startTime, fill.minutes) }
  }
  if (changed !== 'startDate' || !isPicked(startDate)) return { fill }
  return { fill, end: { endDate: moveEnd(startDate, fill.settled) } }
}

/** 칸을 떠났다. 그때의 시작이 다음에 옮길 기준이다. 시작을 비웠거나 덜 쳤으면 앞의 기준을 둔다. */
export const settleStart = (times: Times, fill: EndFill): EndFill =>
  isPicked(times.startDate) ? { ...fill, settled: settle(times) } : fill

const settle = ({ startDate, endDate }: Times) => ({ startDate: isPicked(startDate) ? startDate : '', endDate })

/** 이미 고른 종료 날짜는 시작을 옮긴 만큼 옮긴다. 자정을 넘기는 수업이 하루 뒤로 남는다. */
function moveEnd(startDate: string, { startDate: before, endDate }: EndFill['settled']): string {
  if (!isPicked(endDate)) return startDate
  // 종료 날짜를 먼저 골랐다. 시작보다 앞이 아니면 그대로 둔다.
  if (!before) return endDate < startDate ? startDate : endDate
  const moved = Date.parse(`${startDate}T00:00:00Z`) - Date.parse(`${before}T00:00:00Z`)
  const days = Math.round(moved / DAY)
  const last = Date.parse(`${LAST_DATE}T00:00:00Z`)
  return Date.parse(`${endDate}T00:00:00Z`) + moved > last ? '' : addDays(endDate, days)
}
