import { useEffect, useEffectEvent } from 'react'
import { useOpeningPress } from './use-opening-press'

/**
 * 누르자마자 창이 닫히면 이어 누른 것이 창 밑에 있던 칸이나 버튼에 닿는다. 그것을 받지 않는다. 창이 나올 때(DialogFrame)와
 * 같은 규칙이라, 다른 자리를 누른 것은 바로 받는다. 확인을 거치지 않고 닫히며 입력 화면을 드러내는 창이 쓴다.
 * closings는 그 창을 닫은 횟수다. 0이면 아무것도 막지 않는다.
 */
export function useClosedPress(closings: number) {
  const isOpening = useOpeningPress(closings)
  const stop = useEffectEvent((event: Event) => {
    if (closings === 0 || !isOpening()) return
    event.preventDefault()
    event.stopPropagation()
  })
  useEffect(() => {
    const listener = (event: Event) => stop(event)
    // 고르는 칸은 누르기 시작할 때 펼쳐지고 글자 칸은 그때 초점을 가져간다.
    for (const name of ['mousedown', 'click']) document.addEventListener(name, listener, true)
    return () => {
      for (const name of ['mousedown', 'click']) document.removeEventListener(name, listener, true)
    }
  }, [])
}
