import { focusManager, onlineManager } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';

import * as api from '../api/commands';
import { memberQueries } from '../queries/app-queries';
import { session } from '../session/current-session';
import { readSecure, writeSecure } from '../session/secure-session-store';
import { createCommands, type PendingCommand } from './commands';

const isActive = () => focusManager.isFocused() && onlineManager.isOnline();

/** 앱에서 하나만 쓰는 변경 요청 처리기 */
export const commands = createCommands({
  store: {
    read: () => readSecure('commands.pending'),
    write: (pending) => writeSecure('commands.pending', pending),
  },
  call: session.call,
  api,
  refresh: memberQueries.refreshCenters,
  isActive,
  newRequestId: randomUUID,
});

/** 이 센터에 보내고 결과를 아직 모르는 변경 */
export function usePendingCommand(centerId: string): PendingCommand | undefined {
  const pending = useSyncExternalStore(commands.subscribe, commands.getPending);
  return pending.find(({ command }) => command.centerId === centerId);
}

let signedIn: string | null = null;
function followSession() {
  const state = session.getState();
  if (state.kind === 'signed-in' && state.sessionId !== signedIn) {
    signedIn = state.sessionId;
    void commands.resume(state);
  } else if (state.kind === 'signed-out' && signedIn) {
    signedIn = null;
    void commands.forget();
  }
}
session.subscribe(followSession);
followSession();

const wakeUp = () => {
  if (isActive()) commands.wakeUp();
};
focusManager.subscribe(wakeUp);
onlineManager.subscribe(wakeUp);
