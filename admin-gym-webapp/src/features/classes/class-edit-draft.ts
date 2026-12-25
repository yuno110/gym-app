import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'
import type { ClassEditForm } from './class-patch'

// 수정이 거절돼 권한을 다시 확인하는 동안 화면이 내려간다. 고치던 칸을 그 수업의 수정 화면으로 돌아올 때까지 맡아 둔다.
// 메모리에만 둔다.

type Kept = { sessionNo: number; scopeNo: number; centerId: string; classId: string; changes: Partial<ClassEditForm> }

let kept: Kept | null = null

/** 세션과 센터가 이어지고 수정할 권한이 남아 있는지. 권한을 확인하는 중에는 아직 모르므로 둔다. */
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

/** 고치던 칸을 맡긴다. restartEntry를 부르기 바로 전에 부른다. */
export function keepClassChanges(centerId: string, classId: string, changes: Partial<ClassEditForm>) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  kept = { sessionNo, scopeNo, centerId, classId, changes }
}

/** 이 수업에서 고치던 칸. 화면이 열린 뒤 dropClassChanges로 비운다. */
export function readClassChanges(centerId: string, classId: string): Partial<ClassEditForm> | undefined {
  dropOthers()
  return kept?.centerId === centerId && kept.classId === classId ? kept.changes : undefined
}

export function dropClassChanges() {
  kept = null
}
