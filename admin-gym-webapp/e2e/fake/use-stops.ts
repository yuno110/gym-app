import { create } from 'zustand'

// 화면 쪽. stop.ts가 부품 안에 끼워 넣는다.

/** 오류의 글에 든 개인 정보. 지어낸 것이다. 화면에 나오면 안 된다. */
export const SECRET = '김가상 010-0000-0099'

/** 지금 멈출 부품들 */
export const useStopped = create<{ names: readonly string[] }>()(() => ({ names: [] }))

export function useStops(name: string) {
  if (useStopped(({ names }) => names.includes(name))) throw new Error(`시험용 오류 ${SECRET}`)
}
