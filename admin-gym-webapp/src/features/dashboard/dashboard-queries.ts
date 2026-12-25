import { useEffect, useState } from 'react'
import { getTodaySummary } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { TodaySummary } from '../../../../contracts/generated/admin/types.gen.js'
import { useCenterQuery } from '@/api/queries'
import { koreanInstant, untilDateOf } from '@/lib/datetime'

/** 오늘 수업, 예약, 출석의 수. 센터의 직원이면 업무 권한이 없어도 본다. */
export const useTodaySummary = () =>
  useCenterQuery('todaySummary', [], (options, centerId) => getTodaySummary({ ...options, path: { centerId } }))

/** 센 날의 자정까지 남은 밀리초. 서버의 시각으로 잰다. */
export const msUntilMidnight = ({ today, asOf }: Pick<TodaySummary, 'today' | 'asOf'>) =>
  Date.parse(koreanInstant(untilDateOf(today), '00:00')) - Date.parse(asOf)

const LOOK_EVERY_MS = 30_000

/**
 * 화면을 켜 둔 채 센 날이 지났는지. readAt은 이 기기가 답을 받은 때다.
 * 이 기기의 시계는 틀릴 수 있어 날짜를 견주지 않고, 답을 받은 뒤 흐른 시간만 잰다. PC가 잠들었다 깨어나도 맞게 때마다 다시 본다.
 */
export function useDayOver(summary: TodaySummary | undefined, readAt: number): boolean {
  const endsAt = summary ? readAt + msUntilMidnight(summary) : null
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (endsAt === null) return
    const look = () => setNow(Date.now())
    const timer = setInterval(look, LOOK_EVERY_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [endsAt])
  return endsAt !== null && now >= endsAt
}
