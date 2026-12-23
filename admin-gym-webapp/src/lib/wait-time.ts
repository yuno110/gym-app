/** 남은 시간을 "14분 30초"처럼 적는다. 한 시간도 "60분"이다. */
export function formatWait(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return [minutes > 0 && `${minutes}분`, (rest > 0 || minutes === 0) && `${rest}초`].filter(Boolean).join(' ')
}

/** 끝나는 때까지 남은 초. 끝나기 전에 0이 되지 않게 올린다. */
export function secondsUntil(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000))
}
