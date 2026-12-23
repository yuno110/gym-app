import { afterEach } from 'vitest'

// 로직 시험은 Node에서 돌아 sessionStorage가 없다. 쓰는 것만 흉내 낸다.
const kept = new Map<string, string>()
globalThis.sessionStorage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
} as Storage

afterEach(() => kept.clear())
