import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'
import type { PassForm } from './pass-form'

// 등록이 거절돼 권한을 다시 확인하는 동안 화면이 내려간다. 적던 값을 그 회원의 등록 화면으로 돌아올 때까지 맡아 둔다.
// 메모리에만 둔다. 회원의 이름과 번호는 넣지 않는다.

type Kept = { sessionNo: number; scopeNo: number; centerId: string; centerMemberId: string; form: PassForm }

let kept: Kept | null = null

/** 세션과 센터가 이어지고 등록할 권한이 남아 있는지. 권한을 확인하는 중에는 아직 모르므로 둔다. */
function isOurs({ sessionNo, scopeNo, centerId }: Kept) {
  const session = useSession.getState()
  const selection = useCenterSelection.getState()
  if (session.sessionNo !== sessionNo || selection.scopeNo !== scopeNo) return false
  if (session.view.phase !== 'ready') return true
  const scope = centerScope(session.view, selection.center)
  return scope?.centerId === centerId && allows(scope, 'pass_manage')
}

function dropOthers() {
  if (kept && !isOurs(kept)) kept = null
}
useSession.subscribe(dropOthers)
useCenterSelection.subscribe(dropOthers)

/** 적던 값을 맡긴다. restartEntry를 부르기 바로 전에 부른다. */
export function keepPassForm(centerId: string, centerMemberId: string, form: PassForm) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  kept = { sessionNo, scopeNo, centerId, centerMemberId, form }
}

/** 이 회원에게 적던 값. 화면이 열린 뒤 dropPassForm으로 비운다. */
export function readPassForm(centerId: string, centerMemberId: string): PassForm | undefined {
  dropOthers()
  return kept?.centerId === centerId && kept.centerMemberId === centerMemberId ? kept.form : undefined
}

export function dropPassForm() {
  kept = null
}
