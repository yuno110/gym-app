import { createBrowserRouter } from 'react-router'
import { InitialPasswordPage } from '@/features/auth/InitialPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { onAccountChanged } from '@/session/refresh'
import { FirstPagePlaceholder } from './FirstPagePlaceholder'
import { SessionGate } from './SessionGate'

/** 라우트 표. 로그인 상태에 맞지 않는 주소는 SessionGate가 먼저 돌려보낸다. */
export const router = createBrowserRouter([
  {
    element: <SessionGate />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/initial-password', element: <InitialPasswordPage /> },
      { path: '*', element: <FirstPagePlaceholder /> },
    ],
  },
])

// 다른 탭의 로그인으로 계정이 바뀌면 어느 화면에 있었든 앞 계정의 주소에 머물지 않고 갈래부터 다시 한다.
onAccountChanged(() => void router.navigate('/', { replace: true }))
