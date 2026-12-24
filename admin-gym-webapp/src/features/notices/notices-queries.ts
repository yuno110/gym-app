import { getCenterAnnouncement, listCenterAnnouncements } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AnnouncementDetailSuccess, FailureAnnouncementDeleted } from '../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { useCenterQuery } from '@/api/queries'
import { dateOf, timeOf } from '@/lib/datetime'

/** 이 센터의 공지 전체. 고정한 것이 먼저이고 그 안에서 게시 최신순이다. 본문은 없다. */
export const useNotices = () =>
  useCenterQuery('notices', [], (options, centerId) => listCenterAnnouncements({ ...options, path: { centerId } }))

const DELETED: FailureAnnouncementDeleted['error']['code'] = 'ANNOUNCEMENT_DELETED'

export type NoticeDetailData = AnnouncementDetailSuccess['data']

/** 공지 한 건. 지워진 것과 볼 수 없는 것을 가른다. */
export function useNotice(announcementId: string) {
  const { data, error, isError, isFetching, refetch } = useCenterQuery(
    'notice',
    [announcementId],
    (options, centerId) => getCenterAnnouncement({ ...options, path: { centerId, announcementId } }),
    // 없는 공지도 403이다. 권한을 다시 확인하고 이 주소로 돌아와도 거절되면 볼 수 없는 공지다.
    { returnTo: { path: `notices/${announcementId}`, need: 'notice_read' } },
  )
  const failed = isError && !isFetching
  const code = failed && error.result.kind === 'rejected' ? error.result.code : null
  return {
    data,
    failed,
    isFetching,
    /** 이 센터에서 지운 공지다. */
    deleted: code === DELETED,
    refused: code !== null && errorHandling(code) === 'recheck-access',
    reload: () => void refetch({ cancelRefetch: false }),
  }
}

/** 게시 일시: 2027-01-10 18:02 */
export const publishedLabel = (publishedAt: string) => `${dateOf(publishedAt)} ${timeOf(publishedAt)}`
