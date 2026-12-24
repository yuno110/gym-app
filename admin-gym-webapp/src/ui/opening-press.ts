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
}

let before: Press | null = null
let last: Press | null = null

function begin(way: string, { timeStamp, clientX = 0, clientY = 0 }: Pick<Event, 'timeStamp'> & Partial<MouseEvent>, clicked = false) {
  before = last
  last = { way, x: clientX, y: clientY, from: timeStamp, to: timeStamp, clicked }
}

addEventListener('pointerdown', (event) => begin('pointer', event), true)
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
