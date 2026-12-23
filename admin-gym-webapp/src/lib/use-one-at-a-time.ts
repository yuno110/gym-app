import { useRef, useState } from 'react'

/** 연타해도 하나만 한다. 앞의 일이 끝나기 전에 부르면 하지 않고 undefined를 준다. */
export function useOneAtATime() {
  const [busy, setBusy] = useState(false)
  // busy는 화면을 다시 그린 뒤에야 바뀌므로 막는 데에는 이것을 쓴다.
  const running = useRef(false)

  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      return await work()
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { busy, run }
}
