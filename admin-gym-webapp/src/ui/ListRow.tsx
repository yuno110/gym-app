import type { ComponentProps } from 'react'
import { Link, type LinkProps } from 'react-router'
import { cn } from '@/lib/utils'

type RowProps = ComponentProps<'li'> & {
  /** 옆에 상세가 열려 있는 줄 */
  current: boolean
}

/** 누르면 상세가 열리는 목록의 한 줄. 휴대폰에서는 카드, 600px부터는 구분선이 있는 줄이다. 안에 RowLink를 하나 둔다. */
export function ListRow({ current, className, ...props }: RowProps) {
  return (
    <li
      {...props}
      className={cn(
        'relative min-h-gym-row-min bg-gym-surface py-gym-10 max-sm:rounded-gym-16 max-sm:pr-gym-12 max-sm:pl-gym-16 sm:border-b sm:border-gym-line sm:px-gym-20',
        // 같은 색의 표시가 줄의 바탕에 묻히지 않게 희게 한다.
        current && 'lg:bg-gym-accent-soft lg:**:data-[chip=accent]:bg-gym-surface',
        className,
      )}
    />
  )
}

/** 줄의 링크. 줄 어디를 눌러도 열린다. */
export function RowLink({ current, className, ...props }: LinkProps & { current: boolean }) {
  return (
    <Link
      {...props}
      aria-current={current ? 'true' : undefined}
      className={cn(
        // 초점 윤곽선은 글자 대신 줄 전체에 그린다.
        'outline-none! after:absolute after:inset-0 max-sm:after:rounded-gym-16 focus-visible:after:outline-(length:--gym-focus-width) focus-visible:after:-outline-offset-3 focus-visible:after:outline-gym-focus',
        className,
      )}
    />
  )
}
