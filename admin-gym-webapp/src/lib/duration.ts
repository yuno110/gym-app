import { lengthLabel } from './datetime'

const DAY = 24 * 60

/** 분으로 적은 긴 길이: 7일, 1일 2시간 30분, 50분. 하루가 안 되면 lengthLabel과 같다. */
export function durationLabel(minutes: number): string {
  const [days, rest] = [Math.floor(minutes / DAY), minutes % DAY]
  return [days > 0 && `${days.toLocaleString('ko-KR')}일`, (rest > 0 || days === 0) && lengthLabel(rest)].filter(Boolean).join(' ')
}
