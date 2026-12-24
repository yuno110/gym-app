import { Link } from 'react-router'
import type { Menu } from './menu'
import { WaitingBadge } from './WaitingBadge'

/** 휴대폰의 하단 탭. DetailBack이 hideTabs를 주면 숨는다. */
export function TabBar({ tabs }: Pick<Menu, 'tabs'>) {
  return (
    <nav
      aria-label="하단 메뉴"
      className="sticky bottom-0 z-20 shrink-0 border-t border-gym-line bg-gym-surface px-gym-12 pt-gym-8 pb-[max(var(--gym-space-12),env(safe-area-inset-bottom))] group-has-data-hide-tabs/frame:hidden sm:hidden"
    >
      <ul className="flex gap-gym-4">
        {tabs.map(({ name, icon: Icon, to, current, waiting }) => (
          <li key={to} className="min-w-0 flex-1">
            <Link
              to={to}
              aria-current={current ? 'page' : undefined}
              className="relative flex min-h-14 flex-col items-center justify-center gap-gym-4 rounded-gym-16 text-gym-caption-12 font-medium whitespace-nowrap text-gym-muted aria-[current]:bg-gym-accent-soft aria-[current]:font-bold aria-[current]:text-gym-accent-text"
            >
              <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon" />
              {name}
              <WaitingBadge count={waiting} onIcon />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
