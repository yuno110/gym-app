import { useCenterSelection } from '@/access/center-selection'
import { allows, type Need } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'

type Kept<T> = { sessionNo: number; scopeNo: number; centerId: string | undefined; name: string; value: T }

const currentScope = () => centerScope(useSession.getState().view, useCenterSelection.getState().center)

/**
 * 화면이 내려간 동안 적던 값을 하나 맡아 두는 자리. 업무마다 하나씩 만들어 class-draft와 pass-draft가 쓴다.
 * 메모리에만 둔다. 주소에도 브라우저 저장소에도 남기지 않으며, 새로고침하면 사라진다.
 * 세션이나 센터가 바뀌거나 need 권한을 잃으면 비운다. 권한을 확인하는 중에는 아직 모르므로 둔다.
 */
export function createInputKeeper<T>(need: Need) {
  let kept: Kept<T> | null = null

  function isOurs({ sessionNo, scopeNo, centerId }: Kept<T>) {
    const session = useSession.getState()
    if (session.sessionNo !== sessionNo || useCenterSelection.getState().scopeNo !== scopeNo) return false
    if (session.view.phase !== 'ready') return true
    const scope = currentScope()
    return scope !== null && scope.centerId === centerId && allows(scope, need)
  }
  function dropOthers() {
    if (kept && !isOurs(kept)) kept = null
  }
  useSession.subscribe(dropOthers)
  useCenterSelection.subscribe(dropOthers)

  return {
    /** 화면을 옮기기 바로 전에 맡긴다. name은 어느 화면의 값인지다. */
    keep(name: string, value: T) {
      const { sessionNo } = useSession.getState()
      const { scopeNo } = useCenterSelection.getState()
      kept = { sessionNo, scopeNo, centerId: currentScope()?.centerId, name, value }
    },
    /** 같은 name으로 맡긴 값. 화면이 열린 뒤 drop으로 비운다. */
    read(name: string): T | null {
      dropOthers()
      return kept?.name === name ? kept.value : null
    },
    drop() {
      kept = null
    },
  }
}
