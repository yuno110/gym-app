import { useLayoutEffect, useRef } from 'react'
import { afterPaint } from '@/lib/after-paint'
import { isOpeningPress } from './opening-press'

/**
 * 지금의 누름이 앞 화면의 버튼을 이어 누른 것인지 묻는 함수를 준다. 창(DialogFrame)이 나올 때와 같은 규칙이다.
 * 확인창 없이 바로 보내거나 버리는 버튼이 쓴다. 누르기나 폼의 제출을 처리하는 동안 부른다.
 * of는 그 버튼이 다루는 것이다. 바뀌면 새로 드러난 버튼으로 본다.
 */
export function useOpeningPress(of: unknown) {
  /** 버튼이 화면에 나온 때. 보고 누른 것을 한 번 받은 뒤에는 null이고 더 가르지 않는다. */
  const shownAt = useRef<number | null>(Infinity)
  useLayoutEffect(() => {
    shownAt.current = Infinity
    return afterPaint(() => (shownAt.current = performance.now()))
  }, [of])
  return () => {
    if (shownAt.current === null) return false
    if (isOpeningPress(shownAt.current)) return true
    shownAt.current = null
    return false
  }
}
