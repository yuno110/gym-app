import { AccountCheckStep } from './AccountCheckStep'
import { OtpEnrollStep } from './OtpEnrollStep'
import { OtpVerifyStep } from './OtpVerifyStep'
import { PasswordStep } from './PasswordStep'
import { useAccountCheck, useLogin } from './use-login'

/** AW-01 로그인. 단계마다 주소를 만들지 않으므로 새로고침하면 아이디와 비밀번호부터 다시 한다. */
export function LoginPage() {
  const login = useLogin()
  const check = useAccountCheck()

  if (check.failed) return <AccountCheckStep busy={check.busy} onRetry={check.retry} />
  switch (login.step.name) {
    case 'password':
      return <PasswordStep login={login} returned={login.step.returned} />
    case 'enroll':
      return <OtpEnrollStep qr={login.step.qr} onAgain={login.requestQrAgain} onNext={login.openCodeStep} />
    case 'verify':
      return <OtpVerifyStep busy={login.busy} onSubmit={login.submitCode} onRestart={login.restart} />
  }
}
