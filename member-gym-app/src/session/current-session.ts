import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';

import * as api from '../api/auth';
import { getProfile } from '../api/profile';
import { secureSessionStore } from './secure-session-store';
import { createSession } from './session';

/** 앱에서 하나만 쓰는 세션. 스프링의 싱글턴 빈과 같다. */
export const session = createSession({
  store: secureSessionStore,
  api: { ...api, getProfile },
  newRequestId: randomUUID,
});

/** 지금 로그인 상태. 로그인했으면 userId와 sessionId도 있다. */
export function useSessionState() {
  return useSyncExternalStore(session.subscribe, session.getState);
}
