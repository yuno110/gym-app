import type { ReactNode } from 'react'

/** 창에서 짧은 안내를 점으로 나열한다. 안에 Bullet을 둔다. */
export function BulletList({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col gap-gym-6">{children}</ul>
}

export function Bullet({ children }: { children: string }) {
  return (
    <li className="relative pl-3.5 before:absolute before:top-2.25 before:left-gym-2 before:size-gym-4 before:rounded-gym-full before:bg-gym-muted">
      {children}
    </li>
  )
}
