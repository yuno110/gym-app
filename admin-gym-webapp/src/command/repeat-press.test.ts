import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { CommandQuestion } from './command-target'

let repeat: typeof import('./repeat-press')
let now = 10_000
beforeEach(async () => {
  vi.resetModules()
  repeat = await import('./repeat-press')
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const send = (type: string, values: object = {}) => {
  const event = new Event(type)
  for (const [key, value] of Object.entries({ timeStamp: now, ...values })) Object.defineProperty(event, key, { value })
  dispatchEvent(event)
}
const click = (after: number) => {
  now += after
  send('click')
}
const enter = (after: number, held = false) => {
  now += after
  send('keydown', { key: 'Enter', repeat: held })
  send('click')
}
const attend = (bookingId: string, attendance: 'present' | 'absent'): CommandQuestion => ({
  operation: 'set_attendance',
  centerId: 'c1',
  input: { bookingId, attendance },
})
const PRESENT = attend('b1', 'present')

test('결과가 나온 것과 똑같은 것은 이어 누르는 동안 계속 막히고, 1초 넘게 쉬었다 누르면 풀린다', () => {
  click(0)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
  repeat.settleContent(PRESENT)
  for (let count = 0; count < 30; count += 1) {
    click(900)
    expect(repeat.isRepeat(PRESENT)).toBe(true)
  }
  click(1_001)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
})

test('오래 기다렸어도 결과가 나온 지 1초 안에 누른 똑같은 것은 막히고, 내용이 다르면 바로 받는다', () => {
  click(0)
  now += 5_000
  repeat.settleContent(PRESENT)
  click(900)
  expect(repeat.isRepeat(PRESENT)).toBe(true)
  expect(repeat.isRepeat(attend('b1', 'absent'))).toBe(false)
  click(1_001)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
})

test('다른 것의 결과가 막 나왔어도, 결과가 나온 지 오래된 것은 바로 받는다', () => {
  click(0)
  repeat.settleContent(PRESENT)
  now += 3_000
  repeat.settleContent(attend('b2', 'present'))
  click(300)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
  expect(repeat.isRepeat(attend('b2', 'present'))).toBe(true)
})

test('값, 대상, 센터가 하나라도 다르면 바로 받는다', () => {
  click(0)
  repeat.settleContent(PRESENT)
  click(50)
  expect(repeat.isRepeat(attend('b1', 'absent'))).toBe(false)
  expect(repeat.isRepeat(attend('b2', 'present'))).toBe(false)
  expect(repeat.isRepeat({ ...PRESENT, centerId: 'c2' } as CommandQuestion)).toBe(false)
})

test('출석, 결석, 출석처럼 사이에 다른 것을 보냈으면 처음과 같은 것도 바로 받는다', () => {
  click(0)
  repeat.settleContent(PRESENT)
  click(100)
  repeat.forgetSettled()
  repeat.settleContent(attend('b1', 'absent'))
  click(100)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
})

test('끝난 뒤 다시 읽어 바뀐 대조 값만 다르면 같은 것이다', () => {
  const reset = (expectedVersion: number): CommandQuestion => ({
    operation: 'reset_coach',
    centerId: 'c1',
    input: { accountId: 'a1', expectedVersion },
  })
  click(0)
  repeat.settleContent(reset(1))
  click(100)
  expect(repeat.isRepeat(reset(2))).toBe(true)
})

test('Enter의 되풀이가 1.5초 뒤에 시작돼도 이어 누른 것이다. 떼고 쉬었다 누르면 풀린다', () => {
  enter(0)
  repeat.settleContent(PRESENT)
  enter(1_500, true)
  for (let count = 0; count < 50; count += 1) enter(33, true)
  expect(repeat.isRepeat(PRESENT)).toBe(true)
  enter(1_001)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
})

test('한 번 더 확인하는 창이 나오기 전에 누른 것은 얼마가 지났든 막히고, 나온 뒤 1초 넘게 쉬었다 누르면 풀린다', () => {
  let frame = () => {}
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => void (frame = run))
  click(0)
  repeat.holdUntilShown(PRESENT)
  click(5_000)
  expect(repeat.isRepeat(PRESENT)).toBe(true)
  now += 3_000
  // 창을 그리기 바로 앞이다. 그리는 사이에 멈췄다.
  frame()
  click(1_600)
  expect(repeat.isRepeat(PRESENT)).toBe(true)
  now += 100
  // 그린 다음이다.
  frame()
  click(900)
  expect(repeat.isRepeat(PRESENT)).toBe(true)
  click(1_001)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
})

test('스페이스를 오래 누르는 사람도 쉬었다 누르면 받는다', () => {
  click(0)
  repeat.settleContent(PRESENT)
  now += 2_000
  for (let count = 0; count < 20; count += 1) {
    now += 33
    send('keydown', { key: ' ', repeat: true })
  }
  click(10)
  expect(repeat.isRepeat(PRESENT)).toBe(false)
})
