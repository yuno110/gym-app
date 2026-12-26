import type { Ref } from 'react'
import { cn } from '@/lib/utils'
import { useDocumentTitle } from './use-document-title'

type Props = {
  /** useScreenTitle()이 준다. */
  ref: Ref<HTMLHeadingElement>
  id?: string
  className?: string
  /** 문서 제목에 쓸 이름. 제목의 글이 화면의 이름이 아닐 때만 준다. */
  name?: string
  children: string
}

/** 화면의 제목(h1). 글이 문서 제목도 되므로 회원이나 센터의 이름을 넣지 않는다. 상세의 제목은 DetailTitle이다. */
export function ScreenTitle({ ref, id, className, name, children }: Props) {
  useDocumentTitle(name ?? children)
  return (
    <h1 ref={ref} id={id} tabIndex={-1} className={cn('text-gym-heading-20 font-extrabold', className)}>
      {children}
    </h1>
  )
}
