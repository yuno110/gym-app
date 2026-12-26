import { zodResolver } from '@hookform/resolvers/zod'
import { Calendar } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useLayoutEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import type { CenterMember, PassResult } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope } from '@/access/scope'
import { suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { useClassTypes, useMember } from '@/api/shared-queries'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { DateField } from '@/forms/DateTimeField'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { Fields, FormBody, FormColumns, FormPane } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { NumberField } from '@/forms/NumberField'
import { ChecksField, ChoiceField } from '@/forms/PickField'
import { TextField } from '@/forms/TextField'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { dropCenterQueries } from '@/lib/query'
import { phoneLabel } from '@/lib/phone'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { Panel } from '@/ui/Panel'
import { Plate } from '@/ui/Plate'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenTitle } from '@/ui/use-screen-title'
import { dropPassForm, keepPassForm, readPassForm } from './pass-draft'
import { EMPTY, issue, ISSUED, NAME, passFacts, passSchema, type PassForm } from './pass-form'

const ISSUE = commandWords('등록')
const HOW_TO_CHECK = '회원 상세에서 새 수강권이 보이는지 확인해 주세요.'
/** 확정된 두 문장을 이은 것. 위쪽 안내와 실행 줄이 같은 말을 한다. */
const LOST = `${ISSUE.unknown}. ${ISSUE.doNotRepeat}`
const ACTIVE_ONLY = '등록된 회원에게만 수강권을 등록할 수 있어요.'
const ONCE =
  '등록한 뒤에는 수업 종류, 홀딩 한도, 취소 가능 횟수를 고칠 수 없어요. 틀리면 회수하고 다시 등록해야 해요.'
const CHANGED = { title: '그사이 회원 상태가 바뀌었어요', text: '등록하지 않았어요. 회원 상세를 확인해 주세요.' }
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = {
  title: '등록하지 못했어요',
  text: '이름, 기간, 횟수를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
/** 권한은 그대로인데 거절됐다. 그사이 회원의 연결이 끊겼거나 탈퇴한 때다. */
const DENIED = '수강권을 등록하지 않았어요. 회원 상태와 수업 종류를 확인해 주세요.'

/** AW-30 수강권 등록. 회원 상세에서만 들어오고, 끝나면 그 회원의 상세로 돌아간다. */
export function PassNewPage() {
  const { centerMemberId = '' } = useParams()
  // 주소만 바뀌어 다른 회원이 되면 앞 회원의 입력과 확인창을 버린다.
  return <PassNew key={centerMemberId} centerMemberId={centerMemberId} />
}

function PassNew({ centerMemberId }: { centerMemberId: string }) {
  const { centerId } = useCenterScope()!
  const back = `/centers/${centerId}/members/${centerMemberId}`
  const titleRef = useScreenTitle()
  /** 등록이 거절되기 전에 적던 값. 한 번 채우면 비운다. */
  const [restored] = useState(() => readPassForm(centerId, centerMemberId))
  useEffect(dropPassForm, [])
  const { data: member, isError, isFetching, refetch } = useMember(centerMemberId)
  const failed = isError && !isFetching

  /** 누른 버튼이 사라지므로 초점을 제목에 둔다. */
  const toTitle = () => titleRef.current?.focus()
  function retry() {
    toTitle()
    void refetch({ cancelRefetch: false })
  }

  return (
    <FormPane>
      <DetailBack to={back} label="회원 상세로" />
      <header>
        <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
          수강권 등록
        </h1>
        {member && (
          <p className="text-gym-small-13 text-gym-muted">
            <strong>{member.name}</strong> · <span className="whitespace-nowrap">{phoneLabel(member.phone)}</span>
          </p>
        )}
      </header>
      {member && failed && <StateBlock kind="stale" onRetry={retry} />}
      {member ? (
        <IssueForm
          centerId={centerId}
          member={member}
          back={back}
          restored={restored}
          whyStale={
            !isError
              ? undefined
              : failed
                ? { text: '회원 정보를 불러오지 못했어요' }
                : { text: '회원 정보를 불러오고 있어요', reading: true }
          }
          rereadMember={refetch}
          onRetryTypes={toTitle}
        />
      ) : (
        <Plate>
          {failed ? (
            <StateBlock kind="error" title="회원 정보를 불러오지 못했어요" onRetry={retry} />
          ) : (
            <StateBlock kind="loading" title="회원 정보를 불러오고 있어요" />
          )}
        </Plate>
      )}
    </FormPane>
  )
}

/** 등록을 막는 까닭. reading이면 읽는 중이라 곧 사라진다. */
type Why = { text: string; reading?: boolean }

type FormProps = {
  centerId: string
  member: CenterMember
  /** 그 회원의 상세 */
  back: string
  restored: PassForm | undefined
  /** 회원을 새로 읽지 못했거나 그 뒤 다시 읽는 중이다. 아직 등록할 수 있는 회원인지 몰라 막는다. */
  whyStale: Why | undefined
  /** 서버가 회원 상태가 바뀌었다고 했다. 회원을 다시 읽는다. */
  rereadMember: ReturnType<typeof useMember>['refetch']
  /** 종류를 다시 읽기 전에 초점을 옮긴다. */
  onRetryTypes: () => void
}

function IssueForm({ centerId, member, back, restored, whyStale, rereadMember, onRetryTypes }: FormProps) {
  const center = useCenterScope()!
  const { centerMemberId } = member
  const navigate = useNavigate()
  const { control, handleSubmit, setFocus, setValue, formState } = useForm<PassForm>({
    resolver: zodResolver(passSchema),
    defaultValues: { ...EMPTY, ...restored },
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as PassForm
  const [asking, setAsking] = useState(false)

  const command = useCommand<PassResult>(() => {
    showToast(ISSUED)
    // 뒤로 가기로 이미 등록한 입력에 돌아오지 않는다.
    leaveNow(() => void navigate(back, { replace: true }))
  }, form)
  const { state } = command
  const running = state.kind === 'running'
  const check = useSuspendedCheck(state)
  const block = useCommandBlock({ operation: 'issue_pass', centerId, input: { centerMemberId } })
  useLeaveGuard(formState.isDirty || restored !== undefined, running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  const recheck = useEffectEvent(() => {
    // 등록할 수 없게 된 회원도 같은 코드다. 권한이 그대로면 적던 값으로 돌아와 회원과 종류를 새로 읽는다.
    keepPassForm(centerId, centerMemberId, form)
    dropCenterQueries()
    restartEntry({ path: `members/${centerMemberId}/passes/new`, need: 'pass_manage', notice: DENIED })
  })
  useLayoutEffect(() => {
    if (handling === 'recheck-access') recheck()
  }, [handling])
  const memberChanged = check.result === 'active'
  useEffect(() => {
    if (memberChanged) void rereadMember({ cancelRefetch: false })
  }, [memberChanged, rereadMember])

  const types = useClassTypes()
  const typesFailed = types.isError && !types.isFetching
  // 되살린 값의 종류가 새로 읽은 목록에 없으면 고르지 않은 것으로 되돌린다. 보이지 않는 종류를 보내지 않는다.
  const picked = form.classTypeIds
  const listed = types.isSuccess && !types.isFetching ? types.data.map(({ classTypeId }) => classTypeId) : picked
  const hasGone = picked.some((id) => !listed.includes(id))
  useEffect(() => {
    if (hasGone) setValue('classTypeIds', picked.filter((id) => listed.includes(id)))
  })
  function retryTypes() {
    onRetryTypes()
    void types.refetch({ cancelRefetch: false })
  }

  const writable = canWrite(center)
  const inactive = member.status !== 'active'
  const lost = block === 'unknown' && !asking
  const changed = suspendedNotice(check, ISSUE, CHANGED)
  const [changedId, whyId] = [useId(), useId()]
  /** 실행 줄에 보일 까닭. 위쪽 안내는 버튼까지 내려오면 보이지 않으므로 여기에도 짧게 둔다. 정지는 상단 안내가 말한다. */
  function whyBlocked(): Why | undefined {
    if (!writable) return undefined
    if (inactive) return { text: ACTIVE_ONLY }
    if (lost) return { text: LOST }
    if (check.blocks) return changed && { text: changed.title }
    if (whyStale) return whyStale
    // 읽어 둔 것이 있어도 새로 읽지 못했으면 지금 고를 수 있는 종류인지 모른다.
    if (typesFailed) return { text: '수업 종류를 읽어야 등록할 수 있어요.' }
    if (types.isError || !types.data) return { text: '수업 종류를 읽고 있어요.', reading: true }
    return types.data.length > 0 ? undefined : { text: '수업 종류가 하나 이상 있어야 등록할 수 있어요.' }
  }
  const why = whyBlocked()
  // 창이 열려 있으면 결과는 창 안에 있다.
  const note = why && !asking ? { id: whyId, ...why } : undefined

  return (
    <>
      {inactive && <Notice tone="warn" title={ACTIVE_ONLY} />}
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {changed && !asking && (
        <CommandNotice
          id={changedId}
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={ISSUE}
          rejected={changed}
          howToCheck=""
        />
      )}
      {lost && (
        <Notice tone="warn" title={LOST}>
          <p>{HOW_TO_CHECK}</p>
        </Notice>
      )}
      <FormBody aria-label="수강권 등록" busy={running} onSubmit={handleSubmit(() => setAsking(true))}>
        <ErrorSummary control={control} setFocus={setFocus} />
        <FormColumns>
          <Panel title="기본 정보">
            <Fields>
              <TextField control={control} name="name" required {...NAME} />
              <ChoiceField
                control={control}
                name="kind"
                label="종류"
                required
                deps={['totalUses']}
                options={[
                  { id: 'count', name: '횟수제', text: '정한 횟수만큼 예약해요' },
                  { id: 'unlimited', name: '기간제', text: '기간 안에 횟수 제한 없이 예약해요' },
                ]}
              />
              <Fields pair>
                <DateField control={control} name="startsOn" label="시작일" required deps={['endsOn']} />
                <DateField control={control} name="endsOn" label="종료일" required />
              </Fields>
              <NumberField
                control={control}
                name="totalUses"
                label="전체 횟수"
                required
                unit="회"
                help="기간제는 입력하지 않아요."
                off={form.kind === 'unlimited'}
              />
            </Fields>
          </Panel>
          <Panel title="한도와 수업 종류">
            <Fields>
              <NumberField
                control={control}
                name="cancelLimit"
                label="취소 가능 횟수"
                required
                unit="회"
                none={{ name: 'noCancelLimit', label: '제한 없음' }}
              />
              <Fields pair>
                <NumberField control={control} name="holdDaysLimit" label="홀딩 가능 일수" required unit="일" />
                <NumberField control={control} name="holdCountLimit" label="홀딩 가능 횟수" required unit="회" />
              </Fields>
              {types.data && typesFailed && <StateBlock kind="stale" onRetry={retryTypes} />}
              {types.data?.length ? (
                <ChecksField
                  control={control}
                  name="classTypeIds"
                  label="예약할 수 있는 수업 종류"
                  required
                  options={types.data.map(({ classTypeId, name }) => ({ id: classTypeId, name }))}
                />
              ) : types.data ? (
                <StateBlock
                  kind="empty"
                  icon={Calendar}
                  title="아직 만든 종류가 없어요"
                  lines={['수강권을 등록하려면 종류가 하나 이상 있어야 해요.']}
                  inPanel
                />
              ) : typesFailed ? (
                <StateBlock kind="error" title="수업 종류를 불러오지 못했어요" onRetry={retryTypes} inPanel />
              ) : (
                <StateBlock kind="loading" title="수업 종류를 불러오고 있어요" inPanel />
              )}
            </Fields>
          </Panel>
        </FormColumns>
        <p className="text-gym-label-14 text-gym-muted">{ONCE}</p>
        <FormBar note={note}>
          <ActionLink to={back} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={!writable || why !== undefined || block === 'unknown' || check.blocks}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : note ? whyId : changed && !asking ? changedId : undefined}
          >
            {block === 'running' ? ISSUE.running : ISSUE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="수강권을 등록할까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => command.run(issue(centerId, centerMemberId, form))}
        words={ISSUE}
        facts={passFacts(member, form, types.data ?? [])}
        effects={{ title: '등록하기 전에', lines: [ONCE, '회원에게 새 수강권 등록 알림이 가요.'] }}
        rejected={handling === 'fix-input' ? REFUSED : changed}
        howToCheck={HOW_TO_CHECK}
      />
    </>
  )
}
