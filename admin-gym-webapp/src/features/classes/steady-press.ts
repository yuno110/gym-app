import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from 'react'
import { afterPaint } from '@/lib/after-paint'
import { isClosedByUser, isPressThrough } from '@/ui/opening-press'

/** 배치가 바뀐 지 이만큼 지나지 않아 누르기 시작한 것은 바뀌기 전의 화면을 보고 누른 것일 수 있다. */
const SETTLE_MS = 500
/** 잰 것을 남겨 두는 시간. 오래 누르고 있거나 화면이 멈춰 늦게 온 누름도 견줄 수 있게 넉넉히 둔다. */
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
  /** 화면에 나온 때. 재기만 하고 아직 그리지 않았으면 Infinity다. 그사이 화면이 멈추면 사용자는 앞의 배치를 보고 누른다. */
  shownAt: number
  /** 바로 앞에 잰 것과 배치가 다르다. */
  changed: boolean
  layout: Layout
  /** 화면에서의 자리 */
  places: Map<Element, DOMRect>
}

/** 명단이 화면에 드러난 것 */
type Shown = {
  /** 명단이 나오거나 덮고 있던 창이 닫힌 것이 화면에 그려진 때. 그 전에는 Infinity다. */
  at: number
  /** 창에 덮여 있다. */
  covered?: boolean
  /** 덮고 있던 창이 저절로 닫혔다. 처리가 끝나면 스스로 닫히는 나가기 확인이 그렇다. */
  byItself?: boolean
  /** 그려지기를 기다리는 중이다. 부르면 그만둔다. */
  stop?: () => void
}

type Spot = { clientX: number; clientY: number }
/** 마우스나 손가락으로 누르기 시작한 것 */
type Down = Spot & {
  id: number
  at: number
  /** 그때 그 자리에 있던 것들. 화면 읽기 프로그램이 만든 것은 자리가 틀릴 수 있어 비운다. */
  on: { path: EventTarget[]; button: Element | null } | null
}

/** 누르기 시작한 것 가운데 마지막 몇 개. 여러 손가락이 함께 닿을 수 있어 하나만 두지 않는다. */
let downs: Down[] = []
addEventListener(
  'pointerdown',
  (event) => {
    const { pointerId: id, timeStamp: at, clientX, clientY, width, height, target } = event
    const button = target instanceof Element ? target.closest(GUARDED) : null
    // iOS의 화면 읽기 프로그램은 크기가 없는 누름을 만든다.
    const on = width < 1 && height < 1 ? null : { path: event.composedPath(), button }
    downs = [...downs, { id, at, clientX, clientY, on }].slice(-10)
  },
  true,
)
// 스크롤이 시작된 것처럼 브라우저가 거둔 누름에는 click이 없다.
addEventListener('pointercancel', ({ pointerId }) => (downs = downs.filter(({ id }) => id !== pointerId)), true)

/** 이 click이 어느 누름의 끝인지. 키보드가 낸 것과 코드가 부른 것은 시작이 없다. */
function downOf({ pointerId, detail }: Partial<PointerEvent>): Down | undefined {
  // click에 포인터의 번호를 주지 않는 브라우저에서는 마지막 것이다.
  if (pointerId === undefined) return detail ? downs.at(-1) : undefined
  return downs.findLast(({ id }) => id === pointerId)
}

/**
 * 배치가 바뀐 바로 뒤에 옛 자리를 누른 것이 다른 사람의 출석이 되지 않게 한다. 누르기 시작하기 0.5초 전부터 손을 뗄
 * 때까지 배치가 바뀐 적이 있으면, 바뀌기 바로 전부터 지금까지 누르기 시작한 자리와 뗀 자리에 줄곧 그 버튼이 있었을
 * 때만 받는다. 줄이나 안내가 생기고 사라진 것, 창의 크기가 바뀐 것이 모두 배치가 바뀐 것이다. 견줄 기록이 이미
 * 지워졌으면 받지 않는다.
 *
 * 손가락은 대고 있는 사이 화면이 움직이면 뗄 때 그 자리에 온 버튼이 눌린다. 그래서 배치가 그대로여도 다른 출석 버튼이나
 * 명단 밖(닫히는 창 등)에서 누르기 시작한 것은 받지 않는다. 마우스는 브라우저가 같은 버튼에서 뗀 것만 준다.
 *
 * 명단이 새로 나왔거나 덮고 있던 창이 닫힌 것은 배치가 바뀐 것으로 세지 않는다. 그때는 앞에 누른 것이 사라지고 드러난
 * 버튼을 같은 자리에서 이어 누른 것만 받지 않는다(isPressThrough). 일정의 줄이나 창의 버튼을 두 번 누른 것이 다른 사람의
 * 출석이 되지 않고, 다른 자리를 누른 것은 바로 받는다. 창이 저절로 닫혔으면 0.5초 동안 어디를 눌러도 받지 않는다.
 *
 * 버튼이 화면에서 움직인 까닭은 가리지 않는다. 위쪽에 안내가 생기거나 아래쪽이 짧아지면 브라우저도 스크롤을 맞추므로
 * 사용자가 스크롤한 만큼을 알아낼 수 없다. 그래서 배치가 바뀐 바로 그때 스크롤하던 사람의 누름은 0.5초 동안 받지 않을 수
 * 있다. 배치가 그대로면 움직인 것은 사용자가 스크롤한 것뿐이라 언제나 받는다.
 *
 * 키보드와 화면 읽기 프로그램은 자리가 아니라 초점을 누르므로 막지 않는다. 돌려주는 것을 줄을 담은 요소에 주고, 막을
 * 버튼의 묶음에 data-attendance를 둔다.
 */
export function useSteadyPress(box: RefObject<HTMLElement | null>) {
  /** 차례로 잰 것. 배치가 바뀐 적이 없으면 마지막 것 하나만 둔다. */
  const shots = useRef<Shot[]>([])
  /** 이때부터 바뀐 것만 남아 있다. 이보다 앞을 봐야 하는 누름은 견줄 수 없다. */
  const knownFrom = useRef<number>(null)
  const shown = useRef<Shown>({ at: Infinity })

  /** 명단이 드러나거나 창에 덮인 것을 적는다. */
  const noteShown = useCallback(() => {
    const { at, covered, stop } = shown.current
    // 창이 열려 있으면 그 밖을 화면 읽기 프로그램에서 숨긴다. 옆에 뜨는 메뉴는 명단을 덮지 않아 숨기지 않는다.
    if (box.current?.closest('[aria-hidden=true]')) {
      stop?.()
      shown.current = { at: Infinity, covered: true }
    } else if (at === Infinity && !stop) {
      shown.current.stop = afterPaint(() => {
        shown.current = { at: performance.now(), byItself: covered && !isClosedByUser() }
      })
    }
  }, [box])

  const measure = useCallback(() => {
    noteShown()
    const now = performance.now()
    // 처음 잰 뒤에 누르기 시작한 것이면 그 앞의 0.5초는 묻지 않는다. 그때는 명단이 없었다.
    knownFrom.current ??= now - SETTLE_MS
    const { places, layout } = look(box.current)
    const last = shots.current.at(-1)
    const changed = last !== undefined && !isSame(last.layout, layout)
    // 바뀌지 않았으면 앞의 배치를 이어 쓴다. 조금씩 여러 번 달라진 것도 쌓이면 바뀐 것이 된다.
    const shot = { shownAt: changed ? Infinity : now, changed, places, layout: changed || !last ? layout : last.layout }
    if (changed) afterPaint(() => (shot.shownAt = performance.now()))
    const all = [...shots.current, shot]
    const forgotten = all.findLast(({ changed, shownAt }) => changed && shownAt <= now - KEEP_MS)
    if (forgotten) knownFrom.current = forgotten.shownAt
    shots.current = sinceChange(all, now - KEEP_MS)
  }, [box, noteShown])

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
    // 창은 body의 바로 아래에 생기고 사라진다. 다른 부품이 연 창은 명단을 다시 그리지 않는다.
    const dialogs = new MutationObserver(measure)
    dialogs.observe(document.body, { childList: true })
    return () => {
      observer.disconnect()
      dialogs.disconnect()
      shown.current.stop?.()
      shown.current = { at: Infinity }
      window.removeEventListener('scroll', measure, quietly)
      window.removeEventListener('resize', measure)
    }
  }, [box, measure])

  return {
    onClickCapture: (event: MouseEvent) => {
      const button = event.target instanceof Element && event.target.closest(GUARDED)
      const down = downOf(event.nativeEvent)
      if (event.detail === 0 && !down) return
      // 방금 바뀌어 아직 재지 않은 것도 센다.
      measure()
      // 버튼 옆을 누른 것도 물어 적어 둔다. 그다음에 버튼을 누른 것도 이어 누른 것이다.
      const isThrough = isPressThrough(shown.current.at, event.currentTarget)
      if (!button) return
      const from = (down?.at ?? event.timeStamp) - SETTLE_MS
      const seen = sinceChange(shots.current, from)
      const stayed = ({ places }: Shot) => [down ?? event, event].every((spot) => isInside(places.get(button), spot))
      const isSteady = from >= knownFrom.current! && (seen.length === 1 || seen.every(stayed))
      const isSurprise = isThrough || (shown.current.byItself && from < shown.current.at)
      if (isSteady && !isSurprise && startedHere(down, button, box.current)) return
      event.preventDefault()
      event.stopPropagation()
    },
  }
}

/** 버튼 옆의 빈 곳에서 시작한 것은 받는다. 브라우저가 손가락 가까이의 버튼을 골라 준 것이다. */
function startedHere(down: Down | undefined, button: Element, box: Element | null): boolean {
  if (!down?.on) return true
  return down.on.path.includes(box!) && (down.on.button === null || down.on.button === button)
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
  const first = shots.findIndex(({ shownAt, changed }) => changed && shownAt > time)
  return shots.slice(first < 0 ? -1 : Math.max(first - 1, 0))
}

const isInside = (place: DOMRect | undefined, { clientX: x, clientY: y }: Spot) =>
  place !== undefined && x >= place.left && x <= place.right && y >= place.top && y <= place.bottom
