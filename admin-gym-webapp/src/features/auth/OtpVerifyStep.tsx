import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useWipe } from '@/features/account/account-dialog'
import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { LoginCard, LostPhoneHelp } from './LoginCard'
import { codeSchema } from './login-form'
import { TextField } from './TextField'
import type { useLogin } from './use-login'

type Props = {
  busy: boolean
  onSubmit: ReturnType<typeof useLogin>['submitCode']
  onRestart: () => void
}

/** 앱 관리자의 인증 앱 번호. 번호가 틀려도 같은 로그인 시도를 이어 쓴다. */
export function OtpVerifyStep({ busy, onSubmit, onRestart }: Props) {
  const [down, setDown] = useState(false)
  const { register, handleSubmit, formState, resetField, setError, setFocus, setValue } = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
    reValidateMode: 'onSubmit',
  })

  useWipe(true, setValue, ['code'])
  useEffect(() => setFocus('code'), [setFocus])

  const submit = handleSubmit(
    async ({ code }) => {
      setDown(false)
      const result = await onSubmit(code)
      if (result === 'down') setDown(true)
      if (result !== 'wrong') return
      resetField('code')
      setError('code', { type: 'server', message: '번호가 맞지 않아요. 인증 앱의 새 번호를 입력해 주세요.' })
      setFocus('code')
    },
    () => setDown(false),
  )

  return (
    <LoginCard
      title="번호 확인"
      lead="로그인하려면 번호를 확인해야 해요."
      focusTitle={false}
      help={<LostPhoneHelp />}
    >
      {down && (
        <Notice tone="warn" title="잠시 문제가 생겼어요">
          <p>잠시 뒤 다시 시도해 주세요.</p>
        </Notice>
      )}
      <form noValidate onSubmit={submit} className="flex flex-col gap-gym-16">
        <TextField
          {...register('code')}
          id="login-otp"
          label="인증 앱 번호"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          readOnly={busy}
          error={formState.errors.code?.message}
          help="인증 앱에 보이는 숫자 6자리를 입력해 주세요."
        />
        <ActionButton type="submit" tone="primary" large busy={busy} className="mt-gym-8 w-full">
          {busy ? '확인하는 중' : '확인'}
        </ActionButton>
        <ActionButton tone="text" blocked={busy} onClick={onRestart} className="w-full">
          처음부터 다시 로그인하기
        </ActionButton>
      </form>
    </LoginCard>
  )
}
