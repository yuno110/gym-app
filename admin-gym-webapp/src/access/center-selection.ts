import { create } from 'zustand'
import type { StaffCenters } from '../../../contracts/generated/admin/types.gen.js'
import { readStored, removeStored, writeStored } from '@/lib/browser-storage'
import { dropCenterQueries } from '@/lib/query'
import { useSession } from '@/session/session'

type Center = StaffCenters[number]
export type ChosenCenter = Pick<Center, 'centerId' | 'name' | 'centerStatus'> & Partial<Pick<Center, 'statusVersion'>>

/**
 * 새로고침에도 남는 것은 이 이름으로 둔 센터 ID 하나뿐이다. 탭마다 따로이고 탭을 닫으면 사라진다.
 * 저장하지 못하면 새로고침한 뒤 그 센터를 이어 가지 못할 뿐이다.
 */
const SAVED = 'gym-admin-center'

/** 앱 관리자가 고른 센터. 바꾸는 것은 이 파일의 함수만 한다. */
export const useCenterSelection = create<{
  /** 전환 번호. 고르거나 바꾸거나 목록으로 돌아갈 때마다 오른다. 같은 센터로 돌아와도 번호가 다르다. */
  scopeNo: number
  center: ChosenCenter | null
  /** 고른 센터의 ID. 새로고침한 직후에는 이것만 있고 center는 목록을 읽어 다시 찾는다. */
  savedId: string | null
}>()(() => ({ scopeNo: 0, center: null, savedId: readStored('sessionStorage', SAVED) }))

/** 센터를 고른다. 앞 센터의 자료를 버린다. 화면도 옮기려면 useEnterCenter를 쓴다. */
export function chooseCenter(center: ChosenCenter) {
  writeStored('sessionStorage', SAVED, center.centerId)
  change({ center, savedId: center.centerId })
}

/** 고른 센터에서 나온다. 고른 센터가 없으면 아무것도 하지 않는다. */
export function leaveCenter() {
  if (useCenterSelection.getState().savedId === null) return
  removeStored('sessionStorage', SAVED)
  change({ center: null, savedId: null })
}

function change(next: { center: ChosenCenter | null; savedId: string | null }) {
  useCenterSelection.setState(({ scopeNo }) => ({ ...next, scopeNo: scopeNo + 1 }))
  dropCenterQueries()
}

/** 목록을 새로 읽었으면 고른 센터의 이름과 정지 여부도 맞춘다. 전환이 아니므로 번호는 그대로다. */
export function updateChosenCenter(centers: StaffCenters) {
  const { center } = useCenterSelection.getState()
  const found = centers.find(({ centerId }) => centerId === center?.centerId)
  if (found) useCenterSelection.setState({ center: found })
}

/**
 * 이 센터의 이름이나 정지 여부를 바꾼 것이 끝났다. 고른 센터면 상단 바를 바로 맞춘다.
 * 끝난 것을 뒤늦게 알았을 수 있어, 이미 그 뒤의 정지 여부를 알면 그대로 둔다.
 */
export function changeChosenCenter(centerId: string, change: Pick<Center, 'name'> | Pick<Center, 'centerStatus' | 'statusVersion'>) {
  const { center } = useCenterSelection.getState()
  if (center?.centerId !== centerId) return
  if ('statusVersion' in change && (center.statusVersion ?? 0) >= change.statusVersion) return
  useCenterSelection.setState({ center: { ...center, ...change } })
}

// 세션이 바뀌면 고른 센터도 버린다. 새로고침해 남은 로그인을 이어 갈 때만 저장한 ID를 둔다.
useSession.subscribe((now, before) => {
  if (now.sessionNo === before.sessionNo) {
    // 새로고침하는 사이 직원으로 로그인했을 수 있다. 직원은 센터를 고르지 않으므로 남기지 않는다.
    if (now.view.phase === 'ready' && !now.view.isAppAdmin) leaveCenter()
    return
  }
  const reloaded = before.sessionNo === 0 && 'origin' in now.view && now.view.origin === 'reload'
  if (!reloaded) leaveCenter()
})
