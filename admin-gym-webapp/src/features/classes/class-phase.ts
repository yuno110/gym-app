import type { AdminClassList } from '../../../../contracts/generated/admin/types.gen.js'
import { addDays, dateOf, dayLabel, timeOf } from '@/lib/datetime'

export type AdminClass = AdminClassList['classes'][number]
export type Phase = 'before' | 'live' | 'ended'

/** 시작 정각부터 진행 중, 종료 정각부터 끝남이다. 화면 시계가 아니라 서버가 조회한 시각(asOf)으로 본다. */
export function phaseOf({ startsAt, endsAt }: Pick<AdminClass, 'startsAt' | 'endsAt'>, asOf: string): Phase {
  const now = Date.parse(asOf)
  if (now >= Date.parse(endsAt)) return 'ended'
  return now >= Date.parse(startsAt) ? 'live' : 'before'
}

type Tag = { name: string; tone: 'plain' | 'line' | 'solid' | 'warn' }

/** 수업 이름 옆의 상태. 폐강한 수업은 진행 중이나 끝남을 붙이지 않는다. */
export function classTags(it: Pick<AdminClass, 'startsAt' | 'endsAt' | 'cancelledAt' | 'isVisible'>, asOf: string): Tag[] {
  const tags: Tag[] = []
  const phase = phaseOf(it, asOf)
  if (it.cancelledAt !== null) tags.push({ name: '폐강', tone: 'warn' })
  else if (phase === 'live') tags.push({ name: '진행 중', tone: 'solid' })
  else if (phase === 'ended') tags.push({ name: '끝남', tone: 'plain' })
  if (!it.isVisible) tags.push({ name: '미노출', tone: 'line' })
  return tags
}

/** 끝나는 때. 시작한 날을 넘기면 날짜를 함께 적는다: 19:50, 다음 날 00:30 */
export function endLabel(startsAt: string, endsAt: string): string {
  const [startDate, endDate] = [dateOf(startsAt), dateOf(endsAt)]
  if (endDate === startDate) return timeOf(endsAt)
  return `${endDate === addDays(startDate, 1) ? '다음 날' : endDate} ${timeOf(endsAt)}`
}

/** 날짜와 시각: 2027-01-12(화) 18:30 */
export const momentLabel = (instant: string) => `${dayLabel(dateOf(instant))} ${timeOf(instant)}`

export const coachLabel = (name: string) => (name.trim() ? `${name} 강사` : '강사 미입력')

/** 대리 예약으로 정원을 넘을 수 있다: 13/12명 */
export const peopleLabel = (people: number, capacity: number) => `${people}/${capacity}명`

/** 대기를 받지 않고 기다리는 사람도 없으면 보이지 않는다. */
export const showsWaiting = (waiting: number, waitCapacity: number) => waiting > 0 || waitCapacity > 0
