import { zodResolver } from '@hookform/resolvers/zod'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useController, useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import type { StaffIssued } from '../../../../contracts/generated/admin/types.gen.js'
import { useSuspendedCheck } from '@/access/check-suspended'
import { canWrite, useCenterScope } from '@/access/scope'
import { noticeLine, suspendedNotice } from '@/access/suspended-notice'
import { errorHandling } from '@/api/errors'
import { commandWords } from '@/command/command-words'
import { useCommand, useCommandBlock } from '@/command/use-command'
import { ErrorSummary } from '@/forms/ErrorSummary'
import { FormBar } from '@/forms/FormBar'
import { FormBody } from '@/forms/FormLayout'
import { leaveNow } from '@/forms/leave-state'
import { LoginIdField } from '@/forms/LoginIdField'
import { LOGIN_ID_TAKEN } from '@/forms/rules'
import { useLeaveGuard } from '@/forms/use-leave-guard'
import { SUSPENDED_NOTE_ID } from '@/frame/content'
import { DetailBack } from '@/frame/DetailBack'
import { normalizeLoginId } from '@/lib/login-id'
import { restartEntry } from '@/session/refresh'
import { ActionButton } from '@/ui/ActionButton'
import { ActionLink } from '@/ui/ActionLink'
import { CommandNotice } from '@/ui/CommandNotice'
import { ConfirmDialog } from '@/ui/ConfirmDialog'
import { Notice } from '@/ui/Notice'
import { showToast } from '@/ui/show-toast'
import type { IssuedPassword } from '@/ui/TemporaryPasswordDialog'
import { UnseenPasswords } from '@/ui/UnseenPasswords'
import { PASSWORD_NEXT } from '@/ui/use-issued-password'
import { useScreenTitle } from '@/ui/use-screen-title'
import { coachSchema, EMPTY_COACH, isTouched, permissionLines, type CoachForm } from './coach-form'
import { PermissionPicker } from './PermissionPicker'
import { createCoach, CREATED } from './staff-queries'

const CREATE = commandWords('생성')
const HOW_TO_CHECK = '코치 목록에서 이 아이디와 맡길 업무가 맞는지 확인해 주세요.'
const EFFECTS = {
  title: '생성하면',
  lines: [
    PASSWORD_NEXT,
    '코치는 처음 로그인할 때 새 비밀번호를 정해야 해요.',
  ],
}
/** 화면의 검사는 지났지만 서버가 값을 받지 않았다. */
const REFUSED = {
  title: '생성하지 못했어요',
  text: '아이디와 맡길 업무를 다시 확인해 주세요. 입력한 내용은 그대로 있어요.',
}
/** 정지 때문이 아닌 409는 이미 쓰는 아이디다. 창을 닫고 칸에 알리므로 이 안내는 보이지 않는다. */
const TAKEN = { title: CREATE.notDone, text: LOGIN_ID_TAKEN }
/** 권한은 그대로인데 거절됐다. */
const DENIED = '코치 계정을 만들지 않았어요. 잠시 뒤 다시 시도해 주세요.'

type Props = {
  /** 코치 목록의 주소 */
  base: string
  /** 만든 계정의 임시 비밀번호를 받았다. 이 화면은 곧 사라지므로 그 코치의 상세(detail)가 창을 띄운다. */
  onIssued: (issued: IssuedPassword, detail: string) => void
}

/** AW-52 코치 생성. PC에서는 목록 옆에, 그보다 좁으면 새 화면으로 열린다. */
export function CoachNewPage({ base, onIssued }: Props) {
  const center = useCenterScope()!
  const { centerId } = center
  const navigate = useNavigate()
  const titleRef = useScreenTitle()

  /** 서버가 이미 쓴다고 답한 아이디 */
  const [taken, setTaken] = useState<string | null>(null)
  const { control, getValues, handleSubmit, setError, setFocus } = useForm<CoachForm>({
    resolver: zodResolver(coachSchema(taken)),
    defaultValues: EMPTY_COACH,
    shouldFocusError: false,
  })
  const form = useWatch({ control }) as CoachForm
  const { field: permissions } = useController({ control, name: 'permissions' })
  const loginId = normalizeLoginId(form.loginId)

  const [asking, setAsking] = useState(false)
  /** 보낸 아이디. 정지를 다시 확인하는 사이 칸을 고칠 수 있어 따로 적는다. */
  const sent = useRef('')
  /** 확인창이 닫힌 뒤 연 버튼 대신 아이디 칸으로 간다. */
  const toLoginId = useRef(false)

  const command = useCommand<StaffIssued>((result) => {
    const detail = `${base}/${result.accountId}`
    if ('temporaryPassword' in result) {
      onIssued({ loginId: sent.current, password: result.temporaryPassword }, detail)
    } else {
      // 응답이 끊겨 서버에 물어 알았다. 임시 비밀번호는 오지 않으므로 목록과 상세 위에 초기화하라고 알린다.
      showToast(CREATED)
    }
    leaveNow(() => void navigate(detail, { replace: true }))
  }, form)
  const { state, reset } = command
  const running = state.kind === 'running'
  const check = useSuspendedCheck(state)
  const block = useCommandBlock({ operation: 'issue_coach', centerId, input: { loginId } })
  useLeaveGuard(isTouched(form), running)

  const handling = state.kind === 'rejected' ? errorHandling(state.code) : null
  useLayoutEffect(() => {
    if (handling === 'recheck-access') restartEntry({ path: 'coaches', need: 'head', notice: DENIED })
  }, [handling])

  // 정지가 아닌 409. 틀린 것은 아이디뿐이므로 창을 닫고 칸에 알린다.
  const isTaken = check.result === 'active'
  if (isTaken && asking) setAsking(false)
  useLayoutEffect(() => {
    if (!isTaken) return
    setTaken(sent.current)
    if (normalizeLoginId(getValues('loginId')) === sent.current) setError('loginId', { message: LOGIN_ID_TAKEN })
    toLoginId.current = true
    // 창을 닫은 뒤에 알았으면 누른 "다시 확인"과 초점을 받은 안내가 사라진다. 그사이 다른 칸으로 갔으면 옮기지 않는다.
    const at = document.activeElement
    if (at === document.body || at?.closest('[role=alert]')) setFocus('loginId')
    reset()
  }, [isTaken, getValues, setError, setFocus, reset])

  const writable = canWrite(center)
  const lost = block === 'unknown' && !asking
  const changed = suspendedNotice(check, CREATE, TAKEN)
  const lostTitle = `${CREATE.unknown}. ${CREATE.doNotRepeat}`
  // 위쪽 안내는 생성 버튼까지 내려오면 보이지 않는다. 정지 센터의 안내는 늘 보인다.
  const why = !writable || asking ? undefined : lost ? lostTitle : check.blocks ? noticeLine(changed) : undefined
  const [whyId, lostId, changedId] = [useId(), useId(), useId()]

  return (
    <>
      <DetailBack to={base} label="코치 목록으로" />
      <h2 ref={titleRef} tabIndex={-1} className="text-gym-heading-20 font-extrabold sm:text-gym-title-26">
        코치 생성
      </h2>
      {/* 목록이 함께 보이는 폭에서는 목록 위에 있다. */}
      <div className="contents lg:hidden">
        <UnseenPasswords centerId={centerId} onRead={() => titleRef.current?.focus()} />
      </div>
      {/* 정지됐는지 모르는 채 창을 닫았으면 여기서 다시 확인한다. */}
      {changed && !asking && (
        <CommandNotice
          id={changedId}
          state={{ kind: 'rejected', code: 'STATE_CHANGED' }}
          words={CREATE}
          rejected={changed}
          howToCheck=""
        />
      )}
      {lost && (
        <Notice id={lostId} tone="warn" title={lostTitle} action={<ActionLink to={base}>목록에서 확인</ActionLink>}>
          <p>
            {HOW_TO_CHECK} 방금 만든 계정이 맞는지 확인한 뒤에만 비밀번호를 초기화해서 전달해 주세요. 계속 확인되지
            않으면 운영자에게 문의해 주세요.
          </p>
        </Notice>
      )}
      <FormBody aria-label="코치 생성" busy={running} onSubmit={handleSubmit(() => setAsking(true))}>
        <ErrorSummary control={control} setFocus={setFocus} />
        <div className="rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:py-gym-20 lg:max-xl:px-gym-20">
          <LoginIdField control={control} name="loginId" />
        </div>
        <PermissionPicker value={form.permissions} onChange={permissions.onChange} off={running} />
        <FormBar note={why ? { id: whyId, text: why } : undefined}>
          <ActionLink to={base} tone="neutral">
            취소
          </ActionLink>
          <ActionButton
            type="submit"
            tone="primary"
            busy={block === 'running'}
            blocked={!writable || block === 'unknown' || check.blocks}
            aria-describedby={!writable ? SUSPENDED_NOTE_ID : lost ? lostId : changed ? changedId : undefined}
          >
            {block === 'running' ? CREATE.running : CREATE.run}
          </ActionButton>
        </FormBar>
      </FormBody>
      <ConfirmDialog
        title="코치 계정을 만들까요?"
        open={asking}
        onClose={() => setAsking(false)}
        command={command}
        onRun={() => {
          sent.current = loginId
          command.run(createCoach(centerId, loginId, form.permissions))
        }}
        words={CREATE}
        facts={[
          { name: '아이디', lines: [loginId] },
          { name: '맡길 업무', lines: permissionLines(form.permissions) },
        ]}
        effects={EFFECTS}
        rejected={handling === 'fix-input' ? REFUSED : changed}
        howToCheck={HOW_TO_CHECK}
        finalFocus={() => {
          if (!toLoginId.current) return true
          toLoginId.current = false
          setFocus('loginId')
          return false
        }}
      />
    </>
  )
}
