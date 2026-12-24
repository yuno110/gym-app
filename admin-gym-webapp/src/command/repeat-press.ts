import type { CommandQuestion } from './command-target'

/** 마지막으로 누른 뒤, 또는 결과가 나온 뒤 이만큼 지나지 않았으면 이어 누르는 것이다. */
const PAUSE_MS = 1_000

let lastPressAt = -Infinity
/**
 * 지금 이어 누르는 동안 결과가 나온(또는 한 번 더 확인하는 창이 나온) 변경의 내용과 그때. 손을 멈추거나 다른 것을 보내면 뺀다.
 * 느려서 다시 누른 사람은 결과를 보기 전이므로 결과가 나온 때부터도 센다. 내용마다 따로 세야 다른 줄의 답에 막히지 않는다.
 */
const settled = new Map<string, number>()

function press(at: number, held = false) {
  if (!held) {
    for (const [content, settledAt] of settled) {
      if (at - Math.max(lastPressAt, settledAt) > PAUSE_MS) settled.delete(content)
    }
  }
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
  // 누른 때(timeStamp)와 같은 시계다.
  settled.set(contentOf(command), performance.now())
}

/**
 * 한 번 더 확인하는 창을 연다. 앞 창의 버튼을 이어 누른 것이 새 창의 실행이 되지 않게, 새 창이 화면에 나온 때부터
 * 결과가 나온 것과 똑같이 센다. 화면이 멈춰 아직 나오지 않았으면 언제 눌렀든 보지 못하고 누른 것이라 받지 않는다.
 */
export function holdUntilShown(command: CommandQuestion) {
  const content = contentOf(command)
  settled.set(content, Infinity)
  // 첫 번째는 새 창을 그리기 바로 앞에, 두 번째는 그린 다음에 불린다. 그리는 사이에 멈춰도 나온 것으로 세지 않는다.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (settled.has(content)) settled.set(content, performance.now())
    }),
  )
}

/** 새 변경을 보냈다. 앞의 것과 똑같은 것도 이제 되돌리는 새 동작이다. 예: 출석, 결석, 출석 */
export const forgetSettled = () => settled.clear()

/** 결과가 나왔거나 한 번 더 확인하는 것과 똑같은 것을 아직 이어 누르고 있는지 */
export const isRepeat = (command: CommandQuestion) => settled.has(contentOf(command))
