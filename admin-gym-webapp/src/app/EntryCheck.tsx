import type { ReactNode } from 'react'
import { CenterCheckPage } from '@/features/auth/NoCenterPage'
import { useAccountCheck } from '@/features/auth/use-login'
import { AccountMenu } from '@/frame/AccountMenu'
import { BareFrame } from '@/frame/BareFrame'
import { useSession } from '@/session/session'
import { Spinner } from '@/ui/Spinner'
import { StateBlock } from '@/ui/StateBlock'
import { useScreenShown } from '@/ui/use-screen-title'

/** 앱을 열거나 새로고침할 때의 확인. 실패해도 로그아웃시키지 않는다. */
export function EntryCheck() {
  const view = useSession((state) => state.view)
  const check = useAccountCheck()
  useScreenShown(check.failed)

  if ('target' in view && view.target === 'centers') {
    return <CenterCheckPage loginId={view.loginId} failed={view.phase === 'check-failed'} />
  }
  // 앱 관리자일 수도 있으므로 아이디도 역할도 아직 모른다.
  if (check.failed) return <AccountCheckFailed account={<AccountMenu />} busy={check.busy} onRetry={check.retry} />
  return <AccountChecking />
}

type FailedProps = { account: ReactNode; busy: boolean; onRetry: () => void }

/** 로그인한 계정을 확인하지 못했다. 누구인지 모르므로 담당 센터를 말하지 않는다. */
export function AccountCheckFailed({ account, busy, onRetry }: FailedProps) {
  return (
    <BareFrame account={account}>
      <StateBlock
        kind="error"
        title="계정 확인"
        lines={['로그인한 계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.']}
        busy={busy}
        onRetry={onRetry}
      />
    </BareFrame>
  )
}

export function AccountChecking() {
  return (
    <main className="grid min-h-dvh place-items-center text-gym-accent">
      <p role="status">
        <Spinner />
        <span className="sr-only">확인하는 중</span>
      </p>
    </main>
  )
}
