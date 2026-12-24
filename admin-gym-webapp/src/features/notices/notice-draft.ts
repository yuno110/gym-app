import { create } from 'zustand'
import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'
import type { NoticeForm } from './notice-form'

// 게시의 응답을 받지 못한 글을 공지 작성에서 다시 열 때까지, 거절돼 권한을 다시 확인하는 글을 작성 화면으로 돌아올 때까지 맡아 둔다.
// 메모리에만 둔다. 새로고침하면 사라지고, 한 건만 둔다. 뒤에 맡긴 것이 남는다.

type Kept = {
  sessionNo: number
  scopeNo: number
  centerId: string
  form: NoticeForm
  /** 올라갔는지 모르는 글이다. 목록 위에 알리고, 목록에 없을 때만 다시 게시하게 한다. */
  lost: boolean
}

const useKept = create<{ kept: Kept | null }>()(() => ({ kept: null }))

/** 세션과 센터가 이어지고 공지를 관리할 수 있는지. 권한을 확인하는 중에는 아직 모르므로 둔다. */
function isOurs({ sessionNo, scopeNo, centerId }: Kept) {
  const session = useSession.getState()
  const selection = useCenterSelection.getState()
  if (session.sessionNo !== sessionNo || selection.scopeNo !== scopeNo) return false
  if (session.view.phase !== 'ready') return true
  const scope = centerScope(session.view, selection.center)
  return scope?.centerId === centerId && allows(scope, 'notice_manage')
}

function dropOthers() {
  const { kept } = useKept.getState()
  if (kept && !isOurs(kept)) dropNotice()
}
useSession.subscribe(dropOthers)
useCenterSelection.subscribe(dropOthers)

/** 지금의 세션과 센터를 적어 두고, 부르면 글을 맡기는 함수를 준다. 부를 때 센터나 계정이 바뀌었으면 맡기지 않는다. */
export function noticeKeeper(centerId: string, form: NoticeForm, lost: boolean) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  const kept: Kept = { sessionNo, scopeNo, centerId, form, lost }
  return () => {
    if (isOurs(kept)) useKept.setState({ kept })
  }
}

/** 이 센터에서 맡긴 글. 화면이 열린 뒤 dropNotice로 비운다. */
export function readNotice(centerId: string): Pick<Kept, 'form' | 'lost'> | undefined {
  dropOthers()
  const { kept } = useKept.getState()
  return kept?.centerId === centerId ? kept : undefined
}

export const dropNotice = () => useKept.setState({ kept: null })

/** 올라갔는지 모르는 공지의 제목. 목록 위의 안내가 쓴다. */
export const useLostNotice = (centerId: string) =>
  useKept(({ kept }) => (kept?.lost && kept.centerId === centerId ? kept.form.title : null))
