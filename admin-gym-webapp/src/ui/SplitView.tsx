import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useWidth } from '@/lib/use-width'
import { cn } from '@/lib/utils'
import { TitleLevel } from './title-level'
import { useDocumentTitle } from './use-document-title'

type Props = {
  /** 목록 제목(ListHead)의 id. 목록 자리를 이 이름으로 읽는다. */
  titleId: string
  /** 상세 자리를 읽어 주는 이름. 상세가 열리면 문서 제목도 되므로 회원이나 센터의 이름을 넣지 않는다. */
  detailLabel: string
  /** 주소가 상세인지. 1024px보다 좁으면 이것에 따라 목록과 상세 가운데 하나만 보인다. */
  detailOpen: boolean
  list: ReactNode
  detail: ReactNode
}

/**
 * 목록과 상세의 폭별 배치. 1024px부터 나란히 두고 따로 스크롤한다. 그보다 좁으면 하나씩 보인다.
 * 목록 화면과 상세 화면의 주소가 모두 이것을 그리고, 상세의 주소에서만 detailOpen을 준다.
 * 상세에서 돌아오면 목록의 상태와 스크롤 자리가 남아 있고, 사라진 초점은 목록 제목이 받는다.
 */
export function SplitView({ titleId, detailLabel, detailOpen, list, detail }: Props) {
  useListPlace(titleId, detailOpen)
  // 목록만 보일 때의 이름은 ListHead가 준다.
  useDocumentTitle(detailOpen ? detailLabel : null)
  const isBeside = useWidth('lg')
  return (
    <div className="flex min-w-0 flex-1 lg:min-h-0">
      <section
        aria-labelledby={titleId}
        className={cn(
          'min-w-0 flex-1 max-sm:px-gym-16 max-sm:pt-gym-12 max-sm:pb-gym-20 sm:bg-gym-surface',
          'lg:w-90 lg:flex-none lg:overflow-y-auto lg:border-r lg:border-gym-line xl:w-gym-list-width',
          // 휴대폰의 아래쪽 버튼 줄을 목록이 짧아도 화면 아래에 둔다.
          detailOpen ? 'max-lg:hidden' : 'max-sm:has-data-bottom-bar:flex max-sm:has-data-bottom-bar:flex-col',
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
        <TitleLevel value={isBeside ? 2 : 1}>{detail}</TitleLevel>
      </section>
    </div>
  )
}

/** 1024px보다 좁으면 목록과 상세가 문서의 스크롤 하나를 함께 쓴다. 상세는 맨 위에서 열고, 목록은 보던 자리로 되돌린다. */
function useListPlace(titleId: string, detailOpen: boolean) {
  const listTop = useRef(0)
  const wasOpen = useRef(detailOpen)
  useLayoutEffect(() => {
    const changed = wasOpen.current !== detailOpen
    wasOpen.current = detailOpen
    if (detailOpen) {
      if (changed) window.scrollTo(0, 0)
      return
    }
    if (changed) {
      window.scrollTo(0, listTop.current)
      const focused = document.activeElement
      if (!focused || focused === document.body || !focused.checkVisibility()) {
        document.getElementById(titleId)?.focus({ preventScroll: true })
      }
    }
    // 상세가 열린 뒤에는 이미 자리가 바뀌어 있다. 목록이 보이는 동안 적어 둔다.
    const keep = () => void (listTop.current = window.scrollY)
    window.addEventListener('scroll', keep, { passive: true })
    return () => window.removeEventListener('scroll', keep)
  }, [titleId, detailOpen])
}
