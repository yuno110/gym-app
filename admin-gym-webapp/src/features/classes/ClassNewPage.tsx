import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useSearchParams, type To } from 'react-router'
import type { ClassResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { useClassTypes, useTemplates } from '@/api/shared-queries'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { dropClassDraft, keepClassInput, readClassDraft } from '@/forms/class-draft'
import { DateField, TimeField } from '@/forms/DateTimeField'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { Fields, FormBody, FormColumns, FormPane } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dateOf, dayLabel, lengthLabel } from '@/lib/datetime'
import { trimEnds } from '@/lib/text'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Bullet, BulletList } from '@/ui/BulletList'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { Plate } from '@/ui/Plate'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useClosedPress } from '@/ui/use-closed-press'
import { useScreenTitle } from '@/ui/use-screen-title'
import { CapacityFields, NOT_LISTED, TextFields, TypeField, VisibilityField } from './ClassFields'
import {
  classSchema,
  classStart,
  differs,
  hasInput,
  instantOf,
  loadTemplate,
  openClass,
  OPENED,
  typeChoice,
  type ClassForm,
  type ClassStart,
  type KnownType,
  type LoadedTemplate,
  type Template,
} from './class-form'
import { classNewSearch, readClassNewAddress, type ClassNewAddress } from './class-new-address'
import { useCopiedClass } from './classes-queries'
import { followStart, isTooLong, settleStart, TOO_LONG, type EndFill, type Times } from './end-time'
import { scheduleSearch } from './schedule-address'
import { TemplatePicker } from './TemplatePicker'

const OPEN = commandWords('개설')
const HOW_TO_CHECK = '수업 일정에서 같은 시각과 제목의 수업이 생겼는지 확인해 주세요.'
const PAST = '이미 지난 시각이에요. 날짜와 시각을 확인해 주세요.'
const REFUSED = {
  title: '개설하지 못했어요',
  text: '시각, 정원, 글자 수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
/** 정지 때문이 아닌 409. 이 화면에는 그사이 바뀔 대상이 없다. */
const CHANGED = { title: '잠시 문제가 생겼어요', text: `${OPEN.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 권한은 그대로인데 거절됐다. 고른 종류를 이 센터에서 쓸 수 없는 때다. */
const DENIED = '수업을 개설하지 않았어요. 수업 종류를 확인해 주세요.'
const TIPS = [
  '예약 오픈, 예약 마감, 취소 마감, 시작 전 알림 시각은 개설할 때의 센터 설정으로 정해져요. 개설한 뒤 수업 상세에서 볼 수 있어요.',
  '노출로 개설하면 회원 앱에 바로 보여요. 예약 오픈 시각이 이미 지났으면 바로 예약을 받아요.',
  '값을 확인한 뒤에 열고 싶으면 미노출로 개설하고, 예약이 생기기 전에 수정에서 노출로 바꿔 주세요.',
]

/** 종류를 만들러 가거나 권한을 다시 확인하는 동안 맡겨 두는 것 */
type Kept = { start: ClassStart; form: ClassForm; fill: EndFill; known: KnownType[]; template: LoadedTemplate | null }

const typeOf = ({ classTypeId, classTypeName }: Template): KnownType => ({ id: classTypeId, name: classTypeName })
const loadedFrom = ({ name, classTypeId }: Template): LoadedTemplate => ({ name, typeId: classTypeId })

/** AW-21 수업 개설. 직접 적거나, 템플릿을 불러오거나, 다른 수업의 값을 복사해 한 회차를 만든다. */
export function ClassNewPage() {
  const { centerId } = useCenterScope()!
  const [searchParams] = useSearchParams()
  const address = readClassNewAddress(searchParams)
  // 메뉴로 다른 개설 주소를 열면 앞의 입력을 이어 쓰지 않고 처음부터 연다.
  return <Opening key={`${centerId}?${searchParams}`} centerId={centerId} address={address} />
}

function Opening({ centerId, address }: { centerId: string; address: ClassNewAddress }) {
  const center = useCenterScope()!
  const titleRef = useScreenTitle()
  const [draft] = useState(() => readClassDraft(address))
  // 한 번 채우면 비운다. 뒤로 가서 같은 주소를 다시 열면 빈 입력이다.
  useEffect(dropClassDraft, [])
  const kept = draft?.input as Kept | undefined

  // 맡긴 값이 있으면 복사한 값도 그 안에 있다.
  const copying = address.copy !== null && !kept
  const copied = useCopiedClass(copying ? address.copy : null)
  const [opened, setOpened] = useState<(Kept & { /** 주소로 받은 템플릿이 없다. */ gone?: boolean }) | null>(null)
  const templateId = address.copy === null ? address.template : null
  const loading = templateId !== null && !kept
  // 목록에서 읽어 둔 값을 쓰지 않고 새로 읽은 것에서 찾는다.
  const read = useTemplates(loading && !opened)
  const isRead = read.isFetchedAfterMount && !read.isFetching
  if (!opened && (!copying || copied.cls) && (!loading || (isRead && read.isSuccess))) {
    const template = loading ? read.data?.find(({ classTemplateId }) => classTemplateId === templateId) : undefined
    const start = kept?.start ?? classStart(address, copied.cls, template)
    const made = draft?.madeType
    const known = [
      ...(kept?.known ?? []),
      ...(made ? [made] : []),
      ...(start.source ? [start.source.type] : []),
      ...(template ? [typeOf(template)] : []),
    ]
    // 방금 만든 종류는 사용자가 적은 것이 아니므로 처음 값에도 넣는다.
    const chosen = kept && made ? { classTypeId: made.id } : {}
    setOpened({
      start: { ...start, form: { ...start.form, ...chosen } },
      form: { ...(kept?.form ?? start.form), ...chosen },
      fill: kept?.fill ?? start.fill,
      known,
      template: template ? loadedFrom(template) : (kept?.template ?? null),
      gone: loading && !template,
    })
  }

  const opener = useRef<HTMLButtonElement>(null)
  const [picking, setPicking] = useState(false)
  /** 고르기 창을 닫은 횟수. 줄을 이어 누른 것이 창 밑의 칸이나 버튼을 누르지 않게 한다. */
  const [closings, setClosings] = useState(0)
  useClosedPress(closings)
  function closePicker() {
    setPicking(false)
    setClosings(closings + 1)
  }
  /** 고른 템플릿으로 채웠다. */
  function onLoaded(template: Template) {
    const type = typeOf(template)
    setOpened((now) => now && { ...now, template: loadedFrom(template), known: [type, ...now.known.filter(({ id }) => id !== type.id)], gone: false })
    closePicker()
  }

  const source = opened?.start.source
  const from = opened?.template ? `템플릿 “${opened.template.name}”에서 불러왔어요` : source && `수업 “${source.title}”의 내용으로 채웠어요`
  const classes = `/centers/${centerId}/classes`
  const back: To = address.copy
    ? { pathname: `${classes}/${address.copy}`, search: source && scheduleSearch({ date: dateOf(source.startsAt), view: 'day' }) }
    : templateId
      ? `/centers/${centerId}/class-templates`
      : { pathname: classes, search: address.date ? scheduleSearch({ date: address.date, view: 'day' }) : '' }

  function toTitle() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
  }

  return (
    <FormPane>
      <DetailBack to={back} label={address.copy ? '수업 상세로' : templateId ? '템플릿 목록으로' : '수업 일정으로'} />
      <header className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <div className="min-w-0">
          <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
            수업 개설
          </h1>
          {from && <p className="text-gym-small-13 wrap-anywhere text-gym-muted">{from}</p>}
        </div>
        {opened && (
          <ActionButton
            ref={opener}
            blocked={!canWrite(center)}
            aria-describedby={canWrite(center) ? undefined : SUSPENDED_NOTE_ID}
            onClick={() => setPicking(true)}
          >
            템플릿 불러오기
          </ActionButton>
        )}
      </header>
      {opened?.gone && (
        <Notice tone="warn" title="고른 템플릿이 이미 지워졌어요">
          <p>직접 입력하거나 다른 템플릿을 불러와 주세요.</p>
        </Notice>
      )}
      {opened ? (
        <OpenForm centerId={centerId} address={address} back={back} opened={opened} onRetry={toTitle} picker={{ open: picking, onClose: closePicker, onLoaded, opener }} />
      ) : (
        <Plate>
          {loading ? (
            isRead ? (
              <StateBlock
                kind="error"
                title="템플릿을 불러오지 못했어요"
                onRetry={() => {
                  toTitle()
                  void read.refetch({ cancelRefetch: false })
                }}
              />
            ) : (
              <StateBlock kind="loading" title="템플릿을 불러오고 있어요" />
            )
          ) : copied.failed ? (
            <StateBlock
              kind="error"
              title="수업 정보를 불러오지 못했어요"
              onRetry={() => {
                toTitle()
                copied.reload()
              }}
            />
          ) : (
            <StateBlock kind="loading" title="수업 정보를 불러오고 있어요" />
          )}
        </Plate>
      )}
    </FormPane>
  )
}

type FormProps = {
  centerId: string
  address: ClassNewAddress
  /** 들어온 화면 */
  back: To
  opened: Kept
  /** 종류를 다시 읽기 전에 초점을 옮긴다. */
  onRetry: () => void
  /** 템플릿 고르기 창 */
  picker: {
    open: boolean
    onClose: () => void
    /** 칸을 채운 뒤에 부른다. */
    onLoaded: (template: Template) => void
    opener: RefObject<HTMLButtonElement | null>
  }
}

function OpenForm({ centerId, address, back, opened, onRetry, picker }: FormProps) {
  const center = useCenterScope()!
  const navigate = useNavigate()
  const { known, template } = opened
  const [start, setStart] = useState(opened.start)
  const { control, formState, getValues, handleSubmit, setFocus, setValue, subscribe, trigger } = useForm<ClassForm>({
    resolver: zodResolver(classSchema),
    defaultValues: opened.form,
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as ClassForm
  const startsAt = instantOf(form.startDate, form.startTime)

  const [fill, setFill] = useState(opened.fill)
  const latestFill = useRef(opened.fill)
  const refill = useCallback((next: EndFill) => {
    latestFill.current = next
    setFill(next)
  }, [])
  useEffect(
    () =>
      subscribe({
        formState: { values: true },
        // 사용자가 고친 것만 따라간다. 여기서 채운 값은 type이 없다.
        callback: ({ name, type, values }) => {
          if (type !== 'change' || !isTime(name)) return
          const next = followStart(values, name, latestFill.current)
          refill(next.fill)
          for (const [field, value] of Object.entries(next.end ?? {})) setValue(field as keyof Times, value)
        },
      }),
    [subscribe, setValue, refill],
  )

  const { isSubmitted } = formState
  function load(chosen: Template) {
    const next = loadTemplate(getValues(), chosen)
    for (const [name, value] of Object.entries(next.form)) setValue(name as keyof ClassForm, value)
    refill(next.fill)
    // 고칠 곳을 이미 보이고 있으면 새 값으로 다시 본다.
    if (isSubmitted) void trigger()
    picker.onLoaded(chosen)
  }

  const types = useClassTypes()
  const picked = form.classTypeId
  const keptId = template?.typeId ?? null
  const choice = typeChoice(types, picked, known, keptId)
  // 이 센터의 목록에 없는 종류는 고르지 않은 것으로 되돌린다. 주소가 틀렸거나 서버가 거절한 종류다. 템플릿의 종류는 둔다.
  const isGone = types.isSuccess && !types.isFetching && picked !== '' && picked !== keptId && !types.data.some((it) => it.classTypeId === picked)
  if (isGone && start.form.classTypeId === picked) setStart({ ...start, form: { ...start.form, classTypeId: '' } })
  useEffect(() => {
    if (isGone) setValue('classTypeId', '')
  }, [isGone, setValue])

  /** 확인창을 열었는지. past는 여는 때 이미 지난 시작인지다. */
  const [asking, setAsking] = useState(false)
  const [past, setPast] = useState(false)
  const classes = `/centers/${centerId}/classes`
  const thatDay = scheduleSearch({ date: form.startDate, view: 'day' })
  const command = useCommand<ClassResult>(({ classId }) => {
    showToast(OPENED)
    // 뒤로 가기로 이미 개설한 입력에 돌아오지 않는다.
    leaveNow(() => void navigate(`${classes}/${classId}${thatDay}`, { replace: true }))
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  const check = useSuspendedCheck(state)
  const block = useCommandBlock({ operation: 'create_class', centerId, input: { startsAt, title: form.title } })
  const dirty = differs(form, start.form)
  useLeaveGuard(dirty, running)

  const keep = (template: LoadedTemplate | null) =>
    keepClassInput(address, { start, form, fill, known, template } satisfies Kept, dirty)
  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const recheck = useEffectEvent(() => {
    // 다른 센터의 종류도 같은 코드다. 권한이 그대로면 적던 값으로 돌아와 종류를 다시 읽는다.
    // 템플릿의 종류도 이제 목록에 있을 때만 쓴다.
    keep(template && { ...template, typeId: null })
    const search = classNewSearch({ ...address, type: null })
    restartEntry({ path: `classes/new${search && `?${search}`}`, need: 'class_manage', notice: DENIED })
  })
  useLayoutEffect(() => {
    if (handling === 'recheck-access') recheck()
  }, [handling])

  function goMakeType(event: MouseEvent) {
    // 새 탭으로 여는 것은 브라우저에 맡긴다.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    keep(template)
    leaveNow(() => void navigate(makeTypeTo))
  }
  const makeTypeTo = {
    pathname: `/centers/${centerId}/class-types`,
    search: `from=class-new&${classNewSearch({ ...address, type: null })}`.replace(/&$/, ''),
  }

  const writable = canWrite(center)
  const lost = block === 'unknown' && !asking
  const changed = suspendedNotice(check, OPEN, CHANGED)
  const lostTitle = `${OPEN.unknown}. ${OPEN.doNotRepeat}`
  const reading = !lost && !check.blocks && choice.kind === 'loading'
  /** 실행 줄에 보일 막힌 이유. 개설 버튼은 맨 아래라 위쪽 안내가 화면 밖이다. 정지 센터의 안내는 늘 보인다. */
  function whyBlocked() {
    if (!writable || asking) return undefined
    if (lost) return lostTitle
    if (check.blocks) return noticeLine(changed)
    if (choice.kind === 'pick') return undefined
    return reading ? '수업 종류를 읽고 있어요.' : '수업 종류를 골라야 개설할 수 있어요.'
  }
  const why = whyBlocked()
  const noteId = useId()
  const tipsId = useId()
  const long = isTooLong(startsAt, instantOf(form.endDate, form.endTime))
  const heads = [...(past ? [PAST] : []), ...(long ? [TOO_LONG] : [])]
  const typeName = choice.kind === 'pick' ? choice.options.find(({ id }) => id === picked)?.name : undefined

  return (
    <>
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {changed && !asking && (
        <CommandNotice
          id="open-changed"
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={OPEN}
          rejected={changed}
          howToCheck=""
        />
      )}
      {lost && (
        <Notice
          id="open-lost"
          tone="warn"
          title={lostTitle}
          action={<ActionLink to={`${classes}${thatDay}`}>일정에서 확인</ActionLink>}
        >
          <p>{HOW_TO_CHECK}</p>
        </Notice>
      )}
      <FormBody
        aria-label="수업 개설"
        busy={running}
        onBlur={() => refill(settleStart(getValues(), latestFill.current))}
        onSubmit={handleSubmit(() => {
          setPast(isPast(startsAt))
          setAsking(true)
        })}
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <FormColumns>
          <Panel title="기본 정보">
            <Fields>
              <TypeField
                control={control}
                choice={choice}
                offHelp={types.data && NOT_LISTED}
                makeType={
                  <ActionLink to={makeTypeTo} onClick={goMakeType}>
                    수업 종류 만들기
                  </ActionLink>
                }
                onRetry={() => {
                  onRetry()
                  void types.refetch({ cancelRefetch: false })
                }}
              />
              <TextFields control={control} />
            </Fields>
          </Panel>
          <div className="grid min-w-0 gap-gym-20">
            <Panel title="일시">
              <Fields>
                <Fields pair>
                  <DateField control={control} name="startDate" label="시작 날짜" required deps={['endDate', 'endTime']} />
                  <TimeField control={control} name="startTime" label="시작 시각" required deps={['endDate', 'endTime']} />
                </Fields>
                <Fields pair>
                  <DateField control={control} name="endDate" label="종료 날짜" required deps={['endTime']} />
                  <TimeField control={control} name="endTime" label="종료 시각" required />
                </Fields>
                <p aria-live="polite" className="text-gym-label-14 text-gym-muted">
                  {endNote(fill, form)}
                </p>
              </Fields>
            </Panel>
            <Panel title="인원과 노출">
              <Fields>
                <CapacityFields control={control} />
                <VisibilityField control={control} />
              </Fields>
            </Panel>
          </div>
        </FormColumns>
        <section aria-labelledby={tipsId} className="flex flex-col gap-gym-8">
          <h2 id={tipsId} className="text-gym-label-14 font-bold">
            개설하기 전에
          </h2>
          <div className="text-gym-label-14 text-gym-muted">
            <BulletList>
              {TIPS.map((tip) => (
                <Bullet key={tip}>{tip}</Bullet>
              ))}
            </BulletList>
          </div>
        </section>
        <FormBar note={why ? { id: noteId, text: why, reading } : undefined}>
          <ActionLink to={back} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={!writable || block === 'unknown' || check.blocks || choice.kind !== 'pick'}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : lost ? 'open-lost' : changed ? 'open-changed' : why && noteId}
          >
            {block === 'running' ? OPEN.running : OPEN.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="수업을 개설할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => command.run(openClass(centerId, form))}
        words={OPEN}
        heads={heads.length > 0 ? heads : undefined}
        facts={[
          { name: '수업', lines: [form.title, typeName ?? ''] },
          { name: '강사', lines: [trimEnds(form.instructorName) ? form.instructorName : '미입력'] },
          { name: '일시', lines: [whenLabel(form)] },
          { name: '정원', lines: [people(form.capacity)] },
          { name: '대기 정원', lines: [trimEnds(form.waitCapacity) ? people(form.waitCapacity) : '센터 설정'] },
          { name: '노출', lines: [form.visibility === 'shown' ? '노출' : '미노출'] },
        ]}
        effects={{
          title: '개설하면',
          lines: [
            '예약과 알림 시각은 지금 센터 설정으로 정해져요.',
            form.visibility === 'shown'
              ? '회원 앱에 바로 보여요. 예약 오픈 시각이 지났으면 바로 예약을 받아요.'
              : '회원 앱에는 보이지 않아요. 예약이 생기기 전에 수정에서 노출로 바꿀 수 있어요.',
          ],
        }}
        rejected={handling === 'fix-input' ? REFUSED : changed}
        howToCheck={HOW_TO_CHECK}
      />
      <TemplatePicker
        open={picker.open}
        onClose={picker.onClose}
        hasInput={() => hasInput(getValues())}
        onPick={load}
        opener={picker.opener}
      />
    </>
  )
}

const TIMES: readonly string[] = ['startDate', 'startTime', 'endDate', 'endTime'] satisfies (keyof Times)[]
const isTime = (name: string | undefined): name is keyof Times => name !== undefined && TIMES.includes(name)

/** 화면 시계로 본다. 알리기만 하고 허용할지는 서버가 정한다. */
const isPast = (instant: string) => Date.parse(instant) < Date.now()

/** 종료를 어떻게 채우는지 */
function endNote({ minutes, fixed }: EndFill, { endDate, endTime }: Times): string {
  if (minutes === null) return '종료 날짜는 시작 날짜와 같게 채워요. 자정을 넘기면 바꿔 주세요.'
  if (fixed) return '종료를 직접 고쳐서 시작을 바꿔도 따라 바뀌지 않아요.'
  const length = lengthLabel(minutes)
  // 시작을 잘못 쳤으면 시작이 있어도 종료를 채우지 않는다.
  return endDate && endTime ? `시작에서 ${length} 뒤로 채웠어요.` : `시작을 고르면 종료를 ${length} 뒤로 채워요.`
}

/** 2027-01-19(화) 19:00 ~ 20:00. 날이 다르면 종료에도 날짜를 적는다. */
function whenLabel({ startDate, startTime, endDate, endTime }: ClassForm): string {
  if (!instantOf(startDate, startTime) || !instantOf(endDate, endTime)) return ''
  return `${dayLabel(startDate)} ${startTime} ~ ${endDate === startDate ? '' : `${dayLabel(endDate)} `}${endTime}`
}

const people = (count: string) => `${Number(count).toLocaleString('ko-KR')}명`
