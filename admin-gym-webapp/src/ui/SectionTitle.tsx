import { useContext, type ComponentProps } from 'react'
import { TitleLevel } from './title-level'

type Props = ComponentProps<'h2'> & {
  /** 구역 안의 작은 제목 */
  inner?: boolean
}

/** 구역의 제목. 화면이나 상세의 제목 바로 아래 단계다. */
export function SectionTitle({ inner, ...props }: Props) {
  const Tag = `h${useContext(TitleLevel) + (inner ? 2 : 1)}` as 'h2' | 'h3' | 'h4'
  return <Tag {...props} />
}
