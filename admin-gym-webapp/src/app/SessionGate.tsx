import { Navigate, Outlet, useLocation } from 'react-router'
import { AccountCheckStep } from '@/features/auth/AccountCheckStep'
import { LogoutErrorPage } from '@/features/auth/LogoutErrorPage'
import { useAccountCheck } from '@/features/auth/use-login'
import { entryPath } from '@/session/entry'
import { useSession } from '@/session/session'
import { Spinner } from '@/ui/Spinner'

const LOGIN = '/login'
const INITIAL_PASSWORD = '/initial-password'

/** 세션 상태에 맞는 화면만 연다. 모든 주소가 이것을 거친다. */
export function SessionGate() {
  const view = useSession((state) => state.view)
  const { pathname } = useLocation()

  switch (view.phase) {
    case 'signed-out':
      return pathname === LOGIN ? <Outlet /> : <Navigate to={LOGIN} replace />
    case 'restricted':
      return pathname === INITIAL_PASSWORD ? <Outlet /> : <Navigate to={INITIAL_PASSWORD} replace />
    case 'logout-failed':
      return <LogoutErrorPage />
    case 'ready': {
      // 새로고침은 보던 주소를 유지한다. 로그인을 마쳤거나 앱의 첫 주소면 갈래가 정한 첫 화면으로 간다.
      const home = entryPath(view)
      const entering = pathname === '/' || pathname === LOGIN || pathname === INITIAL_PASSWORD
      return entering && home ? <Navigate to={home} replace /> : <Outlet />
    }
    case 'starting':
      return <EntryCheck />
    case 'checking':
    case 'check-failed':
      // 로그인 직후에는 로그인 화면이 확인하는 중과 실패를 이어서 보인다.
      return view.origin === 'login' && pathname === LOGIN ? <Outlet /> : <EntryCheck />
  }
}

/**
 * 앱이 열릴 때의 확인. 실패해도 로그아웃시키지 않는다.
 * 실패 화면은 로그인의 것을 임시로 쓰고, 작업 1-4가 소속 확인 화면과 함께 만든다.
 */
function EntryCheck() {
  const check = useAccountCheck()
  if (check.failed) return <AccountCheckStep busy={check.busy} onRetry={check.retry} />
  return (
    <main className="grid min-h-dvh place-items-center text-gym-accent">
      <p role="status">
        <Spinner />
        <span className="sr-only">확인하는 중</span>
      </p>
    </main>
  )
}
