import { listActivityHistory, listLoginHistory } from '../../../../contracts/generated/admin/sdk.gen.js'
import { usePlatformPages } from '@/api/queries'
import { untilDateOf } from '@/lib/datetime'
import { nextOf, type ActivityForm, type LoginForm } from './records-form'

// 앱 관리자 본인의 기록. 최신순으로 200건씩 온다. 서버는 끝 날짜를 포함하지 않아 하루를 더해 보내고, 고르지 않은 조건은 빼고 보낸다.
// 저절로 다시 읽지 않는다. 읽을 때마다 활동으로 세여 자동 로그아웃이 미뤄진다.

export const useLoginHistory = ({ from, to, outcome }: LoginForm, start: number) =>
  usePlatformPages(
    'loginHistory',
    [from, to, outcome],
    start,
    (options, beforeEventId) =>
      listLoginHistory({
        ...options,
        query: { fromDate: from, untilDate: untilDateOf(to), ...(outcome && { outcome }), ...(beforeEventId && { beforeEventId }) },
      }),
    nextOf,
  )

export const useActivityHistory = ({ from, to, centerId, operation }: ActivityForm, start: number) =>
  usePlatformPages(
    'activityHistory',
    [from, to, centerId, operation],
    start,
    (options, beforeEventId) =>
      listActivityHistory({
        ...options,
        query: {
          fromDate: from,
          untilDate: untilDateOf(to),
          ...(centerId && { centerId }),
          ...(operation && { operation }),
          ...(beforeEventId && { beforeEventId }),
        },
      }),
    nextOf,
  )
