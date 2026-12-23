import { Outlet, useParams } from 'react-router'
import { allows, type Need } from '@/access/permissions'
import { useCenterScope } from '@/access/scope'
import { useSession } from '@/session/session'
import { DeniedPage } from './DeniedPage'

// 셋 다 막으면 화면을 아예 그리지 않는다. 그래서 막힌 화면의 조회는 하나도 나가지 않는다.
// 로그인 전과 임시 비밀번호는 SessionGate가 먼저 막는다.

/** 앱 관리자만 */
export function PlatformGuard() {
  const isAppAdmin = useSession(({ view }) => view.phase === 'ready' && view.isAppAdmin)
  return isAppAdmin ? <Outlet /> : <DeniedPage />
}

/** 주소의 센터가 직원의 소속이거나 앱 관리자가 고른 센터일 때만. 아래 화면에는 늘 useCenterScope()가 있다. */
export function CenterGuard() {
  const { centerId } = useParams()
  return useCenterScope()?.centerId === centerId ? <Outlet /> : <DeniedPage />
}

/** 이 업무를 맡은 사람만. CenterGuard 안에 둔다. */
export function NeedGuard({ needs }: { needs: Need[] }) {
  const center = useCenterScope()
  return center && allows(center, ...needs) ? <Outlet /> : <DeniedPage />
}
