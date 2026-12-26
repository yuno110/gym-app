import { useLocation, useMatch, useMatches } from 'react-router'
import { allows, type Need } from '@/access/permissions'
import { useCenterScope, type CenterScope } from '@/access/scope'
import { centerMenu, platformMenu, type Menu } from './menu'
import { usePendingCount } from './pending-count'

/** 라우트 표(routes.tsx)의 줄에 handle로 붙이는 것. 볼 수 없는 화면인지 메뉴가 안다. */
export type ScreenHandle = {
  /** 이 권한이 모두 있어야 열린다. NeedGuard와 같은 값이다. */
  needs?: Need[]
  /** 없는 주소라 누구에게나 볼 수 없는 화면이다. */
  unknown?: true
}

/** 지금 화면 틀이 보일 센터와 메뉴. 센터 밖에 있는 앱 관리자면 center가 없다. */
export function useMenu(): { center: CenterScope | null; menu: Menu } {
  const scope = useCenterScope()
  const { pathname } = useLocation()
  const matches = useMatches()
  const centerId = useMatch('/centers/:centerId/*')?.params.centerId
  // 직원은 어느 주소에서나 자기 센터의 메뉴다. 앱 관리자는 고른 센터의 주소에 있을 때와,
  // 계정 메뉴로 어디서나 여는 내 계정의 화면(/account/…)에 있을 때 센터의 메뉴다.
  const center = scope && (!scope.byAppAdmin || scope.centerId === centerId || pathname.startsWith('/account/')) ? scope : null
  const waiting = usePendingCount(center)
  // 볼 수 없는 화면은 그 업무 안에 있는 것이 아니므로 지금 메뉴가 없다.
  const isDenied = matches.some(({ handle }) => {
    const { needs, unknown } = (handle ?? {}) as ScreenHandle
    return unknown || (needs && !(scope && allows(scope, ...needs)))
  })
  const here = isDenied ? null : pathname
  return { center, menu: center ? centerMenu(center, here, waiting) : platformMenu(here) }
}
