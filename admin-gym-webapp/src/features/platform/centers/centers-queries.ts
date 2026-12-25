import { useEffect } from 'react'
import { getPlatformCenter, listStaffAccounts, listStaffCenters } from '../../../../../contracts/generated/admin/sdk.gen.js'
import type { PlatformCenter, StaffCenters } from '../../../../../contracts/generated/admin/types.gen.js'
import { updateChosenCenter } from '@/access/center-selection'
import { errorHandling } from '@/api/errors'
import { usePlatformQuery, type QueryFailure } from '@/api/queries'
import { dropAllQueries, queryClient, queryKeys } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import { useSession } from '@/session/session'
import { showToast } from '@/ui/show-toast'
import { followDetail } from './center-list'

/** 앱 관리자의 전체 센터. 이름순이다. 센터 목록, 상단 바의 전환 목록, 새로고침 뒤의 확인이 함께 쓴다. */
export function useStaffCenters() {
  const query = usePlatformQuery('staffCenters', [], (options) => listStaffCenters(options))
  const { data } = query
  useEffect(() => {
    if (data) updateChosenCenter(data)
  }, [data])
  return query
}

/** 센터 한 곳의 기본 정보, 정지 여부, 최고 관리자 발급 여부. 앞서 읽은 센터 목록의 줄도 새로 읽은 값에 맞춘다. */
export function usePlatformCenter(centerId: string) {
  const query = usePlatformQuery('platformCenter', [centerId], (options) =>
    getPlatformCenter({ ...options, path: { centerId } }),
  )
  const { data, dataUpdatedAt } = query
  useEffect(() => {
    if (data) syncList(data, dataUpdatedAt)
  }, [data, dataUpdatedAt])
  return query
}

/** 목록과 "들어가기"가 옆의 상세와 다른 상태를 보이지 않게 한다. 목록을 읽은 때와 실패는 그대로 둔다. */
function syncList(center: PlatformCenter, readAt: number) {
  const queryKey = queryKeys.platform(useSession.getState().sessionNo, 'staffCenters')
  const list = queryClient.getQueryCache().find<StaffCenters>({ queryKey, exact: true })
  if (!list?.state.data) return
  const data = followDetail(list.state.data, center, readAt >= list.state.dataUpdatedAt)
  if (data !== list.state.data) list.setState({ data })
}

/** 이 주소의 센터가 없는지. 서버는 틀린 입력과 같은 코드로 거절한다. */
export const isMissing = ({ result }: QueryFailure) =>
  result.kind === 'rejected' && ['recheck-access', 'fix-input'].includes(errorHandling(result.code) ?? '')

/** 최고 관리자와 앱 관리자의 계정. 센터의 최고 관리자를 찾을 때도 쓴다. */
export const useStaffAccounts = () => usePlatformQuery('staffAccounts', [], (options) => listStaffAccounts(options))

/** 센터 밖의 변경이 권한으로 거절됐다. 본인부터 다시 확인하고 첫 화면으로 간다. 앱 관리자 그대로면 센터 목록이다. */
export function restartFromList(notice: string) {
  showToast(notice)
  dropAllQueries()
  restartEntry()
}
