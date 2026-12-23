import { create } from 'zustand'
import type { Center, StaffCenters } from '../../../contracts/generated/admin/types.gen.js'
import { useSession, type SessionView } from '@/session/session'

/** 지금 업무를 볼 수 있는 센터 하나 */
export type CenterScope = Pick<Center, 'centerId' | 'centerName' | 'centerStatus' | 'role' | 'permissions'> & {
  /** 앱 관리자가 골라 들어간 센터 */
  byAppAdmin: boolean
}

export type ChosenCenter = Pick<StaffCenters[number], 'centerId' | 'name' | 'centerStatus'>

/** 앱 관리자가 고른 센터. 고르고 바꾸고 목록으로 돌아가는 동작은 작업 1-5가 붙인다. */
export const useChosenCenter = create<{ center: ChosenCenter | null }>()(() => ({ center: null }))

// 세션이 바뀌면 고른 센터도 버린다.
useSession.subscribe((now, before) => {
  if (now.sessionNo !== before.sessionNo) useChosenCenter.setState({ center: null })
})

/** 직원은 하나뿐인 소속, 앱 관리자는 고른 센터다. 소속이 없거나 둘 이상이면 어느 센터도 열지 않는다. */
export function centerScope(view: SessionView, chosen: ChosenCenter | null): CenterScope | null {
  if (view.phase !== 'ready') return null
  if (view.isAppAdmin) {
    if (!chosen) return null
    const { centerId, name: centerName, centerStatus } = chosen
    // 센터를 고른 앱 관리자는 최고 관리자와 같은 업무를 한다.
    return { centerId, centerName, centerStatus, role: 'head', permissions: [], byAppAdmin: true }
  }
  const [center] = view.centers
  return center && view.centers.length === 1 ? { ...center, byAppAdmin: false } : null
}

export function useCenterScope(): CenterScope | null {
  const view = useSession((state) => state.view)
  const chosen = useChosenCenter((state) => state.center)
  return centerScope(view, chosen)
}

/** 센터 자료를 바꿀 수 있는지. 정지 센터의 직원은 조회만 한다. 정지가 풀린 것을 모르면 막는다. */
export function canWrite(center: Pick<CenterScope, 'centerStatus' | 'byAppAdmin'>): boolean {
  return center.byAppAdmin || center.centerStatus === 'active'
}
