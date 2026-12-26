import { getCenterAnnouncement, listCenterAnnouncements } from '../../../../contracts/generated/admin/sdk.gen.js'
import type { AnnouncementDetailSuccess, Announcements, FailureAnnouncementDeleted } from '../../../../contracts/generated/admin/types.gen.js'
import { isMissingTarget } from '@/api/errors'
import { useCenterQuery } from '@/api/queries'
import { dateOf, timeOf } from '@/lib/datetime'
import { queryClient } from '@/lib/query'
import { dropNoticesOf } from './notice-draft'

/** 이 센터의 공지 전체. 고정한 것이 먼저이고 그 안에서 게시 최신순이다. 본문은 없다. */
export const useNotices = () =>
  useCenterQuery('notices', [], (options, centerId) => listCenterAnnouncements({ ...options, path: { centerId } }))

const DELETED: FailureAnnouncementDeleted['error']['code'] = 'ANNOUNCEMENT_DELETED'

export type NoticeDetailData = AnnouncementDetailSuccess['data']

/** 이 탭에서 지웠거나 지워진 것을 안 공지의 ID. 되살릴 수 없으므로 다시 열어도 앞서 읽은 내용을 보이지 않는다. */
const deletedIds = new Set<string>()

/** 지워진 공지를 목록의 자료에서 빼고, 그 공지에 하던 것을 버린다. 목록을 다시 읽지 못해도 남아 있지 않다. */
export function forgetNotice(centerId: string, announcementId: string) {
  deletedIds.add(announcementId)
  dropNoticesOf(announcementId)
  queryClient.setQueriesData<Announcements>(
    { predicate: ({ queryKey: [area, , , itsCenterId, name] }) => area === 'center' && itsCenterId === centerId && name === 'notices' },
    (list) => list?.filter((it) => it.announcementId !== announcementId),
  )
}

/** 공지 한 건. 지워진 것과 볼 수 없는 것을 가른다. editing이면 권한을 다시 확인한 뒤 수정 화면으로 돌아온다. */
export function useNotice(announcementId: string, editing = false) {
  const { data, error, isError, isFetching, refetch } = useCenterQuery(
    'notice',
    [announcementId],
    (options, centerId) => getCenterAnnouncement({ ...options, path: { centerId, announcementId } }),
    // 없는 공지도 403이다. 권한을 다시 확인하고 이 주소로 돌아와도 거절되면 볼 수 없는 공지다.
    {
      returnTo: editing
        ? { path: `notices/${announcementId}/edit`, need: 'notice_manage' }
        : { path: `notices/${announcementId}`, need: 'notice_read' },
    },
  )
  const failed = isError && !isFetching
  const code = failed && error.result.kind === 'rejected' ? error.result.code : null
  return {
    /** 앞서 읽은 것이면 지워진 뒤에도 남는다. deleted면 보이지 않는다. */
    data,
    failed,
    isFetching,
    /** 이 센터에서 지운 공지다. */
    deleted: deletedIds.has(announcementId) || code === DELETED,
    /** 볼 수 없는 공지다. ID의 모양이 틀린 주소는 권한을 다시 확인하지 않아도 안다. */
    refused: failed && isMissingTarget(error.result),
    reload: () => void refetch({ cancelRefetch: false }),
    /** 읽던 중이어도 처음부터 다시 읽는다. 다 읽으면 끝난다. */
    reread: () => refetch(),
  }
}

/** 게시 일시: 2027-01-10 18:02 */
export const publishedLabel = (publishedAt: string) => `${dateOf(publishedAt)} ${timeOf(publishedAt)}`
