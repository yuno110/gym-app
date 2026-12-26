import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCw } from 'lucide-react'
import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { CenterRef, CenterSettings } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormPane } from '@/forms/FormLayout'
import { askToLeave } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { dropCenterQueries, rereadQueries } from '@/lib/query'
import { restartEntry } from '@/session/refresh'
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
import {
  changedRules,
  followRules,
  ruleFacts,
  RULES,
  rulesForm,
  rulesSchema,
  SAVED,
  saveSettings,
  settingsOf,
  summaryLine,
  type RulesForm,
} from './rules-form'
import { RuleFields } from './RuleFields'
import { keepSettings, useCenterSettings } from './settings-queries'

const SAVE = commandWords('저장')
const HOW_TO_CHECK = '다시 읽어서 현재값이 바뀌었는지 비교해 주세요.'
/** 확정된 두 문장을 이은 것. 위쪽 안내와 실행 줄이 같은 말을 한다. */
const LOST = `${SAVE.unknown}. ${SAVE.doNotRepeat}`
const UNCHANGED = '바꾼 값이 없어요.'
const DRIFT = {
  title: '그사이 예약 규칙이 바뀌었어요',
  text: '저장하지 않았어요. 새 현재값을 확인하고 다시 저장해 주세요. 입력한 값은 그대로 있어요.',
}
/** 적은 값이 새 현재값과 같아져 저장할 것이 없다. 확정된 문장을 이은 것이다. */
const DRIFT_SAME = { title: DRIFT.title, text: `${SAVE.notDone} ${UNCHANGED}` }
const TRY_LATER = { title: '잠시 문제가 생겼어요', text: `${SAVE.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. 다섯 값이 모두 지금과 같아진 때도 같은 코드다. */
const REFUSED = {
  title: '저장하지 못했어요',
  text: '다른 관리자가 먼저 같은 값으로 바꿨을 수 있어요. 현재값을 확인해 주세요. 입력한 값은 그대로 있어요.',
}
/** 권한은 그대로인데 거절됐다. */
const DENIED = '예약 규칙을 저장하지 않았어요. 현재값을 확인해 주세요.'
const EFFECTS = [
  '앞으로 개설하는 수업부터 적용돼요.',
  '이미 개설한 수업은 바뀌지 않아요. 예약과 대기가 없는 수업의 예약 시각만 수업마다 고칠 수 있어요.',
  '회원에게는 알림이 가지 않아요.',
  // 서버는 그사이 바뀌었는지 견주지 않고 나중에 저장한 것을 남긴다(D-10).
  '이 창을 연 뒤에 다른 관리자가 바꾼 값이 있어도, 지금 저장하는 다섯 값이 남아요.',
]

/** AW-50 예약 규칙 설정 */
export function BookingRulesPage() {
  const { centerId } = useCenterScope()!
  // 다른 센터로 바로 옮기면 처음부터 시작한다.
  return <Rules key={centerId} centerId={centerId} />
}

/**
 * 화면을 열고 새로 읽은 값으로만 칸을 연다. 앞서 읽어 둔 값을 고치지 않은 칸에 담아 보내면 그사이 바뀐 것을 되돌린다.
 * 저장 중에 나갔다가 다시 열었으면 앞의 저장이 끝난 뒤에 읽은 값이다. 직접 다시 읽으면 칸을 닫고 처음부터 연다.
 */
function Rules({ centerId }: { centerId: string }) {
  const titleRef = useScreenTitle()
  const query = useCenterSettings()
  const { data, isSuccess, isError, isFetchedAfterMount, isFetching, refetch } = query
  const block = useCommandBlock({ operation: 'update_center_settings', centerId, input: {} })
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
    <FormPane>
      <div className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          예약 규칙 설정
        </h1>
        <IconButton tone="surface" icon={RotateCw} label="예약 규칙 다시 읽기" onClick={reopen} />
      </div>
      <Notice tone="surface" title="바꾼 규칙은 앞으로 개설하는 수업부터 적용돼요">
        <p>이미 개설한 수업의 예약 시각과 대기 정원은 바뀌지 않아요.</p>
      </Notice>
      {opened && data ? (
        <RulesEditor centerId={centerId} settings={data} query={query} lost={block === 'unknown'} onReread={reload} />
      ) : (
        <Plate>
          {isSaving ? (
            <StateBlock kind="loading" title="앞서 누른 저장을 처리하고 있어요" />
          ) : isError && !isFetching ? (
            <StateBlock kind="error" title="예약 규칙을 불러오지 못했어요" onRetry={reload} />
          ) : (
            <StateBlock kind="loading" title="예약 규칙을 불러오고 있어요" />
          )}
        </Plate>
      )}
    </FormPane>
  )
}

type EditorProps = {
  centerId: string
  /** 현재값. 다시 읽을 때마다 새 값이 된다. */
  settings: CenterSettings
  query: Pick<ReturnType<typeof useCenterSettings>, 'isError' | 'isFetching' | 'refetch'>
  /** 앞서 저장한 결과를 모른다. */
  lost: boolean
  /** 칸을 그대로 두고 현재값만 다시 읽는다. */
  onReread: () => void
}

/** 확인창에 보인 것. 창을 연 뒤 현재값이 바뀌어도 보인 그대로 보낸다. */
type Asked = { form: RulesForm; now: CenterSettings }

const isSame = (one: CenterSettings, other: CenterSettings) => RULES.every(({ name }) => one[name] === other[name])

function RulesEditor({ centerId, settings, query, lost: unsure, onReread }: EditorProps) {
  const center = useCenterScope()!
  const { control, clearErrors, getValues, handleSubmit, reset, setFocus, setValue } = useForm<RulesForm>({
    resolver: zodResolver(rulesSchema(settings)),
    defaultValues: rulesForm(settings),
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as RulesForm
  const changed = changedRules(form, settings).length > 0

  /** 칸을 채운 현재값. 새로 읽은 값이 다르면 고치지 않은 칸만 따라간다. */
  const filledFrom = useRef(settings)
  useLayoutEffect(() => {
    if (filledFrom.current === settings) return
    const next = followRules(getValues(), filledFrom.current, settings)
    filledFrom.current = settings
    for (const { name } of RULES) setValue(name, next[name])
    clearErrors()
  }, [settings, getValues, setValue, clearErrors])

  /** 확인창을 열기 전의 다시 읽기: 읽는 중, 읽지 못함, 처음 읽은 값과 다름 */
  const [step, setStep] = useState<'reading' | 'failed' | 'drift' | null>(null)
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState<Asked | null>(null)

  const command = useCommand<CenterRef>(() => {
    const saved = asked!.form
    keepSettings(centerId, settingsOf(saved))
    reset(rulesForm(settingsOf(saved)))
    setAsking(false)
    showToast(SAVED)
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  const check = useSuspendedCheck(state)
  useLeaveGuard(changed, running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const onRefused = useEffectEvent(() => {
    if (handling === 'recheck-access') {
      dropCenterQueries()
      restartEntry({ path: 'settings', need: 'head', notice: DENIED })
    } else if (handling !== null) {
      rereadQueries(centerId, ['centerSettings'])
    }
  })
  useLayoutEffect(() => onRefused(), [handling])

  async function ask(values: RulesForm) {
    setStep('reading')
    const openedAnother = watchOpened()
    const { data, isError } = await query.refetch()
    if (isError || !data) return setStep('failed')
    if (!isSame(data, settings)) return setStep('drift')
    setStep(null)
    if (openedAnother()) return
    setAsked({ form: values, now: data })
    setAsking(true)
  }
  function revert() {
    setStep(null)
    reset(rulesForm(settings))
  }

  const writable = canWrite(center)
  // 창이 열려 있으면 결과는 창 안에 있다.
  const lost = unsure && !asking
  const refused = suspendedNotice(check, SAVE, TRY_LATER)
  const drift = changed ? DRIFT : DRIFT_SAME
  const notice = asking || lost ? undefined : (refused ?? (step === 'drift' ? drift : step === 'failed' ? TRY_LATER : undefined))
  const stale = query.isError && !query.isFetching && step !== 'failed'
  const [noticeId, lostId, whyId] = [useId(), useId(), useId()]

  /** 실행 줄에 보일 까닭. 위쪽 안내는 버튼까지 내려오면 보이지 않는다. 정지 센터의 안내는 늘 보인다. */
  function whyNot(): { text: string; reading?: boolean } | undefined {
    if (!writable || asking || step === 'reading') return undefined
    if (lost) return { text: LOST }
    if (check.blocks) return { text: noticeLine(notice)! }
    if (!changed) return { text: UNCHANGED }
    // 막지 않으므로 줄을 붙이지 않는다(reading).
    return notice && { text: noticeLine(notice)!, reading: true }
  }
  const why = whyNot()
  const blocked = !writable || lost || check.blocks || !changed
  const whyBlocked = !writable ? SUSPENDED_NOTE_ID : lost ? lostId : why && whyId

  return (
    <>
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
        <Notice id={lostId} tone="warn" title={LOST}>
          <p>{HOW_TO_CHECK} 확인한 뒤 더 바꾸려면 브라우저를 새로고침해 주세요. 계속 확인되지 않으면 운영자에게 문의해 주세요.</p>
        </Notice>
      )}
      {stale && <StateBlock kind="stale" onRetry={onReread} />}
      <FormBody
        aria-label="예약 규칙"
        busy={!writable || running || step === 'reading'}
        // 틀린 칸이 있으면 앞의 안내를 거두고 고칠 곳만 보인다.
        onSubmit={(event) => void handleSubmit(ask, () => setStep(null))(event)}
      >
        <ErrorSummary control={control} setFocus={setFocus} lineOf={summaryLine} />
        <RuleFields control={control} now={settings} />
        <FormBar note={why && { id: whyId, ...why }}>
          <ActionButton
            tone="neutral"
            blocked={!writable || !changed || step === 'reading'}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : !changed && why ? whyId : undefined}
            onClick={revert}
          >
            되돌리기
          </ActionButton>
          <ActionButton type="submit" tone="primary" busy={step === 'reading'} blocked={blocked} aria-describedby={whyBlocked}>
            {step === 'reading' ? '확인하는 중' : SAVE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="예약 규칙을 저장할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => asked && command.run(saveSettings(centerId, asked.form))}
        words={SAVE}
        facts={asked ? ruleFacts(asked.form, asked.now) : []}
        effects={{ title: '저장하면', lines: EFFECTS }}
        rejected={handling === 'fix-input' ? REFUSED : refused}
        howToCheck={HOW_TO_CHECK}
      />
    </>
  )
}
