import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCw } from 'lucide-react'
import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import type { CenterRef, PlatformCenter } from '../../../../../contracts/generated/admin/types.gen.js'
import { errorHandling, isMissingTarget } from '@/api/errors'
import { noticeLine } from '@/access/suspended-notice'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormPane } from '@/forms/FormLayout'
import { askToLeave, leaveNow } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { DetailBack } from '@/frame/DetailBack'
import { rereadQueries } from '@/lib/query'
import { ActionButton } from '@/ui/ActionButton'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { watchOpened } from '@/ui/opened-windows'
import { Plate } from '@/ui/Plate'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { BasicFields } from './BasicFields'
import {
  BASICS,
  basicSchema,
  basicsOf,
  changedBasics,
  editBasics,
  editFacts,
  followBasics,
  SAVED,
  type BasicForm,
} from './center-form'
import { CENTER_REREADS } from './center-state'
import { CENTERS, CHECK_RECORDS } from './center-text'
import { MissingCenter } from './CenterDetail'
import { restartFromList, usePlatformCenter } from './centers-queries'

const SAVE = commandWords('저장')
/** 확정된 두 문장을 이은 것. 위쪽 안내와 실행 줄이 같은 말을 한다. */
const LOST = `${SAVE.unknown}. ${SAVE.doNotRepeat}`
const UNCHANGED = '바꾼 내용이 없어요.'
/** 서버는 버전을 견주지 않고 나중에 저장한 것을 남긴다(D-10). 예약 규칙(AW-50)과 같은 말이다. */
const LAST_WINS = '이 창을 연 뒤에 다른 관리자가 바꾼 값이 있어도, 지금 저장하는 다섯 값이 남아요.'
const TRY_LATER = { title: '잠시 문제가 생겼어요', text: `${SAVE.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = { title: '저장하지 못했어요', text: '현재값을 확인해 주세요. 입력한 값은 그대로 있어요.' }
const DENIED = '센터 기본 정보를 저장하지 않았어요. 센터 목록에서 다시 확인해 주세요.'

/** 그사이 바뀐 칸을 알린다. 적은 값이 새 현재값과 같아졌으면 저장할 것이 없다. */
const drifted = (labels: string[], changed: boolean) => ({
  title: '그사이 센터 정보가 바뀌었어요',
  text: changed
    ? `${SAVE.notDone} 바뀐 칸: ${labels.join(', ')}. 현재값을 확인해 주세요. 입력한 값은 그대로 있어요.`
    : `${SAVE.notDone} ${UNCHANGED}`,
})

/** AW-73 센터 기본 정보 수정 */
export function CenterEditPage() {
  const { centerId = '' } = useParams()
  // 다른 센터로 바로 옮기면 처음부터 시작한다.
  return <CenterEdit key={centerId} centerId={centerId} />
}

/**
 * 화면을 열고 새로 읽은 값으로만 칸을 연다. 앞서 읽어 둔 값을 고치지 않은 칸에 담아 보내면 그사이 바뀐 것을 되돌린다.
 * 저장 중에 나갔다가 다시 열었으면 앞의 저장이 끝난 뒤에 읽은 값이다. 직접 다시 읽으면 칸을 닫고 처음부터 연다.
 */
function CenterEdit({ centerId }: { centerId: string }) {
  const titleRef = useScreenTitle()
  const query = usePlatformCenter(centerId)
  const { data, error, isSuccess, isFetchedAfterMount, isFetching, refetch } = query
  const block = useCommandBlock({ operation: 'edit_center', centerId, input: {} })
  const isSaving = block === 'running'
  const [opened, setOpened] = useState(false)
  if (!opened && isSuccess && isFetchedAfterMount && !isFetching && !isSaving) setOpened(true)

  function reload() {
    // 누른 버튼이나 고치던 칸이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    void refetch({ cancelRefetch: false })
  }
  /** 결과를 모를 때는 보낸 값과 현재값을 견줘야 하므로 칸을 그대로 두고 읽는다. */
  const reopen = () =>
    block === 'unknown'
      ? reload()
      : askToLeave(() => {
          setOpened(false)
          reload()
        }, 'reread')

  return (
    <FormPane narrow>
      <DetailBack to={`${CENTERS}/${centerId}`} label="센터 상세로" />
      <div className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          센터 기본 정보 수정
        </h1>
        <IconButton tone="surface" icon={RotateCw} label="센터 기본 정보 다시 읽기" onClick={reopen} />
      </div>
      {opened && data ? (
        <BasicEditor center={data} query={query} lost={block === 'unknown'} onReread={reload} />
      ) : (
        <Plate>
          {isSaving ? (
            <StateBlock kind="loading" title="앞서 누른 저장을 처리하고 있어요" />
          ) : isFetching || !error ? (
            <StateBlock kind="loading" title="센터 정보를 불러오고 있어요" />
          ) : isMissingTarget(error.result) ? (
            <MissingCenter />
          ) : (
            <StateBlock kind="error" title="센터 정보를 읽을 수 없어 수정할 수 없어요" onRetry={reload} />
          )}
        </Plate>
      )}
    </FormPane>
  )
}

type EditorProps = {
  /** 현재값. 다시 읽을 때마다 새 값이 된다. */
  center: PlatformCenter
  query: Pick<ReturnType<typeof usePlatformCenter>, 'isError' | 'isFetching' | 'refetch'>
  /** 앞서 저장한 결과를 모른다. */
  lost: boolean
  /** 칸을 그대로 두고 현재값만 다시 읽는다. */
  onReread: () => void
}

/** 확인창에 보인 것. 창을 연 뒤 현재값이 바뀌어도 보인 그대로 보낸다. */
type Asked = { form: BasicForm; now: PlatformCenter }

function BasicEditor({ center, query, lost: unsure, onReread }: EditorProps) {
  const { centerId } = center
  const navigate = useNavigate()
  const { control, clearErrors, getValues, handleSubmit, reset, setFocus, setValue } = useForm<BasicForm>({
    resolver: zodResolver(basicSchema),
    defaultValues: basicsOf(center),
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as BasicForm
  const changed = changedBasics(form, center).length > 0

  /** 칸을 채운 현재값. 새로 읽은 값이 다르면 고치지 않은 칸만 따라간다. */
  const filledFrom = useRef(center)
  useLayoutEffect(() => {
    if (filledFrom.current === center) return
    const next = followBasics(getValues(), filledFrom.current, center)
    filledFrom.current = center
    for (const { name } of BASICS) setValue(name, next[name])
    clearErrors()
  }, [center, getValues, setValue, clearErrors])

  /** 확인창을 열기 전의 다시 읽기: 읽는 중, 읽지 못함, 처음 읽은 값과 다른 칸의 이름 */
  const [step, setStep] = useState<'reading' | 'failed' | { drift: string[] } | null>(null)
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState<Asked | null>(null)

  const command = useCommand<CenterRef>(() => {
    showToast(SAVED)
    // 뒤로 가기로 이미 저장한 입력에 돌아오지 않는다.
    leaveNow(() => void navigate(`${CENTERS}/${centerId}`, { replace: true }))
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  useLeaveGuard(changed, running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const onRefused = useEffectEvent(() => {
    if (handling === 'recheck-access') restartFromList(DENIED)
    else if (handling !== null) rereadQueries(centerId, CENTER_REREADS)
  })
  useLayoutEffect(() => onRefused(), [handling])

  async function ask(values: BasicForm) {
    setStep('reading')
    const openedAnother = watchOpened()
    const { data, isError } = await query.refetch()
    if (isError || !data) return setStep('failed')
    const drift = changedBasics(data, center).map(({ label }) => label)
    if (drift.length > 0) return setStep({ drift })
    setStep(null)
    if (openedAnother()) return
    setAsked({ form: values, now: data })
    setAsking(true)
  }
  function revert() {
    setStep(null)
    // 누른 버튼이 막히므로 첫 칸으로 간다. 칸을 잊지 않아야 바로 초점을 줄 수 있다.
    reset(basicsOf(center), { keepFieldsRef: true })
    setFocus('name')
  }

  // 창이 열려 있으면 결과는 창 안에 있다.
  const lost = unsure && !asking
  const reading = step === 'reading'
  const notice =
    asking || lost
      ? undefined
      : step === 'failed'
        ? TRY_LATER
        : step !== null && step !== 'reading'
          ? drifted(step.drift, changed)
          : undefined
  const stale = query.isError && !query.isFetching && step !== 'failed'
  const [noticeId, lostId, whyId] = [useId(), useId(), useId()]

  /** 실행 줄에 보일 까닭. 위쪽 안내는 버튼까지 내려오면 보이지 않는다. */
  function whyNot(): { text: string; reading?: boolean } | undefined {
    if (asking || reading) return undefined
    if (lost) return { text: LOST }
    if (!changed) return { text: UNCHANGED }
    // 막지 않으므로 줄을 붙이지 않는다(reading).
    return notice && { text: noticeLine(notice)!, reading: true }
  }
  const why = whyNot()

  return (
    <>
      <Notice
        tone="surface"
        title={
          center.headIssued
            ? '저장하면 회원 앱에 바로 보여요'
            : '최고 관리자 계정을 만들기 전이라 회원 앱에 보이지 않아요'
        }
      />
      {notice && (
        <CommandNotice
          id={noticeId}
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={SAVE}
          rejected={notice}
          howToCheck=""
        />
      )}
      {lost && (
        <Notice id={lostId} tone="warn" title={LOST} action={<ActionButton onClick={onReread}>다시 읽기</ActionButton>}>
          <p>다시 읽어서 값이 바뀌었는지 비교해 주세요. 확인한 뒤 더 바꾸려면 브라우저를 새로고침해 주세요.</p>
        </Notice>
      )}
      {stale && <StateBlock kind="stale" onRetry={onReread} />}
      <FormBody
        aria-label="센터 기본 정보"
        busy={running || reading}
        // 틀린 칸이 있으면 앞의 안내를 거두고 고칠 곳만 보인다.
        onSubmit={(event) => void handleSubmit(ask, () => setStep(null))(event)}
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <BasicFields control={control} edited={{ centerId, now: center }} />
        <FormBar note={why && { id: whyId, ...why }}>
          <ActionButton
            tone="neutral"
            blocked={!changed || reading}
            aria-describedby={!changed && why ? whyId : undefined}
            onClick={revert}
          >
            되돌리기
          </ActionButton>
          <ActionButton
            type="submit"
            tone="primary"
            busy={reading}
            blocked={lost || !changed}
            aria-describedby={lost ? lostId : why && whyId}
          >
            {reading ? '확인하는 중' : SAVE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="센터 기본 정보를 저장할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => asked && command.run(editBasics(centerId, asked.form, asked.now))}
        words={SAVE}
        facts={asked ? editFacts(asked.form, asked.now) : []}
        effects={{
          title: '저장하면',
          lines: [
            asked?.now.headIssued === false
              ? '최고 관리자 계정을 만든 뒤부터 회원 앱에 보여요.'
              : '회원 앱의 센터 검색과 안내에 바로 보여요.',
            LAST_WINS,
          ],
        }}
        rejected={handling === 'fix-input' ? REFUSED : undefined}
        howToCheck="센터 상세에서 값이 바뀌었는지 확인해 주세요."
        lastResort={CHECK_RECORDS}
      />
    </>
  )
}
