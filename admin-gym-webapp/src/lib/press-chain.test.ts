import { beforeEach, expect, test, vi } from 'vitest'

let chain: typeof import('./press-chain')
let now = 10_000
beforeEach(async () => {
  vi.resetModules()
  chain = await import('./press-chain')
})

const send = (type: string, values: object) => {
  const event = new Event(type)
  for (const [key, value] of Object.entries({ timeStamp: now, ...values })) Object.defineProperty(event, key, { value })
  dispatchEvent(event)
}
const click = (after: number, x = 100, y = 100) => {
  now += after
  send('click', { detail: 1, clientX: x, clientY: y })
}
const enter = (after: number, repeat = false) => {
  now += after
  send('keydown', { key: 'Enter', repeat })
  send('click', { detail: 0, clientX: 0, clientY: 0 })
}

test('끝난 뒤에도 같은 자리를 이어 누르면 새 동작이 아니고, 1초 넘게 쉬었다 누르면 새 동작이다', () => {
  click(0)
  expect(chain.isSpentPress()).toBe(false)
  chain.spendPresses()
  for (let count = 0; count < 30; count += 1) click(300, 100 + (count % 5))
  expect(chain.isSpentPress()).toBe(true)
  click(1_001)
  expect(chain.isSpentPress()).toBe(false)
})

test('바로 눌렀어도 다른 자리면 새 동작이다', () => {
  click(0)
  chain.spendPresses()
  click(100, 200)
  expect(chain.isSpentPress()).toBe(false)
})

test('그사이 무엇을 적었으면 같은 자리여도 새 동작이다', () => {
  click(0)
  chain.spendPresses()
  send('input', {})
  click(100)
  expect(chain.isSpentPress()).toBe(false)
})

test('Enter를 떼지 않으면 아무리 오래 눌러도 새 동작이 아니다. 떼고 쉬었다 누르면 새 동작이다', () => {
  enter(0)
  chain.spendPresses()
  enter(1_500, true)
  for (let count = 0; count < 50; count += 1) enter(33, true)
  expect(chain.isSpentPress()).toBe(true)
  enter(1_001)
  expect(chain.isSpentPress()).toBe(false)
})

test('Enter를 거듭 눌러도 이어 누른 것이고, Tab으로 옮긴 뒤에 누르면 새 동작이다', () => {
  enter(0)
  chain.spendPresses()
  enter(200)
  expect(chain.isSpentPress()).toBe(true)
  send('keydown', { key: 'Tab', repeat: false })
  enter(100)
  expect(chain.isSpentPress()).toBe(false)
})
