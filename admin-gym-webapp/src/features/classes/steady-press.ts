import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from 'react'
import { afterPaint } from '@/lib/after-paint'

/** 줄이 움직인 지 이만큼 지나지 않아 누른 것은 움직이기 전의 자리를 보고 누른 것이다. */
const SETTLE_MS = 500
/** 버튼 높이의 절반보다 적게 움직이면 같은 자리에 다른 줄의 버튼이 오지 않는다. 글꼴이 바뀌며 조금 밀린 것은 세지 않는다. */
const MOVED_PX = 22

/** 출석을 보내는 버튼만 본다. 펼친 카드의 "회원 보기"처럼 잘못 눌러도 저장되지 않는 것은 바로 받는다. */
const GUARDED = '[data-attendance] button'

/** 화면에서의 자리와, 사용자가 스크롤하지 않았는데 마지막으로 움직인 때 */
type Place = { left: number; top: number; since: number }
/** 스크롤한 만큼과 스크롤할 수 있는 끝 */
type Scroll = { top: number; max: number }

/**
 * 사용자가 스크롤하지 않았는데 버튼이 화면에서 움직인 바로 뒤에, 움직이기 전의 자리를 누른 것이 다른 사람의 버튼을
 * 누르지 않게 한다. 위쪽에 안내가 생기면 아래 줄이 밀리고, 맨 아래까지 내린 화면에서 아래쪽이 짧아지면 브라우저가
 * 스크롤을 당겨 위 줄이 내려온다. 창의 크기가 바뀐 때도 같다. 사용자가 스크롤한 만큼은 빼고 재므로 그 바로 뒤에 누른
 * 것은 받는다. 자리가 그대로인 버튼도 바로 받는다. 키보드는 자리가 아니라 초점을 누르므로 막지 않는다.
 * 돌려주는 것을 줄을 담은 요소에 주고, 막을 버튼의 묶음에 data-attendance를 둔다.
 */
export function useSteadyPress(box: RefObject<HTMLElement | null>) {
  const last = useRef<{ places: Map<Element, Place>; scrolls: Map<Element, Scroll> } | null>(null)

  /** 앞서 잰 자리와 견준다. 움직인 버튼은 지금 움직인 것이다. */
  const measure = useCallback(() => {
    const known = last.current
    const scrolls = new Map<Element, Scroll>()
    let byUser = 0
    for (let element: Element | null = box.current; element; element = element.parentElement) {
      const now = { top: element.scrollTop, max: element.scrollHeight - element.clientHeight }
      const before = known?.scrolls.get(element)
      if (before) byUser += scrolledByUser(before, now)
      scrolls.set(element, now)
    }
    const places = new Map<Element, Place>()
    for (const button of box.current?.querySelectorAll(GUARDED) ?? []) {
      const { left, top } = button.getBoundingClientRect()
      const before = known?.places.get(button)
      const moved = before ? isMoved(before, { left, top }, byUser) : known !== null
      places.set(button, { left, top, since: moved ? performance.now() : (before?.since ?? -Infinity) })
    }
    last.current = { places, scrolls }
  }, [box])

  // 명단 밖의 안내는 높이가 같은 것끼리 바뀌기도 해 그릴 때마다 잰다. 브라우저가 스크롤을 맞춘 뒤의 자리를 본다.
  useLayoutEffect(() => afterPaint(measure))
  useEffect(() => {
    measure()
    // 줄 안의 안내는 그 줄만 다시 그리고, 위쪽의 다른 조회는 명단을 다시 그리지 않는다. 명단과 그것을 담은 요소의 크기로 안다.
    const observer = new ResizeObserver(measure)
    for (let element: Element | null = box.current; element; element = element.parentElement) observer.observe(element)
    // 스크롤은 움직일 때마다 재어 두어야 뒤에 줄이 움직인 것과 섞이지 않는다. 안쪽의 스크롤은 위로 올라오지 않는다.
    const quietly = { capture: true, passive: true }
    window.addEventListener('scroll', measure, quietly)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', measure, quietly)
      window.removeEventListener('resize', measure)
    }
  }, [box, measure])

  return {
    onClickCapture: (event: MouseEvent) => {
      // 방금 바뀌어 아직 화면에 나오지 않은 자리도 센다.
      measure()
      const button = event.target instanceof Element && event.target.closest(GUARDED)
      const place = button ? last.current?.places.get(button) : undefined
      if (event.detail === 0 || !place || event.timeStamp - place.since >= SETTLE_MS) return
      event.preventDefault()
      event.stopPropagation()
    },
  }
}

/**
 * 스크롤이 달라진 만큼에서 브라우저가 당긴 것을 뺀다. 스크롤할 수 있는 끝이 줄어든 만큼까지 위로 간 것은 당겨진 것으로 본다.
 * 끝에 닿았는지는 보지 않는다. 휴대폰은 주소창이 접히면 실제 끝이 여기서 잰 것과 다르다.
 */
function scrolledByUser(before: Scroll, now: Scroll): number {
  const down = now.top - before.top
  const pulled = Math.min(Math.max(before.max - now.max, 0), Math.max(-down, 0))
  return down + pulled
}

/** 사용자가 스크롤한 만큼을 빼고도 움직였고, 화면에서의 자리도 실제로 달라졌는지 */
function isMoved(before: Place, now: Pick<Place, 'left' | 'top'>, byUser: number): boolean {
  const onScreen = now.top - before.top
  const down = Math.min(Math.abs(onScreen), Math.abs(onScreen + byUser))
  return Math.max(down, Math.abs(now.left - before.left)) >= MOVED_PX
}
