import { useCenterSelection } from '@/access/center-selection'
import { useSession } from '@/session/session'
import type { HistoryForm } from './history-form'

// 이력에서 다른 화면으로 갔다가 뒤로 왔을 때 되돌릴 자리. 이 탭의 메모리에만 두고 주소와 저장소에는 남기지 않는다.
// 읽은 내용은 두지 않는다. 내용은 돌아온 화면이 조회에서 다시 얻는다.

export type HistoryPlace = {
  shown: HistoryForm
  /** 고른 때의 오늘 */
  ranOn: string
  openId: string | null
  /** 보이던 줄 수 */
  count: number
  scrollTop: number
  /** 펼친 줄이 스크롤 자리의 위에서 얼마나 떨어져 있었는지. 펼친 줄이 없으면 null이다. */
  rowTop: number | null
}

/** 로그인과 센터. 하나라도 바뀌면 앞의 자리를 버린다. */
export type Scope = { sessionNo: number; scopeNo: number }

export const currentScope = (): Scope => ({
  sessionNo: useSession.getState().sessionNo,
  scopeNo: useCenterSelection.getState().scopeNo,
})

let places: { scope: Scope; byKey: Map<string, HistoryPlace> } | null = null

const isSame = (one: Scope, other: Scope) => one.sessionNo === other.sessionNo && one.scopeNo === other.scopeNo

/** key는 방문 기록 한 칸의 이름(location.key)이다. 메뉴로 새로 열면 다른 이름이라 처음부터 보인다. */
export function readPlace(key: string): HistoryPlace | undefined {
  return places && isSame(places.scope, currentScope()) ? places.byKey.get(key) : undefined
}

export function savePlace(scope: Scope, key: string, place: HistoryPlace) {
  // 로그아웃하거나 센터를 바꾸며 떠나는 화면이다.
  if (!isSame(scope, currentScope())) return
  if (!places || !isSame(places.scope, scope)) places = { scope, byKey: new Map() }
  places.byKey.set(key, place)
}
