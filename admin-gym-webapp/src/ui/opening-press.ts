/** 같은 자리를 이만큼 쉬지 않고 다시 누르면 이어 누른 것이다. */
const PAUSE_MS = 500
/** 창이 나온 지 이만큼 지나 누른 것은 이어 누른 것으로 보지 않는다. 받지 않은 누름 때문에 막힘이 이어지지 않게 한다. */
const SETTLED_MS = 1_000
/** 두 번 누르는 사이 손이 흔들려도 같은 자리로 보는 거리 */
const SAME_SPOT_PX = 40

type Press = {
  /** 마우스와 손가락은 pointer, 키보드는 누른 키, 자리도 키도 없이 누르기만 온 것은 click */
  way: string
  x: number
  y: number
  /** 누르기 시작한 때와 마지막으로 누르고 있던 때. 화면이 멈췄다 한꺼번에 처리해도 틀리지 않게 누른 때의 시각을 쓴다. */
  from: number
  to: number
  /** 이 누름의 click이 이미 왔다. */
  clicked: boolean
  /** 마우스나 손가락으로 누른 것. 안의 그림이 바뀌어도 같은 것으로 보게 버튼과 링크는 통째로 적는다. */
  target?: Element
  /** 스크롤이 시작된 것처럼 브라우저가 거둔 누름이다. 아무것도 누르지 않았다. */
  cancelled?: boolean
  /** 드러난 것을 이어 누른 것이라 받지 않았다. 1초를 세기 시작하는 때다. */
  through?: number
}

let before: Press | null = null
let last: Press | null = null

function begin(way: string, { timeStamp, clientX = 0, clientY = 0 }: Pick<Event, 'timeStamp'> & Partial<MouseEvent>, clicked = false) {
  before = last
  last = { way, x: clientX, y: clientY, from: timeStamp, to: timeStamp, clicked }
}

addEventListener(
  'pointerdown',
  (event) => {
    begin('pointer', event)
    const target = event.target as Element
    last!.target = target.closest('button, a') ?? target
  },
  true,
)
addEventListener('pointercancel', () => last && (last.cancelled = true), true)
// 다른 키도 센다. Tab으로 옮겨 가 누른 Enter는 앞의 Enter에 이어 누른 것이 아니다.
addEventListener(
  'keydown',
  ({ key, repeat, timeStamp }) => {
    // 누르고 있는 것은 몇 번이 와도 처음 누른 때의 한 번이다.
    if (repeat && last?.way === key) Object.assign(last, { to: timeStamp, clicked: false })
    else begin(key, { timeStamp })
  },
  true,
)
addEventListener(
  'click',
  (event) => {
    const byKey = last?.way === 'Enter' || last?.way === ' '
    const isEnd = last && !last.clicked && (event.detail > 0 ? last.way === 'pointer' : byKey)
    if (isEnd) Object.assign(last!, { to: event.timeStamp, clicked: true })
    else begin('click', event, true)
  },
  true,
)

/**
 * 지금의 누름이 창을 연 누름에 이어진 것인지. shownAt은 창이 화면에 나온 때다. 창 안의 click을 처리하는 동안 부른다.
 *
 * 창이 나오기 전에 누르기 시작한 것은 보지 못하고 누른 것이다. 나온 뒤에는 같은 자리(키보드는 같은 키)를
 * 쉬지 않고 다시 누른 것만 이어 누른 것이고, 나온 지 1초가 지나면 그것도 받는다.
 * 다른 자리로 옮겨 누른 것은 창을 보고 누른 것이라 바로 받는다.
 */
export function isOpeningPress(shownAt: number) {
  if (!last) return false
  if (last.from < shownAt) return true
  if (last.from - shownAt >= SETTLED_MS) return false
  if (before?.way !== last.way || Math.hypot(before.x - last.x, before.y - last.y) > SAME_SPOT_PX) return false
  return last.from - Math.max(before.to, shownAt) < PAUSE_MS
}

/** 앞에 누른 것이 그 자리에서 사라졌는지. here는 지금 누른 것이 든 곳이고, 그 안을 누른 것은 이미 보고 있던 것이다. */
function isGone({ target, cancelled, x, y }: Press, here: Element) {
  return !!target && !cancelled && !here.contains(target) && !target.contains(document.elementFromPoint(x, y))
}

/**
 * 누른 것(닫히는 창, 다른 화면으로 가는 줄)이 사라져 드러난 here의 버튼을, 그 누름에 이어 누른 것인지.
 * 확인창 없이 바로 보내는 버튼이 쓴다. shownAt은 here가 화면에 드러난 때다. here 안의 click을 처리하는 동안 부른다.
 *
 * 창이 나올 때와 같게 가른다. 드러나기 전에 누르기 시작한 것과, 드러난 뒤 같은 자리를 0.5초 쉬지 않고 다시 누른 것이다.
 * 받지 않은 누름에 이어 누른 것도 같다. 드러난 지 1초가 지나면 받는다.
 */
export function isPressThrough(shownAt: number, here: Element) {
  if (last?.way !== 'pointer') return false
  const isNext = before && (before.through !== undefined || isGone(before, here))
  if (last.from >= shownAt && !isNext) return false
  const since = Math.max(before?.through ?? before?.to ?? 0, shownAt)
  if (!isOpeningPress(since)) return false
  last.through = Math.min(since, last.from)
  return true
}

/** 방금 닫힌 창을 사용자가 닫았는지. 저절로 닫혔으면 사용자는 아직 창을 보고 누르는 중일 수 있다. */
export function isClosedByUser() {
  if (last?.way === 'pointer') return !last.target?.isConnected
  return last !== null
}
