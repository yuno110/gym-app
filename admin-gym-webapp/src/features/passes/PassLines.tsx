import type { ReactNode } from 'react'

/** 수강권 상세의 홀딩, 사용 이력, 예약이 함께 쓰는 줄 */
export function Lines({ children }: { children: ReactNode }) {
  return <ul>{children}</ul>
}

type LineProps = {
  children: ReactNode
  /** 아래의 작은 글 */
  sub?: string
  /** 오른쪽의 상태나 증감 */
  side: ReactNode
}

export function Line({ children, sub, side }: LineProps) {
  return (
    <li className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-gym-16 gap-y-gym-2 border-t border-gym-line py-gym-10">
      <div>
        <p>{children}</p>
        {sub && <p className="text-gym-small-13 text-gym-muted">{sub}</p>}
      </div>
      {side}
    </li>
  )
}

export function Nothing({ children }: { children: string }) {
  return <p className="text-gym-muted max-sm:pt-gym-8 sm:py-gym-12">{children}</p>
}
