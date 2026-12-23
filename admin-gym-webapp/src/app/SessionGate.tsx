import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { LogoutErrorPage } from '@/features/auth/LogoutErrorPage'
import { entryPath } from '@/session/entry'
import { onAccountChanged } from '@/session/refresh'
import { useSession } from '@/session/session'
import { EntryCheck } from './EntryCheck'

const LOGIN = '/login'
const INITIAL_PASSWORD = '/initial-password'
const NO_CENTER = '/no-center'

/** 로그인을 마친 사람이 머물 화면이 아닌 주소. 갈래가 정한 첫 화면으로 간다. */
const ENTRANCES = ['/', LOGIN, INITIAL_PASSWORD, NO_CENTER]

/** 세션 상태에 맞는 화면만 연다. 모든 주소가 이것을 거친다. */
export function SessionGate() {
  const view = useSession((state) => state.view)
  const { pathname } = useLocation()
  const navigate = useNavigate()

  // 다른 탭의 로그인으로 계정이 바뀌면 어느 화면에 있었든 앞 계정의 주소에 머물지 않고 갈래부터 다시 한다.
  useEffect(() => onAccountChanged(() => void navigate('/', { replace: true })), [navigate])

  switch (view.phase) {
    case 'signed-out':
      return pathname === LOGIN ? <Outlet /> : <Navigate to={LOGIN} replace />
    case 'restricted':
      return pathname === INITIAL_PASSWORD ? <Outlet /> : <Navigate to={INITIAL_PASSWORD} replace />
    case 'logout-failed':
      return <LogoutErrorPage />
    case 'ready': {
      // 새로고침은 보던 주소를 유지한다. 들어갈 센터가 없으면 어느 주소에서나 담당 센터 안내만 보인다.
      const home = entryPath(view)
      const leaving = home === NO_CENTER ? pathname !== NO_CENTER : ENTRANCES.includes(pathname)
      return leaving && home ? <Navigate to={home} replace /> : <Outlet />
    }
    case 'starting':
      return <EntryCheck />
    case 'checking':
    case 'check-failed':
      // 로그인 직후에는 로그인 화면이 확인하는 중과 실패를 이어서 보인다.
      return view.origin === 'login' && pathname === LOGIN ? <Outlet /> : <EntryCheck />
  }
}
