import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { afterPaint } from '@/lib/after-paint'
import { ActionButton } from '@/ui/ActionButton'
import { isOpeningPress } from '@/ui/opening-press'

type Props = Pick<ComponentProps<typeof ActionButton>, 'tone' | 'children'> & {
  /** 버릴 글. 바뀌면 새로 드러난 버튼으로 본다. */
  of: object
  onDrop: () => void
}

/**
 * 맡아 둔 글을 묻지 않고 버리는 버튼. 앞 화면의 버튼과 같은 자리에 올 수 있다.
 * 앞의 것을 두 번 누른 것이 글을 지우지 않게, 창이 나올 때와 같은 규칙으로 이어 누른 것을 받지 않는다.
 */
export function DropButton({ of, onDrop, ...props }: Props) {
  const shownAt = useRef(Infinity)
  useLayoutEffect(() => {
    shownAt.current = Infinity
    return afterPaint(() => (shownAt.current = performance.now()))
  }, [of])
  return <ActionButton {...props} onClick={() => !isOpeningPress(shownAt.current) && onDrop()} />
}
