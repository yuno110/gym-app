import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound } from 'lucide-react'
import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import type { StaffCenters, StaffIssued } from '../../../../../contracts/generated/admin/types.gen.js'
import { errorHandling } from '@/api/errors'
import { useCommands } from '@/command/command-store'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock, type CommandState } from '@/command/use-command'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody, FormPane } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { LoginIdField } from '@/forms/LoginIdField'
import { SelectField } from '@/forms/PickField'
import { LOGIN_ID_TAKEN } from '@/forms/rules'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { DetailBack } from '@/frame/DetailBack'
import { normalizeLoginId } from '@/lib/login-id'
import { rereadQueries } from '@/lib/query'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { Bullet, BulletList } from '@/ui/BulletList'
import type { NoticeText } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { Plate } from '@/ui/Plate'
import { showToast } from '@/ui/show-toast'
import { StateBlock } from '@/ui/StateBlock'
import type { IssuedPassword } from '@/ui/TemporaryPasswordDialog'
import { UnseenPasswords } from '@/ui/UnseenPasswords'
import { PASSWORD_NEXT } from '@/ui/use-issued-password'
import { useScreenTitle } from '@/ui/use-screen-title'
import { CENTERS, CHECK_RECORDS } from '../centers/center-text'
import { restartFromList, useStaffCenters } from '../centers/centers-queries'
import { ACCOUNTS, type StaffCenter } from './account-text'
import { ACCOUNT_REREADS, ISSUED, issueHeadOf } from './accounts-queries'
import { headSchema, optionOf, pickable, refusedBy, type HeadForm } from './head-form'

const CREATE = commandWords('생성')
/** 확정된 두 문장을 이은 것. 위쪽 안내와 실행 줄이 같은 말을 한다. */
const LOST = `${CREATE.unknown}. ${CREATE.doNotRepeat}`
const HOW_TO_CHECK =
  '계정 목록에 이 센터의 최고 관리자가 보여도 이번 생성의 결과가 아닐 수 있어요. 결과가 확인될 때까지 비밀번호를 초기화하거나 전달하지 마세요.'
const HAS_HEAD = '이 센터에는 이미 최고 관리자가 있어요'
const PICK_OTHER = '다른 센터를 골라 주세요.'

/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED: NoticeText = {
  title: '생성하지 못했어요',
  text: '센터와 아이디를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
const CHECKING: NoticeText = { title: '생성하지 못한 까닭을 확인하고 있어요', text: CREATE.notDone }
const NOT_CHECKED: NoticeText = {
  title: '생성하지 못한 까닭을 확인하지 못했어요',
  text: `${CREATE.notDone} 이 센터에 이미 최고 관리자가 있거나, 이미 쓰는 아이디예요.`,
}
const HEAD_ISSUED: NoticeText = { title: HAS_HEAD, text: '만들지 않았어요. 돌아가면 센터를 다시 읽어요.' }
/** 권한은 그대로인데 거절됐다. */
const DENIED = '최고 관리자 계정을 만들지 않았어요. 계정 목록에서 다시 확인해 주세요.'

type Props = {
  /** 센터 상세에서 왔으면 그 센터. 주소에 적힌 것이라 고를 수 있는 센터가 아닐 수 있다. */
  from: string | null
  /** 만든 계정의 임시 비밀번호를 받았다. 이 화면은 곧 사라지므로 그 계정의 상세(detail)가 창을 띄운다. */
  onIssued: (issued: IssuedPassword, detail: string) => void
}

/** AW-75 최고 관리자 계정 생성. 최고 관리자가 없는 센터만 고른다. 센터를 새로 읽은 뒤에 칸을 연다. */
export function HeadNewPage({ from, onIssued }: Props) {
  const titleRef = useScreenTitle()
  const query = useStaffCenters()
  const { data: centers, isError, isFetching } = query
  const [opened, setOpened] = useState(false)
  if (!opened && centers && !isFetching) setOpened(true)

  const back = centers?.find(({ centerId }) => centerId === from)
  const backTo = back ? `${CENTERS}/${back.centerId}` : ACCOUNTS
  function reload() {
    // 누른 버튼이 사라지므로 초점을 제목에 둔다.
    titleRef.current?.focus()
    void query.refetch({ cancelRefetch: false })
  }
  return (
    <FormPane narrow>
      <DetailBack to={backTo} label={back ? '센터 상세로' : '계정 목록으로'} />
      <h1 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold">
        최고 관리자 계정 생성
      </h1>
      <UnseenPasswords centerId={null} onRead={() => titleRef.current?.focus()} />
      {opened && centers ? (
        <>
          {isError && !isFetching && <StateBlock kind="stale" onRetry={reload} />}
          <HeadIssue from={from} centers={centers} readCenters={query.refetch} backTo={backTo} onIssued={onIssued} />
        </>
      ) : (
        <Plate>
          {isFetching || !isError ? (
            <StateBlock kind="loading" title="센터를 불러오고 있어요" />
          ) : (
            <StateBlock kind="error" title="센터를 불러오지 못했어요" onRetry={reload} />
          )}
        </Plate>
      )}
    </FormPane>
  )
}

type IssueProps = Props & {
  centers: StaffCenters
  readCenters: ReturnType<typeof useStaffCenters>['refetch']
  backTo: string
}

function HeadIssue({ from, centers, readCenters, backTo, onIssued }: IssueProps) {
  const navigate = useNavigate()
  const entries = useCommands((commands) => commands.entries)
  const unsettled = entries.filter(({ command }) => command.operation === 'issue_head').map(({ command }) => command.centerId)
  /** 확인창에 보인 것. 보인 그대로 보낸다. */
  const [asked, setAsked] = useState<{ center: StaffCenter; loginId: string } | null>(null)
  const [asking, setAsking] = useState(false)
  // 확인창이 열려 있는 동안에는 묻고 있는 센터를 뒤의 칸에서 빼지 않는다.
  const options = pickable(centers, asking && asked ? [...unsettled, asked.center.centerId] : unsettled)
  const [initial] = useState(() => options.find(({ centerId }) => centerId === from)?.centerId ?? '')

  /** 서버가 이미 쓴다고 답한 아이디 */
  const [taken, setTaken] = useState<string | null>(null)
  const { clearErrors, control, getValues, handleSubmit, setError, setFocus, setValue } = useForm<HeadForm>({
    resolver: zodResolver(headSchema(taken)),
    defaultValues: { centerId: initial, loginId: '' },
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as HeadForm
  const loginId = normalizeLoginId(form.loginId)

  /** 서버가 STATE_CHANGED로 거절한 까닭. about이 지금의 거절이 아니면 아직 가르는 중이다. */
  const [found, setFound] = useState<{ about: CommandState; result: 'issued' | 'failed' } | null>(null)
  const turns = useRef(0)
  /** 확인창이 닫힌 뒤 연 버튼 대신 갈 칸 */
  const toField = useRef<keyof HeadForm | null>(null)

  const command = useCommand<StaffIssued>((result) => {
    const detail = `${ACCOUNTS}/${result.accountId}`
    if ('temporaryPassword' in result) onIssued({ loginId: asked!.loginId, password: result.temporaryPassword }, detail)
    // 응답이 끊겨 서버에 물어 알았다. 임시 비밀번호는 오지 않으므로 목록과 상세 위에 초기화하라고 알린다.
    else showToast(ISSUED)
    leaveNow(() => void navigate(detail, { replace: true }))
  }, form)
  const { state, reset } = command
  const running = state.kind === 'running'
  const block = useCommandBlock({ operation: 'issue_head', centerId: form.centerId, input: { loginId } })

  const [lostId, whyId] = [useId(), useId()]
  const none = options.length === 0 && !asking
  useLeaveGuard(!none && (loginId !== '' || form.centerId !== initial), running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  /** 거절된 뒤의 센터를 새로 읽어 까닭을 가른다. 창을 닫았어도 안 것은 칸에 알린다. */
  function findWhy() {
    const turn = (turns.current += 1)
    // 기다리는 사이 다시 보내 또 거절됐으면 그쪽이 가른다.
    void readCenters().then(({ data, isError }) => turn === turns.current && tellWhy(isError ? undefined : data))
  }
  function tellWhy(read: StaffCenters | undefined) {
    if (!asked) return
    const result = read ? refusedBy(asked.center.centerId, read) : 'failed'
    if (result !== 'taken') return setFound({ about: state, result })
    // 틀린 것은 아이디뿐이므로 창을 닫고 칸에 알린다.
    setTaken(asked.loginId)
    if (normalizeLoginId(getValues('loginId')) === asked.loginId) setError('loginId', { message: LOGIN_ID_TAKEN })
    toField.current = 'loginId'
    setAsking(false)
    reset()
  }
  const onRefused = useEffectEvent(() => {
    if (handling === 'recheck-access') return restartFromList(DENIED)
    rereadQueries(null, [...ACCOUNT_REREADS, 'platformCenter'])
    if (handling === 'reread') findWhy()
    else rereadQueries(null, ['staffCenters'])
  })
  useLayoutEffect(() => {
    if (state.kind === 'rejected') onRefused()
  }, [state])

  // 창에서 알리지 못한 채 고른 센터에 최고 관리자가 생긴 것을 알았다. 비우고 칸에 알린다. 확인창을 연 적이 없어도 같다.
  const isGone = !asking && form.centerId !== '' && !options.some(({ centerId }) => centerId === form.centerId)
  const onGone = useEffectEvent(() => {
    setValue('centerId', '')
    setError('centerId', { message: `${HAS_HEAD}.` })
  })
  useLayoutEffect(() => {
    if (isGone) onGone()
  }, [isGone])
  // 아직 내지 않은 폼은 고쳐도 다시 검사하지 않는다. 다른 센터를 고르면 위의 말을 거둔다.
  useLayoutEffect(() => {
    if (form.centerId) clearErrors('centerId')
  }, [form.centerId, clearErrors])

  if (none) {
    return (
      <Plate>
        <StateBlock
          kind="empty"
          icon={KeyRound}
          title="최고 관리자가 없는 센터가 없어요"
          lines={['센터마다 최고 관리자는 한 명이에요. 비밀번호를 잊었다면 계정 상세에서 초기화해 주세요.']}
          action={<ActionLink to={ACCOUNTS}>계정 목록으로</ActionLink>}
        />
      </Plate>
    )
  }

  function ask(values: HeadForm) {
    const center = centers.find(({ centerId }) => centerId === values.centerId)
    if (!center) return
    // 앞서 거절된 까닭을 아직 가르는 중이면 그만둔다. 늦게 온 답이 새로 연 창을 닫지 않게 한다.
    turns.current += 1
    setAsked({ center, loginId: normalizeLoginId(values.loginId) })
    setAsking(true)
  }
  const why = found?.about === state ? found.result : 'checking'
  function checkAgain() {
    setFound(null)
    findWhy()
  }
  const rejected =
    handling === 'fix-input'
      ? REFUSED
      : handling !== 'reread'
        ? undefined
        : why === 'issued'
          ? HEAD_ISSUED
          : why === 'checking'
            ? CHECKING
            : { ...NOT_CHECKED, button: { label: '다시 확인', onPress: checkAgain } }
  // 창이 열려 있으면 결과는 창 안에 있다.
  const lost = block === 'unknown' && !asking
  const cameFrom = centers.find(({ centerId }) => centerId === from)
  return (
    <>
      {from !== null && !initial && !form.centerId && (
        <Notice tone="surface" title={cameFrom ? HAS_HEAD : '이 센터를 볼 수 없어요'}>
          <p>{cameFrom ? `${optionOf(cameFrom).name}. ${PICK_OTHER}` : PICK_OTHER}</p>
        </Notice>
      )}
      {lost && (
        <Notice id={lostId} tone="warn" title={LOST} action={<ActionLink to={ACCOUNTS}>목록에서 확인</ActionLink>}>
          <p>
            {HOW_TO_CHECK} {CHECK_RECORDS}
          </p>
        </Notice>
      )}
      <FormBody
        aria-label="최고 관리자 계정 생성"
        busy={running}
        onSubmit={(event) => void handleSubmit(ask)(event)}
      >
        <ErrorSummary control={control} setFocus={setFocus} />
        <div className="grid gap-gym-20 rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:py-gym-20">
          <SelectField
            control={control}
            name="centerId"
            label="센터"
            required
            help="최고 관리자가 없는 센터만 고를 수 있어요."
            options={options.map(optionOf)}
          />
          <LoginIdField control={control} name="loginId" />
        </div>
        <div className="text-gym-label-14 text-gym-muted">
          <BulletList>
            <Bullet>비밀번호는 정하지 않아요. 만들면 임시 비밀번호가 한 번만 보여요.</Bullet>
            <Bullet>본인이 맞는지 확인하고 직접 전달해 주세요. 처음 로그인할 때 새 비밀번호를 정해요.</Bullet>
          </BulletList>
        </div>
        <FormBar note={lost ? { id: whyId, text: LOST } : undefined}>
          <ActionLink to={backTo} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={block === 'unknown'}
            aria-describedby={lost ? lostId : undefined}
          >
            {block === 'running' ? CREATE.running : CREATE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="최고 관리자 계정을 만들까요?"
        open={asking}
        onClose={() => {
          const isIssued = handling === 'reread' && why === 'issued'
          if (isIssued) setValue('centerId', '')
          toField.current = isIssued ? 'centerId' : null
          setAsking(false)
        }}
        command={command}
        onRun={() => asked && command.run(issueHeadOf(asked.center.centerId, asked.loginId))}
        words={CREATE}
        facts={
          asked
            ? [
                { name: '센터', lines: [asked.center.name, asked.center.address] },
                { name: '아이디', lines: [asked.loginId] },
              ]
            : []
        }
        effects={{
          title: '생성하면',
          lines: [
            ...(asked?.center.centerStatus === 'suspended'
              ? ['이 센터가 회원 앱에서 검색돼요.', '지금은 정지된 센터라, 복구할 때까지 등록 신청은 받지 않아요.']
              : ['이 센터가 회원 앱에서 검색되고 등록 신청을 받을 수 있어요.']),
            PASSWORD_NEXT,
          ],
        }}
        rejected={rejected}
        howToCheck={HOW_TO_CHECK}
        lastResort={CHECK_RECORDS}
        finalFocus={() => {
          const field = toField.current
          if (!field) return true
          toField.current = null
          setFocus(field)
          return false
        }}
      />
    </>
  )
}
