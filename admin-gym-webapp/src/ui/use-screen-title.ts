import { useEffect, useRef, useState } from 'react'

let shownBefore = false

/**
 * 화면이 바뀌면 제목으로 초점을 옮긴다. 제목에 ref와 tabIndex={-1}을 준다.
 * 앱을 열고 처음 보이는 화면에서는 옮기지 않는다. 처음부터 초점을 다른 곳에 두는 화면은 false를 넘긴다.
 */
export function useScreenTitle(focusTitle = true) {
  const ref = useRef<HTMLHeadingElement>(null)
  const [isFirst] = useState(() => !shownBefore)
  useEffect(() => {
    shownBefore = true
    if (focusTitle && !isFirst) ref.current?.focus()
  }, [focusTitle, isFirst])
  return ref
}

/** 제목(h1)이 없는 화면이 보였다고 적는다. 그다음 화면은 처음 보이는 화면이 아니므로 제목이 초점을 받는다. */
export function useScreenShown(shown: boolean) {
  useEffect(() => {
    if (shown) shownBefore = true
  }, [shown])
}

/** 앞 화면을 대신해 나타났는데 초점이 어디에도 없으면 부른다. 제목에 초점을 둔 화면에서는 부르지 않는다. */
export function useReplacedScreen(onLostFocus: () => void) {
  const [replaced] = useState(() => shownBefore)
  useEffect(() => {
    if (replaced && document.activeElement === document.body) onLostFocus()
  }, [replaced, onLostFocus])
}
