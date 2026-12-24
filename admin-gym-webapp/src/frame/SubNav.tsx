import { Link } from 'react-router'
import type { MenuGroup } from './menu'
import { WaitingBadge } from './WaitingBadge'

/** 상단 바 아래의 하위 메뉴 한 줄. PC와 태블릿에만 있다. */
export function SubNav({ group }: { group: MenuGroup }) {
  return (
    <nav
      aria-label={`${group.name} 하위 메뉴`}
      className="min-h-gym-topbar-height shrink-0 border-b border-gym-line bg-gym-surface px-gym-20 py-gym-8 max-sm:hidden"
    >
      <ul className="flex flex-wrap gap-gym-4">
        {group.items.map(({ name, to, current, waiting }) => (
          <li key={to}>
            <Link
              to={to}
              aria-current={current ? 'page' : undefined}
              className="flex min-h-gym-touch-min items-center gap-gym-6 rounded-gym-full px-gym-16 pt-gym-2 font-medium whitespace-nowrap aria-[current]:bg-gym-accent-soft aria-[current]:font-bold aria-[current]:text-gym-accent-text"
            >
              {name}
              <WaitingBadge count={waiting} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
