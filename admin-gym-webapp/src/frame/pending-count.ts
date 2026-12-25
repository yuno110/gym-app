import { useEffect } from 'react'
import { countJoinRequests } from '../../../contracts/generated/admin/sdk.gen.js'
import type { PendingCount } from '../../../contracts/generated/admin/types.gen.js'
import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import type { CenterScope } from '@/access/scope'
import { useCenterQuery } from '@/api/queries'
import { queryClient, queryKeys } from '@/lib/query'
import { useSession } from '@/session/session'

/** 등록 신청의 대기 건수. 권한이 없으면 enabled에 false를 주고 refetch도 부르지 않는다. */
export const usePendingCountQuery = (enabled: boolean) =>
  useCenterQuery('pendingCount', [], (options, centerId) => countJoinRequests({ ...options, path: { centerId } }), {
    enabled,
  })

/** 메뉴에 보일 등록 신청의 대기 건수. 모르거나 읽지 못했으면 0이다. 여기서는 읽지 않는다. */
export function usePendingCount(center: CenterScope | null): number {
  const { data, isError } = usePendingCountQuery(false)
  return center && data && !isError ? data.count : 0
}

/** 센터가 정해졌을 때 대기 건수를 읽는다. AppFrame 한 곳에서만 부른다. 권한이 없으면 묻지 않는다. */
export function useReadPendingCount(center: CenterScope | null) {
  usePendingCountQuery(center !== null && allows(center, 'application_manage'))
}

/** 방금 읽은 신청 목록의 건수를 메뉴에 맞춘다. 두 수는 기준이 같아 다시 묻지 않는다. 읽는 중이거나 실패했으면 undefined를 준다. */
export function useListedCount(centerId: string, count: number | undefined, readAt: number) {
  const sessionNo = useSession((state) => state.sessionNo)
  const scopeNo = useCenterSelection((state) => state.scopeNo)
  useEffect(() => {
    if (count === undefined) return
    const key = queryKeys.center(sessionNo, scopeNo, centerId, 'pendingCount')
    queryClient.setQueryData<PendingCount>(key, { count })
  }, [sessionNo, scopeNo, centerId, count, readAt])
}
