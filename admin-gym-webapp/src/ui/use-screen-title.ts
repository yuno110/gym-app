import { useEffect, useRef, useState } from 'react'

let shownBefore = false
/** 가장 나중에 나온 화면이나 상세의 제목 */
let latest: HTMLElement | null = null

/**
 * 화면이 바뀌면 제목으로 초점을 옮긴다. 제목에 ref와 tabIndex={-1}을 준다.
 * 앱을 열고 처음 보이는 화면에서는 옮기지 않는다. 처음부터 초점을 다른 곳에 두는 화면은 false를 넘긴다.
 * 목록과 상세를 함께 그리는 화면은 상세일 때 false를 넘긴다. 목록으로 돌아와 true가 되면 제목이 초점을 받는다.
 */
export function useScreenTitle(focusTitle = true) {
  const ref = useRef<HTMLHeadingElement>(null)
  const [isFirst] = useState(() => !shownBefore)
  const before = useRef(focusTitle)
  useEffect(() => {
    // 열린 채로 값이 바뀌었으면 화면이 바뀐 것이다. 앱을 열고 처음 보인 화면이었어도 이제는 옮긴다.
    const isBack = before.current !== focusTitle
    before.current = focusTitle
    shownBefore = true
    latest = ref.current
    // 돌아온 목록은 보던 자리에 그대로 있어야 한다.
    if (focusTitle && (isBack || !isFirst)) ref.current?.focus({ preventScroll: isBack })
  }, [focusTitle, isFirst])
  return ref
}

/** 보던 화면의 제목에 초점을 둔다. 그 제목이 이미 없으면 false다. */
export function focusLatestTitle(): boolean {
  if (!latest?.isConnected) return false
  latest.focus({ preventScroll: true })
  return true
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
