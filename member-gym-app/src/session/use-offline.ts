import {
  addNetworkStateListener,
  getNetworkStateAsync,
  NetworkStateType,
  type NetworkState,
} from 'expo-network';
import { useEffect, useState } from 'react';

/** 안드로이드는 연결 종류를 모를 때(UNKNOWN)도 isConnected를 false로 준다. */
export function isOffline({ isConnected, type }: NetworkState) {
  return isConnected === false && type !== NetworkStateType.UNKNOWN;
}

/**
 * 휴대폰이 어느 망에도 연결되지 않았는지. 로컬 서버만 있는 와이파이도 쓸 수 있게
 * 인터넷이 되는지(isInternetReachable)는 보지 않는다. 알 수 없으면 막지 않는다.
 */
export function useOffline() {
  const [offline, setOffline] = useState(false);

  const recheck = () => {
    getNetworkStateAsync()
      .then((state) => setOffline(isOffline(state)))
      .catch(() => setOffline(false));
  };

  useEffect(() => {
    recheck();
    const subscription = addNetworkStateListener((state) => setOffline(isOffline(state)));
    return () => subscription.remove();
  }, []);

  return { offline, recheck };
}
