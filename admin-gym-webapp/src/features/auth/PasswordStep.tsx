import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useWipe } from '@/features/account/account-dialog'
import { useCountdown } from '@/lib/use-countdown'
import { formatWait } from '@/lib/wait-time'
import { useSession } from '@/session/session'
import { ActionButton } from '@/ui/ActionButton'
import { Notice } from '@/ui/Notice'
import { HelpText, LoginCard } from './LoginCard'
import { loginSchema } from './login-form'
import { TextField } from './TextField'
import type { LoginProblem, useLogin } from './use-login'

const PROBLEMS: Record<Exclude<LoginProblem['kind'], 'locked'>, [title: string, text: string]> = {
  wrong: ['아이디나 비밀번호가 맞지 않아요', '임시 비밀번호는 한 번만 쓸 수 있어요. 비밀번호를 잊었거나 임시 비밀번호로 안 되면 아래 안내를 확인해 주세요.'],
  limited: ['지금은 로그인할 수 없어요', '잠시 뒤 다시 시도해 주세요.'],
  down: ['잠시 문제가 생겼어요', '로그인 버튼을 눌러 다시 시도해 주세요.'],
  'otp-expired': ['시간이 지났어요', '아이디와 비밀번호부터 다시 입력해 주세요.'],
  'otp-void': ['이 로그인은 이어갈 수 없어요', '아이디와 비밀번호부터 다시 입력해 주세요.'],
  'otp-lost': [
    '로그인됐는지 확인하지 못했어요',
    '아이디와 비밀번호부터 다시 로그인해 주세요. 번호는 인증 앱에 새로 나온 것을 입력해 주세요.',
  ],
}

const LOCK_ID = 'login-locked'

type Props = {
  login: ReturnType<typeof useLogin>
  /** 번호 단계에서 돌아왔다. 바로 다시 적을 수 있게 아이디 칸에 초점을 둔다. */
  returned: boolean
}

export function PasswordStep({ login, returned }: Props) {
  const { problem, busy } = login
  const { register, handleSubmit, formState, resetField, setFocus, setValue } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { loginId: login.loginId, password: '' },
    reValidateMode: 'onSubmit',
  })
  const { errors } = formState
  useWipe(true, setValue, ['password'])
  const waiting = useCountdown(problem?.kind === 'locked' ? problem.wait : null)
  const locked = waiting > 0

  useEffect(() => {
    if (returned) setFocus('loginId')
  }, [returned, setFocus])

  const submit = handleSubmit(async (values) => {
    const result = await login.submitPassword(values)
    // 틀렸거나 잠겼으면 비밀번호를 버린다. 잠김이 풀려도 앞의 값이 다시 가지 않게 새로 받는다.
    if (result === 'wrong' || result === 'locked' || result === 'limited') resetField('password')
    if (result === 'wrong') setFocus('password')
  }, login.clearNotices)

  return (
    <LoginCard
      title="관리자 웹"
      name="로그인"
      lead="발급받은 아이디로 로그인해 주세요."
      focusTitle={!returned}
      help={
        <>
          <HelpText
            title="비밀번호를 잊었을 때"
            lines={[
              '코치는 센터 최고 관리자에게 초기화를 요청해 주세요.',
              '최고 관리자는 앱 관리자에게 초기화를 요청해 주세요.',
            ]}
          />
          <HelpText
            title="계정이 없을 때"
            lines={[
              '따로 가입하지 않아요.',
              '코치 계정은 센터 최고 관리자가, 최고 관리자 계정은 앱 관리자가 만들어요.',
            ]}
          />
        </>
      }
    >
      {!problem && login.showSignedOutReason && <SignedOutNotice />}
      {locked && (
        <Notice id={LOCK_ID} tone="warn" title="지금은 로그인할 수 없어요">
          {/* 처음 한 번만 읽히고 1초마다 다시 읽히지 않게 한다. */}
          <p role="timer" aria-live="off">
            {formatWait(waiting)} 뒤에 다시 시도해 주세요.
          </p>
        </Notice>
      )}
      {problem && problem.kind !== 'locked' && (
        <Notice key={problem.kind} tone="warn" title={PROBLEMS[problem.kind][0]}>
          <p>{PROBLEMS[problem.kind][1]}</p>
        </Notice>
      )}
      <form noValidate onSubmit={submit} className="flex flex-col gap-gym-16">
        <TextField
          {...register('loginId')}
          id="login-id"
          label="아이디"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={busy}
          error={errors.loginId?.message}
        />
        <TextField
          {...register('password')}
          id="login-password"
          label="비밀번호"
          type="password"
          autoComplete="current-password"
          readOnly={busy}
          error={errors.password?.message}
        />
        <ActionButton
          type="submit"
          tone="primary"
          large
          busy={busy}
          blocked={locked}
          aria-describedby={locked ? LOCK_ID : undefined}
          className="mt-gym-8 w-full"
        >
          {busy ? '확인하는 중' : '로그인'}
        </ActionButton>
      </form>
    </LoginCard>
  )
}

/** 앞의 세션이 끝난 이유. 처음 들어왔거나 직접 로그아웃했으면 보이지 않는다. */
function SignedOutNotice() {
  const reason = useSession(({ view }) => (view.phase === 'signed-out' ? view.reason : 'none'))
  switch (reason) {
    case 'none':
      return null
    case 'expired':
      return (
        <Notice title="로그인이 끝났어요">
          <p>다시 로그인해 주세요.</p>
        </Notice>
      )
    case 'temporary-expired':
      return (
        <Notice title="로그인이 끝났어요">
          <p>
            임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고 관리자에게, 최고 관리자는 앱 관리자에게 요청해
            주세요.
          </p>
        </Notice>
      )
    case 'password-changed':
      return (
        <Notice title="비밀번호를 바꿨어요">
          <p>새 비밀번호로 다시 로그인해 주세요.</p>
        </Notice>
      )
    case 'password-not-changed':
      return (
        <Notice tone="warn" title="바꾸지 않았어요">
          <p>
            임시 비밀번호를 다시 받아야 해요. 코치는 센터 최고 관리자에게, 최고 관리자는 앱 관리자에게 요청해
            주세요.
          </p>
        </Notice>
      )
  }
}
