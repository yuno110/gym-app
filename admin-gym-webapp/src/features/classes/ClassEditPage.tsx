import { zodResolver } from '@hookform/resolvers/zod'
import { Calendar } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, type Path } from 'react-router'
import type { ClassResult } from '../../../../contracts/generated/admin/types.gen.js'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { useClassTypes } from '@/api/shared-queries'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { DateField, DateTimeField, TimeField } from '@/forms/DateTimeField'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { Fields, FormBody } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dayLabel, dateOf, timeOf } from '@/lib/datetime'
import { dropCenterQueries } from '@/lib/query'
import { cn } from '@/lib/utils'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useOpeningPress } from '@/ui/use-opening-press'
import { useScreenTitle } from '@/ui/use-screen-title'
import { dropClassChanges, keepClassChanges, readClassChanges, type KeptChanges } from './class-edit-draft'
import { typeChoice, type TypeChoice } from './class-form'
import {
  applyChanges,
  changeEffects,
  changeFacts,
  changesOf,
  CLOCKS,
  EDITED,
  editSchema,
  followEdit,
  isLongAfter,
  isReserved,
  isStartMoved,
  needsAsk,
  overOf,
  pastOf,
  patchOf,
  startOf,
  updateClassOf,
  type ClassEditForm,
  type ClassPatch,
  type EditFill,
} from './class-patch'
import { endLabel, type AdminClass } from './class-phase'
import { TextFields, TypeField, VisibilityField } from './ClassFields'
import { useEditedClass } from './classes-queries'
import { TOO_LONG } from './end-time'
import { scheduleSearch, type ScheduleAddress } from './schedule-address'
import { BUSY_WITH, SAVE, TRY_LATER, useChangedCheck, useOtherChange } from './use-class-update'

const HOW_TO_CHECK = '수업 상세를 다시 읽어 바뀌었는지 확인해 주세요.'
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = {
  title: '저장하지 못했어요',
  text: '시각과 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
/** 권한은 그대로인데 거절됐다. 종류를 바꿨으면 그 종류를 이 센터에서 쓸 수 없는 때다. */
const DENIED = {
  type: '수업을 저장하지 않았어요. 수업 종류를 확인해 주세요.',
  other: '수업을 저장하지 않았어요. 내용을 확인하고 다시 저장해 주세요.',
}
const PAST = {
  start: '이미 지난 시각이에요. 날짜와 시각을 확인해 주세요.',
  end: { title: '저장하면 바로 끝난 수업이 돼요', text: '종료가 이미 지난 시각이에요. 저장한 뒤에는 다시 수정할 수 없어요.' },
}
const CLOCK_NOTE = {
  locked: '종류와 시각은 잠겨 있어요.',
  moved:
    '종료를 같은 길이로 다시 채웠어요. 아래 네 시각은 시작과 같은 간격으로 옮겨져요. 따로 고치려면 저장한 뒤 다시 수정해 주세요.',
  still: '시작을 옮기면 종료를 같은 길이로 다시 채우고, 아래 네 시각도 같은 간격으로 옮겨요.',
  // 종료는 직접 고친 값이라 다시 채웠다고 하지 않는다.
  keptMoved: '아래 네 시각은 시작과 같은 간격으로 옮겨져요. 따로 고치려면 저장한 뒤 다시 수정해 주세요.',
  // 시작이 틀린 동안 종료를 직접 고쳐, 시작을 바꿔도 종료를 다시 채우지 않는다.
  keptStill: '시작을 옮기면 아래 네 시각도 같은 간격으로 옮겨요.',
}
const OVER = { closed: '폐강한 수업은 수정할 수 없어요', ended: '끝난 수업은 수정할 수 없어요' }

type Place = Pick<Path, 'pathname' | 'search'>

type Props = {
  classId: string
  /** 일정의 주소. 보던 날짜와 보기가 들어 있다. */
  back: Place
  address: ScheduleAddress
}

/** AW-23 수업 수정. 수업 상세 자리에 열린다. PC에서는 왼쪽에 일정이 그대로 있다. */
export function ClassEditPage({ classId, back, address }: Props) {
  const titleRef = useScreenTitle()
  const { centerId } = useCenterScope()!
  const search = scheduleSearch(address)
  /**
   * 권한을 다시 확인하기 전에 고치던 칸. 화면이 열릴 때 한 번 받고 비운다. 뒤로 가서 다시 열거나, 돌아온 화면이 수업을
   * 읽지 못해 채우지 못하고 떠났으면 다음에 여는 화면은 지금 값이다.
   */
  const [restored] = useState(() => readClassChanges(centerId, classId))
  useEffect(dropClassChanges, [])
  const { read, failed, isFetching, reload, reread } = useEditedClass(classId, search)
  /** 칸과 견줄 지금 값. 이 화면을 열고 새로 읽은 것이고, 다시 읽을 때마다 새 값이 된다. 비어 있으면 폼을 열지 않는다. */
  const [cls, setCls] = useState<AdminClass>()
  const running = useCommandBlock({ operation: 'update_class', centerId, input: { classId } }) === 'running'
  const found = read?.classes[0]
  // 처리 중에는 보낸 입력이 화면에 그대로 있어야 한다. 저장 중에 나갔다 다시 열었으면 앞의 저장이 끝나고 새로 읽은 값으로 채운다.
  if (found && found !== cls && !running && (cls || !isFetching)) setCls(found)
  const over = cls && read && found && !running ? overOf(found, read.asOf) : null
  const missing = read !== undefined && !found
  const detail = { pathname: `${back.pathname}/${classId}`, search }

  return (
    <>
      <DetailBack to={missing ? back : detail} label={missing ? '수업 일정으로' : '수업 상세로'} />
      {/* 읽는 중에서 폼으로 바뀌어도 같은 제목이라 화면을 연 초점이 남는다. */}
      <Title titleRef={titleRef} cls={over ? undefined : cls} />
      {cls ? (
        <EditForm
          cls={cls}
          restored={restored}
          over={over}
          isFetching={isFetching}
          reload={reload}
          reread={reread}
          detail={detail}
          address={address}
          titleRef={titleRef}
        />
      ) : (
        <div className="grid lg:flex-1">
          {running ? (
            <StateBlock kind="loading" title="앞서 누른 저장을 처리하고 있어요" />
          ) : missing ? (
            <StateBlock
              kind="empty"
              icon={Calendar}
              title="이 수업을 찾을 수 없어요"
              action={<ActionLink to={back}>수업 일정으로</ActionLink>}
            />
          ) : failed ? (
            <StateBlock
              kind="error"
              title="수업 정보를 읽을 수 없어 수정할 수 없어요"
              onRetry={() => {
                // 누른 버튼이 사라지므로 초점을 제목에 둔다.
                titleRef.current?.focus()
                void reload()
              }}
            />
          ) : (
            <StateBlock kind="loading" title="수업 정보를 불러오고 있어요" />
          )}
        </div>
      )}
    </>
  )
}

type TitleRef = RefObject<HTMLHeadingElement | null>

/** 고칠 수업이 없으면 제목은 읽어 주기만 한다. 초점은 늘 받는다. */
function Title({ titleRef, cls }: { titleRef: TitleRef; cls?: AdminClass }) {
  return (
    <header className={cn('min-w-0', !cls && 'sr-only')}>
      <h2 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold sm:text-gym-title-26">
        수업 수정
      </h2>
      {cls && (
        <p className="text-gym-muted">
          <strong>{cls.title}</strong> ·{' '}
          <span className="whitespace-nowrap">
            {dayLabel(dateOf(cls.startsAt))} {timeOf(cls.startsAt)}~{endLabel(cls.startsAt, cls.endsAt)}
          </span>
        </p>
      )}
    </header>
  )
}

type FormProps = Pick<ReturnType<typeof useEditedClass>, 'isFetching' | 'reload' | 'reread'> & {
  cls: AdminClass
  /** 권한을 다시 확인하기 전에 고치던 것 */
  restored: KeptChanges | undefined
  /** 폐강했거나 끝나 폼을 거둔다. */
  over: ReturnType<typeof overOf>
  detail: Place
  address: ScheduleAddress
  titleRef: TitleRef
}

/** 확인창에 보인 것. 창을 연 뒤 칸이나 수업이 바뀌어도 보인 그대로 보낸다. */
type Asked = { cls: AdminClass; patch: ClassPatch; past: ReturnType<typeof pastOf>; long: boolean }

function EditForm({ cls, restored, over, isFetching, reload, reread, detail, address, titleRef }: FormProps) {
  const center = useCenterScope()!
  const { centerId } = center
  const { classId } = cls
  const navigate = useNavigate()

  const [start] = useState(() => applyChanges(restored?.changes ?? {}, cls, restored))
  const fill = useRef(start.fill)
  const [{ endKept, endTyped }, setShownFill] = useState(start.fill)
  const refill = useCallback((next: EditFill) => {
    fill.current = next
    setShownFill(next)
  }, [])
  const { clearErrors, control, getValues, handleSubmit, setFocus, setValue, subscribe } = useForm<ClassEditForm>({
    resolver: zodResolver(editSchema(cls)),
    defaultValues: start.form,
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as ClassEditForm
  const put = useCallback(
    (values: Partial<ClassEditForm>) => {
      for (const [name, value] of Object.entries(values)) setValue(name as keyof ClassEditForm, value)
    },
    [setValue],
  )
  useEffect(
    () =>
      subscribe({
        formState: { values: true },
        // 사용자가 고친 것만 따라간다. 여기서 채운 값은 type이 없다.
        callback: ({ name, type, values }) => {
          if (type !== 'change' || !name) return
          const next = followEdit(values, name as keyof ClassEditForm, cls, fill.current)
          refill(next.fill)
          if (next.set) put(next.set)
        },
      }),
    [subscribe, put, refill, cls],
  )

  /** 저장을 누르며 연 확인창 */
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState<Asked | null>(null)
  const startDate = dateOf(cls.startsAt)
  const command = useCommand<ClassResult>(() => {
    showToast(EDITED)
    // 다른 날로 옮겼으면 왼쪽 일정도 그날을 보인다. 뒤로 가기로 이미 저장한 입력에 돌아오지 않는다.
    const search = form.startDate === startDate ? detail.search : scheduleSearch({ ...address, date: form.startDate })
    leaveNow(() => void navigate({ pathname: detail.pathname, search }, { replace: true }))
  }, form)
  /**
   * 저장하지 못한 까닭. 확인창을 열거나 닫으면 command가 처음으로 돌아가므로 다시 보낼 때까지 여기에 둔다.
   * 확인창 없이 저장한 때처럼 위쪽과 저장 버튼 곁에 남는다.
   */
  const [problem, setProblem] = useState<CommandState | null>(null)
  if (problem && command.state.kind === 'running') setProblem(null)
  const state = problem && command.state.kind === 'idle' ? problem : command.state
  function keepProblem() {
    if (state.kind === 'busy' || state.kind === 'rejected') setProblem(state)
  }
  /** 틀린 칸이 있어 보내지 않았다. 앞의 거절 안내를 거두고 고칠 곳만 보인다. */
  function dropProblem() {
    setProblem(null)
    command.reset()
  }
  const running = state.kind === 'running'

  /** 칸을 채운 수업 */
  const filledFrom = useRef(cls)
  // 새로 읽은 수업에 고치던 것을 얹는다.
  useLayoutEffect(() => {
    if (filledFrom.current === cls) return
    const applied = applyChanges(changesOf(getValues(), filledFrom.current), cls, fill.current)
    filledFrom.current = cls
    refill(applied.fill)
    put(applied.form)
    clearErrors()
  }, [cls, getValues, put, refill, clearErrors])

  const locked = isReserved(cls)
  const moved = isStartMoved(form, cls)
  const changes = changesOf(form, cls)
  const changed = Object.keys(changes).length > 0
  const isHere = useCallback(({ pathname }: Path) => pathname === `${detail.pathname}/edit`, [detail.pathname])
  // 날짜를 바꾸거나 주로 보아도 이 화면은 그대로다. 끝났거나 폐강한 수업은 저장할 수 없어 버릴 입력도 없다.
  useLeaveGuard(changed && !over, running, isHere)

  const types = useClassTypes()
  const picked = form.classTypeId
  const known = { id: cls.classTypeId, name: cls.classTypeName }
  const choice = editChoice(typeChoice(types, picked, [known]), known, locked)
  // 서버가 거절한 종류다. 고르지 않은 것으로 되돌려 다시 고르게 한다.
  const isGone =
    types.isSuccess && !types.isFetching && picked !== '' && picked !== known.id && !types.data.some((it) => it.classTypeId === picked)
  useEffect(() => {
    if (isGone) setValue('classTypeId', '')
  }, [isGone, setValue])

  const [wasReserved, setWasReserved] = useState(locked)
  const check = useChangedCheck(state, reread, wasReserved)
  const other = useOtherChange(classId, () => void reload())
  const block = useCommandBlock({ operation: 'update_class', centerId, input: { classId } })
  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const recheck = useEffectEvent(() => {
    keepClassChanges(centerId, classId, { changes, endTyped })
    dropCenterQueries()
    restartEntry({
      path: `classes/${classId}/edit${detail.search}`,
      need: 'class_manage',
      notice: DENIED[changes.classTypeId === undefined ? 'other' : 'type'],
    })
  })
  useLayoutEffect(() => {
    if (handling === 'recheck-access') recheck()
  }, [handling])

  // 그사이 다른 사람이 시각을 바꿔 순서가 어긋났을 수 있다. 지금 값으로 다시 검사하게 새로 읽는다.
  const onRefused = useEffectEvent(() => void reread())
  useEffect(() => {
    if (handling === 'fix-input') onRefused()
  }, [handling])

  function send(cls: AdminClass, patch: ClassPatch) {
    setWasReserved(isReserved(cls))
    command.run(updateClassOf(centerId, cls, patch))
  }
  function save(values: ClassEditForm) {
    const patch = patchOf(values, cls)
    if (!needsAsk(patch)) return send(cls, patch)
    // 앞의 거절이 새로 연 창에 나오지 않게 한다.
    keepProblem()
    command.reset()
    setAsked({ cls, patch, past: pastOf(patch, cls, Date.now()), long: isLongAfter(patch, cls) })
    setAsking(true)
  }

  // 누른 버튼이나 고치던 칸이 폼과 함께 사라지면 제목이 초점을 받는다.
  useLayoutEffect(() => {
    if (over && !asking && document.activeElement === document.body) titleRef.current?.focus()
  }, [over, asking, titleRef])

  const writable = canWrite(center)
  const lost = block === 'unknown' && !asking
  const refused = handling === 'fix-input' ? REFUSED : check.notice
  /** 화면 위쪽에 둘 안내. 확인창이 열려 있으면 창 안에 나온다. */
  const failed = !asking && !lost && (state.kind === 'busy' || state.kind === 'rejected' || check.notice !== undefined)
  // 거절되며 잠긴 칸은 고친 것을 버린다. 안내가 나온 줄 모르고 저장을 이어 누른 것이 남은 것만 저장하지 않게 한다.
  const isOpening = useOpeningPress(failed && !check.blocks && !isFetching ? state : null)
  const [problemId, lostId, lockedId, clockId, whyId] = [useId(), useId(), useId(), useId(), useId()]

  /** 실행 줄에 보일 막힌 이유. 정지 센터의 안내는 늘 보인다. */
  function whyBlocked(): { text: string; reading?: boolean } | undefined {
    if (!writable || asking || running) return undefined
    if (lost) return { text: `${SAVE.unknown}. ${SAVE.doNotRepeat}` }
    if (check.blocks) return { text: noticeLine(check.notice)! }
    if (other) return { text: BUSY_WITH[other], reading: true }
    if (isFetching) return { text: '수업 정보를 불러오고 있어요', reading: true }
    if (!changed) return { text: '바꾼 내용이 없어요.' }
    // 위쪽 안내는 저장 버튼까지 내려오면 보이지 않는다. 다시 누를 수 있으므로 줄을 붙이지 않는다(reading).
    const line = failed && noticeLine(state.kind === 'busy' ? TRY_LATER : refused)
    return line ? { text: line, reading: true } : undefined
  }
  const why = whyBlocked()
  const off = { off: locked, offBy: locked ? lockedId : undefined }
  const clockOff = locked ? off : { off: moved, offBy: moved ? clockId : undefined }
  // 연도를 치는 중간의 0002년 같은 값으로는 종료와 네 시각을 채우지 않는다.
  const hasStart = startOf(form, cls) !== ''
  const heads = [...(asked?.past ? [PAST[asked.past]] : []), ...(asked?.long ? [TOO_LONG] : [])]
  const movedNote = endTyped ? 'keptMoved' : 'moved'
  const note = endKept ? (moved ? 'keptMoved' : 'keptStill') : moved && hasStart ? movedNote : 'still'

  return (
    <>
      {failed && (
        <CommandNotice
          id={problemId}
          state={state.kind === 'busy' || state.kind === 'rejected' ? state : { kind: 'rejected', code: 'STATE_CHANGED' }}
          words={SAVE}
          rejected={refused}
          howToCheck=""
        />
      )}
      {lost && !over && (
        <Notice id={lostId} tone="warn" title={SAVE.unknown} action={<ActionLink to={detail}>수업 상세 보기</ActionLink>}>
          <p>
            {SAVE.doNotRepeat} {HOW_TO_CHECK} 계속 확인되지 않으면 운영자에게 문의해 주세요.
          </p>
        </Notice>
      )}
      {over ? (
        <div className="grid lg:flex-1">
          <StateBlock
            kind="empty"
            icon={Calendar}
            title={OVER[over]}
            action={<ActionLink to={detail}>수업 상세로</ActionLink>}
          />
        </div>
      ) : (
        <>
          {locked && (
            <Notice id={lockedId} tone="surface" title="예약이나 대기가 있어 종류와 시각은 바꿀 수 없어요">
              <p>필요하면 폐강하고 다시 개설해 주세요. 제목, 설명, 강사는 바꿀 수 있어요.</p>
            </Notice>
          )}
          <FormBody
            aria-label="수업 수정"
            busy={running}
            onSubmit={(event) => {
              if (isOpening()) event.preventDefault()
              else void handleSubmit(save, dropProblem)(event)
            }}
          >
            <ErrorSummary control={control} setFocus={setFocus} />
            <Panel title="기본 정보">
              <Fields>
                <TypeField
                  control={control}
                  choice={choice}
                  lockedBy={off.offBy}
                  makeType={null}
                  onRetry={() => void types.refetch({ cancelRefetch: false })}
                />
                <TextFields control={control} />
                <VisibilityField
                  control={control}
                  hiddenOff={locked && cls.isVisible ? '예약이나 대기가 있어 바꿀 수 없어요' : undefined}
                />
              </Fields>
            </Panel>
            <Panel title="시각">
              <Fields>
                <Fields pair>
                  <DateField control={control} name="startDate" label="시작 날짜" required deps={AFTER_START} {...off} />
                  <TimeField control={control} name="startTime" label="시작 시각" required deps={AFTER_START} {...off} />
                </Fields>
                <Fields pair>
                  <DateField control={control} name="endDate" label="종료 날짜" required deps={['endTime']} {...off} />
                  <TimeField control={control} name="endTime" label="종료 시각" required {...off} />
                </Fields>
                <p id={clockId} aria-live="polite" className="text-gym-label-14 text-gym-muted">
                  {CLOCK_NOTE[locked ? 'locked' : note]}
                </p>
                {[CLOCKS.slice(0, 2), CLOCKS.slice(2)].map((pair) => (
                  <Fields key={pair[0]!.key} pair>
                    {pair.map(({ key, name }) => (
                      <DateTimeField
                        key={key}
                        control={control}
                        name={key}
                        label={name}
                        required
                        deps={key === 'bookingClosesAt' ? ['opensAt'] : undefined}
                        {...clockOff}
                      />
                    ))}
                  </Fields>
                ))}
              </Fields>
            </Panel>
            <FormBar note={why && { id: whyId, ...why }}>
              <ActionLink to={detail} tone="neutral">
                취소
              </ActionLink>
              <ActionButton
                type="submit"
                tone="primary"
                busy={running}
                blocked={!writable || block !== null || check.blocks || other !== null || isFetching || !changed}
                aria-describedby={!writable ? SUSPENDED_NOTE_ID : lost ? lostId : check.blocks && failed ? problemId : why && whyId}
              >
                {running ? SAVE.running : SAVE.run}
              </ActionButton>
            </FormBar>
          </FormBody>
        </>
      )}
      <ConfirmDialog
        title="바뀐 내용을 저장할까요?"
        open={asking}
        onClose={() => {
          keepProblem()
          setAsking(false)
        }}
        command={command}
        onRun={() => asked && send(asked.cls, asked.patch)}
        words={SAVE}
        heads={heads.length > 0 ? heads : undefined}
        facts={asked ? changeFacts(asked.patch, asked.cls) : undefined}
        effects={asked ? { title: '저장하면', lines: changeEffects(asked.patch, asked.cls) } : undefined}
        rejected={refused}
        howToCheck={HOW_TO_CHECK}
        finalFocus={() => (over ? titleRef.current : true)}
      />
    </>
  )
}

const AFTER_START: (keyof ClassEditForm)[] = ['endDate', 'endTime', ...CLOCKS.map(({ key }) => key)]

/** 잠긴 종류는 목록을 기다리지 않고 지금 이름을 보인다. 수업에는 늘 종류가 있어 종류를 만들러 갈 일은 없다. */
function editChoice(choice: TypeChoice, known: { id: string; name: string }, locked: boolean): TypeChoice {
  if (locked || choice.kind === 'empty') return { kind: 'pick', options: [known], off: false }
  return choice.kind === 'error' ? { kind: 'pick', options: [known], off: true } : choice
}
