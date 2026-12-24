import {
  listNotifications as readNotifications,
  markAllRead as sendAllRead,
  markRead as sendRead,
  type Notifications,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/**
 * 28. 최근 30일의 알림을 최신순으로 읽는다. 센터를 주면 그 센터의 알림과 모든 센터의 등록 결과·연결 해제,
 * null이면 등록 결과·연결 해제만이다.
 */
export function listNotifications(
  accessToken: string,
  centerId: string | null,
  cancelled?: AbortSignal,
): Promise<ApiResult<Notifications>> {
  const query = centerId === null ? {} : { centerId };
  return callApi((signal) => readNotifications({ auth: accessToken, query, signal }), cancelled);
}

/** 29. 알림 하나를 읽음으로 바꾼다. 여러 번 보내도 결과가 같다. */
export function markRead(
  accessToken: string,
  notificationId: string,
  body: { centerId: string | null; requestId: string },
): Promise<ApiResult<unknown>> {
  return callApi((signal) =>
    sendRead({ auth: accessToken, path: { notificationId }, body, signal }),
  );
}

/** 30. 28과 같은 범위의 알림을 모두 읽음으로 바꾼다. 여러 번 보내도 결과가 같다. */
export function markAllRead(
  accessToken: string,
  body: { centerId: string | null; requestId: string },
): Promise<ApiResult<unknown>> {
  return callApi((signal) => sendAllRead({ auth: accessToken, body, signal }));
}
