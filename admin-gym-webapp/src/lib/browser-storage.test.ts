import { expect, test } from 'vitest'
import { blockStorage, fillStorage } from '@/test-storage'
import { readStored, removeStored, writeStored } from './browser-storage'

test.each(['localStorage', 'sessionStorage'] as const)('%s에 쓰고 읽고 지운다', (kind) => {
  expect(readStored(kind, 'a')).toBeNull()
  writeStored(kind, 'a', '1')
  expect(readStored(kind, 'a')).toBe('1')
  removeStored(kind, 'a')
  expect(readStored(kind, 'a')).toBeNull()
})

test('가득 차서 쓰지 못하면 앞의 값을 남기지 않는다', () => {
  writeStored('sessionStorage', 'a', '1')
  fillStorage()
  writeStored('sessionStorage', 'a', '2')
  expect(readStored('sessionStorage', 'a')).toBeNull()
})

test('막힌 저장소는 비어 있는 것과 같다', () => {
  blockStorage()
  writeStored('localStorage', 'a', '1')
  removeStored('localStorage', 'a')
  expect(readStored('localStorage', 'a')).toBeNull()
})
