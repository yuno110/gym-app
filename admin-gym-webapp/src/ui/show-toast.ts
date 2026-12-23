import { create } from 'zustand'

const SHOWN_MS = 4_000

type Message = { text: string; title?: string }
type Queued = Message & { stillWanted: () => boolean }

export const useToast = create<{ toast: (Message & { id: number }) | null }>()(() => ({ toast: null }))

let serial = 0
/** 차례를 기다리는 알림 */
const queue: Queued[] = []
/** 차례로 보이는 것 가운데 지금 떠 있는 것 */
let current: Queued | null = null
/** 떠 있는 알림을 거둔다. */
let hideShown = () => {}

/**
 * 결과 알림을 4초 동안 보인다. 앞의 알림은 바로 바뀐다. 화면을 옮겨도 이어서 보인다. 돌려주는 함수를 부르면 먼저 거둔다.
 * title은 글 위의 한 줄이다.
 */
export function showToast(text: string, title?: string) {
  // 다 보이지 못한 차례 알림은 이 알림 뒤에 다시 보인다.
  if (current) queue.unshift(current)
  current = null
  return show({ text, title })
}

/** 떠 있는 알림이 사라진 뒤 차례로 4초씩 보인다. 차례가 왔을 때 stillWanted가 false면 보이지 않는다. */
export function queueToast(toast: Queued) {
  queue.push(toast)
  if (!useToast.getState().toast) showNext()
}

/** 센터를 바꿨을 때 앞 센터의 알림을 거둔다. 센터와 상관없는 차례 알림(stillWanted가 true)은 둔다. */
export function dropToast() {
  if (!current?.stillWanted()) hideShown()
}

function show({ text, title }: Message) {
  serial += 1
  const id = serial
  useToast.setState({ toast: { id, text, title } })
  const hide = () => {
    if (useToast.getState().toast?.id !== id) return
    useToast.setState({ toast: null })
    showNext()
  }
  hideShown = hide
  setTimeout(hide, SHOWN_MS)
  return hide
}

function showNext() {
  current = queue.shift() ?? null
  if (!current) return
  if (current.stillWanted()) show(current)
  else showNext()
}
