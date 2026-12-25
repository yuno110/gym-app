import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'

// 저장이 403으로 거절돼 권한을 다시 확인하는 동안 화면이 내려간다. 적던 것을 그 화면으로 돌아올 때까지 맡아 둔다.
// 수업 관리로 여는 화면(수업 수정, 수업 템플릿)이 함께 쓴다. 메모리에만 둔다.

type Kept = { sessionNo: number; scopeNo: number; centerId: string; screen: string; input: unknown }

let kept: Kept | null = null

/** 세션과 센터가 이어지고 수업 관리 권한이 남아 있는지. 권한을 확인하는 중에는 아직 모르므로 둔다. */
function isOurs({ sessionNo, scopeNo, centerId }: Kept) {
  const session = useSession.getState()
  const selection = useCenterSelection.getState()
  if (session.sessionNo !== sessionNo || selection.scopeNo !== scopeNo) return false
  if (session.view.phase !== 'ready') return true
  const scope = centerScope(session.view, selection.center)
  return scope?.centerId === centerId && allows(scope, 'class_manage')
}

function dropOthers() {
  if (kept && !isOurs(kept)) kept = null
}
useSession.subscribe(dropOthers)
useCenterSelection.subscribe(dropOthers)

/** 적던 것을 맡긴다. screen은 화면과 대상을 가르는 이름이다. restartEntry를 부르기 바로 전에 부른다. */
export function keepRefusedInput(centerId: string, screen: string, input: unknown) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  kept = { sessionNo, scopeNo, centerId, screen, input }
}

/** 이 화면이 맡긴 것. 맡긴 화면이 자기 모양으로 읽는다. 화면이 열린 뒤 dropRefusedInput으로 비운다. */
export function readRefusedInput(centerId: string, screen: string): unknown {
  dropOthers()
  return kept?.centerId === centerId && kept.screen === screen ? kept.input : undefined
}

export function dropRefusedInput() {
  kept = null
}
