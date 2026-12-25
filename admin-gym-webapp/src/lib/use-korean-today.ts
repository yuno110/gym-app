import { useEffect, useState } from 'react'
import { dateOf } from './datetime'

const LOOK_EVERY_MS = 30_000
const koreanToday = () => dateOf(new Date().toISOString())

/** 이 기기의 시계로 본 한국의 오늘. 화면을 켜 둔 채 자정을 넘기면 바뀐다. 이력과 기록의 응답에는 서버의 오늘이 없다. */
export function useKoreanToday(): string {
  const [today, setToday] = useState(koreanToday)
  useEffect(() => {
    const look = () => setToday(koreanToday())
    const timer = setInterval(look, LOOK_EVERY_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return today
}
