import { Link } from 'react-router'
import type { MenuGroup } from './menu'
import { WaitingBadge } from './WaitingBadge'

/** PC의 아이콘 메뉴 */
export function Rail({ groups }: { groups: MenuGroup[] }) {
  return (
    <nav
      aria-label="메뉴"
      className="w-gym-rail-width shrink-0 overflow-y-auto border-r border-gym-line bg-gym-surface px-gym-8 py-gym-12 max-lg:hidden"
    >
      <ul className="flex flex-col gap-gym-4">
        {groups.map(({ name, icon: Icon, to, current, waiting }) => (
          <li key={name}>
            <Link
              to={to}
              aria-current={current ? 'page' : undefined}
              className="relative flex min-h-gym-row-min flex-col items-center justify-center gap-gym-4 rounded-gym-16 text-gym-small-13 leading-4.5 font-medium whitespace-nowrap text-gym-muted aria-[current]:bg-gym-accent-soft aria-[current]:font-bold aria-[current]:text-gym-accent-text"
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
