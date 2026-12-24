import { Link } from 'react-router'
import type { MenuGroup, MenuLink } from './menu'
import { WaitingBadge } from './WaitingBadge'

type Props = {
  groups: MenuGroup[]
  /** 항목을 눌러 옮겨 갈 때 */
  onPick?: (link: MenuLink) => void
}

/** 묶음마다 제목을 둔 메뉴 목록. 태블릿의 옆 메뉴와 휴대폰의 전체 화면이 함께 쓴다. */
export function AllMenu({ groups, onPick }: Props) {
  return (
    <nav aria-label="전체 메뉴" className="flex flex-col gap-gym-12">
      {groups.map(({ name, icon: Icon, items }) => (
        <section key={name}>
          <h2 className="flex items-center gap-gym-8 px-gym-12 py-gym-8 text-gym-label-14 font-bold text-gym-muted">
            <Icon aria-hidden="true" strokeWidth={1.8} className="size-gym-icon-20" />
            {name}
          </h2>
          <ul>
            {items.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  aria-current={link.current ? 'page' : undefined}
                  onClick={() => onPick?.(link)}
                  className="flex min-h-12 items-center justify-between gap-gym-8 rounded-(--gym-space-12) px-gym-12 pt-gym-2 font-semibold aria-[current]:bg-gym-accent-soft aria-[current]:text-gym-accent-text"
                >
                  {link.name}
                  <WaitingBadge count={link.waiting} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
