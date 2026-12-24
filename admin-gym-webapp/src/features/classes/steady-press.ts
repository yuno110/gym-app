import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from 'react'
import { afterPaint } from '@/lib/after-paint'

/** 배치가 바뀐 지 이만큼 지나지 않아 누른 것은 바뀌기 전의 화면을 보고 누른 것일 수 있다. */
const SETTLE_MS = 500
/** 잰 것을 남겨 두는 시간. 화면이 멈춰 늦게 온 누름도 누른 때의 앞을 견줄 수 있게 넉넉히 둔다. */
const KEEP_MS = 5_000
/**
 * 이보다 적게 달라진 것은 세지 않는다. 글꼴을 다 읽으면 줄이 몇 px 밀린다. 두 사람의 버튼은 20px, 한 사람의 두 버튼은
 * 8px 떨어져 있어 이만큼 밀려서는 옛 자리에 다른 버튼이 오지 않는다.
 */
const SLACK_PX = 8

/** 출석을 보내는 버튼만 본다. 펼친 카드의 "회원 보기"처럼 잘못 눌러도 저장되지 않는 것은 바로 받는다. */
const GUARDED = '[data-attendance] button'

/** 스크롤해도 바뀌지 않는 자리. 버튼마다의 자리와, 담은 요소마다 스크롤할 수 있는 길이다. */
type Layout = { buttons: Map<Element, { left: number; top: number }>; lengths: number[] }
type Shot = {
  at: number
  /** 바로 앞에 잰 것과 배치가 다르다. */
  changed: boolean
  layout: Layout
  /** 화면에서의 자리 */
  places: Map<Element, DOMRect>
}

/**
 * 배치가 바뀐 바로 뒤에 옛 자리를 누른 것이 다른 사람의 출석이 되지 않게 한다. 배치가 바뀐 지 0.5초가 안 됐으면, 바뀌기
 * 바로 전부터 지금까지 누른 자리에 줄곧 그 버튼이 있었을 때만 받는다. 줄이나 안내가 생기고 사라진 것, 창의 크기가 바뀐
 * 것이 모두 배치가 바뀐 것이다.
 *
 * 버튼이 화면에서 움직인 까닭은 가리지 않는다. 위쪽에 안내가 생기거나 아래쪽이 짧아지면 브라우저도 스크롤을 맞추므로
 * 사용자가 스크롤한 만큼을 알아낼 수 없다. 그래서 배치가 바뀐 바로 그때 스크롤하던 사람의 누름은 0.5초 동안 받지 않을 수
 * 있다. 배치가 그대로면 움직인 것은 사용자가 스크롤한 것뿐이라 언제나 받는다.
 *
 * 키보드는 자리가 아니라 초점을 누르므로 막지 않는다. 돌려주는 것을 줄을 담은 요소에 주고, 막을 버튼의 묶음에
 * data-attendance를 둔다.
 */
export function useSteadyPress(box: RefObject<HTMLElement | null>) {
  /** 차례로 잰 것. 배치가 바뀐 적이 없으면 마지막 것 하나만 둔다. */
  const shots = useRef<Shot[]>([])

  const measure = useCallback(() => {
    const at = performance.now()
    const { places, layout } = look(box.current)
    const last = shots.current.at(-1)
    const changed = last !== undefined && !isSame(last.layout, layout)
    // 바뀌지 않았으면 앞의 배치를 이어 쓴다. 조금씩 여러 번 달라진 것도 쌓이면 바뀐 것이 된다.
    const now = { at, changed, places, layout: changed || !last ? layout : last.layout }
    shots.current = sinceChange([...shots.current, now], at - KEEP_MS)
  }, [box])

  // 줄의 차례만 바뀌면 크기가 그대로라 그릴 때마다 잰다. 브라우저가 스크롤을 맞춘 뒤의 자리를 본다.
  useLayoutEffect(() => afterPaint(measure))
  useEffect(() => {
    measure()
    // 줄 안의 안내는 그 줄만 다시 그리고, 위쪽의 다른 조회는 명단을 다시 그리지 않는다. 명단과 그것을 담은 요소의 크기로 안다.
    const observer = new ResizeObserver(measure)
    for (const element of [box.current, ...holders(box.current)]) if (element) observer.observe(element)
    // 배치가 바뀌기 바로 전의 자리를 알려면 스크롤한 자리를 늘 재어 두어야 한다. 안쪽의 스크롤은 위로 올라오지 않는다.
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
      const button = event.target instanceof Element && event.target.closest(GUARDED)
      if (event.detail === 0 || !button) return
      // 방금 바뀌어 아직 재지 않은 것도 센다.
      measure()
      const seen = sinceChange(shots.current, event.timeStamp - SETTLE_MS)
      if (seen.length === 1 || seen.every(({ places }) => isInside(places.get(button), event))) return
      event.preventDefault()
      event.stopPropagation()
    },
  }
}

/** 명단을 담은 요소들. 문서까지 올라간다. */
function holders(box: Element | null): Element[] {
  const found: Element[] = []
  for (let element = box?.parentElement; element; element = element.parentElement) found.push(element)
  return found
}

function look(box: Element | null): Pick<Shot, 'places' | 'layout'> {
  const outer = holders(box)
  const scrolled = {
    left: outer.reduce((sum, { scrollLeft }) => sum + scrollLeft, 0),
    top: outer.reduce((sum, { scrollTop }) => sum + scrollTop, 0),
  }
  const layout: Layout = { buttons: new Map(), lengths: outer.map((it) => it.scrollHeight - it.clientHeight) }
  const places: Shot['places'] = new Map()
  for (const button of box?.querySelectorAll(GUARDED) ?? []) {
    const place = button.getBoundingClientRect()
    places.set(button, place)
    layout.buttons.set(button, { left: place.left + scrolled.left, top: place.top + scrolled.top })
  }
  return { places, layout }
}

const isNear = (a: number, b: number) => Math.abs(a - b) < SLACK_PX

function isSame(before: Layout, now: Layout): boolean {
  return (
    before.buttons.size === now.buttons.size &&
    now.lengths.every((length, index) => isNear(length, before.lengths[index]!)) &&
    [...now.buttons].every(([button, { left, top }]) => {
      const old = before.buttons.get(button)
      return old !== undefined && isNear(left, old.left) && isNear(top, old.top)
    })
  )
}

/** time 뒤에 배치가 처음 바뀐 것부터, 그 바로 앞에 잰 것까지 더해 준다. 바뀐 적이 없으면 마지막 것 하나다. */
function sinceChange(shots: Shot[], time: number): Shot[] {
  const first = shots.findIndex(({ at, changed }) => changed && at > time)
  return shots.slice(first < 0 ? -1 : Math.max(first - 1, 0))
}

const isInside = (place: DOMRect | undefined, { clientX: x, clientY: y }: MouseEvent) =>
  place !== undefined && x >= place.left && x <= place.right && y >= place.top && y <= place.bottom
