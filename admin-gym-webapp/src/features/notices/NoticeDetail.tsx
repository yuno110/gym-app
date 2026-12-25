import { CircleAlert } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import type { AnnouncementResult } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { useTargetCheck } from '@/access/use-target-check'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dropCenterQueries } from '@/lib/query'
import { cn } from '@/lib/utils'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { LostRemove, LostUpdate } from './LostNotices'
import { dropNotice, useLostNotice } from './notice-draft'
import { isSameNotice, noticeForm, remove, REMOVED } from './notice-form'
import { publishedLabel, useNotice } from './notices-queries'

const REMOVE = commandWords('삭제')
/** 지워진 것도 정지도 아닌 409 */
const CHANGED = { title: '잠시 문제가 생겼어요', text: `${REMOVE.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 권한으로 거절돼 다시 확인하고 돌아왔다. 관리 권한만 없어졌을 수도 있다. */
const DENIED = '공지를 삭제하지 않았어요. 지금 내용을 확인해 주세요.'

type Props = {
  announcementId: string
  /** 공지 목록의 주소 */
  base: string
  /** 이미 지워진 공지다. 목록으로 가서 알린다. */
  onDeleted: () => void
}

/** AW-42 공지 상세. 수정으로 가고, 확인창을 거쳐 지운다. */
export function NoticeDetail({ announcementId, base, onDeleted }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const canManage = allows(center, 'notice_manage')
  const writable = canWrite(center)
  const navigate = useNavigate()
  // 제목은 읽는 동안에도 있다. 공지를 고르면 바로 초점을 받는다.
  const titleRef = useScreenTitle()
  const { data, failed, isFetching, deleted, refused, reload, reread } = useNotice(announcementId)

  const [asking, setAsking] = useState(false)
  const toList = () => void navigate(base, { replace: true })
  const command = useCommand<AnnouncementResult>(() => {
    showToast(REMOVED)
    toList()
  }, null)
  const { state } = command
  const block = useCommandBlock({ operation: 'delete_announcement', centerId, input: { announcementId } })
  const unknown = state.kind === 'unknown'
  // 목록에 보일 안내는 보낸 쪽(remove의 lost)이 이미 맡겼다.
  const onUnknown = useEffectEvent(toList)
  useLayoutEffect(() => {
    if (unknown) onUnknown()
  }, [unknown])

  // 여기서 지운 것은 "이미 삭제된 공지"가 아니다. 끝난 뒤에도 화면이 넘어갈 때까지 처리 중이다.
  const gone = deleted && state.kind !== 'running' && !unknown
  const leave = useEffectEvent(onDeleted)
  useEffect(() => {
    if (gone) leave()
  }, [gone])

  const denied = state.kind === 'rejected' && errorHandling(state.code) === 'recheck-access'
  const recheck = useEffectEvent(() => {
    dropCenterQueries()
    restartEntry({ path: `notices/${announcementId}`, need: 'notice_read', notice: DENIED })
  })
  useLayoutEffect(() => {
    if (denied) recheck()
  }, [denied])

  const check = useTargetCheck(state, reread)
  const problem = suspendedNotice(check, REMOVE, CHANGED, { noInput: true })
  /** 정지됐으면 다시 누를 것이 없으므로 창을 닫고 상세 위에 알린다. */
  const [stopped, setStopped] = useState<typeof problem>()
  if (asking && check.result === 'suspended') {
    setStopped(problem)
    setAsking(false)
  }
  const told = asking ? undefined : (problem ?? (writable ? undefined : stopped))
  const [toldId, noteId] = [useId(), useId()]

  const lostUpdate = useLostNotice(centerId, { task: 'update', announcementId })
  const lostRemove = useLostNotice(centerId, { task: 'delete', announcementId })
  // 앞서 읽은 것이 있어도 지워졌거나 볼 수 없게 됐으면 보이지 않는다.
  // 여기서 지운 것은 화면이 넘어갈 때까지 둔다. 확인창이 먼저 내려가면 처리 중이 풀려 남이 지운 것으로 안다.
  const notice = gone || refused ? undefined : data
  // 저장하려던 대로 저장돼 있는 것을 보고 나가면 더 할 일이 없으므로 안내를 거둔다.
  const isSaved = lostUpdate && notice && !isFetching && !failed && isSameNotice(noticeForm(notice), lostUpdate.form)
  const endSeen = useEffectEvent(() => {
    if (isSaved) dropNotice(lostUpdate)
  })
  useEffect(() => () => endSeen(), [])

  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  return (
    <>
      {canManage && lostUpdate && !gone && !refused && (
        <div className="max-w-180">
          <LostUpdate>{writable && '바뀌지 않았으면 수정을 눌러 다시 저장해 주세요. '}고치던 내용은 남아 있어요.</LostUpdate>
        </div>
      )}
      {/* PC에서는 옆의 목록 위에 있다. */}
      {canManage && lostRemove && !gone && !refused && (
        <div className="max-w-180 lg:hidden">
          <LostRemove lost={lostRemove} writable={writable} />
        </div>
      )}
      {told && (
        <div className="max-w-180">
          <CommandNotice
            id={toldId}
            state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
            words={REMOVE}
            rejected={told}
            howToCheck=""
          />
        </div>
      )}
      <header className={cn('flex max-w-180 items-start justify-between gap-gym-12', !notice && 'sr-only')}>
        <div className="flex min-w-0 flex-1 flex-col gap-gym-4 pt-gym-4">
          <div className="flex flex-wrap items-center gap-x-gym-12 gap-y-gym-4">
            <h2 ref={titleRef} tabIndex={-1} className="min-w-0 text-gym-heading-20 font-extrabold text-balance sm:text-gym-title-26">
              {notice?.title ?? '공지 상세'}
            </h2>
            {notice?.isPinned && <Chip tone="accent">고정</Chip>}
          </div>
          {notice && (
            <p className="text-gym-muted">
              <span className="whitespace-nowrap">{publishedLabel(notice.publishedAt)}</span> 게시
            </p>
          )}
        </div>
        {notice &&
          canManage &&
          (writable ? (
            <ActionLink to={`${base}/${announcementId}/edit`} className="shrink-0">
              수정
            </ActionLink>
          ) : (
            <ActionButton blocked aria-describedby={SUSPENDED_NOTE_ID} className="shrink-0">
              수정
            </ActionButton>
          ))}
      </header>
      {!notice && (
        <div className="grid lg:flex-1">
          {refused ? (
            <StateBlock
              kind="empty"
              icon={CircleAlert}
              title="이 공지를 볼 수 없어요"
              lines={['공지 목록에서 다시 확인해 주세요.']}
              action={<ActionLink to={base}>공지 목록으로</ActionLink>}
            />
          ) : failed && !gone ? (
            <StateBlock kind="error" title="공지를 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock kind="loading" title="공지를 불러오고 있어요" />
          )}
        </div>
      )}
      {notice && failed && <StateBlock kind="stale" onRetry={retry} />}
      {notice && isFetching && (
        <p role="status" className="sr-only">
          공지를 불러오고 있어요
        </p>
      )}
      {notice && (
        // 다시 읽는 동안에는 앞서 읽은 내용을 흐리게 둔다. 본문은 서식 없는 글자로만 보인다.
        <div className={cn('max-w-180 rounded-gym-20 bg-gym-surface p-gym-16 sm:p-gym-24', isFetching && 'opacity-50')}>
          <p className="whitespace-pre-wrap">{notice.body}</p>
        </div>
      )}
      {notice && canManage && (
        <div className="flex max-w-180 items-center justify-between gap-gym-12 border-t border-gym-line pt-gym-20 max-sm:mt-gym-12">
          <p id={noteId} className="text-gym-label-14 text-gym-muted">
            삭제하면 되돌릴 수 없어요.
          </p>
          <ActionButton
            tone="danger"
            busy={block === 'running'}
            blocked={!writable || check.blocks}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : check.blocks && told ? toldId : noteId}
            onClick={() => setAsking(true)}
            className="shrink-0"
          >
            {block === 'running' ? REMOVE.running : REMOVE.run}
          </ActionButton>
        </div>
      )}
      {notice && (
        <ConfirmDialog
          title="이 공지를 삭제할까요?"
          open={asking}
          onClose={() => setAsking(false)}
          // 결과를 모르면 이 창에서 알리지 않는다. 목록으로 옮길 때까지 처리 중의 모습이다.
          command={unknown ? { ...command, state: { kind: 'running' } } : command}
          onRun={() => command.run(remove(centerId, notice))}
          words={REMOVE}
          facts={[{ name: '제목', lines: [notice.title] }]}
          note="회원 앱에서도 바로 사라지고 되돌릴 수 없어요."
          rejected={problem}
          howToCheck=""
          small
          danger
        />
      )}
    </>
  )
}
