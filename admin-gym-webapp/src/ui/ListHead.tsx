import type { ReactNode, Ref } from 'react'
import { ScreenTitle } from './ScreenTitle'

type Props = {
  titleId: string
  titleRef: Ref<HTMLHeadingElement>
  title: string
  /** 보이는 건수. 아직 모르면 비운다. */
  count?: string
  /** 제목 오른쪽의 버튼 */
  actions: ReactNode
  /** 검색 칸과 다시 읽기 실패의 안내 */
  children: ReactNode
}

/** SplitView의 목록 머리 */
export function ListHead({ titleId, titleRef, title, count, actions, children }: Props) {
  return (
    <div className="flex flex-col gap-gym-12 max-sm:mb-gym-12 sm:border-b sm:border-gym-line sm:px-gym-20 sm:py-gym-16">
      <div className="flex min-h-gym-touch-min items-center justify-between gap-gym-8">
        <div className="flex items-baseline gap-gym-8 pt-gym-2">
          <ScreenTitle id={titleId} ref={titleRef}>
            {title}
          </ScreenTitle>
          {/* 검색해 건수가 바뀌면 읽힌다. */}
          <span aria-live="polite" className="text-gym-muted">
            {count}
          </span>
        </div>
        <div className="flex gap-gym-8">{actions}</div>
      </div>
      {children}
    </div>
  )
}
