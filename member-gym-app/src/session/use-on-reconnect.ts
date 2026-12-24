import { useEffect, useEffectEvent, useRef } from 'react';

/** 끊겼던 연결이 돌아오면 한 번 부른다. 결과를 모르는 변경을 저절로 확인할 때 쓴다. */
export function useOnReconnect(offline: boolean, onReconnect: () => void) {
  const wasOffline = useRef(offline);
  const reconnected = useEffectEvent(onReconnect);
  useEffect(() => {
    if (wasOffline.current && !offline) reconnected();
    wasOffline.current = offline;
  }, [offline]);
}
