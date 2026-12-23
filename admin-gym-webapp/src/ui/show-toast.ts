import { create } from 'zustand'

const SHOWN_MS = 4_000

export const useToast = create<{ toast: { id: number; text: string; title?: string } | null }>()(() => ({ toast: null }))

let serial = 0

/** 결과 알림을 4초 동안 보인다. 앞의 알림은 바로 바뀐다. 화면을 옮겨도 이어서 보인다. 돌려주는 함수를 부르면 먼저 거둔다. title은 글 위의 한 줄이다. */
export function showToast(text: string, title?: string) {
  serial += 1
  const id = serial
  useToast.setState({ toast: { id, text, title } })
  const hide = () => {
    if (useToast.getState().toast?.id === id) useToast.setState({ toast: null })
  }
  setTimeout(hide, SHOWN_MS)
  return hide
}
