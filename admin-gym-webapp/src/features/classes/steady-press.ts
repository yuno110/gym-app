import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from 'react'

/** 줄이 움직인 지 이만큼 지나지 않아 누른 것은 움직이기 전의 자리를 보고 누른 것이다. */
const SETTLE_MS = 500
/** 버튼 높이의 절반보다 적게 움직이면 같은 자리에 다른 줄의 버튼이 오지 않는다. 글꼴이 바뀌며 조금 밀린 것은 세지 않는다. */
const MOVED_PX = 22

/** 출석을 보내는 버튼만 본다. 펼친 카드의 "회원 보기"처럼 잘못 눌러도 저장되지 않는 것은 바로 받는다. */
const GUARDED = '[data-attendance] button'

type Place = { top: number; since: number }

/**
 * 안내가 생기거나 사라져 줄이 밀린 바로 뒤에, 움직이기 전의 자리를 누른 것이 다른 사람의 버튼을 누르지 않게 한다.
 * 줄을 이어서 누르는 동안 위쪽 줄의 거절이 돌아오면 아래 줄이 모두 밀린다. 자리가 그대로인 버튼은 바로 받는다.
 * 키보드는 자리가 아니라 초점을 누르므로 막지 않는다. 돌려주는 것을 줄을 담은 요소에 주고, 막을 버튼의 묶음에 data-attendance를 둔다.
 */
export function useSteadyPress(box: RefObject<HTMLElement | null>) {
  const places = useRef<Map<Element, Place> | null>(null)

  /** 앞서 잰 자리와 달라진 버튼은 지금 움직인 것이다. */
  const measure = useCallback(() => {
    const known = places.current
    const next = new Map<Element, Place>()
    // offsetTop은 스크롤해도 바뀌지 않는다.
    for (const button of box.current?.querySelectorAll<HTMLElement>(GUARDED) ?? []) {
      const before = known?.get(button)
      const top = button.offsetTop
      const moved = before ? Math.abs(before.top - top) >= MOVED_PX : known !== null
      next.set(button, { top, since: moved ? performance.now() : (before?.since ?? -Infinity) })
    }
    places.current = next
  }, [box])

  // 명단 위의 안내는 명단과 함께 그려지고, 줄 안의 안내는 그 줄만 다시 그려 명단의 높이로 안다.
  useLayoutEffect(measure)
  useEffect(() => {
    const observer = new ResizeObserver(measure)
    // 명단 위쪽만 높아진 것은 명단을 담은 요소의 크기로 안다.
    for (let element: Element | null = box.current; element; element = element.parentElement) observer.observe(element)
    return () => observer.disconnect()
  }, [box, measure])

  return {
    onClickCapture: (event: MouseEvent) => {
      // 방금 바뀌어 아직 화면에 나오지 않은 자리도 센다.
      measure()
      const button = event.target instanceof Element && event.target.closest(GUARDED)
      const place = button ? places.current?.get(button) : undefined
      if (event.detail === 0 || !place || event.timeStamp - place.since >= SETTLE_MS) return
      event.preventDefault()
      event.stopPropagation()
    },
  }
}
