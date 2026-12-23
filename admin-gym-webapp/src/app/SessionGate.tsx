import { useEffect, useRef } from 'react'
import { Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router'
import { allows } from '@/access/permissions'
import { useCenterScope } from '@/access/scope'
import { LogoutErrorPage } from '@/features/auth/LogoutErrorPage'
import { entryPath } from '@/session/entry'
import { onEntryRestart, type ReturnTo } from '@/session/refresh'
import { useSession } from '@/session/session'
import { showToast } from '@/ui/show-toast'
import { EntryCheck } from './EntryCheck'

const LOGIN = '/login'
const INITIAL_PASSWORD = '/initial-password'
const NO_CENTER = '/no-center'

/** 세션 상태에 맞는 화면만 연다. 모든 주소가 이것을 거친다. */
export function SessionGate() {
  const view = useSession((state) => state.view)
  const center = useCenterScope()
  const navigate = useNavigate()
  const state = useLocation().state as ReturnTo | null
  // 글자로 견주지 않는다. 라우터는 끝의 /와 대소문자가 달라도 같은 화면을 연다.
  const atRoot = useMatch('/') !== null
  const atLogin = useMatch(LOGIN) !== null
  const atInitialPassword = useMatch(INITIAL_PASSWORD) !== null
  const atNoCenter = useMatch(NO_CENTER) !== null

  // 다시 확인한 뒤에도 볼 수 있을 때만 첫 화면 대신 그 화면을 열고 까닭을 알린다.
  const returnTo = atRoot && state && center && allows(center, state.need) ? state : null
  const returnPath = returnTo && `/centers/${center?.centerId}/${returnTo.path}`
  const notice = returnTo?.notice
  const hideNotice = useRef<() => void>(undefined)
  useEffect(() => {
    if (notice) hideNotice.current = showToast(notice)
  }, [notice])

  // 다른 탭의 로그인으로 계정이 바뀌거나 조회가 거절되면 어느 화면에 있었든 그 주소에 머물지 않고 갈래부터 다시 한다.
  // 확인한 뒤 갈 화면은 / 주소의 state에 둔다. 그 화면으로 바꿔 가면 함께 사라진다.
  useEffect(
    () =>
      onEntryRestart((returnTo) => {
        // 돌아온 화면도 거절돼 다시 떠나면 앞의 알림은 틀린 말이 된다.
        hideNotice.current?.()
        void navigate('/', { replace: true, state: returnTo })
      }),
    [navigate],
  )

  switch (view.phase) {
    case 'signed-out':
      return atLogin ? <Outlet /> : <Navigate to={LOGIN} replace />
    case 'restricted':
      return atInitialPassword ? <Outlet /> : <Navigate to={INITIAL_PASSWORD} replace />
    case 'logout-failed':
      return <LogoutErrorPage />
    case 'ready': {
      // 새로고침은 보던 주소를 유지한다. 들어갈 센터가 없으면 어느 주소에서나 담당 센터 안내만 보인다.
      const home = entryPath(view)
      // 센터가 있거나 앱 관리자면 로그인 전후의 네 주소에 머물지 않는다.
      const leaving = home === NO_CENTER ? !atNoCenter : atRoot || atLogin || atInitialPassword || atNoCenter
      if (!leaving || !home) return <Outlet />
      return <Navigate to={returnPath ?? home} replace />
    }
    case 'starting':
      return <EntryCheck />
    case 'checking':
    case 'check-failed':
      // 로그인 직후에는 로그인 화면이 확인하는 중과 실패를 이어서 보인다.
      return view.origin === 'login' && atLogin ? <Outlet /> : <EntryCheck />
  }
}
