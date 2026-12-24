import { zodResolver } from '@hookform/resolvers/zod'
import { Calendar, RotateCw } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useSearchParams } from 'react-router'
import type { ClassTypeResult, ClassTypes } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { classNewOpened, keepMadeType, useClassDraftGuard } from '@/forms/class-draft'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormPane } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { TextField } from '@/forms/TextField'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dateOf, timeOf } from '@/lib/datetime'
import { trimEnds } from '@/lib/text'
import { cn } from '@/lib/utils'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { IconButton } from '@/ui/IconButton'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { backToClassNew, createType, hasSameName, MADE, NAME, typeSchema, type TypeForm } from './class-type-form'
import { useClassTypes } from './class-types-queries'

const CREATE = commandWords('만들기', {
  running: '만드는 중',
  notDone: '만들지 않았어요.',
  // 이 화면은 두 문장을 모두 제목에 둔다.
  unknown: '만들어졌는지 확인하지 못했어요. 같은 이름으로 다시 만들지 마세요.',
  doNotRepeat: '',
  doAgain: '다시 만들어 주세요.',
})
const HOW_TO_CHECK = '목록을 다시 읽어 같은 이름의 종류가 늘었는지 확인해 주세요.'
const ONCE = '만든 뒤에는 이름을 바꾸거나 지울 수 없어요.'
/** 정지 때문이 아닌 409. 이 화면에는 그사이 바뀔 대상이 없다. */
const CHANGED = { title: '잠시 문제가 생겼어요', text: `${CREATE.notDone} 잠시 뒤 다시 시도해 주세요.` }
/** 화면의 검사는 지났지만 서버가 이름을 받지 않았다. */
const REFUSED = '만들 수 없는 이름이에요. 다른 이름을 입력해 주세요.'

/** AW-24 수업 종류. 위에서 만들고 아래에서 본다. 수업 개설에서 왔으면 만든 뒤 그 종류를 가지고 돌아간다. */
export function ClassTypesPage() {
  const [searchParams] = useSearchParams()
  // 개설에서 온 화면에서 메뉴의 수업 종류를 누르면 pathname이 같다. 나가기를 골랐으므로 앞의 입력을 두지 않고 처음부터 연다.
  return <Types key={searchParams.toString()} searchParams={searchParams} />
}

function Types({ searchParams }: { searchParams: URLSearchParams }) {
  const center = useCenterScope()!
  const { centerId } = center
  const navigate = useNavigate()
  const classNew = backToClassNew(centerId, searchParams)
  const opened = classNewOpened(searchParams)
  useClassDraftGuard(classNew && opened, `/centers/${centerId}/classes/new`)
  const titleRef = useScreenTitle()
  const { data: types, isError, isFetching, refetch } = useClassTypes()

  const { control, handleSubmit, reset, setError, setFocus } = useForm<TypeForm>({
    resolver: zodResolver(typeSchema),
    defaultValues: { name: '' },
    shouldFocusError: false,
  })
  const name = trimEnds(useWatch({ control, name: 'name' }))
  const [asking, setAsking] = useState(false)
  /** 확인창이 닫힌 뒤 연 버튼 대신 이름 칸으로 간다. */
  const toName = useRef(false)

  const command = useCommand<ClassTypeResult>(({ classTypeId }) => {
    showToast(MADE)
    if (classNew) {
      keepMadeType(opened, { id: classTypeId, name })
      leaveNow(() => void navigate(classNew(classTypeId), { replace: true }))
      return
    }
    toName.current = true
    setAsking(false)
    reset()
  }, name)
  const { state } = command
  const running = state.kind === 'running'
  const check = useSuspendedCheck(state)
  const block = useCommandBlock({ operation: 'create_class_type', centerId, input: { name } })
  useLeaveGuard(name !== '', running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  // 틀린 것은 이름뿐이므로 창을 닫고 칸에 알린다.
  if (handling === 'fix-input' && asking) setAsking(false)
  useLayoutEffect(() => {
    if (handling === 'recheck-access') restartEntry()
    if (handling === 'fix-input') {
      toName.current = true
      setError('name', { message: REFUSED })
    }
  }, [handling, setError])

  const reload = () => void refetch({ cancelRefetch: false })
  function retry() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    reload()
  }

  const failed = isError && !isFetching
  const writable = canWrite(center)
  const same = types !== undefined && hasSameName(types, name)
  // 만든 뒤 칸을 비워도 닫히는 확인창에는 보낸 이름과 안내가 남는다.
  const [asked, setAsked] = useState({ name, same })
  if (asking && (asked.name !== name || asked.same !== same)) setAsked({ name, same })
  const lost = block === 'unknown' && !asking
  const changed = suspendedNotice(check, CREATE, CHANGED)
  // 목록을 내려 보다 누르면 위쪽 안내가 화면 밖이다. 버튼 옆에도 이유를 보인다.
  const why = asking ? undefined : lost ? CREATE.unknown : check.blocks ? noticeLine(changed) : undefined
  const whyId = useId()

  return (
    <FormPane narrow>
      {classNew && <DetailBack to={classNew()} label="수업 개설로" />}
      <div className="flex min-h-gym-touch-min items-center justify-between gap-gym-12">
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          수업 종류
        </h1>
        <IconButton tone="surface" icon={RotateCw} label="수업 종류 다시 읽기" onClick={reload} />
      </div>
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {changed && !asking && (
        <CommandNotice
          id="type-changed"
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={CREATE}
          rejected={changed}
          howToCheck=""
        />
      )}
      {lost && (
        <Notice
          id="type-lost"
          tone="warn"
          title={CREATE.unknown}
          action={
            <ActionButton busy={isFetching} onClick={reload}>
              다시 읽기
            </ActionButton>
          }
        >
          <p>{HOW_TO_CHECK} 계속 확인되지 않으면 운영자에게 문의해 주세요.</p>
        </Notice>
      )}
      <FormBody aria-label="수업 종류" busy={running} onSubmit={handleSubmit(() => setAsking(true))}>
        <ErrorSummary control={control} setFocus={setFocus} />
        <Panel title="새 종류 만들기">
          <TextField
            control={control}
            name="name"
            required
            {...NAME}
            // 막힌 이름은 방금 보낸 것이 목록에 나타난 것일 수 있다. 그대로 만들 수 있다고 하지 않는다.
            help={same && !block ? '같은 이름의 종류가 있어요. 그대로 만들 수도 있어요.' : undefined}
          />
          <p id="type-once" className="mt-gym-8 text-gym-label-14 text-gym-muted">
            {ONCE}
          </p>
        </Panel>
        {/* 휴대폰은 실행 줄이 맨 아래에 고정되고, 600px부터는 이름 칸의 판 바로 아래에 있다. */}
        <div className="sm:order-1">
          <Panel
            title="만든 종류"
            rows
            aria-label="만든 종류"
            headClassName="max-sm:mb-gym-12 max-sm:min-h-0"
            aside={types && types.length > 0 && <span className="text-gym-muted">{types.length}개</span>}
          >
            {types && failed && (
              <div className="max-sm:mb-gym-8">
                <StateBlock kind="stale" onRetry={retry} />
              </div>
            )}
            {!types && !failed && <StateBlock kind="loading" title="수업 종류를 불러오고 있어요" />}
            {!types && failed && (
              <StateBlock
                kind="error"
                title="수업 종류를 불러오지 못했어요"
                lines={writable ? ['새 종류는 지금도 만들 수 있어요.'] : undefined}
                onRetry={retry}
              />
            )}
            {types && isFetching && (
              <p role="status" className="sr-only">
                수업 종류를 불러오고 있어요
              </p>
            )}
            {types?.length === 0 && (
              <StateBlock
                kind="empty"
                icon={Calendar}
                title="아직 만든 종류가 없어요"
                lines={['수업을 개설하려면 종류가 하나 이상 있어야 해요.']}
              />
            )}
            {types && types.length > 0 && <TypeRows types={types} dim={isFetching} />}
          </Panel>
        </div>
        <FormBar note={why ? { id: whyId, text: why } : undefined}>
          {classNew && (
            <ActionLink to={classNew()} tone="neutral" className="sm:first:ml-auto">
              수업 개설로
            </ActionLink>
          )}
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={block === 'unknown' || check.blocks || !writable}
            aria-describedby={lost ? 'type-lost' : changed ? 'type-changed' : writable ? 'type-once' : SUSPENDED_NOTE_ID}
            className="sm:first:ml-auto"
          >
            {block === 'running' ? CREATE.running : CREATE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        small
        closeLabel="취소"
        title="이 이름으로 수업 종류를 만들까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => command.run(createType(centerId, name))}
        words={CREATE}
        heads={asked.same ? ['같은 이름의 종류가 있어요.'] : undefined}
        headTone="plain"
        facts={[{ name: '종류 이름', lines: [asked.name] }]}
        note={ONCE}
        rejected={changed}
        howToCheck={HOW_TO_CHECK}
        finalFocus={() => {
          if (!toName.current) return true
          toName.current = false
          setFocus('name')
          return false
        }}
      />
    </FormPane>
  )
}

/** 이름이 같은 종류는 만든 때로 구별한다. 휴대폰에서는 종류마다 카드다. */
function TypeRows({ types, dim }: { types: ClassTypes; dim: boolean }) {
  return (
    <ul className={cn('max-sm:grid max-sm:gap-gym-8 sm:pb-gym-16', dim && 'opacity-50')}>
      {types.map(({ classTypeId, name, createdAt }) => (
        <li
          key={classTypeId}
          className="min-h-14 py-gym-10 max-sm:rounded-gym-16 max-sm:bg-gym-surface max-sm:px-gym-16 sm:border-t sm:border-gym-line"
        >
          {/* 가운데 공백이 다른 이름을 구별할 수 있게 그대로 보인다. */}
          <p className="text-gym-body-16 font-bold whitespace-pre-wrap">{name}</p>
          <p className="text-gym-small-13 text-gym-muted">
            {dateOf(createdAt)} {timeOf(createdAt)}에 만들었어요
          </p>
        </li>
      ))}
    </ul>
  )
}
