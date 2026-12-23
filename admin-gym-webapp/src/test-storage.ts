import { onTestFinished, vi } from 'vitest'

// 시험 하나 동안 두 저장소를 쓸 수 없게 한다. 실제 Chrome이 던지는 이름의 예외를 던진다.

/** 가득 찬 저장소. 읽고 지울 수는 있다. */
export function fillStorage() {
  for (const storage of [localStorage, sessionStorage]) {
    const full = vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('가득 참', 'QuotaExceededError')
    })
    onTestFinished(() => full.mockRestore())
  }
}

/** 쿠키와 사이트 데이터를 막은 브라우저. 저장소를 부르기만 해도 예외가 나고 잠금도 거절된다. */
export function blockStorage() {
  const denied = () => new DOMException('막힘', 'SecurityError')
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    const before = Object.getOwnPropertyDescriptor(globalThis, kind)!
    Object.defineProperty(globalThis, kind, {
      configurable: true,
      get() {
        throw denied()
      },
    })
    onTestFinished(() => void Object.defineProperty(globalThis, kind, before))
  }
  const locks = vi.spyOn(navigator.locks, 'request').mockImplementation(() => Promise.reject(denied()))
  onTestFinished(() => locks.mockRestore())
}
