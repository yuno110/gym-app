import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlert } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import type { AnnouncementResult } from '../../../../contracts/generated/admin/types.gen.js'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { useTargetCheck } from '@/access/use-target-check'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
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
import { Notice } from '@/ui/Notice'
import { Plate } from '@/ui/Plate'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useOpeningPress } from '@/ui/use-opening-press'
import { useScreenTitle } from '@/ui/use-screen-title'
import { dropNotice, noticeKeeper, readNotice, type Kept } from './notice-draft'
import { isSameNotice, noticeForm, noticeSchema, PIN_HELP, SAVED, update, type NoticeForm } from './notice-form'
import { NoticeFields } from './NoticeFields'
import { forgetNotice, useNotice, type NoticeDetailData } from './notices-queries'

const SAVE = commandWords('저장')
/** 지워진 것도 정지도 아닌 409와 일시 장애 */
const CHANGED = { title: '잠시 문제가 생겼어요', text: `${SAVE.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = {
  title: '저장하지 못했어요',
  text: '제목과 본문을 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
/** 권한은 그대로인데 거절됐다. */
const DENIED = '공지를 저장하지 않았어요. 내용을 확인하고 다시 저장해 주세요.'

/** AW-41 공지 수정. 확인창 없이 저장한다. 결과를 모르면 상세에서 지금 내용을 확인하게 한다. */
export function NoticeEditPage() {
  const announcementId = useParams().announcementId!
  // 다른 공지의 수정으로 바로 옮기면 처음부터 시작한다.
  return <NoticeEdit key={announcementId} announcementId={announcementId} />
}

function NoticeEdit({ announcementId }: { announcementId: string }) {
  const center = useCenterScope()!
  const { centerId } = center
  const list = `/centers/${centerId}/notices`
  const detail = `${list}/${announcementId}`
  /** 목록을 볼 수 없으면 첫 화면으로 간다. */
  const [away, awayName] = allows(center, 'notice_read') ? [list, '공지 목록으로'] : ['/', '첫 화면으로']
  const navigate = useNavigate()
  const titleRef = useScreenTitle()
  const { data, failed, isFetching, deleted, refused, reload, reread } = useNotice(announcementId, true)
  /**
   * 권한을 다시 확인하기 전에 고치던 글. 화면이 열릴 때 한 번 받고 비운다. 돌아온 화면이 공지를 읽지 못해 채우지 못하고
   * 떠났으면 다음에 여는 화면은 지금 값이다. 결과를 모르는 글(lost)은 상세와 목록이 알리므로 폼이 채울 때까지 남긴다.
   */
  const [denied] = useState(() => {
    const kept = readNotice(centerId, { task: 'update', announcementId })
    return kept?.lost ? undefined : kept
  })
  useEffect(() => {
    if (denied) dropNotice(denied)
  }, [denied])
  const block = useCommandBlock({ operation: 'update_announcement', centerId, input: { announcementId } })
  const waiting = block === 'running'
  /** 앞의 저장이 끝나기를 기다렸다. 거절됐으면 이 화면에서 알린다. */
  const [waited, setWaited] = useState(false)
  if (waiting && !waited) setWaited(true)

  /**
   * 입력을 채운 공지. 이 화면을 열고 새로 읽은 값으로만 채운다. 앞서 읽어 둔 값을 고쳐 보내면 그사이 바뀐 것을 되돌린다.
   * 처리 중에 나갔다가 다시 열었으면 앞의 저장이 끝난 뒤에 다시 읽은 값이다.
   */
  const [notice, setNotice] = useState<NoticeDetailData>()
  if (!notice && data && !deleted && !isFetching && !failed && !waiting) setNotice(data)

  /** 이미 지워졌다. 상세가 목록으로 보내 알린다. 고치던 내용은 남기지 않는다. */
  const leave = useEffectEvent(() => {
    forgetNotice(centerId, announcementId)
    leaveNow(() => void navigate(detail, { replace: true }))
  })
  useEffect(() => {
    if (deleted) leave()
  }, [deleted])

  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  return (
    <FormPane>
      <DetailBack to={refused ? away : detail} label={refused ? awayName : '공지 상세로'} />
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        공지 수정
      </h1>
      {notice ? (
        <EditForm notice={notice} denied={denied} detail={detail} waited={waited} reread={reread} />
      ) : (
        <Plate>
          {refused ? (
            <StateBlock
              kind="empty"
              icon={CircleAlert}
              title="이 공지를 볼 수 없어요"
              lines={['공지 목록에서 다시 확인해 주세요.']}
              action={<ActionLink to={away}>{awayName}</ActionLink>}
            />
          ) : waiting ? (
            <StateBlock kind="loading" title="앞서 누른 저장을 처리하고 있어요" />
          ) : failed && !deleted ? (
            <StateBlock kind="error" title="공지를 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock kind="loading" title="공지를 불러오고 있어요" />
          )}
        </Plate>
      )}
    </FormPane>
  )
}

type FormProps = {
  notice: NoticeDetailData
  /** 권한을 다시 확인하기 전에 고치던 글 */
  denied: Kept | undefined
  /** 공지 상세의 주소 */
  detail: string
  /** 처리 중에 나갔던 앞의 저장이 끝나기를 기다렸다가 열렸다. */
  waited: boolean
  /** 거절된 까닭을 알려고 공지를 다시 읽는다. 칸에 채운 값은 바꾸지 않는다. */
  reread: () => Promise<unknown>
}

/**
 * 앞의 저장이 거절된 것을 이 화면에서 누른 것처럼 다룬다. 로그인 갱신이 잠시 되지 않아 저장하지 못한 것(session-ended)도
 * callApi가 503으로 바꾸는 것과 같이 일시 장애다. 로그인이 정말 끝났으면 이 화면이 없다.
 */
function refusedState(code: string): CommandState {
  const handling = errorHandling(code)
  return handling === 'try-later' || handling === 'session-ended' ? { kind: 'busy' } : { kind: 'rejected', code }
}

function EditForm({ notice, denied, detail, waited, reread }: FormProps) {
  const center = useCenterScope()!
  const { centerId } = center
  const { announcementId } = notice
  const navigate = useNavigate()
  const mine = { task: 'update', announcementId } as const

  /** 다시 채울 글. 결과를 모르는 글도 한 번 채우면 비우므로 저장하지 않고 나가면 상세 위의 안내도 끝난다. */
  const [restored] = useState(() => denied ?? readNotice(centerId, mine))
  useEffect(() => {
    if (restored) dropNotice(restored)
  }, [restored])
  /** 기다리던 앞의 저장이 거절됐다. 저장하려던 글을 채우고, 여기서 다시 저장할 때까지 까닭을 알린다. */
  const [refused, setRefused] = useState(() => {
    const it = waited && !restored ? readNotice(centerId, { task: 'refused-update', announcementId }) : undefined
    return it?.code === undefined ? undefined : { form: it.form, state: refusedState(it.code) }
  })

  const saved = noticeForm(notice)
  const { control, handleSubmit, setFocus } = useForm<NoticeForm>({
    resolver: zodResolver(noticeSchema),
    defaultValues: { ...saved, ...(restored ?? refused)?.form },
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as NoticeForm
  const changed = !isSameNotice(form, saved)

  const command = useCommand<AnnouncementResult>(() => {
    showToast(SAVED)
    // 뒤로 가기로 이미 저장한 입력에 돌아오지 않는다.
    leaveNow(() => void navigate(detail, { replace: true }))
  }, form)
  const state = refused && command.state.kind === 'idle' ? refused.state : command.state
  // 고치던 글은 보낸 쪽(update의 lost)이 이미 맡겼다. 상세로 옮길 때까지 처리 중의 모습이다.
  const unknown = state.kind === 'unknown'
  const running = state.kind === 'running' || unknown
  useLeaveGuard(changed, running)
  const onUnknown = useEffectEvent(() => leaveNow(() => void navigate(detail, { replace: true })))
  useLayoutEffect(() => {
    if (unknown) onUnknown()
  }, [unknown])

  /** 틀린 칸이 있어 보내지 않았다. 앞의 거절 안내를 거두고 고칠 곳만 보인다. */
  function dropProblem() {
    setRefused(undefined)
    command.reset()
  }

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const recheck = useEffectEvent(() => {
    noticeKeeper(centerId, form, restored?.lost ?? false, mine)()
    dropCenterQueries()
    restartEntry({ path: `notices/${announcementId}/edit`, need: 'notice_manage', notice: DENIED })
  })
  useLayoutEffect(() => {
    if (handling === 'recheck-access') recheck()
  }, [handling])

  // 확인창이 없으므로 상세의 수정을 이어 누른 것이 저장이 되지 않게 한다. 다시 채운 글은 열자마자 저장할 수 있다.
  const isOpening = useOpeningPress(notice)
  const writable = canWrite(center)
  const check = useTargetCheck(state, reread)
  const [problemId, whyId] = [useId(), useId()]
  const problem =
    state.kind === 'busy' ? CHANGED : handling === 'fix-input' ? REFUSED : suspendedNotice(check, SAVE, CHANGED)

  /** 실행 줄에 보일 까닭. 위쪽 안내는 버튼까지 내려오면 보이지 않는다. 정지는 상단 안내가 말한다. */
  function whyNot() {
    if (!writable) return undefined
    if (check.blocks) return problem && { text: problem.title }
    if (!changed) return { text: '바꾼 내용이 없어요.' }
    // 다시 누를 수 있으므로 줄을 붙이지 않는다(reading).
    return problem && { text: noticeLine(problem)!, reading: true }
  }
  const why = whyNot()

  return (
    <>
      <Notice tone="surface" title="수정해도 회원에게 알림이 다시 가지 않아요." />
      {problem && (state.kind === 'busy' || state.kind === 'rejected') && (
        <CommandNotice id={problemId} state={state} words={SAVE} rejected={problem} howToCheck="" />
      )}
      {restored?.lost && changed && (
        <Notice title="고치던 내용을 다시 채웠어요">
          <p>지금 저장된 내용과 다른 곳이 있어요.{writable && ' 확인하고 저장해 주세요.'}</p>
        </Notice>
      )}
      <FormBody
        aria-label="공지 수정"
        busy={running}
        onSubmit={(event) => {
          if (isOpening()) event.preventDefault()
          else void handleSubmit((values) => command.run(update(centerId, announcementId, values)), dropProblem)(event)
        }}
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <NoticeFields control={control} pinHelp={PIN_HELP} day={dateOf(notice.publishedAt)} />
        <FormBar note={why && { id: whyId, ...why }}>
          <ActionLink to={detail} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={running}
            blocked={!writable || !changed || check.blocks}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : why ? whyId : undefined}
          >
            {running ? SAVE.running : SAVE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
    </>
  )
}
