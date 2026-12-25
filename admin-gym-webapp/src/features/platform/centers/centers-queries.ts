import { useEffect } from 'react'
import { getPlatformCenter, listStaffAccounts, listStaffCenters } from '../../../../../contracts/generated/admin/sdk.gen.js'
import { updateChosenCenter } from '@/access/center-selection'
import { errorHandling } from '@/api/errors'
import { usePlatformQuery, type QueryFailure } from '@/api/queries'
import { dropAllQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import { showToast } from '@/ui/show-toast'

/** 앱 관리자의 전체 센터. 이름순이다. 센터 목록, 상단 바의 전환 목록, 새로고침 뒤의 확인이 함께 쓴다. */
export function useStaffCenters() {
  const query = usePlatformQuery('staffCenters', [], (options) => listStaffCenters(options))
  const { data } = query
  useEffect(() => {
    if (data) updateChosenCenter(data)
  }, [data])
  return query
}

/** 센터 한 곳의 기본 정보, 정지 여부, 최고 관리자 발급 여부 */
export const usePlatformCenter = (centerId: string) =>
  usePlatformQuery('platformCenter', [centerId], (options) => getPlatformCenter({ ...options, path: { centerId } }))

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
