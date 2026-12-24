import { create } from 'zustand'
import { useCenterSelection } from '@/access/center-selection'
import { allows } from '@/access/permissions'
import { centerScope } from '@/access/scope'
import { useSession } from '@/session/session'
import type { NoticeForm } from './notice-form'

// 게시의 응답을 받지 못한 글을 공지 작성에서 다시 열 때까지, 거절돼 권한을 다시 확인하는 글을 작성 화면으로 돌아올 때까지 맡아 둔다.
// 수정에서 고치던 글과 삭제하려던 공지도 같은 때에 맡는다. 셋은 task와 announcementId로 갈려 서로의 화면에 나오지 않는다.
// 수정은 서버가 거절한 답도 적어 둔다. 저장 중에 나갔다가 수정을 다시 연 화면이 그 까닭을 알린다.
// 메모리에만 둔다. 새로고침하면 사라진다. 뒤에 맡긴 것부터 하나씩 보인다. 앞의 것은 그것을 끝낸 뒤에 보이고, 덮어써 없애지 않는다.

/** 무엇을 하던 글인지. 새 공지에는 announcementId가 없다. */
type Task = { task: 'publish' | 'update' | 'delete' | 'refused-update'; announcementId?: string }
const NEW: Task = { task: 'publish' }

export type Kept = Task & {
  sessionNo: number
  scopeNo: number
  centerId: string
  form: NoticeForm
  /** 됐는지 모르는 글이다. 목록이나 상세 위에 알리고, 되지 않았을 때만 다시 하게 한다. */
  lost: boolean
  /** refused-update에만 있다. 서버가 거절한 코드 */
  code?: string
}

const useKept = create<{ kept: readonly Kept[] }>()(() => ({ kept: [] }))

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
  if (!kept.every(isOurs)) useKept.setState({ kept: kept.filter(isOurs) })
}
useSession.subscribe(dropOthers)
useCenterSelection.subscribe(dropOthers)

/**
 * 지금의 세션과 센터를 적어 두고, 부르면 글을 맡기는 함수를 준다. 부를 때 센터나 계정이 바뀌었으면 맡기지 않는다.
 * 거절된 글이면 부를 때 코드를 준다.
 */
export function noticeKeeper(centerId: string, form: NoticeForm, lost: boolean, of = NEW) {
  const { sessionNo } = useSession.getState()
  const { scopeNo } = useCenterSelection.getState()
  const kept: Kept = { ...of, sessionNo, scopeNo, centerId, form, lost }
  // 같은 공지에 다시 한 것은 앞의 것을 대신한다.
  const isBefore = (it: Kept) => of.announcementId !== undefined && isOf(it, centerId, of)
  return (code?: string) => {
    if (isOurs(kept)) useKept.setState((before) => ({ kept: [{ ...kept, code }, ...before.kept.filter((it) => !isBefore(it))] }))
  }
}

/** announcementId를 주지 않으면 어느 공지든 맞는다. */
const isOf = (it: Kept, centerId: string, { task, announcementId }: Task) =>
  it.centerId === centerId && it.task === task && (announcementId === undefined || it.announcementId === announcementId)

/** 이 센터에서 맡긴 글. 화면이 열린 뒤 dropNotice로 비운다. */
export function readNotice(centerId: string, of = NEW): Kept | undefined {
  dropOthers()
  return useKept.getState().kept.find((it) => isOf(it, centerId, of))
}

/** 그 글만 비운다. 화면을 여는 사이에 새로 맡긴 글은 남는다. */
export const dropNotice = (done: Kept) =>
  useKept.setState(({ kept }) => ({ kept: kept.filter((it) => it !== done) }))

/** 지워진 공지에 하던 것을 모두 비운다. */
export const dropNoticesOf = (announcementId: string) =>
  useKept.setState(({ kept }) => ({ kept: kept.filter((it) => it.announcementId !== announcementId) }))

/** 됐는지 모르는 글. 목록, 상세, 공지 작성의 위쪽 안내가 쓴다. */
export const useLostNotice = (centerId: string, of = NEW) =>
  useKept(({ kept }) => kept.find((it) => it.lost && isOf(it, centerId, of)))
