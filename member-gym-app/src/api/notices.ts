import {
  getAnnouncement as readAnnouncement,
  listAnnouncements as readAnnouncements,
  type AnnouncementDetail,
  type Announcements,
} from '../../../contracts/generated/member';
import { callApi } from './client';
import type { ApiResult } from './result';

/** 26. 한 센터의 공지를 모두 읽는다. 순서는 서버가 정한다(고정 먼저, 최신순). 본문은 27에만 있다. */
export function listNotices(
  accessToken: string,
  centerId: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<Announcements>> {
  return callApi(
    (signal) => readAnnouncements({ auth: accessToken, path: { centerId }, signal }),
    cancelled,
  );
}

/** 27. 공지 하나의 전문을 읽는다. */
export function getNotice(
  accessToken: string,
  centerId: string,
  announcementId: string,
  cancelled?: AbortSignal,
): Promise<ApiResult<AnnouncementDetail>> {
  return callApi(
    (signal) =>
      readAnnouncement({ auth: accessToken, path: { centerId, announcementId }, signal }),
    cancelled,
  );
}
