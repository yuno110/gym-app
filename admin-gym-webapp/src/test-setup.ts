import { afterEach } from 'vitest'

// 로직 시험은 Node에서 돌아 브라우저 저장소가 없다. 쓰는 것만 흉내 낸다.
function fakeStorage() {
  const kept = new Map<string, string>()
  afterEach(() => kept.clear())
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  } as Storage
}

globalThis.sessionStorage = fakeStorage()
globalThis.localStorage = fakeStorage()

// 화면이 닫히는 때(pagehide)를 알리는 창도 없다. 시험마다 새 창이다.
let page = new EventTarget()
globalThis.addEventListener = (type: string, listener: EventListenerOrEventListenerObject) =>
  page.addEventListener(type, listener)
globalThis.dispatchEvent = (event) => page.dispatchEvent(event)
afterEach(() => {
  page = new EventTarget()
})
