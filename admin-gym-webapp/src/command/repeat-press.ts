import type { CommandQuestion } from './command-target'

/** 마지막으로 누른 뒤, 또는 결과가 나온 뒤 이만큼 지나지 않았으면 이어 누르는 것이다. */
const PAUSE_MS = 1_000

let lastPressAt = -Infinity
/** 느려서 다시 누른 사람은 결과를 보기 전이므로 결과가 나온 때부터도 센다. */
let lastSettledAt = -Infinity
/** 지금 이어 누르는 동안 결과가 나온 변경의 내용. 손을 멈추거나 다른 것을 보내면 비운다. */
const settled = new Set<string>()

function press(at: number, held = false) {
  if (!held && at - Math.max(lastPressAt, lastSettledAt) > PAUSE_MS) settled.clear()
  lastPressAt = at
}

// 마우스, 손가락, 키보드, 화면 읽기 프로그램으로 누른 것이 모두 click으로 온다. 처리 중인 버튼을 누른 것은
// run까지 오지 않으므로 여기서 센다. 화면이 멈췄다 한꺼번에 처리해도 틀리지 않게 누른 때의 시각을 쓴다.
addEventListener('click', ({ timeStamp }) => press(timeStamp), true)
// Enter를 누르고 있으면 되풀이가 1초 넘게 걸려 시작되기도 한다.
addEventListener(
  'keydown',
  ({ key, repeat, timeStamp }) => {
    if (key === 'Enter') press(timeStamp, repeat)
  },
  true,
)

/** 무엇을 하려는지. expected…는 화면이 읽은 값이라 끝난 뒤 저절로 바뀌므로 뺀다. */
const contentOf = ({ operation, centerId, input }: CommandQuestion) =>
  JSON.stringify([operation, centerId, input], (key, value: unknown) => (key.startsWith('expected') ? undefined : value))

/** 이 변경의 결과가 나왔다. 똑같은 것은 1초가 지나고 손도 1초 멈췄다 눌러야 다시 나간다. */
export function settleContent(command: CommandQuestion) {
  settled.add(contentOf(command))
  // 누른 때(timeStamp)와 같은 시계다.
  lastSettledAt = performance.now()
}

/** 새 변경을 보냈다. 앞의 것과 똑같은 것도 이제 되돌리는 새 동작이다. 예: 출석, 결석, 출석 */
export const forgetSettled = () => settled.clear()

/** 결과가 나온 것과 똑같은 것을 아직 이어 누르고 있는지 */
export const isRepeat = (command: CommandQuestion) => settled.has(contentOf(command))
