/** 이만큼 안에 같은 자리를 다시 누르면 앞서 누르던 것을 이어 누른 것이다. */
const GAP_MS = 1_000
const SAME_SPOT_PX = 30

type Press = { at: number; x: number; y: number; byKey: boolean }

/** 이어 누른 한 묶음의 번호. 새로 누르기 시작하면 오른다. */
let chain = 0
let spent = -1
let last: Press | null = null
/** Enter를 떼지 않고 있다. */
let holding = false

// 화면의 어느 버튼이 듣기도 전에 먼저 센다. Enter와 화면 읽기 프로그램으로 누른 것도 click으로 온다.
addEventListener(
  'click',
  ({ timeStamp: at, detail, clientX: x, clientY: y }) => {
    const byKey = detail === 0
    const soon = last !== null && last.byKey === byKey && at - last.at <= GAP_MS
    const near = last !== null && Math.hypot(x - last.x, y - last.y) <= SAME_SPOT_PX
    // 키보드로 누르면 자리가 없다. 다른 버튼으로 옮기려면 다른 키를 눌러야 한다.
    if (byKey ? !holding && !soon : !soon || !near) chain += 1
    last = { at, x, y, byKey }
  },
  true,
)
addEventListener(
  'keydown',
  ({ key, repeat }) => {
    if (key === 'Enter' || key === ' ') holding = repeat
    else if (!repeat) last = null
  },
  true,
)
// 그사이 무엇을 적거나 골랐으면 이어 누른 것이 아니다.
addEventListener('input', () => (last = null), true)

/** 지금 이어 누르는 것의 쓸모가 끝났다. 손을 멈추거나, 다른 자리를 누르거나, 무엇을 적은 뒤에 누른 것부터 새 동작이다. */
export function spendPresses() {
  spent = chain
}

/** 지금 누른 것이 쓸모가 끝난 뒤에도 이어 누르고 있는 것인지 */
export const isSpentPress = () => chain === spent
