import { useSyncExternalStore } from 'react';

function everySecond(listener: () => void) {
  const timer = setInterval(listener, 1000);
  return () => clearInterval(timer);
}

/**
 * 그 시각(Date.now()와 같은 밀리초)까지 남은 초. 지났으면 0이다. 센 횟수가 아니라 시계와 비교하므로
 * 앱이 뒤에 있다 와도 맞고, 초가 바뀔 때만 화면을 다시 그린다.
 */
export function useSecondsUntil(time: number): number {
  return useSyncExternalStore(everySecond, () =>
    Math.max(0, Math.ceil((time - Date.now()) / 1000)),
  );
}
