import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import type { AnnouncementResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormPane } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dateOf } from '@/lib/datetime'
import { dropCenterQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { showToast } from '@/ui/show-toast'
import { useScreenTitle } from '@/ui/use-screen-title'
import { DropButton } from './DropButton'
import { dropNotice, noticeKeeper, readNotice, useLostNotice, type Kept } from './notice-draft'
import {
  EMPTY,
  ifMissingElsewhere,
  noticeFacts,
  noticeSchema,
  publish,
  PUBLISHED,
  publishEffects,
  stillUnsure,
  stillUnsureLine,
  UNSURE,
  type NoticeForm,
} from './notice-form'
import { NoticeFields } from './NoticeFields'

const PUBLISH = commandWords('게시')
/** 정지 때문이 아닌 409. 이 화면에는 그사이 바뀔 대상이 없다. */
const CHANGED = { title: '잠시 문제가 생겼어요', text: `${PUBLISH.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = {
  title: '게시하지 못했어요',
  text: '제목과 본문을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
/** 권한은 그대로인데 거절됐다. */
const DENIED = '공지를 게시하지 않았어요. 내용을 확인하고 다시 게시해 주세요.'
/** 공지 목록을 볼 수 없는 사람이 게시의 응답을 받지 못했다. */
const UNSEEN = {
  title: '올라갔는지 확인하지 못했어요',
  text: '공지 목록을 볼 수 있는 사람에게 확인하고, 목록에 없을 때만 다시 게시해 주세요.',
}
/** 어느 공지의 안내인지 */
const whichOne = ({ form }: Kept) => `“${form.title}” 공지예요.`
const PIN_HELP = '고정하면 회원 앱 공지 목록 맨 위에 계속 보여요. 나중에 수정에서 풀 수 있어요.'

/** AW-41 공지 작성. 결과를 모르는 게시만 다른 변경과 다르다. 막지 않고 목록에서 확인하게 한다. */
export function NoticeFormPage() {
  const center = useCenterScope()!
  const { centerId } = center
  const list = `/centers/${centerId}/notices`
  const canRead = allows(center, 'notice_read')
  /** 목록을 볼 수 없으면 첫 화면으로 간다. */
  const back = canRead ? list : '/'
  const navigate = useNavigate()
  const titleRef = useScreenTitle()

  /** 맡아 둔 글. 한 번 채우면 비우므로 게시하지 않고 나가면 목록 위의 안내도 끝난다. */
  const [restored, setRestored] = useState(() => readNotice(centerId))
  useEffect(() => {
    if (restored) dropNotice(restored)
  }, [restored])
  // 미리 보기에만 쓴다. 게시 시각은 서버가 정한다.
  const [today] = useState(() => dateOf(new Date().toISOString()))

  const { control, handleSubmit, setFocus, reset, formState } = useForm<NoticeForm>({
    resolver: zodResolver(noticeSchema),
    defaultValues: { ...EMPTY, ...restored?.form },
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as NoticeForm
  const [asking, setAsking] = useState(false)
  /** 창을 닫은 뒤 초점을 받을 곳. 비어 있으면 누른 버튼이다. */
  const focusNext = useRef<HTMLElement>(null)

  /** 맡아 둔 글로, 주지 않으면 빈 입력으로 바꾼다. */
  function startOver(kept?: Kept) {
    reset({ ...EMPTY, ...kept?.form })
    setRestored(kept)
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
  }

  const command = useCommand<AnnouncementResult>(({ announcementId }) => {
    showToast(PUBLISHED)
    if (canRead) {
      // 뒤로 가기로 이미 게시한 입력에 돌아오지 않는다.
      leaveNow(() => void navigate(`${list}/${announcementId}`, { replace: true }))
      return
    }
    startOver()
    focusNext.current = titleRef.current
    setAsking(false)
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  const check = useSuspendedCheck(state)
  const block = useCommandBlock({ operation: 'publish_announcement', centerId, input: {} })
  const filled = formState.isDirty || restored !== undefined
  useLeaveGuard(filled, running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const recheck = useEffectEvent(() => {
    noticeKeeper(centerId, form, restored?.lost ?? false)()
    dropCenterQueries()
    restartEntry({ path: 'notices/new', need: 'notice_manage', notice: DENIED })
  })
  useLayoutEffect(() => {
    if (handling === 'recheck-access') recheck()
  }, [handling])

  // 쓰던 글은 보낸 쪽(publish의 lost)이 이미 맡겼다.
  const unknown = state.kind === 'unknown'
  const lost = useLostNotice(centerId)
  if (unknown && asking && !canRead) {
    // 확인할 목록을 볼 수 없으므로 이 화면에 글을 두고 알린다.
    if (lost) setRestored(lost)
    setAsking(false)
  }
  /**
   * 이 화면에 채우지 않은, 올라갔는지 모르는 글. 처리 중에 나갔다가 다시 연 화면에서 막혔던 게시가 풀리는 까닭이다.
   * 적던 것을 덮지 않고 알리기만 한다. 이 화면에서 보낸 것은 위에서 다루므로 보내는 동안에는 바꾸지 않는다.
   */
  const [unsure, setUnsure] = useState<Kept>()
  const left = lost === restored ? undefined : lost
  if (!running && !unknown && unsure !== left) setUnsure(left)
  const onUnknown = useEffectEvent(() => {
    if (canRead) {
      leaveNow(() => void navigate(list, { replace: true }))
      return
    }
    // 안내에 두면 그 안의 "비우고 새로 쓰기"가 초점을 받아, 이어 누르면 쓰던 글이 지워진다.
    focusNext.current = titleRef.current
  })
  useLayoutEffect(() => {
    if (unknown) onUnknown()
  }, [unknown])

  const writable = canWrite(center)
  /** 채운 글도 올라갔는지 모른다. */
  const again = restored?.lost ? restored : undefined
  const changed = suspendedNotice(check, PUBLISH, CHANGED)
  const [changedId, whyId] = [useId(), useId()]
  // 창이 열려 있으면 결과는 창 안에 있다. 정지는 상단 안내가 말한다.
  const blocked = writable && check.blocks && changed && !asking ? { id: whyId, text: changed.title } : undefined
  // 채운 글의 안내와 함께 보이거나 목록을 볼 수 없으면, 지금 칸의 글 이야기로 읽히지 않게 제목으로 가른다.
  const line = unsure && (canRead && !again ? UNSURE : stillUnsureLine(unsure))
  // 아래로 내려온 화면에서도 처리 중이던 버튼이 풀린 까닭이 보인다. 막힌 것은 아니므로 줄을 붙이지 않는다(reading).
  const note = blocked ?? (writable && line && !asking ? { id: whyId, text: line, reading: true } : undefined)

  return (
    <FormPane>
      <DetailBack to={back} label={canRead ? '공지 목록으로' : '첫 화면으로'} />
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        공지 작성
      </h1>
      <Notice tone="surface" title="게시하면 등록된 회원 모두에게 알림이 한 번 가요">
        <p>게시한 뒤에도 고치거나 지울 수 있어요. 고쳐도 알림은 다시 가지 않아요.</p>
      </Notice>
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {changed && !asking && (
        <CommandNotice
          id={changedId}
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={PUBLISH}
          rejected={changed}
          howToCheck=""
        />
      )}
      {again && (
        <Notice
          title={canRead ? '쓰던 내용을 다시 채웠어요' : UNSEEN.title}
          action={
            <DropButton of={again} onDrop={startOver}>
              비우고 새로 쓰기
            </DropButton>
          }
        >
          {(unsure || !canRead) && <p>{whichOne(again)}</p>}
          {canRead ? (
            <p>앞서 올라갔는지 확인하지 못한 공지예요.{writable && ' 목록에 없을 때만 다시 게시해 주세요.'}</p>
          ) : (
            writable && <p>{UNSEEN.text}</p>
          )}
        </Notice>
      )}
      {unsure && (
        <Notice
          tone="warn"
          title={canRead ? UNSURE : UNSEEN.title}
          action={
            canRead ? (
              <ActionLink to={list}>공지 목록으로</ActionLink>
            ) : (
              !filled && <ActionButton onClick={() => startOver(unsure)}>쓰던 내용 열기</ActionButton>
            )
          }
        >
          {!canRead && <p>{whichOne(unsure)}</p>}
          {writable && <p>{canRead ? ifMissingElsewhere(unsure) : UNSEEN.text}</p>}
        </Notice>
      )}
      <FormBody
        aria-label="공지 작성"
        busy={running}
        onSubmit={handleSubmit(() => setAsking(true))}
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <NoticeFields control={control} pinHelp={PIN_HELP} day={today} />
        <FormBar note={note}>
          <ActionLink to={back} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={!writable || check.blocks}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : note ? whyId : changed && !asking ? changedId : undefined}
          >
            {block === 'running' ? PUBLISH.running : PUBLISH.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="공지를 게시할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        // 결과를 모르면 이 창에서 알리지 않는다. 목록으로 옮길 때까지 처리 중의 모습이다.
        command={unknown ? { ...command, state: { kind: 'running' } } : command}
        onRun={() => command.run(publish(centerId, form))}
        words={PUBLISH}
        facts={noticeFacts(form)}
        effects={publishEffects(form)}
        heads={unsure && [stillUnsure(unsure)]}
        rejected={handling === 'fix-input' ? REFUSED : changed}
        howToCheck=""
        finalFocus={() => {
          const next = focusNext.current
          focusNext.current = null
          return next ?? true
        }}
      />
    </FormPane>
  )
}
