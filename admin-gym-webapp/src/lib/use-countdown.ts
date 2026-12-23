import { useEffect, useState } from 'react'
import { secondsUntil } from './wait-time'

/** 서버가 알려 준 기다릴 시간. 받은 때와 끝나는 때를 이 기기의 시계로 적는다. */
export type Wait = { startedAt: number; endsAt: number }

export function waitFor(seconds: number): Wait {
  const startedAt = Date.now()
  return { startedAt, endsAt: startedAt + seconds * 1000 }
}

/** 기다릴 시간의 남은 초. 1초마다 줄고, 기다릴 것이 없으면 0이다. */
export function useCountdown(wait: Wait | null): number {
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!wait) return
    const timer = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= wait.endsAt) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [wait])
  return wait ? secondsUntil(wait.endsAt, Math.max(now, wait.startedAt)) : 0
}
