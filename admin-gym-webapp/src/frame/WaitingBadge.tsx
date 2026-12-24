import { cn } from '@/lib/utils'

/** 메뉴 옆의 처리 대기 건수. 없으면 그리지 않는다. onIcon이면 아이콘의 오른쪽 위에 얹는다. */
export function WaitingBadge({ count, onIcon }: { count?: number; onIcon?: boolean }) {
  if (!count) return null
  return (
    <span
      role="img"
      aria-label={`처리 대기 ${count}건`}
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-gym-full bg-gym-warn px-gym-6 pt-px text-gym-caption-12 font-bold text-gym-on-warn',
        onIcon && 'absolute top-gym-4 left-[calc(50%+var(--gym-space-6))]',
      )}
    >
      {count}
    </span>
  )
}
