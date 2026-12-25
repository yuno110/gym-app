import { useLocation, useMatch } from 'react-router'
import { useCenterScope, type CenterScope } from '@/access/scope'
import { centerMenu, platformMenu, type Menu } from './menu'
import { usePendingCount } from './pending-count'

/** 지금 화면 틀이 보일 센터와 메뉴. 센터 밖에 있는 앱 관리자면 center가 없다. */
export function useMenu(): { center: CenterScope | null; menu: Menu } {
  const scope = useCenterScope()
  const { pathname } = useLocation()
  const centerId = useMatch('/centers/:centerId/*')?.params.centerId
  // 직원은 어느 주소에서나 자기 센터의 메뉴다. 앱 관리자는 고른 센터의 주소에 있을 때와,
  // 계정 메뉴로 어디서나 여는 내 계정의 화면(/account/…)에 있을 때 센터의 메뉴다.
  const center = scope && (!scope.byAppAdmin || scope.centerId === centerId || pathname.startsWith('/account/')) ? scope : null
  const waiting = usePendingCount(center)
  return { center, menu: center ? centerMenu(center, pathname, waiting) : platformMenu(pathname) }
}
