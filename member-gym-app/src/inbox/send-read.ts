import { randomUUID } from 'expo-crypto';

import type { LoginOwner } from '../api/auth-tokens';
import * as api from '../api/inbox';
import { memberQueries } from '../queries/app-queries';
import { session } from '../session/current-session';
import { isGlobal, type InboxItem } from './inbox-view';

// 읽음은 여러 번 보내도 결과가 같아서 commands.run처럼 적어 두고 끝까지 확인하지 않는다. 답을 잃거나 실패해도
// 회원을 막지 않고, 다시 읽은 28과 09에 보이는 것을 실제 상태로 여긴다.

/** 알림 하나를 읽음으로 바꾸고(29) 내역과 종의 점을 다시 읽는다. */
export async function sendRead(owner: LoginOwner, item: InboxItem): Promise<void> {
  const centerId = isGlobal(item) ? null : item.centerId;
  await session.call((token) =>
    api.markRead(token, item.notificationId, { centerId, requestId: randomUUID() }),
  );
  await memberQueries.refreshInbox(owner);
}

/** 지금 보이는 범위의 알림을 모두 읽음으로 바꾼다(30). 처리됐다는 답을 받았으면 true다. */
export async function sendAllRead(owner: LoginOwner, centerId: string | null): Promise<boolean> {
  const result = await session.call((token) =>
    api.markAllRead(token, { centerId, requestId: randomUUID() }),
  );
  await memberQueries.refreshInbox(owner);
  return result.kind === 'success';
}
