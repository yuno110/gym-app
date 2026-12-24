import { CircleAlert, RotateCw } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useNavigate } from 'react-router'
import type { Approved, JoinResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { allows } from '@/access/permissions'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords, type CommandWords } from '@/command/command-words'
import { holdUntilShown } from '@/command/repeat-press'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { FormBar } from '@/forms/FormBar'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { genderLabel } from '@/lib/gender'
import { phoneLabel } from '@/lib/phone'
import { dropCenterQueries } from '@/lib/query'
import { cn } from '@/lib/utils'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Chip } from '@/ui/Chip'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { FactGrid } from '@/ui/FactGrid'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useReplacedScreen, useScreenTitle } from '@/ui/use-screen-title'
import { LinkChoice } from './LinkChoice'
import { approve, linkName, linkOf, reject, REJECTED, requestedLabel, type JoinRequest, type Link } from './request-form'
import { isFinishedHere, useApprovedLink, useLinkCandidates, type JoinRequestList } from './requests-queries'

const APPROVE = commandWords('승인')
const NEXT = commandWords('승인', { run: '다음' })
const APPROVE_OLD = commandWords('승인', { run: '이어서 승인' })
const REJECT = commandWords('거절')
const CHECK_APPROVED = '등록 신청과 회원 목록을 확인해 주세요.'
const CHECK_REJECTED = '등록 신청 목록에 이 신청이 남아 있는지 확인해 주세요.'
const CHANGED_TITLE = '그사이 신청이 바뀌었어요'
/** 확인창 안. 돌아가기를 누르면 다시 읽는다. */
const CHANGED = {
  title: CHANGED_TITLE,
  text: '처리하지 않았어요. 돌아가면 신청을 다시 읽어요. 내용을 확인하고 다시 골라 주세요.',
}
/** 확인창을 먼저 닫은 뒤에 알았을 때. 이미 다시 읽고 있다. */
const CHANGED_LATE = { title: CHANGED_TITLE, text: '처리하지 않았어요. 내용을 확인하고 다시 골라 주세요.' }

/** 확인창을 열 때의 신청과 승인 방법. 처리하는 동안 목록에서 빠져도 창의 내용은 그대로다. */
type Asked = { request: JoinRequest; review: string; link: Link | null; way: string }
type Step = 'approve' | 'history' | 'reject'

type Props = {
  joinRequestId: string
  list: JoinRequestList
  /** 등록 신청 목록의 주소 */
  base: string
}

/** AW-11 신청 검토. 승인과 거절이 끝나거나 볼 수 없게 된 뒤의 모습까지 그린다. */
export function RequestReview({ joinRequestId, list, base }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const navigate = useNavigate()
  const titleRef = useScreenTitle()
  const doneRef = useRef<HTMLHeadingElement>(null)
  const [staleId, whyId, lostId, changedId] = [useId(), useId(), useId(), useId()]

  const [asked, setAsked] = useState<Asked | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  /** 승인을 마친 회원의 이름 */
  const [approved, setApproved] = useState<string | null>(null)
  const [rejected, setRejected] = useState(false)

  const approval = useCommand<Approved>(() => {
    setApproved(asked!.request.name)
    setStep(null)
  }, null)
  const refusal = useCommand<JoinResult>(() => {
    // 목록으로 가기 전에 신청자의 정보를 화면에서 지운다.
    setRejected(true)
    setAsked(null)
    setStep(null)
    showToast(REJECTED)
    void navigate(base, { replace: true })
  }, null)
  const leaving = useLeaveWhenDenied(approval.state, refusal.state)

  const request = list.data?.find((it) => it.joinRequestId === joinRequestId)
  const review = useLinkCandidates(joinRequestId, list, leaving)
  // 다시 읽으면 고른 것과 펼친 것을 버린다.
  const [chosen, setChosen] = useState<{ readAt: number; pick: string | null; open: string | null } | null>(null)
  const { pick, open } = chosen?.readAt === review.readAt ? chosen : { pick: null, open: null }
  const choose = (next: { pick?: string; open?: string | null }) =>
    setChosen({ readAt: review.readAt, pick, open, ...next })

  /** 창을 닫은 뒤 초점을 제목에 둘지. 여는 버튼은 다시 읽는 동안 막힌다. */
  const toTitle = useRef(false)

  const approvalCheck = useSuspendedCheck(approval.state)
  const refusalCheck = useSuspendedCheck(refusal.state)

  const subject = { centerId, input: { joinRequestId } }
  const approvalBlock = useCommandBlock({ operation: 'approve_join', ...subject })
  const refusalBlock = useCommandBlock({ operation: 'reject_join', ...subject })

  const { refetch } = list
  function reload() {
    // 목록을 읽으면 승인 방법도 이어서 다시 읽는다.
    setChosen(null)
    void refetch({ cancelRefetch: false })
  }
  // 창을 닫은 뒤에 정지가 아닌 것을 알았으면 그때 다시 읽는다.
  const changedLate = step === null && (approvalCheck.result === 'active' || refusalCheck.result === 'active')
  useEffect(() => {
    if (changedLate) void refetch({ cancelRefetch: false })
  }, [changedLate, refetch])

  function ask(next: 'approve' | 'reject', link: Link | null) {
    if (!request) return
    toTitle.current = false
    const { data } = review
    setAsked({ request, link, review: data?.review ?? '', way: data && link ? linkName(data, link) : '' })
    setStep(next)
  }
  function close(check: ReturnType<typeof useSuspendedCheck>) {
    setStep(null)
    if (check.result !== 'active') return
    toTitle.current = true
    reload()
  }
  function runApproval() {
    if (!asked?.link) return
    const command = approve(centerId, asked.request, asked.review, asked.link)
    if (step === 'approve' && asked.link.mode === 'restore') {
      // "다음"을 두 번 누른 것이 두 번째 확인을 지나지 않게 한다.
      holdUntilShown(command)
      setStep('history')
    } else approval.run(command)
  }
  // 창이 떠 있는 동안 신청이 목록에서 빠지면 연 버튼이 없다.
  const finalFocus = () => doneRef.current ?? (toTitle.current || !request ? titleRef.current : null) ?? true

  const applicant = asked ? [{ name: '신청자', lines: [asked.request.name, phoneLabel(asked.request.phone)] }] : []
  const link = review.data ? linkOf(review.data, pick) : null
  const readOnly = !canWrite(center)
  const listFailed = list.isError && !list.isFetching
  const unsure = approvalCheck.blocks || refusalCheck.blocks
  const working = approvalBlock === 'running' || refusalBlock === 'running'
  const why = review.failed || (review.data && review.data.mode !== 'restore' && !link)
    ? '승인 방법을 다시 읽어야 승인할 수 있어요.'
    : !review.data
      ? '승인 방법을 확인한 뒤 승인할 수 있어요.'
      : link
        ? null
        : '이어 줄 기록이나 새 회원으로 등록을 골라야 승인할 수 있어요.'
  // 두 버튼이 함께 막히는 까닭
  const shared = readOnly ? SUSPENDED_NOTE_ID : unsure ? changedId : listFailed ? staleId : undefined
  const canPress = !readOnly && !unsure && !listFailed && !working && !list.isFetching

  const note = (check: ReturnType<typeof useSuspendedCheck>, words: CommandWords) =>
    suspendedNotice(check, words, step ? CHANGED : CHANGED_LATE, { noInput: true })
  const [approvalNote, refusalNote] = [note(approvalCheck, APPROVE), note(refusalCheck, REJECT)]

  const lost = [
    ...(approvalBlock === 'unknown' ? [{ id: `${lostId}-a`, words: APPROVE, howToCheck: CHECK_APPROVED }] : []),
    ...(refusalBlock === 'unknown' ? [{ id: `${lostId}-r`, words: REJECT, howToCheck: CHECK_REJECTED }] : []),
  ]
  const lostTitle = ({ unknown, doNotRepeat }: CommandWords) => `${unknown}. ${doNotRepeat}`

  /** 실행 줄에 보일 막힌 이유. 예전 기록을 펼치면 위쪽 안내가 화면 밖이다. 정지 센터의 안내는 늘 보인다. */
  function whyBlocked() {
    if (readOnly) return undefined
    // 창이 열려 있으면 변경의 결과는 창 안에 있다.
    if (unsure) return step === null ? noticeLine(approvalCheck.blocks ? approvalNote : refusalNote) : undefined
    const reasons = step === null ? lost.map(({ words }) => lostTitle(words)) : []
    if (why && !listFailed && approvalBlock !== 'unknown') reasons.push(why)
    return reasons.join(' ')
  }
  const barNote = whyBlocked()
  // 승인 방법을 읽는 동안의 까닭 하나뿐이면 곧 사라진다.
  const reading = barNote === why && !review.data && !review.failed

  function body() {
    if (rejected || leaving) return null
    if (approved !== null) return <DonePanel titleRef={doneRef} name={approved} joinRequestId={joinRequestId} base={base} />
    const title = (
      <h2
        ref={titleRef}
        tabIndex={-1}
        className={cn(request && !review.refused ? 'text-gym-heading-20 font-extrabold text-balance sm:text-gym-title-26' : 'sr-only')}
      >
        {request && !review.refused ? request.name : '신청 검토'}
      </h2>
    )
    if (!list.data) {
      return (
        <>
          {title}
          {/* 1024px부터는 옆의 목록이 보인다. */}
          <div className="lg:hidden">
            {listFailed ? (
              <StateBlock kind="error" title="등록 신청을 불러오지 못했어요" onRetry={reload} />
            ) : (
              <StateBlock kind="loading" title="등록 신청을 불러오고 있어요" />
            )}
          </div>
        </>
      )
    }
    if (!request || review.refused) {
      // 새로 읽는 중이거나 아직 처리하는 중이면 없어졌다고 말하지 않는다.
      if (list.isFetching || working) {
        return (
          <>
            {title}
            <StateBlock kind="loading" title="등록 신청을 불러오고 있어요" />
          </>
        )
      }
      return (
        <>
          {title}
          <Ended lost={lost} finished={isFinishedHere(joinRequestId)} base={base} onLostFocus={() => titleRef.current?.focus()} />
        </>
      )
    }
    return (
      <>
        <header className="flex items-start justify-between gap-gym-12">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-gym-12 gap-y-gym-4 pt-gym-4">
            {title}
            {!request.consented && <Chip tone="warn">동의 확인 안 됨</Chip>}
          </div>
          <IconButton tone="surface" icon={RotateCw} label="신청 다시 읽기" onClick={reload} />
        </header>
        {step === null && approvalNote && (
          <CommandNotice id={changedId} state={REFUSED} words={APPROVE} rejected={approvalNote} howToCheck="" />
        )}
        {step === null && refusalNote && (
          <CommandNotice id={changedId} state={REFUSED} words={REJECT} rejected={refusalNote} howToCheck="" />
        )}
        {listFailed && (
          <div className="lg:hidden">
            <StateBlock kind="stale" id={staleId} onRetry={reload} />
          </div>
        )}
        {step === null &&
          lost.map(({ id, words }) => <Notice key={id} id={id} tone="warn" title={lostTitle(words)} />)}
        {!request.consented && (
          <Notice tone="surface" title="회원의 정보 제공 동의를 확인하지 못했어요">
            <p>승인하거나 거절할 때 다시 확인해요.</p>
          </Notice>
        )}
        <div className={cn(list.isFetching && 'opacity-50')}>
          <Panel title="신청자 정보" aria-label="신청자 정보">
            <FactGrid
              facts={[
                { name: '휴대폰 번호', lines: [phoneLabel(request.phone)] },
                { name: '생년월일', lines: [request.birthDate] },
                { name: '성별', lines: [genderLabel(request.gender)] },
                { name: '신청한 때', lines: [requestedLabel(request.requestedAt)] },
              ]}
            />
          </Panel>
        </div>
        <Panel title={review.data && review.data.mode !== 'restore' ? '승인하면' : '예전 기록'}>
          {review.data ? (
            <LinkChoice
              joinRequestId={joinRequestId}
              review={review.data}
              pick={pick}
              onPick={(pick) => choose({ pick })}
              open={open}
              onOpen={(open) => choose({ open })}
              canOpen={allows(center, 'member_read')}
            />
          ) : review.failed ? (
            <StateBlock kind="error" title="예전 기록을 확인하지 못했어요" onRetry={review.retry} inPanel />
          ) : (
            <StateBlock kind="loading" title="예전 기록이 있는지 확인하고 있어요" inPanel />
          )}
        </Panel>
        <FormBar note={barNote ? { id: whyId, text: barNote, reading } : undefined}>
          <ActionButton
            tone="danger"
            busy={refusalBlock === 'running'}
            blocked={!canPress || refusalBlock === 'unknown'}
            aria-describedby={shared ?? (refusalBlock === 'unknown' ? `${lostId}-r` : undefined)}
            onClick={() => ask('reject', null)}
          >
            거절
          </ActionButton>
          <ActionButton
            tone="primary"
            busy={approvalBlock === 'running'}
            blocked={!canPress || approvalBlock === 'unknown' || why !== null}
            aria-describedby={shared ?? (approvalBlock === 'unknown' ? `${lostId}-a` : why ? whyId : undefined)}
            onClick={() => ask('approve', link)}
            className="max-sm:flex-1"
          >
            승인
          </ActionButton>
        </FormBar>
      </>
    )
  }

  const restores = asked?.link?.mode === 'restore'
  return (
    <>
      {body()}
      <ConfirmDialog
        title="등록 신청을 승인할까요?"
        open={step === 'approve'}
        onClose={() => close(approvalCheck)}
        command={approval}
        onRun={runApproval}
        words={restores ? NEXT : APPROVE}
        facts={[...applicant, { name: '승인 방법', lines: [asked?.way ?? ''] }]}
        effects={{ title: '승인하면', lines: ['회원에게 등록 승인 알림이 가요.'] }}
        rejected={approvalNote}
        howToCheck={CHECK_APPROVED}
        finalFocus={finalFocus}
      />
      {/* 예전 기록을 이으면 한 번 더 확인한다. 이 창을 닫으면 아무것도 보내지 않는다. */}
      <ConfirmDialog
        title="예전 기록을 이어 줄까요?"
        open={step === 'history'}
        onClose={() => close(approvalCheck)}
        command={approval}
        onRun={runApproval}
        words={APPROVE_OLD}
        facts={[...applicant, { name: '이을 기록', lines: [asked?.way ?? ''] }]}
        effects={{
          title: '한 번 더 확인해 주세요',
          lines: ['이 회원에게 예전 기록과 수강권이 보이게 돼요', '승인한 뒤에는 이 화면에서 되돌릴 수 없어요.'],
        }}
        rejected={approvalNote}
        howToCheck={CHECK_APPROVED}
        finalFocus={finalFocus}
      />
      <ConfirmDialog
        title="등록 신청을 거절할까요?"
        open={step === 'reject'}
        onClose={() => close(refusalCheck)}
        command={refusal}
        onRun={() => asked && refusal.run(reject(centerId, asked.request))}
        words={REJECT}
        danger
        facts={applicant}
        effects={{
          title: '거절하면',
          lines: ['신청자 정보를 더 볼 수 없어요.', '회원에게 등록 거절 알림이 가요. 알림에 사유는 없어요.'],
        }}
        rejected={refusalNote}
        howToCheck={CHECK_REJECTED}
        finalFocus={finalFocus}
      />
    </>
  )
}

/** 창 밖의 안내가 그릴 상태. 창을 닫으면 변경의 상태는 비워진다. */
const REFUSED: CommandState = { kind: 'rejected', code: 'STATE_CHANGED' }

/** 권한이 없거나 없는 신청이라 거절됐다. 본인과 소속을 다시 확인하고 목록으로 간다. */
function useLeaveWhenDenied(...states: CommandState[]) {
  const denied = states.some((state) => state.kind === 'rejected' && errorHandling(state.code) === 'recheck-access')
  useLayoutEffect(() => {
    if (!denied) return
    dropCenterQueries()
    restartEntry({
      path: 'requests',
      need: 'application_manage',
      notice: '신청을 처리할 수 없어 목록으로 돌아왔어요',
    })
  }, [denied])
  return denied
}

type EndedProps = {
  /** 결과를 모르는 승인이나 거절 */
  lost: { id: string; words: CommandWords; howToCheck: string }[]
  /** 여기서 승인이나 거절을 마쳤다. */
  finished: boolean
  base: string
  onLostFocus: () => void
}

/** 목록에 없는 신청. 결과를 모르는 처리가 있으면 사라졌다는 것만으로 끝났다거나 남이 처리했다고 말하지 않는다. */
function Ended({ lost: [lost], finished, base, onLostFocus }: EndedProps) {
  useReplacedScreen(onLostFocus)
  const { title, lines } = lost
    ? {
        title: lost.words.unknown,
        lines: [`${lost.words.doNotRepeat} ${lost.howToCheck}`, '계속 확인되지 않으면 운영자에게 문의해 주세요.'],
      }
    : finished
      ? { title: '처리를 마친 신청이에요', lines: ['등록 신청 목록에서 다른 신청을 확인해 주세요.'] }
      : { title: '이 신청을 더 볼 수 없어요', lines: ['회원이 취소했거나 다른 사람이 먼저 처리했어요.'] }
  return (
    <div className="grid flex-1 max-lg:flex-none">
      <StateBlock
        kind="empty"
        icon={CircleAlert}
        title={title}
        lines={lines}
        action={<ActionLink to={base}>등록 신청 목록으로</ActionLink>}
      />
    </div>
  )
}

type DoneProps = { titleRef: Ref<HTMLHeadingElement>; name: string; joinRequestId: string; base: string }

/** 승인을 마친 뒤. 회원 조회 권한이 있으면 그 회원의 상세로 갈 수 있다. */
function DonePanel({ titleRef, name, joinRequestId, base }: DoneProps) {
  const center = useCenterScope()!
  const canSeeMember = allows(center, 'member_read')
  const { data, isError, isFetching } = useApprovedLink(joinRequestId, canSeeMember)
  const failed = isError && !isFetching
  return (
    <section
      role="status"
      className="flex flex-col items-start gap-gym-16 rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24"
    >
      <h2 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold text-balance sm:text-gym-title-26">
        {name} 회원을 승인했어요
      </h2>
      <p>회원에게 등록 승인 알림이 가요.</p>
      {failed && <p className="text-gym-muted">회원은 회원 목록에서 찾아 주세요.</p>}
      <div className="flex flex-wrap gap-gym-8">
        {data ? (
          <ActionLink tone="primary" to={`/centers/${center.centerId}/members/${data.centerMemberId}`}>
            회원 상세로 가기
          </ActionLink>
        ) : (
          canSeeMember &&
          !failed && (
            <ActionButton tone="primary" busy>
              회원 상세로 가기
            </ActionButton>
          )
        )}
        <ActionLink to={base}>등록 신청 목록으로</ActionLink>
      </div>
    </section>
  )
}
