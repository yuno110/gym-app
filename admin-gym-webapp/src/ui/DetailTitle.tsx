import { useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { cn } from '@/lib/utils'
import { TitleLevel } from './title-level'

type Props = {
  /** useScreenTitle()이 준다. */
  ref: RefObject<HTMLHeadingElement | null>
  className?: string
  children: ReactNode
}

/** 상세의 제목. 목록 옆에 있으면 h2, 상세만 보이는 좁은 화면에서는 h1이다. */
export function DetailTitle({ ref, className, children }: Props) {
  const Tag = useContext(TitleLevel) === 1 ? 'h1' : 'h2'
  const hadFocus = useRef(false)
  // 폭이 바뀌어 단계가 달라지면 태그가 새로 그려진다. 받아 둔 초점을 잃지 않게 한다.
  useLayoutEffect(() => {
    if (hadFocus.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true })
  }, [Tag, ref])
  return (
    <Tag
      ref={ref}
      tabIndex={-1}
      onFocus={() => void (hadFocus.current = true)}
      onBlur={() => void (hadFocus.current = false)}
      className={cn('text-gym-heading-20 font-extrabold sm:text-gym-title-26', className)}
    >
      {children}
    </Tag>
  )
}
