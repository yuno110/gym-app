import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { SectionTitle } from './SectionTitle'

type Props = Omit<ComponentProps<'section'>, 'title' | 'className'> & {
  title: string
  /** 제목 바로 옆의 인원 */
  count?: ReactNode
  /** 제목 줄의 오른쪽. 버튼이면 아래 내용과 조금 떨어진다. */
  aside?: ReactNode
  /** 예약이나 명단처럼 줄이 이어지는 판. 휴대폰에서는 줄마다 카드라서 판의 바탕이 없다. */
  rows?: boolean
  headClassName?: string
}

/** 상세의 구역. 제목 줄이 있는 흰 판이다. */
export function Panel({ title, count, aside, rows, headClassName, children, ...props }: Props) {
  return (
    <section
      {...props}
      className={cn(
        'min-w-0 sm:rounded-gym-20 sm:bg-gym-surface sm:px-gym-24 sm:pt-gym-20 lg:max-xl:px-gym-20',
        rows ? 'sm:pb-gym-8' : 'max-sm:rounded-gym-20 max-sm:bg-gym-surface max-sm:p-gym-16 sm:pb-gym-24',
      )}
    >
      <div
        className={cn(
          'flex min-h-gym-touch-min flex-wrap items-center justify-between gap-x-gym-12 gap-y-gym-8 has-[a,button]:mb-gym-8',
          headClassName,
        )}
      >
        <div className="flex items-baseline gap-gym-8">
          <SectionTitle className="text-gym-heading-17 font-extrabold">{title}</SectionTitle>
          {count}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}
