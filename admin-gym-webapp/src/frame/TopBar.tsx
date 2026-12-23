import type { ReactNode } from 'react'
import { SkipLink } from './SkipLink'

type Props = {
  /** 태블릿의 메뉴 버튼 */
  menuButton?: ReactNode
  /** 왼쪽의 소속. 센터 이름이나 앱 관리자 모드 */
  where: ReactNode
  /** 오른쪽의 계정 */
  account: ReactNode
}

/** 상단 바. "본문으로 건너뛰기"가 앞에 붙는다. 본문의 main에는 contentProps를 준다. */
export function TopBar({ menuButton, where, account }: Props) {
  return (
    <>
      <SkipLink />
      <header className="sticky top-0 z-20 flex min-h-gym-topbar-height shrink-0 items-center gap-gym-8 border-b border-gym-line bg-gym-surface py-gym-8 pr-gym-8 pl-gym-16 sm:py-0 sm:pr-gym-16 sm:pl-gym-20">
        {menuButton}
        <div className="flex min-w-0 flex-1 items-center gap-x-gym-12 gap-y-gym-4 text-gym-label-14 max-sm:flex-wrap max-sm:has-[button]:gap-x-gym-8 max-sm:has-[button]:gap-y-0 sm:text-gym-body-16">
          {where}
        </div>
        {account}
      </header>
    </>
  )
}

/** 상단 바에 글로만 보이는 소속 */
export function TopBarName({ children }: { children: string }) {
  return <p className="pt-gym-2 font-bold text-balance">{children}</p>
}
