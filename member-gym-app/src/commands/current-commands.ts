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
  refresh(owner, command, done, lesson, hold) {
    if (lesson) {
      const change =
        command.operation === 'book_class'
          ? 'confirmed'
          : command.operation === 'join_waitlist'
            ? 'waiting'
            : 'cancelled';
      return memberQueries.refreshClass(owner, lesson, done ? change : undefined);
    }
    if (hold) return memberQueries.refreshHold(owner, hold.centerId);
    if (command.operation === 'update_profile') return memberQueries.refreshProfile(owner);
    if (done && command.operation === 'disconnect_center') {
      memberQueries.dropCenter(owner, command.centerId);
    }
    return memberQueries.refreshCenters(owner);
  },
  isActive,
  newRequestId: randomUUID,
});

/** 보내고 결과를 아직 모르는 변경 모두 */
export function usePendingCommands(): PendingCommand[] {
  return useSyncExternalStore(commands.subscribe, commands.getPending);
}

/** 이 센터에 보내고 결과를 아직 모르는 변경 */
export function usePendingCommand(centerId: string): PendingCommand | undefined {
  return usePendingCommands().find(({ command }) => command.centerId === centerId);
}

/** 이 센터의 수업에 보내고 결과를 아직 모르는 예약과 대기 */
export function usePendingLessons(centerId: string): PendingCommand[] {
  return usePendingCommands().filter(({ lesson }) => lesson?.centerId === centerId);
}

/** 이 센터의 수강권에 보내고 결과를 아직 모르는 홀딩 변경 */
export function usePendingHolds(centerId: string): PendingCommand[] {
  return usePendingCommands().filter(({ hold }) => hold?.centerId === centerId);
}

let signedIn: string | null = null;
function followSession() {
  const state = session.getState();
  if (state.kind === 'signed-in' && state.sessionId !== signedIn) {
    signedIn = state.sessionId;
    void commands.resume(state);
  } else if (state.kind === 'withdrawn' || (state.kind === 'signed-out' && signedIn)) {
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
