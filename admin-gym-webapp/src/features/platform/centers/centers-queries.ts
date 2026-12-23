import { useEffect } from 'react'
import { listStaffCenters } from '../../../../../contracts/generated/admin/sdk.gen.js'
import { updateChosenCenter } from '@/access/center-selection'
import { usePlatformQuery } from '@/api/queries'

/** 앱 관리자의 전체 센터. 이름순이다. 센터 목록, 상단 바의 전환 목록, 새로고침 뒤의 확인이 함께 쓴다. */
export function useStaffCenters() {
  const query = usePlatformQuery('staffCenters', [], (options) => listStaffCenters(options))
  const { data } = query
  useEffect(() => {
    if (data) updateChosenCenter(data)
  }, [data])
  return query
}
