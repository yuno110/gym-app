import { addDays, untilDateOf, weekOf } from '@/lib/datetime'

export type ScheduleView = 'day' | 'week'
/** 일정과 상세가 주소에 함께 두는 것. date가 null이면 고르지 않은 것이고 서버의 오늘을 보인다. */
export type ScheduleAddress = { date: string | null; view: ScheduleView }

/** 고를 수 있는 마지막 날짜. 조회의 끝 날짜로 하루를 더해도 네 자리 연도다. */
export const LAST_DATE = '9998-12-31'

/** 고를 수 있는 날짜인지. 날짜 칸에 연도를 치는 중간의 0002년 같은 값도 여기서 걸러진다. */
export function isPickable(date: string): boolean {
  if (!/^[2-9]\d{3}-\d{2}-\d{2}$/.test(date) || date > LAST_DATE) return false
  try {
    return addDays(date, 0) === date
  } catch {
    return false
  }
}

/** 틀린 값은 오늘과 하루로 본다. */
export function readScheduleAddress(params: URLSearchParams): ScheduleAddress {
  const date = params.get('date')
  return { date: date !== null && isPickable(date) ? date : null, view: params.get('view') === 'week' ? 'week' : 'day' }
}

/** 보일 날들과 조회할 기간. 고른 날짜가 없으면 오늘이다. 주는 월요일부터 일요일까지다. */
export function scheduleDays({ date: picked, view }: ScheduleAddress, today: string) {
  const date = picked ?? today
  const days = view === 'week' ? weekOf(date) : [date]
  return { date, days, fromDate: days[0]!, untilDate: untilDateOf(days.at(-1)!) }
}

export function scheduleSearch({ date, view }: ScheduleAddress): string {
  return `?${new URLSearchParams(date === null ? { view } : { date, view })}`
}
