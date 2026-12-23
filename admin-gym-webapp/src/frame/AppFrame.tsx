import { CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Outlet } from 'react-router'
import type { CenterScope } from '@/access/scope'
import { cn } from '@/lib/utils'
import { useSession } from '@/session/session'
import { Toast } from '@/ui/Toast'
import { AccountMenu } from './AccountMenu'
import { CenterSwitch } from './CenterSwitch'
import { contentProps } from './content'
import { Drawer } from './Drawer'
import { Rail } from './Rail'
import { SubNav } from './SubNav'
import { TabBar } from './TabBar'
import { TopBar, TopBarName } from './TopBar'
import { useMenu } from './use-menu'

/**
 * 로그인한 뒤의 화면 틀. 화면은 Outlet 자리에 그린다.
 * 폭마다 메뉴가 하나씩 보인다: 휴대폰은 하단 탭, 태블릿은 옆 메뉴, PC는 아이콘 메뉴.
 */
export function AppFrame() {
  const view = useSession((state) => state.view)
  const { center, menu } = useMenu()
  if (view.phase !== 'ready') return null

  const { loginId, isAppAdmin } = view
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <TopBar
        menuButton={<Drawer groups={menu.groups} />}
        where={isAppAdmin ? <AppAdminMode center={center} /> : center && <TopBarName>{center.centerName}</TopBarName>}
        account={<AccountMenu loginId={loginId} isAppAdmin={isAppAdmin} />}
      />
      {!isAppAdmin && center?.centerStatus === 'suspended' && (
        <p className="flex shrink-0 items-center gap-gym-8 bg-gym-warn-soft px-gym-20 py-gym-10 text-gym-label-14 font-bold">
          <CircleAlert aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20 shrink-0 text-gym-warn" />
          센터 정지 중에는 조회만 할 수 있어요
        </p>
      )}
      <div className="flex flex-1 lg:min-h-0">
        <Rail groups={menu.groups} />
        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
          {menu.subMenu && <SubNav group={menu.subMenu} />}
          <main {...contentProps} className="flex flex-1 lg:min-h-0">
            <Outlet />
          </main>
        </div>
      </div>
      <TabBar tabs={menu.tabs} />
      <Toast />
    </div>
  )
}

/** 앱 관리자에게는 모드와 대상 센터를 늘 보인다. */
function AppAdminMode({ center }: { center: CenterScope | null }) {
  return (
    <>
      <Chip className="bg-gym-accent text-gym-on-accent">앱 관리자 모드</Chip>
      {center ? (
        <CenterSwitch centerName={center.centerName} />
      ) : (
        <p className="text-gym-body-15 text-gym-muted max-sm:text-gym-label-14">들어간 센터가 없어요</p>
      )}
      {center?.centerStatus === 'suspended' && <Chip className="bg-gym-warn-soft text-gym-warn">정지</Chip>}
    </>
  )
}

function Chip({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex min-h-6 shrink-0 items-center rounded-gym-full px-gym-10 pt-gym-2 text-gym-small-13 leading-4.5 font-bold whitespace-nowrap',
        className,
      )}
    >
      {children}
    </span>
  )
}
