/** 서버가 준 대기 초를 올림한 분으로, 한 시간이 넘으면 시간으로 보인다. 예: 25분 */
export function waitLabel(seconds: number): string {
  return seconds > 3600 ? `${Math.ceil(seconds / 3600)}시간` : `${Math.ceil(seconds / 60)}분`;
}
