import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { adminInitialPassword } from '../../../../contracts/generated/admin/sdk.gen.js'
import { callApi } from '@/api/client'
import { isSessionInvalid } from '@/api/errors'
import { ADMIN_REQUEST } from '@/api/send'
import { useWipe } from '@/features/account/account-dialog'
import { BareFrame } from '@/frame/BareFrame'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { logout } from '@/session/logout'
import { endSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { ScreenTitle } from '@/ui/ScreenTitle'
import { useScreenTitle } from '@/ui/use-screen-title'
import { FixList } from './FixList'
import { newPasswordSchema, PASSWORD_RULE, toPasswordRequest, WEAK_PASSWORD, type NewPassword } from './login-form'
import { TextField } from './TextField'

/** 서버가 임시 비밀번호 세션을 남겨 두는 시간 */
const SESSION_MS = 10 * 60_000

/** AW-04 필수 변경. 임시 비밀번호로 로그인하면 새 비밀번호 정하기와 로그아웃만 할 수 있다. */
export function InitialPasswordPage() {
  const titleRef = useScreenTitle()
  const changing = useOneAtATime()
  const leaving = useOneAtATime()
  const [lost, setLost] = useState(false)

  const leave = () => leaving.run(logout)

  function showLost() {
    setLost(true)
    titleRef.current?.focus()
  }

  return (
    <BareFrame
      account={
        <ActionButton tone="text" busy={leaving.busy} blocked={changing.busy} onClick={leave}>
          로그아웃
        </ActionButton>
      }
    >
      <ScreenTitle ref={titleRef} className="max-w-gym-dialog-width">
        새 비밀번호를 정해 주세요
      </ScreenTitle>
      {lost ? (
        <>
          <Notice tone="warn" title="비밀번호가 바뀌었는지 확인하지 못했어요">
            <p>
              새 비밀번호로 로그인해 보세요. 안 되면 임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고
              관리자에게, 최고 관리자는 앱 관리자에게 요청해 주세요.
            </p>
          </Notice>
          <ActionButton tone="primary" blocked={leaving.busy} onClick={leave} className="self-start">
            로그인 화면으로 가기
          </ActionButton>
        </>
      ) : (
        <>
          <p className="max-w-gym-dialog-width">
            임시 비밀번호로 로그인했어요. 비밀번호를 바꾸면 업무를 시작할 수 있어요.
          </p>
          <NewPasswordForm changing={changing} blocked={leaving.busy} onLost={showLost} />
        </>
      )}
    </BareFrame>
  )
}

const NAMES = ['next', 'again'] as const

type FormProps = { changing: ReturnType<typeof useOneAtATime>; blocked: boolean; onLost: () => void }

function NewPasswordForm({ changing: { busy, run }, blocked, onLost }: FormProps) {
  const [down, setDown] = useState(false)
  /** 이 화면이 열린 때. 세션은 그보다 먼저 시작했다. */
  const [openedAt] = useState(() => performance.now())
  const { register, handleSubmit, formState, setError, setFocus, setValue } = useForm<NewPassword>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { next: '', again: '' },
    shouldFocusError: false,
  })
  const { errors, submitCount } = formState
  useWipe(true, setValue, NAMES)

  function reject(message: string) {
    setError('next', { type: 'server', message })
    setFocus('next')
  }

  /** 503이나 500이어도 저절로 다시 보내지 않는다. */
  async function change(values: NewPassword) {
    const isOver = performance.now() - openedAt >= SESSION_MS
    const reply = await callApi((options) =>
      adminInitialPassword({ ...options, headers: ADMIN_REQUEST, body: toPasswordRequest(values) }),
    )
    if (reply.kind === 'stale') return
    if (reply.kind === 'success') return endSession('password-changed')
    // 보내기 전에 시간이 지났으면 바뀌지 않았다. 아니면 모른다. 답을 잃은 변경을 브라우저가 스스로 다시 보내면,
    // 앞의 것이 비밀번호를 바꾸며 세션을 없애 둘째가 401을 받는다.
    if (isSessionInvalid(reply)) return isOver ? endSession('temporary-expired') : onLost()
    if (reply.kind !== 'rejected') return onLost()
    switch (reply.code) {
      case 'PASSWORD_REUSED':
        return reject('지금까지 쓰던 비밀번호나 임시 비밀번호와 다르게 정해 주세요.')
      case 'INVALID_INPUT':
        setValue('next', '')
        setValue('again', '')
        return reject(WEAK_PASSWORD)
      case 'STATE_CHANGED':
      case 'ACCESS_DENIED':
        return endSession('password-not-changed')
      case 'INTERNAL_ERROR':
        return onLost()
      default:
        setDown(true)
    }
  }

  const submit = handleSubmit(
    async (values) => {
      setDown(false)
      await run(() => change(values))
    },
    () => setDown(false),
  )

  return (
    <form noValidate onSubmit={submit} className="flex w-full max-w-gym-dialog-width flex-1 flex-col gap-gym-20 sm:flex-none">
      {down && (
        <Notice tone="warn" title="잠시 문제가 생겼어요">
          <p>잠시 뒤 다시 시도해 주세요.</p>
        </Notice>
      )}
      <div className="grid gap-gym-20 rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24 lg:px-gym-20 xl:px-gym-24">
        <FixList names={NAMES} errors={errors} submitCount={submitCount} setFocus={setFocus} />
        <TextField
          {...register('next', { deps: ['again'] })}
          id="initial-next"
          label="새 비밀번호"
          type="password"
          autoComplete="new-password"
          showRequired
          readOnly={busy}
          error={errors.next?.message}
          announceError={errors.next?.type === 'server'}
          help={PASSWORD_RULE}
        />
        <TextField
          {...register('again')}
          id="initial-again"
          label="새 비밀번호 확인"
          type="password"
          autoComplete="new-password"
          showRequired
          readOnly={busy}
          error={errors.again?.message}
          announceError={false}
        />
      </div>
      {/* 휴대폰에서는 화면 아래에 고정한다. */}
      <div
        data-bottom-bar
        className="sticky bottom-0 -mx-gym-16 mt-auto -mb-gym-20 flex border-t border-gym-line bg-gym-surface px-gym-16 py-gym-12 sm:static sm:m-0 sm:border-0 sm:bg-transparent sm:p-0"
      >
        <ActionButton
          type="submit"
          tone="primary"
          busy={busy}
          blocked={blocked}
          className="min-h-gym-field-height flex-1 sm:min-h-gym-touch-min sm:min-w-28 sm:flex-none"
        >
          {busy ? '바꾸는 중' : '바꾸기'}
        </ActionButton>
      </div>
    </form>
  )
}
