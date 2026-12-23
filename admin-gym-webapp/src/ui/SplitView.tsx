import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Props = {
  /** 목록 제목(ListHead)의 id. 목록 자리를 이 이름으로 읽는다. */
  titleId: string
  /** 상세 자리를 읽어 주는 이름 */
  detailLabel: string
  /** 주소가 상세인지. 1024px보다 좁으면 이것에 따라 목록과 상세 가운데 하나만 보인다. */
  detailOpen: boolean
  list: ReactNode
  detail: ReactNode
}

/**
 * 목록과 상세의 폭별 배치. 1024px부터 나란히 두고 따로 스크롤한다. 그보다 좁으면 하나씩 보인다.
 * 목록 화면과 상세 화면의 주소가 모두 이것을 그리고, 상세의 주소에서만 detailOpen을 준다.
 */
export function SplitView({ titleId, detailLabel, detailOpen, list, detail }: Props) {
  return (
    <div className="flex min-w-0 flex-1 lg:min-h-0">
      <section
        aria-labelledby={titleId}
        className={cn(
          'min-w-0 flex-1 max-sm:px-gym-16 max-sm:pt-gym-12 max-sm:pb-gym-20 sm:bg-gym-surface',
          'lg:w-90 lg:flex-none lg:overflow-y-auto lg:border-r lg:border-gym-line xl:w-gym-list-width',
          detailOpen && 'max-lg:hidden',
        )}
      >
        {list}
      </section>
      <section
        aria-label={detailLabel}
        className={cn(
          'flex min-w-0 flex-1 flex-col gap-gym-12 px-gym-16 pt-gym-12 pb-gym-20 sm:gap-gym-20 sm:px-gym-20 sm:py-gym-24 lg:overflow-y-auto lg:p-gym-20 xl:p-gym-32',
          !detailOpen && 'max-lg:hidden',
        )}
      >
        {detail}
      </section>
    </div>
  )
}
