import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { adminInitialPassword } from '../../../../contracts/generated/admin/sdk.gen.js'
import { callApi } from '@/api/client'
import { ADMIN_REQUEST } from '@/api/send'
import { useOneAtATime } from '@/lib/use-one-at-a-time'
import { logout } from '@/session/logout'
import { endSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { useScreenTitle } from '@/ui/use-screen-title'
import { newPasswordSchema, toPasswordRequest, WEAK_PASSWORD, type NewPassword } from './login-form'
import { TextField } from './TextField'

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
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 flex min-h-gym-topbar-height items-center justify-between gap-gym-8 border-b border-gym-line bg-gym-surface py-gym-8 pr-gym-8 pl-gym-16 sm:py-0 sm:pr-gym-16 sm:pl-gym-20">
        <p className="text-gym-label-14 font-bold sm:text-gym-body-16">관리자 웹</p>
        <ActionButton tone="text" busy={leaving.busy} blocked={changing.busy} onClick={leave}>
          로그아웃
        </ActionButton>
      </header>
      <main className="flex w-full flex-1 flex-col gap-gym-16 px-gym-16 py-gym-20 pt-gym-12 sm:px-gym-20 sm:py-gym-24 lg:p-gym-32">
        <h1 ref={titleRef} tabIndex={-1} className="max-w-gym-dialog-width text-gym-heading-20 font-extrabold">
          새 비밀번호를 정해 주세요
        </h1>
        {lost ? (
          <>
            <div className="max-w-gym-dialog-width">
              <Notice tone="warn" title="비밀번호가 바뀌었는지 확인하지 못했어요">
                <p>
                  새 비밀번호로 로그인해 보세요. 안 되면 임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고
                  관리자에게, 최고 관리자는 앱 관리자에게 요청해 주세요.
                </p>
              </Notice>
            </div>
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
      </main>
    </div>
  )
}

type FormProps = { changing: ReturnType<typeof useOneAtATime>; blocked: boolean; onLost: () => void }

function NewPasswordForm({ changing: { busy, run }, blocked, onLost }: FormProps) {
  const [down, setDown] = useState(false)
  const summary = useRef<HTMLDivElement>(null)
  const { register, handleSubmit, formState, setError, setFocus, setValue } = useForm<NewPassword>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { next: '', again: '' },
    shouldFocusError: false,
  })
  const { errors, submitCount } = formState
  // 서버가 거절한 이유는 칸에만 보이고, 화면 검사에 걸린 것만 위쪽에 모은다.
  const listed = (['next', 'again'] as const).filter((name) => errors[name] && errors[name].type !== 'server')

  useEffect(() => {
    if (submitCount > 0) summary.current?.focus()
  }, [submitCount])

  function reject(message: string) {
    setError('next', { type: 'server', message })
    setFocus('next')
  }

  /** 503이나 500이어도 저절로 다시 보내지 않는다. */
  async function change(values: NewPassword) {
    const reply = await callApi((options) =>
      adminInitialPassword({ ...options, headers: ADMIN_REQUEST, body: toPasswordRequest(values) }),
    )
    // 임시 세션이 끝났으면 callApi가 이미 로그인 화면으로 보냈다.
    if (reply.kind === 'stale') return
    if (reply.kind === 'success') return endSession('password-changed')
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
      <div className="grid gap-gym-20 rounded-gym-20 bg-gym-surface p-gym-16 sm:px-gym-24 sm:pt-gym-20 sm:pb-gym-24">
        {listed.length > 0 && (
          <Notice ref={summary} tone="warn" title="고칠 곳이 있어요">
            <ul>
              {listed.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => setFocus(name)}
                    className="min-h-gym-touch-min text-left underline underline-offset-3"
                  >
                    {errors[name]?.message}
                  </button>
                </li>
              ))}
            </ul>
          </Notice>
        )}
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
          help="8자 이상으로, 영문 대문자·소문자·숫자·특수문자를 모두 넣어 주세요."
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
      <div className="sticky bottom-0 -mx-gym-16 mt-auto -mb-gym-20 flex border-t border-gym-line bg-gym-surface px-gym-16 py-gym-12 sm:static sm:m-0 sm:border-0 sm:bg-transparent sm:p-0">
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
